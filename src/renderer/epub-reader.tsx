import { useEffect, useRef, useState } from 'react'
import type { DesktopApi } from '../shared/contracts'
import type { EpubChapter } from '../shared/epub-reader'
import { WorkspaceDialog } from './workspace-dialog'

export function EpubReader({ id, title, read, close }: {
  id: string; title?: string; read: DesktopApi['readEpubChapter']; close: () => void
}) {
  const [index, setIndex] = useState(0)
  const [chapter, setChapter] = useState<EpubChapter>()
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const total = chapter?.total ?? 0
  const ready = chapter?.index === index

  useEffect(() => {
    let active = true
    void read(id, index).then(value => {
      if (active) setChapter(value)
    }).catch((error: unknown) => {
      if (!active) return
      const text = error instanceof Error
        ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : ''
      setError(text || 'Could not open the EPUB.')
    })
    return () => { active = false }
  }, [id, index, read])

  useEffect(() => {
    if (ready && index > 0) heading.current?.focus()
  }, [ready, index])

  function navigate(next: number) {
    if (next < 0 || next >= total || next === index) return
    setError('')
    setIndex(next)
  }

  return <WorkspaceDialog className="reader-dialog" title="EPUB reader" description={title} close={close} actions={<>
    <button type="button" className="outline" disabled={!ready || index === 0} onClick={() => navigate(index - 1)}>Previous</button>
    {total > 0 && <label className="reader-position">Section <select value={index}
      onChange={event => navigate(Number(event.target.value))}>
      {Array.from({ length: total }, (_, number) => <option key={number} value={number}>{number + 1} of {total}</option>)}
    </select></label>}
    <button type="button" className="outline" disabled={!ready || index >= total - 1} onClick={() => navigate(index + 1)}>Next</button>
    <button type="button" className="primary" onClick={close}>Close reader</button>
  </>}>
    {error ? <p role="alert">{error}</p> : ready && chapter ? <article className="reader-chapter"
      onKeyDown={event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          navigate(index + (event.key === 'ArrowLeft' ? -1 : 1))
        }
      }}>
      <h3 ref={heading} tabIndex={0} dir="auto">{chapter.title || `Section ${index + 1}`}</h3>
      {chapter.blocks.map((block, number) => <p key={number} dir="auto">{block}</p>)}
      {chapter.blocks.length === 0 && <p>This section has no readable text.</p>}
      {chapter.truncated && <p role="status">This section exceeds the reader’s text limit.</p>}
    </article> : <p role="status">Opening EPUB…</p>}
  </WorkspaceDialog>
}
