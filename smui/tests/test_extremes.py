#!/usr/bin/env python3
"""Numbers at the edges, each against a reference of its own: differences of
decimal numbers that are ties but for rounding, parameters much smaller than
1, a regressor in the tens of trillions, counts that are not overdispersed,
strong effects, lifetimes a millionth long or all but the same, proportions
close together, columns that are constant or copies of each other.

    python3 smui/tests/test_extremes.py

(test_units.py has the platforms over columns in other units, test_dates.py
over dates.)
"""
import contextlib
import io
import math
import multiprocessing
import os
import re
import sys
import tempfile
import time
import warnings

import numpy as np
import pandas as pd
from scipy import integrate, special, stats

from backend import Checks, call, table

warnings.simplefilter('ignore')
check = Checks()


def run(code, columns):
    """A shown code beside the table's CSV: (its variables, what it prints)."""
    import matplotlib
    matplotlib.use('Agg')
    ns, here, out = {}, os.getcwd(), io.StringIO()
    with tempfile.TemporaryDirectory(prefix='smui-extremes-') as tmp:
        pd.DataFrame(columns).to_csv(os.path.join(tmp, 'data.csv'), index=False)
        os.chdir(tmp)
        try:
            with contextlib.redirect_stdout(out):
                exec(compile(code.replace('plt.show()', ''), 'code', 'exec'), ns)   # noqa: S102 (the page's own code)
        finally:
            os.chdir(here)
    return ns, out.getvalue()


def apart(a, b):
    """The greatest relative difference of two lists of numbers."""
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    return float(np.max(np.abs(a - b) / np.maximum(np.abs(b), 1e-300)))


def rows(res, *names):
    return [[q[n] for n in names] for q in res]


rng = np.random.default_rng(20261225)

# ---- ties among differences of decimal numbers ----------------------------------------------------------------------------------
worst, plain, told = [0.0, 0.0, 0], 0, 0
for k in range(60):
    dec, n = k % 5, int(rng.integers(8, 40))
    a = rng.integers(900, 1100, n)
    b, mu = a + rng.integers(-9, 12, n), int(np.median(a))
    A, B, M = [[float(f'{v / 10 ** dec:.{dec}f}') for v in w] for w in (a, b, [mu])]
    r, r1 = call('matchedpairs.analyze', table=table({'a': A, 'b': B}), y1='a', y2='b'), call('distribution.test_mean', table=table({'a': A}), column='a', mu=M[0])
    want, want1 = [stats.wilcoxon(d[d != 0]).pvalue for d in ((b - a).astype(float), (a - mu).astype(float))]      # of the whole numbers, which know no rounding
    worst[0], worst[1] = max(worst[0], abs(r['wilcoxon']['p_two'] - want)), max(worst[1], abs(r1['wilcoxon']['p_two'] - want1))
    d = np.asarray(B) - A
    plain += abs(stats.wilcoxon(d[d != 0]).pvalue - want) > 1e-9
    if k < 15:
        cols = {'a': A, 'b': B}
        for code, w in ((r['code'], want), (r1['code'], want1)):
            said = [float(v) for v in re.findall(r'pvalue=(?:np\.float64\()?([0-9.e-]+)', run(code, cols)[1])]
            told += not any(abs(v - w) < 1e-9 for v in said)
check.near('Matched Pairs, decimals: the signed-rank test is that of the same pairs as whole numbers', worst[0], 0.0, abs_=1e-9)
check.near('Test Mean: so is its own', worst[1], 0.0, abs_=1e-9)
check('... and that of the shown codes', told, 0)
check('... where the plain difference of the numbers gives another p-value for most', plain > 30, True)
r = call('matchedpairs.analyze', table=table({'a': [1.0, 2.0, 3.0, 4.0, 5.0], 'b': [1.5, 2.25, 4.0, 4.0, 7.0]}), y1='a', y2='b')
check('... differences without such ties: the code rounds nothing', '.round(' in r['code'], False)
check('... a pair of equal numbers is left out of the signs', (r['sign']['n'], r['sign']['n_pos']), (4, 4))

