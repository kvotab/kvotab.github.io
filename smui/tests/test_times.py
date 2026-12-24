#!/usr/bin/env python3
"""Times of day in the backend: columns of seconds after midnight, which the
page shows as 08:30 (a column's display format Time), checked against:

  - texts written by hand, for what writes a time (util.py: show_time,
    show_time_stat, time_text) and what chooses a new column's format
    (time_format, length_format);
  - each other: clock and when, the functions put into the graphs' code, say
    what the report says, and clock is the page's own copy of it, line for
    line (smui-axis.js CLOCK_DEF);
  - the page's own functions (smui-util.js), run by Node on thousands of
    numbers: one text for a number, wherever it is written;
  - the report's numbers, for the code under the graphs, run with matplotlib
    on the table's CSV, in which the times are 08:30:00: the boxes and the
    conditions of the trees (Decision Tree, CART, Uplift, a forest's), a
    control chart's limits, the fit's RMSE, the interaction plots' lines,
    Mediation's diagram, the contours and the colour bars of a GAM's and of
    a support vector machine's graphs. A condition's time is read back and
    the rows on its two sides are counted.

The other graphs' times are in test_graph.py, Meta-Analysis's in
test_meta.py; the page's own functions in test-formula.js, and what the page
draws in test-ui-times.py.

    python3 smui/tests/test_times.py
"""
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile

import numpy as np
import pandas as pd

from backend import FAILED, Checks, call, table
from test_charts import run_snippet_more

from smui import data, util

check = Checks()
check('every module of the backend imports', {k: v for k, v in FAILED.items() if k not in ('manymodels', 'text')}, {})
SEP = '\n\n# ----\n'
TMP = tempfile.mkdtemp(prefix='smui-times-')
SHORT = {'kind': 'time', 'short': True}


def seconds(text):
    """A time read by hand: 08:30, 08:30:00 or −00:00:44.8 in seconds."""
    m = re.fullmatch(r'([−-]?)(\d+):(\d\d)(?::(\d\d(?:\.\d+)?))?', text)
    return None if m is None else (-1 if m[1] else 1) * (3600 * int(m[2]) + 60 * int(m[3]) + float(m[4] or 0))


# ---- what writes a time ---------------------------------------------------------------------------------------------
TENTHS = {'kind': 'time', 'digits': 1}
check('a time as its column\'s cells show it',
      [util.show_time(v, f) for v, f in ((30600, SHORT), (30600, {'kind': 'time'}), (30600.25, {'kind': 'time', 'digits': 2}), (0, SHORT), (86399, {'kind': 'time'}), (90000, SHORT), (-1800, SHORT), (-0.2, SHORT))],
      ['08:30', '08:30:00', '08:30:00.25', '00:00', '23:59:59', '25:00', '−00:30', '00:00'])
check('30599.9999999999 is 08:30, no second earlier', util.show_time(30599.9999999999, {'kind': 'time'}), '08:30:00')
check('a statistic a digit finer than the column: a mean of whole minutes to the second, of whole seconds to the tenth',
      [util.show_time_stat(v, f) for v, f in ((30612.34, SHORT), (30600.0, SHORT), (30612.34, {'kind': 'time'}), (30612.345, TENTHS))], ['08:30:12', '08:30', '08:30:12.3', '08:30:12.35'])
check('... below 100 seconds to three digits', [util.show_time_stat(v, SHORT) for v in (44.8123, 4.48123, -0.0448, 60.0)], ['00:00:44.8', '00:00:04.48', '−00:00:00.0448', '00:01'])
check('... and half way between two to the even one, as Python rounds: the mean of eight whole minutes',
      [util.show_time_stat(v, f) for v, f in ((30622.5, SHORT), (30607.5, SHORT), (-281.25, {'kind': 'time'}), (30612.375, TENTHS))], ['08:30:22', '08:30:08', '−00:04:41.2', '08:30:12.38'])
