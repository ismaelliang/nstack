import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const NSTACK_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const HOST_REPO = process.env.NAT_HOST_REPO || '/home/lyc/orca-plugin'
export const TASK_WINDOW_ROOT = process.env.NAT_TASK_WINDOW || path.join(HOST_REPO, 'task-window')
export const BRIEF_DIR = path.join(TASK_WINDOW_ROOT, 'briefs')

// The main checkout (git-common-dir root) of a repository path. Falls back to the path itself
// when git cannot resolve it (removed worktree, not a repo). Repo identity is the logical path,
// never the worktree path, so two worktrees of one repository share one repoKey.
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
    return abs
  } catch {
    // keep the given path when git cannot resolve the main checkout
  }
  return resolved
}

// Per-repository scope key: the basename of the main checkout. Pinned by the status-design
// fixtures (seeds.storeFormat) and used by lifecycle stores, briefs and job records.
export function repoKeyOf(repo) {
  return path.basename(mainCheckout(repo)) || 'repo'
}
