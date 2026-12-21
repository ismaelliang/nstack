import { execFileSync } from 'node:child_process'

function git(repo, args) {
  try {
    return execFileSync('git', ['-c', 'safe.directory=*', '-C', repo, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
    }).trim()
  } catch {
    return ''
  }
}

function parseGithub(remote) {
  const match = String(remote || '').match(/github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i)
  if (!match) return null
  return { owner: match[1], repo: match[2], slug: match[1] + '/' + match[2] }
}

function githubToken() {
  if (process.env.GITHUB_TOKEN || process.env.GH_TOKEN) {
    return process.env.GITHUB_TOKEN || process.env.GH_TOKEN
  }
  try {
    const filled = execFileSync('git', ['credential', 'fill'], {
      encoding: 'utf8',
      input: 'protocol=https\nhost=github.com\n\n',
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    })
    const fields = Object.fromEntries(
      filled
        .split(/\r?\n/)
        .filter((line) => line.includes('='))
        .map((line) => {
          const idx = line.indexOf('=')
          return [line.slice(0, idx), line.slice(idx + 1)]
        }),
    )
    return fields.password || ''
  } catch {
    return ''
  }
}

async function githubJson(url) {
  const token = githubToken()
  if (!token) return { ok: false, error: '没有 GitHub 凭据' }
  const res = await fetch(url, {
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'nat-mode-dim-facts',
      'X-GitHub-Api-Version': '2022-11-28',
    },
  })
  const data = await res.json()
  if (!res.ok) return { ok: false, error: (data && data.message) || 'GitHub 查询失败 ' + res.status }
  return { ok: true, data }
}

function countKinds(repo) {
  const counts = { modified: 0, added: 0, deleted: 0, untracked: 0, other: 0 }
  for (const line of git(repo, ['status', '--porcelain', '-uall']).split(/\r?\n/).filter(Boolean)) {
    const code = line.slice(0, 2)
    if (code === '??') counts.untracked += 1
    else if (code.includes('D')) counts.deleted += 1
    else if (code.includes('A')) counts.added += 1
    else if (code.includes('M')) counts.modified += 1
    else counts.other += 1
  }
  return counts
}

function worktreeFacts(repo) {
  const counts = countKinds(repo)
  const dirty = Object.values(counts).reduce((sum, n) => sum + n, 0)
  return {
    path: git(repo, ['rev-parse', '--show-toplevel']) || repo,
    branch: git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']) || null,
    dirty,
    counts,
  }
}

function branchFacts(repo) {
  const name = git(repo, ['rev-parse', '--abbrev-ref', 'HEAD'])
  const head = git(repo, ['rev-parse', '--short', 'HEAD'])
  const upstream = git(repo, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'])
  const aheadBehind = upstream ? git(repo, ['rev-list', '--left-right', '--count', upstream + '...HEAD']) : ''
  const [behind, ahead] = aheadBehind ? aheadBehind.split(/\s+/).map(Number) : [null, null]
  const base = git(repo, ['rev-parse', '--verify', 'origin/main'])
    ? 'origin/main'
    : git(repo, ['rev-parse', '--verify', 'main'])
      ? 'main'
      : ''
  const commits = git(repo, ['log', '--format=%h%x09%s', base ? base + '..HEAD' : '-12'])
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [short, ...subject] = line.split('\t')
      return { short, subject: subject.join('\t') }
    })
  return {
    name: name || null,
    head: head || null,
    upstream: upstream || null,
    ahead,
    behind,
    base: base || null,
    commits,
  }
}

function actorKind(login, body) {
  const name = String(login || '')
  const text = String(body || '')
  if (/\[bot\]$/i.test(name) || /\b(reviewer agent|agent review|nat reviewer)\b/i.test(text)) return 'agent'
  return 'human'
}

function remoteWorktreeFacts(task) {
  return {
    path: '',
    branch: (task && task.branch) || null,
    dirty: 0,
    counts: { modified: 0, added: 0, deleted: 0, untracked: 0, other: 0 },
    remoteOnly: true,
    head: (task && task.head) || null,
  }
}

async function prFactsByNumber(repo, number) {
  const github = parseGithub(git(repo, ['remote', 'get-url', 'origin']))
  if (!github) return { exists: false, error: '没有 GitHub remote' }
  if (!number) return { exists: false }
  const detail = await githubJson('https://api.github.com/repos/' + github.slug + '/pulls/' + number)
  if (!detail.ok) return { exists: false, error: detail.error }
  return prFactsFromPull(github, detail.data)
}

