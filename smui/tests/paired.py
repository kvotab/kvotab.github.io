"""The same data in two forms: a result of the backend and the codes shown with
it may depend on the form only through its unit. Used by test_dates.py (the
same dates as days since 1970 in a plain column, and as milliseconds in a
column with a date format) and by test_units.py (a plain column, and the same
column in another unit or far from zero).

    from paired import Pair
    pair = Pair(check, columns, units={'y': (86400000.0, 0.0)}, kinds={'y': 'date'})
    pair('fitmodel.ls', y='y', effects=[['x']])

A column that is a date in both tables (the Time ID of a series, whose steps
and periods come from its calendar) is named in both={'t': 'date'}, its
values in milliseconds.

A pair calls the function on both tables, walks the two results side by side
and asks of every number one of these:

    the same            a p-value, an R², a count, an estimate per day
    times the unit      a length of time, a standard deviation; its powers (a
                        variance, a slope over x) and those of two units (a
                        slope of one over the other, a covariance)
    times the unit,     a place in the column: a mean, a prediction, a limit
    from its zero
    plus m ln(unit)     a log-likelihood, an AIC (a restricted likelihood has
                        the logarithms of two units)

A list of numbers must have one of them throughout. Texts are not compared:
what they say is for the tests of each platform. Then every code shown with
the result is run on both tables' CSV files (the dates as text in them, as
the page exports them), and the numbers its variables hold and the marks its
graphs draw are compared in the same way.
"""
import contextlib
import io
import math
import os
import re
import tempfile
import warnings

import numpy as np
import pandas as pd

from backend import call, table

from smui import data, timeseries, util

CODE = re.compile(r'(^|_)code$|^script$')
SEP = '\n\n# ----\n'                # what the page puts between the head of a graph's code and its own part (smui-predict.js)
POWERS = (0, 1, -1, 2, -2, 0.5, -0.5, 3, -3, 4, -4)
# what no unit changes in the same way, or what is no number of the data
LEAVE = re.compile(r'(^|\.)(seed|[a-z0-9_]*code|script|plots|plot_frag|fit_head|notes|seconds|elapsed|gradient|iterations|iter|nit|nfev|niter|n_iter|cond(ition)?(_number)?|text|tried)(\.|\[|$)')


def formatted(columns, kinds=None, types=None, levels=None):
    """backend.table with display formats: kinds {name: 'date', 'datetime' or 'time'}."""
    tid = table(columns, types=types, levels=levels)
    for name, kind in (kinds or {}).items():
        data.TABLES[tid]['meta'][name]['format'] = {'kind': kind}
    return tid


def csv_of(columns, kinds=None):
    """The table as File > Export CSV writes it: dates and times as text."""
    out = {}
    for name, vals in columns.items():
        kind = (kinds or {}).get(name)
        say = (lambda v: util.time_text(v)) if kind == 'time' else (lambda v, k=kind: util.date_text(v, {'kind': k}))
        out[name] = [None if v is None or v != v else say(v) for v in vals] if kind else vals
    return pd.DataFrame(out)


def numbers(v):
    """v as an array of floats, or None where it is none."""
    if isinstance(v, (bool, str, bytes)) or v is None:
        return None
    if isinstance(v, (int, float, np.floating, np.integer)):
        return np.array([float(v)])
    if isinstance(v, (pd.DataFrame, pd.Series, pd.Index)):
        v = v.to_numpy() if not isinstance(v, pd.DataFrame) else v.select_dtypes('number').to_numpy()
    if isinstance(v, (list, tuple)):
        if not v or not all(isinstance(q, (int, float, np.floating, np.integer)) or q is None for q in v) or any(isinstance(q, bool) for q in v):
            return None
        v = np.array([math.nan if q is None else float(q) for q in v])
    if isinstance(v, np.ndarray) and v.dtype.kind in 'fiu':
        return v.astype(float).ravel()
    return None


