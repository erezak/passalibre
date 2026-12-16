import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import type { BookMetadata } from '../shared/contracts.js'
import type { OneDriveBackupProgress, OneDriveCopyFailure, OneDriveCopyJob, OneDriveCopyProgress, OneDriveMigrationResult, OneDrivePreview, OneDriveScanProgress } from '../shared/onedrive.js'
import { bookCopyFilename } from '../library/book-storage.js'
import type { LibraryClient } from './library-client.js'
import { createOneDriveBackupStore, createOneDriveJobStore, type CopyOutcome } from './onedrive-job-store.js'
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
type RemoteCandidate = { book: Book; calibre?: boolean; files: { name: string; item: DriveItem }[] }
type Persistence = { profile: string; account: () => Promise<string> }
type Plan = { token: string; folder: string; remote: Candidate[]; localSignature: string; expires: number; account?: string }

const ebook = /\.(?:epub|pdf|azw3?|mobi|kfx|cbz|cbr|cb7|fb2|lit|lrf|pdb|djvu|docx?|rtf|txt|html?|odt|kepub|kepub\.epub)$/i
const treeLimit = 150_000
const titleKey = (title: string) => title.normalize('NFKC').trim().toLowerCase()

function failureReason(stage: OneDriveCopyFailure['stage'], error: unknown) {
  const message = error instanceof Error ? error.message : ''
  if (stage === 'download') {
    if (/changed|etag|precondition/i.test(message)) return 'The file changed in OneDrive after review.'
    if (/429|throttl|too many requests/i.test(message)) return 'OneDrive temporarily rate limited the download.'
    if (/404|not found/i.test(message)) return 'The file is missing from OneDrive.'
    if (/401|403|authoriz|permission/i.test(message)) return 'OneDrive denied access to the file.'
    if (/supplied size|exceeds|too large/i.test(message)) return 'The OneDrive file exceeded its expected size or the transfer limit.'
    return 'The file could not be downloaded from OneDrive.'
  }
  // Show known validation reasons, never arbitrary exceptions that could contain paths or signed URLs.
  const reasons: Record<string, string> = {
    'Unsupported EPUB XML declaration.': 'The EPUB package uses an unsupported XML declaration.',
    'Invalid EPUB XML.': 'The EPUB package contains invalid XML.',
    'Invalid EPUB media type.': 'The ZIP file does not identify itself as an EPUB.',
    'EPUB package document is missing.': 'The EPUB package document is missing.',
    'EPUB package document is invalid.': 'The EPUB package document is invalid.',
    'EPUB metadata is missing.': 'The EPUB metadata document is missing.',
    'Missing or oversized EPUB entry.': 'A required EPUB entry is missing or exceeds its size limit.',
    'Oversized EPUB entry.': 'An EPUB entry exceeds its size limit.',
    'EPUB contains too many entries.': 'The EPUB archive contains too many files.',
    'EPUB contains duplicate entry names.': 'The EPUB archive has duplicate filenames.',
    'EPUB entry checksum does not match.': 'An EPUB archive entry failed its checksum.',
    'Encrypted EPUB entries are unsupported.': 'The EPUB archive contains encrypted entries.',
    'DRM-protected EPUBs are unsupported.': 'This EPUB uses DRM that Passalibre cannot read.',
    'The selected file does not have a valid PDF header.': 'The file does not contain a valid PDF header.',
  }
  if (Object.hasOwn(reasons, message)) return reasons[message]
  if (/end of central directory|invalid (?:central directory|local file header) signature|unexpected end of file/i.test(message)) {
    return 'The EPUB ZIP archive is incomplete or invalid.'
  }
  if (/ENOSPC|disk full/i.test(message)) return 'There is not enough local disk space.'
  if (/EACCES|EPERM|access denied|permission denied/i.test(message)) return 'The local library could not be written due to filesystem permissions.'
  if (/already|conflict|duplicate/i.test(message)) return 'The book conflicts with an entry in the local library.'
  return 'Passalibre could not import the downloaded file.'
}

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

