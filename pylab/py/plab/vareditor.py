"""The desktop's Variables view: a variable's blocks as text, the text a
selection is copied as, and what a person does to the variable there: a cell
typed, a block pasted from a spreadsheet, rows and columns in and out,
sorted, transposed, a part taken as a variable of its own. Each change can
be taken back (undo) and made again (redo).

The page (pylab-vars.js) asks for the block it shows with var_view, for a
selection's text with var_text and for a cell's with var_cell, and sends what
was done with var_edit. All of it works in the workspace the Command Window
works in: the base workspace, or the one of the function the debugger has
stopped in.

Numbers are read from text as people write them: 3.14 and 3,14, thousands
set apart by spaces, points or commas, percent signs. A whole block has one
decimal sign, found from all its cells together (decimal_comma).
"""
import json
import math
import re

import numpy as np

from . import runtime as R
from . import display as D
from .values import (MError, Char, Cell, Struct, Str, Obj, Sparse, COLON, EMPTY, class_of, shape_of, numel, size_str, share)
from .index import asgn, delete, idx

TMP = 'plabTmpView'
SHOWN = {}                  # values the page looks at that are no variables, under names no variable can have (the import window's)
PASTE_MAX = 2_000_000       # cells pasted at once, at most
COPY_MAX = 1_000_000        # cells copied at once, at most
UNDO_STEPS = 50             # changes that can be taken back, for each variable
UNDO_BYTES = 200 << 20      # and the memory their old values may hold

# what can stand on the left of an assignment: a name, its fields, elements and cells
_LVALUE = re.compile(r"[A-Za-z]\w*(?:\.[A-Za-z]\w*|\.\('(?:[^']|'')*'\)|\([^(){}]*\)|\{[^(){}]*\})*")
_NAME = re.compile(r'[A-Za-z]\w*')


def _ws():
    return (R.DEBUGGER.paused_ws() if hasattr(R.DEBUGGER, 'paused_ws') else None) or R.BASE


def _value(name, W):
    """A variable's value, or that of an expression such as s.data or c{2}."""
    if name in SHOWN:
        return SHOWN[name]
    if name in W:
        return W[name]
    if name in getattr(W, 'gnames', ()):
        return R.GLOBALS[name]
    fn, _ = R.compile_command(TMP + ' = ' + name + ';', W)
    ws = R.Workspace('view')
    ws.update(W)
    ws.gnames = set(getattr(W, 'gnames', ()))
    R.run_sync(fn(ws))
    return ws[TMP]


def _store(name, W, v):
    if name in getattr(W, 'gnames', ()):
        R.GLOBALS[name] = v
    elif _NAME.fullmatch(name):
        W[name] = v
    else:
        W[TMP] = v
        try:
            fn, _ = R.compile_command(name + ' = ' + TMP + ';', W)
            R.run_sync(fn(W))
        finally:
            W.pop(TMP, None)


def _evaluate(text, W):
    """What an expression typed in a cell is worth."""
    text = text.strip()
    if text.startswith('='):
        text = text[1:]
    fn, _ = R.compile_command(TMP + ' = (' + text + ');', W)
    ws = R.Workspace('view')
    ws.update(W)
    R.run_sync(fn(ws))
    return ws[TMP]


# ---- numbers as text, and back ------------------------------------------------------------------

def short_text(x):
    """A number as the view shows it: five digits."""
    t = type(x)
    if t is float:
        if x != x:
            return 'NaN'
        if x in (math.inf, -math.inf):
            return 'Inf' if x > 0 else '-Inf'
        if x == int(x) and abs(x) < 1e10:
            return str(int(x))
        return f'{x:.5g}' if 1e-4 <= abs(x) < 1e5 else f'{x:.4e}'
    if t is bool:
        return '1' if x else '0'
    if t is complex:
        return D._inline_complex(x)
    if isinstance(x, np.integer):
        return str(int(x))
    if isinstance(x, np.floating):
        return short_text(float(x))
    return D.summary(x, '{}')


def full_text(x):
    """A number with every digit it has: read back, it is the same number."""
    if isinstance(x, (bool, np.bool_)):
        return '1' if x else '0'
    if isinstance(x, (int, np.integer)):
        return str(int(x))
    if isinstance(x, (complex, np.complexfloating)):
        im = full_text(x.imag)
        return full_text(x.real) + ('' if im.startswith('-') else '+') + im + 'i'
    if x != x:
        return 'NaN'
    if x in (math.inf, -math.inf):
        return 'Inf' if x > 0 else '-Inf'
    s = str(x) if isinstance(x, np.float32) else repr(float(x))
    return s[:-2] if s.endswith('.0') else s


_SPACES = ' \u00a0\u2007\u2009\u202f'
_PLAIN = re.compile(r'[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?')
_WORDS = {'': math.nan, 'nan': math.nan, 'na': math.nan, 'n/a': math.nan, '#n/a': math.nan, 'inf': math.inf, '+inf': math.inf, '-inf': -math.inf,
          'true': 1.0, 'false': 0.0, 'sant': 1.0, 'falskt': 0.0}


def _tidy(s):
    """A number's text without the blanks that set its thousands apart, its minus a hyphen."""
    s = s.strip().replace('\u2212', '-')
    return re.sub(r"(?<=\d)[" + _SPACES + r"'\u2019](?=\d{3}(?!\d))", '', s)


def decimal_comma(texts):
    """Whether the numbers among texts are written with a decimal comma: as
    those say that can be read in one way only (0,5 and 1.234,5 have one;
    1.5, 1,234.5 and 1,234,567 have none). 1,234 alone could be either; it is
    taken for one and a bit, as a spreadsheet that copies thousands apart is
    rare."""
    comma = point = maybe = 0
    for s in texts:
        s = _tidy(s)
        c, p = s.count(','), s.count('.')
        if not (c or p) or not re.fullmatch(r'[+-]?[\d.,]+(?:[eE][+-]?\d+)?\s*%?', s):
            continue
        if c and p:
            if s.rindex(',') > s.rindex('.'):
                comma += 1
            else:
                point += 1
        elif c > 1:
            point += 1
        elif p > 1:
            comma += 1
        elif c:
            if re.match(r'[+-]?[1-9]\d{0,2},\d{3}(?:\D|$)', s):
                maybe += 1
            else:
                comma += 1
        elif not re.match(r'[+-]?[1-9]\d{0,2}\.\d{3}(?:\D|$)', s):
            point += 1
    return comma > point or (maybe > 0 and point == 0)


