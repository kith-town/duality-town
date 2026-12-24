import { expect, test } from 'bun:test'
import { classLine, heritageLine, levelLine } from '../callName'
import { derive, newCharacter } from '../character'

test('a character is described one way', () => {
  const c = {
    ...newCharacter('a'),
    class: 'rogue',
    subclass: 'nightwalker',
    ancestry: 'faerie',
    community: 'slyborne'
  }
  const d = derive(c)
  expect(classLine(d)).toBe('Rogue, Nightwalker')
  expect(levelLine(d)).toBe('Level 1 Rogue, Nightwalker')
  expect(heritageLine(d)).toBe('Slyborne Faerie')
  expect(heritageLine(d, 'they/them')).toBe('Slyborne Faerie, they/them')
  const blank = derive(newCharacter('b'))
  expect(levelLine(blank)).toBe('Level 1')
  expect(heritageLine(blank, ' ')).toBe('')
})
