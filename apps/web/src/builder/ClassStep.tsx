/** The wizard's first step: a class, and one of its subclasses. */

import { isPlaytest } from 'daggerheart-reference/playtest'
import { type CSSProperties, useContext, useState } from 'react'
import { an } from '../lib/collections'
import { cap } from '../lib/words'
import { type Character, setClass, setSubclass, TRAITS } from './character'
import { CLASS_LINE } from './classLines'
import { CLASSES, DOMAIN_GLOSS, find, pageOf, SUBCLASSES } from './data'
import { FeatureBlocks, Figures } from './EntryParts'
import { keptFields } from './featurePicks'
import { Matrix, type Row } from './Matrix'
import { DomainIcon, Md } from './marks'
import { KeptHere } from './PickControls'
import { Playtest } from './Playtest'
import { tint } from './tint'
import { usePeek } from './usePeek'
import { type Entry, Frame, PageFrame, type StepProps } from './wizardFrame'

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** What a change of class takes with it, in words. */
function classCost(before: Character, after: Character): string | null {
  if (before.class === after.class || !before.class) return null
  const answers = [...before.background, ...before.connections].filter(a => (a ?? '').trim()).length
  const lost = [
    before.levels.length > 0 && plural(before.levels.length, 'level'),
    before.cards.length > after.cards.length &&
      plural(before.cards.length - after.cards.length, 'domain card'),
    before.classItem !== null && 'the class item',
    answers > 0 && plural(answers, 'story answer')
  ].filter(Boolean)
  const fitted = after.primary !== null || TRAITS.some(t => after.traits[t] !== null)
  if (!lost.length && !fitted) return null
  return [
    `Now ${find.class(after.class)?.name}.`,
    lost.length > 0 && `Left behind with the old class: ${lost.join(', ')}.`,
    fitted && 'Check your traits and weapon.'
  ]
    .filter(Boolean)
    .join(' ')
}

const subclassesOf = (slug: string) => SUBCLASSES.filter(s => s.class === slug)

export function ClassStep({ c, d, set }: StepProps) {
  const f = useContext(Frame)
  const pk = usePeek()
  const [asking, setAsking] = useState<string | null>(null)
  const cls = find.class(pk.peek)
  /** Take a class, and with it a subclass when one was pressed. */
  const take = (slug: string, subclass?: string) => {
    if (c.levels.length > 0 && c.class !== slug && asking !== slug) return setAsking(slug)
    setAsking(null)
    f?.act(x => {
      const next = setClass(x, slug)
      return subclass && next.subclass !== subclass ? setSubclass(next, subclass) : next
    }, classCost)
  }
  const rows: Row[] = CLASSES.map(k => ({
    id: k.slug,
    state: c.class === k.slug ? (c.subclass ? 'on' : 'part') : undefined,
    onPick: () => pk.now(k.slug),
    cells: [
      <>
        {k.name} {isPlaytest(k) && <Playtest />}
        <small>{CLASS_LINE[k.slug]}</small>
      </>,
      <span className="mx-domains">
        {k.domains.map(x => (
          <span key={x} style={{ '--domain': `var(--domain-${x})` } as CSSProperties}>
            <DomainIcon domain={x} /> {cap(x)}
          </span>
        ))}
      </span>,
      k.startingEvasion,
      k.startingHitPoints,
      <span className="mx-subs">
        {subclassesOf(k.slug).map(s => (
          <span key={s.slug} className={c.subclass === s.slug ? 'on' : undefined}>
            {s.name}
          </span>
        ))}
      </span>
    ]
  }))

  const chosen = !!cls && cls.slug === c.class
  const atStake =
    !chosen &&
    !!c.class &&
    (c.cards.length > 0 || c.classItem !== null || c.background.some(a => a?.trim()))
  const falls = !chosen && c.levels.length > 0
  const entry: Entry | undefined = cls && {
    name: cls.name,
    kind: 'Class',
    page: pageOf(cls),
    href: `/classes/${cls.slug}/`,
    chosen,
    choose: chosen
      ? undefined
      : {
          label: asking === cls.slug ? 'Confirm' : `Select ${cls.name}`,
          run: () => take(cls.slug)
        },
    body: (
      <>
        {(falls || atStake) && (
          <p className="notice" role="status">
            {falls &&
              (asking
                ? 'Select again to confirm: every level above 1 and its cards will be lost. '
                : `This character is level ${d.level}. A different class takes them back to level 1. `)}
            {atStake &&
              `Changing class removes your class item, your story answers and any domain card ${an(cls.name)} can’t use. You can undo it.`}
          </p>
        )}
        {isPlaytest(cls) && <Playtest />}
        <p className="wz-about">{cls.description}</p>
        <Figures
          list={[
            ['Evasion', cls.startingEvasion],
            ['Hit Points', cls.startingHitPoints]
          ]}
        />
        <ul className="wz-domains" aria-label="Domains">
          {cls.domains.map(x => (
            <li key={x}>
              <DomainIcon domain={x} />
              <Md inline text={DOMAIN_GLOSS[x] || cap(x)} />
            </li>
          ))}
        </ul>
        <FeatureBlocks
          list={[cls.hopeFeature, ...cls.classFeatures]}
          kind={`${cls.name} feature`}
          color={`var(--domain-${cls.domains[0]})`}
          page={pageOf(cls)}
          href={`/classes/${cls.slug}/`}
        />
        <p className="wz-about">
          <b>Class item:</b> {cls.classItems}.
        </p>
        <h3 className="wz-subs-head">
          Subclass <span className="of">Choose one</span>
        </h3>
        <div className="blocks">
          {subclassesOf(cls.slug).map(s => {
            const on = chosen && c.subclass === s.slug
            return (
              <article key={s.slug} className="blk" {...tint(cls.domains[0])}>
                <header className="blk-head">
                  <h3>
                    <a href={`/subclasses/${s.slug}/`}>{s.name}</a>
                  </h3>
                  <span className="from">
                    {s.spellcastTrait ? `Spellcast ${cap(s.spellcastTrait)}` : 'No Spellcast'}
                  </span>
                </header>
                {s.description && <p className="says">{s.description}</p>}
                {s.foundation.map(a => (
                  <div key={a.name}>
                    <h4>{a.name}</h4>
                    <Md text={a.text} />
                    {on && keptFields(a.name) && <KeptHere name={a.name} c={c} set={set} />}
                  </div>
                ))}
                <footer className="blk-foot">
                  <button
                    type="button"
                    className="mini"
                    aria-pressed={on}
                    onClick={() => take(cls.slug, s.slug)}
                  >
                    {on ? 'Selected ✓' : `Select ${s.name}`}
                  </button>
                </footer>
              </article>
            )
          })}
        </div>
      </>
    )
  }
  return (
    <PageFrame
      title="Class and subclass"
      rule="Your class sets your domains, Evasion and Hit Points."
      peek={pk}
      entry={entry}
    >
      <Matrix
        label="Classes"
        className="mx-class"
        name="Class"
        tpl="minmax(0, 1fr) 6.3rem 3.6rem 4.5rem 11.7rem"
        cols={[
          { head: 'Domains', kind: 'tag' },
          { head: 'Evasion', kind: 'num', label: 'Evasion' },
          { head: 'Hit Points', kind: 'num', label: 'Hit Points' },
          { head: 'Subclasses', kind: 'tag' }
        ]}
        rows={rows}
        peek={pk}
      />
    </PageFrame>
  )
}
