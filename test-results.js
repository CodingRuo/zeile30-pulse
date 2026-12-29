// A targeted run skips its siblings. Keep their original revision, even when they passed.
function mergeResults(previous, tests, revision, only) {
  const prior = new Map(previous.map(test => [test.name, test]))
  return tests.map(test => {
    if (only && test.name !== only && prior.has(test.name)) return prior.get(test.name)
    return { ...test, revision }
  })
}

function summary(session) {
  const { revision, job, notice, results } = session
  if (job?.compare && !job.controller.signal.aborted) return { label: 'Vergleiche mit HEAD …', tone: 'running' }
  if (job) return { label: job.controller.signal.aborted ? 'Wird abgebrochen …' : 'Prüfung läuft', tone: 'running' }
  if (notice) return { label: notice, tone: 'pending' }
  const current = results.filter(t => t.revision === revision)
  const failed = current.filter(t => t.state === 'failed').length
  if (failed) return { label: failed + (failed === 1 ? ' Test' : ' Tests') + ' fehlgeschlagen', tone: 'failed' }
  const passed = current.filter(t => t.state === 'passed').length
  if (!current.length) return { label: 'Änderung ungeprüft', tone: 'pending' }
  if (passed !== results.length) return { label: passed + ' von ' + results.length + ' bestanden', tone: 'pending' }
  return { label: passed + (passed === 1 ? ' Test' : ' Tests') + ' bestanden', tone: 'passed' }
}

function present(session) {
  const { source, file, name, revision, job, results } = session
  const seen = new Set()
  const duplicates = new Set()
  for (const test of results) {
    if (seen.has(test.name)) duplicates.add(test.name)
    seen.add(test.name)
  }
  // Prefer actionable failures. Only send the visible rows across the webview boundary.
  const tests = results.map((test, index) => {
    const retry = test.state === 'failed' && !session.testEdited && !duplicates.has(test.name)
    const stale = test.revision !== revision
    const compare = retry && !stale && !job && !session.notice
    const comparison = session.comparison?.index === index ? session.comparison.label : undefined
    return { ...test, index, stale, retry, compare, comparison }
  })
  const rows = [...tests.filter(t => t.state === 'failed'), ...tests.filter(t => t.state !== 'failed')]
  return {
    ...summary(session), source: source.path.split('/').pop(), name,
    file: file.path.split('/').pop(), revision, started: job?.revision,
    tests: rows.slice(0, 40), count: rows.length, duration: session.duration, finished: session.finished
  }
}

module.exports = { present, mergeResults }
