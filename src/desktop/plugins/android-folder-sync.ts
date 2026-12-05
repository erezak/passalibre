import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtemp, realpath, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { promisify, TextDecoder } from 'node:util'
import { bookPageSize } from '../../shared/contracts.js'
import { bookExportStem } from '../../library/book-storage.js'
import type { LibraryClient } from '../library-client.js'
import type { AndroidSyncDevice } from '../../shared/android-sync.js'
import { applyFolderCopies, fileDigest, isPortablePath, maxSyncBooks,
  planFolderSync, syncKey, type SyncBook } from './folder-sync.js'

const exec = promisify(execFile)
const androidStorage = '/storage/emulated/0'
const previewLifetime = 30 * 60 * 1000
const utf8 = new TextDecoder('utf-8', { fatal: true })
const serialPattern = /^[a-zA-Z0-9._-]{1,128}$/
const digestPattern = /^[0-9a-f]{64}$/
const temporaryPrefix = '.passalibre-sync-'
const verifyDirectory = 'test -d "$1" && test "$(realpath "$1")" = "$1"'
const verifyFile = 'test -f "$1" && test "$(realpath "$1")" = "$1"'
const verifyParents = 'p=$1; while [ ! -d "$p" ]; do [ ! -e "$p" ] && [ ! -L "$p" ] || exit 1; p=${p%/*}; done; test "$(realpath "$p")" = "$p"'

function quote(value: string) {
  return "'" + value.replaceAll("'", "'\\''") + "'"
}

function parseDeviceFolder(value: unknown) {
  if (typeof value !== 'string' || !isPortablePath(value) || /^(?:android)(?:\/|$)/iu.test(value)) {
    throw new Error('Enter a shared storage folder such as Books or Documents/My Library.')
  }
  return androidStorage + '/' + value
}

export async function adb(tool: string, args: string[], message: string, timeout = 30_000) {
  const env = { ...process.env }
  delete env.ADB_SERVER_SOCKET
  delete env.ANDROID_ADB_SERVER_ADDRESS
  delete env.ANDROID_ADB_SERVER_PORT
  try {
    return (await exec(tool, args, { encoding: 'buffer', env, windowsHide: true, maxBuffer: 4 * 1024 * 1024, timeout })).stdout
  } catch {
    throw new Error(message)
  }
}

export async function usbDevice(tool: string) {
  const list = await adb(tool, ['devices', '-l'], 'Could not run Android Platform-Tools. Select the official adb executable.')
  const serial = (await adb(tool, ['-d', 'get-serialno'],
    'Connect one authorized Android device over USB, unlock it, and accept the USB debugging prompt.')).toString().trim()
  if (!serialPattern.test(serial) || serial === 'unknown' || serial.startsWith('emulator-')) return undefined
  for (const line of list.toString().split(/\r?\n/u)) {
    const [id, state, ...fields] = line.trim().split(/\s+/u)
    if (id !== serial || state !== 'device') continue
    const transport = fields.find(field => /^transport_id:[1-9]\d*$/u.test(field))?.slice('transport_id:'.length)
    if (!transport) continue
    const label = fields.find(field => /^model:[\w.-]{1,100}$/u.test(field))?.slice(6).replaceAll('_', ' ') || 'Android device'
    return { serial, label, transport }
  }
}

export async function resolveAdbTool(path: string) {
  const name = process.platform === 'win32' ? 'adb.exe' : 'adb'
  const target = await realpath(path)
  if (basename(path).toLowerCase() !== name || !(await stat(target)).isFile()) {
    throw new Error('Choose the adb executable from the installed Android SDK Platform-Tools.')
  }
  return target
}

