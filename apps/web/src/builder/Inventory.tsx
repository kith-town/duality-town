/** What is in the bag: the potions, ready to use, then the items. */

import { keepPlace, pressable } from 'kithtown/ui/focus'
import { Button } from 'kithtown/ui/react/button'
import { useRef, useState } from 'react'
import { type Item, item, MAX_QTY, type Play } from './character'
import type { Desk } from './desk'
import { NOUN } from './rests'
import { rollDamage } from './rolls'
import { potionOf, withoutOne } from './selfCare'
import { useRoll } from './useRoll'

const isPotion = (name: string) => potionOf(name) !== null

/** A potion's Use: rolls its dice, clears the marks and takes one from the bag. */
function Drink({
  name,
  taken,
  desk: { c, play },
  start,
  used
}: {
  name: string
  /** The bag without it. */
  taken: () => Partial<Play>
  desk: Pick<Desk, 'c' | 'play'>
  /** It was pressed. */
  start: () => void
  /** Its dice landed, and it is gone from the bag. */
  used?: () => void
}) {
  const potion = potionOf(name)
  const button = useRef<HTMLButtonElement>(null)
  const press = useRoll(() => {
    if (!potion || c.play[potion.clears] === 0) return
    keepPlace(button.current)
    const rolled = rollDamage(potion.dice, false)?.total ?? 0
    play(
      { ...taken(), [potion.clears]: Math.max(0, c.play[potion.clears] - rolled) },
      `${name}: rolled ${rolled}`
    )
    used?.()
  })
  if (!potion) return null
  const unmarked = c.play[potion.clears] === 0
  return (
    <Button native size="sm">
      <button
        type="button"
        className="go"
        title={unmarked ? `No ${NOUN[potion.clears]} marked` : undefined}
        aria-label={`Use ${name}`}
        {...pressable(unmarked, () => {
          start()
          press()
        })}
        ref={button}
      >
        Use
      </button>
    </Button>
  )
}

/** Potions first, with what each does and its Use, then the rest. */
export function Inventory({ desk: { c, d, play, readOnly } }: { desk: Desk }) {
  /** Which item is open for changes, by its place in the bag. */
  const [editing, setEditing] = useState<number | null>(null)
  const items = c.play.inventory
  const put = (next: Item[]) => play({ inventory: next })
  const drink = (name: string, taken: () => Partial<Play>, used?: () => void) => (
    <Drink
      name={name}
      taken={taken}
      desk={{ c, play }}
      start={() => setEditing(null)}
      {...(used ? { used } : {})}
    />
  )
  /** The last of an item is used up: one open for changes below it moves up a place. */
  const closeUp = (it: Item, i: number) => () =>
    it.qty <= 1 && setEditing(at => (at === null || at < i ? at : at === i ? null : at - 1))
  /** A row's own key: its name, and which of that name it is. It keeps its roll as others are used up. */
  const keyOf = (it: Item, i: number) =>
    `${it.name}-${items.slice(0, i).filter(x => x.name === it.name).length}`
  const effect = (name: string) => {
    const potion = potionOf(name)
    return (
      potion && <span className="inv-note">{`Clear ${potion.dice} ${NOUN[potion.clears]}`}</span>
    )
  }
  const starting = (potions: boolean) =>
    d.startingItems.filter(x => !c.play.spent.includes(x) && isPotion(x) === potions)
  const list = (potions: boolean) => {
    if (potions && !starting(true).length && !items.some(x => isPotion(x.name))) return null
    return (
      <ul className={potions ? 'inv potions' : 'inv'}>
        {starting(potions).map(name => (
          <li key={name}>
            <span className="inv-item">
              <span className="inv-name">{name}</span>
              {effect(name)}
            </span>
            {drink(name, () => ({ spent: [...c.play.spent, name] }))}
            <Button native size="sm">
              <button
                type="button"
                className="x"
                aria-label={`Remove ${name}`}
                onClick={e => {
                  keepPlace(e.currentTarget, '.x')
                  play({ spent: [...c.play.spent, name] })
                }}
              >
                ×
              </button>
            </Button>
          </li>
        ))}
        {items.map((it, i) =>
          isPotion(it.name) !== potions ? null : editing === i ? (
            <li key={keyOf(it, i)} className="inv-editing">
              <ItemForm
                start={it}
                label={`Edit ${it.name}`}
                submit="Save"
                onSubmit={next => {
                  keepPlace(document.activeElement, '.inv-item')
                  put(items.map((x, j) => (j === i ? next : x)))
                  setEditing(null)
                }}
                onCancel={() => {
                  keepPlace(document.activeElement, '.inv-item')
                  setEditing(null)
                }}
                onRemove={() => {
                  keepPlace(document.activeElement)
                  put(items.filter((_, j) => j !== i))
                  setEditing(null)
                }}
              />
            </li>
          ) : (
            <li key={keyOf(it, i)} className="inv-own">
              <Button native>
                <button
                  type="button"
                  className="inv-item"
                  aria-label={`Edit ${it.name}`}
                  onClick={() => setEditing(i)}
                >
                  <span className="inv-name">
                    {it.name}
                    {it.qty > 1 && <span className="inv-qty"> ×{it.qty}</span>}
                  </span>
                  {effect(it.name)}
                  {it.note && <span className="inv-note">{it.note}</span>}
                </button>
              </Button>
              {drink(it.name, () => ({ inventory: withoutOne(items, i) }), closeUp(it, i))}
              <Button native size="sm">
                <button
                  type="button"
                  className="x"
                  aria-label={it.qty > 1 ? `Remove one ${it.name}` : `Remove ${it.name}`}
                  onClick={() => {
                    put(withoutOne(items, i))
                    setEditing(null)
                  }}
                >
                  ×
                </button>
              </Button>
            </li>
          )
        )}
      </ul>
    )
  }
  return (
    <div className="bag">
      {list(true)}
      {list(false)}
      {editing === null && !readOnly && (
        <ItemForm label="Add an item" submit="Add" onSubmit={next => put([...items, next])} />
      )}
    </div>
  )
}

