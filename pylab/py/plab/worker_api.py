"""What the page's worker calls: run commands, answer questions, describe
the workspace and the files, and drive the debugger.

Everything the page is told goes through post(json text), a JavaScript
function the worker registers as the module `plabjs`.
"""
import asyncio
import json
import math
import os
import sys
import time

import numpy as np

from . import runtime as R
from . import beside
from . import display as D
from .values import (MError, Interrupt, Char, Cell, Struct, Str, FH, Obj, NOVAL, Sparse, class_of, shape_of, numel, size_str)
# (the Variables view's calls: the page's worker finds them here with the others)
from .vareditor import var_view, var_text, var_cell, var_stats, var_edit, var_new  # noqa: F401
# (and those of its other parts)
from .desk import (find_text, call_forms, import_preview, import_end, profile_json, file_head, ws_columns,  # noqa: F401
                   session_names, session_dump, session_load, stats_of, backup_look, backup_restore)  # noqa: F401

_post = None
_futures = {}
_seq = [0]
HOME = '/home/user'


def post(msg):
    if _post is not None:
        _post(json.dumps(msg, allow_nan=True, default=_json_default))


def _say(text, kind):
    post({'type': 'out', 'text': text, 'kind': kind})


def _say_errors(text, kind):
    """What a command the page runs for itself writes: its errors alone."""
    if kind in ('err', 'explain'):
        _say(text, kind)


def _json_default(o):
    if isinstance(o, (np.floating,)):
        return float(o)
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, np.ndarray):
        return o.tolist()
    return str(o)


def setup(post_fn, home=HOME):
    """Start the session: the builtins, the hooks, the home folder."""
    global _post
    _post = post_fn
    R.setup()
    R.OUT_HOOK[0] = _say
    R.EVENT_HOOK[0] = _event
    R.INPUT_HOOK[0] = _ask_input
    R.PAGE_HOOK[0] = _ask_page
    R.DEBUGGER = Debugger()
    os.makedirs(home, exist_ok=True)
    R.STATE['cwd'] = home
    R.STATE['home'] = home
    from .builtins.uifun import write_icons
    write_icons()
    names = sorted(n for n in R.BUILTINS if n.replace('.', '').replace('_', '').isalnum() and n[0].isalpha())
    return json.dumps({'builtins': names, 'cwd': home})


def _event(e):
    t = e.get('type')
    if t == 'drawnow':
        R.flush()
        R.flush_figures()
        return
    post(e)


def _future():
    loop = asyncio.get_event_loop()
    fut = loop.create_future()
    _seq[0] += 1
    _futures[_seq[0]] = fut
    return _seq[0], fut


async def _ask_input(prompt, kind):
    R.flush()
    R.flush_figures()
    i, fut = _future()
    post({'type': 'input', 'id': i, 'prompt': prompt, 'kind': kind})
    try:
        return await fut
    finally:
        _futures.pop(i, None)


async def _ask_page(request):
    R.flush()
    i, fut = _future()
    request = dict(request)
    request['id'] = i
    post({'type': 'request', 'request': request})
    try:
        return await fut
    finally:
        _futures.pop(i, None)


def reply(i, value_json):
    """The page answered a question (input, a picture, clicks)."""
    fut = _futures.get(int(i))
    if fut is not None and not fut.done():
        v = json.loads(value_json)
        if isinstance(v, dict) and v.get('interrupt'):
            fut.set_exception(Interrupt())
        else:
            fut.set_result(v)


def interrupt():
    R.INTERRUPT[0] = True
    # a question waiting for an answer gives up at once
    for fut in list(_futures.values()):
        if not fut.done():
            fut.set_exception(Interrupt())


# ---- running ---------------------------------------------------------------------------

