// Compatibility wrapper over facts.mjs for CLI / project-facts callers.
import { collectFacts, collectFactsForDim } from './facts.mjs'

function normalizeWorktree(wt) {
  const dirty = wt.dirtyCount || wt.dirty || 0
  return { ...wt, dirty, dirtyCount: dirty }
}

function normalizePr(pr) {
  if (!pr) return pr
  const reviews = pr.reviews || { human: 0, agent: 0 }
  return {
    ...pr,
    agentReviews: Array.from({ length: reviews.agent || 0 }, () => ({})),
    humanReviews: Array.from({ length: reviews.human || 0 }, () => ({})),
  }
}

export async function runDimFacts(repo, dim, task = {}) {
  const opts = {
    prNumber: task && task.prNumber || null,
    branch: task && task.branch || null,
    remoteOnly: Boolean(task && task.remoteOnly),
    worktreePath: task && task.worktreePath || '',
    ref: task && task.ref || undefined,
    head: task && task.head || null,
  }
  if (dim === 'worktree') {
    const facts = await collectFactsForDim(opts.remoteOnly ? repo : (opts.worktreePath || repo), 'worktree', opts)
    return { ok: true, dim, worktree: normalizeWorktree(facts.worktree) }
  }
  if (dim === 'branch') {
    const facts = await collectFactsForDim(opts.remoteOnly ? repo : (opts.worktreePath || repo), 'branch', opts)
    return { ok: true, dim, branch: facts.branch }
  }
  if (dim === 'pr') {
    const facts = await collectFacts(repo, opts)
    return { ok: true, dim, pr: normalizePr(facts.pr) }
  }
  throw new Error('dim 只能是 worktree、branch 或 pr')
}
