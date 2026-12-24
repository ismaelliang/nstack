// Dimension briefs live at briefs/dims/<repoKey>/<taskId>.<dim>.md, addressed by canonical
// taskId per repository. Old file layouts (no repoKey prefix, `briefs/<taskId>.md`, old node
// ids) get one read-time migration wave: the first read that finds a legacy file renames it to
// the canonical path, so later reads never need the legacy lookup again.

import fs from 'node:fs'
import path from 'node:path'
import { BRIEF_DIR, HOST_REPO, mainCheckout, repoKeyOf } from './paths.mjs'

export { BRIEF_DIR, HOST_REPO }
export { mainCheckout, repoKeyOf }

function safeTask(taskId) {
  return String(taskId || 'task').replace(/[^\w.-]+/g, '-')
}

export function isHostRepo(repo) {
  return mainCheckout(repo) === mainCheckout(HOST_REPO)
}

export function dimBriefWritePath(taskId, dim, repo) {
  return path.join(BRIEF_DIR, 'dims', repoKeyOf(repo), safeTask(taskId) + '.' + dim + '.md')
}

function legacyCandidates(taskId, dim, repo) {
  const safe = safeTask(taskId)
  const candidates = []
  if (dim === 'task') candidates.push(path.join(BRIEF_DIR, safe + '.md'))
  candidates.push(path.join(BRIEF_DIR, 'dims', safe + '.' + dim + '.md'))
  // Old node ids: the host board used pr-<n> / branch-proto/... handles as file names.
  const oldHandles = []
  if (/^pr-\d+$/.test(String(taskId || ''))) {
    const bare = String(taskId).replace(/^pr-\d+$/, '')
    if (bare) oldHandles.push(bare)
  }
  const stripped = String(taskId || '').replace(/^branch-proto\//, '')
  if (stripped !== taskId) oldHandles.push(stripped)
  for (const handle of oldHandles) {
    candidates.push(path.join(BRIEF_DIR, 'dims', safeTask(handle) + '.' + dim + '.md'))
    if (dim === 'task') candidates.push(path.join(BRIEF_DIR, safeTask(handle) + '.md'))
  }
  return candidates
}

// Read path with the one-time migration wave: canonical first, then legacy candidates; a legacy
// hit is renamed to the canonical path and returned.
export function dimBriefReadPath(taskId, dim, repo) {
  const canonical = dimBriefWritePath(taskId, dim, repo)
  if (fs.existsSync(canonical)) return canonical
  for (const legacy of legacyCandidates(taskId, dim, repo)) {
    if (!fs.existsSync(legacy) || path.resolve(legacy) === path.resolve(canonical)) continue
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

// Canonical path only (used for reporting and freshness, never a legacy fallback).
export function dimBriefPath(taskId, dim, repo) {
  return dimBriefWritePath(taskId, dim, repo)
}
