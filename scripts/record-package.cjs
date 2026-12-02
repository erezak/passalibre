const { createHash } = require('node:crypto')
const { createReadStream } = require('node:fs')
const { copyFile, readFile, writeFile } = require('node:fs/promises')
const { basename, join } = require('node:path')

async function sha256(file) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

async function record(artifact) {
  const directory = 'release/verified-package'
  const runtime = JSON.parse(await readFile(join(directory, 'runtime.json'), 'utf8'))
  if (!runtime.electron || !runtime.chrome || !runtime.node || !runtime.v8) {
    throw new Error('The packaged runtime version inventory is incomplete.')
  }
  const name = basename(artifact)
  const destination = join(directory, name)
  await copyFile(artifact, destination)
  const evidence = {
    commit: process.env.GITHUB_SHA,
    runner: { platform: process.platform, arch: process.arch, image: process.env.ImageOS, imageVersion: process.env.ImageVersion },
    buildNode: process.version,
    packageManager: require('../package.json').packageManager,
    lockfileSha256: await sha256('pnpm-lock.yaml'),
    artifact: { name, sha256: await sha256(destination) },
    runtime,
  }
  await writeFile(join(directory, 'build-evidence.json'), JSON.stringify(evidence, null, 2) + '\n')
}

record(process.argv[2]).catch(error => { console.error(error.message); process.exitCode = 1 })
