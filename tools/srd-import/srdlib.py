"""Shared helpers: read the SRD PDF into styled lines and paragraphs, render Markdown."""
import re, unicodedata
from dataclasses import dataclass, field
import pymupdf

PUA = {0xE53F: '0', **{0xE540 + n: str(n) for n in range(1, 10)}}
LIG = {'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl'}

VOCAB = {}

def build_vocab(doc):
    import collections
    c = collections.Counter()
    for page in doc:
        t = page.get_text()
        for k, v in LIG.items():
            t = t.replace(k, v)
        c.update(w.lower() for w in re.findall(r"[A-Za-z]+", t))
    VOCAB.clear(); VOCAB.update(c)

def _join(m):
    left, lig, right = m.group(1), m.group(2), m.group(4)
    word = (left + lig).lower()
    if VOCAB.get(word, 0) >= 2 and VOCAB.get((left + lig + right).lower(), 0) == 0:
        return left + lig + ' ' + right
    return left + lig + right

def clean(t: str) -> str:
    t = t.replace('\t', ' ').replace('\n', ' ').replace('\u00ad', '')
    t = ''.join(PUA.get(ord(c), c) for c in t)
    for k, v in LIG.items():
        t = t.replace(k, v)
    # The PDF's ligatures extract as "Diffi  culty", "fl ying": rejoin them, but keep "off the".
    t = re.sub(r'([A-Za-z]*?)(ffi|ffl|ff|fi|fl)( +)([a-z]+)', _join, t)
    return t

@dataclass
class Run:
    text: str
    bold: bool
    ital: bool
    font: str
    size: float

@dataclass
class Line:
    page: int
    x0: float
    y0: float
    x1: float
    y1: float
    runs: list

    @property
    def text(self):
        return ''.join(r.text for r in self.runs)

    @property
    def kind(self):
        if getattr(self, 'md', None) is not None:
            return 'TABLE'
        r = next((r for r in self.runs if r.text.strip()), self.runs[0])
        if 'Eveleth' in r.font:
            return f'H{int(r.size)}'
        if r.bold and r.size >= 10 and not r.ital:
            return f'B{int(r.size)}'
        return 'P'

def load(pdf_path):
    doc = pymupdf.open(pdf_path)
    build_vocab(doc)
    pages = []
    for pno in range(len(doc)):
        lines = []
        for b in doc[pno].get_text('dict', sort=False)['blocks']:
            if b.get('type') != 0:
                continue
            for l in b['lines']:
                runs = []
                for s in l['spans']:
                    t = clean(s['text'])
                    if not t:
                        continue
                    f = s['font']
                    runs.append(Run(t, 'Bold' in f or 'Black' in f, 'Italic' in f, f, round(s['size'], 1)))
                if not runs or not ''.join(r.text for r in runs).strip():
                    continue
                x0, y0, x1, y1 = l['bbox']
                line = Line(pno + 1, x0, y0, x1, y1, runs)
                if y0 > 745 and (re.fullmatch(r'\s*\d+\s*', line.text) or 'Daggerheart SRD' in line.text):
                    continue  # running footer
                lines.append(line)
        pages.append(lines)
    return pages

def _wrap(text, mark):
    """Mark the core of text, keeping its outer whitespace outside the marks."""
    core = text.strip()
    if not core or not mark:
        return text
    lead = text[: len(text) - len(text.lstrip())]
    trail = text[len(text.rstrip()):]
    return lead + mark + core + mark + trail

