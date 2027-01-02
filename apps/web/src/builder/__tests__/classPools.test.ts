import { describe, expect, test } from 'bun:test'
import { comboChain } from '../ClassDice'
import { type Character, derive, newCharacter, type Play } from '../character'
import {
  afterAction,
  boostsFor,
  endAtRest,
  favorOf,
  insteadOfHope,
  netAdvantage,
  payAll,
  rollPrayer,
  slayerOf,
  standingDice,
  starved,
  takeInstead
} from '../classPools'
import { mergeCharacter } from '../mergeCharacter'
import { movesFor, restSheet, takeRest } from '../rests'
import { rollDuality } from '../rolls'
import { asMarked } from '../selfCare'
import { newSession } from '../sessions'
import { settleRoll } from '../settleRoll'
import { setTransformation } from '../transform'

const make = (patch: Partial<Character>, play: Partial<Play> = {}): Character => {
  const c = newCharacter('c1')
  return {
    ...c,
    traits: { agility: 1, strength: 2, finesse: 0, instinct: 1, presence: 2, knowledge: -1 },
    ...patch,
    play: { ...c.play, ...play }
  }
}
const FAVOR = 'class:Favor'
const SLAYER = 'subclass:Foundation:Slayer'
const warlock = (play: Partial<Play> = {}) =>
  make({ class: 'warlock', subclass: 'pact-of-the-wrathful' }, play)
const slayer = (play: Partial<Play> = {}) =>
  make({ class: 'warrior', subclass: 'call-of-the-slayer' }, play)
const seraph = (play: Partial<Play> = {}) =>
  make({ class: 'seraph', subclass: 'winged-sentinel' }, play)

describe('what a character can spend on a roll', () => {
  test('a Warlock starts with 3 Favor, and a Patron Die costs one', () => {
    const c = warlock()
    const [patron] = boostsFor(c, derive(c), [])
    expect(favorOf(c, derive(c))).toEqual({ key: FAVOR, held: 3, max: 6 })
    expect(patron).toMatchObject({ key: 'patron', sides: 6, most: 1, on: { action: true } })
    expect(patron?.pay(c.play, 1).counters).toEqual({ [FAVOR]: 2 })
  })

  test('Slayer Dice are held to the Proficiency, and only attacks may spend them', () => {
    const c = slayer({ counters: { [SLAYER]: 4 } })
    const d = derive(c)
    expect(slayerOf(c, d)).toEqual({ key: SLAYER, held: d.proficiency, max: d.proficiency })
    expect(boostsFor(c, d, []).find(b => b.key === 'slayer')).toMatchObject({ attack: true })
  })

  test('two pools spent on one roll are both paid for', () => {
    const c = make(
      { class: 'bard', subclass: 'troubadour' },
      { counters: { 'martial:Slayer Die': 1 }, used: ['x'] }
    )
    const boosts = boostsFor(c, derive(c), [])
    const paid = payAll(c.play, boosts, { trained: 1, 'rally:own': 1 })
    expect(paid.counters).toEqual({ 'martial:Slayer Die': 0 })
    expect(paid.used).toHaveLength(2)
  })

  test('the Sigil rolls every d8 on it, then clears', () => {
    const c = make(
      { class: 'wizard', cards: ['sigil-of-retribution'] },
      { counters: { 'card:sigil-of-retribution': 1 } }
    )
    const sigil = boostsFor(c, derive(c), []).find(b => b.key === 'sigil')
    expect(sigil).toMatchObject({ sides: 8, most: 1, all: true, on: { damage: true } })
    expect(sigil?.pay(c.play, 1).counters).toEqual({ 'card:sigil-of-retribution': 0 })
  })
})

describe('a Hope taken as something else', () => {
  test('a Favor or a Slayer Die, while there is room', () => {
    const c = warlock({ hope: 4 })
    const [favor] = insteadOfHope(c, derive(c))
    expect(favor && takeInstead(c.play, favor, 1)).toEqual({ hope: 3, counters: { [FAVOR]: 4 } })
    const full = warlock({ counters: { [FAVOR]: 6 } })
    expect(insteadOfHope(full, derive(full))).toEqual([])
    const s = slayer()
    expect(insteadOfHope(s, derive(s)).map(p => p.key)).toEqual([SLAYER])
  })
})

