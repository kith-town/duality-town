/**
 * The dark half of a level up: whose it is, and their numbers as the level will leave them, each
 * one it changes in gold with what it was. The steps come after them (`LevelUp.tsx`).
 */
import type { ReactNode } from 'react'
import { useMedia } from '../lib/useMedia'
import { callName, classLine } from './callName'
import { type Character, type Derived, TRAITS } from './character'
import { Face } from './Face'
import { Figure, PageName } from './Halves'
import { cap } from './marks'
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
        text="The party levels up together, when your GM says you have reached a milestone."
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
          text="What an attack must roll to hit you."
        />
        <Figure name="Hit Points" stat={after.hp} was={now.hp?.value} text="Damage marks these." />
        <Figure
          name="Stress"
          stat={after.stress}
          was={now.stress.value}
          text="What effort and strain mark."
        />
        <Figure
          name="Proficiency"
          stat={{ value: after.proficiency, parts: [] }}
          was={now.proficiency}
          text="How many damage dice your weapon rolls."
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
