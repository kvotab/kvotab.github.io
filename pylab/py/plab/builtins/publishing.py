"""publish: a program run and written as one page to read. The page has the
script's sections in order: the title after %%, the comment under it as
text, the code, what it printed and the figures it drew.

The text's marks: a blank comment line parts paragraphs; lines starting
with * or # are lists; lines set in by two blanks more stand as they are, by
three as code; *bold*, _italic_, |code|, <https://address text>, <<file>> a
picture, $formula$ in the text and $$formula$$ on a line of its own (TeX,
drawn as MathML: texmath.py).

The page is one HTML file with its pictures in it and no script. Everything
taken from the program, its text, its output and its names, is escaped.
"""
import base64
import datetime
import os
import re
from html import escape

from . import bi
from ._util import err, nargchk, opt_str, is_str, num
from ..values import MError, Interrupt, Char, Struct, py_str
from .. import runtime as R

NOW = [None]                 # the publishing under way: snapnow takes its pictures there

STYLE = """
:root { color-scheme: light; }
body { max-width: 860px; margin: 0 auto; padding: 28px 24px 48px; background: #fff; color: #1b1f24; font: 16px/1.55 "IBM Plex Sans", "Segoe UI", system-ui, -apple-system, sans-serif; }
h1 { font-size: 1.75em; line-height: 1.25; margin: 0 0 0.6em; }
h2 { font-size: 1.25em; margin: 1.8em 0 0.5em; padding-top: 0.6em; border-top: 1px solid #dfe3e8; }
p, ul, ol { margin: 0 0 0.8em; }
nav { margin: 0 0 1.4em; padding: 10px 16px; border-left: 3px solid #c9d1da; background: #f7f9fb; font-size: 0.94em; }
nav ul { margin: 0; padding-left: 18px; }
a { color: #1d4ed8; }
code, pre { font-family: "IBM Plex Mono", Menlo, Consolas, monospace; font-size: 0.86em; }
code { padding: 0.08em 0.3em; border-radius: 3px; background: #f1f3f6; }
pre { margin: 0 0 0.9em; padding: 10px 13px; border-radius: 4px; overflow-x: auto; line-height: 1.45; }
pre.code { background: #f6f7f9; border: 1px solid #e4e8ec; }
pre.out { background: none; border: none; border-left: 3px solid #d7dde4; border-radius: 0; color: #333a42; }
pre.err { color: #b3261e; border-left-color: #e7b3af; }
pre.text { background: none; padding: 0 0 0 13px; }
math { font-size: 1.1em; }
math[display="block"] { margin: 0.5em 0 1em; font-size: 1.2em; }
figure { margin: 0 0 1em; }
figure img { max-width: 100%; height: auto; }
.k { color: #1a46c8; } .s { color: #8a2bb8; } .c { color: #2a7a2a; }
.note { color: #6b7480; font-size: 0.9em; }
footer { margin-top: 2.4em; padding-top: 0.8em; border-top: 1px solid #dfe3e8; color: #6b7480; font-size: 0.85em; }
@media print { body { max-width: none; padding: 0; font-size: 11pt; } pre { white-space: pre-wrap; overflow-wrap: anywhere; } figure, pre { break-inside: avoid; } h2 { break-after: avoid; } }
"""


# ---- the program's parts ----------------------------------------------------------------------------------

class _Part:
    def __init__(self, title, start):
        self.title = title
        self.start = start        # the line it begins on (0-based)
        self.text = []            # its comment, without the %
        self.code = (start, start)
        self.blocks = []          # what running it gave: ('out' | 'err' | 'fig', ...)
        self.ran = False


_TITLE = re.compile(r'^\s*%%(?:\s+(.*?))?\s*$')
_COMMENT = re.compile(r'^\s*%(?!\{\s*$)(.*)$')


def _depths(text):
    """For each line, whether a statement can begin there: not inside a block, a bracket or a block comment."""
    from ..lexer import tokenize, BLOCK_OPENERS
    n = text.count('\n') + 1
    free = [True] * n
    try:
        toks = tokenize(text)
    except MError:
        return free
    depth, brackets, opened = 0, 0, 0
    for t in toks:
        if t.k == 'op' and t.v in ('(', '[', '{'):
            brackets += 1
        elif t.k == 'op' and t.v in (')', ']', '}'):
            brackets -= 1
        elif t.k == 'kw' and not brackets:
            if t.v in BLOCK_OPENERS:
                if not depth:
                    opened = t.line
                depth += 1
            elif t.v == 'end' and depth:
                depth -= 1
                if not depth:
                    for k in range(opened, min(t.line, n)):
                        free[k] = False
    inside = 0
    for k, line in enumerate(text.split('\n')):
        s = line.strip()
        if s == '%{':
            inside += 1
        if inside:
            free[k] = False
        if s == '%}' and inside:
            inside -= 1
    return free


