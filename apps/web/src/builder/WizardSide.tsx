/**
 * The dark half of the wizard: who is being made, the numbers their choices add up to so far, and
 * the steps, each with what was chosen on it. Nothing is gated: any step opens at any time.
 */
import { type ReactNode, type RefObject, useState } from 'react'
import { useMedia } from '../lib/useMedia'
import { cap } from '../lib/words'
import { classLine } from './callName'
import {
  type Character,
  type Derived,
  POTIONS,
  REQUIRED_STEPS,
  stepsDone,
  TRAIT_POOL,
  TRAITS,
  UNARMORED
} from './character'
import { find } from './data'
import { Face } from './Face'
import { Figure, PageName } from './Halves'
import { LevelsNote } from './StillToChoose'
import { signed } from './stats'
import { href } from './store'
import { traitsLeft } from './traitSpread'
import { NARROW } from './useStep'
import { DamageRail } from './Vitals'
import type { Change } from './wizardFrame'
import { noOffhand, OPTIONAL, PAGE_LABEL, type Page, pageDone } from './wizardPages'

/** The SRD's six steps, some of several pages under one name, and Story, which is not one of them. */
const STEPS: { group?: string; pages: Page[] }[] = [
  { pages: ['class'] },
  { group: 'Heritage', pages: ['ancestry', 'community', 'transformation'] },
  { pages: ['traits'] },
  { group: 'Gear', pages: ['primary', 'secondary', 'armor'] },
  { pages: ['experiences'] },
  { pages: ['cards'] },
  { pages: ['story'] }
]

/** What was chosen on a page, in as few words as say it. */
export function summary(page: Page, c: Character, d: Derived): string {
  const list = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(', ')
  switch (page) {
    case 'class':
      return classLine(d)
    case 'ancestry':
      return d.ancestryName
    case 'community':
      return d.community?.name ?? ''
    case 'transformation':
      return d.transformation?.name ?? ''
    case 'traits': {
      const left = traitsLeft(c).length
      if (left === TRAIT_POOL.length) return ''
      if (left) return `${left} left to give`
      const best = TRAITS.find(t => c.traits[t] === Math.max(...TRAIT_POOL))
      return best ? `${signed(c.traits[best] ?? 0)} ${cap(best)}` : 'Assigned'
    }
    case 'primary':
      return d.primary?.name ?? ''
    case 'secondary':
      return d.secondary?.name ?? (noOffhand(c) ? 'Hands full' : '')
    case 'armor':
      return list(
        d.armor?.name ?? (c.armor === UNARMORED && 'Unarmored'),
        c.potion && POTIONS[c.potion]
      )
    case 'experiences':
      return list(...c.experiences.map(e => e.trim()))
    case 'cards':
      return list(...c.cards.map(s => find.card(s)?.name))
    case 'story': {
      const n = [...c.background, ...c.connections].filter(a => (a ?? '').trim()).length
      return n ? `${n} answered` : ''
    }
  }
}

/** The character's name and pronouns: beside their picture, and on a phone on Story too. */
export function NameBoxes({ c, set }: { c: Character; set: Change }) {
  return (
    <>
      <label className="wz-field">
        Name
        <input
          className="wz-name"
          value={c.name}
          aria-label="Character name"
          onChange={e => set(x => ({ ...x, name: e.target.value }))}
        />
      </label>
      <label className="wz-field">
        Pronouns
        <input
          className="wz-pronouns"
          value={c.pronouns}
          onChange={e => set(x => ({ ...x, pronouns: e.target.value }))}
        />
      </label>
    </>
  )
}

/** The top of the dark half on a phone, in one line: the name and the numbers wait under it. */
export function PhoneWho({
  back,
  title,
  line,
  after,
  children
}: {
  back: { href: string; label: string }
  title: string
  /** Under the title. */
  line: ReactNode
  /** At the end of its line. */
  after?: ReactNode
  /** What pressing the title opens. */
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <header className="wz-top">
        <a className="ph-back" href={back.href}>
          <span aria-hidden="true">‹</span>
          <span className="sr-only">Back to {back.label}</span>
        </a>
        <div>
          <h1>
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
              <span>{title}</span>
            </button>
          </h1>
          {line}
        </div>
        {after}
      </header>
      {open && <div className="wz-more">{children}</div>}
    </>
  )
}

export function WizardSide({
  c,
  d,
  set,
  page,
  steps
}: {
  c: Character
  d: Derived
  set: Change
  page: Page
  /** The list of steps, for the wizard to bring back into view on a phone. */
  steps: RefObject<HTMLElement | null>
}) {
  // One count everywhere (the character list, the sheet, here): the SRD's six steps, Story left out.
  const done = stepsDone(c)
  const all = REQUIRED_STEPS.length
  const armored = !!d.armor || c.armor === UNARMORED
  const phone = useMedia(NARROW)
  const title = done === all ? 'Edit character' : 'New character'
  const count = `${done} of ${all} steps done`
  const finish = (
    <a className={done === all ? 'btn' : 'btn ghost'} href={href.sheet(c.id)}>
      Done
    </a>
  )
  const who = (
    <div className="wz-who">
      <Face c={c} />
      <NameBoxes c={c} set={set} />
    </div>
  )
  const numbers = (
    <>
      <ul className="wz-nums" aria-label="Your numbers so far">
        <Figure
          name="Evasion"
          stat={d.evasion}
          text="Evasion represents a character’s ability to avoid attacks and other unwanted effects."
        />
        <Figure
          name="Armor"
          stat={armored ? d.armorScore : null}
          text="When you take damage, you can mark one Armor Slot to reduce the severity of the damage by one threshold."
        />
        <Figure name="Hit Points" stat={d.hp} />
        <Figure name="Stress" stat={d.stress} />
      </ul>
      <DamageRail c={c} d={d} unset={!armored} />
    </>
  )
  return (
    <>
      {phone ? (
        <>
          <PhoneWho
            back={{ href: href.roster, label: 'All characters' }}
            title={c.name.trim() || title}
            line={<p className="wz-progress">{count}</p>}
            after={finish}
          >
            {who}
            {d.cls && numbers}
          </PhoneWho>
          <LevelsNote c={c} />
        </>
      ) : (
        <>
          <PageName back={{ href: href.roster, label: 'All characters' }} title={title}>
            <p className="wz-progress">{count}</p>
            {finish}
          </PageName>
          {who}
          <LevelsNote c={c} />
          {numbers}
        </>
      )}
      <nav className="wz-rail" aria-label="Creation steps" ref={steps}>
        <ol>
          {STEPS.map(({ group, pages }, i) => {
            const whole = pages.every(p => OPTIONAL.includes(p) || pageDone(p, c))
            return (
              <li
                key={pages[0]}
                data-done={(i < all && whole) || undefined}
                data-group={group ? '' : undefined}
              >
                <span className="wz-rail-n">
                  {i < all && i + 1}
                  {i < all && whole && <span className="sr-only"> done</span>}
                </span>
                {group && <span className="wz-rail-group">{group}</span>}
                {pages.map(p => {
                  const said = summary(p, c, d)
                  return (
                    <a
                      key={p}
                      href={href.build(c.id, p)}
                      aria-current={p === page ? 'step' : undefined}
                    >
                      <span>{PAGE_LABEL[p]}</span>{' '}
                      {said ? (
                        <span className="wz-rail-sum">{said}</span>
                      ) : (
                        OPTIONAL.includes(p) && <span className="wz-rail-sum opt">Optional</span>
                      )}
                    </a>
                  )
                })}
              </li>
            )
          })}
        </ol>
      </nav>
    </>
  )
}
