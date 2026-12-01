import { appendFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, shell } from 'electron'
import { CoverCache } from './cover-cache.js'
import { LibraryClient } from './library-client.js'
import { bookIdPattern, parseBookEditRequest, parseBookPageRequest, type ImportResult } from '../shared/contracts.js'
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

function registerHandlers(client: LibraryClient) {
  const covers = new CoverCache()
  function handle(channel: string, action: (...args: unknown[]) => unknown) {
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      const frame = event.senderFrame
      if (!window || event.sender !== window.webContents || !frame || frame.parent || frame.url !== rendererUrl) {
        throw new Error('Unexpected IPC sender.')
      }
      return action(...args)
    })
  }
  handle('workspace', () => client.call('workspace'))
  handle('book-page', (query, offset, sort) => {
    const request = parseBookPageRequest(query, offset, sort)
    return client.call('bookPage', request.query, request.offset, request.sort)
  })
  handle('book-details', id => {
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    return client.call('bookDetails', id)
  })
  handle('edit-book', (id, metadata) => {
    const request = parseBookEditRequest(id, metadata)
    return client.call('editBook', request.id, request.metadata)
  })
  handle('set-theme', id => {
    if (typeof id !== 'string' || id.length > 80) throw new Error('Invalid theme ID.')
    return client.call('setTheme', id)
  })
  async function runImport(pickAndImport: (owner: BrowserWindow) => Promise<ImportResult | null>) {
    if (importing || !window) throw new Error('An import is already running.')
    importing = true
    try {
      const result = await pickAndImport(window)
      if (result) log(`Import completed. Imported ${result.imported.length}, already in library ${result.existing.length}, rejected ${result.failures.length}.`)
      return result
    } finally {
      importing = false
    }
  }
  handle('import-books', async () => (await runImport(async owner => {
    const { canceled, filePaths } = await dialog.showOpenDialog(owner, {
      title: 'Import EPUB books',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'EPUB books', extensions: ['epub'] }],
    })
    return canceled ? null : client.call('importBooks', filePaths)
  })) ?? { imported: [], existing: [], failures: [] })
  handle('import-folder', recursive => {
    if (typeof recursive !== 'boolean') throw new Error('Invalid folder import option.')
    return runImport(async owner => {
      const { canceled, filePaths } = await dialog.showOpenDialog(owner, {
        title: recursive ? 'Import EPUBs from a folder and its subfolders' : 'Import EPUBs from a folder',
        properties: ['openDirectory'],
      })
      const [folder] = filePaths
      return canceled || !folder ? null : client.call('importFolder', folder, recursive)
    })
  })
  handle('open-book', async id => {
    if (typeof id !== 'string' || !bookIdPattern.test(id)) throw new Error('Invalid book ID.')
    const file = await client.call('original', id)
    const error = await shell.openPath(file)
    if (error) throw new Error('Could not open this EPUB. Check that a default EPUB reader is installed.')
  })
  handle('open-extensions', async () => {
    const error = await shell.openPath(join(libraryFolder, 'extensions'))
    if (error) throw new Error('Could not open the extensions folder.')
  })
  protocol.handle(themeScheme, serveTheme((id, asset) => client.call('themeResource', id, asset)))
  protocol.handle('passalibre-cover', async request => {
    const url = new URL(request.url)
    const id = url.pathname.slice(1)
    if (request.method !== 'GET' || url.host !== 'book' || !bookIdPattern.test(id) || url.search || url.hash) {
      return new Response(null, { status: 404 })
    }
    try {
      let cover = covers.get(id)
      if (!cover) {
        cover = await client.call('cover', id)
        if (!cover) return new Response(null, { status: 404 })
        covers.set(id, cover)
      }
      return new Response(new Uint8Array(cover.bytes), {
        headers: { 'Content-Type': cover.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' },
      })
    } catch {
      return new Response(null, { status: 503 })
    }
  })
}

const customProfile = app.commandLine.getSwitchValue('user-data-dir')
const profile = customProfile || app.getPath('userData')
app.setName(appName)
if (customProfile || profile !== app.getPath('userData')) app.setPath('userData', profile)
if (process.platform === 'win32') app.setAppUserModelId('com.booklanelabs.passalibre')

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  void app.whenReady().then(() => {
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
    protocol.handle(rendererScheme, serveRenderer(join(__dirname, '../../renderer')))
    registerHandlers(library)
    void library.call('workspace').then(workspace => {
      log(`Library opened. ${workspace.extensionErrors.length} extension manifests rejected.`)
    }).catch(() => log('Library initialization failed.'))
    createWindow()
    app.on('activate', () => { if (!window) createWindow() })
  })
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
  app.on('quit', () => { void library?.stop() })
}