def parts_of(text, stop):
    """A script's sections: a title line (%%) that is not inside a block begins one. stop: the line (0-based) its
    local functions begin on; they are no part of it."""
    lines = text.split('\n')[:stop]
    free = _depths(text)
    out = []
    for k, line in enumerate(lines):
        m = _TITLE.match(line) if free[k] else None
        if m:
            out.append(_Part((m.group(1) or '').strip(), k))
        elif not out:
            out.append(_Part('', 0))
    if not out:
        out.append(_Part('', 0))
    for i, p in enumerate(out):
        end = out[i + 1].start if i + 1 < len(out) else len(lines)
        k = p.start + (1 if _TITLE.match(lines[p.start]) else 0) if lines else 0
        while k < end:
            m = _COMMENT.match(lines[k])
            if not m or _TITLE.match(lines[k]):
                break
            p.text.append(m.group(1)[1:] if m.group(1)[:1] == ' ' else m.group(1))
            k += 1
        p.code = (k, end)
    return out


# ---- text ---------------------------------------------------------------------------------------------------

_INLINE = re.compile(r'\$\$(?P<block>.+?)\$\$|\$(?P<math>[^$\s](?:[^$]*?[^$\s])?)\$|\|(?P<mono>[^|\n]+)\||<<(?P<img>[^<>\n]+)>>'
                     r'|<(?P<url>(?:https?|mailto):[^\s<>]+)(?:\s+(?P<label>[^<>]+))?>'
                     r'|(?<![\w*])\*(?P<bold>[^\s*](?:[^*\n]*[^\s*])?)\*(?![\w*])|(?<!\w)_(?P<it>[^\s_](?:[^_\n]*[^\s_])?)_(?!\w)', re.S)


def _picture(name, folder):
    p = os.path.normpath(os.path.join(folder, name))
    kind = {'.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml'}.get(os.path.splitext(name)[1].lower())
    if kind is None or not os.path.isfile(p):
        return f'<span class="note">[{escape(name)}]</span>'
    with open(p, 'rb') as f:
        data = base64.b64encode(f.read()).decode()
    return f'<img src="data:{kind};base64,{data}" alt="{escape(name)}">'


def inline(text, folder='.'):
    """A line of text with its marks as HTML."""
    from ..texmath import mathml
    out, at = [], 0
    for m in _INLINE.finditer(text):
        out.append(escape(text[at:m.start()], quote=False))
        at = m.end()
        g = m.groupdict()
        if g['block']:
            out.append(mathml(g['block'], True))
        elif g['math']:
            out.append(mathml(g['math']))
        elif g['mono']:
            out.append(f'<code>{escape(g["mono"], quote=False)}</code>')
        elif g['img']:
            out.append(_picture(g['img'].strip(), folder))
        elif g['url']:
            out.append(f'<a href="{escape(g["url"])}" target="_blank" rel="noopener">{escape(g["label"] or g["url"], quote=False)}</a>')
        elif g['bold']:
            out.append(f'<strong>{inline(g["bold"], folder)}</strong>')
        else:
            out.append(f'<em>{inline(g["it"], folder)}</em>')
    out.append(escape(text[at:], quote=False))
    return ''.join(out)