describe('forms', () => {
  const wolf = (play: Partial<Play> = {}) =>
    make(
      { class: 'guardian', transformation: 'werewolf' },
      { counters: { 'transformation:Wolf Form': 1 }, ...play }
    )

  test('Wolf Form adds a d10, marks a Stress on a roll with Hope, and ends at a rest', () => {
    const c = wolf({ stress: 1 })
    const d = derive(c)
    expect(standingDice(c, d, 'attack')).toEqual([{ name: 'Wolf Form', count: 1, sides: 10 }])
    expect(afterAction(c, d, c.play, 'hope', 1).patch).toEqual({ stress: 2 })
    expect(afterAction(c, d, c.play, 'fear', 0).patch).toEqual({})
    expect(endAtRest(c, d)).toEqual({
      patch: { counters: { 'transformation:Wolf Form': 0 } },
      lines: ['Wolf Form ended']
    })
  })

  test('a form goes with its transformation', () => {
    const none = setTransformation(wolf(), null)
    expect(none.play.counters).toEqual({})
  })

  test('a Vampire with no tokens is starved', () => {
    const c = make({ class: 'guardian', transformation: 'vampire' })
    expect(starved(c, derive(c))).toBe(true)
    const fed = { ...c, play: { ...c.play, feed: 1 } }
    expect(starved(fed, derive(fed))).toBe(false)
    expect(netAdvantage(null, true)).toBe('disadvantage')
    expect(netAdvantage('advantage', true)).toBeNull()
    expect(netAdvantage('advantage', false)).toBe('advantage')
  })

  test('the Wild Surge Die turns up, and past 6 it drops and marks a Stress', () => {
    const at = (n: number) =>
      make({ class: 'druid', cards: ['wild-surge'] }, { counters: { 'card:wild-surge': n } })
    const five = at(5)
    expect(afterAction(five, derive(five), five.play, 'fear', 0).patch).toEqual({
      counters: { 'card:wild-surge': 6 }
    })
    const six = at(6)
    expect(afterAction(six, derive(six), six.play, 'fear', 0).patch).toEqual({
      counters: { 'card:wild-surge': 0 },
      stress: 1
    })
  })
})

describe('a settled roll', () => {
  const stakes = {
    reaction: false,
    experiences: [],
    lent: null,
    team: null,
    boosts: [],
    picked: {},
    fed: false,
    extra: []
  }
  const hope = { hope: 9, fear: 3, die: 0, modifier: 0, total: 12, outcome: 'hope' as const }

  test('a roll with Hope gains one, and none past the maximum', () => {
    const c = warlock({ hope: 2 })
    expect(settleRoll(c, derive(c), hope, stakes)).toMatchObject({ patch: { hope: 3 }, hope: 1 })
    const full = warlock({ hope: 6 })
    expect(settleRoll(full, derive(full), hope, stakes)).toMatchObject({
      patch: { hope: 6 },
      hope: 0,
      changes: ['Hope is already full']
    })
  })

  test('an Experience is paid before the Hope is gained', () => {
    const c = warlock({ hope: 6 })
    const r = settleRoll(c, derive(c), hope, { ...stakes, experiences: [{ name: 'Sailor' }] })
    expect(r).toMatchObject({ patch: { hope: 6 }, hope: 1 })
    expect(r.changes).toEqual(['1 Hope spent on Sailor', 'Gained a Hope'])
  })

  test('a reaction roll leaves Hope and the surge alone', () => {
    const c = make(
      { class: 'druid', cards: ['wild-surge'] },
      { hope: 2, counters: { 'card:wild-surge': 3 } }
    )
    const r = settleRoll(c, derive(c), hope, { ...stakes, reaction: true })
    expect(r.patch).toEqual({ hope: 2, stress: 0 })
  })
})

