// Brief refresh binds the stamp to the fact snapshot captured when generation starts.
// The agent writes a scratch file; only after validation is it stamped and atomically renamed
// over the canonical brief. A failed run leaves the old brief untouched.

import fs from 'node:fs'
import path from 'node:path'
import { writeBriefWithAgent } from './agent-brief.mjs'
import { collectFactsForDim } from './facts.mjs'
import { briefFreshness, fingerprintFor, writeStamp } from './brief-freshness.mjs'
import { dimBriefReadPath, dimBriefWritePath } from './brief-path.mjs'
import { titleFor, aliasesFor } from './work-status.mjs'
import { loadBriefSkillText } from './brief-skills.mjs'

const DIMS = ['task', 'worktree', 'branch', 'pr']

function refForTask(taskId, task = {}) {
  if (task.ref) return task.ref
  const branch = task.branch || (String(taskId).startsWith('branch-') ? String(taskId).slice('branch-'.length) : null)
  const kind = task.kind || (taskId === 'main' ? 'main' : branch ? 'branch' : 'worktree')
  return {
    taskId,
    kind,
    branch,
    slug: task.slug || (kind === 'worktree' ? String(taskId).replace(/^worktree-/, '') : null),
    worktreePath: task.worktreePath || '',
    prNumber: task.prNumber || null,
    head: task.head || null,
    remoteOnly: Boolean(task.remoteOnly),
    detached: kind === 'worktree',
    aliases: task.aliases || [],
  }
}

// A brief that describes PR facts may only be generated from live PR facts; generation from
// a stale cache or an error would stamp an unknown state as current.
function requireLivePr(facts, dim) {
  if (dim === 'worktree' || dim === 'branch') return
  if (!facts || facts.source !== 'live') {
    throw new Error('GitHub 拿不到 live PR 数据（' + ((facts && facts.staleReason) || '未知原因') + '），不生成简报')
  }
}

function briefPrompt({ repo, taskId, dim, task, file, title, snapshot }) {
  const projectPath = (task && (task.projectPath || task.projectPathLogical)) || repo
  const worktreePath = (task && task.worktreePath) || repo
  const skillText = loadBriefSkillText(dim)
  return [
    `为任务台写一份「${dim}」现状简报。`,
    '',
    '## Skill',
    '分析先按下面 pstack 技能的方法做。',
    '',
    skillText || '按当前任务现场写一份给人看的 markdown 简报。',
    '',
    '## 当前现场',
    `- 身份键：repo=${path.basename(projectPath)}（${projectPath}），taskId=${taskId}`,
    `- worktree：${worktreePath}`,
    `- 分支：${(task && task.branch) || '（未知）'}`,
    ...(task && task.prNumber ? [`- 任务 PR：#${task.prNumber}`] : []),
    ...(task && task.remoteOnly ? ['- 这个任务没有本地 worktree，按分支和 PR 现场分析'] : []),
    `- 输出文件：${file}`,
    `- 建议标题：${title}`,
    '',
    '## 生成时事实快照',
    '```json',
    JSON.stringify(snapshot, null, 2),
    '```',
    '',
    '## 这次要求',
    '- 硬事实以这份事实快照为准，不要自行重采 git status、log 或 PR 状态。',
    '- 内容来自当前任务现场，不要复述面板硬事实，不要写空泛套话或写死模板。',
    `- 只覆盖写入这一个文件：${file}。保留 frontmatter（title、markmap）和 markdown 结构，不要写 fingerprint 和 writtenAt，调用方会盖。`,
    '- 除这个简报文件外，不要修改任何其他文件。完成后只回复一句简短确认。',
  ].join('\n')
}

