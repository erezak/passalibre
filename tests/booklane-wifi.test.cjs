const { test } = require('node:test')
const { deepEqual, equal, rejects } = require('node:assert/strict')
const { createHash, randomBytes, X509Certificate } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { createSocket } = require('node:dgram')
const { mkdtemp, readFile, rm } = require('node:fs/promises')
const { createServer } = require('node:https')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { beginWifiPair, pollWifiPair, cancelWifiPair, createBooklanePeer } = require('../dist/desktop/desktop/plugins/booklane-transport.js')
const { discoverBooklane } = require('../dist/desktop/desktop/plugins/booklane-discovery.js')
const mdns = require('multicast-dns')

const hash = (role, nonce) => createHash('sha256').update('booklane-pair-v1-' + role).update(nonce).digest('hex')

test('discovers a Booklane service and its IPv4 address', { timeout: 5000 }, async t => {
  // Exercise real DNS packets without relying on multicast routing in hosted CI.
  const socket = createSocket('udp4')
  await new Promise((resolve, reject) => {
    socket.once('error', reject)
    socket.bind(0, '127.0.0.1', resolve)
  })
  const port = socket.address().port
  const responder = mdns({ socket, multicast: false, bind: false })
  t.after(() => responder.destroy())
  responder.on('warning', () => {})
  responder.on('error', () => {})
  responder.on('query', (query, remote) => {
    if (!query.questions.some(question => question.name.toLowerCase().replace(/\.$/u, '') === '_booklane-sync._tcp.local')) return
    responder.respond({
      answers: [{ name: '_booklane-sync._tcp.local', type: 'PTR', data: 'Test Phone._booklane-sync._tcp.local', ttl: 30 }],
      additionals: [
        { name: 'Test Phone._booklane-sync._tcp.local', type: 'SRV', data: { port: 43210, target: 'test-phone.local' }, ttl: 30 },
        { name: 'test-phone.local', type: 'A', data: '192.168.10.5', ttl: 30 },
      ],
    }, remote)
  })
  const found = await discoverBooklane(1500, () => mdns({ ip: '127.0.0.1', port, multicast: false, bind: false }))
  equal(found.some(phone => phone.host === '192.168.10.5' && phone.port === 43210), true)
})

test('Wi-Fi pairing requires approval and pins the certificate before sending a bearer token', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'booklane-wifi-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const keyFile = join(dir, 'key.pem')
  const certFile = join(dir, 'cert.pem')
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
      '-subj', '/CN=Booklane Test', '-keyout', keyFile, '-out', certFile], { stdio: 'ignore' })
  } catch {
    t.skip('OpenSSL is needed to generate a temporary TLS test certificate')
    return
  }
  const key = await readFile(keyFile)
  const cert = await readFile(certFile)
  const pin = createHash('sha256').update(new X509Certificate(cert).raw).digest('hex')
  const token = '12'.repeat(16)
  let state
  let approved = false
  let invalidCommitment = false
  let cancelled = false
  let authenticatedRequests = 0
  const server = createServer({ key, cert }, async (request, response) => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    if (request.url === '/v1/library') {
      authenticatedRequests++
      equal(request.headers.authorization, 'Bearer ' + token)
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end('{"version":1,"books":[]}')
      return
    }
    const body = JSON.parse(Buffer.concat(chunks).toString())
    let result = {}
    if (request.url === '/v1/pair/start') {
      state = { id: randomBytes(16).toString('hex'), phone: randomBytes(16) }
      result = { id: state.id, commitment: hash('phone', state.phone) }
    } else if (request.url === '/v1/pair/commit') {
      equal(body.id, state.id)
      state.desktopCommitment = body.commitment
      result = { nonce: (invalidCommitment ? randomBytes(16) : state.phone).toString('hex') }
    } else if (request.url === '/v1/pair/reveal') {
      equal(body.id, state.id)
      const desktop = Buffer.from(body.nonce, 'hex')
      equal(hash('desktop', desktop), state.desktopCommitment)
      const digest = createHash('sha256').update('booklane-pair-v1-sas')
        .update(Buffer.from(pin, 'hex')).update(state.phone).update(desktop).digest()
      state.code = String(digest.readUInt32BE(0) % 1_000_000).padStart(6, '0')
      result = { status: 'pending' }
    } else if (request.url === '/v1/pair/result') {
      equal(body.id, state.id)
      result = approved ? { token } : { status: 'pending' }
    } else if (request.url === '/v1/pair/cancel') {
      equal(body.id, state.id)
      cancelled = true
      result = { status: 'cancelled' }
    } else {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(result))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const port = server.address().port
  const pairing = await beginWifiPair('127.0.0.1', port)
  equal(pairing.code, state.code)
  equal(await pollWifiPair(pairing), undefined)
  approved = true
  const connection = await pollWifiPair(pairing)
  equal(connection.token, token)
  const peer = createBooklanePeer(port, token, undefined, connection)
  deepEqual(await peer.snapshot(), { version: 1, books: [] })
  equal(authenticatedRequests, 1)
  const badPin = { ...connection, pin: '00'.repeat(32) }
  await rejects(createBooklanePeer(port, token, undefined, badPin).snapshot(), /certificate changed/i)
  equal(authenticatedRequests, 1, 'no HTTP request is sent on a bad certificate')
  await cancelWifiPair(pairing)
  equal(cancelled, true)
  invalidCommitment = true
  await rejects(beginWifiPair('127.0.0.1', port), /verification failed/i)
})
