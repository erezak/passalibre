const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { mkdirSync, writeFileSync } = require('node:fs')
const { mkdtemp, readFile, rm } = require('node:fs/promises')
const { arch, cpus, platform, release, tmpdir, totalmem } = require('node:os')
const { dirname, join, resolve } = require('node:path')
const { performance } = require('node:perf_hooks')
const { setTimeout: delay } = require('node:timers/promises')
const { DatabaseSync } = require('node:sqlite')
const { parseArgs } = require('node:util')
const { _electron: electron } = require('playwright-core')
const { Catalog, bookStoragePath } = require('../dist/desktop/library/catalog.js')
const { makeEpub, png } = require('../tests/fixtures.cjs')

const root = resolve(__dirname, '..')
const author = 'Ada Grove'
const importedAt = '2026-01-01T00:00:00.000Z'
const emptyFileDigest = createHash('sha256').digest('hex')

function titleFor(index) {
  return `Benchmark Volume ${String(index).padStart(6, '0')}`
}

async function seedLibrary(profile, size) {
  const folder = join(profile, 'library')
  const catalog = await Catalog.open(folder)
  catalog.close()

  const database = new DatabaseSync(join(folder, 'catalog.sqlite'))
  try {
    const insert = database.prepare(
      'INSERT INTO books (id, title, authors_json, search_text, imported_at, cover, cover_mime, storage_path) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    )
    const fingerprint = database.prepare("INSERT INTO book_formats (book_id, format, byte_length, sha256) VALUES (?, 'epub', 0, ?)")
    database.exec('BEGIN')
    for (let index = 0; index < size; index++) {
      const title = titleFor(index)
      const id = `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`
      const storagePath = bookStoragePath(id, title, author)
      const cover = index % 3 === 0 ? png : null
      insert.run(id, title, JSON.stringify([author]), `${title.toLowerCase()} ${author.toLowerCase()}`, importedAt,
        cover, cover ? 'image/png' : null, storagePath)
      fingerprint.run(id, emptyFileDigest)
      // Use realistic managed paths inside the benchmark profile.
      const file = join(folder, 'books', storagePath)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, '')
    }
    database.exec('COMMIT')
  } finally {
    database.close()
  }
}

function launch(profile, executable) {
  const args = executable ? [] : [root]
  if (process.env.PASSALIBRE_TEST_HEADLESS === '1') args.push('--ozone-platform=headless')
  args.push(`--user-data-dir=${profile}`)
  return electron.launch({ executablePath: executable ?? require('electron'), args, timeout: 30_000 })
}

function card(page, index) {
  return page.getByRole('button', { name: `${titleFor(index)} ${author}`, exact: true })
}

async function afterPaint(page) {
  await page.evaluate(() => new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('The desktop window did not produce animation frames.')), 5000)
    requestAnimationFrame(() => requestAnimationFrame(() => {
      clearTimeout(timeout)
      resolve()
    }))
  }))
}

async function readyWindow(application, profile) {
  const page = await application.firstWindow({ timeout: 20_000 })
  page.setDefaultTimeout(20_000)
  assert.equal(await application.evaluate(({ app }) => app.getPath('userData')), profile)
  await card(page, 0).waitFor({ state: 'visible' })
  await afterPaint(page)
  return page
}

async function time(samples, operation) {
  const start = performance.now()
  await operation()
  samples.push(performance.now() - start)
}

function round(value) {
  return Number(value.toFixed(2))
}

function summarize(samples) {
  assert(samples.length > 0, 'Expected at least one timing sample.')
  const ordered = [...samples].sort((left, right) => left - right)
  return {
    samples: samples.length,
    p50: round(ordered[Math.ceil(ordered.length * 0.5) - 1]),
    p95: round(ordered[Math.ceil(ordered.length * 0.95) - 1]),
    max: round(ordered.at(-1)),
  }
}

