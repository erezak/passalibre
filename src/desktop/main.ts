import { groupingPlugin, isBuiltInLibraryGroup, isLibraryGroup } from '../shared/library-grouping.js'
import { resolvePluginRedirect } from './plugin-network.js'
import { officialPluginRuntimes } from './official-plugin-catalog.js'
import type { CoverProviderFactory, CoverProviderRegistration } from '../shared/cover-download.js'
import type { OfficialDesktopPlugin, OfficialDesktopModule, OfficialPluginHost } from './official-plugin-runtime.js'
import { randomUUID } from 'node:crypto'
import { appendFile, lstat, readFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, safeStorage, session, shell } from 'electron'
import { createCommunityPlugins, deliverCommunityEvent } from './community-plugins.js'
import { CoverCache } from './cover-cache.js'
import { fetchCoverRedirect } from './cover-download.js'
import { createReadingServices, readingServiceBook } from './reading-services.js'
import { LibraryClient } from './library-client.js'
import type * as BooklaneProgress from './plugins/booklane-progress.js'
import { booklaneProgressExtension, booklaneProgressFormat, booklaneProgressVersion, parseBooklaneProgress } from '../shared/booklane-progress.js'
import type { createBooklaneLibrarySync } from './plugins/booklane-library-sync.js'
import type { createAndroidFolderSync } from './plugins/android-folder-sync.js'
import { hardcoverOAuthScheme } from '../shared/included-plugins.js'
import { isOfficialPluginId, isOfficialThemePluginId, type OfficialPluginId } from '../shared/official-plugins.js'
import { createOfficialPluginStore } from './official-plugin-store.js'
import { resolveAdbTool, usbDevice } from './android-tools.js'
import { createMetadataNetwork } from './network-settings.js'
import { convertBookToPdf } from './pdf-conversion.js'
import { saveBookCopy, saveUpdatedEpub } from './save-book-copy.js'
import { exportSelectedBooks } from './book-export.js'
import { bookCopyFilename } from '../library/book-storage.js'
import { bookIdPattern, bookPageSize, isBookFormat, parseBookEditRequest, parseBookExportRequest, parseBookFilterOptionRequest, parseBookFilters, parseBookFormatSelection, parseBookMetadata, parseBookPageRequest, parseReadingShelfRequest, parseReadingStatusRequest, parseSeriesOrderEntries, parseSeriesOrderName, parseTrashIds, type ImportResult } from '../shared/contracts.js'
import type { ReadingEvent } from '../shared/reading-service.js'
import { parseMetadataLookupRequest, parseOpenLibraryId } from '../shared/metadata-lookup.js'
import { parseEpubChapterIndex, parseEpubPercentage } from '../shared/epub-reader.js'
import { parsePortableWorkspace, portableWorkspaceFile, portableWorkspaceLimit } from '../shared/library-backup.js'
import { parseBulkMetadataChange } from '../shared/bulk-metadata.js'
import { rendererScheme, rendererUrl, serveRenderer } from './renderer-protocol.js'
import { serveTheme, themeScheme } from './theme-protocol.js'

const appName = 'Passalibre'
const appIcon = join(app.getAppPath(), 'resources/branding/icon.png')

protocol.registerSchemesAsPrivileged([
  { scheme: rendererScheme, privileges: { standard: true, secure: true, corsEnabled: true, supportFetchAPI: true } },
  { scheme: themeScheme, privileges: { standard: true, secure: true } },
  { scheme: 'passalibre-cover', privileges: { standard: true, secure: true } },
])

let window: BrowserWindow | null = null
let library: LibraryClient | undefined
let libraryFolder: string
let importing = false
let acceptHardcoverCallback: ((url: string) => boolean) | undefined

function openHardcoverCallback(url: string) {
  if (acceptHardcoverCallback?.(url)) {
    if (window?.isMinimized()) window.restore()
    window?.focus()
  }
}

function useHardcoverCustomCallback() {
  if (!app.isPackaged || customProfile || process.platform === 'linux') return false
  if (process.platform === 'win32' && !app.isDefaultProtocolClient(hardcoverOAuthScheme)) {
    app.setAsDefaultProtocolClient(hardcoverOAuthScheme)
  }
  return app.isDefaultProtocolClient(hardcoverOAuthScheme)
}

function log(message: string) {
  const file = join(app.getPath('userData'), 'application.log')
  void appendFile(file, `${new Date().toISOString()} ${message}\n`).catch(() => {})
}

function createWindow() {
  window = new BrowserWindow({
    title: appName,
    width: 1360,
    height: 900,
    minWidth: 720,
    minHeight: 540,
    backgroundColor: '#f5f2eb',
    icon: appIcon,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', event => event.preventDefault())
  window.webContents.on('will-attach-webview', event => event.preventDefault())
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, respond) => respond(false))
  window.webContents.session.setPermissionCheckHandler(() => false)
  window.on('closed', () => { window = null })
  window.webContents.on('preload-error', (_event, _file, error) => log(`Preload failed. ${error.message}`))
  window.webContents.on('console-message', details => {
    if (details.level === 'error') log(`Workspace error. ${details.message}`)
  })
  window.webContents.on('render-process-gone', (_event, details) => log(`Renderer stopped. ${details.reason}`))
  void window.loadURL(rendererUrl).catch(error => {
    log(`Could not load the workspace. ${error.message}`)
    if (window && !window.isDestroyed()) {
      dialog.showErrorBox('Passalibre could not start', 'The workspace could not be loaded. Rebuild Passalibre and try again.')
    }
  })
}

function requireSecureCredentialCiphertext(bytes: Buffer) {
  if (process.platform !== 'linux') return bytes
  const prefix = bytes.toString('latin1', 0, 3)
  // Electron's Linux async backend can use Chromium's hardcoded v10 key.
  if (prefix !== 'v11' && prefix !== 'v12') throw new Error('A Linux keyring is needed to save your sign-in.')
  return bytes
}

