/**
 * The cells of the sheet's top grid under the vitals: Hope beside the Hope
 * feature it pays for, the Experiences, the conditions and Gold. The same on
 * every page of the sheet.
 */
import { Button } from 'kithtown/ui/react/button'
import { has, ruleConditions } from '../campaigns/rulesets'
import { CONDITIONS, TRAITS } from './character'
import { barredFrom, conditionsOf } from './classPools'
import type { Desk } from './desk'
import { Calc, Mark, Md, Src, Track } from './marks'
import { Uses } from './Rest'
import { hopeGain } from './selfCare'
import { signed } from './stats'

const GOLD = [
  ['handfuls', 'Handfuls', 9, 'handful'],
  ['bags', 'Bags', 9, 'bag'],
  ['chest', 'Chest', 1, 'chest']
] as const

export function HopeCell({ desk }: { desk: Desk }) {
  const { c, d, play } = desk
  return (
    <div className="vr-cell vr-meter hope-sec">
      <span className="vr-label box-label">
        Hope
        <b>
          {c.play.hope}/{d.hopeMax}
          {d.scarred > 0 && (
            <small className="scarred">
              {' '}
              · {d.scarred} {d.scarred === 1 ? 'slot' : 'slots'} scarred
            </small>
          )}
        </b>
      </span>
      <Track
        kind="hope"
        label="Hope"
        value={c.play.hope}
        max={d.hopeMax}
        onChange={hope => play({ hope })}
      />
    </div>
  )
}

/** The Hope feature's words after "Spend 3 Hope to", which its button says. */
const effect = (text: string) =>
  text.replace(/^\*\*Spend \d+ Hope\*\* to (\w)/i, (_, first: string) => first.toUpperCase())

/** Its first sentence, without markdown: what was just paid for. */
const paidFor = (text: string) =>
  effect(text)
    .replace(/[*_]/g, '')
    .match(/^.*?[.!?](?=\s|$)/s)?.[0] ?? ''

/** The Hope feature the marks above it pay for: its name, its words and what it costs. */
export function FeatureCell({ desk }: { desk: Desk }) {
  const { c, d, play, deal } = desk
  const feature = d.cls?.hopeFeature
  if (!feature) return null
  const hopeCost = Number(feature.text.match(/spend (\d+) Hope/i)?.[1] ?? 0)
  const gain = hopeGain(feature.text, c.play)
  return (
    <div className="vr-cell vr-meter vr-feature">
      <span className="vr-label">Hope feature</span>
      <span className="pr-line">
        <b>{feature.name}</b>
        {hopeCost > 0 && (
          <Button native size="sm">
            <button
              type="button"
              className="mini"
              aria-label={`Spend ${hopeCost} Hope: ${feature.name}`}
              disabled={c.play.hope < hopeCost}
              onClick={() =>
                play(
                  { hope: c.play.hope - hopeCost, ...gain },
                  `${feature.name}: ${paidFor(feature.text)}`
                )
              }
            >
              Spend {hopeCost} Hope
            </button>
          </Button>
        )}
      </span>
      <Uses owner="hope-feature" text={feature.text} {...deal.uses} />
      <div className="pr-text">
        {hopeCost > 0 && effect(feature.text) !== feature.text && (
          <b className="print-only">Spend {hopeCost} Hope: </b>
        )}
        <Md text={effect(feature.text)} />
        <Src page={d.cls?.source.page} href={`/classes/${d.cls?.slug}/`} />
      </div>
    </div>
  )
}

/** Each Experience on a line: name, bonus, Roll. */
export function ExperienceCell({ desk }: { desk: Desk }) {
  const { c, d, roll } = desk
  return (
    <div className="vr-cell vr-meter vr-exp">
      <span className="vr-label">Experience</span>
      {d.experiences.length ? (
        <ul className="pr-list">
          {d.experiences.map(e => {
            const boost = c.boostedExperience === e.index ? 1 : 0
            return (
              <li key={e.index} className="exp">
                <span className="pr-exp-name">{e.name}</span>
                <Calc
                  end
                  total={signed(e.value)}
                  lines={[
                    '+2 Experience',
                    ...(boost ? ['+1 Purposeful Design'] : []),
                    ...(e.value - 2 - boost ? [`+${e.value - 2 - boost} advancements`] : [])
                  ]}
                >
                  <b>{signed(e.value)}</b>
                </Calc>
                <Button native size="sm">
                  <button
                    type="button"
                    className="mini pcard-use"
                    disabled={c.play.hope < 1}
                    title="Spend a Hope to add this Experience to a roll it fits"
                    aria-label={`Roll with ${e.name}: spend a Hope`}
                    onClick={() =>
                      roll({ label: e.name, parts: [], traits: [...TRAITS], picked: [e.index] })
                    }
                  >
                    Roll
                  </button>
                </Button>
              </li>
            )
          })}
        </ul>
      ) : (
        <span className="muted">None yet.</span>
      )}
    </div>
  )
}

