"""Analyze > Specialized Modeling > Count Regression: regression models for
counts, compared with each other, with rootograms.

The models, all statsmodels 0.14:

  poisson  Poisson                             discrete_model.Poisson
  nb2      Negative Binomial (NB2)             discrete_model.NegativeBinomial, loglike_method 'nb2':
                                               Var = mu + alpha mu^2 (JMP's negative binomial, alpha its sigma)
  nb1      Negative Binomial (NB1)             the same, 'nb1': Var = mu (1 + alpha)
  gp       Generalized Poisson                 discrete_model.GeneralizedPoisson, p = 1: Var = mu (1 + alpha)^2
  zip      Zero-Inflated Poisson               count_model.ZeroInflatedPoisson, inflation 'logit'
  zinb     Zero-Inflated Negative Binomial     count_model.ZeroInflatedNegativeBinomialP, p = 2
  zigp     Zero-Inflated Generalized Poisson   count_model.ZeroInflatedGeneralizedPoisson, p = 1
  hp, hnb  Hurdle Poisson, Negative Binomial   the two parts truncated_model.HurdleCountModel fits
                                               (a censored Poisson for P(Y > 0), which is a binomial GLM
                                               with the complementary log-log link, and TruncatedLFPoisson
                                               or TruncatedLFNegativeBinomialP for Y > 0), fitted here as
                                               two statsmodels models so that an exposure and zero
                                               effects of their own work (HurdleCountModel 0.14 takes
                                               neither); without them the numbers are HurdleCountModel's.

The names the page calls:

  counts.fit         one model: estimates by part, Wald effect tests, rate and odds ratios, the rows
                     (mean, P(Y = 0), Pearson and randomized quantile residuals), the expected count
                     frequencies, Poisson dispersion and zero-inflation tests
  counts.compare     the fitted models side by side: k, -2LL, AIC, AICc, BIC, zeros, dispersion;
                     likelihood-ratio tests of the nested pairs, Vuong tests of the others
  counts.lr_effects  likelihood-ratio effect tests, by refitting without each effect
  counts.margeff     statsmodels' get_margeff (Poisson, negative binomial, generalized Poisson)
  counts.profile     the Prediction Profiler: E[Y] and P(Y = 0) as each factor moves

The count probabilities, means and variances are computed here from the
fitted parameters (scipy's Poisson and negative binomial, the generalized
Poisson as statsmodels' log-likelihood writes it, mixed with the zero part),
because statsmodels 0.14's own predict(which='prob') of the zero-inflated
models needs a scipy function that scipy 1.15 removed. The tests check them
against statsmodels: the log-probabilities of the data sum to its llf, the
means and variances are its predict(which='mean' | 'var').

Designs are models.build's (JMP's effect coding and term names); a Freq
column repeats its rows for the fit (statsmodels' count models take no
weights). Fits are kept in a cache of this module's own, keyed by
everything that defines them, so comparisons, profilers and effect tests
reuse them; a forgotten fit is refitted.

Fitting. Each fit tries statsmodels' optimisers in turn (Newton, BFGS, with a
few Newton steps after BFGS for the last digits) and holds their end against
the exact derivatives of the likelihood (count_loglik): the first that ends
at its top, within 1e-5 standard errors, stands. Else Newton's method on
those derivatives goes on from there (climb), or from starts of its own
(count_fit), and statsmodels' results object holds the estimates it finds.
The models with a dispersion alpha start from the model they contain at
alpha = 0 (the Poisson, the ZIP, the truncated Poisson), with alpha from the
sibling model (the NB2 for ZINB and the hurdle NB, the GP for ZIGP) and with
a constant, and keep the better: the ZINB likelihood of the RAND data has a
second maximum at pi -> 0 that a single start falls into. A fit with no more
log-likelihood than the contained model has alpha at its bound 0, and the
report is that model's. A hurdle negative binomial can also go to the upper
end of alpha, 1e6 here: its counts above zero then follow a logarithmic
series. The covariance is the inverse of the exact second derivatives. Those
of statsmodels 0.14's ZeroInflatedPoisson leave out the ones by a
coefficient of each part, which makes its standard errors too small, and
overflow for a zero with a mean above 355; those of its other models in two
parts are differences. How a fit was found (steps, start, what statsmodels'
numbers lacked) is kept, and the code under the report repeats it, with the
functions of this module where statsmodels' numbers are not the report's.
"""
import json
import math
import warnings
from collections import OrderedDict

import numpy as np
import pandas as pd
from scipy import special, stats

from . import data, models
from .registry import api
from . import profile as profile_mod
from .util import area as _area, code_head, col, level_label, pt as _pt, rows_sig, source_of, table as rtable

ORDER = ['poisson', 'nb2', 'nb1', 'gp', 'zip', 'zinb', 'zigp', 'hp', 'hnb']
LABEL = {'poisson': 'Poisson', 'nb2': 'Negative Binomial (NB2)', 'nb1': 'Negative Binomial (NB1)', 'gp': 'Generalized Poisson',
         'zip': 'Zero-Inflated Poisson', 'zinb': 'Zero-Inflated Negative Binomial', 'zigp': 'Zero-Inflated Generalized Poisson',
         'hp': 'Hurdle Poisson', 'hnb': 'Hurdle Negative Binomial'}
SHORT = {'poisson': 'Poisson', 'nb2': 'NB2', 'nb1': 'NB1', 'gp': 'GP', 'zip': 'ZIP', 'zinb': 'ZINB', 'zigp': 'ZIGP', 'hp': 'Hurdle P', 'hnb': 'Hurdle NB'}
FAMILY = {'poisson': 'poisson', 'nb2': 'nb', 'nb1': 'nb', 'gp': 'gp', 'zip': 'poisson', 'zinb': 'nb', 'zigp': 'gp', 'hp': 'poisson', 'hnb': 'nb'}
DIST = {'poisson': 'poisson', 'nb2': 'nb2', 'nb1': 'nb1', 'gp': 'gp', 'zip': 'poisson', 'zinb': 'nb2', 'zigp': 'gp', 'hp': 'poisson', 'hnb': 'nb2'}      # what the functions of the likelihood call it
P_OF = {'nb2': 2, 'nb1': 1, 'gp': 1, 'zinb': 2, 'zigp': 1, 'hnb': 2}
ZERO = {'zip': 'zi', 'zinb': 'zi', 'zigp': 'zi', 'hp': 'hurdle', 'hnb': 'hurdle'}
BASE = {'nb2': 'poisson', 'nb1': 'poisson', 'zinb': 'zip', 'hnb': 'hp'}   # the model at alpha = 0 (a boundary)
SIBLING = {'zinb': 'nb2', 'hnb': 'nb2', 'zigp': 'gp'}                     # the model whose alpha is a start
KMAX = 100          # the count distribution shows 0..KMAX, the last bin holding the rest
VARIANCE = {'poisson': 'Var(Y) = μ', 'nb2': 'Var(Y) = μ + αμ²', 'nb1': 'Var(Y) = μ(1 + α)', 'gp': 'Var(Y) = μ(1 + α)²',
            'zip': 'Var(Y) = (1 − π)λ(1 + πλ)', 'zinb': 'the count part: Var = λ + αλ²', 'zigp': 'the count part: Var = λ(1 + α)²',
            'hp': 'the count part: a zero-truncated Poisson', 'hnb': 'the count part: a zero-truncated NB2, Var = λ + αλ² before truncation'}


# ---------------------------------------------------------------------------
# the cache
# ---------------------------------------------------------------------------

_CACHE = OrderedDict()
_OWN = set()               # the analyses (_prep's keys) in which a search failed in the table's units: their models are fitted in units of the designs' own
_KEEP = 60


def _cache_get(key):
    v = _CACHE.get(key)
    if v is not None:
        _CACHE.move_to_end(key)
    return v


def _cache_put(key, value):
    _CACHE[key] = value
    _CACHE.move_to_end(key)
    while len(_CACHE) > _KEEP:
        _CACHE.popitem(last=False)
    return value


def _spec(y=None, x=(), degree=1, zx=(), zero_same=True, exposure=None, offset=None, freq=None, **_ignored):
    """Everything that defines the data of a fit, as a plain dict."""
    return {'y': y, 'x': [str(c) for c in (x or [])], 'degree': int(degree or 1), 'zx': [str(c) for c in (zx or [])],
            'zero_same': bool(zero_same), 'exposure': exposure or None, 'offset': offset or None, 'freq': freq or None}


def _key(kind, tid, rows, spec, *more):
    return json.dumps([kind, tid, data.version(tid), rows_sig(rows), spec, *more], sort_keys=True, default=str)


# ---------------------------------------------------------------------------
# the data of an analysis: designs, response, offset, frequencies
# ---------------------------------------------------------------------------

def _attach(d, di):
    """Which design columns belong to which effect."""
    for e in d.effects:
        e['terms'] = []
    for term, sl in di.term_name_slices.items():
        cols = di.column_names[sl]
        for e in d.effects:
            if models._same_term(term, e['term']):
                e['terms'] = list(cols)
    return d


def _design(d):
    import patsy
    X = patsy.dmatrix(d.rhs, d.df, return_type='dataframe', NA_action='raise')
    _attach(d, X.design_info)
    return X


def _effects_of(names, degree):
    if not names:
        return []
    return models.full_factorial(list(names), None if degree >= len(names) else max(1, degree))


def _prep(tid, rows, spec):
    key = _key('prep', tid, rows, spec)
    hit = _cache_get(key)
    if hit is not None:
        return hit
    y = spec['y']
    if not y:
        raise ValueError('choose a Y, Count column')
    if spec['exposure'] and spec['offset']:
        raise ValueError('give an Exposure or an Offset, not both')
    effects = _effects_of(spec['x'], spec['degree'])
    if spec['zx']:
        zeffects = [[c] for c in spec['zx']]
    elif spec['zero_same']:
        zeffects = effects
    else:
        zeffects = []
    if y in spec['x'] or y in spec['zx']:
        raise ValueError(f'{y} is the Y and an effect: take it out of the effects')
    extra = list(dict.fromkeys([c for c in [*spec['x'], *spec['zx'], spec['exposure'], spec['offset']] if c]))
    d = models.build(tid, y, effects, rows, None, spec['freq'], extra=extra)
    if len(d.df) == 0:
        raise ValueError('no rows to fit: every row has a missing value in a column of the model, or is excluded')
    same = zeffects == effects
    dz = d if same else models.build(tid, y, zeffects, rows, None, spec['freq'], extra=extra)
    if list(dz.df.index) != list(d.df.index):
        raise ValueError('the zero part and the count part do not have the same rows')
    idx = d.df.index.to_numpy()
    yv = data.series(tid, y, idx, as_category=False).to_numpy(float)
    bad = ~np.isfinite(yv) | (yv < 0) | (np.abs(yv - np.round(yv)) > 1e-9)
    if bad.any():
        r = int(idx[np.argmax(bad)]) + 1
        raise ValueError(f'{y} must hold counts, whole numbers of zero or more: row {r} has {data.series(tid, y, [idx[np.argmax(bad)]], as_category=False).iloc[0]:g}')
    yv = np.round(yv)
    expo = off = None
    if spec['exposure']:
        expo = data.series(tid, spec['exposure'], idx, as_category=False).to_numpy(float)
        if np.any(~np.isfinite(expo) | (expo <= 0)):
            raise ValueError(f'the exposure {spec["exposure"]} must be above zero in every row (it is logged)')
    if spec['offset']:
        off = data.series(tid, spec['offset'], idx, as_category=False).to_numpy(float)
        if np.any(~np.isfinite(off)):
            raise ValueError(f'the offset {spec["offset"]} has a value that is not a number')
    f = None
    if spec['freq']:
        f = np.asarray(d.weights, dtype=float)
        if np.any(np.abs(f - np.round(f)) > 1e-9):
            raise ValueError(f'Freq ({spec["freq"]}) must hold whole numbers: each row counts that many times')
        f = np.round(f).astype(int)
    X = _design(d)
    Z = X if same else _design(dz)
    for M, part in ((X, 'count'), (Z, 'zero')):
        if M.shape[1] and models.rank(M.to_numpy(float)) < M.shape[1]:
            raise ValueError(f'the {part} part of the model is singular: its effects are collinear (or a factor has a level with no rows); remove an effect')
    rep = np.repeat(np.arange(len(idx)), f) if f is not None else None
    own = key in _OWN or any(models.own_units(M.to_numpy(float) if rep is None else M.to_numpy(float)[rep]) is not None for M in (X, Z))
    P = {'tid': tid, 'rows': rows, 'spec': spec, 'd': d, 'dz': dz, 'same': same, 'X': X, 'Z': Z, 'idx': idx, 'y': yv, 'own': own,
         'expo': expo, 'off': off, 'f': f, 'rep': rep, 'n': float(np.sum(f)) if f is not None else float(len(yv)),
         'effects': effects, 'zeffects': zeffects, 'key': key}
    return _cache_put(key, P)


def _logoff(P):
    """The offset on the linear predictor's scale, per row (log exposure or the offset)."""
    if P['expo'] is not None:
        return np.log(P['expo'])
    if P['off'] is not None:
        return P['off']
    return np.zeros(len(P['y']))


def _expanded(P):
    """The arrays of the fit: the rows repeated by Freq."""
    r = P['rep']
    X, Z = P['X'].to_numpy(float), P['Z'].to_numpy(float)
    y, expo, off = P['y'], P['expo'], P['off']
    if r is not None:
        X, Z, y = X[r], Z[r], y[r]
        expo = expo[r] if expo is not None else None
        off = off[r] if off is not None else None
    kw = {}
    if expo is not None:
        kw['exposure'] = expo
    if off is not None:
        kw['offset'] = off
    return y, X, Z, kw


# ---------------------------------------------------------------------------
# the fitted distributions
# ---------------------------------------------------------------------------

def _gamma_step(y, s):
    """lgamma(y + s) - lgamma(s) - y log s: the first of gamma_steps alone, which
    a table of probabilities takes many times."""
    def far():
        t, L = y + s, np.log1p(y / s)
        r = lambda k: -np.expm1(k * L) / t ** k
        return (t - 0.5) * L - y + r(1) / 12 - r(3) / 360 + r(5) / 1260 - r(7) / 1680
    near, big = lambda: special.gammaln(y + s) - special.gammaln(s) - y * np.log(s), s > 30
    with np.errstate(all='ignore'):
        return far() if np.all(big) else near() if not np.any(big) else np.where(big, far(), near())


def _base_logpmf(fam, p, alpha, lam, k):
    if fam == 'poisson' or (fam == 'nb' and not alpha > 0):
        return stats.poisson.logpmf(k, lam)
    k = np.asarray(k, dtype=float)
    if fam == 'nb':               # by lam / size, which size / (size + lam), the probability scipy takes, cannot tell where it is small
        size = lam ** (2 - p) / alpha
        return _gamma_step(k, size) + k * np.log(lam) - (k + size) * np.log1p(alpha * lam ** (p - 1)) - special.gammaln(k + 1)
    # the generalized Poisson as statsmodels' GeneralizedPoisson.loglikeobs writes it
    more = alpha * lam ** (p - 1)
    a1, a2 = np.maximum(1e-20, 1 + more), np.maximum(1e-20, lam + more * k)
    return np.where(k == 0, -lam / a1, np.log(lam) + (k - 1) * np.log(a2) - k * np.log(a1) - special.gammaln(k + 1) - a2 / a1)


def _odds(q):
    return q / (1 + q)


def _base_cdf(fam, p, alpha, lam, k):
    """P(Y <= k) of the base distribution, per row (k an array like lam)."""
    k = np.asarray(k, dtype=float)
    out = np.zeros(np.broadcast(lam, k).shape)
    ok = k >= 0
    if fam == 'poisson' or (fam == 'nb' and not alpha > 0):
        out[ok] = stats.poisson.cdf(np.broadcast_to(k, out.shape)[ok], np.broadcast_to(lam, out.shape)[ok])
        return out
    if fam == 'nb':
        lamb = np.broadcast_to(lam, out.shape)[ok]
        out[ok] = special.betaincc(np.floor(np.broadcast_to(k, out.shape)[ok]) + 1, lamb ** (2 - p) / alpha, _odds(alpha * lamb ** (p - 1)))
        return out
    lamb, kk = np.broadcast_to(lam, out.shape)[ok], np.broadcast_to(k, out.shape)[ok]
    F = _gp_ends(alpha, lamb, kk)[0]
    for i in np.flatnonzero((kk > lamb) & (lamb < 1000)) if alpha < 0 else ():       # its counts end at lam / -alpha: the probabilities of all are not 1 quite
        F[i] = np.exp(_base_logpmf('gp', p, alpha, lamb[i], np.arange(kk[i] + 1))).sum()
    out[ok] = F
    return out


def _gp_ends(alpha, lam, k):
    """P(Y <= k) and P(Y > k) of the generalized Poisson, per row: the sum of
    its probabilities outward from k, below its mean or above, and the rest
    of 1. Where they change little from one count to the next (a standard
    deviation above 100), those of counts above 1000 by the integral they
    make: Euler and Maclaurin's formula, the integral by Gauss and Legendre's
    in panels."""
    pm = lambda i, t: np.exp(_base_logpmf('gp', 1, alpha, lam[i, None], t))
    rate = lambda i, t: (np.log(np.maximum(lam[i] + alpha * t, 1e-20)) + (t - 1) * alpha / np.maximum(lam[i] + alpha * t, 1e-20)
                         - math.log1p(alpha) - alpha / (1 + alpha) - special.digamma(t + 1))      # of its logarithm
    out, up, sd = np.zeros(len(k)), k > lam, (1 + alpha) * np.sqrt(lam)
    first = np.where(up, np.maximum(k, -1) + 1, k)                # the next count to add
    smooth = np.flatnonzero((sd > 100) & (up | (k >= 1000)))
    if len(smooth):
        near, nodes = smooth[first[smooth] < 1000], np.polynomial.legendre.leggauss(16)
        for s in range(0, len(near), 1000):                       # those from k + 1 to 999, one by one
            i, j = near[s:s + 1000], np.arange(1000.0)[None]
            out[i] = np.where(j >= first[i, None], pm(i, j), 0).sum(axis=1)
        i, sign = smooth, np.where(up[smooth], 1.0, -1.0)
        t = np.where(up[i], np.maximum(first[i], 1000) - 0.5, k[i] + 0.5)
        out[i] += sign * rate(i, t) * pm(i, t[:, None])[:, 0] / 24
        while len(i):
            w = np.minimum(np.maximum(sd[i], np.abs(t - lam[i])) / 2, 8 / np.maximum(np.abs(rate(i, t)), 1e-300))
            w = np.where(sign < 0, np.minimum(w, t - 999.5), w)
            more = w / 2 * (pm(i, (t + sign * w / 2)[:, None] + w[:, None] / 2 * nodes[0]) @ nodes[1])
            out[i] += more
            t = t + sign * w
            end = (sign < 0) & (t < 999.6)
            out[i[end]] += rate(i[end], t[end]) * pm(i[end], t[end, None])[:, 0] / 24
            go = ~end & (more > 1e-17 * out[i])
            i, t, sign = i[go], t[go], sign[go]
        first[smooth] = np.where(up[smooth], np.inf, 999)
    i, at, block = np.flatnonzero(first < np.inf), 0, 64
    while len(i):                                                 # one by one, in blocks, until they add nothing
        more = np.zeros(len(i))
        for s in range(0, len(i), 2000):
            q = i[s:s + 2000]
            j = first[q, None] + np.where(up[q], 1, -1)[:, None] * np.arange(at, at + block)
            more[s:s + 2000] = np.where(j >= 0, pm(q, np.maximum(j, 0)), 0).sum(axis=1)
        out[i] += more
        i = i[more > 1e-17 * out[i]]
        at, block = at + block, min(2 * block, 4096)
    return np.where(up, 1 - out, out), np.where(up, out, 1 - out)


