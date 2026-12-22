/** What single class, subclass and transformation features do on their own card: their rolls, dice and switches. */
import { roll as rollDice } from '@randsum/roller'
import type { ReactNode } from 'react'
import { diceContext } from './cardDice'
import { MAX_FEED, TRAITS } from './character'
import {
  type Form,
  favorOf,
  focusOf,
  formOf,
  holdPool,
  patronDie,
  prayerCount,
  rollPrayer,
  spendFavor,
  switchForm
} from './classPools'
import type { Desk } from './desk'
import { Mini } from './Mini'
import { Track } from './marks'
import { heldFeatures } from './party'
import { useKey } from './rests'
import { StancePanel } from './StancePanel'
import { signed } from './stats'
import { updateCharacter } from './store'

/** The Prayer Dice as they fell (SRD p.24): pick the ones to spend, then what they buy. */
function PrayerDice({ desk: { c, d, play } }: { desk: Desk }) {
  const dice = c.play.prayer ?? []
  const spent = !!c.play.prayer && dice.length === 0
  const n = prayerCount(d) ?? 0
  const spend = (at: number, forHope: boolean) => {
    const value = dice[at] ?? 0
    play(
      {
        prayer: dice.filter((_, i) => i !== at),
        ...(forHope ? { hope: Math.min(d.hopeMax, c.play.hope + value) } : {})
      },
      `Spent a Prayer Die: ${value}`
    )
  }
  return (
    <span className="prayer">
      {dice.map((v, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: dice have no name but their place
        <span className="prayer-die" key={i}>
          <b>{v}</b>
          <Mini
            label={`Spend the ${v} on a roll or against damage`}
            title={`Add ${v} to a roll after it is made, or take ${v} off incoming damage`}
            onClick={() => spend(i, false)}
          >
            Spend
          </Mini>
          <Mini
            label={`Spend the ${v} for Hope`}
            title={`Gain ${v} Hope`}
            disabled={c.play.hope >= d.hopeMax}
            onClick={() => spend(i, true)}
          >
            Hope
          </Mini>
        </span>
      ))}
      {spent && n > 0 && <span>All spent until the next session</span>}
      {!c.play.prayer && (
        <Mini
          disabled={n === 0}
          title={
            n
              ? 'At the start of each session; Start a new session rolls them too'
              : 'Equal to your Seraph Spellcast trait, which is 0 or lower'
          }
          onClick={() =>
            play({ prayer: rollPrayer(d, () => rollDice('1d4').total) ?? [] }, 'Rolled Prayer Dice')
          }
        >
          Roll {n}d4 Prayer Dice
        </Mini>
      )}
    </span>
  )
}

/** The patron's name and sphere of influence, which the SRD has a Warlock write on the sheet (p.26). */
function PatronLines({ desk: { c, d, readOnly } }: { desk: Desk }) {
  const patron = c.patron ?? { name: '', sphere: '' }
  const set = (patch: Partial<typeof patron>) =>
    updateCharacter(c.id, x => ({
      ...x,
      patron: { name: '', sphere: '', ...x.patron, ...patch }
    }))
  return (
    <span className="patron">
      {(['name', 'sphere'] as const).map(k => {
        const label = k === 'name' ? 'Patron' : 'Sphere of influence'
        return readOnly ? (
          patron[k] && (
            <span key={k}>
              {label} <b>{patron[k]}</b>
            </span>
          )
        ) : (
          <label key={k}>
            {label}
            <input value={patron[k]} maxLength={80} onChange={e => set({ [k]: e.target.value })} />
          </label>
        )
      })}
      <span>
        Patron Die <b>d{patronDie(d)}</b>
      </span>
    </span>
  )
}

/** A form that changes every roll until it ends: Wolf Form for a Stress, Patron's Fury for a Favor. */
function FormSwitch({ form, desk: { c, d, play } }: { form: Form; desk: Desk }) {
  const now = formOf(c, d, form)
  if (!now) return null
  const favor = form === 'Patron’s Fury' ? favorOf(c, d) : null
  const broke = favor ? !favor.held : c.play.stress >= d.stress.value
  return (
    <span className="feed">
      {now.on ? (
        <>
          <b>{form} is on</b>
          <Mini onClick={() => play(switchForm(c.play, now.key, false), `${form} ended`)}>End</Mini>
        </>
      ) : (
        <Mini
          disabled={broke}
          onClick={() =>
            play(
              {
                ...(favor ? {} : { stress: c.play.stress + 1 }),
                ...switchForm(
                  favor ? { ...c.play, ...spendFavor(c.play, favor, 1) } : c.play,
                  now.key,
                  true
                )
              },
              `${form} is on`
            )
          }
        >
          {favor ? 'Start: a Favor' : 'Enter: a Stress'}
        </Mini>
      )}
    </span>
  )
}

