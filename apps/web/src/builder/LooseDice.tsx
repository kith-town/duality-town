/** The dice tray's rolls that are not Duality rolls: a card's own dice, any dice, an ally's help. */
import { Button } from 'kithtown/ui/react/button'
import { type ReactNode, type Ref, type RefObject, useEffect, useState } from 'react'
import { type CardDice, notationOf } from './cardDice'
import type { Character, Derived } from './character'
import { heldFeatures } from './party'
import type { RollLog } from './rollLog'
import { type Damage, type DamageStyle, parseDamage, rollDamage } from './rolls'
import type { PlayFn } from './Sheet'
import { useResultFocus } from './trayFocus'
import { Facet, NumberLine, Opts } from './trayParts'
import { useRoll } from './useRoll'

type Shown = { label: string; total: string; detail: string }

/** Rolls dice, keeps them in the log and hands back what to show. */
function throwDice(
  keep: RollLog['keep'],
  label: string,
  notation: string,
  type = '',
  critical = false,
  read: Pick<CardDice, 'high' | 'over'> = {},
  /** Dice added from elsewhere: Slayer Dice, Wolf Form. */
  extra: Pick<Damage, 'rolled' | 'total'> | null = null,
  style: DamageStyle = {}
): Shown | null {
  const own = rollDamage(notation, critical, style)
  if (!own) return null
  const r = {
    ...own,
    rolled: [...own.rolled, ...(extra?.rolled ?? [])],
    total: own.total + (extra?.total ?? 0)
  }
  const { high, over } = read
  const total = over
    ? `${r.rolled.filter(x => x.value >= over).length} at ${over} or higher`
    : high
      ? `Highest ${Math.max(...r.rolled.map(x => x.value))}`
      : `${r.total}${type ? ` ${type}` : ''}`
  const detail = [
    r.rolled.map(x => `d${x.sides}: ${x.value}`).join(', '),
    ...(r.dropped ?? []).map(x => `dropped d${x.sides}: ${x.value}`),
    ...(r.flat ? [`+${r.flat}`] : []),
    ...(r.critical ? [`+${r.critical} critical`] : [])
  ].join(', ')
  keep({ label, result: total, detail, tone: 'damage' })
  return { label, total, detail }
}

function Result({ shown, told }: { shown: Shown | null; told: ReactNode }) {
  return (
    shown && (
      <>
        <p className="dice-damage" aria-live="polite">
          <b>{shown.total}</b> <span>{shown.detail}</span>
        </p>
        {told}
      </>
    )
  )
}

/** The dice a domain card asks for, one button each. */
export function CardDiceRolls({
  label,
  dice,
  counts,
  setCounts,
  critical,
  after,
  keep,
  told,
  most,
  disabled,
  onRoll,
  style,
  extraText = ''
}: {
  label: string
  dice: CardDice[]
  /** What the player counts dice by, and how many: kept from before the roll to after it. */
  counts: Record<string, number>
  setCounts: (counts: Record<string, number>) => void
  /** The Duality roll they follow: a new one clears the last result. */
  after: unknown
  /** Whether the roll they follow was critical; null when that roll was made elsewhere. */
  critical: boolean | null
  keep: RollLog['keep']
  /** Whether the campaign's table saw the roll. */
  told: ReactNode
  /** The most dice that can be paid for. */
  most?: number
  /** Nothing is left to pay for the dice with. */
  disabled?: boolean
  /**
   * Pays for the dice as they roll, told what the player counted them by and whether they are
   * the attack's damage; hands back the dice other things add to that.
   */
  onRoll?: (n: number, deals: boolean) => Pick<Damage, 'rolled' | 'total'> | null
  /** What a martial stance does to the attack's damage dice. */
  style?: DamageStyle
  /** Those added dice, for the buttons: " + d10". */
  extraText?: string
}) {
  const [shown, setShown] = useState<Shown | null>(null)
  /** Not all a card's damage is the critical hit's: burning, say, comes later. */
  const [asCritical, setAsCritical] = useState(critical === true)
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the roll it follows changes
  useEffect(() => {
    setShown(null)
    setAsCritical(critical === true)
  }, [after])
  // By their place on the card: a boost picked while they are in the air changes these dice too.
  const press = useRoll((at: number, n: number) => {
    const x = dice[at]
    // What pays for them may have gone while they were in the air.
    if (!x || disabled || (most !== undefined && n > most)) return
    const deals = x.damage && !x.adds
    const extra = onRoll?.(n, deals)
    setShown(
      throwDice(
        keep,
        x.damage ? `${label} damage` : label,
        notationOf(x, n),
        x.type,
        asCritical && x.damage,
        x,
        extra,
        // Dice added to another roll are damage dice too, but not a set of their own.
        deals ? style : { ones: x.damage && !!style?.ones }
      )
    )
  })
  const pers = [...new Set(dice.flatMap(x => (x.per ? [x.per] : [])))]
  return (
    <>
      <Result shown={shown} told={told} />
      {pers.length > 0 && (
        <ul className="dice-parts">
          {pers.map((per, i) => (
            <NumberLine
              key={per}
              id={`dice-per-${i}`}
              label={per}
              value={counts[per] ?? 1}
              set={n => setCounts({ ...counts, [per]: n })}
            />
          ))}
        </ul>
      )}
      {critical !== false && dice.some(x => x.damage) && (
        <Facet
          on={asCritical}
          title="Damage from a critical success adds the highest the dice can roll"
          onClick={() => setAsCritical(!asCritical)}
        >
          Critical damage
        </Facet>
      )}
      <div className="dice-actions">
        {dice.map((x, at) => {
          const n = x.per ? (counts[x.per] ?? 1) : 1
          const notation = notationOf(x, n)
          const deals = x.damage && !x.adds
          return (
            <Button native key={`${notation}${x.type}${x.damage}`} variant="quiet">
              <button
                type="button"
                className="btn ghost"
                disabled={
                  disabled || n < 1 || !parseDamage(notation) || (most !== undefined && n > most)
                }
                onClick={() => press(at, n)}
              >
                Roll {x.damage ? 'damage ' : ''}
                {notation}
                {x.type ? ` ${x.type}` : ''}
                {deals ? extraText : ''}
              </button>
            </Button>
          )
        })}
      </div>
    </>
  )
}

