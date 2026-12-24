import { loadLifecycleLive, storedTaskRefs } from './lifecycle.mjs'
import { resolveTask } from './identity.mjs'

export async function runStatus(repo, taskId) {
  const board = await loadLifecycleLive(repo)
  if (!taskId) {
    return {
      repo,
      prMeta: board.prMeta || null,
      tasks: board.tasks.map((task) => ({ ...task, gates: task.gates || [] })),
    }
  }
  const resolved = await resolveTask(repo, taskId, { storedRefs: storedTaskRefs(repo) })
  const canonical = resolved ? resolved.taskId : String(taskId)
  const task = board.tasks.find((item) => item.taskId === canonical || item.taskId === taskId) || null
  if (!task) throw new Error('找不到任务：' + taskId)
  return { repo, task }
}

export const runStatusLive = runStatus
