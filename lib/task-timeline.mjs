// TaskTimeline: the single owner of task event timestamps.
//
// Shape: { version: 1, events: { task, worktree, commit, pr, merge, local } }
// Event: { at: ISO8601 string, source, detail } | { at: null, source, missing }
//
// Every surface (task graph recent-activity line, timeline popover, future Gantt view) consumes
// this shape; none of them derives a timestamp on its own. Missing facts stay explicit with a
// reason and the source that was checked instead of a fabricated date.
//
// Sources: local git CLI (execFileSync, safe.directory=*, GIT_OPTIONAL_LOCKS=0), fs stat and the
// already collected facts. No network calls. Never throws: a failed event is a missing event.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export const TASK_TIMELINE_VERSION = 1

export const TIMELINE_EVENT_ORDER = ['task', 'worktree', 'commit', 'pr', 'merge', 'local']

const IGNORED_LOCAL_PATH = /(^|\/)\.audit\/|(^|\/)node_modules\/|(^|\/)task-window\/data\/|(^|\/)task-window\/docs\/verify\//

function git(repo, args) {
  if (!repo) return null
  try {
    return execFileSync('git', ['-c', 'safe.directory=*', '-C', repo, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
      maxBuffer: 8 * 1024 * 1024,
    }).trim()
  } catch {
    return null
  }
}

function isoAt(value) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString()
}

function present(at, source, detail) {
  const iso = isoAt(at)
  if (!iso) return missing(source, '时间无法解析')
  return { at: iso, source, detail }
}

function missing(source, reason) {
  return { at: null, source, missing: reason }
}

function localWorktreePath(ref) {
  const wt = ref && ref.worktreePath ? String(ref.worktreePath) : ''
  if (!wt) return ''
  try {
    return fs.existsSync(wt) ? wt : ''
  } catch {
    return ''
  }
}

function hasLocalWorktree(ref) {
  if (!ref || ref.remoteOnly) return false
  return Boolean(localWorktreePath(ref))
}

function refExists(repo, name) {
  return Boolean(name) && Boolean(git(repo, ['rev-parse', '--verify', '--quiet', name]))
}

function rootCommitInfo(wtPath) {
  const roots = git(wtPath, ['rev-list', '--max-parents=0', 'HEAD'])
  if (!roots) return null
  let best = null
  for (const sha of roots.split(/\r?\n/).filter(Boolean)) {
    const line = git(wtPath, ['show', '-s', '--format=%cI%x09%h%x09%s', sha])
    if (!line) continue
    const [iso, short, ...subject] = line.split('\t')
    const at = isoAt(iso)
    if (!at) continue
    if (!best || new Date(at).getTime() < new Date(best.at).getTime()) {
      best = { at, short, subject: subject.join('\t') }
    }
  }
  return best
}

function worktreeMeta(wtPath) {
  if (!wtPath) return null
  const common = git(wtPath, ['rev-parse', '--git-common-dir'])
  if (!common) return null
  const commonRaw = common.split(/\r?\n/)[0].trim()
  if (!commonRaw) return null
  const commonDir = path.isAbsolute(commonRaw) ? commonRaw : path.resolve(wtPath, commonRaw)
  const name = path.basename(path.resolve(wtPath))
  const metaFile = path.join(commonDir, 'worktrees', name, 'gitdir')
  try {
    const at = isoAt(fs.statSync(metaFile).mtime)
    return at ? { at, name } : null
  } catch {
    return null
  }
}

function commitLine(gitDir, args) {
  const line = git(gitDir, ['log', '-1', '--format=%cI%x09%h%x09%s', ...args])
  if (!line) return null
  const [iso, short, ...subject] = line.split('\t')
  const at = isoAt(iso)
  if (!at || !short) return null
  return { at, short, subject: subject.join('\t') }
}

