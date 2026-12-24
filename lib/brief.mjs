import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runStatus } from './status.mjs'
import { runGuard } from './guard.mjs'
import { inspectVerification } from './verify.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const ROLE_PLAYBOOK = {
  lead: 'spec',
  dev: 'feature',
  verifier: 'verify-first',
  criticizer: 'criticize',
  reviewer: 'review-pr',
  human: 'prototype',
}

function playbookFor(role, phase) {
  if (ROLE_PLAYBOOK[role] === 'criticize' || ROLE_PLAYBOOK[role] === 'review-pr') {
    return ROLE_PLAYBOOK[role]
  }
  if (phase === 'Prototyping') return 'prototype'
  if (phase === 'SpecDraft' || phase === 'SpecReview') return 'spec'
  if (phase === 'VerifyFirst') return 'verify-first'
  if (phase === 'Implementing' || phase === 'VerifyRun') return 'feature'
  if (phase === 'PRReview') return 'opening-a-pr'
  return ROLE_PLAYBOOK[role] || 'feature'
}

export async function runBrief(repo, taskId, role = 'dev') {
  const status = await runStatus(repo, taskId)
  const task = status.task
  const playbook = playbookFor(role, task.phase)
  const playbookPath = path.join(ROOT, 'skills', 'nathan-mode', 'playbooks', playbook + '.md')
  const playbookText = fs.existsSync(playbookPath) ? fs.readFileSync(playbookPath, 'utf8') : ''
  const guard = runGuard(repo, task.taskId, role === 'human' ? 'dev' : role)
  const verification = inspectVerification(repo, task.taskId)
  const rolePath = path.join(ROOT, 'skills', 'nathan-mode', 'agents', role + '.md')
  const roleText = fs.existsSync(rolePath) ? fs.readFileSync(rolePath, 'utf8') : ''
  const lines = [
    `# nathan-mode brief · ${role} · ${task.taskId}`,
    '',
    `阶段：${task.phase}`,
    `分支：${task.branch || '—'}`,
    `worktree：${task.path}`,
    `HEAD：${task.head}`,
    `dirty：${task.dirty}`,
    `验证资产：${task.verify} / 现场 ${verification.state}`,
    `证据：${task.evidenceNow}`,
    `规格已批准：${task.specApproved ? '是' : '否'}`,
    `不变量：${guard.invariants.ok ? '成立' : '打破'}`,
    `路径门禁：${guard.pathGuard.ok ? '通过' : guard.pathGuard.reason}`,
    '',
    '下一步关卡：' + (task.gates.map((g) => g.id).join(', ') || '无'),
    '',
    '先跑：',
    `- node ${path.join(ROOT, 'bin', 'nat.mjs')} status --task ${task.taskId} --json`,
    `- node ${path.join(ROOT, 'bin', 'nat.mjs')} check --task ${task.taskId} --json`,
    `- node ${path.join(ROOT, 'bin', 'nat.mjs')} evidence --task ${task.taskId} --json`,
    '',
    '## playbook',
    playbookText.trim(),
    '',
    '## role',
    roleText.trim(),
  ]
  return {
    role,
    taskId: task.taskId,
    phase: task.phase,
    playbook,
    markdown: lines.join('\n'),
    status: task,
  }
}
