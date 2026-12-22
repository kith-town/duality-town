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
import { Calc, Md, Track } from './marks'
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

/** The Hope feature: its name, its uses and Use; its words open under the name, and are
 *  always open on a sheet read by its link (whose button is locked) and in print. */
export function FeatureCell({ desk }: { desk: Desk }) {
  const { c, d, play, deal, short, open, readOnly } = desk
  const feature = d.cls?.hopeFeature
  if (!feature) return null
  const hopeCost = Number(feature.text.match(/spend (\d+) Hope/i)?.[1] ?? 0)
  const gain = hopeGain(feature.text, c.play)
  const shut = !readOnly && short('hope-feature')
  return (
    <div className="vr-cell vr-meter vr-feature">
      <span className="vr-label">Hope feature</span>
      <span className="pr-line">
        <button
          type="button"
          className="pr-name"
          aria-expanded={!shut}
          title={shut ? 'Show what it does' : 'Hide what it does'}
          onClick={() => open('hope-feature')}
        >
          {feature.name}
        </button>
        {hopeCost > 0 && (
          <Button native size="sm">
            <button
              type="button"
              className="mini"
              title={`Spend ${hopeCost} Hope`}
              aria-label={`Use ${feature.name}: spend ${hopeCost} Hope`}
              disabled={c.play.hope < hopeCost}
              onClick={() => play({ hope: c.play.hope - hopeCost, ...gain }, feature.name)}
            >
              Use: {hopeCost} Hope
            </button>
          </Button>
        )}
      </span>
      <Uses owner="hope-feature" text={feature.text} {...deal.uses} />
      {!shut && (
        <div className="pr-text">
          <Md text={feature.text} />
        </div>
      )}
    </div>
  )
}

/** Each Experience on a line: name, bonus, Use. */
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
                    aria-label={`Use ${e.name}: spend a Hope`}
                    onClick={() =>
                      roll({ label: e.name, parts: [], traits: [...TRAITS], picked: [e.index] })
                    }
                  >
                    Use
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
    </div>
  )
}

/** Gold as the paper sheet marks it. Tech-based campaigns trade in Credits instead (SRD p.196). */
export function GoldCell({ desk }: { desk: Desk }) {
  const { c, play } = desk
  if (has(c.campaign?.rules, 'tech.credits')) return null
  return (
    <div className="grp vr-meter vr-gold">
      <h2 className="grp-label">Gold</h2>
      <div className="gold">
        {GOLD.map(([key, label, max, kind]) => (
          <div key={key} className="gold-row">
            <span className="stat-label">
              {label} <b>{c.play.gold[key]}</b>
            </span>
            <Track
              kind={kind}
              label={label}
              value={c.play.gold[key]}
              max={max}
              onChange={n => play({ gold: { ...c.play.gold, [key]: n } })}
            />
          </div>
        ))}
      </div>
    </div>
  )
}
