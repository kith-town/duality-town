import { describe, expect, test } from 'bun:test'
import type { APIInteraction } from 'discord-api-types/v10'
import { canManage } from '../binding'
import { handle } from '../commands'
import { damageMarks, lastMarks } from '../sheetFacts'
import { slash, testStore, textOf, USER } from './helpers'

const CHANNEL = '555555555555555555'
const GUILD = '444444444444444444'
const MANAGE = String(1 << 4)

/** A slash command asked in a server channel, by a member with `permissions`. */
function inChannel(
  sub: string,
  options: { name: string; type: number; value: unknown; focused?: boolean }[] = [],
  permissions = '0',
  type = 2
) {
  const i = slash(sub, options, type) as unknown as Record<string, unknown>
  delete i.user
  return {
    ...i,
    guild_id: GUILD,
    channel: { id: CHANNEL, type: 0 },
    channel_id: CHANNEL,
    member: { user: USER, permissions, roles: [] }
  } as unknown as APIInteraction
}

const opt = (name: string, value: unknown, type = 3) => ({ name, type, value })

function seeded(play: Record<string, unknown> = {}, more: Record<string, unknown> = {}) {
  const sql = testStore()
  sql.sqlite.run(
    "insert into accounts (account_id, discord_id, name, avatar_url, email, created_at, updated_at) values ('acc', ?, 'Ana', null, null, 0, 0)",
    [USER.id]
  )
  const body = {
    id: 'c1',
    updatedAt: 1,
    name: 'Marlowe',
    levels: [],
    class: 'guardian',
    subclass: 'stalwart',
    ancestry: 'dwarf',
    community: 'ridgeborne',
    traits: { agility: 1, strength: 2, finesse: 0, instinct: -1, presence: 1, knowledge: 0 },
    primary: 'battleaxe',
    armor: 'gambeson-armor',
    experiences: ['Bodyguard', 'Old Soldier'],
    play: { hp: 2, stress: 1, hope: 3, armor: 0, ...play },
    ...more
  }
  sql.sqlite.run("insert into characters values ('acc', 'c1', ?, 1, null)", [JSON.stringify(body)])
  sql.sqlite.run("insert into campaigns values ('acc', 'g1', ?, 1, null)", [
    JSON.stringify({ id: 'g1', name: 'Sablewood', party: [{ name: 'Marlowe' }], fear: 4 })
  ])
  const sheet = async () => {
    const row = sql.sqlite.query("select body from characters where id = 'c1'").get() as {
      body: string
    }
    return JSON.parse(row.body) as { play: Record<string, number>; updatedAt: number }
  }
  const fear = () =>
    (
      JSON.parse(
        (sql.sqlite.query("select body from campaigns where id = 'g1'").get() as { body: string })
          .body
      ) as { fear: number }
    ).fear
  return { ctx: { store: sql }, sql, sheet, fear }
}

describe('damage by thresholds (SRD 2.0 p.50, p.72)', () => {
  const d = { major: { value: 6, parts: [] }, severe: { value: 12, parts: [] } }
  test('Minor, Major and Severe mark 1, 2 and 3', () => {
    expect(damageMarks(0, d, false).hp).toBe(0)
    expect(damageMarks(5, d, false)).toEqual({ hp: 1, severity: 'Minor', armorUsed: false })
    expect(damageMarks(6, d, false).hp).toBe(2)
    expect(damageMarks(12, d, false).hp).toBe(3)
  })
  test('an Armor Slot takes it down one threshold', () => {
    expect(damageMarks(12, d, true)).toEqual({ hp: 2, severity: 'Severe', armorUsed: true })
    expect(damageMarks(3, d, true).hp).toBe(0)
    expect(damageMarks(0, d, true).armorUsed).toBe(false)
  })
})

test('Manage Channels is read from the permission bit field', () => {
  expect(canManage(MANAGE)).toBe(true)
  expect(canManage('8')).toBe(false)
  expect(canManage(undefined)).toBe(false)
  expect(canManage('nonsense')).toBe(false)
})