/** Name, count and note for an item the player writes in, new or already held. */
function ItemForm({
  start,
  label,
  submit,
  onSubmit,
  onCancel,
  onRemove
}: {
  start?: Item
  label: string
  submit: string
  onSubmit: (it: Item) => void
  onCancel?: () => void
  onRemove?: () => void
}) {
  const [name, setName] = useState(start?.name ?? '')
  const [note, setNote] = useState(start?.note ?? '')
  const [qty, setQty] = useState(start?.qty ?? 1)
  const ok = name.trim() !== ''
  return (
    <form
      className="inv-add"
      aria-label={label}
      onSubmit={e => {
        e.preventDefault()
        if (!ok) return
        onSubmit(item(name, note, qty))
        if (!start) {
          setName('')
          setNote('')
          setQty(1)
        }
      }}
      onKeyDown={e => {
        if (e.key !== 'Escape' || !onCancel) return
        e.preventDefault()
        onCancel()
      }}
    >
      <div className="inv-row">
        <input
          className="inv-in"
          value={name}
          placeholder={start ? 'Name' : 'Add an item'}
          aria-label={start ? 'Item name' : 'Add an item'}
          maxLength={80}
          // biome-ignore lint/a11y/noAutofocus: the player just asked to edit this item
          autoFocus={!!start}
          onChange={e => setName(e.target.value)}
        />
        {!start && (
          <Button native size="sm">
            <button type="submit" className="mini" disabled={!ok}>
              {submit}
            </button>
          </Button>
        )}
      </div>
      {(start || ok) && (
        <div className="inv-row">
          <span className="inv-count">
            <Button native>
              <button
                type="button"
                aria-label="One fewer"
                {...pressable(qty <= 1, () => setQty(n => Math.max(1, n - 1)))}
              >
                −
              </button>
            </Button>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_QTY}
              value={qty}
              aria-label="How many"
              onChange={e => setQty(Number(e.target.value) || 1)}
            />
            <Button native>
              <button
                type="button"
                aria-label="One more"
                {...pressable(qty >= MAX_QTY, () => setQty(n => Math.min(MAX_QTY, n + 1)))}
              >
                +
              </button>
            </Button>
          </span>
          <input
            className="inv-in"
            value={note}
            placeholder="Note (optional)"
            aria-label="Note"
            maxLength={200}
            onChange={e => setNote(e.target.value)}
          />
        </div>
      )}
      {start && (
        <div className="inv-row inv-actions">
          {onRemove && (
            <Button native size="sm">
              <button type="button" className="mini inv-remove" onClick={onRemove}>
                Remove
              </button>
            </Button>
          )}
          {onCancel && (
            <Button native size="sm">
              <button type="button" className="mini" onClick={onCancel}>
                Cancel
              </button>
            </Button>
          )}
          <Button native size="sm">
            <button type="submit" className="mini" disabled={!ok}>
              {submit}
            </button>
          </Button>
        </div>
      )}
    </form>
  )
}
