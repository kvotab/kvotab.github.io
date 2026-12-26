#!/usr/bin/env python3
"""Reference values for data with values known only as limits ("<0.5").

    python3 distributions/tests/gen-limits-ref.py

writes limits-ref.json beside this file; test-parts.mjs reads it. In it are
five made-up samples, some of whose values are given as limits, and for each
the maximum-likelihood fits of the families that can be fitted to it: the
likelihood is written with scipy.stats (the density of a value, the
probability beyond a limit) and searched by scipy.optimize from many starts,
with standard errors from its curvature. The data's own cumulative curve is
scipy.stats.ecdf's (Kaplan and Meier) where the limits are on one side, and
where they are on both the solution of Turnbull's problem by SLSQP, which is
not how limits.js does it. Generated with SciPy 1.16 and NumPy 2.3; the
numbers are theirs, the file is ours.
"""
import json
import math
import os
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy import optimize, stats as st

HERE = os.path.dirname(os.path.abspath(__file__))
BELOW, ABOVE = ('<', '≤'), ('>', '≥')


def r3(v):
    return float(f'{v:.3g}')


def samples():
    rng = np.random.default_rng(20261225)
    out = {}
    # concentrations with the detection limits of three laboratories
    x = [r3(v) for v in rng.lognormal(math.log(1.2), 0.9, 70)]
    lod = [[0.3, 0.6, 1.0][i % 3] for i in range(70)]
    out['lab'] = dict(kind='continuous', values=[v for v, l in zip(x, lod) if v >= l], limits=[['<', l] for v, l in zip(x, lod) if v < l])
    # times to failure, the test stopped
    x = [r3(v) for v in 900 * rng.weibull(1.7, 60)]
    stop = [[700, 1000][i % 2] for i in range(60)]
    out['test'] = dict(kind='continuous', values=[v for v, s in zip(x, stop) if v <= s], limits=[['>', s] for v, s in zip(x, stop) if v > s])
    # a scale that ends on both sides
    x = [r3(v) for v in rng.normal(20, 6, 80)]
    out['scale'] = dict(kind='continuous', values=[v for v in x if 12 <= v < 27], limits=[['<', 12]] * sum(v < 12 for v in x) + [['≥', 27]] * sum(v >= 27 for v in x))
    # shares
    x = [r3(v) for v in rng.beta(2.2, 5.0, 50)]
    out['share'] = dict(kind='continuous', values=[v for v in x if v >= 0.12], limits=[['≤', 0.12]] * sum(v < 0.12 for v in x))
    # counts, of which few and many are not told apart
    x = [int(v) for v in rng.negative_binomial(3, 0.35, 90)]
    out['counts'] = dict(kind='discrete', values=[v for v in x if 3 <= v <= 10], limits=[['<', 3]] * sum(v < 3 for v in x) + [['>', 10]] * sum(v > 10 for v in x), trials=40)
    return out


lg, ex = np.log, np.exp


def on(family, *shapes, **more):
    """A family with its parameters: a frozen distribution, which takes a millisecond to make, is not needed."""
    return lambda what, x: getattr(family, what)(x, *shapes, **more)


