/**
 * The dark half of the sheet: what you mark. Whose sheet it is, with their picture; Evasion and the
 * Armor Slots; the damage thresholds over the Hit Points they mark; Stress; the conditions; Hope,
 * with the feature it pays for; and what the class counts. It is the same on every page of the
 * sheet. Beside the light half it stays in view while that scrolls; on a phone it comes first.
 */

import { pressable } from 'kithtown/ui/focus'
import { Button } from 'kithtown/ui/react/button'
import { type CSSProperties, type ReactNode, type RefObject, useRef, useState } from 'react'
import { MAX_FEAR } from '../campaigns/encounter'
import { ruleConditions } from '../campaigns/rulesets'
import { ArmorName } from './ArmorName'
import { Artwork } from './Artwork'
import { allCounted } from './abilities'
import { BeastTag } from './Beast'
import { ClassResource } from './ClassResource'
import { callName, classLine, heritageLine } from './callName'
import { CONDITIONS } from './character'
import { barredFrom, conditionsOf } from './classPools'
import { pageOf } from './data'
import type { Desk } from './desk'
import { LastMarks } from './LastMarks'
import { Mark, type MarkKind, Md, Track, working } from './marks'
import { Note } from './Note'
import { Uses } from './Rest'
import type { AtTable } from './Sheet'
import { hopeGain } from './selfCare'
import { href } from './store'
import { DamageAsk, DamageRail } from './Vitals'

/** Marks in rows of the same length: `most` to a row, or `touch` where a finger presses them. */
const rows = (max: number, most: number, touch: number) =>
  ({
    '--n': Math.ceil(max / Math.ceil(max / most)),
    '--n-touch': Math.ceil(max / Math.ceil(max / touch))
  }) as CSSProperties

/** One thing you mark: its name, which says on hover what it is, and its marks. */
export function Vital({
  kind,
  name,
  label = name,
  value,
  max,
  most = 11,
  touch = 7,
  text,
  lines,
  acts,
  of,
  none,
  onChange,
  children
}: {
  kind: MarkKind
  name: string
  /** What its marks are called, where that is not its name: "Armor Slots". */
  label?: string
  value: number
  max: number
  most?: number
  touch?: number
  /** What it is, in the note on its name. */
  text?: ReactNode
  /** The sum behind how many there are. */
  lines?: string[]
  /** What is seldom done with it, in the same note. */
  acts?: ReactNode
  /** Small, after its name. */
  of?: ReactNode
  /** In place of the marks where there are none. */
  none?: string
  onChange: (n: number) => void
  children?: ReactNode
}) {
  return (
    <div className={`vital vital-${kind}`}>
      <div className="vital-name">
        <Note
          as="h2"
          title={name}
          text={text}
          {...(lines ? { lines, total: max } : {})}
          acts={acts}
        >
          {name}
        </Note>
        {of && <span className="of">{of}</span>}
        {/* Its marks say the same to a screen reader, and paper is marked by hand. */}
        {max > 0 && (
          <span className="vital-count num screen-only" aria-hidden="true">
            {value}/{max}
          </span>
        )}
      </div>
      {max > 0 ? (
        <div className="vital-marks" style={rows(max, most, touch)}>
          <Track kind={kind} label={label} value={value} max={max} onChange={onChange} />
        </div>
      ) : (
        none && <p className="says">{none}</p>
      )}
      {children}
    </div>
  )
}

/** Whose sheet it is: their picture, name, class and heritage, and the campaign they are in. */
function Who({
  desk: { c, d, own },
  table,
  campaign
}: {
  desk: Desk
  table: AtTable | null
  campaign: { href: string; name: string; fear?: number } | undefined
}) {
  const back = table?.back ?? (!own ? null : { href: href.roster, label: 'All characters' })
  return (
    <header className="who">
      {back && (
        <a
          className="back"
          href={back.href}
          aria-label={table ? `Back to ${back.label}` : undefined}
        >
          <span aria-hidden="true">‹</span> {back.label}
        </a>
      )}
      <Artwork c={c} readOnly={!own} />
      <div className="who-is">
        <h1>
          {callName(c)} {c.private && own && <small className="private">Private</small>}
        </h1>
        <p className="who-class">
          {classLine(d) || 'No class yet'}
          {d.multi && `, multiclass ${d.multi.cls.name}`}
          <span className="print-only">{`, level ${d.level}, tier ${d.tier}`}</span>
        </p>
        <p>{heritageLine(d, c.pronouns)}</p>
        {table && <div className="sheet-seat">{table.line}</div>}
        {campaign && (
          <a
            className="who-camp"
            href={campaign.href}
            title={campaign.fear === undefined ? undefined : `Fear ${campaign.fear} of ${MAX_FEAR}`}
          >
            {campaign.name}
            {campaign.fear !== undefined && `, Fear ${campaign.fear}`}
          </a>
        )}
      </div>
    </header>
  )
}

