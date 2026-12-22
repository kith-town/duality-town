/** The Martial Artist's stances on the sheet: Focus, the active stance, and the ones they know. Rules: `stances.ts`. */
import { useState } from 'react'
import type { Play } from './character'
import { focusOf, holdPool, type Pool } from './classPools'
import type { Desk } from './desk'
import { Mini } from './Mini'
import { Md } from './marks'
import { heldFeatures } from './party'
import { openStances, STANCES } from './stances'
import { updateCharacter } from './store'

/** The stances still to learn, each with what it does. */
export function StancePicks({
  known,
  slots,
  tier,
  learn
}: {
  known: string[]
  slots: number
  tier: number
  learn: (slug: string) => void
}) {
  const left = slots - known.length
  if (left <= 0) return null
  return (
    <div className="training">
      <p className="item-line">
        <b>Learn a stance</b>
        <span className="tstat-badge">{left} to choose</span>
      </p>
      <ul>
        {openStances(known, tier).map(s => (
          <li key={s.slug}>
            <span>
              <b>{s.name}</b> <small>Tier {s.tier}</small> <Md inline text={s.text} />
            </span>
            <Mini label={`Learn ${s.name}`} onClick={() => learn(s.slug)}>
              Learn
            </Mini>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** What the active stance's own words let a player spend or mark. */
function StanceCosts({ desk: { c, d, play }, focus }: { desk: Desk; focus: Pool }) {
  const stance = d.stance
  // Honed is paid for in the dice tray, with the attack it adds to.
  if (!stance || stance.slug === 'honed') return null
  const says = (what: string) => stance.text.toLowerCase().includes(`**${what}**`)
  const mark = (patch: Partial<Play>) => play(patch, `${stance.name} stance`)
  return (
    <>
      {says('spend a focus') && (
        <Mini disabled={!focus.held} onClick={() => mark(holdPool(c.play, focus, focus.held - 1))}>
          Use it: a Focus
        </Mini>
      )}
      {says('mark a stress') && (
        <Mini
          disabled={c.play.stress >= d.stress.value}
          onClick={() => mark({ stress: c.play.stress + 1 })}
        >
          Use it: a Stress
        </Mini>
      )}
      {says('spend a hope') && (
        <Mini disabled={c.play.hope < 1} onClick={() => mark({ hope: c.play.hope - 1 })}>
          Use it: a Hope
        </Mini>
      )}
    </>
  )
}

/** Stance Fighter's card: shift between the stances known, drop out, and learn more. */
export function StancePanel({ desk }: { desk: Desk }) {
  const { c, d, play } = desk
  const [changing, setChanging] = useState(false)
  const focus = focusOf(c, d)
  if (!focus) return null
  const known = (c.stances ?? []).slice(0, d.stanceSlots)
  /** With the last Hit Point marked no stance holds. */
  const fallen = c.play.hp >= (d.hp?.value ?? 0)
  const flows = heldFeatures(d).some(f => f.name === 'Flow State')
  const learn = (slug: string) =>
    updateCharacter(c.id, x => ({ ...x, stances: [...(x.stances ?? []), slug] }))
  const forget = (slug: string) =>
    updateCharacter(c.id, x => ({
      ...x,
      stances: (x.stances ?? []).filter(s => s !== slug),
      play: x.play.stance === slug ? { ...x.play, stance: null } : x.play
    }))
  return (
    <div className="stances">
      <ul>
        {STANCES.filter(s => known.includes(s.slug)).map(s => {
          const on = d.stance?.slug === s.slug
          return (
            <li key={s.slug} className={on ? 'on' : undefined}>
              <span>
                <b>{s.name}</b>
                {on && <small> active</small>} <Md inline text={s.text} />
              </span>
              {changing ? (
                <Mini label={`Forget ${s.name}`} onClick={() => forget(s.slug)}>
                  Forget
                </Mini>
              ) : on ? (
                <>
                  <StanceCosts desk={desk} focus={focus} />
                  <Mini
                    label={`Drop out of ${s.name}`}
                    title="At the end of the scene; Severe damage and the last Hit Point do it for you"
                    onClick={() => play({ stance: null })}
                  >
                    Drop
                  </Mini>
                </>
              ) : (
                <>
                  <Mini
                    label={`Shift into ${s.name} for a Focus`}
                    disabled={fallen || !focus.held}
                    onClick={() =>
                      play({ stance: s.slug, ...holdPool(c.play, focus, focus.held - 1) })
                    }
                  >
                    Shift: a Focus
                  </Mini>
                  {flows && (
                    <Mini
                      label={`Shift into ${s.name} for a Stress`}
                      disabled={fallen || c.play.stress >= d.stress.value}
                      onClick={() => play({ stance: s.slug, stress: c.play.stress + 1 })}
                    >
                      Shift: a Stress
                    </Mini>
                  )}
                </>
              )}
            </li>
          )
        })}
      </ul>
      <StancePicks known={known} slots={d.stanceSlots} tier={d.tier} learn={learn} />
      {known.length > 0 && (
        <Mini onClick={() => setChanging(!changing)}>{changing ? 'Done' : 'Change stances'}</Mini>
      )}
    </div>
  )
}
