"""What the desktop's own parts ask of the engine, beyond running programs:
the Workspace's extra columns, text looked for in files, how a function is
called, the profiler's figures, a file's first lines for Details, and the
workspace packed so that it outlasts the page.

The page calls these through worker_api. They answer with JSON text (the
packed workspace with bytes) and change nothing but session_load, which
puts variables into the workspace.
"""
import json
import math
import os
import pickle
import re

import numpy as np

from . import runtime as R
from .values import (MError, Cell, Struct, Char, Str, Sparse, Obj, FH, class_of, shape_of, numel, size_str)


def _num(x):
    x = float(x)
    return x if math.isfinite(x) else None


# ---- the Workspace's columns ------------------------------------------------------------------------------

STATS = ('min', 'max', 'mean', 'std', 'bytes')
_wanted = []


def ws_columns(names_json):
    """Which of STATS the Workspace shows: worked out for each variable after a command only when it is asked for."""
    _wanted[:] = [n for n in json.loads(names_json) if n in STATS]
    return True


def bytes_of(v):
    """About how much memory a value takes."""
    t = type(v)
    if t in (float, bool, complex):
        return {float: 8, bool: 1, complex: 16}[t]
    if t is np.ndarray:
        return int(v.nbytes)
    if t is Char:
        return int(v.a.size) * 2
    if t is Str:
        return sum(2 * len(s) + 40 for s in v.a.flat if s is not None) + 8 * v.a.size
    if t is Sparse:
        return int(v.m.data.nbytes + v.m.indices.nbytes + v.m.indptr.nbytes)
    if t is Cell:
        return sum(bytes_of(x) for x in v.a.flat) + 8 * v.a.size
    if t is Struct:
        return sum(bytes_of(x) for a in v.f.values() for x in a.flat)
    parts = getattr(v, 'vars', None)
    if isinstance(parts, list):
        return sum(bytes_of(x) for x in parts)
    arrays = getattr(v, 'ARRAYS', None)
    if arrays:
        return sum(int(np.asarray(getattr(v, k)).nbytes) for k in arrays)
    return 0


def stats_of(v):
    """The columns asked for, of one variable (None where it has none)."""
    out = {}
    nums = [n for n in _wanted if n != 'bytes']
    if 'bytes' in _wanted:
        out['bytes'] = bytes_of(v)
    if nums:
        a = None
        if type(v) in (float, bool):
            a = np.array([float(v)])
        elif type(v) is np.ndarray and v.dtype.kind in 'fiub' and v.size:
            a = v.reshape(-1)
        elif type(v) is Sparse and v.dtype.kind in 'fb' and numel(v):
            a = v.m.data.astype(float)
        if a is not None:
            zeros = numel(v) - a.size if type(v) is Sparse else 0
            if a.dtype.kind == 'f':
                a = a[np.isfinite(a)] if not np.isfinite(a).all() else a
            n = a.size + zeros
            if n:
                with np.errstate(all='ignore'):
                    lo = float(a.min()) if a.size else 0.0
                    hi = float(a.max()) if a.size else 0.0
                    if zeros:
                        lo, hi = min(lo, 0.0), max(hi, 0.0)
                    mean = float(a.sum(dtype=float)) / n
                    out['min'], out['max'], out['mean'] = _num(lo), _num(hi), _num(mean)
                    if 'std' in nums:
                        s = float(((a.astype(float) - mean) ** 2).sum()) + zeros * mean ** 2
                        out['std'] = _num(math.sqrt(s / (n - 1))) if n > 1 else 0.0
    return out


# ---- text looked for in files --------------------------------------------------------------------------------

FILE_MAX = 4 << 20       # a larger file is passed over
HITS_MAX = 5000


