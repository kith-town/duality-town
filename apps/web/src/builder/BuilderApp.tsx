/**
 * The Builder island: the roster of characters (in this browser, and in the
 * account of someone signed in), the builder, the sheet, its print-and-play
 * cards and a sheet someone shared, switched by the URL hash so a character
 * has a link.
 */

import { Button } from 'kithtown/ui/react/button'
import { useEffect, useState } from 'react'
import { SuggestedNote, Suggestions } from '../campaigns/SeatSuggestions'
import BackupTools from '../components/BackupTools'
import { SAVED_WHERE, SaveNotice } from '../components/SaveNotice'
import { ask } from '../lib/ask'
import { signIn } from '../lib/auth/session'
import { download, fileName, parseJson } from '../lib/backup'
import { usePageTitle } from '../lib/pageTitle'
import { navigate } from '../lib/router'
import { useSettling, useSignedOutHere, useUnreached } from '../lib/settling'
import type { SyncStatus } from '../lib/sync'
import { SeatSync } from '../table/seat'
import { useTable } from '../table/socket'
import { StopNotice, StopSign, useMyTable } from '../table/stop'
import Builder, { type ExampleGroup, type SrdNotes } from './Builder'
import { exportCharacters, importCharacters } from './backup'
import { type Character, derive, REQUIRED_STEPS, stepsDone } from './character'
import { DemiplaneButton, DemiplaneSaid, type DemiplaneSaidState } from './DemiplaneImport'
import { find } from './data'
import LevelUp from './LevelUp'
import { cap } from './marks'
import PrintCards from './PrintCards'
import QuickStart from './QuickStart'
import { NewlySeated, SeatWaiting, useCarried } from './SeatWaiting'
import Shared from './Shared'
import Sheet from './Sheet'
import {
  addCharacters,
  createCharacter,
  deleteCharacter,
  href,
  type SheetPage,
  useCharacters,
  useRoute
} from './store'
import { characterSync, useSyncStatus } from './sync'
import { useParty, useSeatedAt } from './useParty'

export default function BuilderApp({
  examples,
  notes
}: {
  examples: ExampleGroup[]
  notes?: SrdNotes
}) {
  const characters = useCharacters()
  const route = useRoute()
  // Read here, not in the roster, so a sheet opened by its link syncs too.
  const sync = useSyncStatus()
  const settling = useSettling(sync)
  const unreached = useUnreached(sync, 'a sheet of your own can’t be shown')
  const own = 'id' in route ? characters.find(x => x.id === route.id) : undefined
  // Someone else's sheet names the tab itself, once it is read (`Shared.tsx`).
  usePageTitle(
    route.view === 'roster' || route.view === 'quick' || route.view === 'new'
      ? 'Character builder'
      : own && (own.name.trim() || 'Unnamed character')
  )
  if (route.view === 'roster')
    return <Roster characters={characters} sync={sync} settling={settling} />
  if (route.view === 'shared') return <Shared token={route.token} page={route.page} />
  if (route.view === 'new') return <Start slug={route.class} />
  if (route.view === 'quick') return <QuickStart examples={examples} />
  const c = own
  // Not this browser's: someone else's sheet, opened from its address, read-only.
  // Until the account has answered it may be the player's own, and nobody else's to name.
  if (!c && settling) return <p className="muted">Loading the sheet…</p>
  if (!c)
    return (
      <Shared
        key={route.id}
        id={route.id}
        page={route.view === 'sheet' ? route.page : 'sheet'}
        unsure={unreached}
      />
    )
  // Levelling up needs a finished level 1 character: send an unfinished one to its builder.
  if (route.view === 'level' && stepsDone(c) < REQUIRED_STEPS.length)
    return (
      <>
        <Paused c={c} />
        <Builder c={c} step={undefined} examples={examples} notes={notes} />
      </>
    )
  const notice = <SaveNotice sync={sync} what="character" />
  if (route.view === 'level')
    return (
      <>
        {notice}
        <Paused c={c} />
        <LevelUp key={`${c.id}-${c.levels.length}`} c={c} />
      </>
    )
  if (route.view === 'cards')
    return (
      <>
        <Paused c={c} />
        <PrintCards c={c} />
      </>
    )
  return route.view === 'build' ? (
    <>
      {notice}
      <Paused c={c} />
      <Builder c={c} step={route.step} examples={examples} notes={notes} />
    </>
  ) : (
    <>
      {notice}
      {c.campaign?.table && <SeatSync table={c.campaign.table} />}
      <OwnSheet key={c.id} c={c} page={route.view === 'sheet' ? route.page : 'sheet'} />
    </>
  )
}

