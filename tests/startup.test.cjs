const { test } = require('node:test')
const { deepEqual, equal, match } = require('node:assert/strict')
const { readFile } = require('node:fs/promises')
const { join } = require('node:path')
const { runInNewContext, SourceTextModule } = require('node:vm')
const { rendererUrl, serveRenderer } = require('../dist/desktop/desktop/renderer-protocol.js')

test('the compiled preload exposes the IPC bridge without Node module globals', async () => {
  const preload = await readFile(join(__dirname, '../dist/desktop/desktop/preload.js'), 'utf8')
  const calls = []
  let api
  runInNewContext(preload, {
    require(name) {
      equal(name, 'electron')
      return {
        contextBridge: {
          exposeInMainWorld(key, value) {
            equal(key, 'passalibre')
            api = value
          },
        },
        ipcRenderer: {
          async invoke(...args) { calls.push(args) },
        },
      }
    },
  })
  await api.workspace()
  await api.books('Ada Grove')
  deepEqual(calls, [['workspace'], ['books', 'Ada Grove']])
})

test('the workspace origin serves the built page and its assets with strict MIME types', async () => {
  const serve = serveRenderer(join(__dirname, '../dist/renderer'))
  const index = await serve(new Request(rendererUrl))
  equal(index.status, 200)
  match(index.headers.get('content-type'), /^text\/html/)
  const html = await index.text()
  match(html, /Starting the library/)
  for (const [extension, mime] of [['js', 'text/javascript'], ['css', 'text/css']]) {
    const asset = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].find(([, path]) => path.endsWith('.' + extension))
    const response = await serve(new Request(new URL(asset[1], rendererUrl)))
    equal(response.status, 200)
    equal(response.headers.get('content-type'), mime)
    equal(response.headers.get('x-content-type-options'), 'nosniff')
  }
  for (const url of [
    'passalibre-app://app/assets/%2f..%2findex.html',
    'passalibre-app://app/desktop/main.js',
    'passalibre-app://other/index.html',
  ]) equal((await serve(new Request(url))).status, 404)
})

test('the production renderer mounts All Books without a global React', async () => {
  const { JSDOM } = require('jsdom')
  const { setTimeout } = require('node:timers/promises')
  const { ok } = require('node:assert/strict')
  const serve = serveRenderer(join(__dirname, '../dist/renderer'))
  const html = await (await serve(new Request(rendererUrl))).text()
  const entry = /<script[^>]+src="([^"]+)"/.exec(html)
  ok(entry, 'Vite built a renderer entry script')
  const entryUrl = new URL(entry[1], rendererUrl).href
  const script = await (await serve(new Request(entryUrl))).text()

  const dom = new JSDOM(html, { runScripts: 'outside-only', url: rendererUrl })
  const { window } = dom
  try {
    equal(window.React, undefined)
    window.passalibre = {
      async workspace() {
        return {
          books: [], themes: [], themeId: 'passalibre.light', commands: [], extensionErrors: [],
        }
      },
      async books() { return [] },
    }
    const entryModule = new SourceTextModule(script, {
      context: dom.getInternalVMContext(),
      initializeImportMeta(meta) { meta.url = entryUrl },
    })
    await entryModule.link(specifier => { throw new Error(`Unexpected renderer dependency: ${specifier}`) })
    await entryModule.evaluate()

    const deadline = Date.now() + 3000
    while (!window.document.querySelector('.workspace .empty h2') && Date.now() < deadline) {
      await setTimeout(20)
    }
    equal(window.document.querySelector('.workspace h1')?.textContent, 'All Books')
    equal(window.document.querySelector('.workspace .empty h2')?.textContent, 'Your library is empty')
    const importButton = [...window.document.querySelectorAll('button')].find(button =>
      button.textContent.includes('Import EPUBs'))
    ok(importButton && !importButton.disabled)
  } finally {
    window.close()
  }
})