# ---- parameters much smaller than 1 ---------------------------------------------------------------------------------------------
n = 60
x = np.sort(rng.uniform(0, 50, n))
y = 3 + 7 * np.exp(-0.09 * x) + rng.normal(0, .2, n)
said = {}
for sx, sy, k0 in ((1, 1, 0.1), (8.64e7, 1, 1e-9), (1e10, 1e-6, 1e-11), (1, 1e-9, 0.1)):
    for method in ('lm', 'trf'):
        cols = {'x': (x * sx).tolist(), 'y': (y * sy).tolist()}
        r = call('nonlinear.fit', table=table(cols), y='y', model='a + b * exp(-k * :x)', start={'a': 2 * sy, 'b': 5 * sy, 'k': k0}, method=method, ci=True, plot={'size': [480, 320]})
        unit = np.array([sy, sy, 1 / sx])
        by = {q['parameter']: q for q in r['estimates']['rows']}
        got = np.array([[by[p]['estimate'], by[p]['se']] for p in 'abk']) / unit[:, None]
        band = (np.asarray(r['curve']['upper'], dtype=float) - np.asarray(r['curve']['y'], dtype=float)) / sy
        if not said:
            said['got'], said['band'] = got, band
            continue
        check.near(f'Nonlinear ({method}), X x {sx:g}, Y x {sy:g}: the estimates and standard errors', apart(got, said['got']), 0.0, abs_=1e-5)
        check.near('... the confidence curves', apart(band, said['band']), 0.0, abs_=1e-5)
        ns, _ = run(r['code'], cols)
        order = [r['params'].index(p) for p in 'abk']
        check.near('... and the shown code\'s', apart(np.column_stack([np.asarray(ns['fit'].x)[order], np.sqrt(np.diag(ns['cov']))[order]]) / unit[:, None], got), 0.0, abs_=1e-5)
        ns, _ = run(r['plot_code'], cols)
        check.near('... and the graph\'s', max(apart(ns['fy'], r['curve']['y']), apart(ns['tq'] * ns['se'] / sy, band)), 0.0, abs_=1e-5)
r = call('nonlinear.fit', table=table({'x': x.tolist(), 'y': y.tolist()}), y='y', model='a + b * exp(-k * :x)', start={'a': 2, 'b': 5, 'k': 0.1})
check('... parameters of an ordinary size: the plain call', 'fit = least_squares(lambda p: (model(p, d) - d["y"]), x0=[2.0, 5.0, 0.1], method=\'lm\')' in r['code'], True)

# ---- peaks in groups: a width has no sign -----------------------------------------------------------------------------------------
x = np.tile(np.linspace(0, 9, 40), 2)
g = np.repeat(['a', 'b'], 40)
for key, f, width in (('gaussian', lambda c: 7 * np.exp(-0.5 * ((x - c) / 1.5) ** 2), 'Growth Rate'), ('lorentzian', lambda c: 7 * 1.5 ** 2 / ((x - c) ** 2 + 1.5 ** 2), 'Growth Rate')):
    y = f(np.where(g == 'a', 4.0, 5.0)) + rng.normal(0, .15, 80)
    r = call('fitcurve.fit', table=table({'x': x.tolist(), 'y': y.tolist(), 'g': g.tolist()}), y='y', x='x', model=key, group='g', parallel=True)
    w = [q['estimate'] for G in r['groups'] for q in G['estimates'] if q['parameter'] == width]
    P = {q['parameter']: q['estimate'] for q in r['parallel']['estimates']}
    check(f'{key} peaks: the width above zero in both groups', all(1.2 < v < 1.8 for v in w), True)
    check(f'... and the parallel curves are found (the centres 4 and 5)', [round(P['Critical Point[a]'], 0), round(P['Critical Point[b]'], 0), r['parallel']['F'] < 10], [4.0, 5.0, True])

