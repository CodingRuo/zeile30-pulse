const { commands, extensions, EventEmitter, TaskGroup, tasks, window, workspace } = require('vscode')

const radar = { name: 'Language Radar · DE/EN', source: 'Zeile 30', definition: { type: 'zeile30-radar' } }

const ai = { name: 'AI Assist · Sprachprüfung', source: 'Zeile 30', definition: { type: 'zeile30-ai' } }
const isRadar = task => task === radar || task === ai

function category(task) {
  if (isRadar(task)) return 'Prüfung'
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
      retry: !isRadar(task) && duration !== undefined && !busy && inWorkspace(task) && !pending.has(run.key) && !running(task)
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
      const plugin = extensions.getExtension('zeile30.zeile30-language-radar')
      const [major, minor] = (plugin?.packageJSON.version || '').split('.').map(Number)
      if (major >= 2) available.push(radar)
      if (major > 2 || major === 2 && minor >= 1) available.push(ai)
      if (!available.length) {
        return window.showInformationMessage('Keine passenden VS-Code-Tasks gefunden. Lege eine Build- oder Testaufgabe an oder aktiviere die Skripterkennung.')
      }
      const rank = task => {
        if (task === radar) return -2
        if (task === ai) return -1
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
      if (picked && workspace.isTrusted) {
        picked.sort((a,b) => Math.min(0,rank(a.task)) - Math.min(0,rank(b.task)))
        steps = picked.map(({ task }) => ({ task, signal: 'waiting' }))
      }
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

  async function checkRadar(step) {
    const execution = { task: step.task }
    step.signal = 'running'
    start(execution)
    let code
    try {
      if (step.task === ai) {
        const result = await commands.executeCommand('zeile30.radar.aiPreflight')
        if (!stopping && Number.isInteger(result?.checked) && result.checked > 0) code = 0
        return
      }
      const result = await commands.executeCommand('zeile30.radar.preflight')
      if (!Number.isInteger(result?.projects) || result.projects < 1 || !Number.isInteger(result.errors) || result.errors < 0) {
        throw new Error('Language Radar · Kein prüfbares DE/EN-Projekt.')
      }
      if (!stopping) code = result.errors ? 1 : 0
      if (code === 1) {
        window.showWarningMessage('Preflight angehalten · ' + result.errors + ' Übersetzungsfehler.', 'Radar öffnen')
          .then(choice => choice && commands.executeCommand('zeile30.radar.panel'))
      }
    } catch (error) {
      code = 1
      throw error
    } finally {
      end(execution, code)
      const run = finished.get(execution)
      step.duration = run.duration
      step.code = code
      step.signal = run.signal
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
        if (isRadar(step.task)) {
          await checkRadar(step)
          if (step.signal !== 'success') break
          continue
        }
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
    if (steps.some(step => step.task === ai && step.signal === 'running')) {
      commands.executeCommand('zeile30.radar.stopPreflight').then(undefined, () => window.showWarningMessage('AI Assist bitte in Radar abbrechen.'))
    }
    current?.terminate()
    update()
  }

  async function retry(id) {
    const run = recent.find(item => item.id === id)
    if (!run || isRadar(run.task) || busy || !workspace.isTrusted) return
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
