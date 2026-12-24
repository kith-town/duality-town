/** The homebrew editor's fields: an adversary's stat block, an environment's, and the features of either. */
import { Button } from 'kithtown/ui/react/button'
import { cloneElement, type ReactElement, useId, useState } from 'react'
import { Part } from '../builder/Part'
import { TYPE_NOTES, TYPES } from './data'
import { type AdversaryType, BP_COST } from './encounter'
import { playable } from './fight'
import { type HomebrewAdversary, type HomebrewEnvironment, toTier } from './homebrew'
import { Check } from './parts'

const RANGES = ['Melee', 'Very Close', 'Close', 'Far', 'Very Far'] as const
const DAMAGE = ['physical', 'magic', 'physical or magic'] as const
const ENV_TYPES = ['Event', 'Exploration', 'Social', 'Traversal'] as const

/** A labelled field in the form grid: its one input or select gets the label's id. */
function F({
  label,
  wide,
  wrong,
  children
}: {
  label: string
  wide?: boolean
  /** What to fix, when what is typed cannot be played. */
  wrong?: string | false
  children: ReactElement<{
    id?: string
    'aria-invalid'?: boolean
    'aria-describedby'?: string
  }>
}) {
  const id = useId()
  const hint = `${id}-hint`
  return (
    <div className={wide ? 'field wide' : 'field'}>
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, {
        id,
        ...(wrong && { 'aria-invalid': true, 'aria-describedby': hint })
      })}
      {wrong && (
        <small id={hint} className="wrong">
          {wrong}
        </small>
      )}
    </div>
  )
}

/**
 * A whole number from `min` to 99. What is typed stays as typed until the field
 * is left, so it can be emptied and written again; an empty field saves null.
 */
function Whole({
  value,
  min = 1,
  onChange,
  ...rest
}: {
  value: number | null | undefined
  min?: number
  onChange: (n: number | null) => void
  placeholder?: string
}) {
  const [typed, setTyped] = useState<string | null>(null)
  return (
    <input
      {...rest}
      type="number"
      min={min}
      max={99}
      value={typed ?? value ?? ''}
      onChange={ev => {
        const text = ev.target.value
        setTyped(text)
        onChange(
          text.trim() === '' ? null : Math.min(99, Math.max(min, Math.trunc(Number(text)) || min))
        )
      }}
      onBlur={() => setTyped(null)}
    />
  )
}

function TierPick({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <fieldset className="field">
      <legend>Tier</legend>
      <div className="facets">
        {[1, 2, 3, 4].map(t => (
          <Button native size="sm" key={t}>
            <button
              type="button"
              className="facet"
              aria-pressed={value === t}
              onClick={() => onChange(t)}
            >
              {t}
            </button>
          </Button>
        ))}
      </div>
    </fieldset>
  )
}

