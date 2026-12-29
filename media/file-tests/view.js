// The same result card runs in Pulse and Circuit. Test names and errors are plain text.
function showFileTests(view, post) {
  const box = document.getElementById('file-tests')
  box.hidden = !view
  if (!view) {
    box.replaceChildren()
    delete box.dataset.version
    return
  }
  if (box.dataset.version === String(view.version)) return
  box.dataset.version = view.version
  const active = document.activeElement?.dataset.testKey
  function text(tag, value, cls) {
    const node = document.createElement(tag)
    node.textContent = value
    if (cls) node.className = cls
    return node
  }
  function button(action, label, index) {
    const node = text('button', label, action)
    node.dataset.testKey = action + (index ?? '')
    node.onclick = () => post({ action, index, version: view.version })
    return node
  }
  const header = text('div', '', 'suite-head')
  header.append(text('span', '⌁ Pulse'), text('code', view.file))
  const status = text('div', view.label, 'suite-status ' + view.tone)
  status.setAttribute('role', 'status')
  const description = view.started ? 'Prüfe Stand ' + view.started + ' · Editor ' + view.revision :
    'Stand ' + view.revision + (view.duration == null ? '' : ' · ' + view.duration + ' ms')
  const actions = text('div', '', 'suite-actions')
  const run = button('runFile', '▶ Datei prüfen')
  run.title = 'Alle Tests in ' + view.file + ' ausführen'
  const source = button('openSource', 'Zur Änderung')
  source.title = view.source + ' · ' + view.name
  actions.append(view.started ? button('cancelTests', 'Abbrechen') : run, source)
  const detail = text('div', view.name + ' · ' + description, 'suite-meta')
  box.replaceChildren(header, status, detail, actions)
  const compared = view.tests.find(test => test.comparison)
  if (compared) {
    const note = text('div', compared.comparison, 'head-result')
    note.title = compared.name
    note.setAttribute('role', 'status')
    if (view.tests.some(test => test !== compared && test.compare)) {
      note.prepend(text('strong', compared.name))
    }
    box.append(note)
  }
  const list = text('div', '', 'suite-list')
  for (const test of view.tests) {
    const row = text('div', '', 'case-row ' + (test.stale ? 'stale' : test.state))
    const icon = { passed: '✓', failed: '×', skipped: '○' }[test.state]
    const open = button('openTest', '', test.index)
    open.title = 'Zum Test · ' + test.name
    open.append(text('b', icon), text('span', test.name), text('code', (test.stale ? 'alt · ' : '') + 'v' + test.revision))
    row.append(open)
    if (test.state === 'failed') {
      if (!test.stale) {
        if (test.expected !== undefined && test.actual !== undefined) {
          const values = text('div', '', 'comparison')
          for (const [label, value] of [['Erwartet', test.expected], ['Erhalten', test.actual]]) {
            const cell = text('div', label)
            cell.append(text('pre', value))
            values.append(cell)
          }
          row.append(values)
        } else row.append(text('pre', test.message || 'Test fehlgeschlagen'))
      }
      if (!view.started && test.retry) {
        const tools = text('div', '', 'suite-actions')
        const retry = button('retryTest', 'Wiederholen', test.index)
        retry.title = 'Nur diesen Fehler prüfen'
        tools.append(retry)
        if (test.compare) {
          const compare = button('compareHead', 'Mit HEAD prüfen', test.index)
          compare.title = 'Test aus dem letzten Commit in einer temporären Kopie mit lokal installierten Paketen ausführen'
          tools.append(compare)
        }
        row.append(tools)
      }
    }
    list.append(row)
  }
  if (view.count > view.tests.length) list.append(text('div', 'Zeige 40 von ' + view.count + ' Tests.'))
  box.append(list)
  if (active) [...box.querySelectorAll('button')].find(btn => btn.dataset.testKey === active)?.focus({ preventScroll: true })
}
