import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { dirtyFiles, listWorktrees, taskIdFor } from './git.mjs'
import { evidenceStatus } from './evidence.mjs'
import { appendDecision } from './decisions.mjs'
import { runVerify } from './verify.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const STORE = path.join(ROOT, 'data', 'lifecycle.json')

export const PHASES = [
  'Prototyping',
  'SpecDraft',
  'SpecReview',
  'VerifyFirst',
  'Implementing',
  'VerifyRun',
  'PRReview',
  'Merged',
  'Rejected',
]

export const GATES = {
  'confirm-direction': { from: ['Prototyping'], to: 'SpecDraft', role: 'human', tla: 'HumanAdoptDirection' },
  'drop-prototype': { from: ['Prototyping'], to: 'Rejected', role: 'human', tla: 'HumanDropPrototype' },
  'submit-spec': { from: ['SpecDraft'], to: 'SpecReview', role: 'lead', tla: 'LeadSubmitSpec' },
  'request-spec-changes': { from: ['SpecReview'], to: 'SpecDraft', role: 'human', tla: 'HumanRequestSpecChanges' },
  'reject-spec': { from: ['SpecReview'], to: 'Rejected', role: 'human', tla: 'HumanRejectSpec' },
  'approve-spec': { from: ['SpecReview'], to: 'VerifyFirst', role: 'human', tla: 'HumanApproveSpec' },
  'observe-red': { from: ['VerifyFirst'], to: 'Implementing', role: 'verifier', tla: 'VerifierWriteRedChecks' },
  'submit-impl': { from: ['Implementing'], to: 'VerifyRun', role: 'dev', tla: 'DevSubmitForVerify' },
  'mark-green': { from: ['VerifyRun'], to: 'PRReview', role: 'verifier', tla: 'VerifierPass' },
  'verify-fail': { from: ['VerifyRun'], to: 'Implementing', role: 'verifier', tla: 'VerifierFail' },
  'push-to-pr': { from: ['PRReview'], to: 'PRReview', role: 'dev', tla: 'DevPushToPR' },
  'request-changes': { from: ['PRReview'], to: 'Implementing', role: 'human', tla: 'HumanRequestChanges' },
  'human-merge': { from: ['PRReview'], to: 'Merged', role: 'human', tla: 'HumanMergePR' },
  reject: { from: PHASES.filter((p) => p !== 'Merged' && p !== 'Rejected'), to: 'Rejected', role: 'human', tla: 'Reject' },
}

function readStore() {
  try {
    return JSON.parse(fs.readFileSync(STORE, 'utf8'))
  } catch {
    return { tasks: {} }
  }
}

function writeStore(store) {
  fs.mkdirSync(path.dirname(STORE), { recursive: true })
  fs.writeFileSync(STORE, JSON.stringify(store, null, 2))
}

function defaultPhase(wt) {
  if ((wt.branch || '').startsWith('proto/')) return 'Prototyping'
  if (wt.taskId === 'main') return 'Merged'
  return 'Implementing'
}

export function loadLifecycle(repo) {
  const store = readStore()
  const tasks = listWorktrees(repo)
    .map((wt) => {
      const taskId = taskIdFor(wt, repo)
      const saved = store.tasks[taskId] || {}
      const dirty = dirtyFiles(wt.path)
      return {
        taskId,
        path: wt.path,
        branch: wt.branch,
        head: wt.head,
        dirty: dirty.length,
        phase: saved.phase || defaultPhase({ ...wt, taskId }),
        specApproved: Boolean(saved.specApproved),
        verify: saved.verify || 'Absent',
        evidence: saved.evidence || 'None',
        redObserved: Boolean(saved.redObserved),
        history: saved.history || [],
        saved: Boolean(store.tasks[taskId]),
      }
    })
    .filter((task) => {
      if (task.taskId !== 'main') return true
      const onDefault = !task.branch || task.branch === 'main' || task.branch === 'master'
      return !onDefault || task.dirty > 0 || task.saved
    })
    .map(({ saved, ...task }) => task)
  return { repo, phases: PHASES, tasks }
}

