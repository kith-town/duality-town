/**
 * The Play page: what you reach for on your turn. The six traits, the Experiences, what you attack
 * with, then the domain cards, each in full: the loadout, and under it the vault.
 */

import { cap } from '../lib/words'
import { counterFor } from './abilities'
import { BeastBlock, BeastTag } from './Beast'
import { Block, isLong } from './Block'
import { classExtra } from './ClassFeatures'
import { CompanionBlock } from './Companion'
import { costsOf, shortOf, waitsFor } from './cardCosts'
import { type Derived, TRAITS, VAULT_FOR_GOOD } from './character'
import { CardRoll, FromVault } from './DeckMoves'
import type { DomainCard } from './data'
import { pageOf } from './data'
import type { Desk } from './desk'
import { DomainIcon, Md, working } from './marks'
import { Note } from './Note'
import { Uses } from './Rest'
import { experienceAsk, traitAsk } from './rollAsks'
import { CounterMarks, ForGood } from './SheetCards'
import { signed } from './stats'
import { href } from './store'
import { TRAIT_VERBS } from './traitSpread'
import { WeaponBlock } from './Weapons'

export function PlayPane({ desk }: { desk: Desk }) {
  return (
    <fieldset className="ro-lock pane-body" disabled={desk.readOnly}>
      <Traits desk={desk} />
      <Experiences desk={desk} />
      <Weapons desk={desk} />
    </fieldset>
  )
}

/** The six traits: the number over its name, and under it what it is rolled for. Pressed, one is rolled. */
function Traits({ desk: { c, d, roll, rolls } }: { desk: Desk }) {
  return (
    <ul className="trait-row" aria-label="Traits">
      {TRAITS.map(t => {
        const stat = d.traits[t]
        const shown = stat ? signed(stat.value) : '–'
        const spell = d.spellcastTraits.includes(t)
        const note = {
          title: cap(t),
          text:
            [spell && 'Your Spellcast trait.', !stat && 'Not set yet.'].filter(Boolean).join(' ') ||
            undefined,
          lines: working(stat),
          total: stat ? shown : undefined
        }
        const under = (
          <>
            <span className="figure-name">{cap(t)}</span>
            <small>{TRAIT_VERBS[t]}</small>
            {/* On screen the box is gold with a spark in its corner; paper has the word. */}
            {spell && (
              <>
                <svg className="cast-spark" viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M10 1 12.4 7.6 19 10 12.4 12.4 10 19 7.6 12.4 1 10 7.6 7.6Z" />
                </svg>
                <span className="figure-tag print-only">Spellcast</span>
              </>
            )}
            {(d.beast?.trait === t || (d.beast && c.play.beastTrait === t)) && <BeastTag />}
          </>
        )
        return !rolls ? (
          <li key={t} className="figure" data-cast={spell || undefined}>
            <Note
              className="num"
              label={`${cap(t)} ${stat ? shown : 'not set'}${spell ? ', Spellcast' : ''}`}
              {...note}
            >
              {shown}
            </Note>
            {under}
          </li>
        ) : (
          <li key={t}>
            <Note glance {...note}>
              <button
                type="button"
                className="figure trait"
                data-cast={spell || undefined}
                aria-label={
                  `Roll ${cap(t)} ${stat ? shown : ''}`.trim() + (spell ? ', Spellcast' : '')
                }
                onClick={() => roll(traitAsk(t, d))}
              >
                <span className="num">{shown}</span>
                {under}
              </button>
            </Note>
          </li>
        )
      })}
    </ul>
  )
}

