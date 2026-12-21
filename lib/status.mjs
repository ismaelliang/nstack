import { dirtyFiles, resolveTask } from './git.mjs'
import { evidenceStatus } from './evidence.mjs'
import { availableGates, loadLifecycle } from './lifecycle.mjs'

export function runStatus(repo, taskId) {
  const board = loadLifecycle(repo)
  if (!taskId) {
    return {
      repo,
      tasks: board.tasks.map((task) => ({
        ...task,
        evidenceNow: evidenceStatus(repo, task.taskId).freshness,
        gates: availableGates(task),
      })),
    }
  }
  const task = board.tasks.find((item) => item.taskId === taskId) || null
  const resolved = resolveTask(repo, taskId)
  if (!resolved) throw new Error('找不到任务：' + taskId)
  const life = task || {
    taskId: resolved.taskId,
    path: resolved.path,
    branch: resolved.branch,
    head: resolved.head,
    dirty: dirtyFiles(resolved.path).length,
    phase: resolved.taskId === 'main' ? 'Merged' : 'Implementing',
    specApproved: false,
    verify: 'Absent',
    evidence: 'None',
    redObserved: false,
    history: [],
  }
  const evidence = evidenceStatus(repo, life.taskId)
  return {
    repo,
    task: {
      ...life,
      evidenceNow: evidence.freshness,
      evidence,
      gates: availableGates(life),
    },
  }
}
