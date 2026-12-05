/**
 * The character builder: the SRD's creation steps (SRD 2.0 p.4) as one working
 * surface. A rail lists the steps with what was chosen in each, a strip above
 * shows the numbers those choices add up to, and the panel holds the current
 * step. Nothing is gated: any step can be opened in any order.
 */
import { type ReactNode, useEffect, useRef, useState } from 'react'
import {
  type Character,
  classItems,
  type Derived,
  derive,
  POTIONS,
  type Potion,
  progress,
  REQUIRED_STEPS,
  START_CARDS,
  STEPS,
  type Step,
  setClass,
  setPrimary,
  setTrait,
  signed,
  stepsDone,
  TRAIT_POOL,
  TRAITS,
  type Trait,
  toggleCard,
  traitsLeft,
  UNARMED,
  UNARMORED,
} from './character'
import {
  ANCESTRIES,
  ARMOR,
  CLASSES,
  COMMUNITIES,
  DOMAIN_CARDS,
  find,
  SUBCLASSES,
  WEAPONS,
  type Weapon,
} from './data'
import { cap, DomainIcon, HandCard, Mark, Md, PlayCard, Track } from './marks'
import { ArmorSlot, Features, WeaponSlot } from './Sheet'
import { href, updateCharacter } from './store'

export type ExampleGroup = { group: string; items: string[] }

const STEP_LABEL: Record<Step, string> = {
  class: 'Class',
  heritage: 'Heritage',
  traits: 'Traits',
  gear: 'Gear',
  experiences: 'Experiences',
  cards: 'Domain cards',
  story: 'Story',
}

export const TRAIT_VERBS: Record<Trait, string> = {
  agility: 'Sprint, Leap, Maneuver',
  strength: 'Lift, Smash, Grapple',
  finesse: 'Control, Hide, Tinker',
  instinct: 'Perceive, Sense, Navigate',
  presence: 'Charm, Perform, Deceive',
  knowledge: 'Recall, Analyze, Comprehend',
}

type Set = (change: (c: Character) => Character) => void
type StepProps = { c: Character; d: Derived; set: Set }

function summary(step: Step, c: Character, d: Derived): string {
  switch (step) {
    case 'class':
      return [d.cls?.name, d.subclass?.name].filter(Boolean).join(' · ')
    case 'heritage':
      return [d.ancestryName, d.community?.name].filter(Boolean).join(' · ')
    case 'traits': {
      const left = traitsLeft(c).length
      if (left === TRAIT_POOL.length) return ''
      if (left) return `${left} left to assign`
      return TRAITS.filter((t) => (c.traits[t] ?? 0) > 0)
        .sort((a, b) => (c.traits[b] ?? 0) - (c.traits[a] ?? 0))
        .map((t) => `${signed(c.traits[t] ?? 0)} ${cap(t).slice(0, 3)}`)
        .join(' ')
    }
    case 'gear':
      return [d.primary?.name, d.secondary?.name, d.armor?.name].filter(Boolean).join(', ')
    case 'experiences':
      return d.experiences.map((e) => e.name).join(', ')
    case 'cards':
      return [...d.loadout, ...d.vault].map((k) => k.name).join(', ')
    case 'story': {
      const n = [...c.background, ...c.connections].filter((a) => (a ?? '').trim()).length
      return n ? `${n} answered` : 'Optional'
    }
  }
}

