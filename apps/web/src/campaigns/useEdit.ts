import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'

/** Runs something once the press in progress is over, or at once: what moves then moves under no pointer. */
export function useAfterPress(): (run: () => void) => void {
  const pressed = useRef(false)
  const waiting = useRef<(() => void)[]>([])
  useEffect(() => {
    const down = () => {
      pressed.current = true
    }
    const up = () => {
      setTimeout(() => {
        pressed.current = false
        for (const run of waiting.current.splice(0)) run()
      })
    }
    document.addEventListener('mousedown', down, true)
    document.addEventListener('mouseup', up, true)
    return () => {
      document.removeEventListener('mousedown', down, true)
      document.removeEventListener('mouseup', up, true)
    }
  }, [])
  return useCallback(run => {
    if (pressed.current) waiting.current.push(run)
    else run()
  }, [])
}

/**
 * Words that turn into fields while they are edited. What is typed is saved as it is typed, so there
 * is nothing to press at the end: leaving the box, Escape, or Enter in a line of text is done with it.
 */
export function useEdit<T extends HTMLElement>({
  start = false,
  onDone
}: {
  /** New, with nothing in it yet: open at once. */
  start?: boolean
  onDone?: () => void
} = {}): {
  editing: boolean
  open: () => void
  /** What holds the fields, and the words at rest. */
  box: RefObject<T | null>
  /** What opens it, where the keyboard goes back to. */
  opener: RefObject<HTMLButtonElement | null>
} {
  const [editing, setEditing] = useState(start)
  const box = useRef<T>(null)
  const opener = useRef<HTMLButtonElement>(null)
  /** Closed by a key: the focus goes back to what opened it. */
  const byKey = useRef(false)
  const done = useRef(onDone)
  useEffect(() => {
    done.current = onDone
  })
  useEffect(() => {
    if (!editing) {
      if (byKey.current) opener.current?.focus()
      byKey.current = false
      return
    }
    const el = box.current
    const field = el?.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')
    if (field && !el?.contains(document.activeElement)) {
      field.focus()
      if (field.type !== 'number' && field.type !== 'date')
        field.setSelectionRange(field.value.length, field.value.length)
    }
    // Closing moves what is under it, so a press outside is let through first: its click would
    // otherwise land on whatever came to stand there.
    let held = false
    let inside = false
    const close = () => {
      done.current?.()
      setEditing(false)
    }
    const leave = () => {
      if (held || inside || !document.hasFocus() || el?.contains(document.activeElement)) return
      close()
    }
    const down = (e: Event) => {
      held = true
      inside = e.target instanceof Node && !!el?.contains(e.target)
    }
    const up = () => {
      setTimeout(() => {
        held = false
        leave()
        // Only for the press it was: a phone's keyboard can close with no press at all.
        inside = false
      })
    }
    const out = () => {
      setTimeout(leave)
    }
    const key = (e: KeyboardEvent) => {
      // The Enter that takes a word an input method offers is not the end of the line (Safari
      // says so only by its code).
      const line = e.target instanceof HTMLInputElement
      if (e.key !== 'Escape' && !(e.key === 'Enter' && line)) return
      if (e.isComposing || e.keyCode === 229) return
      e.preventDefault()
      byKey.current = true
      close()
    }
    document.addEventListener('mousedown', down, true)
    document.addEventListener('mouseup', up, true)
    el?.addEventListener('focusout', out)
    el?.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', down, true)
      document.removeEventListener('mouseup', up, true)
      el?.removeEventListener('focusout', out)
      el?.removeEventListener('keydown', key)
    }
  }, [editing])
  // Gone with its page while it was open: what was typed still counts.
  const live = useRef(editing)
  useEffect(() => {
    live.current = editing
  }, [editing])
  useEffect(
    () => () => {
      if (live.current) done.current?.()
    },
    []
  )
  const open = useCallback(() => setEditing(true), [])
  return { editing, open, box, opener }
}
