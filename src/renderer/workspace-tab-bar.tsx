import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { LibraryTab } from './workspace-tabs'

export function WorkspaceTabBar({ tabs, active, canAdd, activate, close, duplicate, move, rename }: {
  tabs: LibraryTab[]
  active: LibraryTab
  canAdd: boolean
  activate: (id: number) => void
  close: (id: number) => void
  duplicate: () => void
  move: (direction: 1 | -1) => void
  rename: (name: string) => void
}) {
  const tablist = useRef<HTMLDivElement>(null)
  const [renameId, setRenameId] = useState<number>()
  const summary = useRef<HTMLElement>(null)
  const index = tabs.findIndex(tab => tab.id === active.id)

  function select(id: number) {
    setRenameId(undefined)
    activate(id)
  }

  function endRename() {
    setRenameId(undefined)
    summary.current?.focus()
  }

  function keyboard(event: KeyboardEvent<HTMLButtonElement>) {
    const offset = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
    const next = offset ? (index + offset + tabs.length) % tabs.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : index
    if (event.key === 'Delete' && active.id !== 0) {
      event.preventDefault()
      const id = (tabs[index + 1] ?? tabs[index - 1]).id
      tablist.current?.querySelector<HTMLButtonElement>(`#workspace-tab-${id}`)?.focus()
      close(active.id)
    } else if (offset || event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      const id = tabs[next].id
      tablist.current?.querySelector<HTMLButtonElement>(`#workspace-tab-${id}`)?.focus()
      select(id)
    }
  }

  function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim()
    if (name) rename(name.slice(0, 48))
    endRename()
  }

  return <div className="tab-bar">
    <div className="workspace-tabs" role="tablist" aria-label="Library tabs" ref={tablist}>
      {tabs.map(tab => <button key={tab.id} id={`workspace-tab-${tab.id}`} role="tab"
        aria-selected={active.id === tab.id} aria-controls="workspace-panel"
        tabIndex={active.id === tab.id ? 0 : -1} title={tab.name}
        onClick={() => select(tab.id)} onKeyDown={keyboard}>
        {tab.name}
      </button>)}
    </div>
    <details className="tab-actions" key={active.id} onToggle={event => {
      if (!event.currentTarget.open) setRenameId(undefined)
    }}>
      <summary ref={summary}>Tab actions</summary>
      <div className="tab-actions-menu">
        {renameId === active.id && active.id !== 0 ? <form onSubmit={saveName}>
          <input name="name" aria-label="Tab name" defaultValue={active.name} maxLength={48} autoFocus required />
          <button type="submit" className="outline">Save name</button>
          <button type="button" className="text-button" onClick={endRename}>Cancel</button>
        </form> : <>
          <button className="text-button" onClick={duplicate} disabled={!canAdd}>Duplicate tab</button>
          {active.id !== 0 && <>
            <button className="text-button" onClick={() => setRenameId(active.id)}>Rename tab</button>
            <button className="text-button" onClick={() => move(-1)} disabled={index < 2}>Move tab left</button>
            <button className="text-button" onClick={() => move(1)} disabled={index === tabs.length - 1}>Move tab right</button>
            <button className="text-button" onClick={() => close(active.id)}>Close tab</button>
          </>}
        </>}
      </div>
    </details>
  </div>
}
