/** Small pieces the campaign pages share. */

import type { ReactNode } from 'react'
import { Halves, PageName } from '../builder/Halves'
import type { Adversary } from './data'

/** "+ 2", "− 1": a modifier as it follows a die. */
export const signedText = (n: number) => `${n < 0 ? '−' : '+'} ${Math.abs(n)}`

export const DMG: Record<Adversary['attack']['damageType'], string> = {
  physical: 'phy',
  magic: 'mag',
  'physical or magic': 'phy or mag'
}

/** A player Kith.town has in the campaign, with no account here for their seat. */
export const NOT_IN_YET = 'Hasn’t signed in here yet'

/** "3 adversaries", "1 adversary". */
export const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** A line to tick, with what it does under its name. */
export function Check({
  checked,
  onChange,
  children
}: {
  checked: boolean
  onChange: (on: boolean) => void
  children: ReactNode
}) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  )
}

type Entry = { slug: string; name: string; type: string; tier: number }

/** Adversaries or environments as a select's options: the campaign's own, then the SRD's by tier. */
export function EntryOptions({ mine = [], srd }: { mine?: Entry[]; srd: Entry[] }) {
  return (
    <>
      {mine.length > 0 && (
        <optgroup label="Homebrew">
          {mine.map(x => (
            <option key={x.slug} value={x.slug}>
              {x.name || 'Unnamed'} (Tier {x.tier} {x.type})
            </option>
          ))}
        </optgroup>
      )}
      {[1, 2, 3, 4].map(t => (
        <optgroup key={t} label={`Tier ${t}`}>
          {srd
            .filter(x => x.tier === t)
            .map(x => (
              <option key={x.slug} value={x.slug}>
                {x.name} ({x.type})
              </option>
            ))}
        </optgroup>
      ))}
    </>
  )
}

/** A page with one thing to say: what went wrong or what to do first, and the way on. */
export function Told({
  title,
  back,
  children
}: {
  title: string
  back?: { href: string; label: string }
  children: ReactNode
}) {
  return (
    <Halves className="camp-told" side={<PageName {...(back ? { back } : {})} title={title} />}>
      <div className="light-in">{children}</div>
    </Halves>
  )
}
