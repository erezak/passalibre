import { constants } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { imageSize } from 'image-size'

export interface ThemeResources {
  css: string
  directory: string
  assets: ReadonlySet<string>
}

const stylesheetLimit = 32 * 1024
const imageLimit = 512 * 1024
const maxAssets = 8
const maxImageSide = 2048
const identifier = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$(?!\s)/
const stylesheetName = /^[a-z0-9][a-z0-9_-]{0,47}\.css$(?!\s)/
const imageName = /^[a-z0-9][a-z0-9_-]{0,47}\.(?:png|jpe?g|webp)$(?!\s)/

const selectors = new Set([
  '.workspace', '.sidebar', '.inspector', '.book-tile', '.book-tile:hover', '.cover-placeholder',
])

// Only decoration can be compiled. Values must match an entire allowlisted token.
const color = /^(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|transparent|black|white|currentcolor)$/i
const textColor = /^(?:#(?:[0-9a-f]{3}|[0-9a-f]{6})|black|white|currentcolor)$/i
const values = new Map<string, RegExp>([
  ['background-color', color],
  ['color', textColor],
  ['border-color', color],
  ['border-radius', /^(?:0|(?:[1-9]|[12]\d|3[0-2])px)$/],
  ['border-style', /^(?:solid|dashed|dotted|double|none)$/],
  ['border-width', /^(?:0|[1-4]px)$/],
  ['background-position', /^(?:center|top|right|bottom|left)$/],
  ['background-repeat', /^(?:repeat|repeat-x|repeat-y|no-repeat)$/],
  ['background-size', /^(?:auto|contain|cover)$/],
])

async function readThemeFile(directory: string, name: string, limit: number): Promise<Buffer> {
  const file = join(directory, name)
  try {
    const rootInfo = await lstat(dirname(directory))
    const directoryInfo = await lstat(directory)
    if (!rootInfo.isDirectory() || !directoryInfo.isDirectory()) throw new Error('Invalid theme directory.')
    const before = await lstat(file)
    if (!before.isFile() || before.size > limit) throw new Error('Invalid file type or size.')
    const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
    try {
      const opened = await handle.stat()
      const currentRoot = await lstat(dirname(directory))
      const currentDirectory = await lstat(directory)
      if (!opened.isFile() || opened.size > limit || opened.dev !== before.dev || opened.ino !== before.ino ||
          !currentRoot.isDirectory() || currentRoot.dev !== rootInfo.dev || currentRoot.ino !== rootInfo.ino ||
          !currentDirectory.isDirectory() || currentDirectory.dev !== directoryInfo.dev ||
          currentDirectory.ino !== directoryInfo.ino) {
        throw new Error('Theme resource changed during validation.')
      }
      const bytes = Buffer.alloc(opened.size + 1)
      let length = 0
      while (length < bytes.length) {
        const { bytesRead } = await handle.read(bytes, length, bytes.length - length, null)
        if (bytesRead === 0) break
        length += bytesRead
      }
      if (length !== opened.size) throw new Error('Theme resource changed while being read.')
      return bytes.subarray(0, length)
    } finally {
      await handle.close()
    }
  } catch {
    throw new Error(`Theme file "${name}" must be a regular file within the extension folder and at most ${limit / 1024} KiB.`)
  }
}

export async function readThemeImage(directory: string, name: string): Promise<{ bytes: Uint8Array; mime: string }> {
  if (!imageName.test(name)) throw new Error('Invalid theme image name.')
  const bytes = await readThemeFile(directory, name, imageLimit)
  try {
    const { type, width = 0, height = 0 } = imageSize(bytes)
    if (width < 1 || height < 1 || width > maxImageSide || height > maxImageSide) {
      throw new Error('Invalid image dimensions.')
    }
    const suffix = name.slice(name.lastIndexOf('.') + 1)
    if (type === 'png' && suffix === 'png') return { bytes, mime: 'image/png' }
    if (type === 'webp' && suffix === 'webp') return { bytes, mime: 'image/webp' }
    if (type === 'jpg' && (suffix === 'jpg' || suffix === 'jpeg')) return { bytes, mime: 'image/jpeg' }
    throw new Error('Image format does not match its file name.')
  } catch {
    throw new Error(`Theme image "${name}" must be a matching PNG, JPEG, or WebP image up to ${maxImageSide} pixels per side.`)
  }
}

function withoutComments(source: string) {
  const parts: string[] = []
  let cursor = 0
  while (true) {
    const start = source.indexOf('/*', cursor)
    if (start === -1) break
    const end = source.indexOf('*/', start + 2)
    if (end === -1) throw new Error('Unterminated theme stylesheet comment.')
    parts.push(source.slice(cursor, start), ' ')
    cursor = end + 2
  }
  parts.push(source.slice(cursor))
  return parts.join('')
}

function compileStylesheet(source: string, themeId: string, assets: ReadonlySet<string>) {
  let input = withoutComments(source).trim()
  const rules: string[] = []
  while (input) {
    const block = /^([^{}]+)\{([^{}]+)\}/.exec(input)
    if (!block) throw new Error('Invalid theme rule. Use a supported selector and a declaration block.')
    const [, target, body] = block
    const selector = target.trim()
    if (!selectors.has(selector)) throw new Error('Unsupported theme selector.')

    const declarations: string[] = []
    for (const declaration of body.split(';')) {
      if (!declaration.trim()) continue
      const pair = /^([a-z-]+)\s*:\s*(.+)$/i.exec(declaration.trim())
      if (!pair) throw new Error('Invalid theme declaration.')
      const property = pair[1].toLowerCase()
      let value = pair[2].trim()
      if (property === 'background-image') {
        const match = /^url\("([^"]+)"\)$/.exec(value)
        const name = match?.[1]
        if (!name || !assets.has(name)) throw new Error('Theme background images must reference a declared asset.')
        value = `url("passalibre-theme://theme/${themeId}/assets/${name}")`
      } else if (!values.get(property)?.test(value)) {
        throw new Error('Unsupported theme property or value.')
      }
      declarations.push(`${property}: ${value};`)
    }
    if (declarations.length === 0) throw new Error('Theme rules must contain at least one declaration.')
    rules.push(`[data-theme-id="${themeId}"] ${selector} { ${declarations.join(' ')} }`)
    input = input.slice(block[0].length).trimStart()
  }
  if (rules.length === 0) throw new Error('The theme stylesheet is empty.')
  return rules.join('\n')
}

