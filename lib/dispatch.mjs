import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { runBrief } from './brief.mjs'
import { recordEvidence } from './evidence.mjs'
import { resolveTask } from './git.mjs'

const DISTRO = process.env.TASK_WINDOW_WSL_DISTRO || 'Ubuntu-20.04'

function launch(ade, wtPath, dryRun) {
  if (ade === 'orca') {
    const bin = fs.existsSync('/home/lyc/.orca/cli/bin/orca') ? '/home/lyc/.orca/cli/bin/orca' : 'orca'
    const args = ['worktree', 'activate', '--worktree', `path:${wtPath}`, '--json']
    if (dryRun) return { ok: true, dryRun: true, command: [bin, ...args] }
    const child = spawn(bin, args, { detached: true, stdio: 'ignore' })
    child.unref()
    return { ok: true, started: true, pid: child.pid, command: [bin, ...args] }
  }
  if (ade === 'cursor') {
    const bin = fs.existsSync('/mnt/d/cursor/Cursor.exe') ? '/mnt/d/cursor/Cursor.exe' : 'cursor'
    const args = ['--remote', `wsl+${DISTRO}`, wtPath]
    if (dryRun) return { ok: true, dryRun: true, command: [bin, ...args] }
    const child = spawn(bin, args, { detached: true, stdio: 'ignore' })
    child.unref()
    return { ok: true, started: true, pid: child.pid, command: [bin, ...args] }
  }
  throw new Error('未知 ADE：' + ade)
}

export async function runDispatch(repo, taskId, role, ade = 'cursor', dryRun = false) {
  const task = resolveTask(repo, taskId)
  if (!task) throw new Error('找不到任务：' + taskId)
  const brief = await runBrief(repo, task.taskId, role)
  const evidence = recordEvidence(repo, task.taskId, {
    kind: 'dispatch',
    commands: [`dispatch ${role} ${ade}`],
    report: { role, ade, brief: brief.markdown, phase: brief.phase },
    markdown: brief.markdown,
  })
  const opened = launch(ade, task.path, dryRun)
  return {
    ok: true,
    taskId: task.taskId,
    role,
    ade,
    worktree: task.path,
    briefPathHint: evidence.runId,
    evidence,
    launch: opened,
    brief: brief.markdown,
  }
}
