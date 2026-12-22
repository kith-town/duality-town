/**
 * Pieces the campaign screens share: section headers, stat bubbles, the Fear
 * track, stat blocks drawn in the Builder's card frame, countdowns.
 */

import { Button } from 'kithtown/ui/react/button'
import type { ReactNode } from 'react'
import { Calc, Md, PlayCard, Track } from '../builder/marks'
import { clampFear, MAX_FEAR } from './campaign'
import type { Adversary, Environment } from './data'
import { pageOf, TYPE_COLOR } from './data'
import {
  type Countdown,
  canUntick,
  dynamicTicks,
  lineCost,
  ROLL_RESULTS,
  type RollResult,
  tick,
  untick
} from './encounter'

/** "+ 2", "− 1": a modifier as it follows a die. */
export const signedText = (n: number) => `${n < 0 ? '−' : '+'} ${Math.abs(n)}`

/** A section header in the sheet's language: a plum bar with a label and a count. */
export function Head({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <h2 className="pane-head">
      {children}
      {aside !== undefined && <span className="stat-label">{aside}</span>}
    </h2>
  )
}

/** One section of a page: its header joined to a framed body. */
export function Panel({
  title,
  aside,
  children
}: {
  title: ReactNode
  aside?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="camp-box">
      <Head aside={aside}>{title}</Head>
      <div className="camp-box-body">{children}</div>
    </section>
  )
}

/**
 * A number in a bubble that is round on the left and a squircle on the right,
 * with its label beside it. A sign, if any, is set small.
 */
export function Bubble({
  value,
  label,
  sub,
  lines,
  total,
  gold
}: {
  value: number | string
  label: string
  sub?: string
  lines?: string[]
  total?: string | number
  gold?: boolean
}) {
  const text = String(value)
  const sign = /^[+−-]/.test(text) ? text[0] : ''
  const num = sign ? text.slice(1) : text
  return (
    <div className={`bubble${gold ? ' gold' : ''}`}>
      <Calc className="bubble-num" lines={lines ?? []} total={total}>
        {sign && <small className="sign">{sign}</small>}
        {num}
      </Calc>
      <span className="bubble-label">
        {label}
        {sub && <small>{sub}</small>}
      </span>
    </div>
  )
}

/** Fear: up to 12 plum diamonds, the GM's own resource. */
export function FearTrack({
  value,
  onChange,
  big
}: {
  value: number
  onChange?: (n: number) => void
  big?: boolean
}) {
  return (
    <div className={`fear${big ? ' big' : ''}`}>
      <Track
        kind="hope"
        label="Fear"
        value={value}
        max={MAX_FEAR}
        onChange={onChange && (n => onChange(clampFear(n)))}
      />
      {onChange && (
        <span className="fear-btns">
          <Button native size="sm">
            <button
              type="button"
              className="mini"
              onClick={() => onChange(clampFear(value - 1))}
              aria-label="Spend a Fear"
            >
              −1
            </button>
          </Button>
          <Button native size="sm">
            <button
              type="button"
              className="mini"
              onClick={() => onChange(clampFear(value + 1))}
              aria-label="Gain a Fear"
            >
              +1
            </button>
          </Button>
        </span>
      )}
    </div>
  )
}

const KIND_LABEL = {
  action: 'Action',
  reaction: 'Reaction',
  passive: 'Passive',
  evolution: 'Evolution',
  fear: 'Fear Feature'
}
export const DMG = { physical: 'phy', magic: 'mag', 'physical or magic': 'phy or mag' }

function Features({ list }: { list: { name: string; kind?: string | null; text: string }[] }) {
  return (
    <div className="sb-features">
      {list.map((f, i) => (
        <div key={i} className="sb-feature">
          <Md
            text={`**${f.name}${f.kind ? ` - ${KIND_LABEL[f.kind as keyof typeof KIND_LABEL] ?? f.kind}` : ''}:** ${f.text}`}
          />
        </div>
      ))}
    </div>
  )
}

/** The stat line and features of an adversary, inside a card. */
export function AdversaryBody({ a, children }: { a: Adversary; children?: ReactNode }) {
  const th = (n: number | null) => (n === null ? '–' : n)
  return (
    <>
      <p className="sb-desc">{a.description}</p>
      <p className="sb-motives">
        <b>Motives &amp; Tactics:</b> {a.motives}
      </p>
      <dl className="sb-stats">
        <div>
          <dt>Difficulty</dt>
          <dd>{a.difficulty}</dd>
        </div>
        <div>
          <dt>Thresholds</dt>
          <dd>
            {th(a.thresholds.major)}/{th(a.thresholds.severe)}
          </dd>
        </div>
        <div>
          <dt>HP</dt>
          <dd>{a.hp ?? '–'}</dd>
        </div>
        <div>
          <dt>Stress</dt>
          <dd>{a.stress ?? '–'}</dd>
        </div>
      </dl>
      {children}
      <p className="sb-attack">
        <b>ATK {a.attack.modifier}</b> · {a.attack.name} · {a.attack.range} ·{' '}
        <b>
          {a.attack.damage} {a.attack.direct ? 'direct ' : ''}
          {DMG[a.attack.damageType]}
        </b>
      </p>
      {a.experiences?.length ? (
        <p className="sb-exp">
          <b>Experience:</b> {a.experiences.join(', ')}
        </p>
      ) : null}
      <Features list={a.features} />
    </>
  )
}

