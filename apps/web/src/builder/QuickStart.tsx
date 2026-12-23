/**
 * Quick start (`/build/quick/`): a finished level 1 character in a minute. The dark half holds what
 * the player asks for, any class, ancestry or community; the light half the character that was
 * rolled for it, then the site's ready-made ones. Either becomes a character of the player's own,
 * to play at once or to change in the builder.
 */

import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { navigate } from '../lib/router'
import { type Character, POTIONS, TRAITS } from './character'
import { ANCESTRIES, CLASSES, COMMUNITIES, classItems, find } from './data'
import type { ExampleGroup } from './ExperiencesStep'
import { Halves, PageName } from './Halves'
import { armorOf, weaponOf } from './homebrew'
import { cap, DomainIcon } from './marks'
import { type Pins, quickCharacter, READY_MADE, readyMade } from './quick'
import { signed } from './stats'
import { addCharacter, href, newId } from './store'
import { tint } from './tint'
import { useRoll } from './useRoll'

const firstName = (c: Character) => c.name.split(' ')[0]
const kindOf = (c: Character) =>
  [find.class(c.class)?.name, find.subclass(c.subclass)?.name].filter(Boolean).join(', ')
const heritageOf = (c: Character) =>
  [find.community(c.community)?.name, find.ancestry(c.ancestry)?.name].filter(Boolean).join(' ')

export default function QuickStart({ examples }: { examples: ExampleGroup[] }) {
  const [pins, setPins] = useState<Pins>({})
  const roll = (p: Pins) => quickCharacter(newId(), examples, p)
  const [c, setC] = useState<Character>(() => roll({}))
  const again = useRoll(() => setC(roll(pins)))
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
    <Halves
      className="quick"
      side={
        <>
          <PageName title="Quick start" back={{ href: href.roster, label: 'All characters' }}>
            <p>
              A finished level 1 character in a minute, from the SRD’s options. Choose as much as
              you like and roll the rest. You can change anything later.
            </p>
          </PageName>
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
          <Button native variant="quiet">
            <button type="button" className="btn ghost" onClick={again}>
              Roll again
            </button>
          </Button>
        </>
      }
    >
      <div className="light-in">
        <Rolled c={c}>
          <Button native>
            <button type="button" className="go" onClick={() => keep(c, 'sheet')}>
              Play {firstName(c)}
            </button>
          </Button>
          <Button native size="sm">
            <button type="button" className="act" onClick={() => keep(c, 'build')}>
              Edit first
            </button>
          </Button>
        </Rolled>

        <h2>Or take one of ours</h2>
        <p className="says">
          Written for this site. Each one is a copy of your own once you take it.
        </p>
        <ul className="blocks quick-ready">
          {READY_MADE.map(r => {
            const x = readyMade('preview', r)
            return (
              <li key={r.key} className="blk" {...tint(find.class(x.class)?.domains[0])}>
                <div className="blk-head">
                  <h3>{r.build.name}</h3>
                  <span className="from">{r.ease} to play</span>
                </div>
                <p>{r.pitch}</p>
                <p className="says">
                  {kindOf(x)}
                  <br />
                  {heritageOf(x)}
                </p>
                <Button native size="sm">
                  <button
                    type="button"
                    className="mini"
                    onClick={() => keep(readyMade(newId(), r), 'sheet')}
                  >
                    Play {firstName(x)}
                  </button>
                </Button>
              </li>
            )
          })}
        </ul>
      </div>
    </Halves>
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
      <span>{label}</span>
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
function Rolled({ c, children }: { c: Character; children: React.ReactNode }) {
  const cls = find.class(c.class)
  const gear = [
    weaponOf(c, c.primary)?.name,
    weaponOf(c, c.secondary)?.name,
    armorOf(c, c.armor)?.name,
    c.potion && POTIONS[c.potion],
    c.classItem !== null && classItems(cls)[c.classItem]
  ].filter(Boolean)
  return (
    <section
      className="blk quick-rolled"
      aria-label="The character you rolled"
      aria-live="polite"
      {...tint(cls?.domains[0])}
    >
      <header>
        <h2>{c.name}</h2>
        <p className="quick-kind">{kindOf(c)}</p>
        <p className="says">{heritageOf(c)}</p>
      </header>
      <dl className="figures">
        {[...TRAITS]
          .sort((a, b) => (c.traits[b] ?? 0) - (c.traits[a] ?? 0))
          .map(t => (
            <div key={t} className="figure">
              <dt className="figure-name">{cap(t)}</dt>
              <dd className="num">{signed(c.traits[t] ?? 0)}</dd>
            </div>
          ))}
      </dl>
      <dl className="quick-has">
        <dt>Gear</dt>
        <dd>{gear.join(', ')}</dd>
        <dt>Domain cards</dt>
        <dd className="quick-cards">
          {c.cards.map(slug => {
            const k = find.card(slug)
            return k ? (
              <span key={slug}>
                <DomainIcon domain={k.domain} /> {k.name}
              </span>
            ) : null
          })}
        </dd>
        <dt>Experiences</dt>
        <dd>{c.experiences.join(', ')}</dd>
      </dl>
      <div className="quick-acts">{children}</div>
    </section>
  )
}
