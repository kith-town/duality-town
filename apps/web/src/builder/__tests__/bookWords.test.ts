import { expect, test } from 'bun:test'
import { withPlaytest } from 'daggerheart-reference'
import { ADVANCEMENTS } from '../advancements'
import { MEANS } from '../DarkHalf'
import { AFTER, ARMOR_AFTER, BEFORE } from '../hitNotes'
import { DEATH_MOVES } from '../LastMarks'
import { moveGain } from '../rests'
import { TRAINING } from '../wilds'

const plain = (s: string) => s.replace(/[*_]/g, '').replace(/\s+/g, ' ')

/** Every string in the data, one after another: the SRD's words and The Void's. */
const words = (o: unknown): string[] =>
  typeof o === 'string' ? [o] : o && typeof o === 'object' ? Object.values(o).flatMap(words) : []
const book = plain(
  (
    [
      'rules',
      'classes',
      'subclasses',
      'ancestries',
      'domain-cards',
      'transformations',
      'armor',
      'weapons'
    ] as const
  )
    .flatMap(c => words(withPlaytest(c)))
    .join('\n')
)

/** "+1 Stress slot" is a number, with nothing of ours to check. */
const sentences = (said: Iterable<string>) => [...said].filter(s => !/^\+\d/.test(s))

test.each([
  ['conditions', Object.values(MEANS)],
  ['death moves', Object.values(DEATH_MOVES)],
  ['advancements', Object.values(ADVANCEMENTS).map(a => a.gain)],
  ['companion training', Object.values(TRAINING).map(t => t.gain)],
  ['a hit', [BEFORE, AFTER, ARMOR_AFTER].flatMap(t => Object.values(t))],
  [
    'downtime moves',
    (['prepare', 'martial', 'tribute', 'shape', 'skin', 'project'] as const).map(id =>
      moveGain(id, 'long', 1)
    )
  ]
])('what the sheet says of %s is the book’s, sentence for sentence', (_, said) => {
  // A sentence may stop where the book's goes on, never say something else.
  for (const line of sentences(said))
    for (const sentence of line.split(/(?<=\.)\s+(?=[A-Z])/))
      expect(book.toLowerCase()).toContain(sentence.replace(/\.$/, '').toLowerCase())
})
