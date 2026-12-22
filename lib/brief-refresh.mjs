import fs from 'node:fs'
import path from 'node:path'
import { writeBriefWithAgent } from './agent-brief.mjs'
import { briefFreshness, stampBrief } from './brief-freshness.mjs'
import { dimBriefWritePath } from './brief-path.mjs'
import { NSTACK_ROOT } from './paths.mjs'

const DIMS = ['task', 'worktree', 'branch', 'pr']
const SKILL_BY_DIM = {
  task: 'task-status',
  worktree: 'worktree-status',
  branch: 'branch-status',
  pr: 'pr-status',
}

function readSkill(skill) {
  const file = path.join(NSTACK_ROOT, 'skills', skill, 'SKILL.md')
  if (!fs.existsSync(file)) throw new Error('找不到现状 skill：' + file)
  return fs.readFileSync(file, 'utf8').trim()
}

function briefPrompt(repo, taskId, dim, task, file) {
  const projectPath = (task && task.projectPath) || repo
  const worktreePath = repo || projectPath
  const branch = (task && task.branch) || '（未知）'
  const worktreeName = (task && task.worktreeName) || path.basename(worktreePath)
  const repoName = path.basename(path.resolve(projectPath))
  const remoteOnly = Boolean(task && task.remoteOnly)
  return [
    `为任务台写一份「${dim}」现状简报，严格按下面这份 skill 写。`,
    '',
    '## Skill',
    readSkill(SKILL_BY_DIM[dim]),
    '',
    '## 当前现场',
    `- 身份键：repo=${repoName}（${projectPath}），taskId=${taskId}`,
    `- 项目根目录：${projectPath}`,
    `- 这个 skill 要看的 worktree：${worktreePath}`,
    `- worktree 名：${worktreeName}`,
    `- 分支：${branch}`,
    ...(task && task.prNumber ? [`- 任务 PR：#${task.prNumber}`] : []),
    ...(remoteOnly ? ['- 这个任务没有本地 worktree，按该任务的分支和 PR 现场分析，不要被当前检出分支带偏'] : []),
    `- 输出文件：${file}`,
    '',
    '## 这次要求',
    '- 先读现场：git status、git diff、未跟踪文件的内容、git log、相关文档和代码。不要只看文件名就下结论。',
    '- 按 skill 的要求写软事实和篇幅，内容来自当前这份 worktree；不要复述面板硬事实，不要写空泛套话或写死模板。',
    `- 只覆盖写入这一个文件：${file}。保留 skill 要求的 frontmatter（title、markmap）和 markdown 结构，不要写 fingerprint 和 writtenAt，调用方会盖。`,
    '- 不要修改任何其他文件。完成后只回复一句简短确认。',
  ].join('\n')
}

export async function refreshBrief(repo, taskId, dim, task) {
  if (!DIMS.includes(dim)) throw new Error('dim 只能是 task、worktree、branch 或 pr')
  const projectPath = (task && task.projectPath) || repo
  const file = dimBriefWritePath(taskId, dim, projectPath)
  const prompt = briefPrompt(repo, taskId, dim, task, file)
  const agent = await writeBriefWithAgent({
    prompt,
    cwd: repo,
    file,
    extraDirs: [path.dirname(file), projectPath],
  })
  const freshness = await stampBrief(repo, taskId, dim, task)
  return { ok: true, taskId, dim, file, freshness, agent }
}

export async function refreshStaleBriefs(repo, taskId, dim, task, force) {
  if (dim) return refreshBrief(repo, taskId, dim, task)
  const rows = []
  for (const item of DIMS) {
    if (force) {
      rows.push(await refreshBrief(repo, taskId, item, task))
      continue
    }
    const current = await briefFreshness(repo, taskId, item, task)
    if (current.freshness !== 'Fresh') rows.push(await refreshBrief(repo, taskId, item, task))
    else rows.push(current)
  }
  return { ok: true, taskId, briefs: rows }
}
