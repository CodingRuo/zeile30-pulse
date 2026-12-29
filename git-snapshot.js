const { execFile } = require('node:child_process')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { promisify } = require('node:util')

const execute = promisify(execFile)
const manifest = /(^|\/)(package\.json|pnpm-(?:lock|workspace)\.yaml|package-lock\.json|yarn\.lock|bun\.lockb?|npm-shrinkwrap\.json)$/

async function git(root, args, signal, env) {
  try {
    const { stdout } = await execute('git', ['--no-optional-locks', ...args], {
      cwd: root, signal, timeout: 15000, windowsHide: true, maxBuffer: 2 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', ...env }
    })
    return stdout
  } catch (error) {
    signal.throwIfAborted()
    console.warn('Pulse · Git-Vergleich', args[0], error.code)
    throw new Error('Git-Stand nicht lesbar. Öffne das lokale Repository mit mindestens einem Commit.')
  }
}

function inspectTree(output, test) {
  const files = output.split('\0').filter(Boolean)
  const packages = new Set(['.'])
  const dependencies = new Set()
  let bytes = 0
  let tracked = false
  for (const entry of files) {
    const header = entry.slice(0, entry.indexOf('\t'))
    const name = entry.slice(header.length + 1)
    const [mode, type, , size] = header.split(/\s+/)
    if (type !== 'blob' || !['100644', '100755'].includes(mode) ||
        !name || /(^|\/)(\.git|node_modules)(\/|$)/i.test(name)) {
      throw new Error('Vergleich mit Symlinks, Submodulen oder eingecheckten Abhängigkeiten nicht unterstützt.')
    }
    bytes += Number(size)
    if (name === test) tracked = true
    if (manifest.test(name)) dependencies.add(name)
    if (path.basename(name) === 'package.json') packages.add(path.dirname(name))
  }
  if (!tracked) throw new Error('Testdatei fehlt in HEAD.')
  if (files.length > 5000 || !Number.isSafeInteger(bytes) || bytes > 128 * 1024 * 1024) {
    throw new Error('Vergleich auf 5.000 Dateien und 128 MiB begrenzt.')
  }
  return { packages, dependencies }
}

async function baseline(root, file, signal) {
  const top = (await git(root, ['rev-parse', '--show-toplevel'], signal)).trimEnd()
  if (await fs.realpath(top) !== await fs.realpath(root)) {
    throw new Error('Öffne für den Vergleich den Git-Stammordner in VS Code.')
  }
  const commit = (await git(root, ['rev-parse', '--verify', 'HEAD^{commit}'], signal)).trim()
  const test = path.relative(root, file).split(path.sep).join('/')
  const tree = await git(root, ['ls-tree', '-rlz', commit], signal)
  return { commit, test, ...inspectTree(tree, test) }
}

// Even git diff may refresh the real index after a timestamp-only change.
async function sameFile(root, tree, name, signal) {
  const file = path.join(root, name)
  const info = await fs.lstat(file, { throwIfNoEntry: false })
  if (!info?.isFile() || info.size > 8 * 1024 * 1024) return false
  const before = path.join(tree, name)
  if ((await fs.stat(before)).size !== info.size) return false
  const [a, b] = await Promise.all([fs.readFile(file, { signal }), fs.readFile(before, { signal })])
  return a.equals(b)
}

async function checkDependencies(root, tree, dependencies, signal) {
  const listed = await git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], signal)
  const changed = listed.split('\0').some(name => manifest.test(name) && !dependencies.has(name))
  const message = 'Abhängigkeiten geändert. Kein verlässlicher Vergleich mit HEAD.'
  if (changed) throw new Error(message)
  for (const name of dependencies) {
    if (!await sameFile(root, tree, name, signal)) throw new Error(message)
  }
}

// Both the index and checkout are private to this run. No stash, branch change or worktree registration.
async function checkout(root, temp, commit, signal) {
  const tree = path.join(temp, 'project')
  await fs.mkdir(tree)
  const env = { GIT_INDEX_FILE: path.join(temp, 'index'), GIT_WORK_TREE: tree }
  await git(root, ['-c', 'core.splitIndex=false', 'read-tree', '--no-sparse-checkout', commit], signal, env)
  await git(root, ['checkout-index', '--all', '--ignore-skip-worktree-bits'], signal, env)
  return tree
}

async function withHead(root, file, signal, compare) {
  const { commit, test, packages, dependencies } = await baseline(root, file, signal)
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'zeile30-pulse-'))
  try {
    const tree = await checkout(root, await fs.realpath(temp), commit, signal)
    const previous = path.join(tree, test)
    if (!await sameFile(root, tree, test, signal)) throw new Error('Die Testdatei unterscheidet sich von HEAD.')
    await checkDependencies(root, tree, dependencies, signal)
    return await compare({ tree, previous, commit, packages })
  } finally {
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 3 })
  }
}

module.exports = { withHead }