describe('Prayer Dice', () => {
  const dice = (...faces: number[]) => {
    let i = 0
    return () => faces[i++ % faces.length] ?? 1
  }

  test('as many as the Seraph subclass’s own Spellcast trait; Devout drops the lowest of one more', () => {
    const c = seraph()
    expect(rollPrayer(derive(c), dice(3, 1))).toEqual([3, 1])
    const devout = make({
      class: 'seraph',
      subclass: 'divine-wielder',
      levels: [2, 3, 4, 5].map(() => ({
        experience: '',
        advancements: [{ kind: 'subclass' as const, tier: 2 as const }],
        card: null
      }))
    })
    const d = derive(devout)
    expect(d.subclassCards.some(s => s.features.some(f => f.name === 'Devout'))).toBe(true)
    const rolled = rollPrayer(d, dice(1, 4, 3))
    expect(rolled).toEqual([4, 3])
    expect(rollPrayer(derive(warlock()), dice(1))).toBeNull()
  })

  test('a new session clears them and rolls again', () => {
    const c = seraph({ prayer: [4] })
    expect(newSession(c, derive(c), [], dice(2)).prayer).toEqual([2, 2])
    const unset = { ...c, traits: { ...c.traits, strength: 0 } }
    expect(newSession(unset, derive(unset), []).prayer).toBeUndefined()
  })
})

test('Prayer Dice spent on one device stay spent when another catches the same session', () => {
  const base = seraph({ sessions: { t: 4 } })
  const at = (prayer: number[]) => ({
    ...base,
    play: { ...base.play, sessions: { t: 5 }, prayer }
  })
  expect(mergeCharacter(base, at([4, 2]), at([1])).play.prayer).toEqual([1])
  expect(mergeCharacter(base, at([1]), at([4, 2])).play.prayer).toEqual([1])
  // Only one of them has started the session: last session's leftovers give way.
  const offline = { ...base, play: { ...base.play, prayer: [2] } }
  expect(mergeCharacter(base, offline, at([3, 1])).play.prayer).toEqual([3, 1])
  // One session further on, the newer dice win whatever is left of the older.
  const next = { ...base, play: { ...base.play, sessions: { t: 6 }, prayer: [3, 2] } }
  expect(mergeCharacter(base, next, at([1])).play.prayer).toEqual([3, 2])
  // First sight of a table starts no session, so a die spent elsewhere stays spent.
  const old = seraph({ prayer: [4, 2] })
  const joined = { ...old, play: { ...old.play, sessions: { t: 5 } } }
  const spent = { ...old, play: { ...old.play, prayer: [2] } }
  expect(mergeCharacter(old, spent, joined).play.prayer).toEqual([2])
})

test('a different Prayer Die spent on each device spends both; a set rolled anew is kept whole', () => {
  const base = seraph({ prayer: [4, 3, 2] })
  const at = (prayer: number[]) => ({ ...base, play: { ...base.play, prayer } })
  expect(mergeCharacter(base, at([4, 3]), at([3, 2])).play.prayer).toEqual([3])
  expect(mergeCharacter(base, at([1, 1, 1]), base).play.prayer).toEqual([1, 1, 1])
})

test('Slayer Dice a new session turned into Hope do not come back from another device', () => {
  const base = slayer({ hope: 2, sessions: { t: 4 }, counters: { [SLAYER]: 2 } })
  const at = (play: Partial<Play>) => ({ ...base, play: { ...base.play, ...play } })
  const caught = at({ hope: 4, sessions: { t: 5 }, counters: { [SLAYER]: 0 } })
  const offline = at({ counters: { [SLAYER]: 1 } })
  expect(mergeCharacter(base, offline, caught).play.counters).toEqual({ [SLAYER]: 0 })
  const rolled = at({ hope: 3 })
  expect(mergeCharacter(base, rolled, caught).play).toMatchObject({
    hope: 5,
    counters: { [SLAYER]: 0 }
  })
  // The same Hope reached on both is still two different gains.
  expect(mergeCharacter(base, at({ hope: 4 }), caught).play.hope).toBe(6)
  // Hope spent on both devices is spent twice, whatever the session gave.
  expect(mergeCharacter(base, at({ hope: 1 }), at({ ...caught.play, hope: 2 })).play.hope).toBe(1)
  // Both caught session 5 and its Hope; one caught session 6 as well.
  const again = at({ ...caught.play, sessions: { t: 6 } })
  expect(mergeCharacter(base, again, caught).play.hope).toBe(4)
  // Dice spent before the session gave no Hope, and a session of the player's own counts too.
  const own = at({ sessions: { t: 4, own: 1 }, counters: { [SLAYER]: 0 } })
  expect(mergeCharacter(base, rolled, own).play).toMatchObject({
    hope: 3,
    counters: { [SLAYER]: 0 }
  })
})