async def run(code, opts_json='{}'):
    """A command line (or a section, or a selection): output streams as it
    comes; the workspace and figures follow at the end."""
    opts = json.loads(opts_json)
    R.INTERRUPT[0] = False
    R._TICK[1] = time.perf_counter()
    silent = opts.get('silent', False)
    saved_hook = R.OUT_HOOK[0]
    if silent:
        R.OUT_HOOK[0] = _say_errors
    ok, begun = False, time.perf_counter()
    if R.DIARY['on'] and not silent and not opts.get('callbacks'):
        R.diary_add(code.rstrip('\n') + '\n')
    if opts.get('beside'):
        beside.start(post, opts['beside'])
    try:
        if opts.get('callbacks'):
            from . import uievents
            ok = await uievents.run_queued()
        else:
            ok = await R.execute(code, R.BASE)
    finally:
        R.flush()
        R.OUT_HOOK[0] = saved_hook
        try:
            R.flush_figures()
        except Exception as e:
            post({'type': 'out', 'text': f'Warning: figures could not be sent: {e}\n', 'kind': 'warn'})
        beside.stop()
        R.DEBUGGER.end_run()
    took = time.perf_counter() - begun
    from .uievents import QUEUE
    return json.dumps({'ok': ok, 'took': took, 'ws': workspace(R.BASE), 'cwd': R.STATE['cwd'], 'format': dict(D.FMT), 'pending': len(QUEUE),
                       'stopOnError': R.DEBUGGER.stop_on_error})


def workspace(W=None):
    """The rows of the Workspace browser."""
    W = W if W is not None else R.BASE
    rows = []
    for name in sorted(W.keys(), key=lambda s: (s.lower(), s)):
        v = W[name]
        try:
            preview = D.value_preview(v)
        except Exception:
            preview = '?'
        sh = shape_of(v)
        rows.append({'name': name, 'value': preview, 'size': size_str(sh), 'class': class_of(v),
                     'complex': bool(type(v) is complex or (type(v) in (np.ndarray, Sparse) and v.dtype.kind == 'c')),
                     'numel': int(numel(v)), 'global': name in getattr(W, 'gnames', ()), **stats_of(v)})
    for name in sorted(getattr(W, 'gnames', ())):
        if name in R.GLOBALS and name not in W:
            v = R.GLOBALS[name]
            rows.append({'name': name, 'value': D.value_preview(v), 'size': size_str(shape_of(v)), 'class': class_of(v),
                         'complex': False, 'numel': int(numel(v)), 'global': True, **stats_of(v)})
    return rows


def workspace_json():
    return json.dumps(workspace(R.DEBUGGER.paused_ws() or R.BASE))


# ---- completion ------------------------------------------------------------------------------

def complete(text, pos):
    """Names that complete the word before pos: variables, functions, files,
    fields after a dot."""
    import re
    before = text[:pos]
    m = re.search(r'([A-Za-z][\w]*(?:\.[A-Za-z]\w*)*\.?)$', before)
    if not m:
        # a file name in a quoted argument
        q = re.search(r"'([^']*)$", before)
        if q:
            return json.dumps({'start': pos - len(q.group(1)), 'items': _file_items(q.group(1))})
        return json.dumps({'start': pos, 'items': []})
    word = m.group(1)
    start = pos - len(word)
    W = R.DEBUGGER.paused_ws() or R.BASE
    items = []
    if '.' in word:
        base, _, part = word.rpartition('.')
        try:
            v = W
            parts = base.split('.')
            v = W[parts[0]] if parts[0] in W else None
            for p in parts[1:]:
                v = R.fld1(v, p) if v is not None else None
            if type(v) is Struct:
                names = list(v.f)
            elif isinstance(v, Obj):
                names = v.propnames()
            else:
                names = []
        except Exception:
            names = []
        items = [{'label': n, 'kind': 'field'} for n in names if n.startswith(part)]
        return json.dumps({'start': pos - len(part), 'items': items[:200]})
    for n in sorted(W.keys()):
        if n.startswith(word):
            items.append({'label': n, 'kind': 'variable'})
    seen = set(i['label'] for i in items)
    try:
        for d in R.search_dirs():
            for f in sorted(os.listdir(d)):
                if f.endswith('.m') and f[:-2].startswith(word) and f[:-2] not in seen:
                    items.append({'label': f[:-2], 'kind': 'file'})
                    seen.add(f[:-2])
    except OSError:
        pass
    from .lexer import KEYWORDS
    for k in sorted(KEYWORDS):
        if k.startswith(word) and k not in seen:
            items.append({'label': k, 'kind': 'keyword'})
            seen.add(k)
    for n in sorted(R.BUILTINS):
        if n.startswith(word) and n not in seen and n[0].isalpha() and not n.endswith('_'):
            items.append({'label': n, 'kind': 'function'})
            seen.add(n)
    return json.dumps({'start': start, 'items': items[:300]})