/** Whatever a feature's card does beyond its uses and its counter; null for most. */
export function classExtra(name: string, desk: Desk): ReactNode {
  const { c, d, play, roll } = desk
  const patron = { sides: patronDie(d), flat: 0, type: '', damage: false }
  switch (name) {
    case 'Combo Strike':
      return d.comboDie ? (
        <span className="feed">
          Combo Die <b>{d.comboDie}</b>
          <Mini
            label="Roll a combo strike"
            title="After a Melee weapon's damage: mark a Stress and roll the Combo Die"
            onClick={() => roll({ label: 'Combo Strike', parts: [], only: true, combo: true })}
          >
            Roll
          </Mini>
        </span>
      ) : null
    case 'Prayer Dice':
      return <PrayerDice desk={desk} />
    case 'Stance Fighter':
      return <StancePanel desk={desk} />
    case 'Keen Defenses': {
      const focus = focusOf(c, d)
      return focus ? (
        <Mini
          title="When you are targeted by an attack: the bonus is against that attack"
          disabled={!focus.held}
          onClick={() =>
            play(holdPool(c.play, focus, focus.held - 1), `+${d.tier} Evasion against the attack`)
          }
        >
          +{d.tier} Evasion: a Focus
        </Mini>
      ) : null
    }
    case 'Focus Cannon': {
      const notation = `${d.proficiency}d20${signed(3 + (diceContext(d).damage ?? 0))}`
      return (
        <Mini
          label="Roll Focus Cannon"
          title={`Instinct Roll within Far range, for a Focus: damage ${notation} magic`}
          disabled={!focusOf(c, d)?.held}
          onClick={() =>
            roll({
              label: name,
              parts: [],
              traits: ['instinct'],
              damage: { notation, type: 'mag' },
              focus: true
            })
          }
        >
          Roll
        </Mini>
      )
    }
    case 'Patron’s Pact':
      return <PatronLines desk={desk} />
    case 'Wolf Form':
    case 'Patron’s Fury':
      return <FormSwitch form={name} desk={desk} />
    case 'Howling Rampage': {
      const wolf = formOf(c, d, 'Wolf Form')
      return wolf?.on ? (
        <Mini
          label="Roll Howling Rampage"
          title={`When you mark your last Stress: ${d.tier}d20 physical damage, then Wolf Form ends`}
          onClick={() =>
            roll({
              label: name,
              parts: [],
              only: true,
              dice: [{ count: d.tier, sides: 20, flat: 0, type: 'phy', damage: true }],
              ends: wolf.key,
              apart: true
            })
          }
        >
          Roll
        </Mini>
      ) : null
    }
    case 'Deathless Embrace':
    case 'Otherworldly Ire':
    case 'Deadly Vengeance': {
      const once = name === 'Deadly Vengeance'
      const owner = heldFeatures(d).find(f => f.name === name)?.owner
      const use = once || !owner ? undefined : useKey('rest', owner, 0)
      return (
        <Mini
          label={`Roll ${name}`}
          title={`Patron Dice, d${patron.sides} each: ${once ? 'a Favor for all of them' : 'a Favor each'}`}
          disabled={!favorOf(c, d)?.held || (!!use && (c.play.used ?? []).includes(use))}
          onClick={() =>
            roll({
              label: name,
              parts: [],
              only: true,
              favor: once ? 'once' : 'each',
              ...(use ? { use } : {}),
              dice: [
                {
                  ...patron,
                  count: 1,
                  per: once ? 'Hit Points marked' : 'Favor spent',
                  ...(name === 'Otherworldly Ire' ? { high: true } : { over: 4 })
                }
              ]
            })
          }
        >
          Roll
        </Mini>
      )
    }
    case 'Fangs': {
      const x = diceContext(d)
      const bonus = (x.damage ?? 0) + (x.physical ?? 0)
      const notation = `${d.proficiency}d6${bonus ? signed(bonus) : ''}`
      return (
        <Mini
          label="Roll Fangs attack"
          title={`Attack roll: 2d12 with a trait of your choice, damage ${notation}`}
          onClick={() =>
            roll({
              label: 'Fangs attack',
              parts: [],
              traits: [...TRAITS],
              damage: { notation, type: 'phy' }
            })
          }
        >
          Roll
        </Mini>
      )
    }
    case 'Feed':
      return (
        <span className="feed">
          <Track
            kind="dot"
            label="Feed tokens"
            value={c.play.feed}
            max={MAX_FEED}
            onChange={feed => play({ feed })}
          />
          <span>
            <b>
              {c.play.feed}/{MAX_FEED}
            </b>{' '}
            tokens
            {c.play.feed === 0 && ': disadvantage on action and reaction rolls'}
          </span>
          <Mini
            label="Roll with a d20 Fear Die: a Feed token"
            title="Spend a Feed token on an action roll: your Fear Die is a d20"
            disabled={c.play.feed === 0}
            onClick={() =>
              roll({ label: 'Duality Roll', parts: [], traits: [...TRAITS], fed: true })
            }
          >
            Roll
          </Mini>
        </span>
      )
  }
  return null
}
