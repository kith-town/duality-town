/** A level on the seam between the halves, in the site's own mark: half dark, half gold. */
import { Note } from './Note'

export function Seal({
  level,
  was,
  tier
}: {
  level: number
  /** Levelling up: the level it goes up from, on the dark side of the mark. */
  was?: number
  tier: number
}) {
  const size = (n: number) => (n > 9 ? 'seal-n long' : 'seal-n')
  const foot = (n: number) => (n > 9 ? 38.5 : 41)
  const name = was ? `Level ${was} to ${level}` : `Level ${level}`
  return (
    <div className="seal">
      <Note label={`${name}, tier ${tier}`} title={name} text={`Tier ${tier}.`}>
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
            <text className="seal-word" x="30" y="37.5" textAnchor="end">
              Lv
            </text>
          )}
          <text className={size(level)} x={was ? 36 : 34} y={foot(level)}>
            {level}
          </text>
        </svg>
      </Note>
    </div>
  )
}
