import { loadLifecycle } from './lifecycle.mjs'
import { evidenceStatus } from './evidence.mjs'
import { runTestdata } from './testdata.mjs'
import { runGuard } from './guard.mjs'
import { inspectVerification } from './verify.mjs'
import { readDecisions } from './decisions.mjs'

export function runOverview(repo, taskId) {
  const board = loadLifecycle(repo)
  const testdata = runTestdata(repo)
  const tasks = taskId ? board.tasks.filter((t) => t.taskId === taskId) : board.tasks
  if (taskId && !tasks.length) throw new Error('找不到任务：' + taskId)

  const lines = [
    '# nathan-mode overview',
    '',
    `仓库：\`${repo}\``,
    `test-as-data：${testdata.ok ? '通过' : '失败'} ${testdata.passed}/${(testdata.cases || []).length}`,
    '',
    '| 任务 | 阶段 | 规格 | 验证 | 证据 | dirty | 不变量 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ]

  for (const task of tasks) {
    const live = evidenceStatus(repo, task.taskId)
    const guard = runGuard(repo, task.taskId, 'human')
    lines.push(
      `| ${task.taskId} | ${task.phase} | ${task.specApproved ? '已批准' : '未批准'} | ${task.verify} | ${live.freshness} | ${task.dirty} | ${guard.invariants.ok ? '成立' : '打破'} |`,
    )
  }

  lines.push('', '## 任务细节', '')
  for (const task of tasks) {
    const live = evidenceStatus(repo, task.taskId)
    const verify = inspectVerification(repo, task.taskId)
    const decisions = readDecisions(task.taskId).slice(-5)
    lines.push(`### ${task.taskId}`)
    lines.push('')
    lines.push(`- 分支：\`${task.branch || '—'}\``)
    lines.push(`- worktree：\`${task.path}\``)
    lines.push(`- HEAD：\`${task.head}\``)
    lines.push(`- 阶段：${task.phase}`)
    lines.push(`- 验证资产：${verify.state} · ${verify.reason}`)
    lines.push(`- 证据：${live.freshness}`)
    if (live.latest) lines.push(`- 最近 run：\`${live.latest.runId}\` @ \`${live.latest.git?.commit}\``)
    if (decisions.length) {
      lines.push('- 最近决策：')
      for (const row of decisions) lines.push(`  - ${row.at} ${row.action} ${row.result}`)
    } else {
      lines.push('- 最近决策：无')
    }
    lines.push('')
  }

  lines.push('## 待人决策')
  lines.push('')
  const pending = tasks.flatMap((task) => {
    if (task.phase === 'Prototyping') return [`- ${task.taskId}：确认原型方向或放弃`]
    if (task.phase === 'SpecReview') return [`- ${task.taskId}：批准规格、要求修改或否决`]
    if (task.phase === 'PRReview') return [`- ${task.taskId}：审核证据后合并或打回`]
    return []
  })
  lines.push(...(pending.length ? pending : ['- 当前没有等人拍板的关卡']))
  lines.push('')
  return { markdown: lines.join('\n'), testdata, tasks: tasks.map((t) => t.taskId) }
}
