import { LibraryHealth } from './health.js'
import { isCommunityPluginId, pluginFieldPattern } from '../shared/library-grouping.js'
import { isOfficialPluginId } from '../shared/official-plugins.js'
import type { CatalogGroup } from '../shared/library-grouping.js'
import type { BooklaneSyncLocalBook } from '../shared/booklane-sync.js'
import { canonicalBooklaneIsbn, type BooklaneMatch, type BooklanePosition } from '../shared/booklane-progress.js'
import { createHash, randomUUID } from 'node:crypto'
import { constants, linkSync, renameSync } from 'node:fs'
import { chmod, copyFile, lstat, mkdir, open, opendir, realpath, rm, type FileHandle } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { parseBulkMetadataChange, type BulkMetadataChange } from '../shared/bulk-metadata.js'
import { bookFilterOptionLimit, bookIdPattern, bookPageSize, isBookFormat, isReadingStatus, legacyLibraryMessage, maxBookAuthors, maxBookMetadataLength, parseBookEditRequest, parseBookFilterOptionRequest, parseBookFilters, parseBookFormatSelection, parseBookMetadata, parseBookPageRequest, parseReadingShelfRequest, parseReadingStatusRequest, parseSeriesOrderEntries, parseSeriesOrderName, parseTrashIds, type Book, type BookDetails, type BookFilterField, type BookFilterOption, type BookFilters, type BookFormat, type BookMetadata, type BookPage, type BookSort, type ImportDuplicate, type ImportDuplicateAction, type ImportResult, type ReadingShelf, type ReadingStatus, type SeriesOrderBook, type SeriesOrderEntry, type TrashMutation, type Workspace } from '../shared/contracts.js'
import { bookStoragePath, isStoppedProcess, managedBookPath, reconcilePendingCopies, removeEmptyBookFolder, removeInterruptedBook, removeUnindexedFile, requireDirectory, stagedBookPath } from './book-storage.js'
import { inspectEpub, readCoverImage, validateCoverImage, type Cover } from './epub.js'
import { booklaneSection, readEpubAtPercentage, readEpubChapter, readEpubForPrint } from './epub-reader.js'
import { loadExtensions, type OfficialThemePackage } from './extensions.js'
import { isBookIsbn } from '../shared/metadata-lookup.js'
import { indexBooklaneEditions, type BooklaneEdition } from './booklane-editions.js'
import { createBackup, restoreBackup } from './library-backup.js'

export { bookStoragePath } from './book-storage.js'

const desktopSyncCatalogLimit = 50_000
const maxBookBytes = 512 * 1024 * 1024
const booklaneIdentityProjection = `
  books.id, books.title, books.authors_json, sha256, byte_length,
  json_extract(metadata_json, '$.identifiers') AS identifiers,
  json_extract(metadata_json, '$.publisher') AS publisher,
  json_extract(metadata_json, '$.publicationDate') AS published
`

function booklaneIdentity(row: Record<string, unknown>) {
  const identifiers = JSON.parse(String(row.identifiers ?? '[]')) as { type: string; value: string }[]
  const isbn = [...new Set(identifiers.filter(isBookIsbn).map(({ value }) => canonicalBooklaneIsbn(value))
    .filter((value): value is string => Boolean(value)))]
  return {
    title: String(row.title), authors: JSON.parse(String(row.authors_json)) as string[], isbn,
    edition: identifiers.find(({ type }) => type === 'edition')?.value,
    publisher: typeof row.publisher === 'string' ? row.publisher : undefined,
    publicationYear: typeof row.published === 'string' ? /^\d{4}/.exec(row.published)?.[0] : undefined,
  }
}

const defaultTheme = 'passalibre.light'
const bookProjection = `
  id, title, authors_json, imported_at, cover IS NOT NULL AS has_cover, cover_revision, reading_status, last_read_at,
  (SELECT json_group_array(format ORDER BY format) FROM book_formats WHERE book_id = books.id AND trashed_at IS NULL) AS formats_json
`
const canonicalTitle = "COALESCE(json_extract(metadata_json, '$.titleSort'), title) COLLATE NOCASE"
const seriesName = `CASE WHEN json_type(metadata_json, '$.series') = 'text'
  THEN NULLIF(trim(json_extract(metadata_json, '$.series')), '') END`
const seriesKey = `book_search_key(${seriesName})`
const seriesNumber = `CASE WHEN ${seriesKey} IS NOT NULL
  AND json_type(metadata_json, '$.seriesIndex') IN ('integer', 'real')
  THEN json_extract(metadata_json, '$.seriesIndex') END`
const activeEpub = `EXISTS (
  SELECT 1 FROM book_formats WHERE book_id = books.id AND format = 'epub' AND trashed_at IS NULL
)`
const bookOrders: Record<BookSort, string> = {
  'title-asc': `ORDER BY ${canonicalTitle}, id`,
  'title-desc': `ORDER BY ${canonicalTitle} DESC, id DESC`,
  'added-asc': 'ORDER BY imported_at, id',
  'added-desc': 'ORDER BY imported_at DESC, id DESC',
  series: `ORDER BY ${seriesKey} IS NULL, ${seriesKey}, ${seriesNumber} NULLS LAST, ${canonicalTitle}, id`,
}
const primaryAuthor = "NULLIF(trim(json_extract(authors_json, '$[0]')), '')"
const readingStatusRank = `CASE reading_status
  WHEN 'reading' THEN 0 WHEN 'want-to-read' THEN 1 WHEN 'finished' THEN 2 ELSE 3 END`
const readingStatusName = `CASE reading_status
  WHEN 'reading' THEN 'Reading' WHEN 'want-to-read' THEN 'Want to read'
  WHEN 'finished' THEN 'Finished' ELSE 'No read status' END`
const identifierRank = `CASE WHEN EXISTS (
  SELECT 1 FROM json_each(metadata_json, '$.identifiers') AS identifier
  WHERE identifier.type = 'object'
    AND lower(json_extract(identifier.value, '$.type')) = (SELECT type FROM group_identifier)
    AND NULLIF(trim(json_extract(identifier.value, '$.value')), '') IS NOT NULL
) THEN 0 ELSE 1 END`

const pluginGroupValue = `(SELECT NULLIF(trim(value), '') FROM book_plugin_fields
  WHERE book_id = books.id AND plugin_id = (SELECT plugin_id FROM group_field)
  AND field = (SELECT field FROM group_field))`

function groupExpressions(group: CatalogGroup) {
  if (typeof group === 'object' && 'pluginId' in group) {
    return { key: `book_search_key(${pluginGroupValue})`, name: `coalesce(${pluginGroupValue}, 'Unassigned')` }
  }
  switch (group) {
    case 'series': return { key: seriesKey, name: seriesName }
    case 'author': return { key: `book_search_key(${primaryAuthor})`, name: `coalesce(${primaryAuthor}, 'Unknown author')` }
    case 'reading-status': return { key: readingStatusRank, name: readingStatusName }
    default: return { key: identifierRank, name: `CASE ${identifierRank} WHEN 0 THEN 'With ID' ELSE 'Without ID' END` }
  }
}

const bookFilterConditions = {
  author: `json_type(books.authors_json) = 'array' AND EXISTS (
    SELECT 1 FROM json_each(books.authors_json) WHERE type = 'text' AND book_search_key(value) = ?
  )`,
  series: "book_search_key(json_extract(books.metadata_json, '$.series')) = ?",
  tag: `json_type(books.metadata_json, '$.tags') = 'array' AND EXISTS (
    SELECT 1 FROM json_each(books.metadata_json, '$.tags') WHERE type = 'text' AND book_search_key(value) = ?
  )`,
} satisfies Record<keyof BookFilters, string>
const bookFilterFields = Object.keys(bookFilterConditions) as (keyof BookFilters)[]
const bookFilterOptionSources = {
  author: `CASE WHEN json_valid(books.authors_json) THEN
    CASE WHEN json_type(books.authors_json) = 'array' THEN books.authors_json END
  END`,
  series: `CASE WHEN json_type(books.metadata_json, '$.series') = 'text'
    THEN json_array(json_extract(books.metadata_json, '$.series')) END`,
  tag: `CASE WHEN json_type(books.metadata_json, '$.tags') = 'array'
    THEN json_extract(books.metadata_json, '$.tags') END`,
} satisfies Record<BookFilterField, string>
const formatsSchema = `
  CREATE TABLE book_formats (
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    format TEXT NOT NULL CHECK (format IN ('epub', 'pdf')),
    byte_length INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    PRIMARY KEY (book_id, format)
  ) STRICT;
  CREATE INDEX book_formats_content ON book_formats(format, byte_length, sha256);
  CREATE TABLE pending_book_files (
    stage_id TEXT PRIMARY KEY,
    process_id INTEGER NOT NULL,
    book_id TEXT NOT NULL,
    format TEXT NOT NULL CHECK (format IN ('epub', 'pdf')),
    storage_path TEXT NOT NULL
  ) STRICT;
`

interface PendingBookFile {
  stage_id: string
  process_id: number
  book_id: string
  format: BookFormat
  storage_path: string
  replacement: 0 | 1
}