/** An adversary in the card frame, coloured by type, with its Battle Point cost. */
export function AdversaryCard({
  a,
  partySize,
  shut,
  fold,
  action,
  foot,
  type,
  children
}: {
  a: Adversary
  partySize: number
  /** The header's line when a fight is running: no Battle Points, which are spent by then. */
  type?: string
  shut?: boolean
  fold?: () => void
  action?: ReactNode
  foot?: ReactNode
  children?: ReactNode
}) {
  const cost = lineCost(a.type, a.type === 'Minion' ? partySize : 1, partySize)
  return (
    <PlayCard
      className="typed"
      color={TYPE_COLOR[a.type]}
      banner={{ label: 'Tier', value: a.tier }}
      name={a.name || 'Unnamed adversary'}
      href={pageOf('adversaries', a)}
      type={
        type === undefined ? (
          <>
            <b>
              {a.homebrew ? 'Homebrew ' : ''}
              {a.type}
              {a.hordeHp ? ` (${a.hordeHp}/HP)` : ''}
            </b>
            <span>
              Diff {a.difficulty} · HP {a.hp ?? '–'}
            </span>
          </>
        ) : (
          <b>{type}</b>
        )
      }
      badge={
        type === undefined && (
          <>
            {cost}
            <small> BP</small>
          </>
        )
      }
      badgeTitle={a.type === 'Minion' ? `Battle Points for ${partySize} Minions` : 'Battle Points'}
      page={a.homebrew ? undefined : a.source.page}
      shut={shut}
      fold={fold}
      action={action}
      foot={foot}
    >
      <AdversaryBody a={a}>{children}</AdversaryBody>
    </PlayCard>
  )
}

export function EnvironmentCard({
  e,
  shut,
  fold,
  action
}: {
  e: Environment
  shut?: boolean
  fold?: () => void
  action?: ReactNode
}) {
  return (
    <PlayCard
      className="typed"
      color="var(--teal)"
      banner={{ label: 'Tier', value: e.tier }}
      name={e.name || 'Unnamed environment'}
      href={pageOf('environments', e)}
      type={
        <>
          <b>
            {e.homebrew ? 'Homebrew ' : ''}
            {e.type} environment
          </b>
          <span>Diff {e.difficulty}</span>
        </>
      }
      page={e.homebrew ? undefined : e.source.page}
      shut={shut}
      fold={fold}
      action={action}
    >
      <p className="sb-desc">{e.description}</p>
      <p className="sb-motives">
        <b>Impulses:</b> {e.impulses}
      </p>
      <p className="sb-motives">
        <b>Potential Adversaries:</b> {e.potentialAdversaries}
      </p>
      <Features list={e.features} />
    </PlayCard>
  )
}

const KIND_NAMES: Record<Countdown['kind'], string> = {
  standard: 'Standard',
  progress: 'Progress',
  consequence: 'Consequence',
  'long-term': 'Long-term'
}

/** A countdown as a row of boxes that tick off, with the right buttons for its kind. */
export function CountdownRow({
  c,
  onChange,
  onRemove
}: {
  c: Countdown
  onChange: (c: Countdown) => void
  onRemove?: () => void
}) {
  const dynamic = c.kind === 'progress' || c.kind === 'consequence'
  const ticked = c.start - c.value
  return (
    <div className={`countdown k-${c.kind}${c.value === 0 ? ' done' : ''}`}>
      <div className="cd-top">
        <span className="cd-num" title={`${c.value} left of ${c.start}`}>
          {c.value}
        </span>
        <span className="cd-name">
          <b>{c.name}</b>
          <small>
            {KIND_NAMES[c.kind]}
            {c.loop ? ' · loops' : ''}
            {c.triggered ? ` · triggered ${c.triggered}×` : ''}
          </small>
        </span>
        <span className="cd-boxes" role="img" aria-label={`${ticked} of ${c.start} ticked`}>
          {Array.from({ length: c.start }, (_, i) => (
            <i key={i} className={i < ticked ? 'on' : ''} />
          ))}
        </span>
        <span className="cd-tools">
          <Button native>
            <button
              type="button"
              className="cd-tool"
              onClick={() => onChange(tick(c))}
              disabled={c.value === 0}
              aria-label={`Take one off ${c.name}`}
              title="One less"
            >
              −
            </button>
          </Button>
          <Button native>
            <button
              type="button"
              className="cd-tool"
              onClick={() => onChange(untick(c))}
              disabled={!canUntick(c)}
              aria-label={`Put one back on ${c.name}`}
              title="One more"
            >
              +
            </button>
          </Button>
          <Button native>
            <button
              type="button"
              className="cd-tool"
              onClick={() => onChange({ ...c, value: c.start })}
              disabled={c.value === c.start}
              aria-label={`Reset ${c.name}`}
              title="Reset to the start"
            >
              ↺
            </button>
          </Button>
          {onRemove && (
            <Button native>
              <button
                type="button"
                className="cd-tool"
                onClick={onRemove}
                aria-label={`Remove ${c.name}`}
                title="Remove"
              >
                ×
              </button>
            </Button>
          )}
        </span>
      </div>
      <div className={`cd-actions${dynamic ? ' rolls' : ''}`}>
        {dynamic ? (
          ROLL_RESULTS.map(r => {
            const n = dynamicTicks(c.kind as 'progress' | 'consequence', r.key as RollResult)
            return (
              <Button native size="sm" key={r.key}>
                <button
                  type="button"
                  className="mini"
                  disabled={n === 0 || c.value === 0}
                  title={n ? `Tick down ${n}` : 'No advancement'}
                  onClick={() => onChange(tick(c, n))}
                >
                  {r.label}
                  {n ? <small> −{n}</small> : null}
                </button>
              </Button>
            )
          })
        ) : (
          <Button native size="sm">
            <button
              type="button"
              className="mini"
              disabled={c.value === 0}
              onClick={() => onChange(tick(c))}
            >
              {c.kind === 'long-term' ? 'Rest taken' : 'Action roll'} <small>−1</small>
            </button>
          </Button>
        )}
      </div>
    </div>
  )
}
