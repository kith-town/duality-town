import type { CollectionName } from 'daggerheart-reference'

/** A reference section: its collection, page title and one-line blurb. */
export type Section = { collection: CollectionName; title: string; blurb: string }

/** The reference sections, grouped as on the home page and in the nav. Rules have their own pages. */
export const GROUPS: { title: string; sections: Section[] }[] = [
  {
    title: 'Characters',
    sections: [
      {
        collection: 'classes',
        title: 'Classes',
        blurb: 'Domains, Hit Points, Evasion and features'
      },
      {
        collection: 'subclasses',
        title: 'Subclasses',
        blurb: 'Foundation, specialization and mastery'
      },
      { collection: 'ancestries', title: 'Ancestries', blurb: 'Two features each' },
      { collection: 'communities', title: 'Communities', blurb: 'One feature each' },
      { collection: 'transformations', title: 'Transformations', blurb: 'Optional, with your GM' },
      { collection: 'beastforms', title: 'Beastforms', blurb: 'Druid shapes by tier' }
    ]
  },
  {
    title: 'Domains',
    sections: [
      { collection: 'domains', title: 'Domains', blurb: 'The ten domains' },
      { collection: 'domain-cards', title: 'Domain Cards', blurb: 'Abilities, spells, grimoires' }
    ]
  },
  {
    title: 'Equipment',
    sections: [
      { collection: 'weapons', title: 'Weapons', blurb: 'Primary and secondary, by tier' },
      { collection: 'armor', title: 'Armor', blurb: 'Thresholds and Armor Score' },
      { collection: 'items', title: 'Items', blurb: 'Loot you keep' },
      { collection: 'consumables', title: 'Consumables', blurb: 'Loot you use once' }
    ]
  },
  {
    title: 'Running the game',
    sections: [
      { collection: 'adversaries', title: 'Adversaries', blurb: 'Stat blocks by tier' },
      { collection: 'environments', title: 'Environments', blurb: 'Stat blocks for places' }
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

export function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}
