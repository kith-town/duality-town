import { expect, it } from 'bun:test'
import { type Character, newCharacter, setClass, UNARMED } from '../character'
import { barehanded, setPrimary, swapIn } from '../hands'
import { mergeCharacter } from '../mergeCharacter'
import { setTransformation } from '../transform'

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

it('takes the weapons held and carried from one device, so a swap loses and copies none', () => {
  const armed = { ...base, primary: 'longsword', carried: ['longbow'] }
  const swapped = { ...armed, primary: 'longbow', carried: ['longsword'] }
  const added = { ...armed, carried: ['longbow', 'dagger'], name: 'Mira' }
  expect(mergeCharacter(armed, swapped, added)).toMatchObject({
    primary: 'longbow',
    carried: ['longsword', 'dagger'],
    name: 'Mira'
  })
  // What the other device put down stays down, and a slot the swap left alone is its pick.
  const two = { ...armed, carried: ['rapier', 'dagger'] }
  const drew = { ...two, primary: 'rapier', carried: ['longsword', 'dagger'] }
  expect(
    mergeCharacter(two, drew, { ...two, carried: ['rapier'], secondary: 'round-shield' })
  ).toMatchObject({ primary: 'rapier', secondary: 'round-shield', carried: ['longsword'] })
  // A shield drawn on one, a two-handed bow or a new class's blade picked on the other.
  const free = { ...armed, carried: ['round-shield'] }
  const shield = { ...free, secondary: 'round-shield', carried: [] }
  expect(mergeCharacter(free, shield, { ...free, primary: 'longbow' })).toMatchObject({
    primary: 'longbow',
    secondary: null,
    carried: ['round-shield']
  })
  const brawler = { ...free, class: 'brawler' }
  const fists = { ...brawler, primary: UNARMED }
  expect(mergeCharacter(brawler, { ...shield, class: 'brawler' }, fists)).toMatchObject({
    primary: UNARMED,
    secondary: null,
    carried: ['round-shield']
  })
  // A carried weapon picked in the Builder is no swap: it never left the bag.
  expect(mergeCharacter(armed, { ...armed, primary: 'longbow' }, swapped)).toMatchObject({
    primary: 'longbow',
    carried: ['longsword']
  })
  const both = { ...armed, secondary: 'round-shield', carried: ['rapier'] }
  const drawn = { ...both, primary: 'rapier', carried: ['longsword'] }
  const bowed = { ...both, primary: 'longbow', secondary: null }
  expect(mergeCharacter(both, bowed, drawn)).toMatchObject({
    primary: 'rapier',
    secondary: 'round-shield',
    carried: ['longsword']
  })
  const unarmed = { ...brawler, primary: UNARMED, carried: ['round-shield', 'longsword'] }
  expect(mergeCharacter(brawler, unarmed, setClass(brawler, 'bard')).primary).toBe('longsword')
  const guard = { ...setClass(free, 'guardian'), primary: 'broadsword' }
  expect(mergeCharacter(free, shield, guard)).toMatchObject({
    primary: 'broadsword',
    secondary: 'round-shield',
    carried: []
  })
  // A spare of the weapon in hand is no swap.
  const spare = { ...armed, carried: ['longbow', 'longsword'] }
  expect(mergeCharacter(armed, spare, { ...armed, primary: 'rapier' })).toMatchObject({
    primary: 'rapier'
  })
  // Whichever came last, and through a new class.
  const changed = { ...setClass(armed, 'bard'), name: 'Mira' }
  expect(mergeCharacter(armed, added, swapped).carried).toEqual(['longsword', 'dagger'])
  expect(mergeCharacter(armed, changed, swapped)).toMatchObject({
    primary: 'longbow',
    carried: ['longsword']
  })
  // Picks that touch different slots both stay.
  const picked = { ...added, primary: 'rapier' }
  expect(mergeCharacter(armed, picked, { ...armed, secondary: 'round-shield' })).toMatchObject({
    primary: 'rapier',
    secondary: 'round-shield',
    carried: ['longbow', 'dagger']
  })
  expect(mergeCharacter(armed, added, { ...armed, secondary: 'round-shield' })).toMatchObject({
    primary: 'longsword',
    secondary: 'round-shield',
    carried: ['longbow', 'dagger']
  })
})

it('keeps every weapon when both devices swapped', () => {
  const bag = { ...base, primary: 'broadsword', carried: ['longbow', 'rapier'] }
  const bow = { ...bag, primary: 'longbow', carried: ['broadsword', 'rapier'] }
  const point = { ...bag, primary: 'rapier', carried: ['longbow', 'broadsword', 'dagger'] }
  const c = mergeCharacter(bag, bow, point)
  expect(c.primary).toBe('longbow')
  expect([...(c.carried ?? [])].sort()).toEqual(['broadsword', 'dagger', 'rapier'])
})

it('loses and copies no weapon, whichever two swaps meet', () => {
  const own = (c: Character) =>
    [...(c.carried ?? []), c.primary, c.secondary].filter(s => s && s !== UNARMED).sort()
  for (const carried of [[], ['rapier'], ['longbow'], ['longbow', 'rapier'], ['rapier', 'whip']])
    for (const secondary of [null, 'round-shield']) {
      const c = { ...base, class: 'brawler', primary: 'broadsword', secondary, carried }
      const moves = [swapIn(c, 0), swapIn(c, 1), barehanded(c)].flatMap(h =>
        'why' in h ? [] : [{ ...c, ...h }]
      )
      for (const a of moves)
        for (const b of moves) expect(own(mergeCharacter(c, a, b))).toEqual(own(c))
      // A primary picked in the Builder loses its slot to a swap of it, and takes nothing with it.
      for (const a of moves.filter(x => x.primary !== c.primary))
        for (const slug of ['shortbow', 'cutlass', UNARMED])
          for (const [x, y] of [
            [a, setPrimary(c, slug)],
            [setPrimary(c, slug), a]
          ] as const)
            expect(own(mergeCharacter(c, x, y))).toEqual(own(c))
    }
})

it('keeps a weapon each device started carrying', () => {
  const bow = { ...base, carried: ['longbow'] }
  const blade = { ...base, carried: ['dagger'] }
  expect(mergeCharacter(base, blade, bow).carried).toEqual(['dagger', 'longbow'])
  // The first one, undone here, takes none of the other device's with it.
  expect(mergeCharacter(bow, base, { ...bow, carried: ['longbow', 'dagger'] }).carried).toEqual([
    'dagger'
  ])
  // Two of the same are two.
  const pair = { ...base, carried: ['dagger', 'dagger'] }
  expect(mergeCharacter(blade, { ...blade, name: 'Mira' }, pair).carried).toEqual(pair.carried)
  expect(mergeCharacter(pair, { ...pair, name: 'Mira' }, blade).carried).toEqual(['dagger'])
  // One put down on one device is gone; the other's stays.
  const both = { ...base, carried: ['longbow', 'dagger'] }
  expect(mergeCharacter(both, { ...both, name: 'Mira' }, bow).carried).toEqual(['longbow'])
})

it('keeps a first description written on each device', () => {
  const tall = 'Tall'
  const eyes = 'Eyes like wet slate'
  const c = mergeCharacter(base, { ...base, description: tall }, { ...base, description: eyes })
  expect(c.description).toContain(tall)
  expect(c.description).toContain(eyes)
})
