import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { AUTH_PATHS, isForAnother } from '../auth/paths'
import { refreshSession } from '../auth/session'
import { createAccountSync, type LocalChange } from '../sync'

type Item = { id: string; updatedAt: number }

const globals = ['window', 'localStorage', 'document', 'fetch'] as const
const real = globals.map(g => [g, Object.getOwnPropertyDescriptor(globalThis, g)] as const)
const storage = new Map<string, string>()

/** Who the Worker says is signed in, what each account holds, and whether it takes saves. */
let who: string | null = null
let accounts: Record<string, Map<string, Item>> = {}
let saves = true

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

async function worker(url: string, init?: RequestInit): Promise<Response> {
  if (url === AUTH_PATHS.session) return who ? json({ account: who }) : json({}, 401)
  if (who === null) return json({}, 401)
  if (isForAnother(new Request('https://duality.town/', init), who)) return json({}, 409)
  accounts[who] ??= new Map()
  const mine = accounts[who] as Map<string, Item>
  if (url === '/api/things/') return json({ things: [...mine.values()], deleted: [] })
  if (!saves) return json({}, 500)
  const id = url.split('/').at(-2) ?? ''
  if (init?.method === 'DELETE') {
    mine.delete(id)
    return json({})
  }
  const item = JSON.parse(String(init?.body)) as Item
  mine.set(id, item)
  return json(item)
}

/** One list in one browser, as `builder/store.ts` keeps it. */
let list: Item[] = []
let tell: (change: LocalChange<Item>) => void = () => {}
const forgotten: string[] = []
const sync = createAccountSync({
  api: '/api/things/',
  listName: 'things',
  deletedKey: 'things.deleted',
  holdingKey: 'things.holding',
  nameOf: (item: Item) => item.id,
  all: () => list,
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
  const item = { id, updatedAt }
  list = [item, ...list.filter(x => x.id !== id)]
  tell({ kind: 'save', item })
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
    accounts = {}
    saves = true
  })

  it('keeps what was made signed out, and gives it to whoever signs in', async () => {
    save('mira', 1)
    expect(ids()).toEqual(['mira'])
    await signInAs('ana')
    expect([...(accounts.ana?.keys() ?? [])]).toEqual(['mira'])
    expect(await sync.kept.unsaved()).toEqual([])
  })

  it('names an edit until the account has it, and sends it when signing out asks', async () => {
    await signInAs('ana')
    save('mira', 1)
    expect(await sync.kept.unsaved()).toEqual(['mira'])
    await sync.kept.send?.()
    expect(await sync.kept.unsaved()).toEqual([])
    expect(accounts.ana?.get('mira')?.updatedAt).toBe(1)
  })

  it('still names an edit the account refused, and a delete it was not told of', async () => {
    await signInAs('ana')
    save('mira', 1)
    await sync.kept.send?.()
    saves = false
    save('mira', 2)
    storage.set('things.deleted', '["old"]')
    accounts.ana?.set('old', { id: 'old', updatedAt: 1 })
    await sync.kept.send?.()
    expect(await sync.kept.unsaved()).toEqual(['mira', '1 deleted thing'])
  })

  it('clears the list, what is beside it, and every note of it', async () => {
    await signInAs('ana')
    save('mira', 1)
    await sync.kept.send?.()
    await sync.kept.clear()
    expect(list).toEqual([])
    expect(forgotten).toEqual(['mira'])
    expect(storage.size).toBe(0)
    expect(accounts.ana?.has('mira')).toBe(true)
    await signInAs(null)
    await signInAs('ben')
    expect(list).toEqual([])
  })

  it('an answer that lands after the clear puts nothing back', async () => {
    accounts.ana = new Map([['mira', { id: 'mira', updatedAt: 1 }]])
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
    expect(accounts.ana?.has('mira')).toBe(true)
  })

  it('another account after a lapse drops that copy, and keeps what was made signed out', async () => {
    await signInAs('ana')
    save('mira', 1)
    await signInAs(null)
    save('wren', 2)
    await signInAs('ben')
    expect(ids()).toEqual(['wren'])
    expect([...(accounts.ben?.keys() ?? [])]).toEqual(['wren'])
  })

  it('a tab left open sends nothing to the account signed in since', async () => {
    await signInAs('ana')
    save('mira', 1)
    // Ana's session ended and Ben signed in, in another tab: this one has not heard.
    who = 'ben'
    await sync.kept.send?.()
    await Bun.sleep(20)
    expect(accounts.ben?.has('mira') ?? false).toBe(false)
    expect(list).toEqual([])
  })

  it('a deleted account’s copy is nobody’s, and joins the next sign-in', async () => {
    await signInAs('ana')
    save('mira', 1)
    sync.disown('someone else')
    expect(storage.has('things.holding')).toBe(true)
    sync.disown('ana')
    await signInAs(null)
    await signInAs('ben')
    expect(ids()).toEqual(['mira'])
  })
})
