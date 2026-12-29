const { randomBytes } = require('node:crypto')
const { Uri } = require('vscode')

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
  <link rel="stylesheet" href="${url('file-tests/view.css')}">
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
    <div id="file-tests" hidden></div>
    <div class="grid">
      <section id="timeline" aria-label="Timeline"></section>
      <div class="stack">
        <section id="preflight" aria-label="Preflight"></section>
        <section id="errors" aria-label="Fehlervergleich"></section>
      </div>
    </div>
  </main>
  <script nonce="${nonce}" src="${url('file-tests/view.js')}"></script>
  <script nonce="${nonce}" src="${url('pulse.js')}"></script>
</body>
</html>`
}

module.exports = { page }
