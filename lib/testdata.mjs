// test-as-data prototype: fixture + runner + oracle.
// New cases are added as data. The runner stays generic.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { dirtyFiles, listWorktrees, taskIdFor } from './git.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const FIXTURE_DIR = path.join(ROOT, 'testdata', 'fixtures')
const ORACLE_DIR = path.join(ROOT, 'testdata', 'oracle')

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

export function loadCases() {
  if (!fs.existsSync(FIXTURE_DIR)) return []
  return fs
    .readdirSync(FIXTURE_DIR)
    .filter((name) => name.endsWith('.json'))
    .map((name) => {
      const fixture = readJson(path.join(FIXTURE_DIR, name))
      const oraclePath = path.join(ORACLE_DIR, name)
      const oracle = fs.existsSync(oraclePath) ? readJson(oraclePath) : { expect: {} }
      return { id: name.replace(/\.json$/, ''), fixture, oracle }
    })
}

function liveFacts(repo) {
  const trees = listWorktrees(repo).map((wt) => ({
    taskId: taskIdFor(wt, repo),
    path: wt.path,
    branch: wt.branch,
    head: wt.head,
    dirty: dirtyFiles(wt.path).length,
  }))
  return { repo, worktrees: trees }
}

function matchOracle(live, oracle) {
  const failures = []
  const expect = oracle.expect || {}
  if (typeof expect.minWorktrees === 'number' && live.worktrees.length < expect.minWorktrees) {
    failures.push(`worktree 数量 ${live.worktrees.length} < ${expect.minWorktrees}`)
  }
  for (const branch of expect.requiredBranches || []) {
    if (!live.worktrees.some((wt) => wt.branch === branch)) failures.push('缺少分支 ' + branch)
  }
  for (const taskId of expect.requiredTasks || []) {
    if (!live.worktrees.some((wt) => wt.taskId === taskId)) failures.push('缺少任务 ' + taskId)
  }
  if (expect.mainClean === true) {
    const main = live.worktrees.find((wt) => wt.taskId === 'main')
    if (main && main.dirty > 0) failures.push('主检出有未提交改动')
  }
  return failures
}

function belongsToRepo(item, repo) {
  const provenance = item.fixture.provenance || {}
  const targets = [provenance.repo, provenance.workspace].filter(Boolean).map((entry) => path.resolve(entry))
  if (!targets.length) return true
  return targets.includes(path.resolve(repo))
}

export function runTestdata(repo) {
  const live = liveFacts(repo)
  const cases = loadCases().filter((item) => belongsToRepo(item, repo)).map((item) => {
    const failures = matchOracle(live, item.oracle)
    return {
      id: item.id,
      fixture: item.fixture.id || item.id,
      provenance: item.fixture.provenance || null,
      ok: failures.length === 0,
      failures,
    }
  })
  const failed = cases.filter((c) => !c.ok)
  return {
    kind: 'test-as-data',
    runner: 'nat-mode/testdata/runner',
    live,
    cases,
    ok: failed.length === 0,
    passed: cases.length - failed.length,
    failed: failed.length,
  }
}
