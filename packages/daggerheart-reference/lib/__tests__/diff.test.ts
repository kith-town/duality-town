import { describe, expect, test } from 'bun:test'
import { diffCollection, diffEditions, diffEntity, flatten, wordDiff } from '../diff'
import { editionPairs, editions, fromSnapshot, snapshotOfCurrent } from '../editions'

const spear = {
  slug: 'spear',
  name: 'Spear',
  source: { book: 'SRD 1.0', page: 115 },
  damage: { dice: 'd8', type: 'physical' },
  feature: { name: 'Cumbersome', text: '−1 to Finesse' },
}
const spear2 = {
  ...spear,
  source: { book: 'SRD 2.0', page: 56 },
  damage: { dice: 'd8+3', type: 'physical' },
}
delete (spear2 as Partial<typeof spear>).feature

describe('edition diff', () => {
  test('flatten keys named lists by name and skips source', () => {
    const f = flatten({
      slug: 'x',
      source: { page: 1 },
      features: [{ name: 'A', text: 't' }],
      tags: ['a', 'b'],
    })
    expect([...f.entries()]).toEqual([
      ['slug', 'x'],
      ['features[A].name', 'A'],
      ['features[A].text', 't'],
      ['tags', 'a, b'],
    ])
  })

  test('diffEntity finds changed, added and removed fields, never source', () => {
    expect(diffEntity(spear, spear2)).toEqual([
      { path: 'damage.dice', before: 'd8', after: 'd8+3' },
      { path: 'feature.name', before: 'Cumbersome' },
      { path: 'feature.text', before: '−1 to Finesse' },
    ])
  })

  test('diffCollection sorts entities into added, removed and changed', () => {
    const d = diffCollection(
      'weapons',
      [spear, { slug: 'old', name: 'Old' }],
      [spear2, { slug: 'new', name: 'New' }],
    )
    expect(d.added).toEqual([{ slug: 'new', name: 'New' }])
    expect(d.removed).toEqual([{ slug: 'old', name: 'Old' }])
    expect(d.changed.map((c) => c.slug)).toEqual(['spear'])
  })

  test('an edition compared with a snapshot of itself has no differences', () => {
    const [current] = editions().slice(-1)
    if (!current) throw new Error('no current edition')
    expect(diffEditions(fromSnapshot(snapshotOfCurrent()), current)).toEqual([])
  })

  test('editionPairs pairs each edition with the one before it', () => {
    const snap = snapshotOfCurrent()
    const old = fromSnapshot({
      ...snap,
      edition: { ...snap.edition, version: '1.0', date: '2025-05-20' },
    })
    const [current] = editions().slice(-1)
    if (!current) throw new Error('no current edition')
    const pairs = editionPairs([old, current])
    expect(pairs.map((p) => `${p.before.edition.version}->${p.after.edition.version}`)).toEqual([
      '1.0->2.0',
    ])
  })

  test('wordDiff marks the words that changed', () => {
    expect(
      wordDiff('mark a Stress when you gain Hope', 'mark a Stress when you roll with Hope'),
    ).toEqual([
      { op: '=', text: 'mark a Stress when you ' },
      { op: '-', text: 'gain ' },
      { op: '+', text: 'roll with ' },
      { op: '=', text: 'Hope' },
    ])
  })
})
