/**
 * Print-and-play cards (`/build/c/<id>/cards/`): everything a character holds, as
 * cards to cut out and keep at the table. Each is drawn in the site's own
 * card frame (the sheet's), never the printed game's (DPCGL §1.5), at the
 * size of a poker card, nine to a page with cut lines. A card with a lot of
 * text is drawn smaller until it fits.
 */

import { Button } from 'kithtown/ui/react/button'
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { inHand } from './Carried'
import { type Character, derive } from './character'
import { ArmorSlot, WeaponSlot } from './Gear'
import { cap, HandCard, Md, PlayCard } from './marks'
import { Features } from './SheetCards'
import { href } from './store'

const GROUPS = [
  ['loadout', 'Loadout'],
  ['vault', 'Vault'],
  ['class', 'Class and subclass'],
  ['heritage', 'Heritage'],
  ['gear', 'Weapons and armor']
] as const
type Group = (typeof GROUPS)[number][0]

/** The largest and smallest a card's contents are drawn, as a share of the sheet's size. */
const LARGEST = 0.95
const SMALLEST = 0.42

export default function PrintCards({ c }: { c: Character }) {
  const d = derive(c)
  const [on, setOn] = useState<Record<Group, boolean>>({
    loadout: true,
    vault: false,
    class: true,
    heritage: true,
    gear: true
  })
  const cards: { key: string; group: Group; node: ReactNode }[] = []
  const add = (group: Group, key: string, node: ReactNode) => cards.push({ key, group, node })

  for (const k of d.loadout) add('loadout', `card:${k.slug}`, <HandCard card={k} />)
  for (const k of d.vault) add('vault', `vault:${k.slug}`, <HandCard card={k} />)
  if (d.cls) {
    add(
      'class',
      'class',
      <PlayCard
        color={`var(--domain-${d.cls.domains[0]})`}
        color2={`var(--domain-${d.cls.domains[1] ?? d.cls.domains[0]})`}
        icons={d.cls.domains}
        name={d.cls.name}
        type={`Class · ${d.cls.domains.map(cap).join(' and ')}`}
        page={d.cls.source.page}
      >
        <Features list={d.cls.classFeatures} />
      </PlayCard>
    )
    add(
      'class',
      'hope',
      <PlayCard
        color="var(--kind-hope)"
        glyph="hope"
        name={d.cls.hopeFeature.name}
        type={`Hope Feature · ${d.cls.name}`}
        page={d.cls.source.page}
      >
        <Md text={d.cls.hopeFeature.text} />
      </PlayCard>
    )
  }
  if (d.subclass)
    for (const [i, sc] of d.subclassCards.entries())
      add(
        'class',
        `subclass:${sc.stage}`,
        <PlayCard
          color={`var(--domain-${d.cls?.domains[0]})`}
          color2={`var(--domain-${d.cls?.domains[1] ?? d.cls?.domains[0]})`}
          banner={{ label: 'Stage', value: 'I'.repeat(i + 1) }}
          name={d.subclass?.name}
          type={`Subclass · ${sc.stage}`}
          badge={
            d.subclass?.spellcastTrait && sc.stage === 'Foundation'
              ? `Spellcast ${cap(d.subclass.spellcastTrait)}`
              : undefined
          }
          page={d.subclass?.source.page}
        >
          <Features list={sc.features} />
        </PlayCard>
      )
  if (d.multi) {
    add(
      'class',
      'multi-class',
      <PlayCard
        color={`var(--domain-${d.multi.domain})`}
        icons={[d.multi.domain]}
        name={d.multi.cls.name}
        type={`Multiclass · ${cap(d.multi.domain)}`}
        page={d.multi.cls.source.page}
      >
        <Features list={d.multi.cls.classFeatures} />
      </PlayCard>
    )
    add(
      'class',
      'multi-subclass',
      <PlayCard
        color={`var(--domain-${d.multi.domain})`}
        banner={{ label: 'Stage', value: 'I' }}
        name={d.multi.subclass.name}
        type="Multiclass subclass · Foundation"
        page={d.multi.subclass.source.page}
      >
        <Features list={d.multi.subclass.foundation} />
      </PlayCard>
    )
  }
  if (d.ancestryFeatures.length)
    add(
      'heritage',
      'ancestry',
      <PlayCard
        color="var(--kind-heritage)"
        glyph="ancestry"
        name={d.ancestries.map(a => a.name).join(' / ')}
        type={d.ancestries.length > 1 ? 'Mixed Ancestry' : 'Ancestry'}
        page={d.ancestries[0]?.page}
      >
        <Features list={d.ancestryFeatures} />
      </PlayCard>
    )
  if (d.community)
    add(
      'heritage',
      'community',
      <PlayCard
        color="var(--kind-heritage)"
        glyph="community"
        name={d.community.name}
        type="Community"
        page={d.community.source.page}
      >
        <Features list={d.community.features} />
      </PlayCard>
    )
  if (d.transformation)
    add(
      'heritage',
      'transformation',
      <PlayCard
        color="var(--kind-heritage)"
        glyph="transformation"
        name={d.transformation.name}
        type="Transformation"
        page={d.transformation.source.page}
      >
        <Features list={d.transformation.features} />
      </PlayCard>
    )
  if (d.primary) add('gear', 'primary', <WeaponSlot slot="Primary" w={d.primary} d={d} />)
  if (d.secondary) add('gear', 'secondary', <WeaponSlot slot="Secondary" w={d.secondary} d={d} />)
  for (const [i, slug] of (c.carried ?? []).entries()) {
    const { w, d: held } = inHand(c, slug)
    if (w) add('gear', `carried-${i}`, <WeaponSlot slot="Carried" w={w} d={held} />)
  }
  if (d.armor) add('gear', 'armor', <ArmorSlot d={d} />)

  const shown = cards.filter(x => on[x.group])
  const counts = Object.fromEntries(
    GROUPS.map(([g]) => [g, cards.filter(x => x.group === g).length])
  ) as Record<Group, number>

  return (
    <div className="pp-page">
      <div className="pp-bar">
        <a className="back" href={href.sheet(c.id)} aria-label="Back to the sheet">
          ‹
        </a>
        <h1>
          Print-and-play cards <small>{c.name || 'Unnamed'}</small>
        </h1>
        <fieldset className="pp-groups">
          <legend className="sr-only">Cards to print</legend>
          {GROUPS.map(([g, label]) =>
            counts[g] ? (
              <label key={g}>
                <input
                  type="checkbox"
                  checked={on[g]}
                  onChange={e => setOn({ ...on, [g]: e.target.checked })}
                />
                {label} <small>{counts[g]}</small>
              </label>
            ) : null
          )}
        </fieldset>
        <Button native>
          <button type="button" className="btn" onClick={() => window.print()}>
            Print {shown.length} {shown.length === 1 ? 'card' : 'cards'}
          </button>
        </Button>
        <p className="hint">
          Poker-card size (63 × 88 mm), nine to a page. Print at 100% scale, then cut on the lines.
        </p>
      </div>
      <div className="pp-sheet">
        {shown.map(x => (
          <Fitted key={x.key}>{x.node}</Fitted>
        ))}
      </div>
    </div>
  )
}

/** One card in its cut box, drawn as large as still fits. */
function Fitted({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    let s = LARGEST
    el.style.setProperty('--s', String(s))
    while (s > SMALLEST && el.scrollHeight > el.clientHeight + 1) {
      s = Math.round((s - 0.02) * 100) / 100
      el.style.setProperty('--s', String(s))
    }
  })
  return (
    <div className="pp">
      <div className="pp-card" ref={box}>
        {children}
        <p className="compat-mark">Daggerheart™ Compatible. Terms at Daggerheart.com.</p>
      </div>
    </div>
  )
}
