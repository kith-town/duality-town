/** The day it is where the person is, as `2026-12-24`: a session in the evening is that evening's, not UTC's next day. */
export function localDay(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}
