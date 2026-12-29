const { commands, extensions, TaskGroup, tasks, window, workspace } = require('vscode')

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

function describe(task) {
  return [task.scope?.name, task.source].filter(Boolean).join(' · ')
}

function running(task) {
  return tasks.taskExecutions.some(item => key(item.task) === key(task))
}

function createPreflight(update, { execute, start, end }) {
  let steps = []
  let busy = false
  let choosing = false
  let stopping = false
  let current
  let resolveStep
  let failure

  function waitForEnd(execution) {
    current = execution
    const result = new Promise(resolve => { resolveStep = resolve })
    if (stopping) execution.terminate()
    return result
  }

  function complete(execution, run) {
    // Only steps in this sequence share a failure. Independent retries stand alone.
    if (run.signal === 'failure') failure = run
    if (execution === current) {
      current = undefined
      resolveStep(run)
      resolveStep = undefined
    }
    return failure || run
  }

  function state() {
    return {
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
      const run = end(execution, code)
      step.duration = run.duration
      step.code = code
      step.signal = run.signal
    }
  }

  async function preflight() {
    if (!workspace.isTrusted || busy || choosing || !steps.length) return
    busy = true
    stopping = false
    failure = undefined
    steps = steps.map(({ task }) => ({ task, signal: 'waiting' }))
    update()
    try {
      for (const step of steps) {
        if (stopping) break
        if (isRadar(step.task)) {
          await checkRadar(step)
          if (step.signal !== 'success') break
          continue
        }
        // A previous step (including AI Assist) may have taken minutes.
        const available = await tasks.fetchTasks()
        if (stopping || !workspace.isTrusted) break
        const matches = available.filter(task => !task.isBackground && key(task) === key(step.task))
        if (matches.length !== 1 || running(matches[0])) {
          step.signal = 'unavailable'
          window.showWarningMessage('Prüfung fehlt, ist nicht eindeutig oder läuft bereits. Wähle die Prüfungen neu oder warte auf den laufenden Task.')
          break
        }
        step.signal = 'running'
        update()
        let run
        try {
          run = await execute(matches[0], waitForEnd)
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
      failure = undefined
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

  return { choose, preflight, stop, complete, state, get busy() { return busy } }
}

module.exports = { createPreflight, category, key, describe, isRadar, running }
