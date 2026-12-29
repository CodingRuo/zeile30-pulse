const vscode = acquireVsCodeApi()
const sidebar = document.body.classList.contains('sidebar')
const paths = {
  expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  sidebar: 'M3 4h18v16H3zM10 4v16',
  mission: 'M2 16.5 7.5 7.5 12 13.5 16.5 6 22 16.5M7 20H17M18 6a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
  circuit: 'M7 5H12L17.5 12 12 19H7M7 5a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 1 1 4.6 0M7 19a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 1 1 4.6 0M22 12a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 1 1 4.6 0',
  terminal: 'M4 5l7 7-7 7M13 19h8',
  run: 'M6 4v16l13-8Z',
  stop: 'M5 5h14v14H5Z',
  pause: 'M8 5v14M16 5v14',
  timeline: 'M4 4v5h5M4 9a9 9 0 1 1 1 8M12 7v5l4 2',
  preflight: 'M4 6l2 2 4-5M4 16l2 2 4-5M13 7h8M13 17h8',
  problems: 'M12 3 2 21h20ZM12 10v4m0 3v.2',
  baseline: 'M4 7v10M8 12h12m-5-5 5 5-5 5',
  choose: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',
  retry: 'M4 4v6h6M4 10a8.5 8.5 0 1 1 2 8',
  tasks: 'M4 5h16M4 12h6M4 19h6m4-10 7 5-7 5Z',
  success: 'M4 12l5 5L20 6',
  failure: 'M6 6l12 12M6 18 18 6',
  stopped: 'M5 19 19 5',
  test: 'M7.5 3H16.5M9 3V9L3.8 18.3Q3 21 6 21H18Q21 21 20.2 18.3L15 9V3M7 14H17',
  build: 'M3 15.5 12 21 21 15.5M3 11 12 16.5 21 11M12 2 21 7 12 12 3 7Z',
  down: 'M6 9l6 6 6-6',
  jump: 'M6 18 18 6M8 6h10v10'
}
function element(tag, cls, text) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text !== undefined) node.textContent = text
  return node
}
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', paths[name])
  svg.append(path)
  return svg
}
function button(label, action, symbol, id) {
  const node = element('button', action)
  node.type = 'button'
  node.title = label
  node.setAttribute('aria-label', label)
  node.dataset.key = action + (id ?? '')
  if (symbol) node.append(icon(symbol))
  node.onclick = () => vscode.postMessage({ action, id })
  return node
}
function heading(name, symbol, count) {
  const title = element('h2')
  title.append(icon(symbol), name)
  if (count !== undefined) title.append(element('span', 'count', String(count).padStart(2, '0')))
  return title
}
const duration = ms => (ms / 1000).toFixed(1).replace('.', ',') + ' s'
const clock = time => new Date(time).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const labels = {
  idle: 'Bereit', waiting: 'Ausstehend', running: 'Läuft', build: 'Läuft', test: 'Läuft',
  failure: 'Fehlgeschlagen', success: 'Erfolgreich', stopped: 'Ohne Ergebnis', unavailable: 'Nicht gestartet'
}

let state
let expanded = vscode.getState()?.expanded
let timer
function tools() {
  const nav = document.querySelector('nav')
  nav.replaceChildren(element('span', 'live', 'Live'))
  if (state.mission) nav.append(button('Mission Control öffnen', 'mission', 'mission'))
  nav.append(button('Terminal anzeigen', 'terminal', 'terminal'))
  const pause = button(state.paused ? 'Animation fortsetzen' : 'Animation pausieren', 'pause', state.paused ? 'run' : 'pause')
  pause.setAttribute('aria-pressed', String(state.paused))
  nav.append(pause, button(sidebar ? 'Dashboard öffnen' : 'Seitenleiste öffnen', 'switch', sidebar ? 'expand' : 'sidebar'))
}