def _base_sf(fam, p, alpha, lam, k):
    """P(Y > k) of the base distribution, per row, also where it is too small to
    be seen beside 1."""
    k, lam = np.asarray(k, dtype=float), np.asarray(lam, dtype=float)
    if fam == 'poisson' or (fam == 'nb' and not alpha > 0):
        return stats.poisson.sf(k, lam)
    out, ok, some = np.ones(len(k)), k >= 0, k >= 1
    if fam == 'nb':
        out[ok] = special.betainc(np.floor(k[ok]) + 1, lam[ok] ** (2 - p) / alpha, _odds(alpha * lam[ok] ** (p - 1)))
        return out
    out[ok] = -np.expm1(_base_logpmf(fam, p, alpha, lam[ok], 0.0))
    out[some] = _gp_ends(alpha, lam[some], k[some])[1]
    return out


def _base_var(fam, p, alpha, lam):
    if fam == 'poisson' or (fam == 'nb' and not alpha > 0):
        return lam
    if fam == 'nb':
        return lam + alpha * lam ** p
    return lam * (1 + alpha * lam ** (p - 1)) ** 2


FAR_U = 1 - 1e-9        # above it the normal quantile of a probability u is taken from 1 - u


class Dist:
    """The fitted distribution of Y in each row: a base count distribution
    (Poisson, NB-P, GP-P with mean lam) and, for zero-inflated models, a
    structural zero with probability w; for hurdle models, P(Y > 0) = w and
    the base distribution truncated at zero above it."""

    def __init__(self, fam, p, alpha, lam, zero=None, w=None):
        self.fam, self.p, self.alpha, self.lam, self.zero, self.w = fam, p, alpha, np.asarray(lam, float), zero, w

    def _col(self, v, k):
        v = np.asarray(v, float)
        return v[:, None] if np.ndim(k) == 2 and v.ndim == 1 else v

    def _above(self, lam):
        """P(Y > 0) of the base distribution, also where it is too small to be seen beside 1."""
        return -np.expm1(_base_logpmf(self.fam, self.p, self.alpha, lam, 0.0))

    def logpmf(self, k):
        """log P(Y = k): k per row (shape of lam) or a row of counts (1, K)."""
        lam = self._col(self.lam, k)
        lb = _base_logpmf(self.fam, self.p, self.alpha, lam, k)
        if self.zero is None:
            return lb
        w = self._col(self.w, k)
        if self.zero == 'zi':
            with np.errstate(divide='ignore'):
                return np.where(np.asarray(k) == 0, np.log(w + (1 - w) * np.exp(lb)), np.log1p(-w) + lb)
        with np.errstate(divide='ignore', invalid='ignore'):
            return np.where(np.asarray(k) == 0, np.log1p(-w), np.log(w) + lb - np.log(self._above(lam)))

    def pmf(self, k):
        return np.exp(self.logpmf(k))

    def cdf(self, k):
        """P(Y <= k), k per row."""
        k = np.asarray(k, float)
        Fb = _base_cdf(self.fam, self.p, self.alpha, self.lam, k)
        if self.zero is None:
            return Fb
        w = self.w
        if self.zero == 'zi':
            return np.where(k < 0, 0.0, w + (1 - w) * Fb)
        up = self._above(self.lam)
        over = (Fb - (1 - up)) / up                               # of the counts above zero: P(Y <= k)
        low = np.flatnonzero((up < 0.5) & (k >= 1))
        if len(low):                                              # from those above k, where few are above zero
            over[low] = 1 - _base_sf(self.fam, self.p, self.alpha, self.lam[low], np.broadcast_to(k, up.shape)[low]) / up[low]
        return np.where(k < 0, 0.0, np.where(k < 1, 1 - w, 1 - w + w * over))

    def sf(self, k):
        """P(Y > k), k per row."""
        k = np.asarray(k, float)
        Sb = _base_sf(self.fam, self.p, self.alpha, self.lam, k)
        if self.zero is None:
            return Sb
        if self.zero == 'zi':
            return np.where(k < 0, 1.0, (1 - self.w) * Sb)
        return np.where(k < 0, 1.0, np.where(k < 1, self.w, self.w * Sb / self._above(self.lam)))

    def rows(self, i):
        """The distribution of some of the rows."""
        return Dist(self.fam, self.p, self.alpha, self.lam[i], self.zero, None if self.w is None else np.asarray(self.w)[i])

    def mean(self):
        lam = self.lam
        if self.zero is None:
            return lam
        if self.zero == 'zi':
            return (1 - self.w) * lam
        return self.w * (lam / self._above(lam))

    def var(self):
        lam, V = self.lam, _base_var(self.fam, self.p, self.alpha, self.lam)
        if self.zero is None:
            return V
        m = self.mean()
        if self.zero == 'zi':
            return (1 - self.w) * (V + lam * lam) - m * m
        return self.w * ((V + lam * lam) / self._above(lam)) - m * m

    def p0(self):
        return np.exp(self.logpmf(np.zeros(len(self.lam))))


def _parts(key, kx, kz, has_alpha):
    """The slices of the parameter vector: statsmodels' order, the zero part
    first for zero-inflated and hurdle models."""
    if key not in ZERO:
        out = {'count': slice(0, kx)}
        if has_alpha:
            out['alpha'] = slice(kx, kx + 1)
        return out
    out = {'zero': slice(0, kz), 'count': slice(kz, kz + kx)}
    if has_alpha:
        out['alpha'] = slice(kz + kx, kz + kx + 1)
    return out


def _dist(m, X, Z, logoff, params=None):
    """The fitted distribution at design rows X (count part), Z (zero part)
    and offsets logoff (the log exposure or the offset)."""
    b = m['params'] if params is None else params
    parts = m['parts']
    lam = np.exp(np.clip(X @ b[parts['count']] + logoff, -700, 700))
    alpha = float(b[parts['alpha']][0]) if 'alpha' in parts else 0.0
    fam = FAMILY[m['model']] if 'alpha' in parts or FAMILY[m['model']] == 'poisson' else 'poisson'
    zero = ZERO.get(m['model'])
    w = None
    if zero == 'zi':
        w = special.expit(Z @ b[parts['zero']])
    elif zero == 'hurdle':
        w = -np.expm1(-np.exp(np.clip(Z @ b[parts['zero']] + logoff, -700, 700)))
    return Dist(fam, P_OF.get(m['model'], 2), alpha, lam, zero, w)


# ---------------------------------------------------------------------------
# the likelihood with its exact derivatives
# ---------------------------------------------------------------------------
# statsmodels' searches start alpha at 0.1 and stop by the score's size, its
# second derivatives of the zero-inflated Poisson leave out those by a
# coefficient of each part (its standard errors are then too small) and
# overflow for means above 355, and the others in two parts are taken by
# differences: with counts in the hundreds and more they lose the maximum,
# the standard errors or their digits. Every fit is held against these
# functions; they are shown under the report where statsmodels' numbers are
# not the report's.

def gamma_steps(y, s):
    """lgamma(y + s) - lgamma(s) - y log s, and what digamma and trigamma grow
    by from s to y + s: by Stirling's series for a large s, where the
    differences lose their digits."""
    t, L = y + s, np.log1p(y / s)
    r = lambda k: -np.expm1(k * L) / t ** k                     # 1 / t^k - 1 / s^k
    far = ((t - 0.5) * L - y + r(1) / 12 - r(3) / 360 + r(5) / 1260 - r(7) / 1680,
           L - r(1) / 2 - r(2) / 12 + r(4) / 120 - r(6) / 252 + r(8) / 240,
           r(1) + r(2) / 2 + r(3) / 6 - r(5) / 30 + r(7) / 42 - r(9) / 30)
    near = (special.gammaln(t) - special.gammaln(s) - y * np.log(s), special.digamma(t) - special.digamma(s), special.polygamma(1, t) - special.polygamma(1, s))
    return [np.where(s > 30, a, b) for a, b in zip(far, near)]


def count_rows(dist, y, eta, a):
    """The log-probability of each count y of a distribution with the log-mean
    eta and the dispersion a, its derivatives by eta and a, and the second
    ones."""
    m = np.exp(eta)
    if dist == 'poisson':
        return y * eta - m - special.gammaln(y + 1), [y - m], [[-m]]
    if dist == 'gp':              # the generalized Poisson, Var = m (1 + a)^2
        t, c = m + a * y, 1 + a
        l = eta + (y - 1) * np.log(t) - y * np.log(c) - t / c
        de, da = 1 + (y - 1) * m / t - m / c, (y - 1) * y / t - y / c - (y - m) / c ** 2
        ee, ea, aa = (y - 1) * a * y * m / t ** 2 - m / c, m / c ** 2 - (y - 1) * y * m / t ** 2, y / c ** 2 + 2 * (y - m) / c ** 3 - (y - 1) * y ** 2 / t ** 2
    elif dist == 'nb2':           # Var = m + a m^2: the size of a negative binomial is s = 1 / a
        s, u = 1 / a, 1 + a * m
        G, D, T = gamma_steps(y, s)
        l, D = G + y * eta - (y + s) * np.log1p(a * m), D - np.log1p(a * m)
        de, da = (y - m) / u, (y - m) / (a * u) - s ** 2 * D
        ee, ea = -m * (1 + a * y) / u ** 2, -m * (y - m) / u ** 2
        aa = 2 * s ** 3 * D + s ** 2 * (m / u + s ** 2 * T) - (y - m) * (1 + 2 * a * m) / (a * u) ** 2
    else:                         # 'nb1', Var = m (1 + a): s = m / a
        s, c = m / a, 1 + a
        G, D, T = gamma_steps(y, s)
        l, D = G + y * eta - (y + s) * np.log1p(a), D - np.log1p(a)
        de, da = s * D, (y - m) / (a * c) - s / a * D
        ee, ea = s * D + s ** 2 * T, -s / a * D - s ** 2 / a * T - s / c
        aa = (2 * s * D + s ** 2 * T) / a ** 2 + (m * (2 + 3 * a) - y * (1 + 2 * a)) / (a * c) ** 2
    return l - special.gammaln(y + 1), [de, da], [[ee, ea], [ea, aa]]


def count_loglik(b, dist, y, X, off=0.0, Z=None, cut=False):
    """The log-likelihood of each row at the estimates b, then the gradient and
    the second derivatives of their sum. b: the coefficients of Z (the design
    of the zeros a zero-inflated model adds), of X, and the dispersion. cut:
    the counts above zero, of a distribution cut off there (a hurdle's)."""
    k = 0 if Z is None else Z.shape[1]
    eta = X @ b[k:k + X.shape[1]] + off
    l, d, h = count_rows(dist, y, eta, b[-1])
    n = range(len(d))
    if cut or Z is not None:
        l0, e, g = count_rows(dist, 0.0 * y, eta, b[-1])        # of a zero in the row
    if cut:                       # divided by 1 - f(0)
        o = 1 / np.expm1(-l0)
        l = l - np.log(-np.expm1(l0))
        h = [[h[i][j] + o * g[i][j] + o * (1 + o) * e[i] * e[j] for j in n] for i in n]
        d = [d[i] + o * e[i] for i in n]
    if Z is not None:             # q: the probability that a zero is one of the count distribution's
        zeta, zero = Z @ b[:k], y == 0
        w, q = special.expit(zeta), np.where(zero, special.expit(l0 - zeta), 0.0)
        pq = q * special.expit(zeta - l0)
        l = np.where(zero, np.logaddexp(zeta, l0), l) - np.logaddexp(0, zeta)
        h = [[pq - w * special.expit(-zeta), *(-pq * e[j] for j in n)],
             *([-pq * e[i], *(np.where(zero, q * g[i][j] + pq * e[i] * e[j], h[i][j]) for j in n)] for i in n)]
        d = [zero - q - w, *(np.where(zero, q * e[i], d[i]) for i in n)]
    parts = [M for M in (Z, X, np.ones((len(y), 1)) if dist != 'poisson' else None) if M is not None]
    return (l, np.concatenate([M.T @ v for M, v in zip(parts, d)]),
            np.block([[M.T @ (v[:, None] * N) for N, v in zip(parts, row)] for M, row in zip(parts, h)]))


def climb(b, dist, y, X, off=0.0, Z=None, cut=False):
    """Newton's method from b to the top of the likelihood, a step shortened
    until it goes up; a negative binomial's alpha by its logarithm and up to
    1e6. The estimates, and count_loglik there."""
    u, log, k = np.array(b, dtype=float), dist[:2] == 'nb', 0 if Z is None else Z.shape[1]
    there = lambda u: np.append(u[:-1], np.exp(u[-1])) if log else u
    noise = 1e-14 * np.sqrt(y @ y)                              # the rounding of the log-likelihood
    if log:
        u[-1] = np.log(u[-1])
    with np.errstate(all='ignore'):
        now = count_loglik(there(u), dist, y, X, off, Z, cut)
        for _ in range(100):
            l, g, H = now[0].sum(), now[1].copy(), now[2].copy()
            if k and np.max(np.abs(Z @ u[:k])) > 60:            # a probability of 0 or 1: its estimates are at infinity
                break
            if log:               # by the logarithm
                g[-1] *= np.exp(u[-1]); H[-1] *= np.exp(u[-1]); H[:, -1] *= np.exp(u[-1]); H[-1, -1] += g[-1]
                if np.exp(u[-1]) > 0.99e6 and g[-1] > 0:        # alpha stays at its upper end
                    g[-1], H[-1], H[:, -1] = 0, 0, 0
            s = np.abs(np.diag(H))
            s = np.where(s > 1e-280, 1 / np.sqrt(np.maximum(s, 1e-280)), 0)          # (no step where the rows tell nothing)
            if not (np.all(np.isfinite(s * g)) and np.all(np.isfinite(H))):
                break
            v, V = np.linalg.eigh(-H * np.outer(s, s))
            step = s * (V @ ((V.T @ (s * g)) / np.maximum(np.abs(v), 1e-12)))      # uphill, also where the likelihood is not curved like a hill
            gain = step @ g
            far = max(np.max(np.abs(X @ step[k:k + X.shape[1]])), np.max(np.abs(Z @ step[:k])) if k else 0, abs(step[-1]) if log else 0)
            t = min(1.0, 8 / max(far, 1e-300))
            while t > 1e-9:
                to = u + t * step
                if log:
                    to[-1] = min(to[-1], np.log(1e6))
                new = count_loglik(there(to), dist, y, X, off, Z, cut)
                if new[0].sum() >= l - 1e-13 * abs(l) - noise:
                    break
                t /= 2
            else:
                break
            u, now = to, new
            if gain < 1e-9:       # (the step that was still to come is made)
                break
    return there(u), *now


def count_fit(dist, y, X, off=0.0, Z=None, cut=False):
    """The estimates of a count model at its highest likelihood, and
    count_loglik there: a Poisson model of the counts, of those above zero
    where the zeros are of two kinds; the zeros with them, also from a model
    of all counts, where the mean of a level with zeros only goes to 0; then
    the dispersion, from the moments."""
    at, off = (y > 0) if cut or Z is not None else (y >= 0), np.zeros(len(y)) + off
    flat = lambda M, v: np.linalg.lstsq(M, np.full(len(M), v), rcond=None)[0]           # the coefficients of a constant
    fit = climb(flat(X, np.log(y[at].sum() / np.exp(off[at]).sum())), 'poisson', y[at], X[at], off[at])
    if Z is not None:
        zeros, every = flat(Z, np.log(max(1 - at.mean(), 0.02) / at.mean())), climb(fit[0], 'poisson', y, X, off)
        fit = max((climb(np.append(zeros, f[0]), 'poisson', y, X, off, Z) for f in (fit, every)), key=lambda f: f[1].sum())
    elif cut:
        fit = climb(fit[0], 'poisson', y, X, off, None, True)
    if dist == 'poisson':
        return fit
    b, k = fit[0], len(fit[0]) - X.shape[1]
    if k:
        b[:k] *= min(1.0, 15 / np.max(np.abs(Z @ b[:k])))       # back from a plateau
    m = np.exp(X[at] @ b[k:] + off[at])
    r = (y[at] - m) ** 2 / m
    a = {'nb1': max(np.mean(r) - 1, 0.01), 'nb2': max(np.mean((r - 1) / m), 0.01 / np.mean(m)), 'gp': max(np.sqrt(np.mean(r)) - 1, -m.min() / y.max() / 2)}[dist]
    return climb(np.append(b, a), dist, y, X, off, Z, cut)


# ---------------------------------------------------------------------------
# fitting
# ---------------------------------------------------------------------------

FLAT = 1e-12        # a likelihood this flat in one direction, beside the parameters' own information, has no top there
FLOOR = 1e-10       # the information counted for an estimate at infinity, where there is less: its standard error is large, and the others keep their digits beside it


