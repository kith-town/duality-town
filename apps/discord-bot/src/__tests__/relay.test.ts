import { describe, expect, test } from 'bun:test'
import { MessageFlags } from 'discord-api-types/v10'
import { design } from '../relayDesign'

/** The relay's design (`src/relayDesign.ts`): a live table's moments as the bound channel reads them. */

describe('the moments post', () => {
  test('one quiet line each, in a Components V2 card, with no mention keys of its own', () => {
    const post = design.events?.({ channelId: '1', lines: ['Session 2 started', 'Rae sat down'] })
    expect(post?.flags).toBe(MessageFlags.IsComponentsV2)
    expect(JSON.stringify(post?.components)).toContain('-# Session 2 started\\n-# Rae sat down')
    expect(Object.keys(post ?? {}).sort()).toEqual(['components', 'flags'])
  })

  test('the stop sign says the game is paused, never who paused it', () => {
    const post = design.stop?.({ channelId: '1' })
    expect(JSON.stringify(post?.components)).toContain('Stop sign: the game is paused')
    expect(Object.keys(post ?? {}).sort()).toEqual(['components', 'flags'])
  })

  test('posts nothing else: no alert design', () => {
    expect(design.alert).toBeUndefined()
  })
})
