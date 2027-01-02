import type { CollectionName } from 'daggerheart-reference'

/** A reference section: its collection and page title. */
export type Section = { collection: CollectionName; title: string }

/** The reference sections, grouped as on the home page and in the nav. Rules have their own pages. */
export const GROUPS: { title: string; sections: Section[] }[] = [
  {
    title: 'Characters',
    sections: [
      {
        collection: 'classes',
        title: 'Classes'
      },
      {
        collection: 'subclasses',
        title: 'Subclasses'
      },
      { collection: 'ancestries', title: 'Ancestries' },
      { collection: 'communities', title: 'Communities' },
      { collection: 'transformations', title: 'Transformations' },
      { collection: 'beastforms', title: 'Beastforms' }
    ]
  },
  {
    title: 'Domains',
    sections: [
      { collection: 'domains', title: 'Domains' },
      { collection: 'domain-cards', title: 'Domain Cards' }
    ]
  },
  {
    title: 'Equipment',
    sections: [
      { collection: 'weapons', title: 'Weapons' },
      { collection: 'armor', title: 'Armor' },
      { collection: 'items', title: 'Items' },
      { collection: 'consumables', title: 'Consumables' }
    ]
  },
  {
    title: 'Running the game',
    sections: [
      { collection: 'adversaries', title: 'Adversaries' },
      { collection: 'environments', title: 'Environments' }
    ]
  }
]

export const SECTIONS: Section[] = GROUPS.flatMap(g => g.sections)

export function sectionOf(collection: CollectionName): Section {
  const s = SECTIONS.find(x => x.collection === collection)
  if (!s) throw new Error(`no section for ${collection}`)
  return s
}

export const DOMAIN_SLUGS = [
  'arcana',
  'blade',
  'bone',
  'codex',
  'dread',
  'grace',
  'midnight',
  'sage',
  'splendor',
  'valor'
] as const

export const TIER_LEVELS: Record<number, string> = {
  1: 'Level 1',
  2: 'Levels 2–4',
  3: 'Levels 5–7',
  4: 'Levels 8–10'
}

/** A name with its article: "an Assassin", "a Bard". */
export const an = (s: string): string => `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${s}`
