import re, json, sys
from srdlib import *

def parse(pages):
    lines = [l for p in pages[205:] for l in p]
    cards, cur, domain = [], None, None
    for l in lines:
        t = re.sub(r'\s+', ' ', l.text).strip()
        m = re.match(r'^([A-Z]+) DOMAIN$', t)
        if l.kind.startswith('H') and m:
            domain = m.group(1).lower(); cur = None; continue
        if l.kind.startswith('H'):
            continue
        if l.kind == 'B11' and t.isupper() and domain and cur and not cur['_lines'] and 'level' not in cur:
            cur['name'] = titlecase(cur['name'] + ' ' + t); cur['slug'] = slugify(cur['name']); continue
        if l.kind == 'B11' and t.isupper() and domain and not t.startswith('LEVEL'):
            cur = {'slug': slugify(t), 'name': titlecase(t), 'source': {'book': 'SRD 2.0', 'page': l.page}, 'domain': domain, '_lines': []}
            cards.append(cur); continue
        m = re.match(r'^Level (\d+) (\w+) (Ability|Spell|Grimoire)$', t)
        if cur and m and 'level' in cur:
            # the name line was not detected as a heading: take it back from the last card's text
            nm = []
            while cur['_lines'] and re.sub(r'[^A-Za-z]', '', cur['_lines'][-1].text).isupper():
                nm.insert(0, cur['_lines'].pop())
            name = ' '.join(re.sub(r'[^A-Z’\' -]', '', x.text).strip(' -') for x in nm)
            assert name, t
            cur = {'slug': slugify(name), 'name': titlecase(name), 'source': {'book': 'SRD 2.0', 'page': l.page}, 'domain': domain, '_lines': []}
            cards.append(cur)
        if cur and m:
            cur['level'] = int(m.group(1)); cur['type'] = m.group(3).lower()
            assert m.group(2).lower() == domain, (t, domain)
            continue
        m = re.match(r'^Recall Cost: (\d+)$', t)
        if cur and m:
            cur['recallCost'] = int(m.group(1)); continue
        if cur:
            cur['_lines'].append(l)
    for c in cards:
        c['text'] = body_md(c.pop('_lines'))
    return cards

if __name__ == '__main__':
    cards = parse(load(sys.argv[1]))
    json.dump(cards, sys.stdout, indent=1, ensure_ascii=False)
