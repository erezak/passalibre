import { lstatSync, mkdirSync, readdirSync, realpathSync, rmdirSync, unlinkSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { bookIdPattern, isBookFormat, type BookFormat } from '../shared/contracts.js'

const managedFilename = 'book.epub'
const labelBytes = 64
const forbidden = /[<>:"/\\|?*\p{Cc}\p{Cs}]/gu
const reserved = /^(?:con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])(?: *\.|$)/i

function storageLabel(value: string, fallback: string) {
  const cleaned = value.normalize('NFC').replace(forbidden, '_').trim()
  let label = ''
  let bytes = 0
  for (const character of cleaned) {
    bytes += Buffer.byteLength(character)
    if (bytes > labelBytes) break
    label += character
  }
  label = label.replace(/[. ]+$/, '')
  if (!label) return fallback
  if (!reserved.test(label)) return label
  // Reserve a byte for the prefix without splitting a UTF-8 character.
  if (Buffer.byteLength(label) === labelBytes) label = [...label].slice(0, -1).join('').replace(/[. ]+$/, '')
  return `_${label}`
}

export function bookStoragePath(id: string, title: string, author?: string) {
  if (!bookIdPattern.test(id)) throw new Error('Invalid book ID.')
  return `${storageLabel(author ?? '', 'Unknown Author')}/${storageLabel(title, 'Untitled')} [${id}]/${managedFilename}`
}

export function bookCopyFilename(title: string, format: BookFormat) {
  return `${storageLabel(title, 'Untitled')}.${format}`
}

export function bookExportStem(title: string, recordId: number) {
  return `${storageLabel(title, 'Untitled')} [${recordId}]`
}

function isStorageLabel(value: string) {
  const normalized = value.normalize('NFC')
  return normalized !== '' && storageLabel(normalized, '') === normalized
}

function bookFolderId(name: string) {
  const suffix = name.slice(-39)
  const id = suffix.slice(2, -1)
  if (suffix.startsWith(' [') && suffix.endsWith(']') &&
      bookIdPattern.test(id) && isStorageLabel(name.slice(0, -39))) return id
}

export function requireDirectory(path: string, create = false) {
  if (create) {
    try {
      mkdirSync(path)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  }
  if (!lstatSync(path).isDirectory()) throw new Error('The managed books folder is unavailable.')
}

export function managedBookPath(
  booksFolder: string,
  id: string,
  storagePath: string,
  mode: 'existing' | 'new' | 'ensure' = 'existing',
  format: BookFormat = 'epub',
  revision: string | null = null,
) {
  const [author, title, file, ...extra] = storagePath.split('/')
  if (extra.length || file !== managedFilename || bookFolderId(title) !== id || !isStorageLabel(author)) {
    throw new Error('Invalid managed EPUB path.')
  }
  if (!isBookFormat(format) || (revision !== null && !bookIdPattern.test(revision))) {
    throw new Error('Invalid managed book file.')
  }
  requireDirectory(booksFolder)
  const authorFolder = join(booksFolder, author)
  requireDirectory(authorFolder, mode !== 'existing')
  const actualAuthor = mode === 'existing' ? authorFolder : realpathSync.native(authorFolder)
  const bookFolder = join(actualAuthor, title)
  if (mode === 'new') mkdirSync(bookFolder)
  else requireDirectory(bookFolder, mode === 'ensure')
  const actualBook = mode === 'existing' ? bookFolder : realpathSync.native(bookFolder)
  return {
    file: join(actualBook, revision ? `book.${revision}.${format}` : `book.${format}`),
    storagePath: `${basename(actualAuthor)}/${basename(actualBook)}/${file}`,
  }
}

export function isStoppedProcess(pid: number) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return false
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ESRCH'
  }
}

export function stagedBookPath(booksFolder: string, stageId: string, pid: number) {
  if (!bookIdPattern.test(stageId) || !Number.isSafeInteger(pid) || pid <= 0) {
    throw new Error('Invalid staged book path.')
  }
  return join(booksFolder, `${stageId}.${pid}.pending`)
}

export function removeUnindexedFile(
  booksFolder: string,
  id: string,
  storagePath: string,
  format: BookFormat,
  staged: string,
  revision: string | null = null,
) {
  try {
    const { file } = managedBookPath(booksFolder, id, storagePath, 'existing', format, revision)
    const source = lstatSync(staged, { throwIfNoEntry: false, bigint: true })
    const target = lstatSync(file, { throwIfNoEntry: false, bigint: true })
    if (source?.isFile() && target?.isFile() && source.ino === target.ino && source.dev === target.dev) {
      unlinkSync(file)
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

export function reconcilePendingCopies(booksFolder: string) {
  requireDirectory(booksFolder)
  for (const entry of readdirSync(booksFolder, { withFileTypes: true })) {
    if (!entry.isFile()) continue
    const parts = entry.name.split('.')
    if (parts.length === 3 && bookIdPattern.test(parts[0]) && parts[2] === 'pending' &&
        /^[1-9]\d*$/.test(parts[1]) && isStoppedProcess(Number(parts[1]))) {
      unlinkSync(join(booksFolder, entry.name))
    }
  }
}

export function removeInterruptedBook(booksFolder: string, id: string, storagePath: string, pid: number, format: BookFormat) {
  if (!isStoppedProcess(pid)) return false
  try {
    const { file } = managedBookPath(booksFolder, id, storagePath, 'existing', format)
    // Delete only the journaled format. The book folder may contain unrelated files.
    try {
      if (lstatSync(file).isFile()) unlinkSync(file)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    removeEmptyBookFolder(dirname(file))
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT'
  }
}

export function removeEmptyBookFolder(path: string) {
  try {
    rmdirSync(path)
  } catch (error) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
  }
}
