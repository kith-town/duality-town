try {
  let chosen = null
  try {
    chosen = localStorage.getItem('duality.theme')
  } catch {}
  const theme =
    chosen === 'dark' || (chosen !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
      ? 'dark'
      : 'light'
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="color-scheme"]').content = theme
  if (theme === 'dark') document.querySelector('meta[name="theme-color"]').content = '#150d22'
  // The room the header holds for the account, once signed in (components/SignIn.astro).
  const account = Number(localStorage.getItem('duality.accountWidth'))
  if (account > 0) document.documentElement.style.setProperty('--account-width', `${account}px`)
  // Someone was signed in when this browser was last here.
  if (
    localStorage.getItem('duality.accountHere') !== '0' &&
    ['accountHere', 'accountWidth', 'characters.holding', 'campaigns.holding'].some(
      key => localStorage.getItem(`duality.${key}`) !== null
    )
  )
    document.documentElement.dataset.accountHere = ''
  // Reference lists: Table (the default) or Cards, for the whole site.
  const old = localStorage.getItem('cardView')
  let view =
    new URLSearchParams(location.search).get('view') ||
    localStorage.getItem('duality.listView') ||
    (old === 'rows' ? 'table' : old)
  if (view === 'rows') view = 'table'
  // Cards was once also laid out as a Deck: a pick or a link from then opens as Cards.
  if (view === 'deck') view = 'cards'
  // Two lists too long for a phone's table open as cards there, until the reader picks.
  if (
    !view &&
    /^\/(2\.0\/)?(weapons|armor)\/?$/.test(location.pathname) &&
    matchMedia('(max-width: 40rem)').matches
  )
    view = 'cards'
  if (view === 'cards') document.documentElement.dataset.listView = view
} catch {}
