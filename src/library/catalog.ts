import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { chmod, copyFile, lstat, mkdir, open, opendir, readdir, realpath, rename, rm } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { bookIdPattern, bookPageSize, parseBookPageRequest, type Book, type BookPage, type ImportResult, type Workspace } from '../shared/contracts.js'
import type { Cover } from './epub.js'
import { loadExtensions } from './extensions.js'
import { readThemeImage } from './theme-styles.js'

const maxBookBytes = 512 * 1024 * 1024
const defaultTheme = 'passalibre.light'
const bookProjection = 'id, title, authors_json, imported_at, cover IS NOT NULL AS has_cover'
const bookOrder = 'ORDER BY title COLLATE NOCASE, id'

interface BookRow {
  id: string
  title: string
  authors_json: string
  imported_at: string
  has_cover: number
}

const searchKey = (text: string) => text.normalize('NFKC').toLowerCase()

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
    const booksFolder = join(folder, 'books')
    const extensionsFolder = join(folder, 'extensions')
    await Promise.all([mkdir(booksFolder, { recursive: true }), mkdir(extensionsFolder, { recursive: true })])
    const database = new DatabaseSync(join(folder, 'catalog.sqlite'))
    try {
      database.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON')
      const version = Number(database.prepare('PRAGMA user_version').get()?.user_version)
      if (version === 0) database.exec(`
        BEGIN IMMEDIATE;
        CREATE TABLE books (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          authors_json TEXT NOT NULL,
          search_text TEXT NOT NULL,
          imported_at TEXT NOT NULL,
          cover BLOB,
          cover_mime TEXT
        ) STRICT;
        CREATE INDEX books_title ON books(title COLLATE NOCASE, id);
        CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
        PRAGMA user_version = 1;
        COMMIT;
      `)
      else if (version !== 1) throw new Error('This library requires a newer version of Passalibre.')
      const ids = new Set(database.prepare('SELECT id FROM books').all().map(row => row.id))
      for (const entry of await readdir(booksFolder, { withFileTypes: true })) {
        if (!entry.isFile()) continue
        const id = entry.name.split('.', 1)[0]
        if (bookIdPattern.test(id) && (entry.name === `${id}.pending` ||
            (entry.name === `${id}.epub` && !ids.has(id)))) {
          await rm(join(booksFolder, entry.name), { force: true })
        }
      }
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
      ${bookOrder}
    `).all(searchKey(query.trim()))
    return (rows as unknown as BookRow[]).map(bookFromRow)
  }

  private countAllBooks() {
    this.bookCount ??= Number(this.database.prepare('SELECT count(*) AS total FROM books').get()?.total)
    return this.bookCount
  }

  bookPage(query: string, offset: number): BookPage {
    parseBookPageRequest(query, offset)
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
      ${bookOrder} LIMIT ? OFFSET ?
    `).all(...parameters, bookPageSize, offset)
    return { books: (rows as unknown as BookRow[]).map(bookFromRow), total }
  }

  bookDetails(id: string): Book | null {
    if (!bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    const row = this.database.prepare(`SELECT ${bookProjection} FROM books WHERE id = ?`).get(id)
    return row ? bookFromRow(row as unknown as BookRow) : null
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
    if (!bookIdPattern.test(id) || !this.database.prepare('SELECT id FROM books WHERE id = ?').get(id)) {
      throw new Error('This book is no longer in the library.')
    }
    const file = join(this.booksFolder, `${id}.epub`)
    if (!(await lstat(file)).isFile()) throw new Error('The managed EPUB file is unavailable.')
    return file
  }

  async importBooks(files: string[]): Promise<ImportResult> {
    const result: ImportResult = { imported: [], failures: [] }
    for (const file of files) {
      await this.addImport(result, file, basename(file))
    }
    return result
  }

  async importFolder(folder: string, recursive: boolean): Promise<ImportResult> {
    const result: ImportResult = { imported: [], failures: [] }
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
      result.imported.push(await this.importBook(file))
    } catch (error) {
      result.failures.push({
        name,
        reason: (error as NodeJS.ErrnoException).code ? 'The EPUB could not be copied or read.' : (error as Error).message,
      })
    }
  }

  private async importBook(file: string): Promise<Book> {
    const extension = extname(file).slice(1).toLowerCase()
    const inspect = this.extensions.formats.get(extension)
    if (!inspect) throw new Error('Select an EPUB file.')
    const source = await lstat(file)
    if (!source.isFile() || source.size > maxBookBytes) throw new Error('Select a regular EPUB file up to 512 MiB.')

    const id = randomUUID()
    const pending = join(this.booksFolder, `${id}.pending`)
    const managed = join(this.booksFolder, `${id}.epub`)
    try {
      await copyFile(file, pending, constants.COPYFILE_EXCL)
      await chmod(pending, 0o600)
      const copied = await open(pending, 'r+')
      try {
        if ((await copied.stat()).size > maxBookBytes) throw new Error('The copied EPUB exceeds 512 MiB.')
        await copied.sync()
      } finally {
        await copied.close()
      }
      const { title, authors, cover } = await inspect(pending, basename(file, extname(file)).slice(0, 500))
      const importedAt = new Date().toISOString()
      await rename(pending, managed)
      this.database.prepare('INSERT INTO books VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        id, title, JSON.stringify(authors), searchKey([title, ...authors].join('\n')), importedAt,
        cover?.bytes ?? null, cover?.mime ?? null,
      )
      this.bookCount = undefined
      this.matchingCount = undefined
      return { id, title, authors, importedAt, hasCover: Boolean(cover) }
    } catch (error) {
      await Promise.allSettled([rm(pending, { force: true }), rm(managed, { force: true })])
      throw error
    }
  }
}
