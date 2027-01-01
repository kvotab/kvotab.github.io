"""JSON out, and small helpers every analysis module uses."""
import base64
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
    if isinstance(obj, Rows):
        return obj.plain()
    return str(obj)


def to_json(obj):
    return json.dumps(clean(obj), allow_nan=False)


class Rows:
    """The rows of a result, kept as their columns: arrays of one length, NaN
    where a number is missing. The page gets them as a list of rows; of more
    than LISTED, whose JSON would take it seconds to read, as the bytes of
    each column in base64, with its type ('f8' numbers, 'u2' or 'u4' whole
    numbers of zero or more), or None where every value is missing.
    SM.report.rowsOf (smui-report.js) reads both."""
    LISTED = 5000

    def __init__(self, columns):
        self.columns = {k: np.asarray(v) for k, v in columns.items()}

    def __len__(self):
        return len(next(iter(self.columns.values())))

    def plain(self):
        if len(self) <= self.LISTED:
            return [dict(zip(self.columns, row)) for row in zip(*(clean(v) for v in self.columns.values()))]
        out = {}
        for key, v in self.columns.items():
            whole = v.dtype.kind in 'iu'
            v = v.astype(('<u2' if v.max() < 65536 else '<u4') if whole else '<f8')
            out[key] = None if not whole and np.isnan(v).all() else [v.dtype.str[1:], base64.b64encode(v).decode('ascii')]
        return {'packed': len(self), 'columns': out}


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


def alike(d, *of):
    """The differences d of numbers `of`, and the decimals they are rounded to:
    to the twelfth after the leading digit of the greatest number. Of decimal
    numbers, 1.3 - 1.2 and 1.2 - 1.1 are the same difference; in the computer
    the two differ in their last digits, and a test on ranks misses the tie."""
    most = max((float(np.max(np.abs(v), initial=0.0)) for v in of), default=0.0)
    if not 1e-280 < most < 1e280:
        return d, None
    k = 12 - math.floor(math.log10(most))
    return np.round(d, k), k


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


