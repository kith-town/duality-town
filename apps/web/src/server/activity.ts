/**
 * The site's root, which the Worker runs first (`cloudflare.config.ts`'s
 * `run_worker_first`) for the Discord Activity's launch. The portal's root URL
 * Mapping is this site (`src/campaigns/activity/mappings.ts`), and Discord
 * launches the Activity at `/` with its `frame_id` and `instance_id`. That
 * launch gets the Campaigns app's page, marked `data-activity` from the start
 * so the site's header and footer never show (the kit's `serveActivityLaunch`);
 * the app sees the launch and runs as the Activity (`src/campaigns/activity/`).
 * Every other visit gets the home page.
 */

import { serveActivityLaunch } from 'kithtown/worker/activity'

type Assets = { fetch(request: Request): Promise<Response> }

/** The page's `<html>`, marked as the Activity's. */
export function markActivity(html: string): string {
  return html.replace(/<html(\s|>)/, '<html data-activity$1')
}

/** The root's answer: the Campaigns page for Discord's launch, else the home page. */
export async function serveRoot(request: Request, assets: Assets): Promise<Response> {
  return (
    (await serveActivityLaunch(request, assets, {
      appPath: '/campaigns/',
      rewrite: markActivity
    })) ?? assets.fetch(request)
  )
}
