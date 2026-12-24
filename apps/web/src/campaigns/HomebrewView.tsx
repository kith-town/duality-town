/**
 * Homebrew in a campaign: its list on the Table tab, and the page of one adversary or environment,
 * with what it is on the dark half, as an entry of the reference has it, and the form that writes it
 * on the light one. Everything here stays inside the campaign (see `homebrew.ts` for why).
 */

import { Button } from 'kithtown/ui/react/button'
import { Halves, PageName } from '../builder/Halves'
import { Part } from '../builder/Part'
import { NARROW } from '../builder/useStep'
import { ask } from '../lib/ask'
import { navigate } from '../lib/router'
import { useMedia } from '../lib/useMedia'
import type { Campaign } from './campaign'
import { ADVERSARIES, ENVIRONMENTS } from './data'
import { AdversaryForm, EnvironmentForm, FeaturesForm } from './HomebrewForms'
import {
  type HomebrewAdversary,
  type HomebrewEnvironment,
  type HomebrewKind,
  usedIn
} from './homebrew'
import { EntryOptions, InPlace, Told } from './parts'
import {
  AdversaryNumbers,
  AdversaryWords,
  adversaryKind,
  EnvironmentNumbers,
  EnvironmentWords,
  environmentKind,
  typeOf
} from './StatBlocks'
import { addHomebrew, deleteHomebrew, href, updateCampaign } from './store'

/* ---- On the Table tab ---- */

export function HomebrewList({ c, tier }: { c: Campaign; tier: number }) {
  const { adversaries, environments } = c.homebrew
  const go = (kind: HomebrewKind, from?: string) => {
    const src =
      kind === 'adversary'
        ? ADVERSARIES.find(a => a.slug === from)
        : ENVIRONMENTS.find(e => e.slug === from)
    navigate(href.homebrew(c.id, addHomebrew(c.id, kind, tier, src)))
  }
  return (
    <Part name="Homebrew" of="only you see it">
      {adversaries.length + environments.length === 0 ? (
        <p className="says">Adversaries and environments of your own, for this campaign only.</p>
      ) : (
        <ul className="offers">
          {adversaries.map(a => (
            <li key={a.slug}>
              <span>
                <a className="name" href={href.homebrew(c.id, a.slug)}>
                  {a.name || 'Unnamed adversary'}
                </a>
                <small>
                  Tier {a.tier} {typeOf(a)}, Difficulty {a.difficulty}
                  {a.hp !== null && `, ${a.hp} Hit Points`}
                </small>
              </span>
            </li>
          ))}
          {environments.map(e => (
            <li key={e.slug}>
              <span>
                <a className="name" href={href.homebrew(c.id, e.slug)}>
                  {e.name || 'Unnamed environment'}
                </a>
                <small>
                  Tier {e.tier} {e.type} environment, Difficulty {e.difficulty}
                </small>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="hb-new">
        <Button native size="sm">
          <button type="button" className="mini" onClick={() => go('adversary')}>
            New adversary
          </button>
        </Button>
        <select
          value=""
          aria-label="Adapt an SRD adversary"
          onChange={ev => ev.target.value && go('adversary', ev.target.value)}
        >
          <option value="">From the SRD…</option>
          <EntryOptions srd={ADVERSARIES} />
        </select>
        <Button native size="sm">
          <button type="button" className="mini" onClick={() => go('environment')}>
            New environment
          </button>
        </Button>
        <select
          value=""
          aria-label="Adapt an SRD environment"
          onChange={ev => ev.target.value && go('environment', ev.target.value)}
        >
          <option value="">From the SRD…</option>
          <EntryOptions srd={ENVIRONMENTS} />
        </select>
      </div>
    </Part>
  )
}

/* ---- The page of one ---- */

export default function HomebrewView({
  c,
  slug,
  back
}: {
  c: Campaign
  slug: string
  back: string | null
}) {
  const adv = c.homebrew.adversaries.find(a => a.slug === slug)
  const env = c.homebrew.environments.find(e => e.slug === slug)
  const entry: HomebrewAdversary | HomebrewEnvironment | undefined = adv ?? env
  // On a phone, what it reads as comes after the form that writes it.
  const narrow = useMedia(NARROW)
  const from = back ? c.encounters.find(e => e.id === back) : undefined
  const way = from
    ? { href: href.encounter(c.id, from.id), label: from.name || 'The encounter' }
    : { href: href.campaignTab(c.id, 'table'), label: c.name || 'The campaign' }

  if (!entry)
    return (
      <Told title="Homebrew not found" back={way}>
        <p>It may have been deleted.</p>
      </Told>
    )

  const setAdv = (p: Partial<HomebrewAdversary>) =>
    updateCampaign(c.id, x => ({
      ...x,
      homebrew: {
        ...x.homebrew,
        adversaries: x.homebrew.adversaries.map(a => (a.slug === slug ? { ...a, ...p } : a))
      }
    }))
  const setEnv = (p: Partial<HomebrewEnvironment>) =>
    updateCampaign(c.id, x => ({
      ...x,
      homebrew: {
        ...x.homebrew,
        environments: x.homebrew.environments.map(e => (e.slug === slug ? { ...e, ...p } : e))
      }
    }))
  const set = adv ? setAdv : setEnv
  const used = usedIn(slug, c.encounters)
  const words = adv ? <AdversaryWords a={adv} /> : env && <EnvironmentWords e={env} />

  const remove = async () => {
    const leaves =
      used.length === 0
        ? ''
        : `It also leaves ${used.length === 1 ? 'one encounter' : `${used.length} encounters`}. `
    const sure = await ask({
      heading: `Delete ${entry.name || 'this homebrew'}?`,
      message: `${leaves}It cannot be undone.`,
      confirmLabel: 'Delete'
    })
    if (!sure) return
    deleteHomebrew(c.id, slug)
    navigate(way.href)
  }

  return (
    <Halves
      className="camp hb"
      side={
        <>
          <PageName
            back={way}
            title={
              <InPlace
                label={adv ? 'Adversary name' : 'Environment name'}
                value={entry.name}
                placeholder={adv ? 'Name the adversary' : 'Name the environment'}
                wide={18}
                onChange={name => set({ name })}
              />
            }
          >
            <p className="kind">{adv ? adversaryKind(adv) : env && environmentKind(env)}</p>
            {used.length > 0 && <p>In {used.join(', ')}. Changes show there at once.</p>}
          </PageName>
          {adv ? <AdversaryNumbers a={adv} /> : env && <EnvironmentNumbers e={env} />}
          <div className="side-acts">
            <a className="btn" href={way.href}>
              Done
            </a>
            <button type="button" className="lnk del" onClick={() => void remove()}>
              Delete
            </button>
          </div>
          {!narrow && words}
        </>
      }
    >
      <div className="pane-body">
        {adv && <AdversaryForm a={adv} set={setAdv} />}
        {env && <EnvironmentForm e={env} set={setEnv} />}
        <FeaturesForm list={entry.features} set={features => set({ features })} />
        {narrow && <Part name="As it reads">{words}</Part>}
      </div>
    </Halves>
  )
}
