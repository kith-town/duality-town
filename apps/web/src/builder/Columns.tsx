/**
 * The Sheet page's columns, by the room they have. Wide: features, then the loadout two
 * across, with the vault under its first stack and the gear under its second. Two columns:
 * features, then the cards over the gear. One: the cards, the features, then the gear.
 */
import { SheetColumns } from 'kithtown/ui/react/sheet-columns'
import { useCallback, useState } from 'react'
import { createPortal } from 'react-dom'
import { DeckColumn } from './DeckColumn'
import type { Desk } from './desk'
import { GearColumn, GearPane } from './GearColumn'
import { StateColumn } from './StateColumn'
import { useWidth } from './useWidth'

/** Three columns of cards, in rem: narrower, a card's name and type take a line each. */
const WIDE = 52.5
const TWO = 34.75

export function Columns({
  desk,
  paper,
  printing
}: {
  desk: Desk
  /** Off the Sheet page: there for paper only. */
  paper: boolean
  printing: boolean
}) {
  const [ref, width] = useWidth()
  // The paper lays its own columns: one run of cards, in reading order.
  const wide = !printing && width >= WIDE
  const shape = wide ? ' wide' : !printing && width >= TWO ? ' two' : ''
  // The gear moves between columns whole, so what is half typed in it stays.
  const [host] = useState(() => {
    const el = document.createElement('div')
    el.className = 'gear-host'
    return el
  })
  const hold = useCallback(
    (place: HTMLDivElement | null) => {
      place?.appendChild(host)
    },
    [host]
  )
  const gear = <div className="gear-host" ref={hold} />
  const state = <StateColumn key="state" desk={desk} />
  return (
    <div ref={ref} className={paper ? 'print-only' : undefined}>
      <SheetColumns className={`sheet-body${shape}`}>
        {shape && state}
        <DeckColumn key="deck" desk={desk} across={wide} gear={gear} />
        {!shape && state}
        {!wide && (
          <GearColumn key="gear" desk={desk}>
            {gear}
          </GearColumn>
        )}
      </SheetColumns>
      {createPortal(<GearPane desk={desk} />, host)}
    </div>
  )
}
