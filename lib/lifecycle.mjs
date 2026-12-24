// Task lifecycle: gates drive the process up to PRReview; approve-merge only records approval;
// reconcile observes GitHub PR merged and moves the phase to Merged with mergeVia=gate|bypass.
// Storage is per repository (data/lifecycle/<repoKey>.json), records outlive worktrees, and
// reads reconcile idempotently before projecting.

import fs from 'node:fs'
import path from 'node:path'
import { NSTACK_ROOT, repoKeyOf } from './paths.mjs'
import { dirtyFiles } from './git.mjs'
import { latestEvidence } from './evidence.mjs'
import { appendDecision } from './decisions.mjs'
import { runVerify } from './verify.mjs'
import { listTasks, resolveTask } from './identity.mjs'
import { prListFor } from './facts.mjs'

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
  'approve-merge': { from: ['PRReview'], to: 'PRReview', role: 'human', tla: 'HumanApproveMerge' },
  reject: { from: PHASES.filter((p) => p !== 'Merged' && p !== 'Rejected'), to: 'Rejected', role: 'human', tla: 'Reject' },
}

function storeFile(repo) {
  return path.join(NSTACK_ROOT, 'data', 'lifecycle', repoKeyOf(repo) + '.json')
}

function readStore(repo) {
  const file = storeFile(repo)
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (parsed && typeof parsed === 'object' && parsed.tasks && typeof parsed.tasks === 'object') return parsed
  } catch {
    // Fall through to the legacy store migration below.
  }
  const legacy = path.join(NSTACK_ROOT, 'data', 'lifecycle.json')
  try {
    const old = JSON.parse(fs.readFileSync(legacy, 'utf8'))
    const main = path.resolve(repo)
    const tasks = {}
    for (const [taskId, saved] of Object.entries((old && old.tasks) || {})) {
      if (!saved || typeof saved !== 'object') continue
      const savedPath = saved.path ? path.resolve(saved.path) : ''
      if (saved.repo === main || (savedPath && (savedPath === main || savedPath.startsWith(main + path.sep)))) {
        tasks[taskId] = saved
      }
    }
    if (Object.keys(tasks).length) {
      const migrated = { tasks }
      writeStore(repo, migrated)
      return migrated
    }
  } catch {
    // No legacy store.
  }
  return { tasks: {} }
}

function writeStore(repo, store) {
  const file = storeFile(repo)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = file + '.tmp-' + process.pid
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2))
  fs.renameSync(tmp, file)
}

function defaultPhase(ref) {
  if (ref.taskId === 'main') return 'Merged'
  if ((ref.branch || '').startsWith('proto/')) return 'Prototyping'
  return 'Implementing'
}

function evidenceFreshness(taskId, head, dirty) {
  const latest = latestEvidence(taskId)
  if (!latest) return 'None'
  const sameCommit = Boolean(head) && latest.git && latest.git.commit === head
  const clean = (dirty || 0) === 0 && !(latest.git && latest.git.dirty)
  return sameCommit && clean ? 'Fresh' : 'Stale'
}

function storedRefsFrom(store) {
  return Object.entries((store && store.tasks) || {})
    .filter(([, saved]) => saved && typeof saved === 'object')
    .map(([taskId, saved]) => ({
      taskId: saved.taskId || taskId,
      branch: saved.branch || null,
      worktreePath: saved.path || '',
      path: saved.path || '',
      head: saved.head || null,
      prNumber: saved.prNumber || null,
      aliases: Array.isArray(saved.aliases) ? saved.aliases : [],
    }))
}

export function storedTaskRefs(repo, store = readStore(repo)) {
  return storedRefsFrom(store)
}

function buildRows(repo, store) {
  const refs = listTasks(repo, { storedRefs: storedRefsFrom(store) })
  const rows = refs.map((ref) => {
    const saved = store.tasks[ref.taskId] || {}
    const head = ref.remoteOnly ? (saved.head || ref.head || null) : (ref.head || saved.head || null)
    const dirty = ref.remoteOnly || !ref.worktreePath ? 0 : dirtyFiles(ref.worktreePath).length
    const phase = saved.phase || defaultPhase(ref)
    const row = {
      taskId: ref.taskId,
      kind: ref.kind,
      path: ref.worktreePath || saved.path || '',
      branch: ref.branch ?? saved.branch ?? null,
      head,
      dirty,
      detached: Boolean(ref.detached || ref.kind === 'worktree'),
      remoteOnly: Boolean(ref.remoteOnly),
      phase,
      specApproved: Boolean(saved.specApproved),
      verify: saved.verify || 'Absent',
      evidence: saved.evidence || 'None',
      evidenceNow: evidenceFreshness(ref.taskId, head, dirty),
      redObserved: Boolean(saved.redObserved),
      mergeApproved: Boolean(saved.mergeApproved),
      mergeVia: saved.mergeVia || null,
      prNumber: saved.prNumber || ref.prNumber || null,
      prState: saved.prState || null,
      prMerged: saved.prMerged ?? null,
      prUrl: saved.prUrl || null,
      aliases: [...new Set([ref.taskId, ...(ref.aliases || []), ...(saved.aliases || [])])],
      history: saved.history || [],
    }
    row.gates = availableGates(row)
    return row
  })
  rows.sort((a, b) => (a.taskId === 'main' ? 1 : 0) - (b.taskId === 'main' ? 1 : 0))
  return rows
}

