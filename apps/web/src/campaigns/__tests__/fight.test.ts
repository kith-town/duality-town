import { describe, expect, test } from 'bun:test'
import type { Campaign, Encounter } from '../campaign'
import { newCountdown } from '../campaign'
import { ADVERSARIES, type Adversary, findAdversary } from '../data'
import { tick, untick } from '../encounter'
import {
  attackDamage,
  hitBands,
  isDown,
  minionLine,
  playable,
  rollAttackDamage,
  rollModifier,
  setTable,
  stressOf,
  typeLine,
  withCount,
  withOneMore
} from '../fight'
import { campaignFixture } from './fixture'

const find = (slug: string) => findAdversary(slug) as Adversary

/** The fixture's encounter (a party of two) with a roster, its fight begun. */
function begun(roster: Encounter['roster']): { c: Campaign; e: Encounter } {
  const c = campaignFixture()
  const e = { ...(c.encounters[0] as Encounter), roster }
  return { c, e: { ...e, status: 'running', table: setTable(c, e) } }
}

describe('a roster changed mid-fight', () => {
  const marked = () => {
    const { c, e } = begun([{ slug: 'jagged-knife-bandit', count: 3 }])
    return {
      c,
      e: { ...e, table: e.table.map((t, i) => (i === 2 ? { ...t, hp: 2, note: 'Hurt' } : t)) }
    }
  }

  test('one more joins and the marks stay', () => {
    const { c, e } = marked()
    const next = withOneMore(c, e, find('jagged-knife-bandit'))
    expect(next.table.map(t => t.key)).toEqual([1, 2, 3, 4].map(n => `jagged-knife-bandit-${n}`))
    expect(next.table[2]).toMatchObject({ hp: 2, note: 'Hurt' })
  })

  test('fewer takes the least marked off first', () => {
    const { c, e } = marked()
    const next = withCount(c, e, 'jagged-knife-bandit', 1)
    expect(next.table.map(t => t.key)).toEqual(['jagged-knife-bandit-3'])
    expect(withCount(c, e, 'jagged-knife-bandit', 0).table).toEqual([])
  })

  test('Minions join their group by the party size', () => {
    const slug = 'jagged-knife-lackey'
    const { c, e } = begun([{ slug, count: 2 }])
    const next = withOneMore(c, e, find(slug))
    expect(next.table).toMatchObject([{ key: `${slug}-g`, size: 4 }])
    expect(stressOf(find(slug), next.table[0] as never)).toBe(4 * (find(slug).stress ?? 0))
  })

  test('before the fight begins only the roster changes', () => {
    const c = campaignFixture()
    const e = withOneMore(c, c.encounters[0] as Encounter, find('jagged-knife-bandit'))
    expect(e.roster).toHaveLength(1)
    expect(e.table).toEqual([])
  })
})

describe('what an attack deals now', () => {
  const rats = find('swarm-of-rats')
  const at = (hp: number) => ({ key: 'x-1', slug: rats.slug, hp, stress: 0, size: 1 })

  test('a Horde deals its lower damage from half its Hit Points', () => {
    expect(attackDamage(rats, at(2), false)).toEqual({ dice: rats.attack.damage, halved: false })
    expect(attackDamage(rats, at(3), false)).toEqual({ dice: '1d4+1', halved: true })
  })
  test('the harder fight adds 1d4, to a flat number too', () => {
    expect(attackDamage(rats, at(3), true).dice).toBe('1d4+1+1d4')
    expect(rollAttackDamage('3+1d4', false)?.total).toBeGreaterThan(3)
  })
  test('a flat number is dealt as it is, and never doubles', () => {
    expect(rollAttackDamage('4', true)?.total).toBe(4)
    expect(rollAttackDamage('', false)).toBeNull()
    expect(rollAttackDamage('a lot', false)).toBeNull()
  })
})

test('the shut card names what the GM needs from the features', () => {
  expect(typeLine(find('jagged-knife-lackey'))).toMatch(/^Minion \(\d+\)$/)
  expect(typeLine(find('swarm-of-rats'))).toMatch(/^Horde \(\d+\/HP\)$/)
})

test('down is every Hit Point marked, and never someone without any', () => {
  const bandit = find('jagged-knife-bandit')
  const t = { key: 'x-1', slug: bandit.slug, hp: bandit.hp ?? 0, stress: 0, size: 1 }
  expect(isDown(bandit, t)).toBe(true)
  expect(isDown({ ...bandit, hp: null }, t)).toBe(false)
})

test('a modifier is a whole number however it is signed, or dice', () => {
  expect(['+2', '−1', '–2', '3', ''].map(rollModifier)).toEqual([2, -1, -2, 3, 0])
  expect(rollModifier('+2d4')).toBeGreaterThanOrEqual(2)
})

test('half-typed dice are not playable, and never throw', () => {
  for (const x of ['1d0', '0d6', '9999d6', '1d', '', 'two']) {
    expect(playable(x)).toBe(false)
    expect(rollAttackDamage(x, false)).toBeNull()
  }
})

test('every adversary in the SRD has an attack that can be rolled', () => {
  for (const a of ADVERSARIES)
    expect([a.slug, playable(a.attack.modifier), playable(a.attack.damage)]).toEqual([
      a.slug,
      true,
      true
    ])
})

test('marks do not carry over when homebrew becomes a Minion or stops being one', () => {
  const slug = 'jagged-knife-lackey'
  const { c, e } = begun([{ slug, count: 2 }])
  const was = [{ key: `${slug}-1`, slug, hp: 3, stress: 1, size: 1 }]
  expect(setTable(c, e, was)).toEqual([{ key: `${slug}-g`, slug, hp: 0, stress: 0, size: 2 }])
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

test('a hit marks more Hit Points at each threshold, and defeats Minions one by one', () => {
  const ogre = find('cave-ogre')
  const bands = [
    { from: null, hp: 1 },
    { from: 8, hp: 2 },
    { from: 15, hp: 3 }
  ]
  expect(hitBands(ogre)).toEqual(bands)
  const open = { ...ogre, thresholds: { major: 8, severe: null } }
  expect(hitBands(open)).toEqual(bands.slice(0, 2))
  expect(minionLine(find('giant-rat'))).toBe('Any damage defeats one, each 3 defeats another.')
})
