/**
 * Show on stream: the link that opens this character in Vellum
 * (vellumhud.com), the HUD a player lays over their webcam in OBS.
 *
 * The character travels whole in the link's `?c=`, in the kit's link code
 * (`vellumUrl` in `kithtown`). Vellum reads it in the browser and keeps it
 * there, storing nothing on a server and calling no one: it stays network-free.
 * The address itself still reaches vellumhud.com's host when it loads. The link is a snapshot;
 * marks changed here after it is opened do not follow it.
 */
import { type StreamCharacter, streamCharacter, vellumUrl } from 'kithtown'
import { type Character, derive } from './character'

/**
 * Whether the sheet offers Show on stream. Off while links to Vellum are
 * hidden (Jrvs, 16 Dec 2026); set it to true to bring the button back.
 */
export const SHOW_ON_STREAM = false

/** This character as Vellum reads it: names, level, tracks, thresholds, conditions. */
export function toStream(c: Character): StreamCharacter {
  const d = derive(c)
  const hpSlots = d.hp?.value ?? 0
  const stressSlots = d.stress.value
  // The last Stress makes you Vulnerable until one is cleared (SRD p.40), as the sheet shows.
  const stressFull = stressSlots > 0 && c.play.stress >= stressSlots
  return streamCharacter({
    name: c.name,
    class: d.cls?.name ?? '',
    ancestry: d.ancestryName,
    subclass: d.subclass?.name,
    community: d.community?.name,
    level: d.level,
    hope: Math.min(c.play.hope, d.hopeMax),
    hp: { marked: c.play.hp, slots: hpSlots },
    stress: { marked: c.play.stress, slots: stressSlots },
    armor: { marked: c.play.armor, slots: d.armorScore.value },
    thresholds: { major: d.major.value, severe: d.severe.value },
    conditions: stressFull ? [...c.play.conditions, 'Vulnerable'] : c.play.conditions,
  })
}

/** The Vellum link that opens this character. */
export function streamUrl(c: Character): string {
  return vellumUrl(toStream(c))
}
