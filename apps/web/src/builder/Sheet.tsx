/**
 * The character sheet for play, laid out as cards, on the shared Kith.town sheet
 * layout: one band with the name, the three pages (Sheet, Story, Log) to the
 * right of it, then the actions. Under it two stat rows: the six traits and
 * Hope, then what you mark in a fight (Evasion, Hit Points with the damage
 * thresholds beside them, Stress, Armor Slots, Undo and Roll).
 *
 * The Sheet page shows everything you play with at once, with no tabs: Hope
 * feature, Experience, conditions and every feature card; the loadout and the
 * vault; weapons, armor, inventory and gold. Each column one stack, the weapons
 * first where there is only one. Beside them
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
import { has } from '../campaigns/rulesets'
import { Artwork } from './Artwork'
import { contextOf } from './abilities'
import { TRAIT_VERBS } from './Builder'
import { describeMarks, summarize } from './changes'
import {
  type Character,
  derive,
  MAX_LEVEL,
  type Play,
  REQUIRED_STEPS,
  stepsDone,
  TRAITS
} from './character'
import { DeckColumn } from './DeckColumn'
import { DiceTray, type RollAsk } from './Dice'
import type { Desk } from './desk'
import { GearColumn } from './GearColumn'
import { Calc, cap, Track, working } from './marks'
import { PartyPane } from './PartyPane'
import { Projects } from './ProjectsCard'
import type { Party } from './party'
import { RestDialog } from './Rest'
import { hasRulesPanel, RulesPanel } from './RulesPanel'
import { DiceButton, useRollLog } from './rollLog'
import { ShareDialog } from './Share'
import { Answers, ECard } from './SheetCards'
import { SheetLog } from './SheetLog'
import { StateColumn } from './StateColumn'
import { signed } from './stats'
import { href, type SheetPage, updateCharacter } from './store'
import { type Toast, UndoToast } from './UndoToast'
import { usePrinting } from './usePrinting'
import { DamageRail, Stepper } from './Vitals'
import { shapeOf } from './wilds'

/** The sheet's pages, the same three on every Kith.town game site. */
const SHEET_PAGES: readonly (readonly [SheetPage, string])[] = [
  ['sheet', 'Sheet'],
  ['story', 'Story'],
  ['log', 'Log']
]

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
   * weapons, armor and vault cards are Shortform until opened. On paper all are Full.
   */
  const printing = usePrinting()
  const folded = (key: string) => !printing && c.play.collapsed.includes(key)
  const fold = (key: string) => toggle(key)
  const short = (key: string) => !printing && !c.play.collapsed.includes(`open:${key}`)
  const open = (key: string) => toggle(`open:${key}`)

  const hpMax = d.hp?.value ?? 0
  const used = c.play.used ?? []
  /** A limited use, spent or given back. */
  const uses = {
    used,
    toggle: (key: string) =>
      play({ used: used.includes(key) ? used.filter(k => k !== key) : [...used, key] })
  }
  const done = stepsDone(c)
  const ready = done === REQUIRED_STEPS.length
  /** What a counter on an ability card is worked out from. */
  const counterContext = contextOf(d)
  const counters = c.play.counters ?? {}
  const setCounter = (key: string, n: number) => play({ counters: { ...counters, [key]: n } })
  /** What every ability card needs from the sheet. */
  const deal = { x: counterContext, counters, setCounter, uses, folded, fold }
  /** What the sheet's columns share. */
  const desk: Desk = { c, d, readOnly, party, play, quiet, roll: setAsk, deal, short, open }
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
          <GearColumn desk={desk} />
          <StateColumn desk={desk} />
          <DeckColumn desk={desk} />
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
                  <Answers
                    questions={d.cls?.backgroundQuestions}
                    answers={c.background}
                    all={printing === 'blank'}
                  />
                </ECard>
                <ECard kind="gear" type="Connections">
                  <Answers
                    questions={d.cls?.connections}
                    answers={c.connections}
                    all={printing === 'blank'}
                  />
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
                    {/* A text box prints only what shows in it: the paper gets the words. */}
                    <p className="notes-print print-only">{c.play.notes}</p>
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
