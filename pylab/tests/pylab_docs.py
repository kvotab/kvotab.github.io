"""The function documentation of pylab.html: its sources read, its examples
run in PyLAB, and the pages written as JSON for the Help panel.

    python3 pylab_docs.py              build every page (pylab/data/pylab-docs)
    python3 pylab_docs.py plots text   build those
    python3 pylab_docs.py --check      say which pages differ from what a build gives, beyond rounding
    python3 pylab_docs.py --index      only what is made of the stored pages: index.json and search.json

A source file (pylab/data/pylab-docs/src/NAME.txt) holds the pages of a
group of functions, each starting with a line `@ name` (or `@ a, b, c` for
a page several functions share):

    @ linspace
    Evenly spaced points between two numbers.        <- the summary, one line

    Paragraphs of description, separated by blank lines.

    # Syntax
    y = linspace(a, b)                                <- a form, at the margin
        What it gives, indented four spaces.
    # Inputs                                          <- # Outputs alike
    a, b — real or complex scalars
        What they are.
    # Examples
    ## Five points from 0 to 1                        <- an example's title
    > A line of prose before the code (or after it).
    y = linspace(0, 1, 5)
    # Notes                                           <- paragraphs
    # See also
    colon logspace

Text in backticks is code; a function's name in backticks becomes a link to
its page. Each example runs in a fresh workspace (no variables, no figures,
`rng default`, `format short`) in a folder of its own; what it prints and
the figures it leaves are stored beside its code, the figures as the page
draws them (in single precision where that changes no value by more than
1e-5 of its array's range). The examples' outputs are never typed by hand.

A page is what a build gives when the two differ by no more than rounding
does from one machine to another (differences() says how far that is), and
for the few examples whose results hang on the machine beyond rounding
(VARIES), when their words and their figures' count agree.
"""
import asyncio
import itertools
import json
import math
import os
import re
import shutil
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
DOCS = os.path.join(ROOT, 'pylab', 'data', 'pylab-docs')
SRC = os.path.join(DOCS, 'src')
sys.path.insert(0, os.path.join(ROOT, 'pylab', 'py'))

SECTIONS = ('Syntax', 'Inputs', 'Outputs', 'Examples', 'Notes', 'See also')


class DocError(Exception):
    pass


# ---- reading ---------------------------------------------------------------------------------------------------

def _paragraphs(lines):
    out, cur = [], []
    for ln in lines:
        if ln.strip():
            cur.append(ln.strip())
        elif cur:
            out.append(' '.join(cur))
            cur = []
    if cur:
        out.append(' '.join(cur))
    return out


def _items(lines, where):
    """Heads at the margin, each with its indented description."""
    out = []
    for ln in lines:
        if not ln.strip():
            continue
        if not ln.startswith(' '):
            out.append([ln.rstrip(), []])
        elif not out:
            raise DocError(f'{where}: an indented line before any item')
        else:
            out[-1][1].append(ln.strip())
    return [[h, ' '.join(d)] for h, d in out]


def _examples(lines, where):
    out = []
    for ln in lines:
        if ln.startswith('## '):
            out.append({'title': ln[3:].strip(), 'intro': [], 'code': [], 'after': []})
        elif not out:
            if ln.strip():
                raise DocError(f'{where}: text before the first example title (## ...)')
        elif ln.startswith('> ') or ln.rstrip() == '>':
            ex = out[-1]
            (ex['after'] if ex['code'] else ex['intro']).append(ln[2:].strip())
        else:
            out[-1]['code'].append(ln.rstrip())
    for ex in out:
        while ex['code'] and not ex['code'][-1].strip():
            ex['code'].pop()
        while ex['code'] and not ex['code'][0].strip():
            ex['code'].pop(0)
        if not ex['code']:
            raise DocError(f"{where}: the example '{ex['title']}' has no code")
        ex['code'] = '\n'.join(ex['code'])
        ex['intro'] = ' '.join(ex['intro'])
        ex['after'] = ' '.join(ex['after'])
    return out


