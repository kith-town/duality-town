/**
 * A campaign's rules: the SRD's optional rulesets, adopted whole or rule by
 * rule, and rules the GM writes. The summary sits on the dashboard; the
 * picker and the editor are at `/campaigns/g/<id>/rules/`. Rules reach the sheets of
 * the campaign's characters through its table (`LiveTable.tsx`, `table/seat.ts`).
 */

import { Button } from 'kithtown/ui/react/button'
import { useEffect, useRef } from 'react'
import { Md } from '../builder/marks'
import { offerUndo, putBack } from '../lib/undo'
import type { Campaign } from './campaign'
import { uid } from './campaign'
import { CampaignStopSign } from './LiveTable'
import { Head } from './parts'
import {
  adopted,
  type HomebrewRule,
  has,
  MAX_COUNTER,
  MAX_HOMEBREW_RULES,
  MAX_RULE_NAME,
  MAX_RULE_TEXT,
  MAX_TRACKERS,
  RULESETS,
  type Rules,
  type Ruleset,
  type RuleTracker,
  share,
  type TrackerKind,
  toggle
} from './rulesets'
import { href, updateCampaign } from './store'

const setRules = (c: Campaign, change: (r: Rules) => Rules) =>
  updateCampaign(c.id, x => ({ ...x, rules: change(x.rules) }))

/* ---- On the dashboard ---- */

export function RulesList({ c }: { c: Campaign }) {
  const sets = adopted(c.rules)
  return (
    <div className="hb-list">
      {sets.map(s => (
        <a
          key={s.id}
          className="hb-row"
          href={href.rules(c.id)}
          style={{ '--c': 'var(--plum)' } as React.CSSProperties}
        >
          <span className="hb-row-title">
            <b>{s.name}</b>
            <small>
              {share(c.rules, s)} · SRD p.{s.page}
            </small>
          </span>
        </a>
      ))}
      {c.rules.homebrew.map(h => (
        <a
          key={h.id}
          className="hb-row"
          href={href.rules(c.id)}
          style={{ '--c': 'var(--ink-soft)' } as React.CSSProperties}
        >
          <span className="hb-row-title">
            <b>{h.name || 'Untitled rule'}</b>
            <small>Your rule{h.trackers.length ? ` · ${h.trackers.length} on sheets` : ''}</small>
          </span>
        </a>
      ))}
      <a className="camp-empty" href={href.rules(c.id)}>
        {sets.length || c.rules.homebrew.length ? 'Change the rules' : 'Choose optional rules'}
      </a>
    </div>
  )
}

/** The rules a player's table plays by, to read: only the GM changes them. */
export function PlayerRules({ rules }: { rules: Rules }) {
  const sets = adopted(rules)
  if (!sets.length && !rules.homebrew.length)
    return <p className="camp-empty static">Your GM hasn’t added any optional rules.</p>
  return (
    <div className="rset-list masonry">
      {sets.map(s => (
        <article key={s.id} className="rset on">
          <header className="rset-head">
            <b>{s.name}</b>
            <span className="rset-src">
              {s.rule ? <a href={`/rules/${s.rule}/`}>SRD p.{s.page}</a> : `SRD p.${s.page}`}
            </span>
          </header>
          <ul className="rset-rules">
            {s.rules
              .filter(r => has(rules, r.id))
              .map(r => (
                <li key={r.id}>
                  <span>
                    <b>{r.name}</b>
                    <small>{r.summary}</small>
                  </span>
                </li>
              ))}
          </ul>
        </article>
      ))}
      {rules.homebrew.map(h => (
        <article key={h.id} className="rset on">
          <header className="rset-head">
            <b>{h.name || 'Untitled rule'}</b>
            <span className="rset-src">Your GM’s rule</span>
          </header>
          <Md text={h.text} />
        </article>
      ))}
    </div>
  )
}

/* ---- The page ---- */

export default function RulesView({ c }: { c: Campaign }) {
  return (
    <div className="camp rules-view">
      <header className="camp-bar">
        <a
          className="camp-back"
          href={href.campaignTab(c.id, 'table')}
          aria-label={`Back to ${c.name || 'the campaign'}`}
        >
          ‹
        </a>
        <div className="camp-bar-name">
          <h1 className="camp-name">Rules</h1>
          <p className="camp-pitch">
            {c.name || 'Untitled campaign'}: the optional rules it plays by. Rules marked for sheets
            show on the sheet of every character in the campaign.
          </p>
        </div>
        <CampaignStopSign c={c} />
      </header>
      <div className="rules-cols">
        <section className="camp-col" aria-label="SRD rulesets">
          <Head aside="SRD 2.0">Rulesets</Head>
          <div className="rset-list masonry">
            {RULESETS.map(s => (
              <RulesetCard key={s.id} c={c} s={s} />
            ))}
          </div>
        </section>
        <section className="camp-col" aria-label="Your rules">
          <Head aside={c.rules.homebrew.length || undefined}>Your rules</Head>
          <HomebrewRules c={c} />
        </section>
      </div>
    </div>
  )
}

