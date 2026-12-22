/**
 * The character sheet for play, laid out as cards, on the shared Kith.town sheet
 * layout: one band with the name, the three pages (Sheet, Story, Log) to the
 * right of it, then the actions. Under it two stat rows: the six traits and
 * Hope, then what you mark in a fight (Evasion, Hit Points with the damage
 * thresholds beside them, Stress, Armor Slots, Undo and Roll).
 *
 * The Sheet page shows everything you play with at once, with no tabs: Hope
 * feature, Experience, conditions and every feature card; the loadout and the
 * vault; weapons, armor, inventory and gold. Each column one stack. Beside them
 * the campaign's rules, and on a seat's sheet in a campaign the Party: the one
 * thing it adds to the player's own. Story (projects, background,
 * connections, notes) and Log (level-ups, this session's rolls) are pages of
 * their own, each a real address. A card here is the same object as on its
 * reference page: same strip, same badges, same link.
 */

import { Button } from 'kithtown/ui/react/button'
import { Sheet as KitSheet } from 'kithtown/ui/react/sheet'
import { SheetColumns } from 'kithtown/ui/react/sheet-columns'
import { StatRow } from 'kithtown/ui/react/stat-row'
import { type ReactNode, useState } from 'react'
import { has, ruleConditions } from '../campaigns/rulesets'
import { Artwork } from './Artwork'
import { contextOf, counterFor } from './abilities'
import { TRAIT_VERBS } from './Builder'
import { describeMarks, summarize } from './changes'
import {
  type Character,
  CONDITIONS,
  derive,
  handsFull,
  MAX_FEED,
  MAX_LEVEL,
  MAX_LOADOUT,
  type Play,
  REQUIRED_STEPS,
  stepsDone,
  TRAITS,
  VAULT_FOR_GOOD
} from './character'
import { DiceTray, type RollAsk } from './Dice'
import { ArmorSlot, Inventory, WeaponSlot } from './Gear'
import { Calc, cap, HandCard, Md, PlayCard, Track, working } from './marks'
import { AllyExperiences, PartyPane } from './PartyPane'
import { Projects } from './ProjectsCard'
import type { Party } from './party'
import { RestDialog, Uses } from './Rest'
import { hasRulesPanel, RulesPanel } from './RulesPanel'
import { DiceButton, useRollLog } from './rollLog'
import { ShareDialog } from './Share'
import { Abilities, Answers, CounterMarks, ECard, ForGood } from './SheetCards'
import { SheetLog } from './SheetLog'
import { signed } from './stats'
import { href, type SheetPage, updateCharacter } from './store'
import { type Toast, UndoToast } from './UndoToast'
import { DamageRail, Stepper } from './Vitals'
import { BeastSlot, CompanionCard } from './Wild'
import { shapeOf } from './wilds'

/** The sheet's pages, the same three on every Kith.town game site. */
const SHEET_PAGES: readonly (readonly [SheetPage, string])[] = [
  ['sheet', 'Sheet'],
  ['story', 'Story'],
  ['log', 'Log']
]

const GOLD = [
  ['handfuls', 'Handfuls', 9, 'handful'],
  ['bags', 'Bags', 9, 'bag'],
  ['chest', 'Chest', 1, 'chest']
] as const

/** A mark. `say` names it ahead of what changed, in the Undo toast's line. */
export type PlayFn = (patch: Partial<Play>, say?: string) => void

/**
 * A seat's sheet inside a campaign (`SeatSheet.tsx`): the campaign's own
 * pieces, slotted into the shared sheet layout rather than stacked above it.
 */
export type AtTable = {
  /** Back to the campaign, where the Builder's ‹ goes back to the roster. */
  back: { href: string; label: string }
  /** Who plays it, a line in the band under the class and heritage. */
  line: ReactNode
  /** Beside Print: the owner's way into the Builder. */
  actions?: ReactNode
  /** Under the band on every page: who may change it, and the GM's suggestions. */
  notice?: ReactNode
}

/** What a mark changes. Undo puts these back and leaves notes and folded cards alone. */
const MARKED = [
  'hp',
  'stress',
  'armor',
  'hope',
  'conditions',
  'vault',
  'gold',
  'inventory',
  'spent',
  'feed',
  'used',
  'shortRests',
  'beastform',
  'beastBase',
  'beastTrait',
  'companionStress',
  'counters',
  'scars',
  'rules',
  'projects'
] as const
type Marks = Pick<Play, (typeof MARKED)[number]>
const marksOf = (p: Play): Marks =>
  Object.fromEntries(MARKED.map(k => [k, p[k]])) as unknown as Marks