class Units:
    """What may lie between a number of the first form and the same one of the
    second: units is [(size, zero), ...], a pair for each column turned."""

    def __init__(self, units):
        sizes = sorted({float(s) for s, _ in units})
        self.places = sorted({(float(s), float(z)) for s, z in units} | {(-float(s), -float(z)) for s, z in units if z})
        fs = {1.0}
        for i, s in enumerate(sizes):
            fs |= {s ** q for q in POWERS}
            for t in sizes[i + 1:]:
                fs |= {s ** p * t ** q for p in (-4, -3, -2, -1, 1, 2, 3, 4) for q in (-4, -3, -2, -1, 1, 2, 3, 4)} | {s ** p * t ** q for p in (-0.5, 0.5) for q in (-0.5, 0.5)}
        self.factors = sorted(fs, key=lambda f: abs(math.log(f)))
        self.logs = [math.log(s) for s in sizes if s != 1]
        self.two_logs = [(a, 0.0) for a in self.logs] + [(a, m * b) for a in self.logs for b in self.logs if a != b for m in (-4, -3, -2, -1, -0.5, 0.5, 1, 2, 3, 4)] + \
            [(a + b, 0.0) for a in self.logs for b in self.logs if a < b]                              # (a likelihood of points in two columns)

    def fits(self, a, b, tol, tiny=1e-9):
        """What takes the numbers a to b: a text, or None where nothing does.
        Numbers all below tiny in a are rounding noise (a sum of residuals)
        where they are as small in b, in its unit."""
        ok = np.isfinite(a) & np.isfinite(b)
        if not np.array_equal(np.isnan(a), np.isnan(b)):
            return None
        same = (a == b) | (np.isnan(a) & np.isnan(b))
        if same.all():
            return 'the same'
        if not (ok | same).all():
            return None
        x, y = a[ok], b[ok]
        top = float(np.max(np.abs(x)))
        for f in self.factors:
            if np.all(np.abs(y - f * x) <= tol * f * top):
                return f'x {f:g}'
        for s, z in self.places:
            if np.all(np.abs(y - (z + s * x)) <= tol * np.maximum(np.abs(y), abs(s) * top) + 1e-14 * abs(z)):
                return 'a place'
        near = max(tol * top, 1e-6)
        if np.ptp(y - x) <= near:
            for ln, also in self.two_logs:
                m = round(2 * (float(np.mean(y - x)) - also) / ln) / 2
                if 0 < abs(m) <= 2e4 and np.all(np.abs(y - x - m * ln - also) <= near):
                    return 'plus m ln(unit)'
        if top <= tiny and np.max(np.abs(y)) <= tiny * max(self.factors):
            return 'noise'
        return None


def walk(a, b, units, tol, path='', tiny=1e-9, leave=None):
    """The paths at which two results differ by more than the units: [(path, a, b), ...]."""
    if LEAVE.search(path) or (leave and re.search(leave, path)):
        return []
    if path.endswith(('.delta', '.weight')) and a is not None and b is not None and abs(a - b) <= 1e3 * tol:
        return []                     # differences of two likelihoods, as exact as these are
    if isinstance(a, dict) and isinstance(b, dict):
        out = [(f'{path}.{k}', 'there' if k in a else None, 'there' if k in b else None) for k in sorted(set(a) ^ set(b), key=str)]
        for k in a:
            if k in b:
                out += walk(a[k], b[k], units, tol, f'{path}.{k}' if path else str(k), tiny, leave)
        return out
    x, y = numbers(a), numbers(b)
    if x is not None and y is not None:
        if len(x) != len(y):
            return [(path, f'{len(x)} numbers', f'{len(y)} numbers')]
        if len(x) and units.fits(x, y, tol, tiny) is None and not (len(x) <= 12 and all(units.fits(x[i:i + 1], y[i:i + 1], tol, tiny) for i in range(len(x)))):
            i = int(np.nanargmax(np.abs(x))) if np.isfinite(x).any() else 0
            return [(path, a if len(x) < 4 else [f'{len(x)} numbers, the largest', float(x[i])], b if len(x) < 4 else float(y[i]))]
        return []
    if isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)):
        if len(a) != len(b):
            return [(path, f'{len(a)} of them', f'{len(b)} of them')]
        return [p for i, (u, v) in enumerate(zip(a, b)) for p in walk(u, v, units, tol, f'{path}[{i}]', tiny, leave)]
    if (x is None) != (y is None) and not (isinstance(a, str) or isinstance(b, str)):
        return [(path, a, b)]
    return []