def _file_items(prefix):
    d, _, part = prefix.rpartition('/')
    folder = os.path.join(R.STATE['cwd'], d) if not d.startswith('/') else (d or '/')
    try:
        names = sorted(os.listdir(folder))
    except OSError:
        return []
    out = []
    for n in names:
        if n.startswith(part) and not n.startswith('.'):
            full = os.path.join(folder, n)
            out.append({'label': n + ('/' if os.path.isdir(full) else ''), 'kind': 'folder' if os.path.isdir(full) else 'file'})
    return out[:200]


# ---- files -----------------------------------------------------------------------------------

def list_dir(path):
    try:
        names = os.listdir(path)
    except OSError as e:
        return json.dumps({'error': str(e), 'path': path})
    items = []
    for n in names:
        if n.startswith('.'):
            continue
        p = os.path.join(path, n)
        try:
            st = os.stat(p)
        except OSError:
            continue
        isdir = os.path.isdir(p)
        items.append({'name': n, 'dir': isdir, 'size': 0 if isdir else st.st_size, 'mtime': st.st_mtime,
                      'kind': 'folder' if isdir else _file_kind(n)})
    items.sort(key=lambda d: (not d['dir'], d['name'].lower()))
    return json.dumps({'path': path, 'items': items})


def _file_kind(n):
    ext = os.path.splitext(n)[1].lower()
    if ext == '.m':
        return 'mfile'
    if ext == '.mat':
        return 'mat'
    if ext == '.fig':
        return 'fig'
    if ext in ('.png', '.jpg', '.jpeg', '.svg', '.gif'):
        return 'image'
    if ext in ('.txt', '.csv', '.dat', '.json', '.md', '.tsv'):
        return 'text'
    return 'other'


def file_info(path):
    """What the Details panel shows for a file: a program's help comment, a
    MAT-file's variables."""
    info = {'path': path}
    ext = os.path.splitext(path)[1].lower()
    try:
        if ext == '.m':
            text = R.read_source(path, 20000)
            info['help'] = help_comment(text)
            info['kind'] = 'function' if text.lstrip().startswith('function') else 'script'
        elif ext == '.mat':
            from . import matfile
            if matfile.kind(path) == 'v73':
                try:
                    import h5py  # noqa: F401
                except ImportError:
                    # the worker loads it and asks again
                    return json.dumps({'path': path, 'need': 'h5py'})
            info['vars'] = [{'name': matfile.shown(k), 'size': size_str(sz) if sz else '', 'class': matfile.shown(c)} for k, sz, c in matfile.variables(path)]
    except Exception as e:
        info['error'] = str(e)
    return json.dumps(info)


def help_comment(text):
    lines = text.split('\n')
    out = []
    started = False
    for line in lines:
        s = line.strip()
        if not started:
            if s.startswith('function') or not s:
                continue
            if s.startswith('%'):
                started = True
            else:
                break
        if started:
            if s.startswith('%'):
                out.append(s[1:].rstrip()[1:] if s.startswith('% ') or s.startswith('%') and len(s) > 1 and s[1] == ' ' else s[1:])
            else:
                break
    return '\n'.join(out)


def files_changed():
    R.bump_epoch()


def set_cwd(path):
    if os.path.isdir(path):
        R.STATE['cwd'] = path
        R.bump_epoch()
        return True
    return False


# ---- code checks and the compiled Python -------------------------------------------------------------

