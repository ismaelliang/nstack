// Dimension briefs live at briefs/dims/<repoKey>/<taskId>.<dim>.md.
// Legacy layouts (no repoKey prefix, briefs/<taskId>.md, old graph node ids) get a one-time
// read-time migration: the first read that finds a legacy file renames it into place.

import fs from 'node:fs'
import path from 'node:path'
import { BRIEF_DIR, HOST_REPO, isHostRepo, mainCheckout, repoKeyOf } from './paths.mjs'

export { BRIEF_DIR, HOST_REPO, isHostRepo, mainCheckout, repoKeyOf }
export const repoKey = repoKeyOf

function safeTask(taskId) {
  return String(taskId || 'task').replace(/[^\w.-]+/g, '-')
}

export function dimBriefWritePath(taskId, dim, repo) {
  return path.join(BRIEF_DIR, 'dims', repoKeyOf(repo), safeTask(taskId) + '.' + dim + '.md')
}

function legacyHandles(taskId, aliases = []) {
  const handles = new Set()
  const add = (value) => {
    const raw = String(value || '').trim()
    if (!raw) return
    handles.add(raw)
    handles.add(safeTask(raw))
    if (raw.startsWith('branch-')) {
      const branch = raw.slice('branch-'.length)
      handles.add(branch)
      handles.add(safeTask(branch))
      const proto = branch.match(/^proto\/(.+)$/)
      if (proto) handles.add(proto[1])
    }
    if (raw.startsWith('worktree-')) handles.add(raw.slice('worktree-'.length))
    if (raw.includes('/')) handles.add(path.posix.basename(raw))
  }
  add(taskId)
  for (const alias of aliases || []) add(alias)
  return handles
}

function legacyCandidates(taskId, dim, repo, aliases = []) {
  const out = []
  const seen = new Set()
  const add = (file) => {
    if (seen.has(file)) return
    seen.add(file)
    out.push(file)
  }
  const repoKeyName = repoKeyOf(repo)
  for (const handle of legacyHandles(taskId, aliases)) {
    add(path.join(BRIEF_DIR, 'dims', repoKeyName, safeTask(handle) + '.' + dim + '.md'))
    add(path.join(BRIEF_DIR, 'dims', safeTask(handle) + '.' + dim + '.md'))
    if (dim === 'task') {
      add(path.join(BRIEF_DIR, 'dims', repoKeyName, safeTask(handle) + '.md'))
      add(path.join(BRIEF_DIR, safeTask(handle) + '.md'))
    }
  }
  return out
}

export function dimBriefReadPath(taskId, dim, repo, aliases = []) {
  const canonical = dimBriefWritePath(taskId, dim, repo)
  if (fs.existsSync(canonical)) return canonical
  for (const legacy of legacyCandidates(taskId, dim, repo, aliases)) {
    if (path.resolve(legacy) === path.resolve(canonical)) continue
    if (!fs.existsSync(legacy)) continue
    try {
      fs.mkdirSync(path.dirname(canonical), { recursive: true })
      fs.renameSync(legacy, canonical)
      return canonical
    } catch {
      return legacy
    }
  }
  return canonical
}

export function dimBriefPath(taskId, dim, repo, aliases = []) {
  return dimBriefReadPath(taskId, dim, repo, aliases)
}
