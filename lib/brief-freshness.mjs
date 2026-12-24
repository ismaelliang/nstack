// Brief freshness: Fresh iff the stored stamp equals the fingerprint of the current facts.
// The fingerprint is computed from an already-collected Facts snapshot (or a dimension-scoped
// collection when the caller has none), never from a separate ad-hoc collection.

import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { collectFactsForDim } from './facts.mjs'
import { BRIEF_DIR, dimBriefReadPath } from './brief-path.mjs'

const DIMS = ['task', 'worktree', 'branch', 'pr']

function sha(value) {
  return createHash('sha256').update(String(value)).digest('hex').slice(0, 16)
}

export function readStamp(markdown) {
  const text = String(markdown || '')
  const block = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  const front = block ? block[1] : ''
  const fingerprint = (front.match(/^fingerprint:\s*(\S+)\s*$/m) || [])[1] || ''
  const writtenAt = (front.match(/^writtenAt:\s*(.+)\s*$/m) || [])[1] || ''
  return { fingerprint, writtenAt }
}

export function writeStamp(markdown, fingerprint, writtenAt) {
  const text = String(markdown || '')
  const stamp = `fingerprint: ${fingerprint}\nwrittenAt: ${writtenAt}`
  if (/^---\r?\n/.test(text)) {
    return text.replace(/^---\r?\n([\s\S]*?)\r?\n---/, (_, front) => {
      const cleaned = String(front)
        .replace(/^fingerprint:\s*.*$/m, '')
        .replace(/^writtenAt:\s*.*$/m, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
      return `---\n${cleaned}\n${stamp}\n---`
    })
  }
  return `---\n${stamp}\n---\n\n${text}`
}

function fingerprintDim(facts, dim) {
  if (dim === 'worktree') {
    const wt = (facts && facts.worktree) || {}
    return sha(JSON.stringify({
      path: wt.path || '',
      branch: wt.branch || '',
      head: wt.head || '',
      dirtyCount: wt.dirtyCount || 0,
      counts: wt.counts || {},
      changedPaths: wt.changedPaths || [],
      tooManyPaths: Boolean(wt.tooManyPaths),
      remoteOnly: Boolean(wt.remoteOnly),
    }))
  }
  if (dim === 'branch') {
    const branch = (facts && facts.branch) || {}
    return sha(JSON.stringify({
      name: branch.name || '',
      head: branch.head || '',
      base: branch.base || '',
      upstream: branch.upstream || '',
      ahead: branch.ahead ?? null,
      behind: branch.behind ?? null,
      commits: (branch.commits || []).map((item) => item.short + ' ' + item.subject),
    }))
  }
  if (dim === 'pr') {
    const pr = (facts && facts.pr) || {}
    const reviews = pr.reviews || {}
    return sha(JSON.stringify({
      exists: Boolean(pr.exists),
      number: pr.number || null,
      state: pr.state || '',
      draft: Boolean(pr.draft),
      merged: Boolean(pr.merged),
      updatedAt: pr.updatedAt || '',
      human: reviews.human || 0,
      agent: reviews.agent || 0,
    }))
  }
  if (dim === 'task') {
    return sha(['worktree', 'branch', 'pr'].map((item) => fingerprintDim(facts, item)).join(':'))
  }
  throw new Error('dim 只能是 task、worktree、branch 或 pr')
}

export function fingerprintFor(facts, dim) {
  return fingerprintDim(facts, dim)
}

function taskContext(task = {}) {
  return {
    projectPath: task.projectPath || task.projectPathLogical || '',
    worktreePath: task.worktreePath || '',
    prNumber: task.prNumber || null,
    branch: task.branch || null,
    remoteOnly: Boolean(task.remoteOnly),
    ref: task.ref || task,
    aliases: task.aliases || [],
  }
}

async function factsForDim(repo, dim, task) {
  const ctx = taskContext(task)
  const worktreePath = ctx.worktreePath || repo
  const collectPath = ctx.remoteOnly ? ctx.projectPath || repo : worktreePath
  return collectFactsForDim(collectPath, dim, {
    prNumber: ctx.prNumber,
    branch: ctx.branch,
    remoteOnly: ctx.remoteOnly,
    worktreePath: ctx.worktreePath,
    ref: ctx.ref,
    head: task.head || null,
  })
}

export async function liveFingerprint(repo, dim, task) {
  const facts = await factsForDim(repo, dim, task)
  return fingerprintDim(facts, dim)
}

export async function briefFreshness(repo, taskId, dim, task, facts) {
  const resolvedDim = DIMS.includes(dim) ? dim : 'task'
  const ctx = taskContext(task || {})
  const projectPath = ctx.projectPath || repo
  const current = facts || await factsForDim(repo, resolvedDim, task)
  const file = dimBriefReadPath(taskId, resolvedDim, projectPath, ctx.aliases)
  const markdown = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  const stamp = readStamp(markdown)
  const live = fingerprintDim(current, resolvedDim)
  const fresh = Boolean(stamp.fingerprint) && stamp.fingerprint === live
  return {
    ok: true,
    taskId,
    dim: resolvedDim,
    file: path.relative(path.dirname(BRIEF_DIR), file).replace(/\\/g, '/'),
    fingerprint: stamp.fingerprint || null,
    live,
    writtenAt: stamp.writtenAt || null,
    freshness: fresh ? 'Fresh' : 'Stale',
    reason: !stamp.fingerprint
      ? '这份简报还没有事实指纹'
      : fresh
        ? '简报指纹和当前硬事实一致'
        : '硬事实已经变了，这份简报过期',
  }
}

export async function stampBrief(repo, taskId, dim, task, facts) {
  const resolvedDim = DIMS.includes(dim) ? dim : 'task'
  const ctx = taskContext(task || {})
  const projectPath = ctx.projectPath || repo
  const file = dimBriefReadPath(taskId, resolvedDim, projectPath, ctx.aliases)
  if (!fs.existsSync(file)) throw new Error('找不到简报：' + file)
  const current = facts || await factsForDim(repo, resolvedDim, task)
  const live = fingerprintDim(current, resolvedDim)
  const writtenAt = new Date().toISOString()
  const next = writeStamp(fs.readFileSync(file, 'utf8'), live, writtenAt)
  const tmp = file + '.tmp-' + process.pid
  fs.writeFileSync(tmp, next)
  fs.renameSync(tmp, file)
  return briefFreshness(repo, taskId, resolvedDim, task, current)
}

export async function stampAll(repo, taskId, task) {
  const rows = []
  for (const dim of DIMS) rows.push(await stampBrief(repo, taskId, dim, task))
  return { ok: true, taskId, briefs: rows }
}

export function snapshotBriefs(taskId, reason, repo, aliases = []) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const dir = path.join(BRIEF_DIR, 'history', String(taskId || 'task').replace(/[^\w.-]+/g, '-'), stamp)
  fs.mkdirSync(dir, { recursive: true })
  const files = []
  for (const dim of DIMS) {
    const src = dimBriefReadPath(taskId, dim, repo, aliases)
    if (!fs.existsSync(src)) continue
    const dest = path.join(dir, dim + '.md')
    fs.copyFileSync(src, dest)
    files.push(dest)
  }
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({
    taskId,
    reason: reason || 'snapshot',
    savedAt: new Date().toISOString(),
    files: files.map((file) => path.basename(file)),
  }, null, 2))
  return { ok: true, taskId, dir, files }
}