const beats = {
  idle: 'M0 64H165l8-5 8 5h46l7 6 8-23 10 30 7-13h46q14-14 28 0H640',
  build: 'M0 64H48l12-10 12 10h26l7 13 9-57 12 80 10-36h22l14-11 13 11h29l8 13 10-57 11 80 10-36h35l16-10 12 10h35l8 13 10-57 11 80 10-36h22l14-11 13 11h29l8 13 10-57 11 80 10-36h28l14-11 14 11H640',
  test: 'M0 64H34l12-7 10 7h30l8 9 8-44 12 64 10-29h24q12-23 24 0h62l12-7 10 7h30l8 9 8-44 12 64 10-29h24q12-23 24 0h62l12-7 10 7h30l8 9 8-44 12 64 10-29h24q12-23 24 0H640',
  success: 'M0 64H54q12-17 24 0h42l9 15 13-65 14 94 13-44h28q23-36 46 0h102q12-17 24 0h42l9 15 13-65 14 94 13-44h28q23-36 46 0H640',
  failure: 'M0 64H44l12-6 11 6h45l8 12 12-51 10 62 12-23h24l10-6 10 6h66l12 18 13-76 16 114 14-75 10 35 10-16h28q17-28 34 0h36l9-10 11 10h40l10 12 13-46 12 59 9-25H640'
}

function elapsed(run) {
  const node = element('span', 'duration')
  if (run.duration === undefined) node.dataset.started = run.started
  else node.textContent = duration(run.duration)
  return node
}
function tick() {
  for (const node of document.querySelectorAll('[data-started]')) {
    node.textContent = duration(Math.max(0, Date.now() - Number(node.dataset.started)))
  }
}
function heartbeat() {
  const focus = state.runs.find(run => run.id === state.focus)
  const active = state.runs.filter(run => run.duration === undefined)
  const signal = active.length ? focus.signal : state.signal
  const screen = document.getElementById('monitor')
  screen.dataset.signal = signal
  screen.classList.toggle('paused', state.paused)
  for (const path of screen.querySelectorAll('path')) path.setAttribute('d', beats[signal] || beats.idle)
  const readout = document.getElementById('readout')
  const errors = state.errors.added + state.errors.existing
  const isError = errors && !active.length
  const suite = state.tests
  if (!isError && !active.length && suite && (suite.started || suite.finished >= (focus?.started ?? 0))) {
    readout.replaceChildren(element('div', 'eyebrow', 'Pulse · Testdatei'),
      element('h1', '', suite.label.slice(0, 60)), element('div', 'detail', suite.file))
    return
  }
  const title = isError ? errors + ' Fehler' : active.length ? focus.kind + ' läuft' : labels[signal]
  const detail = element('div', 'detail')
  if (isError) detail.textContent = state.errors.added + ' neu · ' + state.errors.existing + ' bestehend'
  else if (focus) {
    detail.append(element('span', 'name', focus.name), ' · ', elapsed(focus))
    if (active.length > 1) detail.append(' +' + (active.length - 1))
  } else detail.textContent = 'Warte auf den ersten Task'
  readout.replaceChildren(element('div', 'eyebrow', 'Live Heartbeat'), element('h1', '', title), detail)
}

function runDetails(run) {
  const details = element('div', 'details')
  const info = [run.source, run.kind, labels[run.signal]]
  if (run.code !== undefined) info.push('Exit ' + run.code)
  details.append(element('div', '', info.join(' · ')))
  if (run.duration !== undefined && run.previous !== undefined) {
    const diff = run.duration - run.previous
    const comparison = Math.abs(diff) < 50 ? 'gleich lang' : duration(Math.abs(diff)) + (diff > 0 ? ' langsamer' : ' schneller')
    details.append(element('div', '', 'Zuvor ' + duration(run.previous) + ' · ' + comparison))
  }
  const actions = element('div', 'actions')
  if (run.duration !== undefined && state.trusted) {
    const retry = button('Erneut ausführen', 'retry', 'retry', run.id)
    retry.append('Erneut ausführen')
    retry.disabled = !run.retry
    actions.append(retry)
  }
  if (run.error) {
    const jump = button('Zum Fehler aus diesem Zeitraum', 'jump', 'jump', run.error)
    jump.append('Zum Fehler')
    actions.append(jump)
  } else if (run.signal === 'failure') {
    details.append(element('div', '', 'Keine neue offene Diagnose aus diesem Zeitraum.'))
  }
  actions.append(button('Terminal anzeigen', 'terminal', 'terminal', run.id))
  details.append(actions)
  return details
}

