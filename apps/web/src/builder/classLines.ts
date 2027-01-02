/**
 * What each class is like, in one line for the builder's class list: a phrase
 * from its own description, word for word (`__tests__/wizardPages.test.ts` holds it to that).
 */
const WORD_FOR_WORD: Record<string, string> = {
  assassin: 'masters at inflicting deadly injuries with precise strikes',
  'blood-hunter': 'harness the power of hemocraft',
  bard: 'the most charismatic people in all the realms',
  brawler: 'Experts in unarmed combat',
  druid: 'druids can learn to transform into beasts and shape nature itself',
  guardian: 'defending their cohort above all else',
  ranger: 'pursuing their quarry with cunning and patience',
  rogue: 'trick their foes through social manipulation',
  seraph: 'divine fighters and healers imbued with sacred purpose',
  sorcerer: 'innate magic users',
  summoner: 'call forth and command otherworldly entities',
  warlock: 'an otherworldly patron in exchange for incredible power',
  warrior: 'dedication to the mastery of weapons and violence',
  witch: 'commune with the forces of nature',
  wizard: 'acquire and hone immense magical power'
}

/** The same, starting with a capital. */
export const CLASS_LINE: Record<string, string> = Object.fromEntries(
  Object.entries(WORD_FOR_WORD).map(([slug, line]) => [
    slug,
    line[0]?.toUpperCase() + line.slice(1)
  ])
)
