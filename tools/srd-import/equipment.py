import re, json, sys
from srdlib import *

def ctxf(ctx, l):
    t = re.sub(r'\s+', ' ', l.text).strip()
    m = re.match(r'^TIER (\d)', t)
    if l.kind.startswith('H') and m:
        ctx['tier'] = int(m.group(1))
    if 'PRIMARY WEAPON' in t: ctx['slot'] = 'primary'
    if 'SECONDARY WEAPON' in t: ctx['slot'] = 'secondary'
    if t == 'Combat Wheelchair': ctx['slot'] = 'primary'; ctx['wheelchair'] = True
    if l.kind.startswith('B') and 'Weapons' in t: ctx['damageKind'] = 'physical' if 'Physical' in t else 'magic'
    if l.kind.startswith('B') and 'Frame Models' in t: ctx['frame'] = t.split()[0].lower(); ctx['damageKind'] = 'magic' if 'Arcane' in t else 'physical'
    if t in ('ARMOR',): ctx.clear(); ctx['armor'] = True
    if t == 'LOOT' or t == 'ITEMS': ctx.clear(); ctx['loot'] = 'item'
    if t == 'CONSUMABLES': ctx.clear(); ctx['loot'] = 'consumable'
    if l.kind.startswith('B') and t.startswith(('Core Set', 'Additional')): ctx['coreSet'] = t.startswith('Core')

def feature(md):
    md = md.strip()
    if md in ('', '—', '***—***', '*—*', '-'):
        return None
    m = re.match(r'^\*\*\*(.+?):\*\*\*\s*(.*)$', md, re.S)
    if m:
        return {'name': m.group(1).strip(), 'text': m.group(2).strip()}
    return {'name': '', 'text': md}

def damage(s):
    m = re.match(r'^(\S+)\s+(phy/mag|phy|mag)$', s.strip())
    if not m: raise SystemExit(f'bad damage {s!r}')
    return {'dice': m.group(1), 'type': {'phy': 'physical', 'mag': 'magic', 'phy/mag': 'physical or magic'}[m.group(2)]}

def parse(pages):
    lines = [l for p in pages[54:84] for l in p]
    weapons, armor, items, consumables = [], [], [], []
    for ctx, names, rows in tables(lines, ctxf):
        H = [n.lower() for n in names]
        for r in rows:
            c = {H[k]: cell(v) for k, v in r.items()}
            src = {'book': 'SRD 2.0', 'page': r[0][0].page}
            if 'trait' in H and 'damage' in H:
                name = re.sub(r'\*', '', c['name']).strip()
                w = {'slug': slugify(name), 'name': name, 'source': src,
                     'tier': int(c['tier']) if 'tier' in c else ctx['tier'],
                     'slot': ctx.get('slot'), 'trait': c['trait'].lower(), 'range': c['range'],
                     'damage': damage(c['damage']), 'burden': c['burden'], 'feature': feature(c['feature'])}
                if ctx.get('wheelchair'):
                    w['wheelchair'] = ctx['frame']
                weapons.append(w)
            elif 'thresholds' in ' '.join(H):
                name = re.sub(r'\*', '', c['name']).strip()
                th = [k for k in H if 'threshold' in k][0]; sc = [k for k in H if 'score' in k][0]
                maj, sev = [int(x) for x in re.findall(r'\d+', c[th])]
                armor.append({'slug': slugify(name), 'name': name, 'source': src, 'tier': ctx['tier'],
                              'thresholds': {'major': maj, 'severe': sev}, 'baseScore': int(c[sc]), 'feature': feature(c['feature'])})
            elif 'roll' in H:
                name = re.sub(r'\*', '', c['loot']).strip()
                desc = c['description']
                e = {'slug': slugify(name), 'name': name, 'source': src, 'roll': int(c['roll']), 'coreSet': ctx.get('coreSet', True), 'text': desc}
                (items if ctx.get('loot') == 'item' else consumables).append(e)
            else:
                print('unknown table', names, file=sys.stderr)
    return weapons, armor, items, consumables

if __name__ == '__main__':
    w, a, i, c = parse(load(sys.argv[1]))
    json.dump({'weapons': w, 'armor': a, 'items': i, 'consumables': c}, sys.stdout, indent=1, ensure_ascii=False)
