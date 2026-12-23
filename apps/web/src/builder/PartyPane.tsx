/**
 * The Party page of a character's sheet, when the character is assigned to a
 * campaign (`party.ts`): the other characters, read only, each linked to
 * their full sheet in the campaign, and the features they hold that reach
 * this character. Notes never come into it: the campaign's room has none.
 */
import { PartyCard } from '../campaigns/PartyCard'
import { Block } from './Block'
import { derive } from './character'
import { type Gift, giftsFrom, type Party, rallyDie } from './party'
import { signed } from './stats'

const nameOf = (g: Gift) => g.ally.c.name || g.ally.player

/** `party` is null at the page's address with no campaign, or one that has not answered yet. */
export function PartyPane({ party }: { party: Party | null }) {
  if (!party)
    return (
      <p className="pane-body says">
        While this character is in a campaign, the others in it show here.
      </p>
    )
  const gifts = giftsFrom(party.allies)
  return (
    <section className="pane-body party-pane" aria-label="Party">
      <div className="part-head">
        <h2>Party</h2>
        <a className="lnk" href={party.href}>
          {party.name}
        </a>
      </div>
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
        <p className="says">Nobody else in this campaign has brought a character yet.</p>
      )}
      {gifts.length > 0 && (
        <>
          <h2>From the party</h2>
          <div className="blocks masonry">
            {gifts.map(g => {
              const [domain] = derive(g.ally.c).cls?.domains ?? []
              return (
                <Block
                  key={`${g.ally.account}:${g.rule.name}`}
                  name={g.rule.name}
                  {...(domain ? { color: `var(--domain-${domain})` } : {})}
                  {...(g.blocked ? { className: 'off' } : {})}
                  from={nameOf(g)}
                  page={g.rule.page}
                  href={g.rule.href}
                >
                  <p>
                    {g.rule.moment === 'rally'
                      ? g.rule.gives.replace('a Rally Die', `a d${rallyDie(g.ally.c)} Rally Die`)
                      : g.rule.gives}
                    {g.rule.hope ? `, for ${g.rule.hope} of their Hope` : ''}.
                  </p>
                  {g.blocked && <p className="says">{g.blocked}.</p>}
                </Block>
              )
            })}
          </div>
        </>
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
      <p className="says">
        Assign this character to a campaign and the party’s Experiences are listed here.
      </p>
    )
  const withExps = party.allies
    .map(a => ({ a, exps: derive(a.c).experiences.filter(e => e.name) }))
    .filter(x => x.exps.length)
  if (!withExps.length) return <p className="says">Nobody in {party.name} has Experiences yet.</p>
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
