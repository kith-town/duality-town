/** The wizard's second step, in three pages: an ancestry or a mix of two, a community, and a transformation. */
import { useContext } from 'react'
import { ANCESTRIES, COMMUNITIES, find, TRANSFORMATIONS } from './data'
import { FeatureBlocks } from './EntryParts'
import { Matrix, type Row, Rule } from './Matrix'
import { Md } from './marks'
import { KeptHere } from './PickControls'
import { href } from './store'
import { setTransformation } from './transform'
import { usePeek } from './usePeek'
import { Density, type Entry, Frame, PageFrame, type StepProps } from './wizardFrame'

export function AncestryStep({ c, set }: StepProps) {
  const f = useContext(Frame)
  const pk = usePeek()
  /** Where the character's first feature comes from, and their second. */
  const taken = [c.ancestry, c.ancestry2 ?? c.ancestry]
  const norm = (first: string | null, second: string | null) => ({
    ancestry: first,
    ancestry2: second === first ? null : second
  })
  /** Take an ancestry for one feature, the first or the second, and leave the other as it is. */
  const takeOne = (slug: string, i: number) =>
    set(x => ({
      ...x,
      ...(i === 0 ? norm(slug, x.ancestry2 ?? x.ancestry) : norm(x.ancestry ?? slug, slug))
    }))
  const rows: Row[] = ANCESTRIES.map(a => {
    const has = taken.map(slug => slug === a.slug)
    const mixed = has[0] !== has[1]
    return {
      id: a.slug,
      state: mixed ? 'part' : has[0] ? 'on' : undefined,
      onPick: () => pk.now(a.slug),
      cells: [
        a.name,
        ...[0, 1].map(i => (
          <Rule key={i} f={a.features[i]} short={!f?.full} taken={mixed && has[i]} />
        ))
      ]
    }
  })
  const a = find.ancestry(pk.peek)
  const whole = !!a && taken.every(slug => slug === a.slug)
  const entry: Entry | undefined = a && {
    name: a.name,
    kind: 'Ancestry',
    page: a.source.page,
    href: `/ancestries/${a.slug}/`,
    chosen: whole,
    choose: whole
      ? undefined
      : {
          label: `Select ${a.name}`,
          run: () => set(x => ({ ...x, ...norm(a.slug, a.slug) }))
        },
    body: (
      <>
        <p className="wz-about">{a.description}</p>
        <FeatureBlocks
          list={a.features}
          kind="Ancestry feature"
          page={a.source.page}
          href={`/ancestries/${a.slug}/`}
          foot={i => (
            <>
              {taken[i] === a.slug && <KeptHere name={a.features[i]?.name} c={c} set={set} />}
              {!whole && (
                <button
                  type="button"
                  className="mini"
                  aria-pressed={taken[i] === a.slug}
                  onClick={() => takeOne(a.slug, i)}
                >
                  {taken[i] === a.slug ? 'Taken ✓' : 'Take only this feature'}
                </button>
              )}
            </>
          )}
        />
        {!whole && (
          <p className="says">
            You must choose the first feature from one ancestry and the second from another.
          </p>
        )}
      </>
    )
  }
  return (
    <PageFrame
      title="Ancestry"
      rule="Gives two features. For a Mixed Ancestry, take one from each of two."
      tools={<Density />}
      peek={pk}
      entry={entry}
    >
      <Matrix
        label="Ancestries"
        name="Ancestry"
        tpl="7.5rem minmax(0, 1fr) minmax(0, 1fr)"
        cols={[
          { head: 'First feature', kind: 'text' },
          { head: 'Second feature', kind: 'text' }
        ]}
        rows={rows}
        peek={pk}
        full={!!f?.full}
      />
    </PageFrame>
  )
}

export function CommunityStep({ c, set }: StepProps) {
  const pk = usePeek()
  const rows: Row[] = COMMUNITIES.map(k => ({
    id: k.slug,
    state: c.community === k.slug ? 'on' : undefined,
    onPick: () => pk.now(k.slug),
    cells: [k.name, <Rule key="rule" f={k.features[0]} />]
  }))
  const k = find.community(pk.peek)
  const chosen = !!k && k.slug === c.community
  const entry: Entry | undefined = k && {
    name: k.name,
    kind: 'Community',
    page: k.source.page,
    href: `/communities/${k.slug}/`,
    chosen,
    choose: chosen
      ? undefined
      : { label: `Select ${k.name}`, run: () => set(x => ({ ...x, community: k.slug })) },
    body: (
      <>
        <p className="wz-about">{k.description}</p>
        <FeatureBlocks
          list={k.features}
          kind="Community feature"
          page={k.source.page}
          href={`/communities/${k.slug}/`}
          foot={i => chosen && <KeptHere name={k.features[i]?.name} c={c} set={set} />}
        />
        <p className="wz-about">
          <b>Often:</b> {k.adjectives.join(', ')}.
        </p>
      </>
    )
  }
  return (
    <PageFrame title="Community" rule="Gives one feature." peek={pk} entry={entry}>
      <Matrix
        label="Communities"
        name="Community"
        tpl="7.5rem minmax(0, 1fr)"
        cols={[{ head: 'Feature', kind: 'text' }]}
        rows={rows}
        peek={pk}
      />
    </PageFrame>
  )
}

