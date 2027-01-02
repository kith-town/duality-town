/**
 * The Builder island: the roster of characters (in this browser, and in the
 * account of someone signed in), the builder, the sheet, its print-and-play
 * cards and a sheet someone shared, switched by the URL hash so a character
 * has a link.
 */

import { useEffect } from 'react'
import { SaveNotice } from '../components/SaveNotice'
import { useWhichToKeep } from '../components/useWhichToKeep'
import { useFocusOnMove } from '../lib/focus'
import { keepLast, lastOpened } from '../lib/lastOpened'
import { usePageTitle } from '../lib/pageTitle'
import { navigate } from '../lib/router'
import { useSettling, useUnreached } from '../lib/settling'
import { UndoHost } from '../lib/undo'
import { levelOwed } from '../table/levelUp'
import { SeatSync } from '../table/seat'
import { useTable } from '../table/socket'
import { TableStop, useMyTable } from '../table/stop'
import Builder, { pageOf, type SrdNotes } from './Builder'
import { callName, levelLine } from './callName'
import { type Character, derive, REQUIRED_STEPS, stepsDone } from './character'
import { find } from './data'
import type { ExampleGroup } from './ExperiencesStep'
import { GmEditsMissed, useGmEdits } from './GmEdits'
import { Waiting } from './Halves'
import { LevelReady } from './LevelReady'
import LevelUp from './LevelUp'
import { NextStep } from './NextStep'
import PrintCards from './PrintCards'
import QuickStart from './QuickStart'
import Roster from './Roster'
import { SeatWaiting, useCampaignLeft, useCampaignOf, useCarried } from './SeatWaiting'
import Shared from './Shared'
import Sheet, { PAGE_NAMES } from './Sheet'
import {
  createCharacter,
  draftWith,
  href,
  type Route,
  type SheetPage,
  useCharacters,
  useRoute
} from './store'
import { characterSync, useSyncStatus } from './sync'
import { useParty, useSeatedAt } from './useParty'
import { askWords } from './whichToKeep'
import { PAGE_LABEL } from './wizardPages'

/** What a page of a character shows, for the browser's tab: the page they are played from goes by their name. */
function viewName(route: Route): string | undefined {
  if (route.view === 'sheet') return route.page === 'sheet' ? undefined : PAGE_NAMES[route.page]
  if (route.view === 'build') return PAGE_LABEL[pageOf(route.step)]
  if (route.view === 'level') return 'Level up'
  if (route.view === 'cards') return 'Cards to print'
  return undefined
}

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
  useWhichToKeep(characterSync, askWords)
  const settling = useSettling(sync)
  const unreached = useUnreached(sync, 'a sheet of your own can’t be shown')
  const own =
    'id' in route ? (characters.find(x => x.id === route.id) ?? draftWith(route.id)) : undefined
  // Someone else's sheet names the tab itself, once it is read (`Shared.tsx`).
  usePageTitle(
    ...(route.view === 'roster' || route.view === 'new'
      ? ['Builder']
      : route.view === 'quick'
        ? ['Quick start']
        : own
          ? [viewName(route), callName(own)]
          : [])
  )
  useFocusOnMove()
  // What the home page leads back to: the one that is open, or on the list, with none kept yet, the
  // latest. A draft nothing is chosen on is in no list, and is left out.
  const onList = route.view === 'roster' && !lastOpened('character')
  const open = onList ? characters[0] : characters.find(x => x.id === own?.id)
  useEffect(() => {
    if (!open) return
    const ready = stepsDone(open) === REQUIRED_STEPS.length
    keepLast('character', {
      id: open.id,
      name: callName(open),
      line: levelLine(derive(open)),
      href: ready ? href.sheet(open.id) : href.build(open.id)
    })
  }, [open])
  if (route.view === 'roster')
    return (
      <>
        <Roster characters={characters} sync={sync} settling={settling} />
        <UndoHost />
      </>
    )
  if (route.view === 'new') return <Start slug={route.class} />
  if (route.view === 'quick') return <QuickStart examples={examples} />
  const c = own
  // Not this browser's: someone else's sheet, opened from its address, read-only.
  // Until the account has answered it may be the player's own, and nobody else's to name.
  if (!c && settling) return <Waiting of="tabs">Loading the sheet…</Waiting>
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
        <Stop c={c} />
        <Builder c={c} step={undefined} examples={examples} notes={notes} />
      </>
    )
  const notice = <SaveNotice sync={sync} what="character" why={characterSync.why()} />
  if (route.view === 'level')
    return (
      <>
        {notice}
        <Stop c={c} />
        <LevelUp key={`${c.id}-${c.levels.length}`} c={c} />
      </>
    )
  if (route.view === 'cards')
    return (
      <>
        <Stop c={c} />
        <PrintCards c={c} />
      </>
    )
  return route.view === 'build' ? (
    <>
      {notice}
      <Stop c={c} />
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

/** The stop sign, on every page of a character who is at a table: play may stop while they edit. */
function Stop({ c }: { c: Character }) {
  return <TableStop ids={useTablesOf(c)} />
}

/** The player's own sheet, with the party of the campaign it is assigned to. */
function OwnSheet({ c, page }: { c: Character; page: SheetPage }) {
  const at = useParty(c.id)
  const carried = useCarried(c)
  const kept = useCampaignOf(c)
  useCampaignLeft(c)
  const edits = useGmEdits(c, page === 'log')
  return (
    <>
      <Stop c={c} />
      <Sheet
        c={c}
        party={at?.party ?? null}
        page={page}
        gmEdits={edits.rows}
        campaign={
          at
            ? {
                href: at.party.href,
                name: at.table.name.trim() || 'Untitled campaign',
                fear: at.table.fear
              }
            : (kept ?? undefined)
        }
        notice={
          <>
            <GmEditsMissed id={c.id} missed={edits.missed} seen={edits.seen} />
            {at
              ? levelOwed(at.table.levelUp, c) !== null && <LevelReady c={c} table={at.table} />
              : stepsDone(c) === REQUIRED_STEPS.length && (
                  <>
                    <SeatWaiting c={c} />
                    {page === 'sheet' && <NextStep />}
                  </>
                )}
          </>
        }
      />
      {at && !carried && <SeatSync table={at.id} />}
    </>
  )
}