# ---- Multiple Imputation with a regressor in the tens of trillions ------------------------------------------------------------------
n = 120
x, z = 20000 + 300 * rng.random(n), rng.normal(0, 1, n)
h = np.array(['a', 'b'])[((x - 20150) / 150 + z + rng.logistic(0, 1, n) > 0).astype(int)]
holed = [None if i % 9 == 0 else float(v) for i, v in enumerate(x)]
for resp, yv in (('y', (x + z + rng.normal(0, 2, n)).tolist()), ('h', h.tolist())):
    res = []
    for s in (1.0, 1e9):
        cols = {'x': [None if v is None else v * s for v in holed], 'z': z.tolist(), resp: yv}
        r = call('mi.fit', table=table(cols), columns=[resp, 'x', 'z'], response=resp, effects=[['x'], ['z']], m=5)
        A = r['analysis']
        res.append([np.array(rows(A[k]['rows'], 'estimate', 'se')) * np.array([[1], [s], [1]]) for k in ('pooled', 'cc')])
    check.near(f'Multiple Imputation of {resp} on x in units of a billion: the pooled estimates', apart(res[1][0], res[0][0]), 0.0, abs_=1e-6)
    check.near('... and those of the complete cases', apart(res[1][1], res[0][1]), 0.0, abs_=1e-6)
    ns, _ = run(r['code'], cols)
    for k, f in (('pooled', 'res'), ('cc', 'cc')):
        check.near(f'... the shown code\'s ({k})', apart(np.column_stack([np.asarray(ns[f].params), np.asarray(ns[f].bse)]), rows(A[k]['rows'], 'estimate', 'se')), 0.0, abs_=1e-6)


# ---- counts no more variable than a Poisson's -------------------------------------------------------------------------------------
def _asked(send, fn, kw, cols):
    send.send(call(fn, table=table(cols), **kw))


def within(seconds, fn, cols, **kw):
    """The result of a call made in a process of its own, or None where it takes longer: a loop inside scipy does not end for an alarm."""
    here, there = multiprocessing.get_context('fork').Pipe(False)
    p = multiprocessing.get_context('fork').Process(target=_asked, args=(there, fn, kw, cols))
    p.start()
    out = here.recv() if here.poll(seconds) else None
    p.join(5) if out is not None else p.kill()
    return out


n = 150
x = rng.uniform(0, 4, n)
even = rng.binomial(6, special.expit(-0.5 + 0.4 * x)).astype(float)       # binomial: less variable than Poisson's
import statsmodels.api as sm  # noqa: E402
ref = sm.GLM(even, sm.add_constant(x), family=sm.families.Poisson()).fit()
for s in (1.0, 1e6, 1e-6):
    cols = {'x': (x * s).tolist(), 'y': even.tolist()}
    r = within(60, 'fitmodel.glm', cols, y='y', effects=[['x']], dist='negbin')
    check(f'negative binomial, counts of an underdispersed kind, x in units of {s:g}: an answer within the minute', r is not None and not r.get('error'), True)
    if r and not r.get('error'):
        got = np.array(rows(r['estimates'][:2], 'estimate', 'se'))
        got[1] *= s
        check.near('... the Poisson regression\'s estimates and standard errors', apart(got, np.column_stack([ref.params, ref.bse])), 0.0, abs_=1e-4)
    r = within(60, 'counts.fit', cols, y='y', x=['x'], model='nb2')
    check('... Count Regression\'s too', r is not None and not r.get('error'), True)


# ---- the exact interval of a strong effect ------------------------------------------------------------------------------------------
def nct_cdf(t, df, lam):
    """P(T <= t) of the noncentral t by quadrature over the chi distribution of the denominator."""
    f = lambda s: special.ndtr(t * s - lam) * stats.chi.pdf(s * math.sqrt(df), df) * math.sqrt(df)   # noqa: E731
    w = 1 / math.sqrt(2 * df)
    return integrate.quad(f, max(0.0, 1 - 12 * w), 1 + 12 * w, epsabs=1e-13, epsrel=1e-12, limit=400)[0]


for want_t, n in ((-4.0, 31), (13.0, 12), (-25.0, 72), (60.0, 40)):
    v = rng.normal(size=n)
    v = (v - v.mean()) / v.std(ddof=1)
    v = v + want_t / math.sqrt(n)                   # a one-sample t statistic of exactly want_t against 0
    cols = {'v': v.tolist()}
    for alpha in (0.05, 0.01):
        r = call('distribution.effect', table=table(cols), column='v', mu=0.0, alpha=alpha)
        q = r['table']['rows'][0]
        lo, hi = q['lower'] * math.sqrt(n), q['upper'] * math.sqrt(n)
        check.near(f't = {want_t:g} on {n - 1} DF: the lower limit of the noncentrality at {alpha}', nct_cdf(want_t, n - 1, lo), 1 - alpha / 2, abs_=1e-7)
        check.near('... and the upper', nct_cdf(want_t, n - 1, hi), alpha / 2, abs_=1e-7)
        ns, _ = run(r['code'], cols)
        check.near('... those of the shown code', apart([ns['lo'], ns['hi']], [q['lower'], q['upper']]), 0.0, abs_=1e-6)

