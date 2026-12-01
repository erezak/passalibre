import { createHash, randomUUID } from 'node:crypto'
import { constants, renameSync } from 'node:fs'
import { chmod, copyFile, lstat, mkdir, open, opendir, realpath, rm, type FileHandle } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { bookIdPattern, bookPageSize, legacyLibraryMessage, parseBookEditRequest, parseBookPageRequest, type Book, type BookMetadata, type BookPage, type BookSort, type ImportResult, type Workspace } from '../shared/contracts.js'
import { bookStoragePath, managedBookPath, reconcilePendingCopies, removeEmptyBookFolder, removeInterruptedBook, requireDirectory } from './book-storage.js'
import type { Cover } from './epub.js'
import { loadExtensions } from './extensions.js'
import { readThemeImage } from './theme-styles.js'

export { bookStoragePath } from './book-storage.js'

const maxBookBytes = 512 * 1024 * 1024
const defaultTheme = 'passalibre.light'
const bookProjection = 'id, title, authors_json, imported_at, cover IS NOT NULL AS has_cover'
const bookOrders: Record<BookSort, string> = {
  'title-asc': 'ORDER BY title COLLATE NOCASE, id',
  'title-desc': 'ORDER BY title COLLATE NOCASE DESC, id DESC',
  'added-asc': 'ORDER BY imported_at, id',
  'added-desc': 'ORDER BY imported_at DESC, id DESC',
}
const fingerprintSchema = `
  CREATE TABLE book_fingerprints (
    book_id TEXT PRIMARY KEY REFERENCES books(id) ON DELETE CASCADE,
    byte_length INTEGER NOT NULL,
    sha256 TEXT NOT NULL
  ) STRICT;
  CREATE INDEX book_fingerprints_content ON book_fingerprints(byte_length, sha256);
`

interface BookRow {
  id: string
  title: string
  authors_json: string
  imported_at: string
  has_cover: number
}

const searchKey = (text: string) => text.normalize('NFKC').toLowerCase()

async function fingerprint(file: FileHandle) {
  const hash = createHash('sha256')
  let byteLength = 0
  for await (const chunk of file.createReadStream({ autoClose: false })) {
    byteLength += chunk.length
    if (byteLength > maxBookBytes) throw new Error('The copied EPUB exceeds 512 MiB.')
    hash.update(chunk)
  }
  return { byteLength, sha256: hash.digest('hex') }
}

function bookFromRow(row: BookRow): Book {
  return {
    id: row.id,
    title: row.title,
    authors: JSON.parse(row.authors_json),
    importedAt: row.imported_at,
    hasCover: Boolean(row.has_cover),
  }
}

export class Catalog {
  private bookCount: number | undefined
  private matchingCount: { key: string; total: number } | undefined

  private constructor(
    private readonly database: DatabaseSync,
    private readonly booksFolder: string,
    private readonly extensions: Awaited<ReturnType<typeof loadExtensions>>,
  ) {}

