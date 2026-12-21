import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { runDimFacts } from './dim-facts.mjs'
import { BRIEF_DIR, dimBriefPath } from './brief-path.mjs'

const DIMS = ['task', 'worktree', 'branch', 'pr']

function git(repo, args) {
  try {
    return execFileSync('git', ['-c', 'safe.directory=*', '-C', repo, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
    })
  } catch {
    return ''
  }
}

function sha(value) {
  return createHash('sha256').update(String(value)).digest('hex').slice(0, 16)
}

function briefPath(taskId, dim, repo) {
  return dimBriefPath(taskId, dim, repo)
}

export function readStamp(markdown) {
  const text = String(markdown || '')
  const block = text.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  const front = block ? block[1] : ''
  const fingerprint = (front.match(/^fingerprint:\s*(\S+)\s*$/m) || [])[1] || ''
  const writtenAt = (front.match(/^writtenAt:\s*(.+)\s*$/m) || [])[1] || ''
  return { fingerprint, writtenAt }
}

export function writeStamp(markdown, fingerprint, writtenAt) {
  const text = String(markdown || '')
  const stamp = `fingerprint: ${fingerprint}\nwrittenAt: ${writtenAt}`
  if (/^---\r?\n/.test(text)) {
    return text.replace(/^---\r?\n([\s\S]*?)\r?\n---/, (_, front) => {
      const cleaned = String(front)
        .replace(/^fingerprint:\s*.*$/m, '')
        .replace(/^writtenAt:\s*.*$/m, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
      return `---\n${cleaned}\n${stamp}\n---`
    })
  }
  return `---\n${stamp}\n---\n\n${text}`
}

const inflight = new Map()

export async function liveFingerprint(repo, dim, task) {
  const key = [repo, dim, task && task.prNumber, task && task.branch, task && task.remoteOnly].join(':')
  if (inflight.has(key)) return inflight.get(key)
  const pending = computeFingerprint(repo, dim, task).finally(() => inflight.delete(key))
  inflight.set(key, pending)
  return pending
}

async function computeFingerprint(repo, dim, task) {
  if (dim === 'worktree') {
    const facts = (await runDimFacts(repo, 'worktree', task)).worktree
    return sha(JSON.stringify({
      path: facts.path,
      branch: facts.branch,
      head: facts.head || git(repo, ['rev-parse', '--short', 'HEAD']).trim(),
      dirty: facts.dirty,
      counts: facts.counts,
      porcelain: facts.remoteOnly ? '' : git(repo, ['status', '--porcelain', '-uall']),
      remoteOnly: Boolean(facts.remoteOnly),
    }))
  }
  if (dim === 'branch') {
    const facts = (await runDimFacts(repo, 'branch', task)).branch
    return sha(JSON.stringify({
      name: facts.name,
      head: facts.head,
      upstream: facts.upstream,
      ahead: facts.ahead,
      behind: facts.behind,
      commits: (facts.commits || []).map((item) => item.short + ' ' + item.subject),
    }))
  }
  if (dim === 'pr') {
    const facts = (await runDimFacts(repo, 'pr', task)).pr || {}
    return sha(JSON.stringify({
      exists: Boolean(facts.exists),
      number: facts.number || null,
      state: facts.state || '',
      draft: Boolean(facts.draft),
      merged: Boolean(facts.merged),
      updatedAt: facts.updatedAt || '',
      agent: (facts.agentReviews || []).length,
      human: (facts.humanReviews || []).length,
    }))
  }
  if (dim === 'task') {
    const parts = await Promise.all(['worktree', 'branch', 'pr'].map((item) => liveFingerprint(repo, item, task)))
    return sha(parts.join(':'))
  }
  throw new Error('dim 只能是 task、worktree、branch 或 pr')
}

export async function briefFreshness(repo, taskId, dim, task) {
  const file = briefPath(taskId, dim, (task && task.projectPath) || repo)
  const markdown = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  const stamp = readStamp(markdown)
  const live = await liveFingerprint(repo, dim, task)
  const fresh = Boolean(stamp.fingerprint) && stamp.fingerprint === live
  return {
    ok: true,
    taskId,
    dim,
    file: path.relative(path.resolve(BRIEF_DIR, '..'), file).replace(/\\/g, '/'),
    fingerprint: stamp.fingerprint || null,
    live,
    writtenAt: stamp.writtenAt || null,
    freshness: fresh ? 'Fresh' : 'Stale',
    reason: !stamp.fingerprint
      ? '这份简报还没有事实指纹'
      : fresh
        ? '简报指纹和当前硬事实一致'
        : '硬事实已经变了，这份简报过期',
  }
}

export async function stampBrief(repo, taskId, dim, task) {
  const file = briefPath(taskId, dim, (task && task.projectPath) || repo)
  if (!fs.existsSync(file)) throw new Error('找不到简报：' + file)
  const live = await liveFingerprint(repo, dim, task)
  const writtenAt = new Date().toISOString()
  const next = writeStamp(fs.readFileSync(file, 'utf8'), live, writtenAt)
  fs.writeFileSync(file, next)
  return briefFreshness(repo, taskId, dim, task)
}

export async function stampAll(repo, taskId, task) {
  const rows = []
  for (const dim of DIMS) rows.push(await stampBrief(repo, taskId, dim, task))
  return { ok: true, taskId, briefs: rows }
}

export function snapshotBriefs(taskId, reason, repo) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const dir = path.join(BRIEF_DIR, 'history', String(taskId || 'task').replace(/[^\w.-]+/g, '-'), stamp)
  fs.mkdirSync(dir, { recursive: true })
  const files = []
  for (const dim of DIMS) {
    const src = briefPath(taskId, dim, repo)
    if (!fs.existsSync(src)) continue
    const dest = path.join(dir, dim + '.md')
    fs.copyFileSync(src, dest)
    files.push(dest)
  }
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({
    taskId,
    reason: reason || 'snapshot',
    savedAt: new Date().toISOString(),
    files: files.map((file) => path.basename(file)),
  }, null, 2))
  return { ok: true, taskId, dir, files }
}
