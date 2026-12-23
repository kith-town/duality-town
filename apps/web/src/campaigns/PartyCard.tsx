/**
 * A player character as a campaign shows it: the GM's party, a player's
 * campaign view and the Party page of a sheet draw the same card. It is one of
 * the sheet's blocks, tinted by their class: who they are, with the player's
 * artwork, then Evasion and thresholds as numbers over their names, and live
 * Hit Points, Stress, Hope and Armor Slots in the sheet's marks.
 */
import type { CSSProperties } from 'react'
import { type Character, derive } from '../builder/character'
import { Track } from '../builder/marks'
import { PORTRAITS_API, readLocal } from '../builder/portrait'
import { updateCharacter } from '../builder/store'
import { offerUndo } from '../lib/undo'

/** The artwork's address: the account's upload, or this browser's own copy. */
function artOf(c: Character): string | null {
  if (c.portrait?.kind === 'upload') return `${PORTRAITS_API}${c.portrait.key}/`
  if (c.portrait?.kind === 'local') return readLocal(c.id)
  return null
}

const MARKS = { hp: 'Hit Points', stress: 'Stress', hope: 'Hope', armor: 'Armor Slots' }

export function PartyCard({
  c,
  player,
  editable,
  sheet,
  action
}: {
  c: Character
  /** Who plays them, and whether they have the campaign open now. */
  player?: { name: string; online: boolean }
  /** The player's own: the tracks mark the character in the Builder. */
  editable?: boolean
  /** A link to the full sheet: the Builder's, or the campaign's read-only copy. */
  sheet?: string
  /** A control in the header, such as the GM's remove button. */
  action?: React.ReactNode
}) {
  const d = derive(c)
  const [domain] = d.cls?.domains ?? []
  const art = artOf(c)
  const heritage = [d.ancestries.map(a => a.name).join(' and '), d.community?.name]
    .filter(Boolean)
    .join(', ')
  const mark = (key: keyof typeof MARKS) => {
    const put = (n: number) => updateCharacter(c.id, x => ({ ...x, play: { ...x.play, [key]: n } }))
    return editable
      ? (n: number) => {
          const was = c.play[key]
          put(n)
          if (n !== was)
            offerUndo(`${MARKS[key]}: ${was} to ${n}`, () =>
              // Not over a change that came since, such as the GM's suggestion.
              updateCharacter(c.id, x =>
                x.play[key] === n ? { ...x, play: { ...x.play, [key]: was } } : x
              )
            )
        }
      : undefined
  }
  const name = c.name || 'Unnamed'

  const numbers = [
    ['Evasion', d.evasion?.value],
    ['Major', d.major.value],
    ['Severe', d.severe.value]
  ] as const
  const tracks = [
    ['hp', 'HP', 'Hit Points', d.hp?.value ?? 0],
    ['stress', 'Stress', 'Stress', d.stress.value],
    ['hope', 'Hope', 'Hope', d.hopeMax],
    ['armor', 'Armor', 'Armor Slots', d.armorScore.value]
  ] as const

  return (
    <article
      className="blk party-card"
      data-tint={domain}
      style={domain ? ({ '--t': `var(--domain-${domain})` } as CSSProperties) : undefined}
    >
      <header className="party-card-who">
        {art && <img className="party-card-art" src={art} alt={`Artwork of ${name}`} />}
        <div>
          <h3>{sheet ? <a href={sheet}>{name}</a> : name}</h3>
          <p>
            Level {d.level} {[d.subclass?.name, d.cls?.name].filter(Boolean).join(' ')}
          </p>
          {heritage && <p className="party-card-quiet">{heritage}</p>}
        </div>
        {action}
      </header>
      <dl className="party-card-nums">
        {numbers.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value ?? '–'}</dd>
          </div>
        ))}
      </dl>
      <dl className="party-card-tracks">
        {tracks.map(
          ([kind, short, label, max]) =>
            max > 0 && (
              <div key={kind}>
                <dt>{short}</dt>
                <dd>
                  <Track
                    kind={kind}
                    label={`${name}'s ${label}`}
                    value={c.play[kind]}
                    max={max}
                    onChange={mark(kind)}
                  />
                </dd>
              </div>
            )
        )}
      </dl>
      {c.play.conditions.length > 0 && (
        <p className="party-card-conditions">
          {c.play.conditions.map(x => (
            <span key={x}>{x}</span>
          ))}
        </p>
      )}
      {(player || editable || sheet) && (
        <footer className="party-card-foot">
          {player && (
            <span className="party-card-player">
              <span
                className={`live-dot ${player.online ? 'on' : ''}`}
                title={player.online ? 'On Duality.town now' : 'Away'}
              />
              {player.name}
            </span>
          )}
          {editable ? (
            <a className="lnk" href={`/build/c/${c.id}/`}>
              Play from the sheet: roll, rest, take damage
            </a>
          ) : (
            sheet && (
              <a className="lnk" href={sheet}>
                View the full sheet
              </a>
            )
          )}
        </footer>
      )}
    </article>
  )
}
