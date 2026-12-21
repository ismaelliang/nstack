import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { BRIEF_DIR, HOST_REPO } from './paths.mjs'

export { BRIEF_DIR, HOST_REPO }

function mainCheckout(repo) {
  const resolved = path.resolve(repo || HOST_REPO)
  try {
    const common = execFileSync('git', ['-c', 'safe.directory=*', '-C', resolved, 'rev-parse', '--git-common-dir'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
    const abs = path.isAbsolute(common) ? common : path.resolve(resolved, common)
    if (abs.endsWith('.git')) return path.dirname(abs)
  } catch {
    // keep the given path when git cannot resolve the main checkout
  }
  return resolved
}

export function repoKey(repo) {
  const resolved = mainCheckout(repo)
  if (resolved === HOST_REPO) return 'orca-plugin'
  return path.basename(resolved) || 'repo'
}

export function isHostRepo(repo) {
  return mainCheckout(repo) === HOST_REPO
}

function safeTask(taskId) {
  return String(taskId || 'task').replace(/[^\w.-]+/g, '-')
}

function hostTask(taskId) {
  return /^(pr-1|branch-proto\/window-color|host\/window-color|worktree-proto-window-color)$/.test(String(taskId || ''))
}

export function dimBriefWritePath(taskId, dim, repo) {
  return path.join(BRIEF_DIR, 'dims', repoKey(repo), safeTask(taskId) + '.' + dim + '.md')
}

export function dimBriefPath(taskId, dim, repo) {
  const namespaced = dimBriefWritePath(taskId, dim, repo)
  if (fs.existsSync(namespaced)) return namespaced
  if (!isHostRepo(repo)) return namespaced
  const legacy = path.join(BRIEF_DIR, 'dims', safeTask(taskId) + '.' + dim + '.md')
  if (fs.existsSync(legacy)) return legacy
  if (!hostTask(taskId)) return legacy
  const fallback = path.join(BRIEF_DIR, 'dims', 'pr-1.' + dim + '.md')
  return fs.existsSync(fallback) ? fallback : legacy
}
