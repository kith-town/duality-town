import { expect, test } from 'bun:test'
import { addsOnly, countedIn } from '../abilities'
import { derive, upgrade } from '../character'
import { ANCESTRIES, SUBCLASSES } from '../data'

test('a feature that is a bonus and nothing else is told from one with more to it', () => {
  const only = (list: { name: string; text: string }[]) =>
    list.filter(f => addsOnly(f.text)).map(f => f.name)
  expect(only(ANCESTRIES.flatMap(a => a.features)).sort()).toEqual([
    'Endurance',
    'High Stamina',
    'Nimble',
    'Shell',
    'Stoneskin'
  ])
  const kept = only(SUBCLASSES.flatMap(s => [...s.foundation, ...s.specialization, ...s.mastery]))
  expect(kept).toContain('Unwavering')
  expect(kept).toContain('Battlemage')
  // It also changes how Shadow Stepper works.
  expect(kept).not.toContain('Fleeting Shadow')
})

test('the sheet says which of its numbers hold a feature', () => {
  const d = derive(
    upgrade({
      id: 'x',
      version: 1,
      updatedAt: 1,
      name: '',
      class: 'guardian',
      subclass: 'stalwart',
      ancestry: 'simiah'
    } as never)
  )
  expect(countedIn(d).get('Nimble')).toBe('Evasion')
  expect(countedIn(d).get('Unwavering')).toBe('Major and Severe')
})
