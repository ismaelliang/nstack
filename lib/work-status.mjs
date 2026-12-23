// Work status: the single stage derivation and the TaskRow projection for one task.
// stageOf is the only place a stage is derived; dirty is an orthogonal overlay chip and never
// enters the stage. Title is a stable name (brief title > PR title > branch > worktree slug)
// for branch tasks, and the worktree slug for detached worktree tasks; dynamic state text
// ("未提交的本地改动 · N 个文件") never becomes a title.

import fs from 'node:fs'
import { dimBriefPath, dimBriefReadPath } from './brief-path.mjs'

export const STAGE_ORDER = ['merged', 'closed', 'pr', 'pushed', 'committed', 'empty']

export const STAGE_LABELS = {
  merged: '已合并',
  closed: '已关闭',
  pr: 'PR',
  pushed: '已推远端',
  committed: '本地提交',
  empty: '仓库还没有提交',
}

export function stageOf(facts) {
  if (!facts || facts.inRepo === false) return 'empty'
  const pr = facts.pr || {}
  if (pr.exists) {
    if (pr.merged) return 'merged'
    if (pr.state === 'closed') return 'closed'
    if (pr.state) return 'pr'
  }
  const branch = facts.branch || {}
  if (branch.upstream && branch.ahead === 0) return 'pushed'
  if (branch.head) return 'committed'
  return 'empty'
}

export function stageLabelOf(facts) {
  return STAGE_LABELS[stageOf(facts)] || stageOf(facts)
}

function readBriefTitle(repo, taskId) {
  try {
    const file = dimBriefReadPath(taskId, 'task', repo)
    if (!file || !fs.existsSync(file)) return ''
    const text = fs.readFileSync(file, 'utf8')
    const block = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
    const title = block && (block[1].match(/^title:\s*(.+)$/m) || [])[1]
    return title ? title.trim() : ''
  } catch {
    return ''
  }
}

// Stable task name. For branch tasks: brief title > PR title > branch name. For detached
// worktree tasks the slug is the identity and the title. Never a dynamic status text.
export function titleFor(ref, facts, repo) {
  const pr = facts && facts.pr
  const briefTitle = readBriefTitle(repo, ref.taskId)
  if (ref.kind === 'main') return ref.slug || ref.branch || ref.taskId
  if (ref.kind === 'worktree') return ref.slug || ref.taskId
  return briefTitle || (pr && pr.exists && pr.title) || ref.branch || ref.slug || ref.taskId
}

export function aliasesFor(ref) {
  const aliases = []
  if (ref.prNumber) aliases.push('pr-' + ref.prNumber)
  if (ref.worktreePath) aliases.push(ref.worktreePath)
  if (ref.branch) {
    aliases.push(ref.branch)
    const branchTaskId = 'branch-' + ref.branch
    if (!aliases.includes(branchTaskId)) aliases.push(branchTaskId)
    const worktreeAlias = 'worktree-' + String(ref.branch).replace(/[^\w.-]+/g, '-')
    if (!aliases.includes(worktreeAlias)) aliases.push(worktreeAlias)
  }
  for (const alias of ref.aliases || []) {
    if (!aliases.includes(alias)) aliases.push(alias)
  }
  if (ref.kind === 'main' && !aliases.includes('worktree-main')) aliases.push('worktree-main')
  return aliases
}

// TaskRow: identity + fact summary + stage + dirty overlay + nat phase/gates + brief freshness.
export function projectTask(repo, ref, ctx = {}) {
  const facts = ctx.facts || null
  const life = ctx.life || null
  const dims = ['task', 'worktree', 'branch', 'pr']
  const briefs = {}
  for (const dim of dims) {
    const fileRel = dimBriefPath(ref.taskId, dim, repo)
    const row = { file: fileRel, freshness: 'Stale', reason: '这份简报还没有事实指纹' }
    if (ctx.briefFreshness && ctx.briefFreshness[dim]) {
      row.freshness = ctx.briefFreshness[dim].freshness
      row.reason = ctx.briefFreshness[dim].reason
    }
    briefs[dim] = row
  }
  const stage = stageOf(facts)
  const pr = (facts && facts.pr) || {}
  const prNumber = ref.prNumber || (pr.exists ? pr.number : null) || (life && life.prNumber) || null
  const aliases = aliasesFor(ref)
  if (prNumber) aliases.push('pr-' + prNumber)
  return {
    taskId: ref.taskId,
    kind: ref.kind,
    title: titleFor(ref, facts, repo),
    branch: ref.branch,
    worktreePath: ref.worktreePath || '',
    prNumber,
    prUrl: pr.exists ? pr.url || null : null,
    stage,
    stageLabel: STAGE_LABELS[stage] || stage,
    dirty: facts && facts.worktree ? facts.worktree.dirtyCount : 0,
    dirtyCounts: (facts && facts.worktree && facts.worktree.counts) || { modified: 0, added: 0, deleted: 0, untracked: 0, other: 0 },
    detached: Boolean(ref.detached || ref.kind === 'worktree'),
    remoteOnly: Boolean(ref.remoteOnly) || (facts ? facts.inRepo === false : false),
    aliases,
    nat: life
      ? {
          phase: life.phase,
          gates: life.gates || [],
          mergeApproved: Boolean(life.mergeApproved),
          mergeVia: life.mergeVia || null,
          specApproved: Boolean(life.specApproved),
          verify: life.verify || 'Absent',
          evidence: life.evidence || 'None',
          redObserved: Boolean(life.redObserved),
        }
      : null,
    briefs,
    factsStale: facts ? Boolean(facts.stale) : false,
    factsStaleReason: (facts && facts.staleReason) || null,
    factsSource: (facts && facts.source) || 'live',
    head: ref.head || (facts && facts.worktree && facts.worktree.head) || null,
    timeline: ctx.timeline || null,
  }
}
