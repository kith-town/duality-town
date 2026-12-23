/** The Druid's Beastform on the sheet, over the weapons it puts away. Rules: `wilds.ts`. */

import { Button } from 'kithtown/ui/react/button'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { type Character, type Derived, type Play, TRAITS, type Trait } from './character'
import type { Desk } from './desk'
import { cap, typeShort } from './marks'
import { Note } from './Note'
import { Uses } from './Rest'
import { askTitle, beastAsk } from './rollAsks'
import { signed } from './stats'
import { AttackBlock } from './Weapons'
import { basesFor, formsFor, isEvolved, isHybrid, shapeOf, transformCost } from './wilds'

type PlayFn = (patch: Partial<Play>) => void

/** On a number the form changed. */
export const BeastTag = () => <i className="beast-tag">Beastform</i>

/** The form the Druid is in, as what they attack with, or the way into one. */
export function BeastBlock({ desk: { c, d, play, roll, deal } }: { desk: Desk }) {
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
        how={`${w.range}, ${cap(b.trait)} ${signed(d.traits[b.trait]?.value ?? 0)}, ${w.type}`}
        attack={
          ask ? { title: `Attack roll: ${askTitle(ask, d)}`, press: () => roll(ask) } : undefined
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
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => dialog.current?.showModal(), [])
  const [slug, setSlug] = useState<string | null>(null)
  const [base, setBase] = useState<string | null>(null)
  const [trait, setTrait] = useState<Trait | null>(null)
  const forms = formsFor(d.tier)
  const form = forms.find(f => f.slug === slug)
  const shape = slug ? shapeOf(slug, base) : null
  const stressLeft = d.stress.value - c.play.stress
  const transform = (evolution: boolean) => {
    if (!slug || !shape) return
    const cost = transformCost(slug, evolution)
    play({
      beastform: slug,
      beastBase: isEvolved(slug) ? base : null,
      beastTrait: evolution ? trait : null,
      stress: c.play.stress + cost.stress,
      hope: c.play.hope - cost.hope
    })
    close()
  }
  const byStress = slug ? transformCost(slug, false) : null
  const byHope = slug ? transformCost(slug, true) : null
  const hasEvolution = d.cls?.hopeFeature.name === 'Evolution'

  return (
    <dialog className="rest beast-pick" ref={dialog} onClose={close} aria-labelledby="beast-title">
      <header className="rest-head">
        <h2 id="beast-title">{form ? form.name : 'Choose a Beastform'}</h2>
        <Button native>
          <button type="button" className="dice-close" aria-label="Close" onClick={close}>
            ×
          </button>
        </Button>
      </header>
      {form ? (
        <div className="rest-body">
          <Button native size="sm">
            <button
              type="button"
              className="mini back-row"
              onClick={() => {
                setSlug(null)
                setBase(null)
              }}
            >
              ‹ All forms
            </button>
          </Button>
          {isEvolved(form.slug) && (
            <fieldset className="dice-opts">
              <legend>Built on</legend>
              {basesFor(form.slug).map(x => (
                <Button native key={x.slug}>
                  <button
                    type="button"
                    className="facet"
                    aria-pressed={base === x.slug}
                    onClick={() => setBase(x.slug)}
                  >
                    {x.name}
                  </button>
                </Button>
              ))}
            </fieldset>
          )}
          {shape && (
            <p className="item-line">
              <b>
                {cap(shape.trait)} {signed(shape.traitBonus)}
              </b>
              , <b>Evasion {signed(shape.evasion)}</b>, {shape.attack.range}{' '}
              <b>{shape.attack.dice}</b> {typeShort(shape.attack.type)}
              {shape.advantages.length > 0 && <>. Advantage on: {shape.advantages.join(', ')}</>}
            </p>
          )}
          {(shape?.features ?? form.features).map(f => (
            <div key={f.name} className="feat">
              <b>{f.name}.</b> {plain(f.text)}
            </div>
          ))}
          {isHybrid(form.slug) && (
            <p className="hint">
              Note the advantages and features you choose for this form in your Notes: the sheet
              does not track them.
            </p>
          )}
          {hasEvolution && (
            <fieldset className="dice-opts">
              <legend>
                Evolution <small>3 Hope: raise one trait by 1 in this form</small>
              </legend>
              {TRAITS.map(t => (
                <Button native key={t}>
                  <button
                    type="button"
                    className="facet"
                    aria-pressed={trait === t}
                    onClick={() => setTrait(trait === t ? null : t)}
                  >
                    {cap(t)}
                  </button>
                </Button>
              ))}
            </fieldset>
          )}
          <div className="dice-actions">
            <Button native>
              <button
                type="button"
                className="btn"
                disabled={!shape || (byStress?.stress ?? 0) > stressLeft}
                onClick={() => transform(false)}
              >
                Transform: mark {byStress?.stress} Stress
              </button>
            </Button>
            {hasEvolution && (
              <Button native variant="quiet">
                <button
                  type="button"
                  className="btn ghost"
                  disabled={
                    !shape ||
                    !trait ||
                    c.play.hope < (byHope?.hope ?? 0) ||
                    (byHope?.stress ?? 0) > stressLeft
                  }
                  onClick={() => transform(true)}
                >
                  Evolution: spend 3 Hope
                  {byHope?.stress ? ` and mark ${byHope.stress} Stress` : ''}
                </button>
              </Button>
            )}
          </div>
        </div>
      ) : (
        <ul className="beast-list">
          {forms.map(f => (
            <li key={f.slug}>
              <Button native>
                <button type="button" onClick={() => setSlug(f.slug)}>
                  <span className="beast-tier">T{f.tier}</span>
                  <span>
                    <b>{f.name}</b>
                    <small>{f.examples}</small>
                  </span>
                  <span className="beast-nums">
                    {f.traitBonus && f.attack ? (
                      <>
                        {cap(f.traitBonus.trait)} {signed(f.traitBonus.bonus)} · Evasion{' '}
                        {signed(f.evasionBonus ?? 0)} · {f.attack.damage}{' '}
                        {typeShort(f.attack.damageType)}
                      </>
                    ) : (
                      'Builds on a lower form'
                    )}
                  </span>
                </button>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </dialog>
  )
}
