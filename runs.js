const { EventEmitter, tasks, workspace } = require('vscode')
const { createPreflight, category, key, describe, isRadar, running } = require('./preflight')

function inWorkspace(task) {
  const uri = task.scope?.uri
  return !uri || workspace.workspaceFolders?.some(folder => folder.uri.toString() === uri.toString())
}

function monitor(context, errors, update) {
  const active = new Map()
  const recent = []
  const pending = new Map()
  const finished = new WeakMap()
  const checks = new EventEmitter()
  context.subscriptions.push(checks)
  const sequence = createPreflight(update, { execute, start, end })
  let lastCheck
  let result
  let nextId = 0

  function start(execution) {
    const { task } = execution
    if (active.has(execution) || finished.has(execution)) return
    const id = key(task)
    const kind = category(task) || (pending.has(id) && 'Prüfung')
    if (!kind) return
    if (!errors.since) errors.baseline()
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
    const inSequence = isRadar(run.task) || pending.get(run.key) === true
    result = inSequence ? sequence.complete(execution, run) : run
    if (run.kind !== 'Skript' || inSequence) {
      const { kind, signal, started, duration } = result
      lastCheck = Object.freeze({ kind, signal, time: started + duration })
      checks.fire(lastCheck)
    }
    recent.unshift(run)
    if (recent.length > 30) recent.pop()
    finished.set(execution, run)
    update()
    return run
  }

  function serialize(run) {
    const { id, task, kind, signal, started, duration, previous, code, from, to } = run
    return {
      id, name: task.name, source: describe(task), kind, signal, started, duration, previous, code,
      error: errors.firstDuring(from, to ?? errors.sequence, task.scope?.uri?.toString()),
      retry: !isRadar(task) && duration !== undefined && !sequence.busy && inWorkspace(task) && !pending.has(run.key) && !running(task)
    }
  }

  function state() {
    const live = [...active.values()].reverse()
    const focus = live[0] || result
    return { runs: [...live, ...recent].map(serialize), focus: focus?.id, ...sequence.state() }
  }

  async function execute(task, waitForEnd) {
    const id = key(task)
    if (!workspace.isTrusted || !inWorkspace(task) || pending.has(id) || running(task)) throw new Error('Task nicht verfügbar oder bereits aktiv.')
    pending.set(id, Boolean(waitForEnd))
    try {
      const execution = await tasks.executeTask(task)
      start(execution)
      if (!waitForEnd) return
      // A very short task can finish before executeTask returns.
      if (finished.has(execution)) return finished.get(execution)
      return await waitForEnd(execution)
    } finally {
      pending.delete(id)
      update()
    }
  }

  async function retry(id) {
    const run = recent.find(item => item.id === id)
    if (!run || isRadar(run.task) || sequence.busy || !workspace.isTrusted) return
    await execute(run.task)
  }

  function listen() {
    context.subscriptions.push(
      tasks.onDidStartTask(({ execution }) => start(execution)),
      tasks.onDidEndTaskProcess(({ execution, exitCode }) => end(execution, exitCode)),
      tasks.onDidEndTask(({ execution }) => end(execution, undefined))
    )
    for (const execution of tasks.taskExecutions) start(execution)
  }

  return { listen, choose: sequence.choose, preflight: sequence.preflight, stop: sequence.stop, retry, state, active, recent,
    checks: { getLastCheck: () => lastCheck, onDidChangeCheck: checks.event },
    get result() { return result } }
}

module.exports = { monitor }
