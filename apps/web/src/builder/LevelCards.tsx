/**
 * The domain card a level brings, and the ones its advancements add: every card open to the
 * character at one level, in full, by domain. Under them, one they hold can be exchanged.
 */

import type { ReactNode } from 'react'
import { Facets } from '../lib/Facets'
import { cap } from '../lib/words'
import { Block, isLong } from './Block'
import { levelOf, MAX_LEVEL } from './character'
import { DOMAIN_CARDS, type DomainCard, find, pageOf } from './data'
import { cardAllowed, cardPool, exchangeable, exchangePool, TIER_TOP } from './leveling'
import { type LevelProps, withAdvancement } from './levelUpSteps'
import { DomainIcon, Md } from './marks'

export function DomainCardStep({
  c,
  draft,
  setDraft,
  picked,
  setPicked
}: LevelProps & {
  /** The card level looked at, kept by the page while the player goes between steps. */
  picked: number | null
  setPicked: (level: number) => void
}) {
  // A level can hold two additional cards: one from each of two tier lists.
  const extras = draft.advancements.filter(a => a.kind === 'card')
  const chosen = [draft.card, ...extras.map(a => a.card)].filter(Boolean)
  const pool = new Set(cardPool(c, draft).map(k => k.slug))
  const open = DOMAIN_CARDS.filter(k => pool.has(k.slug) || chosen.includes(k.slug))
  const levels = [...new Set(open.map(k => k.level))].sort((a, b) => b - a)
  const level = picked && levels.includes(picked) ? picked : levels[0]
  const cards = open.filter(k => k.level === level)

  const press = (k: DomainCard) => {
    const on = draft.card === k.slug
    const mine = extras.find(a => a.card === k.slug)
    // The first additional card still to choose whose tier list reaches this one.
    const free = extras.find(a => !a.card && cardAllowed(c, draft, k.slug, a.tier))
    const extra = mine ?? free
    const i = extra ? draft.advancements.indexOf(extra) : -1
    return (
      <>
        {!mine && (
          <Take
            on={on}
            name={k.name}
            run={() => setDraft(x => ({ ...x, card: on ? null : k.slug }))}
          >
            {extras.length > 0 && 'as level card'}
          </Take>
        )}
        {!on && i >= 0 && (
          <Take
            on={!!mine}
            name={k.name}
            run={() => setDraft(x => withAdvancement(x, i, { card: mine ? null : k.slug }))}
          >
            as additional card
          </Take>
        )}
      </>
    )
  }
  return (
    <>
      <Facets className="lvl-of" label="Card level">
        <span>Level</span>
        {levels.map(l => (
          <button
            key={l}
            type="button"
            className="facet"
            aria-label={`Level ${l}`}
            aria-pressed={level === l}
            onClick={() => setPicked(l)}
          >
            {l}
          </button>
        ))}
      </Facets>
      {extras
        .filter(a => !a.card)
        .map(a => (
          <p key={a.tier} className="says">
            Choose your additional card too: the tier {a.tier} list’s, of level{' '}
            {Math.min(levelOf(c) + 1, TIER_TOP[a.tier] ?? MAX_LEVEL)} or lower.
          </p>
        ))}
      <div className="wz-cards">
        {[...new Set(cards.map(k => k.domain))].map(domain => (
          <section key={domain} aria-label={cap(domain)}>
            <h3>
              <DomainIcon domain={domain} /> {cap(domain)}
            </h3>
            {cards
              .filter(k => k.domain === domain)
              .map(k => (
                <Card key={k.slug} k={k} on={chosen.includes(k.slug)}>
                  {press(k)}
                </Card>
              ))}
          </section>
        ))}
      </div>
      <Exchange {...{ c, draft, setDraft }} />
    </>
  )
}

/** A card in full, with what can be done with it. */
function Card({ k, on, children }: { k: DomainCard; on: boolean; children?: ReactNode }) {
  return (
    <Block
      name={k.name}
      color={`var(--domain-${k.domain})`}
      className={on ? 'on' : ''}
      kind={cap(k.type)}
      figure={{ name: 'Recall', value: k.recallCost }}
      note={`Level ${k.level} ${cap(k.domain)} ${k.type}. Its Recall Cost is ${k.recallCost}: the Stress you mark to bring it back from your vault outside a rest.`}
      page={pageOf(k)}
      href={`/domain-cards/${k.slug}/`}
      long={isLong(k.text)}
      foot={children}
    >
      <Md text={k.text} />
    </Block>
  )
}

function Take({
  on,
  name,
  run,
  children
}: {
  on: boolean
  name: string
  run: () => void
  children: ReactNode
}) {
  return (
    <button type="button" className="mini" aria-pressed={on} onClick={run}>
      {on ? 'Selected' : 'Select'} {children}
      {on && ' ✓'}
      <span className="sr-only"> {name}</span>
    </button>
  )
}

/** A level may also trade one card held before it for another of that card's level or lower. */
function Exchange({ c, draft, setDraft }: Pick<LevelProps, 'c' | 'draft' | 'setDraft'>) {
  const swap = draft.exchange
  const got = find.card(swap?.in ?? null)
  const name = (k: DomainCard) => (
    <option key={k.slug} value={k.slug}>
      {k.name} (level {k.level} {cap(k.domain)})
    </option>
  )
  return (
    <section className="lvl-list">
      <h3>
        Exchange a card <span className="of">Optional</span>
      </h3>
      <p className="says">
        You can also exchange one domain card you’ve previously acquired for a different domain card
        of the same level or lower.
      </p>
      <div className="fields">
        <label>
          Give up
          <select
            value={swap?.out ?? ''}
            onChange={e =>
              setDraft(x => ({
                ...x,
                exchange: e.target.value ? { out: e.target.value, in: null } : null
              }))
            }
          >
            <option value="">No exchange</option>
            {exchangeable(c).map(name)}
          </select>
        </label>
        {swap?.out && (
          <label>
            Take instead
            <select
              value={swap.in ?? ''}
              onChange={e =>
                setDraft(x => ({
                  ...x,
                  exchange: { out: x.exchange?.out ?? null, in: e.target.value || null }
                }))
              }
            >
              <option value="">Choose a card</option>
              {exchangePool(c, draft, swap.out).map(name)}
            </select>
          </label>
        )}
      </div>
      {got && (
        <div className="blocks">
          <Card k={got} on />
        </div>
      )}
    </section>
  )
}
