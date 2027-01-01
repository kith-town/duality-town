import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import type { LocalChange } from 'kithtown/saving/browser'
import { testSql } from '../../server/__tests__/db'
import type { Identity } from '../../server/auth/index'
import { handleCharacters } from '../../server/characters'
import { AUTH_PATHS } from '../auth/paths'
import { refreshSession } from '../auth/session'
import { createAccountList } from '../savedList'

type Item = { id: string; version: 1; updatedAt: number; text?: string }

const globals = ['window', 'localStorage', 'document', 'fetch'] as const
const real = globals.map(g => [g, Object.getOwnPropertyDescriptor(globalThis, g)] as const)
const storage = new Map<string, string>()

/** Who the Worker says is signed in, and whether it takes saves; the routes are the real ones. */
let who: string | null = null
let saves = true
let sql = testSql()

const ORIGIN = 'https://duality.town'
/** An address of its own: the site's own list, if another test started it, is not this one. */
const API = '/api/things/'
const me = (): Identity | null =>
  who === null ? null : { accountId: who, discordId: who, name: who, avatarUrl: null, admin: false }

async function worker(url: string, init: RequestInit = {}): Promise<Response> {
  if (url === AUTH_PATHS.session)
    return new Response(JSON.stringify({ account: who }), { status: who ? 200 : 401 })
  if (!url.startsWith(API)) return new Response('{}', { status: 404 })
  if (!saves && init.method) return new Response('{}', { status: 500 })
  const headers = new Headers(init.headers)
  headers.set('origin', ORIGIN)
  const request = new Request(`${ORIGIN}${url.replace(API, '/api/characters/')}`, {
    ...init,
    headers
  })
  return (
    (await handleCharacters(request, sql, async () => me())) ?? new Response('', { status: 404 })
  )
}
/** What an account holds, by id. */
const held = (account: string) =>
  new Map(
    sql.sqlite
      .query('select id, body from characters where account_id = ? and deleted_at is null')
      .all(account)
      .map(row => {
        const { id, body } = row as { id: string; body: string }
        return [id, JSON.parse(body) as Item]
      })
  )
const put = (account: string, item: Item) =>
  sql.sqlite.run('insert into characters (account_id, id, body, updated_at) values (?, ?, ?, ?)', [
    account,
    item.id,
    JSON.stringify(item),
    item.updatedAt
  ])

/** One list in one browser, as `builder/store.ts` keeps it. */
let list: Item[] = []
let tell: (change: LocalChange<Item>) => void = () => {}
const forgotten: string[] = []
const sync = createAccountList({
  api: API,
  listName: 'characters',
  deletedKey: 'things.deleted',
  holdingKey: 'things.holding',
  nameOf: (item: Item) => item.id,
  all: () => list,
  upgrade: item => item,
  mergeItem: (_, mine) => mine,
  asks: () => false,
  update: () => {},
  replace: next => {
    list = next
  },
  onLocalChange: listener => {
    tell = listener
    return () => {}
  },
  forget: id => void forgotten.push(id)
})
const save = (id: string, updatedAt: number) => {
  const was = list.find(x => x.id === id)
  const item: Item = { id, version: 1, updatedAt, text: `as of ${updatedAt}` }
  list = [item, ...list.filter(x => x.id !== id)]
  tell({ kind: 'save', item, was })
}
const signInAs = async (account: string | null) => {
  who = account
  await refreshSession()
  await Bun.sleep(5)
}
const ids = () => list.map(x => x.id).sort()

describe('whose copy this browser keeps', () => {
  beforeAll(() => {
    const stubs = {
      window: new EventTarget(),
      document: new EventTarget(),
      localStorage: {
        getItem: (k: string) => storage.get(k) ?? null,
        setItem: (k: string, v: string) => void storage.set(k, v),
        removeItem: (k: string) => void storage.delete(k)
      },
      fetch: worker
    }
    for (const g of globals)
      Object.defineProperty(globalThis, g, { value: stubs[g], configurable: true, writable: true })
    sync.subscribe(() => {})
  })
  afterAll(() => {
    for (const [g, descriptor] of real)
      if (descriptor) Object.defineProperty(globalThis, g, descriptor)
      else Reflect.deleteProperty(globalThis, g)
  })
  beforeEach(async () => {
    await signInAs(null)
    storage.clear()
    list = []
    forgotten.length = 0
    sql = testSql()
    for (const id of ['ana', 'ben'])
      sql.sqlite.run(
        'insert into accounts (account_id, discord_id, created_at, updated_at) values (?, ?, 0, 0)',
        [id, id]
      )
    saves = true
  })

  it('keeps what was made signed out, and gives it to whoever signs in', async () => {
    save('mira', 1)
    expect(ids()).toEqual(['mira'])
    await signInAs('ana')
    expect([...held('ana').keys()]).toEqual(['mira'])
    expect(await sync.kept.unsaved()).toEqual([])
  })

  it('names an edit until the account has it, and sends it when signing out asks', async () => {
    await signInAs('ana')
    save('mira', 1)
    expect(await sync.kept.unsaved()).toEqual(['mira'])
    await sync.kept.send?.()
    expect(await sync.kept.unsaved()).toEqual([])
    expect(held('ana').get('mira')?.text).toBe('as of 1')
  })

  it('still names an edit the account refused, and a delete it was not told of', async () => {
    await signInAs('ana')
    save('mira', 1)
    await sync.kept.send?.()
    saves = false
    save('mira', 2)
    storage.set('things.deleted', '["older"]')
    put('ana', { id: 'older', version: 1, updatedAt: 1 })
    await sync.kept.send?.()
    expect(await sync.kept.unsaved()).toEqual(['mira', '1 deleted character'])
  })

  it('clears the list, what is beside it, and every note of it', async () => {
    await signInAs('ana')
    save('mira', 1)
    await sync.kept.send?.()
    await sync.kept.clear()
    expect(list).toEqual([])
    expect(forgotten).toEqual(['mira'])
    expect(storage.size).toBe(0)
    expect(held('ana').has('mira')).toBe(true)
    await signInAs(null)
    await signInAs('ben')
    expect(list).toEqual([])
  })

  it('an answer that lands after the clear puts nothing back', async () => {
    put('ana', { id: 'mira', version: 1, updatedAt: 1 })
    await signInAs('ana')
    const late = sync.kept.send?.()
    await sync.kept.clear()
    await late
    // The pull asked before the clear wrote nothing after it.
    expect(list).toEqual([])
    expect(storage.has('things.holding')).toBe(false)
  })

  it('a lapsed session leaves unsent edits for the same account', async () => {
    await signInAs('ana')
    saves = false
    save('mira', 1)
    await signInAs(null)
    expect(ids()).toEqual(['mira'])
    saves = true
    await signInAs('ana')
    expect(held('ana').has('mira')).toBe(true)
  })

  it('another account after a lapse drops that copy, and keeps what was made signed out', async () => {
    await signInAs('ana')
    save('mira', 1)
    await signInAs(null)
    save('wren', 2)
    await signInAs('ben')
    expect(ids()).toEqual(['wren'])
    expect([...held('ben').keys()]).toEqual(['wren'])
  })

  it('a tab left open sends nothing to the account signed in since', async () => {
    await signInAs('ana')
    save('mira', 1)
    // Ana's session ended and Ben signed in, in another tab: this one has not heard.
    who = 'ben'
    await sync.kept.send?.()
    await Bun.sleep(20)
    expect(held('ben').has('mira')).toBe(false)
    expect(list).toEqual([])
  })
})
