import { describe, expect, test } from 'bun:test'
import { routeParts } from '../../lib/router'
import { BASE, href, parse } from '../store'

describe('sheet pages', () => {
  const at = (pathname: string) => parse(routeParts(BASE, { pathname }))
  test('a sheet has its pages, each its own address', () => {
    expect(at('/build/c/abc/')).toEqual({ view: 'sheet', id: 'abc', page: 'sheet' })
    for (const page of ['features', 'gear', 'story', 'log', 'party'] as const) {
      expect(at(`/build/c/abc/${page}/`)).toEqual({ view: 'sheet', id: 'abc', page })
      expect(href.sheetPage('abc', page)).toBe(`/build/c/abc/${page}/`)
    }
    expect(at('/build/c/abc/other/')).toEqual({ view: 'sheet', id: 'abc', page: 'sheet' })
  })
  test('an old share link keeps its pages on the token', () => {
    expect(at('/build/s/tok/')).toEqual({ view: 'shared', token: 'tok', page: 'sheet' })
    expect(at('/build/s/tok/log/')).toEqual({ view: 'shared', token: 'tok', page: 'log' })
    expect(href.shared('tok')).toBe('/build/s/tok/')
    expect(href.shared('tok', 'story')).toBe('/build/s/tok/story/')
  })
  test('a class page starts a character of its class', () => {
    expect(href.start('bard')).toBe('/build/?class=bard')
    expect(parse([], '?class=bard')).toEqual({ view: 'new', class: 'bard' })
    expect(parse([], href.start(null).slice('/build/'.length))).toEqual({
      view: 'new',
      class: null
    })
    expect(parse([], '')).toEqual({ view: 'roster' })
    expect(parse(['c', 'abc'], '?class=bard')).toMatchObject({ view: 'sheet' })
  })
  test('other sheet addresses are unchanged', () => {
    expect(at('/build/c/abc/level/')).toEqual({ view: 'level', id: 'abc' })
    expect(at('/build/c/abc/build/class/')).toEqual({ view: 'build', id: 'abc', step: 'class' })
  })
})
