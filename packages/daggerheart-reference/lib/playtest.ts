/**
 * The Void: Darrington Press's playtest material, which is not in the SRD. Its entries live in
 * `data/playtest/`, apart from the SRD's, so the dataset API and the edition diffs stay the SRD
 * alone; the site, the Builder and the bot read both (`withPlaytest` in `./index.ts`) and tag these.
 *
 * Nothing here imports zod, so client bundles can read it. When the Void re-issues a file, update
 * the entries, then its date, URL and hash here. An entry that reaches the SRD leaves this folder.
 */
export const PLAYTEST = {
  name: 'The Void',
  date: '2026-07-09',
  url: 'https://www.daggerheart.com/thevoid/',
  /** By the book its entries cite in `source.book`. The Blood domain is the same in both. */
  files: [
    {
      book: 'The Void: Blood Hunter',
      url: 'https://www.daggerheart.com/wp-content/uploads/2026/07/Blood_Hunter_Void_2026_07_09.pdf',
      sha256: '8e9a6d918691d16183b2cf0fa7133ba01ee8e160add4b6a683f00a71a841dac9'
    },
    {
      book: 'The Void: Summoner',
      url: 'https://www.daggerheart.com/wp-content/uploads/2026/07/Summoner_Void_2026_07_09.pdf',
      sha256: '47eecfbaf6db7f88ccb5b62ea3ad48dba5b5e22aba36a3fa0d995ba701faff1a'
    }
  ],
  attribution:
    'This product includes playtest materials from The Void, © Critical Role, LLC. under the terms of the Darrington Press Community Gaming (DPCGL) License. More information can be found at https://www.daggerheart.com. There are no previous modifications by others.'
} as const

/** The Void file an entry comes from, or undefined for one in the SRD. */
export const playtestFile = (entry: { source: { book: string } }) =>
  PLAYTEST.files.find(f => f.book === entry.source.book)

/** Whether an entry is playtest material, and is tagged so wherever it is shown. */
export const isPlaytest = (entry: { source: { book: string } }): boolean => !!playtestFile(entry)
