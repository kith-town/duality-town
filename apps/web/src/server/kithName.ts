import { MAX_NAME } from '../table/protocol'

/** A name as a live table keeps it, never half of a character that takes two. */
export const kept = (name: string): string =>
  name
    .trim()
    .slice(0, MAX_NAME)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trim()
