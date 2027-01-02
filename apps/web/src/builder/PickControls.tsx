/** The choices a feature asks for, made on its own block. What each does to the sheet: `featurePicks.ts`. */
import { type ReactNode, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { cap } from '../lib/words'
import { type Character, TRAITS, type Trait } from './character'
import type { Desk } from './desk'
import {
  type Benefit,
  channelOf,
  ELEMENTS,
  keptFields,
  lunarOf,
  MAX_PICK,
  mutagenBenefits,
  mutagenMost,
  mutagenOf,
  mutagenPicks,
  mutagenSize,
  ownedNames,
  type Picks,
  phaseName,
  setPicks,
  TRANSCENDENCE,
  TRANSCENDENCE_MOST,
  transcendenceOf,
  transcendencePicks,
  withPick
} from './featurePicks'
import { Mini } from './Mini'
import { Md } from './marks'
import { heldFeatures } from './party'
import { useKey } from './rests'
import { rollDamage } from './rolls'
import { signed } from './stats'
import { Facet, Opts } from './trayParts'
import { useRoll } from './useRoll'
import { Window } from './Window'
import type { Change } from './wizardFrame'

/* ---------------------------------------------------------- made once ---- */

/** What a feature has the player choose or write down for good. */
export function Kept({
  name,
  picks,
  readOnly = false,
  set
}: {
  name: string
  picks: Picks | undefined
  readOnly?: boolean
  set: (change: (now: Picks | undefined) => Picks) => void
}) {
  const id = useId()
  const fields = keptFields(name) ?? []
  const answer = (i: number) => picks?.[name]?.[i] ?? ''
  const put = (i: number, value: string) => set(now => withPick(now, name, i, value))
  return (
    <span className="patron">
      {fields.map((f, i) => {
        const now = answer(i)
        if (readOnly)
          return now ? (
            <span key={f.label}>
              {f.label} <b>{now}</b>
            </span>
          ) : null
        if (f.options)
          return (
            <span key={f.label} className="feed">
              {f.options.map(o => (
                <Facet key={o} on={now === o} onClick={() => put(i, now === o ? '' : o)}>
                  {o}
                </Facet>
              ))}
            </span>
          )
        return (
          <label key={f.label}>
            {f.label}
            <input
              value={now}
              maxLength={MAX_PICK}
              list={f.suggest ? `${id}-${i}` : undefined}
              onChange={e => put(i, e.target.value)}
            />
            {f.suggest && (
              <datalist id={`${id}-${i}`}>
                {f.suggest.map(s => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            )}
          </label>
        )
      })}
    </span>
  )
}

/** The same on the Builder's pages; nothing for a feature that asks for no choice. */
export function KeptHere({
  name,
  c,
  set
}: {
  name: string | undefined
  c: Character
  set: Change
}) {
  if (!name || !keptFields(name)) return null
  return (
    <Kept name={name} picks={c.picks} set={picks => set(x => ({ ...x, picks: picks(x.picks) }))} />
  )
}

/* -------------------------------------------------------- made in play ---- */

/** What is in effect, and the way to change or end it. */
function InEffect({ says, children }: { says: ReactNode; children?: ReactNode }) {
  return (
    <span className="feed">
      <b>{says}</b>
      {children}
    </span>
  )
}

function TraitPick({
  legend,
  trait,
  not,
  set
}: {
  legend: ReactNode
  trait: Trait | null
  /** Taken by the other choice. */
  not?: Trait | null
  set: (t: Trait) => void
}) {
  return (
    <Opts legend={legend}>
      {TRAITS.map(t => (
        <Facet key={t} on={trait === t} disabled={not === t} onClick={() => set(t)}>
          {cap(t)}
        </Facet>
      ))}
    </Opts>
  )
}

/** A list with one more or one fewer: past the most it holds, the oldest goes. */
const flip = <T,>(list: T[], x: T, most: number): T[] =>
  list.includes(x) ? list.filter(y => y !== x) : [...list, x].slice(-most)

/** Order of the Mutant, in The Void's playtest: two traits and a benefit, or two with Volatile Toxins. */
export function MutagenPick({ desk: { c, d, play, readOnly } }: { desk: Desk }) {
  const owned = ownedNames(d)
  const now = mutagenOf(c.play, owned)
  const [picking, setPicking] = useState(false)
  const [up, setUp] = useState<Trait | null>(null)
  const [down, setDown] = useState<Trait | null>(null)
  const [benefits, setBenefits] = useState<string[]>([])
  const size = mutagenSize(owned)
  const most = mutagenMost(owned)
  const offers = mutagenBenefits(owned)
  const volatile = benefits.length > 1
  const full = c.play.hp >= (d.hp?.value ?? 0)
  const ready = !!up && !!down && benefits.length > 0
  const open = () => {
    setUp(now?.up ?? null)
    setDown(now?.down ?? null)
    setBenefits(now?.benefits ?? [])
    setPicking(true)
  }
  const drink = () => {
    if (!up || !down || !ready) return
    play(
      {
        ...setPicks(c.play, 'Mutagens', mutagenPicks({ up, down, benefits })),
        ...(volatile ? { hp: c.play.hp + 1 } : {})
      },
      'Drank a mutagen'
    )
    setPicking(false)
  }
  return (
    <>
      {now && (
        <InEffect
          says={`${now.benefits.join(' and ')}, ${cap(now.up)} ${signed(size)}, ${cap(now.down)} ${signed(-size)}`}
        >
          <Mini label="End the mutagen" onClick={() => play(setPicks(c.play, 'Mutagens', []))}>
            End
          </Mini>
          {!readOnly && <Mini onClick={open}>Drink another</Mini>}
        </InEffect>
      )}
      {!now && !readOnly && <Mini onClick={open}>Drink a mutagen</Mini>}
      {picking &&
        createPortal(
          <Window
            title="Mutagens"
            close={() => setPicking(false)}
            foot={
              <button
                type="button"
                className="btn"
                disabled={!ready || (volatile && full)}
                onClick={drink}
              >
                {volatile ? 'Drink it: mark a Hit Point' : 'Drink it'}
              </button>
            }
          >
            <TraitPick legend={`${signed(size)} to`} trait={up} not={down} set={setUp} />
            <TraitPick legend={`${signed(-size)} to`} trait={down} not={up} set={setDown} />
            <h3>
              Benefit{' '}
              <span className="of">
                {benefits.length}/{most}
              </span>
            </h3>
            <ul className="offers">
              {offers.map(b => (
                <li key={b.name} className={benefits.includes(b.name) ? 'on' : undefined}>
                  <span>
                    <b>{b.name}</b> <Md inline text={b.text} />
                  </span>
                  <Facet
                    on={benefits.includes(b.name)}
                    onClick={() => setBenefits(flip(benefits, b.name, most))}
                  >
                    {benefits.includes(b.name) ? 'Chosen' : 'Choose'}
                    <span className="sr-only"> {b.name}</span>
                  </Facet>
                </li>
              ))}
            </ul>
          </Window>,
          document.body
        )}
    </>
  )
}

/** Warden of the Elements: the element Channeled, for a Stress, until Severe damage or a rest. */
export function Channel({ desk: { c, d, play } }: { desk: Desk }) {
  const now = channelOf(c.play, ownedNames(d))
  const full = c.play.stress >= d.stress.value
  return (
    <span className="feed">
      {ELEMENTS.map(x => (
        <Facet
          key={x}
          on={now === x}
          disabled={now !== x && full}
          title={now === x ? `Stop Channeling ${x}` : `Mark a Stress to Channel ${x}`}
          onClick={() =>
            play({
              ...setPicks(c.play, 'Elemental Incarnation', now === x ? [] : [x]),
              ...(now === x ? {} : { stress: c.play.stress + 1 })
            })
          }
        >
          {x}
        </Facet>
      ))}
    </span>
  )
}

/** Elemental Origin: two of four benefits until the next rest, once per long rest. */
export function TranscendencePick({ desk: { c, d, play, readOnly } }: { desk: Desk }) {
  const now = transcendenceOf(c.play, ownedNames(d))
  const [picking, setPicking] = useState(false)
  const [benefits, setBenefits] = useState<Benefit[]>([])
  const [trait, setTrait] = useState<Trait | null>(null)
  const owner = heldFeatures(d).find(f => f.name === 'Transcendence')?.owner ?? ''
  const key = useKey('long', owner, 0)
  const spent = (c.play.used ?? []).includes(key)
  const ready =
    benefits.length === TRANSCENDENCE_MOST && (!benefits.includes('trait') || trait !== null)
  const words = (b: Benefit) =>
    b === 'trait' && now?.trait
      ? `+1 ${cap(now.trait)}`
      : (TRANSCENDENCE.find(x => x.key === b)?.text ?? '')
  return (
    <>
      {now ? (
        <InEffect says={now.benefits.map(words).join(', ')}>
          <Mini
            label="End Transcendence"
            onClick={() => play(setPicks(c.play, 'Transcendence', []))}
          >
            End
          </Mini>
        </InEffect>
      ) : (
        !readOnly && (
          <Mini disabled={spent} onClick={() => setPicking(true)}>
            Transform
          </Mini>
        )
      )}
      {picking &&
        createPortal(
          <Window
            title="Transcendence"
            close={() => setPicking(false)}
            foot={
              <button
                type="button"
                className="btn"
                disabled={!ready}
                onClick={() => {
                  play({
                    ...setPicks(c.play, 'Transcendence', transcendencePicks({ benefits, trait })),
                    used: [...(c.play.used ?? []), key]
                  })
                  setPicking(false)
                }}
              >
                Transform
              </button>
            }
          >
            <Opts
              legend={
                <>
                  Benefits{' '}
                  <small>
                    {benefits.length}/{TRANSCENDENCE_MOST}
                  </small>
                </>
              }
            >
              {TRANSCENDENCE.map(b => (
                <Facet
                  key={b.key}
                  on={benefits.includes(b.key)}
                  onClick={() => setBenefits(flip(benefits, b.key, TRANSCENDENCE_MOST))}
                >
                  {b.text}
                </Facet>
              ))}
            </Opts>
            {benefits.includes('trait') && (
              <TraitPick legend="Trait" trait={trait} set={setTrait} />
            )}
          </Window>,
          document.body
        )}
    </>
  )
}

/** A Moon Witch's die: rolled as a session starts, or set to what fell at the table. */
export function Lunar({ desk: { c, d, play, rolls } }: { desk: Desk }) {
  const face = lunarOf(c.play, ownedNames(d))
  const owner = heldFeatures(d).find(f => f.name === 'Lunar Phases')?.owner ?? ''
  const key = useKey('rest', owner, 0)
  const spent = (c.play.used ?? []).includes(key)
  const put = (n: number) => setPicks(c.play, 'Lunar Phases', [String(n)])
  const roll = useRoll(() => play(put(rollDamage('1d6', false)?.total ?? 1)))
  return (
    <>
      <span className="feed">
        {[1, 2, 3, 4, 5, 6].map(n => (
          <Facet key={n} on={face === n} title={phaseName(n)} onClick={() => play(put(n))}>
            {n}
          </Facet>
        ))}
      </span>
      <span className="feed">
        {face > 0 && <b>{phaseName(face)}</b>}
        {!face && rolls && <Mini onClick={roll}>Roll the d6</Mini>}
        {face > 0 && (
          <Mini
            label="Increase the die by one: a Hope"
            disabled={spent || c.play.hope < 1}
            onClick={() =>
              play({
                ...put(face === 6 ? 1 : face + 1),
                hope: c.play.hope - 1,
                used: [...(c.play.used ?? []), key]
              })
            }
          >
            +1: a Hope
          </Mini>
        )}
      </span>
    </>
  )
}

/** Vital Ward, in The Void's playtest: the damage type its circle resists. */
export function WardType({ desk: { c, play } }: { desk: Desk }) {
  const now = c.play.picks?.['Vital Ward']?.[0]
  return (
    <span className="feed">
      {['Physical', 'Magic'].map(x => (
        <Facet
          key={x}
          on={now === x}
          onClick={() => play(setPicks(c.play, 'Vital Ward', now === x ? [] : [x]))}
        >
          {x}
        </Facet>
      ))}
    </span>
  )
}
