/**
 * The Builder island: the roster of characters saved in this browser, the
 * builder and the sheet, switched by the URL hash so a character has a link.
 */
import { useState } from 'react'
import Builder, { type ExampleGroup } from './Builder'
import { type Character, derive, REQUIRED_STEPS, stepsDone } from './character'
import LevelUp from './LevelUp'
import { Track } from './marks'
import Sheet from './Sheet'
import { createCharacter, deleteCharacter, href, useCharacters, useRoute } from './store'

export default function BuilderApp({ examples }: { examples: ExampleGroup[] }) {
  const characters = useCharacters()
  const route = useRoute()
  if (route.view === 'roster') return <Roster characters={characters} />
  const c = characters.find((x) => x.id === route.id)
  if (!c)
    return (
      <div className="roster">
        <h1>Character not found</h1>
        <p>
          Characters are saved in the browser they were made in.{' '}
          <a href={href.roster}>All characters</a>
        </p>
      </div>
    )
  // Levelling up needs a finished level 1 character: send an unfinished one to its builder.
  if (route.view === 'level' && stepsDone(c) < REQUIRED_STEPS.length)
    return <Builder c={c} step={undefined} examples={examples} />
  if (route.view === 'level') return <LevelUp key={`${c.id}-${c.levels.length}`} c={c} />
  return route.view === 'build' ? (
    <Builder c={c} step={route.step} examples={examples} />
  ) : (
    <Sheet key={c.id} c={c} />
  )
}

function Roster({ characters }: { characters: Character[] }) {
  const [confirm, setConfirm] = useState<string | null>(null)
  const create = () => {
    window.location.hash = href.build(createCharacter().id)
  }
  return (
    <div className="roster">
      <div className="title-row">
        <h1>Characters</h1>
        <p className="count">
          {characters.length
            ? `${characters.length} saved in this browser`
            : 'Saved in this browser'}
        </p>
        <button type="button" className="btn" onClick={create}>
          New character
        </button>
      </div>
      {characters.length === 0 ? (
        <div className="roster-empty">
          <p>
            Build a level 1 character from the SRD: class, heritage, traits, gear, Experiences and
            domain cards. The sheet tracks Hit Points, Stress, Armor Slots and Hope at the table.
          </p>
          <button type="button" className="btn" onClick={create}>
            Start a character
          </button>
        </div>
      ) : (
        <ul className="roster-list">
          {characters.map((c) => {
            const d = derive(c)
            const done = stepsDone(c)
            const ready = done === REQUIRED_STEPS.length
            return (
              <li key={c.id}>
                <a className="roster-main" href={ready ? href.sheet(c.id) : href.build(c.id)}>
                  <span className="roster-name">{c.name || 'Unnamed'}</span>
                  <span className="roster-line">
                    {[
                      `Level ${d.level}`,
                      d.cls?.name,
                      d.subclass?.name,
                      d.ancestryName,
                      d.community?.name,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </a>
                <span
                  className="roster-progress"
                  title={`${done} of ${REQUIRED_STEPS.length} steps done`}
                >
                  <Track kind="hope" label="Steps done" value={done} max={REQUIRED_STEPS.length} />
                </span>
                <span className="roster-actions">
                  <a className="mini" href={href.sheet(c.id)}>
                    Sheet
                  </a>
                  <a className="mini" href={href.build(c.id)}>
                    Edit
                  </a>
                  {confirm === c.id ? (
                    <button
                      type="button"
                      className="mini danger"
                      onClick={() => deleteCharacter(c.id)}
                    >
                      Delete for good
                    </button>
                  ) : (
                    <button type="button" className="mini" onClick={() => setConfirm(c.id)}>
                      Delete
                    </button>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
