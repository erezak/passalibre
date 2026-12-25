const { test } = require('node:test')
const { deepEqual, equal, match, ok } = require('node:assert/strict')
const { copyFile, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } = require('node:fs/promises')
const { dirname, join, relative, resolve, sep } = require('node:path')
const { tmpdir } = require('node:os')
const { createServer } = require('node:net')
const { DatabaseSync } = require('node:sqlite')
const { _electron: electron } = require('playwright-core')
const { makeEpub } = require('./fixtures.cjs')
const { Catalog, bookStoragePath } = require('../dist/desktop/library/catalog.js')

const root = resolve(__dirname, '..')

async function launchDesktop(profile) {
  const executablePath = process.env.PASSALIBRE_TEST_EXECUTABLE || require('electron')
  const args = process.env.PASSALIBRE_TEST_EXECUTABLE ? [] : [root]
  if (process.env.PASSALIBRE_TEST_HEADLESS === '1') args.push('--ozone-platform=headless')
  args.push(`--user-data-dir=${profile}`)
  const app = await electron.launch({ executablePath, args, timeout: 20_000 })
  if (process.env.PASSALIBRE_RUNTIME_EVIDENCE) {
    try {
      const versions = await app.evaluate(() => process.versions)
      await writeFile(process.env.PASSALIBRE_RUNTIME_EVIDENCE, JSON.stringify(versions, null, 2) + '\n')
    } catch (error) {
      await app.close()
      throw error
    }
  }
  return app
}

async function installOfficialPlugin(app, settings, id, name) {
  const path = join(root, 'release', 'plugins', id + '.passalibre-plugin.json')
  await app.evaluate(({ dialog }, file) => {
    const original = dialog.showOpenDialog
    dialog.showOpenDialog = async (owner, options) => {
      if (options.title !== 'Install official plugin') return original(owner, options)
      dialog.showOpenDialog = original
      return { canceled: false, filePaths: [file] }
    }
  }, path)
  await settings.getByRole('button', { name: 'Install official plugin from file…' }).click()
  await settings.getByRole('button', { name: 'Disable ' + name, exact: true }).waitFor()
}

async function openCompactBookActions(view) {
  const options = view.locator('.compact-more')
  const summary = options.locator(':scope > summary')
  await summary.waitFor()
  if (await options.getAttribute('open') === null) {
    await summary.click()
  }
}

test('metadata lookup fits a zoomed window and its saved proxy handles the connection test', { timeout: 60_000 }, async t => {
  const folder = await mkdtemp(join(tmpdir(), 'passalibre-proxy-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const profile = join(folder, 'profile')
  const catalog = await Catalog.open(join(profile, 'library'))
  catalog.createBook({ title: 'The Dragon Reborn', authors: ['Robert Jordan'] })
  catalog.close()
  const attempts = []
  const proxy = createServer(socket => {
    socket.on('error', () => {})
    let request = ''
    socket.on('data', data => {
      request += data.toString('ascii')
      const end = request.indexOf('\r\n')
      if (end < 0) return
      attempts.push(request.slice(0, end))
      socket.removeAllListeners('data')
      socket.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n')
    })
  })
  await new Promise((resolveProxy, reject) => proxy.once('error', reject).listen(0, '127.0.0.1', resolveProxy))
  t.after(() => new Promise(resolveProxy => proxy.close(resolveProxy)))
  const address = `http://127.0.0.1:${proxy.address().port}`
  let app = await launchDesktop(profile)
  try {
    const page = await app.firstWindow()
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0]
      win.setSize(720, 540)
      win.webContents.setZoomFactor(1.4)
    })
    await page.getByRole('button', { name: /The Dragon Reborn Robert Jordan/ }).click()
    await openCompactBookActions(page)
    const opener = page.getByRole('button', { name: 'Download metadata…', exact: true })
    await opener.click()
    const lookup = page.getByRole('dialog', { name: 'Download metadata' })
    await lookup.waitFor()
    equal(await lookup.getByLabel('ISBN', { exact: true }).isVisible(), true)
    equal(await lookup.getByRole('textbox', { name: 'Title', exact: true }).isVisible(), true)
    const bounds = await lookup.evaluate(dialog => {
      const rect = dialog.getBoundingClientRect()
      const cancel = dialog.querySelector('footer button').getBoundingClientRect()
      return { fits: rect.left >= 0 && rect.right <= innerWidth + 1 && rect.top >= 0 && rect.bottom <= innerHeight + 1,
        actionsFit: cancel.left >= rect.left && cancel.right <= rect.right && cancel.bottom <= rect.bottom }
    })
    deepEqual(bounds, { fits: true, actionsFit: true })
    await page.keyboard.press('Escape')
    await lookup.waitFor({ state: 'detached' })
    equal(await opener.evaluate(button => button === document.activeElement), true)
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
    await settings.getByRole('combobox').selectOption('custom')
    await settings.getByRole('textbox', { name: 'Proxy address' }).fill(address)
    await settings.getByRole('button', { name: 'Save changes' }).click()
    await settings.getByText('Proxy settings saved.').waitFor()
    const route = await app.evaluate(({ session }) => session.defaultSession.resolveProxy('https://example.invalid/'))
    equal(route, 'PROXY ' + address.replace('http://', ''))
    await settings.getByRole('button', { name: 'Test connection' }).click()
    await settings.getByRole('alert').waitFor()
    ok(attempts.some(attempt => /^CONNECT openlibrary\.org:443 HTTP\/1\.[01]$/i.test(attempt)))
    equal(await settings.getByRole('button', { name: 'Install official plugin from file…' }).count(), 0)
    await settings.getByRole('button', { name: 'Close' }).click()
    const pluginsButton = page.getByRole('button', { name: 'Plugins', exact: true })
    await pluginsButton.click()
    const plugins = page.getByRole('dialog', { name: 'Plugins', exact: true })
    await plugins.getByRole('listitem').last().waitFor()
    equal(await plugins.getByRole('listitem').count(), 7)
    await installOfficialPlugin(app, plugins, 'google-books', 'Google Books')
    await installOfficialPlugin(app, plugins, 'hardcover', 'Hardcover')
    await plugins.getByRole('button', { name: 'Hardcover settings…' }).click()
    const plugin = page.getByRole('dialog', { name: 'Hardcover', exact: true })
    await plugin.getByRole('button', { name: 'Sign in with Hardcover', exact: true }).waitFor()
    equal(await plugin.getByLabel('API token', { exact: true }).count(), 0)
    await plugin.getByText('Disconnected', { exact: true }).waitFor()
    await plugin.getByRole('button', { name: 'Close' }).click()
    await plugins.getByRole('button', { name: 'Close' }).click()
    equal(await pluginsButton.evaluate(button => button === document.activeElement), true)
    const grouping = page.getByRole('combobox', { name: 'Group books' })
    await grouping.selectOption('plugin:hardcover')
    await page.getByRole('heading', { name: 'Unassigned', exact: true }).waitFor()
    await grouping.selectOption('reading-status')
    await page.getByRole('heading', { name: 'No read status', exact: true }).waitFor()
    await grouping.selectOption('author')
    await page.getByRole('heading', { name: 'Robert Jordan', exact: true }).waitFor()
    equal(await page.getByRole('button', { name: 'Edit series order', exact: true }).count(), 0)
    await grouping.selectOption('none')
    const tile = page.getByRole('button', { name: /The Dragon Reborn Robert Jordan/ })
    await tile.dblclick()
    const bookDetails = page.getByRole('dialog', { name: 'Book details' })
    await bookDetails.getByRole('button', { name: 'Download cover…' }).click()
    const cover = page.getByRole('dialog', { name: 'Download cover' })
    await cover.getByRole('button', { name: 'Search for covers' }).click()
    await cover.getByText(/Google Books could not be reached/).waitFor()
    ok(attempts.some(attempt => /^CONNECT www\.googleapis\.com:443 HTTP\/1\.[01]$/i.test(attempt)))
    await page.keyboard.press('Escape')
    await cover.waitFor({ state: 'detached' })
    await bookDetails.getByRole('button', { name: 'Close details' }).click()
    await app.close()
    app = await launchDesktop(profile)
    const reopened = await app.firstWindow()
    await reopened.getByRole('button', { name: 'Settings', exact: true }).click()
    const persisted = reopened.getByRole('dialog', { name: 'Settings', exact: true })
    const proxyAddress = persisted.getByRole('textbox', { name: 'Proxy address' })
    await proxyAddress.waitFor()
    equal(await proxyAddress.inputValue(), address)
  } finally {
    await app.close()
  }
})