/** A class page's "Build a …": a new character of that class, open at its subclasses. With none, a blank one. */
function Start({ slug }: { slug: string | null }) {
  useEffect(() => {
    const cls = slug === null ? null : find.class(slug)
    navigate(cls === undefined ? href.roster : href.build(createCharacter(cls?.slug).id), true)
  }, [slug])
  return null
}

/** The tables `c` is at: those that hold its seat, and until it answers, the one it was stamped with. */
function useTablesOf(c: Character): string[] {
  const seated = useSeatedAt(c.id).map(t => t.id)
  const stamped = useMyTable(c.campaign?.table)
  const { table } = useTable(stamped)
  return stamped && !seated.includes(stamped) && (!table || seated.length === 0)
    ? [stamped, ...seated]
    : seated
}

/** The pause, on every page of a character who is at a table: play may stop while they edit. */
function Paused({ c }: { c: Character }) {
  const tables = useTablesOf(c)
  return tables.map(id => <StopNotice key={id} id={id} named={tables.length > 1} />)
}

/** The player's own sheet, with the party of the campaign it is assigned to. */
function OwnSheet({ c, page }: { c: Character; page: SheetPage }) {
  const at = useParty(c.id)
  const carried = useCarried(c)
  const tables = useTablesOf(c)
  return (
    <>
      <Paused c={c} />
      <Sheet
        c={c}
        party={at?.party ?? null}
        page={page}
        campaign={
          at
            ? {
                href: at.party.href,
                name: at.table.name.trim() || 'Untitled campaign',
                fear: at.table.fear
              }
            : undefined
        }
        notice={
          at ? (
            <div id="suggested">
              <Suggestions tableId={at.id} waiting={at.table.suggestions} assigned={c} />
            </div>
          ) : (
            stepsDone(c) === REQUIRED_STEPS.length && <SeatWaiting c={c} />
          )
        }
        stopSign={tables.map(id => <StopSign key={id} id={id} named={tables.length > 1} />)}
      />
      {at && !carried && <NewlySeated table={at.id} character={c} />}
      {at && <SuggestedNote waiting={at.table.suggestions.length} at="suggested" />}
    </>
  )
}