export async function loadThemeStyles(
  folder: string, extensionId: string, themeId: string, stylesheet: unknown, assets: unknown,
): Promise<ThemeResources | undefined> {
  if (stylesheet === undefined && assets === undefined) return
  if (!identifier.test(extensionId) || extensionId.length > 80 || !identifier.test(themeId) || themeId.length > 80) {
    throw new Error('Invalid theme resource identifier.')
  }
  if (typeof stylesheet !== 'string' || !stylesheetName.test(stylesheet)) {
    throw new Error('A theme stylesheet must be a local CSS file name.')
  }
  const assetNames = assets === undefined ? [] : assets
  if (!Array.isArray(assetNames) || assetNames.length > maxAssets ||
      !assetNames.every(name => typeof name === 'string' && imageName.test(name))) {
    throw new Error(`A theme may declare up to ${maxAssets} local PNG, JPEG, or WebP file names.`)
  }
  if (new Set(assetNames).size !== assetNames.length) {
    throw new Error('Theme asset names must be unique.')
  }
  const approvedAssets = new Set<string>(assetNames)
  const directory = join(folder, extensionId)
  const content = await readThemeFile(directory, stylesheet, stylesheetLimit)
  let source: string
  try {
    source = new TextDecoder('utf-8', { fatal: true }).decode(content)
  } catch {
    throw new Error('The theme stylesheet must be valid UTF-8.')
  }
  const css = compileStylesheet(source, themeId, approvedAssets)
  await Promise.all(assetNames.map(name => readThemeImage(directory, name)))
  return { css, directory, assets: approvedAssets }
}
