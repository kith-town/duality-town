/**
 * A signed-in player's characters, kept in their account (`/api/characters`,
 * `src/server/characters.ts`) as well as in this browser: see `lib/sync.ts`.
 */
import { createAccountSync } from '../lib/sync'
import { uploadLocal } from './portrait'
import { allCharacters, onLocalChange, replaceCharacters, updateCharacter } from './store'

export const characterSync = createAccountSync({
  api: '/api/characters/',
  listName: 'characters',
  deletedKey: 'duality.characters.deleted',
  all: allCharacters,
  replace: replaceCharacters,
  onLocalChange,
  // Artwork kept in this browser while signed out goes to the account now.
  afterPull: async () => {
    const uploaded = await uploadLocal(allCharacters())
    for (const [id, portrait] of uploaded) updateCharacter(id, c => ({ ...c, portrait }))
  }
})

export const { useSyncStatus } = characterSync
