/** The Builder's first page: the characters in this browser, and in the account of someone signed in. */

import type { SavedStatus } from 'kithtown/saving/browser'
import { keepPlace } from 'kithtown/ui/focus'
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import BackupTools from '../components/BackupTools'
import { savedWhere } from '../components/SaveNotice'
import { ask } from '../lib/ask'
import { signIn } from '../lib/auth/session'
import { download, fileName, parseJson } from '../lib/backup'
import { newId } from '../lib/newId'
import { navigate } from '../lib/router'
import { useSignedOutHere, useUnreached } from '../lib/settling'
import { offerUndo } from '../lib/undo'
import { exportCharacters, importCharacters } from './backup'
import { callName, classLine, heritageLine } from './callName'
import { type Character, derive, REQUIRED_STEPS, stepsDone } from './character'
import { DemiplaneButton, DemiplaneSaid, type DemiplaneSaidState } from './DemiplaneImport'
import { Face } from './Face'
import { Halves, PageName, Waiting } from './Halves'
import { useCampaignOf } from './SeatWaiting'
import { addCharacters, createCharacter, deleteCharacter, href } from './store'
import { characterSync } from './sync'
import { tint } from './tint'

const create = () => navigate(href.build(createCharacter().id))

/** How long a deleted character can be put back. */
const UNDO_MS = 10_000

const exportOne = (c: Character) => download(fileName(c.name || 'character'), exportCharacters([c]))

const remove = async (c: Character, from: Element) => {
  const { level, cls } = derive(c)
  const name = callName(c)
  const sure = await ask({
    heading: `Delete ${name}, level ${level}${cls ? ` ${cls.name}` : ''}?`,
    message: characterSync.goesFromAccount(c.id)
      ? 'This removes the character from your account on every device.'
      : 'This removes the character from this browser.',
    first: { label: 'Export a copy first', does: () => exportOne(c) },
    confirmLabel: 'Delete character'
  })
  if (!sure) return
  keepPlace(from, 'h2 a')
  const putBack = deleteCharacter(c.id)
  offerUndo(`Deleted ${name}`, () => putBack(characterSync.takeBack(c.id)), {
    ms: UNDO_MS,
    gone: () => characterSync.letGo(c.id)
  })
}

const importFile = (text: string) => {
  const { items, rejected } = importCharacters(parseJson(text), newId)
  addCharacters(items)
  const added =
    items.length === 1
      ? `Added ${items[0]?.name || 'an unnamed character'}`
      : `Added ${items.length} characters`
  return rejected ? `${added}; ${rejected} could not be read.` : `${added}.`
}

const SignIn = ({ children }: { children: string }) => (
  <Button native>
    <button type="button" className="linkish" onClick={signIn}>
      {children}
    </button>
  </Button>
)

const NewCharacter = () => (
  <Button native>
    <button type="button" className="btn" onClick={create}>
      New character
    </button>
  </Button>
)
const Quick = () => (
  <a className="btn ghost" href={href.quick}>
    Quick start
  </a>
)

