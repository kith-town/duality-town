/**
 * What a character still needs, said where it helps: over Next while a page is
 * part done, on Story once all is chosen, and on the sheet of an unfinished
 * character. Each thing named goes to where it is chosen.
 */
import { Button } from 'kithtown/ui/react/button'
import { useEffect, useState } from 'react'
import { SAVED_WHERE } from '../components/SaveNotice'
import { signIn } from '../lib/auth/session'
import { useSignedOutHere } from '../lib/settling'
import { type Character, levelOf, REQUIRED_STEPS, stepsDone } from './character'
import { href } from './store'
import { useSyncStatus } from './sync'
import { focusSoon, type Peek } from './usePeek'
import { type Gap, gaps, type Page } from './wizardPages'

/** Goes to where a choice of this page is made, further down it or behind an open entry. */
export function useGoToGap(c: Character, page: Page | undefined, peek: Peek | undefined) {
  const [want, setWant] = useState<string | null>(null)
  // Closing or opening an entry takes a render or two: go there once it is drawn.
  useEffect(() => {
    const el = want && document.querySelector<HTMLElement>(`.wz-scroll ${want}`)
    if (!el) return
    setWant(null)
    // Closing an entry goes back a step, and the browser puts the page where it was first.
    requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }))
    const first =
      [...el.querySelectorAll('input')].find(x => !x.value.trim()) ??
      el.querySelector<HTMLElement>('button[tabindex="0"]')
    if (!first) el.tabIndex = -1
    focusSoon(first ?? el)
  })
  return (g: Gap) => {
    if (page === 'class') {
      if (g.at && c.class && peek?.peek !== c.class) peek?.now(c.class)
      else if (!g.at) peek?.now(null)
    } else if (peek?.peek) peek.now(null)
    setWant(g.at ?? null)
  }
}

/** The choices this page still needs. One further down, or behind an open entry, can be pressed. */
export function StillHere({
  left,
  reading,
  go
}: {
  left: Gap[]
  /** An entry of the page's list is open. */
  reading: boolean
  go: (gap: Gap) => void
}) {
  if (!left.length) return <span />
  return (
    <p className="wz-left">
      <span>
        Still to choose<span className="long"> here</span>:
      </span>{' '}
      {left.map((g, i) => (
        <span key={g.what}>
          {i > 0 && ', '}
          {g.at || reading ? (
            <Button native>
              <button type="button" className="linkish" onClick={() => go(g)}>
                {g.what}
              </button>
            </Button>
          ) : (
            g.what
          )}
        </span>
      ))}
    </p>
  )
}

/** Story, once everything is chosen: that it is, where it is kept, and the name if there is none. */
export function Finished({ c }: { c: Character }) {
  const sync = useSyncStatus()
  const signedOut = useSignedOutHere()
  return (
    <div className="wz-finished">
      <p>
        <b>Everything the SRD asks for is chosen.</b> The sheet is ready to play from, and{' '}
        {SAVED_WHERE[sync]}
        {signedOut ? (
          <>
            .{' '}
            <Button native>
              <button type="button" className="linkish" onClick={signIn}>
                Sign in
              </button>
            </Button>{' '}
            to have it on your other devices too.
          </>
        ) : (
          '.'
        )}
      </p>
      {!c.name.trim() && (
        <p>
          They still need a name.{' '}
          <Button native>
            <button
              type="button"
              className="linkish"
              onClick={() =>
                [...document.querySelectorAll<HTMLElement>('.wz-name')].at(-1)?.focus()
              }
            >
              Name them
            </button>
          </Button>
        </p>
      )}
    </div>
  )
}

/** On Edit, for a character past level 1: these pages hold the level 1 choices alone. */
export function LevelsNote({ c }: { c: Character }) {
  if (!c.levels.length) return null
  return (
    <p className="wz-levels">
      These are the level 1 choices. To choose level {levelOf(c)} again,{' '}
      <a href={href.sheetPage(c.id, 'log')}>undo it in the Log</a>.
    </p>
  )
}

const NAMED = 4

/** The sheet's notice for an unfinished character: what is missing, each a link to its page. */
export function Unfinished({ c }: { c: Character }) {
  const left = gaps(c)
  const named = left.length > NAMED ? left.slice(0, NAMED - 1) : left
  return (
    <p className="notice">
      This character is not finished: {stepsDone(c)} of {REQUIRED_STEPS.length} steps done. Still to
      choose:{' '}
      {named.map((g, i) => (
        <span key={g.what}>
          {i > 0 && ', '}
          <a href={href.build(c.id, g.page)}>{g.what}</a>
        </span>
      ))}
      {named.length < left.length && ` and ${left.length - named.length} more`}.{' '}
      <a href={href.build(c.id, left[0]?.page)}>Keep building</a>
    </p>
  )
}
