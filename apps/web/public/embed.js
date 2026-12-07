// Duality.town embeds: fits each Duality.town iframe on this page to its card's height.
// Paste once beside the iframes: <script async src="https://duality.town/embed.js"></script>
;(() => {
  if (window.__dualityTownEmbeds) return
  window.__dualityTownEmbeds = true
  window.addEventListener('message', (event) => {
    if (event.origin !== 'https://duality.town') return
    const data = event.data
    if (data?.dualityTown !== 'embed-height' || typeof data.height !== 'number') return
    for (const frame of document.querySelectorAll('iframe')) {
      if (frame.contentWindow === event.source) frame.style.height = `${Math.ceil(data.height)}px`
    }
  })
})()
