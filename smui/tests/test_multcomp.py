"""Every pair of many levels at once (smui/py/smui/multcomp.py), and the reports
of Bivariate Analysis that are made with it.

What it computes for all pairs together is compared with what takes one pair,
or one integral, at a time: scipy's studentized_range and dunnett, Dunnett's
tables, statsmodels' rank_compare_2indep and test_poisson_2indep, integrals and
convolutions written here another way, every difference of two levels, every set
of levels. Then the reports of hundreds of levels: how many pairs they have, in
which order, what is left out and what the notes say of it, and that the code
they show gives their numbers.

    python3 smui/tests/test_multcomp.py
"""
import itertools
import math
import os
import sys
import tempfile
import time
import warnings

import numpy as np
import pandas as pd
from scipy import integrate, special, stats

from backend import Checks, call, call_packed, columns, table
from smui import bivariate, multcomp, registry, util, webkit

check = Checks()
rng = np.random.default_rng(20270101)
INF = math.inf


def off(got, want):
    """The largest relative difference of two arrays; infinite where only one has a number."""
    got, want = np.asarray(got, float), np.asarray(want, float)
    same = (got == want) | (np.isnan(got) & np.isnan(want))
    with np.errstate(invalid='ignore', divide='ignore'):
        d = np.where(same, 0, np.abs(got - want) / np.maximum(np.abs(want), 1e-300))
    return float(np.max(np.where(np.isnan(d), INF, d), initial=0))


def within(label, got, want, tol):
    d = off(got, want)
    check(f'{label} (off by {d:.0e}, {tol:.0e} allowed)', d <= tol)


def near(label, got, want, tol):
    """... with an absolute difference allowed."""
    d = float(np.max(np.abs(np.asarray(got, float) - np.asarray(want, float))))
    check(f'{label} (off by {d:.0e}, {tol:.0e} allowed)', d <= tol)


# ---- the studentized range -------------------------------------------------------
Q = stats.studentized_range
for k in (2, 3, 12, 60):
    T = multcomp.Studentized(multcomp.range_tail(k))
    for df in (2, 7, 40, 5000, INF):
        q = np.array([0.5, 2.0, 3.5, 5.0, 9.0])
        near(f'the range of {k} on {df} DF: the tails are scipy\'s', T.sf(q, df), Q.sf(q, k, df), 1e-10)
    within(f'the range of {k}: the quantiles are scipy\'s', [T.isf(0.05, 9), T.isf(0.01, 9), T.isf(0.05)], [Q.ppf(0.95, k, 9), Q.ppf(0.99, k, 9), Q.ppf(0.95, k, INF)], 1e-8)
T = multcomp.Studentized(multcomp.range_tail(12))
df = np.exp(rng.uniform(math.log(1.2), math.log(900), 400))
q = rng.uniform(0.3, 12, 400)
within('degrees of freedom of each pair\'s own: the tails', T.sf_each(q, df), [T.sf(np.array([a]), b)[0] for a, b in zip(q, df)], 1e-7)
within('  and the quantiles', T.isf_each(0.05, df[:60]), [T.isf(0.05, b) for b in df[:60]], 1e-7)


def range_by_quad(w, k):
    f = lambda z: k * stats.norm.pdf(z) * -math.expm1((k - 1) * math.log1p(-math.exp(special.log_ndtr(z - w) - special.log_ndtr(z))) ) * special.ndtr(z) ** (k - 1)
    return integrate.quad(f, -3, 12, points=[2, 3, 4, 5], epsabs=0, epsrel=1e-11, limit=400)[0]


T = multcomp.Studentized(multcomp.range_tail(2000))
within('the range of 2000: an integral by quad', T.sf(np.array([6.0, 7.5, 10.0, 14.0])), [range_by_quad(w, 2000) for w in (6.0, 7.5, 10.0, 14.0)], 1e-8)
within('two variables: the range is √2|t|, down to a tail of 3e-15', multcomp.Studentized(multcomp.range_tail(2)).sf(np.array([3.0, 20.0, 60.0]) * math.sqrt(2), 11), 2 * stats.t.sf([3.0, 20.0, 60.0], 11), 1e-10)

# ---- the comparisons with a control: Dunnett's two-sided 5 % points (Dunnett 1964), equal sizes
two_sided = {20: [2.09, 2.38, 2.54, 2.65, 2.73, 2.80, 2.86, 2.90, 2.95], INF: [1.96, 2.21, 2.35, 2.44, 2.51, 2.57, 2.61, 2.65, 2.69]}
one_sided = {20: [1.72, 2.03, 2.19, 2.30, 2.39, 2.46, 2.51, 2.56, 2.60], INF: [1.64, 1.92, 2.06, 2.16, 2.23, 2.29, 2.34, 2.38, 2.42]}
for df, want in two_sided.items():
    check(f'Dunnett\'s table, two-sided, {df} DF', [round(multcomp.Studentized(multcomp.control_tail(np.full(m, 5), 5)).isf(0.05, df) + 1e-9, 2) for m in range(1, 10)], want)
for df, want in one_sided.items():
    check(f'Dunnett\'s table, one-sided, {df} DF', [round(multcomp.best(m)[1](0.05, df) + 1e-9, 2) for m in range(1, 10)], want)


def control_by_quad(d, n, n0, df):
    """1 - the two-fold integral over the control's mean and the error, by scipy's dblquad."""
    a, b = np.sqrt(n / (n + n0)), np.sqrt(n0 / (n + n0))

    def f(u, s):
        inside = np.prod(special.ndtr((a * u + d * s) / b) - special.ndtr((a * u - d * s) / b))
        return stats.norm.pdf(u) * (1 - inside) * stats.chi.pdf(s * math.sqrt(df), df) * math.sqrt(df)
    return integrate.dblquad(f, 0, 4, -9, 9, epsabs=1e-12, epsrel=1e-10)[0]


