/**
 * The stored character as a zod schema: what an exported file holds, what an
 * import is checked against, and the JSON Schema published at
 * `/api/v1/character.schema.json` so other tools can read our sheets.
 *
 * It mirrors the `Character` type in `character.ts`; the type checks at the
 * end of this file fail the build if the two drift apart. A field added to
 * `Character` goes here too, optional, so older files still import.
 */
import { z } from 'zod'
import { RANGES } from '../lib/words'
import { ADVANCEMENT_KINDS, type AdvancementKind } from './advancements'
import { type Character, TRAITS } from './character'
import { MAX_CONTACT_NAME, MAX_CONTACTS, MAX_PICK } from './featurePicks'
import { HAND_STATS, type HandStat, MAX_BONUS, MAX_WHY } from './handBonus'
import {
  DAMAGE_DICE,
  DAMAGE_TYPES,
  HANDS,
  MAX_FEATURE,
  MAX_NAME,
  OWN_HELD,
  WEAPON_TRAITS
} from './homebrew'
import { MAX_PROJECT_NAME, MAX_PROJECT_NOTE, MAX_PROJECTS, MAX_START } from './projects'
import { TRAINING, type TrainingId } from './wilds'

/** `SITE` in `daggerheart-reference/api`, which this browser code cannot import (it hashes with node:crypto). */
const SITE = 'https://duality.town'
export const CHARACTER_SCHEMA_PATH = '/api/v1/character.schema.json'
export const CHARACTER_SCHEMA_URL = `${SITE}${CHARACTER_SCHEMA_PATH}`

const slug = z.string().describe('An SRD slug, as in the data API')
const maybe = slug.nullable()
const trait = z.enum(TRAITS)
const count = z.number().int().min(0)
const picks = z.record(z.string(), z.array(z.string().max(MAX_PICK)))
const score = z.number().int().nullable()

const own = {
  slug: z
    .string()
    .regex(/^own:[\w-]+$/)
    .max(60)
    .describe('"own:" and an id: homebrew has no SRD slug'),
  name: z.string().min(1).max(MAX_NAME),
  tier: z.number().int().min(1).max(4),
  feature: z
    .object({ name: z.string().max(MAX_NAME), text: z.string().max(MAX_FEATURE) })
    .nullable()
}
const homebrew = z
  .object({
    weapons: z
      .array(
        z.object({
          ...own,
          slot: z.enum(['primary', 'secondary']),
          trait: z.enum(WEAPON_TRAITS),
          range: z.enum(RANGES),
          damage: z.object({ dice: z.string().regex(DAMAGE_DICE), type: z.enum(DAMAGE_TYPES) }),
          burden: z.enum(HANDS)
        })
      )
      .max(OWN_HELD),
    armor: z
      .array(
        z.object({
          ...own,
          thresholds: z
            .object({ major: count, severe: count })
            .refine(t => t.severe >= t.major, 'Severe is at least Major'),
          baseScore: count.max(12)
        })
      )
      .max(OWN_HELD)
  })
  .describe("The table's own weapons and armor, in the SRD's shape")

const advancement = z.object({
  kind: z.enum(ADVANCEMENT_KINDS as [AdvancementKind, ...AdvancementKind[]]),
  tier: z.number().int().min(1).max(4),
  traits: z.array(trait).optional(),
  experiences: z.array(count).optional(),
  card: maybe.optional(),
  multiclass: z.object({ class: maybe, domain: maybe, subclass: maybe }).optional()
})

const levelUp = z.object({
  experience: z.string().optional(),
  advancements: z.array(advancement),
  card: maybe,
  exchange: z.object({ out: maybe, in: maybe }).nullable().optional(),
  aside: z.array(z.string()).optional()
})

const training = z.object({
  option: z.enum(Object.keys(TRAINING) as [TrainingId, ...TrainingId[]]),
  experience: count.optional(),
  step: z.enum(['damage', 'range']).optional()
})

const companion = z.object({
  name: z.string(),
  animal: z.string(),
  attack: z.string(),
  damageType: z.enum(['physical', 'magic']),
  experiences: z.array(z.string()),
  stressSlots: count,
  training: z.array(training)
})

