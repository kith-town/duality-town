/**
 * Steps two and three of the dice tray, for one roll: the choices that change it, what they
 * spend and one Roll button, then the result, what it marked on the sheet and the damage.
 * Each new ask is a new one of these, so nothing carries over from the last roll.
 */

import { Button } from 'kithtown/ui/react/button'
import { type RefObject, useEffect, useMemo, useState } from 'react'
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
import type { Character, Derived, Play, Trait } from './character'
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
import { CardDiceRolls, Done, Go } from './LooseDice'
import { PartyPicks } from './PartyPicks'
import { borrowable, giftsFrom, type Party, tagTeam } from './party'
import { damageDetail, dualityDetail, PartyHelp, RolledFaces, RollMarks } from './RolledFaces'
import type { RollAsk } from './rollAsk'
import { type RollLog, useTableRolls } from './rollLog'
import { inFull } from './rollPicks'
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
import { useResultFocus } from './trayFocus'
import { Facet, NumberLine, Opts } from './trayParts'
import { useRoll } from './useRoll'
import { useRollMark } from './useRollMark'

export function RollSteps({
  c,
  d,
  ask,
  mark,
  depth,
  undo,
  go,
  tray,
  step,
  keep,
  close,
  party
}: {
  c: Character
  d: Derived
  ask: RollAsk
  /** Marks the sheet, as one step Undo can take back. */
  mark: PlayFn
  /** Counts the sheet's marks, less those undone. */
  depth: number
  /** Takes back the sheet's last mark; null with none to take back. */
  undo: (() => void) | null
  /** The tray's own Roll. */
  go: RefObject<HTMLButtonElement | null>
  tray: RefObject<HTMLElement | null>
  /** Told when the roll is made: there is no way back from there. */
  step: (rolled: boolean) => void
  keep: RollLog['keep']
  close: () => void
  /** The campaign's other characters, when this one is assigned to a campaign. */
  party: Party | null | undefined
}) {
  const { say, told } = useTableRolls(keep, c, party)
  /** What a card's dice are counted by: "Hope spent". */
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [exps, setExps] = useState<number[]>(
    ask.experience !== undefined && c.play.hope > 0 ? [ask.experience] : []
  )
  /** An ally's Experience, through Found Family, a Communion Relic or their Tactician. */
  const [borrow, setBorrow] = useState<string | null>(null)
  /** Dice spent on the next roll they fit, by boost: Rally, Slayer, Patron (`classPools.ts`). */
  const [spend, setSpend] = useState<Record<string, number>>({})
  /** A Vampire's Feed token spent on this roll. */
  const [feeding, setFeeding] = useState(false)
  /** The ally a Tag Team Roll is made with: their account. */
  const [partner, setPartner] = useState<string | null>(null)
  const [advantage, setAdvantage] = useState<Advantage>(null)
  const [reaction, setReaction] = useState(ask.reaction ?? false)
  const [other, setOther] = useState(0)
  /** The trait picked, when the roll offers several. */
  const [trait, setTrait] = useState<Trait | null>(null)
  /** Added to the damage roll. */
  const [more, setMore] = useState(0)
  /** Whether "Another modifier" is open. */
  const [extra, setExtra] = useState(false)
  const [rolled, setRolled] = useState<{
    roll: Duality
    advantage: Advantage
    settled: Settled
    reaction: boolean
    honed: boolean
  } | null>(null)
  /** Whether the last roll's Hope can be swapped for something else. */
  const swap = useSwap(depth)
  /** The marks the last roll made. */
  const marks = useRollMark(depth)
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
  /** The stance's damage bonus the ask came with: a shift since then changes it. */
  const [came] = useState(d.stance?.damage ?? 0)

  /** A Vampire without Feed tokens rolls with disadvantage until it feeds (SRD p.45). */
  const fed = feeding && !reaction && c.play.feed > 0
  const left = c.play.feed - (fed ? 1 : 0)
  const hungry = starved({ play: { ...c.play, feed: left } }, d)
  const edge = netAdvantage(advantage, hungry)

  const offered = (ask.experiences ?? d.experiences).filter(e => e.name)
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
  /** A roll that deals damage attacks. */
  const deals = !ask.apart && (!!ask.damage || !!ask.dice?.some(x => x.damage && !x.adds))
  const boosts = boostsFor(c, d, allies).filter(
    b => !b.proficiency || (!reaction && (ask.damage || ask.dice?.some(x => x.proficient)))
  )
  const kind = reaction ? 'reaction' : 'action'
  const onRoll = boosts.filter(b => fits(b, kind, deals || !!ask.open))
  const onDamage = deals
    ? boosts.filter(b => fits(b, 'damage', true) && !(b.proficiency && rolled))
    : []
  const standing = reaction ? [] : standingDice(c, d, deals ? 'attack' : 'action')
  const steady = deals && !reaction ? stanceAttack(d) : []
  const rollExtras = [...extrasOf(onRoll, spend), ...standing]
  const damageExtras = [
    ...extrasOf(onDamage, spend),
    ...(deals ? standingDice(c, d, 'damage') : [])
  ]
  /** Drops these picks: just rolled, they are gone, and the rest wait for the damage. */
  const spentOn = (list: Boost[]) =>
    setSpend(
      Object.fromEntries(Object.entries(spend).filter(([k]) => !list.some(b => b.key === k)))
    )
  /** The traits on offer, best first, and the one the roll uses. */
  const traits = (ask.traits ?? [])
    .map(t => ({ t, value: d.traits[t]?.value ?? 0 }))
    .sort((a, b) => b.value - a.value)
  const using = traits.find(x => x.t === trait) ?? traits[0]
  const modifier =
    (using?.value ?? 0) +
    [...ask.parts, ...steady].reduce((n, p) => n + p.value, 0) +
    chosen.reduce((n, e) => n + e.value, 0) +
    (lent?.value ?? 0) +
    other

  const magic = asMagic && ask.damage?.magic
  /** Honed: a Focus paid before the attack roll, or with the damage alone. */
  const honed = rolled ? rolled.honed : !!spend.honed && onDamage.some(b => b.proficiency)
  const die = unstoppableOf(c, d)
  const unstoppable = deals ? (die?.held ?? 0) : 0
  const shifted = (d.stance?.damage ?? 0) - came + unstoppable
  const baseDice = addFlat(magic || (ask.damage?.notation ?? ''), more + shifted)
  const damageDice = honed ? oneMoreProficiency(baseDice, d.proficiency) : baseDice
  const damageType = ask.damage?.magic ? (magic ? 'magic' : 'physical') : ask.damage?.type

  /** A stance changes an attack's damage, not a reaction's. */
  const style = (rolled ? rolled.reaction : reaction) ? undefined : stanceStyle(d)
  /** And the weapon's own: Powerful and Massive. */
  const attackStyle = ask.damage?.extra ? { ...style, extra: (style?.extra ?? 0) + 1 } : style

  const surge = reaction ? 0 : surgeOf(c, d)
  const broke = !!ask.focus && (focusOf(c, d)?.held ?? 0) < (honed ? 2 : 1)
  const doRoll = () => {
    if (cost > c.play.hope || broke) return
    const extra = throwExtras(rollExtras)
    const r = rollDuality(modifier + surge + extra.total, edge, fed)
    const settled = settleRoll(c, d, r, {
      ...stakes,
      boosts: onRoll,
      picked: spend,
      fed,
      focus: ask.focus,
      extra: [...(surge ? [`Wild Surge Die: +${surge}`] : []), ...extra.lines]
    })
    mark(settled.patch)
    marks.made(Object.entries(settled.patch).some(([k, v]) => c.play[k as keyof Play] !== v))
    spentOn(onRoll)
    setRolled({ roll: r, advantage: edge, settled, reaction, honed })
    swap.offer(r.outcome !== 'fear' && !reaction)
    const pattern = patternHit(c, d, r)
    setNumber(pattern)
    lucky.offer(pattern !== null)
    setTurned(true)
    setDamage(null)
    const { label } = ask
    say(
      {
        label: team ? `${label} (Tag Team)` : label,
        result: headline(r),
        detail: dualityDetail(r, edge),
        tone: r.outcome
      },
      settled.fear,
      settled.changes
    )
  }
  /** The allies whose features can still change this result. */
  const helpers = rolled ? helpersFor(gifts, rolled.roll, rolled.reaction) : []

  const doDamage = () => {
    if (!ask.damage) return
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
    if (Object.keys(paid).length) mark(paid, extra.lines.join(', '))
    spentOn(onDamage)
    setDamage(dmg)
    setTurned(false)
    setHits(n => n + 1)
    say({
      label: `${ask.label.replace(/ attack$/, '')} damage`,
      result: `${dmg.total} ${damageType}`,
      detail: damageDetail(dmg),
      tone: 'damage'
    })
  }

  // One hook for both, so only one of them is in the air at a time.
  const press = useRoll((what: 'roll' | 'damage') => (what === 'roll' ? doRoll() : doDamage()))
  const pressDamage = () => press('damage')

  /** What else goes into the damage, said before it is rolled. */
  const moreDamage = (unstoppable > 0 || !!ask.damage?.extra) && (
    <ul className="dice-parts">
      {unstoppable > 0 && (
        <li>
          <span>Unstoppable Die, to damage</span>
          <b>+{unstoppable}</b>
        </li>
      )}
      {ask.damage?.extra && (
        <li>
          <span>{ask.damage.extra}: one more damage die, the lowest dropped</span>
        </li>
      )}
    </ul>
  )
  const damageKind = ask.damage?.magic && (
    <Opts legend="Damage type">
      <Facet on={!asMagic} onClick={() => setAsMagic(false)}>
        Physical
      </Facet>
      <Facet on={asMagic} onClick={() => setAsMagic(true)}>
        Magic
      </Facet>
    </Opts>
  )
  const shownDamage = damage && ask.damage && (
    <p className="dice-damage">
      <b>{inFull(`${damage.total}`, damage.type ?? '')} damage</b>{' '}
      <span>{damageDetail(damage)}</span>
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
  const cardRolls = ask.dice && (
    <CardDiceRolls
      counts={counts}
      setCounts={setCounts}
      after={rolled}
      label={ask.label.replace(/^Spellcast: /, '')}
      dice={plusDamage(
        honed ? oneMoreDie(ask.dice, d.proficiency) : ask.dice,
        ask.apart ? 0 : shifted
      )}
      critical={ask.only ? null : rolled?.roll.outcome === 'critical' && !rolled.reaction}
      keep={say}
      told={rolled ? null : told}
      most={ask.favor === 'each' ? (favor?.held ?? 0) : undefined}
      disabled={
        (!!ask.favor && !favor?.held) ||
        (!!ask.use && used.includes(ask.use)) ||
        (!!ask.ends && !c.play.counters?.[ask.ends])
      }
      onRoll={(n, deals) => {
        const paid = {
          ...(ask.favor && favor ? spendFavor(c.play, favor, ask.favor === 'each' ? n : 1) : {}),
          ...(ask.use ? { used: [...used, ask.use] } : {}),
          ...(ask.ends ? switchForm(c.play, ask.ends, false) : {})
        }
        const extra = deals ? throwExtras(damageExtras, style) : null
        const patch = { ...paid, ...(deals ? payAll({ ...c.play, ...paid }, onDamage, spend) : {}) }
        if (Object.keys(patch).length) mark(patch, ask.label)
        if (deals) {
          spentOn(onDamage)
          setTurned(false)
        }
        return extra
      }}
      extraText={extraText(damageExtras)}
      style={ask.apart ? undefined : style}
    />
  )
  const combo = (ask.combo || (ask.damage?.melee && damage)) && (
    <ComboStrike
      key={hits}
      {...{ c, d, mark }}
      keep={say}
      base={ask.combo ? undefined : damage?.total}
    />
  )

  /** What the roll takes from the sheet as it is made. */
  const spends = [
    ...(cost ? [`${cost} Hope`] : []),
    ...(ask.focus ? ['a Focus'] : []),
    ...(fed ? ['a Feed token'] : []),
    ...onRoll.flatMap(b => {
      const n = b.free ? 0 : Math.min(b.most, spend[b.key] ?? 0)
      if (!n) return []
      return [b.proficiency ? 'a Focus' : n > 1 ? `${n} ${b.name}` : `a ${b.name}`]
    })
  ]
  /** A die that goes on either roll is spent by the first: the attack. */
  const later = [
    ...extrasOf(
      onDamage.filter(b => !onRoll.includes(b)),
      spend
    ),
    ...(deals ? standingDice(c, d, 'damage') : [])
  ]
  const bonus = modifier + surge
  /** The roll's own numbers, as the choices leave them. */
  const facts = [
    ...(ask.range ? [['Range', ask.range]] : []),
    [
      ask.damage ? 'Attack' : 'Roll',
      `${fed ? 'd12 + d20' : '2d12'}${bonus ? ` ${signed(bonus)}` : ''}${extraText(rollExtras)}`
    ],
    ...(ask.damage ? [['Damage', inFull(damageDice, damageType ?? '') + extraText(later)]] : [])
  ]
  const standsAlone = deals && !reaction && d.stance?.slug === 'isolating'
  useResultFocus(tray, rolled, `${hits}${marks.undone}`)
  const done = !!rolled || !!damage
  useEffect(() => step(done), [done])

  /** `closed`: what closing it clears. */
  const another = (closed: () => void) => (
    <Facet
      on={extra}
      onClick={() => {
        // Closed, nothing it held is left in the roll unseen.
        setExtra(!extra)
        closed()
      }}
    >
      Another modifier…
    </Facet>
  )
  const damageLine = (
    <NumberLine id="dice-more" label="Damage modifier" value={more} set={setMore} />
  )

  if (ask.only)
    return (
      <div className="win-body">
        <BoostPicks boosts={onDamage} picked={spend} set={setSpend} />
        {cardRolls ?? told}
        {turnUp && <div className="dice-actions">{turnUp}</div>}
        {combo}
        <Go>
          <Done onClick={close} />
        </Go>
      </div>
    )
  if (rolled || damage)
    return (
      <div className="win-body">
        {rolled && <RolledFaces roll={rolled.roll} advantage={rolled.advantage} />}
        {rolled && rolled.roll.outcome !== 'critical' && (
          <p className="dice-tell">
            Tell your GM <b>{rolled.roll.total}</b>. It succeeds if it meets their Difficulty.
          </p>
        )}
        {rolled && rolled.settled.changes.length > 0 && (
          <RollMarks changes={rolled.settled.changes} {...marks} undo={undo} />
        )}
        {told}
        <PartyHelp helpers={helpers} />
        {shownDamage}
        {combo}
        {!damage && <BoostPicks boosts={onDamage} picked={spend} set={setSpend} />}
        {cardRolls}
        {!damage && moreDamage}
        {!damage && damageKind}
        {ask.damage && !damage && <Opts legend="Damage with">{another(() => setMore(0))}</Opts>}
        {ask.damage && !damage && extra && <ul className="dice-parts">{damageLine}</ul>}
        <div className="dice-actions">
          {rolled && swap.open && c.play.hope >= rolled.settled.hope && (
            <InsteadOfHope
              {...{ c, d, mark }}
              gained={rolled.settled.hope}
              strained={rolled.settled.strained}
              took={swap.take}
            />
          )}
          {lucky.open && number !== null && (
            <LuckyNumber {...{ c, d, mark, number }} took={lucky.take} />
          )}
          {turnUp}
        </div>
        <Go>
          {ask.damage && !damage && (
            <Button native>
              <button
                type="button"
                className="btn"
                title={inFull(damageDice, damageType ?? '') + extraText(damageExtras)}
                onClick={pressDamage}
              >
                It hits: roll damage{extraText(damageExtras)}
              </button>
            </Button>
          )}
          <Done onClick={close} />
        </Go>
      </div>
    )
  return (
    <div className="win-body">
      <dl className="dice-facts">
        {facts.map(([k, v]) => (
          <div key={k} className="figure">
            <dt className="figure-name">{k}</dt>
            <dd className="num">{v}</dd>
          </div>
        ))}
      </dl>
      {(surge > 0 || standing.length > 0 || steady.length > 0 || standsAlone) && (
        <ul className="dice-parts">
          <StandingLines {...{ surge, dice: standing, parts: steady }} alone={standsAlone} />
        </ul>
      )}
      <TraitPick some={traits} using={using?.t} set={setTrait} />
      <ExperiencePicks
        offered={offered}
        picked={exps}
        set={setExps}
        hope={c.play.hope}
        full={cost >= c.play.hope}
      />
      <BoostPicks
        boosts={boosts.filter(b => onRoll.includes(b) || (extra && onDamage.includes(b)))}
        picked={spend}
        set={setSpend}
        clear={{ c, mark, keep: say }}
      />
      <PartyPicks
        {...{ c, d, allies, borrowed, borrow, setBorrow, partner, setPartner, cost, reaction }}
      />
      <RollWith
        {...{ advantage, setAdvantage, hungry, reaction, fed }}
        reacts={!ask.damage}
        feeds={d.transformation?.slug === 'vampire' && !reaction && c.play.feed > 0}
        setReaction={on => {
          // A Tag Team Roll is an action roll (SRD p.47).
          setPartner(null)
          setReaction(on)
        }}
        setFed={setFeeding}
      >
        {another(() => {
          setOther(0)
          setMore(0)
          spentOn(onDamage.filter(b => !onRoll.includes(b)))
        })}
      </RollWith>
      {extra && (
        <ul className="dice-parts">
          <NumberLine id="dice-other" label="Roll modifier" value={other} set={setOther} />
          {ask.damage && damageLine}
        </ul>
      )}
      {damageKind}
      {extra && ask.damage && !ask.focus && (
        <>
          {moreDamage}
          <div className="dice-actions">
            <Button native variant="quiet">
              <button type="button" className="btn ghost" onClick={pressDamage}>
                Roll only the damage
              </button>
            </Button>
          </div>
        </>
      )}
      {cardRolls && (
        <Opts legend={<>Or roll only the card’s dice</>}>
          <div className="dice-alone">
            {cardRolls}
            {turnUp}
          </div>
        </Opts>
      )}
      <Go
        cost={
          broke
            ? 'You hold too little Focus'
            : spends.length > 0 && `Spends ${spends.join(' and ')}`
        }
      >
        <Button native>
          <button
            type="button"
            className="btn"
            ref={go}
            disabled={cost > c.play.hope || broke}
            onClick={() => press('roll')}
          >
            Roll
          </button>
        </Button>
      </Go>
    </div>
  )
}
