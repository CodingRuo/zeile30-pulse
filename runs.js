const { EventEmitter, TaskGroup, tasks, window, workspace } = require('vscode')

function category(task) {
  const name = task.definition.script || task.name
  if (task.group?.id === TaskGroup.Test.id || /\b(tests?|vitest|jest|pytest|playwright)\b/i.test(name)) return 'Test'
  if (task.group?.id === TaskGroup.Build.id || /\b(build|compile|tsc|typecheck|check|lint|eslint|stylelint|verify)\b/i.test(name)) return 'Build'
  if (task.definition.type === 'zeile30-script') return 'Skript'
}

function key(task) {
  return JSON.stringify([task.scope?.uri?.toString() || task.scope, task.source, task.name, task.definition.type, task.definition.path])
}

function inWorkspace(task) {
  const uri = task.scope?.uri
  return !uri || workspace.workspaceFolders?.some(folder => folder.uri.toString() === uri.toString())
}

function describe(task) {
  return [task.scope?.name, task.source].filter(Boolean).join(' · ')
}

function monitor(context, errors, update) {
  const active = new Map()
  const recent = []
  const pending = new Set()
  const finished = new WeakMap()
  const checks = new EventEmitter()
  context.subscriptions.push(checks)
  let lastCheck, failedCheck
  let failed
  let nextId = 0
  let steps = []
  let busy = false
  let choosing = false
  let stopping = false
  let current
  let resolveStep

  function start(execution) {
    const { task } = execution
    if (active.has(execution) || finished.has(execution)) return
    const id = key(task)
    const kind = category(task) || (pending.has(id) && 'Prüfung')
    if (!kind) return
    if (!errors.since) errors.baseline()
    if (!active.size && !busy) {
      failed = undefined
      failedCheck = undefined
    }
    const previous = recent.find(item => item.key === id && item.code !== undefined)
    const run = {
      id: ++nextId, key: id, task, kind, started: Date.now(), previous: previous?.duration,
      from: errors.sequence, signal: kind === 'Test' ? 'test' : 'build'
    }
    active.set(execution, run)
    update()
  }

  function end(execution, code) {
    const run = active.get(execution)
    if (!run) return
    active.delete(execution)
    run.to = errors.sequence
    run.duration = Date.now() - run.started
    run.code = code
    run.signal = code === undefined ? 'stopped' : code === 0 ? 'success' : 'failure'
    if (run.signal === 'failure') failed = run
    if (run.kind !== 'Skript' || pending.has(run.key) && busy) {
      // A later success in the same batch must not mask a failed check.
      if (run.signal === 'failure') failedCheck = run
      const { kind, signal, started, duration } = failedCheck || run
      lastCheck = Object.freeze({ kind, signal, time: started + duration })
      checks.fire(lastCheck)
    }
    recent.unshift(run)
    if (recent.length > 30) recent.pop()
    finished.set(execution, run)
    if (current === execution) resolveStep(run)
    update()
  }

  function running(task) {
    return tasks.taskExecutions.some(item => key(item.task) === key(task))
  }

  function serialize(run) {
    const { id, task, kind, signal, started, duration, previous, code, from, to } = run
    return {
      id, name: task.name, source: describe(task), kind, signal, started, duration, previous, code,
      error: errors.firstDuring(from, to ?? errors.sequence, task.scope?.uri?.toString()),
      retry: duration !== undefined && !busy && inWorkspace(task) && !pending.has(run.key) && !running(task)
    }
  }

  function state() {
    const live = [...active.values()].reverse()
    const result = live[0] || failed || recent[0]
    return {
      runs: [...live, ...recent].map(serialize), focus: result?.id,
      busy, stopping, choosing,
      steps: steps.map(({ task, signal, duration, code }) => ({
        name: task.name, source: describe(task), signal, duration, code
      }))
    }
  }

  async function choose() {
    if (choosing || busy || !workspace.isTrusted) return
    choosing = true
    update()
    try {
      const available = (await tasks.fetchTasks()).filter(task => !task.isBackground && category(task))
      if (!available.length) {
        return window.showInformationMessage('Keine passenden VS-Code-Tasks gefunden. Lege eine Build- oder Testaufgabe an oder aktiviere die Skripterkennung.')
      }
      const rank = task => {
        if (/\blint\b/i.test(task.name)) return 0
        if (/\b(check|typecheck|tsc)\b/i.test(task.name)) return 1
        return category(task) === 'Test' ? 2 : 3
      }
      available.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
      const choices = available.map(task => ({
        task, label: task.name, description: describe(task),
        picked: steps.some(step => key(step.task) === key(task))
      }))
      const picked = await window.showQuickPick(choices, {
        canPickMany: true, title: 'Pulse · Preflight auswählen',
        placeHolder: 'Prüfungen markieren und mit OK für dieses Fenster übernehmen'
      })
      if (picked && workspace.isTrusted) steps = picked.map(({ task }) => ({ task, signal: 'waiting' }))
    } finally {
      choosing = false
      update()
    }
  }

  async function execute(task, preflight) {
    const id = key(task)
    if (!workspace.isTrusted || !inWorkspace(task) || pending.has(id) || running(task)) throw new Error('Task nicht verfügbar oder bereits aktiv.')
    pending.add(id)
    try {
      const execution = await tasks.executeTask(task)
      start(execution)
      if (!preflight) return
      // A very short task can finish before executeTask returns.
      if (finished.has(execution)) return finished.get(execution)
      current = execution
      const result = new Promise(resolve => { resolveStep = resolve })
      if (stopping) execution.terminate()
      return await result
    } finally {
      pending.delete(id)
      if (preflight) {
        current = undefined
        resolveStep = undefined
      }
      update()
    }
  }

  async function preflight() {
    if (!workspace.isTrusted || busy || choosing || !steps.length) return
    busy = true
    stopping = false
    failed = undefined
    failedCheck = undefined
    steps = steps.map(({ task }) => ({ task, signal: 'waiting' }))
    update()
    try {
      const available = await tasks.fetchTasks()
      for (const step of steps) {
        if (stopping) break
        const matches = available.filter(task => !task.isBackground && key(task) === key(step.task))
        if (matches.length !== 1 || running(step.task)) {
          step.signal = 'unavailable'
          window.showWarningMessage('Prüfung fehlt, ist nicht eindeutig oder läuft bereits. Wähle die Prüfungen neu oder warte auf den laufenden Task.')
          break
        }
        step.signal = 'running'
        update()
        let run
        try {
          run = await execute(matches[0], true)
        } catch (error) {
          step.signal = 'unavailable'
          throw error
        }
        step.duration = run.duration
        step.code = run.code
        step.signal = run.signal
        if (run.signal === 'stopped') break
      }
    } finally {
      busy = false
      stopping = false
      update()
    }
  }

  function stop() {
    if (!busy || stopping) return
    stopping = true
    current?.terminate()
    update()
  }

  async function retry(id) {
    const run = recent.find(item => item.id === id)
    if (!run || busy || !workspace.isTrusted) return
    await execute(run.task, false)
  }

  function listen() {
    context.subscriptions.push(
      tasks.onDidStartTask(({ execution }) => start(execution)),
      tasks.onDidEndTaskProcess(({ execution, exitCode }) => end(execution, exitCode)),
      tasks.onDidEndTask(({ execution }) => end(execution, undefined))
    )
    for (const execution of tasks.taskExecutions) start(execution)
  }

  return { listen, choose, preflight, stop, retry, state, active, recent,
    checks: { getLastCheck: () => lastCheck, onDidChangeCheck: checks.event },
    get result() { return failed || recent[0] } }
}

module.exports = { monitor }
