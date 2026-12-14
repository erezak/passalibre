import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BookMetadata } from '../shared/contracts.js'
import type { OneDriveCopyProgress, OneDriveMigrationResult, OneDrivePreview, OneDriveScanProgress } from '../shared/onedrive.js'
import { bookCopyFilename } from '../library/book-storage.js'
import type { LibraryClient } from './library-client.js'
import { readCalibreCatalog } from './onedrive-calibre.js'
import { createOneDriveGraph, hashFile, maxOneDriveFileBytes, type DriveItem } from './onedrive-graph.js'

type Graph = ReturnType<typeof createOneDriveGraph>
type LocalLibrary = Pick<LibraryClient, 'call'>
type Book = BookMetadata & { readingStatus?: string; lastReadAt?: string }
type Source = { item: DriveItem } | { path: string } | { bytes: Uint8Array }
type File = { name: string; source: Source; kind: 'book' | 'cover' }
type Candidate = { book: Book; files: File[]; calibre?: boolean }
type CloudFile = { name: string; sha256: string; size: number; itemId: string; kind: File['kind'] }
type CloudBook = { book: Book; files: CloudFile[]; alternateMetadata?: Book[] }
type Plan = { token: string; folder: string; remote: Candidate[]; localSignature: string; expires: number }

const ebook = /\.(?:epub|pdf|azw3?|mobi|kfx|cbz|cbr|cb7|fb2|lit|lrf|pdb|djvu|docx?|rtf|txt|html?|odt|kepub|kepub\.epub)$/i
const treeLimit = 150_000
const titleKey = (title: string) => title.normalize('NFKC').trim().toLowerCase()

async function inScratch<T>(operation: (path: string) => Promise<T>) {
  const path = await mkdtemp(join(tmpdir(), 'passalibre-onedrive-'))
  try {
    return await operation(path)
  } finally {
    await rm(path, { recursive: true, force: true })
  }
}

async function readFolder(graph: Graph, folder: DriveItem, progress: OneDriveScanProgress) {
  progress.phase = 'scanning'
  const entries: { item: DriveItem; directory: string }[] = []
  const visited = new Set([folder.id])
  const folders = [{ id: folder.id, directory: '' }]
  for (let index = 0; index < folders.length; index++) {
    const current = folders[index]
    progress.filesFound = entries.length
    const children = await graph.list(current.id, page => {
      progress.filesFound += page.filter(item => !item.folder).length
    })
    const calibreRoot = !current.directory && children.some(item =>
      !item.folder && item.name.toLowerCase() === 'metadata.db')
    for (const item of children) {
      if (calibreRoot && item.folder && ['.calnotes', '.caltrash'].includes(item.name.toLowerCase())) continue
      if (visited.has(item.id)) throw new Error('The selected OneDrive folder changed while being scanned.')
      visited.add(item.id)
      if (visited.size > treeLimit) throw new Error('The selected OneDrive folder contains too many items.')
      if (item.folder) {
        folders.push({ id: item.id, directory: current.directory ? current.directory + '/' + item.name : item.name })
      } else {
        entries.push({ item, directory: current.directory })
      }
    }
    progress.foldersScanned++
    progress.filesFound = entries.length
  }
  return entries
}

async function remoteBooks(graph: Graph, folder: DriveItem, progress: OneDriveScanProgress) {
  const entries = await readFolder(graph, folder, progress)
  const database = entries.find(entry => entry.directory === '' && entry.item.name.toLowerCase() === 'metadata.db')?.item
  const catalogue = database ? await inScratch(async dir => {
    progress.phase = 'calibre'
    if (!database.size || database.size > 256 * 1024 * 1024) throw new Error('The Calibre catalog is too large or empty.')
    const path = join(dir, 'metadata.db')
    await graph.download(database, path)
    return readCalibreCatalog(path)
  }) : undefined
  const groups = new Map<string, Candidate>()
  const loose: Candidate[] = []
  const covers = new Map<string, DriveItem>()
  let skipped = 0
  let count = 0
  for (const { item, directory } of entries) {
    const record = catalogue?.get(directory)
    if (record && /^cover\.(jpg|jpeg|png|webp)$/i.test(item.name) && item.size > 0 && item.size <= 20 * 1024 * 1024) {
      covers.set(directory, item)
      continue
    }
    if (item.id === database?.id || (record && item.name.toLowerCase() === 'metadata.opf')) continue
    const indexedFormat = record?.formats.some(format =>
      (format.name + '.' + format.format).toLowerCase() === item.name.toLowerCase())
    if ((!indexedFormat && !ebook.test(item.name)) || !item.size || item.size > maxOneDriveFileBytes) {
      skipped++
      continue
    }
    count++
    const file: File = { name: item.name, kind: 'book', source: { item } }
    if (record) {
      let group = groups.get(directory)
      if (!group) {
        group = { book: record.metadata, files: [], calibre: true }
        groups.set(directory, group)
      }
      group.files.push(file)
    } else {
      loose.push({ book: { title: item.name.replace(/\.[^.]+$/, '') || item.name, authors: [] }, files: [file] })
    }
  }
  for (const [directory, candidate] of groups) {
    const cover = covers.get(directory)
    if (cover) candidate.files.push({ name: cover.name, kind: 'cover', source: { item: cover } })
  }
  return { books: [...groups.values(), ...loose], calibre: Boolean(catalogue), count, skipped }
}

