/**
 * Official free downloads from Darrington Press, linked (never mirrored) so readers can print
 * the real thing. URLs from kith-town/dh-rules `sources.json`; when a file is re-issued, update it there
 * and here. Linking is not reproduction, and the wording avoids implying endorsement (DPCGL §6.4).
 */
export interface OfficialFile {
  title: string
  url: string
  note: string
}

export interface OfficialGroup {
  id: string
  title: string
  files: OfficialFile[]
}

const WP = 'https://www.daggerheart.com/wp-content/uploads'

export const OFFICIAL_PAGES = {
  srd: 'https://www.daggerheart.com/srd/',
  downloads: 'https://www.daggerheart.com/downloads/',
  license: 'https://darringtonpress.com/license/'
}

export const OFFICIAL = {
  srd: {
    title: 'SRD 2.0 (PDF)',
    url: `${WP}/2026/08/DH_SRD_2_2026_08_25.pdf`,
    note: 'The System Reference Document this site is built from, 25 August 2026.'
  },
  sheets: {
    title: 'Character sheets and guides (PDF)',
    url: `${WP}/2025/05/Character-Sheets-and-Guides-Daggerheart-Aug252026.pdf`,
    note: 'A sheet and guide for every class, 25 August 2026.'
  },
  cards: {
    title: 'All cards, printer-friendly (PDF)',
    url: `${WP}/2025/09/All-Cards-Printer-Friendly-9-09-25.pdf`,
    note: 'Every core card on letter pages, 9 September 2025.'
  }
} satisfies Record<string, OfficialFile>

export const OFFICIAL_GROUPS: OfficialGroup[] = [
  {
    id: 'rules',
    title: 'Rules',
    files: [
      OFFICIAL.srd,
      {
        title: 'Core rulebook errata (PDF)',
        url: `${WP}/2025/09/Daggerheart-Errata-September9th2025.pdf`,
        note: 'Corrections to the core rulebook, 9 September 2025.'
      },
      {
        title: 'Hope & Fear errata (PDF)',
        url: `${WP}/2026/08/Daggerheart-Hope-and-Fear-08-25-2026.pdf`,
        note: 'Corrections for Hope & Fear, 25 August 2026.'
      }
    ]
  },
  {
    id: 'sheets',
    title: 'Sheets for players and GMs',
    files: [
      OFFICIAL.sheets,
      {
        title: 'Additional sheets (PDF)',
        url: `${WP}/2025/05/Additional-Sheets-Daggerheart-Aug252026.pdf`,
        note: 'Extra sheets for play, 25 August 2026.'
      },
      {
        title: 'Campaign frame materials (PDF)',
        url: `${WP}/2025/05/Campaign-Frame-Materials-Aug252026.pdf`,
        note: 'Handouts for the core campaign frames, 25 August 2026.'
      },
      {
        title: 'Hope & Fear character guides and sheets (PDF)',
        url: `${WP}/2026/08/CharacterGuidesAndSheetsTile_HF_2026-07-23.pdf`,
        note: 'Jul 23 2026.'
      },
      {
        title: 'Hope & Fear additional sheets (PDF)',
        url: `${WP}/2026/08/AdditionalSheetsTile_HF_2026-08-25.pdf`,
        note: '25 August 2026.'
      },
      {
        title: 'Hope & Fear campaign frame materials (PDF)',
        url: `${WP}/2026/08/CampaignFrameMaterialsTile_HF_2026-07-23.pdf`,
        note: 'Jul 23 2026.'
      }
    ]
  },
  {
    id: 'cards',
    title: 'Cards to print',
    files: [
      OFFICIAL.cards,
      {
        title: 'Hope & Fear print-and-play cards (PDF)',
        url: `${WP}/2026/08/Daggerheart-HF-Print-and-Play-Cards-08-14-2026.pdf`,
        note: 'Aug 14 2026.'
      }
    ]
  },
  {
    id: 'play',
    title: 'Play and make',
    files: [
      {
        title: 'Quickstart adventure (PDF)',
        url: `${WP}/2025/05/Quickstart-Adventure-5-20-2025.pdf`,
        note: 'A ready-to-run first session, May 20 2025.'
      },
      {
        title: 'Homebrew kit (PDF)',
        url: `${WP}/2025/07/Daggerheart-Homebrew-Kit-v1.0-July-31-2025.pdf`,
        note: 'Guidance for designing your own content, v1.0.'
      }
    ]
  }
]
