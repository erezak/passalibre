import type { LibraryGroup } from './library-grouping.js'
import type { OfficialPluginId, OfficialPluginStatus } from './official-plugins.js'
import type { BooklaneSyncActivity, BooklaneSyncControl, BooklaneSyncPreview, BooklaneSyncProgressChoice, BooklaneSyncResult, BooklaneSyncSavedPosition } from './booklane-sync.js'
import type { BooklanePosition, BooklanePreview } from './booklane-progress.js'
import type { AndroidSyncDevice, AndroidSyncPreview, AndroidSyncResult } from './android-sync.js'
import type { CommunityPluginSettings } from './community-plugins.js'
import type { ReadingSyncDirection, ReadingSyncPreview } from './reading-service.js'
import type { MetadataPluginId } from './included-plugins.js'
import type { NetworkProxy } from './network-proxy.js'
import type { MetadataLookupRequest, MetadataMatch } from './metadata-lookup.js'
import type { EpubChapter, EpubReadingTarget } from './epub-reader.js'
import type { BulkMetadataChange } from './bulk-metadata.js'

export const bookIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export const bookPageSize = 100
export const maxBookPageOffset = 1_000_000
export const maxBookQueryLength = 256
export const legacyLibraryMessage = 'This library uses an older storage layout. Back it up and create a new library.'
export const bookSorts = ['title-asc', 'title-desc', 'added-asc', 'added-desc', 'series'] as const
export type BookSort = typeof bookSorts[number]
export interface BookFilters {
  author?: string
  series?: string
  tag?: string
}
export type BookFilterField = keyof BookFilters
export type BookFilterOption = { value: string; count: number }
export const bookFilterOptionLimit = 20

export function parseBookFilterOptionRequest(field: unknown, query: unknown): { field: BookFilterField; query: string } {
  if (field !== 'author' && field !== 'series' && field !== 'tag') throw new Error('Invalid book filter field.')
  if (typeof query !== 'string' || query.length > maxBookMetadataLength) throw new Error('Invalid filter search.')
  return { field, query: query.trim() }
}

export const defaultBookSort: BookSort = 'title-asc'
export const maxBookMetadataLength = 500
export const maxBookAuthors = 50
export const maxBookCommentsLength = 20_000
export type BookFormat = 'epub' | 'pdf'

export function isBookFormat(value: unknown): value is BookFormat {
  return value === 'epub' || value === 'pdf'
}

export function parseBookFormatSelection(id: unknown, formats: unknown): { id: string; formats: BookFormat[] } {
  if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
  if (!Array.isArray(formats) || formats.length < 1 || formats.length > 2) throw new Error('Select an EPUB or PDF format.')
  const selection = Array.from(formats)
  if (!selection.every(isBookFormat)) throw new Error('Unsupported book format.')
  return { id, formats: [...new Set(selection)] }
}

export function isBookSort(sort: unknown): sort is BookSort {
  return typeof sort === 'string' && (bookSorts as readonly string[]).includes(sort)
}

export function parseBookPageRequest(query: unknown, offset: unknown, sort: unknown = defaultBookSort) {
  if (typeof query !== 'string' || query.length > maxBookQueryLength) throw new Error('Invalid search query.')
  if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0 || offset > maxBookPageOffset) {
    throw new Error('Invalid book page offset.')
  }
  if (!isBookSort(sort)) throw new Error('Invalid book sort order.')
  return { query, offset, sort }
}

export interface BookMetadata {
  title: string
  authors: string[]
  importedAt?: string
  additional?: AdditionalBookMetadata
}

export const bookTextFields = {
  titleSort: 'Title sort', authorSort: 'Author sort', publisher: 'Publisher', series: 'Series',
  bookProducer: 'Book producer', rights: 'Rights', publicationType: 'Publication type',
} as const

export interface AdditionalBookMetadata extends Partial<Record<keyof typeof bookTextFields, string>> {
  seriesIndex?: number
  publicationDate?: string
  tags?: string[]
  languages?: string[]
  rating?: number
  comments?: string
  commentsFormat?: 'text' | 'html'
  identifiers?: { type: string; value: string }[]
  pages?: number
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid book metadata.')
  return value as Record<string, unknown>
}

function optionalText(value: unknown, label: string, limit = maxBookMetadataLength) {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.length > limit) throw new Error(`${label} must be at most ${limit} characters.`)
  return value.trim() || undefined
}

