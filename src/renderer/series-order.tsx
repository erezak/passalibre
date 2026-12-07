import { useEffect, useRef, useState } from 'react'
import type { DesktopApi } from '../shared/contracts'
import { WorkspaceDialog } from './workspace-dialog'

const decimalNumber = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:e[+-]?[0-9]+)?$/i

type Volume = Awaited<ReturnType<DesktopApi['seriesOrder']>>[number]

export function SeriesOrder({ name, load, save, close }: {
  name: string
  load: DesktopApi['seriesOrder']
  save: (entries: Parameters<DesktopApi['saveSeriesOrder']>[1]) => Promise<void>
  close: () => void
}) {
  const [volumes, setVolumes] = useState<Volume[]>()
  const [numbers, setNumbers] = useState<Record<string, string>>({})
  const [renumber, setRenumber] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [announcement, setAnnouncement] = useState('')
  const dragged = useRef<string | undefined>(undefined)

  useEffect(() => {
    let active = true
    void load(name).then(rows => {
      if (!active) return
      setVolumes(rows)
      setNumbers(Object.fromEntries(rows.map(book => [book.id, book.index?.toString() ?? ''])))
    }).catch(() => {
      if (active) setError('Could not load this series.')
    })
    return () => { active = false }
  }, [name, load, attempt])

  function move(id: string, destination: number) {
    if (!volumes || !renumber || saving) return
    const source = volumes.findIndex(book => book.id === id)
    if (source < 0 || source === destination || destination < 0 || destination >= volumes.length) return
    const reordered = [...volumes]
    const [volume] = reordered.splice(source, 1)
    reordered.splice(destination, 0, volume)
    setVolumes(reordered)
    setAnnouncement(`${volume.title} moved to position ${destination + 1} of ${volumes.length}.`)
  }

  const changes = volumes?.map((book, position) => ({
    id: book.id,
    previousIndex: book.index,
    index: renumber ? position + 1 : numbers[book.id]?.trim() ? Number(numbers[book.id]) : undefined,
  }))
  const invalid = !renumber && Object.values(numbers).some(value => {
    const text = value.trim()
    return text !== '' && (!decimalNumber.test(text) || !Number.isFinite(Number(text)))
  })
  const changed = changes?.some(entry => entry.previousIndex !== entry.index)

  async function apply() {
    if (!changes || invalid || !changed || saving) return
    setSaving(true)
    setError('')
    try {
      await save(changes)
      close()
    } catch (error) {
      setError(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
        : 'Could not save the series order.')
      setSaving(false)
    }
  }

  return <WorkspaceDialog title="Edit series order" description={name} close={saving ? undefined : close}
    actions={<>
      <button className="outline" disabled={saving} onClick={close}>Cancel</button>
      <button className="primary" disabled={saving || invalid || !changed} onClick={() => void apply()}>
        {saving ? 'Saving…' : 'Save series order'}
      </button>
    </>}>
    {volumes === undefined && !error && <p role="status">Loading series…</p>}
    {volumes?.length === 0 && <p>This series has no books.</p>}
    {!!volumes?.length && <fieldset className="series-order-fields" disabled={saving}>
      <label className="series-renumber"><input type="checkbox" checked={renumber} onChange={event => {
        setRenumber(event.target.checked)
        setAnnouncement('')
      }} /> Renumber consecutively from 1</label>
      {renumber && <p>Drag a book or use its move buttons to change the proposed order.</p>}
      <ol className="series-order-list">
        {volumes.map((book, position) => <li key={book.id} draggable={renumber && !saving}
          onDragStart={event => {
            if (!renumber || saving) return
            dragged.current = book.id
            event.dataTransfer.setData('text/plain', book.id)
            event.dataTransfer.effectAllowed = 'move'
          }}
          onDragEnd={() => { dragged.current = undefined }}
          onDragOver={event => { if (dragged.current && renumber && !saving) event.preventDefault() }}
          onDrop={event => {
            if (!dragged.current) return
            event.preventDefault()
            move(dragged.current, position)
            dragged.current = undefined
          }}>
          <div><strong dir="auto">{book.title}</strong><small dir="auto">{book.authors.join(', ')}</small></div>
          <span className="series-current-number">Current {book.index ?? '—'}</span>
          {renumber ? <>
            <span>New {position + 1}</span>
            <button type="button" className="outline" aria-disabled={position === 0}
              aria-label={`Move ${book.title} up`} onClick={() => move(book.id, position - 1)}>↑</button>
            <button type="button" className="outline" aria-disabled={position === volumes.length - 1}
              aria-label={`Move ${book.title} down`} onClick={() => move(book.id, position + 1)}>↓</button>
          </> : <label>New number<input inputMode="decimal" value={numbers[book.id] ?? ''}
            aria-label={`New number for ${book.title}`} onChange={event => {
              const value = event.target.value
              setNumbers(current => ({ ...current, [book.id]: value }))
            }} /></label>}
        </li>)}
      </ol>
    </fieldset>}
    {invalid && <p className="metadata-error" role="alert">Enter a valid number or leave the field blank.</p>}
    <span className="series-order-announcement" role="status">{announcement}</span>
    {error && <><p className="metadata-error" role="alert">{error}</p>
      <button className="outline" disabled={saving} onClick={() => {
        setError('')
        setVolumes(undefined)
        setRenumber(false)
        setAnnouncement('')
        setAttempt(value => value + 1)
      }}>Reload series</button></>}
  </WorkspaceDialog>
}
