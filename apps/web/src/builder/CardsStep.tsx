/** The wizard's sixth step: two cards from the class's two domains, all of them in full, side by side. */
import { useContext } from 'react'
import { cap } from '../lib/words'
import { Block, isLong } from './Block'
import { START_CARDS, startCards, toggleCard } from './character'
import { DOMAIN_CARDS, DOMAIN_GLOSS, find, pageOf } from './data'
import { DomainIcon, Md } from './marks'
import { href } from './store'
import { Frame, PageFrame, type StepProps } from './wizardFrame'

export function CardsStep({ c, d }: StepProps) {
  const f = useContext(Frame)
  const take = (slug: string) =>
    f?.act(
      x => toggleCard(x, slug),
      (before, after) => {
        const out = before.cards.find(s => !after.cards.includes(s) && s !== slug)
        return out ? `${find.card(slug)?.name} replaced ${find.card(out)?.name}.` : null
      }
    )
  const fromLevels = c.levels.flatMap(l => [l.card, ...l.advancements.map(a => a.card)])
  const of = startCards(c)
  const domains = d.cls?.domains ?? []
  const names = domains.map(cap).join(' and ')
  return (
    <PageFrame
      title="Domain cards"
      rule={`${
        of > START_CARDS
          ? `Three level 1 cards from ${names || 'your class’s domains'}, in any mix: two, and one more from Prepared. A fourth`
          : `Two level 1 cards from ${names || 'your class’s domains'}, in any mix. A third`
      } replaces your earliest.`}
      tools={
        d.cls && (
          <span className="wz-count">
            <b className="num">{c.cards.length}</b> of {of} chosen
          </span>
        )
      }
    >
      {d.cls ? (
        <div className="wz-cards">
          {domains.map(domain => (
            <section key={domain} aria-label={cap(domain)}>
              <h3>
                <DomainIcon domain={domain} /> {cap(domain)}
              </h3>
              {DOMAIN_GLOSS[domain] && (
                <p className="says">
                  <Md inline text={DOMAIN_GLOSS[domain]} />
                </p>
              )}
              {DOMAIN_CARDS.filter(k => k.domain === domain && k.level === 1).map(k => {
                const later = fromLevels.includes(k.slug)
                const on = later || c.cards.includes(k.slug)
                return (
                  <Block
                    key={k.slug}
                    name={k.name}
                    color={`var(--domain-${domain})`}
                    className={on ? 'on' : ''}
                    kind={cap(k.type)}
                    figure={{ name: 'Recall', value: k.recallCost }}
                    note={`Level 1 ${cap(domain)} ${k.type}. Its Recall Cost is ${k.recallCost}: the Stress you mark to bring it back from your vault outside a rest.`}
                    page={pageOf(k)}
                    href={`/domain-cards/${k.slug}/`}
                    long={isLong(k.text)}
                    foot={
                      later ? (
                        <span className="says">Taken when levelling up</span>
                      ) : (
                        <button
                          type="button"
                          className="mini"
                          aria-pressed={on}
                          onClick={() => take(k.slug)}
                        >
                          {on ? 'Selected ✓' : 'Select'}
                          <span className="sr-only"> {k.name}</span>
                        </button>
                      )
                    }
                  >
                    <Md text={k.text} />
                  </Block>
                )
              })}
            </section>
          ))}
        </div>
      ) : (
        <p>
          Choose a <a href={href.build(c.id, 'class')}>class</a> first: it decides which domains you
          draw from.
        </p>
      )}
    </PageFrame>
  )
}
