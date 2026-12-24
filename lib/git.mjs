import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export const DEFAULT_REPO = '/home/lyc/orca-plugin/agent-git-ownership'

export function git(repo, args, allowFail = false) {
  try {
    return execFileSync('git', ['-c', 'safe.directory=*', '-C', repo, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
    }).trim()
  } catch (err) {
    if (allowFail) return ''
    throw err
  }
}

export function listWorktrees(repo) {
  const out = git(repo, ['worktree', 'list', '--porcelain'], true)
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
    } else if (cur && line.startsWith('HEAD ')) cur.head = line.slice(5)
    else if (cur && line.startsWith('branch ')) cur.branch = line.slice(7).replace(/^refs\/heads\//, '')
  }
  if (cur) list.push(cur)
  return list
}

// The one dirty-count口径: `git status --porcelain -uall`. Every surface that reports an
// uncommitted count goes through this (or through facts.mjs collectGitFacts, same flag).
export function dirtyFiles(wtPath) {
  return git(wtPath, ['status', '--porcelain', '-uall'], true)
    .split(/\r?\n/)
    .filter(Boolean)
}

export function taskIdFor(wt, repo) {
  if (wt.path === repo) return 'main'
  if (wt.branch) return 'branch-' + wt.branch
  return 'worktree-' + path.basename(wt.path)
}

export function resolveTask(repo, taskId) {
  const trees = listWorktrees(repo)
  if (!taskId || taskId === 'main') {
    const main = trees.find((wt) => wt.path === repo) || trees[0]
    return main ? { ...main, taskId: 'main', repo } : null
  }
  const hit = trees.find((wt) => taskIdFor(wt, repo) === taskId || wt.branch === taskId || path.basename(wt.path) === taskId)
  return hit ? { ...hit, taskId: taskIdFor(hit, repo), repo } : null
}

export function isGitRepo(repo) {
  return fs.existsSync(path.join(repo, '.git'))
}
