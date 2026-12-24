// Canonical fact collection. One module reads git and GitHub for every surface.
//
// - dirty counts come only from `git status --porcelain -uall`; changedPaths is capped at 200
//   and flags tooManyPaths while the count stays complete.
// - PR facts come through one GitHub channel with a 15s TTL. A failed refresh falls back to the
//   last good list with source=cache, stale=true; with no cache the source is error.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export const PR_TTL_MS = Number(process.env.NAT_PR_TTL_MS || 15000)
const CHANGED_PATHS_CAP = 200
const GITHUB_TIMEOUT_MS = Number(process.env.NAT_GITHUB_TIMEOUT_MS || 8000)
const ZERO_COUNTS = Object.freeze({ modified: 0, added: 0, deleted: 0, untracked: 0, other: 0 })

function git(repo, args, allowFail = false) {
  try {
    return execFileSync('git', ['-c', 'safe.directory=*', '-C', repo, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
      maxBuffer: 8 * 1024 * 1024,
    }).trim()
  } catch (err) {
    if (allowFail) return ''
    throw new Error('git 失败：' + repo + ' ' + args.join(' '))
  }
}

export function isGitWorktree(repo) {
  if (!repo || !fs.existsSync(repo)) return false
  return git(repo, ['rev-parse', '--is-inside-work-tree'], true) === 'true'
}

export function parseGithub(remote) {
  const match = String(remote || '').match(/github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i)
  if (!match) return null
  return { owner: match[1], repo: match[2], slug: match[1] + '/' + match[2] }
}

export function githubRemote(repo) {
  return git(repo, ['remote', 'get-url', 'origin'], true) || null
}

let cachedGithubToken = null

export function githubToken() {
  if (process.env.GITHUB_TOKEN || process.env.GH_TOKEN) {
    return process.env.GITHUB_TOKEN || process.env.GH_TOKEN
  }
  if (cachedGithubToken !== null) return cachedGithubToken
  try {
    const filled = execFileSync('git', ['credential', 'fill'], {
      encoding: 'utf8',
      input: 'protocol=https\nhost=github.com\n\n',
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    })
    const fields = Object.fromEntries(
      filled
        .split(/\r?\n/)
        .filter((line) => line.includes('='))
        .map((line) => {
          const idx = line.indexOf('=')
          return [line.slice(0, idx), line.slice(idx + 1)]
        }),
    )
    cachedGithubToken = fields.password || ''
  } catch {
    cachedGithubToken = ''
  }
  return cachedGithubToken
}

async function githubJson(url) {
  const token = githubToken()
  if (!token) return { ok: false, error: '没有 GitHub 凭据' }
  try {
    const res = await fetch(url, {
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'nat-mode-facts',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    })
    let data
    try {
      data = await res.json()
    } catch (err) {
      const message = String((err && err.message) || err)
      return { ok: false, error: /abort/i.test(message) ? 'GitHub 响应超时' : 'GitHub 响应解析失败：' + message }
    }
    if (!res.ok) return { ok: false, error: (data && data.message) || 'GitHub 查询失败 ' + res.status }
    return { ok: true, data }
  } catch (err) {
    const message = String((err && err.message) || err)
    return { ok: false, error: /abort/i.test(message) ? 'GitHub 查询超时' : 'GitHub 查询失败：' + message }
  }
}

function toPull(row) {
  const pull = row || {}
  const head = pull.head || {}
  const base = pull.base || {}
  return {
    number: pull.number || null,
    state: String(pull.state || ''),
    merged: Boolean(pull.merged_at || pull.merged),
    draft: Boolean(pull.draft),
    title: String(pull.title || ''),
    url: String(pull.html_url || ''),
    headRef: String(head.ref || ''),
    headSha: String(head.sha || ''),
    baseRef: String(base.ref || ''),
    updatedAt: String(pull.updated_at || ''),
    submitter: (pull.user && pull.user.login) || '',
    reviews: { human: 0, agent: 0 },
  }
}

const prListCache = new Map()
const prListLastOk = new Map()
const prListInflight = new Map()

export function clearPrCache() {
  prListCache.clear()
  prListLastOk.clear()
  prListInflight.clear()
}

