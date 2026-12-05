# srd-import

Normalizes the Daggerheart SRD 2.0 PDF into `packages/daggerheart-reference/data/*.json`, one
file per collection, in one pass. Python, because it reads the PDF's fonts and positions with
[PyMuPDF](https://pymupdf.readthedocs.io): headings are Eveleth, labels bold-italic Questa Sans,
tables are columns of positioned text.

```bash
pip install pymupdf
# with DhSRD/dh-rules checked out beside this repo
bun run reference:import
bun --filter daggerheart-reference validate
```

After the import, **the JSON is the source**: fix a typo in the JSON, not here, and only re-run
this for a new SRD edition, then review the diff. It skips the Witherwild campaign frame
(pp. 184-189) on purpose, until Darrington Press confirms it may be published.

| Module | Pages | Writes |
| --- | --- | --- |
| `classes.py` | 9-31 | classes, subclasses, beastforms, class sections (stances, companion) |
| `heritage.py` | 32-45 | ancestries, communities, transformations |
| `cards.py` | 206-224 | domain-cards (`normalize.py` reads domains from p. 7) |
| `equipment.py` | 55-84 | weapons (incl. combat wheelchair), armor, items, consumables |
| `statblocks.py` | 97-182 | adversaries, environments |
| `rules.py` | the rest | rules sections as Markdown, tables included |
| `srdlib.py` | | PDF lines to Markdown, paragraphs, features, tables, ligature repair |
