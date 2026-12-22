/** The wizard's pages (`Builder.tsx`), and what each one still needs a choice for. */
import { type Character, progress, startCards, UNARMED, UNARMORED } from './character'
import { find } from './data'
import { handsFull } from './hands'
import { armorOf, weaponOf } from './homebrew'
import { traitsLeft } from './traitSpread'

/** The wizard's pages. Heritage and gear are SRD steps split into sub-pages. */
export const PAGES = [
  'class',
  'ancestry',
  'community',
  'transformation',
  'traits',
  'primary',
  'secondary',
  'armor',
  'experiences',
  'cards',
  'story'
] as const
export type Page = (typeof PAGES)[number]

export const PAGE_LABEL: Record<Page, string> = {
  class: 'Class',
  ancestry: 'Ancestry',
  community: 'Community',
  transformation: 'Transformation',
  traits: 'Traits',
  primary: 'Primary',
  secondary: 'Secondary',
  armor: 'Armor and pack',
  experiences: 'Experiences',
  cards: 'Domain cards',
  story: 'Story'
}
/** Pages the SRD asks for a choice on: every page but Transformation, Secondary and Story. */
export const OPTIONAL: readonly string[] = ['transformation', 'secondary', 'story']

export const noOffhand = (c: Character) => handsFull(c) || c.primary === UNARMED

export function pageDone(page: Page, c: Character): boolean {
  const cls = find.class(c.class)
  const p = progress(c)
  switch (page) {
    case 'class':
      return p.class
    case 'ancestry':
      return !!find.ancestry(c.ancestry)
    case 'community':
      return !!find.community(c.community)
    case 'transformation':
      // Optional: its mark fills once one is taken.
      return !!find.transformation(c.transformation)
    case 'primary':
      return !!weaponOf(c, c.primary) || (c.primary === UNARMED && cls?.slug === 'brawler')
    case 'secondary':
      // Optional: its mark fills once a weapon is in the off hand.
      return !!weaponOf(c, c.secondary)
    case 'armor':
      return (
        (!!armorOf(c, c.armor) || c.armor === UNARMORED) &&
        c.potion !== null &&
        c.classItem !== null
      )
    default:
      return p[page]
  }
}

/** A choice the SRD asks for that is not made yet. */
export type Gap = {
  page: Page
  /** What is missing, in words: "potion". */
  what: string
  /** Where on its page it is chosen, when that can be below what the player is reading. */
  at?: string
}

const more = (n: number, of: number, one: string) =>
  `${n}${n < of ? ' more' : ''} ${one}${n === 1 ? '' : 's'}`

/** What is still to choose, on one page or on every page the SRD asks for a choice on. */
export function gaps(c: Character, on?: Page): Gap[] {
  const out: Gap[] = []
  for (const page of on ? [on] : PAGES) {
    if (OPTIONAL.includes(page) || pageDone(page, c)) continue
    const add = (what: string, at?: string) => out.push({ page, what, ...(at ? { at } : {}) })
    if (page === 'class') {
      if (find.class(c.class)) add('subclass', '.wz-subs-head')
      else add('class')
    } else if (page === 'traits') {
      const left = traitsLeft(c).length
      add(left === 6 ? 'traits' : more(left, 6, 'trait'))
    } else if (page === 'primary') add('primary weapon')
    else if (page === 'armor') {
      if (!armorOf(c, c.armor) && c.armor !== UNARMORED) add('armor', '[data-list="Armor"]')
      if (c.potion === null) add('potion', '[data-list="Potion"]')
      if (c.classItem === null) add('class item', '[data-list="Class item"]')
    } else if (page === 'experiences')
      add(more(c.experiences.filter(e => !e.trim()).length, 2, 'Experience'), '.exp-inputs')
    else if (page === 'cards' && c.cards.length > startCards(c))
      add(`${c.cards.length - startCards(c)} fewer domain cards`)
    else if (page === 'cards')
      add(more(startCards(c) - c.cards.length, startCards(c), 'domain card'))
    else add(PAGE_LABEL[page].toLowerCase())
  }
  return out
}
