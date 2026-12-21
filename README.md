# duality-town

The code behind [duality.town](https://duality.town): a searchable, linkable reference for
the Daggerheart SRD, and later a character builder (`/build`) and campaign manager (`/campaign`).
Modelled on [salvageunion.io](https://salvageunion.io) (`kith-town/SalvageUnion-io`).

| Workspace                                                          | What it is                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`apps/web`](apps/web)                                             | The site: Astro pre-renders the SRD pages; one Cloudflare Worker on Workers Static Assets serves it.                                                                                                                                                                              |
| [`packages/daggerheart-reference`](packages/daggerheart-reference) | The schema-validated SRD dataset (zod) and its typed accessors.                                                                                                                                                                                                                   |
| [`tools`](tools)                                                   | The observability check, the build and deploy commands and the one-pass SRD importer ([`srd-import`](tools/srd-import)). The gates are in [`gates.config.ts`](gates.config.ts), run by `kithtown/gates`; rules extraction and search are `kithtown/rules` (`bun run rules:find`). |

```bash
bun install
bun run dev     # http://localhost:4321
bun run check   # every gate
```

[AGENTS.md](AGENTS.md) is the command reference, [docs/PLAN.md](docs/PLAN.md) the roadmap and
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) the decisions. Licence: [LICENSE.md](LICENSE.md).
