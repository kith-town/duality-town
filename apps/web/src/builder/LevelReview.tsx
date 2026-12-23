/** A level up's last step: every number and card it changes, what the player still has to choose. */
import { SetAside } from './DeckMoves'
import { StillToChoose } from './LevelGains'
import { keptPicks, levelHand } from './leveling'
import { changeRows, type LevelProps, type Step, stepOf } from './levelUpSteps'

export function LevelReview({
  c,
  draft,
  now,
  after,
  setDraft,
  problems,
  go
}: LevelProps & {
  problems: string[]
  go: (step: Step) => void
}) {
  const { hand, over, down } = levelHand(c, draft)
  const next = now.level + 1
  return (
    <div className="lvl-review">
      {problems.length > 0 && (
        <div className="blk">
          <h3>Still to do</h3>
          <ul>
            {problems.map(p => (
              <li key={p}>
                <button type="button" className="lnk" onClick={() => go(stepOf(p))}>
                  {p}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <SetAside
        over={over}
        hand={hand}
        down={down}
        set={aside => setDraft(x => ({ ...x, aside }))}
      />
      <table className="diff">
        <thead>
          <tr>
            <th scope="col">What changes</th>
            <th scope="col">Level {now.level}</th>
            <th scope="col">Level {next}</th>
          </tr>
        </thead>
        <tbody>
          {changeRows(now, after, { ...draft, ...keptPicks(c, draft) }).map(([name, was, will]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{was}</td>
              <td>{will}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <StillToChoose {...{ c, draft, after }} />
    </div>
  )
}