interface BookRow {
  id: string
  title: string
  authors_json: string
  imported_at: string
  has_cover: number
  cover_revision: number
  formats_json: string
  reading_status: ReadingStatus | null
  last_read_at: string | null
}

const searchKey = (text: string) => text.normalize('NFKC').toLowerCase()

function bookSearchText({ title, authors, additional = {} }: BookMetadata) {
  const { titleSort, authorSort, series, publisher, tags = [], languages = [], identifiers = [],
    bookProducer, rights, publicationType } = additional
  return searchKey([title, ...authors, titleSort, authorSort, series, publisher, ...tags, ...languages,
    ...identifiers.flatMap(({ type, value }) => [value, `${type}:${value}`]),
    bookProducer, rights, publicationType].filter(Boolean).join('\n'))
}

async function fingerprint(file: FileHandle, format: BookFormat = 'epub') {
  const hash = createHash('sha256')
  let byteLength = 0
  for await (const chunk of file.createReadStream({ autoClose: false })) {
    byteLength += chunk.length
    if (byteLength > maxBookBytes) throw new Error(`The copied ${format.toUpperCase()} exceeds 512 MiB.`)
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
    formats: JSON.parse(row.formats_json),
    ...(row.cover_revision ? { coverRevision: row.cover_revision } : {}),
    ...(isReadingStatus(row.reading_status) ? { readingStatus: row.reading_status } : {}),
    ...(row.last_read_at ? { lastReadAt: row.last_read_at } : {}),
  }
}

type ImportOutcome = { status: 'imported' | 'existing'; book: Book } | { status: 'review'; duplicate: ImportDuplicate }

interface PendingImportDuplicate {
  file: string
  digest: string
  resolving?: boolean
  targets: Map<string, { action: 'attach' | 'replace'; revision: string | null }>
}

const maxPendingImportDuplicates = 250

function importIdentity(value: string) {
  return searchKey(value).replace(/\s+/gu, ' ').trim()
}

function authorSet(authors: string[]) {
  return JSON.stringify([...new Set(authors.map(importIdentity))].sort())
}

export class Catalog {
  private readonly pendingImportDuplicates = new Map<string, PendingImportDuplicate>()
  private bookCount: number | undefined
  private matchingCount: { key: string; total: number } | undefined

  private officialThemeUpdates = Promise.resolve()

