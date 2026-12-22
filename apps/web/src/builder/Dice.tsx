/**
 * The sheet's dice: a Dice button in the sheet's name bar (and in its compact bar
 * once that has scrolled away), opening one tray in the corner of the screen.
 *
 * A trait, a weapon or a card asks for a roll; the tray shows what goes into it,
 * takes the choices made at the table (an Experience for a Hope, advantage, a
 * reaction roll), rolls, and marks the sheet with what the roll gives. The last
 * rolls of the session stay listed underneath.
 */

import { Button } from 'kithtown/ui/react/button'
import { useEffect, useMemo, useState } from 'react'
import {
  BoostPicks,
  ComboStrike,
  extrasOf,
  extraText,
  fits,
  InsteadOfHope,
  LuckyNumber,
  StandingLines,
  useSwap
} from './ClassDice'
import { oneMoreDie, plusDamage } from './cardDice'
import { type Character, type Derived, TRAITS, type Trait } from './character'
import {
  type Boost,
  boostsFor,
  favorOf,
  focusOf,
  netAdvantage,
  patternHit,
  payAll,
  raiseUnstoppable,
  spendFavor,
  standingDice,
  starved,
  surgeOf,
  switchForm,
  unstoppableOf
} from './classPools'
import { helpersFor } from './helpers'
import { CardDiceRolls, OtherDice } from './LooseDice'
import { cap } from './marks'
import { PartyPicks } from './PartyPicks'
import { borrowable, giftsFrom, type Party, tagTeam } from './party'
import { damageDetail, dualityDetail, PartyHelp, RolledFaces, RollFoot } from './RolledFaces'
import type { RollAsk } from './rollAsk'
import { DieGlyph, type RollLog, useTableRolls } from './rollLog'
import {
  type Advantage,
  type Damage,
  type Duality,
  headline,
  rollDamage,
  rollDuality,
  throwExtras
} from './rolls'
import type { PlayFn } from './Sheet'
import { hopeCost, type Settled, settleRoll } from './settleRoll'
import { oneMoreProficiency, stanceAttack, stanceStyle } from './stances'
import { addFlat, signed } from './stats'
import { ExperiencePicks, RollWith, TraitPick } from './TrayChoices'
import { useTrayFocus } from './trayFocus'
import { Facet, NumberLine, Opts } from './trayParts'

