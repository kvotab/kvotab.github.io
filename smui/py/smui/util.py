"""JSON out, and small helpers every analysis module uses."""
import functools
import hashlib
import json
import math
import re
from decimal import Decimal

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
# The page's formula language (smui/js/smui-formula.js) reads a column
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


# ---- dates and times of day in the code ---------------------------------------
# The page keeps a date as a number, milliseconds since 1970, and a time of day
# as the seconds after midnight, and computes on that number; File > Export CSV
# (and the notebook's files) write them as text, 2024-01-31 and 08:30:00. Code
# that reads the CSV must turn such a column back into the number before it
# computes with it, or it computes with text.
DATE_KINDS = ('date', 'datetime')
_READ = re.compile(r'^df = pd\.read_csv\(')


def _shown_as(table, kinds):
    from . import data
    t = data.TABLES.get(table) if table is not None else None
    if not t:
        return []
    return [c for c, m in t['meta'].items() if m.get('dataType') == 'numeric' and (m.get('format') or {}).get('kind') in kinds]


def date_columns(table):
    """The table's number columns shown as dates (any modeling type)."""
    return _shown_as(table, DATE_KINDS)


def time_columns(table):
    """The table's number columns shown as times of day (any modeling type)."""
    return _shown_as(table, ('time',))


def date_line(name):
    q = json.dumps(name)
    return f'df[{q}] = (pd.to_datetime(df[{q}]) - pd.Timestamp(0)) / pd.Timedelta(milliseconds=1)   # a date: text in the CSV, milliseconds since 1970 here as in the page'


def time_line(name):
    q = json.dumps(name)
    return f'df[{q}] = pd.to_timedelta(df[{q}]).dt.total_seconds()   # a time: text in the CSV, seconds after midnight here as in the page'


def dated_code(code, columns, times=()):
    """code with, after each line that reads the table's CSV, a line turning
    each column of dates and of times it uses back into the page's number. A
    column the code parses itself (pd.to_datetime(df[...]): a time series'
    Time ID) is left to it; code that has the line already is left as it is."""
    if not isinstance(code, str) or not (columns or times) or 'pd.read_csv(' not in code:
        return code
    need = []
    for names, line, reads in ((columns, date_line, 'datetime'), (times, time_line, 'timedelta')):
        for c in names or ():
            forms = (json.dumps(c), repr(c))
            if any(f in code for f in forms) and not any(re.search(rf'pd\.to_{reads}\(\s*df\[\s*' + re.escape(f), code) for f in forms):
                need.append(line(c))
    if not need:
        return code
    out = []
    for line in code.split('\n'):
        out.append(line)
        if _READ.match(line):
            out += need
    return '\n'.join(out)


def dated_result(obj, columns, times=(), depth=0):
    """dated_code() on every snippet of a result, in place: any string that
    reads the table's CSV (under any key, in lists too, to some depth). The
    line goes in only after a line `df = pd.read_csv(...)`, so other text is
    left as it is."""
    if not (columns or times) or depth > 6:
        return obj
    if isinstance(obj, dict):
        for k, v in obj.items():
            if isinstance(v, str):
                if 'pd.read_csv(' in v:
                    obj[k] = dated_code(v, columns, times)
            elif isinstance(v, (dict, list)):
                dated_result(v, columns, times, depth + 1)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            if isinstance(v, str):
                if 'pd.read_csv(' in v:
                    obj[i] = dated_code(v, columns, times)
            elif isinstance(v, (dict, list)):
                dated_result(v, columns, times, depth + 1)
    return obj


# ---- times of day as text -------------------------------------------------------
MOST_SECONDS = 1e9   # a larger number is no time, and shown as the number it is (SM.util.fmtTime)


def is_time(table, name):
    """Whether a column holds times of day, seconds after midnight."""
    from . import data
    m = ((data.TABLES.get(table) or {}).get('meta') or {}).get(name) or {}
    return m.get('dataType') == 'numeric' and (m.get('format') or {}).get('kind') == 'time'


def time_format(values):
    """How a column of times is best shown, by its values (SM.util.timeFormat):
    hh:mm when all are whole minutes, else with the seconds, and as many
    decimals of them as the values have, three at most."""
    digits = -2
    for v in values:
        if v is None or not math.isfinite(v):
            continue
        us = round(abs(v) * 1e6)
        digits = max(digits, -2 if us % 60000000 == 0 else 0 if us % 1000000 == 0 else 1 if us % 100000 == 0 else 2 if us % 10000 == 0 else 3)
        if digits == 3:
            break
    return {'kind': 'time', 'short': True} if digits < 0 else {'kind': 'time', 'digits': digits}


def length_format(values):
    """The format of lengths of time: as times when one of them is a minute or
    longer; else None, and they stay plain numbers of seconds (0.0125)."""
    return time_format(values) if any(v is not None and abs(v) >= 60 for v in values) else None