export function parseBookFilters(value: unknown = {}): BookFilters {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid book filters.')
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) throw new Error('Invalid book filters.')
  const result: BookFilters = {}
  const input = value as Record<string, unknown>
  for (const key of Reflect.ownKeys(input)) {
    if (key !== 'author' && key !== 'series' && key !== 'tag') throw new Error('Invalid book filter field.')
    const text = optionalText(input[key], `${key[0].toUpperCase()}${key.slice(1)} filter`)
    if (text) result[key] = text
  }
  return result
}

function validDate(value: string) {
  const timestamp = Date.parse(value + 'T00:00:00.000Z')
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value
}

export function parseAdditionalBookMetadata(value: unknown): AdditionalBookMetadata {
  const input = record(value)
  const result: AdditionalBookMetadata = {}
  for (const key of Object.keys(bookTextFields) as (keyof typeof bookTextFields)[]) {
    const text = optionalText(input[key], bookTextFields[key])
    if (text) result[key] = text
  }
  const publicationDate = optionalText(input.publicationDate, 'Publication date')
  if (publicationDate) {
    const expanded = publicationDate.length === 4 ? publicationDate + '-01-01'
      : publicationDate.length === 7 ? publicationDate + '-01' : publicationDate
    if (!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(publicationDate) || !validDate(expanded)) {
      throw new Error('Enter a publication date as YYYY, YYYY-MM or YYYY-MM-DD.')
    }
    result.publicationDate = publicationDate
  }
  const { seriesIndex, rating, pages, commentsFormat } = input
  if (seriesIndex !== undefined) {
    if (typeof seriesIndex !== 'number' || !Number.isFinite(seriesIndex)) throw new Error('Enter a valid series index.')
    result.seriesIndex = seriesIndex
  }
  if (rating !== undefined) {
    if (typeof rating !== 'number' || !Number.isFinite(rating) || rating < 0 || rating > 5) {
      throw new Error('Enter a rating between 0 and 5.')
    }
    result.rating = rating
  }
  if (pages !== undefined) {
    if (typeof pages !== 'number' || !Number.isSafeInteger(pages) || pages < 1) throw new Error('Enter a positive page count.')
    result.pages = pages
  }
  for (const [key, label] of [['tags', 'tags'], ['languages', 'language codes']] as const) {
    const values = input[key]
    if (values === undefined) continue
    if (!Array.isArray(values) || values.length > maxBookAuthors) throw new Error(`Enter up to ${maxBookAuthors} ${label}.`)
    const cleaned = Array.from(values, item => {
      const text = optionalText(item, label)
      if (key === 'languages' && text && !/^[a-z]{2,3}(?:-[a-z0-9]{1,8})*$/i.test(text)) {
        throw new Error('Enter language codes such as en, fra or pt-BR.')
      }
      return text
    }).filter((item): item is string => Boolean(item))
    if (cleaned.length) result[key] = [...new Map(cleaned.map(item => [item.toLowerCase(), item])).values()]
  }
  if (input.identifiers !== undefined) {
    if (!Array.isArray(input.identifiers) || input.identifiers.length > maxBookAuthors) {
      throw new Error(`Enter up to ${maxBookAuthors} identifiers.`)
    }
    const identifiers = Array.from(input.identifiers, identifier => {
      const entry = record(identifier)
      const type = optionalText(entry.type, 'Identifier type')?.toLowerCase()
      const text = optionalText(entry.value, 'Identifier value')
      if (!type || !/^[a-z][a-z0-9._-]*$/.test(type) || !text) {
        throw new Error('Enter each identifier as type:value, such as isbn:9780140328721.')
      }
      return { type, value: text }
    })
    const unique = new Set(identifiers.map(({ type, value }) => JSON.stringify([type, value])))
    if (unique.size !== identifiers.length) throw new Error('Remove duplicate identifiers.')
    if (identifiers.length) result.identifiers = identifiers
  }
  const comments = optionalText(input.comments, 'Comments', maxBookCommentsLength)
  if (commentsFormat !== undefined && commentsFormat !== 'text' && commentsFormat !== 'html') {
    throw new Error('Invalid comments format.')
  }
  if (comments) {
    result.comments = comments
    result.commentsFormat = commentsFormat ?? 'text'
  }
  return result
}

