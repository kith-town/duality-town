/** The domain cards: the loadout, then the vault, both in view. */
import { Button } from 'kithtown/ui/react/button'
import { counterFor } from './abilities'
import { VAULT_FOR_GOOD } from './character'
import type { Desk } from './desk'
import { cap, HandCard } from './marks'
import { Uses } from './Rest'
import { CounterMarks, ForGood } from './SheetCards'
import { signed } from './stats'

export function DeckColumn({ desk }: { desk: Desk }) {
  const { c, d, readOnly, play, roll, deal, short, open } = desk
  const { x: counterContext, counters, setCounter, uses, folded, fold } = deal
  /** A card that asks for a choice when taken, with the choice still to make: it stays open. */
  const unchosen = (slug: string) =>
    (slug === 'vitality' && (c.cardChoices?.vitality ?? []).length < 2) ||
    (slug === 'master-of-the-craft' && (c.cardChoices?.craft ?? []).length === 0)
  const spellTrait = d.spellcastTrait
  const spellStat = spellTrait ? d.traits[spellTrait] : null
  return (
    <div className="scol scol-cards">
      <fieldset className="ro-lock" disabled={readOnly}>
        <section className="scol pane" id="pane-cards" data-pane="cards" aria-label="Domain cards">
          <h2 className="pane-head sheet-banner" id="deck-loadout-head">
            Loadout
            <span className="stat-label">
              {d.loadout.length}/{d.loadoutMax}
            </span>
          </h2>
          <div className="hand" id="deck-loadout">
            {d.loadout.map(k => (
              <HandCard
                key={k.slug}
                card={k}
                shut={folded(`card:${k.slug}`)}
                fold={() => fold(`card:${k.slug}`)}
              >
                {(() => {
                  const counter = counterFor(k, counterContext)
                  return (
                    counter && (
                      <CounterMarks
                        counter={counter}
                        value={counters[`card:${k.slug}`]}
                        onChange={n => setCounter(`card:${k.slug}`, n)}
                      />
                    )
                  )
                })()}
                <Uses owner={`card:${k.slug}`} text={k.text} {...uses} />
                {spellTrait && spellStat && /Spellcast Roll/i.test(k.text) && (
                  <Button native size="sm">
                    <button
                      type="button"
                      className="mini"
                      aria-label={`Roll Spellcast: ${k.name}`}
                      title={`Spellcast Roll: 2d12 ${d.spellcastTraits
                        .map(t => `${signed(d.traits[t]?.value ?? 0)} ${cap(t)}`)
                        .join(' or ')}`}
                      onClick={() =>
                        roll({
                          label: `Spellcast: ${k.name}`,
                          parts: [],
                          traits: d.spellcastTraits
                        })
                      }
                    >
                      Roll
                    </button>
                  </Button>
                )}
                <Button native size="sm">
                  <button
                    type="button"
                    className="mini"
                    onClick={() => play({ vault: [...c.play.vault, k.slug] })}
                  >
                    To vault
                  </button>
                </Button>
              </HandCard>
            ))}
            {d.loadout.length < d.loadoutMax && (
              <p className="hand-empty">
                {d.loadoutMax - d.loadout.length} open{' '}
                {d.loadoutMax - d.loadout.length === 1 ? 'slot' : 'slots'}
              </p>
            )}
          </div>
          <h2 className="pane-head sheet-banner" id="deck-vault-head">
            Vault
            <span className="stat-label">{d.vault.length}</span>
          </h2>
          <div className="hand vault" id="deck-vault">
            {d.vault.map(k => {
              const full = d.loadout.length >= d.loadoutMax
              const stressLeft = d.stress.value - c.play.stress
              const back = c.play.vault.filter(s => s !== k.slug)
              return (
                <HandCard
                  key={k.slug}
                  card={k}
                  shut={short(`vault:${k.slug}`) && !unchosen(k.slug)}
                  fold={() => open(`vault:${k.slug}`)}
                >
                  {VAULT_FOR_GOOD.includes(k.slug) ? (
                    <ForGood c={c} d={d} slug={k.slug} />
                  ) : full ? (
                    <span className="hint">Loadout is full</span>
                  ) : k.recallCost === 0 ? (
                    <Button native size="sm">
                      <button type="button" className="mini" onClick={() => play({ vault: back })}>
                        Move to loadout
                      </button>
                    </Button>
                  ) : (
                    <>
                      <Button native size="sm">
                        <button
                          type="button"
                          className="mini"
                          onClick={() => play({ vault: back })}
                        >
                          Swap in at a rest
                        </button>
                      </Button>
                      <Button native size="sm">
                        <button
                          type="button"
                          className="mini"
                          disabled={k.recallCost > stressLeft}
                          title={`Recall Cost ${k.recallCost}`}
                          onClick={() =>
                            play({ vault: back, stress: c.play.stress + k.recallCost })
                          }
                        >
                          Recall now: mark {k.recallCost} Stress
                        </button>
                      </Button>
                    </>
                  )}
                </HandCard>
              )
            })}
            {d.vault.length === 0 && (
              <p className="hand-empty">No cards are set aside in the vault.</p>
            )}
          </div>
        </section>
      </fieldset>
    </div>
  )
}
