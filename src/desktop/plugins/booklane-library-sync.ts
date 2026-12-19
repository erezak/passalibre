import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { indexBooklaneIdentities } from '../../library/booklane-editions.js'
import type { BooklanePosition } from '../../shared/booklane-progress.js'
import { isBooklaneSyncDigest, isBooklaneSyncSection, maxBooklaneSyncBooks, parseBooklaneSyncSnapshot,
  type BooklaneSyncActivity, type BooklaneSyncControl, type BooklaneSyncFile, type BooklaneSyncLocalBook, type BooklaneSyncPreview, type BooklaneSyncProgress,
  type BooklaneSyncProgressChoice, type BooklaneSyncRemoteBook, type BooklaneSyncResult,
  type BooklaneSyncSavedPosition } from '../../shared/booklane-sync.js'
import { bookIdPattern, maxTrashBatch } from '../../shared/contracts.js'
import type { LibraryClient } from '../library-client.js'
import { beginWifiPair, cancelWifiPair, createBooklanePeer, pollWifiPair, withBooklanePeer,
  type WifiConnection, type WifiPairing } from './booklane-transport.js'
import { discoverBooklane } from './booklane-discovery.js'

const previewLifetime = 10 * 60_000
type Pair = { local?: BooklaneSyncLocalBook; remote?: BooklaneSyncRemoteBook; copy?: 'desktop' | 'booklane' }

export function planBooklaneSync(local: BooklaneSyncLocalBook[], remote: BooklaneSyncRemoteBook[],
  ids: string[] | undefined, trashFingerprints: string[]) {
  const scope = ids ? new Set(ids) : undefined
  const selected = scope ? local.filter(book => scope.has(book.id)) : local
  const findOnPhone = indexBooklaneIdentities(remote, selected)
  const findOnDesktop = indexBooklaneIdentities(local, remote)
  const phoneToPhone = indexBooklaneIdentities(remote, remote)
  const localToLocal = indexBooklaneIdentities(local, selected)
  const activeHashes = new Set(local.map(book => book.sha256))
  const retained = new Set(trashFingerprints)
  const pairs: Pair[] = []
  const conflicts = new Set<string>()

  for (const left of selected) {
    const right = findOnPhone(left)
    if (right === null || (right && findOnDesktop(right.edition)?.edition.id !== left.id)) {
      conflicts.add(left.book.title + ' · ambiguous match')
      continue
    }
    if (!right) {
      if (!left.sha256) continue
      if (localToLocal(left)?.edition.id !== left.id) conflicts.add(left.book.title + ' · ambiguous desktop edition')
      else pairs.push({ local: left, copy: 'booklane' })
      continue
    }
    if (!left.sha256) {
      if (activeHashes.has(right.edition.sha256)) conflicts.add(left.book.title + ' · EPUB already in Passalibre')
      else if (left.epubInTrash || retained.has('.epub:' + right.edition.sha256)) {
        conflicts.add(left.book.title + ' · EPUB retained in desktop Trash')
      } else {
        pairs.push({ local: left, remote: right.edition, copy: 'desktop' })
      }
    } else {
      if (left.sha256 !== right.edition.sha256) conflicts.add(left.book.title + ' · different EPUB copies kept')
      pairs.push({ local: left, remote: right.edition })
    }
  }

  if (!ids) for (const right of remote) {
    const existing = findOnDesktop(right)
    if (existing === null) conflicts.add(right.book.title + ' · ambiguous match')
    if (existing !== undefined) continue
    if (retained.has('.epub:' + right.sha256)) {
      conflicts.add(right.book.title + ' · EPUB retained in desktop Trash')
    } else if (phoneToPhone(right)?.edition.id !== right.id) {
      conflicts.add(right.book.title + ' · ambiguous Booklane edition')
    } else {
      pairs.push({ remote: right, copy: 'desktop' })
    }
  }

  return { pairs, conflicts: [...conflicts] }
}

function parseSavedPositions(value: unknown): BooklaneSyncSavedPosition[] {
  if (!Array.isArray(value) || value.length > maxTrashBatch) throw new Error('Invalid desktop reading positions.')
  const seen = new Set<string>()
  return value.map(entry => {
    const { id, sha256, section } = (entry ?? {}) as Partial<BooklaneSyncSavedPosition>
    if (typeof id !== 'string' || !bookIdPattern.test(id) || seen.has(id) ||
        !isBooklaneSyncDigest(sha256) || !isBooklaneSyncSection(section)) throw new Error('Invalid desktop reading position.')
    seen.add(id)
    return { id, sha256, section }
  })
}