def _endless(b, dist, step, y, X, off=0.0, Z=None, cut=False):
    """Whether the likelihood rises along step without end, ever more slowly,
    from estimates b where that is all but over: the linear predictors of
    some rows can go 5 further or 5 back, and no probability changes, and
    nothing better lies far away; those of the other rows stay. So it is where
    every count of a level or a range is zero (a mean of 0), or where a
    probability is 0 or 1. What runs, the estimates of the 'zero' part or of
    the 'count' part, or None. 'idle': the step changes nothing at all, in the
    count part of a hurdle, which sees only the rows above zero: a level has
    none."""
    k = 0 if Z is None else Z.shape[1]
    n = k + X.shape[1]
    pairs = ([(Z @ b[:k], Z @ step[:k])] if k else []) + [(X @ b[k:n] + off, X @ step[k:n])]
    most = [float(np.max(np.abs(m))) for _, m in pairs]
    if max(most) == most[-1] <= 1e-12 * np.max(np.abs(X) @ np.abs(step[k:n])):        # the columns depend on each other in these rows
        return {'idle'} if cut else None
    pairs = [np.column_stack([at, np.where(np.abs(m) > 1e-4 * max(most), m / max(most), 0.0)]) for at, m in pairs]
    if not min(float(np.min(np.abs(p[p[:, 1] != 0, 0]), initial=np.inf)) for p in pairs) < 60:        # further out than a search goes
        return None
    go = lambda t: count_loglik(np.array([1.0, t] * len(pairs) + list(b[n:])), dist, y, pairs[-1], 0.0, pairs[0] if k else None, cut)
    l, _, H = go(0.0)
    if not abs(float(H[1:2 * len(pairs):2, 1:2 * len(pairs):2].sum())) < 1e-5 or any(not np.sum(np.abs(go(t)[0] - l)) < 1e-2 for t in (5.0, -5.0)):
        return None
    # nothing to gain that way, near or far (zeros that a zero part explains by itself can hide that a mean of 0 does it better)
    if max(float(np.sum(go(t)[0] - l)) for t in (5.0, -5.0, 15.0, -15.0, 45.0, -45.0)) > 1e-5 + 1e-15 * np.linalg.norm(y * pairs[-1][:, 0]):
        return None
    return {name for name, p in zip(('zero', 'count') if k else ('count',), pairs) if np.any(p[:, 1])}


def _standing(b, dist, *rows):
    """Where the estimates b stand on the likelihood: its value, how far away
    its top is in standard errors (infinite where there is none near: a
    plateau or a ridge), their covariance (none of an alpha at its upper end,
    which is given), and what runs to infinity (_endless), with 'floor' where
    the covariance counts more information there than there is; None: nothing.
    With less than 1e-5 of log-likelihood to gain one end is then as good as
    another, the standard errors there are large and mean nothing, and the
    other estimates have their own top and their own standard errors."""
    with np.errstate(all='ignore'):
        l, g, H = count_loglik(b, dist, *rows)
        l, cov = float(l.sum()), np.full((len(b), len(b)), np.nan)
        top = dist[:2] == 'nb' and b[-1] > 0.99 * ALPHA_MAX
        if top and not (b[-1] < 1.01 * ALPHA_MAX and g[-1] > 0):       # beyond the range, or on the way down
            return l, np.inf, cov, None
        k = len(b) - int(top)
        g, H = g[:k], H[:k, :k]
        s = np.abs(np.diag(H))
        if not (np.isfinite(l) and np.all(np.isfinite(H)) and np.any(s > 0)):
            return l, np.inf, cov, None
        s = 1 / np.sqrt(np.where(s > 0, s, s.max()))
        v, V = np.linalg.eigh(-H * np.outer(s, s))
        S, X, Z = s[:, None] * V, rows[1], rows[3] if len(rows) > 3 else None         # (the columns of S: a step along each direction)
        kz, u, runs, given = 0 if Z is None else Z.shape[1], V.T @ (s * g), {}, k - (0 if dist == 'poisson' or top else 1)       # (the dispersion comes last)
        most = np.max([np.max(np.abs(X @ S[kz:kz + X.shape[1]]), axis=0), np.zeros(k) if Z is None else np.max(np.abs(Z @ S[:kz]), axis=0)], axis=0)
        for j in np.flatnonzero((v < 1e-5) | (v < 1e-4 * most ** 2)):       # flat beside the other directions, or a linear predictor with a standard error above 100
            part = _endless(b, dist, np.append(S[:, j], np.zeros(len(b) - k)), *rows) if np.all(np.abs(V[given:, j]) < 1e-3) else None
            if part is not None:
                runs[j] = part
    ends = list(runs)
    if ends:
        what = set().union(*runs.values(), {'floor'} if np.min(v[ends]) < FLOOR else ())
        u[ends], v[ends] = 0.0, np.maximum(v[ends], FLOOR)
        ends = what
    else:
        ends = None
    if np.min(v) < FLAT:
        return l, np.inf, cov, None
    cov[:], cov[:k, :k] = 0.0, (V / v @ V.T) * np.outer(s, s)
    return l, math.sqrt(float(np.sum(u ** 2 / v))), cov, ends


def _attempt(fn):
    """Run a fit, keeping its warnings: only the warnings of the fit that is
    kept are passed on to the report (_replay); the trial steps of an
    optimiser that were thrown away are not the reader's concern, and
    numpy's overflow warnings inside a line search are not either."""
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter('always')
        try:
            r, err = fn(), None
        except Exception as e:  # noqa: BLE001 - reported to the page
            r, err = None, e
    return r, [w for w in caught if issubclass(w.category, UserWarning)], err


def _replay(caught):
    seen = set()
    for w in caught:
        t = (w.category, str(w.message))
        if t not in seen:
            seen.add(t)
            warnings.warn(str(w.message), w.category, stacklevel=2)


def _finite_fit(r, alpha_pos=False):
    if r is None:
        return False
    try:
        with np.errstate(all='ignore'):
            llf = float(r.llf)
        p = np.asarray(r.params, dtype=float)
    except Exception:  # noqa: BLE001
        return False
    if not (np.isfinite(llf) and np.all(np.isfinite(p))):
        return False
    return not alpha_pos or p[-1] > 0


def _converged(r):
    return bool((getattr(r, 'mle_retvals', None) or {}).get('converged', True))


# The optimiser steps of a fit, as statsmodels' fit() takes them.
STEPS = {'newton': {'method': 'newton', 'maxiter': 100}, 'bfgs': {'method': 'bfgs', 'maxiter': 1000, 'gtol': 1e-8},
         'polish': {'method': 'newton', 'maxiter': 50}}
PLANS = [['newton'], ['bfgs']]
PLANS_BFGS = [['bfgs'], ['newton']]


NEAR_0 = 1e-5       # the second derivatives of statsmodels' NegativeBinomial are rounding noise for an alpha below it, with counts about 1
ALPHA_MAX = 1e6     # climb's upper end of a negative binomial's alpha
MANY = 100          # with a mean above it BFGS cannot see the top of the likelihood to a millionth of a standard error: its terms are about y log y


NEAR_TOP = 1e-4     # two ends of a search with log-likelihoods closer than this are at the same top


def _clear_of_0(key, alpha, y):
    """Whether the second derivative by alpha of statsmodels' NegativeBinomial
    is more than rounding noise: that is of size 1e-16 / alpha^3 for the NB2
    and 1e-16 mean / alpha^3 for the NB1, beside the information on alpha of
    about mean^2 / 2 and 1/2 a row."""
    return alpha > NEAR_0 * max(float(np.mean(y)), 1e-300) ** (1 / 3 if key == 'nb1' else -2 / 3)


def _newton_safe(mod, b, far, cov):
    """Newton's method steps in alpha itself, BFGS over its logarithm: below
    alpha = 0 the trigamma of -1/alpha in statsmodels' NegativeBinomial takes
    scipy hours. From far standard errors below the top (0.1 in the shown
    code, whose BFGS may end elsewhere) a step is at most far standard errors
    of alpha long, where its second derivative can be seen."""
    from statsmodels.discrete.discrete_model import NegativeBinomial
    return not isinstance(mod, NegativeBinomial) or (_clear_of_0(mod.loglike_method, b[-1], mod.endog)
                                                     and b[-1] > 2 * max(far, 0.1) * math.sqrt(max(cov[-1, -1], 0.0)))


def _run(mod, start, plan):
    """The steps of a plan, each from where the last one ended; the warnings
    of the last step."""
    p, r, caught = start, None, []
    for s in plan:
        r, caught, e = _attempt(lambda: mod.fit(start_params=p, disp=0, **STEPS[s]))
        if e is not None:
            return None, caught, e
        p = np.asarray(r.params, dtype=float)
    return r, caught, None


def _fit_plans(mod, start, plans, stand, alpha_pos=False):
    """statsmodels' searches: try the plans in order and keep the first that
    ends at the top of the likelihood (stand(params): _standing), after a few
    Newton steps for the last digits where they lead nearer to it; else the
    highest end. (results, warnings, plan, whether the end is sure) or (None,
    [], None, False): where rounding stops BFGS is by chance, and elsewhere
    when the same numbers lie otherwise in memory, as in the shown code. So
    it is where counts are large (MANY), and where it says so itself. Where
    estimates run to infinity, sooner an end that has statsmodels' own
    standard errors, and none of its Newton steps: they add 1e-10 to second
    derivatives that are smaller there, and lead anywhere."""
    best = spare = None
    for plan in plans:
        r, w, e = _run(mod, start, plan)
        if e is not None or not _finite_fit(r, alpha_pos):
            continue
        plan, b = list(plan), np.asarray(r.params, float)
        _, far, cov, ends = stand(b)
        if plan[-1] != 'bfgs' and ends and ends & {'zero', 'count'}:
            continue
        sure = plan[-1] != 'bfgs' or _converged(r) and float(np.mean(mod.endog)) < MANY
        if (far > 1e-9 or not sure) and far < 0.1 and plan[-1] == 'bfgs' and ends is None and _newton_safe(mod, b, far, cov):
            r2, w2, e2 = _run(mod, b, ['polish'])
            far2 = stand(np.asarray(r2.params, float))[1] if e2 is None and _finite_fit(r2, alpha_pos) else np.inf
            if far2 < far or far2 < 1e-5 and not sure:
                r, w, plan, far, sure = r2, w2, plan + ['polish'], far2, True
        if far < 1e-5 and sure:
            if not (ends and 'floor' in ends):
                return r, w, plan, True
            spare = spare or (r, w, plan, True)
        if best is None or float(r.llf) > float(best[0].llf):
            best = (r, w, plan, False)
    return best if best and not (spare and float(spare[0].llf) > float(best[0].llf) - NEAR_TOP) else spare or (None, [], None, False)


def _back(key, k, TX, TZ):
    """The matrix that takes the k parameters of a model fitted to the
    designs X TX and Z TZ to those on X and Z (_parts has their order)."""
    from scipy.linalg import block_diag
    T = [TZ, TX] if key in ZERO else [TX]
    return block_diag(*T, np.eye(k - sum(len(t) for t in T)))


def _fit_core(key, y, X, Z, kw, own, start=None, hints=None):
    """_search in the designs as they are, or in units of their own (own:
    where statsmodels' searches need them, models.own_units, or have failed
    without them): params and cov are then taken back, and 'own' holds the
    fit's own, with the matrix that does it. The hints are of fits to the
    same designs, so in the same units."""
    if not own:
        return _search(key, y, X, Z, kw, start, hints)
    TX, TZ = models.own_basis(X), models.own_basis(Z)
    s0 = None if start is None else np.linalg.solve(_back(key, len(start), TX, TZ), np.asarray(start, dtype=float))
    out = _search(key, y, X @ TX, Z @ TZ, kw, s0, hints)
    b, V, A = out['params'], out['cov'], _back(key, len(out['params']), TX, TZ)
    out.update(params=A @ b, cov=A @ V @ A.T, own=(b, V, A))
    return out


def _search(key, y, X, Z, kw, start=None, hints=None):
    """Fit one model to arrays; the result as a plain dict: statsmodels'
    search where it ends at the top of the likelihood, by the exact
    derivatives, else count_fit's. The covariance is the exact one, which
    'res' (statsmodels' results object; a hurdle's 'zero_res' and
    'count_res') then holds too. start: starting values from the full model
    (the reduced fits of the effect tests). hints (from _get): 'base', the fit
    of the model this one contains at alpha = 0 (the Poisson for NB and GP,
    the ZIP for ZINB and ZIGP, the hurdle Poisson for the hurdle NB);
    'alpha', alpha of the sibling model (the NB2's for ZINB and the hurdle
    NB, the GP's for ZIGP), a start. How each fit was found (the optimiser
    steps and where they started; held: what statsmodels' numbers lacked) is
    kept for the code under the report."""
    import statsmodels.api as sm
    from statsmodels.discrete.count_model import ZeroInflatedGeneralizedPoisson, ZeroInflatedNegativeBinomialP, ZeroInflatedPoisson
    from statsmodels.discrete.discrete_model import GeneralizedPoisson, NegativeBinomial, Poisson
    from statsmodels.discrete.truncated_model import TruncatedLFNegativeBinomialP, TruncatedLFPoisson
    hints = hints or {}
    base, dist, zero = hints.get('base'), DIST[key], ZERO.get(key)
    kx, kz, nb = X.shape[1], Z.shape[1], DIST[key][:2] == 'nb'
    out = {'model': key, 'boundary': None, 'notes': [], 'warnings': [], 'plan': None, 'start': None, 'held': None, 'zero_steps': 100, 'ends': None, 'lost_llf': False}
    offset = np.log(kw['exposure']) if 'exposure' in kw else kw.get('offset')
    b0 = None if base is None else base['own'][0] if 'own' in base else base['params']
    at, given = np.ones(len(y), dtype=bool), start
    if zero == 'hurdle':
        # P(Y > 0) = 1 - exp(-exp(Z g + offset)), a binomial GLM with the complementary log-log link (statsmodels'
        # censored Poisson zero model), and a zero-truncated count model for Y > 0
        at = y > 0
        if at.all() or not at.any():
            raise ValueError('a hurdle model needs zeros and counts above zero')
        if base is not None:
            g1, out['zero_steps'] = base['zero_res'], base['zero_steps']
            b0 = b0[kz:]
        else:
            gmod = sm.GLM(at.astype(float), Z, family=sm.families.Binomial(link=sm.families.links.CLogLog()), offset=offset)
            g0, wg, eg = _attempt(lambda: gmod.fit(maxiter=100))       # (from its own start: the full model's estimates may be at infinity)
            if eg is not None:
                raise eg
            newton = lambda n: _attempt(lambda: gmod.fit(start_params=np.asarray(g0.params, float), method='newton', maxiter=n, warn_convergence=False))
            g1, wg1, eg1 = newton(100)
            with np.errstate(all='ignore'):
                top = eg1 is None and _finite_fit(g1) and g1.mle_retvals['converged'] and float(g1.llf) >= float(g0.llf) - 1e-9
            if not top:
                # a level or a range of zeros only, or of none: the likelihood rises without end, ever more slowly. The first end is
                # as good as any (_notes says what it is worth), with standard errors from the observed information
                g1, wg1, eg1 = newton(0)
                if eg1 is not None or not _finite_fit(g1) or not g0.converged:
                    raise ValueError('the zero part (P(Y > 0)) did not converge')
                out['zero_steps'], g1.mle_retvals['converged'] = 0, True
            out['warnings'] += wg + wg1
        given = None if start is None else start[kz:]
        # statsmodels 0.14's truncated models log an exposure twice (the Poisson inside gets the logged one):
        # they are given the log exposure as an offset, the same model
        kwo = {} if offset is None else {'offset': offset}
        mod = TruncatedLFPoisson(y, X, **kwo) if key == 'hp' else TruncatedLFNegativeBinomialP(y, X, p=2, **kwo)
    elif zero == 'zi':
        mod = (ZeroInflatedPoisson(y, X, exog_infl=Z, inflation='logit', **kw) if key == 'zip' else
               ZeroInflatedNegativeBinomialP(y, X, exog_infl=Z, p=2, **kw) if key == 'zinb' else ZeroInflatedGeneralizedPoisson(y, X, exog_infl=Z, p=1, **kw))
    else:
        mod = Poisson(y, X, **kw) if key == 'poisson' else GeneralizedPoisson(y, X, p=1, **kw) if key == 'gp' else NegativeBinomial(y, X, loglike_method=key, **kw)
    rows = (y[at], X[at], 0.0 if offset is None else np.asarray(offset, float)[at], Z if zero == 'zi' else None, zero == 'hurdle')
    stand = lambda b: _standing(np.asarray(b, float), dist, *rows)       # (.., what runs to infinity)

    # statsmodels' searches
    if key in ('zinb', 'zigp', 'hnb') and given is None:
        # from the estimates of the model at alpha = 0, with alpha from the sibling model and a constant one; the best end
        if b0 is None:
            raise ValueError(f'the {LABEL["zip" if zero == "zi" else "hp"]} that gives the starting values did not converge')
        starts = [('hint', hints['alpha'])] if hints.get('alpha') is not None and np.isfinite(hints['alpha']) else []
        starts += [('const', c) for c in ([0.5] if nb else [0.1, 0.0]) if not starts or abs(starts[0][1] - c) > 1e-6]
        # (Newton's method takes statsmodels' second derivatives of a zero-inflated model by differences: count_fit is sooner at the top)
        ends = [(*_fit_plans(mod, np.append(b0, a), PLANS_BFGS[:1] if zero == 'zi' else PLANS, stand, nb), {'from': label, 'alpha': float(a)}) for label, a in starts]
        high = [-np.inf if e[0] is None else float(e[0].llf) for e in ends]
        r, w, plan, sure, out['start'] = max(zip(ends, high), key=lambda e: (e[1] > max(high) - NEAR_TOP, e[0][3], e[1]))[0]
    else:
        r, w, plan, sure = _fit_plans(mod, given, PLANS_BFGS[:1] if key in ('nb2', 'nb1') else PLANS_BFGS if key == 'zip' else PLANS, stand, nb)
        if key == 'gp' and b0 is not None and (r is None or float(r.llf) < base['llf'] - 1e-8 * max(1.0, abs(base['llf']))):
            # the GP contains the Poisson at alpha = 0: from there
            r, w, plan, sure = _fit_plans(mod, np.append(b0, 0.0), PLANS_BFGS, stand)
            out['start'] = {'from': 'poisson', 'alpha': 0.0}

    # are they at the top of the likelihood? else count_fit's
    b, l, far, cov = None, -np.inf, np.inf, None
    if r is not None:
        b = np.asarray(r.params, float)
        l, far, cov, out['ends'] = stand(b)
        l = l if np.isfinite(l) else -np.inf
    fine = far < 1e-5 and sure
    if not fine or zero == 'zi' and out['ends']:       # (where the zeros' estimates run off, a better top may lie elsewhere)
        ends = [count_fit(dist, *rows) if given is None else climb(given, dist, *rows)]
        ends += [climb(b, dist, *rows)] if np.isfinite(l) and not fine else []
        ends = [(float(e[1].sum()), -i, e[0]) for i, e in enumerate(ends) if np.isfinite(e[1].sum()) and np.all(np.isfinite(e[0]))]
        if ends:
            top = max(ends)
            top = ends[0] if ends[0][0] > top[0] - 1e-7 * max(1.0, abs(top[0]) * 1e-3) else top
            l1, far1, cov1, ends1 = stand(top[2])
            if far1 < 1e-5 and not fine or l1 > l + NEAR_TOP:         # (on a plateau one end is as good as the other)
                b, l, far, cov, out['ends'] = top[2], l1, far1, cov1, ends1
                out['held'] = 'count_fit' if top[1] == 0 and given is None else 'climb'
    if b is None:
        raise ValueError('the fit did not reach a finite log-likelihood')
    if zero == 'hurdle' and out['ends'] and np.linalg.matrix_rank(X[at]) < kx:         # the data tell only X b in these rows: the shortest b that gives it
        out['ends'] = out['ends'] | {'idle'}
        b = np.append(np.linalg.pinv(X[at], rcond=1e-10) @ (X[at] @ b[:kx]), b[kx:])
    part = 0.0 if zero != 'hurdle' else float(g1.llf)
    if nb and base is not None and l + part <= base['llf'] + max(1e-6, 1e-10 * abs(base['llf'])):
        # no more likelihood than at alpha = 0: the report is that model's
        kept = {k: base.get(k) for k in ('res', 'zero_res', 'count_res', 'plan', 'warnings', 'held', 'ends', 'lost_llf', 'llf', 'converged')}
        cov = base['own'][1] if 'own' in base else base['cov']
        out.update(kept, boundary='alpha', model_fitted=base['model'], alpha_plan=plan or ['bfgs'], alpha_start=out['start'], params=np.asarray(base['own'][0] if 'own' in base else base['params'], float), cov=cov,
                   parts=_parts(key, kx, kz, False), has_alpha=False)
        out['k'] = len(out['params'])
        return out
    if nb and b[-1] > 0.99 * ALPHA_MAX:
        out['boundary'] = 'top'

    # statsmodels' results object, with these estimates and this covariance
    if out['held'] is None and np.all(np.isfinite(cov)):
        try:
            with np.errstate(all='ignore'):
                se, same = np.sqrt(np.diag(np.asarray(r.cov_params(), float))), abs(float(r.llf) - l) <= 1e-9 * max(1.0, abs(l))
        except Exception:  # noqa: BLE001 - it has none
            se, same = np.full(len(b), np.nan), False
        if not (same and np.allclose(se, np.sqrt(np.diag(cov)), rtol=1e-5, atol=0)):
            out['held'] = 'cov'
    if out['held'] is not None:
        r, w, e = _attempt(lambda: mod.fit(start_params=b, **_hold(out['ends'])))
        if e is not None:
            raise e
        r._results.normalized_cov_params = cov if np.all(np.isfinite(cov)) else None
        with np.errstate(all='ignore'):
            out['lost_llf'] = not abs(float(r.llf) - l) <= 1e-9 * max(1.0, abs(l))        # (of means below 1e-20 statsmodels' log-likelihood is wrong or nan)
        if out['lost_llf']:
            r._results._cache['llf'] = l
    good = far < 1e-5
    out['warnings'] += [] if good else w
    out['converged'] = good or (out['held'] is None and _converged(r))
    if zero == 'hurdle':
        from scipy.linalg import block_diag
        conv = getattr(g1, 'converged', None)
        out['converged'] = out['converged'] and bool((getattr(g1, 'mle_retvals', None) or {}).get('converged', True) if conv is None else conv)
        b, cov = np.concatenate([np.asarray(g1.params, float), b]), block_diag(np.asarray(g1.cov_params(), float), cov)
        out.update(res=None, zero_res=g1, count_res=r)
    else:
        out['res'] = r
    has_alpha = dist != 'poisson'
    out.update(plan=plan, params=b, cov=cov, llf=l + part, parts=_parts(key, kx, kz, has_alpha), k=len(b), has_alpha=has_alpha)
    return out