def codes_of(res, path='', inside=False, head=None):
    """Every shown code in a result: {path: code}. A graph's code is one text, or
    a recipe (timeseries.assemble; every display option on), or it goes on
    from the head_code beside it (a tree's contributions, a network's diagram:
    from that of the report's other graphs)."""
    out = {}
    if isinstance(res, dict):
        if isinstance(res.get('head_code'), str):
            return {p: (c if c.startswith(res['head_code'][:200]) else res['head_code'] + SEP + c)
                    for k, v in res.items() if k not in ('head_code', 'lib', 'select') for p, c in codes_of(v, f'{path}.{k}' if path else str(k), True).items()}
        head = head or head_of(res)
        for k, v in res.items():
            p = f'{path}.{k}' if path else str(k)
            if k == 'contributions' and isinstance(v, dict) and head:
                out[f'{p}.plot_code'] = head + SEP + v['plot_code']
            elif k == 'diagram_code' and isinstance(v, str) and head:
                out[p] = head + SEP + v
            else:
                out.update(codes_of(v, p, inside or bool(CODE.search(str(k))), head))
    elif isinstance(res, str):
        if inside and '\n' in res:
            out[path] = res
    elif isinstance(res, list):
        if inside and res and all(isinstance(v, str) or (isinstance(v, dict) and ('set' in v or 'lines' in v)) for v in res) and any(isinstance(v, str) for v in res):
            out[path] = timeseries.assemble(res, EVERY, (560, 380), '#2f6690')
        else:
            for i, v in enumerate(res):
                out.update(codes_of(v, f'{path}[{i}]', inside, head))
    return out


class _Every(dict):
    """Display options that are all on."""

    def get(self, key, default=None):
        return True


EVERY = _Every(all=True)


def head_of(res):
    """The head that the codes of a result's own graphs go on from."""
    for v in (res, res.get('fit')):
        if isinstance(v, dict) and isinstance((v.get('plots') or {}).get('head_code') if isinstance(v.get('plots'), dict) else None, str):
            return v['plots']['head_code']
    return None


def marks():
    """The marks of the figures a code has drawn, as numbers: every line, scatter, bar, area and image of every axes."""
    import matplotlib.pyplot as plt
    out = {}
    for f in plt.get_fignums():
        for i, ax in enumerate(plt.figure(f).axes):
            at = f'figure {f} axes {i}'
            for j, ln in enumerate(ax.lines):
                for what, v in (('x', ln.get_xdata(orig=False)), ('y', ln.get_ydata(orig=False))):
                    out[f'{at} line {j} {what}'] = np.asarray(v, dtype=float)
            for j, c in enumerate(ax.collections):
                pts = np.asarray(c.get_offsets(), dtype=float) if len(c.get_offsets()) > 1 else np.concatenate([p.vertices for p in c.get_paths()] or [np.zeros((0, 2))])
                if len(pts):
                    out[f'{at} marks {j} x'], out[f'{at} marks {j} y'] = pts[:, 0], pts[:, 1]
            bars = [(p.get_x(), p.get_y(), p.get_width(), p.get_height()) for p in ax.patches if hasattr(p, 'get_width') and hasattr(p, 'get_x')]
            if bars:
                for what, v in zip(('left', 'foot', 'width', 'height'), np.asarray(bars, dtype=float).T):
                    out[f'{at} bars {what}'] = v
    return out


def run(code, frame, name='data', before=None):
    """A code run beside the table's CSV: (its variables' numbers, its marks), or
    the error as text. before: a code that is run first, for one that goes on
    from it."""
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    plt.close('all')
    show, plt.show = plt.show, lambda *a, **k: None
    ns, here = {'__name__': '__main__'}, os.getcwd()
    with tempfile.TemporaryDirectory(prefix='smui-paired-') as tmp:
        frame.to_csv(os.path.join(tmp, f'{name}.csv'), index=False)
        os.chdir(tmp)
        try:
            with contextlib.redirect_stdout(io.StringIO()), warnings.catch_warnings():
                warnings.simplefilter('ignore')
                if before:
                    exec(compile(before, 'before', 'exec'), ns)   # noqa: S102 (the page's own code)
                    plt.close('all')
                exec(compile(code, 'code', 'exec'), ns)   # noqa: S102
                drawn = marks()
        except Exception as e:   # reported as a failed check
            return f'{type(e).__name__}: {e}'
        finally:
            os.chdir(here)
            plt.show = show
            plt.close('all')
    held = {}
    for k, v in ns.items():
        if k.startswith('_'):
            continue
        if isinstance(v, pd.DataFrame):      # (a column has one unit, a table many)
            held.update({f'{k}[{c}]': numbers(v[c]) for c in v.columns if v[c].dtype.kind in 'fiu'} if v.columns.is_unique else {})
        elif isinstance(v, np.ndarray) and v.ndim == 2 and v.dtype.kind in 'fiu' and v.shape[1] <= 40:
            held.update({f'{k}[:, {j}]': v[:, j].astype(float) for j in range(v.shape[1])})
        else:
            held[k] = numbers(v)
    return {k: v for k, v in held.items() if v is not None and np.isfinite(v).any()}, drawn


def part_of(todo, argv):
    """The cases asked for on the command line: 1of4, or those whose function and label hold a text; all of them without."""
    if not argv:
        return todo
    m = re.fullmatch(r'(\d+)of(\d+)', argv[0])
    return todo[int(m[1]) - 1::int(m[2])] if m else [c for c in todo if any(a in f'{c[0]} {c[1]}' for a in argv)]


