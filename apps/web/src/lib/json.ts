/** A pre-rendered JSON file. `_headers` makes everything under `/api/` CORS-open. */
export const json = (body: unknown) =>
  new Response(`${JSON.stringify(body, null, 2)}\n`, {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  })