  private constructor(
    private readonly database: DatabaseSync,
    private readonly booksFolder: string,
    private readonly extensionsFolder: string,
    private extensions: Awaited<ReturnType<typeof loadExtensions>>,
  ) {
    database.function('book_search_key', { deterministic: true }, value =>
      typeof value === 'string' ? searchKey(value) : null)
    database.function('book_import_identity', { deterministic: true }, value =>
      typeof value === 'string' ? importIdentity(value) : null)
    database.function('book_filter_option_key', { deterministic: true }, value =>
      typeof value === 'string' && value.length > 0 && value.length <= maxBookMetadataLength && value === value.trim()
        ? searchKey(value) : null)
  }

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
      if (![0, 3, 4, 5, 6, 7, 8, 9, 10, 11].includes(version)) throw new Error('This library requires a newer version of Passalibre.')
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
        ${formatsSchema}
        CREATE TABLE pending_books (
          id TEXT PRIMARY KEY,
          process_id INTEGER NOT NULL,
          storage_path TEXT NOT NULL
        ) STRICT;
        PRAGMA user_version = 4;
      `)
      if (version === 3) database.exec(`
        ${formatsSchema}
        INSERT INTO book_formats SELECT book_id, 'epub', byte_length, sha256 FROM book_fingerprints;
        DROP TABLE book_fingerprints;
        PRAGMA user_version = 4;
      `)
      if (version < 5) database.exec(`
        ALTER TABLE books ADD COLUMN metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata_json));
        ALTER TABLE books ADD COLUMN last_modified TEXT;
        ALTER TABLE books ADD COLUMN cover_revision INTEGER NOT NULL DEFAULT 0;
        DROP INDEX IF EXISTS books_title;
        CREATE INDEX books_title ON books(${canonicalTitle}, id);
        CREATE TABLE book_record_ids (
          record_id INTEGER PRIMARY KEY AUTOINCREMENT,
          book_id TEXT NOT NULL UNIQUE REFERENCES books(id) ON DELETE CASCADE
        ) STRICT;
        INSERT INTO book_record_ids (book_id) SELECT id FROM books ORDER BY rowid;
        CREATE TRIGGER books_assign_record_id AFTER INSERT ON books BEGIN
          INSERT INTO book_record_ids (book_id) VALUES (new.id);
        END;
        PRAGMA user_version = 5;
      `)
      if (version < 6) database.exec(`
        ALTER TABLE book_formats ADD COLUMN file_revision TEXT;
        ALTER TABLE pending_book_files ADD COLUMN replacement INTEGER NOT NULL DEFAULT 0 CHECK (replacement IN (0, 1));
        PRAGMA user_version = 6;
      `)
      if (version < 7) database.exec(`
        ALTER TABLE books ADD COLUMN trashed_at TEXT;
        DROP INDEX IF EXISTS books_title;
        DROP INDEX IF EXISTS books_imported_at;
        CREATE INDEX books_title ON books(${canonicalTitle}, id) WHERE trashed_at IS NULL;
        CREATE INDEX books_trash ON books(trashed_at DESC, id) WHERE trashed_at IS NOT NULL;
        PRAGMA user_version = 7;
      `)
      if (version < 8) database.exec(`
        ALTER TABLE book_formats ADD COLUMN trashed_at TEXT;
        DROP INDEX IF EXISTS book_formats_content;
        CREATE INDEX book_formats_content ON book_formats(format, byte_length, sha256) WHERE trashed_at IS NULL;
        PRAGMA user_version = 8;
      `)
      if (version < 9) database.exec(`
        ALTER TABLE pending_books ADD COLUMN format TEXT NOT NULL DEFAULT 'epub' CHECK (format IN ('epub', 'pdf'));
        PRAGMA user_version = 9;
      `)
      if (version < 10) database.exec(`
        ALTER TABLE books ADD COLUMN reading_status TEXT CHECK (reading_status IN ('', 'want-to-read', 'reading', 'finished'));
        ALTER TABLE books ADD COLUMN last_read_at TEXT;
        CREATE INDEX books_reading_status ON books(reading_status, ${canonicalTitle}, id)
          WHERE trashed_at IS NULL AND reading_status IS NOT NULL;
        CREATE INDEX books_recent_reading ON books(last_read_at DESC, id)
          WHERE trashed_at IS NULL AND reading_status = 'reading' AND last_read_at IS NOT NULL;
        PRAGMA user_version = 10;
      `)
      if (version < 11) database.exec(`
        CREATE TABLE book_plugin_fields (
          book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
          plugin_id TEXT NOT NULL,
          field TEXT NOT NULL,
          value TEXT NOT NULL,
          PRIMARY KEY (book_id, plugin_id, field)
        ) STRICT;
        CREATE INDEX plugin_fields_value ON book_plugin_fields(plugin_id, field, value);
        PRAGMA user_version = 11;
      `)
      database.exec('CREATE INDEX IF NOT EXISTS books_imported_at ON books(imported_at, id) WHERE trashed_at IS NULL')
      const pendingFiles = database.prepare('SELECT * FROM pending_book_files').all() as unknown as PendingBookFile[]
      const clearFile = database.prepare('DELETE FROM pending_book_files WHERE stage_id = ?')
      const indexedFile = database.prepare('SELECT file_revision FROM book_formats WHERE book_id = ? AND format = ?')
      for (const pending of pendingFiles) {
        if (!isStoppedProcess(pending.process_id)) continue
        const staged = stagedBookPath(booksFolder, pending.stage_id, pending.process_id)
        const indexed = indexedFile.get(pending.book_id, pending.format)
        const revision = pending.replacement ? pending.stage_id : null
        const retained = pending.replacement ? indexed?.file_revision === revision : Boolean(indexed)
        if (!retained) {
          removeUnindexedFile(booksFolder, pending.book_id, pending.storage_path, pending.format, staged, revision)
        }
        clearFile.run(pending.stage_id)
      }
      reconcilePendingCopies(booksFolder)
      const abandoned = database.prepare(`
        SELECT id, process_id, storage_path, format FROM pending_books
        WHERE NOT EXISTS (SELECT 1 FROM books WHERE books.id = pending_books.id)
      `).all() as { id: string; process_id: number; storage_path: string; format: BookFormat }[]
      const clearPending = database.prepare('DELETE FROM pending_books WHERE id = ?')
      for (const { id, storage_path, process_id, format } of abandoned) {
        if (removeInterruptedBook(booksFolder, id, storage_path, process_id, format)) clearPending.run(id)
      }
      database.exec('COMMIT')
      return new Catalog(database, booksFolder, extensionsFolder, await loadExtensions(extensionsFolder))
    } catch (error) {
      database.close()
      throw error
    }
  }

  createLibraryBackup(parent: string, profile: Record<string, string>) {
    return createBackup(this.database, dirname(this.booksFolder), parent, profile)
  }

  restoreLibraryBackup(source: string, parent: string) {
    return restoreBackup(source, parent, dirname(this.booksFolder))
  }

  createHealthService() {
    return new LibraryHealth(this.database, () => this.database.prepare(`
      SELECT ${bookProjection}, json_remove(metadata_json, '$.comments') AS metadata, COALESCE(last_modified, imported_at) AS modified,
        (SELECT record_id FROM book_record_ids WHERE book_id = books.id) AS record_id,
        (SELECT json_group_object(format, sha256) FROM book_formats
          WHERE book_id = books.id AND trashed_at IS NULL) AS hashes
      FROM books WHERE trashed_at IS NULL ORDER BY id
    `).all().map(row => ({
      ...bookFromRow(row as unknown as BookRow), recordId: Number(row.record_id),
      lastModified: String(row.modified), additional: JSON.parse(String(row.metadata)), hashes: JSON.parse(String(row.hashes)),
    })), (id, format) => this.original(id, format), id => {
      const cover = this.cover(id)
      return cover ? Buffer.from(cover.bytes) : null
    })
  }

  close() {
    this.database.close()
  }

  books(query: string): Book[] {
    const rows = this.database.prepare(`
      SELECT ${bookProjection}
      FROM books WHERE trashed_at IS NULL AND instr(search_text, ?) > 0
      ${bookOrders['title-asc']}
    `).all(searchKey(query.trim()))
    return (rows as unknown as BookRow[]).map(bookFromRow)
  }

  private countAllBooks() {
    this.bookCount ??= Number(this.database.prepare('SELECT count(*) AS total FROM books WHERE trashed_at IS NULL').get()?.total)
    return this.bookCount
  }

  bookPage(query: string, offset: number, sort?: BookSort, filters?: BookFilters, group?: CatalogGroup): BookPage {
    const request = parseBookPageRequest(query, offset, sort)
    const bookFilters = parseBookFilters(filters)
    const key = searchKey(query.trim())
    const conditions = ['trashed_at IS NULL']
    if (key) conditions.push('instr(search_text, ?) > 0')
    const parameters = key ? [key] : []
    for (const field of bookFilterFields) {
      const text = bookFilters[field]
      if (text === undefined) continue
      conditions.push(bookFilterConditions[field])
      parameters.push(searchKey(text))
    }
    const where = `WHERE ${conditions.join(' AND ')}`
    let total: number
    if (parameters.length === 0) {
      total = this.countAllBooks()
    } else {
      const countKey = JSON.stringify([where, ...parameters])
      if (this.matchingCount?.key !== countKey) {
        total = Number(this.database.prepare(`SELECT count(*) AS total FROM books ${where}`).get(...parameters)?.total)
        this.matchingCount = { key: countKey, total }
      } else {
        total = this.matchingCount.total
      }
    }
    const page: BookPage = { books: [], total }
    const grouping = group ?? (request.sort === 'series' ? 'series' : undefined)
    const expressions = grouping && groupExpressions(grouping)
    const groupField = typeof grouping === 'object' && 'pluginId' in grouping ? grouping : undefined
    const groupIdentifier = typeof grouping === 'object' && 'identifier' in grouping ? grouping.identifier : undefined
    const groupingCte = groupField ? 'WITH group_field(plugin_id, field) AS (VALUES (?, ?))'
      : groupIdentifier ? 'WITH group_identifier(type) AS (VALUES (?))' : ''
    const bindings = groupField ? [groupField.pluginId, groupField.field, ...parameters]
      : groupIdentifier ? [groupIdentifier, ...parameters] : parameters
    if (expressions && offset === 0) {
      page.groups = this.database.prepare(`
        ${groupingCte}
        SELECT min(${expressions.name}) AS name, count(*) AS count FROM books ${where}
        GROUP BY ${expressions.key} ORDER BY ${expressions.key} NULLS LAST
      `).all(...bindings).map(({ name, count }) => ({
        name: typeof name === 'string' ? name : null, count: Number(count),
      }))
    }
    if (offset < total) {
      const order = grouping === 'series' ? bookOrders.series : expressions
        ? `ORDER BY ${expressions.key} NULLS LAST, ${canonicalTitle}, id`
        : bookOrders[request.sort]
      const rows = this.database.prepare(`
        ${groupingCte}
        SELECT ${bookProjection} FROM books ${where}
        ${order} LIMIT ? OFFSET ?
      `).all(...bindings, bookPageSize, offset)
      page.books = (rows as unknown as BookRow[]).map(bookFromRow)
    }
    return page
  }

  seriesOrder(name: string): SeriesOrderBook[] {
    const key = searchKey(parseSeriesOrderName(name))
    return this.database.prepare(`
      SELECT id, title, authors_json, ${seriesNumber} AS series_index
      FROM books WHERE trashed_at IS NULL AND ${seriesKey} = ?
      ${bookOrders.series}
    `).all(key).map(({ id, title, authors_json, series_index }) => ({
      id: String(id), title: String(title), authors: JSON.parse(String(authors_json)),
      ...(typeof series_index === 'number' && Number.isFinite(series_index) && { index: series_index }),
    }))
  }

  saveSeriesOrder(name: string, entries: SeriesOrderEntry[]): number {
    const series = parseSeriesOrderName(name)
    const requested = parseSeriesOrderEntries(entries)
    return this.transaction(() => {
      const current = new Map(this.seriesOrder(series).map(book => [book.id, book.index]))
      if (requested.length !== current.size || requested.some(({ id, previousIndex }) =>
        !current.has(id) || current.get(id) !== previousIndex)) {
        throw new Error('This series changed while you were editing it. Reopen the series order and try again.')
      }
      const set = this.database.prepare(`
        UPDATE books SET metadata_json = json_set(metadata_json, '$.seriesIndex', json(?)), last_modified = ?
        WHERE id = ?
      `)
      const clear = this.database.prepare(`
        UPDATE books SET metadata_json = json_remove(metadata_json, '$.seriesIndex'), last_modified = ?
        WHERE id = ?
      `)
      const now = new Date().toISOString()
      let changed = 0
      for (const { id, previousIndex, index } of requested) {
        if (index === previousIndex) continue
        if (index === undefined) clear.run(now, id)
        else set.run(JSON.stringify(index), now, id)
        changed++
      }
      return changed
    })
  }

  bookFilterOptions(field: BookFilterField, query: string): BookFilterOption[] {
    const request = parseBookFilterOptionRequest(field, query)
    const rows = this.database.prepare(`
      WITH candidates AS (
        SELECT books.id, entry.value, book_filter_option_key(entry.value) AS key
        FROM books JOIN json_each(${bookFilterOptionSources[request.field]}) AS entry
        WHERE books.trashed_at IS NULL AND entry.type = 'text'
      )
      SELECT min(value) AS value, count(DISTINCT id) AS count
      FROM candidates WHERE instr(key, ?) > 0
      GROUP BY key ORDER BY key, value LIMIT ?
    `).all(searchKey(request.query), bookFilterOptionLimit)
    return (rows as unknown as BookFilterOption[]).map(({ value, count }) => ({ value, count }))
  }

  readingShelf(shelf: ReadingShelf, offset: number, legacyIds?: string[]): BookPage {
    const request = parseReadingShelfRequest(shelf, offset, legacyIds)
    if (request.shelf !== 'continue') {
      const where = 'WHERE trashed_at IS NULL AND reading_status = ?'
      const total = Number(this.database.prepare(`SELECT count(*) AS total FROM books ${where}`).get(request.shelf)?.total)
      const rows = this.database.prepare(`
        SELECT ${bookProjection} FROM books ${where}
        ${bookOrders['title-asc']} LIMIT ? OFFSET ?
      `).all(request.shelf, bookPageSize, request.offset)
      return { books: (rows as unknown as BookRow[]).map(bookFromRow), total }
    }
    const candidates = `
      WITH candidates(candidate_id, opened_at, legacy_order) AS (
        SELECT id, last_read_at, NULL FROM books
        WHERE trashed_at IS NULL AND reading_status = 'reading' AND last_read_at IS NOT NULL AND ${activeEpub}
        UNION ALL
        SELECT books.id, NULL, legacy.key FROM json_each(?) AS legacy
        JOIN books ON books.id = legacy.value
        WHERE trashed_at IS NULL AND reading_status IS NULL AND last_read_at IS NULL AND ${activeEpub}
      )
    `
    const savedIds = JSON.stringify(request.legacyIds)
    const total = Number(this.database.prepare(`${candidates} SELECT count(*) AS total FROM candidates`).get(savedIds)?.total)
    const rows = this.database.prepare(`
      ${candidates}
      SELECT ${bookProjection} FROM candidates JOIN books ON books.id = candidate_id
      ORDER BY opened_at DESC NULLS LAST, legacy_order, books.id LIMIT ? OFFSET ?
    `).all(savedIds, bookPageSize, request.offset)
    return { books: (rows as unknown as BookRow[]).map(bookFromRow), total }
  }

  setReadingStatus(id: string, status: ReadingStatus | null,
    expected?: { status: ReadingStatus | null; lastModified: string; lastReadAt?: string }): BookDetails {
    const request = parseReadingStatusRequest(id, status)
    return this.transaction(() => {
      if (expected) {
        const current = this.bookDetails(request.id)
        if (!current || (current.readingStatus ?? null) !== expected.status ||
            current.lastModified !== expected.lastModified || current.lastReadAt !== expected.lastReadAt) {
          throw new Error('The local book changed. Preview its reading status again.')
        }
      }
      // An explicit clear suppresses older saved positions until the book is opened again.
      const result = this.database.prepare('UPDATE books SET reading_status = ? WHERE id = ? AND trashed_at IS NULL')
        .run(request.status ?? '', request.id)
      if (!result.changes) throw new Error('This book is no longer in the library.')
      return this.bookDetails(request.id)!
    })
  }

  recordReadingOpen(id: string): void {
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    this.database.prepare(`
      UPDATE books SET last_read_at = ?,
        reading_status = CASE WHEN reading_status = 'finished' THEN reading_status ELSE 'reading' END
      WHERE id = ? AND trashed_at IS NULL AND ${activeEpub}
    `).run(new Date().toISOString(), id)
  }

  trashPage(offset: number): BookPage {
    const request = parseBookPageRequest('', offset)
    const total = Number(this.database.prepare('SELECT count(*) AS total FROM books WHERE trashed_at IS NOT NULL').get()?.total)
    const rows = this.database.prepare(`
      SELECT ${bookProjection} FROM books WHERE trashed_at IS NOT NULL
      ORDER BY trashed_at DESC, id LIMIT ? OFFSET ?
    `).all(bookPageSize, request.offset)
    return { books: (rows as unknown as BookRow[]).map(bookFromRow), total }
  }

  moveBooksToTrash(ids: string[]): TrashMutation {
    return this.changeTrashState(ids, true)
  }

  async mergeBooks(keepId: string, duplicateId: string): Promise<TrashMutation> {
    if (parseTrashIds([keepId, duplicateId]).length !== 2) throw new Error('Select two different library books.')
    const duplicate = this.bookDetails(duplicateId)
    const keep = this.bookDetails(keepId)
    if (!duplicate || !keep) throw new Error('Both books must be in the active library.')
    const missing = duplicate.formats.filter(format => !keep.formats.includes(format))
    const blocked = missing.find(format => keep.trashedFormats?.includes(format))
    if (blocked) throw new Error(`Restore the kept book’s ${blocked.toUpperCase()} file from Trash before merging.`)

    const sourceFormats = this.database.prepare(`
      SELECT format, file_revision, sha256 FROM book_formats WHERE book_id = ? AND trashed_at IS NULL ORDER BY format
    `)
    const duplicateSnapshot = () => JSON.stringify([this.bookDetails(duplicateId), sourceFormats.all(duplicateId)])
    const originalSnapshot = duplicateSnapshot()
    const stagedFiles: { stageId: string; staged: string; format: BookFormat; storagePath: string;
      byteLength: number; sha256: string; journaled: boolean }[] = []
    let committed = false
    try {
      const previousFormats = sourceFormats.all(duplicateId)
      for (const format of missing) {
        const source = await this.original(duplicateId, format)
        const { storagePath } = this.bookFileTarget(keepId, format, false)
        const stageId = randomUUID()
        const staged = stagedBookPath(this.booksFolder, stageId, process.pid)
        const digest = await this.stageBookFile(source, staged, format)
        stagedFiles.push({ stageId, staged, format, storagePath, ...digest, journaled: false })
        if (previousFormats.find(row => row.format === format)?.sha256 !== digest.sha256) {
          throw new Error('The duplicate book file changed. Review the merge again.')
        }
      }
      for (const file of stagedFiles) {
        this.recordPendingFile(file.stageId, keepId, file.storagePath, file.format, false)
        file.journaled = true
      }
      this.transaction(() => {
        const current = this.bookDetails(keepId)
        if (!current || duplicateSnapshot() !== originalSnapshot || !duplicate.formats.every(format =>
          current.formats.includes(format) || stagedFiles.some(file => file.format === format))) {
          throw new Error('The books changed. Review the merge again.')
        }
        for (const file of stagedFiles) {
          if (this.bookFileTarget(keepId, file.format, false).storagePath !== file.storagePath) {
            throw new Error('The destination book changed. Review the merge again.')
          }
          const destination = managedBookPath(this.booksFolder, keepId, file.storagePath, 'ensure', file.format, null)
          try {
            linkSync(file.staged, destination.file)
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
              throw new Error(`The managed ${file.format.toUpperCase()} path already contains a file.`)
            }
            throw new Error(`Could not place the managed ${file.format.toUpperCase()} file.`)
          }
          this.database.prepare(`
            INSERT INTO book_formats (book_id, format, byte_length, sha256) VALUES (?, ?, ?, ?)
          `).run(keepId, file.format, file.byteLength, file.sha256)
          this.clearPendingFile(file.stageId)
        }
        const from = duplicate.additional
        const to = current.additional
        const additional = { ...from, ...to }
        if (to.series && to.series !== from.series) additional.seriesIndex = to.seriesIndex
        if (to.comments) additional.commentsFormat = to.commentsFormat
        const keptIdentifiers = to.identifiers ?? []
        const hasHardcoverId = keptIdentifiers.some(identifier => identifier.type === 'hardcover')
        const identifiers = [...keptIdentifiers,
          ...(from.identifiers ?? []).filter(identifier => !hasHardcoverId || identifier.type !== 'hardcover')]
        additional.identifiers = [...new Map(identifiers.map(value => [JSON.stringify(value), value])).values()]
          .slice(0, maxBookAuthors)
        const metadata = parseBookMetadata({ ...current, authors: current.authors.length ? current.authors : duplicate.authors,
          additional })
        this.writeBookMetadata(current, metadata, new Date().toISOString())
        this.database.prepare(`
          UPDATE books SET reading_status = COALESCE(reading_status, ?),
            last_read_at = COALESCE(last_read_at, ?) WHERE id = ?
        `).run(duplicate.readingStatus ?? null, duplicate.lastReadAt ?? null, keepId)
        this.database.prepare(`
          UPDATE books SET cover = source.cover, cover_mime = source.cover_mime, cover_revision = books.cover_revision + 1
          FROM books AS source WHERE books.id = ? AND source.id = ? AND books.cover IS NULL AND source.cover IS NOT NULL
        `).run(keepId, duplicateId)
        this.database.prepare('UPDATE books SET trashed_at = ? WHERE id = ?').run(new Date().toISOString(), duplicateId)
      })
      committed = true
    } finally {
      for (const file of stagedFiles) {
        await this.cleanStagedFile(file.staged, file.stageId, keepId, file.storagePath, file.format,
          null, file.journaled && !committed)
      }
    }
    this.bookCount = undefined
    this.matchingCount = undefined
    return { changed: 1, bookCount: this.countAllBooks() }
  }

  restoreBooks(ids: string[]): TrashMutation {
    return this.changeTrashState(ids, false)
  }

  private changeTrashState(ids: string[], trash: boolean): TrashMutation {
    const books = parseTrashIds(ids)
    const changed = this.transaction(() => {
      const update = this.database.prepare(trash
        ? 'UPDATE books SET trashed_at = ? WHERE id = ? AND trashed_at IS NULL'
        : 'UPDATE books SET trashed_at = ? WHERE id = ? AND trashed_at IS NOT NULL')
      const timestamp = trash ? new Date().toISOString() : null
      return books.reduce((count, id) => count + Number(update.run(timestamp, id).changes), 0)
    })
    this.bookCount = undefined
    this.matchingCount = undefined
    return { changed, bookCount: this.countAllBooks() }
  }

  private validatePluginId(pluginId: string) {
    if (!isOfficialPluginId(pluginId) && !isCommunityPluginId(pluginId)) throw new Error('Invalid plugin ID.')
  }

  getPluginBookFields(bookId: string, pluginId: string): Record<string, string> {
    this.validatePluginId(pluginId)
    if (!bookIdPattern.test(bookId)) throw new Error('Invalid book ID.')
    const rows = this.database.prepare(`
      SELECT field, value FROM book_plugin_fields WHERE book_id = ? AND plugin_id = ?
    `).all(bookId, pluginId) as { field: string; value: string }[]
    return Object.fromEntries(rows.map(({ field, value }) => [field, value]))
  }

  setPluginBookFields(bookId: string, pluginId: string, fields: Record<string, string | null>): void {
    this.validatePluginId(pluginId)
    if (!bookIdPattern.test(bookId)) throw new Error('Invalid book ID.')
    const entries = Object.entries(fields)
    if (entries.length > 32 || entries.some(([field, value]) => !pluginFieldPattern.test(field) ||
      (value !== null && (typeof value !== 'string' || value.length > 2048 || value.includes('\0'))))) {
      throw new Error('Invalid book plugin fields.')
    }
    this.transaction(() => {
      const set = this.database.prepare(`
        INSERT INTO book_plugin_fields (book_id, plugin_id, field, value) VALUES (?, ?, ?, ?)
        ON CONFLICT (book_id, plugin_id, field) DO UPDATE SET value = excluded.value
      `)
      const remove = this.database.prepare('DELETE FROM book_plugin_fields WHERE book_id = ? AND plugin_id = ? AND field = ?')
      for (const [field, value] of entries) {
        if (value === null) remove.run(bookId, pluginId, field)
        else set.run(bookId, pluginId, field, value)
      }
    })
  }

  pluginBookInventory(offset: number, pluginId: string): { book: BookDetails; trashed: boolean; fields: Record<string, string> }[] {
    this.validatePluginId(pluginId)
    const request = parseBookPageRequest('', offset)
    return this.database.prepare('SELECT id, trashed_at FROM books ORDER BY id LIMIT ? OFFSET ?')
      .all(bookPageSize, request.offset).map(row => ({
        book: this.readBookDetails(String(row.id), true)!,
        trashed: row.trashed_at !== null,
        fields: this.getPluginBookFields(String(row.id), pluginId),
      }))
  }

  bookDetails(id: string): BookDetails | null {
    const book = this.readBookDetails(id, false)
    if (!book) return null
    const fields = this.getPluginBookFields(id, 'hardcover')
    if (fields['match-status'] !== 'Duplicate match') return book

    const otherId = fields['duplicate-book-id']
    const other = otherId && otherId !== id && bookIdPattern.test(otherId)
      ? this.database.prepare(`
        SELECT books.id, books.title, books.authors_json, book_record_ids.record_id
        FROM books JOIN book_record_ids ON book_record_ids.book_id = books.id
        WHERE books.id = ? AND books.trashed_at IS NULL
      `).get(otherId) : undefined
    book.hardcoverDuplicate = other ? { otherBook: {
      id: String(other.id), title: String(other.title), authors: JSON.parse(String(other.authors_json)), recordId: Number(other.record_id),
    } } : {}
    return book
  }

  private readBookDetails(id: string, includeTrashed: boolean): BookDetails | null {
    if (!bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    const row = this.database.prepare(`
      SELECT ${bookProjection}, metadata_json,
        COALESCE(last_modified, imported_at) AS modified,
        (SELECT record_id FROM book_record_ids WHERE book_id = books.id) AS record_id,
        (SELECT json_group_object(format, byte_length) FROM book_formats
          WHERE book_id = books.id AND trashed_at IS NULL) AS sizes,
        (SELECT json_group_array(format ORDER BY format) FROM book_formats
          WHERE book_id = books.id AND trashed_at IS NOT NULL) AS trashed_formats
      FROM books WHERE id = ? AND (? OR trashed_at IS NULL)
    `).get(id, Number(includeTrashed))
    if (!row) return null
    const trashedFormats = JSON.parse(String(row.trashed_formats)) as BookFormat[]
    return {
      ...bookFromRow(row as unknown as BookRow),
      additional: JSON.parse(String(row.metadata_json)),
      lastModified: String(row.modified),
      recordId: Number(row.record_id),
      formatSizes: JSON.parse(String(row.sizes)),
      ...(trashedFormats.length ? { trashedFormats } : {}),
    }
  }

  moveBookFormatsToTrash(id: string, formats: BookFormat[]): BookDetails {
    return this.setBookFormatsTrashState(id, formats, true)
  }

  restoreBookFormats(id: string, formats: BookFormat[]): BookDetails {
    return this.setBookFormatsTrashState(id, formats, false)
  }

  private setBookFormatsTrashState(id: string, formats: BookFormat[], trash: boolean): BookDetails {
    const { id: bookId, formats: selected } = parseBookFormatSelection(id, formats)
    return this.transaction(() => {
      if (!this.bookDetails(bookId)) throw new Error('This book is no longer in the library.')
      const update = this.database.prepare(trash
        ? 'UPDATE book_formats SET trashed_at = ? WHERE book_id = ? AND format = ? AND trashed_at IS NULL'
        : 'UPDATE book_formats SET trashed_at = ? WHERE book_id = ? AND format = ? AND trashed_at IS NOT NULL')
      const now = new Date().toISOString()
      for (const format of selected) {
        if (!update.run(trash ? now : null, bookId, format).changes) {
          const label = format.toUpperCase()
          throw new Error(trash ? `This book has no active ${label} file.` : `This book has no ${label} file in Trash.`)
        }
      }
      this.database.prepare('UPDATE books SET last_modified = ? WHERE id = ?').run(now, bookId)
      return this.bookDetails(bookId)!
    })
  }

  createBook(metadata: BookMetadata): BookDetails {
    const parsed = parseBookMetadata(metadata)
    const { title, authors, additional = {} } = parsed
    const id = randomUUID()
    const now = new Date().toISOString()
    this.database.prepare(`
      INSERT INTO books (id, title, authors_json, search_text, imported_at, storage_path, metadata_json, last_modified)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, title, JSON.stringify(authors), bookSearchText(parsed), parsed.importedAt ?? now,
      bookStoragePath(id, title, authors[0]), JSON.stringify(additional), now)
    this.bookCount = undefined
    this.matchingCount = undefined
    return this.bookDetails(id)!
  }

  editBook(id: string, metadata: BookMetadata): BookDetails {
    const { metadata: parsed } = parseBookEditRequest(id, metadata)
    const book = this.transaction(() => {
      const previous = this.bookDetails(id)
      if (!previous) throw new Error('This book is no longer in the library.')
      this.writeBookMetadata(previous, parsed, new Date().toISOString())
      return this.bookDetails(id)!
    })
    this.matchingCount = undefined
    return book
  }

  editBooks(ids: string[], change: BulkMetadataChange): number {
    const selected = parseTrashIds(ids)
    const { publisher, series, languages, addTags, removeTags, expectedModified } = parseBulkMetadataChange(change)
    const removeTagKeys = new Set(removeTags?.map(searchKey))
    const now = new Date().toISOString()
    const changed = this.transaction(() => {
      let count = 0
      for (const [index, id] of selected.entries()) {
        const previous = this.bookDetails(id)
        if (expectedModified && (expectedModified.length !== selected.length || previous?.lastModified !== expectedModified[index])) {
          throw new Error('A selected book changed. Close the preview and review the updated findings.')
        }
        if (!previous) throw new Error('A selected book is no longer in the library.')
        const additional = { ...previous.additional }
        if (languages) additional.languages = languages
        if (publisher === null) delete additional.publisher
        else if (publisher !== undefined) additional.publisher = publisher
        if (series === null) {
          delete additional.series
          delete additional.seriesIndex
        } else if (series !== undefined) {
          additional.series = series
        }
        if (addTags || removeTags) {
          const existing = additional.tags ?? []
          const tags = existing.filter(tag => !removeTagKeys.has(searchKey(tag)))
          const tagKeys = new Set(tags.map(searchKey))
          // Apply removals first so a tag can be added back with a different spelling.
          for (const tag of addTags ?? []) {
            const key = searchKey(tag)
            if (tagKeys.has(key)) continue
            tags.push(tag)
            tagKeys.add(key)
          }
          if (tags.length > maxBookAuthors && tags.length > existing.length) {
            throw new Error(`A book can have up to ${maxBookAuthors} tags.`)
          }
          if (tags.length) additional.tags = tags
          else delete additional.tags
        }
        if (JSON.stringify(additional) === JSON.stringify(previous.additional)) continue
        this.writeBookMetadata(previous, { ...previous, additional }, now)
        count++
      }
      return count
    })
    if (changed) this.matchingCount = undefined
    return changed
  }

  private writeBookMetadata(previous: BookDetails, metadata: BookMetadata, modifiedAt: string) {
    const { title, authors, importedAt = previous.importedAt, additional = previous.additional } = metadata
    this.database.prepare(`
      UPDATE books SET title = ?, authors_json = ?, search_text = ?, imported_at = ?,
        metadata_json = ?, last_modified = ? WHERE id = ?
    `).run(title, JSON.stringify(authors), bookSearchText({ title, authors, additional }),
      importedAt, JSON.stringify(additional), modifiedAt, previous.id)
  }

  workspace(): Workspace {
    const selectedTheme = this.database.prepare("SELECT value FROM settings WHERE key = 'theme'").get()?.value
    const { themes, commands, errors } = this.extensions
    const themeId = themes.find(theme => theme.id === selectedTheme)?.id ?? defaultTheme
    return { bookCount: this.countAllBooks(), themes, themeId, commands, extensionErrors: errors }
  }

  setOfficialThemes(packages: OfficialThemePackage[]) {
    const update = this.officialThemeUpdates.then(async () => {
      this.extensions = await loadExtensions(this.extensionsFolder, packages)
      return this.workspace()
    })
    this.officialThemeUpdates = update.then(() => {}, () => {})
    return update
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
    return resources.readImage(asset)
  }

  cover(id: string, revision?: number): Cover | undefined {
    const row = this.database.prepare(`
      SELECT cover, cover_mime FROM books WHERE id = ? AND (? IS NULL OR cover_revision = ?)
    `).get(id, revision ?? null, revision ?? null)
    if (!row?.cover) return undefined
    return { bytes: row.cover, mime: row.cover_mime } as Cover
  }

  async setBookCover(id: string, source: string | null): Promise<BookDetails> {
    if (!bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    const cover = source === null ? undefined : await readCoverImage(source)
    return this.updateCover(id, cover)
  }

  applyDownloadedCover(id: string, bytes: Uint8Array, revision: number) {
    if (!bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    return this.updateCover(id, validateCoverImage(Buffer.from(bytes)), revision)
  }

  private updateCover(id: string, cover?: Cover, revision?: number): BookDetails {
    return this.transaction(() => {
      const mutation = this.database.prepare(`
        UPDATE books SET cover = ?, cover_mime = ?, cover_revision = cover_revision + 1, last_modified = ?
        WHERE id = ? AND trashed_at IS NULL AND (? IS NULL OR cover_revision = ?)
      `).run(cover?.bytes ?? null, cover?.mime ?? null, new Date().toISOString(), id, revision ?? null, revision ?? null)
      if (!mutation.changes) throw new Error(revision === undefined ? 'This book is no longer in the library.'
        : 'The book or its cover changed. Search for covers again.')
      return this.bookDetails(id)!
    })
  }

  async readEpubChapter(id: string, index: number) {
    const sourceKey = this.activeEpubKey(id)
    const chapter = await readEpubChapter(await this.original(id, 'epub'), index)
    this.requireEpubKey(id, sourceKey)
    return { ...chapter, sourceKey }
  }

  async readEpubAtPercentage(id: string, percentage: number, sourceKey: string) {
    this.requireEpubKey(id, sourceKey)
    const target = await readEpubAtPercentage(await this.original(id, 'epub'), percentage)
    this.requireEpubKey(id, sourceKey)
    return { ...target, chapter: { ...target.chapter, sourceKey } }
  }

  private *booklaneEditions(positions: BooklanePosition[]): Generator<BooklaneEdition> {
    const base = `
      SELECT ${booklaneIdentityProjection}
      FROM book_formats JOIN books ON books.id = book_id
      WHERE format = 'epub' AND book_formats.trashed_at IS NULL AND books.trashed_at IS NULL
    `
    const rows = positions.some(position => position.book)
      ? this.database.prepare(base).iterate()
      : this.database.prepare(base + ' AND sha256 IN (SELECT value FROM json_each(?))')
        .iterate(JSON.stringify(positions.map(position => position.sha256)))
    for (const row of rows) {
      yield {
        id: String(row.id), title: String(row.title), sha256: String(row.sha256),
        byteLength: Number(row.byte_length), book: booklaneIdentity(row),
      }
    }
  }

  booklaneSyncInventory(ids?: string[]): BooklaneSyncLocalBook[] {
    const rows = this.database.prepare(`
      SELECT ${booklaneIdentityProjection}, book_formats.trashed_at AS epub_trashed_at
      FROM books LEFT JOIN book_formats ON books.id = book_id AND book_formats.format = 'epub'
      WHERE books.trashed_at IS NULL AND (? IS NULL OR books.id IN (SELECT value FROM json_each(?)))
      ORDER BY books.id LIMIT ?
    `).all(ids ? JSON.stringify(ids) : null, ids ? JSON.stringify(ids) : null, desktopSyncCatalogLimit + 1)
    if (rows.length > desktopSyncCatalogLimit) throw new Error('The desktop library exceeds the 50,000-record sync catalog limit.')
    return rows.map(row => ({
      id: String(row.id), book: booklaneIdentity(row),
      ...(row.epub_trashed_at ? { epubInTrash: true }
        : typeof row.sha256 === 'string' ? { sha256: row.sha256, byteLength: Number(row.byte_length) } : {}),
    }))
  }

  async booklaneSyncLocation(id: string, expectedHash: string, source: BooklanePosition,
    verifyBytes = false) {
    this.requireEpubKey(id, expectedHash)
    const file = await this.original(id, 'epub')
    const section = source.sha256 === expectedHash ? { index: source.section }
      : source.sectionSha256 ? { digest: source.sectionSha256 } : undefined
    if (!section) return undefined
    const location = await booklaneSection(file, section)
    if (!location || (source.sectionSha256 && source.sectionSha256 !== location.digest)) return undefined
    if (verifyBytes) {
      const stat = await lstat(file)
      if (await this.fingerprintManaged(id, stat.size, 'epub') !== expectedHash) return undefined
    }
    this.requireEpubKey(id, expectedHash)
    return { section: location.index, sectionSha256: location.digest }
  }

  async importBooklaneSyncEpub(file: string, digest: string, target?: BooklaneSyncLocalBook) {
    if (target) {
      await this.storeBookFile(target.id, 'epub', file, false, undefined, { digest, revision: null, syncTarget: target })
      return { id: target.id, status: 'attached' as const }
    }
    const result = await this.importBook(file, 'epub', { expectedDigest: digest, booklaneSync: true })
    if (result.status === 'review') throw new Error('Unexpected duplicate review.')
    return { id: result.book.id, status: result.status }
  }

  private booklaneEpubInTrash(digest: string) {
    return this.database.prepare(`
      SELECT 1 FROM book_formats JOIN books ON books.id = book_id
      WHERE format = 'epub' AND sha256 = ? AND (books.trashed_at IS NOT NULL OR book_formats.trashed_at IS NOT NULL)
      LIMIT 1
    `).get(digest)
  }

  async matchBooklaneProgress(positions: BooklanePosition[], exporting = false): Promise<BooklaneMatch[]> {
    const pick = indexBooklaneEditions(this.booklaneEditions(positions), positions)
    const matches: BooklaneMatch[] = []
    const targetCounts = new Map<string, number>()
    for (const position of positions) {
      const match = pick(position)
      if (!match) continue
      const { edition: { id, title, sha256, byteLength, book }, method } = match
      targetCounts.set(id, (targetCounts.get(id) ?? 0) + 1)
      try {
        if (sha256 !== position.sha256 && !position.sectionSha256) continue
        const file = await this.original(id, 'epub')
        const location = await booklaneSection(file, sha256 === position.sha256
          ? { index: position.section } : { digest: position.sectionSha256! })
        if (!location || (position.sectionSha256 && location.digest !== position.sectionSha256)) continue
        if (await this.fingerprintManaged(id, byteLength, 'epub') !== sha256) continue
        this.requireEpubKey(id, sha256)
        const source = exporting ? { sha256, section: location.index, sectionSha256: location.digest, book } : position
        matches.push({ id, title, sha256, section: location.index, source, method })
      } catch {
        // Missing or unreadable editions cannot receive a portable bookmark.
      }
    }
    return matches.filter(match => targetCounts.get(match.id) === 1)
  }

  private activeEpubKey(id: string) {
    const row = this.database.prepare(`
      SELECT sha256 FROM book_formats JOIN books ON books.id = book_id
      WHERE book_id = ? AND format = 'epub' AND books.trashed_at IS NULL AND book_formats.trashed_at IS NULL
    `).get(id)
    if (!row) throw new Error('This book has no active EPUB.')
    return String(row.sha256)
  }

  private requireEpubKey(id: string, key: string) {
    if (this.activeEpubKey(id) !== key) throw new Error('The source EPUB changed. Try again.')
  }

  async epubExportSource(id: string) {
    const sourceKey = this.activeEpubKey(id)
    const source = await this.original(id, 'epub')
    this.requireEpubKey(id, sourceKey)
    const book = this.bookDetails(id)
    if (!book) throw new Error('This book is no longer in the library.')
    return { source, book, cover: this.cover(id) }
  }

  async preparePdfConversion(id: string) {
    const book = this.bookDetails(id)
    if (!book) throw new Error('This book is no longer in the library.')
    this.bookFileTarget(id, 'pdf', false)
    const sourceKey = this.activeEpubKey(id)
    const sections = await readEpubForPrint(await this.original(id, 'epub'))
    this.requireEpubKey(id, sourceKey)
    return { title: book.title, authors: book.authors, sections, sourceKey }
  }

  attachConvertedPdf(id: string, source: string, sourceKey: string) {
    this.requireEpubKey(id, sourceKey)
    return this.storeBookFile(id, 'pdf', source, false, sourceKey)
  }

  backupLibraryId(): string {
    this.database.prepare("INSERT OR IGNORE INTO settings VALUES ('backup_library_id', ?)").run(randomUUID())
    const value = this.database.prepare("SELECT value FROM settings WHERE key = 'backup_library_id'").get()?.value
    if (typeof value !== 'string' || !bookIdPattern.test(value)) throw new Error('Invalid library identity.')
    return value
  }

  async original(id: string, format?: BookFormat): Promise<string> {
    if (!bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    if (format !== undefined && !isBookFormat(format)) throw new Error('Unsupported book file format.')
    const row = this.database.prepare('SELECT storage_path FROM books WHERE id = ? AND trashed_at IS NULL').get(id)
    if (!row) throw new Error('This book is no longer in the library.')
    const { format: selected, file_revision: revision } = this.database.prepare(`
      SELECT format, file_revision FROM book_formats
      WHERE book_id = ? AND trashed_at IS NULL AND (? IS NULL OR format = ?) ORDER BY format LIMIT 1
    `).get(id, format ?? null, format ?? null) ?? {}
    if (!isBookFormat(selected)) throw new Error('This book does not have the requested file.')
    const { file } = managedBookPath(this.booksFolder, id, String(row.storage_path), 'existing', selected, revision as string | null)
    try {
      if ((await lstat(file)).isFile()) return file
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    throw new Error(`The managed ${selected.toUpperCase()} file is unavailable.`)
  }

  async attachBookFile(id: string, source: string): Promise<BookDetails> {
    if (!bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    const format = extname(source).slice(1).toLowerCase()
    if (!isBookFormat(format)) throw new Error('Select an EPUB or PDF file.')
    return this.storeBookFile(id, format, source, false)
  }

  async replaceBookFile(id: string, format: BookFormat, source: string): Promise<BookDetails> {
    if (!bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    if (!isBookFormat(format)) throw new Error('Unsupported book file format.')
    if (extname(source).slice(1).toLowerCase() !== format) {
      throw new Error(`Select a replacement ${format.toUpperCase()} file.`)
    }
    return this.storeBookFile(id, format, source, true)
  }

  private async storeBookFile(id: string, format: BookFormat, source: string, replacement: boolean, epubSourceKey?: string,
    reviewed?: { digest: string; revision: string | null; syncTarget?: BooklaneSyncLocalBook }) {
    const { storagePath, fileRevision } = this.bookFileTarget(id, format, replacement)
    if (reviewed && fileRevision !== reviewed.revision) throw new Error('The destination EPUB changed. Import it again to review.')
    const stageId = randomUUID()
    const revision = replacement ? stageId : null
    const staged = stagedBookPath(this.booksFolder, stageId, process.pid)
    const { byteLength, sha256 } = await this.stageBookFile(source, staged, format)
    let journaled = false
    let committed = false
    try {
      if (reviewed && reviewed.digest !== sha256) throw new Error('The incoming EPUB changed. Import it again to review.')
      const cover = format === 'epub' ? (await inspectEpub(staged, basename(source, extname(source)).slice(0, 500))).cover : undefined
      this.recordPendingFile(stageId, id, storagePath, format, replacement)
      journaled = true
      const book = this.transaction(() => {
        if (epubSourceKey !== undefined) this.requireEpubKey(id, epubSourceKey)
        const current = this.bookFileTarget(id, format, replacement)
        if (current.storagePath !== storagePath || current.fileRevision !== fileRevision) {
          throw new Error('This book file has changed. Try again.')
        }
        if (reviewed?.syncTarget) {
          const [target] = this.booklaneSyncInventory([id])
          if (JSON.stringify(target) !== JSON.stringify(reviewed.syncTarget) ||
              this.database.prepare("SELECT 1 FROM book_formats WHERE format = 'epub' AND sha256 = ? LIMIT 1").get(sha256)) {
            throw new Error('The library entry or EPUB changed. Preview the sync again.')
          }
        }
        const placement = managedBookPath(this.booksFolder, id, storagePath, 'ensure', format, revision)
        try {
          // Linking gives the destination an exclusive name while retaining a staged link for recovery.
          linkSync(staged, placement.file)
        } catch (error) {
          const { code } = error as NodeJS.ErrnoException
          if (code === 'EEXIST') {
            throw new Error(`The managed ${format.toUpperCase()} path already contains a file.`)
          }
          if (code === 'ENOTSUP' || code === 'EXDEV') {
            throw new Error('The library filesystem must support hard links to store this book file.')
          }
          throw error
        }
        if (replacement) this.database.prepare(`
          UPDATE book_formats SET byte_length = ?, sha256 = ?, file_revision = ? WHERE book_id = ? AND format = ?
        `).run(byteLength, sha256, revision, id, format)
        else this.database.prepare(`
          INSERT INTO book_formats (book_id, format, byte_length, sha256) VALUES (?, ?, ?, ?)
        `).run(id, format, byteLength, sha256)
        this.database.prepare('UPDATE books SET last_modified = ? WHERE id = ?').run(new Date().toISOString(), id)
        if (cover && !replacement) this.database.prepare(`
          UPDATE books SET cover = ?, cover_mime = ?, cover_revision = cover_revision + 1
          WHERE id = ? AND cover IS NULL
        `).run(cover.bytes, cover.mime, id)
        this.clearPendingFile(stageId)
        return this.bookDetails(id)!
      })
      committed = true
      return book
    } finally {
      await this.cleanStagedFile(staged, stageId, id, storagePath, format, revision, journaled && !committed)
    }
  }

  private bookFileTarget(id: string, format: BookFormat, replacement: boolean) {
    const row = this.database.prepare(`
      SELECT storage_path, format, file_revision, book_formats.trashed_at AS format_trashed_at FROM books
      LEFT JOIN book_formats ON book_id = books.id AND format = ? WHERE id = ? AND books.trashed_at IS NULL
    `).get(format, id)
    if (!row) throw new Error('This book is no longer in the library.')
    if (row.format_trashed_at) throw new Error(`Restore the ${format.toUpperCase()} file from Trash first.`)
    if (replacement && !row.format) throw new Error(`This book does not have a ${format.toUpperCase()} file to replace.`)
    if (!replacement && row.format) throw new Error(`This book already has a ${format.toUpperCase()} file.`)
    return { storagePath: String(row.storage_path), fileRevision: row.file_revision as string | null }
  }

  private async stageBookFile(source: string, staged: string, format: BookFormat) {
    const entry = await lstat(source)
    const label = format.toUpperCase()
    if (!entry.isFile() || entry.size > maxBookBytes) throw new Error(`Select a regular ${label} file up to 512 MiB.`)
    requireDirectory(this.booksFolder)
    await copyFile(source, staged, constants.COPYFILE_EXCL)
    try {
      await chmod(staged, 0o600)
      const copied = await open(staged, 'r+')
      try {
        if ((await copied.stat()).size > maxBookBytes) throw new Error(`The copied ${label} exceeds 512 MiB.`)
        if (format === 'pdf') {
          const header = Buffer.alloc(1_024)
          const { bytesRead } = await copied.read(header, 0, header.length, 0)
          if (!/%PDF-\d\.\d/.test(header.toString('latin1', 0, bytesRead))) {
            throw new Error('The selected file does not have a valid PDF header.')
          }
        }
        await copied.sync()
        return await fingerprint(copied, format)
      } finally {
        await copied.close()
      }
    } catch (error) {
      await rm(staged, { force: true })
      throw error
    }
  }

  private recordPendingFile(stageId: string, bookId: string, storagePath: string, format: BookFormat, replacement: boolean) {
    this.database.prepare(`
      INSERT INTO pending_book_files (stage_id, process_id, book_id, format, storage_path, replacement)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      stageId, process.pid, bookId, format, storagePath, Number(replacement),
    )
  }

  private clearPendingFile(stageId: string) {
    this.database.prepare('DELETE FROM pending_book_files WHERE stage_id = ?').run(stageId)
  }

  private async cleanStagedFile(
    staged: string, stageId: string, bookId: string, storagePath: string, format: BookFormat,
    revision: string | null, rollback: boolean,
  ) {
    try {
      requireDirectory(this.booksFolder)
      if (rollback) this.transaction(() => {
        removeUnindexedFile(this.booksFolder, bookId, storagePath, format, staged, revision)
        this.clearPendingFile(stageId)
      })
      await rm(staged, { force: true })
    } catch {
      // Keep the staged file and journal together if rollback must be retried on startup.
    }
  }

  async importBooks(files: string[], review = false): Promise<ImportResult> {
    if (review) this.discardImportDuplicates()
    const result: ImportResult = { imported: [], existing: [], failures: [] }
    for (const file of files) {
      await this.addImport(result, file, basename(file), review)
    }
    return result
  }

  deviceTrashFingerprints() {
    return this.database.prepare(`
      SELECT DISTINCT format, sha256
      FROM book_formats JOIN books ON books.id = book_id
      WHERE books.trashed_at IS NOT NULL OR book_formats.trashed_at IS NOT NULL
    `).all().map(row => `.${row.format}:${row.sha256}`)
  }

  async importManagedBook(file: string, metadata: BookMetadata | undefined, target?: string) {
    const format = extname(file).slice(1).toLowerCase()
    if (!isBookFormat(format)) throw new Error('Passalibre can import EPUB and PDF files.')
    const result = await this.importBook(file, format, {
      metadata: metadata && parseBookMetadata(metadata), attachTo: target,
    })
    if (result.status === 'review') throw new Error('Unexpected duplicate review.')
    return { id: result.book.id, imported: result.status === 'imported' }
  }

  async importDeviceBook(file: string) {
    const format = extname(file).slice(1).toLowerCase()
    if (!isBookFormat(format)) throw new Error('Select an EPUB or PDF file.')
    const result = await this.importBook(file, format)
    if (result.status === 'review') throw new Error('Unexpected duplicate review.')
    return result.status
  }

  async importFolder(folder: string, recursive: boolean, review = false): Promise<ImportResult> {
    if (review) this.discardImportDuplicates()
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
            await this.addImport(result, file, name, review)
          }
        }
      } catch {
        result.failures.push({ name: label, reason: 'The folder could not be read.' })
      }
    }

    await visit(root, '.')
    return result
  }

  private async addImport(result: ImportResult, file: string, name: string, review: boolean) {
    try {
      const outcome = await this.importBook(file, 'epub', review ? { name } : undefined)
      if (outcome.status === 'review') (result.duplicates ??= []).push(outcome.duplicate)
      else result[outcome.status].push(outcome.book)
    } catch (error) {
      result.failures.push({
        name,
        reason: (error as NodeJS.ErrnoException).code ? 'The EPUB could not be copied or read.' : (error as Error).message,
      })
    }
  }

  discardImportDuplicates() {
    this.pendingImportDuplicates.clear()
  }

  async resolveImportDuplicate(token: string, action: ImportDuplicateAction, id?: string) {
    const proposal = this.pendingImportDuplicates.get(token)
    if (!proposal) throw new Error('This import review has expired. Import the EPUB again.')
    if (proposal.resolving) throw new Error('This import choice is already being applied.')
    if (action === 'skip') {
      this.pendingImportDuplicates.delete(token)
      return null
    }
    proposal.resolving = true
    try {
      if (action === 'keep') {
        const result = await this.importBook(proposal.file, 'epub', { expectedDigest: proposal.digest })
        if (result.status === 'review') throw new Error('Unexpected duplicate review.')
        this.pendingImportDuplicates.delete(token)
        return { book: result.book, added: result.status === 'imported' }
      }
      const target = id ? proposal.targets.get(id) : undefined
      if (!id || !target || target.action !== action) throw new Error('Choose a matching library entry.')
      const book = await this.storeBookFile(id, 'epub', proposal.file, action === 'replace', undefined,
        { digest: proposal.digest, revision: target.revision })
      this.pendingImportDuplicates.delete(token)
      return { book, added: false }
    } finally {
      proposal.resolving = false
    }
  }

  private proposeImportDuplicate(file: string, name: string, digest: string, title: string, authors: string[]) {
    if (!authors.length) return
    const authorsKey = authorSet(authors)
    const targets = new Map<string, { action: 'attach' | 'replace'; revision: string | null }>()
    const candidates: ImportDuplicate['candidates'] = []
    const rows = this.database.prepare(`
      SELECT books.id, books.title, books.authors_json, book_record_ids.record_id,
        book_formats.format, book_formats.file_revision, book_formats.trashed_at AS format_trashed_at
      FROM books JOIN book_record_ids ON book_record_ids.book_id = books.id
      LEFT JOIN book_formats ON book_formats.book_id = books.id AND book_formats.format = 'epub'
      WHERE books.trashed_at IS NULL AND book_import_identity(books.title) = ?
      ORDER BY book_record_ids.record_id
    `).iterate(importIdentity(title))
    for (const row of rows) {
      const existingAuthors = JSON.parse(String(row.authors_json)) as string[]
      if (authorSet(existingAuthors) !== authorsKey) continue
      if (candidates.length >= 20) throw new Error('Too many matching entries. Attach or replace this EPUB from Book details.')
      const id = String(row.id)
      const action = row.format_trashed_at ? 'trashed' : row.format === 'epub' ? 'replace' : 'attach'
      candidates.push({ id, title: String(row.title), recordId: Number(row.record_id), action })
      if (action !== 'trashed') targets.set(id, { action, revision: row.file_revision as string | null })
    }
    if (!candidates.length) return
    if (this.pendingImportDuplicates.size >= maxPendingImportDuplicates) {
      throw new Error('The duplicate review is full. Import this EPUB in a smaller batch.')
    }
    const token = randomUUID()
    this.pendingImportDuplicates.set(token, { file, digest, targets })
    return { token, name, title, authors, candidates }
  }

  private async fingerprintManaged(id: string, byteLength: number, format: BookFormat) {
    try {
      const path = await this.original(id, format)
      const entry = await lstat(path)
      if (!entry.isFile() || entry.size !== byteLength) return
      const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
      try {
        const current = await file.stat()
        if (!current.isFile() || current.dev !== entry.dev || current.ino !== entry.ino || current.size !== byteLength) return
        const value = await fingerprint(file, format)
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

  private findFingerprint(byteLength: number, sha256: string, format: BookFormat, invalid: Set<string>) {
    const rows = this.database.prepare(`
      SELECT ${bookProjection}, active.file_revision
      FROM books JOIN book_formats AS active ON active.book_id = books.id
      WHERE books.trashed_at IS NULL AND active.trashed_at IS NULL AND active.format = ? AND active.byte_length = ? AND active.sha256 = ?
      ORDER BY imported_at, id
    `).iterate(format, byteLength, sha256)
    for (const row of rows) {
      const key = `${row.id}:${row.file_revision ?? ''}`
      if (!invalid.has(key)) return { book: bookFromRow(row as unknown as BookRow), revision: row.file_revision, key }
    }
  }

  private async importBook(file: string, format: BookFormat = 'epub',
    review?: { name?: string; expectedDigest?: string; booklaneSync?: boolean; metadata?: BookMetadata; attachTo?: string }): Promise<ImportOutcome> {
    const inspect = this.extensions.formats.get(extname(file).slice(1).toLowerCase())
    if (format === 'epub' && !inspect) throw new Error('Select an EPUB file.')
    const id = randomUUID()
    const pending = stagedBookPath(this.booksFolder, id, process.pid)
    const { byteLength, sha256 } = await this.stageBookFile(file, pending, format)
    let placement: ReturnType<typeof managedBookPath> | undefined
    let committed = false
    let moved = false
    try {
      if (review?.expectedDigest && review.expectedDigest !== sha256) {
        throw new Error('The incoming EPUB changed. Import it again to review.')
      }
      const invalid = new Set<string>()
      let parsed: Awaited<ReturnType<typeof inspectEpub>> | undefined
      while (true) {
        let existing = this.findFingerprint(byteLength, sha256, format, invalid)
        if (!existing) {
          const titleFallback = basename(file, extname(file)).trim().slice(0, 500) || 'Untitled PDF'
          parsed ??= format === 'pdf' ? { title: titleFallback, authors: [], cover: undefined, metadata: undefined } : await inspect!(pending, titleFallback)
          const target = review?.attachTo ? this.bookDetails(review.attachTo) : null
          if (target && !target.formats.includes(format) && !target.trashedFormats?.includes(format)) {
            const book = await this.attachBookFile(target.id, file)
            return { status: 'imported', book }
          }
          const { cover } = parsed
          const { title, authors, additional = {} } = review?.metadata ??
            { title: parsed.title, authors: parsed.authors, additional: parsed.metadata }
          if (review?.name) {
            const duplicate = this.proposeImportDuplicate(file, review.name, sha256, title, authors)
            if (duplicate) return { status: 'review', duplicate }
          }
          if (!placement) {
            placement = managedBookPath(this.booksFolder, id, bookStoragePath(id, title, authors[0]), 'new', format)
            // Record ownership of this new directory before moving the book into it.
            this.database.prepare('INSERT INTO pending_books (id, process_id, storage_path, format) VALUES (?, ?, ?, ?)').run(id, process.pid, placement.storagePath, format)
          }
          const { file: managed, storagePath } = placement
          const inserted = this.transaction(() => {
            if (review?.booklaneSync && this.booklaneEpubInTrash(sha256)) {
              throw new Error('The EPUB is retained in desktop Trash. Restore it from Trash to sync it.')
            }
            // An import may have committed while this file was being inspected.
            existing = this.findFingerprint(byteLength, sha256, format, invalid)
            if (existing) return
            const importedAt = review?.metadata?.importedAt ?? new Date().toISOString()
            managedBookPath(this.booksFolder, id, storagePath, 'existing', format)
            renameSync(pending, managed)
            moved = true
            this.database.prepare(`
              INSERT INTO books (id, title, authors_json, search_text, imported_at, cover, cover_mime, storage_path, metadata_json)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
              id, title, JSON.stringify(authors), bookSearchText({ title, authors, additional }), importedAt,
              cover?.bytes ?? null, cover?.mime ?? null, storagePath, JSON.stringify(additional),
            )
            this.database.prepare(`
              INSERT INTO book_formats (book_id, format, byte_length, sha256) VALUES (?, ?, ?, ?)
            `).run(id, format, byteLength, sha256)
            this.database.prepare('DELETE FROM pending_books WHERE id = ?').run(id)
            return bookFromRow(this.database.prepare(`SELECT ${bookProjection} FROM books WHERE id = ?`).get(id) as unknown as BookRow)
          })
          if (inserted) {
            committed = true
            this.bookCount = undefined
            this.matchingCount = undefined
            return { status: 'imported', book: inserted }
          }
        }
        if (!existing) continue
        const stored = await this.fingerprintManaged(existing.book.id, byteLength, format)
        const active = this.database.prepare(`
          SELECT 1 FROM book_formats JOIN books ON book_id = books.id
          WHERE book_id = ? AND books.trashed_at IS NULL AND book_formats.trashed_at IS NULL AND format = ?
          AND file_revision IS ? AND byte_length = ? AND sha256 = ?
        `).get(existing.book.id, format, existing.revision, byteLength, sha256)
        if (!active) continue
        if (stored === sha256) return { status: 'existing', book: existing.book }
        invalid.add(existing.key)
      }
    } finally {
      if (!committed) {
        try {
          requireDirectory(this.booksFolder)
          if (!moved) await rm(pending, { force: true })
          if (placement) {
            const { file: managed } = managedBookPath(this.booksFolder, id, placement.storagePath, 'existing', format)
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
