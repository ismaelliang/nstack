// One stage derivation and one TaskRow projection for a task.
// dirty is an overlay chip; a merged PR is ended only when the worktree is clean and no
// new commits remain since the merge. Otherwise dirty never moves the stage.
// Title is a stable name: brief title > PR title > branch > worktree slug.

import fs from 'node:fs'
import path from 'node:path'
import { BRIEF_DIR, dimBriefReadPath } from './brief-path.mjs'

export const STAGE_ORDER = ['ended', 'merged', 'closed', 'pr', 'pushed', 'committed', 'changes', 'empty']

export const STAGE_LABELS = {
  ended: '已结束',
  merged: '已合并 · 有新改动',
  closed: '已关闭',
  pr: 'PR',
  pushed: '已推远端',
  committed: '本地提交',
  changes: '本地改动',
  empty: '未开始',
}

export function stageOf(facts) {
  if (!facts || facts.inRepo === false) return 'empty'
  const pr = facts.pr || {}
  const branch = facts.branch || {}
  const worktree = facts.worktree || {}
  const commits = Array.isArray(branch.commits)
    ? branch.commits.length
    : (branch.head || worktree.head ? 1 : 0)
  const dirty = Number(worktree.dirtyCount ?? worktree.dirty ?? 0) || 0
  if (pr.exists) {
    if (pr.merged) return commits === 0 && dirty === 0 ? 'ended' : 'merged'
    if (pr.state === 'closed') return 'closed'
    if (pr.state) return 'pr'
  }
  if (branch.upstream && branch.ahead === 0) return 'pushed'
  if (commits > 0) return 'committed'
  if (dirty > 0) return 'changes'
  return 'empty'
}

export function stageLabelOf(facts, kind = '') {
  const stage = stageOf(facts)
  if (stage === 'empty' && kind === 'main') return '主线'
  return STAGE_LABELS[stage] || stage
}

function readBriefTitle(taskId, repo, aliases) {
  try {
    const file = dimBriefReadPath(taskId, 'task', repo, aliases)
    if (!file || !fs.existsSync(file)) return ''
    const text = fs.readFileSync(file, 'utf8')
    const block = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
    const title = block && (block[1].match(/^title:\s*(.+)$/m) || [])[1]
    return title ? title.trim() : ''
  } catch {
    return ''
  }
}

export function titleFor(ref, facts, repo, aliases = []) {
  const pr = facts && facts.pr
  if (ref.kind === 'main') return ref.slug || ref.branch || ref.taskId
  if (ref.kind === 'worktree') return ref.slug || decodeURIComponent(String(ref.taskId || '').replace(/^worktree-/, ''))
  const briefTitle = readBriefTitle(ref.taskId, repo, [...(ref.aliases || []), ...aliases])
  if (briefTitle) return briefTitle
  if (pr && pr.exists && pr.title) return pr.title
  return ref.branch || ref.slug || ref.taskId
}

export function aliasesFor(ref) {
  const aliases = [ref.taskId]
  if (ref.prNumber) aliases.push('pr-' + ref.prNumber)
  if (ref.worktreePath) aliases.push(ref.worktreePath)
  if (ref.branch) {
    aliases.push(ref.branch)
    if ('branch-' + ref.branch !== ref.taskId) aliases.push('branch-' + ref.branch)
    aliases.push('worktree-' + String(ref.branch).replace(/[^\w.-]+/g, '-'))
  }
  if (ref.worktreePath) aliases.push('worktree-' + path.basename(ref.worktreePath))
  if (ref.slug) aliases.push('worktree-' + ref.slug)
  for (const alias of ref.aliases || []) aliases.push(alias)
  if (ref.kind === 'main' && !aliases.includes('worktree-main')) aliases.push('worktree-main')
  return [...new Set(aliases.filter(Boolean))]
}

function briefRel(file) {
  if (!file) return ''
  return path.relative(path.dirname(BRIEF_DIR), file).replace(/\\/g, '/')
}

export function projectTask(repo, ref, ctx = {}) {
  const facts = ctx.facts || null
  const life = ctx.life || null
  const aliases = aliasesFor(ref)
  const pr = (facts && facts.pr) || {}
  const branch = (facts && facts.branch) || {}
  const prNumber = ref.prNumber || (pr.exists ? pr.number : null) || (life && life.prNumber) || null
  if (prNumber && !aliases.includes('pr-' + prNumber)) aliases.push('pr-' + prNumber)
  const briefs = {}
  for (const dim of ['task', 'worktree', 'branch', 'pr']) {
    const info = (ctx.briefFreshness && ctx.briefFreshness[dim]) || {}
    briefs[dim] = {
      file: info.file || '',
      freshness: info.freshness || 'Stale',
      reason: info.reason || '这份简报还没有事实指纹',
    }
  }
  const stage = stageOf(facts)
  const staleReason = (facts && facts.staleReason) || null
  return {
    taskId: ref.taskId,
    kind: ref.kind,
    title: titleFor(ref, facts, repo, aliases),
    branch: ref.branch || null,
    worktreePath: ref.worktreePath || '',
    prNumber: prNumber || null,
    prUrl: pr.exists ? pr.url || null : null,
    prTitle: pr.exists ? pr.title || '' : '',
    stage,
    stageLabel: stageLabelOf(facts, ref.kind || ''),
    dirty: facts && facts.worktree ? facts.worktree.dirtyCount || 0 : 0,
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
          evidence: life.evidenceNow || life.evidence || 'None',
          redObserved: Boolean(life.redObserved),
        }
      : null,
    briefs,
    factsStale: Boolean(facts && facts.stale),
    factsStaleReason: staleReason,
    factsSource: (facts && facts.source) || 'live',
    head: (facts && facts.worktree && facts.worktree.head) || ref.head || null,
    upstream: branch.upstream || null,
    ahead: branch.ahead ?? null,
    behind: branch.behind ?? null,
  }
}

export { briefRel }
