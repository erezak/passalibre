const assert = require('node:assert/strict')
const { test } = require('node:test')
const { createHardcoverPlugin } = require('../dist/desktop/desktop/plugins/hardcover.js')

const token = 'test-api-token'
const endpoint = 'https://api.hardcover.app/v1/graphql'
const graphql = data => Response.json({ data })
const book = { id: 51, title: 'A Book', release_year: 1988, description: 'Description.\r\nSecond line.' }
const isbn13 = '9780140328721'
const isbn10 = '0140328726'

test('Hardcover uses exact ISBN equivalents and maps only matching edition records', async () => {
  const plugin = createHardcoverPlugin(async (url, request) => {
    assert.equal(url, endpoint)
    assert.equal(request.method, 'POST')
    assert.equal(request.redirect, 'error')
    assert.equal(request.credentials, 'omit')
    assert.equal(request.headers.Authorization, `Bearer ${token}`)
    assert.ok(request.signal instanceof AbortSignal)
    const { query, variables } = JSON.parse(request.body)
    assert.match(query, /^query LookupHardcoverIsbn/)
    assert.doesNotMatch(query, /image/)
    assert.deepEqual(variables, { isbns: [isbn10, isbn13] })
    const edition = {
      id: 122, title: 'A Book, revised', isbn_13: isbn13, isbn_10: isbn10, release_date: '2001-04-12',
      pages: 273, publisher: { name: 'Example Press' }, language: { code2: 'en', code3: 'eng' },
      book: {
        ...book,
        contributions: [
          { contribution: null, author: { name: 'A. Writer' } },
          { contribution: 'Author', author: { name: 'B. Writer' } },
          { contribution: 'Editor', author: { name: 'An Editor' } },
        ],
        featured_book_series: { position: 1.5, series: { name: 'Example Series' } },
      },
    }
    return graphql({ editions: [{ ...edition, id: 99, isbn_13: '9780345391803', isbn_10: null }, edition, edition] })
  })
  const result = await plugin.lookup({ kind: 'isbn', isbn: '0-14-032872-6' }, token)
  assert.deepEqual(result, [{
    title: 'A Book, revised', authors: ['A. Writer', 'B. Writer'], firstPublished: 1988,
    additional: {
      identifiers: [{ type: 'hardcover', value: '51' }, { type: 'isbn', value: isbn10 }, { type: 'isbn', value: isbn13 }],
      series: 'Example Series', seriesIndex: 1.5, publisher: 'Example Press', publicationDate: '2001-04-12',
      pages: 273, languages: ['en'], comments: 'Description.\nSecond line.', commentsFormat: 'text',
    },
  }])
})

test('Hardcover sends title and author as a variable and preserves search result order after hydration', async () => {
  const calls = []
  const plugin = createHardcoverPlugin(async (url, request) => {
    assert.equal(url, endpoint)
    const call = JSON.parse(request.body)
    calls.push(call)
    if (calls.length === 1) return graphql({ search: { ids: [51, 72, 51, null], error: null } })
    return graphql({ books: [{ id: 72, title: 'Other Book', description: '<p><b>A formatted description.</b></p>', release_date: '2024-02-31', pages: -5 }, { id: 83, title: 'Unrequested' }, book] })
  })
  const result = await plugin.lookup({ kind: 'title', title: ' A { Book } ', author: ' A. Writer ' }, token)
  assert.deepEqual(calls.map(call => call.variables), [{ query: 'A { Book } A. Writer' }, { ids: [51, 72] }])
  assert.match(calls[0].query, /query_type: "book"/)
  assert.doesNotMatch(calls[0].query, /A\. Writer/)
  assert.deepEqual(result.map(match => match.title), ['A Book', 'Other Book'])
  assert.deepEqual(result[1].additional, {
    identifiers: [{ type: 'hardcover', value: '72' }],
    comments: '<p><b>A formatted description.</b></p>',
    commentsFormat: 'html',
  })
})

test('Hardcover handles empty results and validates ISBN before any request', async () => {
  let requests = 0
  const plugin = createHardcoverPlugin(async () => {
    requests++
    return graphql({ search: { ids: [] } })
  })
  assert.deepEqual(await plugin.lookup({ kind: 'title', title: 'missing' }, token), [])
  await assert.rejects(plugin.lookup({ kind: 'isbn', isbn: '123' }, token), /valid ISBN/)
  assert.equal(requests, 1)
})

test('Hardcover returns only public error messages for unsuccessful lookups', async () => {
  const sensitive = `private detail ${token}`
  const cases = [
    [async () => { throw new Error(sensitive) }, /Could not reach Hardcover/],
    [async () => new Response(sensitive, { status: 401 }), /Sign in again/],
    [async () => new Response(sensitive, { status: 429 }), /temporarily busy/],
    [async () => Response.json({ errors: [{ message: sensitive, extensions: { code: 'invalid-jwt' } }] }), /Sign in again/],
    [async () => Response.json({ errors: [{ message: sensitive }] }), /invalid response/],
    [async () => graphql({}), /invalid response/],
    [async () => new Response(sensitive), /invalid response/],
    [async () => new Response(`{"data":"${'x'.repeat(1024 * 1024)}"}`, { headers: { 'Content-Type': 'application/json' } }), /invalid response/],
  ]
  for (const [fetcher, expected] of cases) {
    await assert.rejects(createHardcoverPlugin(fetcher).lookup({ kind: 'title', title: 'A Book' }, token), error => {
      assert.match(error.message, expected)
      assert.ok(!error.message.includes(token))
      return true
    })
  }
})

