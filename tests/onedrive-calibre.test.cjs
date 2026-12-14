const assert = require('node:assert/strict')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { test } = require('node:test')
const { readCalibreCatalog } = require('../dist/desktop/desktop/onedrive-calibre.js')

function fixture(t, bookPath = 'Ada Grove/The Test Book (1)') {
  const directory = mkdtempSync(join(tmpdir(), 'passalibre-calibre-'))
  t.after(() => rmSync(directory, { force: true, recursive: true }))
  const file = join(directory, 'metadata.db')
  const database = new DatabaseSync(file)
  try {
    database.exec(`
      CREATE TABLE books(id, path, title, sort, author_sort, series_index, pubdate);
      CREATE TABLE authors(id, name);
      CREATE TABLE books_authors_link(id, book, author);
      CREATE TABLE tags(id, name);
      CREATE TABLE books_tags_link(id, book, tag);
      CREATE TABLE series(id, name);
      CREATE TABLE books_series_link(id, book, series);
      CREATE TABLE publishers(id, name);
      CREATE TABLE books_publishers_link(id, book, publisher);
      CREATE TABLE ratings(id, rating);
      CREATE TABLE books_ratings_link(id, book, rating);
      CREATE TABLE languages(id, lang_code);
      CREATE TABLE books_languages_link(id, book, lang_code);
      CREATE TABLE comments(id, book, text);
      CREATE TABLE identifiers(id, book, type, val);
      CREATE TABLE data(id, book, name, format);
      INSERT INTO authors VALUES (1, 'Ada Grove'), (2, 'Peter Green');
      INSERT INTO books_authors_link VALUES (2, 1, 2), (1, 1, 1);
      INSERT INTO tags VALUES (1, 'Fiction');
      INSERT INTO books_tags_link VALUES (1, 1, 1);
      INSERT INTO series VALUES (1, 'Test Series');
      INSERT INTO books_series_link VALUES (1, 1, 1);
      INSERT INTO publishers VALUES (1, 'Test Press');
      INSERT INTO books_publishers_link VALUES (1, 1, 1);
      INSERT INTO ratings VALUES (1, 9);
      INSERT INTO books_ratings_link VALUES (1, 1, 1);
      INSERT INTO languages VALUES (1, 'eng');
      INSERT INTO books_languages_link VALUES (1, 1, 1);
      INSERT INTO comments VALUES (1, 1, '<p>Test description</p>');
      INSERT INTO identifiers VALUES (1, 1, 'ISBN', '9780140328721');
      INSERT INTO data VALUES (1, 1, 'The Test Book - Ada Grove', 'EPUB'), (2, 1, 'The Test Book - Ada Grove', 'PDF');
    `)
    database.prepare(`INSERT INTO books VALUES (1, ?, 'The Test Book', 'Test Book, The',
      'Grove, Ada', 2.5, '2026-01-03 00:00:00+00:00')`).run(bookPath)
  } finally {
    database.close()
  }
  return file
}

test('reads Calibre book paths, ordered authors, formats and catalog metadata', t => {
  const catalog = readCalibreCatalog(fixture(t))
  const book = catalog.get('Ada Grove/The Test Book (1)')
  assert.deepEqual(book.authors, ['Ada Grove', 'Peter Green'])
  assert.deepEqual(book.formats.map(item => item.format), ['epub', 'pdf'])
  assert.deepEqual(book.metadata.additional, {
    titleSort: 'Test Book, The', authorSort: 'Grove, Ada', publisher: 'Test Press',
    series: 'Test Series', seriesIndex: 2.5, publicationDate: '2026-01-03', tags: ['Fiction'],
    languages: ['eng'], rating: 4.5, comments: '<p>Test description</p>', commentsFormat: 'html',
    identifiers: [{ type: 'isbn', value: '9780140328721' }],
  })
})

test('rejects relative paths that could leave the selected folder', t => {
  assert.throws(() => readCalibreCatalog(fixture(t, '../../Other Folder')), /invalid.*book path/i)
})
