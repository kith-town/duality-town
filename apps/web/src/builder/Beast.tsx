/** The Druid's Beastform on the sheet, over the weapons it puts away. Rules: `wilds.ts`. */

import { type ReactNode, useState } from 'react'
import { createPortal } from 'react-dom'
import { cap } from '../lib/words'
import { type Character, type Derived, type Play, TRAITS, type Trait } from './character'
import type { Desk } from './desk'
import { HybridPicks } from './HybridPicks'
import { Note } from './Note'
import { Uses } from './Rest'
import { askTitle, beastAsk } from './rollAsks'
import { signed } from './stats'
import { Facet, Opts } from './trayParts'
import { AttackBlock, damageSum } from './Weapons'
import { Window } from './Window'
import {
  basesFor,
  formsFor,
  type Hybrid,
  hybridDone,
  isEvolved,
  isHybrid,
  NO_HYBRID,
  shapeOf,
  transformCost,
  trimHybrid
} from './wilds'

type PlayFn = (patch: Partial<Play>) => void

/** On a number the form changed. */
export const BeastTag = () => <i className="beast-tag">Beastform</i>

/** The form the Druid is in, as what they attack with, or the way into one. */
export function BeastBlock({ desk: { c, d, play, roll, deal, rolls } }: { desk: Desk }) {
  const [picking, setPicking] = useState(false)
  const b = d.beast
  const w = d.beastAttack
  const ask = beastAsk(d)
  // Out of the sheet, like its other dialogs: they have a look of their own.
  const picker =
    picking &&
    createPortal(
      <BeastPicker c={c} d={d} play={play} close={() => setPicking(false)} />,
      document.body
    )
  if (!b || !w)
    return (
      <div className="says">
        You are in your own form.{' '}
        <button type="button" className="lnk" onClick={() => setPicking(true)}>
          Transform
        </button>
        {picker}
      </div>
    )
  return (
    <>
      <AttackBlock
        name={b.name}
        heading={
          <Note
            as="h3"
            title={b.name}
            text={
              <>
                Tier {b.tier} Beastform: {b.examples}. {cap(b.trait)} {signed(b.traitBonus)},
                Evasion {signed(b.evasion)}
                {c.play.beastTrait && `, ${cap(c.play.beastTrait)} +1 from Evolution`}. No weapons
                and no spells from domain cards while transformed. Armor Slots you mark stay marked
                when you drop out.
              </>
            }
            page={b.page}
            href="/beastforms/"
          >
            {b.name}
          </Note>
        }
        damage={w.damage}
        prof={d.proficiency}
        sum={damageSum(w, d)}
        how={`${w.range}, ${cap(b.trait)} ${signed(d.traits[b.trait]?.value ?? 0)}, ${w.type}`}
        attack={
          rolls && ask
            ? { title: `Attack roll: ${askTitle(ask, d)}`, press: () => roll(ask) }
            : undefined
        }
      >
        {b.advantages.length > 0 && (
          <p>
            <b>Advantage on</b> {b.advantages.join(', ')}.
          </p>
        )}
        {b.features.map(f => (
          <div key={f.name}>
            <b>{f.name}:</b> {plain(f.text)}
            <Uses owner={`beast:${b.slug}:${f.name}`} text={f.text} {...deal.uses} />
          </div>
        ))}
        <footer className="blk-foot">
          <button type="button" className="lnk" onClick={() => setPicking(true)}>
            Change form
          </button>
          <button
            type="button"
            className="lnk"
            onClick={() => play({ beastform: null, beastBase: null, beastTrait: null })}
          >
            Drop out of Beastform
          </button>
        </footer>
      </AttackBlock>
      {picker}
    </>
  )
}

/** Rules text with its Markdown marks dropped, for a line inside a card. */
const plain = (text: string) => text.replace(/\*\*|\*/g, '')

