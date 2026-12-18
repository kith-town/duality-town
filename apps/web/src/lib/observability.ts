/**
 * Browser error reporting for the whole site, on the Kith Framework
 * (`kithtown/worker/errors/browser`).
 *
 * Cloudflare has no browser error tracking, so the page posts its errors to
 * its own Worker at `ERROR_REPORT_PATH` (`handleErrorReport` in `worker.ts`),
 * which logs each as an `Error` for Workers Issues. Reported: uncaught errors
 * and unhandled rejections, caught errors passed to {@link captureException}
 * (the Demiplane importer failing on a PDF), and a code-split chunk that failed
 * to load, which also reloads the page once (only where sessionStorage can
 * record it, so a page that cannot remember a reload never loops).
 *
 * Never sent: the page's query or hash, anything a player wrote, any file's
 * contents. Production builds only; it never throws and never retries.
 */
import {
  ABANDONED_VIEW_TRANSITIONS,
  type BrowserObservabilityConfig,
  createBrowserObservability,
  ERROR_REPORT_PATH,
} from 'kithtown/worker/errors/browser'

export { ERROR_REPORT_PATH }

/**
 * Noise beyond the kit's own, matched as substrings of `${name}: ${message}`: the
 * browser abandoning its own cross-document view transition, and any error from
 * the `window.ethereum` a wallet extension injects. A filtered error is never seen again.
 */
export const IGNORE_ERRORS: readonly string[] = [...ABANDONED_VIEW_TRANSITIONS, 'window.ethereum']

/** This site's reporter; tests pass their own transport. */
export const siteObservability = (config: BrowserObservabilityConfig = {}) =>
  createBrowserObservability({
    ...config,
    ignoreErrors: [...IGNORE_ERRORS, ...(config.ignoreErrors ?? [])],
  })

const observability = siteObservability()

/** Starts reporting in a production build; call once per page (`Base.astro`). */
export function initBrowserObservability(): void {
  if (!import.meta.env.PROD) return
  observability.init({ endpoint: ERROR_REPORT_PATH, release: import.meta.env.PUBLIC_COMMIT_REF })
  observability.installChunkRecovery()
}

/** Reports a caught error; a no-op in dev and before init. */
export const captureException = observability.captureException