test('the last Stress and the last Hit Point are said, once each', () => {
  const d = { hp: { value: 6, parts: [] }, stress: { value: 6, parts: [] } }
  expect(lastMarks({ hp: 5, stress: 6 }, { hp: 6 }, d)).toEqual([
    'That was the last Hit Point: they fall and make a death move'
  ])
  expect(lastMarks({ hp: 0, stress: 5 }, { stress: 6 }, d)[0]).toContain('last Stress')
  expect(lastMarks({ hp: 6, stress: 6 }, { hope: 1 }, d)).toEqual([])
})

describe('rolls from the sheet', () => {
  test('a trait roll adds the trait and marks Hope as the sheet does', async () => {
    for (let n = 0; n < 20; n++) {
      const s = seeded()
      const res = await handle(slash('trait', [opt('trait', 'strength')]), s.ctx)
      const text = textOf(res)
      expect(text).toContain('Marlowe')
      expect(text).toContain('Strength roll')
      expect(text).toContain('Strength +2')
      expect(text).toContain('Rolls by [RANDSUM]')
      const hope = (await s.sheet()).play.hope
      if (text.includes('with Fear')) expect(hope).toBe(3)
      else expect(hope).toBe(4)
      if (text.includes('Critical Success')) expect((await s.sheet()).play.stress).toBe(0)
    }
  })

  test('an Experience costs a Hope and adds its value', async () => {
    const s = seeded()
    const text = textOf(
      await handle(slash('trait', [opt('trait', 'agility'), opt('experience', '0')]), s.ctx)
    )
    expect(text).toContain('Spent a Hope on Bodyguard')
    expect(text).toContain('Agility +1 · Bodyguard +2')
    const hope = (await s.sheet()).play.hope
    expect(hope).toBe(text.includes('with Fear') ? 2 : 3)
  })

  test('no Hope, no Experience', async () => {
    const s = seeded({ hope: 0 })
    const text = textOf(
      await handle(slash('trait', [opt('trait', 'agility'), opt('experience', '0')]), s.ctx)
    )
    expect(text).toContain('No Hope to spend')
    expect((await s.sheet()).play.hope).toBe(0)
  })

  test('a reaction roll changes nothing on the sheet', async () => {
    const s = seeded()
    const text = textOf(
      await handle(slash('trait', [opt('trait', 'agility'), opt('reaction', true, 5)]), s.ctx)
    )
    expect(text).toContain('Agility reaction roll')
    expect((await s.sheet()).play.hope).toBe(3)
    expect((await s.sheet()).updatedAt).toBe(1)
  })

  test('Wolf Form adds its d10, and a starved Vampire has disadvantage, as on the sheet', async () => {
    const wolf = seeded(
      { counters: { 'transformation:Wolf Form': 1 } },
      { transformation: 'werewolf' }
    )
    const attack = textOf(await handle(slash('attack', [opt('weapon', 'primary')]), wolf.ctx))
    expect(attack).toMatch(/Strength \+2 · Wolf Form \+\d+/)
    expect(attack).toMatch(/d10 `\d+` d10 `\d+`/)
    const hope = !attack.includes('with Fear')
    expect(attack.includes('Wolf Form, a roll with Hope: marked a Stress')).toBe(hope)

    const vampire = seeded({}, { transformation: 'vampire' })
    const bare = textOf(await handle(slash('trait', [opt('trait', 'agility')]), vampire.ctx))
    expect(bare.toLowerCase()).toContain('disadvantage')
  })

  test('an attack rolls the weapon’s trait and its damage', async () => {
    const s = seeded()
    const text = textOf(await handle(slash('attack', [opt('weapon', 'primary')]), s.ctx))
    expect(text).toContain('Battleaxe attack roll')
    expect(text).toContain('Strength +2')
    expect(text).toMatch(/\*\*Damage on a hit\*\* \*\*\d+\*\* physical · d10 `\d+`/)
  })

  test('no secondary weapon, a plain refusal', async () => {
    const text = textOf(await handle(slash('attack', [opt('weapon', 'secondary')]), seeded().ctx))
    expect(text).toContain('Marlowe has no secondary weapon equipped.')
  })

  test('Experiences autocomplete from the chosen character', async () => {
    const res = await handle(
      slash(
        'trait',
        [opt('trait', 'agility'), { name: 'experience', type: 3, value: 'old', focused: true }],
        4
      ),
      seeded().ctx
    )
    expect((res as { data: { choices: unknown[] } }).data.choices).toEqual([
      { name: 'Old Soldier +2', value: '1' }
    ])
  })
})

