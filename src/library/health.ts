import type { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import type { BookFormat } from '../shared/contracts.js'
import { severities, type HealthBook, type HealthFinding, type HealthReport, type HealthStatus } from '../shared/health.js'
import { catalogFindings } from './health-checks.js'
import { fileFindings } from './health-files.js'

const cacheKey = 'health.v1'
const dirtyPrefix = 'health.dirty.'
const dismissPrefix = 'health.dismiss.'
type Snapshot = Pick<HealthStatus, 'fullScan' | 'updated'> & { files: HealthFinding[] }

function validFileFinding(item: HealthFinding) {
  return item && (item.category === 'files' || item.category === 'covers') &&
    typeof item.severity === 'string' && Object.hasOwn(severities, item.severity) && typeof item.code === 'string' &&
    typeof item.message === 'string' && Array.isArray(item.bookIds) && item.bookIds.length === 1 &&
    typeof item.bookIds[0] === 'string'
}

export class LibraryHealth {
  private cache: Snapshot = { files: [] }
  private timer?: NodeJS.Timeout
  private status: HealthStatus = { revision: 0 }
  private report?: HealthReport
  private enabled: string[] = []
  private fullRequested = false

  constructor(private db: DatabaseSync, private inventory: () => HealthBook[],
    private original: (id: string, format: BookFormat) => Promise<string>,
    private cover: (id: string) => Buffer | null) {
    const saved = db.prepare('SELECT value FROM settings WHERE key = ?').get(cacheKey)
    if (saved) {
      try {
        const data = JSON.parse(String(saved.value)) as Snapshot
        if (Array.isArray(data.files) && data.files.every(validFileFinding) &&
          typeof data.updated === 'string' && (!data.fullScan || typeof data.fullScan === 'string')) this.cache = data
      } catch { /* Disposable cache. A full scan rebuilds it. */ }
    }

    // Each marker commits with its book. A new nonce protects edits made while a scan awaits I/O.
    db.function('schedule_health', () => { this.schedule(); return null })
    for (const [table, id, fields] of [
      ['books', 'id', 'cover_revision, trashed_at'],
      ['book_formats', 'book_id', 'sha256, file_revision, trashed_at'],
    ]) {
      for (const event of ['INSERT', 'DELETE', 'UPDATE OF ' + fields]) {
        db.exec(`CREATE TEMP TRIGGER health_${table}_${event.split(' ')[0]} AFTER ${event} ON main.${table}
          BEGIN
            INSERT INTO settings(key, value) VALUES ('health.dirty.' || ${event === 'DELETE' ? 'OLD' : 'NEW'}.${id}, hex(randomblob(16)))
              ON CONFLICT(key) DO UPDATE SET value = excluded.value;
            SELECT schedule_health();
          END`)
      }
    }
    // Rebuild cross-book indexes after a metadata edit, without rereading any book files.
    db.exec(`CREATE TEMP TRIGGER health_metadata AFTER UPDATE OF title, authors_json, metadata_json ON main.books
      BEGIN
        INSERT INTO settings(key, value) VALUES ('health.dirty.metadata', hex(randomblob(16)))
          ON CONFLICT(key) DO UPDATE SET value = excluded.value;
        SELECT schedule_health();
      END`)
    this.schedule()
  }

  private schedule() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.start(false), 450)
    this.timer.unref()
  }

  current(): HealthStatus {
    return { ...this.status, fullScan: this.cache.fullScan, updated: this.cache.updated }
  }

  start(full = true) {
    if (full && this.status.progress && !this.status.progress.full) this.fullRequested = true
    if (!this.status.progress) {
      void this.scan(full).catch(() => {
        this.status = { revision: this.status.revision + 1, error: 'Scan interrupted. Previous results retained. Run a full scan to retry.' }
      })
    }
    return this.current()
  }

  private async scan(full: boolean) {
    const dirty = this.db.prepare("SELECT key, value FROM settings WHERE key GLOB 'health.dirty.*'").all()
    if (!full && !dirty.length) return
    const changed = new Set(dirty.map(row => String(row.key).slice(dirtyPrefix.length)))
    const books = this.inventory()
    const targets = full ? books : books.filter(book => changed.has(book.id))
    const progress: NonNullable<HealthStatus['progress']> = { full, total: targets.length, completed: 0 }
    this.status = { revision: this.status.revision, progress }
    const files = full ? [] : this.cache.files.filter(item => !changed.has(item.bookIds[0]))
    for (const book of targets) {
      progress.title = book.title
      const paths: Partial<Record<BookFormat, string>> = {}
      for (const format of book.formats) {
        try { paths[format] = await this.original(book.id, format) } catch { /* Report unavailable formats. */ }
      }
      const issues = await fileFindings(book, paths, book.hasCover ? this.cover(book.id) : null)
      files.push(...issues.filter(item => item.code !== 'missing-cover'))
      if (++progress.completed % 16 === 0) await new Promise<void>(resolve => setImmediate(resolve))
    }
    const updated = new Date().toISOString()
    const snapshot = { updated, fullScan: full ? updated : this.cache.fullScan, files }
    // Re-read the inventory if edits committed while file inspection yielded.
    const pending = this.db.prepare("SELECT key, value FROM settings WHERE key GLOB 'health.dirty.*'").all()
    const original = new Map(dirty.map(row => [row.key, row.value]))
    const revised = pending.filter(row => original.get(row.key) !== row.value)
    const report = this.buildReport(revised.length ? this.inventory() : books, files)
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db.prepare('INSERT OR REPLACE INTO settings VALUES (?, ?)').run(cacheKey, JSON.stringify(snapshot))
      const clear = this.db.prepare('DELETE FROM settings WHERE key = ? AND value = ?')
      for (const { key, value } of dirty) clear.run(key, value)
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
    this.cache = snapshot
    this.report = report
    this.status = { revision: this.status.revision + 1 }
    if (this.fullRequested) {
      this.fullRequested = false
      this.start()
    } else this.schedule()
  }

  private buildReport(books: HealthBook[], files: HealthFinding[]): HealthReport {
    const active = new Map(books.map(book => [book.id, book]))
    const local: HealthFinding[] = []
    for (const book of books) {
      if (!book.hasCover) local.push({ category: 'covers', severity: 'suggestion', code: 'missing-cover',
        message: 'No cover saved for this book.', bookIds: [book.id] })
    }
    if (this.enabled.length) {
      const pluginRows = this.db.prepare("SELECT plugin_id, book_id, value FROM book_plugin_fields WHERE field = 'library-health'").all()
      for (const row of pluginRows) {
        const id = String(row.book_id)
        const plugin = String(row.plugin_id)
        if (!active.has(id) || !this.enabled.includes(plugin)) continue
        try {
          const data = JSON.parse(String(row.value))
          if (typeof data?.code !== 'string' || !/^[a-z0-9-]{1,64}$/.test(data.code) ||
              typeof data.message !== 'string' || !data.message.trim() || data.message.length > 500 ||
              typeof data.severity !== 'string' || !Object.hasOwn(severities, data.severity)) continue
          local.push({ category: 'integrations', severity: data.severity, code: plugin + '.' + data.code,
            message: plugin + ' · ' + data.message, bookIds: [id] })
        } catch { /* Ignore malformed contributions independently. */ }
      }
    }
    // A recorded fingerprint is no longer evidence for a format known to be missing or changed.
    const unreliable = new Set(files.filter(item => /^(changed|unavailable)-(epub|pdf)$/.test(item.code))
      .map(item => item.bookIds[0] + ':' + item.code.split('-')[1]))
    const candidates = unreliable.size ? books.map(book => ({
      ...book, hashes: Object.fromEntries(Object.entries(book.hashes).filter(([format]) => !unreliable.has(book.id + ':' + format))),
    })) : books
    const dismissed = new Set(this.db.prepare("SELECT key FROM settings WHERE key GLOB 'health.dismiss.*'").all().map(row => row.key))
    const findings = [...local, ...files.filter(item => active.has(item.bookIds[0])), ...catalogFindings(candidates)].map(item => {
      const book = active.get(item.bookIds[0])
      const evidence = item.category === 'files' ? book?.hashes : item.category === 'covers' ? book?.coverRevision : undefined
      const key = createHash('sha256').update(JSON.stringify([item.code, item.message, [...item.bookIds].sort(), evidence])).digest('hex')
      return { ...item, key, dismissed: dismissed.has(dismissPrefix + key) }
    })
    return { books, findings }
  }

  invalidatePlugins() {
    this.report = undefined
    this.status.revision++
  }

  results(enabled = this.enabled) {
    if (JSON.stringify(enabled) !== JSON.stringify(this.enabled)) {
      this.enabled = enabled
      this.report = undefined
    }
    return this.report ??= this.buildReport(this.inventory(), this.cache.files)
  }

  dismiss(key: string, dismissed: boolean) {
    const item = this.results().findings.find(item => item.key === key)
    if (!item || typeof dismissed !== 'boolean') throw new Error('Invalid health finding.')
    if (dismissed) this.db.prepare('INSERT OR REPLACE INTO settings VALUES (?, ?)').run(dismissPrefix + key, '1')
    else this.db.prepare('DELETE FROM settings WHERE key = ?').run(dismissPrefix + key)
    item.dismissed = dismissed
    this.status.revision++
  }
}