check('a number that no time can be stays a number', [util.show_time(1e12, SHORT), util.show_time_stat(math.inf, SHORT)], ['1000000000000', 'inf'])
check('a time in a CSV file: every digit, always the seconds, a plain minus sign', [util.time_text(v) for v in (30600, 30600.125, -1800, 90000)], ['08:30:00', '08:30:00.125', '-00:30:00', '25:00:00'])
check('... which pandas reads back', pd.to_timedelta([util.time_text(v) for v in (30600, 30600.125, -1800, 90000)]).total_seconds().tolist(), [30600.0, 30600.125, -1800.0, 90000.0])
check('the format of new times goes by them: whole minutes, whole seconds, decimals (three at most)',
      [util.time_format(v) for v in ([30600.0, 0.0], [30600.0, 30601.0], [30600.5], [30600.125, math.nan], [1 / 3])],
      [SHORT, {'kind': 'time', 'digits': 0}, {'kind': 'time', 'digits': 1}, {'kind': 'time', 'digits': 3}, {'kind': 'time', 'digits': 3}])
check('durations of less than a minute, every one, stay seconds; a minute among them makes times of them', [util.length_format([0.25, 40.0]), util.length_format([0.5, 90.0])], [None, {'kind': 'time', 'digits': 1}])

here = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(here, '..', 'js', 'smui-axis.js'), encoding='utf-8') as f:
    block = re.search(r'const CLOCK_DEF = \[(.*?)\];', f.read(), re.S)[1]
check('clock() is the page\'s own copy of it (smui-axis.js CLOCK_DEF)', [q.replace("\\'", "'") for q in re.findall(r"^\s*'((?:[^'\\]|\\.)*)'", block, re.M)], util.CLOCK_CODE)
ns = {'np': np}
exec('\n'.join([*util.CLOCK_CODE, '', *util.WHEN_CODE]), ns)
check('clock: whole minutes as hh:mm, else the seconds and their decimals, to the microsecond; none of a rounding error',
      [ns['clock'](v) for v in (30600, 30601, 30600.0625, -1800, 90000, 0.1 + 0.2, 30599.9999999999, -1e-9, 0)],
      ['08:30', '08:30:01', '08:30:00.0625', '−00:30', '25:00', '00:00:00.3', '08:30', '00:00', '00:00'])
some = [30612.34, 30600.0, 44.8123, -44.8123, 4.5678, 99.96, 100.4, -5085.25, 0.0, 86399.6, 30622.5, 30607.5]
check('when() in the code says what the report says', [eval(util.when_call(repr(v), SHORT), ns) for v in some], [util.show_time_stat(v, SHORT) for v in some])
check('... and a missing one as a dot', ns['when'](math.nan), '.')

# the page's own functions, on numbers of every size, and on means, which are often just half way between two digits
_UTIL_JS = '''
const fs = require('fs'), vm = require('vm');
const sb = { console };
sb.self = sb;
vm.createContext(sb);
vm.runInContext(fs.readFileSync(process.argv[2], 'utf8'), sb);
const { fmtTime, fmtTimeStat, timeText } = sb.SM.util;
process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0, 'utf8')).map(([v, f]) => [fmtTime(v, f), fmtTimeStat(v, f), timeText(v)])));
'''
if shutil.which('node'):
    r = np.random.default_rng(11)
    formats = [SHORT, *({'kind': 'time', 'digits': k} for k in range(4))]
    many = [*(60.0 * r.integers(0, 1440, k).sum() / k for k in r.integers(2, 60, 2000)), *(r.integers(-900, 900, k).sum() / k for k in r.integers(2, 60, 2000)),
            *(np.floor(r.uniform(-1e5, 1e6, 2000)) / 16), *((r.uniform(size=2000) - 0.3) * 10 ** r.uniform(-6, 9, 2000)), *(s * 10.0 ** k for k in range(-6, 9) for s in (1, -1))]
    many = [(float(v), formats[i % 5]) for i, v in enumerate(many)]
    with open(os.path.join(TMP, 'page-times.js'), 'w', encoding='utf-8') as f:
        f.write(_UTIL_JS)
    page = json.loads(subprocess.run(['node', os.path.join(TMP, 'page-times.js'), os.path.join(here, '..', 'js', 'smui-util.js')], input=json.dumps(many), capture_output=True, text=True, check=True).stdout)
    apart = lambda k, engine: [(v, f, p[k], engine(v, f)) for (v, f), p in zip(many, page) if p[k] != engine(v, f)][:5]   # noqa: E731
    check(f'the page writes {len(many)} numbers as the engine does: in cells, as statistics, in files', [len(page), apart(0, util.show_time), apart(1, util.show_time_stat), apart(2, lambda v, f: util.time_text(v))], [len(many), [], [], []])
    # (the code writes no decimal that is a zero at the end, nor the seconds of a whole minute)
    bare = [[re.sub(r'(:\d\d):00$', r'\1', re.sub(r'\.?0+$', '', p[1]) if '.' in p[1] else p[1])] for p in page]
    check('... and as the code of its graphs does', [(v, f, p[0], q) for (v, f), p in zip(many, bare) for q in [eval(util.when_call(repr(v), f), ns)] if p[0] != q][:5], [])