describe('marks, damage and rests', () => {
  test('mark and clear a track, privately', async () => {
    const s = seeded()
    const res = await handle(slash('mark', [opt('what', 'stress'), opt('amount', 2, 4)]), s.ctx)
    expect(textOf(res)).toContain('Marked 2 Stress')
    expect(((res as { data: { flags: number } }).data.flags & 64) !== 0).toBe(true)
    expect((await s.sheet()).play.stress).toBe(3)
    await handle(slash('mark', [opt('what', 'hope'), opt('amount', -1, 4)]), s.ctx)
    expect((await s.sheet()).play.hope).toBe(2)
  })

  test('Stress that can’t be marked marks a Hit Point instead (p.50)', async () => {
    const s = seeded({ stress: 6 })
    const text = textOf(
      await handle(slash('mark', [opt('what', 'stress'), opt('amount', 1, 4)]), s.ctx)
    )
    expect(text).toContain('marked a Hit Point instead')
    expect((await s.sheet()).play.hp).toBe(3)
  })

  test('damage marks Hit Points by threshold, with an Armor Slot if asked', async () => {
    const s = seeded()
    const text = textOf(
      await handle(slash('damage', [opt('amount', 40, 4), opt('armor', true, 5)]), s.ctx)
    )
    expect(text).toContain('Severe damage')
    expect(text).toContain('Marked an Armor Slot')
    const after = (await s.sheet()).play
    expect(after.hp).toBe(4)
    expect(after.armor).toBe(1)
  })

  test('Severe damage ends a Druid’s Channeling, and less does not', async () => {
    const left = async (amount: number) => {
      const s = seeded(
        { picks: { 'Elemental Incarnation': ['Fire'] } },
        { class: 'druid', subclass: 'warden-of-the-elements' }
      )
      await handle(slash('damage', [opt('amount', amount, 4)]), s.ctx)
      return (await s.sheet()).play.picks as unknown
    }
    expect(await left(40)).toEqual({})
    expect(await left(1)).toEqual({ 'Elemental Incarnation': ['Fire'] })
  })

  test('a long rest clears all Stress and says what the GM gains', async () => {
    const s = seeded({ stress: 4 })
    const text = textOf(
      await handle(slash('rest', [opt('kind', 'long'), opt('first', 'stress')]), s.ctx)
    )
    expect(text).toContain('Clear All Stress: cleared all Stress (4)')
    expect(text).toContain('The GM gains 1d4 + the number of PCs in Fear')
    expect((await s.sheet()).play.stress).toBe(0)
  })

  test('the fourth short rest in a row is a long one', async () => {
    const s = seeded({ shortRests: 3, stress: 2 })
    const text = textOf(
      await handle(slash('rest', [opt('kind', 'short'), opt('first', 'stress')]), s.ctx)
    )
    expect(text).toContain('Three short rests in a row')
    expect((await s.sheet()).play.shortRests).toBe(0)
  })

  test('a write is refused when the sheet changed after it was read', async () => {
    const s = seeded()
    // Another device saves between the read and the write.
    const save = s.sql.saveCharacter.bind(s.sql)
    s.sql.saveCharacter = async write => {
      s.sql.sqlite.run("update characters set updated_at = 99 where id = 'c1'")
      return save(write)
    }
    const text = textOf(
      await handle(slash('mark', [opt('what', 'hope'), opt('amount', 1, 4)]), s.ctx)
    )
    expect(text).toContain('Your sheet just changed')
    expect((await s.sheet()).play.hope).toBe(3)
  })
})

