/**
 * What would break a v1 client: a collection, property or nested property that disappears or
 * changes type, or a property that becomes required. Additions are allowed (spec §4).
 */
export type Shape = { required: string[]; properties: Record<string, unknown> }

export function contractBreaks(
  baseline: Record<string, Shape>,
  current: Record<string, Shape>,
  at = '',
): string[] {
  const breaks: string[] = []
  for (const [name, was] of Object.entries(baseline)) {
    const now = current[name]
    const here = at ? `${at}.${name}` : name
    if (!now) {
      breaks.push(`${here} was removed`)
      continue
    }
    for (const r of now.required)
      if (!was.required.includes(r)) breaks.push(`${here}.${r} became required`)
    for (const [prop, type] of Object.entries(was.properties)) {
      const next = now.properties[prop]
      if (next === undefined) breaks.push(`${here}.${prop} was removed`)
      else if (typeof type === 'object' && typeof next === 'object')
        breaks.push(...contractBreaks({ [prop]: type as Shape }, { [prop]: next as Shape }, here))
      else if (JSON.stringify(type) !== JSON.stringify(next))
        breaks.push(`${here}.${prop} changed type`)
    }
  }
  return breaks
}
