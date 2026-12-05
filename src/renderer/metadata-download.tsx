import { Fragment, useState, type FormEvent } from 'react'
import { maxBookAuthors, maxBookMetadataLength, parseBookMetadata, type AdditionalBookMetadata, type BookDetails, type BookMetadata, type DesktopApi } from '../shared/contracts'
import { isBookIsbn, normalizeIsbn, parseMetadataLookupRequest, type MetadataMatch } from '../shared/metadata-lookup'
import { BookComments, displayCommentFormat } from './metadata-editor'
import { WorkspaceDialog } from './workspace-dialog'
import { includedMetadataPlugins, type MetadataPluginId } from '../shared/included-plugins'

const downloadLabels = {
  publisher: 'Publisher', publicationDate: 'Publication date', tags: 'Tags', languages: 'Languages',
  pages: 'Pages', comments: 'Description', identifiers: 'Identifiers', series: 'Series', seriesIndex: 'Series index',
} as const
type AdditionalField = keyof typeof downloadLabels
type DownloadField = AdditionalField | 'title' | 'authors'
type Identifier = NonNullable<AdditionalBookMetadata['identifiers']>[number]
const additionalFields = Object.keys(downloadLabels) as AdditionalField[]

function appendValues<T>(current: T[] = [], suggested: T[] = [], key: (value: T) => string) {
  const merged = [...current]
  const seen = new Set(current.map(key))
  for (const value of suggested) {
    if (merged.length >= maxBookAuthors) break
    const identity = key(value)
    if (seen.has(identity)) continue
    merged.push(value)
    seen.add(identity)
  }
  return merged
}

const tagIdentity = (tag: string) => tag.toLowerCase()
const identifierIdentity = (identifier: Identifier) => {
  const { type, value } = identifier
  return JSON.stringify(isBookIsbn(identifier) ? ['isbn', normalizeIsbn(value) ?? value] : [type, value])
}

function displayValue(value: AdditionalBookMetadata[AdditionalField]) {
  if (!Array.isArray(value)) return value
  return value.map(item => typeof item === 'string' ? item : item.type.toUpperCase() + ': ' + item.value).join(', ')
}

function previewFields(book: BookDetails, match: MetadataMatch) {
  const fields: { key: DownloadField; label: string; value: string | number }[] = [
    { key: 'title', label: 'Title', value: match.title },
  ]
  if (match.authors?.length) fields.push({ key: 'authors', label: 'Authors', value: match.authors.join(', ') })
  for (const key of additionalFields) {
    const value = displayValue(key === 'tags' ? appendValues(book.additional.tags, match.additional.tags, tagIdentity) :
      key === 'identifiers' ? appendValues(book.additional.identifiers, match.additional.identifiers, identifierIdentity) :
        match.additional[key])
    if (value !== undefined && value !== '') fields.push({ key, label: downloadLabels[key], value })
  }
  return fields.map(field => {
    const current = field.key === 'title' ? book.title : field.key === 'authors' ? book.authors.join(', ') :
      displayValue(book.additional[field.key])
    return { ...field, current }
  }).filter(({ key, current, value }) => current !== value || (key === 'comments' &&
    (book.additional.commentsFormat ?? 'text') !== (match.additional.commentsFormat ?? 'text')))
}

function mergeMetadata(book: BookDetails, match: MetadataMatch, chosen: ReadonlySet<DownloadField>) {
  const additional: AdditionalBookMetadata = { ...book.additional }
  for (const key of additionalFields) {
    if (key === 'tags' || key === 'identifiers' || key === 'comments') continue
    const value = match.additional[key]
    if (chosen.has(key) && value !== undefined) Object.assign(additional, { [key]: value })
  }
  if (chosen.has('comments') && match.additional.comments) {
    additional.comments = match.additional.comments
    additional.commentsFormat = match.additional.commentsFormat ?? 'text'
  }
  if (chosen.has('tags') && match.additional.tags?.length) {
    additional.tags = appendValues(additional.tags, match.additional.tags, tagIdentity)
  }
  if (chosen.has('identifiers') && match.additional.identifiers?.length) {
    additional.identifiers = appendValues(additional.identifiers, match.additional.identifiers, identifierIdentity)
  }
  return parseBookMetadata({
    title: chosen.has('title') ? match.title : book.title,
    authors: chosen.has('authors') ? match.authors ?? book.authors : book.authors,
    additional,
  })
}

