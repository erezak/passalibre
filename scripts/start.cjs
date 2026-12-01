const { spawnSync } = require('node:child_process')
const { mkdirSync } = require('node:fs')
const { homedir } = require('node:os')
const { join, resolve } = require('node:path')

const projectDir = resolve(__dirname, '..')

async function buildMacDevelopmentApp() {
  const { build, Platform } = require('electron-builder')
  let bundle
  await build({
    projectDir,
    targets: Platform.MAC.createTarget('dir'),
    publish: 'never',
    config: {
      directories: { output: 'release/dev-mac' },
      mac: { identity: '-', notarize: false },
      async afterPack({ appOutDir, packager }) {
        bundle = join(appOutDir, `${packager.appInfo.productFilename}.app`)
      },
    },
  })
  if (!bundle) throw new Error('The Passalibre development bundle was not built.')
  return bundle
}

async function start() {
  const args = process.argv.slice(2)
  if (args[0] === '--') args.shift()
  let executable
  if (process.platform === 'darwin') {
    const bundle = await buildMacDevelopmentApp()
    executable = join(bundle, 'Contents', 'MacOS', 'Passalibre')
    if (!args.some(arg => arg === '--user-data-dir' || arg.startsWith('--user-data-dir='))) {
      // The unbundled app used the package name for its profile.
      const profile = join(homedir(), 'Library', 'Application Support', 'passalibre')
      mkdirSync(profile, { recursive: true })
      args.unshift(`--user-data-dir=${profile}`)
    }
  } else {
    executable = require('electron')
    args.unshift(projectDir)
  }

  const result = spawnSync(executable, args, { cwd: projectDir, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.signal) process.kill(process.pid, result.signal)
  else process.exitCode = result.status ?? 1
}

if (require.main === module) {
  start().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}

module.exports = { buildMacDevelopmentApp }