/** Each Experience with its bonus. Pressed, one is added to a roll whose trait is still to choose. */
function Experiences({ desk: { c, d, roll, rolls } }: { desk: Desk }) {
  return (
    <section className="exps" aria-label="Experiences">
      <Note
        as="h2"
        title="Experiences"
        text="When your PC makes a move, they can spend a Hope to add a relevant Experience’s modifier to an action or reaction roll."
      >
        Experiences
      </Note>
      {d.experiences.length ? (
        <ul>
          {d.experiences.map(e => {
            const boost = c.boostedExperience === e.index ? 1 : 0
            const rest = e.value - 2 - boost
            const note = {
              title: e.name,
              lines: [
                '+2 Experience',
                ...(boost ? ['+1 Purposeful Design'] : []),
                ...(rest ? [`+${rest} advancements`] : [])
              ],
              total: signed(e.value)
            }
            return (
              <li key={e.index}>
                {!rolls ? (
                  <>
                    <Note className="num" label={`${e.name} ${signed(e.value)}`} {...note}>
                      {signed(e.value)}
                    </Note>{' '}
                    <span>{e.name}</span>
                  </>
                ) : (
                  <Note glance {...note}>
                    <button
                      type="button"
                      className="exp"
                      aria-label={`Roll with ${e.name} ${signed(e.value)}`}
                      onClick={() => roll(experienceAsk(e, c.play.hope))}
                    >
                      <span className="num">{signed(e.value)}</span> <span>{e.name}</span>
                    </button>
                  </Note>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="says">None yet.</p>
      )}
    </section>
  )
}

/** Where a Proficiency comes from. */
function proficiencySum(d: Derived): string[] {
  const tiers = [2, 5, 8].filter(l => l <= d.level).length
  const extra = [...d.picked.proficiency, ...d.picked.attacks]
  const taken = d.proficiency - 1 - tiers - extra.reduce((n, p) => n + p.value, 0)
  return [
    '1 level 1',
    ...(tiers ? [`+${tiers} tier achievements`] : []),
    ...(taken ? [`+${taken} advancements`] : []),
    ...extra.map(p => `+${p.value} ${p.label}`)
  ]
}

function Weapons({ desk }: { desk: Desk }) {
  const { c, d, own } = desk
  const roll = desk.rolls ? desk.roll : undefined
  const held = [d.primary?.name, d.secondary?.name].filter(Boolean)
  return (
    <section className="weapons" aria-label="Weapons">
      <div className="part-head">
        <h2>Weapons</h2>
        <Note
          className="prof-line"
          title="Proficiency"
          lines={proficiencySum(d)}
          total={d.proficiency}
        >
          <span className="num prof">{d.proficiency}</span>
          <span className="figure-name">Proficiency</span>
        </Note>
      </div>
      {d.canBeast && <BeastBlock desk={desk} />}
      {d.beast && held.length > 0 && (
        <p className="says">{held.join(' and ')} can’t be used in this form.</p>
      )}
      <div className="wps">
        {/* Put away in a Beastform: on paper they are still what the character owns. */}
        {held.length > 0 && (
          <div className={d.beast ? 'in-hand print-only' : 'in-hand'}>
            {d.primary && <WeaponBlock slot="Primary" w={d.primary} d={d} roll={roll} />}
            {d.secondary && <WeaponBlock slot="Secondary" w={d.secondary} d={d} roll={roll} />}
          </div>
        )}
        {d.hasCompanion && <CompanionBlock desk={desk} />}
      </div>
      {held.length === 0 && !d.beast && (
        <p className="says">
          Nothing equipped.{' '}
          {own && (
            <a className="lnk" href={href.build(c.id, 'primary')}>
              Choose a weapon
            </a>
          )}
        </p>
      )}
    </section>
  )
}

/** Level 1 Valor ability. */
const sortOf = (k: DomainCard) => `Level ${k.level} ${cap(k.domain)} ${k.type}`

/** What a loadout card costs to use, and what the player is short of. Paper has it in the text. */
function Costs({ card: k, desk: { c, d } }: { card: DomainCard; desk: Desk }) {
  const costs = costsOf(k.slug)
  if (!costs.length) return null
  return (
    <ul className="costs" aria-label="Costs">
      {costs.map(cost => {
        const short = waitsFor(k, d) ?? shortOf(cost, c.play, d)
        return (
          <li key={cost.says} data-short={short ? '' : undefined}>
            {cap(cost.says)}
            {short && ` (${short})`}
          </li>
        )
      })}
    </ul>
  )
}

function CardBlock({
  card: k,
  desk,
  deck
}: {
  card: DomainCard
  desk: Desk
  deck: 'loadout' | 'vault'
}) {
  const { c, d, play, deal, readOnly } = desk
  const key = `card:${k.slug}`
  const out = deck === 'loadout'
  const counter = out ? counterFor(k, deal.x) : null
  return (
    <Block
      name={k.name}
      color={`var(--domain-${k.domain})`}
      from={<DomainIcon domain={k.domain} />}
      note={`${sortOf(k)}. ${
        k.recallCost
          ? `Moving it from your vault into your loadout between rests costs ${k.recallCost} Stress. During a rest it is free.`
          : 'Moving it from your vault into your loadout is free.'
      }`}
      paper={`${sortOf(k)}, recall ${k.recallCost}`}
      page={pageOf(k)}
      href={`/domain-cards/${k.slug}/`}
      long={isLong(k.text)}
      foot={
        out ? (
          <>
            {counter && (
              <CounterMarks
                counter={counter}
                value={deal.counters[key]}
                onChange={n => deal.setCounter(key, n)}
              />
            )}
            {classExtra(k.name, desk)}
            <Uses owner={key} text={k.text} {...deal.uses} />
            {desk.rolls && <CardRoll card={k} desk={desk} />}
            {!readOnly && (
              <button
                type="button"
                className="lnk to-vault"
                aria-label={`Move ${k.name} to your vault`}
                onClick={() => play({ vault: [...c.play.vault, k.slug] })}
              >
                To vault
              </button>
            )}
          </>
        ) : VAULT_FOR_GOOD.includes(k.slug) ? (
          <ForGood c={c} d={d} slug={k.slug} />
        ) : (
          !readOnly && <FromVault card={k} desk={desk} />
        )
      }
    >
      {out && <Costs card={k} desk={desk} />}
      <Md text={k.text} />
    </Block>
  )
}

/** The domain cards, each in full: the loadout, and under it the vault. */
export function DeckPane({ desk }: { desk: Desk }) {
  const { d } = desk
  return (
    <fieldset className="ro-lock pane-body" disabled={desk.readOnly}>
      <section className="deck" aria-label="Loadout">
        <div className="part-head">
          <h2>Loadout</h2>
          <span className="of">
            {d.loadout.length} of {d.loadoutMax}
          </span>
        </div>
        {d.beast && d.loadout.length > 0 && (
          <p className="says">
            While transformed, you can’t use weapons or cast spells from domain cards.
          </p>
        )}
        <div className="blocks" data-deck="loadout">
          {d.loadout.map(k => (
            <CardBlock key={k.slug} card={k} desk={desk} deck="loadout" />
          ))}
        </div>
        {d.loadout.length === 0 && <p className="says">No domain cards yet.</p>}
      </section>
      {d.vault.length > 0 && (
        <section className="deck" aria-label="Vault">
          <div className="part-head">
            <h2>Vault</h2>
            <span className="of">{d.vault.length}</span>
          </div>
          <div className="blocks" data-deck="vault">
            {d.vault.map(k => (
              <CardBlock key={k.slug} card={k} desk={desk} deck="vault" />
            ))}
          </div>
        </section>
      )}
    </fieldset>
  )
}