describe('a channel bound to a campaign', () => {
  test('bind needs a server and Manage Channels', async () => {
    const s = seeded()
    expect(textOf(await handle(slash('bind', [opt('campaign', 'g1')]), s.ctx))).toContain(
      'Bind it in a server'
    )
    expect(textOf(await handle(inChannel('bind', [opt('campaign', 'g1')]), s.ctx))).toContain(
      'Manage Channels'
    )
  })

  test('rolls with Fear give the GM Fear; unbind stops it', async () => {
    const s = seeded()
    const bound = textOf(await handle(inChannel('bind', [opt('campaign', 'g1')], MANAGE), s.ctx))
    expect(bound).toContain('This channel plays Sablewood')
    let fears = 0
    for (let n = 0; n < 30; n++) {
      const text = textOf(await handle(inChannel('trait', [opt('trait', 'agility')]), s.ctx))
      if (text.includes('with Fear')) {
        fears++
        expect(text).toContain(
          4 + fears <= 12 ? '**Sablewood** The GM gains 1 Fear' : 'Fear is already full'
        )
      }
    }
    expect(s.fear()).toBe(Math.min(12, 4 + fears))
    expect(textOf(await handle(inChannel('unbind'), s.ctx))).toContain('Unbound')
    const before = s.fear()
    for (let n = 0; n < 10; n++) await handle(inChannel('trait', [opt('trait', 'agility')]), s.ctx)
    expect(s.fear()).toBe(before)
  })

  test('bind says when the bot cannot post in the channel', async () => {
    const s = seeded()
    const real = globalThis.fetch
    const answers = (status: number) => {
      globalThis.fetch = (async () =>
        Response.json(status === 403 ? { code: 50001 } : { type: 0 }, {
          status
        })) as unknown as typeof fetch
    }
    const bind = async () =>
      textOf(
        await handle(inChannel('bind', [opt('campaign', 'g1')], MANAGE), { ...s.ctx, token: 't' })
      )
    try {
      answers(403)
      expect(await bind()).toContain('can’t post in this channel yet')
      answers(200)
      expect(await bind()).toContain('Dice your players roll on their sheets post here.')
    } finally {
      globalThis.fetch = real
    }
  })

  test('a rest in a bound channel rolls the GM’s Fear', async () => {
    const s = seeded()
    s.sql.sqlite.run('insert into discord_channels values (?, ?, ?, ?, 0, null)', [
      CHANNEL,
      GUILD,
      'acc',
      'g1'
    ])
    const text = textOf(await handle(inChannel('rest', [opt('kind', 'short')]), s.ctx))
    expect(text).toMatch(/\*\*Sablewood\*\* The GM gains [1-4] Fear/)
    expect(s.fear()).toBeGreaterThanOrEqual(5)
    expect(s.fear()).toBeLessThanOrEqual(8)
  })

  test('a site that can’t say what the channel plays reads as unbound, after the sheet is marked', async () => {
    const s = seeded()
    s.sql.bindings = async () => {
      throw new Error('site unreachable')
    }
    const text = textOf(await handle(inChannel('rest', [opt('kind', 'short')]), s.ctx))
    expect(text).toContain('The GM gains 1d4 Fear')
    expect((await s.sheet()).play.shortRests).toBe(1)
  })
  test('a campaign that fails after the sheet is marked is said, not an error', async () => {
    const s = seeded()
    s.sql.sqlite.run('insert into discord_channels values (?, ?, ?, ?, 0, null)', [
      CHANNEL,
      GUILD,
      'acc',
      'g1'
    ])
    s.sql.campaign = async () => {
      throw new Error('D1 hiccup')
    }
    const rested = textOf(await handle(inChannel('rest', [opt('kind', 'short')]), s.ctx))
    expect(rested).toContain('Your sheet is saved, but the campaign couldn’t be reached')
    // What the GM gains by hand instead.
    expect(rested).toContain('The GM gains 1d4 Fear')
    expect((await s.sheet()).play.shortRests).toBe(1)
    for (let n = 0; n < 30; n++) {
      const text = textOf(await handle(inChannel('trait', [opt('trait', 'agility')]), s.ctx))
      expect(text.includes('the campaign couldn’t be reached')).toBe(text.includes('with Fear'))
    }
  })
})

