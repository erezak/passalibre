import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { open, unlink } from 'node:fs/promises'
import { Agent, request, type IncomingMessage, type OutgoingHttpHeaders } from 'node:http'
import { isIP } from 'node:net'
import { networkInterfaces } from 'node:os'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { connect as tlsConnect, type TLSSocket } from 'node:tls'
import { TextDecoder } from 'node:util'
import {
  isBooklaneSyncDigest, isBooklaneSyncSection, maxBooklaneSyncEpubBytes, maxBooklaneSyncSnapshotBytes,
  type BooklaneSyncProgress,
} from '../../shared/booklane-sync.js'
import { adb, usbDevice } from '../android-tools.js'

const androidPort = 39483
const utf8 = new TextDecoder('utf-8', { fatal: true })

export type BooklaneProgressWrite = {
  expectedSha256: string
  expectedProgress: BooklaneSyncProgress | null
  progress: BooklaneSyncProgress
  sourceSha256: string
}

export interface BooklanePeer {
  snapshot(): Promise<unknown>
  download(id: string, sha256: string, byteLength: number, path: string): Promise<void>
  upload(sha256: string, byteLength: number, path: string): Promise<void>
  writeProgress(id: string, progress: BooklaneProgressWrite): Promise<void>
}

export interface WifiConnection { host: string; port: number; pin: string; token: string }
export interface WifiPairing { host: string; port: number; pin: string; id: string; code: string }

function validateWifiAddress(host: string, port: number) {
  if (typeof host !== 'string' || isIP(host) !== 4 || Number(host.split('.')[0]) >= 224 ||
      host.startsWith('0.') || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Enter the IPv4 address and port shown by Booklane.')
  }
}

function localAddressFor(host: string) {
  let interfaces: ReturnType<typeof networkInterfaces>
  try { interfaces = networkInterfaces() } catch { return undefined }
  const number = (address: string) => address.split('.').reduce((value, part) => (value * 256 + Number(part)) >>> 0, 0)
  const target = number(host)
  return Object.values(interfaces).flatMap(items => items ?? [])
    .filter(item => item.family === 'IPv4' && !item.internal &&
      (number(item.address) & number(item.netmask)) === (target & number(item.netmask)))
    .sort((a, b) => number(b.netmask) - number(a.netmask))[0]?.address
}

async function wifiSocket(host: string, port: number, pin?: string, signal?: AbortSignal): Promise<{ socket: TLSSocket; pin: string }> {
  validateWifiAddress(host, port)
  const deadline = scopedSignal(15_000, signal)
  return new Promise((resolve, reject) => {
    const options = { host, port, localAddress: localAddressFor(host), rejectUnauthorized: false }
    const socket = tlsConnect(options)
    const abort = () => socket.destroy(new Error('Connection timed out'))
    if (deadline.aborted) abort()
    else deadline.addEventListener('abort', abort, { once: true })
    socket.once('error', () => {
      deadline.removeEventListener('abort', abort)
      reject(new Error('Could not securely connect to Booklane on Wi-Fi.'))
    })
    socket.once('secureConnect', () => {
      deadline.removeEventListener('abort', abort)
      const raw = socket.getPeerCertificate().raw
      const actual = raw && createHash('sha256').update(raw).digest('hex')
      if (!actual || (pin && actual !== pin)) {
        socket.destroy()
        reject(new Error('Booklane’s certificate changed. Start pairing again.'))
        return
      }
      resolve({ socket, pin: actual })
    })
  })
}

function socketAgent(socket: TLSSocket) {
  const agent = new Agent({ keepAlive: false })
  agent.createConnection = () => socket
  return agent
}

