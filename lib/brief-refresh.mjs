// Brief refresh: regenerates dimension briefs from a fact snapshot captured when the job
// starts (the same facts handed to the agent). The agent must not recollect; the job passes
// `facts` in and the brief is stamped with fingerprint(facts). If facts change during
// generation the produced brief reads Stale. Writes go through a temp file + rename, so a
// failed generation never destroys the previous brief.

import fs from 'node:fs'
import path from 'node:path'
import { briefFreshness, fingerprintFor, writeStamp } from './brief-freshness.mjs'
import { dimBriefWritePath } from './brief-path.mjs'
import { collectFacts } from './facts.mjs'
import { titleFor } from './work-status.mjs'

const DIMS = ['task', 'worktree', 'branch', 'pr']

function yamlTitle(title) {
  return String(title || '现状').replace(/\n/g, ' ')
}

function worktreeMarkdown(facts) {
  const wt = facts.worktree || {}
  const counts = wt.counts || {}
  const dirty = wt.dirtyCount || 0
  const clean = dirty === 0
  const remoteOnly = Boolean(wt.remoteOnly) || !wt.path
  return `---
title: Worktree 现状
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# Worktree 现状

- ${remoteOnly ? '这个任务当前没有本地 worktree' : clean ? '这个目录当前没有未提交改动' : '这个目录就是当前任务现场，还有未提交改动'}

## 目录

- 路径：\`${remoteOnly ? '没有本地目录' : wt.path || ''}\`
- 当前分支：\`${wt.branch || ''}\`

## 未提交

- 修改 ${counts.modified || 0}，未跟踪 ${counts.untracked || 0}，合计 ${dirty}
- ${clean ? '工作区干净，任务图上的提交可以代表当前目录' : '这些改动还没有进入当前分支的提交'}

## 对人意味着什么

- ${clean ? '现在可以按已提交内容理解这个 worktree' : '先看这些未提交改动属于哪次工作，再决定要不要提交'}
- 打开详情时用事实指纹判断这份简报是否还新鲜
`
}

function branchMarkdown(facts) {
  const branch = facts.branch || {}
  const commits = branch.commits || []
  const synced = branch.upstream && branch.ahead === 0 && branch.behind === 0
  const commitLines = commits.length
    ? commits.map((item) => `  - \`${item.short}\` ${item.subject}`).join('\n')
    : '  - 相对基线没有新提交'
  return `---
title: Branch 现状
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# Branch 现状

- \`${branch.name || ''}\` ${synced ? '本地和 remote 一致' : '本地和 remote 还没有对齐'}，HEAD 是 \`${branch.head || ''}\`
- 相对 \`${branch.base || '基线'}\` 有 ${commits.length} 个提交

## 本地

- 分支：\`${branch.name || ''}\`
- HEAD：\`${branch.head || ''}\`
- 相对 \`${branch.base || '基线'}\` 的提交：
${commitLines}

## Remote

- upstream：\`${branch.upstream || '没有 upstream'}\`
- 领先 ${branch.ahead ?? '未知'}，落后 ${branch.behind ?? '未知'}
- ${synced ? '已推提交和 remote 分支一致' : '本地和 remote 不一致，需要先看领先或落后'}

## 对人意味着什么

- 用这条分支可以理解已经提交的工作
- 未提交改动要看 Worktree 简报
`
}

function prMarkdown(facts) {
  const pr = facts.pr || {}
  if (!pr || !pr.exists) {
    return `---
title: PR 现状
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# PR 现状

- 当前分支还没有 PR

## 状态

- 还没有开 PR
`
  }
  const merged = Boolean(pr.merged)
  const closed = pr.state === 'closed' && !merged
  const status = merged ? '已合并' : closed ? '已关闭' : pr.draft ? '草稿' : '待审阅'
  const agent = (pr.reviews && pr.reviews.agent) || 0
  const human = (pr.reviews && pr.reviews.human) || 0
  return `---
title: PR 现状
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# PR 现状

- PR #${pr.number} ${status}
- 提交者已写说明并附上验证材料
- ${agent ? 'reviewer agent 已留下 ' + agent + ' 条反馈' : 'reviewer agent 还没有留下审核反馈'}
- ${human ? '人已留下 ' + human + ' 条反馈' : '人还没有留下审核反馈'}

## 状态

- 编号：#${pr.number}
- 状态：${status}${pr.draft ? '，草稿' : ''}${merged ? '' : '，还没合并'}
- 提交者：\`${pr.submitter || ''}\`
- 链接：[在 GitHub 打开](${pr.url || ''})
- 标题：${pr.title || ''}

## 提交者提供了什么

- 说明里写了目的、改动和验证
- 完整材料以仓库里已发布的 PR 简报为准

## Reviewer agent

- ${agent ? '已有 reviewer agent 的审核记录' : '还没有 reviewer agent 的审核记录'}

## 人的审核和反馈

- ${human ? '已有人在这个 PR 上留下审核或反馈' : '还没有人在这个 PR 上留下审核或反馈'}
- ${merged ? '这个 PR 已经合并' : '合并仍要等人决定'}
`
}