def compiled_modules(known_json):
    """What Python has compiled since the start, for the browser to keep: [path, hash, bytes] of each module's .pyc file that
    is not among the known ({path: hash}). Such a file goes by its source's time; here it gets the hash of the text it was
    made of instead (PEP 552), so that Python takes it at another start for that very text and no other. A person's own
    modules are left out."""
    from importlib.util import source_hash
    known, made = json.loads(known_json), []
    for m in list(sys.modules.values()):
        spec = getattr(m, '__spec__', None)
        path, source = getattr(spec, 'cached', None), getattr(spec, 'origin', None)
        if not path or not source or source.startswith((HOME + '/', '/disk/')):
            continue
        try:
            with open(path, 'rb') as f:
                b = f.read()
            if b[4:8] == bytes(4):
                with open(source, 'rb') as f:
                    b = b[:4] + (3).to_bytes(4, 'little') + source_hash(f.read()) + b[16:]
        except OSError:
            continue
        if known.get(path) != b[8:16].hex():
            made.append([path, b[8:16].hex(), b])
    return made


def explain_error(n):
    """What there is to say of an error (Explain, under it in the Command Window)."""
    from . import errorhelp
    return json.dumps(errorhelp.explain(int(n)))


def lint(text, name=''):
    """What the code checker finds in the Editor's text, for its marks: each with its line, the columns it is about
    (0-based, the end left out), whether it is a mistake or might be one, and what would put it right. name: the
    file's, without .m. A script may use the variables of the workspace."""
    from .codecheck import findings
    res = []
    for line, col, ident, message, fix in findings(text, name, R.BASE.keys()):
        mistake = ident == 'SYNTAX'
        res.append({'line': line, 'col0': col[0] - 1, 'col1': max(col[1], col[0]), 'id': ident, 'kind': 'error' if mistake else 'warning',
                    'message': message[len('Parse error: '):] if mistake else message, 'fix': fix})
    return json.dumps(res)


def name_uses(text, pos):
    """The name at a place of the Editor's text, and everywhere it is used (names.uses)."""
    from .names import uses
    return json.dumps(uses(text, pos))


def statement_lines(text):
    """The lines of the Editor's text where a breakpoint can stop (where statements begin), or null when it does not
    parse as it stands."""
    from .builtins.devtools import statement_lines as lines_of
    try:
        return json.dumps(lines_of(text))
    except MError:
        return json.dumps(None)


def python_of(path, text):
    """The Python a file compiles to (as this session would run it)."""
    from .compiler import compile_source
    try:
        src, linemap, prog = compile_source(text, R.BUILTINS, kind='file', user_funcs=R._user_file,
                                            modname=os.path.splitext(os.path.basename(path or 'untitled.m'))[0], path=path or '',
                                            debug=False)
        return json.dumps({'ok': True, 'python': src, 'map': linemap})
    except MError as e:
        return json.dumps({'ok': False, 'message': e.message, 'line': getattr(e, 'line', None)})


def set_format(fmt_json):
    D.FMT.update(json.loads(fmt_json))


def help_text(name, width=76):
    from .help import help_for
    return json.dumps(help_for(name, width))


def all_properties(k):
    """The full property list a "Show all properties" link in the Command Window asks for."""
    from .display import all_props_text
    return json.dumps({'text': all_props_text(int(k))})


def help_summaries():
    """Every function's one-line summary, by name: the Help view's search finds functions by what they do too."""
    from .helptext import HELP
    return json.dumps({name: entry[0] for name, entry in HELP.items()})


# ---- figures ------------------------------------------------------------------------------------

def figure_event(ev_json):
    """Something happened to a figure window on the page."""
    from .graphics_base import STORE, Figure, Axes
    ev = json.loads(ev_json)
    t = ev.get('type')
    obj = STORE.objects.get(ev.get('id'))
    if t == 'close':
        if obj is not None and obj.valid:
            obj.delete_handle()
            STORE.closed.clear()
    elif t == 'current':
        if isinstance(obj, Figure) and obj.valid and obj.props['HandleVisibility'] == 'on':
            STORE.current = obj
    elif t == 'resize':
        if isinstance(obj, Figure) and obj.valid:
            pos = obj.props['Position'].reshape(-1).copy()
            pos[2], pos[3] = float(ev['width']), float(ev['height'])
            obj.props['Position'] = pos.reshape(1, 4)
    elif t == 'limits':
        if isinstance(obj, Axes) and obj.valid:
            for k in ('XLim', 'YLim', 'ZLim'):
                v = ev.get(k.lower())
                if v is not None:
                    obj.props[k] = np.array([v], float)
                    obj.props[k + 'Mode'] = 'manual'
            if ev.get('reset'):
                for k in ('XLim', 'YLim', 'ZLim'):
                    obj.props[k + 'Mode'] = 'auto'
    elif t == 'view':
        if isinstance(obj, Axes) and obj.valid:
            obj.props['View'] = np.array([ev['view']], float)
    elif t == 'currentaxes':
        if isinstance(obj, Axes) and obj.valid:
            f = obj.figure()
            f.props['CurrentAxes'] = obj if obj.yy_owner is None else obj.yy_owner
    elif t == 'windowstyle':
        # docked into the desktop, or taken out of it, on the page
        if isinstance(obj, Figure) and obj.valid and ev.get('style') in ('normal', 'docked'):
            obj.props['WindowStyle'] = ev['style']
    return True


