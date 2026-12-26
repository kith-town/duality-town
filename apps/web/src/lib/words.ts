/** `very close` → `Very close`. */
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/** The ranges, nearest first. */
export const RANGES = ['Melee', 'Very Close', 'Close', 'Far', 'Very Far'] as const
