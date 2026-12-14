import { DatabaseSync } from 'node:sqlite'
import { maxBookAuthors, maxBookCommentsLength, maxBookMetadataLength, parseBookMetadata,
  type BookMetadata } from '../shared/contracts.js'

export interface CalibreBook {
  path: string
  title: string
  authors: string[]
  metadata: BookMetadata
  formats: { name: string; format: string }[]
}

const catalogTables = [
  'books', 'authors', 'books_authors_link', 'tags', 'books_tags_link',
  'series', 'books_series_link', 'publishers', 'books_publishers_link',
  'ratings', 'books_ratings_link', 'languages', 'books_languages_link',
  'identifiers', 'comments', 'data',
]
const maxBooks = 100_000

function text(value: unknown, limit = maxBookMetadataLength) {
  return typeof value === 'string' ? value.trim().slice(0, limit) || undefined : undefined
}

function safeSegment(value: string) {
  return value && value !== '.' && value !== '..' && !/[\\/:\x00-\x1f]/.test(value)
}

export function readCalibreCatalog(file: string): Map<string, CalibreBook> {
  const database = new DatabaseSync(file, { readOnly: true, allowExtension: false })
  try {
    database.exec('PRAGMA trusted_schema = OFF; PRAGMA query_only = ON; PRAGMA temp_store = MEMORY;')
    const tables = new Set(database.prepare('PRAGMA main.table_list').all()
      .filter(table => table.type === 'table').map(table => table.name))
    if (!catalogTables.every(table => tables.has(table))) throw new Error('Unsupported Calibre catalog schema.')

    const books = database.prepare(`SELECT id, substr(path, 1, 2049) AS path,
      substr(title, 1, 500) AS title, substr(sort, 1, 500) AS sort, substr(author_sort, 1, 500) AS author_sort,
      series_index, substr(pubdate, 1, 10) AS pubdate
      FROM books ORDER BY id LIMIT ${maxBooks + 1}`)
    const labels = (table: string, foreignKey: string, label = 'name') => database.prepare(`
      SELECT substr(value.${label}, 1, 500) AS label FROM books_${table}_link AS link
      JOIN ${table} AS value ON value.id = link.${foreignKey} WHERE link.book = ? ORDER BY link.id LIMIT ${maxBookAuthors}
    `)
    const authorsFor = labels('authors', 'author')
    const tagsFor = labels('tags', 'tag')
    const seriesFor = labels('series', 'series')
    const publishersFor = labels('publishers', 'publisher')
    const languagesFor = labels('languages', 'lang_code', 'lang_code')
    const ratingsFor = database.prepare(`SELECT ratings.rating FROM books_ratings_link AS link
      JOIN ratings ON ratings.id = link.rating WHERE link.book = ? ORDER BY link.id LIMIT 1`)
    const commentsFor = database.prepare(`SELECT substr(text, 1, ${maxBookCommentsLength}) AS text
      FROM comments WHERE book = ? ORDER BY id LIMIT 1`)
    const identifiersFor = database.prepare(`SELECT substr(type, 1, 500) AS type, substr(val, 1, 500) AS value
      FROM identifiers WHERE book = ? ORDER BY id LIMIT ${maxBookAuthors}`)
    const formatsFor = database.prepare(`SELECT substr(name, 1, 256) AS name, substr(format, 1, 20) AS format
      FROM data WHERE book = ? ORDER BY id LIMIT 100`)
    const result = new Map<string, CalibreBook>()
    let count = 0
    for (const row of books.iterate()) {
      if (++count > maxBooks) throw new Error('Calibre catalog exceeds the supported book count.')
      const { id, path } = row
      if (typeof id !== 'number' || !Number.isSafeInteger(id) || typeof path !== 'string' ||
          path.length > 2048 || !path.split('/').every(safeSegment) || result.has(path)) {
        throw new Error('Calibre catalog contains an invalid or duplicate book path.')
      }
      const title = text(row.title) ?? 'Untitled'
      const labelValues = (statement: typeof authorsFor) => statement.all(id)
        .map(entry => text(entry.label)).filter((label): label is string => Boolean(label))
      const authors = labelValues(authorsFor)
      const series = labelValues(seriesFor)[0]
      const rating = ratingsFor.get(id)?.rating
      const comments = text(commentsFor.get(id)?.text, maxBookCommentsLength)
      const identifiers = identifiersFor.all(id).flatMap(entry => {
        const type = text(entry.type)?.toLowerCase()
        const value = text(entry.value)
        return type && /^[a-z][a-z0-9._-]*$/.test(type) && value ? [{ type, value }] : []
      })
      const date = text(row.pubdate)
      const parsedDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + 'T00:00:00Z') : undefined
      const publicationDate = parsedDate && Number.isFinite(parsedDate.valueOf()) &&
        parsedDate.toISOString().slice(0, 10) === date && date !== '0101-01-01' ? date : undefined
      const metadata = parseBookMetadata({ title, authors, additional: {
        titleSort: text(row.sort),
        authorSort: text(row.author_sort),
        publisher: labelValues(publishersFor)[0],
        series,
        seriesIndex: series && typeof row.series_index === 'number' && Number.isFinite(row.series_index)
          ? row.series_index : undefined,
        publicationDate,
        tags: labelValues(tagsFor),
        languages: labelValues(languagesFor).filter(label => /^[a-z]{2,3}(?:-[a-z0-9]{1,8})*$/i.test(label)),
        rating: typeof rating === 'number' && rating >= 0 && rating <= 10 ? rating / 2 : undefined,
        comments,
        commentsFormat: comments ? 'html' : undefined,
        identifiers: [...new Map(identifiers.map(entry => [JSON.stringify(entry), entry])).values()],
      } })
      const formats = formatsFor.all(id).flatMap(entry => {
        const { name } = entry
        const format = text(entry.format)?.toLowerCase()
        return typeof name === 'string' && name.length <= 255 && safeSegment(name) && format && /^[a-z0-9]+$/.test(format)
          ? [{ name, format }] : []
      })
      result.set(path, { path, title, authors, metadata, formats })
    }
    return result
  } finally {
    database.close()
  }
}
