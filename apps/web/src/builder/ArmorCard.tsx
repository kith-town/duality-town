/** The Builder's reading of a set of armor: the numbers it would give this character. */
import type { ReactNode } from 'react'
import type { Derived } from './character'
import type { Armor } from './data'
import { gearPath } from './homebrew'
import { Calc, Mark, PlayCard, working } from './marks'
import type { Stat } from './stats'

export function ArmorCard({
  shown,
  w,
  level,
  foot
}: {
  /** The armor, or none: unarmored. */
  shown: Armor | undefined
  /** The sheet with it on. */
  w: Derived
  level: number
  foot: ReactNode
}) {
  return (
    <PlayCard
      className="item"
      color="var(--kind-armor)"
      glyph="armor"
      banner={shown ? { label: 'Tier', value: shown.tier } : undefined}
      name={shown?.name ?? 'Unarmored'}
      href={gearPath('armor', shown?.slug)}
      type={
        shown ? `Armor · Base ${shown.thresholds.major} / ${shown.thresholds.severe}` : 'No armor'
      }
      badge={
        shown ? (
          <>
            {shown.baseScore}
            <Mark kind="armor" on />
          </>
        ) : undefined
      }
      badgeTitle="Base Armor Score"
      page={shown?.source.page || undefined}
      note={
        <p className="wz-prose">
          The numbers at the top are yours with this armor on. Damage at or above <b>Major</b> marks
          2 Hit Points; at or above <b>Severe</b>, 3; below Major, 1. Your <b>Armor Score</b> is how
          many Armor Slots you have: mark one to take 1 fewer.
        </p>
      }
      foot={foot}
    >
      <dl className="wz-sets">
        {(
          [
            ['Major', w.major],
            ['Severe', w.severe],
            ['Armor Score', w.armorScore],
            ['Evasion', w.evasion]
          ] as [string, Stat | null][]
        ).map(([k, stat]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>
              <Calc lines={working(stat)} total={stat?.value}>
                {stat?.value ?? '–'}
              </Calc>
            </dd>
          </div>
        ))}
      </dl>
      {shown ? (
        <>
          <p className="item-line">
            Base thresholds{' '}
            <b>
              {shown.thresholds.major} / {shown.thresholds.severe}
            </b>
            , plus your level ({level}). Base Armor Score <b>{shown.baseScore}</b>.
          </p>
          {shown.feature && (
            <div className="feat">
              <b>{shown.feature.name}.</b> {shown.feature.text}
            </div>
          )}
        </>
      ) : (
        <p className="item-line">
          Unarmored, your Major threshold is your level and your Severe threshold is twice your
          level.
        </p>
      )}
    </PlayCard>
  )
}
