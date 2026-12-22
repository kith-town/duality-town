/** The table's own weapons and armor on the Builder's gear pages: write one in, change it, delete it. */
import { Button } from 'kithtown/ui/react/button'
import type { Character } from './character'
import {
  DAMAGE_DICE,
  DAMAGE_TYPES,
  dropOwn,
  HANDS,
  type Homebrew,
  homebrewOf,
  MAX_FEATURE,
  MAX_NAME,
  MAX_OWN,
  type OwnArmor,
  type OwnWeapon,
  ownSlug,
  putAway,
  RANGES,
  saveOwn,
  WEAPON_TRAITS,
  writtenDice
} from './homebrew'
import { cap } from './marks'
import { newId } from './store'

type Any = OwnWeapon | OwnArmor
/** Gear as the form has it, before it is saved. */
export type Draft = { label: string; gear: Any; feature: { name: string; text: string } }
const drafted = (gear: Any, label: string): Draft => ({
  label,
  gear,
  feature: gear.feature ?? { name: '', text: '' }
})

const newWeapon = (slot: OwnWeapon['slot'], tier: number): OwnWeapon =>
  ({
    slug: ownSlug(newId()),
    name: '',
    tier,
    slot,
    trait: 'agility',
    range: 'Melee',
    damage: { dice: 'd8', type: 'physical' },
    burden: 'One-Handed',
    feature: null
  }) as OwnWeapon

const newArmor = (tier: number): OwnArmor =>
  ({
    slug: ownSlug(newId()),
    name: '',
    tier,
    thresholds: { major: 6, severe: 13 },
    baseScore: 3,
    feature: null
  }) as OwnArmor

export function OwnGear({
  kind,
  slot = 'primary',
  c,
  tier,
  act,
  own: [draft, setDraft]
}: {
  kind: keyof Homebrew
  slot?: OwnWeapon['slot']
  c: Character
  /** The character's tier: what a new one starts at. */
  tier: number
  /** Makes the change, and says what else it did, with an Undo. */
  act:
    | ((
        change: (c: Character) => Character,
        say: (before: Character, after: Character) => string | null,
        keep?: (keyof Character)[]
      ) => void)
    | undefined
  /** What is being written, held by the page: reading a row of the list must not lose it. */
  own: [Draft | null, (d: Draft | null) => void]
}) {
  const all: Any[] = homebrewOf(c)[kind]
  const list = all.filter(x => !('slot' in x) || x.slot === slot)
  const what = kind === 'armor' ? 'armor' : 'weapon'
  if (draft)
    return (
      <OwnForm
        draft={draft}
        write={setDraft}
        save={gear => {
          const fresh = !all.some(x => x.slug === gear.slug)
          // Undo gives back what new gear displaced, and leaves what the player wrote.
          act?.(
            x => saveOwn(x, kind, gear),
            (was, now) => putAway(was, now) ?? (fresh ? null : `Saved ${gear.name}.`),
            fresh ? ['homebrew'] : []
          )
          setDraft(null)
        }}
        cancel={() => setDraft(null)}
      />
    )
  return (
    <section className="own-gear" aria-label={`Homebrew ${what}`}>
      {list.length > 0 && (
        <ul>
          {list.map(x => (
            <li key={x.slug}>
              <span>
                <b>{x.name}</b> Homebrew, Tier {x.tier}
                {x.tier > tier && ': above your tier for now'}
              </span>
              <Button native size="sm">
                <button
                  type="button"
                  className="mini"
                  aria-label={`Edit ${x.name}`}
                  onClick={() => setDraft(drafted(x, `Edit ${x.name}`))}
                >
                  Edit
                </button>
              </Button>
              <Button native size="sm">
                <button
                  type="button"
                  className="mini"
                  aria-label={`Delete ${x.name}`}
                  onClick={() =>
                    act?.(
                      y => dropOwn(y, x.slug),
                      () => `Deleted ${x.name}.`
                    )
                  }
                >
                  Delete
                </button>
              </Button>
            </li>
          ))}
        </ul>
      )}
      {all.length < MAX_OWN && (
        <Button native size="sm">
          <button
            type="button"
            className="mini"
            onClick={() =>
              setDraft(
                drafted(
                  kind === 'armor' ? newArmor(tier) : newWeapon(slot, tier),
                  `New homebrew ${what}`
                )
              )
            }
          >
            {kind === 'armor' ? 'Add homebrew armor' : 'Add a homebrew weapon'}
          </button>
        </Button>
      )}
    </section>
  )
}

