/**
 * The party on a character's sheet, when the character is assigned to a
 * campaign (`party.ts`): the other characters, read only, each linked to
 * their full sheet in the campaign, and the features they hold that reach
 * this character. Notes never come into it: the campaign's room has none.
 */
import { PartyCard } from '../campaigns/PartyCard'
import { derive, signed } from './character'
import { type Gift, giftsFrom, type Party, rallyDie } from './party'

const nameOf = (g: Gift) => g.ally.c.name || g.ally.player

export function PartyPane({ party }: { party: Party }) {
  const gifts = giftsFrom(party.allies)
  return (
    <section className="pane party-pane" id="pane-party" data-pane="party" aria-label="Party">
      <h2 className="pane-head">
        Party
        <a className="stat-label" href={party.href}>
          {party.name}
        </a>
      </h2>
      {party.allies.length ? (
        <div className="party-grid masonry">
          {party.allies.map((a) => (
            <PartyCard
              key={a.account}
              c={a.c}
              player={{ name: a.player, online: a.online }}
              sheet={a.sheet}
            />
          ))}
        </div>
      ) : (
        <p className="hand-empty">Nobody else in this campaign has brought a character yet.</p>
      )}
      {gifts.length > 0 && (
        <div className="box party-gifts">
          <div className="box-label">From the party</div>
          <ul>
            {gifts.map((g) => (
              <li key={`${g.ally.account}:${g.rule.name}`} className={g.blocked ? 'off' : ''}>
                <span>
                  <a href={g.rule.href}>{g.rule.name}</a> <small>{nameOf(g)}</small>
                </span>
                <span>
                  {g.rule.moment === 'rally'
                    ? g.rule.gives.replace('a Rally Die', `a d${rallyDie(g.ally.c)} Rally Die`)
                    : g.rule.gives}
                  {g.rule.hope ? `, for ${g.rule.hope} of their Hope` : ''}.
                  {g.blocked && <em> {g.blocked}.</em>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/**
 * Found Family (Reborne, SRD p.40): the allies' Experiences this character
 * can borrow, listed on the card. Using one goes through the dice tray, which
 * spends the Hope and the card's once-per-rest use.
 */
export function AllyExperiences({ party, readOnly }: { party: Party | null; readOnly: boolean }) {
  if (!party)
    return readOnly ? null : (
      <p className="ally-exps-none">
        Assign this character to a campaign and the party's Experiences are listed here.
      </p>
    )
  const withExps = party.allies
    .map((a) => ({ a, exps: derive(a.c).experiences.filter((e) => e.name) }))
    .filter((x) => x.exps.length)
  if (!withExps.length)
    return <p className="ally-exps-none">Nobody in {party.name} has Experiences yet.</p>
  return (
    <ul className="ally-exps" aria-label="The party's Experiences">
      {withExps.map(({ a, exps }) => (
        <li key={a.account}>
          <a href={a.sheet}>{a.c.name || a.player}</a>
          <span>
            {exps.map((e) => (
              <span key={e.index} className="ally-exp">
                {e.name} <b>{signed(e.value)}</b>
              </span>
            ))}
          </span>
        </li>
      ))}
    </ul>
  )
}
