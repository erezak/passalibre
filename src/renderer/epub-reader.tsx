import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { DesktopApi } from '../shared/contracts'
import { epubAccessibilityLabels, parseEpubPercentage, type EpubAccessibility, type EpubAccessibilityField, type EpubChapter } from '../shared/epub-reader'
import { loadReaderPosition, saveReaderPosition, type ReaderPosition } from './reader-position'
import { WorkspaceDialog } from './workspace-dialog'

type ChapterRequest = { index: number; fraction?: number } & Partial<ReaderPosition>

export function EpubReader({ id, title, read, readPercentage, close }: {
  id: string; title?: string; read: DesktopApi['readEpubChapter']; close: () => void
  readPercentage: DesktopApi['readEpubAtPercentage']
}) {
  const [position, setPosition] = useState<ChapterRequest>(
    () => loadReaderPosition(id) ?? { index: 0 },
  )
  const [loaded, setLoaded] = useState<{ request: ChapterRequest; chapter: EpubChapter }>()
  const [showPercentage, setShowPercentage] = useState(false)
  const [showAccessibility, setShowAccessibility] = useState(false)
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const rememberScroll = useRef<() => void>(undefined)
  const { index, sourceKey, scrollTop, fraction } = position
  const chapter = loaded?.chapter
  const total = chapter?.total ?? 0
  const ready = loaded?.request === position

  useEffect(() => {
    if (ready) return
    let active = true
    void read(id, index).then(value => {
      if (!active) return
      if (index > 0 && sourceKey && value.sourceKey !== sourceKey) {
        setPosition({ index: 0 })
        return
      }
      setLoaded({ request: position, chapter: value })
    }).catch((error: unknown) => {
      if (!active) return
      if (index > 0 && scrollTop !== undefined) {
        setPosition({ index: 0 })
        return
      }
      const text = error instanceof Error
        ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : ''
      setError(text || 'Could not open the EPUB.')
    })
    return () => { active = false }
  }, [id, index, position, read, ready, sourceKey, scrollTop])

  useLayoutEffect(() => {
    const element = body.current
    if (!ready || !chapter || !element) return
    if (index > 0) heading.current?.focus({ preventScroll: true })
    const scrollRange = Math.max(0, element.scrollHeight - element.clientHeight)
    element.scrollTop = sourceKey === chapter.sourceKey
      ? fraction === undefined ? scrollTop ?? 0 : scrollRange * fraction
      : 0

    const key = chapter.sourceKey
    if (!key) return
    let lastSaved: number | undefined
    let latestTop = element.scrollTop
    let pending: number | undefined

    const save = () => {
      window.clearTimeout(pending)
      pending = undefined
      if (lastSaved === latestTop) return
      saveReaderPosition(id, index, key, latestTop)
      lastSaved = latestTop
    }

    const flush = () => {
      latestTop = element.scrollTop
      save()
    }

    const onScroll = () => {
      latestTop = element.scrollTop
      pending ??= window.setTimeout(save, 250)
    }

    save()
    rememberScroll.current = flush
    element.addEventListener('scroll', onScroll)
    window.addEventListener('pagehide', flush)
    return () => {
      rememberScroll.current = undefined
      element.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', flush)
      save()
    }
  }, [chapter, fraction, id, index, ready, scrollTop, sourceKey])

  function closeReader() {
    rememberScroll.current?.()
    close()
  }

  function navigate(next: number) {
    if (next < 0 || next >= total || next === index) return
    rememberScroll.current?.()
    setError('')
    setPosition({ index: next, sourceKey: chapter?.sourceKey })
  }

  async function jumpToPercentage(percent: number) {
    const key = chapter?.sourceKey
    if (!key) return
    const target = await readPercentage(id, percent, key)
    if (target.chapter.sourceKey !== key) throw new Error('The source EPUB changed. Reopen the reader.')
    rememberScroll.current?.()
    const request = { index: target.chapter.index, sourceKey: key, fraction: target.fraction }
    setPosition(request)
    setLoaded({ request, chapter: target.chapter })
    setShowPercentage(false)
  }

  return <>
    <WorkspaceDialog className="reader-dialog" title="EPUB reader" description={title} close={closeReader} bodyRef={body} actions={<>
      <button type="button" className="outline" disabled={!ready || index === 0} onClick={() => navigate(index - 1)}>Previous</button>
      {total > 0 && <label className="reader-position">Section <select value={index}
        onChange={event => navigate(Number(event.target.value))}>
        {Array.from({ length: total }, (_, number) => <option key={number} value={number}>{number + 1} of {total}</option>)}
      </select></label>}
      <button type="button" className="outline" disabled={!ready || index >= total - 1} onClick={() => navigate(index + 1)}>Next</button>
      {ready && chapter?.sourceKey && <button type="button" className="outline"
        onClick={() => setShowPercentage(true)}>Go to percentage…</button>}
      {ready && <button type="button" className="outline" onClick={event => {
        event.currentTarget.focus({ preventScroll: true })
        setShowAccessibility(true)
      }}>Accessibility information</button>}
      <button type="button" className="primary" onClick={closeReader}>Close reader</button>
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
  {showPercentage && <PercentageDialog jump={jumpToPercentage} close={() => setShowPercentage(false)} />}
  {showAccessibility && <AccessibilityInformation accessibility={chapter?.accessibility} close={() => setShowAccessibility(false)} />}
  </>
}

function PercentageDialog({ jump, close }: { jump: (percent: number) => Promise<void>; close: () => void }) {
  const formId = useId()
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')

  return <WorkspaceDialog className="reader-percentage" title="Go to percentage" close={working ? undefined : close}
    actions={<>
      <button type="button" className="outline" disabled={working} onClick={close}>Cancel</button>
      <button type="submit" className="primary" form={formId} disabled={working}>
        {working ? 'Finding position…' : 'Go'}
      </button>
    </>}>
    <form id={formId} onSubmit={async event => {
      event.preventDefault()
      if (working) return
      const value = new FormData(event.currentTarget).get('percentage')
      setWorking(true)
      setError('')
      try {
        await jump(parseEpubPercentage(typeof value === 'string' && value.trim() ? Number(value) : undefined))
      } catch (error) {
        setError(error instanceof Error
          ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
          : 'Could not find this reading position.')
      } finally {
        setWorking(false)
      }
    }}>
      <label>Book percentage <input name="percentage" data-dialog-focus type="number"
        min="0" max="100" step="any" required disabled={working} /></label>
      <p>Enter a number from 0 to 100. Passalibre estimates the position from the text in the book.</p>
      {error && <p className="metadata-error" role="alert">{error}</p>}
    </form>
  </WorkspaceDialog>
}

function AccessibilityInformation({ accessibility, close }: { accessibility?: EpubAccessibility; close: () => void }) {
  return <WorkspaceDialog title="Accessibility information" description="Publisher declarations for this EPUB"
    close={close} actions={<button type="button" className="primary" data-dialog-focus onClick={close}>Back to reader</button>}>
    {accessibility ? <dl className="epub-accessibility">
      {(Object.keys(epubAccessibilityLabels) as EpubAccessibilityField[]).map(field => {
        const values = accessibility[field]
        if (!values?.length) return null
        return <div key={field}>
          <dt>{epubAccessibilityLabels[field]}</dt>
          <dd>{values.length === 1 ? <span dir="auto">{values[0]}</span>
            : <ul>{values.map(value => <li key={value} dir="auto">{value}</li>)}</ul>}</dd>
        </div>
      })}
    </dl> : <p>This EPUB does not declare accessibility information.</p>}
  </WorkspaceDialog>
}
