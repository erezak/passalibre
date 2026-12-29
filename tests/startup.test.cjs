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
  await api.officialPlugins()
  await api.installOfficialPlugin('hardcover')
  await api.installOfficialPluginFile()
  await api.setOfficialPluginEnabled('android-folder-sync', false)
  await api.removeOfficialPlugin('booklane')
  await api.bookPage('Ada Grove', 200, 'title-desc')
  await api.bookPage('', 0, 'title-asc', { series: 'Field Notes' })
  await api.bookFilterOptions('author', 'grove')
  await api.trashPage(100)
  await api.moveBooksToTrash(['one', 'two'])
  await api.restoreBooks(['two'])
  await api.bookDetails('one')
  const metadata = { title: 'New title', authors: ['Grove, Ada'] }
  await api.editBook('one', metadata)
  const lookup = { kind: 'title', title: 'New title', author: 'Grove, Ada' }
  await api.lookupBookMetadata(lookup)
  await api.isMetadataPluginConnected('hardcover')
  await api.connectMetadataPluginWithBrowser('hardcover')
  await api.connectMetadataPluginWithBrowser('hardcover', true)
  await api.isHardcoverReadingAuthorized()
  await api.previewReadingSync('hardcover', 'one')
  await api.applyReadingSync('hardcover', 'reading-token', 'pull')
  await api.cancelMetadataPluginSignIn('hardcover')
  await api.lookupPluginMetadata('hardcover', lookup)
  await api.disconnectMetadataPlugin('hardcover')
  const proxy = { mode: 'direct' }
  await api.getNetworkProxy()
  await api.setNetworkProxy(proxy)
  await api.testMetadataConnection()
  await api.createBook(metadata)
  await api.attachBookFile('one')
  await api.replaceBookFile('one', 'epub')
  await api.moveBookFormatsToTrash('one', ['epub', 'pdf'])
  await api.restoreBookFormats('one', ['pdf'])
  await api.chooseBookCover('one')
  await api.findBookCovers('one')
  await api.applyBookCover('one', 'token', 1)
  await api.removeBookCover('one')
  await api.openBook('one', 'pdf')
  await api.readEpubChapter('one', 2)
  await api.readEpubAtPercentage('one', 55, 'source-key')
  await api.saveBookCopy('one', 'pdf')
  await api.exportUpdatedEpub('one')
  const exportOptions = { format: 'all', layout: 'flat' }
  await api.exportBooks(['one'], exportOptions)
  await api.importFolder(true)
  await api.resolveImportDuplicate('token', 'replace', 'one')
  await api.discardImportDuplicates()
  await api.chooseAndroidSyncTool()
  await api.androidSyncDevices()
  await api.previewAndroidSync('USB1', 'Books')
  await api.applyAndroidSync('preview-token')
  await api.openBooklaneProgress()
  await api.recheckBooklaneProgress([])
  await api.exportBooklaneProgress([])
  const pairingCode = 'a'.repeat(32)
  const positions = [{ id: 'one', sha256: 'b'.repeat(64), section: 2 }]
  const choices = [{ id: 0, direction: 'desktop' }]
  await api.previewBooklaneSync('USB1', pairingCode, ['one'], positions)
  await api.applyBooklaneSync('booklane-token', choices, [2])
  await api.discardBooklaneSync('unused-token')
  deepEqual(calls, [['workspace'], ['official-plugins'], ['install-official-plugin', 'hardcover'],
    ['install-official-plugin-file'], ['set-official-plugin-enabled', 'android-folder-sync', false],
    ['remove-official-plugin', 'booklane'], ['book-page', 'Ada Grove', 200, 'title-desc'],
    ['book-page', '', 0, 'title-asc', { series: 'Field Notes' }], ['book-filter-options', 'author', 'grove'], ['trash-page', 100],
    ['move-books-to-trash', ['one', 'two']], ['restore-books', ['two']], ['book-details', 'one'],
    ['edit-book', 'one', metadata], ['lookup-book-metadata', lookup],
    ['is-metadata-plugin-connected', 'hardcover'],
    ['connect-metadata-plugin-with-browser', 'hardcover'], ['connect-metadata-plugin-with-browser', 'hardcover', true],
    ['is-hardcover-reading-authorized'], ['preview-reading-sync', 'hardcover', 'one'],
    ['apply-reading-sync', 'hardcover', 'reading-token', 'pull'], ['cancel-metadata-plugin-sign-in', 'hardcover'],
    ['lookup-plugin-metadata', 'hardcover', lookup], ['disconnect-metadata-plugin', 'hardcover'], ['get-network-proxy'],
    ['set-network-proxy', proxy], ['test-metadata-connection'], ['create-book', metadata],
    ['attach-book-file', 'one'], ['replace-book-file', 'one', 'epub'],
    ['move-book-formats-to-trash', 'one', ['epub', 'pdf']], ['restore-book-formats', 'one', ['pdf']],
    ['choose-book-cover', 'one'], ['find-book-covers', 'one'], ['apply-book-cover', 'one', 'token', 1],
    ['remove-book-cover', 'one'], ['open-book', 'one', 'pdf'], ['read-epub-chapter', 'one', 2], ['read-epub-at-percentage', 'one', 55, 'source-key'],
    ['save-book-copy', 'one', 'pdf'], ['export-updated-epub', 'one'], ['export-books', ['one'], exportOptions], ['import-folder', true],
    ['resolve-import-duplicate', 'token', 'replace', 'one'], ['discard-import-duplicates'],
    ['choose-android-sync-tool'], ['android-sync-devices'],
    ['preview-android-sync', 'USB1', 'Books'], ['apply-android-sync', 'preview-token'],
    ['open-booklane-progress'], ['recheck-booklane-progress', []], ['export-booklane-progress', []],
    ['preview-booklane-sync', 'USB1', pairingCode, ['one'], positions], ['apply-booklane-sync', 'booklane-token', choices, [2]],
    ['discard-booklane-sync', 'unused-token']])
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

async function pluginPayload(id) {
  return JSON.parse(await readFile(join(__dirname, `../release/plugins/${id}.passalibre-plugin.json`), 'utf8'))
}

async function booklaneViewFixture(api) {
  const { version, view } = await pluginPayload('booklane')
  api.pluginCall = async () => { throw new Error('Unexpected generic plugin action') }
  return { id: 'booklane', version, view }
}