/**
 * `readOnly`: someone else's sheet, opened from its shared link. Everything
 * reads as it does for the owner, but nothing can be marked or changed, and
 * the owner's own controls (rest, level up, edit, dice) are not there.
 */
export default function Sheet({
  c,
  readOnly = false,
  party = null,
  page = 'sheet',
  at = p => (p === 'sheet' ? href.sheet(c.id) : href.sheetPage(c.id, p)),
  table = null
}: {
  c: Character
  readOnly?: boolean
  /** The other characters in the campaign this one is assigned to (`party.ts`). */
  party?: Party | null
  /** Which of the sheet's pages this address shows. */
  page?: SheetPage
  /** Each page's address: the Builder's by default, a campaign's for a seat's sheet. */
  at?: (p: SheetPage) => string
  /** A seat's sheet in a campaign: its back link, player, actions and notice. */
  table?: AtTable | null
}) {
  const d = derive(c)
  const rules = hasRulesPanel(c)
  const [undo, setUndo] = useState<Marks | null>(null)
  /** What the dice tray has been asked to roll. */
  const [ask, setAsk] = useState<RollAsk | null>(null)
  const [diceOpen, setDiceOpen] = useState(false)
  const rolls = useRollLog(c.id)
  const [resting, setResting] = useState(false)
  const [sharing, setSharing] = useState(false)
  /** A change made at the table: one step of it can be taken back. */
  const [toast, setToast] = useState<Toast | null>(null)
  const play: PlayFn = (marks, say) => {
    // Marking the last Hit Point drops a Druid out of Beastform (SRD p.14).
    const lastHp = c.play.beastform && marks.hp !== undefined && marks.hp >= (d.hp?.value ?? 0)
    const patch = lastHp ? { ...marks, beastform: null, beastBase: null, beastTrait: null } : marks
    if (MARKED.every(k => !(k in patch) || patch[k] === c.play[k])) return
    setUndo(marksOf(c.play))
    updateCharacter(c.id, x => ({ ...x, play: { ...x.play, ...patch } }))
    setToast(t => ({
      text: summarize([...(say ? [say] : []), ...describeMarks(c.play, patch, namer)]),
      n: (t?.n ?? 0) + 1
    }))
  }
  /** Card, ability and campaign-rule names, for the toast's line. */
  const namer = (owner: string) => {
    if (owner.startsWith('card:')) {
      const slug = owner.slice(5)
      return [...d.loadout, ...d.vault].find(k => k.slug === slug)?.name
    }
    if (owner.startsWith('beastform:')) return shapeOf(owner.slice(10), null)?.name
    return undefined
  }
  /** A change that is not a mark (typing, folding a card): no undo step. */
  const quiet: PlayFn = patch =>
    updateCharacter(c.id, x => ({ ...x, play: { ...x.play, ...patch } }))
  const takeBack = () => {
    if (!undo) return
    updateCharacter(c.id, x => ({ ...x, play: { ...x.play, ...undo } }))
    setUndo(null)
    setToast(null)
  }
  const toggle = (key: string) =>
    quiet({
      collapsed: c.play.collapsed.includes(key)
        ? c.play.collapsed.filter(k => k !== key)
        : [...c.play.collapsed, key]
    })
  /**
   * Shortform or Full. Class, heritage and loadout cards are Full until folded;
   * weapons, armor and vault cards are Shortform until opened.
   */
  const folded = (key: string) => c.play.collapsed.includes(key)
  const fold = (key: string) => toggle(key)
  const short = (key: string) => !c.play.collapsed.includes(`open:${key}`)
  const open = (key: string) => toggle(`open:${key}`)

  const hpMax = d.hp?.value ?? 0
  const achievements = [2, 5, 8].filter(l => l <= d.level).length
  const profLines = [
    '1 at level 1',
    ...(achievements ? [`+${achievements} tier achievements`] : []),
    ...(d.proficiency - 1 - achievements
      ? [`+${d.proficiency - 1 - achievements} advancements`]
      : [])
  ]
  const stressFull = d.stress.value > 0 && c.play.stress >= d.stress.value
  const hopeCost = Number(d.cls?.hopeFeature.text.match(/spend (\d+) Hope/i)?.[1] ?? 0)
  const used = c.play.used ?? []
  /** A limited use, spent or given back. */
  const uses = {
    used,
    toggle: (key: string) =>
      play({ used: used.includes(key) ? used.filter(k => k !== key) : [...used, key] })
  }
  /** A card that asks for a choice when taken, with the choice still to make: it stays open. */
  const unchosen = (slug: string) =>
    (slug === 'vitality' && (c.cardChoices?.vitality ?? []).length < 2) ||
    (slug === 'master-of-the-craft' && (c.cardChoices?.craft ?? []).length === 0)
  const spellTrait = d.spellcastTrait
  const spellStat = spellTrait ? d.traits[spellTrait] : null
  const done = stepsDone(c)
  const ready = done === REQUIRED_STEPS.length
  /** What a counter on an ability card is worked out from. */
  const counterContext = contextOf(d)
  const counters = c.play.counters ?? {}
  const setCounter = (key: string, n: number) => play({ counters: { ...counters, [key]: n } })
  /** What every ability card needs from the sheet. */
  const deal = { x: counterContext, counters, setCounter, uses, folded, fold }
  // Combo Strike's die, wherever the class card that carries it is dealt.
  const combo = (a: { name: string }) =>
    a.name === 'Combo Strike' && d.comboDie ? (
      <span className="feed">
        Combo Die <b>{d.comboDie}</b>
      </span>
    ) : null

  return (
    <>
      <KitSheet
        className={`sheet sheet-${page}${readOnly ? ' readonly' : ''}`}
        railLabel="At the table"
      >
        <header slot="head" className="sheet-ident">
          {!(readOnly && !c.portrait) && <Artwork c={c} readOnly={readOnly} />}
          {table ? (
            <a className="back" href={table.back.href} aria-label={`Back to ${table.back.label}`}>
              ‹
            </a>
          ) : (
            !readOnly && (
              <a className="back" href={href.roster} aria-label="All characters">
                ‹
              </a>
            )
          )}
          <span className="sheet-level" title={`Level ${d.level}, tier ${d.tier}`}>
            <b>{d.level}</b>
            <span className="sr-only">Level</span>
          </span>
          <div className="sheet-name">
            <h1>{c.name || 'Unnamed'}</h1>
          </div>
          <p className="sheet-lines">
            <span>
              {[d.subclass?.name, d.cls?.name].filter(Boolean).join(' ') || 'No class yet'}
              {` · Tier ${d.tier}`}
            </span>
            <span>
              {[d.ancestryName, d.community?.name, c.pronouns].filter(Boolean).join(' · ')}
            </span>
            {table && <span className="sheet-seat">{table.line}</span>}
          </p>
        </header>
        <nav slot="pages" className="sheet-pages" aria-label="Sheet pages">
          {SHEET_PAGES.map(([id, label]) => (
            <a key={id} href={at(id)} aria-current={page === id ? 'page' : undefined}>
              {label}
            </a>
          ))}
        </nav>
        {readOnly ? (
          <span slot="actions" className="sheet-actions">
            {table?.actions}
            <Button native variant="quiet">
              <button type="button" className="btn on-plum-ghost" onClick={() => window.print()}>
                Print
              </button>
            </Button>
          </span>
        ) : (
          <span slot="actions" className="sheet-actions">
            {ready && d.level < MAX_LEVEL && (
              <a className="btn on-plum" href={href.level(c.id)}>
                Level up
              </a>
            )}
            <Button native variant="quiet">
              <button type="button" className="btn on-plum-ghost" onClick={() => setResting(true)}>
                Rest
              </button>
            </Button>
            <a className="btn on-plum-ghost" href={href.build(c.id)}>
              Edit
            </a>
            <Button native variant="quiet">
              <button
                type="button"
                className="btn on-plum-ghost"
                aria-label="Print and share"
                onClick={() => setSharing(true)}
              >
                <span className="act-long">Print and share</span>
                <span className="act-short">Share</span>
              </button>
            </Button>
          </span>
        )}

        {table?.notice && (
          <div slot="stats" className="seat-notice">
            {table.notice}
          </div>
        )}
        {!ready && !readOnly && (
          <p slot="stats" className="notice">
            This character is not finished: {done} of {REQUIRED_STEPS.length} steps done.{' '}
            <a href={href.build(c.id)}>Keep building</a>
          </p>
        )}

        {/* The first stat row: the six traits, then Hope. */}
        <fieldset slot="stats" className="ro-lock top-stats" disabled={readOnly}>
          <StatRow tiles label="Traits and Hope" className="traits">
            {TRAITS.map((t, i) => {
              const stat = d.traits[t]
              const shown = stat ? signed(stat.value) : '–'
              const spell = d.spellcastTraits.includes(t)
              return (
                <div key={t} className={`tstat${spell ? ' spellcast' : ''}`}>
                  <Calc className="tstat-num" lines={working(stat)} total={shown} end={i > 3}>
                    <small>{shown.slice(0, 1)}</small>
                    {shown.slice(1)}
                  </Calc>
                  <span className="tstat-label">
                    <b>
                      <span className="full">{cap(t)}</span>
                      <abbr title={cap(t)}>{t.slice(0, 3)}</abbr>
                      {spell && <span className="tstat-badge">Spellcast</span>}
                    </b>
                    <small>{TRAIT_VERBS[t]}</small>
                  </span>
                  {stat && (
                    <Button native size="sm">
                      <button
                        type="button"
                        className="mini tstat-roll"
                        aria-label={`Roll ${cap(t)}`}
                        title={`2d12 Duality dice ${signed(stat.value)} ${cap(t)}`}
                        onClick={() =>
                          setAsk({
                            label: spell ? `${cap(t)} or Spellcast` : cap(t),
                            parts: [{ label: cap(t), value: stat.value }]
                          })
                        }
                      >
                        Roll
                      </button>
                    </Button>
                  )}
                </div>
              )
            })}
            <div className="box vcard hope-sec">
              <div className="box-label">
                Hope
                <b>
                  {c.play.hope}/{d.hopeMax}
                  {d.scarred > 0 && (
                    <small className="scarred">
                      {' '}
                      · {d.scarred} {d.scarred === 1 ? 'slot' : 'slots'} scarred
                    </small>
                  )}
                </b>
              </div>
              <div className="vcard-body">
                <Track
                  kind="hope"
                  label="Hope"
                  value={c.play.hope}
                  max={d.hopeMax}
                  onChange={hope => play({ hope })}
                />
              </div>
            </div>
          </StatRow>
        </fieldset>

        {/* The second stat row: what a fight marks. The thresholds sit beside the Hit Points
            they mark; Undo and Roll at its end. */}
        <fieldset slot="stats" className="ro-lock" disabled={readOnly}>
          <StatRow className="vitals-row" label="Evasion, damage and health">
            <span className="def vr-evasion">
              <Calc className="def-num" lines={working(d.evasion)} total={d.evasion?.value}>
                {d.evasion?.value ?? '–'}
              </Calc>
              <span className="def-label">Evasion</span>
            </span>
            <div className="vr-cell vr-hp">
              <div className="vr-meter">
                <span className="vr-label">
                  Hit Points
                  <Calc lines={working(d.hp)} total={`${hpMax} slots`}>
                    <b>
                      {c.play.hp}/{hpMax}
                    </b>
                  </Calc>
                </span>
                <Track
                  kind="hp"
                  label="Hit Points"
                  value={c.play.hp}
                  max={hpMax}
                  onChange={hp => play({ hp })}
                />
              </div>
              <DamageRail c={c} d={d} play={play} />
            </div>
            <div className="vr-cell vr-meter">
              <span className="vr-label">
                Stress
                <Calc lines={working(d.stress)} total={`${d.stress.value} slots`}>
                  <b>
                    {c.play.stress}/{d.stress.value}
                  </b>
                </Calc>
              </span>
              <Track
                kind="stress"
                label="Stress"
                value={c.play.stress}
                max={d.stress.value}
                onChange={stress => play({ stress })}
              />
            </div>
            <div className="vr-cell vr-meter">
              <span className="vr-label">
                Armor
                <Calc lines={working(d.armorScore)} total={d.armorScore.value}>
                  <b>{d.armorScore.value}</b>
                </Calc>
                <span className="vr-marked">
                  {c.play.armor}/{d.armorScore.value} marked
                </span>
              </span>
              {d.armorScore.value ? (
                <Track
                  kind="armor"
                  label="Armor Slots"
                  value={c.play.armor}
                  max={d.armorScore.value}
                  onChange={armor => play({ armor })}
                />
              ) : (
                <span className="muted">No Armor Slots</span>
              )}
            </div>
            {!readOnly && (
              <span slot="end" className="vr-acts">
                <Button native>
                  <button type="button" className="btn" disabled={!undo} onClick={takeBack}>
                    Undo
                  </button>
                </Button>
                <DiceButton log={rolls.log} onOpen={() => setDiceOpen(true)} />
              </span>
            )}
          </StatRow>
        </fieldset>

        {hpMax > 0 && c.play.hp >= hpMax && (
          <p slot="stats" className="notice last-hp">
            Last Hit Point marked. <a href="/rules/death/">Make a death move</a>
            {has(c.campaign?.rules, 'school.less-lethal') &&
              '. This campaign is less lethal: a move that would end the character sends them to the infirmary for a while instead.'}
          </p>
        )}

        {/* The compact bar: the kit shows it once the stat rows have scrolled away. */}
        <fieldset slot="bar" className="ro-lock" disabled={readOnly}>
          <div className="quickbar">
            <span className="qb-fixed">
              <span>
                <b>{d.evasion?.value ?? '–'}</b> Evasion
              </span>
              <span>
                <b>
                  {d.major.value} / {d.severe.value}
                </b>{' '}
                Major / Severe
              </span>
              <Button native>
                <button type="button" className="qb-undo" disabled={!undo} onClick={takeBack}>
                  Undo
                </button>
              </Button>
              {!readOnly && (
                <DiceButton log={rolls.log} onOpen={() => setDiceOpen(true)} className="qb-dice" />
              )}
            </span>
            <Stepper label="HP" value={c.play.hp} max={hpMax} onChange={hp => play({ hp })} />
            <Stepper
              label="Stress"
              value={c.play.stress}
              max={d.stress.value}
              onChange={stress => play({ stress })}
            />
            <Stepper
              label="Armor"
              value={c.play.armor}
              max={d.armorScore.value}
              onChange={armor => play({ armor })}
            />
            <Stepper
              label="Hope"
              value={c.play.hope}
              max={d.hopeMax}
              onChange={hope => play({ hope })}
              hope
            />
          </div>
        </fieldset>

        {/* The playing sheet is on paper from every page: off the Sheet page it prints only. */}
        <SheetColumns className={`sheet-body${page === 'sheet' ? '' : ' print-only'}`}>
          {/* Everything you play with, at once: features and what you hold on the left. */}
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
                          onClick={() => play({ hope: c.play.hope - hopeCost })}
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
                            onClick={() => play({ hope: c.play.hope - 1 })}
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
                        ...c.play.conditions.filter(
                          x => !(CONDITIONS as readonly string[]).includes(x)
                        )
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
                            title={
                              forced ? 'Every Stress is marked: clear one to end this' : undefined
                            }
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
                      {d.multi.cls.name} · {cap(d.multi.domain)} cards to level{' '}
                      {Math.ceil(d.level / 2)}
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
                        j === 0
                          ? `Spellcast ${cap(d.multi?.subclass.spellcastTrait ?? '')}`
                          : undefined,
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
                      {d.transformation && (
                        <span className="stat-label"> · {d.transformation.name}</span>
                      )}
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

          {/* The domain cards: the loadout, then the vault, both in view. */}
          <div className="scol scol-cards">
            <fieldset className="ro-lock" disabled={readOnly}>
              <section
                className="scol pane"
                id="pane-cards"
                data-pane="cards"
                aria-label="Domain cards"
              >
                <h2 className="pane-head sheet-banner" id="deck-loadout-head">
                  Loadout
                  <span className="stat-label">
                    {d.loadout.length}/{d.loadoutMax}
                  </span>
                </h2>
                <div className="hand" id="deck-loadout">
                  {d.loadout.map(k => (
                    <HandCard
                      key={k.slug}
                      card={k}
                      shut={folded(`card:${k.slug}`)}
                      fold={() => fold(`card:${k.slug}`)}
                    >
                      {(() => {
                        const counter = counterFor(k, counterContext)
                        return (
                          counter && (
                            <CounterMarks
                              counter={counter}
                              value={counters[`card:${k.slug}`]}
                              onChange={n => setCounter(`card:${k.slug}`, n)}
                            />
                          )
                        )
                      })()}
                      <Uses owner={`card:${k.slug}`} text={k.text} {...uses} />
                      {spellTrait && spellStat && /Spellcast Roll/i.test(k.text) && (
                        <Button native size="sm">
                          <button
                            type="button"
                            className="mini"
                            aria-label={`Roll Spellcast: ${k.name}`}
                            title={`Spellcast Roll: 2d12 ${d.spellcastTraits
                              .map(t => `${signed(d.traits[t]?.value ?? 0)} ${cap(t)}`)
                              .join(' or ')}`}
                            onClick={() =>
                              setAsk({
                                label: `Spellcast: ${k.name}`,
                                parts: [],
                                traits: d.spellcastTraits
                              })
                            }
                          >
                            Roll
                          </button>
                        </Button>
                      )}
                      <Button native size="sm">
                        <button
                          type="button"
                          className="mini"
                          onClick={() => play({ vault: [...c.play.vault, k.slug] })}
                        >
                          To vault
                        </button>
                      </Button>
                    </HandCard>
                  ))}
                  {d.loadout.length < d.loadoutMax && (
                    <p className="hand-empty">
                      {d.loadoutMax - d.loadout.length} open{' '}
                      {d.loadoutMax - d.loadout.length === 1 ? 'slot' : 'slots'}
                    </p>
                  )}
                </div>
                <h2 className="pane-head sheet-banner" id="deck-vault-head">
                  Vault
                  <span className="stat-label">{d.vault.length}</span>
                </h2>
                <div className="hand vault" id="deck-vault">
                  {d.vault.map(k => {
                    const full = d.loadout.length >= d.loadoutMax
                    const stressLeft = d.stress.value - c.play.stress
                    const back = c.play.vault.filter(s => s !== k.slug)
                    return (
                      <HandCard
                        key={k.slug}
                        card={k}
                        shut={short(`vault:${k.slug}`) && !unchosen(k.slug)}
                        fold={() => open(`vault:${k.slug}`)}
                      >
                        {VAULT_FOR_GOOD.includes(k.slug) ? (
                          <ForGood c={c} d={d} slug={k.slug} />
                        ) : full ? (
                          <span className="hint">Loadout is full</span>
                        ) : k.recallCost === 0 ? (
                          <Button native size="sm">
                            <button
                              type="button"
                              className="mini"
                              onClick={() => play({ vault: back })}
                            >
                              Move to loadout
                            </button>
                          </Button>
                        ) : (
                          <>
                            <Button native size="sm">
                              <button
                                type="button"
                                className="mini"
                                onClick={() => play({ vault: back })}
                              >
                                Swap in at a rest
                              </button>
                            </Button>
                            <Button native size="sm">
                              <button
                                type="button"
                                className="mini"
                                disabled={k.recallCost > stressLeft}
                                title={`Recall Cost ${k.recallCost}`}
                                onClick={() =>
                                  play({ vault: back, stress: c.play.stress + k.recallCost })
                                }
                              >
                                Recall now: mark {k.recallCost} Stress
                              </button>
                            </Button>
                          </>
                        )}
                      </HandCard>
                    )
                  })}
                  {d.vault.length === 0 && (
                    <p className="hand-empty">No cards are set aside in the vault.</p>
                  )}
                </div>
              </section>
            </fieldset>
          </div>

          {/* Weapons, armor and inventory. */}
          <div className="scol scol-gear">
            <fieldset className="ro-lock" disabled={readOnly}>
              <section
                className="scol pane"
                id="pane-gear"
                data-pane="gear"
                aria-label="Weapons, armor and inventory"
              >
                <h2 className="pane-head sheet-banner">
                  Active Weapons
                  <span className="stat-label prof">
                    Proficiency{' '}
                    <Calc className="prof-dots" total={d.proficiency} lines={profLines}>
                      {Array.from({ length: 6 }, (_, i) => (
                        <i key={i} className={i < d.proficiency ? 'on' : undefined} />
                      ))}
                      <span className="sr-only">{d.proficiency}</span>
                    </Calc>
                  </span>
                </h2>
                <div className="slots">
                  {d.canBeast && (
                    <BeastSlot
                      c={c}
                      d={d}
                      play={play}
                      roll={setAsk}
                      uses={uses}
                      shut={folded('beast')}
                      fold={() => fold('beast')}
                    />
                  )}
                  <WeaponSlot
                    slot="Primary"
                    w={d.primary}
                    d={d}
                    shut={short('primary')}
                    fold={() => open('primary')}
                    change={href.build(c.id, 'primary')}
                    roll={d.beast ? undefined : setAsk}
                  />
                  <WeaponSlot
                    slot="Secondary"
                    w={d.secondary}
                    d={d}
                    shut={short('secondary')}
                    fold={() => open('secondary')}
                    change={href.build(c.id, 'secondary')}
                    roll={d.beast ? undefined : setAsk}
                    empty={
                      handsFull(c) && d.primary ? `${d.primary.name} takes both hands` : undefined
                    }
                  />
                  <ArmorSlot
                    d={d}
                    shut={short('armor')}
                    fold={() => open('armor')}
                    change={href.build(c.id, 'armor')}
                  />
                </div>
                {d.hasCompanion && (
                  <CompanionCard
                    c={c}
                    d={d}
                    play={play}
                    roll={setAsk}
                    uses={uses}
                    shut={folded('companion')}
                    fold={() => fold('companion')}
                  />
                )}
                <Inventory c={c} d={d} play={play} />
                {/* Tech-based campaigns trade in Credits instead (SRD p.196). */}
                {!has(c.campaign?.rules, 'tech.credits') && (
                  <ECard kind="gear" type="Gold">
                    <div className="gold">
                      {GOLD.map(([key, label, max, kind]) => (
                        <div key={key} className="gold-row">
                          <span className="stat-label">
                            {label} <b>{c.play.gold[key]}</b>
                          </span>
                          <Track
                            kind={kind}
                            label={label}
                            value={c.play.gold[key]}
                            max={max}
                            onChange={n => play({ gold: { ...c.play.gold, [key]: n } })}
                          />
                        </div>
                      ))}
                    </div>
                  </ECard>
                )}
              </section>
            </fieldset>
          </div>
        </SheetColumns>
        {/* At the table: the Party (a campaign's sheet only), then the campaign's rules. */}
        {page === 'sheet' && ((table && party) || rules) && (
          <div slot="rail" className="sheet-rail">
            {table && party && <PartyPane party={party} />}
            {rules && (
              <fieldset className="ro-lock" disabled={readOnly}>
                <RulesPanel c={c} d={d} play={play} quiet={quiet} />
              </fieldset>
            )}
          </div>
        )}
        {/* On the Sheet page the story is there for paper only, so a printed sheet keeps it. */}
        {page !== 'log' && (
          <div className={`sheet-body sheet-page${page === 'sheet' ? ' print-only' : ''}`}>
            <fieldset className="ro-lock" disabled={readOnly}>
              <section
                className="scol pane"
                id="pane-story"
                data-pane="story"
                aria-label="Story and notes"
              >
                <Projects list={c.play.projects ?? []} play={play} readOnly={readOnly} />
                <ECard kind="gear" type="Background">
                  <Answers questions={d.cls?.backgroundQuestions} answers={c.background} />
                </ECard>
                <ECard kind="gear" type="Connections">
                  <Answers questions={d.cls?.connections} answers={c.connections} />
                </ECard>
                {!readOnly && (
                  <ECard kind="gear" type="Notes">
                    <textarea
                      className="notes"
                      rows={3}
                      value={c.play.notes}
                      aria-label="Notes"
                      placeholder="Temporary effects, session notes, names to remember"
                      onChange={e => quiet({ notes: e.target.value })}
                    />
                  </ECard>
                )}
              </section>
            </fieldset>
          </div>
        )}
        {page === 'log' && (
          <div className="sheet-body sheet-page">
            <SheetLog c={c} log={readOnly ? [] : rolls.log} />
          </div>
        )}
      </KitSheet>
      {!readOnly && (
        <DiceTray
          c={c}
          d={d}
          ask={ask}
          setAsk={setAsk}
          mark={play}
          open={diceOpen}
          setOpen={setDiceOpen}
          rolls={rolls}
          party={party}
        />
      )}
      {resting && (
        <RestDialog c={c} d={d} mark={play} close={() => setResting(false)} party={party} />
      )}
      {sharing && <ShareDialog c={c} close={() => setSharing(false)} />}
      {!readOnly && <UndoToast toast={toast} onUndo={takeBack} onClose={() => setToast(null)} />}
    </>
  )
}
