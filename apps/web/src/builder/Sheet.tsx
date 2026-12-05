/**
 * The character sheet for play. What changes every few minutes (damage, Hit
 * Points, Stress, Armor Slots, Hope) sits in one band at the top and is marked
 * with a click; what is read (traits, weapons, features, cards) sits below in
 * columns on a wide screen and behind tabs on a narrow one.
 */
import { type ReactNode, useState } from 'react'
import { TRAIT_VERBS } from './Builder'
import {
  type Character,
  type Derived,
  derive,
  explain,
  MAX_HOPE,
  MAX_LOADOUT,
  type Play,
  REQUIRED_STEPS,
  type SheetWeapon,
  signed,
  stepsDone,
  TRAITS,
} from './character'
import type { DomainCard } from './data'
import { cap, DomainIcon, Md, Shield, Track } from './marks'
import { href, updateCharacter } from './store'

const TABS = [
  ['gear', 'Gear'],
  ['features', 'Features'],
  ['cards', 'Cards'],
  ['story', 'Story'],
] as const
type Tab = (typeof TABS)[number][0]

const GOLD = [
  ['handfuls', 'Handfuls', 9],
  ['bags', 'Bags', 9],
  ['chest', 'Chest', 1],
] as const

export default function Sheet({ c }: { c: Character }) {
  const d = derive(c)
  const [tab, setTab] = useState<Tab>('gear')
  const play = (patch: Partial<Play>) =>
    updateCharacter(c.id, (x) => ({ ...x, play: { ...x.play, ...patch } }))
  const hpMax = d.hp?.value ?? 0
  const done = stepsDone(c)
  const line1 = [`Level ${c.level}`, d.cls?.name, d.subclass?.name].filter(Boolean).join(' · ')
  const line2 = [d.ancestryName, d.community?.name].filter(Boolean).join(' · ')

  return (
    <div className="sheet" data-tab={tab}>
      <header className="sheet-ident">
        <a className="back" href={href.roster} aria-label="All characters">
          ‹
        </a>
        <div className="sheet-name">
          <h1>{c.name || 'Unnamed'}</h1>
          {c.pronouns && <span className="pronouns">{c.pronouns}</span>}
        </div>
        <p className="sheet-lines">
          <span>{line1}</span>
          {line2 && <span>{line2}</span>}
        </p>
        {d.cls && (
          <span className="sheet-domains">
            {d.cls.domains.map((x) => (
              <a key={x} href={`/domains/${x}/`} className="domain-pill">
                <DomainIcon domain={x} />
                {cap(x)}
              </a>
            ))}
          </span>
        )}
        <a className="btn on-plum" href={href.build(c.id)}>
          Edit
        </a>
      </header>

      {done < REQUIRED_STEPS.length && (
        <p className="notice">
          This character is not finished: {done} of {REQUIRED_STEPS.length} steps done.{' '}
          <a href={href.build(c.id)}>Keep building</a>
        </p>
      )}

      <section className="vitals" aria-label="Vitals">
        <div className="v-defence">
          <Shield label="Evasion" stat={d.evasion} />
          <Shield label="Armor" stat={d.armorScore} />
          <div className="v-armor-slots">
            <span className="stat-label">
              Armor Slots{' '}
              <b>
                {c.play.armor}/{d.armorScore.value}
              </b>
            </span>
            {d.armorScore.value ? (
              <Track
                kind="armor"
                label="Armor Slots"
                value={c.play.armor}
                max={d.armorScore.value}
                onChange={(armor) => play({ armor })}
              />
            ) : (
              <span className="muted">No armor</span>
            )}
          </div>
        </div>

        <div className="v-damage">
          <div className="thresholds" title="Click the damage you took to mark its Hit Points">
            <button
              type="button"
              className="th-band"
              onClick={() => play({ hp: Math.min(hpMax, c.play.hp + 1) })}
            >
              <b>Minor</b>
              <span>mark 1</span>
            </button>
            <span className="th-num" title={explain(d.major)}>
              {d.major.value}
            </span>
            <button
              type="button"
              className="th-band"
              onClick={() => play({ hp: Math.min(hpMax, c.play.hp + 2) })}
            >
              <b>Major</b>
              <span>mark 2</span>
            </button>
            <span className="th-num" title={explain(d.severe)}>
              {d.severe.value}
            </span>
            <button
              type="button"
              className="th-band"
              onClick={() => play({ hp: Math.min(hpMax, c.play.hp + 3) })}
            >
              <b>Severe</b>
              <span>mark 3</span>
            </button>
          </div>
          <div className="v-tracks">
            <div className="v-track" title={d.hp ? explain(d.hp) : undefined}>
              <span className="stat-label">
                Hit Points{' '}
                <b>
                  {c.play.hp}/{hpMax}
                </b>
              </span>
              <Track
                kind="hp"
                label="Hit Points"
                value={c.play.hp}
                max={hpMax}
                onChange={(hp) => play({ hp })}
              />
            </div>
            <div className="v-track" title={explain(d.stress)}>
              <span className="stat-label">
                Stress{' '}
                <b>
                  {c.play.stress}/{d.stress.value}
                </b>
              </span>
              <Track
                kind="stress"
                label="Stress"
                value={c.play.stress}
                max={d.stress.value}
                onChange={(stress) => play({ stress })}
              />
            </div>
          </div>
        </div>

        <div className="v-hope">
          <div className="v-hope-head">
            <span className="stat-label">
              Hope{' '}
              <b>
                {c.play.hope}/{MAX_HOPE}
              </b>
            </span>
            <Track
              kind="hope"
              label="Hope"
              value={c.play.hope}
              max={MAX_HOPE}
              onChange={(hope) => play({ hope })}
            />
          </div>
          {d.cls && (
            <div className="feat">
              <b>{d.cls.hopeFeature.name}.</b> <Md text={d.cls.hopeFeature.text} inline />
            </div>
          )}
        </div>
      </section>

      <section className="traits-band" aria-label="Traits">
        {TRAITS.map((t) => {
          const s = d.traits[t]
          return (
            <div key={t} className="trait" title={s ? explain(s) : TRAIT_VERBS[t]}>
              <span className="trait-val">{s ? signed(s.value) : '–'}</span>
              <span className="trait-name">
                <span className="trait-long">{cap(t)}</span>
                <span className="trait-short">{cap(t).slice(0, 3)}</span>
                {d.spellcastTrait === t && <abbr title="Spellcast trait">✦</abbr>}
              </span>
              <span className="trait-verbs">{TRAIT_VERBS[t]}</span>
            </div>
          )
        })}
        <div className="band-cell">
          <span className="stat-label">Proficiency</span>
          <Track kind="dot" label="Proficiency" value={d.proficiency} max={6} />
        </div>
        <div className="band-cell band-exp">
          <span className="stat-label">Experiences</span>
          {d.experiences.length ? (
            d.experiences.map((e) => (
              <span key={e.name} className="exp">
                <b>{signed(e.value)}</b> {e.name}
              </span>
            ))
          ) : (
            <span className="muted">None yet</span>
          )}
        </div>
      </section>

      <div className="sheet-tabs" role="tablist" aria-label="Sheet sections">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="sheet-cols">
        <section className="pane" data-pane="gear">
          <Panel label="Active weapons">
            <WeaponLine slot="Primary" w={d.primary} d={d} />
            <WeaponLine slot="Secondary" w={d.secondary} d={d} />
          </Panel>
          <Panel label="Active armor">
            {d.armor ? (
              <div className="gear-line">
                <div className="gear-top">
                  <a href={`/armor/${d.armor.slug}/`}>{d.armor.name}</a>
                  <span className="gear-stats">
                    Base {d.armor.thresholds.major} / {d.armor.thresholds.severe} · Score{' '}
                    {d.armor.baseScore}
                  </span>
                </div>
                {d.armor.feature && (
                  <p className="gear-feat">
                    <b>{d.armor.feature.name}.</b> {d.armor.feature.text}
                  </p>
                )}
              </div>
            ) : (
              <p className="muted">Unarmored: Major is your level, Severe is twice your level.</p>
            )}
          </Panel>
          <Inventory c={c} d={d} play={play} />
        </section>

        <section className="pane" data-pane="features">
          <Panel label="Features">
            <FeatureGroup source={d.cls?.name} features={d.cls?.classFeatures} />
            <FeatureGroup
              source={d.subclass?.name}
              tag="Foundation"
              features={d.subclass?.foundation}
            />
            <FeatureGroup source={d.ancestryName} features={d.ancestryFeatures} />
            <FeatureGroup source={d.community?.name} features={d.community?.features} />
            {!d.cls && !d.ancestryFeatures.length && !d.community && (
              <p className="muted">Features appear here as you choose a class and heritage.</p>
            )}
          </Panel>
        </section>

        <section className="pane" data-pane="cards">
          <Panel
            label={
              <>
                Loadout{' '}
                <span className="count-pill">
                  {d.loadout.length}/{MAX_LOADOUT}
                </span>
              </>
            }
          >
            {d.loadout.map((k) => (
              <CardLine
                key={k.slug}
                card={k}
                action="To vault"
                onMove={() => play({ vault: [...c.play.vault, k.slug] })}
              />
            ))}
            {!d.loadout.length && <p className="muted">No cards in your loadout.</p>}
          </Panel>
          {d.vault.length > 0 && (
            <Panel label="Vault">
              {d.vault.map((k) => (
                <CardLine
                  key={k.slug}
                  card={k}
                  action="To loadout"
                  onMove={() => play({ vault: c.play.vault.filter((s) => s !== k.slug) })}
                />
              ))}
            </Panel>
          )}
        </section>

        <section className="pane" data-pane="story">
          <Panel label="Story and notes">
            <div className="story-cols">
              <Answers
                title="Background"
                questions={d.cls?.backgroundQuestions}
                answers={c.background}
              />
              <Answers title="Connections" questions={d.cls?.connections} answers={c.connections} />
              <label className="notes">
                <span className="stat-label">Notes</span>
                <textarea
                  rows={4}
                  value={c.play.notes}
                  placeholder="Session notes, countdowns, names to remember"
                  onChange={(e) => play({ notes: e.target.value })}
                />
              </label>
            </div>
          </Panel>
        </section>
      </div>

      <p className="compat-mark">Daggerheart™ Compatible. Terms at Daggerheart.com.</p>
    </div>
  )
}

