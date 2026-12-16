import { bookIdPattern } from '../shared/contracts.js'
import type { OfficialDesktopPlugin, OfficialPluginHost } from './official-plugin-runtime.js'
import type { LibraryClient } from './library-client.js'
import { createOneDriveCredentialStore } from './onedrive-credentials.js'
import { createOneDriveOAuth } from './onedrive-oauth.js'
import { createOneDriveGraph, driveItemId } from './onedrive-graph.js'
import { createOneDriveBackup, createOneDriveMigration } from './onedrive-migration.js'

export function createOneDrivePlugin(options: {
  profile: string
  clientId: string
  client: LibraryClient
  fetcher: typeof fetch
  openExternal: (url: string) => Promise<void>
  resolveRedirect: (url: URL, authorization: string) => Promise<string>
  encryption: Parameters<typeof createOneDriveCredentialStore>[1]
}) {
  const { profile, client, fetcher, resolveRedirect } = options
  const oauth = createOneDriveOAuth({
    clientId: options.clientId, fetcher, openExternal: options.openExternal,
    store: createOneDriveCredentialStore(profile, options.encryption),
  })
  const graph = createOneDriveGraph(fetcher, () => oauth.token(), resolveRedirect)
  const backupGraph = createOneDriveGraph(fetcher, () => oauth.token('backup'), resolveRedirect)
  let accountLookup: Promise<string> | undefined
  const accountId = () => accountLookup ??= graph.account().catch(error => {
    accountLookup = undefined
    throw error
  })
  const migration = createOneDriveMigration(graph, client, { profile, account: accountId })
  const backup = createOneDriveBackup(backupGraph, client, profile)
  const libraryId = () => client.call('backupLibraryId')

  return {
    async connect() {
      await oauth.connect()
      accountLookup = undefined
      migration.clear()
    },
    isConnected: () => oauth.isConnected(),
    async disconnect() {
      await oauth.disconnect()
      accountLookup = undefined
      migration.clear()
    },
    folders: (parent?: unknown) => migration.folders(parent === undefined ? undefined : driveItemId(parent)),
    preview: (folder: unknown) => migration.preview(driveItemId(folder)),
    scanProgress: migration.scanProgress,
    copyProgress: migration.copyProgress,
    copyLocally: migration.copyLocally,
    resumeCopy: migration.resumeCopy,
    endCopy: migration.endCopy,
    async status() {
      if (!await oauth.isConnected()) return { current: null, history: [] }
      return migration.status()
    },
    async backupStatus() {
      return await oauth.isConnected('backup') ? backup.status(await accountId(), await libraryId()) : null
    },
    backupRunning: backup.running,
    pauseBackup: backup.pause,
    async backup(resume = false) {
      const account = await oauth.isConnected() ? await accountId() : undefined
      if (!await oauth.isConnected('backup')) {
        if (resume) throw new Error('Authorize OneDrive backup before resuming.')
        await oauth.connect('backup', async token => {
          if (account && await createOneDriveGraph(fetcher, () => token).account() !== account) {
            throw new Error('Select the same Microsoft account to authorize this OneDrive backup.')
          }
        })
        accountLookup = undefined
        migration.clear()
      }
      return backup.start(await accountId(), await libraryId(), resume)
    },
  }
}


export function createDesktopPlugin(host: OfficialPluginHost): OfficialDesktopPlugin {
  const service = createOneDrivePlugin({
    ...host,
    clientId: process.env.PASSALIBRE_ONEDRIVE_CLIENT_ID?.trim() || '1931b802-8635-41de-887f-cc6638229884',
  })
  let busy = false
  async function run<T>(task: () => Promise<T>, duringBackup = false) {
    if (busy || (!duringBackup && service.backupRunning())) throw new Error('Wait for the current OneDrive action to finish.')
    busy = true
    try { return await task() } finally { busy = false }
  }
  const actions = new Map<string, { arity: number; run: (...args: unknown[]) => unknown }>([
    ['connect', { arity: 0, run: () => run(service.connect) }],
    ['isConnected', { arity: 0, run: service.isConnected }],
    ['status', { arity: 0, run: service.status }],
    ['folders', { arity: 1, run: parent => run(() => service.folders(parent), true) }],
    ['preview', { arity: 1, run: folder => run(() => service.preview(folder)) }],
    ['scanProgress', { arity: 0, run: service.scanProgress }],
    ['copyProgress', { arity: 0, run: service.copyProgress }],
    ['copyLocally', { arity: 1, run: token => {
      if (typeof token !== 'string' || !bookIdPattern.test(token)) throw new Error('Review the library merge again.')
      return run(() => service.copyLocally(token))
    } }],
    ['endCopy', { arity: 0, run: () => run(service.endCopy) }],
    ['resumeCopy', { arity: 0, run: () => run(service.resumeCopy) }],
    ['backup', { arity: 0, run: () => run(() => service.backup()) }],
    ['resumeBackup', { arity: 0, run: () => run(() => service.backup(true)) }],
    ['pauseBackup', { arity: 0, run: service.pauseBackup }],
    ['backupStatus', { arity: 0, run: service.backupStatus }],
    ['disconnect', { arity: 0, run: () => run(service.disconnect) }],
  ])
  return {
    isBusy: () => busy || service.backupRunning(),
    call(action, args) {
      const entry = actions.get(action)
      if (!entry || args.length !== entry.arity) throw new Error('Invalid OneDrive action.')
      return entry.run(...args)
    },
  }
}