n = np.array([3.0, 7.0, 7.0, 20.0])
T = multcomp.Studentized(multcomp.control_tail(n, 6.0))
within('a control of 6 with levels of 3, 7, 7 and 20: the tails by dblquad', T.sf(np.array([1.5, 3.0]), 14), [control_by_quad(d, n, 6.0, 14) for d in (1.5, 3.0)], 1e-8)
a, b, d = math.sqrt(400 / 401), math.sqrt(1 / 401), 2.0         # a control of one value with three levels of 400: what depends on its mean is nearly a step
one = 1 - integrate.quad(lambda u: stats.norm.pdf(u) * (special.ndtr((a * u + d) / b) - special.ndtr((a * u - d) / b)) ** 3, -9, 9, points=[-d / a, 0, d / a], epsabs=1e-13, limit=400)[0]
within('a control of one value with levels of 400', multcomp.Studentized(multcomp.control_tail(np.full(3, 400.0), 1.0)).sf(np.array([d])), [one], 1e-9)
smp = [rng.normal(0.4 * i, 1, int(m)) for i, m in enumerate((9, 5, 8, 12))]
dn = stats.dunnett(*smp[1:], control=smp[0], rng=np.random.default_rng(1))
near('  the p-values of scipy\'s dunnett, as near as it simulates them', multcomp.Studentized(multcomp.control_tail(np.array([5, 8, 12]), 9)).sf(np.abs(dn.statistic), 30), dn.pvalue, 1e-3)
t = np.array([-2.5, -0.5, 0.0, 1.0, 3.0])
sf = multcomp.best(1)[0]
within('the best of one: Student\'s t, on both sides of zero', sf(t, 8), stats.t.sf(t, 8), 1e-9)
sf, _ = multcomp.best(5)
within('the largest of five with correlations ½ below zero: an integral by quad', sf(np.array([-1.5, -0.2])),
       [1 - integrate.quad(lambda u: stats.norm.pdf(u) * special.ndtr(x * math.sqrt(2) + u) ** 5, -12, 12, epsabs=1e-13)[0] for x in (-1.5, -0.2)], 1e-9)


