import type { LibraryClient } from './library-client.js'
import { createOneDriveCredentialStore } from './onedrive-credentials.js'
import { createOneDriveOAuth } from './onedrive-oauth.js'
import { createOneDriveGraph, driveItemId } from './onedrive-graph.js'
import { createOneDriveMigration } from './onedrive-migration.js'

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
  const backup = createOneDriveMigration(backupGraph, client)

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
    async backup() {
      const account = await oauth.isConnected() ? await accountId() : undefined
      if (!await oauth.isConnected('backup')) {
        await oauth.connect('backup', async token => {
          if (account && await createOneDriveGraph(fetcher, () => token).account() !== account) {
            throw new Error('Select the same Microsoft account to authorize this OneDrive backup.')
          }
        })
        migration.clear()
      }
      const result = await backup.backupLocal()
      return { name: result.folder, files: result.files }
    },
  }
}
