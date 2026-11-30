const { test } = require('node:test')
const { deepEqual, equal, match, ok } = require('node:assert/strict')
const { readFile } = require('node:fs/promises')
const { join } = require('node:path')
const { setTimeout } = require('node:timers/promises')
const { JSDOM } = require('jsdom')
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

async function bootWorkspace(api, storage = new Map()) {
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
    Object.defineProperty(window, 'localStorage', { value: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    } })
    window.passalibre = api
    const entryModule = new SourceTextModule(script, {
      context: dom.getInternalVMContext(),
      initializeImportMeta(meta) { meta.url = entryUrl },
    })
    await entryModule.link(specifier => { throw new Error(`Unexpected renderer dependency: ${specifier}`) })
    await entryModule.evaluate()
    return window
  } catch (error) {
    window.close()
    throw error
  }
}

async function until(assertion) {
  const deadline = Date.now() + 3000
  while (true) {
    try { return assertion() }
    catch (error) { if (Date.now() >= deadline) throw error }
    await setTimeout(20)
  }
}

function workspaceFixture(books = []) {
  return {
    async workspace() {
      return { books, themes: [], themeId: 'passalibre.light', commands: [], extensionErrors: [] }
    },
    async books(query) {
      return books.filter(book => book.title.toLowerCase().includes(query.toLowerCase()))
    },
  }
}

test('the production renderer mounts All Books without a global React', async () => {
  const window = await bootWorkspace(workspaceFixture())
  try {
    await until(() => equal(window.document.querySelector('.workspace .empty h2')?.textContent, 'Your library is empty'))
    equal(window.document.querySelector('.workspace h1')?.textContent, 'All Books')
    const importButton = [...window.document.querySelectorAll('button')].find(button =>
      button.textContent.includes('Import EPUBs'))
    ok(importButton && !importButton.disabled)
  } finally {
    window.close()
  }
})

test('workspace tabs preserve separate search and selection through duplication, reorder, close and restart', async () => {
  const books = ['First Shelf', 'Second Shelf'].map((title, index) => ({
    id: String(index + 1), title, authors: ['Ada Grove'], importedAt: '2026-11-30T00:00:00.000Z', hasCover: false,
  }))
  const storage = new Map()
  const api = workspaceFixture(books)
  let window = await bootWorkspace(api, storage)
  const query = selector => window.document.querySelector(selector)
  const all = selector => [...window.document.querySelectorAll(selector)]
  const click = (name, selector = 'button') => {
    const element = all(selector).find(item => item.textContent.trim() === name)
    ok(element, `Expected ${name}`)
    element.click()
  }
  const search = value => {
    const input = query('input[type=search]')
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value)
    input.dispatchEvent(new window.Event('input', { bubbles: true }))
  }
  const active = name => until(() => equal(query('main h1')?.textContent, name))
  const tabs = (...names) => until(() => deepEqual(all('[role=tab]').map(tab => tab.textContent.trim()), names))
  const cards = (...names) => until(() => deepEqual(all('.book-tile > strong').map(card => card.textContent), names))

  try {
    await cards('First Shelf', 'Second Shelf')
    await tabs()
    search('First')
    await cards('First Shelf')
    query('.book-tile').click()
    await until(() => equal(query('.inspector h2')?.textContent, 'First Shelf'))

    click('New tab')
    await tabs('All Books', 'Library 1')
    await active('Library 1')
    equal(query('input[type=search]').value, '')
    search('Second')
    await cards('Second Shelf')
    query('.book-tile').click()
    await until(() => equal(query('.inspector h2')?.textContent, 'Second Shelf'))
    click('All Books', '[role=tab]')
    await cards('First Shelf')
    await until(() => equal(query('.inspector h2')?.textContent, 'First Shelf'))

    click('Library 1', '[role=tab]')
    await cards('Second Shelf')
    query('.tab-actions').open = true
    click('Rename tab')
    await until(() => ok(query('input[name=name]')))
    click('All Books', '[role=tab]')
    await active('All Books')
    query('.tab-actions').open = true
    equal(query('input[name=name]'), null)
    click('Library 1', '[role=tab]')
    await active('Library 1')
    query('.tab-actions').open = true
    click('Duplicate tab')
    await tabs('All Books', 'Library 1', 'Library 1 copy')
    await until(() => equal(query('.inspector h2')?.textContent, 'Second Shelf'))
    query('.tab-actions').open = true
    click('Rename tab')
    const name = await until(() => {
      const input = query('input[name=name]')
      ok(input)
      return input
    })
    name.value = 'Saved search'
    click('Save name')
    await tabs('All Books', 'Library 1', 'Saved search')
    click('Move tab left')
    await tabs('All Books', 'Saved search', 'Library 1')
    click('Close tab')
    await tabs('All Books', 'Library 1')
    click('Reopen closed tab')
    await tabs('All Books', 'Library 1', 'Saved search')
    await active('Saved search')

    query('main').scrollTop = 87
    query('main').dispatchEvent(new window.Event('scroll'))
    window.dispatchEvent(new window.Event('beforeunload'))
    window.close()
    window = await bootWorkspace(api, storage)
    await active('Saved search')
    await cards('Second Shelf')
    await until(() => equal(query('.inspector h2')?.textContent, 'Second Shelf'))
    equal(query('main').scrollTop, 87)
    query('.tab-actions').open = true
    click('Close tab')
    await active('Library 1')
    query('.tab-actions').open = true
    click('Close tab')
    await active('All Books')
    await tabs()
    await cards('First Shelf')
    equal(window.document.activeElement.textContent, 'New tab')
  } finally {
    window.close()
  }
})
