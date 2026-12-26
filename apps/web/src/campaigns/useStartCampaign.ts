/**
 * Starting a campaign, or bringing some in from a file. Campaigns are kept on
 * Kith.town, so the press asks there first: a GM not linked yet, or with a
 * campaign there that no game site has, gets the dialog (`StartDialog.tsx`), and
 * anyone else goes straight on. The site refuses the same things
 * (`src/server/kithStart.ts`): this is the way through, not the lock.
 */
import type { LinkChoice } from 'kithtown/kith/ui/react/link-dialog'
import { toast } from 'kithtown/ui/toaster'
import { useEffect, useRef, useState } from 'react'
import { sessionState, signIn, subscribeSession } from '../lib/auth/session'
import { NOTICE_MS } from '../lib/auth/signInFailed'
import { ImportError } from '../lib/backup'
import { newId } from '../lib/newId'
import { captureException } from '../lib/observability'
import { navigate } from '../lib/router'
import { refreshTables } from '../table/tables'
import {
  cameBack,
  keepPress,
  linkToKith,
  type Press,
  Refused,
  readStart,
  SignedOut,
  type Start,
  startCampaign,
  takePress,
  UNREACHED
} from './start'
import { addCampaigns, href } from './store'
import { campaignSync } from './sync'

export type Starting = {
  open: boolean
  signedOut: boolean
  /** What the dialog is drawn from: Kith.town's last answer. */
  start: Start
  busy: boolean
  /** What went wrong, for the dialog to say. */
  error: string | null
  /** "New campaign" was pressed. */
  create: () => void
  /** Resolves once campaigns may be brought in from a file; throws when they won't be. */
  mayImport: () => Promise<void>
  choose: (choice: LinkChoice) => void
  retry: () => void
  cancel: () => void
}

type Shown = { signedOut: boolean; start: Start }

const NOTHING: Start = { linked: false, away: false, tables: [] }

/** A press being answered, and what goes on once it may. */
type Going = {
  press: Press
  /** `still`: whether it is wanted yet, or was put off meanwhile. */
  go: (picked: string | null, still: () => boolean) => Promise<void>
  stop: () => void
}

/** Links them, and sends what was waiting here for it (`notLinked` in `lib/sync.ts`). */
async function link(): Promise<Start> {
  const start = await linkToKith()
  if (start.linked) campaignSync.refresh()
  return start
}

async function openNew(id: string, picked: string | null, still: () => boolean): Promise<void> {
  const campaign = await startCampaign(id, picked)
  addCampaigns([campaign])
  void refreshTables()
  if (still()) navigate(href.campaign(campaign.id))
}

/** What to say of a failure: anything but an answer in words is the site's own, and is reported. */
function said(error: unknown): string {
  if (error instanceof Refused) return error.message
  captureException(error, undefined, { tags: { step: 'campaign-start' } })
  return UNREACHED
}

export function useStartCampaign(): Starting {
  const [shown, setShown] = useState<Shown | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const going = useRef<Going | null>(null)
  /** The next new campaign's id, kept until one starts: a start whose answer got lost is not made twice. */
  const nextId = useRef<string | null>(null)
  const open = shown !== null

  /** Drawn by the kit's element, which comes with the first thing it has to say. */
  async function show(mine: Going, next: Shown) {
    await import('kithtown/kith/ui/link-dialog')
    if (going.current === mine) setShown(next)
  }

  function done(mine: Going) {
    if (going.current !== mine) return
    going.current = null
    setShown(null)
  }

  /** Runs one step of `mine`, which says its own failure: in the dialog, or without one in a notice. */
  async function step(mine: Going, inDialog: boolean, work: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (failed) {
      if (going.current !== mine) return
      try {
        if (failed instanceof SignedOut)
          return await show(mine, { signedOut: true, start: NOTHING })
      } catch (unloaded) {
        failed = unloaded
      }
      if (inDialog) return setError(said(failed))
      toast(said(failed), { tone: 'danger', duration: NOTICE_MS })
      mine.stop()
      done(mine)
    } finally {
      if (going.current === mine || going.current === null) setBusy(false)
    }
  }

  /** On with it, or the dialog when Kith.town has something to ask first. */
  async function onWith(mine: Going, start: Start) {
    if (going.current !== mine) return
    const asked = { ...start, tables: mine.press === 'new' ? start.tables : [] }
    if (asked.away || !asked.linked || asked.tables.length > 0)
      return show(mine, { signedOut: false, start: asked })
    await mine.go(null, () => going.current === mine)
    done(mine)
  }

  function begin(mine: Going, ask: () => Promise<Start>) {
    going.current = mine
    void step(mine, false, async () => onWith(mine, await ask()))
  }

  const create = (ask = readStart) => {
    if (going.current !== null) return
    nextId.current ??= newId()
    const id = nextId.current
    const go: Going['go'] = async (picked, still) => {
      await openNew(id, picked, still)
      nextId.current = null
    }
    begin({ press: 'new', go, stop: () => {} }, ask)
  }

  const mayImport = () =>
    new Promise<void>((resolve, reject) => {
      const stop = () => reject(new ImportError('Nothing was added.'))
      if (going.current !== null) return stop()
      begin({ press: 'import', go: async () => resolve(), stop }, readStart)
    })

  function choose({ campaignId }: LinkChoice) {
    const mine = going.current
    if (mine === null || shown === null) return
    if (shown.signedOut) {
      keepPress(mine.press)
      return signIn()
    }
    void step(mine, true, async () => {
      if (!shown.start.linked) {
        const now = await link()
        if (going.current !== mine) return
        if (now.away) return setShown({ signedOut: false, start: now })
        // Linked by now, so a start that fails is tried again without linking.
        setShown({ signedOut: false, start: { ...shown.start, linked: true } })
      }
      await mine.go(campaignId, () => going.current === mine)
      done(mine)
    })
  }

  function retry() {
    const mine = going.current
    if (mine !== null) void step(mine, true, async () => onWith(mine, await readStart()))
  }

  function cancel() {
    takePress()
    going.current?.stop()
    going.current = null
    setShown(null)
    setBusy(false)
    setError(null)
  }

  // Back from signing in, which the dialog's button said links them: on with what was pressed.
  const stopRef = useRef(cancel)
  stopRef.current = cancel
  const createNow = useRef(create)
  createNow.current = create
  useEffect(() => {
    const back = () => {
      const { status } = sessionState()
      if (status !== 'signedIn' && status !== 'signedOut') return
      // Come back any other way, or without signing in, it is a press they gave up on.
      const press = cameBack() ? takePress() : null
      if (status === 'signedOut' || press === null) return void takePress()
      // The dialog that asked for it may still be open: signing in needn't load the page again.
      stopRef.current()
      if (press === 'new') createNow.current(link)
      else if (press === 'import')
        link().then(
          () =>
            toast('Signed in. Import the file again to add its campaigns.', {
              duration: NOTICE_MS
            }),
          failed => toast(said(failed), { tone: 'danger', duration: NOTICE_MS })
        )
    }
    const leave = subscribeSession(back)
    back()
    return () => {
      leave()
      // The list is gone: what was made still goes in it, but nobody is taken there.
      going.current?.stop()
      going.current = null
    }
  }, [])

  return {
    open,
    signedOut: shown?.signedOut ?? false,
    start: shown?.start ?? NOTHING,
    busy,
    error,
    create: () => create(),
    mayImport,
    choose,
    retry,
    cancel
  }
}
