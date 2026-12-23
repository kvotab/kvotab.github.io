#!/usr/bin/env python3
"""Reference values for the parts of distributions.html that are not a family:
the mixtures, the fits to percentiles and the rank correlations.

    python3 distributions/tests/gen-parts-ref.py

writes parts-ref.json beside this file; test-parts.mjs reads it. The mixtures
are worked out by mpmath with 40 digits from the densities themselves
(integrals for the moments and the entropy, a root for each quantile, the
mode by a fine grid and a golden section); the fits to percentiles by
scipy.optimize from many starts; the rank correlations by scipy.stats.
Generated with mpmath 1.3, SciPy 1.16 and NumPy 2.3; the numbers are theirs,
the file is ours.
"""
import json
import math
import os
from concurrent.futures import ProcessPoolExecutor

import mpmath as mp
import numpy as np
from scipy import optimize, stats as st

mp.mp.dps = 40
HERE = os.path.dirname(os.path.abspath(__file__))
INF = mp.inf


def num(v):
    v = float(v)
    if math.isnan(v):
        return 'nan'
    if math.isinf(v):
        return 'inf' if v > 0 else '-inf'
    return v


# ---- the parts: (density, distribution function, survival function, [corners], support)

def normal(mu, sigma):
    mu, s = mp.mpf(mu), mp.mpf(sigma)
    return dict(pdf=lambda x: mp.npdf(x, mu, s), cdf=lambda x: mp.ncdf((x - mu) / s), sf=lambda x: mp.ncdf(-(x - mu) / s),
                marks=[mu + k * s for k in (-12, -6, -3, -1, 0, 1, 3, 6, 12)], lo=-INF, hi=INF)


def lognormal(mu, sigma):
    mu, s = mp.mpf(mu), mp.mpf(sigma)
    return dict(pdf=lambda x: mp.npdf(mp.log(x), mu, s) / x if x > 0 else mp.mpf(0),
                cdf=lambda x: mp.ncdf((mp.log(x) - mu) / s) if x > 0 else mp.mpf(0),
                sf=lambda x: mp.ncdf(-(mp.log(x) - mu) / s) if x > 0 else mp.mpf(1),
                marks=[mp.exp(mu + k * s) for k in (-12, -6, -3, -1, 0, 1, 3, 6, 9, 12)], lo=mp.mpf(0), hi=INF)


def uniform(a, b):
    a, b = mp.mpf(a), mp.mpf(b)
    F = lambda x: mp.mpf(0) if x <= a else mp.mpf(1) if x >= b else (x - a) / (b - a)
    return dict(pdf=lambda x: 1 / (b - a) if a <= x <= b else mp.mpf(0), cdf=F, sf=lambda x: 1 - F(x), marks=[a, b], lo=a, hi=b)


def gamma(k, theta):
    k, t = mp.mpf(k), mp.mpf(theta)
    return dict(pdf=lambda x: mp.exp((k - 1) * mp.log(x) - x / t - mp.loggamma(k) - k * mp.log(t)) if x > 0 else mp.mpf(0),
                cdf=lambda x: mp.gammainc(k, 0, x / t, regularized=True) if x > 0 else mp.mpf(0),
                sf=lambda x: mp.gammainc(k, x / t, mp.inf, regularized=True) if x > 0 else mp.mpf(1),
                marks=[t * k * f for f in (0.001, 0.01, 0.1, 0.5, 1, 2, 4, 8, 20, 60)], lo=mp.mpf(0), hi=INF)


def triangular(a, c, b):
    a, c, b = mp.mpf(a), mp.mpf(c), mp.mpf(b)

    def pdf(x):
        if x < a or x > b:
            return mp.mpf(0)
        return 2 * (x - a) / ((b - a) * (c - a)) if x <= c else 2 * (b - x) / ((b - a) * (b - c))

    def cdf(x):
        if x <= a:
            return mp.mpf(0)
        if x >= b:
            return mp.mpf(1)
        return (x - a) ** 2 / ((b - a) * (c - a)) if x <= c else 1 - (b - x) ** 2 / ((b - a) * (b - c))
    return dict(pdf=pdf, cdf=cdf, sf=lambda x: 1 - cdf(x), marks=[a, c, b], lo=a, hi=b)


