# srd-import

Normalizes the Daggerheart SRD 2.0 PDF into `packages/daggerheart-reference/data/*.json`, one
file per collection, in one pass. Python, because it reads the PDF's fonts and positions with
[PyMuPDF](https://pymupdf.readthedocs.io): headings are Eveleth, labels bold-italic Questa Sans,
tables are columns of positioned text.

```bash
pip install pymupdf
# with jrvs-works/dh-rules checked out beside this repo
bun run reference:import
bun --filter daggerheart-reference validate
```

After the import, **the JSON is the source**: fix a typo in the JSON, not here, and only re-run
this for a new SRD edition, then review the diff. The Witherwild campaign frame (pp. 184-189)
is a rules section, `the-witherwild`: SRD 2.0 p.1 names it Public Game Content.

| Module | Pages | Writes |
| --- | --- | --- |
| `classes.py` | 9-31 | classes, subclasses, beastforms, class sections (stances, companion) |
| `heritage.py` | 32-45 | ancestries, communities, transformations |
| `cards.py` | 206-224 | domain-cards (`normalize.py` reads domains from p. 7) |
| `equipment.py` | 55-84 | weapons (incl. combat wheelchair), armor, items, consumables |
| `statblocks.py` | 97-182 | adversaries, environments |
| `rules.py` | the rest | rules sections as Markdown, tables included |
| `srdlib.py` | | PDF lines to Markdown, paragraphs, features, tables, ligature repair |
