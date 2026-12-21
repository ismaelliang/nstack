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

function prLine(pr) {
  if (!pr) return '还没有 PR'
  if (pr.merged) return 'PR #' + pr.number + ' 已合并'
  if (pr.state === 'closed') return 'PR #' + pr.number + ' 已关闭'
  if (pr.draft) return 'PR #' + pr.number + ' 是草稿'
  return 'PR #' + pr.number + ' 待审阅'
}

function projectMarkdown(facts) {
  const goal = (facts.goal && facts.goal.lines) || []
  const dirty = (facts.worktree && facts.worktree.dirty) || 0
  const branch = facts.branch || {}
  const currentPr = facts.currentPr || {}
  const recent = facts.recent || []
  const pulls = facts.pulls || []
  const openPulls = pulls.filter((item) => item.state === 'open')
  const goalLines = goal.length
    ? goal.map((line) => '- ' + line).join('\n')
    : '- 还没有写下项目大目标'
  const recentLines = recent.length
    ? recent.slice(0, 4).map((item) => {
        const subject = String(item.subject || '')
        const short = subject.length > 28 ? subject.slice(0, 28) + '…' : subject
        return '- `' + item.short + '` ' + short
      }).join('\n')
    : '- 还没有可读的提交'
  const pullLines = pulls.length
    ? pulls
        .slice(0, 2)
        .map((item) => '- PR #' + item.number + ' ' + (item.merged ? '已合并' : item.state === 'closed' ? '已关闭' : '开着'))
        .join('\n')
    : '- ' + (facts.pullsError || '还没有 PR')
  const isHostProject = (facts.repo && facts.repo.path) === '/home/lyc/orca-plugin'
  const next = []
  if (dirty) {
    next.push(isHostProject
      ? '- 先看 worktree 里尚未提交的原型改动，确认方向后再决定要不要提交'
      : '- 先看 worktree 里尚未提交的改动')
  }
  if (isHostProject && currentPr.merged) next.push('- PR #' + currentPr.number + ' 已经合并，当前任务仍停在 Prototyping，等人确认方向')
  if (!openPulls.length) next.push('- 现在没有待审阅的 PR')
  else next.push('- 还有 ' + openPulls.length + ' 个待审阅的 PR')
  next.push('- 主页面先看这份项目简报，再点任务图进入具体任务')
  return `---
title: 项目现状
markmap:
  initialExpandLevel: 3
  maxWidth: 360
---

# 项目现状

- \`${facts.repo.name || '项目'}\` 当前在 \`${branch.name || ''}\`，HEAD 是 \`${branch.head || ''}\`
- ${dirty ? 'worktree 还有未提交 ' + dirty : 'worktree 干净'}
- ${prLine(currentPr)}

## 大目标

${goalLines}

## 当前在做什么

- 当前分支 \`${branch.name || ''}\`，HEAD \`${branch.head || ''}\`
- ${prLine(currentPr)}${isHostProject ? '，nat 仍是 Prototyping' : ''}
- ${dirty ? 'worktree 还有未提交 ' + dirty + '，现场比提交更新' : 'worktree 干净'}

## 最近做了什么

${recentLines}
${pullLines}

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
