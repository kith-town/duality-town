/** The dice tray's class dice: what can be spent on a roll, the combo strike, and a Hope taken as something else. */
import { roll } from '@randsum/roller'
import { Button } from 'kithtown/ui/react/button'
import { useEffect, useState } from 'react'
import type { Character, Derived } from './character'
import {
  type Boost,
  focusOf,
  holdPool,
  insteadOfHope,
  type Strained,
  takeInstead
} from './classPools'
import { heldFeatures } from './party'
import type { RollLog } from './rollLog'
import type { Extra } from './rolls'
import type { PlayFn } from './Sheet'
import { Facet, Opts } from './trayParts'
import { useRoll } from './useRoll'

/** Whether a boost can go on this roll. */
export const fits = (b: Boost, on: keyof Boost['on'], attack: boolean) =>
  !!b.on[on] && (attack || !b.attack)

/** How many of a boost are picked, held to what is left of it. */
const pickedOf = (b: Boost, picked: Record<string, number>) =>
  b.all && picked[b.key] ? b.most : Math.min(b.most, picked[b.key] ?? 0)

/** The dice the picked boosts put on a roll. */
export const extrasOf = (boosts: Boost[], picked: Record<string, number>): Extra[] =>
  boosts.flatMap(b => {
    const n = b.proficiency ? 0 : pickedOf(b, picked)
    return n ? [{ name: b.name, count: n, sides: b.sides }] : []
  })

/** " + 2d6 + d8", for a Roll button. */
export const extraText = (extras: Extra[]) =>
  extras.map(x => ` + ${x.count > 1 ? x.count : ''}d${x.sides}`).join('')

/** The dice this character can spend on the roll at hand. */
export function BoostPicks({
  boosts,
  picked,
  set,
  clear
}: {
  boosts: Boost[]
  picked: Record<string, number>
  set: (picked: Record<string, number>) => void
  /** Lets a Rally Die clear Stress instead (SRD p.10); absent once the roll is made. */
  clear?: { c: Character; mark: PlayFn; keep: RollLog['keep'] }
}) {
  const rally = boosts.find(b => b.key.startsWith('rally:') && pickedOf(b, picked))
  const clearStress = useRoll(() => {
    if (!rally || !clear || clear.c.play.stress === 0) return
    const b = rally
    const { c, mark, keep } = clear
    const n = roll(`1d${b.sides}`).total
    const cleared = Math.min(n, c.play.stress)
    set({ ...picked, [b.key]: 0 })
    mark({ ...b.pay(c.play, 1), stress: c.play.stress - cleared }, `Rally Die: ${n}`)
    keep({
      label: 'Rally Die',
      result: `Cleared ${cleared} Stress`,
      detail: `d${b.sides}: ${n}`,
      tone: 'hope'
    })
  })
  if (!boosts.length) return null
  const facets = (list: Boost[]) =>
    list.flatMap(b => {
      const now = pickedOf(b, picked)
      const steps = b.all ? [b.most] : Array.from({ length: b.most }, (_, i) => i + 1)
      return steps.map(n => (
        <Facet
          key={`${b.key}${n}`}
          on={now === n}
          title={b.title}
          onClick={() => set({ ...picked, [b.key]: now === n ? 0 : n })}
        >
          {b.name} {b.proficiency ? '' : `${n > 1 ? n : ''}d${b.sides}`}
          {b.who ? <small> {b.who}</small> : null}
        </Facet>
      ))
    })
  const held = boosts.filter(b => !b.free)
  const free = boosts.filter(b => b.free)
  return (
    <>
      {free.length > 0 && (
        <Opts
          legend={
            <>
              Add to damage <small>if it applies</small>
            </>
          }
        >
          {facets(free)}
        </Opts>
      )}
      {held.length > 0 && (
        <Opts
          legend={
            <>
              Dice you hold <small>spent as you roll</small>
            </>
          }
        >
          {facets(held)}
          {rally && clear && clear.c.play.stress > 0 && (
            <Button native size="sm">
              <button
                type="button"
                className="mini"
                title="Clear a number of Stress equal to the result"
                onClick={clearStress}
              >
                Clear Stress with it instead
              </button>
            </Button>
          )}
        </Opts>
      )}
    </>
  )
}

/** Set beside a mark: its depth is known once the sheet has taken it. */
const JUST_NOW = Number.POSITIVE_INFINITY

/**
 * Whether the last roll's Hope can still be swapped. `depth` counts the sheet's marks less
 * those undone, so undoing the roll withdraws the offer, and undoing the swap makes it again.
 */
export function useSwap(depth: number) {
  const [made, setMade] = useState<number | null>(null)
  const [taken, setTaken] = useState<number | null>(null)
  useEffect(() => {
    const settle = (at: number | null) =>
      at === JUST_NOW ? depth : at !== null && depth < at ? null : at
    setMade(settle)
    setTaken(settle)
  }, [depth, made, taken])
  return {
    open: made !== null && taken === null,
    offer: (yes: boolean) => {
      setMade(yes ? JUST_NOW : null)
      setTaken(null)
    },
    take: () => setTaken(JUST_NOW)
  }
}

