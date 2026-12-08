/**
 * Browser error reporting for the whole site, as salvageunion.io's
 * (SU-SRD `src/lib/browserObservability.ts`).
 *
 * Cloudflare has no browser error tracking, so the page posts its errors to
 * its own Worker at `ERROR_REPORT_PATH` (`handleErrorReport`,
 * `src/server/errors.ts`), which logs each as an `Error` for Workers Issues.
 *
 * What is reported:
 *
 * - uncaught errors and unhandled rejections, through the window's `error`
 *   and `unhandledrejection` events (React 19 sends a render crash no
 *   boundary caught there too);
 * - caught errors, through {@link captureException}: catching is what keeps
 *   an error from those events, so a caught failure that is ours to fix (the
 *   Demiplane importer failing on a PDF) is passed here;
 * - a code-split chunk that failed to load, through {@link installChunkRecovery},
 *   which also reloads the page once (a page left open across a deploy).
 *
 * What is never sent: the page's query or hash (a character's id is in the
 * hash), anything a player wrote, any file's contents. Production builds only;
 * it never throws and never retries, and at most {@link MAX_REPORTS_PER_PAGE}
 * leave one page.
 */

import { ERROR_REPORT_PATH, type ErrorReport } from '../server/errors'

export { ERROR_REPORT_PATH }

type CaptureOptions = {
  /** A stable name for the condition; never an id, a hash or anything per event. */
  fingerprint?: string[]
  /** Short labels, logged with the event. */
  tags?: Record<string, string>
}

export const MAX_REPORTS_PER_PAGE = 20

/**
 * Browser noise that is not the site's to fix, matched as substrings of
 * `${name}: ${message}`. The bar is high: a filtered error is never seen again.
 *
 * - `ResizeObserver loop`: the spec's own loop guard, not a failure.
 * - `Script error.`: a cross-origin script's error, masked to nothing.
 * - `__gCrWeb`, `__firefox__`, `window.ethereum`: iOS browsers' injected scripts.
 * - The view-transition rejections: the browser abandoning its own
 *   cross-document transition when a second navigation supersedes it.
 */
const BROWSER_NOISE = [
  'ResizeObserver loop',
  'NonError: Script error.',
  '__gCrWeb',
  '__firefox__',
  'window.ethereum',
  'Transition was skipped',
  'Skipping view transition',
  'Transition was aborted because of invalid state',
]

const EXTENSION_SCHEMES = ['chrome-extension://', 'moz-extension://', 'safari-web-extension://']

/** Whether a stack is wholly a browser extension's own. */
function isExtensionStack(stack: string | undefined): boolean {
  if (!stack) return false
  const urls = stack.match(/[a-z-]+:\/\/[^\s)]+/g) ?? []
  const fromExtension = (url: string) => EXTENSION_SCHEMES.some((s) => url.startsWith(s))
  return urls.some(fromExtension) && urls.every(fromExtension)
}

const MAX_MESSAGE_CHARS = 1_000
const MAX_STACK_CHARS = 8_000
const MAX_CONTEXT_CHARS = 2_000

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text
}

function describe(error: unknown): Pick<ErrorReport, 'name' | 'message' | 'stack'> {
  if (error instanceof Error) {
    return {
      name: error.name || 'Error',
      message: clip(error.message, MAX_MESSAGE_CHARS),
      stack: error.stack ? clip(error.stack, MAX_STACK_CHARS) : undefined,
    }
  }
  let message: string
  try {
    message = typeof error === 'string' ? error : (JSON.stringify(error) ?? String(error))
  } catch {
    message = String(error)
  }
  return { name: 'NonError', message: clip(message, MAX_MESSAGE_CHARS) }
}

function boundedContext(
  context: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!context) return undefined
  try {
    const json = JSON.stringify(context)
    return json.length <= MAX_CONTEXT_CHARS ? context : { truncated: clip(json, MAX_CONTEXT_CHARS) }
  } catch {
    return { unserialisable: true }
  }
}

/** The page without its query or hash. */
function currentPage(): string | undefined {
  const location = (globalThis as { location?: Location }).location
  return location ? `${location.origin}${location.pathname}` : undefined
}

function beacon(endpoint: string, body: string): void {
  const nav = (globalThis as { navigator?: Navigator }).navigator
  if (nav?.sendBeacon?.(endpoint, new Blob([body], { type: 'application/json' }))) return
  void fetch(endpoint, {
    method: 'POST',
    body,
    headers: { 'content-type': 'application/json' },
    keepalive: true,
  }).catch(() => {
    // Reporting must never become the error.
  })
}