def cauchy(x0, g):
    x0, g = mp.mpf(x0), mp.mpf(g)
    return dict(pdf=lambda x: 1 / (mp.pi * g * (1 + ((x - x0) / g) ** 2)), cdf=lambda x: mp.atan2(g, -(x - x0)) / mp.pi,
                sf=lambda x: mp.atan2(g, x - x0) / mp.pi,
                marks=[x0 + k * g for k in (-1000, -100, -10, -1, 0, 1, 10, 100, 1000)], lo=-INF, hi=INF)


BUILD = {'normal': (normal, ['mu', 'sigma']), 'lognormal': (lognormal, ['mu', 'sigma']), 'uniform': (uniform, ['a', 'b']),
         'gamma': (gamma, ['k', 'theta']), 'triangular': (triangular, ['a', 'c', 'b']), 'cauchy': (cauchy, ['x0', 'gamma'])}

MIXTURES = [
    ('two normals', [(0.3, 'normal', 0, 1), (0.7, 'normal', 3, 0.5)]),
    ('two humps far apart', [(0.5, 'normal', 0, 1), (0.5, 'normal', 100, 1)]),
    ('a narrow part in a wide one', [(0.5, 'normal', 0, 1), (0.5, 'normal', 0.2, 0.001)]),
    ('a small share of much larger values', [(0.98, 'lognormal', 0, 0.5), (0.02, 'lognormal', 4, 1)]),
    ('lognormal and gamma', [(0.25, 'lognormal', 1, 0.8), (0.75, 'gamma', 2.5, 4)]),
    ('uniforms with a gap', [(0.4, 'uniform', 0, 1), (0.6, 'uniform', 5, 6)]),
    ('uniforms that overlap', [(0.5, 'uniform', 0, 2), (0.5, 'uniform', 1, 5)]),
    ('triangle and normal', [(0.6, 'triangular', -1, 0, 4), (0.4, 'normal', 1, 2)]),
    ('normal and Cauchy', [(0.9, 'normal', 0, 1), (0.1, 'cauchy', 0, 2)]),
    ('three normals', [(0.2, 'normal', -4, 0.7), (0.5, 'normal', 0, 1), (0.3, 'normal', 1.2, 0.3)]),
]