/** What each standard condition does (SRD, "Conditions"), shown while it is on. */
const MEANS: Record<string, string> = {
  Hidden: 'Rolls against you have disadvantage, until you are seen or attack.',
  Restrained: 'You can’t move, but you can still act from where you are.',
  Vulnerable: 'All rolls targeting you have advantage.'
}

export function ConditionsCell({ desk }: { desk: Desk }) {
  const { c, d, play } = desk
  const stressFull = d.stress.value > 0 && c.play.stress >= d.stress.value
  const inForce = conditionsOf(c, d)
  const conditions = [
    ...CONDITIONS,
    ...new Set([
      ...ruleConditions(c.campaign?.rules),
      ...c.play.conditions.filter(x => !(CONDITIONS as readonly string[]).includes(x))
    ])
  ]
  return (
    <div className="grp vr-meter vr-cond">
      <h2 className="grp-label">Conditions</h2>
      <span className="conditions">
        {conditions.map(name => {
          // The last Stress makes you Vulnerable until one is cleared (SRD p.40).
          const forced = name === 'Vulnerable' && stressFull
          const barred = barredFrom(c, d, name)
          const on = inForce.includes(name)
          return (
            <Button native key={name}>
              <button
                type="button"
                className="facet"
                aria-pressed={on}
                disabled={forced || barred}
                title={
                  barred
                    ? 'Not while you are Unstoppable'
                    : forced
                      ? 'Every Stress is marked: clear one to end this'
                      : undefined
                }
                onClick={() =>
                  play({
                    conditions: on
                      ? c.play.conditions.filter(x => x !== name)
                      : [...c.play.conditions, name]
                  })
                }
              >
                {name}
              </button>
            </Button>
          )
        })}
      </span>
      {inForce.some(x => MEANS[x]) && (
        <p className="cond-means">
          {inForce
            .filter(x => MEANS[x])
            .map(x => (
              <span key={x}>
                <a href="/rules/conditions/">{x}</a>: {MEANS[x]}{' '}
              </span>
            ))}
        </p>
      )}
    </div>
  )
}

/**
 * Gold in one line of plain numbers; pressed, the paper sheet's marks to change it by. Tech-based
 * campaigns trade in Credits instead (SRD p.196).
 */
export function GoldCell({ desk }: { desk: Desk }) {
  const { c, play, short, open } = desk
  if (has(c.campaign?.rules, 'tech.credits')) return null
  const { gold } = c.play
  const shut = short('gold')
  return (
    <div className="grp vr-meter vr-gold">
      <h2 className="grp-label">Gold</h2>
      <Button native>
        <button
          type="button"
          className="gold-sum"
          aria-expanded={!shut}
          title={shut ? 'Change your Gold' : 'Back to the numbers'}
          onClick={() => open('gold')}
        >
          {GOLD.map(([key, label, , kind]) => (
            <span key={key}>
              <Mark kind={kind} on={gold[key] > 0} />
              <b>{gold[key]}</b> {gold[key] === 1 ? label.replace(/s$/, '') : label}{' '}
            </span>
          ))}
          <span className="caret" aria-hidden="true">
            {shut ? '▸' : '▾'}
          </span>
        </button>
      </Button>
      {!shut && (
        <div className="gold">
          {GOLD.map(([key, label, max, kind]) => (
            <div key={key} className="gold-row">
              <span className="stat-label">{label}</span>
              <Track
                kind={kind}
                label={label}
                value={gold[key]}
                max={max}
                onChange={n => play({ gold: { ...gold, [key]: n } })}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
