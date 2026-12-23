/** The wizard's third step: a value for each trait, or the spread the site suggests for this build. */
import { useContext, useRef } from 'react'
import { type Character, setTrait, TRAIT_POOL, TRAITS, type Trait } from './character'
import { Matrix, type Row } from './Matrix'
import { cap } from './marks'
import { signed } from './stats'
import { suggestTraits, TRAIT_VERBS, traitsLeft } from './traitSpread'
import { Density, Frame, PageFrame, type StepProps } from './wizardFrame'

const TRAIT_VALUES = [2, 1, 0, -1]

/** Give the build its suggested spread, with a way back. */
export function useSuggested(c: Character) {
  const f = useContext(Frame)
  const sug = suggestTraits(c)
  return {
    sug,
    matches: TRAITS.every(t => c.traits[t] === sug.traits[t]),
    apply: () =>
      f?.act(
        x => ({ ...x, traits: { ...sug.traits } }),
        before =>
          TRAITS.some(t => before.traits[t] !== null) ? 'Traits set to the suggested spread.' : null
      )
  }
}

export function TraitsStep({
  c,
  d,
  set,
  traitNotes
}: StepProps & {
  /** The SRD's own words on each trait. */
  traitNotes: Record<string, string>
}) {
  const f = useContext(Frame)
  const tokens = useRef<HTMLSpanElement>(null)
  const left = traitsLeft(c)
  const { sug, matches, apply } = useSuggested(c)
  const blank = TRAITS.every(t => c.traits[t] === null)
  // A value of the pool is spent once it is assigned; of two alike, the last goes first.
  const remaining = [...left]
  const pool = TRAIT_POOL.map(v => {
    const i = remaining.indexOf(v)
    if (i >= 0) remaining.splice(i, 1)
    return { v, open: i >= 0 }
  })
  const note = (t: Trait) => (traitNotes[t] ?? '').replace(/^\(.*?\)\s*/, '')
  const rows: Row[] = TRAITS.map(t => {
    const v = c.traits[t]
    return {
      id: t,
      lead: <span className="num">{v === null ? '–' : signed(v)}</span>,
      cells: [
        <>
          {cap(t)}
          <small>{TRAIT_VERBS[t]}</small>
          {sug.reasons[t].length > 0 && (
            <small className="mx-why">Used by {sug.reasons[t].join(', ')}</small>
          )}
        </>,
        <span className="wz-values">
          {TRAIT_VALUES.map(value => (
            <button
              key={value}
              type="button"
              className={`mini mx-cell${left.includes(value) || v === value ? '' : ' held'}`}
              aria-pressed={v === value}
              onClick={() => set(x => (x.traits[t] === value ? x : setTrait(x, t, value)))}
            >
              <span className="sr-only">{cap(t)}: </span>
              {signed(value)}
            </button>
          ))}
        </span>,
        f?.full && <span className="mx-text">{note(t)}</span>
      ]
    }
  })
  return (
    <PageFrame
      title="Traits"
      rule="Give each trait one value. Picking a value another trait holds swaps the two."
      tools={<Density />}
      aside={
        <p className="says">
          The suggested spread is Duality.town’s own, not an official one:{' '}
          {[...TRAITS]
            .sort((a, b) => sug.traits[b] - sug.traits[a])
            .map(t => `${signed(sug.traits[t])} ${cap(t)}`)
            .join(', ')}
          .{' '}
          {sug.fromBuild
            ? 'The highest values go to the trait your primary weapon attacks with and to your Spellcast trait, then to traits your features name.'
            : 'Nothing chosen yet points at a trait, so it is a general one.'}
          {!d.primary &&
            ' You have no primary weapon yet: it will follow the one you choose, and the Primary page offers it again.'}
        </p>
      }
    >
      <div className="wz-pool">
        <span
          ref={tokens}
          tabIndex={-1}
          className="wz-tokens"
          role="img"
          aria-label={`Left to assign: ${left.map(signed).join(', ') || 'none'}`}
        >
          {pool.map((token, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the pool never changes
            <span key={i} className={token.open ? 'num' : 'num spent'}>
              {signed(token.v)}
            </span>
          ))}
        </span>
        <span className="says">{left.length ? 'left to assign' : 'all assigned'}</span>
        <button
          type="button"
          className="mini"
          aria-pressed={matches}
          onClick={() => matches || apply()}
        >
          {matches ? 'Suggested ✓' : 'Use suggested'}
        </button>
        {!blank && (
          <button
            type="button"
            className="lnk"
            onClick={() => {
              f?.act(
                x => ({
                  ...x,
                  traits: Object.fromEntries(TRAITS.map(t => [t, null])) as Character['traits']
                }),
                () => 'Traits cleared.'
              )
              // Clear goes with the last value, so the keyboard is handed to the values it gave back.
              tokens.current?.focus()
            }}
          >
            Clear
          </button>
        )}
      </div>
      <Matrix
        label="Traits"
        className="mx-traits"
        name="Trait"
        tpl="minmax(0, 1fr) auto"
        cols={[
          { head: '', kind: 'cell' },
          { head: '', kind: 'text' }
        ]}
        rows={rows}
        full={!!f?.full}
      />
    </PageFrame>
  )
}
