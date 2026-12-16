/**
 * The Discord Activity's URL Mappings, as the developer portal holds them
 * (discord.com/developers/applications/<clientId>/embedded/url-mappings).
 * Discord has no API to read them, so this list is the repo's copy: the
 * browser maps it (`./frame.ts`) and its test holds it to the kit's rules
 * (well formed, only this site's hosts, never a preview build). Change the
 * portal and this list together.
 */

import type { ActivityMappings } from 'kithtown/worker/activity/mappings'

export const ACTIVITY_MAPPINGS: ActivityMappings = {
  clientId: '1578917041828663308',
  hosts: ['duality.town'],
  mappings: [{ prefix: '/', target: 'duality.town', probe: '/robots.txt' }],
}
