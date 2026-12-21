import fs from 'node:fs'
import path from 'node:path'
import { resolveTask } from './git.mjs'
import { recordEvidence } from './evidence.mjs'
import { runTestdata } from './testdata.mjs'

function findVerificationAssets(wtPath) {
  const hits = []
  const candidates = [
    path.join(wtPath, 'verification'),
    path.join(wtPath, 'testdata'),
    path.join(wtPath, '.cursor', 'skills'),
    path.join(wtPath, '.claude', 'skills'),
  ]
  for (const dir of candidates) {
    if (!fs.existsSync(dir)) continue
    if (dir.endsWith('skills')) {
      for (const name of fs.readdirSync(dir)) {
        if (name.startsWith('verify-')) hits.push(path.join(dir, name))
      }
    } else {
      hits.push(dir)
    }
  }
  return hits
}

export function inspectVerification(repo, taskId) {
  const task = resolveTask(repo, taskId)
  if (!task) throw new Error('找不到任务：' + taskId)
  const assets = findVerificationAssets(task.path)
  const testdata = runTestdata(repo)
  if (!assets.length) {
    return {
      taskId: task.taskId,
      state: 'Absent',
      red: true,
      green: false,
      assets,
      testdata,
      reason: '任务 worktree 里还没有 verification / testdata / verify-* 资产，视为先红',
    }
  }
  const green = testdata.ok
  return {
    taskId: task.taskId,
    state: green ? 'Green' : 'Red',
    red: !green,
    green,
    assets,
    testdata,
    reason: green ? 'verification 资产存在且 testdata 通过' : 'verification 资产存在但 testdata 未通过',
  }
}

export function runVerify(repo, taskId, expect = 'green') {
  const inspected = inspectVerification(repo, taskId)
  const matched = expect === 'red' ? inspected.red : inspected.green
  const evidence = recordEvidence(repo, taskId, {
    kind: expect === 'red' ? 'red' : 'green',
    commands: [`verify --expect ${expect}`],
    report: inspected,
  })
  return {
    ...inspected,
    expect,
    matched,
    evidence,
  }
}
