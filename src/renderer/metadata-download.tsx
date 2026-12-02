import { useState, type FormEvent } from 'react'
import { maxBookMetadataLength, parseBookMetadata, type AdditionalBookMetadata, type BookDetails, type BookMetadata, type DesktopApi } from '../shared/contracts'
import { isBookIsbn, normalizeIsbn, parseMetadataLookupRequest, type MetadataMatch } from '../shared/metadata-lookup'
import { WorkspaceDialog } from './workspace-dialog'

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
  }).filter(({ current, value }) => current !== value)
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
    additional.commentsFormat = 'text'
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

export function MetadataDownload({ book, lookup, save, close, openSettings }: {
  book: BookDetails
  lookup: DesktopApi['lookupBookMetadata']
  save: (metadata: BookMetadata) => Promise<void>
  close: () => void
  openSettings: () => void
}) {
  const storedIsbns = [...new Set(book.additional.identifiers?.filter(isBookIsbn)
    .map(({ value }) => normalizeIsbn(value)).filter((value): value is string => Boolean(value)))]
  const [mode, setMode] = useState<'isbn' | 'title'>(storedIsbns.length ? 'isbn' : 'title')
  const [isbn, setIsbn] = useState(storedIsbns[0] ?? '')
  const [title, setTitle] = useState(book.title)
  const [author, setAuthor] = useState(book.authors[0] ?? '')
  const [matches, setMatches] = useState<MetadataMatch[]>()
  const [selected, setSelected] = useState(0)
  const [chosen, setChosen] = useState<ReadonlySet<DownloadField>>(new Set())
  const [searching, setSearching] = useState(false)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')
  const match = matches?.[selected]
  const fields = match ? previewFields(book, match) : []
  const unavailable = searching || saving

  function clearMatches() {
    setMatches(undefined)
    setProblem('')
  }

  function chooseMatch(results: MetadataMatch[], index: number) {
    setSelected(index)
    setChosen(new Set(results[index] ? previewFields(book, results[index]).map(({ key }) => key) : []))
    setProblem('')
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (unavailable) return
    clearMatches()
    setSearching(true)
    try {
      const request = parseMetadataLookupRequest(mode === 'isbn' ? { kind: mode, isbn } : { kind: mode, title, author })
      const results = await lookup(request)
      setMatches(results)
      chooseMatch(results, 0)
    } catch (error) {
      const message = error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
        ? error.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : ''
      setProblem(message || 'Could not search Open Library. Try again.')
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
      <p>Search sends the ISBN or title and author shown here to Open Library.</p>
      <form className="metadata-editor" onSubmit={search}>
        <fieldset disabled={unavailable}>
          <label>Search by<select value={mode} onChange={event => {
            setMode(event.target.value === 'isbn' ? 'isbn' : 'title')
            clearMatches()
          }}>
            <option value="isbn">ISBN</option>
            <option value="title">Title and author</option>
          </select></label>
          {mode === 'isbn' ? <>
            <label>ISBN<input data-dialog-focus value={isbn} list="stored-isbns" maxLength={maxBookMetadataLength}
              onChange={event => { setIsbn(event.target.value); clearMatches() }} /></label>
            <datalist id="stored-isbns">{storedIsbns.map(value => <option key={value} value={value} />)}</datalist>
          </> : <div className="lookup-names">
            <label>Title<input data-dialog-focus value={title} maxLength={maxBookMetadataLength}
              onChange={event => { setTitle(event.target.value); clearMatches() }} /></label>
            <label>Author (optional)<input value={author} maxLength={maxBookMetadataLength}
              onChange={event => { setAuthor(event.target.value); clearMatches() }} /></label>
          </div>}
          <button className="outline lookup-search" disabled={unavailable}>{searching ? 'Searching…' : 'Search Open Library'}</button>
        </fieldset>
      </form>
      {matches?.length === 0 && <>
        <p role="status">No matching books found.</p>
        {mode === 'isbn' && <button type="button" className="outline" onClick={() => {
          setMode('title')
          clearMatches()
        }}>Try title and author</button>}
      </>}
      {match && matches && <>
        <label className="download-candidate">Match<select value={selected} disabled={unavailable}
          onChange={event => chooseMatch(matches, Number(event.target.value))}>
          {matches.map((candidate, index) => <option key={index} value={index}>
            {[candidate.title, candidate.authors?.join(', '), candidate.additional.publicationDate ??
              (candidate.firstPublished ? `First published ${candidate.firstPublished}` : '')].filter(Boolean).join(' · ')}
          </option>)}
        </select></label>
        {fields.length === 0 && <p role="status">This match has no new details to apply.</p>}
        {fields.length > 0 && <fieldset className="download-fields" disabled={unavailable}>
          <legend>Suggested changes</legend>
          {fields.map(({ key, label, value, current }) => <label key={key}>
            <input type="checkbox" checked={chosen.has(key)} onChange={event => {
              const updated = new Set(chosen)
              if (event.target.checked) updated.add(key)
              else updated.delete(key)
              setChosen(updated)
            }} />
            <span><strong>{label}</strong>
              {current !== undefined && current !== '' && <span className="download-value download-current" dir="auto">Current · {current}</span>}
              <span className="download-value" dir="auto">Suggested · {value}</span>
            </span>
          </label>)}
        </fieldset>}
      </>}
      {problem && <div className="lookup-error">
        <p className="metadata-error" role="alert">{problem}</p>
        {/(Could not reach Open Library|proxy settings)/i.test(problem) &&
          <button type="button" className="outline" onClick={event => {
            event.currentTarget.focus({ preventScroll: true })
            openSettings()
          }}>Proxy settings…</button>}
      </div>}
    </section>
  </WorkspaceDialog>
}
