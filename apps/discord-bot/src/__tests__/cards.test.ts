import { describe, expect, test } from 'bun:test'
import { campaignCard, characterCard, summarize, summarizeCampaign } from '../account'
import { message, track } from '../components'
import { diceCard, rollDice } from '../dice'
import { entryCard } from '../reference'
import { textOf } from './helpers'

const body = {
  id: 'c1',
  name: 'Marlowe',
  pronouns: 'they/them',
  levels: [],
  class: 'guardian',
  subclass: 'stalwart',
  ancestry: 'dwarf',
  community: 'ridgeborne',
  traits: { agility: 1, strength: 2, finesse: 0, instinct: -1, presence: 1, knowledge: 0 },
  primary: 'battleaxe',
  armor: 'chainmail-armor',
  experiences: ['Bodyguard', ''],
  portrait: { kind: 'upload', key: 'abc' },
  play: { hp: 2, stress: 1, hope: 3, armor: 1, conditions: ['Vulnerable'] }
}

describe('cards', () => {
  test('a track draws marked and open boxes', () => {
    expect(track(2, 5)).toBe('■■□□□ 2/5')
    expect(track(9, 3)).toBe('■■■ 9/3')
  })

  test('the sheet shows what the Builder works out: Evasion, thresholds, weapon damage', () => {
    const c = summarize(body)
    if (!c) throw new Error('no summary')
    const res = message(characterCard(c), true)
    const text = textOf(res)
    expect(text).toContain('**Evasion** 8')
    expect(text).toMatch(/\*\*Damage\*\* Minor 1–\d+ · Major \d+–\d+ · Severe \d+\+/)
    expect(text).toContain('Battleaxe')
    expect(text).toContain('**Conditions** Vulnerable')
    expect(JSON.stringify(res)).toContain('https://duality.town/api/portraits/abc/')
  })

  test('a body the Builder cannot read still gets a card', () => {
    const c = summarize({ id: 'x', name: 'Odd', levels: 'nope', play: 7 })
    if (!c) throw new Error('no summary')
    expect(textOf(message(characterCard(c)))).toContain('Odd')
  })

  test('the campaign card shows countdowns and how many encounters', () => {
    const g = summarizeCampaign({
      id: 'g',
      name: 'Sablewood',
      fear: 2,
      party: [{ name: 'Ivo', level: 3 }],
      countdowns: [{ name: 'Ritual', value: 2, start: 6, kind: 'progress' }],
      encounters: [{ status: 'done' }, { status: 'running' }]
    })
    if (!g) throw new Error('no summary')
    const text = textOf(message(campaignCard(g)))
    expect(text).toContain('Ivo (3)')
    expect(text).toContain('Ritual · 2 of 6 · Progress')
    expect(text).toContain('**Encounters** 2')
  })

  test('dropped dice are struck through and the flat bonus shown', () => {
    const r = rollDice('4d6L+2')
    if ('problem' in r) throw new Error(r.problem)
    const text = textOf(message(diceCard(r, null)))
    expect(text).toMatch(/~~`\d`~~/)
    expect(text).toContain('+2 → **')
    expect(text).toContain('Drop the lowest die')
  })

  test('an entry leads with its name, then what it is, then its numbers', () => {
    const card = entryCard({ collection: 'weapons', slug: 'battleaxe', name: 'Battleaxe' })
    if (!card) throw new Error('no card')
    expect(textOf(message(card))).toContain(
      '## Battleaxe\n-# Tier 1 Primary Weapon\n**Trait** Strength'
    )
  })
})
