/**
 * Quick start (`/build/quick/`): a finished level 1 character in a minute. Roll one,
 * keeping any class, ancestry or community the player picked, or take one of
 * the site's ready-made characters. Either becomes a character of the player's
 * own, to play at once or to change in the builder.
 */

import { Button } from 'kithtown/ui/react/button'
import { type ReactNode, useState } from 'react'
import { navigate } from '../lib/router'
import type { ExampleGroup } from './Builder'
import { type Character, POTIONS, TRAITS } from './character'
import { ANCESTRIES, CLASSES, COMMUNITIES, classItems, find } from './data'
import { armorOf, weaponOf } from './homebrew'
import { cap, DomainIcon } from './marks'
import { type Pins, quickCharacter, READY_MADE, readyMade } from './quick'
import { addCharacter, href, newId } from './store'

const signed = (n: number | null) => (n === null ? '' : n > 0 ? `+${n}` : `${n}`)

export default function QuickStart({ examples }: { examples: ExampleGroup[] }) {
  const [pins, setPins] = useState<Pins>({})
  const roll = (p: Pins) => quickCharacter(newId(), examples, p)
  const [c, setC] = useState<Character>(() => roll({}))
  const pin = (key: keyof Pins, value: string) => {
    const next = { ...pins, [key]: value || null }
    setPins(next)
    setC(roll(next))
  }
  const keep = (x: Character, where: 'sheet' | 'build') => {
    addCharacter({ ...x, updatedAt: Date.now() })
    navigate(where === 'sheet' ? href.sheet(x.id) : href.build(x.id))
  }

  return (
    <div className="roster quick">
      <div className="title-row">
        <h1>Quick start</h1>
        <a className="mini" href={href.roster}>
          All characters
        </a>
      </div>
      <p className="quick-lede">
        A finished level 1 character in a minute, from the SRD’s options. Choose as much as you like
        and roll the rest, or take one of ours. You can change anything in the builder later.
      </p>

      <section className="quick-roll" aria-labelledby="quick-roll-h">
        <h2 id="quick-roll-h">Roll a character</h2>
        <div className="quick-pins">
          <PinSelect
            label="Class"
            value={pins.class}
            options={CLASSES}
            onChange={v => pin('class', v)}
          />
          <PinSelect
            label="Ancestry"
            value={pins.ancestry}
            options={ANCESTRIES}
            onChange={v => pin('ancestry', v)}
          />
          <PinSelect
            label="Community"
            value={pins.community}
            options={COMMUNITIES}
            onChange={v => pin('community', v)}
          />
        </div>
        <Preview c={c} />
        <div className="quick-actions">
          <Button native>
            <button type="button" className="btn" onClick={() => keep(c, 'sheet')}>
              Play {c.name.split(' ')[0]}
            </button>
          </Button>
          <Button native variant="quiet">
            <button type="button" className="btn ghost" onClick={() => setC(roll(pins))}>
              Roll again
            </button>
          </Button>
          <Button native size="sm">
            <button type="button" className="mini" onClick={() => keep(c, 'build')}>
              Change in the builder
            </button>
          </Button>
        </div>
      </section>

      <section aria-labelledby="quick-ready-h">
        <h2 id="quick-ready-h">Ready-made characters</h2>
        <p className="quick-note">
          Written for this site. Each one is a copy of your own once you take it.
        </p>
        <ul className="roster-list quick-ready">
          {READY_MADE.map(r => {
            const x = readyMade('preview', r)
            return (
              <li key={r.key}>
                <div className="roster-main">
                  <span className="roster-name">{r.build.name}</span>
                  <span className="roster-line">
                    {[
                      find.class(x.class)?.name,
                      find.subclass(x.subclass)?.name,
                      find.ancestry(x.ancestry)?.name,
                      find.community(x.community)?.name
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <span className="quick-pitch">
                    {r.pitch} <small className="quick-ease">{r.ease} to play</small>
                  </span>
                </div>
                <span className="roster-actions">
                  <Button native size="sm">
                    <button
                      type="button"
                      className="mini"
                      onClick={() => keep(readyMade(newId(), r), 'sheet')}
                    >
                      Play {r.build.name.split(' ')[0]}
                    </button>
                  </Button>
                </span>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

function PinSelect({
  label,
  value,
  options,
  onChange
}: {
  label: string
  value: string | null | undefined
  options: { slug: string; name: string }[]
  onChange: (slug: string) => void
}) {
  return (
    <label className="quick-pin">
      <span className="stat-label">{label}</span>
      <select value={value ?? ''} onChange={e => onChange(e.target.value)}>
        <option value="">Any</option>
        {options.map(o => (
          <option key={o.slug} value={o.slug}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  )
}

/** What was rolled, in a few lines a new player can read. */
function Preview({ c }: { c: Character }) {
  const cls = find.class(c.class)
  const sub = find.subclass(c.subclass)
  const weapons = [weaponOf(c, c.primary)?.name, weaponOf(c, c.secondary)?.name].filter(Boolean)
  const traits = [...TRAITS].sort((a, b) => (c.traits[b] ?? 0) - (c.traits[a] ?? 0))
  const rows: [string, ReactNode][] = [
    ['Heritage', `${find.ancestry(c.ancestry)?.name} · ${find.community(c.community)?.name}`],
    ['Traits', traits.map(t => `${cap(t)} ${signed(c.traits[t])}`).join(', ')],
    [
      'Gear',
      [
        ...weapons,
        armorOf(c, c.armor)?.name,
        c.potion ? POTIONS[c.potion] : null,
        c.classItem !== null ? classItems(cls)[c.classItem] : null
      ]
        .filter(Boolean)
        .join(', ')
    ],
    [
      'Cards',
      <span className="quick-cards" key="cards">
        {c.cards.map(slug => {
          const k = find.card(slug)
          return k ? (
            <span key={slug}>
              <DomainIcon domain={k.domain} /> {k.name}
            </span>
          ) : null
        })}
      </span>
    ],
    ['Experiences', c.experiences.join(', ')]
  ]
  return (
    <div className="quick-preview" aria-live="polite">
      <p className="quick-who">
        <span className="roster-name">{c.name}</span>{' '}
        <span>
          {cls?.name} · {sub?.name}
        </span>
      </p>
      <dl>
        {rows.map(([k, v]) => (
          <div className="quick-row" key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