def parse(text, where='?'):
    """The pages of a source file, in order."""
    pages = []
    blocks = re.split(r'(?m)^@ ', text)
    if blocks[0].strip():
        raise DocError(f'{where}: text before the first page (@ name)')
    for b in blocks[1:]:
        lines = b.split('\n')
        names = [n.strip() for n in lines[0].split(',') if n.strip()]
        w = f'{where} @ {names[0] if names else "?"}'
        if not names:
            raise DocError(f'{where}: a page without a name')
        head, secs, cur = [], {}, None
        for ln in lines[1:]:
            m = re.match(r'^# (.+?)\s*$', ln)
            if m:
                cur = m.group(1)
                if cur not in SECTIONS:
                    raise DocError(f"{w}: no section '{cur}' (only {', '.join(SECTIONS)})")
                if cur in secs:
                    raise DocError(f"{w}: two '{cur}' sections")
                secs[cur] = []
            elif cur is None:
                head.append(ln)
            else:
                secs[cur].append(ln)
        while head and not head[0].strip():
            head.pop(0)
        if not head or not head[0].strip():
            raise DocError(f'{w}: no summary line')
        page = {'names': names, 'summary': head[0].strip(), 'body': _paragraphs(head[1:]),
                'syntax': _items(secs.get('Syntax', []), w), 'inputs': _items(secs.get('Inputs', []), w),
                'outputs': _items(secs.get('Outputs', []), w), 'examples': _examples(secs.get('Examples', []), w),
                'notes': _paragraphs(secs.get('Notes', [])),
                'see': [n for n in re.split(r'[\s,]+', ' '.join(secs.get('See also', []))) if n]}
        pages.append(page)
    return pages


def sources():
    """The source files' names (without .txt), in order."""
    return sorted(f[:-4] for f in os.listdir(SRC) if f.endswith('.txt'))


def read(slug):
    with open(os.path.join(SRC, slug + '.txt'), encoding='utf-8') as fh:
        return parse(fh.read(), slug + '.txt')


# ---- running the examples -----------------------------------------------------------------------------------------

_R = []


def _runtime():
    if not _R:
        from plab import runtime as R
        R.setup()
        _R.append(R)
    return _R[0]


def run_example(code, where='?'):
    """What the code prints and the figures it leaves (as the page draws them), in a fresh workspace."""
    R = _runtime()
    from plab import graphics_base as GB
    work = tempfile.mkdtemp(prefix='pylab-doc-')
    old = os.getcwd()
    try:
        os.chdir(work)
        R.STATE['cwd'] = work
        R.BASE.clear()
        R.BASE.gnames.clear()
        # the symbolic engine's state too: no assumptions or digits carried from the example before
        import sys as _sys
        Y = _sys.modules.get('plab.symbolic')
        if Y is not None:
            Y.NAMES.clear()
            Y.RELS.clear()
            Y.DIGITS[0] = 32
        asyncio.run(R.execute('close all force; rng default; format short; format loose'))
        GB._ids = itertools.count(1)
        GB._order = itertools.count(1)
        R.take_output()
        try:
            ok = asyncio.run(R.execute(code))
        except Exception as e:  # noqa: BLE001 (any failure is the example's)
            raise DocError(f'{where}: the example failed: {type(e).__name__}: {e}\n{R.take_output()}') from None
        text = R.take_output()
        # the example's folder as the page's own home folder: no path of the machine the pages were built on
        for w in sorted({work, os.path.realpath(work)}, key=len, reverse=True):
            text = text.replace(w, '/home/user')
        if not ok:
            raise DocError(f'{where}: the example stopped at an error:\n{text}')
        # a NumPy scalar a builtin gave back is no value of the language (size takes it for 1-by-0, the display shows every digit)
        import numpy as np
        leaks = sorted(k for k, v in dict.items(R.BASE) if isinstance(v, (np.number, np.bool_)))
        if leaks:
            raise DocError(f'{where}: a builtin gave a NumPy scalar, held in {", ".join(leaks)}')
        figs = [GB.serialize_figure(f) for f in sorted(GB.STORE.figures.values(), key=lambda f: f.order) if f.valid]
        asyncio.run(R.execute('close all force'))
        R.take_output()
    finally:
        os.chdir(old)
        shutil.rmtree(work, ignore_errors=True)
    # links the Command Window shows (help's See also, lookfor's names) as their text: the page shows the output as text
    text = re.sub('\x01[^\x02]*\x02([^\x03]*)\x03', r'\1', text)
    lines = text.split('\n')
    while lines and not lines[-1].strip():
        lines.pop()
    while lines and not lines[0].strip():
        lines.pop(0)
    # a figure's numbers through JSON once, as the page reads them; the default colormap by name (index.json holds it)
    return '\n'.join(lines), _shared(_lean(json.loads(json.dumps(figs))))


