// nat lifecycle: gates, per-repository stores and PR-merge reconciliation.
//
// - Storage is per repository: data/lifecycle/<repoKey>.json, outer shape { tasks: { taskId:
//   record } }; every record carries { taskId, branch, prNumber, path, head, aliases } so a
//   deleted worktree still leaves the task addressable.
// - approve-merge records mergeApproved on PRReview and never moves the phase. Merged happens
//   only through reconcile() observing the PR merged on GitHub; mergeVia = gate | bypass is
//   recorded by whether the merge-approval conditions held at merge time.
// - Every read (runStatus) runs the idempotent reconcile and persists; reads and writes use
//   temp file + rename.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { collectFacts, collectGitFacts } from './facts.mjs'
import { listTasks, listWorktreeTaskRefs, repoKeyOf, resolveTask } from './identity.mjs'
import { appendDecision } from './decisions.mjs'
import { evidenceStatus } from './evidence.mjs'
import { runVerify } from './verify.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const STORE_DIR = path.join(ROOT, 'data', 'lifecycle')
const LEGACY_STORE = path.join(ROOT, 'data', 'lifecycle.json')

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
  // approve-merge only records mergeApproved on PRReview; the phase moves to Merged exclusively
  // through reconcile() observing the PR merged on GitHub.
  'approve-merge': { from: ['PRReview'], to: 'PRReview', role: 'human', tla: 'HumanMergePR' },
  reject: { from: PHASES.filter((p) => p !== 'Merged' && p !== 'Rejected'), to: 'Rejected', role: 'human', tla: 'Reject' },
}

function storeFile(repo) {
  return path.join(STORE_DIR, repoKeyOf(repo) + '.json')
}

function readLegacyStore() {
  if (!fs.existsSync(LEGACY_STORE)) return { tasks: {} }
  try {
    const parsed = JSON.parse(fs.readFileSync(LEGACY_STORE, 'utf8'))
    return (parsed && typeof parsed === 'object' && parsed.tasks && typeof parsed.tasks === 'object')
      ? parsed
      : { tasks: {} }
  } catch {
    return { tasks: {} }
  }
}

function writeLegacyStore(store) {
  fs.mkdirSync(path.dirname(LEGACY_STORE), { recursive: true })
  const tmp = LEGACY_STORE + '.tmp-' + process.pid
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2))
  fs.renameSync(tmp, LEGACY_STORE)
}

// Read the per-repo store, running the one migration wave for the old shared store: records
// whose taskId matches a live worktree or branch of this repo are adopted into the per-repo
// file and removed from the shared file; everything else stays for the orphan list.
function readStore(repo) {
  let store = { tasks: {} }
  try {
    const parsed = JSON.parse(fs.readFileSync(storeFile(repo), 'utf8'))
    if (parsed && typeof parsed === 'object' && parsed.tasks && typeof parsed.tasks === 'object') store = parsed
  } catch {
    // first read for this repo
  }
  const legacy = readLegacyStore()
  const legacyTasks = Object.keys(legacy.tasks || {})
  if (!legacyTasks.length) return store
  const known = new Set(listWorktreeTaskRefs(repo).map((ref) => ref.taskId))
  const adopted = legacyTasks.filter((taskId) => known.has(taskId) && !store.tasks[taskId])
  if (!adopted.length) return store
  const next = { tasks: {} }
  for (const [taskId, record] of Object.entries(legacy.tasks)) {
    if (adopted.includes(taskId)) store.tasks[taskId] = record
    else next.tasks[taskId] = record
  }
  writeStore(repo, store)
  writeLegacyStore(next)
  return store
}

function writeStore(repo, store) {
  fs.mkdirSync(path.dirname(storeFile(repo)), { recursive: true })
  const tmp = storeFile(repo) + '.tmp-' + process.pid
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2))
  fs.renameSync(tmp, storeFile(repo))
}

function defaultPhase(ref) {
  if ((ref.branch || '').startsWith('proto/')) return 'Prototyping'
  return 'Implementing'
}

