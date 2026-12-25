#!/usr/bin/env python3
"""smui.html in a real browser: dates in the reports.

A column of dates holds milliseconds since 1970, and its reports say dates: a
mean, a quantile, a limit, a prediction as a date (2024-09-20 04:19), a standard
deviation, a standard error, a range, a slope as a length of time (123.92 days).
Here that is followed on a table of ninety orders, each with the day it was
ordered, the day it was due, its price, and the moment it was sent, and every
number is compared with the same one worked out below from the table with
Python's standard library alone.

Distribution: moments, quantiles, bars of whole calendar months, what is not
offered for dates, the questions that take a date and a length of time, a fitted
normal distribution, saved columns. Fit Y by X: a line, its hover labels and
saved columns, group means, a report's table made into a data table; Axis
Settings, with one end left open too; the matplotlib code under a graph, run in
the page's own Python. Fit Model with its profiler, a tree and the formula of
its predictions, a forest's predictions for another table. Make Binning Column
by calendar months. Forecasts, survival times, the circle of the year, contours
that do not depend on the unit of an axis. The dark theme and a phone.

Every platform on such tables, looking only for raw numbers that should be
dates, is in test-ui-dates-all.py; the engine's part in test_dates.py.

Start a server on the repository root and headless Chrome (the recipe is in
README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT, then

    python3 smui/tests/test-ui-dates.py [distribution fits models others looks]

With SMUI_SHOTS=<folder> it saves screenshots. Exit status 0 when every check
passes.
"""
import asyncio
import datetime
import importlib.util
import json
import math
import os
import random
import re
import statistics
import sys

from cdp import BASE, Checks, Hand, open_page, wait_engine
from test_charts import GRAPHS_JS

# the page's helpers (__report, __rows, __do, ...) are those of the suite of times of day
_spec = importlib.util.spec_from_file_location('test_ui_times', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'test-ui-times.py'))
times = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(times)

SHOTS = os.environ.get('SMUI_SHOTS')
check = Checks()
times.check = check             # (its js() reports an exception as a failed check: of this suite)
js, drawn_by_code = times.js, times.drawn_by_code

DAY = 86400000
EPOCH = datetime.datetime(1970, 1, 1)
MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
T975 = {86: 1.98793420623902, 88: 1.9872898648311692}       # the 97.5 % quantiles of Student's t


def ms(text):
    return round((datetime.datetime.fromisoformat(text) - EPOCH) / datetime.timedelta(milliseconds=1))


def day_of(v):
    return EPOCH + datetime.timedelta(milliseconds=v)


def when(v, step=60000):
    """A date among the statistics of a column of dates: to the minute, at midnight the day alone; of dates with a time of day (step 1000) to the second."""
    d = day_of(step * round(v / step))
    return d.strftime('%Y-%m-%d %H:%M:%S') if step == 1000 else d.strftime('%Y-%m-%d %H:%M').removesuffix(' 00:00')


def span(v, size=DAY, unit='days'):
    """A length of time: five digits, in days."""
    return f'{v / size:.5g} {unit}'.replace('-', '−')


# ---- the orders ----------------------------------------------------------------------------------------------------
R, N = random.Random(20261225), 90
ordered = [ms('2024-01-15') + DAY * R.randrange(0, 420) for _ in range(N)]
price = [round(R.uniform(5, 95), 2) for _ in range(N)]
due = [None if i == 11 else o + DAY * max(1, round(10 + 0.3 * p + 6 * (i % 3) + R.gauss(0, 4))) for i, (o, p) in enumerate(zip(ordered, price))]
sent = [ms('2025-03-03T06:00') + 60000 * R.randrange(0, 2800) for _ in range(N)]
size = ['abc'[i % 3] for i in range(N)]
week = [ms('2023-01-02') + 7 * DAY * i for i in range(N)]
COLUMNS = [dict(name='ordered', values=ordered, format=dict(kind='date')), dict(name='due', values=due, format=dict(kind='date')), dict(name='price', values=price),
           dict(name='sent', values=sent, format=dict(kind='datetime')), dict(name='size', values=size, dataType='character'), dict(name='week', values=week, format=dict(kind='date'))]
MAKE = f"""(() => {{ const t = new SM.Table({{ name: 'Orders', columns: {json.dumps(COLUMNS)}.map((c) => ({{ ...c, values: c.values.map((v) => (v == null ? NaN : v)) }})) }}); SM.app.addTable(t); window.TRIPS = t; return t.nrows; }})()"""

rows = [i for i in range(N) if due[i] is not None]
ys, xs = [due[i] for i in rows], [ordered[i] for i in rows]
n, mean, sd = len(ys), statistics.fmean(ys), statistics.stdev(ys)
se = sd / math.sqrt(n)


def solve(A, b):
    """The solution of A x = b, by Gaussian elimination."""
    M = [list(map(float, row)) + [float(v)] for row, v in zip(A, b)]
    for i in range(len(M)):
        p = max(range(i, len(M)), key=lambda r: abs(M[r][i]))
        M[i], M[p] = M[p], M[i]
        for r in range(len(M)):
            if r != i:
                f = M[r][i] / M[i][i]
                M[r] = [a - f * c for a, c in zip(M[r], M[i])]
    return [row[-1] / row[i] for i, row in enumerate(M)]


