import re, json, sys
from srdlib import *

ADV_TYPES = {'Bruiser', 'Horde', 'Leader', 'Minion', 'Ranged', 'Skulk', 'Social', 'Solo', 'Standard', 'Support'}
ENV_TYPES = {'Event', 'Exploration', 'Social', 'Traversal'}

def head(l):
    return re.sub(r'\s+', ' ', l.text).strip()

def plain(md):
    return re.sub(r'\*+', '', md).strip()

def fields(text):
    """'Difficulty: 14 | Thresholds: 8/15 | HP: 8' -> dict."""
    out = {}
    for part in text.split('|'):
        if ':' in part:
            k, v = part.split(':', 1)
            out[k.strip().lower()] = v.strip()
    return out

def parse(pages):
    lines = merge_heads([l for p in pages[96:182] for l in p])
    blocks, cur = [], None
    for i, l in enumerate(lines):
        t = head(l)
        nxt = head(lines[i + 1]) if i + 1 < len(lines) else ''
        if l.kind == 'H12' and nxt.startswith('Tier '):
            cur = {'name': titlecase(t), 'source': {'book': 'SRD 2.0', 'page': l.page}, 'lines': []}
            blocks.append(cur); continue
        if l.kind.startswith('H') and l.kind != 'H7':
            cur = None; continue
        if cur is not None:
            cur['lines'].append(l)
    adversaries, environments = [], []
    for b in blocks:
        ls = b.pop('lines')
        m = re.match(r'^Tier (\d+) (\w+)\s*(.*)$', head(ls[0]))
        tier, typ, extra = int(m.group(1)), m.group(2), m.group(3).strip()
        e = {'slug': slugify(b['name']), 'name': b['name'], 'source': b['source'], 'tier': tier, 'type': typ}
        if typ == 'Horde':
            e['hordeHp'] = int(re.search(r'(\d+)', extra).group(1))
        k = 1
        desc = []
        while k < len(ls) and all(r.ital for r in ls[k].runs if r.text.strip()) and not ls[k].runs[0].bold:
            desc.append(ls[k]); k += 1
        e['description'] = render(join_runs(desc))
        feats_start = None
        info = []
        for j in range(k, len(ls)):
            if head(ls[j]) == 'FEATURES':
                feats_start = j + 1; break
            info.append(ls[j])
        # info lines: "Label: value" lines, wrapping onto the next line
        entries = []
        for l in info:
            first = next(r for r in l.runs if r.text.strip())
            if first.bold and ':' in first.text:
                entries.append([l])
            elif entries:
                entries[-1].append(l)
        for ent in entries:
            txt = plain(render(join_runs(ent)))
            low = txt.lower()
            if low.startswith('motives & tactics:'):
                e['motives'] = txt.split(':', 1)[1].strip()
            elif low.startswith('impulses:'):
                e['impulses'] = txt.split(':', 1)[1].strip()
            elif low.startswith('potential adversaries:'):
                e['potentialAdversaries'] = txt.split(':', 1)[1].strip()
            elif low.startswith('experience:'):
                e['experiences'] = [x.strip() for x in txt.split(':', 1)[1].split(',') if x.strip()]
            elif low.startswith('difficulty:'):
                f = fields(txt)
                dm = re.match(r'\d+', f['difficulty'])
                e['difficulty'] = int(dm.group(0)) if dm else f['difficulty']
                if 'thresholds' in f:
                    th = f['thresholds']
                    nums = re.findall(r'(\d+|None)', th)
                    if len(nums) == 1:
                        nums = nums * 2
                    e['thresholds'] = {'major': None if nums[0] == 'None' else int(nums[0]), 'severe': None if nums[1] == 'None' else int(nums[1])}
                if 'hp' in f: e['hp'] = None if f['hp'] == 'None' else int(f['hp'])
                if 'stress' in f: e['stress'] = None if f['stress'] == 'None' else int(f['stress'])
            elif low.startswith('atk:'):
                parts = [p.strip() for p in txt.split('|')]
                atk = {'modifier': parts[0].split(':', 1)[1].strip()}
                wn, rng = parts[1].split(':', 1)
                atk['name'] = wn.strip(); atk['range'] = rng.strip()
                dm = re.match(r'^(.*?)\s+(direct\s+)?(phy/mag|phy|mag)$', parts[2].strip())
                atk['damage'] = dm.group(1).strip()
                atk['damageType'] = {'phy': 'physical', 'mag': 'magic', 'phy/mag': 'physical or magic'}[dm.group(3)]
                if dm.group(2): atk['direct'] = True
                e['attack'] = atk
            else:
                print('unknown info', b['name'], txt, file=sys.stderr)
        fl = ls[feats_start:] if feats_start else []
        fl = [l for l in fl if l.text.strip()]
        e['features'] = features(fl)
        (environments if 'impulses' in e else adversaries).append(e)
    return adversaries, environments

if __name__ == '__main__':
    a, e = parse(load(sys.argv[1]))
    json.dump({'adversaries': a, 'environments': e}, sys.stdout, indent=1, ensure_ascii=False)
