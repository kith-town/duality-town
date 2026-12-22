/**
 * Whether the page is going to paper now (its own Print button or the browser's),
 * and whether it goes empty, for pencil (`printSheet` in Share.tsx). What is folded
 * on screen opens in time for the paper.
 */
import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'

export type Printing = 'marked' | 'blank' | null

export function usePrinting(): Printing {
  const [printing, setPrinting] = useState<Printing>(null)
  useEffect(() => {
    const before = () => {
      const blank = document.documentElement.classList.contains('print-blank')
      flushSync(() => setPrinting(blank ? 'blank' : 'marked'))
    }
    const after = () => setPrinting(null)
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [])
  return printing
}