export function loadLifecycle(repo) {
  const store = readStore(repo)
  return { repo, phases: PHASES, tasks: buildRows(repo, store) }
}

function recordFromRow(row) {
  return {
    taskId: row.taskId,
    branch: row.branch || null,
    prNumber: row.prNumber || null,
    path: row.path || '',
    head: row.head || null,
    aliases: row.aliases || [],
    phase: row.phase,
    specApproved: Boolean(row.specApproved),
    verify: row.verify || 'Absent',
    evidence: row.evidence || 'None',
    redObserved: Boolean(row.redObserved),
    mergeApproved: Boolean(row.mergeApproved),
    mergeVia: row.mergeVia || null,
    prState: row.prState || null,
    prMerged: row.prMerged ?? null,
    prUrl: row.prUrl || null,
    history: row.history || [],
  }
}

function pullForTask(pulls, row) {
  const list = pulls || []
  if (row.prNumber) {
    const exact = list.find((pull) => Number(pull.number) === Number(row.prNumber))
    if (exact) return exact
  }
  if (!row.branch) return null
  const matches = list.filter((pull) => pull.headRef === row.branch).sort((a, b) => Number(b.number) - Number(a.number))
  return matches.find((pull) => pull.state === 'open' && !pull.merged) || matches[0] || null
}

export async function reconcile(repo) {
  const store = readStore(repo)
  const rows = buildRows(repo, store)
  const prsRes = await prListFor(repo)
  const prsKnown = Boolean(prsRes.ok || (prsRes.pulls || []).length)
  const nowIso = new Date().toISOString()
  const decisions = []
  let changed = false

  for (const row of rows) {
    if (row.taskId === 'main') continue
    let touched = false
    const liveFresh = evidenceFreshness(row.taskId, row.head, row.dirty)
    row.evidenceNow = liveFresh
    const pull = prsKnown ? pullForTask(prsRes.pulls, row) : null
    if (prsKnown && pull) {
      const prState = pull.merged ? 'merged' : pull.state
      if (row.prNumber !== pull.number) { row.prNumber = pull.number; touched = true }
      if (row.prState !== prState) { row.prState = prState; touched = true }
      if (row.prMerged !== Boolean(pull.merged)) { row.prMerged = Boolean(pull.merged); touched = true }
      if (pull.url && row.prUrl !== pull.url) { row.prUrl = pull.url; touched = true }
    }
    if (prsKnown && pull && pull.merged && (row.phase !== 'Merged' || !row.mergeVia)) {
      const gateOk = row.phase === 'PRReview'
        && row.mergeApproved
        && row.specApproved
        && row.verify === 'Green'
        && liveFresh === 'Fresh'
        && row.dirty === 0
        && !String(row.branch || '').startsWith('proto/')
        && !row.detached
      const from = row.phase
      row.phase = 'Merged'
      row.mergeVia = gateOk ? 'gate' : 'bypass'
      row.mergeApproved = false
      row.prMerged = true
      row.prState = 'merged'
      row.history = [
        ...(row.history || []),
        {
          at: nowIso,
          action: 'reconcile-merge',
          actor: 'system',
          from,
          to: 'Merged',
          tla: gateOk ? 'ReconcilePRMergeGated' : 'ReconcilePRMergeBypass',
          mergeVia: row.mergeVia,
        },
      ].slice(-40)
      touched = true
      decisions.push({
        taskId: row.taskId,
        phase: 'Merged',
        action: 'reconcile-merge',
        actor: 'system',
        reason: 'mergeVia=' + row.mergeVia,
        evidence: '',
        result: from + ' -> Merged',
      })
    }
    if (row.mergeApproved && row.phase !== 'Merged') {
      const stillOk = row.phase === 'PRReview'
        && row.specApproved
        && row.verify === 'Green'
        && liveFresh === 'Fresh'
        && row.dirty === 0
        && !String(row.branch || '').startsWith('proto/')
        && !row.detached
        && pull && !pull.merged && pull.state === 'open'
      if (!stillOk) {
        row.mergeApproved = false
        row.history = [
          ...(row.history || []),
          { at: nowIso, action: 'invalidate-merge-approval', actor: 'system', from: row.phase, to: row.phase, tla: 'MergeApprovalSound' },
        ].slice(-40)
        touched = true
      }
    }
    if (row.phase === 'Merged' && row.mergeVia !== 'bypass' && prsKnown && (!pull || !pull.merged)) {
      row.mergeMismatch = true
      row.mergeMismatchReason = 'phase=Merged 但 PR 尚未合并'
    } else {
      row.mergeMismatch = false
      row.mergeMismatchReason = null
    }
    if (touched) {
      store.tasks[row.taskId] = { ...(store.tasks[row.taskId] || {}), ...recordFromRow(row) }
      changed = true
    }
  }

  if (changed) {
    writeStore(repo, store)
    for (const decision of decisions) appendDecision(decision)
  }
  return rows
}

