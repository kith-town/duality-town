/** The wizard's fifth step: two Experiences, typed or taken from the SRD's examples. */
import { useContext, useState } from 'react'
import type { Character } from './character'
import { signed } from './stats'
import { Frame, PageFrame, type StepProps } from './wizardFrame'

export type ExampleGroup = { group: string; items: string[] }

/** Left and right arrows move through a run of buttons that is one tab stop. */
function arrowKeys(e: React.KeyboardEvent<HTMLElement>) {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button')]
  const to = all[all.indexOf(e.target as HTMLElement) + (e.key === 'ArrowRight' ? 1 : -1)]
  if (!to) return
  e.preventDefault()
  to.focus()
}

const NAMES = ['First Experience', 'Second Experience']

export function ExperiencesStep({ c, d, set, examples }: StepProps & { examples: ExampleGroup[] }) {
  const f = useContext(Frame)
  const [active, setActive] = useState(0)
  const clank = d.ancestryFeatures.some(x => x.name === 'Purposeful Design')
  const writing = (i: number, text: string) => (x: Character) => {
    const experiences: [string, string] = [...x.experiences]
    experiences[i] = text
    return { ...x, experiences }
  }
  const fill = (text: string) => {
    const target = c.experiences[active]?.trim() ? c.experiences.findIndex(e => !e.trim()) : active
    const i = target < 0 ? active : target
    const was = c.experiences[i]?.trim()
    f?.act(writing(i, text), () => (was && was !== text ? `“${text}” replaced “${was}”.` : null))
    setActive(i === 0 && !c.experiences[1]?.trim() ? 1 : i)
  }
  return (
    <PageFrame
      title="Experiences"
      rule="Two words or phrases from your character’s past. Spend a Hope to add one’s +2 to a roll it fits. They can’t be too broad, or grant a spell or power."
    >
      <div className="exp-inputs">
        {NAMES.map((name, i) => (
          <div key={name} className="exp-input">
            <span className="num">{signed(2 + (clank && c.boostedExperience === i ? 1 : 0))}</span>
            <label className="wz-field">
              {name}
              <input
                value={c.experiences[i] ?? ''}
                maxLength={60}
                onFocus={() => setActive(i)}
                onChange={e => f?.act(writing(i, e.target.value))}
              />
            </label>
            {clank && (
              <button
                type="button"
                className="facet"
                aria-pressed={c.boostedExperience === i}
                title="Choose one of your Experiences that best aligns with this purpose and gain a permanent +1 bonus to it."
                onClick={() => set(x => ({ ...x, boostedExperience: i }))}
              >
                +1 Purposeful Design
              </button>
            )}
          </div>
        ))}
      </div>
      {clank && (
        <p className="says">
          <b>Purposeful Design:</b> Choose one of your Experiences that best aligns with this
          purpose and gain a permanent +1 bonus to it.
        </p>
      )}
      <h3>
        Examples from the SRD{' '}
        <span className="of">Choosing one fills the {active === 0 ? 'first' : 'second'}</span>
      </h3>
      <dl className="examples">
        {examples.map(g => (
          <div key={g.group}>
            <dt>{g.group}</dt>
            {/* biome-ignore lint/a11y/noStaticElementInteractions: the arrows move between this group's buttons */}
            <dd onKeyDown={arrowKeys}>
              {g.items.map((item, n) => (
                <button
                  key={item}
                  type="button"
                  className="facet"
                  tabIndex={n === 0 ? 0 : -1}
                  aria-pressed={c.experiences.includes(item)}
                  onClick={() => fill(item)}
                >
                  {item}
                </button>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </PageFrame>
  )
}
