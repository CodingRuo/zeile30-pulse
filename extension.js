const { randomBytes } = require('node:crypto')
const { commands, extensions, languages, StatusBarAlignment, ThemeColor,
  Uri, ViewColumn, window, workspace } = require('vscode')
const { errorTracker } = require('./diagnostics')
const { monitor } = require('./runs')

const viewId = 'zeile30.pulse.monitor'
const installed = name => extensions.getExtension('zeile30.zeile30-' + name)
const signals = {
  idle: ['pulse', 'tab.activeForeground', 'Bereit'],
  build: ['tools', 'editorWarning.foreground', 'läuft'],
  test: ['beaker', 'editorInfo.foreground', 'läuft'],
  success: ['pass', 'testing.iconPassed', 'erfolgreich'],
  failure: ['error', 'errorForeground', 'fehlgeschlagen'],
  stopped: ['circle-slash', 'descriptionForeground', 'ohne Ergebnis']
}

function page(webview, media, sidebar) {
  const nonce = randomBytes(18).toString('base64')
  const url = file => webview.asWebviewUri(Uri.joinPath(media, file))
  return `<!doctype html>
<html lang="de">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource}; style-src ${webview.cspSource}; script-src 'nonce-${nonce}'">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="stylesheet" href="${url('pulse.css')}">
</head>
<body class="${sidebar ? 'sidebar' : 'panel'}">
  <header>
    <div class="brand"><img src="${url('wordmark.svg')}" alt="Zeile 30"><span>Pulse</span></div>
    <nav aria-label="Werkzeuge"></nav>
  </header>
  <main>
    <div id="monitor">
      <div id="readout" role="status">Signale werden geladen …</div>
      <svg id="ecg" viewBox="0 0 640 128" preserveAspectRatio="none" aria-hidden="true">
        <path class="trace" pathLength="100"/>
        <path class="tail" pathLength="100"/>
        <path class="head" pathLength="100"/>
      </svg>
    </div>
    <div class="grid">
      <section id="timeline" aria-label="Timeline"></section>
      <div class="stack">
        <section id="preflight" aria-label="Preflight"></section>
        <section id="errors" aria-label="Fehlervergleich"></section>
      </div>
    </div>
  </main>
  <script nonce="${nonce}" src="${url('pulse.js')}"></script>
</body>
</html>`
}

