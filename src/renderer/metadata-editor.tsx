import { createElement, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { bookTextFields, maxBookAuthors, maxBookCommentsLength, maxBookMetadataLength, parseBookMetadata,
  type AdditionalBookMetadata, type BookDetails, type BookMetadata } from '../shared/contracts'

const textFields = Object.keys(bookTextFields) as (keyof typeof bookTextFields)[]
const listLimit = maxBookAuthors * (maxBookMetadataLength + 1)
const lines = (text: string) => text.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
const identifierText = (metadata: AdditionalBookMetadata) => metadata.identifiers?.map(
  ({ type, value }) => type + ':' + value,
).join('\n') ?? ''

export function MetadataEditor({ book, close, save }: {
  book?: BookDetails; close: () => void; save: (metadata: BookMetadata) => Promise<void>
}) {
  const additional = book?.additional ?? {}
  const [commentsFormat, setCommentsFormat] = useState(additional.commentsFormat ?? 'text')
  const [comments, setComments] = useState(additional.comments ?? '')
  const [problem, setProblem] = useState('')
  const [saving, setSaving] = useState(false)
  const originalDate = book?.importedAt.slice(0, 10)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const form = new FormData(event.currentTarget)
    const field = (name: string) => String(form.get(name) ?? '')
    const numeric = (name: string) => field(name) === '' ? undefined : Number(field(name))
    let metadata: BookMetadata
    try {
      const authors = field('authors')
      const identifiers = field('identifiers')
      const added = field('importedAt')
      metadata = parseBookMetadata({
        title: field('title'),
        authors: book && authors === book.authors.join('\n') ? book.authors : lines(authors),
        importedAt: added && added !== originalDate ? added : undefined,
        additional: {
          ...Object.fromEntries(textFields.map(key => [key, field(key)])),
          seriesIndex: numeric('seriesIndex'),
          rating: numeric('rating'),
          pages: numeric('pages'),
          publicationDate: field('publicationDate'),
          tags: lines(field('tags')),
          languages: lines(field('languages')),
          identifiers: identifiers === identifierText(additional) ? additional.identifiers : lines(identifiers).map(line => {
            const delimiter = line.indexOf(':')
            return delimiter < 0 ? { type: '', value: line }
              : { type: line.slice(0, delimiter), value: line.slice(delimiter + 1) }
          }),
          comments, commentsFormat,
        },
      })
    } catch (error) {
      setProblem((error as Error).message)
      return
    }
    setProblem('')
    setSaving(true)
    try {
      await save(metadata)
      close()
    } catch {
      setProblem('Could not save book details. Try again.')
    } finally {
      setSaving(false)
    }
  }

  const textField = (name: keyof typeof bookTextFields, placeholder?: string) =>
    <label>{bookTextFields[name]}<input name={name} defaultValue={additional[name]} placeholder={placeholder}
      maxLength={maxBookMetadataLength} dir="auto" /></label>

  return <form className="metadata-editor" onSubmit={submit} onKeyDown={event => {
    if (event.key === 'Escape' && !saving) {
      event.preventDefault()
      close()
    }
  }}>
    <h2>{book ? 'Edit details' : 'New book'}</h2>
    <fieldset disabled={saving}>
      <label>Title<input name="title" autoFocus defaultValue={book?.title} maxLength={maxBookMetadataLength} dir="auto" /></label>
      {textField('titleSort', 'Uses the title if blank')}
      <label>Authors (one per line)<textarea name="authors" rows={3} defaultValue={book?.authors.join('\n')}
        maxLength={listLimit} dir="auto" /></label>
      {textField('authorSort', 'Uses the authors if blank')}
      {textField('series')}
      <label>Series index<input name="seriesIndex" type="number" step="any" defaultValue={additional.seriesIndex} /></label>
      {textField('publisher')}
      <label>Publication date<input name="publicationDate" defaultValue={additional.publicationDate}
        placeholder="YYYY, YYYY-MM or YYYY-MM-DD" maxLength={10} /></label>
      <label>Date added<input name="importedAt" type="date" defaultValue={originalDate} required={Boolean(book)} /></label>
      <label>Rating (out of 5)<input name="rating" type="number" min={0} max={5} step="any" defaultValue={additional.rating} /></label>
      <label>Tags (one per line)<textarea name="tags" rows={2} defaultValue={additional.tags?.join('\n')}
        maxLength={listLimit} dir="auto" /></label>
      <label>Languages (one code per line)<textarea name="languages" rows={2} defaultValue={additional.languages?.join('\n')}
        maxLength={listLimit} placeholder={'en\npt-BR'} /></label>
      <label>Identifiers (one type:value per line)<textarea name="identifiers" rows={3} defaultValue={identifierText(additional)}
        maxLength={2 * listLimit} placeholder={'isbn:9780140328721\ndoi:10.1000/example'} /></label>
      <label>Comments format<select value={commentsFormat}
        onChange={event => setCommentsFormat(event.target.value === 'html' ? 'html' : 'text')}>
        <option value="text">Plain text</option>
        <option value="html">HTML</option>
      </select></label>
      <label>Comments<textarea rows={5} value={comments} onChange={event => setComments(event.target.value)}
        maxLength={maxBookCommentsLength} dir="auto" /></label>
      {commentsFormat === 'html' && comments && <details><summary>Preview comments</summary>
        <BookComments comments={comments} format="html" />
      </details>}
      <details open={Boolean(additional.pages || additional.bookProducer || additional.rights || additional.publicationType) || undefined}>
        <summary>Additional fields</summary>
        <label>Pages<input name="pages" type="number" min={1} step={1} defaultValue={additional.pages} /></label>
        {textField('bookProducer')}
        {textField('rights')}
        {textField('publicationType')}
      </details>
    </fieldset>
    {problem && <p className="metadata-error" role="alert">{problem}</p>}
    <div className="metadata-actions">
      <button className="primary" disabled={saving}>{saving ? 'Saving…' : book ? 'Save details' : 'Create book'}</button>
      <button type="button" className="outline" disabled={saving} onClick={close}>Cancel</button>
    </div>
  </form>
}

