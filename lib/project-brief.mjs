import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { readStamp, writeStamp } from './brief-freshness.mjs'
import { runProjectFacts } from './project-facts.mjs'

import { BRIEF_DIR, HOST_REPO, TASK_WINDOW_ROOT } from './paths.mjs'

const BRIEF_FILE = path.join(BRIEF_DIR, 'project.md')

function briefFileForRepo(repo) {
  const resolved = path.resolve(repo || '')
  if (!resolved || resolved === HOST_REPO) return BRIEF_FILE
  return path.join(BRIEF_DIR, 'projects', path.basename(resolved) + '.md')
}

function briefRel(file) {
  return path.relative(TASK_WINDOW_ROOT, file).replace(/\\/g, '/')
}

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

function porcelain(repo) {
  return git(repo, ['status', '--porcelain', '-uall'])
}

export async function liveProjectFingerprint(repo) {
  const facts = await runProjectFacts(repo)
  return sha(JSON.stringify({
    path: facts.repo.path,
    branch: facts.branch && facts.branch.name,
    head: facts.branch && facts.branch.head,
    dirty: facts.worktree && facts.worktree.dirty,
    counts: facts.worktree && facts.worktree.counts,
    porcelain: porcelain(repo),
    main: facts.main,
    recent: (facts.recent || []).map((item) => item.short + ' ' + item.subject),
    pulls: (facts.pulls || []).map((item) => [item.number, item.state, item.merged, item.updatedAt].join(':')),
    worktrees: (facts.worktrees || []).map((item) => [item.path, item.branch, item.head].join(':')),
    goal: (facts.goal && facts.goal.lines) || [],
  }))
}

export async function projectFreshness(repo) {
  const file = briefFileForRepo(repo)
  const markdown = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  const stamp = readStamp(markdown)
  const live = await liveProjectFingerprint(repo)
  const fresh = Boolean(stamp.fingerprint) && stamp.fingerprint === live
  return {
    ok: true,
    file: briefRel(file),
    fingerprint: stamp.fingerprint || null,
    live,
    writtenAt: stamp.writtenAt || null,
    freshness: fresh ? 'Fresh' : 'Stale',
    reason: !markdown
      ? '还没有项目现状简报'
      : !stamp.fingerprint
        ? '这份简报还没有事实指纹'
        : fresh
          ? '简报指纹和当前硬事实一致'
          : '硬事实已经变了，这份简报过期',
  }
}

export async function stampProjectBrief(repo) {
  const file = briefFileForRepo(repo)
  if (!fs.existsSync(file)) throw new Error('找不到项目简报：' + file)
  const live = await liveProjectFingerprint(repo)
  const writtenAt = new Date().toISOString()
  fs.writeFileSync(file, writeStamp(fs.readFileSync(file, 'utf8'), live, writtenAt))
  return projectFreshness(repo)
}

function humanSubject(subject) {
  return String(subject || '')
    .replace(/^[0-9a-f]{7,40}\s+/i, '')
    .replace(/^[a-z]+(?:\([^)]+\))?:\s*/i, '')
    .replace(/`[^`]+`/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function shortLine(text, limit = 18) {
  const value = String(text || '').replace(/\s+/g, ' ').trim()
  if (value.length <= limit) return value
  return value.slice(0, limit)
}

function projectMarkdown(facts) {
  const goal = (facts.goal && facts.goal.lines) || []
  const dirty = (facts.worktree && facts.worktree.dirty) || 0
  const recent = facts.recent || []
  const goalLines = goal.length
    ? goal.slice(0, 3).map((line) => '- ' + shortLine(line, 22)).join('\n')
    : '- 还没有写下大目标'
  const recentLines = recent.length
    ? recent.slice(0, 3).map((item) => {
        const subject = shortLine(humanSubject(item.subject), 18)
        return '- ' + (subject || '刚做成一件事')
      }).join('\n')
    : '- 还没有新进展'
  const current = [
    '- 还在推进目标',
    dirty ? '- 方向还没定' : '- 等人确认方向',
  ]
  const next = [
    '- 先定方向',
    '- 再补还没做成的能力',
  ]
  return `---
title: 项目现状
markmap:
  initialExpandLevel: 3
  maxWidth: 360
---

# 项目现状

- 还在推进，方向等人定

## 大目标

${goalLines}

## 最近做了什么

${recentLines}

## 当前在做什么

${current.join('\n')}

## 接下来要做什么

${next.join('\n')}
`
}

export async function refreshProjectBrief(repo) {
  const facts = await runProjectFacts(repo)
  const file = briefFileForRepo(repo)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, projectMarkdown(facts))
  const freshness = await stampProjectBrief(repo)
  return { ok: true, file, facts, freshness }
}

export function loadProjectBrief(repo) {
  const file = briefFileForRepo(repo)
  if (!fs.existsSync(file)) {
    return {
      ok: true,
      file: null,
      base: '/briefs/',
      generated: true,
      markdown: '---\ntitle: 项目现状\n---\n\n# 项目现状\n\n- 还没有按 project-status skill 写好的 markdown 简报\n',
    }
  }
  const rel = briefRel(file)
  return {
    ok: true,
    file: rel,
    base: rel.includes('/') ? '/' + path.dirname(rel) + '/' : '/briefs/',
    generated: false,
    markdown: fs.readFileSync(file, 'utf8'),
  }
}
