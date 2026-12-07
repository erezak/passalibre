import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { DesktopApi } from '../shared/contracts'
import { epubAccessibilityLabels, parseEpubPercentage, type EpubAccessibility, type EpubAccessibilityField, type EpubChapter, type EpubContentNode, type EpubLinkTarget } from '../shared/epub-reader'
import { loadReaderPosition, saveReaderPosition, type ReaderPosition } from './reader-position'
import { renderEpubContent } from './epub-content'
import { findReaderAnchor, loadReaderPreferences, readingBlocks, restoreReaderAnchor, saveReaderPreferences, type ReaderPreferences } from './reader-layout'
import { WorkspaceDialog } from './workspace-dialog'

type ChapterRequest = { index: number; fraction?: number; fragment?: string } & Partial<ReaderPosition>

function nodeText(node: EpubContentNode): string {
  if (node.kind === 'text') return node.text
  return node.kind === 'element' ? node.children.map(nodeText).join('') : ''
}

export function EpubReader({ id, title, read, readPercentage, finished, onOpened, onFinished, close }: {
  id: string; title?: string; read: DesktopApi['readEpubChapter']; close: () => void
  readPercentage: DesktopApi['readEpubAtPercentage']
  finished?: boolean
  onOpened?: () => Promise<void>
  onFinished?: () => Promise<boolean>
}) {
  const [position, setPosition] = useState<ChapterRequest>(
    () => loadReaderPosition(id) ?? { index: 0 },
  )
  const [loaded, setLoaded] = useState<{ request: ChapterRequest; chapter: EpubChapter }>()
  const [showPercentage, setShowPercentage] = useState(false)
  const [showAccessibility, setShowAccessibility] = useState(false)
  const [error, setError] = useState('')
  const [savingStatus, setSavingStatus] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const recordedOpen = useRef(false)
  const [showContents, setShowContents] = useState(false)
  const [showReadingSettings, setShowReadingSettings] = useState(false)
  const [preferences, setPreferences] = useState(loadReaderPreferences)
  const [returnPosition, setReturnPosition] = useState<ChapterRequest>()
  const heading = useRef<HTMLHeadingElement>(null)
  const article = useRef<HTMLElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const rememberScroll = useRef<() => void>(undefined)
  const { index, sourceKey, scrollTop, fraction, fragment, anchor } = position
  const chapter = loaded?.chapter
  const total = chapter?.total ?? 0
  const ready = loaded?.request === position
  const chapterHeading = chapter?.content?.find(node => node.kind === 'element' && /^h[1-6]$/.test(node.tag))
  const needsTitle = !chapterHeading || Boolean(chapter?.title && nodeText(chapterHeading).trim() !== chapter.title)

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

  useEffect(() => {
    if (!ready || !onOpened || recordedOpen.current) return
    recordedOpen.current = true
    void onOpened().catch(() => { setStatusMessage('Could not update Continue Reading.') })
  }, [onOpened, ready])

  useLayoutEffect(() => {
    const element = body.current
    if (!ready || !chapter || !element) return
    const content = article.current
    if (!content) return
    if (index > 0) {
      const focusTarget = heading.current ?? content.querySelector<HTMLElement>('h1,h2,h3,h4,h5,h6')
      focusTarget?.setAttribute('tabindex', '0')
      focusTarget?.focus({ preventScroll: true })
    }
    const blocks = readingBlocks(content)
    const scrollRange = Math.max(0, element.scrollHeight - element.clientHeight)
    element.scrollTop = sourceKey === chapter.sourceKey
      ? fraction === undefined ? scrollTop ?? 0 : scrollRange * fraction
      : 0
    if (anchor && sourceKey === chapter.sourceKey) restoreReaderAnchor(element, blocks, anchor)
    if (fragment) {
      const target = [...content.querySelectorAll<HTMLElement>('[data-epub-anchor]')]
        .find(node => node.dataset.epubAnchor === fragment)
      if (target) {
        element.scrollTop += target.getBoundingClientRect().top - element.getBoundingClientRect().top
        target.setAttribute('tabindex', '-1')
        target.focus({ preventScroll: true })
      }
    }

    const key = chapter.sourceKey
    let latestTop = element.scrollTop
    let latestAnchor = findReaderAnchor(element, blocks)
    let pending: number | undefined

    const save = () => {
      window.clearTimeout(pending)
      pending = undefined
      if (key) saveReaderPosition(id, index, key, latestTop, latestAnchor)
    }

    const snapshot = () => {
      latestTop = element.scrollTop
      latestAnchor = findReaderAnchor(element, blocks)
    }

    const flush = () => {
      snapshot()
      save()
    }

    const onScroll = () => {
      snapshot()
      pending ??= window.setTimeout(save, 250)
    }

    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
      if (latestTop > 0 && latestAnchor) restoreReaderAnchor(element, blocks, latestAnchor)
      snapshot()
      save()
    }) : undefined
    observer?.observe(content)
    observer?.observe(element)
    save()
    rememberScroll.current = flush
    element.addEventListener('scroll', onScroll)
    window.addEventListener('pagehide', flush)
    return () => {
      rememberScroll.current = undefined
      observer?.disconnect()
      element.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', flush)
      save()
    }
  }, [anchor, chapter, fraction, fragment, id, index, ready, scrollTop, sourceKey])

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

  function followLink(target: EpubLinkTarget) {
    rememberScroll.current?.()
    const previous = loadReaderPosition(id)
    setReturnPosition(previous?.index === index && previous.sourceKey === chapter?.sourceKey ? previous :
      { index, sourceKey: chapter?.sourceKey, scrollTop: body.current?.scrollTop })
    setError('')
    const request = { index: target.index, sourceKey: chapter?.sourceKey, fragment: target.anchor }
    setPosition(request)
    if (chapter && target.index === index) setLoaded({ request, chapter })
    setShowContents(false)
  }

  function updatePreferences(next: ReaderPreferences) {
    rememberScroll.current?.()
    setPreferences(next)
    saveReaderPreferences(next)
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
    <WorkspaceDialog className={`reader-dialog reader-size-${preferences.size} reader-spacing-${preferences.spacing} reader-theme-${preferences.theme}`} title="EPUB reader" description={title} close={closeReader} bodyRef={body} actions={<>
      <button type="button" className="outline" disabled={!ready || index === 0} onClick={() => navigate(index - 1)}>Previous</button>
      {total > 0 && <label className="reader-position">Section <select value={index}
        onChange={event => navigate(Number(event.target.value))}>
        {Array.from({ length: total }, (_, number) => <option key={number} value={number}>{number + 1} of {total}</option>)}
      </select></label>}
      <button type="button" className="outline" disabled={!ready || index >= total - 1} onClick={() => navigate(index + 1)}>Next</button>
      {ready && !!chapter?.contents?.length && <button type="button" className="outline"
        onClick={() => setShowContents(true)}>Contents</button>}
      {ready && <button type="button" className="outline" onClick={() => setShowReadingSettings(true)}>Reading settings</button>}
      {ready && returnPosition && <button type="button" className="outline" onClick={() => {
        rememberScroll.current?.()
        setPosition(returnPosition)
        if (chapter && returnPosition.index === index) setLoaded({ request: returnPosition, chapter })
        setReturnPosition(undefined)
      }}>Back to previous location</button>}
      {ready && chapter?.sourceKey && <button type="button" className="outline"
        onClick={() => setShowPercentage(true)}>Go to percentage…</button>}
      {ready && <button type="button" className="outline" onClick={event => {
        event.currentTarget.focus({ preventScroll: true })
        setShowAccessibility(true)
      }}>Accessibility information</button>}
      {ready && onFinished && <button type="button" className="outline" disabled={finished || savingStatus} onClick={async () => {
        setSavingStatus(true)
        const saved = await onFinished()
        setStatusMessage(saved ? 'Book marked as finished.' : 'Could not save reading status.')
        setSavingStatus(false)
      }}>{finished ? 'Finished' : 'Mark as finished'}</button>}
      {statusMessage && <span role="status" className="reader-status-message">{statusMessage}</span>}
      <button type="button" className="primary" onClick={closeReader}>Close reader</button>
  </>}>
    {error ? <p role="alert">{error}</p> : ready && chapter ? <article ref={article} className={chapter.content?.length ? "reader-chapter reader-formatted" : "reader-chapter"}
      onKeyDown={event => {
        if (!event.defaultPrevented && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
          event.preventDefault()
          navigate(index + (event.key === 'ArrowLeft' ? -1 : 1))
        }
      }}>
      {needsTitle && <h3 ref={heading} tabIndex={0} dir="auto">{chapter.title || `Section ${index + 1}`}</h3>}
      {chapter.content?.length ? renderEpubContent(chapter.content, followLink) :
        chapter.blocks.map((block, number) => <p key={number} dir="auto">{block}</p>)}
      {!chapter.content?.length && chapter.blocks.length === 0 && <p>This section has no readable text.</p>}
      {chapter.truncated && <p role="status">This section exceeds the reader’s text limit.</p>}
    </article> : <p role="status">Opening EPUB…</p>}
  </WorkspaceDialog>
  {showContents && <WorkspaceDialog title="Contents" close={() => setShowContents(false)}
    actions={<button className="outline" onClick={() => setShowContents(false)}>Close contents</button>}>
    <ol className="reader-contents">{chapter?.contents?.map(({ label, target, depth }, i) =>
      <li key={i} style={{ marginInlineStart: `${Math.min(8, Math.max(0, depth))}em` }}>
        <button className="reader-link" type="button" dir="auto" onClick={() => followLink(target)}>{label}</button>
      </li>)}</ol>
  </WorkspaceDialog>}
  {showReadingSettings && <WorkspaceDialog title="Reading settings" close={() => setShowReadingSettings(false)}
    actions={<button className="primary" onClick={() => setShowReadingSettings(false)}>Done</button>}>
    <div className="reader-settings">
      <label>Text size <select value={preferences.size} onChange={event =>
        updatePreferences({ ...preferences, size: event.target.value as ReaderPreferences['size'] })}>
        <option value="small">Small</option><option value="medium">Medium</option>
        <option value="large">Large</option><option value="extra-large">Extra large</option>
      </select></label>
      <label>Line spacing <select value={preferences.spacing} onChange={event =>
        updatePreferences({ ...preferences, spacing: event.target.value as ReaderPreferences['spacing'] })}>
        <option value="compact">Compact</option><option value="comfortable">Comfortable</option><option value="wide">Wide</option>
      </select></label>
      <label>Reading theme <select value={preferences.theme} onChange={event =>
        updatePreferences({ ...preferences, theme: event.target.value as ReaderPreferences['theme'] })}>
        <option value="app">Match app</option><option value="paper">Paper</option><option value="night">Night</option>
      </select></label>
    </div>
  </WorkspaceDialog>}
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
