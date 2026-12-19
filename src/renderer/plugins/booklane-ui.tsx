/* @jsxRuntime classic */
import type { AndroidSyncDevice } from '../../shared/android-sync'
import type { BooklaneSyncActivity, BooklaneSyncControl, BooklaneSyncPreview, BooklaneSyncProgressChoice, BooklaneSyncResult } from '../../shared/booklane-sync'
import type { BooklaneDeviceSync, BooklaneWorkspaceSync, OfficialPluginViewProps } from '../../shared/official-plugin-runtime'

export function createPluginView(
  React: typeof import('react'),
  WorkspaceDialog: typeof import('../workspace-dialog').WorkspaceDialog,
): import('react').ComponentType<OfficialPluginViewProps> {
  const { useEffect, useRef, useState } = React

  type Scope = 'current' | 'selected' | 'library'
  type Direction = BooklaneSyncProgressChoice['direction']
  const pairingCodePattern = /^[0-9a-f]{32}$/

  function TransferList({ label, books }: { label: string; books: string[] }) {
    if (!books.length) return null
    return <details>
      <summary>{label} ({books.length})</summary>
      <ul>{books.map((title, index) => <li key={index} dir="auto">{title}</li>)}</ul>
    </details>
  }

  function CopyList({ label, books, copies, toggle }: {
    label: string
    books: BooklaneSyncPreview['toDesktop']
    copies: Set<number>
    toggle: (ids: number[], copy: boolean) => void
  }) {
    if (!books.length) return null
    const count = books.filter(({ id }) => copies.has(id)).length
    return <details>
      <summary>{label} ({count}/{books.length} selected)</summary>
      {books.length > 1 && <button type="button" className="outline"
        onClick={() => toggle(books.map(({ id }) => id), count !== books.length)}>
        {count === books.length ? 'Deselect all' : 'Select all'}
      </button>}
      <ul className="booklane-copy-list">{books.map(({ id, title }) => <li key={id}>
        <label><input type="checkbox" checked={copies.has(id)} onChange={event => toggle([id], event.target.checked)} />
          <span dir="auto">{title}</span></label>
      </li>)}</ul>
    </details>
  }

  function sectionLabel(section?: number) {
    return section === undefined ? 'No saved position' : `Section ${section + 1}`
  }

  type ApprovedSync = {
    token: string
    updates: BooklaneSyncProgressChoice[]
    copies: number[]
    snapshot: ReturnType<BooklaneWorkspaceSync['snapshotReaderPositions']>
  }

  type SyncResult = { transfer: BooklaneSyncResult; positionsSaved: number; positionsChanged: number }

  function useBooklaneBackgroundSync(api: BooklaneDeviceSync, applyPositions: BooklaneWorkspaceSync['applyReaderPositions'], refreshLibrary: () => void) {
    const running = useRef(false)
    const [busy, setBusy] = useState(false)
    const [activity, setActivity] = useState<BooklaneSyncActivity | null>(null)
    const [result, setResult] = useState<SyncResult>()
    const [error, setError] = useState('')

    useEffect(() => {
      if (!busy) return
      let active = true
      let timer: ReturnType<typeof setTimeout>
      async function poll() {
        const progress = await api.booklaneSyncActivity().catch(() => null)
        if (!active) return
        if (progress) setActivity(progress)
        timer = setTimeout(() => void poll(), 400)
      }
      void poll()
      return () => { active = false; clearTimeout(timer) }
    }, [api, busy])

    function start({ token, updates, copies, snapshot }: ApprovedSync) {
      if (running.current) return false
      running.current = true
      setBusy(true)
      setActivity(null)
      setResult(undefined)
      setError('')
      void (async () => {
        try {
          const transfer = await api.applyBooklaneSync(token, updates, copies)
          if (transfer.received || transfer.attached) refreshLibrary()
          const eligible = snapshot.unchangedMatches(transfer.desktopPositions)
          const positionsChanged = transfer.desktopPositions.length - eligible.length
          setResult({ transfer, positionsSaved: 0, positionsChanged })
          setResult({ transfer, positionsSaved: applyPositions(eligible), positionsChanged })
        } catch (failure) {
          setError(failure instanceof Error
            ? failure.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
            : 'Could not complete the sync. Check the connection and preview again.')
        } finally {
          await api.endBooklaneWifi().catch(() => {})
          running.current = false
          setBusy(false)
        }
      })()
      return true
    }

    return { start, busy, activity, result, error, control: api.controlBooklaneSync }
  }

  function syncLabel(activity: BooklaneSyncActivity | null) {
    const state = activity?.state
    if (state === 'pausing') return 'Booklane · Pausing…'
    if (state === 'paused') return 'Booklane · Paused'
    if (state === 'stopping') return 'Booklane · Stopping…'
    if (!activity || activity.phase === 'checking') return 'Booklane · Checking sync…'
    return `Booklane · Syncing ${activity.current}/${activity.total}`
  }

  function BooklaneSyncStatus({ busy, activity, result, error, control, StatusItem, open, show, close }: ReturnType<typeof useBooklaneBackgroundSync> &
    Pick<OfficialPluginViewProps, 'StatusItem' | 'open' | 'show' | 'close'>) {
    const [controlError, setControlError] = useState('')
    if (!busy && !result && !error) return null
    const label = busy ? syncLabel(activity) : error ? 'Booklane · Sync failed'
      : result?.transfer.stopped ? 'Booklane · Sync stopped'
      : result?.transfer.failures.length ? 'Booklane · Sync finished with errors' : 'Booklane · Sync complete'
    const canControl = busy && activity && activity.state !== 'stopping'
    const canResume = activity?.state === 'paused' || activity?.state === 'pausing'
    async function request(action: BooklaneSyncControl) {
      setControlError('')
      try { await control(action) } catch { setControlError('Could not change the sync state. Try again.') }
    }
    return <>
      <StatusItem label={label} onActivate={show} />
      {open && <WorkspaceDialog title="Booklane sync" close={() => { setControlError(''); close() }} actions={<>
        {canControl && <>
          <button type="button" className="outline" onClick={() => void request(canResume ? 'resume' : 'pause')}>
            {canResume ? 'Resume' : 'Pause'}
          </button>
          <button type="button" className="outline" onClick={() => void request('stop')}>Stop</button>
        </>}
        <button type="button" className="outline" data-dialog-focus onClick={() => { setControlError(''); close() }}>Close</button>
      </>}>
        <p role="status">{label}</p>
        {busy && activity?.title && activity.phase !== 'checking' && <p>
          {activity.state === 'paused' ? 'Last item' :
            { sending: 'Sending', receiving: 'Receiving', positions: 'Syncing position for' }[activity.phase]} <bdi>{activity.title}</bdi>
        </p>}
        {busy && <p>Pause and Stop take effect after the current item finishes. Completed changes are kept.</p>}
        {(error || (busy && controlError)) && <p className="metadata-error" role="alert">{error || controlError}</p>}
        {result && <SyncSummary result={result} />}
      </WorkspaceDialog>}
    </>
  }

  function BooklaneLibrarySync({ api, currentId, currentTitle, selectedIds, startSync, close, snapshotReaderPositions }: {
    api: BooklaneDeviceSync
    snapshotReaderPositions: BooklaneWorkspaceSync['snapshotReaderPositions']
    currentId?: string
    currentTitle?: string
    selectedIds: string[]
    startSync: (request: ApprovedSync) => boolean
    close: () => void
  }) {
    const [scope, setScope] = useState<Scope>(selectedIds.length ? 'selected' : currentId ? 'current' : 'library')
    const [adb, setAdb] = useState('')
    const [mode, setMode] = useState<'wifi' | 'usb'>('wifi')
    const [nearby, setNearby] = useState<{ name: string; host: string; port: number }[]>()
    const [host, setHost] = useState('')
    const [port, setPort] = useState('')
    const [pairing, setPairing] = useState<{ handle: string; code: string }>()
    const [confirmedOnPhone, setConfirmedOnPhone] = useState(false)
    const [wifiHandle, setWifiHandle] = useState('')
    const [devices, setDevices] = useState<AndroidSyncDevice[]>()
    const [serial, setSerial] = useState('')
    const [code, setCode] = useState('')
    const [work, setWork] = useState('')
    const [error, setError] = useState('')
    const [review, setReview] = useState<{ preview: BooklaneSyncPreview; snapshot: ReturnType<BooklaneWorkspaceSync['snapshotReaderPositions']> }>()
    const [choices, setChoices] = useState<Record<number, Direction | undefined>>({})
    const [copies, setCopies] = useState(new Set<number>())

    useEffect(() => {
      if (mode !== 'wifi') return
      if (typeof api.discoverBooklane !== 'function') { setNearby([]); return }
      let active = true
      void api.discoverBooklane().then(found => {
        if (!active) return
        setNearby(found)
      }).catch(() => { if (active) setNearby([]) })
      return () => { active = false }
    }, [api, mode])

    useEffect(() => {
      if (!pairing || !confirmedOnPhone) return
      let active = true
      let timer: ReturnType<typeof setTimeout>
      const poll = async () => {
        try {
          const approved = await api.pollBooklaneWifi(pairing.handle)
          if (!active) return
          if (approved) {
            setWifiHandle(pairing.handle)
            setPairing(undefined)
          } else timer = setTimeout(poll, 1000)
        } catch {
          if (active) {
            setPairing(undefined)
            setError('Pairing was denied, expired, or disconnected. Start a new session in Booklane.')
          }
        }
      }
      void poll()
      return () => { active = false; clearTimeout(timer) }
    }, [api, pairing, confirmedOnPhone])

    function clearReview(discard = true) {
      if (discard && review) void api.discardBooklaneSync(review.preview.token).catch(() => {})
      setReview(undefined)
      setChoices({})
      setCopies(new Set())
      setError('')
    }

    async function run(status: string, fallback: string, action: () => Promise<void>) {
      if (work) return
      setError('')
      setWork(status)
      try {
        await action()
      } catch (failure) {
        let message = failure instanceof Error
          ? failure.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : ''
        const pairingCode = code.trim()
        if (pairingCodePattern.test(pairingCode)) message = message.replaceAll(pairingCode, '[pairing code]')
        setError(message || fallback)
      } finally {
        setWork('')
      }
    }

    function chooseAdb() {
      return run('Choosing ADB…', 'Could not select ADB.', async () => {
        const path = await api.chooseAndroidSyncTool()
        if (!path) return
        clearReview()
        setAdb(path)
        setDevices(undefined)
        setSerial('')
      })
    }

    function findDevices() {
      return run('Checking USB devices…', 'Could not check USB devices.', async () => {
        clearReview()
        setDevices(undefined)
        setSerial('')
        const found = await api.androidSyncDevices()
        setDevices(found)
        setSerial(found.find(device => device.serial === serial)?.serial ?? (found.length === 1 ? found[0].serial : ''))
      })
    }

    function previewSync() {
      return run('Checking books and reading positions…', 'Could not preview the sync. Check the connection.', async () => {
        clearReview()
        const pairingCode = code.trim()
        if (mode === 'usb' && !pairingCodePattern.test(pairingCode)) throw new Error('Enter the 32-character pairing code shown in Booklane.')
        const ids = scope === 'library' ? undefined : scope === 'selected' ? selectedIds : currentId ? [currentId] : []
        if (ids?.length === 0) throw new Error('Select at least one book before previewing.')
        const snapshot = snapshotReaderPositions()
        const positions = ids ? snapshot.positions.filter(({ id }) => ids.includes(id)) : snapshot.positions
        const preview = await api.previewBooklaneSync(mode === 'wifi' ? 'wifi:' + wifiHandle : serial, pairingCode, ids, positions)
        setCode('')
        setCopies(new Set([...preview.toDesktop, ...preview.toBooklane].map(({ id }) => id)))
        setReview({ preview, snapshot })
      })
    }

    function applySync() {
      if (!review) return
      const { preview, snapshot } = review
      const outgoing = preview.progress.flatMap(({ id, desktopBookId }) =>
        desktopBookId && choices[id] === 'booklane' && copyAllowsProgress(id) ? [desktopBookId] : [])
      if (!snapshot.unchangedIds(outgoing)) {
        clearReview()
        setError('Desktop reading progress changed. Preview again.')
        return
      }
      const updates = preview.progress.flatMap(({ id }) => {
        const direction = choices[id]
        return direction && copyAllowsProgress(id) ? [{ id, direction }] : []
      })
      if (startSync({ token: preview.token, updates, copies: [...copies], snapshot })) close()
    }

    const preview = review?.preview
    const pendingCopies = new Set([...(preview?.toDesktop ?? []), ...(preview?.toBooklane ?? [])].map(({ id }) => id))
    function copyAllowsProgress(id: number) {
      return !pendingCopies.has(id) || copies.has(id)
    }
    const hasChanges = copies.size > 0 || preview?.progress.some(({ id }) => choices[id] && copyAllowsProgress(id))
    const busy = Boolean(work)

    function toggleCopies(ids: number[], copy: boolean) {
      setCopies(previous => {
        const next = new Set(previous)
        for (const id of ids) {
          if (copy) next.add(id)
          else next.delete(id)
        }
        return next
      })
    }
    function dismiss() {
      clearReview()
      void api.endBooklaneWifi().catch(() => {})
      close()
    }

    function pairWifi() {
      return run('Connecting to Booklane…', 'Could not connect to Booklane.', async () => {
        clearReview()
        setWifiHandle('')
        setConfirmedOnPhone(false)
        setPairing(await api.beginBooklaneWifi(host.trim(), Number(port)))
      })
    }

    function refreshPhones() {
      if (typeof api.discoverBooklane !== 'function') return
      return run('Looking for Booklane…', 'Could not discover phones. Enter the address manually.', async () => {
        setNearby(await api.discoverBooklane())
      })
    }

    return <WorkspaceDialog title="Sync with Booklane" className="android-sync booklane-library-sync"
      close={busy ? undefined : dismiss} actions={<>
        <button type="button" className="outline" disabled={busy} onClick={dismiss}>Close</button>
        <button type="button" className={preview ? 'outline' : 'primary'} disabled={busy || (mode === 'wifi' ? !wifiHandle : !serial || !code.trim())}
          onClick={() => void previewSync()}>Preview sync</button>
        {preview && <button type="button" className="primary" disabled={busy || !hasChanges}
          onClick={() => void applySync()}>Apply sync</button>}
      </>}>
      <div className="metadata-editor">
        <p>On your phone, open Booklane → Settings → Passalibre sync, then allow desktop sync.</p>
        <fieldset disabled={busy}>
          <label>Connection<select value={mode} onChange={event => {
            clearReview()
            void api.endBooklaneWifi().catch(() => {})
            setPairing(undefined)
            setWifiHandle('')
            setMode(event.target.value === 'usb' ? 'usb' : 'wifi')
          }}>
            <option value="wifi">Wi-Fi</option>
            <option value="usb">Advanced: USB via ADB</option>
          </select></label>
          <label>Books to sync<select value={scope} data-dialog-focus onChange={event => {
            clearReview()
            setScope(event.target.value as Scope)
          }}>
            {currentId && <option value="current">{currentTitle ? `Current book · ${currentTitle}` : 'Current book'}</option>}
            {selectedIds.length > 0 && <option value="selected">Selected books ({selectedIds.length})</option>}
            <option value="library">Entire library</option>
          </select></label>
          <p>{scope === 'library'
            ? 'Include every book in Passalibre and discover new books from Booklane.'
            : 'Sync only the chosen books, including any missing EPUBs Booklane can supply for them.'}</p>
          {mode === 'wifi' ? <>
            <p>Keep both devices on the same local network. No USB cable or developer settings are needed.</p>
            <button type="button" className="outline" disabled={Boolean(pairing || wifiHandle)} onClick={() => void refreshPhones()}>Find phones again</button>
            {nearby === undefined ? <p role="status">Looking for Booklane…</p> : nearby.length > 0
              ? <label>Discovered phones<select disabled={Boolean(pairing || wifiHandle)} value={`${host}:${port}`} onChange={event => {
                const phone = nearby.find(item => `${item.host}:${item.port}` === event.target.value)
                if (phone) { setHost(phone.host); setPort(String(phone.port)); setWifiHandle('') }
              }}>
                <option value="">Select a phone</option>
                {nearby.map(phone => <option key={`${phone.host}:${phone.port}`} value={`${phone.host}:${phone.port}`}>
                  {phone.name} · {phone.host}:{phone.port}
                </option>)}
              </select></label>
              : <p>No phone found automatically. Enter the address shown in Booklane.</p>}
            <label>Phone IPv4 address<input disabled={Boolean(pairing || wifiHandle)} value={host} onChange={event => setHost(event.target.value)} /></label>
            <label>Port<input disabled={Boolean(pairing || wifiHandle)} inputMode="numeric" value={port} onChange={event => setPort(event.target.value)} /></label>
            {!wifiHandle && !pairing && <button type="button" disabled={!host.trim() || !port.trim()} onClick={() => void pairWifi()}>Pair with phone</button>}
            {pairing && <>
              <p role="status">Enter this code on your phone: <strong>{pairing.code}</strong></p>
              <button type="button" disabled={confirmedOnPhone} onClick={() => setConfirmedOnPhone(true)}>I confirmed on my phone</button>
            </>}
            {wifiHandle && <p role="status">Phone paired for this session.</p>}
            {(pairing || wifiHandle) && <button type="button" className="outline" onClick={() => {
              clearReview()
              void api.endBooklaneWifi().catch(() => {})
              setPairing(undefined)
              setWifiHandle('')
            }}>Disconnect</button>}
          </> : <>
          <p>Connect Android with a USB data cable and allow USB debugging for this computer.</p>
          <div className="android-sync-picker">
            <button type="button" className="outline" onClick={() => void chooseAdb()}>Choose ADB…</button>
            <span dir="auto">{adb || 'Choose the adb executable from Android SDK Platform-Tools.'}</span>
          </div>
          <div className="android-sync-picker">
            <button type="button" className="outline" onClick={() => void findDevices()}>Refresh USB devices</button>
            {devices && !devices.length && <span role="status">No authorized USB devices. Unlock Android, allow USB debugging, and refresh.</span>}
          </div>
          <label>Android USB device<select value={serial} disabled={!devices?.length} onChange={event => {
            clearReview()
            setSerial(event.target.value)
          }}>
            <option value="" disabled>Select a device</option>
            {devices?.map(device => <option key={device.serial} value={device.serial}>{device.label}</option>)}
          </select></label>
          <label>Booklane pairing code<input type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} value={code}
            onChange={event => {
              clearReview()
              setCode(event.target.value)
            }} /></label>
          </>}
        </fieldset>
        {work && <p role="status">{work}</p>}
        {error && <p className="metadata-error" role="alert">{error}</p>}
        {preview && <section className="android-sync-review" aria-label="Sync preview">
          <p role="status">{preview.toDesktop.filter(({ id }) => copies.has(id)).length} EPUBs to Passalibre, {preview.toBooklane.filter(({ id }) => copies.has(id)).length} EPUBs to Booklane, {preview.conflicts.length} conflicts to skip.</p>
          <CopyList label="Receive in Passalibre" books={preview.toDesktop} copies={copies} toggle={toggleCopies} />
          <CopyList label="Send to Booklane" books={preview.toBooklane} copies={copies} toggle={toggleCopies} />
          <TransferList label="Skip conflicts" books={preview.conflicts} />
          {preview.progress.length > 0 && <fieldset disabled={busy}>
            <legend>Reading positions</legend>
            <p>Each section number refers to that app’s copy. Choose a direction for each position you want to sync.</p>
            {preview.progress.map(position => <label className="booklane-sync-position" key={position.id}>
              <strong dir="auto">{position.title}</strong>
              <span>Passalibre · {sectionLabel(position.desktopSection)}<br />Booklane · {sectionLabel(position.booklaneSection)}</span>
              {!copyAllowsProgress(position.id) && <span>Select the EPUB copy above to sync its reading position.</span>}
              <select disabled={!copyAllowsProgress(position.id)} value={copyAllowsProgress(position.id) ? choices[position.id] ?? '' : ''} onChange={event => {
                const choice = event.target.value
                setChoices(previous => ({ ...previous, [position.id]: choice === 'desktop' || choice === 'booklane' ? choice : undefined }))
              }}>
                <option value="">Leave unchanged</option>
                {position.toDesktop && <option value="desktop">Use Booklane’s position in Passalibre</option>}
                {position.toBooklane && <option value="booklane">Use Passalibre’s position in Booklane</option>}
              </select>
            </label>)}
          </fieldset>}
        </section>}
      </div>
    </WorkspaceDialog>
  }

  function SyncSummary({ result }: { result: SyncResult }) {
    return <section className="android-sync-review" aria-label="Sync results">
      <p role="status">Added {result.transfer.received} books to Passalibre, added EPUBs to {result.transfer.attached} existing books, and sent {result.transfer.sent} EPUBs to Booklane.</p>
      <p>Saved {result.positionsSaved} positions in Passalibre and sent {result.transfer.progressSent} positions to Booklane.</p>
      {result.positionsChanged > 0 && <p>{result.positionsChanged === 1
        ? 'Kept the Passalibre position that changed since the preview.'
        : `Kept ${result.positionsChanged} Passalibre positions that changed since the preview.`}</p>}
      {result.transfer.failures.length > 0 && <ul>{result.transfer.failures.map(({ name, reason }, index) =>
        <li key={index} dir="auto"><strong>{name}</strong> — {reason}</li>)}</ul>}
    </section>
  }

  function BooklaneView({ booklaneSync, ...props }: OfficialPluginViewProps & { booklaneSync: BooklaneWorkspaceSync }) {
    const { device, selection, snapshotReaderPositions, applyReaderPositions } = booklaneSync
    const sync = useBooklaneBackgroundSync(device, applyReaderPositions, props.refreshLibrary)
    const [summary, setSummary] = useState(false)
    return <>
      <BooklaneSyncStatus {...sync} StatusItem={props.StatusItem} open={props.open && (summary || sync.busy)}
        show={() => { setSummary(true); props.show() }} close={() => { setSummary(false); props.close() }} />
      {props.open && !summary && !sync.busy &&
        <BooklaneLibrarySync api={device} {...selection} snapshotReaderPositions={snapshotReaderPositions}
          startSync={sync.start} close={props.close} />}
    </>
  }

  return function BooklanePluginView(props: OfficialPluginViewProps) {
    return props.booklaneSync ? <BooklaneView {...props} booklaneSync={props.booklaneSync} /> : null
  }
}
