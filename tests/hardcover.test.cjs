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
    [async () => new Response(sensitive, { status: 429 }), /rate limit reached/],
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

test('background sync reconciles, imports, preserves clears and removals, and resumes from catalog fields', async () => {
  const { createHardcoverBackground } = require('../dist/desktop/desktop/plugins/hardcover-background.js')
  const { setTimeout: delay } = require('node:timers/promises')
  const statuses = { 'want-to-read': 1, reading: 2, finished: 3 }
  const entry = (id, status) => ({ bookId: id, title: 'Remote ' + id, authors: [], isbns: [],
    userBookId: 100 + id, statusId: statuses[status] ?? 9, status })
  const shelf = new Map([[1, entry(1, 'reading')], [2, entry(2, 'unsupported')], [7, entry(7, 'finished')]])
  const local = new Map()
  const sent = []
  const lookups = []
  const add = (id, title, status, identifiers = []) => {
    const row = { book: { id, title, authors: [], readingStatus: status, additional: { identifiers } }, fields: {}, trashed: false }
    local.set(id, row)
    return row
  }
  const matched = add('linked', 'Known', 'finished', [{ type: 'hardcover', value: '1' }])
  const newBook = add('new', 'New')
  const missing = add('missing', 'Missing')
  const ambiguous = add('ambiguous', 'Ambiguous')
  const trashed = add('trashed', 'Trashed', undefined, [{ type: 'hardcover', value: '7' }])
  trashed.trashed = true
  const candidate = id => entry(id, 'finished')
  const host = {
    authorized: async () => true,
    remote: async () => ({
      list: async () => ({ accountId: 1, books: [...shelf.values()] }),
      candidates: async ({ title }) => {
        assert.deepEqual(sync.status().currentBook, { title, action: 'checking' })
        lookups.push(title)
        return title === 'New' ? [candidate(3)] : title === 'Ambiguous' ? [candidate(5), candidate(6)] : []
      },
      put: async (_account, id, status) => {
        sent.push([id, status])
        shelf.set(id, entry(id, status))
        return statuses[status]
      },
    }),
    inventory: async () => structuredClone([...local.values()]),
    fields: async (id, patch) => Object.assign(local.get(id).fields, patch),
    create: async metadata => {
      assert.deepEqual(sync.status().currentBook, { title: metadata.title, action: 'importing' })
      return add(metadata.title, metadata.title, undefined, metadata.additional.identifiers).book
    },
    apply: async (book, status) => { local.get(book.id).book.readingStatus = status ?? undefined },
    current: async book => !local.get(book.id).trashed,
  }

  async function cycle(action) {
    const previous = sync.status().lastSuccess
    action()
    for (let count = 0; count < 100; count++) {
      await delay(5)
      const status = sync.status()
      if (status.phase === 'error') assert.fail(status.failures.join('\n'))
      if (status.lastSuccess && status.lastSuccess !== previous) return
    }
    assert.fail('Sync did not finish')
  }

  let sync = createHardcoverBackground(host)
  try {
    await cycle(sync.start)
    assert.equal(sync.status().currentBook, undefined)
    assert.equal(matched.book.readingStatus, 'reading')
    assert.equal(missing.fields['match-status'], 'Not found')
    assert.equal(ambiguous.fields['match-status'], 'Needs review')
    assert.equal(local.get('Remote 2').book.readingStatus, undefined)
    assert.equal(local.has('Remote 7'), false)
    assert.deepEqual(sent, [[3, 'want-to-read']])

    // Resume from the persisted checkpoints and retain a local clear.
    await sync.stop()
    sync = createHardcoverBackground(host)
    matched.book.readingStatus = undefined
    shelf.delete(3)
    await cycle(sync.start)
    assert.equal(newBook.fields['match-status'], 'Removed from Hardcover')
    assert.equal(matched.book.readingStatus, undefined)
    assert.equal(shelf.get(1).status, 'reading')
    assert.equal(lookups.filter(title => title === 'Missing').length, 1)
    assert.deepEqual(sent, [[3, 'want-to-read']])

    matched.book.readingStatus = 'want-to-read'
    shelf.set(1, entry(1, 'finished'))
    await cycle(() => sync.choose('ambiguous', '6'))
    assert.equal(matched.book.readingStatus, 'finished')
    assert.deepEqual(sent, [[3, 'want-to-read'], [6, 'want-to-read']])
  } finally {
    await sync.stop()
  }
})

test('Hardcover library provider retains unsupported statuses and verifies a write against the active account', async () => {
  const calls = []
  const entry = { id: 7, user_id: 4, book_id: 51, status_id: 9 }
  const provider = createHardcoverPlugin(async (_url, request) => {
    const { query, variables } = JSON.parse(request.body)
    calls.push(query)
    if (query.startsWith('query HardcoverLibraryAccount')) return graphql({ me: [{ id: 4 }] })
    if (query.startsWith('query HardcoverLibraryPage')) {
      assert.deepEqual(variables, { accountId: 4, after: 0 })
      return graphql({ user_books: [{ ...entry, book: { id: 51, title: 'A Book', contributions: [], editions: [] } }] })
    }
    if (query.includes('user_books(')) {
      assert.deepEqual(variables, { accountId: 4, bookId: 77 })
      return graphql({ user_books: [] })
    }
    assert.match(query, /^mutation AddHardcoverReadingStatus/)
    assert.deepEqual(variables, { object: { book_id: 77, status_id: 1 } })
    return graphql({ insert_user_book: { id: 8, user_book: { id: 8, user_id: 4, book_id: 77, status_id: 1 } } })
  }).libraryService(async () => token)
  const library = await provider.list()
  assert.equal(library.accountId, 4)
  assert.equal(library.books[0].status, 'unsupported')
  assert.equal(await provider.put(4, 77, 'want-to-read', { userBookId: null, statusId: null }), 1)
  await assert.rejects(provider.put(9, 77, 'reading'), /account changed/)
  assert.equal(calls.filter(query => query.startsWith('mutation')).length, 1)
})

