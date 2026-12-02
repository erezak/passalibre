import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BrowserWindow } from 'electron'
import type { LibraryClient } from './library-client.js'

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export async function convertBookToPdf(client: LibraryClient, id: string) {
  const { title, authors, sections, sourceKey } = await client.call('preparePdfConversion', id)
  const directory = await mkdtemp(join(tmpdir(), 'passalibre-convert-'))
  try {
    const html = join(directory, 'book.html')
    const pdf = join(directory, 'book.pdf')
    const headings = `<h1 dir="auto">${escapeHtml(title)}</h1><p class="authors" dir="auto">${escapeHtml(authors.join(', '))}</p>`
    const body = sections.map(({ title, blocks }) => `<section>${title ? `<h2 dir="auto">${escapeHtml(title)}</h2>` : ''}
      ${blocks.map(block => `<p dir="auto">${escapeHtml(block)}</p>`).join('')}</section>`).join('')
    await writeFile(html, `<!doctype html><html><head><meta charset="utf-8">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
      <title>${escapeHtml(title)}</title><style>
      body { color: #191919; font: 11pt/1.55 Georgia, serif; overflow-wrap: anywhere; }
      h1 { font-size: 24pt; margin: 0 0 .3em; }
      h2 { font-size: 16pt; margin: 0 0 .6em; break-after: avoid; }
      .authors { margin: 0 0 2em; } p { margin: 0 0 .85em; orphans: 2; widows: 2; }
      section + section { break-before: page; }
      </style></head><body>${headings}${body}</body></html>`, { mode: 0o600, flag: 'wx' })
    const printer = new BrowserWindow({ show: false, webPreferences: {
      sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false, spellcheck: false,
      backgroundThrottling: false,
    } })
    printer.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    printer.webContents.on('will-navigate', event => event.preventDefault())
    const timeout = setTimeout(() => { if (!printer.isDestroyed()) printer.destroy() }, 45_000)
    try {
      await printer.loadFile(html)
      const bytes = await printer.webContents.printToPDF({ pageSize: 'A4',
        margins: { top: .7, right: .7, bottom: .7, left: .7 } })
      await writeFile(pdf, bytes, { mode: 0o600, flag: 'wx' })
    } catch {
      throw new Error('Could not render this EPUB as PDF.')
    } finally {
      clearTimeout(timeout)
      if (!printer.isDestroyed()) printer.destroy()
    }
    return await client.call('attachConvertedPdf', id, pdf, sourceKey)
  } finally {
    await rm(directory, { recursive: true, force: true }).catch(() => {})
  }
}