# statsmodels' results at given estimates, without a search
HOLD = {'method': 'newton', 'maxiter': 0, 'disp': 0, 'skip_hessian': True, 'warn_convergence': False}


def _hold(ends):
    """HOLD for a fit with these ends (_standing): after no step at all of
    Newton's method statsmodels still inverts the second derivatives, which
    are singular where estimates run to infinity; of BFGS it does not."""
    return {**HOLD, 'method': 'bfgs'} if ends else HOLD


def _get(tid, rows, spec, key):
    """The fit of one model, from the cache or fitted now."""
    ck = _key('fit', tid, rows, spec, key)
    hit = _cache_get(ck)
    if hit is not None:
        return hit
    P = _prep(tid, rows, spec)
    if ZERO.get(key) and not np.any(P['y'] == 0):
        raise ValueError(f'{P["spec"]["y"]} has no zeros: a zero-inflated or hurdle model has no zeros to fit')
    if ZERO.get(key) and np.all(P['y'] == 0):
        raise ValueError(f'every value of {P["spec"]["y"]} is zero')
    y, X, Z, kw = _expanded(P)
    hints = {}
    for role, other in (('alpha', SIBLING.get(key)), ('base', {**BASE, 'gp': 'poisson', 'zigp': 'zip'}.get(key))):      # (the base last: the other may set the units all go in)
        if other is None:
            continue
        try:
            o = _get(tid, rows, spec, other)
        except Exception:  # noqa: BLE001 - only a start
            continue
        if role == 'base':
            hints['base'] = o
        elif o['boundary'] is None:
            hints['alpha'] = float(o['params'][o['parts']['alpha']][0])
    m = _fit_core(key, y, X, Z, kw, P['own'], None, hints)
    if not m['converged'] and not P['own'] and not P.get('settled'):
        # in units of the designs' own the search does better; every model of the analysis then goes in them, as the code shows them together
        kept = {k: v for k, v in _CACHE.items() if v.get('P') is P}
        for k in kept:
            del _CACHE[k]
        P['own'] = True
        try:
            better = _get(tid, rows, spec, key)
        except Exception:  # noqa: BLE001 - then the first fit stands
            better = None
        if better is not None and better['converged'] and better['llf'] >= m['llf'] - 1e-6:
            _OWN.add(P['key'])
            return better
        for k in [k for k, v in _CACHE.items() if v.get('P') is P]:
            del _CACHE[k]
        P.update(own=False, settled=True)      # (it does no better: a separation, say)
        _CACHE.update(kept)
    m['key'] = ck
    m['P'] = P
    _rows_part(m, P)
    return _cache_put(ck, m)


def _rows_part(m, P):
    """Per row of the table (not repeated by Freq): the distribution and what
    comes from it."""
    X, Z = P['X'].to_numpy(float), P['Z'].to_numpy(float)
    D = _dist(m, X, Z, _logoff(P))
    y = P['y']
    ll = D.logpmf(y)
    m['D'] = D
    m['llobs'] = ll
    m['mean'] = D.mean()
    m['var'] = D.var()
    m['p0'] = D.p0()
    with np.errstate(divide='ignore', invalid='ignore'):
        m['pearson'] = (y - m['mean']) / np.sqrt(np.maximum(m['var'], 1e-300))       # (0 where a level has zeros only: its mean and its variance are 0)
    w = P['f'] if P['f'] is not None else np.ones(len(y))
    m['llf_rows'] = float(np.sum(w * ll))


# ---------------------------------------------------------------------------
# report tables
# ---------------------------------------------------------------------------

def _part_estimates(d, names, b, V, alpha, with_tests=True):
    """One part's estimates in JMP's order, the intercept at x = 0."""
    T = models.uncentre(d, names)
    if T is not None:
        b, V = T @ b, T @ V @ T.T
    se = np.sqrt(np.maximum(np.diag(V), 0)) if np.all(np.isfinite(V)) else np.sqrt(np.abs(np.diag(V)))
    z = float(stats.norm.ppf(1 - alpha / 2))
    rows = []
    for j, nm in enumerate(names):
        s = float(se[j]) if np.isfinite(se[j]) and se[j] > 0 else None
        zr = float(b[j] / s) if s else None
        rows.append({'term': d.label(nm), 'name': nm, 'estimate': float(b[j]), 'se': s, 'z': zr if with_tests else None,
                     'p': float(2 * stats.norm.sf(abs(zr))) if (zr is not None and with_tests) else None,
                     'lower': float(b[j] - z * s) if s else None, 'upper': float(b[j] + z * s) if s else None})
    rank = {'Intercept': -1}
    for i, e in enumerate(d.effects):
        for c in e.get('terms', []):
            rank.setdefault(c, i)
    rows.sort(key=lambda r: rank.get(r['name'], len(d.effects)))
    return rows


def _est_table(rows, alpha):
    lv = f'{100 * (1 - alpha):g}%'
    return rtable([col('term', 'Term', 'text'), col('estimate', 'Estimate'), col('se', 'Std Error'), col('z', 'z Ratio'),
                   col('p', 'Prob>|z|', 'p'), col('lower', f'Lower {lv}'), col('upper', f'Upper {lv}')], rows)


def _wald_effects(d, names, b, V):
    rows = []
    for e in d.effects:
        cols = [names.index(t) for t in e.get('terms', []) if t in names]
        if not cols:
            continue
        bb = b[cols]
        VV = V[np.ix_(cols, cols)]
        if not np.all(np.isfinite(VV)):
            rows.append({'source': e['label'], 'nparm': len(cols), 'df': len(cols), 'stat': None, 'p': None})
            continue
        stat = float(bb @ np.linalg.pinv(VV) @ bb)
        dfr = int(np.linalg.matrix_rank(VV))
        rows.append({'source': e['label'], 'nparm': len(cols), 'df': dfr, 'stat': stat, 'p': float(stats.chi2.sf(stat, dfr)) if dfr else None})
    return rows


def _effects_table(rows, lr=False):
    return rtable([col('source', 'Source', 'text'), col('nparm', 'Nparm', 'int'), col('df', 'DF', 'int'),
                   col('stat', 'L-R ChiSquare' if lr else 'Wald ChiSquare'), col('p', 'Prob>ChiSq', 'p')], rows)


def _crossed(d, name):
    return any(len(e['names']) > 1 and name in e['names'] for e in d.effects)


def _design_rows(d, di, settings):
    """Design rows for points given as {column name: value}; an unset
    continuous column sits at its mean, a categorical one at its first level."""
    import patsy
    n = len(settings)
    cols = {}
    for name, a in d.alias.items():
        if a == d.y_alias or a not in d.df:
            continue
        vals = [s.get(name) for s in settings]
        if a in d.categorical:
            lv = d.levels[a]
            cols[a] = pd.Categorical([lv[_level_index(lv, v)] if v is not None else lv[0] for v in vals], categories=lv)
        elif pd.api.types.is_numeric_dtype(d.df[a]):
            mn = float(d.df[a].mean())
            cols[a] = np.array([mn if v is None else float(v) for v in vals], dtype=float)
    frame = pd.DataFrame(cols, index=range(n))
    return np.asarray(patsy.build_design_matrices([di], frame, return_type='dataframe')[0], dtype=float)


def _level_index(levels, v):
    for i, lv in enumerate(levels):
        if lv == v:
            return i
    s = str(v)
    for i, lv in enumerate(levels):
        if level_label(lv) == s or str(lv) == s:
            return i
        try:
            if isinstance(lv, (float, int, np.floating)) and float(lv) == float(v):
                return i
        except (TypeError, ValueError):
            pass
    return 0


def _ratios(d, M, names, b, V, alpha, kind):
    """exp of the estimates as JMP's Odds Ratios report has them: per unit
    and over the range of a continuous main effect, between each pair of
    levels of a nominal one (for effects in no crossing)."""
    z = float(stats.norm.ppf(1 - alpha / 2))
    di = M.design_info
    unit, levels, skipped = [], [], []
    ok = np.all(np.isfinite(V))
    for e in d.effects:
        if len(e['names']) != 1:
            continue
        nm = e['names'][0]
        a = d.alias[nm]
        if _crossed(d, nm):
            skipped.append(nm)
            continue
        cols = [names.index(t) for t in e.get('terms', []) if t in names]
        if not cols:
            continue
        if a not in d.categorical:
            j = cols[0]
            bj = float(b[j])
            sj = math.sqrt(max(V[j, j], 0)) if ok else float('nan')
            x, own = d.df[a].to_numpy(float), models.counted(d, a)       # (a date counts in days)
            width, span = float(np.max(x) - np.min(x)), float(np.max(own) - np.min(own))
            unit.append({'term': nm, 'ratio': _exp(bj), 'lower': _exp(bj - z * sj), 'upper': _exp(bj + z * sj),
                         'p': float(stats.chi2.sf((bj / sj) ** 2, 1)) if sj > 0 else None,
                         'range': _exp(bj * span), 'range_lower': _exp((bj - z * sj) * span), 'range_upper': _exp((bj + z * sj) * span), 'span': width})
        else:
            lv = d.levels[a]
            L = _design_rows(d, di, [{nm: v} for v in lv])
            for i1 in range(len(lv)):
                for i2 in range(len(lv)):
                    if i1 == i2:
                        continue
                    dl = L[i1] - L[i2]
                    est = float(dl @ b)
                    se = math.sqrt(max(float(dl @ V @ dl), 0)) if ok else float('nan')
                    levels.append({'term': nm, 'level1': d.level_text(a, lv[i1]), 'level2': d.level_text(a, lv[i2]), 'ratio': _exp(est),
                                   'lower': _exp(est - z * se), 'upper': _exp(est + z * se),
                                   'p': float(stats.chi2.sf((est / se) ** 2, 1)) if se > 0 else None})
    return {'kind': kind, 'unit': unit, 'levels': levels, 'skipped': skipped}


def _exp(x):
    try:
        return math.exp(x) if np.isfinite(x) else None
    except OverflowError:
        return float('inf')


# ---------------------------------------------------------------------------
# counts.fit
# ---------------------------------------------------------------------------

def _dist_table(P, D_list, K=None):
    """Observed and expected frequencies of 0..K (the last bin holds the rest
    when the counts go above KMAX)."""
    y = P['y']
    w = P['f'] if P['f'] is not None else np.ones(len(y))
    ymax = int(np.max(y))
    K = min(ymax, KMAX) if K is None else K
    tail = ymax > K
    obs = np.array([np.sum(w[y == k]) for k in range(K)] + [np.sum(w[y >= K]) if tail else np.sum(w[y == K])], dtype=float)
    ks = np.arange(K + 1, dtype=float)
    exps = []
    for D in D_list:
        e = np.zeros(K + 1)
        n = len(y)
        for s in range(0, n, 20000):
            sl = slice(s, s + 20000)
            Ds = Dist(D.fam, D.p, D.alpha, D.lam[sl], D.zero, None if D.w is None else D.w[sl])
            pm = Ds.pmf(ks[None, :])
            if tail:
                pm[:, K] = 1 - Ds.cdf(np.full(len(Ds.lam), K - 1.0))
            e += w[sl] @ pm
        exps.append(e)
    return {'k': list(range(K + 1)), 'observed': obs, 'expected': exps, 'tail': bool(tail), 'K': K, 'n': float(np.sum(w))}


def _quantile_resid(m, P, seed):
    """Randomized quantile residuals (Dunn and Smyth 1996): u uniform between
    F(y - 1) and F(y), then the normal quantile of u; numpy's generator with
    this seed, one draw per row in the order of the rows. Counts far above
    their mean, where u is all but 1: from the probability above."""
    D = m['D']
    y = P['y']
    lo, hi = D.cdf(y - 1), D.cdf(y)
    v = np.random.default_rng(int(seed)).random(len(y))
    u = lo + (hi - lo) * v
    r = stats.norm.ppf(np.maximum(u, 1e-300))
    far = np.flatnonzero(u > FAR_U)
    if len(far):
        F, yf = D.rows(far), np.asarray(y, dtype=float)[far]
        r[far] = stats.norm.isf(np.maximum(F.sf(yf) + (1 - v[far]) * F.pmf(yf), 1e-300))
    m['far'] = bool(len(far)) or float(np.min(u, initial=1.0)) < 1e-15
    return r


def _quantile_lines(P, m, name, seed, one=''):
    """The shown code of these residuals: from u, or, with counts far above
    their mean, from the probability above."""
    say = f'randomized quantile residuals (Dunn and Smyth 1996), seed {int(seed)}'
    _quantile_resid(m, P, seed)
    if not m['far']:
        return [f'u = np.random.default_rng({int(seed)}).uniform(cdf(y - 1){one}, cdf(y){one})   # {say}', f'{name} = stats.norm.ppf(u)']
    zero = ZERO.get(m['model'])
    if _near_0(m):
        L = []
    elif m['boundary'] == 'alpha' or FAMILY[m['model']] == 'poisson':
        L = ['sf = lambda k: stats.poisson.sf(k, lam)']
    elif FAMILY[m['model']] == 'nb':
        L = ['sf = lambda k: stats.nbinom.sf(k, size, size / (size + lam))']
    else:
        a = m['D'].alpha
        n = max(5000, int(80 * (1 + a) ** 2 + 10 * (1 + a) * math.sqrt(float(np.max(m['D'].lam)))))      # as many as add anything
        L = [f'sf = lambda k: np.array([1 - F if F < 1 - 1e-9 else genpoisson_p.pmf(np.arange(int(kk) + 1, int(kk) + {n}), m_, a, 1).sum() for kk, m_, F in zip(np.broadcast_to(k, lam.shape), lam, cdf0(k))])']
    above = {'zi': '(1 - w) * sf(y)', 'hurdle': f'np.where(y > 0, w * {"sf0(y) / up" if _near_0(m) else "sf(y) / sf(0)"}, w)'}.get(zero, 'sf(y)')
    return [*L, f'v = np.random.default_rng({int(seed)}).random({"one.sum()" if one else "len(y)"})   # {say}',
            f'u = cdf(y - 1){one} + v * pmf(y){one}',
            f'q = ({above}){one} + (1 - v) * pmf(y){one}   # 1 - u, of counts far above their mean, where u is all but 1',
            f'{name} = np.where(u < 0.5, stats.norm.ppf(np.maximum(u, 1e-300)), stats.norm.isf(np.maximum(q, 1e-300)))']


