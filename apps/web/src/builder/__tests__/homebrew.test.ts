import { describe, expect, test } from 'bun:test'
import { type Character, clampPlay, derive, newCharacter } from '../character'
import { numbersOnly } from '../gearText'
import {
  armorOf,
  DAMAGE_DICE,
  dropOwn,
  gearPath,
  keepOwn,
  type OwnArmor,
  type OwnWeapon,
  ownBack,
  putAway,
  saveOwn,
  weaponOf,
  writtenDice
} from '../homebrew'
import { mergeCharacter } from '../mergeCharacter'
import { characterSchema } from '../schema'

const saber: OwnWeapon = {
  slug: 'own:saber',
  name: 'Storm Saber',
  tier: 1,
  slot: 'primary',
  trait: 'finesse',
  range: 'Melee',
  damage: { dice: 'd8+2', type: 'physical' },
  burden: 'One-Handed',
  feature: { name: 'Swift', text: '+1 to Evasion' }
}
const coat: OwnArmor = {
  slug: 'own:coat',
  name: 'Scale Coat',
  tier: 1,
  thresholds: { major: 8, severe: 17 },
  baseScore: 4,
  feature: null
}
const start = (): Character => ({ ...newCharacter('homebrew-test'), class: 'bard' })

describe('homebrew gear', () => {
  test('is read as the SRD’s own is, feature and all', () => {
    const bare = derive(start())
    let c = keepOwn(keepOwn(start(), 'weapons', saber), 'armor', coat)
    c = { ...c, primary: saber.slug, armor: coat.slug }
    const d = derive(c)
    expect(d.primary?.name).toBe('Storm Saber')
    expect(d.evasion?.value).toBe((bare.evasion?.value ?? 0) + 1)
    expect(d.armor?.name).toBe('Scale Coat')
    expect(d.armorScore.value).toBe(4)
    expect(d.major?.value).toBe(9)
    expect(d.severe?.value).toBe(18)
  })

  test('saves and reads back', () => {
    const c = keepOwn(keepOwn(start(), 'weapons', saber), 'armor', coat)
    expect(characterSchema.parse(JSON.parse(JSON.stringify(c))).homebrew).toEqual(c.homebrew)
  })

  test('an edit replaces it, and a weapon moved to the other slot leaves the hand', () => {
    let c: Character = { ...keepOwn(start(), 'weapons', saber), primary: saber.slug }
    c = keepOwn(c, 'weapons', { ...saber, name: 'Saber' })
    expect(c.homebrew?.weapons.map(w => w.name)).toEqual(['Saber'])
    expect(c.primary).toBe(saber.slug)
    expect(keepOwn(c, 'weapons', { ...saber, slot: 'secondary' }).primary).toBeNull()
  })

  test('an edit takes it out of use when it no longer fits', () => {
    const c: Character = {
      ...keepOwn(keepOwn(start(), 'weapons', saber), 'armor', coat),
      primary: saber.slug,
      secondary: 'round-shield',
      armor: coat.slug
    }
    const two = saveOwn(c, 'weapons', { ...saber, burden: 'Two-Handed' })
    expect([two.primary, two.secondary]).toEqual([saber.slug, null])
    expect(putAway(c, two)).toMatch(/^Round Shield put away/)
    const high = saveOwn(c, 'armor', { ...coat, tier: 4 })
    expect(high.armor).toBeNull()
    expect(putAway(c, high)).toBe('Scale Coat no longer equipped.')
  })

  test('new gear is equipped where it can be', () => {
    const buckler: OwnWeapon = { ...saber, slug: 'own:buckler', slot: 'secondary' }
    expect(saveOwn(start(), 'weapons', saber).primary).toBe(saber.slug)
    expect(saveOwn(start(), 'armor', coat).armor).toBe(coat.slug)
    expect(saveOwn(start(), 'armor', { ...coat, tier: 2 }).armor).toBeNull()
    expect(saveOwn(start(), 'weapons', buckler).secondary).toBe(buckler.slug)
    const fists: Character = { ...start(), class: 'brawler', primary: 'unarmed' }
    expect(saveOwn(fists, 'weapons', buckler).secondary).toBeNull()
  })

  test('saving new gear says what it replaced', () => {
    const c: Character = { ...start(), primary: 'rapier' }
    expect(putAway(c, saveOwn(c, 'weapons', saber))).toBe(
      'Equipped Storm Saber in place of Rapier.'
    )
    expect(putAway(start(), saveOwn(start(), 'armor', coat))).toBeNull()
  })

  test('deleting it empties the hand, the bag and the armor', () => {
    let c = keepOwn(keepOwn(start(), 'weapons', saber), 'armor', coat)
    c = { ...c, primary: saber.slug, armor: coat.slug, carried: [saber.slug, 'broadsword'] }
    c = dropOwn(dropOwn(c, saber.slug), coat.slug)
    expect([c.primary, c.armor, c.carried]).toEqual([null, null, ['broadsword']])
    expect(weaponOf(c, saber.slug)).toBeUndefined()
    expect(armorOf(c, coat.slug)).toBeUndefined()
  })

  test('gear each device adds is kept, and one deleted on either is not left in hand', () => {
    const base = keepOwn(start(), 'weapons', saber)
    const armed = { ...base, primary: saber.slug }
    const other = keepOwn(dropOwn(base, saber.slug), 'armor', coat)
    const c = mergeCharacter(base, armed, other)
    expect(c.primary).toBeNull()
    expect(c.homebrew?.weapons).toEqual([])
    expect(c.homebrew?.armor.map(a => a.slug)).toEqual([coat.slug])
    const both = mergeCharacter(
      start(),
      keepOwn(start(), 'weapons', saber),
      keepOwn(start(), 'weapons', { ...saber, slug: 'own:two' })
    )
    expect(both.homebrew?.weapons).toHaveLength(2)
    // A full list on each still keeps the one the other added.
    const many = Array.from({ length: 9 }, (_, i) => ({ ...saber, slug: `own:n${i}` }))
    const full: Character = { ...start(), homebrew: { weapons: many, armor: [] } }
    const one = { ...keepOwn(full, 'weapons', saber), primary: saber.slug }
    const met = mergeCharacter(full, one, keepOwn(full, 'weapons', { ...saber, slug: 'own:two' }))
    expect([met.homebrew?.weapons.length, met.primary]).toEqual([11, saber.slug])
    expect(characterSchema.safeParse(met).success).toBe(true)
    const wordy = (text: string) =>
      keepOwn(base, 'weapons', { ...saber, feature: { name: 'Long', text } })
    const joined = mergeCharacter(base, wordy('a '.repeat(190)), wordy('b '.repeat(190)))
    expect(characterSchema.safeParse(joined).success).toBe(true)
    const coated = keepOwn(base, 'armor', { ...coat, thresholds: { major: 6, severe: 13 } })
    const worn = (major: number, severe: number) =>
      keepOwn(coated, 'armor', { ...coat, thresholds: { major, severe } })
    const hem = mergeCharacter(coated, worn(12, 13), worn(6, 10)).homebrew?.armor[0]
    expect(hem?.thresholds).toEqual({ major: 12, severe: 13 })
    const moved = keepOwn(base, 'weapons', { ...saber, slot: 'secondary' })
    expect(mergeCharacter(base, moved, armed).primary).toBeNull()
  })

  test('undoing a delete keeps what another device has added since', () => {
    const before = keepOwn(start(), 'weapons', saber)
    const made = dropOwn(before, saber.slug)
    const { homebrew } = ownBack(keepOwn(made, 'armor', coat), before, made)
    expect(homebrew?.weapons.map(w => w.slug)).toEqual([saber.slug])
    expect(homebrew?.armor.map(a => a.slug)).toEqual([coat.slug])
  })

  test('others read its numbers, not its words', () => {
    const shown = numbersOnly(
      { ...saber, feature: { name: 'Swift', text: 'The storm hums. +1 to Evasion' } },
      'Homebrew weapon'
    )
    expect(shown.name).toBe('Homebrew weapon')
    expect(shown.feature).toEqual({ name: 'Homebrew', text: '+1 to Evasion' })
    expect(numbersOnly(coat, 'Homebrew armor').thresholds).toEqual(coat.thresholds)
  })

  test('has no rules page', () => {
    expect(gearPath('weapons', saber.slug)).toBeUndefined()
    expect(gearPath('weapons', 'broadsword')).toBe('/weapons/broadsword/')
  })

  test('a penalty never takes the Armor Score, or its marks, below 0', () => {
    const rags: OwnArmor = {
      ...coat,
      baseScore: 0,
      feature: { name: 'Torn', text: '−1 to Armor Score' }
    }
    const c = clampPlay(saveOwn(start(), 'armor', rags))
    expect([derive(c).armorScore.value, c.play.armor]).toEqual([0, 0])
  })

  test('damage is read however it is typed', () => {
    const typed = ['D8+1', '1d8', ' d8 – 1 ', 'd8-1', '1d6+1d4']
    expect(typed.map(writtenDice)).toEqual(['d8+1', 'd8', 'd8−1', 'd8−1', 'd6+d4'])
    expect(DAMAGE_DICE.test(writtenDice('2d8'))).toBe(false)
  })

  test('damage is one or two dice and a bonus', () => {
    for (const ok of ['d8', 'd8+2', 'd6+d4', 'd10−1']) expect(DAMAGE_DICE.test(ok)).toBe(true)
    for (const no of ['', '8', 'd7', '2d8', 'd8+', 'd8+100'])
      expect(DAMAGE_DICE.test(no)).toBe(false)
  })
})
