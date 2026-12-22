/** The left column: the Hope feature, Experience, conditions and every feature card. */
import { Button } from 'kithtown/ui/react/button'
import { ruleConditions } from '../campaigns/rulesets'
import { CONDITIONS, MAX_FEED, MAX_LOADOUT, TRAITS } from './character'
import type { Desk } from './desk'
import { Calc, cap, Md, PlayCard, Track } from './marks'
import { AllyExperiences } from './PartyPane'
import { Uses } from './Rest'
import { Abilities, Answers } from './SheetCards'
import { hopeGain } from './selfCare'
import { signed } from './stats'
import { href, updateCharacter } from './store'

export function StateColumn({ desk }: { desk: Desk }) {
  const { c, d, readOnly, party, play, quiet, roll, deal } = desk
  const { uses, folded, fold } = deal
  const stressFull = d.stress.value > 0 && c.play.stress >= d.stress.value
  const hopeCost = Number(d.cls?.hopeFeature.text.match(/spend (\d+) Hope/i)?.[1] ?? 0)
  const gain = d.cls ? hopeGain(d.cls.hopeFeature.text, c.play) : null
  // Combo Strike's die, wherever the class card that carries it is dealt.
  const combo = (a: { name: string }) =>
    a.name === 'Combo Strike' && d.comboDie ? (
      <span className="feed">
        Combo Die <b>{d.comboDie}</b>
      </span>
    ) : null

  return (
    <div className="scol scol-state">
      <fieldset className="ro-lock" disabled={readOnly}>
        {d.cls && (
          <PlayCard
            color="var(--kind-hope)"
            glyph="hope"
            name={d.cls.hopeFeature.name}
            type="Hope Feature"
            badge={hopeCost > 0 ? `${hopeCost} Hope` : undefined}
            badgeTitle="Hope this feature costs"
            page={d.cls.source.page}
            shut={folded('hope-feature')}
            fold={() => fold('hope-feature')}
            foot={
              hopeCost > 0 ? (
                <Button native size="sm">
                  <button
                    type="button"
                    className="mini"
                    disabled={c.play.hope < hopeCost}
                    onClick={() =>
                      play({ hope: c.play.hope - hopeCost, ...gain }, d.cls?.hopeFeature.name)
                    }
                  >
                    Use
                  </button>
                </Button>
              ) : undefined
            }
          >
            <Md text={d.cls.hopeFeature.text} />
            <Uses owner="hope-feature" text={d.cls.hopeFeature.text} {...uses} />
          </PlayCard>
        )}
        <h2 className="pane-head sheet-banner">Experience</h2>
        {d.experiences.length ? (
          d.experiences.map(e => {
            const boost = c.boostedExperience === e.index ? 1 : 0
            return (
              <PlayCard
                key={e.index}
                className="exp"
                color="var(--kind-experience)"
                glyph="experience"
                name={e.name}
                shut
                badge={
                  <Calc
                    end
                    total={signed(e.value)}
                    lines={[
                      '+2 Experience',
                      ...(boost ? ['+1 Purposeful Design'] : []),
                      ...(e.value - 2 - boost ? [`+${e.value - 2 - boost} advancements`] : [])
                    ]}
                  >
                    {signed(e.value)}
                  </Calc>
                }
                action={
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
                }
              />
            )
          })
        ) : (
          <p className="muted">None yet.</p>
        )}
        <div className="box vcard">
          <div className="box-label">Conditions</div>
          <div className="vcard-body">
            <span className="conditions">
              {[
                ...CONDITIONS,
                ...new Set([
                  ...ruleConditions(c.campaign?.rules),
                  ...c.play.conditions.filter(x => !(CONDITIONS as readonly string[]).includes(x))
                ])
              ].map(name => {
                // The last Stress makes you Vulnerable until one is cleared (SRD p.40).
                const forced = name === 'Vulnerable' && stressFull
                const on = forced || c.play.conditions.includes(name)
                return (
                  <Button native key={name}>
                    <button
                      type="button"
                      className="facet"
                      aria-pressed={on}
                      disabled={forced}
                      title={forced ? 'Every Stress is marked: clear one to end this' : undefined}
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
        </div>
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
            extra={combo}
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
              extra={combo}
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
              look={(_, j) => ({
                color: `var(--domain-${d.multi?.domain})`,
                banner: { label: 'Stage', value: 'I' },
                type: `${d.multi?.subclass.name} · Foundation`,
                href: `/subclasses/${d.multi?.subclass.slug}/`,
                page: d.multi?.subclass.source.page,
                badge:
                  j === 0 ? `Spellcast ${cap(d.multi?.subclass.spellcastTrait ?? '')}` : undefined,
                badgeTitle:
                  "This foundation's Spellcast trait: use either one when you make a Spellcast Roll"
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
                extra={a =>
                  a.name === 'Feed' && d.transformation?.slug === 'vampire' ? (
                    <span className="feed">
                      <Track
                        kind="dot"
                        label="Feed tokens"
                        value={c.play.feed}
                        max={MAX_FEED}
                        onChange={feed => play({ feed })}
                      />
                      <span>
                        <b>
                          {c.play.feed}/{MAX_FEED}
                        </b>{' '}
                        tokens
                        {c.play.feed === 0 && ': disadvantage on action and reaction rolls'}
                      </span>
                      <Button native size="sm">
                        <button
                          type="button"
                          className="mini"
                          disabled={c.play.feed === 0}
                          onClick={() => play({ feed: c.play.feed - 1 })}
                        >
                          Spend: Fear Die d20
                        </button>
                      </Button>
                    </span>
                  ) : undefined
                }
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