def read_number(s, comma=False):
    """The number a text says, or None when it says none ('' and NaN are NaN)."""
    w = _WORDS.get(s.strip().lower())
    if w is not None:
        return w
    s = _tidy(s)
    pct = s.endswith('%')
    if pct:
        s = s[:-1].rstrip()
    # (a sign that sets thousands apart stands before three digits)
    s = re.sub(r'(?<=\d)[' + ('.' if comma else ',') + r'](?=\d{3}(?!\d))', '', s)
    if comma:
        s = s.replace(',', '.') if '.' not in s else s + '?'
    if not _PLAIN.fullmatch(s):
        return None
    return float(s) / 100 if pct else float(s)


def split_text(text):
    """The cells of a text from the clipboard, as rows of texts. Spreadsheets
    set cells apart by tabs (a cell with a line break or a tab in it stands in
    quotes); a text with no tab is taken apart at its semicolons, blanks or
    commas where that gives numbers; [1 2; 3 4] is a matrix."""
    text = text.replace('\r\n', '\n').replace('\r', '\n')
    if text.endswith('\n'):
        text = text[:-1]
    if '\t' in text or '"' in text:
        return _split_quoted(text, '\t')
    m = re.fullmatch(r'\s*\[(.*)\]\s*;?\s*', text, re.S)
    if m:
        return [re.split(r'\s*,\s*|\s+', line.strip()) for line in re.split(r'[;\n]', m.group(1)) if line.strip()]
    lines = text.split('\n')
    full = [ln for ln in lines if ln.strip()]
    if not full:
        return [[ln] for ln in lines]

    def by(pattern):
        rows = [re.split(pattern, ln.strip()) for ln in full]
        n = max(len(r) for r in rows)
        if n < 2:
            return None
        cells = [c for r in rows for c in r]
        comma = decimal_comma(cells)
        good = sum(read_number(c, comma) is not None for c in cells)
        return rows if good > 0.5 * len(cells) else None
    return by(r'\s*;\s*') or by(r'[' + _SPACES + r']+') or by(r'\s*,\s*') or [[ln] for ln in lines]


def _split_quoted(text, sep):
    rows, row, i, n = [], [], 0, len(text)
    while True:
        if i < n and text[i] == '"':
            j, buf = i + 1, []
            while j < n:
                if text[j] == '"':
                    if text[j + 1:j + 2] == '"':
                        buf.append('"')
                        j += 2
                        continue
                    break
                buf.append(text[j])
                j += 1
            # (a quote that nothing closes, or with more after it, is a letter like the others)
            if j < n and (j + 1 == n or text[j + 1] in (sep, '\n')):
                row.append(''.join(buf))
                i = j + 1
            else:
                j = i
                while j < n and text[j] not in (sep, '\n'):
                    j += 1
                row.append(text[i:j])
                i = j
        else:
            j = i
            while j < n and text[j] not in (sep, '\n'):
                j += 1
            row.append(text[i:j])
            i = j
        if i >= n:
            rows.append(row)
            return rows
        if text[i] == '\n':
            rows.append(row)
            row = []
        i += 1


def _square(rows):
    n = max((len(r) for r in rows), default=0)
    return [r + [''] * (n - len(r)) for r in rows], n


# ---- a variable's cells ------------------------------------------------------------------------------

def _is_num(v):
    return type(v) in (float, bool, complex) or type(v) is np.ndarray


def _table_class():
    from .builtins.tables import Table
    return Table


def _page_args(v, page):
    """The subscripts past the second of the page shown, 1-based."""
    dims = shape_of(v)[2:]
    page = [int(p) for p in (page or [])]
    return [float(min(max(page[k] if k < len(page) else 1, 1), max(d, 1))) for k, d in enumerate(dims)]


def _plane(a, page_args):
    """The two-dimensional page of an array."""
    return a[(slice(None), slice(None)) + tuple(int(p) - 1 for p in page_args)] if page_args else a


def _dims(v):
    """The rows and columns the view shows of a value (text shows a row of letters as one cell), or None for a
    value that is no grid."""
    t = type(v)
    if isinstance(v, _table_class()):
        return v.n, len(v.vars)
    if t is Char:
        return (v.a.shape[0], 1)
    if t is Struct:
        return (v.size, len(v.f)) if v.size != 1 else None
    if _is_num(v) or t in (Str, Cell, Sparse) or (isinstance(v, Obj) and hasattr(v, 'elem_strings') and getattr(v, 'ARRAYS', None)):
        sh = shape_of(v)
        return sh[0], sh[1]
    return None


def _opens(x):
    """Whether an element is worth a view of its own: more than one value in it."""
    return type(x) in (Struct, Cell, np.ndarray, Str, Sparse) and numel(x) > 1 or type(x) is Struct or isinstance(x, _table_class()) \
        or (type(x) is Char and x.a.ndim == 2 and x.a.shape[0] > 1)


def _elem_text(x, long=False):
    """An element of a cell array or a struct, as the view shows it."""
    if type(x) in (float, bool, complex):
        return '[' + (full_text(x) if long else short_text(x)) + ']'
    return D.summary(x, '{}')


def _block(v, r0, r1, c0, c1, page_args, text):
    """The cells of rows r0 to r1 and columns c0 to c1 (0-based, the ends left out), as rows of texts; text(x)
    writes a number."""
    t = type(v)
    if t in (float, bool, complex):
        return [[text(v) for _ in range(c0, c1)] for _ in range(r0, r1)]
    if t is np.ndarray:
        a = _plane(v, page_args)[r0:r1, c0:c1]
        k = a.dtype.kind
        if k in 'iu' or a.dtype == np.float32:
            return [[text(x) for x in row] for row in a]
        return [[text(x) for x in row] for row in a.tolist()]
    if t is Sparse:
        return [[text(x) for x in row] for row in v.m[r0:r1, c0:c1].toarray().tolist()]
    if t is Char:
        a = _plane(v.a, page_args)[r0:r1]
        return [[r] for r in Char(a).row_strs()] if a.size else [[''] for _ in range(a.shape[0])]
    if t is Str:
        return [['' if s is None else s for s in row] for row in _plane(v.a, page_args)[r0:r1, c0:c1]]
    return [[D.summary(x, '{}') for x in row] for row in _plane(v.a, page_args)[r0:r1, c0:c1]]


def _obj_strings(v, page_args):
    """The elements of a datetime, a categorical and their kin as they display (the page shown)."""
    part = v.index([COLON, COLON] + page_args) if page_args else v
    return np.asarray(part.elem_strings(), object).reshape(shape_of(part))


