import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { NSTACK_ROOT } from './paths.mjs'

const DEFAULT_TIMEOUT_MS = Number(process.env.NAT_BRIEF_TIMEOUT_MS || 240000)

function executable(file) {
  try {
    fs.accessSync(file, fs.constants.X_OK)
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

export function findAgent() {
  if (process.env.NAT_BRIEF_AGENT) return process.env.NAT_BRIEF_AGENT
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue
    const candidate = path.join(dir, 'claude')
    if (executable(candidate)) return candidate
  }
  const versions = path.join(os.homedir(), '.nvm', 'versions', 'node')
  try {
    const dirs = fs.readdirSync(versions).sort().reverse()
    for (const version of dirs) {
      const candidate = path.join(versions, version, 'bin', 'claude')
      if (executable(candidate)) return candidate
    }
  } catch {
    // fall through to the clear error below
  }
  return null
}

function agentEnv() {
  const env = { ...process.env }
  for (const key of Object.keys(env)) {
    if (key === 'CLAUDECODE' || key === 'AI_AGENT' || key.startsWith('CLAUDE_CODE_') || key.startsWith('CLAUDE_')) {
      delete env[key]
    }
  }
  const binDir = path.join(NSTACK_ROOT, 'bin')
  env.PATH = [binDir, env.PATH].filter(Boolean).join(path.delimiter)
  env.NSTACK_ROOT = NSTACK_ROOT
  env.NAT_CLI = path.join(binDir, 'nat')
  return env
}

function validBrief(text) {
  const value = String(text || '').trim()
  if (value.length < 40) return false
  return /^---\r?\n[\s\S]*?\r?\n---/.test(value) && /^title:\s*\S+/m.test(value)
}

export async function writeBriefWithAgent({ prompt, cwd, file, extraDirs = [], timeoutMs = DEFAULT_TIMEOUT_MS }) {
  const bin = findAgent()
  if (!bin) throw new Error('找不到 claude CLI，先设置 NAT_BRIEF_AGENT 或在 PATH 里提供 claude')
  if (!fs.existsSync(cwd)) throw new Error('简报现场目录不存在：' + cwd)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const previous = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
  const dirs = [...new Set([path.dirname(file), ...extraDirs].filter(Boolean))]
  const args = [
    '-p',
    prompt,
    '--output-format',
    'text',
    '--dangerously-skip-permissions',
    '--setting-sources',
    'user',
    '--max-turns',
    '60',
    ...dirs.flatMap((dir) => ['--add-dir', dir]),
  ]
  try {
    const result = await new Promise((resolve) => {
      const child = spawn(bin, args, {
        cwd,
        env: agentEnv(),
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      let stdout = ''
      let stderr = ''
      let settled = false
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        child.kill('SIGTERM')
        setTimeout(() => child.kill('SIGKILL'), 3000).unref()
        resolve({ code: -1, stdout, stderr: stderr + '\n简报 agent 超时' })
      }, timeoutMs)
      child.stdout.on('data', (chunk) => { stdout += String(chunk) })
      child.stderr.on('data', (chunk) => { stderr += String(chunk) })
      child.on('error', (err) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve({ code: -1, stdout, stderr: stderr + '\n' + String(err?.message || err) })
      })
      child.on('close', (code) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve({ code, stdout, stderr })
      })
    })
    if (result.code !== 0) {
      const detail = (result.stderr || result.stdout || '').trim().slice(-500)
      throw new Error('简报 agent 没有完成' + (detail ? '：' + detail : ''))
    }
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
    if (!validBrief(text)) throw new Error('简报 agent 没有写出有效的 markdown：' + file)
    return { ok: true, file, reply: String(result.stdout || '').trim().slice(0, 300) }
  } catch (err) {
    if (previous != null) fs.writeFileSync(file, previous)
    else if (fs.existsSync(file)) fs.unlinkSync(file)
    throw err
  }
}
