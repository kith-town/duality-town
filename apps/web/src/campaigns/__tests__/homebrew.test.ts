import { describe, expect, test } from 'bun:test'
import { routeParts } from '../../lib/router'
import { newCampaign, upgrade } from '../campaign'
import {
  ADVERSARIES,
  ENVIRONMENTS,
  findAdversary,
  findEnvironment,
  pageOf,
  type SrdAdversary,
  type SrdEnvironment
} from '../data'
import { setTable } from '../fight'
import {
  adaptAdversary,
  adaptEnvironment,
  cleanHomebrew,
  isHomebrew,
  newAdversary,
  newEnvironment,
  toTier,
  usedIn,
  withoutEntry
} from '../homebrew'
import { BASE, href, parse } from '../store'

const A0 = ADVERSARIES[0] as SrdAdversary
const E0 = ENVIRONMENTS[0] as SrdEnvironment

describe('homebrew', () => {
  test('a new campaign has none, and an older save gains an empty set', () => {
    expect(newCampaign('abcd').homebrew).toEqual({ adversaries: [], environments: [] })
    const old = { ...newCampaign('abcd') } as Partial<ReturnType<typeof newCampaign>>
    delete old.homebrew
    expect(upgrade(old as ReturnType<typeof newCampaign>).homebrew).toEqual({
      adversaries: [],
      environments: []
    })
  })

  test('slugs start hb-, which no SRD slug does', () => {
    expect(isHomebrew(newAdversary().slug)).toBe(true)
    expect(isHomebrew(newEnvironment().slug)).toBe(true)
    expect(ADVERSARIES.some(a => isHomebrew(a.slug))).toBe(false)
    expect(ENVIRONMENTS.some(e => isHomebrew(e.slug))).toBe(false)
  })

  test('an adapted SRD stat block drops its source and gets a new slug', () => {
    const srd = A0
    const a = adaptAdversary(srd)
    expect('source' in a).toBe(false)
    expect(a.homebrew).toBe(true)
    expect(a.slug).not.toBe(srd.slug)
    expect(a.features).toEqual(srd.features)
    a.features.push({ name: 'Mine', text: '' })
    expect(srd.features.some(f => f.name === 'Mine')).toBe(false)
    expect('source' in adaptEnvironment(E0)).toBe(false)
  })

  test('lookups find the campaign’s own after the SRD’s, and only with the campaign', () => {
    const c = newCampaign('abcd')
    const a = newAdversary(2)
    const e = newEnvironment(2)
    c.homebrew = { adversaries: [a], environments: [e] }
    expect(findAdversary(a.slug)).toBeUndefined()
    expect(findAdversary(a.slug, c.homebrew)).toBe(a)
    expect(findEnvironment(e.slug, c.homebrew)).toBe(e)
    expect(findAdversary(A0.slug, c.homebrew)).toBe(A0)
    expect(pageOf('adversaries', a)).toBeUndefined()
    expect(pageOf('adversaries', A0)).toBe(`/adversaries/${A0.slug}/`)
  })

  test('a homebrew Minion is set on the table as a group, like an SRD one', () => {
    const c = newCampaign('abcd')
    const m = { ...newAdversary(), type: 'Minion' as const }
    c.homebrew.adversaries = [m]
    const enc = {
      ...c.encounters[0],
      id: 'e1',
      name: 'Ambush',
      partySize: 4,
      tier: 1,
      choices: { pace: 'standard' as const, damageBoost: false },
      roster: [{ slug: m.slug, count: 4 }],
      environment: null,
      intensity: 'standard' as const,
      notes: '',
      status: 'planned' as const,
      table: []
    }
    expect(setTable(c, enc)).toEqual([
      { key: `${m.slug}-g`, slug: m.slug, hp: 0, stress: 0, size: 4 }
    ])
  })

  test('deleting an entry takes it out of every encounter that used it', () => {
    const encounters = [
      {
        name: 'One',
        roster: [
          { slug: 'hb-x', count: 1 },
          { slug: 'bear', count: 1 }
        ],
        environment: 'hb-y',
        table: [{ slug: 'hb-x' }, { slug: 'bear' }]
      },
      { name: '', roster: [], environment: null, table: [] }
    ]
    expect(usedIn('hb-x', encounters)).toEqual(['One'])
    expect(usedIn('hb-y', encounters)).toEqual(['One'])
    const one = withoutEntry(withoutEntry(encounters, 'hb-x'), 'hb-y')[0]
    if (!one) throw new Error('no encounter')
    expect(one.roster).toEqual([{ slug: 'bear', count: 1 }])
    expect(one.table).toEqual([{ slug: 'bear' }])
    expect(one.environment).toBeNull()
  })

  test('a saved body keeps only well-formed entries', () => {
    expect(
      cleanHomebrew({
        adversaries: [newAdversary(), { slug: 'bear' }, null, 'x'],
        environments: 'nope'
      }).adversaries
    ).toHaveLength(1)
    expect(cleanHomebrew(undefined)).toEqual({ adversaries: [], environments: [] })
  })

  test('an entry has a route, opened from the campaign or an encounter', () => {
    expect(parse(routeParts(BASE, { pathname: href.homebrew('abcd', 'hb-1234') }))).toEqual({
      view: 'homebrew',
      id: 'abcd',
      slug: 'hb-1234',
      back: null
    })
    expect(parse(routeParts(BASE, { pathname: href.homebrew('abcd', 'hb-1234', 'e1') }))).toEqual({
      view: 'homebrew',
      id: 'abcd',
      slug: 'hb-1234',
      back: 'e1'
    })
  })
})

test('another tier brings its usual numbers, but never over the GM’s own', () => {
  const a = newAdversary(1)
  expect(toTier(a, 3)).toEqual({ ...newAdversary(3), slug: a.slug })
  const mine = { ...a, hp: 9 }
  expect(toTier(mine, 3)).toEqual({ ...mine, tier: 3 })
})
