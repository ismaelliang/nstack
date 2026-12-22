import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runDimFacts } from './dim-facts.mjs'
import { HOST_REPO } from './paths.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const GOAL_FILE = path.join(ROOT, 'data', 'project.md')

function git(repo, args) {
  try {
    return execFileSync('git', ['-c', 'safe.directory=*', '-C', repo, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
    }).trim()
  } catch {
    return ''
  }
}

function parseGithub(remote) {
  const match = String(remote || '').match(/github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i)
  if (!match) return null
  return { owner: match[1], repo: match[2], slug: match[1] + '/' + match[2] }
}

function githubToken() {
  if (process.env.GITHUB_TOKEN || process.env.GH_TOKEN) {
    return process.env.GITHUB_TOKEN || process.env.GH_TOKEN
  }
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
    return fields.password || ''
  } catch {
    return ''
  }
}

async function githubJson(url) {
  const token = githubToken()
  if (!token) return { ok: false, error: '没有 GitHub 凭据' }
  const res = await fetch(url, {
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'nat-mode-project-facts',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  })
  const data = await res.json()
  if (!res.ok) return { ok: false, error: (data && data.message) || 'GitHub 查询失败 ' + res.status }
  return { ok: true, data }
}

function commits(repo, rev, limit) {
  return git(repo, ['log', '--format=%h%x09%s', '-n', String(limit), rev])
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [short, ...subject] = line.split('\t')
      return { short, subject: subject.join('\t') }
    })
}

function worktrees(repo) {
  const out = git(repo, ['worktree', 'list', '--porcelain'])
  const list = []
  let cur = null
  for (const raw of out.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) {
      if (cur) list.push(cur)
      cur = null
      continue
    }
    if (line.startsWith('worktree ')) {
      if (cur) list.push(cur)
      cur = { path: line.slice(9), branch: '', head: '' }
    } else if (cur && line.startsWith('HEAD ')) cur.head = line.slice(5, 12)
    else if (cur && line.startsWith('branch ')) cur.branch = line.slice(7).replace(/^refs\/heads\//, '')
  }
  if (cur) list.push(cur)
  return list
}

function readGoal(repo) {
  const resolved = path.resolve(repo || '')
  const localCharter = path.join(resolved, 'CHARTER.md')
  const file = resolved === HOST_REPO || !fs.existsSync(localCharter)
    ? GOAL_FILE
    : localCharter
  if (!fs.existsSync(file)) return { file, lines: [] }
  const lines = fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*]\s*/, '').replace(/\*\*/g, '').trim())
    .filter((line) => line && !line.startsWith('#') && !line.startsWith('在 2026-12-14'))
    .slice(0, 3)
  if (file === localCharter) {
    const mission = fs.readFileSync(file, 'utf8').split(/## 使命/)[1] || ''
    const first = mission.split(/## /)[0].replace(/\s+/g, ' ').replace(/\*\*/g, '').trim()
    return { file, lines: first ? [first] : lines }
  }
  return { file, lines }
}

async function listPulls(repo) {
  const github = parseGithub(git(repo, ['remote', 'get-url', 'origin']))
  if (!github) return { ok: false, error: '没有 GitHub remote', pulls: [] }
  const listed = await githubJson('https://api.github.com/repos/' + github.slug + '/pulls?state=all&per_page=20')
  if (!listed.ok) return { ok: false, error: listed.error, pulls: [] }
  return {
    ok: true,
    slug: github.slug,
    pulls: (listed.data || []).map((item) => ({
      number: item.number,
      title: item.title,
      state: item.state,
      draft: Boolean(item.draft),
      merged: Boolean(item.merged_at),
      branch: item.head && item.head.ref,
      submitter: item.user && item.user.login,
      updatedAt: item.updated_at || item.merged_at || '',
      url: item.html_url,
    })),
  }
}

export async function runProjectFacts(repo) {
  const [worktree, branch, pr, pulls] = await Promise.all([
    runDimFacts(repo, 'worktree'),
    runDimFacts(repo, 'branch'),
    runDimFacts(repo, 'pr'),
    listPulls(repo),
  ])
  const mainRef = git(repo, ['rev-parse', '--verify', 'origin/main'])
    ? 'origin/main'
    : git(repo, ['rev-parse', '--verify', 'main'])
      ? 'main'
      : ''
  return {
    ok: true,
    repo: {
      path: git(repo, ['rev-parse', '--show-toplevel']) || repo,
      name: path.basename(git(repo, ['rev-parse', '--show-toplevel']) || repo),
      remote: git(repo, ['remote', 'get-url', 'origin']) || '',
    },
    goal: readGoal(repo),
    worktree: worktree.worktree,
    branch: branch.branch,
    currentPr: pr.pr,
    main: {
      ref: mainRef || null,
      head: mainRef ? git(repo, ['rev-parse', '--short', mainRef]) : null,
      commits: mainRef ? commits(repo, mainRef, 6) : [],
    },
    recent: commits(repo, 'HEAD', 5),
    worktrees: worktrees(repo),
    pulls: pulls.pulls,
    pullsError: pulls.ok ? null : pulls.error,
  }
}
