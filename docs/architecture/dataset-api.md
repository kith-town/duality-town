# Dataset API

The SRD data's public interface ([ADR-002](../adr/002-dataset-api.md)). Static files, pre-rendered
from `packages/daggerheart-reference/data` by `apps/web/src/pages/api/v1/` and served by the one
Worker from `apps/web/.cloudflare/output`. The files' contents come from `daggerheart-reference/api`
(`lib/api.ts`), so tests hold them without a build; its paths, hashes and file text are the kit's
(`kithtown/api`), its shapes this API's own. `/api/` is the human documentation page.

1. **Paths** — `/api/v1/<srd>/` where `v1` is the API's shape and `<srd>` is the SRD version the
   data was imported from (`2.0`); `/api/v1/latest/` serves the same files for the newest SRD.
   `/api/v1/index.json` lists the SRD versions served.
2. **Files** — `index.json`, the manifest: per collection its count, the sha256 of its items and
   its URLs, plus the SRD file (`EDITION` in `lib/edition.ts`: version, date, PDF URL and the
   sha256 `dh-rules` records for it, errata carried), docs and the stability promise.
   `<collection>.json` holds `items`; `<collection>.schema.json` is the JSON Schema of one item,
   generated from the zod schema with `$id` set to its URL; `<collection>/<slug>.json` holds `item`.
3. **License** — every file carries `license`: the DPCGL §4.1 combined attribution and our §4.1(e)
   modifications statement. The data is offered under the DPCGL only (§2.2). Campaign frames stay
   out (§1.9.3). Errata apply only once the SRD carries them: the errata PDFs are not Public Game
   Content.
4. **Serving** — CORS-open and cached for an hour plus stale-while-revalidate (`public/_headers`).
5. **Stability** — Within v1 and one SRD version a change only adds: collections, optional fields,
   entities, corrected text. A field is never removed, renamed or retyped; a published slug stays.
   `tools/baselines/api-v1-contract.json` holds each collection's properties, types and required
   set; `api.test.ts` fails on a break. `bun --filter daggerheart-reference api:contract --update`
   rewrites it for an additive change only. A breaking shape change is `/api/v2/`, beside v1.
6. **New SRD version** — first freeze the current data with
   `bun --filter daggerheart-reference edition:snapshot` (`data/editions/<version>.json`), then add
   the new `EDITION`, re-import, and review the edition diff at `/changelog/<old>-to-<new>/`.
   Serve it at `/api/v1/<version>/` beside the old one; `latest` moves. (Serving the old edition's
   pages and API from its snapshot is not built yet.) Update `data/errata.json` for what the new
   SRD folds in.
7. **Pages follow the API** — reference pages read the API's collection files
   (`apps/web/src/lib/srd.ts`), so a page and its JSON cannot disagree. A page's address is the short
   one, `/<collection>/<slug>/`, on the latest SRD: links, the canonical tag and the sitemap use it
   (Jrvs, 2026-12-24; it was the numbered one before). `/<srd>/<collection>/<slug>/` answers too, so
   a link can stay on one edition; its canonical is the short page while that edition is the latest,
   and itself once it is replaced.
8. **No package** — nothing is published to npm, as in SU-SRD: the deployed commit is the release
   and the manifest's hashes say what changed.
9. **Character schema** — `/api/v1/character.schema.json` is the JSON Schema of one stored
   character (`apps/web/src/builder/schema.ts`, zod, type-checked against `Character`), not
   edition-scoped: its slugs point into the collections. The Builder's Export writes
   `{ format: "duality.town/characters", version: 1, exportedAt, schema, characters }`; Import
   checks each entry against it and gives it a new id. Campaign files have the same envelope
   (`duality.town/campaigns`) with no published schema.
