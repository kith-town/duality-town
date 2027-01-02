/** What a Legendary or Mythic Hybrid is made of (SRD p.18): its forms, then what it takes from them. */
import { cap } from '../lib/words'
import { Md } from './marks'
import { Facet, Opts } from './trayParts'
import { type Hybrid, hybridOffers, partsFor, trimHybrid } from './wilds'

export function HybridPicks({
  slug,
  made,
  set
}: {
  slug: string
  made: Hybrid
  set: (x: Hybrid) => void
}) {
  const o = hybridOffers(slug, made.forms)
  /** One more or one fewer; a full list takes no more. */
  const flip = (key: keyof Hybrid, x: string) => {
    const list = made[key]
    set(
      trimHybrid(slug, {
        ...made,
        [key]: list.includes(x) ? list.filter(y => y !== x) : [...list, x]
      })
    )
  }
  const facet = (key: keyof Hybrid, x: string, most: number, name: string) => {
    const on = made[key].includes(x)
    return (
      <Facet
        key={x}
        on={on}
        disabled={!on && made[key].length >= most}
        onClick={() => flip(key, x)}
      >
        {name}
      </Facet>
    )
  }
  const count = (key: keyof Hybrid, most: number) => (
    <small>
      {made[key].length}/{most}
    </small>
  )
  return (
    <>
      <Opts legend={<>Made of {count('forms', o.forms)}</>}>
        {partsFor(slug).map(b => facet('forms', b.slug, o.forms, b.name))}
      </Opts>
      {made.forms.length === o.forms && (
        <>
          <Opts legend={<>Advantages {count('advantages', o.advantagesToTake)}</>}>
            {o.advantages.map(a => facet('advantages', a, o.advantagesToTake, cap(a)))}
          </Opts>
          <Opts legend={<>Features {count('features', o.featuresToTake)}</>}>
            {o.features.map(f => facet('features', f.key, o.featuresToTake, f.name))}
          </Opts>
          {o.features.map(f => (
            <div key={f.key}>
              <b>{f.name}</b> ({f.from}): <Md inline text={f.text} />
            </div>
          ))}
        </>
      )}
    </>
  )
}
