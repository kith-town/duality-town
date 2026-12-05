import re, json, sys
from srdlib import *

def head(l):
    return re.sub(r'\s+', ' ', l.text).strip()

def strip_regions(lines):
    """Drop stat blocks (an H12 then a "Tier N" line, up to the next heading) and tables (H8 header + rows)."""
    out, i, n = [], 0, len(lines)
    while i < n:
        l = lines[i]
        if l.kind == 'H12' and i + 1 < n and head(lines[i + 1]).startswith('Tier '):
            i += 1
            while i < n and not (lines[i].kind.startswith('H') and lines[i].kind != 'H7'):
                i += 1
            continue
        if l.kind == 'H8':
            pg, j = l.page, i
            while i < n and lines[i].kind == 'H8':
                i += 1
            x0 = l.x0 - 10
            while i < n and lines[i].kind == 'P' and lines[i].page == pg and lines[i].x0 >= x0:
                i += 1
            if not (55 <= pg <= 84):
                tb = tables(lines[j:i])
                if tb:
                    _, names, rows = tb[0]
                    t = Line(pg, l.x0, l.y0, l.x1, l.y1, [Run('', False, False, '', 0)])
                    t.md = md_table(names, rows)
                    out.append(t)
            continue
        out.append(l); i += 1
    return out

CHAPTERS = [(190, 'Supplemental Campaign Mechanics'), (85, 'Running an Adventure'), (46, 'Core Mechanics'), (7, 'Core Materials'), (4, 'Character Creation'), (1, 'Introduction')]
RANGES = [(3, 8), (9, 9), (46, 96), (158, 159), (183, 183), (190, 205)]
STOP = {9: 'ASSASSIN'}

def parse(pages):
    lines = []
    for a, b in RANGES:
        for p in range(a, b + 1):
            for l in pages[p - 1]:
                if p in STOP and l.kind.startswith('H') and head(l) == STOP[p]:
                    break
                lines.append(l)
    # drop the first-entity regions inside 55-96 that are not rules: stat blocks and tables
    lines = strip_regions(merge_heads(lines))
    chapter, sections, cur = None, [], None
    for l in lines:
        t = head(l)
        if l.kind == 'H28':
            chapter = titlecase(t)
            cur = {'title': chapter, 'chapter': chapter, 'source': {'book': 'SRD 2.0', 'page': l.page}, 'lines': [], 'h28': True}
            sections.append(cur)
            continue
        if l.kind == 'H17' or (l.kind.startswith('H') and l.kind[1:].isdigit() and int(l.kind[1:]) >= 17):
            if re.match(r'^TIER \d', t):
                cur['lines'].append(l); continue
            cur = {'title': titlecase(t), 'chapter': chapter, 'source': {'book': 'SRD 2.0', 'page': l.page}, 'lines': []}
            sections.append(cur)
            continue
        if cur is None:
            continue
        cur['lines'].append(l)
    # a heading wrapped onto two lines arrives as two sections, the first empty
    merged = []
    for s in sections:
        if merged and not merged[-1]['lines'] and merged[-1]['source']['page'] == s['source']['page'] and merged[-1].get('h28') == s.get('h28'):
            merged[-1]['title'] = titlecase(merged[-1]['title'] + ' ' + s['title'])
            merged[-1]['lines'] = s['lines']
            continue
        merged.append(s)
    sections = merged
    for s in sections:
        p = s['source']['page']
        s['chapter'] = next(c for lo, c in CHAPTERS if p >= lo)
    out = []
    for s in sections:
        s.pop('h28', None)
        body = rich_md(s.pop('lines'))
        # drop sub-headings left empty by removed tables and stat blocks
        body = re.sub(r'(^|\n\n)(#+ [^\n]+)(?=\n\n#+ |\s*$)', r'\1', body).strip()
        body = re.sub(r'(^|\n\n)(#+ [^\n]+)(?=\n\n#+ |\s*$)', r'\1', body).strip()
        if s['chapter'] == 'Contents':
            continue
        if not body and s['title'] == s['chapter']:
            continue
        s['body'] = body
        s['slug'] = slugify(s['title'])
        out.append(s)
    return out

if __name__ == '__main__':
    pages = load(sys.argv[1])
    json.dump(parse(pages), sys.stdout, indent=1, ensure_ascii=False)