export function parseBookMetadata(value: unknown): BookMetadata {
  const { title, authors, importedAt, additional } = record(value)
  if (typeof title !== 'string' || !title.trim() || title.length > maxBookMetadataLength) {
    throw new Error(`Enter a title from 1 to ${maxBookMetadataLength} characters.`)
  }
  if (!Array.isArray(authors) || authors.length > maxBookAuthors || Array.from(authors).some(
    author => typeof author !== 'string' || !author.trim() || author.length > maxBookMetadataLength,
  )) {
    throw new Error(`Enter up to ${maxBookAuthors} authors with at most ${maxBookMetadataLength} characters each.`)
  }
  const metadata: BookMetadata = { title: title.trim(), authors: authors.map(author => author.trim()) }
  if (importedAt !== undefined) {
    if (typeof importedAt !== 'string') throw new Error('Enter a valid date added.')
    const timestamp = /^\d{4}-\d{2}-\d{2}$/.test(importedAt) ? importedAt + 'T00:00:00.000Z' : importedAt
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(timestamp) ||
        !Number.isFinite(Date.parse(timestamp)) || new Date(timestamp).toISOString() !== timestamp) {
      throw new Error('Enter a valid date added.')
    }
    metadata.importedAt = timestamp
  }
  if (additional !== undefined) metadata.additional = parseAdditionalBookMetadata(additional)
  return metadata
}

export function parseBookEditRequest(id: unknown, metadata: unknown) {
  if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
  return { id, metadata: parseBookMetadata(metadata) }
}

export const readingStatuses = ['want-to-read', 'reading', 'finished'] as const
export type ReadingStatus = typeof readingStatuses[number]
export type ReadingShelf = 'continue' | ReadingStatus
export const maxLegacyReadingIds = 500

export function isReadingStatus(value: unknown): value is ReadingStatus {
  return typeof value === 'string' && (readingStatuses as readonly string[]).includes(value)
}

export function parseReadingStatusRequest(id: unknown, status: unknown): { id: string; status: ReadingStatus | null } {
  if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
  if (status !== null && !isReadingStatus(status)) throw new Error('Invalid reading status.')
  return { id, status }
}

export function parseReadingShelfRequest(shelf: unknown, offset: unknown, legacyIds: unknown = []):
  { shelf: ReadingShelf; offset: number; legacyIds: string[] } {
  if (shelf !== 'continue' && !isReadingStatus(shelf)) throw new Error('Invalid reading shelf.')
  const { offset: start } = parseBookPageRequest('', offset)
  if (!Array.isArray(legacyIds) || legacyIds.length > maxLegacyReadingIds) {
    throw new Error('Invalid recent reading list.')
  }
  const ids = Array.from(legacyIds, id => {
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid recent reading book ID.')
    return id
  })
  return { shelf, offset: start, legacyIds: [...new Set(ids)] }
}

export interface Book extends Pick<BookMetadata, 'title' | 'authors'> {
  id: string
  importedAt: string
  hasCover: boolean
  formats: BookFormat[]
  coverRevision?: number
  readingStatus?: ReadingStatus
  lastReadAt?: string
}

export interface BookDetails extends Book {
  hardcoverDuplicate?: { otherBook?: { id: string; title: string; authors: string[]; recordId: number } }
  trashedFormats?: BookFormat[]
  additional: AdditionalBookMetadata
  lastModified: string
  recordId: number
  formatSizes: Partial<Record<BookFormat, number>>
}

export interface BookPage {
  books: Book[]
  total: number
  groups?: { name: string | null; count: number }[]
}

export interface SeriesOrderBook extends Pick<Book, 'id' | 'title' | 'authors'> {
  index?: number
}

export interface SeriesOrderEntry {
  id: string
  previousIndex?: number
  index?: number
}

export function parseSeriesOrderName(value: unknown) {
  if (typeof value !== 'string' || value.length > maxBookMetadataLength || !value.trim()) {
    throw new Error('Enter a valid series name.')
  }
  return value.trim()
}

export function parseSeriesOrderEntries(value: unknown): SeriesOrderEntry[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error('Select a series with at least one book.')
  const ids = new Set<string>()
  return Array.from(value, entry => {
    if (entry === null || typeof entry !== 'object') throw new Error('Invalid series order entry.')
    const { id, previousIndex, index } = entry
    if (typeof id !== 'string' || !bookIdPattern.test(id) || ids.has(id)) {
      throw new Error('Invalid or duplicate book ID in the series order.')
    }
    for (const number of [previousIndex, index]) {
      if (number !== undefined && (typeof number !== 'number' || !Number.isFinite(number))) {
        throw new Error('Enter a valid series index.')
      }
    }
    ids.add(id)
    return { id, previousIndex, index }
  })
}

export const themeColorNames = ['bg', 'panel', 'surface', 'border', 'ink', 'muted', 'button', 'button-text', 'selection', 'error'] as const
export type ThemeColors = Partial<Record<typeof themeColorNames[number], string>>

export interface Theme {
  id: string
  name: string
  appearance: 'light' | 'dark'
  accent: string
  colors?: ThemeColors
  hasStylesheet?: true
}