def var_view(name, r0=0, c0=0, nr=200, nc=60, opts_json='{}'):
    """A block of a variable for the Variables view: its cells as texts, and what the view must know about it."""
    opts = json.loads(opts_json)
    long = bool(opts.get('long'))
    W = _ws()
    try:
        v = _value(name, W)
    except Exception as e:
        return json.dumps({'error': str(e)})
    sh = shape_of(v)
    t = type(v)
    res = {'name': name, 'size': size_str(sh), 'class': class_of(v), 'shape': list(sh)}
    res.update(_steps(name, v, W))
    lvalue = bool(_LVALUE.fullmatch(name))
    if t is Struct and v.size == 1:
        res['kind'] = 'struct'
        res['fields'] = [{'name': k, 'value': D.summary(v.get1(k)), 'size': size_str(shape_of(v.get1(k))), 'class': class_of(v.get1(k)),
                          'open': _opens(v.get1(k)), 'edit': lvalue and _simple(v.get1(k))} for k in v.f]
        return json.dumps(res)
    dims = _dims(v)
    if dims is None:
        res['kind'] = 'object'
        rows = []
        if isinstance(v, Obj):
            for k in v.propnames()[:200]:
                try:
                    rows.append({'name': k, 'value': D.summary(v.getprop(k)), 'class': class_of(v.getprop(k))})
                except Exception:
                    pass
        else:
            rows.append({'name': '', 'value': D.summary(v), 'class': class_of(v)})
        res['fields'] = rows
        return json.dumps(res)
    rows, cols = dims
    r1, c1 = min(rows, r0 + nr), min(cols, c0 + nc)
    pa = _page_args(v, opts.get('page')) if not isinstance(v, _table_class()) and t is not Struct else []
    res.update(kind='grid', r0=r0, c0=c0, rows=rows, cols=cols, editable=False)
    if pa:
        res['pages'] = [int(d) for d in sh[2:]]
        res['page'] = [int(p) for p in pa]
    if isinstance(v, _table_class()):
        _table_block(v, res, r0, r1, c0, c1)
        res['editable'] = lvalue
    elif t is Struct:
        res['kind'] = 'structarray'
        res['fields'] = list(v.f)
        flat = {k: v.f[k].reshape(-1, order='F') for k in v.f}
        res['cells'] = [[D.summary(flat[k][i]) for k in res['fields'][c0:c1]] for i in range(r0, r1)]
    elif isinstance(v, Obj):
        s = _obj_strings(v, pa)
        res['cells'] = [[str(x) for x in row] for row in s[r0:r1, c0:c1]]
        res['text'] = True
        res['editable'] = lvalue
    else:
        res['cells'] = _block(v, r0, r1, c0, c1, pa, full_text if long else short_text)
        res['editable'] = lvalue
        if t in (Char, Str, Cell):
            res['text'] = True
        if t is Cell:
            part = _plane(v.a, pa)[r0:r1, c0:c1]
            res['cells'] = [[_elem_text(x, long) for x in row] for row in part]
            res['opens'] = [[bool(_opens(x)) for x in row] for row in part]
    return json.dumps(res)


def _simple(x):
    """A value one cell can hold and take: a number, a logical, a line of text."""
    return type(x) in (float, bool, complex) or (type(x) is np.ndarray and x.size == 1) or (type(x) is Char and x.a.shape[0] <= 1) \
        or (type(x) is Str and x.a.size == 1)


def _table_block(v, res, r0, r1, c0, c1):
    """A table's block: its variables' names over its rows, the row names or times beside them."""
    from .builtins.tables import TimeTable, _take_rows
    rows = list(range(r0, r1))
    res['kind'] = 'table'
    res['fields'] = list(v.names)
    res['fieldClasses'] = [class_of(x) for x in v.vars]
    res['rowHead'] = v.dims[0] if (isinstance(v, TimeTable) or v.rownames is not None) else ''
    if isinstance(v, TimeTable):
        strs = np.asarray(v.times.elem_strings(), object).reshape(-1)
        res['rowLabels'] = [str(strs[i]) for i in rows]
    elif v.rownames is not None:
        res['rowLabels'] = [v.rownames[i] for i in rows]
    cols = [_column_texts(_take_rows(x, rows), len(rows)) if rows else [] for x in v.vars[c0:c1]]
    res['cells'] = [[c[i] for c in cols] for i in range(len(rows))]


def _column_texts(col, n):
    """A table variable's rows as the view shows them: a text as itself (the column's head says its class), the
    rest as the table displays them."""
    from .builtins.tables import _var_cells
    one = len(shape_of(col)) == 2 and shape_of(col)[1] == 1
    if one and type(col) is Str:
        return ['<missing>' if s is None else s for s in col.a.reshape(-1)]
    if one and type(col) is Cell and all(type(x) is Char and x.a.shape[0] <= 1 for x in col.a.flat):
        return [x.str() for x in col.a.reshape(-1)]
    if type(col) is Char:
        return col.row_strs() if col.a.size else [''] * n
    return [c.strip() for c in _var_cells(col, n)[0]]


# ---- the text a selection is copied as ----------------------------------------------------------------

def _shown(s):
    """A time or a category as text to copy: nothing where there is none."""
    s = str(s)
    return '' if s in ('NaT', '<undefined>') else s


def _raw(x):
    """An element as text to copy or to edit: a number with all its digits, a text as itself."""
    t = type(x)
    if t in (float, bool, complex) or (t is np.ndarray and x.size == 1 and x.dtype.kind in 'fiubc'):
        return full_text(x if t is not np.ndarray else x.reshape(-1)[0])
    if t is Char and (x.a.shape[0] <= 1 or x.a.size == 0):
        return x.str()
    if t is Str and x.a.size == 1:
        return x.a.flat[0] or ''
    if isinstance(x, Obj) and hasattr(x, 'elem_strings') and numel(x) == 1:
        return _shown(np.asarray(x.elem_strings(), object).reshape(-1)[0])
    if t is np.ndarray and x.size == 0:
        return ''
    return D.summary(x, '{}')