describe('a channel two campaigns share', () => {
  const shared = async () => {
    const s = seeded()
    s.sql.sqlite.run("insert into campaigns values ('acc', 'g2', ?, 1, null)", [
      JSON.stringify({ id: 'g2', name: 'Brine', fear: 0 })
    ])
    for (const id of ['g1', 'g2'])
      await handle(inChannel('bind', [opt('campaign', id)], MANAGE), s.ctx)
    return s
  }
  const rest = (...more: ReturnType<typeof opt>[]) =>
    inChannel('rest', [opt('kind', 'short'), ...more])

  test('asks which before anything is marked, and takes the one named', async () => {
    const s = await shared()
    const asked = textOf(await handle(rest(), s.ctx))
    expect(asked).toContain('This channel plays Brine and Sablewood')
    expect((await s.sheet()).updatedAt).toBe(1)
    for (const sub of ['trait', 'attack']) {
      const rolled = await handle(
        inChannel(sub, [sub === 'trait' ? opt('trait', 'agility') : opt('weapon', 'primary')]),
        s.ctx
      )
      expect(textOf(rolled)).toContain('Which campaign?')
    }
    expect((await s.sheet()).updatedAt).toBe(1)
    expect(textOf(await handle(rest(opt('campaign', 'nowhere')), s.ctx))).toContain(
      'No such campaign here'
    )
    expect(textOf(await handle(rest(opt('campaign', 'sablewood')), s.ctx))).toContain(
      '**Sablewood** The GM gains'
    )
    expect(s.fear()).toBeGreaterThan(4)
  })

  test('a reaction roll gives no Fear, so it asks nothing', async () => {
    const s = await shared()
    const text = textOf(
      await handle(inChannel('trait', [opt('trait', 'agility'), opt('reaction', true, 5)]), s.ctx)
    )
    expect(text).toContain('gives the GM no Fear')
  })

  test('takes the campaign the character plays in, or the only one the player is in', async () => {
    const s = await shared()
    const real = s.sql.bindings
    s.sql.bindings = async (...asked) =>
      (await real(...asked)).map(b => ({ ...b, character: b.campaignId === 'g2' ? 'c1' : 'c9' }))
    expect(textOf(await handle(rest(), s.ctx))).toContain('**Brine** The GM gains')
    s.sql.bindings = async (...asked) =>
      (await real(...asked)).map(b => ({ ...b, theirs: b.campaignId === 'g1' }))
    expect(textOf(await handle(rest(), s.ctx))).toContain('**Sablewood** The GM gains')
    // In neither: the GM's Fear is theirs to mark.
    s.sql.bindings = async (...asked) => (await real(...asked)).map(b => ({ ...b, theirs: false }))
    expect(textOf(await handle(rest(), s.ctx))).toContain('The GM gains 1d4 Fear')
    // Unless they say whose: a campaign with no live table knows none of its players.
    expect(textOf(await handle(rest(opt('campaign', 'g2')), s.ctx))).toContain(
      '**Brine** The GM gains'
    )
  })

  test('lists the channel’s campaigns as they type, and unbinds one', async () => {
    const s = await shared()
    const typing = { name: 'campaign', type: 3, value: 'br', focused: true }
    const listed = (await handle(inChannel('unbind', [typing], '0', 4), s.ctx)) as {
      data: { choices: unknown[] }
    }
    expect(listed.data.choices).toEqual([{ name: 'Brine', value: 'g2' }])
    expect(textOf(await handle(inChannel('unbind'), s.ctx))).toContain('Which campaign?')
    expect(textOf(await handle(inChannel('unbind', [opt('campaign', 'g2')]), s.ctx))).toContain(
      'Brine'
    )
    expect((await s.sql.bindings(CHANNEL, 'acc')).map(b => b.campaignId)).toEqual(['g1'])
  })
})
