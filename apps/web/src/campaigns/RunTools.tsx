/** The run screen's own tools: the GM's d20, and an adversary who joins the fight. */
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import type { Advantage } from '../builder/rolls'
import type { Campaign } from './campaign'
import { ADVERSARIES, type Adversary, findAdversary } from './data'
import { d20Dice, rollD20 } from './Fighter'

const HOW: { key: Exclude<Advantage, null>; label: string }[] = [
  { key: 'advantage', label: 'Advantage' },
  { key: 'disadvantage', label: 'Disadvantage' }
]

export function RunTools({
  c,
  how,
  setHow,
  onAdd
}: {
  c: Campaign
  how: Advantage
  setHow: (how: Advantage) => void
  onAdd: (a: Adversary) => void
}) {
  const [last, setLast] = useState('')
  const [pick, setPick] = useState('')
  const joining = findAdversary(pick, c.homebrew)
  const mine = c.homebrew.adversaries
  return (
    <div className="run-tools">
      <span className="run-d20">
        <span title="The GM’s die, for a reaction roll or any other roll">d20</span>
        <Button native size="sm">
          <button
            type="button"
            className="mini"
            title={d20Dice(how)}
            aria-label="Roll a d20"
            onClick={() => {
              const r = rollD20(0, how)
              setLast(r.dice.length > 1 ? `${r.kept} (${r.dice.join(' and ')})` : `${r.kept}`)
              setHow(null)
            }}
          >
            Roll
          </button>
        </Button>
        <output>
          <b>{last}</b>
        </output>
      </span>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot sit inline in a row */}
      <span className="seg" role="group" aria-label="The next d20">
        {HOW.map(h => (
          <Button native key={h.key}>
            <button
              type="button"
              aria-pressed={how === h.key}
              className={how === h.key ? 'on' : ''}
              title={`The next d20, attacks included: ${d20Dice(h.key)}`}
              onClick={() => setHow(how === h.key ? null : h.key)}
            >
              {h.label}
            </button>
          </Button>
        ))}
      </span>
      <select
        value={pick}
        aria-label="An adversary to add to the fight"
        onChange={ev => setPick(ev.target.value)}
      >
        <option value="">Add an adversary…</option>
        {mine.length > 0 && (
          <optgroup label="Homebrew">
            {mine.map(a => (
              <option key={a.slug} value={a.slug}>
                {a.name || 'Unnamed adversary'} ({a.type})
              </option>
            ))}
          </optgroup>
        )}
        {[1, 2, 3, 4].map(t => (
          <optgroup key={t} label={`Tier ${t}`}>
            {ADVERSARIES.filter(a => a.tier === t).map(a => (
              <option key={a.slug} value={a.slug}>
                {a.name} ({a.type})
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <Button native size="sm">
        <button
          type="button"
          className="mini"
          disabled={!joining}
          onClick={() => joining && onAdd(joining)}
        >
          Add
        </button>
      </Button>
    </div>
  )
}
