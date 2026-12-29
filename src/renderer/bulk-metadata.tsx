import type { HealthBook } from '../shared/health'
import { useId, useState } from 'react'
import { parseBulkMetadataChange, type BulkMetadataChange } from '../shared/bulk-metadata'
import { WorkspaceDialog } from './workspace-dialog'

type Field = 'languages' | 'publisher' | 'series' | 'addTags' | 'removeTags'

export function BulkMetadata({ count, save, close, preview }: {
  preview?: HealthBook[]; count: number; save: (change: BulkMetadataChange) => Promise<void>; close: () => void
}) {
  const form = useId()
  const [field, setField] = useState<Field>(preview ? 'languages' : 'publisher')
  const [value, setValue] = useState('')
  const [clear, setClear] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const tags = field === 'addTags' || field === 'removeTags'

  async function apply() {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      const change = parseBulkMetadataChange({ [field]: field === 'languages' ? value.split(',').map(code => code.trim()) : tags ? value.split(/\r?\n/).map(tag => tag.trim()).filter(Boolean) : clear ? null : value })
      if (preview && !confirm) { setConfirm(true); return }
      await save(change)
      close()
    } catch (error) {
      setError(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
        : 'Could not update the selected books.')
    } finally {
      setSaving(false)
    }
  }

  return <WorkspaceDialog title="Edit selected metadata" description={`${count} selected ${count === 1 ? 'book' : 'books'}`}
    close={saving ? undefined : close} actions={<>
      <button className="outline" type="button" disabled={saving} onClick={close}>Cancel</button>
      <button className="primary" type="submit" form={form} disabled={saving || (!clear && !value.trim())}>
        {saving ? 'Applying…' : preview && !confirm ? 'Preview changes' : 'Apply to selected books'}
      </button>
    </>}>
    <form id={form} className="metadata-editor" onSubmit={event => { event.preventDefault(); void apply() }}>
      <fieldset disabled={saving || confirm}>
        <label>Change<select value={field} onChange={event => {
          setField(event.target.value as Field); setValue(''); setClear(false); setError('')
        }}>
          <option value="languages">Languages</option>
          <option value="publisher">Publisher</option><option value="series">Series</option>
          <option value="addTags">Add tags</option><option value="removeTags">Remove tags</option>
        </select></label>
        {field === 'languages' ? <label>Language codes (comma separated)<input value={value} placeholder="en, fr"
          onChange={event => setValue(event.target.value)} /></label> : tags ? <label>Tags (one per line)<textarea rows={4} value={value} onChange={event => setValue(event.target.value)} /></label> : <>
          <label className="bulk-clear"><input type="checkbox" checked={clear} onChange={event => setClear(event.target.checked)} />
            {field === 'series' ? 'Clear series and series index' : 'Clear publisher'}
          </label>
          {!clear && <label>{field === 'series' ? 'Series' : 'Publisher'}<input value={value} maxLength={500}
            onChange={event => setValue(event.target.value)} /></label>}
        </>}
      </fieldset>
      {confirm && preview && <div className="health-preview">
        <button type="button" className="outline" disabled={saving} onClick={() => setConfirm(false)}>Change correction</button>
        <p>{clear ? field === 'series' ? 'Remove series and volume numbers' : 'Remove publisher' :
          (field === 'addTags' ? 'Add tags' : field === 'removeTags' ? 'Remove tags' : 'Replace ' + field) + ' · ' + value}</p>
        {preview.map(book => <div key={book.id}><strong>#{book.recordId} {book.title}</strong> · Currently {
          (field === 'languages' ? book.additional.languages?.join(', ') : field === 'series' ?
            [book.additional.series, book.additional.seriesIndex].join(' ').trim() : field === 'publisher' ?
            book.additional.publisher : book.additional.tags?.join(', ')) || 'unset'}</div>)}
      </div>}
      {error && <p className="metadata-error" role="alert">{error}</p>}
    </form>
  </WorkspaceDialog>
}
