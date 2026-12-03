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

test('Hardcover verifies credentials without requesting profile metadata and emits only public failures', async () => {
  const plugin = createHardcoverPlugin(async (_url, request) => {
    const { query, variables } = JSON.parse(request.body)
    assert.equal(query, 'query TestHardcoverConnection { books(limit: 1) { id } }')
    assert.deepEqual(variables, {})
    assert.equal(request.headers.Authorization, `Bearer ${token}`)
    return graphql({ books: [{ id: 321 }] })
  })
  await plugin.testConnection(token)
  const sensitive = `private detail ${token}`
  const cases = [
    [async () => { throw new Error(sensitive) }, /Could not reach Hardcover/],
    [async () => new Response(sensitive, { status: 401 }), /Check your API token/],
    [async () => new Response(sensitive, { status: 429 }), /temporarily busy/],
    [async () => Response.json({ errors: [{ message: sensitive, extensions: { code: 'invalid-jwt' } }] }), /Check your API token/],
    [async () => Response.json({ errors: [{ message: sensitive }] }), /invalid response/],
    [async () => graphql({ books: [] }), /invalid response/],
    [async () => new Response(sensitive), /invalid response/],
    [async () => new Response(`{"data":"${'x'.repeat(1024 * 1024)}"}`, { headers: { 'Content-Type': 'application/json' } }), /invalid response/],
  ]
  for (const [fetcher, expected] of cases) {
    await assert.rejects(createHardcoverPlugin(fetcher).testConnection(token), error => {
      assert.match(error.message, expected)
      assert.ok(!error.message.includes(token))
      return true
    })
  }
})