export default function Builder({
  c,
  step: rawStep,
  examples,
}: {
  c: Character
  step: string | undefined
  examples: ExampleGroup[]
}) {
  const d = derive(c)
  const done = progress(c)
  const step: Step = STEPS.find((s) => s === rawStep) ?? 'class'
  const set: Set = (change) => updateCharacter(c.id, change)
  const at = STEPS.indexOf(step)
  const prev = STEPS[at - 1]
  const next = STEPS[at + 1]
  const props = { c, d, set }
  // On a phone the rail is a strip that scrolls sideways: keep the current step in view.
  const rail = useRef<HTMLElement>(null)
  useEffect(() => {
    rail.current
      ?.querySelector('[aria-current]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [step])

  return (
    <div className="bld">
      <div className="bld-top">
        <div className="ident">
          <a className="back" href={href.roster} aria-label="All characters">
            ‹
          </a>
          <input
            className="ident-name"
            value={c.name}
            placeholder="Character name"
            aria-label="Character name"
            onChange={(e) => set((x) => ({ ...x, name: e.target.value }))}
          />
          <input
            className="ident-pronouns"
            value={c.pronouns}
            placeholder="Pronouns"
            aria-label="Pronouns"
            onChange={(e) => set((x) => ({ ...x, pronouns: e.target.value }))}
          />
          <span className="ident-progress">
            {stepsDone(c)} of {REQUIRED_STEPS.length} steps
          </span>
          <a className="btn" href={href.sheet(c.id)}>
            Open sheet
          </a>
        </div>
        <VitalsBar d={d} />
      </div>

      <div className="bld-body">
        <nav className="rail" aria-label="Creation steps" ref={rail}>
          {STEPS.map((s, i) => (
            <a
              key={s}
              href={href.build(c.id, s)}
              className="rail-step"
              aria-current={s === step ? 'step' : undefined}
            >
              <Mark kind="hope" on={done[s]} />
              <span className="rail-text">
                <span className="rail-label">
                  <span className="rail-n">{i + 1}</span>
                  {STEP_LABEL[s]}
                </span>
                <span className="rail-sum">{summary(s, c, d) || '—'}</span>
              </span>
            </a>
          ))}
        </nav>

        <section className="step" aria-label={STEP_LABEL[step]}>
          {step === 'class' && <ClassStep {...props} />}
          {step === 'heritage' && <HeritageStep {...props} />}
          {step === 'traits' && <TraitsStep {...props} />}
          {step === 'gear' && <GearStep {...props} />}
          {step === 'experiences' && <ExperiencesStep {...props} examples={examples} />}
          {step === 'cards' && <CardsStep {...props} />}
          {step === 'story' && <StoryStep {...props} />}
          <div className="step-nav">
            {prev ? (
              <a className="btn ghost" href={href.build(c.id, prev)}>
                ‹ {STEP_LABEL[prev]}
              </a>
            ) : (
              <span />
            )}
            {next ? (
              <a className="btn" href={href.build(c.id, next)}>
                {STEP_LABEL[next]} ›
              </a>
            ) : (
              <a className="btn" href={href.sheet(c.id)}>
                Open sheet ›
              </a>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

/** The numbers the choices so far add up to. Read-only here; the sheet has the live ones. */
function VitalsBar({ d }: { d: Derived }) {
  const cell = (label: string, value: ReactNode, title?: string) => (
    <div className="vcell" title={title}>
      <span className="stat-label">{label}</span>
      <span className="vnum">{value}</span>
    </div>
  )
  return (
    <div className="vitals-bar">
      {cell('Evasion', d.evasion?.value ?? '–')}
      {cell('Armor', d.armor || !d.unarmored ? d.armorScore.value : d.armorScore.value || '–')}
      {cell('Major', d.cls ? d.major.value : '–')}
      {cell('Severe', d.cls ? d.severe.value : '–')}
      <div className="vcell">
        <span className="stat-label">Hit Points</span>
        <Track kind="hp" label="Hit Points" value={0} max={d.hp?.value ?? 0} />
        {!d.hp && <span className="vnum">–</span>}
      </div>
      <div className="vcell">
        <span className="stat-label">Stress</span>
        <Track kind="stress" label="Stress" value={0} max={d.stress.value} />
      </div>
      <div className="vcell hide-narrow">
        <span className="stat-label">Hope</span>
        <Track kind="hope" label="Hope" value={2} max={6} />
      </div>
      {d.cls && (
        <div className="vcell vdomains">
          <span className="stat-label">Domains</span>
          <span>
            {d.cls.domains.map((x) => (
              <DomainIcon key={x} domain={x} />
            ))}
          </span>
        </div>
      )}
    </div>
  )
}

function StepHead({
  title,
  rule,
  children,
}: {
  title: string
  rule: string
  children?: ReactNode
}) {
  return (
    <header className="step-head">
      <h1>{title}</h1>
      <p>{rule}</p>
      {children}
    </header>
  )
}

function FeatureList({ features }: { features: { name: string; text: string }[] }) {
  return (
    <>
      {features.map((f) => (
        <div className="feat" key={f.name}>
          <b>{f.name}.</b> <Md text={f.text} />
        </div>
      ))}
    </>
  )
}

/* ---- 1 Class ---- */

function ClassStep({ c, d, set }: StepProps) {
  const [asking, setAsking] = useState<string | null>(null)
  const cls = d.cls
  const subs = SUBCLASSES.filter((s) => s.class === cls?.slug)
  return (
    <>
      <StepHead
        title="Class and subclass"
        rule="Your class sets your domains, starting Evasion and Hit Points. Then take one of its two subclasses."
      />
      {c.levels.length > 0 && (
        <p className="notice inline" role="status">
          {asking
            ? `Choose ${CLASSES.find((k) => k.slug === asking)?.name} again to confirm: every level above 1 and its cards will be lost.`
            : `This character is level ${d.level}. Choosing a different class takes them back to level 1.`}
        </p>
      )}
      <div className="tiles-pick">
        {CLASSES.map((k) => (
          <button
            key={k.slug}
            type="button"
            className="tile"
            aria-pressed={c.class === k.slug}
            onClick={() => {
              if (c.levels.length > 0 && c.class !== k.slug && asking !== k.slug)
                return setAsking(k.slug)
              setAsking(null)
              set((x) => setClass(x, k.slug))
            }}
          >
            <span className="tile-name">{k.name}</span>
            <span className="tile-meta">
              {k.domains.map((x) => (
                <DomainIcon key={x} domain={x} />
              ))}
              <span>
                {k.startingEvasion} Eva · {k.startingHitPoints} HP
              </span>
            </span>
          </button>
        ))}
      </div>
      {cls && (
        <div className="class-cols">
          <PlayCard
            color={`var(--domain-${cls.domains[0]})`}
            color2={`var(--domain-${cls.domains[1] ?? cls.domains[0]})`}
            icons={cls.domains}
            name={cls.name}
            href={`/classes/${cls.slug}/`}
            type={`Class · ${cls.domains.map(cap).join(' and ')}`}
            badge={`${cls.startingEvasion} Eva · ${cls.startingHitPoints} HP`}
            badgeTitle="Starting Evasion and Hit Points"
            page={cls.source.page}
          >
            <div className="hopebox">
              <span className="hopebox-label">
                <Mark kind="hope" on /> Hope feature
              </span>
              <FeatureList features={[cls.hopeFeature]} />
            </div>
            <Features list={cls.classFeatures} />
          </PlayCard>
          {subs.map((s) => (
            <PlayCard
              key={s.slug}
              color={`var(--domain-${cls.domains[0]})`}
              color2={`var(--domain-${cls.domains[1] ?? cls.domains[0]})`}
              banner={{ label: 'Stage', value: 'I' }}
              name={s.name}
              href={`/subclasses/${s.slug}/`}
              type="Subclass · Foundation"
              badge={s.spellcastTrait ? `Spellcast ${cap(s.spellcastTrait)}` : undefined}
              badgeTitle="Spellcast trait"
              page={s.source.page}
              on={c.subclass === s.slug}
              foot={
                <button
                  type="button"
                  className={c.subclass === s.slug ? 'mini on' : 'mini'}
                  aria-pressed={c.subclass === s.slug}
                  onClick={() => set((x) => ({ ...x, subclass: s.slug }))}
                >
                  {c.subclass === s.slug ? 'Chosen ✓' : 'Choose'}
                </button>
              }
            >
              <p className="flavour">{s.description}</p>
              <Features list={s.foundation} />
            </PlayCard>
          ))}
        </div>
      )}
    </>
  )
}

/* ---- 2 Heritage ---- */

function HeritageStep({ c, set }: StepProps) {
  const firstOf = c.ancestry
  const secondOf = c.ancestry2 ?? c.ancestry
  const norm = (first: string | null, second: string | null) => ({
    ancestry: first,
    ancestry2: second === first ? null : second,
  })
  return (
    <>
      <StepHead
        title="Heritage"
        rule="One ancestry and one community. For a Mixed Ancestry, take the first feature of one ancestry and the second feature of another."
      />
      <div className="two-col">
        <div>
          <h2 className="col-head">Ancestry</h2>
          <ul className="rows">
            {ANCESTRIES.map((a) => {
              const [f1, f2] = a.features
              const has1 = firstOf === a.slug
              const has2 = secondOf === a.slug
              return (
                <li key={a.slug} className={has1 || has2 ? 'on' : undefined}>
                  <div className="row-line">
                    <button
                      type="button"
                      className="row-name"
                      aria-pressed={has1 && has2}
                      onClick={() => set((x) => ({ ...x, ...norm(a.slug, a.slug) }))}
                    >
                      {a.name}
                    </button>
                    <button
                      type="button"
                      className="fchip"
                      aria-pressed={has1}
                      title={`First feature. ${f1?.text ?? ''}`}
                      onClick={() =>
                        set((x) => ({ ...x, ...norm(a.slug, x.ancestry2 ?? x.ancestry) }))
                      }
                    >
                      <i>1</i>
                      {f1?.name}
                    </button>
                    <button
                      type="button"
                      className="fchip"
                      aria-pressed={has2}
                      title={`Second feature. ${f2?.text ?? ''}`}
                      onClick={() => set((x) => ({ ...x, ...norm(x.ancestry ?? a.slug, a.slug) }))}
                    >
                      <i>2</i>
                      {f2?.name}
                    </button>
                  </div>
                  {(has1 || has2) && (
                    <div className="row-more">
                      <FeatureList
                        features={a.features.filter((_, i) => (i === 0 ? has1 : has2))}
                      />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
        <div>
          <h2 className="col-head">Community</h2>
          <ul className="rows">
            {COMMUNITIES.map((k) => {
              const on = c.community === k.slug
              return (
                <li key={k.slug} className={on ? 'on' : undefined}>
                  <div className="row-line">
                    <button
                      type="button"
                      className="row-name"
                      aria-pressed={on}
                      onClick={() => set((x) => ({ ...x, community: k.slug }))}
                    >
                      {k.name}
                    </button>
                    <span className="row-feat">{k.features.map((f) => f.name).join(', ')}</span>
                    <span className="row-aside">{k.adjectives.slice(0, 3).join(', ')}</span>
                  </div>
                  {on && (
                    <div className="row-more">
                      <FeatureList features={k.features} />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      </div>
    </>
  )
}

/* ---- 3 Traits ---- */

const TRAIT_VALUES = [2, 1, 0, -1]

function TraitsStep({ c, d, set }: StepProps) {
  const left = traitsLeft(c)
  // A pool token is spent once its value is assigned; repeats are spent last to first.
  const remaining = [...left]
  const pool = TRAIT_POOL.map((v) => {
    const i = remaining.indexOf(v)
    if (i >= 0) remaining.splice(i, 1)
    return { v, open: i >= 0 }
  })
  const tags = (t: Trait) =>
    [
      d.spellcastTrait === t && 'Spellcast',
      d.primary?.trait === t && d.primary.name,
      d.secondary?.trait === t && d.secondary.name,
    ].filter((x): x is string => !!x)
  return (
    <>
      <StepHead
        title="Traits"
        rule="Assign +2, +1, +1, +0, +0 and −1, one to each trait. Picking a value another trait holds swaps the two."
      >
        <p
          className="pool"
          role="img"
          aria-label={`Left to assign: ${left.map(signed).join(', ') || 'none'}`}
        >
          {pool.map((token, i) => (
            <span key={i} className={token.open ? 'token' : 'token spent'}>
              {signed(token.v)}
            </span>
          ))}
          <span className="pool-note">{left.length ? `${left.length} left` : 'All assigned'}</span>
        </p>
      </StepHead>
      <div className="trait-grid">
        {TRAITS.map((t) => (
          <div key={t} className={`trait-pick${c.traits[t] === null ? '' : ' set'}`}>
            <span className="trait-name">{cap(t)}</span>
            <span className="trait-val">
              {c.traits[t] === null ? (
                '·'
              ) : (
                <>
                  <small>{signed(c.traits[t] ?? 0).slice(0, 1)}</small>
                  {signed(c.traits[t] ?? 0).slice(1)}
                </>
              )}
            </span>
            <span className="trait-verbs">{TRAIT_VERBS[t]}</span>
            {/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row here */}
            <span className="seg" role="group" aria-label={`${cap(t)} modifier`}>
              {TRAIT_VALUES.map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={c.traits[t] === v}
                  className={left.includes(v) || c.traits[t] === v ? undefined : 'held'}
                  onClick={() => set((x) => setTrait(x, t, v))}
                >
                  {signed(v)}
                </button>
              ))}
            </span>
            <span className="trait-tags">
              {tags(t).map((x) => (
                <span key={x} className="type">
                  {x}
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
    </>
  )
}

/* ---- 4 Gear ---- */

const TRAIT_ABBR = (t: string) => (t === 'spellcast' ? 'Spell' : cap(t).slice(0, 3))
const RANGE_ABBR: Record<string, string> = {
  Melee: 'Melee',
  'Very Close': 'V. Close',
  Close: 'Close',
  Far: 'Far',
  'Very Far': 'V. Far',
}
const TYPE_ABBR: Record<string, string> = {
  physical: 'phy',
  magic: 'mag',
  'physical or magic': 'phy/mag',
}

function Facets<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: readonly (readonly [T, string])[]
  value: T | null
  onChange: (v: T | null) => void
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot sit inline in the toolbar
    <span className="facets" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          className="facet"
          aria-pressed={value === v}
          onClick={() => onChange(value === v ? null : v)}
        >
          {text}
        </button>
      ))}
    </span>
  )
}

function WeaponTable({
  weapons,
  selected,
  onPick,
  extra,
}: {
  weapons: Weapon[]
  selected: string | null
  onPick: (slug: string) => void
  extra?: ReactNode
}) {
  return (
    <div className="table-wrap">
      <table className="list pick">
        <thead>
          <tr>
            <th>Weapon</th>
            <th>Trait</th>
            <th>Range</th>
            <th>Damage</th>
            <th>Feature</th>
          </tr>
        </thead>
        <tbody>
          {extra}
          {weapons.map((w) => (
            <tr key={w.slug} className={selected === w.slug ? 'on' : undefined}>
              <td className="name">
                <button
                  type="button"
                  aria-pressed={selected === w.slug}
                  onClick={() => onPick(w.slug)}
                >
                  {w.name}
                </button>
                {w.burden === 'Two-Handed' && <span className="hands">2H</span>}
              </td>
              <td>{TRAIT_ABBR(w.trait)}</td>
              <td className="nowrap">{RANGE_ABBR[w.range]}</td>
              <td className="nowrap">
                {w.damage.dice} <span className="muted">{TYPE_ABBR[w.damage.type]}</span>
              </td>
              <td className="feat-cell" title={w.feature?.text}>
                {w.feature && (
                  <>
                    <b>{w.feature.name}.</b> {w.feature.text}
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const TRAIT_FACETS = [
  ['agility', 'Agi'],
  ['strength', 'Str'],
  ['finesse', 'Fin'],
  ['instinct', 'Ins'],
  ['presence', 'Pre'],
  ['knowledge', 'Kno'],
] as const
const TYPE_FACETS = [
  ['physical', 'Physical'],
  ['magic', 'Magic'],
] as const
const HAND_FACETS = [
  ['One-Handed', 'One-handed'],
  ['Two-Handed', 'Two-handed'],
] as const

function GearStep({ c, d, set }: StepProps) {
  const [trait, setTraitFilter] = useState<Trait | null>(null)
  const [type, setType] = useState<'physical' | 'magic' | null>(null)
  const [hands, setHands] = useState<'One-Handed' | 'Two-Handed' | null>(null)
  const shown = (w: Weapon) =>
    w.slug === c.primary ||
    w.slug === c.secondary ||
    ((!trait || w.trait === trait) &&
      (!type || w.damage.type.includes(type)) &&
      (!hands || w.burden === hands))
  const usable = WEAPONS.filter((w) => w.tier <= d.tier)
  const primaries = usable.filter((w) => w.slot === 'primary' && shown(w))
  const secondaries = usable.filter((w) => w.slot === 'secondary' && shown(w))
  const twoHanded = find.weapon(c.primary)?.burden === 'Two-Handed'
  const noOffhand = twoHanded || c.primary === UNARMED
  const items = classItems(d.cls)
  const brawler = d.cls?.slug === 'brawler'
  // Slotted cards sit in Shortform, as on the sheet; these are the ones opened here.
  const [full, setFull] = useState<string[]>([])
  const flip = (k: string) => setFull((f) => (f.includes(k) ? f.filter((x) => x !== k) : [...f, k]))

  return (
    <>
      <StepHead
        title="Starting gear"
        rule="A two-handed primary weapon, or a one-handed primary and a secondary. One set of armor, one potion and one class item."
      >
        <div className="toolbar">
          <Facets label="Trait" options={TRAIT_FACETS} value={trait} onChange={setTraitFilter} />
          <Facets label="Damage type" options={TYPE_FACETS} value={type} onChange={setType} />
          <Facets label="Hands" options={HAND_FACETS} value={hands} onChange={setHands} />
        </div>
      </StepHead>
      <div className="gear-slots">
        <WeaponSlot
          slot="Primary"
          w={d.primary}
          d={d}
          shut={!full.includes('primary')}
          fold={() => flip('primary')}
          empty="Choose a primary weapon below"
        />
        <WeaponSlot
          slot="Secondary"
          w={d.secondary}
          d={d}
          shut={!full.includes('secondary')}
          fold={() => flip('secondary')}
          empty={twoHanded ? `${d.primary?.name} takes both hands` : 'Optional'}
        />
        <ArmorSlot d={d} shut={!full.includes('armor')} fold={() => flip('armor')} />
      </div>
      <div className="gear-cols">
        <div>
          <h2 className="col-head">
            Primary weapon <small>{primaries.length}</small>
          </h2>
          <WeaponTable
            weapons={primaries}
            selected={c.primary}
            onPick={(slug) => set((x) => setPrimary(x, x.primary === slug ? null : slug))}
            extra={
              brawler && (
                <tr className={c.primary === UNARMED ? 'on' : undefined}>
                  <td className="name">
                    <button
                      type="button"
                      aria-pressed={c.primary === UNARMED}
                      onClick={() =>
                        set((x) => setPrimary(x, x.primary === UNARMED ? null : UNARMED))
                      }
                    >
                      Brawler’s Strike
                    </button>
                  </td>
                  <td>Any</td>
                  <td>Melee</td>
                  <td className="nowrap">
                    d8+d6 <span className="muted">phy</span>
                  </td>
                  <td className="feat-cell">
                    <b>I Am the Weapon.</b> No Active Weapons; +1 to Evasion.
                  </td>
                </tr>
              )
            }
          />
        </div>
        <div>
          <h2 className="col-head">
            Secondary weapon{' '}
            <small>{noOffhand ? 'Both hands are taken by your primary' : 'Optional'}</small>
          </h2>
          <div className={noOffhand ? 'disabled' : undefined}>
            <WeaponTable
              weapons={secondaries}
              selected={c.secondary}
              onPick={(slug) =>
                noOffhand || set((x) => ({ ...x, secondary: x.secondary === slug ? null : slug }))
              }
            />
          </div>

          <h2 className="col-head">Armor</h2>
          <div className="table-wrap">
            <table className="list pick armor">
              <thead>
                <tr>
                  <th>Armor</th>
                  <th title="Base Major / Severe thresholds">Thresholds</th>
                  <th>Score</th>
                  <th>Feature</th>
                </tr>
              </thead>
              <tbody>
                {ARMOR.filter((a) => a.tier <= d.tier).map((a) => (
                  <tr key={a.slug} className={c.armor === a.slug ? 'on' : undefined}>
                    <td className="name">
                      <button
                        type="button"
                        aria-pressed={c.armor === a.slug}
                        onClick={() => set((x) => ({ ...x, armor: a.slug }))}
                      >
                        {a.name}
                      </button>
                    </td>
                    <td className="nowrap">
                      {a.thresholds.major} / {a.thresholds.severe}
                    </td>
                    <td>{a.baseScore}</td>
                    <td className="feat-cell" title={a.feature?.text}>
                      {a.feature && (
                        <>
                          <b>{a.feature.name}.</b> {a.feature.text}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
                <tr className={c.armor === UNARMORED ? 'on' : undefined}>
                  <td className="name">
                    <button
                      type="button"
                      aria-pressed={c.armor === UNARMORED}
                      onClick={() => set((x) => ({ ...x, armor: UNARMORED }))}
                    >
                      Unarmored
                    </button>
                  </td>
                  <td className="nowrap">Level / 2 × level</td>
                  <td>0</td>
                  <td className="feat-cell" />
                </tr>
              </tbody>
            </table>
          </div>

          <h2 className="col-head">
            Inventory{' '}
            <small>A torch, 50 feet of rope, basic supplies and a handful of gold, plus:</small>
          </h2>
          <div className="choice-line">
            <span className="stat-label">Potion</span>
            {(Object.keys(POTIONS) as Potion[]).map((p) => (
              <button
                key={p}
                type="button"
                className="facet"
                aria-pressed={c.potion === p}
                onClick={() => set((x) => ({ ...x, potion: p }))}
              >
                {POTIONS[p]}
              </button>
            ))}
          </div>
          <div className="choice-line">
            <span className="stat-label">Class item</span>
            {items.length === 0 && <span className="muted">Choose a class first.</span>}
            {items.map((item, i) => (
              <button
                key={item}
                type="button"
                className="facet"
                aria-pressed={c.classItem === i}
                onClick={() => set((x) => ({ ...x, classItem: i }))}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}

/* ---- 5 Experiences ---- */

function ExperiencesStep({ c, d, set, examples }: StepProps & { examples: ExampleGroup[] }) {
  const [active, setActive] = useState(0)
  const clank = d.ancestryFeatures.some((f) => f.name === 'Purposeful Design')
  const write = (i: number, text: string) =>
    set((x) => {
      const experiences: [string, string] = [...x.experiences]
      experiences[i] = text
      return { ...x, experiences }
    })
  const fill = (text: string) => {
    const target = c.experiences[active]?.trim()
      ? c.experiences.findIndex((e) => !e.trim())
      : active
    const i = target < 0 ? active : target
    write(i, text)
    setActive(i === 0 && !c.experiences[1]?.trim() ? 1 : i)
  }
  return (
    <>
      <StepHead
        title="Experiences"
        rule="Two words or phrases for what your character has lived through, each at +2. Spend a Hope to add one to a roll it fits."
      />
      <div className="exp-inputs">
        {[0, 1].map((i) => (
          <label key={i} className={`exp-input${active === i ? ' active' : ''}`}>
            <span className="exp-mod">
              {signed(2 + (clank && c.boostedExperience === i ? 1 : 0))}
            </span>
            <input
              value={c.experiences[i] ?? ''}
              placeholder={i === 0 ? 'First Experience' : 'Second Experience'}
              aria-label={i === 0 ? 'First Experience' : 'Second Experience'}
              maxLength={60}
              onFocus={() => setActive(i)}
              onChange={(e) => write(i, e.target.value)}
            />
            {clank && (
              <button
                type="button"
                className="facet"
                aria-pressed={c.boostedExperience === i}
                title="Clank, Purposeful Design: one Experience gains a permanent +1"
                onClick={() => set((x) => ({ ...x, boostedExperience: i }))}
              >
                +1 Purposeful Design
              </button>
            )}
          </label>
        ))}
      </div>
      <h2 className="col-head">
        Examples from the SRD <small>Click one to use it, then make it yours</small>
      </h2>
      <dl className="examples">
        {examples.map((g) => (
          <div key={g.group}>
            <dt>{g.group}</dt>
            <dd>
              {g.items.map((item) => (
                <button key={item} type="button" className="example" onClick={() => fill(item)}>
                  {item}
                </button>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </>
  )
}

/* ---- 6 Domain cards ---- */

function CardsStep({ c, d, set }: StepProps) {
  const fromLevels = c.levels.flatMap((l) => [l.card, ...l.advancements.map((a) => a.card)])
  if (!d.cls)
    return (
      <>
        <StepHead title="Domain cards" rule="Two level 1 cards from your class’s two domains." />
        <p className="empty-note">
          Choose a <a href={href.build(c.id, 'class')}>class</a> first: it decides which domains you
          draw from.
        </p>
      </>
    )
  return (
    <>
      <StepHead
        title="Domain cards"
        rule="Two level 1 cards from your class’s domains: one from each, or both from one."
      >
        <p className="pool">
          <Track kind="dot" label="Cards chosen" value={c.cards.length} max={START_CARDS} />
          <span className="pool-note">
            {c.cards.length} of {START_CARDS} chosen
          </span>
        </p>
      </StepHead>
      {d.cls.domains.map((domain) => (
        <div key={domain} className="card-row">
          <h2 className="col-head">
            <DomainIcon domain={domain} /> {cap(domain)}
          </h2>
          <div className="card-picks">
            {DOMAIN_CARDS.filter((k) => k.domain === domain && k.level === 1).map((k) => {
              const later = fromLevels.includes(k.slug)
              return (
                <HandCard key={k.slug} card={k} on={later || c.cards.includes(k.slug)}>
                  {later ? (
                    <span className="hint">Taken when levelling up</span>
                  ) : (
                    <button
                      type="button"
                      className="mini"
                      aria-pressed={c.cards.includes(k.slug)}
                      onClick={() => set((x) => toggleCard(x, k.slug))}
                    >
                      {c.cards.includes(k.slug) ? 'Chosen ✓' : 'Choose'}
                    </button>
                  )}
                </HandCard>
              )
            })}
          </div>
        </div>
      ))}
    </>
  )
}

/* ---- 7 Story ---- */

function StoryStep({ c, d, set }: StepProps) {
  const cls = d.cls
  const answer = (key: 'background' | 'connections', i: number, text: string) =>
    set((x) => {
      const list = [...x[key]]
      list[i] = text
      return { ...x, [key]: Array.from(list, (a) => a ?? '') }
    })
  const column = (key: 'background' | 'connections', title: string, questions: string[]) => (
    <div>
      <h2 className="col-head">{title}</h2>
      {questions.map((q, i) => (
        <label key={q} className="question">
          <span>{q}</span>
          <textarea
            rows={2}
            value={c[key][i] ?? ''}
            onChange={(e) => answer(key, i, e.target.value)}
          />
        </label>
      ))}
    </div>
  )
  return (
    <>
      <StepHead
        title="Story"
        rule="Background questions and connections have no mechanical effect. Answer them now, at the table, or not at all."
      />
      {cls ? (
        <div className="two-col">
          {column('background', 'Background', cls.backgroundQuestions)}
          {column('connections', 'Connections', cls.connections)}
        </div>
      ) : (
        <p className="empty-note">
          Choose a <a href={href.build(c.id, 'class')}>class</a> first: each class asks its own
          questions.
        </p>
      )}
    </>
  )
}
