const tabList = document.querySelector('.theme-tabs')
const tabs = Array.from(tabList.querySelectorAll('button'))
const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')))

function selectTheme(index, focus = false) {
  tabs.forEach((tab, position) => {
    const selected = position === index
    tab.setAttribute('aria-selected', String(selected))
    tab.tabIndex = selected ? 0 : -1
    panels[position].hidden = !selected
  })
  if (focus) tabs[index].focus()
}

tabList.setAttribute('role', 'tablist')
tabList.setAttribute('aria-label', 'Passalibre themes')
tabs.forEach((tab, index) => {
  tab.setAttribute('role', 'tab')
  panels[index].setAttribute('role', 'tabpanel')
  panels[index].setAttribute('aria-labelledby', tab.id)
  tab.addEventListener('click', () => selectTheme(index))
  tab.addEventListener('keydown', event => {
    const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    const next = offset ? (index + offset + tabs.length) % tabs.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : undefined
    if (next === undefined) return
    event.preventDefault()
    selectTheme(next, true)
  })
})
selectTheme(0)
tabList.hidden = false