def least_squares(X, y):
    return solve([[sum(r[i] * r[j] for r in X) for j in range(len(X[0]))] for i in range(len(X[0]))], [sum(r[i] * v for r, v in zip(X, y)) for i in range(len(X[0]))])


def at_months(ticks, every=None):
    """Whether the ticks of an axis stand at the first days of calendar months, and say so; the months between two of them."""
    at = [day_of(v) for v, _ in ticks]
    ok = all(d.day == 1 and (d.hour, d.minute, d.second, d.microsecond) == (0, 0, 0, 0) and t == f'{MONTH_NAMES[d.month - 1]} {d.year}' for d, (_, t) in zip(at, ticks))
    gaps = {12 * (b.year - a.year) + b.month - a.month for a, b in zip(at, at[1:])}
    return ok and len(gaps) == 1, next(iter(gaps), None)


def said(rows):
    return {q[0]: q[1] for t in rows or [] for q in t if len(q) == 2}


async def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        await asyncio.sleep(0.25)
        await page.shot(os.path.join(SHOTS, name))


# ---- Distribution -----------------------------------------------------------------------------------------------------
async def the_distribution(page, hand):
    ev = page.ev
    check('Distribution of a column of dates', await ev("__report('distribution', { y: ['due'] })"), [])
    r = said(await ev("__rows('Summary Statistics')"))
    check('its mean and the limits of the mean are dates, to the minute', [r.get(k) for k in ('Mean', 'Upper 95% Mean', 'Lower 95% Mean')], [when(mean), when(mean + T975[88] * se), when(mean - T975[88] * se)])
    check('... its standard deviation and the error of the mean lengths of time, in days', [r.get(k) for k in ('Std Dev', 'Std Err Mean', 'N')], [span(sd), span(se), str(n)])
    q = {x[0].rstrip('%'): x[-1] for x in (await ev("__rows('Quantiles')") or [[]])[0]}
    check('... its quantiles dates', [q.get('100.0'), q.get('50.0'), q.get('0.0')], [when(max(ys)), when(statistics.median(ys)), when(min(ys))])
    r = await js(page, r"""
      const p = R.plots[0]; await __until(() => p.drawn); const H = p.box._fullData.find((t) => t.type === 'bar' && [].concat(t.y || []).length > 3), side = H.orientation === 'h';
      const at = Array.from(side ? H.y : H.x), count = Array.from(side ? H.x : H.y), w = [].concat(Array.from(H.width || []));
      return [__ticks(p, side ? 'yaxis' : 'xaxis'), __over(p, side ? 'yaxis' : 'xaxis'), at.map((v, i) => [v - w[i] / 2, v + w[i] / 2, count[i]])];""", 'the histogram')
    if r:
        check('the histogram\'s axis: ticks at the first days of months, by their names, none over another', [at_months(r[0])[0], len(r[0]) >= 3, r[1]], [True, True, False])
        edges = [day_of(a) for a, _, _ in r[2]] + [day_of(r[2][-1][1])]
        steps = {12 * (b.year - a.year) + b.month - a.month for a, b in zip(edges, edges[1:])}
        check('... its bars are whole calendar months, each as many as the others', [all((d.day, d.hour, d.minute) == (1, 0, 0) for d in edges), len(steps)], [True, 1])
        check('... and hold what lies in them', [c for _, _, c in r[2]], [sum(a <= y < b for y in ys) for a, b, _ in r[2]])
    await shot(page, 'dates-01-distribution.png')
    r = await ev("__ob('due')._outline.menuItems().filter(Boolean).map((i) => [i.label, !i.disabled])")
    offered = dict(r or [])
    check('counts\' distributions and a rate of events are not offered for dates, the others are', [offered.get(k) for k in ('Test Rate…', 'Discrete Fit', 'Continuous Fit', 'Test Mean…', 'Test Std Dev…')], [False, False, True, True, True])

    # ---- questions ------------------------------------------------------------------------------------------------------
    r = await js(page, r"""
      __ob('due')._outline.menuItems().find((i) => i && i.label === 'Test Mean…').action(); await __until(D); const f = 'Specify hypothesized mean', i = __field(f), out = [[i.placeholder, i.scrollWidth <= i.clientWidth]];
      __put(f, '1719792000000'); await __press('OK'); out.push(D() && D().querySelector('.sm-launch-msg').textContent); __put(f, '1 July 2024'); out.push(i.scrollWidth <= i.clientWidth); await __press('OK'); await __until(() => __ob('Test Mean') && !R.body.classList.contains('is-running')); await __done(R); out.push(__rows('Test Mean')); return out;""", 'Test Mean')
    if r:
        H0 = ms('2024-07-01')
        check('Test Mean: its field takes a date, and refuses a bare number', r[:3], [['yyyy-mm-dd', True], 'Specify hypothesized mean: not a date (write 2024-03-01, or 2024-03-01 12:30)', True])
        check('... its report: dates, and a length of time', r[3][0], [['Hypothesized Value', '2024-07-01'], ['Actual Estimate', when(mean)], ['DF', str(n - 1)], ['Std Dev', span(sd)]])
        t = next((float(q[1]) for table in r[3][1:] for q in table if q[0] == 'Test Statistic'), math.nan)
        check('... and the t of the days between them', abs(t - (mean - H0) / se) < 1e-4 * abs(t), True)
    r = await js(page, r"""
      __ob('due')._outline.menuItems().find((i) => i && i.label === 'Test Std Dev…').action(); await __until(D); const f = D().querySelector('label').textContent, i = __field(f), out = [[f, i.placeholder]];
      __put(f, 'soon'); await __press('OK'); out.push(D() && D().querySelector('.sm-launch-msg').textContent); __put(f, '16 weeks'); await __press('OK'); await __until(() => __ob('Test Standard Deviation') && !R.body.classList.contains('is-running')); await __done(R); out.push(__rows('Test Standard Deviation')); return out;""", 'Test Std Dev')
    if r:
        q = said(r[2])
        check('Test Std Dev: a length of time, in days or with its unit', r[:2], [['Specify hypothesized standard deviation, in days', 'days'], 'Specify hypothesized standard deviation: not a length of time (a number of days, or a text such as 6 h or 7 days)'])
        check('... 16 weeks are 112 days', [q.get('Hypothesized Value'), q.get('Actual Estimate')], ['112 days', span(sd)])
        chi2 = next((float(x[1]) for table in r[2] for x in table if x[0] == 'ChiSquare'), math.nan)
        check('... and its chi-square', abs(chi2 - (n - 1) * (sd / (112 * DAY)) ** 2) < 1e-4 * chi2, True)

    # ---- a fitted distribution, saved columns -----------------------------------------------------------------------------
    check('a normal distribution fitted', await ev("__do('due', 'Continuous Fit', 'Normal')"), 'ok')
    q = {x[0]: x[1:] for t in await ev("__rows('Fitted Normal Distribution')") or [] for x in t}
    location, spread = (next((v for k, v in q.items() if s in k), None) for s in ('μ', 'σ'))
    if check('... with a location and a dispersion', bool(location and spread)):
        check('... its location is a date, with an error in days; its dispersion a length of time', [[v for v in (location or []) if v][:2], [v for v in (spread or []) if v][0:1]], [[when(mean), span(se)], [span(sd)]])
    n0 = await ev('TRIPS.columns.length')
    r = await js(page, f"for (const l of ['Standardized', 'Centered']) {{ const w = await __do('due', 'Save', l); if (w !== 'ok') return w; }} await __added({n0}, 2); return TRIPS.columns.slice({n0}).map((c) => [c.name, c.format || null, c.notes || '', [...c.values].map((v) => (Number.isNaN(v) ? null : v))]);", 'saved columns')
    if isinstance(r, list):
        z, c = r
        check('saved: what is centred is a length of time, in milliseconds, and says so', [c[0], c[1], c[2]], ['Centered[due]', None, 'saved from Distribution; a length of time, in milliseconds'])
        check('... both by hand', [max(abs(v - (y - mean)) for v, y in zip(c[3], due) if y is not None) < 1, max(abs(v - (y - mean) / sd) for v, y in zip(z[3], due) if y is not None) < 1e-9, c[3][11], z[3][11]], [True, True, None, None])
    else:
        check('saved columns', r, 'two columns')

    # ---- dates with a time of day --------------------------------------------------------------------------------------------
    check('Distribution of dates with a time of day', await ev("__report('distribution', { y: ['sent'] })"), [])
    r = said(await ev("__rows('Summary Statistics')"))
    m, s = statistics.fmean(sent), statistics.stdev(sent)
    check('... whose moments are written to the second, and lengths of time within two days in hours', [r.get(k) for k in ('Mean', 'Std Dev', 'Std Err Mean')], [when(m, 1000), span(s, 3600000, 'h'), span(s / math.sqrt(N), 3600000, 'h')])


