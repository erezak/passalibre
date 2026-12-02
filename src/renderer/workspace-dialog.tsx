import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'

export function WorkspaceDialog({ title, description, close, actions, children, className }: {
  title: string; description?: string; close: (() => void) | undefined; actions: ReactNode; children: ReactNode; className?: string
}) {
  const label = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    const previous = document.activeElement
    if (typeof element.showModal === 'function') element.showModal()
    else element.open = true
    element.querySelector<HTMLElement>('[data-dialog-focus]')?.focus({ preventScroll: true })
    return () => {
      if (typeof element.close === 'function') element.close()
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [])
  return <dialog ref={dialog} className={className ? `workspace-dialog ${className}` : 'workspace-dialog'} aria-labelledby={label} onCancel={event => {
    event.preventDefault()
    close?.()
  }}>
    <header className="dialog-heading">
      <h2 id={label}>{title}</h2>
      {description && <p dir="auto">{description}</p>}
    </header>
    <div className="dialog-body">{children}</div>
    <footer className="dialog-actions">{actions}</footer>
  </dialog>
}
