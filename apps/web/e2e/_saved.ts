import type { Route } from '@playwright/test'
import { type OpInput, patched } from 'kithtown/saving'

type Kept = Record<string, unknown>

/** An account's list kept in memory, answering a page's edits as the Worker does (`handleSavedList`). */
export function savedList(name: 'characters' | 'campaigns') {
  const items = new Map<string, Kept>()
  return {
    items,
    answer(route: Route) {
      const request = route.request()
      if (request.method() === 'GET')
        return route.fulfill({ json: { [name]: [...items.values()], deleted: [] } })
      const { ops } = request.postDataJSON() as { ops: OpInput[] }
      for (const op of ops)
        items.set(op.unitId, {
          ...patched(items.get(op.unitId) ?? {}, op),
          id: op.unitId,
          updatedAt: Date.now()
        })
      return route.fulfill({ json: { items: ops.map(op => items.get(op.unitId)) } })
    }
  }
}
