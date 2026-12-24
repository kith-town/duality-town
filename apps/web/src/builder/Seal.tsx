/** A level and its tier on the seam between the halves, each in the site's own mark: half dark, half gold. */
import { Note } from './Note'

/** One mark: a word on its dark side, or the number it goes up from, and a number on the gold one. */
function Half({ word, was, n }: { word: string; was?: number | undefined; n: number }) {
  const size = (x: number) => (x > 9 ? 'seal-n long' : 'seal-n')
  const foot = (x: number) => (x > 9 ? 38.5 : 41)
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <polygon
        className="seal-all"
        points="32,4 48.5,9.3 58.6,23.3 58.6,40.7 48.5,54.7 32,60 15.5,54.7 5.4,40.7 5.4,23.3 15.5,9.3"
      />
      <path className="seal-half" d="M32 4 48.5 9.3 58.6 23.3V40.7L48.5 54.7 32 60Z" />
      {was ? (
        <text className={`${size(was)} seal-was`} x="28" y={foot(was)} textAnchor="end">
          {was}
        </text>
      ) : (
        <text className="seal-word" x="30" y="36.5" textAnchor="end">
          {word}
        </text>
      )}
      <text className={size(n)} x={was ? 36 : 34} y={foot(n)}>
        {n}
      </text>
    </svg>
  )
}

export function Seal({
  level,
  was,
  tier,
  name = 'Level',
  lines = []
}: {
  level: number
  /** Levelling up: the level it goes up from, on the dark side of the mark. */
  was?: number
  tier: number
  /** Whose level it is, where that is not a character's own. */
  name?: string
  /** The sum behind it. */
  lines?: string[]
}) {
  const said = was ? `${name} ${was} to ${level}` : `${name} ${level}`
  return (
    <div className="seal">
      <Note label={`${said}, tier ${tier}`} title={said} text={`Tier ${tier}.`} lines={lines}>
        <Half word="Lvl" was={was} n={level} />
        <Half word="Tier" n={tier} />
      </Note>
    </div>
  )
}
