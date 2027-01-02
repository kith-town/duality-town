/**
 * What each domain card costs its player to use, read by hand from the SRD (pp. 206-224): Hope to
 * spend and Stress to mark. It is not worked out from the text, where a target marks Stress too.
 *
 * Left out: tokens, what a target or an ally pays, and what a failed roll takes (Blighting Strike).
 * A card that isn't here costs neither. `cardCosts.test.ts` holds this against the cards' text.
 */
import type { Character, Derived } from './character'

/** Each cost as "2 Hope", or "What it is for: 2 Hope". The number is the least that must be paid. */
const COSTS: Record<string, string[]> = {
  // Arcana
  'rune-ward': ['The holder: 1 Hope'],
  'unleash-chaos': ['Refill its tokens: 1 Stress'],
  'wall-walk': ['1 Hope'],
  'floating-eye': ['1 Hope'],
  'blink-out': ['1 Hope, 1 more for each creature you bring'],
  'chain-lightning': ['2 Stress'],
  'cloaking-blast': ['1 Hope'],
  'arcane-reflection': ['any Hope'],
  'confusing-aura': ['Extra layers: any Stress'],
  'adjust-reality': ['5 Hope'],
  'falling-sky': ['any Stress'],
  // Blade
  'get-back-up': ['1 Stress'],
  whirlwind: ['1 Hope'],
  reckless: ['1 Stress'],
  'versatile-fighter': ['1 Stress'],
  'champions-edge': ['up to 3 Hope'],
  battlehardened: ['1 Hope'],
  'rage-up': ['1 Stress'],
  'glancing-blow': ['1 Stress'],
  'reapers-strike': ['1 Hope'],
  'battle-monster': ['4 Stress'],
  onslaught: ['Defend an ally: 1 Stress'],
  // Blood (The Void, playtest)
  'blood-spike': ['On a success: 1 Hope'],
  'brand-of-castigation': ['1 Stress'],
  palpitations: ['Give advantage: 1 Hope', 'Clear 2 Stress: 1 Hope'],
  'blood-puppet': ['On a success: 1 Hope, 1 more for dangerous terrain'],
  'grisly-harpoon': ['On a success: 1 Stress'],
  'viscous-form': ['1 Stress'],
  'parasite-of-the-will': ['Give disadvantage: 1 Hope'],
  'blood-bind': ['On a success: 1 Stress'],
  'blood-touched': ['Bonus to a Spellcast Roll: 1 Hope'],
  'vampiric-strike': ['1 Stress'],
  'glyph-of-hemorrhaging': ['On a success: 1 Hope'],
  // Bone
  'deft-maneuvers': ['1 Stress'],
  'i-see-it-coming': ['1 Stress'],
  ferocity: ['2 Hope'],
  brace: ['1 Stress'],
  boost: ['1 Stress'],
  redirect: ['1 Stress'],
  'know-thy-enemy': ['Learn about them: 1 Hope', 'Remove a Fear: 1 Stress'],
  'rapid-riposte': ['1 Stress'],
  recovery: ['For an ally: 1 Hope'],
  bonetouched: ['3 Hope'],
  'breaking-blow': ['1 Stress'],
  wrangle: ['1 Hope'],
  'splintering-strike': ['1 Hope'],
  deathrun: ['3 Hope'],
  // Codex
  'book-of-ava': ['Tava’s Armor: 1 Hope'],
  'book-of-illiat': ['Arcane Barrage: any Hope', 'Telepathy: 1 Hope'],
  'book-of-sitil': ['Parallela: 2 Hope'],
  'book-of-vagras': ['Arcane Door: 1 Hope'],
  'book-of-korvax': ['Recant: 1 Hope', 'Rune Circle: 1 Stress'],
  'book-of-exota': ['Create Construct: 1 Hope'],
  'book-of-grynn': ['Arcane Deflection: 1 Hope'],
  'manifest-wall': ['1 Hope'],
  codextouched: ['1 Stress'],
  'book-of-vyola': ['Shared Clarity: 1 Hope'],
  'safe-haven': ['2 Hope'],
  'disintegration-wave': ['1 Stress for each target'],
  'book-of-yarrow': ['Magic Immunity: 5 Hope'],
  'transcendent-union': ['5 Hope'],
  // Dread
  'umbral-veil': ['1 Stress'],
  'hideous-retribution': ['1 Stress'],
  'chains-of-affliction': ['2 Stress'],
  'summon-horror': ['1 Stress'],
  'dire-strike': ['1 Hope'],
  'spectral-mist': ['2 Hope'],
  darkfire: ['any Hope'],
  'jump-scare': ['1 Stress'],
  'dread-touched': ['2 Stress'],
  'wall-of-hunger': ['1 Hope'],
  'eldritch-flesh': ['Clear an Armor Slot: 2 Hope'],
  damnation: ['any Stress'],
  'avatar-of-terror': ['1 Stress', 'Each action roll: 1 Hope'],
  // Grace
  'deft-deceiver': ['1 Hope'],
  enrapture: ['Mark their Stress: 1 Stress'],
  invisibility: ['1 Stress'],
  'thought-delver': ['1 Hope'],
  'never-upstaged': ['1 Stress'],
  'endless-charisma': ['1 Hope'],
  'astral-projection': ['1 Stress'],
  'mass-enrapture': ['Mark their Stress: 1 Stress'],
  copycat: ['half the card’s level in Hope'],
  notorious: ['1 Stress'],
  // Midnight
  'rain-of-blades': ['1 Hope'],
  'uncanny-disguise': ['1 Stress'],
  'midnight-spirit': ['1 Hope'],
  chokehold: ['1 Stress'],
  'stealth-expertise': ['1 Stress for each roll'],
  'glyph-of-nightfall': ['1 Hope'],
  hush: ['1 Hope'],
  'phantom-retreat': ['1 Hope, 1 more to go back'],
  'dark-whispers': ['Ask a question: 1 Stress'],
  'mass-disguise': ['1 Stress'],
  midnighttouched: ['Add your Fear Die: 1 Stress'],
  'vanishing-dodge': ['1 Hope'],
  'specter-of-the-dark': ['1 Stress'],
  // Sage
  'gifted-tracker': ['any Hope'],
  'natures-tongue': ['Bonus to a Spellcast Roll: 1 Hope'],
  'vicious-entangle': ['A second target: 1 Hope'],
  'conjure-swarm': ['Armored Beetles: 1 Stress', 'Keep the beetles: 1 Hope', 'Fire Flies: 1 Hope'],
  'natural-familiar': ['1 Hope, 1 more if it flies', 'See through its eyes: 1 Stress'],
  'corrosive-projectile': ['Corrode for good: 2 or more Stress'],
  'towering-stalk': ['As an attack: 1 Stress'],
  'healing-field': ['Clear 2 Hit Points: 2 Hope'],
  'thorn-skin': ['1 Hope'],
  'wild-fortress': ['2 Hope'],
  'conjured-steeds': ['any Hope'],
  'wild-surge': ['1 Stress, 1 more when it ends'],
  'forest-sprites': ['any Hope'],
  'force-of-nature': ['1 Stress', 'Each action roll: 1 Hope'],
  // Splendor
  'bolt-beacon': ['1 Hope'],
  'mending-touch': ['2 Hope'],
  'healing-hands': ['1 Stress'],
  divination: ['3 Hope'],
  'life-ward': ['3 Hope'],
  'shape-material': ['1 Hope'],
  smite: ['3 Hope'],
  'healing-strike': ['2 Hope'],
  'shield-aura': ['1 Stress'],
  'stunning-sunlight': ['any Hope'],
  'overwhelming-aura': ['2 Hope'],
  'salvation-beam': ['any Stress'],
  invigoration: ['any Hope'],
  splendortouched: ['1 Hope for each Hit Point', '1 Stress for each Hit Point'],
  // Valor
  'forceful-push': ['Make them Vulnerable: 1 Hope'],
  'i-am-your-shield': ['1 Stress'],
  'bold-presence': ['1 Hope'],
  'support-tank': ['2 Hope'],
  'shrug-it-off': ['1 Stress'],
  'full-surge': ['3 Stress'],
  'ground-pound': ['2 Hope'],
  'hold-the-line': ['1 Hope'],
  'lead-by-example': ['1 Stress']
}

