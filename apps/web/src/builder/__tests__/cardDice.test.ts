import { describe, expect, test } from 'bun:test'
import { cardDice, type DiceContext, notationOf } from '../cardDice'
import { derive, newCharacter } from '../character'
import { DOMAIN_CARDS } from '../data'
import { riskOutcome } from '../LastMarks'
import { helpDice } from '../LooseDice'
import { levelHand, previewLevelUp, undoLevel } from '../leveling'
import { hopeGain, LOST_HP, potionOf, withoutOne } from '../selfCare'

const x: DiceContext = { proficiency: 3, level: 6, spellcast: 2 }
const of = (slug: string, y = x) =>
  cardDice(DOMAIN_CARDS.find(k => k.slug === slug)?.text ?? '', y).map(
    k => `${notationOf(k)}${k.type ? ` ${k.type}` : ''}${k.per ? ` by ${k.per}` : ''}`
  )

describe('the dice a domain card asks for', () => {
  test('multiply by the number the card ties them to', () => {
    expect(of('book-of-ava')).toEqual(['3d10+2 magic', '3d6 physical'])
    expect(of('summon-horror')).toEqual(['2d8+1 magic'])
    expect(of('banish')).toEqual(['2d20'])
  })

  test('stand as printed when the card fixes them', () => {
    expect(of('book-of-korvax')).toEqual(['2d12+4 magic'])
    expect(of('vicious-entangle')).toEqual(['1d8+1 physical'])
  })

  test('are left to the player when they are paid for', () => {
    expect(of('book-of-illiat')).toEqual(['1d6 magic by Hope spent'])
    expect(of('damnation')).toEqual(['1d20 magic by Stress marked'])
    const [paid] = cardDice('roll a number of **d6s** equal to the Hope spent', x)
    expect(paid && notationOf(paid, 4)).toBe('4d6')
  })

  test('leave out dice that stand in for the Hope Die, and those rolled to weather a hit', () => {
    expect(of('signature-move')).toEqual([])
    const ward = DOMAIN_CARDS.find(k => k.slug === 'arcane-reflection')?.text ?? ''
    expect(cardDice(ward, x).map(k => k.damage)).toEqual([false])
  })

  test('are none when the Spellcast trait they count is +0 or lower', () => {
    expect(of('summon-horror', { ...x, spellcast: 0 })).toEqual([])
  })

  test('take a bonus to damage rolls once, and leave it out of dice added to another roll', () => {
    expect(of('book-of-tyfar', { ...x, damage: 2 })).toEqual(['2d6+2 magic'])
    expect(of('book-of-ava', { ...x, physical: 5 })).toEqual(['3d10+2 magic', '3d6+5 physical'])
    for (const slug of ['summon-horror', 'midnight-spirit', 'book-of-exota'])
      expect(of(slug, { ...x, damage: 9, physical: 9 })).toEqual(of(slug))
    expect(of('rain-of-blades', { ...x, damage: 2 })).toEqual(['3d8+4 magic', '1d8'])
  })
})

describe('what a character uses on themselves', () => {
  test('a potion rolls what the SRD says', () => {
    expect(potionOf('Minor Health Potion')).toEqual({ dice: '1d4', clears: 'hp' })
    expect(potionOf('major stamina potion ')).toEqual({ dice: '1d4+2', clears: 'stress' })
    expect(potionOf('A torch')).toBeNull()
  })

  test('using one of several leaves the rest', () => {
    const bag = [
      { name: 'Rope', note: '', qty: 1 },
      { name: 'Health Potion', note: '', qty: 2 }
    ]
    expect(withoutOne(bag, 1)[1]?.qty).toBe(1)
    expect(withoutOne(bag, 0)).toHaveLength(1)
  })

  test('a Hope feature clears the marks it names, on its own user only', () => {
    const play = { ...newCharacter('a').play, armor: 3, stress: 1 }
    expect(hopeGain('**Spend 3 Hope** to clear 2 Armor Slots.', play)).toEqual({ armor: 1 })
    expect(hopeGain('**Spend 3 Hope** to clear 2 Stress.', play)).toEqual({ stress: 0 })
    expect(hopeGain('**Spend 3 Hope** to clear a Hit Point on an ally.', play)).toEqual({})
  })
})

test('Risk It All: matching dice clear everything, and Hope must beat Fear', () => {
  expect(riskOutcome(6, 6)).toBe('critical')
  expect(riskOutcome(9, 8)).toBe('hope')
  expect(riskOutcome(7, 8)).toBe('fear')
  expect(riskOutcome(6, 6, 1)).toBe('critical')
  expect(riskOutcome(7, 8, 2)).toBe('hope')
})

test('helping an ally offers the better die a feature gives', () => {
  const bard = { ...newCharacter('b'), class: 'bard', subclass: 'wordsmith' }
  expect(helpDice(derive(bard)).map(h => h.die)).toEqual(['d6'])
})

test('a level preview keeps an exchanged vault card in the vault', () => {
  const c = newCharacter('v')
  const held = { ...c, cards: ['book-of-ava'], play: { ...c.play, vault: ['book-of-ava'] } }
  const draft = {
    advancements: [],
    card: null,
    exchange: { out: 'book-of-ava', in: 'bolt-beacon' }
  }
  expect(previewLevelUp(held, draft).play.vault).toEqual(['bolt-beacon'])
})

test('a Hit Point marked for good comes off the total', () => {
  const c = { ...newCharacter('u'), class: 'guardian', transformation: 'reanimated' }
  const lost = { ...c, play: { ...c.play, counters: { [LOST_HP]: 1 } } }
  expect(derive(lost).hp?.value).toBe((derive(c).hp?.value ?? 0) - 1)
  expect(derive({ ...lost, transformation: null }).hp?.value).toBe(derive(c).hp?.value)
})

test('undoing a level gives back the card set aside for it', () => {
  const at = { ...newCharacter('l'), play: { ...newCharacter('l').play, vault: ['bolt-beacon'] } }
  const up = { ...at, levels: [{ advancements: [], card: 'reassurance', aside: ['bolt-beacon'] }] }
  expect(undoLevel(up).play.vault).toEqual([])
})

test('dice a card reads one by one are marked so', () => {
  const highs = DOMAIN_CARDS.filter(k => cardDice(k.text, x).some(y => y.high)).map(k => k.slug)
  expect(highs.sort()).toEqual([
    'arcane-reflection',
    'banish',
    'confusing-aura',
    'invigoration',
    'redirect',
    'troublemaker',
    'unyielding-armor'
  ])
})

test('a level with a full loadout previews the hand it will leave', () => {
  const c = newCharacter('h')
  const cards = ['book-of-illiat', 'book-of-tyfar', 'book-of-ava', 'bolt-beacon', 'mending-touch']
  const draft = { advancements: [], card: 'reassurance' }
  const slugs = (aside: string[]) =>
    levelHand({ ...c, cards }, { ...draft, aside }).after.vault.map(k => k.slug)
  expect(slugs([])).toEqual(['reassurance'])
  expect(slugs(['bolt-beacon'])).toEqual(['bolt-beacon'])
})
