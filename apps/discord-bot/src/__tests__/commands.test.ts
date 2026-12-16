import { describe, expect, test } from 'bun:test'
import { handle } from '../commands'
import { button, customIds, slash, testStore, textOf, USER } from './helpers'

const none = { store: null }

describe('/duality roll', () => {
  test('rolls publicly with a re-roll for the roller only', async () => {
    const res = await handle(slash('roll', [{ name: 'modifier', type: 4, value: 2 }]), none)
    expect(res.type).toBe(4)
    expect(textOf(res)).toContain('Ana · Duality Roll')
    const [again] = customIds(res)
    expect(again).toStartWith(`roll:${USER.id}:0:2`)
    const other = await handle(button(again ?? '', { ...USER, id: '999' }), none)
    expect(textOf(other)).toContain('Not your roll')
    expect(textOf(await handle(button(again ?? ''), none))).toContain('Duality Roll')
  })

  test('a private roll is ephemeral and posts the same result', async () => {
    const res = await handle(slash('roll', [{ name: 'private', type: 5, value: true }]), none)
    expect(((res as { data: { flags: number } }).data.flags & 64) !== 0).toBe(true)
    const post = customIds(res).find((id) => id.startsWith('post:')) ?? ''
    const [, hope, fear] = post.split(':')
    const posted = await handle(button(post), none)
    expect(((posted as { data: { flags: number } }).data.flags & 64) === 0).toBe(true)
    expect(textOf(posted)).toContain(`Hope \`${hope}\` · Fear \`${fear}\``)
  })
})

describe('/duality dice and loot', () => {
  test('dice rolls notation and refuses what it can’t roll', async () => {
    expect(
      textOf(await handle(slash('dice', [{ name: 'notation', type: 3, value: '2d8 + 3' }]), none)),
    ).toContain('Ana · 2d8+3')
    expect(
      textOf(await handle(slash('dice', [{ name: 'notation', type: 3, value: '999d6' }]), none)),
    ).toContain('At most 100 dice')
    expect(
      textOf(await handle(slash('dice', [{ name: 'notation', type: 3, value: 'hello' }]), none)),
    ).toContain('isn’t dice notation')
  })

  test('loot rolls on the table it names', async () => {
    const res = await handle(
      slash('loot', [
        { name: 'table', type: 3, value: 'consumables' },
        { name: 'rarity', type: 4, value: 2 },
      ]),
      none,
    )
    expect(textOf(res)).toContain('Loot · Consumables (Core Set)')
    expect(textOf(res)).toContain('2d12 Common or Uncommon')
  })
})

describe('/duality lookup', () => {
  test('autocomplete offers entries; the choice shows its card', async () => {
    const auto = await handle(
      slash('lookup', [{ name: 'entry', type: 3, value: 'bar', focused: true }], 4),
      none,
    )
    const choices = (auto as { data: { choices: { name: string; value: string }[] } }).data.choices
    expect(choices[0]).toEqual({ name: 'Bard · Class', value: 'classes/bard' })
    const card = await handle(
      slash('lookup', [{ name: 'entry', type: 3, value: 'classes/bard' }]),
      none,
    )
    expect(textOf(card)).toContain('## Bard')
  })

  test('nothing found is a private notice', async () => {
    const res = await handle(slash('lookup', [{ name: 'entry', type: 3, value: 'zzzz' }]), none)
    expect(textOf(res)).toContain('Nothing found')
    expect(((res as { data: { flags: number } }).data.flags & 64) !== 0).toBe(true)
  })

  test('the message menu lists terms and posts one', async () => {
    const res = await handle(
      {
        ...slash('x'),
        data: {
          id: 'c',
          name: 'Look up in the SRD',
          type: 3,
          target_id: 'm',
          resolved: {
            messages: { m: { content: 'Cast Rune Ward now', author: { username: 'bo' } } },
          },
        },
      } as never,
      none,
    )
    expect(textOf(res)).toContain('Found in bo’s message')
    expect(customIds(res)).toEqual(['show:domain-cards/rune-ward'])
    expect(textOf(await handle(button(customIds(res)[0] ?? ''), none))).toContain('## Rune Ward')
  })
})

describe('account commands', () => {
  function seeded() {
    const sql = testStore()
    sql.sqlite.run(
      "insert into accounts (account_id, discord_id, name, avatar_url, email, created_at, updated_at) values ('acc', ?, 'Ana', null, null, 0, 0)",
      [USER.id],
    )
    const body = {
      id: 'c1',
      name: 'Marlowe',
      levels: [{ advancements: [], card: null, experience: 'Old Soldier' }],
      class: 'guardian',
      subclass: 'stalwart',
      ancestry: 'dwarf',
      community: 'ridgeborne',
      traits: { agility: 1, strength: 2, finesse: 0, instinct: -1, presence: 1, knowledge: 0 },
      experiences: ['Bodyguard', ''],
      play: { hp: 2, stress: 1, hope: 3 },
    }
    sql.sqlite.run("insert into characters values ('acc', 'c1', ?, 1, null)", [
      JSON.stringify(body),
    ])
    sql.sqlite.run("insert into characters values ('acc', 'gone', '', 2, 2)")
    sql.sqlite.run("insert into campaigns values ('acc', 'g1', ?, 1, null)", [
      JSON.stringify({
        id: 'g1',
        name: 'Sablewood',
        party: [{ name: 'Marlowe' }],
        fear: 4,
        countdowns: [],
        encounters: [],
      }),
    ])
    return { store: sql }
  }

  test('without an account, a private pointer to sign in', async () => {
    const res = await handle(slash('me'), { store: testStore() })
    expect(textOf(res)).toContain('No Duality.town account yet')
  })

  test('me lists characters and campaigns, privately', async () => {
    const res = await handle(slash('me'), seeded())
    expect(textOf(res)).toContain('1 character')
    expect(textOf(res)).toContain(
      '[Marlowe](https://duality.town/build/c/c1/) · Level 2 Stalwart Guardian',
    )
    expect(textOf(res)).toContain('Sablewood')
    expect(((res as { data: { flags: number } }).data.flags & 64) !== 0).toBe(true)
  })

  test('sheet autocompletes your characters and shows one', async () => {
    const ctx = seeded()
    const auto = await handle(
      slash('sheet', [{ name: 'character', type: 3, value: 'mar', focused: true }], 4),
      ctx,
    )
    expect((auto as { data: { choices: unknown[] } }).data.choices).toEqual([
      { name: 'Marlowe · Level 2 Stalwart Guardian', value: 'c1' },
    ])
    const text = textOf(
      await handle(slash('sheet', [{ name: 'character', type: 3, value: 'c1' }]), ctx),
    )
    expect(text).toContain('Ridgeborne Dwarf')
    expect(text).toContain('Strength\u00a0`+2`')
    expect(text).toContain('Bodyguard +2 · Old Soldier +2')
  })

  test('campaign shows the party and Fear', async () => {
    const text = textOf(
      await handle(slash('campaign', [{ name: 'campaign', type: 3, value: 'g1' }]), seeded()),
    )
    expect(text).toContain('**Fear** ◆◆◆◆◇◇◇◇◇◇◇◇ 4/12')
    expect(text).toContain('**Party** Marlowe')
  })
})
