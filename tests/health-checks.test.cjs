const { test } = require('node:test')
const { deepEqual, equal, match, ok } = require('node:assert/strict')
const { catalogFindings } = require('../dist/desktop/library/health-checks.js')

function book(id, additional = {}, fields = {}) {
  return { id, title: 'Title ' + id, authors: ['Ada Grove'], additional, hashes: {}, ...fields }
}

test('optional metadata is a suggestion, invalid data and placeholders warrant review', () => {
  const findings = catalogFindings([book('a', {}, { title: 'Untitled PDF', authors: ['Unknown Author'] }),
    book('b', { languages: ['English'], identifiers: [{ type: 'isbn', value: '9780140328722' }] })])
  deepEqual(findings.filter(item => item.severity === 'suggestion').map(item => item.code),
    ['missing-language', 'missing-isbn'])
  deepEqual(findings.filter(item => item.severity === 'warning').map(item => item.code),
    ['missing-title', 'missing-authors', 'invalid-metadata', 'invalid-isbn'])
})

test('match canonical ISBNs once across records, never match invalid values or a lone title', () => {
  const isbn = { type: 'isbn-10', value: '0-14-032872-6' }
  const identifier = { type: 'identifier', value: '9780140328721' }
  const invalid = { type: 'isbn', value: '9780140328722' }
  const matches = catalogFindings([
    book('a', { identifiers: [isbn, identifier] }), book('b', { identifiers: [identifier] }),
    book('c', { identifiers: [invalid] }, { title: 'Title a', authors: ['Ben'] }),
    book('d', { identifiers: [invalid] }, { title: 'Title a', authors: [] }),
    book('e', {}, { title: 'Title a', authors: [] }),
  ]).filter(item => item.category === 'duplicates')
  equal(matches.length, 1)
  equal(matches[0].code, 'duplicate-isbn')
  deepEqual(matches[0].bookIds, ['a', 'b'])
})

test('review author variants and possible editions, preferring file evidence on the same group', () => {
  const books = [book('b', {}, { title: 'Title A', authors: ['Grove, Ada', 'B. Lee'] }),
    book('a', {}, { authors: ['B Lee', 'Ada Grove'] })]
  const findings = catalogFindings(books)
  equal(findings.filter(item => item.code === 'author-variants').length, 2)
  ok(findings.some(item => item.code === 'possible-editions' && item.severity === 'suggestion'))
  const copies = books.map(entry => ({ ...entry, hashes: { pdf: '1'.repeat(64) } }))
  const matches = catalogFindings(copies).filter(item => item.category === 'duplicates')
  equal(matches.length, 1)
  equal(matches[0].code, 'identical-files')
  deepEqual(matches[0].bookIds, ['a', 'b'])
})

test('series checks bound huge gaps, retain fractional conflicts, and ignore prequels and interludes for gaps', () => {
  const books = [-2, 0, 1, 1.5, 1.5, 2, 4, 10 ** 12].map((seriesIndex, index) =>
    book(String(index), { series: index === 5 ? 'Star-Fall' : 'Star Fall', seriesIndex }))
  const findings = catalogFindings(books).filter(item => item.category === 'series')
  deepEqual(findings.map(item => item.code), ['series-variants', 'series-conflict', 'series-gap', 'series-gap'])
  deepEqual(findings[1].bookIds, ['3', '4'])
  deepEqual(findings[2].bookIds, ['5', '6'])
  match(findings[2].message, /volume 2 to 4/)
  equal(findings[2].severity, 'suggestion')
})

test('a large group of matches produces a single review without mutating catalog records', () => {
  const books = Array.from({ length: 5000 }, (_, index) =>
    Object.freeze(book(String(index), { languages: ['en'] }, { title: 'A common title' })))
  const matches = catalogFindings(books).filter(item => item.category === 'duplicates')
  equal(matches.length, 1)
  equal(matches[0].bookIds.length, 5000)
})
