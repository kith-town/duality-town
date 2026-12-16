import { describe, expect, test } from 'bun:test'
import { mappingProblems } from 'kithtown/worker/activity/mappings'
import { activityLinkTarget, SITE_ORIGIN } from '../activity/frame'
import { ACTIVITY_MAPPINGS } from '../activity/mappings'

const FRAME = `https://${ACTIVITY_MAPPINGS.clientId}.discordsays.com`

describe('the Discord Activity', () => {
  test('its URL Mappings are well formed and name only this site', () => {
    expect(mappingProblems(ACTIVITY_MAPPINGS)).toEqual([])
  })

  test('a Campaigns link moves the app inside the frame', () => {
    expect(activityLinkTarget('/campaigns/t/abc/', FRAME)).toEqual({
      kind: 'route',
      path: '/campaigns/t/abc/',
    })
    expect(activityLinkTarget(`${SITE_ORIGIN}/campaigns/`, FRAME)).toEqual({
      kind: 'route',
      path: '/campaigns/',
    })
  })

  test('any other page opens outside Discord, on the site', () => {
    expect(activityLinkTarget('/build/c/abc/', FRAME)).toEqual({
      kind: 'outside',
      url: `${SITE_ORIGIN}/build/c/abc/`,
    })
    expect(activityLinkTarget('/license/', FRAME)).toEqual({
      kind: 'outside',
      url: `${SITE_ORIGIN}/license/`,
    })
    expect(activityLinkTarget('https://www.daggerheart.com', FRAME)).toEqual({
      kind: 'outside',
      url: 'https://www.daggerheart.com/',
    })
  })
})
