import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { HOST_REPO, mainCheckout } from './paths.mjs'

export const DEFAULT_REPO = process.env.NAT_DEFAULT_REPO || process.env.NAT_REPO || path.join(HOST_REPO, 'agent-git-ownership')

export function git(repo, args, allowFail = false) {
  try {
    return execFileSync('git', ['-c', 'safe.directory=*', '-C', repo, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
      maxBuffer: 8 * 1024 * 1024,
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

export function dirtyFiles(wtPath) {
  return git(wtPath, ['status', '--porcelain', '-uall'], true)
    .split(/\r?\n/)
    .filter(Boolean)
}

export function taskIdFor(wt, repo) {
  const main = mainCheckout(repo)
  if (wt.path && path.resolve(wt.path) === main) return 'main'
  if (wt.branch) return 'branch-' + wt.branch
  return 'worktree-' + path.basename(wt.path)
}

export function resolveTask(repo, taskId) {
  const trees = listWorktrees(repo)
  const main = mainCheckout(repo)
  if (!taskId || taskId === 'main' || taskId === 'worktree-main') {
    const hit = trees.find((wt) => wt.path && path.resolve(wt.path) === main) || trees[0]
    return hit ? { ...hit, taskId: 'main', repo, kind: 'main', slug: path.basename(main) } : null
  }
  const hit = trees.find((wt) => {
    const id = taskIdFor(wt, repo)
    return id === taskId
      || wt.branch === taskId
      || (wt.branch && 'branch-' + wt.branch === taskId)
      || path.basename(wt.path) === taskId
      || path.resolve(wt.path) === path.resolve(taskId)
      || 'worktree-' + path.basename(wt.path) === taskId
  })
  return hit ? { ...hit, taskId: taskIdFor(hit, repo), repo } : null
}

export function isGitRepo(repo) {
  if (!repo || !fs.existsSync(repo)) return false
  return git(repo, ['rev-parse', '--is-inside-work-tree'], true) === 'true'
}
