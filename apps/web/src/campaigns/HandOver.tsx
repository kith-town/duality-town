/**
 * The GM's "Hand over" on Overview: the campaign goes to one of its players, who runs it from then
 * on, and its GM plays in it (`PUT /api/tables/<id>/gm/`, `src/server/tables.ts`). The dialog is the
 * kit's, the same on every game site.
 */
import { HandOver as HandOverDialog } from 'kithtown/kith/ui/react/hand-over'
import { useState } from 'react'
import { allCharacters } from '../builder/store'
import { navigate } from '../lib/router'
import { stamp } from '../table/seat'
import { handOverTable, refreshTables } from '../table/tables'
import type { Campaign } from './campaign'
import { useCampaignTable, usePlayers } from './LiveTable'
import { href } from './store'
import { campaignSync } from './sync'

/** Hands campaign `c` to `accountId`, and drops this browser's copy, which is theirs now. */
async function handOver(c: Campaign, table: string, accountId: string): Promise<void> {
  // It goes as the account has it, so what was just typed is sent first.
  if (!campaignSync.isSaved(c.id)) await campaignSync.kept.send?.()
  if (!campaignSync.isSaved(c.id))
    throw new Error('Your last changes to it are not saved yet. Try again in a moment.')
  await handOverTable(table, accountId)
  navigate(href.table(table))
  campaignSync.gaveAway(c.id)
  void refreshTables()
  // The GM's own characters in it stay in the Builder, in no campaign.
  for (const x of allCharacters()) if (x.campaign?.id === c.id) stamp(x.id, null)
}

export function HandOver({ c }: { c: Campaign }) {
  const info = useCampaignTable(c)
  const players = usePlayers(c)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  if (!info) return null
  return (
    <>
      <button
        type="button"
        className="lnk"
        onClick={() => {
          setError(undefined)
          setOpen(true)
        }}
      >
        Hand over campaign
      </button>
      <HandOverDialog
        open={open}
        campaign={c.name}
        players={[...players].map(([accountId, { name }]) => ({ accountId, name }))}
        goes="Its party, encounters, notes and homebrew."
        busy={busy}
        error={error}
        onStCancel={() => setOpen(false)}
        onStHandOver={({ detail }) => {
          setBusy(true)
          setError(undefined)
          handOver(c, info.id, detail.accountId)
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false))
        }}
      />
    </>
  )
}
