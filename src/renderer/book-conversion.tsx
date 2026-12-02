import { useState } from 'react'
import { WorkspaceDialog } from './workspace-dialog'

export function BookConversion({ title, convert, close }: { title: string; convert: () => Promise<void>; close: () => void }) {
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')

  async function createPdf() {
    if (working) return
    setWorking(true)
    setError('')
    try {
      await convert()
      close()
    } catch (error) {
      setError(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') :
        'Could not convert this book.')
    } finally {
      setWorking(false)
    }
  }

  return <WorkspaceDialog title="Convert EPUB to PDF" description={title} close={working ? undefined : close} actions={<>
    <button className="outline" type="button" disabled={working} onClick={close}>Cancel</button>
    <button className="primary" type="button" disabled={working} onClick={() => void createPdf()}>
      {working ? 'Converting…' : 'Create PDF'}
    </button>
  </>}>
    <p>Attach a readable A4 PDF to this book alongside the original EPUB. The PDF contains text in reading order and omits images and publisher styling.</p>
    {working && <p role="status">Creating PDF…</p>}
    {error && <p className="metadata-error" role="alert">{error}</p>}
  </WorkspaceDialog>
}
