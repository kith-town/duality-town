/** What the deck lets a player do: roll a card's dice, and move cards between loadout and vault. */
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { cardDice, diceContext, notationOf } from './cardDice'
import { type Character, type Derived, TRAITS, VAULT_FOR_GOOD } from './character'
import type { DomainCard } from './data'
import type { Desk } from './desk'
import { cap } from './marks'
import type { PlayFn } from './Sheet'
import { signed } from './stats'

/** A card's Roll: its Spellcast Roll, and the dice its text asks for. */
export function CardRoll({ card, desk: { d, roll } }: { card: DomainCard; desk: Desk }) {
  const text = card.text.replace(/\*/g, '')
  const reacts = /reaction roll [^.]*?using your Spellcast trait/i.test(text)
  /** The trait the card names for its own roll: "make a Strength Roll", not "when you make". */
  const named = TRAITS.find(t => new RegExp(`(?<!when you )make an? ${t} Roll`, 'i').test(text))
  // Nature's Tongue asks for Instinct first, and speaks of Spellcast Rolls after.
  const cast = text.search(/Spellcast Roll/i)
  const first = named ? text.search(new RegExp(`make an? ${named} Roll`, 'i')) : -1
  const spell = !!d.spellcastTrait && (reacts || (cast >= 0 && !(named && first < cast)))
  const rolls = spell ? d.spellcastTraits : named ? [named] : []
  const dice = cardDice(card.text, diceContext(d))
  if (!rolls.length && !dice.length) return null
  const traits = rolls.map(t => `${signed(d.traits[t]?.value ?? 0)} ${cap(t)}`)
  const title = [
    ...(rolls.length
      ? [`${spell ? 'Spellcast' : cap(named ?? '')} Roll: 2d12 ${traits.join(' or ')}`]
      : []),
    ...dice.map(x =>
      [notationOf(x), x.type, x.damage ? 'damage' : '', x.per ? `by ${x.per}` : '']
        .filter(Boolean)
        .join(' ')
    )
  ].join(', ')
  return (
    <Button native size="sm">
      <button
        type="button"
        className="mini"
        aria-label={spell ? `Roll Spellcast: ${card.name}` : `Roll ${card.name}`}
        title={title}
        onClick={() =>
          roll({
            label: spell ? `Spellcast: ${card.name}` : card.name,
            parts: [],
            ...(rolls.length ? { traits: rolls } : { only: true }),
            ...(reacts && !/Spellcast Roll/i.test(text) ? { reaction: true } : {}),
            ...(dice.length ? { dice } : {})
          })
        }
      >
        Roll
      </button>
    </Button>
  )
}

/** A vault card's way back: free at a rest, or now for its Recall Cost; a full loadout swaps one out. */
export function FromVault({ card: k, desk: { c, d, play } }: { card: DomainCard; desk: Desk }) {
  const [chosen, setChosen] = useState('')
  const full = d.loadout.length >= d.loadoutMax
  const out = d.loadout.find(x => x.slug === chosen)?.slug
  const ready = !full || !!out
  const vault = [...c.play.vault.filter(s => s !== k.slug), ...(full && out ? [out] : [])]
  const move = (stress = 0) => {
    play({ vault, ...(stress ? { stress: c.play.stress + stress } : {}) })
    setChosen('')
  }
  return (
    <>
      {full && (
        <select
          className="swap-out"
          aria-label={`Set aside for ${k.name}`}
          value={out ?? ''}
          onChange={e => setChosen(e.target.value)}
        >
          <option value="">Loadout is full: swap for…</option>
          {d.loadout.map(x => (
            <option key={x.slug} value={x.slug}>
              {x.name}
            </option>
          ))}
        </select>
      )}
      {ready && (
        <Button native size="sm">
          <button type="button" className="mini" onClick={() => move()}>
            {k.recallCost === 0 ? 'Move to loadout' : 'Swap in at a rest'}
          </button>
        </Button>
      )}
      {ready && k.recallCost > 0 && (
        <Button native size="sm">
          <button
            type="button"
            className="mini"
            disabled={k.recallCost > d.stress.value - c.play.stress}
            title={`Recall Cost ${k.recallCost}`}
            onClick={() => move(k.recallCost)}
          >
            Recall now: mark {k.recallCost} Stress
          </button>
        </Button>
      )}
    </>
  )
}

/** In the rest: every card, pressed when it is in the loadout, moved for free (SRD p.8). */
export function RestCards({ c, d, play }: { c: Character; d: Derived; play: PlayFn }) {
  const vault = d.vault.filter(k => !VAULT_FOR_GOOD.includes(k.slug))
  if (!vault.length) return null
  const full = d.loadout.length >= d.loadoutMax
  return (
    <details className="rest-cards">
      <summary>
        Swap domain cards for free{' '}
        <small>
          {d.loadout.length} of {d.loadoutMax} in your loadout
        </small>
      </summary>
      <div className="rest-hand">
        {d.loadout.map(k => (
          <Button native key={k.slug}>
            <button
              type="button"
              className="facet"
              aria-pressed="true"
              onClick={() => play({ vault: [...c.play.vault, k.slug] })}
            >
              {k.name}
            </button>
          </Button>
        ))}
        {vault.map(k => (
          <Button native key={k.slug}>
            <button
              type="button"
              className="facet"
              aria-pressed="false"
              disabled={full}
              title={full ? 'Set a card aside first' : undefined}
              onClick={() => play({ vault: c.play.vault.filter(s => s !== k.slug) })}
            >
              {k.name}
            </button>
          </Button>
        ))}
      </div>
    </details>
  )
}

/** At level up with a full loadout: where the new card goes, and what it can take the place of. */
export function SetAside({
  over,
  hand,
  down,
  set
}: {
  /** New cards past the loadout's limit. */
  over: DomainCard[]
  hand: DomainCard[]
  /** Cards set aside for them. */
  down: string[]
  set: (slugs: string[]) => void
}) {
  if (!over.length) return null
  const vaulted = over.slice(down.length).map(k => k.name)
  return (
    <fieldset className="set-aside">
      <legend>Your loadout is full</legend>
      <p className="hint">
        {vaulted.length
          ? `${vaulted.join(' and ')} ${vaulted.length === 1 ? 'goes' : 'go'} to your vault. To hold ${vaulted.length === 1 ? 'it' : 'one'} now, for free, set another card aside:`
          : `${over.map(k => k.name).join(' and ')} ${over.length === 1 ? 'joins' : 'join'} your loadout. Set aside in the vault:`}
      </p>
      <div className="rest-hand">
        {hand.map(k => (
          <Button native key={k.slug}>
            <button
              type="button"
              className="facet"
              aria-pressed={down.includes(k.slug)}
              onClick={() =>
                set(
                  down.includes(k.slug)
                    ? down.filter(s => s !== k.slug)
                    : [...down, k.slug].slice(-over.length)
                )
              }
            >
              {k.name}
            </button>
          </Button>
        ))}
      </div>
    </fieldset>
  )
}
