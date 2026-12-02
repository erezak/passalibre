import { useId } from 'react'
import { maxBookMetadataLength, parseBookFilters, type BookFilters } from '../shared/contracts'
import { WorkspaceDialog } from './workspace-dialog'

const fields = { author: 'Author', series: 'Series', tag: 'Tag' } as const

export function LibraryFilters({ filters, apply, close }: {
  filters?: BookFilters
  apply: (filters: BookFilters) => void
  close: () => void
}) {
  const form = useId()
  return <WorkspaceDialog title="Filter library" description="Enter an exact author, series, or tag. Books must match every filled field."
    close={close} actions={<>
      <button type="button" className="outline" disabled={!Object.keys(filters ?? {}).length} onClick={() => apply({})}>Clear filters</button>
      <button type="button" className="outline" onClick={close}>Cancel</button>
      <button type="submit" form={form} className="primary">Apply filters</button>
    </>}>
    <form id={form} className="metadata-editor" onSubmit={event => {
      event.preventDefault()
      apply(parseBookFilters(Object.fromEntries(new FormData(event.currentTarget))))
    }}>
      {(Object.keys(fields) as (keyof BookFilters)[]).map(field => <label key={field}>{fields[field]}
        <input name={field} maxLength={maxBookMetadataLength} defaultValue={filters?.[field]}
          data-dialog-focus={field === 'author' ? true : undefined} />
      </label>)}
    </form>
  </WorkspaceDialog>
}