async function remoteBranchFacts(repo, task) {
  const name = (task && task.branch) || ''
  const ref = name && (git(repo, ['rev-parse', '--verify', name])
    ? name
    : git(repo, ['rev-parse', '--verify', 'origin/' + name])
      ? 'origin/' + name
      : '')
  if (ref) {
    const head = git(repo, ['rev-parse', '--short', ref])
    const upstream = name ? git(repo, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', name + '@{upstream}']) : ''
    const aheadBehind = upstream ? git(repo, ['rev-list', '--left-right', '--count', upstream + '...' + ref]) : ''
    const [behind, ahead] = aheadBehind ? aheadBehind.split(/\s+/).map(Number) : [null, null]
    const base = git(repo, ['rev-parse', '--verify', 'origin/main'])
      ? 'origin/main'
      : git(repo, ['rev-parse', '--verify', 'main'])
        ? 'main'
        : ''
    const commits = git(repo, ['log', '--format=%h%x09%s', base ? base + '..' + ref : '-12', ref])
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [short, ...subject] = line.split('\t')
        return { short, subject: subject.join('\t') }
      })
    return {
      name: name || null,
      head: head || null,
      upstream: upstream || (name ? 'origin/' + name : null),
      ahead,
      behind,
      base: base || null,
      commits,
      remoteOnly: true,
    }
  }
  const pr = task && task.prNumber ? await prFactsByNumber(repo, task.prNumber) : { exists: false }
  const github = parseGithub(git(repo, ['remote', 'get-url', 'origin']))
  let commits = []
  let head = ''
  if (github && task && task.prNumber) {
    const listed = await githubJson('https://api.github.com/repos/' + github.slug + '/pulls/' + task.prNumber + '/commits')
    if (listed.ok && Array.isArray(listed.data)) {
      commits = listed.data.map((item) => ({
        short: String(item.sha || '').slice(0, 7),
        subject: String((item.commit && item.commit.message) || '').split(/\r?\n/)[0],
      }))
      head = commits.length ? commits[commits.length - 1].short : ''
    }
  }
  return {
    name: name || (pr.head && pr.head.ref) || null,
    head: head || null,
    upstream: name ? 'origin/' + name : null,
    ahead: null,
    behind: null,
    base: 'origin/main',
    commits,
    remoteOnly: true,
  }
}

async function prFactsFromPull(github, pull) {
  const [detail, comments, reviews, inline] = await Promise.all([
    githubJson('https://api.github.com/repos/' + github.slug + '/pulls/' + pull.number),
    githubJson('https://api.github.com/repos/' + github.slug + '/issues/' + pull.number + '/comments'),
    githubJson('https://api.github.com/repos/' + github.slug + '/pulls/' + pull.number + '/reviews'),
    githubJson('https://api.github.com/repos/' + github.slug + '/pulls/' + pull.number + '/comments'),
  ])
  const pr = detail.ok ? detail.data : pull
  const notes = []
  for (const row of comments.ok ? comments.data : []) {
    notes.push({ login: row.user && row.user.login, body: row.body || '', kind: actorKind(row.user && row.user.login, row.body) })
  }
  for (const row of reviews.ok ? reviews.data : []) {
    notes.push({
      login: row.user && row.user.login,
      body: row.body || '',
      state: row.state,
      kind: actorKind(row.user && row.user.login, row.body),
    })
  }
  for (const row of inline.ok ? inline.data : []) {
    notes.push({
      login: row.user && row.user.login,
      body: row.body || '',
      path: row.path,
      kind: actorKind(row.user && row.user.login, row.body),
    })
  }
  return {
    exists: true,
    number: pr.number,
    state: pr.state,
    draft: Boolean(pr.draft),
    merged: Boolean(pr.merged_at || pr.merged),
    title: pr.title,
    body: pr.body || '',
    url: pr.html_url,
    submitter: (pr.user && pr.user.login) || '',
    updatedAt: pr.updated_at || '',
    head: pr.head || null,
    agentReviews: notes.filter((item) => item.kind === 'agent'),
    humanReviews: notes.filter((item) => item.kind === 'human'),
  }
}

async function prFacts(repo, task) {
  if (task && task.prNumber) return prFactsByNumber(repo, task.prNumber)
  const branch = (task && task.branch) || git(repo, ['rev-parse', '--abbrev-ref', 'HEAD'])
  const github = parseGithub(git(repo, ['remote', 'get-url', 'origin']))
  if (!github) return { exists: false, error: '没有 GitHub remote' }
  const listed = await githubJson('https://api.github.com/repos/' + github.slug + '/pulls?state=all&per_page=30')
  if (!listed.ok) return { exists: false, error: listed.error }
  const pull = (listed.data || []).find((item) => item.head && item.head.ref === branch)
  if (!pull) return { exists: false }
  return prFactsFromPull(github, pull)
}

export async function runDimFacts(repo, dim, task) {
  const remoteOnly = Boolean(task && task.remoteOnly)
  if (dim === 'worktree') return { ok: true, dim, worktree: remoteOnly ? remoteWorktreeFacts(task) : worktreeFacts(repo) }
  if (dim === 'branch') return { ok: true, dim, branch: remoteOnly ? await remoteBranchFacts(repo, task) : branchFacts(repo) }
  if (dim === 'pr') return { ok: true, dim, pr: await prFacts(repo, task) }
  throw new Error('dim 只能是 worktree、branch 或 pr')
}