  static async open(folder: string) {
    await mkdir(folder, { recursive: true })
    const root = await realpath(folder)
    const booksFolder = join(root, 'books')
    const extensionsFolder = join(root, 'extensions')
    const database = new DatabaseSync(join(root, 'catalog.sqlite'))
    try {
      database.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON')
      database.exec('BEGIN IMMEDIATE')
      const version = Number(database.prepare('PRAGMA user_version').get()?.user_version)
      if (version === 1 || version === 2) throw new Error(legacyLibraryMessage)
      if (version !== 0 && version !== 3) throw new Error('This library requires a newer version of Passalibre.')
      requireDirectory(booksFolder, true)
      if (version === 0) database.exec(`
        CREATE TABLE books (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          authors_json TEXT NOT NULL,
          search_text TEXT NOT NULL,
          imported_at TEXT NOT NULL,
          cover BLOB,
          cover_mime TEXT,
          storage_path TEXT NOT NULL UNIQUE
        ) STRICT;
        CREATE INDEX books_title ON books(title COLLATE NOCASE, id);
        CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
        ${fingerprintSchema}
        CREATE TABLE pending_books (
          id TEXT PRIMARY KEY,
          process_id INTEGER NOT NULL,
          storage_path TEXT NOT NULL
        ) STRICT;
        PRAGMA user_version = 3;
      `)
      database.exec('CREATE INDEX IF NOT EXISTS books_imported_at ON books(imported_at, id)')
      reconcilePendingCopies(booksFolder)
      const abandoned = database.prepare(`
        SELECT id, process_id, storage_path FROM pending_books
        WHERE NOT EXISTS (SELECT 1 FROM books WHERE books.id = pending_books.id)
      `).all() as { id: string; process_id: number; storage_path: string }[]
      const clearPending = database.prepare('DELETE FROM pending_books WHERE id = ?')
      for (const { id, storage_path, process_id } of abandoned) {
        if (removeInterruptedBook(booksFolder, id, storage_path, process_id)) clearPending.run(id)
      }
      database.exec('COMMIT')
      await mkdir(extensionsFolder, { recursive: true })
      return new Catalog(database, booksFolder, await loadExtensions(extensionsFolder))
    } catch (error) {
      database.close()
      throw error
    }
  }

  close() {
    this.database.close()
  }

  books(query: string): Book[] {
    const rows = this.database.prepare(`
      SELECT ${bookProjection}
      FROM books WHERE instr(search_text, ?) > 0
      ${bookOrders['title-asc']}
    `).all(searchKey(query.trim()))
    return (rows as unknown as BookRow[]).map(bookFromRow)
  }

  private countAllBooks() {
    this.bookCount ??= Number(this.database.prepare('SELECT count(*) AS total FROM books').get()?.total)
    return this.bookCount
  }

  bookPage(query: string, offset: number, sort?: BookSort): BookPage {
    const request = parseBookPageRequest(query, offset, sort)
    const key = searchKey(query.trim())
    const where = key ? 'WHERE instr(search_text, ?) > 0' : ''
    const parameters = key ? [key] : []
    let total: number
    if (!key) {
      total = this.countAllBooks()
    } else if (this.matchingCount?.key === key) {
      total = this.matchingCount.total
    } else {
      total = Number(this.database.prepare(`SELECT count(*) AS total FROM books ${where}`).get(key)?.total)
      this.matchingCount = { key, total }
    }
    if (offset >= total) return { books: [], total }
    const rows = this.database.prepare(`
      SELECT ${bookProjection} FROM books ${where}
      ${bookOrders[request.sort]} LIMIT ? OFFSET ?
    `).all(...parameters, bookPageSize, offset)
    return { books: (rows as unknown as BookRow[]).map(bookFromRow), total }
  }

