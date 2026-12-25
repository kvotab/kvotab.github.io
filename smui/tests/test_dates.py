#!/usr/bin/env python3
"""Dates in the backend: columns of milliseconds since 1970 (UTC), which the
page shows as 2024-03-01 or 2024-03-01 08:30:00 (a column's display format),
checked against:

  - texts written by hand, for what writes a date, a length of time, a step
    of the calendar and a date in a formula (util.py);
  - the page's own functions (smui-util.js, smui-dates.js, smui-formula.js),
    run by Node on thousands of numbers: one text for a number, wherever it
    is written, and the same bins;
  - the dates themselves, read back from the table's CSV file by the line
    that the codes shown have for it;
  - matplotlib, for the axes that the graphs' codes draw;
  - the same table with its dates as plain days since 1970 (paired.py): what
    every platform gives (paired_cases.py) is the same in both but for the
    unit, a mean moved with the dates, a standard deviation multiplied, a
    p-value as it was; and so is what each code shown computes and draws,
    run on the table's CSV file, where the dates are text.

What the page makes of these numbers, a mean written as a date and a standard
deviation as a length of time, is in test-ui-dates.py; Graph Maker's codes over
dates are in test_graph.py, a time series' in test_timeseries.py.

    python3 smui/tests/test_dates.py                       all of it
    python3 smui/tests/test_dates.py 1of4                  the pairs in four parts
    python3 smui/tests/test_dates.py fitmodel.ls survival  the pairs of these
"""
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile

import numpy as np
import pandas as pd

import paired_cases as PC
from backend import Checks, table
from paired import Pair, formatted

from smui import data, util

check = Checks()
here = os.path.dirname(os.path.abspath(__file__))
TMP = tempfile.mkdtemp(prefix='smui-dates-')
DAY, HOUR, MINUTE = 86400000, 3600000, 60000
DATE, WHEN = {'kind': 'date'}, {'kind': 'datetime'}


