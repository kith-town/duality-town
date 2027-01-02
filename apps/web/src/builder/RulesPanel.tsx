/**
 * The campaign's rules on the sheet: one block per rule that changes what a
 * character tracks (`campaigns/rulesets.ts`). Scars show for any character
 * that has one, campaign or not, since they are a core rule (SRD p.53).
 *
 * Grimdark: Scars, Shadow-Touched, Sacred Bonfires (p.195). Witherwild: Wither
 * tokens (p.189). Tech-Based: Credits and Scrap, the Tech Link (pp.195-196).
 * Floating Magic School: Flight (p.199). The GM's own rules: their text and
 * trackers. Conditions (Cursed and the GM's) and Less Lethal live on the
 * sheet's dark half, with the conditions and the death moves.
 */

import { pressable } from 'kithtown/ui/focus'
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { adopted, has, MAX_COUNTER, usesScars } from '../campaigns/rulesets'
import { Block } from './Block'
import type { Character, Derived, Play } from './character'
import { Md } from './marks'
import { useRoll } from './useRoll'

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
  own
}: {
  c: Character
  d: Derived
  /** A mark, with an undo step. */
  play: PlayFn
  /** Typing: no undo step. */
  quiet: PlayFn
  /** The player's own sheet: its dice are theirs to roll. */
  own: boolean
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
  const withered = useRoll(() => {
    const now = tokens + 1
    const roll = 1 + Math.floor(Math.random() * FEAR_DIE)
    if (roll <= now) {
      setWitherRoll(`Fear Die ${roll}, at or under ${now} tokens: a scar, and the tokens clear.`)
      gainScar({ rules: { ...marks, wither: 0 } })
    } else {
      setWitherRoll(`Fear Die ${roll}, over ${now} ${now === 1 ? 'token' : 'tokens'}: no scar.`)
      mark('wither', now)
    }
  })

  return (
    <section className="rules-pane" aria-label="Campaign rules">
      <div className="part-head">
        <h2>{c.campaign ? 'Campaign rules' : 'Scars'}</h2>
        {c.campaign && (
          <span className="of">
            {c.campaign.name || 'Untitled campaign'}
            {sets.map(s => (
              <span key={s.id}>
                , {s.rule ? <a href={`/rules/${s.rule}/`}>{s.name}</a> : s.name}
              </span>
            ))}
          </span>
        )}
      </div>
      <div className="blocks">
        {(scars.length > 0 || usesScars(r)) && (
          <Block
            name="Scars"
            from={scars.length > 0 ? scars.length : undefined}
            note="Each crosses out a Hope slot."
            page={53}
            href="/rules/death/"
            foot={
              <button
                type="button"
                className="mini"
                disabled={d.hopeMax <= 0}
                onClick={() => gainScar()}
              >
                Gain a scar
              </button>
            }
          >
            {scars.length === 0 ? (
              <p className="says">None.</p>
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
                      onChange={e =>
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
                Every Hope slot is scarred.{' '}
                {shadow ? 'They give in to the dark.' : 'This character’s journey ends.'}
              </p>
            )}
          </Block>
        )}

        {has(r, 'grimdark.shadow-pcs') && (
          <Block
            name="Shadow-Touched"
            from="Grimdark"
            page={195}
            href="/rules/grimdark-campaigns/"
            foot={
              <button
                type="button"
                className="mini"
                aria-pressed={shadow}
                onClick={() => mark('shadow', shadow ? 0 : 1)}
              >
                {shadow ? 'Touched' : 'Not touched'}
              </button>
            }
          >
            <p>
              A <i>Shadow-Touched</i> PC gains a damage bonus equal to the number of scars they have
              marked{shadow ? ` (+${scars.length} on your weapons now)` : ''}. When a{' '}
              <i>Shadow-Touched</i> PC marks their last Hope slot with a scar, they succumb to
              corruption and charge into the darkness instead of making a death move.
            </p>
          </Block>
        )}

        {has(r, 'grimdark.bonfires') && (
          <Block
            name="Sacred Bonfire"
            from="Grimdark"
            page={195}
            href="/rules/grimdark-campaigns/"
            foot={
              <button
                type="button"
                className="mini"
                {...pressable(c.play.hope >= d.hopeMax, () =>
                  play({ hope: Math.min(d.hopeMax, c.play.hope + 3) })
                )}
              >
                Relit: +3 Hope
              </button>
            }
          />
        )}

        {has(r, 'witherwild.tokens') && (
          <Block name="Wither tokens" from="Witherwild" page={189}>
            <p>
              Any time a PC takes Severe damage from a Withered adversary or environment, gain a
              Wither token and place it on that PC’s character sheet. When you do, the PC must roll
              their Fear Die. If they roll equal to or below the number of Wither tokens on their
              sheet, they immediately gain a scar and clear all tokens, describing how the
              Witherwild changes them permanently. If a character ever dies with Wither tokens on
              their sheet, their body is permanently taken over by the Witherwild.
            </p>
            <div className="rule-row">
              {own && (
                <Button native size="sm">
                  <button type="button" className="mini" onClick={withered}>
                    Severe damage from the Withered
                  </button>
                </Button>
              )}
              <Count
                label="Wither tokens"
                value={tokens}
                max={MAX_COUNTER}
                onChange={n => mark('wither', n)}
              />
              <Button native size="sm">
                <button
                  type="button"
                  className="mini"
                  title="At the end of each session, clear all Wither tokens from the PCs’ sheets and gain an equal amount of Fear."
                  {...pressable(tokens === 0, () => mark('wither', 0))}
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
          </Block>
        )}

        {(has(r, 'tech.credits') || has(r, 'tech.link')) && (
          <Block
            name={has(r, 'tech.credits') ? 'Credits and Scrap' : 'Tech Link'}
            from="Tech-Based"
            page={196}
            href="/rules/tech-based-campaigns/"
          >
            {has(r, 'tech.credits') && (
              <>
                <div className="rule-row">
                  <Count
                    label="Credits"
                    value={marks.credits ?? START_CREDITS}
                    max={9999}
                    onChange={n => mark('credits', n)}
                  />
                  <Count
                    label="Scrap"
                    value={marks.scrap ?? 0}
                    max={999}
                    onChange={n => mark('scrap', n)}
                  />
                </div>
                <p className="says">
                  10 Credits = 1 handful of gold, 100 Credits = 1 bag of gold, 1000 Credits = 1
                  chest of gold
                </p>
              </>
            )}
            {has(r, 'tech.link') && (
              <p>
                Tech Link: Each tech-based campaign setting includes a worldwide data and energy
                network that a PC must connect to in order to perform downtime moves.
              </p>
            )}
          </Block>
        )}

        {has(r, 'school.flight') && (
          <Block
            name="Flight"
            from="Floating Magic School"
            page={199}
            href="/rules/floating-magic-school-campaigns/"
            foot={
              <button
                type="button"
                className="mini"
                aria-pressed={!!marks.flying}
                onClick={() => mark('flying', marks.flying ? 0 : 1)}
              >
                {marks.flying ? 'Flying' : 'Grounded'}
              </button>
            }
          >
            <input
              className="rule-in"
              value={text.flight ?? ''}
              maxLength={120}
              placeholder="The magic artifact you fly with"
              aria-label="Flight artifact"
              onChange={e => quiet({ ruleText: { ...text, flight: e.target.value } })}
            />
            <p>
              Flying PCs use the normal movement rules and can fly within Close range as part of an
              action roll, but they must make an appropriate trait roll to move beyond Close range
              or if movement is their primary action.
            </p>
          </Block>
        )}

        {r?.homebrew.map(h => {
          const key = (t: string) => `hb:${h.id}:${t}`
          const counters = h.trackers.filter(t => t.kind !== 'condition' && t.name.trim())
          return (
            <Block key={h.id} name={h.name || 'Untitled rule'} from="Your GM’s rule">
              {h.text.trim() && <Md text={h.text} />}
              {counters.length > 0 && (
                <div className="rule-row">
                  {counters.map(t =>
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
                        onChange={n => mark(key(t.id), n)}
                      />
                    )
                  )}
                </div>
              )}
            </Block>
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
  onChange
}: {
  label: string
  value: number
  max: number
  onChange: (n: number) => void
}) {
  return (
    <span className="rule-count">
      <span className="says">{label}</span>
      <span className="inv-count">
        <Button native>
          <button
            type="button"
            aria-label={`${label}: one fewer`}
            {...pressable(value <= 0, () => onChange(value - 1))}
          >
            −
          </button>
        </Button>
        <b>{value}</b>
        <Button native>
          <button
            type="button"
            aria-label={`${label}: one more`}
            {...pressable(value >= max, () => onChange(value + 1))}
          >
            +
          </button>
        </Button>
      </span>
    </span>
  )
}
