import { expect, test } from 'bun:test'
import { addsOnly, allCounted, countedIn } from '../abilities'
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

test('a weapon or armor feature that is only counted numbers is told from one to read', () => {
  expect(allCounted('−1 to Evasion')).toBe(true)
  expect(allCounted('−2 to Evasion; −1 to Agility')).toBe(true)
  expect(allCounted('+3 to Armor Score; −1 to Evasion')).toBe(true)
  expect(allCounted('−1 to all character traits and Evasion.')).toBe(true)
  expect(allCounted('+1 to attack rolls')).toBe(false)
  expect(allCounted('−1 to Evasion; on a successful attack, roll an additional damage die')).toBe(
    false
  )
  // Homebrew the sheet can't count stays in sight.
  expect(allCounted('+1 to all character traits')).toBe(false)
  expect(allCounted('+2 to Major damage threshold')).toBe(false)
  expect(allCounted('+1 to Agility and Evasion')).toBe(false)
})