export function DiceTray({
  c,
  d,
  ask,
  setAsk,
  mark,
  depth,
  open,
  setOpen,
  rolls: { log, keep },
  party
}: {
  c: Character
  d: Derived
  ask: RollAsk | null
  setAsk: (ask: RollAsk | null) => void
  /** Marks the sheet, as one step Undo can take back. */
  mark: PlayFn
  /** Counts the sheet's marks, less those undone. */
  depth: number
  open: boolean
  setOpen: (open: boolean) => void
  rolls: RollLog
  /** The campaign's other characters, when this one is assigned to a campaign. */
  party?: Party | null
}) {
  const [exps, setExps] = useState<number[]>([])
  /** An ally's Experience, through Found Family, a Communion Relic or their Tactician. */
  const [borrow, setBorrow] = useState<string | null>(null)
  /** Dice spent on the next roll they fit, by boost: Rally, Slayer, Patron (`classPools.ts`). */
  const [spend, setSpend] = useState<Record<string, number>>({})
  /** A Vampire's Feed token spent on this roll. */
  const [feeding, setFeeding] = useState(false)
  /** The ally a Tag Team Roll is made with: their account. */
  const [partner, setPartner] = useState<string | null>(null)
  const [advantage, setAdvantage] = useState<Advantage>(null)
  const [reaction, setReaction] = useState(false)
  const [other, setOther] = useState(0)
  /** The trait picked, when the roll offers several. */
  const [trait, setTrait] = useState<Trait | null>(null)
  /** Added to the damage roll. */
  const [more, setMore] = useState(0)
  const [rolled, setRolled] = useState<{
    roll: Duality
    advantage: Advantage
    settled: Settled
    reaction: boolean
    honed: boolean
  } | null>(null)
  /** Whether the last roll's Hope can be swapped for something else. */
  const swap = useSwap(depth)
  /** Whether Strange Patterns' gift from the last roll is still to take, and the number it was. */
  const lucky = useSwap(depth)
  const [number, setNumber] = useState<number | null>(null)
  /** Whether the damage just rolled can still turn the Unstoppable Die up. */
  const [turned, setTurned] = useState(true)
  /** A weapon that deals either type, used for magic damage. */
  const [asMagic, setAsMagic] = useState(false)
  const [damage, setDamage] = useState<(Damage & { type?: string }) | null>(null)
  /** Counts the damage rolls: a combo strike belongs to one. */
  const [hits, setHits] = useState(0)
  const { say, told } = useTableRolls(keep, c, party)
  /** Counts the asks, so what one card rolled never shows under the next. */
  const [asks, setAsks] = useState(0)
  /** The stance's damage bonus the ask came with: a shift since then changes it. */
  const [came, setCame] = useState(0)

  /** What a roll pays for is chosen again for each roll: nothing carries over unpaid. */
  const clearPaid = () => {
    setExps([])
    setBorrow(null)
    setSpend({})
    setFeeding(false)
    setPartner(null)
  }

  /** A Vampire without Feed tokens rolls with disadvantage until it feeds (SRD p.45). */
  const fed = feeding && !reaction && c.play.feed > 0
  const left = c.play.feed - (fed ? 1 : 0)
  const hungry = starved({ play: { ...c.play, feed: left } }, d)
  const edge = netAdvantage(advantage, hungry)

  // A new ask opens the tray with a clean slate.
  useEffect(() => {
    if (!ask) return
    setAsks(n => n + 1)
    setOpen(true)
    clearPaid()
    setExps(ask.picked ?? [])
    setCame(d.stance?.damage ?? 0)
    setTrait(null)
    setMore(0)
    setAsMagic(false)
    setFeeding(ask.fed ?? false)
    setTurned(true)
    setAdvantage(null)
    setReaction(ask.reaction ?? false)
    setOther(0)
    setRolled(null)
    setDamage(null)
  }, [ask])

  const { tray, go } = useTrayFocus(open, asks, rolled, damage)

  const close = () => {
    setOpen(false)
    setAsk(null)
    setRolled(null)
    setReaction(false)
    setTrait(null)
    clearPaid()
  }

  const current: RollAsk = ask ?? { label: 'Duality Roll', parts: [] }
  const offered = (current.experiences ?? d.experiences).filter(e => e.name)
  const chosen = offered.filter(e => exps.includes(e.index))
  const allies = party?.allies ?? []
  const gifts = useMemo(() => giftsFrom(party?.allies ?? []), [party])
  const borrowed = party ? borrowable(c, d, allies) : []
  const lent = borrowed.find(b => b.key === borrow) ?? null
  const team = allies.find(a => a.account === partner) ?? null
  const teamTerms = team ? tagTeam(c, d, team) : null
  const stakes = {
    reaction,
    experiences: chosen,
    lent,
    team: team && teamTerms && { ...teamTerms, name: team.c.name || team.player }
  }
  /** Hope this roll spends before it is rolled. */
  const cost = hopeCost(stakes)
  /** A roll that deals damage attacks; the player says so of one with no ask. */
  const deals =
    !current.apart && (!!current.damage || !!current.dice?.some(x => x.damage && !x.adds))
  const attack = !ask || deals
  const boosts = boostsFor(c, d, allies).filter(
    b => !b.proficiency || (!reaction && (current.damage || current.dice?.some(x => x.proficient)))
  )
  const kind = reaction ? 'reaction' : 'action'
  const onRoll = boosts.filter(b => fits(b, kind, attack))
  const onDamage = deals
    ? boosts.filter(b => fits(b, 'damage', true) && !(b.proficiency && rolled))
    : []
  const standing = deals && !reaction ? standingDice(c, d, 'attack') : []
  const steady = deals && !reaction ? stanceAttack(d) : []
  const rollExtras = [...extrasOf(onRoll, spend), ...standing]
  const damageExtras = [
    ...extrasOf(onDamage, spend),
    ...(deals ? standingDice(c, d, 'damage') : [])
  ]
  /** The boosts just rolled are gone: what is left of the picks waits for the damage. */
  const spentOn = (list: Boost[]) =>
    setSpend(
      Object.fromEntries(Object.entries(spend).filter(([k]) => !list.some(b => b.key === k)))
    )
  /** The traits on offer, best first, and the one the roll uses. */
  const traits = (current.traits ?? [])
    .map(t => ({ t, value: d.traits[t]?.value ?? 0 }))
    .sort((a, b) => b.value - a.value)
  /** A roll opened from no trait or weapon: the player picks one, or says it has none. */
  const anyTrait = ask ? [] : TRAITS.map(t => ({ t, value: d.traits[t]?.value ?? 0 }))
  const using = [...traits, ...anyTrait].find(x => x.t === trait) ?? traits[0]
  const modifier =
    (using?.value ?? 0) +
    [...current.parts, ...steady].reduce((n, p) => n + p.value, 0) +
    chosen.reduce((n, e) => n + e.value, 0) +
    (lent?.value ?? 0) +
    other

  const magic = asMagic && current.damage?.magic
  /** Honed: a Focus paid before the attack roll, or with the damage alone. */
  const honed = rolled ? rolled.honed : !!spend.honed && onDamage.some(b => b.proficiency)
  const die = unstoppableOf(c, d)
  const unstoppable = deals ? (die?.held ?? 0) : 0
  const shifted = (ask ? (d.stance?.damage ?? 0) - came : 0) + unstoppable
  const baseDice = addFlat(magic || (current.damage?.notation ?? ''), more + shifted)
  const damageDice = honed ? oneMoreProficiency(baseDice, d.proficiency) : baseDice
  const damageType = current.damage?.magic ? (magic ? 'mag' : 'phy') : current.damage?.type

  /** A stance changes an attack's damage, not a reaction's. */
  const style = (rolled ? rolled.reaction : reaction) ? undefined : stanceStyle(d)
  /** And the weapon's own: Powerful and Massive. */
  const attackStyle = current.damage?.extra ? { ...style, extra: (style?.extra ?? 0) + 1 } : style

  const surge = reaction ? 0 : surgeOf(c, d)
  const broke = !!current.focus && (focusOf(c, d)?.held ?? 0) < (honed ? 2 : 1)
  const doRoll = () => {
    if (cost > c.play.hope || broke) return
    const extra = throwExtras(rollExtras)
    const r = rollDuality(modifier + surge + extra.total, edge, fed ? 20 : 12)
    const settled = settleRoll(c, d, r, {
      ...stakes,
      boosts: onRoll,
      picked: spend,
      fed,
      focus: current.focus,
      extra: [...(surge ? [`Wild Surge Die: +${surge}`] : []), ...extra.lines]
    })
    mark(settled.patch)
    spentOn(onRoll)
    setRolled({ roll: r, advantage: edge, settled, reaction, honed })
    swap.offer(r.outcome !== 'fear' && !reaction)
    const pattern = patternHit(c, d, r)
    setNumber(pattern)
    lucky.offer(pattern !== null)
    setTurned(true)
    setDamage(null)
    const label = !ask && using ? cap(using.t) : current.label
    say(
      {
        label: team ? `${label} (Tag Team)` : label,
        result: headline(r),
        detail: dualityDetail(r, edge),
        tone: r.outcome
      },
      settled.fear
    )
  }
  /** The allies whose features can still change this result. */
  const helpers = rolled ? helpersFor(gifts, rolled.roll, rolled.reaction) : []

  const doDamage = () => {
    if (!current.damage) return
    const own = rollDamage(damageDice, rolled?.roll.outcome === 'critical', attackStyle)
    if (!own) return
    // A critical adds the most the attack's own dice could show, not a bonus's.
    const extra = throwExtras(damageExtras, style)
    const dmg = {
      ...own,
      // The type it was rolled as: another picked after is the next roll's.
      type: damageType,
      rolled: [...own.rolled, ...extra.rolled],
      total: own.total + extra.total
    }
    const paid = payAll(c.play, onDamage, spend)
    if (Object.keys(paid).length) mark(paid, extra.lines.join(' · '))
    spentOn(onDamage)
    setDamage(dmg)
    setTurned(false)
    setHits(n => n + 1)
    say({
      label: `${current.label.replace(/ attack$/, '')} damage`,
      result: `${dmg.total} ${damageType}`,
      detail: damageDetail(dmg),
      tone: 'damage'
    })
  }

  const moreDamage = (
    <>
      {unstoppable > 0 && (
        <li>
          <span>Unstoppable Die, to damage</span>
          <b>+{unstoppable}</b>
        </li>
      )}
      {current.damage?.extra && (
        <li>
          <span>{current.damage.extra}: one more damage die, the lowest dropped</span>
        </li>
      )}
      <NumberLine id="dice-more" label="Damage modifier" value={more} set={setMore} />
    </>
  )
  const damageKind = current.damage?.magic && (
    <Opts legend="Damage type">
      <Facet on={!asMagic} onClick={() => setAsMagic(false)}>
        Physical
      </Facet>
      <Facet on={asMagic} onClick={() => setAsMagic(true)}>
        Magic
      </Facet>
    </Opts>
  )
  const shownDamage = damage && current.damage && (
    <p className="dice-damage" aria-live="polite">
      <b>
        {damage.total} {damage.type}
      </b>{' '}
      damage <span>{damageDetail(damage)}</span>
    </p>
  )
  /** Unstoppable: damage that marks a Hit Point turns the die up (SRD p.19). */
  const turnUp = !!die && unstoppable > 0 && !turned && (
    <Button native variant="quiet">
      <button
        type="button"
        className="btn ghost"
        onClick={() => {
          mark(raiseUnstoppable(c.play, die), 'It marked a Hit Point')
          setTurned(true)
        }}
      >
        It marked HP:{' '}
        {die.held >= die.max ? 'Unstoppable ends' : `Unstoppable Die to ${die.held + 1}`}
      </button>
    </Button>
  )
  const favor = favorOf(c, d)
  const used = c.play.used ?? []

  /** The card's own dice, a critical success adding their highest to damage. */
  const cardRolls = current.dice && (
    <CardDiceRolls
      key={asks}
      after={rolled}
      label={current.label.replace(/^Spellcast: /, '')}
      dice={plusDamage(
        honed ? oneMoreDie(current.dice, d.proficiency) : current.dice,
        current.apart ? 0 : shifted
      )}
      critical={current.only ? null : rolled?.roll.outcome === 'critical' && !rolled.reaction}
      keep={say}
      told={rolled ? null : told}
      most={current.favor === 'each' ? (favor?.held ?? 0) : undefined}
      disabled={
        (!!current.favor && !favor?.held) ||
        (!!current.use && used.includes(current.use)) ||
        (!!current.ends && !c.play.counters?.[current.ends])
      }
      onRoll={(n, deals) => {
        const paid = {
          ...(current.favor && favor
            ? spendFavor(c.play, favor, current.favor === 'each' ? n : 1)
            : {}),
          ...(current.use ? { used: [...used, current.use] } : {}),
          ...(current.ends ? switchForm(c.play, current.ends, false) : {})
        }
        const extra = deals ? throwExtras(damageExtras, style) : null
        const patch = { ...paid, ...(deals ? payAll({ ...c.play, ...paid }, onDamage, spend) : {}) }
        if (Object.keys(patch).length) mark(patch, current.label)
        if (deals) {
          spentOn(onDamage)
          setTurned(false)
        }
        return extra
      }}
      extraText={extraText(damageExtras)}
      style={current.apart ? undefined : style}
    />
  )
  const combo = (current.combo || (current.damage?.melee && damage)) && (
    <ComboStrike
      key={`${asks}/${hits}`}
      {...{ c, d, mark }}
      keep={say}
      base={current.combo ? undefined : damage?.total}
    />
  )

  if (!open) return null

  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: Escape closes the tray from any control in it
    <section
      className="dice"
      aria-label="Dice"
      ref={tray}
      tabIndex={-1}
      onKeyDown={e => e.key === 'Escape' && close()}
    >
      <header className="dice-head">
        <DieGlyph />
        <h2>
          {current.label}
          {current.about && <small>{current.about}</small>}
        </h2>
        <Button native>
          <button type="button" className="dice-close" aria-label="Close the dice" onClick={close}>
            ×
          </button>
        </Button>
      </header>

      {current.only ? (
        <div className="dice-body">
          <BoostPicks boosts={onDamage} picked={spend} set={setSpend} />
          {cardRolls ?? told}
          {turnUp && <div className="dice-actions">{turnUp}</div>}
          {combo}
        </div>
      ) : rolled ? (
        <div className="dice-body" aria-live="polite">
          <RolledFaces roll={rolled.roll} advantage={rolled.advantage} />
          {rolled.roll.outcome !== 'critical' && (
            <p className="dice-tell">
              Tell your GM <b>{rolled.roll.total}</b>. It succeeds if it meets their Difficulty.
            </p>
          )}
          {rolled.settled.changes.length > 0 && (
            <ul className="dice-changes">
              {rolled.settled.changes.map(x => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
          {told}
          <PartyHelp helpers={helpers} />
          {shownDamage}
          {combo}
          {(!current.damage || !damage) && (
            <BoostPicks boosts={onDamage} picked={spend} set={setSpend} />
          )}
          {cardRolls}
          {current.damage && !damage && (
            <>
              <ul className="dice-parts">{moreDamage}</ul>
              {damageKind}
            </>
          )}
          <div className="dice-actions">
            {current.damage && !damage && (
              <Button native>
                <button type="button" className="btn" onClick={doDamage}>
                  Roll damage {damageDice}
                  {extraText(damageExtras)}
                </button>
              </Button>
            )}
            {swap.open && c.play.hope >= rolled.settled.hope && (
              <InsteadOfHope {...{ c, d, mark }} gained={rolled.settled.hope} took={swap.take} />
            )}
            {lucky.open && number !== null && (
              <LuckyNumber {...{ c, d, mark, number }} took={lucky.take} />
            )}
            {turnUp}
            <Button native variant="quiet">
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  setRolled(null)
                  setDamage(null)
                  clearPaid()
                }}
              >
                Roll again
              </button>
            </Button>
          </div>
        </div>
      ) : (
        <div className="dice-body">
          <ul className="dice-parts">
            <li>
              <span>Duality Dice</span>
              <b>2d12</b>
            </li>
            {using && (
              <li>
                <span>{cap(using.t)}</span>
                <b>{signed(using.value)}</b>
              </li>
            )}
            {current.parts.map(p => (
              <li key={p.label}>
                <span>{p.label}</span>
                <b>{signed(p.value)}</b>
              </li>
            ))}
            <StandingLines
              {...{ surge, dice: standing, parts: steady }}
              alone={deals && !reaction && d.stance?.slug === 'isolating'}
            />
            <NumberLine id="dice-other" label="Other modifier" value={other} set={setOther} />
            {current.damage && moreDamage}
          </ul>
          {damageKind}
          <TraitPick any={anyTrait} some={traits} using={using?.t} trait={trait} set={setTrait} />
          <ExperiencePicks
            offered={offered}
            picked={exps}
            set={setExps}
            hope={c.play.hope}
            full={cost >= c.play.hope}
          />
          <BoostPicks
            boosts={boosts.filter(b => onRoll.includes(b) || onDamage.includes(b))}
            picked={spend}
            set={setSpend}
            clear={{ c, mark, keep: say }}
          />
          <PartyPicks
            {...{ c, d, allies, borrowed, borrow, setBorrow, partner, setPartner, cost, reaction }}
          />
          <RollWith
            {...{ advantage, setAdvantage, hungry, reaction, fed }}
            feeds={d.transformation?.slug === 'vampire' && !reaction && c.play.feed > 0}
            setReaction={on => {
              // A Tag Team Roll is an action roll (SRD p.47).
              setPartner(null)
              setReaction(on)
            }}
            setFed={setFeeding}
          />
          {shownDamage}
          {combo}
          <div className="dice-actions dice-go">
            <Button native>
              <button
                type="button"
                className="btn"
                ref={go}
                disabled={cost > c.play.hope || broke}
                onClick={doRoll}
              >
                Roll {fed ? 'd12 + d20' : '2d12'}
                {modifier + surge ? signed(modifier + surge) : ''}
                {extraText(rollExtras)}
              </button>
            </Button>
            {current.damage && !current.focus && (
              <Button native variant="quiet">
                <button type="button" className="btn ghost" onClick={doDamage}>
                  Damage only
                </button>
              </Button>
            )}
            {turnUp}
          </div>
          {cardRolls}
          <OtherDice c={c} d={d} mark={mark} keep={say} told={told} />
        </div>
      )}

      <RollFoot log={log} open={!ask && !rolled} />
    </section>
  )
}
