import { expect, it } from 'bun:test'
import { newCharacter, setClass, setTransformation } from '../character'
import { mergeCharacter } from '../mergeCharacter'

const base = setClass(newCharacter('c'), 'wizard')

it('takes what a new class starts over from the device that chose it', () => {
  const chose = setClass(base, 'bard')
  const other = { ...base, subclass: 'school-of-war', name: 'Mira' }
  expect(mergeCharacter(base, chose, other)).toMatchObject({
    class: 'bard',
    subclass: null,
    name: 'Mira'
  })
  expect(mergeCharacter(base, other, chose)).toMatchObject({ class: 'bard', subclass: null })
})

it('takes a transformation with its answers', () => {
  const chose = setTransformation(base, 'vampire')
  const other = { ...base, transformationAnswers: ['of the old one'] }
  expect(mergeCharacter(base, other, chose)).toMatchObject({
    transformation: 'vampire',
    transformationAnswers: []
  })
})
