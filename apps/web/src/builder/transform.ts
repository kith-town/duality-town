/** Taking a transformation (SRD 2.0 p.202). */
import { type Character, MAX_LOADOUT } from './character'
import { countersWith } from './selfCare'

/**
 * Take a transformation, or none. A character holds one at most, so a new one
 * replaces the old, and what belonged to the old one (answers, Feed tokens,
 * the kept ancestry feature) goes with it. Reanimated starts the loadout at
 * one card, as the SRD's rule for gaining it says (SRD 2.0 p.202).
 */
export function setTransformation(c: Character, slug: string | null): Character {
  if (c.transformation === slug) return c
  return {
    ...c,
    transformation: slug,
    transformationAnswers: [],
    skinDeep: slug === 'shapeshifter' ? 0 : null,
    play: {
      ...c.play,
      feed: 0,
      counters: countersWith(c.play.counters),
      loadoutMax: slug === 'reanimated' ? 1 : MAX_LOADOUT
    }
  }
}
