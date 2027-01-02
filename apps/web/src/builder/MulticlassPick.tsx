/** A multiclass advancement's three choices: the class, one of its domains, one of its subclasses. */

import { isPlaytest } from 'daggerheart-reference/playtest'
import type { ReactNode } from 'react'
import { cap } from '../lib/words'
import type { Advancement } from './character'
import { CLASSES, find, SUBCLASSES } from './data'
import { Playtest } from './Playtest'

type Second = NonNullable<Advancement['multiclass']>

export function MulticlassPick({
  own,
  value,
  set
}: {
  own: string | null
  value: Advancement['multiclass']
  set: (value: Second) => void
}) {
  const cls = find.class(value?.class ?? null)
  const now: Second = value ?? { class: null, domain: null, subclass: null }
  return (
    <div className="pick-detail">
      <Choice
        name="Class"
        list={CLASSES.filter(k => k.slug !== own).map(k => [k.slug, k.name, isPlaytest(k)])}
        chosen={now.class}
        choose={slug => set({ class: slug, domain: null, subclass: null })}
      />
      {cls && (
        <Choice
          name="Domain"
          of="You can take its cards of up to half your level"
          list={cls.domains.map(x => [x, cap(x)])}
          chosen={now.domain}
          choose={domain => set({ ...now, domain })}
        />
      )}
      {cls && (
        <Choice
          name="Subclass"
          of="You take its foundation card"
          list={SUBCLASSES.filter(x => x.class === cls.slug).map(x => [x.slug, x.name])}
          chosen={now.subclass}
          choose={subclass => set({ ...now, subclass })}
        />
      )}
    </div>
  )
}

/** One of the three, from chips under its name. */
function Choice({
  name,
  of,
  list,
  chosen,
  choose
}: {
  name: string
  of?: ReactNode
  list: [slug: string, name: string, playtest?: boolean][]
  chosen: string | null
  choose: (slug: string) => void
}) {
  return (
    <fieldset>
      <legend>
        {name} {of && <span className="of">{of}</span>}
      </legend>
      <div className="facets">
        {list.map(([slug, label, playtest]) => (
          <button
            key={slug}
            type="button"
            className="facet"
            aria-pressed={chosen === slug}
            onClick={() => choose(slug)}
          >
            {label} {playtest && <Playtest />}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