export async function prListFor(repo, opts = {}) {
  const remote = githubRemote(repo)
  const github = parseGithub(remote)
  if (!github) {
    const error = '没有 GitHub remote'
    return { ok: false, error, pulls: [], source: 'live', stale: false, staleReason: null, observedAt: new Date().toISOString() }
  }
  const now = Date.now()
  const cached = prListCache.get(github.slug)
  if (!opts.force && cached && now - cached.at < PR_TTL_MS) {
    const fellBack = !cached.ok && prListLastOk.has(github.slug)
    return {
      ok: cached.ok,
      error: cached.error || null,
      pulls: cached.ok ? cached.pulls : fellBack ? prListLastOk.get(github.slug)?.pulls || [] : [],
      source: cached.ok ? 'live' : fellBack ? 'cache' : 'error',
      stale: !cached.ok,
      staleReason: cached.ok ? null : cached.staleReason || cached.error || null,
      observedAt: new Date(cached.at).toISOString(),
      fromCache: true,
    }
  }
  if (prListInflight.has(github.slug)) return prListInflight.get(github.slug)
  const pending = (async () => {
    const res = await githubJson('https://api.github.com/repos/' + github.slug + '/pulls?state=all&per_page=30')
    if (res.ok) {
      const pulls = (Array.isArray(res.data) ? res.data : []).map(toPull)
      prListCache.set(github.slug, { at: now, ok: true, error: null, pulls })
      prListLastOk.set(github.slug, { at: now, pulls })
      return {
        ok: true,
        error: null,
        pulls,
        source: 'live',
        stale: false,
        staleReason: null,
        observedAt: new Date(now).toISOString(),
      }
    }
    const error = String(res.error || 'GitHub PR 查询失败')
    prListCache.set(github.slug, { at: now, ok: false, error, pulls: [], staleReason: error })
    const last = prListLastOk.get(github.slug)
    if (last) {
      return {
        ok: false,
        error,
        pulls: last.pulls || [],
        source: 'cache',
        stale: true,
        staleReason: 'GitHub 拿不到 live 数据，回退上一份 PR 缓存：' + error,
        observedAt: new Date(now).toISOString(),
      }
    }
    return {
      ok: false,
      error,
      pulls: [],
      source: 'error',
      stale: true,
      staleReason: 'GitHub 拿不到 live 数据：' + error,
      observedAt: new Date(now).toISOString(),
    }
  })().finally(() => prListInflight.delete(github.slug))
  prListInflight.set(github.slug, pending)
  return pending
}

export async function prPullsFor(repo) {
  return (await prListFor(repo)).pulls || []
}

export async function prByNumber(repo, number) {
  if (!number) return { exists: false }
  const listed = await prListFor(repo)
  const pull = (listed.pulls || []).find((item) => Number(item.number) === Number(number))
  if (pull) return { exists: true, ...pull }
  if (listed.source === 'cache' || listed.stale) {
    return { exists: false, error: listed.staleReason || listed.error || 'PR 数据来自缓存' }
  }
  return { exists: false, error: '没有这个 PR' }
}

function statusKinds(out) {
  const counts = { modified: 0, added: 0, deleted: 0, untracked: 0, other: 0 }
  const paths = []
  for (const line of String(out || '').split(/\r?\n/).filter(Boolean)) {
    const code = line.slice(0, 2)
    const file = line.slice(3).replace(/^.* -> /, '')
    paths.push(file)
    if (code === '??') counts.untracked += 1
    else if (code.includes('D')) counts.deleted += 1
    else if (code.includes('A')) counts.added += 1
    else if (code.includes('M')) counts.modified += 1
    else counts.other += 1
  }
  return { counts, paths }
}

function branchFacts(repo, head) {
  const name = git(repo, ['rev-parse', '--abbrev-ref', 'HEAD'], true)
  const branchName = name === 'HEAD' ? null : name || null
  const shortHead = head || git(repo, ['rev-parse', '--short', 'HEAD'], true) || null
  const upstream = git(repo, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], true) || null
  const aheadBehind = upstream ? git(repo, ['rev-list', '--left-right', '--count', upstream + '...HEAD'], true) : ''
  const [behind, ahead] = aheadBehind ? aheadBehind.split(/\s+/).map(Number) : [null, null]
  const base = git(repo, ['rev-parse', '--verify', 'origin/main'], true)
    ? 'origin/main'
    : git(repo, ['rev-parse', '--verify', 'main'], true)
      ? 'main'
      : null
  const log = git(repo, ['log', '--format=%H%x09%h%x09%s', base ? base + '..HEAD' : '-12'], true)
  const commits = String(log || '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [sha, short, ...subject] = line.split('\t')
      return { sha, short, subject: subject.join('\t') }
    })
  return { name: branchName, head: shortHead, base, ahead, behind, upstream, commits }
}

function emptyFacts(repo, error = null) {
  const resolved = path.resolve(String(repo || ''))
  return {
    inRepo: false,
    repo: resolved,
    worktree: {
      path: resolved,
      branch: null,
      head: null,
      dirtyCount: 0,
      counts: { ...ZERO_COUNTS },
      changedPaths: [],
      tooManyPaths: false,
      remoteOnly: true,
    },
    branch: { name: null, head: null, base: null, ahead: null, behind: null, upstream: null, commits: [] },
    pr: { exists: false, error },
  }
}