async function captureNextOpen(app) {
  await app.evaluate(({ shell }) => {
    globalThis.passalibreOpened = new Promise(resolveOpened => {
      shell.openPath = async file => {
        resolveOpened(file)
        return ''
      }
    })
  })
}

test('converts an EPUB to an attached PDF and bulk-edits two books', { timeout: 75_000 }, async t => {
  const folder = await mkdtemp(join(tmpdir(), 'passalibre-convert-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const profile = join(folder, 'profile')
  const library = join(profile, 'library')
  const epub = join(folder, 'book.epub')
  await makeEpub(epub)
  const catalog = await Catalog.open(library)
  const { imported: [book] } = await catalog.importBooks([epub])
  const second = catalog.createBook({ title: 'A companion', authors: ['A. Writer'] })
  catalog.close()
  const app = await launchDesktop(profile)
  try {
    const page = await app.firstWindow()
    const firstTile = page.getByRole('button', { name: /The Evergreen Door Ada Grove/ })
    const secondTile = page.getByRole('button', { name: /A companion A. Writer/ })
    await firstTile.dblclick()
    const details = page.getByRole('dialog', { name: 'Book details' })
    await details.getByRole('button', { name: 'Convert…' }).click()
    await page.getByRole('dialog', { name: 'Convert EPUB to PDF' }).getByRole('button', { name: 'Create PDF' }).click()
    await details.getByRole('button', { name: 'Open PDF' }).waitFor()
    await details.getByRole('button', { name: 'Close details' }).click()
    await page.getByRole('button', { name: 'Select books' }).click()
    await firstTile.click()
    await secondTile.click()
    await page.getByRole('button', { name: 'Edit selected metadata…' }).click()
    const bulk = page.getByRole('dialog', { name: 'Edit selected metadata' })
    await bulk.getByLabel('Publisher', { exact: true }).fill('Forest Press')
    await bulk.getByRole('button', { name: 'Apply to selected books' }).click()
    await page.getByText('Updated 2 books.', { exact: true }).waitFor()
  } finally {
    await app.close()
  }
  const reopened = await Catalog.open(library)
  try {
    const pdf = await readFile(await reopened.original(book.id, 'pdf'))
    match(pdf.subarray(0, 16).toString(), /^%PDF-/)
    ok(pdf.length > 1_000)
    deepEqual(await readFile(await reopened.original(book.id, 'epub')), await readFile(epub))
    for (const id of [book.id, second.id]) equal(reopened.bookDetails(id).additional.publisher, 'Forest Press')
  } finally {
    reopened.close()
  }
})

test('opens a saved filtered view after restarting Electron', { timeout: 90_000 }, async t => {
  const profile = await mkdtemp(join(tmpdir(), 'passalibre-views-'))
  t.after(() => rm(profile, { recursive: true, force: true }))
  const catalog = await Catalog.open(join(profile, 'library'))
  try {
    catalog.createBook({ title: 'Harbor Atlas', authors: ['Iona Bell'], additional: { tags: ['Sea'], series: 'Coastal Maps', seriesIndex: 2 } })
    catalog.createBook({ title: 'Field Atlas', authors: ['Iona Bell'], additional: { tags: ['Land'] } })
    catalog.createBook({ title: 'After the Tide', authors: ['Iona Bell'], additional: { tags: ['Sea'], series: 'Coastal Maps', seriesIndex: 2.5 } })
  } finally {
    catalog.close()
  }

  async function visit(action) {
    const app = await launchDesktop(profile)
    try { await action(await app.firstWindow()) } finally { await app.close() }
  }
  const expectOnlyHarbor = async page => {
    await page.getByRole('button', { name: /Harbor Atlas Iona Bell/ }).waitFor()
    equal(await page.getByRole('list', { name: 'Books' }).locator('li[data-index] button').count(), 1)
  }
  await visit(async page => {
    await page.getByRole('searchbox', { name: 'Search library' }).fill('Atlas')
    await page.getByRole('button', { name: 'Filters…', exact: true }).click()
    const filters = page.getByRole('dialog', { name: 'Filter library' })
    await filters.getByRole('button', { name: 'Browse tags' }).click()
    await filters.getByRole('searchbox', { name: 'Find tags' }).fill('se')
    await filters.getByRole('button', { name: 'Sea 2 books' }).click()
    equal(await filters.getByLabel('Tag', { exact: true }).inputValue(), 'Sea')
    await filters.getByRole('button', { name: 'Apply filters' }).click()
    await page.getByRole('combobox', { name: 'Group books' }).selectOption('series')
    await page.getByRole('heading', { name: 'Coastal Maps', exact: true }).waitFor()
    await expectOnlyHarbor(page)

    await page.getByRole('button', { name: 'Edit series order', exact: true }).click()
    const order = page.getByRole('dialog', { name: 'Edit series order' })
    equal(await order.getByRole('textbox', { name: 'New number for After the Tide' }).inputValue(), '2.5')
    await order.getByRole('checkbox', { name: 'Renumber consecutively from 1' }).check()
    await order.getByRole('button', { name: 'Move After the Tide up', exact: true }).click()
    await order.getByText('After the Tide moved to position 1 of 2.', { exact: true }).waitFor()
    await order.getByRole('button', { name: 'Save series order', exact: true }).click()
    await order.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Edit series order', exact: true }).click()
    equal(await order.getByRole('textbox', { name: 'New number for After the Tide' }).inputValue(), '1')
    await order.getByRole('button', { name: 'Cancel', exact: true }).click()
    await page.getByRole('button', { name: 'List', exact: true }).click()
    await page.getByRole('combobox', { name: 'Sort books' }).selectOption('title-desc')
    await expectOnlyHarbor(page)
    await page.getByRole('button', { name: 'Saved views…' }).click()
    const saved = page.getByRole('dialog', { name: 'Saved views' })
    await saved.getByLabel('View name').fill('Sea atlases')
    await saved.getByRole('button', { name: 'Save current view' }).click()
    await saved.getByRole('button', { name: 'Open Sea atlases' }).waitFor()
    await saved.getByRole('button', { name: 'Close', exact: true }).click()
    await page.getByRole('button', { name: 'New tab' }).click()
    await page.getByRole('tab', { name: 'Library 1', selected: true }).waitFor()
  })
  await visit(async page => {
    await page.getByRole('tab', { name: 'Library 1', selected: true }).waitFor()
    equal(await page.getByRole('combobox', { name: 'Group books' }).inputValue(), 'none')
    await page.getByRole('tab', { name: 'All Books', exact: true }).click()
    await page.getByRole('button', { name: 'Covers', exact: true }).click()
    await page.getByRole('heading', { name: 'Coastal Maps', exact: true }).waitFor()
    await page.getByRole('tab', { name: 'Library 1', exact: true }).click()
    await page.getByRole('button', { name: 'Saved views…' }).click()
    const saved = page.getByRole('dialog', { name: 'Saved views' })
    await saved.getByRole('button', { name: 'Open Sea atlases' }).click()
    await page.getByRole('tab', { name: 'Sea atlases', selected: true }).waitFor()
    await expectOnlyHarbor(page)
    equal(await page.getByRole('searchbox', { name: 'Search library' }).inputValue(), 'Atlas')
    equal(await page.getByRole('button', { name: 'List', exact: true }).getAttribute('aria-pressed'), 'true')
    equal(await page.getByRole('combobox', { name: 'Sort books' }).inputValue(), 'title-desc')
    await page.getByRole('button', { name: 'Saved views…' }).click()
    await saved.getByRole('button', { name: 'Remove Sea atlases' }).click()
    await saved.getByText('No saved views yet.').waitFor()
    await saved.getByRole('button', { name: 'Close', exact: true }).click()
    await page.getByRole('tab', { name: 'Sea atlases', selected: true }).waitFor()
    await expectOnlyHarbor(page)
  })
})

test('exports an EPUB with catalog edits and keeps the original copy intact', { timeout: 90_000 }, async t => {
  const folder = await mkdtemp(join(tmpdir(), 'passalibre-updated-epub-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const profile = join(folder, 'profile')
  const source = join(folder, 'original.epub')
  const updated = join(folder, 'updated.epub')
  const unchanged = join(folder, 'unchanged.epub')
  const coverPath = join(folder, 'cover.png')
  const cover = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAAECAIAAADETxJQAAAAF0lEQVR4nGM0yHBjYGBgYGBgYoABbCwAIaYA5gSNDtkAAAAASUVORK5CYII=', 'base64')
  await makeEpub(source)
  await writeFile(coverPath, cover)
  const catalog = await Catalog.open(join(profile, 'library'))
  let managed
  try {
    const { imported: [book] } = await catalog.importBooks([source])
    catalog.editBook(book.id, { title: 'The revised door', authors: ['Ada Grove'],
      additional: { series: 'Forest tales', seriesIndex: 2, comments: 'An updated description.' } })
    await catalog.setBookCover(book.id, coverPath)
    managed = await catalog.original(book.id, 'epub')
  } finally {
    catalog.close()
  }
  const app = await launchDesktop(profile)
  try {
    await app.evaluate(({ dialog }, paths) => {
      dialog.showSaveDialog = async (_, options) => {
        globalThis.passalibreSaveOptions = options
        const filePath = paths.shift()
        return { canceled: false, filePath }
      }
    }, [updated, unchanged])
    const page = await app.firstWindow()
    await page.getByRole('button', { name: /The revised door Ada Grove/ }).dblclick()
    const details = page.getByRole('dialog', { name: 'Book details' })
    await details.getByText('Manage files', { exact: true }).click()
    await details.getByRole('button', { name: 'Export updated EPUB…' }).click()
    await details.getByText('Updated EPUB exported.', { exact: true }).waitFor()
    equal((await app.evaluate(() => globalThis.passalibreSaveOptions)).defaultPath, 'The revised door - updated.epub')
    await details.getByRole('button', { name: 'Save EPUB copy…' }).click()
    await details.getByText('EPUB copy saved.', { exact: true }).waitFor()
  } finally {
    await app.close()
  }
  const original = await readFile(source)
  deepEqual(await readFile(managed), original)
  deepEqual(await readFile(unchanged), original)
  const reopened = await Catalog.open(join(folder, 'export-check'))
  try {
    const { imported: [book] } = await reopened.importBooks([updated])
    equal(book.title, 'The revised door')
    equal(reopened.bookDetails(book.id).additional.series, 'Forest tales')
    equal(reopened.bookDetails(book.id).additional.comments, 'An updated description.')
    deepEqual(Buffer.from(reopened.cover(book.id).bytes), cover)
    const chapter = await reopened.readEpubChapter(book.id, 0)
    ok(chapter.blocks.some(block => block.includes('The library door opened.')))
  } finally {
    reopened.close()
  }
})

test('desktop imports, edits, reopens and replaces an EPUB', { timeout: 90_000 }, async t => {
  const folder = await mkdtemp(join(tmpdir(), 'passalibre-desktop-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const profile = join(folder, 'profile')
  const extensions = join(profile, 'library', 'extensions')
  await mkdir(extensions, { recursive: true })
  await copyFile(join(root, 'examples/plugins/clear-search.json'), join(extensions, 'clear-search.json'))
  await writeFile(join(extensions, 'broken.json'), '{')
  const first = join(folder, 'first.epub')
  const second = join(folder, 'second.epub')
  await makeEpub(first, { extra: {
    'EPUB/chapter.xhtml': '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter</title></head>' +
      '<body><p>The library door opened.</p><figure><img src="cover%20art.png" alt="Orchard illustration"/>' +
      '<figcaption>The orchard.</figcaption></figure><p><a href="#note">Read note</a></p>' +
      '<table><tbody><tr><th>Key</th><td>Brass</td></tr></tbody></table><aside id="note">A note.</aside></body></html>',
  } })
  await makeEpub(second, { title: 'A Different Shelf', authors: ['Lea Ash'] })

  const launch = () => launchDesktop(profile)
  let app = await launch()
  try {
    const page = await app.firstWindow()
    equal(await app.evaluate(({ app }) => app.getPath('userData')), profile)
    equal(await app.evaluate(({ app }) => app.getName()), 'Passalibre')
    if (process.platform === 'darwin') {
      equal(await app.evaluate(({ Menu }) => Menu.getApplicationMenu().items[0].label), 'Passalibre')
    }
    await app.evaluate(({ dialog }, filePaths) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths })
    }, [first, second])
    await page.getByRole('heading', { name: 'Your library is empty' }).waitFor()
    equal(page.url(), 'passalibre-app://app/index.html')
    await page.getByText('1 extension errors').waitFor()
    await page.getByRole('button', { name: 'Add books', exact: true }).click()
    await page.getByRole('button', { name: 'Import EPUBs', exact: false }).click()
    await page.getByRole('button', { name: /The Evergreen Door Ada Grove/ }).waitFor()
    await page.getByRole('button', { name: /A Different Shelf Lea Ash/ }).waitFor()
    const bookTile = page.getByRole('button', { name: /The Evergreen Door Ada Grove/ })
    await bookTile.click()
    await page.keyboard.press('e')
    const detailsScreen = page.getByRole('dialog', { name: 'Book details' })
    await detailsScreen.getByRole('button', { name: 'Convert…' }).waitFor()
    await page.keyboard.press('Escape')
    await detailsScreen.waitFor({ state: 'detached' })
    await page.keyboard.press('v')
    const reader = page.getByRole('dialog', { name: 'EPUB reader' })
    await reader.getByText('The library door opened.', { exact: true }).waitFor()
    await reader.getByRole('img', { name: 'Orchard illustration' }).evaluate(image => image.decode())
    await reader.getByRole('cell', { name: 'Brass', exact: true }).waitFor()
    await reader.getByRole('button', { name: 'Contents', exact: true }).click()
    await page.getByRole('dialog', { name: 'Contents', exact: true }).getByRole('button', { name: 'Chapter', exact: true }).click()
    await reader.getByRole('link', { name: 'Read note', exact: true }).click()
    await reader.getByRole('button', { name: 'Back to previous location', exact: true }).click()
    await reader.getByRole('button', { name: 'Reading settings', exact: true }).click()
    const preferences = page.getByRole('dialog', { name: 'Reading settings', exact: true })
    await preferences.getByLabel('Text size').selectOption('large')
    await preferences.getByRole('button', { name: 'Done', exact: true }).click()
    equal(await reader.locator('.reader-chapter').evaluate(node => getComputedStyle(node).fontSize), '22px')
    await reader.getByRole('button', { name: 'Go to percentage…' }).click()
    const jump = page.getByRole('dialog', { name: 'Go to percentage' })
    await jump.getByRole('spinbutton', { name: 'Book percentage' }).fill('50')
    await jump.getByRole('spinbutton', { name: 'Book percentage' }).press('Enter')
    await jump.waitFor({ state: 'detached' })
    await reader.getByText('The library door opened.', { exact: true }).waitFor()
    await reader.getByRole('button', { name: 'Close reader' }).click()
    equal(await page.getByRole('button', { name: 'Sync with Booklane…' }).count(), 0)
    await page.getByRole('button', { name: 'Plugins', exact: true }).click()
    const pluginSettings = page.getByRole('dialog', { name: 'Plugins', exact: true })
    await pluginSettings.getByRole('button', { name: 'Install Booklane', exact: true }).click()
    await pluginSettings.getByRole('button', { name: 'Disable Booklane', exact: true }).waitFor()
    await installOfficialPlugin(app, pluginSettings, 'android-folder-sync', 'Android Folder Sync')
    await installOfficialPlugin(app, pluginSettings, 'copper-paper', 'Copper & Paper')
    await installOfficialPlugin(app, pluginSettings, 'lamp-lit-library', 'Lamp-lit Library')
    await pluginSettings.getByRole('button', { name: 'Close', exact: true }).click()
    await page.getByRole('button', { name: 'Sync with Booklane…' }).click()
    const booklane = page.getByRole('dialog', { name: 'Sync with Booklane' })
    const scope = booklane.getByRole('combobox', { name: 'Books to sync' })
    equal(await scope.inputValue(), 'current')
    await scope.selectOption('library')
    await booklane.getByText('Include every book in Passalibre', { exact: false }).waitFor()
    equal(await booklane.getByRole('button', { name: 'Preview sync' }).isEnabled(), false)
    await booklane.getByText('Looking for Booklane…', { exact: true }).waitFor({ state: 'hidden' })
    await booklane.getByRole('button', { name: 'Close', exact: true }).click()
    await booklane.waitFor({ state: 'detached' })
    const sort = page.getByRole('combobox', { name: 'Sort books' })
    await sort.selectOption('title-desc')
    await page.waitForFunction(() => document.querySelector('.book-tile > strong')?.textContent === 'The Evergreen Door')
    await page.waitForFunction(() => [...document.querySelectorAll('.book-grid img')]
      .some(item => item.complete && item.naturalWidth > 0))
    const search = page.getByRole('searchbox')
    await search.fill('Ada Grove')
    await page.getByRole('button', { name: /A Different Shelf Lea Ash/ }).waitFor({ state: 'detached' })
    await page.getByRole('button', { name: 'Clear library search' }).click()
    await page.getByRole('button', { name: /A Different Shelf Lea Ash/ }).waitFor()
    await page.getByLabel('Appearance').selectOption('examples.copper')
    await page.locator('.app[data-theme-id="examples.copper"]').waitFor()
    await page.getByLabel('Appearance').selectOption('examples.lamp-lit.theme')
    await page.waitForFunction(() => {
      const workspace = document.querySelector('.app')
      return workspace && getComputedStyle(workspace).getPropertyValue('--bg').trim() === '#211c19'
    })
    const imageUrl = 'passalibre-theme://theme/examples.lamp-lit.theme/assets/paper.png'
    await page.waitForFunction(url => getComputedStyle(document.querySelector('.sidebar')).backgroundImage.includes(url), imageUrl)
    equal(await page.evaluate(async url => {
      const image = new Image()
      image.src = url
      await image.decode()
      return image.naturalWidth
    }, imageUrl), 64)
    const sidebar = await page.locator('.sidebar').screenshot({ scale: 'css' })
    const pixel = await app.evaluate(({ nativeImage }, png) => {
      const bitmap = nativeImage.createFromBuffer(Buffer.from(png, 'base64')).toBitmap()
      return [...bitmap.subarray(0, 3)]
    }, sidebar.toString('base64'))
    ok(pixel.length === 3 && pixel.every(channel => channel < 80), `Expected a dark sidebar background, got ${pixel}`)
    equal(await page.getByRole('button', { name: 'Open extensions folder' }).count(), 0)
    await page.getByRole('button', { name: 'Plugins', exact: true }).click()
    await pluginSettings.getByRole('button', { name: 'Disable Lamp-lit Library', exact: true }).click()
    await pluginSettings.getByRole('button', { name: 'Enable Lamp-lit Library', exact: true }).waitFor()
    await page.waitForFunction(() => document.querySelector('.app')?.dataset.themeId === 'passalibre.light')
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.sidebar')).backgroundImage === 'none')
    await pluginSettings.getByRole('button', { name: 'Enable Lamp-lit Library', exact: true }).click()
    await pluginSettings.getByRole('button', { name: 'Disable Lamp-lit Library', exact: true }).waitFor()
    await pluginSettings.getByRole('button', { name: 'Close', exact: true }).click()
    await page.waitForFunction(url => getComputedStyle(document.querySelector('.sidebar')).backgroundImage.includes(url), imageUrl)
    await page.getByLabel('Appearance').selectOption('passalibre.dark')
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.sidebar')).backgroundImage === 'none')
    await page.locator('[data-theme=dark]').waitFor()
    await page.getByRole('button', { name: 'New tab' }).click()
    await page.getByRole('tab', { name: 'Library 1', selected: true }).waitFor()
    equal(await sort.inputValue(), 'title-asc')
    await sort.selectOption('added-asc')
    await search.fill('Ada Grove')
    await page.getByRole('button', { name: 'List', exact: true }).click()
    await page.locator('.book-list').waitFor()
    await page.getByRole('button', { name: /A Different Shelf Lea Ash/ }).waitFor({ state: 'detached' })
    await page.getByRole('button', { name: /The Evergreen Door Ada Grove/ }).waitFor()
    await app.close()

    app = await launch()
    const reopened = await app.firstWindow()
    await reopened.getByRole('tab', { name: 'Library 1', selected: true }).waitFor()
    equal(await reopened.getByRole('searchbox').inputValue(), 'Ada Grove')
    await reopened.locator('.book-list').waitFor()
    const reopenedSort = reopened.getByRole('combobox', { name: 'Sort books' })
    equal(await reopenedSort.inputValue(), 'added-asc')
    await reopened.getByRole('tab', { name: 'All Books' }).click()
    equal(await reopenedSort.inputValue(), 'title-desc')
    await reopened.getByRole('tab', { name: 'Library 1' }).click()
    await reopened.getByRole('button', { name: /The Evergreen Door Ada Grove/ }).click()
    await reopened.locator('[data-theme=dark]').waitFor()
    const details = reopened.getByRole('complementary', { name: 'Book details' })
    await details.getByRole('button', { name: 'Edit details' }).click()
    await details.getByLabel('Title', { exact: true }).fill('The Revised Door')
    await details.getByLabel('Authors (one per line)').fill('Grove, Ada\nNaomi Élan')
    await details.getByLabel('Series', { exact: true }).fill('Woodland')
    await details.getByLabel('Series index').fill('2.5')
    await details.getByLabel('Publisher').fill('Walnut Press')
    await details.getByLabel('Publication date').fill('1999-10')
    await details.getByLabel('Rating (out of 5)').fill('4.5')
    const isbn = details.getByLabel('ISBN (ISBN-10 or ISBN-13, one per line)', { exact: true })
    await isbn.fill('9780140328722')
    await details.getByText('Check the ISBN 9780140328722.', { exact: true }).waitFor()
    await isbn.fill('978-0-140-32872-1\n0-9802004-4-X')
    await details.getByLabel('Other identifiers (one type:value per line)').fill('doi:10.1000/example')
    await details.getByLabel('Comments format').selectOption('html')
    await details.getByLabel('Comments', { exact: true }).fill('<p>Illustrated <em>edition</em></p><script>blocked</script>')
    await details.getByRole('button', { name: 'Save details' }).click()
    await details.getByRole('heading', { name: 'The Revised Door' }).waitFor()
    await details.getByText('4.5 / 5', { exact: true }).waitFor()
    await details.getByText('9780140328721, 098020044X', { exact: true }).waitFor()
    await details.locator('.book-comments em').waitFor()
    equal(await details.locator('.book-comments').textContent(), 'Illustrated edition')
    await reopened.getByRole('heading', { name: 'No matching books' }).waitFor()
    await reopened.getByRole('searchbox').fill('Élan')
    await reopened.getByRole('button', { name: /The Revised Door Grove, Ada, Naomi Élan/ }).waitFor()
    await captureNextOpen(app)
    await reopened.getByRole('button', { name: 'Open in reader' }).click()
    const managed = await app.evaluate(() => globalThis.passalibreOpened)
    const originalBytes = await readFile(first)
    deepEqual(await readFile(managed), originalBytes)
    const booksFolder = await realpath(join(profile, 'library', 'books'))
    match(relative(booksFolder, managed).split(sep).join('/'),
      /^Ada Grove\/The Evergreen Door \[[0-9a-f-]{36}\]\/book\.epub$/)

    const cover = join(folder, 'replacement.gif')
    await writeFile(cover, Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'))
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    }, cover)
    await openCompactBookActions(details)
    await details.getByText('Cover options', { exact: true }).click()
    await details.getByRole('button', { name: 'Choose cover…' }).click()
    await details.locator('.cover img[src$="?v=1"]').waitFor()
    const replacement = await details.locator('.cover img').evaluate(async image => {
      await image.decode()
      return image.naturalWidth
    })
    equal(replacement, 1)
    deepEqual(await readFile(managed), originalBytes)

    const replacementEpub = join(folder, 'replacement.epub')
    await makeEpub(replacementEpub, { title: 'Replacement embedded title', authors: ['Replacement author'] })
    const coverUrl = await details.locator('.cover img').getAttribute('src')
    await app.evaluate(({ dialog }, file) => {
      const responses = [0, 1]
      dialog.showOpenDialog = async (_, options) => {
        globalThis.passalibreReplacementFilter = options.filters
        return { canceled: false, filePaths: [file] }
      }
      dialog.showMessageBox = async (_, options) => {
        globalThis.passalibreReplacementConfirmation = options
        return { response: responses.shift() }
      }
    }, replacementEpub)
    await openCompactBookActions(details)
    await details.getByText('Manage files', { exact: true }).click()
    const replaceEpub = details.getByRole('button', { name: 'Replace EPUB…' })
    await replaceEpub.click()
    await captureNextOpen(app)
    await details.getByRole('button', { name: 'Open in reader' }).click()
    const unchanged = await app.evaluate(() => globalThis.passalibreOpened)
    deepEqual(await readFile(unchanged), originalBytes)
    await replaceEpub.click()
    await reopened.getByText('EPUB file replaced.', { exact: true }).waitFor()
    deepEqual(await app.evaluate(() => globalThis.passalibreReplacementFilter), [{ name: 'EPUB files', extensions: ['epub'] }])
    const confirmation = await app.evaluate(() => globalThis.passalibreReplacementConfirmation)
    equal(confirmation.buttons[confirmation.cancelId], 'Cancel')
    equal(confirmation.defaultId, confirmation.cancelId)
    match(confirmation.message, /replacement\.epub/)
    await details.getByRole('heading', { name: 'The Revised Door' }).waitFor()
    await details.getByText('4.5 / 5', { exact: true }).waitFor()
    equal(await details.locator('.cover img').getAttribute('src'), coverUrl)
    await captureNextOpen(app)
    await details.getByRole('button', { name: 'Open in reader' }).click()
    const openedReplacement = await app.evaluate(() => globalThis.passalibreOpened)
    equal(dirname(openedReplacement), dirname(managed))
    deepEqual(await readFile(openedReplacement), await readFile(replacementEpub))
    deepEqual(await readFile(first), originalBytes)
    await details.getByRole('button', { name: 'Remove cover' }).click()
    await details.locator('.cover img').waitFor({ state: 'detached' })

    const secondFormat = join(folder, 'attachment.pdf')
    await writeFile(secondFormat, '%PDF-1.4\n%%EOF\n')
    await reopened.getByRole('button', { name: 'Add books', exact: true }).click()
    await reopened.getByRole('button', { name: 'New book', exact: true }).click()
    await details.getByLabel('Title', { exact: true }).fill('Book record only')
    await details.getByRole('button', { name: 'Create book' }).click()
    await details.getByRole('heading', { name: 'Book record only' }).waitFor()
    await details.getByText('No files attached').waitFor()
    equal(await details.getByRole('button', { name: 'Open in reader' }).count(), 0)
    await app.evaluate(({ dialog }, files) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [files.shift()] })
    }, [first, secondFormat])
    await openCompactBookActions(details)
    await details.getByRole('button', { name: 'Attach file…' }).click()
    await details.getByRole('button', { name: 'Open in reader' }).waitFor()
    await openCompactBookActions(details)
    await details.getByRole('button', { name: 'Attach file…' }).click()
    await details.getByRole('button', { name: 'Open EPUB' }).waitFor()
    await openCompactBookActions(details)
    await details.getByText('Manage files', { exact: true }).click()
    await details.getByRole('button', { name: 'Replace EPUB…' }).waitFor()
    await details.getByRole('button', { name: 'Replace PDF…' }).waitFor()
    await captureNextOpen(app)
    await details.getByRole('button', { name: 'Open PDF' }).click()
    const managedPdf = await app.evaluate(() => globalThis.passalibreOpened)
    match(relative(booksFolder, managedPdf).split(sep).join('/'), /^Unknown Author\/Book record only \[[0-9a-f-]{36}\]\/book\.pdf$/)
    deepEqual(await readFile(managedPdf), await readFile(secondFormat))

    const library = reopened.getByRole('main', { name: 'Library 1' })
    await library.getByRole('button', { name: 'Select books' }).click()
    await library.getByRole('button', { name: /The Revised Door Grove/ }).click()
    await library.getByRole('button', { name: /Book record only/ }).click()
    await library.getByRole('button', { name: 'Move to Trash' }).click()
    await reopened.getByText('2 books moved to Trash.', { exact: true }).waitFor()
    await library.getByRole('button', { name: /Book record only/ }).waitFor({ state: 'detached' })
    await reopened.getByRole('button', { name: 'Trash', exact: true }).click()
    const trash = reopened.getByRole('main', { name: 'Trash' })
    await trash.getByRole('checkbox', { name: /Book record only/ }).check()
    await trash.getByRole('checkbox', { name: /The Revised Door/ }).check()
    await trash.getByRole('button', { name: 'Restore selected' }).click()
    await trash.getByRole('heading', { name: 'Trash is empty' }).waitFor()
    await trash.getByRole('button', { name: 'Back to library' }).click()
    await library.getByRole('button', { name: /Book record only/ }).click()
    await details.getByRole('button', { name: 'Open PDF' }).waitFor()
    await captureNextOpen(app)
    await details.getByRole('button', { name: 'Open PDF' }).click()
    equal(await app.evaluate(() => globalThis.passalibreOpened), managedPdf)

    await openCompactBookActions(details)
    await details.getByText('Manage files', { exact: true }).click()
    await details.getByRole('button', { name: 'Move EPUB to Trash', exact: true }).click()
    await reopened.getByText('EPUB moved to Trash.', { exact: true }).waitFor()
    await captureNextOpen(app)
    await details.getByRole('button', { name: 'Open in reader' }).click()
    equal(await app.evaluate(() => globalThis.passalibreOpened), managedPdf)
    await details.getByRole('button', { name: 'Restore EPUB', exact: true }).click()
    await details.getByRole('button', { name: 'Move all formats to Trash', exact: true }).click()
    await details.getByText('No files attached').waitFor()
    await details.getByRole('button', { name: 'Restore PDF', exact: true }).click()
    await reopened.getByText('PDF restored.', { exact: true }).waitFor()

    const existingCopy = join(folder, 'existing.pdf')
    const exportedCopy = join(folder, 'exported.pdf')
    await writeFile(existingCopy, 'Keep this file')
    await app.evaluate(({ dialog }, paths) => {
      dialog.showSaveDialog = async (_, options) => {
        globalThis.passalibreSaveOptions = options
        const filePath = paths.shift()
        return { canceled: !filePath, filePath }
      }
    }, [null, existingCopy, exportedCopy])
    const savePdf = details.getByRole('button', { name: 'Save PDF copy…', exact: true })
    await savePdf.click()
    await savePdf.click()
    await reopened.getByText('A file already exists at that location. Choose a new file name.', { exact: true }).waitFor()
    equal(await readFile(existingCopy, 'utf8'), 'Keep this file')
    await savePdf.click()
    await reopened.getByText('PDF copy saved.', { exact: true }).waitFor()
    equal((await app.evaluate(() => globalThis.passalibreSaveOptions)).defaultPath, 'Book record only.pdf')
    deepEqual(await readFile(exportedCopy), await readFile(managedPdf))

    const batch = join(folder, 'batch')
    await mkdir(batch)
    await app.evaluate(({ dialog }, destination) => {
      dialog.showOpenDialog = async (_, options) => {
        globalThis.passalibreExportOptions = options
        return { canceled: false, filePaths: [destination] }
      }
    }, batch)
    await library.getByRole('button', { name: 'Select books' }).click()
    await library.getByRole('button', { name: /The Revised Door Grove/ }).click()
    await library.getByRole('button', { name: /Book record only/ }).click()
    await library.getByText('Export selected…', { exact: true }).click()
    await library.getByLabel('Layout', { exact: true }).selectOption('flat')
    await library.getByRole('checkbox', { name: 'Include OPF metadata' }).check()
    await library.getByRole('checkbox', { name: 'Include catalog cover' }).check()
    await library.getByRole('button', { name: 'Choose export folder…' }).click()
    await reopened.getByText('Saved 5 files from 2 books. 1 issue.', { exact: true }).waitFor()
    const exported = await readdir(batch)
    equal(exported.length, 5)
    const metadata = exported.find(file => /^Book record only.*\.opf$/.test(file))
    ok(metadata)
    match(await readFile(join(batch, metadata), 'utf8'), /<dc:title>Book record only<\/dc:title>/)
    const activeEpub = exported.find(file => /^The Revised Door.*\.epub$/.test(file))
    ok(activeEpub)
    deepEqual(await readFile(join(batch, activeEpub)), await readFile(replacementEpub))
    ok((await app.evaluate(() => globalThis.passalibreExportOptions)).properties.includes('openDirectory'))
  } finally {
    await app.close()
  }
})