def find_text(opts_json):
    """Lines of files that have a text: { folder, text, matchCase, word, names (a pattern such as *.m, several apart
    by blanks), deep: the folders in it too, open: { path: text of a file open with changes } }. Answers { files:
    [{ path, name, hits: [[line, from, to, text]] }], looked, more }; a file whose name has the text is there too."""
    import fnmatch
    o = json.loads(opts_json)
    folder, text = o['folder'], o['text']
    unsaved = o.get('open') or {}
    pats = (o.get('names') or '*').split()
    rx = re.compile(('(?<![A-Za-z0-9_])' if o.get('word') else '') + re.escape(text) + ('(?![A-Za-z0-9_])' if o.get('word') else ''),
                    0 if o.get('matchCase') else re.IGNORECASE)
    files, looked, total, more = [], 0, 0, False
    for d, dirs, names in os.walk(folder):
        dirs[:] = sorted((x for x in dirs if not x.startswith('.')), key=str.lower) if o.get('deep', True) else []
        for n in sorted(names, key=str.lower):
            if n.startswith('.') or not any(fnmatch.fnmatch(n.lower(), p.lower()) for p in pats):
                continue
            p = os.path.join(d, n)
            named = bool(rx.search(n))
            hits = []
            try:
                if p in unsaved:
                    body = unsaved[p]
                elif os.path.getsize(p) > FILE_MAX:
                    body = None
                else:
                    with open(p, 'rb') as f:
                        data = f.read()
                    body = None if b'\0' in data[:8000] else R.source_text(data)
            except OSError:
                body = None
            if body is not None:
                looked += 1
                if rx.search(body):
                    for k, line in enumerate(body.split('\n')):
                        for m in rx.finditer(line):
                            if m.end() == m.start():
                                break
                            # (a very long line is shown about the place)
                            a = max(0, m.start() - 80)
                            hits.append([k + 1, m.start(), m.end(), line[a:a + 300], a])
                            total += 1
                            if total >= HITS_MAX:
                                more = True
                                break
                        if more:
                            break
            if hits or named:
                files.append({'path': p, 'name': os.path.relpath(p, folder), 'hits': hits, 'named': named})
            if more:
                return json.dumps({'files': files, 'looked': looked, 'more': True})
    return json.dumps({'files': files, 'looked': looked, 'more': False})


# ---- how a function is called ------------------------------------------------------------------------------------

_SIG = re.compile(r'^\s*function\s+(?:(\[[^\]]*\]|[A-Za-z]\w*)\s*=\s*)?([A-Za-z][\w.]*)\s*(\([^)]*\))?', re.M)


def call_forms(name):
    """The ways to call a function, as its help writes them, and its one line: { name, forms, summary, kind }; no
    forms where nothing is known of it."""
    from .helptext import HELP
    res = {'name': name, 'forms': [], 'summary': '', 'kind': 'none'}
    p = R.find_file(name)
    if p is not None:
        from .worker_api import help_comment
        text = re.sub(r'\.\.\.[^\n]*\n', ' ', R.read_source(p, 20000))
        m = _SIG.search(text)
        if m and not re.match(r'\s*(%[^\n]*\n\s*)*classdef', text):
            res['forms'] = [((m.group(1) + ' = ') if m.group(1) else '') + name + (re.sub(r'\s+', ' ', m.group(3)) if m.group(3) else '')]
        first = help_comment(text).strip().split('\n')[0].strip()
        res['summary'] = re.sub(r'^' + re.escape(name) + r'\s*[-:]?\s+', '', first, flags=re.I)
        res['kind'] = 'file'
        return json.dumps(res)
    entry = HELP.get(name)
    if entry is not None:
        res.update(forms=[f for f in entry[1] if f.strip()], summary=entry[0], kind='builtin')
    return json.dumps(res)


# ---- the profiler ---------------------------------------------------------------------------------------------------

def profile_json():
    """What the profiler measured, for its view: each function with its calls, its time and that of its own lines, and
    each of those lines with its text."""
    from .builtins.devtools import _func_rows
    P = R.PROFILER
    P.settle()
    rows = []
    for r in _func_rows():
        text = R.source_line
        rows.append({'path': r['path'], 'name': r['name'], 'calls': r['calls'], 'total': r['total'], 'self': r['self'],
                     'lines': [[ln, c, t, text(r['path'], ln)[:300]] for ln, c, t in r['lines']]})
    return json.dumps({'wall': P.wall, 'on': P.on, 'funcs': rows})


# ---- a file's first lines, for Details ----------------------------------------------------------------------------------

def file_head(path, lines=60):
    """A text file's size, how many lines it has and its first ones; a ZIP file's contents; nothing for other files."""
    info = {'path': path}
    try:
        info['size'] = os.path.getsize(path)
        ext = os.path.splitext(path)[1].lower()
        if ext == '.zip':
            import zipfile
            with zipfile.ZipFile(path) as z:
                names = z.infolist()
                info['entries'] = [[i.filename, i.file_size] for i in names[:200]]
                info['count'] = len(names)
            return json.dumps(info)
        with open(path, 'rb') as f:
            data = f.read(200000)
        if b'\0' in data[:8000]:
            return json.dumps(info)
        text = R.source_text(data)
        rows = text.split('\n')
        info['head'] = '\n'.join(r[:400] for r in rows[:lines])
        info['rows'] = len(rows) - (1 if text.endswith('\n') else 0)
        info['all'] = info['size'] <= len(data)
    except Exception as e:  # noqa: BLE001 -- a damaged file is said to be one
        info['error'] = str(e)
    return json.dumps(info)


# ---- a file's data brought in ------------------------------------------------------------------------------------------------

IMPORT = '\0import'       # the name the import window looks at the data under