async function localInventory(client: LocalLibrary) {
  const candidates: { id: string; version: string; book: Book; files: File[]; hasCover: boolean }[] = []
  for (let offset = 0;;) {
    const page = await client.call('bookPage', '', offset, 'title-asc')
    for (const row of page.books) {
      const details = await client.call('bookDetails', row.id)
      if (!details) throw new Error('The local library changed. Review the merge again.')
      const files: File[] = []
      for (const format of details.formats) {
        files.push({ kind: 'book', name: 'book.' + format, source: { path: await client.call('original', row.id, format) } })
      }
      candidates.push({
        id: row.id, version: details.lastModified, hasCover: details.hasCover, files,
        book: { title: details.title, authors: details.authors, importedAt: details.importedAt,
          additional: details.additional, readingStatus: details.readingStatus, lastReadAt: details.lastReadAt },
      })
    }
    offset += page.books.length
    if (offset >= page.total) break
    if (!page.books.length || offset >= treeLimit) throw new Error('The local library changed or exceeds the migration limit.')
  }
  return { candidates, signature: JSON.stringify(candidates) }
}

function mergeBooks(candidates: CloudBook[]) {
  const result = new Map<number, CloudBook>()
  const byHash = new Map<string, number>()
  for (const [index, candidate] of candidates.entries()) {
    const hashes = candidate.files.filter(file => file.kind === 'book').map(file => file.sha256)
    const matches = [...new Set(hashes.flatMap(hash => byHash.has(hash) ? [byHash.get(hash)!] : []))].sort((a, b) => a - b)
    const key = matches[0] ?? index
    const book = result.get(key) ?? { book: candidate.book, files: [] }
    if (key !== index) {
      book.alternateMetadata ??= []
      book.alternateMetadata.push(candidate.book)
    }
    for (const otherKey of matches.slice(1)) {
      const other = result.get(otherKey)!
      book.files.push(...other.files)
      book.alternateMetadata ??= []
      book.alternateMetadata.push(other.book, ...(other.alternateMetadata ?? []))
      for (const file of other.files) if (file.kind === 'book') byHash.set(file.sha256, key)
      result.delete(otherKey)
    }
    book.files = [...new Map([...book.files, ...candidate.files].map(file => [file.kind + ':' + file.sha256, file])).values()]
    for (const hash of hashes) byHash.set(hash, key)
    result.set(key, book)
  }
  return [...result.values()]
}

