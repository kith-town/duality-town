/**
 * The campaign's rules on the sheet: one card per rule that changes what a
 * character tracks (`campaigns/rulesets.ts`). Scars show for any character
 * that has one, campaign or not, since they are a core rule (SRD p.53).
 *
 * Grimdark: Scars, Shadow-Touched, Sacred Bonfires (p.195). Witherwild: Wither
 * tokens (p.189). Tech-Based: Credits and Scrap, the Tech Link (pp.195-196).
 * Floating Magic School: Flight (p.199). The GM's own rules: their text and
 * trackers. Conditions (Cursed and the GM's) and Less Lethal live on the
 * Conditions card and the death move notice, in `Sheet.tsx`.
 */

import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { adopted, has, MAX_COUNTER, usesScars } from '../campaigns/rulesets'
import type { Character, Derived, Play } from './character'
import { Md, PlayCard } from './marks'

type PlayFn = (patch: Partial<Play>) => void

/** Credits a tech-based PC starts with (SRD p.196). */
export const START_CREDITS = 5
const FEAR_DIE = 12

/** Whether the sheet has anything for the rules panel to show. */
export function hasRulesPanel(c: Character): boolean {
  const r = c.campaign?.rules
  return (
    c.play.scars.length > 0 ||
    usesScars(r) ||
    has(r, 'grimdark.shadow-pcs') ||
    has(r, 'grimdark.bonfires') ||
    has(r, 'witherwild.tokens') ||
    has(r, 'tech.credits') ||
    has(r, 'tech.link') ||
    has(r, 'school.flight') ||
    !!r?.homebrew.length
  )
}

