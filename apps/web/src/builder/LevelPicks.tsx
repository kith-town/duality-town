/**
 * The two advancements of a level: the ones taken, each with what it still asks, over the lists of
 * the tiers that are open. An advancement can be taken as often as it has dots to fill.
 */

import { cap } from '../lib/words'
import { ADVANCEMENTS } from './advancements'
import { type Advancement, isAchievementLevel, TRAITS } from './character'
import { find } from './data'
import { FeatureBlocks } from './EntryParts'
import { LevelGains } from './LevelGains'
import { advancementOptions, lockedTraits, picksUsed } from './leveling'
import { type LevelProps, withAdvancement } from './levelUpSteps'
import { MulticlassPick } from './MulticlassPick'
import { Track } from './marks'
import { signed } from './stats'

const LEVELS: Record<number, string> = { 2: '2 to 4', 3: '5 to 7', 4: '8 to 10' }

/** A press adds it, or takes it back; a third takes the place of the first. */
function toggle<T>(list: T[] | undefined, item: T): T[] {
  const held = list ?? []
  return held.includes(item) ? held.filter(x => x !== item) : [...held, item].slice(-2)
}

export function Advancements({ c, draft, now, after, setDraft }: LevelProps) {
  const options = advancementOptions(c, draft)
  const both = picksUsed(draft) >= 2
  const tiers = both ? [] : [...new Set(options.map(o => o.tier))]
  const second = draft.advancements.find(a => a.multiclass)?.multiclass
  return (
    <>
      {draft.advancements.length > 0 && (
        <ul className="lvl-picks" aria-label="Advancements taken">
          {draft.advancements.map((a, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the same advancement can be taken twice
            <li key={i}>
              <b>{ADVANCEMENTS[a.kind].gain}</b>
              <span className="of">Tier {a.tier}</span>
              <button
                type="button"
                className="mini"
                onClick={() =>
                  setDraft(x => ({
                    ...x,
                    advancements: x.advancements.filter((_, j) => j !== i)
                  }))
                }
              >
                Remove<span className="sr-only"> {ADVANCEMENTS[a.kind].label}</span>
              </button>
              <Detail
                {...{ c, draft, now, after }}
                a={a}
                set={patch => setDraft(x => withAdvancement(x, i, patch))}
              />
            </li>
          ))}
        </ul>
      )}
      {both && <p className="says">Both picks are used. To change one, remove it.</p>}
      {second && <Gives {...second} />}
      {tiers.map(t => (
        <section key={t} className="lvl-list">
          <h3>
            Tier {t} <span className="of">Levels {LEVELS[t]}</span>
          </h3>
          <ul className="offers">
            {options
              .filter(o => o.tier === t)
              .map(o => (
                <li key={o.kind} className={o.blocked ? 'off' : undefined}>
                  <span>
                    {ADVANCEMENTS[o.kind].gain}
                    {o.cost === 2 && <small>Uses both advancements</small>}
                  </span>
                  <Track kind="dot" label="Times taken" value={o.used} max={o.slots} />
                  {o.blocked ? (
                    <span className="says">{o.blocked}</span>
                  ) : (
                    <button
                      type="button"
                      className="mini"
                      onClick={() =>
                        setDraft(x => ({
                          ...x,
                          advancements: [...x.advancements, { kind: o.kind, tier: o.tier }]
                        }))
                      }
                    >
                      Take<span className="sr-only"> {ADVANCEMENTS[o.kind].label}</span>
                    </button>
                  )}
                </li>
              ))}
          </ul>
        </section>
      ))}
      <LevelGains {...{ c, draft, after, setDraft }} />
    </>
  )
}

/** What an advancement still asks: which traits or Experiences it raises, or which class it adds. */
function Detail({
  c,
  draft,
  now,
  after,
  a,
  set
}: Omit<LevelProps, 'setDraft'> & {
  a: Advancement
  set: (patch: Partial<Advancement>) => void
}) {
  if (a.kind === 'traits') {
    const locked = lockedTraits(c, draft, a)
    return (
      <div className="pick-detail facets">
        {TRAITS.map(t => (
          <button
            key={t}
            type="button"
            className="facet"
            disabled={locked.includes(t)}
            title={locked.includes(t) ? 'Already raised in this tier' : undefined}
            aria-pressed={!!a.traits?.includes(t)}
            onClick={() => set({ traits: toggle(a.traits, t) })}
          >
            {cap(t)} {signed(now.traits[t]?.value ?? 0)}
          </button>
        ))}
      </div>
    )
  }
  if (a.kind === 'experiences') {
    // The ones on the sheet, and this level's own.
    const fresh = draft.experience?.trim()
    const index = c.experiences.length + c.levels.filter((_, i) => isAchievementLevel(i + 2)).length
    const all = [
      ...now.experiences,
      ...(isAchievementLevel(now.level + 1) && fresh ? [{ index, name: fresh, value: 2 }] : [])
    ]
    return (
      <div className="pick-detail facets">
        {all.map(e => (
          <button
            key={e.index}
            type="button"
            className="facet"
            aria-pressed={!!a.experiences?.includes(e.index)}
            onClick={() => set({ experiences: toggle(a.experiences, e.index) })}
          >
            {e.name} {signed(e.value)}
          </button>
        ))}
      </div>
    )
  }
  if (a.kind === 'multiclass')
    return (
      <MulticlassPick own={c.class} value={a.multiclass} set={multiclass => set({ multiclass })} />
    )
  if (a.kind === 'card') {
    const card = [...after.loadout, ...after.vault].find(k => k.slug === a.card)
    return (
      <p className="pick-detail says">
        {card ? `You chose ${card.name}.` : 'Choose it on the next step, beside this level’s card.'}
      </p>
    )
  }
  return null
}

/** What the second class gives, in full: its feature, and its subclass's foundation card. */
function Gives(second: NonNullable<Advancement['multiclass']>) {
  const cls = find.class(second.class)
  const sub = find.subclass(second.subclass)
  if (!cls) return null
  return (
    <section className="lvl-list">
      <h3>
        {cls.name}
        {sub && `, ${sub.name}`} <span className="of">What it gives you</span>
      </h3>
      <FeatureBlocks
        list={[...cls.classFeatures, ...(sub?.foundation ?? [])]}
        kind={
          sub ? `${cls.name} class feature or ${sub.name} foundation` : `${cls.name} class feature`
        }
      />
    </section>
  )
}
