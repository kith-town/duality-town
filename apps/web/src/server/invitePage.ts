/**
 * `/join/<invite>/`: the invite links made before the campaigns app had real addresses. Each is
 * sent on, for good, to the join screen's own address, `/campaigns/join/<invite>/`, whose preview
 * names the campaign and its GM (`server/appPage.ts`). Chat apps follow the redirect.
 */
export const JOIN_PATH = /^\/join\/([A-Za-z0-9_-]{16,64})\/?$/

/** The answer for a `/join/<invite>/` request, or null for any other path. */
export function invitePage(request: Request): Response | null {
  const url = new URL(request.url)
  const m = JOIN_PATH.exec(url.pathname)
  if (!m || (request.method !== 'GET' && request.method !== 'HEAD')) return null
  return Response.redirect(new URL(`/campaigns/join/${m[1]}/`, url.origin).href, 301)
}