export function RulesPanel({
  c,
  d,
  play,
  quiet,
}: {
  c: Character
  d: Derived
  /** A mark, with an undo step. */
  play: PlayFn
  /** Typing: no undo step. */
  quiet: PlayFn
}) {
  const r = c.campaign?.rules
  const marks = c.play.rules ?? {}
  const text = c.play.ruleText ?? {}
  const mark = (key: string, n: number) => play({ rules: { ...marks, [key]: n } })
  const scars = c.play.scars
  const sets = adopted(r)
  const shadow = has(r, 'grimdark.shadow-pcs') && !!marks.shadow
  const [witherRoll, setWitherRoll] = useState<string | null>(null)

  const gainScar = (extra: Partial<Play> = {}) => play({ scars: [...scars, ''], ...extra })
  const tokens = marks.wither ?? 0
  /** Severe damage from something Withered: a token, then the Fear Die against the tokens. */
  const withered = () => {
    const now = tokens + 1
    const roll = 1 + Math.floor(Math.random() * FEAR_DIE)
    if (roll <= now) {
      setWitherRoll(`Fear Die ${roll}, at or under ${now} tokens: a scar, and the tokens clear.`)
      gainScar({ rules: { ...marks, wither: 0 } })
    } else {
      setWitherRoll(`Fear Die ${roll}, over ${now} ${now === 1 ? 'token' : 'tokens'}: no scar.`)
      mark('wither', now)
    }
  }

  return (
    <section
      className="scol pane rules-pane"
      id="pane-rules"
      data-pane="rules"
      aria-label="Campaign rules"
    >
      <h2 className="pane-head">
        {c.campaign ? 'Campaign rules' : 'Scars'}
        {c.campaign && (
          <span className="stat-label">
            {c.campaign.name || 'Untitled campaign'}
            {sets.length > 0 && ' · '}
            {sets.map((s, i) => (
              <span key={s.id}>
                {i > 0 && ', '}
                {s.rule ? <a href={`/rules/${s.rule}/`}>{s.name}</a> : s.name}
              </span>
            ))}
          </span>
        )}
      </h2>
      <div className="hand">
        {(scars.length > 0 || usesScars(r)) && (
          <PlayCard
            className="rule-card"
            color="var(--kind-hope)"
            glyph="hope"
            name="Scars"
            type="Each crosses out a Hope slot"
            href="/rules/death/"
            page={53}
            badge={`${scars.length}`}
            badgeTitle="Scars"
            action={
              <Button native size="sm">
                <button
                  type="button"
                  className="mini pcard-use"
                  disabled={d.hopeMax <= 0}
                  onClick={() => gainScar()}
                >
                  Gain a scar
                </button>
              </Button>
            }
          >
            {scars.length === 0 ? (
              <p className="muted">
                None. Avoid Death can leave one: roll your Hope Die, and at or under your level you
                gain a scar.
              </p>
            ) : (
              <ol className="scar-list">
                {scars.map((note, i) => (
                  <li key={i}>
                    <textarea
                      rows={2}
                      value={note}
                      maxLength={200}
                      placeholder="Its lasting mark, and how it might heal"
                      aria-label={`Scar ${i + 1}`}
                      onChange={(e) =>
                        quiet({ scars: scars.map((s, j) => (j === i ? e.target.value : s)) })
                      }
                    />
                    <Button native size="sm">
                      <button
                        type="button"
                        className="mini"
                        aria-label={`Heal scar ${i + 1}`}
                        onClick={() => play({ scars: scars.filter((_, j) => j !== i) })}
                      >
                        Heal
                      </button>
                    </Button>
                  </li>
                ))}
              </ol>
            )}
            {d.hopeMax <= 0 && (
              <p className="notice">
                {shadow
                  ? 'Every Hope slot is scarred: the corruption takes them, and they charge into the darkness.'
                  : 'Every Hope slot is scarred: this character’s journey ends.'}
              </p>
            )}
          </PlayCard>
        )}

        {has(r, 'grimdark.shadow-pcs') && (
          <PlayCard
            className="rule-card"
            color="var(--plum)"
            name="Shadow-Touched"
            type="Grimdark"
            href="/rules/grimdark-campaigns/"
            page={195}
            badge={shadow ? `+${scars.length}` : undefined}
            badgeTitle="Damage bonus, one per scar"
            action={
              <Button native size="sm">
                <button
                  type="button"
                  className="mini pcard-use"
                  aria-pressed={shadow}
                  onClick={() => mark('shadow', shadow ? 0 : 1)}
                >
                  {shadow ? 'Touched' : 'Not touched'}
                </button>
              </Button>
            }
          >
            <p>
              Corrupted by dark magic: add your scars to damage
              {shadow ? ` (+${scars.length} on your weapons now)` : ''}. When your last Hope slot is
              scarred, you give in to the dark instead of making a death move.
            </p>
          </PlayCard>
        )}

        {has(r, 'grimdark.bonfires') && (
          <PlayCard
            className="rule-card"
            color="var(--gold)"
            name="Sacred Bonfire"
            type="Grimdark"
            href="/rules/grimdark-campaigns/"
            page={195}
            action={
              <Button native size="sm">
                <button
                  type="button"
                  className="mini pcard-use"
                  disabled={c.play.hope >= d.hopeMax}
                  onClick={() => play({ hope: Math.min(d.hopeMax, c.play.hope + 3) })}
                >
                  Relit: +3 Hope
                </button>
              </Button>
            }
            shut
          />
        )}

        {has(r, 'witherwild.tokens') && (
          <PlayCard
            className="rule-card"
            color="var(--domain-sage)"
            name="Wither tokens"
            type="Witherwild"
            page={189}
            badge={`${tokens}`}
            badgeTitle="Wither tokens"
          >
            <p>
              Severe damage from something Withered: take a token and roll your Fear Die. At or
              under your tokens, gain a scar and clear them. If you die with tokens, the Witherwild
              takes your body.
            </p>
            <div className="rule-row">
              <Button native size="sm">
                <button type="button" className="mini" onClick={withered}>
                  Severe damage from the Withered
                </button>
              </Button>
              <Count
                label="Wither tokens"
                value={tokens}
                max={MAX_COUNTER}
                onChange={(n) => mark('wither', n)}
              />
              <Button native size="sm">
                <button
                  type="button"
                  className="mini"
                  disabled={tokens === 0}
                  title="At the end of a session: the GM gains as much Fear"
                  onClick={() => mark('wither', 0)}
                >
                  Session ends: clear
                </button>
              </Button>
            </div>
            {witherRoll && (
              <p className="rule-roll" role="status">
                {witherRoll}
              </p>
            )}
          </PlayCard>
        )}

        {(has(r, 'tech.credits') || has(r, 'tech.link')) && (
          <PlayCard
            className="rule-card"
            color="var(--kind-armor)"
            name={has(r, 'tech.credits') ? 'Credits and Scrap' : 'Tech Link'}
            type="Tech-Based"
            href="/rules/tech-based-campaigns/"
            page={196}
          >
            {has(r, 'tech.credits') && (
              <>
                <div className="rule-row">
                  <Count
                    label="Credits"
                    value={marks.credits ?? START_CREDITS}
                    max={9999}
                    onChange={(n) => mark('credits', n)}
                  />
                  <Count
                    label="Scrap"
                    value={marks.scrap ?? 0}
                    max={999}
                    onChange={(n) => mark('scrap', n)}
                  />
                </div>
                <p className="muted">10 Credits are a handful of gold, 100 a bag, 1000 a chest.</p>
              </>
            )}
            {has(r, 'tech.link') && (
              <p>Tech Link: you need it on the network to make downtime moves.</p>
            )}
          </PlayCard>
        )}

        {has(r, 'school.flight') && (
          <PlayCard
            className="rule-card"
            color="var(--domain-arcana)"
            name="Flight"
            type="Floating Magic School"
            href="/rules/floating-magic-school-campaigns/"
            page={199}
            action={
              <Button native size="sm">
                <button
                  type="button"
                  className="mini pcard-use"
                  aria-pressed={!!marks.flying}
                  onClick={() => mark('flying', marks.flying ? 0 : 1)}
                >
                  {marks.flying ? 'Flying' : 'Grounded'}
                </button>
              </Button>
            }
          >
            <input
              className="rule-in"
              value={text.flight ?? ''}
              maxLength={120}
              placeholder="The magic artifact you fly with"
              aria-label="Flight artifact"
              onChange={(e) => quiet({ ruleText: { ...text, flight: e.target.value } })}
            />
            <p>
              Move as usual within Close range; roll a fitting trait to fly farther, or when flying
              is the action.
            </p>
          </PlayCard>
        )}

        {r?.homebrew.map((h) => {
          const key = (t: string) => `hb:${h.id}:${t}`
          const counters = h.trackers.filter((t) => t.kind !== 'condition' && t.name.trim())
          return (
            <PlayCard
              key={h.id}
              className="rule-card"
              color="var(--ink-soft)"
              name={h.name || 'Untitled rule'}
              type="Your GM’s rule"
            >
              {h.text.trim() && <Md text={h.text} />}
              {counters.length > 0 && (
                <div className="rule-row">
                  {counters.map((t) =>
                    t.kind === 'toggle' ? (
                      <Button native key={t.id}>
                        <button
                          type="button"
                          className="facet"
                          aria-pressed={!!marks[key(t.id)]}
                          onClick={() => mark(key(t.id), marks[key(t.id)] ? 0 : 1)}
                        >
                          {t.name}
                        </button>
                      </Button>
                    ) : (
                      <Count
                        key={t.id}
                        label={t.name}
                        value={marks[key(t.id)] ?? 0}
                        max={t.max || MAX_COUNTER}
                        onChange={(n) => mark(key(t.id), n)}
                      />
                    ),
                  )}
                </div>
              )}
            </PlayCard>
          )
        })}
      </div>
    </section>
  )
}

/** A number with − and +, and its name. */
function Count({
  label,
  value,
  max,
  onChange,
}: {
  label: string
  value: number
  max: number
  onChange: (n: number) => void
}) {
  return (
    <span className="rule-count">
      <span className="stat-label">{label}</span>
      <span className="inv-count">
        <Button native>
          <button
            type="button"
            aria-label={`${label}: one fewer`}
            disabled={value <= 0}
            onClick={() => onChange(value - 1)}
          >
            −
          </button>
        </Button>
        <b>{value}</b>
        <Button native>
          <button
            type="button"
            aria-label={`${label}: one more`}
            disabled={value >= max}
            onClick={() => onChange(value + 1)}
          >
            +
          </button>
        </Button>
      </span>
    </span>
  )
}
