/**
 * The sheet's dice: a Dice button in the sheet's name bar (and in its compact bar
 * once that has scrolled away), opening one tray in the corner of the screen.
 *
 * A trait, a weapon or a card asks for a roll; the tray shows what goes into it,
 * takes the choices made at the table (an Experience for a Hope, advantage, a
 * reaction roll), rolls, and marks the sheet with what the roll gives. The last
 * rolls of the session stay listed underneath.
 */

import { roll } from '@randsum/roller'
import { Button } from 'kithtown/ui/react/button'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CardDice } from './cardDice'
import type { Character, Derived, Trait } from './character'
import { helpersFor } from './helpers'
import { CardDiceRolls, OtherDice } from './LooseDice'
import { cap } from './marks'
import { borrowable, giftsFrom, type Party, RALLY_USE, ralliesFor, tagTeam } from './party'
import { DieGlyph, type RollLog, useTableRolls } from './rollLog'
import {
  type Advantage,
  type Damage,
  type Duality,
  gains,
  headline,
  rollDamage,
  rollDuality
} from './rolls'
import type { PlayFn } from './Sheet'
import { addFlat, signed } from './stats'
import { Facet, NumberLine, Opts } from './trayParts'

/** What a place on the sheet asks the tray to roll. */
export type RollAsk = {
  /** "Agility", "Longsword attack", "Spellcast: Book of Ava". */
  label: string
  /** What the sheet adds, part by part. Empty for a bare roll. */
  parts: { label: string; value: number }[]
  /** Traits to choose one from, when the roll does not name its trait: Brawler's Strike. */
  traits?: Trait[]
  /** An attack's damage: rolled after the attack, on request. */
  damage?: {
    notation: string
    type: string
    /** The dice when it is dealt as magic, for a weapon that can deal either and differs. */
    magic?: string
  }
  /** Experiences to offer in place of the character's own: a companion's. */
  experiences?: { index: number; name: string; value: number }[]
  /** Experiences already picked when the tray opens. */
  picked?: number[]
  /** Opens as a reaction roll: no Hope, no Fear. */
  reaction?: boolean
  /** The dice a domain card's text asks for, rolled one by one. */
  dice?: CardDice[]
  /** Only those dice: the card asks for no Duality roll. */
  only?: boolean
}

const dualityDetail = (r: Duality, advantage: Advantage) =>
  [
    `Hope ${r.hope}`,
    `Fear ${r.fear}`,
    ...(advantage
      ? [`${advantage === 'advantage' ? 'Advantage' : 'Disadvantage'} ${signed(r.die)}`]
      : []),
    ...(r.modifier ? [`Modifier ${signed(r.modifier)}`] : [])
  ].join(' · ') + (r.outcome === 'critical' ? ` · total ${r.total}` : '')

const damageDetail = (d: Damage) =>
  [
    d.rolled.map(x => `d${x.sides}: ${x.value}`).join(', '),
    ...(d.flat ? [signed(d.flat)] : []),
    ...(d.critical ? [`+${d.critical} critical`] : [])
  ].join(' · ')

