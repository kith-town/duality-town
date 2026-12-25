/** The armor worn, by its name: on hover, the item's own numbers, before level or cards add to them. */
import type { Armor } from './data'
import { gearPath } from './homebrew'
import { Md } from './marks'
import { Note } from './Note'

export function ArmorName({ armor, children }: { armor: Armor; children: string }) {
  const { name, tier, baseScore, thresholds, feature, source, slug } = armor
  return (
    <Note
      title={name}
      text={
        <>
          <p>Tier {tier}</p>
          {feature && (
            <p>
              <b>{feature.name}:</b> <Md text={feature.text} inline />
            </p>
          )}
        </>
      }
      lines={[
        `${baseScore} Base Armor Score`,
        `${thresholds.major} Base Major threshold`,
        `${thresholds.severe} Base Severe threshold`
      ]}
      page={source.page || undefined}
      href={gearPath('armor', slug)}
    >
      {children}
    </Note>
  )
}