function mergeApprovalConditions(task) {
  return task.phase === 'PRReview'
    && Boolean(task.specApproved)
    && task.verify === 'Green'
    && task.evidence === 'Fresh'
    && !(task.branch || '').startsWith('proto/')
    && !task.detached
}

function rowFrom(ref, saved, facts) {
  const savedData = saved || {}
  const worktreeGone = !ref.worktreePath || !fs.existsSync(ref.worktreePath)
  return {
    taskId: ref.taskId,
    path: ref.worktreePath || savedData.path || '',
    branch: ref.branch,
    head: (facts && facts.worktree && facts.worktree.head) || ref.head || savedData.head || null,
    dirty: (facts && facts.worktree && facts.worktree.dirtyCount) || 0,
    remoteOnly: Boolean(ref.remoteOnly || worktreeGone),
    detached: Boolean(ref.detached || ref.kind === 'worktree'),
    prNumber: ref.prNumber || savedData.prNumber || null,
    phase: savedData.phase || defaultPhase(ref),
    specApproved: Boolean(savedData.specApproved),
    verify: savedData.verify || 'Absent',
    evidence: savedData.evidence || 'None',
    redObserved: Boolean(savedData.redObserved),
    mergeApproved: Boolean(savedData.mergeApproved),
    mergeVia: savedData.mergeVia || null,
    history: Array.isArray(savedData.history) ? savedData.history : [],
    aliases: Array.isArray(savedData.aliases) ? savedData.aliases : [],
  }
}

function evidenceNow(repo, taskId) {
  try {
    return evidenceStatus(repo, taskId).freshness
  } catch {
    return 'None'
  }
}

// Synchronous read of the per-repo board: live worktrees merged with stored records, without
// the async GitHub reconcile. Dirty counts use the single -uall口径.
export function loadLifecycle(repo) {
  const store = readStore(repo)
  const refs = listTasks(repo, { storedRefs: storedTaskRefs(repo, store) })
    .filter((ref) => ref.kind !== 'main')
  const tasks = refs.map((ref) => {
    const saved = store.tasks[ref.taskId] || null
    const worktreePath = ref.worktreePath || (saved && saved.path) || ''
    const facts = worktreePath && fs.existsSync(worktreePath) ? collectGitFacts(worktreePath) : null
    return rowFrom(ref, saved, facts)
  })
  return { repo, repoKey: repoKeyOf(repo), phases: PHASES, tasks, orphans: legacyOrphans(repo) }
}

// Records for tasks whose worktree is gone; used by identity.listTasks so deleted worktrees
// stay addressable. aliases carries the stored aliases plus the record's own path and pr-<n>
// handles, so offline alias resolution works against records too.
export function storedTaskRefs(repo, store) {
  const data = store || readStore(repo)
  return Object.entries(data.tasks || {}).map(([taskId, record]) => {
    const aliases = Array.isArray(record.aliases) ? [...record.aliases] : []
    if (record.path) aliases.push(record.path)
    if (record.prNumber) aliases.push('pr-' + record.prNumber)
    return {
      taskId,
      kind: record.branch ? 'branch' : 'worktree',
      branch: record.branch || null,
      slug: record.branch ? null : path.basename(record.path || ''),
      worktreePath: record.path || '',
      prNumber: record.prNumber || null,
      head: record.head || null,
      aliases,
      remoteOnly: !record.path || !fs.existsSync(record.path),
      detached: !record.branch,
    }
  })
}

// Records left in the old shared store after the migration wave: listed for a human to claim,
// never guessed and never dropped.
function legacyOrphans(repo) {
  const legacy = readLegacyStore()
  const known = new Set(listWorktreeTaskRefs(repo).map((ref) => ref.taskId))
  const orphans = []
  for (const [taskId, record] of Object.entries(legacy.tasks || {})) {
    if (!known.has(taskId)) orphans.push({ taskId, record })
  }
  return orphans
}

