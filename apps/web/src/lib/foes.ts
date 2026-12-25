/** The adversaries an environment names ("Beasts (Bear, Dire Wolf), Merchant"), for a link to each. */

type Named = { name: string; slug: string }
/** A run of the text, and the adversary it names. */
export type Run = { text: string; slug?: string }

const key = (name: string) => name.toLowerCase().replaceAll('’', "'")
/** The SRD's own two spellings of one adversary. */
const SPELLED: Record<string, string> = { corruptor: 'corrupter' }

/**
 * `text` in runs, in order. A name counts as the SRD writes it there: many of them ("Cryptimoths"),
 * or without what its group already says ("Jagged Knife Bandits (Hexer, …)"). A group's own name,
 * and a kind that is no one adversary ("Any", "Guards"), stay words.
 */
export function foesIn(text: string, adversaries: readonly Named[]): Run[] {
  const slugs = new Map(adversaries.map(a => [key(a.name), a.slug]))
  const runs: Run[] = []
  let group = ''
  const parts = text.split(/([,()]\s*)/)
  parts.forEach((part, i) => {
    const after = parts[i + 1] ?? ''
    if (after.startsWith('(')) group = part.trim().replace(/\s*\S+$/, '')
    else if (part.startsWith(')')) group = ''
    const said = key(part.trim())
    const name = SPELLED[said] ?? said
    const slug =
      name === '' || after.startsWith('(')
        ? undefined
        : [name, `${key(group)} ${name}`, name.replace(/s$/, '')]
            .map(n => slugs.get(n))
            .find(s => s !== undefined)
    if (part !== '') runs.push(slug === undefined ? { text: part } : { text: part, slug })
  })
  return runs
}
