import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const NSTACK_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function findHostRepo() {
  if (process.env.NAT_HOST_REPO) return process.env.NAT_HOST_REPO
  const parent = path.dirname(NSTACK_ROOT)
  try {
    for (const name of fs.readdirSync(parent).sort()) {
      const candidate = path.join(parent, name)
      if (fs.existsSync(path.join(candidate, 'task-window', 'server.mjs'))) return candidate
    }
  } catch {
    // keep the sibling fallback below
  }
  return path.resolve(NSTACK_ROOT, '..', 'orca-plugin')
}

export const HOST_REPO = findHostRepo()
export const TASK_WINDOW_ROOT = process.env.NAT_TASK_WINDOW || path.join(HOST_REPO, 'task-window')
export const BRIEF_DIR = path.join(TASK_WINDOW_ROOT, 'briefs')