# ---- Fit Y by X ----------------------------------------------------------------------------------------------------------
async def the_fits(page, hand):
    ev = page.ev
    mx = statistics.fmean(xs)
    sxx = sum((x - mx) ** 2 for x in xs)
    slope = sum((x - mx) * (y - mean) for x, y in zip(xs, ys)) / sxx
    start = mean - slope * mx
    rmse = math.sqrt(sum((y - mean - slope * (x - mx)) ** 2 for x, y in zip(xs, ys)) / (n - 2))
    check('a date over a date', await ev("__report('bivariate', { y: ['due'], x: ['ordered'] })"), [])
    await ev("(async () => { window.__p = R.plots[0]; await __until(() => __p.drawn); await __s(100); })()")
    ticks = [await ev(f"__ticks(__p, '{a}')") for a in ('xaxis', 'yaxis')]
    check('... with months on both axes', [at_months(t)[0] for t in ticks] + [await ev("__over(__p, 'xaxis')"), await ev("__over(__p, 'yaxis')")], [True, True, False, False])
    check('... and in its matplotlib code, run in the page: the same ticks', await drawn_by_code(page, '__p'), [ticks])
    check('Fit Line', await ev("__do('Bivariate Fit of due By ordered', 'Fit Line')"), 'ok')
    r = await ev("[__rows('Linear Fit'), __ob('Linear Fit').textContent]")
    q, estimates = said(r[0]), {x[0]: x[1:] for t in r[0] for x in t if t[0][:2] == ['Term', 'Estimate']}
    check('... the root mean square error is a length of time, the mean a date', [q.get('Root Mean Square Error'), q.get('Mean of Response')], [span(rmse), when(mean)])
    check('... the intercept a date, its error and the slope of a day lengths of time', [(estimates.get('Intercept') or [])[:2], (estimates.get('ordered') or [])[:2]],
          [[when(start), span(rmse * math.sqrt(1 / n + mx ** 2 / sxx))], [span(slope * DAY), span(rmse / math.sqrt(sxx) * DAY)]])
    check('... and so the equation, which says what it counts in', [f'due = {when(start)} + {span(slope * DAY)}*ordered' in r[1], 'The model counts ordered in days since 1970-01-01: its estimates are per day.' in r[1]], [True, True])
    k = 3
    await ev("(async () => { await __gr.drawAll(R); window.__p = R.plots[0]; await __until(() => __p.drawn); })()")
    check('the hover label of a point: both of its dates', await ev(f'__hover(__p, 0, {k})'), [f'row {k + 1} | ({when(ordered[k])}, {when(due[k])})'])
    n0 = await ev('TRIPS.columns.length')
    r = await js(page, f"for (const l of ['Save Predicteds', 'Save Residuals', 'Save Studentized Residuals']) {{ const w = await __do('Linear Fit', l); if (w !== 'ok') return w; }} await __added({n0}, 3); return TRIPS.columns.slice({n0}).map((c) => [c.name, c.format || null, /milliseconds/.test(c.notes || ''), [...c.values].map((v) => (Number.isNaN(v) ? null : v))]);", 'saved columns')
    if isinstance(r, list):
        check('saved: the predictions are dates, the residuals lengths of time in milliseconds, which their note says; studentized they are plain numbers', [c[:3] for c in r],
              [['Predicted due', {'kind': 'datetime'}, False], ['Residuals due', None, True], ['Studentized Resid due', None, False]])
        check('... by hand', [max(abs(v - (start + slope * x)) for v, x in zip(r[0][3], ordered)) < 1, max(abs(v - (y - start - slope * x)) for v, x, y in zip(r[1][3], ordered, due) if y is not None) < 1], [True, True])
    else:
        check('saved columns', r, 'three columns')
    await shot(page, 'dates-02-line.png')

    # ---- groups ------------------------------------------------------------------------------------------------------------
    check('dates in three groups', await ev("__report('bivariate', { y: ['due'], x: ['size'] }, { anova: true })"), [])
    groups = {g: [y for i, y in enumerate(due) if size[i] == g and y is not None] for g in 'abc'}
    pooled = math.sqrt(sum((len(v) - 1) * statistics.variance(v) for v in groups.values()) / (n - 3))
    expected = {g: (statistics.fmean(v), pooled / math.sqrt(len(v)), T975[86] * pooled / math.sqrt(len(v))) for g, v in groups.items()}
    r = await ev("__rows('Means for Oneway Anova')")
    check('... the means and their limits are dates, the errors lengths of time', (r or [[]])[0][1:], [[g, str(len(groups[g])), when(m), span(e), when(m - h), when(m + h)] for g, (m, e, h) in expected.items()])
    r = await js(page, r"""
      const k = SM.app.tables.length, td = __ob('Means for Oneway Anova').querySelector('td'); td.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 })); await __s(60);
      const c = await __choose('Make into Data Table'); await __until(() => SM.app.tables.length > k); const t = T(), out = [c, t.columns.map((q) => [q.name, (q.format || {}).kind || null]), t.columns.slice(2).map((q) => [...q.values])]; SM.app.closeTable(t); SM.app.showTab(SM.app.tabOf(R)); return out;""", 'Make into Data Table')
    if r:
        check('the table made into a data table: dates stay dates, and the errors are in days, as their column says', r[:2],
              ['ok', [['Level', None], ['Number', None], ['Mean', 'datetime'], ['Std Error (days)', None], ['Lower 95%', 'datetime'], ['Upper 95%', 'datetime']]])
        hand_ = [[m for m, _, _ in expected.values()], [e / DAY for _, e, _ in expected.values()], [m - h for m, _, h in expected.values()], [m + h for m, _, h in expected.values()]]
        check('... with every digit', [max(abs(a - b) for a, b in zip(u, v)) < tol for u, v, tol in zip(r[2], hand_, (0.01, 1e-9, 0.01, 0.01))], [True] * 4)

    # ---- Axis Settings --------------------------------------------------------------------------------------------------------
    await ev("__report('bivariate', { y: ['price'], x: ['ordered'] })")
    r = await js(page, r"""
      const p = R.plots[0]; await __until(() => p.drawn); const top = p.box._fullLayout.yaxis.range[1];
      SM.axis.open(p, 'xaxis'); await __until(D); const f = (k) => D().querySelector(`[data-ax="${k}"]`), put = (k, v) => { f(k).value = v; f(k).dispatchEvent(new Event('change', { bubbles: true })); };
      const hints = [f('min').placeholder, f('max').placeholder]; put('min', '1.7e12'); await __press('OK'); const refused = D() && [...D().querySelectorAll('.sm-launch-msg, [role=alert]')].map((e) => e.textContent).filter(Boolean)[0];
      put('min', '2024-02-01'); put('max', ''); put('inc', '2 months'); __button('Add Reference Line').click(); await __s(60); put('ref', '2024-06-21'); put('reflabel', 'midsummer'); await __press('OK'); await __until(() => !D(), 4000); await __done(R); await __gr.drawAll(R);
      let q = R.plots[0]; await __until(() => q.drawn && q.box._fullLayout); await __s(150); const L = q.box._fullLayout, x = [L.xaxis.range, __ticks(q, 'xaxis'), (L.shapes || []).filter((s) => s.x0 === s.x1).map((s) => s.x0), __code(q)];
      SM.axis.open(q, 'xaxis'); await __until(D); const again = ['min', 'max', 'inc', 'ref'].map((k) => f(k).value); await __away();
      SM.axis.open(q, 'yaxis'); await __until(D); put('min', '-40'); put('max', ''); await __press('OK'); await __until(() => !D(), 4000); await __done(R); await __gr.drawAll(R); q = R.plots[0]; await __until(() => q.drawn && q.box._fullLayout); await __s(150); window.__p = q;
      return [hints, refused, x, again, q.box._fullLayout.yaxis.range, top];""", 'Axis Settings')
    if r:
        hints, refused, (reach, ticks, lines, code), again, y, top = r
        check('Axis Settings: the ends of the axis as dates; a number is refused', [[bool(re.fullmatch(r'\d{4}-\d\d-\d\d', h)) for h in hints], refused], [[True, True], 'Minimum: not a date (as 2024-03-01, or 2024-03-01 12:30)'])
        check('... from 1 February on, with an open end', [reach[0] == ms('2024-02-01'), reach[1] > max(ordered)], [True, True])
        check('... every second month, and a line at midsummer', [at_months(ticks), ticks[0][1], lines], [(True, 2), 'Feb 2024', [ms('2024-06-21')]])
        check('... which the window shows again', again, ['2024-02-01', '', '2 months', '2024-06-21'])
        check('... and the code has', [s in (code or '') for s in ('target.set_xlim(left=at("2024-02-01"))', 'freq="2MS"')], [True, True])
        check('a Minimum alone on an axis of plain numbers: its other end stays the data\'s', [y[0], abs(y[1] - top) < 0.01 * top], [-40, True])     # (a pixel more or less in the graph's height moves it)
        shown = [await ev(f"__ticks(__p, '{a}')") for a in ('xaxis', 'yaxis')]
        ran = await drawn_by_code(page, '__p')
        check('... and the code of that graph, run in the page, draws the same dates', ran[0][0] if isinstance(ran, list) and ran else ran, shown[0])