async function bootWorkspace(api, storage = new Map(), pluginUi) {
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
    const rectangle = window.HTMLElement.prototype.getBoundingClientRect
    window.HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.classList.contains('book-grid')) {
        return new window.DOMRect(0, -this.closest('main').scrollTop, 600, Number.parseFloat(this.style.height))
      }
      return rectangle.call(this)
    }
    window.passalibre = api
    const entryModule = new SourceTextModule(script, {
      context: dom.getInternalVMContext(),
      initializeImportMeta(meta) { meta.url = entryUrl },
      async importModuleDynamically(specifier) {
        const asset = /^\/official-plugins\/(onedrive|booklane)\/([a-z0-9.-]+)\/ui\.js$/.exec(specifier)
        ok(asset)
        const [, id, version] = asset
        const payload = await pluginPayload(id)
        equal(version, payload.version)
        const module = new SourceTextModule(pluginUi ?? payload.modules['ui.js'], { context: dom.getInternalVMContext() })
        await module.link(dependency => { throw new Error(`Unexpected plugin dependency: ${dependency}`) })
        await module.evaluate()
        return module
      },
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
  const withFormats = book => ({ formats: ['epub'], ...book })
  return {
    async communityPlugins() {
      return { enabled: false, plugins: [] }
    },
    async isHardcoverReadingAuthorized() {
      return false
    },
    async discoverBooklane() {
      return []
    },
    async endBooklaneWifi() {},
    async workspace() {
      return { bookCount: books.length, themes: [], themeId: 'passalibre.light', commands: [], extensionErrors: [] }
    },
    async bookPage(query, offset) {
      const matches = books.filter(book => book.title.toLowerCase().includes(query.toLowerCase()))
      return { books: matches.slice(offset, offset + 100).map(withFormats), total: matches.length }
    },
    async bookDetails(id) {
      const book = books.find(book => book.id === id)
      return book ? { additional: {}, lastModified: book.importedAt, recordId: 1, formatSizes: {}, ...withFormats(book) } : null
    },
  }
}

test('workspace layout switches independently of the tab view and persists', async () => {
  const storage = new Map()
  const api = workspaceFixture([{ id: '1', title: 'Harbor Atlas', authors: ['Ada Grove'], importedAt: '2026-12-04T00:00:00.000Z' }])
  let window = await bootWorkspace(api, storage)
  const query = selector => window.document.querySelector(selector)
  const button = label => [...window.document.querySelectorAll('button')].find(node => node.textContent.trim() === label)
  const layout = () => query('select[aria-label="Workspace layout"]')
  try {
    await until(() => equal(layout()?.value, 'catalog'))
    ok(query('.catalog-navigation'))
    await until(() => ok(button('List') && !button('List').disabled))
    button('List').click()
    await until(() => equal(button('List').getAttribute('aria-pressed'), 'true'))
    layout().value = 'cover-first'
    layout().dispatchEvent(new window.Event('change', { bubbles: true }))
    await until(() => equal(query('.app').dataset.layout, 'cover-first'))
    equal(query('.sidebar'), null)
    equal(query('.inspector'), null)
    equal(button('List').getAttribute('aria-pressed'), 'true')
    button('Covers').click()
    const tile = await until(() => {
      const element = query('.book-tile')
      ok(element)
      return element
    })
    tile.click()
    await until(() => match(query('.cover-selection')?.textContent ?? '', /Harbor Atlas.*Read EPUB.*Edit details/))
    button('Library').click()
    await until(() => ok(query('.catalog-navigation')))
    window.close()
    window = await bootWorkspace(api, storage)
    await until(() => equal(layout()?.value, 'cover-first'))
    equal(query('.sidebar'), null)
  } finally {
    window.close()
  }
})

test('the production renderer mounts All Books without a global React', async () => {
  const window = await bootWorkspace(workspaceFixture())
  try {
    await until(() => equal(window.document.querySelector('.workspace .empty h2')?.textContent, 'Your library is empty'))
    equal(window.document.querySelector('.workspace h1')?.textContent, 'All Books')
    const importButton = [...window.document.querySelectorAll('button')].find(button =>
      button.textContent === 'Add books')
    equal(importButton?.getAttribute('aria-disabled'), 'false')
  } finally {
    window.close()
  }
})

test('the renderer browses catalog values and applies exact filters and keeps them scoped to the active tab', async () => {
  const books = [
    { id: '1', title: 'Atlas', authors: ['Ada Grove'], hasCover: false },
    { id: '2', title: 'Island', authors: ['Mira Rowan'], hasCover: false },
  ]
  const api = workspaceFixture(books)
  const requests = []
  const unfiltered = Promise.withResolvers()
  api.bookFilterOptions = async (field, query) => {
    requests.push([field, query])
    if (!query) return unfiltered.promise
    return [{ value: 'Ada Grove', count: 1 }]
  }
  const bookPage = api.bookPage.bind(api)
  api.bookPage = async (query, offset, sort, filters) => {
    if (!filters?.author) return bookPage(query, offset, sort)
    const matching = books.filter(book => book.authors.includes(filters.author))
    return { books: matching, total: matching.length }
  }
  const window = await bootWorkspace(api)
  try {
    const doc = window.document
    const click = (label, selector = 'button') => {
      const control = [...doc.querySelectorAll(selector)].find(item => item.textContent.trim() === label)
      ok(control, label)
      control.click()
    }
    const visibleBooks = () => [...doc.querySelectorAll('.book-tile > strong')].map(node => node.textContent)
    await until(() => deepEqual(visibleBooks(), ['Atlas', 'Island']))
    click('Filters…')
    await until(() => ok(doc.querySelector('dialog[open] [name="author"]')))
    deepEqual(requests, [])
    click('Browse authors')
    await until(() => deepEqual(requests, [['author', '']]))
    const search = doc.querySelector('.filter-options input')
    equal(doc.activeElement, search)
    const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setValue.call(search, 'gro')
    search.dispatchEvent(new window.Event('input', { bubbles: true }))
    await until(() => match(doc.querySelector('.filter-options ul')?.textContent ?? '', /Ada Grove.*1 book/s))
    unfiltered.resolve([{ value: 'Mira Rowan', count: 1 }])
    setValue.call(search, ' gro ')
    search.dispatchEvent(new window.Event('input', { bubbles: true }))
    await until(() => match(doc.querySelector('.filter-options ul')?.textContent ?? '', /Ada Grove/))
    equal(doc.querySelector('.filter-options ul').textContent.includes('Mira Rowan'), false)
    doc.querySelector('.filter-options li button').click()
    const author = doc.querySelector('dialog[open] [name="author"]')
    await until(() => equal(author.value, 'Ada Grove'))
    equal(doc.activeElement, author)
    deepEqual(requests, [['author', ''], ['author', 'gro']])
    doc.querySelector('dialog form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
    await until(() => deepEqual(visibleBooks(), ['Atlas']))
    click('New tab')
    await until(() => deepEqual(visibleBooks(), ['Atlas', 'Island']))
    click('All Books', '[role="tab"]')
    await until(() => deepEqual(visibleBooks(), ['Atlas']))
    click('Filters (1)…')
    await until(() => equal(doc.querySelector('dialog[open] [name="author"]')?.value, 'Ada Grove'))
    click('Clear filters', 'dialog button')
    await until(() => deepEqual(visibleBooks(), ['Atlas', 'Island']))
  } finally {
    window.close()
  }
})

test('book details, cover previews and EPUB reading are reached from the selected book', async () => {
  const book = { id: '1', title: 'The Folio', authors: ['Ada Grove'], importedAt: '2024-10-01T00:00:00.000Z',
    hasCover: false, formats: ['epub'] }
  const api = workspaceFixture([book])
  const reads = []
  const applied = []
  api.findBookCovers = async id => {
    equal(id, book.id)
    return { token: 'preview-for-one', candidates: [
      { source: 'Open Library', preview: 'data:image/png;base64,AQ==', width: 80, height: 100 },
      { source: 'Google Books', preview: 'data:image/png;base64,Ag==', width: 100, height: 150 },
    ], unavailable: [] }
  }
  api.applyBookCover = async (...args) => {
    applied.push(args)
    Object.assign(book, { hasCover: true, coverRevision: 1 })
    return api.bookDetails(book.id)
  }
  api.readEpubChapter = async (id, index) => {
    reads.push([id, index])
    return { index, total: 2, title: 'Chapter ' + (index + 1),
      blocks: [index ? 'The end.' : '<script>written as text</script>'], truncated: false,
      accessibility: index ? undefined : { accessibilitysummary: ['<img src="https://example.invalid/hazard">'], accessibilityhazard: ['none'] } }
  }
  const window = await bootWorkspace(api)
  const key = (target, key, options = {}) => target.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, key, ...options }))
  const button = (scope, name) => [...window.document.querySelectorAll(scope + ' button')].find(button => button.textContent.trim() === name)
  const query = selector => window.document.querySelector(selector)
  try {
    const tile = await until(() => { const tile = query('.book-tile'); ok(tile); return tile })
    tile.click()
    await until(() => ok(button('.inspector', 'Book details…')))
    key(query('input[type=search]'), 'e')
    key(tile, 'e', { ctrlKey: true })
    equal(Boolean(query('.book-details-dialog')), false)
    key(tile, 'e')
    await until(() => ok(button('.book-details-dialog', 'Download metadata…')))
    equal(button('.book-details-dialog', 'Convert…').disabled, false)
    button('.book-details-dialog', 'Close details').click()
    await until(() => equal(Boolean(query('.book-details-dialog')), false))
    tile.dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }))
    await until(() => ok(button('.book-details-dialog', 'Download cover…')))
    button('.book-details-dialog', 'Download cover…').click()
    await until(() => ok(button('.workspace-dialog', 'Search for covers')))
    button('.workspace-dialog', 'Search for covers').click()
    await until(() => equal(window.document.querySelectorAll('.cover-results img').length, 2))
    deepEqual(applied, [])
    window.document.querySelectorAll('.cover-results input')[1].click()
    button('.workspace-dialog', 'Use selected cover').click()
    await until(() => equal(Boolean(query('.cover-download')), false))
    deepEqual(applied, [['1', 'preview-for-one', 1]])
    button('.book-details-dialog', 'Close details').click()
    await until(() => equal(Boolean(query('.book-details-dialog')), false))
    key(window.document.body, 'v')
    await until(() => equal(query('.reader-chapter p')?.textContent, '<script>written as text</script>'))
    equal(query('.reader-chapter script'), null)
    const readerBody = query('.reader-dialog .dialog-body')
    readerBody.scrollTop = 75
    const accessibility = button('.reader-dialog', 'Accessibility information')
    accessibility.click()
    await until(() => match(query('.epub-accessibility')?.textContent, /<img src=/))
    equal(Boolean(query('.epub-accessibility img')), false)
    const back = await until(() => {
      const control = button('.workspace-dialog', 'Back to reader')
      ok(control)
      return control
    })
    back.click()
    await until(() => equal(window.document.activeElement === accessibility, true))
    equal(readerBody.scrollTop, 75)
    button('.reader-dialog', 'Next').click()
    await until(() => equal(query('.reader-chapter p')?.textContent, 'The end.'))
    button('.reader-dialog', 'Accessibility information').click()
    await until(() => match(window.document.body.textContent, /This EPUB does not declare accessibility information/))
    deepEqual(reads, [['1', 0], ['1', 1]])
  } finally {
    window.close()
  }
})

test('percentage jumps preserve the current page on error and save the destination offset', async () => {
  const book = { id: '4ed71ad9-9031-4a30-92e9-8258f0610ede', title: 'The Folio', authors: [],
    importedAt: '2024-10-01T00:00:00.000Z', hasCover: false }
  const api = workspaceFixture([book])
  const sourceKey = 'a'.repeat(64)
  const chapter = index => ({ index, total: 2, sourceKey, blocks: [`Section ${index + 1} text`], truncated: false })
  const reads = []
  api.readEpubChapter = async (_id, index) => {
    reads.push(index)
    return chapter(index)
  }
  const jumps = []
  api.readEpubAtPercentage = async (id, percent, key) => {
    jumps.push([id, percent, key])
    if (percent === 42) throw new window.Error('The source EPUB changed.')
    return { chapter: chapter(1), fraction: percent === 55 ? 0.5 : 1 }
  }
  const storage = new Map()
  const window = await bootWorkspace(api, storage)
  const query = selector => window.document.querySelector(selector)
  const button = (scope, name) => [...window.document.querySelectorAll(scope + ' button')]
    .find(item => item.textContent.trim() === name)
  try {
    const tile = await until(() => { const tile = query('.book-tile'); ok(tile); return tile })
    tile.click()
    await until(() => ok(query('.inspector .inspector-actions')))
    window.document.body.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, key: 'v' }))
    await until(() => equal(query('.reader-chapter p')?.textContent, 'Section 1 text'))
    const body = query('.reader-dialog .dialog-body')
    Object.defineProperties(body, { scrollHeight: { value: 900 }, clientHeight: { value: 300 } })
    body.scrollTop = 125
    const open = () => button('.reader-dialog', 'Go to percentage…').click()
    const submit = async percent => {
      const input = await until(() => { const input = query('.reader-percentage input'); ok(input); return input })
      input.value = String(percent)
      query('.reader-percentage form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
    }

    open()
    await submit(42)
    await until(() => match(query('.reader-percentage [role=alert]')?.textContent ?? '', /source EPUB changed/))
    equal(query('.reader-chapter p').textContent, 'Section 1 text')
    equal(body.scrollTop, 125)
    await submit(55)
    await until(() => equal(query('.reader-chapter p')?.textContent, 'Section 2 text'))
    equal(body.scrollTop, 300)
    open()
    await submit(100)
    await until(() => equal(Boolean(query('.reader-percentage')), false))
    equal(body.scrollTop, 600)
    deepEqual(reads, [0])
    deepEqual(jumps, [42, 55, 100].map(percent => [book.id, percent, sourceKey]))
    deepEqual(JSON.parse(storage.get('passalibre.reader-positions.v1')), [
      { id: book.id, index: 1, sourceKey, scrollTop: 600 },
    ])
  } finally {
    window.close()
  }
})

