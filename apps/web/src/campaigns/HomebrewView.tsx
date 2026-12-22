/**
 * Homebrew in a campaign: the list on the dashboard, and the editor for one
 * adversary or environment, with its card drawn live beside the form.
 * Everything here stays inside the campaign (see `homebrew.ts` for why).
 */

import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { navigate } from '../lib/router'
import type { Campaign } from './campaign'
import { ADVERSARIES, ENVIRONMENTS, TYPE_COLOR } from './data'
import { AdversaryForm, EnvironmentForm } from './HomebrewForms'
import {
  type HomebrewAdversary,
  type HomebrewEnvironment,
  type HomebrewKind,
  usedIn
} from './homebrew'
import { AdversaryCard, EnvironmentCard, Head } from './parts'
import { addHomebrew, deleteHomebrew, href, updateCampaign } from './store'

type Feature = HomebrewAdversary['features'][number]

const KINDS: { key: NonNullable<Feature['kind']>; label: string }[] = [
  { key: 'passive', label: 'Passive' },
  { key: 'action', label: 'Action' },
  { key: 'reaction', label: 'Reaction' },
  { key: 'fear', label: 'Fear Feature' },
  { key: 'evolution', label: 'Evolution' }
]

/* ---- On the dashboard ---- */

export function HomebrewList({ c, tier }: { c: Campaign; tier: number }) {
  const { adversaries, environments } = c.homebrew
  const go = (kind: HomebrewKind, from?: string) => {
    const src =
      kind === 'adversary'
        ? ADVERSARIES.find(a => a.slug === from)
        : ENVIRONMENTS.find(e => e.slug === from)
    navigate(href.homebrew(c.id, addHomebrew(c.id, kind, tier, src)))
  }
  return (
    <div className="hb-list">
      {adversaries.map(a => (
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
      {environments.map(e => (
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
          onChange={ev => ev.target.value && go('adversary', ev.target.value)}
        >
          <option value="">Adapt an SRD adversary…</option>
          {[1, 2, 3, 4].map(t => (
            <optgroup key={t} label={`Tier ${t}`}>
              {ADVERSARIES.filter(a => a.tier === t).map(a => (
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
          onChange={ev => ev.target.value && go('environment', ev.target.value)}
        >
          <option value="">Adapt an SRD environment…</option>
          {[1, 2, 3, 4].map(t => (
            <optgroup key={t} label={`Tier ${t}`}>
              {ENVIRONMENTS.filter(e => e.tier === t).map(e => (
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
  back
}: {
  c: Campaign
  slug: string
  back: string | null
}) {
  const adv = c.homebrew.adversaries.find(a => a.slug === slug)
  const env = c.homebrew.environments.find(e => e.slug === slug)
  const backEncounter = back ? c.encounters.find(e => e.id === back) : undefined
  const [backHref, backLabel] = backEncounter
    ? [href.encounter(c.id, backEncounter.id), `Back to ${backEncounter.name || 'the encounter'}`]
    : [href.campaignTab(c.id, 'table'), 'Back to the campaign']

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
    updateCampaign(c.id, x => ({
      ...x,
      homebrew: {
        ...x.homebrew,
        adversaries: x.homebrew.adversaries.map(a => (a.slug === slug ? { ...a, ...p } : a))
      }
    }))
  const setEnv = (p: Partial<HomebrewEnvironment>) =>
    updateCampaign(c.id, x => ({
      ...x,
      homebrew: {
        ...x.homebrew,
        environments: x.homebrew.environments.map(e => (e.slug === slug ? { ...e, ...p } : e))
      }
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
            onChange={ev => (adv ? setAdv : setEnv)({ name: ev.target.value })}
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
          <Features list={entry.features} set={features => (adv ? setAdv : setEnv)({ features })} />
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
            placeholder="What it does. **Bold** and *italic* work, as on the SRD’s cards."
            aria-label="Feature text"
            onChange={ev => edit(i, { text: ev.target.value })}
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
