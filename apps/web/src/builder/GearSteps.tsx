/** The wizard's fourth step, in three pages: a primary weapon, a secondary, then armor and what is in the pack. */

import { useContext, useState } from 'react'
import { Facets as Chips } from '../lib/Facets'
import { cap } from '../lib/words'
import {
  derive,
  hasCombatTraining,
  POTIONS,
  type Potion,
  TRAITS,
  type Trait,
  UNARMED,
  UNARMORED
} from './character'
import { ARMOR, classItems, POTION_RULE, WEAPONS, type Weapon } from './data'
import { type Figure, Figures } from './EntryParts'
import { setPrimary } from './hands'
import { armorOf, gearPath, isOwn, ownArmor, ownWeapons, weaponOf } from './homebrew'
import { Matrix, type Row, Rule } from './Matrix'
import { Md } from './marks'
import { type Draft, OwnGear } from './OwnGear'
import { sheetWeapon, signed } from './stats'
import { href } from './store'
import { useSuggested } from './TraitsStep'
import { usePeek } from './usePeek'
import { DamageRail } from './Vitals'
import { Density, type Entry, Frame, PageFrame, type StepProps } from './wizardFrame'
import { noOffhand } from './wizardPages'

/** Chips that show only some of a list: one at a time, or none for all of it. */
function Facets<T extends string>({
  label,
  options,
  value,
  onChange
}: {
  label: string
  options: readonly (readonly [T, string])[]
  value: T | null
  onChange: (v: T | null) => void
}) {
  return (
    <Chips label={label}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          className="facet"
          aria-pressed={value === v}
          onClick={() => onChange(value === v ? null : v)}
        >
          {text}
        </button>
      ))}
    </Chips>
  )
}

const TRAIT_FACETS = TRAITS.map(t => [t, cap(t)] as const)
const TYPE_FACETS = [
  ['physical', 'Physical'],
  ['magic', 'Magic']
] as const
const HAND_FACETS = [
  ['One-Handed', 'One-Handed'],
  ['Two-Handed', 'Two-Handed']
] as const
/** An off hand left empty on purpose, as a row of the list. */
const NONE = 'none'

