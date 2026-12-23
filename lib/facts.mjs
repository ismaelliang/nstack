// Canonical fact collection: the single module that reads git and GitHub for every surface.
//
// - Dirty counts come only from `git status --porcelain -uall`; the file list is capped at 200
//   entries and flags `tooManyPaths`, the count itself is always the full count.
// - PR facts come from one GitHub channel (GITHUB_TOKEN env or `git credential fill`, resolved
//   once per process) with a 15s TTL cache. A failed refetch falls back to the previous good
//   cache with source=cache/stale=true; with no cache the source is error.
// - Git facts are collected synchronously on every request (cheap); the PR channel is async.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export const PR_TTL_MS = 15000
const CHANGED_PATHS_CAP = 200

function git(repo, args, allowFail = false) {
  try {
    return execFileSync('git', ['-c', 'safe.directory=*', '-C', repo, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
      maxBuffer: 8 * 1024 * 1024,
    }).trim()
  } catch {
    if (allowFail) return ''
    throw new Error('git 失败：' + repo + ' ' + args.join(' '))
  }
}

export function isGitWorktree(repo) {
  try {
    return git(repo, ['rev-parse', '--is-inside-work-tree'], true) === 'true'
  } catch {
    return false
  }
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
  const res = await fetch(url, {
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'nat-mode-facts',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  })
  const data = await res.json()
  if (!res.ok) return { ok: false, error: (data && data.message) || 'GitHub 查询失败 ' + res.status }
  return { ok: true, data }
}

function actorKind(login, body) {
  const name = String(login || '')
  const text = String(body || '')
  if (/\[bot\]$/i.test(name) || /\b(reviewer agent|agent review|nat reviewer)\b/i.test(text)) return 'agent'
  return 'human'
}

function toPull(row) {
  const pull = row || {}
  const head = pull.head || {}
  return {
    number: pull.number || null,
    state: String(pull.state || ''),
    merged: Boolean(pull.merged_at || pull.merged),
    draft: Boolean(pull.draft),
    title: String(pull.title || ''),
    url: String(pull.html_url || ''),
    headRef: String(head.ref || ''),
    updatedAt: String(pull.updated_at || ''),
    createdAt: String(pull.created_at || ''),
    mergedAt: String(pull.merged_at || ''),
    submitter: (pull.user && pull.user.login) || '',
  }
}

// Process-level PR list cache: { slug: { at, ok, error, pulls } }. The last successful list is
// kept separately so a failed refetch can fall back with an explicit stale marker.
const prListCache = new Map()
const prListLastOk = new Map()

export function clearPrCache() {
  prListCache.clear()
  prListLastOk.clear()
  prDetailCache.clear()
}

export async function prListFor(repo) {
  const remote = githubRemote(repo)
  const github = parseGithub(remote)
  if (!github) {
    return { ok: false, error: '没有 GitHub remote', pulls: [], source: 'error', stale: true, staleReason: '没有 GitHub remote', observedAt: new Date().toISOString() }
  }
  const now = Date.now()
  const hit = prListCache.get(github.slug)
  if (hit && now - hit.at < PR_TTL_MS) {
    const fellBack = !hit.ok && prListLastOk.has(github.slug)
    return {
      ok: hit.ok,
      error: hit.error || null,
      pulls: hit.ok ? hit.pulls || [] : (fellBack ? (prListLastOk.get(github.slug) || {}).pulls || [] : []),
      source: hit.ok ? 'live' : (fellBack ? 'cache' : 'error'),
      stale: !hit.ok,
      staleReason: hit.ok ? null : hit.error || null,
      observedAt: new Date(hit.at).toISOString(),
      fromCache: true,
    }
  }
  try {
    const res = await githubJson('https://api.github.com/repos/' + github.slug + '/pulls?state=all&per_page=30')
    if (!res.ok) throw new Error(res.error)
    const pulls = (Array.isArray(res.data) ? res.data : []).map(toPull)
    prListCache.set(github.slug, { at: now, ok: true, error: null, pulls })
    prListLastOk.set(github.slug, { at: now, pulls })
    return { ok: true, error: null, pulls, source: 'live', stale: false, staleReason: null, observedAt: new Date(now).toISOString() }
  } catch (err) {
    const error = String((err && err.message) || err)
    prListCache.set(github.slug, { at: now, ok: false, error, pulls: [] })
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
    return { ok: false, error, pulls: [], source: 'error', stale: true, staleReason: 'GitHub 拿不到 live 数据：' + error, observedAt: new Date(now).toISOString() }
  }
}

const prDetailCache = new Map()

export async function prByNumber(repo, number) {
  if (!number) return { exists: false }
  const remote = githubRemote(repo)
  const github = parseGithub(remote)
  if (!github) return { exists: false, error: '没有 GitHub remote' }
  const now = Date.now()
  const key = github.slug + ':' + number
  const hit = prDetailCache.get(key)
  if (hit && now - hit.at < PR_TTL_MS) return hit.value
  const listed = await prListFor(repo)
  const base = (listed.pulls || []).find((pull) => pull.number === number)
  let reviews = { human: 0, agent: 0 }
  let detail = base
  if (base) {
    const [comments, prReviews, inline] = await Promise.all([
      githubJson('https://api.github.com/repos/' + github.slug + '/issues/' + number + '/comments'),
      githubJson('https://api.github.com/repos/' + github.slug + '/pulls/' + number + '/reviews'),
      githubJson('https://api.github.com/repos/' + github.slug + '/pulls/' + number + '/comments'),
    ])
    const rows = []
    for (const row of comments.ok ? comments.data : []) {
      rows.push({ login: row.user && row.user.login, body: row.body || '', kind: actorKind(row.user && row.user.login, row.body) })
    }
    for (const row of prReviews.ok ? prReviews.data : []) {
      rows.push({ login: row.user && row.user.login, body: row.body || '', kind: actorKind(row.user && row.user.login, row.body) })
    }
    for (const row of inline.ok ? inline.data : []) {
      rows.push({ login: row.user && row.user.login, body: row.body || '', kind: actorKind(row.user && row.user.login, row.body) })
    }
    reviews = { human: rows.filter((item) => item.kind === 'human').length, agent: rows.filter((item) => item.kind === 'agent').length }
  } else if (listed.source === 'live') {
    detail = null
  }
  const value = detail
    ? { exists: true, ...detail, reviews }
    : { exists: false, error: listed.source === 'live' ? '没有这个 PR' : listed.staleReason || listed.error }
  prDetailCache.set(key, { at: now, value })
  return value
}

