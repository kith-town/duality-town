/**
 * `/campaigns/`: the campaigns somebody runs, kept in this browser and in the account of someone
 * signed in, and the ones they play in. The dark half says where they are kept, and starts one.
 */
import { KITH_SITE } from 'kithtown/kith/core'
import { keepPlace } from 'kithtown/ui/focus'
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { derive } from '../builder/character'
import { Halves, PageName, Waiting } from '../builder/Halves'
import { Part } from '../builder/Part'
import { seatCharacters } from '../builder/party'
import { useCharacters } from '../builder/store'
import BackupTools from '../components/BackupTools'
import { SAVED_WHERE } from '../components/SaveNotice'
import { signIn } from '../lib/auth/session'
import { download, fileName, parseJson } from '../lib/backup'
import { useSignedOutHere } from '../lib/settling'
import type { SyncStatus } from '../lib/syncStatus'
import { useTable } from '../table/socket'
import { type TableInfo, useTables } from '../table/tables'
import { exportCampaigns, importCampaigns } from './backup'
import { type Campaign, uid } from './campaign'
import { tierOf } from './encounter'
import { counted } from './parts'
import { partyTier, resolve } from './party'
import { removeCampaign } from './remove'
import { StartDialog } from './StartDialog'
import { addCampaigns, href } from './store'
import { type Starting, useStartCampaign } from './useStartCampaign'

export function List({
  campaigns,
  hidden,
  sync,
  settling
}: {
  campaigns: Campaign[]
  /** How many are hidden with their Kith.town campaign. */
  hidden: number
  sync: SyncStatus
  /** The account has not answered yet, or which campaigns they play in is not read. */
  settling: boolean
}) {
  const offerSignIn = useSignedOutHere()
  const { tables } = useTables()
  const joined = tables.filter(t => t.role === 'player')
  const some = campaigns.length > 0
  // Someone who only plays comes for their game, not for how to run one.
  const playsOnly = !some && joined.length > 0
  const characters = useCharacters()
  const starting = useStartCampaign()
  const importFile = async (text: string) => {
    const ids = new Set(characters.map(x => x.id))
    const { items, rejected } = importCampaigns(parseJson(text), uid, ids)
    if (items.length > 0) await starting.mayImport()
    addCampaigns(items)
    const added =
      items.length === 1
        ? `Added ${items[0]?.name || 'an untitled campaign'}`
        : `Added ${items.length} campaigns`
    return rejected ? `${added}; ${rejected} could not be read.` : `${added}.`
  }
  const playing = joined.length > 0 && (
    <Part name="Campaigns you play in">
      <div className="blocks masonry">
        {joined.map(t => (
          <Joined key={t.id} t={t} />
        ))}
      </div>
    </Part>
  )
  // Both lists come at once, so neither pushes the other down.
  if (!some && settling)
    return (
      <Waiting key="waiting" title="Campaigns" of="cards">
        Loading campaigns…
      </Waiting>
    )
  return (
    <Halves
      className="camp-list"
      side={
        <>
          <PageName title="Campaigns">
            <p role="status">
              {some
                ? `${campaigns.length} ${SAVED_WHERE[sync]}`
                : offerSignIn
                  ? 'Running a campaign needs a free account.'
                  : sync === 'failed' && 'Your account could not be reached.'}
              {some && offerSignIn && (
                <>
                  .{' '}
                  <Button native>
                    <button type="button" className="linkish" onClick={signIn}>
                      Sign in
                    </button>
                  </Button>{' '}
                  to keep them on every device (<a href="/privacy/">privacy</a>).
                </>
              )}
            </p>
          </PageName>
          {/* With none yet, the light half has them, with what a campaign is for. */}
          {some && (
            <>
              <div className="roster-new">
                <NewCampaign starting={starting} />
              </div>
              <div className="roster-files">
                <BackupTools
                  noun="campaigns"
                  count={campaigns.length}
                  onExport={() =>
                    download(fileName('duality-campaigns'), exportCampaigns(campaigns))
                  }
                  onImport={importFile}
                />
              </div>
            </>
          )}
          {hidden > 0 && (
            <p className="says" role="status">
              {hidden === 1 ? '1 campaign is' : `${hidden} campaigns are`} hidden because the
              Kith.town account that runs {hidden === 1 ? 'it' : 'them'} is deleted. Nothing is
              lost: sign in to <a href={`${KITH_SITE}/sign-in/`}>Kith.town</a> with it to bring{' '}
              {hidden === 1 ? 'it' : 'them'} back.
            </p>
          )}
        </>
      }
    >
      <StartDialog starting={starting} />
      <div className="light-in parts">
        {playsOnly && playing}
        <Part name="Campaigns you GM">
          {some ? (
            <div className="blocks masonry">
              {campaigns.map(c => (
                <Mine key={c.id} c={c} characters={characters} />
              ))}
            </div>
          ) : (
            <Start
              short={playsOnly}
              signedOut={offerSignIn}
              starting={starting}
              onImport={importFile}
            />
          )}
        </Part>
        {!playsOnly && playing}
      </div>
    </Halves>
  )
}