export default function Roster({
  characters,
  sync,
  settling
}: {
  characters: Character[]
  sync: SavedStatus
  /** The account has not answered yet: an empty list is not known to be empty. */
  settling: boolean
}) {
  const [demiplane, setDemiplane] = useState<DemiplaneSaidState | null>(null)
  const offerSignIn = useSignedOutHere()
  const unreached = useUnreached(sync, 'your characters aren’t shown')
  const some = characters.length > 0
  if (!some && settling)
    return (
      <Waiting key="waiting" title="Builder" of="characters">
        Loading your characters…
      </Waiting>
    )
  return (
    <Halves
      className="roster"
      side={
        <>
          <PageName title="Builder">
            <p role="status">
              {some
                ? savedWhere(characters.length, sync, characterSync.why())
                : !unreached &&
                  offerSignIn &&
                  'No account needed. Characters stay in this browser until you '}
              {!some && !unreached && offerSignIn && <SignIn>sign in</SignIn>}
              {some && offerSignIn && (
                <>
                  . <SignIn>Sign in</SignIn> to keep them on every device (
                  <a href="/privacy/">privacy</a>).
                </>
              )}
            </p>
          </PageName>
          {/* With none yet, each way to start is on the light half, with what it is for. */}
          {some && (
            <>
              <div className="roster-new">
                <NewCharacter />
                <Quick />
                <DemiplaneButton onSaid={setDemiplane} />
              </div>
              <div className="roster-files">
                <BackupTools
                  noun="characters"
                  count={characters.length}
                  onExport={() =>
                    download(fileName('duality-characters'), exportCharacters(characters))
                  }
                  onImport={importFile}
                />
              </div>
            </>
          )}
        </>
      }
    >
      <div className="light-in">
        {demiplane && <DemiplaneSaid said={demiplane} onClose={() => setDemiplane(null)} />}
        {some ? (
          <ul className="roster-list">
            {characters.map(c => (
              <Entry key={c.id} c={c} />
            ))}
          </ul>
        ) : (
          <>
            {unreached && (
              <p className="notice" role="status">
                {unreached}
              </p>
            )}
            <Ways onSaid={setDemiplane} />
          </>
        )}
      </div>
    </Halves>
  )
}

/** One character: the name opens the sheet, or the builder while it is unfinished. */
function Entry({ c }: { c: Character }) {
  const d = derive(c)
  const done = stepsDone(c)
  const ready = done === REQUIRED_STEPS.length
  const name = callName(c)
  const campaign = useCampaignOf(c)
  const edit = ready ? 'Edit' : 'Keep building'
  const line = classLine(d)
  const heritage = heritageLine(d)
  return (
    <li className="blk" {...tint(d.cls?.domains[0])}>
      <Face c={c} />
      <div className="roster-who">
        <h2>
          <a href={ready ? href.sheet(c.id) : href.build(c.id)}>{name}</a>
        </h2>
        {line && <p>{line}</p>}
        {heritage && <p className="says">{heritage}</p>}
        {campaign && (
          <p className="roster-camp">
            In <a href={campaign.href}>{campaign.name}</a>
          </p>
        )}
        {!ready && (
          <p className="roster-left">
            Unfinished: {done} of {REQUIRED_STEPS.length} steps
          </p>
        )}
      </div>
      <p className="figure roster-level">
        <b className="num">{d.level}</b> <span className="figure-name">Level</span>
      </p>
      <div className="roster-acts">
        <a className="lnk" href={href.build(c.id)} aria-label={`${edit} ${name}`}>
          {edit}
        </a>
        <Button native size="sm">
          <button
            type="button"
            className="lnk"
            aria-label={`Export ${name}`}
            title="Save this character to a JSON file"
            onClick={() => exportOne(c)}
          >
            Export
          </button>
        </Button>
        <Button native size="sm">
          <button
            type="button"
            className="lnk del"
            aria-label={`Delete ${name}`}
            onClick={e => void remove(c, e.currentTarget)}
          >
            Delete
          </button>
        </Button>
      </div>
    </li>
  )
}

/** A way to begin: its name, and what it does in a line. */
const Way = ({ name, does }: { name: string; does: string }) => (
  <>
    <span>
      <b>{name}</b> <span>{does}</span>
    </span>
    <span aria-hidden="true">›</span>
  </>
)

/** An empty list: the ways to have a character, each a row to press. */
function Ways({ onSaid }: { onSaid: (said: DemiplaneSaidState | null) => void }) {
  return (
    <div className="roster-ways">
      <Button native>
        <button type="button" className="way first" onClick={create}>
          <Way name="New character" does="Choose everything, one step at a time." />
        </button>
      </Button>
      <a className="way" href={href.quick}>
        <Way name="Quick start" does="Roll one, or pick a ready-made one." />
      </a>
      <DemiplaneButton
        onSaid={onSaid}
        way={<Way name="From Demiplane" does="Use the PDF you export there." />}
      />
      <BackupTools
        noun="characters"
        count={0}
        onExport={() => {}}
        onImport={importFile}
        way={<Way name="Import a file" does="A character saved from this site." />}
      />
    </div>
  )
}
