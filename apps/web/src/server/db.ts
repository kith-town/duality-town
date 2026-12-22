/**
 * The slice of D1 the server code uses, so tests run it on `bun:sqlite`
 * (`__tests__/db.ts`). The shared database is the `SHARED` binding
 * (`cloudflare.config.ts`); its tables are `apps/web/migrations/*.sql`.
 */

export type SqlValue = string | number | null

export type Sql = {
  run(query: string, ...bindings: SqlValue[]): Promise<void>
  first<Row>(query: string, ...bindings: SqlValue[]): Promise<Row | null>
  all<Row>(query: string, ...bindings: SqlValue[]): Promise<Row[]>
}

export function d1Sql(db: D1Database): Sql {
  return {
    async run(query, ...bindings) {
      await db
        .prepare(query)
        .bind(...bindings)
        .run()
    },
    first: (query, ...bindings) =>
      db
        .prepare(query)
        .bind(...bindings)
        .first(),
    async all<Row>(query: string, ...bindings: SqlValue[]) {
      const { results } = await db
        .prepare(query)
        .bind(...bindings)
        .all<Row>()
      return results
    }
  }
}