const play = z.object({
  hp: count,
  stress: count,
  armor: count,
  hope: count,
  gold: z.object({ handfuls: count, bags: count, chest: count }),
  spent: z.array(z.string()),
  inventory: z
    .array(
      z.object({
        name: z.string().min(1),
        note: z.string().describe("What it is or does, in the player's words"),
        qty: z.number().int().min(1).max(999)
      })
    )
    .describe('Items the player added, beyond the starting gear'),
  vault: z.array(slug),
  notes: z.string(),
  conditions: z.array(z.string()),
  feed: count,
  loadoutMax: count,
  used: z.array(z.string()),
  sessions: z
    .record(z.string(), count)
    .describe('The last session the GM started at each campaign table, by table id'),
  shortRests: count,
  beastform: maybe,
  beastBase: maybe,
  beastTrait: trait.nullable(),
  hybrid: z
    .object({
      forms: z.array(slug),
      advantages: z.array(z.string()),
      features: z.array(z.string()).describe('Each as "<form>:<feature>"')
    })
    .nullable()
    .optional()
    .describe('What a Legendary or Mythic Hybrid is made of'),
  companionStress: count,
  counters: z.record(z.string(), count),
  stance: maybe.optional().describe('The martial stance a Martial Artist is in'),
  picks: picks
    .optional()
    .describe('Choices that end at a rest or a hit, by feature: a mutagen, a Channeled element'),
  contacts: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        name: z.string().min(1).max(MAX_CONTACT_NAME),
        useful: z.string().max(MAX_PICK).describe('How they could be useful'),
        fact: z.string().max(MAX_PICK).describe("The fact chosen from the feature's list")
      })
    )
    .max(MAX_CONTACTS)
    .optional()
    .describe('Who a Syndicate Rogue knows (Well-Connected)'),
  prayer: z
    .array(z.number().int().min(1).max(4))
    .optional()
    .describe("A Seraph's Prayer Dice as they fell, less those spent"),
  scars: z
    .array(z.string())
    .describe('Scars, each a crossed-out Hope slot, as the note of its mark and how it might heal'),
  death: z
    .object({
      line: z.string().optional(),
      hope: count.optional(),
      fear: count.optional(),
      final: z.boolean().optional()
    })
    .nullable()
    .optional()
    .describe('The death move made at the last Hit Point'),
  rules: z
    .record(z.string(), count)
    .describe("What the campaign's rules track: Wither tokens, Credits, Scrap, switches as 0 or 1"),
  ruleText: z.record(z.string(), z.string()).describe('Words a campaign rule asks for'),
  bonuses: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        stat: z.enum(Object.keys(HAND_STATS) as [HandStat, ...HandStat[]]),
        value: z.number().int().min(-MAX_BONUS).max(MAX_BONUS),
        why: z.string().max(MAX_WHY).describe('What it is from; may be empty')
      })
    )
    .default([])
    .describe('Bonuses the player set by hand'),
  projects: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        name: z.string().min(1).max(MAX_PROJECT_NAME),
        note: z.string().max(MAX_PROJECT_NOTE).describe("What it is, in the player's words"),
        start: z.number().int().min(1).max(MAX_START).describe('The countdown the GM set'),
        value: count.describe('What is left of the countdown: the project is done at 0'),
        roll: z
          .boolean()
          .describe('The GM chose an action roll to advance it, rather than 1 each time')
      })
    )
    .max(MAX_PROJECTS)
    .describe('Long-term projects for the Work on a Project downtime move (SRD 2.0 p.52)')
})

const homebrewRule = z.object({
  id: z.string(),
  name: z.string(),
  text: z.string().describe("The GM's own words"),
  scars: z.boolean(),
  trackers: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      kind: z.enum(['counter', 'toggle', 'condition']),
      max: count
    })
  )
})

export const characterSchema = z
  .object({
    id: z.string().min(1),
    version: z.literal(1),
    updatedAt: z.number().describe('Milliseconds since 1970, when it last changed'),
    name: z.string(),
    pronouns: z.string(),
    levels: z.array(levelUp).describe('One entry per level gained: the first is level 2'),
    class: maybe,
    subclass: maybe,
    ancestry: maybe,
    ancestry2: maybe.describe('Mixed Ancestry: where the second feature comes from'),
    community: maybe,
    transformation: maybe,
    transformationAnswers: z.array(z.string()),
    skinDeep: count.nullable(),
    traits: z.object({
      agility: score,
      strength: score,
      finesse: score,
      instinct: score,
      presence: score,
      knowledge: score
    }),
    primary: maybe,
    secondary: maybe,
    carried: z
      .array(slug)
      .optional()
      .describe('Inventory Weapons: up to two carried besides the active ones'),
    armor: maybe,
    homebrew: homebrew.optional(),
    potion: z.enum(['health', 'stamina']).nullable(),
    classItem: count.nullable(),
    experiences: z.tuple([z.string(), z.string()]),
    boostedExperience: count.nullable(),
    cards: z.array(slug),
    description: z.string().optional().describe('What the character looks like'),
    background: z.array(z.string()),
    connections: z.array(z.string()),
    portrait: z
      .union([
        z.object({ kind: z.literal('upload'), key: z.string() }),
        z.object({ kind: z.literal('local') })
      ])
      .nullable(),
    companion: companion.nullable(),
    stances: z
      .array(slug)
      .optional()
      .describe('The martial stances a Martial Artist knows, in the order learned'),
    patron: z
      .object({ name: z.string(), sphere: z.string() })
      .nullable()
      .optional()
      .describe("A Warlock's patron and their sphere of influence"),
    cardChoices: z.object({
      vitality: z.array(z.enum(['stress', 'hp', 'thresholds'])).optional(),
      craft: z.array(count).optional()
    }),
    picks: picks
      .optional()
      .describe('What a feature has the player choose or write down for good, by its name'),
    importNotes: z.array(z.string()).optional(),
    private: z.boolean().optional().describe('Nobody else reads this sheet from its address'),
    campaign: z
      .object({
        id: z.string(),
        table: z.string().nullable(),
        name: z.string(),
        rules: z.object({
          on: z.array(z.string()).describe('SRD campaign rules adopted, as "<ruleset>.<rule>"'),
          homebrew: z.array(homebrewRule)
        })
      })
      .nullable()
      .optional()
      .describe('The campaign this character plays in, and its rules as last seen'),
    play
  })
  .describe(
    'A Duality.town character: the choices made and what has happened at the table. Everything else is derived from the SRD data.'
  )

/** `/api/v1/character.schema.json`. */
export function characterJsonSchema() {
  return {
    ...z.toJSONSchema(characterSchema),
    $id: CHARACTER_SCHEMA_URL,
    title: 'Character (Duality.town)'
  }
}

/* ---- The schema and the type must agree both ways. ---- */
type Parsed = z.infer<typeof characterSchema>
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false
const _agree: Same<Parsed, Character> = true
void _agree
