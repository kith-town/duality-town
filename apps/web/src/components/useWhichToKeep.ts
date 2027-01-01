/** Asks the player which to keep where one value was changed in two places, in the kit's dialog. */
import type { Ask } from 'kithtown/saving/browser'
import type { SaveAskWords } from 'kithtown/ui/save-ask'
import { useEffect } from 'react'
import type { AccountList } from '../lib/savedList'

/** `words` is the same function at every render: one of a module's own. */
export function useWhichToKeep(list: AccountList, words: (ask: Ask) => SaveAskWords): void {
  useEffect(() => {
    let stop: (() => void) | undefined
    let gone = false
    let loading = false
    // The dialog comes with the first question.
    const look = () => {
      if (loading || list.asks().length === 0) return
      loading = true
      void import('kithtown/ui/save-ask').then(
        ({ askWhichToKeep }) => {
          if (!gone) stop = askWhichToKeep(list, words)
        },
        // Not loaded (offline): asked for again at the next change.
        () => {
          loading = false
        }
      )
    }
    const leave = list.subscribe(look)
    look()
    return () => {
      gone = true
      leave()
      stop?.()
    }
  }, [list, words])
}
