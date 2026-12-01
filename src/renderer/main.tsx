import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { defaultBookSort, isBookSort, legacyLibraryMessage, themeColorNames,
  type Book, type BookDetails, type BookFormat, type BookMetadata, type BookPage, type BookSort, type DesktopApi, type ExtensionCommand, type ImportResult, type Theme, type Workspace } from '../shared/contracts'
import icon from '../../resources/branding/icon.png'
import './style.css'
import { MetadataDetails, MetadataEditor } from './metadata-editor'
import { MetadataDownload } from './metadata-download'
import { VirtualBookGrid } from './virtual-book-grid'
import { WorkspaceTabBar } from './workspace-tab-bar'
import { addTab, closeTab, hasTabSpace, loadTabSession, moveTab, restoreTab, saveTabSession, type LibraryTab, type LibraryView, type TabSession } from './workspace-tabs'

declare global {
  interface Window { passalibre?: DesktopApi }
}

const defaultTheme: Theme = { id: 'passalibre.light', name: 'Parchment', appearance: 'light', accent: '#1b624c' }
const cachedSearches = 8

function Cover({ book, compact = false }: { book: Book; compact?: boolean }) {
  const [failedUrl, setFailedUrl] = useState('')
  const url = `passalibre-cover://book/${book.id}${book.coverRevision ? '?v=' + book.coverRevision : ''}`
  return (
    <div className={`cover${compact ? ' cover-compact' : ''}`} aria-hidden="true">
      <div className="cover-placeholder"><span /><strong>{book.title}</strong></div>
      {book.hasCover && url !== failedUrl && (
        <img key={url} src={url} alt="" loading="lazy" onError={() => setFailedUrl(url)} />
      )}
    </div>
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
    if (open && event.key === 'Escape') close()
  }}>
    <button className="outline" ref={trigger} aria-disabled={disabled} aria-expanded={open}
      onClick={() => { if (!disabled) setOpen(value => !value) }}>Import folder…</button>
    {open && <div className="folder-import-options" role="group" aria-label="Folder import options">
      <button className="text-button" onClick={() => { close(); pick(false) }}>This folder only</button>
      <button className="text-button" onClick={() => { close(); pick(true) }}>Include subfolders</button>
    </div>}
  </div>
}

function ImportFailures({ failures }: { failures: ImportResult['failures'] }) {
  const [open, setOpen] = useState(false)
  return <details className="import-failures" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>View import failures</summary>
    {open && <ul>{failures.map(({ name, reason }, index) => <li key={index}>{name} · {reason}</li>)}</ul>}
  </details>
}