export function createOneDriveMigration(graph: Graph, client: LocalLibrary) {
  let plan: Plan | undefined
  let progress: OneDriveScanProgress | null = null
  let copyProgress: OneDriveCopyProgress | null = null
  function approvedPlan(token: string) {
    if (!plan || plan.token !== token || plan.expires < Date.now()) throw new Error('Review the library merge again.')
    return plan
  }
  return {
    scanProgress() { return progress ? { ...progress } : null },
    clear() { plan = undefined },
    async folders(parent?: string) {
      return (await graph.list(parent)).filter(entry => entry.folder).map(({ id, name }) => ({ id, name }))
    },
    async preview(id: string): Promise<OneDrivePreview> {
      plan = undefined
      const scan: OneDriveScanProgress = { phase: 'opening', foldersScanned: 0, filesFound: 0 }
      progress = scan
      try {
        const folder = await graph.get(id)
        if (!folder.folder) throw new Error('Select a OneDrive folder.')
        const [remote, local] = await Promise.all([
          remoteBooks(graph, folder, scan).then(result => {
            scan.phase = 'comparing'
            return result
          }),
          localInventory(client),
        ])
        if (!remote.count && !local.candidates.some(book => book.files.length)) throw new Error('No supported book files were found.')
        const localTitles = new Set(local.candidates.map(({ book }) => titleKey(book.title)))
        const possibleMatches = [...new Set(remote.books.map(({ book }) => book.title)
          .filter(title => localTitles.has(titleKey(title))))].sort()
        const token = randomUUID()
        plan = { token, folder: folder.name, remote: remote.books, localSignature: local.signature, expires: Date.now() + 60 * 60 * 1000 }
        return { token, folder: folder.name, calibre: remote.calibre, remoteFiles: remote.count,
          localFiles: local.candidates.reduce((count, book) => count + book.files.length, 0), skipped: remote.skipped, possibleMatches }
      } finally {
        progress = null
      }
    },
    copyProgress() { return copyProgress ? { ...copyProgress } : null },
    async copyLocally(token: string): Promise<OneDriveMigrationResult> {
      const approved = approvedPlan(token)
      const books = new Set<string>()
      const total = approved.remote.reduce((count, candidate) =>
        count + candidate.files.filter(file => file.kind === 'book' && 'item' in file.source).length, 0)
      const copy: OneDriveCopyProgress = { total, copied: 0, existing: 0, skipped: 0, failed: 0 }
      copyProgress = copy
      try {
        for (const candidate of approved.remote) {
          let target: string | undefined
          for (const file of candidate.files) {
            if (file.kind !== 'book' || !('item' in file.source)) continue
            copy.currentFile = file.name
            const match = /\.(epub|pdf)$/i.exec(file.name)
            if (!match || file.source.item.size > 512 * 1024 * 1024) {
              copy.skipped++
              continue
            }
            const format = match[1].toLowerCase() === 'pdf' ? 'pdf' : 'epub'
            const item = file.source.item
            try {
              const result = await inScratch(async directory => {
                const path = join(directory, bookCopyFilename(candidate.book.title, format))
                await graph.download(item, path)
                return client.call('importOneDriveBook', path, candidate.calibre ? candidate.book : undefined, target)
              })
              target ??= result.id
              if (result.imported) {
                books.add(result.id)
                copy.copied++
              } else copy.existing++
            } catch {
              copy.failed++
            }
          }
        }
        if (!copy.failed) plan = undefined
        return { books: books.size, files: copy.copied, folder: 'your Passalibre library',
          existing: copy.existing, skipped: copy.skipped, failed: copy.failed }
      } finally {
        copyProgress = null
      }
    },
    async apply(token: string): Promise<OneDriveMigrationResult> {
      const approved = approvedPlan(token)
      const local = await localInventory(client)
      if (local.signature !== approved.localSignature) throw new Error('The local library changed. Review the merge again.')
      const app = await graph.appFolder()
      const destination = await graph.childFolder(app.id, 'Library')
      const objects = await graph.childFolder(destination.id, 'Files')
      const existing = new Map((await graph.list(objects.id)).map(item => [item.name, item]))
      const verified = new Map<string, DriveItem>()
      const incoming: Candidate[] = []
      for (const row of local.candidates) {
        const cover = row.hasCover ? await client.call('cover', row.id) : undefined
        incoming.push({ book: row.book, files: cover ? [...row.files,
          { name: 'cover.' + (cover.mime === 'image/jpeg' ? 'jpg' : cover.mime.slice(6)),
            kind: 'cover', source: { bytes: cover.bytes } }] : row.files })
      }
      incoming.push(...approved.remote)
      const staged: CloudBook[] = []
      for (const candidate of incoming) {
        const files: CloudFile[] = []
        for (const file of candidate.files) {
          files.push(await inScratch(async dir => {
            let path = join(dir, 'book')
            let digest: Awaited<ReturnType<typeof hashFile>>
            if ('item' in file.source) digest = await graph.download(file.source.item, path)
            else {
              if ('bytes' in file.source) await writeFile(path, file.source.bytes, { flag: 'wx', mode: 0o600 })
              else path = file.source.path
              digest = await hashFile(path)
            }
            const extension = /\.[a-z0-9]{1,12}$/i.exec(file.name)?.[0].toLowerCase() ?? '.book'
            const name = digest.sha256 + extension
            let uploaded = verified.get(digest.sha256)
            if (!uploaded) {
              uploaded = existing.get(name) ?? await graph.upload(objects.id, name, path, digest.size)
              const check = await graph.download(uploaded)
              if (check.sha256 !== digest.sha256 || check.size !== digest.size) throw new Error('A copied OneDrive file failed verification.')
              verified.set(digest.sha256, uploaded)
            }
            return { ...digest, name: file.name, itemId: uploaded.id, kind: file.kind }
          }))
        }
        staged.push({ book: candidate.book, files })
      }
      if ((await localInventory(client)).signature !== approved.localSignature) {
        throw new Error('The local library changed during the copy. Review the merge again.')
      }
      const books = mergeBooks(staged)
      const name = `migration-${token}.json`
      await inScratch(async dir => {
        const path = join(dir, 'catalog.json')
        await writeFile(path, JSON.stringify({ format: 'passalibre-onedrive-library', version: 1, books }), { mode: 0o600 })
        const digest = await hashFile(path)
        const manifest = (await graph.list(destination.id)).find(item => item.name === name) ??
          await graph.upload(destination.id, name, path, digest.size)
        if ((await graph.download(manifest)).sha256 !== digest.sha256) throw new Error('The OneDrive catalog failed verification.')
      })
      plan = undefined
      return { books: books.length, files: verified.size, folder: destination.name }
    },
  }
}