@api('counts.fit')
def fit(table, y, rows=None, model='poisson', x=(), degree=1, zx=(), zero_same=True, exposure=None, offset=None, freq=None,
        alpha=0.05, seed=1, table_name='data'):
    if model not in LABEL:
        raise KeyError(f'no count model {model!r}')
    spec = _spec(y, x, degree, zx, zero_same, exposure, offset, freq)
    head = {'model': model, 'label': LABEL[model], 'short': SHORT[model]}
    try:
        m = _get(table, rows, spec, model)
    except Exception as e:  # noqa: BLE001 - a model that cannot be fitted is a message in its outline
        return {**head, 'error': str(e) or type(e).__name__}
    _replay(m['warnings'])
    P = m['P']
    d, dz = P['d'], P['dz']
    X, Z = P['X'], P['Z']
    names_x, names_z = list(X.columns), list(Z.columns)
    b, V = m['params'], m['cov']
    parts = m['parts']
    out = dict(head)
    n, k = P['n'], m['k']
    llf = m['llf']
    aic = -2 * llf + 2 * k
    out.update(n=n, nrows=len(P['y']), k=k, llf=llf, m2ll=-2 * llf, aic=aic, aicc=aic + (2 * k * (k + 1) / (n - k - 1) if n - k - 1 > 0 else float('nan')),
               bic=-2 * llf + k * math.log(n), converged=m['converged'], boundary=m['boundary'], alpha=alpha)
    wts = P['f'] if P['f'] is not None else np.ones(len(P['y']))
    out['zeros'] = {'observed': float(np.sum(wts * (P['y'] == 0))), 'predicted': float(np.sum(wts * m['p0']))}
    chi2 = float(np.sum(wts * m['pearson'] ** 2))
    out['pearson'] = {'chi2': chi2, 'df': n - k, 'ratio': chi2 / (n - k) if n - k > 0 else None}
    # estimates, effect tests and ratios by part
    est, eff, rat = {}, {}, {}
    sc = parts['count']
    est['count'] = _est_table(_part_estimates(d, names_x, b[sc], V[sc, sc], alpha), alpha)
    eff['count'] = _effects_table(_wald_effects(d, names_x, b[sc], V[sc, sc]))
    rat['count'] = _ratios(d, X, names_x, b[sc], V[sc, sc], alpha, 'rate')
    if 'zero' in parts:
        sz = parts['zero']
        est['zero'] = _est_table(_part_estimates(dz, names_z, b[sz], V[sz, sz], alpha), alpha)
        eff['zero'] = _effects_table(_wald_effects(dz, names_z, b[sz], V[sz, sz]))
        rat['zero'] = _ratios(dz, Z, names_z, b[sz], V[sz, sz], alpha, 'odds' if ZERO[model] == 'zi' else 'rate')
    if 'alpha' in parts:
        sa = parts['alpha']
        a = float(b[sa][0])
        s = math.sqrt(V[sa, sa][0, 0]) if np.isfinite(V[sa, sa][0, 0]) and V[sa, sa][0, 0] > 0 else None
        zc = float(stats.norm.ppf(1 - alpha / 2))
        interior = FAMILY[model] == 'gp'
        est['alpha'] = _est_table([{'term': 'α (dispersion)', 'estimate': a, 'se': s, 'z': a / s if (s and interior) else None,
                                    'p': float(2 * stats.norm.sf(abs(a / s))) if (s and interior) else None,
                                    'lower': a - zc * s if s else None, 'upper': a + zc * s if s else None}], alpha)
    elif FAMILY[model] == 'nb':
        est['alpha'] = _est_table([{'term': 'α (dispersion)', 'estimate': 0.0, 'se': None, 'z': None, 'p': None, 'lower': None, 'upper': None}], alpha)
    out['estimates'] = est
    out['effects'] = eff
    out['ratios'] = rat
    out['caption'] = _captions(model)
    # the rows
    out['rows'] = [int(i) for i in P['idx']]
    out['y'] = P['y']
    out['mean'] = m['mean']
    out['p0'] = m['p0']
    out['resid_pearson'] = m['pearson']
    out['resid_quantile'] = _quantile_resid(m, P, seed)
    out['seed'] = int(seed)
    out['freq'] = P['f']
    dt = _dist_table(P, [m['D']])
    out['dist'] = {'k': dt['k'], 'observed': dt['observed'], 'expected': dt['expected'][0], 'tail': dt['tail'], 'n': dt['n']}
    out['factors'] = _factors(P)
    out['notes'], out['warn'] = _notes(m, P, model, out)
    if model == 'poisson':
        out['poisson_tests'] = _poisson_tests(m)
    out['margeff'] = model in ('poisson', 'nb2', 'nb1', 'gp')
    out['code'] = _code_model(P, model, m, table_name, seed)
    return out


def _captions(model):
    z = ZERO.get(model)
    c = {'count': 'Count part: log of the mean' + (' of the count distribution' if z else '')}
    if z == 'zi':
        c['zero'] = 'Zero inflation: logit of P(structural zero)'
    elif z == 'hurdle':
        c['zero'] = 'Zero hurdle: P(Y > 0) = 1 − exp(−exp(xb)), complementary log-log'
    if FAMILY[model] != 'poisson':
        c['alpha'] = 'Dispersion'
    return c


def _factors(P):
    """The profiler's factors: the model's columns, then the exposure or offset."""
    d, dz = P['d'], P['dz']
    out, seen = [], set()
    for des in (d, dz):
        for e in des.effects:
            for nm in e['names']:
                if nm in seen:
                    continue
                seen.add(nm)
                a = des.alias[nm]
                if a in des.categorical:
                    out.append({'name': nm, 'type': 'categorical', 'levels': list(des.levels[a]), 'labels': [des.level_text(a, v) for v in des.levels[a]]})
                else:
                    xv = des.df[a].to_numpy(float)
                    out.append({'name': nm, 'type': 'continuous', 'min': float(np.min(xv)), 'max': float(np.max(xv)), 'mean': float(np.mean(xv))})
    for role in ('exposure', 'offset'):
        c = P['spec'][role]
        if c:
            v = P['expo'] if role == 'exposure' else P['off']
            out.append({'name': c, 'type': 'continuous', 'role': role, 'min': float(np.min(v)), 'max': float(np.max(v)), 'mean': float(np.mean(v))})
    return out


def _notes(m, P, model, out):
    notes, warn = [], []
    fam = FAMILY[model]
    if not m['converged']:
        warn.append(f'{LABEL[model]}: the optimiser did not report convergence; the estimates may not be the maximum of the likelihood.')
    if m['boundary'] == 'alpha':
        base = LABEL[BASE[model]]
        warn.append(f'α went to its lower bound 0: there is no overdispersion for this model to take up, and the {LABEL[model]} is the {base} '
                    f'(its estimates and log-likelihood are the {base}\'s; α = 0 has no standard error).')
    if m['boundary'] == 'top':
        warn.append(f'α went to the upper end of its range, {ALPHA_MAX:,.0f}: the likelihood grows with it without end, ever more slowly, as the counts '
                    'above zero come nearer to a logarithmic series distribution. The intercept of the count part goes with this α (the data tell only '
                    'log α + Intercept); the other estimates, the probabilities and the log-likelihood are that distribution\'s.')
    V = m['cov'][:-1, :-1] if m['boundary'] == 'top' else m['cov']
    if not np.all(np.isfinite(V)) or np.any(np.diag(V) <= 0):
        warn.append('The Hessian could not be inverted at the estimates: some standard errors are missing. A parameter may be at a bound '
                    '(an inflation probability near 0 or 1, α near 0) or not identified by these data.')
    b, ends = m['params'], m['ends'] or set()
    if ends & {'count', 'idle'}:
        warn.append(('Some estimates of the count part are not told by these data: in a level or a range no count is above zero. ' if 'idle' in ends else '')
                    + (f'Some estimates of the count part have no finite value: in a level or a range every count{" above zero is 1" if ZERO.get(model) == "hurdle" else " is zero"}, and the likelihood '
                       'goes on rising as the mean there goes to 0, an estimate of minus infinity. They are given where next to nothing was left to gain. ' if 'count' in ends else '')
                    + 'Their standard errors, and those of the terms coded with them, say nothing; the log-likelihood and the comparisons between the other levels hold. '
                    'To test the effect as a whole, take its likelihood ratio (Effect Tests > Likelihood Ratio), not Wald\'s test.')
    if 'zero' in m['parts']:
        at = m['parts']['zero']
        back = np.linalg.inv(models.own_basis(P['Z']))      # (the intercept at 0 of a year or a date is far away by itself)
        if 'zero' in ends or np.any(np.abs(back @ b[at]) > 12) or np.any(np.einsum('ij,jk,ik->i', back, V[at][:, at], back) > 12 ** 2):
            warn.append('The zero part has estimates, or standard errors, beyond ±12 on its link scale: a level or a range where every count is zero (or none is), '
                        'or no excess zeros at all. Its standard errors and tests are not reliable.')
        if ZERO[model] == 'zi' and np.max(m['D'].w) < 1e-4:
            warn.append('The zero-inflation probability is below 0.0001 in every row: the data have no excess zeros for this model.')
    if fam == 'gp' and 'alpha' in m['parts']:
        a = float(b[m['parts']['alpha']][0])
        if a < 0:
            notes.append(f'α = {a:.4g} < 0: the generalized Poisson is underdispersed here (its variance below the mean).')
    if model == 'poisson' and out['pearson']['ratio'] is not None and out['pearson']['ratio'] > 1.5:
        notes.append(f'Pearson χ²/DF is {out["pearson"]["ratio"]:.3g}: the counts vary more than a Poisson allows (overdispersion); '
                     'the Poisson\'s standard errors are then too small. A negative binomial or generalized Poisson takes it up, a zero-inflated '
                     'or hurdle model the part that comes from excess zeros.')
    if not abs(m['llf_rows'] - m['llf']) <= 1e-6 * max(1.0, abs(m['llf'])):
        warn.append(f'The probabilities computed for the report give a log-likelihood of {m["llf_rows"]:.6f}, the fit {m["llf"]:.6f}.')
    notes += m['notes']
    return notes, warn


def _zero_tests(y, m, X):
    """The statistics of statsmodels' test_poisson_zeros and
    test_poisson_zeroinflation_broek for a Poisson fit with the means m on the
    design X, by a scale on which nothing overflows (means above 700) and
    without subtracting what is all but equal (means of all but 0)."""
    none, low, high = y == 0, float(np.min(m)), float(np.max(m))
    # the zeros less those expected, by their variance; q: P(Y = 0) over its largest
    q, at = np.exp(low - m), np.sqrt(m)[:, None] * X
    at, w = at / np.maximum(np.max(np.abs(at), axis=0), 1e-300), q * np.sqrt(m)
    rest = w - at @ np.linalg.lstsq(at, w, rcond=None)[0]
    var = float(q @ stats.poisson.sf(1, m)) + math.exp(-low) * float(rest @ rest)
    # van den Broek's; a: 1 / P(Y = 0) over its largest
    a, scale = np.exp(m - high), math.exp(-high)
    var2 = float(np.sum(a * -np.expm1(-m))) - scale * float(np.sum(y))
    out = []
    for size, sign, var, half in ((float(np.sum(-np.expm1(-m[none]))) - math.exp(-low) * float(np.sum(q[~none])), 1, var, low / 2) if none.any() else (float(np.sum(q)), -1, var, -low / 2),
                                  (float(np.sum(a[none])) - len(y) * scale, 1, var2, high / 2) if none.any() else (float(len(y)), -1, var2, -high / 2)):
        with np.errstate(all='ignore'):
            out.append(float(sign * np.sign(size) * np.exp(np.log(abs(size)) + half - np.log(var) / 2)) if size and var > 0 else 0.0 if not size and var > 0 else None)
    return out


def _poisson_tests(m):
    """statsmodels' dispersion tests (Dean, Cameron-Trivedi) and the score test
    for excess zeros of a Poisson fit."""
    out = {}
    r = m['res']
    try:
        dg = r.get_diagnostic()
        dt = dg.test_dispersion()
        sf = dt.summary_frame()
        out['dispersion'] = rtable([col('method', 'Test', 'text'), col('alternative', 'Alternative variance', 'text'), col('stat', 'Statistic'), col('p', 'Prob>|z|', 'p')],
                                   [{'method': str(rw['method']), 'alternative': str(rw['alternative']).replace('mu', 'μ').replace(' a ', ' α ').replace('(1 + a)', '(1 + α)'),
                                     'stat': float(rw['statistic']), 'p': float(rw['pvalue'])} for _, rw in sf.iterrows()])
        rows = [{'test': label, 'stat': z, 'p': None if z is None else float(2 * stats.norm.sf(abs(z)))} for label, z in zip(
            ('Score test of P(Y = 0) (statsmodels, method "prob")', 'van den Broek score test'), _zero_tests(np.asarray(r.model.endog, float), np.asarray(r.predict(), float), np.asarray(r.model.exog, float)))]
        out['zero'] = rtable([col('test', 'Test', 'text'), col('stat', 'z'), col('p', 'Prob>|z|', 'p')], rows)
    except Exception as e:  # noqa: BLE001
        out['error'] = str(e)
    return out


# ---------------------------------------------------------------------------
# counts.compare
# ---------------------------------------------------------------------------

def _nested(P, a, b):
    """(restricted, full, df, boundary) when model a is nested in model b."""
    pairs = {('poisson', 'nb2'): (1, True), ('poisson', 'nb1'): (1, True), ('poisson', 'gp'): (1, False),
             ('zip', 'zinb'): (1, True), ('zip', 'zigp'): (1, False), ('hp', 'hnb'): (1, True)}
    if (a, b) in pairs:
        return pairs[(a, b)]
    if (a, b) == ('poisson', 'hp'):
        # the Poisson is the hurdle Poisson whose zero part has the count part's parameters
        if set(P['X'].columns) <= set(P['Z'].columns):
            return (P['Z'].shape[1], False)
    return None


def _vuong(ll1, ll2, w, k1, k2):
    m = ll1 - ll2
    n = float(np.sum(w))
    mean = float(np.sum(w * m) / n)
    sd = math.sqrt(float(np.sum(w * (m - mean) ** 2)) / (n - 1)) if n > 1 else 0.0
    if not sd > 1e-12 * max(1.0, abs(mean)):
        return None
    s = float(np.sum(w * m))
    out = {}
    for tag, corr in (('', 0.0), ('_aic', float(k1 - k2)), ('_bic', (k1 - k2) * math.log(n) / 2)):
        z = (s - corr) / (sd * math.sqrt(n))
        out['z' + tag] = z
        out['p' + tag] = float(stats.norm.sf(abs(z)))
    return out


@api('counts.compare')
def compare(table, y, rows=None, which=(), x=(), degree=1, zx=(), zero_same=True, exposure=None, offset=None, freq=None,
            alpha=0.05, table_name='data'):
    keys = [k for k in (which or []) if k in LABEL]
    keys = sorted(dict.fromkeys(keys), key=ORDER.index)
    spec = _spec(y, x, degree, zx, zero_same, exposure, offset, freq)
    try:
        P = _prep(table, rows, spec)
    except Exception as e:  # noqa: BLE001 - the data cannot be fitted: a message in the report
        return {'error': str(e) or type(e).__name__}
    for _ in range(2):         # (again when one of them has shown that they need units of their own)
        own, fits, failed = P['own'], {}, []
        for k in keys:
            try:
                fits[k] = _get(table, rows, spec, k)
            except Exception as e:  # noqa: BLE001
                failed.append({'model': k, 'label': LABEL[k], 'error': str(e)})
        if P['own'] == own:
            break
    n = P['n']
    w = P['f'] if P['f'] is not None else np.ones(len(P['y']))
    rows_out = []
    for k, m in fits.items():
        kk = m['k']
        aic = -2 * m['llf'] + 2 * kk
        ratio = float(np.sum(w * m['pearson'] ** 2)) / (n - kk) if n - kk > 0 else None
        rows_out.append({'model': k, 'label': LABEL[k], 'short': SHORT[k], 'k': kk, 'm2ll': -2 * m['llf'], 'aic': aic,
                         'aicc': aic + (2 * kk * (kk + 1) / (n - kk - 1) if n - kk - 1 > 0 else float('nan')),
                         'bic': -2 * m['llf'] + kk * math.log(n), 'zeros_obs': float(np.sum(w * (P['y'] == 0))),
                         'zeros_pred': float(np.sum(w * m['p0'])), 'dispersion': ratio, 'converged': m['converged'], 'boundary': m['boundary']})
    fin = [r['aicc'] for r in rows_out if r['aicc'] is not None and np.isfinite(r['aicc'])]
    if fin:
        best = min(fin)
        tot = sum(math.exp(-0.5 * (a - best)) for a in fin)
        for r in rows_out:
            r['weight'] = math.exp(-0.5 * (r['aicc'] - best)) / tot if np.isfinite(r['aicc']) else None
    lr, vu = [], []
    ks = list(fits)
    for i, a in enumerate(ks):
        for b_ in ks[i + 1:]:
            nest = _nested(P, a, b_)
            ma, mb = fits[a], fits[b_]
            if nest is not None:
                dfn, boundary = nest
                stat = max(0.0, 2 * (mb['llf'] - ma['llf']))
                p = float(stats.chi2.sf(stat, dfn))
                if boundary:
                    # P(T >= t) under the mixture: 1 at t = 0, half the chi2(1) tail above
                    p = 1.0 if stat < 1e-9 else 0.5 * p
                lr.append({'test': f'{SHORT[a]} vs {SHORT[b_]}', 'restricted': LABEL[a], 'full': LABEL[b_], 'lr': stat, 'df': dfn, 'p': p,
                           'boundary': boundary, 'mixture': '½χ²₀ + ½χ²₁' if boundary else f'χ²({dfn})'})
            else:
                v = _vuong(mb['llobs'], ma['llobs'], w, mb['k'], ma['k'])
                row = {'m1': LABEL[b_], 'm2': LABEL[a], 's1': SHORT[b_], 's2': SHORT[a]}
                if v is None:
                    row.update({'note': 'the two models give the same probabilities'})
                else:
                    row.update(v)
                    row['favours'] = SHORT[b_] if v['z_aic'] > 0 else SHORT[a]
                vu.append(row)
    dt = _dist_table(P, [fits[k]['D'] for k in fits])
    notes = []
    if any(r['boundary'] for r in lr):
        notes.append('α = 0 is on the boundary of the negative binomial\'s parameter space: the likelihood ratio statistic is then a 50:50 mixture of '
                     'χ²₀ and χ²₁ (Self and Liang 1987), and its p-value half the χ²₁ one.')
    if vu:
        notes.append('Vuong\'s test for non-nested models, computed here from the log-probability of each row under each model (statsmodels has no '
                     'Vuong test): z = √n·mean(m)/sd(m), m the difference of the two log-probabilities per row; the corrected statistics subtract '
                     '(k₁ − k₂) (AIC) or (k₁ − k₂)·log(n)/2 (BIC) from Σm, as R\'s pscl::vuong does. A positive z favours Model 1; the p-values are '
                     'one-sided, towards the model it favours. A zero-inflated model and its count model are nested at the boundary (π → 0); '
                     'Wilson (2015) shows that the Vuong test is not valid for that comparison: read it with the AICc and BIC.')
    notes.append('k counts every estimated parameter: the count part, the zero part and α, as statsmodels\' aic and bic do and as JMP counts its '
                 'AICc = AIC + 2k(k + 1)/(n − k − 1). Dispersion is Pearson χ²/(n − k), the Pearson residuals from each model\'s own mean and variance.')
    return {'models': rows_out, 'failed': failed, 'lr': lr, 'vuong': vu,
            'dist': {'k': dt['k'], 'observed': dt['observed'], 'expected': {k: e for k, e in zip(fits, dt['expected'])}, 'tail': dt['tail'], 'n': dt['n']},
            'notes': notes, 'code': _code_compare(P, fits, table_name)}


