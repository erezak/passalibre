import { LibraryHealth, useHealth } from './library-health'
import type { HealthBook } from '../shared/health'
import { createPortal } from 'react-dom'
import { StatusBar, StatusItem } from './status-bar'
import type { CommunityPluginSettings } from '../shared/community-plugins'
import { isBuiltInLibraryGroup, isLibraryGroup, libraryGroups } from '../shared/library-grouping'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { bookPageSize, defaultBookSort, isBookSort, legacyLibraryMessage, maxTrashBatch, themeColorNames,
  type Book, type BookDetails, type BookExportOptions, type BookFilterField, type BookFilters, type BookFormat, type BookMetadata, type BookPage, type BookSort, type DesktopApi, type ExtensionCommand, type ImportDuplicate, type ImportDuplicateAction, type ImportResult, type ReadingStatus, type Theme, type Workspace } from '../shared/contracts'
import icon from '../../resources/branding/icon.png'
import './style.css'
import { MetadataDetails, MetadataEditor } from './metadata-editor'
import { MetadataDownload } from './metadata-download'
import { CoverDownload } from './cover-download'
import { EpubReader } from './epub-reader'
import { BulkMetadata } from './bulk-metadata'
import { BookConversion } from './book-conversion'
import type { BulkMetadataChange } from '../shared/bulk-metadata'
import { ReadingDashboard, ReadingStatusSelect } from './reading-dashboard'
import { HardcoverReadingSync } from './hardcover-reading-sync'
import { canLoadOfficialPluginView, OfficialPluginViews } from './official-plugin-views'
import { LibraryBackup, loadRestoredWorkspace } from './library-backup'
import { NetworkSettings } from './network-settings'
import { PluginsDialog } from './plugins-dialog'
import { BooklaneSettings } from './booklane-settings'
import { AndroidSync } from './android-sync'
import { PluginSettings } from './plugin-settings'
import { includedMetadataPlugins, type MetadataPluginId } from '../shared/included-plugins'
import type { OfficialPluginId, OfficialPluginStatus } from '../shared/official-plugins'
import { ImportReview } from './import-review'
import { WorkspaceDialog } from './workspace-dialog'
import { SeriesOrder } from './series-order'
import { VirtualBookGrid } from './virtual-book-grid'
import { LibraryFilters } from './library-filters'
import { loadSavedViews, saveSavedViews, type SavedLibraryView } from './saved-library-views'
import { SavedViewsDialog } from './saved-views-dialog'
import { WorkspaceTabBar } from './workspace-tab-bar'
import { addTab, closeTab, hasTabSpace, loadTabSession, moveTab, restoreTab, saveTabSession, type LibraryTab, type LibraryView, type TabSession } from './workspace-tabs'

declare global {
  interface Window { passalibre?: DesktopApi }
}

const defaultTheme: Theme = { id: 'passalibre.light', name: 'Parchment', appearance: 'light', accent: '#1b624c' }
const cachedSearches = 8
const layoutPreference = 'passalibre.workspace-layout'
type WorkspaceLayout = 'catalog' | 'cover-first'

function loadWorkspaceLayout(): WorkspaceLayout {
  try {
    if (window.localStorage.getItem(layoutPreference) === 'cover-first') return 'cover-first'
  } catch { /* The default is available when profile storage is unavailable. */ }
  return 'catalog'
}

function ActionDropdown({ label, name, disabled, children, above }: {
  label: string; name?: string; disabled?: boolean; children: (close: () => void) => ReactNode; above?: boolean
}) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  function close() {
    trigger.current?.focus()
    setOpen(false)
  }
  return <div className={`action-dropdown${above ? ' opens-above' : ''}`} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }} onKeyDown={event => {
    if (open && event.key === 'Escape') {
      event.preventDefault()
      close()
    }
  }}>
    <button type="button" className="quiet-control" ref={trigger} aria-expanded={open} aria-disabled={disabled}
      onClick={() => { if (!disabled) setOpen(value => !value) }}>{label}</button>
    {open && !disabled && <div className="action-dropdown-items" role="group" aria-label={name ?? label}>{children(close)}</div>}
  </div>
}

function Cover({ book, compact = false }: { book: Book; compact?: boolean }) {
  const [failedUrl, setFailedUrl] = useState('')
  const url = `passalibre-cover://book/${book.id}${book.coverRevision ? '?v=' + book.coverRevision : ''}`
  return (
    <span className={`cover${compact ? ' cover-compact' : ''}`} aria-hidden="true">
      <span className="cover-placeholder"><span /><strong>{book.title}</strong></span>
      {book.hasCover && url !== failedUrl && (
        <img key={url} src={url} alt="" loading="lazy" onError={() => setFailedUrl(url)} />
      )}
    </span>
  )
}

function Divider({ label, size, min, max, change, direction }: {
  label: string; size: number; min: number; max: number; change: (width: number) => void; direction: 1 | -1
}) {
  const start = useRef<{ x: number; size: number } | null>(null)
  const apply = (width: number) => change(Math.max(min, Math.min(max, width)))
  function drag(event: PointerEvent<HTMLDivElement>) {
    start.current = { x: event.clientX, size }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    if (start.current) apply(start.current.size + direction * (event.clientX - start.current.x))
  }
  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    apply(size + direction * (event.key === 'ArrowLeft' ? -12 : 12))
  }
  return <div className="divider" role="separator" aria-label={label} aria-orientation="vertical"
    aria-valuemin={min} aria-valuemax={max} aria-valuenow={size} tabIndex={0}
    onPointerDown={drag} onPointerMove={move} onLostPointerCapture={() => { start.current = null }}
    onKeyDown={keyboard} />
}

function FolderImport({ disabled, pick }: { disabled: boolean; pick: (recursive: boolean) => void }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  function close() {
    trigger.current?.focus()
    setOpen(false)
  }
  return <div className="folder-import" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }} onKeyDown={event => {
    if (open && event.key === 'Escape') {
      event.stopPropagation()
      close()
    }
  }}>
    <button className="outline" ref={trigger} aria-disabled={disabled} aria-expanded={open}
      onClick={() => { if (!disabled) setOpen(value => !value) }}>Import folder…</button>
    {open && <div className="folder-import-options" role="group" aria-label="Folder import options">
      <button className="text-button" onClick={() => { close(); pick(false) }}>This folder only</button>
      <button className="text-button" onClick={() => { close(); pick(true) }}>Include subfolders</button>
    </div>}
  </div>
}

function OperationFailures({ failures, operation }: { failures: ImportResult['failures']; operation: 'import' | 'export' }) {
  const [open, setOpen] = useState(false)
  return <>
    <StatusItem label={`View ${operation} failures`} onActivate={() => setOpen(true)} />
    {open && createPortal(<WorkspaceDialog title={operation === 'export' ? 'Export failures' : 'Import failures'}
      close={() => setOpen(false)} actions={<button type="button" className="outline" data-dialog-focus
        onClick={() => setOpen(false)}>Close</button>}>
      <ul>{failures.map(({ name, reason }, index) => <li key={index}>{name} · {reason}</li>)}</ul>
    </WorkspaceDialog>, document.body)}
  </>
}

function ExportSelection({ disabled, start }: {
  disabled: boolean; start: (options: BookExportOptions) => void
}) {
  return <details className="batch-export">
    <summary>Export selected…</summary>
    <form onSubmit={event => {
      event.preventDefault()
      const values = new FormData(event.currentTarget)
      start({
        format: values.get('format') as BookExportOptions['format'],
        layout: values.get('layout') as BookExportOptions['layout'],
        includeMetadata: values.has('metadata'),
        includeCover: values.has('cover'),
      })
    }}>
      <label>Formats<select className="outline" name="format" aria-label="Formats" disabled={disabled}>
        <option value="all">All active formats</option>
        <option value="preferred">Preferred format (EPUB first)</option>
        <option value="epub">EPUB only</option>
        <option value="pdf">PDF only</option>
      </select></label>
      <label>Layout<select className="outline" name="layout" aria-label="Layout" disabled={disabled}>
        <option value="folders">One folder per book</option>
        <option value="flat">Single folder</option>
      </select></label>
      <label className="export-check"><input type="checkbox" name="metadata" disabled={disabled} /> Include OPF metadata</label>
      <label className="export-check"><input type="checkbox" name="cover" disabled={disabled} /> Include catalog cover</label>
      <button className="primary" disabled={disabled}>Choose export folder…</button>
    </form>
  </details>
}

