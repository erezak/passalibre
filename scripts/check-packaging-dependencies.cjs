const assert = require('node:assert/strict')
const { execFile } = require('node:child_process')
const { createHash } = require('node:crypto')
const { mkdtemp, mkdir, readFile, rm, writeFile } = require('node:fs/promises')
const { createServer } = require('node:http')
const { createRequire } = require('node:module')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { promisify } = require('node:util')

async function check() {
  const builder = createRequire(require.resolve('electron-builder'))
  const appBuilder = createRequire(builder.resolve('app-builder-lib'))
  const rebuild = createRequire(appBuilder.resolve('@electron/rebuild'))
  const gyp = rebuild.resolve('node-gyp/bin/node-gyp.js')
  const tar = appBuilder('tar')
  const folder = await mkdtemp(join(tmpdir(), 'passalibre-archive-check-'))
  let server
  try {
    const version = '24.0.0'
    const headerDir = `node-v${version}`
    const archive = `node-v${version}-headers.tar.gz`
    const input = join(folder, 'input')
    const output = join(folder, 'output')
    const file = join(folder, archive)
    const header = '#define PASSALIBRE_ARCHIVE_CHECK 1\n'
    await mkdir(join(input, headerDir, 'include', 'node'), { recursive: true })
    await mkdir(output)
    await writeFile(join(input, headerDir, 'include', 'node', 'check.h'), header)
    await tar.create({ file, cwd: input, portable: true, gzip: true }, [headerDir])
    await tar.extract({ file, cwd: output, strip: 1 })
    assert.equal(await readFile(join(output, 'include', 'node', 'check.h'), 'utf8'), header)

    const bytes = await readFile(file)
    const digest = createHash('sha256').update(bytes).digest('hex')
    server = createServer((request, response) => {
      if (request.url === `/v${version}/${archive}`) response.end(bytes)
      else if (request.url === `/v${version}/SHASUMS256.txt`) response.end(`${digest}  ${archive}\n`)
      else response.writeHead(404).end()
    })
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
    const devdir = join(folder, 'headers')
    const { port } = server.address()
    await promisify(execFile)(process.execPath,
      [gyp, 'install', `--target=${version}`, `--devdir=${devdir}`, `--dist-url=http://127.0.0.1:${port}`],
      { timeout: 20_000 })
    assert.equal(await readFile(join(devdir, version, 'include', 'node', 'check.h'), 'utf8'), header)
    console.log('Archive creation, file extraction and checksummed node-gyp header installation passed.')
  } finally {
    if (server?.listening) await new Promise(resolve => server.close(resolve))
    await rm(folder, { recursive: true, force: true })
  }
}

check().catch(error => { console.error(error); process.exitCode = 1 })