function Panel({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="box panel">
      <div className="box-label">{label}</div>
      <div className="panel-body">{children}</div>
    </div>
  )
}

function WeaponLine({ slot, w, d }: { slot: string; w: SheetWeapon | undefined; d: Derived }) {
  if (!w)
    return (
      <div className="gear-line empty">
        <span className="stat-label">{slot}</span> <span className="muted">None</span>
      </div>
    )
  const trait = TRAITS.find((t) => t === w.trait)
  const spell = w.trait === 'spellcast' ? d.spellcastTrait : undefined
  const rolled = trait ?? spell
  const mod = rolled ? d.traits[rolled] : null
  return (
    <div className="gear-line">
      <div className="gear-top">
        <span className="stat-label">{slot}</span>
        {w.slug ? <a href={`/weapons/${w.slug}/`}>{w.name}</a> : <b>{w.name}</b>}
      </div>
      <div className="attack">
        <span className="attack-cell">
          <i>Attack</i>
          {mod ? signed(mod.value) : ''} {cap(rolled ?? w.trait)}
        </span>
        <span className="attack-cell">
          <i>Range</i>
          {w.range}
        </span>
        <span className="attack-cell">
          <i>Damage</i>
          {w.damage} {w.type === 'physical or magic' ? 'phy/mag' : w.type.slice(0, 3)}
        </span>
        {w.burden && (
          <span className="attack-cell">
            <i>Hands</i>
            {w.burden === 'Two-Handed' ? 'Two' : 'One'}
          </span>
        )}
      </div>
      {w.feature && (
        <p className="gear-feat">
          <b>{w.feature.name}.</b> {w.feature.text}
        </p>
      )}
    </div>
  )
}