function RulesetCard({ c, s }: { c: Campaign; s: Ruleset }) {
  const ids = s.rules.map(r => r.id)
  const on = ids.filter(k => has(c.rules, k)).length
  const all = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (all.current) all.current.indeterminate = on > 0 && on < ids.length
  }, [on, ids.length])
  return (
    <article className={`rset${on ? ' on' : ''}`}>
      <header className="rset-head">
        <label className="rset-all">
          <input
            ref={all}
            type="checkbox"
            checked={on === ids.length}
            onChange={e => setRules(c, r => toggle(r, ids, e.target.checked))}
          />
          <b>{s.name}</b>
        </label>
        <span className="rset-src">
          {s.rule ? <a href={`/rules/${s.rule}/`}>SRD p.{s.page}</a> : `SRD p.${s.page}`}
        </span>
      </header>
      <p className="rset-pitch">{s.pitch}</p>
      <ul className="rset-rules">
        {s.rules.map(r => (
          <li key={r.id}>
            <label>
              <input
                type="checkbox"
                checked={has(c.rules, r.id)}
                onChange={e => setRules(c, x => toggle(x, [r.id], e.target.checked))}
              />
              <span>
                <b>{r.name}</b>
                <small>{r.summary}</small>
                {r.sheet && <small className="rset-sheet">On sheets: {r.sheet}</small>}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </article>
  )
}

const KINDS: { key: TrackerKind; label: string }[] = [
  { key: 'counter', label: 'Counter' },
  { key: 'toggle', label: 'Switch' },
  { key: 'condition', label: 'Condition' }
]

function HomebrewRules({ c }: { c: Campaign }) {
  const list = c.rules.homebrew
  const put = (id: string, change: (h: HomebrewRule) => HomebrewRule) =>
    setRules(c, r => ({ ...r, homebrew: r.homebrew.map(h => (h.id === id ? change(h) : h)) }))
  const add = () =>
    setRules(c, r => ({
      ...r,
      homebrew: [...r.homebrew, { id: uid(), name: '', text: '', scars: false, trackers: [] }]
    }))
  const drop = (h: HomebrewRule, at: number) => {
    setRules(c, r => ({ ...r, homebrew: r.homebrew.filter(x => x.id !== h.id) }))
    offerUndo(`Deleted ${h.name || 'the rule'}`, () =>
      setRules(c, r => ({ ...r, homebrew: putBack(r.homebrew, h, at) }))
    )
  }
  const dropTracker = (h: HomebrewRule, t: RuleTracker, at: number) => {
    put(h.id, x => ({ ...x, trackers: x.trackers.filter(y => y.id !== t.id) }))
    offerUndo(`Removed ${t.name || 'the tracker'}`, () =>
      put(h.id, x => ({ ...x, trackers: putBack(x.trackers, t, at) }))
    )
  }
  return (
    <div className="hbr-list">
      {list.map((h, at) => {
        const tracker = (tid: string, patch: Partial<RuleTracker>) =>
          put(h.id, x => ({
            ...x,
            trackers: x.trackers.map(t => (t.id === tid ? { ...t, ...patch } : t))
          }))
        return (
          <article key={h.id} className="hbr">
            <div className="hbr-row">
              <input
                className="hbr-name"
                value={h.name}
                maxLength={MAX_RULE_NAME}
                placeholder="Name the rule"
                aria-label="Rule name"
                onChange={e => put(h.id, x => ({ ...x, name: e.target.value }))}
              />
              <Button native size="sm">
                <button
                  type="button"
                  className="x"
                  aria-label={`Delete ${h.name || 'this rule'}`}
                  onClick={() => drop(h, at)}
                >
                  ×
                </button>
              </Button>
            </div>
            <textarea
              value={h.text}
              maxLength={MAX_RULE_TEXT}
              rows={3}
              placeholder="The rule, in your own words. Players see it on their sheets."
              aria-label="Rule text"
              onChange={e => put(h.id, x => ({ ...x, text: e.target.value }))}
            />
            <label className="hbr-check">
              <input
                type="checkbox"
                checked={h.scars}
                onChange={e => put(h.id, x => ({ ...x, scars: e.target.checked }))}
              />
              Put the Scars card on sheets
            </label>
            {h.trackers.map((t, n) => (
              <div key={t.id} className="hbr-row hbr-tracker">
                <input
                  value={t.name}
                  maxLength={MAX_RULE_NAME}
                  placeholder="What a sheet tracks"
                  aria-label="Tracker name"
                  onChange={e => tracker(t.id, { name: e.target.value })}
                />
                <select
                  value={t.kind}
                  aria-label="Tracker kind"
                  onChange={e => tracker(t.id, { kind: e.target.value as TrackerKind })}
                >
                  {KINDS.map(k => (
                    <option key={k.key} value={k.key}>
                      {k.label}
                    </option>
                  ))}
                </select>
                {t.kind === 'counter' && (
                  <input
                    type="number"
                    min={0}
                    max={MAX_COUNTER}
                    value={t.max || ''}
                    placeholder="No max"
                    aria-label="Most it can reach"
                    onChange={e =>
                      tracker(t.id, {
                        max: Math.max(0, Math.min(MAX_COUNTER, Number(e.target.value) || 0))
                      })
                    }
                  />
                )}
                <Button native size="sm">
                  <button
                    type="button"
                    className="x"
                    aria-label={`Remove ${t.name || 'this tracker'}`}
                    onClick={() => dropTracker(h, t, n)}
                  >
                    ×
                  </button>
                </Button>
              </div>
            ))}
            {h.trackers.length < MAX_TRACKERS && (
              <Button native size="sm">
                <button
                  type="button"
                  className="mini"
                  onClick={() =>
                    put(h.id, x => ({
                      ...x,
                      trackers: [...x.trackers, { id: uid(), name: '', kind: 'counter', max: 0 }]
                    }))
                  }
                >
                  Add something sheets track
                </button>
              </Button>
            )}
          </article>
        )
      })}
      {list.length < MAX_HOMEBREW_RULES && (
        <Button native>
          <button type="button" className="camp-empty" onClick={add}>
            Write a rule
          </button>
        </Button>
      )}
      <p className="hb-private">
        Your rules stay private: only you and your players see them, on the campaign and on its
        characters’ sheets. They are never published.
      </p>
    </div>
  )
}
