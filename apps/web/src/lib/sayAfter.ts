import { say } from 'kithtown/ui/say'

/**
 * Says what a roll came to in place of what it marked. The page has one line for a screen reader,
 * the last words in it win, and the Undo message says the marks as it is drawn.
 */
export const sayAfter = (text: string) => void setTimeout(() => say(text))
