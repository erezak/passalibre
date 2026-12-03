const assert = require('node:assert/strict')
const { createCipheriv, createDecipheriv, randomBytes } = require('node:crypto')
const { mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { test } = require('node:test')
const { createHardcoverCredentialStore } = require('../dist/desktop/desktop/plugins/hardcover-credentials.js')

const credentials = JSON.stringify({ refresh: 'test-refresh-credential' })
const storageError = { message: 'Could not access stored Hardcover credentials.' }

async function setup(t) {
  const profile = await mkdtemp(join(tmpdir(), 'passalibre-hardcover-'))
  t.after(() => rm(profile, { recursive: true, force: true }))
  const key = randomBytes(32)
  const encryption = {
    async encrypt(value) {
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, iv)
      const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
      return Buffer.concat([iv, cipher.getAuthTag(), encrypted])
    },
    async decrypt(bytes) {
      const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
      decipher.setAuthTag(bytes.subarray(12, 28))
      return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8')
    },
  }
  const store = createHardcoverCredentialStore(profile, encryption)
  return { profile, file: join(profile, 'hardcover-credentials.bin'), encryption, store }
}

test('Hardcover credentials round-trip across store instances and are encrypted on disk', async t => {
  const { profile, file, encryption, store } = await setup(t)
  assert.equal(await store.read(), undefined)
  await store.write(credentials)
  assert.equal(await createHardcoverCredentialStore(profile, encryption).read(), credentials)
  assert.equal((await readFile(file)).includes('test-refresh-credential'), false)
  if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o777, 0o600)
  assert.deepEqual(await readdir(profile), ['hardcover-credentials.bin'])
})

test('Hardcover credentials reject corrupt and oversized records', async t => {
  const { file, store } = await setup(t)
  await store.write(credentials)
  const corrupt = await readFile(file)
  corrupt[corrupt.length - 1] ^= 1
  await writeFile(file, corrupt)
  await assert.rejects(store.read(), storageError)
  await writeFile(file, Buffer.alloc(128 * 1024 + 1))
  await assert.rejects(store.read(), storageError)
  await assert.rejects(store.write('x'.repeat(128 * 1024)), storageError)
})

test('Hardcover credential encryption failure preserves the previous record and clear works without encryption', async t => {
  const { profile, encryption, store } = await setup(t)
  await store.write(credentials)
  encryption.encrypt = async () => { throw new Error(credentials) }
  await assert.rejects(store.write('replacement'), storageError)
  assert.equal(await store.read(), credentials)
  encryption.decrypt = encryption.encrypt
  await assert.rejects(store.read(), storageError)
  assert.deepEqual(await readdir(profile), ['hardcover-credentials.bin'])
  await store.clear()
  await store.clear()
  assert.equal(await store.read(), undefined)
})

test('Hardcover credentials remove the staged file when replacement fails', async t => {
  const { file, profile, store } = await setup(t)
  await mkdir(file)
  await assert.rejects(store.write(credentials), storageError)
  assert.deepEqual(await readdir(profile), ['hardcover-credentials.bin'])
  assert.equal((await stat(file)).isDirectory(), true)
})

test('Hardcover credentials reject a linked record and clear leaves its target intact', { skip: process.platform === 'win32' }, async t => {
  const { file, profile, encryption, store } = await setup(t)
  const other = join(profile, 'other.bin')
  const encrypted = await encryption.encrypt(credentials)
  await writeFile(other, encrypted)
  await symlink(other, file)
  await assert.rejects(store.read(), storageError)
  await store.clear()
  assert.equal(await store.read(), undefined)
  assert.deepEqual(await readFile(other), encrypted)
})