def _lean(figs):
    """What the page does not draw left out: the sampled grid of an unfilled contour in 2-D axes (fimplicit's is
    hundreds of kilobytes), which is drawn from its lines."""
    for f in figs:
        for ax in f.get('axes') or []:
            if list(ax.get('view') or [0, 90]) != [0.0, 90.0]:
                continue
            for c in ax.get('children') or []:
                if c.get('type') == 'series' and c.get('kind') == 'contour' and not c.get('fill') and c.get('lines'):
                    for k in ('xData', 'yData', 'zData'):
                        c.pop(k, None)
    return figs


def shared_arrays():
    """Arrays most figures hold, kept once in index.json: a figure names them ({"$ref": name})."""
    from plab import graphics_base as GB
    from plab.colormaps import colormap_by_name
    import numpy as np
    return {'parula': GB._b64(np.asarray(colormap_by_name('parula', 256), float))}


def _single(o):
    """An array of a figure in single precision when that keeps each value within 1e-5 of the array's range
    (the page draws it no differently, and it takes half the room); else as it was."""
    import base64
    import numpy as np
    if o.get('dt', 'f8') != 'f8':
        return o
    a = np.frombuffer(base64.b64decode(o['$']), '<f8')
    s = a.astype('<f4')
    fin = np.isfinite(a)
    if not np.array_equal(np.isfinite(s), fin) or not np.array_equal(np.isnan(s), np.isnan(a)):
        return o
    if fin.any():
        span = float(np.max(a[fin]) - np.min(a[fin])) or float(np.max(np.abs(a[fin]))) or 1.0
        if np.max(np.abs(s[fin].astype('<f8') - a[fin])) > 1e-5 * span:
            return o
    return {'$': base64.b64encode(s.tobytes()).decode('ascii'), 'shape': o['shape'], 'dt': 'f4'}


def _shared(o, table=None):
    table = table if table is not None else {json.dumps(v, sort_keys=True): k for k, v in shared_arrays().items()}
    if isinstance(o, dict):
        if '$' in o:
            k = table.get(json.dumps(o, sort_keys=True))
            return {'$ref': k} if k else _single(o)
        return {k: _shared(v, table) for k, v in o.items()}
    if isinstance(o, list):
        return [_shared(v, table) for v in o]
    return o


def build(slug):
    """A source file's pages with their examples' results."""
    pages = read(slug)
    for p in pages:
        for k, ex in enumerate(p['examples']):
            ex['output'], ex['figures'] = run_example(ex['code'], f"{slug}.txt @ {p['names'][0]}, example {k + 1} ({ex['title']})")
    return {'slug': slug, 'pages': pages}