async function pairRequest(host: string, port: number, path: string, body: object, pin?: string) {
  const connected = await wifiSocket(host, port, pin)
  const bytes = Buffer.from(JSON.stringify(body))
  const agent = socketAgent(connected.socket)
  try {
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      const outgoing = request({ host, port, method: 'POST', path, agent, signal: AbortSignal.timeout(15_000),
        headers: { 'Content-Type': 'application/json', 'Content-Length': bytes.length } }, resolve)
      outgoing.once('error', () => reject(new Error('Could not complete Booklane pairing.')))
      outgoing.end(bytes)
    })
    if (response.statusCode !== 200) {
      response.destroy()
      throw new Error('Booklane could not pair. Stop and start a new session.')
    }
    const raw = await readLimited(response, 4096)
    let data: unknown
    try { data = JSON.parse(utf8.decode(raw)) } catch { throw new Error('Invalid Booklane pairing response.') }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid Booklane pairing response.')
    return { data: data as Record<string, unknown>, pin: connected.pin }
  } finally {
    agent.destroy()
    connected.socket.destroy()
  }
}

function commitment(role: 'phone' | 'desktop', nonce: Buffer) {
  return createHash('sha256').update('booklane-pair-v1-' + role, 'ascii').update(nonce).digest('hex')
}

export async function beginWifiPair(host: string, port: number): Promise<WifiPairing> {
  validateWifiAddress(host, port)
  const start = await pairRequest(host, port, '/v1/pair/start', {})
  const id = start.data.id
  const phoneCommitment = start.data.commitment
  if (typeof id !== 'string' || !/^[0-9a-f]{32}$/u.test(id) ||
      typeof phoneCommitment !== 'string' || !/^[0-9a-f]{64}$/u.test(phoneCommitment)) {
    throw new Error('Invalid Booklane pairing response.')
  }
  const desktopNonce = randomBytes(16)
  const committed = await pairRequest(host, port, '/v1/pair/commit',
    { id, commitment: commitment('desktop', desktopNonce) }, start.pin)
  const phoneNonce = committed.data.nonce
  if (typeof phoneNonce !== 'string' || !/^[0-9a-f]{32}$/u.test(phoneNonce)) {
    throw new Error('Invalid Booklane pairing response.')
  }
  const phoneBytes = Buffer.from(phoneNonce, 'hex')
  if (!timingSafeEqual(Buffer.from(phoneCommitment, 'hex'), Buffer.from(commitment('phone', phoneBytes), 'hex'))) {
    throw new Error('Booklane pairing verification failed.')
  }
  await pairRequest(host, port, '/v1/pair/reveal', { id, nonce: desktopNonce.toString('hex') }, start.pin)
  const digest = createHash('sha256').update('booklane-pair-v1-sas', 'ascii')
    .update(Buffer.from(start.pin, 'hex')).update(phoneBytes).update(desktopNonce).digest()
  const code = String(digest.readUInt32BE(0) % 1_000_000).padStart(6, '0')
  return { host, port, pin: start.pin, id, code }
}

export async function pollWifiPair(pairing: WifiPairing): Promise<WifiConnection | undefined> {
  const result = await pairRequest(pairing.host, pairing.port, '/v1/pair/result', { id: pairing.id }, pairing.pin)
  if (result.data.status === 'pending') return undefined
  const token = result.data.token
  if (typeof token !== 'string' || !/^[0-9a-f]{32}$/u.test(token)) throw new Error('Invalid Booklane pairing response.')
  return { host: pairing.host, port: pairing.port, pin: pairing.pin, token }
}

export async function cancelWifiPair(pairing: WifiPairing) {
  await pairRequest(pairing.host, pairing.port, '/v1/pair/cancel', { id: pairing.id }, pairing.pin)
}

function validateFile(sha256: string, byteLength: number) {
  if (!isBooklaneSyncDigest(sha256) || !Number.isSafeInteger(byteLength) ||
    byteLength <= 0 || byteLength > maxBooklaneSyncEpubBytes) {
    throw new Error('The Booklane EPUB size or fingerprint is invalid.')
  }
}

function bookPath(id: string) {
  if (typeof id !== 'string' || !id.length || id.length > 128 || /[^a-zA-Z0-9_-]/u.test(id)) {
    throw new Error('The Android book identifier is invalid.')
  }
  return '/v1/books/' + id
}

function validateCode(code: string) {
  if (typeof code !== 'string' || code.length !== 32 || /[^0-9a-f]/u.test(code)) {
    throw new Error('Enter the 32-character pairing code displayed by Booklane Reader.')
  }
}

