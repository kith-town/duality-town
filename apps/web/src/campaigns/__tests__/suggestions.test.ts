import { describe, expect, test } from 'bun:test'
import { newCharacter } from '../../builder/character'
import { project } from '../../builder/projects'
import { applySuggestion, changesSheet, draftOf, linesOf, partsOf, resize } from '../suggestions'

const ash = () => {
  const c = newCharacter('c1')
  return { ...c, name: 'Ash', play: { ...c.play, hp: 1, stress: 2, conditions: ['Hidden'] } }
}

describe('GM suggestions', () => {
  test('a draft sends only what differs from the sheet', () => {
    const c = ash()
    const d = draftOf(c)
    expect(partsOf(c, d)).toBeNull()
    expect(partsOf(c, { ...d, marks: { ...d.marks, hp: 3 }, note: '  ' })).toEqual({
      marks: { hp: 3 },
    })
    expect(partsOf(c, { ...d, conditions: ['Hidden'] })).toBeNull()
    expect(partsOf(c, { ...d, conditions: [], note: 'Out of sight no more' })).toEqual({
      conditions: [],
      note: 'Out of sight no more',
    })
  })

  test('applying sets the marks and conditions and keeps the rest', () => {
    const c = ash()
    const s = { id: 's', to: 'rae', at: 1, marks: { hp: 3 }, conditions: ['Vulnerable'] }
    const next = applySuggestion(c, s)
    expect(next.play.hp).toBe(3)
    expect(next.play.stress).toBe(2)
    expect(next.play.conditions).toEqual(['Vulnerable'])
    expect(next.name).toBe('Ash')
    expect(changesSheet(s)).toBe(true)
    expect(changesSheet({ id: 's', to: 'rae', at: 1, note: 'Hi' })).toBe(false)
  })

  test('reads in words against the sheet now', () => {
    const c = ash()
    expect(
      linesOf({ id: 's', to: 'r', at: 1, marks: { hp: 3, stress: 2 }, conditions: [] }, c),
    ).toEqual(['Hit Points marked: 1 → 3', 'Stress marked: 2', 'Clear every condition'])
  })

  test('the GM sets a project’s countdown; progress made is kept', () => {
    const c = ash()
    const tome = project({ id: 'p1', name: 'Read the tome', note: 'Old', start: 6, value: 4 })
    const withTome = { ...c, play: { ...c.play, projects: [tome] } }
    const d = draftOf(withTome)
    expect(partsOf(withTome, d)).toBeNull()
    const bigger = resize(d.projects[0] as NonNullable<(typeof d.projects)[0]>, 8)
    expect(bigger).toMatchObject({ start: 8, value: 6 })
    const parts = partsOf(withTome, { ...d, projects: [{ ...bigger, roll: true }] })
    expect(parts).toEqual({
      projects: [{ id: 'p1', name: 'Read the tome', start: 8, value: 6, roll: true }],
    })
    const s = { id: 's', to: 'rae', at: 1, ...parts }
    expect(changesSheet(s)).toBe(true)
    expect(linesOf(s, withTome)).toEqual([
      'Project Read the tome: 4 of 6 left → 6 of 8, action roll to advance',
    ])
    expect(applySuggestion(withTome, s).play.projects).toEqual([
      { ...tome, start: 8, value: 6, roll: true },
    ])
  })
})
