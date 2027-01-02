/** A Syndicate Rogue's contacts (Well-Connected, SRD p.24): a name, how they help, and one fact from the book's list. */
import { Button } from 'kithtown/ui/react/button'
import { useState } from 'react'
import { newId } from '../lib/newId'
import type { Desk } from './desk'
import {
  CONTACT_FACTS,
  type Contact,
  MAX_CONTACT_NAME,
  MAX_CONTACTS,
  MAX_PICK
} from './featurePicks'
import { OwnForm } from './OwnForm'

export function Contacts({ desk: { c, play, readOnly } }: { desk: Desk }) {
  const [editing, setEditing] = useState<string | null>(null)
  const list = c.play.contacts ?? []
  const put = (contacts: Contact[]) => {
    play({ contacts })
    setEditing(null)
  }
  if (readOnly && !list.length) return null
  return (
    <div className="bag">
      {list.length > 0 && (
        <ul className="inv">
          {list.map(k => (
            <li key={k.id} className={editing === k.id ? 'inv-editing' : 'inv-own'}>
              {editing === k.id ? (
                <ContactForm
                  start={k}
                  onSubmit={next => put(list.map(x => (x.id === k.id ? next : x)))}
                  onCancel={() => setEditing(null)}
                  onRemove={() => put(list.filter(x => x.id !== k.id))}
                />
              ) : (
                <Button native>
                  <button
                    type="button"
                    className="inv-item"
                    aria-label={`Edit ${k.name}`}
                    onClick={() => setEditing(k.id)}
                  >
                    <span className="inv-name">{k.name}</span>
                    {k.useful && <span className="inv-note">{k.useful}</span>}
                    {k.fact && <span className="inv-note">{k.fact}</span>}
                  </button>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!readOnly && editing === null && list.length < MAX_CONTACTS && (
        <ContactForm onSubmit={next => put([...list, next])} />
      )}
    </div>
  )
}

function ContactForm({
  start,
  onSubmit,
  onCancel,
  onRemove
}: {
  start?: Contact
  onSubmit: (k: Contact) => void
  onCancel?: () => void
  onRemove?: () => void
}) {
  const [name, setName] = useState(start?.name ?? '')
  const [useful, setUseful] = useState(start?.useful ?? '')
  const [fact, setFact] = useState(start?.fact ?? '')
  return (
    <OwnForm
      label={start ? `Edit ${start.name}` : 'Add a contact'}
      name={name}
      setName={setName}
      nameLabel={start ? 'Contact’s name' : 'Add a contact'}
      newLabel="Add a contact"
      maxName={MAX_CONTACT_NAME}
      submit={start ? 'Save' : 'Add'}
      editing={!!start}
      onSubmit={() => {
        onSubmit({ id: start?.id ?? newId(), name: name.trim(), useful: useful.trim(), fact })
        if (start) return
        setName('')
        setUseful('')
        setFact('')
      }}
      onCancel={onCancel}
      onRemove={onRemove}
    >
      <div className="inv-row">
        <input
          className="inv-in"
          value={useful}
          placeholder="How they could be useful"
          aria-label="How they could be useful"
          maxLength={MAX_PICK}
          onChange={e => setUseful(e.target.value)}
        />
      </div>
      <div className="inv-row">
        <select
          className="inv-in"
          aria-label="One fact about them"
          value={fact}
          onChange={e => setFact(e.target.value)}
        >
          <option value="">Choose one fact…</option>
          {CONTACT_FACTS.map(f => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </div>
    </OwnForm>
  )
}