const commentElements = new Set([
  'b', 'blockquote', 'br', 'code', 'dd', 'del', 'div', 'dl', 'dt', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'hr', 'i', 'ins', 'li', 'ol', 'p', 'pre', 's', 'small', 'span', 'strong', 'sub', 'sup', 'table', 'tbody',
  'td', 'th', 'thead', 'tr', 'u', 'ul',
])
const suppressedCommentElements = new Set(['script', 'style', 'iframe', 'object', 'template', 'noscript', 'title'])

// The template is inert. Only formatting elements and text are recreated, without attributes.
function formatComment(html: string): ReactNode[] {
  const template = document.createElement('template')
  template.innerHTML = html
  const render = (nodes: NodeListOf<ChildNode>, depth: number): ReactNode[] => Array.from(nodes, (node, key) => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent
    if (node.nodeType !== Node.ELEMENT_NODE || depth >= 32) return null
    const element = node as Element
    const tag = element.localName
    if (element.namespaceURI !== 'http://www.w3.org/1999/xhtml' || suppressedCommentElements.has(tag)) return null
    const children = render(element.childNodes, depth + 1)
    return commentElements.has(tag)
      ? createElement(tag, { key }, tag === 'br' || tag === 'hr' ? undefined : children)
      : createElement('span', { key }, children)
  })
  return render(template.content.childNodes, 0)
}

function BookComments({ comments, format }: { comments: string; format?: 'text' | 'html' }) {
  const content = useMemo(() => format === 'html' ? formatComment(comments) : comments, [comments, format])
  return <div className={'book-comments' + (format === 'html' ? '' : ' plain-comments')} dir="auto">{content}</div>
}

const fileSize = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
function bytesLabel(bytes: number) {
  if (bytes >= 1024 * 1024) return fileSize.format(bytes / (1024 * 1024)) + ' MiB'
  if (bytes >= 1024) return fileSize.format(bytes / 1024) + ' KiB'
  return bytes + ' B'
}

export function MetadataDetails({ book }: { book: BookDetails }) {
  const { additional: meta } = book
  const sizes = book.formats.map(format => format.toUpperCase() + ' ' + bytesLabel(book.formatSizes[format] ?? 0))
  const largest = Math.max(0, ...Object.values(book.formatSizes))
  const fields: [string, ReactNode][] = [
    ['Title sort', meta.titleSort ?? book.title], ['Author sort', meta.authorSort ?? book.authors.join(', ')],
    ['Series', meta.series], ['Series index', meta.seriesIndex], ['Publisher', meta.publisher],
    ['Publication date', meta.publicationDate], ['Date added', book.importedAt.slice(0, 10)],
    ['Last modified', new Date(book.lastModified).toLocaleString()], ['Rating', meta.rating === undefined ? '' : meta.rating + ' / 5'],
    ['Tags', meta.tags?.join(', ')], ['Languages', meta.languages?.join(', ')],
    ['Identifiers', meta.identifiers?.map(({ type, value }) =>
      <div key={JSON.stringify([type, value])}>{type === 'isbn' ? 'ISBN' : type}: {value}</div>)],
    ['Formats', book.formats.map(format => format.toUpperCase()).join(', ') || 'No files attached'],
    ['File size', largest ? bytesLabel(largest) : ''],
    ['File size by format', sizes.length > 1 ? sizes.join(', ') : ''], ['Pages', meta.pages],
    ['Book producer', meta.bookProducer], ['Rights', meta.rights], ['Publication type', meta.publicationType],
    ['Record ID', book.recordId], ['UUID', book.id],
  ]
  return <>
    <dl>{fields.filter(([, value]) => value !== undefined && value !== '').map(([label, value]) =>
      <div key={label}><dt>{label}</dt><dd dir="auto">{value}</dd></div>)}</dl>
    {meta.comments && <section className="comments-section" aria-label="Comments">
      <h3>Comments</h3><BookComments comments={meta.comments} format={meta.commentsFormat} />
    </section>}
  </>
}
