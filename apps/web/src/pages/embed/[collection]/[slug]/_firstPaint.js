// Light or dark as the reader's system is: the page around it can't say.
;(() => {
  const dark = matchMedia('(prefers-color-scheme: dark)')
  const wear = () => {
    document.documentElement.dataset.theme = dark.matches ? 'dark' : 'light'
  }
  wear()
  dark.addEventListener('change', wear)
})()
