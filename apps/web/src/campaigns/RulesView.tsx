/**
 * A campaign's rules: the SRD's optional rulesets, adopted whole or rule by rule, and rules the GM
 * writes. The GM's Prep tab and the players' Rules tab list what is on; `/campaigns/g/<id>/rules/`
 * is where the GM turns them on and writes their own: on its dark half what the campaign plays by
 * now, on the light one every ruleset. Rules reach the sheets of the campaign's characters through
 * its table (`LiveTable.tsx`, `table/seat.ts`).
 */

import { Button } from 'kithtown/ui/react/button'
import { Block } from '../builder/Block'
import { Halves, PageName } from '../builder/Halves'
import { Md } from '../builder/marks'
import { Note } from '../builder/Note'
import { Part } from '../builder/Part'
import { offerUndo, putBack } from '../lib/undo'
import type { Campaign } from './campaign'
import { uid } from './campaign'
import { Check, counted } from './parts'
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
  type Rule,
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

/** Where a ruleset is read in full: its page here, if it has one. */
const source = (s: Ruleset) => ({ page: s.page, href: s.rule ? `/rules/${s.rule}/` : undefined })
const named = (h: HomebrewRule) => h.name || 'Untitled rule'
/** The rules of a set that are on. */
const on = (rules: Rules, s: Ruleset) => s.rules.filter(r => has(rules, r.id))

const Said = ({ rules }: { rules: Rule[] }) =>
  rules.map(r => (
    <p key={r.id}>
      <b>{r.name}:</b> {r.summary}
    </p>
  ))

/* ---- On the Prep tab, and the players' Rules tab ---- */