function BeastPicker({
  c,
  d,
  play,
  close
}: {
  c: Character
  d: Derived
  play: PlayFn
  close: () => void
}) {
  const [slug, setSlug] = useState<string | null>(null)
  const [base, setBase] = useState<string | null>(null)
  const [trait, setTrait] = useState<Trait | null>(null)
  const [hybrid, setHybrid] = useState<Hybrid>(c.play.hybrid ?? NO_HYBRID)
  const forms = formsFor(d.tier)
  const form = forms.find(f => f.slug === slug)
  const mixed = !!slug && isHybrid(slug)
  const made = mixed ? trimHybrid(slug, hybrid) : null
  const shape = slug ? shapeOf(slug, base, made) : null
  const ready = !!shape && (!made || hybridDone(shape.slug, made))
  const stressLeft = d.stress.value - c.play.stress
  const transform = (evolution: boolean) => {
    if (!slug || !ready) return
    const cost = transformCost(slug, evolution)
    play({
      beastform: slug,
      beastBase: isEvolved(slug) ? base : null,
      beastTrait: evolution ? trait : null,
      ...(made ? { hybrid: made } : {}),
      stress: c.play.stress + cost.stress,
      hope: c.play.hope - cost.hope
    })
    close()
  }
  const byStress = slug ? transformCost(slug, false) : null
  const byHope = slug ? transformCost(slug, true) : null
  const hasEvolution = d.cls?.hopeFeature.name === 'Evolution'

  return (
    <Window
      className="beast-pick"
      title={form ? form.name : 'Choose a Beastform'}
      back={
        form && {
          label: 'All forms',
          press: () => {
            setSlug(null)
            setBase(null)
          }
        }
      }
      close={close}
    >
      {form ? (
        <>
          {isEvolved(form.slug) && (
            <Opts legend="Built on">
              {basesFor(form.slug).map(x => (
                <Facet key={x.slug} on={base === x.slug} onClick={() => setBase(x.slug)}>
                  {x.name}
                </Facet>
              ))}
            </Opts>
          )}
          {shape && (
            <>
              <BeastNumbers
                trait={shape.trait}
                bonus={shape.traitBonus}
                evasion={shape.evasion}
                damage={shape.attack.dice}
                type={shape.attack.type}
              />
              <p>
                <b>Attacks</b> at {shape.attack.range} range.
                {shape.advantages.length > 0 && (
                  <>
                    {' '}
                    <b>Advantage on</b> {shape.advantages.join(', ')}.
                  </>
                )}
              </p>
            </>
          )}
          {(made ? form.features : (shape?.features ?? form.features)).map(f => (
            <p key={f.name}>
              <b>{f.name}:</b> {plain(f.text)}
            </p>
          ))}
          {made && <HybridPicks slug={form.slug} made={made} set={setHybrid} />}
          {hasEvolution && (
            <Opts
              legend={
                <>
                  Evolution <small>3 Hope: raise one trait by 1 in this form</small>
                </>
              }
            >
              {TRAITS.map(t => (
                <Facet key={t} on={trait === t} onClick={() => setTrait(trait === t ? null : t)}>
                  {cap(t)}
                </Facet>
              ))}
            </Opts>
          )}
          <div className="win-acts">
            <button
              type="button"
              className="btn"
              disabled={!ready || (byStress?.stress ?? 0) > stressLeft}
              onClick={() => transform(false)}
            >
              Transform: mark {byStress?.stress} Stress
            </button>
            {hasEvolution && (
              <button
                type="button"
                className="btn ghost"
                disabled={
                  !ready ||
                  !trait ||
                  c.play.hope < (byHope?.hope ?? 0) ||
                  (byHope?.stress ?? 0) > stressLeft
                }
                onClick={() => transform(true)}
              >
                Evolution: spend 3 Hope
                {byHope?.stress ? ` and mark ${byHope.stress} Stress` : ''}
              </button>
            )}
          </div>
        </>
      ) : (
        [...new Set(forms.map(f => f.tier))].map(tier => (
          <section key={tier} aria-label={`Tier ${tier}`}>
            <h3>Tier {tier}</h3>
            <ul className="beast-list">
              {forms
                .filter(f => f.tier === tier)
                .map(f => (
                  <li key={f.slug}>
                    <button type="button" onClick={() => setSlug(f.slug)}>
                      <span>
                        <b>{f.name}</b>
                        <small>{f.examples}</small>
                      </span>
                      {f.traitBonus && f.attack ? (
                        <BeastNumbers
                          trait={f.traitBonus.trait}
                          bonus={f.traitBonus.bonus}
                          evasion={f.evasionBonus ?? 0}
                          damage={f.attack.damage}
                          type={f.attack.damageType}
                        />
                      ) : (
                        <small>Builds on a lower form</small>
                      )}
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        ))
      )}
    </Window>
  )
}

/** What a form changes, each number over its name: its trait, its Evasion, its attack. */
function BeastNumbers({
  trait,
  bonus,
  evasion,
  damage,
  type
}: {
  trait: string
  bonus: number
  evasion: number
  damage: string
  type: string
}) {
  const figure = (num: ReactNode, name: string) => (
    <span className="figure">
      <b className="num">{num}</b>
      <small>{name}</small>
    </span>
  )
  return (
    <span className="beast-nums">
      {figure(signed(bonus), cap(trait))}
      {figure(signed(evasion), 'Evasion')}
      {figure(damage, type)}
    </span>
  )
}