test('the reader resumes a chapter and its scroll position only for the same EPUB revision', async () => {
  const book = { id: '4ed71ad9-9031-4a30-92e9-8258f0610ede', title: 'The Folio', authors: [],
    importedAt: '2024-10-01T00:00:00.000Z', hasCover: false }
  const api = workspaceFixture([book])
  const storage = new Map()
  const storageKey = 'passalibre.reader-positions.v1'
  const originalSource = 'a'.repeat(64)
  const replacementSource = 'b'.repeat(64)
  let sourceKey = originalSource
  let total = 2
  const reads = []

  api.readEpubChapter = async (id, index) => {
    equal(id, book.id)
    reads.push(index)
    if (index >= total) throw new Error('The requested EPUB chapter is unavailable.')
    return { index, total, sourceKey, blocks: [`Words in section ${index + 1}`], truncated: false }
  }

  async function readInWorkspace(check) {
    reads.length = 0
    const window = await bootWorkspace(api, storage)
    const query = selector => window.document.querySelector(selector)
    const button = name => [...window.document.querySelectorAll('.reader-dialog button')]
      .find(button => button.textContent.trim() === name)
    try {
      const tile = await until(() => { const tile = query('.book-tile'); ok(tile); return tile })
      tile.click()
      await until(() => ok(query('.inspector .inspector-actions')))
      window.document.body.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, key: 'v' }))
      await check(window, query, button)
    } finally {
      window.close()
    }
  }

  await readInWorkspace(async (window, query, button) => {
    await until(() => equal(query('.reader-chapter p')?.textContent, 'Words in section 1'))
    const body = query('.reader-dialog .dialog-body')
    body.scrollTop = 125
    button('Next').click()
    await until(() => equal(query('.reader-chapter p')?.textContent, 'Words in section 2'))
    equal(body.scrollTop, 0)
    body.scrollTop = 240
    body.dispatchEvent(new window.Event('scroll'))
    await until(() => deepEqual(JSON.parse(storage.get(storageKey)), [
      { id: book.id, index: 1, sourceKey: originalSource, scrollTop: 240 },
    ]))
    body.scrollTop = 315
    window.dispatchEvent(new window.Event('pagehide'))
    equal(JSON.parse(storage.get(storageKey))[0].scrollTop, 315)
  })

  await readInWorkspace(async (_window, query) => {
    await until(() => equal(query('.reader-chapter p')?.textContent, 'Words in section 2'))
    deepEqual(reads, [1])
    equal(query('.reader-dialog .dialog-body').scrollTop, 315)
  })

  const priorPosition = storage.get(storageKey)
  sourceKey = replacementSource
  await readInWorkspace(async (_window, query) => {
    await until(() => equal(query('.reader-chapter p')?.textContent, 'Words in section 1'))
    deepEqual(reads, [1, 0])
    equal(query('.reader-dialog .dialog-body').scrollTop, 0)
    deepEqual(JSON.parse(storage.get(storageKey)), [
      { id: book.id, index: 0, sourceKey: replacementSource, scrollTop: 0 },
    ])
  })

  storage.set(storageKey, priorPosition)
  total = 1
  await readInWorkspace(async (_window, query) => {
    await until(() => equal(query('.reader-chapter p')?.textContent, 'Words in section 1'))
    deepEqual(reads, [1, 0])
    equal(query('.reader-dialog .dialog-body').scrollTop, 0)
  })
})

for (const format of ['html', 'text']) {
  test(`metadata comments render safely for ${format === 'html' ? 'HTML' : 'legacy Hardcover'} descriptions`, async () => {
    const fixture = workspaceFixture([{
      id: '1', title: 'The Folio', authors: [], importedAt: '2024-10-01T00:00:00.000Z', hasCover: false,
      additional: { commentsFormat: format, identifiers: [{ type: 'hardcover', value: '42' }], comments: '<p onclick="alert(1)"><strong>First</strong><br>' +
        '<a href="https://example.invalid/">Second</a><script>Third</script>' +
        '<img src="https://example.invalid/image"><svg><text>Fourth</text></svg></p>' },
    }])
    const window = await bootWorkspace(fixture)
    try {
      const book = await until(() => {
        const button = window.document.querySelector('.book-tile')
        ok(button)
        return button
      })
      book.click()
      await until(() => {
        const comments = window.document.querySelector('.book-comments')
        equal(comments?.textContent, 'FirstSecond')
        equal(comments.querySelector('strong')?.textContent, 'First')
        ok(comments.querySelector('br'))
        equal(comments.querySelector('script, [onclick], a, img, svg'), null)
      })
    } finally {
      window.close()
    }
  })
}

test('the inspector replaces a selected format and recovers from cancelled and failed attempts', async () => {
  const book = {
    id: '1', title: 'The Folio', authors: ['Ada Grove'], importedAt: '2024-10-01T00:00:00.000Z',
    hasCover: true, coverRevision: 1, formats: ['epub', 'pdf'],
  }
  const api = workspaceFixture([book])
  const requests = []
  const cancelled = Promise.withResolvers()
  api.replaceBookFile = async (...args) => {
    requests.push(args)
    if (requests.length === 1) return cancelled.promise
    if (requests.length === 2) throw new Error("Error invoking remote method 'replace-book-file': Error: Invalid PDF.")
    return api.bookDetails(book.id)
  }
  const window = await bootWorkspace(api)
  const query = selector => window.document.querySelector(selector)
  const action = name => [...window.document.querySelectorAll('.inspector button')]
    .find(button => button.textContent.trim() === name)
  try {
    const tile = await until(() => {
      const tile = query('.book-tile')
      ok(tile)
      return tile
    })
    tile.click()
    const menu = await until(() => {
      const menu = [...window.document.querySelectorAll('.inspector summary')]
        .find(summary => summary.textContent === 'Manage files')
      ok(menu)
      return menu
    })
    menu.click()
    ok(action('Replace EPUB…'))
    ok(action('Open PDF'))
    action('Replace PDF…').click()
    await until(() => {
      equal(requests.length, 1)
      equal(action('Replacing…')?.disabled, true)
    })
    cancelled.resolve(null)
    await until(() => equal(action('Replace PDF…')?.disabled, false))
    equal(query('.status').dataset.tone, undefined)

    action('Replace PDF…').click()
    await until(() => {
      equal(query('.status').textContent, 'Invalid PDF.')
      equal(action('Replace PDF…')?.disabled, false)
    })
    equal(query('.status').dataset.tone, 'error')

    action('Replace PDF…').click()
    await until(() => equal(query('.status').textContent, 'PDF file replaced.'))
    deepEqual(requests, [['1', 'pdf'], ['1', 'pdf'], ['1', 'pdf']])
    equal(query('.inspector h2').textContent, book.title)
    equal(query('.inspector img').getAttribute('src'), 'passalibre-cover://book/1?v=1')
  } finally {
    window.close()
  }
})

test('checks ISBNs and normalizes hyphenated or lowercase check digits', () => {
  const { normalizeIsbn, parseMetadataLookupRequest } = require('../dist/desktop/shared/metadata-lookup.js')
  equal(normalizeIsbn('978-0-14-032872-1'), '9780140328721')
  equal(normalizeIsbn('0–9802004–4–x'), '098020044X')
  equal(normalizeIsbn('9780140328722'), undefined)
  equal(normalizeIsbn('4006381333931'), undefined)
  deepEqual(parseMetadataLookupRequest({ kind: 'isbn', isbn: '0-9802004-4-X' }), { kind: 'isbn', isbn: '098020044X' })
  deepEqual(parseMetadataLookupRequest({ kind: 'title', title: ' The Folio ', author: ' ' }),
    { kind: 'title', title: 'The Folio', author: undefined })
})

test('download starts with the embedded ISBN and applies selected corrections after comparison', async () => {
  const book = {
    id: '1', title: 'The Folio', authors: ['Ada Grove'], importedAt: '2024-10-01T00:00:00.000Z',
    hasCover: false, additional: {
      publisher: 'Local Press', tags: ['Reading list'], rating: 4.5, comments: 'My notes',
      identifiers: [{ type: 'identifier', value: '978-0-14-032872-1' }, { type: 'doi', value: '10.1000/example' }],
    },
  }
  const api = workspaceFixture([book])
  const requests = []
  const edits = []
  let proxy = { mode: 'system' }
  let tests = 0
  api.getNetworkProxy = async () => proxy
  api.setNetworkProxy = async next => (proxy = structuredClone(next))
  api.testMetadataConnection = async () => { tests++ }
  api.lookupBookMetadata = async request => {
    requests.push(structuredClone(request))
    if (requests.length === 1) throw new Error('Could not reach Open Library. Try again later.')
    if (requests.length === 2) return []
    return [{ title: 'Folio, revised', authors: ['Ada Grove'], openLibraryId: 'OL42W', additional: {
      publisher: 'Open Press', tags: ['Literature'], identifiers: [{ type: 'isbn', value: '9780140328721' }],
    } }]
  }
  let detailRequests = 0
  api.loadMetadataMatch = async id => {
    equal(id, 'OL42W')
    if (++detailRequests === 1) throw new Error('Temporary provider error')
    return { comments: 'First paragraph.\n\nSecond paragraph.', commentsFormat: 'text' }
  }
  api.editBook = async (id, metadata) => {
    edits.push([id, structuredClone(metadata)])
    Object.assign(book, metadata)
    return api.bookDetails(id)
  }
  const window = await bootWorkspace(api)
  const query = selector => window.document.querySelector(selector)
  const action = name => [...window.document.querySelectorAll('.inspector button, .workspace-dialog button')]
    .find(button => button.textContent.trim() === name)
  try {
    const tile = await until(() => {
      const tile = query('.book-tile')
      ok(tile)
      return tile
    })
    tile.click()
    await until(() => ok(action('Download metadata…')))
    action('Download metadata…').click()
    await until(() => equal(query('.metadata-download input').value, '9780140328721'))
    equal(query('#lookup-title').value, book.title)
    equal(query('.workspace-dialog').open, true)
    equal(Boolean(query('.inspector .metadata-download')), false)
    equal(query('.workspace-dialog input') === window.document.activeElement, true)
    equal(Boolean(action('Apply selected changes')), false)
    equal(requests.length, 0)
    action('Search Open Library').click()
    await until(() => ok(action('Proxy settings…')))
    action('Proxy settings…').click()
    await until(() => equal(query('.network-settings select')?.disabled, false))
    const mode = query('.network-settings select')
    mode.value = 'custom'
    mode.dispatchEvent(new window.Event('change', { bubbles: true }))
    await until(() => ok(query('.network-settings input')))
    const address = query('.network-settings input')
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(address, 'http://127.0.0.1:9051')
    address.dispatchEvent(new window.Event('input', { bubbles: true }))
    equal(action('Test connection').disabled, true)
    action('Save changes').click()
    await until(() => equal(query('.network-settings [role=status]')?.textContent, 'Proxy settings saved.'))
    deepEqual(proxy, { mode: 'custom', url: 'http://127.0.0.1:9051' })
    action('Test connection').click()
    await until(() => equal(tests, 1))
    await until(() => equal(action('Close').disabled, false))
    action('Close').click()
    await until(() => equal(Boolean(query('.network-settings')), false))
    equal(query('.metadata-download input').value, '9780140328721')
    action('Search Open Library').click()
    await until(() => ok(action('Try title and author')))
    action('Try title and author').click()
    await until(() => equal(query('#lookup-isbn').value, ''))
    equal(query('#lookup-title').value, book.title)
    equal(requests.length, 2)
    action('Search Open Library').click()
    await until(() => {
      match(query('.download-fields')?.textContent ?? '', /Current · Local Press/)
      match(query('.download-fields')?.textContent ?? '', /Suggested · Open Press/)
    })
    await until(() => ok(action('Retry details')))
    action('Retry details').click()
    await until(() => match(query('.download-fields')?.textContent ?? '', /Second paragraph/))
    equal(edits.length, 0)
    const titleChoice = [...window.document.querySelectorAll('.download-fields label')]
      .find(label => label.querySelector('strong')?.textContent === 'Title')
    const descriptionChoice = [...window.document.querySelectorAll('.download-fields label')]
      .find(label => label.querySelector('strong')?.textContent === 'Description')
    equal(descriptionChoice.querySelector('input').checked, false)
    descriptionChoice.querySelector('input').click()
    titleChoice.querySelector('input').click()
    action('Apply selected changes').click()
    await until(() => equal(Boolean(query('.workspace-dialog')), false))
    equal(window.document.activeElement === action('Download metadata…'), true)
    deepEqual(requests, [{ kind: 'isbn', isbn: '9780140328721' }, { kind: 'isbn', isbn: '9780140328721' },
      { kind: 'title', title: 'The Folio', author: 'Ada Grove' }])
    deepEqual(edits, [['1', { title: 'The Folio', authors: ['Ada Grove'], additional: {
      publisher: 'Open Press', rating: 4.5, comments: 'First paragraph.\n\nSecond paragraph.', commentsFormat: 'text', tags: ['Reading list', 'Literature'],
      identifiers: [{ type: 'identifier', value: '978-0-14-032872-1' }, { type: 'doi', value: '10.1000/example' }],
    } }]])
  } finally {
    window.close()
  }
})

