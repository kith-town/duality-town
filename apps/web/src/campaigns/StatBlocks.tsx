/**
 * An adversary or an environment in a campaign, as the reference draws one (styles/cards.css): its
 * name and what it is, its numbers each over its name, then its words. An encounter has the block of
 * each adversary in it, its list opens one under its line, and the homebrew editor draws the one being written.
 */
import type { ReactNode } from 'react'
import { Md } from '../builder/marks'
import { foesIn } from '../lib/foes'
import { attackFigures, bandsOf, bandsSaid } from '../lib/statBlock'
import { ADVERSARIES, type Adversary, type Environment, pageOf } from './data'
import { Figures } from './parts'

const FEATURE_KIND = {
  action: 'Action',
  reaction: 'Reaction',
  passive: 'Passive',
  evolution: 'Evolution',
  fear: 'Fear Feature'
}

/** "Bruiser", "Horde (2/HP)": what sort of adversary it is, as the SRD writes it. */
export const typeOf = (a: Adversary) => `${a.type}${a.hordeHp ? ` (${a.hordeHp}/HP)` : ''}`

/** Under a name: "Tier 2 Bruiser", "Tier 1 Traversal environment". */
export const adversaryKind = (a: Adversary) =>
  `Tier ${a.tier} ${a.homebrew ? 'homebrew ' : ''}${typeOf(a)}`
export const environmentKind = (e: Environment) =>
  `Tier ${e.tier} ${e.homebrew ? 'homebrew ' : ''}${e.type} environment`

function Features({ list }: { list: Adversary['features'] }) {
  return (
    <div className="features">
      {list.map((f, i) => (
        <div key={i} className="feature">
          <p className="feature-name">
            {f.name}
            {f.kind && <span className="from">{FEATURE_KIND[f.kind]}</span>}
          </p>
          <Md text={f.text} />
        </div>
      ))}
    </div>
  )
}

export function AdversaryNumbers({ a }: { a: Adversary }) {
  const bands = bandsOf(a.thresholds)
  return (
    <>
      <Figures
        figures={[
          ['Difficulty', a.difficulty],
          ['Hit Points', a.hp],
          ['Stress', a.stress]
        ]}
      />
      {bands.length > 0 && (
        <div className="damage" role="img" aria-label={bandsSaid(a.thresholds)}>
          <div className="thresholds">
            {bands.map(({ name, marks, to }) => (
              <div key={name} className="th-part">
                <span className="th-band">
                  <b>{name}</b> {marks}
                </span>
                {to !== null && <span className="th-num">{to}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

export function EnvironmentNumbers({ e }: { e: Environment }) {
  return (
    <Figures
      figures={[['Difficulty', typeof e.difficulty === 'number' ? e.difficulty : 'Special']]}
    />
  )
}

/** The rest of it, line by line; homebrew not written yet leaves its lines out. */
export function AdversaryWords({ a }: { a: Adversary }) {
  return (
    <div className="rcard-body">
      <section className="strike">
        <header className="strike-name">
          <b>{a.attack.name || 'Attack'}</b>
          <span>Standard attack</span>
        </header>
        <dl>
          {attackFigures(a.attack).map(({ name, value }) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value || '–'}</dd>
            </div>
          ))}
        </dl>
      </section>
      {a.description && <p className="says">{a.description}</p>}
      {a.motives && (
        <p>
          <b>Motives &amp; Tactics:</b> {a.motives}
        </p>
      )}
      {a.experiences?.length ? (
        <p>
          <b>Experience:</b> {a.experiences.join(', ')}
        </p>
      ) : null}
      <Features list={a.features} />
    </div>
  )
}

export function EnvironmentWords({ e }: { e: Environment }) {
  return (
    <div className="rcard-body">
      {e.description && <p className="says">{e.description}</p>}
      {e.impulses && (
        <p>
          <b>Impulses:</b> {e.impulses}
        </p>
      )}
      {e.potentialAdversaries && (
        <p>
          <b>Potential Adversaries:</b>{' '}
          {foesIn(e.potentialAdversaries, ADVERSARIES).map(({ text, slug }, i) =>
            slug ? (
              <a key={i} href={`/adversaries/${slug}/`}>
                {text}
              </a>
            ) : (
              text
            )
          )}
        </p>
      )}
      <Features list={e.features} />
    </div>
  )
}

/** One of them whole: its name leads to its page in the reference, where it has one. */
function StatCard({
  name,
  kind,
  href,
  id,
  children
}: {
  name: ReactNode
  kind: ReactNode
  href?: string | undefined
  id?: string
  children: ReactNode
}) {
  return (
    <article className="rcard blk" id={id}>
      <header className="rcard-head">
        <h3 className="rcard-name">{href ? <a href={href}>{name}</a> : name}</h3>
        <span className="rcard-kicker">{kind}</span>
      </header>
      {children}
    </article>
  )
}

/** Where an adversary's block stands in its fight. */
export const blockOf = (slug: string) => `foe-${slug}`

/** One in a fight: how many of them there are, and its whole stat block. */
export function AdversaryCard({ a, count, edit }: { a: Adversary; count: number; edit: string }) {
  const page = pageOf('adversaries', a)
  return (
    <StatCard
      id={blockOf(a.slug)}
      name={`${a.name || 'Unnamed adversary'}${count > 1 ? ` ×${count}` : ''}`}
      kind={adversaryKind(a)}
    >
      <AdversaryNumbers a={a} />
      <AdversaryWords a={a} />
      <a className="lnk" href={page ?? edit}>
        {page ? `Open ${a.name}` : 'Edit'}
      </a>
    </StatCard>
  )
}

export function EnvironmentCard({ e }: { e: Environment }) {
  return (
    <StatCard
      name={e.name || 'Unnamed environment'}
      kind={environmentKind(e)}
      href={pageOf('environments', e)}
    >
      <EnvironmentNumbers e={e} />
      <EnvironmentWords e={e} />
    </StatCard>
  )
}