function androidFiles(tool: string, transport: string, root: string) {
  const command = (args: string[], message: string, timeout?: number) => adb(tool, ['-t', transport, ...args], message, timeout)
  const remote = (script: string, args: string[], message: string, timeout?: number) =>
    command(['shell', '-T', ['/system/bin/sh', '-c', script, 'passalibre', ...args].map(quote).join(' ')], message, timeout)

  return {
    async inventory(depth: 1 | 20 = 20): Promise<SyncBook[]> {
      const hashFiles = 'for p do d=$(sha256sum < "$p") || exit 1; printf "%s\\0%s\\0" "$p" "${d%% *}"; done'
      const scan = verifyDirectory + ' || exit 1; find "$1" -maxdepth ' + depth + ' -type f \\( -iname "*.epub" -o -iname "*.pdf" \\) -exec sh -c ' + quote(hashFiles) + ' passalibre {} +'
      const bytes = await remote(scan, [root], 'Could not scan the Android folder. Check that it exists in shared storage.', 120_000)
      const fields = utf8.decode(bytes).split('\0')
      if (fields.pop() !== '' || fields.length % 2) throw new Error('Android returned an incomplete folder listing.')
      const books: SyncBook[] = []
      for (let index = 0; index < fields.length; index += 2) {
        const [full, digest] = [fields[index], fields[index + 1]]
        const path = full.slice(root.length + 1)
        if (!full.startsWith(root + '/') || !digestPattern.test(digest)) throw new Error('Android returned an invalid folder listing.')
        if (!isPortablePath(path)) continue
        if (books.length >= maxSyncBooks) throw new Error('Choose a folder with at most 1,000 EPUBs and PDFs.')
        books.push({ path, digest })
      }
      return books
    },
    async read(path: string, file: string) {
      const source = root + '/' + path
      await remote(verifyFile + ' && size=$(stat -c %s "$1") && [ "$size" -le 536870912 ]', [source],
        'The Android book moved, is unreadable, or exceeds 512 MiB.')
      await command(['pull', source, file], 'Could not read the Android book. Keep the device connected.', 120_000)
    },
    async write(path: string, file: string, digest: string) {
      const destination = root + '/' + path
      const parent = destination.slice(0, destination.lastIndexOf('/'))
      const prepare = '[ -d "$2" ] && [ "$(realpath "$2")" = "$2" ] || exit 1; ' + verifyParents + ' && mkdir -p "$1" && test "$(realpath "$1")" = "$1" && mktemp -d "$1/' + temporaryPrefix + 'XXXXXX"'
      const output = await remote(prepare, [parent, root], 'Could not prepare the Android destination folder.')
      const stage = utf8.decode(output).trimEnd()
      const prefix = parent + '/' + temporaryPrefix
      if (!stage.startsWith(prefix) || !/^[a-zA-Z0-9]{6}$/u.test(stage.slice(prefix.length))) {
        throw new Error('Android returned an invalid temporary folder.')
      }
      const upload = stage + '/book'
      try {
        await command(['push', file, upload], 'Could not upload the book. Keep the device connected.', 120_000)
        const publish = verifyFile + ' || exit 1; ' +
          'd=$(sha256sum < "$1") && [ "${d%% *}" = "$4" ] && [ "$(realpath "$3")" = "$3" ] || exit 1; ' +
          '[ ! -e "$2" ] && [ ! -L "$2" ] || exit 1; set -C; cat "$1" > "$2" && ' +
          'd=$(sha256sum < "$2") && [ "${d%% *}" = "$4" ]'
        await remote(publish, [upload, destination, parent, digest],
          'Could not finish the Android copy. Check for a new or incomplete destination, then preview again.', 120_000)
      } finally {
        await remote('if [ "$(realpath "$1")" = "$1" ]; then rm -f "$1/book"; rmdir "$1"; fi',
          [stage], 'Could not clean up the Android temporary folder.').catch(() => {})
      }
    },
  }
}

async function catalogInventory(client: Pick<LibraryClient, 'call'>, selected?: string[]) {
  const ids = selected ?? []
  if (!selected) {
    for (let offset = 0; ; offset += bookPageSize) {
      const page = await client.call('bookPage', '', offset)
      ids.push(...page.books.filter(book => book.formats.length).map(book => book.id))
      if (offset + bookPageSize >= page.total) break
    }
  }
  const files: (SyncBook & { source: string })[] = []
  const unavailable: string[] = []
  for (const id of ids) {
    const book = await client.call('bookDetails', id)
    if (!book?.formats.length) {
      unavailable.push(book?.title ?? 'Book no longer in the library')
      continue
    }
    for (const format of book.formats) {
      const path = bookExportStem(book.title, book.recordId) + '.' + format
      try {
        if (!isPortablePath(path)) throw new Error('Unsupported path')
        const source = await client.call('original', id, format)
        files.push({ path, source, digest: await fileDigest(source) })
      } catch {
        unavailable.push(path)
      }
    }
  }
  return { files, unavailable }
}