function taskEvent(repo, ref, facts, state) {
  if (ref.kind === 'main') {
    const wt = localWorktreePath(ref) || repo
    const root = rootCommitInfo(wt)
    if (!root) return missing('git log 初始提交', '找不到初始提交')
    return present(root.at, 'git log 初始提交', 'main 分支起点')
  }

  if (!hasLocalWorktree(ref)) {
    if (ref.branch) return remoteBranchTaskEvent(repo, ref, facts)
    const meta = worktreeMeta(localWorktreePath(ref))
    if (meta) return present(meta.at, '.git/worktrees 元数据', 'worktree 创建时间')
    return missing('git reflog', '没有分支创建记录')
  }

  if (ref.kind === 'branch' || ref.branch) {
    const branch = ref.branch
    const source = 'git reflog'
    if (!branch) return missing(source, '没有分支创建记录')
    const out = git(repo, ['reflog', 'show', branch, '--date=iso-strict', '--format=%H%x09%gd%x09%gs'])
    if (!out) return missing(source, '没有分支创建记录')
    const created = []
    for (const line of out.split(/\r?\n/).filter(Boolean)) {
      const [sha, selector, ...rest] = line.split('\t')
      const gs = rest.join('\t')
      const match = gs.match(/^branch:\s*Created from\s+(.+)$/)
      if (!match) continue
      const stampMatch = String(selector || '').match(/\{([^}]+)\}/)
      const at = stampMatch ? isoAt(stampMatch[1]) : null
      if (at) created.push({ at, sha, from: match[1].trim() })
    }
    if (!created.length) return missing(source, '没有分支创建记录')
    created.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
    const first = created[0]
    if (first.sha) state.forkSha = first.sha
    return present(first.at, source, '从 ' + first.from + ' 创建')
  }

  // Detached local worktree: no branch reflog, fall back to the worktree creation time.
  const meta = worktreeMeta(localWorktreePath(ref))
  if (meta) return present(meta.at, '.git/worktrees 元数据', 'worktree 创建时间')
  return missing('git reflog', '没有分支创建记录')
}

function remoteBranchTaskEvent(repo, ref, facts) {
  const source = '远端分支首个提交'
  const branch = ref.branch
  const tipName = refExists(repo, 'origin/' + branch)
    ? 'origin/' + branch
    : refExists(repo, branch)
      ? branch
      : ''
  if (tipName) {
    const baseName = refExists(repo, 'origin/main')
      ? 'origin/main'
      : refExists(repo, 'main')
        ? 'main'
        : ''
    const base = baseName ? git(repo, ['merge-base', baseName, tipName]) : null
    if (base) {
      const range = git(repo, ['rev-list', '--reverse', base + '..' + tipName])
      const first = range ? range.split(/\r?\n/).filter(Boolean)[0] : ''
      if (first) {
        const info = commitLine(repo, [first])
        if (info) return present(info.at, source, info.short + ' · ' + info.subject)
      }
    }
  }
  const pr = facts && facts.pr
  const prAt = pr && pr.exists ? isoAt(pr.createdAt) : null
  if (prAt) {
    const number = pr.number || ref.prNumber
    return present(prAt, number ? 'GitHub PR #' + number : 'GitHub PR', 'PR 创建时间')
  }
  return missing(source, '找不到远端分支提交或 PR 创建时间')
}

function worktreeEvent(repo, ref) {
  if (ref.kind === 'main') {
    const wt = localWorktreePath(ref) || repo
    const root = rootCommitInfo(wt)
    if (!root) return missing('仓库初始 commit', '找不到仓库初始 commit')
    return present(root.at, '仓库初始 commit', 'main 与仓库同时创建')
  }
  const source = '.git/worktrees 元数据'
  if (!hasLocalWorktree(ref)) return missing(source, '没有本地 worktree')
  const meta = worktreeMeta(localWorktreePath(ref))
  if (!meta) return missing(source, '没有 worktree 元数据')
  return present(meta.at, source, meta.name)
}

function commitEvent(repo, ref, state) {
  if (ref.kind === 'main') {
    const wt = localWorktreePath(ref) || repo
    const info = commitLine(wt, ['main']) || commitLine(wt, ['HEAD'])
    if (!info) return missing('git log main', '无法读取 main 最新 commit')
    return present(info.at, 'git log main', info.short + ' · ' + info.subject)
  }

  if (!hasLocalWorktree(ref)) {
    if (ref.branch) {
      const tip = 'origin/' + ref.branch
      const source = 'git log ' + tip
      if (!refExists(repo, tip)) return missing(source, '找不到远端分支')
      const info = commitLine(repo, [tip])
      if (!info) return missing(source, '无法读取远端分支最新 commit')
      return present(info.at, source, info.short + ' · ' + info.subject)
    }
  }

  if (ref.kind === 'branch' || ref.branch) {
    const source = 'git log 分叉点..分支'
    const tips = [ref.head, ref.branch].filter(Boolean)
    if (!tips.length) return missing(source, '没有分支')
    let lastError = '无法读取新 commit'
    for (const tip of tips) {
      if (!refExists(repo, tip)) continue
      let fork = state.forkSha || ''
      let countOut = fork ? git(repo, ['rev-list', '--count', fork + '..' + tip]) : null
      if (countOut === null) {
        const baseName = refExists(repo, 'origin/main') ? 'origin/main' : refExists(repo, 'main') ? 'main' : ''
        const base = baseName ? git(repo, ['merge-base', baseName, tip]) : null
        if (base) {
          fork = base
          countOut = git(repo, ['rev-list', '--count', fork + '..' + tip])
        }
      }
      if (countOut === null) continue
      const count = Number(countOut)
      if (!Number.isFinite(count)) continue
      if (count === 0) return missing(source, '分叉后还没有新 commit')
      const info = commitLine(repo, [fork + '..' + tip])
      if (!info) {
        lastError = '无法读取最新 commit'
        continue
      }
      return present(info.at, source, count + ' 个新 commit · 最新 ' + info.short)
    }
    return missing(source, lastError)
  }

  // Detached worktree: latest HEAD commit of that worktree.
  const wt = localWorktreePath(ref)
  if (wt) {
    const info = commitLine(wt, ['HEAD'])
    if (info) return present(info.at, 'git log HEAD', info.short + ' · ' + info.subject)
  }
  return missing('git log HEAD', '无法读取 HEAD commit')
}