def render(runs) -> str:
    """Runs to Markdown with **bold** and *italic*, merging neighbours of one style.
    Neighbours that share italic (or bold) nest inside one outer mark, so an italic run
    against a bold-italic one gives "*a **b**:*", never the unclosable "***b****:*"."""
    merged = []
    for r in runs:
        if merged and (merged[-1][1], merged[-1][2]) == (r.bold, r.ital):
            merged[-1][0] += r.text
        elif merged and not r.text.strip():
            merged[-1][0] += r.text
        else:
            merged.append([r.text, r.bold, r.ital])
    for k, m in enumerate(merged):
        # a mark around punctuation alone ("Fear*.*") cannot open: leave the punctuation plain
        if m[0].strip() and not re.search(r'\w', m[0]):
            m[1] = m[2] = False
        # "**weapon.**Then": the PDF drops the space after a styled sentence end, and a mark
        # closing after punctuation must be followed by a space or punctuation to close
        if (m[1] or m[2]) and k + 1 < len(merged) and re.search(r'[.,;:!?]$', m[0]) and re.match(r'\w', merged[k + 1][0]):
            m[0] += ' '
    # re-merge neighbours made one style by the punctuation rule
    flat = []
    for m in merged:
        if flat and (flat[-1][1], flat[-1][2]) == (m[1], m[2]):
            flat[-1][0] += m[0]
        else:
            flat.append(m)
    merged = flat
    out, k = '', 0
    while k < len(merged):
        text, b, i = merged[k]
        if not text.strip():
            out += text
            k += 1
            continue
        # the outer style: italic if this run is italic, else bold
        attr, outer, inner = (2, '*', '**') if i else (1, '**', '*') if b else (0, '', '')
        j = k + 1
        if attr:
            while j < len(merged) and merged[j][attr]:
                j += 1
        span = merged[k:j]
        if len(span) == 1:
            out += _wrap(text, '***' if b and i else outer)
        else:
            other = 3 - attr  # the attribute not shared by the span
            body = ''.join(_wrap(m[0], inner if m[other] else '') for m in span)
            out += _wrap(body, outer)
        k = j
    out = re.sub(r'[  ]+', ' ', out).strip()
    return out

def join_runs(lines):
    """Lines of one paragraph to one run list; a hyphen at a line end joins without a space."""
    runs = []
    for k, l in enumerate(lines):
        if k and runs:
            prev = runs[-1]
            if prev.text.rstrip().endswith(('-', '—', '–', '/')):
                prev.text = prev.text.rstrip()
            elif not prev.text.endswith(' '):
                prev.text += ' '
        runs.extend(Run(r.text, r.bold, r.ital, r.font, r.size) for r in l.runs)
    return runs

BULLET = re.compile(r'^\s*[•◦▪●→]\s*')

def is_label_start(line):
    """A paragraph that opens with a bold-italic label ("Name:" or "Name - Kind:")."""
    r = next((r for r in line.runs if r.text.strip()), None)
    return bool(r and r.bold and r.ital)

def all_ital(l):
    return all(r.ital for r in l.runs if r.text.strip())

def paragraphs(lines, gap=3.5):
    """Group body lines into paragraphs: a new one at a bullet, a label, a heading or a vertical gap.
    A page or column break continues the paragraph unless the last line ended a sentence."""
    paras, cur = [], []
    for l in lines:
        if cur:
            p = cur[-1]
            if BULLET.match(l.text) or l.kind != 'P' or p.kind != 'P':
                new = True
            elif is_label_start(l):
                # a bullet whose bold-italic label wraps: the next line sits at the bullet's text indent
                new = not (BULLET.match(cur[0].text) and l.page == p.page and -3 <= l.y0 - p.y1 <= gap
                           and l.x0 > cur[0].x0 + 1 and not p.text.rstrip().endswith(('.', ':')))
            elif BULLET.match(cur[0].text) and l.page == p.page and l.y0 > p.y0 and cur[0].x0 - 10 < l.x0 < cur[0].x0 - 1:
                new = True  # back out to the margin after a bullet: a new paragraph, not a wrapped bullet
            elif all_ital(l) and not all_ital(p) and p.text.rstrip().endswith(('.', '?', '!', ')')):
                new = True
            elif l.page != p.page or l.y0 < p.y0 - 5 or abs(l.x0 - p.x0) > 60:
                new = p.text.rstrip().endswith(('.', ':', '?', '!', '”', '"'))
            else:
                new = l.y0 - p.y1 > gap
            if new:
                paras.append(cur)
                cur = []
        cur.append(l)
    if cur:
        paras.append(cur)
    return paras