# ---- models ------------------------------------------------------------------------------------------------------------------
async def the_models(page, hand):
    ev = page.ev
    D0 = ms('2024-01-01')
    X = [[1, (ordered[i] - D0) / DAY, price[i], {'a': 1, 'b': 0, 'c': -1}[size[i]], {'a': 0, 'b': 1, 'c': -1}[size[i]]] for i in rows]
    b0, bo, bp, ba, bb = least_squares(X, [(y - D0) / DAY for y in ys])
    fitted = lambda o, p, g: D0 + DAY * (b0 + bo * (o - D0) / DAY + bp * p + {'a': ba, 'b': bb, 'c': -ba - bb}[g])
    check('Fit Model with its profiler', await ev("__report('fitmodel', { y: ['due'] }, { personality: 'standard', profiler: true }, ['ordered', 'price', 'size'])"), [])
    est = {x[0]: x[1] for x in (await ev("__rows('Parameter Estimates')") or [[]])[0]}
    check('... the intercept is a date, every other estimate a length of time', [est.get(k) for k in ('Intercept', 'ordered', 'price', 'size[a]', 'size[b]')],
          [when(D0 + DAY * (b0 - bo * D0 / DAY)), span(bo * DAY), span(bp * DAY), span(ba * DAY), span(bb * DAY)])
    now = "[R.body.querySelector('input[aria-label=\"ordered current value\"]').value, R.body.querySelector('.sm-prof-val').textContent, R.body.querySelector('.sm-prof-ci').textContent]"

    async def factor(name, text):
        was, i = await ev(now), f"R.body.querySelector('input[aria-label=\"{name} current value\"]')"
        await ev(f"{i}.scrollIntoView({{ block: 'center' }})")
        await hand.click(await ev(f'__mid({i})'), n=3)
        await hand.type(text)
        await hand.key('Tab')
        for _ in range(60):
            await asyncio.sleep(0.05)
            if await ev(now) != was:
                break
        await asyncio.sleep(0.2)
        return await ev(now)

    first = await ev(now)
    check('the profiler: the factor stands at the mean date, and the response and its interval are dates', [first[0], [bool(re.fullmatch(r'\d{4}-\d\d-\d\d( \d\d:\d\d)?', x)) for x in [first[1]] + first[2].strip('[]').split(', ')]], [when(statistics.fmean(xs)), [True] * 3])
    check('... all of whose date can be read in its field', await ev("(() => { const i = R.body.querySelector('input[aria-label=\"ordered current value\"]'); return i.scrollWidth <= i.clientWidth + 1; })()"), True)
    await factor('price', '50')
    one = await factor('ordered', '2024-06-21')
    two = await factor('ordered', '1 Dec 2024 12:00')
    check('... dates typed: the predictions are the model\'s', [one[:2], two[:2]], [['2024-06-21', when(fitted(ms('2024-06-21'), 50, 'a'))], ['2024-12-01 12:00', when(fitted(ms('2024-12-01T12:00'), 50, 'a'))]])
    await ev('__quiet()')
    three = await factor('ordered', '34200')
    check('... a number is refused, and the date is as it was', [three, await ev('__toast()')], [two, 'ordered: “34200” is not a date (write 2024-03-01, or 2024-03-01 12:30)'])
    await shot(page, 'dates-03-profiler.png')

    # ---- a tree and its formula -------------------------------------------------------------------------------------------
    check('a tree', await ev("__report('partition', { y: ['due'], x: ['ordered', 'price', 'size'] })"), [])
    n0 = await ev('TRIPS.columns.length')
    r = await js(page, f"""
      for (let k = 0; k < 3; k++) {{ __button('Split', R.body).click(); await __s(60); await __done(R); }}
      const save = [...R.body.querySelectorAll('.sm-ob')].map((q) => (q._outline.menuItems() || []).find((i) => i && i.label === 'Save Columns')).find(Boolean); for (const l of ['Save Predicteds', 'Save Prediction Formula']) {{ save.submenu().find((i) => i && i.label === l).action(); await __s(60); }}
      await __added({n0}, 2); return [TRIPS.columns.slice({n0}, {n0} + 2).map((c) => [(c.format || {{}}).kind || null, [...c.values], c.formula ? String(c.formula.expr) : null]), [...R.body.querySelectorAll('svg text, .sm-tree-node, td, th')].map((e) => e.textContent).filter((s) => /\\d{{12}}/.test(s))];""", 'a tree\'s saved predictions')
    if r:
        (kind, values, _), (kind2, values2, formula) = r[0]
        leaves = {}
        for v, y in zip(values, due):
            if y is not None:
                leaves.setdefault(v, []).append(y)
        check('... four leaves, whose predictions are dates: the mean of the dates in each', [len(leaves), kind, kind2, max(abs(v - statistics.fmean(c)) for v, c in leaves.items()) < 0.01], [4, 'datetime', 'datetime', True])
        check('... its formula names its cuts as dates, and gives the same', [bool(re.search(r':ordered < Date DMY\(\d{1,2}, \d{1,2}, 202[45]\)', formula or '')), max(abs(a - b) for a, b in zip(values, values2)) < 0.01, r[1]], [True, True, []])

    # ---- a kept model on another table ----------------------------------------------------------------------------------------
    check('a forest', await ev("__report('forest', { y: ['due'], x: ['ordered', 'price', 'size'] })"), [])
    r = await js(page, r"""
      const t = new SM.Table({ name: 'Next orders', columns: [{ name: 'ordered', values: [1709251200000, 1719792000000, 1735689600000], format: { kind: 'date' } }, { name: 'price', values: [10, 50, 90] }, { name: 'size', dataType: 'character', values: ['a', 'b', 'c'] }] }); SM.app.addTable(t); SM.app.showTab(SM.app.tabOf(R));
      const save = [...R.body.querySelectorAll('.sm-ob')].map((q) => (q._outline.menuItems() || []).find((i) => i && i.label === 'Save Columns')).find(Boolean); save.submenu().find((i) => i && i.label === 'Score Rows…').action(); await __until(D);
      const s = [...D().querySelectorAll('select')].find((q) => [...q.options].some((x) => x.textContent === 'Next orders')); s.value = [...s.options].find((x) => x.textContent === 'Next orders').value; s.dispatchEvent(new Event('change', { bubbles: true })); await __press([...D().querySelectorAll('.sm-btn.primary')].pop().textContent.trim());
      await __until(() => t.columns.length > 3, 30000); const c = t.columns[3], out = [c.name, c.format, [...c.values]]; SM.app.closeTable(t); return out;""", 'Score Rows')
    check('Score Rows, on another table: the predictions are dates there too, some weeks after each order', r and [r[0], r[1], [0 < (v - o) / DAY < 120 for v, o in zip(r[2], (1709251200000, 1719792000000, 1735689600000))]], ['Predicted due', {'kind': 'datetime'}, [True] * 3])


