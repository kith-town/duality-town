import { describe, expect, it } from 'bun:test'
import type { Seat } from '../../table/protocol'
import type { Campaign, PartyMember } from '../campaign'
import {
  type Agreed,
  follow,
  mergeCampaign,
  type Sent,
  type Shared,
  seatedParty,
  step,
  writeAgreed
} from '../roomSync'
import { emptyRules } from '../rulesets'

const shared = (over: Partial<Shared> = {}): Shared => ({
  name: 'Marlowe',
  fear: 3,
  countdowns: [],
  rules: emptyRules(),
  ...over
})

/** A GM's devices and the room, messages arriving late and in order, as sockets deliver them. */
function table(devices: number) {
  let room = shared()
  const toRoom: Partial<Shared>[] = []
  const all = Array.from({ length: devices }, () => ({
    mine: shared(),
    seen: shared(),
    agreed: {} as Agreed,
    sent: {} as Sent,
    inbox: [] as Shared[]
  }))
  let messages = 0
  const look = (d: (typeof all)[number]) => {
    const next = step(d.mine, d.seen, d.agreed, d.sent, true)
    d.agreed = next.agreed
    d.sent = next.sent
    d.mine = { ...d.mine, ...next.adopt }
    if (Object.keys(next.send).length) {
      messages++
      toRoom.push(next.send)
    }
  }
  for (const d of all) look(d)
  return {
    all,
    edit(i: number, change: Partial<Shared>) {
      const d = all[i] as (typeof all)[number]
      d.mine = { ...d.mine, ...change }
      look(d)
    },
    bot(change: Partial<Shared>) {
      room = { ...room, ...change }
      for (const d of all) d.inbox.push(room)
    },
    settle() {
      for (let n = 0; n < 200 && (toRoom.length || all.some(d => d.inbox.length)); n++) {
        const m = toRoom.shift()
        if (m) {
          room = { ...room, ...m }
          for (const d of all) d.inbox.push(room)
        }
        for (const d of all) {
          const s = d.inbox.shift()
          if (!s) continue
          d.seen = s
          look(d)
        }
      }
      return { room: room.fear, fears: all.map(d => d.mine.fear), messages }
    }
  }
}

describe('a campaign and its live table', () => {
  it('takes one device’s Fear to the other with one message', () => {
    const t = table(2)
    t.edit(0, { fear: 4 })
    expect(t.settle()).toEqual({ room: 4, fears: [4, 4], messages: 1 })
  })

  it('settles when both change it at once, on whichever the room heard last', () => {
    const t = table(2)
    t.edit(0, { fear: 4 })
    t.edit(1, { fear: 2 })
    expect(t.settle()).toEqual({ room: 2, fears: [2, 2], messages: 2 })
  })

  it('keeps quick presses, and a press taken straight back', () => {
    const t = table(2)
    for (const fear of [4, 5, 4, 3]) t.edit(0, { fear })
    expect(t.settle()).toMatchObject({ room: 3, fears: [3, 3] })
  })

  it('takes the Fear the bot gave, and adds the GM’s press to it', () => {
    const t = table(2)
    t.bot({ fear: 5 })
    expect(t.settle()).toEqual({ room: 5, fears: [5, 5], messages: 0 })
    t.edit(1, { fear: 6 })
    expect(t.settle().fears).toEqual([6, 6])
  })

  it('sends what the GM changed while away, once', () => {
    const before = step(shared(), shared(), {}, {}, true)
    const back = step(shared({ fear: 7 }), shared(), before.agreed, {}, true)
    expect(back.send).toEqual({ fear: 7 })
    expect(step(shared({ fear: 7 }), shared(), back.agreed, back.sent, true).send).toEqual({})
  })

  it('never lets a new table’s empty name or rules replace the campaign’s', () => {
    const rules = {
      on: [],
      homebrew: [{ id: 'r', name: 'Mine', text: '', scars: false, trackers: [] }]
    }
    const next = step(shared({ rules }), shared({ name: '' }), {}, {}, true)
    expect(next.send).toEqual({ name: 'Marlowe', rules })
    expect(next.adopt).toEqual({})
  })

  it('waits for the account before a device that never agreed says anything', () => {
    const [mine, room] = [shared({ fear: 4 }), shared({ fear: 3 })]
    expect(step(mine, room, {}, {}, false)).toMatchObject({ send: {}, adopt: {}, agreed: {} })
    expect(step(mine, room, {}, {}, true).send).toEqual({ fear: 4 })
  })

  it('agrees on a name longer than the room keeps', () => {
    const name = 'x'.repeat(100)
    const next = step(shared({ name }), shared({ name: name.slice(0, 80) }), {}, {}, true)
    expect(next.send).toEqual({})
    expect(next.adopt).toEqual({})
  })
})

describe('seats in the party', () => {
  const seat = (accountId: string, name = accountId): Seat => ({
    accountId,
    name,
    character: null,
    online: true
  })
  const nobody = () => false
  const members = (p: PartyMember[] | null) => p?.map(m => [m.id, m.seat ?? null])

  it('come in once, under the same id on every device', () => {
    const party = seatedParty([], [seat('ann')], nobody)
    expect(members(party)).toEqual([['seat-ann', 'ann']])
    expect(seatedParty(party ?? [], [seat('ann')], nobody)).toBeNull()
  })

  it('stay by name when the player leaves, and are theirs again when they return', () => {
    const party = seatedParty([], [seat('ann')], nobody) ?? []
    const left = seatedParty(party, [], nobody) ?? []
    expect(members(left)).toEqual([['seat-ann', null]])
    expect(members(seatedParty(left, [seat('ann')], nobody))).toEqual([['seat-ann', 'ann']])
  })

  it('go when the GM removes the player, before and after the seat does', () => {
    const party = seatedParty([], [seat('ann')], nobody) ?? []
    const leaving = (a: string) => a === 'ann'
    expect(seatedParty([], [seat('ann')], leaving)).toBeNull()
    expect(seatedParty(party, [], leaving)).toEqual([])
  })

  it('drop a second entry for the same seat', () => {
    const twice = [1, 2].map(n => ({
      id: `m${n}`,
      name: 'ann',
      level: 1,
      characterId: null,
      seat: 'ann'
    }))
    expect(members(seatedParty(twice, [seat('ann')], nobody))).toEqual([['m1', 'ann']])
  })
})

it('keeps the table’s Fear over the account’s while this page follows the table', () => {
  const at = (fear: number) => ({ id: 'camp', fear }) as Campaign
  writeAgreed('camp', 'table', { fear: '3' })
  // Spent one, then the bot gave one: the table says 3, the account only heard the bot.
  follow('camp', true)
  expect(mergeCampaign(at(3), at(3), at(4)).fear).toBe(3)
  follow('camp', false)
  expect(mergeCampaign(at(3), at(3), at(4)).fear).toBe(4)
})

it('takes the table’s name and never sends its own once Kith.town keeps the campaign', () => {
  const mine = shared({ name: 'Marlowe', fear: 4 })
  const next = step(mine, shared({ name: 'Iron Coast' }), { name: '"Iron Coast"' }, {}, true, true)
  expect(next.adopt).toEqual({ name: 'Iron Coast' })
  expect(next.send).toEqual({ fear: 4 })
})
