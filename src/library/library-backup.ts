import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, mkdtemp, open, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { isBookFormat } from '../shared/contracts.js'
import { parsePortableWorkspace, portableWorkspaceFile as workspaceFile, portableWorkspaceLimit } from '../shared/library-backup.js'
import { managedBookPath } from './book-storage.js'

const manifestFile = 'manifest.json'
const catalogFile = 'library/catalog.sqlite'
const libraryPrefix = 'library/'
const format = 'passalibre-library-backup'
const maxManifestBytes = 128 * 1024 * 1024
const maxEntries = 250_000
const maxExtensionBytes = 512 * 1024
const sha256Pattern = /^[a-f0-9]{64}$/

interface BackupEntry {
  path: string
  bytes: number
  sha256: string
}

function isInside(target: string, directory: string) {
  const path = relative(directory, target)
  return path === '' || (path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path))
}

async function directory(path: string) {
  if (typeof path !== 'string' || !isAbsolute(path) || !(await lstat(path)).isDirectory()) {
    throw new Error('Choose a regular backup folder.')
  }
  return realpath(path)
}

function fileParts(path: string) {
  const parts = path.split('/')
  if (path.length > 1024 || parts.some(part =>
    !part || part === '.' || part === '..' || /[<>:"\\|?*\p{Cc}\p{Cs}]/u.test(part) || part.endsWith('.') || part.endsWith(' '))) {
    throw new Error('This backup contains an invalid file path.')
  }
  return parts
}

async function regularFile(root: string, entry: string) {
  const parts = fileParts(entry)
  const file = join(root, ...parts)
  let parent = root
  for (const part of parts.slice(0, -1)) {
    parent = join(parent, part)
    if (!(await lstat(parent)).isDirectory()) throw new Error('Backup files cannot use symbolic links.')
  }
  const before = await lstat(file, { bigint: true })
  if (!before.isFile()) throw new Error('Backup files must be regular files.')
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const after = await handle.stat({ bigint: true })
    if (!after.isFile() || before.dev !== after.dev || before.ino !== after.ino || await realpath(file) !== file) {
      throw new Error('A backup file changed or points outside its folder.')
    }
    return { handle, before }
  } catch (error) {
    await handle.close()
    throw error
  }
}

async function readJson(root: string, entry: string, maxBytes: number): Promise<unknown> {
  const { handle, before } = await regularFile(root, entry)
  try {
    if (before.size > maxBytes) throw new Error('Backup metadata exceeds its size limit.')
    const bytes = Buffer.alloc(Number(before.size) + 1)
    let offset = 0
    while (offset < bytes.length) {
      const result = await handle.read(bytes, offset, bytes.length - offset, null)
      if (!result.bytesRead) break
      offset += result.bytesRead
    }
    if (offset !== Number(before.size)) throw new Error('Backup metadata changed during reading.')
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, offset)))
  } finally {
    await handle.close()
  }
}

async function copyEntry(source: string, destination: string | undefined, entry: string,
  expected?: Pick<BackupEntry, 'bytes' | 'sha256'>, sourceEntry = entry): Promise<BackupEntry> {
  const { handle, before } = await regularFile(source, sourceEntry)
  try {
    const file = destination && join(destination, ...fileParts(entry))
    if (file) await mkdir(dirname(file), { recursive: true, mode: 0o700 })
    if (expected && before.size !== BigInt(expected.bytes)) throw new Error('A backup file has the wrong size.')
    const hash = createHash('sha256')
    let bytes = 0
    const output = file ? await open(file, 'wx', 0o600) : undefined
    try {
      const buffer = Buffer.allocUnsafe(256 * 1024)
      while (true) {
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, null)
        if (!bytesRead) break
        bytes += bytesRead
        if (BigInt(bytes) > before.size) throw new Error('A backup file grew while it was being copied.')
        hash.update(buffer.subarray(0, bytesRead))
        if (output) {
          let offset = 0
          while (offset < bytesRead) {
            const { bytesWritten } = await output.write(buffer, offset, bytesRead - offset, null)
            if (!bytesWritten) throw new Error('Could not finish writing a backup file.')
            offset += bytesWritten
          }
        }
      }
      await output?.sync()
    } finally {
      await output?.close()
    }
    const after = await handle.stat({ bigint: true })
    const sha256 = hash.digest('hex')
    if (before.size !== BigInt(bytes) || after.mtimeNs !== before.mtimeNs || after.ctimeNs !== before.ctimeNs ||
        (expected && expected.sha256 !== sha256)) {
      throw new Error('A backup file failed checksum verification.')
    }
    return { path: entry, bytes, sha256 }
  } finally {
    await handle.close()
  }
}

