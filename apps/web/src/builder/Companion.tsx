/** The Beastbound Ranger's companion: its attack, its form and its training. Rules: `wilds.ts`. */
import { useState } from 'react'
import type { Desk } from './desk'
import { Mini } from './Mini'
import { Note } from './Note'
import { Uses } from './Rest'
import { askTitle, companionAsk } from './rollAsks'
import { signed } from './stats'
import { updateCharacter } from './store'
import { AttackBlock, damageSum } from './Weapons'
import {
  type Companion,
  newCompanion,
  openTraining,
  TRAINING,
  type Training,
  type TrainingId
} from './wilds'

/** The companion as something to attack with. What is marked on it is on the sheet's dark half. */
export function CompanionBlock({ desk: { c, d, roll, deal, readOnly, rolls } }: { desk: Desk }) {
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
      <p className="says">
        No companion yet.{' '}
        {!readOnly && (
          <button
            type="button"
            className="lnk"
            onClick={() => {
              save({})
              setEditing(true)
            }}
          >
            Set up your companion
          </button>
        )}
      </p>
    )

  const out = s.stressSlots > 0 && c.play.companionStress >= s.stressSlots
  const attack = companionAsk(c, d)
  const name = k.name || 'your companion'
  const known = s.experiences.filter(e => e.name)
  return (
    <AttackBlock
      name={name}
      heading={
        <Note
          as="h3"
          title={k.name || 'Unnamed companion'}
          text={`${k.animal || 'Animal companion'}. Make a Spellcast Roll to connect with your companion and command them to take action. When your companion would take any amount of damage, they mark a Stress.`}
          page={21}
          href="/rules/ranger-companion/"
        >
          {k.name || 'Unnamed companion'}
        </Note>
      }
      damage={attack?.damage?.notation}
      prof={d.proficiency}
      sum={damageSum({ name, dice: s.die, type: k.damageType }, d)}
      how={`${k.attack ? `${k.attack}, ` : ''}${s.range}, Spellcast Roll, ${k.damageType}`}
      attack={
        rolls
          ? {
              title: attack ? `Spellcast Roll to command: ${askTitle(attack, d)}` : undefined,
              press: attack && !out ? () => roll(attack) : undefined
            }
          : undefined
      }
    >
      {known.length > 0 && <p>{known.map(e => `${e.name} ${signed(e.value)}`).join(', ')}</p>}
      {editing ? (
        <>
          <CompanionForm k={k} names={s.experiences.length} save={save} />
          {(k.training.length > 0 || s.toChoose > 0) && (
            <h4>Training {s.toChoose > 0 && <span className="of">{s.toChoose} to choose</span>}</h4>
          )}
          <TrainingList
            k={k}
            toChoose={s.toChoose}
            earned={s.earned}
            names={s.experiences}
            setTraining={training => save({ training })}
          />
        </>
      ) : (
        k.training.map((t, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the same training can be taken twice
          <div key={i}>
            <b>{TRAINING[t.option].name}:</b> {TRAINING[t.option].gain}
            {i < s.earned ? (
              <Uses owner={`companion:${t.option}`} text={TRAINING[t.option].gain} {...deal.uses} />
            ) : (
              <i> More than your levels give: it does not count.</i>
            )}
          </div>
        ))
      )}
      {!readOnly && (
        <footer className="blk-foot">
          <button type="button" className="lnk" onClick={() => setEditing(!editing)}>
            {editing ? 'Done' : 'Edit companion'}
          </button>
          {!editing && s.toChoose > 0 && (
            <span className="figure-tag">{s.toChoose} training to choose</span>
          )}
        </footer>
      )}
    </AttackBlock>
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
    <div className="fields">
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
      <label className="wide">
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

/** The training a companion has, and the options still to choose, each with what it gives. */
export function TrainingList({
  k,
  toChoose,
  earned,
  names,
  from = 0,
  setTraining
}: {
  k: Companion
  toChoose: number
  /** How many count: a character with more has picked past what their levels give. */
  earned: number
  names: { index: number; name: string }[]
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
    <ul className="offers">
      {k.training.map((t, i) =>
        i < from ? null : (
          // biome-ignore lint/suspicious/noArrayIndexKey: the same training can be taken twice
          <li key={`has-${i}`} className="on">
            <span>
              <b>{TRAINING[t.option].name}:</b> {TRAINING[t.option].gain}
              {i >= earned && <i> More than your levels give: it does not count.</i>}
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
            <Mini
              label={`Remove ${TRAINING[t.option].name}`}
              onClick={() => setTraining(k.training.filter((_, j) => j !== i))}
            >
              Remove
            </Mini>
          </li>
        )
      )}
      {toChoose > 0 &&
        openTraining(k).map(id => (
          <li key={id}>
            <span>
              <b>{TRAINING[id].name}:</b> {TRAINING[id].gain}
            </span>
            <Mini label={`Train ${TRAINING[id].name}`} onClick={() => add(id)}>
              Train
            </Mini>
          </li>
        ))}
    </ul>
  )
}
