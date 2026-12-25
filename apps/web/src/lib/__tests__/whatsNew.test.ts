import { expect, test } from 'bun:test'
import { newAndFixed } from '../whatsNew'

const pr = (n: number) => `([#${n}](https://github.com/kith-town/duality-town/pull/${n}))`

test('titles read as sentences to a player, and what no player can notice is left out', () => {
  const days = newAndFixed(
    [
      { date: '2026-12-22', items: [`a new thing ${pr(9)}`, `watch ${pr(214)}`] },
      { date: '2026-12-20', items: [`images pass through ${pr(187)}`] }
    ],
    [
      { date: '2026-12-24', items: [`one fix ${pr(8)}`] },
      { date: '2026-12-22', items: [`say when a sign-in did not finish ${pr(219)}`] }
    ]
  )
  expect(days).toEqual([
    { date: '2026-12-24', added: [], fixed: ['One fix'] },
    {
      date: '2026-12-22',
      added: ['A new thing'],
      fixed: ['The site shows a message when a sign-in does not finish']
    }
  ])
})