# family: (the page's parameters from numbers without bounds, the distribution in scipy with its shapes, starts for (mean, sd))
CONT = {
    'normal': (lambda z: dict(mu=z[0], sigma=ex(z[1])), lambda p: on(st.norm, p['mu'], p['sigma']), lambda m, s: [m, lg(s)]),
    'lognormal': (lambda z: dict(mu=z[0], sigma=ex(z[1])), lambda p: on(st.lognorm, p['sigma'], scale=ex(p['mu'])), lambda m, s: [lg(m), 0]),
    'gamma': (lambda z: dict(k=ex(z[0]), theta=ex(z[1])), lambda p: on(st.gamma, p['k'], scale=p['theta']), lambda m, s: [2 * lg(m / s), lg(s * s / m)]),
    'exponential': (lambda z: {'lambda': ex(z[0])}, lambda p: on(st.expon, scale=1 / p['lambda']), lambda m, s: [-lg(m)]),
    'weibull': (lambda z: {'k': ex(z[0]), 'lambda': ex(z[1])}, lambda p: on(st.weibull_min, p['k'], scale=p['lambda']), lambda m, s: [0.3, lg(m)]),
    'loglogistic': (lambda z: dict(alpha=ex(z[0]), beta=ex(z[1])), lambda p: on(st.fisk, p['beta'], scale=p['alpha']), lambda m, s: [lg(m), 1]),
    'logistic': (lambda z: dict(mu=z[0], s=ex(z[1])), lambda p: on(st.logistic, p['mu'], p['s']), lambda m, s: [m, lg(s / 2)]),
    'gumbel': (lambda z: dict(mu=z[0], beta=ex(z[1])), lambda p: on(st.gumbel_r, p['mu'], p['beta']), lambda m, s: [m - s / 2, lg(s)]),
    'gumbelmin': (lambda z: dict(mu=z[0], beta=ex(z[1])), lambda p: on(st.gumbel_l, p['mu'], p['beta']), lambda m, s: [m + s / 2, lg(s)]),
    'gev': (lambda z: dict(mu=z[0], sigma=ex(z[1]), xi=z[2]), lambda p: on(st.genextreme, -p['xi'], p['mu'], p['sigma']), lambda m, s: [m - s / 2, lg(s), 0.1]),
    'invgauss': (lambda z: {'mu': ex(z[0]), 'lambda': ex(z[1])}, lambda p: on(st.invgauss, p['mu'] / p['lambda'], scale=p['lambda']), lambda m, s: [lg(m), lg(m ** 3 / s ** 2)]),
    'invgamma': (lambda z: dict(alpha=ex(z[0]), beta=ex(z[1])), lambda p: on(st.invgamma, p['alpha'], scale=p['beta']), lambda m, s: [1, lg(2 * m)]),
    'rayleigh': (lambda z: dict(sigma=ex(z[0])), lambda p: on(st.rayleigh, scale=p['sigma']), lambda m, s: [lg(m)]),
    'halfnormal': (lambda z: dict(sigma=ex(z[0])), lambda p: on(st.halfnorm, scale=p['sigma']), lambda m, s: [lg(m)]),
    'laplace': (lambda z: dict(mu=z[0], b=ex(z[1])), lambda p: on(st.laplace, p['mu'], p['b']), lambda m, s: [m, lg(s / 1.4)]),
    'cauchy': (lambda z: dict(x0=z[0], gamma=ex(z[1])), lambda p: on(st.cauchy, p['x0'], p['gamma']), lambda m, s: [m, lg(s / 2)]),
    'beta': (lambda z: dict(alpha=ex(z[0]), beta=ex(z[1])), lambda p: on(st.beta, p['alpha'], p['beta']), lambda m, s: [0.5, 1.5]),
}
DISC = {
    'poisson': (lambda z, n: {'lambda': ex(z[0])}, lambda p: on(st.poisson, p['lambda']), lambda m, s: [lg(m)]),
    'geometric': (lambda z, n: dict(p=1 / (1 + ex(-z[0]))), lambda p: on(st.geom, p['p'], loc=-1), lambda m, s: [-1]),
    'negbinomial': (lambda z, n: dict(r=ex(z[0]), p=1 / (1 + ex(-z[1]))), lambda p: on(st.nbinom, p['r'], p['p']), lambda m, s: [1, 0]),
    'binomial': (lambda z, n: dict(n=n, p=1 / (1 + ex(-z[0]))), lambda p: on(st.binom, p['n'], p['p']), lambda m, s: [-1.5]),
    'betabinomial': (lambda z, n: dict(n=n, alpha=ex(z[0]), beta=ex(z[1])), lambda p: on(st.betabinom, p['n'], p['alpha'], p['beta']), lambda m, s: [1, 2]),
}
FITS = {
    'lab': ['lognormal', 'gamma', 'weibull', 'exponential', 'loglogistic', 'invgauss', 'invgamma', 'normal', 'gumbel', 'gev', 'halfnormal', 'rayleigh'],
    'test': ['weibull', 'lognormal', 'gamma', 'loglogistic', 'rayleigh', 'normal', 'logistic', 'gumbelmin', 'exponential'],
    'scale': ['normal', 'logistic', 'laplace', 'cauchy', 'gumbel', 'gumbelmin', 'gev', 'gamma', 'weibull', 'lognormal'],
    'share': ['beta', 'gamma', 'lognormal', 'weibull', 'normal'],
    'counts': ['poisson', 'geometric', 'negbinomial', 'binomial', 'betabinomial'],
}