def ui_event(ev_json):
    """Something a person did in a figure: what it sets is set at once (and
    the page told); the callbacks it queues run when the page asks for
    them, or sooner, at a running program's drawnow or pause."""
    from . import uievents
    n = uievents.handle(json.loads(ev_json))
    try:
        R.flush_figures()
    except Exception:
        pass
    return json.dumps({'queued': n})


def inspect_object(obj_id):
    """The figure's property editor: an object's properties and its figure's tree."""
    from . import inspector
    return inspector.inspect_json(obj_id)


def inspect_change(obj_id, name, payload):
    """A property changed in the figure's property editor; the figure is redrawn."""
    from . import inspector
    res = inspector.change_json(obj_id, name, payload)
    try:
        R.flush_figures()
    except Exception:
        pass
    return res


def all_figures():
    """Every open figure, for a page that (re)starts."""
    from .graphics_base import STORE, serialize_figure
    return json.dumps([serialize_figure(f) for f in sorted(STORE.figures.values(), key=lambda f: f.order) if f.valid])


# ---- the debugger --------------------------------------------------------------------------------------

class DebugQuit(BaseException):
    pass


class Debugger:
    """Breakpoints by file and line; stepping over, in and out; a K>> prompt
    that runs commands in the paused function's workspace."""

    def __init__(self):
        self.breakpoints = {}       # path -> set of lines
        self.bp_info = {}           # path -> {line: {'cond': text, 'on': bool}}: those with a condition or turned off
        self._conds = {}            # compiled conditions, by their text and the workspace's names
        self.stepping = None        # None, 'over', 'in', 'out'
        self.step_depth = 0
        self.pause_requested = False
        self.paused = None          # (W, path, line) while paused: of the function whose workspace is looked at
        self.stops = 0              # how often a program has stopped (one run at K>> may stop in its turn)
        self.asked = None           # what a command at K>> has asked for: dbcont, dbstep, dbquit, dbup, dbdown
        self.step_left = 0          # the lines still to go by (dbstep 3)
        self.quit_all = False       # dbquit all: the programs stopped outside this one end too
        self.stop_on_error = False

    @property
    def active(self):
        return bool(self.breakpoints) or self.stepping is not None or self.pause_requested

    def wants(self, path):
        return path in self.breakpoints or self.stepping is not None or self.pause_requested

    def refresh_modules(self):
        on_all = self.stepping is not None or self.pause_requested or R.PROFILER.on
        for mod in list(R.MODULES.values()):
            ns = getattr(mod, 'ns', None)
            if ns is not None:
                ns['T_'] = on_all or (mod.path in self.breakpoints)
            for v in (getattr(mod, 'variants', None) or {}).values():
                v[1].ns['T_'] = on_all or (mod.path in self.breakpoints)

    def set_breakpoints(self, path, lines, info=None):
        """The file's breakpoints: their lines, and (info, by line) a condition or whether each is turned off; without info
        the lines that stay keep theirs."""
        if lines:
            self.breakpoints[path] = set(int(x) for x in lines)
            old = self.bp_info.get(path, {})
            src = {int(k): v for k, v in info.items()} if info is not None else old
            keep = {}
            for ln, v in src.items():
                cond = str(v.get('cond') or '').strip()
                on = bool(v.get('on', True))
                if ln in self.breakpoints[path] and (cond or not on):
                    keep[ln] = {'cond': cond, 'on': on}
            if keep:
                self.bp_info[path] = keep
            else:
                self.bp_info.pop(path, None)
        else:
            self.breakpoints.pop(path, None)
            self.bp_info.pop(path, None)
        self.refresh_modules()

    def info_json(self, path):
        """A file's conditions and turned-off breakpoints, as the page keeps them (by line)."""
        return {str(ln): dict(v) for ln, v in self.bp_info.get(path, {}).items()}

    async def holds(self, W, mod, line):
        """Whether the breakpoint at a line stops: one turned off never; one with a condition when the condition is true
        (as if's is) in the function's workspace there; a condition that cannot be evaluated stops, and says why."""
        info = self.bp_info.get(mod, {}).get(line)
        if info is None:
            return True
        if not info['on']:
            return False
        cond = info['cond']
        if not cond:
            return True
        from .ops import truth
        key = (cond, frozenset(W.keys()))
        try:
            fn = self._conds.get(key)
            if fn is None:
                fn, _ = R.compile_command('plabTmpCond = ' + cond.rstrip(';') + ';', W)
                if len(self._conds) > 200:
                    self._conds.clear()
                self._conds[key] = fn
            await fn(W)
            return bool(truth(W.pop('plabTmpCond')))
        except MError as e:
            W.pop('plabTmpCond', None)
            R.write(f"Warning: the condition '{cond}' of the breakpoint at line {line} of {os.path.basename(mod)} could not be "
                    f"evaluated, so the program stops there: {e.message}\n", 'warn')
            return True

    def depth(self):
        f = sys._getframe(1)
        n = 0
        while f is not None:
            if f.f_code.co_filename.startswith('<plab:') and (f.f_code.co_name.startswith('LF_') or f.f_code.co_name == 'SCRIPT'):
                n += 1
            f = f.f_back
        return n

    def paused_ws(self):
        return self.paused[0] if self.paused else None

    def end_run(self):
        self.stepping = self.asked = None
        self.step_left = 0
        self.quit_all = False
        self.pause_requested = False
        self.paused = None
        self.refresh_modules()

    async def hook(self, W, line, mod):
        stop = False
        if self.pause_requested:
            stop = True
            self.pause_requested = False
        elif mod in self.breakpoints and line in self.breakpoints[mod] and (mod not in self.bp_info or await self.holds(W, mod, line)):
            stop = True
        elif self.stepping is not None:
            d = self.depth()
            if self.stepping == 'in':
                stop = True
            elif self.stepping == 'over':
                stop = d <= self.step_depth
                if stop and self.step_left > 0:
                    self.step_left -= 1
                    stop = False
            elif self.stepping == 'out':
                stop = d < self.step_depth
        if not stop or mod == 'command':
            return
        await self.pause(W, line, mod)

    async def keyboard(self, W):
        f = sys._getframe(1)
        line, mod = 0, 'command'
        while f is not None:
            fn = f.f_code.co_filename
            if fn.startswith('<plab:') and fn in R.MODULES:
                m = R.MODULES[fn]
                line = m.linemap[f.f_lineno - 1] if 0 < f.f_lineno <= len(m.linemap) else 0
                mod = m.path
                break
            f = f.f_back
        await self.pause(W, line, mod)

    @staticmethod
    def frames(f):
        """The functions running from a Python frame out, the innermost first: [(workspace, path, line, name)]."""
        out = []
        while f is not None:
            mod = R.MODULES.get(f.f_code.co_filename)
            nm = f.f_code.co_name
            if mod is not None and mod.path != 'command' and (nm.startswith('LF_') or nm == 'SCRIPT') and 'W' in f.f_locals:
                line = mod.linemap[f.f_lineno - 1] if 0 < f.f_lineno <= len(mod.linemap) else 0
                out.append((f.f_locals['W'], mod.path, line, nm[3:] if nm.startswith('LF_') else mod.name))
            f = f.f_back
        return out

    async def pause(self, W, line, mod, frames=None):
        """Stop here. frames: the functions running, when they cannot be read from the stack (an error's have ended)."""
        R.flush()
        R.flush_figures()
        outer = self.paused         # (stopped already: this is a program run at that K>>)
        self.paused = (W, mod, line)
        self.stops += 1
        self.stepping = None        # a step ends where it stops: what is run at K>> is not gone through line by line
        self.step_left = 0
        self.refresh_modules()
        depth = self.depth()
        frames = frames if frames is not None else self.frames(sys._getframe(1))
        if mod == 'command' and W is R.BASE:        # (keyboard, typed in the Command Window)
            mod, line = '', 0
        elif not frames or frames[0][0] is not W:
            frames.insert(0, (W, mod, line, getattr(W, 'fname', '') or 'command'))
        if not frames or frames[-1][0] is not R.BASE:
            frames.append((R.BASE, '', 0, 'base workspace'))
        stack = [{'name': n, 'file': p, 'line': ln} for _, p, ln, n in frames]
        at = 0                      # the one of them looked at

        def tell():
            post({'type': 'dbg', 'state': 'paused', 'file': mod, 'line': line, 'stack': stack, 'at': at, 'ws': workspace(frames[at][0])})
        tell()
        try:
            while True:
                i, fut = _future()
                post({'type': 'dbgwait', 'id': i})
                try:
                    cmd = await fut
                finally:
                    _futures.pop(i, None)
                kind = cmd.get('cmd')
                if kind == 'eval':
                    stops, hook, ok = self.stops, R.OUT_HOOK[0], False
                    R.OUT_HOOK[0] = _say_errors if cmd.get('silent') else _say
                    tap, beside.NOW[0] = beside.NOW[0], None        # (nothing of it is the program's)
                    try:
                        ok = await R.execute(cmd.get('text', ''), self.paused[0])
                    except Interrupt:
                        R.write('Operation terminated by user.\n', 'err')
                    finally:
                        R.flush()
                        R.OUT_HOOK[0] = hook
                        beside.NOW[0] = tap
                    R.flush_figures()
                    ended, R.INTERRUPT[0] = R.INTERRUPT[0], False
                    if self.stops != stops:
                        # the command's own program had stopped, and has ended: this stop is the one again, unless Stop
                        # was pressed there, or dbquit all given, which end them all
                        if ended or self.quit_all:
                            raise Interrupt()
                        self.stepping = None
                        self.refresh_modules()
                        tell()
                    post({'type': 'dbg', 'state': 'evaluated', 'n': cmd.get('n'), 'ok': ok, 'ws': workspace(self.paused[0]),
                          'cwd': R.STATE['cwd'], 'stopOnError': self.stop_on_error, 'asked': (self.asked or {}).get('cmd')})
                    if self.asked is None:
                        continue
                    cmd, self.asked = self.asked, None      # (dbcont and its kin, in the command)
                    kind = cmd['cmd']
                if kind == 'frame':
                    # another of the functions running looked at (dbup, dbdown): its workspace is the prompt's
                    k = int(cmd['k']) if 'k' in cmd else at + cmd['by']
                    if not 0 <= k < len(frames):
                        _say('This is the function the program has stopped in.\n' if k < 0 else 'This is the base workspace.\n', 'info')
                        continue
                    at = k
                    self.paused = frames[at][:3]
                    post({'type': 'dbg', 'state': 'frame', 'k': at, 'ws': workspace(frames[at][0])})
                    continue
                if kind == 'continue':
                    self.stepping = None
                elif kind == 'step':
                    self.stepping = 'over'
                    self.step_depth = depth
                    self.step_left = int(cmd.get('n', 1)) - 1
                elif kind == 'stepin':
                    self.stepping = 'in'
                    self.step_depth = depth
                elif kind == 'stepout':
                    self.stepping = 'out'
                    self.step_depth = depth
                elif kind == 'quit':
                    self.stepping = None
                    self.quit_all = bool(cmd.get('all'))
                    raise Interrupt()
                break
        finally:
            self.paused = outer
            self.refresh_modules()
            post({'type': 'dbg', 'state': 'running'})