async function measureFrames(page, frames) {
  return page.locator('.workspace').evaluate((workspace, frames) => new Promise((resolve, reject) => {
    const range = workspace.scrollHeight - workspace.clientHeight
    if (range <= 0) {
      reject(new Error('The benchmark needs a scrollable cover grid.'))
      return
    }
    const intervals = []
    let previous
    let direction = 1
    let handle
    const timeout = setTimeout(() => {
      cancelAnimationFrame(handle)
      reject(new Error('Timed out while measuring cover grid frame intervals.'))
    }, Math.max(10_000, frames * 150))
    function step(now) {
      if (previous !== undefined) intervals.push(now - previous)
      if (intervals.length === frames) {
        clearTimeout(timeout)
        resolve(intervals)
        return
      }
      previous = now
      if (workspace.scrollTop >= range) direction = -1
      if (workspace.scrollTop <= 0) direction = 1
      workspace.scrollTop += 48 * direction
      handle = requestAnimationFrame(step)
    }
    handle = requestAnimationFrame(step)
  }), frames)
}

async function measureMemory(application) {
  const processes = await application.evaluate(({ app }) => app.getAppMetrics().map(metric => ({
    pid: metric.pid, type: metric.type, workingSetKiB: metric.memory?.workingSetSize,
  })))
  if (platform() === 'linux') {
    await Promise.all(processes.map(async process => {
      const rollup = await readFile(`/proc/${process.pid}/smaps_rollup`, 'utf8').catch(() => '')
      const match = /^Pss:\s+(\d+) kB$/m.exec(rollup)
      process.proportionalSetKiB = match ? Number(match[1]) : null
    }))
  }
  const hasMainAndRenderer = processes.some(process => process.type === 'Browser') &&
    processes.some(process => process.type === 'Tab')
  const totalMiB = field => hasMainAndRenderer && processes.every(process => process[field] > 0)
    ? round(processes.reduce((total, process) => total + process[field], 0) / 1024) : null
  return {
    totalWorkingSetMiB: totalMiB('workingSetKiB'),
    totalProportionalSetMiB: totalMiB('proportionalSetKiB'),
    processes,
  }
}

async function importWhileRecordingFrames(application, page, files) {
  await application.evaluate(({ dialog }, filePaths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths })
  }, files)
  await page.evaluate(() => {
    const intervals = []
    let handle
    let previous
    function sample(now) {
      if (previous !== undefined) intervals.push(now - previous)
      previous = now
      handle = requestAnimationFrame(sample)
    }
    handle = requestAnimationFrame(sample)
    globalThis.passalibreBenchmarkFrames = () => {
      cancelAnimationFrame(handle)
      delete globalThis.passalibreBenchmarkFrames
      return intervals
    }
  })

  const start = performance.now()
  const batchSize = files.length
  await page.getByRole('button', { name: /Import EPUBs/ }).click()
  await page.getByText(`Imported ${batchSize} ${batchSize === 1 ? 'book' : 'books'}.`, { exact: true }).waitFor()
  await afterPaint(page)
  return {
    elapsedMs: round(performance.now() - start),
    frameIntervalsMs: summarize(await page.evaluate(() => globalThis.passalibreBenchmarkFrames())),
  }
}

