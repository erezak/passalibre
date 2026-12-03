// Electron runs a sandboxed preload as a script with a restricted require.
const { contextBridge, ipcRenderer } = require('electron') as typeof import('electron')

const api: import('../shared/contracts.js').DesktopApi = {
  workspace: () => ipcRenderer.invoke('workspace'),
  bookPage: (query, offset, sort, filters) => filters === undefined
    ? ipcRenderer.invoke('book-page', query, offset, sort)
    : ipcRenderer.invoke('book-page', query, offset, sort, filters),
  trashPage: offset => ipcRenderer.invoke('trash-page', offset),
  moveBooksToTrash: ids => ipcRenderer.invoke('move-books-to-trash', ids),
  restoreBooks: ids => ipcRenderer.invoke('restore-books', ids),
  bookDetails: id => ipcRenderer.invoke('book-details', id),
  editBook: (id, metadata) => ipcRenderer.invoke('edit-book', id, metadata),
  editBooks: (ids, change) => ipcRenderer.invoke('edit-books', ids, change),
  lookupBookMetadata: request => ipcRenderer.invoke('lookup-book-metadata', request),
  isMetadataPluginConnected: id => ipcRenderer.invoke('is-metadata-plugin-connected', id),
  isMetadataPluginBrowserSignInAvailable: id => ipcRenderer.invoke('is-metadata-plugin-browser-sign-in-available', id),
  connectMetadataPluginWithBrowser: id => ipcRenderer.invoke('connect-metadata-plugin-with-browser', id),
  cancelMetadataPluginSignIn: id => ipcRenderer.invoke('cancel-metadata-plugin-sign-in', id),
  connectMetadataPlugin: (id, token) => ipcRenderer.invoke('connect-metadata-plugin', id, token),
  disconnectMetadataPlugin: id => ipcRenderer.invoke('disconnect-metadata-plugin', id),
  lookupPluginMetadata: (id, request) => ipcRenderer.invoke('lookup-plugin-metadata', id, request),
  loadMetadataMatch: id => ipcRenderer.invoke('load-metadata-match', id),
  getNetworkProxy: () => ipcRenderer.invoke('get-network-proxy'),
  setNetworkProxy: value => ipcRenderer.invoke('set-network-proxy', value),
  testMetadataConnection: () => ipcRenderer.invoke('test-metadata-connection'),
  createBook: metadata => ipcRenderer.invoke('create-book', metadata),
  attachBookFile: id => ipcRenderer.invoke('attach-book-file', id),
  replaceBookFile: (id, format) => ipcRenderer.invoke('replace-book-file', id, format),
  moveBookFormatsToTrash: (id, formats) => ipcRenderer.invoke('move-book-formats-to-trash', id, formats),
  restoreBookFormats: (id, formats) => ipcRenderer.invoke('restore-book-formats', id, formats),
  chooseBookCover: id => ipcRenderer.invoke('choose-book-cover', id),
  findBookCovers: id => ipcRenderer.invoke('find-book-covers', id),
  applyBookCover: (id, token, index) => ipcRenderer.invoke('apply-book-cover', id, token, index),
  removeBookCover: id => ipcRenderer.invoke('remove-book-cover', id),
  importBooks: () => ipcRenderer.invoke('import-books'),
  importFolder: recursive => ipcRenderer.invoke('import-folder', recursive),
  openBook: (id, format) => ipcRenderer.invoke('open-book', id, format),
  readEpubChapter: (id, index) => ipcRenderer.invoke('read-epub-chapter', id, index),
  convertBookToPdf: id => ipcRenderer.invoke('convert-book-to-pdf', id),
  exportUpdatedEpub: id => ipcRenderer.invoke('export-updated-epub', id),
  saveBookCopy: (id, format) => ipcRenderer.invoke('save-book-copy', id, format),
  exportBooks: (ids, options) => ipcRenderer.invoke('export-books', ids, options),
  setTheme: id => ipcRenderer.invoke('set-theme', id),
  openExtensionsFolder: () => ipcRenderer.invoke('open-extensions'),
}

contextBridge.exposeInMainWorld('passalibre', api)