def debug_command(cmd_json):
    """continue / step / stepin / stepout / quit / eval while paused, or
    pause a running program."""
    cmd = json.loads(cmd_json)
    if cmd.get('cmd') == 'pause':
        R.DEBUGGER.pause_requested = True
        R.DEBUGGER.refresh_modules()
        return True
    return False


def set_breakpoints(path, lines_json, info_json=None):
    """The Editor's breakpoints for a file: their lines, and by line a condition or whether one is turned off."""
    R.DEBUGGER.set_breakpoints(path, json.loads(lines_json), json.loads(info_json) if info_json else {})
    return True


# ---- a worker of the parallel pool --------------------------------------------------------------

_JOB = {}


def pool_setup(post_fn, home=HOME, index=1):
    """A worker of the parallel pool: what its passes print goes to the
    Command Window; figures, input() and the debugger stay with the client."""
    global _post
    _post = post_fn
    R.setup()
    R.OUT_HOOK[0] = _say
    R.EVENT_HOOK[0] = None
    R.INPUT_HOOK[0] = None
    R.PAGE_HOOK[0] = None
    os.makedirs(home, exist_ok=True)
    R.STATE['cwd'] = home
    R.STATE['home'] = home
    R.STATE['pool_index'] = int(index)
    return json.dumps({'index': int(index)})


