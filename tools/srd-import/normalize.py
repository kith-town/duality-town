"""Normalize the Daggerheart SRD 2.0 PDF into one JSON file per collection.

    python3 tools/normalize/normalize.py srd/DH_SRD_2_2026_08_25.pdf <out dir>

The Witherwild campaign frame (pp. 184-189) is left out on purpose.
Run `bun run format` afterwards: Biome owns the JSON layout.
"""
import json, os, re, sys
from srdlib import *
import classes, heritage, cards, equipment, statblocks, rules

def domains(pages):
    lines = [l for l in pages[6] if True]
    out, cur = [], None
    names = ['ARCANA', 'BLADE', 'BONE', 'CODEX', 'DREAD', 'GRACE', 'MIDNIGHT', 'SAGE', 'SPLENDOR', 'VALOR']
    for l in lines:
        t = l.text.strip()
        if l.kind == 'H12' and t in names:
            cur = {'slug': slugify(t), 'name': titlecase(t), 'source': {'book': 'SRD 2.0', 'page': l.page}, '_l': []}
            out.append(cur)
        elif cur:
            cur['_l'].append(l)
    for d in out:
        d['description'] = body_md(d.pop('_l'))
    return out

def main(pdf, outdir):
    pages = load(pdf)
    data = {}
    c, s, sp = classes.parse(pages)
    bf = []
    for x in sp:
        if x['title'] == 'Beastform Options':
            idx = next(i for i, l in enumerate(x['lines']) if classes.head(l) == 'TIER 1')
            bf = classes.beastforms(x)
            x['lines'] = x['lines'][:idx]
    for x in sp:
        x['body'] = rich_md(x.pop('lines'))
        x.pop('class', None)
    data['classes'], data['subclasses'], data['beastforms'] = c, s, bf
    anc, apre, aintro = heritage.parse(pages, 32, 38, 'ANCESTRIES', skip=('ANCESTRY FEATURES', 'MIXED ANCESTRY'))
    for a in anc:
        if a['slug'].endswith('kin') and a['slug'] != 'elemental-kin':
            a['variantOf'] = 'elemental-kin'
        a.setdefault('features', [])
    com, cpre, _ = heritage.parse(pages, 38, 42, 'COMMUNITIES')
    for x in com:
        paras = x['description'].split('\n\n')
        if paras[-1].startswith('*') and ' are often ' in paras[-1]:
            adj = re.sub(r'\*', '', paras[-1]).split(' are often ', 1)[1].rstrip('.')
            x['adjectives'] = [a.strip() for a in re.split(r',\s*(?:and\s+)?|\s+and\s+', adj) if a.strip()]
            x['description'] = '\n\n'.join(paras[:-1])
    tra, tpre, tintro = heritage.parse(pages, 42, 45, 'TRANSFORMATIONS', skip=('GRANTING TRANSFORMATIONS',))
    data['ancestries'], data['communities'], data['transformations'] = anc, com, tra
    data['domains'] = domains(pages)
    data['domain-cards'] = cards.parse(pages)
    w, a, i, cons = equipment.parse(pages)
    data['weapons'], data['armor'], data['items'], data['consumables'] = w, a, i, cons
    adv, env = statblocks.parse(pages)
    for x in adv + env:
        d = x['description']
        if d.startswith('*') and d.endswith('*') and d.count('*') == 2:
            x['description'] = d[1:-1]
    data['adversaries'], data['environments'] = adv, env
    rl = rules.parse(pages)
    # chapter intros that live beside the entity lists
    def intro(title, page, body):
        return {'title': title, 'chapter': 'Core Materials', 'source': {'book': 'SRD 2.0', 'page': page}, 'body': body, 'slug': slugify(title)}
    extra = [intro('Ancestries', 32, '\n\n'.join([rich_md(apre)] + [f"### {x['title']}\n\n{rich_md(x['lines'])}" for x in aintro])),
             intro('Communities', 38, rich_md(cpre)),
             intro('Transformations', 42, '\n\n'.join([rich_md(tpre)] + [f"### {x['title']}\n\n{rich_md(x['lines'])}" for x in tintro]))]
    for x in sp:
        extra.append(intro(x['title'], x['source']['page'], x['body']))
    # keep book order: insert the intros after "Classes"
    k = next(i for i, x in enumerate(rl) if x['slug'] == 'classes') + 1
    rl[k:k] = extra
    # a chapter's own intro comes first in its chapter
    for ch in {x['chapter'] for x in rl}:
        own = [x for x in rl if x['title'] == ch]
        if own:
            first = next(i for i, x in enumerate(rl) if x['chapter'] == ch)
            rl.remove(own[0]); rl.insert(first, own[0])
    seen = {}
    for x in rl:
        if x['slug'] in seen:
            x['slug'] = slugify(x['chapter'] + ' ' + x['title'])
        seen[x['slug']] = 1
        x['name'] = x.pop('title')
    data['rules'] = [{'slug': x['slug'], 'name': x['name'], 'source': x['source'], 'chapter': x['chapter'], 'order': n, 'body': x['body']} for n, x in enumerate(rl)]
    os.makedirs(outdir, exist_ok=True)
    for name, items in data.items():
        with open(os.path.join(outdir, f'{name}.json'), 'w') as f:
            json.dump(items, f, indent=2, ensure_ascii=False)
            f.write('\n')
        print(f'{name}: {len(items)}')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
