import { ADVANCEMENTS, type Character } from './character'
import type { RollLog } from './Dice'
import { find } from './data'

/** The Log page: each level gained, and the rolls made this session. */
export function SheetLog({ c, log }: { c: Character; log: RollLog['log'] }) {
  return (
    <section className="scol sheet-log" id="pane-log" aria-label="Log">
      <h2 className="pane-head sheet-banner">Level-ups</h2>
      {c.levels.length ? (
        <ol className="log-list">
          {c.levels.map((l, i) => {
            const cards = [l.card, ...l.advancements.map((a) => a.card ?? null)]
              .map((slug) => find.card(slug)?.name)
              .filter(Boolean)
            return (
              <li key={`level-${i + 2}`}>
                <b>Level {i + 2}</b>
                <span>
                  {[
                    ...l.advancements.map((a) => ADVANCEMENTS[a.kind].label),
                    ...(l.experience ? [`Experience: ${l.experience}`] : []),
                    ...(cards.length ? [`Cards: ${cards.join(', ')}`] : []),
                  ].join(' · ')}
                </span>
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="muted">No level-ups yet.</p>
      )}
      <h2 className="pane-head sheet-banner">Rolls this session</h2>
      {log.length ? (
        <ol className="log-list">
          {log.map((e) => (
            <li key={e.id} className={e.tone}>
              <b>{e.label}</b>
              <span>
                {e.result} · {e.detail}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">No rolls yet this session.</p>
      )}
    </section>
  )
}