test('a separate Plugins dialog lists official downloads and preserves opt-in actions', async () => {
  const api = workspaceFixture([
    { id: '1', title: 'Harbor Atlas', authors: ['Ada Grove'], importedAt: '2026-12-04T00:00:00.000Z' },
  ])
  const booklane = await booklaneViewFixture(api)
  const plugins = [booklane, ...['android-folder-sync', 'hardcover', 'copper-paper', 'lamp-lit-library'].map(id => ({ id }))]
    .map(plugin => ({ ...plugin, installed: false, enabled: false }))
  const changes = []
  api.getNetworkProxy = async () => ({ mode: 'system' })
  api.officialPlugins = async () => plugins.map(plugin => ({ ...plugin }))
  api.installOfficialPluginFile = async () => { changes.push(['install-file']); return false }
  api.installOfficialPlugin = async id => {
    changes.push(['install', id])
    Object.assign(plugins.find(plugin => plugin.id === id), { installed: true, enabled: true })
  }
  api.setOfficialPluginEnabled = async (id, enabled) => {
    changes.push(['enable', id, enabled])
    plugins.find(plugin => plugin.id === id).enabled = enabled
  }
  api.removeOfficialPlugin = async id => {
    changes.push(['remove', id])
    Object.assign(plugins.find(plugin => plugin.id === id), { installed: false, enabled: false })
  }
  const window = await bootWorkspace(api)
  const query = selector => window.document.querySelector(selector)
  const button = name => [...window.document.querySelectorAll('button')]
    .find(item => (item.getAttribute('aria-label') ?? item.textContent.trim()) === name)
  async function click(name) {
    const control = await until(() => {
      const control = button(name)
      equal(control?.disabled, false)
      return control
    })
    control.click()
  }
  async function metadataSources(expected) {
    const tile = await until(() => {
      const item = query('.book-tile')
      ok(item)
      return item
    })
    tile.click()
    await click('Download metadata…')
    await until(() => deepEqual(
      [...window.document.querySelectorAll('.lookup-source option')].map(option => option.textContent), expected))
    await click('Cancel')
  }
  try {
    await metadataSources(['Open Library'])
    equal(Boolean(button('Sync with Booklane…')), false)
    await click('Select books')
    equal(Boolean(button('Send to Android…')), false)
    await click('Settings')
    await until(() => ok(query('.network-settings')))
    equal(Boolean(query('.official-plugin-list')), false)
    await click('Close')
    await click('Plugins')
    await until(() => {
      const dialog = query('.plugins-dialog')
      match(dialog?.querySelector('.dialog-heading p')?.textContent ?? '', /Install optional themes, integrations, and community plugins/)
      deepEqual([...dialog.querySelectorAll('.official-plugin strong')].map(item => item.textContent),
        ['Hardcover', 'Google Books', 'Android Folder Sync', 'Booklane', 'OneDrive', 'Copper & Paper', 'Lamp-lit Library'])
      deepEqual([...dialog.querySelectorAll('.official-plugin-category h4')].map(item => item.textContent),
        ['Metadata and covers', 'Sync and storage', 'Themes'])
      ok(dialog.querySelector('.dialog-actions button'))
    })
    equal(Boolean(button('Hardcover settings…')), false)
    equal(Boolean(button('Android Folder Sync…')), false)
    equal(Boolean(button('Booklane…')), false)
    deepEqual(changes, [])
    await click('Install official plugin from file…')
    await until(() => deepEqual(changes, [['install-file']]))

    await click('Install Booklane')
    await until(() => ok(button('Sync with Booklane…')))
    await click('Disable Booklane')
    await until(() => {
      ok(button('Enable Booklane'))
      equal(Boolean(button('Sync with Booklane…')), false)
    })
    await click('Enable Booklane')
    await until(() => ok(button('Sync with Booklane…')))
    await click('Remove Booklane')
    await until(() => {
      ok(button('Install Booklane'))
      equal(Boolean(button('Sync with Booklane…')), false)
    })

    await click('Install Android Folder Sync')
    await until(() => ok(button('Send to Android…')))
    await click('Disable Android Folder Sync')
    await until(() => equal(Boolean(button('Send to Android…')), false))
    await click('Install Hardcover')
    await until(() => ok(button('Hardcover settings…')))
    await click('Close')
    await click('Done selecting')
    await metadataSources(['Open Library', 'Hardcover'])
    await click('Plugins')
    await click('Disable Hardcover')
    await click('Close')
    await metadataSources(['Open Library'])
    deepEqual(changes, [['install-file'], ['install', 'booklane'], ['enable', 'booklane', false],
      ['enable', 'booklane', true], ['remove', 'booklane'],
      ['install', 'android-folder-sync'], ['enable', 'android-folder-sync', false],
      ['install', 'hardcover'], ['enable', 'hardcover', false]])
  } finally {
    window.close()
  }
})

test('community plugin settings explicitly disclose permissions before enabling an installed plugin', async () => {
  const api = workspaceFixture()
  const calls = []
  const community = { enabled: false, plugins: [] }
  const plugin = {
    id: `community:${'a'.repeat(64)}:reading-adapter`, name: 'Reading Adapter', version: '1.0.0',
    publisher: 'a'.repeat(64), revision: 'b'.repeat(64), endpoint: 'https://example.com/reading',
    events: ['status-changed'], fields: ['title', 'status'], enabled: false,
  }
  api.officialPlugins = async () => []
  api.communityPlugins = async () => structuredClone(community)
  api.setCommunityPluginsEnabled = async enabled => {
    calls.push(['global', enabled])
    community.enabled = enabled
  }
  api.installCommunityPlugin = async () => {
    calls.push(['install'])
    community.plugins = [{ ...plugin }]
  }
  api.setCommunityPluginEnabled = async (id, revision, enabled) => {
    calls.push(['plugin', id, revision, enabled])
    community.plugins[0].enabled = enabled
  }
  api.removeCommunityPlugin = async id => {
    calls.push(['remove', id])
    community.plugins = []
  }
  const window = await bootWorkspace(api)
  const button = name => [...window.document.querySelectorAll('button')].find(element =>
    (element.getAttribute('aria-label') || element.textContent.trim()) === name)
  async function click(name) {
    const action = await until(() => {
      equal(button(name)?.disabled, false)
      return button(name)
    })
    action.click()
  }
  try {
    await click('Plugins')
    await until(() => equal(button('Turn on community plugins')?.disabled, false))
    equal(Boolean(button('Install community plugin from file…')), false)
    deepEqual(calls, [])

    await click('Turn on community plugins')
    await click('Install community plugin from file…')
    await click('Enable Reading Adapter')
    const section = window.document.querySelector('[aria-labelledby=community-plugins-heading]')
    await until(() => match(section?.textContent ?? '', /Allow Reading Adapter to send title, reading status.*when a reading status changes/))
    match(section.textContent, /https:\/\/example.com\/reading/)
    deepEqual(calls, [['global', true], ['install']])
    await click('Cancel')
    await until(() => equal(Boolean(button('Allow and enable')), false))
    await click('Enable Reading Adapter')
    await click('Allow and enable')
    await until(() => equal(button('Disable Reading Adapter')?.disabled, false))
    deepEqual(calls.at(-1), ['plugin', plugin.id, plugin.revision, true])

    await click('Turn off community plugins')
    await until(() => match(section.textContent, /Paused/))
    equal(Boolean(button('Disable Reading Adapter')), false)
    await click('Remove Reading Adapter')
    await until(() => equal(Boolean(button('Remove Reading Adapter')), false))
    deepEqual(calls.slice(-2), [['global', false], ['remove', plugin.id]])
  } finally {
    window.close()
  }
})

test('Booklane progress previews conflicts and preserves same-section scroll', async () => {
  const first = '00000000-0000-4000-8000-000000000001'
  const second = '00000000-0000-4000-8000-000000000002'
  const third = '00000000-0000-4000-8000-000000000003'
  const savedKey = 'passalibre.reader-positions.v1'
  const key = 'a'.repeat(64)
  const sameKey = 'b'.repeat(64)
  const newKey = 'c'.repeat(64)
  const saved = [
    { id: first, index: 0, sourceKey: key, scrollTop: 240 },
    { id: second, index: 2, sourceKey: sameKey, scrollTop: 480 },
  ]
  const storage = new Map([[savedKey, JSON.stringify(saved)]])
  const api = workspaceFixture()
  api.officialPlugins = async () => [{ id: 'booklane', installed: true, enabled: true }]
  api.getNetworkProxy = async () => ({ mode: 'system' })
  const matches = [
    { id: first, title: 'Existing Position', sha256: key, section: 4 },
    { id: second, title: 'Same Position', sha256: sameKey, section: 2 },
    { id: third, title: 'New Position', sha256: newKey, section: 1 },
  ].map(match => ({ ...match, method: 'hash', source: { sha256: match.sha256, section: match.section } }))
  api.openBooklaneProgress = async () => ({ matches, unmatched: 1 })
  api.recheckBooklaneProgress = async positions => {
    const selected = matches.filter(match => positions.some(position => position.sha256 === match.sha256))
    return { matches: selected, unmatched: 0 }
  }
  api.exportBooklaneProgress = async positions => {
    deepEqual(structuredClone(positions), [
      { sha256: newKey, section: 1 }, { sha256: key, section: 0 }, { sha256: sameKey, section: 2 },
    ])
    return { saved: 3, skipped: 0 }
  }
  const window = await bootWorkspace(api, storage)
  const button = name => [...window.document.querySelectorAll('button')].find(item => item.textContent.trim() === name)
  async function click(name) {
    const control = await until(() => {
      const match = button(name)
      equal(match?.disabled, false)
      return match
    })
    control.click()
  }
  try {
    await click('Plugins')
    await click('Booklane…')
    await click('Open progress file…')
    await until(() => {
      const inputs = [...window.document.querySelectorAll('.booklane-review input')]
      deepEqual(inputs.map(input => input.checked), [false, true])
    })
    deepEqual(JSON.parse(storage.get(savedKey)), saved)
    await click('Apply selected positions')
    await until(() => deepEqual(JSON.parse(storage.get(savedKey)), [
      { id: third, index: 1, sourceKey: newKey, scrollTop: 0 }, ...saved,
    ]))
    await click('Export reading progress…')
    await until(() => match(window.document.body.textContent, /Exported 3 reading positions/))
  } finally {
    window.close()
  }
})

