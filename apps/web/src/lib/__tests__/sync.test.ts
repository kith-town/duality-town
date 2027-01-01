import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { newCharacter } from '../../builder/character'
import { addCharacter, allCharacters, deleteCharacter } from '../../builder/store'
import { characterSync } from '../../builder/sync'
import { newCampaign } from '../../campaigns/campaign'
import { addCampaigns, deleteCampaign } from '../../campaigns/store'
import { campaignSync } from '../../campaigns/sync'

describe('a delete made signed out', () => {
  const globals = ['window', 'localStorage', 'document', 'fetch'] as const
  const real = globals.map(g => [g, Object.getOwnPropertyDescriptor(globalThis, g)] as const)
  const storage = new Map<string, string>()

  beforeAll(() => {
    const stubs = {
      window: new EventTarget(),
      document: new EventTarget(),
      localStorage: {
        getItem: (k: string) => storage.get(k) ?? null,
        setItem: (k: string, v: string) => void storage.set(k, v),
        removeItem: (k: string) => void storage.delete(k)
      },
      // Nobody is signed in: the Worker is never reached.
      fetch: () => Promise.reject(new TypeError('offline'))
    }
    for (const g of globals)
      Object.defineProperty(globalThis, g, { value: stubs[g], configurable: true, writable: true })
  })
  afterAll(() => {
    for (const [g, descriptor] of real)
      if (descriptor) Object.defineProperty(globalThis, g, descriptor)
      else Reflect.deleteProperty(globalThis, g)
  })

  // Players' unsent deletes live under these keys: a renamed one brings what they deleted back.
  it('is remembered under the key each list has always used', () => {
    characterSync.subscribe(() => {})
    campaignSync.subscribe(() => {})
    addCharacter(newCharacter('pc'))
    addCampaigns([newCampaign('table')])
    deleteCharacter('pc')
    deleteCampaign('table')
    expect(storage.get('duality.characters.deleted')).toBe('["pc"]')
    expect(storage.get('duality.campaigns.deleted')).toBe('["table"]')
  })

  it('is forgotten when the character is put back in time', () => {
    storage.delete('duality.characters.deleted')
    addCharacter(newCharacter('back'))
    const putBack = deleteCharacter('back')
    expect(allCharacters().some(x => x.id === 'back')).toBe(false)
    putBack(characterSync.takeBack('back'))
    expect(storage.get('duality.characters.deleted')).toBeUndefined()
    expect(allCharacters().some(x => x.id === 'back')).toBe(true)
  })

  it('comes back under a new id once the account may know', () => {
    addCharacter({ ...newCharacter('late'), name: 'Late' })
    const putBack = deleteCharacter('late')
    characterSync.letGo('late')
    putBack(characterSync.takeBack('late'))
    expect(storage.get('duality.characters.deleted')).toContain('late')
    expect(
      allCharacters()
        .filter(x => x.name === 'Late')
        .map(x => x.id === 'late')
    ).toEqual([false])
  })
})
