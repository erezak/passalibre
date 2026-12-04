import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { copyFile, link, lstat, mkdir, mkdtemp, realpath, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { promisify, TextDecoder } from 'node:util'
import { bookExportStem } from '../../library/book-storage.js'
import type { LibraryClient } from '../library-client.js'
import type { AndroidSyncDevice } from '../../shared/android-sync.js'
import { applyFolderCopies, fileDigest, isInside, isPortablePath, isSyncBook, localInventory, maxSyncBooks,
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

async function adb(tool: string, args: string[], message: string, timeout = 30_000) {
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

async function usbDevice(tool: string) {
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
      await remote(verifyFile, [source], 'The Android book moved or is unavailable. Preview again.')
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

async function desktopRoot(path: string, protectedRoots: string[]) {
  const root = await realpath(path)
  if (!(await stat(root)).isDirectory() || root === dirname(root)) throw new Error('Choose a desktop subfolder for your books.')
  for (const protectedRoot of protectedRoots) {
    const protectedPath = await realpath(protectedRoot)
    if (isInside(protectedPath, root) || isInside(root, protectedPath)) {
      throw new Error('Choose a separate exchange folder outside the Passalibre library and profile.')
    }
  }
  return root
}

async function localParent(root: string, path: string) {
  const parts = path.split('/')
  parts.pop()
  let parent = root
  for (const part of parts) {
    parent = join(parent, part)
    await mkdir(parent).catch(error => {
      if (error.code !== 'EEXIST') throw error
    })
    if (!(await lstat(parent)).isDirectory() || !isInside(root, await realpath(parent))) {
      throw new Error('The desktop destination contains a symbolic link or a conflicting path.')
    }
  }
  return parent
}

async function catalogInventory(client: Pick<LibraryClient, 'call'>, ids: string[]) {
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

function catalogPlan(files: SyncBook[], android: SyncBook[]) {
  const keys = new Set(files.map(file => syncKey(file.path)))
  return planFolderSync(files, android.filter(file => keys.has(syncKey(file.path))))
}

export function createAndroidFolderSync(protectedRoots: string[], catalog?: Pick<LibraryClient, 'call'>) {
  let executable: string | undefined
  let desktop: string | undefined
  let inProgress = false
  let pending: { token: string; expires: number; source: { root: string } | { ids: string[] }; device: string; transport: string;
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
    selectTool: (path: string) => exclusive(async () => {
      const name = process.platform === 'win32' ? 'adb.exe' : 'adb'
      const target = await realpath(path)
      if (basename(path).toLowerCase() !== name || !(await stat(target)).isFile()) {
        throw new Error('Choose the adb executable from the installed Android SDK Platform-Tools.')
      }
      executable = target
      pending = undefined
      return path
    }),
    selectFolder: (path: string) => exclusive(async () => {
      desktop = await desktopRoot(path, protectedRoots)
      pending = undefined
      return desktop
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
      if (ids && catalog) {
        const [{ files, unavailable }, right] = await Promise.all([catalogInventory(catalog, ids), remote.inventory(1)])
        const { copies, preview } = catalogPlan(files, right)
        pending = { ...binding, source: { ids }, copies }
        return { token, ...preview, unavailable }
      }
      if (!desktop) throw new Error('Choose a desktop exchange folder first.')
      const root = await desktopRoot(desktop, protectedRoots)
      const [left, right] = await Promise.all([localInventory(root), remote.inventory()])
      const { copies, preview } = planFolderSync(left, right)
      pending = { ...binding, source: { root }, copies }
      return { token, ...preview }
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
      if ('ids' in preview.source) {
        if (!catalog) throw new Error('The library is unavailable.')
        const [{ files }, right] = await Promise.all([catalogInventory(catalog, preview.source.ids), android.inventory(1)])
        const ready = new Set(catalogPlan(files, right).copies.map(copy => copy.path))
        const sources = new Map(files.map(file => [file.path, file]))
        return applyFolderCopies(preview.copies, async copy => {
          const file = sources.get(copy.path)
          if (!ready.has(copy.path) || file?.digest !== copy.digest) {
            throw new Error('A catalog file or Android destination changed. Preview again.')
          }
          await android.write(copy.path, file.source, file.digest)
        })
      }
      const root = await desktopRoot(preview.source.root, protectedRoots)
      if (root !== preview.source.root) throw new Error('The desktop folder changed. Preview again.')
      const [left, right] = await Promise.all([localInventory(root), android.inventory()])
      const current = planFolderSync(left, right).copies
      const available = new Map(current.map(copy => [syncKey(copy.path), copy]))
      const scratch = await mkdtemp(join(tmpdir(), 'passalibre-sync-'))
      const temporary = join(scratch, 'book')
      try {
        return await applyFolderCopies(preview.copies, async copy => {
          const match = available.get(syncKey(copy.path))
          if (!match || match.path !== copy.path || match.digest !== copy.digest || match.destination !== copy.destination) {
            throw new Error('A source or destination changed after the preview. Preview again.')
          }
          if (copy.destination === 'android') {
            const source = resolve(root, copy.path)
            if (!isInside(root, await realpath(source)) || !(await lstat(source)).isFile()) throw new Error('The desktop file changed.')
            await copyFile(source, temporary)
          } else {
            await android.read(copy.path, temporary)
          }
          try {
            if (await fileDigest(temporary) !== copy.digest) throw new Error('The source changed while copying. Preview again.')
            if (copy.destination === 'android') {
              await android.write(copy.path, temporary, copy.digest)
            } else {
              const folder = await localParent(root, copy.path)
              const stage = await mkdtemp(join(folder, temporaryPrefix))
              try {
                const staged = join(stage, 'book')
                await copyFile(temporary, staged)
                await link(staged, join(folder, basename(copy.path))).catch(() => {
                  throw new Error('Could not create the desktop copy. Check for an existing file or choose a folder that supports hard links.')
                })
              } finally {
                await rm(stage, { recursive: true, force: true }).catch(() => {})
              }
            }
          } finally {
            await rm(temporary, { force: true })
          }
        })
      } finally {
        await rm(scratch, { recursive: true, force: true }).catch(() => {})
      }
    }),
  }
}
