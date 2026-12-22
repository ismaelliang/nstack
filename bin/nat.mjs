#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { DEFAULT_REPO, listWorktrees, taskIdFor } from '../lib/git.mjs'
import { runStatus } from '../lib/status.mjs'
import { runCheck } from '../lib/check.mjs'
import { evidenceStatus, recordEvidence } from '../lib/evidence.mjs'
import { runBrief } from '../lib/brief.mjs'
import { applyGate, loadLifecycle } from '../lib/lifecycle.mjs'
import { runDispatch } from '../lib/dispatch.mjs'
import { runTestdata } from '../lib/testdata.mjs'
import { runGuard } from '../lib/guard.mjs'
import { inspectVerification, runVerify } from '../lib/verify.mjs'
import { runOverview } from '../lib/overview.mjs'
import { appendDecision, readDecisions } from '../lib/decisions.mjs'
import { collectFacts } from '../lib/facts.mjs'
import { briefFreshness, snapshotBriefs, stampAll, stampBrief } from '../lib/brief-freshness.mjs'
import { refreshStaleBriefs } from '../lib/brief-refresh.mjs'
import { runProjectFacts } from '../lib/project-facts.mjs'
import { projectFreshness, refreshProjectBrief, stampProjectBrief } from '../lib/project-brief.mjs'

const HELP = `nat — nat-mode 硬层 CLI（给 agent 用）

用法:
  nat status [--repo PATH] [--task ID] [--json]
  nat check [--repo PATH] [--task ID] [--json]
  nat evidence [--repo PATH] [--task ID] [--json]
  nat evidence record --task ID [--kind run]
  nat brief --role lead|dev|verifier|reviewer|human --task ID [--json]
  nat lifecycle [--repo PATH] [--json]
  nat gate --task ID --action ACTION [--role ROLE] [--reason TEXT]
  nat dispatch --role ROLE --task ID [--ade orca|cursor] [--dry-run] [--json]
  nat testdata run [--repo PATH] [--json]
  nat guard --task ID [--role ROLE] [--json]
  nat verify --task ID [--expect red|green] [--json]
  nat overview [--task ID] [--json]
  nat worktree [--json]
  nat decisions [--task ID] [--json]
  nat dim-facts --dim worktree|branch|pr [--repo PATH] [--json]
  nat brief-freshness --task ID [--dim task|worktree|branch|pr] [--repo PATH] [--json]
  nat brief-stamp --task ID [--dim task|worktree|branch|pr] [--repo PATH] [--json]
  nat brief-snapshot --task ID [--reason TEXT] [--json]
  nat brief-refresh --task ID [--dim task|worktree|branch|pr] [--repo PATH] [--json]
  nat project-facts [--repo PATH] [--json]
  nat project-freshness [--repo PATH] [--json]
  nat project-stamp [--repo PATH] [--json]
  nat project-refresh [--repo PATH] [--json]
`

function print(value, json) {
  if (json) process.stdout.write(JSON.stringify(value, null, 2) + '\n')
  else if (typeof value === 'string') process.stdout.write(value.endsWith('\n') ? value : value + '\n')
  else process.stdout.write(JSON.stringify(value, null, 2) + '\n')
}

function humanStatus(data) {
  if (data.task) {
    const t = data.task
    return [
      `${t.taskId}  ${t.phase}  dirty=${t.dirty}  verify=${t.verify}  evidence=${t.evidenceNow}`,
      `  ${t.branch}  ${t.path}`,
      `  gates: ${(t.gates || []).map((g) => g.id).join(', ') || '—'}`,
    ].join('\n')
  }
  return (data.tasks || [])
    .map((t) => `${t.taskId.padEnd(36)} ${String(t.phase).padEnd(12)} dirty=${t.dirty} evidence=${t.evidenceNow}`)
    .join('\n')
}