def _raw_block(v, r0, r1, c0, c1, pa):
    if isinstance(v, _table_class()):
        from .builtins.tables import _take_rows
        cols = []
        for x in v.vars[c0:c1]:
            part = _take_rows(x, list(range(r0, r1)))
            n = r1 - r0
            if len(shape_of(part)) == 2 and shape_of(part)[1] == 1 and type(part) in (Cell, Str, np.ndarray):
                flat = (part.a if type(part) in (Cell, Str) else part).reshape(-1)
                cols.append(['' if s is None else (s if isinstance(s, str) else _raw(s) if not isinstance(s, np.generic) else full_text(s)) for s in flat])
            elif isinstance(part, Obj) and hasattr(part, 'elem_strings') and shape_of(part)[1] == 1:
                cols.append([_shown(s) for s in np.asarray(part.elem_strings(), object).reshape(-1)])
            elif type(part) is Char:
                cols.append(part.row_strs() if part.a.size else [''] * n)
            else:
                from .builtins.tables import _var_cells
                cols.append([s.strip() for s in _var_cells(part, n)[0]])
        return [[c[i] for c in cols] for i in range(r1 - r0)]
    if type(v) is Struct:
        flat = [v.f[k].reshape(-1, order='F') for k in list(v.f)[c0:c1]]
        return [[_raw(f[i]) for f in flat] for i in range(r0, r1)]
    if type(v) is Cell:
        return [[_raw(x) for x in row] for row in _plane(v.a, pa)[r0:r1, c0:c1]]
    if isinstance(v, Obj):
        return [[_shown(x) for x in row] for row in _obj_strings(v, pa)[r0:r1, c0:c1]]
    return _block(v, r0, r1, c0, c1, pa, full_text)


def var_text(name, sel_json):
    """A selection as text for the clipboard: cells apart by tabs, rows by line breaks, as spreadsheets take it.
    sel: { r0, r1, c0, c1 (0-based, the ends left out), page, comma: numbers with a decimal comma, code: as a
    matrix or a cell array of the language, heads: a table's variable names over it }."""
    sel = json.loads(sel_json)
    v = _value(name, _ws())
    dims = _dims(v)
    if dims is None:
        return json.dumps({'text': D.summary(v)})
    r0, r1 = max(0, sel['r0']), min(dims[0], sel['r1'])
    c0, c1 = max(0, sel['c0']), min(dims[1], sel['c1'])
    if (r1 - r0) * (c1 - c0) > COPY_MAX:
        return json.dumps({'error': f'That is {(r1 - r0) * (c1 - c0):,} cells: at most {COPY_MAX:,} are copied at once.'.replace(',', ' ')})
    pa = _page_args(v, sel.get('page')) if not isinstance(v, _table_class()) and type(v) is not Struct else []
    cells = _raw_block(v, r0, r1, c0, c1, pa) if r1 > r0 and c1 > c0 else []
    if sel.get('code'):
        return json.dumps({'text': _as_code(v, cells)})
    if sel.get('comma'):
        cells = [[c.replace('.', ',') if _PLAIN.fullmatch(c) else c for c in row] for row in cells]

    def quoted(c):
        return '"' + c.replace('"', '""') + '"' if '\t' in c or '\n' in c or '\r' in c or c.startswith('"') else c
    lines = ['\t'.join(quoted(c) for c in row) for row in cells]
    if sel.get('heads') and isinstance(v, _table_class()):
        lines.insert(0, '\t'.join(quoted(n) for n in v.names[c0:c1]))
    return json.dumps({'text': '\n'.join(lines)})


def _as_code(v, cells):
    """Cells as the language writes them: [1 2; 3 4], {'a', 1}, ["x"; "y"]."""
    if type(v) is Str:
        body = '; '.join(', '.join('"' + c.replace('"', '""') + '"' for c in row) for row in cells)
    elif _is_num(v) or type(v) is Sparse:
        body = '; '.join(' '.join(row) for row in cells)
    else:
        def one(c):
            return c if _PLAIN.fullmatch(c) or c in ('NaN', 'Inf', '-Inf') else "'" + c.replace("'", "''") + "'"
        body = '; '.join(', '.join(one(c) for c in row) for row in cells)
        return '{' + body + '}'
    return body if len(cells) == 1 and len(cells[0]) == 1 else '[' + body + ']'


def var_cell(name, i, j, page_json='[]'):
    """One cell's text to edit: a number with every digit, a text as itself (a field of a struct: j its name)."""
    try:
        v = _value(name, _ws())
        if type(v) is Struct and v.size == 1:
            return json.dumps({'text': _raw(v.get1(j))})
        pa = _page_args(v, json.loads(page_json)) if not isinstance(v, _table_class()) and type(v) is not Struct else []
        dims = _dims(v)
        if dims is None or i >= dims[0] or j >= dims[1]:
            return json.dumps({'text': ''})
        return json.dumps({'text': _raw_block(v, i, i + 1, j, j + 1, pa)[0][0]})
    except Exception as e:
        return json.dumps({'error': str(e)})


def var_stats(name, sel_json):
    """What a selection of numbers adds up to, as a line of text: how many, their sum, mean, least and largest
    (what is no number left out, and said)."""
    sel = json.loads(sel_json)
    v = _value(name, _ws())
    dims = _dims(v)
    if dims is None or type(v) is Struct:
        return json.dumps({'text': ''})
    r0, r1 = max(0, sel['r0']), min(dims[0], sel['r1'])
    c0, c1 = max(0, sel['c0']), min(dims[1], sel['c1'])
    n = max(0, r1 - r0) * max(0, c1 - c0)
    if isinstance(v, _table_class()):
        parts = [x for x in v.vars[c0:c1] if _is_num(x) and (type(x) is not np.ndarray or x.dtype.kind in 'fiub')]
        a = np.concatenate([np.asarray(x, float).reshape(v.n, -1)[r0:r1].reshape(-1) for x in parts]) if parts else np.zeros(0)
        n = a.size or n
    elif type(v) is Sparse:
        a = np.asarray(v.m[r0:r1, c0:c1].toarray(), float).reshape(-1) if v.dtype.kind in 'fb' else np.zeros(0)
    elif _is_num(v) and type(v) is not complex and not (type(v) is np.ndarray and v.dtype.kind == 'c'):
        a = _plane(v, _page_args(v, sel.get('page')))[r0:r1, c0:c1] if type(v) is np.ndarray else np.array([v])
        a = np.asarray(a, float).reshape(-1)
    else:
        a = np.zeros(0)
    text = f'{n:,} cells'.replace(',', '\u00a0')
    if a.size:
        nan = int(np.isnan(a).sum())
        if nan:
            a = a[~np.isnan(a)]
        if a.size:
            with np.errstate(all='ignore'):
                text += f'   sum {short_text(float(a.sum()))}   mean {short_text(float(a.mean()))}   min {short_text(float(a.min()))}   max {short_text(float(a.max()))}'
        if nan:
            text += f'   {nan} NaN'
    return json.dumps({'text': text})