test('Android Folder Sync requires an explicit preview and reports copy outcomes', async () => {
  const api = workspaceFixture([
    { id: '1', title: 'Harbor Atlas', authors: ['Ada Grove'], importedAt: '2026-12-04T00:00:00.000Z' },
  ])
  api.officialPlugins = async () => [{ id: 'android-folder-sync', installed: true, enabled: true }]
  const calls = []
  api.getNetworkProxy = async () => ({ mode: 'system' })
  api.chooseAndroidSyncTool = async () => '/platform-tools/adb'
  api.androidSyncDevices = async () => [{ serial: 'USB1', label: 'Test phone' }]
  api.previewAndroidSync = async (serial, path, ids) => {
    if (ids) calls.push(['send', serial, path, ...ids])
    else calls.push(['preview', serial, path])
    return { token: 'preview-token', toAndroid: ['Shelf/Book.epub'], toLibrary: ['Device.pdf'], conflicts: [], unchanged: 0 }
  }
  api.applyAndroidSync = async token => {
    calls.push(['apply', token])
    return { sent: 1, imported: 1, existing: 0, failures: [] }
  }
  const window = await bootWorkspace(api)
  const button = name => [...window.document.querySelectorAll('button')].find(item => item.textContent.trim() === name)
  async function click(name) {
    const action = await until(() => {
      const control = button(name)
      equal(control?.matches(':disabled'), false)
      return control
    })
    action.click()
  }
  try {
    await click('Plugins')
    await click('Android Folder Sync…')
    await until(() => equal(button('Preview sync')?.disabled, true))
    deepEqual(calls, [])
    const dialog = window.document.querySelector('.android-sync')
    await click('Choose ADB…')
    await until(() => match(dialog.textContent, /platform-tools\/adb/))
    equal(button('Choose desktop folder…'), undefined)
    await click('Refresh USB devices')
    await click('Preview sync')
    await until(() => match(dialog.textContent, /Shelf\/Book\.epub/))
    await click('Refresh USB devices')
    await until(() => equal(button('Apply sync'), undefined))
    await click('Preview sync')
    await click('Apply sync')
    await until(() => match(dialog.textContent, /Imported 1 into Passalibre/))
    await until(() => equal(window.document.querySelector('.home-nav small')?.textContent, '2'))
    dialog.querySelector('footer button').click()
    await until(() => equal(Boolean(window.document.querySelector('.android-sync')), false))
    window.document.querySelector('.plugins-dialog footer [data-dialog-focus]').click()
    await until(() => equal(Boolean(window.document.querySelector('.workspace-dialog')), false))
    await click('Select books')
    const tile = await until(() => {
      const element = window.document.querySelector('.book-tile.bulk-choice')
      ok(element)
      return element
    })
    tile.click()
    await click('Send to Android…')
    await until(() => equal(button('Choose desktop folder…'), undefined))
    await click('Preview transfer')
    await until(() => deepEqual(calls, [
      ['preview', 'USB1', 'Books'], ['preview', 'USB1', 'Books'], ['apply', 'preview-token'], ['send', 'USB1', 'Books', '1'],
    ]))
  } finally {
    window.close()
  }
})

test('Booklane Wi-Fi waits for confirmation and keeps the paired address fixed', async () => {
  const api = workspaceFixture([])
  const booklane = await booklaneViewFixture(api)
  api.officialPlugins = async () => [{ ...booklane, installed: true, enabled: true }]
  let scans = 0
  let polls = 0
  api.discoverBooklane = async () => {
    scans++
    return [{ name: 'Test phone', host: '192.168.1.5', port: 54321 }]
  }
  api.beginBooklaneWifi = async (host, port) => {
    deepEqual([host, port], ['192.168.1.5', 54321])
    return { handle: 'test-session', code: '123456' }
  }
  api.pollBooklaneWifi = async handle => {
    equal(handle, 'test-session')
    polls++
    return true
  }

  const window = await bootWorkspace(api)
  const button = name => [...window.document.querySelectorAll('button')].find(item => item.textContent.trim() === name)
  try {
    const open = await until(() => {
      const control = button('Sync with Booklane…')
      ok(control)
      return control
    })
    open.click()
    const phones = await until(() => {
      const control = [...window.document.querySelectorAll('select')].find(select => select.options[1]?.value === '192.168.1.5:54321')
      ok(control)
      return control
    })
    phones.value = '192.168.1.5:54321'
    phones.dispatchEvent(new window.Event('change', { bubbles: true }))
    await until(() => equal(button('Pair with phone')?.disabled, false))
    button('Pair with phone').click()
    await until(() => ok(button('I confirmed on my phone')))
    equal(scans, 1)
    equal(polls, 0)
    equal(phones.disabled, true)
    equal(button('Preview sync').disabled, true)
    button('I confirmed on my phone').click()
    await until(() => equal(button('Preview sync')?.disabled, false))
    equal(polls, 1)
    equal(phones.disabled, true)
  } finally {
    window.close()
  }
})

test('Booklane USB sync previews each scope and only applies explicitly chosen positions', async () => {
  const first = '00000000-0000-4000-8000-000000000001'
  const second = '00000000-0000-4000-8000-000000000002'
  const sha256 = 'b'.repeat(64)
  const code = 'a'.repeat(32)
  const savedKey = 'passalibre.reader-positions.v1'
  const saved = [
    { id: first, index: 3, sourceKey: sha256, scrollTop: 240 },
    { id: second, index: 4, sourceKey: sha256, scrollTop: 480 },
  ]
  const positions = saved.map(({ id, index }) => ({ id, sha256, section: index }))
  const storage = new Map([[savedKey, JSON.stringify(saved)]])
  const api = workspaceFixture([
    { id: first, title: 'Atlas', authors: [], importedAt: '2026-12-04T00:00:00.000Z' },
    { id: second, title: 'Island', authors: [], importedAt: '2026-12-04T00:00:00.000Z' },
  ])
  const booklane = await booklaneViewFixture(api)
  api.officialPlugins = async () => [{ ...booklane, installed: true, enabled: true }]
  api.discoverBooklane = async () => []
  api.endBooklaneWifi = async () => {}
  const previews = [], applied = [], discarded = []
  api.androidSyncDevices = async () => [{ serial: 'USB1', label: 'Test phone' }]
  api.previewBooklaneSync = async (serial, code, ids, positions) => {
    previews.push(structuredClone({ serial, code, ids, positions }))
    return { token: `preview-${previews.length}`, toDesktop: ids ? [] : [{ id: 3, title: 'Booklane only' }],
      toBooklane: ids?.length === 2 ? [{ id: 2, title: 'Island' }] : [], conflicts: [], progress: [
      { id: 1, title: 'Atlas', desktopBookId: first, desktopSection: 3, booklaneSection: 5, toDesktop: true, toBooklane: true },
      { id: 2, title: 'Island', desktopBookId: second, desktopSection: 4, toDesktop: false, toBooklane: true },
    ] }
  }
  api.discardBooklaneSync = async token => { discarded.push(token) }
  let syncState = 'running'
  api.booklaneSyncActivity = async () => ({ total: 3, current: 1, title: 'Island', phase: 'sending', state: syncState })
  api.controlBooklaneSync = async action => {
    ok(action === 'pause' || action === 'resume')
    syncState = action === 'pause' ? 'paused' : 'running'
  }
  let finishSync
  api.applyBooklaneSync = async (token, choices, copies) => {
    applied.push(structuredClone({ token, choices, copies }))
    await new Promise(resolve => { finishSync = resolve })
    return { received: 0, attached: 0, sent: 0, progressSent: 1, failures: [], desktopPositions: [
      { id: first, title: 'Atlas', sha256, section: 5, source: { sha256, section: 5 }, method: 'hash' },
    ] }
  }

  const window = await bootWorkspace(api, storage)
  const dialog = () => window.document.querySelector('.booklane-library-sync')
  const button = name => [...(dialog() ?? window.document).querySelectorAll('button')].find(item => item.textContent.trim() === name)
  async function click(name) {
    const action = await until(() => {
      const control = button(name)
      equal(control?.matches(':disabled'), false)
      return control
    })
    action.click()
  }
  function select(control, value) {
    control.value = value
    control.dispatchEvent(new window.Event('change', { bubbles: true }))
  }
  async function preview(scope, requestedScope = scope) {
    await click('Sync with Booklane…')
    const connectionControl = await until(() => {
      const control = dialog()?.querySelector('label select')
      equal(control?.value === 'wifi' || control?.value === 'usb', true)
      return control
    })
    if (connectionControl.value !== 'usb') select(connectionControl, 'usb')
    const scopeControl = await until(() => {
      const control = dialog()?.querySelector('select[data-dialog-focus]')
      equal([...control.options].some(option => option.value === requestedScope), true)
      return control
    })
    if (scopeControl.value !== requestedScope) select(scopeControl, requestedScope)
    await click('Refresh USB devices')
    const input = dialog().querySelector('input[type=password]')
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, code)
    input.dispatchEvent(new window.Event('input', { bubbles: true }))
    await click('Preview sync')
    await until(() => match(dialog().textContent, /Passalibre · Section 4Booklane · Section 6/))
    equal(input.value, '')
  }

  try {
    const tile = await until(() => {
      const element = window.document.querySelector('.book-tile')
      ok(element)
      return element
    })
    tile.click()
    await preview('current')
    deepEqual(previews[0], { serial: 'USB1', code, ids: [first], positions: [positions[0]] })
    equal(button('Apply sync').disabled, true)
    deepEqual(applied, [])
    await click('Close')

    await click('Select books')
    await until(() => equal(window.document.querySelectorAll('.book-tile.bulk-choice').length, 2))
    for (const book of window.document.querySelectorAll('.book-tile.bulk-choice')) book.click()
    await preview('selected')
    deepEqual(previews[1], { serial: 'USB1', code, ids: [first, second], positions })
    const progress = [...dialog().querySelectorAll('.booklane-sync-position select')]
    deepEqual(progress.map(control => control.value), ['', ''])
    deepEqual([...progress[1].options].map(option => option.value), ['', 'booklane'])
    const copy = dialog().querySelector('input[type=checkbox]')
    copy.click()
    await until(() => equal(progress[1].disabled, true))
    copy.click()
    await until(() => equal(progress[1].disabled, false))
    select(progress[0], 'desktop')
    select(progress[1], 'booklane')
    const advanced = [{ ...saved[0], scrollTop: 330 }, saved[1]]
    await click('Apply sync')
    await until(() => equal(dialog(), null))
    await until(() => ok(button('Sync with Booklane…')))
    await click('Booklane · Syncing 1/3')
    await until(() => match(window.document.querySelector('dialog[open]').textContent, /Sending Island/))
    ok(button('Stop'))
    await click('Pause')
    await until(() => ok(button('Booklane · Paused')))
    await click('Resume')
    await until(() => ok(button('Booklane · Syncing 1/3')))
    await click('Close')
    storage.set(savedKey, JSON.stringify(advanced))
    finishSync()
    await click('Booklane · Sync complete')
    await until(() => match(window.document.querySelector('dialog[open]').textContent,
      /Kept the Passalibre position that changed since the preview/))
    deepEqual(applied, [{ token: 'preview-2', choices: [{ id: 1, direction: 'desktop' }, { id: 2, direction: 'booklane' }], copies: [2] }])
    deepEqual(JSON.parse(storage.get(savedKey)), advanced)
    await click('Close')

    await preview('selected', 'library')
    deepEqual(previews[2], { serial: 'USB1', code, ids: undefined, positions })
    match(dialog().textContent, /Booklane only/)
    dialog().querySelector('input[type=checkbox]').click()
    await until(() => equal(button('Apply sync').disabled, true))
    select(dialog().querySelector('.booklane-sync-position select'), 'booklane')
    storage.set(savedKey, JSON.stringify([{ ...advanced[0], index: 10 }, advanced[1]]))
    await click('Apply sync')
    await until(() => match(dialog().textContent, /Desktop reading progress changed. Preview again./))
    equal(applied.length, 1)
    await click('Close')
    deepEqual(discarded, ['preview-1', 'preview-3'])
  } finally {
    window.close()
  }
})

