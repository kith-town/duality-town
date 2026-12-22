/** The Beastbound Ranger's companion sheet as one card, with its form and training. Rules: `wilds.ts`. */
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { diceContext } from './cardDice'
import type { Character, Derived, Play } from './character'
import { Mini } from './Mini'
import { PlayCard, Track, typeShort } from './marks'
import { Uses } from './Rest'
import type { RollAsk } from './rollAsk'
import { addFlat, signed } from './stats'
import { updateCharacter } from './store'
import {
  type Companion,
  newCompanion,
  openTraining,
  TRAINING,
  type Training,
  type TrainingId
} from './wilds'

type PlayFn = (patch: Partial<Play>) => void
type UsesProps = { used: string[]; toggle: (key: string) => void }

export function CompanionCard({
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
  const [editing, setEditing] = useState(false)
  const k = c.companion
  const s = d.companion
  const save = (patch: Partial<Companion>) =>
    updateCharacter(c.id, x => ({
      ...x,
      companion: { ...(x.companion ?? newCompanion()), ...patch }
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

  // It gains what applies to the ranger's own attacks (SRD p.22), their damage bonuses too.
  const bonus = diceContext(d)
  const damage = addFlat(
    `${d.proficiency}${s.die}`,
    (bonus.damage ?? 0) + (k.damageType === 'physical' ? (bonus.physical ?? 0) : 0)
  )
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
              aria-label={`Roll ${k.name || 'Companion'}: command with a Spellcast Roll`}
              title={`Spellcast Roll to command, damage ${damage}`}
              onClick={() =>
                roll({
                  label: `${k.name || 'Companion'}: Spellcast Roll`,
                  parts: [],
                  traits: d.spellcastTraits,
                  // It gains what applies to the ranger's own attacks (SRD p.22): Wolf Form, Slayer Dice.
                  damage: { notation: damage, type },
                  experiences: s.experiences
                })
              }
            >
              Roll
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
            onChange={companionStress => play({ companionStress })}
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
            .filter(e => e.name)
            .map(e => `${e.name} ${signed(e.value)}`)
            .join(', ') || 'none named yet'}
        </p>
        <TrainingList
          k={k}
          toChoose={s.toChoose}
          earned={s.earned}
          names={s.experiences}
          uses={uses}
          setTraining={training => save({ training })}
        />
      </PlayCard>
    </>
  )
}

function CompanionForm({
  k,
  names,
  save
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
        <input value={k.name} onChange={e => save({ name: e.target.value })} />
      </label>
      <label>
        Animal
        <input
          value={k.animal}
          placeholder="Wolf, hawk, bear"
          onChange={e => save({ animal: e.target.value })}
        />
      </label>
      <label>
        Standard attack
        <input
          value={k.attack}
          placeholder="Bite, talons"
          onChange={e => save({ attack: e.target.value })}
        />
      </label>
      <label>
        Damage
        <select
          value={k.damageType}
          onChange={e => save({ damageType: e.target.value as Companion['damageType'] })}
        >
          <option value="physical">Physical</option>
          <option value="magic">Magic</option>
        </select>
      </label>
      {Array.from({ length: names }, (_, i) => (
        <label key={i}>
          Experience {i + 1}
          <input value={k.experiences[i] ?? ''} onChange={e => setName(i, e.target.value)} />
        </label>
      ))}
      <label>
        Stress slots <small>from your companion sheet, before Resilient</small>
        <input
          type="number"
          min={1}
          max={12}
          value={k.stressSlots}
          onChange={e =>
            save({
              stressSlots: Math.max(1, Math.min(12, Math.trunc(Number(e.target.value)) || 1))
            })
          }
        />
      </label>
    </div>
  )
}

/** The training a companion has, and the options still to choose. */
export function TrainingList({
  k,
  toChoose,
  earned,
  names,
  uses,
  from = 0,
  setTraining
}: {
  k: Companion
  toChoose: number
  /** How many count: a character with more has picked past what their levels give. */
  earned: number
  names: { index: number; name: string }[]
  /** The options' limited uses, on the sheet. A level up has none, and spells out what each gives. */
  uses?: UsesProps
  /** Lists only the options after this many: a level up's own. */
  from?: number
  setTraining: (training: Training[]) => void
}) {
  const add = (option: TrainingId) =>
    setTraining([
      ...k.training,
      {
        option,
        ...(option === 'intelligent' ? { experience: 0 } : {}),
        ...(option === 'vicious' ? { step: 'damage' as const } : {})
      }
    ])
  const patch = (i: number, p: Partial<Training>) =>
    setTraining(k.training.map((t, j) => (j === i ? { ...t, ...p } : t)))
  return (
    <div className="training">
      <p className="item-line">
        <b>Training</b>
        {toChoose > 0 && <span className="tstat-badge">{toChoose} to choose</span>}
      </p>
      {k.training.length > from && (
        <ul>
          {k.training.map((t, i) =>
            i < from ? null : (
              <li key={i}>
                <span>
                  <b>{TRAINING[t.option].name}.</b> {TRAINING[t.option].gain}
                  {i >= earned && <i> More than your levels give: it does not count.</i>}
                  {uses && (
                    <Uses
                      owner={`companion:${t.option}`}
                      text={TRAINING[t.option].gain}
                      {...uses}
                    />
                  )}
                </span>
                {t.option === 'intelligent' && (
                  <select
                    aria-label="Experience raised"
                    value={t.experience ?? 0}
                    onChange={e => patch(i, { experience: Number(e.target.value) })}
                  >
                    {names.map(n => (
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
                    onChange={e => patch(i, { step: e.target.value as Training['step'] })}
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
            )
          )}
        </ul>
      )}
      {toChoose > 0 && !uses && (
        <ul>
          {openTraining(k).map(id => (
            <li key={id}>
              <span>
                <b>{TRAINING[id].name}.</b> {TRAINING[id].gain}
              </span>
              <Mini label={`Train ${TRAINING[id].name}`} onClick={() => add(id)}>
                Train
              </Mini>
            </li>
          ))}
        </ul>
      )}
      {toChoose > 0 && uses && (
        <span className="training-add">
          {openTraining(k).map(id => (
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
