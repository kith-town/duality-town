/**
 * The table rooms, as `cloudflare.config.ts`'s `exports` declares them: reached
 * through `exports` from `cloudflare:workers`, so no `durable_objects`
 * binding is needed (as SU-SRD's rooms, ADR-064).
 */
import { exports } from 'cloudflare:workers'
import type { RoomDump } from 'kithtown/kith/worker/rooms'
import type { TableRoomStub, TableRooms } from '../tables'

type Namespace = { getByName(name: string): unknown }

export const tableRooms: TableRooms = id =>
  (exports as unknown as { TableRoom: Namespace }).TableRoom.getByName(id) as TableRoomStub

/** A table room's whole storage, for the nightly backup (`./backup.ts`). */
export const dumpTable = (id: string): Promise<RoomDump> =>
  (
    (exports as unknown as { TableRoom: Namespace }).TableRoom.getByName(id) as {
      dump(): Promise<RoomDump>
    }
  ).dump()