def markup(lines, folder='.'):
    """A comment's lines as HTML: paragraphs, lists, text as it stands, code."""
    out = []
    i, n = 0, len(lines)
    while i < n:
        s = lines[i]
        if not s.strip():
            i += 1
            continue
        if s.startswith('  '):
            # (set in by two blanks beyond the comment's own; three make it code). Blocks of one kind with blank lines
            # between them are one.
            def kind(a):
                b = a
                while b < n and lines[b].startswith('  ') and lines[b].strip():
                    b += 1
                return b, b > a and all(x.startswith('   ') for x in lines[a:b])
            k, is_code = kind(i)
            while k < n:
                j = k
                while j < n and not lines[j].strip():
                    j += 1
                e, same = kind(j)
                if e == j or same != is_code:
                    break
                k = e
            block = [x.rstrip() for x in lines[i:k]]
            cut = min(len(x) - len(x.lstrip()) for x in block if x)
            body = '\n'.join(x[cut:] for x in block)
            out.append(f'<pre class="code">{highlight(body)}</pre>' if is_code else f'<pre class="text">{escape(body, quote=False)}</pre>')
            i = k
            continue
        m = re.match(r'([*#])\s+(.*)', s)
        if m:
            mark, items = m.group(1), []
            while i < n:
                m = re.match(re.escape(mark) + r'\s+(.*)', lines[i])
                if m:
                    items.append(m.group(1))
                elif lines[i].strip() and items and not re.match(r'[*#]\s', lines[i]):
                    items[-1] += ' ' + lines[i].strip()      # (an item goes on on the next line)
                else:
                    break
                i += 1
            tag = 'ul' if mark == '*' else 'ol'
            out.append(f'<{tag}>' + ''.join(f'<li>{inline(x, folder)}</li>' for x in items) + f'</{tag}>')
            continue
        para = []
        while i < n and lines[i].strip() and not lines[i].startswith('  ') and not re.match(r'[*#]\s', lines[i]):
            para.append(lines[i].strip())
            i += 1
        text = '\n'.join(para)
        m = re.fullmatch(r'\s*\$\$(.+?)\$\$\s*', text, re.S)
        out.append(f'<p>{inline(text, folder)}</p>' if not m else inline(text.strip(), folder))
    return '\n'.join(out)


def highlight(code):
    """Code as HTML, its keywords, texts and comments in classes."""
    from ..lexer import tokenize
    spans = []
    try:
        for t in tokenize(code, keep_comments=True):
            if t.k == 'kw':
                spans.append((t.pos, t.end, 'k'))
            elif t.k in ('str', 'dstr'):
                spans.append((t.pos, t.end, 's'))
            elif t.k == 'comment':
                spans.append((t.pos, t.end, 'c'))
            elif t.k == 'cmd':
                spans.append((t.pos + len(t.v[0]), t.end, 's'))
    except MError:
        spans = []         # (code that is not whole stands uncoloured)
    out, at = [], 0
    for a, b, c in spans:
        out.append(escape(code[at:a], quote=False))
        out.append(f'<span class="{c}">{escape(code[a:b], quote=False)}</span>')
        at = b
    # (block comments are no tokens: coloured by their lines)
    rest = escape(code[at:], quote=False)
    return ''.join(out) + rest


def _output_html(text, kind):
    text = re.sub('\x01[^\x02]*\x02', '', text).replace('\x03', '')
    text = re.sub(r'^\n+|\n+$', '', text)
    return f'<pre class="out{" err" if kind == "err" else ""}">{escape(text, quote=False)}</pre>' if text.strip() else ''


def page(parts, text, name, o, folder):
    """The whole page."""
    lines = text.split('\n')
    title = parts[0].title or name
    body = [f'<h1>{inline(title, folder)}</h1>']
    listed = [p for p in parts[1:] if p.title]
    first = True
    for k, p in enumerate(parts):
        if k and p.title:
            body.append(f'<h2 id="s{k}">{inline(p.title, folder)}</h2>')
        t = markup(p.text, folder)
        if t:
            body.append(t)
        if first:
            first = False
            if len(listed) > 2:
                body.append('<nav><ul>' + ''.join(f'<li><a href="#s{i}">{inline(q.title, folder)}</a></li>' for i, q in enumerate(parts) if i and q.title) + '</ul></nav>')
        code = lines[p.code[0]:p.code[1]]
        while code and not code[0].strip():
            code.pop(0)
        while code and not code[-1].strip():
            code.pop()
        if code and o['showcode']:
            body.append(f'<pre class="code">{highlight(chr(10).join(code))}</pre>')
        for b in p.blocks:
            if b[0] == 'fig':
                body.append(f'<figure><img src="data:image/{b[4]};base64,{b[1]}" width="{b[2]}" alt="{escape(b[3])}"></figure>')
            else:
                body.append(_output_html(b[1], b[0]))
        if p.ran == 'stopped':
            body.append('<p class="note">The program stopped here; what follows was not run.</p>')
    today = datetime.date.today().isoformat()
    body.append(f'<footer>{escape(name)}.m, published {today} with PyLAB</footer>')
    plain = re.sub(r'[*_|$]', '', title)
    return ('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n'
            f'<title>{escape(plain)}</title>\n<style>{STYLE}</style>\n</head>\n<body>\n' + '\n'.join(x for x in body if x) + '\n</body>\n</html>\n')


