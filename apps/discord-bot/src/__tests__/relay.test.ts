import { describe, expect, test } from 'bun:test'
import { MessageFlags } from 'discord-api-types/v10'
import type { RelayPostResult } from 'kithtown/bot/relay'
import { design } from '../relayDesign'
import { postRoll } from '../rollPost'

/** The relay's design (`src/relayDesign.ts`): a live table's moments as the bound channel reads them. */

describe('the moments post', () => {
  test('one quiet line each, in a Components V2 card, with no mention keys of its own', () => {
    const named = design.events?.({ channelId: '1', game: 'Brine', lines: ['Rae sat down'] })
    expect(JSON.stringify(named)).toContain('-# **Brine**\\n-# Rae sat down')
    const post = design.events?.({ channelId: '1', lines: ['Session 2 started', 'Rae sat down'] })
    expect(post?.flags).toBe(MessageFlags.IsComponentsV2)
    expect(JSON.stringify(post?.components)).toContain('-# Session 2 started\\n-# Rae sat down')
    expect(Object.keys(post ?? {}).sort()).toEqual(['components', 'flags'])
  })

  test('the X-Card says the game is paused, never who paused it', () => {
    const post = design.stop?.({ channelId: '1' })
    expect(JSON.stringify(post?.components)).toContain('X-Card: the game is paused')
    expect(Object.keys(post ?? {}).sort()).toEqual(['components', 'flags'])
  })

  test('posts nothing else: no alert design', () => {
    expect(design.alert).toBeUndefined()
  })
})

describe('a roll from a sheet', () => {
  const roll = {
    who: 'Mira *the* Bold',
    label: 'Agility',
    result: '9 with Fear',
    detail: 'Hope 3 · Fear 6',
    tone: 'fear',
    fear: 1
  }
  const send = async (body: unknown) => {
    const posted: { channelId: string; card: string }[] = []
    const res = await postRoll(body, async (channelId, message) => {
      posted.push({ channelId, card: JSON.stringify(message) })
      return { ok: true, messageId: 'm' }
    })
    return { status: res.status, answer: (await res.json()) as RelayPostResult, posted }
  }

  test('posts its result, who rolled what and the dice, names never as Markdown', async () => {
    const { answer, posted } = await send({ channelId: '1', roll })
    expect(answer.ok).toBe(true)
    expect(posted[0]?.channelId).toBe('1')
    expect(posted[0]?.card).toContain('## 9 with Fear')
    expect(posted[0]?.card).toContain('Mira \\\\*the\\\\* Bold · Agility')
    expect(posted[0]?.card).toContain('Hope 3 · Fear 6')
    expect(posted[0]?.card).toContain('RANDSUM')
  })

  test('says so when the GM rolled it', async () => {
    const own = await send({ channelId: '1', roll })
    expect(own.posted[0]?.card).not.toContain('Rolled by the GM')
    const { posted } = await send({ channelId: '1', roll, byGm: true })
    expect(posted[0]?.card).toContain('Agility · Rolled by the GM')
  })

  test('refuses what is no roll, or no channel', async () => {
    for (const body of [null, { channelId: 'x', roll }, { channelId: '1', roll: { who: 'x' } }]) {
      const { status, posted } = await send(body)
      expect([status, posted.length]).toEqual([400, 0])
    }
  })
})
