/**
 * A link that a chat app previews: a page the Worker writes per request, with the title,
 * description and image in its Open Graph tags, that sends a browser straight on into the app.
 * The app's own routes follow `#`, which a chat app never sees, so every link people paste
 * (`/join/<invite>/`, `/c/<token>/`, `/t/<table>/`) is one of these.
 */

export const attr = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  )

export interface LinkPage {
  title: string
  description: string
  /** The preview image, a path on this site or an absolute URL. */
  image: string
  /** The image's size when it is one of the site's own 1200×630 previews; omitted for artwork. */
  sized?: boolean
  /** Where a browser goes: an address in the app. */
  app: string
  /** False when the link shows nothing: the page answers 404 and the preview says why. */
  found: boolean
}

/** The page for `request`, or null when it is not a read. */
export function linkPage(request: Request, page: LinkPage): Response | null {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null
  const url = new URL(request.url)
  const image = new URL(page.image, url.origin).href
  const t = attr(page.title)
  const d = attr(page.description)
  const size = page.sized
    ? `
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">`
    : ''
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t}</title>
<meta name="description" content="${d}">
<meta name="robots" content="noindex">
<meta property="og:site_name" content="Duality.town">
<meta property="og:type" content="website">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:url" content="${attr(url.href)}">
<meta property="og:image" content="${attr(image)}">${size}
<meta property="og:image:alt" content="${t}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#2e2147">
<meta http-equiv="refresh" content="0; url=${attr(page.app)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<script>location.replace(${JSON.stringify(page.app)})</script>
</head>
<body>
<p>${d} <a href="${attr(page.app)}">Open it on Duality.town</a>.</p>
</body>
</html>`
  return new Response(request.method === 'HEAD' ? null : html, {
    status: page.found ? 200 : 404,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex',
    },
  })
}
