import { describe, expect, test } from 'bun:test'
import { DISCORD_COMMANDS } from '../../../web/src/generated/discordCommands'
import { DISCORD_SAMPLES } from '../../../web/src/generated/discordSamples'
import { commandList } from '../commandList'
import { COMMANDS } from '../commands'
import { sampleReplies } from '../sampleReplies'

describe('the registered commands', () => {
  test('the /bot/ page’s list is current (bun --filter discord-bot gen:command-list)', () => {
    expect(DISCORD_COMMANDS).toEqual(commandList())
  })

  test('names and descriptions fit Discord’s limits, and no name says Daggerheart', () => {
    const walk = (o: { name: string; description?: string; options?: unknown[] }) => {
      expect(o.name.toLowerCase()).not.toContain('daggerheart')
      expect(o.name.length).toBeLessThanOrEqual(32)
      if (o.description) expect(o.description.length).toBeLessThanOrEqual(100)
      for (const x of (o.options ?? []) as (typeof o)[]) walk(x)
    }
    for (const c of COMMANDS) walk(c as never)
  })
})

describe('the /bot/ page’s sample replies', () => {
  test('are current (bun --filter discord-bot gen:sample-replies)', () => {
    expect(DISCORD_SAMPLES).toEqual(sampleReplies())
  })
})
