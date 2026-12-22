/** What is in the bag: the potions, ready to use, the items and the weapons carried. */
import { Button } from 'kithtown/ui/react/button'
import { type ReactNode, useState } from 'react'
import { type Item, item, MAX_QTY, type Play } from './character'
import type { Desk } from './desk'
import { NOUN } from './rests'
import { rollDamage } from './rolls'
import { ECard } from './SheetCards'
import { potionOf, withoutOne } from './selfCare'

const isPotion = (name: string) => potionOf(name) !== null

/** The bag, under one name: potions first, with what each does and its Use, then the rest. */
export function Inventory({
  desk: { c, d, play },
  children
}: {
  desk: Desk
  /** What is carried but is not an item: the weapons beside the active ones. */
  children?: ReactNode
}) {
  /** Which item is open for changes, by its place in the bag. */
  const [editing, setEditing] = useState<number | null>(null)
  const items = c.play.inventory
  const put = (next: Item[]) => play({ inventory: next })
  /** A potion's Use: rolls its dice, clears the marks and takes one from the bag. */
  const drink = (name: string, taken: () => Partial<Play>) => {
    const potion = potionOf(name)
    if (!potion) return null
    const marked = c.play[potion.clears]
    return (
      <Button native size="sm">
        <button
          type="button"
          className="mini"
          disabled={marked === 0}
          title={marked === 0 ? `No ${NOUN[potion.clears]} marked` : undefined}
          aria-label={`Use ${name}`}
          onClick={() => {
            const rolled = rollDamage(potion.dice, false)?.total ?? 0
            play(
              { ...taken(), [potion.clears]: Math.max(0, marked - rolled) },
              `${name}: rolled ${rolled}`
            )
            setEditing(null)
          }}
        >
          Use
        </button>
      </Button>
    )
  }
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
                onClick={() => play({ spent: [...c.play.spent, name] })}
              >
                ×
              </button>
            </Button>
          </li>
        ))}
        {items.map((it, i) =>
          isPotion(it.name) !== potions ? null : editing === i ? (
            <li key={`${it.name}-${i}`} className="inv-editing">
              <ItemForm
                start={it}
                label={`Edit ${it.name}`}
                submit="Save"
                onSubmit={next => {
                  put(items.map((x, j) => (j === i ? next : x)))
                  setEditing(null)
                }}
                onCancel={() => setEditing(null)}
                onRemove={() => {
                  put(items.filter((_, j) => j !== i))
                  setEditing(null)
                }}
              />
            </li>
          ) : (
            <li key={`${it.name}-${i}`} className="inv-own">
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
              {drink(it.name, () => ({ inventory: withoutOne(items, i) }))}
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
    <ECard kind="gear" type="Inventory">
      {list(true)}
      {list(false)}
      {editing === null && (
        <ItemForm label="Add an item" submit="Add" onSubmit={next => put([...items, next])} />
      )}
      {children}
    </ECard>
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
        if (e.key === 'Escape' && onCancel) onCancel()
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
                disabled={qty <= 1}
                onClick={() => setQty(n => Math.max(1, n - 1))}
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
                disabled={qty >= MAX_QTY}
                onClick={() => setQty(n => Math.min(MAX_QTY, n + 1))}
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