function OwnForm({
  draft,
  write,
  save,
  cancel
}: {
  draft: Draft
  write: (draft: Draft) => void
  save: (gear: Any) => void
  cancel: () => void
}) {
  const { gear: x, feature, label } = draft
  const setFeature = (next: Draft['feature']) => write({ ...draft, feature: next })
  const dice = 'damage' in x ? writtenDice(x.damage.dice) : ''
  const badDice = 'damage' in x && !DAMAGE_DICE.test(dice)
  const badThresholds = 'thresholds' in x && x.thresholds.severe < x.thresholds.major
  const ok = x.name.trim() !== '' && !badDice && !badThresholds
  const put = (patch: Partial<OwnWeapon> | Partial<OwnArmor>) =>
    write({ ...draft, gear: { ...x, ...patch } as Any })
  const number = (text: string, value: number, max: number, to: (n: number) => void) => (
    <label>
      {text}
      <input
        type="number"
        min={0}
        max={max}
        value={value}
        onChange={e => to(Math.max(0, Math.min(max, Math.trunc(Number(e.target.value)) || 0)))}
      />
    </label>
  )
  const choice = <T extends string>(
    text: string,
    value: T,
    options: readonly T[],
    to: (v: T) => void
  ) => (
    <label>
      {text}
      <select value={value} onChange={e => to(e.target.value as T)}>
        {options.map(o => (
          <option key={o} value={o}>
            {cap(o)}
          </option>
        ))}
      </select>
    </label>
  )
  return (
    <form
      className="own-gear"
      aria-label={label}
      onSubmit={e => {
        e.preventDefault()
        if (!ok) return
        const [name, text] = [feature.name.trim(), feature.text.trim()]
        save({
          ...x,
          name: x.name.trim(),
          ...('damage' in x ? { damage: { ...x.damage, dice } } : {}),
          feature: name || text ? { name: name || 'Feature', text } : null
        } as Any)
      }}
    >
      <h2 className="wz-sub">{label}</h2>
      <div className="companion-form">
        <label>
          Name
          <input
            value={x.name}
            maxLength={MAX_NAME}
            required
            // biome-ignore lint/a11y/noAutofocus: the player just asked to write this
            autoFocus
            onChange={e => put({ name: e.target.value })}
          />
        </label>
        {choice('Tier', String(x.tier), ['1', '2', '3', '4'], t => put({ tier: Number(t) }))}
        {'slot' in x ? (
          <>
            {choice('Trait', x.trait as (typeof WEAPON_TRAITS)[number], WEAPON_TRAITS, trait =>
              put({ trait })
            )}
            {choice('Range', x.range as (typeof RANGES)[number], RANGES, range => put({ range }))}
            <label>
              Damage <small>before Proficiency</small>
              <input
                value={x.damage.dice}
                placeholder="d8+1"
                autoCapitalize="none"
                aria-invalid={badDice}
                onChange={e => put({ damage: { ...x.damage, dice: e.target.value } })}
              />
              {badDice && <small>One or two dice and a bonus, such as d8+1 or d6+d4</small>}
            </label>
            {choice(
              'Damage type',
              x.damage.type as (typeof DAMAGE_TYPES)[number],
              DAMAGE_TYPES,
              t => put({ damage: { ...x.damage, type: t } })
            )}
            {choice('Burden', x.burden as (typeof HANDS)[number], HANDS, burden => put({ burden }))}
          </>
        ) : (
          <>
            {number('Base Major threshold', x.thresholds.major, 60, major =>
              put({ thresholds: { ...x.thresholds, major } })
            )}
            {number('Base Severe threshold', x.thresholds.severe, 99, severe =>
              put({ thresholds: { ...x.thresholds, severe } })
            )}
            {number('Base Armor Score', x.baseScore, 12, baseScore => put({ baseScore }))}
          </>
        )}
        <label>
          Feature <small>optional</small>
          <input
            value={feature.name}
            maxLength={MAX_NAME}
            onChange={e => setFeature({ ...feature, name: e.target.value })}
          />
        </label>
        <label className="own-text">
          What it does <small>the sheet adds a bonus written like “+1 to Evasion”</small>
          <textarea
            rows={2}
            value={feature.text}
            maxLength={MAX_FEATURE}
            onChange={e => setFeature({ ...feature, text: e.target.value })}
          />
        </label>
      </div>
      {badThresholds && <p className="hint">Severe can’t be below Major.</p>}
      <div className="own-foot">
        <Button native size="sm">
          <button type="button" className="mini" onClick={cancel}>
            Cancel
          </button>
        </Button>
        <Button native size="sm">
          <button type="submit" className="mini" disabled={!ok}>
            Save
          </button>
        </Button>
      </div>
    </form>
  )
}
