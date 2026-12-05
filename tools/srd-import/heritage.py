import re, json, sys
from srdlib import *

SRC = lambda l: {'book': 'SRD 2.0', 'page': l.page}

def head(l):
    return re.sub(r'\s+', ' ', l.text).strip()

def parse(pages, first, last, chapter, skip=()):
    """Entities under H12 headings from `first` to `last` page; returns (entities, intro sections)."""
    lines = merge_heads([l for p in pages[first - 1:last] for l in p])
    # start at the chapter heading
    s = next(i for i, l in enumerate(lines) if l.kind.startswith('H') and head(l) == chapter)
    lines = lines[s + 1:]
    ents, intro, cur, key, buf = [], [], None, None, []
    pre = []  # lines before the first entity (chapter intro)
    def flush():
        nonlocal buf
        if cur is not None:
            if key == 'description':
                cur['description'] = body_md(buf)
            elif key == 'features':
                cur['features'] = features(buf, kinds=False)
            elif key == 'questions':
                cur['questions'] = [p[2:] for p in (para_md(x) for x in paragraphs(buf)) if p.startswith('- ')]
        buf = []
    for l in lines:
        t = head(l)
        if l.kind.startswith('H1') and int(l.kind[1:]) >= 17:
            break  # next chapter
        if l.kind.startswith('H') and l.kind != 'H7':
            flush()
            if t in skip:
                cur = None; key = None
                sec = {'title': titlecase(t), 'source': SRC(l), 'lines': []}
                intro.append(sec)
                continue
            cur = {'slug': slugify(t), 'name': titlecase(t), 'source': SRC(l)}
            ents.append(cur); key = 'description'
            continue
        if l.kind.startswith('B') and not is_label_start(l) and t.isupper():
            flush()
            key = 'questions' if 'QUESTIONS' in t else 'features'
            continue
        if cur is None:
            (intro[-1]['lines'] if intro else pre).append(l)
        else:
            buf.append(l)
    flush()
    return ents, pre, intro

if __name__ == '__main__':
    pages = load(sys.argv[1])
    anc, apre, aintro = parse(pages, 32, 38, 'ANCESTRIES', skip=('ANCESTRY FEATURES', 'MIXED ANCESTRY'))
    com, cpre, cintro = parse(pages, 38, 42, 'COMMUNITIES')
    tra, tpre, tintro = parse(pages, 42, 45, 'TRANSFORMATIONS', skip=('GRANTING TRANSFORMATIONS',))
    kin = [a for a in anc if a['slug'].endswith('kin') and a['slug'] != 'elemental-kin']
    for a in kin:
        a['variantOf'] = 'elemental-kin'
    out = {'ancestries': anc, 'communities': com, 'transformations': tra,
           'intro': {'ancestries': [rich_md(apre)] + [{'title': s['title'], 'body': rich_md(s['lines']), 'source': s['source']} for s in aintro],
                     'communities': [rich_md(cpre)],
                     'transformations': [rich_md(tpre)] + [{'title': s['title'], 'body': rich_md(s['lines']), 'source': s['source']} for s in tintro]}}
    json.dump(out, sys.stdout, indent=1, ensure_ascii=False)
