import { useState } from 'react'
import type { BookDetails, CoverSearch, DesktopApi } from '../shared/contracts'
import { WorkspaceDialog } from './workspace-dialog'

export function CoverDownload({ book, api, apply, close }: {
  book: BookDetails
  api: Pick<DesktopApi, 'findBookCovers'>
  apply: (token: string, index: number) => Promise<void>
  close: () => void
}) {
  const [result, setResult] = useState<CoverSearch>()
  const [selected, setSelected] = useState<number>()
  const [working, setWorking] = useState<'search' | 'apply'>()
  const [error, setError] = useState('')

  async function search() {
    setWorking('search')
    setResult(undefined)
    setError('')
    try {
      const next = await api.findBookCovers(book.id)
      setResult(next)
      setSelected(next.candidates.length === 1 ? 0 : undefined)
    } catch (error) {
      setError(message(error, 'Could not search for covers.'))
    } finally {
      setWorking(undefined)
    }
  }

  async function save() {
    if (selected === undefined || !result?.candidates[selected]) return
    setWorking('apply')
    setError('')
    try {
      await apply(result.token, selected)
      close()
    } catch (error) {
      setError(message(error, 'Could not save the selected cover.'))
    } finally {
      setWorking(undefined)
    }
  }

  return <WorkspaceDialog title="Download cover" description={book.title} close={working === 'apply' ? undefined : close}
    actions={<>
      <button type="button" className="outline" disabled={working === 'apply'} onClick={close}>Cancel</button>
      {Boolean(result?.candidates.length) && <button type="button" className="primary" disabled={Boolean(working) || selected === undefined}
        onClick={() => void save()}>{working === 'apply' ? 'Saving…' : 'Use selected cover'}</button>}
    </>}>
    <div className="cover-download">
      <p>Search sends the book’s ISBN or its title and author to Open Library and any enabled cover plugins, such as Google Books or Hardcover. Hardcover requires sign-in.</p>
      <button type="button" className="outline" disabled={Boolean(working)} onClick={() => void search()}>
        {working === 'search' ? 'Searching…' : result || error ? 'Search again' : 'Search for covers'}
      </button>
      {working === 'search' && <p role="status">Looking for matching covers…</p>}
      {error && <p className="metadata-error" role="alert">{error}</p>}
      {result && result.candidates.length === 0 && <p role="status">No matching covers found.</p>}
      {result?.unavailable.map(source => <p key={source} role="status">
        {source}{result.providerErrors?.[source] ? ` · ${result.providerErrors[source]}` : ' could not be reached.'}
      </p>)}
      {result && result.candidates.length > 0 && <fieldset className="cover-results" disabled={Boolean(working)}>
        <legend>Choose a cover</legend>
        {result.candidates.map(({ preview, source, width, height }, index) => <label key={index}>
          <img src={preview} alt={`Cover from ${source}`} />
          <span>
            <input type="radio" name="download-cover" checked={selected === index} onChange={() => setSelected(index)} />
            {source} <small>{width} × {height}</small>
          </span>
        </label>)}
      </fieldset>}
    </div>
  </WorkspaceDialog>
}

function message(error: unknown, fallback: string) {
  return error instanceof Error
    ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') || fallback : fallback
}