export function createAndroidFolderSync(catalog: Pick<LibraryClient, 'call'>) {
  let executable: string | undefined
  let inProgress = false
  let pending: { token: string; expires: number; ids?: string[]; device: string; transport: string;
    android: string; copies: ReturnType<typeof planFolderSync>['copies'] } | undefined

  async function exclusive<T>(action: () => Promise<T>) {
    if (inProgress) throw new Error('Android Folder Sync is already working.')
    inProgress = true
    try { return await action() } finally { inProgress = false }
  }

  function requireTool() {
    if (!executable) throw new Error('Choose the Android Platform-Tools adb executable first.')
    return executable
  }

  return {
    selectedTool: requireTool,
    selectTool: (path: string) => exclusive(async () => {
      executable = await resolveAdbTool(path)
      pending = undefined
      return path
    }),
    devices: () => exclusive(async (): Promise<AndroidSyncDevice[]> => {
      pending = undefined
      const device = await usbDevice(requireTool())
      return device ? [{ serial: device.serial, label: device.label }] : []
    }),
    preview: (serial: unknown, folder: unknown, ids?: string[]) => exclusive(async () => {
      pending = undefined
      const tool = requireTool()
      const android = parseDeviceFolder(folder)
      const device = await usbDevice(tool)
      if (!device || device.serial !== serial) throw new Error('The selected USB device is unavailable. Refresh devices.')
      const remote = androidFiles(tool, device.transport, android)
      const token = randomUUID()
      const binding = { token, expires: Date.now() + previewLifetime, device: device.serial, transport: device.transport, android }
      const [{ files, unavailable }, right, trash] = await Promise.all([
        catalogInventory(catalog, ids), remote.inventory(ids ? 1 : 20),
        ids ? [] : catalog.call('deviceTrashFingerprints'),
      ])
      const { copies, preview } = planFolderSync(files, right, !ids, trash)
      pending = { ...binding, ids, copies }
      return { token, ...preview, unavailable }
    }),
    apply: (token: unknown) => exclusive(async () => {
      const preview = pending
      pending = undefined
      if (!preview || token !== preview.token || Date.now() >= preview.expires) throw new Error('Create a new sync preview first.')
      const tool = requireTool()
      const device = await usbDevice(tool)
      if (!device || device.serial !== preview.device || device.transport !== preview.transport) {
        throw new Error('The USB connection changed. Preview again.')
      }
      const android = androidFiles(tool, device.transport, preview.android)
      const [{ files }, right, trash] = await Promise.all([
        catalogInventory(catalog, preview.ids), android.inventory(preview.ids ? 1 : 20),
        preview.ids ? [] : catalog.call('deviceTrashFingerprints'),
      ])
      const available = new Map(planFolderSync(files, right, !preview.ids, trash).copies.map(copy => [syncKey(copy.path), copy]))
      const sources = new Map(files.map(file => [file.path, file.source]))
      return applyFolderCopies(preview.copies, async copy => {
        const current = available.get(syncKey(copy.path))
        if (!current || current.path !== copy.path || current.digest !== copy.digest || current.destination !== copy.destination) {
          throw new Error('A library file or Android destination changed. Preview again.')
        }
        if (copy.destination === 'android') {
          const source = sources.get(copy.path)
          if (!source) throw new Error('The library file is unavailable.')
          await android.write(copy.path, source, copy.digest)
          return 'sent'
        }
        const scratch = await mkdtemp(join(tmpdir(), 'passalibre-sync-'))
        try {
          const temporary = join(scratch, basename(copy.path))
          await android.read(copy.path, temporary)
          if (await fileDigest(temporary) !== copy.digest) throw new Error('The Android file changed. Preview again.')
          return await catalog.call('importDeviceBook', temporary)
        } finally {
          await rm(scratch, { recursive: true, force: true }).catch(() => {})
        }
      })
    }),
  }
}