# ---- what can be taken back ------------------------------------------------------------------------------

_HIST = {}       # name -> { 'ws': id of its workspace, 'back': [(old, new)], 'fwd': [...] }


def _hist(name, W):
    h = _HIST.get(name)
    if h is None or h['ws'] != id(W):
        h = _HIST[name] = {'ws': id(W), 'back': [], 'fwd': []}
    return h


def _steps(name, v, W):
    """How many changes can be taken back and made again: none once a program has changed the variable."""
    h = _HIST.get(name)
    if h is None or h['ws'] != id(W):
        return {'undo': 0, 'redo': 0}
    if h['back'] and h['back'][-1][1] is not v:
        h['back'].clear()
    if h['fwd'] and h['fwd'][-1][0] is not v:
        h['fwd'].clear()
    return {'undo': len(h['back']), 'redo': len(h['fwd'])}


def _bytes(v):
    t = type(v)
    if t is np.ndarray:
        return v.nbytes
    if t in (Char, Str, Cell):
        return v.a.nbytes
    if t is Sparse:
        return v.m.data.nbytes * 2
    return 1000


def _change(name, W, old, new):
    """The new value in the variable's place, the old one kept to be taken back to."""
    share(new)
    h = _hist(name, W)
    if h['back'] and h['back'][-1][1] is not old:
        h['back'].clear()
    h['fwd'].clear()
    h['back'].append((old, new))
    total = 0
    for k in range(len(h['back']) - 1, -1, -1):
        total += _bytes(h['back'][k][0])
        if len(h['back']) - k > UNDO_STEPS or (total > UNDO_BYTES and k < len(h['back']) - 1):
            del h['back'][:k + 1]
            break
    _store(name, W, new)
    # (what a nested name holds is the very value put there; a plain name's too)
    while len(_HIST) > 40:
        _HIST.pop(next(iter(_HIST)))


# ---- edits -----------------------------------------------------------------------------------------------

def _row_vec(a, b):
    """The subscripts a+1 to b (0-based a, the end left out)."""
    return np.arange(a + 1, b + 1, dtype=float).reshape(1, -1)


def _blank(v):
    """What an emptied cell holds."""
    t = type(v)
    if t is bool or (t is np.ndarray and v.dtype.kind == 'b'):
        return False
    if t is Str:
        return Str.of('')
    if t is Cell:
        return Cell.of_list([EMPTY()], (1, 1))
    if isinstance(v, Obj):
        return v.empty_like((1, 1))
    return 0.0


def _one_number(text, W, what='This cell'):
    """The number typed in a cell: read as people write numbers, else worked out as an expression."""
    x = read_number(text, decimal_comma([text]))
    if x is not None:
        return x
    x = _evaluate(text, W)
    if not (type(x) in (float, bool, complex) or (type(x) is np.ndarray and x.size == 1)):
        raise MError('PyLAB:view:oneNumber', f'{what} takes one number, and that is {D.summary(x)}.')
    return x


def _typed_element(text, W):
    """What is typed in a cell of a cell array: a number, an expression (after =, or in quotes or brackets), else text."""
    s = text.strip()
    if s == '':
        return EMPTY()
    if s[0] in '=[{\'"@':
        return _evaluate(s, W)
    if s in ('true', 'false'):
        return s == 'true'
    x = read_number(s, decimal_comma([s])) if s.lower() not in ('na', 'n/a', 'sant', 'falskt') else None
    return Char.of(text) if x is None else x


def _text_value(v, text):
    """A text as an element of an array of datetimes, durations or categories."""
    s = text.strip()
    if v.cls == 'categorical':
        return Char.of(s) if s else v.empty_like((1, 1))
    if not s:
        return v.empty_like((1, 1))
    fn = R.BUILTINS.get('datetime' if v.cls == 'datetime' else 'duration')
    if v.cls not in ('datetime', 'duration'):
        raise MError('PyLAB:view:class', f'Cells of class {v.cls} are not changed here.')
    try:
        return v.coerce(Char.of(s))
    except MError:
        return fn.fn(1, Char.of(s))


def _var_with(col, rows, texts, W, comma):
    """A table's variable with texts put in some of its rows (0-based)."""
    t = type(col)
    ix = (np.asarray(rows, float) + 1).reshape(-1, 1)
    if len(shape_of(col)) > 1 and shape_of(col)[1] != 1:
        raise MError('PyLAB:view:wide', 'A variable of several columns is changed in a view of its own: click its name.')
    if t is Cell:
        return asgn(share(col), (ix, 1.0), Cell.of_list([Char.of(s) if read_number(s, comma) is None or not s.strip() else read_number(s, comma)
                                                         if not all(type(x) is Char for x in col.a.flat) else Char.of(s) for s in texts], (len(texts), 1)))
    if t is Str:
        return asgn(share(col), (ix, 1.0), Str.from_list(list(texts), (len(texts), 1)))
    if t is Char:
        rows_ = col.row_strs() if col.a.size else [''] * col.a.shape[0]
        for r, s in zip(rows, texts):
            rows_[r] = s
        return Char.rows(rows_)
    if isinstance(col, Obj):
        out = col
        for r, s in zip(rows, texts):
            out = out.index_assign([float(r + 1), 1.0], _text_value(col, s))
        return out
    if len(texts) == 1:
        x = _one_number(texts[0], W)
        vals = np.array([[x if type(x) is not np.ndarray else x.reshape(-1)[0]]])
    else:
        vals = np.array([[math.nan if x is None else x] for x in (read_number(s, comma) for s in texts)])
    if (t is bool or getattr(col, 'dtype', None) == bool) and np.isin(vals, (0, 1)).all():
        vals = vals.astype(bool)
    elif t is np.ndarray and col.dtype == bool:
        col = col.astype(float)
    return asgn(share(col), (ix, 1.0), vals)


