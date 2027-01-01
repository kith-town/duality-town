import type { LogRow } from 'kithtown/saving'
import { cap } from '../lib/words'
import { ADVANCEMENTS } from './advancements'
import { type Advancement, type Character, isAchievementLevel } from './character'
import { find } from './data'
import { GmEdits, OwnGmEdits } from './GmEdits'
import type { RollLog } from './rollLog'
import { tint } from './tint'
import { UndoLevel } from './UndoLevel'

/** An advancement as what it gave, a line to each thing; a domain card is listed by its name. */
function gains(a: Advancement, c: Character): string[] {
  switch (a.kind) {
    case 'traits':
      return a.traits?.length ? a.traits.map(t => `+1 ${cap(t)}`) : ['+1 to two traits']
    case 'hp':
      return ['+1 Hit Point']
    case 'stress':
      return ['+1 Stress']
    case 'experiences': {
      const names = [
        ...c.experiences,
        ...c.levels.flatMap((l, i) => (isAchievementLevel(i + 2) ? [l.experience ?? ''] : []))
      ]
      const raised = (a.experiences ?? []).map(i => names[i]?.trim()).filter(Boolean)
      return raised.length ? raised.map(name => `+1 ${name}`) : ['+1 to two Experiences']
    }
    case 'evasion':
      return ['+1 Evasion']
    case 'proficiency':
      return ['+1 Proficiency']
    case 'card':
      return a.card ? [] : [ADVANCEMENTS.card.label]
    default:
      return [ADVANCEMENTS[a.kind].label]
  }
}

/** The Log page: the rolls made this session, the newest first, each level gained, and the GM's edits. */
export function SheetLog({
  c,
  log,
  own,
  gmEdits
}: {
  c: Character
  log: RollLog['log']
  /** The player's own sheet, in their hands. */
  own: boolean
  gmEdits: readonly LogRow[] | null
}) {
  return (
    <section className="pane-body two sheet-log" aria-label="Log">
      <div>
        <h2>This session</h2>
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
          <p className="says">No rolls yet.</p>
        )}
      </div>
      <div>
        <h2>Level-ups</h2>
        {c.levels.length ? (
          <ol className="log-list level-ups">
            {c.levels.map((l, i) => {
              const cards = [l.card, ...l.advancements.map(a => a.card ?? null)]
                .map(slug => find.card(slug))
                .filter(card => !!card)
              const got = [
                ...l.advancements.flatMap(a => gains(a, c)),
                ...(l.experience ? [`New Experience: ${l.experience}`] : [])
              ]
              return (
                <li key={`level-${i + 2}`}>
                  <b>Level {i + 2}</b>
                  <ul>
                    {got.map((gain, n) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: two may be alike, and their order is the level's
                      <li key={n}>{gain}</li>
                    ))}
                    {cards.map(card => (
                      <li key={card.slug} {...tint(card.domain)}>
                        Card: {card.name}
                      </li>
                    ))}
                  </ul>
                </li>
              )
            })}
          </ol>
        ) : (
          <p className="says">No level-ups yet.</p>
        )}
        {own && c.levels.length > 0 && (
          <p className="log-undo">
            <UndoLevel c={c} />
          </p>
        )}
      </div>
      {own ? <OwnGmEdits c={c} /> : gmEdits && <GmEdits rows={gmEdits} />}
    </section>
  )
}