def dumps(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'), sort_keys=False) + '\n'


def index(built):
    """Which file holds each name's page."""
    names = {}
    for slug, doc in built.items():
        for p in doc['pages']:
            for n in p['names']:
                if n in names:
                    raise DocError(f"'{n}' has pages in {names[n]}.txt and {slug}.txt")
                names[n] = slug
    return {'names': dict(sorted(names.items())), 'shared': json.loads(json.dumps(shared_arrays()))}


def search(built):
    """The pages' text alone, for the search in all of Help: [names, summary, text, the examples' code] of each."""
    out = []
    for doc in built.values():
        for p in doc['pages']:
            text = [*p['body'], *(t for _, t in p['syntax']), *(f'{a}: {b}' for a, b in p['inputs'] + p['outputs']),
                    *(ex[k] for ex in p['examples'] for k in ('title', 'intro', 'after')), *p['notes']]
            out.append([', '.join(p['names']), p['summary'], '\n'.join(t for t in text if t), '\n'.join(ex['code'] for ex in p['examples'])])
    return out


# ---- a build against the stored pages --------------------------------------------------------------------------------
#
# Rounding differs from one machine to another (another LAPACK or BLAS, another order of a sum), so a stored page is
# what a build gives when the two differ by no more than that:
#   - text (an example's output, a figure's title): the same words, signs and line breaks, white space aside; each
#     number within one unit of the finer last shown digit of the two (the sides of a rounding: %g drops trailing
#     zeros, so the coarser says little), a millionth of its size, or the
#     example's noise: a billionth of the largest number it shows, and at least 1e-12 (rounding about zero, as a
#     residual norm(A*x - b) of 1e-15 shown alone or beside values near 1); a number shown whole exactly, as it is;
#   - a figure: the same parts and sizes; each array within 1e-4 of its range (drawn no differently); each other
#     number within a billionth of its size, the example's noise as above, or 1e-4 of the span of the numbers it is
#     listed with (axis and colour limits).
# The examples in VARIES give results that hang on the machine beyond rounding: for those, only the words of the output
# (its numbers aside) and the count of figures and of their axes have to agree.

VARIES = {
    ('hilb', 'How much a numerical inverse loses'): "the error is rounding magnified by hilb(10)'s condition number, about 1e13",
    ('tsne', 'Three groups in ten dimensions'): "t-SNE's descent is chaotic: another last bit, another layout of the same three groups",
    ('eig', 'Modes of a spring chain'): "an eigenvector's sign is the eigenvalue solver's choice",
    ('edge', 'Four methods on one shape'): "a few pixels lie on Canny's thresholds, which come from the gradients' percentiles",
    ('cond', 'Hilbert matrices grow ill-conditioned fast'): 'hilb(11) and hilb(12) are singular to working precision: their condition numbers are rounding',
    ('fitcnet', 'A spiral of two classes, and a smooth curve'): "the networks' training follows the rounding of its first steps",
    ('fminunc', "Rosenbrock's valley"): 'the rounding of the finite-difference gradients steers the path down the valley, and where it stops',
    ('optimplotfval', 'Four views of a minimization'): "fminunc's path down Rosenbrock's valley, step by step: the rounding of its gradients steers it",
    ('stream2', 'Flow round a corner and a whirl'): "streamslice's lines stop on entering a cell another line has taken, and on this even grid "
                                                    'many of their points fall on cell edges, where rounding decides',
}

_NUM = r'[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?'


def _parts(text):
    """The text cut at its numbers: words, number, words, ..., words; white space within the words as one space."""
    parts = re.split(f'({_NUM})', text)
    for i in range(0, len(parts), 2):
        parts[i] = re.sub(r' ?\n ?', '\n', re.sub(r'[ \t]+', ' ', parts[i]))
    return parts


def _unit(tok):
    """One unit of a shown number's last digit; 0 for a number shown whole."""
    m = re.fullmatch(r'[-+]?\d*(?:\.(\d*))?(?:[eE]([-+]?\d+))?', tok)
    frac, exp = m.groups()
    if frac is None and exp is None:
        return 0.0
    return 10.0 ** ((int(exp) if exp else 0) - len(frac or ''))


def _scalars(o, acc):
    """The numbers an example shows outside its figures' arrays, which its rounding noise is measured against: those in
    its output and titles, and its figures' fractional properties (limits, places; not pixel sizes and counters)."""
    if isinstance(o, dict):
        if '$' not in o and '$ref' not in o:
            for v in o.values():
                _scalars(v, acc)
    elif isinstance(o, list):
        for v in o:
            _scalars(v, acc)
    elif isinstance(o, str):
        acc.extend(abs(float(t)) for t in re.findall(_NUM, o))
    elif isinstance(o, float) and math.isfinite(o):
        acc.append(abs(o))
    return acc


def _same_text(f, h, noise):
    pf, ph = _parts(f), _parts(h)
    if len(pf) != len(ph) or pf[::2] != ph[::2]:
        return False
    for a_tok, b_tok in zip(pf[1::2], ph[1::2]):
        a, b = float(a_tok), float(b_tok)
        if a == b:
            continue
        units = [u for u in (_unit(a_tok), _unit(b_tok)) if u > 0]
        if not units:
            return False
        if abs(a - b) > max(min(units), 1e-6 * max(abs(a), abs(b)), noise) * (1 + 1e-9):
            return False
    return True


def _array(o):
    import base64
    import numpy as np
    a = np.frombuffer(base64.b64decode(o['$']), '<' + o.get('dt', 'f8')).astype(float)
    return a.reshape(o['shape']) if o.get('shape') is not None else a


def _same_array(f, h):
    import numpy as np
    a, b = _array(f), _array(h)
    if a.shape != b.shape:
        return False
    fa, fb = np.isfinite(a), np.isfinite(b)
    if not np.array_equal(fa, fb) or not np.array_equal(a[~fa & ~np.isnan(a)], b[~fb & ~np.isnan(b)]) or not np.array_equal(np.isnan(a), np.isnan(b)):
        return False
    if not fb.any():
        return True
    v = b[fb]
    scale = max(float(v.max() - v.min()), 1e-9 * float(np.abs(v).max()))
    return float(np.max(np.abs(a[fa] - v))) <= 1e-4 * scale


def _is_num(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def _same_num(a, b, noise, span=0.0):
    if a == b or (isinstance(a, float) and isinstance(b, float) and math.isnan(a) and math.isnan(b)):
        return True
    if isinstance(a, int) and isinstance(b, int):
        return False
    if not (math.isfinite(a) and math.isfinite(b)):
        return False
    return abs(a - b) <= max(1e-9 * max(abs(a), abs(b)), noise, 1e-4 * span)


def _same_figure(f, h, noise):
    if isinstance(f, dict) and isinstance(h, dict):
        if '$' in f and '$' in h:
            return _same_array(f, h)
        return f.keys() == h.keys() and all(_same_figure(f[k], h[k], noise) for k in h)
    if isinstance(f, list) and isinstance(h, list):
        if len(f) != len(h):
            return False
        if h and all(_is_num(x) for x in h + f):
            fin = [x for x in h if math.isfinite(x)]
            span = (max(fin) - min(fin)) if fin else 0.0
            return all(_same_num(x, y, noise, span) for x, y in zip(f, h))
        return all(_same_figure(x, y, noise) for x, y in zip(f, h))
    if isinstance(f, str) and isinstance(h, str):
        return _same_text(f, h, noise)
    if _is_num(f) and _is_num(h):
        return _same_num(f, h, noise)
    return f == h


def _words(text):
    return _parts(text)[::2]


def differences(fresh, have):
    """Where a fresh build of a source file's pages differs from the stored pages by more than rounding does:
    a list of (page, example title, what differs), empty when none does."""
    out = []
    if not have or have.get('slug') != fresh['slug'] or len(have.get('pages', [])) != len(fresh['pages']):
        return [('', '', 'the pages are not the ones the source file gives (build the pages again)')]
    for pf, ph in zip(fresh['pages'], have['pages']):
        name = pf['names'][0]
        if pf.keys() != ph.keys() or any(pf[k] != ph[k] for k in pf if k != 'examples') or len(pf['examples']) != len(ph['examples']):
            out.append((name, '', 'the text differs (build the pages again)'))
            continue
        for ef, eh in zip(pf['examples'], ph['examples']):
            if ef == eh:
                continue
            if ef.keys() != eh.keys() or any(ef[k] != eh[k] for k in ef if k not in ('output', 'figures')):
                out.append((name, ef['title'], 'its text differs (build the pages again)'))
            elif (name, ef['title']) in VARIES:
                axes = [[len(g.get('axes') or []) for g in e['figures']] for e in (ef, eh)]
                if _words(ef['output']) != _words(eh['output']):
                    out.append((name, ef['title'], f"its output's words: {ef['output']!r} vs {eh['output']!r}"))
                elif axes[0] != axes[1]:
                    out.append((name, ef['title'], f'its figures and axes: {axes[0]} vs {axes[1]}'))
            else:
                noise = max(1e-9 * max(_scalars([eh['output'], eh['figures'], ef['output'], ef['figures']], []) or [0.0]), 1e-12)
                if not _same_text(ef['output'], eh['output'], noise):
                    out.append((name, ef['title'], f"output {ef['output']!r} vs {eh['output']!r}"))
                elif not _same_figure(ef['figures'], eh['figures'], noise):
                    out.append((name, ef['title'], 'its figures differ beyond rounding'))
    return out


def _built(slug):
    path = os.path.join(DOCS, slug + '.json')
    if not os.path.exists(path):
        return None
    with open(path, encoding='utf-8') as fh:
        return json.load(fh)


def main(argv):
    check = '--check' in argv
    want = [] if '--index' in argv else [a for a in argv if not a.startswith('--')] or sources()
    built = {}
    bad = []
    for slug in sources():
        if slug in want:
            doc = build(slug)
            if check:
                if differences(doc, _built(slug)):
                    bad.append(slug)
            else:
                with open(os.path.join(DOCS, slug + '.json'), 'w', encoding='utf-8') as fh:
                    fh.write(dumps(doc))
                print(f"{slug}: {len(doc['pages'])} pages, {sum(len(p['examples']) for p in doc['pages'])} examples")
            built[slug] = doc
        else:
            built[slug] = _built(slug) or build(slug)
    idx = index(built)
    made = {'index': dumps(idx), 'search': dumps(search(built))}
    if check:
        for name, text in made.items():
            path = os.path.join(DOCS, name + '.json')
            if not os.path.exists(path) or open(path, encoding='utf-8').read() != text:
                bad.append(name)
        print('differ beyond rounding: ' + ', '.join(bad) if bad else 'every page is as a build makes it, within rounding')
        return 1 if bad else 0
    for name, text in made.items():
        with open(os.path.join(DOCS, name + '.json'), 'w', encoding='utf-8') as fh:
            fh.write(text)
    print(f"index: {len(idx['names'])} names")
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
