import { expect, test } from 'bun:test'
import { forPlayers } from '../whatsNew'

const pr = (n: number) => `([#${n}](https://github.com/kith-town/duality-town/pull/${n}))`

test('titles read as sentences to a player, and what no player can notice is left out', () => {
  const days = forPlayers([
    {
      date: '2026-12-22',
      items: [
        `say when a sign-in did not finish, and take kit 3.4.0 ${pr(219)}`,
        `watch ${pr(214)}`
      ]
    },
    { date: '2026-12-20', items: [`images pass through ${pr(187)}`] },
    { date: '2026-12-01', items: [`a new thing ${pr(9)}`] }
  ])
  expect(days).toEqual([
    { date: '2026-12-22', items: [`The site tells you when a sign-in did not finish ${pr(219)}`] },
    { date: '2026-12-01', items: [`A new thing ${pr(9)}`] }
  ])
})