def ms(text):
    """A date as a number, by pandas."""
    return int((pd.Timestamp(text) - pd.Timestamp('1970-01-01')) // pd.Timedelta(milliseconds=1))


def one(kind, *values):
    """A table of a single column of dates, d."""
    return formatted({'d': [float(v) for v in values]}, {'d': kind})


def texts():
    march = ms('2024-03-01')
    check('a date as its column\'s cells show it, with its time where the column has one',
          [util.show_date(v, f) for v, f in ((march, DATE), (march + 8.5 * HOUR, DATE), (march + 8.5 * HOUR, WHEN), (march, WHEN), (0, DATE), (ms('2024-02-29'), DATE))],
          ['2024-03-01', '2024-03-01', '2024-03-01 08:30:00', '2024-03-01 00:00:00', '1970-01-01', '2024-02-29'])
    check('... before 1970, and in the years 1 and 9999', [util.show_date(v, WHEN) for v in (-1, ms('1899-12-30'), -62135596800000, 253402300799999)],
          ['1969-12-31 23:59:59', '1899-12-30 00:00:00', '0001-01-01 00:00:00', '9999-12-31 23:59:59'])
    check('... and beyond them the number it is', [util.show_date(v, DATE) for v in (-62135596800001, 253402300800000)], ['−62135596800001', '253402300800000'])
    check('a statistic of dates, such as a mean: to the minute, a whole day without a time', [util.show_date_stat(v, DATE) for v in (march + DAY / 2, march, march + 20000, march + DAY - 20000, march + 61000)],
          ['2024-03-01 12:00', '2024-03-01', '2024-03-01', '2024-03-02', '2024-03-01 00:01'])
    check('... of dates and times to the second', [util.show_date_stat(v, WHEN) for v in (march + 30600499, march + 30600500.5, march)], ['2024-03-01 08:30:00', '2024-03-01 08:30:01', '2024-03-01 00:00:00'])
    check('... outside the years 1 to 9999 only that', [util.show_date_stat(v, DATE) for v in (-1e15, 1e15, math.nan, math.inf)], ['< 0001-01-01', '> 9999-12-31', '.', '∞'])
    several = (march, march + 8.5 * HOUR, march + 8.5 * HOUR + 125, -1, ms('1600-01-01'), ms('9999-12-31'))
    check('a date in a CSV file: all that it has, and no more', [util.date_text(v, DATE) for v in several],
          ['2024-03-01', '2024-03-01 08:30:00', '2024-03-01 08:30:00.125', '1969-12-31 23:59:59.999', '1600-01-01', '9999-12-31'])
    check('... a column of dates and times has the time of midnight too', util.date_text(march, WHEN), '2024-03-01 00:00:00')
    check('a length of time in days, hours, minutes or seconds',
          [util.show_span(*q) for q in ((12.345 * DAY, 'day'), (DAY, 'day'), (0, 'day'), (-DAY, 'day'), (36 * HOUR, 'day'), (36 * HOUR, 'h'), (90000, 'min'), (1500, 's'), (1e12, 'day'), (0.001234567 * DAY, 'day'))],
          ['12.345 days', '1 day', '0 days', '−1 day', '1.5 days', '36 h', '1.5 min', '1.5 s', '11574 days', '0.0012346 days'])
    check('their unit goes by the column: days for dates; for dates and times by what lies between the first and the last',
          [util.span_unit(t, 'd') for t in (one('date', march, march + DAY), one('datetime', march, march + 3 * DAY), one('datetime', march, march + 3 * DAY - 1), one('datetime', march, march + 3 * HOUR - 1), one('datetime', march, march + 3 * MINUTE - 1))],
          ['day', 'day', 'h', 'min', 's'])
    check('a density over dates is by the day, over dates and times by the unit of their lengths, over other numbers by 1',
          [util.density_unit(t, 'd') for t in (one('date', march, march + 9 * DAY), one('datetime', march, march + DAY), table({'d': [1.0, 2.0]}))], [(DAY, 'Density (per day)'), (HOUR, 'Density (per h)'), (1, 'Density')])
    check('a step of dates in words', [util.step_text(v) for v in (7 * DAY, DAY, 6 * HOUR, 30 * MINUTE, 15000, 'M1', 'M3', 'M12', 'M24', 'M18')],
          ['7 days', '1 day', '6 h', '30 min', '15 s', '1 month', '3 months', '1 year', '2 years', '18 months'])
    check('a date in a formula', [util.formula_value(one(k, v), 'd', v) for k, v in (('date', ms('2025-12-31')), ('datetime', march + 8.5 * HOUR), ('datetime', march + 30600125), ('date', march + 0.5), ('date', ms('0099-12-31')))],
          ['Date DMY(31, 12, 2025)', 'Date DMY(1, 3, 2024) + Time HMS(8, 30)', 'Date DMY(1, 3, 2024) + Time HMS(8, 30, 0.125)', repr(march + 0.5), repr(float(ms('0099-12-31')))])
    # the functions that the codes write dates with
    ns = {'np': np, 'pd': pd}
    lines, say = util.stat_code(one('date', march, march + DAY), 'd')
    exec('\n'.join(lines), ns)
    check('day() in a code: a date, with its time where it has one', [eval(say(repr(float(v))), ns) for v in (march, march + 14.5 * HOUR, -DAY)] + [ns['day'](math.nan)], ['2024-03-01', '2024-03-01 14:30', '1969-12-31', '.'])
    lines, say = util.stat_code(one('datetime', march, march + DAY), 'd', apart=True)
    exec('\n'.join(lines), ns)
    check('span() in a code: a length of time in the column\'s unit', [eval(say(repr(float(v))), ns) for v in (36 * HOUR, -90 * MINUTE)], ['36 h', '−1.5 h'])
    exec('\n'.join(util.level_lines(one('date', march), ['d']) + util.level_lines(one('datetime', march), ['d'])), ns)
    check('date() and datetime() in a code: a level as the cells show it', [ns['date'](float(march)), ns['datetime'](march + 8.5 * HOUR)], ['2024-03-01', '2024-03-01 08:30:00'])
    check('... which is what the report names it', [util.level_text(one(k, march), 'd', float(march)) for k in ('date', 'datetime')], ['2024-03-01', '2024-03-01 00:00:00'])


PAGE = '''
const fs = require('fs'), vm = require('vm'), path = require('path');
const js = process.argv[2], sb = { console, TextEncoder, TextDecoder, setTimeout, clearTimeout };
sb.self = sb; sb.window = sb;
vm.createContext(sb);
for (const f of ['smui-util.js', 'smui-dates.js', 'smui-table.js', 'smui-formula.js']) vm.runInContext(fs.readFileSync(path.join(js, f), 'utf8'), sb, { filename: f });
const { SM } = sb, U = SM.util, D = SM.dates, q = JSON.parse(fs.readFileSync(0, 'utf8'));
const column = (kind, values) => ({ dataType: 'numeric', isNumeric: true, format: { kind }, values });
const out = {
  dates: q.dates.map(([v, kind]) => [U.formatDate(v, kind), U.dateText(v, kind), U.fmtAs(v, { kind }, { stat: true }), SM.formula.literal(column(kind, [v]), v)]),
  spans: q.spans.map(([v, unit]) => U.fmtSpan(v, { unit })),
  units: q.units.map((v) => D.spanOf(column('datetime', v)).unit),
  steps: q.steps.map((s) => D.stepText(s)),
  bins: q.bins.map(([lo, hi, k, kind]) => D.bins(lo, hi, k, { kind })),
};
process.stdout.write(JSON.stringify(out));
'''


def page():
    """The page's own functions beside these: the same text of every number."""
    if not shutil.which('node'):
        return print('no Node here: the page\'s own functions are left out')
    r = np.random.default_rng(4)
    k = 3000
    dates = np.concatenate([np.floor(r.uniform(ms('1900-01-01'), ms('2100-01-01'), k)), DAY * np.floor(r.uniform(-30000, 60000, k)), np.floor(r.uniform(ms('0001-01-01'), ms('9999-12-31'), k)),
                            ms('2024-03-01') + r.uniform(-1, 1, k) * 10 ** r.uniform(0, 10, k), [0, -1, 1, 0.5, -0.5, -62135596800000, -62135596800001, 253402300799999, 253402300800000, 1e15, -1e15]])
    q = {'dates': [(float(v), ('date', 'datetime')[i % 2]) for i, v in enumerate(dates)],
         'spans': [(float(s * v), u) for v in 10 ** r.uniform(-3, 13, 2000) for s in (1, -1) for u in ('day', 'h', 'min', 's')] + [(float(n * DAY), 'day') for n in range(-5, 6)],
         'units': [[0.0, float(v)] for v in (*(10 ** r.uniform(2, 10, 200)), 3 * DAY, 3 * DAY - 1, 3 * HOUR, 3 * HOUR - 1, 3 * MINUTE, 3 * MINUTE - 1)],
         'steps': [int(v) for v in (1000, 15000, MINUTE, 90 * MINUTE, HOUR, 6 * HOUR, DAY, 7 * DAY, 364 * DAY)] + [f'M{m}' for m in (1, 2, 3, 6, 12, 18, 24, 1200)],
         'bins': [(float(a), float(a + w), int(n), kind) for a, w, n, kind in zip(np.floor(r.uniform(-1e12, 2e12, 400)), np.floor(10 ** r.uniform(3, 12, 400)), r.integers(3, 40, 400), ['date', 'datetime'] * 200)]}
    q['bins'] = [(DAY * (a // DAY), DAY * (b // DAY + 1), n, kind) if kind == 'date' else (a, b, n, kind) for a, b, n, kind in q['bins']]
    with open(os.path.join(TMP, 'page.js'), 'w', encoding='utf-8') as f:
        f.write(PAGE)
    run = subprocess.run(['node', os.path.join(TMP, 'page.js'), os.path.join(here, '..', 'js')], input=json.dumps(q), capture_output=True, text=True)
    if run.returncode:
        return check('the page\'s functions run in Node', run.stderr[-600:], '')
    p = json.loads(run.stdout)
    unlike = lambda rows, k_, fn: [(v, *more, said if k_ is None else said[k_], got) for (v, *more), said in rows if (got := fn(v, *more)) != (said if k_ is None else said[k_])][:5]   # noqa: E731
    D = list(zip(q['dates'], p['dates']))
    check(f'the page writes {len(D)} dates as the engine does: in cells, in files, as statistics, in formulas',
          [unlike(D, 0, lambda v, kind: util.show_date(v, {'kind': kind})), unlike(D, 1, lambda v, kind: util.date_text(v, {'kind': kind})), unlike(D, 2, lambda v, kind: util.show_date_stat(v, {'kind': kind}))], [[], [], []])
    tid = {kind: one(kind, 0) for kind in ('date', 'datetime')}
    whole = [(a, b) for a, b in D if a[0] == math.floor(a[0])]
    check(f'... and in formulas (the {len(whole)} whole milliseconds)', unlike(whole, 3, lambda v, kind: util.formula_value(tid[kind], 'd', v).removesuffix('.0')), [])
    check(f'... {len(q["spans"])} lengths of time', unlike(list(zip(q['spans'], p['spans'])), None, lambda v, u: util.show_span(v, u)), [])
    check('... their unit by the column', p['units'], [util.span_unit(one('datetime', *v), 'd') for v in q['units']])
    check('... and the steps of the calendar', p['steps'], [util.step_text(s) for s in q['steps']])
    # the bins of the page's histograms, and the same made by the code's lines
    off = []
    for (lo, hi, _n, kind), b in zip(q['bins'], p['bins']):
        x = np.floor(r.uniform(lo, hi, 60))
        ns = {'np': np, 'pd': pd, 'x': x}
        exec('\n'.join(util.bin_lines(b, 'x')), ns)
        edges = np.array(b['edges'], dtype=float) if b.get('edges') else b['start'] + b['size'] * np.arange(ns['nb'] + 1)
        inside = bool(edges[0] <= lo and edges[-1] >= hi)
        where = np.clip(np.searchsorted(edges, x, side='right') - 1, 0, ns['nb'] - 1)
        if not inside or len(ns['mids']) != len(edges) - 1 or not np.allclose(ns['mids'], (edges[:-1] + edges[1:]) / 2, rtol=0, atol=1) or (ns['k'] != where).any():
            off.append((lo, hi, kind, b))
    check(f'the bins of {len(q["bins"])} histograms hold every date, and the code\'s lines make the same ones and count the same', off[:3], [])


def codes():
    """The line that turns a column of the CSV back into numbers, and the axes' functions."""
    march = ms('2024-03-01')
    vals = [march, march + 8.5 * HOUR, march + 8.5 * HOUR + 125, math.nan, ms('1600-01-01'), ms('9999-12-31'), -1, -62135596800000]
    path = os.path.join(TMP, 'dates.csv')
    pd.DataFrame({'the "day"': [None if v != v else util.date_text(v, DATE) for v in vals], 'n': range(len(vals))}).to_csv(path, index=False)
    code = util.dated_code('df = pd.read_csv(PATH)\nx = df["the \\"day\\""]', ['the "day"', 'elsewhere'])
    ns = {'pd': pd, 'PATH': path}
    exec(code, ns)
    check('dates of every form in one column (a day, with a time, with thousandths, missing, before 1677, after 2262) come back from the CSV as they were',
          [None if v != v else v for v in ns['x'].tolist()], [None if v != v else float(v) for v in vals])
    check('... by one line, after the one that reads the file, for the columns the code uses', [len(code.split('\n')), 'elsewhere' in code, util.dated_code(code, ['the "day"']) == code], [3, False, True])
    own = 'df = pd.read_csv("t.csv")\ndf["d"] = pd.to_datetime(df["d"], format="ISO8601")'
    check('a column that the code reads as dates itself is left to it, and a text that reads no file as it is', [util.dated_code(own, ['d']) == own, util.dated_code('x = df["d"]', ['d'])], [True, 'x = df["d"]'])

    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.dates as mdates
    import matplotlib.pyplot as plt
    ns = {'np': np, 'plt': plt, 'mdates': mdates}
    exec('\n'.join([*util.DATE_AXIS_CODE, '', *util.SPAN_AXIS_CODE]), ns)
    bad, r = [], np.random.default_rng(8)
    for lo, wide, size in zip(r.uniform(-2e12, 3e12, 60), 10 ** r.uniform(4, 13, 60), r.uniform(1.5, 8, 60)):
        for letter in 'xy':
            fig, ax = plt.subplots(figsize=(size, size), layout='constrained')
            axis = ax.xaxis if letter == 'x' else ax.yaxis
            (ax.set_xlim if letter == 'x' else ax.set_ylim)(lo, lo + wide)
            ns['date_axis'](axis)
            t = np.asarray(axis.get_ticklocs())
            says = [q.get_text() for q in axis.get_ticklabels()]
            step = np.diff(t)
            # round dates: whole steps of a second, minute, hour or day, or the first of a month; the least step is the unit all are multiples of
            unit = next((u for u in (DAY, HOUR, MINUTE, 1000, 1) if len(step) and step.min() >= u), 1)
            if len(t) < 2 or t.min() < lo or t.max() > lo + wide or len(says) != len(t) or not all(says) or (np.abs(t / unit - np.round(t / unit)) > 1e-6).any():
                bad.append((letter, lo, wide, size, len(t), says[:3]))
            plt.close(fig)
    check('date_axis in the codes: at least two ticks, inside the axis, each at a round date and with a text', bad[:3], [])
    fig, ax = plt.subplots(figsize=(4, 3))
    ax.set_xlim(ms('2024-01-01'), ms('2024-07-01'))
    ns['date_axis'](ax.xaxis)
    check('... from January to July every other month, the first of January as its year', ([q.get_text() for q in ax.get_xticklabels()], ax.get_xticks().tolist()), (['2024', 'Mar', 'May', 'Jul'], [float(ms(f'2024-{m}-01')) for m in ('01', '03', '05', '07')]))
    ns['date_axis'](ax.xaxis, [ms('2024-02-10'), ms('2024-05-10'), ms('2025-01-01')])
    check('... at ticks of one\'s own those inside', ax.get_xticks().tolist(), [ms('2024-02-10'), ms('2024-05-10')])
    ax.set_ylim(-3 * DAY, 12 * DAY)
    ns['span_axis'](ax.yaxis, DAY, 'days')
    check('span_axis: lengths of time at round numbers of their unit', [q.get_text() for q in ax.get_yticklabels()], ['0 days', '5 days', '10 days'])
    plt.close('all')


def pairs(argv):
    """Every platform over the same table as days and as dates."""
    cols = PC.columns()
    units = {c: (float(DAY), float(cols['x'].min() * DAY) if c == 'since' else 0.0) for c in PC.DAYS}
    kinds = {c: 'datetime' if c in PC.WHENS else 'date' for c in PC.DAYS if c not in PC.LENGTHS}
    Pair(check, cols, units, kinds, both=PC.CALENDAR).run(PC.cases, argv)


args = sys.argv[1:]
if not args:
    texts()
    page()
    codes()
pairs(args)
shutil.rmtree(TMP, ignore_errors=True)
sys.exit(check.done())
