import { describe, expect, test } from 'bun:test'
import { decode, encode, type Press } from '../customId'

const OWNER = '123456789012345678'

const presses: Press[] = [
  {
    action: 'roll',
    owner: OWNER,
    private: true,
    req: { modifier: -3, advantage: 'disadvantage', difficulty: 15 },
  },
  {
    action: 'roll',
    owner: OWNER,
    private: false,
    req: { modifier: 0, advantage: null, difficulty: null },
  },
  {
    action: 'post',
    result: {
      hope: 12,
      fear: 1,
      die: -6,
      modifier: 4,
      advantage: 'disadvantage',
      difficulty: null,
    },
  },
  { action: 'dice', owner: OWNER, private: false, notation: '2d8+3' },
  { action: 'dpost', notation: '2d8+3', total: 12, rolls: [[4, 5]] },
  { action: 'loot', owner: OWNER, private: true, table: 'consumables-expansion', dice: 5 },
  { action: 'lpost', table: 'items', rolls: [12, 1, 7] },
  { action: 'show', key: 'adversaries/acid-burrower' },
]

describe('button ids', () => {
  for (const p of presses)
    test(`${p.action} round-trips and fits in 100 characters`, () => {
      const id = encode(p)
      if (id === null) throw new Error('no id')
      expect(id.length).toBeLessThanOrEqual(100)
      expect(decode(id)).toEqual(p)
    })

  // Posted buttons live forever: the kit's scheme must write and read the ids
  // exactly as the bot wrote them before it.
  const POSTED: [Press, string][] = [
    [presses[0] as Press, `roll:${OWNER}:1:-3:d:15`],
    [presses[1] as Press, `roll:${OWNER}:0:0:-:-`],
    [presses[2] as Press, 'post:12:1:-6:4:d:-'],
    [presses[3] as Press, `dice:${OWNER}:0:2d8+3`],
    [presses[4] as Press, 'dpost:12:4.5:2d8+3'],
    [presses[5] as Press, `loot:${OWNER}:1:consumables-expansion:5`],
    [presses[6] as Press, 'lpost:items:12.1.7'],
    [presses[7] as Press, 'show:adversaries/acid-burrower'],
  ]
  for (const [p, id] of POSTED)
    test(`a posted ${p.action} button reads as it always did`, () => {
      expect(encode(p)).toBe(id)
      expect(decode(id)).toEqual(p)
    })

  test('an id past Discord’s 100 characters is null, so its button is left off', () => {
    expect(encode({ action: 'show', key: 'x'.repeat(100) })).toBeNull()
  })

  test('an unknown or garbled id says so instead of acting', () => {
    expect(decode('su:roll')).toBe('This button is no longer supported.')
    expect(typeof decode('post:x:y')).toBe('string')
    expect(typeof decode('lpost:items:99')).toBe('string')
    expect(typeof decode('show')).toBe('string')
    expect(decode('r:anything')).toBe('This button is no longer supported.')
  })
})
