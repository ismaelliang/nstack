const state = {
  board: null,
  testdata: null,
  selected: new URLSearchParams(location.search).get('task') || '',
}

function repoId() {
  return (window.__TASK_WINDOW_PROJECT__ && window.__TASK_WINDOW_PROJECT__.id)
    || new URLSearchParams(location.search).get('repo')
    || ''
}

function withRepo(path) {
  const id = repoId()
  if (!id) return path
  return path + (path.includes('?') ? '&' : '?') + 'repo=' + encodeURIComponent(id)
}

async function api(path, body) {
  const res = await fetch(withRepo(path), body ? {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  } : undefined)
  const data = await res.json()
  if (!res.ok || data.ok === false) throw new Error(data.error || 'request failed')
  return data.result !== undefined ? data.result : data
}

function $(id) { return document.getElementById(id) }

function selectedTask() {
  const tasks = state.board?.tasks || []
  return tasks.find((t) => t.taskId === state.selected) || tasks[0] || null
}

function renderRail(phase) {
  const phases = state.board?.phases || []
  $('rail').innerHTML = phases.map((name) => `<span class="${name === phase ? 'on' : ''}">${name}</span>`).join('')
}

function renderTasks() {
  const tasks = state.board?.tasks || []
  $('tasks').innerHTML = tasks.map((task) => `
    <button type="button" class="task ${task.taskId === state.selected ? 'on' : ''}" data-task="${task.taskId}">
      <strong>${task.taskId}</strong>
      <small>${task.phase} · dirty ${task.dirty} · ${task.branch || 'no-branch'}</small>
    </button>
  `).join('') || '<p class="muted">没有任务 worktree。</p>'
}

function renderDetail() {
  const task = selectedTask()
  if (!task) {
    $('task-title').textContent = '没有任务'
    return
  }
  state.selected = task.taskId
  $('task-title').textContent = task.taskId
  $('task-meta').textContent = `${task.path} · HEAD ${String(task.head || '').slice(0, 8)}`
  $('pills').innerHTML = [
    `<span class="pill">${task.phase}</span>`,
    task.mergeApproved ? '<span class="pill ok">已批准合并</span>' : '',
    task.mergeVia ? `<span class="pill ${task.mergeVia === 'gate' ? 'ok' : 'bad'}" title="合并路径：gate 走批准门禁，bypass 绕过门禁">mergeVia ${task.mergeVia}</span>` : '',
    `<span class="pill ${task.dirty ? 'bad' : 'ok'}">dirty ${task.dirty}</span>`,
    `<span class="pill">verify ${task.verify}</span>`,
    `<span class="pill ${task.evidenceNow === 'Fresh' ? 'ok' : 'bad'}">evidence ${task.evidenceNow || task.evidence}</span>`,
    `<span class="pill">${task.specApproved ? '规格已批准' : '规格未批准'}</span>`,
  ].filter(Boolean).join('')
  $('gates').innerHTML = (task.gates || []).map((gate) =>
    `<button type="button" data-gate="${gate.id}">${gate.id} → ${gate.to}</button>`
  ).join('') || '<span class="muted">当前阶段没有可点的关卡。</span>'
  renderRail(task.phase)
}

function render() {
  if (!state.selected && state.board?.tasks?.[0]) state.selected = state.board.tasks[0].taskId
  renderTasks()
  renderDetail()
  const td = state.testdata
  $('status-line').textContent = td
    ? `test-as-data ${td.ok ? '通过' : '失败'} · ${td.passed}/${(td.cases || []).length}`
    : '生命周期已加载。'
}

async function refresh() {
  const [life, status] = await Promise.all([
    api('/api/nat/lifecycle'),
    api('/api/nat/status'),
  ])
  const byId = Object.fromEntries((status.tasks || []).map((t) => [t.taskId, t]))
  state.board = {
    ...life,
    tasks: (life.tasks || []).map((task) => ({ ...task, ...(byId[task.taskId] || {}) })),
  }
  render()
}

async function run(label, fn) {
  $('status-line').textContent = label
  try {
    await fn()
  } catch (err) {
    $('status-line').textContent = String(err.message || err)
  }
}

document.addEventListener('click', (ev) => {
  const taskBtn = ev.target.closest('[data-task]')
  if (taskBtn) {
    state.selected = taskBtn.getAttribute('data-task')
    render()
    return
  }
  const gateBtn = ev.target.closest('[data-gate]')
  if (gateBtn) {
    const task = selectedTask()
    run('正在过关卡…', async () => {
      await api('/api/nat/gate', { task: task.taskId, action: gateBtn.getAttribute('data-gate') })
      await refresh()
      $('status-line').textContent = '关卡已记录。'
    })
    return
  }
  const act = ev.target.closest('[data-act]')?.getAttribute('data-act')
  if (!act) return
  const task = selectedTask()
  if (act === 'refresh') return run('刷新中…', refresh)
  if (act === 'testdata') {
    return run('正在跑 test-as-data…', async () => {
      state.testdata = await api('/api/nat/testdata')
      $('hard').textContent = JSON.stringify(state.testdata, null, 2)
      render()
    })
  }
  if (!task) return
  if (act === 'check') {
    return run('正在跑 check，可能要一会儿…', async () => {
      const result = await api('/api/nat/check', { task: task.taskId })
      $('hard').textContent = JSON.stringify(result, null, 2)
      $('status-line').textContent = result.ok ? 'check 通过' : 'check 未通过，见硬层输出'
    })
  }
  if (act === 'evidence') {
    return run('读取证据…', async () => {
      const result = await api('/api/nat/evidence?task=' + encodeURIComponent(task.taskId))
      $('hard').textContent = JSON.stringify(result, null, 2)
      $('status-line').textContent = '证据 ' + result.freshness
    })
  }
  if (act === 'record') {
    return run('记录证据…', async () => {
      const result = await api('/api/nat/evidence', { task: task.taskId, record: true, kind: 'panel' })
      $('hard').textContent = JSON.stringify(result, null, 2)
      await refresh()
    })
  }
  if (act === 'brief') {
    return run('生成 brief…', async () => {
      const result = await api('/api/nat/brief', { task: task.taskId, role: $('role').value })
      $('soft').textContent = result.markdown
      $('status-line').textContent = 'brief 已生成'
    })
  }
  if (act === 'dispatch') {
    return run('派工中…', async () => {
      const result = await api('/api/nat/dispatch', {
        task: task.taskId,
        role: $('role').value,
        ade: $('ade').value,
        dryRun: $('dry').checked,
      })
      $('soft').textContent = JSON.stringify(result, null, 2)
      $('status-line').textContent = result.launch?.dryRun ? '派工演练完成' : '已派工'
    })
  }
})

const backLink = document.querySelector('.top-actions a.ghost')
if (backLink) backLink.href = withRepo('/?tab=taskgraph')

refresh().catch((err) => {
  $('status-line').textContent = String(err.message || err)
})
