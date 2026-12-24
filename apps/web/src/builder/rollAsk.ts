import type { CardDice } from './cardDice'
import type { Trait } from './character'

/** What a place on the sheet asks the tray to roll. */
export type RollAsk = {
  /** "Agility", "Longsword attack", "Spellcast: Book of Ava". */
  label: string
  /** What the tray calls it, when the log's name for it says more: "Longsword". */
  name?: string
  /** How far it reaches: "Very Far". */
  range?: string
  /** Under the label: what it is for, or the sum behind a trait. */
  about?: string
  /** What the sheet adds, part by part. Empty for a bare roll. */
  parts: { label: string; value: number }[]
  /** Traits to choose one from, when the roll does not name its trait: Brawler's Strike. */
  traits?: Trait[]
  /** An attack's damage: rolled after the attack, on request. */
  damage?: {
    notation: string
    type: string
    /** The dice when it is dealt as magic, for a weapon that can deal either and differs. */
    magic?: string
    /** The weapon rolls one more damage die and discards the lowest: "Powerful", "Massive". */
    extra?: string
    /** A Melee attack, which can start a combo strike. */
    melee?: boolean
  }
  /** Experiences to offer in place of the character's own: a companion's. */
  experiences?: { index: number; name: string; value: number }[]
  /** The Experience it was asked from, added from the start. */
  experience?: number
  /** Opens as a reaction roll: no Hope, no Fear. */
  reaction?: boolean
  /** The dice a domain card's text asks for, rolled one by one. */
  dice?: CardDice[]
  /** Only those dice: the card asks for no Duality roll. */
  only?: boolean
  /** Those dice are paid for in Favor: one for each die, or one for the lot. */
  favor?: 'each' | 'once'
  /** A combo strike on its own, for an attack rolled elsewhere. */
  combo?: boolean
  /** The sheet can't say what it is for, so it may be an attack: a trait's roll. */
  open?: boolean
  /** The roll costs a Focus: Focus Cannon. */
  focus?: boolean
  /** The limited use those dice spend: "once per rest". */
  use?: string
  /** The form this roll ends, by its counter's key: Howling Rampage drops Wolf Form. */
  ends?: string
  /** Damage that is not a damage roll of an attack: a rampage's. */
  apart?: boolean
}
