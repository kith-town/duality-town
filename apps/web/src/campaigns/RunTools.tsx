/** The run screen's own tools: the GM's d20, and an adversary who joins the fight. */
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import type { Advantage } from '../builder/rolls'
import { useRoll } from '../builder/useRoll'
import type { Campaign } from './campaign'
import { ADVERSARIES, type Adversary, findAdversary } from './data'
import { d20Dice, rollD20 } from './Fighter'
import { EntryOptions } from './parts'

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
  const [last, setLast] = useState<{ kept: number; dice: number[] } | null>(null)
  const [pick, setPick] = useState('')
  const press = useRoll(() => {
    setLast(rollD20(0, how))
    setHow(null)
  })
  const joining = findAdversary(pick, c.homebrew)
  return (
    <div className="run-tools">
      <div className="run-d20">
        <Button native size="sm">
          <button
            type="button"
            className="mini"
            title={`For a reaction roll or any other roll: ${d20Dice(how)}`}
            onClick={press}
          >
            Roll a d20
          </button>
        </Button>
        <output>
          {last && (
            <>
              <b className="num">{last.kept}</b>
              {last.dice.length > 1 && <small> of {last.dice.join(' and ')}</small>}
            </>
          )}
        </output>
      </div>
      {/* biome-ignore lint/a11y/useSemanticElements: a fieldset cannot sit inline in a row */}
      <div className="facets" role="group" aria-label="The next d20">
        {HOW.map(h => (
          <Button native key={h.key} size="sm">
            <button
              type="button"
              className="facet"
              aria-pressed={how === h.key}
              title={`The next d20, attacks included: ${d20Dice(h.key)}`}
              onClick={() => setHow(how === h.key ? null : h.key)}
            >
              {h.label}
            </button>
          </Button>
        ))}
      </div>
      <div className="run-add">
        <select
          value={pick}
          aria-label="An adversary to add to the fight"
          onChange={ev => setPick(ev.target.value)}
        >
          <option value="">Add an adversary…</option>
          <EntryOptions mine={c.homebrew.adversaries} srd={ADVERSARIES} />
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
    </div>
  )
}
