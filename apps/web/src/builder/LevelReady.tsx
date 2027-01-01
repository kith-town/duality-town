/** On a player's own sheet: the GM leveled up the party, and this character hasn't taken it yet. */
import { Button } from 'kithtown/ui/react/button'
import { levelOwed } from '../table/levelUp'
import type { TableSnapshot } from '../table/protocol'
import { type Character, REQUIRED_STEPS, stepsDone } from './character'
import { href } from './store'

export function LevelReady({ c, table }: { c: Character; table: TableSnapshot }) {
  const to = levelOwed(table.levelUp, c)
  // An unfinished character has its building to finish first, which its sheet says.
  if (to === null || stepsDone(c) < REQUIRED_STEPS.length) return null
  return (
    <p className="suggestion">
      Your party leveled up.
      <Button native size="sm">
        <a className="mini" href={href.level(c.id)}>
          Go to level {to}
        </a>
      </Button>
    </p>
  )
}