function timeline() {
  const box = document.getElementById('timeline')
  const title = heading('Timeline', 'timeline', state.runs.length)
  if (state.trusted) title.append(button('Task auswählen', 'tasks', 'tasks'))
  box.replaceChildren(title)
  if (!state.runs.length) {
    box.append(element('p', '', 'Starte einen Build oder Test als VS-Code-Task. Hier erscheinen Laufzeit, Ergebnis und Wiederholung.'))
    return
  }
  let opened
  for (const run of state.runs) {
    const open = expanded === run.id
    const row = button(run.name + ' · ' + labels[run.signal] + ' · ' + clock(run.started), 'run', null, run.id)
    row.setAttribute('aria-expanded', String(open))
    const marker = element('span', 'marker ' + run.signal)
    marker.append(icon(run.signal))
    const info = element('span', 'name', run.name)
    if (run.kind === 'Test' || run.kind === 'Build') {
      const kind = run.kind === 'Test' ? 'test' : 'build'
      const symbol = icon(kind)
      symbol.classList.add(kind)
      info.prepend(symbol)
      row.title = run.kind + ' · ' + row.title
      row.setAttribute('aria-label', row.title)
    }
    info.append(element('small', '', run.source))
    row.append(marker, element('time', '', clock(run.started)), info, elapsed(run), icon('down'))
    const group = element('div', 'event')
    group.append(row)
    function showDetails() {
      const details = runDetails(run)
      row.setAttribute('aria-expanded', 'true')
      group.append(details)
      opened = { row, details }
    }
    row.onclick = () => {
      const collapse = expanded === run.id
      if (opened) {
        opened.row.setAttribute('aria-expanded', 'false')
        opened.details.remove()
        opened = undefined
      }
      expanded = collapse ? undefined : run.id
      if (!collapse) showDetails()
      vscode.setState({ expanded })
    }
    if (open) showDetails()
    box.append(group)
  }
}

function preflight() {
  const box = document.getElementById('preflight')
  const { busy, steps, stopping, choosing } = state
  const finished = steps.filter(step => step.duration !== undefined)
  const title = heading('Preflight', 'preflight', steps.length ? finished.length + '/' + steps.length : undefined)
  if (state.trusted && steps.length) {
    const choose = button('Prüfungen ändern', 'choose', 'choose')
    choose.disabled = busy || choosing
    title.append(choose)
  }
  box.replaceChildren(title)
  if (!state.trusted) {
    box.append(element('p', '', 'Preflight benötigt einen vertrauenswürdigen Arbeitsbereich.'))
    return
  }
  if (!steps.length) {
    box.append(element('p', '', 'Wähle die Prüfungen, die vor einem Commit nacheinander laufen sollen.'))
  } else {
    const progress = element('progress')
    progress.setAttribute('aria-label', 'Abgeschlossene Prüfungen')
    progress.max = steps.length
    progress.value = finished.length
    box.append(progress)
    for (const step of steps) {
      const row = element('div', 'step ' + step.signal)
    if (step.signal === 'running') row.classList.add(state.runs.find(run => run.duration === undefined && run.name === step.name)?.signal || 'running')
      const name = element('span', 'name', step.name)
      name.title = step.source + ' · ' + step.name
    if (steps.some(other => other !== step && other.name === step.name)) name.append(element('small', '', step.source))
      const result = step.code ? 'Exit ' + step.code : labels[step.signal]
      row.append(element('i'), name, element('span', 'result', result))
      if (step.duration !== undefined) row.append(element('span', 'duration', duration(step.duration)))
      box.append(row)
    }
  }
  const action = busy ? 'stop' : steps.length ? 'start' : 'choose'
  const label = busy ? stopping ? 'Wird gestoppt …' : 'Preflight stoppen' : steps.length ? 'Preflight starten' : 'Prüfungen wählen'
  const start = button(label, action, busy ? 'stop' : steps.length ? 'run' : 'choose')
  start.disabled = stopping || choosing
  start.append(label)
  const footer = element('div', 'actions')
  footer.append(start)
  if (!busy && steps.length) {
    const ok = finished.filter(step => step.signal === 'success').length
    const complete = ok === steps.length
    const interrupted = steps.some(step => ['unavailable', 'stopped'].includes(step.signal))
    const result = complete ? 'Alle bestanden' : interrupted ? 'Unvollständig' : finished.length ? ok + ' von ' + steps.length + ' bestanden' : ''
    if (result) footer.append(element('strong', complete ? 'success' : 'failure', result))
  }
  box.append(footer)
}

