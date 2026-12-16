/**
 * The Worker's module (`wrangler.jsonc`'s `main`): Discord's interactions
 * endpoint (`./worker.ts`) and the site's relay entrypoint (`./relay.ts`), kept
 * apart so tests import the endpoint without workerd's `cloudflare:workers`.
 */

export { Relay } from './relay'
export { default } from './worker'
