// Drive the production renderer in a real Electron BrowserWindow.
const { execFileSync } = require('node:child_process')
const { copyFile, mkdir, mkdtemp, readdir, rm, writeFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const assert = require('node:assert/strict')
const { _electron: electron } = require('playwright-core')
const { Catalog } = require('../../dist/desktop/library/catalog.js')

const root = resolve(__dirname, '../..')
const width = 1500
const height = 820

async function prepareProfile(scratch) {
  const books = join(scratch, 'books')
  const profile = join(scratch, 'profile')
  const library = join(profile, 'library')
  await mkdir(books)
  execFileSync(process.env.PYTHON || 'python3', [join(__dirname, 'demo-covers.py'), books], { stdio: 'inherit' })

  const catalog = await Catalog.open(library)
  try {
    const files = (await readdir(books)).sort().map(name => join(books, name))
    const result = await catalog.importBooks(files)
    assert.equal(result.imported.length, files.length)
  } finally {
    catalog.close()
  }
  const themeAssets = join(root, 'resources', 'official-plugins', 'lamp-lit-library')
  const extensions = join(library, 'extensions')
  await mkdir(extensions, { recursive: true })
  const theme = {
    id: 'demo.bookbinder',
    name: 'Bookbinder',
    apiVersion: 1,
    kind: 'theme',
    appearance: 'light',
    accent: '#8e4031',
    colors: {
      bg: '#e9d7be', panel: '#ded1bd', surface: '#fff0dc', border: '#b8a286', ink: '#302320',
      muted: '#59443c', button: '#6c3229', 'button-text': '#fff2df', selection: '#ead0b3',
    },
    stylesheet: 'lamp-lit.css',
    assets: ['paper.png'],
  }
  await writeFile(join(extensions, 'bookbinder.json'), JSON.stringify(theme))
  const assetDirectory = join(extensions, theme.id)
  await mkdir(assetDirectory)
  for (const name of [theme.stylesheet, ...theme.assets]) {
    const source = name === theme.stylesheet ? join(themeAssets, name) : join(__dirname, 'bookbinder-paper.png')
    await copyFile(source, join(assetDirectory, name))
  }
  return profile
}

async function capture(output, profile) {
  const args = [root, `--user-data-dir=${profile}`, '--force-device-scale-factor=1']
  if (process.env.PASSALIBRE_TEST_HEADLESS === '1') args.push('--ozone-platform=headless')
  const app = await electron.launch({ executablePath: require('electron'), args })
  try {
    const page = await app.firstWindow()
    await app.evaluate(({ BrowserWindow }, dimensions) => {
      BrowserWindow.getAllWindows()[0].setContentSize(dimensions.width, dimensions.height)
    }, { width, height })
    await page.waitForFunction(({ width, height }) => innerWidth === width && innerHeight === height, { width, height })
    const orchard = page.getByRole('button', { name: /The Orchard Key Ada Grove/ })
    const inspector = page.getByRole('complementary', { name: 'Book details' })
    const theme = page.getByLabel('Appearance')
    await orchard.click()
    await inspector.getByRole('heading', { name: 'The Orchard Key' }).waitFor()

    async function screenshot(name) {
      await page.mouse.move(0, 0)
      await page.evaluate(async () => {
        await document.fonts.ready
        await Promise.all([...document.images].map(image => image.decode()))
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
      })
      await page.screenshot({ path: join(output, name + '.png'), animations: 'disabled' })
    }

    async function selectTheme(id) {
      await theme.selectOption(id)
      await page.locator(`.app[data-theme-id="${id}"]`).waitFor()
    }

    await screenshot('library-parchment')
    await selectTheme('passalibre.dark')
    await screenshot('library-evergreen')
    await selectTheme('demo.bookbinder')
    await page.locator('link[href^="passalibre-theme:"]').waitFor({ state: 'attached' })
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.sidebar')).backgroundImage !== 'none')
    await screenshot('community-bookbinder')
    await selectTheme('passalibre.light')

    await orchard.dblclick()
    const details = page.getByRole('dialog', { name: 'Book details' })
    await details.getByRole('button', { name: 'Download metadata…' }).waitFor()
    await screenshot('book-details')
    await details.getByRole('button', { name: 'Edit details' }).click()
    await details.getByLabel('Title', { exact: true }).waitFor()
    await screenshot('edit-metadata')
    await details.getByRole('button', { name: 'Close details' }).click()

    await page.keyboard.press('v')
    const reader = page.getByRole('dialog', { name: 'EPUB reader' })
    await reader.getByRole('heading', { name: 'The brass key' }).waitFor()
    await reader.getByRole('button', { name: 'Contents', exact: true }).waitFor()
    const illustration = reader.getByRole('img', { name: 'A brass key outlined in gold' })
    await illustration.waitFor()
    await illustration.evaluate(async image => {
      await image.decode()
      if (!image.naturalWidth) throw new Error('The EPUB illustration did not decode.')
    })
    await screenshot('epub-reader')
    await reader.getByRole('button', { name: 'Close reader' }).click()

    async function addTab(name) {
      await page.getByRole('button', { name: 'New tab' }).click()
      await page.getByText('Tab actions', { exact: true }).click()
      await page.getByRole('button', { name: 'Rename tab' }).click()
      await page.getByRole('textbox', { name: 'Tab name' }).fill(name)
      await page.getByRole('button', { name: 'Save name' }).click()
      await page.getByRole('tab', { name, selected: true }).waitFor()
      await page.locator('.tab-actions[open]').evaluate(element => { element.open = false })
    }
    await addTab('Cover shelf')
    await addTab('Reading desk')
    await page.getByRole('button', { name: 'List', exact: true }).click()
    await orchard.click()
    await inspector.getByRole('heading', { name: 'The Orchard Key' }).waitFor()
    await screenshot('workspace-tabs')

    await page.getByRole('button', { name: 'Plugins', exact: true }).click()
    const plugins = page.getByRole('dialog', { name: 'Plugins', exact: true })
    await plugins.getByRole('heading', { name: 'Metadata and covers' }).waitFor()
    await plugins.getByRole('heading', { name: 'Sync and storage' }).waitFor()
    await screenshot('plugins-dialog')

    const versions = await app.evaluate(() => process.versions)
    await writeFile(join(output, 'capture-versions.json'), JSON.stringify({ width, height, versions }, null, 2) + '\n')
  } finally {
    await app.close()
  }
}

async function main() {
  assert.equal(process.argv.length, 3, 'Usage: node docs/screenshots/capture.cjs OUTPUT_DIRECTORY')
  const output = resolve(process.argv[2])
  await mkdir(output, { recursive: true })
  const scratch = await mkdtemp(join(tmpdir(), 'passalibre-screenshots-'))
  try {
    await capture(output, await prepareProfile(scratch))
  } finally {
    await rm(scratch, { force: true, recursive: true })
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
