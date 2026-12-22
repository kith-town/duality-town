/** The domain cards: the loadout, then the vault, both in view. */
import { Button } from 'kithtown/ui/react/button'
import type { ReactNode } from 'react'
import { counterFor } from './abilities'
import { VAULT_FOR_GOOD } from './character'
import { CardRoll, FromVault } from './DeckMoves'
import type { DomainCard } from './data'
import type { Desk } from './desk'
import { HandCard } from './marks'
import { Uses } from './Rest'
import { CounterMarks, ForGood } from './SheetCards'

/** `across`: the loadout in two stacks, the vault under the first and the gear under the second. */
export function DeckColumn({
  desk,
  across,
  gear
}: {
  desk: Desk
  across: boolean
  gear: ReactNode
}) {
  const { d, readOnly } = desk
  const open = d.loadoutMax - d.loadout.length
  const slots = open > 0 && (
    <p className="hand-empty">
      {open} open {open === 1 ? 'slot' : 'slots'}
    </p>
  )
  const cards = (list: DomainCard[]) =>
    list.map(k => <LoadoutCard key={k.slug} card={k} desk={desk} />)
  return (
    <div className="scol scol-cards">
      <fieldset className="ro-lock" disabled={readOnly}>
        <section className="scol pane" id="pane-cards" data-pane="cards" aria-label="Domain cards">
          <h2 className="pane-head sheet-banner">
            Loadout
            <span className="stat-label">
              {d.loadout.length}/{d.loadoutMax}
            </span>
          </h2>
          {d.beast && d.loadout.length > 0 && (
            <p className="beast-note">You can’t cast spells from domain cards in Beastform.</p>
          )}
          {across ? (
            // Each card keeps its stack, so opening one never moves another across.
            <div className="stacks">
              <div className="scol">
                <div className="hand" data-deck="loadout">
                  {cards(d.loadout.filter((_, i) => i % 2 === 0))}
                </div>
                <Vault desk={desk} />
              </div>
              <div className="scol">
                <div className="hand" data-deck="loadout">
                  {cards(d.loadout.filter((_, i) => i % 2 === 1))}
                  {slots}
                </div>
                {gear}
              </div>
            </div>
          ) : (
            <>
              <div className="hand" data-deck="loadout">
                {cards(d.loadout)}
                {slots}
              </div>
              <Vault desk={desk} />
            </>
          )}
        </section>
      </fieldset>
    </div>
  )
}

function LoadoutCard({ card: k, desk }: { card: DomainCard; desk: Desk }) {
  const { c, play, deal } = desk
  const { x, counters, setCounter, uses, folded, fold } = deal
  const key = `card:${k.slug}`
  const counter = counterFor(k, x)
  return (
    <HandCard
      card={k}
      shut={folded(key)}
      fold={() => fold(key)}
      action={<CardRoll card={k} desk={desk} />}
    >
      {counter && (
        <CounterMarks counter={counter} value={counters[key]} onChange={n => setCounter(key, n)} />
      )}
      <Uses owner={key} text={k.text} {...uses} />
      <CardRoll card={k} desk={desk} />
      <Button native size="sm">
        <button
          type="button"
          className="mini"
          onClick={() => play({ vault: [...c.play.vault, k.slug] })}
        >
          To vault
        </button>
      </Button>
    </HandCard>
  )
}

function Vault({ desk }: { desk: Desk }) {
  const { c, d, short, open } = desk
  /** A card that asks for a choice when taken, with the choice still to make: it stays open. */
  const unchosen = (slug: string) =>
    (slug === 'vitality' && (c.cardChoices?.vitality ?? []).length < 2) ||
    (slug === 'master-of-the-craft' && (c.cardChoices?.craft ?? []).length === 0)
  return (
    <>
      <h2 className="pane-head sheet-banner">
        Vault
        <span className="stat-label">{d.vault.length}</span>
      </h2>
      <div className="hand vault" data-deck="vault">
        {d.vault.map(k => (
          <HandCard
            key={k.slug}
            card={k}
            shut={short(`vault:${k.slug}`) && !unchosen(k.slug)}
            fold={() => open(`vault:${k.slug}`)}
          >
            {VAULT_FOR_GOOD.includes(k.slug) ? (
              <ForGood c={c} d={d} slug={k.slug} />
            ) : (
              <FromVault card={k} desk={desk} />
            )}
          </HandCard>
        ))}
        {d.vault.length === 0 && <p className="hand-empty">No cards are set aside in the vault.</p>}
      </div>
    </>
  )
}