function InspectorBook({ book, open, read, save, download, downloadCover, showDetails, attach, replace, changeFormats, saveCopy, exportUpdated, changeCover, convert }: {
  book: BookDetails; open: (format: BookFormat) => void; save: (metadata: BookMetadata) => Promise<void>; attach: () => Promise<void>
  download: () => void
  read?: () => void
  downloadCover: () => void
  showDetails?: () => void
  convert?: () => void
  replace: (format: BookFormat) => Promise<void>
  changeFormats: (formats: BookFormat[], restore: boolean) => Promise<void>
  saveCopy: (format: BookFormat) => Promise<void>
  exportUpdated: () => Promise<void>
  changeCover: (remove: boolean) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [attaching, setAttaching] = useState(false)
  const [replacing, setReplacing] = useState<BookFormat>()
  const [changingFormats, setChangingFormats] = useState(false)
  const [savingCopy, setSavingCopy] = useState<BookFormat | 'updated-epub'>()
  const [changingCover, setChangingCover] = useState(false)
  const unavailable = attaching || replacing !== undefined || changingFormats || savingCopy !== undefined || changingCover
  const trashedFormats = book.trashedFormats ?? []
  const conversionBlocked = !book.formats.includes('epub') ? 'Attach or restore an EPUB to convert.' :
    book.formats.includes('pdf') ? 'This book already has a PDF.' :
    trashedFormats.includes('pdf') ? 'Restore the existing PDF from Trash.' : undefined
  const filesSummary = useRef<HTMLElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef(false)

  useLayoutEffect(() => {
    if (!editing && returnFocus.current) {
      returnFocus.current = false
      editButton.current?.focus()
    }
  }, [editing])

  if (editing) return <MetadataEditor book={book} save={save} close={() => {
    returnFocus.current = true
    setEditing(false)
  }} />

  async function updateCover(remove: boolean) {
    setChangingCover(true)
    try { await changeCover(remove) } finally { setChangingCover(false) }
  }

  async function replaceFormat(format: BookFormat) {
    setReplacing(format)
    try { await replace(format) } finally { setReplacing(undefined) }
  }

  async function changeFormatTrash(formats: BookFormat[], restore: boolean) {
    setChangingFormats(true)
    try { await changeFormats(formats, restore) } finally {
      setChangingFormats(false)
      filesSummary.current?.focus()
    }
  }

  const primaryFormat = book.formats.includes('epub') ? 'epub' : 'pdf'
  const secondaryActions = <>
      {book.formats.length + trashedFormats.length < 2 && <button className="outline" disabled={unavailable} onClick={async () => {
        if (attaching) return
        setAttaching(true)
        try { await attach() } finally { setAttaching(false) }
      }}>{attaching ? 'Attaching…' : 'Attach file…'}</button>}
      <button className="outline" disabled={unavailable} onClick={event => {
        event.currentTarget.focus({ preventScroll: true })
        download()
      }}>Download metadata…</button>
      {(book.formats.length > 0 || trashedFormats.length > 0) && <details className="inspector-options">
        <summary ref={filesSummary}>Manage files</summary>
        {book.formats.map(format => <div key={format} className="format-options">
          <button className="outline" disabled={unavailable} onClick={() => void replaceFormat(format)}>
            {replacing === format ? 'Replacing…' : `Replace ${format.toUpperCase()}…`}
          </button>
          <button className="outline" disabled={unavailable} onClick={async () => {
            setSavingCopy(format)
            try { await saveCopy(format) } finally { setSavingCopy(undefined) }
          }}>{savingCopy === format ? 'Saving…' : `Save ${format.toUpperCase()} copy…`}</button>
          {format === 'epub' && <button className="outline" disabled={unavailable} onClick={async () => {
            setSavingCopy('updated-epub')
            try { await exportUpdated() } finally { setSavingCopy(undefined) }
          }}>{savingCopy === 'updated-epub' ? 'Exporting EPUB…' : 'Export updated EPUB…'}</button>}
          <button className="outline" disabled={unavailable} onClick={() => void changeFormatTrash([format], false)}>
            Move {format.toUpperCase()} to Trash
          </button>
        </div>)}
        {book.formats.length > 1 && <button className="outline" disabled={unavailable}
          onClick={() => void changeFormatTrash(book.formats, false)}>Move all formats to Trash</button>}
        {trashedFormats.map(format => <button key={format} className="outline" disabled={unavailable}
          onClick={() => void changeFormatTrash([format], true)}>Restore {format.toUpperCase()}</button>)}
      </details>}
      {!showDetails && <button className="outline" disabled={unavailable} onClick={downloadCover}>Download cover…</button>}
      <details className="inspector-options">
        <summary>Cover options</summary>
        {showDetails && <button className="outline" disabled={unavailable} onClick={downloadCover}>Download cover…</button>}
        <button className="outline" disabled={unavailable} onClick={() => void updateCover(false)}>Choose cover…</button>
        {book.hasCover && <button className="outline" disabled={unavailable} onClick={() => void updateCover(true)}>Remove cover</button>}
      </details>
  </>

  return <>
    <div className="book-summary">
      <Cover book={book} compact />
      <div>
        <h2 dir="auto">{book.title}</h2>
        <p dir="auto">{book.authors.join(', ') || 'Unknown author'}</p>
      </div>
    </div>
    <div className={showDetails ? 'inspector-actions compact-book-actions' : 'inspector-actions'}>
      {read && book.formats.includes('epub') && <button type="button" className="primary" aria-keyshortcuts="V"
        disabled={unavailable} onClick={read}>Read EPUB</button>}
      {book.formats.map(format => <button key={format} className={format === primaryFormat && !(read && format === 'epub') ? 'primary' : 'outline'}
        disabled={replacing !== undefined || changingFormats} onClick={() => open(format)}>
        {read && format === 'epub' ? 'Open EPUB in default app' :
          book.formats.length === 1 ? 'Open in reader' : `Open ${format.toUpperCase()}`}
      </button>)}
      {showDetails && <div className="book-action-row">
        <button className="quiet-control" ref={editButton} disabled={unavailable} onClick={() => setEditing(true)}>Edit details</button>
        <button className="quiet-control" disabled={unavailable} aria-keyshortcuts="E" onClick={showDetails}>Book details…</button>
      </div>}
      {!showDetails && <button className="outline" ref={editButton} disabled={unavailable} onClick={() => setEditing(true)}>Edit details</button>}
      {showDetails ? <details className="inspector-options compact-more">
        <summary>More book actions</summary>
        <div>{secondaryActions}</div>
      </details> : secondaryActions}
      {convert && <div className="convert-action">
        <button type="button" className="outline" disabled={unavailable || Boolean(conversionBlocked)}
          aria-describedby={conversionBlocked ? 'convert-status' : undefined} onClick={convert}>Convert…</button>
        {conversionBlocked && <small id="convert-status">{conversionBlocked}</small>}
      </div>}
    </div>
    <MetadataDetails book={book} />
  </>
}

function TrashView({ api, refresh, busy, back, restore }: {
  api: DesktopApi; refresh: number; busy: boolean; back: () => void; restore: (ids: string[]) => Promise<boolean>
}) {
  const [offset, setOffset] = useState(0)
  const [result, setResult] = useState<{ offset: number; refresh: number; page?: BookPage }>()
  const [checked, setChecked] = useState<string[]>([])
  const [retry, setRetry] = useState(0)
  const current = result?.offset === offset && result.refresh === refresh ? result : undefined
  const page = current?.page

  useEffect(() => {
    let active = true
    void api.trashPage(offset).then(page => {
      if (!active) return
      const lastPage = Math.floor(Math.max(0, page.total - 1) / bookPageSize) * bookPageSize
      if (offset > lastPage) setOffset(lastPage)
      else setResult({ offset, refresh, page })
    }).catch(() => { if (active) setResult({ offset, refresh }) })
    return () => { active = false }
  }, [api, offset, refresh, retry])

  function navigate(next: number) {
    setChecked([])
    setOffset(next)
  }

  return <main className="workspace" aria-label="Trash">
    <div className="workspace-heading">
      <div><h1>Trash</h1><p>{page ? `${page.total} ${page.total === 1 ? 'book' : 'books'}` : 'Restore books to your library'}</p></div>
      <div className="view-buttons">
        <button className="primary" disabled={busy || !page || !checked.length} onClick={async () => {
          if (await restore(checked)) setChecked([])
        }}>Restore selected</button>
        <button className="outline" disabled={busy} onClick={back}>Back to library</button>
      </div>
    </div>
    {page ? page.total ? <>
      {page.total > bookPageSize && <nav className="trash-pagination" aria-label="Trash pages">
        <button className="outline" disabled={busy || offset === 0} onClick={() => navigate(offset - bookPageSize)}>Previous page</button>
        <span>{offset + 1}–{offset + page.books.length} of {page.total}</span>
        <button className="outline" disabled={busy || offset + bookPageSize >= page.total}
          onClick={() => navigate(offset + bookPageSize)}>Next page</button>
      </nav>}
      <ul className="trash-books" aria-label="Books in Trash">
        {page.books.map(book => <li key={book.id}>
          <label><input type="checkbox" checked={checked.includes(book.id)} disabled={busy}
            onChange={event => {
              const selected = event.currentTarget.checked
              setChecked(ids => selected ? [...ids, book.id] : ids.filter(id => id !== book.id))
            }} />
            {book.hasCover ? <Cover book={book} /> : <span aria-hidden="true" />}
            <span className="trash-book-details"><strong>{book.title}</strong><span>{book.authors.join(', ') || 'Unknown author'}</span></span>
          </label>
        </li>)}
      </ul>
    </> : <div className="empty"><h2>Trash is empty</h2></div> : <div className="empty">
      {current ? <><p>Could not load Trash.</p><button className="outline" onClick={() => {
        setResult(undefined)
        setRetry(value => value + 1)
      }}>Retry</button></> : <p>Loading Trash…</p>}
    </div>}
  </main>
}

function App({ api }: { api: DesktopApi }) {
  const [workspace, setWorkspace] = useState<Workspace>()
  const [results, setResults] = useState<{ revision: number; pages: Map<string, BookPage> }>()
  const [failedSearch, setFailedSearch] = useState<{ key: string; revision: number }>()
  const [initialTabs] = useState(loadTabSession)
  const [session, setSession] = useState(initialTabs.session)
  const scroll = useRef(initialTabs.scroll)
  const panel = useRef<HTMLElement>(null)
  const restoredTab = useRef<number | null>(null)
  const focusTabs = useRef(false)
  const newTabButton = useRef<HTMLButtonElement>(null)
  const activeTab = session.tabs.find(tab => tab.id === session.active) ?? session.tabs[0]
  const { query, selected, view = 'covers', sort = defaultBookSort, filters } = activeTab
  const filterCount = Object.keys(filters ?? {}).length
  const narrowed = Boolean(query.trim()) || filterCount > 0
  const [total, setTotal] = useState(0)
  const [theme, setTheme] = useState(defaultTheme)
  const [themeResourceRevision, setThemeResourceRevision] = useState(0)
  const [busy, setBusy] = useState(false)
  const [exporting, setExporting] = useState(false)
  const exportInProgress = useRef(false)
  const [trashOpen, setTrashOpen] = useState(false)
  const [checked, setChecked] = useState<Set<string>>()
  const [trashBusy, setTrashBusy] = useState(false)
  const [mergePreview, setMergePreview] = useState<{ keep: BookDetails; duplicate: BookDetails }>()
  async function previewMerge(ids: string[]) {
    setNotice(undefined)
    const [first, second] = await Promise.all(ids.map(id => api.bookDetails(id))).catch(() => [])
    if (!first || !second) {
      setNotice({ tone: 'error', text: 'Could not load both entries. Select the books again.' })
      return false
    }
    setMergePreview({ keep: first, duplicate: second })
    return true
  }
  const trashMutation = useRef(false)
  const [importReview, setImportReview] = useState<ImportDuplicate[]>([])
  const [notice, setNotice] = useState<{ tone: 'normal' | 'error'; text: string; failures?: ImportResult['failures']; operation?: 'export' }>()
  const [refresh, setRefresh] = useState(0)
  const [selection, setSelection] = useState<BookDetails | null>(null)
  const [detailsId, setDetailsId] = useState<string>()
  const health = useHealth(api)
  const [healthBulk, setHealthBulk] = useState<HealthBook[]>()
  const [readingOpen, setReadingOpen] = useState(false)
  const [hardcoverReadingBook, setHardcoverReadingBook] = useState<Pick<Book, 'id' | 'title'>>()
  const [reader, setReader] = useState<{ id: string; title?: string; finished?: boolean }>()
  const [downloadTarget, setDownloadTarget] = useState<BookDetails>()
  const [coverTarget, setCoverTarget] = useState<BookDetails>()
  const [conversionTarget, setConversionTarget] = useState<BookDetails>()
  const [seriesToEdit, setSeriesToEdit] = useState<string>()
  const [bulkEdit, setBulkEdit] = useState<string[]>()
  const [pluginsOpen, setPluginsOpen] = useState(false)
  const [backupOpen, setBackupOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [statusTarget, setStatusTarget] = useState<HTMLDivElement | null>(null)
  const [activePluginView, setActivePluginView] = useState<OfficialPluginId>()
  const showPluginView = useCallback((id: OfficialPluginId) => {
    setPluginsOpen(false)
    setActivePluginView(id)
  }, [])
  const closePluginView = useCallback((id: OfficialPluginId) => {
    setActivePluginView(current => current === id ? undefined : current)
  }, [])
  const refreshPluginLibrary = useCallback(() => {
    setRefresh(value => value + 1)
    void api.workspace().then(result => setTotal(result.bookCount)).catch(() => {})
  }, [api])
  const [booklaneOpen, setBooklaneOpen] = useState(false)
  const [androidSyncOpen, setAndroidSyncOpen] = useState(false)
  const [androidSendIds, setAndroidSendIds] = useState<string[]>()
  const [pluginSettings, setPluginSettings] = useState<MetadataPluginId>()
  const [communityPlugins, setCommunityPlugins] = useState<CommunityPluginSettings>()
  const loadCommunityPlugins = useCallback(async () => {
    if (typeof api.communityPlugins !== 'function') return
    try {
      setCommunityPlugins(await api.communityPlugins())
    } catch {
      setCommunityPlugins(undefined)
    }
  }, [api])
  const [officialPlugins, setOfficialPlugins] = useState<OfficialPluginStatus[]>()
  const [pluginsLoadFailed, setPluginsLoadFailed] = useState(false)
  const loadOfficialPlugins = useCallback(async () => {
    try {
      const plugins = await (api.officialPlugins?.() ?? [])
      setOfficialPlugins(plugins)
      setActivePluginView(current => canLoadOfficialPluginView(plugins.find(plugin => plugin.id === current)) ? current : undefined)
      setPluginsLoadFailed(false)
    } catch {
      setOfficialPlugins(undefined)
      setActivePluginView(undefined)
      setPluginsLoadFailed(true)
    }
  }, [api])
  const pluginEnabled = (id: OfficialPluginId) =>
    officialPlugins?.some(plugin => plugin.id === id && plugin.installed && plugin.enabled && !plugin.updateAvailable) ?? false
  const officialGroups = (officialPlugins ?? []).flatMap(plugin =>
    plugin.installed && plugin.enabled && !plugin.updateAvailable && plugin.groupBy
      ? [{ value: `plugin:${plugin.id}` as const, label: plugin.groupBy.label }]
      : [])
  const communityGroups = communityPlugins?.enabled ? communityPlugins.plugins.flatMap(plugin =>
    plugin.enabled && plugin.groupBy ? [{ value: `plugin:${plugin.id}` as const, label: plugin.groupBy.label }] : []) : []
  const pluginGroups = [...officialGroups, ...communityGroups]
  const savedGroup = activeTab.groupBy
  const group = view === 'covers' && (isBuiltInLibraryGroup(savedGroup) ||
    pluginGroups.some(option => option.value === savedGroup)) ? savedGroup : undefined
  const pageSort = group === 'series' ? 'series' : sort
  const pageKey = JSON.stringify([pageSort, query, filters, group])
  const page = results?.revision === refresh ? results.pages.get(pageKey) : undefined
  const searchFailed = failedSearch?.key === pageKey && failedSearch.revision === refresh
  const hardcoverEnabled = pluginEnabled('hardcover')
  const androidSyncEnabled = pluginEnabled('android-folder-sync')
  const booklaneEnabled = pluginEnabled('booklane')
  const booklaneView = officialPlugins?.find(plugin => plugin.id === 'booklane')
  const selectedPlugin = hardcoverEnabled ? includedMetadataPlugins.find(plugin => plugin.id === pluginSettings) : undefined
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [browseFilter, setBrowseFilter] = useState<BookFilterField>()
  const [layout, setLayout] = useState(loadWorkspaceLayout)
  const [coverNavigation, setCoverNavigation] = useState(false)
  const [editingBook, setEditingBook] = useState<BookDetails>()
  const coverFirst = layout === 'cover-first'
  const [savedViewsOpen, setSavedViewsOpen] = useState(false)
  const [savedViews, setSavedViews] = useState(loadSavedViews)
  const [sidebar, setSidebar] = useState(true)
  const [inspector, setInspector] = useState(true)
  const [creatingTab, setCreatingTab] = useState<number>()
  const [leftWidth, setLeftWidth] = useState(214)
  const [rightWidth, setRightWidth] = useState(282)
  const search = useRef<HTMLInputElement>(null)
  const book = selection?.id === selected ? selection : null
  const details = selection?.id === detailsId ? selection : null
  const loadPage = useCallback((offset: number) => group && group !== 'series'
    ? api.bookPage(query, offset, pageSort, filters, group)
    : api.bookPage(query, offset, pageSort, filters), [api, query, pageSort, filters, group])

  useEffect(() => {
    void loadOfficialPlugins()
    void loadCommunityPlugins()
  }, [loadOfficialPlugins, loadCommunityPlugins])

  useEffect(() => {
    let active = true
    void api.workspace().then(result => {
      if (!active) return
      setWorkspace(result)
      setTotal(result.bookCount)
      setTheme(result.themes.find(item => item.id === result.themeId) ?? defaultTheme)
    }).catch(error => {
      if (!active) return
      const text = typeof error?.message === 'string' && error.message.includes(legacyLibraryMessage)
        ? 'This library uses an older storage layout. Quit Passalibre and rename the library folder to keep a backup, then reopen.'
        : 'The library could not start. Reopen Passalibre to retry.'
      setNotice({ tone: 'error', text })
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!workspace || page || trashOpen) return
    let active = true
    const timer = window.setTimeout(() => {
      void loadPage(0).then(result => {
        if (!active) return
        setFailedSearch(undefined)
        setResults(current => {
          const pages = current?.revision === refresh ? new Map(current.pages) : new Map<string, BookPage>()
          pages.set(pageKey, result)
          if (pages.size > cachedSearches) {
            const oldest = pages.keys().next()
            if (!oldest.done) pages.delete(oldest.value)
          }
          return { revision: refresh, pages }
        })
      }).catch(() => {
        if (active) setFailedSearch({ key: pageKey, revision: refresh })
      })
    }, query ? 20 : 0)
    return () => { active = false; window.clearTimeout(timer) }
  }, [loadPage, page, pageKey, query, refresh, trashOpen, workspace])

  useEffect(() => {
    if (!selected || trashOpen) return
    let active = true
    void api.bookDetails(selected).then(details => {
      if (!active) return
      setSelection(details)
      if (!details) setSession(current => ({ ...current,
        tabs: current.tabs.map(tab => tab.id === activeTab.id && tab.selected === selected ? { ...tab, selected: undefined } : tab),
      }))
    }).catch(() => {
      if (active) setNotice({ tone: 'error', text: 'Could not load book details.' })
    })
    return () => { active = false }
  }, [activeTab.id, api, selected, refresh, trashOpen])

  useEffect(() => {
    if (!selected || trashOpen || checked || reader || downloadTarget || coverTarget || conversionTarget || settingsOpen || backupOpen || activePluginView || readingOpen || pluginSettings) return
    function shortcut(event: globalThis.KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      if (event.key !== 'e' && event.key !== 'v') return
      const target = event.target
      if ((document.querySelector('dialog[open]') && !(detailsId && event.key === 'v')) ||
          (target instanceof Element && target.closest('input, textarea, select, [role="textbox"], [contenteditable]:not([contenteditable="false"])'))) return
      event.preventDefault()
      if (event.key === 'e') {
        setNotice(undefined)
        setDetailsId(selected)
      } else if (selected) {
        setReader({ id: selected, title: book?.title, finished: book?.readingStatus === 'finished' })
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [selected, trashOpen, checked, detailsId, reader, downloadTarget, coverTarget, conversionTarget, settingsOpen, backupOpen, activePluginView, readingOpen, pluginSettings, book?.title, book?.readingStatus])

  useEffect(() => {
    const keep = new Set([...session.tabs, ...session.closed].map(tab => tab.id))
    for (const id of Object.keys(scroll.current).map(Number)) {
      if (!keep.has(id)) delete scroll.current[id]
    }
    const persist = () => saveTabSession(session, scroll.current)
    persist()
    window.addEventListener('beforeunload', persist)
    return () => window.removeEventListener('beforeunload', persist)
  }, [session])

  useLayoutEffect(() => {
    if (!focusTabs.current) return
    focusTabs.current = false
    const target = panel.current?.querySelector<HTMLButtonElement>('[role=tab][aria-selected=true]')
    const button = target ?? newTabButton.current
    button?.focus({ preventScroll: true })
    target?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [session])

  function updateTab(patch: Partial<Omit<LibraryTab, 'id'>>, id = activeTab.id) {
    setSession(current => ({
      ...current,
      tabs: current.tabs.map(tab => tab.id === id ? { ...tab, ...patch } : tab),
    }))
  }

  function changeLayout(next: WorkspaceLayout) {
    setLayout(next)
    try { window.localStorage.setItem(layoutPreference, next) } catch { /* Keep the current layout. */ }
  }

  function openFilters(field?: BookFilterField) {
    setBrowseFilter(field)
    setFiltersOpen(true)
  }

  function newBook() {
    setCreatingTab(activeTab.id)
    setInspector(true)
  }

  function resetActiveScroll() {
    restoredTab.current = null
    scroll.current[activeTab.id] = 0
    if (panel.current) panel.current.scrollTop = 0
  }

  function setQuery(value: string) {
    resetActiveScroll()
    if (checked) setChecked(new Set())
    updateTab({ query: value })
  }

  function applyFilters(filters: BookFilters, clearSearch = false) {
    resetActiveScroll()
    if (checked) setChecked(new Set())
    updateTab({ filters: Object.keys(filters).length ? filters : undefined, selected: undefined,
      ...(clearSearch ? { query: '' } : {}) })
    setFiltersOpen(false)
  }

  function setView(next: LibraryView) {
    if (next === view) return
    resetActiveScroll()
    updateTab({ view: next })
  }

  function setSort(next: BookSort) {
    if (next === sort) return
    resetActiveScroll()
    updateTab({ sort: next })
  }

  function activateTab(id: number) {
    if (trashMutation.current) return
    if (id !== activeTab.id) setChecked(undefined)
    setTrashOpen(false)
    setSession(current => ({ ...current, active: id }))
  }

  function applyTabAction(action: (current: TabSession) => TabSession) {
    if (trashMutation.current) return
    setChecked(undefined)
    focusTabs.current = true
    setSession(action)
  }

  function copyTab() {
    if (!hasTabSpace(session)) return
    scroll.current[session.nextId] = scroll.current[activeTab.id] ?? 0
    applyTabAction(current => addTab(current, { ...activeTab, name: `${activeTab.name.slice(0, 41)} copy` }))
  }

  function changeSavedViews(next: SavedLibraryView[]) {
    saveSavedViews(next)
    setSavedViews(next)
  }

  function openSavedView(saved: SavedLibraryView) {
    if (!hasTabSpace(session) || trashMutation.current) return
    applyTabAction(current => addTab(current, saved))
    setSavedViewsOpen(false)
  }

  function selectBook(item: Book) {
    setCreatingTab(undefined)
    updateTab({ selected: item.id })
    setInspector(true)
  }

  function openTrash() {
    if (trashMutation.current) return
    restoredTab.current = null
    setChecked(undefined)
    setTrashOpen(true)
  }

  function toggleBook(id: string) {
    if (trashMutation.current) return
    setChecked(current => {
      if (!current) return current
      const next = new Set(current)
      if (next.delete(id)) return next
      if (next.size < maxTrashBatch) next.add(id)
      return next
    })
  }

  async function changeTrash(ids: string[], restore: boolean, keepId?: string) {
    if (busy || exportInProgress.current || trashMutation.current || !ids.length || ids.length > maxTrashBatch) return false
    trashMutation.current = true
    setTrashBusy(true)
    try {
      const { changed } = await (keepId ? api.mergeBooks(keepId, ids[0])
        : restore ? api.restoreBooks(ids) : api.moveBooksToTrash(ids))
      if (!restore) {
        const removed = new Set(ids)
        const forget = (tab: LibraryTab) => tab.selected && removed.has(tab.selected) ? { ...tab, selected: undefined } : tab
        setSession(current => ({ ...current, tabs: current.tabs.map(forget), closed: current.closed.map(forget) }))
        setSelection(current => current && removed.has(current.id) ? null : current)
        setChecked(undefined)
      }
      setTotal(current => current + (restore ? changed : -changed))
      setRefresh(value => value + 1)
      const amount = `${changed} ${changed === 1 ? 'book' : 'books'}`
      const text = keepId ? 'Books merged. The duplicate is in Trash.' : restore ? `${amount} restored.` : `${amount} moved to Trash.`
      setNotice({ tone: 'normal', text })
      return true
    } catch {
      setNotice({ tone: 'error', text: keepId ? 'Could not merge the books. Both entries remain available.' : restore ? 'Could not restore the selected books.' : 'Could not move the selected books to Trash.' })
      return false
    } finally {
      trashMutation.current = false
      setTrashBusy(false)
    }
  }

  async function exportBooks(ids: string[], options: BookExportOptions) {
    if (!ids.length || busy || trashMutation.current || exportInProgress.current) return
    exportInProgress.current = true
    setExporting(true)
    try {
      const result = await api.exportBooks(ids, options)
      if (!result) return
      const { books, files, failures } = result
      const count = failures.length
      setNotice({
        tone: count && !files ? 'error' : 'normal',
        text: `Saved ${files} ${files === 1 ? 'file' : 'files'} from ${books} ${books === 1 ? 'book' : 'books'}.` +
          (count ? ` ${count} ${count === 1 ? 'issue' : 'issues'}.` : ''),
        failures, operation: 'export',
      })
    } catch (error) {
      const message = error instanceof Error && error.message
        ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : ''
      setNotice({ tone: 'error', text: message || 'Could not export the selected books.' })
    } finally {
      exportInProgress.current = false
      setExporting(false)
    }
  }

  async function saveBook(id: string, metadata: BookMetadata) {
    const saved = await api.editBook(id, metadata)
    setSelection(current => current?.id === saved.id ? saved : current)
    setRefresh(value => value + 1)
    setNotice({ tone: 'normal', text: 'Book details saved.' })
  }

  async function saveBulkMetadata(ids: string[], change: BulkMetadataChange) {
    const updated = await api.editBooks(ids, change)
    if (updated) setRefresh(value => value + 1)
    setNotice({ tone: 'normal', text: updated ? `Updated ${updated} ${updated === 1 ? 'book' : 'books'}.` : 'Selected metadata already matches.' })
  }

  async function convertBook(id: string) {
    const updated = await api.convertBookToPdf(id)
    setSelection(current => current?.id === id ? updated : current)
    setRefresh(value => value + 1)
    setNotice({ tone: 'normal', text: 'PDF created and attached.' })
  }

  async function createBook(metadata: BookMetadata) {
    const created = await api.createBook(metadata)
    updateTab({ query: '', selected: created.id })
    setRefresh(value => value + 1)
    setTotal(total => total + 1)
    setNotice({ tone: 'normal', text: 'Book record created.' })
  }

  async function updateBookFile(id: string, format?: BookFormat) {
    try {
      const updated = await (format ? api.replaceBookFile(id, format) : api.attachBookFile(id))
      if (!updated) return
      setSelection(current => current?.id === updated.id ? updated : current)
      setRefresh(value => value + 1)
      setNotice({ tone: 'normal', text: format ? `${format.toUpperCase()} file replaced.` : 'Book file attached.' })
    } catch (error) {
      const message = error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
        ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : ''
      setNotice({ tone: 'error', text: message || (format ? 'Could not replace the book file.' : 'Could not attach the book file.') })
    }
  }

  async function changeBookFormats(id: string, formats: BookFormat[], restore: boolean) {
    try {
      const updated = await (restore ? api.restoreBookFormats(id, formats) : api.moveBookFormatsToTrash(id, formats))
      setSelection(current => current?.id === id ? updated : current)
      setRefresh(value => value + 1)
      const label = formats.length === 1 ? formats[0].toUpperCase() : 'All formats'
      setNotice({ tone: 'normal', text: restore ? `${label} restored.` : `${label} moved to Trash.` })
    } catch {
      setNotice({ tone: 'error', text: restore ? 'Could not restore the selected formats.' : 'Could not move the selected formats to Trash.' })
    }
  }

  async function saveCopy(id: string, format: BookFormat, updated = false) {
    try {
      const saved = await (updated ? api.exportUpdatedEpub(id) : api.saveBookCopy(id, format))
      if (saved) setNotice({ tone: 'normal', text: updated ? 'Updated EPUB exported.' : `${format.toUpperCase()} copy saved.` })
    } catch (error) {
      const message = error instanceof Error
        ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : ''
      setNotice({ tone: 'error', text: message || (updated ? 'Could not export the updated EPUB.' : 'Could not save the book copy.') })
    }
  }

  async function changeCover(id: string, remove: boolean) {
    try {
      const updated = await (remove ? api.removeBookCover(id) : api.chooseBookCover(id))
      if (!updated) return
      setSelection(current => current?.id === id ? updated : current)
      setRefresh(value => value + 1)
      setNotice({ tone: 'normal', text: remove ? 'Book cover removed.' : 'Book cover updated.' })
    } catch {
      setNotice({ tone: 'error', text: remove ? 'Could not remove the cover.' :
        'Could not use this cover. Choose a PNG, JPEG, GIF or WebP image up to 8 MiB.' })
    }
  }

  async function applyCover(id: string, token: string, index: number) {
    const updated = await api.applyBookCover(id, token, index)
    setSelection(current => current?.id === updated.id ? updated : current)
    setRefresh(value => value + 1)
    setNotice({ tone: 'normal', text: 'Book cover updated.' })
  }

  async function importBooks(recursive?: boolean) {
    if (trashMutation.current || exportInProgress.current || importReview.length) return
    setBusy(true)
    try {
      const result = await (recursive === undefined ? api.importBooks() : api.importFolder(recursive))
      if (!result) return
      const { imported, existing, failures, duplicates = [] } = result
      const count = imported.length
      if (!count && !existing.length && !failures.length && !duplicates.length) {
        if (recursive !== undefined) setNotice({ tone: 'normal', text: 'No EPUBs found in the selected folder.' })
        return
      }
      const book = imported[0] ?? existing[0]
      if (book) {
        updateTab({ query: '', selected: book.id })
        setInspector(true)
      }
      if (count) {
        setTotal(total => total + count)
        setRefresh(value => value + 1)
      }
      const summary = []
      if (count || !existing.length) summary.push(`Imported ${count} ${count === 1 ? 'book' : 'books'}.`)
      if (existing.length) summary.push(`${existing.length} ${existing.length === 1 ? 'file' : 'files'} already in the library.`)
      if (failures.length) summary.push(`${failures.length} could not be imported.`)
      if (duplicates.length) {
        setImportReview(duplicates)
        summary.push(`${duplicates.length} awaiting duplicate review.`)
      }
      setNotice({ tone: failures.length ? 'error' : 'normal', text: summary.join(' '), failures })
    } catch {
      setNotice({ tone: 'error', text: 'Could not start the import. Try again.' })
    } finally {
      setBusy(false)
    }
  }

  function reportImportReview(text: string) {
    setNotice(previous => ({ tone: previous?.failures?.length ? 'error' : 'normal', text, failures: previous?.failures }))
  }

  async function resolveImportDuplicate(action: ImportDuplicateAction, id?: string) {
    const duplicate = importReview[0]
    if (!duplicate) return
    const result = await api.resolveImportDuplicate(duplicate.token, action, id)
    setImportReview(queue => queue.slice(1))
    if (!result) {
      reportImportReview('Skipped the incoming EPUB.')
      return
    }
    updateTab({ query: '', selected: result.book.id })
    setInspector(true)
    if (result.added) setTotal(total => total + 1)
    setRefresh(value => value + 1)
    const text = action === 'replace' ? 'Replaced EPUB.' : action === 'attach' ? 'Attached EPUB.' :
      result.added ? 'Imported 1 book.' : 'This EPUB is already in the library.'
    reportImportReview(text)
  }

  function skipRemainingImportDuplicates() {
    setImportReview([])
    reportImportReview('Skipped the remaining EPUBs awaiting review.')
    void api.discardImportDuplicates().catch(() => {})
  }

  async function selectTheme(id: string) {
    const next = workspace?.themes.find(item => item.id === id)
    if (!next) return
    try {
      await api.setTheme(id)
      setTheme(next)
    } catch {
      setNotice({ tone: 'error', text: 'Could not save the theme.' })
    }
  }

  async function refreshPluginWorkspace() {
    await loadOfficialPlugins()
    try {
      const result = await api.workspace()
      setWorkspace(result)
      setTheme(result.themes.find(item => item.id === result.themeId) ?? defaultTheme)
      setThemeResourceRevision(value => value + 1)
    } catch {
      setNotice({ tone: 'error', text: 'Could not refresh the available themes.' })
    }
  }

  function runCommand(command: ExtensionCommand) {
    if (command.action === 'clear-search') setQuery('')
    search.current?.focus()
  }

  async function openBook(book: Book, format: BookFormat) {
    try {
      await api.openBook(book.id, format)
    } catch {
      setNotice({ tone: 'error', text: 'Could not open the book file. Check the file and your default reader.' })
    }
  }

  function showBookDetails(id: string) {
    setNotice(undefined)
    setDetailsId(id)
  }

  function openReader(book: Book) {
    setReader({ id: book.id, title: book.title, finished: book.readingStatus === 'finished' })
  }

  async function changeReadingStatus(id: string, status: ReadingStatus | null) {
    try {
      const updated = await api.setReadingStatus(id, status)
      setSelection(current => current?.id === id ? updated : current)
      setRefresh(value => value + 1)
      setReader(current => current?.id === id ? { ...current, finished: status === 'finished' } : current)
      return true
    } catch {
      setNotice({ tone: 'error', text: 'Could not save reading status.' })
      return false
    }
  }

  function hardcoverDuplicate(book: BookDetails) {
    if (!hardcoverEnabled || !book.hardcoverDuplicate) return null
    const other = book.hardcoverDuplicate.otherBook
    return <p className="hardcover-duplicate">Same Hardcover match as {other ?
      <button type="button" className="text-button" onClick={() => {
        updateTab({ selected: other.id })
        showBookDetails(other.id)
      }}><bdi>{other.title}{other.authors.length ? ` · ${other.authors.join(', ')}` : ''} · #{other.recordId}</bdi></button>
      : 'an unidentified local entry. Run Hardcover sync again to refresh the match.'}</p>
  }

  function bookActions(book: BookDetails, fullDetails = false) {
    return <>{hardcoverDuplicate(book)}<InspectorBook key={`${activeTab.id}:${book.id}`} book={book}
      open={format => void openBook(book, format)} save={metadata => saveBook(book.id, metadata)}
      read={fullDetails ? () => openReader(book) : undefined}
      showDetails={fullDetails ? undefined : () => showBookDetails(book.id)}
      convert={fullDetails ? () => setConversionTarget(book) : undefined}
      download={() => setDownloadTarget(book)} downloadCover={() => setCoverTarget(book)}
      attach={() => updateBookFile(book.id)} replace={format => updateBookFile(book.id, format)}
      changeFormats={(formats, restore) => changeBookFormats(book.id, formats, restore)}
      saveCopy={format => saveCopy(book.id, format)} exportUpdated={() => saveCopy(book.id, 'epub', true)}
      changeCover={remove => changeCover(book.id, remove)} />
      <ReadingStatusSelect key={book.id} status={book.readingStatus}
        change={async status => { await changeReadingStatus(book.id, status) }} />
      {hardcoverEnabled && typeof api.previewReadingSync === 'function' &&
        <button type="button" className="outline hardcover-reading-trigger" aria-haspopup="dialog"
          onClick={event => {
            event.currentTarget.focus({ preventScroll: true })
            setHardcoverReadingBook({ id: book.id, title: book.title })
          }}>Review Hardcover status…</button>}
    </>
  }

  const words = total === 1 ? 'book' : 'books'
  const operationFailures = notice?.failures ?? []
  const themeStyle = Object.fromEntries(themeColorNames.flatMap(name => {
    const value = theme.colors?.[name]
    return value ? [[`--${name}`, value]] : []
  }))
  const workspaceStyle = {
    ...themeStyle, '--sidebar-width': `${leftWidth}px`, '--inspector-width': `${rightWidth}px`, '--accent': theme.accent,
  } as CSSProperties
  return (
    <div className="app" data-layout={layout} data-theme={theme.appearance} data-theme-id={theme.id} style={workspaceStyle}>
      {theme.hasStylesheet && <link key={themeResourceRevision} rel="stylesheet" href={`passalibre-theme://theme/${theme.id}/style.css`} />}
      <header className="toolbar">
        <div className="brand"><img src={icon} alt="" /><span>Passalibre</span></div>
        <div className="search">
          <span aria-hidden="true">⌕</span>
          <input ref={search} type="search" aria-label="Search library" placeholder="Search library"
            value={trashOpen ? '' : query} maxLength={256} onChange={event => setQuery(event.target.value)}
            disabled={!workspace || trashOpen || trashBusy} />
        </div>
        <div className="import-actions">
          <ActionDropdown label={busy ? 'Importing…' : 'Add books'} disabled={busy || exporting || !workspace || trashOpen || trashBusy}>
            {close => <>
              <button className="text-button" onClick={() => { close(); void importBooks() }}>Import EPUBs…</button>
              <FolderImport disabled={false} pick={recursive => { close(); void importBooks(recursive) }} />
              <button className="text-button" disabled={!!checked} onClick={() => { close(); newBook() }}>New book</button>
            </>}
          </ActionDropdown>
          <select className="quiet-control layout-switch" aria-label="Workspace layout" value={layout}
            onChange={event => changeLayout(event.target.value === 'cover-first' ? 'cover-first' : 'catalog')}>
            <option value="catalog">Catalog sidebar</option>
            <option value="cover-first">Cover-first</option>
          </select>
          {coverFirst && <button type="button" className="quiet-control" aria-pressed={coverNavigation}
            onClick={() => setCoverNavigation(value => !value)}>Library</button>}
          <button type="button" className="quiet-control" aria-haspopup="dialog" disabled={!workspace}
            onClick={() => setReadingOpen(true)}>Reading</button>
          <button type="button" className="quiet-control" aria-haspopup="dialog" aria-label="Library Health"
            disabled={!workspace || trashOpen || trashBusy} onClick={() => health.show(true)}>Health</button>
          <button type="button" className="quiet-control" onClick={event => {
            event.currentTarget.focus({ preventScroll: true })
            setSettingsOpen(true)
          }}>Settings</button>
          <button type="button" className="quiet-control" aria-haspopup="dialog" onClick={event => {
            event.currentTarget.focus({ preventScroll: true })
            setPluginsOpen(true)
          }}>Plugins</button>
        </div>
      </header>
      <div className="workarea">
        {(coverFirst ? coverNavigation : sidebar) && (
          <>
            <aside className="sidebar" aria-label="Library navigation">
              <div className="section-name">Library</div>
              <button className="home-nav" aria-current={!trashOpen && activeTab.id === 0 ? 'page' : undefined}
                disabled={trashBusy} onClick={() => activateTab(0)}>
                <span aria-hidden="true">▥</span> All Books <small>{total}</small>
              </button>
              <button className="home-nav" aria-current={trashOpen ? 'page' : undefined}
                disabled={!workspace || busy || trashBusy} onClick={openTrash}>Trash</button>
              <nav className="catalog-navigation" aria-label="Catalog">
                <div className="section-name">Catalog</div>
                <button type="button" className="home-nav" disabled={!workspace || trashOpen || trashBusy}
                  onClick={() => openFilters('author')}>Authors</button>
                <button type="button" className="home-nav" disabled={!workspace || trashOpen || trashBusy}
                  onClick={() => openFilters('series')}>Series</button>
                <button type="button" className="home-nav" disabled={!workspace || trashOpen || trashBusy}
                  onClick={() => openFilters('tag')}>Tags</button>
              </nav>
              <div className="sidebar-bottom">
                <label className="section-name" htmlFor="theme">Appearance</label>
                <select id="theme" value={theme.id} onChange={event => void selectTheme(event.target.value)} disabled={!workspace}>
                  {(workspace?.themes ?? [defaultTheme]).map(item => <option key={item.id} value={item.id}>{item.name} ({item.appearance === 'dark' ? 'Dark' : 'Light'})</option>)}
                </select>
                {workspace?.commands.map(command => <button className="text-button" key={command.id}
                  disabled={trashOpen || trashBusy} onClick={() => runCommand(command)}>{command.label}</button>)}
                {Boolean(workspace?.extensionErrors.length) && <details className="extension-errors">
                  <summary>{workspace!.extensionErrors.length} extension errors</summary>
                  <ul>{workspace!.extensionErrors.map(error => <li key={error}>{error}</li>)}</ul>
                </details>}
              </div>
            </aside>
            <Divider label="Resize library sidebar" size={leftWidth} min={160} max={280} change={setLeftWidth} direction={1} />
          </>
        )}
        {trashOpen ? <TrashView api={api} refresh={refresh} busy={trashBusy} back={() => setTrashOpen(false)}
          restore={ids => changeTrash(ids, true)} /> : <main className="workspace" aria-label={activeTab.name} ref={panel}
          onScroll={event => {
            if (page?.total && restoredTab.current === activeTab.id) scroll.current[activeTab.id] = event.currentTarget.scrollTop
          }}>
          {session.tabs.length > 1 && <WorkspaceTabBar tabs={session.tabs} active={activeTab} canAdd={hasTabSpace(session)}
            activate={activateTab} close={id => applyTabAction(current => closeTab(current, id))}
            duplicate={copyTab} move={direction => setSession(current => moveTab(current, direction))}
            rename={name => { if (activeTab.id !== 0) updateTab({ name }) }} />}
          <div id="workspace-panel" role={session.tabs.length > 1 ? 'tabpanel' : undefined}
            aria-labelledby={session.tabs.length > 1 ? `workspace-tab-${activeTab.id}` : undefined}>
            <div className="workspace-heading">
              <div>
                <h1>{activeTab.name}</h1>
                <p>{narrowed ? `${page?.total ?? 0} of ${total} ${words}` : `${total} ${words}`}</p>
              </div>
              <div className="view-buttons">
                {canLoadOfficialPluginView(booklaneView) && <button type="button" className="outline"
                  disabled={!workspace || busy || trashBusy} onClick={() => showPluginView(booklaneView.id)}>
                  {booklaneView.view.actionLabel}
                </button>}
                <button className="outline" aria-pressed={!!checked} disabled={!workspace || busy || trashBusy || (!checked && !page?.total)}
                  onClick={() => setChecked(checked ? undefined : new Set())}>{checked ? 'Done selecting' : 'Select books'}</button>
                <div className="view-mode" role="group" aria-label="Library view">
                  <button className="outline" aria-pressed={view === 'covers'} onClick={() => setView('covers')}>Covers</button>
                  <button className="outline" aria-pressed={view === 'list'} onClick={() => setView('list')}>List</button>
                </div>
                <button type="button" className="outline" disabled={!workspace || trashBusy} onClick={() => openFilters()}>
                  {filterCount ? `Filters (${filterCount})…` : 'Filters…'}
                </button>
                <button type="button" className="outline" disabled={!workspace || trashBusy}
                  onClick={() => setSavedViewsOpen(true)}>Saved views…</button>
                {view === 'covers' && <select className="outline" aria-label="Group books" value={group ?? 'none'}
                  disabled={!workspace} onChange={event => {
                    resetActiveScroll()
                    const value = event.target.value
                    updateTab({ groupBy: isLibraryGroup(value) ? value : undefined })
                  }}>
                  <option value="none">Group by: None</option>
                  {[...Object.entries(libraryGroups).map(([value, label]) => ({ value, label })), ...pluginGroups]
                    .map(({ value, label }) => <option key={value} value={value}>Group by: {label}</option>)}
                </select>}
                {!group && <select className="outline" aria-label="Sort books" value={sort} disabled={!workspace} onChange={event => {
                  if (isBookSort(event.target.value) && event.target.value !== 'series') setSort(event.target.value)
                }}>
                  <option value="title-asc">Title (A–Z)</option>
                  <option value="title-desc">Title (Z–A)</option>
                  <option value="added-desc">Newest added</option>
                  <option value="added-asc">Oldest added</option>
                </select>}
                <button ref={newTabButton} className="outline" disabled={!hasTabSpace(session)} onClick={() => applyTabAction(addTab)}>New tab</button>
                {session.closed.length > 0 && <button className="outline" disabled={!hasTabSpace(session)}
                  onClick={() => applyTabAction(restoreTab)}>Reopen closed tab</button>}
                {!coverFirst && <><button className="outline" aria-pressed={sidebar} onClick={() => setSidebar(value => !value)}>Sidebar</button>
                <button className="outline" aria-pressed={inspector} disabled={!!checked}
                  onClick={() => setInspector(value => !value)}>Details</button></>}
              </div>
            </div>
            {checked && <div className="selection-bar">
              <span aria-live="polite">{checked.size} selected{checked.size === maxTrashBatch ? ' · Limit reached' : ''}</span>
              <button className="outline" disabled={!checked.size || trashBusy} onClick={() => setChecked(new Set())}>Clear selection</button>
              <button className="primary" disabled={!checked.size || busy || exporting || trashBusy}
                onClick={() => void changeTrash([...checked], false)}>Move to Trash</button>
              {checked.size === 2 && typeof api.mergeBooks === 'function' &&
                <button type="button" className="outline" disabled={busy || exporting || trashBusy}
                  onClick={() => void previewMerge([...checked])}>Merge books…</button>}
              <button className="outline" disabled={!checked.size || busy || exporting || trashBusy}
                onClick={() => setBulkEdit([...checked])}>Edit selected metadata…</button>
              {androidSyncEnabled && <button className="outline" disabled={!checked.size || busy || exporting || trashBusy}
                onClick={event => {
                  event.currentTarget.focus({ preventScroll: true })
                  setAndroidSendIds([...checked])
                  setAndroidSyncOpen(true)
                }}>Send to Android…</button>}
              <ExportSelection disabled={!checked.size || busy || exporting || trashBusy}
                start={options => void exportBooks([...checked], options)} />
            </div>}
            {workspace && page && page.total > 0 ? (
              <VirtualBookGrid key={`${activeTab.id}:${view}:${refresh}:${pageKey}`} view={view} minTileWidth={coverFirst ? 174 : undefined} firstPage={page} container={panel.current}
                restoreScroll={scroll.current[activeTab.id] ?? 0} onRestored={() => { restoredTab.current = activeTab.id }}
                loadPage={loadPage} editSeries={group === 'series' && !checked ? setSeriesToEdit : undefined} renderBook={item => {
                  const pressed = checked ? checked.has(item.id) : selected === item.id
                  return <button className={`${view === 'list' ? 'book-row' : 'book-tile'}${pressed ? ' selected' : ''}${checked ? ' bulk-choice' : ''}`}
                    aria-pressed={pressed} disabled={!!checked && (trashBusy || (!pressed && checked.size === maxTrashBatch))}
                    onClick={() => checked ? toggleBook(item.id) : selectBook(item)}
                    onDoubleClick={() => {
                      if (checked) return
                      selectBook(item)
                      showBookDetails(item.id)
                    }}>
                    {view === 'covers' && <Cover book={item} />}
                    <strong>{item.title}</strong>
                    <span>{item.authors.join(', ') || 'Unknown author'}</span>
                    {checked && <span aria-hidden="true" className="selection-check">{pressed ? '✓' : ''}</span>}
                  </button>
                }} />
            ) : (
              <div className="empty">
                {workspace ? !page && !searchFailed ? <p>Searching library…</p>
                  : !page ? <><p>Search unavailable</p>
                    <button className="outline" onClick={() => setRefresh(value => value + 1)}>Retry search</button></> : <>
                  <img src={icon} alt="" /><h2>{narrowed ? 'No matching books' : 'Your library is empty'}</h2>
                  <button className="outline" disabled={busy || trashBusy}
                    onClick={filterCount ? () => applyFilters({}, true) : narrowed ? () => setQuery('') : () => void importBooks()}>
                    {filterCount ? (query.trim() ? 'Clear search and filters' : 'Clear filters') : narrowed ? 'Clear search' : 'Import your first EPUB'}
                  </button>
                </> : <p>{notice ? 'Library unavailable' : 'Opening library…'}</p>}
              </div>
            )}
          </div>
        </main>}
        {!coverFirst && inspector && !trashOpen && !checked && (
          <div className="inspector-wrap">
            <Divider label="Resize book details" size={rightWidth} min={200} max={340} change={setRightWidth} direction={-1} />
            <aside className="inspector" aria-label="Book details">
              {creatingTab === activeTab.id ? <MetadataEditor key={activeTab.id} save={createBook}
                close={() => setCreatingTab(current => current === activeTab.id ? undefined : current)} />
                : book ? bookActions(book)
                : <p className="inspector-empty">{selected ? 'Loading book details…' : 'Select a book to see its details.'}</p>}
            </aside>
          </div>
        )}
      </div>
      <div className="workspace-footer">
        {coverFirst && !trashOpen && !checked && book && <div className="cover-selection" aria-label="Selected book actions" role="group">
          <strong dir="auto">{book.title}</strong>
          {hardcoverDuplicate(book)}
          {book.formats.includes('epub') ? <button type="button" className="primary" aria-keyshortcuts="V"
            onClick={() => openReader(book)}>Read EPUB</button>
            : book.formats.includes('pdf') && <button type="button" className="primary" onClick={() => void openBook(book, 'pdf')}>Open PDF</button>}
          <button type="button" className="quiet-control" onClick={event => {
            event.currentTarget.focus()
            setEditingBook(book)
          }}>Edit details</button>
          <ActionDropdown key={book.id} label="More" name="More book actions" above>{close => <>
            <button type="button" className="text-button" onClick={() => { close(); showBookDetails(book.id) }}>Book details…</button>
            <button type="button" className="text-button" onClick={() => { close(); setDownloadTarget(book) }}>Download metadata…</button>
            <button type="button" className="text-button" onClick={() => { close(); setCoverTarget(book) }}>Download cover…</button>
          </>}</ActionDropdown>
        </div>}
        <StatusBar tone={!busy && !exporting ? notice?.tone : undefined} pluginItems={setStatusTarget}
          message={busy ? 'Importing EPUBs…' : exporting ? 'Exporting books…' :
            notice?.text ?? (workspace ? 'Local library' : 'Opening library…')}
          actions={<>
            {health.status.progress && <StatusItem label={`Health · ${health.status.progress.completed}/${health.status.progress.total}`}
              onActivate={() => health.show(true)} />}
            {!busy && !exporting && operationFailures.length > 0 &&
            <OperationFailures failures={operationFailures} operation={notice?.operation ?? 'import'} />}</>} />
      </div>
      {health.open && <LibraryHealth api={api} status={health.status} start={health.start} close={() => health.show(false)}
        replace={updateBookFile}
        edit={setEditingBook} lookup={setDownloadTarget} covers={setCoverTarget} merge={previewMerge}
        order={setSeriesToEdit} bulk={setHealthBulk} cover={item => <Cover book={item} compact />} />}
      {healthBulk && <BulkMetadata count={healthBulk.length} preview={healthBulk}
        save={change => saveBulkMetadata(healthBulk.map(book => book.id), {
          ...change, expectedModified: healthBulk.map(book => book.lastModified),
        })} close={() => setHealthBulk(undefined)} />}
      {typeof api.pluginCall === 'function' && <OfficialPluginViews plugins={officialPlugins} active={activePluginView}
        showView={showPluginView} closeView={closePluginView} refreshLibrary={refreshPluginLibrary} api={api}
        selection={{ currentId: selected, currentTitle: book?.title, selectedIds: checked ? [...checked] : [] }}
        statusTarget={statusTarget} />}
      {coverFirst && !trashOpen && creatingTab === activeTab.id && <WorkspaceDialog title="New book" actions={null}
        close={() => setCreatingTab(undefined)}>
        <MetadataEditor save={createBook} close={() => setCreatingTab(undefined)} />
      </WorkspaceDialog>}
      {importReview[0] && <ImportReview key={importReview[0].token} duplicate={importReview[0]} remaining={importReview.length}
        resolve={resolveImportDuplicate} skipRemaining={skipRemainingImportDuplicates} />}
      {editingBook && <WorkspaceDialog title="Edit book details" description={editingBook.title} actions={null}
        close={() => setEditingBook(undefined)}>
        <MetadataEditor book={editingBook} save={metadata => saveBook(editingBook.id, metadata)} close={() => setEditingBook(undefined)} />
      </WorkspaceDialog>}
      {detailsId && <WorkspaceDialog className="book-details-dialog" title="Book details"
        close={() => setDetailsId(undefined)} actions={<>
          {notice && <span role={notice.tone === 'error' ? 'alert' : 'status'} className="book-detail-notice">{notice.text}</span>}
          <button type="button" className="primary" onClick={() => setDetailsId(undefined)}>Close details</button>
        </>}>
        <div className="book-details-content">{details ? bookActions(details, true) : <p role="status">Loading book details…</p>}</div>
      </WorkspaceDialog>}
      {hardcoverEnabled && hardcoverReadingBook && <HardcoverReadingSync
        key={hardcoverReadingBook.id} api={api} {...hardcoverReadingBook}
        close={() => setHardcoverReadingBook(undefined)}
        settings={() => { setHardcoverReadingBook(undefined); setPluginSettings('hardcover') }}
        synced={(direction, updated) => {
          if (updated) {
            setSelection(current => current?.id === updated.id ? updated : current)
            setRefresh(value => value + 1)
          }
          setNotice({ tone: 'normal', text: direction === 'push' ?
            'Reading status sent to Hardcover.' : 'Reading status copied to Passalibre.' })
          setHardcoverReadingBook(undefined)
        }} />}
      {readingOpen && <ReadingDashboard load={api.readingShelf} cover={item => <Cover book={item} compact />}
        open={item => {
          setReadingOpen(false)
          if (item.formats.includes('epub')) openReader(item)
          else { selectBook(item); showBookDetails(item.id) }
        }} close={() => setReadingOpen(false)} />}
      {reader && <EpubReader key={reader.id} id={reader.id} title={reader.title} finished={reader.finished}
        read={api.readEpubChapter} readPercentage={api.readEpubAtPercentage}
        onOpened={typeof api.recordReadingOpen === 'function' ? async () => {
          await api.recordReadingOpen(reader.id)
          setRefresh(value => value + 1)
          const updated = await api.bookDetails(reader.id)
          if (updated) setSelection(current => current?.id === reader.id ? updated : current)
        } : undefined}
        onFinished={typeof api.setReadingStatus === 'function' ? () => changeReadingStatus(reader.id, 'finished') : undefined}
        close={() => setReader(undefined)} />}
      {conversionTarget && <BookConversion title={conversionTarget.title} convert={() => convertBook(conversionTarget.id)}
        close={() => setConversionTarget(undefined)} />}
      {seriesToEdit && <SeriesOrder key={seriesToEdit} name={seriesToEdit} load={api.seriesOrder}
        save={async entries => {
          const updated = await api.saveSeriesOrder(seriesToEdit, entries)
          if (updated) setRefresh(value => value + 1)
          setNotice({ tone: 'normal', text: 'Series order saved.' })
        }} close={() => setSeriesToEdit(undefined)} />}
      {bulkEdit && <BulkMetadata count={bulkEdit.length} save={change => saveBulkMetadata(bulkEdit, change)}
        close={() => setBulkEdit(undefined)} />}
      {coverTarget && <CoverDownload key={coverTarget.id} book={coverTarget} api={api}
        apply={(token, index) => applyCover(coverTarget.id, token, index)} close={() => setCoverTarget(undefined)} />}
      {downloadTarget && <MetadataDownload key={downloadTarget.id} book={downloadTarget} lookup={api.lookupBookMetadata}
        loadMatch={api.loadMetadataMatch} lookupPlugin={api.lookupPluginMetadata} openPlugin={setPluginSettings}
        hardcoverEnabled={hardcoverEnabled}
        save={metadata => saveBook(downloadTarget.id, metadata)} close={() => setDownloadTarget(undefined)}
        openSettings={() => setSettingsOpen(true)} />}
      {filtersOpen && <LibraryFilters filters={filters} initialBrowse={browseFilter} loadOptions={api.bookFilterOptions} apply={applyFilters} close={() => setFiltersOpen(false)} />}
      {mergePreview && <WorkspaceDialog title="Merge books" close={trashBusy ? undefined : () => setMergePreview(undefined)}
        actions={<>
          <button type="button" className="outline" disabled={trashBusy} onClick={() => setMergePreview(undefined)}>Cancel</button>
          <button type="button" className="primary" disabled={trashBusy} onClick={async () => {
            if (await changeTrash([mergePreview.duplicate.id], false, mergePreview.keep.id)) setMergePreview(undefined)
          }}>Merge books</button>
        </>}>
        <label>Keep entry
          <select value={mergePreview.keep.id} disabled={trashBusy} onChange={() =>
            setMergePreview({ keep: mergePreview.duplicate, duplicate: mergePreview.keep })}>
            {[mergePreview.keep, mergePreview.duplicate].map(book =>
              <option key={book.id} value={book.id}>{book.title} · {book.authors.join(', ') || 'Unknown author'} · {book.formats.map(format => format.toUpperCase()).join(', ') || 'No files'} · #{book.recordId}</option>)}
          </select>
        </label>
        {[mergePreview.keep, mergePreview.duplicate].map((entry, index) => <div key={entry.id} className="health-comparison">
          <Cover book={entry} compact />
          <div><strong>{index ? 'Move to Trash' : 'Keep'} · #{entry.recordId} · {entry.title}</strong>
            <div>{[entry.authors.join(', '), entry.additional.publisher, entry.additional.publicationDate,
              entry.additional.languages?.join(', '), entry.additional.identifiers?.map(item => item.value).join(', '),
              ...entry.formats.map(format => format.toUpperCase() + ' ' + entry.formatSizes[format] + ' bytes')].filter(Boolean).join(' · ')}</div>
          </div>
        </div>)}
        <p>The chosen entry keeps its existing files. Available formats it lacks are copied from the duplicate.</p>
        <p>“{mergePreview.duplicate.title}” and its original files will move to Trash.</p>
        {notice?.tone === 'error' && <p role="alert">{notice.text}</p>}
      </WorkspaceDialog>}
      {savedViewsOpen && <SavedViewsDialog views={savedViews} active={{ query, filters, sort, view, groupBy: savedGroup }}
        canOpen={hasTabSpace(session)} change={changeSavedViews} open={openSavedView} close={() => setSavedViewsOpen(false)} />}
      {settingsOpen && <NetworkSettings api={api} close={() => setSettingsOpen(false)}
        openBackup={() => { setSettingsOpen(false); setBackupOpen(true) }} />}
      {backupOpen && <LibraryBackup api={api} close={() => setBackupOpen(false)} />}
      {pluginsOpen && <PluginsDialog api={api} close={() => setPluginsOpen(false)} openPlugin={setPluginSettings}
        officialPlugins={officialPlugins} pluginsLoadFailed={pluginsLoadFailed} refreshPlugins={refreshPluginWorkspace} refreshCommunity={loadCommunityPlugins}
        openAndroidSync={() => setAndroidSyncOpen(true)} openBooklane={() => setBooklaneOpen(true)}
        openPluginView={showPluginView} />}
      {booklaneEnabled && booklaneOpen && <BooklaneSettings api={api} close={() => setBooklaneOpen(false)} />}
      <AndroidSync api={api} open={androidSyncEnabled && androidSyncOpen} ids={androidSendIds} onImported={count => {
        setTotal(total => total + count)
        setRefresh(value => value + 1)
      }} close={() => {
        setAndroidSyncOpen(false)
        setAndroidSendIds(undefined)
      }} />
      {selectedPlugin && <PluginSettings api={api} plugin={selectedPlugin} close={() => setPluginSettings(undefined)} />}
    </div>
  )
}

const root = document.getElementById('root')!
if (window.passalibre) {
  const api = window.passalibre
  const mount = () => createRoot(root).render(<App api={api} />)
  if (typeof api.restoredWorkspace === 'function') {
    void loadRestoredWorkspace(api).catch(() => {
      console.warn('Could not initialize the restored reading workspace.')
    }).then(mount)
  } else mount()
} else {
  root.querySelector('[role=status]')!.textContent = 'Passalibre could not connect to the local library. Restart the app and check application.log if the problem persists.'
}
