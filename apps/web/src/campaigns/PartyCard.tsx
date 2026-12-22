/**
 * A player character as a campaign shows it: the GM's party and a player's
 * campaign view draw the same card, in the sheet's own frame (`PlayCard`).
 * The header carries the class's domain colours and icons, the level banner,
 * and subclass and class; the body has the player's artwork, the heritage,
 * Evasion and thresholds as stat bubbles, and live Hit Points, Stress, Hope
 * and Armor Slots in the sheet's marks.
 */
import { type Character, derive } from '../builder/character'
import { PlayCard, Track, working } from '../builder/marks'
import { PORTRAITS_API, readLocal } from '../builder/portrait'
import { updateCharacter } from '../builder/store'
import { offerUndo } from '../lib/undo'
import { Bubble } from './parts'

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
  const domains = (d.cls?.domains ?? []) as string[]
  const [first, second] = domains
  const art = artOf(c)
  const heritage = [d.ancestries.map(a => a.name).join(' / '), d.community?.name]
    .filter(Boolean)
    .join(' · ')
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

  return (
    <PlayCard
      className="party-card"
      color={first ? `var(--domain-${first})` : 'var(--band)'}
      color2={second ? `var(--domain-${second})` : undefined}
      banner={{ label: 'Level', value: d.level }}
      icons={domains}
      name={name}
      href={sheet}
      type={[d.subclass?.name, d.cls?.name].filter(Boolean).join(' ') || 'No class yet'}
      action={action}
      foot={
        player || editable || sheet ? (
          <>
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
              <a className="mini" href={`/build/c/${c.id}/`}>
                Play from the sheet: roll, rest, take damage
              </a>
            ) : (
              sheet && (
                <a className="mini" href={sheet}>
                  View the full sheet
                </a>
              )
            )}
          </>
        ) : undefined
      }
    >
      <div className="party-card-top">
        {art ? (
          <img className="party-card-art" src={art} alt={`Artwork of ${name}`} />
        ) : (
          <span className="party-card-art empty" aria-hidden="true">
            {name.charAt(0).toUpperCase()}
          </span>
        )}
        <div className="party-card-facts">
          {heritage && <p className="party-card-heritage">{heritage}</p>}
          <div className="party-card-bubbles">
            {d.evasion && (
              <Bubble
                value={d.evasion.value}
                label="Evasion"
                lines={working(d.evasion)}
                total={d.evasion.value}
              />
            )}
            <Bubble
              value={`${d.major.value}/${d.severe.value}`}
              label="Thresholds"
              sub="Major / Severe"
            />
          </div>
        </div>
      </div>
      <dl className="party-card-tracks">
        {d.hp && (
          <div>
            <dt>HP</dt>
            <dd>
              <Track
                kind="hp"
                label={`${name}'s Hit Points`}
                value={c.play.hp}
                max={d.hp.value}
                onChange={mark('hp')}
              />
            </dd>
          </div>
        )}
        <div>
          <dt>Stress</dt>
          <dd>
            <Track
              kind="stress"
              label={`${name}'s Stress`}
              value={c.play.stress}
              max={d.stress.value}
              onChange={mark('stress')}
            />
          </dd>
        </div>
        <div>
          <dt>Hope</dt>
          <dd>
            <Track
              kind="hope"
              label={`${name}'s Hope`}
              value={c.play.hope}
              max={d.hopeMax}
              onChange={mark('hope')}
            />
          </dd>
        </div>
        {d.armorScore.value > 0 && (
          <div>
            <dt>Armor</dt>
            <dd>
              <Track
                kind="armor"
                label={`${name}'s Armor Slots`}
                value={c.play.armor}
                max={d.armorScore.value}
                onChange={mark('armor')}
              />
            </dd>
          </div>
        )}
      </dl>
      {c.play.conditions.length > 0 && (
        <p className="party-card-conditions">
          {c.play.conditions.map(x => (
            <span key={x}>{x}</span>
          ))}
        </p>
      )}
    </PlayCard>
  )
}