export function collectGitFacts(repo) {
  if (!isGitWorktree(repo)) return emptyFacts(repo)
  const porcelain = git(repo, ['status', '--porcelain', '-uall'], true)
  const { counts, paths } = statusKinds(porcelain)
  const topLevel = git(repo, ['rev-parse', '--show-toplevel'], true) || path.resolve(repo)
  const head = git(repo, ['rev-parse', '--short', 'HEAD'], true) || null
  const branch = branchFacts(repo, head)
  return {
    inRepo: true,
    repo: topLevel,
    worktree: {
      path: topLevel,
      branch: branch.name,
      head,
      dirtyCount: paths.length,
      dirty: paths.length,
      counts,
      changedPaths: paths.slice(0, CHANGED_PATHS_CAP),
      tooManyPaths: paths.length > CHANGED_PATHS_CAP,
      remoteOnly: false,
    },
    branch,
  }
}

function remoteGitFacts(repoRoot, opts = {}) {
  const baseFacts = collectGitFacts(repoRoot)
  if (!baseFacts.inRepo) return emptyFacts(repoRoot)
  const branchName = opts.branch || opts.ref?.branch || null
  const head = opts.head || opts.ref?.head || null
  let resolved = null
  let headShort = head ? String(head).slice(0, 7) : null
  if (branchName) {
    resolved = git(repoRoot, ['rev-parse', '--verify', branchName], true)
      ? branchName
      : git(repoRoot, ['rev-parse', '--verify', 'origin/' + branchName], true)
        ? 'origin/' + branchName
        : ''
    if (resolved) headShort = git(repoRoot, ['rev-parse', '--short', resolved], true) || headShort
  }
  const upstream = branchName
    ? (git(repoRoot, ['rev-parse', '--verify', 'origin/' + branchName], true) ? 'origin/' + branchName : null)
    : null
  const base = git(repoRoot, ['rev-parse', '--verify', 'origin/main'], true)
    ? 'origin/main'
    : git(repoRoot, ['rev-parse', '--verify', 'main'], true)
      ? 'main'
      : null
  const ref = resolved || head || null
  const log = ref
    ? git(repoRoot, ['log', '--format=%H%x09%h%x09%s', base ? base + '..' + ref : '-12', ref], true)
    : ''
  const commits = String(log || '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [sha, short, ...subject] = line.split('\t')
      return { sha, short, subject: subject.join('\t') }
    })
  return {
    inRepo: true,
    repo: baseFacts.repo,
    worktree: {
      path: opts.worktreePath || opts.ref?.worktreePath || '',
      branch: branchName,
      head: headShort,
      dirtyCount: 0,
      dirty: 0,
      counts: { ...ZERO_COUNTS },
      changedPaths: [],
      tooManyPaths: false,
      remoteOnly: true,
    },
    branch: {
      name: branchName,
      head: headShort,
      base,
      ahead: null,
      behind: null,
      upstream,
      commits,
    },
  }
}

function filterMergedCommits(repo, branch, mergedHeads) {
  if (!branch || !Array.isArray(branch.commits) || !branch.commits.length) return branch
  const heads = Array.isArray(mergedHeads) ? mergedHeads.filter(Boolean) : []
  if (!heads.length) return branch
  const merged = new Set(
    String(git(repo, ['rev-list', ...heads], true) || '')
      .split(/\r?\n/)
      .filter(Boolean),
  )
  return { ...branch, commits: branch.commits.filter((commit) => !merged.has(commit.sha)) }
}

async function resolvePr(repoRoot, { branch, prNumber }) {
  const remote = githubRemote(repoRoot)
  const github = parseGithub(remote)
  if (!github) {
    return {
      pr: { exists: false, number: null, error: '没有 GitHub remote' },
      mergedHeads: [],
      source: 'live',
      stale: false,
      staleReason: null,
      observedAt: new Date().toISOString(),
    }
  }
  const listed = await prListFor(repoRoot)
  const baseMeta = {
    source: listed.source,
    stale: Boolean(listed.stale),
    staleReason: listed.staleReason || null,
    observedAt: listed.observedAt || new Date().toISOString(),
  }
  if (!listed.ok && !(listed.pulls || []).length) {
    return {
      pr: { exists: false, number: null, error: listed.error || listed.staleReason || 'GitHub PR 查询失败' },
      mergedHeads: [],
      ...baseMeta,
    }
  }
  const pulls = listed.pulls || []
  let pull = null
  if (prNumber) pull = pulls.find((item) => Number(item.number) === Number(prNumber)) || null
  if (!pull && branch) {
    const matches = pulls
      .filter((item) => item.headRef === branch)
      .sort((a, b) => Number(b.number) - Number(a.number))
    pull = matches.find((item) => item.state === 'open' && !item.merged) || matches[0] || null
  }
  if (!pull) {
    return { pr: { exists: false, number: null }, mergedHeads: [], ...baseMeta }
  }
  const mergedHeads = [
    ...new Set(
      pulls
        .filter(
          (item) =>
            item.merged &&
            item.headSha &&
            (item.headRef === branch || (prNumber && Number(item.number) === Number(prNumber))),
        )
        .map((item) => item.headSha),
    ),
  ]
  return {
    pr: {
      exists: true,
      number: pull.number,
      state: pull.state,
      merged: Boolean(pull.merged),
      draft: Boolean(pull.draft),
      title: pull.title,
      url: pull.url,
      headRef: pull.headRef,
      baseRef: pull.baseRef,
      updatedAt: pull.updatedAt,
      submitter: pull.submitter,
      reviews: pull.reviews || { human: 0, agent: 0 },
    },
    mergedHeads,
    ...baseMeta,
  }
}

