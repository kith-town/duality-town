import re, json, sys
from srdlib import *

CLASSES = ['ASSASSIN', 'BARD', 'BRAWLER', 'DRUID', 'GUARDIAN', 'RANGER', 'ROGUE', 'SERAPH', 'SORCERER', 'WARLOCK', 'WARRIOR', 'WITCH', 'WIZARD']
SPECIAL = {'MARTIAL STANCES', 'BEASTFORM OPTIONS', 'RANGER COMPANION', 'WORKING WITH YOUR COMPANION', 'LEVELING UP YOUR COMPANION'}
SRC = lambda l: {'book': 'SRD 2.0', 'page': l.page}

def head(l):
    return re.sub(r'\s+', ' ', l.text).strip()

def parse(pages):
    lines = merge_heads([l for p in pages[8:31] for l in p])
    start = next(i for i, l in enumerate(lines) if l.kind.startswith('H') and head(l) == 'ASSASSIN')
    lines = lines[start:]
    classes, subclasses, specials = [], [], []
    cls = sub = None
    mode = None  # (target, key)
    buf = []

    def flush():
        nonlocal buf
        if mode:
            target, key = mode
            if key == 'description':
                target['description'] = body_md(buf)
            elif key == 'spellcast':
                target['spellcastTrait'] = ' '.join(l.text for l in buf).strip().lower()
            elif key == 'hopeFeature':
                target['hopeFeature'] = features(buf, kinds=False)[0]
            elif key in ('classFeatures', 'foundation', 'specialization', 'mastery'):
                target[key] = features(buf, kinds=False)
            elif key in ('backgroundQuestions', 'connections'):
                ps = [para_md(p) for p in paragraphs(buf)]
                target[key] = [p[2:] for p in ps if p.startswith('- ')]
            elif key == 'special':
                target['lines'] = buf
        buf = []

    for l in lines:
        t = head(l)
        k = l.kind
        if k.startswith('H') and t in SPECIAL or (mode and mode[1] == 'special' and k.startswith('H') and t not in CLASSES):
            if t in SPECIAL:
                flush()
                sp = {'title': titlecase(t), 'class': cls['slug'], 'source': SRC(l)}
                specials.append(sp); cls.setdefault('sections', []).append(sp)
                mode = (sp, 'special')
                continue
        if mode and mode[1] == 'special' and not (k.startswith('H') and (t in CLASSES or t.endswith(' SUBCLASSES'))):
            buf.append(l)
            continue
        if k.startswith('H') and t.endswith(' SUBCLASSES'):
            flush(); mode = None
            continue
        if k.startswith('H') and k != 'H7':
            flush()
            if t in CLASSES:
                cls = {'slug': slugify(t), 'name': titlecase(t), 'source': SRC(l), 'subclasses': []}
                classes.append(cls); sub = None
                mode = (cls, 'description')
            else:
                sub = {'slug': slugify(t), 'name': titlecase(t), 'source': SRC(l), 'class': cls['slug']}
                subclasses.append(sub); cls['subclasses'].append(sub['slug'])
                mode = (sub, 'description')
            continue
        if k.startswith('B') and not is_label_start(l):
            m = re.match(r'^(DOMAINS|STARTING EVASION|STARTING HIT ?POINTS|CLASS ITEMS)\s*[–-]\s*(.*)$', t)
            flush()
            if m:
                key, val = m.group(1), m.group(2)
                mode = None
                if key == 'DOMAINS':
                    cls['domains'] = [slugify(d) for d in re.split(r'\s*&\s*', val)]
                elif key == 'STARTING EVASION':
                    cls['startingEvasion'] = int(val)
                elif key.startswith('STARTING HIT'):
                    cls['startingHitPoints'] = int(val)
                else:
                    cls['classItems'] = val; mode = (cls, 'items')
                continue
            if 'HOPE FEATURE' in t: mode = (cls, 'hopeFeature')
            elif t.startswith('CLASS FEATURE'): mode = (cls, 'classFeatures')
            elif t.startswith('SPELLCAST'): mode = (sub, 'spellcast')
            elif t.startswith('FOUNDATION'): mode = (sub, 'foundation')
            elif t.startswith('SPECIALIZATION'): mode = (sub, 'specialization')
            elif t.startswith('MASTERY'): mode = (sub, 'mastery')
            elif t.startswith('BACKGROUND'): mode = (cls, 'backgroundQuestions')
            elif t.startswith('CONNECTIONS'): mode = (cls, 'connections')
            else: raise SystemExit(f'unknown heading {t!r} p{l.page}')
            continue
        if mode and mode[1] == 'items':
            cls['classItems'] += ' ' + t
            continue
        buf.append(l)
    flush()
    return classes, subclasses, specials

def beastforms(special):
    """The Beastform Options section to one entity per form."""
    out, tier, cur = [], None, None
    for l in special['lines']:
        t = head(l)
        m = re.match(r'^TIER (\d)$', t)
        if m:
            tier = int(m.group(1)); continue
        if l.kind == 'B11' and t.isupper() and tier:
            cur = {'slug': slugify(t), 'name': titlecase(t), 'source': {'book': 'SRD 2.0', 'page': l.page}, 'tier': tier, '_lines': []}
            out.append(cur); continue
        if cur:
            cur['_lines'].append(l)
    for b in out:
        ls = b.pop('_lines')
        rest = []
        for l in ls:
            t = l.text.strip()
            if re.match(r'^\(.*\)$', t):
                b['examples'] = t[1:-1].replace(', etc.', '').replace(' etc.', '')
            elif '|' in t and 'Evasion' in t:
                a, e = [x.strip() for x in t.split('|')]
                tr, tv = a.rsplit(' ', 1)
                b['traitBonus'] = {'trait': tr.lower(), 'bonus': int(tv)}
                b['evasionBonus'] = int(e.split()[-1])
            elif all(r.ital for r in l.runs if r.text.strip()) and re.search(r' (phy|mag)$', t):
                rng = re.search(r'(Very Close|Very Far|Melee|Close|Far)', t).group(1)
                rest_t = t.replace(rng, '').split()
                b['attack'] = {'range': rng, 'trait': rest_t[0].lower(), 'damage': rest_t[1], 'damageType': 'physical' if rest_t[2] == 'phy' else 'magic'}
            elif t.startswith('Gain advantage on:'):
                b['advantages'] = [x.strip() for x in t.split(':', 1)[1].split(',')]
            else:
                rest.append(l)
        b['features'] = features(rest, kinds=False)
    # the intro prose before the first tier
    return out

if __name__ == '__main__':
    pages = load(sys.argv[1])
    c, s, sp = parse(pages)
    bf = []
    for x in sp:
        if x['title'] == 'Beastform Options':
            idx = next(i for i, l in enumerate(x['lines']) if head(l) == 'TIER 1')
            bf = beastforms(x)
            x['lines'] = x['lines'][:idx]
    for x in sp:
        x['body'] = rich_md(x.pop('lines'))
    json.dump({'classes': c, 'subclasses': s, 'beastforms': bf}, sys.stdout, indent=1, ensure_ascii=False)
