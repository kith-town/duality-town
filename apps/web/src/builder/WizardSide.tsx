/**
 * The dark half of the wizard: who is being made, the numbers their choices add up to so far, and
 * the steps, each with what was chosen on it. Nothing is gated: any step opens at any time.
 */
import type { RefObject } from 'react'
import {
  type Character,
  type Derived,
  REQUIRED_STEPS,
  stepsDone,
  TRAIT_POOL,
  TRAITS,
  UNARMORED
} from './character'
import { find } from './data'
import { Face } from './Face'
import { PageName } from './Halves'
import { cap, working } from './marks'
import { Note } from './Note'
import { LevelsNote } from './StillToChoose'
import { type Stat, signed } from './stats'
import { href } from './store'
import { traitsLeft } from './traitSpread'
import { DamageRail } from './Vitals'
import type { Change } from './wizardFrame'
import { noOffhand, OPTIONAL, PAGE_LABEL, type Page, pageDone } from './wizardPages'

/** The SRD's six steps, some split into pages, and Story, which is not one of them. */
const STEPS: Page[][] = [
  ['class'],
  ['ancestry', 'community', 'transformation'],
  ['traits'],
  ['primary', 'secondary', 'armor'],
  ['experiences'],
  ['cards'],
  ['story']
]

/** What was chosen on a page, in as few words as say it. */
export function summary(page: Page, c: Character, d: Derived): string {
  const list = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(', ')
  switch (page) {
    case 'class':
      return list(d.cls?.name, d.subclass?.name)
    case 'ancestry':
      return d.ancestryName
    case 'community':
      return d.community?.name ?? ''
    case 'transformation':
      return d.transformation?.name ?? ''
    case 'traits': {
      const left = traitsLeft(c).length
      if (left === TRAIT_POOL.length) return ''
      if (left) return `${left} left to assign`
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
        c.potion && `${c.potion} potion`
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
  return (
    <>
      <PageName
        back={{ href: href.roster, label: 'All characters' }}
        title={done === all ? 'Edit character' : 'New character'}
      >
        <p className="wz-progress">
          {done}/{all} steps done
        </p>
        <a className={done === all ? 'btn' : 'btn ghost'} href={href.sheet(c.id)}>
          Done
        </a>
      </PageName>
      <div className="wz-who">
        <Face c={c} />
        <input
          className="wz-name"
          value={c.name}
          placeholder="Name"
          aria-label="Character name"
          onChange={e => set(x => ({ ...x, name: e.target.value }))}
        />
        <input
          className="wz-pronouns"
          value={c.pronouns}
          placeholder="Pronouns"
          aria-label="Pronouns"
          onChange={e => set(x => ({ ...x, pronouns: e.target.value }))}
        />
      </div>
      <LevelsNote c={c} />
      <ul className="wz-nums" aria-label="Your numbers so far">
        <Figure name="Evasion" stat={d.evasion} text="What an attack must roll to hit you." />
        <Figure
          name="Armor"
          stat={armored ? d.armorScore : null}
          text="How many Armor Slots you have. Mark one when you take damage to mark one Hit Point fewer."
        />
        <Figure name="Hit Points" stat={d.hp} text="Damage marks these." />
        <Figure name="Stress" stat={d.stress} text="What effort and strain mark." />
      </ul>
      <DamageRail c={c} d={d} unset={!armored} />
      <nav className="wz-rail" aria-label="Creation steps" ref={steps}>
        <ol>
          {STEPS.map((pages, i) => {
            const whole = pages.every(p => OPTIONAL.includes(p) || pageDone(p, c))
            return (
              <li key={pages[0]} data-done={(i < all && whole) || undefined}>
                <span className="wz-rail-n">
                  {i < all && i + 1}
                  {i < all && whole && <span className="sr-only"> done</span>}
                </span>
                {pages.map(p => {
                  const said = summary(p, c, d)
                  return (
                    <a
                      key={p}
                      href={href.build(c.id, p)}
                      aria-current={p === page ? 'step' : undefined}
                    >
                      <span>{PAGE_LABEL[p]}</span>{' '}
                      <span className="wz-rail-sum">
                        {said || (OPTIONAL.includes(p) ? 'Optional' : '')}
                      </span>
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

/** A number, over its name; it says on hover what it is and what it adds up from. */
function Figure({ name, stat, text }: { name: string; stat: Stat | null; text: string }) {
  return (
    <li className="figure">
      <Note
        className="num"
        label={`${name} ${stat ? stat.value : 'not known yet'}`}
        title={name}
        text={text}
        lines={working(stat)}
        total={stat?.value}
      >
        {stat?.value ?? '–'}
      </Note>
      <span className="figure-name">{name}</span>
    </li>
  )
}
