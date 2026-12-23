import { afterAll, beforeAll, beforeEach, expect, it } from 'bun:test'
import { AUTH_PATHS } from '../auth/paths'
import { refreshSession } from '../auth/session'
import { SAVED_ON } from '../savedOn'
import { createAccountSync, type LocalChange } from '../sync'

/** One browser's saves against an account that checks what each was made from, as the Worker does. */
type Item = { id: string; updatedAt: number; notes: string; hp: number }

const globals = ['window', 'localStorage', 'document', 'fetch'] as const
const real = globals.map(g => [g, Object.getOwnPropertyDescriptor(globalThis, g)] as const)
const storage = new Map<string, string>()
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

let account = new Map<string, Item>()
let refused = 0
/** What happens on the way: 'lost' takes the save and drops the answer. */
let way: 'ok' | 'lost' | 'down' | 'large' | 'unlinked' = 'ok'
let slow = 0
let duringList: () => void = () => {}
let who: string | null = null

async function worker(url: string, init?: RequestInit): Promise<Response> {
  if (url === AUTH_PATHS.session) return who ? json({ account: who }) : json({}, 401)
  if (way === 'down') throw new TypeError('offline')
  if (url === '/api/items/') {
    const items = [...account.values()]
    duringList()
    await Bun.sleep(slow)
    return json({ items, deleted: [] })
  }
  const id = url.split('/').at(-2) ?? ''
  if (init?.method === 'DELETE') {
    account.delete(id)
    return json({})
  }
  if (way === 'large') return json({}, 413)
  if (way === 'unlinked') return json({}, 403)
  const body = JSON.parse(String(init?.body)) as Item
  await Bun.sleep(slow)
  const on = Number(new Headers(init?.headers).get(SAVED_ON) ?? Number.NaN)
  const now = account.get(id)
  if (now && now.updatedAt !== on) {
    refused++
    return json(now, 412)
  }
  account.set(id, body)
  if (way === 'lost') throw new TypeError('no answer')
  return json(body)
}

let list: Item[] = []
let tell: (change: LocalChange<Item>) => void = () => {}
const make = () =>
  createAccountSync<Item, 'items'>({
    api: '/api/items/',
    listName: 'items',
    deletedKey: 'items.deleted',
    holdingKey: 'items.holding',
    nameOf: item => item.id,
    all: () => list,
    upgrade: item => item,
    replace: next => {
      list = next
    },
    onLocalChange: listener => {
      tell = listener
      return () => {}
    },
    forget: () => {}
  })
let sync: ReturnType<typeof make>
let clock = 1000
const at = (id = 'a') => list.find(x => x.id === id)
const edit = (change: Partial<Item>, id = 'a') => {
  const was = at(id)
  const item = { ...(was ?? { id, notes: '', hp: 0 }), ...change, updatedAt: ++clock }
  list = [item, ...list.filter(x => x.id !== id)]
  tell({ kind: 'save', item, ...(was ? { was } : {}) })
}
const elsewhere = (change: Partial<Item>, id = 'a') =>
  account.set(id, { ...(account.get(id) as Item), ...change, updatedAt: ++clock })
const send = () => sync.kept.send?.()
const refresh = async () => {
  sync.refresh()
  await Bun.sleep(slow + 10)
}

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
  sync = make()
  sync.subscribe(() => {})
})
afterAll(async () => {
  who = null
  await refreshSession()
  for (const [g, descriptor] of real)
    if (descriptor) Object.defineProperty(globalThis, g, descriptor)
    else Reflect.deleteProperty(globalThis, g)
})
beforeEach(async () => {
  way = 'ok'
  slow = 0
  duringList = () => {}
  who = null
  await refreshSession()
  storage.clear()
  list = []
  account = new Map([['a', { id: 'a', updatedAt: 10, notes: 'one', hp: 0 }]])
  refused = 0
  who = 'ana'
  await refreshSession()
  await Bun.sleep(5)
})

it('does not refuse itself when an edit is made while the last is on its way', async () => {
  slow = 20
  edit({ notes: 'two' })
  const first = send()
  await Bun.sleep(5)
  edit({ notes: 'three' })
  await Promise.all([first, send()])
  expect(refused).toBe(0)
  expect(account.get('a')?.notes).toBe('three')
  expect(sync.status()).not.toBe('failed')
})

