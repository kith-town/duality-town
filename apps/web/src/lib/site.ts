/**
 * This site's own address, as the build is for it: https://duality.town, or
 * staging's (`PUBLIC_SITE_ORIGIN`, set by tools/workers-builds.ts). Kith.town's
 * is `KITH_SITE` (`kithtown/kith/core`), staging's in a staging build.
 */
export const SITE_ORIGIN: string = import.meta.env.PUBLIC_SITE_ORIGIN || 'https://duality.town'