def loglik(D, x, limits, discrete):
    ll = np.sum(D('logpmf' if discrete else 'logpdf', x))
    # P(X < 3) of a count is P(X <= 2), P(X >= 3) is P(X > 2)
    for signs, what in ((BELOW, 'logcdf'), (ABOVE, 'logsf')):
        at = np.array([v - 1 if discrete and sign in '<≥' else v for sign, v in limits if sign in signs], float)
        if len(at):
            ll += np.sum(D(what, at))
    return float(ll)


def curvature(f, z):
    """The second derivatives of f at z, by central differences of a step fitted to them."""
    n = len(z)
    h = np.full(n, 1e-3)
    for _ in range(4):
        for i in range(n):
            e = np.eye(n)[i] * h[i]
            c = (f(z + e) - 2 * f(z) + f(z - e)) / h[i] ** 2
            if c > 0:
                h[i] = 0.05 / math.sqrt(c)
    H = np.empty((n, n))
    for i in range(n):
        for j in range(n):
            a, b = np.eye(n)[i] * h[i], np.eye(n)[j] * h[j]
            H[i, j] = (f(z + a + b) - f(z + a - b) - f(z - a + b) + f(z - a - b)) / (4 * h[i] * h[j])
    return H


def fit(job):
    name, fam, s = job
    x = np.array(s['values'], float)
    discrete = s['kind'] == 'discrete'
    to, dist, start = (DISC if discrete else CONT)[fam]
    params = (lambda z: to(z, s['trials'])) if discrete else to
    m, sd = x.mean(), x.std()

    def nll(z):
        with np.errstate(all='ignore'):
            v = -loglik(dist(params(z)), x, s['limits'], discrete)
        return v if math.isfinite(v) else 1e300
    best = None
    rng = np.random.default_rng(1)
    z0 = np.array(start(m, sd), float)
    for k in range(4):
        z = z0 if k == 0 else z0 + rng.normal(0, 0.4, len(z0)) * np.maximum(1, np.where(np.abs(z0) > 5, sd, 1))
        for _ in range(2):
            got = optimize.minimize(nll, z, method='Nelder-Mead', options=dict(xatol=1e-10, fatol=1e-12, maxiter=3000, maxfev=3000))
            z = got.x
        if best is None or got.fun < best.fun:
            best = got
    p = params(best.x)
    keys = [k for k in p if k != 'n']
    at = np.array([p[k] for k in keys], float)
    scale = np.where(np.abs(at) > 0, np.abs(at), 1)
    f = lambda t: -loglik(dist({**p, **dict(zip(keys, t * scale))}), x, s['limits'], discrete)
    cov = np.linalg.inv(curvature(f, at / scale))
    # none where the likelihood has a corner at its top (the Laplace's)
    se = {k: float(math.sqrt(cov[i, i]) * scale[i]) if cov[i, i] > 0 else None for i, k in enumerate(keys)}
    return name, fam, dict(params={k: float(v) for k, v in p.items()}, se=se, logL=-float(best.fun))


