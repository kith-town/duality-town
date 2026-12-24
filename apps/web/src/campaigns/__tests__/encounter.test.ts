import { describe, expect, test } from 'bun:test'
import adversaries from 'daggerheart-reference/data/adversaries.json'
import { legacyPath, routeParts } from '../../lib/router'
import {
  BP_COST,
  budget,
  type Choices,
  dynamicTicks,
  lineCost,
  type Pick,
  tick,
  tierOf
} from '../encounter'
import { BASE, CAMPAIGN_TABS, ENCOUNTER_TABS, href, PLAYER_TABS, parse } from '../store'

const plain: Choices = { pace: 'standard', damageBoost: false }
const pick = (type: Pick['type'], count = 1, tier = 1): Pick => ({ slug: type, type, tier, count })

describe('Battle Points (SRD p.94)', () => {
  test('start at 3 × PCs + 2', () => {
    expect(budget(4, 1, [pick('Solo')], plain).base).toBe(14)
    expect(budget(3, 1, [pick('Solo')], plain).total).toBe(11)
  })

  test('cost by type', () => {
    expect(lineCost('Solo', 1, 4)).toBe(5)
    expect(lineCost('Bruiser', 2, 4)).toBe(8)
    expect(lineCost('Leader', 1, 4)).toBe(3)
    expect(lineCost('Standard', 3, 4)).toBe(6)
    expect(lineCost('Support', 1, 4)).toBe(1)
  })

  test('Minions cost 1 per group the size of the party', () => {
    expect(lineCost('Minion', 4, 4)).toBe(1)
    expect(lineCost('Minion', 5, 4)).toBe(2)
    expect(lineCost('Minion', 8, 4)).toBe(2)
    expect(lineCost('Minion', 0, 4)).toBe(0)
  })

  test('chosen adjustments', () => {
    const solo = [pick('Solo')]
    expect(budget(4, 1, solo, { pace: 'easier', damageBoost: false }).total).toBe(13)
    expect(budget(4, 1, solo, { pace: 'harder', damageBoost: false }).total).toBe(16)
    expect(budget(4, 1, solo, { pace: 'standard', damageBoost: true }).total).toBe(12)
  })

  test('roster adjustments apply themselves', () => {
    // Two Solos: −2.
    expect(budget(4, 1, [pick('Solo', 2)], plain).total).toBe(12)
    // No Bruisers, Hordes, Leaders or Solos: +1.
    expect(budget(4, 1, [pick('Standard', 2)], plain).total).toBe(15)
    // A lower-tier adversary: +1 (once), with a Bruiser so the light bonus is off.
    expect(budget(4, 2, [pick('Bruiser', 1, 2), pick('Standard', 2, 1)], plain).total).toBe(15)
  })

  test('spent and left, with working lines', () => {
    const b = budget(4, 1, [pick('Solo'), pick('Minion', 8), pick('Support')], plain)
    expect(b.spent).toBe(5 + 2 + 1)
    expect(b.left).toBe(14 - 8)
    expect(b.working[0]).toBe('14 for 4 PCs (3 × 4 + 2)')
  })

  test('every SRD adversary type has a cost', () => {
    for (const a of adversaries as { type: keyof typeof BP_COST }[])
      expect(BP_COST[a.type]).toBeGreaterThan(0)
  })
})

describe('tiers', () => {
  test('levels to tiers', () => {
    expect([1, 2, 4, 5, 7, 8, 10].map(tierOf)).toEqual([1, 2, 2, 3, 3, 4, 4])
  })
})