export function MetadataDownload({ book, lookup, loadMatch, lookupPlugin, save, close, openSettings, openPlugin, hardcoverEnabled }: {
  book: BookDetails
  hardcoverEnabled: boolean
  lookup: DesktopApi['lookupBookMetadata']
  loadMatch: DesktopApi['loadMetadataMatch']
  lookupPlugin: DesktopApi['lookupPluginMetadata']
  openPlugin: (id: MetadataPluginId) => void
  save: (metadata: BookMetadata) => Promise<void>
  close: () => void
  openSettings: () => void
}) {
  const storedIsbns = [...new Set(book.additional.identifiers?.filter(isBookIsbn)
    .map(({ value }) => normalizeIsbn(value)).filter((value): value is string => Boolean(value)))]
  const [isbn, setIsbn] = useState(storedIsbns[0] ?? '')
  const [title, setTitle] = useState(book.title)
  const [author, setAuthor] = useState(book.authors[0] ?? '')
  const [matches, setMatches] = useState<MetadataMatch[]>()
  const [selected, setSelected] = useState(0)
  const [chosen, setChosen] = useState<ReadonlySet<DownloadField>>(new Set())
  const [searching, setSearching] = useState(false)
  const [pluginId, selectPlugin] = useState<MetadataPluginId>()
  const metadataPlugins = hardcoverEnabled ? includedMetadataPlugins : []
  const plugin = metadataPlugins.find(item => item.id === pluginId)
  const source = plugin?.name ?? 'Open Library'
  const [loadingMatch, setLoadingMatch] = useState(false)
  const [detailsFailed, setDetailsFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  const match = matches?.[selected]
  const fields = match ? previewFields(book, match) : []
  const unavailable = searching || loadingMatch || saving
  const searchByIsbn = Boolean(isbn.trim())

  function clearMatches() {
    setMatches(undefined)
    setDetailsFailed(false)
    setProblem('')
  }

  function showSuggestions(candidate?: MetadataMatch) {
    setChosen(new Set(candidate ? previewFields(book, candidate)
      .filter(({ key, current }) => key !== 'comments' || !current).map(({ key }) => key) : []))
  }

  async function chooseMatch(results: MetadataMatch[], index: number, retry = false) {
    setSelected(index)
    const candidate = results[index]
    if (!retry) showSuggestions(candidate)
    setProblem('')
    setDetailsFailed(false)
    if (!candidate?.openLibraryId) return
    setLoadingMatch(true)
    try {
      const details = await loadMatch(candidate.openLibraryId)
      const enriched = { ...candidate, additional: { ...candidate.additional, ...details } }
      const updated = [...results]
      updated[index] = enriched
      setMatches(updated)
      if (retry) {
        const previousFields = new Set(previewFields(book, candidate).map(({ key }) => key))
        setChosen(previous => new Set([...previous, ...previewFields(book, enriched)
          .filter(({ key, current }) => !previousFields.has(key) && (key !== 'comments' || !current))
          .map(({ key }) => key)]))
      } else {
        showSuggestions(enriched)
      }
    } catch {
      setDetailsFailed(true)
    } finally {
      setLoadingMatch(false)
    }
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (unavailable) return
    clearMatches()
    setSearching(true)
    try {
      const request = parseMetadataLookupRequest(searchByIsbn ? { kind: 'isbn', isbn } : { kind: 'title', title, author })
      const results = await (plugin ? lookupPlugin(plugin.id, request) : lookup(request))
      setMatches(results)
      void chooseMatch(results, 0)
    } catch (error) {
      const message = error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
        ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : ''
      setProblem(message || `Could not search ${source}. Try again.`)
    } finally {
      setSearching(false)
    }
  }

  async function apply() {
    if (unavailable || !match || !chosen.size) return
    setProblem('')
    setSaving(true)
    try {
      await save(mergeMetadata(book, match, chosen))
      close()
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Could not apply the downloaded metadata.')
    } finally {
      setSaving(false)
    }
  }

  return <WorkspaceDialog title="Download metadata" description={book.title} close={saving ? undefined : close} actions={<>
    <button type="button" className="outline" disabled={saving} onClick={close}>Cancel</button>
    {fields.length > 0 && <button type="button" className="primary" disabled={unavailable || !chosen.size}
      onClick={() => void apply()}>{saving ? 'Applying…' : 'Apply selected changes'}</button>}
  </>}>
    <section className="metadata-download">
      <p>Search the selected source by ISBN. Leave ISBN blank to search by title and author.</p>
      <form className="metadata-editor" onSubmit={search}>
        <fieldset disabled={unavailable}>
          <div className="lookup-names lookup-source">
            <label>Metadata source<select value={plugin?.id ?? ''} onChange={event => {
              const value = event.target.value
              selectPlugin(metadataPlugins.find(item => item.id === value)?.id)
              clearMatches()
            }}>
              <option value="">Open Library</option>
              {metadataPlugins.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select></label>
            {plugin && <button type="button" className="outline" onClick={() => openPlugin(plugin.id)}>
              {plugin.name} settings…
            </button>}
          </div>
          <div className="lookup-isbn">
            <label>ISBN<input id="lookup-isbn" data-dialog-focus value={isbn} list="stored-isbns" maxLength={maxBookMetadataLength}
              placeholder="ISBN-10 or ISBN-13" aria-invalid={searchByIsbn && !normalizeIsbn(isbn)}
              onChange={event => { setIsbn(event.target.value); clearMatches() }} /></label>
            {searchByIsbn && <button type="button" className="outline" onClick={event => {
              event.currentTarget.parentElement?.querySelector('input')?.focus()
              setIsbn('')
              clearMatches()
            }}>Clear ISBN</button>}
          </div>
          <datalist id="stored-isbns">{storedIsbns.map(value => <option key={value} value={value} />)}</datalist>
          <div className="lookup-names">
            <label>Title<input id="lookup-title" value={title} maxLength={maxBookMetadataLength}
              onChange={event => { setTitle(event.target.value); clearMatches() }} /></label>
            <label>Author (optional)<input value={author} maxLength={maxBookMetadataLength}
              onChange={event => { setAuthor(event.target.value); clearMatches() }} /></label>
          </div>
          <button className="outline lookup-search" disabled={unavailable}>{searching ? 'Searching…' : `Search ${source}`}</button>
        </fieldset>
      </form>
      {matches?.length === 0 && <>
        <p role="status">No matching books found.</p>
        {searchByIsbn && <button type="button" className="outline" onClick={event => {
          event.currentTarget.ownerDocument.getElementById('lookup-title')?.focus()
          setIsbn('')
          clearMatches()
        }}>Try title and author</button>}
      </>}
      {match && matches && <>
        <label className="download-candidate">Match<select value={selected} disabled={unavailable}
          onChange={event => void chooseMatch(matches, Number(event.target.value))}>
          {matches.map((candidate, index) => <option key={index} value={index}>
            {[candidate.title, candidate.authors?.join(', '), candidate.additional.publicationDate ??
              (candidate.firstPublished ? `First published ${candidate.firstPublished}` : '')].filter(Boolean).join(' · ')}
          </option>)}
        </select></label>
        {loadingMatch && <p role="status">Loading details for this match…</p>}
        {detailsFailed && <div className="lookup-error">
          <p role="status">Could not load additional details for this match.</p>
          <button type="button" className="outline" disabled={unavailable}
            onClick={() => void chooseMatch(matches, selected, true)}>Retry details</button>
        </div>}
        {!loadingMatch && fields.length === 0 && <p role="status">This match has no new details to apply.</p>}
        {fields.length > 0 && <fieldset className="download-fields" disabled={unavailable}>
          <legend>Suggested changes</legend>
          {fields.map(({ key, label, value, current }) => <Fragment key={key}>
            <label>
              <input type="checkbox" checked={chosen.has(key)} onChange={event => {
                const updated = new Set(chosen)
                if (event.target.checked) updated.add(key)
                else updated.delete(key)
                setChosen(updated)
              }} />
              <span><strong>{label}</strong>
                {key !== 'comments' && <>
                  {current !== undefined && current !== '' && <span className="download-value download-current" dir="auto">Current · {current}</span>}
                  <span className="download-value" dir="auto">Suggested · {value}</span>
                </>}
              </span>
            </label>
            {key === 'comments' && <div className="download-description">
              {typeof current === 'string' && current && <div className="download-current">
                <strong>Current</strong>
                <BookComments comments={current} format={displayCommentFormat(book.additional)} />
              </div>}
              <div>
                <strong>Suggested</strong>
                <BookComments comments={String(value)} format={match.additional.commentsFormat} />
              </div>
            </div>}
          </Fragment>)}
        </fieldset>}
      </>}
      {problem && <div className="lookup-error">
        <p className="metadata-error" role="alert">{problem}</p>
        {/(Could not reach Open Library|Could not reach Hardcover|proxy settings)/i.test(problem) &&
          <button type="button" className="outline" onClick={event => {
            event.currentTarget.focus({ preventScroll: true })
            openSettings()
          }}>Proxy settings…</button>}
      </div>}
    </section>
  </WorkspaceDialog>
}
