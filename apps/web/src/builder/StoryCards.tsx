/** The Story page's written cards: what the character looks like, and the class's questions. */
import type { Character, Derived } from './character'
import { Answers, ECard } from './SheetCards'
import { href } from './store'
import type { Printing } from './usePrinting'

export function StoryCards({
  c,
  d,
  readOnly,
  printing
}: {
  c: Character
  d: Derived
  readOnly: boolean
  printing: Printing
}) {
  const card = (type: string, questions: string[] | undefined, answers: string[]) => {
    const open = !readOnly && !printing && questions?.some((_, i) => !answers[i]?.trim())
    return (
      <ECard kind="gear" type={type}>
        <Answers questions={questions} answers={answers} all={printing === 'blank' || open} />
        {open && (
          <a className="mini" href={href.build(c.id, 'story')}>
            {type === 'Description' ? 'Write it' : 'Answer'} in the Builder
          </a>
        )}
      </ECard>
    )
  }
  return (
    <>
      {card('Description', [LOOKS], [c.description ?? ''])}
      {card('Background', d.cls?.backgroundQuestions, c.background)}
      {card('Connections', d.cls?.connections, c.connections)}
    </>
  )
}

/** What the description is of. */
const LOOKS = 'What do they look like? Clothes, eyes, body, skin, attitude.'

/** The Builder's box for it. */
export function Looks({ c, write }: { c: Character; write: (text: string) => void }) {
  return (
    <label className="question">
      <span>{LOOKS}</span>
      <textarea rows={2} value={c.description ?? ''} onChange={e => write(e.target.value)} />
    </label>
  )
}
