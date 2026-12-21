import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const NSTACK_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const HOST_REPO = process.env.NAT_HOST_REPO || '/home/lyc/orca-plugin'
export const TASK_WINDOW_ROOT = process.env.NAT_TASK_WINDOW || path.join(HOST_REPO, 'task-window')
export const BRIEF_DIR = path.join(TASK_WINDOW_ROOT, 'briefs')