class Pair:
    """Two tables of the same data, and the calls to compare on them."""

    def __init__(self, check, columns, units, kinds=None, types=None, levels=None, tol=1e-6, both=None):
        self.check, self.columns, self.tol = check, columns, tol
        both, kinds = both or {}, {**(both or {}), **kinds} if kinds else (both or None)
        self.turned = {k: (np.asarray(v, dtype=float) * units[k][0] + units[k][1] if k in units else v) for k, v in columns.items()}
        if kinds:
            self.turned = {k: (np.round(v) if (kinds.get(k) or '').startswith('date') else v) for k, v in self.turned.items()}
        self.a = formatted(columns, both, types, levels)
        kinds_ = both, kinds or {}
        self.dated = [([k for k, v in q.items() if v != 'time'], [k for k, v in q.items() if v == 'time']) for q in kinds_]
        lv = {k: ([float(np.round(q * units[k][0] + units[k][1])) if kinds else q * units[k][0] + units[k][1] for q in v] if k in units else v) for k, v in (levels or {}).items()}
        self.b = formatted(self.turned, kinds, types, lv)
        self.units, self.sizes = Units(list(units.values())), units
        self.csv = csv_of(columns, both), csv_of(self.turned, kinds)

    def run(self, cases, argv=()):
        """The cases of paired_cases.py, or the part of them that argv asks for."""
        at = lambda c, v: v * self.sizes[c][0] + self.sizes[c][1] if c in self.sizes else v   # noqa: E731
        by = lambda c, v: v * self.sizes[c][0] if c in self.sizes else v   # noqa: E731
        both = [(*a, b[2]) for a, b in zip(cases(), cases(at, by))]
        for fn, label, kw, options, other in part_of(both, argv):
            try:
                self(fn, label, other, **options, **kw)
            except Exception as e:   # reported as a failed check
                self.check(f'{fn} {label}: no error', f'{type(e).__name__}: {e}'[:400], None)

    def __call__(self, fn, label=None, b=None, leave=None, tol=None, tiny=1e-9, codes=True, vars_leave=None, code_tol=None, after=None, **kw):
        """Compare fn on both tables. b: what the second call has instead (an
        argument in the column's own unit); leave: paths not to compare;
        tiny: the size below which a number is rounding noise; codes: run the
        codes too (True, False or a pattern of their paths); vars_leave:
        variables of theirs not to compare; after: a pattern of the codes that
        go on from the report's own."""
        say, tol = f'{fn}{" " + label if label else ""}', tol or self.tol
        one, two = call(fn, table=self.a, **kw), call(fn, table=self.b, **{**kw, **(b or {})})
        if one.get('error') or two.get('error'):
            return self.check(f'{say}: both have a result', [one.get('error'), two.get('error')], [None, None])
        off = walk(one, two, self.units, tol, tiny=tiny, leave=leave)
        good = self.check(f'{say}: the same in both, but for the unit', [(p, x, y) for p, x, y in off][:6], [])
        if not codes:
            return good
        A, B = ({p: util.dated_code(c, *q) for p, c in codes_of(r).items()} for r, q in zip((one, two), self.dated))   # (a recipe gets its line on dates here, as on the page)
        bad = [f'{p} is in one only' for p in sorted(set(A) ^ set(B))]
        for p in A:
            if p not in B or (codes is not True and not re.search(codes, p)):
                continue
            on = after and re.search(after, p)
            u, v = run(A[p], self.csv[0], before=A['code'] if on else None), run(B[p], self.csv[1], before=B['code'] if on else None)
            if isinstance(u, str) or isinstance(v, str):
                bad.append([p, u if isinstance(u, str) else None, v if isinstance(v, str) else None])
                continue
            for kind, x, y in (('variable', u[0], v[0]), ('graph', u[1], v[1])):
                for q in x:
                    if q in y and not (kind == 'variable' and (q in ('df', 'd', 'at', 'ticks', 'size', 'span', 'unit') or (vars_leave and re.search(vars_leave, q)))):
                        if walk(x[q].tolist(), y[q].tolist(), self.units, code_tol or max(tol, 1e-5), tiny=tiny):
                            i = int(np.nanargmax(np.abs(x[q])))
                            bad.append([p, f'{kind} {q}', len(x[q]), float(x[q][i]), float(y[q][i]) if i < len(y[q]) else None])
        return self.check(f'{say}: its codes run on both files and give the same, but for the unit ({len(A)})', bad[:5], []) and good
