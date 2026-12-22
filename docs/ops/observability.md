# Errors: where they show up and who hears about them

As salvageunion.io: Cloudflare's own tools, no third-party service.

## What is recorded

**Workers Issues** is the error tracker for both Workers, `duality-town` and
`duality-discord-bot` (`observability.issues` in each `cloudflare.config.ts`). With no SDK it
records an uncaught exception, a failed invocation, a `5xx` answer and any `console.error`,
and groups them into issues. Workers Logs and traces are on too, so each issue opens on the
request that raised it. The builds upload source maps, so the Worker's stacks name the source.

- **The site's Worker:** uncaught errors and 5xx answers on their own; a caught failure is
  reported with `reportError` (`kithtown/worker/errors`, the Kith Framework): Discord sign-in, portrait
  clean-up.
- **The bot:** a command that throws is reported with the same `reportError` (`kithtown/worker/errors`),
  tagged with the command's name.
- **The browser:** every page starts `initBrowserObservability()` (`Base.astro`,
  `apps/web/src/lib/observability.ts`, on `kithtown/worker/errors/browser`). Uncaught errors, unhandled rejections, a chunk that failed
  to load (the page reloads once) and the caught failures that are ours to fix (the Demiplane
  importer, a backup import, artwork) are posted to `/__errors`, which the Worker logs as an
  `Error` so Issues groups them with its own. Each carries the deployed commit
  (`PUBLIC_COMMIT_REF`). Browser stacks stay minified. At most 20 reports leave a page, and the
  Worker takes 30 a minute per address (`ERROR_REPORT_LIMIT`).

**Never logged:** a page's query or hash (a character's id is in the hash), a character's or
campaign's contents, notes or names, an uploaded file, what someone typed into the bot, an address.

The `observability` gate (gates.config.ts) fails a PR that turns any of this off.

## Where to look

Cloudflare dashboard → Workers & Pages → `duality-town` (or `duality-discord-bot`) → **Issues**
for grouped errors, **Observability** for the logs. Browser reports are the events with
`source: browser`. During an incident, `bunx cf observability tail --worker duality-town` streams them live.

## Alerts (dashboard, once per Worker)

Issues → **Automations** → **Add automation**: trigger _Occurrence threshold_ `1` (first
occurrence of a new issue), destination an email address, **Enabled**. Add a second with
_Recurrence after inactivity_ (e.g. 7 days) to hear when a fixed issue comes back. Mark an
issue **Resolved** after its fix deploys; a new occurrence reopens it.
