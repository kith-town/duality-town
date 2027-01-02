/** The tiers' advancement options. `cost: 2` takes both of a level's picks. */
export const ADVANCEMENTS = {
  traits: {
    label: 'Two traits',
    gain: 'Choose two unmarked character traits and gain a permanent +1 bonus to them.',
    slots: 3,
    cost: 1,
    from: 2
  },
  hp: { label: 'Hit Point slot', gain: '+1 Hit Point slot', slots: 2, cost: 1, from: 2 },
  stress: { label: 'Stress slot', gain: '+1 Stress slot', slots: 2, cost: 1, from: 2 },
  experiences: {
    label: 'Two Experiences',
    gain: 'Choose two Experiences on your character sheet and gain a permanent +1 bonus to both.',
    slots: 1,
    cost: 1,
    from: 2
  },
  card: {
    label: 'Domain card',
    gain: 'You can choose an additional domain card at or below your level or from your class’s domains.',
    slots: 1,
    cost: 1,
    from: 2
  },
  evasion: {
    label: 'Evasion',
    gain: 'Gain a permanent +1 bonus to your Evasion.',
    slots: 1,
    cost: 1,
    from: 2
  },
  subclass: {
    label: 'Subclass card',
    gain: 'Take the next card for your subclass.',
    slots: 1,
    cost: 1,
    from: 3
  },
  proficiency: {
    label: 'Proficiency',
    gain: 'Fill in one of the open circles in the “Proficiency” section of your character sheet, then increase your weapon’s number of damage dice by 1.',
    slots: 1,
    cost: 2,
    from: 3
  },
  // Brawler (SRD 2.0 p.10): "Once per tier, you can increase your Combo Die by one step as a
  // level advancement option." One slot in each tier's list, for a character with Combo Strike.
  combo: {
    label: 'Combo Die',
    gain: 'Once per tier, you can increase your Combo Die by one step as a level advancement option.',
    slots: 1,
    cost: 1,
    from: 2
  },
  multiclass: {
    label: 'Multiclass',
    gain: 'Choose an additional class, select one of its domains, and gain its class feature.',
    slots: 1,
    cost: 2,
    from: 3
  }
} as const
export type AdvancementKind = keyof typeof ADVANCEMENTS
export const ADVANCEMENT_KINDS = Object.keys(ADVANCEMENTS) as AdvancementKind[]