export function RulesList({ c }: { c: Campaign }) {
  const sets = adopted(c.rules)
  const own = c.rules.homebrew
  const page = href.rules(c.id)
  return (
    <Part
      name="Rules"
      act={
        sets.length + own.length > 0 && (
          <a className="lnk" href={page}>
            Change the rules
          </a>
        )
      }
    >
      {sets.length + own.length === 0 ? (
        <>
          <p className="says">
            The SRD’s optional rules, or some of your own. Rules for characters show on your
            players’ sheets.
          </p>
          <a className="mini" href={page}>
            Choose optional rules
          </a>
        </>
      ) : (
        <ul className="offers">
          {sets.map(s => (
            <li key={s.id}>
              <span>
                <Note
                  className="name"
                  title={s.name}
                  text={<Said rules={on(c.rules, s)} />}
                  {...source(s)}
                >
                  {s.name}
                </Note>
                <small>{share(c.rules, s)}</small>
              </span>
            </li>
          ))}
          {own.map(h => (
            <li key={h.id}>
              <span>
                <Note className="name" title={named(h)} text={h.text && <Md text={h.text} />}>
                  {named(h)}
                </Note>
                <small>
                  Yours
                  {h.trackers.length > 0 &&
                    `, ${counted(h.trackers.length, 'thing')} to track on sheets`}
                </small>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Part>
  )
}

/** The rules a player's campaign plays by, to read: only the GM changes them. */
export function PlayerRules({ rules }: { rules: Rules }) {
  const sets = adopted(rules)
  return (
    <Part name="Rules">
      {sets.length + rules.homebrew.length === 0 ? (
        <p className="says">Your GM hasn’t added any optional rules.</p>
      ) : (
        <div className="blocks">
          {sets.map(s => (
            <Block key={s.id} name={s.name} note={s.pitch} {...source(s)}>
              <Said rules={on(rules, s)} />
            </Block>
          ))}
          {rules.homebrew.map(h => (
            <Block key={h.id} name={named(h)} from="your GM’s own">
              <Md text={h.text} />
            </Block>
          ))}
        </div>
      )}
    </Part>
  )
}

/* ---- The page ---- */

export default function RulesView({ c }: { c: Campaign }) {
  const sets = adopted(c.rules)
  const own = c.rules.homebrew
  return (
    <Halves
      className="camp rules-view"
      side={
        <>
          <PageName
            back={{ href: href.campaignTab(c.id, 'prep'), label: c.name || 'The campaign' }}
            title="Rules"
          >
            <p>
              What the campaign plays by, over the core rules. A rule that says “On sheets” adds to
              the sheet of every character in the campaign.
            </p>
          </PageName>
          <section className="side-part" aria-label="On now">
            <h2>On now</h2>
            {sets.length + own.length === 0 ? (
              <p className="says">None yet.</p>
            ) : (
              <ul className="places">
                {sets.map(s => (
                  <li key={s.id}>
                    <a href={`#${s.id}`}>{s.name}</a>
                    <small>{share(c.rules, s)}</small>
                  </li>
                ))}
                {own.map(h => (
                  <li key={h.id}>
                    <a href={`#${h.id}`}>{named(h)}</a>
                    <small>Yours</small>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      }
    >
      <div className="pane-body">
        <Part name="From the SRD">
          <div className="blocks">
            {RULESETS.map(s => (
              <RulesetBlock key={s.id} c={c} s={s} />
            ))}
          </div>
        </Part>
        <Part name="Your rules" of="only you and your players see them">
          <OwnRules c={c} />
        </Part>
      </div>
    </Halves>
  )
}

function RulesetBlock({ c, s }: { c: Campaign; s: Ruleset }) {
  const ids = s.rules.map(r => r.id)
  const all = on(c.rules, s).length === ids.length
  return (
    <article className="blk" id={s.id}>
      <header className="blk-head">
        <Note as="h3" title={s.name} text={s.pitch} {...source(s)}>
          {s.name}
        </Note>
        {ids.length > 1 && (
          <button
            type="button"
            className="lnk"
            aria-label={`${all ? 'None' : 'All'} of the ${s.name} rules`}
            onClick={() => setRules(c, r => toggle(r, ids, !all))}
          >
            {all ? 'None' : 'All'}
          </button>
        )}
      </header>
      {ids.length > 1 && <p className="says">{s.pitch}</p>}
      {s.rules.map(r => (
        <Check
          key={r.id}
          checked={has(c.rules, r.id)}
          onChange={yes => setRules(c, x => toggle(x, [r.id], yes))}
        >
          <b>{r.name}</b>
          <small>{r.summary}</small>
          {r.sheet && <small>On sheets: {r.sheet}</small>}
        </Check>
      ))}
    </article>
  )
}

const KINDS: { key: TrackerKind; label: string }[] = [
  { key: 'counter', label: 'Counter' },
  { key: 'toggle', label: 'Switch' },
  { key: 'condition', label: 'Condition' }
]

function OwnRules({ c }: { c: Campaign }) {
  const list = c.rules.homebrew
  const add = () =>
    setRules(c, r => ({
      ...r,
      homebrew: [...r.homebrew, { id: uid(), name: '', text: '', scars: false, trackers: [] }]
    }))
  return (
    <>
      {list.map((h, at) => (
        <OwnRule key={h.id} c={c} h={h} at={at} />
      ))}
      {list.length < MAX_HOMEBREW_RULES && (
        <Button native>
          <button type="button" className="mini" onClick={add}>
            Write a rule
          </button>
        </Button>
      )}
    </>
  )
}

function OwnRule({ c, h, at }: { c: Campaign; h: HomebrewRule; at: number }) {
  const put = (change: (h: HomebrewRule) => HomebrewRule) =>
    setRules(c, r => ({ ...r, homebrew: r.homebrew.map(x => (x.id === h.id ? change(x) : x)) }))
  const drop = () => {
    setRules(c, r => ({ ...r, homebrew: r.homebrew.filter(x => x.id !== h.id) }))
    offerUndo(`Deleted ${h.name || 'the rule'}`, () =>
      setRules(c, r => ({ ...r, homebrew: putBack(r.homebrew, h, at) }))
    )
  }
  const tracker = (id: string, patch: Partial<RuleTracker>) =>
    put(x => ({ ...x, trackers: x.trackers.map(t => (t.id === id ? { ...t, ...patch } : t)) }))
  const dropTracker = (t: RuleTracker, n: number) => {
    put(x => ({ ...x, trackers: x.trackers.filter(y => y.id !== t.id) }))
    offerUndo(`Removed ${t.name || 'the tracker'}`, () =>
      put(x => ({ ...x, trackers: putBack(x.trackers, t, n) }))
    )
  }
  return (
    <article className="blk" id={h.id} aria-label={named(h)}>
      <div className="fields">
        <label className="wide">
          Rule name
          <input
            value={h.name}
            maxLength={MAX_RULE_NAME}
            placeholder="Name the rule"
            onChange={e => put(x => ({ ...x, name: e.target.value }))}
          />
        </label>
        <label className="wide">
          Rule text
          <textarea
            value={h.text}
            maxLength={MAX_RULE_TEXT}
            rows={3}
            placeholder="The rule, in your own words. Players see it on their sheets."
            onChange={e => put(x => ({ ...x, text: e.target.value }))}
          />
        </label>
      </div>
      <Check checked={h.scars} onChange={scars => put(x => ({ ...x, scars }))}>
        Put the Scars card on sheets
      </Check>
      {h.trackers.map((t, n) => (
        <div key={t.id} className="own-track">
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
              onClick={() => dropTracker(t, n)}
            >
              ×
            </button>
          </Button>
        </div>
      ))}
      <footer className="blk-foot">
        {h.trackers.length < MAX_TRACKERS && (
          <Button native size="sm">
            <button
              type="button"
              className="mini"
              onClick={() =>
                put(x => ({
                  ...x,
                  trackers: [...x.trackers, { id: uid(), name: '', kind: 'counter', max: 0 }]
                }))
              }
            >
              Add something sheets track
            </button>
          </Button>
        )}
        <button type="button" className="lnk at-end" onClick={drop}>
          Delete<span className="sr-only"> {named(h)}</span>
        </button>
      </footer>
    </article>
  )
}
