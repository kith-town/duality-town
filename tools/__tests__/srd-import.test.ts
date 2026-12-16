import { describe, expect, test } from 'bun:test'
import { Line, paragraphs, Run, render, slugify, splitLabel, titlecase } from '../srd-import/srdlib'

const run = (text: string, bold = false, ital = false): Run =>
  new Run(text, bold, ital, 'QuestaSans', 9)

describe('render', () => {
  test('marks bold and italic, merging neighbours of one style', () => {
    expect(render([run('Mark '), run('a Stress', true), run(' now.')])).toBe(
      'Mark **a Stress** now.',
    )
  })
  test('nests a bold-italic run inside the italic around it', () => {
    expect(render([run('a ', false, true), run('b', true, true), run(' c', false, true)])).toBe(
      '*a **b** c*',
    )
  })
  test('leaves punctuation alone unmarked and puts a space after a closing mark', () => {
    expect(render([run('Fear'), run('.', true)])).toBe('Fear.')
    expect(render([run('weapon.', true), run('Then')])).toBe('**weapon.** Then')
  })
})

describe('labels and paragraphs', () => {
  test('splits a bold-italic label from its text', () => {
    const [label, rest] = splitLabel([run('Toxic Concoctions:', true, true), run(' Mark a Stress')])
    expect(label).toBe('Toxic Concoctions:')
    expect(render(rest)).toBe('Mark a Stress')
  })
  test('starts a paragraph at a vertical gap', () => {
    const line = (y0: number, text: string): Line => new Line(1, 50, y0, 200, y0 + 10, [run(text)])
    const paras = paragraphs([line(0, 'One'), line(11, 'still one.'), line(30, 'Two')])
    expect(paras.map((p) => p.length)).toEqual([2, 1])
  })
})

describe('names', () => {
  test('title-cases with small words and acronyms', () => {
    expect(titlecase('LEVELING UP YOUR COMPANION')).toBe('Leveling up Your Companion')
    expect(titlecase('THE GM’S TOOLS')).toBe('The GM’s Tools')
    expect(titlecase('SHADOW-WALKER OF THE NPCS')).toBe('Shadow-Walker of the NPCs')
  })
  test('slugifies to ASCII', () => {
    expect(slugify('Elemental-Kin’s Gift')).toBe('elemental-kins-gift')
    expect(slugify('Fey Élan')).toBe('fey-elan')
  })
})