const NewCampaign = ({ starting, signedOut }: { starting: Starting; signedOut?: boolean }) => (
  <Button native>
    <button type="button" className="btn" aria-busy={starting.busy} onClick={starting.create}>
      {signedOut ? 'Sign in to start a campaign' : 'New campaign'}
    </button>
  </Button>
)

/** None yet: what running one here is like, and the ways to begin. */
function Start({
  short,
  signedOut,
  starting,
  onImport
}: {
  /** For somebody who plays here already: without the steps. */
  short: boolean
  signedOut: boolean
  starting: Starting
  onImport: (text: string) => Promise<string>
}) {
  return (
    <article className="blk camp-start">
      <p>Keep the party, Fear, countdowns, encounters and notes of your game together.</p>
      {!short && (
        <ol className="camp-steps">
          <li>
            <b>New campaign.</b> Give it a name.
          </li>
          <li>
            <b>Add the party.</b> Add characters you made in the Builder, or add them by name and
            level.
          </li>
          <li>
            <b>Build an encounter.</b> Spend Battle Points on adversaries, and set the scene.
          </li>
        </ol>
      )}
      <div className="roster-new">
        <NewCampaign starting={starting} signedOut={signedOut} />
        <BackupTools noun="campaigns" count={0} onExport={() => {}} onImport={onImport} button />
      </div>
    </article>
  )
}

/** One they run: its name opens it. */
function Mine({ c, characters }: { c: Campaign; characters: ReturnType<typeof useCharacters> }) {
  const pcs = c.party.map(m => resolve(m, characters))
  const last = [...c.sessions].sort((a, b) => b.number - a.number)[0]
  const name = c.name || 'Untitled campaign'
  const [failed, setFailed] = useState<string | null>(null)
  return (
    <article className="blk camp-card">
      <h3>
        <a href={href.campaign(c.id)}>{name}</a>
      </h3>
      <p>{pcs.length ? pcs.map(p => p.name).join(', ') : 'No party yet'}</p>
      <p className="says">
        Tier {partyTier(c, pcs)}, Fear {c.fear}
        {c.encounters.length > 0 && `, ${counted(c.encounters.length, 'encounter')}`}
      </p>
      {last && (
        <p className="says">
          Session {last.number}
          {last.title && `: ${last.title}`}
        </p>
      )}
      <div className="roster-acts">
        <span className="camp-more">
          <button
            type="button"
            className="lnk"
            aria-label={`Export ${name}`}
            title="Save this campaign to a JSON file"
            onClick={() => download(fileName(c.name || 'campaign'), exportCampaigns([c]))}
          >
            Export
          </button>
          <button
            type="button"
            className="lnk del"
            aria-label={`Delete ${name}`}
            onClick={e => {
              const button = e.currentTarget
              setFailed(null)
              removeCampaign(c, () => keepPlace(button, 'h3 a')).catch((e: Error) =>
                setFailed(e.message)
              )
            }}
          >
            Delete
          </button>
        </span>
      </div>
      {failed && (
        <p className="live-error" role="alert">
          {name} was not deleted. {failed}
        </p>
      )}
    </article>
  )
}

/** One they play in, as its table has it. */
function Joined({ t }: { t: TableInfo }) {
  const { status, table } = useTable(t.id)
  const gone = status === 'ended' || status === 'refused'
  const chars = seatCharacters(table?.seats)
  const party = (table?.seats ?? []).map(s => chars.get(s.accountId)?.name || s.name)
  const levels = [...chars.values()].map(c => derive(c).level)
  const level = levels.length ? Math.round(levels.reduce((a, b) => a + b, 0) / levels.length) : 1
  const mine = table && chars.get(table.you.accountId)
  return (
    <article className="blk camp-card">
      <h3>
        <a href={href.table(t.id)}>{table?.name || t.name || 'Untitled campaign'}</a>
      </h3>
      {gone ? (
        <p>You are no longer in this campaign.</p>
      ) : (
        <>
          <p>{mine ? `Playing ${mine.name || 'an unnamed character'}` : 'No character assigned'}</p>
          <p className="says">
            GM {table?.gm.name || t.gmName}
            {table && `, tier ${tierOf(level)}, Fear ${table.fear}`}
          </p>
          {party.length > 0 && <p className="says">{party.join(', ')}</p>}
        </>
      )}
    </article>
  )
}