function parseChoices(value: unknown, available: BooklaneSyncPreview['progress']): BooklaneSyncProgressChoice[] {
  if (!Array.isArray(value) || value.length > maxBooklaneSyncBooks) throw new Error('Invalid sync choices.')
  const byId = new Map(available.map(choice => [choice.id, choice]))
  const used = new Set<number>()
  return value.map(entry => {
    const { id, direction } = (entry ?? {}) as Partial<BooklaneSyncProgressChoice>
    if (typeof id !== 'number' || used.has(id) || (direction !== 'desktop' && direction !== 'booklane') ||
        !byId.get(id)?.[direction === 'desktop' ? 'toDesktop' : 'toBooklane']) throw new Error('Invalid reading position choice.')
    used.add(id)
    return { id, direction }
  })
}

function parseCopies(value: unknown, pairs: Pair[]) {
  if (!Array.isArray(value) || value.length > pairs.length) throw new Error('Invalid EPUB selection.')
  const copies = new Set<number>()
  for (const id of value) {
    if (!Number.isInteger(id) || !pairs[id]?.copy || copies.has(id)) throw new Error('Invalid EPUB selection.')
    copies.add(id)
  }
  return copies
}

function fileFor(local: BooklaneSyncLocalBook | undefined): BooklaneSyncFile | undefined {
  if (local?.sha256 && local.byteLength) return { ...local, sha256: local.sha256, byteLength: local.byteLength }
}

function title(pair: Pair) {
  return (pair.local ?? pair.remote)!.book.title
}

function failure(error: unknown, message: string) {
  // File errors can include temporary paths. Display the error only if it is application-level.
  return error instanceof Error && !('code' in error) ? error.message : message
}

type ProgressPlan = { display: BooklaneSyncPreview['progress'][number]; local?: BooklaneSyncProgress }
type Plan = ReturnType<typeof planBooklaneSync>

