/** The left column: bonuses set by hand and every feature card. */
import { Button } from 'kithtown/ui/react/button'
import { BonusBox } from './BonusBox'
import { classExtra } from './ClassFeatures'
import { MAX_LOADOUT } from './character'
import type { Desk } from './desk'
import { cap } from './marks'
import { AllyExperiences } from './PartyPane'
import { Abilities, Answers } from './SheetCards'
import { href, updateCharacter } from './store'

export function StateColumn({ desk }: { desk: Desk }) {
  const { c, d, readOnly, party, quiet, deal } = desk
  const extra = (a: { name: string }) => classExtra(a.name, desk)

  return (
    <div className="scol scol-state">
      <fieldset className="ro-lock" disabled={readOnly}>
        <BonusBox desk={desk} />
        {d.cls && (
          <h2 className="pane-head sheet-banner">
            Class Feature
            <span className="stat-label">{d.cls.name}</span>
          </h2>
        )}
        {d.cls && (
          <Abilities
            list={d.cls.classFeatures}
            owner="class"
            {...deal}
            extra={extra}
            look={() => ({
              color: `var(--domain-${d.cls?.domains[0]})`,
              color2: `var(--domain-${d.cls?.domains[1] ?? d.cls?.domains[0]})`,
              icons: d.cls?.domains,
              type: 'Class feature',
              href: `/classes/${d.cls?.slug}/`,
              page: d.cls?.source.page
            })}
          />
        )}
      </fieldset>
      <fieldset className="ro-lock" disabled={readOnly}>
        <section className="scol pane feats" id="pane-features" aria-label="Features">
          {d.subclass && (
            <h2 className="pane-head">
              Subclass
              <span className="stat-label">{d.subclass.name}</span>
            </h2>
          )}
          {d.subclass &&
            d.subclassCards.map((sc, i) => (
              <Abilities
                key={sc.stage}
                list={sc.features}
                owner={`subclass:${sc.stage}`}
                {...deal}
                extra={extra}
                look={(_, j) => ({
                  color: `var(--domain-${d.cls?.domains[0]})`,
                  color2: `var(--domain-${d.cls?.domains[1] ?? d.cls?.domains[0]})`,
                  banner: { label: 'Stage', value: 'I'.repeat(i + 1) },
                  type: sc.stage,
                  href: `/subclasses/${d.subclass?.slug}/`,
                  page: d.subclass?.source.page,
                  badge:
                    d.subclass?.spellcastTrait && sc.stage === 'Foundation' && j === 0
                      ? `Spellcast ${cap(d.subclass.spellcastTrait)}`
                      : undefined,
                  badgeTitle: 'Spellcast trait'
                })}
              />
            ))}
          {d.multi && (
            <h2 className="pane-head">
              Multiclass
              <span className="stat-label">
                {d.multi.cls.name} · {cap(d.multi.domain)} cards to level {Math.ceil(d.level / 2)}
              </span>
            </h2>
          )}
          {d.multi && (
            <Abilities
              list={d.multi.cls.classFeatures}
              owner="multi-class"
              {...deal}
              extra={extra}
              look={() => ({
                color: `var(--domain-${d.multi?.domain})`,
                icons: d.multi ? [d.multi.domain] : undefined,
                type: `${d.multi?.cls.name} · Class feature`,
                href: `/classes/${d.multi?.cls.slug}/`,
                page: d.multi?.cls.source.page
              })}
            />
          )}
          {d.multi && (
            <Abilities
              list={d.multi.subclass.foundation}
              owner="multi-subclass"
              {...deal}
              extra={extra}
              look={(_, j) => ({
                color: `var(--domain-${d.multi?.domain})`,
                banner: { label: 'Stage', value: 'I' },
                type: `${d.multi?.subclass.name} · Foundation`,
                href: `/subclasses/${d.multi?.subclass.slug}/`,
                page: d.multi?.subclass.source.page,
                badge:
                  j === 0 ? `Spellcast ${cap(d.multi?.subclass.spellcastTrait ?? '')}` : undefined,
                badgeTitle:
                  'This foundation’s Spellcast trait: use either one when you make a Spellcast Roll'
              })}
            />
          )}
          {d.ancestryFeatures.length > 0 && (
            <h2 className="pane-head">
              {d.ancestries.length > 1 ? 'Mixed Ancestry' : 'Ancestry'}
              <span className="stat-label">{d.ancestries.map(a => a.name).join(' / ')}</span>
            </h2>
          )}
          {d.skinDeepAside && (
            <p className="ab-note">
              <b>Only Skin Deep:</b> {d.skinDeepAside.feature.name} is set aside.{' '}
              <Button native size="sm">
                <button
                  type="button"
                  className="mini"
                  onClick={() =>
                    updateCharacter(c.id, x => ({
                      ...x,
                      skinDeep: d.skinDeepAside?.index ?? 0
                    }))
                  }
                >
                  Use it instead (downtime move)
                </button>
              </Button>{' '}
              <a className="mini" href={href.build(c.id, 'ancestry')}>
                Change shape
              </a>
            </p>
          )}
          {d.ancestryFeatures.length > 0 && (
            <Abilities
              list={d.ancestryFeatures}
              owner="ancestry"
              {...deal}
              look={(_, i) => {
                // Mixed Ancestry: each feature says which ancestry it came from.
                const shown = d.ancestries.filter(
                  (_, k) => !d.skinDeepAside || k !== d.skinDeepAside.index
                )
                const from = d.ancestries.length > 1 ? shown[i] : d.ancestries[0]
                return {
                  color: 'var(--kind-heritage)',
                  glyph: 'ancestry',
                  type: d.ancestries.length > 1 ? `From ${from?.name}` : 'Ancestry feature',
                  href: from && `/ancestries/${from.slug}/`,
                  page: from?.page
                }
              }}
            />
          )}
          {d.community && (
            <h2 className="pane-head">
              Community
              <span className="stat-label">{d.community.name}</span>
            </h2>
          )}
          {d.community && (
            <Abilities
              list={d.community.features}
              owner="community"
              {...deal}
              extra={a =>
                a.name === 'Found Family' ? (
                  <AllyExperiences party={party} readOnly={readOnly} />
                ) : undefined
              }
              look={() => ({
                color: 'var(--kind-heritage)',
                glyph: 'community',
                type: 'Community feature',
                href: `/communities/${d.community?.slug}/`,
                page: d.community?.source.page
              })}
            />
          )}
          {(d.transformation || d.community || d.ancestryFeatures.length > 0) && (
            <h2 className="pane-head">
              <span>
                Transformation
                {d.transformation && <span className="stat-label"> · {d.transformation.name}</span>}
              </span>
              <a className="stat-label" href={href.build(c.id, 'transformation')}>
                {d.transformation ? 'Change' : 'Add'}
              </a>
            </h2>
          )}
          {d.transformation?.slug === 'reanimated' && (
            <p className="ab-note">
              Loadout limit{' '}
              <b>
                {d.loadoutMax}/{MAX_LOADOUT}
              </b>{' '}
              <Button native size="sm">
                <button
                  type="button"
                  className="mini"
                  disabled={d.loadoutMax >= MAX_LOADOUT}
                  onClick={() => quiet({ loadoutMax: d.loadoutMax + 1 })}
                >
                  Raise by one (downtime move)
                </button>
              </Button>
            </p>
          )}
          {d.transformation ? (
            <>
              <Abilities
                list={d.transformation.features}
                owner="transformation"
                {...deal}
                look={() => ({
                  color: 'var(--kind-heritage)',
                  glyph: 'transformation',
                  type: 'Transformation feature',
                  href: `/transformations/${d.transformation?.slug}/`,
                  page: d.transformation?.source.page
                })}
                extra={extra}
              />
              <details className="tip ab-note">
                <summary>Questions</summary>
                <Answers
                  questions={d.transformation.questions}
                  answers={c.transformationAnswers}
                  all
                />
                <a className="mini" href={href.build(c.id, 'transformation')}>
                  Answer in the builder
                </a>
              </details>
            </>
          ) : (
            (d.community || d.ancestryFeatures.length > 0) && (
              <p className="hand-empty">
                None. Your GM may offer one at creation or grant one in play.
              </p>
            )
          )}
          {!d.cls && !d.community && !d.ancestryFeatures.length && (
            <p className="muted">Class and heritage cards appear here as you choose them.</p>
          )}
        </section>
      </fieldset>
    </div>
  )
}