function registerHandlers(client: LibraryClient) {
  const covers = new CoverCache()
  const workspaceSession = session.defaultSession
  const providerSession = session.fromPartition('passalibre-metadata', { cache: false })
  const clientId = process.env.PASSALIBRE_HARDCOVER_CLIENT_ID?.trim() || 'ec2ecdb3-c3b7-4f93-afdd-5420eee08b57'
  const profile = app.getPath('userData')
  const pluginStore = createOfficialPluginStore(profile, (input, init) => providerSession.fetch(String(input), {
    ...init, bypassCustomProtocolHandlers: true, referrerPolicy: 'no-referrer',
  }))
  let enabledPlugins = new Set<OfficialPluginId>()
  let hasOfficialThemes = false
  let pluginOperations = 0
  let changingPlugins = false
  let adbTool: string | undefined
  let folderSync: ReturnType<typeof createAndroidFolderSync> | undefined
  let booklaneSync: ReturnType<typeof createBooklaneLibrarySync> | undefined

  function pluginId(value: unknown): OfficialPluginId {
    if (isOfficialPluginId(value)) return value
    throw new Error('Unknown official plugin.')
  }
  function requirePlugin(id: OfficialPluginId) {
    if (!enabledPlugins.has(id)) throw new Error('Install and enable this plugin in Settings.')
  }
  function selectedAdbTool() {
    if (!adbTool) throw new Error('Choose the Android Platform-Tools adb executable first.')
    return adbTool
  }
  async function getFolderSync() {
    const module = await pluginStore.load<{ createAndroidFolderSync: typeof createAndroidFolderSync }>(
      'android-folder-sync', 'android-folder-sync.js')
    return folderSync ??= module.createAndroidFolderSync(client, selectedAdbTool)
  }
  async function getBooklaneSync() {
    const module = await pluginStore.load<{ createBooklaneLibrarySync: typeof createBooklaneLibrarySync }>(
      'booklane', 'booklane-library-sync.js')
    return booklaneSync ??= module.createBooklaneLibrarySync(client, selectedAdbTool)
  }
  const getBooklaneProgress = () => pluginStore.load<typeof BooklaneProgress>('booklane', 'booklane-progress.js')
  const encrypt = async (plaintext: string) => requireSecureCredentialCiphertext(await safeStorage.encryptStringAsync(plaintext))
  const network = createMetadataNetwork(profile, providerSession, undefined, {
    sessions: [workspaceSession],
    setRuntimeProxy: config => app.setProxy(config),
    async hardcover(fetcher) {
      if (!/^[a-zA-Z0-9._~-]{1,128}$/.test(clientId)) throw new Error('Hardcover browser sign-in is unavailable.')
      const [{ createHardcoverCredentialStore }, { createHardcoverOAuth }, { createHardcoverPlugin, createHardcoverCoverProvider }] = await Promise.all([
        pluginStore.load<typeof import('./plugins/hardcover-credentials.js')>('hardcover', 'hardcover-credentials.js'),
        pluginStore.load<typeof import('./plugins/hardcover-oauth.js')>('hardcover', 'hardcover-oauth.js'),
        pluginStore.load<typeof import('./plugins/hardcover.js')>('hardcover', 'hardcover.js'),
      ])
      const store = createHardcoverCredentialStore(profile, {
        encrypt,
        async decrypt(bytes) {
          const decrypted = await safeStorage.decryptStringAsync(requireSecureCredentialCiphertext(bytes))
          return decrypted.result
        },
      })
      const oauth = createHardcoverOAuth({ clientId, fetcher, openExternal: url => shell.openExternal(url), store })
      const lookup = createHardcoverPlugin(fetcher, 1500)
      return {
        oauth,
        lookup,
        covers: createHardcoverCoverProvider(lookup, async () => {
          const credential = await oauth.getCredential()
          return credential?.()
        }),
        useCustomCallback: useHardcoverCustomCallback,
        async checkStorage() {
          try {
            await encrypt('Passalibre credential storage check')
          } catch {
            throw new Error(process.platform === 'linux'
              ? 'Configure and unlock a desktop keyring before signing in to Hardcover.'
              : 'Unlock your system credential store before signing in to Hardcover.')
          }
        },
      }
    },
    fetchCoverRedirect: (url, init) => fetchCoverRedirect(providerSession, url, init),
  })
  protocol.handle(rendererScheme, serveRenderer(join(__dirname, '../../renderer'), async (id, version) => {
    if (!isOfficialPluginId(id) || !enabledPlugins.has(id) || changingPlugins) return undefined
    return pluginStore.readRenderer(id, version)
  }))
  const pluginInstances = new Map<OfficialPluginId, Promise<OfficialDesktopPlugin>>()
  const pluginHost: Omit<OfficialPluginHost, 'bookFields'> = {
    profile, client,
    async fetcher(input, init) {
      await network.ready
      if (!network.isConfigured()) throw new Error('Check your network settings before using this plugin.')
      return providerSession.fetch(String(input), {
        ...init, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', bypassCustomProtocolHandlers: true,
      })
    },
    openExternal: url => shell.openExternal(url),
    resolveRedirect(url, authorization) {
      if (!network.isConfigured()) throw new Error('Check your network settings before using this plugin.')
      return resolvePluginRedirect(providerSession, url, authorization)
    },
    encryption: {
      encrypt,
      async decrypt(bytes) {
        return (await safeStorage.decryptStringAsync(requireSecureCredentialCiphertext(bytes))).result
      },
    },
  }
  function getDesktopPlugin(id: OfficialPluginId) {
    const runtime = officialPluginRuntimes[id]
    if (!runtime?.desktop) throw new Error('This plugin has no workspace actions.')
    let instance = pluginInstances.get(id)
    if (!instance) {
      const host: OfficialPluginHost = {
        ...pluginHost,
        health: {
          publish: (bookId, finding) => client.call('setPluginBookFields', bookId, id,
            { 'library-health': finding ? JSON.stringify(finding) : null }),
        },
        bookFields: {
          read: bookId => client.call('getPluginBookFields', bookId, id),
          write: (bookId, values) => client.call('setPluginBookFields', bookId, id, values),
        },
      }
      instance = pluginStore.load<OfficialDesktopModule>(id, runtime.desktop)
        .then(module => module.createDesktopPlugin(id === 'hardcover' ? {
          ...host,
          hardcoverBackground: {
            authorized: network.isHardcoverReadingAuthorized,
            remote: network.hardcoverLibraryService,
            async inventory() {
              const rows = []
              for (let offset = 0; ; offset += bookPageSize) {
                const page = await client.call('pluginBookInventory', offset, id)
                rows.push(...page)
                if (page.length < bookPageSize) return rows
              }
            },
            fields: host.bookFields.write,
            create: metadata => client.call('createBook', metadata),
            async current(book) {
              const current = await client.call('bookDetails', book.id)
              return !!current && current.lastModified === book.lastModified &&
                current.readingStatus === book.readingStatus && current.lastReadAt === book.lastReadAt
            },
            async apply(book, status) {
              const updated = await client.call('setReadingStatus', book.id, status, {
                status: book.readingStatus ?? null, lastReadAt: book.lastReadAt, lastModified: book.lastModified,
              })
              emitReadingEvent({ kind: 'status-changed', source: id,
                previousStatus: book.readingStatus ?? null, book: readingServiceBook(updated) })
            },
          },
        } : host))
        .catch(error => { pluginInstances.delete(id); throw error })
      pluginInstances.set(id, instance)
    }
    return instance
  }
  function startHardcover() {
    if (enabledPlugins.has('hardcover')) {
      void getDesktopPlugin('hardcover').then(plugin => {
        if (enabledPlugins.has('hardcover') && !changingPlugins) plugin.start?.()
      }).catch(() => log('Could not start Hardcover sync.'))
    }
  }
  const workerFile = app.isPackaged
    ? join(process.resourcesPath, 'app.asar.unpacked', 'dist', 'desktop', 'desktop', 'community-worker.js')
    : join(__dirname, 'community-worker.js')
  const community = createCommunityPlugins(profile, async (endpoint, body, signal) => {
    await network.ready
    const route = await providerSession.resolveProxy(endpoint)
    if (!network.isConfigured() || route !== 'DIRECT') {
      throw new Error('Community adapters require a direct connection permitted by your proxy settings.')
    }
    await deliverCommunityEvent(endpoint, body, signal)
  }, workerFile, (id, bookId, field, value) => client.call('setPluginBookFields', bookId, id, { [field]: value }))
  const hasReadingSubscribers = () => community.hasSubscribers() || readingServices.hasEventSubscribers()
  function emitReadingEvent(event: ReadingEvent) {
    void readingServices.emit(event)
    void community.emit(event).catch(() => log('Could not dispatch a community reading event.'))
  }
  async function refreshPlugins() {
    const states = await pluginStore.list()
    const enabled = states.filter(state => state.enabled && !state.updateAvailable).map(state => state.id)
    enabledPlugins = new Set(enabled)
    const themes = enabled.filter(isOfficialThemePluginId)
    if (themes.length || hasOfficialThemes) {
      await client.call('setOfficialThemes', await Promise.all(themes.map(id => pluginStore.loadTheme(id))))
      hasOfficialThemes = themes.length > 0
    }
    return states
  }
  const readingServices = createReadingServices(new Map([
    ['hardcover', { enabled: () => enabledPlugins.has('hardcover'), load: network.hardcoverReadingService }],
  ]), id => client.call('bookDetails', id))

  async function changePlugins(change: () => Promise<unknown>) {
    readingServices.invalidate()
    if (changingPlugins || pluginOperations) throw new Error('Wait for the current plugin action to finish.')
    changingPlugins = true
    try {
      if ((await pluginInstances.get('onedrive'))?.isBusy?.()) throw new Error('Wait for the OneDrive operation to finish.')
      await (await pluginInstances.get('hardcover'))?.stop?.()
      await change()
      await refreshPlugins()
      for (const id of pluginInstances.keys()) if (!enabledPlugins.has(id)) pluginInstances.delete(id)
      if (!enabledPlugins.has('hardcover')) network.resetHardcover()
      if (!enabledPlugins.has('android-folder-sync')) folderSync = undefined
      if (!enabledPlugins.has('booklane')) {
        booklaneSync?.discard()
        booklaneSync = undefined
      }
    } finally {
      changingPlugins = false
      startHardcover()
    }
  }
  acceptHardcoverCallback = network.acceptHardcoverCallback
  const remoteRequests = { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }
  for (const target of [workspaceSession, providerSession]) {
    target.webRequest.onBeforeRequest(remoteRequests, (_details, callback) => callback({ cancel: !network.isConfigured() }))
  }
  let coverSearch: { id: string; token: string; revision: number; expires: number; images: Uint8Array[] } | undefined
  function handle(channel: string, action: (...args: unknown[]) => unknown) {
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      const frame = event.senderFrame
      if (!window || event.sender !== window.webContents || !frame || frame.parent || frame.url !== rendererUrl) {
        throw new Error('Unexpected IPC sender.')
      }
      return action(...args)
    })
  }
  function handlePlugin(channel: string, ids: OfficialPluginId | OfficialPluginId[],
    action: (...args: unknown[]) => unknown) {
    handle(channel, async (...args) => {
      if (changingPlugins) throw new Error('Wait for the plugin settings change to finish.')
      if (Array.isArray(ids)) {
        if (!ids.some(id => enabledPlugins.has(id))) throw new Error('Install and enable a device plugin in Settings.')
      } else requirePlugin(ids)
      pluginOperations++
      try {
        return await action(...args)
      } finally {
        pluginOperations--
      }
    })
  }
  function communityId(id: unknown) {
    if (typeof id !== 'string' || !/^community:[0-9a-f]{64}:[a-z0-9][a-z0-9.-]{0,63}$/.test(id)) {
      throw new Error('Invalid community plugin ID.')
    }
    return id
  }
  handle('official-plugin-call', async (rawId, action, args) => {
    if (changingPlugins) throw new Error('Wait for the plugin settings change to finish.')
    const id = pluginId(rawId)
    requirePlugin(id)
    if (typeof action !== 'string' || !/^[a-zA-Z][a-zA-Z0-9]{0,47}$/.test(action) ||
        !Array.isArray(args) || args.length > 8 ||
        args.some(value => value !== undefined && (typeof value !== 'string' || value.length > 1024))) {
      throw new Error('Invalid plugin request.')
    }
    pluginOperations++
    try {
      return await (await getDesktopPlugin(id)).call(action, args)
    } finally {
      pluginOperations--
    }
  })
  handle('community-plugins', () => community.list())
  handle('set-community-plugins-enabled', enabled => {
    if (typeof enabled !== 'boolean') throw new Error('Invalid community plugin setting.')
    return community.setGlobal(enabled)
  })
  handle('install-community-plugin', () => withFilePicker(async owner => {
    const { canceled, filePaths: [file] } = await dialog.showOpenDialog(owner, {
      title: 'Install community plugin', properties: ['openFile'],
      filters: [{ name: 'Passalibre plugins', extensions: ['json'] }],
    })
    if (!canceled && file) await community.install(file)
  }))
  handle('set-community-plugin-enabled', (id, revision, enabled) => {
    if (typeof revision !== 'string' || !/^[0-9a-f]{64}$/.test(revision) || typeof enabled !== 'boolean') {
      throw new Error('Invalid community plugin setting.')
    }
    return community.setPlugin(communityId(id), revision, enabled)
  })
  handle('remove-community-plugin', id => community.remove(communityId(id)))
  handle('official-plugins', () => pluginStore.list())
  handle('install-official-plugin', id => changePlugins(async () => {
    const key = pluginId(id)
    if (key === 'hardcover' || key === 'google-books') {
      await pluginStore.installBundled(key, await readFile(join(__dirname, 'bundled-plugin-packages', key + '.json')))
      return
    }
    await network.ready
    if (!network.isConfigured()) throw new Error('Check and save your proxy settings before downloading plugins.')
    await pluginStore.install(key)
  }))
  handle('set-official-plugin-enabled', (id, enabled) => {
    if (typeof enabled !== 'boolean') throw new Error('Invalid plugin setting.')
    return changePlugins(() => pluginStore.setEnabled(pluginId(id), enabled))
  })
  handle('remove-official-plugin', id => changePlugins(() => pluginStore.remove(pluginId(id))))
  handle('install-official-plugin-file', async () => {
    let installed = false
    await changePlugins(() => withFilePicker(async owner => {
      const { canceled, filePaths: [file] } = await dialog.showOpenDialog(owner, {
        title: 'Install official plugin', properties: ['openFile'], filters: [{ name: 'Passalibre plugins', extensions: ['json'] }],
      })
      if (canceled || !file) return
      await pluginStore.installFile(file)
      installed = true
    }))
    return installed
  })
  handle('workspace', () => client.call('workspace'))
  handle('book-page', async (query, offset, sort, filters, group) => {
    const request = parseBookPageRequest(query, offset, sort)
    if (group !== undefined && !isLibraryGroup(group)) throw new Error('Invalid book grouping.')
    const plugin = typeof group === 'string' ? groupingPlugin(group) : undefined
    let contribution
    if (isOfficialPluginId(plugin)) {
      const state = await pluginStore.status(plugin)
      if (state.enabled && !state.updateAvailable) contribution = state.groupBy
    } else if (plugin) {
      const settings = await community.list()
      if (settings.enabled) contribution = settings.plugins.find(item => item.id === plugin && item.enabled)?.groupBy
    }
    const catalogGroup = isBuiltInLibraryGroup(group) ? group
      : plugin && contribution ? 'field' in contribution ? { pluginId: plugin, field: contribution.field }
        : { identifier: contribution.identifier } : undefined
    return client.call('bookPage', request.query, request.offset, request.sort, parseBookFilters(filters), catalogGroup)
  })
  handle('book-filter-options', (field, query) => {
    const request = parseBookFilterOptionRequest(field, query)
    return client.call('bookFilterOptions', request.field, request.query)
  })
  handle('health-status', () => client.call('healthStatus'))
  handle('health-scan', () => client.call('scanHealth'))
  handle('health-report', () => client.call('healthReport', [...enabledPlugins]))
  handle('health-dismiss', (key, dismissed) => {
    if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key) || typeof dismissed !== 'boolean') throw new Error('Invalid health finding.')
    return client.call('dismissHealth', key, dismissed)
  })
  handle('series-order', name => client.call('seriesOrder', parseSeriesOrderName(name)))
  handle('save-series-order', (name, entries) =>
    client.call('saveSeriesOrder', parseSeriesOrderName(name), parseSeriesOrderEntries(entries)))
  handle('reading-shelf', (shelf, offset, legacyIds) => {
    const request = parseReadingShelfRequest(shelf, offset, legacyIds)
    return client.call('readingShelf', request.shelf, request.offset, request.legacyIds)
  })
  handle('set-reading-status', async (id, status) => {
    const request = parseReadingStatusRequest(id, status)
    const previous = hasReadingSubscribers() ? await client.call('bookDetails', request.id) : null
    const updated = await client.call('setReadingStatus', request.id, request.status)
    if (previous && previous.readingStatus !== updated.readingStatus) emitReadingEvent({
      kind: 'status-changed', source: 'local', previousStatus: previous.readingStatus ?? null, book: readingServiceBook(updated),
    })
    return updated
  })
  handle('record-reading-open', async id => {
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    const previous = hasReadingSubscribers() ? await client.call('bookDetails', id) : null
    await client.call('recordReadingOpen', id)
    if (previous?.formats.includes('epub')) {
      const updated = await client.call('bookDetails', id)
      if (updated?.formats.includes('epub')) emitReadingEvent({
        kind: 'book-opened', source: 'local', previousStatus: previous.readingStatus ?? null, book: readingServiceBook(updated),
      })
    }
  })
  handle('preview-reading-sync', async (service, id) => {
    const key = pluginId(service)
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    if (changingPlugins) throw new Error('Wait for the plugin settings change to finish.')
    pluginOperations++
    try { return await readingServices.preview(key, id) } finally { pluginOperations-- }
  })
  handle('apply-reading-sync', async (service, token, direction) => {
    const key = pluginId(service)
    if (typeof token !== 'string' || !bookIdPattern.test(token) || (direction !== 'push' && direction !== 'pull')) {
      throw new Error('Invalid reading sync request.')
    }
    if (changingPlugins) throw new Error('Wait for the plugin settings change to finish.')
    pluginOperations++
    try {
      const { book, status } = await readingServices.apply(key, token, direction)
      if (direction === 'push' || status === (book.readingStatus ?? null)) return null
      const updated = await client.call('setReadingStatus', book.id, status, {
        status: book.readingStatus ?? null, lastReadAt: book.lastReadAt, lastModified: book.lastModified,
      })
      emitReadingEvent({ kind: 'status-changed', source: key,
        previousStatus: book.readingStatus ?? null, book: readingServiceBook(updated) })
      return updated
    } finally {
      pluginOperations--
    }
  })
  handle('trash-page', offset => client.call('trashPage', parseBookPageRequest('', offset).offset))
  handle('merge-books', (keepId, duplicateId) => {
    if (typeof keepId !== 'string' || typeof duplicateId !== 'string' ||
        !bookIdPattern.test(keepId) || !bookIdPattern.test(duplicateId) || keepId === duplicateId) {
      throw new Error('Select two different books to merge.')
    }
    return client.call('mergeBooks', keepId, duplicateId)
  })
  handle('move-books-to-trash', ids => client.call('moveBooksToTrash', parseTrashIds(ids)))
  handle('restore-books', ids => client.call('restoreBooks', parseTrashIds(ids)))
  handle('move-book-formats-to-trash', (id, formats) => {
    const choice = parseBookFormatSelection(id, formats)
    return client.call('moveBookFormatsToTrash', choice.id, choice.formats)
  })
  handle('restore-book-formats', (id, formats) => {
    const choice = parseBookFormatSelection(id, formats)
    return client.call('restoreBookFormats', choice.id, choice.formats)
  })
  handle('book-details', id => {
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    return client.call('bookDetails', id)
  })
  handle('edit-book', (id, metadata) => {
    const request = parseBookEditRequest(id, metadata)
    return client.call('editBook', request.id, request.metadata)
  })
  handle('edit-books', (ids, change) => client.call('editBooks', parseTrashIds(ids), parseBulkMetadataChange(change)))
  handle('lookup-book-metadata', request => network.lookupBookMetadata(parseMetadataLookupRequest(request)))
  handlePlugin('is-hardcover-reading-authorized', 'hardcover', () => network.isHardcoverReadingAuthorized())
  handlePlugin('is-metadata-plugin-connected', 'hardcover', id => network.isMetadataPluginConnected(id))
  handlePlugin('connect-metadata-plugin-with-browser', 'hardcover', async (id, authorizeReading) => {
    if (authorizeReading !== undefined && typeof authorizeReading !== 'boolean') throw new Error('Invalid authorization request.')
    readingServices.invalidate()
    try {
      await (await pluginInstances.get('hardcover'))?.stop?.()
      await network.connectMetadataPluginWithBrowser(id, authorizeReading)
    } finally {
      startHardcover()
    }
  })
  handlePlugin('cancel-metadata-plugin-sign-in', 'hardcover', id => network.cancelMetadataPluginSignIn(id))
  handlePlugin('disconnect-metadata-plugin', 'hardcover', async id => {
    readingServices.invalidate()
    try {
      await (await pluginInstances.get('hardcover'))?.stop?.()
      await network.disconnectMetadataPlugin(id)
    } finally {
      startHardcover()
    }
  })
  handlePlugin('lookup-plugin-metadata', 'hardcover', (id, request) => network.lookupPluginMetadata(id, parseMetadataLookupRequest(request)))
  handle('load-metadata-match', id => network.loadMetadataMatch(parseOpenLibraryId(id)))
  handle('get-network-proxy', () => network.getNetworkProxy())
  handle('set-network-proxy', value => {
    community.cancelDeliveries()
    return network.setNetworkProxy(value)
  })
  handle('test-metadata-connection', () => network.testMetadataConnection())
  handle('create-book', metadata => client.call('createBook', parseBookMetadata(metadata)))
  handle('set-theme', id => {
    if (typeof id !== 'string' || id.length > 80) throw new Error('Invalid theme ID.')
    return client.call('setTheme', id)
  })
  async function withFilePicker<T>(pick: (owner: BrowserWindow) => Promise<T>) {
    if (importing || !window) throw new Error('Another file picker or import is already running.')
    importing = true
    try {
      return await pick(window)
    } finally {
      importing = false
    }
  }
  async function reportImport(operation: Promise<ImportResult>) {
    const result = await operation
    log(`Import completed. Imported ${result.imported.length}, already in library ${result.existing.length}, rejected ${result.failures.length}.`)
    return result
  }
  const booklaneProgressFilters = [{ name: 'Booklane reading progress', extensions: [booklaneProgressExtension] }]
  handlePlugin('discover-booklane', 'booklane', async () => (await getBooklaneSync()).discover())
  handlePlugin('begin-booklane-wifi', 'booklane', async (host, port) => {
    if (typeof host !== 'string' || typeof port !== 'number') throw new Error('Enter the phone address and port.')
    return (await getBooklaneSync()).beginWifi(host, port)
  })
  handlePlugin('poll-booklane-wifi', 'booklane', async handle => {
    if (typeof handle !== 'string' || handle.length > 64) throw new Error('Start Wi-Fi pairing again.')
    return (await getBooklaneSync()).pollWifi(handle)
  })
  handlePlugin('end-booklane-wifi', 'booklane', async () => { await booklaneSync?.endWifi() })
  handlePlugin('preview-booklane-sync', 'booklane', async (serial, code, ids, positions) => {
    if (typeof serial !== 'string' || typeof code !== 'string') throw new Error('Choose an Android device and enter its pairing code.')
    return (await getBooklaneSync()).preview(serial, code, ids === undefined ? undefined : parseTrashIds(ids), positions)
  })
  handlePlugin('booklane-sync-activity', 'booklane', () => booklaneSync?.activity?.() ?? null)
  handlePlugin('control-booklane-sync', 'booklane', action => {
    if (action !== 'pause' && action !== 'resume' && action !== 'stop') throw new Error('Invalid Booklane sync action.')
    booklaneSync?.control(action)
  })
  handlePlugin('apply-booklane-sync', 'booklane', async (token, choices, copies) => {
    const owner = window?.webContents
    const sync = booklaneSync
    if (!owner || !sync) throw new Error('Preview the library sync again.')
    let abandoned = false
    function stop() {
      abandoned = true
      sync?.control('stop')
    }
    function navigating(details: { isMainFrame: boolean; isSameDocument: boolean }) {
      if (details.isMainFrame && !details.isSameDocument) stop()
    }
    owner.on('did-start-navigation', navigating)
    owner.once('render-process-gone', stop)
    owner.once('destroyed', stop)
    try {
      return await sync.apply(token, choices, copies)
    } finally {
      owner.removeListener('did-start-navigation', navigating)
      owner.removeListener('render-process-gone', stop)
      owner.removeListener('destroyed', stop)
      if (abandoned) await sync.endWifi()
    }
  })
  handlePlugin('discard-booklane-sync', 'booklane', token => {
    if (typeof token === 'string') booklaneSync?.discard(token)
  })
  handlePlugin('open-booklane-progress', 'booklane', () => withFilePicker(async owner => {
    const { canceled, filePaths: [file] } = await dialog.showOpenDialog(owner, {
      title: 'Open Booklane reading progress', filters: booklaneProgressFilters, properties: ['openFile'],
    })
    return canceled || !file ? null : (await getBooklaneProgress()).previewBooklaneProgress(client, file)
  }))
  const parseProgressPositions = (positions: unknown, version = booklaneProgressVersion) =>
    parseBooklaneProgress({ format: booklaneProgressFormat, version, positions })
  handlePlugin('recheck-booklane-progress', 'booklane', async positions => (await getBooklaneProgress()).matchBooklaneProgress(client, parseProgressPositions(positions)))
  handlePlugin('export-booklane-progress', 'booklane', positions => withFilePicker(async owner => {
    const parsed = parseProgressPositions(positions, 1)
    const { matchBooklaneProgress, writeBooklaneProgress } = await getBooklaneProgress()
    const { matches, unmatched } = await matchBooklaneProgress(client, parsed, true)
    if (!matches.length) return { saved: 0, skipped: unmatched }
    const { canceled, filePath } = await dialog.showSaveDialog(owner, {
      title: 'Export Booklane reading progress', filters: booklaneProgressFilters,
      defaultPath: `reading-progress.${booklaneProgressExtension}`,
    })
    if (canceled || !filePath) return null
    if (extname(filePath).toLowerCase() !== `.${booklaneProgressExtension}`) {
      throw new Error(`Use the .${booklaneProgressExtension} extension.`)
    }
    await writeBooklaneProgress(matches.map(({ source }) => source), filePath, libraryFolder)
    return { saved: matches.length, skipped: unmatched }
  }))
  handlePlugin('choose-android-sync-tool', ['android-folder-sync', 'booklane'], () => withFilePicker(async owner => {
    const { canceled, filePaths: [file] } = await dialog.showOpenDialog(owner, {
      title: 'Choose adb from Android SDK Platform-Tools',
      properties: ['openFile'],
      ...(process.platform === 'win32' ? { filters: [{ name: 'Executables', extensions: ['exe'] }] } : {}),
    })
    if (canceled || !file) return null
    if (pluginOperations !== 1) throw new Error('Wait for current plugin actions before changing Android Platform-Tools.')
    const executable = await resolveAdbTool(file)
    if (pluginOperations !== 1) throw new Error('Wait for current plugin actions before changing Android Platform-Tools.')
    adbTool = executable
    folderSync = undefined
    booklaneSync?.discard()
    return file
  }))
  handlePlugin('android-sync-devices', ['android-folder-sync', 'booklane'], async () => {
    if (enabledPlugins.has('android-folder-sync')) return (await getFolderSync()).devices()
    const device = await usbDevice(selectedAdbTool())
    return device ? [{ serial: device.serial, label: device.label }] : []
  })
  handlePlugin('preview-android-sync', 'android-folder-sync', async (serial, folder, ids) =>
    (await getFolderSync()).preview(serial, folder, ids === undefined ? undefined : parseTrashIds(ids)))
  handlePlugin('apply-android-sync', 'android-folder-sync', async token => (await getFolderSync()).apply(token))
  let restoredProfile: string | undefined

  async function chooseBackupFolder(owner: BrowserWindow, title: string, createDirectory = false) {
    const result = await dialog.showOpenDialog(owner, {
      title, properties: createDirectory ? ['openDirectory', 'createDirectory'] : ['openDirectory'],
    })
    return result.canceled ? undefined : result.filePaths[0]
  }

  handle('create-library-backup', state => {
    const workspace = parsePortableWorkspace(state)
    return withFilePicker(async owner => {
      const parent = await chooseBackupFolder(owner, 'Choose a destination for your library backup', true)
      return parent ? client.call('createLibraryBackup', parent, workspace) : null
    })
  })
  handle('restore-library-backup', () => withFilePicker(async owner => {
    const source = await chooseBackupFolder(owner, 'Select a Passalibre backup folder')
    if (!source) return null
    const parent = await chooseBackupFolder(owner, 'Choose a location for the restored library', true)
    if (!parent) return null
    restoredProfile = await client.call('restoreLibraryBackup', source, parent)
    return restoredProfile
  }))
  handle('restored-workspace', async () => {
    if (!customProfile) return null
    const path = join(profile, portableWorkspaceFile)
    const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return undefined
      throw error
    })
    if (!info) return null
    if (!info.isFile() || info.size > portableWorkspaceLimit) throw new Error('Invalid restored workspace file.')
    return parsePortableWorkspace(JSON.parse(await readFile(path, 'utf8')))
  })
  handle('open-restored-library', () => {
    if (!restoredProfile) throw new Error('Restore a library first.')
    const args = process.argv.slice(1).filter(arg => !arg.startsWith('--user-data-dir='))
    app.relaunch({ args: [...args, `--user-data-dir=${restoredProfile}`] })
    app.quit()
  })

  handle('import-books', async () => (await withFilePicker(async owner => {
    const { canceled, filePaths } = await dialog.showOpenDialog(owner, {
      title: 'Import EPUB books',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'EPUB books', extensions: ['epub'] }],
    })
    return canceled ? null : reportImport(client.call('importBooks', filePaths, true))
  })) ?? { imported: [], existing: [], failures: [] })
  handle('import-folder', recursive => {
    if (typeof recursive !== 'boolean') throw new Error('Invalid folder import option.')
    return withFilePicker(async owner => {
      const { canceled, filePaths } = await dialog.showOpenDialog(owner, {
        title: recursive ? 'Import EPUBs from a folder and its subfolders' : 'Import EPUBs from a folder',
        properties: ['openDirectory'],
      })
      const [folder] = filePaths
      return canceled || !folder ? null : reportImport(client.call('importFolder', folder, recursive, true))
    })
  })
  handle('resolve-import-duplicate', (token, action, id) => {
    if (typeof token !== 'string' || !bookIdPattern.test(token) ||
      (action !== 'attach' && action !== 'replace' && action !== 'keep' && action !== 'skip') ||
      (id !== undefined && (typeof id !== 'string' || !bookIdPattern.test(id)))) {
      throw new Error('Invalid import review choice.')
    }
    return client.call('resolveImportDuplicate', token, action, id)
  })
  handle('discard-import-duplicates', () => client.call('discardImportDuplicates'))
  handle('attach-book-file', id => {
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    return withFilePicker(async owner => {
      const { canceled, filePaths: [file] } = await dialog.showOpenDialog(owner, {
        title: 'Attach a book file',
        properties: ['openFile'],
        filters: [{ name: 'Book files', extensions: ['epub', 'pdf'] }],
      })
      return canceled || !file ? null : client.call('attachBookFile', id, file)
    })
  })
  handle('replace-book-file', (id, format) => {
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    if (!isBookFormat(format)) throw new Error('Unsupported book format.')
    const label = format.toUpperCase()
    return withFilePicker(async owner => {
      const { canceled, filePaths: [file] } = await dialog.showOpenDialog(owner, {
        title: `Choose a replacement ${label}`,
        properties: ['openFile'],
        filters: [{ name: `${label} files`, extensions: [format] }],
      })
      if (canceled || !file) return null
      const { response } = await dialog.showMessageBox(owner, {
        type: 'question',
        title: 'Replace book file',
        message: `Replace the attached ${label} with ${basename(file)}?`,
        detail: 'Your book details and cover will be kept. The previous file will be kept in this book’s library folder.',
        buttons: ['Cancel', `Replace ${label}`],
        cancelId: 0,
        defaultId: 0,
      })
      return response === 1 ? client.call('replaceBookFile', id, format, file) : null
    })
  })
  handle('choose-book-cover', id => {
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    return withFilePicker(async owner => {
      const { canceled, filePaths: [file] } = await dialog.showOpenDialog(owner, {
        title: 'Choose a cover image',
        properties: ['openFile'],
        filters: [{ name: 'Cover images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }],
      })
      return canceled || !file ? null : client.call('setBookCover', id, file)
    })
  })
  handle('remove-book-cover', id => {
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    return client.call('setBookCover', id, null)
  })
  handle('find-book-covers', async id => {
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    const book = await client.call('bookDetails', id)
    if (!book) throw new Error('This book is no longer in the library.')
    const googleBooks: CoverProviderFactory = async readMetadata => {
      const module = await pluginStore.load<typeof import('./plugins/google-books.js')>('google-books', 'google-books.js')
      return module.createCoverProvider(readMetadata)
    }
    const providers: CoverProviderRegistration[] = []
    if (enabledPlugins.has('hardcover')) providers.push({ name: 'Hardcover', load: network.hardcoverCoverProvider })
    if (enabledPlugins.has('google-books')) providers.push({ name: 'Google Books', load: googleBooks })
    const { candidates, unavailable, providerErrors } = await network.findBookCovers(book, providers)
    const token = randomUUID()
    coverSearch = { id, token, revision: book.coverRevision ?? 0, expires: performance.now() + 10 * 60_000,
      images: candidates.map(({ bytes }) => bytes) }
    return {
      token, unavailable, providerErrors,
      candidates: candidates.map(({ source, bytes, mime, width, height }) => ({
        source, preview: `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`, width, height,
      })),
    }
  })
  handle('apply-book-cover', async (id, token, index) => {
    if (!coverSearch || id !== coverSearch.id || token !== coverSearch.token || performance.now() >= coverSearch.expires ||
        typeof index !== 'number' || !Number.isInteger(index) || !coverSearch.images[index]) {
      throw new Error('These cover results are no longer available. Search again.')
    }
    const { id: bookId, revision, images } = coverSearch
    const updated = await client.call('applyDownloadedCover', bookId, images[index], revision)
    if (coverSearch?.token === token) coverSearch = undefined
    return updated
  })
  handle('read-epub-chapter', (id, index) => {
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    return client.call('readEpubChapter', id, parseEpubChapterIndex(index))
  })
  let jumpingToPercentage = false
  handle('read-epub-at-percentage', async (id, percentage, sourceKey) => {
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    if (typeof sourceKey !== 'string' || !/^[a-f0-9]{64}$/.test(sourceKey)) throw new Error('Invalid EPUB source key.')
    const percent = parseEpubPercentage(percentage)
    if (jumpingToPercentage) throw new Error('A percentage jump is already in progress.')
    jumpingToPercentage = true
    try {
      return await client.call('readEpubAtPercentage', id, percent, sourceKey)
    } finally {
      jumpingToPercentage = false
    }
  })
  let converting = false
  handle('convert-book-to-pdf', async id => {
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    if (converting) throw new Error('Another EPUB conversion is in progress.')
    converting = true
    try {
      return await convertBookToPdf(client, id)
    } finally {
      converting = false
    }
  })
  handle('open-book', async (id, format) => {
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    if (format !== undefined && !isBookFormat(format)) throw new Error('Unsupported book format.')
    const file = await client.call('original', id, format)
    const error = await shell.openPath(file)
    if (error) throw new Error('Could not open the book file. Check that a default reader is installed.')
  })
  function saveBookFile(id: unknown, format: unknown, updated = false) {
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    if (!isBookFormat(format)) throw new Error('Unsupported book format.')
    return withFilePicker(async owner => {
      const book = await client.call('bookDetails', id)
      if (!book?.formats.includes(format)) throw new Error('This book does not have the requested file.')
      const label = format.toUpperCase()
      const filename = bookCopyFilename(book.title, format)
      const { canceled, filePath } = await dialog.showSaveDialog(owner, {
        title: updated ? 'Export updated EPUB' : `Save ${label} copy`,
        defaultPath: updated ? filename.replace(/\.epub$/, ' - updated.epub') : filename,
        filters: [{ name: `${label} files`, extensions: [format] }],
      })
      if (canceled || !filePath) return false
      if (extname(filePath).toLowerCase() !== `.${format}`) throw new Error(`Use the .${format} extension for this copy.`)
      try {
        if (updated) {
          const snapshot = await client.call('epubExportSource', id)
          await saveUpdatedEpub(snapshot.source, snapshot.book, snapshot.cover, filePath, libraryFolder)
        } else {
          await saveBookCopy(await client.call('original', id, format), filePath, libraryFolder)
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code) throw new Error('Could not save the copy. Check the destination and try again.')
        throw error
      }
      return true
    })
  }
  handle('save-book-copy', (id, format) => saveBookFile(id, format))
  handle('export-updated-epub', id => saveBookFile(id, 'epub', true))
  handle('export-books', (ids, options) => {
    const request = parseBookExportRequest(ids, options)
    return withFilePicker(async owner => {
      const { canceled, filePaths: [folder] } = await dialog.showOpenDialog(owner, {
        title: 'Choose a folder for exported books',
        properties: ['openDirectory', 'createDirectory'],
      })
      if (canceled || !folder) return null
      return exportSelectedBooks(client, request.ids, request.options, folder, libraryFolder)
    })
  })
  protocol.handle(themeScheme, serveTheme((id, asset) => client.call('themeResource', id, asset)))
  protocol.handle('passalibre-cover', async request => {
    const url = new URL(request.url)
    const id = url.pathname.slice(1)
    const revision = url.search ? Number(url.searchParams.get('v')) : 0
    if (request.method !== 'GET' || url.host !== 'book' || !bookIdPattern.test(id) || url.hash ||
      !Number.isSafeInteger(revision) || revision < 0 || (url.search && url.search !== `?v=${revision}`)) {
      return new Response(null, { status: 404 })
    }
    try {
      const key = `${id}:${revision}`
      let cover = covers.get(key)
      if (!cover) {
        cover = await client.call('cover', id, revision)
        if (!cover) return new Response(null, { status: 404 })
        covers.set(key, cover)
      }
      return new Response(new Uint8Array(cover.bytes), {
        headers: { 'Content-Type': cover.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' },
      })
    } catch {
      return new Response(null, { status: 503 })
    }
  })
  return Promise.all([network.ready, community.list().catch(() => log('Could not load community plugins.')), refreshPlugins().then(startHardcover).catch(() => log('Could not load official plugins.'))])
}

const customProfile = app.commandLine.getSwitchValue('user-data-dir')
const profile = customProfile || app.getPath('userData')
app.setName(appName)
if (customProfile || profile !== app.getPath('userData')) app.setPath('userData', profile)
if (process.platform === 'win32') app.setAppUserModelId('com.booklanelabs.passalibre')

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('open-url', (event, url) => {
    if (!url.startsWith(hardcoverOAuthScheme + ':')) return
    event.preventDefault()
    openHardcoverCallback(url)
  })
  app.on('second-instance', (_event, args) => {
    const url = args.find(value => value.startsWith(hardcoverOAuthScheme + ':'))
    if (url) return openHardcoverCallback(url)
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  void app.whenReady().then(async () => {
    if (process.platform === 'darwin') {
      app.dock?.setIcon(appIcon)
      Menu.setApplicationMenu(Menu.buildFromTemplate([
        { label: appName, role: 'appMenu' },
        { role: 'fileMenu' },
        { role: 'editMenu' },
        { role: 'viewMenu' },
        { role: 'windowMenu' },
        { role: 'help', submenu: [] },
      ]))
    }
    libraryFolder = join(app.getPath('userData'), 'library')
    library = new LibraryClient(libraryFolder)
    await registerHandlers(library)
    void library.call('workspace').then(workspace => {
      log(`Library opened. ${workspace.extensionErrors.length} extension manifests rejected.`)
    }).catch(() => log('Library initialization failed.'))
    createWindow()
    app.on('activate', () => { if (!window) createWindow() })
  })
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
  app.on('quit', () => { void library?.stop() })
}
