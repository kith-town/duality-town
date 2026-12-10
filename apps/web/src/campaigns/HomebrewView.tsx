/**
 * Homebrew in a campaign: the list on the dashboard, and the editor for one
 * adversary or environment, with its card drawn live beside the form.
 * Everything here stays inside the campaign (see `homebrew.ts` for why).
 */

import { Button } from '@srdtown/ui/react/button'
import { cloneElement, type ReactElement, useId, useState } from 'react'
import { navigate } from '../lib/router'
import type { Campaign } from './campaign'
import { ADVERSARIES, ENVIRONMENTS, TYPE_COLOR, TYPE_NOTES, TYPES } from './data'
import { type AdversaryType, BP_COST } from './encounter'
import {
  type HomebrewAdversary,
  type HomebrewEnvironment,
  type HomebrewKind,
  usedIn,
} from './homebrew'
import { AdversaryCard, EnvironmentCard, Head } from './parts'
import { addHomebrew, deleteHomebrew, href, updateCampaign } from './store'

type Feature = HomebrewAdversary['features'][number]

const RANGES = ['Melee', 'Very Close', 'Close', 'Far', 'Very Far'] as const
const DAMAGE = ['physical', 'magic', 'physical or magic'] as const
const ENV_TYPES = ['Event', 'Exploration', 'Social', 'Traversal'] as const
const KINDS: { key: NonNullable<Feature['kind']>; label: string }[] = [
  { key: 'passive', label: 'Passive' },
  { key: 'action', label: 'Action' },
  { key: 'reaction', label: 'Reaction' },
  { key: 'fear', label: 'Fear Feature' },
  { key: 'evolution', label: 'Evolution' },
]

/* ---- On the dashboard ---- */