def _to_bytes(x):
    if isinstance(x, (bytes, bytearray, memoryview)):
        return bytes(x)
    return x.to_bytes()          # a JavaScript Uint8Array


def pool_job(meta_json, ins, files, remove):
    """A parfor loop's job: the files that changed, the loop's module, and the
    values of its variables, kept for its blocks of passes."""
    from .builtins.parallel import loads, POOL
    meta = json.loads(meta_json)
    for p in remove:
        try:
            os.remove(str(p))
        except OSError:
            pass
    for item in files:
        path, data = str(item[0]), _to_bytes(item[1])
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'wb') as f:
            f.write(data)
    R.STATE['cwd'] = meta['cwd'] if os.path.isdir(meta['cwd']) else R.STATE['home']
    R.STATE['path'] = [p for p in meta['path'] if os.path.isdir(p)]
    R.bump_epoch()
    m = meta['module']
    mod = R.MODULES.get(m['pyfile'])
    if mod is None or mod.src != m['src']:
        ns = R.make_ns(m['path'])
        exec(compile(m['src'], m['pyfile'], 'exec'), ns)
        mod = R.CompiledModule(m['path'], m['name'], m['text'], m['src'], m['linemap'], m['kind'], ns)
        R.MODULES[m['pyfile']] = mod
    from .builtins.elmat import RNG
    RNG.seed((int(meta['seed']) + 7919 * int(R.STATE.get('pool_index') or 1)) % (2 ** 31 - 1) or 1)
    _JOB.clear()
    _JOB.update(id=int(meta['job']), fn=mod.ns[meta['fn']], ins=loads(_to_bytes(ins)), files=POOL.scan())