# ---------------------------------------------------------------------------
# likelihood-ratio effect tests, marginal effects, the profiler
# ---------------------------------------------------------------------------

@api('counts.lr_effects')
def lr_effects(table, y, rows=None, model='poisson', x=(), degree=1, zx=(), zero_same=True, exposure=None, offset=None, freq=None):
    spec = _spec(y, x, degree, zx, zero_same, exposure, offset, freq)
    try:
        m = _get(table, rows, spec, model)
    except Exception as e:  # noqa: BLE001
        return {'error': str(e)}
    P = m['P']
    fitted = m.get('model_fitted', model)
    yy, X, Z, kw = _expanded(P)
    b = m['params']
    out, failed = {}, []
    for part, des, M in (('count', P['d'], P['X']), ('zero', P['dz'], P['Z'])):
        if part not in m['parts']:
            continue
        names = list(M.columns)
        rows_out = []
        for e in des.effects:
            cols = [names.index(t) for t in e.get('terms', []) if t in names]
            if not cols:
                continue
            keep = [j for j in range(len(names)) if j not in cols]
            sl = m['parts'][part]
            full_idx = np.arange(len(b))
            drop = set(full_idx[sl][cols])
            start = np.array([b[j] for j in range(len(b)) if j not in drop])
            Xr, Zr = (X[:, keep], Z) if part == 'count' else (X, Z[:, keep])
            for begin in (start, None):       # (the full model's estimates are no start where they run to infinity)
                r, _w, err = _attempt(lambda: _fit_core(fitted, yy, Xr, Zr, kw, P['own'], begin))
                if err is None and r['converged']:
                    break
            if err is not None or not r['converged']:
                rows_out.append({'source': e['label'], 'nparm': len(cols), 'df': len(cols), 'stat': None, 'p': None})
                failed.append(e['label'])
                continue
            q = len(cols)
            if part == 'count' and ZERO.get(fitted) == 'hurdle':       # the levels that have a count above zero
                seen = X[yy > 0] @ models.own_basis(X)
                q = int(np.linalg.matrix_rank(seen) - np.linalg.matrix_rank(X[yy > 0][:, keep] @ models.own_basis(X[:, keep])))
            stat = max(0.0, 2 * (m['llf'] - r['llf']))
            rows_out.append({'source': e['label'], 'nparm': len(cols), 'df': q, 'stat': stat, 'p': float(stats.chi2.sf(stat, q)) if q else None})
        out[part] = _effects_table(rows_out, lr=True)
    notes = ['Each effect\'s L-R ChiSquare is twice the log-likelihood the model loses when it is refitted without the effect\'s terms '
             '(in that part of the model; the other parts keep theirs).']
    if failed:
        notes.append('The refit without ' + ', '.join(dict.fromkeys(failed)) + ' did not converge: no test.')
    return {'effects': out, 'notes': notes}


def _own_margeff(m, at, method, alpha):
    """get_margeff's table with the exact derivatives of the delta method, for
    a fit in units of the design's own (theta, V on X T, m['own']):
    get_margeff takes them by steps of one size, too long or too short where
    the columns are far from zero or differ much in size, and multiplies them
    with the covariance of the estimates in the table's units, where columns
    far from zero leave no digits. And for a generalized Poisson with an
    exposure or offset, which predicts with it (or fails, at one row), where
    the other models take the exposure as 1."""
    _y, X, _Z, _kw = _expanded(m['P'])
    k = X.shape[1]
    names = m['P']['X'].columns
    theta, V, A = m.get('own') or (np.asarray(m['params'], float), np.asarray(m['cov'], float), np.eye(k))
    theta, V, T = theta[:k], V[:k, :k], A[:k, :k]          # (alpha is no part of the mean)
    here = {'overall': lambda M: M, 'mean': lambda M: M.mean(axis=0)[None], 'median': lambda M: np.median(M, axis=0)[None],
            'zero': lambda M: np.where(np.ptp(M, axis=0) > 0, 0.0, M[0])[None]}[at](X)
    own = X @ T if at == 'overall' else (X @ T).mean(axis=0)[None] if at == 'mean' else here @ T
    mu = np.exp(own @ theta)                               # the mean count, the exposure at 1
    slope = T @ theta
    size = (np.ones_like(mu) if method[1] == 'y' and method[0] == 'e' else mu)[:, None] * (here if method.endswith('ex') else np.ones_like(here))
    effect = size.mean(axis=0) * slope
    J = size.mean(axis=0)[:, None] * T
    if method[0] == 'd':
        J = J + slope[:, None] * (size.T @ own) / len(own)
    se = np.sqrt(np.maximum(np.einsum('ij,jk,ik->i', J, V, J), 0.0))
    with np.errstate(divide='ignore', invalid='ignore'):
        z = effect / se
    q = stats.norm.ppf(1 - alpha / 2)
    return pd.DataFrame({'effect': effect, 'se': se, 'z': z, 'p': 2 * stats.norm.sf(np.abs(z)), 'lower': effect - q * se, 'upper': effect + q * se},
                        index=names)[np.ptp(X, axis=0) > 0]


def _own_margeff_code(at, method, alpha, own):
    """_own_margeff in the shown code, after the fit on X, or on Xo = X @ TX (own)."""
    ex, ey = method.endswith('ex'), method.startswith('ey')
    row = {'overall': ('np.asarray(X)', 'Xo', 'every row'), 'mean': ('np.asarray(X).mean(axis=0)[None]', 'Xo.mean(axis=0)[None]', 'the means of the design\'s columns'),
           'median': ('np.median(X, axis=0)[None]', 'here @ TX', 'the medians of the design\'s columns'),
           'zero': ('np.where(np.ptp(np.asarray(X), axis=0) > 0, 0.0, 1.0)[None]', 'here @ TX', 'zero')}[at]
    size = 'here' if ex and ey else 'mu[:, None] * here' if ex else 'np.ones((1, len(TX)))' if ey else 'mu[:, None]'
    q = f'stats.norm.ppf({1 - alpha / 2!r})'
    return [*(['# get_margeff differentiates by steps of one size, which do not fit columns like these: its effects, with the exact derivatives of the delta method'] if own else
              ['# get_margeff predicts with the model\'s exposure or offset here, unlike those of the other count models, and fails at one row: the effects at an exposure of 1',
               'TX = np.eye(X.shape[1]); Xo = np.asarray(X)']),
            'theta = np.asarray(fit.params)[:len(TX)]; V = np.asarray(fit.cov_params())[:len(TX), :len(TX)]; slope = TX @ theta',
            *([f'here = {row[0]}'] if ex or 'here' in row[1] else []),
            f'own_rows = {row[1]}   # {row[2]}, in the design\'s own units',
            *([] if ey else ['mu = np.exp(own_rows @ theta)   # the mean count, the exposure at 1']),
            f'size = {size}; effect = size.mean(axis=0) * slope',
            f'J = {"size.mean(axis=0)[:, None] * TX" if ex else "size.mean() * TX"}' + ('' if ey else f' + slope[:, None] * ({"size.T" if ex else "mu"} @ own_rows) / len(own_rows)'),
            'se = np.sqrt(np.diag(J @ V @ J.T)); z = effect / se',
            f'print(pd.DataFrame({{"effect": effect, "Std. Err.": se, "z": z, "Pr(>|z|)": 2 * stats.norm.sf(np.abs(z)), "lower": effect - {q} * se, "upper": effect + {q} * se}}, '
            'index=X.columns).iloc[1:])']


@api('counts.margeff')
def margeff(table, y, rows=None, model='poisson', at='overall', method='dydx', x=(), degree=1, zx=(), zero_same=True, exposure=None,
            offset=None, freq=None, alpha=0.05, table_name='data'):
    spec = _spec(y, x, degree, zx, zero_same, exposure, offset, freq)
    if model not in ('poisson', 'nb2', 'nb1', 'gp'):
        return {'error': f'statsmodels 0.14 has no marginal effects for the {LABEL[model]} (get_margeff: "not yet implemented for zero inflation"; '
                         'the hurdle model\'s fails): use the Prediction Profiler'}
    try:
        m = _get(table, rows, spec, model)
    except Exception as e:  # noqa: BLE001
        return {'error': str(e)}
    P = m['P']
    d = P['d']
    names = list(P['X'].columns)
    exact = 'own' in m or (m.get('model_fitted', model) == 'gp' and (P['expo'] is not None or P['off'] is not None))
    if exact:
        sf, exog_names = _own_margeff(m, at, method, alpha), names
    else:
        r = m['res']   # at alpha = 0 the negative binomial's fit is the Poisson's, and so are its effects
        sf, exog_names = r.get_margeff(at=at, method=method).summary_frame(alpha=alpha), list(r.model.exog_names)
    rows_out = []
    lv = f'{100 * (1 - alpha):g}%'
    for i, (nm, rw) in enumerate(sf.iterrows()):
        j = exog_names.index(nm) if nm in exog_names else None
        label = d.label(names[j]) if j is not None and j < len(names) else str(nm)
        vals = rw.to_numpy(float)
        rows_out.append({'term': label, 'name': names[j] if j is not None and j < len(names) else str(nm), 'effect': vals[0], 'se': vals[1],
                         'z': vals[2], 'p': vals[3], 'lower': vals[4], 'upper': vals[5]})
    rank = {}
    for i, e in enumerate(d.effects):
        for c in e.get('terms', []):
            rank.setdefault(c, i)
    rows_out.sort(key=lambda r: rank.get(r['name'], len(d.effects)))
    head = {'dydx': 'dy/dx', 'eyex': 'ey/ex', 'dyex': 'dy/ex', 'eydx': 'ey/dx'}.get(method, method)
    notes = [f'statsmodels\' get_margeff(at="{at}", method="{method}") of the mean count: '
             + ('the average of the effects over the rows.' if at == 'overall' else f'the effects at the {at} of the design columns.'),
             'It differentiates by the columns of the design: for a continuous column that is a main effect only, dE[Y]/dx; for the effect-coded '
             'columns of a nominal factor, or a crossing or power term, the derivative by that coded column (not a change of level).']
    if P['expo'] is not None or P['off'] is not None:
        notes.append('get_margeff predicts with the exposure at 1 (the offset at 0): these are effects on the rate per unit of exposure.')
    lines = _code_frame(P, table_name) + _code_designs(P) + _code_fit_lines(P, model, m, 'fit', back='own' not in m)
    lines += _own_margeff_code(at, method, alpha, 'own' in m) if exact else [f'print(fit.get_margeff(at={at!r}, method={method!r}).summary_frame(alpha={alpha!r}))']
    return {'table': rtable([col('term', 'Term', 'text'), col('effect', head), col('se', 'Std Error'), col('z', 'z Ratio'), col('p', 'Prob>|z|', 'p'),
                             col('lower', f'Lower {lv}'), col('upper', f'Upper {lv}')], rows_out),
            'notes': notes, 'code': _text(lines)}


def _gradient(fn, theta, h=1e-6):
    base = fn(theta)
    G = np.zeros((len(base), len(theta)))
    for j in range(len(theta)):
        s = h * max(1.0, abs(theta[j]))
        tp, tm = theta.copy(), theta.copy()
        tp[j] += s
        tm[j] -= s
        G[:, j] = (fn(tp) - fn(tm)) / (2 * s)
    return base, G


def _predictor(table, y, rows=None, alpha=0.05, model='poisson', x=(), degree=1, zx=(), zero_same=True, exposure=None, offset=None, freq=None):
    """The profiler's view of a fitted count model (see profile.py): E[Y] and
    P(Y = 0), with delta-method confidence intervals on the log and logit
    scales, at any settings of the factors (the exposure or offset among
    them)."""
    spec = _spec(y, x, degree, zx, zero_same, exposure, offset, freq)
    m = _get(table, rows, spec, model)
    P = m['P']
    facs = _factors(P)
    zc = float(stats.norm.ppf(1 - alpha / 2))

    def run(settings):
        Xn = _design_rows(P['d'], P['X'].design_info, settings)
        Zn = _design_rows(P['dz'], P['Z'].design_info, settings) if not P['same'] else Xn
        if P['spec']['exposure']:
            lo = np.log(np.array([s[P['spec']['exposure']] for s in settings], dtype=float))
        elif P['spec']['offset']:
            lo = np.array([s[P['spec']['offset']] for s in settings], dtype=float)
        else:
            lo = np.zeros(len(settings))

        theta, V, A = m.get('own') or (np.asarray(m['params'], float), m['cov'], None)

        def g(t):
            D = _dist(m, Xn, Zn, lo, t if A is None else A @ t)
            with np.errstate(divide='ignore'):
                return np.concatenate([np.log(D.mean()), special.logit(np.clip(D.p0(), 1e-300, 1 - 1e-16))])
        val, G = _gradient(g, theta)
        ns = len(settings)
        se = np.sqrt(np.maximum(np.einsum('ij,jk,ik->i', G, V, G), 0)) if np.all(np.isfinite(V)) else np.full(len(val), np.nan)
        lm, lp, sm_, sp = val[:ns], val[ns:], se[:ns], se[ns:]
        out = []
        for name, pred, lower, upper, bounded in ((f'Mean {spec["y"]}', np.exp(lm), np.exp(lm - zc * sm_), np.exp(lm + zc * sm_), False),
                                                  (f'P({spec["y"]} = 0)', special.expit(lp), special.expit(lp - zc * sp), special.expit(lp + zc * sp), True)):
            ok = bool(np.all(np.isfinite(lower)))
            out.append({'name': name, 'pred': pred, 'lower': lower if ok else None, 'upper': upper if ok else None, 'bounded': bounded})
        return out
    observed = {}
    for des in (P['d'], P['dz']):
        for nm, a in des.alias.items():
            if nm in observed or a not in des.df:
                continue
            observed[nm] = [None if v is None or (isinstance(v, float) and math.isnan(v)) else (v.item() if hasattr(v, 'item') else v) for v in des.df[a].astype(object)]
    for role, key in (('exposure', 'expo'), ('offset', 'off')):
        if P['spec'][role]:
            observed[P['spec'][role]] = np.asarray(P[key], dtype=float).tolist()
    return profile_mod.Predictor(facs, run, observed)


# counts.profile (the traces), counts.maximize and counts.importance, as every profiled model
profile_mod.expose('counts', _predictor, alpha=True)


# ---------------------------------------------------------------------------
# the Python code under the reports
# ---------------------------------------------------------------------------

def _code_frame(P, table_name, extra=()):
    """Read the exported table, keep the report's rows and the model's
    columns, the page's level order; Freq repeats rows."""
    lines = [code_head(table_name, [*extra, 'import patsy', 'from scipy import stats'])]
    rows = P['rows']
    tid = P['tid']
    if rows is not None:
        n = data.TABLES[tid]['n'] if tid in data.TABLES else None
        keep = [int(r) for r in rows]
        if n is not None and len(keep) > n / 2:
            drop = sorted(set(range(n)) - set(keep))
            if drop:
                lines.append(f'df = df.drop(index={drop})   # the rows the report leaves out')
        else:
            lines.append(f'df = df.loc[{keep}]   # the rows of the report')
    spec = P['spec']
    cols = list(dict.fromkeys([spec['y'], *spec['x'], *spec['zx'], *(c for c in (spec['exposure'], spec['offset'], spec['freq']) if c)]))
    lines.append(f'd = df[{json.dumps(cols)}].dropna()')
    for des in (P['d'], P['dz']):
        for nm in cols:
            a = des.alias.get(nm)
            if a is None or a not in des.categorical:
                continue
            lv = des.levels[a]
            numeric = all(isinstance(v, (float, int, np.floating, np.integer)) for v in lv)
            cats = json.dumps([float(v) for v in lv] if numeric else [str(v) for v in lv])
            src = f'd[{json.dumps(nm)}].astype(float)' if numeric else f'd[{json.dumps(nm)}]'
            line = f'd[{json.dumps(nm)}] = pd.Categorical({src}, categories={cats})   # the level order of the table'
            if line not in lines:
                lines.append(line)
    if spec['freq']:
        fq = json.dumps(spec['freq'])
        lines.append(f'd = d[d[{fq}] > 0]')
        lines.append(f'd = d.loc[d.index.repeat(d[{fq}].astype(int))]   # Freq: each row counts that many times (the models take no weights)')
    return lines


def _code_designs(P):
    lines = [f'X = patsy.dmatrix({json.dumps(models.code_formula(P["d"], lhs=False))}, d, return_type="dataframe")   # the count part, JMP\'s effect coding']
    if not P['same']:
        lines.append(f'Z = patsy.dmatrix({json.dumps(models.code_formula(P["dz"], lhs=False))}, d, return_type="dataframe")   # the zero part')
    else:
        lines.append('Z = X   # the zero part has the same effects')
    if P['own']:
        lines += ['from scipy.linalg import block_diag', *models.OWN_CODE,
                  'TX, TZ = own(X), own(Z); Xo, Zo = np.asarray(X) @ TX, np.asarray(Z) @ TZ',
                  'back = lambda k, *T: block_diag(*T, np.eye(k - sum(map(len, T))))   # the matrix that takes k estimates to the table\'s units']
    return lines


def _kw_code(P):
    spec = P['spec']
    if spec['exposure']:
        return f', exposure=d[{json.dumps(spec["exposure"])}]'
    if spec['offset']:
        return f', offset=d[{json.dumps(spec["offset"])}]'
    return ''


def _logoff_code(P):
    spec = P['spec']
    if spec['exposure']:
        return f'np.log(d[{json.dumps(spec["exposure"])}])'
    if spec['offset']:
        return f'd[{json.dumps(spec["offset"])}]'
    return 'None'


def _plan_lines(var, ctor, plan, start_expr=None):
    """A model and the optimiser steps of its fit, each from where the last ended."""
    L = [f'{var}_model = {ctor}']
    s = start_expr
    for step in plan or ['bfgs']:
        o = STEPS[step]
        opts = ', '.join(f'{k}={v!r}' for k, v in o.items() if k != 'method')
        sp = f'start_params={s}, ' if s else ''
        L.append(f'{var} = {var}_model.fit({sp}method="{o["method"]}", {opts}, disp=0)')
        s = f'{var}.params'
    return L