/** What an attack meets first: Evasion, and the armor worn with its slots. */
function Guard({ desk: { c, d, play } }: { desk: Desk }) {
  const evasion = d.evasion?.value
  const { armor } = d
  const feature = armor?.feature
  // Bare Bones (a Valor card) sets the numbers of who wears none.
  const bare = d.armorScore.parts.some(p => p.label === 'Bare Bones')
  const counted = feature && allCounted(feature.text)
  return (
    <div className="guard">
      <div className="figure evasion">
        <Note
          className="num"
          label={`Evasion ${evasion ?? 'not set'}`}
          title="Evasion"
          text={evasion === undefined && 'Your class sets it.'}
          lines={working(d.evasion)}
          total={evasion}
        >
          {evasion ?? '–'}
        </Note>
        <span className="figure-name">
          Evasion
          {d.beast && <BeastTag />}
        </span>
      </div>
      <Vital
        kind="armor"
        name="Armor"
        label="Armor Slots"
        value={c.play.armor}
        max={d.armorScore.value}
        most={7}
        touch={4}
        lines={working(d.armorScore)}
        of={
          armor ? (
            <ArmorName armor={armor}>{armor.name.replace(/ Armor$/, '')}</ArmorName>
          ) : bare ? (
            'Bare Bones'
          ) : (
            'Unarmored'
          )
        }
        none="No Armor Slots"
        onChange={n => play({ armor: n })}
      >
        {d.armorScore.value > 0 && c.play.armor >= d.armorScore.value && (
          <p className="says screen-only">
            Every Armor Slot is marked, so you can’t mark one when you take damage.
          </p>
        )}
        {feature && (
          <p className={counted ? 'says print-only' : 'says'}>
            <b>{feature.name}:</b> <Md text={feature.text} inline />
          </p>
        )}
      </Vital>
    </div>
  )
}

/** What each standard condition does, in the SRD's words ("Conditions"), shown while it is on. */
export const MEANS: Record<string, string> = {
  Hidden: 'Any rolls against a Hidden creature have disadvantage.',
  Restrained:
    'Restrained characters can’t move, but you can still take actions from their current position.',
  Vulnerable: 'When a creature is Vulnerable, all rolls targeting them have advantage.'
}

function Conditions({ desk: { c, d, play } }: { desk: Desk }) {
  const stressFull = d.stress.value > 0 && c.play.stress >= d.stress.value
  const inForce = conditionsOf(c, d)
  const conditions = [
    ...CONDITIONS,
    ...new Set([
      ...ruleConditions(c.campaign?.rules),
      ...c.play.conditions.filter(x => !(CONDITIONS as readonly string[]).includes(x))
    ])
  ]
  return (
    <div className="conds">
      {/* biome-ignore lint/a11y/useSemanticElements: the whole half is already one fieldset */}
      <div className="ticks" role="group" aria-label="Conditions">
        {conditions.map(name => {
          // The last Stress makes you Vulnerable until one is cleared (SRD p.40).
          const forced = name === 'Vulnerable' && stressFull
          const barred = barredFrom(c, d, name)
          const on = inForce.includes(name)
          return (
            <button
              key={name}
              type="button"
              className="tick"
              aria-pressed={on}
              disabled={forced || barred}
              title={
                barred
                  ? 'Not while you are Unstoppable'
                  : forced
                    ? 'Every Stress is marked: clear one to end this'
                    : undefined
              }
              onClick={() =>
                play({
                  conditions: on
                    ? c.play.conditions.filter(x => x !== name)
                    : [...c.play.conditions, name]
                })
              }
            >
              {name}
            </button>
          )
        })}
      </div>
      {inForce
        .filter(x => MEANS[x])
        .map(x => {
          const [before, after] = MEANS[x]?.split(x) ?? []
          return (
            <p key={x} className="says">
              {before}
              <a href="/rules/conditions/">{x}</a>
              {after}
            </p>
          )
        })}
    </div>
  )
}

/** The Hope feature's words after "Spend 3 Hope to", which its button says. */
const effect = (text: string) =>
  text.replace(/^\*\*Spend \d+ Hope\*\* to (\w)/i, (_, first: string) => first.toUpperCase())

/** Its first sentence, without markdown: what was just paid for. */
const paidFor = (text: string) =>
  effect(text)
    .replace(/[*_]/g, '')
    .match(/^.*?[.!?](?=\s|$)/s)?.[0] ?? ''

