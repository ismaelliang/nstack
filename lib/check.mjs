import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { resolveTask } from './git.mjs'
import { runTestdata } from './testdata.mjs'
import { runGuard } from './guard.mjs'
import { inspectVerification } from './verify.mjs'

function runCmd(cwd, command, args, timeout = 30000) {
  const started = Date.now()
  try {
    const stdout = execFileSync(command, args, {
      cwd,
      encoding: 'utf8',
      timeout,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    })
    return { ok: true, command: [command, ...args], stdout: stdout.slice(-4000), stderr: '', ms: Date.now() - started }
  } catch (err) {
    return {
      ok: false,
      command: [command, ...args],
      stdout: String(err.stdout || '').slice(-4000),
      stderr: String(err.stderr || err.message || err).slice(-4000),
      ms: Date.now() - started,
      exitCode: err.status ?? 1,
    }
  }
}

function detectProjectChecks(wtPath) {
  const checks = []
  const tsconfig = path.join(wtPath, 'tsconfig.json')
  if (fs.existsSync(tsconfig)) {
    const tsc = path.join(wtPath, 'node_modules', '.bin', 'tsc')
    if (fs.existsSync(tsc)) checks.push({ id: 'tsc', command: tsc, args: ['--noEmit', '-p', 'tsconfig.json'] })
    else checks.push({ id: 'tsc', skipped: true, reason: '未安装本地 tsc' })
  }
  const tests = []
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name)
      if (ent.isDirectory() && ent.name !== 'node_modules') walk(full)
      else if (ent.isFile() && /\.test\.(ts|js|mjs)$/.test(ent.name)) tests.push(full)
    }
  }
  walk(path.join(wtPath, 'src'))
  if (tests.length) {
    checks.push({
      id: 'node-test',
      command: process.execPath,
      args: ['--experimental-strip-types', '--test', ...tests.slice(0, 20)],
    })
  }
  if (fs.existsSync(path.join(wtPath, 'package.json'))) {
    const pkg = JSON.parse(fs.readFileSync(path.join(wtPath, 'package.json'), 'utf8'))
    if (pkg.scripts?.test) checks.push({ id: 'npm-test', command: 'npm', args: ['test', '--silent'] })
  }
  if (fs.existsSync(path.join(wtPath, 'pytest.ini')) || fs.existsSync(path.join(wtPath, 'tests'))) {
    checks.push({ id: 'pytest', command: 'python3', args: ['-m', 'pytest', '-q'] })
  }
  return checks
}

export function runCheck(repo, taskId) {
  const task = resolveTask(repo, taskId)
  if (!task) throw new Error('找不到任务：' + taskId)
  const detected = detectProjectChecks(task.path)
  const results = detected.map((item) => {
    if (item.skipped) return { id: item.id, ok: false, skipped: true, reason: item.reason }
    return { id: item.id, ...runCmd(task.path, item.command, item.args) }
  })
  const testdata = runTestdata(repo)
  const guard = runGuard(repo, task.taskId, 'dev')
  const verification = inspectVerification(repo, task.taskId)
  const blocking = results.filter((r) => !r.skipped && r.ok === false)
  return {
    taskId: task.taskId,
    path: task.path,
    branch: task.branch,
    head: task.head,
    projectChecks: results,
    testdata,
    guard,
    verification,
    ok: blocking.length === 0 && testdata.ok && guard.ok,
    summary: {
      projectFailed: blocking.length,
      projectSkipped: results.filter((r) => r.skipped).length,
      testdataFailed: testdata.failed,
      guardOk: guard.ok,
      verification: verification.state,
    },
  }
}