async def pool_chunk(job, first, count):
    """A block of passes: the bytes of what it sends back, or the error as
    JSON text ({identifier, message} or {interrupted})."""
    from .builtins.parallel import dumps
    if _JOB.get('id') != int(job):
        return json.dumps({'identifier': 'parallel:pool:NoJob', 'message': 'The worker does not have that loop.'})
    R.INTERRUPT[0] = False
    R._TICK[1] = time.perf_counter()
    try:
        res = await _JOB['fn'](0, R.LoopRange(int(first), 1, int(count)), _JOB['ins'])
        R.flush()
        return dumps(res)
    except Interrupt:
        R.flush()
        return json.dumps({'interrupted': True})
    except MError as e:
        R.flush()
        return json.dumps({'identifier': e.identifier, 'message': e.message})
    except Exception as e:  # noqa: BLE001 -- any failure of a pass is the loop's error
        m = R.as_merror(e)
        R.flush()
        return json.dumps({'identifier': m.identifier, 'message': m.message})


def pool_written(job):
    """The files the job's passes wrote or changed: [(path, bytes)]."""
    from .builtins.parallel import POOL, FILE_MAX
    before = _JOB.get('files', {}) if _JOB.get('id') == int(job) else {}
    out = []
    for p, stamp in sorted(POOL.scan().items()):
        if before.get(p) != stamp and stamp[1] <= FILE_MAX:
            try:
                with open(p, 'rb') as f:
                    out.append((p, f.read()))
            except OSError:
                pass
    return out
