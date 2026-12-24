import { roving } from 'kithtown/ui/roving'
import { type RefObject, useEffect, useRef } from 'react'

/** Makes a row of buttons one Tab stop, with the arrow keys, Home and End between them. */
export function useRoving<T extends HTMLElement>(): RefObject<T | null> {
  const row = useRef<T>(null)
  useEffect(() => (row.current ? roving(row.current) : undefined), [])
  return row
}
