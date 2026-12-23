/**
 * What floats over a page: the stop sign, Undo and Roll, and what is said for a moment at the foot
 * of the window. It all hangs from one strip before the footer (`#afloat` in Base.astro), which
 * keeps to the window's foot and comes to rest over the footer, never on it (styles/afloat.css).
 */
import { type ReactNode, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

export function Afloat({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<Element | null>(null)
  useEffect(() => {
    const find = () => setHost(document.getElementById('afloat'))
    find()
    // An app can start while the page's foot is still on its way.
    document.addEventListener('DOMContentLoaded', find)
    return () => document.removeEventListener('DOMContentLoaded', find)
  }, [])
  return host && createPortal(children, host)
}
