import { expect, test } from 'bun:test'
import { all } from 'daggerheart-reference'
import { MEANS } from '../DarkHalf'
import { DEATH_MOVES } from '../LastMarks'

const plain = (s: string) => s.replace(/[*_]/g, '').replace(/\s+/g, ' ')
const body = (slug: string) => plain(all('rules').find(r => r.slug === slug)?.body ?? '')

test.each([
  ['conditions', MEANS],
  ['death', DEATH_MOVES]
])('what the sheet says of %s is the SRD’s, sentence for sentence', (slug, said) => {
  // A sentence may stop where the SRD's goes on, never say something else.
  for (const line of Object.values(said))
    for (const sentence of line.split(/(?<=\.)\s+/))
      expect(body(slug)).toContain(sentence.replace(/\.$/, ''))
})
