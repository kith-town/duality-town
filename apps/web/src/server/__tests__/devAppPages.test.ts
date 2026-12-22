import { describe, expect, it } from 'bun:test'
import { devAppUrl } from '../devAppPages'

/** Addresses inside the apps on `astro dev` (`src/server/devAppPages.ts`). */

describe('devAppUrl', () => {
  it('answers an address inside an app with its page, keeping the query', () => {
    expect(devAppUrl('GET', '/build/c/abcd/')).toBe('/build/')
    expect(devAppUrl('HEAD', '/build/c/abcd/level')).toBe('/build/')
    expect(devAppUrl('GET', '/campaigns/g/abcd/?tab=notes')).toBe('/campaigns/?tab=notes')
  })

  it('leaves every other request alone', () => {
    for (const url of [
      '/build/',
      '/build',
      '/build/?a=b.c',
      '/campaigns/',
      '/builder/x/',
      '/classes/bard/',
      '/build/app.js',
      '/src/build/c/x/'
    ])
      expect(devAppUrl('GET', url)).toBe(url)
    expect(devAppUrl('POST', '/build/c/abcd/')).toBe('/build/c/abcd/')
  })
})