export async function loadLifecycleLive(repo) {
  const rows = await reconcile(repo)
  for (const row of rows) row.gates = availableGates(row)
  return { repo, phases: PHASES, tasks: rows }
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

export async function applyGate(repo, taskId, action, actor = 'human', reason = '') {
  const gate = GATES[action]
  if (!gate) throw new Error('未知关卡：' + action)
  assertRole(gate, actor)
  const store = readStore(repo)
  const resolved = await resolveTask(repo, taskId, { storedRefs: storedRefsFrom(store) })
  const canonicalId = resolved ? resolved.taskId : String(taskId || '')
  const rows = buildRows(repo, store)
  const task = rows.find((item) => item.taskId === canonicalId)
  if (!task) throw new Error('找不到任务：' + taskId)
  if (!gate.from.includes(task.phase)) {
    throw new Error(`关卡 ${action} 不能从 ${task.phase} 进入`)
  }

  const liveFresh = evidenceFreshness(task.taskId, task.head, task.dirty)
  const latest = latestEvidence(task.taskId)
  let verifyResult = null
  const next = {
    ...recordFromRow(task),
    phase: gate.to,
    evidence: liveFresh === 'None' ? 'None' : liveFresh,
    mergeApproved: task.phase === 'PRReview' ? task.mergeApproved : false,
    mergeVia: task.phase === 'Merged' ? task.mergeVia || null : null,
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
    if (evidenceFreshness(task.taskId, task.head, task.dirty) !== 'Fresh') {
      throw new Error('转绿后证据必须绑定当前干净 HEAD')
    }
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
  if (action === 'approve-merge') {
    if (String(task.branch || '').startsWith('proto/')) {
      throw new Error('NoProtoDirectMerge：proto 分支不能合并')
    }
    if (!task.specApproved) throw new Error('SpecGate：未批准规格不能合并')
    if (!(task.verify === 'Green' && liveFresh === 'Fresh' && task.dirty === 0)) {
      throw new Error('NoMergeWithoutFreshGreen：合并前需要绿验证、新鲜证据、干净 worktree')
    }
    const prsRes = await prListFor(repo)
    const pull = prsRes.ok || (prsRes.pulls || []).length
      ? pullForTask(prsRes.pulls, task)
      : null
    if (!pull) throw new Error('MergeNeedsOpenPR：先在 GitHub 打开 PR 并推好分支')
    if (pull.merged) throw new Error('PR 已经合并；刷新 lifecycle 会自动对账到 Merged')
    if (pull.state !== 'open') throw new Error('MergeNeedsOpenPR：PR 当前不是 open（' + pull.state + '）')
    next.phase = 'PRReview'
    next.mergeApproved = true
    next.mergeVia = null
    next.prNumber = pull.number
    next.prState = pull.state
    next.prMerged = Boolean(pull.merged)
    next.prUrl = pull.url || null
    next.evidence = 'Fresh'
  }

  next.history = [
    ...(task.history || []),
    {
      at: new Date().toISOString(),
      action,
      actor,
      from: task.phase,
      to: next.phase,
      tla: gate.tla,
      ...(action === 'approve-merge' ? { mergeApproved: true } : {}),
    },
  ].slice(-40)

  store.tasks[task.taskId] = next
  writeStore(repo, store)
  appendDecision({
    taskId: task.taskId,
    phase: next.phase,
    action,
    actor,
    reason: reason || gate.tla,
    evidence: verifyResult?.evidence?.runId || latest?.runId || '',
    result: action === 'approve-merge' ? 'PRReview -> MergeApproved' : `${task.phase} -> ${next.phase}`,
  })
  const liveBoard = await loadLifecycleLive(repo)
  return liveBoard.tasks.find((item) => item.taskId === task.taskId) || null
}

export function availableGates(task) {
  return Object.entries(GATES)
    .filter(([, gate]) => gate.from.includes(task.phase))
    .map(([id, gate]) => ({ id, role: gate.role, to: gate.to, tla: gate.tla }))
}
