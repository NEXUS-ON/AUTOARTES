(() => {
  const key = 'auto-artes.theme'
  const root = document.documentElement
  const valid = value => value === 'light' || value === 'dark'
  let active
  let controls = []

  function savedTheme() {
    try {
      const value = window.localStorage.getItem(key)
      return valid(value) ? value : null
    } catch {
      return null
    }
  }

  function apply(theme) {
    active = theme
    root.dataset.theme = theme
    const color = document.querySelector('meta[name="theme-color"]')
    if (color) color.content = theme === 'light' ? '#f8f3e8' : '#100e0b'
    for (const control of controls) control.checked = control.value === theme
  }

  apply(savedTheme() || 'dark')
  document.addEventListener('DOMContentLoaded', () => {
    controls = [...document.querySelectorAll('[data-theme-switch] input[type="radio"]')]
    for (const control of controls) {
      control.addEventListener('change', () => {
        if (!control.checked || !valid(control.value)) return
        apply(control.value)
        try { window.localStorage.setItem(key,active) } catch { /* The current page keeps the selected theme. */ }
      })
    }
    apply(savedTheme() || active)
    for (const group of document.querySelectorAll('[data-theme-switch]')) group.hidden = false
  })
  window.addEventListener('pageshow', () => apply(savedTheme() || active))
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(savedTheme() || 'dark')
  })
})()
