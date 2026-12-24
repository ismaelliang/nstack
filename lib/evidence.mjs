import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { dirtyFiles, git, resolveTask } from './git.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const EVIDENCE_ROOT = path.join(ROOT, 'evidence')
export const INDEX_PATH = path.join(EVIDENCE_ROOT, 'index.jsonl')

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

function taskDir(taskId) {
  return path.join(EVIDENCE_ROOT, encodeURIComponent(taskId).replace(/%/g, '_'))
}

function dirtyDiffSha(wtPath) {
  const porcelain = dirtyFiles(wtPath).join('\n')
  if (!porcelain) return ''
  const diff = git(wtPath, ['diff', 'HEAD'], true)
  return sha256(Buffer.from(porcelain + '\n' + diff))
}

function appendIndex(meta) {
  fs.mkdirSync(EVIDENCE_ROOT, { recursive: true })
  fs.appendFileSync(INDEX_PATH, JSON.stringify({
    runId: meta.runId,
    kind: meta.kind,
    recordedAt: meta.recordedAt,
    taskHint: meta.git?.branch,
    commit: meta.git?.commit,
    dirty: meta.git?.dirty,
    retention: meta.retention,
  }) + '\n')
}

export function listEvidence(taskId) {
  const dir = taskDir(taskId)
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .map((runId) => {
      const metaPath = path.join(dir, runId, 'run_meta.json')
      if (!fs.existsSync(metaPath)) return null
      return JSON.parse(fs.readFileSync(metaPath, 'utf8'))
    })
    .filter(Boolean)
    .sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)))
}

export function latestEvidence(taskId) {
  return listEvidence(taskId)[0] || null
}

export function evidenceStatus(repo, taskId) {
  const task = resolveTask(repo, taskId)
  if (!task) throw new Error('找不到任务：' + taskId)
  const latest = latestEvidence(task.taskId)
  const dirty = dirtyFiles(task.path)
  if (!latest) {
    return { taskId: task.taskId, freshness: 'None', latest: null, head: task.head, dirty: dirty.length }
  }
  const sameCommit = latest.git?.commit === task.head
  const clean = dirty.length === 0 && !latest.git?.dirty
  const freshness = sameCommit && clean ? 'Fresh' : 'Stale'
  return {
    taskId: task.taskId,
    freshness,
    latest,
    head: task.head,
    dirty: dirty.length,
    reasons: [
      sameCommit ? '证据 commit 与当前 HEAD 一致' : '证据 commit 已落后于当前 HEAD',
      clean ? '工作区干净' : '工作区有未提交改动或取证时是 dirty',
    ],
  }
}

export function evidenceStatusSafe(repo, taskId, fallbackHead = '') {
  try {
    return evidenceStatus(repo, taskId)
  } catch {
    const latest = latestEvidence(taskId)
    return {
      taskId,
      freshness: latest ? 'Stale' : 'None',
      latest,
      detached: true,
      head: fallbackHead || null,
      dirty: 0,
      reasons: ['任务没有本地 worktree，不能核对现场证据'],
    }
  }
}

export function recordEvidence(repo, taskId, payload) {
  const task = resolveTask(repo, taskId)
  if (!task) throw new Error('找不到任务：' + taskId)
  const dirty = dirtyFiles(task.path)
  const runId = new Date().toISOString().replace(/[:.]/g, '').slice(0, 15) + '-' + (payload.kind || 'run') + '-' + String(task.head || '').slice(0, 7)
  const dir = path.join(taskDir(task.taskId), runId)
  fs.mkdirSync(dir, { recursive: true })
  const artifacts = []
  if (payload.report) {
    const reportPath = path.join(dir, 'report.json')
    const buf = Buffer.from(JSON.stringify(payload.report, null, 2))
    fs.writeFileSync(reportPath, buf)
    artifacts.push({ path: 'report.json', bytes: buf.length, sha256: sha256(buf) })
  }
  if (payload.markdown) {
    const mdPath = path.join(dir, 'brief.md')
    const buf = Buffer.from(payload.markdown)
    fs.writeFileSync(mdPath, buf)
    artifacts.push({ path: 'brief.md', bytes: buf.length, sha256: sha256(buf) })
  }
  if (dirty.length) {
    const diff = git(task.path, ['diff', 'HEAD'], true)
    const buf = Buffer.from(diff)
    fs.writeFileSync(path.join(dir, 'diff.patch'), buf)
    artifacts.push({ path: 'diff.patch', bytes: buf.length, sha256: sha256(buf) })
  }
  const meta = {
    runId,
    kind: payload.kind || 'run',
    recordedAt: new Date().toISOString(),
    git: {
      repo,
      branch: task.branch,
      commit: task.head,
      dirty: dirty.length > 0,
      dirtyCount: dirty.length,
      dirtyDiffSha256: dirtyDiffSha(task.path),
    },
    commands: payload.commands || [],
    artifacts,
    retention: payload.retention || 'keep',
  }
  fs.writeFileSync(path.join(dir, 'run_meta.json'), JSON.stringify(meta, null, 2))
  appendIndex(meta)
  return meta
}
