import { expect, it } from 'bun:test'
import type { LogRow } from 'kithtown/saving'
import { createGmCopy } from 'kithtown/saving/browser'
import { newCharacter } from '../character'
import { editsOf } from '../GmEdits'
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
  expect(edits).toEqual([
    { id: 'two', at: 1, lines: ['Marked 2 Hit Points', 'Now Hidden', 'Description changed'] }
  ])
})

it('reads an edit of a character saved before some marks existed', () => {
  const after = { ...newCharacter('c1').play, hp: 1 }
  const edits = editsOf([row('old', 'play', { hp: 0, hope: after.hope }, after)])
  expect(edits[0]?.lines).toEqual(['Marked a Hit Point'])
})

it('a sheet a GM has open is never in their own list', () => {
  const copy = createGmCopy<ReturnType<typeof newCharacter>>({ api: '/x/', id: 'theirs' })
  const letGo = holdGmCopy('theirs', copy)
  updateCharacter('theirs', c => ({ ...c, name: 'Changed' }))
  expect(characterNow('theirs')).toBeUndefined()
  expect(allCharacters()).toEqual([])
  letGo()
})
