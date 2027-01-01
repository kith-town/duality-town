import { afterAll, beforeAll, beforeEach, expect, it } from 'bun:test'
import { type Character, newCharacter } from '../../builder/character'
import { allCharacters, replaceCharacters, updateCharacter } from '../../builder/store'
import { characterSync as sync } from '../../builder/sync'
import { askWords } from '../../builder/whichToKeep'
import { testSql } from '../../server/__tests__/db'
import type { Identity } from '../../server/auth/index'
import { handleCharacters } from '../../server/characters'
import { AUTH_PATHS } from '../auth/paths'
import { refreshSession } from '../auth/session'

/**
 * A browser the site was open in before the kit's saving, with the work that version left unsent,
 * and the real save routes behind it.
 */
const ORIGIN = 'https://duality.town'
const ME: Identity = {
  accountId: 'ana',
  discordId: '1',
  name: 'Ana',
  avatarUrl: null,
  admin: false
}

const globals = ['window', 'localStorage', 'document', 'fetch'] as const
const real = globals.map(g => [g, Object.getOwnPropertyDescriptor(globalThis, g)] as const)
const storage = new Map<string, string>()
const sql = testSql()
let down = false

const call = async (path: string, init: RequestInit = {}) => {
  const headers = new Headers(init.headers)
  headers.set('origin', ORIGIN)
  const request = new Request(`${ORIGIN}${path}`, { ...init, headers, credentials: undefined })
  return (await handleCharacters(request, sql, async () => ME)) ?? new Response('', { status: 404 })
}
async function worker(url: string, init?: RequestInit): Promise<Response> {
  if (url === AUTH_PATHS.session) return new Response(JSON.stringify({ account: ME.accountId }))
  if (!url.startsWith('/api/characters/')) return new Response('{}', { status: 404 })
  if (down) throw new TypeError('offline')
  return call(url, init)
}

/** As a page before the kit's saving saves: the whole character, and the copy it was made from. */
const oldSave = (c: Character, on?: number) =>
  call(`/api/characters/${c.id}/`, {
    method: 'PUT',
    headers: on === undefined ? {} : { 'x-duality-saved-on': String(on) },
    body: JSON.stringify(c)
  })
const row = (id: string) =>
  sql.sqlite.query('select body, updated_at, deleted_at from characters where id = ?').get(id) as {
    body: string
    updated_at: number
    deleted_at: number | null
  }
const kept = (id: string) => JSON.parse(row(id).body) as Character

const mine = (id: string) => allCharacters().find(c => c.id === id) as Character
const settle = async () => {
  await sync.kept.send()
}
const marked = (c: Character, play: Partial<Character['play']>, updatedAt: number): Character => ({
  ...c,
  updatedAt,
  play: { ...c.play, ...play }
})

beforeAll(async () => {
  sql.sqlite.run(
    "insert into accounts (account_id, discord_id, created_at, updated_at) values ('ana', '1', 0, 0)"
  )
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

  const wren: Character = { ...newCharacter('wren'), name: 'Wren', updatedAt: 100 }
  const moth: Character = { ...newCharacter('moth'), name: 'Moth', updatedAt: 100 }
  const gone: Character = { ...newCharacter('gone'), name: 'Gone', updatedAt: 100 }
  for (const c of [wren, moth, gone]) await oldSave(c)
  // Wren was marked here offline, and on another device since.
  await oldSave(marked(wren, { hope: 1 }, 150), 100)
  // Moth's save landed and its answer was lost; more was written after it.
  await oldSave({ ...moth, description: 'Wears grey.\nSays little', updatedAt: 160 }, 100)
  const list = [
    marked(wren, { stress: 2 }, 200),
    { ...moth, description: 'Wears grey.\nSays little to strangers', updatedAt: 210 },
    { ...newCharacter('fresh'), name: 'Fresh', updatedAt: 220 }
  ]
  storage.set('duality.characters.v1', JSON.stringify(list))
  const at = { wren: 100, moth: 100, gone: 100, fresh: 0 }
  storage.set('duality.characters.holding', JSON.stringify({ account: 'ana', at }))
  storage.set(
    'duality.characters.holding.bases',
    JSON.stringify({ wren: { from: wren, sent: [] }, moth: { from: moth, sent: [160] } })
  )
  storage.set('duality.characters.deleted', JSON.stringify(['gone']))

  // As a page that opens reads it.
  replaceCharacters(list)
  sync.subscribe(() => {})
  await refreshSession()
  await settle()
})
afterAll(() => {
  for (const [g, descriptor] of real)
    if (descriptor) Object.defineProperty(globalThis, g, descriptor)
    else Reflect.deleteProperty(globalThis, g)
})
beforeEach(() => {
  down = false
})

it('sends what the last version left unsent, beside what another device saved', () => {
  expect(kept('wren').play).toMatchObject({ stress: 2, hope: 1 })
  expect(kept('fresh').name).toBe('Fresh')
  expect(row('gone').deleted_at).not.toBeNull()
  expect(sync.status()).toBe('saved')
  expect(sync.kept.unsaved()).toEqual([])
})

it('writes once what the last version had saved without hearing back', () => {
  expect(kept('moth').description).toBe('Wears grey.\nSays little to strangers')
})

it('merges with a tab still on the last version, whichever saves last', async () => {
  const before = mine('wren')
  await oldSave(
    marked(before, { armor: 0, notes: 'from the old tab' }, Date.now()),
    before.updatedAt
  )
  updateCharacter('wren', c => ({ ...c, pronouns: 'they/them' }))
  await settle()
  expect(kept('wren')).toMatchObject({ pronouns: 'they/them', play: { notes: 'from the old tab' } })
  // And the other way round: the old tab is told of the newer copy.
  const late = await oldSave({ ...before, name: 'Late' }, before.updatedAt)
  expect(late.status).toBe(412)
  expect(((await late.json()) as Character).pronouns).toBe('they/them')
})

it('leaves an unsent edit where the last version finds it', () => {
  down = true
  const { updatedAt } = mine('wren')
  updateCharacter('wren', c => ({ ...c, pronouns: 'she/her' }))
  const bases = JSON.parse(storage.get('duality.characters.holding.bases') ?? '{}')
  expect(bases.wren).toMatchObject({ from: { id: 'wren', updatedAt, version: 1 }, sent: [] })
  expect(JSON.parse(storage.get('duality.characters.holding') ?? '{}').at.wren).toBe(updatedAt)
})

it('asks which to keep of a mark both changed, and keeps the answer', async () => {
  await settle()
  const before = mine('wren')
  await oldSave(marked(before, { stress: 1 }, Date.now()), before.updatedAt)
  updateCharacter('wren', c => ({ ...c, play: { ...c.play, stress: 4 } }))
  await settle()
  const [ask, ...more] = sync.asks()
  expect(more).toEqual([])
  expect(ask).toMatchObject({ unitId: 'wren', path: ['play', 'stress'], mine: 4, theirs: 1 })
  expect(mine('wren').play.stress).toBe(1)
  if (!ask) throw new Error('nothing asked')
  expect(askWords(ask)).toMatchObject({ mine: '4 marked', theirs: '1 marked' })
  sync.answer(ask, 'mine')
  await settle()
  expect(kept('wren').play.stress).toBe(4)
  expect(sync.asks()).toEqual([])
})
