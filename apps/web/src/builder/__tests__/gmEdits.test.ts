import { expect, it } from 'bun:test'
import type { LogRow } from 'kithtown/saving'
import { createGmCopy } from 'kithtown/saving/browser'
import { newCharacter } from '../character'
import { changedIn, editsOf, withoutEdit } from '../GmEdits'
import { allCharacters, characterNow, holdGmCopy, updateCharacter } from '../store'

const row = (id: string, field: string, before: unknown, after: unknown): LogRow => ({
  ...{ _id: `${id}:${field}`, field, before, after, ts: 1 },
  ...{ kind: 'manual', source: 'gm-edit', state: 'applied' as const }
})

it('reads a GM’s edit in words, one entry for each edit', () => {
  const { play } = newCharacter('c1')
  const edits = editsOf([
    row('two', 'play', play, { ...play, hp: 2, conditions: ['Hidden'] }),
    row('two', 'description', null, 'Tall'),
    row('one', 'play', { ...play, notes: '' }, { ...play, notes: 'x' })
  ])
  expect(edits.map(({ id, at, lines }) => ({ id, at, lines }))).toEqual([
    { id: 'two', at: 1, lines: ['Marked 2 Hit Points', 'Now Hidden', 'Description changed'] }
  ])
})

it('reads an edit of a character saved before some marks existed', () => {
  const after = { ...newCharacter('c1').play, hp: 1 }
  const edits = editsOf([row('old', 'play', { hp: 0, hope: after.hope }, after)])
  expect(edits[0]?.lines).toEqual(['Marked a Hit Point'])
})

it('names what a GM changed, each thing once', () => {
  const { play } = newCharacter('c1')
  const rows = [
    row('two', 'play', play, { ...play, hp: 2, beastform: 'x', beastTrait: 'agility' }),
    row('two', 'primary', null, 'dagger'),
    row('one', 'play', play, { ...play, hp: 1, gold: { ...play.gold, bags: 2 } })
  ]
  expect(changedIn(rows)).toEqual(['Hit Points', 'Beastform', 'primary weapon', 'gold'])
})

it('takes one GM edit back, and leaves what changed since', () => {
  const was = newCharacter('c1')
  const { play } = was
  const edited = {
    ...play,
    ...{ hp: 2, stress: 1, conditions: ['Hidden'], gold: { ...play.gold, bags: 2 } }
  }
  const rows = [row('one', 'play', play, edited), row('one', 'description', null, 'Tall')]
  const now = { ...was, description: 'Tall', play: { ...edited, notes: 'Mine' } }
  expect(withoutEdit(now, rows)).toEqual({ ...was, play: { ...play, notes: 'Mine' } })

  // The player marked another Hit Point, took a condition and spent a handful since.
  const since = {
    ...now.play,
    ...{ hp: 3, conditions: ['Hidden', 'Restrained'], gold: { ...edited.gold, handfuls: 9 } }
  }
  expect(withoutEdit({ ...now, play: since }, rows).play).toEqual({
    ...play,
    ...{ hp: 3, conditions: ['Restrained'], gold: { ...play.gold, handfuls: 9 }, notes: 'Mine' }
  })
  // Taken back already, there is nothing left of it.
  const back = withoutEdit(now, rows)
  expect(withoutEdit(back, rows)).toBe(back)
})

it('takes back an answer under its own question', () => {
  const was = { ...newCharacter('c1'), background: ['a', 'b'] }
  const rows = [row('one', 'background', ['a', 'b'], ['x', 'b', 'c'])]
  const now = (background: string[]) => withoutEdit({ ...was, background }, rows).background
  expect(now(['x', 'b', 'c'])).toEqual(['a', 'b', ''])
  expect(now(['z', 'b', 'c'])).toEqual(['z', 'b', ''])
  expect(now(['a', 'b'])).toEqual(['a', 'b'])
})

it('takes back what a GM wrote for a feature, and leaves the player’s own beside it', () => {
  const c = newCharacter('c1')
  const rows = [
    row(
      'one',
      'picks',
      { Dedicated: ['', 'two'] },
      { Dedicated: ['GM', 'two'], Elementalist: ['Air'] }
    )
  ]
  const now = (picks: Record<string, string[]>) => withoutEdit({ ...c, picks }, rows).picks
  expect(now({ Dedicated: ['GM', 'two', 'three'], Elementalist: ['Air'] })).toEqual({
    Dedicated: ['', 'two', 'three']
  })
  expect(now({ Dedicated: ['mine', 'two'], Elementalist: ['Fire'] })).toEqual({
    Dedicated: ['mine', 'two'],
    Elementalist: ['Fire']
  })
  const first = [row('one', 'picks', undefined, { Elementalist: ['Air'] })]
  expect(withoutEdit({ ...c, picks: { Elementalist: ['Air'] } }, first)).toEqual(c)
})

it('a sheet a GM has open is never in their own list', () => {
  const copy = createGmCopy<ReturnType<typeof newCharacter>>({ api: '/x/', id: 'theirs' })
  const letGo = holdGmCopy('theirs', copy)
  updateCharacter('theirs', c => ({ ...c, name: 'Changed' }))
  expect(characterNow('theirs')).toBeUndefined()
  expect(allCharacters()).toEqual([])
  letGo()
})