function assertRole(gate, actor) {
  if (gate.role === 'human') {
    if (actor !== 'human') throw new Error(`关卡需要 human，当前是 ${actor}`)
    return
  }
  if (actor !== gate.role && actor !== 'human') {
    throw new Error(`关卡需要 ${gate.role}，当前是 ${actor}`)
  }
}

export function applyGate(repo, taskId, action, actor = 'human', reason = '') {
  const gate = GATES[action]
  if (!gate) throw new Error('未知关卡：' + action)
  assertRole(gate, actor)
  const board = loadLifecycle(repo)
  const task = board.tasks.find((item) => item.taskId === taskId)
  if (!task) throw new Error('找不到任务：' + taskId)
  if (!gate.from.includes(task.phase)) {
    throw new Error(`关卡 ${action} 不能从 ${task.phase} 进入`)
  }

  const live = evidenceStatus(repo, task.taskId)
  let verifyResult = null
  const next = {
    phase: gate.to,
    specApproved: task.specApproved,
    verify: task.verify,
    evidence: live.freshness === 'None' ? 'None' : live.freshness,
    redObserved: task.redObserved,
    history: task.history || [],
  }

  if (action === 'approve-spec') next.specApproved = true
  if (action === 'request-spec-changes') {
    next.specApproved = false
    next.verify = 'Absent'
    next.redObserved = false
    next.evidence = 'Stale'
  }
  if (action === 'observe-red') {
    if (!task.specApproved) throw new Error('SpecGate：规格未批准，不能进入实现')
    verifyResult = runVerify(repo, task.taskId, 'red')
    if (!verifyResult.matched) throw new Error('验证先行要求先看到红：' + verifyResult.reason)
    next.verify = 'Red'
    next.redObserved = true
    next.evidence = 'None'
  }
  if (action === 'submit-impl') {
    if (!task.specApproved) throw new Error('SpecGate：规格未批准，dev 不能提交实现')
    if (!task.redObserved || task.verify === 'Absent') {
      throw new Error('ChecksBeforeDev：还没有观察到先红，不能提交实现')
    }
    next.evidence = 'Stale'
  }
  if (action === 'mark-green') {
    verifyResult = runVerify(repo, task.taskId, 'green')
    if (!verifyResult.matched) throw new Error('验证未转绿：' + verifyResult.reason)
    const after = evidenceStatus(repo, task.taskId)
    if (after.freshness !== 'Fresh') throw new Error('转绿后证据必须绑定当前干净 HEAD')
    next.verify = 'Green'
    next.evidence = 'Fresh'
  }
  if (action === 'verify-fail') {
    next.verify = 'Red'
    next.evidence = 'Stale'
  }
  if (action === 'push-to-pr' || action === 'request-changes') {
    next.evidence = 'Stale'
  }
  if (action === 'human-merge') {
    if ((task.branch || '').startsWith('proto/')) {
      throw new Error('NoProtoDirectMerge：proto 分支不能合并')
    }
    if (!task.specApproved) throw new Error('NoProtoDirectMerge / SpecGate：未批准规格不能合并')
    if (!(task.verify === 'Green' && live.freshness === 'Fresh' && task.dirty === 0)) {
      throw new Error('NoMergeWithoutFreshGreen：合并前需要绿验证、新鲜证据、干净 worktree')
    }
    next.evidence = 'Fresh'
  }

  next.history = [
    ...(task.history || []),
    { at: new Date().toISOString(), action, actor, from: task.phase, to: gate.to, tla: gate.tla },
  ].slice(-40)

  const store = readStore()
  store.tasks[taskId] = next
  writeStore(store)
  appendDecision({
    taskId,
    phase: gate.to,
    action,
    actor,
    reason: reason || gate.tla,
    evidence: verifyResult?.evidence?.runId || live.latest?.runId || '',
    result: `${task.phase} -> ${gate.to}`,
  })
  return loadLifecycle(repo).tasks.find((item) => item.taskId === taskId)
}

export function availableGates(task) {
  return Object.entries(GATES)
    .filter(([, gate]) => gate.from.includes(task.phase))
    .map(([id, gate]) => ({ id, role: gate.role, to: gate.to, tla: gate.tla }))
}
