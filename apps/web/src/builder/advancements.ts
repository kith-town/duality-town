/** The tiers' advancement options. `cost: 2` takes both of a level's picks. */
export const ADVANCEMENTS = {
  traits: {
    label: 'Two traits',
    gain: '+1 to two traits you have not raised in this tier',
    slots: 3,
    cost: 1,
    from: 2
  },
  hp: { label: 'Hit Point slot', gain: '+1 Hit Point slot', slots: 2, cost: 1, from: 2 },
  stress: { label: 'Stress slot', gain: '+1 Stress slot', slots: 2, cost: 1, from: 2 },
  experiences: {
    label: 'Two Experiences',
    gain: '+1 to two Experiences',
    slots: 1,
    cost: 1,
    from: 2
  },
  card: { label: 'Domain card', gain: 'An additional domain card', slots: 1, cost: 1, from: 2 },
  evasion: { label: 'Evasion', gain: '+1 Evasion', slots: 1, cost: 1, from: 2 },
  subclass: { label: 'Subclass card', gain: 'Your next subclass card', slots: 1, cost: 1, from: 3 },
  proficiency: {
    label: 'Proficiency',
    gain: '+1 Proficiency: your weapon rolls one more damage die',
    slots: 1,
    cost: 2,
    from: 3
  },
  // Brawler (SRD 2.0 p.10): "Once per tier, you can increase your Combo Die by one step as a
  // level advancement option." One slot in each tier's list, for a character with Combo Strike.
  combo: { label: 'Combo Die', gain: 'Your Combo Die one step larger', slots: 1, cost: 1, from: 2 },
  multiclass: {
    label: 'Multiclass',
    gain: 'A second class: its class feature, one of its domains and a foundation card',
    slots: 1,
    cost: 2,
    from: 3
  }
} as const
export type AdvancementKind = keyof typeof ADVANCEMENTS
export const ADVANCEMENT_KINDS = Object.keys(ADVANCEMENTS) as AdvancementKind[]