describe('countdowns (SRD p.91)', () => {
  const cd = {
    id: 'a',
    name: 'Reinforcements',
    kind: 'standard' as const,
    start: 3,
    value: 3,
    loop: false,
    triggered: 0
  }
  test('tick down and trigger at 0', () => {
    expect(tick(cd).value).toBe(2)
    const done = tick(tick(tick(cd)))
    expect(done.value).toBe(0)
    expect(done.triggered).toBe(1)
  })
  test('loops start again', () => {
    const l = tick({ ...cd, loop: true, value: 1 })
    expect(l.value).toBe(3)
    expect(l.triggered).toBe(1)
  })
  test('dynamic advancement chart', () => {
    expect(dynamicTicks('progress', 'crit')).toBe(3)
    expect(dynamicTicks('progress', 'fail-fear')).toBe(0)
    expect(dynamicTicks('consequence', 'fail-fear')).toBe(3)
    expect(dynamicTicks('consequence', 'fear')).toBe(1)
    expect(dynamicTicks('consequence', 'hope')).toBe(0)
  })
})

describe('routes', () => {
  test('parse', () => {
    const at = (pathname: string) => parse(routeParts(BASE, { pathname }))
    expect(at('/campaigns/')).toEqual({ view: 'list' })
    expect(at('/campaigns/g/abc/')).toEqual({ view: 'campaign', id: 'abc', tab: 'overview' })
    expect(at('/campaigns/g/abc')).toEqual({ view: 'campaign', id: 'abc', tab: 'overview' })
    for (const tab of CAMPAIGN_TABS)
      expect(at(href.campaignTab('abc', tab))).toEqual({ view: 'campaign', id: 'abc', tab })
    expect(at('/campaigns/g/abc/nonsense/')).toEqual({
      view: 'campaign',
      id: 'abc',
      tab: 'overview'
    })
    for (const tab of ENCOUNTER_TABS)
      expect(at(href.encounter('abc', 'x1', tab))).toEqual({
        view: 'encounter',
        id: 'abc',
        eid: 'x1',
        tab
      })
    // Its own address says neither: the page opens the one that fits.
    expect(at('/campaigns/g/abc/e/x1/')).toMatchObject({ view: 'encounter', tab: null })
    // The addresses these had before.
    for (const was of ['run', 'scene'])
      expect(at(`/campaigns/g/abc/e/x1/${was}/`)).toMatchObject({ view: 'encounter', tab: 'fight' })
    expect(at('/campaigns/g/abc/table/')).toMatchObject({ view: 'campaign', tab: 'prep' })
    expect(at('/campaigns/t/t1/table/')).toMatchObject({ view: 'table', tab: 'rules' })
    expect(at('/campaigns/g/abc/pc/acct/')).toEqual({
      view: 'pc',
      id: 'abc',
      account: 'acct',
      page: 'sheet'
    })
    expect(at('/campaigns/g/abc/pc/acct/story/')).toMatchObject({ view: 'pc', page: 'story' })
    expect(at('/campaigns/t/t1/pc/acct/log/')).toMatchObject({ view: 'tablePc', page: 'log' })
    expect(at('/campaigns/t/t1/')).toEqual({ view: 'table', table: 't1', tab: 'overview' })
    for (const tab of PLAYER_TABS)
      expect(at(href.tableTab('t1', tab))).toEqual({ view: 'table', table: 't1', tab })
    // Notes is the GM's: a player who tries its address lands on Overview.
    expect(at('/campaigns/t/t1/notes/')).toEqual({ view: 'table', table: 't1', tab: 'overview' })
    expect(at('/campaigns/t/t1/pc/acct/')).toEqual({
      view: 'tablePc',
      table: 't1',
      account: 'acct',
      page: 'sheet'
    })
    expect(at('/campaigns/join/inv/')).toEqual({ view: 'join', invite: 'inv' })
    for (const path of [
      href.campaign('a'),
      href.encounter('a', 'e'),
      href.rules('a'),
      href.table('t')
    ])
      expect(at(path).view).not.toBe('list')
  })

  test('an old # address becomes its path', () => {
    expect(legacyPath(BASE, '#/g/abc/e/x1')).toBe('/campaigns/g/abc/e/x1/')
    expect(legacyPath(BASE, '#/')).toBe('/campaigns/')
    expect(legacyPath(BASE, '#section')).toBeNull()
    expect(legacyPath('/build/', '#/c/abcd/level')).toBe('/build/c/abcd/level/')
  })
})
