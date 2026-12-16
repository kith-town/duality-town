/**
 * The Druid's Beastform and the Beastbound Ranger's companion on the sheet.
 *
 * `BeastSlot` sits above the weapons: it shows the form the Druid is in as a
 * card, or the way into one. `CompanionCard` is the companion sheet as one card.
 * The rules are in `wilds.ts`.
 */

import { Button } from 'kithtown/ui/react/button'
import { useEffect, useRef, useState } from 'react'
import { type Character, type Derived, type Play, signed, TRAITS, type Trait } from './character'
import type { RollAsk } from './Dice'
import { cap, PlayCard, Track, typeShort } from './marks'
import { Uses } from './Rest'
import { updateCharacter } from './store'
import {
  basesFor,
  type Companion,
  formsFor,
  isEvolved,
  isHybrid,
  newCompanion,
  openTraining,
  shapeOf,
  TRAINING,
  type Training,
  type TrainingId,
  transformCost,
} from './wilds'

type PlayFn = (patch: Partial<Play>) => void
type UsesProps = { used: string[]; toggle: (key: string) => void }

/* ---- Beastform ---- */

export function BeastSlot({
  c,
  d,
  play,
  roll,
  uses,
  shut,
  fold,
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
          type={`Beastform · ${signed(mod?.value ?? 0)} ${cap(b.trait)} · ${w.range}`}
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
                    damage: { notation: w.damage, type: typeShort(w.type) },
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
          {b.advantages.length > 0 && (
            <p className="item-line">
              <b>Advantage on:</b> {b.advantages.join(', ')}
            </p>
          )}
          {b.features.map((f) => (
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
  close,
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
  const form = forms.find((f) => f.slug === slug)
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
      hope: c.play.hope - cost.hope,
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
              {basesFor(form.slug).map((x) => (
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
          {(shape?.features ?? form.features).map((f) => (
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
              {TRAITS.map((t) => (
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
          {forms.map((f) => (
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

/* ---- Companion ---- */

export function CompanionCard({
  c,
  d,
  play,
  roll,
  uses,
  shut,
  fold,
}: {
  c: Character
  d: Derived
  play: PlayFn
  roll: (ask: RollAsk) => void
  uses: UsesProps
  shut: boolean
  fold: () => void
}) {
  const [editing, setEditing] = useState(false)
  const k = c.companion
  const s = d.companion
  const save = (patch: Partial<Companion>) =>
    updateCharacter(c.id, (x) => ({
      ...x,
      companion: { ...(x.companion ?? newCompanion()), ...patch },
    }))

  if (!k || !s)
    return (
      <>
        <h2 className="pane-head">Companion</h2>
        <p className="equip-empty">
          No companion yet.{' '}
          <Button native size="sm">
            <button
              type="button"
              className="mini"
              onClick={() => {
                save({})
                setEditing(true)
              }}
            >
              Set up your companion
            </button>
          </Button>
        </p>
      </>
    )

  const spell = d.spellcastTrait
  const spellValue = spell ? (d.traits[spell]?.value ?? 0) : 0
  const damage = `${d.proficiency}${s.die}`
  const out = s.stressSlots > 0 && c.play.companionStress >= s.stressSlots
  const type = typeShort(k.damageType)

  return (
    <>
      <h2 className="pane-head">
        Companion
        <Button native>
          <button type="button" className="stat-label as-link" onClick={() => setEditing(!editing)}>
            {editing ? 'Done' : 'Edit'}
          </button>
        </Button>
      </h2>
      <PlayCard
        className="companion"
        color="var(--domain-sage)"
        glyph="ancestry"
        name={k.name || 'Unnamed companion'}
        href="/rules/ranger-companion/"
        type={`${k.animal || 'Animal companion'} · Evasion ${s.evasion} · ${s.range}`}
        badge={
          <>
            {damage} <small>{type}</small>
          </>
        }
        page={21}
        shut={shut && !editing}
        fold={fold}
        action={
          <Button native size="sm">
            <button
              type="button"
              className="mini pcard-roll"
              disabled={out}
              onClick={() =>
                roll({
                  label: `${k.name || 'Companion'}: Spellcast Roll`,
                  parts: spell ? [{ label: `${cap(spell)} (Spellcast)`, value: spellValue }] : [],
                  damage: { notation: damage, type },
                  experiences: s.experiences,
                })
              }
            >
              Command
            </button>
          </Button>
        }
      >
        {editing && <CompanionForm k={k} names={s.experiences.length} save={save} />}
        <div className="companion-stress">
          <span className="stat-label">
            Stress{' '}
            <b>
              {c.play.companionStress}/{s.stressSlots}
            </b>
          </span>
          <Track
            kind="stress"
            label="Companion Stress"
            value={c.play.companionStress}
            max={s.stressSlots}
            onChange={(companionStress) => play({ companionStress })}
          />
        </div>
        {out && (
          <p className="notice inline">
            Last Stress marked: they leave the scene until your next long rest.
          </p>
        )}
        <p className="item-line">
          {k.attack ? `${k.attack}: ` : 'Attack: '}
          <b>{damage}</b> {k.damageType} damage at <b>{s.range}</b> range, using your Proficiency.
          Any damage they take marks 1 Stress.
        </p>
        <p className="item-line">
          <b>Experiences:</b>{' '}
          {s.experiences
            .filter((e) => e.name)
            .map((e) => `${e.name} ${signed(e.value)}`)
            .join(', ') || 'none named yet'}
        </p>
        <TrainingList c={c} k={k} toChoose={s.toChoose} names={s.experiences} uses={uses} />
      </PlayCard>
    </>
  )
}

function CompanionForm({
  k,
  names,
  save,
}: {
  k: Companion
  names: number
  save: (patch: Partial<Companion>) => void
}) {
  const setName = (i: number, value: string) => {
    const experiences = Array.from({ length: names }, (_, j) => k.experiences[j] ?? '')
    experiences[i] = value
    save({ experiences })
  }
  return (
    <div className="companion-form">
      <label>
        Name
        <input value={k.name} onChange={(e) => save({ name: e.target.value })} />
      </label>
      <label>
        Animal
        <input
          value={k.animal}
          placeholder="Wolf, hawk, bear"
          onChange={(e) => save({ animal: e.target.value })}
        />
      </label>
      <label>
        Standard attack
        <input
          value={k.attack}
          placeholder="Bite, talons"
          onChange={(e) => save({ attack: e.target.value })}
        />
      </label>
      <label>
        Damage
        <select
          value={k.damageType}
          onChange={(e) => save({ damageType: e.target.value as Companion['damageType'] })}
        >
          <option value="physical">Physical</option>
          <option value="magic">Magic</option>
        </select>
      </label>
      {Array.from({ length: names }, (_, i) => (
        <label key={i}>
          Experience {i + 1}
          <input value={k.experiences[i] ?? ''} onChange={(e) => setName(i, e.target.value)} />
        </label>
      ))}
      <label>
        Stress slots <small>from your companion sheet, before Resilient</small>
        <input
          type="number"
          min={1}
          max={12}
          value={k.stressSlots}
          onChange={(e) =>
            save({
              stressSlots: Math.max(1, Math.min(12, Math.trunc(Number(e.target.value)) || 1)),
            })
          }
        />
      </label>
    </div>
  )
}

function TrainingList({
  c,
  k,
  toChoose,
  names,
  uses,
}: {
  c: Character
  k: Companion
  toChoose: number
  names: { index: number; name: string }[]
  uses: UsesProps
}) {
  const setTraining = (training: Training[]) =>
    updateCharacter(c.id, (x) =>
      x.companion ? { ...x, companion: { ...x.companion, training } } : x,
    )
  const add = (option: TrainingId) =>
    setTraining([
      ...k.training,
      {
        option,
        ...(option === 'intelligent' ? { experience: 0 } : {}),
        ...(option === 'vicious' ? { step: 'damage' as const } : {}),
      },
    ])
  const patch = (i: number, p: Partial<Training>) =>
    setTraining(k.training.map((t, j) => (j === i ? { ...t, ...p } : t)))
  return (
    <div className="training">
      <p className="item-line">
        <b>Training</b>
        {toChoose > 0 && <span className="tstat-badge">{toChoose} to choose</span>}
      </p>
      {k.training.length > 0 && (
        <ul>
          {k.training.map((t, i) => (
            <li key={i}>
              <span>
                <b>{TRAINING[t.option].name}.</b> {TRAINING[t.option].gain}
                <Uses owner={`companion:${t.option}`} text={TRAINING[t.option].gain} {...uses} />
              </span>
              {t.option === 'intelligent' && (
                <select
                  aria-label="Experience raised"
                  value={t.experience ?? 0}
                  onChange={(e) => patch(i, { experience: Number(e.target.value) })}
                >
                  {names.map((n) => (
                    <option key={n.index} value={n.index}>
                      {n.name || `Experience ${n.index + 1}`}
                    </option>
                  ))}
                </select>
              )}
              {t.option === 'vicious' && (
                <select
                  aria-label="What Vicious steps up"
                  value={t.step ?? 'damage'}
                  onChange={(e) => patch(i, { step: e.target.value as Training['step'] })}
                >
                  <option value="damage">Damage die</option>
                  <option value="range">Range</option>
                </select>
              )}
              <Button native size="sm">
                <button
                  type="button"
                  className="mini"
                  aria-label={`Remove ${TRAINING[t.option].name}`}
                  onClick={() => setTraining(k.training.filter((_, j) => j !== i))}
                >
                  Remove
                </button>
              </Button>
            </li>
          ))}
        </ul>
      )}
      {toChoose > 0 && (
        <span className="training-add">
          {openTraining(k).map((id) => (
            <Button native key={id}>
              <button
                type="button"
                className="facet"
                title={TRAINING[id].gain}
                onClick={() => add(id)}
              >
                {TRAINING[id].name}
              </button>
            </Button>
          ))}
        </span>
      )}
    </div>
  )
}
