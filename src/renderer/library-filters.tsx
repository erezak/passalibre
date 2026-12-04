import { useEffect, useId, useRef, useState } from 'react'
import { bookFilterOptionLimit, maxBookMetadataLength, parseBookFilters,
  type BookFilterField, type BookFilterOption, type BookFilters, type DesktopApi } from '../shared/contracts'
import { WorkspaceDialog } from './workspace-dialog'

const fields = { author: 'Author', series: 'Series', tag: 'Tag' } as const
const browseLabels = { author: 'authors', series: 'series', tag: 'tags' } as const
const fieldNames = Object.keys(fields) as BookFilterField[]

function FilterOptions({ field, loadOptions, choose, id }: {
  field: BookFilterField
  loadOptions: DesktopApi['bookFilterOptions']
  choose: (value: string) => void
  id: string
}) {
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<{ query: string; options?: BookFilterOption[] }>()
  const search = useRef<HTMLInputElement>(null)
  const term = query.trim()
  const current = result?.query === term ? result : undefined

  useEffect(() => { search.current?.focus() }, [])
  useEffect(() => {
    let active = true
    const timer = window.setTimeout(() => {
      void loadOptions(field, term).then(options => {
        if (active) setResult({ query: term, options })
      }).catch(() => {
        if (active) setResult({ query: term })
      })
    }, term ? 220 : 0)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [field, loadOptions, term])

  const label = browseLabels[field]
  return <section id={id} className="filter-options" aria-label={`Browse ${label}`}>
    <label>Find {label}<input ref={search} type="search" maxLength={maxBookMetadataLength} value={query}
      onChange={event => setQuery(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }} /></label>
    <p role="status">{!current ? 'Loading…' : !current.options ? 'Could not load library values.' :
      current.options.length >= bookFilterOptionLimit ? `Showing up to ${bookFilterOptionLimit} values. Search to narrow the list.` :
        current.options.length === 0 ? 'No matching values.' : `${current.options.length} found.`}</p>
    {Boolean(current?.options?.length) && <ul>
      {current?.options?.map(({ value, count }) => <li key={value}>
        <button type="button" className="outline" onClick={() => choose(value)}>
          <span dir="auto">{value}</span><small>{count} {count === 1 ? 'book' : 'books'}</small>
        </button>
      </li>)}
    </ul>}
  </section>
}

export function LibraryFilters({ filters, initialBrowse, loadOptions, apply, close }: {
  filters?: BookFilters
  initialBrowse?: BookFilterField
  loadOptions: DesktopApi['bookFilterOptions']
  apply: (filters: BookFilters) => void
  close: () => void
}) {
  const form = useId()
  const [values, setValues] = useState<BookFilters>(filters ?? {})
  const [browsing, setBrowsing] = useState(initialBrowse)
  const inputs = useRef<Partial<Record<BookFilterField, HTMLInputElement>>>({})
  return <WorkspaceDialog title="Filter library" description="Choose a value from your library or enter it exactly. Counts cover the whole library."
    close={close} actions={<>
      <button type="button" className="outline" disabled={!Object.keys(filters ?? {}).length} onClick={() => apply({})}>Clear filters</button>
      <button type="button" className="outline" onClick={close}>Cancel</button>
      <button type="submit" form={form} className="primary">Apply filters</button>
    </>}>
    <form id={form} className="metadata-editor" onSubmit={event => {
      event.preventDefault()
      apply(parseBookFilters(Object.fromEntries(new FormData(event.currentTarget))))
    }}>
      {fieldNames.map(field => {
        const optionsId = `${form}-browse-${field}`
        return <div key={field} className="filter-field">
          <div className="filter-controls">
            <label>{fields[field]}
              <input ref={input => { if (input) inputs.current[field] = input }} name={field} maxLength={maxBookMetadataLength}
                value={values[field] ?? ''} onChange={event => setValues({ ...values, [field]: event.target.value })}
                data-dialog-focus={!initialBrowse && field === 'author' ? true : undefined} />
            </label>
            <button type="button" className="outline" aria-expanded={browsing === field}
              aria-controls={browsing === field ? optionsId : undefined}
              onClick={() => setBrowsing(browsing === field ? undefined : field)}>Browse {browseLabels[field]}</button>
          </div>
          {browsing === field && <FilterOptions field={field} loadOptions={loadOptions} id={optionsId} choose={value => {
            setValues({ ...values, [field]: value })
            setBrowsing(undefined)
            inputs.current[field]?.focus()
          }} />}
        </div>
      })}
    </form>
  </WorkspaceDialog>
}