export function DiceTray({
  c,
  d,
  ask,
  setAsk,
  mark,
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
  open: boolean
  setOpen: (open: boolean) => void
  rolls: RollLog
  /** The campaign's other characters, when this one is assigned to a campaign. */
  party?: Party | null
}) {
  const [exps, setExps] = useState<number[]>([])
  /** An ally's Experience, through Found Family, a Communion Relic or their Tactician. */
  const [borrow, setBorrow] = useState<string | null>(null)
  /** The Rally Die to spend: the account of the Bard it came from, or `own`. */
  const [rallier, setRallier] = useState<string | null>(null)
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
    changes: string[]
    reaction: boolean
  } | null>(null)
  /** A weapon that deals either type, used for magic damage. */
  const [asMagic, setAsMagic] = useState(false)
  const [damage, setDamage] = useState<Damage | null>(null)
  const { say, told } = useTableRolls(keep, c, party)
  /** Counts the asks, so what one card rolled never shows under the next. */
  const [asks, setAsks] = useState(0)
  const go = useRef<HTMLButtonElement>(null)

  /** What a roll pays for is chosen again for each roll: nothing carries over unpaid. */
  const clearPaid = () => {
    setExps([])
    setBorrow(null)
    setRallier(null)
    setPartner(null)
  }

  // A new ask opens the tray with a clean slate.
  useEffect(() => {
    if (!ask) return
    setAsks(n => n + 1)
    setOpen(true)
    clearPaid()
    setExps(ask.picked ?? [])
    setTrait(null)
    setMore(0)
    setAsMagic(false)
    setAdvantage(null)
    setReaction(ask.reaction ?? false)
    setOther(0)
    setRolled(null)
    setDamage(null)
    go.current?.focus()
  }, [ask])

  const close = () => {
    setOpen(false)
    setAsk(null)
    setRolled(null)
    setReaction(false)
    clearPaid()
  }

  const current: RollAsk = ask ?? { label: 'Duality Roll', parts: [] }
  const offered = (current.experiences ?? d.experiences).filter(e => e.name)
  const chosen = offered.filter(e => exps.includes(e.index))
  const allies = party?.allies ?? []
  const gifts = useMemo(() => giftsFrom(party?.allies ?? []), [party])
  const borrowed = party ? borrowable(c, d, allies) : []
  const lent = borrowed.find(b => b.key === borrow) ?? null
  const rallies = ralliesFor(c, d, allies)
  const rallyFrom = rallies.find(r => r.from === rallier)
  const rally = rallyFrom?.sides ?? null
  const team = allies.find(a => a.account === partner) ?? null
  const teamTerms = team ? tagTeam(c, d, team) : null
  /** Hope this roll spends before it is rolled. */
  const cost = chosen.length + (lent ? 1 : 0) + (teamTerms?.cost ?? 0)
  /** The traits on offer, best first, and the one the roll uses. */
  const traits = (current.traits ?? [])
    .map(t => ({ t, value: d.traits[t]?.value ?? 0 }))
    .sort((a, b) => b.value - a.value)
  const using = traits.find(x => x.t === trait) ?? traits[0]
  const modifier =
    (using?.value ?? 0) +
    current.parts.reduce((n, p) => n + p.value, 0) +
    chosen.reduce((n, e) => n + e.value, 0) +
    (lent?.value ?? 0) +
    other

  const magic = asMagic && current.damage?.magic
  const damageDice = addFlat(magic || (current.damage?.notation ?? ''), more)
  const damageType = current.damage?.magic ? (magic ? 'mag' : 'phy') : current.damage?.type

  const doRoll = () => {
    const rallied = rally ? roll(`1d${rally}`).total : 0
    const r = rollDuality(modifier + rallied, advantage)
    const gain = gains(r.outcome, reaction)
    const spent = cost
    if (spent > c.play.hope) return
    const hope = Math.min(d.hopeMax, c.play.hope - spent + gain.hope)
    const stress = Math.max(0, c.play.stress - gain.stress)
    const teamName = team ? team.c.name || team.player : ''
    const used = [
      ...(c.play.used ?? []),
      ...(lent?.use ? [lent.use] : []),
      ...(teamTerms?.use ? [teamTerms.use] : []),
      ...(rallyFrom ? [RALLY_USE(rallyFrom.from)] : [])
    ]
    const fear = r.outcome === 'fear' && !reaction ? (team ? 2 : 1) : 0
    const changes = [
      ...(chosen.length
        ? [`${chosen.length} Hope spent on ${chosen.map(e => e.name).join(' and ')}`]
        : []),
      ...(lent ? [`A Hope spent on ${lent.ally}'s ${lent.name} (${lent.via})`] : []),
      ...(rally ? [`Rally Die d${rally}: ${signed(rallied)}`] : []),
      ...(team && teamTerms
        ? [
            `Tag Team with ${teamName}: ${teamTerms.cost} Hope spent. They roll too; choose one roll for both`
          ]
        : []),
      ...(gain.hope
        ? [c.play.hope - spent >= d.hopeMax ? 'Hope is already full' : 'Gained a Hope']
        : []),
      ...(team && r.outcome !== 'fear' ? [`${teamName} gains a Hope too, on their sheet`] : []),
      ...(gain.stress && c.play.stress > 0 ? ['Cleared a Stress'] : []),
      ...(fear ? [team ? 'The GM gains a Fear for each of you (2)' : 'The GM gains a Fear'] : []),
      ...(reaction ? ['Reaction roll: no Hope or Fear'] : [])
    ]
    mark({ hope, stress, ...(used.length !== (c.play.used ?? []).length ? { used } : {}) })
    setRolled({ roll: r, advantage, changes, reaction })
    setDamage(null)
    say(
      {
        label: team ? `${current.label} (Tag Team)` : current.label,
        result: headline(r),
        detail: dualityDetail(r, advantage),
        tone: r.outcome
      },
      fear
    )
  }
  /** The allies whose features can still change this result. */
  const helpers = rolled ? helpersFor(gifts, rolled.roll, rolled.reaction) : []

  const doDamage = () => {
    if (!current.damage) return
    const dmg = rollDamage(damageDice, rolled?.roll.outcome === 'critical')
    if (!dmg) return
    setDamage(dmg)
    say({
      label: `${current.label.replace(/ attack$/, '')} damage`,
      result: `${dmg.total} ${damageType}`,
      detail: damageDetail(dmg),
      tone: 'damage'
    })
  }

  /** A result already shown was rolled as the other type: it goes. */
  const dealAs = (magic: boolean) => {
    setAsMagic(magic)
    setDamage(null)
  }
  const moreDamage = (
    <NumberLine id="dice-more" label="Damage modifier" value={more} set={setMore} />
  )
  const damageKind = current.damage?.magic && (
    <Opts legend="Damage type">
      <Facet on={!asMagic} onClick={() => dealAs(false)}>
        Physical
      </Facet>
      <Facet on={asMagic} onClick={() => dealAs(true)}>
        Magic
      </Facet>
    </Opts>
  )
  const shownDamage = damage && current.damage && (
    <p className="dice-damage" aria-live="polite">
      <b>
        {damage.total} {damageType}
      </b>{' '}
      damage <span>{damageDetail(damage)}</span>
    </p>
  )

  /** The card's own dice, a critical success adding their highest to damage. */
  const cardRolls = current.dice && (
    <CardDiceRolls
      key={asks}
      after={rolled}
      label={current.label.replace(/^Spellcast: /, '')}
      dice={current.dice}
      critical={current.only ? null : rolled?.roll.outcome === 'critical' && !rolled.reaction}
      keep={say}
      told={rolled ? null : told}
    />
  )

  if (!open) return null

  return (
    <section className="dice" aria-label="Dice">
      <header className="dice-head">
        <DieGlyph />
        <h2>{current.label}</h2>
        <Button native>
          <button type="button" className="dice-close" aria-label="Close the dice" onClick={close}>
            ×
          </button>
        </Button>
      </header>

      {current.only ? (
        <div className="dice-body">{cardRolls}</div>
      ) : rolled ? (
        <div className="dice-body" aria-live="polite">
          <p className={`dice-result ${rolled.roll.outcome}`}>{headline(rolled.roll)}</p>
          <p className="dice-faces">
            <span className="face hope">
              <small>Hope</small>
              {rolled.roll.hope}
            </span>
            <span className="face fear">
              <small>Fear</small>
              {rolled.roll.fear}
            </span>
            {rolled.advantage && (
              <span className="face">
                <small>{rolled.advantage === 'advantage' ? 'Adv' : 'Dis'}</small>
                {signed(rolled.roll.die)}
              </span>
            )}
            <span className="face flat">
              <small>Mod</small>
              {signed(rolled.roll.modifier)}
            </span>
            <span className="face total">
              <small>Total</small>
              {rolled.roll.total}
            </span>
          </p>
          {rolled.changes.length > 0 && (
            <ul className="dice-changes">
              {rolled.changes.map(x => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
          {told}
          {helpers.length > 0 && (
            <div className="dice-allies">
              <h3>The party can step in</h3>
              <ul>
                {helpers.map(({ gift: g, when }) => (
                  <li key={`${g.ally.account}:${g.rule.name}`} className={g.blocked ? 'off' : ''}>
                    <b>
                      {g.ally.c.name || g.ally.player}: {g.rule.name}
                    </b>
                    <span>
                      {when}
                      {g.blocked ? ` (${g.blocked})` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {shownDamage}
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
                </button>
              </Button>
            )}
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
            <NumberLine id="dice-other" label="Other modifier" value={other} set={setOther} />
            {current.damage && moreDamage}
          </ul>
          {damageKind}
          {traits.length > 1 && (
            <Opts legend={<>Trait</>}>
              {traits.map(({ t, value }) => (
                <Facet key={t} on={using?.t === t} onClick={() => setTrait(t)}>
                  {cap(t)} {signed(value)}
                </Facet>
              ))}
            </Opts>
          )}
          {offered.length > 0 && (
            <Opts
              legend={
                <>
                  Experiences <small>a Hope each, {c.play.hope} held</small>
                </>
              }
            >
              {offered.map(e => {
                const on = exps.includes(e.index)
                return (
                  <Facet
                    key={e.index}
                    on={on}
                    disabled={!on && cost >= c.play.hope}
                    onClick={() =>
                      setExps(on ? exps.filter(i => i !== e.index) : [...exps, e.index])
                    }
                  >
                    {e.name} {signed(e.value)}
                  </Facet>
                )
              })}
            </Opts>
          )}
          {borrowed.length > 0 && (
            <Opts
              legend={
                <>
                  An ally’s Experience <small>a Hope, one at a time</small>
                </>
              }
            >
              {borrowed.map(b => {
                const on = borrow === b.key
                return (
                  <Facet
                    key={b.key}
                    on={on}
                    disabled={!on && (cost >= c.play.hope || (!!lent && !on))}
                    title={
                      b.via === 'Tactician'
                        ? `When ${b.ally} Helps you (their Tactician)`
                        : `${b.via}: once per rest`
                    }
                    onClick={() => setBorrow(on ? null : b.key)}
                  >
                    {b.name} {signed(b.value)} <small>{b.ally}</small>
                  </Facet>
                )
              })}
            </Opts>
          )}
          {(rallies.length > 0 || allies.length > 0) && (
            <Opts legend={<>With the party</>}>
              {rallies.map(r => {
                const on = rallier === r.from
                return (
                  <Facet
                    key={r.from}
                    on={on}
                    title={
                      r.from === 'own'
                        ? 'Spend your own Rally Die: it is added to the roll'
                        : `Spend the Rally Die ${r.name} gave you: it is added to the roll`
                    }
                    onClick={() => setRallier(on ? null : r.from)}
                  >
                    Rally Die d{r.sides} <small>{r.name}</small>
                  </Facet>
                )
              })}
              {allies.map(a => {
                const t = tagTeam(c, d, a)
                const on = partner === a.account
                const name = a.c.name || a.player
                return (
                  <Facet
                    key={a.account}
                    on={on}
                    disabled={
                      !on && (!t.use || cost + t.cost > c.play.hope || !!partner || reaction)
                    }
                    title={
                      t.use
                        ? `Tag Team Roll with ${name}: ${t.cost} Hope`
                        : 'Your Tag Team Rolls this session are spent'
                    }
                    onClick={() => setPartner(on ? null : a.account)}
                  >
                    Tag Team: {name} <small>{t.cost} Hope</small>
                  </Facet>
                )
              })}
            </Opts>
          )}
          <Opts legend={<>Roll with</>}>
            {(['advantage', 'disadvantage'] as const).map(a => (
              <Facet
                key={a}
                on={advantage === a}
                onClick={() => setAdvantage(advantage === a ? null : a)}
              >
                {a === 'advantage' ? 'Advantage' : 'Disadvantage'}
              </Facet>
            ))}
            <Facet
              on={reaction}
              title="A reaction roll gains no Hope and gives the GM no Fear"
              onClick={() => {
                // A Tag Team Roll is an action roll (SRD p.47).
                setPartner(null)
                setReaction(!reaction)
              }}
            >
              Reaction roll
            </Facet>
          </Opts>
          {shownDamage}
          <div className="dice-actions">
            <Button native>
              <button
                type="button"
                className="btn"
                ref={go}
                disabled={cost > c.play.hope}
                onClick={doRoll}
              >
                Roll 2d12{modifier ? signed(modifier) : ''}
                {rally ? ` + d${rally}` : ''}
              </button>
            </Button>
            {current.damage && (
              <Button native variant="quiet">
                <button type="button" className="btn ghost" onClick={doDamage}>
                  Damage only
                </button>
              </Button>
            )}
          </div>
          {cardRolls}
          <OtherDice c={c} d={d} mark={mark} keep={say} told={told} />
        </div>
      )}

      {log.length > 0 && (
        <details className="dice-log" open={!ask && !rolled}>
          <summary>Rolls this session ({log.length})</summary>
          <ol>
            {log.map(e => (
              <li key={e.id} className={e.tone}>
                <span>{e.label}</span>
                <b>{e.result}</b>
                <small>{e.detail}</small>
              </li>
            ))}
          </ol>
        </details>
      )}
      <p className="dice-credit">
        Rolled with 👹 with{' '}
        <a href="https://randsum.dev" rel="noopener">
          RANDSUM
        </a>
      </p>
    </section>
  )
}