function InspectorBook({ book, open, save, lookup, attach, replace, changeCover }: {
  book: BookDetails; open: (format: BookFormat) => void; save: (metadata: BookMetadata) => Promise<void>; attach: () => Promise<void>
  lookup: DesktopApi['lookupBookMetadata']
  replace: (format: BookFormat) => Promise<void>
  changeCover: (remove: boolean) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [attaching, setAttaching] = useState(false)
  const [replacing, setReplacing] = useState<BookFormat>()
  const [changingCover, setChangingCover] = useState(false)
  const unavailable = attaching || replacing !== undefined || changingCover
  const editButton = useRef<HTMLButtonElement>(null)
  const downloadButton = useRef<HTMLButtonElement>(null)
  const focusDownload = useRef(false)
  const returnFocus = useRef(false)

  useLayoutEffect(() => {
    if (!downloading && focusDownload.current) {
      focusDownload.current = false
      downloadButton.current?.focus()
    }
    if (!editing && returnFocus.current) {
      returnFocus.current = false
      editButton.current?.focus()
    }
  }, [editing, downloading])

  if (editing) return <MetadataEditor book={book} save={save} close={() => {
    returnFocus.current = true
    setEditing(false)
  }} />

  if (downloading) return <MetadataDownload book={book} lookup={lookup} save={save} close={() => {
    focusDownload.current = true
    setDownloading(false)
  }} />

  async function updateCover(remove: boolean) {
    setChangingCover(true)
    try { await changeCover(remove) } finally { setChangingCover(false) }
  }

  async function replaceFormat(format: BookFormat) {
    setReplacing(format)
    try { await replace(format) } finally { setReplacing(undefined) }
  }

  return <>
    <Cover book={book} compact />
    <h2>{book.title}</h2>
    <p>{book.authors.join(', ') || 'Unknown author'}</p>
    <div className="inspector-actions">
      {book.formats.map(format => <button key={format} className="primary" disabled={replacing !== undefined} onClick={() => open(format)}>
        {book.formats.length === 1 ? 'Open in reader' : `Open ${format.toUpperCase()}`}
      </button>)}
      {book.formats.length < 2 && <button className="outline" disabled={unavailable} onClick={async () => {
        if (attaching) return
        setAttaching(true)
        try { await attach() } finally { setAttaching(false) }
      }}>{attaching ? 'Attaching…' : 'Attach file…'}</button>}
      <button className="outline" ref={editButton} disabled={unavailable} onClick={() => setEditing(true)}>Edit details</button>
      <button className="outline" ref={downloadButton} disabled={unavailable}
        onClick={() => setDownloading(true)}>Download metadata…</button>
      {book.formats.length > 0 && <details className="inspector-options">
        <summary>Manage files</summary>
        {book.formats.map(format => <button key={format} className="outline" disabled={unavailable}
          onClick={() => void replaceFormat(format)}>
          {replacing === format ? 'Replacing…' : `Replace ${format.toUpperCase()}…`}
        </button>)}
      </details>}
      <details className="inspector-options">
        <summary>Cover options</summary>
        <button className="outline" disabled={unavailable} onClick={() => void updateCover(false)}>Choose cover…</button>
        {book.hasCover && <button className="outline" disabled={unavailable} onClick={() => void updateCover(true)}>Remove cover</button>}
      </details>
    </div>
    <MetadataDetails book={book} />
  </>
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
  const { query, selected, view = 'covers', sort = defaultBookSort } = activeTab
  const [total, setTotal] = useState(0)
  const [theme, setTheme] = useState(defaultTheme)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'normal' | 'error'; text: string; failures?: ImportResult['failures'] }>()
  const [refresh, setRefresh] = useState(0)
  const pageKey = `${sort}:${query}`
  const page = results?.revision === refresh ? results.pages.get(pageKey) : undefined
  const searchFailed = failedSearch?.key === pageKey && failedSearch.revision === refresh
  const [selection, setSelection] = useState<BookDetails | null>(null)
  const [sidebar, setSidebar] = useState(true)
  const [inspector, setInspector] = useState(true)
  const [creatingTab, setCreatingTab] = useState<number>()
  const [leftWidth, setLeftWidth] = useState(214)
  const [rightWidth, setRightWidth] = useState(282)
  const search = useRef<HTMLInputElement>(null)
  const book = selection?.id === selected ? selection : null
  const loadPage = useCallback((offset: number) => api.bookPage(query, offset, sort), [api, query, sort])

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
    if (!workspace || page) return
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
  }, [loadPage, page, pageKey, query, refresh, workspace])

  useEffect(() => {
    if (!selected) return
    let active = true
    void api.bookDetails(selected).then(details => {
      if (active) setSelection(details)
    }).catch(() => {
      if (active) setNotice({ tone: 'error', text: 'Could not load book details.' })
    })
    return () => { active = false }
  }, [api, selected, refresh])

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

  function resetActiveScroll() {
    restoredTab.current = null
    scroll.current[activeTab.id] = 0
    if (panel.current) panel.current.scrollTop = 0
  }

  function setQuery(value: string) {
    resetActiveScroll()
    updateTab({ query: value })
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
    setSession(current => ({ ...current, active: id }))
  }

  function applyTabAction(action: (current: TabSession) => TabSession) {
    focusTabs.current = true
    setSession(action)
  }

  function copyTab() {
    if (!hasTabSpace(session)) return
    scroll.current[session.nextId] = scroll.current[activeTab.id] ?? 0
    applyTabAction(current => addTab(current, activeTab))
  }

  function selectBook(item: Book) {
    setCreatingTab(undefined)
    updateTab({ selected: item.id })
    setInspector(true)
  }

  async function saveBook(id: string, metadata: BookMetadata) {
    const saved = await api.editBook(id, metadata)
    setSelection(current => current?.id === saved.id ? saved : current)
    setRefresh(value => value + 1)
    setNotice({ tone: 'normal', text: 'Book details saved.' })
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

  async function importBooks(recursive?: boolean) {
    setBusy(true)
    try {
      const result = await (recursive === undefined ? api.importBooks() : api.importFolder(recursive))
      if (!result) return
      const { imported, existing, failures } = result
      const count = imported.length
      if (!count && !existing.length && !failures.length) {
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
      setNotice({ tone: failures.length ? 'error' : 'normal', text: summary.join(' '), failures })
    } catch {
      setNotice({ tone: 'error', text: 'Could not start the import. Try again.' })
    } finally {
      setBusy(false)
    }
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

  function runCommand(command: ExtensionCommand) {
    if (command.action === 'clear-search') setQuery('')
    search.current?.focus()
  }

  async function openBook(id: string, format?: BookFormat) {
    try {
      await api.openBook(id, format)
    } catch {
      setNotice({ tone: 'error', text: 'Could not open the book file. Check the file and your default reader.' })
    }
  }

  const words = total === 1 ? 'book' : 'books'
  const importFailures = notice?.failures ?? []
  const themeStyle = Object.fromEntries(themeColorNames.flatMap(name => {
    const value = theme.colors?.[name]
    return value ? [[`--${name}`, value]] : []
  }))
  const workspaceStyle = {
    ...themeStyle, '--sidebar-width': `${leftWidth}px`, '--inspector-width': `${rightWidth}px`, '--accent': theme.accent,
  } as CSSProperties
  return (
    <div className="app" data-theme={theme.appearance} data-theme-id={theme.id} style={workspaceStyle}>
      {theme.hasStylesheet && <link rel="stylesheet" href={`passalibre-theme://theme/${theme.id}/style.css`} />}
      <header className="toolbar">
        <div className="brand"><img src={icon} alt="" /><span>Passalibre</span></div>
        <div className="search">
          <span aria-hidden="true">⌕</span>
          <input ref={search} type="search" aria-label="Search library" placeholder="Search library"
            value={query} maxLength={256} onChange={event => setQuery(event.target.value)} disabled={!workspace} />
        </div>
        <div className="import-actions">
          <button className="primary" disabled={busy || !workspace} onClick={() => void importBooks()}>
            {busy ? 'Importing…' : '+ Import EPUBs'}
          </button>
          <FolderImport disabled={busy || !workspace} pick={recursive => void importBooks(recursive)} />
        </div>
      </header>
      <div className="workarea">
        {sidebar && (
          <>
            <aside className="sidebar" aria-label="Library navigation">
              <div className="section-name">Library</div>
              <button className="home-nav" aria-current={activeTab.id === 0 ? 'page' : undefined} onClick={() => activateTab(0)}>
                <span aria-hidden="true">▥</span> All Books <small>{total}</small>
              </button>
              <div className="sidebar-bottom">
                <label className="section-name" htmlFor="theme">Appearance</label>
                <select id="theme" value={theme.id} onChange={event => void selectTheme(event.target.value)} disabled={!workspace}>
                  {(workspace?.themes ?? [defaultTheme]).map(item => <option key={item.id} value={item.id}>{item.name} ({item.appearance === 'dark' ? 'Dark' : 'Light'})</option>)}
                </select>
                {workspace?.commands.map(command => <button className="text-button" key={command.id} onClick={() => runCommand(command)}>{command.label}</button>)}
                <button className="text-button" disabled={!workspace} onClick={() => {
                  void api.openExtensionsFolder().catch(() => setNotice({ tone: 'error', text: 'Could not open the extensions folder.' }))
                }}>Open extensions folder</button>
                {Boolean(workspace?.extensionErrors.length) && <details className="extension-errors">
                  <summary>{workspace!.extensionErrors.length} extension errors</summary>
                  <ul>{workspace!.extensionErrors.map(error => <li key={error}>{error}</li>)}</ul>
                </details>}
              </div>
            </aside>
            <Divider label="Resize library sidebar" size={leftWidth} min={160} max={280} change={setLeftWidth} direction={1} />
          </>
        )}
        <main className="workspace" aria-label={activeTab.name} ref={panel}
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
                <p>{query ? `${page?.total ?? 0} of ${total} ${words}` : `${total} ${words}`}</p>
              </div>
              <div className="view-buttons">
                <button className="outline" disabled={!workspace} onClick={() => {
                  setCreatingTab(activeTab.id)
                  setInspector(true)
                }}>New book</button>
                <div className="view-mode" role="group" aria-label="Library view">
                  <button className="outline" aria-pressed={view === 'covers'} onClick={() => setView('covers')}>Covers</button>
                  <button className="outline" aria-pressed={view === 'list'} onClick={() => setView('list')}>List</button>
                </div>
                <select className="outline" aria-label="Sort books" value={sort} disabled={!workspace} onChange={event => {
                  if (isBookSort(event.target.value)) setSort(event.target.value)
                }}>
                  <option value="title-asc">Title (A–Z)</option>
                  <option value="title-desc">Title (Z–A)</option>
                  <option value="added-desc">Newest added</option>
                  <option value="added-asc">Oldest added</option>
                </select>
                <button ref={newTabButton} className="outline" disabled={!hasTabSpace(session)} onClick={() => applyTabAction(addTab)}>New tab</button>
                {session.closed.length > 0 && <button className="outline" disabled={!hasTabSpace(session)}
                  onClick={() => applyTabAction(restoreTab)}>Reopen closed tab</button>}
                <button className="outline" aria-pressed={sidebar} onClick={() => setSidebar(value => !value)}>Sidebar</button>
                <button className="outline" aria-pressed={inspector} onClick={() => setInspector(value => !value)}>Details</button>
              </div>
            </div>
            {workspace && page && page.total > 0 ? (
              <VirtualBookGrid key={`${activeTab.id}:${view}:${refresh}:${pageKey}`} view={view} firstPage={page} container={panel.current}
                restoreScroll={scroll.current[activeTab.id] ?? 0} onRestored={() => { restoredTab.current = activeTab.id }}
                loadPage={loadPage} renderBook={item => (
                  <button className={`${view === 'list' ? 'book-row' : 'book-tile'}${selected === item.id ? ' selected' : ''}`}
                    aria-pressed={selected === item.id} onClick={() => selectBook(item)}
                    onDoubleClick={() => { if (item.formats.length) void openBook(item.id) }}>
                    {view === 'covers' && <Cover book={item} />}
                    <strong>{item.title}</strong>
                    <span>{item.authors.join(', ') || 'Unknown author'}</span>
                  </button>
                )} />
            ) : (
              <div className="empty">
                {workspace ? !page && !searchFailed ? <p>Searching library…</p>
                  : !page ? <><p>Search unavailable</p>
                    <button className="outline" onClick={() => setRefresh(value => value + 1)}>Retry search</button></> : <>
                  <img src={icon} alt="" /><h2>{query ? 'No matching books' : 'Your library is empty'}</h2>
                  <button className="outline" disabled={busy} onClick={query ? () => setQuery('') : () => void importBooks()}>
                    {query ? 'Clear search' : 'Import your first EPUB'}
                  </button>
                </> : <p>{notice ? 'Library unavailable' : 'Opening library…'}</p>}
              </div>
            )}
          </div>
        </main>
        {inspector && (
          <div className="inspector-wrap">
            <Divider label="Resize book details" size={rightWidth} min={200} max={340} change={setRightWidth} direction={-1} />
            <aside className="inspector" aria-label="Book details">
              {creatingTab === activeTab.id ? <MetadataEditor key={activeTab.id} save={createBook}
                close={() => setCreatingTab(current => current === activeTab.id ? undefined : current)} />
                : book ? <InspectorBook key={`${activeTab.id}:${book.id}`} book={book}
                  open={format => void openBook(book.id, format)} save={metadata => saveBook(book.id, metadata)}
                  lookup={api.lookupBookMetadata}
                  attach={() => updateBookFile(book.id)} replace={format => updateBookFile(book.id, format)}
                  changeCover={remove => changeCover(book.id, remove)} />
                : <p className="inspector-empty">{selected ? 'Loading book details…' : 'Select a book to see its details.'}</p>}
            </aside>
          </div>
        )}
      </div>
      <footer className="status" data-tone={!busy ? notice?.tone : undefined}>
        <span aria-live="polite">{busy ? 'Importing EPUBs…' : notice?.text ?? (workspace ? 'Local library' : 'Opening library…')}</span>
        {!busy && importFailures.length > 0 && <ImportFailures failures={importFailures} />}
      </footer>
    </div>
  )
}

const root = document.getElementById('root')!
if (window.passalibre) {
  createRoot(root).render(<App api={window.passalibre} />)
} else {
  root.querySelector('[role=status]')!.textContent = 'Passalibre could not connect to the local library. Restart the app and check application.log if the problem persists.'
}
