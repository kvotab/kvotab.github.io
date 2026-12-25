#!/usr/bin/env python3
"""Numbers at the edges, each against a reference of its own: differences of
decimal numbers that are ties but for rounding, parameters much smaller than
1, a regressor in the tens of trillions, counts that are not overdispersed,
strong effects, lifetimes a millionth long or all but the same, proportions
close together, columns that are constant or copies of each other, sample
sizes for tiny differences and for one-sided tests, weights that add up to 1,
designs, limits and trees in units of a billionth, a model whose search goes
astray from the plain start, penalized fits of predictors that are all but the
same, counts of tens of millions.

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
    check('... and the parallel curves are found (the centres 4 and 5)', [round(P['Critical Point[a]'], 0), round(P['Critical Point[b]'], 0), r['parallel']['F'] < 10], [4.0, 5.0, True])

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

# ---- sample sizes, differences to detect and power in small units ------------------------------------------------------------------
POWER = (('one_mean', 'diff', lambda s: dict(sd=s), 1), ('two_means', 'diff', lambda s: dict(sd=s), 1), ('one_var', 'dvar', lambda s: dict(var0=s ** 2), 2), ('poisson', 'dlam', lambda s: dict(lam0=s), 1))
for kind, what, given, by in POWER:
    n, first = 24.0, None
    for s in (1.0, 1e-7, 1e-12, 1e9):
        size = n / s if kind == 'poisson' else n                           # (as many counts expected in every unit)
        r = call('power.compute', situation=kind, n=size, power=0.9, **given(s))
        d = r['values'][what] / s ** by
        first = d if s == 1.0 else first
        check.near(f'{kind}: the difference to detect, numbers of about {s:g}', d, first, rel=1e-9)
        check.near('... has the power asked for', call('power.compute', situation=kind, n=size, **{what: r['values'][what]}, **given(s))['values']['power'], 0.9, abs_=1e-9)
        check.near('... and is that of the graph\'s code', run(r['plot_code']['n'], {'a': [1]})[0][what] / s ** by, d, rel=1e-9)

# ---- the exact power of a one-sided test: its rejection region is on its own side -----------------------------------------------------
for p0, p1, n in ((0.01, 0.05, 100), (0.1, 0.2, 50), (0.99, 0.95, 100), (0.4, 0.3, 80)):
    side = 'greater' if p1 > p0 else 'less'
    region = [k for k in range(n + 1) if stats.binomtest(k, n, p0, alternative=side).pvalue <= 0.05]
    want = float(stats.binom.pmf(region, n, p1).sum())
    r = call('power.compute', situation='one_prop', sides=1, p0=p0, p1=p1, n=n)
    check.near(f'a proportion of {p0:g} against {p1:g}, one-sided, n = {n}: the exact power is the probability of the counts that binomtest rejects', r['rows'][0][1], want, abs_=1e-12)
    check.near('... the shown code prints it', float(run(r['code'], {'a': [1]})[1].split()[-1]), want, abs_=1e-12)
    ns, _ = run(r['plot_code']['n'], {'a': [1]})
    check.near('... and so does the graph\'s', ns['exact'](p1, n), want, abs_=1e-12)


def exact_power(kind, n, v0, v1, level):
    """The power of the exact test of v0 against v1 on the side of v1, for an array of sizes, from the distribution of the count."""
    up, d = v1 > v0, (lambda v: stats.binom(n, v)) if kind == 'one_prop' else (lambda v: stats.poisson(n * v))
    if up:
        k = d(v0).isf(level) + 1
        return d(v1).sf(k - 1)
    k = d(v0).ppf(level)
    return d(v1).cdf(np.where(d(v0).cdf(k) <= level, k, k - 1))


for kind, v0, v1 in (('one_prop', 0.01, 0.05), ('one_prop', 0.3, 0.2), ('one_prop', 2e-4, 5e-4), ('poisson', 0.01, 0.03), ('poisson', 2.0, 1.4), ('poisson', 5e-4, 1e-4)):
    given = dict(p0=v0, p1=v1) if kind == 'one_prop' else dict(lam0=v0, dlam=v1 - v0)
    r = call('power.compute', situation=kind, sides=1, power=0.9, **given)
    n = np.arange(1, int(6 * r['values']['n']) + 40)
    ok = exact_power(kind, n, v0, v1, 0.05) >= 0.9
    found = [int(v) for k, v, *_ in r['rows'] if 'exact' in k]
    check(f'{kind}, {v0:g} against {v1:g}: the smallest size with the exact power{", and the one from which all have it" if kind == "one_prop" else ""}, from every size',
          found, [int(n[np.argmax(ok)]), int(n[np.flatnonzero(~ok)[-1]]) + 1][:len(found)])
for kind, v0, v1 in (('poisson', 1e-6, 2e-6), ('one_prop', 1e-6, 5e-7), ('one_prop', 0.5, 0.501)):      # sizes of millions: too many to go through
    given = dict(p0=v0, p1=v1) if kind == 'one_prop' else dict(lam0=v0, dlam=v1 - v0)
    r = within(60, 'power.compute', {'a': [1]}, situation=kind, sides=1, power=0.9, **given)
    check(f'{kind}, {v0:g} against {v1:g}: an answer within the minute', bool(r), True)
    if r:
        n = next(int(v) for k, v, *_ in r['rows'] if 'exact' in k)
        near = np.unique(np.concatenate([np.arange(max(1, n - 3000), n), np.linspace(1, n - 1, 4000).astype(int)]))
        check('... its smallest size has the exact power, and none before it does', (bool(exact_power(kind, n, v0, v1, 0.05) >= 0.9), bool(np.any(exact_power(kind, near, v0, v1, 0.05) >= 0.9))), (True, False))

# ---- weights that add up to 1 or less --------------------------------------------------------------------------------------------------
a = rng.normal(size=(30, 3))
cols = {'a': a[:, 0].tolist(), 'b': (a[:, 0] + a[:, 1]).tolist(), 'c': a[:, 2].tolist(), 'g': (['u', 'v'] * 15), 'w': [1 / 30] * 30}
for fn, kw in (('multivariate.fit', dict(columns=['a', 'b', 'c'])), ('pca.fit', dict(columns=['a', 'b', 'c'])), ('kmeans.fit', dict(columns=['a', 'b', 'c'], k_min=2)),
               ('discriminant.fit', dict(y=['a', 'b'], x='g')), ('bivariate.bivariate', dict(y='a', x='b')), ('bivariate.density_ellipse', dict(y='a', x='b'))):
    try:
        said = call(fn, table=table(cols), weight='w', **kw).get('error')
    except ValueError as e:
        said = str(e)
    check(f'{fn}: weights that add up to 1 leave no variance, and the message says so', 'the weights add up to 1,' in str(said), True)

# ---- designs, limits, profiles and trees in small units ----------------------------------------------------------------------------
low, high = 1.23456789e-9, 6.789e-9
for fn, kw in (('doe.full_factorial', dict(center_points=2)), ('doe.rsm', dict(design='ccd:rotatable')), ('doe.space_filling', dict(n_runs=12))):
    coded = []
    for lo, hi in ((low, high), (-1.0, 1.0)):
        r = call(fn, factors=[{'name': 'q', 'low': lo, 'high': hi}, {'name': 'k', 'low': 1.0, 'high': 3.0}], seed=5, **kw)
        q = np.array(next(c for c in r['columns'] if c['name'] == 'q')['values'], dtype=float)
        coded.append((q - lo) / (hi - lo))
        if lo == low and fn == 'doe.full_factorial':
            check(f'{fn}, a factor of a billionth: its low and high values as they were typed', (float(q.min()), float(q.max())), (low, high))
    check.near(f'{fn}: the runs of a factor of a billionth lie where those of a coded one do', float(np.abs(coded[0] - coded[1]).max()), 0.0, abs_=1e-9)

n = 90
a, u = rng.lognormal(0.5, 0.4, n), rng.normal(size=n)
for s in (1.0, 2.0 ** -45):
    cols = {'v': (a * s).tolist(), 'sub': [int(i // 5) if i < 60 else 12 + int((i - 60) // 3) for i in range(n)]}
    r = call('quality.capability', table=table(cols), columns=['v'], specs={'v': {'lsl': 0.2 * s, 'usl': 5 * s}}, dist={'v': 'lognormal'}, plot={})
    c = r['columns'][0] if 'columns' in r else r[0]
    X, D = np.asarray(c['curve']['x'], dtype=float) / s, np.asarray(c['curve']['pdf'], dtype=float) * s
    L = call('quality.control_chart', table=table(cols), y='v', subgroup='sub', chart='xbar_s')['limits']
    lines = [[q[k] is None for k in ('lcl', 'ucl')] for q in (L['rows'] if isinstance(L, dict) else L)]
    if s == 1.0:
        first, lines1 = (X, D), lines
    check(f'Process Capability, a lognormal fit of numbers of about {s:.0e}: the curve runs upward from above 0', (bool(np.all(np.diff(X) > 0)), bool(X[0] > 0)), (True, True))
    check.near('... and is the same curve', max(apart(X, first[0]), float(np.abs(D - first[1]).max())), 0.0, abs_=1e-9)
    check('Control Chart with subgroups of two sizes: no single limit', (lines, all(any(q) for q in lines)), (lines1, True))

from smui import profile as pf  # noqa: E402
ds = [pf.desirability({'goal': 'target', 'points': [[0, 0.1], [5 * s, 1.0], [5 * s, 1.0], [10 * s, 0.1]]}, np.linspace(0, 10, 21) * s) for s in (1.0, 1e-12)]
check.near('a desirability function with two points at one place, of a response of 1e-12: the same as in ones', float(np.abs(ds[0] - ds[1]).max()), 0.0, abs_=1e-6)
far = pf.desirability({'goal': 'target', 'points': [[1e9, 0.1], [1e9 + 5, 1.0], [1e9 + 5, 1.0], [1e9 + 10, 0.1]]}, 1e9 + np.linspace(0, 10, 21))
check.near('... and of one a thousand million away from zero', float(np.abs(ds[0] - far).max()), 0.0, abs_=1e-6)

n = 120
x, z, w = rng.uniform(0, 4, n), rng.normal(size=n), rng.uniform(.5, 2, n)
y = np.where(x > 2, 3.0, 1.0) + 0.5 * (z > 0) + rng.normal(0, .3, n)
trees = []
for s in (1.0, 2.0 ** -45):
    r = call('partition.fit', table=table({'y': y.tolist(), 'x': x.tolist(), 'z': z.tolist(), 'w': (w * s).tolist()}), y='y', x=['x', 'z'], weight='w', steps=[{'op': 'split'}, {'op': 'split'}])
    trees.append([(q['label'], q['count'], (q.get('split') or {}).get('column')) for q in r['nodes']])
check('Partition: the tree with weights of a trillionth is that of the weights', (trees[1], len(trees[0])), (trees[0], 5))

curve = np.array([[math.sin(q / 4) * rng.uniform(.8, 1.2) + rng.normal(0, .1) for q in range(8)] for _ in range(30)])
hd = [call('graph.hdr', table=table({f'c{j}': (curve[:, j] * s).tolist() for j in range(8)}), y=[f'c{j}' for j in range(8)]) for s in (1.0, 2.0 ** -45)]
check.near('HDR boxplot of curves of a trillionth: the modal curve is that of the curves', float(np.abs(np.asarray(hd[1].get('modal') or [9.0] * 8) * 2.0 ** 45 - np.asarray(hd[0]['modal'])).max()), 0.0, abs_=1e-6)

# ---- a model without an effect whose search goes astray from the plain start ------------------------------------------------------------
from scipy import optimize  # noqa: E402
x = np.round(4 * np.random.default_rng(3).random(90), 3)
z = np.random.default_rng(4).normal(size=90)
y = np.where(np.random.default_rng(5).random(90) < 1 / (1 + np.exp(-(-1 + 1.8 * x - 0.4 * x ** 2 + 0.5 * z))), 1.0, 0.0)
c = x - x.mean()
X = np.column_stack([np.ones(90), x, c ** 2, c ** 3, z])


def nll(b, X):
    """Minus the log-likelihood of the complementary log-log model."""
    u = np.exp(np.clip(X @ b, -700, 30))
    return float(np.sum(np.where(y > 0, -np.log(-np.expm1(-u) + 1e-300), u)))


full = optimize.minimize(nll, np.r_[-.5, np.zeros(4)], args=(X,), method='BFGS', options={'gtol': 1e-9})
r = call('fitmodel.glm', table=table({'y': [str(int(v)) for v in y], 'x': x.tolist(), 'z': z.tolist()}, types={'y': 'nominal'}), y='y', effects=[['x'], ['x', 'x'], ['x', 'x', 'x'], ['z']], dist='binomial', link='cloglog', target='1')
for j, q in enumerate(r['effect_tests'], 1):
    keep = [k for k in range(5) if k != j]
    want = 2 * (min(optimize.minimize(nll, s, args=(X[:, keep],), method='BFGS', options={'gtol': 1e-9}).fun for s in (full.x[keep], np.r_[-.5, np.zeros(3)])) - full.fun)
    check.near(f'complementary log-log model with a cube: the likelihood ratio of {q["source"]}, from the two maxima', q['lr'] if q['lr'] is not None else 1e9, want, abs_=1e-5)

# ---- penalized fits of predictors that are all but the same ------------------------------------------------------------------------------
n = 300
u, q, draw, noise = rng.normal(size=n), rng.normal(size=n), rng.random(n), rng.normal(size=n)
MEAN = {'normal': lambda e: e, 'binomial': special.expit, 'poisson': np.exp}


def short_of_the_optimum(dist, y, Z, r, L1):
    """How far the slopes of the loss are from what they are at a penalized fit's optimum: the penalty's in the terms in it, none greater
    in the others; the most along the path, as a share of its first penalty. (The squared part is of the estimates in units of the
    standard deviation of a normal response.)"""
    worst, B = 0.0, np.array([c['values'] for c in r['path']['coefs']], dtype=float).T
    for lam, b in zip(r['path']['alpha'], B):
        e = Z @ b
        a = y.mean() if dist == 'normal' else optimize.brentq(lambda a: np.sum(y - MEAN[dist](a + e)), -40, 40, xtol=1e-15, rtol=1e-15)
        slope = Z.T @ (y - MEAN[dist](a + e)) / len(y) - lam * (1 - L1) * b / (y.std() if dist == 'normal' else 1)
        worst = max(worst, float(np.max(np.where(b != 0, np.abs(slope - lam * L1 * np.sign(b)), np.maximum(np.abs(slope) - lam * L1, 0)))))
    return worst / r['path']['alpha'][0]


for eps in (3.0, 0.03, 1e-3, 1e-6):
    w = u + eps * noise
    for dist, L1 in (('normal', 1.0), ('normal', 0.5), ('binomial', 1.0), ('poisson', 1.0), ('poisson', 0.9)):
        e = 0.8 * u - 0.5 * w + 0.4 * q
        y = 50 + 20 * e + 5 * rng.normal(size=n) if dist == 'normal' else (draw < special.expit(e)).astype(float) if dist == 'binomial' else stats.poisson.ppf(draw, np.exp(0.5 + 0.5 * e))
        X = np.column_stack([u, w, q])
        cols = {'y': y.tolist(), 'u': u.tolist(), 'w': w.tolist(), 'q': q.tolist()}
        with warnings.catch_warnings(record=True) as said:
            warnings.simplefilter('always')
            r = call('fitmodel.penreg', table=table(cols), y='y', effects=[['u'], ['w'], ['q']], dist=dist, method='lasso' if L1 == 1 else 'enet', enet_alpha=L1, n_grid=12)
        lab = f'{"lasso" if L1 == 1 else f"elastic net ({L1:g})"}, {dist}, predictors with a correlation of {np.corrcoef(u, w)[0, 1]:.13g}'
        off = short_of_the_optimum(dist, y, (X - X.mean(axis=0)) / X.std(axis=0), r, L1)
        check(f'{lab}: every fit of the path is at its optimum (off by {off:.0e}), and no warning', (off < 1e-9, [str(v.message) for v in said if 'Penalized' in str(v.message)]), (True, []))
        ns, _ = run(r['plot_code']['path'], cols)
        want = np.array([c['values'] for c in r['path']['coefs']], dtype=float).T
        check.near('... the shown code\'s are the same', float(np.max(np.abs(ns['P_'] - want)) / np.max(np.abs(want))), 0.0, abs_=1e-7)
        if eps > 1e-4:
            check(f'... it {"goes on from statsmodels\' estimate by linear systems" if eps < 1 else "is statsmodels\' alone"}', 'exact_fit' in r['plot_code']['path'], eps < 1)

# ---- Fit Model's negative binomial: counts of tens of millions, a variance some times the mean ---------------------------------------------
n = 400
x = np.round(rng.uniform(0, 2, n), 2)
X = np.column_stack([np.ones(n), x])
for mean, alpha in ((5.0, 0.3), (2e7, 1e-6), (2e7, 5e-8), (2e7, 0.2)):
    mu = mean * np.exp(0.5 * (x - 1))
    y = rng.negative_binomial(1 / alpha, 1 / (1 + alpha * mu)).astype(float)
    cols = {'y': y.tolist(), 'x': x.tolist()}
    r, c = call('fitmodel.glm', table=table(cols), y='y', effects=[['x']], dist='negbin'), call('counts.fit', table=table(cols), y='y', x=['x'], model='nb2')
    lab = f'negative binomial, a mean of {mean:g}, a variance {1 + alpha * mean:g} times that'
    got = np.array(rows(r['estimates'], 'estimate', 'se'), dtype=float)
    # the standard errors by the expected information, X' diag(mu / (1 + alpha mu)) X: those of the likelihood differ by the draw
    V = np.linalg.inv((X.T * (mu / (1 + alpha * mu))) @ X)
    check(f'{lab}: Fit Model has alpha, and the standard errors are of the size they should be (at most {np.max(np.abs(got[:2, 1] / np.sqrt(np.diag(V)) - 1)):.0%} off)',
          (len(got), bool(np.all(np.abs(got[:2, 1] / np.sqrt(np.diag(V)) - 1) < 0.2))), (3, True))
    check.near('... and the numbers of Count Regression', apart(got, rows([*c['estimates']['count']['rows'], *c['estimates']['alpha']['rows']], 'estimate', 'se')), 0.0, abs_=1e-6)
    ns, _ = run(r['code'], cols)
    said = np.column_stack([np.asarray(ns['fit'].params), np.asarray(ns['fit'].bse)])
    check.near('... the shown code\'s', apart(said, got), 0.0, abs_=1e-6)
    size = 1 / got[2, 0]
    top = lambda b: math.fsum(stats.nbinom.logpmf(y, 1 / b[2], 1 / (1 + b[2] * np.exp(X @ b[:2]))))   # noqa: E731
    l0 = top(got[:, 0])
    check('... the likelihood falls off to all sides', all(top(got[:, 0] + s * 0.1 * got[:, 1] * np.eye(3)[j]) < l0 for j in range(3) for s in (1, -1)), True)
    # robust standard errors: the sandwich of the rows' own derivatives, by differences of the likelihood of each row
    rows_ll = lambda b: stats.nbinom.logpmf(y, 1 / b[2], 1 / (1 + b[2] * np.exp(X @ b[:2])))   # noqa: E731
    robust = call('fitmodel.glm', table=table(cols), y='y', effects=[['x']], dist='negbin', robust={'type': 'HC0'})
    d = np.array([(rows_ll(got[:, 0] + h) - rows_ll(got[:, 0] - h)) / (2 * h.max()) for h in np.diag(0.02 * got[:, 1])]).T
    check('... with robust standard errors: an answer', robust.get('error'), None)
    if not robust.get('error'):
        V = np.linalg.inv((X.T * (mu / (1 + alpha * mu))) @ X)
        meat = d[:, :2].T @ d[:, :2]
        check.near('... of the size of the sandwich', apart(rows(robust['estimates'][:2], 'se'), np.sqrt(np.diag(V @ meat @ V))[:, None]), 0.0, abs_=0.25)
        ns, _ = run(robust['code'], cols)

# ---- counts about 100,000 with no more variation than a Poisson's: Count Regression's search ends ---------------------------------------------
x = np.round(rng.uniform(0, 2, 600), 2)
y = rng.poisson(1e5 * np.exp(0.5 * (x - 1))).astype(float)
cols = {'y': y.tolist(), 'x': x.tolist()}
for key in ('nb1', 'nb2', 'gp'):
    r = within(100, 'counts.fit', cols, y='y', x=['x'], model=key)
    check(f'counts about 100,000 without extra variation, {key}: an answer', r is not None and not r.get('error'), True)

sys.exit(check.done())
