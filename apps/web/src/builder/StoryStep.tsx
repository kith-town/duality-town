/** The wizard's last page: how the character looks, where they come from and who they know. */

import { useMedia } from '../lib/useMedia'
import { Finished } from './StillToChoose'
import { Looks } from './StoryPane'
import { href } from './store'
import { NARROW } from './useStep'
import { NameBoxes } from './WizardSide'
import { PageFrame, type StepProps } from './wizardFrame'
import { gaps } from './wizardPages'

export function StoryStep({ c, d: { cls }, set }: StepProps) {
  const answer = (key: 'background' | 'connections', i: number, text: string) =>
    set(x => {
      const list = [...x[key]]
      list[i] = text
      return { ...x, [key]: Array.from(list, a => a ?? '') }
    })
  const column = (key: 'background' | 'connections', title: string, questions: string[]) => (
    <section>
      <h3>{title}</h3>
      {questions.map((q, i) => (
        <label key={q} className="question">
          <span>{q}</span>
          <textarea
            rows={2}
            value={c[key][i] ?? ''}
            onChange={e => answer(key, i, e.target.value)}
          />
        </label>
      ))}
    </section>
  )
  const open = gaps(c)
  const phone = useMedia(NARROW)
  return (
    <PageFrame
      title="Story"
      rule="Background questions and connections change no numbers. Answer them now, at the table, or not at all."
    >
      {open.length === 0 ? (
        <Finished c={c} />
      ) : (
        <p className="notice">
          Still to choose:{' '}
          {open.map((g, i) => (
            <span key={g.what}>
              {i > 0 && ', '}
              <a href={href.build(c.id, g.page)}>{g.what}</a>
            </span>
          ))}
          .
        </p>
      )}
      {phone && (
        <div className="wz-named">
          <NameBoxes c={c} set={set} />
        </div>
      )}
      <Looks c={c} write={description => set(x => ({ ...x, description }))} />
      {cls ? (
        <div className="wz-questions">
          {column('background', 'Background', cls.backgroundQuestions)}
          {column('connections', 'Connections', cls.connections)}
        </div>
      ) : (
        <p>
          Choose a <a href={href.build(c.id, 'class')}>class</a> first: each class asks its own
          questions.
        </p>
      )}
    </PageFrame>
  )
}
