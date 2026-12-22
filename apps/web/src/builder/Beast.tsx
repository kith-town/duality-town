/**
 * The Druid's Beastform on the sheet. `BeastSlot` sits above the weapons: the form
 * the Druid is in as a card, or the way into one. Rules: `wilds.ts`.
 */

import { Button } from 'kithtown/ui/react/button'
import { useEffect, useRef, useState } from 'react'
import { type Character, type Derived, type Play, TRAITS, type Trait } from './character'
import { cap, PlayCard, typeShort } from './marks'
import { Uses } from './Rest'
import type { RollAsk } from './rollAsk'
import { signed } from './stats'
import { basesFor, formsFor, isEvolved, isHybrid, shapeOf, transformCost } from './wilds'

type PlayFn = (patch: Partial<Play>) => void
type UsesProps = { used: string[]; toggle: (key: string) => void }

/** On a number the form changed. */
export const BeastTag = () => <i className="beast-tag">Beastform</i>

export function BeastSlot({
  c,
  d,
  play,
  roll,
  uses,
  shut,
  fold
}: {
  c: Character
  d: Derived
  play: PlayFn
  roll: (ask: RollAsk) => void
  uses: UsesProps
  shut: boolean
  fold: () => void
}) {
  const [picking, setPicking] = useState(false)
  const b = d.beast
  const w = d.beastAttack
  const mod = b ? d.traits[b.trait] : null
  return (
    <div className="equip-slot">
      <h2 className="pane-head">
        Beastform
        {b && (
          <Button native>
            <button type="button" className="stat-label as-link" onClick={() => setPicking(true)}>
              Change
            </button>
          </Button>
        )}
      </h2>
      {b && w ? (
        <PlayCard
          className="item beast"
          color="var(--domain-sage)"
          glyph="ancestry"
          banner={{ label: 'Tier', value: b.tier }}
          name={b.name}
          href="/beastforms/"
          lines={{
            what: b.features.map(f => f.name).join(', '),
            how: (
              <>
                <span>{w.range}</span>
                <span>
                  {signed(mod?.value ?? 0)} {cap(b.trait)}
                </span>
              </>
            )
          }}
          badge={
            <>
              {w.damage} <small>{typeShort(w.type)}</small>
            </>
          }
          page={b.page}
          shut={shut}
          fold={fold}
          action={
            <Button native size="sm">
              <button
                type="button"
                className="mini pcard-roll"
                onClick={() =>
                  roll({
                    label: `${b.name} attack`,
                    parts: mod ? [{ label: cap(b.trait), value: mod.value }] : [],
                    damage: { notation: w.damage, type: typeShort(w.type) }
                  })
                }
                aria-label={`Roll ${b.name} attack`}
                title={`Attack roll: 2d12${mod ? ` ${signed(mod.value)} ${cap(b.trait)}` : ''}, damage ${w.damage}`}
              >
                Roll
              </button>
            </Button>
          }
          foot={
            <Button native size="sm">
              <button
                type="button"
                className="mini"
                onClick={() => play({ beastform: null, beastBase: null, beastTrait: null })}
              >
                Drop out of Beastform
              </button>
            </Button>
          }
        >
          <p className="item-line">
            {b.examples}.{' '}
            <b>
              {cap(b.trait)} {signed(b.traitBonus)}
            </b>
            {c.play.beastTrait && (
              <>
                , <b>{cap(c.play.beastTrait)} +1</b> from Evolution
              </>
            )}
            , <b>Evasion {signed(b.evasion)}</b>. Attack with {cap(b.trait)} at {w.range} range for{' '}
            <b>{w.damage}</b> {w.type} damage.
          </p>
          {b.features.map(f => (
            <div key={f.name} className="feat">
              <b>{f.name}.</b> {plain(f.text)}
              <Uses owner={`beast:${b.slug}:${f.name}`} text={f.text} {...uses} />
            </div>
          ))}
          <p className="hint">
            No weapons and no spells from domain cards while transformed. Armor Slots you mark stay
            marked when you drop out.
          </p>
        </PlayCard>
      ) : (
        <p className="equip-empty">
          In your own form.{' '}
          <Button native size="sm">
            <button type="button" className="mini" onClick={() => setPicking(true)}>
              Transform
            </button>
          </Button>
        </p>
      )}
      {b && b.advantages.length > 0 && (
        <p className="beast-note">
          <b>Advantage on</b> {b.advantages.join(', ')}
        </p>
      )}
      {picking && <BeastPicker c={c} d={d} play={play} close={() => setPicking(false)} />}
    </div>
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