def mixture_case(name, parts):
    built = [(mp.mpf(w), BUILD[f][0](*args)) for w, f, *args in parts]
    pdf = lambda x: sum(w * p['pdf'](x) for w, p in built)
    cdf = lambda x: sum(w * p['cdf'](x) for w, p in built)
    sf = lambda x: sum(w * p['sf'](x) for w, p in built)
    lo = min(p['lo'] for _, p in built)
    hi = max(p['hi'] for _, p in built)
    marks = sorted({m for _, p in built for m in p['marks']})
    cuts = [lo] + [m for m in marks if lo < m < hi] + [hi]
    quad = lambda f: mp.quad(f, cuts)
    cauchy_in = any(f == 'cauchy' for _, f, *_ in parts)
    out = {'name': name, 'parts': [{'w': w, 'family': f, 'params': dict(zip(BUILD[f][1], args))} for w, f, *args in parts]}
    if cauchy_in:
        m = v = sk = ku = mp.nan
    else:
        m = quad(lambda x: x * pdf(x))
        v = quad(lambda x: (x - m) ** 2 * pdf(x))
        sk = quad(lambda x: (x - m) ** 3 * pdf(x)) / v ** mp.mpf(1.5)
        ku = quad(lambda x: (x - m) ** 4 * pdf(x)) / v ** 2 - 3
    ent = quad(lambda x: -pdf(x) * mp.log(pdf(x)) if pdf(x) > 0 else mp.mpf(0))

    def quantile(u, upper=False):
        g = (lambda x: mp.mpf(u) - sf(x)) if upper else (lambda x: cdf(x) - mp.mpf(u))
        a, b = marks[0], marks[-1]
        while g(a) > 0:
            a = a - (1 + abs(a)) if lo == -INF else lo + (a - lo) / 4
        while g(b) < 0:
            b = b + (1 + abs(b))
        # bisection: the smallest x that reaches u, with digits enough to see
        # a cumulative function that is flat between two parts (at 50 between
        # normals at 0 and 100 it is short of 1/2 by 10^-545)
        with mp.workdps(1200 if name == 'two humps far apart' and u == 0.5 else mp.mp.dps):
            for _ in range(150):
                c = (a + b) / 2
                if g(c) >= 0:
                    b = c
                else:
                    a = c
        return b
    us = [1e-9, 0.001, 0.05, 0.2, 0.5, 0.77, 0.95, 0.999]
    out['u'] = us
    out['ppf'] = [num(quantile(u)) for u in us]
    qs = [1e-12, 1e-6, 0.01]
    out['q'] = qs
    out['isf'] = [num(quantile(q, True)) for q in qs]
    xs = [float(quantile(u)) for u in (0.0005, 0.1, 0.45, 0.8, 0.998)] + [float(marks[len(marks) // 2])]
    out['x'] = xs
    out['pdf'] = [num(pdf(mp.mpf(x))) for x in xs]
    out['cdf'] = [num(cdf(mp.mpf(x))) for x in xs]
    out['sf'] = [num(sf(mp.mpf(x))) for x in xs]
    # the mode's density: a grid over the parts' middles, then a golden section around its best point
    grid = sorted({m + (n - m) * k / 60 for m, n in zip(marks, marks[1:]) for k in range(61)})
    best = max(range(len(grid)), key=lambda i: pdf(grid[i]))
    a, b = grid[max(0, best - 1)], grid[min(len(grid) - 1, best + 1)]
    for _ in range(80):
        c, d = b - (b - a) * mp.mpf('0.6180339887498949'), a + (b - a) * mp.mpf('0.6180339887498949')
        if pdf(c) < pdf(d):
            a = c
        else:
            b = d
    out['peak'] = num(max(pdf((a + b) / 2), pdf(grid[best])))
    out['stats'] = {'mean': num(m), 'variance': num(v), 'skewness': num(sk), 'kurtosis': num(ku), 'entropy': num(ent), 'median': num(quantile(0.5))}
    if lo >= 0:
        el = quad(lambda x: mp.log(x) * pdf(x) if x > 0 else mp.mpf(0))
        vl = quad(lambda x: (mp.log(x) - el) ** 2 * pdf(x) if x > 0 else mp.mpf(0))
        out['stats']['gm'] = num(mp.exp(el))
        out['stats']['gsd'] = num(mp.exp(mp.sqrt(vl)))
    return out


# ---- a mixture of counts, by summation

def counts_case():
    w = [mp.mpf('0.35'), mp.mpf('0.65')]
    parts = [lambda k: mp.exp(-3) * mp.mpf(3) ** k / mp.factorial(k), lambda k: mp.exp(-20) * mp.mpf(20) ** k / mp.factorial(k)]
    p = [w[0] * parts[0](k) + w[1] * parts[1](k) for k in range(0, 160)]
    m = sum(k * v for k, v in enumerate(p))
    v = sum((k - m) ** 2 * q for k, q in enumerate(p))
    c = [sum(p[:k + 1]) for k in range(160)]
    first = lambda u: next(k for k in range(160) if c[k] >= mp.mpf(u))
    return {'w': [0.35, 0.65], 'lambda': [3, 20], 'k': [0, 3, 9, 20, 41], 'pmf': [num(p[k]) for k in (0, 3, 9, 20, 41)],
            'cdf': [num(c[k]) for k in (0, 3, 9, 20, 41)], 'u': [0.001, 0.3, 0.351, 0.5, 0.97], 'ppf': [first(u) for u in (0.001, 0.3, 0.351, 0.5, 0.97)],
            'mean': num(m), 'variance': num(v), 'skewness': num(sum((k - m) ** 3 * q for k, q in enumerate(p)) / v ** mp.mpf(1.5)),
            'kurtosis': num(sum((k - m) ** 4 * q for k, q in enumerate(p)) / v ** 2 - 3), 'entropy': num(-sum(q * mp.log(q) for q in p))}


# ---- fits to percentiles: least squares in probability, from many starts

def points_cases():
    out = []
    sets = [
        ('four of a skewed quantity', [5, 25, 50, 75, 95], [2.1, 5.5, 10, 19, 52]),
        ('a symmetric one', [2.5, 25, 50, 75, 97.5], [-1.8, -0.6, 0.1, 0.8, 2.3]),
        ('three', [10, 50, 90], [1.0, 2.2, 5.0]),
    ]
    fams = {
        'normal': (lambda t: st.norm(t[0], np.exp(t[1])), [(0, 0), (10, 2), (2, 1)]),
        'lognormal': (lambda t: st.lognorm(s=np.exp(t[1]), scale=np.exp(t[0])), [(0, 0), (2, 0), (1, -1)]),
        'gamma': (lambda t: st.gamma(np.exp(t[0]), scale=np.exp(t[1])), [(0, 0), (0, 2), (1, 1), (2, -1)]),
        'weibull': (lambda t: st.weibull_min(np.exp(t[0]), scale=np.exp(t[1])), [(0, 0), (0, 2), (0.5, 1)]),
        'logistic': (lambda t: st.logistic(t[0], np.exp(t[1])), [(0, 0), (10, 1), (2, 0)]),
    }
    for name, ps, xs in sets:
        p = np.array(ps) / 100
        x = np.array(xs, float)
        fits = {}
        for fam, (make, starts) in fams.items():
            if fam in ('lognormal', 'gamma', 'weibull') and x.min() <= 0:
                continue
            cost = lambda t: float(np.sum((make(t).cdf(x) - p) ** 2))
            best = min((optimize.minimize(cost, s, method='Nelder-Mead', options={'xatol': 1e-12, 'fatol': 1e-18, 'maxiter': 6000, 'maxfev': 9000}) for s in starts), key=lambda r: r.fun)
            fits[fam] = {'rms': math.sqrt(best.fun / len(p)), 'cdf': [float(v) for v in make(best.x).cdf(x)]}
        out.append({'name': name, 'p': ps, 'x': xs, 'fits': fits})
    return out


# ---- rank correlations

def rank_cases():
    rng = np.random.default_rng(7)
    out = []
    for n, tie in ((12, False), (200, False), (60, True)):
        a = rng.normal(size=n)
        b = 0.6 * a + rng.normal(size=n)
        if tie:
            a, b = np.round(a), np.round(b)
        out.append({'a': a.tolist(), 'b': b.tolist(), 'rho': float(st.spearmanr(a, b).statistic)})
    return out


def one_mixture(i):
    return mixture_case(*MIXTURES[i])


if __name__ == '__main__':
    with ProcessPoolExecutor(4) as pool:
        points = pool.submit(points_cases)
        mixtures = list(pool.map(one_mixture, range(len(MIXTURES))))
        ref = {'mixtures': mixtures, 'counts': counts_case(), 'points': points.result(), 'ranks': rank_cases()}
    with open(os.path.join(HERE, 'parts-ref.json'), 'w') as f:
        json.dump(ref, f, indent=1)
    print('written')