/** sessionStorage key: when this tab last reloaded for a missing chunk. */
const CHUNK_RELOAD_KEY = 'duality.chunk-reload-at'
/** A second chunk failure inside this window is left to surface, so a reload never loops. */
const RELOAD_COOLDOWN_MS = 20_000

type ChunkRecoveryDeps = {
  target?: EventTarget
  storage?: Storage
  reload?: () => void
  now?: () => number
}

export type BrowserObservability = {
  init(env: {
    endpoint: string
    release?: string
    target?: EventTarget
    transport?: (endpoint: string, body: string) => void
  }): () => void
  captureException(
    error: unknown,
    context?: Record<string, unknown>,
    options?: CaptureOptions,
  ): void
  installChunkRecovery(deps?: ChunkRecoveryDeps): () => void
}

/** One page's reporter. Before `init`, `captureException` is a silent no-op. */
export function createBrowserObservability(): BrowserObservability {
  let transport = beacon
  let endpoint: string | null = null
  let release: string | undefined
  let sent = 0
  let reloadScheduled = false
  const reported = new WeakSet<object>()

  function captureException(
    error: unknown,
    context?: Record<string, unknown>,
    options?: CaptureOptions,
  ): void {
    if (endpoint === null || reloadScheduled || sent >= MAX_REPORTS_PER_PAGE) return
    if (typeof error === 'object' && error !== null) {
      if (reported.has(error)) return
      reported.add(error)
    }
    const described = describe(error)
    const label = `${described.name}: ${described.message}`
    if (BROWSER_NOISE.some((fragment) => label.includes(fragment))) return
    if (isExtensionStack(described.stack)) return
    const report: ErrorReport = {
      ...described,
      url: currentPage(),
      release,
      context: boundedContext(context),
      tags: options?.tags,
      fingerprint: options?.fingerprint,
    }
    sent += 1
    try {
      transport(endpoint, JSON.stringify(report))
    } catch {
      // Dropped.
    }
  }

  return {
    init(env) {
      if (endpoint !== null) return () => undefined
      endpoint = env.endpoint
      release = env.release || undefined
      if (env.transport) transport = env.transport
      const target = env.target ?? globalThis
      const onError = (event: Event) => {
        const { error, message } = event as ErrorEvent
        captureException(error ?? message, undefined, { tags: { handler: 'error' } })
      }
      const onRejection = (event: Event) => {
        captureException((event as PromiseRejectionEvent).reason, undefined, {
          tags: { handler: 'unhandledrejection' },
        })
      }
      target.addEventListener('error', onError)
      target.addEventListener('unhandledrejection', onRejection)
      return () => {
        target.removeEventListener('error', onError)
        target.removeEventListener('unhandledrejection', onRejection)
        endpoint = null
      }
    },
    captureException,
    installChunkRecovery(deps = {}) {
      const target = deps.target ?? globalThis
      const storage = deps.storage ?? (globalThis as { sessionStorage?: Storage }).sessionStorage
      const reload = deps.reload ?? (() => globalThis.location.reload())
      const now = deps.now ?? Date.now
      const onPreloadError = (event: Event) => {
        if (reloadScheduled) {
          event.preventDefault()
          return
        }
        const error = (event as Event & { payload?: unknown }).payload ?? event
        const at = now()
        let last = 0
        try {
          last = Number(storage?.getItem(CHUNK_RELOAD_KEY)) || 0
        } catch {
          // Storage denied: no record, so recovery may reload.
        }
        const since = at - last
        const willReload = since >= RELOAD_COOLDOWN_MS
        // A fixed fingerprint: the message names a bundle hash, new each deploy.
        captureException(
          error,
          { recovered: willReload },
          { fingerprint: ['chunk-preload-error'], tags: { recovered: String(willReload) } },
        )
        if (!willReload) return
        reloadScheduled = true
        try {
          storage?.setItem(CHUNK_RELOAD_KEY, String(at))
        } catch {
          // We lose the loop guard, not the recovery.
        }
        event.preventDefault()
        reload()
      }
      target.addEventListener('vite:preloadError', onPreloadError)
      return () => target.removeEventListener('vite:preloadError', onPreloadError)
    },
  }
}

const observability = createBrowserObservability()

/** Starts reporting in a production build; call once per page (`Base.astro`). */
export function initBrowserObservability(): void {
  if (!import.meta.env.PROD) return
  observability.init({ endpoint: ERROR_REPORT_PATH, release: import.meta.env.PUBLIC_COMMIT_REF })
  observability.installChunkRecovery()
}

/** Reports a caught error; a no-op in dev and before init. */
export const captureException = observability.captureException
