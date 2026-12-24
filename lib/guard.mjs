import { dirtyFiles, resolveTask } from './git.mjs'
import { evidenceStatus } from './evidence.mjs'
import { loadLifecycle } from './lifecycle.mjs'

const VERIFY_PATH = /(^|\/)(verification|testdata|fixtures|oracle)(\/|$)|(^|\/)verify-[^/]+|(^|\/)\.claude\/skills\/verify-|(^|\/)\.cursor\/skills\/verify-/

export function changedPaths(wtPath) {
  return dirtyFiles(wtPath).map((line) => line.slice(3).trim().replace(/^.* -> /, ''))
}

export function pathGuard(role, paths) {
  const hits = paths.filter((p) => VERIFY_PATH.test(p))
  if (role === 'dev' && hits.length) {
    return { ok: false, role, hits, reason: 'dev 不能改 verification / testdata / fixtures / oracle' }
  }
  if (role === 'verifier' && paths.length && hits.length !== paths.length) {
    const product = paths.filter((p) => !VERIFY_PATH.test(p))
    return { ok: false, role, hits: product, reason: 'verifier 不改产品代码，只改验证资产' }
  }
  return { ok: true, role, hits, reason: '路径门禁通过' }
}

export function evalInvariants(task, liveEvidence) {
  const phase = task.phase
  const specGatePhases = ['VerifyFirst', 'Implementing', 'VerifyRun', 'PRReview', 'Merged']
  const checksPhases = ['Implementing', 'VerifyRun', 'PRReview', 'Merged']
  const SpecGate = !specGatePhases.includes(phase) || task.specApproved
  const ChecksBeforeDev = !checksPhases.includes(phase) || (task.verify !== 'Absent' && task.redObserved)
  const NoMergeWithoutFreshGreen = phase !== 'Merged' || task.mergeVia === 'bypass' || (task.verify === 'Green' && liveEvidence === 'Fresh')
  const NoProtoDirectMerge = phase !== 'Merged' || (task.specApproved && !(task.branch || '').startsWith('proto/'))
  return {
    SpecGate,
    ChecksBeforeDev,
    NoMergeWithoutFreshGreen,
    NoProtoDirectMerge,
    ok: SpecGate && ChecksBeforeDev && NoMergeWithoutFreshGreen && NoProtoDirectMerge,
  }
}

export function runGuard(repo, taskId, role = 'dev') {
  const taskMeta = resolveTask(repo, taskId)
  if (!taskMeta) throw new Error('找不到任务：' + taskId)
  const board = loadLifecycle(repo)
  const task = board.tasks.find((item) => item.taskId === taskMeta.taskId) || {
    ...taskMeta,
    phase: 'Implementing',
    specApproved: false,
    verify: 'Absent',
    redObserved: false,
  }
  const live = evidenceStatus(repo, taskMeta.taskId)
  const paths = changedPaths(taskMeta.path)
  const invariants = evalInvariants(task, live.freshness)
  const pathsOk = pathGuard(role, paths)
  const protoMerge = {
    ok: !(task.phase === 'Merged' && (task.branch || '').startsWith('proto/')),
    reason: (task.branch || '').startsWith('proto/') ? 'proto 分支禁止合并' : '非 proto 分支',
  }
  return {
    taskId: taskMeta.taskId,
    role,
    phase: task.phase,
    branch: task.branch,
    dirtyPaths: paths,
    invariants,
    pathGuard: pathsOk,
    protoMerge,
    evidence: live.freshness,
    ok: invariants.ok && pathsOk.ok && protoMerge.ok,
  }
}
