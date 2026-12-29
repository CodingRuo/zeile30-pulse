const fs = require('node:fs/promises')
const path = require('node:path')
const { withHead } = require('./git-snapshot')
const { runTests } = require('./vitest')

// Keep cache directories in the copy. Resolve local workspace links against HEAD.
async function linkPackages(root, tree, packages, signal) {
  const base = await fs.realpath(root)
  let count = 0
  async function link(directory, scoped = false) {
    const installed = path.join(base, directory)
    if (!(await fs.stat(installed, { throwIfNoEntry: false }))?.isDirectory()) return
    const target = path.join(tree, directory)
    await fs.mkdir(target, { recursive: true })
    for (const entry of await fs.readdir(installed, { withFileTypes: true })) {
      signal.throwIfAborted()
      if (entry.name.startsWith('.') || (!entry.isDirectory() && !entry.isSymbolicLink())) continue
      if (!scoped && entry.name.startsWith('@')) {
        await link(path.join(directory, entry.name), true)
        continue
      }
      if (++count > 3000) throw new Error('Zu viele installierte Pakete für den Vergleich.')
      const actual = await fs.realpath(path.join(installed, entry.name))
      const relative = path.relative(base, actual)
      const external = relative.startsWith('..') || path.isAbsolute(relative) || relative.split(path.sep).includes('node_modules')
      if (!external && !packages.has(relative)) throw new Error('Lokales Paket fehlt in HEAD.')
      const from = external ? actual : path.join(tree, relative)
      await fs.symlink(from, path.join(target, entry.name), process.platform === 'win32' ? 'junction' : 'dir')
    }
  }
  for (const dir of packages) {
    signal.throwIfAborted()
    await link(path.join(dir, 'node_modules'))
  }
}

function verdict(current, previous) {
  if (previous.state === 'passed') return 'Dort bestanden · aktuell fehlgeschlagen'
  const fields = ['expected', 'actual', 'message']
  const same = fields.every(key => previous[key] === current[key]) && fields.some(key => previous[key])
  return same ? 'Dort bereits mit gleicher Meldung fehlgeschlagen' : 'Dort ebenfalls fehlgeschlagen · Ursache offen'
}

async function compareHead(root, file, current, signal) {
  return withHead(root, file, signal, async ({ tree, previous, commit, packages }) => {
    await linkPackages(root, tree, packages, signal)
    const cases = await runTests(tree, previous, current.name, signal)
    const matches = cases.filter(item => item.name === current.name)
    if (matches.length !== 1) throw new Error('Test in HEAD nicht eindeutig.')
    return 'HEAD ' + commit.slice(0, 8) + ' · ' + verdict(current, matches[0])
  })
}

module.exports = { compareHead }
