/**
 * A campaign that isn't on Kith.town, made before campaigns were kept there, say: its GM puts it
 * there as it is, with the kit's dialog, and its players are told whom to ask. On the tabs that
 * need it: Kith.town, Wiki and Safety.
 */
import { KITH_SITE } from 'kithtown/kith/core'
import { LinkDialog } from 'kithtown/kith/ui/react/link-dialog'
import { Button } from 'kithtown/ui/react/button'
import { useEffect, useState } from 'react'
import type { TableInfo } from '../table/protocol'
import { linkTable, refreshTables, useTables } from '../table/tables'
import { LINK_TERMS } from './StartDialog'
import { UNREACHED } from './start'

/** The GM's press. Nothing for one that is on Kith.town, or has no name to go there by. */
export function LinkKith({ info, name }: { info: TableInfo; name: string }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [signIn, setSignIn] = useState(false)
  // Back from signing in there: linked by now, or theirs to press again.
  useEffect(() => {
    if (!signIn) return
    const back = () => {
      if (document.visibilityState !== 'visible') return
      setSignIn(false)
      void refreshTables()
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [signIn])
  if (info.kithCampaignId !== undefined || !name.trim()) return null
  const link = async () => {
    setBusy(true)
    setError(undefined)
    try {
      setSignIn(!(await linkTable(info.id)))
      setOpen(false)
    } catch (e) {
      // `fetch` itself failed: its own words are the browser's.
      setError(e instanceof TypeError ? UNREACHED : (e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="link-kith" role="status">
      {signIn ? (
        <p className="says">
          <a href={`${KITH_SITE}/sign-in/`} target="_blank" rel="noopener">
            Sign in to Kith.town
          </a>{' '}
          with the account you use here to finish linking this campaign.
        </p>
      ) : (
        <Button native>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setError(undefined)
              setOpen(true)
            }}
          >
            Link to Kith.town
          </button>
        </Button>
      )}
      <LinkDialog
        className="link-dialog"
        existing
        open={open}
        {...LINK_TERMS}
        busy={busy}
        error={error}
        onStLink={() => void link()}
        onStCancel={() => setOpen(false)}
      />
    </div>
  )
}

/** A player's word (never the GM's, who has the press), on a tab that has nothing until their GM links the campaign. */
export function AskGmToLink({ id }: { id: string }) {
  const { read, tables } = useTables()
  const info = tables.find(t => t.id === id)
  if (!read || !info || info.role === 'gm' || info.kithCampaignId !== undefined) return null
  return <p className="says">Ask your GM to link it, on their Kith.town tab.</p>
}
