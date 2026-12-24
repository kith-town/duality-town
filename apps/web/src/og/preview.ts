/**
 * What a link preview image says about a page: a kind line, the name, a short text and a few
 * stats. Pure, so it is tested without drawing anything (`render.ts` draws it).
 *
 * Every word comes from the SRD data the page itself shows. The image is drawn in the site's own
 * style, never the printed cards' (DPCGL §1.5), and carries the compatibility line.
 */
import type { CollectionName, Entity } from 'daggerheart-reference'
import { cap, SECTIONS, sectionOf, TIER_LEVELS } from '../lib/collections'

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
  /** An entry's tier, on the image's seal. */
  tier?: number
}

/** The site-wide image, for pages that are not one entity. */
export const SITE_PREVIEW: Preview = {
  kicker: 'Daggerheart™ Compatible',
  title: 'Duality.town',
  body: 'An unofficial rules reference, with a character builder and campaigns, built on the Daggerheart System Reference Document 2.0.',
  stats: []
}

/**
 * The image on a campaign invite link (`src/server/invitePage.ts`). The campaign's name is in the
 * preview's title and text, which the Worker writes per invite; the image is drawn once, at build.
 */
export const INVITE_PREVIEW: Preview = {
  kicker: 'Campaign invite',
  title: 'Join the campaign',
  body: 'Your GM invited you to play. Sign in, bring a character from the Builder, and follow the party, Fear and countdowns as they change.',
  stats: []
}

/** A character's link with no artwork (`src/server/characterPage.ts`): one per class, drawn at build. */
export function characterPreview(cls?: Entity<'classes'>): Preview {
  if (!cls)
    return {
      kicker: 'Character sheet',
      title: 'A character',
      body: 'A read-only Daggerheart™ Compatible character sheet: traits, cards, Hope, Hit Points and Stress as its player marks them.',
      stats: []
    }
  return {
    kicker: `Character sheet · ${cls.domains.map(cap).join(' & ')}`,
    title: `A ${cls.name}`,
    body: `A read-only sheet for a ${cls.name}, as its player plays it: traits, ${cls.domains.map(cap).join(' and ')} cards, Hope, Hit Points and Stress.`,
    stats: [],
    domain: cls.domains[0]
  }
}

/** A campaign's table link (`src/server/tablePage.ts`). Its name is in the link's title. */
export const CAMPAIGN_PREVIEW: Preview = {
  kicker: 'Campaign',
  title: 'At the table',
  body: 'A Daggerheart™ Compatible campaign on Duality.town: the party, Fear and countdowns, live as the GM changes them.',
  stats: []
}

/** A collection's list page. */
export function listPreview(
  section: { title: string; blurb: string },
  count: number,
  domain?: string
): Preview {
  return {
    kicker: 'SRD 2.0 · Reference',
    title: section.title,
    body: `${section.blurb}. Every entry in the Daggerheart System Reference Document 2.0, searchable and linkable.`,
    stats: [{ label: 'Entries', value: String(count) }],
    ...(domain ? { domain } : {})
  }
}

/** A changelog page comparing two SRD editions. */
export function changelogPreview(from: string, to: string, changed: number): Preview {
  return {
    kicker: 'Rules changes',
    title: `SRD ${from} to ${to}`,
    body: `Every entry that changed between SRD ${from} and SRD ${to}, field by field.`,
    stats: [{ label: 'Entries changed', value: String(changed) }]
  }
}