export interface ExtensionCommand {
  id: string
  label: string
  action: 'focus-search' | 'clear-search'
}

export interface Workspace {
  bookCount: number
  themes: Theme[]
  themeId: string
  commands: ExtensionCommand[]
  extensionErrors: string[]
}

export interface ImportDuplicate {
  token: string
  name: string
  title: string
  authors: string[]
  candidates: {
    id: string
    recordId: number
    title: string
    action: 'attach' | 'replace' | 'trashed'
  }[]
}

export type ImportDuplicateAction = 'attach' | 'replace' | 'keep' | 'skip'

export interface ImportResult {
  imported: Book[]
  existing: Book[]
  duplicates?: ImportDuplicate[]
  failures: { name: string; reason: string }[]
}

export const maxTrashBatch = 500

export function parseTrashIds(value: unknown): string[] {
  if (!Array.isArray(value) || !value.length || value.length > maxTrashBatch) {
    throw new Error(`Select 1 to ${maxTrashBatch} books.`)
  }
  const ids = Array.from(value)
  if (ids.some(id => typeof id !== 'string' || !bookIdPattern.test(id))) throw new Error('Invalid book ID.')
  return [...new Set(ids)]
}

export interface TrashMutation {
  changed: number
  bookCount: number
}

export interface BookExportOptions {
  format: BookFormat | 'all' | 'preferred'
  layout: 'folders' | 'flat'
  includeMetadata?: boolean
  includeCover?: boolean
}

export interface BookExportResult {
  books: number
  files: number
  failures: { name: string; reason: string }[]
}

export function parseBookExportRequest(ids: unknown, options: unknown) {
  const selected = parseTrashIds(ids)
  if (!options || typeof options !== 'object') throw new Error('Choose the export formats and layout.')
  const { format, layout, includeMetadata, includeCover } = options as Record<string, unknown>
  if ((!isBookFormat(format) && format !== 'all' && format !== 'preferred') || (layout !== 'folders' && layout !== 'flat')) {
    throw new Error('Choose supported export formats and layout.')
  }
  if ((includeMetadata !== undefined && typeof includeMetadata !== 'boolean') ||
      (includeCover !== undefined && typeof includeCover !== 'boolean')) {
    throw new Error('Choose supported export options.')
  }
  return { ids: selected, options: { format, layout, includeMetadata, includeCover } satisfies BookExportOptions }
}

export interface CoverSearch {
  token: string
  candidates: { source: string; preview: string; width: number; height: number }[]
  unavailable: string[]
  providerErrors?: Record<string, string>
}