/** After a roll with Hope: a Warlock may take a Favor, a Slayer a die, in place of the Hope. */
export function InsteadOfHope({
  c,
  d,
  gained,
  strained,
  mark,
  took
}: {
  c: Character
  d: Derived
  /** The Hope the roll gave. */
  gained: number
  /** The Stress that Hope marked in Hybrid Form. */
  strained: Strained | null
  mark: PlayFn
  /** One was taken: it can only be done once a roll. */
  took: () => void
}) {
  return (
    <>
      {insteadOfHope(c, d).map(p => (
        <Button native key={p.key} variant="quiet">
          <button
            type="button"
            className="btn ghost"
            title={p.when}
            onClick={() => {
              mark(takeInstead(c.play, p, gained, strained), `Took ${p.gain}, not a Hope`)
              took()
            }}
          >
            Take {p.gain} instead of the Hope
          </button>
        </Button>
      ))}
    </>
  )
}

/** Strange Patterns came up: a Hope or a Stress cleared, once for the roll (SRD p.30). */
export function LuckyNumber({
  c,
  d,
  number,
  mark,
  took
}: {
  c: Character
  d: Derived
  number: number
  mark: PlayFn
  took: () => void
}) {
  const take = (patch: Parameters<PlayFn>[0]) => {
    mark(patch, `Strange Patterns: a ${number}`)
    took()
  }
  return (
    <>
      <Button native variant="quiet">
        <button
          type="button"
          className="btn ghost"
          title={`Strange Patterns: a die shows your number, ${number}`}
          disabled={c.play.hope >= d.hopeMax}
          onClick={() => take({ hope: c.play.hope + 1 })}
        >
          Your number, {number}: gain a Hope
        </button>
      </Button>
      <Button native variant="quiet">
        <button
          type="button"
          className="btn ghost"
          disabled={!c.play.stress}
          onClick={() => take({ stress: c.play.stress - 1 })}
        >
          or clear a Stress
        </button>
      </Button>
    </>
  )
}

/** Rolls the Combo Die until a result is lower than the one before (SRD p.12). */
export function comboChain(throwDie: () => number, most = 100): number[] {
  const out = [throwDie()]
  while (out.length < most) {
    const next = throwDie()
    const last = out.at(-1) as number
    out.push(next)
    if (next < last) break
  }
  return out
}

/** Combo Strike: a Stress, then the chain, its total added to the attack's damage. */
export function ComboStrike({
  c,
  d,
  mark,
  keep,
  base
}: {
  c: Character
  d: Derived
  mark: PlayFn
  keep: RollLog['keep']
  /** The attack's damage, when it was rolled here. */
  base?: number
}) {
  const [chain, setChain] = useState<number[] | null>(null)
  const extra = chain?.reduce((n, x) => n + x, 0) ?? 0
  const { play } = c
  // Flow State (SRD p.12): a Focus in place of the Stress.
  const focus = heldFeatures(d).some(f => f.name === 'Flow State') ? focusOf(c, d) : null
  const start = useRoll((withFocus: boolean) => {
    // What pays for it may have gone while the dice were in the air.
    if (withFocus ? !focus?.held : play.stress >= d.stress.value) return
    const rolled = comboChain(() => roll(Number(d.comboDie?.slice(1))).total)
    const total = rolled.reduce((n, x) => n + x, 0)
    setChain(rolled)
    mark(
      withFocus && focus ? holdPool(play, focus, focus.held - 1) : { stress: play.stress + 1 },
      'Combo strike'
    )
    keep({
      label: 'Combo strike',
      result: `+${total} damage`,
      detail: `${d.comboDie}: ${rolled.join(', ')}`,
      tone: 'damage'
    })
  })
  if (!d.comboDie) return null
  return (
    <>
      {chain && (
        <p className="dice-damage" aria-live="polite">
          <b>+{extra}</b> combo strike{base === undefined ? '' : `, ${base + extra} in all`}{' '}
          <span>
            {d.comboDie}: {chain.join(', ')}
          </span>
        </p>
      )}
      {(!chain || base === undefined) && (
        <div className="dice-actions">
          <Button native variant="quiet">
            <button
              type="button"
              className="btn ghost"
              disabled={play.stress >= d.stress.value}
              title="Roll your Combo Die and note the result, then continue rolling your Combo Die until the result of your latest roll is lower than the roll that preceded it."
              onClick={() => start(false)}
            >
              Combo strike: mark a Stress, {d.comboDie}
            </button>
          </Button>
          {focus && (
            <Button native variant="quiet">
              <button
                type="button"
                className="btn ghost"
                disabled={!focus.held}
                title="You can spend a Focus instead of marking a Stress to start a combo strike."
                onClick={() => start(true)}
              >
                Combo strike: spend a Focus, {d.comboDie}
              </button>
            </Button>
          )}
        </div>
      )}
    </>
  )
}

/** What is on already and adds to the roll by itself: the Wild Surge Die, Wolf Form. */
export function StandingLines({
  surge,
  dice,
  parts,
  alone
}: {
  surge: number
  dice: Extra[]
  /** What the active stance adds to an attack. */
  parts: { label: string; value: number }[]
  /** The Isolating stance: the player says whether anyone else is near. */
  alone: boolean
}) {
  return (
    <>
      {parts.map(p => (
        <li key={p.label}>
          <span>{p.label}</span>
          <b>+{p.value}</b>
        </li>
      ))}
      {alone && (
        <li>
          <span>
            Isolating: Gain advantage on attack rolls when there are no other creatures within Very
            Close range of you or your target.
          </span>
        </li>
      )}
      {surge > 0 && (
        <li>
          <span>Wild Surge Die</span>
          <b>+{surge}</b>
        </li>
      )}
      {dice.map(x => (
        <li key={x.name}>
          <span>{x.name}</span>
          <b>
            +{x.count}d{x.sides}
          </b>
        </li>
      ))}
    </>
  )
}