# ---- the others ----------------------------------------------------------------------------------------------------------------
async def the_others(page, hand):
    ev = page.ev

    # ---- bins by the calendar ------------------------------------------------------------------------------------------------
    r = await js(page, r"""
      SM.app.showTab(SM.app.tabOf(TRIPS)); const out = [];
      for (const [width, cut] of [['3 months', '2020-01-01'], ['1 h', '']]) {
        __quiet(); __columns('ordered'); await __bar('Cols', 'Utilities', 'Make Binning Column…'); await __until(D); const L = [...D().querySelectorAll('label')].map((e) => e.textContent), w = L.find((s) => /^Bin width/.test(s)), c = L.find((s) => /^First cut/.test(s)), was = new Set(TRIPS.columns);
        __put(w, width); __put(c, cut); await __press('OK'); await __until(() => TRIPS.columns.length > was.size || __toast()); const q = TRIPS.columns.find((e) => !was.has(e)); out.push([w, q ? [...q.values] : null, q ? q.valueOrder : null, __toast()]); if (D()) await __away(); }
      return out;""", 'Make Binning Column')
    if r:
        lo, hi = min(ordered), max(ordered)
        cuts = [c for c in (ms(f'{y}-{m:02d}-01') for y in range(2020, 2027) for m in (1, 4, 7, 10)) if lo < c <= hi]
        edges = [lo] + cuts + [hi]
        names = [f'{when(a)} - {when(b)}' for a, b in zip(edges, edges[1:])]
        check('Make Binning Column: every three months, counted from a date long before the first', r[0][1], [names[sum(o >= c for c in cuts)] for o in ordered])
        check('... whose bins stand in the order of time', r[0][2] in (names, None), True)
        check('... bins of an hour over more than a year are too many, and that is said', [r[1][1], r[1][3]], [None, 'Make Binning Column: that makes more than 1000 bins'])

    # ---- a series and its forecast ----------------------------------------------------------------------------------------------
    check('Time Series Forecast of dates by the week', await ev("__report('tsforecast', { y: ['due'], time: ['week'] })"), [])
    r = await ev("__rows('Forecasts')")
    table = (r or [[]])[0]
    check('... its forecasts: the weeks after the last one, and dates between two dates', [[x[1] for x in table[1:4]], [all(re.fullmatch(r'\d{4}-\d\d-\d\d( \d\d:\d\d)?', v) for v in x[2:]) and x[3] < x[2] < x[4] for x in table[1:]]],
          [[when(week[-1] + 7 * DAY * k) for k in (1, 2, 3)], [True] * (len(table) - 1)])
    check('Time Series', await ev("__report('timeseries', { y: ['due'], time: ['week'] })"), [])
    r = await js(page, r"""const p = R.plots[0]; await __until(() => p.drawn); await __s(100); const A = p.box._fullLayout.xaxis; return [A.type, (A._vals || []).map((v) => v.text).filter(Boolean), __ticks(p, 'yaxis')];""", 'the graph of a series')
    if r:
        check('... its graph: dates along it, and dates up it', [r[0], len(r[1]) >= 3, all(re.search(r'\b20\d\d\b', t) for t in r[1]), at_months(r[2])[0]], ['date', True, True, True])

    # ---- survival ------------------------------------------------------------------------------------------------------------------
    check('Survival, to a date', await ev("__report('survival', { y: ['due'], group: ['size'] })"), [])
    r = await ev("__rows('Summary')")
    at = sorted(ys)
    fails = lambda p: next(t for t in at if 1 - sum(y <= t for y in ys) / n <= 1 - p + 1e-12)
    table = [x for t in r or [] for x in t]
    combined = [x for x in table if x and x[0] == 'Combined']
    check('... its mean is a date with an error in days, its quartiles the dates by which so many are due', [combined[0][1], combined[0][3], combined[0][4].endswith(' days'), combined[1][1], combined[1][4:6]] if len(combined) == 2 else combined,
          [str(n), when(mean), True, when(fails(0.5)), [when(fails(0.25)), when(fails(0.75))]])
    check('... and its axis months', at_months(await ev("__ticks(R.plots[0], 'xaxis')"))[0], True)

    # ---- the circle of the year ------------------------------------------------------------------------------------------------------
    check('Circular Statistics of dates', await ev("__report('circular', { y: ['due'] })"), [])

    def place(v):
        """A date as its place in a year with a 29 February."""
        d = day_of(v)
        leap = d.year % 4 == 0 and (d.year % 100 != 0 or d.year % 400 == 0)
        k = (d - datetime.datetime(d.year, 1, 1)) / datetime.timedelta(days=1)
        return k + (not leap and k >= 59)

    angle = [2 * math.pi * place(y) / 366 for y in ys]
    c, s = (statistics.fmean(f(a) for a in angle) for f in (math.cos, math.sin))
    towards = datetime.datetime(2024, 1, 1) + datetime.timedelta(days=(math.atan2(s, c) / (2 * math.pi) * 366) % 366)
    towards = datetime.datetime(2024, 1, 1) + datetime.timedelta(minutes=round((towards - datetime.datetime(2024, 1, 1)) / datetime.timedelta(minutes=1)))
    q, texts = said(await ev("__rows('Summary Statistics')")), await ev("[...R.body.querySelectorAll('svg text')].map((e) => e.textContent)")
    check('... their mean direction is a day of the year, and its length by hand', [q.get('Mean Direction'), q.get('Mean Resultant Length (R̄)')], [f'{MONTH_NAMES[towards.month - 1]} {towards.day} {towards:%H:%M}'.removesuffix(' 00:00'), f'{math.hypot(c, s):.7g}'])
    check('... and the months stand round the circle', [t for t in texts if t in MONTH_NAMES][:12], MONTH_NAMES)

    # ---- a surface over a date and a price -----------------------------------------------------------------------------------------------
    r = await js(page, r"""
      if (!TRIPS.columns.some((c) => c.name === 'cents')) TRIPS.addColumn({ name: 'cents', values: [...TRIPS.col('price').values].map((v) => v * 100000) }); const out = [];
      for (const x of ['price', 'cents']) { const e = await __report('contour', { y: ['due'], x: ['ordered', x] }); const q = R.plots[0]; await __until(() => q.drawn); await __s(100); const c = q.box.data.find((d) => d.type === 'contour');
        out.push([e, c.z.map((w) => Array.from(w)), [c.contours.start, c.contours.size], Array.from((c.colorbar || {}).tickvals || []).map((v, i) => [v, c.colorbar.ticktext[i]]), __ticks(q, 'xaxis')]); }
      return out;""", 'contours')
    if r:
        a, b = ([v for w in q[1] for v in w] for q in r)
        same = len(a) == len(b) and all((u is None) == (v is None) and (u is None or abs(u - v) < 60000) for u, v in zip(a, b))
        check('Contour Plot of a date over a date and a price: the same surface whatever the price is counted in', [r[0][0], r[1][0], sum(v is not None for v in a) > 1000, same, r[0][2] == r[1][2]], [[], [], True, True, True])
        lo, step = r[0][2]
        check('... its contours whole weeks or months apart, its colour bar and its axis in months', [step % (7 * DAY) == 0 or step >= 28 * DAY, all(re.search(r'\b20\d\d\b', t) for _, t in r[0][3]) and len(r[0][3]) >= 3, at_months(r[0][4])[0]], [True] * 3)
        await shot(page, 'dates-04-contours.png')


