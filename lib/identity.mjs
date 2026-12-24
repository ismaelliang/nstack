// Canonical task identity: every surface addresses a task by (repo, taskId).
//
// taskId is canonical, not the graph's mutable node id:
//   branch-<name>    the delivery unit is a branch
//   worktree-<slug>  a detached-HEAD worktree without a branch
//   main             the repository baseline
//
// Aliases exist only at resolution time: pr-<n>, worktree path, worktree-<slug>, branch name.
// Alias resolution order: canonical id -> pr-<n> -> worktree path -> worktree slug -> branch.

import fs from 'node:fs'
import path from 'node:path'
import { listWorktrees } from './git.mjs'
import { mainCheckout, repoKeyOf } from './paths.mjs'
import { prListFor } from './facts.mjs'

export { repoKeyOf }

function refFromWorktree(repo, wt) {
  const main = mainCheckout(repo)
  const isMain = wt.path && path.resolve(wt.path) === main
  const branch = wt.branch || null
  const slug = isMain
    ? path.basename(main)
    : branch ? null : path.basename(wt.path)
  const taskId = isMain ? 'main' : branch ? 'branch-' + branch : 'worktree-' + slug
  return {
    taskId,
    kind: isMain ? 'main' : branch ? 'branch' : 'worktree',
    branch,
    slug,
    worktreePath: wt.path,
    prNumber: null,
    head: wt.head || null,
    remoteOnly: false,
    detached: !branch && !isMain,
    aliases: isMain ? ['worktree-main', path.resolve(wt.path)] : [],
  }
}

export function listWorktreeTaskRefs(repo) {
  return listWorktrees(repo).map((wt) => refFromWorktree(repo, wt))
}

function samePath(a, b) {
  if (!a || !b) return false
  return path.resolve(a) === path.resolve(b)
}

export function resolveTaskLocal(repo, handle) {
  const target = String(handle || '').trim()
  if (!target) return null
  const refs = listWorktreeTaskRefs(repo)
  const canonical = refs.find((ref) => ref.taskId === target)
  if (canonical) return canonical
  const byAlias = refs.find((ref) => Array.isArray(ref.aliases) && ref.aliases.includes(target))
  if (byAlias) return byAlias
  const byPath = refs.find((ref) => samePath(ref.worktreePath, target))
  if (byPath) return byPath
  const bySlug = refs.find((ref) => ref.kind === 'worktree' && ref.slug === target)
  if (bySlug) return bySlug
  if (target.startsWith('worktree-')) {
    const wanted = target.slice('worktree-'.length)
    const byWorktreeAlias = refs.find((ref) => {
      const branchNorm = String(ref.branch || '').replace(/[^\w.-]+/g, '-')
      const base = ref.worktreePath ? path.basename(ref.worktreePath) : ''
      return branchNorm === wanted || (ref.branch && ref.branch === wanted) || base === wanted
    })
    if (byWorktreeAlias) return byWorktreeAlias
  }
  const byBranch = refs.find((ref) => ref.branch && ref.branch === target)
  if (byBranch) return byBranch
  return null
}

function refForStored(stored) {
  const branch = stored.branch || null
  const taskId = stored.taskId || (branch ? 'branch-' + branch : 'worktree-' + path.basename(stored.path || 'worktree'))
  return {
    taskId,
    kind: branch ? 'branch' : taskId === 'main' ? 'main' : 'worktree',
    branch,
    slug: branch ? null : path.basename(stored.path || taskId.replace(/^worktree-/, '')),
    worktreePath: stored.path || stored.worktreePath || '',
    prNumber: stored.prNumber || null,
    head: stored.head || null,
    remoteOnly: true,
    detached: !branch,
    aliases: stored.aliases || [],
  }
}

async function refByPr(repo, number) {
  if (!number) return null
  const listed = await prListFor(repo)
  const pull = (listed.pulls || []).find((item) => Number(item.number) === Number(number))
  if (!pull || !pull.headRef) return null
  const refs = listWorktreeTaskRefs(repo)
  const hit = refs.find((ref) => ref.kind === 'branch' && ref.branch === pull.headRef)
  if (hit) return { ...hit, prNumber: number, aliases: [...(hit.aliases || []), 'pr-' + number] }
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
    aliases: ['pr-' + number],
  }
}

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
    const stored = storedRefs.find((ref) => Number(ref.prNumber) === number
      || (Array.isArray(ref.aliases) && ref.aliases.includes(target)))
    if (stored) return refForStored({ ...stored, taskId: stored.taskId })
  }
  const stored = storedRefs.find((ref) => ref.taskId === target
    || (Array.isArray(ref.aliases) && ref.aliases.includes(target))
    || (ref.branch && ref.branch === target)
    || (ref.path && samePath(ref.path, target)))
  if (stored) return refForStored(stored)
  return null
}

export function listTasks(repo, opts = {}) {
  const live = listWorktreeTaskRefs(repo)
  const seen = new Set(live.map((ref) => ref.taskId))
  const rows = [...live]
  for (const stored of opts.storedRefs || []) {
    if (!stored || !stored.taskId || seen.has(stored.taskId)) continue
    const worktreePath = stored.worktreePath || stored.path || ''
    const worktreeGone = !worktreePath || !fs.existsSync(worktreePath)
    const ref = refForStored({ ...stored, path: worktreePath })
    ref.remoteOnly = worktreeGone
    if (worktreeGone) ref.detached = Boolean(ref.detached || !ref.branch)
    rows.push(ref)
    seen.add(stored.taskId)
  }
  return rows
}