export function createBooklaneLibrarySync(catalog: Pick<LibraryClient, 'call'>, tool: () => string,
  connect = withBooklanePeer) {
  let pending: { token: string; serial: string; code: string; tool: string; transport: string; ids?: string[];
    plan: Plan; progress: Map<number, ProgressPlan> } | undefined
  let busy = false
  let activity: BooklaneSyncActivity | undefined
  let wake: (() => void) | undefined

  function control(action: BooklaneSyncControl) {
    if (!activity || activity.state === 'stopping') return
    if (action === 'pause') {
      if (activity.state === 'running') activity.state = 'pausing'
      return
    }
    activity.state = action === 'stop' ? 'stopping' : 'running'
    wake?.()
  }

  async function nextItem() {
    while (activity?.state === 'pausing' || activity?.state === 'paused') {
      activity.state = 'paused'
      await new Promise<void>(resolve => { wake = resolve })
      wake = undefined
    }
    return activity?.state !== 'stopping'
  }
  let expiry: ReturnType<typeof setTimeout> | undefined
  let wifiPair: { handle: string; pairing: WifiPairing } | undefined
  let wifi: { handle: string; connection: WifiConnection; expires: number } | undefined

  async function endWifi() {
    const pendingPair = wifiPair
    wifiPair = undefined
    wifi = undefined
    discard()
    if (pendingPair) await cancelWifiPair(pendingPair.pairing).catch(() => {})
  }

  async function beginWifi(host: string, port: number) {
    await endWifi()
    const pairing = await beginWifiPair(host, port)
    const handle = randomUUID()
    wifiPair = { handle, pairing }
    return { handle, code: pairing.code }
  }

  async function pollWifi(handle: string) {
    if (!wifiPair || wifiPair.handle !== handle) throw new Error('Start Wi-Fi pairing again.')
    const pending = wifiPair
    const connection = await pollWifiPair(pending.pairing)
    if (wifiPair !== pending) throw new Error('Wi-Fi pairing was cancelled.')
    if (!connection) return false
    wifi = { handle, connection, expires: Date.now() + 15 * 60_000 }
    wifiPair = undefined
    return true
  }

  async function connectPeer<T>(selectedTool: string, serial: string, code: string,
    action: Parameters<typeof withBooklanePeer<T>>[3]): Promise<T> {
    if (!serial.startsWith('wifi:')) return connect(selectedTool, serial, code, action)
    const current = wifi
    if (!current || serial !== 'wifi:' + current.handle || Date.now() >= current.expires) {
      void endWifi()
      throw new Error('Pair with Booklane again.')
    }
    return action(createBooklanePeer(current.connection.port, current.connection.token, undefined, current.connection),
      'wifi:' + current.handle + ':' + current.connection.pin)
  }

  function discard(token?: unknown) {
    if (token !== undefined && pending?.token !== token) return
    clearTimeout(expiry)
    pending = undefined
  }

  async function exclusive<T>(run: () => Promise<T>) {
    if (busy) throw new Error('Booklane library sync is already working.')
    busy = true
    try {
      return await run()
    } finally {
      busy = false
    }
  }

  async function makePlan(remote: BooklaneSyncRemoteBook[], ids?: string[]) {
    const [local, trash] = await Promise.all([
      catalog.call('booklaneSyncInventory'), catalog.call('deviceTrashFingerprints'),
    ])
    const plan = planBooklaneSync(local, remote, ids, trash)
    if (plan.pairs.filter(pair => pair.copy).length > maxBooklaneSyncBooks) {
      throw new Error('This preview would copy more than 5,000 EPUBs. Select a smaller batch.')
    }
    return plan
  }

  async function preview(serial: string, code: string, ids: string[] | undefined, positions: unknown) {
    discard()
    const selectedTool = serial.startsWith('wifi:') ? '' : tool()
    const saved = new Map(parseSavedPositions(positions).map(entry => [entry.id, entry]))
    return connectPeer(selectedTool, serial, code, async (peer, transport) => {
      const plan = await makePlan(parseBooklaneSyncSnapshot(await peer.snapshot()), ids)
      const progress = new Map<number, ProgressPlan>()
      for (const [id, pair] of plan.pairs.entries()) {
        const file = fileFor(pair.local)
        const position = file ? saved.get(file.id) : undefined
        let local: BooklaneSyncProgress | undefined
        if (file && position?.sha256 === file.sha256) {
          try {
            local = await catalog.call('booklaneSyncLocation', file.id, file.sha256, position)
          } catch {
            plan.conflicts.push(title(pair) + ' · desktop reading section unavailable')
          }
        }
        const remote = pair.remote?.progress
        if (local && remote && local.sectionSha256 === remote.sectionSha256 &&
            (file?.sha256 !== pair.remote?.sha256 || local.section === remote.section)) continue
        if (!local && !remote) continue
        progress.set(id, { local, display: {
          id, title: title(pair), desktopBookId: pair.local?.id, desktopSection: local?.section, booklaneSection: remote?.section,
          toDesktop: Boolean(remote), toBooklane: Boolean(local),
        } })
      }
      const token = randomUUID()
      pending = { token, serial, code, tool: selectedTool, transport, ids, plan, progress }
      expiry = setTimeout(discard, previewLifetime)
      expiry.unref()
      const contents = (direction: Pair['copy']) => plan.pairs.flatMap((pair, id) =>
        pair.copy === direction ? [{ id, title: title(pair) }] : [])
      return {
        token,
        toDesktop: contents('desktop'),
        toBooklane: contents('booklane'),
        conflicts: plan.conflicts,
        progress: [...progress.values()].map(row => row.display),
      } satisfies BooklaneSyncPreview
    })
  }

  async function apply(token: unknown, value: unknown, copySelection: unknown): Promise<BooklaneSyncResult> {
    const selection = pending
    if (!selection || token !== selection.token) throw new Error('Preview the library sync again.')
    const copies = parseCopies(copySelection, selection.plan.pairs)
    const choices = parseChoices(value, [...selection.progress.values()].map(row => row.display))
    if (choices.some(choice => selection.plan.pairs[choice.id].copy && !copies.has(choice.id))) {
      throw new Error('Select the destination EPUB copy before syncing its position.')
    }
    discard()
    activity = { total: copies.size + choices.length, current: 0, phase: 'checking', state: 'running' }
    if (!selection.serial.startsWith('wifi:') && tool() !== selection.tool) throw new Error('Android Platform-Tools changed. Preview again.')
    return connectPeer(selection.tool, selection.serial, selection.code, async (peer, transport) => {
      if (transport !== selection.transport) throw new Error('The USB connection changed. Preview again.')
      const fresh = await makePlan(parseBooklaneSyncSnapshot(await peer.snapshot()), selection.ids)
      if (JSON.stringify(selection.plan.pairs) !== JSON.stringify(fresh.pairs)) {
        throw new Error('The library or Booklane reading progress changed. Preview again.')
      }

      const result: BooklaneSyncResult = { received: 0, attached: 0, sent: 0, progressSent: 0, desktopPositions: [], failures: [] }
      const imported = new Map<number, string>()
      const sent = new Set<number>()
      for (const [index, pair] of fresh.pairs.entries()) {
        if (!pair.copy || !copies.has(index)) continue
        if (!await nextItem()) break
        activity = { state: 'running', total: copies.size + choices.length, current: (activity?.current ?? 0) + 1,
          title: title(pair), phase: pair.copy === 'booklane' ? 'sending' : 'receiving' }
        try {
          if (pair.copy === 'booklane') {
            const file = fileFor(pair.local)!
            await peer.upload(file.sha256, file.byteLength, await catalog.call('original', file.id, 'epub'))
            sent.add(index)
            result.sent++
          } else {
            const remote = pair.remote!
            const scratch = await mkdtemp(join(tmpdir(), 'passalibre-booklane-'))
            try {
              const file = join(scratch, 'book.epub')
              await peer.download(remote.id, remote.sha256, remote.byteLength, file)
              const copy = await catalog.call('importBooklaneSyncEpub', file, remote.sha256, pair.local)
              if (copy.status !== 'existing') imported.set(index, copy.id)
              if (copy.status === 'attached') result.attached++
              if (copy.status === 'imported') result.received++
            } finally {
              await rm(scratch, { recursive: true, force: true }).catch(() => {})
            }
          }
        } catch (error) {
          result.failures.push({ name: title(pair), reason: failure(error, 'Could not copy this EPUB.') })
        }
      }

      const recentlySent = new Map<string, BooklaneSyncRemoteBook | null>()
      if (choices.some(choice => sent.has(choice.id)) && await nextItem()) {
        try {
          const copied = new Set([...sent].map(index => fresh.pairs[index].local?.sha256))
          for (const book of parseBooklaneSyncSnapshot(await peer.snapshot())) {
            if (!copied.has(book.sha256)) continue
            recentlySent.set(book.sha256, recentlySent.has(book.sha256) ? null : book)
          }
        } catch {
          // Copies are already complete. Report progress that could not be applied below.
        }
      }
      for (const choice of choices) {
        const pair = fresh.pairs[choice.id]
        if (!await nextItem()) break
        activity = { state: 'running', total: copies.size + choices.length, current: (activity?.current ?? 0) + 1,
          title: title(pair), phase: 'positions' }
        try {
          if (choice.direction === 'desktop') {
            const remote = pair.remote!
            const id = pair.copy ? imported.get(choice.id) : pair.local?.id
            if (!id) throw new Error('The destination EPUB was not created. Preview again.')
            const sha256 = pair.local?.sha256 ?? remote.sha256
            const source: BooklanePosition = { sha256: remote.sha256, ...remote.progress!, book: remote.book }
            const position = await catalog.call('booklaneSyncLocation', id, sha256, source, true)
            if (!position) throw new Error('The reading section could not be matched uniquely.')
            result.desktopPositions.push({ id, sha256, section: position.section, title: title(pair), source,
              method: sha256 === remote.sha256 ? 'hash' : indexBooklaneIdentities([pair.local!], [remote])(remote)?.method ?? 'hash' })
          } else {
            const file = fileFor(pair.local)!
            const remote = pair.remote ?? recentlySent.get(file.sha256)
            if (!remote || (!pair.remote && remote.progress)) throw new Error('The Booklane destination changed. Preview again.')
            const progress = selection.progress.get(choice.id)!.local!
            const confirmed = await catalog.call('booklaneSyncLocation', file.id, file.sha256, { sha256: file.sha256, ...progress }, true)
            if (!confirmed) throw new Error('The desktop reading section changed. Preview again.')
            await peer.writeProgress(remote.id, { expectedSha256: remote.sha256, expectedProgress: remote.progress,
              sourceSha256: file.sha256, progress: confirmed })
            result.progressSent++
          }
        } catch (error) {
          result.failures.push({ name: title(pair), reason: failure(error, 'Could not apply this reading position.') })
        }
      }
      if (activity?.state === 'stopping') result.stopped = true
      return result
    })
  }

  return {
    discover: discoverBooklane,
    beginWifi: (host: string, port: number) => exclusive(() => beginWifi(host, port)),
    pollWifi: (handle: string) => exclusive(() => pollWifi(handle)),
    endWifi,
    preview: (serial: string, code: string, ids: string[] | undefined, positions: unknown) =>
      exclusive(() => preview(serial, code, ids, positions)),
    activity: () => activity ?? null,
    control,
    apply: (token: unknown, choices: unknown, copies: unknown) => exclusive(async () => {
      try {
        return await apply(token, choices, copies)
      } finally {
        activity = undefined
      }
    }),
    discard,
  }
}
