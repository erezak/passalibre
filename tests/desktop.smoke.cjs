const { test } = require('node:test')
const { deepEqual, equal } = require('node:assert/strict')
const { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } = require('node:fs/promises')
const { join, resolve } = require('node:path')
const { tmpdir } = require('node:os')
const { _electron: electron } = require('playwright-core')
const { makeEpub } = require('./fixtures.cjs')

const root = resolve(__dirname, '..')

test('desktop imports, displays, searches, switches theme and retrieves the same EPUB after restart', { timeout: 90_000 }, async t => {
  const folder = await mkdtemp(join(tmpdir(), 'passalibre-desktop-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const profile = join(folder, 'profile')
  const extensions = join(profile, 'library', 'extensions')
  await mkdir(extensions, { recursive: true })
  await copyFile(join(root, 'examples/plugins/clear-search.json'), join(extensions, 'clear-search.json'))
  await copyFile(join(root, 'examples/plugins/lamp-lit-library.json'), join(extensions, 'lamp-lit-library.json'))
  await writeFile(join(extensions, 'broken.json'), '{')
  const first = join(folder, 'first.epub')
  const second = join(folder, 'second.epub')
  await makeEpub(first)
  await makeEpub(second, { title: 'A Different Shelf', authors: ['Lea Ash'] })

  const executablePath = process.env.PASSALIBRE_TEST_EXECUTABLE || require('electron')
  const args = process.env.PASSALIBRE_TEST_EXECUTABLE ? [] : [root]
  if (process.env.PASSALIBRE_TEST_HEADLESS === '1') args.push('--ozone-platform=headless')
  args.push(`--user-data-dir=${profile}`)
  const launch = () => electron.launch({ executablePath, args, timeout: 20_000 })
  let app = await launch()
  try {
    const page = await app.firstWindow()
    equal(await app.evaluate(({ app }) => app.getPath('userData')), profile)
    await app.evaluate(({ dialog }, filePaths) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths })
    }, [first, second])
    await page.getByRole('heading', { name: 'Your library is empty' }).waitFor()
    equal(page.url(), 'passalibre-app://app/index.html')
    await page.getByText('1 extension errors').waitFor()
    await page.getByRole('button', { name: 'Import EPUBs', exact: false }).click()
    await page.getByRole('button', { name: /The Evergreen Door Ada Grove/ }).waitFor()
    await page.getByRole('button', { name: /A Different Shelf Lea Ash/ }).waitFor()
    await page.waitForFunction(() => [...document.querySelectorAll('.book-grid img')]
      .some(item => item.complete && item.naturalWidth > 0))
    const search = page.getByRole('searchbox')
    await search.fill('Ada Grove')
    await page.getByRole('button', { name: /A Different Shelf Lea Ash/ }).waitFor({ state: 'detached' })
    await page.getByRole('button', { name: 'Clear library search' }).click()
    await page.getByRole('button', { name: /A Different Shelf Lea Ash/ }).waitFor()
    await page.getByLabel('Appearance').selectOption('examples.lamp-lit.theme')
    await page.waitForFunction(() => {
      const workspace = document.querySelector('.app')
      return workspace && getComputedStyle(workspace).getPropertyValue('--bg').trim() === '#211c19'
    })
    await page.getByLabel('Appearance').selectOption('passalibre.dark')
    await page.locator('[data-theme=dark]').waitFor()
    await page.getByRole('button', { name: 'New tab' }).click()
    await page.getByRole('tab', { name: 'Library 1', selected: true }).waitFor()
    await search.fill('Ada Grove')
    await page.getByRole('button', { name: /A Different Shelf Lea Ash/ }).waitFor({ state: 'detached' })
    await page.getByRole('button', { name: /The Evergreen Door Ada Grove/ }).waitFor()
    await app.close()

    app = await launch()
    const reopened = await app.firstWindow()
    await reopened.getByRole('tab', { name: 'Library 1', selected: true }).waitFor()
    equal(await reopened.getByRole('searchbox').inputValue(), 'Ada Grove')
    await reopened.getByRole('button', { name: /The Evergreen Door Ada Grove/ }).click()
    await reopened.locator('[data-theme=dark]').waitFor()
    await app.evaluate(({ shell }) => {
      globalThis.passalibreOpened = new Promise(resolveOpened => {
        shell.openPath = async file => {
          resolveOpened(file)
          return ''
        }
      })
    })
    await reopened.getByRole('button', { name: 'Open in reader' }).click()
    const managed = await app.evaluate(() => globalThis.passalibreOpened)
    deepEqual(await readFile(managed), await readFile(first))
  } finally {
    await app.close()
  }
})
