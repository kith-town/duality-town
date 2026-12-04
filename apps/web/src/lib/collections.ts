import type { CollectionName } from 'daggerheart-reference'

/** The reference sections, in nav order, with their page titles. */
export const SECTIONS: { collection: CollectionName; title: string }[] = [
  { collection: 'classes', title: 'Classes' },
  { collection: 'subclasses', title: 'Subclasses' },
  { collection: 'domains', title: 'Domains' },
  { collection: 'domain-cards', title: 'Domain Cards' },
  { collection: 'ancestries', title: 'Ancestries' },
  { collection: 'communities', title: 'Communities' },
  { collection: 'adversaries', title: 'Adversaries' },
  { collection: 'environments', title: 'Environments' },
]