/** Hope, and under it the class's feature that three of them pay for. */
function Hope({ desk: { c, d, play, deal, readOnly } }: { desk: Desk }) {
  const feature = d.cls?.hopeFeature
  const cost = Number(feature?.text.match(/spend (\d+) Hope/i)?.[1] ?? 0)
  return (
    <div className="hope-box">
      <Vital
        kind="hope"
        name="Hope"
        value={c.play.hope}
        max={d.hopeMax}
        text={
          <>
            <p>Players can spend Hope to:</p>
            <p>
              <b>Utilize an Experience.</b> When you Utilize an Experience on a relevant roll, add
              its modifier to the result.
            </p>
            <p>
              <b>Help an Ally.</b> When you Help an Ally who is making an action roll, describe how
              you do so and roll an advantage die.
            </p>
          </>
        }
        acts={
          !readOnly && (
            <button
              type="button"
              className="lnk"
              {...pressable(d.hopeMax <= 0, () =>
                play({ scars: [...c.play.scars, ''] }, 'Gained a scar')
              )}
            >
              Gain a scar
            </button>
          )
        }
        of={d.scarred > 0 && `${d.scarred} ${d.scarred === 1 ? 'slot' : 'slots'} scarred`}
        onChange={hope => play({ hope })}
      />
      {feature && (
        <div className="hope-feature">
          <div className="hope-line">
            <Note
              as="h3"
              title={feature.name}
              page={d.cls && pageOf(d.cls)}
              href={`/classes/${d.cls?.slug}/`}
            >
              {feature.name}
            </Note>
            {cost > 0 && (
              <Button native size="sm">
                <button
                  type="button"
                  className="mini"
                  aria-label={`Spend ${cost} Hope: ${feature.name}`}
                  {...pressable(c.play.hope < cost, () =>
                    play(
                      { hope: c.play.hope - cost, ...hopeGain(feature.text, c.play) },
                      `${feature.name}: ${paidFor(feature.text)}`
                    )
                  )}
                >
                  Spend
                  <span className="price">
                    {Array.from({ length: cost }, (_, i) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: three marks alike
                      <Mark key={i} kind="hope" on />
                    ))}
                  </span>
                </button>
              </Button>
            )}
          </div>
          <div className="says">
            {cost > 0 && effect(feature.text) !== feature.text && (
              <b className="print-only">Spend {cost} Hope: </b>
            )}
            <Md text={effect(feature.text)} />
          </div>
          <Uses owner="hope-feature" text={feature.text} {...deal.uses} />
        </div>
      )}
    </div>
  )
}

/** A Ranger's companion, whose Stress is all that is marked on it. */
function Pal({ desk: { c, d, play } }: { desk: Desk }) {
  const { companion: k } = c
  const s = d.companion
  if (!k || !s) return null
  const name = k.name || 'Companion'
  const out = s.stressSlots > 0 && c.play.companionStress >= s.stressSlots
  return (
    <Vital
      kind="stress"
      name={`${name}’s Stress`}
      label="Companion Stress"
      value={c.play.companionStress}
      max={s.stressSlots}
      text="When your companion would take any amount of damage, they mark a Stress."
      of={`Evasion ${s.evasion}`}
      onChange={companionStress => play({ companionStress })}
    >
      {out && (
        <p className="says">
          When they mark their last Stress, they drop out of the scene (by hiding, fleeing, or a
          similar action). They remain unavailable until the start of your next long rest, where
          they return with 1 Stress cleared.
        </p>
      )}
    </Vital>
  )
}

export function DarkHalf({
  desk,
  table,
  campaign,
  stay,
  dying,
  die
}: {
  desk: Desk
  table: AtTable | null
  campaign: { href: string; name: string; fear?: number } | undefined
  /** What stays in view, measured so a tall one sticks by its foot. */
  stay: RefObject<HTMLDivElement | null>
  /** The death moves are open, in their window. */
  dying: boolean
  /** Opens them. */
  die: () => void
}) {
  const { c, d, play, readOnly, own } = desk
  /** The band of the damage just taken, until its question is answered. */
  const [taken, setTaken] = useState<number | null>(null)
  const rail = useRef<HTMLDivElement>(null)
  /** The question goes, and the focus with it: back to the band that asked it. */
  const answered = () => {
    rail.current
      ?.querySelector<HTMLElement>('.th-band[aria-pressed="true"]')
      ?.focus({ preventScroll: true })
    setTaken(null)
  }
  return (
    <section className="half-dark" aria-label="What you mark">
      <div className="stay" ref={stay}>
        <Who desk={desk} table={table} campaign={campaign} />
        <fieldset
          className="ro-lock marks"
          disabled={readOnly}
          aria-label="Evasion, armor, health and Hope"
        >
          <div>
            <Guard desk={desk} />
            <div className="harm" ref={rail}>
              <DamageRail c={c} d={d} taken={taken} take={setTaken} />
              <Vital
                kind="hp"
                name="Hit Points"
                value={c.play.hp}
                max={d.hp?.value ?? 0}
                lines={working(d.hp)}
                none="Your class sets these."
                onChange={hp => play({ hp })}
              />
              {taken !== null && (
                <DamageAsk c={c} d={d} band={taken} play={play} close={answered} />
              )}
            </div>
            <Vital
              kind="stress"
              name="Stress"
              value={c.play.stress}
              max={d.stress.value}
              lines={working(d.stress)}
              onChange={stress => play({ stress })}
            />
            {/* The last Hit Point and a full Stress line, with the marks they follow. */}
            <LastMarks {...{ c, d, play, dying, die }} readOnly={!own} />
            <Conditions desk={desk} />
          </div>
          <div>
            <Hope desk={desk} />
            <ClassResource desk={desk} />
            <Pal desk={desk} />
          </div>
        </fieldset>
      </div>
    </section>
  )
}