export interface DesktopApi {
  pluginCall(id: OfficialPluginId, action: string, args: unknown[]): Promise<unknown>
  communityPlugins(): Promise<CommunityPluginSettings>
  setCommunityPluginsEnabled(enabled: boolean): Promise<void>
  installCommunityPlugin(): Promise<void>
  setCommunityPluginEnabled(id: string, revision: string, enabled: boolean): Promise<void>
  removeCommunityPlugin(id: string): Promise<void>
  isHardcoverReadingAuthorized(): Promise<boolean>
  officialPlugins(): Promise<OfficialPluginStatus[]>
  installOfficialPlugin(id: OfficialPluginId): Promise<void>
  installOfficialPluginFile(): Promise<boolean>
  setOfficialPluginEnabled(id: OfficialPluginId, enabled: boolean): Promise<void>
  removeOfficialPlugin(id: OfficialPluginId): Promise<void>
  discoverBooklane(): Promise<{ name: string; host: string; port: number }[]>
  beginBooklaneWifi(host: string, port: number): Promise<{ handle: string; code: string }>
  pollBooklaneWifi(handle: string): Promise<boolean>
  endBooklaneWifi(): Promise<void>
  previewBooklaneSync(serial: string, code: string, ids: string[] | undefined, positions: BooklaneSyncSavedPosition[]): Promise<BooklaneSyncPreview>
  booklaneSyncActivity(): Promise<BooklaneSyncActivity | null>
  controlBooklaneSync(action: BooklaneSyncControl): Promise<void>
  applyBooklaneSync(token: string, choices: BooklaneSyncProgressChoice[], copies: number[]): Promise<BooklaneSyncResult>
  discardBooklaneSync(token: string): Promise<void>
  openBooklaneProgress(): Promise<BooklanePreview | null>
  recheckBooklaneProgress(positions: BooklanePosition[]): Promise<BooklanePreview>
  exportBooklaneProgress(positions: BooklanePosition[]): Promise<{ saved: number; skipped: number } | null>
  chooseAndroidSyncTool(): Promise<string | null>
  androidSyncDevices(): Promise<AndroidSyncDevice[]>
  previewAndroidSync(serial: string, folder: string, ids?: string[]): Promise<AndroidSyncPreview>
  applyAndroidSync(token: string): Promise<AndroidSyncResult>
  workspace(): Promise<Workspace>
  createLibraryBackup(state: Record<string, string>): Promise<string | null>
  restoreLibraryBackup(): Promise<string | null>
  restoredWorkspace(): Promise<Record<string, string> | null>
  openRestoredLibrary(): Promise<void>
  bookPage(query: string, offset: number, sort?: BookSort, filters?: BookFilters, group?: LibraryGroup): Promise<BookPage>
  bookFilterOptions(field: BookFilterField, query: string): Promise<BookFilterOption[]>
  healthStatus(): Promise<import('./health.js').HealthStatus>
  scanHealth(): Promise<import('./health.js').HealthStatus>
  healthReport(): Promise<import('./health.js').HealthReport>
  dismissHealth(key: string, dismissed: boolean): Promise<void>
  seriesOrder(name: string): Promise<SeriesOrderBook[]>
  saveSeriesOrder(name: string, entries: SeriesOrderEntry[]): Promise<number>
  readingShelf(shelf: ReadingShelf, offset: number, legacyIds?: string[]): Promise<BookPage>
  setReadingStatus(id: string, status: ReadingStatus | null): Promise<BookDetails>
  recordReadingOpen(id: string): Promise<void>
  trashPage(offset: number): Promise<BookPage>
  mergeBooks(keepId: string, duplicateId: string): Promise<TrashMutation>
  moveBooksToTrash(ids: string[]): Promise<TrashMutation>
  restoreBooks(ids: string[]): Promise<TrashMutation>
  bookDetails(id: string): Promise<BookDetails | null>
  editBook(id: string, metadata: BookMetadata): Promise<BookDetails>
  editBooks(ids: string[], change: BulkMetadataChange): Promise<number>
  lookupBookMetadata(request: MetadataLookupRequest): Promise<MetadataMatch[]>
  isMetadataPluginConnected(id: MetadataPluginId): Promise<boolean>
  connectMetadataPluginWithBrowser(id: MetadataPluginId, authorizeReading?: boolean): Promise<void>
  previewReadingSync(service: string, bookId: string): Promise<ReadingSyncPreview>
  applyReadingSync(service: string, token: string, direction: ReadingSyncDirection): Promise<BookDetails | null>
  cancelMetadataPluginSignIn(id: MetadataPluginId): Promise<void>
  disconnectMetadataPlugin(id: MetadataPluginId): Promise<void>
  lookupPluginMetadata(id: MetadataPluginId, request: MetadataLookupRequest): Promise<MetadataMatch[]>
  loadMetadataMatch(id: string): Promise<AdditionalBookMetadata>
  getNetworkProxy(): Promise<NetworkProxy>
  setNetworkProxy(value: NetworkProxy): Promise<NetworkProxy>
  testMetadataConnection(): Promise<void>
  createBook(metadata: BookMetadata): Promise<BookDetails>
  attachBookFile(id: string): Promise<BookDetails | null>
  replaceBookFile(id: string, format: BookFormat): Promise<BookDetails | null>
  moveBookFormatsToTrash(id: string, formats: BookFormat[]): Promise<BookDetails>
  restoreBookFormats(id: string, formats: BookFormat[]): Promise<BookDetails>
  chooseBookCover(id: string): Promise<BookDetails | null>
  findBookCovers(id: string): Promise<CoverSearch>
  applyBookCover(id: string, token: string, index: number): Promise<BookDetails>
  removeBookCover(id: string): Promise<BookDetails>
  importBooks(): Promise<ImportResult>
  importFolder(recursive: boolean): Promise<ImportResult | null>
  resolveImportDuplicate(token: string, action: ImportDuplicateAction, id?: string): Promise<{ book: Book; added: boolean } | null>
  discardImportDuplicates(): Promise<void>
  openBook(id: string, format?: BookFormat): Promise<void>
  readEpubAtPercentage(id: string, percentage: number, sourceKey: string): Promise<EpubReadingTarget>
  readEpubChapter(id: string, index: number): Promise<EpubChapter>
  convertBookToPdf(id: string): Promise<BookDetails>
  exportUpdatedEpub(id: string): Promise<boolean>
  saveBookCopy(id: string, format: BookFormat): Promise<boolean>
  exportBooks(ids: string[], options: BookExportOptions): Promise<BookExportResult | null>
  setTheme(id: string): Promise<void>
}