function persistedRecords(repo, rows, store) {
  const tasks = {}
  for (const row of rows) {
    const saved = store.tasks[row.taskId] || {}
    tasks[row.taskId] = {
      taskId: row.taskId,
      branch: row.branch || null,
      prNumber: row.prNumber || saved.prNumber || null,
      path: row.path || saved.path || '',
      head: row.head || saved.head || null,
      aliases: row.aliases || [],
      phase: row.phase,
      specApproved: Boolean(row.specApproved),
      verify: row.verify,
      evidence: row.evidence,
      redObserved: Boolean(row.redObserved),
      mergeApproved: Boolean(row.mergeApproved),
      mergeVia: row.mergeVia || null,
      history: row.history || [],
    }
  }
  return { tasks }
}

// Idempotent reconciliation with GitHub merge facts. Runs on every async read and persists the
// result; repeated runs converge to the same state.
export async function reconcile(repo) {
  const store = readStore(repo)
  const refs = listTasks(repo, { storedRefs: storedTaskRefs(repo, store) })
    .filter((ref) => ref.kind !== 'main')
  const rows = []
  let changed = false

  for (const ref of refs) {
    const saved = store.tasks[ref.taskId] || {}
    const worktreePath = ref.worktreePath || saved.path || ''
    const prNumber = ref.prNumber || saved.prNumber || null
    const facts = await collectFacts(worktreePath || repo, { prNumber })
    let row = rowFrom(ref, saved, facts)
    row.prNumber = prNumber || (facts.pr && facts.pr.exists ? facts.pr.number : null) || null

    if (row.prNumber && facts.pr && facts.pr.exists && facts.pr.merged && row.phase !== 'Merged') {
      const via = row.mergeApproved && mergeApprovalConditions(row) ? 'gate' : 'bypass'
      appendDecision({
        taskId: row.taskId,
        phase: 'Merged',
        action: 'reconcile-merge',
        actor: 'reconcile',
        reason: via === 'gate' ? 'GateConditionsAtMerge' : 'BypassedGate',
        result: row.phase + ' -> Merged',
      })
      row.phase = 'Merged'
      row.mergeVia = via
      row.mergeApproved = false
      changed = true
    } else if (row.mergeApproved && !(facts.pr && facts.pr.exists && facts.pr.merged) && !mergeApprovalConditions(row)) {
      // Approval is invalidated when the conditions it rested on no longer hold.
      row.mergeApproved = false
      changed = true
    }

    const savedRecord = store.tasks[row.taskId] || null
    if (!savedRecord
      || savedRecord.phase !== row.phase
      || savedRecord.branch !== (row.branch || null)
      || savedRecord.prNumber !== (row.prNumber || null)
      || savedRecord.mergeApproved !== Boolean(row.mergeApproved)
      || savedRecord.mergeVia !== (row.mergeVia || null)
      || savedRecord.head !== (row.head || null)
      || savedRecord.path !== (row.path || '')) {
      changed = true
    }
    rows.push(row)
  }

  if (changed) {
    writeStore(repo, persistedRecords(repo, rows, store))
  }
  return rows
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

export function availableGates(task) {
  return Object.entries(GATES)
    .filter(([, gate]) => gate.from.includes(task.phase))
    .map(([id, gate]) => ({ id, role: gate.role, to: gate.to, tla: gate.tla }))
}

// Apply one gate action. approve-merge only records the approval; Merged comes from reconcile.
export async function applyGate(repo, taskId, action, actor = 'human', reason = '') {
  const gate = GATES[action]
  if (!gate) throw new Error('未知关卡：' + action)
  assertRole(gate, actor)

  const rows = await reconcile(repo)
  const store = readStore(repo)
  const storedRefs = storedTaskRefs(repo, store)
  let targetId = taskId
  if (!rows.some((row) => row.taskId === taskId)) {
    const resolved = await resolveTask(repo, taskId, { storedRefs })
    if (!resolved) throw new Error('找不到任务：' + taskId)
    targetId = resolved.taskId
  }
  const board = { tasks: rows }
  const task = board.tasks.find((item) => item.taskId === targetId)
  if (!task) throw new Error('找不到任务：' + taskId)
  if (!gate.from.includes(task.phase)) {
    throw new Error(`关卡 ${action} 不能从 ${task.phase} 进入`)
  }

  const next = {
    phase: gate.to,
    specApproved: task.specApproved,
    verify: task.verify,
    evidence: task.evidence,
    redObserved: task.redObserved,
    mergeApproved: task.mergeApproved,
    mergeVia: task.mergeVia,
    history: task.history || [],
  }

  if (action === 'approve-spec') next.specApproved = true
  if (action === 'request-spec-changes') {
    next.specApproved = false
    next.verify = 'Absent'
    next.redObserved = false
    next.evidence = 'Stale'
    next.mergeApproved = false
  }
  if (action === 'approve-merge') {
    const worktreePath = task.path || ''
    const facts = await collectFacts(worktreePath || repo, { prNumber: task.prNumber })
    const conditions = mergeApprovalConditions({ ...task, phase: gate.from[0] })
      && facts.pr && facts.pr.exists
      && facts.pr.state === 'open'
      && !facts.pr.merged
    if (!conditions) {
      throw new Error('合并批准条件不成立：需要 PRReview、规格已批准、绿验证、新鲜证据、PR 已开且未合并')
    }
    next.phase = task.phase
    next.mergeApproved = true
  }
  if (action === 'request-changes') next.mergeApproved = false
  if (action === 'observe-red') {
    if (!task.specApproved) throw new Error('SpecGate：规格未批准，不能进入实现')
    const verifyResult = runVerify(repo, targetId, 'red')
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
    const verifyResult = runVerify(repo, targetId, 'green')
    if (!verifyResult.matched) throw new Error('验证未转绿：' + verifyResult.reason)
    const after = evidenceStatus(repo, targetId)
    if (after.freshness !== 'Fresh') throw new Error('转绿后证据必须绑定当前干净 HEAD')
    next.verify = 'Green'
    next.evidence = 'Fresh'
  }
  if (action === 'verify-fail') {
    next.verify = 'Red'
    next.evidence = 'Stale'
  }
  if (action === 'push-to-pr') next.evidence = 'Stale'

  next.history = [
    ...(task.history || []),
    { at: new Date().toISOString(), action, actor, from: task.phase, to: next.phase, tla: gate.tla },
  ].slice(-40)

  const updated = { ...task, ...next }
  const persisted = persistedRecords(repo, rows.map((row) => (row.taskId === targetId ? updated : row)), store)
  writeStore(repo, persisted)
  appendDecision({
    taskId: targetId,
    phase: next.phase,
    action,
    actor,
    reason: reason || gate.tla,
    result: `${task.phase} -> ${next.phase}`,
  })
  return { ...updated, gates: availableGates(updated), evidenceNow: evidenceNow(repo, targetId) }
}

// Async board read: reconcile first, then rows (same shape as loadLifecycle rows plus
// evidenceNow and gates). The one read path every surface shares.
export async function runStatus(repo, taskId) {
  const rows = await reconcile(repo)
  const decorate = (row) => ({
    ...row,
    evidenceNow: evidenceNow(repo, row.taskId),
    gates: availableGates(row),
  })
  if (!taskId) {
    return { repo, repoKey: repoKeyOf(repo), tasks: rows.map(decorate) }
  }
  let targetId = taskId
  if (!rows.some((row) => row.taskId === taskId)) {
    const store = readStore(repo)
    const resolved = await resolveTask(repo, taskId, { storedRefs: storedTaskRefs(repo, store) })
    if (!resolved) throw new Error('找不到任务：' + taskId)
    targetId = resolved.taskId
  }
  const row = rows.find((item) => item.taskId === targetId) || null
  if (!row) throw new Error('找不到任务：' + taskId)
  return { repo, repoKey: repoKeyOf(repo), task: decorate(row) }
}
