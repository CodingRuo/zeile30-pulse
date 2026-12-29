// Runs inside the project's test process. Keep stacks, console output and source code there.
function preview(value) {
  if (value === undefined) return
  const text = String(value).replace(/\x1b\[[0-9;]*m/g, '')
  return text.length > 1200 ? text.slice(0, 1200) + '…' : text
}

function describe(test) {
  const result = test.result()
  const error = result.errors?.[0]
  const frame = error?.stacks?.find(item => item.file === test.module.moduleId)
  return {
    name: test.fullName, state: result.state,
    line: frame?.line || test.location?.line,
    expected: preview(error?.expected), actual: preview(error?.actual),
    message: preview(error?.message)
  }
}

export default class PulseReporter {
  onTestRunEnd(modules, errors, reason) {
    const file = modules[0]
    const report = { reason, file: file?.moduleId, tests: [] }
    if (modules.length !== 1 || errors.length || file.errors().length) {
      report.problem = preview(errors[0]?.message || file?.errors()[0]?.message) ||
        'Der Lauf ist keiner einzelnen Testdatei zuzuordnen.'
    } else {
      for (const test of file.children.allTests()) {
        if (report.tests.length >= 1000) {
          report.problem = 'Mehr als 1.000 Tests in der Datei. Bitte im Test-Explorer prüfen.'
          break
        }
        report.tests.push(describe(test))
      }
    }
    process.stdout.write('\n' + process.env.ZEILE30_REPORT + JSON.stringify(report) + '\n')
  }
}
