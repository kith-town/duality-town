/**
 * The Party page of a character's sheet, when the character is assigned to a
 * campaign (`party.ts`): the other characters, read only, each linked to
 * their full sheet in the campaign, and the features they hold that reach
 * this character. Notes never come into it: the campaign's room has none.
 */
import { PartyCard } from '../campaigns/PartyCard'
import { derive } from './character'
import { PlayCard } from './marks'
import { type Gift, giftsFrom, type Party, rallyDie } from './party'
import { signed } from './stats'

const nameOf = (g: Gift) => g.ally.c.name || g.ally.player

/** `party` is null at the page's address with no campaign, or one that has not answered yet. */
export function PartyPane({ party }: { party: Party | null }) {
  if (!party)
    return (
      <p className="party-none">
        While this character is in a campaign, the others in it show here.
      </p>
    )
  const gifts = giftsFrom(party.allies)
  return (
    <section className="scol pane party-pane" id="pane-party" data-pane="party" aria-label="Party">
      <h2 className="pane-head">
        Party
        <a className="stat-label" href={party.href}>
          {party.name}
        </a>
      </h2>
      {party.allies.length ? (
        <div className="party-grid">
          {party.allies.map(a => (
            <PartyCard
              key={a.account}
              c={a.c}
              player={{ name: a.player, online: a.online }}
              sheet={a.sheet}
            />
          ))}
        </div>
      ) : (
        <p className="party-none">Nobody else in this campaign has brought a character yet.</p>
      )}
      {gifts.length > 0 && (
        <div className="box party-gifts">
          <div className="box-label">From the party</div>
          <div className="hand">
            {gifts.map(g => {
              const [first, second] = (derive(g.ally.c).cls?.domains ?? []) as string[]
              return (
                <PlayCard
                  key={`${g.ally.account}:${g.rule.name}`}
                  className={`rule-card${g.blocked ? ' off' : ''}`}
                  color={first ? `var(--domain-${first})` : 'var(--band)'}
                  color2={second ? `var(--domain-${second})` : undefined}
                  name={g.rule.name}
                  href={g.rule.href}
                  type={`From ${nameOf(g)}`}
                  page={g.rule.page}
                >
                  <p>
                    {g.rule.moment === 'rally'
                      ? g.rule.gives.replace('a Rally Die', `a d${rallyDie(g.ally.c)} Rally Die`)
                      : g.rule.gives}
                    {g.rule.hope ? `, for ${g.rule.hope} of their Hope` : ''}.
                  </p>
                  {g.blocked && <p className="party-gift-off">{g.blocked}.</p>}
                </PlayCard>
              )
            })}
          </div>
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
        Assign this character to a campaign and the party’s Experiences are listed here.
      </p>
    )
  const withExps = party.allies
    .map(a => ({ a, exps: derive(a.c).experiences.filter(e => e.name) }))
    .filter(x => x.exps.length)
  if (!withExps.length)
    return <p className="ally-exps-none">Nobody in {party.name} has Experiences yet.</p>
  return (
    <ul className="ally-exps" aria-label="The party’s Experiences">
      {withExps.map(({ a, exps }) => (
        <li key={a.account}>
          <a href={a.sheet}>{a.c.name || a.player}</a>
          <span>
            {exps.map(e => (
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