test('the enabled Hardcover plugin connects explicitly and reuses metadata review', async () => {
  const comments = '<p><b>A Hardcover description.</b><img src="https://example.invalid/cover"></p>'
  const book = { id: '1', title: 'The Folio', authors: ['Ada Grove'], importedAt: '2026-01-01',
    additional: { comments, commentsFormat: 'text' } }
  const api = workspaceFixture([book])
  api.officialPlugins = async () => [{ id: 'hardcover', installed: true, enabled: true }]
  const calls = []
  const storage = new Map()
  let connected = false
  api.isMetadataPluginConnected = async id => { equal(id, 'hardcover'); return connected }
  api.connectMetadataPluginWithBrowser = async id => { calls.push(['connect', id]); connected = true }
  api.disconnectMetadataPlugin = async id => { calls.push(['disconnect', id]); connected = false }
  api.lookupBookMetadata = async request => { calls.push(['open-library', request]); return [] }
  api.lookupPluginMetadata = async (id, request) => {
    calls.push(['lookup', id, structuredClone(request)])
    if (!connected) throw new Error('Connect the plugin in Settings before searching.')
    return [{ title: book.title, authors: book.authors, additional: {
      comments, commentsFormat: 'html', identifiers: [{ type: 'hardcover', value: '42' }],
    } }]
  }
  api.editBook = async (id, metadata) => {
    calls.push(['edit', id, structuredClone(metadata)])
    return { ...await api.bookDetails(id), ...metadata }
  }
  const window = await bootWorkspace(api, storage)
  const query = selector => window.document.querySelector(selector)
  const button = name => [...window.document.querySelectorAll('button')].find(item => item.textContent.trim() === name)
  try {
    await until(() => ok(query('.book-tile')))
    query('.book-tile').click()
    await until(() => ok(button('Download metadata…')))
    button('Download metadata…').click()
    await until(() => ok(button('Search Open Library')))
    const source = query('.lookup-source select')
    source.value = 'hardcover'
    source.dispatchEvent(new window.Event('change', { bubbles: true }))
    await until(() => ok(button('Search Hardcover')))
    deepEqual(calls, [])
    button('Hardcover settings…').click()
    await until(() => equal(button('Sign in with Hardcover')?.disabled, false))
    equal(Boolean(query('input[type=password]')), false)
    button('Sign in with Hardcover').click()
    await until(() => ok(button('Disconnect')))
    button('Close').click()
    await until(() => equal(Boolean(button('Sign in again with Hardcover')), false))
    button('Search Hardcover').click()
    await until(() => equal(query('.download-description .book-comments b')?.textContent, 'A Hardcover description.'))
    equal(query('.download-description img'), null)
    const description = [...window.document.querySelectorAll('.download-fields label')]
      .find(label => label.querySelector('strong')?.textContent === 'Description').querySelector('input')
    equal(description.checked, false)
    description.click()
    equal(calls.length, 2)
    button('Apply selected changes').click()
    await until(() => equal(Boolean(query('.metadata-download')), false))
    deepEqual(calls, [['connect', 'hardcover'],
      ['lookup', 'hardcover', { kind: 'title', title: book.title, author: book.authors[0] }],
      ['edit', '1', { title: book.title, authors: book.authors, additional: {
        comments, commentsFormat: 'html', identifiers: [{ type: 'hardcover', value: '42' }],
      } }]])
  } finally {
    window.close()
  }
})

test('Hardcover reading status reviews before applying a direction and refreshes the local status after pull', async () => {
  const book = { id: '1', title: 'The Folio', authors: ['Ada Grove'], importedAt: '2026-01-01',
    readingStatus: 'reading', additional: { identifiers: [{ type: 'isbn', value: '9780140328721' }] } }
  const api = workspaceFixture([book])
  api.officialPlugins = async () => [{ id: 'hardcover', installed: true, enabled: true }]
  const calls = []
  let remoteStatus = 'finished'
  let authorized = true
  api.isMetadataPluginConnected = async id => {
    equal(id, 'hardcover')
    return true
  }
  api.isHardcoverReadingAuthorized = async () => authorized
  api.connectMetadataPluginWithBrowser = async (id, authorizeReading) => {
    calls.push(['authorize', id, authorizeReading])
    authorized = true
  }
  api.previewReadingSync = async (service, id) => {
    calls.push(['preview', service, id])
    if (!authorized) throw new Error('Authorize reading status sync in Hardcover settings first.')
    return { token: 'test-token', localStatus: book.readingStatus, remoteStatus, remoteTitle: 'Hardcover edition' }
  }
  api.applyReadingSync = async (service, token, direction) => {
    calls.push(['apply', service, token, direction])
    if (direction === 'pull') {
      book.readingStatus = remoteStatus
      return api.bookDetails(book.id)
    }
    return null
  }

  const window = await bootWorkspace(api)
  const query = selector => window.document.querySelector(selector)
  const button = (name, scope = window.document) => [...scope.querySelectorAll('button')]
    .find(item => item.textContent.trim() === name)
  const dialog = () => query('.hardcover-reading-sync')
  try {
    await until(() => ok(query('.book-tile')))
    query('.book-tile').click()
    await until(() => ok(button('Review Hardcover status…')))
    deepEqual(calls, [])
    button('Review Hardcover status…').click()
    await until(() => ok(button('Copy to Passalibre', dialog())))
    match(dialog().textContent, /Hardcover edition/)
    deepEqual([...dialog().querySelectorAll('dd')].map(node => node.textContent), ['Reading', 'Finished'])
    deepEqual(calls, [['preview', 'hardcover', '1']])
    button('Copy to Passalibre', dialog()).click()
    await until(() => equal(query('.reading-status select').value, 'finished'))
    await until(() => equal(Boolean(dialog()), false))
    deepEqual(calls.at(-1), ['apply', 'hardcover', 'test-token', 'pull'])

    remoteStatus = 'unsupported'
    button('Review Hardcover status…').click()
    await until(() => equal(button('Send to Hardcover', dialog())?.disabled, true))
    equal(button('Copy to Passalibre', dialog()).disabled, true)
    button('Close', dialog()).click()
    await until(() => equal(Boolean(dialog()), false))
    equal(calls.length, 3)

    remoteStatus = null
    button('Review Hardcover status…').click()
    await until(() => equal(button('Copy to Passalibre', dialog())?.disabled, true))
    button('Send to Hardcover', dialog()).click()
    await until(() => equal(Boolean(dialog()), false))
    deepEqual(calls.at(-1), ['apply', 'hardcover', 'test-token', 'push'])
    equal(query('.reading-status select').value, 'finished')

    authorized = false
    button('Review Hardcover status…').click()
    await until(() => ok(button('Hardcover settings…', dialog())))
    button('Hardcover settings…', dialog()).click()
    await until(() => equal(button('Authorize reading status sync')?.disabled, false))
    equal(authorized, false)
    button('Authorize reading status sync').click()
    await until(() => match(query('dialog[open] [role=status]')?.textContent ?? '', /Reading status access authorized/))
    deepEqual(calls.at(-1), ['authorize', 'hardcover', true])
  } finally {
    window.close()
  }
})

test('Hardcover settings start, cancel, and finish browser sign-in', async () => {
  const api = workspaceFixture()
  api.officialPlugins = async () => [{ id: 'hardcover', installed: true, enabled: true }]
  api.getNetworkProxy = async () => ({ mode: 'system' })
  api.isMetadataPluginConnected = async () => false
  let pending
  api.connectMetadataPluginWithBrowser = id => {
    equal(id, 'hardcover')
    pending = Promise.withResolvers()
    return pending.promise
  }
  api.cancelMetadataPluginSignIn = async id => {
    equal(id, 'hardcover')
    pending.reject(new Error('Hardcover sign-in was cancelled.'))
  }
  const window = await bootWorkspace(api)
  const button = name => [...window.document.querySelectorAll('button')].find(item => item.textContent.trim() === name)
  try {
    await until(() => ok(button('Plugins')))
    button('Plugins').click()
    await until(() => ok(button('Hardcover settings…')))
    button('Hardcover settings…').click()
    await until(() => equal(button('Sign in with Hardcover')?.disabled, false))
    button('Sign in with Hardcover').click()
    await until(() => ok(button('Cancel sign-in')))
    button('Cancel sign-in').click()
    await until(() => match(window.document.querySelector('[role=alert]')?.textContent ?? '', /sign-in was cancelled/))
    button('Sign in with Hardcover').click()
    await until(() => ok(button('Cancel sign-in')))
    pending.resolve()
    await until(() => ok(button('Disconnect')))
  } finally {
    window.close()
  }
})

