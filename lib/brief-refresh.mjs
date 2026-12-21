import fs from 'node:fs'
import path from 'node:path'
import { runDimFacts } from './dim-facts.mjs'
import { briefFreshness, stampBrief } from './brief-freshness.mjs'
import { dimBriefWritePath, isHostRepo } from './brief-path.mjs'

const DIMS = ['task', 'worktree', 'branch', 'pr']

function briefPath(taskId, dim, repo) {
  return dimBriefWritePath(taskId, dim, repo)
}

function yamlTitle(title) {
  return String(title || '现状').replace(/\n/g, ' ')
}

function worktreeMarkdown(facts) {
  const counts = facts.counts || {}
  const dirty = facts.dirty || 0
  const clean = dirty === 0
  const remoteOnly = Boolean(facts.remoteOnly)
  return `---
title: Worktree 现状
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# Worktree 现状

- ${remoteOnly ? '这个任务当前没有本地 worktree' : clean ? '这个目录当前没有未提交改动' : '这个目录就是当前任务现场，还有未提交改动'}

## 目录

- 路径：\`${remoteOnly ? '没有本地目录' : facts.path || ''}\`
- 当前分支：\`${facts.branch || ''}\`

## 未提交

- 修改 ${counts.modified || 0}，未跟踪 ${counts.untracked || 0}，合计 ${dirty}
- ${clean ? '工作区干净，任务图上的提交可以代表当前目录' : '这些改动还没有进入当前分支的提交'}

## 对人意味着什么

- ${clean ? '现在可以按已提交内容理解这个 worktree' : '先看这些未提交改动属于哪次工作，再决定要不要提交'}
- 打开详情时用事实指纹判断这份简报是否还新鲜
`
}

function branchMarkdown(facts) {
  const commits = facts.commits || []
  const synced = facts.upstream && facts.ahead === 0 && facts.behind === 0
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

- \`${facts.name || ''}\` ${synced ? '本地和 remote 一致' : '本地和 remote 还没有对齐'}，HEAD 是 \`${facts.head || ''}\`
- 相对 \`${facts.base || '基线'}\` 有 ${commits.length} 个提交

## 本地

- 分支：\`${facts.name || ''}\`
- HEAD：\`${facts.head || ''}\`
- 相对 \`${facts.base || '基线'}\` 的提交：
${commitLines}

## Remote

- upstream：\`${facts.upstream || '没有 upstream'}\`
- 领先 ${facts.ahead ?? '未知'}，落后 ${facts.behind ?? '未知'}
- ${synced ? '已推提交和 remote 分支一致' : '本地和 remote 不一致，需要先看领先或落后'}

## 对人意味着什么

- 用这条分支可以理解已经提交的工作
- 未提交改动要看 Worktree 简报
`
}

