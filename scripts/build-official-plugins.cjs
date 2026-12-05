const { createHash } = require('node:crypto')
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const desktop = join(__dirname, '..', 'dist', 'desktop', 'desktop')
const catalogFile = join(desktop, 'official-plugin-catalog.js')
const { maxOfficialPluginBytes, officialPluginFormat, officialPluginModules, officialPluginRelease } = require(catalogFile)
const destination = join(__dirname, '..', 'release', 'plugins')
const pins = {}

mkdirSync(destination, { recursive: true })
for (const [id, filenames] of Object.entries(officialPluginModules)) {
  const modules = Object.fromEntries(filenames.map(name => [
    name,
    readFileSync(join(desktop, 'plugins', name), 'utf8').replace(/\r\n/g, '\n'),
  ]))
  const payload = Buffer.from(JSON.stringify({ format: officialPluginFormat, id, version: officialPluginRelease, modules }) + '\n')
  if (payload.length > maxOfficialPluginBytes) throw new Error(`Official plugin ${id} exceeds the package size limit.`)
  writeFileSync(join(destination, `${id}.passalibre-plugin.json`), payload)
  pins[id] = { bytes: payload.length, sha256: createHash('sha256').update(payload).digest('hex') }
}

const compileOutput = readFileSync(catalogFile, 'utf8')
const pinAssignment = /^exports\.officialPluginPins = \{.*\};\r?$/m
if (!pinAssignment.test(compileOutput)) throw new Error('The compiled official plugin catalog lacks its pin assignment.')
writeFileSync(catalogFile, compileOutput.replace(pinAssignment, `exports.officialPluginPins = ${JSON.stringify(pins)};`))
