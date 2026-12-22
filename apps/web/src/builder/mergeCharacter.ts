import { merge3 } from '../lib/merge3'
import { type Character, clampPlay } from './character'

/**
 * Two devices' edits of one character. What a choice starts over comes with it,
 * from the device that chose: a class (`setClass`), a transformation
 * (`setTransformation`). The marks are held to what the result can carry.
 */
export function mergeCharacter(base: Character, later: Character, earlier: Character): Character {
  let c = merge3(base, later, earlier)
  if (later.class !== earlier.class) {
    const from = later.class === base.class ? earlier : later
    const { subclass, cards, levels, classItem, background, connections, primary } = from
    c = {
      ...c,
      ...{
        class: from.class,
        subclass,
        cards,
        levels,
        classItem,
        background,
        connections,
        primary
      },
      play: { ...c.play, vault: from.play.vault }
    }
  }
  if (later.transformation !== earlier.transformation) {
    const from = later.transformation === base.transformation ? earlier : later
    const { transformation, transformationAnswers, skinDeep } = from
    const { feed, loadoutMax } = from.play
    c = {
      ...c,
      ...{ transformation, transformationAnswers, skinDeep },
      play: { ...c.play, feed, loadoutMax }
    }
  }
  return clampPlay(c)
}
