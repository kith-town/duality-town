import { say } from 'kithtown/ui/say'
import { useEffect, useRef } from 'react'

/** Says `text` to a screen reader each time `value` changes, but not as it is first drawn. */
export function useSaid(value: unknown, text: string): void {
  const was = useRef(value)
  useEffect(() => {
    if (was.current === value) return
    was.current = value
    say(text)
  }, [value, text])
}