test('native folder import distinguishes cancel, folder-only, and recursive import and duplicate review', { timeout: 90_000 }, async t => {
  const folder = await mkdtemp(join(tmpdir(), 'passalibre-folder-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const source = join(folder, 'source')
  const nested = join(source, 'nested')
  const top = join(folder, 'top')
  await Promise.all([mkdir(nested, { recursive: true }), mkdir(top)])
  await Promise.all([
    makeEpub(join(top, 'top.epub'), { title: 'Top Shelf' }),
    makeEpub(join(nested, 'nested.epub'), { title: 'Nested Shelf' }),
    writeFile(join(nested, 'broken.epub'), 'invalid EPUB'),
  ])
  await copyFile(join(top, 'top.epub'), join(nested, 'renamed.epub'))
  const app = await launchDesktop(join(folder, 'profile'))
  try {
    await app.evaluate(({ dialog }, { source, top }) => {
      const selections = [null, source, top, source, top, top]
      dialog.showOpenDialog = async (_, options) => {
        if (!options.properties.includes('openDirectory')) throw new Error('Expected a native directory picker.')
        const selected = selections.shift()
        return { canceled: selected === null, filePaths: selected ? [selected] : [] }
      }
    }, { source, top })
    const page = await app.firstWindow()
    const folderButton = page.getByRole('button', { name: 'Import folder…' })
    const addBooks = page.getByRole('button', { name: 'Add books', exact: true })
    const importFrom = async label => {
      await addBooks.click()
      await folderButton.click()
      await page.getByRole('button', { name: label }).click()
      await addBooks.waitFor()
    }
    const bottom = page.locator('.status')
    await importFrom('This folder only')
    equal(await bottom.innerText(), 'Local library')
    await importFrom('This folder only')
    await bottom.getByText('No EPUBs found in the selected folder.').waitFor()
    await importFrom('This folder only')
    await page.getByRole('button', { name: /Top Shelf Ada Grove/ }).waitFor()
    await importFrom('Include subfolders')
    await page.getByRole('button', { name: /Nested Shelf Ada Grove/ }).waitFor()
    await bottom.getByText('Imported 1 book. 1 file already in the library. 1 could not be imported.').waitFor()
    equal(await page.getByRole('button', { name: /Top Shelf Ada Grove/ }).count(), 1)
    await page.locator('.workspace-heading').getByText('2 books').waitFor()
    const statusHeight = (await bottom.boundingBox()).height
    await bottom.getByRole('button', { name: 'View import failures' }).click()
    const failures = page.getByRole('dialog', { name: 'Import failures' })
    await failures.getByText(/nested\/broken\.epub/).waitFor()
    equal((await bottom.boundingBox()).height, statusHeight)
    await failures.getByRole('button', { name: 'Close' }).click()
    await importFrom('This folder only')
    await bottom.getByText('1 file already in the library.', { exact: true }).waitFor()
    equal(await page.getByRole('button', { name: /Top Shelf Ada Grove/ }).getAttribute('aria-pressed'), 'true')
    await page.locator('.workspace-heading').getByText('2 books').waitFor()

    await makeEpub(join(top, 'updated.epub'), { title: 'Top Shelf', extra: { 'EPUB/edition.txt': 'Updated edition' } })
    await importFrom('This folder only')
    const review = page.getByRole('dialog', { name: 'Possible duplicate EPUB' })
    await review.getByText('updated.epub', { exact: true }).waitFor()
    const entry = review.getByRole('combobox', { name: 'Library entry' })
    await entry.selectOption({ label: 'Top Shelf · Record 1 · EPUB attached' })
    await review.getByRole('button', { name: 'Replace EPUB' }).click()
    await review.waitFor({ state: 'detached' })
    await bottom.getByText('Replaced EPUB.', { exact: true }).waitFor()
    await page.locator('.workspace-heading').getByText('2 books').waitFor()
  } finally {
    await app.close()
  }
})

test('native cover grid reaches a distant page and leaves the inspector selection intact', { timeout: 90_000 }, async t => {
  const profile = await mkdtemp(join(tmpdir(), 'passalibre-grid-'))
  t.after(() => rm(profile, { recursive: true, force: true }))
  const library = join(profile, 'library')
  const catalog = await Catalog.open(library)
  catalog.close()
  const database = new DatabaseSync(join(library, 'catalog.sqlite'))
  try {
    const insert = database.prepare(`INSERT INTO books
      (id, title, authors_json, search_text, imported_at, cover, cover_mime, storage_path)
      VALUES (?, ?, ?, ?, ?, NULL, NULL, ?)`)
    database.exec('BEGIN')
    for (let n = 1; n <= 1000; n += 1) {
      const id = `c0000000-0000-4000-8000-${String(n).padStart(12, '0')}`
      const title = `Volume ${String(n).padStart(4, '0')}`
      insert.run(id, title, '["Ada Grove"]', `${title.toLowerCase()} ada grove`, '2026-11-30T00:00:00.000Z',
        bookStoragePath(id, title, 'Ada Grove'))
    }
    database.exec('COMMIT')
  } finally {
    database.close()
  }

  const app = await launchDesktop(profile)
  try {
    const page = await app.firstWindow()
    const first = page.getByRole('button', { name: /Volume 0001 Ada Grove/ })
    await first.click()
    await page.getByRole('complementary', { name: 'Book details' }).getByRole('heading', { name: 'Volume 0001' }).waitFor()
    ok(await page.locator('.book-grid li').count() < 100)
    await page.locator('main.workspace').evaluate(panel => { panel.scrollTop = panel.scrollHeight / 2 })
    await page.waitForFunction(() => [...document.querySelectorAll('.book-grid li[data-index]')]
      .some(item => Number(item.dataset.index) >= 400 && item.querySelector('button')))
    equal(await first.evaluate(element => element === document.activeElement), true)
    await page.keyboard.press('End')
    const last = page.getByRole('button', { name: /Volume 1000 Ada Grove/ })
    await last.waitFor()
    equal(await last.evaluate(element => element === document.activeElement), true)
    equal(await first.count(), 0)
    ok(await page.locator('.book-grid li').count() < 100)
    await page.getByRole('complementary', { name: 'Book details' }).getByRole('heading', { name: 'Volume 0001' }).waitFor()

    await page.locator('main.workspace').evaluate(panel => { panel.scrollTop = 0 })
    const listView = page.getByRole('button', { name: 'List', exact: true })
    await listView.focus()
    await page.keyboard.press('Enter')
    await page.locator('.book-list').waitFor()
    await first.waitFor()
    equal(await listView.getAttribute('aria-pressed'), 'true')
    equal(await listView.evaluate(element => element === document.activeElement), true)
    equal(await first.getAttribute('aria-pressed'), 'true')
    equal(await page.locator('.book-list img').count(), 0)
    await first.focus()
    await page.keyboard.press('ArrowDown')
    const second = page.getByRole('button', { name: /Volume 0002 Ada Grove/ })
    equal(await second.evaluate(element => element === document.activeElement), true)
    await page.keyboard.press('End')
    await last.waitFor()
    equal(await last.evaluate(element => element === document.activeElement), true)
    ok(await page.locator('.book-list li').count() < 100)
    await page.getByRole('complementary', { name: 'Book details' }).getByRole('heading', { name: 'Volume 0001' }).waitFor()
  } finally {
    await app.close()
  }
})

test('Plugins updates an older Lamp-lit Library install without enabling it', { timeout: 60_000 }, async t => {
  const profile = await mkdtemp(join(tmpdir(), 'passalibre-plugin-update-'))
  t.after(() => rm(profile, { recursive: true, force: true }))
  const folder = join(profile, 'official-plugins')
  await mkdir(folder)
  const oldPackage = await readFile(join(__dirname, 'fixtures', 'lamp-lit-library-preview-5.passalibre-plugin.json'))
  await writeFile(join(folder, 'lamp-lit-library.plugin'), Buffer.concat([Buffer.from([0]), oldPackage]))

  const app = await launchDesktop(profile)
  try {
    const current = await readFile(join(root, 'release', 'plugins', 'lamp-lit-library.passalibre-plugin.json'))
    await app.evaluate(({ session }, packageBase64) => {
      const provider = session.fromPartition('passalibre-metadata')
      const fetch = provider.fetch.bind(provider)
      provider.fetch = (url, init) => url.endsWith('/lamp-lit-library.passalibre-plugin.json')
        ? Promise.resolve(new Response(Buffer.from(packageBase64, 'base64')))
        : fetch(url, init)
    }, current.toString('base64'))

    const page = await app.firstWindow()
    await page.getByRole('button', { name: 'Plugins', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Plugins', exact: true })
    const update = dialog.getByRole('button', { name: 'Update Lamp-lit Library', exact: true })
    await update.waitFor()
    equal(await dialog.getByRole('button', { name: 'Install Lamp-lit Library', exact: true }).count(), 0)
    await update.click()
    await dialog.getByRole('button', { name: 'Enable Lamp-lit Library', exact: true }).waitFor()
    equal(await update.count(), 0)
    deepEqual(await readFile(join(folder, 'lamp-lit-library.plugin')), Buffer.concat([Buffer.from([0]), current]))
  } finally {
    await app.close()
  }
})

test('resumes a book from the reading dashboard and preserves finished status', { timeout: 90_000 }, async t => {
  const folder = await mkdtemp(join(tmpdir(), 'passalibre-reading-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const profile = join(folder, 'profile')
  const file = join(folder, 'book.epub')
  await makeEpub(file, { title: 'Reading dashboard book' })
  const catalog = await Catalog.open(join(profile, 'library'))
  try {
    equal((await catalog.importBooks([file])).imported.length, 1)
  } finally {
    catalog.close()
  }

  const app = await launchDesktop(profile)
  try {
    const page = await app.firstWindow()
    await page.getByRole('button', { name: /Reading dashboard book Ada Grove/ }).click()
    await page.getByLabel('Reading status').selectOption('want-to-read')
    await page.getByRole('button', { name: 'Reading', exact: true }).click()
    const dashboard = page.getByRole('dialog', { name: 'Reading dashboard' })
    await dashboard.getByRole('button', { name: 'Want to Read', exact: true }).click()
    await dashboard.getByRole('button', { name: /Reading dashboard book.*Read EPUB/ }).click()
    const reader = page.getByRole('dialog', { name: 'EPUB reader' })
    await reader.getByText('The library door opened.', { exact: true }).waitFor()
    await reader.getByRole('button', { name: 'Close reader' }).click()
    await page.getByRole('button', { name: 'Reading', exact: true }).click()
    await dashboard.getByRole('button', { name: /Reading dashboard book.*Resume reading/ }).click()
    await reader.getByRole('button', { name: 'Mark as finished', exact: true }).click()
    await reader.getByText('Book marked as finished.').waitFor()
    await reader.getByRole('button', { name: 'Close reader' }).click()
  } finally {
    await app.close()
  }

  const reopened = await launchDesktop(profile)
  try {
    const page = await reopened.firstWindow()
    await page.getByRole('button', { name: 'Reading', exact: true }).click()
    const dashboard = page.getByRole('dialog', { name: 'Reading dashboard' })
    await dashboard.getByText('Open an EPUB in Passalibre to start reading.').waitFor()
    await dashboard.getByRole('button', { name: 'Finished', exact: true }).click()
    await dashboard.getByRole('button', { name: /Reading dashboard book/ }).waitFor()
  } finally {
    await reopened.close()
  }
})

test('loads OneDrive through its official plugin package in the desktop app', { timeout: 60_000 }, async t => {
  const profile = await mkdtemp(join(tmpdir(), 'passalibre-onedrive-plugin-'))
  t.after(() => rm(profile, { recursive: true, force: true }))
  const app = await launchDesktop(profile)
  try {
    const page = await app.firstWindow()
    await page.getByRole('button', { name: 'Plugins', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Plugins', exact: true })
    equal(await dialog.getByRole('button', { name: 'OneDrive library…', exact: true }).count(), 0)
    await installOfficialPlugin(app, dialog, 'onedrive', 'OneDrive')
    await dialog.getByRole('button', { name: 'OneDrive library…', exact: true }).click()
    await page.getByRole('dialog', { name: 'OneDrive library', exact: true })
      .getByRole('button', { name: 'Sign in to OneDrive', exact: true }).waitFor()
  } finally {
    await app.close()
  }
})

test('backs up and restores a library and opens the restored workspace', { timeout: 90_000 }, async t => {
  const folder = await mkdtemp(join(tmpdir(), 'passalibre-backup-desktop-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const profile = join(folder, 'original')
  const catalog = await Catalog.open(join(profile, 'library'))
  try {
    catalog.createBook({ title: 'Backup smoke book', authors: ['Ada Grove'] })
  } finally {
    catalog.close()
  }

  let restoredProfile
  const app = await launchDesktop(profile)
  try {
    await app.evaluate(({ dialog }, destination) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [destination] })
    }, folder)
    const page = await app.firstWindow()
    await page.getByRole('button', { name: /Backup smoke book/ }).waitFor()
    await page.getByRole('button', { name: 'New tab', exact: true }).click()
    await page.getByRole('tab', { name: 'Library 1', selected: true }).waitFor()
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Library backup…' }).click()
    const backup = page.getByRole('dialog', { name: 'Library backup' })
    await backup.getByRole('button', { name: 'Back up library…' }).click()
    const created = backup.getByText('Backup created.', { exact: false })
    await created.waitFor()
    const source = await created.locator('span').textContent()
    ok(source)
    await app.evaluate(({ dialog }, paths) => {
      dialog.showOpenDialog = async (_owner, options) => ({
        canceled: false,
        filePaths: [options.title === 'Select a Passalibre backup folder' ? paths.source : paths.destination],
      })
    }, { source, destination: folder })
    await backup.getByRole('button', { name: 'Restore to a new location…' }).click()
    const result = backup.getByText('Restore verified.', { exact: false })
    const error = backup.getByRole('alert')
    await result.or(error).waitFor()
    if (await error.count()) throw new Error(await error.textContent())
    restoredProfile = await result.locator('span').textContent()
    ok(restoredProfile && restoredProfile !== profile)
    await app.evaluate(({ app }) => {
      const quit = app.quit
      app.relaunch = options => { globalThis.restoredRelaunch = options }
      app.quit = () => { app.quit = quit }
    })
    await backup.getByRole('button', { name: 'Restart into restored library' }).click()
    const args = await app.evaluate(() => globalThis.restoredRelaunch.args)
    deepEqual(args.filter(arg => arg.startsWith('--user-data-dir=')), [`--user-data-dir=${restoredProfile}`])
  } finally {
    await app.close()
  }

  const restored = await launchDesktop(restoredProfile)
  try {
    const page = await restored.firstWindow()
    await page.getByRole('button', { name: /Backup smoke book/ }).waitFor()
    await page.getByRole('tab', { name: 'Library 1', selected: true }).waitFor()
  } finally {
    await restored.close()
  }
})
