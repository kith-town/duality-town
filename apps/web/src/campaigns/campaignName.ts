import { useEffect, useRef, useState } from 'react'
import { MAX_NAME } from '../table/protocol'
import { renameTable, tableNow, useTables } from '../table/tables'
import type { Campaign } from './campaign'
import { useCampaignTable, useLinked } from './LiveTable'
import { updateCampaign } from './store'
import { campaignSync } from './sync'

/**
 * A campaign's name as it is typed. It is saved once they are `done` with it, so half a name is
 * never the campaign's, and an empty one leaves it as it was. One Kith.town keeps is renamed there,
 * and `failed` says so when it can't be.
 */
export function useCampaignName(c: Campaign): {
  value: string
  max: number
  type: (name: string) => void
  done: () => void
  failed: string | null
} {
  const info = useCampaignTable(c)
  const linked = useLinked(c)
  const { read } = useTables()
  // Until the site has said, it may be Kith.town's: the name waits rather than be undone.
  const held = linked || (!read && campaignSync.goesFromAccount(c.id))
  const [typed, setTyped] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const take = (name: string) => updateCampaign(c.id, x => ({ ...x, name }))
  const done = async () => {
    const name = typed?.trim()
    if (name && name !== c.name && !held) take(name)
    else if (name && name !== c.name) {
      try {
        const table = info ?? (await tableNow(c.id))
        take(table ? await renameTable(table.id, name) : name)
      } catch (e) {
        setFailed((e as Error).message)
      }
    }
    // Typed on meanwhile, that is for the next time they leave it.
    setTyped(now => (now === typed ? null : now))
  }
  // The page closed on it: what the browser can keep on its own, it does.
  const close = useRef(() => {})
  useEffect(() => {
    close.current = () => {
      if (typed !== null && !held) void done()
    }
  })
  useEffect(() => {
    const closing = () => close.current()
    window.addEventListener('pagehide', closing)
    return () => window.removeEventListener('pagehide', closing)
  }, [])
  return {
    value: typed ?? c.name,
    max: MAX_NAME,
    type: name => {
      setFailed(null)
      setTyped(name)
    },
    done: () => void done(),
    failed
  }
}