async function main() {
  const argv = process.argv.slice(2)
  const cmd = argv[0]
  if (!cmd || cmd === '-h' || cmd === '--help') {
    print(HELP, false)
    return
  }
  const { values, positionals } = parseArgs({
    args: argv.slice(1),
    options: {
      repo: { type: 'string' },
      task: { type: 'string' },
      role: { type: 'string' },
      action: { type: 'string' },
      ade: { type: 'string' },
      kind: { type: 'string' },
      expect: { type: 'string' },
      reason: { type: 'string' },
      json: { type: 'boolean', default: false },
      dim: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
    },
    allowPositionals: true,
  })
  const repo = values.repo || process.env.NAT_REPO || DEFAULT_REPO
  const projectRepo = values.repo || process.env.NAT_PROJECT_REPO || '/home/lyc/orca-plugin'
  const json = Boolean(values.json)

  if (cmd === 'status') {
    const data = await runStatus(repo, values.task)
    print(json ? data : humanStatus(data), json)
    return
  }
  if (cmd === 'check') {
    const data = runCheck(repo, values.task || 'branch-proto/sidebar-panels')
    print(data, json || true)
    if (!data.ok) process.exitCode = 2
    return
  }
  if (cmd === 'evidence') {
    if (positionals[0] === 'record' || argv[1] === 'record') {
      if (!values.task) throw new Error('evidence record 需要 --task')
      const meta = recordEvidence(repo, values.task, { kind: values.kind || 'run' })
      print(meta, json || true)
      return
    }
    if (!values.task) throw new Error('evidence 需要 --task')
    print(evidenceStatus(repo, values.task), json || true)
    return
  }
  if (cmd === 'brief') {
    if (!values.task) throw new Error('brief 需要 --task')
    const data = await runBrief(repo, values.task, values.role || 'dev')
    print(json ? data : data.markdown, json)
    return
  }
  if (cmd === 'lifecycle') {
    print(loadLifecycle(repo), json || true)
    return
  }
  if (cmd === 'gate') {
    if (!values.task || !values.action) throw new Error('gate 需要 --task 和 --action')
    print(await applyGate(repo, values.task, values.action, values.role || 'human', values.reason || ''), json || true)
    return
  }
  if (cmd === 'dispatch') {
    if (!values.task) throw new Error('dispatch 需要 --task')
    print(await runDispatch(repo, values.task, values.role || 'dev', values.ade || 'cursor', Boolean(values['dry-run'])), json || true)
    return
  }
  if (cmd === 'testdata') {
    const data = runTestdata(repo)
    print(data, json || true)
    if (!data.ok) process.exitCode = 2
    return
  }
  if (cmd === 'guard') {
    if (!values.task) throw new Error('guard 需要 --task')
    const data = runGuard(repo, values.task, values.role || 'dev')
    print(data, json || true)
    if (!data.ok) process.exitCode = 2
    return
  }
  if (cmd === 'verify') {
    if (!values.task) throw new Error('verify 需要 --task')
    if (values.expect) {
      const data = runVerify(repo, values.task, values.expect)
      print(data, json || true)
      if (!data.matched) process.exitCode = 2
      return
    }
    print(inspectVerification(repo, values.task), json || true)
    return
  }
  if (cmd === 'overview') {
    const data = runOverview(repo, values.task)
    print(json ? data : data.markdown, json)
    return
  }
  if (cmd === 'dim-facts') {
    if (!values.dim) throw new Error('dim-facts 需要 --dim worktree|branch|pr')
    const facts = await collectFacts(repo)
    const payload = { ok: true, dim: values.dim, [values.dim]: facts[values.dim] || null }
    print(payload, json || true)
    return
  }
  if (cmd === 'brief-freshness') {
    if (!values.task) throw new Error('brief-freshness 需要 --task')
    if (values.dim) print(await briefFreshness(repo, values.task, values.dim), json || true)
    else {
      const briefs = []
      for (const dim of ['task', 'worktree', 'branch', 'pr']) {
        briefs.push(await briefFreshness(repo, values.task, dim))
      }
      print({ ok: true, taskId: values.task, briefs }, json || true)
    }
    return
  }
  if (cmd === 'brief-stamp') {
    if (!values.task) throw new Error('brief-stamp 需要 --task')
    print(values.dim ? await stampBrief(repo, values.task, values.dim) : await stampAll(repo, values.task), json || true)
    return
  }
  if (cmd === 'brief-snapshot') {
    if (!values.task) throw new Error('brief-snapshot 需要 --task')
    print(snapshotBriefs(values.task, values.reason), json || true)
    return
  }
  if (cmd === 'brief-refresh') {
    if (!values.task) throw new Error('brief-refresh 需要 --task')
    print(await refreshStaleBriefs(repo, values.task, values.dim), json || true)
    return
  }
  if (cmd === 'project-facts') {
    print(await runProjectFacts(projectRepo), json || true)
    return
  }
  if (cmd === 'project-freshness') {
    print(await projectFreshness(projectRepo), json || true)
    return
  }
  if (cmd === 'project-stamp') {
    print(await stampProjectBrief(projectRepo), json || true)
    return
  }
  if (cmd === 'project-refresh') {
    print(await refreshProjectBrief(projectRepo), json || true)
    return
  }
  if (cmd === 'worktree') {
    const data = listWorktrees(repo).map((wt) => ({
      taskId: taskIdFor(wt, repo),
      path: wt.path,
      branch: wt.branch,
      head: wt.head,
    }))
    print(data, json || true)
    return
  }
  if (cmd === 'decisions') {
    print(readDecisions(values.task), json || true)
    return
  }
  if (cmd === 'decide') {
    appendDecision({
      taskId: values.task,
      action: values.action || 'note',
      actor: values.role || 'human',
      reason: values.reason || '',
      result: 'noted',
    })
    print({ ok: true }, json || true)
    return
  }
  throw new Error('未知命令：' + cmd + '\n' + HELP)
}

main().catch((err) => {
  process.stderr.write(String(err.message || err) + '\n')
  process.exit(1)
})
