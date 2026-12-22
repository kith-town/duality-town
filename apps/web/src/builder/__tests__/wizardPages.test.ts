import { describe, expect, test } from 'bun:test'
import { newCharacter, setClass, UNARMORED } from '../character'
import { CLASS_LINE } from '../classLines'
import { CLASSES } from '../data'
import { gaps } from '../wizardPages'

const plain = (s: string) => s.toLowerCase().replace(/\s+/g, ' ')

describe('the class list', () => {
  test('says one line about every class, in its SRD description’s own words', () => {
    for (const cls of CLASSES) {
      const line = CLASS_LINE[cls.slug]
      expect(line, cls.name).toBeTruthy()
      expect(plain(cls.description), cls.name).toContain(plain(line ?? ''))
    }
  })
})

describe('what is still to choose', () => {
  const fresh = newCharacter('a')

  test('names each part of a page, not the page', () => {
    expect(gaps(fresh, 'armor').map(g => g.what)).toEqual(['armor', 'potion', 'class item'])
    const worn = { ...fresh, armor: UNARMORED, potion: 'health' as const }
    expect(gaps(worn, 'armor').map(g => g.what)).toEqual(['class item'])
  })

  test('asks for the subclass once a class is taken', () => {
    expect(gaps(fresh, 'class').map(g => g.what)).toEqual(['class'])
    expect(gaps(setClass(fresh, 'seraph'), 'class').map(g => g.what)).toEqual(['subclass'])
  })

  test('counts what is left of a set', () => {
    expect(gaps(fresh, 'cards').map(g => g.what)).toEqual(['2 domain cards'])
    expect(gaps({ ...fresh, cards: ['bare-bones'] }, 'cards').map(g => g.what)).toEqual([
      '1 more domain card'
    ])
    expect(gaps({ ...fresh, experiences: ['Smith', ''] }, 'experiences').map(g => g.what)).toEqual([
      '1 more Experience'
    ])
    const traits = { ...fresh.traits, agility: 2 }
    expect(gaps({ ...fresh, traits }, 'traits').map(g => g.what)).toEqual(['5 more traits'])
  })

  test('a class change never leaves more cards than the new class takes', () => {
    const three = {
      ...fresh,
      class: 'wizard',
      cards: ['book-of-ava', 'book-of-illiat', 'book-of-tyfar']
    }
    expect(setClass(three, 'bard').cards).toEqual(['book-of-illiat', 'book-of-tyfar'])
  })

  test('leaves the optional pages out', () => {
    const pages = gaps(fresh).map(g => g.page)
    for (const p of ['transformation', 'secondary', 'story'] as const)
      expect(pages).not.toContain(p)
  })
})
