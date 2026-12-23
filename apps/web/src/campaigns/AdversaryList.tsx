/**
 * Whom to put in a fight: the campaign's own adversaries and the SRD's, a line each, with what one
 * costs. A name opens the whole stat block under its line.
 */
import { Button } from 'kithtown/ui/react/button'
import { useMemo, useState } from 'react'
import { navigate } from '../lib/router'
import type { Campaign, Encounter } from './campaign'
import { ADVERSARIES, type Adversary, pageOf, TYPE_NOTES, TYPES } from './data'
import { type AdversaryType, BP_COST } from './encounter'
import { counted } from './parts'
import { AdversaryNumbers, AdversaryWords, typeOf } from './StatBlocks'
import { addHomebrew, href } from './store'

const TIERS = ['any', 1, 2, 3, 4] as const
const SOURCES = [
  ['all', 'All'],
  ['srd', 'SRD'],
  ['homebrew', 'Homebrew']
] as const

/** "4 points", or what a group of Minions as large as the party costs. */
const cost = (type: AdversaryType, partySize: number) =>
  type === 'Minion' ? `1 point for ${partySize}` : counted(BP_COST[type], 'point')

export function AdversaryList({
  c,
  e,
  left,
  total,
  onAdd
}: {
  c: Campaign
  e: Encounter
  /** Battle Points still to spend, and all there are. */
  left: number
  total: number
  onAdd: (a: Adversary) => void
}) {
  const [tier, setTier] = useState<(typeof TIERS)[number]>(e.tier as 1 | 2 | 3 | 4)
  const [types, setTypes] = useState<AdversaryType[]>([])
  const [q, setQ] = useState('')
  const [from, setFrom] = useState<(typeof SOURCES)[number][0]>('all')
  const [open, setOpen] = useState<string | null>(null)
  const mine = c.homebrew.adversaries
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    // The campaign's own come first: they are why the GM is here.
    const pool: Adversary[] =
      from === 'srd' ? ADVERSARIES : from === 'homebrew' ? mine : [...mine, ...ADVERSARIES]
    return pool.filter(
      a =>
        (tier === 'any' || a.tier === tier) &&
        (!types.length || types.includes(a.type)) &&
        (!needle ||
          a.name.toLowerCase().includes(needle) ||
          a.description.toLowerCase().includes(needle))
    )
  }, [tier, types, q, from, mine])
  const inFight = new Map(e.roster.map(l => [l.slug, l.count]))
  const toggle = (t: AdversaryType) =>
    setTypes(x => (x.includes(t) ? x.filter(y => y !== t) : [...x, t]))

  return (
    <div className="pane-body">
      {/* Beside this list on a wide window, the dark half says it. */}
      <p className="enc-left" aria-hidden="true">
        <b>{left}</b> of {total} Battle Points left
      </p>
      <section className="tale" aria-label="Adversaries">
        <div className="adv-find">
          <input
            type="search"
            value={q}
            placeholder="Search adversaries"
            aria-label="Search adversaries"
            onChange={ev => setQ(ev.target.value)}
          />
          <fieldset className="facets" aria-label="Tier">
            {TIERS.map(t => (
              <Button native size="sm" key={t}>
                <button
                  type="button"
                  className="facet"
                  aria-pressed={tier === t}
                  aria-label={t === 'any' ? undefined : `Tier ${t}`}
                  onClick={() => setTier(t)}
                >
                  {t === 'any' ? 'Any tier' : t}
                </button>
              </Button>
            ))}
          </fieldset>
          {mine.length > 0 && (
            <fieldset className="facets" aria-label="Where from">
              {SOURCES.map(([key, label]) => (
                <Button native size="sm" key={key}>
                  <button
                    type="button"
                    className="facet"
                    aria-pressed={from === key}
                    onClick={() => setFrom(key)}
                  >
                    {label}
                  </button>
                </Button>
              ))}
            </fieldset>
          )}
          <fieldset className="facets" aria-label="Type">
            {TYPES.map(t => (
              <Button native size="sm" key={t}>
                <button
                  type="button"
                  className="facet"
                  aria-pressed={types.includes(t)}
                  title={`${TYPE_NOTES[t]} ${cost(t, e.partySize)}.`}
                  onClick={() => toggle(t)}
                >
                  {t}
                </button>
              </Button>
            ))}
          </fieldset>
        </div>
        {types.length > 0 && (
          <p className="says">
            {types.map(t => (
              <span key={t}>
                <b>{t}:</b> {TYPE_NOTES[t]}{' '}
              </span>
            ))}
          </p>
        )}
        <div className="part-head">
          <span className="of" role="status">
            {list.length === 0
              ? 'No adversaries match.'
              : counted(list.length, 'adversary', 'adversaries')}
          </span>
          <button
            type="button"
            className="lnk"
            onClick={() => {
              const slug = addHomebrew(c.id, 'adversary', tier === 'any' ? e.tier : tier)
              navigate(href.homebrew(c.id, slug, e.id))
            }}
          >
            Write your own adversary
          </button>
        </div>
        <ul className="offers adv-list">
          {list.map(a => {
            const n = inFight.get(a.slug)
            const name = a.name || 'Unnamed adversary'
            const shown = open === a.slug
            return (
              <li key={a.slug} className={n ? 'on' : undefined}>
                <span>
                  <button
                    type="button"
                    className="name"
                    aria-expanded={shown}
                    onClick={() => setOpen(shown ? null : a.slug)}
                  >
                    {name}
                  </button>
                  <small>
                    {a.homebrew && 'Homebrew '}Tier {a.tier} {typeOf(a)}, Difficulty {a.difficulty}
                    {a.hp !== null && `, ${counted(a.hp, 'Hit Point')}`}
                    {n && <b>, {n} in this fight</b>}
                  </small>
                </span>
                <span className="of">{cost(a.type, e.partySize)}</span>
                <Button native size="sm">
                  <button
                    type="button"
                    className="mini"
                    aria-label={`Add ${name}`}
                    onClick={() => onAdd(a)}
                  >
                    Add
                  </button>
                </Button>
                {shown && (
                  <div className="rcard adv-open">
                    <AdversaryNumbers a={a} />
                    <AdversaryWords a={a} />
                    <a
                      className="lnk"
                      href={pageOf('adversaries', a) ?? href.homebrew(c.id, a.slug, e.id)}
                    >
                      {a.homebrew ? 'Edit' : 'Its page in the reference'}
                    </a>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
