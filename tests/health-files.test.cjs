const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { mkdtemp, readFile, rm, symlink, writeFile } = require('node:fs/promises')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { makeEpub, png } = require('./fixtures.cjs')
const { fileFindings } = require('../dist/desktop/library/health-files.js')

const book = { id: 'fixture', formats: ['epub'], hashes: {} }
async function temporaryFile(t) {
  const root = await mkdtemp(join(tmpdir(), 'passalibre-health-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return join(root, 'book.epub')
}

test('checks managed EPUBs without modifying them, including encoded and remote references', async t => {
  const epub = await temporaryFile(t)
  for (const options of [{ version: 2 }, { coverHref: 'https://example.invalid/image.png' }]) {
    await makeEpub(epub, options)
    const original = await readFile(epub)
    const hashes = { epub: createHash('sha256').update(original).digest('hex') }
    const results = await fileFindings({ ...book, hashes }, { epub }, png)
    assert.deepEqual(results.map(item => item.code), ['small-cover'])
    assert.equal(results[0].severity, 'suggestion')
    assert.deepEqual(await readFile(epub), original)
  }
})

test('distinguishes an unresolved reference, changed bytes and an unreadable package', async t => {
  const epub = await temporaryFile(t)
  await makeEpub(epub, { coverHref: 'missing.png' })
  const findings = await fileFindings({ ...book, hashes: { epub: '0'.repeat(64) } }, { epub }, null)
  assert.deepEqual(findings.map(item => item.code), ['changed-epub', 'broken-references', 'missing-cover'])
  assert.ok(findings.every(item => item.bookIds[0] === book.id))
  await writeFile(epub, 'not an archive')
  const invalid = await fileFindings(book, { epub }, Buffer.from('not an image'))
  assert.deepEqual(invalid.map(item => [item.code, item.severity]), [['invalid-epub', 'error'], ['invalid-cover', 'warning']])
})

test('checks each expected format separately and allows metadata-only records', async t => {
  const pdf = await temporaryFile(t)
  const both = { ...book, formats: ['epub', 'pdf'] }
  await writeFile(pdf, '%PDF-1.4')
  const missing = await fileFindings(both, { epub: pdf + '.missing', pdf }, null)
  assert.deepEqual(missing.map(item => item.code), ['unavailable-epub', 'missing-cover'])
  await writeFile(pdf, 'invalid')
  const invalid = await fileFindings(both, { pdf }, null)
  assert.deepEqual(invalid.map(item => item.code), ['unavailable-epub', 'invalid-pdf', 'missing-cover'])
  const placeholder = await fileFindings({ ...book, formats: [] }, {}, null)
  assert.deepEqual(placeholder.map(item => item.code), ['missing-cover'])
})

test('never follows a linked managed file', { skip: process.platform === 'win32' }, async t => {
  const epub = await temporaryFile(t)
  await makeEpub(epub)
  await symlink(epub, epub + '.link')
  const results = await fileFindings(book, { epub: epub + '.link' }, null)
  assert.equal(results[0].code, 'unavailable-epub')
})
