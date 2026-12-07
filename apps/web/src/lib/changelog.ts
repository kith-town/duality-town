/**
 * The changelog's URLs and labels: `/changelog/` lists each SRD edition and the official errata
 * it folds in; `/changelog/<from>-to-<to>/` is the edition diff, one per pair of editions.
 */
import type { CollectionName } from 'daggerheart-reference'
import { SECTIONS, sectionOf } from './collections'

export const CHANGELOG = '/changelog/'

/** The diff page's slug and URL for two SRD versions: `2.0-to-2.1`. */
export const pairSlug = (from: string, to: string) => `${from}-to-${to}`
export const diffUrl = (from: string, to: string) => `${CHANGELOG}${pairSlug(from, to)}/`

/** The changelog anchor of one errata source. */
export const errataUrl = (id: string) => `${CHANGELOG}#${id}`

/** `2025-09-09` → `Sep 9, 2025`, read as a calendar date (no time zone shift). */
export function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

const words = (s: string) =>
  s
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase())

/**
 * A diff path as a reader names it: `features[Rampage].text` → `Rampage`,
 * `damage.dice` → `Damage › dice`, `thresholds.major` → `Thresholds › major`.
 */
export function fieldLabel(path: string): string {
  const parts = path
    .replace(/\.text$/, '')
    .split('.')
    .map((seg) => {
      const named = /^\w+\[(.+)\]$/.exec(seg)
      return named ? (named[1] as string) : words(seg)
    })
  return parts.join(' › ')
}

/** The collections in reading order: the rules, then the reference sections as the nav lists them. */
export const COLLECTION_ORDER: CollectionName[] = ['rules', ...SECTIONS.map((s) => s.collection)]

export const collectionTitle = (c: CollectionName) => (c === 'rules' ? 'Rules' : sectionOf(c).title)

/** Rules text without its Markdown emphasis, so a diff compares and shows the words alone. */
export const plain = (md: string) => md.replace(/\*{1,3}([^*\n]+)\*{1,3}/g, '$1')