async def the_looks(page):
    """The question for a date and a length of time: its contrast, whether it lies inside the screen, the smallest type of a field; and a report of dates."""
    await page.ev(MAKE)
    check('... Distribution there', await page.ev("__report('distribution', { y: ['due'] })"), [])
    return await js(page, r"""
      const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number), lum = (c) => { const v = c.map((q) => { const s = q / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const under = (e) => { for (let q = e; q; q = q.parentElement) { const c = rgb(getComputedStyle(q).backgroundColor); if (c.length === 3 || c[3] === 1) return c.slice(0, 3); } return [255, 255, 255]; };
      const contrast = (e) => { const a = lum(rgb(getComputedStyle(e).color).slice(0, 3)), b = lum(under(e)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
      const wide = document.documentElement.scrollWidth <= innerWidth + 1; __ob('due')._outline.menuItems().find((i) => i && i.label === 'Test Std Dev…').action(); await __until(D); const box = D().getBoundingClientRect(), l = D().querySelector('label'), i = __field(l.textContent), a = l.getBoundingClientRect(), b = i.getBoundingClientRect();
      __put(l.textContent, 'soon'); await __press('OK'); const m = D().querySelector('.sm-launch-msg'), e = m.getBoundingClientRect();
      const out = [wide, contrast(l) >= 4.5, contrast(m) >= 4.5, [a, b, e].every((q) => q.left >= box.left - 1 && q.right <= box.right + 1), box.left >= -1 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1, parseFloat(getComputedStyle(i).fontSize)];
      return out;""", 'the question')


