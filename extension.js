const { commands, DiagnosticSeverity, extensions, languages, StatusBarAlignment,
  TaskGroup, tasks, ThemeColor, window } = require('vscode')

function category(task) {
  const name = task.definition.script || task.name
  if (task.group?.id === TaskGroup.Test.id || /\b(tests?|vitest|jest|pytest|playwright)\b/i.test(name)) return 'Test'
  if (task.group?.id === TaskGroup.Build.id || /\b(build|compile|tsc|typecheck|check|lint|verify)\b/i.test(name)) return 'Build'
}

const signals = {
  idle: ['pulse', 'tab.activeForeground'],
  build: ['tools', 'editorWarning.foreground'],
  test: ['beaker', 'editorInfo.foreground'],
  success: ['pass', 'testing.iconPassed'],
  failure: ['error', 'errorForeground'],
  stopped: ['circle-slash', 'descriptionForeground']
}

exports.activate = async context => {
  const status = window.createStatusBarItem('zeile30.pulse', StatusBarAlignment.Left, 995)
  const running = new Map()
  const errors = new Map()
  const recent = []
  let theme
  let failed
  let signal = 'idle'
  status.name = 'Zeile 30 · Pulse'
  status.command = 'zeile30.pulse.show'
  context.subscriptions.push(status)

  function update() {
    const active = [...running.values()].at(-1)
    const result = failed || recent[0]
    const count = [...errors.values()].reduce((total, item) => total + item.count, 0)
    let label = 'Pulse'
    signal = 'idle'
    if (count) {
      signal = 'failure'
      label = count + ' Fehler'
    } else if (active) {
      signal = active.kind === 'Test' ? 'test' : 'build'
      label = active.kind + ' läuft' + (running.size > 1 ? ' · ' + running.size : '')
    } else if (result) {
      signal = result.signal
      label = result.kind + ' ' + result.summary
    }
    const [icon, color] = signals[signal]
    status.text = '$(' + icon + ') ' + label
    status.color = new ThemeColor(color)
    status.tooltip = ['Zeile 30 · Pulse', ...[...running.values()].map(item => item.name + ' läuft'),
      ...recent.slice(0, 3).map(item => item.name + ' · ' + item.summary),
      'Klicken für Details und Aktionen'].join('\n')
    status.accessibilityInformation = { label: 'Pulse · ' + label }
    theme?.setPulse(signal)
    status.show()
  }

  function diagnostics(uri, items) {
    const key = uri.toString()
    const issues = items.filter(d => d.severity === DiagnosticSeverity.Error)
    if (issues.length) errors.set(key, { uri, count: issues.length, range: issues[0].range })
    else errors.delete(key)
  }

  function start(execution) {
    const kind = category(execution.task)
    if (!kind || running.has(execution)) return
    if (!running.size) failed = undefined
    running.set(execution, { kind, name: execution.task.name, started: Date.now() })
    update()
  }

  function end(execution, code) {
    const item = running.get(execution)
    if (!item) return
    running.delete(execution)
    if (code === undefined) {
      item.signal = 'stopped'
      item.summary = 'ohne Ergebnis'
    } else if (code === 0) {
      item.signal = 'success'
      item.summary = 'erfolgreich'
    } else {
      item.signal = 'failure'
      item.summary = 'fehlgeschlagen'
      failed = item
    }
    item.code = code
    item.seconds = ((Date.now() - item.started) / 1000).toFixed(1)
    recent.unshift(item)
    if (recent.length > 8) recent.pop()
    update()
  }

  async function show() {
    const choices = []
    const first = errors.get(window.activeTextEditor?.document.uri.toString()) || errors.values().next().value
    if (first) choices.push({ label: '$(error) Zum ersten Fehler', action: 'jump' })
    choices.push(
      { label: '$(issues) Probleme anzeigen', action: 'workbench.actions.view.problems' },
      { label: '$(play) Task auswählen', action: 'workbench.action.tasks.runTask' }
    )
    if (extensions.getExtension('zeile30.zeile30-mission-control')) {
      choices.push({ label: '$(dashboard) Mission Control öffnen', action: 'zeile30.mission.open' })
    }
    for (const item of [...running.values(), ...recent]) {
      const description = item.summary ? item.summary + ' · ' + item.seconds + ' s' : 'läuft'
      choices.push({ label: item.name, description, detail: item.code === undefined ? undefined : 'Exit ' + item.code,
        action: 'workbench.action.terminal.focus' })
    }
    const choice = await window.showQuickPick(choices, { title: 'Zeile 30 · Pulse', placeHolder: 'Aktionen und letzte Läufe' })
    if (!choice) return
    if (choice.action === 'jump') return window.showTextDocument(first.uri, { selection: first.range })
    return commands.executeCommand(choice.action)
  }

  for (const [uri, items] of languages.getDiagnostics()) diagnostics(uri, items)
  for (const execution of tasks.taskExecutions) start(execution)
  context.subscriptions.push(
    commands.registerCommand(status.command, show),
    tasks.onDidStartTask(({ execution }) => start(execution)),
    tasks.onDidEndTaskProcess(({ execution, exitCode }) => end(execution, exitCode)),
    tasks.onDidEndTask(({ execution }) => end(execution, undefined)),
    languages.onDidChangeDiagnostics(({ uris }) => {
      for (const uri of uris) diagnostics(uri, languages.getDiagnostics(uri))
      update()
    }),
    { dispose() { theme?.setPulse('idle') } }
  )
  update()
  const installed = extensions.getExtension('zeile30.zeile30-theme')
  if (installed) {
    try {
      const api = await installed.activate()
      if (typeof api?.setPulse === 'function') {
        theme = api
        theme.setPulse(signal)
      }
    } catch (error) {
      console.warn('Zeile 30 · Theme konnte nicht aktiviert werden', error)
    }
  }
}
