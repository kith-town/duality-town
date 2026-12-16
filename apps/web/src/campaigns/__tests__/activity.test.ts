import { describe, expect, test } from 'bun:test'
import { mappingProblems } from 'kithtown/worker/activity/mappings'
import { activityLaunch, activityLinkTarget, SITE_ORIGIN } from '../activity/frame'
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

describe('the launch, across a reload inside the frame', () => {
  const memory = () => {
    const kept = new Map<string, string>()
    return {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    }
  }
  const at = (hostname: string, pathname: string, search = '') => ({
    hostname,
    pathname,
    search,
    hash: '',
  })
  const FRAME_HOST = `${ACTIVITY_MAPPINGS.clientId}.discordsays.com`

  test("Discord's launch is read from the address and kept", () => {
    const storage = memory()
    const moved: string[] = []
    const launch = activityLaunch(
      at(FRAME_HOST, '/', '?frame_id=f&instance_id=i'),
      storage,
      (url) => void moved.push(url),
    )
    expect(launch).toEqual({ frameId: 'f', instanceId: 'i' })
    expect(moved).toEqual([])
    // Reloaded on a page of the app, the launch comes back onto the address.
    const again = activityLaunch(at(FRAME_HOST, '/campaigns/g/x/'), storage, (url) =>
      moved.push(url),
    )
    expect(again).toEqual({ frameId: 'f', instanceId: 'i' })
    expect(moved).toEqual(['/campaigns/g/x/?frame_id=f&instance_id=i'])
  })

  test('the site itself is never the Activity', () => {
    const storage = memory()
    storage.setItem('dt.activity.launch', '?frame_id=f&instance_id=i')
    expect(activityLaunch(at('duality.town', '/campaigns/'), storage, () => undefined)).toBe(null)
    // A launch's query on the site is a shared link, not Discord's frame.
    expect(
      activityLaunch(
        at('duality.town', '/', '?frame_id=f&instance_id=i'),
        storage,
        () => undefined,
      ),
    ).toBe(null)
  })
})

describe("the frame's headers", () => {
  test("let only Discord and this Activity's own proxy frame Campaigns", async () => {
    const headers = await Bun.file(new URL('../../../public/_headers', import.meta.url)).text()
    const policies = headers.match(/frame-ancestors https:[^\n]+/g) ?? []
    expect(policies.length).toBe(2)
    for (const policy of policies)
      expect(policy).toBe(
        `frame-ancestors https://discord.com https://*.discord.com https://${ACTIVITY_MAPPINGS.clientId}.discordsays.com`,
      )
  })
})
