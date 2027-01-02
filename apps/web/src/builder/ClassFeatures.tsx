import { type ReactNode, useId } from 'react'
import { Contacts } from './Contacts'
import { MAX_FEED } from './character'
import {
  type Form,
  favorOf,
  focusOf,
  formOf,
  holdPool,
  patronDie,
  spendFavor,
  switchForm
} from './classPools'
import type { Desk } from './desk'
import { keptFields, SPHERES } from './featurePicks'
import { Mini } from './Mini'
import { Track } from './marks'
import { Channel, Kept, Lunar, MutagenPick, TranscendencePick, WardType } from './PickControls'
import { askTitle, canPay, featureAttack } from './rollAsks'
import { StancePanel } from './StancePanel'
import { updateCharacter } from './store'

/** The patron's name and sphere of influence, which the SRD has a Warlock write on the sheet (p.26). */
function PatronLines({ desk: { c, d, readOnly } }: { desk: Desk }) {
  const patron = c.patron ?? { name: '', sphere: '' }
  const spheres = useId()
  const set = (patch: Partial<typeof patron>) =>
    updateCharacter(c.id, x => ({
      ...x,
      patron: { name: '', sphere: '', ...x.patron, ...patch }
    }))
  return (
    <span className="patron">
      {(['name', 'sphere'] as const).map(k => {
        const label = k === 'name' ? 'Patron' : 'Sphere of influence'
        return readOnly ? (
          patron[k] && (
            <span key={k}>
              {label} <b>{patron[k]}</b>
            </span>
          )
        ) : (
          <label key={k}>
            {label}
            <input
              value={patron[k]}
              maxLength={80}
              list={k === 'sphere' ? spheres : undefined}
              onChange={e => set({ [k]: e.target.value })}
            />
          </label>
        )
      })}
      <datalist id={spheres}>
        {SPHERES.map(s => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <span>
        Patron Die <b>d{patronDie(d)}</b>
      </span>
    </span>
  )
}

/** A form that changes every roll until it ends: Wolf Form and Hybrid Form for a Stress, Patron's Fury for a Favor. */
function FormSwitch({ form, desk: { c, d, play } }: { form: Form; desk: Desk }) {
  const now = formOf(c, d, form)
  if (!now) return null
  const favor = form === 'Patron’s Fury' ? favorOf(c, d) : null
  // The last Stress ends Hybrid Form, so it can't be what enters it.
  const last = d.stress.value - (form === 'Hybrid Form' ? 1 : 0)
  const broke = favor ? !favor.held : c.play.stress >= last
  return (
    <span className="feed">
      {now.on ? (
        <>
          <b>{form} is on</b>
          <Mini onClick={() => play(switchForm(c.play, now.key, false), `${form} ended`)}>End</Mini>
        </>
      ) : (
        <Mini
          disabled={broke}
          onClick={() =>
            play(
              {
                ...(favor ? {} : { stress: c.play.stress + 1 }),
                ...switchForm(
                  favor ? { ...c.play, ...spendFavor(c.play, favor, 1) } : c.play,
                  now.key,
                  true
                )
              },
              `${form} is on`
            )
          }
        >
          {favor ? 'Start: a Favor' : 'Enter: a Stress'}
        </Mini>
      )}
    </span>
  )
}

/** Whatever a feature's card does beyond its uses and its counter; null for most. */
export function classExtra(name: string, desk: Desk): ReactNode {
  const { c, d, play, roll, rolls } = desk
  if (keptFields(name))
    return (
      <Kept
        name={name}
        picks={c.picks}
        readOnly={desk.readOnly}
        set={picks => updateCharacter(c.id, x => ({ ...x, picks: picks(x.picks) }))}
      />
    )
  switch (name) {
    case 'Mutagens':
      return <MutagenPick desk={desk} />
    case 'Elemental Incarnation':
      return <Channel desk={desk} />
    case 'Transcendence':
      return <TranscendencePick desk={desk} />
    case 'Lunar Phases':
      return <Lunar desk={desk} />
    case 'Vital Ward':
      return <WardType desk={desk} />
    case 'Well-Connected':
      return <Contacts desk={desk} />
    case 'Combo Strike':
      return d.comboDie ? (
        <span className="feed">
          Combo Die <b>{d.comboDie}</b>
        </span>
      ) : null
    case 'Stance Fighter':
      return <StancePanel desk={desk} />
    case 'Keen Defenses': {
      const focus = focusOf(c, d)
      return focus ? (
        <Mini
          title="When you’re targeted by an attack, you can spend a Focus to gain a bonus to your Evasion equal to your tier against the attack."
          disabled={!focus.held}
          onClick={() =>
            play(holdPool(c.play, focus, focus.held - 1), `+${d.tier} Evasion against the attack`)
          }
        >
          +{d.tier} Evasion: a Focus
        </Mini>
      ) : null
    }
    case 'Focus Cannon':
    case 'Fangs': {
      const ask = rolls ? featureAttack(name, d) : null
      return ask ? (
        <Mini
          label={`Attack with ${name}`}
          title={`Attack roll: ${askTitle(ask, d)}${ask.focus ? ', for a Focus' : ''}`}
          disabled={!canPay(ask, c, d)}
          onClick={() => roll(ask)}
        >
          Attack
        </Mini>
      ) : null
    }
    case 'Patron’s Pact':
      return <PatronLines desk={desk} />
    case 'Wolf Form':
    case 'Hybrid Form':
    case 'Patron’s Fury':
      return <FormSwitch form={name} desk={desk} />
    case 'Feed':
      return (
        <span className="feed">
          <Track
            kind="dot"
            label="Feed tokens"
            value={c.play.feed}
            max={MAX_FEED}
            onChange={feed => play({ feed })}
          />
          <span>
            <b>
              {c.play.feed}/{MAX_FEED}
            </b>{' '}
            tokens
            {c.play.feed === 0 && ': disadvantage on action and reaction rolls'}
          </span>
        </span>
      )
  }
  return null
}
