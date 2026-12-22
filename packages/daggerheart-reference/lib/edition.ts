/**
 * The SRD edition the data in `data/` was imported from. The dataset API serves each edition at
 * `/api/v1/<edition.version>/`, so one data version is always one SRD version.
 *
 * `pdf.sha256` is the hash `kith-town/dh-rules` `manifest.json` records for the imported PDF; a new
 * SRD edition gets a new entry here, a re-import and its own API path beside this one.
 */
export interface Edition {
  /** The SRD version as Darrington Press numbers it, and the API path segment: "2.0". */
  version: string
  /** As entities cite it in `source.book`. */
  book: string
  /** The date printed on the SRD file. */
  date: string
  pdf: { url: string; sha256: string }
  /**
   * Official errata this SRD edition folds in. The errata PDFs correct the rulebooks and are not
   * Public Game Content, so a correction appears only once the SRD carries it; `data/errata.json`
   * maps each one to the entries it touches, including the few the SRD does not carry.
   */
  errata: { title: string; url: string }[]
}

export const EDITION: Edition = {
  version: '2.0',
  book: 'SRD 2.0',
  date: '2026-08-25',
  pdf: {
    url: 'https://www.daggerheart.com/wp-content/uploads/2026/08/DH_SRD_2_2026_08_25.pdf',
    sha256: '55d8b92b7e58aa1da99a4a59aa77352483ef4fbda71baddb9af9bfc1f333bd2a'
  },
  errata: [
    {
      title: 'Daggerheart Errata (9 September 2025)',
      url: 'https://www.daggerheart.com/wp-content/uploads/2025/09/Daggerheart-Errata-September9th2025.pdf'
    },
    {
      title: 'Hope & Fear Errata (25 August 2026)',
      url: 'https://www.daggerheart.com/wp-content/uploads/2026/08/Daggerheart-Hope-and-Fear-08-25-2026.pdf'
    }
  ]
}

/**
 * DPCGL §4.1 (a)-(e): the combined attribution the license gives, plus the statement of our
 * modifications (§4.1(e)). It travels inside every API file, not only on the page around it.
 */
export const LICENSE = {
  name: 'Darrington Press Community Gaming License (DPCGL)',
  url: 'https://darringtonpress.com/license/',
  attribution:
    'This product includes materials from the Daggerheart System Reference Document 2.0, © Critical Role, LLC. under the terms of the Darrington Press Community Gaming (DPCGL) License. More information can be found at https://www.daggerheart.com. There are no previous modifications by others.',
  modifications:
    'Duality.town restructured the SRD text into JSON records and Markdown; it adds slugs and SRD page references. Duality.town is not affiliated with, sponsored by, or endorsed by Darrington Press or Critical Role.'
} as const
