/** The party on the run screen: each character's defences, marks and conditions, and a link to the sheet. */
import { Track } from '../builder/marks'
import type { Campaign, Encounter } from './campaign'
import type { Pc } from './party'
import { fromFight } from './SeatSheet'
import { href } from './store'

export function RunParty({ c, e, pcs }: { c: Campaign; e: Encounter; pcs: Pc[] }) {
  return (
    <section slot="side" className="run-party" aria-label="Party" data-live-tab="Party">
      {pcs.map(p => (
        <div key={p.member.id} className="run-pc">
          <div className="run-pc-head">
            <b>
              {p.character ? (
                <a
                  href={
                    p.member.seat
                      ? fromFight(href.pc(c.id, p.member.seat), e.id)
                      : `/build/c/${p.character.id}/`
                  }
                >
                  {p.name}
                </a>
              ) : (
                p.name
              )}
            </b>
            {p.evasion !== undefined ? (
              <span title="Evasion: an attack roll that meets it hits">
                Evasion <b>{p.evasion}</b>
              </span>
            ) : (
              <span>Level {p.level}</span>
            )}
            {p.major !== undefined && (
              <span title="Damage thresholds: Major / Severe">
                Thresholds{' '}
                <b>
                  {p.major}/{p.severe}
                </b>
              </span>
            )}
          </div>
          {p.hp && (
            <div className="run-track">
              <span>HP</span>
              <Track kind="hp" label="HP" value={p.hp.value} max={p.hp.max} />
            </div>
          )}
          {p.stress && (
            <div className="run-track">
              <span>Stress</span>
              <Track kind="stress" label="Stress" value={p.stress.value} max={p.stress.max} />
            </div>
          )}
          {!!p.armor?.max && (
            <div className="run-track">
              <span>Armor</span>
              <Track kind="armor" label="Armor Slots" value={p.armor.value} max={p.armor.max} />
            </div>
          )}
          {!!p.conditions?.length && (
            <p className="party-card-conditions">
              {p.conditions.map(x => (
                <span key={x}>{x}</span>
              ))}
            </p>
          )}
        </div>
      ))}
    </section>
  )
}
