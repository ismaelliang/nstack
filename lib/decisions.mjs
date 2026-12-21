import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const DECISIONS_PATH = path.join(ROOT, 'data', 'decisions.tsv')
const HEADER = 'at\ttask\tphase\taction\tactor\treason\tevidence\tresult\n'

export function appendDecision(row) {
  fs.mkdirSync(path.dirname(DECISIONS_PATH), { recursive: true })
  if (!fs.existsSync(DECISIONS_PATH)) fs.writeFileSync(DECISIONS_PATH, HEADER)
  const line = [
    new Date().toISOString(),
    row.taskId || '',
    row.phase || '',
    row.action || '',
    row.actor || '',
    String(row.reason || '').replace(/\s+/g, ' '),
    row.evidence || '',
    row.result || '',
  ].join('\t')
  fs.appendFileSync(DECISIONS_PATH, line + '\n')
}

export function readDecisions(taskId) {
  if (!fs.existsSync(DECISIONS_PATH)) return []
  const lines = fs.readFileSync(DECISIONS_PATH, 'utf8').split(/\r?\n/).filter(Boolean)
  return lines.slice(1).map((line) => {
    const [at, task, phase, action, actor, reason, evidence, result] = line.split('\t')
    return { at, task, phase, action, actor, reason, evidence, result }
  }).filter((row) => !taskId || row.task === taskId)
}