  bookDetails(id: string): Book | null {
    if (!bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    const row = this.database.prepare(`SELECT ${bookProjection} FROM books WHERE id = ?`).get(id)
    return row ? bookFromRow(row as unknown as BookRow) : null
  }

  editBook(id: string, metadata: BookMetadata): Book {
    const { id: bookId, metadata: { title, authors } } = parseBookEditRequest(id, metadata)
    const row = this.database.prepare(`
      UPDATE books SET title = ?, authors_json = ?, search_text = ? WHERE id = ?
      RETURNING ${bookProjection}
    `).get(title, JSON.stringify(authors), searchKey([title, ...authors].join('\n')), bookId)
    if (!row) throw new Error('This book is no longer in the library.')
    this.matchingCount = undefined
    return bookFromRow(row as unknown as BookRow)
  }

  workspace(): Workspace {
    const selectedTheme = this.database.prepare("SELECT value FROM settings WHERE key = 'theme'").get()?.value
    const { themes, commands, errors } = this.extensions
    const themeId = themes.find(theme => theme.id === selectedTheme)?.id ?? defaultTheme
    return { bookCount: this.countAllBooks(), themes, themeId, commands, extensionErrors: errors }
  }

  setTheme(id: string) {
    if (!this.extensions.themes.some(theme => theme.id === id)) throw new Error('Unknown theme.')
    this.database.prepare("INSERT OR REPLACE INTO settings VALUES ('theme', ?)").run(id)
  }

  async themeResource(id: string, asset?: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
    const resources = this.extensions.themeResources.get(id)
    if (!resources) return null
    if (asset === undefined) {
      return { bytes: new TextEncoder().encode(resources.css), mime: 'text/css; charset=utf-8' }
    }
    if (!resources.assets.has(asset)) return null
    return readThemeImage(resources.directory, asset)
  }

  cover(id: string): Cover | undefined {
    const row = this.database.prepare('SELECT cover, cover_mime FROM books WHERE id = ?').get(id)
    if (!row?.cover) return undefined
    return { bytes: row.cover, mime: row.cover_mime } as Cover
  }

  async original(id: string): Promise<string> {
    const storagePath = bookIdPattern.test(id) &&
      this.database.prepare('SELECT storage_path FROM books WHERE id = ?').get(id)?.storage_path
    if (typeof storagePath !== 'string') throw new Error('This book is no longer in the library.')
    const { file } = managedBookPath(this.booksFolder, id, storagePath)
    if (!(await lstat(file)).isFile()) throw new Error('The managed EPUB file is unavailable.')
    return file
  }

  async importBooks(files: string[]): Promise<ImportResult> {
    const result: ImportResult = { imported: [], existing: [], failures: [] }
    for (const file of files) {
      await this.addImport(result, file, basename(file))
    }
    return result
  }

  async importFolder(folder: string, recursive: boolean): Promise<ImportResult> {
    const result: ImportResult = { imported: [], existing: [], failures: [] }
    const root = resolve(folder)
    const booksFolder = await realpath(this.booksFolder)

    const visit = async (directory: string, label: string): Promise<void> => {
      try {
        const source = await lstat(directory)
        if (source.isSymbolicLink()) return
        if (!source.isDirectory()) throw new Error('Expected a directory.')
        const canonical = await realpath(directory)
        const fromBooks = relative(booksFolder, canonical)
        if (!fromBooks || (fromBooks !== '..' && !fromBooks.startsWith(`..${sep}`) && !isAbsolute(fromBooks))) return

        for await (const entry of await opendir(canonical)) {
          const file = join(canonical, entry.name)
          const name = label === '.' ? entry.name : `${label}/${entry.name}`
          if (recursive && entry.isDirectory()) await visit(file, name)
          else if (entry.isFile() && this.extensions.formats.has(extname(entry.name).slice(1).toLowerCase())) {
            await this.addImport(result, file, name)
          }
        }
      } catch {
        result.failures.push({ name: label, reason: 'The folder could not be read.' })
      }
    }

    await visit(root, '.')
    return result
  }

  private async addImport(result: ImportResult, file: string, name: string) {
    try {
      const { status, book } = await this.importBook(file)
      result[status].push(book)
    } catch (error) {
      result.failures.push({
        name,
        reason: (error as NodeJS.ErrnoException).code ? 'The EPUB could not be copied or read.' : (error as Error).message,
      })
    }
  }

  private async fingerprintManaged(id: string, byteLength: number) {
    try {
      const path = await this.original(id)
      const entry = await lstat(path)
      if (!entry.isFile() || entry.size !== byteLength) return
      const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
      try {
        const current = await file.stat()
        if (!current.isFile() || current.dev !== entry.dev || current.ino !== entry.ino || current.size !== byteLength) return
        const value = await fingerprint(file)
        return value.byteLength === byteLength ? value.sha256 : undefined
      } finally {
        await file.close()
      }
    } catch {
      return undefined
    }
  }

  private transaction<T>(write: () => T): T {
    this.database.exec('BEGIN IMMEDIATE')
    try {
      const result = write()
      this.database.exec('COMMIT')
      return result
    } catch (error) {
      this.database.exec('ROLLBACK')
      throw error
    }
  }

  private findFingerprint(byteLength: number, sha256: string, invalid: Set<string>): Book | undefined {
    const rows = this.database.prepare(`
      SELECT ${bookProjection}
      FROM book_fingerprints JOIN books ON books.id = book_fingerprints.book_id
      WHERE byte_length = ? AND sha256 = ?
      ORDER BY imported_at, id
    `).iterate(byteLength, sha256)
    for (const row of rows) {
      const book = row as unknown as BookRow
      if (!invalid.has(book.id)) return bookFromRow(book)
    }
  }

  private async importBook(file: string): Promise<{ status: 'imported' | 'existing'; book: Book }> {
    const extension = extname(file).slice(1).toLowerCase()
    const inspect = this.extensions.formats.get(extension)
    if (!inspect) throw new Error('Select an EPUB file.')
    const source = await lstat(file)
    if (!source.isFile() || source.size > maxBookBytes) throw new Error('Select a regular EPUB file up to 512 MiB.')

    const id = randomUUID()
    requireDirectory(this.booksFolder)
    const pending = join(this.booksFolder, `${id}.${process.pid}.pending`)
    let placement: ReturnType<typeof managedBookPath> | undefined
    let committed = false
    let moved = false
    try {
      await copyFile(file, pending, constants.COPYFILE_EXCL)
      await chmod(pending, 0o600)
      const copied = await open(pending, 'r+')
      let identity: Awaited<ReturnType<typeof fingerprint>>
      try {
        if ((await copied.stat()).size > maxBookBytes) throw new Error('The copied EPUB exceeds 512 MiB.')
        await copied.sync()
        identity = await fingerprint(copied)
      } finally {
        await copied.close()
      }
      const { byteLength, sha256 } = identity
      const invalid = new Set<string>()
      let parsed: Awaited<ReturnType<typeof inspect>> | undefined
      while (true) {
        let existing = this.findFingerprint(byteLength, sha256, invalid)
        if (!existing) {
          parsed ??= await inspect(pending, basename(file, extname(file)).slice(0, 500))
          const { title, authors, cover } = parsed
          if (!placement) {
            placement = managedBookPath(this.booksFolder, id, bookStoragePath(id, title, authors[0]), true)
            // Record ownership before moving the EPUB so startup can finish an interrupted import's cleanup.
            this.database.prepare('INSERT INTO pending_books VALUES (?, ?, ?)').run(id, process.pid, placement.storagePath)
          }
          const { file: managed, storagePath } = placement
          const inserted = this.transaction(() => {
            // An import may have committed while this EPUB was being inspected.
            existing = this.findFingerprint(byteLength, sha256, invalid)
            if (existing) return
            const importedAt = new Date().toISOString()
            managedBookPath(this.booksFolder, id, storagePath)
            renameSync(pending, managed)
            moved = true
            this.database.prepare(`
              INSERT INTO books (id, title, authors_json, search_text, imported_at, cover, cover_mime, storage_path)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
              id, title, JSON.stringify(authors), searchKey([title, ...authors].join('\n')), importedAt,
              cover?.bytes ?? null, cover?.mime ?? null, storagePath,
            )
            this.database.prepare('INSERT INTO book_fingerprints VALUES (?, ?, ?)').run(id, byteLength, sha256)
            this.database.prepare('DELETE FROM pending_books WHERE id = ?').run(id)
            return { id, title, authors, importedAt, hasCover: Boolean(cover) }
          })
          if (inserted) {
            committed = true
            this.bookCount = undefined
            this.matchingCount = undefined
            return { status: 'imported', book: inserted }
          }
        }
        if (!existing) continue
        const stored = await this.fingerprintManaged(existing.id, byteLength)
        if (stored === sha256) return { status: 'existing', book: existing }
        invalid.add(existing.id)
      }
    } finally {
      if (!committed) {
        try {
          requireDirectory(this.booksFolder)
          if (!moved) await rm(pending, { force: true })
          if (placement) {
            const { file: managed } = managedBookPath(this.booksFolder, id, placement.storagePath)
            if (moved) await rm(managed, { force: true })
            removeEmptyBookFolder(dirname(managed))
            this.database.prepare('DELETE FROM pending_books WHERE id = ?').run(id)
          }
        } catch {
          // Keep the record so startup can retry cleaning up a partial import.
        }
      }
    }
  }
}