function prMarkdown(facts) {
  if (!facts || !facts.exists) {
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
  const merged = Boolean(facts.merged)
  const closed = facts.state === 'closed' && !merged
  const status = merged ? '已合并' : closed ? '已关闭' : facts.draft ? '草稿' : '待审阅'
  const agent = (facts.agentReviews || []).length
  const human = (facts.humanReviews || []).length
  return `---
title: PR 现状
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# PR 现状

- PR #${facts.number} ${status}
- 提交者已写说明并附上验证材料
- ${agent ? 'reviewer agent 已留下 ' + agent + ' 条反馈' : 'reviewer agent 还没有留下审核反馈'}
- ${human ? '人已留下 ' + human + ' 条反馈' : '人还没有留下审核反馈'}

## 状态

- 编号：#${facts.number}
- 状态：${status}${facts.draft ? '，草稿' : ''}${merged ? '' : '，还没合并'}
- 提交者：\`${facts.submitter || ''}\`
- 链接：[在 GitHub 打开](${facts.url || ''})
- 标题：${facts.title || ''}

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

function taskTitle(worktree, branch, pr, task, repo) {
  if (task && (task.what || task.title)) return task.what || task.title
  if (pr && pr.title) return pr.title
  if (task && task.worktreeName) return task.worktreeName
  if (branch && branch.name) return branch.name
  if (worktree && worktree.path) return path.basename(worktree.path)
  return path.basename(repo || '') || '任务'
}

function taskMarkdown(worktree, branch, pr, task, repo) {
  const title = taskTitle(worktree, branch, pr, task, repo)
  const repoName = path.basename(path.resolve(repo || '')) || '当前仓库'
  const prLine = pr && pr.exists
    ? `PR #${pr.number} ${pr.merged ? '已合并' : pr.state === 'closed' ? '已关闭' : '待审阅'}`
    : '还没有 PR'
  const local = !(task && task.remoteOnly) && Boolean(worktree && worktree.path)
  const doing = (task && task.what) || (pr && pr.title) || title
  const host = isHostRepo(repo) && /^(pr-1|branch-proto\/window-color|host\/window-color|worktree-proto-window-color)$/.test(String((task && task.id) || ''))
  if (host) {
    return `---
title: 窗口颜色原型
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# 窗口颜色原型

## 这个任务在干什么

- 验证人用任务图管理任务、worktree、branch、PR
- 给人看的现状走 markdown 加 MarkBrief
- 打开详情时先读上一份简报，再核对事实指纹

## 在项目里的角色

- 这是 \`orca-plugin\` 里的一条原型任务
- 任务图上它是 ${pr && pr.number ? 'PR #' + pr.number : '当前任务'}
- 它把独立任务台、Tint 窗口颜色、nat 生命周期串在同一条线上

## 三层怎么看

- 硬层已经存在：本地目录、提交、分支、PR、验证截图和视频
- 软层是任务、Worktree、Branch、PR 四份 markdown
- 人打开详情先看任务 MarkBrief，再按需切到三个维度
- 指纹对不上时只标过期，点更新后按当前事实重写

## 现状

- git 阶段是 ${prLine}
- 当前分支 \`${branch.name || ''}\`，HEAD \`${branch.head || ''}\`
- worktree ${worktree.dirty ? '还有未提交 ' + worktree.dirty : '干净'}
- 当前简报留在本地并覆盖

## 下一步

- 先看这份任务简报，确认任务本身讲清楚了没有
- 再分别看 Worktree、Branch、PR 三份现状简报
`
  }
  return `---
title: ${yamlTitle(title)}
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# ${title}

## 这个任务在干什么

- ${doing}
- 给人看的现状走 markdown 加 MarkBrief
- 打开详情时先读上一份简报，再核对事实指纹

## 在项目里的角色

- 这是 \`${repoName}\` 里的一条任务
- 任务图上它是 ${pr && pr.number ? 'PR #' + pr.number : (task && task.id) || '当前任务'}
- ${local ? '本地 worktree 在 `' + worktree.path + '`' : '这个任务当前没有本地 worktree'}

## 三层怎么看

- 硬层已经存在：本地目录、提交、分支、PR
- 软层是任务、Worktree、Branch、PR 四份 markdown
- 人打开详情先看任务 MarkBrief，再按需切到三个维度
- 指纹对不上时只标过期，点更新后按当前事实重写

## 现状

- git 阶段是 ${prLine}
- 当前分支 \`${branch.name || (task && task.branch) || ''}\`，HEAD \`${branch.head || ''}\`
- ${local ? (worktree.dirty ? 'worktree 还有未提交 ' + worktree.dirty : 'worktree 干净') : '没有本地 worktree，现状以远端分支和 PR 为准'}
- 当前简报留在本地并覆盖

## 下一步

- 先看这份任务简报，确认任务本身讲清楚了没有
- 再分别看 Worktree、Branch、PR 三份现状简报
`
}

export async function refreshBrief(repo, taskId, dim, task) {
  if (!DIMS.includes(dim)) throw new Error('dim 只能是 task、worktree、branch 或 pr')
  const file = briefPath(taskId, dim, (task && task.projectPath) || repo)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  let markdown = ''
  if (dim === 'worktree') {
    markdown = worktreeMarkdown((await runDimFacts(repo, 'worktree', task)).worktree)
  } else if (dim === 'branch') {
    markdown = branchMarkdown((await runDimFacts(repo, 'branch', task)).branch)
  } else if (dim === 'pr') {
    markdown = prMarkdown((await runDimFacts(repo, 'pr', task)).pr)
  } else {
    const [worktree, branch, pr] = await Promise.all([
      runDimFacts(repo, 'worktree', task),
      runDimFacts(repo, 'branch', task),
      runDimFacts(repo, 'pr', task),
    ])
    markdown = taskMarkdown(worktree.worktree, branch.branch, pr.pr, { ...(task || {}), id: taskId }, (task && task.projectPath) || repo)
  }
  fs.writeFileSync(file, markdown)
  const freshness = await stampBrief(repo, taskId, dim, task)
  return { ok: true, taskId, dim, file, freshness }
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