export function AdversaryForm({
  a,
  set
}: {
  a: HomebrewAdversary
  set: (p: Partial<HomebrewAdversary>) => void
}) {
  const { major, severe } = a.thresholds
  const typeSays = useId()
  const atk = (p: Partial<HomebrewAdversary['attack']>) => set({ attack: { ...a.attack, ...p } })
  return (
    <>
      <Part name="What it is">
        <div className="fields">
          <F label="Name" wide>
            <input value={a.name} onChange={ev => set({ name: ev.target.value })} />
          </F>
          <TierPick value={a.tier} onChange={tier => set(toTier(a, tier))} />
          <F label="Type">
            <select
              value={a.type}
              aria-describedby={typeSays}
              onChange={ev => {
                const type = ev.target.value as AdversaryType
                set({ type, hordeHp: type === 'Horde' ? (a.hordeHp ?? 2) : undefined })
              }}
            >
              {TYPES.map(t => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </F>
          {a.type === 'Horde' && (
            <F label="Members per HP">
              <Whole value={a.hordeHp} onChange={n => set({ hordeHp: n ?? undefined })} />
            </F>
          )}
          <small id={typeSays} className="wide">
            {TYPE_NOTES[a.type]} {BP_COST[a.type]} Battle Points{a.type === 'Minion' && ' a group'}.
          </small>
          <F label="Description" wide>
            <input
              value={a.description}
              placeholder="One line: what the PCs see"
              onChange={ev => set({ description: ev.target.value })}
            />
          </F>
          <F label="Motives & Tactics" wide>
            <input
              value={a.motives}
              placeholder="Ambush, hoard, protect the nest"
              onChange={ev => set({ motives: ev.target.value })}
            />
          </F>
          <F label="Experiences" wide>
            <input
              value={(a.experiences ?? []).join(', ')}
              placeholder="Keen Senses +2, Tracker +3"
              onChange={ev =>
                set({
                  experiences: ev.target.value
                    .split(',')
                    .map(x => x.trimStart())
                    .filter((x, i, all) => x || i === all.length - 1)
                })
              }
            />
          </F>
        </div>
      </Part>

      <Part name="Numbers" of="the SRD’s usual ones for its tier, until you change them">
        <div className="fields few">
          <F label="Difficulty">
            <Whole
              value={typeof a.difficulty === 'number' ? a.difficulty : null}
              onChange={n => n !== null && set({ difficulty: n })}
            />
          </F>
          <F label="Major">
            <Whole
              value={major}
              placeholder="–"
              onChange={n => set({ thresholds: { ...a.thresholds, major: n } })}
            />
          </F>
          <F
            label="Severe"
            wrong={major !== null && severe !== null && severe <= major && 'Higher than Major'}
          >
            <Whole
              value={severe}
              placeholder="–"
              onChange={n => set({ thresholds: { ...a.thresholds, severe: n } })}
            />
          </F>
          <F label="Hit Points">
            <Whole min={0} value={a.hp} placeholder="–" onChange={n => set({ hp: n })} />
          </F>
          <F label="Stress">
            <Whole min={0} value={a.stress} placeholder="–" onChange={n => set({ stress: n })} />
          </F>
        </div>
      </Part>

      <Part name="Attack">
        <div className="fields">
          <F label="Attack name">
            <input
              value={a.attack.name}
              placeholder="Claws"
              onChange={ev => atk({ name: ev.target.value })}
            />
          </F>
          <F label="Modifier" wrong={!playable(a.attack.modifier) && 'A number, such as +2'}>
            <input
              value={a.attack.modifier}
              placeholder="+2"
              onChange={ev => atk({ modifier: ev.target.value })}
            />
          </F>
          <F label="Range">
            <select
              value={a.attack.range}
              onChange={ev => atk({ range: ev.target.value as (typeof RANGES)[number] })}
            >
              {RANGES.map(r => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </F>
          <F label="Damage" wrong={!playable(a.attack.damage) && 'Dice, such as 1d10+2'}>
            <input
              value={a.attack.damage}
              placeholder="1d10+2"
              onChange={ev => atk({ damage: ev.target.value })}
            />
          </F>
          <F label="Damage type">
            <select
              value={a.attack.damageType}
              onChange={ev => atk({ damageType: ev.target.value as (typeof DAMAGE)[number] })}
            >
              {DAMAGE.map(d => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </F>
          <Check
            checked={!!a.attack.direct}
            onChange={direct => atk({ direct: direct || undefined })}
          >
            Direct damage
          </Check>
        </div>
      </Part>
    </>
  )
}

export function EnvironmentForm({
  e,
  set
}: {
  e: HomebrewEnvironment
  set: (p: Partial<HomebrewEnvironment>) => void
}) {
  return (
    <Part name="What it is">
      <div className="fields">
        <F label="Name" wide>
          <input value={e.name} onChange={ev => set({ name: ev.target.value })} />
        </F>
        <TierPick value={e.tier} onChange={tier => set({ tier })} />
        <F label="Type">
          <select
            value={e.type}
            onChange={ev => set({ type: ev.target.value as (typeof ENV_TYPES)[number] })}
          >
            {ENV_TYPES.map(t => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </F>
        <F label="Difficulty">
          <Whole
            value={typeof e.difficulty === 'number' ? e.difficulty : null}
            onChange={n => n !== null && set({ difficulty: n })}
          />
        </F>
        <F label="Description" wide>
          <input
            value={e.description}
            placeholder="One line: what the place is"
            onChange={ev => set({ description: ev.target.value })}
          />
        </F>
        <F label="Impulses" wide>
          <input
            value={e.impulses}
            placeholder="Swallow the unwary, echo old grief"
            onChange={ev => set({ impulses: ev.target.value })}
          />
        </F>
        <F label="Potential Adversaries" wide>
          <input
            value={e.potentialAdversaries}
            placeholder="Who might show up here"
            onChange={ev => set({ potentialAdversaries: ev.target.value })}
          />
        </F>
      </div>
    </Part>
  )
}

type Feature = HomebrewAdversary['features'][number]

const KINDS: { key: NonNullable<Feature['kind']>; label: string }[] = [
  { key: 'passive', label: 'Passive' },
  { key: 'action', label: 'Action' },
  { key: 'reaction', label: 'Reaction' },
  { key: 'fear', label: 'Fear Feature' },
  { key: 'evolution', label: 'Evolution' }
]

export function FeaturesForm({ list, set }: { list: Feature[]; set: (f: Feature[]) => void }) {
  const edit = (i: number, p: Partial<Feature>) =>
    set(list.map((f, j) => (j === i ? { ...f, ...p } : f)))
  const move = (i: number, by: number) => {
    const j = i + by
    if (j < 0 || j >= list.length) return
    const next = [...list]
    const [f] = next.splice(i, 1)
    if (f) next.splice(j, 0, f)
    set(next)
  }
  return (
    <Part name="Features">
      {list.map((f, i) => (
        <article key={i} className="blk hb-feature" aria-label={f.name || `Feature ${i + 1}`}>
          <div className="hb-top">
            <input
              value={f.name}
              placeholder="Feature name"
              aria-label="Feature name"
              onChange={ev => edit(i, { name: ev.target.value })}
            />
            <select
              value={f.kind ?? ''}
              aria-label="Kind"
              onChange={ev => edit(i, { kind: (ev.target.value || undefined) as Feature['kind'] })}
            >
              <option value="">No kind</option>
              {KINDS.map(k => (
                <option key={k.key} value={k.key}>
                  {k.label}
                </option>
              ))}
            </select>
            <span className="hb-moves">
              <Button native size="sm">
                <button
                  type="button"
                  className="x"
                  aria-label="Move up"
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  ▴
                </button>
              </Button>
              <Button native size="sm">
                <button
                  type="button"
                  className="x"
                  aria-label="Move down"
                  disabled={i === list.length - 1}
                  onClick={() => move(i, 1)}
                >
                  ▾
                </button>
              </Button>
              <Button native size="sm">
                <button
                  type="button"
                  className="x"
                  aria-label={`Remove ${f.name || 'feature'}`}
                  onClick={() => set(list.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </Button>
            </span>
          </div>
          <textarea
            value={f.text}
            rows={2}
            placeholder="What it does. **Bold** and *italic* work, as on the SRD’s cards."
            aria-label="Feature text"
            onChange={ev => edit(i, { text: ev.target.value })}
          />
        </article>
      ))}
      <Button native>
        <button
          type="button"
          className="mini"
          onClick={() => set([...list, { name: '', kind: 'action', text: '' }])}
        >
          Add a feature
        </button>
      </Button>
    </Part>
  )
}