def _set(name, op, W, v):
    i, j, text = int(op['r']), op['c'], op['text']
    t = type(v)
    if t is Struct and v.size == 1:
        old = v.get1(j)
        if not _simple(old):
            raise MError('PyLAB:view:field', f"The field {j} is changed in a view of its own: click its name.")
        new = Char.of(text) if type(old) is Char else Str.of(text) if type(old) is Str else _one_number(text, W, 'This field')
        if type(old) is bool and new in (0.0, 1.0):
            new = bool(new)
        elif type(old) is np.ndarray:
            new = asgn(share(old), (1.0,), new)
        f = {k: (a if k != j else np.array([[None]], object)) for k, a in v.f.items()}
        f[j][0, 0] = new
        share(v)
        return Struct((1, 1), f)
    j = int(j)
    if isinstance(v, _table_class()):
        T = v.value_copy()
        T._grow(i + 1)
        if j >= len(T.vars):
            raise MError('PyLAB:view:newVar', 'A table takes a new variable by its name: T.Name = … in the Command Window.')
        T.vars[j] = _var_with(T.vars[j], [i], [text], W, False)
        return T
    pa = _page_args(v, op.get('page'))
    at = tuple([float(i + 1), float(j + 1)] + pa)
    share(v)
    if t is Char:
        if v.a.shape[0] <= 1 and i == 0:
            return Char.of(text)
        rows = v.row_strs() if v.a.size else [''] * v.a.shape[0]
        rows += [''] * (i + 1 - len(rows))
        rows[i] = text
        return Char.rows([r.rstrip() for r in rows])
    if t is Str:
        return asgn(v, at, Str.of(text))
    if t is Cell:
        return asgn(v, at, Cell.of_list([_typed_element(text, W)], (1, 1)))
    if isinstance(v, Obj):
        return v.index_assign(list(at), _text_value(v, text))
    x = _one_number(text, W)
    if (t is bool or getattr(v, 'dtype', None) == bool) and type(x) in (float, bool):
        # (0 and 1 stay logical; another number makes the array one of numbers, as it cannot hold it)
        if x in (0.0, 1.0):
            x = bool(x)
        else:
            v = v.astype(float) if t is np.ndarray else float(v)
    return asgn(v, at, x)