def time_text(v):
    """A time with all its digits, as the page's CSV files and its texts have
    it (SM.util.timeText): 30600 as 08:30:00, 30600.25 as 08:30:00.25."""
    if not abs(v) < MOST_SECONDS:
        return f'{v:.15g}'
    whole, _, part = format(Decimal(repr(abs(float(v)))), 'f').partition('.')
    s, part = int(whole), part.rstrip('0')
    return f'{"-" if v < 0 else ""}{s // 3600:02d}:{s // 60 % 60:02d}:{s % 60:02d}{"." + part if part else ""}'


def show_time(v, fmt=None):
    """A time as its column's cells show it (SM.util.fmtTime); fmt is the
    column's format: 08:30 when short, else 08:30:00 with its digits."""
    if not abs(v) < MOST_SECONDS:
        return f'{v:.15g}'
    short = bool((fmt or {}).get('short'))
    d = 0 if short else max(0, min(6, int((fmt or {}).get('digits') or 0)))
    s, us = divmod(round(abs(float(v)) * 1e6), 1000000)
    text = f'{s // 3600:02d}:{s // 60 % 60:02d}' + ('' if short else f':{s % 60:02d}') + (f'.{us:06d}'[:d + 1] if d else '')
    return ('\u2212' if v < 0 and re.search('[1-9]', text) else '') + text


def show_time_stat(v, fmt=None):
    """A statistic of a column of times, such as a mean, as the report shows it
    (SM.util.fmtTimeStat): a digit finer than the column (fmt) shows its times."""
    if not abs(v) < MOST_SECONDS:
        return f'{v:.15g}'
    short, a = bool((fmt or {}).get('short')), abs(float(v))
    digits = 0 if short else int((fmt or {}).get('digits') or 0)
    x = round(float(v), min(6, max(0 if short else digits + 1, 2 - math.floor(math.log10(a)) if 0 < a < 100 else 0)))
    us = round(abs(x) * 1e6)
    if short and us % 60000000 == 0:
        return show_time(x, {'short': True})
    return show_time(x, {'digits': max(digits, len(f'{us % 1000000:06d}'.rstrip('0')) if us % 1000000 else 0)})


# What a graph's code writes times with, as lines: clock(), as the page's own
# code for a graph's axes has it (smui-axis.js CLOCK_DEF), and when().
CLOCK_CODE = [
    'def clock(s, _=None):',
    '    """A number of seconds after midnight as a time: 30600 as 08:30."""',
    '    t = round(abs(s), 6)',
    '    sec = f"{t % 60:09.6f}".rstrip("0").rstrip(".")',
    '    return f"{\'−\' if s < 0 < t else \'\'}{int(t // 3600):02d}:{int(t // 60 % 60):02d}" + ("" if sec == "00" else f":{sec}")']
CLOCK_AXIS_CODE = [
    'def clock_axis(axis):',
    '    """An axis of times: a tick at whole hours, minutes, seconds or days, as many as there is room for, written as 08:30."""',
    '    lo, hi = sorted(axis.get_view_interval())',
    '    box, inch = axis.axes.bbox, axis.axes.figure.dpi',
    '    room = max(2, box.width / inch / 0.58 if axis.axis_name == "x" else box.height / inch / 0.34)',
    '    steps = [m * 10.0 ** k for k in range(-6, 0) for m in (1, 2, 5)] + [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200]',
    '    step = next((s for s in steps + [86400 * m * 10 ** k for k in range(5) for m in (1, 2, 5)] if s * room >= hi - lo), 60)',
    '    axis.set_major_locator(plt.MultipleLocator(step))',
    '    axis.set_major_formatter(clock)']
CLOCK_LEVELS_CODE = [
    'def clock_levels(z, n=15):   # the contours the page shows of times: at round ones, the step at least (max - min)/15',
    '    lo, hi = np.nanmin(z), np.nanmax(z)',
    '    steps = [m * 10.0 ** k for k in range(-6, 0) for m in (1, 2, 5)] + [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200]',
    '    step = next(s for s in steps + [86400 * m * 10 ** k for k in range(5) for m in (1, 2, 5)] if s >= (hi - lo) / n)',
    '    return np.arange(np.ceil(lo / step), np.floor(hi / step) + 1) * step']
WHEN_CODE = [
    'def when(s, digits=0):',
    '    """A statistic of times, such as a mean, as a time: rounded, below 100 seconds to three digits."""',
    '    if 0 < abs(s) < 100:',
    '        digits = min(6, max(digits, 2 - int(np.floor(np.log10(abs(s))))))',
    '    return clock(round(float(s), digits)) if np.isfinite(s) else "."']


def when_call(value, *formats):
    """The Python that writes a statistic (value, Python too) of columns of
    times with these formats: a digit finer than they show their times."""
    return f'when({value}, {max(0 if (f or {}).get("short") else 1 + int((f or {}).get("digits") or 0) for f in formats)})'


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