def _formula_time(us):
    """A time or a length of time, in millionths of a second, in formula text: Time HMS(8, 30)."""
    a = abs(us)
    parts = [a // 3_600_000_000, a // 60_000_000 % 60, a % 60_000_000 / 1e6]
    parts = [('-' if us < 0 and p else '') + f'{p:.6f}'.rstrip('0').rstrip('.') for p in parts]
    while len(parts) > 1 and parts[-1] == '0':
        parts.pop()
    return f'Time HMS({", ".join(parts)})'


def formula_value(table, name, v):
    """A value of a column in formula text: a number, a text in quotes, a
    time of day as Time HMS(8, 30), a date as Date DMY(31, 12, 2025), with
    + Time HMS( ) for its time of day (as the page's SM.formula.literal)."""
    from datetime import date, timedelta
    from . import data
    if data.meta(table, name).get('dataType') != 'numeric':
        return formula_str(v.item() if hasattr(v, 'item') else v)
    text = formula_num(v)
    if text == '.':
        return text
    x = float(v)
    if is_time(table, name) and round(abs(x) * 1e6) / 1e6 == abs(x):
        return _formula_time(round(x * 1e6))
    if is_date(table, name) and x.is_integer() and -59011459200000 <= x < 253402300800000:      # the years 100 to 9999
        day, ms = divmod(int(x), DAY)
        d = date(1970, 1, 1) + timedelta(days=day)
        return f'Date DMY({d.day}, {d.month}, {d.year})' + (f' + {_formula_time(ms * 1000)}' if ms else '')
    return text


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


def date_line(name, frame='df'):
    """(ISO8601: some of a column's dates may have a time of day, or parts of a second, and others not.)"""
    c = f'{frame}[{json.dumps(name)}]'
    return f'{c} = ((pd.to_datetime({c}, format="ISO8601") - pd.Timestamp("1970-01-01")) / pd.Timedelta(milliseconds=1)).round()   # a date: text in the CSV, milliseconds since 1970 here as in the page'


def time_line(name, frame='df'):
    c = f'{frame}[{json.dumps(name)}]'
    return f'{c} = pd.to_timedelta({c}).dt.total_seconds()   # a time: text in the CSV, seconds after midnight here as in the page'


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
            forms = (json.dumps(c), repr(c), json.dumps(json.dumps(c))[1:-1])      # (the last: in a formula, itself a string of the code)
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


# ---- dates as text, and in a model -----------------------------------------------
DAY = 86400000             # milliseconds
_SPANS = {'day': (DAY, 'day', 'days'), 'h': (3600000, 'h', 'h'), 'min': (60000, 'min', 'min'), 's': (1000, 's', 's')}      # SM.util.SPAN_UNITS
_FIRST_DATE, _PAST_DATES = -62135596800000, 253402300800000      # the years 1 to 9999: what lies outside them is no date, and written as the number it is


def is_date(table, name):
    """Whether a column holds dates, milliseconds since 1970."""
    from . import data
    m = ((data.TABLES.get(table) or {}).get('meta') or {}).get(name) or {}
    return m.get('dataType') == 'numeric' and (m.get('format') or {}).get('kind') in DATE_KINDS


def unit_of(table, name):
    """What a model divides a regressor by: DAY for a column of dates, else 1.
    A date is a number of milliseconds, near 1.7e12; beside the intercept's
    column of ones every solver loses its digits on it, or calls the design
    singular. In days since 1970 it is a number like any other, and its
    estimates are per day."""
    return DAY if is_date(table, name) else 1


def units_of(table, names):
    """unit_of for each of several columns, an array; None without a date among them."""
    u = np.array([unit_of(table, c) for c in names], dtype=float)
    return u if (u != 1).any() else None


def per_unit(unit):
    """units_of as the text that divides the columns' array in the code shown."""
    return '' if unit is None else f' / {unit.astype(int).tolist()}'


def digits_for(most, apart):
    """How many significant digits tell numbers as large as most apart that differ by apart at the most, where the usual six or seven do
    not (seconds since 1970, metres north of the equator); 0 where they do. SM.util.digitsFor."""
    most, apart = abs(float(most)), float(apart)
    if not (0 < apart < math.inf and 0 < most < math.inf):
        return 0
    far, whole = math.log10(most / apart), math.floor(math.log10(most)) + 1
    return min(15, max(whole, math.ceil(far) + 5)) if far > (1 if whole > 9 else 3) else 0


def ends_of(table, name):
    """The smallest and the largest number of a column (SM.util.boundsOf); None without any."""
    from . import data
    try:
        v = np.asarray(data.raw(table, name), dtype=float)
    except (KeyError, TypeError, ValueError):
        return None
    v = v[np.isfinite(v)]
    return (float(v.min()), float(v.max())) if v.size else None


def column_digits(table, name):
    """digits_for the values of a column of plain numbers."""
    ends = ends_of(table, name)
    return digits_for(max(map(abs, ends)), ends[1] - ends[0]) if ends else 0


def equation_digits(sig, more, table, *names):
    """With how many digits the coefficients of these columns, and the intercept, stand in an equation for it to give what the fit does: sig,
    or more where a column lies far from zero beside what is between its values. Its term and the intercept then nearly cancel.
    SM.util.equationDigits."""
    out = sig
    for lo, hi in filter(None, (ends_of(table, n) for n in names)):
        if hi > lo:
            out = max(out, math.ceil(math.log10(max(abs(lo), abs(hi)) / (hi - lo))) + more)
    return min(15, out)


def number_text(v, sig=7, far=False):
    """A number as the report writes it (SM.util.fmt); far: all its digits in exponent form too."""
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return '.'
    v = float(v)
    if math.isinf(v):
        return '\u221e' if v > 0 else '\u2212\u221e'
    a = abs(v)
    if v.is_integer() and a < 1e15:
        s = str(int(v))
    elif a >= 10.0 ** max(9, sig) or a < 1e-4:
        m, e = f'{v:.{(sig if far else max(1, min(sig, 5))) - 1}e}'.split('e')
        s = f'{m.rstrip("0").rstrip(".") if far else m}e{int(e)}'
    else:
        s = f'{v:.{max(0, sig - 1 - math.floor(math.log10(a)))}f}' if sig > math.floor(math.log10(a)) else f'{float(f"{v:.{sig - 1}e}"):.0f}'
        s = s.rstrip('0').rstrip('.') if '.' in s else s
    return s.replace('-', '\u2212', 1) if s.startswith('-') else s


def show_date(v, fmt=None):
    """A date as its column's cells show it (SM.util.formatDate); fmt is the
    column's format: 2024-03-01, or 2024-03-01 14:30:00 with its time."""
    if not _FIRST_DATE <= v < _PAST_DATES:
        return number_text(v)
    days, ms = divmod(math.floor(v + 0.5), DAY)
    y, m, d = (np.datetime64(0, 'D') + np.timedelta64(int(days), 'D')).astype(str).split('-')
    text, s = f'{y}-{m}-{d}', int(ms) // 1000
    return f'{text} {s // 3600:02d}:{s // 60 % 60:02d}:{s % 60:02d}' if (fmt or {}).get('kind') == 'datetime' else text


def date_text(v, fmt=None):
    """A date with all that it has, as the page's CSV files and its texts have
    it (SM.util.dateText): as its column's cells show it, with a time that
    they leave out, to the millisecond."""
    if not _FIRST_DATE <= v < _PAST_DATES:
        return str(int(v)) if math.isfinite(v) and v == int(v) and abs(v) < 1e21 else repr(float(v))
    at = math.floor(v + 0.5)
    return show_date(at, {'kind': 'datetime'} if at % DAY else fmt) + (f'.{at % 1000:03d}' if at % 1000 else '')


def show_date_stat(v, fmt=None):
    """A date among a report's numbers, such as a mean (SM.util.fmtDateStat):
    finer than its column (fmt) shows its dates, 2024-03-01 12:00. Of one
    outside the years 1 to 9999 that is all that is said."""
    if not math.isfinite(v):
        return number_text(v)
    dated = (fmt or {}).get('kind') != 'datetime'
    step = 60000 if dated else 1000
    x = step * round(v / step)
    if not (_FIRST_DATE <= v and x < _PAST_DATES):
        return '< 0001-01-01' if v < 0 else '> 9999-12-31'
    text = show_date(x, {'kind': 'date'} if dated and x % DAY == 0 else {'kind': 'datetime'})
    return text[:16] if dated else text


def span_unit(table, name):
    """The unit in which the lengths of time in a column of dates are given
    (SM.dates.spanOf): days, and for one of dates and times by what lies
    between its first and its last value."""
    from . import data
    if (data.meta(table, name).get('format') or {}).get('kind') != 'datetime':
        return 'day'
    v = finite(data.raw(table, name))
    r = float(v.max() - v.min()) if len(v) else math.nan
    return 'day' if not r < 3 * DAY else 'h' if r >= 3 * 3600000 else 'min' if r >= 3 * 60000 else 's'


def show_span(v, unit='day'):
    """A length of time, of so many milliseconds (SM.util.fmtSpan): 12.35 days."""
    size, one, many = _SPANS[unit]
    n = number_text(float(f'{v / size:.12g}') if math.isfinite(v) else v, 5)
    return f'{n} {one if n in ("1", "\u22121") else many}'


def density_unit(table, name):
    """What the densities over a column's values are by, and the title of
    their axis (SM.report.densityIn): over dates by the day, or by the unit
    that the column's lengths of time have, which is so many milliseconds;
    over any other column by 1."""
    if not is_date(table, name):
        return 1, 'Density'
    size, one, _many = _SPANS[span_unit(table, name)]
    return size, f'Density (per {one})'


def _months(step):
    """How many calendar months a step of dates has ('M3'), 0 for a number of
    milliseconds (SM.dates.monthsIn)."""
    m = re.fullmatch(r'M([1-9]\d*)', step) if isinstance(step, str) else None
    return int(m.group(1)) if m else 0


def step_text(step):
    """A step of dates or of lengths of time as the page writes it
    (SM.dates.stepText): 7 days, 6 h, 3 months, 1 year."""
    m = _months(step)
    if m:
        n, unit = (m // 12, 'year') if m % 12 == 0 else (m, 'month')
        return f'{n} {unit}{"" if n == 1 else "s"}'
    size, one, many = _SPANS[next((u for u, s in _SPANS.items() if step % s[0] == 0), 's')]
    n = number_text(step / size)
    return f'{n} {one if n == "1" else many}'


def bin_lines(b, x=None, note=''):
    """The Python of the page's bins of a histogram (SM.report.niceBins), as
    lines (SM.report.binsOf(b).py): nb of them, their width size and their
    middles mids, and with x, the Python of the values, k: each value's bin.
    Calendar months have their edges, and a width each."""
    step, start = b.get('step'), float(b['start'])
    n = len(b['edges']) - 1 if b.get('edges') else int(b.get('nb') or max(1, round((float(b['end']) - start) / float(b['size']))))
    if b.get('edges'):
        day = lambda v: show_date(v, {'kind': 'date'})  # noqa: E731
        return [f'edges = pd.date_range("{day(b["edges"][0])}", "{day(b["edges"][-1])}", freq="{_months(step)}MS")   # the page\'s bins, calendar months: {step_text(step)} each{note}',
                'edges = ((edges - pd.Timestamp(0)) / pd.Timedelta(milliseconds=1)).to_numpy()   # as the page has them', 'size, nb = np.diff(edges), len(edges) - 1',
                *([f'k = np.clip(np.searchsorted(edges, {x}, side="right") - 1, 0, nb - 1)   # each value\'s bin'] if x else []), 'mids = (edges[:-1] + edges[1:]) / 2']
    says = 'the page\'s bins'
    if step is not None and start > 1e9:
        says += f': {step_text(step)} from {show_date(start, {"kind": "datetime" if start % DAY else "date"})}, in milliseconds'
    return [f'start, size, nb = {lit(start)}, {lit(b["size"])}, {n}   # {says}{note}',
            *([f'k = np.clip(np.floor(({x} - start) / size + 1e-9), 0, nb - 1).astype(int)   # each value\'s bin, as the page counts'] if x else []),
            'mids = start + (np.arange(nb) + 0.5) * size']


def shown(table, name, stat=True, apart=False):
    """How a number in the units of a column is written in a text, as a
    function of it: a time or a date (stat: a statistic, such as a mean),
    or with apart a length of time, such as a standard deviation. None for
    a column of plain numbers."""
    from . import data
    fmt = (((data.TABLES.get(table) or {}).get('meta') or {}).get(name) or {}).get('format')
    if is_time(table, name):
        return lambda v: (show_time_stat if stat or apart else show_time)(v, fmt)
    if is_date(table, name):
        if apart:
            unit = span_unit(table, name)
            return lambda v: show_span(v, unit)
        return lambda v: (show_date_stat if stat else show_date)(v, fmt)
    return None


def in_units(table, name, apart=False, sig=6):
    """The same for any column: a plain number has sig significant digits, or as many as tell the column's values apart."""
    show = shown(table, name, apart=apart)
    if show:
        return show
    d = (0 if apart else column_digits(table, name)) or sig
    return lambda v: f'{v:.{d}g}'


# What code writes dates and lengths of time with, as lines: day() and span().
DAY_CODE = [
    'def day(ms):',
    '    """A number of milliseconds since 1970 as a date: 2024-03-01, or 2024-03-01 14:30."""',
    '    if not np.isfinite(ms):',
    '        return "."',
    '    t = str(np.datetime64(round(ms / 60000), "m")).replace("T", " ")',
    '    return t[:-6] if t.endswith(" 00:00") else t']


def stat_code(table, name, apart=False):
    """How code writes a statistic in the units of a column: (the lines that
    define what it calls, a function that turns the Python of a value into the
    Python of its text), as times or dates, or with apart lengths of time.
    ([], None) for a column of plain numbers."""
    from . import data
    if is_time(table, name):
        fmt = data.meta(table, name).get('format')
        return CLOCK_CODE + [''] + WHEN_CODE, lambda value: when_call(value, fmt)
    if is_date(table, name):
        if not apart:
            return DAY_CODE, lambda value: f'day({value})'
        size, _one, many = _SPANS[span_unit(table, name)]
        return [f'span = lambda ms: f"{{ms / {size}:.5g}} {many}".replace("-", "\u2212")   # a length of time, of so many milliseconds'], lambda value: f'span({value})'
    return [], None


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
# The same for dates (it needs import matplotlib.dates as mdates), and for the lengths of time between them.
DATE_AXIS_CODE = [
    'def date_axis(axis, ticks=None):',
    '    """An axis of dates, which it has as milliseconds since 1970: ticks at round dates, or at those given, written as matplotlib writes dates."""',
    '    lo, hi = sorted(axis.get_view_interval())',
    '    box, inch = axis.axes.bbox, axis.axes.figure.dpi',
    '    room = box.width / inch / 0.55 if axis.axis_name == "x" else box.height / inch / 0.3',
    '    for most in range(max(3, int(room)), 99):   # as many as there is room for, but two at least',
    '        at = mdates.AutoDateLocator(minticks=3, maxticks=most)',
    '        at.set_axis(axis)',
    f'        days = {DAY} * at.tick_values(*mdates.num2date([lo / {DAY}, hi / {DAY}]))',
    '        if np.sum((days >= lo) & (days <= hi)) > 1:',
    '            break',
    '    ticks = np.array([t for t in (days if ticks is None else ticks) if lo <= t <= hi])',
    '    texts = mdates.ConciseDateFormatter(at)',
    f'    axis.set_ticks(ticks, texts.format_ticks(ticks / {DAY}) if len(ticks) else [])',
    '    axis.get_major_formatter().set_offset_string(texts.get_offset())']
SPAN_AXIS_CODE = [
    'def span_axis(axis, size, unit):',
    '    """An axis of lengths of time, in milliseconds: ticks at round numbers of a unit that has so many (size), written as 12 days."""',
    '    lo, hi = sorted(axis.get_view_interval())',
    '    box, inch = axis.axes.bbox, axis.axes.figure.dpi',
    '    room = max(2, int(box.width / inch / 0.7 if axis.axis_name == "x" else box.height / inch / 0.3))',
    '    ticks = [size * t for t in plt.MaxNLocator(min(7, room), steps=[1, 2, 5, 10]).tick_values(lo / size, hi / size) if lo <= size * t <= hi]',
    '    axis.set_ticks(ticks, [f"{t / size:g} {unit}".replace("-", "−") for t in ticks])']
CLOCK_LEVELS_CODE = [
    'def clock_levels(z, n=15):   # the contours the page shows of times: at round ones, the step at least (max - min)/15',
    '    lo, hi = np.nanmin(z), np.nanmax(z)',
    '    steps = [m * 10.0 ** k for k in range(-6, 0) for m in (1, 2, 5)] + [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200]',
    '    step = next(s for s in steps + [86400 * m * 10 ** k for k in range(5) for m in (1, 2, 5)] if s >= (hi - lo) / n)',
    '    return np.arange(np.ceil(lo / step), np.floor(hi / step) + 1) * step']


def date_levels_code(table, name):
    """The same for the values of a column of dates: date_levels(z), equally
    apart, as SM.dates.bins has them for a map's contours."""
    from . import data
    days = 'day * d for d in (1, 2, 7, 14, 28, 91, 182, 364, 728, 1820, 3640)'
    fine = (data.meta(table, name).get('format') or {}).get('kind') == 'datetime'
    steps = f'[{days}]' if not fine else f'[1000 * s for s in (1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200)] + [{days}]'
    return ['def date_levels(z, n=15):   # the contours the page shows of dates, milliseconds since 1970: at round ones, about (max - min)/10 apart',
            f'    lo, hi, day = np.nanmin(z), np.nanmax(z), {DAY}',
            f'    steps = {steps}',
            '    step = min(steps, key=lambda s: abs(np.log(s * 0.7 * n / (hi - lo))))',
            '    first = 946771200000 if step > day else 0   # weeks begin on a Sunday',
            '    return first + step * np.arange(np.ceil((lo - first) / step), np.floor((hi - first) / step) + 1)']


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
        return str(int(f)) if f.is_integer() else f'{f:.{10 if abs(f) < 1e9 else 15}g}'
    return str(v)


def level_text(table, name, v):
    """A level of a column in a report's names: a date or a time as the cells
    of its column show it, else the value as level_label writes it."""
    show = shown(table, name, stat=False)
    try:
        return show(float(v)) if show and math.isfinite(float(v)) else level_label(v)
    except (TypeError, ValueError):
        return level_label(v)


def _time_code(fmt):
    """The code's function that writes a time as the cells of a column with
    this format do (show_time): its name and its lines."""
    if fmt.get('short'):
        return 'hh_mm', ['def hh_mm(v):   # a time, in seconds after midnight, as the page shows it',
                         '    m = round(abs(v) * 1e6) // 60_000_000',
                         '    return ("\\u2212" if v < 0 and m else "") + f"{m // 60:02d}:{m % 60:02d}"']
    d = max(0, min(6, int(fmt.get('digits') or 0)))
    name = 'hh_mm_ss' + (f'_{d}' if d else '')
    return name, [f'def {name}(v):   # a time, in seconds after midnight, as the page shows it',
                  *([f'    n = round(abs(v) * 1e6) // {10 ** (6 - d)}', f'    s, part = divmod(n, {10 ** d})'] if d else ['    n = s = round(abs(v) * 1e6) // 1_000_000']),
                  '    return ("\\u2212" if v < 0 and n else "") + f"{s // 3600:02d}:{s // 60 % 60:02d}:{s % 60:02d}' + (f'.{{part:0{d}d}}' if d else '') + '"']


def level_fn(table, name, plain='label'):
    """The name of the code's function (level_lines) that writes a value of
    the column as its cells show it; plain for a column of plain values."""
    from . import data
    if is_time(table, name):
        return _time_code(data.meta(table, name)['format'])[0]
    return data.meta(table, name)['format']['kind'] if is_date(table, name) else plain


def level_index(table, name):
    """The end of a table that the code prints whose index is the column's levels: .rename(index=date), so that it says
    dates and times as the page does (by level_lines' functions); '' for a column of plain values."""
    return f'.rename(index={level_fn(table, name)})' if name and (is_date(table, name) or is_time(table, name)) else ''


def level_lines(table, names):
    """The code's functions that write a value as the page's cells do, for the
    columns of dates and times among names (numbers in the code: milliseconds
    since 1970, seconds after midnight): date(v), datetime(v), or hh_mm(v)
    and its like."""
    from . import data
    L, names = [], [n for n in dict.fromkeys(names) if n]
    kinds = {level_fn(table, n) for n in names if is_date(table, n)}
    if 'date' in kinds:
        L += ['def date(v):   # a date as the page shows it', '    return pd.Timestamp(v, unit="ms").strftime("%Y-%m-%d")']
    if 'datetime' in kinds:
        L += ['def datetime(v):   # a date and time as the page shows them', '    return pd.Timestamp(v, unit="ms").strftime("%Y-%m-%d %H:%M:%S")']
    times = dict(_time_code(data.meta(table, n)['format']) for n in names if is_time(table, n))
    return L + [ln for lines in times.values() for ln in lines]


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
        say = shown(table, w['column'], stat=False)   # (a date or a time as its cells show it)
        text = w['value'] if isinstance(w['value'], str) else say(float(w['value'])) if say else lit(w['value'])
        # (a comment of one line: a name or level with a line break would end it and start code)
        L.append(f'df = df[df[{json.dumps(w["column"])}] == {lit(w["value"])}]   # only the rows where {one_line(w["column"])} is {one_line(text)}')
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


def smoothing_spline(x, y, w, lam):
    """The cubic smoothing spline f that makes sum w (y - f(x))**2 + lam * integral f''(x)**2 dx least, as scipy's
    make_smoothing_spline finds it, for any number of rows. Rows of the same x, but for rounding, count as one. The
    spline's values g at the points and its second derivatives c there are found together, from w g + lam Q c = w y
    and Q'g = R c (Green and Silverman 1994, 2.3); scipy finds the coefficients of B-splines, whose rounding errors
    grow with the points' nearness: with tens of thousands of points its curve can be off by a standard deviation of y."""
    from scipy.interpolate import PPoly
    from scipy.linalg import solve_banded
    u, i = np.unique(np.asarray(x, float), return_inverse=True)
    u0, size = u[0], u[-1] - u[0]
    new = np.append(True, np.diff(u) > 1e-9 * size)
    t, i = (u[new] - u0) / size, (np.cumsum(new) - 1)[i]
    v, m = np.bincount(i, w), np.average(y, weights=w)
    z, lam, v = np.bincount(i, w * (y - m)) / v, lam / size ** 3 / v.mean(), v / v.mean()
    n, h = len(t), np.diff(t)
    r, a = 1 / h, np.zeros((7, 2 * n))                    # the unknowns are g0, c0, g1, c1, ...: three diagonals on each side
    a[3, ::2], j = v, 2 * np.arange(1, n - 1)             # j: g of the inner points
    a[0, j + 1], a[2, j + 1], a[4, j + 1] = lam * r[:-1], -lam * (r[:-1] + r[1:]), lam * r[1:]
    a[6, j - 2], a[4, j], a[2, j + 2] = r[:-1], -(r[:-1] + r[1:]), r[1:]
    a[5, j - 1], a[3, j + 1], a[1, j + 3] = -h[:-1] / 6, -(h[:-1] + h[1:]) / 3, -h[1:] / 6
    a[3, [1, -1]] = 1                                     # no second derivative at the ends
    g, c = solve_banded((3, 3), a, np.column_stack([v * z, np.zeros(n)]).ravel()).reshape(n, 2).T
    f = PPoly([np.diff(c) / 6 / h, c[:-1] / 2, np.diff(g) / h - h * (2 * c[:-1] + c[1:]) / 6, g[:-1] + m], t)
    return lambda q: f((np.asarray(q, float) - u0) / size)


def enough_weight(w, groups=1):
    """The weights of a variance count as numbers of rows, whose sum less one
    (for the variance within groups, less their number) divides it: an error
    that says so where nothing or less is left."""
    s = float(np.sum(w))
    if not s > groups:
        raise ValueError(f'the weights add up to {s:.6g}, but they count as numbers of rows and a variance {"" if groups == 1 else f"within {groups} groups "}'
                         f'needs more than {groups}: give weights that add up to about the number of rows')


def lowess_units(x, y):
    """What statsmodels' lowess has to be told of x and y in, (x0, y0, size) for (x - x0) / size and y - y0, or None where it takes
    them as they are: it holds a spread of x under about a millionth for none, and numbers far from zero lose digits."""
    x0, y0, size, tall = float(np.min(x)), float(np.mean(y)), float(np.ptp(x)), float(np.ptp(y))
    far = abs(x0) > 1e6 * size or abs(y0) > 1e6 * tall > 0
    return (x0, y0, size) if size > 0 and (far or size < 1e-2) else None


def plain_spline(x, y, w, lam, at, fit, tol):
    """Whether scipy's make_smoothing_spline gives the values fit of smoothing_spline at the points at too, to tol times
    the range of y: a report's code then calls it."""
    from scipy.interpolate import make_smoothing_spline
    u, i = np.unique(x, return_inverse=True)
    if len(u) > 1000:
        return False
    v = np.bincount(i, w)
    try:
        own = make_smoothing_spline(u, np.bincount(i, w * y) / v, w=v, lam=lam)(at)
    except (ValueError, np.linalg.LinAlgError):
        return False
    return bool(np.max(np.abs(own - fit)) <= tol * np.ptp(y))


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
