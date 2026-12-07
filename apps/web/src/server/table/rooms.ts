/**
 * The table rooms, as `wrangler.jsonc`'s `exports` declares them: reached
 * through `exports` from `cloudflare:workers`, so no `durable_objects`
 * binding is needed (as SU-SRD's rooms, ADR-064).
 */
import { exports } from 'cloudflare:workers'
import type { TableRoomStub, TableRooms } from '../tables'

type Namespace = { getByName(name: string): unknown }

export const tableRooms: TableRooms = (id) =>
  (exports as unknown as { TableRoom: Namespace }).TableRoom.getByName(id) as TableRoomStub
