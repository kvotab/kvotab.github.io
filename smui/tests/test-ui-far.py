#!/usr/bin/env python3
"""smui.html in a real browser: numbers far from zero keep the digits that tell them apart.

Seconds since 1970, metres north of the equator, serial numbers: what lies
between the values of such a column is a small part of each value, and the six
or seven digits that a report has for a number are the same in all of them. A
mean, a limit, a tick, a hover text, a field of a window or a coefficient of an
equation then has as many digits as it takes, and no more.

By hand, on a table made here (Python has the same numbers, and says what they
should be):

  - the statistics, the ticks, the hover texts, the limits of a control chart,
    the windows' fields and what they say, the profilers;
  - equations as they are written (Bivariate Analysis, Fit Model, Graph
    Maker), worked out at the columns' values: they give what the model gives;
  - the windows of a mixed model whose fields are the model's estimates;
  - tiny numbers close together, which are far from zero in the same sense.

Then every platform, opened on a table whose measured columns lie between
1,700,000,000 and 1,700,000,600 as test-ui-dates-all.py opens them on dates
(its runs, its reader of what a report says), with every check item on. There
may be

  - no such number written short, 1.7e9 or 1.7000B: SHORT has the exceptions;
  - no field too narrow for what is written in it;
  - no label over the edge of its graph;
  - no error, and nothing left undrawn.

Start a server on the repository root and headless Chrome (the recipe is in
README.md) on SMUI_HTTP_PORT and SMUI_CDP_PORT, then

    python3 smui/tests/test-ui-far.py [1of2] [windows] [words of a run's name ...]

With the word windows every window that a red triangle opens is read as well,
and the run takes twice as long. 1of2 and 2of2 are the halves of the runs, for
two browsers side by side; the checks by hand go with the first. A run's name
is as its check says it: "bivariate a", "model ls", "graph pie". Exit status 0
when every check passes.
"""
import asyncio
import importlib.util
import json
import math
import os
import random
import re
import sys
import time

import numpy as np
import statsmodels.api as sm

from cdp import BASE, Checks, open_page, wait_engine
from test_charts import GRAPHS_JS

HERE = os.path.dirname(os.path.abspath(__file__))


