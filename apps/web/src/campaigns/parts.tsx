/** Small pieces the campaign pages share. */

import type { ReactNode } from 'react'
import { Halves, PageName } from '../builder/Halves'

/** A player Kith.town has in the campaign, with no account here for their seat. */
export const NOT_IN_YET = 'Hasn’t signed in here yet'

/** In place of a character, over a player who has none here. */
export const NO_CHARACTER = 'No character yet'

/** "3 adversaries", "1 adversary". */
export const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Numbers in a row, each over its name; a dash for one not there. */
export function Figures({ figures }: { figures: [name: string, value: number | string | null][] }) {
  return (
    <dl className="figures">
      {figures.map(([name, value]) => (
        <div key={name} className="figure">
          <dt className="figure-name">{name}</dt>
          <dd className={/\d|^–$/.test(String(value ?? '–')) ? 'num' : 'num word'}>
            {value ?? '–'}
          </dd>
        </div>
      ))}
    </dl>
  )
}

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

export const KITH_AWAY = 'Kith.town can’t be reached just now: try again in a moment'