def _quoted(s):
    if re.search('[\\x00-\\x08\\x0a-\\x1f\\x7f]', s):
        raise MError('PyLAB:import:name', 'The name holds a control character: rename it first.')
    return "'" + s.replace("'", "''").replace('\t', '\\t') + "'"


def import_preview(path, opts_json='{}'):
    """How a text file or a spreadsheet would be read: { command (the call of readtable, readmatrix or readcell), as, size,
    class, found: what the file says itself, sheets }, the data to be looked at under the name IMPORT. opts: { as: table |
    matrix | cell, file (how the command names it), delimiter, decimal, skip, names, sheet }, each left out to be found."""
    from .builtins._delimited import read
    from .builtins.tables import _xlsx_sheets, _xlsx_read
    from .vareditor import SHOWN, guess_kind
    o = json.loads(opts_json)
    res = {'path': path}
    try:
        sheet = os.path.splitext(path)[1].lower() in ('.xlsx', '.xlsm')
        args = [_quoted(o.get('file') or path)]
        if sheet:
            res['sheets'] = _xlsx_sheets(path)
            rows = [['' if x is None else x if isinstance(x, str) else repr(x) for x in r] for r in _xlsx_read(path, o.get('sheet') or None)[:200]]
            res['found'] = {}
            if o.get('sheet'):
                args += ["'Sheet'", _quoted(o['sheet'])]
        else:
            rows, d, decimal, over = read(path, o.get('delimiter') or None, o.get('decimal') or None, skip=o.get('skip'))
            res['found'] = {'delimiter': d, 'decimal': decimal, 'skip': over}
            if o.get('delimiter'):
                args += ["'Delimiter'", _quoted(o['delimiter'])]
            if o.get('decimal'):
                args += ["'DecimalSeparator'", _quoted(o['decimal'])]
        if o.get('skip') is not None and o.get('skip') != '':
            args += ["'NumHeaderLines'", str(int(o['skip']))]
        kind = o.get('as') or {'matrix': 'matrix', 'table': 'table'}.get(guess_kind(rows[:200]), 'table' if rows and len(rows[0]) > 1 else 'cell')
        if kind == 'table' and o.get('names') is not None:
            args += ["'ReadVariableNames'", 'true' if o['names'] else 'false']
        command = {'table': 'readtable', 'matrix': 'readmatrix', 'cell': 'readcell'}[kind] + '(' + ', '.join(args) + ')'
        call = command if not o.get('file') else command.replace(args[0], _quoted(path), 1)
        fn, _ = R.compile_command('plabTmpView = ' + call + ';', R.BASE)
        ws = R.Workspace('view')
        R.run_sync(fn(ws))
        v = ws['plabTmpView']
        SHOWN[IMPORT] = v
        res.update({'as': kind, 'command': command, 'size': size_str(shape_of(v)), 'class': class_of(v)})
    except Exception as e:  # noqa: BLE001 -- a file that is not what its name says
        res['error'] = R.as_merror(e).message if not isinstance(e, MError) else e.message
    return json.dumps(res)


def import_end():
    """The import window is closed: the data it showed is let go."""
    from .vareditor import SHOWN
    SHOWN.pop(IMPORT, None)


# ---- a copy of all the files, put back --------------------------------------------------------------------------------------

BACKUP_MAX = 1 << 30          # unpacked, all of it


def _backup_files(z, home):
    """The files of a ZIP file with the paths they get in the home folder; the folder around them that a copy of the
    home folder has (its own name) is left out, and so are dot files and what macOS adds."""
    found = [(i, i.filename.replace('\\', '/').lstrip('/')) for i in z.infolist() if not i.is_dir()]
    lead = os.path.basename(home) + '/'
    whole = bool(found) and all(n.startswith(lead) for _, n in found)
    out = []
    for i, n in found:
        n = n[len(lead):] if whole else n
        p = os.path.normpath(os.path.join(home, n))
        if not p.startswith(home + '/') or any(s.startswith('.') or s == '__MACOSX' for s in p[len(home) + 1:].split('/')):
            continue
        out.append((i, p))
    return out


def _alike(path, data):
    try:
        with open(path, 'rb') as f:
            return f.read() == data
    except OSError:
        return False


def backup_look(path, home='/home/user'):
    """What putting a ZIP file's files into the home folder would do: how many there are, how many are there already with the
    same contents, and the paths of those that are there with others."""
    import zipfile
    try:
        with zipfile.ZipFile(path) as z:
            files = _backup_files(z, home)
            if sum(i.file_size for i, _ in files) > BACKUP_MAX:
                return json.dumps({'error': 'unpacked it is larger than 1 GB.'})
            res = {'files': len(files), 'same': 0, 'differ': []}
            for i, p in files:
                if os.path.isdir(p):
                    return json.dumps({'error': f'{p[len(home) + 1:]} is a file in it and a folder here.'})
                if not os.path.exists(p):
                    continue
                if os.path.getsize(p) == i.file_size and _alike(p, z.read(i)):
                    res['same'] += 1
                else:
                    res['differ'].append(p[len(home) + 1:])
    except (OSError, zipfile.BadZipFile, RuntimeError, NotImplementedError, EOFError) as e:
        return json.dumps({'error': f'it is not a ZIP file that can be read ({e}).'})
    res['differ'].sort(key=str.lower)
    return json.dumps(res)


