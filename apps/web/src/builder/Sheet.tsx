/**
 * The character sheet for play, laid out as cards, on the shared Kith.town sheet
 * layout: one band with the name and the actions. Under it, the same on every
 * page: Evasion and Armor beside the six traits, then three boxes by use:
 * health (the damage thresholds, Hit Points, Stress); the conditions over
 * Gold; Hope with its Hope feature and the Experiences. Undo and Roll float at
 * the screen's corner. Then the sheet's three pages (Sheet,
 * Story, Log), which switch only what is under them.
 *
 * The Sheet page shows the rest at once, with no sub-tabs: bonuses and every
 * feature card; the loadout and the vault; weapons, armor and inventory.
 * Each column one stack, the weapons first where there is only one. Beside them
 * the campaign's rules, and on a seat's sheet in a campaign the Party: the one
 * thing it adds to the player's own. Story (projects, background,
 * connections, notes) and Log (level-ups, this session's rolls) are pages of
 * their own, each a real address. A card here is the same object as on its
 * reference page: same strip, same badges, same link.
 */

import { Button } from 'kithtown/ui/react/button'
import { Sheet as KitSheet } from 'kithtown/ui/react/sheet'
import { StatRow } from 'kithtown/ui/react/stat-row'
import { type ReactNode, useState } from 'react'
import { Artwork } from './Artwork'
import { contextOf, countedIn } from './abilities'
import { BeastTag } from './Beast'
import { TRAIT_VERBS } from './Builder'
import { ClassResource } from './ClassResource'
import { Columns } from './Columns'
import {
  type Character,
  derive,
  MAX_LEVEL,
  type Play,
  REQUIRED_STEPS,
  stepsDone,
  TRAITS
} from './character'
import { DiceTray } from './Dice'
import type { Desk } from './desk'
import { Reading } from './Fold'
import { WeaponsBox } from './GearColumn'
import type { Hands } from './hands'
import { LastMarks } from './LastMarks'
import { Calc, cap, Track, working } from './marks'
import { PartyPane } from './PartyPane'
import { ConditionsCell, ExperienceCell, FeatureCell, GoldCell, HopeCell } from './PlayRow'
import { Projects } from './ProjectsCard'
import type { Party } from './party'
import { RestDialog } from './Rest'
import { hasRulesPanel, RulesPanel } from './RulesPanel'
import type { RollAsk } from './rollAsk'
import { DiceButton, useRollLog } from './rollLog'
import { ShareDialog } from './Share'
import { ECard } from './SheetCards'
import { SheetLog } from './SheetLog'
import { StoryCards } from './StoryCards'
import { signed } from './stats'
import { href, type SheetPage } from './store'
import { UndoToast } from './UndoToast'
import { useMarks } from './useMarks'
import { usePrinting } from './usePrinting'
import { DamageAsk, DamageRail, Stepper } from './Vitals'

/** The sheet's pages, the same three on every Kith.town game site. */
const SHEET_PAGES: readonly (readonly [SheetPage, string])[] = [
  ['sheet', 'Sheet'],
  ['story', 'Story'],
  ['log', 'Log']
]

/**
 * A mark. `say` names it ahead of what changed, in the Undo toast's line; `hands` are the
 * weapons held after it, when it swaps them.
 */
