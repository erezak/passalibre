const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { createReadStream } = require('node:fs')
const { copyFile, mkdir, readFile, readdir, stat, writeFile } = require('node:fs/promises')
const { basename, join } = require('node:path')

const packages = [
  { runner: 'macOS-ARM64', platform: 'darwin', arch: 'arm64', extension: '.zip', name: 'Passalibre-macos-arm64.zip' },
  { runner: 'Windows-X64', platform: 'win32', arch: 'x64', extension: '.exe', name: 'Passalibre-windows-x64.exe' },
  { runner: 'Linux-X64', platform: 'linux', arch: 'x64', extension: '.AppImage', name: 'Passalibre-linux-x64.AppImage' },
]

async function digest(file) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

async function prepare(input, output, commit) {
  assert.match(commit, /^[a-f0-9]{40}$/)
  const prefix = 'passalibre-preview-'
  assert.deepEqual((await readdir(input)).sort(), packages.map(entry => prefix + entry.runner).sort())
  const lock = await readFile('pnpm-lock.yaml', 'utf8')
  const lockHash = createHash('sha256').update(lock).digest('hex')
  const windowsHash = createHash('sha256').update(lock.replace(/\r?\n/g, '\r\n')).digest('hex')
  await mkdir(output)
  const records = []
  for (const { runner, platform, arch, extension, name } of packages) {
    const folder = join(input, prefix + runner)
    const evidence = JSON.parse(await readFile(join(folder, 'build-evidence.json'), 'utf8'))
    const runtime = JSON.parse(await readFile(join(folder, 'runtime.json'), 'utf8'))
    assert.equal(evidence.commit, commit)
    assert.equal(evidence.runner.platform, platform)
    assert.equal(evidence.runner.arch, arch)
    assert.equal(evidence.packageManager, require('../package.json').packageManager)
    assert.ok(evidence.lockfileSha256 === lockHash ||
      (platform === 'win32' && evidence.lockfileSha256 === windowsHash), 'Unexpected lockfile')
    assert.deepEqual(evidence.runtime, runtime)
    for (const field of ['electron', 'chrome', 'node', 'v8']) assert.ok(runtime[field])
    const original = evidence.artifact.name
    assert.equal(original, basename(original))
    assert.match(original, /^[a-zA-Z0-9][a-zA-Z0-9 ._+-]+$/)
    assert.ok(original.endsWith(extension))
    assert.deepEqual((await readdir(folder)).sort(), [original, 'build-evidence.json', 'runtime.json'].sort())
    const file = join(folder, original)
    assert.ok((await stat(file)).size > 0)
    const target = join(output, name)
    await copyFile(file, target)
    const sha256 = await digest(target)
    assert.equal(sha256, evidence.artifact.sha256)
    records.push({ ...evidence, artifact: { name, originalName: original, sha256 } })
  }
  await writeFile(join(output, 'SHA256SUMS.txt'), records.map(({ artifact }) =>
    `${artifact.sha256}  ${artifact.name}\n`).join(''))
  await writeFile(join(output, 'build-evidence.json'), JSON.stringify({ commit, packages: records }, null, 2) + '\n')
}

prepare(process.argv[2], process.argv[3], process.env.GITHUB_SHA)
  .catch(error => { console.error(error.message); process.exitCode = 1 })