# ---- running it ------------------------------------------------------------------------------------------------

class _Run:
    """The publishing under way: what the program prints and draws goes to the section that is running."""

    def __init__(self, o):
        self.o = o
        self.part = None
        self.seen = {}         # a figure's id -> the version of it last taken (or there before)
        self.lines = 0

    def out(self, text, kind):
        k = 'err' if kind == 'err' else 'out'
        if kind == 'internal':
            return
        most = self.o['maxoutputlines']
        if most is not None:
            keep = text.split('\n')
            left = max(0, most - self.lines)
            self.lines += text.count('\n')
            if len(keep) > left + 1:
                text = '\n'.join(keep[:left]) + ('\n' if left else '')
        blocks = self.part.blocks
        if not text:
            return
        if blocks and blocks[-1][0] == k:
            blocks[-1][1] += text
        else:
            blocks.append([k, text])

    def figures(self):
        from ..graphics_base import STORE
        return [f for f in sorted(STORE.figures.values(), key=lambda f: f.order) if f.valid and not f.is_dialog and f.props.get('Visible', True) not in (False, 'off')]

    def mark(self):
        self.seen = {f.id: f.version for f in self.figures()}

    async def snap(self):
        """The figures that changed since they were last taken, as pictures in the section."""
        R.flush()
        R.flush_figures()
        for f in self.figures():
            if self.seen.get(f.id) == f.version:
                continue
            self.seen[f.id] = f.version
            data = await R.ask_page({'type': 'render', 'figure': f.id, 'format': 'png', 'scale': 2})
            if data:
                w = f.props['Position'].reshape(-1)[2]
                self.part.blocks.append(['fig', data, int(w), f'Figure {int(f.props["Number"])}', 'png'])


def _options(args):
    o = {'format': 'html', 'outputdir': None, 'evalcode': True, 'showcode': True, 'codetoevaluate': None, 'maxoutputlines': None}
    known = set(o) | {'catcherror', 'createthumbnail', 'figuresnapmethod', 'imageformat', 'maxheight', 'maxwidth', 'stylesheet', 'usenewfigure'}
    pairs = []
    if len(args) == 1 and isinstance(args[0], Struct):
        pairs = [(k, args[0].get1(k)) for k in args[0].f]
    elif len(args) == 1:
        pairs = [('format', args[0])]
    else:
        if len(args) % 2:
            raise err('MATLAB:publish:options', 'Give the options as pairs of a name and a value.', 'publish')
        pairs = [(py_str(args[k]) if is_str(args[k]) else '', args[k + 1]) for k in range(0, len(args), 2)]
    for k, v in pairs:
        k = k.lower()
        if k not in known:
            raise err('MATLAB:publish:option', f"publish has no option '{k}': it has format, outputDir, evalCode, showCode, codeToEvaluate and maxOutputLines.", 'publish')
        if k in ('evalcode', 'showcode'):
            o[k] = bool(num(v)) if not is_str(v) else opt_str(v) in ('on', 'true')
        elif k == 'maxoutputlines':
            x = float(num(v))
            o[k] = None if x == float('inf') else max(0, int(x))
        elif k in o:
            o[k] = py_str(v)
    o['format'] = o['format'].lower()
    if o['format'] != 'html':
        raise err('MATLAB:publish:format', f"publish writes HTML here, not {o['format']}: Print in the report's tab saves it as a PDF.", 'publish')
    return o


