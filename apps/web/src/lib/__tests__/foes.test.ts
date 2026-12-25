import { expect, test } from 'bun:test'
import { all } from 'daggerheart-reference'
import { foesIn } from '../foes'

const linked = (text: string) =>
  foesIn(text, all('adversaries')).flatMap(run => (run.slug ? [run.slug] : []))

test('a group’s name stays words, and those in it are found', () => {
  expect(linked('Beasts (Bear, Dire Wolf, Glass Snake), Merchant')).toEqual([
    'bear',
    'dire-wolf',
    'glass-snake',
    'merchant'
  ])
})

test('a name its group shortens is the whole one', () => {
  expect(linked('Jagged Knife Bandits (Hexer, Sniper), Sniper')).toEqual([
    'jagged-knife-hexer',
    'jagged-knife-sniper'
  ])
})

test('many of one lead to it, and a kind that is no one adversary leads nowhere', () => {
  expect(linked('Local Fauna (Cryptimoths, Yufos)')).toEqual(['cryptimoth', 'yufo'])
  expect(linked('Any')).toEqual([])
  expect(linked('Guards, Pirates, Skeletons')).toEqual([])
})

test('the words come back as they were', () => {
  for (const { potentialAdversaries } of all('environments')) {
    if (!potentialAdversaries) continue
    const runs = foesIn(potentialAdversaries, all('adversaries'))
    expect(runs.map(run => run.text).join('')).toBe(potentialAdversaries)
  }
})
