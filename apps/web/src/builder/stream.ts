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
import { vellumUrl } from 'kithtown'
import { type Character, derive } from './character'
import { conditionsOf } from './classPools'

/**
 * Whether the sheet offers Show on stream. Off while links to Vellum are
 * hidden (Jrvs, 16 Dec 2026); set it to true to bring the button back.
 */
export const SHOW_ON_STREAM = false

/** The schema version of {@link StreamCharacter}: Vellum's character v1. */
const STREAM_CHARACTER_VERSION = 1

/** The most Hope a Daggerheart character holds (SRD), and so the most Vellum draws. */
const STREAM_MAX_HOPE = 6

/** The conditions every Daggerheart character can have (SRD: Hidden, Restrained, Vulnerable). */
const STREAM_CONDITIONS = ['hidden', 'restrained', 'vulnerable'] as const
type StreamCondition = (typeof STREAM_CONDITIONS)[number]

/**
 * A character as Vellum reads it from `?c=`: its version 1 schema. Vellum owns
 * the schema and migrates old versions; this is the shape a site writes.
 * Tracks are the indices of their marked slots: HP 2 of 6 is `hp: [0, 1]`
 * with `slotCounts.hp: 6`.
 */
export type StreamCharacter = {
  readonly version: typeof STREAM_CHARACTER_VERSION
  readonly system: 'daggerheart'
  readonly identity: {
    readonly name: string
    readonly class: string
    readonly ancestry: string
    readonly subclass?: string
    readonly community?: string
    readonly level?: number
  }
  readonly stats: {
    readonly hope: number
    readonly hp: readonly number[]
    readonly stress: readonly number[]
    readonly armorSlots: readonly number[]
  }
  readonly slotCounts: { readonly hp: number; readonly stress: number; readonly armorSlots: number }
  readonly thresholds?: { readonly major: number; readonly severe: number }
  readonly conditions: {
    readonly core: Readonly<Record<StreamCondition, boolean>>
    readonly feature: Readonly<Record<string, boolean>>
  }
  readonly featureConditions: readonly string[]
}

/** A track as a sheet holds it: how many slots, how many marked. */
type StreamTrack = { readonly marked: number; readonly slots: number }

/** What a sheet knows, in the words a sheet uses, for {@link streamCharacter}. */
type StreamCharacterInput = {
  readonly name: string
  readonly class: string
  readonly ancestry: string
  readonly subclass?: string | undefined
  readonly community?: string | undefined
  readonly level?: number | undefined
  readonly hope: number
  readonly hp: StreamTrack
  readonly stress: StreamTrack
  readonly armor: StreamTrack
  readonly thresholds?: { readonly major: number; readonly severe: number } | undefined
  /** Conditions the character has now, by name, any case: `Vulnerable`. Others are ignored. */
  readonly conditions?: readonly string[] | undefined
}

/** A whole number from 0 to `max`; 0 when it is not a number. */
function count(value: number, max: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(Math.round(value), max)) : 0
}

/** The first `marked` slots of a track, filled from the left as Vellum fills them. */
function marks(track: StreamTrack): { slots: number; marked: number[] } {
  const slots = count(track.slots, 99)
  return { slots, marked: Array.from({ length: count(track.marked, slots) }, (_, i) => i) }
}

/**
 * A sheet's character as Vellum's {@link StreamCharacter}. Vellum needs a
 * name, class and ancestry: an empty one is sent as `Unknown` so the link
 * still opens.
 */
export function streamCharacter(input: StreamCharacterInput): StreamCharacter {
  const named = (text: string) => text.trim() || 'Unknown'
  const hp = marks(input.hp)
  const stress = marks(input.stress)
  const armor = marks(input.armor)
  const has = new Set((input.conditions ?? []).map(c => c.trim().toLowerCase()))
  const core = Object.fromEntries(STREAM_CONDITIONS.map(id => [id, has.has(id)])) as Record<
    StreamCondition,
    boolean
  >
  const optional = (text: string | undefined) => (text?.trim() ? text.trim() : undefined)
  const subclass = optional(input.subclass)
  const community = optional(input.community)
  return {
    version: STREAM_CHARACTER_VERSION,
    system: 'daggerheart',
    identity: {
      name: named(input.name),
      class: named(input.class),
      ancestry: named(input.ancestry),
      ...(subclass ? { subclass } : {}),
      ...(community ? { community } : {}),
      ...(input.level !== undefined ? { level: count(input.level, 10) } : {})
    },
    stats: {
      hope: count(input.hope, STREAM_MAX_HOPE),
      hp: hp.marked,
      stress: stress.marked,
      armorSlots: armor.marked
    },
    slotCounts: { hp: hp.slots, stress: stress.slots, armorSlots: armor.slots },
    ...(input.thresholds
      ? {
          thresholds: {
            major: count(input.thresholds.major, 999),
            severe: count(input.thresholds.severe, 999)
          }
        }
      : {}),
    conditions: { core, feature: {} },
    featureConditions: []
  }
}

/** This character as Vellum reads it: names, level, tracks, thresholds, conditions. */
export function toStream(c: Character): StreamCharacter {
  const d = derive(c)
  const hpSlots = d.hp?.value ?? 0
  const stressSlots = d.stress.value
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
    conditions: conditionsOf(c, d)
  })
}

/** The Vellum link that opens this character. */
export function streamUrl(c: Character): string {
  return vellumUrl(toStream(c))
}
