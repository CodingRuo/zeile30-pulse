const { spawn } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const { realpath, stat } = require('node:fs/promises')
const path = require('node:path')

const runners = [
  { entry: 'vitest/vitest.mjs', args: ['run'] },
  { entry: 'vite-plus/bin/vp', args: ['test', 'run'] }
]

async function findRunner(root, file) {
  const relative = path.relative(root, file)
  if (relative.startsWith('..') || path.isAbsolute(relative) || !/\.(spec|test)\.[cm]?[jt]sx?$/.test(file)) {
    throw new Error('Wähle eine lokale Testdatei im Projekt.')
  }
  const physical = path.relative(await realpath(root), await realpath(file))
  if (physical.startsWith('..') || path.isAbsolute(physical)) throw new Error('Testdatei außerhalb des Projekts.')
  // The closest package wins, including packages inside a monorepo.
  for (let cwd = path.dirname(file); ; cwd = path.dirname(cwd)) {
    for (const runner of runners) {
      const entry = path.join(cwd, 'node_modules', runner.entry)
      const info = await stat(entry, { throwIfNoEntry: false })
      if (info?.isFile()) return { cwd, args: [entry, ...runner.args] }
    }
    if (cwd === root || cwd === path.dirname(cwd)) break
  }
  throw new Error('Kein lokales Vitest oder Vite+ für diese Datei gefunden.')
}

function readTests(report, file, exit, only) {
  if (typeof report?.problem === 'string') throw new Error(report.problem.slice(0, 1200))
  const tests = report?.tests
  if (report?.file !== file || !Array.isArray(tests) || !tests.length || tests.length > 1000) {
    throw new Error('Keine eindeutigen Ergebnisse für diese Datei.')
  }
  const valid = tests.every(t => typeof t?.name === 'string' && t.name.length > 0 && t.name.length <= 2048 &&
    ['passed', 'failed', 'skipped'].includes(t.state) &&
    (t.line === undefined || (Number.isSafeInteger(t.line) && t.line > 0)) &&
    [t.expected, t.actual, t.message].every(value => value === undefined || typeof value === 'string'))
  if (!valid) throw new Error('Unvollständige Testdaten.')
  const failed = tests.some(t => t.state === 'failed')
  if (exit !== (failed ? 1 : 0) || report.reason !== (failed ? 'failed' : 'passed')) {
    throw new Error('Runner meldet einen zusätzlichen Fehler oder Abbruch.')
  }
  if (only) {
    const executed = tests.filter(t => t.state !== 'skipped')
    if (executed.length !== 1 || executed[0].name !== only) {
      throw new Error('Einzeltest nicht eindeutig. Bitte die Datei neu prüfen.')
    }
  }
  return tests
}

function terminate(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
  if (process.platform === 'win32') {
    child.kill()
    return
  }
  try {
    process.kill(-child.pid, 'SIGKILL')
  } catch (error) {
    if (error.code !== 'ESRCH') throw error
  }
}

async function runTests(root, file, only, signal) {
  const { cwd, args } = await findRunner(root, file)
  args.push('--reporter=' + path.join(__dirname, 'vitest-reporter.mjs'), '--includeTaskLocation', file)
  if (only) {
    const literal = only.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    args.push('--testNamePattern=^' + literal + '$')
  }
  signal.throwIfAborted()
  const marker = 'pulse-' + randomUUID() + ':'
  const child = spawn('node', args, {
    cwd, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true,
    detached: process.platform !== 'win32', env: { ...process.env, ZEILE30_REPORT: marker }
  })
  let output = ''
  let timedOut = false
  const stop = () => terminate(child)
  signal.addEventListener('abort', stop, { once: true })
  const timer = setTimeout(() => { timedOut = true; stop() }, 120000)
  try {
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      // Only keep a bounded tail. Project logs preceding the report are discarded.
      output = (output + chunk).slice(-1024 * 1024)
    })
    const exit = await new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('close', resolve)
    })
    signal.throwIfAborted()
    if (timedOut) throw new Error('Nach zwei Minuten abgebrochen.')
    const start = output.lastIndexOf(marker)
    if (start < 0) throw new Error('Kein verwertbarer Testbericht. Prüfe Runner, Konfiguration und Testdatei.')
    const line = output.slice(start + marker.length).split('\n', 1)[0]
    return readTests(JSON.parse(line), file, exit, only)
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
  }
}

module.exports = { runTests, readTests }
