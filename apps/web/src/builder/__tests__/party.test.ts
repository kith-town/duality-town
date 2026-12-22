import { describe, expect, test } from 'bun:test'
import type { Seat } from '../../table/protocol'
import { type Character, derive, type LevelUp, newCharacter } from '../character'
import { helpersFor } from '../helpers'
import {
  type Ally,
  borrowable,
  COMMUNION_RELIC_USE,
  FOUND_FAMILY_USE,
  giftsFrom,
  partyOf,
  RALLY_USE,
  ralliesFor,
  rallyDie,
  TAG_TEAM_USE,
  tagTeam
} from '../party'
import { refreshed } from '../rests'

const pc = (id: string, patch: Partial<Character> = {}, play: Partial<Character['play']> = {}) => {
  const c = newCharacter(id)
  return { ...c, name: id, ...patch, play: { ...c.play, ...play } }
}
const ally = (c: Character, account = `acct-${c.id}`): Ally => ({
  account,
  player: `Player ${c.id}`,
  online: true,
  c,
  sheet: `#/t/table/pc/${account}`
})

describe('the party at a table', () => {
  test('every seat with a character but the viewer is an ally, notes never read', () => {
    const seat = (accountId: string, character: unknown): Seat => ({
      accountId,
      name: accountId,
      character,
      online: false
    })
    const party = partyOf(
      {
        name: 'The Long Road',
        seats: [seat('me', pc('mine')), seat('a', pc('Wren')), seat('b', null)]
      },
      'me',
      { campaign: '#/t/x', sheet: a => `#/t/x/pc/${a}` }
    )
    expect(party.name).toBe('The Long Road')
    expect(party.allies.map(a => [a.account, a.sheet])).toEqual([['a', '#/t/x/pc/a']])
  })
})

describe('Found Family and the other ways to borrow an Experience', () => {
  const wren = pc('Wren', { experiences: ['Sailor', 'Thief'] })
  const reborne = pc('Ash', { community: 'reborne' })

  test('a Reborne character can borrow any ally Experience once per rest', () => {
    const list = borrowable(reborne, derive(reborne), [ally(wren)])
    expect(list.map(b => [b.name, b.value, b.via, b.use])).toEqual([
      ['Sailor', 2, 'Found Family', FOUND_FAMILY_USE],
      ['Thief', 2, 'Found Family', FOUND_FAMILY_USE]
    ])
    const spent = { ...reborne, play: { ...reborne.play, used: [FOUND_FAMILY_USE] } }
    expect(borrowable(spent, derive(spent), [ally(wren)])).toEqual([])
  })

  test('a Communion Relic does the same; Found Family is spent first', () => {
    const relic = pc('Bo', {}, { inventory: [{ name: 'Communion Relic', note: '', qty: 1 }] })
    expect(borrowable(relic, derive(relic), [ally(wren)])[0]?.use).toBe(COMMUNION_RELIC_USE)
    const both = { ...relic, community: 'reborne' }
    expect(borrowable(both, derive(both), [ally(wren)])[0]?.use).toBe(FOUND_FAMILY_USE)
  })

  test("without either, only a Tactician ally's own Experiences, and no use spent", () => {
    const plain = pc('Plain')
    expect(borrowable(plain, derive(plain), [ally(wren)])).toEqual([])
    const tactician = pc('Tac', {
      class: 'warrior',
      cards: ['tactician'],
      experiences: ['Drill Sergeant', '']
    })
    const list = borrowable(plain, derive(plain), [ally(wren), ally(tactician)])
    expect(list.map(b => [b.ally, b.name, b.via, b.use])).toEqual([
      ['Tac', 'Drill Sergeant', 'Tactician', undefined]
    ])
  })
})

describe('Rally Dice (SRD p.10)', () => {
  test('one from each Bard, its own included, and none once spent', () => {
    const lute = pc('Lute', { class: 'bard' })
    const other = pc('Reed', { class: 'bard' })
    const list = ralliesFor(lute, derive(lute), [ally(other)])
    expect(list.map(r => [r.name, r.sides])).toEqual([
      ['your own', 6],
      ['Reed', 6]
    ])
    const used = { ...lute, play: { ...lute.play, used: list.map(r => RALLY_USE(r.from)) } }
    expect(ralliesFor(used, derive(used), [ally(other)])).toEqual([])
    expect(refreshed(used.play.used, 'session')).toEqual([])
  })
})

describe('features that reach an ally', () => {
  test("a Bard's Rally Die, and whether the holder's use or Hope allows it", () => {
    const bard = pc('Lute', { class: 'bard' })
    const aura = pc('Halo', { ancestry: 'aetheris' }, { used: ['long:ancestry:Hallowed Aura#0'] })
    const faerie = pc('Pip', { ancestry: 'faerie' }, { hope: 2 })
    const gifts = giftsFrom([ally(bard), ally(aura), ally(faerie)])
    expect(gifts.map(g => [g.rule.name, g.blocked])).toEqual([
      ['Rally', null],
      ['Hallowed Aura', 'Halo has used it'],
      ['Luckbender', 'Pip needs 3 Hope, holds 2']
    ])
    expect(rallyDie(bard)).toBe(6)
    expect(rallyDie({ ...bard, subclass: 'wordsmith', levels: [] })).toBe(6)
  })

  test('after a roll: Fear brings Hallowed Aura, any action roll Luckbender', () => {
    const gifts = giftsFrom([
      ally(pc('Halo', { ancestry: 'aetheris' })),
      ally(pc('Pip', { ancestry: 'faerie' }))
    ])
    const names = (outcome: 'hope' | 'fear' | 'critical', reaction = false) =>
      helpersFor(gifts, { outcome }, reaction).map(h => h.gift.rule.name)
    expect(names('fear')).toEqual(['Hallowed Aura', 'Luckbender'])
    expect(names('hope')).toEqual(['Luckbender'])
    expect(names('critical')).toEqual([])
    expect(names('fear', true)).toEqual([])
  })

  test('Tag Team Rolls: once a session for 3 Hope; Camaraderie on either side changes it', () => {
    const me = pc('Me')
    // Camaraderie is the Mastery card: two subclass advancements.
    const up: LevelUp = { advancements: [{ kind: 'subclass', tier: 3 }], card: null }
    const brave = pc('Brave', {
      class: 'warrior',
      subclass: 'call-of-the-brave',
      levels: [up, up]
    })
    expect(tagTeam(me, derive(me), ally(pc('Other')))).toEqual({
      cost: 3,
      left: 1,
      use: TAG_TEAM_USE
    })
    expect(tagTeam(me, derive(me), ally(brave)).cost).toBe(2)
    const done = { ...brave, play: { ...brave.play, used: [TAG_TEAM_USE] } }
    // The extra roll spent, the allies still pay 2 Hope and see Camaraderie as open.
    const twice = pc('Brave', { ...brave }, { used: ['session:subclass:Mastery:Camaraderie#0'] })
    const open = giftsFrom([ally(twice)]).find(g => g.rule.name === 'Camaraderie')
    expect(open?.blocked).toBeNull()
    expect(tagTeam(done, derive(done), ally(me))).toEqual({
      cost: 3,
      left: 1,
      use: 'session:subclass:Mastery:Camaraderie#0'
    })
  })
})