const localReadingBook = {
  id: 'local-only', title: 'Local title', authors: ['Local author'],
  identifiers: [{ type: 'isbn', value: isbn10 }, { type: 'hardcover', value: '9999' }],
  status: 'reading',
}

function readingService({ statusId, userId = 113, editions = [{ isbn_13: isbn13, book }] } = {}) {
  const calls = []
  const service = createHardcoverPlugin(async (url, request) => {
    assert.equal(url, endpoint)
    assert.equal(request.headers.Authorization, `Bearer ${token}`)
    const { query, variables } = JSON.parse(request.body)
    const operation = /^(query|mutation) (\w+)/.exec(query)[2]
    calls.push({ operation, variables })
    switch (operation) {
      case 'MatchHardcoverReadingBook':
        assert.deepEqual(variables, { isbns: [isbn10, isbn13] })
        return graphql({ me: [{ id: userId }], editions })
      case 'HardcoverReadingStatus':
        assert.deepEqual(variables, { accountId: userId, bookId: book.id })
        return graphql({ user_books: statusId === undefined ? [] :
          [{ id: 72, book_id: book.id, user_id: userId, status_id: statusId }] })
      case 'AddHardcoverReadingStatus':
      case 'UpdateHardcoverReadingStatus': {
        const key = operation === 'AddHardcoverReadingStatus' ? 'insert_user_book' : 'update_user_book'
        return graphql({ [key]: { id: 72, error: null,
          user_book: { id: 72, book_id: book.id, user_id: userId, status_id: variables.object.status_id },
        } })
      }
      default: assert.fail('Unexpected GraphQL operation')
    }
  }).readingService(async () => token)
  return { service, calls, setStatus(next) { statusId = next }, setUser(next) { userId = next } }
}

test('Hardcover reading sync previews by ISBN and account, rechecks, and updates only the requested status', async () => {
  const { service, calls } = readingService({ statusId: 1 })
  const preview = await service.preview(localReadingBook)
  assert.equal(preview.remoteTitle, book.title)
  assert.equal(preview.remoteStatus, 'want-to-read')
  assert.equal(calls.length, 2)
  assert.equal(await preview.apply('push'), 'reading')
  assert.deepEqual(calls.slice(2), [
    { operation: 'MatchHardcoverReadingBook', variables: { isbns: [isbn10, isbn13] } },
    { operation: 'HardcoverReadingStatus', variables: { accountId: 113, bookId: book.id } },
    { operation: 'UpdateHardcoverReadingStatus', variables: { id: 72, object: { status_id: 2 } } },
  ])
  await assert.rejects(preview.apply('push'), /review.*again/i)

  const absent = readingService()
  const absentPreview = await absent.service.preview({ ...localReadingBook, status: 'finished' })
  assert.equal(absentPreview.remoteStatus, null)
  await assert.rejects(absentPreview.apply('pull'), /no reading status/i)
  assert.equal(await absentPreview.apply('push'), 'finished')
  assert.deepEqual(absent.calls.at(-1), { operation: 'AddHardcoverReadingStatus',
    variables: { object: { book_id: book.id, status_id: 3 } },
  })

  const pull = readingService({ statusId: 3 })
  assert.equal(await (await pull.service.preview(localReadingBook)).apply('pull'), 'finished')
  assert.equal(pull.calls.length, 4)
  assert.ok(pull.calls.every(({ operation }) => !/^(?:Add|Update)/.test(operation)))

  const equal = readingService({ statusId: 2 })
  assert.equal(await (await equal.service.preview(localReadingBook)).apply('push'), 'reading')
  assert.equal(equal.calls.length, 4)
})

test('Hardcover reading sync refuses ambiguous ISBNs, changed account or shelf, and unsupported statuses', async () => {
  const ambiguous = readingService({ editions: [{ isbn_13: isbn13, book }, { isbn_10: isbn10, book: { ...book, id: 62 } }] })
  await assert.rejects(ambiguous.service.preview(localReadingBook), /more than one Hardcover book/i)
  assert.equal(ambiguous.calls.length, 1)
  const missing = readingService({ editions: [] })
  await assert.rejects(missing.service.preview(localReadingBook), /no Hardcover book/i)
  await assert.rejects(missing.service.preview({ ...localReadingBook, identifiers: [{ type: 'url', value: isbn10 }] }), /valid ISBN/i)
  assert.equal(missing.calls.length, 1)

  const staleStatus = readingService({ statusId: 1 })
  const stalePreview = await staleStatus.service.preview(localReadingBook)
  staleStatus.setStatus(3)
  await assert.rejects(stalePreview.apply('push'), /changed/i)
  assert.equal(staleStatus.calls.length, 4)

  const staleAccount = readingService({ statusId: 1 })
  const staleUserPreview = await staleAccount.service.preview(localReadingBook)
  staleAccount.setUser(114)
  await assert.rejects(staleUserPreview.apply('pull'), /changed/i)
  assert.equal(staleAccount.calls.length, 4)

  const unsupported = readingService({ statusId: 5 })
  const unsupportedPreview = await unsupported.service.preview(localReadingBook)
  assert.equal(unsupportedPreview.remoteStatus, 'unsupported')
  for (const action of ['push', 'pull']) await assert.rejects(unsupportedPreview.apply(action), /cannot be synced/i)
  assert.equal(unsupported.calls.length, 2)
})