const SIDES = [4, 6, 8, 10, 12, 20]
const MOST = 20

/** The advantage dice a character can help with: the d6, and any better one a feature gives. */
export function helpDice(d: Derived): { die: string; by?: string }[] {
  const holds = new Set(heldFeatures(d).map(f => f.name))
  // A Beastbound's animal shares the name: only the Beastform's feature helps.
  const companion = d.beast?.features.some(f => f.name === 'Companion')
  return [
    { die: 'd6' },
    ...(companion ? [{ die: 'd8', by: 'Companion' }] : []),
    ...(holds.has('Enchanted Aid') && !companion
      ? [{ die: 'd8', by: 'Enchanted Aid, for a Spellcast Roll' }]
      : []),
    ...(holds.has('Epic Poetry') ? [{ die: 'd10', by: 'Epic Poetry' }] : [])
  ]
}

/** A tray step's foot: what it costs, then its one big button. */
export function Go({ cost, children }: { cost?: ReactNode; children: ReactNode }) {
  return (
    <div className="dice-go">
      {cost && <span>{cost}</span>}
      {children}
    </div>
  )
}

export function Done({ onClick }: { onClick: () => void }) {
  return (
    <Button native variant="quiet">
      <button type="button" className="btn ghost" onClick={onClick}>
        Done
      </button>
    </Button>
  )
}

type LooseProps = {
  keep: RollLog['keep']
  /** Whether the campaign's table saw the roll. */
  told: ReactNode
  go: Ref<HTMLButtonElement>
  close: () => void
}

/** Any dice, picked one by one. */
export function AnyDice({ keep, told, go, close }: LooseProps) {
  const [picked, setPicked] = useState<number[]>([])
  const [shown, setShown] = useState<Shown | null>(null)
  const press = useRoll((dice: string) => setShown(throwDice(keep, 'Dice', dice)))
  const notation = SIDES.flatMap(s => {
    const n = picked.filter(x => x === s).length
    return n ? [`${n}d${s}`] : []
  }).join('+')
  return (
    <div className="win-body">
      <Result shown={shown} told={told} />
      <div className="dice-pool">
        {SIDES.map(s => (
          <Button native key={s}>
            <button
              type="button"
              className="facet"
              aria-label={`Add a d${s}`}
              disabled={picked.length >= MOST}
              onClick={() => setPicked([...picked, s])}
            >
              d{s}
            </button>
          </Button>
        ))}
        <Button native>
          <button
            type="button"
            className="facet"
            disabled={!notation}
            onClick={() => setPicked([])}
          >
            Clear
          </button>
        </Button>
      </div>
      <Go cost={notation || 'Add the dice to roll'}>
        <Button native>
          <button
            type="button"
            className="btn"
            ref={go}
            disabled={!notation}
            onClick={() => press(notation)}
          >
            Roll
          </button>
        </Button>
        {shown && <Done onClick={close} />}
      </Go>
    </div>
  )
}

/** The advantage die given to an ally for a Hope (SRD p.49). */
export function HelpAlly({
  c,
  d,
  mark,
  keep,
  told,
  go,
  tray,
  close
}: LooseProps & {
  c: Character
  d: Derived
  mark: PlayFn
  tray: RefObject<HTMLElement | null>
}) {
  const helps = helpDice(d)
  const [die, setDie] = useState('d6')
  const [shown, setShown] = useState<Shown | null>(null)
  useResultFocus(tray, shown)
  const press = useRoll(() => {
    if (c.play.hope < 1) return
    setShown(throwDice(keep, 'Help an Ally', `1${die}`))
    mark({ hope: c.play.hope - 1 }, 'Helped an ally')
  })
  if (shown)
    return (
      <div className="win-body" aria-live="polite">
        <p className="dice-result">{shown.total}</p>
        <p className="dice-tell">
          Tell your ally to add <b>{shown.total}</b> to their roll. Of several helpers, only the
          highest die counts.
        </p>
        {told}
        <Go>
          <Done onClick={close} />
        </Go>
      </div>
    )
  return (
    <div className="win-body">
      <p className="dice-tell">You roll a {die}, and your ally adds it to their roll.</p>
      {helps.length > 1 && (
        <Opts legend="Your die">
          {helps.map(h => (
            <Facet key={h.die} on={die === h.die} onClick={() => setDie(h.die)}>
              {h.die} {h.by && <small>{h.by}</small>}
            </Facet>
          ))}
        </Opts>
      )}
      <Go cost={c.play.hope < 1 ? 'You have no Hope left' : 'Spends 1 Hope'}>
        <Button native>
          <button type="button" className="btn" ref={go} disabled={c.play.hope < 1} onClick={press}>
            Roll
          </button>
        </Button>
      </Go>
    </div>
  )
}
