import { createElement, type ReactNode } from 'react'
import type { EpubContentNode, EpubLinkTarget } from '../shared/epub-reader'

export function renderEpubContent(nodes: EpubContentNode[], navigate: (target: EpubLinkTarget) => void, inheritedDirection?: string): ReactNode {
  return nodes.map((node, index) => {
    if (node.kind === 'text') return node.text
    const props = { key: index, 'data-epub-anchor': node.anchor }
    if (node.kind === 'image') return <img {...props} key={index} src={node.src} alt={node.alt} width={node.width} height={node.height} />
    const direction = node.direction ?? (inheritedDirection ? undefined :
      /^(?:p|li|h[1-6]|blockquote|figcaption|dt|dd|td|th)$/.test(node.tag) ? 'auto' : undefined)
    const children = renderEpubContent(node.children, navigate, direction ?? inheritedDirection)
    if (node.tag === 'a') {
      const target = node.target
      return target ? <a {...props} key={index} className="reader-link" href="#"
        onClick={event => { event.preventDefault(); navigate(target) }}>{children}</a> : <span {...props} key={index}>{children}</span>
    }
    const classes = [
      node.align && `reader-align-${node.align}`,
      node.fontWeight && `reader-weight-${node.fontWeight}`,
      node.fontStyle && `reader-font-${node.fontStyle}`,
    ].filter(Boolean).join(' ')
    return createElement(node.tag, {
      ...props, dir: direction, className: classes || undefined,
    }, node.tag === 'br' || node.tag === 'hr' || node.tag === 'wbr' ? undefined : children)
  })
}