else:
    print('no Node here: the page\'s own functions are left out')

# ---- a table of times ---------------------------------------------------------------------------------------------------
r = np.random.default_rng(3)
n = 96
start = 60.0 * np.round(r.uniform(420, 960, n))
w = np.round(r.uniform(1, 9, n), 2)
g = np.array(['am', 'noon', 'pm'])[np.arange(n) % 3]
end = 60.0 * np.round((start * 0.7 + 3600 * w + 1800 * (g == 'pm') + 600 * r.normal(size=n) + 9000) / 60)
cols = {'start': start, 'end': end, 'w': w, 'g': g.tolist(), 'h': np.array(['p', 'q'])[(np.arange(n) // 3) % 2].tolist(), 'trt': ((np.arange(n) // 2) % 2).astype(float),
        'late': np.where(end > 57000, 'yes', 'no').tolist()}
TIMES = ('start', 'end')
tid = table({k: v if isinstance(v, list) else v.tolist() for k, v in cols.items()}, types={'trt': 'nominal'})
for c in TIMES:
    data.TABLES[tid]['meta'][c]['format'] = SHORT
frame = pd.DataFrame({k: [util.time_text(q) for q in v] if k in TIMES else v for k, v in cols.items()})
stat = lambda v: util.show_time_stat(v, SHORT)   # noqa: E731


def drawn(label, code):
    """The axes the code draws from the CSV (a failed check when it does not run)."""
    out, err = run_snippet_more(code, frame, 'Clock', TMP)
    check(f'{label}: the code runs on the CSV\'s times', err, None)
    return out['figures'][0]['axes'] if out else None


def said(ax):
    return [t['s'] for t in ax['texts']]


def on_grid(ticks):
    """Labels of a scale in times: every one a time, their steps equal."""
    at = [seconds(t) for t in ticks if t]
    return len(at) >= 3 and None not in at and len({round(b - a, 6) for a, b in zip(at, at[1:])}) == 1


# ---- the trees: means, std devs and differences as times, the cuts of a factor of times as times --------------------------
def sides(nodes, label):
    """Each cut of start, read back from its label, against the rows it parts: the node's own count."""
    rows = {'': np.ones(n, bool)}
    wrong, cuts = [], 0
    for q in nodes[1:]:
        m = re.fullmatch(r'(start|w)(>=|<=|<|>)(.*)', q['label'])
        x = {'start': start, 'w': w}.get(m[1]) if m else None
        if m is None:
            inside = np.isin(g, re.fullmatch(r'g\((.*)\)', q['label'])[1].split(', '))
        else:
            cuts += m[1] == 'start'
            cut = seconds(m[3]) if m[1] == 'start' else float(m[3])
            inside = {'>=': x >= cut, '<=': x <= cut, '<': x < cut, '>': x > cut}[m[2]]
        rows[q['path']] = rows[q['parent']] & inside
        if rows[q['path']].sum() != q['count']:
            wrong.append((q['label'], int(rows[q['path']].sum()), q['count']))
    check(f'{label}: a cut of a column of times, read as a time, parts the rows as the tree does', (cuts > 0, wrong), (True, []))


for label, fn, kw in (('Decision Tree', 'partition.fit', {}), ('CART', 'partition.cart_fit', {'seed': 3})):
    res = call(fn, table=tid, table_name='Clock', y='end', x=['start', 'w', 'g'], steps=[{'op': 'split', 'n': 5}], plot={}, **kw)
    sides(res['nodes'], label)
    P = res['fit']['plots']
    ax = drawn(f'{label}, the tree', P['head_code'] + SEP + P['tree'])
    if ax:
        T = said(ax[0])
        check(f'{label}: the boxes name their conditions as the report does', [q['label'] for q in res['nodes'] if q['label'] not in T], [])
        want = [stat(v) for q in res['nodes'] for v in (q['mean'], q['sd'])]
        got = [T[i + 1] for i, t in enumerate(T) if t in ('Mean', 'Std Dev')]
        check(f'{label}: every mean and std dev as a time, the report\'s', sorted(got), sorted(want))
        diffs = [T[i + 1] for i, t in enumerate(T) if t == 'Difference']
        kids = {q['path']: q for q in res['nodes']}
        check(f'{label}: every difference between two sides as a time', sorted(abs(seconds(t)) for t in diffs),
              sorted(abs(seconds(stat(kids[p + 'L']['mean'] - kids[p + 'R']['mean']))) for p, q in kids.items() if not q['leaf']))

res = call('uplift.fit', table=tid, table_name='Clock', y='end', treatment='trt', x=['start', 'w', 'g'], steps=[{'op': 'split', 'n': 3}], plot={})
sides(res['nodes'], 'Uplift')
ax = drawn('Uplift, the tree', res['plots']['head_code'] + SEP + res['plots']['tree'])
if ax:
    T = said(ax[0])
    check('Uplift: the means of the two treatments and their difference as times', [t for q in res['nodes'] for t in [*map(stat, q['means']), stat(q['diff'])] if t not in T], [])
res = call('uplift.fit', table=tid, table_name='Clock', y='late', treatment='trt', x=['start', 'g'], steps=[{'op': 'split', 'n': 2}], plot={})
ax = drawn('Uplift, a response of two levels, a factor of times', res['plots']['head_code'] + SEP + res['plots']['tree'])
if ax:
    T = said(ax[0])
    check('... its rates stay numbers, its cuts are times', ([t for t in T if seconds(t) is not None], [q['label'] for q in res['nodes'] if q['label'] not in T]), ([], []))
res = call('ensemble.tree', table=tid, y='end', x=['start', 'w'], kind='forest', seed=2, index=1)
cuts = [seconds(m[1]) for m in (re.fullmatch(r'start (?:<=|>) (.*)', q['text']) for q in res['lines']) if m]
check('a forest\'s tree: its cuts of a column of times as times, inside the column\'s range', (len(cuts) > 1, None in cuts, all(start.min() < c < start.max() for c in cuts if c is not None)), (True, False, True))

# ---- a control chart's limits, by hand ------------------------------------------------------------------------------------
res = call('quality.control_chart', table=tid, y='end', chart='ir', plot={}, tests=[1], table_name='Clock')
mr = np.abs(np.diff(end)).mean()
ax = drawn('Individual and moving range chart', res['plot_code'])
if ax:
    check('the individuals\' limits as times: the mean and 3/d2 mean moving ranges on its two sides', [t for t in said(ax[0]) if '=' in t],
          [f'UCL={stat(end.mean() + 3 * mr / 1.128379167)}', f'LCL={stat(end.mean() - 3 * mr / 1.128379167)}', f'Avg={stat(end.mean())}'])
    check('... the moving ranges\' too', [t for t in said(ax[1]) if t.startswith('Avg')], [f'Avg={stat(mr)}'])

# ---- Fit Model: the RMSE under Actual by Predicted, the interaction plots' lines -------------------------------------------------
res = call('fitmodel.ls', table=tid, table_name='Clock', y='end', effects=[['start'], ['w'], ['g']])
rmse = next(q['value'] for q in res['summary']['rows'] if q['stat'] == 'Root Mean Square Error')
ax = drawn('Actual by Predicted', res['plot_code']['actpred'])
if ax:
    check('Actual by Predicted: the RMSE under it as a time', ax[0]['xlabel'].split('RMSE=')[-1], stat(rmse))
res = call('fitmodel.interaction', table=tid, table_name='Clock', kind='ls', y='end', effects=[['start'], ['g'], ['start', 'g']])
ax = drawn('Interaction plots', res['plot_code'])
if ax:
    ends = [util.show_time(v, SHORT) for v in (start.min(), start.max())]
    check('Interaction plots: the lines at a factor of times\' least and greatest value are labelled with them', any(said(a) == ends for a in ax), True)

# ---- Mediation's diagram ------------------------------------------------------------------------------------------------------------
kw = dict(table=tid, table_name='Clock', y='end', treatment='trt', mediator='start', n_rep=200)
res = call('mediation.fit', **kw)
ax = drawn('Mediation, the diagram', call('mediation.plot_code', kind='diagram', plot={}, **kw)['plot_code'])
if ax:
    T = said(ax[0])
    eff = {q['effect']: q for q in res['effects']['rows']}
    ci = lambda q: f'{stat(q["lower"])} to {stat(q["upper"])}'   # noqa: E731
    me, de, te = eff['ACME (average)'], eff['ADE (average)'], eff['Total Effect']
    check('Mediation: the effects under the diagram and their intervals as times', [t for t in (f'ACME {stat(me["estimate"])}', f'95%: {ci(me)}', f'ADE {stat(de["estimate"])}  95%: {ci(de)}') if t not in T]
          + [t for t in T if t.startswith('Total effect') and not t.startswith(f'Total effect {stat(te["estimate"])} ({ci(te)}), ')], [])
    check('... the paths, of a unit of their columns, as numbers', [t for t in T if re.match(r"[abc]\u2032? = ", t) and ':' in t], [])

# ---- contours and colour bars ----------------------------------------------------------------------------------------------------------
res = call('gam.plot_code', kind='surface', plot={'first': 0, 'second': 1, 'n': 30}, table=tid, table_name='Clock', y='end', smooth=['start', 'w'], linear=[], family='normal', link='identity')
sf = call('gam.surface', table=tid, y='end', smooth=['start', 'w'], linear=[], family='normal', link='identity', first=0, second=1, n=30)
ax = drawn('Generalized additive model, a surface of two terms', res['plot_code'])
if ax:
    z = np.asarray(sf['z'])
    at = [seconds(t) for t in said(ax[0])]
    check('its contours\' labels as times, at whole hours inside the surface\'s range', (len(at) > 2, all(t is not None and t % 3600 == 0 and z.min() < t < z.max() for t in at)), (True, True))
    check('its colour bar in times', on_grid(ax[1]['yticklabels']), True)
kw = dict(table=tid, table_name='Clock', y='end', x=['start', 'w'], seed=3)
res = call('svm.fit', tune=True, points=6, **kw)
P = res['fit']['plots']
ax = drawn('Support vector machine, the tuning design', P['head_code'] + SEP + P['tuning'])
if ax:
    check('its colour bar (RASE) in times', on_grid(ax[1]['yticklabels']), True)
res = call('svm.fit', cost=2, gamma=0.4, **kw)
bd = call('svm.boundary', m=21, cost=2, gamma=0.4, **kw)
ax = drawn('Support vector machine, the prediction surface', res['fit']['plots']['head_code'] + SEP + bd['plot_code'])
if ax:
    z = np.asarray(bd['pred'], dtype=float)
    at = [seconds(t) for t in said(ax[0])]
    check('its contours\' labels as times inside the prediction\'s range', (len(at) > 2, all(t is not None and z.min() < t < z.max() for t in at)), (True, True))
    check('... and its colour bar', on_grid(ax[1]['yticklabels']), True)

sys.exit(check.done())
