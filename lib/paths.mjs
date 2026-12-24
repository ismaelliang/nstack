import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const NSTACK_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function findHostRepo() {
  if (process.env.NAT_HOST_REPO) return process.env.NAT_HOST_REPO
  const parent = path.dirname(NSTACK_ROOT)
  try {
    for (const name of fs.readdirSync(parent).sort()) {
      const candidate = path.join(parent, name)
      if (fs.existsSync(path.join(candidate, 'task-window', 'server.mjs'))) return candidate
    }
  } catch {
    // keep the sibling fallback below
  }
  return path.resolve(NSTACK_ROOT, '..', 'orca-plugin')
}

export const HOST_REPO = findHostRepo()
export const TASK_WINDOW_ROOT = process.env.NAT_TASK_WINDOW || path.join(HOST_REPO, 'task-window')
export const BRIEF_DIR = path.join(TASK_WINDOW_ROOT, 'briefs')

// The repository's main checkout, even when `repo` is a linked worktree.
export function mainCheckout(repo) {
  const resolved = path.resolve(repo || HOST_REPO)
  try {
    const common = execFileSync('git', ['-c', 'safe.directory=*', '-C', resolved, 'rev-parse', '--git-common-dir'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
    }).trim()
    const abs = path.isAbsolute(common) ? common : path.resolve(resolved, common)
    if (path.basename(abs) === '.git') return path.dirname(abs)
    if (abs.endsWith('.git')) return abs.slice(0, -4)
  } catch {
    // Not a git repository: use the given path as the scope key.
  }
  return resolved
}

export function repoKeyOf(repo) {
  return path.basename(mainCheckout(repo)) || 'repo'
}

export function isHostRepo(repo) {
  return path.resolve(mainCheckout(repo)) === path.resolve(mainCheckout(HOST_REPO))
}
