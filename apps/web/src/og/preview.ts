/**
 * What a link preview image says about a page: a kind line, the name, a short text and a few
 * stats. Pure, so it is tested without drawing anything (`render.ts` draws it).
 *
 * Every word comes from the SRD data the page itself shows. The image is drawn in the site's own
 * style, never the printed cards' (DPCGL §1.5), and carries the compatibility line.
 */
import type { CollectionName, Entity } from 'daggerheart-reference'
import { cap, sectionOf, TIER_LEVELS } from '../lib/collections'

export type PreviewKind = CollectionName | 'rules'

export interface Preview {
  /** The small line above the name: "Arcana Spell · Level 1", "Tier 1 Solo". */
  kicker: string
  title: string
  /** Plain text, already shortened to fit. */
  body: string
  stats: { label: string; value: string }[]
  /** A domain's colour and icon, when the page has one. */
  domain?: string
}

/** The site-wide image, for pages that are not one entity. */
export const SITE_PREVIEW: Preview = {
  kicker: 'Daggerheart™ Compatible',
  title: 'Duality.town',
  body: 'An unofficial rules reference, character builder and campaign tools, built on the Daggerheart System Reference Document 2.0.',
  stats: [],
}

/**
 * The image on a campaign invite link (`src/server/invitePage.ts`). The campaign's name is in the
 * preview's title and text, which the Worker writes per invite; the image is drawn once, at build.
 */
export const INVITE_PREVIEW: Preview = {
  kicker: 'Campaign invite',
  title: 'Join the campaign',
  body: 'Your GM invited you to play. Sign in with Discord, bring a character from the Builder, and follow the party, Fear and countdowns as they change.',
  stats: [],
}

/** The served path of a page's preview image. */
export function ogPath(kind: PreviewKind | 'site' | 'invite', slug?: string): string {
  if (kind === 'site') return '/og/site.png'
  if (kind === 'invite') return '/og/invite.png'
  return `/og/${kind}/${slug}.png`
}

/** SRD Markdown to one line of plain text: no emphasis, headings, list marks or table rows. */
export function plain(md: string): string {
  return md
    .split('\n')
    .filter((line) => !/^\s*(\||#{1,6}\s)/.test(line))
    .join(' ')
    .replace(/<[^>]+>/g, '')
    .replace(/[*_]+/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Shortened at a word to at most `max` characters, with an ellipsis when cut. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–—-]+$/, '')}…`
}

const BODY_MAX = 260
const th = (n: number | null) => (n === null ? '—' : String(n))

export function previewOf(kind: PreviewKind, entity: unknown): Preview {
  const e = entity as { name: string }
  const is = <C extends CollectionName>(c: C) => (kind === c ? (entity as Entity<C>) : undefined)
  const out = (
    p: Omit<Preview, 'title' | 'body' | 'stats'> & { body: string; stats?: Preview['stats'] },
  ) => ({
    title: e.name,
    stats: [],
    ...p,
    body: clip(plain(p.body), BODY_MAX),
  })

  if (kind === 'rules') {
    const r = entity as Entity<'rules'>
    return out({ kicker: r.chapter === r.name ? 'Rules' : `Rules · ${r.chapter}`, body: r.body })
  }
  const card = is('domain-cards')
  if (card)
    return out({
      kicker: `${cap(card.domain)} ${cap(card.type)} · Level ${card.level}`,
      body: card.text,
      stats: [{ label: 'Recall Cost', value: String(card.recallCost) }],
      domain: card.domain,
    })
  const adv = is('adversaries')
  if (adv)
    return out({
      kicker: `Tier ${adv.tier} ${adv.type} · ${TIER_LEVELS[adv.tier]}`,
      body: adv.description,
      stats: [
        { label: 'Difficulty', value: String(adv.difficulty) },
        { label: 'Thresholds', value: `${th(adv.thresholds.major)}/${th(adv.thresholds.severe)}` },
        { label: 'HP', value: String(adv.hp ?? '—') },
        { label: 'Stress', value: String(adv.stress ?? '—') },
        { label: 'ATK', value: adv.attack.modifier },
      ],
    })
  const env = is('environments')
  if (env)
    return out({
      kicker: `Tier ${env.tier} ${env.type} Environment`,
      body: `${env.description} Impulses: ${env.impulses}.`,
      stats: [{ label: 'Difficulty', value: String(env.difficulty) }],
    })
  const cls = is('classes')
  if (cls)
    return out({
      kicker: `Class · ${cls.domains.map(cap).join(' & ')}`,
      body: cls.description,
      stats: [
        { label: 'Evasion', value: String(cls.startingEvasion) },
        { label: 'Hit Points', value: String(cls.startingHitPoints) },
      ],
    })
  const sub = is('subclasses')
  if (sub)
    return out({
      kicker: `${cap(sub.class)} Subclass${sub.spellcastTrait ? ` · Spellcast ${cap(sub.spellcastTrait)}` : ''}`,
      body: sub.description,
    })
  const domain = is('domains')
  if (domain) return out({ kicker: 'Domain', body: domain.description, domain: domain.slug })
  const beast = is('beastforms')
  if (beast)
    return out({
      kicker: `Tier ${beast.tier} Beastform`,
      body: [beast.examples, ...beast.features.map((f) => `${f.name}: ${f.text}`)].join('. '),
      stats: [
        ...(beast.traitBonus
          ? [{ label: cap(beast.traitBonus.trait), value: `+${beast.traitBonus.bonus}` }]
          : []),
        ...(beast.evasionBonus !== undefined
          ? [{ label: 'Evasion', value: `+${beast.evasionBonus}` }]
          : []),
        ...(beast.attack
          ? [{ label: 'Attack', value: `${beast.attack.range} ${beast.attack.damage}` }]
          : []),
      ],
    })
  const weapon = is('weapons')
  if (weapon)
    return out({
      kicker: `Tier ${weapon.tier} ${cap(weapon.slot)} Weapon`,
      body: weapon.feature ? `${weapon.feature.name}: ${weapon.feature.text}` : weapon.burden,
      stats: [
        { label: 'Trait', value: cap(weapon.trait) },
        { label: 'Range', value: weapon.range },
        {
          label: 'Damage',
          value: `${weapon.damage.dice} ${weapon.damage.type === 'magic' ? 'mag' : 'phy'}`,
        },
        { label: 'Burden', value: weapon.burden },
      ],
    })
  const armor = is('armor')
  if (armor)
    return out({
      kicker: `Tier ${armor.tier} Armor`,
      body: armor.feature ? `${armor.feature.name}: ${armor.feature.text}` : 'No feature.',
      stats: [
        { label: 'Thresholds', value: `${armor.thresholds.major}/${armor.thresholds.severe}` },
        { label: 'Armor Score', value: String(armor.baseScore) },
      ],
    })
  const loot = is('items') ?? is('consumables')
  if (loot)
    return out({
      kicker: `${sectionOf(kind as CollectionName).title.replace(/s$/, '')} · Roll ${loot.roll}`,
      body: loot.text,
    })
  const heritage = is('ancestries') ?? is('communities') ?? is('transformations')
  if (heritage)
    return out({
      kicker: sectionOf(kind as CollectionName)
        .title.replace(/ies$/, 'y')
        .replace(/s$/, ''),
      body: heritage.description,
    })
  return out({ kicker: sectionOf(kind as CollectionName).title, body: '' })
}
