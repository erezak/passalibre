import { useState } from 'react'
import type { AndroidSyncDevice, AndroidSyncPreview, AndroidSyncResult } from '../shared/android-sync'
import type { DesktopApi } from '../shared/contracts'
import { WorkspaceDialog } from './workspace-dialog'

const visiblePaths = 20

function PreviewPaths({ label, paths }: { label: string; paths: string[] }) {
  if (!paths.length) return <p>{label} (0)</p>
  return <details>
    <summary>{label} ({paths.length})</summary>
    <ul>{paths.slice(0, visiblePaths).map((path, index) => <li key={index} dir="auto">{path}</li>)}</ul>
    {paths.length > visiblePaths && <p>{paths.length - visiblePaths} more paths</p>}
  </details>
}

export function AndroidSync({ api, open, ids, close }: { api: DesktopApi; open: boolean; ids?: string[]; close: () => void }) {
  const [tool, setTool] = useState('')
  const [desktopFolder, setDesktopFolder] = useState('')
  const [devices, setDevices] = useState<AndroidSyncDevice[]>([])
  const [serial, setSerial] = useState('')
  const [androidFolder, setAndroidFolder] = useState('Books')
  const [preview, setPreview] = useState<AndroidSyncPreview>()
  const [result, setResult] = useState<AndroidSyncResult>()
  const [working, setWorking] = useState('')
  const [error, setError] = useState('')
  const [deviceScanComplete, setDeviceScanComplete] = useState(false)

  function clearReview() {
    setPreview(undefined)
    setResult(undefined)
    setError('')
  }

  async function run(progress: string, fallback: string, action: () => Promise<void>) {
    if (working) return
    clearReview()
    setWorking(progress)
    try {
      await action()
    } catch (error) {
      const detail = error instanceof Error
        ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : ''
      setError(detail || fallback)
    } finally {
      setWorking('')
    }
  }

  function chooseTool() {
    return run('Choosing ADB…', 'Could not select ADB. Choose it from Android SDK Platform-Tools.', async () => {
      const selected = await api.chooseAndroidSyncTool()
      if (!selected) return
      setTool(selected)
      setDevices([])
      setSerial('')
      setDeviceScanComplete(false)
    })
  }

  function chooseFolder() {
    return run('Choosing a folder…', 'Could not select a desktop exchange folder. Choose a folder you can write to.', async () => {
      const selected = await api.chooseAndroidSyncFolder()
      if (selected) setDesktopFolder(selected)
    })
  }

  function refreshDevices() {
    return run('Checking USB devices…', 'Could not check USB devices. Reconnect the device and check USB debugging.', async () => {
      setDeviceScanComplete(false)
      setDevices([])
      setSerial('')
      const found = await api.androidSyncDevices()
      setDevices(found)
      setSerial(found.find(device => device.serial === serial)?.serial ?? (found.length === 1 ? found[0].serial : ''))
      setDeviceScanComplete(true)
    })
  }

  const canPreview = Boolean(tool && (ids || desktopFolder) && serial && androidFolder.trim())
  const canApply = preview && (preview.toAndroid.length > 0 || preview.toDesktop.length > 0)

  function dismiss() {
    clearReview()
    close()
  }

  if (!open) return null
  return <WorkspaceDialog title={ids ? 'Send books to Android' : 'Android Folder Sync'} className="android-sync" close={working ? undefined : dismiss} actions={<>
    <button className="outline" type="button" disabled={Boolean(working)} onClick={dismiss}>Close</button>
    <button className={canApply ? 'outline' : 'primary'} type="button" disabled={Boolean(working) || !canPreview}
      onClick={() => void run('Checking files…', 'Could not preview the transfer. Check the Android folder and USB connection.', async () => {
        setPreview(await api.previewAndroidSync(serial, androidFolder, ids))
      })}>{ids ? 'Preview transfer' : 'Preview sync'}</button>
    {canApply && <button className="primary" type="button" disabled={Boolean(working)}
      onClick={() => void run('Copying files…', 'Could not complete the copy. Check the USB connection and preview again.', async () => {
        setResult(await api.applyAndroidSync(preview.token))
      })}>Copy files</button>}
  </>}>
    <div className="metadata-editor">
      {ids ? <p>Send active EPUB and PDF files from {ids.length} selected {ids.length === 1 ? 'book' : 'books'} to an Android folder. Existing files are preserved.</p>
        : <p>Copy EPUB and PDF files between a desktop exchange folder and an Android device over USB. Both folders include their subfolders. Sync skips conflicts, never deletes or overwrites files, and leaves your managed library unchanged.</p>}
      <p>Connect Android with a USB data cable, enable USB debugging, and allow debugging for this computer on the device.</p>
      <fieldset disabled={Boolean(working)}>
        <div className="android-sync-picker">
          <button className="outline" type="button" data-dialog-focus onClick={() => void chooseTool()}>Choose ADB…</button>
          <span dir="auto">{tool || 'Choose the adb executable from Android SDK Platform-Tools.'}</span>
        </div>
        {!ids && <div className="android-sync-picker">
          <button className="outline" type="button" onClick={() => void chooseFolder()}>Choose desktop folder…</button>
          <span dir="auto">{desktopFolder || 'Choose an exchange folder for your books.'}</span>
        </div>}
        <div className="android-sync-picker">
          <button className="outline" type="button" disabled={!tool} onClick={() => void refreshDevices()}>Refresh USB devices</button>
          {deviceScanComplete && !devices.length && <span role="status">No authorized USB devices. Unlock Android, allow USB debugging, and refresh.</span>}
        </div>
        <label>Android USB device<select value={serial} disabled={!devices.length} onChange={event => {
          clearReview()
          setSerial(event.target.value)
        }}>
          <option value="" disabled>Select a device</option>
          {devices.map(device => <option key={device.serial} value={device.serial}>{device.label}</option>)}
        </select></label>
        <label>Folder in Android shared storage<input value={androidFolder} aria-describedby="android-sync-folder-help"
          spellCheck={false} autoComplete="off" onChange={event => {
            clearReview()
            setAndroidFolder(event.target.value)
          }} /></label>
        <p id="android-sync-folder-help">Use a relative path such as Books or Books/Reading.</p>
      </fieldset>
      {working && <p role="status">{working}</p>}
      {error && <p className="metadata-error" role="alert">{error}</p>}
      {preview && <section className="android-sync-review" aria-label="Sync preview">
        <p role="status">{preview.toAndroid.length} to copy to Android, {!ids && `${preview.toDesktop.length} to copy to desktop, `} {preview.conflicts.length} {preview.conflicts.length === 1 ? 'conflict' : 'conflicts'}, {preview.unchanged} unchanged.</p>
        <PreviewPaths label="Copy to Android" paths={preview.toAndroid} />
        {!ids && <PreviewPaths label="Copy to desktop" paths={preview.toDesktop} />}
        <PreviewPaths label="Skip conflicts" paths={preview.conflicts} />
        {ids && <PreviewPaths label="No available file" paths={preview.unavailable ?? []} />}
      </section>}
      {result && <section className="android-sync-review" aria-label="Copy results">
        <p role="status">Copied {result.copied} {result.copied === 1 ? 'file' : 'files'}. {result.failures.length} failed.</p>
        {result.failures.length > 0 && <ul>{result.failures.map(({ path, reason }, index) =>
          <li key={index} dir="auto"><strong>{path}</strong> — {reason}</li>)}</ul>}
      </section>}
    </div>
  </WorkspaceDialog>
}