function Roster({
  characters,
  sync,
  settling
}: {
  characters: Character[]
  sync: SyncStatus
  /** The account has not answered yet: an empty list is not known to be empty. */
  settling: boolean
}) {
  const [demiplane, setDemiplane] = useState<DemiplaneSaidState | null>(null)
  const offerSignIn = useSignedOutHere()
  const unreached = useUnreached(sync, 'your characters aren’t shown')
  const create = () => {
    navigate(href.build(createCharacter().id))
  }
  const remove = async (c: Character) => {
    const sure = await ask({
      heading: `Delete ${c.name || 'this unnamed character'}?`,
      message: characterSync.goesFromAccount(c.id)
        ? 'It goes from your account on every device, and it cannot be undone.'
        : 'It goes from this browser, and it cannot be undone.',
      confirmLabel: 'Delete'
    })
    if (sure) deleteCharacter(c.id)
  }
  const exportOne = (c: Character) =>
    download(fileName(c.name || 'character'), exportCharacters([c]))
  const importFile = (text: string) => {
    const { items, rejected } = importCharacters(parseJson(text), newId)
    addCharacters(items)
    const added =
      items.length === 1
        ? `Added ${items[0]?.name || 'an unnamed character'}`
        : `Added ${items.length} characters`
    return rejected ? `${added}; ${rejected} could not be read.` : `${added}.`
  }
  return (
    <div className="roster">
      <div className="title-row">
        <h1>Character builder</h1>
        <p className="count" role="status">
          {characters.length
            ? `${characters.length} ${SAVED_WHERE[sync]}`
            : !settling && !unreached && cap(SAVED_WHERE[sync])}
          {offerSignIn && (
            <>
              .{' '}
              <Button native>
                <button type="button" className="linkish" onClick={signIn}>
                  Sign in
                </button>
              </Button>{' '}
              to keep them on every device (<a href="/privacy/">privacy</a>)
            </>
          )}
        </p>
        {/* With none yet, Import sits with the empty state's other buttons. */}
        {characters.length > 0 && (
          <BackupTools
            noun="characters"
            count={characters.length}
            onExport={() => download(fileName('duality-characters'), exportCharacters(characters))}
            onImport={importFile}
          />
        )}
        {/* With none yet, the empty state below holds the buttons. */}
        {characters.length > 0 && (
          <span className="roster-new">
            <a className="btn ghost" href={href.quick}>
              Quick start
            </a>
            <DemiplaneButton onSaid={setDemiplane} />
            <Button native>
              <button type="button" className="btn" onClick={create}>
                New character
              </button>
            </Button>
          </span>
        )}
      </div>
      {demiplane && <DemiplaneSaid said={demiplane} onClose={() => setDemiplane(null)} />}
      {characters.length === 0 && settling ? (
        <p className="muted">Loading your characters…</p>
      ) : characters.length === 0 ? (
        <div className="roster-empty">
          {unreached && <p role="status">{unreached}</p>}
          <p>
            Build a level 1 character from the SRD: class, heritage, traits, gear, Experiences and
            domain cards. The sheet tracks Hit Points, Stress, Armor Slots and Hope at the table.
          </p>
          <p>
            New to the game, or need someone for a one-shot? The quick start rolls a finished
            character in a minute, or hands you one of ours.
          </p>
          <span className="roster-new">
            <Button native>
              <button type="button" className="btn" onClick={create}>
                New character
              </button>
            </Button>
            <a className="btn ghost" href={href.quick}>
              Quick start
            </a>
            <DemiplaneButton onSaid={setDemiplane} />
            <BackupTools
              noun="characters"
              count={0}
              onExport={() => {}}
              onImport={importFile}
              button
            />
          </span>
        </div>
      ) : (
        <ul className="roster-list">
          {characters.map(c => {
            const d = derive(c)
            const done = stepsDone(c)
            const ready = done === REQUIRED_STEPS.length
            const first = d.cls?.domains[0]
            return (
              <li key={c.id}>
                {first && (
                  <span
                    className="roster-badge"
                    aria-hidden="true"
                    style={
                      {
                        '--domain': `var(--domain-${first})`,
                        '--icon': `url(/domains/${first}.png)`
                      } as React.CSSProperties
                    }
                  >
                    <span className="domain-icon" />
                  </span>
                )}
                <a className="roster-main" href={ready ? href.sheet(c.id) : href.build(c.id)}>
                  <span className="roster-name">{c.name || 'Unnamed'}</span>
                  <span className="roster-line">
                    {[
                      `Level ${d.level}`,
                      d.cls?.name,
                      d.subclass?.name,
                      d.ancestryName,
                      d.community?.name
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </a>
                <span className="roster-progress">
                  {ready ? null : `Unfinished: ${done} of ${REQUIRED_STEPS.length} steps`}
                </span>
                <span className="roster-actions">
                  <a className={`mini${ready ? ' main' : ''}`} href={href.sheet(c.id)}>
                    Sheet
                  </a>
                  <a className={`mini${ready ? '' : ' main'}`} href={href.build(c.id)}>
                    Edit
                  </a>
                  <Button native size="sm">
                    <button
                      type="button"
                      className="mini quiet"
                      onClick={() => exportOne(c)}
                      title="Save this character to a JSON file"
                    >
                      Export
                    </button>
                  </Button>
                  <Button native size="sm">
                    <button type="button" className="mini quiet" onClick={() => void remove(c)}>
                      Delete
                    </button>
                  </Button>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

const newId = () => crypto.randomUUID().slice(0, 8)
