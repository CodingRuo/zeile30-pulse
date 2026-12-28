const { DiagnosticSeverity, languages, workspace } = require('vscode')

// Identify repeated messages by occurrence. Prefer an unchanged location, but
// keep a diagnostic when edits above it shift the line number.
function match(items, previous) {
  const groups = new Map()
  for (const issue of previous) {
    if (!groups.has(issue.key)) groups.set(issue.key, new Map())
    const positions = groups.get(issue.key)
    if (!positions.has(issue.position)) positions.set(issue.position, [])
    positions.get(issue.position).push(issue.id)
  }
  for (const item of items) item.id = groups.get(item.key)?.get(item.position)?.pop()
  const moved = new Map()
  for (const [key, positions] of groups) moved.set(key, [...positions.values()].flat())
  for (const item of items) item.id ??= moved.get(item.key)?.pop()
}

function errorTracker() {
  const current = new Map()
  const original = new Map()
  let sequence = 0
  let since

  function update(uri, list) {
    const file = uri.toString()
    const issues = []
    for (const d of list) {
      if (d.severity !== DiagnosticSeverity.Error) continue
      const { line, character } = d.range.start
      const code = d.code?.value ?? d.code
      issues.push({
        uri, range: d.range, message: d.message, source: d.source, code,
        position: line + ':' + character,
        key: JSON.stringify([d.source, code, d.message])
      })
    }
    if (!issues.length) return current.delete(file)
    const previous = current.get(file) || []
    const liveIds = new Set(previous.map(issue => issue.id))
    const restored = (original.get(file) || []).filter(issue => !liveIds.has(issue.id))
    match(issues, [...restored, ...previous])
    for (const issue of issues) issue.id ??= ++sequence
    current.set(file, issues)
  }

  function baseline() {
    original.clear()
    for (const [key, issues] of current) original.set(key, issues)
    since = Date.now()
  }

  function summary() {
    const ids = new Set()
    for (const issues of original.values()) for (const issue of issues) ids.add(issue.id)
    const added = []
    const existing = []
    for (const issues of current.values()) {
      for (const issue of issues) {
        if (ids.delete(issue.id)) existing.push(issue)
        else added.push(issue)
      }
    }
    const items = [...added, ...existing].slice(0, 100).map((issue, index) => {
      const { id, uri, range, message, source, code } = issue
      return {
        id, file: workspace.asRelativePath(uri, true), line: range.start.line + 1,
        added: index < added.length, message: message.slice(0, 600), source, code,
        canOpen: ['file', 'vscode-remote', 'untitled'].includes(uri.scheme)
      }
    })
    return { since, added: added.length, existing: existing.length, fixed: ids.size, items }
  }

  function find(id) {
    for (const issues of current.values()) {
      const issue = issues.find(item => item.id === id)
      if (issue) return issue
    }
  }

  function first(uri) {
    return current.get(uri?.toString())?.[0] || current.values().next().value?.[0]
  }

  function count() {
    let count = 0
    for (const issues of current.values()) count += issues.length
    return count
  }

  // Runs reference an interval of new IDs, never a copy of every diagnostic.
  function firstDuring(start, end, folder) {
    if (start === end) return
    for (const issues of current.values()) {
      const first = issues.find(issue => issue.id > start && issue.id <= end)
      if (!first) continue
      if (!folder || workspace.getWorkspaceFolder(first.uri)?.uri.toString() === folder) return first.id
    }
  }

  for (const [uri, list] of languages.getDiagnostics()) update(uri, list)
  return { update, baseline, count, summary, find, first, firstDuring,
    get since() { return since }, get sequence() { return sequence } }
}

module.exports = { errorTracker }
