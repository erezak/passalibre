const { createHash } = require('node:crypto')
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const ts = require('typescript')

const desktop = join(__dirname, '..', 'dist', 'desktop', 'desktop')
const catalogFile = join(desktop, 'official-plugin-catalog.js')
const { bundledOfficialPlugins, maxOfficialPluginBytes, officialPluginFormat, officialPluginModules, officialPluginRelease, officialThemeFiles, officialPluginRuntimes } = require(catalogFile)
const destination = join(__dirname, '..', 'release', 'plugins')
const bundled = join(desktop, 'bundled-plugin-packages')
mkdirSync(bundled, { recursive: true })
const pins = {}

mkdirSync(destination, { recursive: true })
for (const [id, filenames] of Object.entries({ ...officialPluginModules, ...officialThemeFiles })) {
  const isTheme = Object.hasOwn(officialThemeFiles, id)
  const folder = isTheme ? join(__dirname, '..', 'resources', 'official-plugins', id) : id === 'onedrive' ? desktop : join(desktop, 'plugins')
  const renderer = officialPluginRuntimes[id]?.renderer
  const entries = Object.fromEntries([...filenames, ...(renderer ? [renderer] : [])].map(name => {
    if (officialPluginRuntimes[id]?.renderer === name) {
      const source = join(__dirname, '..', 'src', 'renderer', 'plugins', id + '-ui.tsx')
      return [name, ts.transpileModule(readFileSync(source, 'utf8'), {
        fileName: source,
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React },
      }).outputText.replace(/\r\n/g, '\n')]
    }
    const bytes = readFileSync(join(folder, name))
    return [name, name.endsWith('.png') ? bytes.toString('base64') : bytes.toString('utf8').replace(/\r\n/g, '\n')]
  }))
  const view = officialPluginRuntimes[id]?.renderer
    ? JSON.parse(readFileSync(join(__dirname, '..', 'src', 'renderer', 'plugins', id + '-ui.json'), 'utf8'))
    : undefined
  const groupingFile = join(__dirname, '..', 'resources', 'official-plugins', id, 'group-by.json')
  const groupBy = existsSync(groupingFile) ? JSON.parse(readFileSync(groupingFile, 'utf8')) : undefined
  const payload = Buffer.from(JSON.stringify({
    format: officialPluginFormat, id, version: officialPluginRelease(id), view, groupBy, [isTheme ? 'files' : 'modules']: entries,
  }) + '\n')
  if (payload.length > maxOfficialPluginBytes) throw new Error(`Official plugin ${id} exceeds the package size limit.`)
  writeFileSync(join(destination, `${id}.passalibre-plugin.json`), payload)
  if (bundledOfficialPlugins.includes(id)) writeFileSync(join(bundled, id + '.json'), payload)
  pins[id] = { bytes: payload.length, sha256: createHash('sha256').update(payload).digest('hex') }
}

const compileOutput = readFileSync(catalogFile, 'utf8')
const pinAssignment = /^exports\.officialPluginPins = \{.*\};\r?$/m
if (!pinAssignment.test(compileOutput)) throw new Error('The compiled official plugin catalog lacks its pin assignment.')
writeFileSync(catalogFile, compileOutput.replace(pinAssignment, `exports.officialPluginPins = ${JSON.stringify(pins)};`))
