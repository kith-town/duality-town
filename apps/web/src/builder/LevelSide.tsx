/**
 * The dark half of a level up: whose it is, and their numbers as the level will leave them, each
 * one it changes in gold with what it was. The steps come after them (`LevelUp.tsx`).
 */
import type { ReactNode } from 'react'
import { useMedia } from '../lib/useMedia'
import { cap } from '../lib/words'
import { callName, classLine } from './callName'
import { type Character, type Derived, TRAITS } from './character'
import { Face } from './Face'
import { Figure, PageName } from './Halves'
import { Note } from './Note'
import { href } from './store'
import { TRAIT_VERBS } from './traitSpread'
import { UndoLevel } from './UndoLevel'
import { NARROW } from './useStep'
import { DamageRail } from './Vitals'
import { PhoneWho } from './WizardSide'

export function LevelSide({
  c,
  now,
  after,
  to,
  children
}: {
  c: Character
  now: Derived
  after: Derived
  /** The level being gained; none at the highest. */
  to?: number
  children?: ReactNode
}) {
  const phone = useMedia(NARROW)
  const back = { href: href.sheet(c.id), label: phone ? 'the sheet' : 'Back to the sheet' }
  const levels = to ? `evel ${now.level} to ${to}` : `evel ${now.level}`
  const about = (
    <p>
      <Note
        title="Level up"
        text="Your party levels up whenever the GM decides you’ve reached a narrative milestone. All party members level up at the same time."
        page={53}
        href="/rules/leveling-up/"
      >
        L{levels}, tier {after.tier}
      </Note>
    </p>
  )
  const numbers = (
    <>
      <div className="wz-who">
        <Face c={c} />
        <div className="lvl-who">
          <p className="lvl-name">{callName(c)}</p>
          <p>{classLine(after) || 'No class yet'}</p>
          <UndoLevel c={c} className="lnk" />
        </div>
      </div>
      <ul className="wz-nums" aria-label="Your numbers after this level">
        <Figure
          name="Evasion"
          stat={after.evasion}
          was={now.evasion?.value}
          text="Evasion represents a character’s ability to avoid attacks and other unwanted effects."
        />
        <Figure name="Hit Points" stat={after.hp} was={now.hp?.value} />
        <Figure name="Stress" stat={after.stress} was={now.stress.value} />
        <Figure
          name="Proficiency"
          stat={{ value: after.proficiency, parts: [] }}
          was={now.proficiency}
          text="Proficiency determines how many damage dice you roll."
        />
      </ul>
      <div className="lvl-harm">
        <DamageRail c={c} d={after} />
        {to && (
          <p className="says">
            Major was {now.major.value}, Severe was {now.severe.value}.
          </p>
        )}
      </div>
      <ul className="wz-nums lvl-traits" aria-label="Your traits after this level">
        {TRAITS.map(t => (
          <Figure
            key={t}
            plus
            name={cap(t)}
            stat={after.traits[t]}
            was={now.traits[t]?.value}
            text={`${TRAIT_VERBS[t]}.`}
          />
        ))}
      </ul>
    </>
  )
  return (
    <>
      {phone ? (
        <PhoneWho
          back={back}
          title="Level up"
          line={
            <p>
              {callName(c)}, l{levels}
            </p>
          }
        >
          {about}
          {numbers}
        </PhoneWho>
      ) : (
        <>
          <PageName back={back} title="Level up">
            {about}
          </PageName>
          {numbers}
        </>
      )}
      {children}
    </>
  )
}