async def main():
    parts = {'distribution': the_distribution, 'fits': the_fits, 'models': the_models, 'others': the_others}
    want = sys.argv[1:] or [*parts, 'looks']
    if set(want) - {'looks'}:
        page = await open_page(BASE + '/smui.html')
        check('the engine is ready', await wait_engine(page), 'ready')
        await page.ev(times.HELPERS)
        await page.ev(GRAPHS_JS)
        check('the table of orders', await page.ev(MAKE), N)
        hand = Hand(page)
        for name, part in parts.items():
            if name in want:
                await part(page, hand)
        check('no script errors', page.errors, [])
        check('no console errors', page.console, [])
        await page.close()
    if 'looks' in want:
        phone = dict(width=390, height=844)
        for name, size_ in (('dark', dict(dark=True)), ('phone', phone), ('phone-dark', dict(phone, dark=True))):
            page = await open_page(BASE + '/smui.html', **size_)
            check(f'the engine is ready, {name}', await wait_engine(page), 'ready')
            await page.ev(times.HELPERS)
            await page.ev(GRAPHS_JS)
            r = await the_looks(page)
            check(f'... the question for a length of time can be read, inside its window and the screen, {name}', r and r[:5], [True] * 5)
            if 'width' in size_:
                check('... and its field makes no phone zoom', bool(r) and r[5] >= 16, True)
            await shot(page, f'dates-05-{name}.png')
            check('... no errors', [page.errors, page.console], [[], []])
            await page.close()
    sys.exit(check.done())


if __name__ == '__main__':
    asyncio.run(main())
