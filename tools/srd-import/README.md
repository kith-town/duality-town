# srd-import

Normalizes the Daggerheart SRD 2.0 PDF into `packages/daggerheart-reference/data/*.json`, one
file per collection, in one pass. It reads the PDF's fonts and positions with
[MuPDF](https://mupdf.readthedocs.io) (the `mupdf` package, a dev dependency of `tools`):
headings are Eveleth, labels bold-italic Questa Sans, tables are columns of positioned text.
MuPDF is AGPL-3.0 (as PyMuPDF, which the importer used before, is): it runs here as a dev tool
only, never in the site or the bot.

```bash
# with kith-town/dh-rules checked out beside this repo
bun run reference:import
bun --filter daggerheart-reference validate
```

After the import, **the JSON is the source**: fix a typo in the JSON, not here, and only re-run
this for a new SRD edition, then review the diff. The Witherwild campaign frame (pp. 184-189)
is a rules section, `the-witherwild`: SRD 2.0 p.1 names it Public Game Content.

| Module          | Pages    | Writes                                                               |
| --------------- | -------- | -------------------------------------------------------------------- |
| `classes.ts`    | 9-31     | classes, subclasses, beastforms, class sections (stances, companion) |
| `heritage.ts`   | 32-45    | ancestries, communities, transformations                             |
| `cards.ts`      | 206-224  | domain-cards (`normalize.ts` reads domains from p. 7)                |
| `equipment.ts`  | 55-84    | weapons (incl. combat wheelchair), armor, items, consumables         |
| `statblocks.ts` | 97-182   | adversaries, environments                                            |
| `rules.ts`      | the rest | rules sections as Markdown, tables included                          |
| `srdlib.ts`     |          | PDF lines to Markdown, paragraphs, features, tables, ligature repair |