def beside(name):
    spec = importlib.util.spec_from_file_location(re.sub(r'\W', '_', name), os.path.join(HERE, name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


every, times = beside('test-ui-dates-all.py'), beside('test-ui-times.py')
check = Checks()

# ---- the table of the checks by hand ------------------------------------------------------------------------------------------
R = random.Random(5)
N = 90
C = {'stamp': [round(1712345678 + 60 * i + R.uniform(0, 20), 3) for i in range(N)], 'x': [round(R.uniform(0, 4), 3) for _ in range(N)]}
C['far'] = [round(1073741824 + v + 1.5 * R.gauss(0, 1), 3) for v in C['x']]
C['north'] = [round(6580822.13 + 200 * R.random(), 2) for _ in range(N)]
C['tiny'] = [round(5e-7 + 1e-11 * R.random(), 15) for _ in range(N)]
C['t'] = [1000 * (i % 9) + 1712340000 for i in range(N)]
_u, _w = [R.gauss(0, 1) for _ in range(10)], [R.gauss(0, 0.0004) for _ in range(10)]
C['r'] = [round(5 + _u[i // 9] + (0.001 + _w[i // 9]) * 1000 * (i % 9) + 0.5 * R.gauss(0, 1), 3) for i in range(N)]
C['g'], C['s'] = ['abc'[i % 3] for i in range(N)], [f's{i // 9:02d}' for i in range(N)]
A = {k: np.array(v) for k, v in C.items()}
SD = {k: float(np.std(v, ddof=1)) for k, v in A.items() if v.dtype.kind == 'f' or k == 't'}
MAKE = "(() => { const t = new SM.Table({ name: 'Far', columns: %s }); SM.app.addTable(t); window.TRIPS = t; return t.nrows; })()" % json.dumps(
    [{'name': k, 'values': v, **({'dataType': 'character'} if k in 'gs' else {})} for k, v in C.items()])


def num(text):
    """The number that a text of a report says."""
    try:
        return float(str(text).replace('−', '-').replace(',', ''))
    except ValueError:
        return math.nan


def said(name, texts, values, unit, off=1e-3):
    """The texts say the values, to a thousandth of what is between the values of their column (unit)."""
    texts, values = list(texts), [float(v) for v in values]
    got = [num(s) for s in texts]
    ok = len(got) == len(values) and all(abs(a - b) <= off * unit for a, b in zip(got, values))
    return check(name, True if ok else [list(zip(texts, values))[:6], len(texts), len(values)], True)


def worked_out(equation, columns):
    """An equation as a report writes it, at the values of the columns: 'y = 1.5 + 2*x + 3e-8*(x-4)^2'."""
    text = re.sub(r'<br ?/?>', ' ', equation).split('=', 1)[1].replace('−', '-').replace('·', '*').replace('^', '**').replace('²', '**2').replace('³', '**3').strip()
    text = re.sub(r'g\[(\w)\]', r'is_\1', text)
    return eval(text, {'__builtins__': {}}, columns)   # noqa: S307 (a text of our own page, of our own table)


async def by_hand(page):
    ev = page.ev
    await ev(times.HELPERS)
    await ev(GRAPHS_JS)
    check('the table made', await ev(MAKE), N)
    show = {k: float(np.ptp(A[k])) for k in SD}

    print('Distribution')
    check('it opens', await ev("__report('distribution', { y: ['far', 'stamp', 'tiny'] })"), [])
    for i, k in enumerate(('far', 'stamp', 'tiny')):
        rows = [r for t in await ev(f"__rows('Quantiles', {i})") for r in t if r[0].endswith('%')]
        at = {r[0]: r[-1] for r in rows}
        said(f'{k}: the largest, the median and the smallest', [at['100.0%'], at['50.0%'], at['0.0%']], [A[k].max(), np.median(A[k]), A[k].min()], SD[k])
        kv = dict(r[:2] for t in await ev(f"__rows('Summary Statistics', {i})") for r in t)
        half = 1.9869787 * SD[k] / math.sqrt(N)       # (t of 89 degrees of freedom)
        said('... its mean and the limits of it', [kv['Mean'], kv['Lower 95% Mean'], kv['Upper 95% Mean']], [A[k].mean(), A[k].mean() - half, A[k].mean() + half], SD[k])
        check.near('... its standard deviation as any', num(kv['Std Dev']) / SD[k], 1.0, tol=1e-4)
        check('... and no more digits than that takes', max(len(re.sub(r'\D', '', s.split('e')[0])) for s in at.values()) <= {'far': 14, 'stamp': 11, 'tiny': 10}[k], True)
    marks = await ev("R.plots.filter((p) => p.box._fullLayout).map((p) => __ticks(p, 'yaxis').map((q) => [q[0], q[1]]))")
    check('the ticks of the three histograms say where they stand', all(math.isclose(num(s), v, rel_tol=1e-12) for m in marks for v, s in m) and all(len({s for _, s in m}) == len(m) > 2 for m in marks), True)
    check('... tiny numbers with a power of ten', all('e' in s for v, s in marks[2] if v), True)

    print('Bivariate Analysis')
    check('it opens', await ev("__report('bivariate', { y: ['far'], x: ['stamp'] }, { fits: [{ id: 1, kind: 'poly', degree: 1 }, { id: 2, kind: 'poly', degree: 2 }, { id: 3, kind: 'poly', degree: 3 }] })"), [])
    p = "R.plots.find((q) => q.box && q.box._fullLayout)"
    for name, k in (('xaxis', 'stamp'), ('yaxis', 'far')):
        m = await ev(f'__ticks({p}, "{name}")')
        check(f'the ticks along {k}', all(num(s) == v for v, s in m) and len(m) > 2, True)
        check('... none over another', await ev(f'__over({p}, "{name}")'), False)
    h = ' '.join(await ev(f'__hover({p}, 0, 7)'))
    got = [num(s) for s in re.findall(r'\d{10}(?:\.\d+)?', h)]
    check('the hover text of a point says where it is', len(got) >= 2 and min(abs(v - A['stamp'][7]) for v in got) < 0.1 and min(abs(v - A['far'][7]) for v in got) < 0.005, True)
    eqs = await ev("[...R.body.querySelectorAll('.sm-biv-eq')].map((e) => e.textContent)")
    z = (A['stamp'] - A['stamp'].mean()) / 1000
    for d, eq in enumerate(eqs, 1):
        X = np.vander(z, d + 1)
        fit = X @ np.linalg.lstsq(X, A['far'] - A['far'].mean(), rcond=None)[0] + A['far'].mean()
        check.near(f'the equation of degree {d}, worked out as it is written, is the line', float(np.max(np.abs(worked_out(eq, {'stamp': A['stamp']}) - fit))) / SD['far'], 0.0, tol=2e-3)
    check('... of all three', len(eqs), 3)

    print('Fit Model')
    check('it opens', await ev("__report('fitmodel', { y: ['far'] }, { personality: 'standard', expression: true, profiler: true }, ['x', 'stamp', 'g'])"), [])
    is_ = {f'is_{q}': np.where(A['g'] == q, 1.0, np.where(A['g'] == 'c', -1.0, 0.0)) for q in 'ab'}
    ls = sm.OLS(A['far'] - A['far'].mean(), np.column_stack([np.ones(N), A['x'], z, is_['is_a'], is_['is_b']])).fit()
    want = ls.fittedvalues + A['far'].mean()
    eq = await ev("R.body.querySelector('.sm-fm-expr').textContent")
    check.near('the prediction expression, worked out, gives what the model predicts', float(np.max(np.abs(worked_out(eq, {**A, **is_}) - want))) / SD['far'], 0.0, tol=2e-3)
    kv = dict(r[:2] for t in await ev("__rows('Summary of Fit')") for r in t)
    said('the mean of the response', [kv['Mean of Response']], [A['far'].mean()], SD['far'])
    est = {r[0]: r for r in (await ev("__rows('Parameter Estimates')"))[0][1:]}
    check('an intercept with a large standard error stays short', len(est['Intercept'][1]) <= 9 and num(est['Intercept'][2]) > 1e4, True)
    now = await ev("[...R.body.querySelectorAll('.sm-prof input[type=text]')].map((e) => e.value)")
    said("the profiler's fields are at the means", now, [A['x'].mean(), A['stamp'].mean()], 1, 0.06)
    val = await ev("[...R.body.querySelectorAll('.sm-prof-val, .sm-prof-ci')].map((e) => e.textContent)")
    at0 = ls.get_prediction(np.array([[1, A['x'].mean(), 0, 0, 0]])).summary_frame(0.05).iloc[0]
    level = {q: (ls.params[3] if q == 'a' else ls.params[4] if q == 'b' else -ls.params[3] - ls.params[4]) for q in 'abc'}
    shift = level[await ev("(() => { const s = R.body.querySelector('.sm-prof select'); return s.selectedOptions[0].textContent.trim(); })()")]
    said('... and the prediction there, beside its axis', [val[0]], [at0['mean'] + shift + A['far'].mean()], SD['far'])
    check('... its limits on either side', (lambda q: len(q) == 2 and q[0] < num(val[0]) < q[1] and abs((q[1] - q[0]) / (at0['mean_ci_upper'] - at0['mean_ci_lower']) - 1) < 1.2)([num(s) for s in re.findall(r'[\d.]{10,}', val[1])]), True)
    put = await ev("""(async () => { const i = R.body.querySelectorAll('.sm-prof input[type=text]')[1], was = R.body.querySelector('.sm-prof-val').textContent; i.value = '1712350000.25'; i.dispatchEvent(new Event('change', { bubbles: true }));
      await __until(() => R.body.querySelector('.sm-prof-val').textContent !== was && !SM.engine.busy, 20000); const j = R.body.querySelectorAll('.sm-prof input[type=text]')[1]; return [j.value, R.body.querySelector('.sm-prof-val').textContent, j.scrollWidth <= j.clientWidth + 1]; })()""")
    said('a value typed into it stands as it was typed', [put[0]], [1712350000.25], 1, 0.06)
    said('... with the prediction there', [put[1]], [at0['mean'] + shift + A['far'].mean() + ls.params[2] * (1712350000.25 - A['stamp'].mean()) / 1000], SD['far'])
    check('... and it is not cut', put[2], True)

    print('Graph Maker')
    check('it opens', await ev("(async () => { const r = await __report('graphmaker', {}); return r; })()"), [])
    check('a line of fit with its equation', await ev("__gm({ x: ['stamp'], y: ['far'] }, ['points', 'fit'], { fit: { degree: 2, equation: true } })"), [])
    eq = next((s for s in await ev("__p.box._fullLayout.annotations.map((a) => a.text)") if '=' in s), 'none = nan')
    X = np.vander(z, 3)
    fit = X @ np.linalg.lstsq(X, A['far'] - A['far'].mean(), rcond=None)[0] + A['far'].mean()
    check.near('... which gives the line where it is worked out', float(np.max(np.abs(worked_out(eq, {'stamp': A['stamp']}) - fit))) / SD['far'], 0.0, tol=0.02)
    check('lying bars with their values', await ev("__gm({ x: ['north'], y: ['g'] }, ['bar'], { bar: { label: 'value' } })"), [])
    lab = await ev("[...__p.box.querySelectorAll('.bartext')].map((e) => [e.textContent, e.getBoundingClientRect().right <= __p.box.getBoundingClientRect().right + 1])")
    said('... say the means', [q[0] for q in lab], [A['north'][A['g'] == q].mean() for q in 'abc'], SD['north'])
    check('... and none runs over the edge', all(q[1] for q in lab) and len(lab), 3)

    print('Control Chart')
    check('it opens', await ev("__report('controlchart', { y: ['far'] }, { chart: 'ir' })"), [])
    mr = float(np.mean(np.abs(np.diff(A['far'])))) / 1.128379
    want = [A['far'].mean() + 3 * mr, A['far'].mean() - 3 * mr, A['far'].mean()]
    lab = await ev("(() => { const p = R.plots[0]; return [...p.box.querySelectorAll('.annotation-text')].map((e) => [e.textContent, e.getBoundingClientRect().right <= p.box.getBoundingClientRect().right + 1]); })()")
    said('the limits beside the chart', [q[0].split('=')[1] for q in lab[:3]], want, SD['far'])
    check('... are not cut', all(q[1] for q in lab) and len(lab) >= 6, True)
    row = (await ev("__rows('Limit Summaries')"))[0][1]
    said('... and in the table', [row[3], row[1], row[2]], want, SD['far'])

    print('windows')
    await ev("__report('bivariate', { y: ['far'], x: ['stamp'] })")
    r = await ev("""(async () => { SM.axis.open(R.plots.find((q) => q.box && q.box._fullLayout), 'yaxis'); await __until(() => D()); const A = R.plots.find((q) => q.box && q.box._fullLayout).box._fullLayout.yaxis;
      const out = [A.range.slice(), __field('Minimum').placeholder, __field('Maximum').placeholder, D().textContent]; await __away(); return out; })()""")
    said('Axis Settings: the ends of the axis as it is', r[1:3], sorted(r[0]), show['far'], 0.01)
    check('... in what it says, too', bool(re.search(r'from 10737418\d\d(\.\d+)? to 10737418\d\d', r[3])), True)
    r = await ev("""(async () => { const t = TRIPS; SM.app.closeReport(R); const c = (n) => t.col(n).id;
      const rep = SM.app.openReport(SM.platforms.get('fitmodel'), { roles: { y: [c('r')] }, options: { personality: 'mixed' }, effects: [{ cols: [c('t')], names: ['t'], nest: [], nestNames: [], random: false }, { cols: [c('s')], names: ['s'], nest: [], nestNames: [], random: true, rc: 1 }, { cols: [c('t')], names: ['t'], nest: [c('s')], nestNames: ['s'], random: true, rc: 1 }] }, t);
      window.R = rep; await new Promise((ok) => { rep.on('done', ok); }); await __done(rep);
      const find = (l) => { for (const q of l || []) { if (!q) continue; if (q.label === 'Simulate…') return q; const s = find(typeof q.submenu === 'function' ? q.submenu() : q.submenu); if (s) return s; } return null; };
      find([...R.body.querySelectorAll('.sm-ob')][0]._outline.menuItems()).action(); await __until(() => D()); __put('Number of Samples', '20'); __put('Random Seed', '11'); __button('OK').click();
      await __until(() => __ob('Simulated Power') || __toast(), 90000); const o = Object.entries(R.spec.options).find(([k]) => k.endsWith('simulate')); return [o && o[1].theta, o && o[1].beta, o && o[1].done, __toast()]; })()""")
    # (the covariance of the intercept at t = 0 and the slope is -1 but for the 11th digit: six digits of the fields are another model, or none)
    v = r[0] or [1, 1, 1, 1]
    ends = [v[0] + 2 * q * v[1] + q * q * v[2] for q in (A['t'].min(), A['t'].max())]
    check('Simulate of a mixed model draws from the model that was fitted: its variances within the times are positive and of the size of the data', all(0 < e < 100 for e in ends) and r[2] == 20, True)


# ---- every platform -----------------------------------------------------------------------------------------------------------
# What may be written short, and why.
SHORT = [
    (r'Axis Settings > .*', r'runs from 0 to ', 'an axis that begins at 0'),
    (r'Fit Group > Response w > (?:Parameter|Expanded|Indicator Parameterization) Estimates .*Intercept$', r'', 'a coefficient whose standard error is a tenth of it'),
]
PLATFORMS = r'''
__all.makeFar = function () {
  this.make(); const D = this.DAY, first = this.dates.col('x').values.reduce((a, b) => Math.min(a, b), Infinity), own = ['y', 'x', 'w', 'tt', 'v', 'xm', 'z'];
  const columns = this.dates.columns.map((c) => ({ name: c.name, dataType: c.dataType, modelingType: c.modelingType, valueOrder: c.valueOrder,
    values: own.includes(c.name) ? Array.from(c.values, (v, i) => (v == null || Number.isNaN(v) ? null : 1.7e9 + +((v - first) / D + (c.name === 'v' || c.name === 'tt' ? 0 : 0.01 * ((i * 37) % 100))).toFixed(2))) : Array.from(c.values, (v) => (typeof v === 'number' && Number.isNaN(v) ? null : v)) }));
  this.dates = new SM.Table({ name: 'far', columns }); SM.app.addTable(this.dates); return this.dates.nrows;
};
__all.bad = function (said) {
  const found = new Map(), add = (why, where, what) => { const k = `${why}: ${where}`; if (!found.has(k)) found.set(k, what); }, zero = new Set();
  for (const [where, text] of said) if (/\(field Minimum\)$/.test(where) && text.trim() === '0') zero.add(where.replace('Minimum', 'Maximum'));        // (an axis that begins at 0)
  for (const [where, text] of said) {
    if (/\bNaN\b|\bundefined\b|Invalid Date|\[object/.test(text)) add('no value', where, text);
    if (!zero.has(where) && /(?<![\d.])1[.,](?:7|69)\d*\s*(?:e\+?0?9(?!\d)|[BG](?!\w)|[×x·]\s*10)/.test(text)) add('written short', where, text);
  }
  return [...found];
};
// Labels of the graphs that run over an edge, by more than a pixel or two: [graph, label, by how many].
__all.edge = [];
{ const read = __all.read; __all.read = function (rep) {
    for (const p of rep.plots || []) {
      const gd = p.box, svg = gd && gd.querySelector && gd.querySelector('.main-svg'); if (!svg) continue; const S = svg.getBoundingClientRect();
      for (const e of gd.querySelectorAll('.main-svg text')) {
        if (e.closest('.hoverlayer') || !e.textContent.trim()) continue; const r = e.getBoundingClientRect(), s = getComputedStyle(e); if (!r.width || !r.height || s.visibility === 'hidden' || Number(s.opacity) === 0) continue;
        const over = Math.max(S.left - r.left, r.right - S.right, S.top - r.top, r.bottom - S.bottom); if (over > 1.8) this.edge.push([p.opts.title || '', e.textContent, Math.round(over)]);
      }
    }
    return read.call(this, rep); };
}
'''


async def platforms(page, names, todo, windows):
    t0 = time.time()
    for name in names:
        await page.ev('__all.edge.length = 0')
        try:
            r = await page.ev(f'__all.run({json.dumps({**todo[name], "windows": windows})})', timeout=150)
        except asyncio.TimeoutError:
            r = 'no answer'
        if isinstance(r, dict) and r.get('skipped'):
            continue
        said_ = name.split(' ', 1)[1]
        if not isinstance(r, dict):
            check(f'{said_}: it opens', r, 'done')
            continue
        check(f'{said_}: it opens and is drawn', [r['over'], r['errors'], r['undrawn']], ['done', [], []])
        check('... every number has the digits that tell it from the others', [q for q in r['bad'] if not any(re.search(w, q[0]) and re.search(t, q[1]) for w, t, _ in SHORT)][:6], [])
        check('... no field and no label is cut', [r['cut'][:4], (await page.ev('__all.edge'))[:4]], [[], []])
    print(f'    {len(names)} runs in {time.time() - t0:.0f} s')


async def main():
    args = sys.argv[1:]
    part = next((a for a in args if re.fullmatch(r'\d+of\d+', a)), None)
    windows = 'windows' in args
    words = [a for a in args if a not in (part, 'windows')]
    page = await open_page(f'{BASE}/smui.html', width=1500, height=1400)
    await wait_engine(page)
    if not words and (not part or part.startswith('1of')):
        await by_hand(page)
        await page.ev('window.R && SM.app.closeReport(R); window.R = null')
    for s in (GRAPHS_JS, every.hostile.HELPERS, every.HELPERS, PLATFORMS):
        await page.ev(s)
    check('the table far from zero', await page.ev('__all.makeFar()'), 72)
    ids = [i for i in await page.ev('SM.platforms.all().map((p) => p.id)') if i not in every.SKIP]
    todo = {n: j for n, j in every.runs(ids).items() if j['table'] == 'dates' and 'months' not in n}        # (bins of a month are for dates)
    names = [n for n in todo if all(w in n for w in words)]
    if part:
        k, n = map(int, part.split('of'))
        names = names[k - 1::n]
    await platforms(page, names, todo, windows)
    check('no script error', [page.errors, [s for s in page.console if not s.startswith('[python]')]], [[], []])
    await page.close()
    return check.done()


if __name__ == '__main__':
    sys.exit(asyncio.run(main()))