test('dice from Martial Preparation are kept by someone who becomes the Slayer', () => {
  const c = slayer({ counters: { 'martial:Slayer Die': 1 } })
  expect(boostsFor(c, derive(c), []).map(b => b.key)).toEqual(['trained'])
})

describe('sessions and rests', () => {
  test('unspent Slayer Dice become Hope as the session ends', () => {
    const c = slayer({ hope: 1, counters: { [SLAYER]: 1 } })
    expect(newSession(c, derive(c), [])).toMatchObject({ hope: 2, counters: { [SLAYER]: 0 } })
  })

  test('Pay Tribute gains the Spellcast trait in Favor, up to 6', () => {
    const c = warlock({ counters: { [FAVOR]: 5 } })
    const r = takeRest(
      c.play,
      restSheet(c, derive(c), 'short'),
      'short',
      [{ move: 'tribute' }],
      () => 1
    )
    expect(r.patch.counters).toEqual({ [FAVOR]: 6 })
    expect(r.lines).toContain('Pay Tribute: gained 1 Favor')
    expect(movesFor('short')).not.toContain('tribute')
    expect(movesFor('short', { tribute: true })).toContain('tribute')
  })

  test('Martial Preparation gives anyone a die, and a full pool none', () => {
    const c = warlock()
    const move = [{ move: 'martial' as const }]
    const r = takeRest(c.play, restSheet(c, derive(c), 'short'), 'short', move, () => 1)
    expect(r.patch.counters).toEqual({ 'martial:Slayer Die': 1 })
    const full = slayer({ counters: { [SLAYER]: 1 } })
    const none = takeRest(full.play, restSheet(full, derive(full), 'short'), 'short', move, () => 1)
    expect(none.patch.counters).toBeUndefined()
  })

  test('a rest ends a Wild Surge and marks its Stress before the moves clear any', () => {
    const c = make(
      { class: 'druid', cards: ['wild-surge'] },
      { stress: 0, counters: { 'card:wild-surge': 3 } }
    )
    const r = takeRest(
      c.play,
      restSheet(c, derive(c), 'long'),
      'long',
      [{ move: 'stress' }],
      () => 1
    )
    expect(r.patch).toMatchObject({ stress: 0, counters: { 'card:wild-surge': 0 } })
    expect(r.lines[0]).toBe('Wild Surge ended: marked a Stress')
    const aside = { ...c, play: { ...c.play, vault: ['wild-surge'] } }
    expect(endAtRest(aside, derive(aside)).patch).toMatchObject({ stress: 1 })
  })
})

test('the last Hit Point drops a Druid out of Beastform, and no mark before it', () => {
  const play = make({ class: 'druid' }, { beastform: 'agile-scout', hp: 4 }).play
  expect(asMarked(play, { hp: 6 }, 6)).toMatchObject({ hp: 6, beastform: null })
  expect(asMarked(play, { hp: 5 }, 6)).toEqual({ hp: 5 })
})

test('a combo strike rolls until a result is lower than the one before', () => {
  const faces = [2, 2, 4, 1, 4]
  expect(comboChain(() => faces.shift() as number)).toEqual([2, 2, 4, 1])
})

test('a roll takes a modifier past 30, as five Slayer Dice can make it', () => {
  const r = rollDuality(42, null)
  expect(r.total).toBe(r.hope + r.fear + 42)
})