def _cached(P, key):
    """The cached fit of another model of the same data, or None."""
    return _CACHE.get(_key('fit', P['tid'], P['rows'], P['spec'], key))


def zip_cov(model, b):
    """The covariance of the estimates b of a zero-inflated Poisson model, from
    the second derivatives of its log-likelihood. Those of statsmodels 0.14
    leave out the ones by a coefficient of each part, and overflow for means
    above 355: its standard errors are too small, or missing."""
    X, Z, zero, k = model.exog, model.exog_infl, model.endog == 0, model.exog_infl.shape[1]
    lam, zeta = model.predict(b, which='mean-main'), Z @ b[:k]
    w, q = special.expit(zeta), np.where(zero, special.expit(-zeta - lam), 0.0)      # P(structural zero); that a zero is one of the Poisson's
    pq = q * special.expit(zeta + lam)
    info = lambda A, h, B: A.T @ (h[:, None] * B)
    return np.linalg.inv(np.block([[info(Z, w * special.expit(-zeta) - pq, Z), info(Z, -pq * lam, X)],
                                   [info(X, -pq * lam, Z), info(X, np.where(zero, q, 1) * lam - pq * lam ** 2, X)]]))


_SHOWN = {'zip_cov': (zip_cov,), 'count_loglik': (gamma_steps, count_rows, count_loglik), 'climb': (gamma_steps, count_rows, count_loglik, climb),
          'count_fit': (gamma_steps, count_rows, count_loglik, climb, count_fit)}


def _text(lines):
    """The lines of a code; a function or an import that several of its models
    need stands once."""
    out, seen = [], set()
    for ln in lines:
        if ln.startswith(('def ', 'from scipy import special')):
            if ln in seen:
                continue
            seen.add(ln)
        out.append(ln)
    return '\n'.join(out)


def _functions(name):
    return ['from scipy import special', *(source_of(f) + '\n\n' for f in _SHOWN[name])]


def _fit_lines(P, key, m, var, start=None, cov=True):
    """One model as the backend found it (fitted_lines), on the designs of the code."""
    own, zero, above = P['own'], ZERO.get(key), []
    yv, off = f'd[{json.dumps(P["spec"]["y"])}].to_numpy(float)', _logoff_code(P)
    X, Z = ('Xo', 'Zo') if own else ('np.asarray(X)', 'np.asarray(Z)')
    if zero == 'hurdle':
        above = [f'at = ({yv} > 0)   # the counts above zero']
        yv, X = f'{yv}[at]', f'{X}[at]'
    args = f'{yv}, {X}' + ('' if off == 'None' else f', off=np.asarray({off}, float)' + ('[at]' if zero == 'hurdle' else '')) + (f', Z={Z}' if zero == 'zi' else ', cut=True' if zero == 'hurdle' else '')
    return fitted_lines(key, m, var, _ctors(P)[key], args, start, cov, above, own, (X, P['X'].shape[1]))


def fitted_lines(key, m, var, ctor, args, start=None, cov=True, above=(), own=False, design=None):
    """The lines of one fit m of _search: statsmodels' steps, or Newton's method
    on the exact likelihood where these do not reach its top; then (cov) the
    exact covariance where statsmodels' is another. ctor: statsmodels' model;
    args: the arrays count_loglik takes, both as the code writes them; above:
    lines these need first; own: on a design in units of its own; design: a
    hurdle's, in the rows above zero, and its number of columns."""
    held, plan, args, ends = m.get('held'), m.get('plan'), f'"{DIST[key]}", {args}', m.get('ends') or ()
    if held == 'count_fit':
        L = [*_functions('count_fit'), *above, f'{var}_model = {ctor}',
              f'b, _, _, H = count_fit({args})   # Newton\'s method with exact derivatives: statsmodels\' searches do not reach the top of this likelihood']
    else:
        L = _plan_lines(var, ctor, plan, start)
        if held == 'climb':
            L += [*_functions('climb'), *above, f'b, _, _, H = climb(np.asarray({var}.params), {args})   # on from there with exact derivatives, to the top of the likelihood']
        elif held == 'cov' and cov and key == 'zip' and 'floor' not in ends and not m.get('lost_llf'):
            return L + [*_functions('zip_cov'), f'{var}._results.normalized_cov_params = zip_cov({var}_model, np.asarray({var}.params))   # the summary\'s standard errors are then these']
        elif held == 'cov' and cov:
            L += [*_functions('count_loglik'), *above,
                  f'b = np.asarray({var}.params); H = count_loglik(b, {args})[2]   # the exact second derivatives: statsmodels\' lose their digits here']
        else:
            return L
    if 'idle' in ends:
        L.append(f'b = np.append(np.linalg.pinv({design[0]}, rcond=1e-10) @ ({design[0]} @ b[:{design[1]}]), b[{design[1]}:])   # a level has no count above zero: of the estimates that say the same of the others, the shortest')
    if held != 'cov' or 'idle' in ends:
        L.append(f'{var} = {var}_model.fit(start_params=b, {", ".join(f"{k}={v!r}" for k, v in _hold(ends).items())})'
                 + (f'; {var}.mle_retvals["converged"] = True' if m['converged'] else '') + '   # statsmodels\' results for these estimates')
    if cov:
        if m['boundary'] == 'top':
            L.append(f'V = np.{"zeros(H.shape)" if own else "full(H.shape, np.nan)"}; V[:-1, :-1] = np.linalg.inv(-H[:-1, :-1]); {var}._results.normalized_cov_params = V'
                     '   # their covariance; alpha is at the upper end of its range and has no standard error')
        elif 'floor' in ends:
            L += ['s = np.abs(np.diag(H)); s = 1 / np.sqrt(np.where(s > 0, s, s.max())); v, U = np.linalg.eigh(-H * np.outer(s, s))',
                  f'{var}._results.normalized_cov_params = (U / np.maximum(v, {FLOOR:g}) @ U.T) * np.outer(s, s)   # their covariance: some estimates run to infinity (a mean of 0, a probability of 0 or 1), and their standard errors mean nothing']
        else:
            L.append(f'{var}._results.normalized_cov_params = {"np.linalg.inv(-H)   # their covariance" if np.all(np.isfinite(m["cov"])) else "np.full(H.shape, np.nan)   # the likelihood is flat here: they have no standard errors"}')
        if m.get('lost_llf'):
            L.append(f'{var}._results._cache["llf"] = count_loglik(b, {args})[0].sum()   # the log-likelihood: statsmodels\' own goes wrong in rows with a mean below 1e-20')
    return L


def _ctors(P, own=None):
    """statsmodels' models as the code writes them; own: on the designs in units of their own."""
    yv, kw, off = f'd[{json.dumps(P["spec"]["y"])}]', _kw_code(P), _logoff_code(P)
    X, Z = ('Xo', 'Zo') if (P['own'] if own is None else own) else ('X', 'Z')
    offc = '' if off == 'None' else f', offset={off}'
    return {'poisson': f'sm.Poisson({yv}, {X}{kw})', 'nb2': f'sm.NegativeBinomial({yv}, {X}, loglike_method="nb2"{kw})',
            'nb1': f'sm.NegativeBinomial({yv}, {X}, loglike_method="nb1"{kw})', 'gp': f'sm.GeneralizedPoisson({yv}, {X}, p=1{kw})',
            'zip': f'sm.ZeroInflatedPoisson({yv}, {X}, exog_infl={Z}, inflation="logit"{kw})',
            'zinb': f'sm.ZeroInflatedNegativeBinomialP({yv}, {X}, exog_infl={Z}, p=2{kw})',
            'zigp': f'sm.ZeroInflatedGeneralizedPoisson({yv}, {X}, exog_infl={Z}, p=1{kw})',
            'hp': f'TruncatedLFPoisson({yv}, {X}{offc})', 'hnb': f'TruncatedLFNegativeBinomialP({yv}, {X}, p=2{offc})'}


def _code_fit_lines(P, key, m, var, back=True):
    """The statsmodels calls of one fit, as the backend made them; back: a fit
    in units of the design's own goes on in the table's."""
    zero, own, st = ZERO.get(key), P['own'], m.get('start') or {}
    base = {'zinb': 'zip', 'zigp': 'zip', 'hnb': 'hp'}.get(key)
    L = []
    if zero == 'hurdle':
        # the hurdle in its two parts
        off, yv = _logoff_code(P), f'd[{json.dumps(P["spec"]["y"])}]'
        L.append('from statsmodels.discrete.truncated_model import TruncatedLFPoisson, TruncatedLFNegativeBinomialP')
        L.append(f'zero = sm.GLM(({yv} > 0).astype(float), {"Zo" if own else "Z"}, family=sm.families.Binomial(link=sm.families.links.CLogLog()), offset={off}).fit(maxiter=100)')
        L.append('zero = zero.model.fit(start_params=zero.params, method="newton", ' + ('maxiter=100)   # Newton: standard errors from the observed information' if m['zero_steps'] else
                 'maxiter=0, warn_convergence=False)   # its standard errors from the observed information; Newton\'s steps would go on without end, as the likelihood does'))
        var = 'count'
    if m['boundary'] == 'alpha':
        fitted = m['model_fitted']
        if zero is None:
            L += _plan_lines('nb', _ctors(P)[key], m.get('alpha_plan'))
            L.append('# alpha went to its bound 0: the negative binomial is the Poisson, whose estimates the report shows')
            L += _fit_lines(P, fitted, m, var)
        else:
            name = 'zip_fit' if zero == 'zi' else 'tpois'
            L += _fit_lines(P, fitted, m, name)
            L += [f'# the {LABEL[key]} goes to alpha = 0: it is the {LABEL[fitted]}, whose estimates the report shows', f'{var} = {name}']
        key = fitted
    elif m['held'] == 'count_fit' or not (base or st):
        L += _fit_lines(P, key, m, var)
        if key in ('nb2', 'nb1') and m['held'] != 'count_fit':
            at = next(i for i, ln in enumerate(L) if 'method="bfgs"' in ln)
            L[at] += '   # BFGS searches over log(alpha) in statsmodels\' NegativeBinomial'
    else:
        # from the estimates of the model at alpha = 0, and an alpha
        name = {'gp': 'pois', 'hnb': 'tpois'}.get(key, 'zip_fit')
        L += _fit_lines(P, base or 'poisson', _cached(P, base or 'poisson') or {}, name, cov=False)
        if key == 'gp':
            L.append('# the generalized Poisson from the Poisson (alpha = 0 inside it): its default start ended below the Poisson')
        a = repr(st.get('alpha', 0.5))
        sib = SIBLING.get(key)
        there = (_cached(P, sib) or {}) if st.get('from') == 'hint' else {}
        if there and not there['start']:       # (one that had a start of its own: its alpha as a number)
            L += _fit_lines(P, sib, there, f'{sib}_fit', cov=False)
            a = f'{sib}_fit.params.iloc[-1]'
        at = len(L)
        L += _fit_lines(P, key, m, var, f'np.append({name}.params, {a})')
        if zero == 'zi':
            L[at + len(m['plan'] or ['bfgs'])] += '   # from the ZIP\'s estimates (the best of the starts tried)'
    if own and back and zero is None:      # (the models in two parts stay in units of the design's own: _code_params_lines)
        raw = _ctors(P, own=False)[key]
        if m['held'] or m['ends']:
            L.append(f'T = back(len({var}.params), TX); there = {raw}.fit(start_params=T @ np.asarray({var}.params), {", ".join(f"{k}={v!r}" for k, v in _hold(m["ends"]).items())}); '
                     f'there._results.normalized_cov_params = T @ {var}._results.normalized_cov_params @ T.T; {f"""there._results._cache["llf"] = {var}.llf; """ if m["lost_llf"] else ""}{var} = there   # the same in the table\'s units')
        else:
            steps = STEPS['newton'] if key not in ('nb1', 'nb2') or _clear_of_0(key, m['params'][-1], P['y']) else {'method': 'newton', 'maxiter': 0}
            L.append(f'{var} = {raw}.fit(start_params=back(len({var}.params), TX) @ np.asarray({var}.params), '
                     f'{", ".join(f"{k}={v!r}" for k, v in steps.items())}, disp=0)   # on from there, in the table\'s units')
    if zero == 'hurdle':
        L.append('# the log exposure goes in as an offset: statsmodels 0.14\'s truncated models log an exposure twice. Without an exposure and')
        L.append('# with the same effects in both parts this is HurdleCountModel(y, X, dist=...).fit()')
    return L


def _code_params_lines(P, key, m, var):
    """params, llf and k of a fit in the code, as the report counts them."""
    if P['own'] and key in ZERO:
        two = ZERO[key] == 'hurdle'
        par, cov = ('np.concatenate([zero.params, count.params])', 'block_diag(zero.cov_params(), count.cov_params())') if two else (f'np.asarray({var}.params)', f'np.asarray({var}.cov_params())')
        return [f'{var}_params = {par}; A = back(len({var}_params), TZ, TX); {var}_params = A @ {var}_params   # the zero part first, in the table\'s units',
                f'{var}_se = np.sqrt(np.diag(A @ {cov} @ A.T))' + (f'; {var}_se[-1] = np.nan   # (alpha is at the upper end of its range)' if m['boundary'] == 'top' else '') if np.all(np.isfinite(m['cov'])) else f'{var}_se = np.nan   # the likelihood is flat here: they have no standard errors', f'{var}_llf = {"zero.llf + count.llf" if two else var + ".llf"}']
    if ZERO.get(key) == 'hurdle':
        return [f'{var}_params = np.concatenate([zero.params, count.params])   # the zero part first, as HurdleCountModel orders them',
                f'{var}_llf = zero.llf + count.llf']
    return [f'{var}_params = np.asarray({var}.params)', f'{var}_llf = {var}.llf']


def _near_0(m):
    """Whether the count part of a hurdle has a mean so near 0 that its P(Y > 0),
    taken as 1 - P(0), loses digits."""
    return ZERO.get(m['model']) == 'hurdle' and float(np.min(m['D'].lam)) < 1e-6


def _code_dist_lines(P, key, m, var):
    """The fitted distribution per row in the code: lam, the zero part, pmf and cdf."""
    fam = FAMILY[key]
    fitted = m.get('model_fitted', key)
    if m['boundary'] == 'alpha':
        fam = 'poisson'
    L = []
    zero, near_0 = ZERO.get(key), _near_0(m)
    if zero == 'hurdle':
        eta = f'{"Xo" if P["own"] else "np.asarray(X)"} @ np.asarray(count.params)[:X.shape[1]]' + (f' + {_logoff_code(P)}' if _logoff_code(P) != 'None' else '')
        L.append(f'lam = np.exp({f"np.maximum({eta}, -700)" if near_0 else eta})')
        L.append('w = np.asarray(zero.predict())   # P(Y > 0)')
        alpha = 'np.asarray(count.params)[-1]'
    elif zero == 'zi':
        L.append(f'lam = np.asarray({var}.predict(which="mean-main"))   # the count distribution\'s mean')
        L.append(f'w = 1 - np.asarray({var}.predict(which="prob-main"))   # P(structural zero)')
        alpha = f'np.asarray({var}.params)[-1]'
    else:
        L.append(f'lam = np.asarray({var}.predict())')
        alpha = f'np.asarray({var}.params)[-1]'
    if fam == 'poisson':
        L += ['pmf0 = lambda k: stats.poisson.pmf(k, lam)', 'cdf0 = lambda k: stats.poisson.cdf(k, lam)']
        if near_0:
            L += ['sf0 = lambda k: stats.poisson.sf(k, lam); up = -np.expm1(-lam)   # P(Y > k); P(Y > 0), also where the mean is so near 0 that it cannot be seen beside 1']
    elif fam == 'nb':
        pp = P_OF[key]
        size = '1 / a' if pp == 2 else 'lam / a'
        L += [f'a = {alpha}; size = {size}   # NB{pp}: Var = lam + a lam^{pp}']
        L += ['from scipy import special',
              'pmf0 = lambda k: np.exp(special.gammaln(k + size) - special.gammaln(size) - special.gammaln(k + 1) + special.xlogy(k, lam / (size + lam)) - size * np.log1p(lam / size))',
              'cdf0, sf0 = lambda k: special.betaincc(k + 1, size, lam / (size + lam)), lambda k: special.betainc(k + 1, size, lam / (size + lam))',
              'up = -np.expm1(-size * np.log1p(lam / size))   # P(Y > 0), also where the mean is so near 0 that it cannot be seen beside 1'] if near_0 else [
              'pmf0 = lambda k: stats.nbinom.pmf(k, size, size / (size + lam))', 'cdf0 = lambda k: stats.nbinom.cdf(k, size, size / (size + lam))']
    else:
        L += [f'a = {alpha}',
              'from statsmodels.distributions.discrete import genpoisson_p',
              'pmf0 = lambda k: genpoisson_p.pmf(k, lam, a, 1)   # statsmodels\' generalized Poisson, p = 1',
              'cdf0 = lambda k: np.array([genpoisson_p.pmf(np.arange(int(kk) + 1), m_, a, 1).sum() if kk >= 0 else 0.0 for kk, m_ in zip(np.broadcast_to(k, lam.shape), lam)])']
    if zero == 'zi':
        L += ['pmf = lambda k: (1 - w) * pmf0(k) + w * (np.asarray(k) == 0)', 'cdf = lambda k: np.where(np.asarray(k) < 0, 0, w + (1 - w) * cdf0(k))',
              'mean = (1 - w) * lam']
    elif near_0:
        L += ['pmf = lambda k: np.where(np.asarray(k) == 0, 1 - w, w * pmf0(k) / up)',
              'cdf = lambda k: np.where(np.asarray(k) < 0, 0, np.where(np.asarray(k) == 0, 1 - w, 1 - w + w * np.where(up < 0.5, 1 - sf0(k) / up, (cdf0(k) - (1 - up)) / up)))',
              'mean = w * (lam / up)']
    elif zero == 'hurdle':
        L += ['f0 = pmf0(0)', 'pmf = lambda k: np.where(np.asarray(k) == 0, 1 - w, w * pmf0(k) / (1 - f0))',
              'cdf = lambda k: np.where(np.asarray(k) < 0, 0, np.where(np.asarray(k) == 0, 1 - w, 1 - w + w * (cdf0(k) - f0) / (1 - f0)))',
              'mean = w * lam / (1 - f0)']
    else:
        L += ['pmf, cdf, mean = pmf0, cdf0, lam']
    _ = fitted
    return L