/** The site's own pages, each with its own image (`ogPath('page', name)`). */
export const PAGE_PREVIEWS = {
  home: {
    kicker: 'Daggerheart™ Compatible',
    title: 'Rules reference and character builder',
    body: 'The whole Daggerheart System Reference Document 2.0, searchable, with a character builder, live campaigns and a Discord bot.',
    stats: []
  },
  rules: {
    kicker: 'SRD 2.0 · Rules',
    title: 'The rules',
    body: 'Every chapter of the System Reference Document 2.0, from making a character to running the game, with section links.',
    stats: []
  },
  build: {
    kicker: 'Character builder',
    title: 'Build and play a character',
    body: 'Make a Daggerheart™ Compatible character step by step, then play from its sheet: roll the Duality Dice, mark Hope, Stress and Hit Points, rest and level up.',
    stats: []
  },
  campaigns: {
    kicker: 'Campaigns',
    title: 'Run a campaign',
    body: 'Party, Fear, countdowns, NPCs, sessions and an encounter builder on the SRD’s Battle Points. Your players join with a link and bring their characters.',
    stats: []
  },
  changelog: {
    kicker: 'Rules changes',
    title: 'SRD editions and errata',
    body: 'Each SRD edition this site is built from, the official errata it folds in, and every entry the errata corrected.',
    stats: []
  },
  bot: {
    kicker: 'Discord bot',
    title: '/duality on Discord',
    body: 'Roll the Duality Dice, roll loot, look up anything in the SRD and play from your sheet, without leaving Discord.',
    stats: []
  },
  'bot-privacy': {
    kicker: 'Discord bot',
    title: 'Bot privacy policy',
    body: 'What the /duality bot keeps, why, and how to have it forgotten.',
    stats: []
  },
  'bot-terms': {
    kicker: 'Discord bot',
    title: 'Bot terms of service',
    body: 'The terms for adding and using the /duality bot.',
    stats: []
  },
  api: {
    kicker: 'Dataset API',
    title: 'The SRD as JSON',
    body: 'Every SRD collection as static, versioned JSON with a JSON Schema for each: the same data the site renders.',
    stats: []
  },
  downloads: {
    kicker: 'Downloads',
    title: 'Official downloads',
    body: 'Free official PDFs for printing: the SRD, character sheets, cards and more, on daggerheart.com.',
    stats: []
  },
  'how-to-use': {
    kicker: 'How to use',
    title: 'How to use Duality.town',
    body: 'Short pages on looking up a rule, making a character, joining a campaign and running one.',
    stats: []
  },
  about: {
    kicker: 'About',
    title: 'About Duality.town',
    body: 'An unofficial, Daggerheart™ Compatible rules reference built on the SRD 2.0, and who made it.',
    stats: []
  },
  license: {
    kicker: 'License',
    title: 'License and credits',
    body: 'Duality.town reproduces Public Game Content from the Daggerheart SRD 2.0 under the Darrington Press Community Gaming License.',
    stats: []
  },
  privacy: {
    kicker: 'Privacy',
    title: 'Privacy',
    body: 'What Duality.town keeps when you sign in, what it never collects, and how to delete it.',
    stats: []
  },
  'not-found': {
    kicker: 'Duality.town',
    title: 'Page not found',
    body: 'There is no page at this address. Search the SRD, or start from the reference.',
    stats: []
  },
  offline: {
    kicker: 'Duality.town',
    title: 'You’re offline',
    body: 'The pages you have opened before still work offline. Reconnect for the rest.',
    stats: []
  }
} satisfies Record<string, Preview>

export type PageName = keyof typeof PAGE_PREVIEWS

/** The served path of a page's preview image. */
export function ogPath(kind: 'site' | 'invite' | 'campaign'): string
export function ogPath(kind: 'character', slug?: string): string
export function ogPath(kind: 'page', slug: PageName): string
export function ogPath(kind: 'list' | 'changelog' | PreviewKind, slug: string): string
export function ogPath(kind: string, slug?: string): string {
  if (kind === 'site' || kind === 'invite' || kind === 'campaign') return `/og/${kind}.png`
  if (kind === 'character' && !slug) return '/og/character.png'
  return `/og/${kind}/${slug}.png`
}

const PAGE_AT: Record<string, PageName> = {
  '': 'home',
  rules: 'rules',
  build: 'build',
  campaigns: 'campaigns',
  changelog: 'changelog',
  bot: 'bot',
  'bot/privacy': 'bot-privacy',
  'bot/terms': 'bot-terms',
  api: 'api',
  downloads: 'downloads',
  about: 'about',
  license: 'license',
  privacy: 'privacy',
  '404': 'not-found',
  offline: 'offline',
  'how-to-use': 'how-to-use'
}

/**
 * The preview image for a page that does not pass its own (`Base.astro`), from its path: a site
 * page's, a collection list's or an edition diff's, else the site's. A versioned path
 * (`/2.0/weapons/`) is read as its unversioned page.
 */
export function pageOgPath(pathname: string): string {
  const path = pathname
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.html$/, '')
    .replace(/^\d+\.\d+[a-z0-9.]*(?:\/|$)/, '')
  const page = PAGE_AT[path]
  if (page) return ogPath('page', page)
  if (SECTIONS.some(s => s.collection === path)) return ogPath('list', path)
  if (path.startsWith('how-to-use/')) return ogPath('page', 'how-to-use')
  const pair = /^changelog\/([0-9][\w.]*-to-[0-9][\w.]*)$/.exec(path)
  if (pair) return ogPath('changelog', pair[1] as string)
  return ogPath('site')
}