# ---- the comparisons with the mean of all (Analysis of Means) ----------------------
def mean_by_convolution(w, k):
    """P(the largest |Zi - mean| of k standard normal variables <= w standard errors):
    the density at zero of the sum of k of them cut off at w, over that of the
    sum uncut, by convolutions on two grids and the limit of their error, h²."""
    a, out = w * math.sqrt(1 - 1 / k), []
    for m in (200, 400):
        x = np.linspace(-a, a, 2 * m + 1)
        h = x[1] - x[0]
        f = stats.norm.pdf(x) * h
        f[[0, -1]] /= 2
        g = f
        for _ in range(k - 1):
            g = np.convolve(g, f)
        out.append(g[len(g) // 2] / h * math.sqrt(2 * math.pi * k))
    return out[1] + (out[1] - out[0]) / 3


T = multcomp.Studentized(multcomp.mean_tail(np.full(3, 4.0)))
within('three equal levels: the largest distance from the mean is the range\'s, over √2', [T.isf(0.05, 9), T.isf(0.05)], [Q.ppf(0.95, 3, 9) / math.sqrt(2), Q.ppf(0.95, 3, INF) / math.sqrt(2)], 1e-8)
T = multcomp.Studentized(multcomp.mean_tail(np.full(15, 4.0)))
within('fifteen: 1 - the tail by convolutions', 1 - T.sf(np.array([1.5, 2.0, 2.9])), [mean_by_convolution(w, 15) for w in (1.5, 2.0, 2.9)], 1e-7)
n = np.array([2.0, 2.0, 5.0, 9.0, 30.0, 3.0, 4.0, 4.0, 11.0, 6.0, 6.0, 8.0])
T = multcomp.Studentized(multcomp.mean_tail(n))
z = np.random.default_rng(3).normal(size=(400_000, 12)) / np.sqrt(n)
z = np.abs(z - (z @ n / n.sum())[:, None]) / np.sqrt(1 / n - 1 / n.sum())
check.near('twelve of other sizes: 400,000 draws', float(T.sf(np.array([2.5]))[0]), float(np.mean(z.max(axis=1) > 2.5)), abs_=5 * math.sqrt(0.13 * 0.87 / 400_000))
within('far out it is the sum of the single tails', T.sf(np.array([9.0, 15.0])), 2 * 12 * special.ndtr(-np.array([9.0, 15.0])), 1e-6)


# ---- connecting letters -----------------------------------------------------------
rng = np.random.default_rng(1)
def largest_sets(alike):
    k = len(alike)
    sets = [s for m in range(1, k + 1) for s in itertools.combinations(range(k), m) if all(alike[a][b] for a, b in itertools.combinations(s, 2))]
    return {s for s in sets if not any(set(s) < set(o) for o in sets)}


right = 0
for _ in range(150):
    k = int(rng.integers(1, 9))
    alike = rng.random((k, k)) < rng.choice([0.3, 0.6, 0.9])
    alike = alike | alike.T | np.eye(k, dtype=bool)
    sets = multcomp.letters(alike)
    right += {tuple(s) for s in sets} == largest_sets(alike) and len({tuple(s) for s in sets}) == len(sets) and [s[0] for s in sets] == sorted(s[0] for s in sets)
check('the letters are every largest set of levels that do not differ, each once: 150 patterns', right, 150)
m = np.sort(rng.normal(size=900))[::-1]
alike = np.abs(m[:, None] - m) < 0.35
sets = multcomp.letters(alike, most=900)
shared = np.zeros((900, 900), bool)
for s in sets:
    shared[np.ix_(s, s)] = True
check('900 levels: two share a letter where they do not differ, and only there', bool((shared == alike).all()))
check('more letters than there is room for: none', [multcomp.letters(alike, most=len(sets) - 1), len(multcomp.letters(alike, most=len(sets))) == len(sets)], [None, True])

# ---- every two levels ranked together ------------------------------------------------
rng = np.random.default_rng(2)
from statsmodels.stats.nonparametric import rank_compare_2indep  # noqa: E402

for what, step in (('numbers all different', 0), ('ties', 0.5)):
    n = np.array([5, 9, 2, 14, 7])
    code = np.repeat(np.arange(5), n)
    y = rng.normal(0.3 * code, 1)
    y = np.round(y / step) * step if step else y
    at = rng.permutation(len(y))
    y, code = y[at], code[at]
    smp = [y[code == v] for v in range(5)]
    i, j = np.triu_indices(5, 1)
    R = multcomp.PairRanks(y, code, 5, spread=True)
    mw = [stats.mannwhitneyu(smp[a], smp[b], method='asymptotic', use_continuity=True) for a, b in zip(i, j)]
    d, se, zs = R.wilcoxon(i, j, True)
    within(f'{what}: the Mann-Whitney U of every pair', R.wins[i, j], [v.statistic for v in mw], 1e-12)
    within('  its p-value with the continuity correction', 2 * stats.norm.sf(np.abs(zs)), [v.pvalue for v in mw], 1e-11)
    both = [stats.rankdata(np.r_[smp[a], smp[b]]) for a, b in zip(i, j)]
    within('  the difference of the mean ranks', d, [r[:n[a]].mean() - r[n[a]:].mean() for r, a in zip(both, i)], 1e-9)
    within('  and its standard error', se, [math.sqrt(r.var(ddof=1) * (1 / n[a] + 1 / n[b])) for r, a, b in zip(both, i, j)], 1e-11)
    bm = [rank_compare_2indep(smp[a], smp[b]) for a, b in zip(i, j)]
    prob, var, df = R.brunner(i, j)
    within('  the probability of superiority, its variance and degrees of freedom', np.c_[prob, var, df], [[v.prob1, v.var_prob, v.df] for v in bm], 1e-10)
    multcomp.BLOCK = 2 * len(y)
    S = multcomp.PairRanks(y, code, 5, spread=True)
    multcomp.BLOCK = 1 << 20
    within('  two levels at a time: the same numbers', np.array([*S.wilcoxon(i, j, True), *S.brunner(i, j)]), np.array([d, se, zs, prob, var, df]), 1e-12)
    C = multcomp.PairRanks(y, code, 5, control=3)
    o = np.array([0, 1, 2, 4])
    within('  every level with one: the same numbers', np.array(C.wilcoxon(o, np.full(4, 3), False)), np.array(R.wilcoxon(o, np.full(4, 3), False)), 1e-12)
d, se, zs = multcomp.PairRanks(np.full(9, 2.5), np.repeat([0, 1, 2], 3), 3).wilcoxon(np.array([0, 0, 1]), np.array([1, 2, 2]), False)
check('every value the same: no difference, Z = 0', [d.tolist(), zs.tolist()], [[0, 0, 0], [0, 0, 0]])


# ---- the Hodges-Lehmann shifts -----------------------------------------------------------
rng, MOST = np.random.default_rng(3), np.finfo(float).max
def shifts(y, n, i, j, z):
    """From every difference, sorted; two infinite values of one sign are equal.
    The values are halved, so that no difference is beyond the greatest number."""
    at, out = np.cumsum(n) - n, []
    for a, b in zip(i, j):
        with np.errstate(invalid='ignore'):
            d = np.subtract.outer(y[at[a]:at[a] + n[a]] / 2, y[at[b]:at[b] + n[b]] / 2).ravel()
        d = np.sort(np.where(np.isnan(d), 0, d))
        m = len(d)
        c = math.floor(m / 2 - z * math.sqrt(m * (n[a] + n[b] + 1) / 12))
        out.append([d[(m - 1) // 2] + d[m // 2], *((2 * d[c - 1], 2 * d[m - c]) if c >= 1 else (np.nan, np.nan))])
    return np.array(out).T


def unlike(y, n, i, j):
    """How many of the shifts and limits are another number, be it in the last bit."""
    with np.errstate(over='ignore'):
        got, want = multcomp.hodges_lehmann(y, n, i, j, 1.96), shifts(y, n, i, j, 1.96)
    return int(np.sum((got != want) & ~(np.isnan(got) & np.isnan(want))))


KINDS = {
    'normal': lambda s: rng.normal(size=s), 'rounded to 0.1': lambda s: np.round(rng.normal(size=s), 1), 'five answers': lambda s: rng.integers(1, 6, s).astype(float),
    'six zeros in ten': lambda s: np.where(rng.random(s) < 0.6, 0.0, rng.exponential(size=s)), 'heavy tails': lambda s: rng.standard_cauchy(s), 'over 20 powers of ten': lambda s: np.exp(rng.normal(0, 8, s)),
    'two humps': lambda s: rng.normal(size=s) + 100 * rng.integers(0, 2, s), 'all equal': lambda s: np.full(s, 0.3), 'evenly spaced': lambda s: np.linspace(0, 1, s), 'far from zero': lambda s: 1e8 + np.round(rng.normal(size=s), 2),
    'some infinite': lambda s: np.where(rng.random(s) < 0.15, INF * rng.choice([-1, 1], s), rng.normal(size=s)),
    'quarters beside 2 to the power 54': lambda s: np.where(rng.random(s) < 0.4, 2.0 ** 54 + 4.0 * rng.integers(0, 50, s), rng.integers(0, 200, s) / 4),
    'the greatest numbers': lambda s: MOST * rng.uniform(-1, 1, s), 'values with -1.8e308 for a missing one': lambda s: np.where(rng.random(s) < 0.3, -MOST, rng.normal(size=s)),
    'the greatest numbers and infinite ones': lambda s: np.where(rng.random(s) < 0.15, INF * rng.choice([-1, 1], s), MOST * rng.uniform(-1, 1, s)),
}
for kind, make in KINDS.items():
    wrong = 0
    for sizes, control in (((1, 2, 5, 9, 30, 9, 5), None), ((240, 31, 7, 150), None), ((40, 90, 15, 120), 2), ((300, 210), None)):
        n = np.array(sizes)
        y = np.concatenate([np.sort(make(s) + 0.2 * v) for v, s in enumerate(n)])
        i, j = np.triu_indices(len(n), 1) if control is None else (np.delete(np.arange(len(n)), control), np.full(len(n) - 1, control))
        wrong += unlike(y, n, i, j)
    check(f'the shifts of {kind} are those of every difference, to the last bit', wrong, 0)
y = np.array([-INF, 0.0, 1.0, 2.0, INF, 0.5, 1.5, 2.5, 3.5, INF])
got = multcomp.hodges_lehmann(y, np.array([5, 5]), np.array([0]), np.array([1]), 1.96)[:, 0]
check('infinite values: farther off than any other, and equal to each other', got.tolist(), [-1.5, -INF, INF])

# ---- SciPy's distributions in Safari ---------------------------------------------------------
check('the answers known of the family are SciPy\'s, and outside Safari nothing is done', [webkit.wrong(), webkit.settle(), webkit.in_safari(), registry.still_right], [0, True, False, None])
made, stays, family = [], [True, False], webkit.FAMILY
registry.API['trial'] = lambda marks: made.append(marks.pop()) or {'made': len(made)}
registry.still_right = lambda: stays.pop()
check('an analysis is made again, of the same things, when the family had gone wrong in it, and not otherwise', [call('trial', marks=[1, 2]), call('trial', marks=[1, 2]), made], [{'made': 2}, {'made': 3}, [2, 2, 2]])
registry.still_right = None
del registry.API['trial']
webkit.FAMILY = family + [(np.array, [([np.nan],)], 1.0), (np.array, [([np.inf],)], 1.0)]
check('a NaN and an infinite value are seen', [webkit.wrong(), webkit.settle(3)], [2, False])
slow = []
webkit.FAMILY = [(lambda v: slow.append(v) or time.sleep(0.02) or np.ones(1), [(k,) for k in range(50)], 50.0)]
check('one that takes long is left for the next round, but not after an analysis', [webkit.wrong(0.05), len(slow) < 5, webkit.wrong()], [1, True, 0])
webkit.FAMILY = family


# ---- two Poisson rates ---------------------------------------------------------------------
rng = np.random.default_rng(4)
from statsmodels.stats.rates import confint_poisson_2indep, test_poisson_2indep  # noqa: E402

c1, c2 = np.array([3.0, 0.0, 12.0, 40.0, 7.0, 1.0]), np.array([8.0, 5.0, 11.0, 22.0, 0.0, 1.0])
e1, e2 = np.array([10.0, 3.5, 20.0, 31.0, 4.0, 250.0]), np.array([9.0, 7.0, 21.5, 30.0, 6.0, 90.0])
for compare, methods in bivariate.RATE_TESTS.items():
    for method in methods:
        ok = (c1 > 0) & (c2 > 0) if 'log' in method else np.ones(6, bool)
        a = [v[ok] for v in (c1, e1, c2, e2)]
        kw = {'etest_kwds': {'y_grid': np.arange(300)}} if method.startswith('etest') else {}
        ref = [[test_poisson_2indep(*row, method=method, compare=compare, alternative=alt, **kw) for alt in ('two-sided', 'larger', 'smaller')] for row in zip(*a)]
        st, *p = multcomp.rate_test(*a, method, compare)
        within(f'{compare}, the {method} test: the p-values are statsmodels\', of both sides and of each', np.array(p), np.array([[float(v.pvalue) for v in r] for r in ref]).T, 1e-8)
        if method not in ('exact-cond', 'cond-midp'):
            within('  and the statistic', st, [float(r[0].statistic) for r in ref], 1e-12)
c, n_, p_ = rng.integers(0, 60, 300), rng.integers(1, 90, 300), rng.uniform(0.02, 0.98, 300)
c, p_[:100] = np.minimum(c, n_), 0.5                       # (at ½ the other tail has a number just as likely)
within('the two-sided exact test of 300 binomial counts is scipy\'s binomtest', multcomp._binom_test(c.astype(float), n_.astype(float), p_), [stats.binomtest(int(a), int(b), v).pvalue for a, b, v in zip(c, n_, p_)], 1e-10)
c1, c2 = rng.integers(0, 40, 500).astype(float), rng.integers(1, 40, 500).astype(float)
e1, e2 = rng.uniform(1, 30, 500), rng.uniform(1, 30, 500)
for compare, method in (('ratio', 'score'), ('ratio', 'score-log'), ('diff', 'score')):
    a = (np.maximum(c1, 1) if method == 'score-log' else c1, e1, c2, e2)
    low, high = multcomp.rate_interval(*a, method, compare, 0.05)
    est = a[0] / e1 / (c2 / e2) if compare == 'ratio' else a[0] / e1 - c2 / e2
    p = [test_poisson_2indep(*a, value=v, method=method, compare=compare).pvalue[ok] for v in (low, high) for ok in [np.isfinite(v) & ((v > 0) | (compare == 'diff'))]]
    check(f'{compare}, the {method} interval: 500 pairs, the estimate inside', bool(np.all((low <= est) & (est <= high))))
    within('  at each limit the p-value of its test is 0.05', np.concatenate(p), np.full(len(np.concatenate(p)), 0.05), 1e-9)
    mids = [test_poisson_2indep(*a, value=low + f * (np.where(np.isfinite(high), high, 9 * est + 1) - low) + 1e-12, method=method, compare=compare).pvalue.min() for f in (0.05, 0.3, 0.6, 0.95)]
    check('  and between them it is never less', min(mids) >= 0.05 - 1e-9)
low, high = multcomp.rate_interval(*(np.array([v]) for v in (6.0, 420270.0, 20.0, 129942.0)), 'score-log', 'ratio', 0.05)
check('the interval of the log ratio ends at the nearest place where its test rejects, not at one farther off', [round(float(low[0]), 4), round(float(high[0]), 4)], [0.0143, 0.2035])
for compare, method in (('ratio', 'wald-log'), ('ratio', 'waldcc'), ('ratio', 'sqrtcc'), ('ratio', 'mover'), ('diff', 'wald'), ('diff', 'waldccv'), ('diff', 'mover')):
    a = (np.maximum(c1, 1), e1, c2, e2)
    within(f'{compare}, the {method} interval is statsmodels\'', np.array(multcomp.rate_interval(*a, method, compare, 0.1)), np.array([confint_poisson_2indep(*row, method=method, compare=compare, alpha=0.1) for row in zip(*a)]).T, 1e-9)
low, high = multcomp.rate_interval(np.array([4.0]), np.array([1.0]), np.array([0.0]), np.array([1.0]), 'exact-cond', 'ratio', 0.05)
check('no events in the second: the exact interval of the ratio has no upper limit', [round(float(low[0]), 4), float(high[0])], [round(0.025 ** 0.25 / (1 - 0.025 ** 0.25), 4), INF])

# ---- a table of very many rows, as it goes to the page -----------------------------------------
t = util.Rows({'i': np.arange(5000), 'v': np.r_[np.nan, INF, np.arange(4998.0)]}).plain()
check('up to 5,000 rows: a list', [len(t), t[0], t[1], t[2]], [5000, {'i': 0, 'v': None}, {'i': 1, 'v': 'Infinity'}, {'i': 2, 'v': 0.0}])
t = util.Rows({'i': np.arange(5001), 'far': np.arange(5001) + 70000, 'v': np.r_[np.nan, INF, np.arange(4999.0)], 'none': np.full(5001, np.nan)}).plain()
c = columns(t)
check('more: the bytes of each column', [t['packed'], {k: v and v[0] for k, v in t['columns'].items()}], [5001, {'i': 'u2', 'far': 'u4', 'v': 'f8', 'none': None}])
check('  which are the numbers', [c['i'].tolist() == list(range(5001)), c['far'][-1], math.isnan(c['v'][0]), c['v'][1], c['v'][-1]], [True, 75000, True, INF, 4998.0])

# ---- the reports: 130 levels, 8,385 pairs --------------------------------------------------------
rng = np.random.default_rng(5)
K = 130
size = rng.integers(3, 9, K)
g = np.repeat(np.arange(K), size)
y = np.round(rng.normal(0.015 * g, 1), 2)
f = rng.integers(1, 3, len(g)).astype(float)
names = [f'lv{v:03d}' for v in range(K)]
at = rng.permutation(len(g))
cols = {'y': y[at], 'g': [names[v] for v in g[at]], 'f': f[at], 'n': rng.poisson(3, len(g)).astype(float), 'e': np.round(rng.uniform(1, 5, len(g)), 2)}
many = table(cols)
means = np.bincount(g, y) / size
for fn, kw in (('compare', {'method': 'student'}), ('compare', {'method': 'tukey'}), ('compare', {'method': 'gameshowell'}), ('nonpar_mc', {'method': 'wilcoxon'}), ('nonpar_mc', {'method': 'steel_dwass'}),
               ('nonpar_mc', {'method': 'dunn_all'}), ('equivalence', {'delta': 1.0}), ('brunner', {}), ('brunner', {'tost': {'low': 0.3, 'upp': 0.7}}), ('rates', {'exposure': 'e'})):
    t0 = time.process_time()
    r = call_packed(f'bivariate.oneway_{fn}', table=many, y='n' if fn == 'rates' else 'y', x='g', **kw)
    t0 = time.process_time() - t0
    pairs = r['tost']['pairs'] if 'tost' in kw else r['pairs']
    c = columns(pairs)
    label = ' '.join([fn, *(str(v) for v in kw.values())])
    two = np.sort(np.c_[c['i'], c['j']], axis=1)
    # (pairs of levels that do not overlap have no Brunner-Munzel test: they come last, and the equivalence test leaves them out)
    untested = sum(y[g == a].min() > y[g == b].max() or y[g == a].max() < y[g == b].min() for a, b in itertools.combinations(range(K), 2)) if fn == 'brunner' else 0
    n = 8385 - untested * ('tost' in kw)
    check(f'{label}: every pair once, within 5 seconds', [pairs['packed'], len(np.unique(two[:, 0].astype(int) * K + two[:, 1])), bool((two[:, 0] < two[:, 1]).all()), t0 < 5], [n, n, True, True])
    if fn == 'brunner':
        check(f'  the note counts the {untested} pairs without a test', [untested > 100, sum(v.startswith(f'For {untested} of the 8,385 pairs') for v in r['notes'])], [True, 1])
    first = c['diff'] if fn == 'compare' else -c['p'][:8385 - untested]
    check('  the largest differences first' if fn == 'compare' else '  the smallest p-values first', bool((np.diff(first) <= 0).all()) and int(np.isnan(c['p']).sum()) == n - (8385 - untested))
r = call_packed('bivariate.oneway_compare', table=many, y='y', x='g', method='tukey')
c = columns(r['pairs'])
mse = float(sum(((y[g == v] - means[v]) ** 2).sum() for v in range(K)) / (len(g) - K))
se = np.sqrt(mse * (1 / size[c['i']] + 1 / size[c['j']]))
near('Tukey: differences, standard errors and limits of all pairs', np.c_[c['diff'], c['se'], c['lower'], c['upper']], np.c_[means[c['i']] - means[c['j']], se, means[c['i']] - means[c['j']] - r['quantile']['value'] * se, means[c['i']] - means[c['j']] + r['quantile']['value'] * se], 1e-9)
some = np.linspace(0, 8384, 12).astype(int)
within('  the p-values of twelve by scipy', c['p'][some], Q.sf(c['diff'][some] / c['se'][some] * math.sqrt(2), K, len(g) - K), 1e-7)
order = np.array(r['order'])
mx = np.array(r['matrix'], float)
half = lambda a, b: r['quantile']['value'] * math.sqrt(mse * (1 / size[a] + 1 / size[b]))
check('the threshold matrix: the 100 levels with the largest means, and their numbers', [mx.shape, bool((np.diff(means[order]) < 1e-12).all()) and sorted(order) == list(range(K)), max(abs(mx[a, b] - (abs(means[order[a]] - means[order[b]]) - half(order[a], order[b]))) for a, b in ((0, 99), (17, 3), (50, 50))) < 1e-10], [(100, 100), True, True])
share = {v['index']: {u for u, ch in enumerate(v['letters']) if ch != ' '} for v in r['letters']}
cut = {(int(a), int(b)): v for a, b, v in zip(c['i'], c['j'], c['p'])}
check('connecting letters: two levels share one where p is 0.05 or more', all(bool(share[a] & share[b]) == (p >= 0.05) for (a, b), p in cut.items()))
far = table({'y': (np.repeat(np.arange(420) * 1.0, 3) + np.tile([-1.2, 0, 1.2], 420)).tolist(), 'g': np.repeat([f'a{v:03d}' for v in range(420)], 3).tolist()})
r = call_packed('bivariate.oneway_compare', table=far, y='y', x='g', method='student')
check('420 levels in a row that would need some 400 letters: no letters, and how many there is room for', [r['letters'], r['most_letters'], r['pairs']['packed']], [None, 200, 420 * 419 // 2])

# ---- more pairs than there is room for
rng = np.random.default_rng(6)
k = 2001
one = table({'y': rng.normal(size=2 * k).tolist(), 'g': [f'z{v % k:04d}' for v in range(2 * k)], 'n': rng.poisson(2, 2 * k).astype(float).tolist()})
says = '2001 levels make 2,001,000 pairs, more than the 2,000,000 there is room for.'
for fn, kw in (('compare', {'method': 'student'}), ('compare', {'method': 'gameshowell'}), ('nonpar_mc', {'method': 'dunn_all'}), ('equivalence', {'delta': 1.0}), ('brunner', {}), ('rates', {})):
    r = call_packed(f'bivariate.oneway_{fn}', table=one, y='n' if fn == 'rates' else 'y', x='g', **kw)
    check(f'2001 levels, {fn} {kw.get("method", "")}: too many pairs, and what to do instead', r.get('error', '').startswith(says) and len(r['error']) > len(says) + 20)
for fn, kw, key in (('compare', {'method': 'dunnett', 'control': 'z0003'}, 'pairs'), ('compare', {'method': 'hsu'}, 'mcb'), ('nonpar_mc', {'method': 'steel_control'}, 'pairs'), ('nonpar_mc', {'method': 'dunn_control'}, 'pairs'), ('rates', {'control': 'z0007'}, 'pairs'), ('anom', {}, 'levels')):
    r = call_packed(f'bivariate.oneway_{fn}', table=one, y='n' if fn == 'rates' else 'y', x='g', **kw)
    rows = r.get(key) or (r['mcb'] if 'mcb' in r else [])
    check(f'  {fn} {kw.get("method", "")}, a comparison for each level: all there', len(rows) >= k - 1)

# ---- what cannot be compared is said, by name or by number
rng = np.random.default_rng(7)
few = table({'y': [1.0, 2.0, 4.0, 3.0, 5.0, 2.0, 7.0], 'g': ['a', 'a', 'a', 'b', 'b', 'c', 'd']})
r = call('bivariate.oneway_brunner', table=few, y='y', x='g')
check('Brunner-Munzel with two levels of one value: they are named', [len(r['pairs']), r['notes']], [1, ['c, d have one value: each level needs two.']])
lone = np.r_[np.arange(60), np.arange(40)]
alone = table({'y': rng.normal(size=100).tolist(), 'g': [f'q{v:02d}' for v in lone], 'n': np.where(lone < 20, 0.0, rng.poisson(4, 100) + 1.0).tolist()})
r = call('bivariate.oneway_brunner', table=alone, y='y', x='g')
check('  with twenty: how many, in one line', [len(r['pairs']), r['notes'][0]], [780, '20 of the 60 levels have one value: each level needs two.'])
r = call('bivariate.oneway_rates', table=alone, y='n', x='g', method='score', ci_method='score')
none = [p for p in r['pairs'] if p['p'] is None]
check('rates of twenty levels without events: 190 pairs without a test, in one line', [len(r['pairs']), len(none), sum(v.startswith('For 190 of the 1,770 pairs') for v in r['notes'])], [1770, 190, 1])

# ---- the code under the reports of more than 20 levels gives their numbers --------------------------
rng = np.random.default_rng(8)
os.environ['MPLBACKEND'] = 'Agg'
K = 26
size = rng.integers(3, 9, K)
g = np.repeat(np.arange(K), size)
cols = {'y': np.round(rng.normal(0.05 * g, 1), 2), 'g': [f'lv{v:02d}' for v in g], 'f': rng.integers(1, 4, len(g)).astype(float), 'hit': [('no', 'yes')[v] for v in rng.integers(0, 2, len(g))]}
small = table(cols)


def run(code, label, of=None):
    """Run a result's code on a CSV export of the table (its columns): its variables, and what it printed (the values)."""
    said, here = [], os.getcwd()
    with tempfile.TemporaryDirectory() as tmp:
        pd.DataFrame(cols if of is None else of).to_csv(os.path.join(tmp, 'data.csv'), index=False)
        os.chdir(tmp)
        ns = {'print': lambda *a, **k: said.append(a)}
        try:
            with warnings.catch_warnings():
                warnings.simplefilter('ignore')
                exec(compile(code, label, 'exec'), ns)
        finally:
            os.chdir(here)
    return ns, said


for freq in (None, 'f'):
    kw = dict(table=small, x='g', y='y', freq=freq, table_name='data')
    tag = ' with Freq' if freq else ''
    r = call('bivariate.oneway_compare', method='dunnett', control='lv07', **kw)
    ns, said = run(r['code'], 'dunnett')
    F = said[-1][0].loc[[f'lv{p["i"]:02d}' for p in r['pairs']]]
    within(f'Dunnett{tag}: its code gives the report', F[['dif', 'se', 'lower', 'upper', 'p']].to_numpy(), [[p[v] for v in ('diff', 'se', 'lower', 'upper', 'p')] for p in r['pairs']], 1e-8)
    for m in ('dunnett', 'hsu'):
        R = call('bivariate.oneway_compare', method=m, control='lv07', **kw)
        ns, _ = run(call('bivariate.oneway', plot={'points': True, 'circles': {'method': m, 'control': 'lv07'}, 'width': 480, 'height': 380}, **kw)['plot_code'], 'circles')
        within(f'  the circles of {m}{tag}: the radii are the report\'s quantile times the standard errors', ns['r'], R['quantile']['value'] * np.sqrt(R['mse'] / np.array(R['n'])), 1e-8)
    r = call('bivariate.oneway_nonpar_mc', method='steel_control', control='lv07', **kw)
    ns, said = run(r['code'], 'steel')
    F = said[-1][0].loc[[f'lv{p["i"]:02d}' for p in r['pairs']]]
    within(f'Steel With Control{tag}: its code gives Z and p', np.abs(F[['z', 'p']].to_numpy()), [[abs(p['z']), p['p']] for p in r['pairs']], 1e-8)
    r = call('bivariate.oneway_anom', **kw)
    ns, said = run(r['code'], 'anom')
    within(f'Analysis of Means{tag}: its code gives h and the limits', np.r_[ns['h'], said[-1][0], said[-1][1]], [r['h'], *(v['ldl'] for v in r['levels']), *(v['udl'] for v in r['levels'])], 1e-8)
    r = call('bivariate.contingency_anomp', **{**kw, 'y': 'hit'})
    within(f'Analysis of Means for Proportions{tag}: its code gives h', run(r['code'], 'anomp')[0]['h'], r['h'], 1e-8)
    N = sum(v['n'] for v in r['levels'])
    within('  which is the 5 % point with the variance known', multcomp.Studentized(multcomp.mean_tail([v['n'] for v in r['levels']])).sf(np.array([r['h']])), [0.05], 1e-8)


# ---- and that of a Oneway, its graph and its comparisons of every two levels, Weight and Freq or not --
def layout(k, per, seed):
    """k levels of some rows with a spread in each, a Weight and a Freq, a few of them zero or missing, and a Block."""
    rng = np.random.default_rng(seed)
    g = np.repeat(np.arange(k), rng.integers(per - 2, per + 4, k))
    n = len(g)
    y = np.round(rng.normal(0, 1, n) * (1 + 0.5 * (g % 3)) + 0.25 * (g % 7), 2)
    y[np.unique(g, return_index=True)[1]] += 0.37
    w, f = np.round(rng.uniform(0.5, 2, n), 3), rng.integers(1, 4, n).astype(float)
    w[n // 3], f[n // 2], w[n - 1] = 0, 0, np.nan
    of = rng.permutation(n)
    return {'y': y[of], 'g': [f'lv{v:04d}' for v in g[of]], 'w': w[of], 'f': f[of], 'b': [f'b{v}' for v in rng.integers(0, 3, n)]}


def arrays(t):
    """A table's columns as numbers, nan for none."""
    return {c: np.array([np.nan if r[c] is None else r[c] for r in t], float) for c in t[0]}


def against(F, r, levels):
    """The table of every two levels that a code made, put in the order and the direction of the report's pairs: the two side by side."""
    at = {v: a for a, v in enumerate(levels)}
    a, b = np.array([at[v] for v in F['a']]), np.array([at[v] for v in F['b']])
    v, k = F[['dif', 'se', 'lower', 'upper', 'p']].to_numpy(float).copy(), len(levels)
    p = arrays(r['pairs'])
    i, j = p['i'].astype(int), p['j'].astype(int)
    row = np.empty(k * k, int)
    row[a * k + b] = row[b * k + a] = np.arange(len(F))
    v, turned = v[row[i * k + j]], a[row[i * k + j]] != i
    v[turned] = v[turned][:, [0, 1, 3, 2, 4]] * [-1, 1, -1, -1, 1]
    return v, np.column_stack([p[c] for c in ('diff', 'se', 'lower', 'upper', 'p')])


def strokes(code, label, of):
    """Every stroke of the lines that a graph's code draws (from, to, colour and width), in whichever lines they are, and the circles: their centres, their radii."""
    from matplotlib import pyplot as plt
    from matplotlib.colors import to_hex
    ns, _ = run(code, label, of)
    out = []
    for line in ns['ax'].lines:
        x, y = np.asarray(line.get_xdata(), float), np.asarray(line.get_ydata(), float)
        at = np.column_stack([x[:-1], y[:-1], x[1:], y[1:]])
        out.append(np.column_stack([at, np.full((len(at), 2), [int(to_hex(line.get_color())[1:], 16), line.get_linewidth()])])[np.isfinite(at).all(axis=1)])
    plt.close('all')
    out = np.round(np.concatenate(out), 9) if out else np.zeros((0, 6))
    return out[np.lexsort(out.T)], np.array([ns['means'], ns['r']]) if 'r' in ns else np.zeros(0)


def circles(r):
    """The circles of a comparison as the page draws them: their centres, their radii."""
    return np.array([r['means'], r['quantile']['value'] * np.sqrt(r['mse'] / np.array(r['n'], float))])


few, some, many = layout(5, 9, 3), layout(26, 6, 4), layout(104, 6, 5)
for of, tid in ((few, table(few)), (some, table(some)), (many, table(many))):
    k = len(set(of['g']))
    for weight, freq in ((None, None), ('w', None), (None, 'f'), ('w', 'f')):
        kw = dict(table=tid, x='g', y='y', weight=weight, freq=freq, table_name='data')
        tag = f'{k} levels' + (', Weight' if weight else '') + (', Freq' if freq else '')
        r = call('bivariate.oneway', **kw)
        F = run(r['code'], 'report', of)[1][0][0]
        a, e = r['anova']['rows'][:2]
        within(f'{tag}: the code gives the analysis of variance', [*F['df'], *F['sum_sq'], F['F'].iloc[0], F['PR(>F)'].iloc[0]], [a['df'], e['df'], a['ss'], e['ss'], a['f'], a['p']], 1e-9)
        r = call('bivariate.oneway_effect', **kw)
        within('  the effect sizes', run(r['code'], 'effect', of)[1][0], [v['estimate'] for v in r['table']['rows'][:3]], 1e-9)
        round_ = {m: call('bivariate.oneway_compare', method=m, control='lv0001', **kw) for m in ('student', 'tukey', 'dunnett', 'hsu')}
        wrong = []
        for m, r in round_.items():
            centre, radius = circles(r)
            if m == 'hsu':                                   # (its matrix, in the row of the largest mean)
                i, j, mean = r['order'][:1], r['order'][1:100], arrays(r['mcb'])['mean']
                diff = mean[i] - mean[j]
                half = np.array(r['mcb_matrix'][0][1:]) - diff
            else:
                p = arrays(r['pairs'])
                i, j, diff, half = p['i'].astype(int), p['j'].astype(int), p['diff'], p['upper'] - p['diff']
            wrong.append(max(off(np.hypot(radius[i], radius[j]), half), float(np.abs(centre[i] - centre[j] - diff).max())))
        check(f'  the circles of each comparison: of the means that it compares, and two cross at a right angle where its limit is 0 (off by {max(wrong):.0e})', max(wrong) < 1e-9)
        if k == 5:
            r = call('bivariate.oneway', block='b', **kw)
            F = run(r['code'], 'block', of)[1][0][0].loc[['C(g)', 'C(b)', 'Residual']]
            within('  with a Block', [*F['df'], *F['sum_sq'], *F['F'][:2]], [v[c] for c, rows in (('df', 3), ('ss', 3), ('f', 2)) for v in r['anova']['rows'][:rows]], 1e-8)
            continue
        for m, tol in (('student', 1e-9), ('tukey', 1e-7), ('gameshowell', 1e-7)):
            r = call('bivariate.oneway_compare', method=m, **kw)
            code = r['code']
            if m == 'student' and k <= bivariate.FITTED:
                check('  Student\'s t of 26 levels is statsmodels\' own', 't_test_pairwise' in code)
                continue
            got, want = against(run(code, m, of)[1][-1][0], r, r['levels'])
            near(f'  {m}, {len(got):,} pairs: differences, standard errors, limits and p', got, want, tol)
        for m in ('hsu', 'hsu_min'):
            r = call('bivariate.oneway_compare', method=m, **kw)
            said, mcb = run(r['code'], m, of)[1], arrays(r['mcb'])
            near(f'  {m}: d, and each level\'s mean, limits and p', np.r_[said[0][1], said[1][0][['mean', 'lower', 'upper', 'p']].to_numpy()[mcb['index'].astype(int)].ravel()],
                 np.r_[r['quantile']['value'], np.column_stack([mcb[c] for c in ('mean', 'lower', 'upper', 'p')]).ravel()], 1e-9)
        if k > bivariate.FITTED:
            wrong, same, drawn = [], [], []
            for plot in ({'diamonds': True}, {'box': True, 'errorBars': True, 'sdLines': True, 'meanLines': True}, {'ciLines': True, 'connect': True}, *({'circles': {'method': m, 'control': 'lv0001'}} for m in round_)):
                plot = {'points': True, 'width': 480, 'height': 380, **plot}
                new, most = call('bivariate.oneway', plot=plot, **kw)['plot_code'], bivariate.FITTED
                bivariate.FITTED = 10 ** 6
                old, bivariate.FITTED = call('bivariate.oneway', plot=plot, **kw)['plot_code'], most
                (a, ra), (b, rb) = strokes(new, 'graph', of), strokes(old, 'graph', of)
                same += [new == old]
                wrong += [a.shape != b.shape or off(ra, rb) > 1e-9 or float(np.abs(a - b).max(initial=0)) > 1e-8]
                drawn += [ra] * ('circles' in plot)
            check('  its seven graphs: every stroke and circle where the fit by a matrix has them', [any(wrong), any(same)], [False, False])
            within('  the circles are the page\'s', drawn, [circles(r) for r in round_.values()], 1e-9)

of = layout(1500, 4, 6)
kw = dict(table=table(of), x='g', y='y', table_name='data')
slow = []
for name, what in [('bivariate.oneway', {}), ('bivariate.oneway', {'plot': {'points': True, 'diamonds': True, 'width': 480, 'height': 380}}), ('bivariate.oneway_effect', {})] + \
        [('bivariate.oneway_compare', {'method': m, 'control': 'lv0001'}) for m in ('student', 'tukey', 'gameshowell', 'dunnett', 'hsu')]:
    r = call(name, **what, **kw)
    t0 = time.process_time()
    run(r['plot_code' if 'plot' in what else 'code'], name, of)
    t0 = time.process_time() - t0
    if t0 > 6:
        slow.append((name, what, round(t0, 1)))
check('1,500 levels: each of the eight codes, those of 1,124,250 pairs too, ends within 6 seconds of processor time', slow, [])

sys.exit(check.done())
