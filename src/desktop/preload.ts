// Electron runs a sandboxed preload as a script with a restricted require.
const { contextBridge, ipcRenderer } = require('electron') as typeof import('electron')

const api: import('../shared/contracts.js').DesktopApi = {
  workspace: () => ipcRenderer.invoke('workspace'),
  bookPage: (query, offset) => ipcRenderer.invoke('book-page', query, offset),
  bookDetails: id => ipcRenderer.invoke('book-details', id),
  importBooks: () => ipcRenderer.invoke('import-books'),
  importFolder: recursive => ipcRenderer.invoke('import-folder', recursive),
  openBook: id => ipcRenderer.invoke('open-book', id),
  setTheme: id => ipcRenderer.invoke('set-theme', id),
  openExtensionsFolder: () => ipcRenderer.invoke('open-extensions'),
}

contextBridge.exposeInMainWorld('passalibre', api)