/** SRD Markdown to one line of plain text: no emphasis, headings, list marks or table rows. */
export function plain(md: string): string {
  return md
    .split('\n')
    .filter(line => !/^\s*(\||#{1,6}\s)/.test(line))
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
    p: Omit<Preview, 'title' | 'body' | 'stats'> & { body: string; stats?: Preview['stats'] }
  ) => ({
    title: e.name,
    stats: [],
    ...p,
    body: clip(plain(p.body), BODY_MAX)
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
      domain: card.domain
    })
  const adv = is('adversaries')
  if (adv)
    return out({
      tier: adv.tier,
      kicker: `Tier ${adv.tier} ${adv.type} · ${TIER_LEVELS[adv.tier]}`,
      body: adv.description,
      stats: [
        { label: 'Difficulty', value: String(adv.difficulty) },
        { label: 'Thresholds', value: `${th(adv.thresholds.major)}/${th(adv.thresholds.severe)}` },
        { label: 'HP', value: String(adv.hp ?? '—') },
        { label: 'Stress', value: String(adv.stress ?? '—') },
        { label: 'ATK', value: adv.attack.modifier }
      ]
    })
  const env = is('environments')
  if (env)
    return out({
      tier: env.tier,
      kicker: `Tier ${env.tier} ${env.type} Environment`,
      body: `${env.description} Impulses: ${env.impulses}.`,
      stats: [{ label: 'Difficulty', value: String(env.difficulty) }]
    })
  const cls = is('classes')
  if (cls)
    return out({
      kicker: `Class · ${cls.domains.map(cap).join(' & ')}`,
      body: cls.description,
      stats: [
        { label: 'Evasion', value: String(cls.startingEvasion) },
        { label: 'Hit Points', value: String(cls.startingHitPoints) }
      ]
    })
  const sub = is('subclasses')
  if (sub)
    return out({
      kicker: `${cap(sub.class)} Subclass${sub.spellcastTrait ? ` · Spellcast ${cap(sub.spellcastTrait)}` : ''}`,
      body: sub.description
    })
  const domain = is('domains')
  if (domain) return out({ kicker: 'Domain', body: domain.description, domain: domain.slug })
  const beast = is('beastforms')
  if (beast)
    return out({
      tier: beast.tier,
      kicker: `Tier ${beast.tier} Beastform`,
      body: [beast.examples, ...beast.features.map(f => `${f.name}: ${f.text}`)].join('. '),
      stats: [
        ...(beast.traitBonus
          ? [{ label: cap(beast.traitBonus.trait), value: `+${beast.traitBonus.bonus}` }]
          : []),
        ...(beast.evasionBonus !== undefined
          ? [{ label: 'Evasion', value: `+${beast.evasionBonus}` }]
          : []),
        ...(beast.attack
          ? [{ label: 'Attack', value: `${beast.attack.range} ${beast.attack.damage}` }]
          : [])
      ]
    })
  const weapon = is('weapons')
  if (weapon)
    return out({
      tier: weapon.tier,
      kicker: `Tier ${weapon.tier} ${cap(weapon.slot)} Weapon`,
      body: weapon.feature ? `${weapon.feature.name}: ${weapon.feature.text}` : weapon.burden,
      stats: [
        { label: 'Trait', value: cap(weapon.trait) },
        { label: 'Range', value: weapon.range },
        {
          label: 'Damage',
          value: `${weapon.damage.dice} ${weapon.damage.type === 'magic' ? 'mag' : 'phy'}`
        },
        { label: 'Burden', value: weapon.burden }
      ]
    })
  const armor = is('armor')
  if (armor)
    return out({
      tier: armor.tier,
      kicker: `Tier ${armor.tier} Armor`,
      body: armor.feature ? `${armor.feature.name}: ${armor.feature.text}` : 'No feature.',
      stats: [
        { label: 'Thresholds', value: `${armor.thresholds.major}/${armor.thresholds.severe}` },
        { label: 'Armor Score', value: String(armor.baseScore) }
      ]
    })
  const loot = is('items') ?? is('consumables')
  if (loot)
    return out({
      kicker: `${sectionOf(kind as CollectionName).title.replace(/s$/, '')} · Roll ${loot.roll}`,
      body: loot.text
    })
  const heritage = is('ancestries') ?? is('communities') ?? is('transformations')
  if (heritage)
    return out({
      kicker: sectionOf(kind as CollectionName)
        .title.replace(/ies$/, 'y')
        .replace(/s$/, ''),
      body: heritage.description
    })
  return out({ kicker: sectionOf(kind as CollectionName).title, body: '' })
}
