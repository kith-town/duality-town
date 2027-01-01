/**
 * A signed-in player's characters, kept in their account (`/api/characters`,
 * `src/server/characters.ts`) as well as in this browser: see `lib/savedList.ts`.
 */
import { createAccountList } from '../lib/savedList'
import { upgrade } from './character'
import { isUnfinishedLevel } from './levelUpSteps'
import { mergeCharacter } from './mergeCharacter'
import { forgetLocal, isKeeping, keepingDone, readLocal, uploadLocal } from './portrait'
import { allCharacters, onLocalChange, replaceCharacters, updateCharacter } from './store'
import { isAsked } from './whichToKeep'

/** This tab's own notes on a character: its half-made level (`LevelUp.tsx`) and its rolls (`Dice.tsx`). */
function tabNotes(id: string): string[] {
  try {
    return Object.keys(sessionStorage).filter(
      key => key.startsWith(`duality.levelup.${id}.`) || key === `duality.rolls.${id}`
    )
  } catch {
    return []
  }
}

export const characterSync = createAccountList({
  api: '/api/characters/',
  listName: 'characters',
  deletedKey: 'duality.characters.deleted',
  holdingKey: 'duality.characters.holding',
  nameOf: c => c.name || 'an unnamed character',
  mergeItem: mergeCharacter,
  asks: isAsked,
  settle: keepingDone,
  // Artwork being saved or still in this browser, or a level begun and not taken.
  unsavedBeside: c =>
    isKeeping(c.id) ||
    (c.portrait?.kind === 'local' && readLocal(c.id) !== null) ||
    isUnfinishedLevel(`duality.levelup.${c.id}.${c.levels.length}`),
  forget: id => {
    forgetLocal(id)
    for (const key of tabNotes(id)) sessionStorage.removeItem(key)
  },
  upgrade,
  all: allCharacters,
  update: updateCharacter,
  replace: replaceCharacters,
  onLocalChange,
  // Artwork kept in this browser while signed out goes to the account now.
  afterPull: () =>
    uploadLocal(allCharacters(), (id, portrait) => updateCharacter(id, c => ({ ...c, portrait })))
})

export const { useSyncStatus } = characterSync