export async function collectFacts(repo, opts = {}) {
  if (opts.remoteOnly) {
    const gitFacts = remoteGitFacts(repo, opts)
    const prInfo = await resolvePr(repo, {
      branch: gitFacts.branch.name || opts.branch || '',
      prNumber: opts.prNumber || null,
    })
    const branch = filterMergedCommits(repo, gitFacts.branch, prInfo.mergedHeads)
    return {
      inRepo: gitFacts.inRepo,
      repo: gitFacts.repo,
      worktree: gitFacts.worktree,
      branch,
      pr: prInfo.pr,
      source: prInfo.source,
      stale: prInfo.stale,
      staleReason: prInfo.staleReason,
      observedAt: prInfo.observedAt,
    }
  }
  const gitFacts = collectGitFacts(repo)
  const branchName = opts.branch || gitFacts.branch.name || ''
  const prInfo = await resolvePr(gitFacts.inRepo ? repo : repo, {
    branch: opts.branch ? opts.branch : branchName,
    prNumber: opts.prNumber || null,
  })
  const branch = filterMergedCommits(repo, gitFacts.branch, prInfo.mergedHeads)
  return {
    inRepo: gitFacts.inRepo,
    repo: gitFacts.repo,
    worktree: gitFacts.worktree,
    branch,
    pr: prInfo.pr,
    source: prInfo.source,
    stale: prInfo.stale,
    staleReason: prInfo.staleReason,
    observedAt: prInfo.observedAt,
  }
}

export async function collectFactsForRef(repoRoot, ref = {}, opts = {}) {
  const worktreePath = ref.worktreePath || ''
  const hasWorktree = Boolean(worktreePath) && fs.existsSync(worktreePath)
  const remoteOnly = Boolean(ref.remoteOnly) || !hasWorktree
  if (remoteOnly) {
    return collectFacts(repoRoot, {
      remoteOnly: true,
      ref,
      worktreePath,
      branch: ref.branch || null,
      head: ref.head || null,
      prNumber: opts.prNumber || ref.prNumber || null,
    })
  }
  const gitFacts = collectGitFacts(worktreePath)
  const prInfo = await resolvePr(repoRoot, {
    branch: gitFacts.branch.name || ref.branch || '',
    prNumber: opts.prNumber || ref.prNumber || null,
  })
  const branch = filterMergedCommits(worktreePath, gitFacts.branch, prInfo.mergedHeads)
  return {
    inRepo: gitFacts.inRepo,
    repo: gitFacts.repo,
    worktree: gitFacts.worktree,
    branch,
    pr: prInfo.pr,
    source: prInfo.source,
    stale: prInfo.stale,
    staleReason: prInfo.staleReason,
    observedAt: prInfo.observedAt,
  }
}

export async function collectFactsForDim(repo, dim, opts = {}) {
  if (dim === 'worktree' || dim === 'branch') {
    const gitFacts = opts.remoteOnly
      ? remoteGitFacts(repo, { ...opts, ref: opts.ref || opts })
      : collectGitFacts(repo)
    if (dim === 'branch') {
      const prInfo = await resolvePr(repo, {
        branch: opts.branch || gitFacts.branch.name,
        prNumber: opts.prNumber,
      })
      return {
        inRepo: gitFacts.inRepo,
        repo: gitFacts.repo,
        worktree: gitFacts.worktree,
        branch: filterMergedCommits(repo, gitFacts.branch, prInfo.mergedHeads),
        pr: null,
        source: prInfo.source,
        stale: prInfo.stale,
        staleReason: prInfo.staleReason,
        observedAt: prInfo.observedAt,
      }
    }
    return {
      inRepo: gitFacts.inRepo,
      repo: gitFacts.repo,
      worktree: gitFacts.worktree,
      branch: gitFacts.branch,
      pr: null,
      source: 'live',
      stale: false,
      staleReason: null,
      observedAt: new Date().toISOString(),
    }
  }
  return collectFacts(repo, opts)
}