export function HomebrewList({ c, tier }: { c: Campaign; tier: number }) {
  const { adversaries, environments } = c.homebrew
  const go = (kind: HomebrewKind, from?: string) => {
    const src =
      kind === 'adversary'
        ? ADVERSARIES.find((a) => a.slug === from)
        : ENVIRONMENTS.find((e) => e.slug === from)
    navigate(href.homebrew(c.id, addHomebrew(c.id, kind, tier, src)))
  }
  return (
    <div className="hb-list">
      {adversaries.map((a) => (
        <a
          key={a.slug}
          className="hb-row"
          href={href.homebrew(c.id, a.slug)}
          style={{ '--c': TYPE_COLOR[a.type] } as React.CSSProperties}
        >
          <span className="pcard-banner">
            <small>Tier</small>
            {a.tier}
          </span>
          <span className="hb-row-title">
            <b>{a.name || 'Unnamed adversary'}</b>
            <small>
              {a.type} adversary · Diff {a.difficulty} · HP {a.hp ?? '–'}
            </small>
          </span>
        </a>
      ))}
      {environments.map((e) => (
        <a
          key={e.slug}
          className="hb-row"
          href={href.homebrew(c.id, e.slug)}
          style={{ '--c': 'var(--teal)' } as React.CSSProperties}
        >
          <span className="pcard-banner">
            <small>Tier</small>
            {e.tier}
          </span>
          <span className="hb-row-title">
            <b>{e.name || 'Unnamed environment'}</b>
            <small>
              {e.type} environment · Diff {e.difficulty}
            </small>
          </span>
        </a>
      ))}
      <div className="hb-new">
        <Button native>
          <button type="button" className="camp-empty" onClick={() => go('adversary')}>
            New adversary
          </button>
        </Button>
        <Button native>
          <button type="button" className="camp-empty" onClick={() => go('environment')}>
            New environment
          </button>
        </Button>
      </div>
      <div className="hb-adapt">
        <select
          value=""
          aria-label="Adapt an SRD adversary"
          onChange={(ev) => ev.target.value && go('adversary', ev.target.value)}
        >
          <option value="">Adapt an SRD adversary…</option>
          {[1, 2, 3, 4].map((t) => (
            <optgroup key={t} label={`Tier ${t}`}>
              {ADVERSARIES.filter((a) => a.tier === t).map((a) => (
                <option key={a.slug} value={a.slug}>
                  {a.name} ({a.type})
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <select
          value=""
          aria-label="Adapt an SRD environment"
          onChange={(ev) => ev.target.value && go('environment', ev.target.value)}
        >
          <option value="">Adapt an SRD environment…</option>
          {[1, 2, 3, 4].map((t) => (
            <optgroup key={t} label={`Tier ${t}`}>
              {ENVIRONMENTS.filter((e) => e.tier === t).map((e) => (
                <option key={e.slug} value={e.slug}>
                  {e.name} ({e.type})
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      <p className="hb-private">
        Only you see your homebrew. It is kept with this campaign, never published.
      </p>
    </div>
  )
}

/* ---- The editor ---- */

export default function HomebrewView({
  c,
  slug,
  back,
}: {
  c: Campaign
  slug: string
  back: string | null
}) {
  const adv = c.homebrew.adversaries.find((a) => a.slug === slug)
  const env = c.homebrew.environments.find((e) => e.slug === slug)
  const backEncounter = back ? c.encounters.find((e) => e.id === back) : undefined
  const backHref = backEncounter ? href.encounter(c.id, backEncounter.id) : href.campaign(c.id)
  const backLabel = backEncounter
    ? `Back to ${backEncounter.name || 'the encounter'}`
    : 'Back to the campaign'

  if (!adv && !env)
    return (
      <div className="camp-missing">
        <h1>Homebrew not found</h1>
        <p>
          It may have been deleted. <a href={backHref}>{backLabel}</a>
        </p>
      </div>
    )

  const setAdv = (p: Partial<HomebrewAdversary>) =>
    updateCampaign(c.id, (x) => ({
      ...x,
      homebrew: {
        ...x.homebrew,
        adversaries: x.homebrew.adversaries.map((a) => (a.slug === slug ? { ...a, ...p } : a)),
      },
    }))
  const setEnv = (p: Partial<HomebrewEnvironment>) =>
    updateCampaign(c.id, (x) => ({
      ...x,
      homebrew: {
        ...x.homebrew,
        environments: x.homebrew.environments.map((e) => (e.slug === slug ? { ...e, ...p } : e)),
      },
    }))
  const entry = (adv ?? env) as HomebrewAdversary | HomebrewEnvironment
  const used = usedIn(slug, c.encounters)

  return (
    <div className="camp hb">
      <header className="camp-bar">
        <a className="camp-back" href={backHref} aria-label={backLabel}>
          ‹
        </a>
        <div className="camp-bar-name">
          <input
            className="camp-name"
            value={entry.name}
            placeholder={adv ? 'Name the adversary' : 'Name the environment'}
            aria-label={adv ? 'Adversary name' : 'Environment name'}
            onChange={(ev) => (adv ? setAdv : setEnv)({ name: ev.target.value })}
          />
          <span className="camp-pitch-static">
            Homebrew {adv ? 'adversary' : 'environment'} · {c.name || 'Untitled campaign'}
          </span>
        </div>
        <Delete
          used={used}
          onDelete={() => {
            deleteHomebrew(c.id, slug)
            navigate(backHref)
          }}
        />
        <a className="btn gold" href={backHref}>
          Done
        </a>
      </header>

      <div className="hb-cols">
        <section className="hb-form" aria-label="Stat block">
          {adv && <AdversaryForm a={adv} set={setAdv} />}
          {env && <EnvironmentForm e={env} set={setEnv} />}
          <Head aside={entry.features.length || undefined}>Features</Head>
          <Features
            list={entry.features}
            set={(features) => (adv ? setAdv : setEnv)({ features })}
          />
        </section>
        <section className="hb-preview" aria-label="Preview">
          <Head>Card</Head>
          {adv && <AdversaryCard a={adv} partySize={4} />}
          {env && <EnvironmentCard e={env} />}
          {used.length > 0 && (
            <p className="hb-used">In {used.join(', ')}. Changes show there at once.</p>
          )}
        </section>
      </div>
    </div>
  )
}

function Delete({ used, onDelete }: { used: string[]; onDelete: () => void }) {
  const [sure, setSure] = useState(false)
  if (!sure)
    return (
      <Button native>
        <button type="button" className="btn" onClick={() => setSure(true)}>
          Delete
        </button>
      </Button>
    )
  return (
    <span className="hb-delete">
      {used.length > 0 && (
        <small>
          Also leaves {used.length === 1 ? 'one encounter' : `${used.length} encounters`}.
        </small>
      )}
      <Button native size="sm" variant="danger">
        <button type="button" className="mini danger" onClick={onDelete}>
          Delete for good
        </button>
      </Button>
      <Button native size="sm">
        <button type="button" className="mini" onClick={() => setSure(false)}>
          Keep
        </button>
      </Button>
    </span>
  )
}

/** A labelled field in the form grid: its one input or select gets the label's id. */
function F({
  label,
  wide,
  children,
}: {
  label: string
  wide?: boolean
  children: ReactElement<{ id?: string }>
}) {
  const id = useId()
  return (
    <div className={`hb-f${wide ? ' wide' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, { id })}
    </div>
  )
}

/** A whole number, or null when the field is left empty. */
const num = (v: string): number | null => (v.trim() === '' ? null : Math.trunc(Number(v)) || 0)

function TierPick({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="seg">
      {[1, 2, 3, 4].map((t) => (
        <Button native key={t}>
          <button
            type="button"
            aria-pressed={value === t}
            className={value === t ? 'on' : ''}
            onClick={() => onChange(t)}
          >
            T{t}
          </button>
        </Button>
      ))}
    </div>
  )
}

function AdversaryForm({
  a,
  set,
}: {
  a: HomebrewAdversary
  set: (p: Partial<HomebrewAdversary>) => void
}) {
  const atk = (p: Partial<HomebrewAdversary['attack']>) => set({ attack: { ...a.attack, ...p } })
  return (
    <>
      <Head>Adversary</Head>
      <div className="hb-grid">
        <div className="hb-f">
          <span>Tier</span>
          <TierPick value={a.tier} onChange={(tier) => set({ tier })} />
        </div>
        <F label="Type">
          <select
            value={a.type}
            title={TYPE_NOTES[a.type]}
            onChange={(ev) => {
              const type = ev.target.value as AdversaryType
              set({ type, hordeHp: type === 'Horde' ? (a.hordeHp ?? 2) : undefined })
            }}
          >
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t} ({BP_COST[t]} BP{t === 'Minion' ? ' a group' : ''})
              </option>
            ))}
          </select>
        </F>
        {a.type === 'Horde' && (
          <F label="Members per HP">
            <input
              type="number"
              min={1}
              value={a.hordeHp ?? ''}
              onChange={(ev) => set({ hordeHp: num(ev.target.value) ?? undefined })}
            />
          </F>
        )}
        <F label="Description" wide>
          <input
            value={a.description}
            placeholder="One line: what the PCs see"
            onChange={(ev) => set({ description: ev.target.value })}
          />
        </F>
        <F label="Motives & tactics" wide>
          <input
            value={a.motives}
            placeholder="Ambush, hoard, protect the nest"
            onChange={(ev) => set({ motives: ev.target.value })}
          />
        </F>
        <F label="Difficulty">
          <input
            type="number"
            min={1}
            value={a.difficulty}
            onChange={(ev) => set({ difficulty: num(ev.target.value) ?? 0 })}
          />
        </F>
        <F label="Major">
          <input
            type="number"
            min={1}
            value={a.thresholds.major ?? ''}
            placeholder="–"
            onChange={(ev) => set({ thresholds: { ...a.thresholds, major: num(ev.target.value) } })}
          />
        </F>
        <F label="Severe">
          <input
            type="number"
            min={1}
            value={a.thresholds.severe ?? ''}
            placeholder="–"
            onChange={(ev) =>
              set({ thresholds: { ...a.thresholds, severe: num(ev.target.value) } })
            }
          />
        </F>
        <F label="HP">
          <input
            type="number"
            min={0}
            value={a.hp ?? ''}
            placeholder="–"
            onChange={(ev) => set({ hp: num(ev.target.value) })}
          />
        </F>
        <F label="Stress">
          <input
            type="number"
            min={0}
            value={a.stress ?? ''}
            placeholder="–"
            onChange={(ev) => set({ stress: num(ev.target.value) })}
          />
        </F>
      </div>

      <Head>Attack</Head>
      <div className="hb-grid">
        <F label="Modifier">
          <input
            value={a.attack.modifier}
            placeholder="+2"
            onChange={(ev) => atk({ modifier: ev.target.value })}
          />
        </F>
        <F label="Attack name">
          <input
            value={a.attack.name}
            placeholder="Claws"
            onChange={(ev) => atk({ name: ev.target.value })}
          />
        </F>
        <F label="Range">
          <select
            value={a.attack.range}
            onChange={(ev) => atk({ range: ev.target.value as (typeof RANGES)[number] })}
          >
            {RANGES.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </F>
        <F label="Damage">
          <input
            value={a.attack.damage}
            placeholder="1d10+2"
            onChange={(ev) => atk({ damage: ev.target.value })}
          />
        </F>
        <F label="Damage type">
          <select
            value={a.attack.damageType}
            onChange={(ev) => atk({ damageType: ev.target.value as (typeof DAMAGE)[number] })}
          >
            {DAMAGE.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </F>
        <label className="hb-f hb-check">
          <input
            type="checkbox"
            checked={!!a.attack.direct}
            onChange={(ev) => atk({ direct: ev.target.checked || undefined })}
          />
          <span>Direct damage</span>
        </label>
        <F label="Experiences" wide>
          <input
            value={(a.experiences ?? []).join(', ')}
            placeholder="Keen Senses +2, Tracker +3"
            onChange={(ev) =>
              set({
                experiences: ev.target.value
                  .split(',')
                  .map((x) => x.trimStart())
                  .filter((x, i, all) => x || i === all.length - 1),
              })
            }
          />
        </F>
      </div>
    </>
  )
}

function EnvironmentForm({
  e,
  set,
}: {
  e: HomebrewEnvironment
  set: (p: Partial<HomebrewEnvironment>) => void
}) {
  return (
    <>
      <Head>Environment</Head>
      <div className="hb-grid">
        <div className="hb-f">
          <span>Tier</span>
          <TierPick value={e.tier} onChange={(tier) => set({ tier })} />
        </div>
        <F label="Type">
          <select
            value={e.type}
            onChange={(ev) => set({ type: ev.target.value as (typeof ENV_TYPES)[number] })}
          >
            {ENV_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </F>
        <F label="Difficulty">
          <input
            type="number"
            min={1}
            value={e.difficulty}
            onChange={(ev) => set({ difficulty: num(ev.target.value) ?? 0 })}
          />
        </F>
        <F label="Description" wide>
          <input
            value={e.description}
            placeholder="One line: what the place is"
            onChange={(ev) => set({ description: ev.target.value })}
          />
        </F>
        <F label="Impulses" wide>
          <input
            value={e.impulses}
            placeholder="Swallow the unwary, echo old grief"
            onChange={(ev) => set({ impulses: ev.target.value })}
          />
        </F>
        <F label="Potential adversaries" wide>
          <input
            value={e.potentialAdversaries}
            placeholder="Who might show up here"
            onChange={(ev) => set({ potentialAdversaries: ev.target.value })}
          />
        </F>
      </div>
    </>
  )
}

function Features({ list, set }: { list: Feature[]; set: (f: Feature[]) => void }) {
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
    <div className="hb-features">
      {list.map((f, i) => (
        <div key={i} className="npc hb-feature">
          <div className="npc-top">
            <input
              className="npc-name"
              value={f.name}
              placeholder="Feature name"
              aria-label="Feature name"
              onChange={(ev) => edit(i, { name: ev.target.value })}
            />
            <select
              value={f.kind ?? ''}
              aria-label="Kind"
              onChange={(ev) =>
                edit(i, { kind: (ev.target.value || undefined) as Feature['kind'] })
              }
            >
              <option value="">No kind</option>
              {KINDS.map((k) => (
                <option key={k.key} value={k.key}>
                  {k.label}
                </option>
              ))}
            </select>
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
          </div>
          <textarea
            value={f.text}
            placeholder="What it does. **Bold** and *italic* work, as on the SRD's cards."
            aria-label="Feature text"
            onChange={(ev) => edit(i, { text: ev.target.value })}
          />
        </div>
      ))}
      <Button native>
        <button
          type="button"
          className="camp-empty"
          onClick={() => set([...list, { name: '', kind: 'action', text: '' }])}
        >
          Add a feature
        </button>
      </Button>
    </div>
  )
}