function catalogEntries(root: string, booksFolder = join(root, 'library', 'books')): BackupEntry[] {
  const database = new DatabaseSync(join(root, catalogFile), { readOnly: true })
  try {
    database.exec('PRAGMA trusted_schema = OFF; PRAGMA query_only = ON;')
    const schema = database.prepare('PRAGMA user_version').get()?.user_version
    if (schema !== 9 && schema !== 10 && schema !== 11) throw new Error('This backup contains an unsupported catalog version.')
    if (database.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok' ||
        database.prepare('PRAGMA foreign_key_check').get()) {
      throw new Error('This backup contains a damaged catalog.')
    }
    const tables = database.prepare("SELECT name, type, strict FROM pragma_table_list WHERE schema = 'main' AND name NOT LIKE 'sqlite_%'").all()
    const required = new Set(['books', 'settings', 'book_formats', 'pending_book_files', 'pending_books', 'book_record_ids'])
    if (schema === 11) required.add('book_plugin_fields')
    if (tables.length !== required.size || tables.some(({ name, type, strict }) =>
      type !== 'table' || strict !== 1 || typeof name !== 'string' || !required.has(name))) {
      throw new Error('This backup contains an unsupported catalog schema.')
    }
    const triggers = database.prepare("SELECT name, sql FROM sqlite_schema WHERE type = 'trigger'").all()
    const trigger = 'CREATE TRIGGER books_assign_record_id AFTER INSERT ON books BEGIN INSERT INTO book_record_ids (book_id) VALUES (new.id); END'
    if (triggers.length !== 1 || triggers[0].name !== 'books_assign_record_id' ||
        String(triggers[0].sql).replace(/\s+/gu, ' ').trim() !== trigger) {
      throw new Error('This backup contains unexpected catalog triggers.')
    }
    if (database.prepare('SELECT id FROM pending_books LIMIT 1').get() ||
        database.prepare('SELECT stage_id FROM pending_book_files LIMIT 1').get()) {
      throw new Error('This backup contains unfinished catalog operations.')
    }
    const entries: BackupEntry[] = []
    for (const row of database.prepare(`
      SELECT id, storage_path, format, file_revision, byte_length, sha256
      FROM book_formats JOIN books ON id = book_id
    `).iterate()) {
      if (entries.length >= maxEntries || typeof row.id !== 'string' || typeof row.storage_path !== 'string' ||
          !isBookFormat(row.format) || (row.file_revision !== null && typeof row.file_revision !== 'string') ||
          typeof row.byte_length !== 'number' || !Number.isSafeInteger(row.byte_length) ||
          row.byte_length < 1 || row.byte_length > 512 * 1024 * 1024 ||
          typeof row.sha256 !== 'string' || !sha256Pattern.test(row.sha256)) {
        throw new Error('This backup contains an invalid catalog file record.')
      }
      const { file } = managedBookPath(booksFolder, row.id, row.storage_path, 'existing', row.format, row.file_revision)
      const path = `library/books/${relative(booksFolder, file).split(sep).join('/')}`
      entries.push({ path, bytes: row.byte_length, sha256: row.sha256 })
    }
    return entries
  } finally {
    database.close()
  }
}

function isExtensionFile(path: string) {
  return /^library\/extensions\/(?:[^/]+\.json|[a-z0-9][a-z0-9.-]*\/[a-z0-9_-]+\.(?:css|png|jpe?g|webp))$/.test(path)
}