/** No transformation, as a row of the list. */
const NONE = 'none'

/**
 * Transformations (SRD 2.0 p.42): optional, given by the GM during play or offered at creation. One
 * at most, so taking another replaces it.
 */
export function TransformationStep({ c, set }: StepProps) {
  const f = useContext(Frame)
  const pk = usePeek()
  const take = (slug: string | null) => set(x => setTransformation(x, slug))
  const held = find.transformation(c.transformation)
  const first = find.ancestry(c.ancestry)
  const heritage = [first?.features[0], (find.ancestry(c.ancestry2) ?? first)?.features[1]]
  const answer = (i: number, text: string) =>
    set(x => {
      const list = [...x.transformationAnswers]
      list[i] = text
      return { ...x, transformationAnswers: Array.from(list, a => a ?? '') }
    })
  const rows: Row[] = [
    {
      id: NONE,
      state: c.transformation === null ? 'on' : undefined,
      direct: true,
      onPick: () => take(null),
      cells: ['None', '', '']
    },
    ...TRANSFORMATIONS.map(
      (t): Row => ({
        id: t.slug,
        state: c.transformation === t.slug ? 'on' : undefined,
        onPick: () => pk.now(t.slug),
        cells: [t.name, ...[0, 1].map(i => <Rule key={i} f={t.features[i]} short={!f?.full} />)]
      })
    )
  ]
  const t = find.transformation(pk.peek)
  const chosen = !!t && t.slug === c.transformation
  const entry: Entry | undefined = t && {
    name: t.name,
    kind: 'Transformation',
    page: t.source.page,
    href: `/transformations/${t.slug}/`,
    chosen,
    choose: chosen ? undefined : { label: `Select ${t.name}`, run: () => take(t.slug) },
    body: (
      <>
        <div className="wz-about">
          <Md text={t.description} />
        </div>
        <FeatureBlocks
          list={t.features}
          kind="Transformation feature"
          page={t.source.page}
          href={`/transformations/${t.slug}/`}
        />
        <h3>Questions</h3>
        <ul className="wz-about">
          {t.questions.map(q => (
            <li key={q}>{q}</li>
          ))}
        </ul>
      </>
    )
  }
  return (
    <PageFrame
      title="Transformation"
      rule="Optional. Ask your GM. A character can have one."
      tools={<Density />}
      peek={pk}
      entry={entry}
      aside={
        held && (
          <>
            {held.slug === 'shapeshifter' && (
              <>
                <h3>Only Skin Deep: the ancestry feature you keep</h3>
                {heritage.every(x => x) ? (
                  <div className="facets">
                    {heritage.map(
                      (x, i) =>
                        x && (
                          <button
                            key={x.name}
                            type="button"
                            className="mini"
                            aria-pressed={(c.skinDeep ?? 0) === i}
                            onClick={() => set(y => ({ ...y, skinDeep: i }))}
                          >
                            {x.name}
                          </button>
                        )
                    )}
                  </div>
                ) : (
                  <p className="says">
                    Choose an <a href={href.build(c.id, 'ancestry')}>ancestry</a> first.
                  </p>
                )}
              </>
            )}
            {held.slug === 'reanimated' && (
              <p className="says">
                When a character gains the Reanimated transformation, their maximum loadout is
                reduced to one. During a rest, they can use a downtime move to raise their maximum
                loadout by one until they reach the normal maximum loadout of five.
              </p>
            )}
            <h3>Questions for the {held.name}</h3>
            {held.questions.map((q, i) => (
              <label key={q} className="question">
                <span>{q}</span>
                <textarea
                  rows={2}
                  value={c.transformationAnswers[i] ?? ''}
                  onChange={e => answer(i, e.target.value)}
                />
              </label>
            ))}
          </>
        )
      }
    >
      <Matrix
        label="Transformations"
        name="Transformation"
        tpl="8.5rem minmax(0, 1fr) minmax(0, 1fr)"
        cols={[
          { head: 'Features', kind: 'text' },
          { head: '', kind: 'text' }
        ]}
        rows={rows}
        peek={pk}
        full={!!f?.full}
      />
    </PageFrame>
  )
}