function statusKinds(out) {
  const counts = { modified: 0, added: 0, deleted: 0, untracked: 0, other: 0 }
  const paths = []
  for (const line of out.split(/\r?\n/).filter(Boolean)) {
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

// Synchronous git half of the facts. Used by sync surfaces (lifecycle rows, panel) and by
// collectFacts. dirtyCount is always the full `-uall` count.
export function collectGitFacts(repo) {
  if (!repo || !fs.existsSync(repo) || !isGitWorktree(repo)) {
    return {
      inRepo: false,
      repo: repo || '',
      worktree: {
        path: repo || '',
        branch: null,
        head: null,
        dirtyCount: 0,
        dirty: 0,
        counts: { modified: 0, added: 0, deleted: 0, untracked: 0, other: 0 },
        changedPaths: [],
        tooManyPaths: false,
      },
      branch: { name: null, head: null, base: null, ahead: null, behind: null, commits: [] },
    }
  }
  const porcelain = git(repo, ['status', '--porcelain', '-uall'], true)
  const { counts, paths } = statusKinds(porcelain)
  const topLevel = git(repo, ['rev-parse', '--show-toplevel'], true) || repo
  const name = git(repo, ['rev-parse', '--abbrev-ref', 'HEAD'], true)
  const head = git(repo, ['rev-parse', '--short', 'HEAD'], true)
  const upstream = git(repo, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'], true)
  const aheadBehind = upstream ? git(repo, ['rev-list', '--left-right', '--count', upstream + '...HEAD'], true) : ''
  const [behind, ahead] = aheadBehind ? aheadBehind.split(/\s+/).map(Number) : [null, null]
  const base = git(repo, ['rev-parse', '--verify', 'origin/main'], true)
    ? 'origin/main'
    : git(repo, ['rev-parse', '--verify', 'main'], true)
      ? 'main'
      : null
  const log = git(repo, ['log', '--format=%h%x09%s', base ? base + '..HEAD' : '-12'], true)
  const commits = log
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [short, ...subject] = line.split('\t')
      return { short, subject: subject.join('\t') }
    })
  return {
    inRepo: true,
    repo: topLevel,
    worktree: {
      path: topLevel,
      branch: name === 'HEAD' ? null : name || null,
      head: head || null,
      dirtyCount: paths.length,
      dirty: paths.length,
      counts,
      changedPaths: paths.slice(0, CHANGED_PATHS_CAP),
      tooManyPaths: paths.length > CHANGED_PATHS_CAP,
    },
    branch: {
      name: name === 'HEAD' ? null : name || null,
      head: head || null,
      base,
      ahead,
      behind,
      commits,
    },
  }
}

function emptyPr(error) {
  return { exists: false, number: null, error: error || null }
}

export async function collectFacts(repo, opts = {}) {
  const gitFacts = collectGitFacts(repo)
  const remote = gitFacts.inRepo ? githubRemote(repo) : null
  const github = parseGithub(remote)
  const prNumber = opts.prNumber || null
  let pr = null
  let source = 'live'
  let stale = false
  let staleReason = null
  let observedAt = new Date().toISOString()

  if (!gitFacts.inRepo) {
    pr = emptyPr(null)
  } else if (!github) {
    pr = emptyPr('没有 GitHub remote')
  } else if (prNumber) {
    const detail = await prByNumber(repo, prNumber)
    pr = detail.exists ? detail : emptyPr(detail.error)
    const listed = await prListFor(repo)
    if (listed.source !== 'live') {
      source = listed.source
      stale = true
      staleReason = listed.staleReason
    }
    observedAt = listed.observedAt
  } else {
    const listed = await prListFor(repo)
    source = listed.source
    stale = listed.stale
    staleReason = listed.staleReason
    observedAt = listed.observedAt
    const branch = gitFacts.branch.name
    const pull = (listed.pulls || []).find((item) => item.headRef === branch) || null
    pr = pull ? { exists: true, ...pull, reviews: { human: 0, agent: 0 } } : emptyPr(null)
    if (pull && listed.source === 'live') {
      const detail = await prByNumber(repo, pull.number)
      if (detail.exists) pr = detail
    }
  }

  return {
    inRepo: gitFacts.inRepo,
    repo: gitFacts.repo,
    worktree: gitFacts.worktree,
    branch: gitFacts.branch,
    pr,
    source,
    stale,
    staleReason,
    observedAt,
  }
}

// PR list for a repo, keyed by slug, used by identity alias resolution. See prListFor.
export async function prPullsFor(repo) {
  const listed = await prListFor(repo)
  return listed.pulls || []
}
