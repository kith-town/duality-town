/** A multiclass advancement's picks, on the level up's Advancements step. */

import { Button } from 'kithtown/ui/react/button'
import type { Advancement } from './character'
import { CLASSES, find, SUBCLASSES } from './data'
import { cap } from './marks'

/** The three choices a multiclass needs: the class, one of its domains, one of its subclasses. */
export function MulticlassPick({
  own,
  value,
  set,
}: {
  own: string | null
  value: Advancement['multiclass']
  set: (value: NonNullable<Advancement['multiclass']>) => void
}) {
  const cls = find.class(value?.class ?? null)
  const sub = find.subclass(value?.subclass ?? null)
  return (
    <div className="multi-pick">
      <fieldset className="dice-opts">
        <legend>Class</legend>
        {CLASSES.filter((k) => k.slug !== own).map((k) => (
          <Button native key={k.slug}>
            <button
              type="button"
              className="facet"
              aria-pressed={cls?.slug === k.slug}
              onClick={() => set({ class: k.slug, domain: null, subclass: null })}
            >
              {k.name}
            </button>
          </Button>
        ))}
      </fieldset>
      {cls && (
        <fieldset className="dice-opts">
          <legend>
            Domain <small>cards at or below half your level</small>
          </legend>
          {cls.domains.map((x) => (
            <Button native key={x}>
              <button
                type="button"
                className="facet"
                aria-pressed={value?.domain === x}
                onClick={() =>
                  set({ class: cls.slug, domain: x, subclass: value?.subclass ?? null })
                }
              >
                {cap(x)}
              </button>
            </Button>
          ))}
        </fieldset>
      )}
      {cls && (
        <fieldset className="dice-opts">
          <legend>
            Subclass <small>you take its foundation card</small>
          </legend>
          {SUBCLASSES.filter((x) => x.class === cls.slug).map((x) => (
            <Button native key={x.slug}>
              <button
                type="button"
                className="facet"
                aria-pressed={sub?.slug === x.slug}
                onClick={() =>
                  set({ class: cls.slug, domain: value?.domain ?? null, subclass: x.slug })
                }
              >
                {x.name}
              </button>
            </Button>
          ))}
        </fieldset>
      )}
      {cls && (
        <div className="multi-gain">
          {cls.classFeatures.map((f) => (
            <p key={f.name}>
              <b>{f.name}.</b> {f.text.replace(/\*\*|\*/g, '').split('\n')[0]}
            </p>
          ))}
          {sub?.foundation.map((f) => (
            <p key={f.name}>
              <b>{f.name}</b> <i>({sub.name})</i>
              <b>.</b> {f.text.replace(/\*\*|\*/g, '').split('\n')[0]}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
