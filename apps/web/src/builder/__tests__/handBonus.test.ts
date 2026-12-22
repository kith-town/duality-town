import { describe, expect, test } from 'bun:test'
import { describeMarks } from '../changes'
import { type Character, clampPlay, derive, newCharacter, upgrade } from '../character'
import { bonusMarks, cleanBonuses, type HandBonus, type HandStat } from '../handBonus'
import { advancementOptions } from '../leveling'
import { mergeCharacter } from '../mergeCharacter'
import { characterSchema } from '../schema'

const bonus = (stat: HandStat, value: number, why = ''): HandBonus => ({
  id: `b-${stat}-${value}`,
  stat,
  value,
  why
})
const start = newCharacter('hand-bonus')
const bard = (...bonuses: HandBonus[]): Character => ({
  ...start,
  class: 'bard',
  traits: { ...start.traits, agility: 1 },
  play: { ...start.play, bonuses }
})

describe('bonuses set by hand', () => {
  test('each adds to its number, by the reason given', () => {
    const was = derive(bard())
    const now = derive(
      bard(
        bonus('agility', 2, 'Blessing'),
        bonus('evasion', 1),
        bonus('armor', 2),
        bonus('major', 3),
        bonus('severe', 4),
        bonus('hp', 1),
        bonus('stress', 1)
      )
    )
    expect(now.traits.agility?.value).toBe(3)
    expect(now.traits.agility?.parts.at(-1)).toEqual({ label: 'Blessing', value: 2 })
    expect(now.evasion?.value).toBe((was.evasion?.value ?? 0) + 1)
    expect(now.evasion?.parts.at(-1)?.label).toBe('set by hand')
    expect(now.armorScore.value).toBe(2)
    expect(now.major.value).toBe(was.major.value + 3)
    expect(now.severe.value).toBe(was.severe.value + 4)
    expect(now.hp?.value).toBe((was.hp?.value ?? 0) + 1)
    expect(now.stress.value).toBe(was.stress.value + 1)
  })

  test('a penalty leaves a slot, and the marks fit what is left', () => {
    const c = bard(bonus('hp', -20), bonus('stress', -20), bonus('armor', -5))
    const d = derive(c)
    expect([d.hp?.value, d.stress.value, d.armorScore.value]).toEqual([1, 1, 0])
    expect(clampPlay({ ...c, play: { ...c.play, stress: 5 } }).play.stress).toBe(1)
  })

  test('thresholds keep their order, whatever is taken off', () => {
    const d = derive(bard(bonus('major', -20), bonus('severe', -20)))
    expect([d.major.value, d.severe.value]).toEqual([1, 1])
    const high = derive(bard(bonus('major', 10)))
    expect(high.severe.value).toBe(high.major.value)
  })

  test('a slot lost at the last Hit Point ends a Beastform, as marking it does', () => {
    const c: Character = { ...start, class: 'druid' }
    const hp = (derive(c).hp?.value ?? 0) - 1
    const formed = { ...c, play: { ...c.play, hp, beastform: 'agile-scout' } }
    expect(bonusMarks(formed, [bonus('evasion', 1)])).not.toHaveProperty('beastform')
    expect(bonusMarks(formed, [bonus('hp', -1)])).toMatchObject({ beastform: null })
  })

  test('a bonus to slots does not use up a level up', () => {
    const draft = { advancements: [], card: null }
    const hp = advancementOptions(bard(bonus('hp', 12)), draft).find(o => o.kind === 'hp')
    expect(hp?.blocked).toBeUndefined()
  })

  test('saves, reads back, and drops what is not a bonus', () => {
    const c = bard(bonus('evasion', 1, 'Cloak'))
    expect(characterSchema.safeParse(upgrade(JSON.parse(JSON.stringify(c)))).success).toBe(true)
    expect(
      cleanBonuses([
        { id: 'a', stat: 'luck', value: 1 },
        { id: 'b', stat: 'hp', value: 0 },
        { id: 'c', stat: 'hp', value: 99, why: ' boon ' },
        null
      ])
    ).toEqual([{ id: 'c', stat: 'hp', value: 20, why: 'boon' }])
  })

  test('one added on each device is kept', () => {
    const c = mergeCharacter(bard(), bard(bonus('hp', 1)), bard(bonus('evasion', 1)))
    expect(c.play.bonuses.map(b => b.stat).sort()).toEqual(['evasion', 'hp'])
    // One taken back here, while another was added there.
    const [x, y] = [bonus('hp', 1), bonus('evasion', 1)]
    expect(mergeCharacter(bard(x), bard(), bard(x, y)).play.bonuses).toEqual([y])
    expect(mergeCharacter(bard(x), bard(x, y), bard()).play.bonuses).toEqual([y])
  })

  test('the toast says what was added and removed', () => {
    const one = bard(bonus('evasion', 1)).play
    expect(describeMarks(bard().play, one)).toEqual(['+1 Evasion'])
    expect(describeMarks(one, { bonuses: [] })).toEqual(['+1 Evasion removed'])
  })
})
