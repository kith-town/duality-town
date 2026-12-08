/**
 * Error reporting for the Worker, and the endpoint that brings the browser's
 * errors into it, as salvageunion.io's (SU-SRD `src/worker/errorReports.ts`).
 *
 * ## Workers Issues is the error tracker
 *
 * Both Workers turn on `observability.issues` (`wrangler.jsonc`). Issues
 * records, with no SDK, an uncaught exception, a `5xx` the Worker returns and
 * any `console.error`, and groups them into issues that the dashboard can
 * alert on. `upload_source_maps` makes the Worker's own stacks point at the
 * source. So a Worker reports a handled error by logging it: {@link reportError}.
 *
 * ## The errors Cloudflare cannot see
 *
 * Cloudflare has no browser error tracking. The site posts the browser's
 * errors to its own Worker ({@link handleErrorReport}, at
 * {@link ERROR_REPORT_PATH}), which logs each one as an `Error` so Issues
 * groups it like the Worker's own. Those stacks stay minified.
 *
 * Never logged: a page's query or hash (a character's id is in the hash), a
 * character's or campaign's body, notes, names or files, an address.
 */

/**
 * Report an error the Worker caught and turned into an answer. Logging at
 * error level is what makes Issues record it, and it lands in Workers Logs at
 * the same time. `context` holds only what identifies the failing step, never
 * what a player wrote.
 */
export function reportError(error: unknown, context?: Record<string, unknown>): void {
  // The first line rides along as `message`, which Workers Logs shows as the
  // event's message; a message that spans lines would otherwise show only frames.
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

/** A Workers rate limiting binding (`ratelimits` in `wrangler.jsonc`). */
export type RateLimiter = {
  limit(options: { key: string }): Promise<{ success: boolean }>
}

/** Where the browser posts its errors: same origin. */
export const ERROR_REPORT_PATH = '/__errors'

/** The largest report the endpoint reads; the browser clips well under it. */
const MAX_REPORT_BYTES = 16 * 1024

/** What the browser posts (`src/lib/observability.ts`). */
export type ErrorReport = {
  name: string
  message: string
  stack?: string
  /** The page, without its query or hash. */
  url?: string
  /** The deployed commit. */
  release?: string
  context?: Record<string, unknown>
  tags?: Record<string, string>
  /**
   * A stable name for a condition whose message varies per event (a bundle
   * hash); it becomes the logged error's message, so Issues groups them.
   */
  fingerprint?: string[]
}

function noStore(status: number, headers?: Record<string, string>): Response {
  return new Response(null, { status, headers: { 'cache-control': 'no-store', ...headers } })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringRecord(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined
  const entries = Object.entries(value).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  )
  return entries.length > 0 ? Object.fromEntries(entries) : undefined
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/** The page without its query or hash, whatever the browser sent. */
function bareUrl(value: unknown): string | undefined {
  const url = optionalString(value)
  return url?.replace(/[?#].*$/, '')
}

/** A posted body as an {@link ErrorReport}, or null when it is not one. */
export function parseErrorReport(value: unknown): ErrorReport | null {
  if (!isRecord(value) || typeof value.message !== 'string') return null
  const fingerprint = Array.isArray(value.fingerprint)
    ? value.fingerprint.filter((part): part is string => typeof part === 'string')
    : []
  return {
    name: optionalString(value.name) ?? 'Error',
    message: value.message,
    stack: optionalString(value.stack),
    url: bareUrl(value.url),
    release: optionalString(value.release),
    context: isRecord(value.context) ? value.context : undefined,
    tags: stringRecord(value.tags),
    fingerprint: fingerprint.length > 0 ? fingerprint : undefined,
  }
}

/** An `Error` standing in for one thrown in the browser, so Issues reads it as its own. */
function remoteError(name: string, message: string, stack: string | undefined): Error {
  const error = new Error(message)
  error.name = name
  error.stack = stack ?? `${name}: ${message}`
  return error
}

function errorOfReport(report: ErrorReport): Error {
  if (report.fingerprint) return remoteError(report.name, report.fingerprint.join(' '), undefined)
  return remoteError(report.name, report.message, report.stack)
}

/**
 * Answer the browser's error report: log it as an error, answer `204`. Never a
 * `5xx`, which Issues would record as a failure of this endpoint. Bounded by
 * the body's size, its shape and, when bound, a per-address rate limit (the
 * address is the limiter's key only, and is not logged).
 */
export async function handleErrorReport(
  request: Request,
  options: { app: string; limiter?: RateLimiter },
): Promise<Response> {
  if (request.method !== 'POST') return noStore(405, { allow: 'POST' })

  if (options.limiter) {
    const key = request.headers.get('cf-connecting-ip') ?? 'unknown'
    const { success } = await options.limiter.limit({ key })
    if (!success) return noStore(429)
  }

  if (Number(request.headers.get('content-length') ?? 0) > MAX_REPORT_BYTES) return noStore(413)
  const body = await request.text()
  if (body.length > MAX_REPORT_BYTES) return noStore(413)

  let report: ErrorReport | null
  try {
    report = parseErrorReport(JSON.parse(body))
  } catch {
    report = null
  }
  if (report === null) return noStore(400)

  console.error(errorOfReport(report), {
    source: 'browser',
    app: options.app,
    url: report.url,
    release: report.release,
    tags: report.tags,
    context: report.context,
    ...(report.fingerprint ? { message: report.message } : {}),
    userAgent: request.headers.get('user-agent') ?? undefined,
  })
  return noStore(204)
}
