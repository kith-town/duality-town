/**
 * The Features page: what the class, the subclass, the heritage and a transformation give, a block
 * to each, then the campaign's own rules and the bonuses set by hand. A feature that is only a
 * number the sheet has counted already needs no block: they share a line, and a note has the rule.
 */

import { Fragment, type ReactNode } from 'react'
import { cap } from '../lib/words'
import { abilities, addsOnly, counterFor } from './abilities'
import { Block, isLong } from './Block'
import { BonusBox } from './BonusBox'
import { classExtra } from './ClassFeatures'
import { countedHere } from './ClassResource'
import { MAX_LOADOUT } from './character'
import { type Page, pageOf } from './data'
import type { Desk } from './desk'
import { Md } from './marks'
import { Note } from './Note'
import { AllyExperiences } from './PartyPane'
import { Uses } from './Rest'
import { hasRulesPanel, RulesPanel } from './RulesPanel'
import { usesOf } from './rests'
import { Answers, CounterMarks } from './SheetCards'
import { href, updateCharacter } from './store'

/** What gives a character features, and how its blocks look. */
type Source = {
  list: { name: string; text: string }[]
  /** Who the features belong to, as uses and counters are keyed: "class", "subclass:Foundation". */
  owner: string
  /** Its name, at the end of each block's first line. */
  from: string
  /** What sort of feature it gives, for the note and for paper. */
  kind: string
  color?: string
  page?: Page | undefined
  href: string
  /** What a feature tracks or does that is kept elsewhere (Vampire's Feed). */
  extra: (name: string) => ReactNode
}

function sourcesOf(desk: Desk): Source[] {
  const { d, party, own } = desk
  const { cls, subclass, multi, community, transformation } = d
  const extra = (name: string) => classExtra(name, desk)
  const domain = (name: string | undefined) => (name ? { color: `var(--domain-${name})` } : {})
  // Mixed Ancestry: each feature says which ancestry it came from.
  const mixed = d.ancestries.length > 1
  const shown = d.ancestries.filter((_, k) => !d.skinDeepAside || k !== d.skinDeepAside.index)
  return [
    ...(cls
      ? [
          {
            list: cls.classFeatures,
            owner: 'class',
            from: cls.name,
            kind: 'Class feature',
            ...domain(cls.domains[0]),
            page: pageOf(cls),
            href: `/classes/${cls.slug}/`,
            extra
          }
        ]
      : []),
    ...(subclass
      ? d.subclassCards.map(card => ({
          list: card.features,
          owner: `subclass:${card.stage}`,
          from: subclass.name,
          kind: `${card.stage} feature`,
          ...domain(cls?.domains[0]),
          page: pageOf(subclass),
          href: `/subclasses/${subclass.slug}/`,
          extra
        }))
      : []),
    ...(multi
      ? [
          {
            list: multi.cls.classFeatures,
            owner: 'multi-class',
            from: multi.cls.name,
            kind: 'Multiclass feature',
            ...domain(multi.domain),
            page: pageOf(multi.cls),
            href: `/classes/${multi.cls.slug}/`,
            extra
          },
          {
            list: multi.subclass.foundation,
            owner: 'multi-subclass',
            from: multi.subclass.name,
            kind: 'Foundation feature',
            ...domain(multi.domain),
            page: pageOf(multi.subclass),
            href: `/subclasses/${multi.subclass.slug}/`,
            extra
          }
        ]
      : []),
    ...d.ancestryFeatures.flatMap((f, i) => {
      const from = mixed ? shown[i] : d.ancestries[0]
      return from
        ? [
            {
              list: [f],
              owner: 'ancestry',
              from: from.name,
              kind: 'Ancestry feature',
              page: from.page,
              href: `/ancestries/${from.slug}/`,
              extra
            }
          ]
        : []
    }),
    ...(community
      ? [
          {
            list: community.features,
            owner: 'community',
            from: community.name,
            kind: 'Community feature',
            page: community.source.page,
            href: `/communities/${community.slug}/`,
            extra: (name: string) =>
              name === 'Found Family' ? (
                <AllyExperiences party={party} readOnly={!own} />
              ) : (
                extra(name)
              )
          }
        ]
      : []),
    ...(transformation
      ? [
          {
            list: transformation.features,
            owner: 'transformation',
            from: transformation.name,
            kind: 'Transformation feature',
            page: transformation.source.page,
            href: `/transformations/${transformation.slug}/`,
            extra
          }
        ]
      : [])
  ]
}

