/**
 * The party on the run screen, a few lines each: what an attack on them has to beat, and what they
 * have marked. Their name opens their sheet.
 */
import { Track } from '../builder/marks'
import type { Campaign, Encounter } from './campaign'
import type { Pc } from './party'
import { fromFight } from './SeatSheet'
import { href } from './store'

function Member({ p, c, e }: { p: Pc; c: Campaign; e: Encounter }) {
  const sheet =
    p.character &&
    (p.member.seat ? fromFight(href.pc(c.id, p.member.seat), e.id) : `/build/c/${p.character.id}/`)
  const numbers = [
    ['Evasion', p.evasion],
    ['Major', p.major],
    ['Severe', p.severe]
  ] as const
  const tracks = [
    ['hp', 'HP', 'Hit Points', p.hp],
    ['stress', 'Stress', 'Stress', p.stress],
    ['armor', 'Armor', 'Armor Slots', p.armor]
  ] as const
  return (
    <li className="run-pc">
      <h3>{sheet ? <a href={sheet}>{p.name}</a> : p.name}</h3>
      {p.character ? (
        <>
          <dl className="run-pc-nums">
            {numbers.map(
              ([name, value]) =>
                value !== undefined && (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd className="num">{value}</dd>
                  </div>
                )
            )}
          </dl>
          <dl className="mark-rows">
            {tracks.map(
              ([kind, short, label, marks]) =>
                !!marks?.max && (
                  <div key={kind}>
                    <dt>{short}</dt>
                    <dd>
                      <Track
                        kind={kind}
                        label={`${p.name}'s ${label}`}
                        value={marks.value}
                        max={marks.max}
                      />
                    </dd>
                  </div>
                )
            )}
          </dl>
        </>
      ) : (
        <span className="of">Level {p.level}</span>
      )}
      {!!p.conditions?.length && (
        <p className="cond-tags">
          {p.conditions.map(x => (
            <span key={x}>{x}</span>
          ))}
        </p>
      )}
    </li>
  )
}

export function RunParty({ c, e, pcs }: { c: Campaign; e: Encounter; pcs: Pc[] }) {
  return (
    <section className="side-part" aria-label="Party">
      <h2>Party</h2>
      <ul className="run-pcs">
        {pcs.map(p => (
          <Member key={p.member.id} p={p} c={c} e={e} />
        ))}
      </ul>
    </section>
  )
}