function FeatureGroup({
  source,
  tag,
  features,
}: {
  source: string | undefined
  tag?: string
  features: { name: string; text: string }[] | undefined
}) {
  if (!features?.length) return null
  return (
    <div className="fgroup">
      <h3 className="fgroup-head">
        {source}
        {tag && <small>{tag}</small>}
      </h3>
      {features.map((f) => (
        <div key={f.name} className="feat">
          <b>{f.name}.</b> <Md text={f.text} />
        </div>
      ))}
    </div>
  )
}

function CardLine({
  card,
  action,
  onMove,
}: {
  card: DomainCard
  action: string
  onMove: () => void
}) {
  return (
    <article
      className="cardline"
      style={{ '--domain': `var(--domain-${card.domain})` } as React.CSSProperties}
    >
      <header>
        <DomainIcon domain={card.domain} />
        <a href={`/domain-cards/${card.slug}/`}>{card.name}</a>
        <span className="cardline-meta">
          {cap(card.type)} · Lvl {card.level} · Recall {card.recallCost}
        </span>
        <button type="button" className="mini" onClick={onMove}>
          {action}
        </button>
      </header>
      <Md text={card.text} />
    </article>
  )
}

function Inventory({
  c,
  d,
  play,
}: {
  c: Character
  d: Derived
  play: (patch: Partial<Play>) => void
}) {
  const [draft, setDraft] = useState('')
  const starting = d.startingItems.filter((item) => !c.play.spent.includes(item))
  const add = () => {
    const item = draft.trim()
    if (!item) return
    play({ inventory: [...c.play.inventory, item] })
    setDraft('')
  }
  return (
    <Panel label="Inventory and gold">
      <ul className="inv">
        {starting.map((item) => (
          <li key={item}>
            {item}
            <button
              type="button"
              className="x"
              aria-label={`Remove ${item}`}
              onClick={() => play({ spent: [...c.play.spent, item] })}
            >
              ×
            </button>
          </li>
        ))}
        {c.play.inventory.map((item, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: free-text items can repeat
          <li key={`${item}-${i}`}>
            {item}
            <button
              type="button"
              className="x"
              aria-label={`Remove ${item}`}
              onClick={() => play({ inventory: c.play.inventory.filter((_, j) => j !== i) })}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <form
        className="inv-add"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <input
          value={draft}
          placeholder="Add an item"
          aria-label="Add an item"
          maxLength={80}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" className="mini">
          Add
        </button>
      </form>
      <div className="gold">
        {GOLD.map(([key, label, max]) => (
          <div key={key} className="gold-row">
            <span className="stat-label">{label}</span>
            <Track
              kind="coin"
              label={label}
              value={c.play.gold[key]}
              max={max}
              onChange={(n) => play({ gold: { ...c.play.gold, [key]: n } })}
            />
          </div>
        ))}
      </div>
    </Panel>
  )
}

function Answers({
  title,
  questions,
  answers,
}: {
  title: string
  questions: string[] | undefined
  answers: string[]
}) {
  const rows = (questions ?? [])
    .map((q, i) => [q, (answers[i] ?? '').trim()] as const)
    .filter(([, a]) => a)
  return (
    <div className="answers">
      <span className="stat-label">{title}</span>
      {rows.length ? (
        rows.map(([q, a]) => (
          <p key={q}>
            <i>{q}</i> {a}
          </p>
        ))
      ) : (
        <p className="muted">Nothing written yet.</p>
      )}
    </div>
  )
}