async function benchmark(profile, { size, samples, frames, batchSize, executable }) {
  const importFiles = await Promise.all(Array.from({ length: batchSize }, async (_, index) => {
    const file = join(profile, `import-${index}.epub`)
    await makeEpub(file, { title: `Import fixture ${index}` })
    return file
  }))
  const startup = []
  const initial = await launch(profile, executable)
  try {
    await readyWindow(initial, profile)
  } finally {
    await initial.close()
  }

  let application
  let page
  try {
    for (let trial = 0; trial < samples; trial++) {
      await time(startup, async () => {
        application = await launch(profile, executable)
        page = await readyWindow(application, profile)
      })
      if (trial + 1 < samples) {
        await application.close()
        application = undefined
      }
    }
    await delay(500)
    const idleMemory = await measureMemory(application)
    const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight, devicePixelRatio }))
    const switchTheme = page.getByLabel('Appearance')
    const search = page.getByRole('searchbox')
    const allBooks = page.getByRole('tab', { name: 'All Books', exact: true })
    const alternate = page.getByRole('tab', { name: 'Library 1', exact: true })
    await page.getByRole('button', { name: 'New tab', exact: true }).click()
    const searches = []
    const switches = []
    const themes = []

    async function showTab(tab, index) {
      await tab.click()
      await card(page, index).waitFor({ state: 'visible' })
      await afterPaint(page)
    }

    for (let trial = 0; trial < samples; trial++) {
      const index = Math.floor(size / 2) + trial
      await time(searches, async () => {
        await search.fill(titleFor(index))
        await card(page, index).waitFor({ state: 'visible' })
        await afterPaint(page)
      })
      await time(switches, () => showTab(allBooks, 0))
      await time(switches, () => showTab(alternate, index))
      const appearance = trial % 2 === 0 ? 'dark' : 'light'
      await time(themes, async () => {
        await switchTheme.selectOption(`passalibre.${appearance}`)
        await page.locator(`[data-theme=${appearance}]`).waitFor({ state: 'visible' })
        await afterPaint(page)
      })
    }

    await showTab(allBooks, 0)
    const spacing = await measureFrames(page, frames)
    const scrolling = {
      frameIntervalsMs: summarize(spacing),
      meanFps: round(1000 * spacing.length / spacing.reduce((sum, delta) => sum + delta, 0)),
      intervalsOver20ms: spacing.filter(delta => delta > 20).length,
    }
    await page.locator('.workspace').evaluate(workspace => { workspace.scrollTop = 0 })
    await card(page, 0).waitFor({ state: 'visible' })
    const importing = await importWhileRecordingFrames(application, page, importFiles)
    return {
      viewport,
      launchToFirstCardMs: summarize(startup),
      searchToFirstResultMs: summarize(searches),
      tabSwitchToFirstCardMs: summarize(switches),
      themeSwitchMs: summarize(themes),
      idleMemory,
      scrolling,
      importing,
    }
  } finally {
    await application?.close()
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      size: { type: 'string' },
      sizes: { type: 'string' },
      samples: { type: 'string', default: '5' },
      frames: { type: 'string', default: '120' },
      'import-files': { type: 'string', default: '10' },
      executable: { type: 'string' },
      json: { type: 'boolean', default: false },
    },
  })
  function integer(option, value, min, max) {
    assert(Number.isSafeInteger(value) && value >= min && value <= max, `--${option} must be between ${min} and ${max}.`)
    return value
  }
  assert(!(values.size && values.sizes), 'Choose either --size or --sizes.')
  const sizes = (values.sizes ?? values.size ?? '50000').split(',')
    .map(size => integer('sizes', Number(size), 200, 100_000))
  const executablePath = values.executable ?? process.env.PASSALIBRE_TEST_EXECUTABLE
  const config = {
    samples: integer('samples', Number(values.samples), 1, 30),
    frames: integer('frames', Number(values.frames), 2, 600),
    batchSize: integer('import-files', Number(values['import-files']), 1, 50),
    executable: executablePath ? resolve(executablePath) : undefined,
  }
  const environment = { platform: platform(), release: release(), arch: arch(), node: process.version,
    cpu: cpus()[0]?.model, logicalCpus: cpus().length, memoryGiB: round(totalmem() / 1024 ** 3),
    executableType: config.executable ? 'packaged' : 'development',
    headless: process.env.PASSALIBRE_TEST_HEADLESS === '1' }
  const tiers = []
  for (const size of sizes) {
    const folder = await mkdtemp(join(tmpdir(), 'passalibre-desktop-benchmark-'))
    try {
      await seedLibrary(folder, size)
      const metrics = await benchmark(folder, { size, ...config })
      tiers.push({ books: size, ...metrics })
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  }
  const workload = { samples: config.samples, frames: config.frames, importFiles: config.batchSize }
  if (values.json) {
    console.log(JSON.stringify({ environment, workload, tiers }, null, 2))
    return
  }

  console.log('Passalibre desktop benchmark', environment, workload)
  console.log('Latency and frame intervals are in milliseconds.')
  for (const metrics of tiers) {
    console.log(`${metrics.books.toLocaleString('en-US')} books`, metrics.viewport)
    console.table({
      launchToFirstCard: metrics.launchToFirstCardMs,
      searchToFirstResult: metrics.searchToFirstResultMs,
      tabSwitchToFirstCard: metrics.tabSwitchToFirstCardMs,
      themeSwitch: metrics.themeSwitchMs,
      scrollingFrameIntervals: metrics.scrolling.frameIntervalsMs,
      importFrameIntervals: metrics.importing.frameIntervalsMs,
    })
    console.log('Idle process working sets', metrics.idleMemory)
    console.log('Scrolling', metrics.scrolling)
    console.log('Import', metrics.importing)
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
