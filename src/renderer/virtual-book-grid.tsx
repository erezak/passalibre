import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, Fragment, type KeyboardEvent, type ReactNode } from 'react'
import { bookPageSize, type Book, type BookPage } from '../shared/contracts'
import type { LibraryView } from './workspace-tabs'

const gap = 14
const overscan = 2
const headingHeight = 44

// Find the last section whose starting position is at or before the target.
function sectionAt<T>(sections: T[], target: number, position: (section: T) => number) {
  let low = 0
  let high = sections.length
  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2)
    if (position(sections[middle]) <= target) low = middle
    else high = middle
  }
  return low
}

interface Viewport {
  width: number
  height: number
  top: number
}

export function VirtualBookGrid({ view, minTileWidth = 122, firstPage, container, restoreScroll, onRestored, loadPage, renderBook, editSeries }: {
  view: LibraryView
  minTileWidth?: number
  firstPage: BookPage
  container: HTMLElement | null
  restoreScroll: number
  onRestored: () => void
  loadPage: (offset: number) => Promise<BookPage>
  renderBook: (book: Book) => ReactNode
  editSeries?: (name: string) => void
}) {
  const grid = useRef<HTMLUListElement>(null)
  const restored = useRef(false)
  const pending = useRef<{ offset: number; page: Promise<BookPage> } | null>(null)
  const focusIndex = useRef<number | undefined>(undefined)
  const [viewport, setViewport] = useState<Viewport>()
  const [pages, setPages] = useState(new Map<number, BookPage>())
  const [focused, setFocused] = useState<{ index: number; book: Book }>()
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)

  const measure = useCallback(() => {
    if (!grid.current || !container) return
    const current = {
      width: grid.current.clientWidth || 600,
      height: container.clientHeight || 640,
      top: container.getBoundingClientRect().top - grid.current.getBoundingClientRect().top,
    }
    setViewport(old => old && old.width === current.width && old.height === current.height && old.top === current.top
      ? old : current)
  }, [container])

  useLayoutEffect(() => {
    measure()
    if (!container || !grid.current) return
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : undefined
    observer?.observe(container)
    observer?.observe(grid.current)
    container.addEventListener('scroll', measure, { passive: true })
    return () => {
      observer?.disconnect()
      container.removeEventListener('scroll', measure)
    }
  }, [container, measure])

  useLayoutEffect(() => {
    if (!viewport || !container || restored.current) return
    container.scrollTop = restoreScroll
    restored.current = true
    onRestored()
    measure()
  }, [container, viewport])

  const width = viewport?.width ?? 600
  const columns = view === 'list' ? 1 : Math.max(1, Math.floor((width + gap) / (minTileWidth + gap)))
  const cardWidth = (width - gap * (columns - 1)) / columns
  const rowHeight = view === 'list' ? 44 : Math.ceil(Math.max(cardWidth - 16, 0) * 1.5 + 68)
  const sections = useMemo(() => {
    let start = 0
    let y = 0
    return (firstPage.groups ?? [{ name: null, count: firstPage.total }]).map(group => {
      const firstTile = y + (firstPage.groups ? headingHeight : 0)
      const section = { ...group, start, y, firstTile }
      start += group.count
      y = firstTile + Math.ceil(group.count / columns) * rowHeight
      return section
    })
  }, [firstPage.groups, firstPage.total, columns, rowHeight])
  const lastSection = sections[sections.length - 1]
  const gridHeight = lastSection ? lastSection.firstTile + Math.ceil(lastSection.count / columns) * rowHeight : 0
  const top = viewport?.top ?? 0
  const height = viewport?.height ?? 640
  const visibleTop = top - overscan * rowHeight
  const visibleBottom = top + height + overscan * rowHeight
  function indexAt(y: number) {
    const section = sections[sectionAt(sections, y, item => item.y)]
    if (!section) return 0
    const row = Math.max(0, Math.floor((y - section.firstTile) / rowHeight))
    return section.start + Math.min(section.count, row * columns)
  }
  const firstIndex = Math.max(0, Math.min(firstPage.total - 1, indexAt(visibleTop)))
  const lastIndex = Math.min(firstPage.total, indexAt(visibleBottom) + columns)
  const measured = Boolean(viewport)
  const firstOffset = Math.floor(firstIndex / bookPageSize) * bookPageSize
  const lastOffset = Math.floor(Math.max(lastIndex - 1, 0) / bookPageSize) * bookPageSize

  useEffect(() => {
    if (!measured) return
    let active = true
    const offsets: number[] = []
    for (let offset = Math.max(0, firstOffset - bookPageSize);
      offset <= Math.min(lastOffset + bookPageSize, firstPage.total - 1);
      offset += bookPageSize) offsets.push(offset)
    setFailed(false)
    setPages(current => new Map(offsets.flatMap(offset => {
      const page = current.get(offset)
      return page ? [[offset, page]] : []
    })))
    const priority = offsets.filter(offset => offset >= firstOffset && offset <= lastOffset)
    const neighbors = offsets.filter(offset => offset < firstOffset || offset > lastOffset)
    async function populate() {
      for (const offset of [...priority, ...neighbors]) {
        if (offset === 0 || pages.has(offset)) continue
        try {
          if (pending.current && pending.current.offset !== offset) {
            await pending.current.page.catch(() => {})
          }
          if (!active) return
          const request = pending.current ?? {
            offset,
            page: loadPage(offset).finally(() => { pending.current = null }),
          }
          pending.current = request
          const page = await request.page
          if (active) setPages(current => new Map(current).set(offset, page))
        } catch {
          if (active) setFailed(true)
        }
      }
    }
    void populate()
    return () => { active = false }
  }, [firstOffset, lastOffset, firstPage.total, retry, measured, loadPage])

  useLayoutEffect(() => {
    if (focusIndex.current === undefined) return
    const button = grid.current?.querySelector<HTMLButtonElement>(`[data-index="${focusIndex.current}"] button`)
    if (button) {
      button.focus({ preventScroll: true })
      focusIndex.current = undefined
    }
  }, [firstIndex, lastIndex, pages])

  function moveFocus(event: KeyboardEvent<HTMLLIElement>, index: number) {
    const sectionIndex = sectionAt(sections, index, section => section.start)
    const section = sections[sectionIndex]
    const column = (index - section.start) % columns
    const previous = sections[sectionIndex - 1]
    const following = sections[sectionIndex + 1]
    const previousRow = index - columns >= section.start ? index - columns : previous
      ? previous.start + Math.min(previous.count - 1, Math.floor((previous.count - 1) / columns) * columns + column)
      : index
    const rowBelow = index - column + columns
    const nextRow = rowBelow < section.start + section.count
      ? Math.min(index + columns, section.start + section.count - 1) : following
        ? following.start + Math.min(column, following.count - 1) : index
    const targets: Record<string, number> = {
      ...(view === 'covers' && { ArrowLeft: index - 1, ArrowRight: index + 1 }),
      ArrowUp: previousRow, ArrowDown: nextRow,
      Home: 0, End: firstPage.total - 1,
    }
    const next = targets[event.key]
    if (next === undefined || !container) return
    event.preventDefault()
    const target = Math.min(firstPage.total - 1, Math.max(0, next))
    const visibleButton = grid.current?.querySelector<HTMLButtonElement>(`[data-index="${target}"] button`)
    const targetSection = sections[sectionAt(sections, target, item => item.start)]
    const targetTop = targetSection.firstTile + Math.floor((target - targetSection.start) / columns) * rowHeight
    if (targetTop < top) container.scrollTop += targetTop - top
    else if (targetTop + rowHeight > top + height) container.scrollTop += targetTop + rowHeight - top - height
    if (visibleButton) visibleButton.focus({ preventScroll: true })
    else focusIndex.current = target
    measure()
  }

  const indices = Array.from({ length: lastIndex - firstIndex }, (_, position) => firstIndex + position)
  // Keep keyboard focus when pointer scrolling moves the active book off-screen.
  if (focused && focused.index < firstIndex) indices.unshift(focused.index)
  else if (focused && focused.index >= lastIndex) indices.push(focused.index)

  return <>
    {failed && <button className="outline grid-retry" onClick={() => setRetry(value => value + 1)}>Retry loading books</button>}
    {view === 'list' && <div className="book-list-heading" aria-hidden="true"><span>Title</span><span>Author</span></div>}
    <ul className={view === 'list' ? 'book-list' : 'book-grid'} aria-label="Books" role="list" ref={grid} style={{ height: gridHeight }}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(undefined)
      }}>
      {indices.map(index => {
        const section = sections[sectionAt(sections, index, item => item.start)]
        const sectionIndex = index - section.start
        const offset = Math.floor(index / bookPageSize) * bookPageSize
        const book = (offset === 0 ? firstPage : pages.get(offset))?.books[index - offset] ??
          (focused?.index === index ? focused.book : undefined)
        const name = section.name
        const showHeading = firstPage.groups && index >= firstIndex &&
          (sectionIndex === 0 || index === firstIndex)
        return <Fragment key={book?.id ?? `placeholder-${index}`}>
          {showHeading && <li role="presentation" className="book-series-heading" style={{ top: section.y }}>
            <h2 dir="auto">{name ?? 'Ungrouped'}</h2>
            {name && editSeries && <button type="button" className="outline"
              onClick={() => editSeries(name)}>Edit series order</button>}
          </li>}
          <li data-index={index} aria-posinset={index + 1}
            aria-setsize={firstPage.total} aria-hidden={!book}
            onFocus={() => { if (book) setFocused({ index, book }) }}
            onKeyDown={event => moveFocus(event, index)}
            style={{
              width: cardWidth, top: section.firstTile + Math.floor(sectionIndex / columns) * rowHeight,
              left: (sectionIndex % columns) * (cardWidth + gap),
            }}>
            {book ? renderBook(book) : <div className="book-tile-placeholder" />}
          </li>
        </Fragment>
      })}
    </ul>
  </>
}