function validProgress(progress: BooklaneSyncProgress) {
  return isBooklaneSyncSection(progress.section) && isBooklaneSyncDigest(progress.sectionSha256)
}

function verifyEpub(sha256: string, byteLength: number, changed: string) {
  const hash = createHash('sha256')
  let received = 0
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      received += chunk.length
      if (received > byteLength) {
        callback(new Error(changed))
        return
      }
      hash.update(chunk)
      callback(null, chunk)
    },
    flush(callback) {
      callback(received === byteLength && hash.digest('hex') === sha256 ? null : new Error(changed))
    },
  })
}

function requireStatus(response: IncomingMessage, accepted: readonly number[], operation: string) {
  if (response.statusCode !== undefined && accepted.includes(response.statusCode)) return
  response.destroy()
  switch (response.statusCode) {
    case 401:
    case 403: throw new Error('Start Booklane Sync in the Android reader and check the pairing code.')
    case 404:
    case 409:
    case 412: throw new Error('The Android book or its reading progress changed. Preview again.')
    case 413: throw new Error('Booklane Reader rejected an oversized sync request.')
    case 423: throw new Error('Unlock the Android device and open Booklane Reader.')
    default: throw new Error(`Booklane Reader could not ${operation} (HTTP ${response.statusCode ?? 'unknown'}).`)
  }
}

async function readLimited(response: IncomingMessage, limit: number) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of response) {
    size += chunk.length
    if (size > limit) throw new Error('Booklane Reader returned an oversized response.')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}

function scopedSignal(timeout: number, signal?: AbortSignal) {
  const deadline = AbortSignal.timeout(timeout)
  return signal ? AbortSignal.any([signal, deadline]) : deadline
}