export function createOneDriveMigration(graph: Graph, client: LocalLibrary, persistence?: Persistence) {
  const store = persistence && createOneDriveJobStore<RemoteCandidate[]>(persistence.profile)
  let activeCopy = false
  let activeJob: OneDriveCopyJob | undefined
  let activeAccount: string | undefined
  let activeFailures: Map<string, OneDriveCopyFailure> | undefined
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
        const account = await persistence?.account()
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
        plan = { token, account, folder: folder.name, remote: remote.books, localSignature: local.signature, expires: Date.now() + 60 * 60 * 1000 }
        return { token, folder: folder.name, calibre: remote.calibre, remoteFiles: remote.count,
          localFiles: local.candidates.reduce((count, book) => count + book.files.length, 0), skipped: remote.skipped, possibleMatches }
      } finally {
        progress = null
      }
    },
    copyProgress() {
      return copyProgress ? { ...copyProgress,
        ...(activeFailures?.size && { failures: [...activeFailures.values()] }),
      } : null
    },
    async status(): Promise<{ current: OneDriveCopyJob | null; history: OneDriveCopyJob[] }> {
      if (!persistence || !store) return { current: activeJob ?? null, history: [] }
      const account = await persistence.account()
      const [latest, ...older] = store.list(account)
      if (!latest) return { current: null, history: [] }
      if (latest.state === 'completed' || latest.state === 'stopped') return { current: null, history: [latest, ...older] }
      const current = activeJob?.id === latest.id && activeAccount === account
        ? { ...activeJob, ...(activeFailures?.size && { failures: [...activeFailures.values()] }) }
        : { ...latest, state: latest.state === 'running' ? 'paused' as const : latest.state }
      if (current.state !== 'running') delete current.currentFile
      return { current, history: older.map(job => job.state === 'running' ? { ...job, state: 'paused' } : job) }
    },
    async copyLocally(token: string): Promise<OneDriveMigrationResult> {
      const approved = approvedPlan(token)
      return runCopy(async () => {
        const account = await persistence?.account()
        if (account !== approved.account) throw new Error('The OneDrive account changed. Review the library merge again.')
        const candidates = approved.remote.map(({ book, calibre, files }) => ({
          book, calibre, files: files.flatMap(file => file.kind === 'book' && 'item' in file.source
            ? [{ name: file.name, item: file.source.item }] : []),
        }))
        const startedAt = new Date().toISOString()
        const job: OneDriveCopyJob = { id: randomUUID(), folder: approved.folder, startedAt, updatedAt: startedAt,
          state: 'running', total: candidates.reduce((count, candidate) => count + candidate.files.length, 0),
          copied: 0, existing: 0, skipped: 0, failed: 0 }
        if (store && account) store.start(account, job, candidates)
        const result = await copyCandidates(candidates, job, account)
        if (!result.failed || store) plan = undefined
        return result
      })
    },
    async endCopy() {
      if (!store || !persistence || activeCopy) throw new Error('There is no paused OneDrive copy to stop.')
      const account = await persistence.account()
      const latest = store.list(account)[0]
      if (!latest || latest.state === 'completed' || latest.state === 'stopped') return
      delete latest.currentFile
      store.update(account, { ...latest, state: 'stopped', updatedAt: new Date().toISOString() })
      plan = undefined
    },
    async resumeCopy(): Promise<OneDriveMigrationResult> {
      if (!store || !persistence) throw new Error('There is no saved OneDrive copy to resume.')
      const jobStore = store
      const settings = persistence
      return runCopy(async () => {
        const account = await settings.account()
        const latest = jobStore.list(account)[0]
        const checkpoint = latest && latest.state !== 'completed' && jobStore.read(account, latest.id)
        if (!checkpoint) throw new Error('There is no saved OneDrive copy to resume.')
        return copyCandidates(checkpoint.plan, checkpoint.job, account, checkpoint.outcomes)
      })
    },
    async apply(token: string): Promise<OneDriveMigrationResult> {
      const approved = approvedPlan(token)
      if (persistence && await persistence.account() !== approved.account) {
        throw new Error('The OneDrive account changed. Review the library merge again.')
      }
      const result = await copyToCloud(approved)
      if (plan?.token === token) plan = undefined
      return result
    },
    async backupLocal(): Promise<OneDriveMigrationResult> {
      const local = await localInventory(client)
      return copyToCloud({ token: randomUUID(), folder: '', remote: [], localSignature: local.signature, expires: 0 })
    },
  }

  async function runCopy(operation: () => Promise<OneDriveMigrationResult>) {
    if (activeCopy) throw new Error('A OneDrive copy is already running.')
    activeCopy = true
    try {
      return await operation()
    } finally {
      activeCopy = false
      activeJob = undefined
      activeAccount = undefined
      copyProgress = null
      activeFailures = undefined
    }
  }

  async function copyCandidates(candidates: RemoteCandidate[], job: OneDriveCopyJob,
    account?: string, previous: CopyOutcome[] = []): Promise<OneDriveMigrationResult> {
    const completed = new Map(previous.map(outcome => [outcome.fileId, outcome]))
    const books = new Set(previous.flatMap(outcome => outcome.state === 'copied' && outcome.bookId ? [outcome.bookId] : []))
    const copy: OneDriveCopyProgress = { total: job.total, copied: job.copied, existing: job.existing,
      skipped: job.skipped, failed: job.failed }
    const failures = new Map(previous.flatMap(outcome => outcome.failure ? [[outcome.fileId, outcome.failure] as const] : []))
    copyProgress = copy
    activeFailures = failures
    activeJob = job
    activeAccount = account
    function save(state: OneDriveCopyJob['state'], outcome?: CopyOutcome) {
      Object.assign(job, copy, { state, updatedAt: new Date().toISOString() })
      if (copy.currentFile === undefined) delete job.currentFile
      if (store && account) store.update(account, job, outcome)
    }
    save('running')
    try {
      for (const candidate of candidates) {
        let target = candidate.files.map(file => completed.get(file.item.id)?.bookId).find(Boolean)
        for (const { item, name } of candidate.files) {
          const before = completed.get(item.id)
          if (before && before.state !== 'failed') continue
          const match = /\.(epub|pdf)$/i.exec(name)
          copy.currentFile = name
          job.currentFile = name
          let outcome: CopyOutcome = { fileId: item.id, state: 'skipped' }
          if (match && item.size <= 512 * 1024 * 1024) {
            const format = match[1].toLowerCase() === 'pdf' ? 'pdf' : 'epub'
            let stage: OneDriveCopyFailure['stage'] = 'download'
            try {
              const result = await inScratch(async directory => {
                const path = join(directory, bookCopyFilename(candidate.book.title, format))
                await graph.download(item, path)
                stage = 'import'
                return client.call('importManagedBook', path, candidate.calibre ? candidate.book : undefined, target)
              })
              target ??= result.id
              outcome = { fileId: item.id, state: result.imported ? 'copied' : 'existing', bookId: result.id }
              if (result.imported) books.add(result.id)
            } catch (error) {
              outcome = { fileId: item.id, state: 'failed', failure: { file: name, stage, reason: failureReason(stage, error) } }
            }
          }
          if (before) copy[before.state]--
          copy[outcome.state]++
          if (outcome.failure) failures.set(item.id, outcome.failure)
          else failures.delete(item.id)
          save('running', outcome)
          completed.set(item.id, outcome)
        }
      }
      delete copy.currentFile
      save(copy.failed ? 'partial' : 'completed')
      return { books: books.size, files: copy.copied, folder: 'your Passalibre library',
        existing: copy.existing, skipped: copy.skipped, failed: copy.failed,
        ...(failures.size && { failures: [...failures.values()] }) }
    } catch (error) {
      delete copy.currentFile
      try { save('paused') } catch { /* The last durable checkpoint remains available. */ }
      throw error
    }
  }

  async function copyToCloud(approved: Plan): Promise<OneDriveMigrationResult> {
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
    const name = `migration-${approved.token}.json`
    await inScratch(async dir => {
      const path = join(dir, 'catalog.json')
      await writeFile(path, JSON.stringify({ format: 'passalibre-onedrive-library', version: 1, books }), { mode: 0o600 })
      const digest = await hashFile(path)
      const manifest = (await graph.list(destination.id)).find(item => item.name === name) ??
        await graph.upload(destination.id, name, path, digest.size)
      if ((await graph.download(manifest)).sha256 !== digest.sha256) throw new Error('The OneDrive catalog failed verification.')
    })
    return { books: books.length, files: verified.size, folder: destination.name }
  }
}

