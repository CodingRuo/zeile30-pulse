const { EventEmitter, RelativePattern, Range, window, workspace } = require('vscode')
const { runTests } = require('./vitest')
const { compareHead } = require('./compare')
const { present, mergeResults } = require('./test-results')

const isTest = uri => /\.(test|spec)\.[cm]?[jt]sx?$/.test(uri.path)
const localFolder = uri => uri?.scheme === 'file' && workspace.getWorkspaceFolder(uri)
const same = (a, b) => a.toString() === b.toString()

function fileTests(context, update) {
  const events = new EventEmitter()
  let session, watcher, version = 0, closed = false
  let view
  function publish() {
    if (closed) return
    view = session ? { ...present(session), version: ++version } : undefined
    events.fire(view)
    update()
  }

  function invalidate(uri, change) {
    if (!session || localFolder(uri) !== session.folder) return
    if (change && same(session.source, uri)) session.line = change.range.start.line
    const changedTest = same(session.file, uri) && !session.testEdited
    if (changedTest) session.testEdited = true
    if (session.invalidated) {
      if (changedTest) publish()
      return
    }
    session.invalidated = true
    session.comparison = undefined
    if (session.job?.compare) session.job.controller.abort()
    session.revision++
    session.notice = undefined
    publish()
  }

  function select(source, file, name, line, folder) {
    if (session && same(session.source, source) && same(session.file, file)) {
      session.line = line
      session.name = name
      return
    }
    watcher?.dispose()
    session = { source, file, name, line, folder, revision: 1, results: [] }
    watcher = workspace.createFileSystemWatcher(new RelativePattern(folder, '**/*.{ts,tsx,js,jsx,vue,mjs,cjs,mts,cts,svelte,astro,json}'))
    const diskChange = uri => {
      if (!/\/(node_modules|\.git|\.cache|\.vite|dist|coverage)\//.test(uri.path)) invalidate(uri)
    }
    watcher.onDidChange(diskChange)
    watcher.onDidCreate(diskChange)
    watcher.onDidDelete(diskChange)
  }

  async function start(source, file, name, line, only) {
    const folder = localFolder(source)
    if (closed || session?.job || !workspace.isTrusted || !folder || localFolder(file) !== folder || !isTest(file)) return
    const dirty = workspace.textDocuments.some(doc => doc.isDirty && (same(doc.uri, source) || same(doc.uri, file)))
    if (dirty) return window.showWarningMessage('Pulse · Speichere Quelle und Testdatei vor dem Start.')
    select(source, file, name, line, folder)
    const current = session
    const job = { controller: new AbortController(), revision: current.revision }
    const { signal } = job.controller
    current.job = job
    current.invalidated = false
    current.testEdited = false
    current.notice = undefined
    current.comparison = undefined
    const started = Date.now()
    publish()
    try {
      const tests = await runTests(folder.uri.fsPath, file.fsPath, only, signal)
      if (!signal.aborted) {
        current.results = mergeResults(current.results, tests, job.revision, only)
        current.duration = Date.now() - started
      }
    } catch (error) {
      if (!signal.aborted) {
        current.notice = error.code === 'ENOENT' ? 'Node.js oder Datei nicht gefunden.' :
          error instanceof SyntaxError ? 'Ungültiger Testbericht.' : error.message
      }
    } finally {
      current.finished = Date.now()
      if (signal.aborted) current.notice = 'Abgebrochen'
      current.job = undefined
      if (current === session) publish()
    }
  }

  async function compare(current, row, index) {
    const { folder, file, revision } = current
    const job = { controller: new AbortController(), revision, compare: true }
    const { signal } = job.controller
    current.job = job
    current.comparison = undefined
    publish()
    let label
    try {
      label = await compareHead(folder.uri.fsPath, file.fsPath, row, signal)
    } catch (error) {
      if (!signal.aborted) {
        const reason = error.code ? 'Lokale Dateien oder Runner nicht verfügbar.' : error.message
        label = 'Kein Vergleich · ' + reason
      }
    } finally {
      current.job = undefined
      if (current === session && !signal.aborted && revision === current.revision) {
        current.comparison = { index, label }
      }
      if (current === session) publish()
    }
  }

  async function act({ action, version: expected, index }) {
    if (!session || expected !== version || !workspace.isTrusted) return
    const { source, file, name, line, job, results } = session
    const row = Number.isSafeInteger(index) && results[index]
    if (action === 'cancelTests' && job) {
      job.controller.abort()
      publish()
    }
    if (action === 'runFile') return start(source, file, name, line)
    if (action === 'compareHead' && !job && row && view.tests.some(t => t.index === index && t.compare)) {
      return compare(session, row, index)
    }
    if (action === 'retryTest' && row?.state === 'failed' && view.tests.some(t => t.index === index && t.retry)) {
      return start(source, file, name, line, row.name)
    }
    if (action === 'openTest' || action === 'openSource') {
      const target = action === 'openTest' ? file : source
      const position = action === 'openSource' ? line : !session.testEdited && row?.line ? row.line - 1 : 0
      const doc = await workspace.openTextDocument(target)
      if (expected !== version) return
      const selection = doc.validateRange(new Range(position, 0, position, 0))
      return window.showTextDocument(doc, { selection, preview: false })
    }
  }

  function clear() {
    session?.job?.controller.abort()
    watcher?.dispose()
    session = undefined
    publish()
  }

  context.subscriptions.push(events,
    workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
      if (session && contentChanges.length) invalidate(document.uri, contentChanges[0])
    }),
    workspace.onDidChangeWorkspaceFolders(() => {
      if (session && localFolder(session.source) !== session.folder) clear()
    }),
    { dispose() { closed = true; clear() } }
  )
  return {
    start, act, onDidChange: events.event,
    isSource: uri => session && same(session.source, uri),
    get current() { return view }
  }
}

module.exports = { fileTests }