function diagnostics() {
  const { added, existing, fixed, items, since } = state.errors
  const box = document.getElementById('errors')
  const title = heading('Fehler', 'problems', added + existing)
  if (items.length) title.append(button('Zum ersten Fehler', 'first', 'jump'))
  title.append(button('Probleme anzeigen', 'problems', 'problems'))
  const counts = element('div', 'counts')
  for (const [label, count, cls] of [['Neu', added, 'failure'], ['Bestehend', existing, ''], ['Behoben', fixed, 'success']]) {
    const column = element('div', count ? cls : '')
    column.append(element('strong', '', count), label)
    counts.append(column)
  }
  const base = element('div', 'base')
  const reset = button('Aktuelle Fehler als Vergleichsstand übernehmen', 'baseline', 'baseline')
  reset.append('Stand setzen')
  base.append('Seit ' + clock(since), reset)
  box.replaceChildren(title, counts, base)
  for (const issue of items) {
    const row = element('div', 'issue')
    const location = issue.file + ':' + issue.line
    const label = [issue.source, issue.code, issue.message].filter(value => value !== undefined).join(' · ')
    const jump = button(location, 'jump', null, issue.id)
    const info = element('span', 'name', location)
    info.append(element('small', '', label))
    jump.title = location + '\n' + label
    jump.setAttribute('aria-label', (issue.added ? 'Neu · ' : 'Bestehend · ') + location + ' · ' + label)
    jump.append(element('i', issue.added ? 'failure' : ''), info)
    if (issue.added) jump.append(element('span', 'new', 'Neu'))
    row.append(jump)
    if (issue.canOpen && state.circuit) row.append(button('In Circuit öffnen · ' + location, 'circuit', 'circuit', issue.id))
    box.append(row)
  }
  if (added + existing > items.length) box.append(element('p', '', 'Die ersten 100 Meldungen. Alle weiteren findest du unter „Probleme“.'))
}

function render() {
  showFileTests(state.tests, message => vscode.postMessage({ ...message, type: 'fileTests' }))
  const key = document.activeElement?.dataset.key
  tools()
  heartbeat()
  timeline()
  preflight()
  diagnostics()
  tick()
  clearInterval(timer)
  if (!document.hidden && state.runs.some(run => run.duration === undefined)) timer = setInterval(tick, 200)
  if (key) document.querySelector('[data-key="' + key + '"]')?.focus({ preventScroll: true })
}
window.addEventListener('message', event => {
  state = event.data
  render()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearInterval(timer)
  else vscode.postMessage({ action: 'ready' })
})
vscode.postMessage({ action: 'ready' })
