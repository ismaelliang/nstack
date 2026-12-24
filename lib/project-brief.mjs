import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { writeBriefWithAgent } from './agent-brief.mjs'
import { readStamp, writeStamp } from './brief-freshness.mjs'
import { runProjectFacts } from './project-facts.mjs'
import { loadBriefSkillText } from './brief-skills.mjs'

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

export async function stampProjectBrief(repo, fingerprint) {
  const file = briefFileForRepo(repo)
  if (!fs.existsSync(file)) throw new Error('找不到项目简报：' + file)
  const live = fingerprint || await liveProjectFingerprint(repo)
  const writtenAt = new Date().toISOString()
  const next = writeStamp(fs.readFileSync(file, 'utf8'), live, writtenAt)
  const tmp = file + '.tmp-' + process.pid
  fs.writeFileSync(tmp, next)
  fs.renameSync(tmp, file)
  return projectFreshness(repo)
}

async function projectPrompt(repo, file) {
  const skill = loadBriefSkillText('project')
  if (!skill) throw new Error('找不到现状 skill')
  const facts = await runProjectFacts(repo)
  const goalFile = facts.goal && facts.goal.file
  const repoName = path.basename(path.resolve(repo))
  return [
    `为任务台写一份「项目现状」简报。`,
    '',
    '## Skill',
    '分析先按下面 pstack 技能的方法做。',
    '',
    skill,
    '',
    '## 当前现场',
    `- 仓库：${repoName}（${repo}）`,
    `- 输出文件：${file}`,
    goalFile ? `- 项目目标文件：${goalFile}` : '- 项目目标文件：还没有找到',
    '',
    '## 这次要求',
    '- 先读现场：项目目标文件、任务简报、README/文档、代码结构、任务图；再按 skill 的要求归纳。',
    '- 内容来自当前仓库的真实代码和文档；不要复述面板硬事实，不要写空泛套话或写死模板，篇幅遵守 skill。',
    `- 只覆盖写入这一个文件：${file}。保留 frontmatter（title、markmap）和 skill 要求的 markdown 结构，不要写 fingerprint 和 writtenAt，调用方会盖。`,
    '- 不要修改任何其他文件。完成后只回复一句简短确认。',
  ].join('\n')
}

export async function refreshProjectBrief(repo) {
  const file = briefFileForRepo(repo)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const scratch = path.join(path.dirname(file), `.tmp-project-${process.pid}-${Date.now()}.md`)
  const startFingerprint = await liveProjectFingerprint(repo)
  let agent = null
  try {
    agent = await writeBriefWithAgent({
      prompt: await projectPrompt(repo, scratch),
      cwd: repo,
      file: scratch,
      extraDirs: [path.dirname(file)],
    })
    const written = fs.readFileSync(scratch, 'utf8')
    const stamped = writeStamp(written, startFingerprint, new Date().toISOString())
    fs.writeFileSync(scratch, stamped)
    fs.renameSync(scratch, file)
  } catch (err) {
    try { fs.rmSync(scratch, { force: true }) } catch { /* best effort */ }
    throw err
  }
  const endFingerprint = await liveProjectFingerprint(repo)
  const factsChangedDuringGeneration = startFingerprint !== endFingerprint
  const freshness = await projectFreshness(repo)
  return {
    ok: true,
    file,
    fingerprint: startFingerprint,
    freshness: factsChangedDuringGeneration
      ? { ...freshness, freshness: 'Stale', reason: '生成期间硬事实变了，简报按生成时事实标记为过期', factsChangedDuringGeneration: true }
      : { ...freshness, factsChangedDuringGeneration: false },
    factsChangedDuringGeneration,
    agent,
  }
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