function prEvent(ref, facts) {
  const pr = facts && facts.pr
  const number = (pr && pr.number) || ref.prNumber || null
  const source = number ? 'GitHub PR #' + number : 'GitHub'
  if (!pr || !pr.exists) return missing('GitHub', '还没有开 PR')
  const at = isoAt(pr.createdAt)
  if (!at) return missing(source, 'PR 缺少创建时间')
  return present(at, source, pr.title || '已创建')
}

function mergeEvent(ref, facts) {
  const pr = facts && facts.pr
  const number = (pr && pr.number) || ref.prNumber || null
  const source = number ? 'GitHub PR #' + number : 'GitHub'
  if (!pr || !pr.exists) return missing('GitHub', '还没有开 PR')
  if (!pr.merged) return missing(source, pr.state === 'closed' ? 'PR 已关闭，未合并' : 'PR 还没合并')
  const at = isoAt(pr.mergedAt)
  if (!at) return missing(source, 'PR 缺少合并时间')
  return present(at, source, '已合并')
}

function localEvent(ref, facts) {
  const source = '未提交文件 mtime'
  if (!hasLocalWorktree(ref)) return missing(source, '没有本地 worktree')
  const dirtyCount = Number(facts && facts.worktree ? facts.worktree.dirtyCount || 0 : 0)
  if (dirtyCount === 0) return missing(source, '工作区干净')
  const wt = localWorktreePath(ref)
  const root = path.resolve(wt)
  let latest = null
  for (const raw of (facts && facts.worktree && Array.isArray(facts.worktree.changedPaths) ? facts.worktree.changedPaths : [])) {
    const rel = String(raw || '').replace(/\\/g, '/')
    if (!rel || IGNORED_LOCAL_PATH.test(rel)) continue
    const abs = path.resolve(wt, rel)
    if (abs !== root && !abs.startsWith(root + path.sep)) continue
    try {
      const stat = fs.statSync(abs)
      if (!stat.isFile()) continue
      const at = isoAt(stat.mtime)
      if (!at) continue
      if (!latest || new Date(at).getTime() > new Date(latest.at).getTime()) latest = { at, rel }
    } catch {
      // Deleted or unreadable paths have no mtime; try the next changed path.
    }
  }
  if (!latest) return missing(source, '未找到未提交文件的修改时间')
  return present(latest.at, source, dirtyCount + ' 个未提交文件 · 最新 ' + latest.rel)
}

function safeEvent(builder, fallbackSource) {
  try {
    return builder()
  } catch {
    return missing(fallbackSource, '时间线事件采集失败')
  }
}

export function collectTaskTimeline(repo, ref, facts) {
  const safeRef = ref && typeof ref === 'object' ? ref : {}
  const safeRepo = String(repo || '')
  const safeFacts = facts || null
  const state = { forkSha: null }
  const events = {
    task: safeEvent(() => taskEvent(safeRepo, safeRef, safeFacts, state), 'git reflog'),
    worktree: safeEvent(() => worktreeEvent(safeRepo, safeRef), '.git/worktrees 元数据'),
    commit: safeEvent(() => commitEvent(safeRepo, safeRef, state), 'git log'),
    pr: safeEvent(() => prEvent(safeRef, safeFacts), 'GitHub'),
    merge: safeEvent(() => mergeEvent(safeRef, safeFacts), 'GitHub'),
    local: safeEvent(() => localEvent(safeRef, safeFacts), '未提交文件 mtime'),
  }
  return { version: TASK_TIMELINE_VERSION, events }
}
