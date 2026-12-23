import { ADVANCEMENTS } from './advancements'
import { type Advancement, type Character, isAchievementLevel } from './character'
import { find } from './data'
import { cap } from './marks'
import type { RollLog } from './rollLog'
import { UndoLevel } from './UndoLevel'

/** An advancement as the Log says it: by the traits or Experiences it raised, where it names them. */
function taken(a: Advancement, c: Character): string {
  const { label } = ADVANCEMENTS[a.kind]
  const exps = [
    ...c.experiences,
    ...c.levels.flatMap((l, i) => (isAchievementLevel(i + 2) ? [l.experience ?? ''] : []))
  ]
  const raised =
    a.kind === 'traits'
      ? (a.traits ?? []).map(cap)
      : a.kind === 'experiences'
        ? (a.experiences ?? []).map(i => exps[i]?.trim()).filter(Boolean)
        : []
  return raised.length ? `+1 ${raised.join(' and ')}` : label
}

/** The Log page: each level gained, and the rolls made this session. */
export function SheetLog({
  c,
  log,
  readOnly
}: {
  c: Character
  log: RollLog['log']
  readOnly?: boolean | undefined
}) {
  return (
    <section className="pane-body two sheet-log" aria-label="Log">
      <div>
        <h2>Level-ups</h2>
        {c.levels.length ? (
          <ol className="log-list">
            {c.levels.map((l, i) => {
              const cards = [l.card, ...l.advancements.map(a => a.card ?? null)]
                .map(slug => find.card(slug)?.name)
                .filter(Boolean)
              return (
                <li key={`level-${i + 2}`}>
                  <b>Level {i + 2}</b>
                  <span>
                    {[
                      ...l.advancements.map(a => taken(a, c)),
                      ...(l.experience ? [`Experience: ${l.experience}`] : []),
                      ...(cards.length ? [`Cards: ${cards.join(', ')}`] : [])
                    ].join('. ')}
                  </span>
                  {!readOnly && i === c.levels.length - 1 && (
                    <span className="log-undo">
                      <UndoLevel c={c} />
                    </span>
                  )}
                </li>
              )
            })}
          </ol>
        ) : (
          <p className="says">No level-ups yet.</p>
        )}
      </div>
      <div>
        <h2>Rolls this session</h2>
        {log.length ? (
          <ol className="log-list">
            {log.map(e => (
              <li key={e.id} className={e.tone}>
                <b>{e.label}</b>
                <span>
                  {e.result}, {e.detail}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="says">No rolls yet this session.</p>
        )}
      </div>
    </section>
  )
}