def para_md(lines):
    runs = join_runs(lines)
    bullet = False
    for r in runs:
        if r.text.strip():
            if BULLET.match(r.text):
                r.text = BULLET.sub('', r.text)
                bullet = True
            break
    md = render(runs)
    return '- ' + md if bullet else md

def body_md(lines):
    """Paragraphs to Markdown: bullets one per line, paragraphs separated by a blank line."""
    out = []
    for p in paragraphs(lines):
        md = para_md(p)
        if out and md.startswith('- ') and out[-1].startswith('- '):
            out[-1] += '\n' + md
        else:
            out.append(md)
    return '\n\n'.join(out)

SMALL = {'a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'the', 'to', 'with', 'over', 'up'}

def titlecase(s: str) -> str:
    s = re.sub(r'\s+', ' ', s.strip())
    words = s.lower().split(' ')
    out = []
    for i, w in enumerate(words):
        if i and w in SMALL:
            out.append(w)
        else:
            out.append('-'.join(p[:1].upper() + p[1:] for p in w.split('-')))
    t = ' '.join(out)
    t = re.sub(r'(’|\')S\b', r'\1s', t)
    t = re.sub(r'\b(Gm|Pc|Pcs|Hp|Npc|Npcs)\b', lambda m: {'Gm': 'GM', 'Pc': 'PC', 'Pcs': 'PCs', 'Hp': 'HP', 'Npc': 'NPC', 'Npcs': 'NPCs'}[m.group(1)], t)
    return t

def slugify(s: str) -> str:
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode()
    s = s.lower().replace("'", '').replace('’', '')
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')

def segments(lines, is_head):
    """Split lines at heading lines: [(heading line or None, [body lines])]."""
    segs = [(None, [])]
    for l in lines:
        if is_head(l):
            segs.append((l, []))
        else:
            segs[-1][1].append(l)
    return segs if segs[0][1] else segs[1:]

def split_label(runs):
    """Leading bold-italic runs as a label ("Name - Kind:"), the rest as text runs."""
    label, i = '', 0
    while i < len(runs) and (runs[i].bold and runs[i].ital or (label and not runs[i].text.strip())):
        label += runs[i].text
        i += 1
    rest = [Run(r.text, r.bold, r.ital, r.font, r.size) for r in runs[i:]]
    if label and not label.strip().endswith((':', '.')) and rest and rest[0].text.lstrip()[:1] in (':', '.'):
        label = label.strip() + rest[0].text.lstrip()[0]
        rest[0].text = rest[0].text.lstrip()[1:]
    # "***Toxic Concoctions:* Mark a Stress**": a bold label may run past the colon
    lab = label.strip()
    m = re.match(r'^(.*:)\s*(.*)$', lab, re.S) if ':' in lab else re.match(r'^(.*?\.)\s*(.*)$', lab, re.S)
    if m and m.group(2):
        label = m.group(1)
        rest.insert(0, Run(m.group(2) + ' ', True, True, '', 0))
    return label.strip(), rest

def features(lines, kinds=True):
    """Body lines to [{name, kind?, text}]: a feature starts at each bold-italic label."""
    out = []
    for p in paragraphs(lines):
        runs = join_runs(p)
        bullet = BULLET.match(''.join(r.text for r in runs[:2]))
        label, rest = ('', runs) if bullet else split_label(runs)
        if label and label.endswith((':', '.')):
            name = label[:-1].strip()
            f = {'name': name}
            if kinds:
                m = re.match(r'^(.*?)\s+[-–—]\s+(Passive|Action|Reaction|Fear|Evolution)$', name)
                if m:
                    f['name'], f['kind'] = m.group(1).strip(), m.group(2).lower()
            f['text'] = render(rest)
            out.append(f)
        elif out:
            md = para_md(p)
            sep = '\n' if md.startswith('- ') and out[-1]['text'].split('\n')[-1].startswith('- ') else '\n\n'
            out[-1]['text'] = (out[-1]['text'] + sep + md).strip()
        else:
            out.append({'name': '', 'text': para_md(p)})
    return out

def merge_heads(lines):
    """Join a heading that wraps onto two lines ("WORKING WITH" / "YOUR COMPANION")."""
    out = []
    for l in lines:
        p = out[-1] if out else None
        if p and p.kind.startswith('H') and l.kind == p.kind and l.page == p.page and abs(l.x0 - p.x0) < 4 and -12 <= l.y0 - p.y1 < 6:
            p.runs = p.runs + [Run(' ', False, False, '', 0)] + l.runs
            p.runs[0].text = p.runs[0].text.rstrip() + ' ' if False else p.runs[0].text
            p.y1 = l.y1
            continue
        out.append(l)
    return out

def rich_md(lines, level=3):
    """Prose with sub-headings (H/B/S lines that are not labels) to Markdown."""
    out, buf = [], []
    last_head = None
    def flush():
        if buf:
            b = body_md(buf)
            if b:
                out.append(b)
            buf.clear()
    for l in lines:
        t = l.text.strip()
        if l.kind == 'TABLE':
            last_head = None
            flush()
            out.append(l.md)
            continue
        if (l.kind.startswith('H') or l.kind.startswith('B') or (l.runs[0].size >= 10 and not l.runs[0].ital and t.isupper())) and not is_label_start(l) and ':' not in t[:-1]:
            flush()
            text = titlecase(re.sub(r'\*', '', t))
            p = last_head
            if p is not None and out and out[-1].startswith('#') and p.kind == l.kind and p.page == l.page and -12 <= l.y0 - p.y1 < 6 and abs(l.x0 - p.x0) < 4:
                out[-1] = '#' * level + ' ' + titlecase(re.sub(r'\*', '', p.text.strip()) + ' ' + re.sub(r'\*', '', t))
                p.runs = p.runs + l.runs; p.y1 = l.y1
            else:
                out.append('#' * level + ' ' + text)
                last_head = l
        else:
            buf.append(l)
    flush()
    return '\n\n'.join(out)

def tables(lines, on_context=None):
    """Find tables (a row of H8 header cells) and yield (context, header names, rows of {col: lines})."""
    i, n = 0, len(lines)
    ctx = {}
    out = []
    while i < n:
        l = lines[i]
        if l.kind == 'H8':
            # header row: consecutive H8 lines on one page (two-line headers like "Base / Thresholds")
            hdr = []
            while i < n and lines[i].kind == 'H8' and lines[i].page == l.page:
                hdr.append(lines[i]); i += 1
            cols = {}
            for h in hdr:
                key = min(cols, key=lambda x: abs(x - h.x0)) if cols and min(abs(x - h.x0) for x in cols) < 25 else None
                if key is None:
                    cols[h.x0] = h.text.strip()
                else:
                    cols[key] = (cols[key] + ' ' + h.text.strip()).strip() if h.y0 > hdr[0].y0 else (h.text.strip() + ' ' + cols[key])
            xs = sorted(cols)
            names = [re.sub(r'\s+', ' ', cols[x]).strip() for x in xs]
            bounds = [x - 6 for x in xs]
            def col(line):
                c = 0
                for k, b in enumerate(bounds):
                    if line.x0 >= b:
                        c = k
                return c
            rows, cur, last0 = [], None, None
            while i < n:
                m = lines[i]
                if m.kind != 'P' or m.page != l.page or m.x0 < bounds[0] - 4:
                    break
                c = col(m)
                if c == 0 and (last0 is None or m.y0 - last0.y1 > 2.5):
                    cur = {k: [] for k in range(len(xs))}
                    rows.append(cur)
                if c == 0:
                    last0 = m
                if cur is not None:
                    cur[c].append(m)
                i += 1
            out.append((dict(ctx), names, rows))
            continue
        if on_context:
            on_context(ctx, l)
        i += 1
    return out

def cell(lines):
    return render(join_runs(lines)) if lines else ''


def md_table(names, rows):
    esc = lambda x: x.replace('|', '\\|').strip()
    out = ['| ' + ' | '.join(titlecase(n) if n.isupper() or n.islower() else n for n in names) + ' |', '|' + ' --- |' * len(names)]
    for r in rows:
        out.append('| ' + ' | '.join(esc(cell(r[k])) for k in range(len(names))) + ' |')
    return '\n'.join(out)
