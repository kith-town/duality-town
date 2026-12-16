/**
 * The route a page view counts as (`kithtown/worker/usage`). The Builder,
 * Campaigns and invite links are apps whose addresses hold short ids (a
 * character's, a campaign's, a homebrew entry's) that can read as words, so
 * they count as their section alone; every other page is the kit's `routeOf`.
 */
import { routeOf } from 'kithtown/worker/usage'

const APPS = new Set(['build', 'campaigns', 'join'])

export function usageRoute(path: string): string {
  const section = routeOf(path).split('/')[1] ?? ''
  return APPS.has(section) ? `/${section}/` : routeOf(path)
}
