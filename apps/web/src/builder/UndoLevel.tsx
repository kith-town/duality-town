/** Take back the newest level, after a word on what goes with it: on the Log and in Level up. */
import { useState } from 'react'
import { type Character, levelOf } from './character'
import { undoLevel } from './leveling'
import { updateCharacter } from './store'

export function UndoLevel({ c, className = 'mini' }: { c: Character; className?: string }) {
  const [asking, setAsking] = useState(false)
  const level = levelOf(c)
  if (level < 2) return null
  if (!asking)
    return (
      <button type="button" className={className} onClick={() => setAsking(true)}>
        Undo level {level}
      </button>
    )
  return (
    <span className="undo-ask">
      Lose level {level} and its cards?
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
      <button type="button" className="mini" onClick={() => setAsking(false)}>
        Keep it
      </button>
    </span>
  )
}
