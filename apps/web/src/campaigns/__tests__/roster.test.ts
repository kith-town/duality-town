import { describe, expect, test } from 'bun:test'
import { type Encounter, newCountdown } from '../campaign'
import { ADVERSARIES, type Adversary, findAdversary } from '../data'
import { tick, untick } from '../encounter'
import { playable, withCount, withOneMore } from '../roster'
import { campaignFixture } from './fixture'

const find = (slug: string) => findAdversary(slug) as Adversary
/** The fixture's encounter, for a party of two. */
const encounter = () => campaignFixture().encounters[0] as Encounter

describe('an encounter’s roster', () => {
  const slug = 'jagged-knife-bandit'

  test('one more joins its line, and none left takes the line off', () => {
    const two = withOneMore(withOneMore(encounter(), find(slug)), find(slug))
    expect(two.roster).toEqual([{ slug, count: 2 }])
    expect(withCount(two, slug, 1).roster).toEqual([{ slug, count: 1 }])
    expect(withCount(two, slug, 0).roster).toEqual([])
  })

  test('Minions join by the party size', () => {
    const lackey = 'jagged-knife-lackey'
    const e = withOneMore(encounter(), find(lackey))
    expect(e.roster).toEqual([{ slug: lackey, count: e.partySize }])
  })
})

test('half-typed dice are not playable, and never throw', () => {
  for (const x of ['1d0', '0d6', '9999d6', '1d', '', 'two']) expect(playable(x)).toBe(false)
  for (const x of ['+2', '−1', '–2', '3', '+2d4']) expect(playable(x)).toBe(true)
})

test('every adversary in the SRD has an attack that can be rolled', () => {
  for (const a of ADVERSARIES)
    expect([a.slug, playable(a.attack.modifier), playable(a.attack.damage)]).toEqual([
      a.slug,
      true,
      true
    ])
})

test('a tick can be put back, with the trigger it set off', () => {
  const c = newCountdown('Doors', 2, 'progress')
  const gone = tick(c, 3)
  expect(gone).toMatchObject({ value: 0, triggered: 1 })
  expect(untick(gone)).toMatchObject({ value: 1, triggered: 0 })
  expect(untick(c)).toBe(c)
  const loop = { ...c, loop: true, value: 1 }
  expect(tick(loop)).toMatchObject({ value: 2, triggered: 1 })
  expect(untick(tick(loop))).toEqual(loop)
})
