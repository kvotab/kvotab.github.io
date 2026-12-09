"""JSON out, and small helpers every analysis module uses."""
import functools
import hashlib
import json
import math
import re

import numpy as np
import pandas as pd


def clean(obj):
    """Plain Python for json: numpy scalars and arrays, pandas objects, and
    NaN as None (JSON has no NaN); an infinity becomes the string
    'Infinity' or '-Infinity'."""
    if obj is None or isinstance(obj, (bool, str)):
        return obj
    if isinstance(obj, (np.bool_,)):
        return bool(obj)
    if isinstance(obj, (int, np.integer)):
        return int(obj)
    if isinstance(obj, (float, np.floating)):
        x = float(obj)
        if math.isnan(x):
            return None
        if math.isinf(x):
            return 'Infinity' if x > 0 else '-Infinity'
        return x
    if isinstance(obj, dict):
        return {str(k): clean(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [clean(v) for v in obj]
    if isinstance(obj, np.ndarray):
        return [clean(v) for v in obj.tolist()]
    if isinstance(obj, pd.Series):
        return [clean(v) for v in obj.tolist()]
    if isinstance(obj, pd.DataFrame):
        return [{str(k): clean(v) for k, v in row.items()} for row in obj.to_dict('records')]
    if isinstance(obj, (pd.Timestamp, np.datetime64)):
        return str(obj)
    return str(obj)


def to_json(obj):
    return json.dumps(clean(obj), allow_nan=False)


def table(columns, rows, **extra):
    """A report table: columns [{key, label, fmt}], rows [dict]. fmt is one
    of num, int, p, pct, text; the page formats as JMP does."""
    out = {'columns': columns, 'rows': rows}
    out.update(extra)
    return out


def col(key, label=None, fmt='num', **extra):
    d = {'key': key, 'label': key if label is None else label, 'fmt': fmt}
    d.update(extra)
    return d


def q(name):
    """A column name in a patsy formula: bare only when it is a plain name
    that is neither a Python keyword (yield, class) nor patsy's C, I or Q."""
    import keyword
    ok = name.isidentifier() and not keyword.iskeyword(name) and name not in ('C', 'I', 'Q')
    return name if ok else f'Q({json.dumps(name)})'


_ONE_LINE = re.compile('[\x00-\x1f\x7f-\x9f\u2028\u2029]+')


def one_line(s):
    """Text for a comment in the code: line breaks and the other control
    characters become one space, so a name or value from the table never
    ends the comment and starts a line of code of its own (a table from a
    file is hostile input)."""
    return _ONE_LINE.sub(' ', '' if s is None else str(s))


# ---- formula text: what a platform writes for Save Prediction Formula -----
# The page's formula language (resources/js/smui-formula.js) reads a column
# as :name, or :"name" when the name is not a plain identifier; a number as
# its shortest round-trip form, a missing one as a dot; a string in double
# quotes with backslash escapes. ctx.saveFormula(name, text) makes the column.
_FORMULA_REF_OK = re.compile(r'^[^\W\d]\w*$')


def formula_ref(name):
    """A column in formula text: :name or :"name"."""
    name = str(name)
    if _FORMULA_REF_OK.match(name):
        return ':' + name
    return ':"' + name.replace('\\', '\\\\').replace('"', '\\"') + '"'


def formula_num(x):
    """A number in formula text (a missing or infinite one is a dot)."""
    try:
        v = float(x)
    except (TypeError, ValueError):
        return '.'
    if not math.isfinite(v):
        return '.'
    return repr(v)


def formula_str(s):
    """A string in formula text."""
    return '"' + str(s).replace('\\', '\\\\').replace('"', '\\"') + '"'


def code_head(table_name, extra_imports=()):
    lines = ['import numpy as np', 'import pandas as pd', 'import statsmodels.api as sm', 'import statsmodels.formula.api as smf']
    lines += list(extra_imports)
    # round_trip: every number exactly as exported (the default parser can be
    # off in the last digit, which an iterative fit can feel)
    # keep_default_na=False, na_values=[""]: missing is an empty field, as the
    # page writes it; a level named None, NA or null stays that text
    # (the comment on its own line: the read line is long enough as it is)
    lines.append('# the table, as File > Export CSV writes it (an empty field is missing)')
    lines.append(f'df = pd.read_csv({json.dumps(table_name + ".csv")}, float_precision="round_trip", keep_default_na=False, na_values=[""])')
    return '\n'.join(lines)


# ---- dates in the code ------------------------------------------------------
# The page keeps a date as a number, milliseconds since 1970, and computes on
# that number; File > Export CSV (and the notebook's files) write it as text,
# 2024-01-31. Code that reads the CSV must turn such a column back into the
# number before it computes with it, or it computes with text.
DATE_KINDS = ('date', 'datetime')
_READ = re.compile(r'^df = pd\.read_csv\(')


def date_columns(table):
    """The table's number columns shown as dates (any modeling type)."""
    from . import data
    t = data.TABLES.get(table) if table is not None else None
    if not t:
        return []
    return [c for c, m in t['meta'].items() if m.get('dataType') == 'numeric' and (m.get('format') or {}).get('kind') in DATE_KINDS]


def date_line(name):
    q = json.dumps(name)
    return f'df[{q}] = (pd.to_datetime(df[{q}]) - pd.Timestamp(0)) / pd.Timedelta(milliseconds=1)   # a date: text in the CSV, milliseconds since 1970 here as in the page'


def dated_code(code, columns):
    """code with, after each line that reads the table's CSV, a line turning
    each date column it uses back into the page's number. A column the code
    parses itself (pd.to_datetime(df[...]): a time series' Time ID) is left
    to it; code that has the line already is left as it is."""
    if not isinstance(code, str) or not columns or 'pd.read_csv(' not in code:
        return code
    need = []
    for c in columns:
        q = json.dumps(c)
        if q not in code and repr(c) not in code:
            continue
        if re.search(r'pd\.to_datetime\(\s*df\[\s*' + re.escape(q), code) or re.search(r'pd\.to_datetime\(\s*df\[\s*' + re.escape(repr(c)), code):
            continue
        need.append(c)
    if not need:
        return code
    out = []
    for line in code.split('\n'):
        out.append(line)
        if _READ.match(line):
            out += [date_line(c) for c in need]
    return '\n'.join(out)


def dated_result(obj, columns, depth=0):
    """dated_code() on every snippet of a result, in place: any string that
    reads the table's CSV (under any key, in lists too, to some depth). The
    line goes in only after a line `df = pd.read_csv(...)`, so other text is
    left as it is."""
    if not columns or depth > 6:
        return obj
    if isinstance(obj, dict):
        for k, v in obj.items():
            if isinstance(v, str):
                if 'pd.read_csv(' in v:
                    obj[k] = dated_code(v, columns)
            elif isinstance(v, (dict, list)):
                dated_result(v, columns, depth + 1)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            if isinstance(v, str):
                if 'pd.read_csv(' in v:
                    obj[i] = dated_code(v, columns)
            elif isinstance(v, (dict, list)):
                dated_result(v, columns, depth + 1)
    return obj


def finite(x):
    x = np.asarray(x, dtype=float)
    return x[np.isfinite(x)]


def thin(n, most):
    """At most `most` of the indices 0 .. n-1, evenly spread, the first and
    the last among them (the points of a long curve)."""
    if n <= most:
        return np.arange(n)
    return np.unique(np.round(np.linspace(0, n - 1, most)).astype(int))


# ---- levels and rows ----------------------------------------------------------

def level_label(v):
    """A level as the page shows it (2.0 as '2')."""
    if isinstance(v, (float, np.floating)):
        f = float(v)
        return str(int(f)) if f.is_integer() else f'{f:.6g}'
    return str(v)


def rows_sig(rows):
    """The rows a fit used, short, for the key a fitted model is remembered
    under (models.model_key): 'all', or their count and a hash of them."""
    if rows is None:
        return 'all'
    a = np.asarray(rows, dtype=np.int64)
    return f'{len(a)}:{hashlib.blake2b(a.tobytes(), digest_size=10).hexdigest()}'


# ---- the report's rows in its code ---------------------------------------------
# The code reads the whole table as exported; these lines then keep the rows
# the report used. Several platforms write their own (a date shown as a date in
# the comment, a number column compared as a number, rows drawn with replacement).

def lit(v):
    """A value as a Python literal: 12.0 as 12, text quoted."""
    if isinstance(v, (int, float, np.integer, np.floating)) and not isinstance(v, bool):
        f = float(v)
        return str(int(f)) if f.is_integer() and abs(f) < 1e15 else repr(f)
    return json.dumps(str(v))


def keep_lines(table, rows, where=None):
    """After the code's head: the By group's rows (its where lines) and, of
    those, the ones the report uses (excluded and filtered rows dropped)."""
    from . import data
    L = []
    n = data.TABLES[table]['n'] if table in data.TABLES else 0
    match = np.ones(n, dtype=bool)
    for w in where or []:
        v = data.raw(table, w['column'])
        num = data.meta(table, w['column']).get('dataType') == 'numeric'
        match &= (np.asarray(v, dtype=float) == float(w['value'])) if num else np.array([x == w['value'] for x in v], dtype=bool)
        shown = w['value'] if isinstance(w['value'], str) else lit(w['value'])
        # (a comment of one line: a name or level with a line break would end it and start code)
        L.append(f'df = df[df[{json.dumps(w["column"])}] == {lit(w["value"])}]   # only the rows where {one_line(w["column"])} is {one_line(shown)}')
    if rows is not None and n:
        keep = np.zeros(n, dtype=bool)
        keep[np.asarray(rows, dtype=int)] = True
        drop = np.flatnonzero(match & ~keep).tolist()
        if drop and not where and keep.sum() <= n / 2:
            return [f'df = df.loc[{np.flatnonzero(keep).tolist()}]   # the rows of the report']
        if drop:
            L.append(f'df = df.drop(index={drop})   # the rows the report leaves out')
    return L


def rows_code(table, rows):
    """The line that keeps the report's rows of the table as exported (a By
    group, rows excluded or filtered out); none when it has every row."""
    from . import data
    if rows is None:
        return []
    n = data.TABLES[table]['n'] if table in data.TABLES else None
    keep = [int(r) for r in rows]
    if n is not None and len(keep) > n / 2:
        drop = sorted(set(range(n)) - set(keep))
        return [f'df = df.drop(index={drop})   # the rows the report leaves out'] if drop else []
    return [f'df = df.loc[{keep}]   # the rows of the report']


# ---- the page's sizes in a figure's code --------------------------------------
PX = 0.72   # points per pixel: a figure at 100 pixels an inch


def pt(px):
    """A line width, marker size or font size in points from the page's pixels."""
    return f'{px * PX:.3g}'


def area(px):
    """A marker's area in points² (matplotlib's s) from the page's diameter in pixels."""
    return f'{(px * PX) ** 2:.3g}'


# ---- code the report shows from the modules' own source -------------------------

@functools.lru_cache(maxsize=None)
def _source_text(path):
    with open(path, encoding='utf-8') as fh:
        return fh.read()


def source_of(*fns):
    """Functions as the code shows them: their source, two blank lines apart."""
    import inspect
    return '\n\n\n'.join(inspect.getsource(f).rstrip() for f in fns)


def engine_text(path):
    """A module's engine as the report shows it: its lines from '# ==== ENGINE'
    up to '# ==== END OF ENGINE' (neural, partition and uplift)."""
    text = _source_text(path)
    return text[text.index('# ==== ENGINE'):text.index('# ==== END OF ENGINE')].rstrip() + '\n'


def source_block(path, name):
    """The lines of a module between '# >>> name' and '# <<< name' (the blocks
    of code association and text show as they are in the file)."""
    text = _source_text(path)
    a = text.index(f'# >>> {name}\n') + len(f'# >>> {name}\n')
    return text[a:text.index(f'# <<< {name}\n')].rstrip()


def quiet_threadpoolctl():
    """Pyodide 314's threadpoolctl calls a deprecated JsProxy method the
    first time scikit-learn asks for its thread pools; its RuntimeWarning
    says nothing about the analysis, so the controller is made once
    without it (scikit-learn keeps it)."""
    import warnings
    try:
        from sklearn.utils import parallel
        with warnings.catch_warnings():
            warnings.filterwarnings('ignore', message=r'JsProxy\.as_object_map', category=RuntimeWarning)
            parallel._get_threadpool_controller()
    except Exception:   # another scikit-learn: nothing to quiet
        pass
