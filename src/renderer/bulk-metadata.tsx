import { useId, useState } from 'react'
import { parseBulkMetadataChange, type BulkMetadataChange } from '../shared/bulk-metadata'
import { WorkspaceDialog } from './workspace-dialog'

type Field = 'publisher' | 'series' | 'addTags' | 'removeTags'

export function BulkMetadata({ count, save, close }: {
  count: number; save: (change: BulkMetadataChange) => Promise<void>; close: () => void
}) {
  const form = useId()
  const [field, setField] = useState<Field>('publisher')
  const [value, setValue] = useState('')
  const [clear, setClear] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const tags = field === 'addTags' || field === 'removeTags'

  async function apply() {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      const change = parseBulkMetadataChange({ [field]: tags ? value.split(/\r?\n/).map(tag => tag.trim()).filter(Boolean) : clear ? null : value })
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
        {saving ? 'Applying…' : 'Apply to selected books'}
      </button>
    </>}>
    <form id={form} className="metadata-editor" onSubmit={event => { event.preventDefault(); void apply() }}>
      <fieldset disabled={saving}>
        <label>Change<select value={field} onChange={event => {
          setField(event.target.value as Field); setValue(''); setClear(false); setError('')
        }}>
          <option value="publisher">Publisher</option><option value="series">Series</option>
          <option value="addTags">Add tags</option><option value="removeTags">Remove tags</option>
        </select></label>
        {tags ? <label>Tags (one per line)<textarea rows={4} value={value} onChange={event => setValue(event.target.value)} /></label> : <>
          <label className="bulk-clear"><input type="checkbox" checked={clear} onChange={event => setClear(event.target.checked)} />
            {field === 'series' ? 'Clear series and series index' : 'Clear publisher'}
          </label>
          {!clear && <label>{field === 'series' ? 'Series' : 'Publisher'}<input value={value} maxLength={500}
            onChange={event => setValue(event.target.value)} /></label>}
        </>}
      </fieldset>
      {error && <p className="metadata-error" role="alert">{error}</p>}
    </form>
  </WorkspaceDialog>
}
