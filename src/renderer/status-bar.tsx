import type { ReactNode, Ref } from 'react'
import type { PluginStatusItemProps } from '../shared/official-plugin-runtime'

export function StatusItem({ label, onActivate }: PluginStatusItemProps) {
  if (onActivate) {
    return <button type="button" className="status-item" title={label} onClick={event => {
      event.currentTarget.focus({ preventScroll: true })
      onActivate()
    }}>{label}</button>
  }
  return <span className="status-item" title={label}>{label}</span>
}

export function StatusBar({ message, tone, actions, pluginItems }: {
  message: string
  tone?: 'normal' | 'error'
  actions?: ReactNode
  pluginItems: Ref<HTMLDivElement>
}) {
  return <footer className="status" data-tone={tone}>
    <span className="status-message" aria-live="polite" title={message}>{message}</span>
    <div className="status-items">
      {actions}
      <div className="status-plugins" ref={pluginItems} />
    </div>
  </footer>
}