export function createBooklanePeer(port: number, pairingCode: string, sessionSignal?: AbortSignal, wifi?: WifiConnection): BooklanePeer {
  validateCode(pairingCode)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('The Booklane USB port is invalid.')

  async function exchange<T>(
    method: 'GET' | 'PUT',
    path: string,
    headers: OutgoingHttpHeaders,
    timeout: number,
    consume: (response: IncomingMessage, signal: AbortSignal) => Promise<T>,
    send?: (outgoing: ReturnType<typeof request>, signal: AbortSignal) => Promise<void>,
  ) {
    const signal = scopedSignal(timeout, sessionSignal)
    const offline = () => new Error(signal.aborted
      ? 'The Booklane request was cancelled or timed out.'
      : 'Could not reach Booklane Reader. Keep Booklane Sync open and check the connection.')
    if (signal.aborted) throw offline()
    const secure = wifi ? await wifiSocket(wifi.host, wifi.port, wifi.pin, signal) : undefined
    const agent = secure ? socketAgent(secure.socket) : false

    let rejectResponse!: (error: Error) => void
    let acceptResponse!: (response: IncomingMessage) => void
    const response = new Promise<IncomingMessage>((resolve, reject) => {
      acceptResponse = resolve
      rejectResponse = reject
    })
    const outgoing = request({
      host: wifi?.host ?? '127.0.0.1', port, method, path, agent, signal,
      headers: { ...headers, Authorization: 'Bearer ' + pairingCode },
    }, acceptResponse)
    outgoing.on('error', () => rejectResponse(offline()))

    // Consume responses as soon as they arrive, including refusals during an upload.
    const receive = response.then(incoming => consume(incoming, signal))
    try {
      if (!send) {
        outgoing.end()
        return await receive
      }
      const [result] = await Promise.all([receive, send(outgoing, signal)])
      return result
    } finally {
      outgoing.destroy()
      if (agent) agent.destroy()
    }
  }

  const putStatuses = [200, 201, 204]
  return {
    async snapshot() {
      return exchange('GET', '/v1/library', { Accept: 'application/json' }, 30_000, async response => {
        requireStatus(response, [200], 'read the library snapshot')
        const bytes = await readLimited(response, maxBooklaneSyncSnapshotBytes)
        try {
          return JSON.parse(utf8.decode(bytes)) as unknown
        } catch {
          throw new Error('Booklane Reader returned an invalid library snapshot.')
        }
      })
    },
    async download(id, sha256, byteLength, path) {
      const endpoint = bookPath(id) + '/epub'
      validateFile(sha256, byteLength)
      const staged = await open(path, 'wx', 0o600)
      let complete = false
      try {
        await exchange('GET', endpoint, { 'If-Match': '"' + sha256 + '"', Accept: 'application/epub+zip' },
          120_000, async (response, signal) => {
            requireStatus(response, [200], 'send the EPUB to Passalibre')
            if (response.headers['content-length'] !== String(byteLength)) {
              response.destroy()
              throw new Error('The Android EPUB changed size. Preview again.')
            }
            await pipeline(response, verifyEpub(sha256, byteLength, 'The Android EPUB changed. Preview again.'),
              staged.createWriteStream(), { signal })
          })
        complete = true
      } finally {
        await staged.close()
        if (!complete) await unlink(path).catch(() => {})
      }
    },
    async upload(sha256, byteLength, path) {
      validateFile(sha256, byteLength)
      const source = await open(path, 'r')
      try {
        const info = await source.stat()
        if (!info.isFile() || info.size !== byteLength) {
          throw new Error('The desktop EPUB changed size. Preview again.')
        }
        await exchange('PUT', bookPath(sha256) + '/epub', {
          'Content-Type': 'application/epub+zip', 'Content-Length': byteLength,
        }, 120_000, async response => {
          requireStatus(response, putStatuses, 'accept the EPUB from Passalibre')
          await readLimited(response, 4096)
        }, async (outgoing, signal) => {
          await pipeline(source.createReadStream({ end: byteLength - 1 }),
            verifyEpub(sha256, byteLength, 'The desktop EPUB changed. Preview again.'), outgoing, { signal })
        })
      } finally {
        await source.close()
      }
    },
    async writeProgress(id, progress) {
      if (!isBooklaneSyncDigest(progress.expectedSha256) || !isBooklaneSyncDigest(progress.sourceSha256) ||
        !validProgress(progress.progress) || (progress.expectedProgress !== null && !validProgress(progress.expectedProgress))) {
        throw new Error('The Booklane reading section is invalid.')
      }
      const bytes = Buffer.from(JSON.stringify(progress))
      await exchange('PUT', bookPath(id) + '/progress', {
        'Content-Type': 'application/json', 'Content-Length': bytes.length,
      }, 30_000, async response => {
        requireStatus(response, putStatuses, 'save the reading position')
        await readLimited(response, 4096)
      }, async outgoing => {
        outgoing.end(bytes)
      })
    },
  }
}

export async function withBooklanePeer<T>(
  tool: string,
  serial: string,
  pairingCode: string,
  action: (peer: BooklanePeer, transportId: string) => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  validateCode(pairingCode)
  const cancelled = () => new Error('The Booklane USB session was cancelled.')
  if (signal?.aborted) throw cancelled()
  const device = await usbDevice(tool)
  if (!device || device.serial !== serial) throw new Error('The selected USB device is unavailable. Refresh devices.')
  if (signal?.aborted) throw cancelled()
  const args = ['-t', device.transport, 'forward']
  const output = await adb(tool, [...args, '--no-rebind', 'tcp:0', 'tcp:' + androidPort],
    'Could not open the Booklane USB connection.')
  const portText = output.toString('utf8').trim()
  const port = Number(portText)
  if (!/^[1-9]\d{0,4}$/u.test(portText) || port > 65535) {
    throw new Error('Android Platform-Tools did not return a valid USB port.')
  }
  const session = new AbortController()
  const sessionSignal = signal ? AbortSignal.any([session.signal, signal]) : session.signal
  try {
    if (sessionSignal.aborted) throw cancelled()
    return await action(createBooklanePeer(port, pairingCode, sessionSignal), device.transport)
  } finally {
    session.abort()
    await adb(tool, [...args, '--remove', 'tcp:' + portText], 'Could not close the Booklane USB connection.', 5_000)
      .catch(() => {})
  }
}
