/**
 * Every reply is one Components V2 container, built here from plain data so the
 * commands stay pure and testable. This file alone knows Discord's wire shape and
 * enforces its limits.
 */

import { familyCredit } from '@srdtown/bot'
import {
  type APIActionRowComponent,
  type APIButtonComponent,
  type APIComponentInContainer,
  type APIContainerComponent,
  ButtonStyle,
  ComponentType,
  MessageFlags,
} from 'discord-api-types/v10'

/** A button: an action the bot answers (`customId`) or a link out (`url`). */
export type Button =
  | { label: string; customId: string; primary?: boolean }
  | { label: string; url: string }

export type Block =
  | { kind: 'text'; content: string }
  | { kind: 'separator' }
  /** Text with one button, or a picture, beside it. */
  | { kind: 'section'; content: string; button: Button }
  | { kind: 'section'; content: string; thumbnail: string }
  | { kind: 'buttons'; buttons: Button[] }

export type Card = { accent: number; blocks: Block[] }

/** What the bot sends: a message's body, for a response or a follow-up. */
export type Message = {
  flags: number
  components: [APIContainerComponent]
  allowed_mentions: { parse: [] }
}

/** Components V2 caps the text of a whole message; leave room for the furniture. */
export const TEXT_LIMIT = 3800
/** Discord's caps on a button: label, custom id, and buttons in a row. */
const LABEL_MAX = 80
const CUSTOM_ID_MAX = 100
const ROW_MAX = 5

/** The site's palette (apps/web/src/styles/global.css), as Discord's accent integers. */
export const ACCENT = {
  plum: 0x2e2147,
  gold: 0xe8c36a,
  hope: 0xe8c36a,
  fear: 0x4a2f7a,
  error: 0x8c939e,
} as const

export const DOMAIN_ACCENT: Record<string, number> = {
  arcana: 0x7b4fd6,
  blade: 0xc4372f,
  bone: 0x8c939e,
  codex: 0x2f6fd0,
  dread: 0x2e2147,
  grace: 0xd6479a,
  midnight: 0x4a4f78,
  sage: 0x3f9b58,
  splendor: 0xd9a520,
  valor: 0xe0782a,
}

/** Cut `text` to `max` characters on a line or word, with an ellipsis. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max - 1)
  const at = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf(' '))
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).trimEnd()}…`
}

function textLength(card: Card): number {
  let n = 0
  for (const b of card.blocks) if (b.kind === 'text' || b.kind === 'section') n += b.content.length
  return n
}

/**
 * Fit a card under the text limit by cutting its longest text block: the body
 * of an entry, never its title or fine print.
 */
export function fit(card: Card): Card {
  const over = textLength(card) - TEXT_LIMIT
  if (over <= 0) return card
  let longest = -1
  for (const [i, b] of card.blocks.entries()) {
    const best = card.blocks[longest]
    if (b.kind === 'text' && (best?.kind !== 'text' || b.content.length > best.content.length))
      longest = i
  }
  const target = card.blocks[longest]
  if (target?.kind !== 'text') return card
  const blocks = [...card.blocks]
  blocks[longest] = {
    kind: 'text',
    content: truncate(target.content, Math.max(40, target.content.length - over)),
  }
  return { ...card, blocks }
}

function button(b: Button): APIButtonComponent | null {
  const label = b.label.slice(0, LABEL_MAX)
  if ('url' in b) return { type: ComponentType.Button, style: ButtonStyle.Link, label, url: b.url }
  if (b.customId.length > CUSTOM_ID_MAX) return null
  return {
    type: ComponentType.Button,
    style: b.primary ? ButtonStyle.Primary : ButtonStyle.Secondary,
    label,
    custom_id: b.customId,
  }
}

function component(b: Block): APIComponentInContainer[] {
  switch (b.kind) {
    case 'text':
      return [{ type: ComponentType.TextDisplay, content: b.content }]
    case 'separator':
      return [{ type: ComponentType.Separator, divider: true, spacing: 1 }]
    case 'section': {
      if ('thumbnail' in b)
        return [
          {
            type: ComponentType.Section,
            components: [{ type: ComponentType.TextDisplay, content: b.content }],
            accessory: { type: ComponentType.Thumbnail, media: { url: b.thumbnail } },
          },
        ]
      const accessory = button(b.button)
      if (!accessory) return [{ type: ComponentType.TextDisplay, content: b.content }]
      return [
        {
          type: ComponentType.Section,
          components: [{ type: ComponentType.TextDisplay, content: b.content }],
          accessory,
        },
      ]
    }
    case 'buttons': {
      const buttons = b.buttons
        .map(button)
        .filter((x): x is APIButtonComponent => x !== null)
        .slice(0, ROW_MAX)
      if (buttons.length === 0) return []
      const row: APIActionRowComponent<APIButtonComponent> = {
        type: ComponentType.ActionRow,
        components: buttons,
      }
      return [row]
    }
  }
}

/** The card as a message: Components V2, ephemeral when asked, mentioning nobody. */
export function message(card: Card, ephemeral = false): Message {
  const fitted = fit(card)
  return {
    flags: MessageFlags.IsComponentsV2 | (ephemeral ? MessageFlags.Ephemeral : 0),
    components: [
      {
        type: ComponentType.Container,
        accent_color: fitted.accent,
        components: fitted.blocks.flatMap(component),
      },
    ],
    allowed_mentions: { parse: [] },
  }
}

/** The fine print every card with SRD text carries (DPCGL; project branding rules). */
export const FINE_PRINT = 'Daggerheart™ Compatible. Terms at Daggerheart.com.'

/**
 * The credit every roll carries, as the card's last line: the JRVS.works
 * family's line (`familyCredit`, shared by every family bot), crediting
 * RANDSUM for the dice and JRVS.works.
 */
export const ROLL_ATTRIBUTION = `-# ${familyCredit()}`

/** The footer block every roll card ends with, below its buttons. */
export const ROLL_FOOTER: Block = { kind: 'text', content: ROLL_ATTRIBUTION }

// ---- Shared pieces: every card is a title, a meta line, a body, and a footer ----------------

/** A card's title: the name, then one small line saying what it is. */
export const title = (name: string, meta: (string | null | false | undefined)[]) =>
  [`## ${name}`, ...(meta.some(Boolean) ? [`-# ${meta.filter(Boolean).join(' · ')}`] : [])].join(
    '\n',
  )

/** `**Evasion** 10 · **Hit Points** 5`: labelled numbers on one line. */
export const stats = (pairs: [string, string | number | null | undefined][]) =>
  pairs
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `**${k}** ${v}`)
    .join(' · ')

/** A die as it landed: a chip, as Discord draws inline code. */
export const die = (n: number | string) => `\`${n}\``

/** A track the way the sheet draws it: `■■□□□ 2/5`. */
export function track(marked: number, total: number, on = '■', off = '□'): string {
  const n = Math.max(0, Math.min(total, marked))
  return `${on.repeat(n)}${off.repeat(Math.max(0, total - n))} ${marked}/${total}`
}

export const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`)

/** The fine print under SRD text: its page, the licence line, then the family credit (JRVS.works). */
export const sourceLine = (s: { book: string; page: number }) =>
  `-# ${s.book} p.${s.page} · ${FINE_PRINT} · ${familyCredit({ dice: false })}`

/** A short card for a denial or an error: always ephemeral. */
export function notice(title: string, text: string): Message {
  return message(
    {
      accent: ACCENT.error,
      blocks: [{ kind: 'text', content: `### ${title}\n${text}` }],
    },
    true,
  )
}