def backup_restore(path, how='replace', home='/home/user'):
    """The files put there, with the dates they had. how, for those that are there with other contents: 'replace' them,
    'keep' them, or 'both' (the backup's gets _backup after its name)."""
    import datetime
    import zipfile
    res = {'written': 0, 'replaced': []}
    try:
        with zipfile.ZipFile(path) as z:
            for i, p in _backup_files(z, home):
                data = z.read(i)
                if os.path.exists(p):
                    if _alike(p, data) or how == 'keep':
                        continue
                    if how == 'both':
                        stem, ext = os.path.splitext(p)
                        p, k = f'{stem}_backup{ext}', 2
                        while os.path.exists(p) and not _alike(p, data):
                            p, k = f'{stem}_backup{k}{ext}', k + 1
                    else:
                        res['replaced'].append(p)
                os.makedirs(os.path.dirname(p), exist_ok=True)
                with open(p, 'wb') as f:
                    f.write(data)
                res['written'] += 1
                try:
                    t = datetime.datetime(*i.date_time).timestamp()
                    os.utime(p, (t, t))
                except (ValueError, OverflowError, OSError):
                    pass
    except (OSError, zipfile.BadZipFile, RuntimeError, NotImplementedError, EOFError) as e:
        res['error'] = str(e)
    R.bump_epoch()
    return json.dumps(res)


# ---- the workspace kept ------------------------------------------------------------------------------------------------------

def _keeps(v):
    """Whether a value means anything in another session: not graphics objects, open things and clean-up tasks."""
    if isinstance(v, R.Cleanup):
        return False
    if isinstance(v, Obj) and type(v).__module__.endswith(('graphics_base', 'uiobjects', 'uiapp')):
        return False
    if type(v) is Cell:
        return all(_keeps(x) for x in v.a.flat)
    if type(v) is Struct:
        return all(_keeps(x) for a in v.f.values() for x in a.flat)
    return True


def session_dump(limit):
    """The base workspace's variables, packed one by one into bytes, the small ones first, as many as go into limit
    bytes; None when there is nothing to keep. What is left out is named in it."""
    from .builtins.parallel import dumps
    parts, left, total = [], [], 0
    for name, v in sorted(R.BASE.items(), key=lambda kv: bytes_of(kv[1])):
        if bytes_of(v) + total > limit:
            left.append(name)
            continue
        try:
            if not _keeps(v):
                raise TypeError('of this session only')
            b = dumps(v)
        except Exception:  # noqa: BLE001 -- a value that cannot be packed stays behind, and is named
            left.append(name)
            continue
        if total + len(b) > limit:
            left.append(name)
            continue
        parts.append((name, b, 'sympy' if type(v).__module__.endswith('symbolic') else ''))
        total += len(b)
    if not parts:
        return None
    order = [n for n in R.BASE if n in {p[0] for p in parts}]
    return pickle.dumps({'v': 1, 'vars': parts, 'order': order, 'left': sorted(left), 'fresh': R.STATE.get('cwd')}, protocol=pickle.HIGHEST_PROTOCOL)


def session_names(limit=0):
    """How many variables the base workspace has, and their names (what is said of a kept workspace)."""
    return json.dumps({'names': sorted(R.BASE, key=str.lower)[:200], 'count': len(R.BASE)})


async def session_load(data):
    """The variables of a packed workspace put into the base workspace (one that has a name already keeps its own);
    what came back and what did not, as JSON."""
    from .builtins.parallel import loads
    from .worker_api import _to_bytes
    kept = pickle.loads(_to_bytes(data))
    got, lost = [], []
    if any(need == 'sympy' for _, _, need in kept['vars']):
        try:
            import sympy  # noqa: F401
        except ImportError:
            try:
                import pyodide_js
                await pyodide_js.loadPackage('sympy')
            except Exception:  # noqa: BLE001 -- offline: those variables are named as lost
                pass
    values = {}
    for name, b, _ in kept['vars']:
        if name in R.BASE:
            continue
        try:
            values[name] = loads(b)
        except Exception:  # noqa: BLE001 -- made by a class or a file that is not here any longer
            lost.append(name)
    for name in kept['order']:
        if name in values:
            R.BASE[name] = values[name]
            got.append(name)
    return json.dumps({'got': got, 'lost': sorted(lost), 'left': kept['left']})