@bi('publish', ws=True, aw=True, arr=False)
async def publish(W, nargout, *args):
    """publish(file), publish(file, Name, Value, ...), doc = publish(...): a script run section by section and written as an HTML page."""
    from .iofun import abspath, files_changed
    nargchk(args, 1, 20, 'publish')
    if NOW[0] is not None:
        raise err('MATLAB:publish:nested', 'A program that is being published cannot publish.', 'publish')
    name = py_str(args[0])
    p = abspath(name if name.lower().endswith('.m') else name + '.m')
    if not os.path.isfile(p):
        found = R.find_file(os.path.splitext(os.path.basename(name))[0])
        if found is None:
            raise err('MATLAB:publish:FileNotFound', f"'{name}' is not a program file here.", 'publish')
        p = found
    o = _options(args[1:])
    text = R.read_source(p).replace('\r\n', '\n')
    base = os.path.splitext(os.path.basename(p))[0]
    folder = os.path.dirname(p)
    # its parts, and where its local functions begin
    total = text.count('\n') + 1
    stop = total
    failed = None
    kind = 'script'
    try:
        mod = R.compile_file(p, text)
        kind = mod.kind
        if kind == 'script' and getattr(mod, 'prog', None) is not None and mod.prog.funcs:
            stop = min(f.line for f in mod.prog.funcs) - 1
    except MError as e:
        failed = e
    R._file_cache.pop(p, None)
    parts = parts_of(text, stop) if kind == 'script' else [_function_part(text, base)]
    run = _Run(o)
    run.part = parts[0]
    lines = text.split('\n')
    tail = lines[stop:]
    if failed is not None:
        parts[0].blocks.append(['err', R.format_parse_error(failed, text)])
        parts[0].ran = 'stopped'
    elif o['evalcode'] and (kind == 'script' or o['codetoevaluate']):
        old_hook, old_cwd = R.OUT_HOOK[0], R.STATE['cwd']
        R.flush()
        run.mark()
        before = set(run.seen)
        NOW[0] = run
        R.OUT_HOOK[0] = run.out
        ok = True
        stopped = False
        try:
            if folder != old_cwd:
                R.STATE['cwd'] = folder
                R.bump_epoch()
            if o['codetoevaluate']:
                ok = await _evaluate(o['codetoevaluate'], W, None)
                R.flush()
                await run.snap()
            else:
                for q in parts:
                    run.part, run.lines = q, 0
                    a, b = q.code
                    if any(x.strip() and not x.strip().startswith('%') for x in lines[a:b]):
                        # the section at its own lines, the local functions at theirs: errors and breakpoints find their place
                        ok = await _evaluate('\n'.join([''] * a + lines[a:b] + [''] * (stop - b) + tail), W, p)
                    R.flush()
                    await run.snap()
                    q.ran = True if ok else 'stopped'
                    if not ok:
                        break
        except Interrupt:
            stopped = True
            raise
        finally:
            R.flush()
            R.OUT_HOOK[0] = old_hook
            NOW[0] = None
            R._file_cache.pop(p, None)
            # the figures it opened are in the page: their windows go
            for f in run.figures():
                if f.id not in before:
                    f.delete_handle()
            R.flush_figures()
            if R.STATE['cwd'] == folder and folder != old_cwd:
                R.STATE['cwd'] = old_cwd
                R.bump_epoch()
            if stopped:
                R.write('Publishing was stopped: no page was written.\n', 'warn')
    where = abspath(o['outputdir']) if o['outputdir'] else os.path.join(folder, 'html')
    out = os.path.join(where, base + '.html')
    try:
        os.makedirs(where, exist_ok=True)
        with open(out, 'w', encoding='utf-8') as f:
            f.write(page(parts, text, base, o, folder))
    except OSError as e:
        raise err('MATLAB:publish:write', f'The page could not be written: {e}.', 'publish')
    files_changed(where)
    if any(q.ran == 'stopped' for q in parts):
        R.warn('MATLAB:publish:stopped', f'{base} stopped at an error: the page has it, and nothing after it.')
    if nargout:
        return Char.of(out)
    if R.EVENT_HOOK[0] is not None:
        R.EVENT_HOOK[0]({'type': 'desktop', 'what': 'report', 'path': out, 'source': p})
    else:
        R.write(out + '\n')
    return None


def _function_part(text, base):
    """A function's file: its help comment as the text, all of it as the code."""
    from ..worker_api import help_comment
    q = _Part(base, 0)
    q.text = [ln.strip() for ln in help_comment(text).split('\n')]
    q.code = (0, text.count('\n') + 1)
    return q


async def _evaluate(code, W, path):
    """A section (at path, as that file) or a text run in the workspace; an error goes to the output. True when it ended
    well."""
    if path is None:
        return await R.execute(code, W)
    try:
        await R.run_script(R.compile_file(path, code), W)
        return True
    except MError as e:
        e.stack = e.stack or R.stack_of(e.__traceback__)
        R.write(R.format_error(e), 'err')
    except Interrupt:
        raise
    except Exception as e:  # noqa: BLE001 -- as a command's failure is told
        m = R.as_merror(e)
        m.stack = R.stack_of(e.__traceback__)
        R.write(R.format_error(m), 'err')
    return False


@bi('snapnow', aw=True, arr=False)
async def snapnow(nargout, *args):
    """snapnow: the figures drawn now; while a program is published, taken into its page as they are."""
    if NOW[0] is not None:
        await NOW[0].snap()
        return None
    from .graphics import drawnow
    return await drawnow(nargout, *args)
