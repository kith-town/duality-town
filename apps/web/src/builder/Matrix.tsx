/**
 * The one list every choice of the wizard is made from: a row to an option, its numbers in columns.
 * A row opens, to be read in full and taken there; one that says everything itself is taken where it
 * stands. Choosing changes a row's tint and its mark, never its size. To the keyboard the list is
 * one stop: the arrows move between its rows and what can be pressed in them.
 */
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Md } from './marks'
import { Note } from './Note'
import type { Peek } from './usePeek'

export type Col = {
  head: ReactNode
  /** How the cell is set: a number, a word or two, running text, or what can be pressed. */
  kind?: 'num' | 'tag' | 'text' | 'cell'
  /** What the cell's value is, said before it: heard by a screen reader, shown on a phone. */
  label?: string
}
export type Row = {
  id: string
  /** Taken, or half taken (a class with no subclass yet, one feature of an ancestry). */
  state?: 'on' | 'part' | undefined
  disabled?: boolean
  /** What stands before the name, on a row that is not itself a choice. */
  lead?: ReactNode
  onPick?: () => void
  /** Chosen where it stands: the row says all there is to read. */
  direct?: boolean
  /** The name first, then a cell to each column after it. */
  cells: ReactNode[]
}

const STOPS = 'button.mx-pick:not(:disabled), button.mx-cell:not(:disabled)'
const stopsOf = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>(STOPS)]

export function Matrix({
  label,
  name,
  cols,
  tpl,
  rows,
  peek,
  full,
  note,
  className = ''
}: {
  label: string
  /** The first column's heading. */
  name: ReactNode
  cols: Col[]
  /** grid-template-columns where there is room for columns, the name's first. */
  tpl: string
  rows: Row[]
  /** With it, a row opens to be read in full; without, a row is chosen where it stands. */
  peek?: Peek
  /** Rules as long as they are, on lines of their own under a row's numbers. */
  full?: boolean
  /** Over the rows: why they are closed, or what shows only some of them. */
  note?: ReactNode
  className?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const opens = (row: Row) => !!row.onPick && !!peek && !row.direct
  const act = (row: Row) => (opens(row) ? () => peek?.now(row.id) : row.onPick)
  const [tab, setTab] = useState<string | null>(null)
  const open = rows.filter(r => !r.disabled)
  const home = open.find(r => r.id === tab)?.id ?? open.find(r => r.state)?.id ?? open[0]?.id
  // One tab stop: the row last focused, else the chosen row, else the first.
  useEffect(() => {
    const el = box.current
    if (!el) return
    for (const b of el.querySelectorAll<HTMLElement>(STOPS)) b.tabIndex = -1
    const row = [...el.querySelectorAll<HTMLElement>('.mx-row')].find(r => r.dataset.id === home)
    const stop = row?.querySelector<HTMLElement>(STOPS)
    if (stop) stop.tabIndex = 0
  })
  const onKey = (e: React.KeyboardEvent) => {
    const at = e.target as HTMLElement
    if (!at.matches?.(STOPS)) return
    const row = at.closest<HTMLElement>('.mx-row')
    const area = at.closest('.wz-scroll') ?? box.current
    if (!row || !area) return
    const col = stopsOf(row).indexOf(at)
    const all = [...area.querySelectorAll<HTMLElement>('.mx-row')].filter(r =>
      r.querySelector(STOPS)
    )
    const y = all.indexOf(row)
    const go = (r: HTMLElement | undefined, x: number) => {
      const stops = r ? stopsOf(r) : []
      const to = stops[Math.max(0, Math.min(stops.length - 1, x))]
      if (!to) return
      e.preventDefault()
      to.focus()
    }
    if (e.key === 'ArrowDown') go(all[y + 1], col)
    else if (e.key === 'ArrowUp') go(all[y - 1], col)
    else if (e.key === 'ArrowRight') go(row, col + 1)
    else if (e.key === 'ArrowLeft') go(row, col - 1)
    else if (e.key === 'Home') go(all[0], 0)
    else if (e.key === 'End') go(all[all.length - 1], 0)
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a grid of rows
    <div
      ref={box}
      data-list={label}
      className={`mx ${full ? 'full ' : ''}${className}`.trim()}
      style={{ '--cols': tpl } as React.CSSProperties}
      role="group"
      aria-label={`${label}. Arrow keys move between rows.`}
      onKeyDown={onKey}
      onFocus={e => {
        const id = (e.target as HTMLElement).closest<HTMLElement>('.mx-row')?.dataset.id
        if (id) setTab(id)
      }}
    >
      {note && <div className="mx-note">{note}</div>}
      {rows.length > 0 && (
        <div className="mx-head" aria-hidden="true">
          <span>{name}</span>
          {cols.map((col, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the columns never change places
            <span key={i} className={col.kind && `c-${col.kind}`}>
              {col.head}
            </span>
          ))}
        </div>
      )}
      {rows.map(row => (
        // biome-ignore lint/a11y/useKeyWithClickEvents: the name's button is the keyboard's way in
        // biome-ignore lint/a11y/noStaticElementInteractions: the row only widens that button's target
        <div
          key={row.id}
          data-id={row.id}
          className={[
            'mx-row',
            row.state,
            row.disabled && 'off',
            row.onPick && !row.disabled && 'pickable',
            opens(row) && 'opens'
          ]
            .filter(Boolean)
            .join(' ')}
          onClick={e => {
            // A note opened from the row lies in it, and is only read.
            if (!row.disabled && !(e.target as Element).closest('.tell-note')) act(row)?.()
          }}
        >
          <div className="c-name">
            {row.onPick ? (
              <button
                type="button"
                className="mx-pick"
                aria-pressed={row.state === 'on' ? true : row.state === 'part' ? 'mixed' : false}
                disabled={row.disabled}
                onClick={e => {
                  e.stopPropagation()
                  act(row)?.()
                }}
              >
                {!opens(row) && <span className="mx-dot" />}
                <span className="mx-name">{row.cells[0]}</span>
              </button>
            ) : (
              <span className="mx-pick">
                {row.lead}
                <span className="mx-name">{row.cells[0]}</span>
              </span>
            )}
          </div>
          {cols.map((col, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the columns never change places
            <div key={i} className={col.kind && `c-${col.kind}`}>
              {col.label && <span className="mx-l">{col.label} </span>}
              {row.cells[i + 1]}
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

/** Rules text on one line: paragraphs run on, and so do the items of a list. */
const flat = (text: string) => text.replace(/\n\s*[-*] /g, ' ').replace(/\n+/g, ' ')

/** A feature in a row: its name and its rule, or the name alone, with the rule on hover. */
export function Rule({
  f,
  short,
  plain,
  taken
}: {
  f: { name: string; text: string } | null | undefined
  short?: boolean
  /** Text a player wrote: shown as it is, never as Markdown. */
  plain?: boolean
  /** This feature is taken, and the row's other is not. */
  taken?: boolean
}) {
  if (!f) return null
  const mark = taken && <b> ✓</b>
  if (short)
    return (
      <span className="mx-text">
        <Note glance title={f.name} text={plain ? f.text : <Md text={f.text} />}>
          {f.name}
        </Note>
        {mark}
      </span>
    )
  return (
    <span className="mx-text">
      <b>
        {f.name}
        {!mark && ':'}
      </b>
      {mark} {plain ? flat(f.text) : <Md inline text={flat(f.text)} />}
    </span>
  )
}