test('Hardcover honors Retry-After and resumes the shelf scan at the interrupted page', async t => {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const offsets = []
  const progress = []
  let requests = 0
  const provider = createHardcoverPlugin(async (_url, request) => {
    requests++
    const { query, variables } = JSON.parse(request.body)
    if (query.startsWith('query HardcoverLibraryAccount')) return graphql({ me: [{ id: 4 }] })
    offsets.push(variables.after)
    if (!variables.after) return graphql({
      user_books: Array.from({ length: 40 }, (_, i) => ({
        id: i + 1, user_id: 4, book_id: i + 1, status_id: 1,
        book: { id: i + 1, title: 'Book ' + i, contributions: [], editions: [] },
      })),
    })
    if (offsets.length === 2) return new Response(null, { status: 429, headers: { 'Retry-After': '180' } })
    return graphql({ user_books: [] })
  }).libraryService(async () => token)
  await assert.rejects(provider.list(update => progress.push(update)), { name: 'HardcoverRateLimit', retryAt: now + 180_000 })
  const before = requests
  now += 179_000
  await assert.rejects(provider.list(), { name: 'HardcoverRateLimit' })
  assert.equal(requests, before)
  now += 1000
  const snapshot = await provider.list(update => progress.push(update))
  assert.deepEqual(progress, [
    { booksLoaded: 0, pagesLoaded: 0, activePage: 1 },
    { booksLoaded: 40, pagesLoaded: 1, activePage: 2 },
    { booksLoaded: 40, pagesLoaded: 1, activePage: 2 },
  ])
  assert.deepEqual(offsets, [0, 40, 40])
  assert.equal(snapshot.books.length, 40)
})

test('Hardcover shelf keeps membership for an untitled book and reads ISBNs from selected editions', async () => {
  const provider = createHardcoverPlugin(async (_url, request) => {
    const { query } = JSON.parse(request.body)
    if (query.startsWith('query HardcoverLibraryAccount')) return graphql({ me: [{ id: 4 }] })
    assert.doesNotMatch(query, /\beditions\s*\(/)
    assert.match(query, /default_ebook_edition/)
    return graphql({ user_books: [
      { id: 7, user_id: 4, book_id: 51, status_id: 2, book: { id: 51, title: null } },
      { id: 8, user_id: 4, book_id: 52, status_id: 3, book: { id: 52, title: 'Next book',
        default_ebook_edition: { isbn_13: isbn13 } } },
    ] })
  }).libraryService(async () => token)
  const { books } = await provider.list()
  assert.equal(books[0].missingTitle, true)
  assert.equal(books[0].status, 'reading')
  assert.ok(books[1].isbns.includes(isbn13))
})

test('Hardcover shelf diagnostics identify the failed GraphQL stage without showing server data', async () => {
  const provider = createHardcoverPlugin(async (_url, request) => {
    const { query } = JSON.parse(request.body)
    if (query.startsWith('query HardcoverLibraryAccount')) return graphql({ me: [{ id: 4 }] })
    return Response.json({ errors: [{ message: 'private fixture', extensions: { code: 'validation-failed' } }] })
  }).libraryService(async () => token)
  await assert.rejects(provider.list(), { message: 'Hardcover rejected the library page (query validation failed).' })
})

test('Hardcover skips a repeat automatic run after restart but allows a manual sync', async () => {
  const { createHardcoverBackground } = require('../dist/desktop/desktop/plugins/hardcover-background.js')
  const { setTimeout: delay } = require('node:timers/promises')
  const recent = Date.now() - 60_000
  let scans = 0
  const attempts = []
  const sync = createHardcoverBackground({
    authorized: async () => true,
    remote: async () => ({ list: async () => { scans++; return { accountId: 4, books: [] } } }),
    inventory: async () => [],
  }, {
    load: async () => ({ attempt: recent, retryAt: 0 }),
    save: async (attempt, retryAt) => { attempts.push([attempt, retryAt]) },
  })
  try {
    sync.start()
    await delay(25)
    assert.equal(scans, 0)
    assert.equal(sync.status().nextAutomaticAt, recent + 24 * 60 * 60_000)
    sync.retry()
    for (let count = 0; count < 100 && !scans; count++) await delay(5)
    assert.equal(scans, 1)
    assert.equal(attempts.length, 1)
    assert.equal(attempts[0][1], 0)
  } finally {
    await sync.stop()
  }
})

test('an untitled Hardcover warning identifies the exact account and shelf entry', async () => {
  const { createHardcoverBackground } = require('../dist/desktop/desktop/plugins/hardcover-background.js')
  const { setTimeout: delay } = require('node:timers/promises')
  const sync = createHardcoverBackground({
    authorized: async () => true,
    remote: async () => ({
      list: async () => ({ accountId: 4, books: [{ bookId: 51, userBookId: 7, title: '', missingTitle: true, isbns: [] }] }),
    }),
    inventory: async () => [],
  })
  try {
    sync.start()
    for (let count = 0; count < 100 && sync.status().phase !== 'error'; count++) await delay(5)
    assert.match(sync.status().failures[0], /Hardcover book 51.*Shelf entry ID 7.*Account ID 4/)
  } finally {
    await sync.stop()
  }
})
