/**
 * Error reporting for the bot's Worker, as the site's (`apps/web/src/server/errors.ts`).
 * `observability.issues` (`wrangler.jsonc`) turns every `console.error` into a
 * Workers Issue, so a caught error is reported by logging it at error level.
 * `context` names the failing step (the command), never who ran it or what they typed.
 */
export function reportError(error: unknown, context?: Record<string, unknown>): void {
  const headline = error instanceof Error ? { message: headlineOf(error) } : {}
  console.error(error, { ...headline, ...context })
}

function headlineOf(error: Error): string {
  const text = `${error.name}: ${error.message}`
    .split('\n')
    .map((line) => line.trim())
    .join(' ')
  return text.length > 1_000 ? `${text.slice(0, 1_000)}…` : text
}