# ---- lifetimes of a millionth, and all but the same -----------------------------------------------------------------------------------
n = 80
w, cens = rng.weibull(2.0, n), (rng.random(n) < .25).astype(float)
for what, t in (('of about a millionth', w * 1e-6 + 1e-8), ('close to a thousand', 1000 + w * 0.5), ('close to a million', 1e6 + w * 0.5)):
    cols = {'t': t.tolist(), 'c': cens.tolist()}
    r = call('survival.fit_groups', table=table(cols), time='t', censor='c', dists=['weibull', 'lognormal'])
    lines = [[float(v) for v in re.findall(r'[-+]?\d+\.?\d*(?:e[-+]?\d+)?', ln.replace('np.float64', ''))] for ln in run(r['code'], cols)[1].strip().split('\n') if ln.strip()]
    for q, printed in zip(r['fits'], lines):
        F = q['fit'][0]
        mu, sigma = (math.log(printed[-1]), 1 / printed[0]) if q['dist'] == 'weibull' else (math.log(printed[-1]), printed[0])
        lp = (np.log(t) - F['mu']) / F['sigma']          # the likelihood at the report's estimates is no lower than close by
        e = cens == 0
        ll = lambda m, s, d=q['dist']: float(np.sum((lambda u: np.where(e, (u - np.exp(u) if d == 'weibull' else stats.norm.logpdf(u)) - math.log(s), -np.exp(u) if d == 'weibull' else stats.norm.logsf(u)))((np.log(t) - m) / s)))   # noqa: E731
        top = ll(F['mu'], F['sigma'])
        check(f'lifetimes {what}, {q["dist"]}: the estimates have the greatest likelihood', all(ll(F['mu'] + a * F['sigma'], F['sigma'] * b) <= top + 1e-7 for a in (-.02, 0, .02) for b in (.98, 1, 1.02)), True)
        check.near('... and the shown code prints them', max(abs(mu - F['mu']) / F['sigma'], abs(sigma / F['sigma'] - 1)), 0.0, abs_=1e-3)

# ---- Fit All ---------------------------------------------------------------------------------------------------------------------------
for what, v in (('proportions close together', 0.5 + 1e-4 * rng.normal(size=50)), ('small proportions', 1e-6 * rng.random(50)), ('a constant column', np.full(20, 3.0)), ('numbers of a billionth', 1e-9 * rng.normal(5, 1, 50))):
    start = time.process_time()
    r = call('distribution.fit_all', table=table({'v': v.tolist()}), column='v')
    check(f'Fit All of {what}: an answer', bool(r.get('fits')) or 'constant' in str(r.get('error', '')) or 'same' in str(r.get('error', '')), True)
a = rng.normal(5, 1, 50)
one, two = (call('distribution.fit', table=table({'v': (a * s).tolist()}), column='v', dist='normal2') for s in (1.0, 1e-9))
check.near('a mixture of two normals of numbers of a billionth: the same as in ones', two['loglik'] + 50 * math.log(1e-9), one['loglik'], abs_=1e-4)

# ---- columns that are constant, or copies ----------------------------------------------------------------------------------------------
a = rng.normal(size=40)
b = a + rng.normal(size=40)
for what, c in (('a constant column', np.full(40, 5.0)), ('a copy of another in other units', 2 * a), ('the sum of the others', a + b)):
    cols = {k: [None if i == j else float(q) for i, q in enumerate(v)] for j, (k, v) in enumerate((('a', a), ('b', b), ('c', c)))}
    r = call('tables.impute', table=table(cols), columns=['a', 'b', 'c'], method='mvn')
    check(f'Multivariate Normal imputation beside {what}: no error', r.get('error'), None)
    if not r.get('error'):
        got = next(q for q in r['columns'] if q['name'] == 'c')['values'][2]
        check.near('... and the empty cell of that column has what the others say', got, float(c[2]), abs_=1e-3)

sys.exit(check.done())