export type CardCost = {
  /** As the sheet says it: "Telepathy: 1 Hope". */
  says: string
  pay: 'Hope' | 'Stress'
  /** The least it takes of this character: 1 for "any Hope", 0 where whoever holds the card's ward pays. */
  least: number
}

export function costsOf(slug: string): CardCost[] {
  return (COSTS[slug] ?? []).map(says => {
    const price = says.slice(says.indexOf(':') + 1).trim()
    return {
      says,
      pay: /\bHope\b/.test(price) ? 'Hope' : 'Stress',
      least: says.startsWith('The holder') ? 0 : Number.parseInt(price, 10) || 1
    }
  })
}

/** Every card with a cost. */
export const COSTED: readonly string[] = Object.keys(COSTS)

const touchedCard = (domain: string) => (k: { slug: string }) =>
  k.slug === `${domain}touched` || k.slug === `${domain}-touched`

/** Four cards of one domain in the loadout, which its "-touched" card asks for. */
export const touched = (d: Pick<Derived, 'loadout'>, domain: string): boolean =>
  d.loadout.some(touchedCard(domain)) && d.loadout.filter(k => k.domain === domain).length >= 4

/** What a "-touched" card still waits for before it does anything, in words, or null. */
export const waitsFor = (
  k: { slug: string; domain: string },
  d: Pick<Derived, 'loadout'>
): string | null =>
  touchedCard(k.domain)(k) && !touched(d, k.domain)
    ? `needs 4 ${k.domain[0]?.toUpperCase()}${k.domain.slice(1)} cards`
    : null

/** Armor Slots that can be marked in place of a Stress: those left, with Gracetouched at work. */
export const slotsForStress = (
  play: Pick<Character['play'], 'armor'>,
  d: Pick<Derived, 'armorScore' | 'loadout'>
): number => (touched(d, 'grace') ? Math.max(0, d.armorScore.value - play.armor) : 0)

/** What the character is short of for a cost, in words, or null when they can pay it. */
export function shortOf(
  cost: CardCost,
  play: Pick<Character['play'], 'hope' | 'stress' | 'armor'>,
  d: Pick<Derived, 'stress' | 'armorScore' | 'loadout'>
): string | null {
  if (cost.pay === 'Hope') return play.hope < cost.least ? `you have ${play.hope}` : null
  const left = Math.max(0, d.stress.value - play.stress) + slotsForStress(play, d)
  return left < cost.least ? `${left} ${left === 1 ? 'slot' : 'slots'} left` : null
}