export function FeaturesPane({ desk }: { desk: Desk }) {
  const { c, d, play, quiet, deal, readOnly, own } = desk
  const held = sourcesOf(desk).flatMap(source =>
    abilities(source.list).map(a => {
      const key = `${source.owner}:${a.name}`
      const counter = countedHere(a.name) ? null : counterFor(a, deal.x)
      const more = source.extra(a.name)
      const tracks = !!counter || usesOf(key, a.text).length > 0 || !!more
      const where = tracks || !addsOnly(a.text) ? undefined : deal.counted.get(a.name)
      return { source, a, key, counter, more, tracks, where }
    })
  )
  const block = ({ source, a, key, counter, more, tracks, where }: (typeof held)[number]) => (
    <Block
      key={key}
      name={a.name}
      {...(source.color ? { color: source.color } : {})}
      {...(where ? { className: 'print-only' } : {})}
      from={source.from}
      paper={source.kind}
      note={
        <>
          <p>
            {source.kind} of {source.from}.
          </p>
          {a.asides.map(t => (
            <Md key={t.name} text={`**${t.name}:** ${t.text}`} />
          ))}
        </>
      }
      page={source.page}
      href={source.href}
      long={isLong(a.text)}
      foot={
        tracks && (
          <>
            {counter && (
              <CounterMarks
                counter={counter}
                value={deal.counters[key]}
                onChange={n => deal.setCounter(key, n)}
              />
            )}
            {more}
            <Uses owner={key} text={a.text} {...deal.uses} />
          </>
        )
      }
    >
      <Md text={a.text} />
    </Block>
  )
  const counted = held.filter(h => h.where)
  const { transformation, skinDeepAside } = d
  return (
    <fieldset className="ro-lock pane-body" disabled={readOnly}>
      {/* On screen the page's tab says it: there it is only for a screen reader. */}
      <h2 className="print-only">Features</h2>
      <h2 className="sr-only screen-only">Features</h2>
      {skinDeepAside && (
        <p className="says">
          <b>Only Skin Deep:</b> {skinDeepAside.feature.name} is set aside.{' '}
          <button
            type="button"
            className="lnk"
            onClick={() => updateCharacter(c.id, x => ({ ...x, skinDeep: skinDeepAside.index }))}
          >
            Use it instead (downtime move)
          </button>{' '}
          {own && (
            <a className="lnk" href={href.build(c.id, 'ancestry')}>
              Change shape
            </a>
          )}
        </p>
      )}
      {d.multi && (
        <p className="says">
          Multiclass: {d.multi.cls.name}, {cap(d.multi.domain)} cards to level{' '}
          {Math.ceil(d.level / 2)}.
        </p>
      )}
      {transformation?.slug === 'reanimated' && (
        <p className="says">
          Loadout limit {d.loadoutMax} of {MAX_LOADOUT}.{' '}
          <button
            type="button"
            className="lnk"
            disabled={d.loadoutMax >= MAX_LOADOUT}
            onClick={() => quiet({ loadoutMax: d.loadoutMax + 1 })}
          >
            Raise by one (downtime move)
          </button>
        </p>
      )}
      <div className="blocks">
        {held.map(block)}
        {transformation && (
          <Block
            name="Questions"
            from={transformation.name}
            long
            foot={
              own && (
                <a className="lnk" href={href.build(c.id, 'transformation')}>
                  Answer them
                </a>
              )
            }
          >
            <Answers questions={transformation.questions} answers={c.transformationAnswers} all />
          </Block>
        )}
      </div>
      {counted.length > 0 && (
        <div className="counted">
          <b>Already counted.</b>{' '}
          {counted.map(({ source, a, key, where }, i) => (
            <Fragment key={key}>
              {i > 0 && ', '}
              <Note
                title={a.name}
                text={
                  <>
                    <Md text={a.text} />
                    <p>
                      {source.kind} of {source.from}.
                    </p>
                  </>
                }
                page={source.page}
                href={source.href}
              >
                {a.name}
              </Note>{' '}
              ({where})
            </Fragment>
          ))}
        </div>
      )}
      {held.length === 0 && (
        <p className="says">Class and heritage features appear here as you choose them.</p>
      )}
      {hasRulesPanel(c) && <RulesPanel c={c} d={d} play={play} quiet={quiet} rolls={desk.rolls} />}
      <BonusBox desk={desk} />
    </fieldset>
  )
}
