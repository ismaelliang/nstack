import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { collectFacts, prListFor } from './facts.mjs'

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
  const file = resolved === '/home/lyc/orca-plugin' || !fs.existsSync(localCharter)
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

export async function runProjectFacts(repo) {
  const facts = await collectFacts(repo)
  const pulls = await prListFor(repo)
  const mainRef = git(repo, ['rev-parse', '--verify', 'origin/main'])
    ? 'origin/main'
    : git(repo, ['rev-parse', '--verify', 'main'])
      ? 'main'
      : ''
  return {
    ok: true,
    repo: {
      path: facts.repo || repo,
      name: path.basename(facts.repo || repo),
      remote: git(repo, ['remote', 'get-url', 'origin']) || '',
    },
    goal: readGoal(repo),
    worktree: facts.worktree,
    branch: facts.branch,
    currentPr: facts.pr,
    main: {
      ref: mainRef || null,
      head: mainRef ? git(repo, ['rev-parse', '--short', mainRef]) : null,
      commits: mainRef ? commits(repo, mainRef, 6) : [],
    },
    recent: commits(repo, 'HEAD', 5),
    worktrees: worktrees(repo),
    pulls: (pulls.pulls || []).map((item) => ({
      number: item.number,
      title: item.title,
      state: item.state,
      draft: Boolean(item.draft),
      merged: Boolean(item.merged),
      branch: item.headRef,
      submitter: item.submitter,
      updatedAt: item.updatedAt || '',
      url: item.url,
    })),
    pullsError: pulls.ok ? null : pulls.error,
  }
}