type BackupCheckpoint = { progress: OneDriveBackupProgress }

export function createOneDriveBackup(graph: Graph, client: LocalLibrary, profile: string) {
  const store = createOneDriveBackupStore<BackupCheckpoint>(profile)
  let active: { account: string; progress: OneDriveBackupProgress } | undefined
  let stopping = false

  async function copy(key: string, libraryId: string, checkpoint: BackupCheckpoint) {
    const progress = checkpoint.progress
    const save = () => store.save(key, checkpoint)
    try {
      const local = await localInventory(client)
      const signature = createHash('sha256').update(local.signature).digest('hex')
      Object.assign(progress, {
        total: local.candidates.reduce((total, row) => total + row.files.length + Number(row.hasCover), 0),
        processed: 0, uploaded: 0, reused: 0,
      })
      save()
      const app = await graph.appFolder()
      const library = await graph.childFolder(app.id, 'Library')
      const snapshot = await graph.childFolder(library.id, 'Library-' + libraryId)
      const folders = new Map<string, string>([['', snapshot.id]])
      async function folder(parts: string[]): Promise<string> {
        const key = parts.join('/')
        const existing = folders.get(key)
        if (existing) return existing
        const parent = await folder(parts.slice(0, -1))
        const child = await graph.childFolder(parent, parts.at(-1)!)
        folders.set(key, child.id)
        return child.id
      }
      async function verifiedFile(parent: string, name: string, path: string) {
        const digest = await hashFile(path)
        const existing = (await graph.list(parent)).find(item => item.name.toLowerCase() === name.toLowerCase())
        if (existing?.folder) throw new Error('A folder blocks a backup file.')
        if (existing && existing.size === digest.size) {
          const previous = await graph.download(existing)
          if (previous.size === digest.size && previous.sha256 === digest.sha256) {
            return { item: existing, digest, reused: true }
          }
        }
        const item = await graph.upload(parent, name, path, digest.size, existing)
        const check = await graph.download(item)
        if (check.size !== digest.size || check.sha256 !== digest.sha256) throw new Error('Backup verification failed.')
        return { item, digest, reused: false }
      }
      await folder(['books'])
      const books: CloudBook[] = []
      for (const row of local.candidates) {
        const files: CloudFile[] = []
        const bookPath = row.files.flatMap(file => 'path' in file.source ? [file.source.path] : [])[0]
        const parts = bookPath
          ? ['books', basename(dirname(dirname(bookPath))), basename(dirname(bookPath))]
          : ['covers', row.id]
        const entries = [...row.files]
        const cover = row.hasCover ? await client.call('cover', row.id) : undefined
        if (cover) entries.push({ name: 'cover.' + (cover.mime === 'image/jpeg' ? 'jpg' : cover.mime.slice(6)),
          kind: 'cover', source: { bytes: cover.bytes } })
        else if (row.hasCover) throw new Error('Could not read a backup cover.')
        for (const file of entries) {
          if (stopping) return
          const name = 'path' in file.source ? basename(file.source.path) : file.name
          progress.currentFile = [...parts, name].join('/')
          save()
          const destination = await folder(parts)
          const result = await inScratch(async dir => {
            if ('path' in file.source) return verifiedFile(destination, name, file.source.path)
            if (!('bytes' in file.source)) throw new Error('Invalid backup source.')
            const path = join(dir, 'cover')
            await writeFile(path, file.source.bytes, { flag: 'wx', mode: 0o600 })
            return verifiedFile(destination, name, path)
          })
          files.push({ ...result.digest, name: progress.currentFile, itemId: result.item.id, kind: file.kind })
          progress.processed += 1
          if (result.reused) progress.reused += 1
          else progress.uploaded += 1
          save()
        }
        books.push({ book: row.book, files })
      }
      if (stopping) return
      progress.currentFile = 'catalog.json'
      save()
      if (createHash('sha256').update((await localInventory(client)).signature).digest('hex') !== signature) {
        progress.error = 'The local library changed during backup. Resume to pick up the changes.'
        return
      }
      await inScratch(async dir => {
        const path = join(dir, 'catalog.json')
        await writeFile(path, JSON.stringify({ format: 'passalibre-onedrive-library', version: 1, books }), { mode: 0o600 })
        await verifiedFile(snapshot.id, 'catalog.json', path)
      })
      progress.state = 'completed'
      delete progress.currentFile
    } catch {
      progress.error = progress.currentFile
        ? 'Could not upload or verify this file. Resume to try again.'
        : 'Could not prepare the backup. Resume to try again.'
    } finally {
      if (progress.state === 'running') progress.state = 'paused'
      save()
    }
  }

  return {
    status(account: string, libraryId: string) {
      if (active?.account === account) return active.progress
      const progress = store.read(account + '/' + libraryId)?.progress
      if (progress?.state === 'running') progress.state = 'paused'
      return progress ?? null
    },
    start(account: string, libraryId: string, resume: boolean) {
      if (active) throw new Error('Wait for the current OneDrive backup to finish.')
      stopping = false
      const key = account + '/' + libraryId
      const saved = resume ? store.read(key) : undefined
      if (resume && (!saved || saved.progress.state === 'completed')) throw new Error('There is no backup to resume.')
      const checkpoint: BackupCheckpoint = saved ?? {
        progress: { id: randomUUID(), state: 'running', total: 0, processed: 0, uploaded: 0, reused: 0 },
      }
      checkpoint.progress.state = 'running'
      delete checkpoint.progress.error
      delete checkpoint.progress.currentFile
      store.save(key, checkpoint)
      active = { account, progress: checkpoint.progress }
      void copy(key, libraryId, checkpoint).catch(() => {
        checkpoint.progress.state = 'paused'
        checkpoint.progress.error = 'Could not save backup progress. Resume to try again.'
      }).finally(() => { active = undefined })
      return checkpoint.progress
    },
    running: () => Boolean(active),
    pause() {
      if (active) stopping = true
    },
  }
}