exports.activate = async context => {
  const media = Uri.joinPath(context.extensionUri, 'media')
  const views = new Set()
  const status = window.createStatusBarItem('zeile30.pulse', StatusBarAlignment.Left, 995)
  const errors = errorTracker()
  const runs = monitor(context, errors, update)
  let panel, theme, timer
  let paused = false
  let signal = 'idle'
  status.name = 'Zeile 30 · Pulse'
  status.command = 'zeile30.pulse.show'

  function publish() {
    const visible = [...views].filter(view => view.visible)
    if (!visible.length) return
    const state = {
      ...runs.state(), signal, paused, trusted: workspace.isTrusted,
      errors: errors.summary(), circuit: Boolean(installed('circuit')),
      mission: Boolean(installed('mission-control'))
    }
    for (const view of visible) view.webview.postMessage(state)
  }

  function update() {
    const active = [...runs.active.values()]
    const focus = active.at(-1) || runs.result
    const count = errors.count()
    signal = focus?.signal || 'idle'
    let label = focus ? focus.kind + ' ' + signals[signal][2] : 'Pulse'
    if (active.length > 1) label += ' · ' + active.length
    if (count) {
      signal = 'failure'
      label = count + ' Fehler' + (active.length ? ' · ' + label : '')
    }
    const [icon, color] = signals[signal]
    status.text = '$(' + icon + ') ' + label
    status.color = new ThemeColor(color)
    status.tooltip = ['Zeile 30 · Pulse', ...active.map(item => item.task.name + ' läuft'),
      ...runs.recent.slice(0, 3).map(item => item.task.name + ' · ' + signals[item.signal][2]),
      'Klicken für Timeline, Fehler und Preflight'].join('\n')
    status.accessibilityInformation = { label: 'Pulse · ' + label }
    theme?.setPulse(signal)
    status.show()
    clearTimeout(timer)
    timer = setTimeout(publish, 60)
  }

  function openPanel() {
    if (panel) return panel.reveal()
    panel = window.createWebviewPanel('zeile30.pulse.panel', 'Zeile 30 · Pulse', ViewColumn.Active)
    panel.iconPath = { light: Uri.joinPath(media, 'pulse-light.svg'), dark: Uri.joinPath(media, 'pulse.svg') }
    bind(panel, false)
  }

  async function jump(id, circuit) {
    const issue = errors.find(id)
    if (!issue) return window.showInformationMessage('Diese Meldung liegt nicht mehr vor.')
    if (!['file', 'vscode-remote', 'untitled'].includes(issue.uri.scheme)) {
      return commands.executeCommand('workbench.actions.view.problems')
    }
    await window.showTextDocument(issue.uri, { selection: issue.range, preview: false })
    if (circuit && installed('circuit')) await commands.executeCommand('zeile30.circuit.sidebar')
  }

  async function handle(message, sidebar) {
    switch (message?.action) {
      case 'ready': return publish()
      case 'switch': return sidebar ? openPanel() : commands.executeCommand(viewId + '.focus')
      case 'pause':
        paused = !paused
        return publish()
      case 'baseline':
        errors.baseline()
        return publish()
      case 'first': {
        const first = errors.first(window.activeTextEditor?.document.uri)
        if (first) return jump(first.id, false)
        return
      }
      case 'jump':
      case 'circuit':
        if (Number.isInteger(message.id)) return jump(message.id, message.action === 'circuit')
        return
      case 'problems': return commands.executeCommand('workbench.actions.view.problems')
      case 'mission':
        if (installed('mission-control')) return commands.executeCommand('zeile30.mission.open')
        return
      case 'terminal': return commands.executeCommand('workbench.action.terminal.focus')
      case 'stop': return runs.stop()
    }
    if (!workspace.isTrusted) return
    switch (message?.action) {
      case 'tasks': return commands.executeCommand('workbench.action.tasks.runTask')
      case 'choose': return runs.choose()
      case 'start': return runs.preflight()
      case 'retry':
        if (Number.isInteger(message.id)) return runs.retry(message.id)
    }
  }

  function report(error) {
    console.error('Zeile 30 · Pulse', error.name, error.code)
    window.showErrorMessage('Pulse konnte die Aktion nicht ausführen. Prüfe die Aufgabe oder Datei und das Terminal.')
  }

  function bind(view, sidebar) {
    if (!errors.since) errors.baseline()
    views.add(view)
    view.webview.options = { enableScripts: true, localResourceRoots: [media] }
    const listener = view.webview.onDidReceiveMessage(message => handle(message, sidebar).catch(report))
    const changed = sidebar ? view.onDidChangeVisibility(publish) : view.onDidChangeViewState(publish)
    view.onDidDispose(() => {
      changed.dispose()
      listener.dispose()
      views.delete(view)
      if (!sidebar) panel = undefined
    })
    view.webview.html = page(view.webview, media, sidebar)
  }

  const show = () => commands.executeCommand(viewId + '.focus')
  context.subscriptions.push(
    status,
    commands.registerCommand(status.command, show),
    commands.registerCommand('zeile30.pulse.panel', openPanel),
    commands.registerCommand('zeile30.pulse.preflight', async () => {
      await show()
      if (!workspace.isTrusted) return window.showInformationMessage('Preflight benötigt einen vertrauenswürdigen Arbeitsbereich.')
      return runs.choose().catch(report)
    }),
    window.registerWebviewViewProvider(viewId, { resolveWebviewView(view) { bind(view, true) } }),
    workspace.onDidGrantWorkspaceTrust(publish),
    languages.onDidChangeDiagnostics(({ uris }) => {
      for (const uri of uris) errors.update(uri, languages.getDiagnostics(uri))
      update()
    }),
    { dispose() { clearTimeout(timer); panel?.dispose(); theme?.setPulse('idle') } }
  )
  runs.listen()
  update()
  const extension = installed('theme')
  if (extension) {
    try {
      const api = await extension.activate()
      if (typeof api?.setPulse === 'function') {
        theme = api
        theme.setPulse(signal)
      }
    } catch (error) {
      console.warn('Zeile 30 · Theme konnte nicht aktiviert werden', error.name)
    }
  }
  return runs.checks
}