test('manual imports ask which library entry to use and retain earlier import failures', async () => {
  const book = { id: '1', title: 'Mill Lane', authors: ['Ada Grove'], importedAt: '2026-12-04T00:00:00.000Z' }
  const api = workspaceFixture([book])
  api.importBooks = async () => ({
    imported: [], existing: [], failures: [{ name: 'broken.epub', reason: 'Could not read EPUB' }],
    duplicates: [{
      token: 'review-one', name: 'updated.epub', title: book.title, authors: book.authors,
      candidates: [{ id: book.id, recordId: 7, title: book.title, action: 'replace' }],
    }],
  })
  const decisions = []
  api.resolveImportDuplicate = async (...args) => {
    decisions.push(args)
    return { book, added: false }
  }

  const window = await bootWorkspace(api)
  const query = selector => window.document.querySelector(selector)
  const button = name => [...window.document.querySelectorAll('button')].find(item => item.textContent.trim() === name)
  try {
    await until(() => equal(button('Add books')?.getAttribute('aria-disabled'), 'false'))
    button('Add books').click()
    await until(() => ok(button('Import EPUBs…')))
    button('Import EPUBs…').click()
    await until(() => match(query('.import-review')?.textContent ?? '', /Possible duplicate EPUB/))
    equal(Boolean(button('Replace EPUB')), false)
    const entry = query('.import-review select')
    match(entry.options[1].textContent, /Record 7/)
    entry.value = book.id
    entry.dispatchEvent(new window.Event('change', { bubbles: true }))
    await until(() => ok(button('Replace EPUB')))
    button('Replace EPUB').click()
    await until(() => match(query('.status').textContent, /Replaced EPUB/))
    equal(Boolean(query('.import-review')), false)
    deepEqual(decisions, [['review-one', 'replace', book.id]])
    equal(button('View import failures').closest('footer')?.className, 'status')
    button('View import failures').click()
    await until(() => match(query('dialog[open]')?.textContent ?? '', /broken[.]epub/))
    equal(query('dialog[open]').closest('.status'), null)
  } finally {
    window.close()
  }
})

test('an old library shows backup instructions and disables import', async () => {
  const { legacyLibraryMessage } = require('../dist/desktop/shared/contracts.js')
  const window = await bootWorkspace({
    async workspace() { throw new Error(`Error invoking remote method 'workspace': Error: ${legacyLibraryMessage}`) },
  })
  try {
    await until(() => match(window.document.querySelector('.status').textContent, /rename the library folder to keep a backup/))
    const addBooks = window.document.querySelector('.import-actions .action-dropdown > button')
    equal(addBooks.getAttribute('aria-disabled'), 'true')
    addBooks.click()
    equal(window.document.querySelector('.action-dropdown-items'), null)
  } finally {
    window.close()
  }
})

test('moves several books to Trash, clears saved selections, and restores through paged Trash', async () => {
  const sample = (id, title) => ({ id, title, authors: ['Ada Grove'], importedAt: '2024-10-01T00:00:00.000Z', hasCover: false })
  const books = [sample('1', 'First Shelf'), sample('2', 'Second Shelf')]
  const trash = Array.from({ length: 100 }, (_, index) => sample(`old-${index}`, `Retired ${index}`))
  const api = workspaceFixture(books)
  const pending = Promise.withResolvers()
  const moves = []
  const restored = []
  const offsets = []
  api.trashPage = async offset => {
    offsets.push(offset)
    return { books: trash.slice(offset, offset + 100), total: trash.length }
  }
  api.moveBooksToTrash = async ids => {
    moves.push(Array.from(ids))
    if (moves.length === 1) return pending.promise
    trash.unshift(...books.splice(0, books.length))
    return { changed: ids.length, bookCount: books.length }
  }
  api.restoreBooks = async ids => {
    restored.push(Array.from(ids))
    for (const id of ids) {
      const [book] = trash.splice(trash.findIndex(book => book.id === id), 1)
      books.push(book)
    }
    return { changed: ids.length, bookCount: books.length }
  }
  const key = 'passalibre.workspace-tabs.v1'
  const storage = new Map([[key, JSON.stringify({ active: 0,
    tabs: [{ id: 0, name: 'All Books', query: '', selected: 'missing' }, { id: 1, name: 'Another tab', query: 'Shelf', selected: '1' }],
    closed: [{ id: 2, name: 'Closed tab', query: '', selected: '2' }],
  })]])
  const window = await bootWorkspace(api, storage)
  const query = selector => window.document.querySelector(selector)
  const cards = () => [...window.document.querySelectorAll('.book-tile')]
  const button = name => [...window.document.querySelectorAll('button')].find(item => item.textContent.trim() === name)
  const status = () => query('.status').textContent
  try {
    await until(() => {
      equal(cards().length, 2)
      equal(query('.inspector-empty')?.textContent, 'Select a book to see its details.')
    })
    button('Select books').click()
    await until(() => ok(button('Move to Trash')))
    cards().forEach(card => card.click())
    await until(() => equal(query('.selection-bar span').textContent, '2 selected'))
    button('Move to Trash').click()
    await until(() => equal(button('Move to Trash').disabled, true))
    button('Move to Trash').click()
    equal(moves.length, 1)
    pending.reject(new Error('Temporary problem'))
    await until(() => {
      equal(status(), 'Could not move the selected books to Trash.')
      equal(button('Move to Trash').disabled, false)
      equal(query('.selection-bar span').textContent, '2 selected')
    })
    button('Move to Trash').click()
    await until(() => {
      equal(status(), '2 books moved to Trash.')
      equal(cards().length, 0)
      const session = JSON.parse(storage.get(key))
      equal(session.tabs[1].selected, undefined)
      equal(session.closed[0].selected, undefined)
    })
    deepEqual(moves, [['1', '2'], ['1', '2']])
    button('Trash').click()
    await until(() => ok(button('Next page')))
    button('Next page').click()
    await until(() => equal(query('.trash-pagination span')?.textContent, '101–102 of 102'))
    equal(button('Next page').disabled, true)
    for (const box of window.document.querySelectorAll('.trash-books input')) box.click()
    await until(() => equal(button('Restore selected').disabled, false))
    button('Restore selected').click()
    await until(() => {
      equal(Boolean(button('Next page')), false)
      equal(query('main h1').textContent, 'Trash')
      equal(window.document.querySelectorAll('.trash-books li').length, 100)
    })
    deepEqual(offsets, [0, 100, 100, 0])
    for (const box of [...window.document.querySelectorAll('.trash-books input')].slice(0, 2)) box.click()
    await until(() => equal(button('Restore selected').disabled, false))
    button('Restore selected').click()
    await until(() => equal(window.document.querySelectorAll('.trash-books li').length, 98))
    deepEqual(restored, [['old-98', 'old-99'], ['1', '2']])
    button('Back to library').click()
    await until(() => {
      equal(query('main h1').textContent, 'All Books')
      ok(cards().some(card => card.textContent.includes('First Shelf')))
      equal(query('.home-nav small').textContent, '4')
    })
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
  const firstPageRequests = []
  const loadPage = api.bookPage
  api.bookPage = async (query, offset) => {
    if (offset === 0) firstPageRequests.push(query)
    return loadPage(query, offset)
  }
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
  const cards = (...names) => until(() => deepEqual(all('.book-tile > strong, .book-row > strong').map(card => card.textContent), names))
  const view = name => until(() => equal(query('[aria-label="Library view"] [aria-pressed="true"]')?.textContent, name))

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
    equal(firstPageRequests.filter(query => query === 'First').length, 1)
    equal(firstPageRequests.filter(query => query === 'Second').length, 1)
    click('List')
    await view('List')
    await cards('Second Shelf')
    await until(() => equal(query('.book-row')?.getAttribute('aria-pressed'), 'true'))
    equal(query('.inspector h2')?.textContent, 'Second Shelf')
    equal(query('input[type=search]').value, 'Second')
    query('.tab-actions').open = true
    click('Rename tab')
    await until(() => ok(query('input[name=name]')))
    click('All Books', '[role=tab]')
    await active('All Books')
    await view('Covers')
    query('.tab-actions').open = true
    equal(query('input[name=name]'), null)
    click('Library 1', '[role=tab]')
    await active('Library 1')
    query('.tab-actions').open = true
    click('Duplicate tab')
    await tabs('All Books', 'Library 1', 'Library 1 copy')
    await view('List')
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
    await view('List')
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
    api.importBooks = async () => {
      const imported = { ...books[0], id: '3', title: 'First Import' }
      books.push(imported)
      return { imported: [imported], existing: [], failures: [] }
    }
    click('Add books')
    await until(() => ok([...window.document.querySelectorAll('button')].find(button => button.textContent === 'Import EPUBs…')))
    click('Import EPUBs…')
    await cards('First Shelf', 'Second Shelf', 'First Import')
    search('First')
    await cards('First Shelf', 'First Import')
  } finally {
    window.close()
  }
})


test('large workspace grids request bounded pages and keep selection across virtual scroll', async () => {
  const books = Array.from({ length: 1000 }, (_, index) => ({
    id: String(index + 1), title: `Volume ${index + 1}`, authors: ['Ada Grove'],
    importedAt: '2026-11-30T00:00:00.000Z', hasCover: false,
  }))
  const requested = []
  const api = workspaceFixture(books)
  const page = api.bookPage
  api.bookPage = async (query, offset) => {
    requested.push(offset)
    return page(query, offset)
  }
  const window = await bootWorkspace(api)
  const { document } = window
  try {
    const tile = await until(() => {
      const button = document.querySelector('[data-index="0"] button')
      ok(button)
      return button
    })
    const cards = () => document.querySelectorAll('.book-grid li').length
    ok(cards() < 50)
    tile.click()
    await until(() => equal(document.querySelector('.inspector h2')?.textContent, 'Volume 1'))

    tile.focus()
    const panel = document.querySelector('main')
    panel.scrollTop = 25000
    panel.dispatchEvent(new window.Event('scroll'))
    await until(() => ok([...document.querySelectorAll('.book-grid li')]
      .some(item => Number(item.dataset.index) > 300 && item.querySelector('button'))))
    equal(document.activeElement, tile)
    tile.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    await until(() => equal(document.activeElement.closest('li')?.dataset.index, '999'))
    ok(requested.includes(900))
    ok(cards() < 50)
    equal(document.querySelector('[data-index="0"]'), null)
    equal(document.querySelector('.inspector h2')?.textContent, 'Volume 1')
  } finally {
    window.close()
  }
})


test('cover cache respects byte and entry limits and evicts least recently used covers', () => {
  const { CoverCache } = require('../dist/desktop/desktop/cover-cache.js')
  const cache = new CoverCache(10, 2)
  const cover = length => ({ bytes: new Uint8Array(length), mime: 'image/png' })
  cache.set('old', cover(4))
  cache.set('new', cover(4))
  ok(cache.get('old'))
  cache.set('last', cover(4))
  equal(cache.get('new'), undefined)
  cache.set('oversized', cover(11))
  equal(cache.get('oversized'), undefined)
  ok(cache.get('old'))
  cache.set('full', cover(10))
  equal(cache.get('last'), undefined)
  equal(cache.get('old'), undefined)
  equal(cache.get('full').bytes.byteLength, 10)
  const entryCap = new CoverCache(100, 1)
  entryCap.set('first', cover(1))
  entryCap.set('second', cover(1))
  equal(entryCap.get('first'), undefined)
})

