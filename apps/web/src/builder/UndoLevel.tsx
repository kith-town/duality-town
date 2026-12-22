/** Take back the newest level, after a word on what goes with it: on the Log and in Level up. */
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { type Character, levelOf } from './character'
import { undoLevel } from './leveling'
import { updateCharacter } from './store'

export function UndoLevel({ c, onPlum }: { c: Character; onPlum?: boolean }) {
  const [asking, setAsking] = useState(false)
  const level = levelOf(c)
  if (level < 2) return null
  if (asking)
    return (
      <span className="undo-ask">
        Lose level {level} and its cards?
        <Button native size="sm" variant="danger">
          <button
            type="button"
            className="mini danger"
            onClick={() => {
              setAsking(false)
              updateCharacter(c.id, undoLevel)
            }}
          >
            Undo level {level}
          </button>
        </Button>
        <Button native size="sm">
          <button type="button" className="mini" onClick={() => setAsking(false)}>
            Keep it
          </button>
        </Button>
      </span>
    )
  const press = (
    <button
      type="button"
      className={onPlum ? 'btn on-plum-ghost' : 'mini'}
      onClick={() => setAsking(true)}
    >
      Undo level {level}
    </button>
  )
  return onPlum ? (
    <Button native variant="quiet">
      {press}
    </Button>
  ) : (
    <Button native size="sm">
      {press}
    </Button>
  )
}