export function WeaponStep({ c, d, slot }: StepProps & { slot: 'primary' | 'secondary' }) {
  const f = useContext(Frame)
  const pk = usePeek()
  const [trait, setTraitFilter] = useState<Trait | null>(null)
  const [type, setType] = useState<'physical' | 'magic' | null>(null)
  const [hands, setHands] = useState<'One-Handed' | 'Two-Handed' | null>(null)
  const own = useState<Draft | null>(null)
  const { sug, apply } = useSuggested(c)
  const primary = slot === 'primary'
  const held = primary ? c.primary : c.secondary
  const closed = !primary && noOffhand(c)
  const pick = (slug: string | null) =>
    primary
      ? f?.act(
          x => (x.primary === slug ? x : setPrimary(x, slug)),
          (before, after) =>
            before.secondary && !after.secondary
              ? `${weaponOf(before, before.secondary)?.name} put away: your primary now takes both hands.`
              : null
        )
      : f?.act(x => (x.secondary === slug ? x : { ...x, secondary: slug }))
  const modOf = (w: { trait: string }) => {
    const t = TRAITS.find(x => x === w.trait) ?? (w.trait === 'spellcast' ? d.spellcastTrait : null)
    return t ? d.traits[t] : null
  }
  // SRD 2.0 p.56. Said once the subclass that would bring the trait is chosen; never blocked.
  const needsCast = (w: Weapon | undefined) =>
    w?.damage.type === 'magic' && !!d.subclass && d.spellcastTraits.length === 0
  const weapons = [...ownWeapons(c), ...WEAPONS].filter(
    w =>
      w.tier <= d.tier &&
      w.slot === slot &&
      (w.slug === held ||
        isOwn(w.slug) ||
        ((!trait || w.trait === trait) &&
          (!type || w.damage.type.includes(type)) &&
          (!hands || w.burden === hands)))
  )
  const rows: Row[] = weapons.map(w => {
    const mod = modOf(w)
    return {
      id: w.slug,
      state: held === w.slug ? 'on' : undefined,
      disabled: closed,
      onPick: () => pick(w.slug),
      cells: [
        <>
          {w.name}
          {needsCast(w) && <small>Needs a Spellcast trait</small>}
          {w.burden === 'Two-Handed' && <small>Two-Handed</small>}
        </>,
        <>
          {cap(w.trait)} {mod && <b>{signed(mod.value)}</b>}
        </>,
        w.range,
        <>
          <b>{w.damage.dice}</b> {w.damage.type}
        </>,
        <Rule key="rule" f={w.feature} short={!f?.full} plain={isOwn(w.slug)} />
      ]
    }
  })
  if (primary && d.cls?.slug === 'brawler')
    rows.unshift({
      id: UNARMED,
      state: c.primary === UNARMED ? 'on' : undefined,
      onPick: () => pick(UNARMED),
      cells: [
        'Brawler’s Strike',
        'Any',
        'Melee',
        <>
          <b>d8+d6</b> physical
        </>,
        <Rule
          key="rule"
          f={{
            name: 'I Am the Weapon',
            text: 'While this weapon is active, you gain a +1 bonus to your Evasion.'
          }}
          short={!f?.full}
        />
      ]
    })
  if (!primary)
    rows.unshift({
      id: NONE,
      state: !closed && c.secondary === null ? 'on' : undefined,
      disabled: closed,
      direct: true,
      onPick: () => pick(null),
      cells: [
        <>
          Nothing <small>Leave your off hand free</small>
        </>,
        '',
        '',
        '',
        ''
      ]
    })
  const read = weaponOf(c, pk.peek)
  // Read as it would be equipped. Its figures stay the printed ones, as on its reference page;
  // the sheet adds Proficiency and what the character's features bring.
  const w = derive({ ...c, [slot]: pk.peek })[slot] ?? sheetWeapon(read, d.proficiency)
  const chosen = !!w && held === (pk.peek === UNARMED ? UNARMED : read?.slug)
  const mod = w && modOf(w)
  // The trait the weapon being read attacks with, when the suggested spread would raise it.
  const heldTrait = TRAITS.find(
    t => t === (read?.trait === 'spellcast' ? d.spellcastTrait : read?.trait)
  )
  const behind =
    primary && heldTrait && (c.traits[heldTrait] ?? 0) < sug.traits[heldTrait] ? heldTrait : null
  const entry: Entry | undefined = w && {
    name: w.name,
    kind: `Tier ${w.tier} ${slot} weapon${w.burden ? `, ${w.burden}` : ''}`,
    page: w.page,
    href: gearPath('weapons', w.slug),
    chosen,
    choose:
      chosen || closed
        ? undefined
        : { label: `Select ${w.name}`, run: () => pick(pk.peek === UNARMED ? UNARMED : w.slug) },
    body: (
      <>
        {/* The words and the order of its page in the reference (lib/entry.ts). */}
        <Figures
          list={[
            [`${cap(w.type)} damage`, w.dice],
            // As an element it is set as words, for all the number in it.
            [
              'Trait',
              <>
                {cap(w.trait)}
                {mod && ` ${signed(mod.value)}`}
              </>
            ],
            ['Range', w.range],
            ...(w.burden ? [['Burden', w.burden] satisfies Figure] : [])
          ]}
        />
        {w.feature && (
          <article className="blk">
            <h3>{w.feature.name}</h3>
            {read && isOwn(read.slug) ? <p>{w.feature.text}</p> : <Md text={w.feature.text} />}
          </article>
        )}
        {needsCast(read) ? (
          <p className="notice">Magic weapons need a Spellcast trait. A {d.cls?.name} has none.</p>
        ) : TRAITS.every(t => c.traits[t] === null) ? (
          <p className="says">Your traits are not assigned yet, so no attack modifier shows.</p>
        ) : (
          behind && (
            <p className="notice">
              This weapon attacks with {cap(behind)}, where you have {signed(c.traits[behind] ?? 0)}
              . The suggested spread would make it {signed(sug.traits[behind])}.{' '}
              <button type="button" className="lnk" onClick={apply}>
                Use suggested traits
              </button>
            </p>
          )
        )}
      </>
    )
  }
  return (
    <PageFrame
      title={primary ? 'Primary weapon' : 'Secondary weapon'}
      rule={
        primary
          ? `${hasCombatTraining(c) ? 'Any weapon: Combat Training ignores burden, so a secondary fits beside a Two-Handed one.' : 'One Two-Handed weapon, or a One-Handed one with a secondary on the next page.'} The number beside a trait is your own modifier with it.`
          : 'Optional: a One-Handed weapon or shield for your off hand.'
      }
      tools={<Density />}
      peek={pk}
      entry={entry}
    >
      <OwnGear kind="weapons" slot={slot} c={c} tier={d.tier} act={f?.act} own={own} />
      <Matrix
        label={primary ? 'Primary weapons' : 'Secondary weapons'}
        name="Weapon"
        className="mx-gear"
        tpl="minmax(0, 1fr) 8.2rem 5.6rem 8.4rem 7.2rem"
        cols={[
          { head: 'Trait', kind: 'tag' },
          { head: 'Range', kind: 'tag' },
          { head: 'Damage', kind: 'tag' },
          { head: 'Feature', kind: 'text' }
        ]}
        rows={rows}
        peek={pk}
        full={!!f?.full}
        note={
          closed ? (
            `${d.primary?.name ?? 'Your primary'} takes both hands. Choose a One-Handed primary to open these.`
          ) : (
            <>
              <Facets
                label="Trait"
                options={TRAIT_FACETS}
                value={trait}
                onChange={setTraitFilter}
              />
              <Facets label="Damage type" options={TYPE_FACETS} value={type} onChange={setType} />
              {primary && (
                <Facets label="Hands" options={HAND_FACETS} value={hands} onChange={setHands} />
              )}
            </>
          )
        }
      />
    </PageFrame>
  )
}

