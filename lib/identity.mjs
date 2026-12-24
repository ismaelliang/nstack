// Canonical task identity: every surface addresses tasks by (repo, taskId).
//
// taskId is the canonical id, never the graph's mutable node id:
//   branch-<name>    the delivery unit is a branch (open PR, merge, delete all keep the task)
//   worktree-<slug>  detached-HEAD worktree, used only when no branch is available
//   main             the repository baseline; not a task
//
// Aliases exist only at the resolution layer and are never stored as keys:
//   pr-<n>           resolved through the PR's head.ref (per repo)
//   worktree path    resolved to the worktree's canonical id
//   branch name      resolved to branch-<name>
//   worktree-<slug>  (also valid as a handle)
//
// Alias resolution order: canonical id -> pr-<n> -> worktree path -> worktree-<slug> -> branch.

import fs from 'node:fs'
import path from 'node:path'
import { prPullsFor } from './facts.mjs'
import { listWorktrees, taskIdFor } from './git.mjs'
import { repoKeyOf } from './paths.mjs'

export { repoKeyOf }

export function worktreeRefs(repo) {
  return listWorktrees(repo)
}

function refFromWorktree(repo, wt) {
  const taskId = taskIdFor(wt, repo)
  const isMain = taskId === 'main'
  return {
    taskId,
    kind: isMain ? 'main' : wt.branch ? 'branch' : 'worktree',
    branch: wt.branch || null,
    slug: isMain
      ? path.basename(path.resolve(repo))
      : wt.branch ? null : path.basename(wt.path),
    worktreePath: wt.path,
    prNumber: null,
    head: wt.head,
    remoteOnly: false,
    detached: !wt.branch && !isMain,
    aliases: isMain ? ['worktree-main', path.resolve(wt.path)] : [],
  }
}

export function listWorktreeTaskRefs(repo) {
  return worktreeRefs(repo).map((wt) => refFromWorktree(repo, wt))
}

// Synchronous local resolution: canonical ids, worktree paths, worktree slugs and branch names.
// No GitHub channel, so `pr-<n>` aliases are not resolvable here.
export function resolveTaskLocal(repo, handle) {
  const target = String(handle || '').trim()
  if (!target) return null
  const refs = listWorktreeTaskRefs(repo)
  const canonical = refs.find((ref) => ref.taskId === target)
  if (canonical) return canonical
  const byAlias = refs.find((ref) => Array.isArray(ref.aliases) && ref.aliases.includes(target))
  if (byAlias) return byAlias
  const byPath = refs.find((ref) => ref.worktreePath && path.resolve(ref.worktreePath) === path.resolve(target))
  if (byPath) return byPath
  const bySlug = refs.find((ref) => ref.kind === 'worktree' && ref.slug === target)
  if (bySlug) return bySlug
  const byBranch = refs.find((ref) => ref.kind === 'branch' && ref.branch === target)
  if (byBranch) return byBranch
  return null
}

async function refByPr(repo, number) {
  if (!number) return null
  const pulls = await prPullsFor(repo)
  const pull = pulls.find((item) => item.number === number)
  if (!pull || !pull.headRef) return null
  const refs = listWorktreeTaskRefs(repo)
  const hit = refs.find((ref) => ref.kind === 'branch' && ref.branch === pull.headRef)
  if (hit) return { ...hit, prNumber: number }
  // The PR's branch has no local worktree: still a task, remote-only.
  return {
    taskId: 'branch-' + pull.headRef,
    kind: 'branch',
    branch: pull.headRef,
    slug: null,
    worktreePath: '',
    prNumber: number,
    head: null,
    remoteOnly: true,
    detached: false,
  }
}

// Full resolution including the pr-<n> alias (async: one PR channel fetch, cached 15s). Live
// GitHub resolution comes first; when the channel is down or stale and yields no pulls, stored
// lifecycle records that carry the prNumber (or list the handle in their aliases) still resolve
// the alias, so a merged task stays addressable offline.
export async function resolveTask(repo, handle, opts = {}) {
  const target = String(handle || '').trim()
  if (!target) return null
  const local = resolveTaskLocal(repo, target)
  if (local) return local
  const storedRefs = opts.storedRefs || []
  const prMatch = target.match(/^pr-(\d+)$/)
  if (prMatch) {
    const number = Number(prMatch[1])
    const byPr = await refByPr(repo, number)
    if (byPr) return byPr
    const stored = storedRefs.find((ref) => ref.prNumber === number
      || (Array.isArray(ref.aliases) && ref.aliases.includes(target)))
    if (stored) return stored
  }
  const stored = storedRefs.find((ref) => ref.taskId === target
    || (Array.isArray(ref.aliases) && ref.aliases.includes(target)))
  if (stored) return stored
  return null
}

// All tasks of a repository: live worktrees plus stored lifecycle records whose worktree is
// gone (deleted worktree / detached records stay addressable). `storedRefs` comes from the
// per-repo lifecycle store via lifecycle.storedTaskRefs(repo).
export function listTasks(repo, opts = {}) {
  const live = listWorktreeTaskRefs(repo)
  const seen = new Set(live.map((ref) => ref.taskId))
  const rows = [...live]
  for (const stored of opts.storedRefs || []) {
    if (seen.has(stored.taskId)) continue
    const worktreeGone = !stored.worktreePath || !fs.existsSync(stored.worktreePath)
    rows.push({
      taskId: stored.taskId,
      kind: stored.branch ? 'branch' : 'worktree',
      branch: stored.branch || null,
      slug: stored.branch ? null : path.basename(stored.worktreePath || stored.taskId.replace(/^worktree-/, '')),
      worktreePath: stored.worktreePath || '',
      prNumber: stored.prNumber || null,
      head: stored.head || null,
      remoteOnly: worktreeGone,
      detached: !stored.branch,
    })
    seen.add(stored.taskId)
  }
  return rows
}