async function extensionEntries(root: string) {
  const folder = join(root, 'extensions')
  const entries = []
  try {
    if (!(await lstat(folder)).isDirectory()) throw new Error('The extensions folder cannot be a symbolic link.')
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error('Backup files cannot use symbolic links.')
      const name = `library/extensions/${entry.name}`
      if (entry.isDirectory() && /^[a-z0-9][a-z0-9.-]*$/.test(entry.name)) {
        for (const asset of await readdir(join(folder, entry.name), { withFileTypes: true })) {
          if (isExtensionFile(`${name}/${asset.name}`)) entries.push(`${name}/${asset.name}`)
        }
      } else if (isExtensionFile(name)) entries.push(name)
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  return entries
}

async function inFreshFolder(parent: string, label: string, prepare: (stage: string) => Promise<void>) {
  const stage = await mkdtemp(join(parent, '.passalibre-incomplete-'))
  try {
    await mkdir(join(stage, 'library', 'books'), { recursive: true, mode: 0o700 })
    await prepare(stage)
    const date = new Date().toISOString().replace(/[:.]/g, '-')
    const result = join(parent, `Passalibre-${label}-${date}-${randomUUID()}`)
    await rename(stage, result)
    return result
  } catch (error) {
    await rm(stage, { recursive: true, force: true })
    throw error
  }
}

function checkFileEntry(value: unknown): BackupEntry {
  if (!value || typeof value !== 'object') throw new Error('This backup contains an invalid manifest entry.')
  const { path, bytes, sha256 } = value as Partial<BackupEntry>
  if (typeof path !== 'string' || typeof bytes !== 'number' || !Number.isSafeInteger(bytes) || bytes < 0 ||
      typeof sha256 !== 'string' || !sha256Pattern.test(sha256)) {
    throw new Error('This backup contains an invalid manifest entry.')
  }
  fileParts(path)
  if (path !== catalogFile && path !== workspaceFile && !path.startsWith('library/books/') && !isExtensionFile(path)) {
    throw new Error('This backup contains an unsupported file.')
  }
  if (isExtensionFile(path) && bytes > maxExtensionBytes) throw new Error('An extension exceeds the backup size limit.')
  return { path, bytes, sha256 }
}

async function readManifest(source: string) {
  const raw = await readJson(source, manifestFile, maxManifestBytes)
  if (!raw || typeof raw !== 'object') throw new Error('This folder does not contain a Passalibre backup.')
  const manifest = raw as { format?: unknown; version?: unknown; files?: unknown }
  if (manifest.format !== format || manifest.version !== 1 || !Array.isArray(manifest.files) ||
      manifest.files.length > maxEntries) throw new Error('This folder does not contain a supported Passalibre backup.')
  const files = new Map<string, BackupEntry>()
  for (const item of manifest.files) {
    const entry = checkFileEntry(item)
    if (files.has(entry.path)) throw new Error('This backup contains duplicate files.')
    files.set(entry.path, entry)
  }
  if (!files.has(catalogFile) || !files.has(workspaceFile)) throw new Error('This backup is missing required files.')
  return files
}

export async function createBackup(database: DatabaseSync, library: string, parent: string, state: Record<string, string>) {
  const workspace = JSON.stringify(parsePortableWorkspace(state))
  const destination = await directory(parent)
  if (isInside(destination, library)) throw new Error('Choose a backup destination outside this library.')
  return inFreshFolder(destination, 'backup', async stage => {
    const snapshot = join(stage, catalogFile)
    database.prepare('VACUUM INTO ?').run(snapshot)
    const saved = new DatabaseSync(snapshot)
    try {
      saved.exec('DELETE FROM pending_books; DELETE FROM pending_book_files;')
    } finally {
      saved.close()
    }
    const bookEntries = catalogEntries(stage, join(library, 'books'))
    const entries = [await copyEntry(stage, undefined, catalogFile)]
    await writeFile(join(stage, workspaceFile), workspace, { flag: 'wx', mode: 0o600 })
    entries.push(await copyEntry(stage, undefined, workspaceFile))
    for (const entry of bookEntries) {
      entries.push(await copyEntry(library, stage, entry.path, entry, entry.path.slice(libraryPrefix.length)))
    }
    for (const path of await extensionEntries(library)) {
      const entry = path.slice(libraryPrefix.length)
      const info = await lstat(join(library, ...fileParts(entry)))
      if (info.size > maxExtensionBytes) throw new Error('An extension exceeds the backup size limit.')
      entries.push(await copyEntry(library, stage, path, undefined, entry))
    }
    if (entries.length > maxEntries) throw new Error('This library exceeds the backup file count limit.')
    const manifest = JSON.stringify({ format, version: 1, files: entries })
    if (Buffer.byteLength(manifest) > maxManifestBytes) throw new Error('This library exceeds the backup manifest size limit.')
    await writeFile(join(stage, manifestFile), manifest, { flag: 'wx', mode: 0o600 })
  })
}

export async function restoreBackup(source: string, parent: string, library: string) {
  const from = await directory(source)
  const destination = await directory(parent)
  if (isInside(destination, library) || isInside(from, library) || isInside(destination, from)) {
    throw new Error('Choose separate folders outside the current library and backup.')
  }
  const files = await readManifest(from)
  return inFreshFolder(destination, 'restored', async stage => {
    for (const name of [catalogFile, workspaceFile]) await copyEntry(from, stage, name, files.get(name))
    parsePortableWorkspace(await readJson(stage, workspaceFile, portableWorkspaceLimit))
    for (const entry of files.values()) {
      if (entry.path !== catalogFile && entry.path !== workspaceFile) {
        await copyEntry(from, stage, entry.path, entry)
      }
    }
    const indexed = new Map(catalogEntries(stage).map(entry => [entry.path, entry]))
    for (const entry of indexed.values()) {
      const file = files.get(entry.path)
      if (!file || file.sha256 !== entry.sha256 || file.bytes !== entry.bytes) {
        throw new Error('The backup catalog does not match its book files.')
      }
    }
    for (const path of files.keys()) {
      if (path.startsWith('library/books/') && !indexed.has(path)) throw new Error('The backup contains unindexed book files.')
    }
  })
}
