/** What a level gives besides its two advancements: training for a companion, and a martial stance. */
import type { Dispatch, SetStateAction } from 'react'
import { TrainingList } from './Companion'
import type { Character, Derived } from './character'
import { type Draft, keptPicks } from './leveling'
import { Mini } from './Mini'
import { Md } from './marks'
import { StancePicks } from './StancePanel'
import { stanceOf } from './stances'

/**
 * The picks a Beastbound Ranger and a Martial Artist make at each level (SRD
 * p.12, p.20). They are made here or later on the sheet: neither stops the level.
 */
export function LevelGains({
  c,
  draft,
  after,
  setDraft
}: {
  c: Character
  draft: Draft
  /** The sheet as it will be, these picks included. */
  after: Derived
  setDraft: Dispatch<SetStateAction<Draft>>
}) {
  const { companion, stanceSlots, tier } = after
  const { training, stances: learned } = keptPicks(c, draft)
  const known = [...(c.stances ?? []), ...learned]
  const trains = after.hasCompanion && (training.length > 0 || !companion || companion.toChoose > 0)
  const learns = stanceSlots > 0 && (learned.length > 0 || known.length < stanceSlots)
  return (
    <>
      {trains && (
        <section className="box">
          <div className="box-label">Companion Training</div>
          <div className="lvl-sec">
            {c.companion && companion ? (
              <TrainingList
                k={{ ...c.companion, training: [...c.companion.training, ...training] }}
                from={c.companion.training.length}
                toChoose={companion.toChoose}
                earned={companion.earned}
                names={companion.experiences}
                setTraining={all =>
                  setDraft(x => ({
                    ...x,
                    training: all.slice(c.companion?.training.length ?? 0)
                  }))
                }
              />
            ) : (
              <p className="hint">Set up your companion on the sheet, then choose its training.</p>
            )}
          </div>
        </section>
      )}
      {learns && (
        <section className="box">
          <div className="box-label">Martial Stance</div>
          <div className="lvl-sec">
            {learned.length > 0 && (
              <div className="training">
                <ul>
                  {learned.map(s => (
                    <li key={s}>
                      <span>
                        <b>{stanceOf(s)?.name}</b> <Md inline text={stanceOf(s)?.text ?? ''} />
                      </span>
                      <Mini
                        label={`Remove ${stanceOf(s)?.name}`}
                        onClick={() =>
                          setDraft(x => ({ ...x, stances: learned.filter(y => y !== s) }))
                        }
                      >
                        Remove
                      </Mini>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <StancePicks
              known={known}
              slots={stanceSlots}
              tier={tier}
              learn={s => setDraft(x => ({ ...x, stances: [...learned, s] }))}
            />
          </div>
        </section>
      )}
    </>
  )
}

/** On the review: the picks that can wait for the sheet. */
export function StillToChoose({ c, draft, after }: { c: Character; draft: Draft; after: Derived }) {
  const stances = after.stanceSlots - (c.stances ?? []).length - keptPicks(c, draft).stances.length
  const training = after.companion?.toChoose ?? 0
  const left = [
    ...(training > 0 ? [`${training} companion training`] : []),
    ...(stances > 0 ? [`${stances} martial ${stances === 1 ? 'stance' : 'stances'}`] : [])
  ]
  return left.length ? (
    <p className="hint">Still to choose, here or later on the sheet: {left.join(', ')}.</p>
  ) : null
}