it('knows its own save when the answer was lost', async () => {
  edit({ notes: 'two' })
  way = 'lost'
  await send()
  way = 'ok'
  edit({ notes: 'three' })
  await send()
  expect(account.get('a')?.notes).toBe('three')
  expect(at()?.notes).toBe('three')
  expect(await sync.kept.unsaved()).toEqual([])
})

it('does not write its own lost save a second time under the next one', async () => {
  edit({ notes: 'The harbour.\nThe baron lies.' })
  way = 'lost'
  await send()
  way = 'ok'
  edit({ notes: 'The harbour.\nThe baron tells the truth.' })
  await send()
  expect(account.get('a')?.notes).toBe('The harbour.\nThe baron tells the truth.')
})

it('keeps a save answered while an older list was on its way', async () => {
  slow = 15
  sync.refresh()
  await Bun.sleep(2)
  slow = 0
  edit({ notes: 'two' })
  await send()
  await Bun.sleep(30)
  expect(at()?.notes).toBe('two')
  expect(account.get('a')?.notes).toBe('two')
})

it('keeps an unsent edit through a refresh that brings another device’s, either way round', async () => {
  way = 'down'
  edit({ notes: 'mine' })
  await send()
  elsewhere({ hp: 3 })
  way = 'ok'
  await refresh()
  expect(account.get('a')).toMatchObject({ notes: 'mine', hp: 3 })

  elsewhere({ hp: 4 })
  way = 'down'
  edit({ notes: 'mine again' })
  await send()
  way = 'ok'
  await refresh()
  expect(account.get('a')).toMatchObject({ notes: 'mine again', hp: 4 })
  expect(at()).toMatchObject({ notes: 'mine again', hp: 4 })
})

it('keeps what an edit started from over a reload', async () => {
  way = 'down'
  edit({ notes: 'offline' })
  await send()
  elsewhere({ hp: 5 })
  expect(JSON.parse(storage.get('items.holding.bases') ?? '{}').a.from.notes).toBe('one')
})

it('lets the later edit win what both changed, not the later save', async () => {
  way = 'down'
  edit({ hp: 2, notes: 'phone' })
  await send()
  elsewhere({ hp: 8 })
  way = 'ok'
  await refresh()
  expect(account.get('a')).toMatchObject({ hp: 8, notes: 'phone' })
})

it('keeps a second copy only of what is not sent yet', async () => {
  edit({ hp: 2 })
  expect(storage.has('items.holding.bases')).toBe(true)
  await send()
  expect(storage.has('items.holding.bases')).toBe(false)
})

it('says saved only when everything is', async () => {
  account.set('b', { id: 'b', updatedAt: 11, notes: '', hp: 0 })
  await refresh()
  way = 'down'
  edit({ notes: 'lost?' })
  await Bun.sleep(850)
  expect(sync.status()).toBe('failed')
  way = 'ok'
  edit({ hp: 1 }, 'b')
  await Bun.sleep(850)
  expect(sync.status()).toBe('failed')
  await refresh()
  expect(sync.status()).toBe('saved')
  expect(account.get('a')?.notes).toBe('lost?')
})

it('says an item is too large rather than that the account is away', async () => {
  way = 'large'
  edit({ notes: 'x' })
  await Bun.sleep(850)
  expect(sync.status()).toBe('tooLarge')
  way = 'ok'
  edit({ notes: 'short' })
  await Bun.sleep(850)
  expect(sync.status()).toBe('saved')
})

it('says a campaign waits for the link to Kith.town, and saves it once linked', async () => {
  way = 'unlinked'
  edit({ notes: 'x' })
  await Bun.sleep(850)
  expect(sync.status()).toBe('notLinked')
  way = 'down'
  await refresh()
  expect(sync.status()).toBe('failed')
  way = 'ok'
  await refresh()
  expect(sync.status()).toBe('saved')
})

it('does not bring back one deleted while the list was on its way', async () => {
  slow = 15
  duringList = () => {
    duringList = () => {}
    list = []
    tell({ kind: 'delete', id: 'a' })
  }
  await refresh()
  await Bun.sleep(20)
  expect(list).toEqual([])
  expect(account.size).toBe(0)
})

it('says a delete reaches the account while its copy is here, signed in or not', async () => {
  who = null
  await refreshSession()
  edit({ notes: 'made signed out' }, 'mine')
  expect(sync.status()).toBe('local')
  expect(sync.goesFromAccount('a')).toBe(true)
  expect(sync.goesFromAccount('mine')).toBe(false)
})
