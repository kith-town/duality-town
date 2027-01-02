/** What an entry of the wizard has to read, in the sheet's own pieces: its numbers, and a block to a feature. */
import type { ReactNode } from 'react'
import { abilities } from './abilities'
import { Block } from './Block'
import type { Page } from './data'
import { Md } from './marks'

export type Figure = [name: string, value: ReactNode, note?: ReactNode]

/** An entry's numbers in a row, each over its name (the reference's Figures.astro). */
export function Figures({ list }: { list: Figure[] }) {
  return (
    <dl className="figures">
      {list.map(([name, value, note]) => (
        <div key={name} className="figure">
          <dt className="figure-name">
            {name}
            {note && <small>{note}</small>}
          </dt>
          <dd className={/\d/.test(String(value)) ? 'num' : 'num word'}>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** A block to each feature, in the colour of what it belongs to. */
export function FeatureBlocks({
  list,
  kind,
  color,
  page,
  href,
  foot
}: {
  list: { name: string; text: string }[]
  /** "Class feature": what the note on a name says it is. */
  kind: string
  color?: string
  page?: Page | undefined
  href?: string
  /** What can be done with one, under its rules. */
  foot?: (i: number) => ReactNode
}) {
  return (
    <div className="blocks">
      {abilities(list).map((a, i) => (
        <Block
          key={a.name}
          name={a.name}
          color={color}
          note={
            <>
              <p>{kind}.</p>
              {a.asides.map(t => (
                <Md key={t.name} text={`**${t.name}:** ${t.text}`} />
              ))}
            </>
          }
          page={page}
          href={href}
          foot={foot?.(i)}
        >
          <Md text={a.text} />
        </Block>
      ))}
    </div>
  )
}