test('applies and clears declarative theme colors without resetting the grid', async () => {
  const api = workspaceFixture()
  const load = api.workspace
  const updated = []
  api.workspace = async () => ({
    ...await load(), themeId: 'examples.lamp-lit.theme',
    themes: [
      { id: 'passalibre.light', name: 'Parchment', appearance: 'light', accent: '#1b624c' },
      { id: 'examples.lamp-lit.theme', name: 'Lamp-lit Library', appearance: 'dark', accent: '#e3b780', colors: { bg: '#211c19' } },
    ],
  })
  api.setTheme = async id => { updated.push(id) }
  const window = await bootWorkspace(api)
  const { document } = window
  try {
    const app = await until(() => {
      const node = document.querySelector('.app')
      equal(node?.dataset.theme, 'dark')
      return node
    })
    equal(app.style.getPropertyValue('--bg'), '#211c19')
    const select = document.getElementById('theme')
    select.value = 'passalibre.light'
    select.dispatchEvent(new window.Event('change', { bubbles: true }))
    await until(() => equal(app.dataset.theme, 'light'))
    equal(app.style.getPropertyValue('--bg'), '')
    equal(document.querySelector('.workspace h1')?.textContent, 'All Books')
    deepEqual(updated, ['passalibre.light'])
  } finally {
    window.close()
  }
})

test('theme protocol serves only known stylesheet and image routes', async () => {
  const { serveTheme } = require('../dist/desktop/desktop/theme-protocol.js')
  const requests = []
  const handler = serveTheme(async (id, asset) => {
    requests.push([id, asset])
    if (id !== 'examples.lamp-lit.theme') return null
    return { bytes: new Uint8Array([65]), mime: asset ? 'image/png' : 'text/css; charset=utf-8' }
  })
  const origin = 'passalibre-theme://theme'
  const css = await handler(new Request(`${origin}/examples.lamp-lit.theme/style.css`))
  equal(css.headers.get('Content-Type'), 'text/css; charset=utf-8')
  equal(css.headers.get('X-Content-Type-Options'), 'nosniff')
  equal(css.headers.get('Cache-Control'), 'no-store')
  const image = await handler(new Request(`${origin}/examples.lamp-lit.theme/assets/paper.png`))
  equal(image.headers.get('Content-Type'), 'image/png')
  for (const url of [
    `${origin}/examples.lamp-lit.theme/assets/%2fsecret.png`,
    `${origin}/examples.lamp-lit.theme/assets/photo.svg`,
    `${origin}/examples.lamp-lit.theme/style.css?path=other`,
    'passalibre-theme://other/examples.lamp-lit.theme/style.css',
  ]) equal((await handler(new Request(url))).status, 404)
  equal((await handler(new Request(`${origin}/examples.lamp-lit.theme/style.css`, { method: 'POST' }))).status, 404)
  deepEqual(requests, [
    ['examples.lamp-lit.theme', undefined],
    ['examples.lamp-lit.theme', 'paper.png'],
  ])
})

async function bootOneDriveWorkspace(api) {
  const payload = JSON.parse(await readFile(join(__dirname, '../release/plugins/onedrive.passalibre-plugin.json'), 'utf8'))
  api.officialPlugins = async () => [{ id: 'onedrive', installed: true, enabled: true,
    version: payload.version, view: payload.view }]
  api.pluginCall = (id, action, args) => {
    equal(id, 'onedrive')
    return api['oneDrive' + action[0].toUpperCase() + action.slice(1)](...args)
  }
  return bootWorkspace(api, new Map(), payload.modules['ui.js'])
}

test('selecting a OneDrive folder closes the dialog and the status bar reopens the review', async () => {
  const api = workspaceFixture()
  const preview = Promise.withResolvers()
  const copy = Promise.withResolvers()
  api.oneDriveCopyProgress = async () => ({ total: 14, copied: 5, existing: 1, skipped: 1, failed: 0 })

  api.oneDriveIsConnected = async () => false
  api.oneDriveStatus = async () => ({ current: null, history: [] })
  api.oneDriveConnect = async () => {}
  api.oneDriveFolders = async parent => parent ? [] : [{ id: 'collection', name: 'Books' }]
  api.oneDrivePreview = id => {
    equal(id, 'collection')
    return preview.promise
  }
  api.oneDriveScanProgress = async () => ({ phase: 'scanning', foldersScanned: 5, filesFound: 14 })
  api.oneDriveCopyLocally = async token => {
    equal(token, 'review')
    return copy.promise
  }
  const window = await bootOneDriveWorkspace(api)
  const button = text => [...window.document.querySelectorAll('button')].find(item => item.textContent.trim() === text)
  async function click(text) {
    const control = await until(() => {
      const item = button(text)
      equal(item?.disabled, false)
      return item
    })
    control.click()
  }
  try {
    await click('Plugins')
    await click('OneDrive library…')
    await click('Sign in to OneDrive')
    await click('Books')
    await click('Select this folder')
    await until(() => {
      equal(window.document.querySelector('dialog[open]'), null)
      match(window.document.querySelector('footer .status-plugins .status-item')?.textContent ?? '', /5 folders scanned.*14 files found/)
    })
    preview.resolve({ token: 'review', folder: 'Books', calibre: true, remoteFiles: 14,
      localFiles: 1, skipped: 0, possibleMatches: [] })
    await click('OneDrive · Ready to review')
    await until(() => match(window.document.querySelector('dialog[open]')?.textContent ?? '', /Review the merge/))
    equal(button('Copy to OneDrive'), undefined)
    await click('Copy')
    await until(() => equal(window.document.querySelector('dialog[open]'), null))
    await click('OneDrive · 7 / 14 files processed')
    await until(() => {
      const progress = window.document.querySelector('dialog[open] progress[aria-label="OneDrive copy progress"]')
      equal(progress?.value, 7)
      equal(progress?.max, 14)
    })
    await click('Hide')
    copy.resolve({ books: 1, files: 1, folder: 'your Passalibre library' })
    await click('OneDrive · Copy complete')
    await until(() => match(window.document.querySelector('dialog[open]')?.textContent ?? '', /Copy complete/))
  } finally {
    preview.resolve()
    copy.resolve()
    window.close()
  }
})

test('OneDrive restores a paused job and offers resume and local library backup', async () => {
  const api = workspaceFixture()
  api.oneDriveIsConnected = async () => true
  api.oneDriveFolders = async () => []
  const failure = { file: 'Example.epub', stage: 'download', reason: 'Connection interrupted' }
  const job = { id: 'job-id', folder: 'Cloud Books', state: 'paused', total: 2, copied: 1,
    existing: 0, skipped: 0, failed: 1, failures: [failure], startedAt: '2026-12-14', updatedAt: '2026-12-14' }
  let resumed = false
  api.oneDriveStatus = async () => resumed
    ? { current: null, history: [{ ...job, state: 'completed', copied: 2, failed: 0, failures: [] }] }
    : { current: job, history: [] }
  api.oneDriveResumeCopy = async () => {
    resumed = true
    return { books: 2, files: 2, folder: 'Passalibre' }
  }
  let backup = null
  api.oneDriveBackupStatus = async () => backup
  api.oneDriveBackup = async () => (backup = { state: 'running', total: 2, processed: 1, uploaded: 1, reused: 0,
    currentFile: 'books/Author/Title/book.epub' })
  api.oneDrivePauseBackup = async () => { backup = { ...backup, state: 'paused' } }
  api.oneDriveResumeBackup = async () => (backup = { ...backup, state: 'completed', processed: 2, uploaded: 1, reused: 1 })
  const window = await bootOneDriveWorkspace(api)
  async function click(text) {
    const control = await until(() => {
      const match = [...window.document.querySelectorAll('button')].find(item => item.textContent.trim() === text)
      equal(match?.disabled, false)
      return match
    })
    control.click()
  }
  try {
    await click('OneDrive · Copy can be resumed')
    const dialog = () => window.document.querySelector('dialog[open]')
    await until(() => match(dialog()?.textContent ?? '', /Example\.epub.*Download.*Connection interrupted/))
    await click('Resume copy')
    await click('OneDrive · Copy complete')
    await click('Back up local library to OneDrive')
    await until(() => match(dialog()?.textContent ?? '', /books\/Author\/Title\/book\.epub/))
    await click('Hide')
    await until(() => equal(dialog(), null))
    await click('OneDrive backup · 1 / 2 files')
    await click('Pause')
    await click('Resume backup')
    await until(() => match(dialog()?.textContent ?? '', /2 \/ 2 files verified/))
  } finally {
    window.close()
  }
})

test('Library Health reviews editions, dismisses findings and previews a bulk correction before saving', async t => {
  const { mkdtemp, rm } = require('node:fs/promises')
  const { tmpdir } = require('node:os')
  const { LibraryClient } = require('../dist/desktop/desktop/library-client.js')
  const folder = await mkdtemp(join(tmpdir(), 'health-renderer-'))
  const client = new LibraryClient(folder)
  t.after(async () => { await client.stop(); await rm(folder, { recursive: true, force: true }) })
  const books = []
  for (const publisher of ['East', 'West']) books.push(await client.call('createBook', {
    title: 'Two editions', authors: ['Ada Grove'], additional: { publisher },
  }))
  const api = workspaceFixture(books)
  for (const method of ['bookDetails', 'healthStatus', 'scanHealth', 'healthReport', 'dismissHealth', 'editBooks']) {
    api[method] = (...args) => client.call(method, ...args)
  }
  const window = await bootWorkspace(api)
  t.after(() => window.close())
  const { document } = window
  window.HTMLElement.prototype.scrollTo = () => {}
  const click = async name => {
    const button = await until(() => {
      const element = [...document.querySelectorAll('button')].find(b => b.textContent === name && !b.disabled)
      ok(element, 'Expected ' + name)
      return element
    })
    button.click()
    await setTimeout(20)
  }
  await click('Health')
  await click('Duplicates1')
  await click('Review')
  await click('Close review')
  await click('Compare & merge…')
  await until(() => equal(document.querySelectorAll('.health-comparison').length, 2))
  await click('Cancel')
  equal((await api.healthReport()).books.length, 2)
  await click('Dismiss')
  await click('Dismissed (1)')
  await click('Restore')
  await click('Show active')
  await click('Metadata4')
  const select = document.querySelector('.health-tools select')
  select.value = 'missing-language'
  select.dispatchEvent(new window.Event('change', { bubbles: true }))
  await until(() => equal(document.querySelectorAll('.health-book').length, 2))
  await click('Select page')
  await click('Fix selected (2)…')
  const input = document.querySelector('.metadata-editor input')
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'fr')
  input.dispatchEvent(new window.Event('input', { bubbles: true }))
  await click('Preview changes')
  await until(() => equal(document.querySelectorAll('.health-preview div').length, 2))
  equal((await api.bookDetails(books[0].id)).additional.languages, undefined)
  await click('Apply to selected books')
  await until(() => equal(document.querySelectorAll('.health-book').length, 0))
  for (const book of books) deepEqual((await api.bookDetails(book.id)).additional.languages, ['fr'])
})