export async function refreshBrief(repo, taskId, dim, task, facts) {
  if (!DIMS.includes(dim)) throw new Error('dim 只能是 task、worktree、branch 或 pr')
  const ctx = task || {}
  const projectPath = ctx.projectPath || ctx.projectPathLogical || repo
  const worktreePath = ctx.worktreePath || repo
  const collectPath = ctx.remoteOnly ? projectPath : worktreePath
  const snapshot = facts || await collectFactsForDim(collectPath, dim, {
    prNumber: ctx.prNumber,
    branch: ctx.branch,
    remoteOnly: ctx.remoteOnly,
    worktreePath: ctx.worktreePath,
    ref: refForTask(taskId, ctx),
    head: ctx.head,
  })
  requireLivePr(snapshot, dim)
  const ref = refForTask(taskId, ctx)
  const aliases = aliasesFor({ ...ref, aliases: [...(ref.aliases || []), ...(ctx.aliases || [])] })
  const title = titleFor(ref, snapshot, projectPath, aliases)
  const canonical = dimBriefWritePath(taskId, dim, projectPath)
  fs.mkdirSync(path.dirname(canonical), { recursive: true })
  const scratch = path.join(path.dirname(canonical), `.tmp-${process.pid}-${Date.now()}-${dim}.md`)
  const startFingerprint = fingerprintFor(snapshot, dim)
  const prompt = briefPrompt({ repo, taskId, dim, task: ctx, file: scratch, title, snapshot })
  const agent = await writeBriefWithAgent({
    prompt,
    cwd: fs.existsSync(worktreePath) ? worktreePath : projectPath,
    file: scratch,
    extraDirs: [path.dirname(canonical), projectPath],
  })
  try {
    const written = fs.readFileSync(scratch, 'utf8')
    const stamped = writeStamp(written, startFingerprint, new Date().toISOString())
    fs.writeFileSync(scratch, stamped)
    fs.renameSync(scratch, canonical)
  } catch (err) {
    try { fs.rmSync(scratch, { force: true }) } catch { /* best effort */ }
    throw err
  }

  let endFacts = snapshot
  try {
    endFacts = await collectFactsForDim(collectPath, dim, {
      prNumber: ctx.prNumber,
      branch: ctx.branch,
      remoteOnly: ctx.remoteOnly,
      worktreePath: ctx.worktreePath,
      ref,
      head: ctx.head,
    })
  } catch {
    // Keep the start snapshot if live facts cannot be re-read; the stamp still binds to start.
  }
  const endFingerprint = fingerprintFor(endFacts, dim)
  const factsChangedDuringGeneration = startFingerprint !== endFingerprint
  const freshness = await briefFreshness(repo, taskId, dim, {
    ...ctx,
    projectPath,
    worktreePath: ctx.worktreePath,
    remoteOnly: ctx.remoteOnly,
    aliases,
  }, endFacts)
  const result = {
    ok: true,
    taskId,
    dim,
    file: path.relative(path.resolve(path.dirname(dimBriefWritePath(taskId, dim, projectPath)), '..', '..'), canonical).replace(/\\/g, '/'),
    fingerprint: startFingerprint,
    freshness: factsChangedDuringGeneration
      ? { ...freshness, freshness: 'Stale', reason: '生成期间硬事实变了，简报按生成时事实标记为过期', factsChangedDuringGeneration: true }
      : { ...freshness, factsChangedDuringGeneration: false },
    factsChangedDuringGeneration,
    agent,
  }
  return result
}

export async function refreshStaleBriefs(repo, taskId, dim, task, force) {
  if (force) {
    if (dim) return refreshBrief(repo, taskId, dim, task)
    const rows = []
    for (const item of DIMS) rows.push(await refreshBrief(repo, taskId, item, task))
    return { ok: true, taskId, briefs: rows }
  }
  if (dim) return refreshBrief(repo, taskId, dim, task)
  const rows = []
  for (const item of DIMS) {
    const current = await briefFreshness(repo, taskId, item, task)
    if (current.freshness !== 'Fresh') rows.push(await refreshBrief(repo, taskId, item, task))
    else rows.push(current)
  }
  return { ok: true, taskId, briefs: rows }
}

export { dimBriefReadPath }