def turnbull(values, limits):
    """The probabilities of the innermost stretches, by a constrained search; ends moved by a hair stand for open ones."""
    eps = 1e-7
    spans = [(v, v) for v in values] + [((-math.inf, at - eps if sign == '<' else at) if sign in BELOW else (at + eps if sign == '>' else at, math.inf)) for sign, at in limits]
    cells = []
    for a in sorted({s[0] for s in spans}):
        b = min(s[1] for s in spans if s[1] >= a)
        if not any(a < s[0] <= b for s in spans):
            cells.append((a, b))
    A = np.array([[1.0 if s[0] <= c[0] and c[1] <= s[1] else 0.0 for c in cells] for s in spans])
    kinds, n = np.unique(A, axis=0, return_counts=True)
    f = lambda p: -np.sum(n * np.log(np.maximum(kinds @ p, 1e-300))) / len(spans)
    g = lambda p: -(kinds.T @ (n / np.maximum(kinds @ p, 1e-300))) / len(spans)
    p = np.full(len(cells), 1 / len(cells))
    for _ in range(3):
        p = optimize.minimize(f, p, jac=g, method='SLSQP', bounds=[(0, 1)] * len(cells), constraints=[dict(type='eq', fun=lambda q: q.sum() - 1, jac=lambda q: np.ones(len(q)))], options=dict(ftol=1e-16, maxiter=2000)).x
    return cells, p


def curve(s):
    """P(X <= x) of the data themselves at each of their values, and below the smallest of them."""
    x, limits = np.array(s['values'], float), s['limits']
    at = sorted(set(s['values']))
    # a limit that is itself possible is moved by a hair
    if all(l[0] in ABOVE for l in limits):
        F = st.ecdf(st.CensoredData.right_censored(np.r_[x, [l[1] - (1e-9 if l[0] == '≥' else 0) for l in limits]], np.r_[np.zeros(len(x), bool), np.ones(len(limits), bool)])).cdf
        return dict(at=at, F=[float(F.evaluate(v)) for v in at], under=0.0)
    if all(l[0] in BELOW for l in limits):
        S = st.ecdf(st.CensoredData.right_censored(np.r_[-x, [-l[1] - (1e-9 if l[0] == '≤' else 0) for l in limits]], np.r_[np.zeros(len(x), bool), np.ones(len(limits), bool)])).sf
        # P(X <= v) = P(-X >= -v)
        return dict(at=at, F=[float(S.evaluate(-v - 1e-9)) for v in at], under=float(S.evaluate(-at[0])))
    cells, p = turnbull(s['values'], limits)
    return dict(at=at, F=[float(sum(q for c, q in zip(cells, p) if c[1] <= v)) for v in at], under=float(sum(q for c, q in zip(cells, p) if c[1] < at[0])))


def main():
    data = samples()
    jobs = [(name, fam, data[name]) for name, fams in FITS.items() for fam in fams]
    with ProcessPoolExecutor(4) as pool:
        for name, fam, got in pool.map(fit, jobs):
            data[name].setdefault('fits', {})[fam] = got
    for s in data.values():
        s['curve'] = curve(s)
    # limits at values, on both sides; and a stretch between two limits with no value in it, where the data put a third
    for name, values, limits in (('ties', [1.0, 9.0, 9.0, 4.0], [['>', 5.0], ['<', 8.0], ['<', 8.0], ['>', 5.0], ['≤', 4.0], ['≥', 9.0], ['<', 0.5]]),
                                 ('gap', [1.0, 9.0], [['>', 5.0], ['>', 5.0], ['<', 8.0], ['<', 8.0]])):
        cells, p = turnbull(values, limits)
        data[name] = dict(values=values, limits=limits, cells=[[None if math.isinf(c[0]) else round(c[0], 5), None if math.isinf(c[1]) else round(c[1], 5), float(q)] for c, q in zip(cells, p)])
    with open(os.path.join(HERE, 'limits-ref.json'), 'w') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write('\n')


if __name__ == '__main__':
    main()
