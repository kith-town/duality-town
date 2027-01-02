/** The SRD's loot and consumables (p.75-81), to find and put in the bag with their rules. */
import { useState } from 'react'
import { type Item, item, MAX_QTY } from './character'
import { CONSUMABLES, ITEMS } from './data'
import { Mini } from './Mini'
import { potionOf } from './selfCare'
import { Facet } from './trayParts'
import { Window } from './Window'

const KINDS = { loot: ['Loot', ITEMS], consumables: ['Consumables', CONSUMABLES] } as const
type Kind = keyof typeof KINDS

const plain = (text: string) => text.replace(/\*/g, '')

/** The bag with one more of an SRD item: one it holds already is counted up. */
export function withItem(items: Item[], name: string, text: string): Item[] {
  const at = items.findIndex(x => x.name.toLowerCase() === name.toLowerCase())
  // What a potion does is beside its name already.
  if (at < 0) return [...items, item(name, potionOf(name) ? '' : plain(text))]
  return items.map((x, i) => (i === at ? { ...x, qty: Math.min(MAX_QTY, x.qty + 1) } : x))
}

export function ItemPicker({
  items,
  put,
  close
}: {
  items: Item[]
  put: (items: Item[]) => void
  close: () => void
}) {
  const [kind, setKind] = useState<Kind>('loot')
  const [asked, setAsked] = useState('')
  const words = asked.toLowerCase().split(/\s+/).filter(Boolean)
  // A search looks through both lists, so no one has to know which an item is in.
  const list = (words.length ? [...ITEMS, ...CONSUMABLES] : [...KINDS[kind][1]])
    .filter(x => words.every(w => `${x.name} ${x.text}`.toLowerCase().includes(w)))
    .sort((a, b) => a.name.localeCompare(b.name))
  const held = (name: string) =>
    items.find(x => x.name.toLowerCase() === name.toLowerCase())?.qty ?? 0
  return (
    <Window title="Items" close={close}>
      <input
        type="search"
        value={asked}
        placeholder="Search loot and consumables"
        aria-label="Search loot and consumables"
        onChange={e => setAsked(e.target.value)}
      />
      {words.length === 0 && (
        <div className="feed">
          {(Object.keys(KINDS) as Kind[]).map(k => (
            <Facet key={k} on={kind === k} onClick={() => setKind(k)}>
              {KINDS[k][0]}
            </Facet>
          ))}
        </div>
      )}
      <ul className="offers">
        {list.map(x => (
          <li key={x.slug}>
            <span>
              <b>{x.name}</b>
              {held(x.name) > 0 && <span className="of"> {held(x.name)} in your bag</span>}
              <small>{plain(x.text)}</small>
            </span>
            <Mini label={`Add ${x.name}`} onClick={() => put(withItem(items, x.name, x.text))}>
              Add
            </Mini>
          </li>
        ))}
      </ul>
      {list.length === 0 && <p className="says">Nothing matches.</p>}
    </Window>
  )
}