def _code_model(P, key, m, table_name, seed):
    lines = _code_frame(P, table_name) + _code_designs(P) + _code_fit_lines(P, key, m, 'fit') + _code_params_lines(P, key, m, 'fit')
    if P['own'] and key in ZERO:
        lines.append('print(pd.DataFrame({"Estimate": fit_params, "Std Error": fit_se}, [*Z.columns, *X.columns, "alpha"][:len(fit_params)]))')
    elif ZERO.get(key) != 'hurdle':
        lines.append('print(fit.summary())')
    else:
        lines += ['print(zero.summary())', 'print(count.summary())']
    k = m['k']
    lines.append(f'k = {k}; n = len(d); print(fit_llf, -2 * fit_llf + 2 * k, -2 * fit_llf + k * np.log(n))   # log-likelihood, AIC, BIC')
    lines += _code_dist_lines(P, key, m, 'fit')
    y = json.dumps(P['spec']['y'])
    K = min(int(np.max(P['y'])), KMAX)
    tail = int(np.max(P['y'])) > KMAX
    lines.append(f'y = d[{y}].to_numpy()')
    lines.append('p0 = pmf(np.zeros(len(y)))   # P(Y = 0) per row')
    if tail:
        lines.append(f'expected = [pmf(np.full(len(y), j)).sum() for j in range({K})] + [(1 - cdf(np.full(len(y), {K - 1}))).sum()]   # the rootogram: {K} and above in the last bin')
    else:
        lines.append(f'expected = [pmf(np.full(len(y), j)).sum() for j in range({K + 1})]   # the rootogram\'s expected frequencies: sums of the predicted probabilities')
    first = '' if P['spec']['freq'] is None else '[~d.index.duplicated()]'
    if first:
        lines.append('one = ~d.index.duplicated()   # one row of each repeated (Freq) row, for the residuals')
    lines += _quantile_lines(P, m, 'quantile_resid', seed, '[one]' if first else '')
    lines.append('print(p0.sum(), np.round(expected, 3))   # predicted zeros; expected frequencies of 0, 1, ...')
    lines += _centred_code(P)
    return _text(lines)


def _centred_code(P):
    """The comment the code carries when a main effect was centred like its crossings."""
    names = []
    for des in (P['d'], P['dz']):
        for t in getattr(des, 'centered_main', {}) or {}:
            nm = des.name.get(models.read_factor(t)[0])
            if nm and nm not in names:
                names.append(nm)
    if not names:
        return []
    return [f'# {", ".join(names)}: the main effect is centred like its crossings, so patsy codes them as JMP does; the report\'s',
            '# Intercept is at 0 instead of the mean: Intercept - sum(mean * slope)']


def _code_compare(P, fits, table_name):
    lines = _code_frame(P, table_name) + _code_designs(P)
    lines.append('ll, k = {}, {}   # the log-probability of each row under each model, the number of parameters')
    for key, m in fits.items():
        var = f'fit_{key}'
        lines.append(f'# {LABEL[key]}')
        lines += _code_fit_lines(P, key, m, var)
        if ZERO.get(key) == 'hurdle':
            lines += [f'll[{key!r}] = np.log(np.where(d[{json.dumps(P["spec"]["y"])}] > 0, zero.predict(), 1 - zero.predict()))',
                      f'll[{key!r}][d[{json.dumps(P["spec"]["y"])}].to_numpy() > 0] += count.model.loglikeobs(np.asarray(count.params))',
                      f'k[{key!r}] = len(zero.params) + len(count.params)']
        else:
            lines += [f'll[{key!r}] = {var}.model.loglikeobs(np.asarray({var}.params))   # pandas params: positional [-1] inside statsmodels needs an array', f'k[{key!r}] = len({var}.params)']
    lines += ['n = len(d)',
              'for a in k: print(a, k[a], -2 * ll[a].sum(), -2 * ll[a].sum() + 2 * k[a], -2 * ll[a].sum() + k[a] * np.log(n))   # k, -2LL, AIC, BIC',
              'def vuong(m1, m2):   # R pscl::vuong: raw, AIC- and BIC-corrected z; positive favours m1',
              '    m = ll[m1] - ll[m2]; s = m.std(ddof=1) * np.sqrt(n)',
              '    return [(m.sum() - c) / s for c in (0, k[m1] - k[m2], (k[m1] - k[m2]) * np.log(n) / 2)]',
              'def lr(small, big, df=1, boundary=True):   # boundary: alpha = 0, a 50:50 mixture of chi2(0) and chi2(1)',
              '    s = max(0, 2 * (ll[big].sum() - ll[small].sum())); return s, (0.5 if boundary else 1) * stats.chi2.sf(s, df)']
    ks = list(fits)
    for i, a in enumerate(ks):
        for b in ks[i + 1:]:
            nest = _nested(P, a, b)
            if nest is not None:
                lines.append(f'print("{SHORT[a]} vs {SHORT[b]}", lr({a!r}, {b!r}, {nest[0]}, {nest[1]}))')
            else:
                lines.append(f'print("{SHORT[b]} vs {SHORT[a]}", vuong({b!r}, {a!r}))')
    return _text(lines)


# ---------------------------------------------------------------------------
# the graphs as matplotlib code
# ---------------------------------------------------------------------------
# Under each graph the report shows Python that draws it with matplotlib from
# a CSV export of the table (the notebook runs it): the report's rows, the
# models fitted as the report fits them (the code under each model), the
# light theme's colours, the graph's size at 100 pixels an inch. The page
# sends what it chose (the rootogram's style and ticks, the models of an
# overlay); counts.plot_code writes the code of one graph.
COLORS = {k: c for k, c in zip(ORDER, ['#b0413e', '#2f6690', '#3a7d44', '#6c5b7b', '#1f8a78', '#9c8200', '#8c564b', '#b8408f', '#12808f'])}
BAR, POINT, TEXT, MUTED, SURFACE, REF = '#8fa9c2', '#2f6690', '#161b22', '#5d6773', '#f8f9fb', '#c0392b'


def _code_var_lines(P, key, m):
    """The variance of Y in each row, from the fitted distribution (as the
    report's Pearson residuals take it)."""
    fam = 'poisson' if m['boundary'] == 'alpha' else FAMILY[key]
    base = {'poisson': 'lam', 'nb': f'lam + a * lam ** {P_OF.get(key, 2)}', 'gp': 'lam * (1 + a) ** 2'}[fam]
    zero = ZERO.get(key)
    if zero == 'zi':
        return [f'var = (1 - w) * ({base} + lam ** 2) - mean ** 2   # Var(Y): the count distribution\'s ({base}), mixed with the structural zeros']
    if zero == 'hurdle':
        return [f'var = w * (({base} + lam ** 2) / {"up" if _near_0(m) else "(1 - f0)"}) - mean ** 2   # Var(Y): the count distribution\'s ({base}), truncated at zero, behind the hurdle']
    return [f'var = {base}   # Var(Y)']


def _model_lines(P, key, m, table_name):
    """Read, keep the report's rows, fit the model as the report does, and
    its distribution per row: pmf, cdf, mean."""
    return (_code_frame(P, table_name, ['import matplotlib.pyplot as plt']) + _code_designs(P) + _code_fit_lines(P, key, m, 'fit')
            + _code_dist_lines(P, key, m, 'fit') + [f'y = d[{json.dumps(P["spec"]["y"])}].to_numpy()'])


def _one_lines(P):
    """The rows once each (Freq repeats them for the fit)."""
    if P['spec']['freq']:
        return ['one = ~d.index.duplicated()   # each row once (the fit repeats a row Freq times)']
    return ['one = np.ones(len(y), dtype=bool)']


def _expected_lines(P):
    K = min(int(np.max(P['y'])), KMAX)
    tail = int(np.max(P['y'])) > KMAX
    c = [f'K = {K}   # the counts 0 to {K}' + (f', the last bin holding {K} and above' if tail else '')]
    if tail:
        c.append('expected = np.array([pmf(np.full(len(y), j)).sum() for j in range(K)] + [(1 - cdf(np.full(len(y), K - 1))).sum()])   # the sums of the predicted probabilities')
    else:
        c.append('expected = np.array([pmf(np.full(len(y), j)).sum() for j in range(K + 1)])   # the sums of the predicted probabilities')
    c.append('observed = np.bincount(np.minimum(y, K).astype(int), minlength=K + 1)' + ('   # Freq: a row counted that many times' if P['spec']['freq'] else ''))
    return c


def _ticks_line(plot):
    tv = [int(v) for v in plot.get('tickvals') or []]
    tt = [str(t) for t in plot.get('ticktext') or []]
    return f'ax.set_xticks({tv}, {json.dumps(tt, ensure_ascii=False)})   # the page\'s ticks'


def _rootogram_code(P, key, m, table_name, plot):
    style = plot.get('style') if plot.get('style') in ('hanging', 'standing', 'suspended') else 'hanging'
    yname = P['spec']['y']
    c = _model_lines(P, key, m, table_name) + _expected_lines(P)
    c += ['k = np.arange(K + 1)', 'so, se = np.sqrt(observed), np.sqrt(np.maximum(expected, 0))',
          f'fig, ax = plt.subplots(figsize=({float(plot.get("width") or 340) / 100:g}, 2.7), layout="constrained")']
    if style == 'hanging':
        c.append(f'ax.bar(k, so, bottom=se - so, width=0.8, color="{BAR}", edgecolor="{SURFACE}", linewidth={_pt(0.6)})   # √observed, hanging from the curve of √expected')
    elif style == 'standing':
        c.append(f'ax.bar(k, so, width=0.8, color="{BAR}", edgecolor="{SURFACE}", linewidth={_pt(0.6)})   # √observed, from zero')
    else:
        c.append(f'ax.bar(k, se - so, width=0.8, color="{BAR}", edgecolor="{SURFACE}", linewidth={_pt(0.6)})   # √expected − √observed, from zero')
    if style != 'suspended':
        c.append(f'ax.plot(k, se, color="{COLORS[key]}", linewidth={_pt(1.8)}, marker="o", markersize={_pt(5)})   # √expected')
    c += [f'ax.axhline(0, color="{MUTED}", linewidth={_pt(1)})', _ticks_line(plot), f'ax.set_xlabel({json.dumps(yname)})',
          f'ax.set_ylabel("{"√Expected − √Observed" if style == "suspended" else "√Frequency"}")', f'ax.set_title({json.dumps(LABEL[key])})', 'plt.show()']
    return _text(c)


def _overlay_code(P, keys, tid, rows, spec, table_name, plot):
    yname = P['spec']['y']
    c = _code_frame(P, table_name, ['import matplotlib.pyplot as plt']) + _code_designs(P)
    c += [f'y = d[{json.dumps(yname)}].to_numpy()'] + [ln for ln in _expected_lines(P) if not ln.startswith('expected')]
    c.append('expected = {}   # each model\'s expected frequencies: the sums of its predicted probabilities')
    tail = int(np.max(P['y'])) > KMAX
    for key in keys:
        m = _get(tid, rows, spec, key)
        c.append(f'# {LABEL[key]}')
        c += _code_fit_lines(P, key, m, f'fit_{key}') + _code_dist_lines(P, key, m, f'fit_{key}')
        if tail:
            c.append(f'expected[{key!r}] = np.array([pmf(np.full(len(y), j)).sum() for j in range(K)] + [(1 - cdf(np.full(len(y), K - 1))).sum()])')
        else:
            c.append(f'expected[{key!r}] = np.array([pmf(np.full(len(y), j)).sum() for j in range(K + 1)])')
    names = {k: SHORT[k] for k in keys}
    colors = {k: COLORS[k] for k in keys}
    c += ['k = np.arange(K + 1)',
          f'names, colors = {json.dumps(names)}, {json.dumps(colors)}',
          f'fig, ax = plt.subplots(figsize=({float(plot.get("width") or 520) / 100:g}, 3.2), layout="constrained")',
          f'bars = ax.bar(k, np.sqrt(observed), width=0.8, color="{BAR}", edgecolor="{SURFACE}", linewidth={_pt(0.6)}, label="Observed")   # √observed, standing',
          'curves = []',
          'for key, e in expected.items():',
          f'    curves += ax.plot(k, np.sqrt(np.maximum(e, 0)), color=colors[key], linewidth={_pt(1.8)}, marker="o", markersize={_pt(5)}, label=names[key])   # √expected',
          f'ax.axhline(0, color="{MUTED}", linewidth={_pt(1)})', _ticks_line(plot), f'ax.set_xlabel({json.dumps(yname)})', 'ax.set_ylabel("√Frequency")',
          f'fig.legend(handles=[bars, *curves], loc="outside lower center", ncols={min(6, len(keys) + 1)}, frameon=False, fontsize={_pt(11)})',
          f'ax.set_title({json.dumps(f"{yname} rootogram, the models overlaid")})', 'plt.show()']
    return _text(c)


def _zero_code(P, key, m, table_name):
    yname = P['spec']['y']
    fq = P['spec']['freq']
    n = len(P['y'])
    c = _model_lines(P, key, m, table_name) + _one_lines(P)
    c += ['p0 = pmf(np.zeros(len(y)))   # P(Y = 0) per row',
          'mu, pz, yy = np.asarray(mean, dtype=float)[one], np.asarray(p0, dtype=float)[one], y[one]',
          f'w = d[{json.dumps(fq)}].to_numpy(float)[one]   # Freq weighs the observed shares' if fq else 'w = np.ones(len(yy))',
          'order = np.argsort(mu, kind="stable"); m = len(mu); g = max(1, min(10, m // 15))   # the rows by predicted mean, in ten groups at most',
          'gx, gy = [], []',
          'for j in range(g):',
          '    i = order[j * m // g:(j + 1) * m // g]',
          '    if w[i].sum() > 0:',
          '        gx.append((w[i] * mu[i]).sum() / w[i].sum()); gy.append((w[i] * (yy[i] == 0)).sum() / w[i].sum())   # the group\'s mean and its share of zeros',
          'lo, hi = (mu.min(), mu.max()) if mu.max() > mu.min() else (mu.min() - 0.5, mu.max() + 0.5)',
          'cx = np.linspace(lo, hi, 80)',
          'fig, ax = plt.subplots(figsize=(4.4, 3.1), layout="constrained")',
          f'ax.scatter(mu, pz, s={_area(4 if n > 500 else 6)}, color="{COLORS[key]}", label="Rows")',
          f'ax.scatter(gx, gy, s={_area(10)}, marker="s", facecolors="none", edgecolors="{TEXT}", linewidths={_pt(1.6)}, label="Observed share of zeros")',
          f'ax.plot(cx, np.exp(-cx), color="{MUTED}", linewidth={_pt(1.2)}, linestyle="--", label="Poisson exp(−μ)")   # the zeros of a Poisson with the same mean',
          'ax.set_ylim(-0.02, 1.02)', f'ax.set_xlabel({json.dumps(f"Predicted mean of {yname}")})', f'ax.set_ylabel({json.dumps(f"P({yname} = 0)")})',
          f'ax.set_title({json.dumps(f"{yname} zero probability, {SHORT[key]}")})', 'plt.show()']
    return _text(c)


def _pearson_code(P, key, m, table_name):
    yname = P['spec']['y']
    n = len(P['y'])
    c = _model_lines(P, key, m, table_name) + _code_var_lines(P, key, m) + _one_lines(P)
    c += ['mu = np.asarray(mean, dtype=float)',
          f'r = ((y - mu) / np.sqrt({"np.maximum(var, 1e-300)" if float(np.min(m["var"])) < 1e-300 else "np.asarray(var, dtype=float)"}))[one]   # Pearson residuals: (y − E[Y])/√Var(Y), from the model\'s own mean and variance',
          'fig, ax = plt.subplots(figsize=(3.8, 3.0), layout="constrained")',
          f'ax.scatter(mu[one], r, s={_area(4 if n > 500 else 6)}, color="{POINT}")',
          f'ax.axhline(0, color="{POINT}", linewidth={_pt(1)})',
          f'ax.set_xlabel({json.dumps(f"Predicted mean of {yname}")})', 'ax.set_ylabel("Pearson Residual")',
          f'ax.set_title({json.dumps(f"{yname} Pearson residuals by predicted, {SHORT[key]}")})', 'plt.show()']
    return _text(c)


def _quantile_code(P, key, m, table_name, seed):
    yname = P['spec']['y']
    n = len(P['y'])
    c = _model_lines(P, key, m, table_name) + _one_lines(P)
    c += [*_quantile_lines(P, m, 'r', seed, '[one]'),
          'r = np.sort(r[np.isfinite(r)])',
          'z = stats.norm.ppf(np.arange(1, len(r) + 1) / (len(r) + 1))   # each residual\'s normal quantile, Φ⁻¹(r/(n+1)) with r its rank',
          'fig, ax = plt.subplots(figsize=(3.6, 3.0), layout="constrained")',
          f'ax.scatter(z, r, s={_area(4 if n > 500 else 6)}, color="{POINT}")',
          f'ax.plot([z.min(), z.max()], [z.min(), z.max()], color="{REF}", linewidth={_pt(1.3)})   # the standard normal: residual = quantile',
          'ax.set_xlabel("Normal Quantile")', 'ax.set_ylabel("Randomized Quantile Residual")',
          f'ax.set_title({json.dumps(f"{yname} quantile residuals normal quantile plot, {SHORT[key]}")})', 'plt.show()']
    return _text(c)


@api('counts.plot_code')
def plot_code(table, y, kind='rootogram', model='poisson', models=None, plot=None, rows=None, x=(), degree=1, zx=(), zero_same=True, exposure=None,
              offset=None, freq=None, seed=1, table_name='data'):
    """The Python that draws one of the report's graphs with matplotlib (kind:
    rootogram, overlay, zero, pearson, quantile), from the models fitted as
    the report fits them and what the page chose (plot)."""
    spec = _spec(y, x, degree, zx, zero_same, exposure, offset, freq)
    plot = plot or {}
    try:
        if kind == 'overlay':
            keys = [k for k in ORDER if k in (models or [])]
            ok = []
            for k in keys:
                try:
                    _get(table, rows, spec, k)
                    ok.append(k)
                except Exception:  # noqa: BLE001 - a model that cannot be fitted is not drawn
                    pass
            if not ok:
                return {'error': 'no model could be fitted'}
            P = _get(table, rows, spec, ok[0])['P']
            return {'plot_code': _overlay_code(P, ok, table, rows, spec, table_name, plot)}
        m = _get(table, rows, spec, model)
    except Exception as e:  # noqa: BLE001 - said where the graph is
        return {'error': str(e) or type(e).__name__}
    P = m['P']
    if kind == 'rootogram':
        code = _rootogram_code(P, model, m, table_name, plot)
    elif kind == 'zero':
        code = _zero_code(P, model, m, table_name)
    elif kind == 'pearson':
        code = _pearson_code(P, model, m, table_name)
    elif kind == 'quantile':
        code = _quantile_code(P, model, m, table_name, seed)
    else:
        return {'error': f'no graph {kind!r}'}
    return {'plot_code': code}
