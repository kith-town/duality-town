/**
 * Print-and-play cards (`/build/c/<id>/cards/`): everything a character holds, as cards to cut out
 * and keep at the table. The dark half says which to print; the light one has them as they will
 * be, in the sheet's own blocks, never the printed game's cards (DPCGL §1.5): the size of a poker
 * card, nine to a page.
 */

import { Fragment, type ReactNode, useState } from 'react'
import { cap } from '../lib/words'
import { inHand } from './Carried'
import { type Character, type Derived, derive } from './character'
import type { DomainCard } from './data'
import { pageOf } from './data'
import { Halves, PageName } from './Halves'
import { Md } from './marks'
import { PrintCard } from './PrintCard'
import type { SheetWeapon } from './stats'
import { href } from './store'
import { attackOf } from './Weapons'

const GROUPS = [
  ['loadout', 'Loadout'],
  ['vault', 'Vault'],
  ['class', 'Class and subclass'],
  ['heritage', 'Heritage'],
  ['gear', 'Weapons and armor']
] as const
type Group = (typeof GROUPS)[number][0]
type Cards = Record<Group, { key: string; card: ReactNode }[]>

export default function PrintCards({ c }: { c: Character }) {
  const [on, setOn] = useState<Record<Group, boolean>>({
    loadout: true,
    vault: false,
    class: true,
    heritage: true,
    gear: true
  })
  const cards = cardsOf(c)
  const shown = GROUPS.flatMap(([g]) => (on[g] ? cards[g] : []))
  return (
    <Halves
      className="pp-page"
      side={
        <>
          <PageName
            back={{ href: href.sheet(c.id), label: 'Back to the sheet' }}
            title="Print-and-play cards"
          >
            <p>{c.name || 'Your character'}’s cards, to cut out.</p>
          </PageName>
          <section className="pp-groups" aria-label="Cards to print">
            <h2>Cards to print</h2>
            <div className="facets">
              {GROUPS.map(([g, label]) =>
                cards[g].length ? (
                  <button
                    key={g}
                    type="button"
                    className="facet"
                    aria-pressed={on[g]}
                    onClick={() => setOn({ ...on, [g]: !on[g] })}
                  >
                    {label} <small>{cards[g].length}</small>
                  </button>
                ) : null
              )}
            </div>
          </section>
          <div className="pp-print">
            <button
              type="button"
              className="btn"
              disabled={!shown.length}
              onClick={() => window.print()}
            >
              Print {shown.length} {shown.length === 1 ? 'card' : 'cards'}
            </button>
            <p className="says">
              Poker-card size (63 × 88 mm), nine to a page. Print at 100% scale, then cut on the
              lines.
            </p>
          </div>
        </>
      }
    >
      <div className="light-in">
        <div className="pp-sheet">
          {shown.map(x => (
            <Fragment key={x.key}>{x.card}</Fragment>
          ))}
        </div>
        {!shown.length && <p className="says">Choose what to print.</p>}
      </div>
    </Halves>
  )
}

const domainColor = (domain: string | undefined) =>
  domain ? { color: `var(--domain-${domain})` } : {}

/** Each feature with its rules. A tip is for whoever builds the character, not for the table. */
function Rules({ list }: { list: { name: string; text: string }[] }) {
  return list
    .filter(f => f.name !== 'Tip')
    .map(f => <Md key={f.name} text={`**${f.name}:** ${f.text}`} />)
}