function taskMarkdown(facts, ref, repo) {
  const title = titleFor(ref, facts, repo)
  const wt = facts.worktree || {}
  const branch = facts.branch || {}
  const pr = facts.pr || {}
  const repoName = path.basename(path.resolve(repo || '')) || '当前仓库'
  const prLine = pr && pr.exists
    ? `PR #${pr.number} ${pr.merged ? '已合并' : pr.state === 'closed' ? '已关闭' : '待审阅'}`
    : '还没有 PR'
  const local = Boolean(wt.path)
  return `---
title: ${yamlTitle(title)}
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# ${title}

## 这个任务在干什么

- ${pr && pr.title ? pr.title : title}
- 给人看的现状走 markdown 加 MarkBrief
- 打开详情时先读上一份简报，再核对事实指纹

## 在项目里的角色

- 这是 \`${repoName}\` 里的一条任务
- 任务图上它是 ${pr && pr.number ? 'PR #' + pr.number : ref.taskId}
- ${local ? '本地 worktree 在 `' + wt.path + '`' : '这个任务当前没有本地 worktree'}

## 三层怎么看

- 硬层已经存在：本地目录、提交、分支、PR
- 软层是任务、Worktree、Branch、PR 四份 markdown
- 人打开详情先看任务 MarkBrief，再按需切到三个维度
- 指纹对不上时只标过期，点更新后按当前事实重写

## 现状

- git 阶段是 ${prLine}
- 当前分支 \`${branch.name || ''}\`，HEAD \`${branch.head || ''}\`
- ${local ? (wt.dirtyCount ? 'worktree 还有未提交 ' + wt.dirtyCount : 'worktree 干净') : '没有本地 worktree，现状以远端分支和 PR 为准'}
- 当前简报留在本地并覆盖

## 下一步

- 先看这份任务简报，确认任务本身讲清楚了没有
- 再分别看 Worktree、Branch、PR 三份现状简报
`
}

// A brief that describes PR facts may only be generated from live PR facts; generation from a
// stale cache or an error would stamp an unknown state as current.
function requireLivePr(facts, dim) {
  if (dim === 'worktree' || dim === 'branch') return
  if (facts.source !== 'live') {
    throw new Error('GitHub 拿不到 live PR 数据（' + (facts.staleReason || '未知原因') + '），不生成简报')
  }
}

export async function refreshBrief(repo, taskId, dim, task, facts) {
  if (!DIMS.includes(dim)) throw new Error('dim 只能是 task、worktree、branch 或 pr')
  const projectPath = (task && (task.projectPath || task.repoPath)) || repo
  const ref = (task && task.ref) || { taskId, kind: taskId.startsWith('worktree-') ? 'worktree' : 'branch', branch: (task && task.branch) || null, slug: taskId.replace(/^worktree-/, '') }
  let snapshot = facts
  if (!snapshot) {
    snapshot = await collectFacts((task && task.worktreePath) || projectPath, { prNumber: task && task.prNumber })
  }
  requireLivePr(snapshot, dim)
  let markdown = ''
  if (dim === 'worktree') markdown = worktreeMarkdown(snapshot)
  else if (dim === 'branch') markdown = branchMarkdown(snapshot)
  else if (dim === 'pr') markdown = prMarkdown(snapshot)
  else markdown = taskMarkdown(snapshot, ref, projectPath)
  // Stamp the brief with the fingerprint of the generation-time fact snapshot (the same facts
  // the agent described). If facts move on during generation the brief reads Stale.
  const fingerprint = fingerprintFor(snapshot, dim)
  const writtenAt = new Date().toISOString()
  const stamped = writeStamp(markdown, fingerprint, writtenAt)
  const file = dimBriefWritePath(taskId, dim, projectPath)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = file + '.tmp-' + process.pid
  fs.writeFileSync(tmp, stamped)
  fs.renameSync(tmp, file)
  const freshness = await briefFreshness(repo, taskId, dim, task, snapshot)
  return { ok: true, taskId, dim, file, fingerprint, freshness }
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