def _paste(name, op, W, v, notes):
    rows, n = _square(split_text(op['text']))
    if not rows or not n:
        raise MError('PyLAB:view:nothing', 'There is no text on the clipboard.')
    # one block over a larger selection fills it, when it goes into it a whole number of times
    m = len(rows)
    sr, sc = int(op.get('nr') or 1), int(op.get('nc') or 1)
    if sr % m == 0 and sc % n == 0 and (sr > m or sc > n):
        rows = [r * (sc // n) for r in rows] * (sr // m)
        m, n = len(rows), len(rows[0])
    if m * n > PASTE_MAX:
        raise MError('PyLAB:view:tooMany', f'That is {m * n:,} cells: at most {PASTE_MAX:,} are pasted at once.'.replace(',', ' '))
    i, j = int(op['r']), int(op['c'])
    cells = [c for r in rows for c in r]
    comma = decimal_comma(cells)
    t = type(v)
    if isinstance(v, _table_class()):
        T = v.value_copy()
        T._grow(i + m)
        if j + n > len(T.vars):
            notes.append(f'The table has {len(T.vars)} variables: {j + n - len(T.vars)} of the columns pasted went past them and were left out.')
        for k in range(min(n, len(T.vars) - j)):
            T.vars[j + k] = _var_with(T.vars[j + k], list(range(i, i + m)), [r[k] for r in rows], W, comma)
        return T, (m, min(n, len(T.vars) - j))
    pa = _page_args(v, op.get('page'))
    share(v)
    if t is Char:
        old = v.row_strs() if v.a.size else [''] * v.a.shape[0]
        old += [''] * (i + m - len(old))
        for k, r in enumerate(rows):
            old[i + k] = '\t'.join(r)
        return Char.rows([r.rstrip() for r in old]) if len(old) > 1 else Char.of(old[0]), (m, 1)
    at = tuple([_row_vec(i, i + m), _row_vec(j, j + n)] + pa)
    if t is Str:
        return asgn(v, at, Str(np.array(rows, object).reshape(m, n))), (m, n)
    if t is Cell:
        a = np.empty((m, n), object)
        for r in range(m):
            for c in range(n):
                s = rows[r][c]
                x = read_number(s, comma) if s.strip() and s.strip().lower() not in ('na', 'n/a', 'sant', 'falskt') else None
                a[r, c] = EMPTY() if s == '' else Char.of(s) if x is None else x
        return asgn(v, at, Cell(a)), (m, n)
    if isinstance(v, Obj):
        out = v
        for r in range(m):
            for c in range(n):
                out = out.index_assign([float(i + r + 1), float(j + c + 1)] + pa, _text_value(v, rows[r][c]))
        return out, (m, n)
    M, bad = numbers(rows, comma)
    if bad:
        notes.append(f'{bad} of the {m * n} cells pasted {"is" if bad == 1 else "are"} no number{"" if bad == 1 else "s"}: NaN there.')
    if t is bool or (t is np.ndarray and v.dtype == bool):
        if np.isin(M, (0, 1)).all():
            M = M.astype(bool)
        else:
            v = v.astype(float) if t is np.ndarray else float(v)
    elif t is np.ndarray and v.dtype.kind in 'iu':
        M = np.nan_to_num(M, nan=0.0)
    return asgn(v, at, M), (m, n)


def numbers(rows, comma):
    """Rows of texts as an array of numbers, and how many cells say none (NaN there)."""
    M = np.full((len(rows), len(rows[0]) if rows else 0), np.nan)
    bad = 0
    for i, r in enumerate(rows):
        for j, s in enumerate(r):
            x = read_number(s, comma)
            if x is None:
                bad += 1
            else:
                M[i, j] = x
    return M, bad


def _region(op, v):
    """The rows and columns an operation is about, within the variable: (r0, r1, c0, c1)."""
    rows, cols = _dims(v)
    r0, r1 = max(0, int(op['r0'])), min(rows, int(op['r1']))
    c0, c1 = max(0, int(op['c0'])), min(cols, int(op['c1']))
    if r1 <= r0 or c1 <= c0:
        raise MError('PyLAB:view:outside', 'The selection has no cell of the variable in it.')
    return r0, r1, c0, c1


def _empty(name, op, W, v):
    """The selection emptied: zeros, false, empty text, [] in a cell array, a missing time or category."""
    r0, r1, c0, c1 = _region(op, v)
    if type(v) is Struct:
        raise MError('PyLAB:view:structs', 'The fields of a struct array are set in the Command Window: s(3).name = ….')
    if isinstance(v, _table_class()):
        T = v.value_copy()
        ix = _row_vec(r0, r1).reshape(-1, 1)
        for k in range(c0, c1):
            col = T.vars[k]
            b = Cell.of_list([Char.of('')], (1, 1)) if type(col) is Cell else _blank(col)
            T.vars[k] = col.index_assign([ix, COLON], b) if isinstance(col, Obj) else asgn(share(col), (ix, COLON), b)
        return T
    share(v)
    if type(v) is Char:
        rows = v.row_strs()
        for r in range(r0, r1):
            rows[r] = ''
        return Char.rows([r.rstrip() for r in rows]) if len(rows) > 1 else Char.of('')
    at = [_row_vec(r0, r1), _row_vec(c0, c1)] + _page_args(v, op.get('page'))
    return v.index_assign(at, _blank(v)) if isinstance(v, Obj) else asgn(v, tuple(at), _blank(v))


def _rest(v):
    """A colon for each dimension past the second."""
    return [COLON] * (len(shape_of(v)) - 2)


def _insert(op, v, axis):
    """n empty rows (axis 0) or columns (1) before the one at `at` (0-based)."""
    rows, cols = _dims(v)
    n, at = int(op.get('n') or 1), int(op['at'])
    size = rows if axis == 0 else cols
    at = min(max(at, 0), size)
    if isinstance(v, _table_class()):
        if axis:
            raise MError('PyLAB:view:newVar', 'A table takes a new variable by its name: T.Name = … in the Command Window.')
        T = v.value_copy()
        T._grow(rows + n)
        return T.sub_rows(list(range(at)) + list(range(rows, rows + n)) + list(range(at, rows)))
    if type(v) is Char:
        if axis:
            raise MError('PyLAB:view:textColumns', 'Text has rows here, and each is typed as a whole.')
        old = v.row_strs() if v.a.size else [''] * rows
        return Char.rows(old[:at] + [''] * n + old[at:])
    share(v)
    corner = (float(rows + n), float(max(cols, 1))) if axis == 0 else (float(max(rows, 1)), float(cols + n))
    ones = [1.0] * (len(shape_of(v)) - 2)
    big = v.index_assign(list(corner) + ones, _blank(v)) if isinstance(v, Obj) else asgn(v, corner + tuple(ones), _blank(v))
    order = np.array(list(range(at)) + list(range(size, size + n)) + list(range(at, size)), float).reshape(1, -1) + 1
    sub = [order, COLON] if axis == 0 else [COLON, order]
    return idx(big, tuple(sub + _rest(big)))


def _remove(op, v, axis):
    r0, r1, c0, c1 = _region(op, v)
    ix = _row_vec(r0, r1) if axis == 0 else _row_vec(c0, c1)
    if isinstance(v, _table_class()):
        return v.delete([ix, COLON] if axis == 0 else [COLON, ix])
    if type(v) is Struct:
        raise MError('PyLAB:view:structs', 'The elements of a struct array are taken out in the Command Window: s(3) = [].')
    if type(v) is Char:
        if axis:
            raise MError('PyLAB:view:textColumns', 'Text has rows here, and each is typed as a whole.')
        rows = v.row_strs()
        return Char.rows(rows[:r0] + rows[r1:])
    share(v)
    return delete(v, tuple(([ix, COLON] if axis == 0 else [COLON, ix]) + _rest(v)))


def _sorted(op, v):
    """Its rows in the order of one of its columns (a row vector's elements in their own order), rows of one value as
    they stood; what has no value comes last, up or down."""
    if len(shape_of(v)) > 2:
        raise MError('PyLAB:view:pages', 'An array of several pages is not sorted here.')
    if type(v) is Struct:
        raise MError('PyLAB:view:structs', 'A struct array is not sorted here.')
    rows, _ = _dims(v)
    c = int(op.get('c') or 0)
    if isinstance(v, _table_class()):
        order = _order(v.vars[c], bool(op.get('desc')))
        return v.sub_rows(order)
    if type(v) is Char:
        lines = v.row_strs()
        return Char.rows([lines[k] for k in _order(Str.from_list(lines, (len(lines), 1)), bool(op.get('desc')))])
    if rows == 1:
        order = _order(idx(v, (COLON,)), bool(op.get('desc')))
        return idx(v, (COLON, np.array(order, float).reshape(1, -1) + 1))
    order = _order(idx(v, (COLON, float(c + 1))), bool(op.get('desc')))
    return idx(v, (np.array(order, float).reshape(1, -1) + 1, COLON))


def _order(col, desc):
    """The rows (0-based) of a column in order: numbers, then texts, then what has no value."""
    t = type(col)
    if t is Sparse:
        col = col.dense()
        t = np.ndarray
    if isinstance(col, Obj):
        keys = [None if x != x else (0, x) for x in np.asarray(col.key(), float).reshape(-1).tolist()]
    elif t is Str:
        keys = [None if s is None else (1, s) for s in col.a.reshape(-1)]
    elif t is Char:
        keys = [(1, s) for s in col.row_strs()]
    elif t is Cell:
        def key(x):
            if type(x) is Char:
                return (1, x.str())
            if type(x) in (float, bool) or (type(x) is np.ndarray and x.size == 1 and x.dtype.kind in 'fiub'):
                y = float(x if type(x) is not np.ndarray else x.reshape(-1)[0])
                return None if y != y else (0, y)
            return None
        keys = [key(x) for x in col.a.reshape(-1)]
    else:
        a = np.asarray(col)
        if a.dtype.kind == 'c':
            a = np.abs(a)
        if a.ndim > 1 and a.shape[1] > 1:
            a = a[:, 0]
        keys = [None if x != x else (0, x) for x in a.reshape(-1).tolist()]
    there = [k for k, x in enumerate(keys) if x is not None]
    there.sort(key=lambda k: keys[k], reverse=desc)      # (reverse keeps equal ones in the order they stood)
    return there + [k for k, x in enumerate(keys) if x is None]


def free_name(base, W):
    """A name no variable has: base1, base2, ..."""
    base = re.sub(r'\W', '_', base)
    base = re.sub(r'^[^A-Za-z]+', '', base) or 'x'
    k = 1
    while f'{base}{k}' in W or f'{base}{k}' in getattr(W, 'gnames', ()) or f'{base}{k}' in R.BUILTINS:
        k += 1
    return f'{base}{k}'


def _part(name, op, W, v):
    """The selection as a new variable; its name."""
    r0, r1, c0, c1 = _region(op, v)
    if type(v) is Char:
        part = Char(v.a[r0:r1].copy())
    elif type(v) is Struct:
        flat = {k: a.reshape(-1, order='F')[r0:r1].reshape(-1, 1).copy() for k, a in v.f.items()}
        share(v)
        part = Struct((r1 - r0, 1), {k: flat[k] for k in list(v.f)[c0:c1]})
    else:
        share(v)
        part = idx(v, tuple([_row_vec(r0, r1), _row_vec(c0, c1)] + (_page_args(v, op.get('page')) if not isinstance(v, _table_class()) else [])))
    base = op.get('as') or free_name(re.findall(r'[A-Za-z]\w*', name)[-1], W)
    W[base] = share(part)
    return base


def var_edit(name, op_json):
    """What a person did in the view: { op: set | paste | empty | insrows | inscols | delrows | delcols | transpose |
    sort | part | undo | redo, ... }. Answers with the workspace as it is then, or with why it was not done."""
    from .worker_api import workspace
    op = json.loads(op_json)
    kind = op['op']
    W = _ws()
    res = {'ok': True}
    notes = []
    try:
        if not _LVALUE.fullmatch(name):
            raise MError('PyLAB:view:expression', f'{name} is worked out from other variables: it is not changed here.')
        v = _value(name, W)
        if kind in ('undo', 'redo'):
            h = _hist(name, W)
            _steps(name, v, W)
            src, dst = (h['back'], h['fwd']) if kind == 'undo' else (h['fwd'], h['back'])
            if not src:
                raise MError('PyLAB:view:noStep', 'There is no change to take back.' if kind == 'undo' else 'There is no change to make again.')
            step = src.pop()
            _store(name, W, share(step[0] if kind == 'undo' else step[1]))
            dst.append(step)
        elif kind == 'part':
            res['made'] = _part(name, op, W, v)
        else:
            if _dims(v) is None and kind != 'set':
                raise MError('PyLAB:view:noGrid', 'That is not done to this variable here.')
            if kind == 'set':
                new = _set(name, op, W, v)
            elif kind == 'paste':
                new, res['size'] = _paste(name, op, W, v, notes)
            elif kind == 'empty':
                new = _empty(name, op, W, v)
            elif kind in ('insrows', 'inscols'):
                new = _insert(op, v, 0 if kind == 'insrows' else 1)
            elif kind in ('delrows', 'delcols'):
                new = _remove(op, v, 0 if kind == 'delrows' else 1)
            elif kind == 'transpose':
                new = R.BUILTINS['transpose'].fn(1, share(v))
            elif kind == 'sort':
                new = _sorted(op, share(v))
            else:
                raise MError('PyLAB:view:op', f'Unknown change {kind}.')
            _change(name, W, v, new)
    except MError as e:
        return json.dumps({'error': e.message})
    except Exception as e:  # noqa: BLE001 -- a value the view cannot take: said, never a stuck page
        return json.dumps({'error': R.as_merror(e).message})
    if notes:
        res['note'] = ' '.join(notes)
    res['ws'] = workspace(W)
    return json.dumps(res)


# ---- a new variable from text ------------------------------------------------------------------------------

def guess_kind(rows):
    """What a block of texts is best kept as: 'matrix' (numbers), 'table' (columns under names) or 'string'."""
    rows, n = _square(rows)
    if not rows or not n:
        return 'string'
    comma = decimal_comma([c for r in rows for c in r])
    num = [[read_number(c, comma) is not None for c in r] for r in rows]
    if all(all(r) for r in num):
        return 'matrix'
    body = num[1:]
    if body and not any(x and rows[0][k].strip() for k, x in enumerate(num[0])) and all(s.strip() for s in rows[0]) \
            and any(all(r[k] for r in body) for k in range(n)):
        return 'table'
    return 'string'


def var_new(text, opts_json='{}'):
    """A variable made of a text from the clipboard: { name, as: auto | matrix | table | string | cell }."""
    from .worker_api import workspace
    opts = json.loads(opts_json)
    W = _ws()
    try:
        rows, n = _square(split_text(text))
        if not rows or not n or not text.strip():
            raise MError('PyLAB:view:nothing', 'There is no text on the clipboard.')
        if len(rows) * n > PASTE_MAX:
            raise MError('PyLAB:view:tooMany', f'That is {len(rows) * n:,} cells: at most {PASTE_MAX:,} are pasted at once.'.replace(',', ' '))
        kind = opts.get('as') or 'auto'
        if kind == 'auto':
            kind = guess_kind(rows)
        name = opts.get('name') or free_name('pasted', W)
        W[name] = share(text_value(rows, kind))
    except MError as e:
        return json.dumps({'error': e.message})
    return json.dumps({'ok': True, 'made': name, 'kind': kind, 'ws': workspace(W)})


def text_value(rows, kind):
    """Rows of texts as a matrix of numbers, a table (names in the first row), a string array or a cell array."""
    from .builtins._util import out
    rows, n = _square(rows)
    cells = [c for r in rows for c in r]
    comma = decimal_comma(cells)
    if kind == 'matrix':
        return out(numbers(rows, comma)[0])
    if kind == 'cell':
        a = np.empty((len(rows), n), object)
        for i, r in enumerate(rows):
            for j, s in enumerate(r):
                x = read_number(s, comma) if s.strip() else None
                a[i, j] = EMPTY() if s == '' else Char.of(s) if x is None else x
        return Cell(a)
    if kind == 'table':
        head, body = rows[0], rows[1:]
        names = var_names(head)
        vars_ = []
        for k in range(n):
            col = [r[k] for r in body]
            nums = [read_number(s, comma) for s in col]
            if all(x is not None for x in nums) and body:
                vars_.append(np.array(nums, float).reshape(-1, 1))
            else:
                vars_.append(Str.from_list(col, (len(col), 1)))
        return _table_class()(vars_, names, None, len(body))
    return Str(np.array(rows, object).reshape(len(rows), n))


def var_names(texts):
    """Names for a table's variables from the texts over its columns: valid, and each its own."""
    out_, seen = [], set()
    for k, s in enumerate(texts):
        nm = re.sub(r'\W+', '_', s.strip()).strip('_')
        if not nm:
            nm = f'Var{k + 1}'
        elif not nm[0].isascii() or not nm[0].isalpha():
            nm = 'x' + nm
        nm = ''.join(ch if ch.isascii() else '_' for ch in nm)[:60]
        base, i = nm, 1
        while nm in seen:
            nm, i = f'{base}_{i}', i + 1
        seen.add(nm)
        out_.append(nm)
    return out_