/** Everything the character holds, by what it is printed with. */
function cardsOf(c: Character): Cards {
  const d = derive(c)
  const { cls, subclass, multi, ancestries, community, transformation } = d
  const carried = (c.carried ?? []).map(slug => inHand(c, slug))
  return {
    loadout: d.loadout.map(k => domainCard(k, 'card')),
    vault: d.vault.map(k => domainCard(k, 'vault')),
    class: [
      ...(cls
        ? [
            {
              key: 'class',
              card: (
                <PrintCard
                  name={cls.name}
                  sort={`Class, ${cls.domains.map(cap).join(' and ')}`}
                  {...domainColor(cls.domains[0])}
                  domains={cls.domains}
                  page={pageOf(cls)}
                >
                  <Rules list={cls.classFeatures} />
                </PrintCard>
              )
            },
            {
              key: 'hope',
              card: (
                <PrintCard
                  name={cls.hopeFeature.name}
                  sort={`${cls.name} Hope feature`}
                  color="var(--gold)"
                  page={pageOf(cls)}
                >
                  <Md text={cls.hopeFeature.text} />
                </PrintCard>
              )
            }
          ]
        : []),
      ...(subclass
        ? d.subclassCards.map(sc => ({
            key: `subclass:${sc.stage}`,
            card: (
              <PrintCard
                name={subclass.name}
                sort={
                  subclass.spellcastTrait && sc.stage === 'Foundation'
                    ? `Subclass foundation, Spellcast ${cap(subclass.spellcastTrait)}`
                    : `Subclass ${sc.stage.toLowerCase()}`
                }
                {...domainColor(cls?.domains[0])}
                page={pageOf(subclass)}
              >
                <Rules list={sc.features} />
              </PrintCard>
            )
          }))
        : []),
      ...(multi
        ? [
            {
              key: 'multi-class',
              card: (
                <PrintCard
                  name={multi.cls.name}
                  sort={`Multiclass, ${cap(multi.domain)}`}
                  {...domainColor(multi.domain)}
                  domains={[multi.domain]}
                  page={pageOf(multi.cls)}
                >
                  <Rules list={multi.cls.classFeatures} />
                </PrintCard>
              )
            },
            {
              key: 'multi-subclass',
              card: (
                <PrintCard
                  name={multi.subclass.name}
                  sort="Multiclass subclass foundation"
                  {...domainColor(multi.domain)}
                  page={pageOf(multi.subclass)}
                >
                  <Rules list={multi.subclass.foundation} />
                </PrintCard>
              )
            }
          ]
        : [])
    ],
    heritage: [
      ...(d.ancestryFeatures.length
        ? [
            {
              key: 'ancestry',
              card: (
                <PrintCard
                  name={ancestries.map(a => a.name).join(' / ')}
                  sort={ancestries.length > 1 ? 'Mixed Ancestry' : 'Ancestry'}
                  page={ancestries[0]?.page}
                >
                  <Rules list={d.ancestryFeatures} />
                </PrintCard>
              )
            }
          ]
        : []),
      ...(community
        ? [
            {
              key: 'community',
              card: (
                <PrintCard name={community.name} sort="Community" page={community.source.page}>
                  <Rules list={community.features} />
                </PrintCard>
              )
            }
          ]
        : []),
      ...(transformation
        ? [
            {
              key: 'transformation',
              card: (
                <PrintCard
                  name={transformation.name}
                  sort="Transformation"
                  page={transformation.source.page}
                >
                  <Rules list={transformation.features} />
                </PrintCard>
              )
            }
          ]
        : [])
    ],
    gear: [
      ...(d.primary ? [weaponCard('primary', 'primary', d.primary, d)] : []),
      ...(d.secondary ? [weaponCard('secondary', 'secondary', d.secondary, d)] : []),
      ...carried.flatMap(({ w, d: held }, i) =>
        w ? [weaponCard(`carried-${i}`, 'carried', w, held)] : []
      ),
      ...(d.armor
        ? [
            {
              key: 'armor',
              card: (
                <PrintCard
                  name={d.armor.name}
                  sort={`Tier ${d.armor.tier} armor`}
                  figure={{ num: d.armor.baseScore, name: 'Armor Score' }}
                  page={d.armor.source.page || undefined}
                >
                  <p>
                    Base thresholds{' '}
                    <b>
                      {d.armor.thresholds.major} / {d.armor.thresholds.severe}
                    </b>
                    .
                  </p>
                  {d.armor.feature && <Rules list={[d.armor.feature]} />}
                </PrintCard>
              )
            }
          ]
        : [])
    ]
  }
}

const domainCard = (k: DomainCard, deck: string) => ({
  key: `${deck}:${k.slug}`,
  card: (
    <PrintCard
      name={k.name}
      sort={`Level ${k.level} ${cap(k.domain)} ${k.type}`}
      {...domainColor(k.domain)}
      domains={[k.domain]}
      figure={{ num: k.recallCost, name: 'Recall' }}
      page={pageOf(k)}
    >
      <Md text={k.text} />
    </PrintCard>
  )
})

function weaponCard(key: string, slot: string, w: SheetWeapon, d: Derived) {
  const { words } = attackOf(w, d)
  return {
    key,
    card: (
      <PrintCard
        name={w.name}
        sort={`Tier ${w.tier} ${slot} weapon`}
        figure={{ num: w.damage, name: `${w.type} damage` }}
        page={w.page}
      >
        <p>
          {w.burden && `${cap(w.burden.toLowerCase())}. `}Attack with <b>{words}</b> at{' '}
          <b>{w.range}</b> range.
        </p>
        {w.feature && <Rules list={[w.feature]} />}
        {w.notes.map(n => (
          <Md key={n.name} text={`**${n.name}** (from your secondary)**:** ${n.text}`} />
        ))}
      </PrintCard>
    )
  }
}