export type PlayFn = (patch: Partial<Play>, say?: string, hands?: Hands) => void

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
  table = null,
  notice = table?.notice,
  stopSign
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
  /** Under the band on every page: the GM's suggestions, on the player's own sheet. */
  notice?: ReactNode
  /** The stop sign of the campaign their own character plays in, among the actions. */
  stopSign?: React.ReactNode
}) {
  const d = derive(c)
  const rules = hasRulesPanel(c)
  /** What the dice tray has been asked to roll. */
  const [ask, setAsk] = useState<RollAsk | null>(null)
  const [diceOpen, setDiceOpen] = useState(false)
  const rolls = useRollLog(c.id)
  const [resting, setResting] = useState(false)
  /** The band of the damage just taken, until its question is answered. */
  const [taken, setTaken] = useState<number | null>(null)
  const [sharing, setSharing] = useState(false)
  const { play, quiet, undo, depth, takeBack, toast, closeToast } = useMarks(c, d)
  /** Which cards are folded: the player's own are kept, a reader's last while they read. */
  const [readers, setReaders] = useState(c.play.collapsed)
  const collapsed = readOnly ? readers : c.play.collapsed
  const toggle = (key: string) => {
    const next = collapsed.includes(key) ? collapsed.filter(k => k !== key) : [...collapsed, key]
    if (readOnly) setReaders(next)
    else quiet({ collapsed: next })
  }
  /**
   * Shortform or Full. Class, heritage and loadout cards are Full until folded;
   * weapons, armor and vault cards are Shortform until opened. On paper all are Full.
   */
  const printing = usePrinting()
  const folded = (key: string) => !printing && collapsed.includes(key)
  const fold = (key: string) => toggle(key)
  const short = (key: string) => !printing && !collapsed.includes(`open:${key}`)
  const open = (key: string) => toggle(`open:${key}`)

  /** The sheet's own Roll: a card's dice left in the tray make way for a Duality roll. */
  const openDice = () => {
    if (ask?.only) setAsk(null)
    setDiceOpen(true)
  }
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
  const deal = {
    x: counterContext,
    counters,
    setCounter,
    uses,
    folded,
    fold,
    short,
    open,
    counted: countedIn(d)
  }
  /** What the sheet's columns share. */
  const desk: Desk = { c, d, readOnly, party, play, quiet, roll: setAsk, deal, short, open }
  return (
    <Reading value={readOnly}>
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
              {d.multi && `, multiclass ${d.multi.cls.name}`}
              {` · Tier ${d.tier}`}
            </span>
            <span>
              {[d.ancestryName, d.community?.name, d.transformation?.name, c.pronouns]
                .filter(Boolean)
                .join(' · ')}
            </span>
            {table && <span className="sheet-seat">{table.line}</span>}
          </p>
        </header>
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
            {stopSign}
            {ready && d.level < MAX_LEVEL && (
              <a className="btn on-plum" href={href.level(c.id)}>
                Level up
              </a>
            )}
            <a className="btn on-plum-ghost" href={href.build(c.id)}>
              Edit
            </a>
            <Button native variant="quiet">
              <button type="button" className="btn on-plum-ghost" onClick={() => setResting(true)}>
                Rest
              </button>
            </Button>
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

        {notice && (
          <div slot="stats" className="seat-notice">
            {notice}
          </div>
        )}
        {!ready && !readOnly && (
          <p slot="stats" className="notice">
            This character is not finished: {done} of {REQUIRED_STEPS.length} steps done.{' '}
            <a href={href.build(c.id)}>Keep building</a>
          </p>
        )}

        {/* The first row: Evasion and Armor, then the six traits. */}
        <fieldset slot="stats" className="ro-lock top-stats" disabled={readOnly}>
          <div className="grp grp-defense">
            <h2 className="grp-label">Defense</h2>
            <div className="def vr-evasion">
              <Calc
                className="def-num"
                lines={['An attack that rolls this or more hits you', ...working(d.evasion)]}
                total={d.evasion?.value}
              >
                {d.evasion?.value ?? '–'}
              </Calc>
              <span className="def-label">
                Evasion
                {d.beast && <BeastTag />}
              </span>
            </div>
            <div className="vr-cell vr-meter vr-armor">
              <span className="vr-label">
                Armor
                <Calc lines={working(d.armorScore)} total={d.armorScore.value}>
                  <b>
                    <span className="vr-marked">{c.play.armor}/</span>
                    {d.armorScore.value}
                  </b>
                </Calc>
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
          </div>
          <div className="grp grp-traits">
            <h2 className="grp-label">Traits</h2>
            <StatRow tiles label="Traits" className="traits">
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
                        {(d.beast?.trait === t || (d.beast && c.play.beastTrait === t)) && (
                          <BeastTag />
                        )}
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
                              about: TRAIT_VERBS[t],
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
            </StatRow>
          </div>
        </fieldset>

        {/* Under them, three boxes by use: health with the conditions under it, the weapons
            with Gold under them, and Hope with what it pays for. Undo and Roll float at the
            corner. */}
        <fieldset
          slot="stats"
          className="ro-lock"
          disabled={readOnly}
          aria-label="Health, conditions, Gold and Hope"
        >
          <div className="top-groups">
            <div className="grp grp-health vitals-row">
              <h2 className="grp-label">Damage and Health</h2>
              <div className="vr-cell vr-hp">
                <DamageRail c={c} d={d} taken={taken} take={setTaken} />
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
              </div>
              <div className="vr-cell vr-meter vr-stress">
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
              {taken !== null && (
                <DamageAsk c={c} d={d} band={taken} play={play} close={() => setTaken(null)} />
              )}
              {/* The last Hit Point's moves and a full Stress line, with the marks they follow. */}
              <LastMarks
                c={c}
                d={d}
                readOnly={readOnly}
                play={play}
                keep={rolls.keep}
                party={party}
              />
            </div>
            <ConditionsCell desk={desk} />
            <WeaponsBox desk={desk} />
            <GoldCell desk={desk} />
            <div className="grp grp-hope">
              <h2 className="grp-label">Hope and Experience</h2>
              <HopeCell desk={desk} />
              <div className="hope-pair">
                <ClassResource desk={desk} />
                <FeatureCell desk={desk} />
              </div>
              <ExperienceCell desk={desk} />
            </div>
          </div>
        </fieldset>

        {/* Under the top, the same on every page: the sheet's three pages. */}
        <nav slot="stats" className="sheet-tabs" aria-label="Sheet pages">
          {SHEET_PAGES.map(([id, label]) => (
            <a key={id} href={at(id)} aria-current={page === id ? 'page' : undefined}>
              {label}
            </a>
          ))}
        </nav>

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
        <Columns desk={desk} paper={page !== 'sheet'} printing={!!printing} />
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
                <StoryCards c={c} d={d} readOnly={readOnly} printing={printing} />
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
                <Projects list={c.play.projects ?? []} play={play} readOnly={readOnly} />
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
      {/* Undo and Roll, always at hand: buttons floating at the corner of the screen. */}
      {!readOnly && (
        <span className="fabs">
          <Button native>
            <button type="button" className="btn fab-undo" disabled={!undo} onClick={takeBack}>
              Undo
            </button>
          </Button>
          <DiceButton log={rolls.log} onOpen={openDice} />
        </span>
      )}
      {!readOnly && (
        <DiceTray
          c={c}
          d={d}
          ask={ask}
          setAsk={setAsk}
          mark={play}
          depth={depth}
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
      {!readOnly && <UndoToast toast={toast} onUndo={takeBack} onClose={closeToast} />}
    </Reading>
  )
}
