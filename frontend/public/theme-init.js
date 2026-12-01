// Applies the saved theme before the first paint (external file: CSP script-src 'self').
// Keep in sync with src/theme/ThemeProvider.tsx (key, class, theme-color values).
;(function () {
  var theme = 'system'
  try {
    var saved = localStorage.getItem('gestionale.theme')
    if (saved === 'light' || saved === 'dark' || saved === 'system') theme = saved
  } catch (e) {
    // storage unavailable: follow the system
  }
  var dark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  var root = document.documentElement
  root.classList.toggle('dark', dark)
  root.style.colorScheme = dark ? 'dark' : 'light'
  if (theme !== 'system') {
    var metas = document.querySelectorAll('meta[name="theme-color"]')
    for (var i = 0; i < metas.length; i++) {
      metas[i].setAttribute('content', dark ? '#111111' : '#fbf9f6')
    }
  }
})()