export function ArmorStep({ c, d, set }: StepProps) {
  const f = useContext(Frame)
  const pk = usePeek()
  const own = useState<Draft | null>(null)
  const items = classItems(d.cls)
  const armors = [...ownArmor(c), ...ARMOR].filter(a => a.tier <= d.tier)
  // The numbers each set would give this character, features and bonuses included.
  const worn = (slug: string) => derive({ ...c, armor: slug })
  const rows: Row[] = [...armors.map(a => a.slug), UNARMORED].map(slug => {
    const a = armorOf(c, slug)
    const w = worn(slug)
    return {
      id: slug,
      state: c.armor === slug ? 'on' : undefined,
      onPick: () => pk.now(slug),
      cells: [
        a?.name ?? 'Unarmored',
        w.major.value,
        w.severe.value,
        w.armorScore.value,
        a ? <Rule f={a.feature} plain={isOwn(a.slug)} /> : ''
      ]
    }
  })
  const potions: Row[] = (Object.keys(POTIONS) as Potion[]).map(p => ({
    id: `potion-${p}`,
    state: c.potion === p ? 'on' : undefined,
    onPick: () => set(x => ({ ...x, potion: p })),
    cells: [POTIONS[p], <span className="mx-text">{POTION_RULE[p]}</span>]
  }))
  const packed: Row[] = items.map((item, i) => ({
    id: `item-${i}`,
    state: c.classItem === i ? 'on' : undefined,
    onPick: () => set(x => ({ ...x, classItem: i })),
    cells: [item]
  }))
  const a = armorOf(c, pk.peek)
  const slug = a || pk.peek === UNARMORED ? pk.peek : null
  const w = slug ? worn(slug) : null
  const chosen = !!slug && slug === c.armor
  const entry: Entry | null = w && {
    name: a?.name ?? 'Unarmored',
    kind: a ? `Tier ${a.tier} armor` : 'No armor',
    page: a?.source.page || undefined,
    href: gearPath('armor', a?.slug),
    chosen,
    choose: chosen
      ? undefined
      : {
          label: `Select ${a?.name ?? 'Unarmored'}`,
          run: () => f?.act(x => ({ ...x, armor: slug }))
        },
    body: (
      <>
        <p className="wz-about">Your numbers with this on:</p>
        <Figures
          list={[
            ['Armor Score', w.armorScore.value],
            ['Evasion', w.evasion?.value ?? '–']
          ]}
        />
        <div className="wz-harm">
          <DamageRail c={c} d={w} />
        </div>
        {a?.feature && (
          <article className="blk">
            <h3>{a.feature.name}</h3>
            <p>{a.feature.text}</p>
          </article>
        )}
        <p className="says">
          {a
            ? `Its thresholds are ${a.thresholds.major} and ${a.thresholds.severe}, plus your level, ${d.level}. `
            : 'While unarmored, your character’s base Armor Score is 0, their Major threshold is equal to their level, and their Severe threshold is equal to twice their level. '}
          When you take damage, you can mark one Armor Slot to reduce the severity of the damage by
          one threshold.
        </p>
      </>
    )
  }
  return (
    <PageFrame
      title="Armor and pack"
      rule="One set of armor, one potion and one class item. Everyone also carries a torch, 50 feet of rope, basic supplies and a handful of gold."
      peek={pk}
      entry={entry}
    >
      <OwnGear kind="armor" c={c} tier={d.tier} act={f?.act} own={own} />
      <Matrix
        label="Armor"
        name="Armor"
        className="mx-armor"
        tpl="minmax(0, 1fr) 5.2rem 5.4rem 3.4rem minmax(0, 1.5fr)"
        cols={[
          { head: `Major at level ${d.level}`, kind: 'num', label: 'Major' },
          { head: `Severe at level ${d.level}`, kind: 'num', label: 'Severe' },
          { head: 'Score', kind: 'num', label: 'Score' },
          { head: 'Feature', kind: 'text' }
        ]}
        rows={rows}
        peek={pk}
      />
      <Matrix
        label="Potion"
        className="mx-pack"
        name="One potion"
        tpl="14rem minmax(0, 1fr)"
        cols={[{ head: '', kind: 'text' }]}
        rows={potions}
      />
      <Matrix
        label="Class item"
        className="mx-pack"
        name="One class item"
        tpl="minmax(0, 1fr)"
        cols={[]}
        rows={packed}
        note={
          items.length === 0 && (
            <p>
              Choose a <a href={href.build(c.id, 'class')}>class</a> first: each class offers two
              items.
            </p>
          )
        }
      />
    </PageFrame>
  )
}
