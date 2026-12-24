/**
 * Whom to put in a fight: the campaign's own adversaries and the SRD's, a line each, with what one
 * costs. A name opens the whole stat block under its line.
 */
import { Button } from 'kithtown/ui/react/button'
import { useEffect, useMemo, useRef, useState } from 'react'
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

type Tier = (typeof TIERS)[number]
type Source = (typeof SOURCES)[number][0]
/** What the list is narrowed to. Its tier is the encounter's own until another is picked. */
type Find = { q: string; tier?: Tier | undefined; types: AdversaryType[]; from: Source }

/** Each encounter's search as its address has it, for the tab that leads back to it. */
const finds = new Map<string, string>()
export const findOf = (encounter: string): string => finds.get(encounter) ?? ''

function readFind(search: string): Find {
  const p = new URLSearchParams(search)
  const types = p.get('type')?.split(',') ?? []
  return {
    q: p.get('q') ?? '',
    tier: TIERS.find(t => String(t) === p.get('tier')),
    types: TYPES.filter(t => types.includes(t)),
    from: SOURCES.find(([key]) => key === p.get('from'))?.[0] ?? 'all'
  }
}

function writeFind({ q, tier, types, from }: Find): string {
  const p = new URLSearchParams()
  if (q.trim()) p.set('q', q.trim())
  if (tier) p.set('tier', String(tier))
  if (types.length) p.set('type', types.join(','))
  if (from !== 'all') p.set('from', from)
  const text = p.toString()
  return text && `?${text}`
}

/** By name; with every tier shown, a tier at a time. The campaign's own come before the SRD's. */
const byName = (a: Adversary, b: Adversary) =>
  Number(!!b.homebrew) - Number(!!a.homebrew) || a.tier - b.tier || a.name.localeCompare(b.name)

/** A number and what it counts, on one line. */
const kept = (text: string) => text.replaceAll(' ', '\u00a0')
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
  const [find, setFind] = useState(() => readFind(window.location.search))
  const { q, types, from } = find
  const tier: Tier = find.tier ?? (e.tier as 1 | 2 | 3 | 4)
  const narrow = (to: Partial<Find>) => setFind(x => ({ ...x, ...to }))
  const field = useRef<HTMLInputElement>(null)
  // Kept in the address, so the way back from a stat block or another tab finds the same list.
  useEffect(() => {
    const search = writeFind(find)
    finds.set(e.id, search)
    const { pathname } = window.location
    if (window.location.search !== search)
      window.history.replaceState(window.history.state, '', `${pathname}${search}`)
  }, [find, e.id])
  const [open, setOpen] = useState<string | null>(null)
  const mine = c.homebrew.adversaries
  /** All that match but for the tier. */
  const found = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const pool: Adversary[] =
      from === 'srd' ? ADVERSARIES : from === 'homebrew' ? mine : [...mine, ...ADVERSARIES]
    return pool
      .filter(
        a =>
          (!types.length || types.includes(a.type)) &&
          (!needle ||
            a.name.toLowerCase().includes(needle) ||
            a.description.toLowerCase().includes(needle))
      )
      .sort(byName)
  }, [types, q, from, mine])
  const list = tier === 'any' ? found : found.filter(a => a.tier === tier)
  /** From a button that goes with what it did. */
  const widen = (to: Partial<Find>) => {
    narrow(to)
    field.current?.focus()
  }
  const inFight = new Map(e.roster.map(l => [l.slug, l.count]))
  const toggle = (t: AdversaryType) =>
    narrow({ types: types.includes(t) ? types.filter(y => y !== t) : [...types, t] })

  return (
    <div className="pane-body">
      {/* Beside this list on a wide window, the dark half says it. */}
      <p className="enc-left" aria-hidden="true">
        <b>{left}</b> of {total} Battle Points left
      </p>
      <section className="tale" aria-label="Adversaries">
        <div className="adv-find">
          <input
            ref={field}
            type="search"
            value={q}
            placeholder="Search adversaries"
            aria-label="Search adversaries"
            onChange={ev => narrow({ q: ev.target.value })}
          />
          <fieldset className="facets" aria-label="Tier">
            {TIERS.map(t => (
              <Button native size="sm" key={t}>
                <button
                  type="button"
                  className="facet"
                  aria-pressed={tier === t}
                  aria-label={t === 'any' ? undefined : `Tier ${t}`}
                  onClick={() => narrow({ tier: t })}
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
                    onClick={() => narrow({ from: key })}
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
              ? `No ${tier === 'any' ? '' : `Tier ${tier} `}adversary matches${q.trim() ? ` “${q.trim()}”` : ''}.`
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
        {list.length === 0 && (
          <div className="none-match">
            {found.length > 0 && (
              <Button native size="sm">
                <button type="button" className="mini" onClick={() => widen({ tier: 'any' })}>
                  Show {found.length} in other tiers
                </button>
              </Button>
            )}
            <button
              type="button"
              className="lnk"
              onClick={() => widen({ q: '', types: [], from: 'all' })}
            >
              Clear search
            </button>
          </div>
        )}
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
                    {a.homebrew && 'Homebrew '}
                    {tier === 'any' && `${kept(`Tier ${a.tier}`)} `}
                    {typeOf(a)}, {kept(`Difficulty ${a.difficulty}`)}
                    {a.hp !== null && `, ${kept(counted(a.hp, 'Hit Point'))}`}
                    {n && <b>, {n} in this fight</b>}
                  </small>
                </span>
                {a.type === 'Minion' ? (
                  <span className="of">
                    <span aria-hidden="true">1 per {e.partySize}</span>
                    <span className="sr-only">{cost(a.type, e.partySize)}</span>
                  </span>
                ) : (
                  <span className="of">{cost(a.type, e.partySize)}</span>
                )}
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
