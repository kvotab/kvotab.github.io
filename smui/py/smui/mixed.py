"""Analyze > Fit Model: the mixed models (REML), JMP's Mixed Model personality
and Standard Least Squares with random effects.

The names the page calls:

  fitmodel.mixed        the report: Fit Statistics (or Summary of Fit), the
                        random effects' covariance parameters, the repeated
                        structure's, the fixed effects' estimates and tests
                        (Kenward-Roger by default, Satterthwaite), the random
                        effects' predictions (BLUPs with prediction errors),
                        Random Coefficients, the diagnostics' values
  mixed.lsmeans         least squares means of a fixed effect (the mixed
                        covariance, Kenward-Roger or Satterthwaite df)
  mixed.compare         LSMeans Student's t and Tukey HSD, connecting letters
  mixed.contrast        LSMeans Contrast
  mixed.slices          Test Slices of an interaction
  mixed.structures      Compare Structures: the repeated structures by AICc/BIC
  mixed.variogram       the semivariogram of the marginal residuals
  mixed.simulate        Simulate: power and interval coverage from the model
  mixed.save            Save Columns and the formulas, for every row
  mixed.profile_ci      profile-likelihood intervals of the covariance
                        parameters
  mixed.skeleton        the Skeleton ANOVA (df per source)

The estimation is this module's own (numpy, scipy): JMP's Unbounded
Variance Components (on by default) lets a variance component go below
zero as long as V = Var(y) stays positive definite, which statsmodels'
MixedLM does not allow; JMP's repeated structures, correlated random
coefficients, Kenward-Roger's adjustment and the generalized linear mixed
models (RSPL) are not in statsmodels either. fit_model.py keeps names that
delegate here (_mixed_model, _reml, _satterthwaite, _mixed_predict,
_mixed_fit_code, _mixed_plots, _mixed_interaction_parts, mixed), so its
profilers and interaction plots use this module's fit.
"""
import copy
import itertools
import math
import re
import time

import numpy as np
import pandas as pd
from scipy import stats

from . import data, models
from . import profile as profile_mod
from .registry import api
from .util import level_label, one_line, shown, unit_of
from .fit_model import (AVG, FIT, J, PLT, Coder, _attach, _code_frame, _design, _eff_of, _effect_of, _factor_names,
                        _factors, _key, _letters, _pylit, _q, _row_plot, _setting, _spec, _tlabel)

# ---------------------------------------------------------------------------
# The REML engine
# ---------------------------------------------------------------------------
#
# The model is y = X b + Z u + e, u ~ N(0, G), e ~ N(0, R), so that
# V = Var(y) = Z G Z' + R. G is block diagonal over the random effects: a
# variance component s2 I for each random effect (JMP's variance components,
# which may be negative as long as V stays positive definite: Unbounded
# Variance Components), or an unstructured c x c matrix per subject for a
# group of correlated random coefficients (I (x) Sigma). R is block diagonal
# over subjects: the residual variance s2 W^-1 (W the weights), or one of
# JMP's repeated structures within each subject.
#
# The rows are cut into blocks such that V is block diagonal over them: the
# subjects of the repeated structure, joined by every random effect whose
# levels stay within a block of moderate size ("absorbed"). A random effect
# that would join too many rows (crossed effects of a large table) stays
# out as a low-rank part: V = B + Zl Gl Zl' with B block diagonal, and
# V^-1 = B^-1 - U K U' (U = B^-1 Zl, K = Gl (I + M Gl)^-1, M = Zl' U) by
# Woodbury's identity in a form that needs no Gl^-1, so that negative or
# zero variances are fine. P = V^-1 - V^-1 X (X'V^-1 X)^-1 X'V^-1 is then
# B^-1 - L Q L' with L = [U, V^-1 X] and Q = diag(K, (X'V^-1 X)^-1), and
# every trace the REML score and information need is a sum over blocks of
# small matrices plus products of the thin L (Searle, Casella and
# McCulloch 1992, ch. 6; the derivatives as in Harville 1977).
#
# Parameters are natural (a variance, a covariance, a correlation, a
# range); the optimizer works on a transform of each (a variance on the
# log scale, a correlation through tanh, an unstructured matrix by its
# log-Cholesky factor, an unbounded variance component as it is) and takes
# Fisher scoring steps, then Newton steps with the observed information,
# halving a step that does not raise the REML log-likelihood or leaves V
# not positive definite.

_BLOCK_MAX = 240       # rows a block may reach when a random effect is absorbed into the blocks
_DENSE_ALL = 400       # up to this many rows every random effect is absorbed (one block at most this large)
_LOW_MAX = 6_000_000   # rows x levels of the low-rank part the engine takes
_AI_BLOCK = 250        # a block larger than this: average-information steps (n^2 per parameter, not n^3)
_LOG2PI = math.log(2 * math.pi)


class _Par:
    """One covariance parameter: its report name, the side it belongs to (G:
    random effects, R: repeated / residual), what it is, and how the
    optimizer moves it. gap: of AR(1)'s correlation by the unit of time, the
    distance whose correlation it moves. power: a correlation rho by the unit
    of distance (rho ** d at the distance d) that the engine has as the
    distance r over which it falls to 1/e, exp(-d / r): by the year, of rows a
    day apart, rho itself is a number of a hundred zeros or more. (Below 0, r
    is of a correlation that changes its sign from one whole distance to the
    next, (-exp(-1 / |r|)) ** d.)"""
    __slots__ = ('label', 'side', 'kind', 'tr', 'subject', 'group', 'linear', 'fixed', 'value', 'gap', 'power')

    def __init__(self, label, side, kind, tr, subject='', group=None, linear=True, power=False):
        self.label, self.side, self.kind, self.tr = label, side, kind, tr
        self.subject, self.group, self.linear, self.power = subject, group, linear, power
        self.fixed, self.value, self.gap = False, None, 1.0

    def said(self, v):
        """The parameter as the reports give it: rho for r."""
        return float(v) if not self.power else math.copysign(math.exp(-1 / abs(v)), v) if v else 0.0

    def slope(self, v):
        """The derivative of said."""
        if not self.power:
            return 1.0
        rho = abs(self.said(v))
        return rho / v ** 2 if rho else 0.0

    def meant(self, v):
        """The parameter that the reports give so."""
        if not self.power:
            return float(v)
        return math.copysign(-1 / math.log(abs(v)), v) if 0 < abs(v) < 1 else 0.0 if v == 0 else math.nan


def _vech(c):
    return [(i, j) for i in range(c) for j in range(i + 1)]


class _GComp:
    """A random effect: rows' levels (codes, -1 for none) times the values of
    its coefficients (vals, n x c: 1 for an intercept, the column's values for
    a slope). c == 1: a variance component, G = s2 I; c > 1: correlated random
    coefficients, G = I (x) Sigma with Sigma unstructured (vech order)."""

    def __init__(self, label, codes, vals, levels, coefs, pidx, subject=''):
        self.label = label
        self.codes = np.asarray(codes, dtype=np.int64)
        self.vals = np.asarray(vals, dtype=float).reshape(len(self.codes), -1)
        self.c = self.vals.shape[1]
        self.levels = levels            # labels of the levels (subjects)
        self.nl = len(levels)
        self.q = self.nl * self.c
        self.coefs = coefs              # the coefficients' names
        self.pidx = list(pidx)
        self.subject = subject

    def sigma(self, theta):
        c = self.c
        S = np.zeros((c, c))
        for k, (i, j) in zip(self.pidx, _vech(c)):
            S[i, j] = S[j, i] = theta[k]
        return S

    def zt(self, v):
        """Z'v for a vector or an n x k matrix, as nl x c (x k)."""
        v = np.asarray(v, dtype=float)
        ok = self.codes >= 0
        if v.ndim == 1:
            out = np.zeros((self.nl, self.c))
            for a in range(self.c):
                out[:, a] = np.bincount(self.codes[ok], weights=(self.vals[ok, a] * v[ok]), minlength=self.nl)
            return out.reshape(-1)
        out = np.zeros((self.nl, self.c, v.shape[1]))
        for a in range(self.c):
            np.add.at(out[:, a, :], self.codes[ok], self.vals[ok, a][:, None] * v[ok])
        return out.reshape(self.q, v.shape[1])

    def dense(self):
        n = len(self.codes)
        Z = np.zeros((n, self.q))
        ok = self.codes >= 0
        for a in range(self.c):
            Z[np.arange(n)[ok], self.codes[ok] * self.c + a] = self.vals[ok, a]
        return Z

    def sparse(self):
        from scipy import sparse
        n = len(self.codes)
        ok = self.codes >= 0
        r = np.repeat(np.arange(n)[ok], self.c)
        cidx = (self.codes[ok][:, None] * self.c + np.arange(self.c)[None, :]).reshape(-1)
        return sparse.csr_matrix((self.vals[ok].reshape(-1), (r, cidx)), shape=(n, self.q))


# ---- the repeated (R-side) structures ---------------------------------------------------------------------

_R_LABEL = {'residual': 'Residual', 'uneqvar': 'Unequal Variances', 'un': 'Unstructured', 'ar1': 'AR(1)', 'cs': 'Compound Symmetry',
            'antevar': 'Antedependent Equal Variance', 'toep': 'Toeplitz', 'csh': 'Compound Symmetry Unequal Variances',
            'ante': 'Antedependent', 'toeph': 'Toeplitz Unequal Variances', 'arh': 'AR(1) Unequal Variances',
            'sp': 'Spatial', 'spn': 'Spatial with Nugget'}
_SP_LABEL = {'pow': 'Power', 'exp': 'Exponential', 'gau': 'Gaussian', 'sph': 'Spherical'}
_R_CATEG = {'uneqvar', 'un', 'cs', 'antevar', 'toep', 'csh', 'ante', 'toeph'}      # need the levels of a Repeated column
_R_UNEQ = {'uneqvar', 'csh', 'ante', 'toeph', 'arh'}                                 # a variance for each level


def _at_gap(rho, gap):
    """The correlation at the distance gap of one, rho, by the unit of distance."""
    return rho if gap == 1 else math.copysign(abs(rho) ** gap, rho)


def _by_unit(u, gap):
    """The correlation by the unit of distance of one, u, at the distance gap."""
    return u if gap == 1 else math.copysign(abs(u) ** (1.0 / gap), u)


def _by_unit_slope(u, gap):
    """The derivative of _by_unit in u (at zero, that beside it)."""
    return 1.0 if gap == 1 else max(abs(u), 1e-9) ** (1.0 / gap - 1.0) / gap


def _usual_distance(coords):
    """The median distance between two rows (of the first 300)."""
    c = coords[:300]
    dd = np.sqrt(((c[:, None, :] - c[None, :, :]) ** 2).sum(-1))
    pos = dd[dd > 0]
    return float(np.median(pos)) if len(pos) else 1.0


def _serial(t, sub):
    """How AR(1)'s correlation rho ** d over the times t within the subjects
    goes, by the distances d between neighbours: {by_range: by the distance
    over which it falls to 1/e, both: with rho below 0 too, whole: whole
    numbers (but for rounding), least, usual: the least and the median one}.
    rho itself, by its value at the least distance, is as good a parameter
    where every distance is a multiple of that one and it is odd (visits 1, 2,
    3 ...): the likelihood then goes on smoothly from rho above 0 to rho below.
    Over even distances rho and -rho say the same, and with others the
    likelihood is flat at 0, a point like the end of a range."""
    o = np.lexsort((t, sub))
    d = np.diff(t[o])[np.diff(sub[o]) == 0]
    d = d[d > 0]
    if not len(d):
        return {'by_range': False, 'both': True, 'whole': False, 'least': 1.0, 'usual': 1.0}
    w = np.rint(d)
    whole = bool(np.all(w > 0) and w.max() < 2 ** 53 and np.all(np.abs(d - w) <= 1e-9 * d + 4 * np.finfo(float).eps * np.abs(t).max()))
    out = {'whole': whole, 'least': float((w if whole else d).min()), 'usual': float(np.median(d))}
    step = int(np.gcd.reduce(w.astype(np.int64))) if whole else 0
    both = step % 2 == 1
    return dict(out, by_range=not (both and step == out['least']), both=both)


def _powcorr(rho, d):
    """rho ** d and its derivative in rho (AR(1)); d is 0 on the diagonal. rho
    may be negative: every d is a whole number (_serial)."""
    if rho == 0:
        return (d == 0).astype(float), (d == 1).astype(float)
    with np.errstate(divide='ignore', invalid='ignore', over='ignore'):
        F = np.power(rho, d)
        dF = np.where(d > 0, d * np.power(rho, d - 1), 0.0)
    return F, dF


class _RStruct:
    """The residual covariance R, block diagonal over subjects. kind is one
    of _R_LABEL's keys; sub the subject of each row; lev the level index of
    the Repeated column (categorical structures; J levels, lev_names their
    labels); t the time (AR(1)) and serial what it is like (_serial); coords
    the coordinates (spatial); winv the reciprocal weights; fixed_scale a
    residual variance held fixed (the binomial and Poisson pseudo-data, scale
    1). range_at: the place among the parameters of a range, the distance by
    which a correlation falls (by_range), which may be below 0 (both)."""

    def __init__(self, kind, n, pidx, sub=None, lev=None, lev_names=(), t=None, coords=None, sptype='exp', winv=None,
                 fixed_scale=None, rep_name='', serial=None):
        self.kind = kind
        self.n = n
        self.pidx = list(pidx)
        self.sub = np.arange(n) if sub is None else np.asarray(sub, dtype=np.int64)
        self.lev = None if lev is None else np.asarray(lev, dtype=np.int64)
        self.J = len(lev_names)
        self.lev_names = list(lev_names)
        self.t = None if t is None else np.asarray(t, dtype=float)
        self.coords = None if coords is None else np.asarray(coords, dtype=float).reshape(n, -1)
        self.sptype = sptype
        self.winv = np.ones(n) if winv is None else np.asarray(winv, dtype=float)
        self.fixed_scale = fixed_scale
        self.rep_name = rep_name
        self.serial = serial
        self.by_range = kind in ('sp', 'spn') or bool(serial and serial['by_range'])
        self.both = bool(serial and serial['both'])
        self.range_at = self.pidx[self.J if kind == 'arh' else 0] if self.by_range else None

    # parameters, in the order the structure uses them ----------------------------------------------------
    @staticmethod
    def params(kind, J=0, sptype='exp', rep_name='', lev_names=(), fixed_scale=None, subject='', by_range=False):
        """The structure's parameters, JMP's names."""
        P = []
        vname = [f'Var({v})' for v in lev_names]

        def var(label, tr='log'):
            P.append(_Par(label, 'R', 'var', tr, subject))

        def corr(label, linear=False, tr='tanh'):
            P.append(_Par(label, 'R', 'corr', tr, subject, linear=linear))
        rn = f' {rep_name}' if rep_name else ''
        if kind == 'residual':
            if fixed_scale is None:
                var('Residual')
        elif kind == 'uneqvar':
            for v in vname:
                var(v)
        elif kind == 'un':
            for i, j in _vech(J):
                if i == j:
                    var(vname[i])
                else:
                    P.append(_Par(f'Cov({lev_names[j]},{lev_names[i]})', 'R', 'cov', 'chol', subject, group='un'))
            for p in P:
                p.tr = 'chol'
                p.group = 'un'
        elif kind == 'cs':
            corr('Compound Symmetry')
            var('Residual')
        elif kind in ('ar1', 'arh'):
            if kind == 'arh':
                for v in vname:
                    var(v)
            if by_range:
                P.append(_Par(f'AR(1){rn}', 'R', 'range', 'log', subject, power=True))
            else:
                corr(f'AR(1){rn}')
            if kind == 'ar1':
                var('Residual')
        elif kind in ('toep', 'toeph'):
            if kind == 'toeph':
                for v in vname:
                    var(v)
            for h in range(1, max(J, 1)):
                corr(f'Toeplitz {h}')
            if kind == 'toep':
                var('Residual')
        elif kind in ('ante', 'antevar'):
            if kind == 'ante':
                for v in vname:
                    var(v)
            for h in range(1, max(J, 1)):
                corr(f'Antedependent ({lev_names[h - 1]},{lev_names[h]})' if lev_names else f'Antedependent {h}')
            if kind == 'antevar':
                var('Residual')
        elif kind == 'csh':
            for v in vname:
                var(v)
            corr('Compound Symmetry')
        elif kind in ('sp', 'spn'):
            P.append(_Par(f'Spatial {_SP_LABEL[sptype]}', 'R', 'range', 'log', subject, linear=False, power=sptype == 'pow'))
            if kind == 'spn':
                P.append(_Par('Nugget', 'R', 'nugget', 'log', subject, linear=False))
            var('Residual')
        for p in P:
            if p.kind in ('corr',) or kind in ('sp', 'spn', 'ar1', 'arh', 'toep', 'toeph', 'ante', 'antevar', 'csh'):
                p.linear = p.linear and kind not in ('ar1', 'arh', 'toep', 'toeph', 'ante', 'antevar', 'csh', 'sp', 'spn')
        return P

    def prepare(self, rows):
        """Arrays for one group of blocks (rows: nb x m row numbers)."""
        sub = self.sub[rows]
        same = sub[:, :, None] == sub[:, None, :]
        sw = np.sqrt(self.winv[rows])
        g = {'same': same, 'sw2': sw[:, :, None] * sw[:, None, :], 'eye': np.broadcast_to(np.eye(rows.shape[1], dtype=bool), same.shape),
             # a block that is one subject and rows without weights: no masks, no products by 1 (a large spatial block)
             'allsame': bool(same.all()), 'unitw': bool(np.all(sw == 1.0))}
        if self.lev is not None:
            lv = self.lev[rows]
            g['lev'] = lv
            g['lag'] = np.abs(lv[:, :, None] - lv[:, None, :])
            g['lo'] = np.minimum(lv[:, :, None], lv[:, None, :])
            g['hi'] = np.maximum(lv[:, :, None], lv[:, None, :])
        if self.kind in ('ar1', 'arh'):
            tv = self.t[rows]
            g['dist'] = np.abs(tv[:, :, None] - tv[:, None, :])
            if self.serial['whole']:
                g['dist'] = np.rint(g['dist'])
        if self.kind in ('sp', 'spn'):
            c = self.coords[rows]
            g['dist'] = np.sqrt(np.sum((c[:, :, None, :] - c[:, None, :, :]) ** 2, axis=-1))
        return g

    def block(self, theta, g, deriv=True):
        """R over a group of blocks and its derivatives: (R, [(k, dR)]); deriv
        False: R alone (a trial point of the line search), the list empty."""
        th = [theta[k] for k in self.pidx]
        same, sw2, eye = g['same'], g['sw2'], g['eye']
        kind = self.kind
        D = []
        if kind == 'residual':
            base = np.where(eye, sw2, 0.0)
            if self.fixed_scale is not None:
                return self.fixed_scale * base, D
            D.append((self.pidx[0], base))
            return th[0] * base, D
        J = self.J
        if kind == 'uneqvar':
            lv = g['lev']
            R = np.zeros(same.shape)
            for t in range(J):
                m = eye & (lv[:, :, None] == t)
                Dt = np.where(m, sw2, 0.0)
                D.append((self.pidx[t], Dt))
                R += th[t] * Dt
            return R, D
        if kind == 'un':
            lv = g['lev']
            R = np.zeros(same.shape)
            li, lj = lv[:, :, None], lv[:, None, :]
            for k, (a, b) in zip(self.pidx, _vech(J)):
                m = same & (((li == a) & (lj == b)) | ((li == b) & (lj == a)))
                Dk = np.where(m, sw2, 0.0)
                D.append((k, Dk))
                R += theta[k] * Dk
            return R, D
        # the structures with a correlation matrix C (times variances)
        if kind in ('ar1', 'arh'):
            rho = th[J] if kind == 'arh' else th[0]
            F, dF = self._spatial(g['dist'], rho) if self.by_range else _powcorr(rho, g['dist'])
            C = np.where(same, F, 0.0)
            dC = [np.where(same, dF, 0.0)]
            cidx = [self.pidx[J] if kind == 'arh' else self.pidx[0]]
        elif kind in ('toep', 'toeph'):
            off = J if kind == 'toeph' else 0
            lag = g['lag']
            C = np.where(same & (lag == 0), 1.0, 0.0)
            dC, cidx = [], []
            for h in range(1, J):
                m = same & (lag == h)
                C = C + np.where(m, th[off + h - 1], 0.0)
                dC.append(np.where(m, 1.0, 0.0))
                cidx.append(self.pidx[off + h - 1])
        elif kind in ('ante', 'antevar'):
            off = J if kind == 'ante' else 0
            rhos = np.array([th[off + h] for h in range(J - 1)])
            lo, hi = g['lo'], g['hi']
            # the product of the adjacent correlations from lo to hi - 1
            cum = np.concatenate([[0.0], np.cumsum(np.log(np.abs(rhos) + 1e-300))])
            sgn = np.concatenate([[1.0], np.cumprod(np.sign(rhos) + (rhos == 0))])
            with np.errstate(over='ignore', invalid='ignore'):
                prod = np.exp(cum[hi] - cum[lo]) * sgn[hi] / sgn[lo]
            prod = np.where(lo == hi, 1.0, prod)
            C = np.where(same, prod, 0.0)
            dC, cidx = [], []
            for h in range(J - 1):
                inside = same & (lo <= h) & (hi > h)
                # d prod / d rho_h: the product without rho_h
                with np.errstate(divide='ignore', invalid='ignore'):
                    wo = np.where(np.abs(rhos[h]) > 1e-12, prod / rhos[h], self._ante_without(rhos, lo, hi, h))
                dC.append(np.where(inside, wo, 0.0))
                cidx.append(self.pidx[off + h])
        elif kind in ('cs', 'csh'):
            rho = th[J] if kind == 'csh' else th[0]
            C = np.where(same, np.where(eye, 1.0, rho), 0.0)
            dC = [np.where(same & ~eye, 1.0, 0.0)]
            cidx = [self.pidx[J] if kind == 'csh' else self.pidx[0]]
        elif kind in ('sp', 'spn'):
            rho = th[0]
            d = g['dist']
            allsame = g.get('allsame', False)
            F, dF = self._spatial(d, rho, deriv)
            C = F if allsame else np.where(same, F, 0.0)
            dC, cidx = ([dF if allsame else np.where(same, dF, 0.0)], [self.pidx[0]]) if deriv else ([], [])
            if kind == 'spn':
                nug = th[1]
                ii = np.arange(C.shape[1])
                C[:, ii, ii] += nug        # (C is a new array: F from _spatial, or the masked copy)
                if deriv:
                    dC.append(np.where(eye, 1.0, 0.0))
                    cidx.append(self.pidx[1])
        else:
            raise ValueError(f'unknown repeated structure {kind}')
        if kind in _R_UNEQ:
            lv = g['lev']
            sd = np.sqrt(np.maximum([th[t] for t in range(J)], 0.0))
            s = sd[lv]                                   # nb x m
            S2 = s[:, :, None] * s[:, None, :] * sw2
            R = C * S2
            for k, dCk in zip(cidx, dC):
                D.append((k, dCk * S2))
            for t in range(J):
                # d(s_i s_j)/d var_t = (1[i=t] s_j + 1[j=t] s_i) / (2 s_t)
                mi = (lv == t).astype(float)
                num = mi[:, :, None] * s[:, None, :] + s[:, :, None] * mi[:, None, :]
                D.append((self.pidx[t], C * num * sw2 / (2 * max(sd[t], 1e-300))))
            return R, D
        s2 = th[-1]
        if g.get('unitw', False):
            R = s2 * C
            if deriv:
                for k, dCk in zip(cidx, dC):
                    D.append((k, s2 * dCk))
                D.append((self.pidx[-1], C))
            return R, D
        R = s2 * C * sw2
        if deriv:
            for k, dCk in zip(cidx, dC):
                D.append((k, s2 * dCk * sw2))
            D.append((self.pidx[-1], C * sw2))
        return R, D

    @staticmethod
    def _ante_without(rhos, lo, hi, h):
        r = rhos.copy()
        r[h] = 1.0
        cum = np.concatenate([[1.0], np.cumprod(r)])
        with np.errstate(divide='ignore', invalid='ignore'):
            return np.where(lo == hi, 0.0, cum[hi] / np.where(cum[lo] == 0, 1e-300, cum[lo]))

    def _spatial(self, d, rho, deriv=True):
        """The correlation at the distances d and its derivative with respect
        to the range rho (None when deriv is False); new arrays. The power
        correlation's, and AR(1)'s, is the exponential."""
        t = 'pow' if self.serial else self.sptype
        if rho == 0:
            return (d == 0).astype(float), (np.zeros(d.shape) if deriv else None)
        if t in ('pow', 'exp'):
            F = np.exp(-d / rho) if not (rho < 0 and self.both) else np.exp(d / rho) * np.where(np.rint(d) % 2 == 1, -1.0, 1.0)
            return F, (F * d / (rho * abs(rho)) if deriv else None)
        if t == 'gau':
            F = np.exp(-(d / rho) ** 2)
            return F, (F * 2 * d ** 2 / rho ** 3 if deriv else None)
        u = d / rho
        inside = u < 1
        F = np.where(inside, 1 - 1.5 * u + 0.5 * u ** 3, 0.0)
        dF = np.where(inside, 1.5 * d / rho ** 2 - 1.5 * d ** 3 / rho ** 4, 0.0) if deriv else None
        return F, dF


# ---- the engine -----------------------------------------------------------------------------------------------

class _Uf:
    """Union-find over the rows."""

    def __init__(self, n):
        self.p = np.arange(n)

    def find(self, i):
        p = self.p
        r = i
        while p[r] != r:
            r = p[r]
        while p[i] != r:
            p[i], i = r, p[i]
        return r

    def union_groups(self, keys):
        """Join rows with the same key (-1: none)."""
        first = {}
        for i, k in enumerate(keys.tolist()):
            if k < 0:
                continue
            j = first.setdefault(k, i)
            if j != i:
                a, b = self.find(i), self.find(j)
                if a != b:
                    self.p[a] = b

    def labels(self):
        return np.array([self.find(i) for i in range(len(self.p))])


def _inverse(H):
    """The inverse of a symmetric matrix whose rows can differ in size by many
    powers of ten (a variance beside a correlation, the square of a column of
    thousands beside the intercept)."""
    s = np.sqrt(np.abs(np.diag(H)))
    s = np.where(s > 0, s, 1.0)
    return np.linalg.inv(H / np.outer(s, s)) / np.outer(s, s)


def _block_sizes(n, keysets):
    uf = _Uf(n)
    for k in keysets:
        uf.union_groups(k)
    lab = uf.labels()
    return lab, np.bincount(np.unique(lab, return_inverse=True)[1])


class _Engine:
    """The REML fit of y = X b + Z u + e for the components comps (G side) and
    the structure rs (R side), parameters pars (natural values theta)."""

    def __init__(self, y, X, comps, rs, pars):
        X = np.asarray(X, dtype=float)
        one = np.flatnonzero(np.all(X == 1, axis=0))
        self.one = int(one[0]) if len(one) else None           # (the intercept's column)
        self.take(y)
        # the evaluations use X C (models.own_parts); _Result gives beta and its covariance for X itself
        self.C = models.own_parts(X)
        self.X = X @ self.C
        self.n, self.p = self.X.shape
        self.comps, self.rs, self.pars = comps, rs, pars
        self.r = len(pars)
        self._partition()
        self._prepare()

    def take(self, y):
        """The response: without its mean y0, which the intercept gets back in
        _Result, where that lies far from zero beside the spread (seconds since
        1970), so that the likelihood keeps the digits its maximum needs."""
        y = np.asarray(y, dtype=float)
        at = float(y.mean()) if self.one is not None and len(y) else 0.0
        self.y0 = at if 0 < 100 * float(y.std()) < abs(at) else 0.0
        self.y = y - self.y0

    # ---- the blocks ------------------------------------------------------------------------------------------
    def _partition(self):
        n = self.n
        keys = [self.rs.sub.copy()]
        absorbed, low = [], []
        comps = sorted(range(len(self.comps)), key=lambda i: -self.comps[i].nl)
        for i in comps:
            c = self.comps[i]
            trial = keys + [c.codes]
            _lab, sizes = _block_sizes(n, trial)
            if sizes.max() <= _BLOCK_MAX or n <= _DENSE_ALL:
                keys = trial
                absorbed.append(i)
            else:
                low.append(i)
        lab, _ = _block_sizes(n, keys)
        self.absorbed = sorted(absorbed)
        self.low = sorted(low)
        # groups of blocks of one size, rows sorted within each block
        order = np.argsort(lab, kind='stable')
        ul, start, counts = np.unique(lab[order], return_index=True, return_counts=True)
        groups = {}
        for s, m in zip(start, counts):
            groups.setdefault(int(m), []).append(order[s:s + m])
        self.grows = [np.array(v, dtype=np.int64) for _m, v in sorted(groups.items())]
        self.maxblock = max((g.shape[1] for g in self.grows), default=0)
        if self.low:
            ql = sum(self.comps[i].q for i in self.low)
            if n * ql > _LOW_MAX:
                raise ValueError(f'the model is too large for REML here: {n} rows and {ql} levels of crossed random effects')

    def _prepare(self):
        """The constant parts of each group: the absorbed random effects'
        derivative matrices (their contribution is linear in the parameters)
        and the repeated structure's arrays."""
        self.gd = []        # per group: [(k, D)] of absorbed parameters
        self.gr = []        # per group: the structure's arrays
        for rows in self.grows:
            lst = []
            for i in self.absorbed:
                c = self.comps[i]
                cd = c.codes[rows]
                same = (cd[:, :, None] == cd[:, None, :]) & (cd[:, :, None] >= 0)
                v = c.vals[rows]                    # nb x m x c
                for k, (a, b) in zip(c.pidx, _vech(c.c)):
                    if a == b:
                        D = same * (v[:, :, a][:, :, None] * v[:, :, a][:, None, :])
                    else:
                        D = same * (v[:, :, a][:, :, None] * v[:, :, b][:, None, :] + v[:, :, b][:, :, None] * v[:, :, a][:, None, :])
                    lst.append((k, D))
            self.gd.append(lst)
            self.gr.append(self.rs.prepare(rows))
        # the low-rank part
        if self.low:
            from scipy import sparse
            self.Zl = sparse.hstack([self.comps[i].sparse() for i in self.low], format='csr')
            self.ql = self.Zl.shape[1]
            self.low_off = np.cumsum([0] + [self.comps[i].q for i in self.low])
            self.dGl = {}
            for j, i in enumerate(self.low):
                c = self.comps[i]
                o = self.low_off[j]
                for k, (a, b) in zip(c.pidx, _vech(c.c)):
                    E = np.zeros((c.c, c.c))
                    E[a, b] = E[b, a] = 1.0
                    blk = sparse.kron(sparse.identity(c.nl, format='csr'), sparse.csr_matrix(E), format='coo')
                    self.dGl[k] = sparse.csr_matrix((blk.data, (blk.row + o, blk.col + o)), shape=(self.ql, self.ql))
        else:
            self.Zl, self.ql = None, 0

    def sizes(self):
        """A size of its own for each parameter: the residual variance of least
        squares for a variance or a covariance (over the mean squares of the
        coefficients' columns), 1 for a correlation or a nugget, 0 for a range
        (its value is its size)."""
        w = 1.0 / self.rs.winv
        r = self.y - self.X @ models.lstsq(self.X, self.y)[0]
        s2 = float(np.sum(r * r * w) / max(self.n - self.p, 1)) or 1.0
        out = np.array([s2 if p.kind in ('var', 'cov') else _by_unit_slope(0.5, p.gap) if p.gap != 1 else 0.0 if p.kind == 'range' else 1.0 for p in self.pars])
        for c in self.comps:
            ms = np.sqrt(np.mean(c.vals ** 2, axis=0))
            ms = np.where(ms > 0, ms, 1.0)
            for k, (i, j) in zip(c.pidx, _vech(c.c)):
                out[k] = s2 / (ms[i] * ms[j])
        return out

    def steps(self, E):
        """The step of each parameter for a derivative by differences at the
        evaluation E (with its information): a thousandth of the standard error
        it would have alone, so that V changes by about a thousandth at most in
        any direction, however near a correlation is to 1 or V to the edge of
        what it can be; and no more than a thousandth of the size over which V
        bends: its own for a range and a variance of the R side (a hundredth of
        it for a spherical range, where the correlation at a distance ends)."""
        theta, bend = E['theta'], self.sizes()
        for k, p in enumerate(self.pars):
            if p.kind == 'range':
                bend[k] = abs(theta[k]) * (0.01 if self.rs.sptype == 'sph' else 1.0)
            elif p.kind == 'corr':
                bend[k] = 1.0 / p.gap
            elif p.side == 'R' and p.kind == 'var':
                bend[k] = abs(theta[k])
        d = np.diag(E['info'])
        return 1e-3 * np.minimum(bend, 1.0 / np.sqrt(np.where(d > 0, d, 1e-300)))

    def own(self):
        """This fit in coordinates of its own for the correlated random
        coefficients (an intercept and a slope per subject), each
        coefficient's column without its part on those before it: a slope
        over years or dates, all far from zero, leaves no long ridge between
        the variances then. (engine, B, B^-1), theta = B theta of that engine;
        (this engine, None, None) where no effect has several coefficients."""
        if not hasattr(self, '_own'):
            self._own = (None, None, None)
            if any(c.c > 1 for c in self.comps):
                B = np.eye(self.r)
                comps = list(self.comps)
                turns = {}
                for i, c in enumerate(self.comps):
                    if c.c < 2:
                        continue
                    C = turns[i] = models.own_parts(c.vals)
                    comps[i] = _GComp(c.label, c.codes, c.vals @ C, c.levels, c.coefs, c.pidx, c.subject)
                    for col, (a, b) in zip(c.pidx, _vech(c.c)):
                        E = np.zeros((c.c, c.c))
                        E[a, b] = E[b, a] = 1.0
                        S = C @ E @ C.T
                        for k, (u, v) in zip(c.pidx, _vech(c.c)):
                            B[k, col] = S[u, v]
                eng = copy.copy(self)
                eng.comps, eng.turns = comps, turns          # (the model's coefficients are C times the engine's own)
                eng._prepare()
                self._own = (eng, B, np.linalg.inv(B))
        eng, B, Bi = self._own
        if eng is None:
            return self, None, None
        eng.y = self.y          # (a simulation puts another response in a copy of the engine)
        eng.rs = self.rs
        return eng, B, Bi

    def Gl(self, theta):
        from scipy import linalg as sla
        return sla.block_diag(*[np.kron(np.eye(self.comps[i].nl), self.comps[i].sigma(theta)) for i in self.low]) if self.low else np.zeros((0, 0))

    # ---- blockwise products ---------------------------------------------------------------------------------
    def _vblocks(self, E, B):
        """V_blocks^-1 B for an n (x k) B: by the blocks' inverses where they are
        made, else by their Cholesky factors (LAPACK potrs)."""
        one = B.ndim == 1
        B2 = B[:, None] if one else B
        out = np.empty((self.n, B2.shape[1]))
        for g, rows in enumerate(self.grows):
            A = E['Ag'][g]
            if A is not None:
                out[rows] = _bmm3(A, B2[rows])
                continue
            from scipy.linalg import lapack
            for b, c in enumerate(E['Fg'][g]):
                x, info = lapack.dpotrs(c, B2[rows[b]], lower=1)
                if info != 0:
                    raise np.linalg.LinAlgError('potrs')
                out[rows[b]] = x
        return out[:, 0] if one else out

    def scale_index(self):
        """The parameter that scales all of V (V = theta_k V0): the residual
        variance of a homogeneous repeated structure without random effects.
        None otherwise."""
        rs = self.rs
        if self.comps or self.ql or rs.fixed_scale is not None:
            return None
        if rs.kind not in ('residual', 'ar1', 'cs', 'toep', 'antevar', 'sp', 'spn'):
            return None
        k = rs.pidx[-1]
        return k if self.pars[k].kind == 'var' and self.pars[k].tr == 'log' else None

    def rescale(self, E, k):
        """The evaluation E with the scale parameter k (V = theta_k V0) moved
        to its maximum for the other parameters, theta_k r'V^-1 r / (n - p):
        V times c changes the log-likelihood's parts in closed form (log|V|
        by n log c, log|X'V^-1X| by -p log c, r'V^-1 r by 1/c, beta not at
        all), so no factorization is made. Optimizing the rest with the scale
        at its maximum (the profile likelihood) takes out the scale's ridge
        with a spatial range and a nugget."""
        n, p = self.n, self.p
        c = E['rVr'] / max(n - p, 1)
        if not (np.isfinite(c) and c > 0) or abs(c - 1.0) < 1e-15:
            return E
        lc = math.log(c)
        th = np.array(E['theta'], dtype=float)
        th[k] *= c
        out = {key: v for key, v in E.items() if key in ('beta', 'r', 'U', 'M', 'G', 'K')}
        out.update(theta=th, logdet=E['logdet'] + n * lc, ldx=E['ldx'] - p * lc, rVr=E['rVr'] / c,
                   Phi=E['Phi'] * c, e=E['e'] / c, W=E['W'] / c, Dg=None,
                   Ag=[None if A is None else A / c for A in E['Ag']],
                   Fg=[None if F is None else [f * math.sqrt(c) for f in F] for F in E['Fg']])
        out['ll'] = -0.5 * ((n - p) * _LOG2PI + out['logdet'] + out['ldx'] + out['rVr'])
        return out

    def _ag(self, E):
        """The blocks' inverses: those evaluate kept only as factors are made
        now, from the factors (LAPACK potri)."""
        Ag = E['Ag']
        for g, F in enumerate(E['Fg']):
            if Ag[g] is None:
                Ag[g] = _factor_inv(F)
        return Ag

    # ---- one evaluation ------------------------------------------------------------------------------------
    def evaluate(self, theta, level=0):
        """The REML log-likelihood at theta and what goes with it; level 1 adds
        the score, 2 the expected information, 3 the observed information
        (analytic, without the second-derivative terms of non-linear
        structures). None when V is not positive definite."""
        theta = np.asarray(theta, dtype=float)
        n, p = self.n, self.p
        # a large block is only factored here (Cholesky, a third of an inverse's work): its inverse, and
        # the derivatives of V, are made when the score needs them (a trial point of the line search
        # needs neither)
        need_d = level >= 1
        Dg = [] if need_d else None
        logdet = 0.0
        Ag, Fg = [], []
        try:
            for g, rows in enumerate(self.grows):
                V, dR = self.rs.block(theta, self.gr[g], deriv=need_d)
                for k, D in self.gd[g]:
                    V += theta[k] * D           # (block's R is a new array)
                if need_d:
                    Dg.append(list(self.gd[g]) + dR)
                if V.shape[1] >= _LAPACK_MIN:
                    ld, F = _chol_factor(V)
                    Ag.append(None)
                    Fg.append(F)
                else:
                    ld, A = _chol_inv(V)
                    Ag.append(A)
                    Fg.append(None)
                logdet += ld
        except np.linalg.LinAlgError:
            return None
        E0 = {'Ag': Ag, 'Fg': Fg}
        X, y = self.X, self.y
        AX, Ay = self._vblocks(E0, X), self._vblocks(E0, y)
        if self.ql:
            Zl = self.Zl
            U = self._vblocks(E0, Zl.toarray()) if self.ql * n <= 4_000_000 else np.column_stack([self._vblocks(E0, Zl[:, j].toarray()[:, 0]) for j in range(self.ql)])
            M = np.asarray(Zl.T @ U)
            M = 0.5 * (M + M.T)
            G = self.Gl(theta)
            IGM = np.eye(self.ql) + G @ M
            sign, ld = np.linalg.slogdet(IGM)
            if sign <= 0 or not np.isfinite(ld):
                return None
            if any(theta[k] < 0 for i in self.low for k in self.comps[i].pidx):
                w, Q = np.linalg.eigh(M)
                Mh = (Q * np.sqrt(np.maximum(w, 0))) @ Q.T
                if np.linalg.eigvalsh(np.eye(self.ql) + Mh @ G @ Mh).min() <= 1e-12:
                    return None
            logdet += ld
            K = np.linalg.solve(IGM, G)
            K = 0.5 * (K + K.T)
            UX, Uy = U.T @ X, U.T @ y
            W = AX - U @ (K @ UX)
            Viy = Ay - U @ (K @ Uy)
        else:
            U = M = G = K = None
            W, Viy = AX, Ay
        XtViX = X.T @ W
        XtViX = 0.5 * (XtViX + XtViX.T)
        try:
            Lx = np.linalg.cholesky(XtViX)
        except np.linalg.LinAlgError:
            return None
        ldx = 2.0 * float(np.sum(np.log(np.diag(Lx))))
        Phi = _inverse(XtViX)
        Phi = 0.5 * (Phi + Phi.T)
        beta = Phi @ (W.T @ y)
        e = Viy - W @ beta                 # V^-1 r = P y
        r = y - X @ beta
        rVr = float(r @ e)
        ll = -0.5 * ((n - p) * _LOG2PI + logdet + ldx + rVr)
        out = {'ll': ll, 'logdet': logdet, 'ldx': ldx, 'rVr': rVr, 'beta': beta, 'Phi': Phi, 'e': e, 'r': r, 'W': W,
               'Ag': Ag, 'Fg': Fg, 'Dg': Dg, 'U': U, 'M': M, 'G': G, 'K': K, 'theta': theta}
        return self.derive(out, level)

    def derive(self, E, level):
        """Add the score (level 1), the information (2) and the observed
        information (3) to an evaluation."""
        if level >= 1 and 'score' not in E:
            self._score(E)
        if level >= 2 and 'info' not in E:
            self._info(E, observed=level >= 3)
        elif level >= 3 and 'obs' not in E:
            self._info(E, observed=True)
        return E

    # ---- derivatives -------------------------------------------------------------------------------------------
    def _lowparts(self, E):
        """Z'L, T = Z'PZ, Z'e and PZ for the low-rank part."""
        if 'T' in E:
            return
        U, M, K, W, Phi = E['U'], E['M'], E['K'], E['W'], E['Phi']
        Zl = self.Zl
        ZW = np.asarray(Zl.T @ W)
        # Z'P Z = M - [M, ZW] Q [M, ZW]'
        T = M - M @ K @ M - ZW @ Phi @ ZW.T
        E['T'] = 0.5 * (T + T.T)
        E['ZW'] = ZW
        E['Ze'] = np.asarray(Zl.T @ E['e']).reshape(-1)
        # P Z = U - U K M - W Phi ZW'
        E['PZ'] = U - U @ (K @ M) - W @ (Phi @ ZW.T)

    def _L(self, E):
        if 'L' not in E:
            if self.ql:
                E['L'] = np.hstack([E['U'], E['W']])
                s = self.ql + self.p
                Q = np.zeros((s, s))
                Q[:self.ql, :self.ql] = E['K']
                Q[self.ql:, self.ql:] = E['Phi']
                E['Q'] = Q
            else:
                E['L'], E['Q'] = E['W'], E['Phi']
        return E['L'], E['Q']

    def _blocklist(self, E):
        """For each block parameter: [(group, D)]."""
        if 'bl' in E:
            return E['bl']
        if E.get('Dg') is None:
            # (an evaluation at a trial point, made without them)
            E['Dg'] = [list(self.gd[g]) + self.rs.block(E['theta'], self.gr[g])[1] for g in range(len(self.grows))]
        bl = {}
        for g, lst in enumerate(E['Dg']):
            for k, D in lst:
                bl.setdefault(k, []).append((g, D))
        E['bl'] = bl
        return bl

    def _score(self, E):
        r = self.r
        L, Q = self._L(E)
        e = E['e']
        tr = np.zeros(r)
        eve = np.zeros(r)
        bl = self._blocklist(E)
        Ag = self._ag(E)
        LtDL = {}
        for k, lst in bl.items():
            t, v = 0.0, 0.0
            S = np.zeros((L.shape[1], L.shape[1]))
            for g, D in lst:
                rows = self.grows[g]
                A = Ag[g]
                if D.shape[1] >= _LAPACK_MIN:
                    # large blocks one by one, the products by BLAS (A and D symmetric: tr(A D) = sum(A * D))
                    for b in range(D.shape[0]):
                        rb = rows[b]
                        t += float(np.sum(A[b] * D[b]))
                        eb = e[rb]
                        v += float(eb @ _mm(D[b], eb))
                        Lb = L[rb]
                        S += Lb.T @ _mm(D[b], Lb)
                    continue
                t += float(np.einsum('bij,bji->', A, D))
                eg = e[rows]
                v += float(np.einsum('bi,bij,bj->', eg, D, eg))
                Lg = L[rows]
                S += np.einsum('bik,bij,bjl->kl', Lg, D, Lg)
            LtDL[k] = S
            tr[k] += t - float(np.sum(Q * S))
            eve[k] += v
        if self.ql:
            self._lowparts(E)
            T, Ze = E['T'], E['Ze']
            for k, dG in self.dGl.items():
                tr[k] += float(dG.multiply(T).sum())
                eve[k] += float(Ze @ (dG @ Ze))
        E['trPV'], E['eVe'], E['LtDL'] = tr, eve, LtDL
        E['score'] = -0.5 * tr + 0.5 * eve

    def _average_info(self, E):
        """The average information 1/2 e'V_k P V_l e (Gilmour, Thompson and
        Cullis 1995): matrix-vector products only, for large blocks, where
        the expected information's tr(P V_k P V_l) costs n^3 per parameter.
        It stands in for the information in the steps; near the maximum it is
        close to the observed information."""
        r = self.r
        L, Q = self._L(E)
        bl = self._blocklist(E)
        e = E['e']
        Amat = np.zeros((self.n, r))
        for k, lst in bl.items():
            for g, D in lst:
                rows = self.grows[g]
                Amat[rows, k] += _bmm3(D, e[rows][:, :, None])[:, :, 0]
        if self.ql:
            self._lowparts(E)
            Ze = E['Ze']
            for k, dG in self.dGl.items():
                Amat[:, k] += np.asarray(self.Zl @ (dG @ Ze)).reshape(-1)
        PA = self._vblocks(E, Amat) - L @ (Q @ (L.T @ Amat))
        aPa = Amat.T @ PA
        AI = 0.25 * (aPa + aPa.T)
        E['info'] = AI
        E['obs'] = AI
        E['ai'] = True

    def _info(self, E, observed=False):
        """The expected information 1/2 tr(P V_k P V_l) and, when asked, the
        analytic part of the observed information: -1/2 tr(P V_k P V_l) +
        e'V_k P V_l e."""
        if self.maxblock > _AI_BLOCK and not E.get('exact'):
            self._average_info(E)
            return
        r = self.r
        L, Q = self._L(E)
        bl = self._blocklist(E)
        LtDL = E['LtDL']
        Ag = self._ag(E)
        I = np.zeros((r, r))
        keys = sorted(bl)
        # A D per block parameter, per group
        AD = {k: {g: _bmm3(Ag[g], D) for g, D in lst} for k, lst in bl.items()}
        DL = {k: {g: _bmm3(D, L[self.grows[g]]) for g, D in lst} for k, lst in bl.items()}
        for ai, k in enumerate(keys):
            for l in keys[ai:]:
                t1 = 0.0
                cross = np.zeros((L.shape[1], L.shape[1]))
                for g in AD[k]:
                    if g not in AD[l]:
                        continue
                    t1 += float(np.einsum('bij,bji->', AD[k][g], AD[l][g]))
                    # L' D_k A D_l L
                    cross += np.einsum('bik,bil->kl', DL[k][g], _bmm3(Ag[g], DL[l][g]))
                val = t1 - 2.0 * float(np.sum(Q * cross)) + float(np.sum((Q @ LtDL[k]) * (Q @ LtDL[l]).T))
                I[k, l] = I[l, k] = 0.5 * val
        if self.ql:
            self._lowparts(E)
            T, PZ = E['T'], E['PZ']
            lk = sorted(self.dGl)
            TdG = {k: np.asarray(self.dGl[k].T @ T.T).T for k in lk}      # T dG_k
            for ai, k in enumerate(lk):
                for l in lk[ai:]:
                    I[k, l] = I[l, k] = 0.5 * float(np.sum(TdG[k] * TdG[l].T))
            # low x block: tr(dG_k (PZ)' D_l (PZ))
            for l in keys:
                S = np.zeros((self.ql, self.ql))
                for g, D in bl[l]:
                    Pg = PZ[self.grows[g]]
                    S += np.einsum('bik,bij,bjl->kl', Pg, D, Pg)
                for k in lk:
                    I[k, l] = I[l, k] = 0.5 * float(self.dGl[k].multiply(S).sum())
        E['info'] = I
        if observed:
            # a_k = V_k e; a_k' P a_l
            e = E['e']
            Amat = np.zeros((self.n, r))
            for k, lst in bl.items():
                for g, D in lst:
                    rows = self.grows[g]
                    Amat[rows, k] += _bmm3(D, e[rows][:, :, None])[:, :, 0]
            if self.ql:
                Ze = E['Ze']
                for k, dG in self.dGl.items():
                    Amat[:, k] += np.asarray(self.Zl @ (dG @ Ze)).reshape(-1)
            PA = self._vblocks(E, Amat) - L @ (Q @ (L.T @ Amat))
            aPa = Amat.T @ PA
            E['obs'] = -I + 0.5 * (aPa + aPa.T)

    def apply_vinv(self, E, B):
        """V^-1 B."""
        AB = self._vblocks(E, B)
        if self.ql:
            ZAB = np.asarray(self.Zl.T @ AB)
            return AB - E['U'] @ (E['K'] @ ZAB)
        return AB

    def vk_times(self, E, k, B):
        """V_k B for the derivative of V with respect to parameter k."""
        one = B.ndim == 1
        B2 = B[:, None] if one else B
        out = np.zeros((self.n, B2.shape[1]))
        for g, D in self._blocklist(E).get(k, []):
            rows = self.grows[g]
            out[rows] += _bmm3(D, B2[rows])
        if self.ql and k in self.dGl:
            out += np.asarray(self.Zl @ (self.dGl[k] @ np.asarray(self.Zl.T @ B2)))
        return out[:, 0] if one else out


# ---- transforms of the parameters for the optimizer ------------------------------------------------------------

class _Trans:
    """eta <-> theta: a variance component unbounded (free) or bounded at zero
    (nonneg) as it is, a variance or a range on the log scale (a range below 0
    by its size, on the side where it starts), a correlation through tanh (one
    by the unit of distance as that at the parameter's gap), a covariance
    matrix by the elements of its Cholesky factor. That of random coefficients may be
    singular (a perfect correlation, a variance of 0), which is a point like
    any other of the elements; a repeated structure's may not, and its
    factor's diagonal goes by logarithms."""

    def __init__(self, pars, chol_groups):
        self.pars = pars
        self.r = len(pars)
        self.below = np.ones(len(pars))          # -1 for a range below 0
        self.groups = chol_groups        # [(c, [param indices in vech order], whether the diagonal goes by logarithms)]
        self.in_group = {k for _c, ks, _log in chol_groups for k in ks}
        self.diag = [k for c, ks, log in chol_groups if not log for k, (i, j) in zip(ks, _vech(c)) if i == j]     # what may end at 0

    @classmethod
    def of(cls, eng, pars):
        """Of an engine's covariance matrices."""
        return cls(pars, [(c.c, c.pidx, False) for c in eng.comps if c.c > 1] + ([(eng.rs.J, eng.rs.pidx, True)] if eng.rs.kind == 'un' else []))

    def reach(self, size):
        """The size of each eta (size: the thetas', _Engine.sizes()): 1 on a log
        or a tanh scale, the parameter's own where eta is theta itself, a
        standard deviation for a factor's element."""
        out = np.array([size[k] if p.tr in ('free', 'nonneg') and size[k] > 0 else 1.0 for k, p in enumerate(self.pars)])
        for c, ks, log in self.groups:
            at = dict(zip(_vech(c), ks))
            for (i, j), k in at.items():
                out[k] = 1.0 if log and i == j else math.sqrt(size[at[(i, i)]]) or 1.0
        return out

    def eta(self, theta):
        eta = np.array(theta, dtype=float)
        for k, p in enumerate(self.pars):
            if k in self.in_group:
                continue
            if p.tr == 'log':
                self.below[k] = -1.0 if p.power and theta[k] < 0 else 1.0
                eta[k] = math.log(max(self.below[k] * theta[k], 1e-300))
            elif p.tr == 'tanh':
                eta[k] = math.atanh(min(max(_at_gap(theta[k], p.gap), -0.999999), 0.999999))
        for c, ks, log in self.groups:
            S = np.zeros((c, c))
            for k, (i, j) in zip(ks, _vech(c)):
                S[i, j] = S[j, i] = theta[k]
            s = np.sqrt(np.abs(np.diag(S)))         # (each coefficient in its own size)
            s = np.where(s > 0, s, 1.0)
            w, Q = np.linalg.eigh(S / np.outer(s, s))
            Lc = s[:, None] * np.linalg.cholesky((Q * np.maximum(w, 1e-8)) @ Q.T)
            for k, (i, j) in zip(ks, _vech(c)):
                eta[k] = math.log(Lc[i, i]) if log and i == j else Lc[i, j]
        return eta

    def theta(self, eta):
        th = np.array(eta, dtype=float)
        for k, p in enumerate(self.pars):
            if k in self.in_group:
                continue
            if p.tr == 'log':
                th[k] = self.below[k] * math.exp(min(eta[k], 700.0))
            elif p.tr == 'tanh':
                th[k] = _by_unit(math.tanh(eta[k]), p.gap)
        for c, ks, log in self.groups:
            Lc = np.zeros((c, c))
            for k, (i, j) in zip(ks, _vech(c)):
                Lc[i, j] = math.exp(min(eta[k], 350.0)) if log and i == j else eta[k]
            S = Lc @ Lc.T
            for k, (i, j) in zip(ks, _vech(c)):
                th[k] = S[i, j]
        return th

    def jac(self, eta):
        """d theta / d eta (r x r)."""
        J = np.eye(self.r)
        for k, p in enumerate(self.pars):
            if k in self.in_group:
                continue
            if p.tr == 'log':
                J[k, k] = self.below[k] * math.exp(min(eta[k], 700.0))
            elif p.tr == 'tanh':
                J[k, k] = (1.0 - math.tanh(eta[k]) ** 2) * _by_unit_slope(math.tanh(eta[k]), p.gap)
        for c, ks, log in self.groups:
            Lc = np.zeros((c, c))
            vh = _vech(c)
            for k, (i, j) in zip(ks, vh):
                Lc[i, j] = math.exp(min(eta[k], 350.0)) if log and i == j else eta[k]
            for col, (k2, (a, b)) in enumerate(zip(ks, vh)):
                dL = np.zeros((c, c))
                dL[a, b] = Lc[a, b] if log and a == b else 1.0
                dS = dL @ Lc.T + Lc @ dL.T
                for k, (i, j) in zip(ks, vh):
                    J[k, k2] = dS[i, j]
        return J

    def zeroed(self, eta, low):
        """eta with the elements of the factors' diagonals that are at low (or
        below) made 0, and the rows beside them that are 0 but for rounding."""
        eta = eta.copy()
        for c, ks, log in self.groups:
            for i in range(0 if log else c):
                row = [k for k, (a, _b) in zip(ks, _vech(c)) if a == i]
                if abs(eta[row[-1]]) <= low[row[-1]]:
                    eta[row if np.all(np.abs(eta[row]) <= low[row]) else row[-1]] = 0.0
        return eta

    def bend(self, score):
        """What the information in the elements of a factor L has beside that in
        S = L L': minus the score of S's elements times their second
        derivatives. At a maximum inside the edge the score is 0; on the edge
        it is the slope of the likelihood across it."""
        K = np.zeros((self.r, self.r))
        for c, ks, log in self.groups:
            if log:
                continue
            vh = _vech(c)
            M = np.zeros((c, c))
            for k, (i, j) in zip(ks, vh):
                M[i, j] += score[k]
                M[j, i] += score[k]
            for k, (a, m) in zip(ks, vh):
                for k2, (b, m2) in zip(ks, vh):
                    if m == m2:
                        K[k, k2] = -M[a, b]
        return K


# ---- the fit -----------------------------------------------------------------------------------------------------

_LAPACK_MIN = 96   # blocks this large or larger: scipy's LAPACK and BLAS (numpy's own, in Pyodide, are several times slower)


def _mm(A, B):
    """A @ B for a 2-d A, by scipy's BLAS when A is large (numpy's matmul has
    no BLAS in Pyodide). B may be a vector."""
    if A.shape[0] * A.shape[1] < 40_000 or A.dtype != np.float64:
        return A @ B
    from scipy.linalg import blas
    one = B.ndim == 1
    B2 = np.asarray(B[:, None] if one else B, dtype=float)
    if A.flags.f_contiguous:
        C = blas.dgemm(1.0, A, B2)
    elif A.flags.c_contiguous:
        C = blas.dgemm(1.0, A.T, B2, trans_a=1)     # A.T is Fortran-ordered: no copy
    else:
        C = blas.dgemm(1.0, np.asfortranarray(A), B2)
    return C[:, 0] if one else np.ascontiguousarray(C)


def _bmm3(A, B):
    """A @ B for stacks (b, m, m) and (b, m, k): numpy's batched product for
    small blocks, BLAS block by block for large ones."""
    if A.shape[1] < _LAPACK_MIN:
        return np.einsum('bij,bjk->bik', A, B)
    out = np.empty((A.shape[0], A.shape[1], B.shape[2]))
    for b in range(A.shape[0]):
        out[b] = _mm(A[b], B[b])
    return out


def _chol_factor(Vs):
    """The Cholesky factors of a stack of large symmetric positive definite
    blocks (LAPACK potrf, in the blocks' own memory): (log determinant of
    them all, [factors]). Raises LinAlgError when one is not positive
    definite."""
    from scipy.linalg import lapack
    F = []
    logdet = 0.0
    for i in range(Vs.shape[0]):
        # a symmetric block is its own transpose, which is Fortran-ordered: LAPACK works on it in place
        c, info = lapack.dpotrf(Vs[i].T, lower=1, clean=0, overwrite_a=1)
        if info != 0:
            raise np.linalg.LinAlgError('not positive definite')
        d = np.diagonal(c)
        if not np.all(d > 0):
            raise np.linalg.LinAlgError('not positive definite')
        logdet += 2.0 * float(np.sum(np.log(d)))
        F.append(c)
    return logdet, F


def _factor_inv(F):
    """The inverses (b, m, m) of blocks from their Cholesky factors (LAPACK
    potri: the lower triangle), made symmetric."""
    from scipy.linalg import lapack
    m = F[0].shape[0]
    out = np.empty((len(F), m, m))
    for i, c in enumerate(F):
        inv, info = lapack.dpotri(c, lower=1)
        if info != 0:
            raise np.linalg.LinAlgError('singular')
        lo = np.tril(inv)
        out[i] = lo + np.tril(lo, -1).T
    return out


def _chol_inv(Vs):
    """A stack of symmetric positive definite blocks (b, m, m): the log
    determinant of them all and their inverses (symmetric). Small blocks by
    numpy's batched routines; large ones by LAPACK's Cholesky (potrf) and
    the inverse from it (potri), a third of the work of an LU inverse.
    Raises LinAlgError when a block is not positive definite."""
    if Vs.shape[1] < _LAPACK_MIN:
        Lc = np.linalg.cholesky(Vs)
        A = np.linalg.inv(Vs)
        return 2.0 * float(np.sum(np.log(np.diagonal(Lc, axis1=1, axis2=2)))), 0.5 * (A + np.swapaxes(A, 1, 2))
    logdet, F = _chol_factor(Vs.copy())
    return logdet, _factor_inv(F)


# The page's tag for the progress lines of the call that runs (fitmodel.mixed's progress argument): its
# report shows only its own fit's iterations
_TAG = ''


def _ptag(what):
    return f'{what}:{_TAG}' if _TAG else what


_BFGS_RG = 1.0     # the quasi-Newton curvature starts where the relative gradient is below this
_LS_LO = 0.25      # a shortened step is at least this share of the one before (the parabola's maximum, else half)


class _Progress:
    """The 'smui:progress <what> <done> <total> [value]' lines of one long
    calculation, which the page turns into progress events: none in its
    first half second (a quick fit shows nothing), then at most five a
    second."""

    def __init__(self, what, total):
        self.what, self.total = what, int(total)
        self.t0 = time.perf_counter()
        self.last = 0.0

    def __call__(self, done, value=None, force=False):
        now = time.perf_counter()
        if not force and (now - self.t0 < 0.5 or now - self.last < 0.2):
            return
        self.last = now
        tail = f' {value:.10g}' if value is not None and math.isfinite(value) else ''
        print(f'smui:progress {self.what} {int(done)} {self.total}{tail}', flush=True)


def _relgrad(g, H):
    try:
        return float(g @ np.linalg.solve(H, g))
    except np.linalg.LinAlgError:
        return float(g @ np.linalg.pinv(H) @ g)


def _upright(H, size):
    """(The information H made positive definite, whether it was): with the
    absolute values of its eigenvalues, each parameter in its own size, a step
    climbs where the likelihood bends upward too, and so away from a saddle (a
    variance of 0 that would rather not be)."""
    s = np.where(size > 0, size, 1.0)
    w, Q = np.linalg.eigh(H / np.outer(s, s))
    if w[0] > 1e-10:
        return H, True
    return ((Q * np.maximum(np.abs(w), 1e-10)) @ Q.T) * np.outer(s, s), bool(w[0] > -1e-8)


def _optimize(eng, theta0, tr, fixed=(), maxit=250, tol=1e-10, log=None, progress=None):
    """Maximize the REML log-likelihood from theta0: Fisher scoring, then
    Newton steps with the observed information (for structures linear in
    their parameters). A structure without an analytic observed information
    (the non-linear ones: AR(1), spatial, Toeplitz ...) takes quasi-Newton
    (BFGS) curvature near the maximum, built on the information from the
    score's changes, instead of the information alone, whose steps zigzag
    along a ridge (a spatial range against its sill). A step that does not
    raise the likelihood, or leaves V not positive definite, is shortened
    to the maximum of a parabola through the likelihood there and its slope
    at the start. Bounded (nonneg) parameters stay at or above zero; one at
    zero whose score points below zero is held there. A spatial range on its
    way to zero, by its logarithm, is there when the likelihood has nothing
    more to gain by it, and so is a nugget. A covariance matrix of random coefficients goes by the
    elements of its Cholesky factor, with that product's own bend in the
    curvature (_Trans.bend): its edge (a perfect correlation, a variance of 0)
    is found as fast as a maximum inside, and what is there exactly 0 is 0 in
    the end. progress: a _Progress for the iterations (the page shows them for
    a long fit).
    Returns (theta, E, converged, iterations, history)."""
    pars = eng.pars
    r = len(pars)
    nonneg = np.array([p.tr == 'nonneg' for p in pars])
    fixed = set(fixed)
    logs = {k for k, p in enumerate(pars) if p.kind in ('range', 'nugget')}
    nuggets = [k for k in logs if pars[k].kind == 'nugget' and k not in fixed]
    linear = all(p.linear for p in pars)
    eta = tr.eta(theta0)
    theta = tr.theta(eta)
    for k in fixed:
        theta[k] = theta0[k]
    level = 3 if linear else 2
    size = eng.sizes()
    reach = tr.reach(size)
    diag = np.array(tr.diag, dtype=int)
    low = 1e-7 * reach[diag]            # (how near to 0 the diagonal of a factor goes in the search: it can come back from there)
    # a scale of all of V (the residual variance of a homogeneous repeated structure alone) is kept at its
    # maximum for the other parameters, in closed form: the steps are those of the profile likelihood
    ks = eng.scale_index()
    ks = ks if ks is not None and ks not in fixed else None
    E = eng.evaluate(theta, 0)
    if E is None:
        return theta, None, False, 0, []
    if ks is not None:
        E = eng.rescale(E, ks)
        theta = E['theta']
        eta = tr.eta(theta)
    eng.derive(E, level)
    hist = [(0, -2 * E['ll'], theta.copy())]
    converged = False
    newton = False
    polish = 0
    it = 0
    rg = float('inf')
    rgs = []
    quasi = not linear          # BFGS curvature for the non-linear structures
    B, prev, B_active = None, None, None
    for it in range(1, maxit + 1):
        J = tr.jac(eta)
        g = J.T @ E['score']
        Hf = J.T @ E['info'] @ J
        Hn = J.T @ E['obs'] @ J if 'obs' in E else None
        if len(diag):
            K = tr.bend(E['score'])
            own = np.sqrt(np.abs(np.diag(Hf)) + np.abs(np.diag(K)))
            Hf = Hf + K
            Hn = None if Hn is None else Hn + K
        active = [k for k in range(r) if k not in fixed and not (nonneg[k] and theta[k] <= 0 and g[k] <= 0) and not (k in logs and abs(g[k]) < 1e-12)
                  and not (k in nuggets and theta[k] < 1e-4 and -1e-9 < g[k] <= 0)]
        if not active:
            converged = True
            break
        ai = np.array(active)
        gA = g[ai]
        H, top = Hf[np.ix_(ai, ai)], True
        if len(diag):
            H, top = _upright(H, own[ai])         # top: no way up by the curvature alone, so that a point without a slope is a maximum
        rg = _relgrad(gA, H)
        rgs.append(rg)
        if newton and Hn is not None and not quasi:
            HnA = Hn[np.ix_(ai, ai)]
            try:
                np.linalg.cholesky(HnA)
                H = HnA
            except np.linalg.LinAlgError:
                pass
        if quasi:
            # BFGS on the information: from where the relative gradient is below 1 (near the maximum),
            # updated by each step's change of the score; started again when the active set changes
            if B is not None and active != B_active:
                B, prev = None, None
            if B is None and rg < _BFGS_RG:
                B, B_active = H.copy(), list(active)
            elif B is not None and prev is not None:
                sv = eta[ai] - prev[0]
                yv = prev[1] - gA              # (-Hessian) times the step
                sy = float(sv @ yv)
                sz = np.sqrt(np.abs(np.diag(B)))
                sz = np.where(sz > 0, sz, 1.0)       # (each parameter in its own size)
                if sy > 1e-12 * float(np.linalg.norm(sv * sz) * np.linalg.norm(yv / sz)):
                    Bs = B @ sv
                    sBs = float(sv @ Bs)
                    if sBs > 0:
                        B = B - np.outer(Bs, Bs) / sBs + np.outer(yv, yv) / sy
            if B is not None:
                H = B
                prev = (eta[ai].copy(), gA.copy())
        if log is not None:
            log.append((it, -2 * E['ll'], rg))
        if progress is not None:
            progress(it, -2 * E['ll'])
        if rg < tol and top:
            # converged; a few more steps polish the estimates to the precision of the arithmetic (one
            # for a large block, where a step costs n^3 and the likelihood is flat to its rounding)
            converged = True
            polish += 1
            if rg < 1e-22 or polish > (4 if eng.maxblock < _LAPACK_MIN else 1):
                break
        elif len(hist) > 6 and len(rgs) > 7 and top and rg < 1e-6 * (1 + abs(hist[-1][1])):
            # a likelihood flat to the rounding of its score (a spatial range, a large block's average
            # information): -2 log likelihood still over the last six steps, the relative gradient no
            # longer falling (it bounces at the score's rounding) and the relative Hessian criterion
            # (g'H^-1 g / |-2LL|, SAS's) far below 1e-8: converged, where rg cannot go lower
            last = [h[1] for h in hist[-6:]]
            if max(last) - min(last) < 1e-10 * (1 + abs(last[-1])) and min(rgs[-3:]) > 0.25 * min(rgs[-7:-3]):
                converged = True
                break
        if rg < 1e-3:
            newton = True
        # each parameter in its own size: a variance of a response in thousands has a curvature of 1e-12 or
        # less, beside which a ridge added to H itself would be everything
        sz = np.sqrt(np.abs(np.diag(H)))
        sz = np.where(sz > 0, sz, 1.0)
        Hs = H / np.outer(sz, sz)
        try:
            step = np.linalg.solve(Hs + 1e-12 * np.eye(len(ai)), gA / sz) / sz
        except np.linalg.LinAlgError:
            step = np.linalg.lstsq(Hs, gA / sz, rcond=None)[0] / sz
        full = np.zeros(r)
        full[ai] = step
        # keep the steps moderate, each parameter's in its own size
        big = np.max(np.abs(full) / reach) if len(full) else 0.0
        t = 1.0 if big <= 5 else 5.0 / big
        slope = float(gA @ step)           # d ll / dt at t = 0 along the step
        accepted = False
        while t > 1e-10:
            eta2 = eta + t * full
            eta2[diag] = np.where(np.abs(eta2[diag]) < low, low, eta2[diag])
            th2 = tr.theta(eta2)
            for k in fixed:
                th2[k] = theta0[k]
            th2 = np.where(nonneg & (th2 < 0), 0.0, th2)
            eta2 = np.where(nonneg, th2, eta2)
            E2 = eng.evaluate(th2, 0)
            if E2 is not None and ks is not None:
                E2 = eng.rescale(E2, ks)
                th2 = E2['theta']
                eta2 = eta2.copy()
                eta2[ks] = math.log(th2[ks])
            if E2 is not None and E2['ll'] >= E['ll'] - 1e-11 * (1 + abs(E['ll'])):
                accepted = True
                eng.derive(E2, level)
                break
            if _LS_LO is not None and E2 is not None and slope > 0 and np.isfinite(E2['ll']):
                # the maximum of the parabola through ll(0), its slope and ll(t), kept within [t/4, t/2]
                c = (E2['ll'] - E['ll'] - slope * t) / (t * t)
                tn = -slope / (2 * c) if c < 0 else 0.5 * t
                t = min(max(tn, _LS_LO * t), 0.5 * t)
            else:
                t *= 0.5
        if not accepted:
            converged = converged or (rg < 1e-6 and top)
            break
        dll = E2['ll'] - E['ll']
        eta, theta, E = eta2, th2, E2
        hist.append((it, -2 * E['ll'], theta.copy()))
        if abs(dll) < 1e-15 * (1 + abs(E['ll'])) and rg < 1e-12 and top:
            converged = True
            break
    gone = [k for k in nuggets if theta[k] < 1e-4 and -1e-9 < theta[k] * E['score'][k] <= 0]
    if converged and (gone or np.any(np.abs(eta[diag]) <= low)):
        # what the search has kept that near to 0 is 0
        th2 = tr.theta(tr.zeroed(eta, 1e-7 * reach))
        th2[gone] = 0.0
        E2 = eng.evaluate(th2, level)
        if E2 is not None and E2['ll'] >= E['ll'] - 1e-9 * (1 + abs(E['ll'])):
            theta, E = th2, E2
    # the last evaluation is at theta, its score and information made (a large block's evaluation costs n^3)
    if E is None or not np.array_equal(E['theta'], theta):
        E = eng.evaluate(theta, level)
    else:
        eng.derive(E, level)
    return theta, E, converged, it, hist


def _numeric_obs(eng, theta, fixed_idx, E=None):
    """The observed information by differences of the analytic score (for
    structures with second derivatives), at four points (at two, and closer,
    for large blocks, where a point costs n^3). The column of a scale
    of all of V (theta_s, V = theta_s V0) is analytic, from the evaluation E
    at theta: -d2l/dtheta_s2 = (2q/theta_s - (n - p)) / (2 theta_s^2) with
    q = theta_s r'V^-1 r, and -d2l/dtheta_s dtheta_k = e'V_k e / (2 theta_s)
    (e = V^-1 r), the envelope theorem's derivative of r'V0^-1 r: two
    evaluations fewer, each a factorization and an inverse of V."""
    r = len(theta)
    H = np.zeros((r, r))
    ks = eng.scale_index()
    if ks is not None and ks not in fixed_idx and E is not None and np.array_equal(E['theta'], theta):
        eng.derive(E, 1)
        sc = float(theta[ks])
        q = sc * E['rVr']
        col = np.zeros(r)
        col[ks] = (2 * q / sc - (eng.n - eng.p)) / (2 * sc * sc)
        for k in range(r):
            if k != ks:
                col[k] = float(E['eVe'][k]) / (2 * sc)
        H[:, ks] = col
        H[ks, :] = col
    else:
        ks = None
    if eng.maxblock <= _AI_BLOCK:
        near, points = 1.0, {-2: -1 / 12, -1: 8 / 12, 1: -8 / 12, 2: 1 / 12}
    else:
        near, points = 0.1, {-1: 0.5, 1: -0.5}
    prog = _Progress(_ptag('remlinfo'), len(points) * (r - len(fixed_idx) - (ks is not None)))
    done = 0
    if E is None or 'info' not in E or not np.array_equal(E['theta'], theta):
        E = eng.evaluate(theta, 2)
    steps = near * eng.steps(E)
    for k in range(r):
        if k in fixed_idx or k == ks:
            continue
        h = float(steps[k])
        for _ in range(40):
            at = {}
            for s in points:
                t = theta.copy()
                t[k] += s * h
                at[s] = eng.evaluate(t, 1)
                if at[s] is None:
                    break
            if at[s] is not None:
                break
            h /= 4          # (within the edge of the positive definite region)
        else:
            H[k, k] = E['info'][k, k]
            continue
        H[:, k] = sum(w * at[s]['score'] for s, w in points.items()) / h
        done += len(points)
        prog(done)
    if ks is not None:
        # the scale's column is analytic: keep it, not the average with the differenced rows
        Hs = 0.5 * (H + H.T)
        Hs[:, ks] = H[:, ks]
        Hs[ks, :] = H[:, ks]
        return Hs
    return 0.5 * (H + H.T)


def _singular(S):
    """Whether a covariance matrix of random coefficients is one at the edge of
    what it can be: a variance of 0, or a perfect correlation."""
    s = np.sqrt(np.maximum(np.diag(S), 0))
    return bool(np.any(s == 0) or np.linalg.eigvalsh(S / np.outer(s, s))[0] < 1e-6)


def _by_factors(eng, E, f, H):
    """The covariance of the covariance parameters f, from their observed
    information H, where the covariance matrix S of some random coefficients
    is singular. The likelihood would still rise beyond the edge, so that H is
    no information there. That of the elements of F, S = F F', is: it has the
    slope of the likelihood across the edge in it, and what S may do is what a
    matrix of its rank can (SAS's FA0 structure): the rank is taken as known,
    as a variance held at zero is. With S inside its edge it is the inverse
    of H."""
    at = {k: i for i, k in enumerate(f)}
    size = eng.sizes()
    T, bend = [], []
    done = set()
    for c in eng.comps:
        if c.c < 2:
            continue
        vh = _vech(c.c)
        s = np.sqrt([size[k] for k, (i, j) in zip(c.pidx, vh) if i == j])        # (each coefficient in its own size)
        w, Q = np.linalg.eigh(c.sigma(E['theta']) / np.outer(s, s))
        F = s[:, None] * Q * np.sqrt(np.maximum(w, 0))
        D = np.zeros((len(f), c.c * c.c))                      # d S / d F, by the elements (a, m) of F
        M = np.zeros((c.c, c.c))
        for k, (i, j) in zip(c.pidx, vh):
            for m in range(c.c):
                D[at[k], i * c.c + m] += F[j, m]
                D[at[k], j * c.c + m] += F[i, m]
            M[i, j] += E['score'][k]
            M[j, i] += E['score'][k]
        T.append(D)
        bend.append(-np.kron(M, np.eye(c.c)))
        done |= set(c.pidx)
    rest = [i for i, k in enumerate(f) if k not in done]
    T.append(np.eye(len(f))[:, rest])
    bend.append(np.zeros((len(rest), len(rest))))
    T = np.hstack(T)
    A = T.T @ H @ T
    o = 0
    for b in bend:
        A[o:o + len(b), o:o + len(b)] += b
        o += len(b)
    s = np.sqrt(np.abs(np.diag(A)))
    s = np.where(s > 0, s, 1.0)
    return T / s @ np.linalg.pinv(A / np.outer(s, s), 1e-9, hermitian=True) @ (T / s).T


class _Result:
    """A fitted mixed model: estimates, covariances and the pieces of the
    Kenward-Roger and Satterthwaite approximations."""

    def __init__(self, eng, theta, E, converged, iters, hist, boundary, E1=None):
        """E1: the evaluation of the engine's own coordinates (own()), where it
        has some. The inferences are made there (at: the engine, its
        evaluation, its parameters' covariance and information): between the
        covariance parameters of a slope over a year or a date the terms
        cancel by the fourth power of its distance from zero."""
        self.eng, self.theta, self.E = eng, theta, E
        self.converged, self.iters, self.hist = converged, iters, hist
        self.boundary = sorted(boundary)          # parameters on the zero boundary (or fixed, or without a meaning there: _uncorrelated)
        pars = eng.pars
        r = len(pars)
        self.free = [k for k in range(r) if k not in self.boundary]
        own, B, Bi = eng.own() if E1 is not None else (eng, None, None)
        if B is None:
            E1 = E
        if all(p.linear for p in pars) and 'obs' in E1 and not E1.get('ai'):
            H = E1['obs']
        else:
            H = _numeric_obs(own, E1['theta'], set(self.boundary), E1)
        f = np.array(self.free, dtype=int)
        Wc = np.zeros((r, r))
        self.singular = [i for i, c in enumerate(own.comps) if c.c > 1 and _singular(c.sigma(E1['theta']))]     # random effects whose coefficients' covariance matrix is
        if self.singular:
            Wf = _by_factors(own, E1, self.free, H[np.ix_(f, f)])
            Wc[np.ix_(f, f)] = 0.5 * (Wf + Wf.T)
        elif len(f):
            Hf = H[np.ix_(f, f)]
            try:
                Wf = _inverse(Hf)
                if not np.all(np.isfinite(Wf)) or np.any(np.diag(Wf) < 0):
                    raise np.linalg.LinAlgError
            except np.linalg.LinAlgError:
                Wf = np.linalg.pinv(Hf)
            Wc[np.ix_(f, f)] = 0.5 * (Wf + Wf.T)
        self.at = own, E1, Wc, H
        self.Wcov = Wc if B is None else B @ Wc @ B.T      # covariance of the covariance parameters
        slope = np.array([p.slope(v) for p, v in zip(pars, theta)])
        self.said = np.array([0.0 if p.power and k in self.boundary else p.said(v) for k, (p, v) in enumerate(zip(pars, theta))])       # as the reports give them (_Par)
        self.said_cov = self.Wcov * np.outer(slope, slope)
        self.beta = eng.C @ E['beta']             # (the engine's columns are X C, its response without y0)
        if eng.y0:
            self.beta[eng.one] += eng.y0
        self.Phi = eng.C @ E['Phi'] @ eng.C.T
        self.Phi = 0.5 * (self.Phi + self.Phi.T)
        self.ll = E['ll']
        self._kr = None

    # -- Kenward-Roger (first order) and Satterthwaite -------------------------------------------------------------
    def kr_parts(self):
        """P_k = X' dV^-1/dtheta_k X = -X'V^-1 V_k V^-1 X and
        Q_kl = X'V^-1 V_k V^-1 V_l V^-1 X for the free parameters, and the
        adjusted covariance Phi_A = Phi + 2 Phi (sum W_kl (Q_kl - P_k Phi P_l)) Phi
        (Kenward and Roger 1997, without the second-derivative term: JMP's
        and PROC MIXED's KENWARDROGER(FIRSTORDER))."""
        if self._kr is not None:
            return self._kr
        eng, E, Wcov, _H = self.at
        W = E['W']
        Phi = E['Phi']                            # (in the engine's columns, X C, as W)
        f = self.free
        VW = {k: eng.vk_times(E, k, W) for k in f}
        P = {k: -(W.T @ VW[k]) for k in f}
        P = {k: 0.5 * (v + v.T) for k, v in P.items()}
        ViVW = {k: eng.apply_vinv(E, VW[k]) for k in f}
        Lam = np.zeros_like(Phi)
        for a in f:
            for b in f:
                w = Wcov[a, b]
                if w == 0:
                    continue
                Qab = VW[a].T @ ViVW[b]
                Lam += w * (Qab - P[a] @ Phi @ P[b])
        PhiA = Phi + 2 * Phi @ Lam @ Phi
        self._kr = {'PhiA': 0.5 * (PhiA + PhiA.T), 'dPhi': {k: -(Phi @ P[k] @ Phi) for k in f}}      # (d Phi / d theta_k)
        return self._kr

    def cov(self, method='kr'):
        """The covariance of the fixed effects' estimates."""
        C = self.eng.C
        V = C @ self.kr_parts()['PhiA'] @ C.T if method == 'kr' else self.Phi
        return 0.5 * (V + V.T)

    def var(self, L, method='kr', own=False):
        """L cov L', taken in the engine's columns, where the terms of a
        column far from zero do not cancel (own: L is of these already)."""
        L1 = np.atleast_2d(np.asarray(L, dtype=float))
        L1 = L1 if own else L1 @ self.eng.C
        return L1 @ (self.kr_parts()['PhiA'] if method == 'kr' else self.at[1]['Phi']) @ L1.T

    def var_rows(self, L, method='kr'):
        """The diagonal of var(L), for many rows."""
        L1 = np.asarray(L, dtype=float) @ self.eng.C
        return np.einsum('ij,jk,ik->i', L1, self.kr_parts()['PhiA'] if method == 'kr' else self.at[1]['Phi'], L1)

    def ddf(self, L, method='kr', own=False):
        """(F scale lambda, denominator df) for the test of L b = 0 (L: l x p),
        Kenward-Roger or Satterthwaite (Fai and Cornelius for l > 1). own: L
        is of the engine's columns already."""
        L = np.atleast_2d(np.asarray(L, dtype=float))
        L = L if own else L @ self.eng.C
        Phi = self.at[1]['Phi']
        f = self.free
        K = self.kr_parts()
        W = self.at[2]
        if not f:
            return 1.0, float('inf')
        if method == 'kr':
            LPL = L @ Phi @ L.T
            l = int(np.linalg.matrix_rank(LPL, tol=1e-10 * float(np.max(np.abs(LPL)))))
            if l == 0:
                return 1.0, float('nan')
            if l < L.shape[0]:
                # a full-rank basis of the rows
                u, s, vt = np.linalg.svd(L, full_matrices=False)
                L = (vt[:l].T * s[:l]).T if False else vt[:l]
                LPL = L @ Phi @ L.T
            Theta = L.T @ np.linalg.inv(LPL) @ L
            M = {k: -(Theta @ K['dPhi'][k]) for k in f}
            tr1 = {k: float(np.trace(M[k])) for k in f}
            A1 = sum(W[a, b] * tr1[a] * tr1[b] for a in f for b in f)
            A2 = sum(W[a, b] * float(np.sum(M[a] * M[b].T)) for a in f for b in f)
            if A2 <= 1e-300:
                return 1.0, float('inf')
            B = (A1 + 6 * A2) / (2 * l)
            g = ((l + 1) * A1 - (l + 4) * A2) / ((l + 2) * A2)
            den = 3 * l + 2 * (1 - g)
            c1, c2, c3 = g / den, (l - g) / den, (l + 2 - g) / den
            Es = 1.0 / (1 - A2 / l)
            Vs = (2.0 / l) * (1 + c1 * B) / ((1 - c2 * B) ** 2 * (1 - c3 * B))
            rho = Vs / (2 * Es * Es)
            m = 4 + (l + 2) / (l * rho - 1) if l * rho - 1 != 0 else float('inf')
            lam = m / (Es * (m - 2)) if m > 2 else 1.0
            if l == 1:
                lam, m = 1.0, 2.0 / A1 if A1 > 0 else float('inf')
            return float(lam), float(m)
        # Satterthwaite
        C = L @ Phi @ L.T
        vals, vecs = np.linalg.eigh(C)
        keep = vals > 1e-10 * max(float(vals.max()), 1e-300)
        nus = []
        for d, v in zip(vals[keep], vecs[:, keep].T):
            lm = v @ L
            gk = np.array([lm @ K['dPhi'][k] @ lm for k in f])
            den = float(gk @ W[np.ix_(f, f)] @ gk)
            nus.append(2 * d * d / den if den > 0 else float('inf'))
        q = len(nus)
        if q == 0:
            return 1.0, float('nan')
        if q == 1:
            return 1.0, float(nus[0])
        nus = np.asarray(nus)
        if np.all(np.abs(np.diff(nus)) < 1e-8 * max(1.0, float(np.max(np.abs(nus))))):
            return 1.0, float(nus.mean())
        if np.any(nus <= 2):
            return 1.0, 2.0
        Ev = float(np.sum(nus / (nus - 2)))
        return 1.0, (2 * Ev / (Ev - q) if Ev > q else float('nan'))

    def test(self, L, method='kr'):
        """F test of L b = 0: (F, numerator df, denominator df, p)."""
        L = np.atleast_2d(np.asarray(L, dtype=float))
        C = self.var(L, method)
        Lb = L @ self.beta
        LPL = self.var(L, 'model')
        q = int(np.linalg.matrix_rank(LPL, tol=1e-10 * float(np.max(np.abs(LPL)))))
        if q == 0:
            return float('nan'), 0, float('nan'), float('nan')
        F = float(Lb @ np.linalg.pinv(C) @ Lb) / q
        lam, m = self.ddf(L, method)
        Fs = lam * F
        p = float(stats.f.sf(Fs, q, m)) if np.isfinite(m) else float(stats.chi2.sf(Fs * q, q))
        return Fs, q, m, p

    # -- BLUPs --------------------------------------------------------------------------------------------------------
    def blups(self):
        """The random effects' predictions u = G Z'V^-1 r for each component,
        their prediction error variances (G - G Z'P Z G) and Satterthwaite
        degrees of freedom (JMP: no Kackar-Harville correction for BLUPs)."""
        if hasattr(self, '_blups'):
            return self._blups
        eng, E, W, _H = self.at
        e, theta = E['e'], E['theta']
        out = []
        comps, named = eng.comps, self.eng.comps
        if not comps:
            self._blups = out
            return out
        # Z of every component (dense, for the prediction errors)
        Zs = [c.dense() for c in comps]
        Z = np.hstack(Zs)
        G = np.zeros((Z.shape[1], Z.shape[1]))
        off = np.cumsum([0] + [c.q for c in comps])
        for j, c in enumerate(comps):
            o = off[j]
            G[o:o + c.q, o:o + c.q] = np.kron(np.eye(c.nl), c.sigma(theta))
        PZ = eng.apply_vinv(E, Z) - E['W'] @ (E['Phi'] @ (E['W'].T @ Z))
        T = Z.T @ PZ
        T = 0.5 * (T + T.T)
        u = G @ (Z.T @ e)
        TG = T @ G
        C = G - G @ TG
        f = self.free
        B = PZ @ G                               # P Z G
        at = [off[j] + np.arange(c.q).reshape(c.nl, c.c) for j, c in enumerate(comps)]          # the places of each level's coefficients
        S = [getattr(eng, 'turns', {}).get(j, np.eye(c.c)) for j, c in enumerate(comps)]        # the model's coefficients from the engine's own
        own = lambda M, i: M[i[:, :, None], i[:, None, :]]                # noqa: E731  (each level's block)
        turned = lambda M, s: np.einsum('ai,lij,aj->la', s, M, s)         # noqa: E731  (and its diagonal, for the model's)
        # d C / d theta_k = dG_k - dG_k T G - G T dG_k + G Z'P V_k P Z G
        grads = [np.zeros((len(f), c.nl, c.c)) for c in comps]
        for m, k in enumerate(f):
            Vk = eng.vk_times(E, k, B)
            for j, c in enumerate(comps):
                D = np.einsum('ila,ilb->lab', B[:, at[j]], Vk[:, at[j]])
                if k in c.pidx:
                    a, b = _vech(c.c)[c.pidx.index(k)]
                    Ek = np.zeros((c.c, c.c))
                    Ek[a, b] = Ek[b, a] = 1.0
                    cross = np.einsum('ab,lbd->lad', Ek, own(TG, at[j]))
                    D = D + Ek - cross - cross.transpose(0, 2, 1)
                grads[j][m] = turned(D, S[j])
        for j, c in enumerate(comps):
            pev = np.maximum(turned(own(C, at[j]), S[j]), 0.0)
            df = np.full((c.nl, c.c), np.inf)
            if f:
                var = np.einsum('kla,kh,hla->la', grads[j], W[np.ix_(f, f)], grads[j])
                with np.errstate(divide='ignore', invalid='ignore'):
                    df = np.where(var > 0, 2 * pev ** 2 / var, np.inf)
            out.append({'comp': named[j], 'u': u[at[j]] @ S[j].T, 'pev': pev, 'df': df})
        self._blups = out
        self._Zu = Z @ u
        return out

    def zu(self):
        if not hasattr(self, '_Zu'):
            if self.eng.comps:
                self.blups()
            else:
                self._Zu = np.zeros(self.eng.n)
        return self._Zu


# ---------------------------------------------------------------------------
# the options of a mixed model, the design, the covariance structure
# ---------------------------------------------------------------------------

_STRUCTS = tuple(_R_LABEL)
_GLMM_DISTS = {'binomial': 'logit', 'poisson': 'log'}
_GLMM_LINKS = {'binomial': ('logit', 'probit', 'cloglog'), 'poisson': ('log',)}


def _opts(spec):
    """The mixed options of a spec (spec['mixed'], as the page sends them),
    with their defaults: JMP's Unbounded Variance Components, Kenward-Roger,
    the Residual structure."""
    o = dict(spec.get('mixed') or {})
    st = o.get('structure') if o.get('structure') in _STRUCTS else 'residual'
    g = o.get('glmm') or None
    if g:
        dist = g.get('dist') if g.get('dist') in _GLMM_DISTS else 'binomial'
        link = g.get('link') if g.get('link') in _GLMM_LINKS[dist] else _GLMM_DISTS[dist]
        g = {'dist': dist, 'link': link, 'scale': 'estimated' if g.get('scale') == 'estimated' else 'fixed', 'target': g.get('target')}
    return {'unbounded': o.get('unbounded', True) is not False, 'ddfm': 'sat' if o.get('ddfm') == 'sat' else 'kr', 'structure': st,
            'sptype': o.get('sptype') if o.get('sptype') in _SP_LABEL else 'exp',
            'repeated': [str(c) for c in (o.get('repeated') or []) if c], 'subject': [str(c) for c in (o.get('subject') or []) if c],
            'rc': sorted([str(l), int(k)] for l, k in (o.get('rc') or [])), 'glmm': g}


def _mx_spec(y=None, effects=(), weight=None, freq=None, no_intercept=False, center=True, mixed=None, **_kw):
    """The spec of a mixed model: fit_model's, with the mixed options; the
    random-coefficient groups of the effects ({names, nest, random, rc}) go
    into mixed['rc'] (fit_model's spec keeps names, nest and random only)."""
    mx = dict(mixed or {})
    rc = [list(p) for p in (mx.get('rc') or [])]
    for e in effects or ():
        if isinstance(e, dict) and e.get('random') and e.get('rc'):
            lab = '*'.join(str(n) for n in e.get('names') or []) + ('[' + ','.join(str(n) for n in e.get('nest') or []) + ']' if e.get('nest') else '')
            if not any(p[0] == lab for p in rc):
                rc.append([lab, int(e['rc'])])
    if rc:
        mx['rc'] = sorted(rc)
    return _spec(y=y, effects=effects, weight=weight, freq=freq, no_intercept=no_intercept, center=center, mixed=mx or None)


class _Mixed:
    """A fitted mixed model and everything the reports need of it."""


def _cat_codes(d, tid, cols):
    """The combinations of the categorical columns among cols, as row codes
    (0..k-1, in the columns' level order), labels (value labels shown) and
    the raw level values of each combination."""
    cats = [c for c in dict.fromkeys(cols) if d.alias[c] in d.categorical]
    if not cats:
        return None, [], [], []
    M = np.column_stack([d.df[d.alias[c]].cat.codes.to_numpy() for c in cats])
    uniq, inv = np.unique(M, axis=0, return_inverse=True)
    raw = [[d.levels[d.alias[c]][k] for c, k in zip(cats, u)] for u in uniq]
    labels = [','.join(data.level_label(tid, c, v, level_label(v)) for c, v in zip(cats, r)) for r in raw]
    return inv.reshape(-1).astype(np.int64), labels, cats, raw


def _nocenter(d, cols):
    """JMP leaves a continuous column that is in a random effect uncentred,
    Center Polynomials or not: its centred forms in the fixed effects' terms
    become the column itself."""
    alias = {d.alias[c] for c in cols if c in d.alias and d.alias[c] not in d.categorical}
    alias = {a for a in alias if a in d.means}
    if not alias:
        return set()
    changed = set()

    def fix(part):
        f = models.read_factor(part)
        if not f or f[0] not in alias or f[1] is None:
            return part
        changed.add(f[0])
        return models.factor(d, f[0], f[3])
    cm = getattr(d, 'centered_main', {})
    for t in list(cm):
        if fix(t) != t:
            cm.pop(t)
    for e in d.effects:
        e['term'] = ':'.join(fix(p) for p in models._split_colon(e['term']))
    rhs = ' + '.join(e['term'] for e in d.effects) or '1'
    if d.rhs.endswith(' - 1'):
        rhs += ' - 1'
    d.rhs = rhs
    d.formula = f'{d.y_alias} ~ {rhs}' if d.y_alias else rhs
    return changed


def _mx_formula(d, lhs=True, indicator=False):
    """fit_model._code_formula, with the columns JMP leaves uncentred (in a
    random effect) uncentred. indicator: every categorical factor coded 0/1,
    its last level the reference (the Indicator Parameterization), written
    here from the levels themselves (never parsed back out of the text: a
    level from the table may hold brackets and quotes)."""
    nc = getattr(d, 'nocenter', set())
    parts = []
    for e in d.effects:
        counts = {}
        for nm in e['names']:
            counts[nm] = counts.get(nm, 0) + 1
        crossed = len(e['names']) > 1
        ps = []
        for nm, k in counts.items():
            a = d.alias[nm]
            if a in d.categorical:
                lv = [x.item() if hasattr(x, 'item') else x for x in d.levels[a]]
                coding = f'Treatment(reference={lv[-1]!r})' if indicator else ('Sum' if d.coding == 'effect' else 'Treatment')
                ps.append(f'C({_q(nm)}, {coding}, levels={lv!r})')
            else:
                ps.append(models.factor(d, a, k, a not in nc and ((crossed and d.center) or (
                    k == 1 and models.factor(d, a, 1, True) in getattr(d, 'centered_main', {}))), _q(nm)))
        parts.append(':'.join(ps))
    rhs = ' + '.join(parts) if parts else '1'
    if d.rhs.endswith(' - 1'):
        rhs += ' - 1'
    y = d.y if isinstance(d.y, str) else (d.y[0] if d.y else '')
    return f'{_q(y)} ~ {rhs}' if (y and lhs) else rhs


def _col_num(tid, name, index):
    return data.series(tid, name, index, as_category=False).to_numpy(float)


def _random_parts(d, tid, effs, opts):
    """The G side: a _GComp and its parameters for each random effect (a
    variance component), and one for each group of correlated random
    coefficients (an unstructured matrix per subject)."""
    rand = [e for e in effs if e['random']]
    rcmap = {lab: k for lab, k in opts['rc']}
    pars, comps, info = [], [], []
    seen = set()
    for e in rand:
        k = rcmap.get(e['label'])
        if k is not None:
            if k in seen:
                continue
            seen.add(k)
            group = [x for x in rand if rcmap.get(x['label']) == k]
            subj = None
            coefs, vals = [], []
            for x in group:
                cats = [c for c in dict.fromkeys(x['cols']) if d.alias[c] in d.categorical]
                nums = [c for c in x['cols'] if d.alias[c] not in d.categorical]
                if not cats:
                    raise ValueError(f'the random coefficient {x["label"]} has no subject: nest it in a categorical column')
                if subj is None:
                    subj = cats
                elif sorted(cats) != sorted(subj):
                    raise ValueError(f'the random coefficients ({k}) are nested in different columns: {", ".join(subj)} and {", ".join(cats)}')
                v = np.ones(len(d.df))
                for c in nums:
                    v = v * models.counted(d, d.alias[c])
                coefs.append('*'.join(nums) if nums else 'Intercept')
                vals.append(v)
            order = sorted(range(len(coefs)), key=lambda i: (coefs[i] != 'Intercept', i))
            coefs = [coefs[i] for i in order]
            vals = [vals[i] for i in order]
            if len(set(coefs)) < len(coefs):
                raise ValueError(f'the random coefficients ({k}) repeat a coefficient')
            codes, labels, cats, raw = _cat_codes(d, tid, subj)
            subject = ','.join(subj)
            k0 = len(pars)
            for i, j in _vech(len(coefs)):
                lab = f'Var({coefs[i]})' if i == j else f'Cov({coefs[i]},{coefs[j]})'
                pars.append(_Par(lab, 'G', 'var' if i == j else 'cov', 'chol', subject, group=k))
            comps.append(_GComp(f'Random Coefficients({k})', codes, np.column_stack(vals), labels, coefs, range(k0, len(pars)), subject))
            info.append({'label': f'Random Coefficients({k})', 'rc': k, 'effects': [x['label'] for x in group], 'cats': cats, 'raw': raw,
                         'coefs': coefs, 'subject': subject, 'slope': False})
            continue
        codes, labels, cats, raw = _cat_codes(d, tid, e['cols'])
        if codes is None:
            raise ValueError(f'the random effect {e["label"]} has no categorical column (a random effect is a factor, or a slope within one)')
        nums = [c for c in e['cols'] if d.alias[c] not in d.categorical]
        v = np.ones(len(d.df))
        for c in nums:
            v = v * models.counted(d, d.alias[c])
        pars.append(_Par(e['label'], 'G', 'var', 'free' if opts['unbounded'] else 'nonneg'))
        comps.append(_GComp(e['label'], codes, v, labels, ['*'.join(nums) if nums else 'Intercept'], [len(pars) - 1]))
        info.append({'label': e['label'], 'rc': None, 'effects': [e['label']], 'cats': cats, 'raw': raw, 'coefs': comps[-1].coefs,
                     'subject': '', 'slope': bool(nums), 'nums': nums})
    return comps, pars, info


def _levels_of_column(d, tid, name):
    """A Repeated column's levels (value order) and each row's index; a
    continuous one's distinct values in increasing order."""
    a = d.alias[name]
    if a in d.categorical:
        return d.df[a].cat.codes.to_numpy().astype(np.int64), [data.level_label(tid, name, v, level_label(v)) for v in d.levels[a]], list(d.levels[a])
    x = d.df[a].to_numpy(float)
    u, inv = np.unique(x, return_inverse=True)
    return inv.astype(np.int64), [(shown(tid, name) or level_label)(v) for v in u], list(u)


_NEEDS_SUBJECT = {'un', 'cs', 'antevar', 'toep', 'csh', 'ante', 'toeph'}
_ONE_PER = {'un', 'antevar', 'toep', 'ante', 'toeph', 'ar1', 'arh', 'sp'}   # a repeated value at most once per subject


_APART = {models.DAY: 'day', 3600000: 'h', 60000: 'min', 1000: 's'}


def _apart_units(d, cols, sub):
    """What the distances along the continuous columns cols are counted in, by
    name, in milliseconds, for those of dates: days, or for dates and times
    hours, minutes or seconds where neighbours in a subject are closer."""
    out = {}
    for c in cols:
        a = d.alias[c]
        if a in d.unit and a not in d.categorical:
            gap = models.usual_gap(d.df[a].to_numpy(float), sub)
            out[c] = next((u for u in _APART if gap is None or gap >= u), 1000)
    return out


def _along(d, name, units):
    """A continuous column's values as distances along it are counted."""
    return d.df[d.alias[name]].to_numpy(float) / units.get(name, 1)


def _repeated_part(d, tid, opts, n, winv, k0, glmm=None):
    """The R side: the structure (_RStruct), its parameters and a
    description for the report."""
    kind = opts['structure']
    rep, subj = opts['repeated'], opts['subject']
    notes = []
    fixed_scale = 1.0 if glmm and glmm['scale'] == 'fixed' else None
    if kind == 'residual':
        if rep or subj:
            notes.append('Repeated columns and subject columns are ignored when the Residual covariance structure is selected.')
        pars = _RStruct.params('residual', fixed_scale=fixed_scale)
        return _RStruct('residual', n, range(k0, k0 + len(pars)), winv=winv, fixed_scale=fixed_scale), pars, {'kind': kind}, notes
    label = _R_LABEL[kind] + (f' {_SP_LABEL[opts["sptype"]]}' if kind in ('sp', 'spn') else '')
    for c in subj:
        if d.alias[c] not in d.categorical:
            raise ValueError(f'{c} is continuous: Subject columns must be categorical (nominal or ordinal)')
    if kind in _NEEDS_SUBJECT and not subj:
        raise ValueError(f'the {label} structure needs a Subject column: the rows that belong together')
    if not rep:
        raise ValueError(f'the {label} structure needs a Repeated column' + (' (the coordinates)' if kind in ('sp', 'spn') else ''))
    sub = _cat_codes(d, tid, subj)[0] if subj else np.zeros(n, dtype=np.int64)
    sub_labels = _cat_codes(d, tid, subj)[1] if subj else ['']
    desc = {'kind': kind, 'label': label, 'repeated': rep, 'subject': subj, 'sptype': opts['sptype']}
    if kind in ('sp', 'spn'):
        for c in rep:
            if d.alias[c] in d.categorical:
                raise ValueError(f'{c} is categorical: the spatial structures take continuous Repeated columns (the coordinates)')
        units = _apart_units(d, rep, sub)
        coords = np.column_stack([_along(d, c, units) for c in rep])
        _check_once(sub, [tuple(r) for r in coords.tolist()], label, kind == 'sp')
        pars = _RStruct.params(kind, sptype=opts['sptype'])
        rs = _RStruct(kind, n, range(k0, k0 + len(pars)), sub=sub, coords=coords, sptype=opts['sptype'], winv=winv, rep_name=','.join(rep))
        desc.update(coords=coords, sub=sub, sub_labels=sub_labels, apart=units, units={c: _APART[u] for c, u in units.items()})
        return rs, pars, desc, notes
    if len(rep) != 1:
        raise ValueError(f'the {label} structure takes one Repeated column')
    rname = rep[0]
    lev, names, raw = _levels_of_column(d, tid, rname)
    t, units, serial = None, {}, None
    if kind in ('ar1', 'arh'):
        a = d.alias[rname]
        units = _apart_units(d, rep, sub)
        t = _along(d, rname, units) if a not in d.categorical else lev.astype(float)
        if a in d.categorical:
            notes.append(f'{rname} is categorical: AR(1) takes its levels as equally spaced times (1, 2, 3, ...).')
        serial = _serial(t, sub)
    if kind in _ONE_PER or kind in _R_UNEQ:
        if kind in _ONE_PER:
            _check_once(sub, lev.tolist(), label, True)
    J = len(names)
    if J < 2 and kind not in ('uneqvar', 'ar1'):
        raise ValueError(f'{rname} has one value: the {label} structure needs two or more')
    pars = _RStruct.params(kind, J=J, lev_names=names, rep_name=rname, by_range=bool(serial and serial['by_range']))
    for p in pars:
        if serial and p.kind == 'corr':
            p.gap = serial['least']
    rs = _RStruct(kind, n, range(k0, k0 + len(pars)), sub=sub, lev=lev, lev_names=names, t=t, winv=winv, rep_name=rname, serial=serial)
    desc.update(levels=names, raw=raw, lev=lev, sub=sub, sub_labels=sub_labels, t=t, apart=units, units={c: _APART[u] for c, u in units.items()})
    return rs, pars, desc, notes


def _check_once(sub, keys, label, strict):
    if not strict:
        return
    seen = set()
    for s, k in zip(sub.tolist(), keys):
        if (s, k) in seen:
            raise ValueError(f'a subject has two rows with the same repeated value: the {label} structure takes each value at most once per subject')
        seen.add((s, k))


def _start(eng, pars, y, X, winv):
    """Starting values: the residual variance of least squares for the
    variances, a quarter of it for each variance component (scaled by its
    column for a slope), small correlations (AR(1)'s at the usual distance), a
    spatial range of a third of the median distance. (theta, the same in the
    engine's own coordinates, own())."""
    n, p = X.shape
    b, rank = models.lstsq(X, y)
    r = y - X @ b
    s2 = float(np.sum(r * r / winv) / max(n - rank, 1))
    s2 = s2 if s2 > 0 else 1.0
    th, own = np.zeros(len(pars)), {}
    for c in eng.comps:
        # correlated coefficients: uncorrelated where each column is without its part on those before it
        C = models.own_parts(c.vals)
        ms = np.mean((c.vals @ C) ** 2, axis=0)
        D = 0.25 * s2 / np.where(ms > 0, ms, 1.0)
        S = (C * D) @ C.T
        for k, (i, j) in zip(c.pidx, _vech(c.c)):
            th[k] = S[i, j]
            if c.c > 1:
                own[k] = D[i] if i == j else 0.0
    rs = eng.rs
    kind = rs.kind
    for k in rs.pidx:
        pk = pars[k]
        if pk.kind == 'var':
            th[k] = s2 * (0.75 if eng.comps else 1.0)
        elif pk.kind == 'corr':
            th[k] = _by_unit(0.3, rs.serial['usual']) if rs.serial else 0.3 if kind in ('ante', 'antevar') else 0.1
        elif pk.kind == 'cov':
            th[k] = 0.0 if kind == 'un' else 0.1 * s2
        elif pk.kind == 'range':
            th[k] = _usual_range(rs)
        elif pk.kind == 'nugget':
            th[k] = 0.1
    if kind == 'un':
        for kk, (i, j) in zip(rs.pidx, _vech(rs.J)):
            th[kk] = s2 if i == j else 0.0
    at = th.copy()
    for k, v in own.items():
        at[k] = v
    return th, at


def _usual_range(rs):
    """A range to begin with: a correlation of 0.3 at the usual distance of two
    times next to one another, a third of the median distance of two places."""
    if rs.serial:
        return -rs.serial['usual'] / math.log(0.3)
    return _usual_distance(rs.coords) / (1 if rs.sptype == 'sph' else 3)


def _search(eng, at0, tr, **kw):
    """_optimize in the engine's own coordinates (own()), in which at0 is too:
    its result, theta and the history's in the model's, the evaluation (and
    its theta) in the engine's own."""
    own, B, _Bi = eng.own()
    if B is None:
        return _optimize(eng, at0, tr, **kw)
    th, E, conv, it, hist = _optimize(own, at0, tr, **kw)
    return B @ th, E, conv, it, [(i, v, B @ t) for i, v, t in hist]


def _at(res):
    """A fit's covariance parameters, and the same in its engine's own
    coordinates (own()): between those of a slope over dates or years, all far
    from zero, the terms cancel, and the first alone do not give the second."""
    return res.theta, np.array(res.at[1]['theta'], dtype=float)


def _range_only(eng):
    """The parameters that a structure by a range loses when no rows at
    different places (or times) are correlated: the range, and the nugget
    beside a residual variance, of which it is then a part, unless two rows
    are at one place."""
    rs = eng.rs
    if rs.kind != 'spn':
        return [rs.range_at] if rs.by_range else []
    kinds = [eng.pars[k].kind for k in rs.pidx]
    twice = any(int(np.sum(g['same'] & (g['dist'] <= 0))) > g['same'].shape[0] * g['same'].shape[1] for g in eng.gr)
    return [k for k, kind in zip(rs.pidx, kinds) if kind == 'range' or (kind == 'nugget' and 'var' in kinds and not twice)]


def _nearest(eng, theta):
    """(The smallest distance between rows of a structure by a range at different
    places, None without such rows; the size of the correlation of rows that
    far apart, the nugget apart.)"""
    rs = eng.rs
    if not hasattr(rs, 'near'):
        near = [g['dist'][g['same'] & (g['dist'] > 0)] for g in eng.gr]
        rs.near = min((float(d.min()) for d in near if d.size), default=None)
    return rs.near, 0.0 if rs.near is None else abs(float(rs._spatial(np.array([rs.near]), float(theta[rs.range_at]), False)[0][0]))


def _uncorrelated(eng, theta):
    """Those that it does not have at theta, where its range is so short that no
    rows at different places are correlated: any shorter one is the same model."""
    return _range_only(eng) if eng.rs.by_range and _nearest(eng, theta)[1] <= 1e-9 else []


def _without_range(eng, theta):
    """theta of the model without such a correlation nearest to it: a range
    that short, the nugget (where it is a part of the residual) in the
    residual."""
    rs, out = eng.rs, np.array(theta, dtype=float)
    out[rs.range_at] = (_nearest(eng, theta)[0] or 1.0) / 25
    for k in _range_only(eng)[1:]:
        out[rs.pidx[-1]] *= 1 + out[k]
        out[k] = 0.0
    return out


def _starts(eng, start):
    """Where the searches of a fit begin: at start, (theta, the same in the
    engine's own coordinates); with other scales of the random effects; and,
    as the likelihood of a range can have several maxima, at other ranges, for
    AR(1) on the other side of no correlation too. A start without any
    correlation, where the likelihood has no slope, gets the usual range.
    [(theta, own, whether to end where it converges)]"""
    rs = eng.rs
    theta0, at0 = (np.array(t, dtype=float) for t in start)
    if rs.by_range and _nearest(eng, theta0)[1] < 1e-6:
        theta0[rs.range_at] = at0[rs.range_at] = _usual_range(rs)
    if rs.kind == 'spn' and theta0[rs.pidx[1]] <= 0:
        theta0[rs.pidx[1]] = at0[rs.pidx[1]] = 0.1
    starts = []
    for scale in (1.0, 0.1, 3.0, 0.0):
        t0, a0 = theta0.copy(), at0.copy()
        if scale != 1.0:
            for c in eng.comps:
                for k in c.pidx:
                    t0[k] *= scale
                    a0[k] *= scale
        starts.append((t0, a0, True))
    if rs.by_range:
        alts = [(0.5, 0.01), (2.0, 0.1), (1.0, 0.01), (0.25, 0.1)] if eng.n <= 400 else [(0.5, 0.01)] if eng.n <= 1000 else []
        if rs.both:
            alts += [(-1.0, 0.0)] + [(-0.25, 0.0)] * (eng.n <= 400)
        for fr, nug in alts:
            t0, a0 = theta0.copy(), at0.copy()
            for t in (t0, a0):
                t[rs.range_at] *= fr
                if rs.kind == 'spn':
                    t[rs.pidx[1]] = nug
            starts.insert(1, (t0, a0, False))
    return starts


def _fit(eng, pars, start, fixed=()):
    """REML from start, (theta, the same in the engine's own coordinates), from
    a second when the first stalls, and from no random effects at all where V
    is not positive definite at any of these (a generalized model's last
    estimates, with the weights they give): _starts."""
    tr = _Trans.of(eng, pars)
    best = None
    starts = _starts(eng, start)
    rs = eng.rs
    # the same start twice (no G-side component for the scales to change) is fitted once
    uniq = []
    for t0, a0, stop in starts:
        if not any(np.array_equal(a0, u) for _t, u, _s in uniq):
            uniq.append((t0, a0, stop))
    starts = uniq
    prog = _Progress(_ptag('reml'), 250)
    for t0, a0, stop in starts:
        if best is not None and eng.comps and not any(np.any(t0[c.pidx]) for c in eng.comps):
            continue
        th, E, conv, it, hist = _search(eng, a0, tr, fixed=fixed, progress=prog)
        if E is None:
            continue
        if best is None or E['ll'] > best[1]['ll'] + 1e-9:
            best = (th, E, conv, it, hist, (t0, a0))
        if conv and stop and not rs.by_range and not any(_singular(c.sigma(E['theta'])) for c in eng.comps if c.c > 1):       # (the edge can have several maxima)
            break
    if best is None:
        raise ValueError('the REML fit found no covariance parameters that give a positive definite V: try another structure, '
                         'or bounded variance components')
    if rs.by_range and not fixed:
        # no such correlation is an edge of the model, which the search only comes near to: by a range that goes to 0, or by a
        # nugget that grows without end, in parameters that mean nothing there. Where that says as much it is fitted as what it is
        at = best[1]['theta']
        nugget = [at[k] for k in rs.pidx if pars[k].kind == 'nugget']
        if not best[2] or _nearest(eng, at)[1] / (1 + sum(nugget)) < 0.05:
            th, E, conv, it, hist = _search(eng, _without_range(eng, at), tr, fixed=_range_only(eng), progress=prog)
            if E is not None and conv and E['ll'] >= best[1]['ll'] - 1e-7:
                best = (th, E, conv, best[3] + it, best[4] + [(best[3] + i, v, t) for i, v, t in hist[1:]], best[5])
    th, E1, conv, it, hist, t0 = best
    bnd = [k for k, p in enumerate(pars) if ((p.tr == 'nonneg' or p.kind == 'nugget') and th[k] <= 0) or k in set(fixed) | set(_uncorrelated(eng, th))]
    E = E1 if eng.own()[1] is None else eng.evaluate(th, 2)
    if E is not None and E is not E1:
        E.update({k: E1[k] for k in ('ll', 'logdet', 'ldx', 'rVr', 'beta', 'Phi', 'e', 'r', 'W', 'Ag', 'Fg')})      # (V is the same, to more digits)
    res = _Result(eng, th, E1 if E is None else E, conv, it, hist, bnd, E1)
    res.start = t0          # (theta, the same in the engine's own coordinates)
    return res


def _glmm_response(tid, ys, d, g, idx):
    """A GLMM's response: events and trials (binomial), counts (Poisson)."""
    if g['dist'] == 'binomial':
        if len(ys) >= 2:
            ev = _col_num(tid, ys[0], idx)
            nt = _col_num(tid, ys[1], idx)
            if np.any(nt <= 0) or np.any(ev < 0) or np.any(ev > nt):
                raise ValueError(f'events must lie between 0 and the trials ({ys[1]}), and the trials above 0')
            return ev, nt, None
        a = d.y_alias
        s = d.df[a]
        if isinstance(s.dtype, pd.CategoricalDtype):
            lv = list(s.cat.categories)
            if len(lv) != 2:
                raise ValueError(f'{ys[0]} has {len(lv)} levels: a binomial response has two (or give events and trials as two Y columns)')
            tgt = g.get('target')
            ti = next((i for i, v in enumerate(lv) if tgt is not None and (str(v) == str(tgt) or level_label(v) == str(tgt))), 0)
            ev = (s.cat.codes.to_numpy() == ti).astype(float)
            return ev, np.ones(len(ev)), lv[ti]
        v = s.to_numpy(float)
        if not np.all(np.isin(v, (0.0, 1.0))):
            raise ValueError(f'{ys[0]} is continuous: a binomial response is 0 or 1, a two-level column, or events and trials')
        return v, np.ones(len(v)), None
    v = d.df[d.y_alias].to_numpy(float)
    if np.any(v < 0):
        raise ValueError(f'{ys[0]} has negative values: a Poisson response is a count')
    return v, np.ones(len(v)), None


_LINKS = {
    'logit': (lambda m: np.log(m / (1 - m)), lambda e: 1 / (1 + np.exp(-e)), lambda m: 1 / (m * (1 - m))),
    'probit': (lambda m: stats.norm.ppf(m), lambda e: stats.norm.cdf(e), lambda m: 1 / stats.norm.pdf(stats.norm.ppf(m))),
    'cloglog': (lambda m: np.log(-np.log(1 - m)), lambda e: 1 - np.exp(-np.exp(e)), lambda m: -1 / ((1 - m) * np.log(1 - m))),
    'log': (np.log, np.exp, lambda m: 1 / m),
}
# the slope of each link's inverse, of the linear predictor: right also where a mean is all but 0 or 1
_SLOPES = {
    'logit': lambda e: np.exp(-np.abs(e)) / (1 + np.exp(-np.abs(e))) ** 2,
    'probit': stats.norm.pdf,
    'cloglog': lambda e: np.exp(e - np.exp(e)),
    'log': np.exp,
}


def _dependent(d, centred):
    """What to say of fixed effects that are linearly dependent; centred: the
    formula in which the random effects' columns are centred as any other.
    The powers of one far from zero beside its spread (seconds since 1970)
    differ in the digits a number does not have."""
    import patsy
    if d.nocenter:
        Xc = np.asarray(patsy.dmatrix(centred, d.df), dtype=float)
        if models.rank(Xc) == Xc.shape[1]:
            far = [c for c, a in d.alias.items() if a in d.nocenter]
            return (f'{" and ".join(far)} {"lie" if len(far) > 1 else "lies"} too far from zero beside {"their" if len(far) > 1 else "its"} spread for the powers and products '
                    'of a column that is in a random effect too, which is not centred: use a column with the mean subtracted')
    return 'the fixed effects are linearly dependent (some are aliased in these rows): take one of them out'


def _mixed_model(tid, rows, spec):
    key = _key('mixed', tid, rows, spec)
    m = models.recall(key)
    if m is not None:
        return m
    opts = _opts(spec)
    g = opts['glmm']
    ys = spec['y']
    if not ys:
        raise ValueError('choose a Y')
    effs = _eff_of(spec)
    rand = [e for e in effs if e['random']]
    if not rand and opts['structure'] == 'residual' and not g:
        raise ValueError('no random effects and no repeated structure: mark effects with Attributes > Random Effect, or choose a Repeated Structure')
    extra = list(dict.fromkeys(opts['repeated'] + opts['subject'] + (ys[1:2] if g and g['dist'] == 'binomial' and len(ys) > 1 else [])))
    d = _design(tid, ys[0], effs, rows, spec['weight'], spec['freq'], not spec['no_intercept'], extra=extra,
                y_as_category=bool(g), center=spec.get('center', True))
    if not g and isinstance(d.df[d.y_alias].dtype, pd.CategoricalDtype):
        raise ValueError(f'{ys[0]} is categorical: the mixed model needs a continuous Y (a Generalized Linear Model with a random effect takes a binomial one)')
    centred = d.rhs
    d.nocenter = _nocenter(d, [c for e in rand for c in e['cols']])
    import patsy
    Xf = patsy.dmatrix(d.rhs, d.df, return_type='dataframe')
    di = Xf.design_info
    _attach(d, di)
    X0 = np.asarray(Xf, dtype=float)
    fe_names = list(di.column_names)
    idx = d.df.index
    n0 = len(idx)
    w0 = _col_num(tid, spec['weight'], idx) if spec['weight'] else np.ones(n0)
    f0 = _col_num(tid, spec['freq'], idx) if spec['freq'] else np.ones(n0)
    fi = np.floor(f0 + 1e-9).astype(int)
    notes = []
    if spec['freq'] and np.any(np.abs(f0 - np.round(f0)) > 1e-9):
        notes.append(f'{spec["freq"]} has values that are not whole numbers: each row counts as many times as its whole part.')
    keep = fi > 0
    rep = np.repeat(np.arange(n0), fi)          # the rows of the fit: each row as many times as its Freq
    comps, gpars, ginfo = _random_parts(d, tid, effs, opts)
    if g:
        ev, nt, target = _glmm_response(tid, ys, d, g, idx)
        y0 = ev / nt
    else:
        y0 = d.df[d.y_alias].to_numpy(float)
        target = None
    winv0 = 1.0 / w0
    rs, rpars, rdesc, rnotes = _repeated_part(d, tid, opts, n0, winv0, len(gpars), g)
    notes += rnotes
    pars = gpars + rpars
    # the expanded rows (Freq)
    X = X0[rep]
    for c in comps:
        c.codes0, c.vals0 = c.codes, c.vals
        c.codes = c.codes[rep]
        c.vals = c.vals[rep]
    rs.n = len(rep)
    rs.sub = rs.sub[rep]
    rs.winv = rs.winv[rep]
    for att in ('lev', 't', 'coords'):
        if getattr(rs, att) is not None:
            setattr(rs, att, getattr(rs, att)[rep])
    if spec['freq'] and rs.kind in _ONE_PER and np.any(fi > 1):
        raise ValueError(f'a Freq above 1 repeats a row within its subject, which the {rdesc.get("label", "")} structure does not allow')
    if models.rank(X) < X.shape[1]:
        raise ValueError(_dependent(d, centred))
    m = _Mixed()
    m.__dict__.update({'kind': 'mixed', 'd': d, 'di': di, 'X0': X0, 'X': X, 'fe_names': fe_names, 'coder': Coder(d, di), 'rep': rep,
                       'keep': keep, 'w0': w0, 'f0': f0, 'comps': comps, 'ginfo': ginfo, 'pars': pars, 'rs': rs, 'rdesc': rdesc,
                       'opts': opts, 'spec': spec, 'tid': tid, 'key': key, 'notes': notes, 'glmm': g, 'target': target})
    if g:
        _fit_glmm(m, ev[rep], nt[rep])
    else:
        yv = y0[rep]
        eng = _Engine(yv, X, comps, rs, pars)
        res = _fit(eng, pars, _start(eng, pars, yv, X, rs.winv))
        m.__dict__.update({'eng': eng, 'res': res, 'y': yv})
    _finish(m)
    models.remember(key, m)
    return m


def _fit_glmm(m, ev, nt):
    """Residual pseudo-likelihood (RSPL; Wolfinger and O'Connell 1993): the
    linearized pseudo-response y* = eta + (y - mu) deta/dmu with weights
    1/(v(mu) (deta/dmu)^2) is fitted by REML as a linear mixed model, the
    linear predictor (fixed and random effects) updated, until the fixed
    effects and the covariance parameters stop changing."""
    g = m.glmm
    link, inv, deriv = _LINKS[g['link']]
    X, comps, rs, pars = m.X, m.comps, m.rs, m.pars
    ybar = ev / nt
    if g['dist'] == 'binomial':
        mu = (ev + 0.5) / (nt + 1.0)
        var = lambda mm: mm * (1 - mm) / nt          # noqa: E731
    else:
        mu = ev + 0.5
        var = lambda mm: mm                          # noqa: E731
    base_winv = rs.winv.copy()
    theta = None
    prev = None
    res = None
    prog = _Progress(_ptag('rspl'), 100)
    for it in range(1, 101):
        prog(it)
        eta = link(mu)
        dd = deriv(mu)
        ystar = eta + (ybar - mu) * dd
        w = 1.0 / (var(mu) * dd * dd)
        rs.winv = base_winv / w
        eng = _Engine(ystar, X, comps, rs, pars)
        if theta is None:
            theta = _start(eng, pars, ystar, X, rs.winv)
        res = _fit(eng, pars, theta)
        theta = _at(res)
        eta_new = X @ res.beta + res.zu()
        lo, hi = (1e-10, 1 - 1e-10) if g['dist'] == 'binomial' else (1e-10, np.inf)
        mu = np.clip(inv(eta_new), lo, hi)
        cur = np.r_[res.beta, res.theta]
        if prev is not None and np.max(np.abs(cur - prev) / np.maximum(np.abs(prev), 1e-8)) < 1e-8:
            break
        prev = cur
    m.__dict__.update({'eng': eng, 'res': res, 'y': ystar, 'glmm_iter': it, 'glmm_conv': it < 100, 'mu': mu, 'ev': ev, 'nt': nt,
                       'pseudo_w': w})


def _finish(m):
    """Names and orders the reports use."""
    res = m.res
    m.scale = float(res.theta[m.rs.pidx[-1]]) if m.rs.kind == 'residual' and m.rs.fixed_scale is None else (m.rs.fixed_scale or 1.0)
    m.T = models.uncentre(m.d, m.fe_names)
    rank = {'Intercept': -1}
    for i, e in enumerate(m.d.effects):
        for c in e.get('terms', []):
            rank.setdefault(c, i)
    m.order = sorted(range(len(m.fe_names)), key=lambda j: rank.get(m.fe_names[j], len(m.d.effects)))


# ---------------------------------------------------------------------------
# the report
# ---------------------------------------------------------------------------

def _satt_ci(v, se, alpha):
    """The Satterthwaite interval of a variance: df = 2 (v / se)^2, bounded
    at zero (JMP's, for a variance bounded at zero and for the residual)."""
    if v is None or not np.isfinite(v) or v <= 0 or se is None or not np.isfinite(se) or se <= 0:
        return (0.0, 0.0) if v is not None and v == 0 else (None, None)
    df = 2 * (v / se) ** 2
    return float(df * v / stats.chi2.ppf(1 - alpha / 2, df)), float(df * v / stats.chi2.ppf(alpha / 2, df))


def _wald_ci(v, se, z):
    if se is None or not np.isfinite(se):
        return None, None
    return float(v - z * se), float(v + z * se)


def _se_of(res, k):
    """The standard error of a covariance parameter, as the reports give it."""
    if k in res.boundary:
        return None
    s = res.said_cov[k, k]
    return float(math.sqrt(s)) if s > 0 else None


def _vc_only(m):
    """A variance-components model (JMP's REML model): the Total row and Pct of Total."""
    return all(c.c == 1 for c in m.comps) and m.rs.kind == 'residual' and m.rs.fixed_scale is None


def _fit_stats(m):
    res, n = m.res, len(m.rep)
    p = m.X.shape[1]
    E = res.E
    q = len([p_ for p_ in m.pars])
    m2rll = -2 * res.ll
    m2ll = n * _LOG2PI + E['logdet'] + E['rVr']
    k = p + q
    aicc = m2ll + 2 * k + 2 * k * (k + 1) / (n - k - 1) if n - k - 1 > 0 else float('nan')
    bic = m2ll + k * math.log(n) if n > 0 else float('nan')
    return {'rows': int(np.sum(m.keep)), 'sumfreq': n, 'm2rll': m2rll, 'm2ll': m2ll, 'aicc': aicc, 'bic': bic, 'k': k, 'p': p, 'q': q}


def _summary_of_fit(m):
    """Standard Least Squares' Summary of Fit for a REML fit, as JMP gives it:
    RSquare from the conditional residuals (fixed effects and BLUPs), RSquare
    Adj with n - rank(X) error degrees of freedom, the root of the residual
    variance, the mean, the observations (the sum of the weights)."""
    yv = m.y
    w = 1.0 / m.rs.winv
    cond = m.X @ m.res.beta + m.res.zu()
    sw = float(np.sum(w))
    mean = float(np.sum(w * yv) / sw)
    sst = float(np.sum(w * (yv - mean) ** 2))
    sse = float(np.sum(w * (yv - cond) ** 2))
    n = len(yv)
    p = m.X.shape[1]
    rsq = 1 - sse / sst if sst > 0 else float('nan')
    adj = 1 - (sse / (n - p)) / (sst / (n - 1)) if sst > 0 and n > p and n > 1 else float('nan')
    return [{'stat': 'RSquare', 'value': rsq}, {'stat': 'RSquare Adj', 'value': adj},
            {'stat': 'Root Mean Square Error', 'value': math.sqrt(m.scale) if m.scale > 0 else None},
            {'stat': 'Mean of Response', 'value': mean}, {'stat': 'Observations (or Sum Wgts)', 'value': sw}]


def _covparm_rows(m, alpha):
    """The random effects' covariance parameters (and the residual, with the
    Residual structure): JMP's Wald intervals and Wald p-values for the G
    side when the variance components are unbounded, Satterthwaite
    intervals for variances bounded at zero and for the residual."""
    res, opts = m.res, m.opts
    z = float(stats.norm.ppf(1 - alpha / 2))
    rows = []
    vc = _vc_only(m)
    slope = {c.pidx[0]: inf['slope'] for c, inf in zip(m.comps, m.ginfo) if c.c == 1}
    tot = m.scale + sum(res.theta[k] for k, sl in slope.items() if not sl and res.theta[k] > 0) if vc else None
    allsum = m.scale + sum(res.theta[k] for k, sl in slope.items() if not sl) if vc else None
    for c, inf in zip(m.comps, m.ginfo):
        for k in c.pidx:
            p = m.pars[k]
            v = float(res.theta[k])
            se = _se_of(res, k)
            if p.tr == 'nonneg' and p.kind == 'var':
                lo, hi = _satt_ci(v, se, alpha)
            else:
                lo, hi = _wald_ci(v, se, z)
            wald = float(2 * stats.norm.sf(abs(v) / se)) if opts['unbounded'] and se else None
            rows.append({'effect': p.label, 'subject': p.subject or None, 'ratio': v / m.scale if p.kind == 'var' and m.scale > 0 else None,
                         'var': v, 'se': se, 'lower': lo, 'upper': hi, 'p': wald,
                         'pct': 100 * v / tot if vc and tot and not slope.get(k) else None,
                         'sqrt': math.sqrt(v) if p.kind == 'var' and v >= 0 else None, 'boundary': k in res.boundary, 'side': 'G'})
    if m.rs.kind == 'residual' and m.rs.fixed_scale is None:
        k = m.rs.pidx[0]
        se = _se_of(res, k)
        lo, hi = _satt_ci(m.scale, se, alpha)
        rows.append({'effect': 'Residual', 'subject': None, 'ratio': None, 'var': m.scale, 'se': se, 'lower': lo, 'upper': hi, 'p': None,
                     'pct': 100 * m.scale / tot if vc and tot else None, 'sqrt': math.sqrt(m.scale), 'side': 'R'})
    if vc:
        rows.append({'effect': 'Total', 'subject': None, 'ratio': None, 'var': tot, 'se': None, 'lower': None, 'upper': None, 'p': None,
                     'pct': 100.0, 'sqrt': math.sqrt(tot) if tot and tot > 0 else None, 'total': True})
    return rows, allsum


def _repeated_rows(m, alpha):
    res = m.res
    z = float(stats.norm.ppf(1 - alpha / 2))
    rows = []
    if m.rs.kind == 'residual':
        return rows
    for k in m.rs.pidx:
        p = m.pars[k]
        v = float(res.said[k])
        se = _se_of(res, k)
        if p.kind == 'var':
            lo, hi = _satt_ci(v, se, alpha)
        else:
            lo, hi = _wald_ci(v, se, z)
            if (p.kind == 'corr' or p.power) and lo is not None:
                lo, hi = max(lo, -1.0), min(hi, 1.0)
            if (p.kind in ('range', 'nugget') and not (p.power and m.rs.both)) and lo is not None:
                lo = max(lo, 0.0)
        rows.append({'param': p.label, 'subject': ','.join(m.rdesc.get('subject') or []) or None, 'estimate': v, 'se': se, 'lower': lo, 'upper': hi})
    return rows


def _rmatrix(m):
    """The repeated structure's covariance and correlation matrices over the
    levels of the Repeated column (the categorical structures), a subject
    with every level."""
    rs = m.rs
    if rs.kind in ('residual', 'sp', 'spn') or rs.lev is None:
        return None
    J = rs.J
    lev = np.arange(J)
    fake = _RStruct(rs.kind, J, rs.pidx, sub=np.zeros(J, dtype=np.int64), lev=lev, lev_names=rs.lev_names,
                    t=np.array(sorted(set(rs.t.tolist())))[:J] if rs.t is not None and len(set(rs.t.tolist())) == J else lev.astype(float),
                    winv=np.ones(J), serial=rs.serial)
    R, _ = fake.block(m.res.theta, fake.prepare(np.arange(J)[None, :]))
    R = R[0]
    sd = np.sqrt(np.maximum(np.diag(R), 1e-300))
    return {'levels': rs.lev_names, 'cov': R, 'corr': R / np.outer(sd, sd)}


def _fixed_rows(m, alpha, method):
    res = m.res
    b = res.beta
    p = len(b)
    rows = []
    for j in m.order:
        L = m.T[j].copy() if m.T is not None else np.eye(p)[j]
        est = float(L @ b)
        se = float(math.sqrt(max(res.var(L, method)[0, 0], 0.0)))
        _lam, df = res.ddf(L[None, :], method)
        t = est / se if se > 0 else float('nan')
        tc = float(stats.t.ppf(1 - alpha / 2, df)) if np.isfinite(df) and df > 0 else float(stats.norm.ppf(1 - alpha / 2))
        pv = float(2 * stats.t.sf(abs(t), df)) if np.isfinite(df) and df > 0 else float(2 * stats.norm.sf(abs(t)))
        rows.append({'term': _tlabel(m.d, m.fe_names[j]), 'estimate': est, 'se': se, 'dfden': df, 't': t, 'p': pv,
                     'lower': est - tc * se, 'upper': est + tc * se, 'name': m.fe_names[j]})
    return rows


def _effect_L(m, e):
    cols = [m.fe_names.index(t) for t in e.get('terms', []) if t in m.fe_names]
    L = np.zeros((len(cols), len(m.fe_names)))
    for i, c in enumerate(cols):
        L[i, c] = 1.0
    return L


def _cov_fixed(m, method):
    """The covariance of the report's fixed-effect parameters (the
    intercept at 0 where a main effect was centred), in the report's order."""
    T = m.T if m.T is not None else np.eye(len(m.fe_names))
    CJ = m.res.var(T, method)
    return CJ[np.ix_(m.order, m.order)]


def _test_rows(m, method):
    rows = []
    for e in m.d.effects:
        L = _effect_L(m, e)
        if not len(L):
            continue
        F, q, dfd, p = m.res.test(L, method)
        rows.append({'source': e['label'], 'nparm': len(L), 'dfnum': q, 'dfden': dfd, 'f': F, 'p': p})
    return rows


def _blup_rows(m, alpha):
    """Random Effects Predictions: each level's BLUP with its prediction
    error (JMP: not Kackar-Harville corrected) and Satterthwaite's df; the
    Random Coefficients table (a row per level, a column per coefficient)."""
    res = m.res
    preds, coefs = [], []
    for b, inf in zip(res.blups(), m.ginfo):
        c = b['comp']
        rows = []
        for li, lv in enumerate(c.levels):
            for a, cname in enumerate(c.coefs):
                u = float(b['u'][li, a])
                pev = float(b['pev'][li, a])
                se = math.sqrt(pev) if pev > 0 else None
                df = float(b['df'][li, a])
                t = u / se if se else None
                ok = t is not None and np.isfinite(df) and df > 0
                tc = float(stats.t.ppf(1 - alpha / 2, df)) if ok else None
                rows.append({'term': f'{cname}[{lv}]' if c.c > 1 or inf['slope'] else lv, 'level': lv, 'coef': cname, 'blup': u, 'se': se,
                             'dfden': df if np.isfinite(df) else None, 't': t,
                             'p': float(2 * stats.t.sf(abs(t), df)) if ok else None,
                             'lower': u - tc * se if ok else None, 'upper': u + tc * se if ok else None})
        preds.append({'effect': inf['label'], 'rows': rows, 'subject': inf['subject'] or None})
        coefs.append({'effect': inf['label'], 'coefs': list(c.coefs), 'levels': list(c.levels), 'u': b['u'],
                      'sigma': c.sigma(res.theta) if c.c > 1 else None, 'subject': inf['subject'] or None})
    return preds, coefs


def _zu_rows(m, idx=None):
    """Z u for the design's own rows (every row of the frame, Freq 0 too)."""
    out = np.zeros(len(m.d.df))
    for b in m.res.blups():
        c = b['comp']
        codes, vals = c.codes0, c.vals0
        ok = codes >= 0
        out[ok] += np.einsum('ij,ij->i', b['u'][codes[ok]], vals[ok])
    return out


def _at_edge(m):
    """Whether V, the covariance of the rows, is all but singular at the fit:
    its smallest eigenvalue (from the largest of V^-1, by a few steps of the
    power method) below a millionth of the residual variance where a variance
    component is below zero, and where a correlation within the subjects is
    all but 1, below what the arithmetic still gives a few digits at."""
    least = 1e6 if m.rs.kind == 'un' or any(p.tr == 'free' and v < 0 for p, v in zip(m.pars, m.res.theta)) else 1e7 if m.rs.kind in _R_UNEQ else 1e10
    own, E = m.res.at[:2]
    var = [float(m.res.theta[k]) for k, p in enumerate(m.pars) if p.side == 'R' and p.kind == 'var'] or [float(np.median(m.rs.winv))]
    B = np.random.default_rng(1).standard_normal((m.eng.n, 3))
    for _ in range(4):
        B = own.apply_vinv(E, B / np.linalg.norm(B, axis=0))
    return float(np.max(np.linalg.norm(B, axis=0))) * max(var) > least


def _notes(m, method):
    res = m.res
    out = list(m.notes)
    if method == 'kr':
        out.append('The fixed effects\' standard errors and tests use the Kenward-Roger adjusted covariance, and their denominator degrees of '
                   'freedom Kenward and Roger\'s (the first-order approximation, as JMP and SAS\'s DDFM=KENWARDROGER(FIRSTORDER)).')
    else:
        out.append('The fixed effects\' standard errors are the model-based ones, (X\'V⁻¹X)⁻¹; their denominator degrees of freedom are '
                   'Satterthwaite\'s (Fai and Cornelius\'s for several), as SAS\'s DDFM=SATTERTHWAITE.')
    bnd = [m.pars[k].label for k in res.boundary if m.pars[k].tr == 'nonneg']
    if bnd:
        out.append(f'{", ".join(bnd)}: the estimate is on the boundary, 0 (Unbounded Variance Components is off). The standard errors, '
                   'intervals and degrees of freedom treat it as a known zero; with the option on, its REML estimate may be below zero.')
    lost = [m.pars[k] for k in _uncorrelated(m.eng, res.theta)]
    apart = ('times', 'time') if m.rs.serial else ('places', 'distance')
    if lost and lost[0].power:
        out.append(f'{lost[0].label}: the estimate is 0{", the least it can be" if not m.rs.both else ""}: the data show no correlation of rows at different {apart[0]} beside the rest of the model. The '
                   'standard errors, intervals and degrees of freedom treat it as known' + (', and the nugget is a part of the residual.' if len(lost) > 1 else '.'))
    elif lost:
        out.append(f'{lost[0].label}: the range is so short that rows at different places are not correlated, which any shorter one says as well: '
                   'the data show no spatial correlation beside the rest of the model. It is no parameter then and has no standard error'
                   + (', nor has the nugget, which is a part of the residual.' if len(lost) > 1 else '.'))
    elif any(p.kind == 'nugget' and v <= 0 for p, v in zip(m.pars, res.theta)):
        out.append('Nugget: the estimate is 0, the least it can be: rows at one place would not differ. The standard errors, intervals and degrees of '
                   'freedom treat it as a known zero.')
    if m.rs.by_range and not lost and m.pars[m.rs.range_at].power and abs(res.said[m.rs.range_at]) < 1e-6:
        out.append(f'{m.pars[m.rs.range_at].label}: the correlation of rows one unit of {" and ".join(m.rdesc["repeated"])} apart is all but 0: it falls to 1/e (0.368) over a {apart[1]} of '
                   f'{abs(res.theta[m.rs.range_at]):.4g}. In a smaller unit the estimate says more; the rest of the report is the same in any.')
    neg = [m.pars[k].label for k in range(len(m.pars)) if m.pars[k].tr == 'free' and m.res.theta[k] < 0]
    if neg:
        out.append(f'{", ".join(neg)}: the estimate is negative. With Unbounded Variance Components (JMP\'s default) a variance component may '
                   'be below zero as long as the covariance of the rows stays positive definite: a negative covariance within its levels.')
    for i in res.singular:
        c = m.comps[i]
        out.append(f'{m.ginfo[i]["label"]}: the covariance matrix of the coefficients {", ".join(m.pars[k].label[4:-1] for k, (a, b) in zip(c.pidx, _vech(c.c)) if a == b)} is singular at the estimates: '
                   + ('they are perfectly correlated, or one of them does not vary.' if np.any(res.theta[c.pidx]) else 'all of it is 0, so that they do not vary at all.') +
                   ' The standard errors, intervals and degrees of freedom treat that as known. '
                   'The data hold too little on so many covariance parameters: a model with fewer (without the slopes, or with one variance component for each) may do as well.')
    if _at_edge(m):
        out.append('The likelihood is highest at the very edge of where the covariance of the rows is positive definite: it is all but singular at '
                   'these estimates. The standard errors, tests and degrees of freedom mean little there: turn Unbounded Variance Components off.' if neg else
                   'The covariance of the rows is all but singular at these estimates: the correlations within a subject are all but 1. The standard '
                   'errors, tests and degrees of freedom hold few digits there, if any: try another structure.')
    own = {tuple(inf['cats']) for c, inf in zip(m.comps, m.ginfo) if c.coefs == ['Intercept']}
    for c, inf in zip(m.comps, m.ginfo):
        if c.c == 1 and c.coefs != ['Intercept'] and tuple(inf['cats']) in own:
            v = c.vals[:, 0]
            far = abs(float(v.mean())) / float(v.std()) if np.ptp(v) > 0 else 0.0
            if far > 10:
                what = c.coefs[0]
                out.append(f'{inf["label"]}: these slopes have no covariance with the intercepts of the same levels, and what such a model says depends on where {what} '
                           f'is zero, here {far:.0f} times its spread from its mean. Nest them as random coefficients (Attributes > Nest Random Coefficients), '
                           f'or use a column with the mean subtracted.')
    if not res.converged:
        sc = _score_test(m)
        out.append(f'The REML fit did not converge (the relative gradient did not reach 1e-10). Convergence score test: '
                   f'ChiSquare {sc["stat"]:.4g} on {sc["df"]} DF, p = {sc["p"]:.4g}' + ('; not significant, so the final estimates may be '
                   'used with caution.' if sc['p'] > 0.05 else '; significant: the estimates are not at the maximum.'))
    if m.glmm and not m.glmm_conv:
        out.append('The pseudo-likelihood iterations did not settle within 100 steps: the estimates are the last ones.')
    return out


def _score_test(m):
    """JMP's convergence score test: g' I^-1 g at the final iterate, the
    observed information, chi-square with as many DF as unbounded
    parameters."""
    f = m.res.free
    if not f:
        return {'stat': 0.0, 'df': 0, 'p': 1.0}
    eng, E, _W, H = m.res.at
    eng.derive(E, 1)
    g, H = E['score'][f], H[np.ix_(f, f)]
    try:
        s = float(g @ np.linalg.solve(H, g))
    except np.linalg.LinAlgError:
        s = float(g @ np.linalg.pinv(H) @ g)
    return {'stat': s, 'df': len(f), 'p': float(stats.chi2.sf(max(s, 0.0), len(f)))}


@api('fitmodel.mixed')
def mixed(table, y, effects=(), rows=None, weight=None, freq=None, no_intercept=False, alpha=0.05, center=True, mixed=None, table_name='data',
          progress=None):
    """The mixed model's report. progress: a tag (letters, digits, - and _)
    for the fit's 'smui:progress reml:<tag> <iteration> 250 <-2LL>' lines
    (and remlinfo, the information's evaluations; rspl, a GLMM's
    pseudo-likelihood iterations): the page shows its own report's."""
    global _TAG
    old = _TAG
    _TAG = re.sub(r'[^A-Za-z0-9_-]', '', str(progress or ''))[:40]
    try:
        spec = _mx_spec(y=y, effects=effects, weight=weight, freq=freq, no_intercept=no_intercept, center=center, mixed=mixed)
        m = _mixed_model(table, rows, spec)
        return _report(m, alpha, table, rows, table_name)
    finally:
        _TAG = old


def _said(m, theta):
    """Covariance parameters as the reports give them (_Par.said; the power
    of a correlation that is not there: 0)."""
    lost = _uncorrelated(m.eng, theta)
    return [0.0 if p.power and k in lost else p.said(v) for k, (p, v) in enumerate(zip(m.pars, theta))]


def _spatial_infinite(m):
    """A spatial range beyond the data: the fitted correlation at the
    largest distance within a block still 0.98 or more (the range some fifty
    times the largest distance), where the semivariogram rises in a straight line (or a parabola, the
    Gaussian's) over every distance there is. The maximum is then at an
    infinite range with an infinite sill: their ratio is what the data
    determine, not either. None, or {range, dmax, corr, parameter}."""
    rs = m.rs
    if rs.kind not in ('sp', 'spn'):
        return None
    eng = m.eng
    dmax = 0.0
    for g in eng.gr:
        dist = g.get('dist')
        if dist is not None and dist.size:
            dmax = max(dmax, float(np.max(np.where(g['same'], dist, 0.0))))
    if dmax <= 0:
        return None
    k = rs.range_at
    rho = float(m.res.theta[k])
    corr = float(rs._spatial(np.array([dmax]), rho, False)[0][0])
    if not corr >= 0.98:
        return None
    return {'range': rho, 'dmax': dmax, 'corr': corr, 'parameter': m.pars[k].label, 'sptype': rs.sptype}


def _report(m, alpha, table, rows, table_name):
    method = m.opts['ddfm']
    res, d = m.res, m.d
    fs = _fit_stats(m)
    vcrows, allsum = _covparm_rows(m, alpha)
    preds, coefs = _blup_rows(m, alpha)
    X0 = m.X0
    marg = X0 @ res.beta
    cond = marg + _zu_rows(m)
    if m.glmm:
        inv = _LINKS[m.glmm['link']][1]
        actual = d.df[d.y_alias].to_numpy(float) if not isinstance(d.df[d.y_alias].dtype, pd.CategoricalDtype) else None
        ev0, nt0, _t = _glmm_response(m.tid, m.spec['y'], d, m.glmm, d.df.index)
        actual = ev0 / nt0
        diag = {'rows': [int(i) for i in d.df.index], 'actual': actual, 'predicted': inv(cond), 'marginal': inv(marg),
                'residual': actual - inv(cond), 'marg_resid': actual - inv(marg), 'linpred': cond, 'marg_linpred': marg}
    else:
        actual = d.df[d.y_alias].to_numpy(float)
        diag = {'rows': [int(i) for i in d.df.index], 'actual': actual, 'predicted': cond, 'marginal': marg, 'residual': actual - cond,
                'marg_resid': actual - marg}
    rm = _rmatrix(m)
    out = {
        'fit': {**fs, 'n': fs['sumfreq'], 'converged': bool(res.converged), 'iterations': res.iters, 'method': 'REML',
                'ddfm': method, 'unbounded': m.opts['unbounded'], 'glmm': m.glmm},
        'summary': _summary_of_fit(m) if not m.glmm else None,
        'varcomp': vcrows, 'vc_only': _vc_only(m), 'allsum': allsum,
        'repeated': _repeated_rows(m, alpha), 'structure': {k: v for k, v in m.rdesc.items() if k in ('kind', 'label', 'repeated', 'subject', 'sptype', 'units')},
        'rmatrix': rm,
        'estimates': _fixed_rows(m, alpha, method), 'tests': _test_rows(m, method),
        'blups': preds, 'coefs': coefs,
        'history': [{'iter': i, 'm2ll': v, 'params': _said(m, th)} for i, v, th in res.hist],
        'param_names': [p.label for p in m.pars],
        'factors': _factors(d), 'key': m.key, 'alpha': alpha, 'notes': _notes(m, method),
        'diag': diag, 'score': _score_test(m) if not res.converged else None, 'spatial_inf': _spatial_infinite(m),
        'lsm_effects': [e['label'] for e in d.effects if all(d.alias[c] in d.categorical for c in e['cols'])],
        'covfixed': {'names': [_tlabel(d, m.fe_names[j]) for j in m.order], 'cov': _cov_fixed(m, method)},
        'covparms': {'names': [p.label for p in m.pars], 'cov': res.said_cov},
        'random_effects': [inf['label'] for inf in m.ginfo],
    }
    out['code'] = _mixed_code(m, table, table_name, rows, alpha)
    out['plot_code'] = _mixed_plots(m, table, rows, table_name, None)
    if m.glmm:
        out['fit']['gen_chisq'] = float(res.E['rVr'])
        out['fit']['gen_chisq_df'] = float(res.E['rVr']) / max(len(m.rep) - m.X.shape[1], 1)
        out['fit']['glmm_iter'] = m.glmm_iter
    return out


# ---------------------------------------------------------------------------
# the code under the reports: the same REML, dense, in plain numpy
# ---------------------------------------------------------------------------

def _coords_code(cols, units):
    units = [units.get(c, 1) for c in cols]
    return f'd[{J(list(cols))}].to_numpy(float)' + (f' / {J(units) if len(set(units)) > 1 else units[0]}' if max(units) > 1 else '')


def _said_units(apart, before=','):
    """What the code says of coordinates that are dates."""
    words = {'day': 'days', 'h': 'hours', 'min': 'minutes', 's': 'seconds'}
    return f'{before} ' + ', '.join(f'{one_line(c)} in {words[_APART[u]]}' for c, u in apart.items()) if apart else ''


def _code_R(m):
    """The lines that define R(th) (the residual covariance over the rows,
    th the structure's own parameters) and which parameters are variances,
    correlations, ranges."""
    rs = m.rs
    kind = rs.kind
    L = []
    rd = m.rdesc
    if kind == 'residual':
        if rs.fixed_scale is not None:
            L.append('def R(th):   # the pseudo-data\'s residual covariance, the scale fixed at 1')
            L.append('    return np.diag(winv)')
        else:
            L.append('def R(th):   # the residual variance (divided by the weights)')
            L.append('    return th[0] * np.diag(winv)')
        return L
    subj = rd.get('subject') or []
    if subj:
        L.append(f'sub = codes({J(subj)})   # the subjects: R is block diagonal over them')
    else:
        L.append('sub = np.zeros(n, dtype=int)   # no subject: one block of every row')
    L.append('same = sub[:, None] == sub[None, :]')
    L.append('sw = np.sqrt(np.outer(winv, winv))')
    if kind in ('sp', 'spn'):
        L.append(f'xy = {_coords_code(rd["repeated"], rd["apart"])}   # the coordinates' + _said_units(rd['apart']))
        L.append('dist = np.sqrt(((xy[:, None, :] - xy[None, :, :]) ** 2).sum(-1))')
        f = {'pow': 'np.exp(-dist / th[0])', 'exp': 'np.exp(-dist / rho)', 'gau': 'np.exp(-(dist / rho) ** 2)',
             'sph': 'np.where(dist < rho, 1 - 1.5 * dist / rho + 0.5 * (dist / rho) ** 3, 0.0)'}[rs.sptype]
        rest = (', nugget' if kind == 'spn' else '') + ', residual]'
        if rs.sptype == 'pow':
            L.append(f'def R(th):   # spatial power, rho ** dist, by the distance over which it falls to 1/e: th = [-1 / log(rho){rest}')
        else:
            L.append(f'def R(th):   # spatial {_SP_LABEL[rs.sptype].lower()}: th = [range{rest}')
            L.append('    rho = th[0]')
        L.append(f'    F = {f}')
        if kind == 'spn':
            L.append('    F = F + th[1] * np.eye(n)   # the nugget, scaled by the residual')
        L.append('    return th[-1] * np.where(same, F, 0.0) * sw')
        return L
    rname = rd['repeated'][0]
    a = m.d.alias[rname]
    if a in m.d.categorical:
        L.append(f'lev = d[{J(rname)}].cat.codes.to_numpy()   # the Repeated column\'s level of each row')
    else:
        L.append(f'lev = np.unique(d[{J(rname)}].to_numpy(float), return_inverse=True)[1].ravel()   # the Repeated values, in order')
    L.append(f'J = {rs.J}')
    uneq = kind in _R_UNEQ
    if kind in ('ar1', 'arh'):
        unit = rd['apart'].get(rname)
        L.append('tt = ' + ('lev.astype(float)' if a in m.d.categorical else f'd[{J(rname)}].to_numpy(float)' + (f' / {unit}' if unit else '')) + _said_units(rd['apart'], '   #'))
        rounded = rs.serial['whole'] and not np.array_equal(rs.t, np.rint(rs.t))
        L.append('dist = np.rint(np.abs(tt[:, None] - tt[None, :]))   # (whole numbers, but for rounding)' if rounded else 'dist = np.abs(tt[:, None] - tt[None, :])')
    L.append('eye = np.eye(n, dtype=bool)')
    if kind == 'uneqvar':
        L += ['def R(th):   # a variance for each level of the Repeated column', '    return np.diag(th[lev] * winv)']
        return L
    if kind == 'un':
        L += ['iu = [(i, j) for i in range(J) for j in range(i + 1)]   # the order of the covariances',
              'def R(th):   # unstructured: a covariance for each pair of levels',
              '    S = np.zeros((J, J))',
              '    for t, (i, j) in zip(th, iu): S[i, j] = S[j, i] = t',
              '    return np.where(same, S[lev][:, lev], 0.0) * sw']
        return L
    ar1 = 'th[k] ** dist' if not rs.by_range else 'np.exp(-dist / th[k])' if not rs.both else 'np.sign(th[k]) ** dist * np.exp(-dist / abs(th[k]))'
    corr = {'cs': 'np.where(eye, 1.0, th[k])', 'csh': 'np.where(eye, 1.0, th[k])', 'ar1': ar1, 'arh': ar1,
            'toep': 'np.where(eye | (lag == 0), 1.0, np.r_[1.0, th[k:k + J - 1]][lag])',
            'toeph': 'np.where(eye | (lag == 0), 1.0, np.r_[1.0, th[k:k + J - 1]][lag])',
            'ante': 'ante(th[k:k + J - 1])', 'antevar': 'ante(th[k:k + J - 1])'}[kind]
    if kind in ('toep', 'toeph'):
        L.append('lag = np.abs(lev[:, None] - lev[None, :])')
    if kind in ('ante', 'antevar'):
        L += ['lo, hi = np.minimum(lev[:, None], lev[None, :]), np.maximum(lev[:, None], lev[None, :])',
              'def ante(r):   # the product of the adjacent correlations between the two levels',
              '    c = np.r_[1.0, np.cumprod(r)]',
              '    return np.where(lo == hi, 1.0, c[hi] / np.where(c[lo] == 0, 1e-300, c[lo]))']
    if rs.by_range:
        L.append('# rho ** dist by the distance r over which it falls to 1/e, rho = ' + ('exp(-1 / r), or below 0 -exp(1 / r)' if rs.both else 'exp(-1 / r)'))
    what = 'r' if rs.by_range else 'the correlations'
    if uneq:
        L += [f'def R(th):   # {_R_LABEL[kind]}: th = [a variance for each level, {what}]',
              '    k = J',
              '    s = np.sqrt(np.maximum(th[:J], 0))[lev]',
              f'    C = {corr}',
              '    return np.where(same, C, 0.0) * np.outer(s, s) * sw']
    else:
        L += [f'def R(th):   # {_R_LABEL[kind]}: th = [{what}, the variance]',
              '    k = 0',
              f'    C = {corr}',
              '    return th[-1] * np.where(same, C, 0.0) * sw']
    return L


_OWN_CODE = [
    '# columns this far from zero beside their spread are fitted without their parts on the ones before them: the terms of their covariances would cancel',
    'def own(A):   # U, unit upper triangular: the columns of A U span what those of A do',
    '    R = np.linalg.qr(np.asarray(A, float), mode="r"); return np.linalg.solve(R, np.diag(np.diag(R)))',
]


def _code_own(m):
    """Which columns the shown code takes without their parts on those before
    them (the report's engine always does): whether the fixed effects', and
    the places of the random effects with several coefficients whose
    columns' are. Those that lie more than some hundred times their spread
    from zero (a year, a date): the products go up to the fourth power of
    it."""
    if not hasattr(m, 'code_own'):
        far = lambda A: models.own_units(A, 100, math.inf) is not None       # noqa: E731
        m.code_own = far(m.X), [i for i, c in enumerate(m.comps) if c.c > 1 and far(c.vals)]
    return m.code_own


def _code_theta(m, both):
    """Covariance parameters, given as (theta, the same in the engine's own
    coordinates), as the shown code's are (_code_own)."""
    th, own = np.array(both[0], dtype=float), {k for i in _code_own(m)[1] for k in m.comps[i].pidx}
    for k in own:
        th[k] = both[1][k]
    return th


def _near_estimates(m, th0):
    """The covariance parameters of a structure by a range to six digits, from
    where the shown code's search finds the report's maximum of the several
    that its likelihood can have (three digits are not enough for a range so
    short that it hardly matters); None for another structure. (th0: the
    starting values, which give a range on its way to 0 a size.)"""
    if not m.rs.by_range:
        return None
    out = []
    for v, v0, p in zip(_code_theta(m, _at(m.res)), th0, m.pars):
        v = float(f'{v:.6g}')
        out.append(math.copysign(max(abs(v), 1e-12 * abs(float(v0))), v) if p.kind == 'range' else v)
    return out if _code_starts(m, out) else None


def _code_starts(m, th):
    """Whether V is positive definite at these parameters of the shown code."""
    full = np.array(th, dtype=float)
    own, B, _Bi = m.eng.own()
    mine = {k for i in _code_own(m)[1] for k in m.comps[i].pidx}
    if B is not None:
        # (some effects of the code are in the engine's own coordinates, the others in the model's)
        full = np.array([full[k] if k in mine else 0.0 for k in range(len(full))]) @ B.T + np.array([0.0 if k in mine else full[k] for k in range(len(full))])
    return m.eng.evaluate(full, 0) is not None


def _mixed_fit_code(m, table, table_name, rows, imports=(), full=False, alpha=0.05, tables=True, refit=False):
    """Runnable code that fits the model as the report does: the design, V
    as a function of the covariance parameters, REML by Fisher scoring with
    step halving (V kept positive definite), the fixed effects and the
    BLUPs. full: also the Kenward-Roger (or Satterthwaite) tables. refit: for
    other responses too (Simulate's), which may have a correlation where this
    one has none, or none where it has.
    Where _code_own says so the fit is that of X T (beta, PhiA and ddf are of
    these columns: a row l of the model's parameters is l @ T for them), and
    th and Zs are of the random effects' own columns (B @ th: the report's
    parameters)."""
    d, rs, opts = m.d, m.rs, m.opts
    own_x, own_z = _code_own(m)
    spec = m.spec
    ycols = list(spec['y'][:2]) if m.glmm and m.glmm['dist'] == 'binomial' and len(spec['y']) > 1 else []
    extra = [c for c in [spec['weight'], spec['freq']] + ycols if c]
    head = _code_frame(d, table, table_name, rows, extra + list(opts['repeated']) + list(opts['subject']),
                       ['import patsy', 'from scipy import stats', *imports])
    L = list(head)
    L.append(f'Xd = patsy.dmatrix({J(_mx_formula(d, lhs=False))}, d)   # the fixed effects, coded as the report codes them')
    if spec['freq']:
        L.append(f'rows = np.repeat(np.arange(len(d)), np.floor(d[{J(spec["freq"])}].to_numpy(float) + 1e-9).astype(int))   # Freq: each row that many times')
        L.append('d = d.iloc[rows]; X = np.asarray(Xd, dtype=float)[rows]')
    else:
        L.append('X = np.asarray(Xd, dtype=float)')
    if own_x or own_z:
        L += _OWN_CODE
    if own_x:
        L.append('T = own(X); X = X @ T   # the fixed effects\' (a row l of the model\'s parameters is l @ T for these)')
    g = m.glmm
    if g:
        if g['dist'] == 'binomial' and len(spec['y']) > 1:
            L.append(f'ev, nt = d[{J(spec["y"][0])}].to_numpy(float), d[{J(spec["y"][1])}].to_numpy(float)   # events and trials')
        elif g['dist'] == 'binomial':
            yc = spec['y'][0]
            if d.y_alias in d.levels:
                L.append(f'ev = (d[{J(yc)}] == {_pylit(m.target)}).to_numpy(float); nt = np.ones(len(ev))   # the event: {one_line(m.target)}')
            else:
                L.append(f'ev = d[{J(yc)}].to_numpy(float); nt = np.ones(len(ev))')
        else:
            L.append(f'ev = d[{J(spec["y"][0])}].to_numpy(float); nt = np.ones(len(ev))   # the counts')
        L.append('y = ev / nt')
    else:
        L.append(f'y = d[{J(spec["y"][0])}].to_numpy(float)')
    yc = 'yc' if m.eng.y0 else 'y'
    if m.eng.y0:
        L.append('yc = y - y.mean()   # a response this far from zero beside its spread is fitted without its mean, which the intercept gets back')
    L.append(f'winv = 1 / d[{J(spec["weight"])}].to_numpy(float)   # R = residual variance / weight' if spec['weight'] else 'winv = np.ones(len(y))')
    L += ['n, p = X.shape',
          'def codes(cols):   # each row\'s level of the combination of cols, in the table\'s level order',
          '    c = np.column_stack([d[k].cat.codes.to_numpy() for k in cols])',
          '    return np.unique(c, axis=0, return_inverse=True)[1].ravel()',
          'def indicators(k):',
          '    return (k[:, None] == np.arange(k.max() + 1)[None, :]).astype(float)',
          '# the G side: V = sum of th[k] * VG[k] over the random effects\' covariance parameters, plus R',
          'VG, Zs = [], []' + (', {}   # (Us: a random effect\'s coefficients are U times those of its own columns)' if own_z else '')]
    if own_z:
        L[-1] = L[-1].replace('VG, Zs =', 'VG, Zs, Us =')
    for at, (c, inf) in enumerate(zip(m.comps, m.ginfo)):
        cats = inf['cats']
        L.append(f'Z = indicators(codes({J(cats)}))   # {one_line(inf["label"])}: its levels')
        zs = []
        far = at in own_z
        for a, cname in enumerate(c.coefs):
            if cname == 'Intercept':
                zs.append('np.ones(n)' if far else 'Z')
            else:
                nums = cname.split('*')
                zs.append(('' if far else 'Z * ') + ' * '.join(f'd[{J(nm)}].to_numpy(float)' + ('' if far else '[:, None]') + (f' / {d.unit[d.alias[nm]]}' if d.alias[nm] in d.unit else '') for nm in nums))
        if c.c == 1:
            L.append(f'Zs.append([{zs[0]}]); VG.append(Zs[-1][0] @ Zs[-1][0].T)')
        else:
            if far:
                L.append(f'z = np.column_stack([{", ".join(zs)}]); Us[{at}] = own(z); Zs.append([Z * v[:, None] for v in (z @ Us[{at}]).T])   # the coefficients {one_line(", ".join(c.coefs))}: an unstructured covariance per level')
            else:
                L.append(f'Zs.append([{", ".join(zs)}])   # the coefficients {one_line(", ".join(c.coefs))}: an unstructured covariance per level')
            L.append(f'for i, j in [(i, j) for i in range({c.c}) for j in range(i + 1)]:')
            L.append('    VG.append(Zs[-1][i] @ Zs[-1][j].T + (Zs[-1][j] @ Zs[-1][i].T if i != j else 0))')
    nG = sum(len(c.pidx) for c in m.comps)
    L += _code_R(m)
    names = [p.label for p in m.pars]
    L.append(f'names = {J(names)}   # the covariance parameters')
    L.append(f'nG = {nG}')
    L += ['def V(th):',
          '    return sum((t * D for t, D in zip(th[:nG], VG)), np.zeros((n, n))) + R(th[nG:])',
          *_steps_code(m),
          'def dV(th):   # the derivatives of V (the R side numerically, from four points)',
          '    out = list(VG)',
          '    for k in range(nG, len(th)):',
          '        h = steps(th)[k]; at = [R((th + s * h * np.eye(len(th))[k])[nG:]) for s in (-2, -1, 1, 2)]',
          '        out.append((at[0] - 8 * at[1] + 8 * at[2] - at[3]) / (12 * h))',
          '    return out']
    ok = []
    for k, p in enumerate(m.pars):
        if p.kind == 'var' and (p.side == 'R' or p.tr == 'log'):
            ok.append(f'th[{k}] > 0')
        elif p.kind == 'var' and p.tr == 'nonneg':
            ok.append(f'th[{k}] >= 0')
        elif p.kind == 'corr':
            ok.append(f'-1 < th[{k}] < 1')
        elif p.kind == 'range':
            ok.append(f'th[{k}] {"!=" if rs.both else ">"} 0')
        elif p.kind == 'nugget':
            ok.append(f'th[{k}] >= 0')
    if any(c.c > 1 for c in m.comps):
        L += ['def unvech(v, c):', '    S = np.zeros((c, c))', '    for t, (i, j) in zip(v, [(i, j) for i in range(c) for j in range(i + 1)]): S[i, j] = S[j, i] = t',
              '    return S']
    if own_z:
        L.append(f'B = np.eye({len(m.pars)})   # B @ th: the report\'s covariance parameters, S = U S_own U\' for the random effects in columns of their own')
        for i in own_z:
            c = m.comps[i]
            k0, k1 = c.pidx[0], c.pidx[0] + len(c.pidx)
            L.append(f'B[{k0}:{k1}, {k0}:{k1}] = np.column_stack([(Us[{i}] @ unvech(v, {c.c}) @ Us[{i}].T)[np.tril_indices({c.c})] for v in np.eye({k1 - k0})])')
    if _power(m):
        k = rs.range_at
        rho = '0   # (no correlation)' if k in _uncorrelated(m.eng, m.res.theta) and not refit else f'np.sign(th[{k}]) * np.exp(-1 / abs(th[{k}]))' if rs.both else f'np.exp(-1 / th[{k}])'
        L += [f'def said(th):   # the report\'s covariance parameters: {one_line(m.pars[k].label)} is rho, the correlation by the unit of distance',
              f'    out = {"B @ th" if own_z else "th.copy()"}; out[{k}] = {rho}',
              '    return out']
    L += ['def valid(th):   # the parameters\' own ranges (V positive definite is checked by the Cholesky factor)',
          f'    return {" and ".join(ok) if ok else "True"}',
          'def reml(th):   # -2 REML log-likelihood and what goes with it; None where V is not positive definite',
          '    if not valid(th): return None',
          '    V_ = V(th)',
          '    try: Lc = np.linalg.cholesky(V_)',
          '    except np.linalg.LinAlgError: return None',
          '    Q, Rx = np.linalg.qr(np.linalg.solve(Lc, X)); Ri = np.linalg.inv(Rx)   # generalized least squares: V^-1/2 X = Q Rx',
          f'    b = Ri @ (Q.T @ np.linalg.solve(Lc, {yc})); r = {yc} - X @ b; H_ = np.linalg.solve(Lc.T, Q)',
          '    Vi = np.linalg.inv(V_); logdet = 2 * np.sum(np.log(np.diag(Lc)))',
          '    val = (n - p) * np.log(2 * np.pi) + logdet + 2 * np.sum(np.log(np.abs(np.diag(Rx)))) + r @ Vi @ r',
          '    return {"m2": val, "Vi": Vi, "C": Ri @ Ri.T, "b": b, "r": r, "P": Vi - H_ @ H_.T, "logdet": logdet}',
          'def score(th, f):',
          '    Py = f["Vi"] @ f["r"]   # P y',
          '    return np.array([-0.5 * np.trace(f["P"] @ D) + 0.5 * Py @ D @ Py for D in dV(th)])']
    # starting values, as the report's (its search kept the start that reached the highest likelihood)
    th0 = _code_theta(m, getattr(m.res, 'start', None) or _start(m.eng, m.pars, m.y, m.X, m.rs.winv))
    near = _near_estimates(m, th0)
    gone = _uncorrelated(m.eng, m.res.theta)
    lost = 'k in lost(th)' if refit and rs.by_range else 'k in lost' if gone else ''
    if near is not None:
        th0 = [v if p.kind == 'range' else v0 for v, v0, p in zip(near, th0, m.pars)]        # (the size of its steps too)
    L.append(f'th = start = np.array({J([float(v) for v in th0])})   # starting values: the least squares residual variance, a quarter of it per variance component')
    if near is not None:
        L.append(f'th = np.array({J(near)})   # the report\'s estimates, to six digits: the likelihood of {"a spatial structure" if not rs.serial else "such a correlation"} can have several maxima, one as high as the next')
    if lost == 'k in lost(th)':
        L += [f'def lost(th):   # what is no parameter where no rows at different {"places" if not rs.serial else "times"} are correlated',
              f'    V_ = R(th[nG:]); return {J(_range_only(m.eng))} if np.max(np.abs(V_[same & (dist > 0)]), initial=0) <= 1e-9 * np.max(np.diag(V_)) else []']
    elif gone:
        L.append(f'lost = {J(gone)}   # no {"parameters" if len(gone) > 1 else "parameter"}: with a range this short no rows at different {"places" if not rs.serial else "times"} are correlated, which any shorter one says as well{", and the nugget is a part of the residual" if len(gone) > 1 else ""}')
    bounded = [k for k, p in enumerate(m.pars) if p.tr == 'nonneg' or p.kind == 'nugget']
    held = (['variance components' if any(m.pars[k].tr == 'nonneg' for k in bounded) else ''] + ['the nugget' if any(m.pars[k].kind == 'nugget' for k in bounded) else ''])
    L.append(f'bounded = {J(bounded)}   # held at or above zero: {" and ".join(w for w in held if w)}{" (Unbounded Variance Components off)" if held[0] else ""}' if bounded
             else 'bounded = []   # Unbounded Variance Components: any values that keep V positive definite')
    if g:
        L += _scoring_code(m, lost, call=False)
        L += _glmm_loop_code(g)
    else:
        L += _scoring_code(m, lost)
    L += [f'beta, Phi = f["b"]{f" + y.mean() * (np.arange(p) == {m.eng.one})" if m.eng.y0 else ""}, f["C"]', 'print("-2 Residual Log Likelihood", f["m2"])']
    # BLUPs
    L += ['# the random effects\' predictions (BLUPs): G Z\'V^-1 (y - X b)', 'e = f["Vi"] @ f["r"]', 'k, blups = 0, []']
    for c in m.comps:
        if c.c == 1:
            L.append('blups.append(th[k] * (Zs[len(blups)][0].T @ e)); k += 1')
        else:
            L.append(f'S = unvech(th[k:k + {len(c.pidx)}], {c.c}); Zc = Zs[len(blups)]')
            L.append(f'blups.append(np.column_stack([sum(S[a, b_] * (Zc[b_].T @ e) for b_ in range({c.c})) for a in range({c.c})])); k += {len(c.pidx)}')
    if full:
        L += _kr_code(m, alpha, lost, tables)
    raw = 'blups' if not own_z else '[u @ Us[i].T if i in Us else u for i, u in enumerate(blups)]' if len(own_z) < len(m.comps) else '[u @ Us[i].T for i, u in enumerate(blups)]'
    fit_line = (f'fit = SimpleNamespace(llf=-f["m2"] / 2, params={_code_said(m)}, fe_params={"T @ beta" if own_x else "beta"}, blups={raw})   # the fit, as a results object'
                + (', in the report\'s parameters' if own_x or own_z or _power(m) else ''))
    L.insert(1, 'from types import SimpleNamespace')
    L.append(fit_line)
    return L


def _steps_code(m):
    """The lines of steps, the shown code's steps for derivatives by differences:
    _Engine.steps, but for the standard error, which its place of use adds."""
    ar1 = [k for k, p in enumerate(m.pars) if p.kind == 'corr' and m.rs.serial]
    part = 1e-5 if m.rs.sptype == 'sph' and m.rs.kind in ('sp', 'spn') else 1e-3
    return [f'def steps(th):   # a step for each parameter: {part:g} of its size' + (', or of the distance of AR(1)\'s correlation from 1' if ar1 else ' (the distances of a spherical correlation end at its range)' if part < 1e-3 else ''),
            '    h = np.maximum(abs(th), 0.01 * abs(start))' + (f'; h[{ar1[0]}] = {"" if m.pars[ar1[0]].gap == 1 else f"{1 / m.pars[ar1[0]].gap:.3g} * "}max(1 - abs(th[{ar1[0]}]), 1e-6)' if ar1 else ''),
            f'    return {part:g} * np.where(h > 0, h, 1)']


def _power(m):
    """Whether a correlation of the model goes by a range where the reports give
    its value by the unit of distance (_Par.power)."""
    return m.rs.by_range and m.pars[m.rs.range_at].power


def _code_said(m):
    """The report's covariance parameters in the shown code, from its th."""
    return 'said(th)' if _power(m) else 'B @ th' if _code_own(m)[1] else 'th'


def _blocks(m):
    """Where the parameters have a covariance matrix of random coefficients, and
    its size: [[the first, c]]."""
    return [[c.pidx[0], c.c] for c in m.comps if c.c > 1]


def _scoring_code(m, lost, call=True):
    """The lines of fit_reml, the code's search. The covariance matrix of random
    coefficients, and a spatial range, may end at the edge of what they can be
    (a correlation of 1, no correlation at any distance), where steps in the
    parameters themselves stop short: those go by the elements of the matrix'
    Cholesky factor and by logarithms, as the engine's do (_Trans). lost: the
    code's test of a k that is no parameter (_uncorrelated)."""
    blocks = _blocks(m)
    logs = [k for k, p in enumerate(m.pars) if p.kind == 'range']
    both = m.rs.both and bool(logs)
    L = []
    if blocks:
        L += [f'blocks = {J(blocks)}   # where th has a covariance matrix of random coefficients, and its size',
              'def places(k, c):   # its elements in th, and their rows and columns',
              '    return (np.arange(k, k + c * (c + 1) // 2), *np.tril_indices(c))']
    if blocks or logs:
        rng = 'a spatial range' if not m.rs.serial else 'AR(1)\'s r' + (', on its side of 0' if both else '')
        what = (['the Cholesky factor of a covariance matrix of random coefficients'] if blocks else []) + ([f'the logarithm of {rng}'] if logs else [])
        L += [*([f'logs = {J(logs)}   # ' + ('the spatial structure\'s range' if not m.rs.serial else 'AR(1)\'s r')] if logs else []),
              f'def factored(th):   # the parameters e in which the search goes, where none can leave its range: {" and ".join(what)}',
              '    e = th.copy()' + ('; e[logs] = np.log(np.abs(e[logs]))' if both else '; e[logs] = np.log(e[logs])' if logs else ''),
              *(['    for k, c in blocks:   # (a singular matrix has one too)',
                 '        at, i, j = places(k, c); d = np.sqrt(start[at[i == j]]); w, U = np.linalg.eigh(unvech(th[at], c) / np.outer(d, d))',
                 '        e[at] = (d[:, None] * np.linalg.qr((U * np.sqrt(np.maximum(w, 0))).T, mode="r").T)[i, j]'] if blocks else []),
              '    return e',
              'def turned(e):   # th for e, and its derivatives by e',
              '    th, J = e.copy(), np.eye(len(e))' + (f'; th[logs] = {"side * " if both else ""}np.exp(e[logs]); J[logs, logs] = th[logs]' if logs else ''),
              *(['    for k, c in blocks:   # S = A A\'',
                 '        at, i, j = places(k, c); A = np.zeros((c, c)); A[i, j] = e[at]; th[at] = (A @ A.T)[i, j]',
                 '        J[np.ix_(at, at)] = np.column_stack([(np.outer(u, v) + np.outer(v, u))[i, j] for u, v in zip(np.eye(c)[i], A.T[j])])'] if blocks else []),
              '    return th, J']
    if blocks:
        L += ['def bend(g):   # what the information in A has beside that in S = A A\': minus the score g times the second derivatives of S',
              '    K = np.zeros((len(g), len(g)))',
              '    for k, c in blocks:',
              '        at, i, j = places(k, c); K[np.ix_(at, at)] = -(unvech(g[at], c) * (1 + np.eye(c)))[np.ix_(i, i)] * np.equal.outer(j, j)',
              '    return K',
              'least = np.zeros(len(start))   # how near to 0 the diagonal of A goes in the search, so that it can come back',
              'for k, c in blocks:',
              '    at, i, j = places(k, c); least[at[i == j]] = 1e-7 * np.sqrt(start[at[i == j]])']
    turn, at = bool(blocks or logs), 'e' if blocks or logs else 'th'
    skip = ([lost] if lost else []) + (['k in logs and abs(g[k]) < 1e-12'] if logs else []) + (['abs(e[k]) < 1.01 * least[k] and K[k, k] >= 0'] if blocks else []) + ['k in bounded and th[k] <= 0 and g[k] <= 0']
    L += ['def fit_reml(th):   # Fisher scoring, near the maximum with the curvature that the changes of the score show (BFGS); each step halved until -2 log L falls (and V stays positive definite)',
          *(['    global side; side = np.sign(th[logs])'] if both else []),
          *([f'    e = factored(th); {"e = np.where(np.abs(e) < 1e3 * least, 1e3 * least, e); " if blocks else ""}th, J = turned(e)'] if turn else []),
          '    f = reml(th); rel, was = np.inf, None',
          '    for it in range(500):',
          f'        PD = [f["P"] @ Dk for Dk in dV(th)]; g = {"J.T @ " if turn else ""}score(th, f)',
          f'        I = {"J.T @ " if turn else ""}np.array([[0.5 * np.sum(a * b.T) for b in PD] for a in PD]){" @ J" if turn else ""}   # the expected information',
          *(['        K = bend(score(th, f))'] if blocks else []),
          f'        free = [k for k in range(len(th)) if not ({" or ".join(skip)})]']
    if blocks:
        L += ['        s = np.sqrt(np.diag(I) + np.abs(np.diag(K)))[free]; w, U = np.linalg.eigh((I + K)[np.ix_(free, free)] / np.outer(s, s))',
              '        if rel > 1 or was != free or w[0] < -1e-8: B = (U * np.maximum(np.abs(w), 1e-10)) @ U.T * np.outer(s, s)   # (a step climbs where the likelihood bends upward too)']
    else:
        L += ['        if rel > 1 or was != free: B = I[np.ix_(free, free)]']
    L += ['        else:',
          f'            d, dg = ({at} - last[0])[free], (last[1] - g)[free]; Bd = B @ d',
          '            if d @ dg > 0: B = B + np.outer(dg, dg) / (d @ dg) - np.outer(Bd, Bd) / (d @ Bd)',
          f'        last, was = ({at}, g), free; s = np.sqrt(np.diag(B)); step = np.zeros(len(th))   # (each in units of its own size)',
          '        step[free] = np.linalg.solve(B / np.outer(s, s) + 1e-12 * np.eye(len(free)), g[free] / s) / s; rel = g[free] @ step[free]',
          ('        if rel < 1e-14 and w[0] > -1e-8: break   # the relative gradient, at the top: converged' if blocks else
           '        if rel < 1e-14: break   # the relative gradient: converged'),
          *(['        step /= max(1, np.max(np.abs(step[logs])) / 5)'] if logs else []),
          '        t = 1.0',
          '        while t > 1e-10:',
          (f'            e2 = e + t * step; e2[bounded] = np.maximum(e2[bounded], 0); {"e2 = np.where(np.abs(e2) < least, least, e2); " if blocks else ""}th2, J2 = turned(e2)' if turn else
           '            th2 = th + t * step; th2[bounded] = np.maximum(th2[bounded], 0)'),
          '            f2 = reml(th2)',
          '            if f2 is not None and f2["m2"] <= f["m2"] + 1e-11 * abs(f["m2"]): break',
          '            t /= 2',
          '        if t <= 1e-10: break',
          '        e, th, J, f = e2, th2, J2, f2' if turn else '        th, f = th2, f2',
          *(['    th = turned(np.where(np.abs(e) > least, e, 0))[0]; return th, reml(th)   # (what is that near to 0 is 0)'] if blocks else ['    return th, f'])]
    if call:
        L.append('th, f = fit_reml(th)')
    return L


def _glmm_loop_code(g):
    link = g['link']
    lk = {'logit': ('np.log(mu / (1 - mu))', '1 / (1 + np.exp(-eta))', '1 / (mu * (1 - mu))'),
          'probit': ('stats.norm.ppf(mu)', 'stats.norm.cdf(eta)', '1 / stats.norm.pdf(stats.norm.ppf(mu))'),
          'cloglog': ('np.log(-np.log(1 - mu))', '1 - np.exp(-np.exp(eta))', '-1 / ((1 - mu) * np.log(1 - mu))'),
          'log': ('np.log(mu)', 'np.exp(eta)', '1 / mu')}[link]
    var = 'mu * (1 - mu) / nt' if g['dist'] == 'binomial' else 'mu'
    start = '(ev + 0.5) / (nt + 1)' if g['dist'] == 'binomial' else 'ev + 0.5'
    clip = 'np.clip(mu, 1e-10, 1 - 1e-10)' if g['dist'] == 'binomial' else 'np.maximum(mu, 1e-10)'
    L = [f'mu = {start}; base_winv = winv.copy(); prev = None',
         'for outer in range(100):   # RSPL: the linearized pseudo-response fitted by REML, then the linear predictor updated',
         f'    eta = {lk[0]}; deta = {lk[2]}',
         '    y = eta + (ev / nt - mu) * deta',
         f'    winv = base_winv * ({var}) * deta ** 2   # 1 / the pseudo-data\'s weights']
    L += ['    for s in (1, 0.1, 3, 0):   # from the last estimates, or part of them where V would not be positive definite with the new weights',
          '        t = th.copy(); t[:nG] *= s',
          '        if reml(t) is not None: break',
          '    th, f = fit_reml(t)']
    L += ['    e = f["Vi"] @ f["r"]; k = 0; eta = X @ f["b"]',
          '    for Zc_ in Zs:',
          '        c = len(Zc_); m_ = c * (c + 1) // 2',
          '        S = np.array([[th[k]]]) if c == 1 else unvech(th[k:k + m_], c)',
          '        u = np.column_stack([sum(S[a, b_] * (Zc_[b_].T @ e) for b_ in range(c)) for a in range(c)])',
          '        eta = eta + sum(Zc_[a] @ u[:, a] for a in range(c)); k += m_',
          f'    mu = {lk[1]}; mu = {clip}',
          '    cur = np.r_[f["b"], th]',
          '    if prev is not None and np.max(np.abs(cur - prev) / np.maximum(np.abs(prev), 1e-8)) < 1e-8: break',
          '    prev = cur']
    return L


def _all_may_be_0(m):
    """Whether every covariance parameter may be held at zero (a generalized
    model with bounded variance components): the degrees of freedom are then
    infinite, for which scipy's F has no p-value."""
    return all(p.tr == 'nonneg' for p in m.pars)


def _f_sf(m):
    """The p-value of an F in the code."""
    return 'stats.f.sf(F, q, dfd)' + (' if np.isfinite(dfd) else stats.chi2.sf(F * q, q)' if _all_may_be_0(m) else '')


def _kr_code(m, alpha, lost, tables=True):
    """The Kenward-Roger (first-order) or Satterthwaite tables, as code
    (tables=False: the covariance and the df function only; lost: as in
    _scoring_code)."""
    method = m.opts['ddfm']
    L = ['def inference(th, f):   # the covariance of the fixed effects and the df function at the fit',
         '    Vi, C, D = f["Vi"], f["C"], dV(th)',
         f'    free = [k for k in range(len(th)) if not ({f"{lost} or " if lost else ""}k in bounded and th[k] <= 0)]   # (what is held at 0 is a known zero)']
    if all(p.linear for p in m.pars):
        L += ['    # the covariance of the covariance parameters: the inverse of the observed information, y\'P D_a P D_b P y - 1/2 tr(P D_a P D_b), as V is linear in them',
              '    Py, PD = f["Vi"] @ f["r"], [f["P"] @ Dk for Dk in D]',
              '    H = np.array([[Py @ D[a] @ PD[b] @ Py - 0.5 * np.sum(PD[a] * PD[b].T) for b in range(len(th))] for a in range(len(th))])']
    else:
        L += ['    # the covariance of the covariance parameters: the inverse of the observed information (the score differentiated numerically, from four points)',
              '    H = np.zeros((len(th), len(th)))',
              '    for k in free:',
              '        VD = Vi @ D[k]; h = min(steps(th)[k], 1e-3 / np.sqrt(0.5 * np.sum(VD * VD.T)))   # (no more than a thousandth of its standard error, were it alone)',
              '        while None in [reml(th + s * h * np.eye(len(th))[k]) for s in (-2, 2)]: h /= 4   # (within the edge of what V can be)',
              '        at = [score(t, reml(t)) for t in [th + s * h * np.eye(len(th))[k] for s in (-2, -1, 1, 2)]]',
              '        H[:, k] = (-at[0] + 8 * at[1] - 8 * at[2] + at[3]) / (12 * h)']
    if _blocks(m):
        L += ['    # in the elements of the factors, where a perfect correlation or a variance of 0 has the slope of the likelihood across that edge in it; the matrix\' rank is taken as known',
              '    T = turned(factored(th))[1][:, free]; A = T.T @ (H + H.T) @ T / 2 + bend(score(th, f))[np.ix_(free, free)]; s = np.sqrt(np.abs(np.diag(A)))',
              '    W = (T / s) @ np.linalg.pinv(A / np.outer(s, s), 1e-9, hermitian=True) @ (T / s).T']
    else:
        L += ['    s = np.sqrt(np.abs(np.diag(H))); s = np.where(s > 0, s, 1)[free]   # (each in units of its own size)',
              '    W = np.zeros_like(H); W[np.ix_(free, free)] = np.linalg.pinv((H + H.T)[np.ix_(free, free)] / 2 / np.outer(s, s), hermitian=True) / np.outer(s, s)']
    L += ['    Pk = [-(X.T @ Vi @ Dk @ Vi @ X) for Dk in D]',
         '    dPhi = [-(C @ P @ C) for P in Pk]']
    if method == 'kr':
        L += ['    Lam = sum((W[a, b] * (X.T @ Vi @ D[a] @ Vi @ D[b] @ Vi @ X - Pk[a] @ C @ Pk[b]) for a in free for b in free), 0 * C)',
              '    PhiA = C + 2 * C @ Lam @ C   # the Kenward-Roger adjusted covariance of the fixed effects',
              '    def ddf(Lm):   # Kenward and Roger\'s F scale and denominator df for Lm b = 0',
              *(['        if not free: return 1.0, np.inf   # (no covariance parameter is estimated)'] if _all_may_be_0(m) else []),
              '        l = np.linalg.matrix_rank(Lm @ C @ Lm.T)',
              '        Th = Lm.T @ np.linalg.inv(Lm @ C @ Lm.T) @ Lm',
              '        M = [Th @ C @ P @ C for P in Pk]',
              '        A1 = sum(W[a, b] * np.trace(M[a]) * np.trace(M[b]) for a in free for b in free)',
              '        A2 = sum(W[a, b] * np.sum(M[a] * M[b].T) for a in free for b in free)',
              '        if l == 1: return 1.0, 2 / A1',
              '        B = (A1 + 6 * A2) / (2 * l); g = ((l + 1) * A1 - (l + 4) * A2) / ((l + 2) * A2)',
              '        c1, c2, c3 = g / (3 * l + 2 * (1 - g)), (l - g) / (3 * l + 2 * (1 - g)), (l + 2 - g) / (3 * l + 2 * (1 - g))',
              '        Es = 1 / (1 - A2 / l); Vs = (2 / l) * (1 + c1 * B) / ((1 - c2 * B) ** 2 * (1 - c3 * B))',
              '        mm = 4 + (l + 2) / (l * Vs / (2 * Es ** 2) - 1)',
              '        return mm / (Es * (mm - 2)), mm']
    else:
        L += ['    PhiA = C   # Satterthwaite: the model-based covariance of the fixed effects',
              '    def ddf(Lm):   # Satterthwaite\'s df (Fai and Cornelius\'s for several rows)',
              *(['        if not free: return 1.0, np.inf   # (no covariance parameter is estimated)'] if _all_may_be_0(m) else []),
              '        vals, vecs = np.linalg.eigh(Lm @ C @ Lm.T); nus = []',
              '        for dv, v in zip(vals[vals > 1e-10 * vals.max()], vecs[:, vals > 1e-10 * vals.max()].T):',
              '            gk = np.array([v @ Lm @ dP @ Lm.T @ v for dP in dPhi]); nus.append(2 * dv ** 2 / (gk[free] @ W[np.ix_(free, free)] @ gk[free]))',
              '        nus = np.array(nus)',
              '        if len(nus) == 1 or np.allclose(nus, nus[0]): return 1.0, nus.mean()',
              '        Ev = np.sum(nus / (nus - 2)) if np.all(nus > 2) else None',
              '        return 1.0, (2 * Ev / (Ev - len(nus)) if Ev and Ev > len(nus) else 2.0)']
    L += ['    return PhiA, ddf, W, free, C',
          'PhiA, ddf, W, free, Cm = inference(th, f)   # (Cm: the model-based covariance; C stays patsy\'s)']
    if not tables:
        return L
    T = m.T if m.T is not None else np.eye(len(m.fe_names))
    labels = [_tlabel(m.d, m.fe_names[j]) for j in m.order]
    own_x, own_z = _code_own(m)
    to_own = ' @ T' if own_x else ''
    L.append(f'Tm = np.array({J([[float(f"{v:.15g}") for v in r] for r in T[m.order]])}){to_own}   # the report\'s parameters: ' + ('the intercept at 0, not at the means' if m.T is not None else 'as fitted'))
    L.append(f'terms = {J(labels)}')
    L += ['for lab, Lr in zip(terms, Tm):   # Fixed Effects Parameter Estimates',
          '    est = Lr @ beta; se = np.sqrt(Lr @ PhiA @ Lr); dfd = ddf(Lr[None, :])[1]',
          f'    tq = stats.t.ppf(1 - {alpha!r} / 2, dfd)',
          '    print(lab, est, se, dfd, est / se, 2 * stats.t.sf(abs(est / se), dfd), est - tq * se, est + tq * se)']
    tests = []
    for e in m.d.effects:
        cols = [m.fe_names.index(t) for t in e.get('terms', []) if t in m.fe_names]
        if cols:
            tests.append((e['label'], cols))
    if tests:
        L.append(f'effects = {J([[lab, cols] for lab, cols in tests])}   # each effect\'s columns of X')
        L += ['for lab, cols in effects:   # Fixed Effects Tests',
              f'    Lm = {"T" if own_x else "np.eye(p)"}[cols]; q = np.linalg.matrix_rank(Lm @ Cm @ Lm.T)',
              '    lam, dfd = ddf(Lm)',
              '    F = lam * (Lm @ beta) @ np.linalg.pinv(Lm @ PhiA @ Lm.T) @ (Lm @ beta) / q',
              f'    print(lab, len(cols), q, dfd, F, {_f_sf(m)})']
    if _power(m):
        k = m.rs.range_at
        L += [f'tt, D = said(th), np.eye(len(th)); D[{k}, {k}] = abs(tt[{k}]) / th[{k}] ** 2   # (D: the derivative of rho = exp(-1 / r) by r)',
              f'Wt = D @ {"B @ W @ B.T" if own_z else "W"} @ D']
    elif own_z:
        L += ['tt, Wt = B @ th, B @ W @ B.T']
    L += ['for k, nm in enumerate(names):   # the covariance parameters and their standard errors',
          '    print(nm, tt[k], np.sqrt(Wt[k, k]) if k in free else None)' if own_z or _power(m) else '    print(nm, th[k], np.sqrt(W[k, k]) if k in free else None)']
    return L


def _mixed_code(m, table, table_name, rows, alpha):
    return '\n'.join(_mixed_fit_code(m, table, table_name, rows, full=True, alpha=alpha))


def _mixed_plots(m, table, rows, table_name, out):
    """The mixed report's graphs as code: actual by marginal and by
    conditional predicted, the conditional and marginal residuals."""
    d = m.d
    y = m.spec['y'][0]
    n = len(d.df)
    head = _mixed_fit_code(m, table, table_name, rows, [PLT])
    head = [ln for ln in head if not ln.startswith('print(')]
    if m.spec['freq']:
        head += [f'd = d.iloc[np.unique(rows)]; X = np.asarray(Xd, dtype=float){" @ T" if _code_own(m)[0] else ""}; y = y[np.unique(rows, return_index=True)[1]]   # each row once']
    inv = ''
    if m.glmm:
        inv = {'logit': '1 / (1 + np.exp(-{}))', 'probit': 'stats.norm.cdf({})', 'cloglog': '1 - np.exp(-np.exp({}))', 'log': 'np.exp({})'}[m.glmm['link']]
    marg = 'X @ beta'
    cond_lines = ['cond = X @ beta', 'k = 0']
    for c, inf in zip(m.comps, m.ginfo):
        if c.c == 1:
            cond_lines.append('Zc = Zs[k]; cond = cond + Zc[0] @ blups[k]; k += 1' if not m.spec['freq'] else
                              'Zc = [z[np.unique(rows, return_index=True)[1]] for z in Zs[k]]; cond = cond + Zc[0] @ blups[k]; k += 1')
        else:
            cond_lines.append(('Zc = Zs[k]' if not m.spec['freq'] else 'Zc = [z[np.unique(rows, return_index=True)[1]] for z in Zs[k]]')
                              + f'; cond = cond + sum(Zc[a] @ blups[k][:, a] for a in range({c.c})); k += 1')
    base = head + [f'marg = {inv.format(marg) if inv else marg}   # the marginal prediction: the fixed effects alone'] + cond_lines
    if inv:
        base.append(f'cond = {inv.format("cond")}   # on the scale of the mean')
    base.append('actual = y' + ('' if not m.glmm else '   # the observed proportion (count)'))
    line = lambda a: [f'lo, hi = min({a}.min(), actual.min()), max({a}.max(), actual.max())']   # noqa: E731
    fitline = [f'ax.plot([lo, hi], [lo, hi], color="{FIT}", linewidth=1)']
    return {'actCond': _row_plot(base + line('cond'), 'cond', 'actual', n, f'{y} Conditional Predicted', f'{y} Actual', f'{y} actual by conditional predicted', 400, 320, fitline),
            'actMarg': _row_plot(base + line('marg'), 'marg', 'actual', n, f'{y} Predicted', f'{y} Actual', f'{y} actual by predicted', 400, 320, fitline),
            'resCond': _row_plot(base, 'cond', 'actual - cond', n, f'{y} Conditional Predicted', 'Conditional Residual', 'conditional residuals', zero=True),
            'resMarg': _row_plot(base, 'marg', 'actual - marg', n, f'{y} Predicted', f'{y} Residual', 'marginal residuals', zero=True)}


def _mixed_interaction_parts(m, table, table_name, rows):
    """For fit_model's Interaction Plots code: the lines that fit the model,
    the design's design_info, and the prediction of the design rows L."""
    base = [ln for ln in _mixed_fit_code(m, table, table_name, rows, [PLT]) if not ln.startswith('print(')]
    inv = ''
    if m.glmm:
        inv = {'logit': '1 / (1 + np.exp(-({})))', 'probit': 'stats.norm.cdf({})', 'cloglog': '1 - np.exp(-np.exp({}))', 'log': 'np.exp({})'}[m.glmm['link']]
    at = 'L @ T @ beta' if _code_own(m)[0] else 'L @ beta'
    pred = f'    return {inv.format(at) if inv else at}   # the fixed effects\' prediction (the marginal mean)'
    return base, 'Xd.design_info', [pred]


# ---------------------------------------------------------------------------
# predictions (the profilers), and what fit_model's older callers read
# ---------------------------------------------------------------------------

def _mixed_predict(m, settings, alpha):
    """The marginal prediction (the fixed effects) at the settings, with the
    confidence interval of the mean from the report's covariance of the
    fixed effects and degrees of freedom (Kenward-Roger or Satterthwaite)."""
    L = m.coder.rows(settings)
    names = list(m.coder.names)
    idx = [m.fe_names.index(nm) for nm in names]
    est = L @ m.res.beta[idx]
    whole = np.zeros((len(L), len(m.fe_names)))
    whole[:, idx] = L
    se = np.sqrt(np.maximum(m.res.var_rows(whole, m.opts['ddfm']), 0))
    tq = np.empty(len(est))
    cache = {}
    for i, Lr in enumerate(L):
        key = Lr.tobytes()
        if key not in cache:
            Lf = np.zeros(len(m.fe_names))
            Lf[idx] = Lr
            _lam, df = m.res.ddf(Lf[None, :], m.opts['ddfm'])
            cache[key] = float(stats.t.ppf(1 - alpha / 2, df)) if np.isfinite(df) and df > 0 else float(stats.norm.ppf(1 - alpha / 2))
        tq[i] = cache[key]
    lo, hi = est - tq * se, est + tq * se
    name = m.spec['y'][0]
    if m.glmm:
        inv = _LINKS[m.glmm['link']][1]
        return [{'name': f'{name} (mean)', 'pred': inv(est), 'lower': inv(lo), 'upper': inv(hi)}]
    return [{'name': name, 'pred': est, 'lower': lo, 'upper': hi}]


def _zmatrix(d, cols):
    """The random effect's design: an indicator of each combination of its
    categorical columns, times its continuous columns."""
    cats = [d.alias[c] for c in dict.fromkeys(cols) if d.alias[c] in d.categorical]
    nums = [d.alias[c] for c in cols if d.alias[c] not in d.categorical]
    n = len(d.df)
    if cats:
        codes = [tuple(r) for r in np.column_stack([d.df[a].cat.codes.to_numpy() for a in cats]).tolist()]
        uniq = sorted(set(codes))
        pos = {u: i for i, u in enumerate(uniq)}
        Z = np.zeros((n, len(uniq)))
        Z[np.arange(n), [pos[v] for v in codes]] = 1.0
        labels = [','.join(d.level_text(a, d.levels[a][c]) for a, c in zip(cats, u)) for u in uniq]
    else:
        Z = np.ones((n, 1))
        labels = ['']
    for a in nums:
        Z = Z * models.counted(d, a)[:, None]
    return Z, labels


def _reml(m):
    """The dense REML quantities of a variance-component model at the fit:
    the covariance of the fixed effects C, the expected information, the
    derivatives of C (Satterthwaite's), the REML log-likelihood and the
    BLUPs (for fit_model's older callers and tests)."""
    res, eng = m.res, m.eng
    E = eng.evaluate(res.theta, 0)
    E['exact'] = True
    eng.derive(E, 2)
    dPhi = res.kr_parts()['dPhi']                 # (by the engine's own parameters, in its columns)
    Bi = eng.own()[2]
    Bi = np.eye(len(m.pars)) if Bi is None else Bi
    dC = [eng.C @ sum((Bi[k, j] * D for k, D in dPhi.items()), np.zeros_like(res.Phi)) @ eng.C.T for j in range(len(m.pars))]
    return {'C': res.Phi, 'b': res.beta, 'A': np.linalg.pinv(E['info']), 'info': E['info'], 'dC': dC, 'llr': res.ll,
            'blups': [b['u'][:, 0] if b['u'].shape[1] == 1 else b['u'] for b in res.blups()]}


def _satterthwaite(dense, L):
    """Satterthwaite's df of L b from _reml's quantities (one row), Fai and
    Cornelius's for several."""
    L = np.atleast_2d(L)
    C, A, dC = dense['C'], dense['A'], dense['dC']
    M = L @ C @ L.T
    vals, vecs = np.linalg.eigh(M)
    keep = vals > 1e-10 * max(vals.max(), 1e-300)
    nus = []
    for dval, vec in zip(vals[keep], vecs[:, keep].T):
        lm = vec @ L
        g = np.array([lm @ D @ lm for D in dC])
        den = float(g @ A @ g)
        nus.append(2 * dval * dval / den if den > 0 else float('inf'))
    q = len(nus)
    if q == 0:
        return float('nan')
    if q == 1:
        return float(nus[0])
    nus = np.asarray(nus)
    if np.all(np.abs(np.diff(nus)) < 1e-8):
        return float(nus.mean())
    if np.any(nus <= 2):
        return 2.0
    Ev = float(np.sum(nus / (nus - 2)))
    return 2 * Ev / (Ev - q) if Ev > q else float('nan')


class _CompatComp(dict):
    """A random effect as fit_model's older code described it."""


def _compat(m):
    """Keys fit_model's older mixed code (and its tests) read: X, y, scale,
    comps [{label, var, Z, levels}], dense."""
    comps = []
    if all(c.c == 1 for c in m.comps) and len(m.rep) * sum(c.q for c in m.comps) <= 4_000_000:
        for c in m.comps:
            Z = np.zeros((len(m.rep), c.q))
            ok = c.codes >= 0
            Z[np.arange(len(m.rep))[ok], c.codes[ok]] = c.vals[ok, 0]
            comps.append(_CompatComp(label=c.label, var=float(m.res.theta[c.pidx[0]]), Z=Z, levels=c.levels))
    return comps


def _mixed_getitem(self, key):
    if key == 'dense':
        if 'dense' not in self.__dict__:
            self.__dict__['dense'] = _reml(self) if self.rs.kind == 'residual' and all(c.c == 1 for c in self.comps) else None
        return self.__dict__['dense']
    if key == 'comps':
        return _compat(self)
    return self.__dict__[key]


_Mixed.__getitem__ = _mixed_getitem
_Mixed.get = lambda self, key, default=None: self.__dict__.get(key, default)


# ---------------------------------------------------------------------------
# least squares means: comparisons, letters, contrasts, slices
# ---------------------------------------------------------------------------

def _payload_model(table, rows, y, effects, weight, freq, no_intercept, center, mixed):
    spec = _mx_spec(y=y, effects=effects, weight=weight, freq=freq, no_intercept=no_intercept, center=center, mixed=mixed)
    return _mixed_model(table, rows, spec)


def _df_of(m, L, own=False):
    return m.res.ddf(np.atleast_2d(L), m.opts['ddfm'], own)[1]


def _tq(alpha, df):
    return float(stats.t.ppf(1 - alpha / 2, df)) if np.isfinite(df) and df > 0 else float(stats.norm.ppf(1 - alpha / 2))


def _mx_lsmeans(m, e, alpha):
    """The least squares means of an effect of categorical factors: the
    fixed effects' prediction at each level (combination), the other
    categorical factors averaged over their levels and the continuous ones
    at their means (JMP's), with the mixed covariance (Kenward-Roger's or
    the model-based one) and each mean's own denominator df."""
    d = m.d
    names = list(dict.fromkeys(e['cols']))
    aliases = [d.alias[n] for n in names]
    if any(a not in d.categorical for a in aliases):
        return None
    levels = [d.levels[a] for a in aliases]
    codes = np.column_stack([d.df[a].cat.codes.to_numpy() for a in aliases])
    if e['spec']['nest']:
        seen = {tuple(r) for r in codes.tolist()}
        combos = [c for c in itertools.product(*[range(len(lv)) for lv in levels]) if c in seen]
    else:
        combos = list(itertools.product(*[range(len(lv)) for lv in levels]))
    others = {a: AVG for a in d.categorical if a not in aliases}
    settings = [dict(others, **{a: i for a, i in zip(aliases, c)}) for c in combos]
    L = m.coder.rows(settings)
    est = L @ m.res.beta
    C = m.res.var(L, m.opts['ddfm'])
    se = np.sqrt(np.maximum(np.diag(C), 0))
    ok = np.ones(len(L), dtype=bool)          # (the fixed effects' design has full rank: every mean is estimable)
    dfs = np.array([_df_of(m, L[i]) for i in range(len(L))])
    yv = m.y if not m.glmm else None
    raw, cnt = [], []
    w0 = m.w0
    ya = d.df[d.y_alias].to_numpy(float) if not m.glmm else None
    if m.glmm:
        ev0, nt0, _t = _glmm_response(m.tid, m.spec['y'], d, m.glmm, d.df.index)
        ya = ev0 / nt0
    for c in combos:
        mask = np.all(codes == np.asarray(c), axis=1) & m.keep
        wv = (w0 * np.floor(m.f0 + 1e-9))[mask]
        cnt.append(float(np.sum(wv)))
        raw.append(float(np.average(ya[mask], weights=wv)) if mask.any() and np.sum(wv) > 0 else None)
    del yv
    labels = [','.join(data.level_label(m.tid, names[k], levels[k][i], level_label(levels[k][i])) for k, i in enumerate(c)) for c in combos]
    lo = np.array([est[i] - _tq(alpha, dfs[i]) * se[i] for i in range(len(est))])
    hi = np.array([est[i] + _tq(alpha, dfs[i]) * se[i] for i in range(len(est))])
    out = {'effect': e['label'], 'factors': names, 'levels': [[levels[k][i] for k, i in enumerate(c)] for c in combos], 'labels': labels,
           'lsmean': est, 'se': se, 'dfden': dfs, 'lower': lo, 'upper': hi, 'mean': raw, 'n': cnt, 'L': L, 'C': C, 'estimable': ok,
           'combos': combos}
    if m.glmm:
        inv = _LINKS[m.glmm['link']][1]
        # the inverse link: the mean (a probability or a rate) and its delta-method standard error
        out.update({'mu': inv(est), 'mu_se': _SLOPES[m.glmm['link']](est) * se, 'mu_lower': inv(lo), 'mu_upper': inv(hi)})
    return out


def _slices(lsm):
    """Test Slices of an interaction's least squares means: for each factor
    and each of its levels, the contrasts among the cells at that level
    (each cell against the first), whose joint test is the slice. Generic:
    lsm needs 'factors', 'combos' (level indices of each cell) and 'labels'
    of the factors' levels as the page shows them ('levels' raw)."""
    out = []
    facs = lsm['factors']
    if len(facs) < 2:
        return out
    combos = lsm['combos']
    for fi, fname in enumerate(facs):
        vals = sorted({c[fi] for c in combos})
        for v in vals:
            cells = [i for i, c in enumerate(combos) if c[fi] == v]
            if len(cells) < 2:
                continue
            K = np.zeros((len(cells) - 1, len(combos)))
            for r, j in enumerate(cells[1:]):
                K[r, cells[0]] = -1.0
                K[r, j] = 1.0
            lv = lsm['levels'][cells[0]][fi]
            out.append({'factor': fname, 'level': lv, 'cells': cells, 'K': K})
    return out


def _lsm_rows(m, lsm, tid):
    rows = []
    for k in range(len(lsm['labels'])):
        r = {'level': lsm['labels'][k], 'lsmean': lsm['lsmean'][k], 'se': lsm['se'][k], 'dfden': lsm['dfden'][k], 'lower': lsm['lower'][k],
             'upper': lsm['upper'][k], 'mean': lsm['mean'][k], 'n': lsm['n'][k]}
        for i, f in enumerate(lsm['factors']):
            v = lsm['levels'][k][i]
            r[f'f{i}'] = data.level_label(tid, f, v, level_label(v))
        if 'mu' in lsm:
            r.update({'mu': lsm['mu'][k], 'mu_se': lsm['mu_se'][k], 'mu_lower': lsm['mu_lower'][k], 'mu_upper': lsm['mu_upper'][k]})
        rows.append(r)
    return rows


@api('mixed.lsmeans')
def lsmeans(table, y, effects=(), effect=None, rows=None, weight=None, freq=None, no_intercept=False, alpha=0.05, center=True, mixed=None,
            table_name='data'):
    m = _payload_model(table, rows, y, effects, weight, freq, no_intercept, center, mixed)
    out = {}
    targets = [e for e in m.d.effects if effect is None or e['label'] == effect]
    for e in targets:
        lsm = _mx_lsmeans(m, e, alpha)
        if lsm is None:
            continue
        out[e['label']] = {'factors': lsm['factors'], 'labels': lsm['labels'], 'levels': lsm['levels'], 'rows': _lsm_rows(m, lsm, table),
                           'lsmean': lsm['lsmean'], 'se': lsm['se'], 'dfden': lsm['dfden'], 'lower': lsm['lower'], 'upper': lsm['upper'],
                           'mean': lsm['mean'], 'estimable': lsm['estimable'], 'glmm': bool(m.glmm),
                           'link': m.glmm['link'] if m.glmm else None,
                           'slices': len(lsm['factors']) >= 2}
    return {'lsmeans': out, 'alpha': alpha, 'code': _lsm_code(m, targets[0] if len(targets) == 1 else None, alpha, table, table_name, rows)
            if targets and _mx_lsmeans(m, targets[0], alpha) is not None else None}


def _mx_compare(m, lsm, method, alpha):
    """All pairwise differences of the least squares means: Student's t or
    Tukey HSD (the studentized range), each difference with its own
    denominator df (Kenward-Roger or Satterthwaite), connecting letters."""
    est, C, L = np.asarray(lsm['lsmean'], dtype=float), lsm['C'], lsm['L']
    idx = [i for i in range(len(est)) if np.isfinite(est[i])]
    k = len(idx)
    if k < 2:
        return {'error': 'fewer than two estimable least squares means'}
    from scipy.stats import studentized_range
    sig = {i: {} for i in idx}
    pairs = []
    for a_, b_ in itertools.combinations(idx, 2):
        dif = est[a_] - est[b_]
        se = math.sqrt(max(C[a_, a_] + C[b_, b_] - 2 * C[a_, b_], 0.0))
        df = _df_of(m, L[a_] - L[b_])
        tv = abs(dif) / se if se > 0 else float('inf')
        dfe = df if np.isfinite(df) and df > 0 else 1e6
        if method == 'tukey':
            p = float(studentized_range.sf(tv * math.sqrt(2), k, dfe)) if np.isfinite(tv) else 0.0
            crit = float(studentized_range.ppf(1 - alpha, k, dfe) / math.sqrt(2))
        else:
            p = float(2 * stats.t.sf(tv, dfe))
            crit = float(stats.t.ppf(1 - alpha / 2, dfe))
        s = p < alpha
        sig[a_][b_] = sig[b_][a_] = s
        hi, lo = (a_, b_) if dif >= 0 else (b_, a_)
        dd = abs(dif)
        pr = {'level': lsm['labels'][hi], 'minus': lsm['labels'][lo], 'diff': dd, 'se': se, 'dfden': df, 't': dd / se if se > 0 else None,
              'lower': dd - crit * se, 'upper': dd + crit * se, 'p': p, 'sig': s, 'crit': crit, 'i': hi, 'j': lo}
        if m.glmm and m.glmm['link'] in ('logit', 'log'):
            pr.update({'ratio': math.exp(dd), 'ratio_lower': math.exp(dd - crit * se), 'ratio_upper': math.exp(dd + crit * se)})
        pairs.append(pr)
    order = sorted(idx, key=lambda i: -est[i])
    let = _letters(order, sig)
    pairs.sort(key=lambda r: -r['diff'])
    return {'method': method, 'alpha': alpha, 'k': k,
            'letters': [{'level': lsm['labels'][i], 'letters': ' '.join(let[i]), 'lsmean': float(est[i]), 'se': float(math.sqrt(max(C[i, i], 0))),
                         **({'mu': float(lsm['mu'][i])} if 'mu' in lsm else {})} for i in order],
            'ordered': pairs, 'ratio': ('Odds Ratio' if m.glmm['link'] == 'logit' else 'Rate Ratio') if m.glmm and m.glmm['link'] in ('logit', 'log') else None}


@api('mixed.compare')
def compare(table, y, effects=(), effect=None, method='tukey', rows=None, weight=None, freq=None, no_intercept=False, alpha=0.05, center=True,
            mixed=None, table_name='data'):
    m = _payload_model(table, rows, y, effects, weight, freq, no_intercept, center, mixed)
    e = _effect_of(m.d, effect)
    lsm = _mx_lsmeans(m, e, alpha)
    if lsm is None:
        return {'error': f'{effect} has a continuous factor: least squares means are for categorical effects'}
    out = _mx_compare(m, lsm, 'tukey' if method == 'tukey' else 'student', alpha)
    out['effect'] = effect
    out['code'] = _lsm_code(m, e, alpha, table, table_name, rows, compare='tukey' if method == 'tukey' else 'student')
    return out


@api('mixed.contrast')
def contrast(table, y, effects=(), effect=None, coefs=None, rows=None, weight=None, freq=None, no_intercept=False, alpha=0.05, center=True,
             mixed=None, table_name='data'):
    """LSMeans Contrast: each row of coefs weights the effect's least squares
    means; a t test of each (its own df) and the joint F test (Kenward-Roger
    scaled, or Satterthwaite's)."""
    m = _payload_model(table, rows, y, effects, weight, freq, no_intercept, center, mixed)
    e = _effect_of(m.d, effect)
    lsm = _mx_lsmeans(m, e, alpha)
    if lsm is None:
        return {'error': f'{effect} has a continuous factor'}
    K = np.atleast_2d(np.asarray(coefs, dtype=float))
    if K.shape[1] != len(lsm['labels']):
        return {'error': f'give one coefficient per level ({len(lsm["labels"])})'}
    Lc = K @ lsm['L']
    method = m.opts['ddfm']
    est = Lc @ m.res.beta
    cov = m.res.var(Lc, method)
    out_rows = []
    for i in range(len(K)):
        se = math.sqrt(max(cov[i, i], 0))
        df = _df_of(m, Lc[i])
        t = est[i] / se if se > 0 else float('nan')
        tc = _tq(alpha, df)
        out_rows.append({'contrast': i + 1, 'estimate': float(est[i]), 'se': se, 'dfden': df, 't': t,
                         'p': float(2 * stats.t.sf(abs(t), df)) if np.isfinite(df) else float(2 * stats.norm.sf(abs(t))),
                         'lower': float(est[i] - tc * se), 'upper': float(est[i] + tc * se)})
        if m.glmm and m.glmm['link'] in ('logit', 'log'):
            out_rows[-1].update({'ratio': math.exp(est[i]), 'ratio_lower': math.exp(est[i] - tc * se), 'ratio_upper': math.exp(est[i] + tc * se)})
    F, q, dfd, p = m.res.test(Lc, method)
    joint = {'numdf': q, 'dendf': dfd, 'f': F, 'p': p} if q else None
    return {'effect': effect, 'labels': lsm['labels'], 'coefs': K, 'rows': out_rows, 'joint': joint,
            'ratio': ('Odds Ratio' if m.glmm['link'] == 'logit' else 'Rate Ratio') if m.glmm and m.glmm['link'] in ('logit', 'log') else None,
            'code': _lsm_code(m, e, alpha, table, table_name, rows, contrast=K)}


@api('mixed.slices')
def slices(table, y, effects=(), effect=None, rows=None, weight=None, freq=None, no_intercept=False, alpha=0.05, center=True, mixed=None,
           table_name='data'):
    """Test Slices: for each level of each factor of an interaction, the F
    test that the least squares means of the other factors' combinations at
    that level are equal (Kenward-Roger or Satterthwaite), with the test
    detail (each cell against the first)."""
    m = _payload_model(table, rows, y, effects, weight, freq, no_intercept, center, mixed)
    e = _effect_of(m.d, effect)
    lsm = _mx_lsmeans(m, e, alpha)
    if lsm is None or len(lsm['factors']) < 2:
        return {'error': f'{effect} is not an interaction of categorical factors: Test Slices are for crossings'}
    method = m.opts['ddfm']
    b = m.res.beta
    out = []
    for sl in _slices(lsm):
        cells = sl['cells']
        if not all(lsm['estimable'][c] for c in cells):
            continue
        Lc = sl['K'] @ lsm['L']
        F, q, dfd, p = m.res.test(Lc, method)
        det = []
        for r in range(len(Lc)):
            est = float(Lc[r] @ b)
            se = math.sqrt(max(float(m.res.var(Lc[r], method)[0, 0]), 0.0))
            df = _df_of(m, Lc[r])
            t = est / se if se > 0 else float('nan')
            det.append({'contrast': f'{lsm["labels"][cells[r + 1]]} − {lsm["labels"][cells[0]]}', 'estimate': est, 'se': se, 'dfden': df, 't': t,
                        'p': float(2 * stats.t.sf(abs(t), df)) if np.isfinite(df) else None})
        lv = sl['level']
        out.append({'slice': f'{sl["factor"]}={data.level_label(m.tid, sl["factor"], lv, level_label(lv))}', 'factor': sl['factor'], 'nparm': q,
                    'dfnum': q, 'dfden': dfd, 'f': F, 'p': p, 'detail': det})
    return {'effect': effect, 'rows': out, 'code': _lsm_code(m, e, alpha, table, table_name, rows, slices=True)}


def _lsm_code(m, e, alpha, table, table_name, rows, compare=None, contrast=None, slices=False):
    """Code for the least squares means of an effect (the design rows of each
    level averaged over the other categorical factors' combinations, the
    continuous factors at their means) with the mixed covariance and the
    report's df, and the comparisons, contrasts or slices asked for."""
    if e is None:
        return None
    d = m.d
    names = list(dict.fromkeys(e['cols']))
    others = [n for n in _factor_names(d) if n not in names and d.alias[n] in d.categorical]
    conts = [n for n in _factor_names(d) if d.alias[n] not in d.categorical]
    L = _mixed_fit_code(m, table, table_name, rows, ['import itertools', 'from scipy.stats import studentized_range'], full=True, alpha=alpha,
                        tables=False)
    lev = '[' + ', '.join('[' + ', '.join(_pylit(v) for v in d.levels[d.alias[n]]) + ']' for n in names) + ']'
    oth = '[' + ', '.join('[' + ', '.join(_pylit(v) for v in d.levels[d.alias[n]]) + ']' for n in others) + ']'
    L += [f'effect, others = {J(names)}, {J(others)}   # the effect\'s factors; the categorical factors averaged over',
          f'levels, other_levels = {lev}, {oth}',
          f'means = {{{", ".join(f"{J(n)}: d[{J(n)}].mean()" for n in conts)}}}   # continuous factors at their means',
          'cells = list(itertools.product(*levels))']
    if e['spec']['nest']:
        L.append('cells = [c for c in cells if (d[effect].apply(tuple, axis=1) == c).any()]   # a nested effect: the cells that occur')
    L += ['Lm = []',
          'for cell in cells:',
          '    grid = pd.DataFrame(list(itertools.product(*other_levels)) or [()], columns=others)',
          '    for name, v in zip(effect, cell): grid[name] = v',
          '    for name, v in means.items(): grid[name] = v',
          '    Lm.append(np.asarray(patsy.build_design_matrices([Xd.design_info], grid)[0]).mean(axis=0))',
          f'Lm = np.array(Lm){" @ T" if _code_own(m)[0] else ""}; lsm = Lm @ beta; C2 = Lm @ PhiA @ Lm.T',
          'for cell, v, Lr in zip(cells, lsm, Lm):   # Least Squares Means: the estimate, its standard error and df',
          '    se = np.sqrt(Lr @ PhiA @ Lr); dfd = ddf(Lr[None, :])[1]',
          f'    print(cell, v, se, dfd, v - stats.t.ppf(1 - {alpha!r} / 2, dfd) * se, v + stats.t.ppf(1 - {alpha!r} / 2, dfd) * se)']
    if compare:
        L += ['k = len(cells)',
              'for i, j in itertools.combinations(range(k), 2):',
              '    Ld = Lm[i] - Lm[j]; diff = Ld @ beta; se = np.sqrt(Ld @ PhiA @ Ld); dfd = ddf(Ld[None, :])[1]']
        if compare == 'tukey':
            L += [f'    p = studentized_range.sf(abs(diff) / se * np.sqrt(2), k, dfd); crit = studentized_range.ppf(1 - {alpha!r}, k, dfd) / np.sqrt(2)   # Tukey HSD']
        else:
            L += [f'    p = 2 * stats.t.sf(abs(diff) / se, dfd); crit = stats.t.ppf(1 - {alpha!r} / 2, dfd)   # Student\'s t']
        L += ['    print(cells[i], cells[j], diff, se, dfd, diff - crit * se, diff + crit * se, p)']
    if contrast is not None:
        L += [f'K = np.array({J(np.asarray(contrast).tolist())})   # the contrasts\' weights of the levels',
              'Lc = K @ Lm',
              'for Lr in Lc:',
              '    est = Lr @ beta; se = np.sqrt(Lr @ PhiA @ Lr); dfd = ddf(Lr[None, :])[1]',
              '    print(est, se, dfd, est / se, 2 * stats.t.sf(abs(est / se), dfd))',
              'q = np.linalg.matrix_rank(Lc @ Phi @ Lc.T); lam, dfd = ddf(Lc)',
              'F = lam * (Lc @ beta) @ np.linalg.pinv(Lc @ PhiA @ Lc.T) @ (Lc @ beta) / q',
              f'print("joint", q, dfd, F, {_f_sf(m)})']
    if slices:
        L += ['for fi, name in enumerate(effect):   # Test Slices: at each level of one factor, the cells of the others equal',
              '    for v in levels[fi]:',
              '        at = [i for i, c in enumerate(cells) if c[fi] == v]',
              '        if len(at) < 2: continue',
              '        Lc = np.array([Lm[j] - Lm[at[0]] for j in at[1:]])',
              '        q = np.linalg.matrix_rank(Lc @ Phi @ Lc.T); lam, dfd = ddf(Lc)',
              '        F = lam * (Lc @ beta) @ np.linalg.pinv(Lc @ PhiA @ Lc.T) @ (Lc @ beta) / q',
              f'        print(f"{{name}}={{v}}", q, dfd, F, {_f_sf(m)})']
    return '\n'.join(L)


# ---------------------------------------------------------------------------
# Save Columns (every row of the By group whose predictors are present)
# ---------------------------------------------------------------------------

def _row_levels(m, idx):
    """For the rows idx: each random effect's level index (-1 for a level the
    fit did not see or a missing value) and its coefficients' values."""
    tid = m.tid
    out = []
    for c, inf in zip(m.comps, m.ginfo):
        cats = inf['cats']
        fr = data.frame(tid, cats, list(idx), dropna=False)
        pos = {tuple(level_label(v) for v in r): i for i, r in enumerate(inf['raw'])}
        codes = np.full(len(idx), -1, dtype=np.int64)
        for i, r in enumerate(fr.itertuples(index=False)):
            key = tuple(None if (v is None or (isinstance(v, float) and math.isnan(v))) else level_label(v) for v in r)
            codes[i] = pos.get(key, -1)
        vals = np.ones((len(idx), c.c))
        for a, cname in enumerate(c.coefs):
            if cname != 'Intercept':
                for nm in cname.split('*'):
                    vals[:, a] = vals[:, a] * _col_num(tid, nm, idx) / unit_of(tid, nm)
        vals[~np.isfinite(vals)] = np.nan
        out.append((codes, vals))
    return out


def _cond_parts(eng, theta):
    """The mixed model equations' inverse at theta (the prediction errors of
    [b, u - u]): C11 = Phi, C21 = -G Z'V^-1 X Phi, C22 = G - G Z'P Z G, with
    the engine's columns and coefficients."""
    E = eng.evaluate(theta, 0)
    comps = eng.comps
    Z = np.hstack([c.dense() for c in comps]) if comps else np.zeros((eng.n, 0))
    G = np.zeros((Z.shape[1], Z.shape[1]))
    off = np.cumsum([0] + [c.q for c in comps])
    for j, c in enumerate(comps):
        G[off[j]:off[j] + c.q, off[j]:off[j] + c.q] = np.kron(np.eye(c.nl), c.sigma(theta))
    Phi = E['Phi']
    ViZ = eng.apply_vinv(E, Z)
    PZ = ViZ - E['W'] @ (Phi @ (E['W'].T @ Z))
    C21 = -G @ (E['W'].T @ Z).T @ Phi
    C22 = G - G @ (Z.T @ PZ) @ G
    return Phi, C21, C22, off


def _save_values(m, where, alpha):
    d, tid, res = m.d, m.tid, m.res
    method = m.opts['ddfm']
    idx, X, _ = models.new_rows(d, m.di, tid, where)
    pred = X @ res.beta
    vf = res.var_rows(X, method)
    se = np.sqrt(np.maximum(vf, 0))
    tq = np.empty(len(idx))
    cache = {}
    for i, xr in enumerate(X):
        k = xr.tobytes()
        if k not in cache:
            cache[k] = _tq(alpha, _df_of(m, xr))
        tq[i] = cache[k]
    # the random effects of each row (BLUPs of seen levels; 0 for a new level)
    lv = _row_levels(m, idx)
    bl = res.blups()
    zu = np.zeros(len(idx))
    Zrow = []
    eng, E, Wcov, _H = res.at
    for (codes, vals), bb, c in zip(lv, bl, m.comps):
        ok = codes >= 0
        u = np.zeros((len(idx), c.c))
        u[ok] = bb['u'][codes[ok]]
        zu += np.nansum(u * np.where(np.isfinite(vals), vals, 0), axis=1)
        Zc = np.zeros((len(idx), c.q))
        zv = np.where(np.isfinite(vals), vals, 0) @ getattr(eng, 'turns', {}).get(len(Zrow), np.eye(c.c))      # (the coefficients of the engine's own)
        for a in range(c.c):
            Zc[np.arange(len(idx))[ok], codes[ok] * c.c + a] = zv[ok, a]
        Zrow.append(Zc)
    cond = pred + zu
    out = {'predicted': pred, 'se_pred': se, 'lower_mean': pred - tq * se, 'upper_mean': pred + tq * se, 'cond': cond}
    if m.comps and len(m.rep) * sum(c.q for c in m.comps) <= 2_000_000:
        Zr, X1 = np.hstack(Zrow), X @ eng.C
        _Phi, C21, C22, _off = _cond_parts(eng, E['theta'])
        # JMP: the fixed part with the report's covariance, the BLUPs' parts not Kackar-Harville corrected
        vc = vf + 2 * np.einsum('ij,jk,ik->i', Zr, C21, X1) + np.einsum('ij,jk,ik->i', Zr, C22, Zr)
        se_c = np.sqrt(np.maximum(vc, 0))
        # Satterthwaite's df of each row's conditional prediction: its variance differentiated numerically in theta
        f = res.free
        grads = []
        steps = 0.1 * eng.steps(E)
        for k in f:
            h = float(steps[k])
            tp, tm_ = E['theta'].copy(), E['theta'].copy()
            tp[k] += h
            tm_[k] -= h
            vs = []
            for th in (tp, tm_):
                try:
                    Ph2, C21b, C22b, _o = _cond_parts(eng, th)
                except Exception:
                    Ph2 = None
                if Ph2 is None:
                    vs.append(None)
                    continue
                vs.append(np.einsum('ij,jk,ik->i', X1, Ph2, X1) + 2 * np.einsum('ij,jk,ik->i', Zr, C21b, X1) + np.einsum('ij,jk,ik->i', Zr, C22b, Zr))
            grads.append((vs[0] - vs[1]) / (2 * h) if vs[0] is not None and vs[1] is not None else np.zeros(len(idx)))
        if f:
            G_ = np.array(grads)
            Wf = Wcov[np.ix_(f, f)]
            den = np.einsum('ki,kl,li->i', G_, Wf, G_)
            with np.errstate(divide='ignore', invalid='ignore'):
                dfc = np.where(den > 0, 2 * vc ** 2 / den, np.inf)
        else:
            dfc = np.full(len(idx), np.inf)
        tqc = np.array([_tq(alpha, v) for v in dfc])
        out.update({'se_cond': se_c, 'lower_cond': cond - tqc * se_c, 'upper_cond': cond + tqc * se_c})
        # the individual interval (G side only): the prediction's variance plus that of one response
        if m.rs.kind == 'residual':
            wv = _col_num(tid, m.spec['weight'], idx) if m.spec['weight'] else np.ones(len(idx))
            wv = np.where(np.isfinite(wv) & (wv > 0), wv, 1.0)
            s2 = m.scale / wv
            vy = s2 + sum(np.einsum('ij,jk,ik->i', Zc, np.kron(np.eye(c.nl), c.sigma(E['theta'])), Zc) for Zc, c in zip(Zrow, eng.comps))
            si = np.sqrt(np.maximum(se ** 2 + vy, 0))
            out.update({'lower_indiv': pred - tq * si, 'upper_indiv': pred + tq * si})
            sci = np.sqrt(np.maximum(se_c ** 2 + s2, 0))
            out.update({'lower_cond_indiv': cond - tqc * sci, 'upper_cond_indiv': cond + tqc * sci})
    if m.glmm:
        inv = _LINKS[m.glmm['link']][1]
        for k2 in ('predicted', 'lower_mean', 'upper_mean', 'cond', 'lower_cond', 'upper_cond'):
            if k2 in out:
                out[k2] = inv(out[k2])
        out['linpred'] = pred
        out['cond_linpred'] = cond
        out.pop('se_pred', None)
        out.pop('se_cond', None)
        if m.glmm['dist'] == 'binomial' and len(m.spec['y']) > 1:
            yv = _col_num(tid, m.spec['y'][0], idx) / _col_num(tid, m.spec['y'][1], idx)
        elif m.glmm['dist'] == 'binomial' and m.target is not None:
            raw = data.raw(tid, m.spec['y'][0], idx)
            yv = np.array([np.nan if v is None or (isinstance(v, float) and math.isnan(v)) else float(level_label(v) == level_label(m.target)) for v in raw])
        else:
            yv = _col_num(tid, m.spec['y'][0], idx)
    else:
        yv = _col_num(tid, m.spec['y'][0], idx)
    out['residual'] = yv - out['predicted']
    out['cond_residual'] = yv - out['cond']
    return idx, X, out


def _match_expr(m, inf, values, tid):
    """A random effect's BLUPs as formula text: a Match of its levels (nested
    Matches for a combination of columns), 0 for a level the fit did not see."""
    from .util import formula_num, formula_ref, formula_value
    cats = inf['cats']
    raw = inf['raw']

    def lit(nm, v):
        return formula_value(tid, nm, v)
    if len(cats) == 1:
        parts = [f'{lit(cats[0], r[0])}, {formula_num(v)}' for r, v in zip(raw, values)]
        return f'Match({formula_ref(cats[0])}, {", ".join(parts)}, 0)'
    # nested: the first column, then the others
    groups = {}
    for r, v in zip(raw, values):
        groups.setdefault(level_label(r[0]), (r[0], []))[1].append((r[1:], v))

    def inner(k, items):
        if k == len(cats) - 1:
            return f'Match({formula_ref(cats[k])}, ' + ', '.join(f'{lit(cats[k], r[0])}, {formula_num(v)}' for r, v in items) + ', 0)'
        g2 = {}
        for r, v in items:
            g2.setdefault(level_label(r[0]), (r[0], []))[1].append((r[1:], v))
        return f'Match({formula_ref(cats[k])}, ' + ', '.join(f'{lit(cats[k], key)}, {inner(k + 1, its)}' for key, its in g2.values()) + ', 0)'
    return f'Match({formula_ref(cats[0])}, ' + ', '.join(f'{lit(cats[0], key)}, {inner(1, its)}' for key, its in groups.values()) + ', 0)'


def _coef_expr(d, cname):
    from .util import formula_ref
    unit = {nm: d.unit.get(d.alias[nm]) for nm in cname.split('*')}
    return ' * '.join(f'({formula_ref(nm)} / {u})' if u else formula_ref(nm) for nm, u in unit.items())


def _formulas(m, where, tid):
    """Prediction Formula (marginal), Conditional Prediction Formula (the
    BLUPs as Matches of the levels) and Save Simulation Formula (Random
    Normal draws: one per level of each random effect, Col Mean of Random
    Normal() within the level times the square root of its count, and one
    per row for the residual)."""
    d, res = m.d, m.res
    lin = models.formula_linear(d, m.di, res.beta, tid)
    cond = [lin]
    for bb, inf, c in zip(res.blups(), m.ginfo, m.comps):
        for a, cname in enumerate(c.coefs):
            mt = _match_expr(m, inf, bb['u'][:, a], tid)
            cond.append(mt if cname == 'Intercept' else f'{mt} * {_coef_expr(d, cname)}')
    y = m.spec['y'][0]
    inv = models.INVERSE_LINK.get(m.glmm['link']) if m.glmm else None
    F = [{'name': f'Pred Formula {y}', 'expr': models.formula_where(tid, where, inv.format(lin) if inv else lin)},
         {'name': f'Cond Pred Formula {y}', 'expr': models.formula_where(tid, where, inv.format(' + '.join(cond)) if inv else ' + '.join(cond))}]
    return F


def _simulation_formula(m, where, tid, beta=None, theta=None):
    """The model as a formula of random draws (Save Simulation Formula; a
    variance component below zero is drawn as zero, and the repeated
    structures other than Residual are left out: they need correlated
    draws the formula language does not make)."""
    from .util import formula_num, formula_ref
    d = m.d
    b = m.res.beta if beta is None else np.asarray(beta, dtype=float)
    th = m.res.theta if theta is None else np.asarray(theta, dtype=float)
    parts = [models.formula_linear(d, m.di, b, tid)]
    notes = []
    for inf, c in zip(m.ginfo, m.comps):
        cats = inf['cats']
        grp = ', '.join(formula_ref(cn) for cn in cats)
        z = f'Col Mean(Random Normal(), {grp}) * Sqrt(Col Number({formula_ref(cats[0])}, {grp}))'   # one N(0, 1) draw per level
        S = c.sigma(th)
        if c.c == 1:
            v = float(S[0, 0])
            if v <= 0:
                if v < 0:
                    notes.append(f'{inf["label"]}: the variance component is below zero, drawn as zero.')
                continue
            term = f'{formula_num(math.sqrt(v))} * {z}'
            parts.append(term if c.coefs[0] == 'Intercept' else f'{term} * {_coef_expr(d, c.coefs[0])}')
        else:
            w_, Q = np.linalg.eigh(S)
            Lc = np.linalg.cholesky((Q * np.maximum(w_, 0)) @ Q.T + 1e-12 * np.diag(np.diag(S)))
            for a in range(c.c):
                coef = ' + '.join((f'{formula_num(Lc[b_, a])}' if c.coefs[b_] == 'Intercept' else f'{formula_num(Lc[b_, a])} * {_coef_expr(d, c.coefs[b_])}')
                                  for b_ in range(a, c.c) if Lc[b_, a] != 0)
                if coef:
                    parts.append(f'({coef}) * {z.replace("Random Normal()", "Random Normal()", 1)}')
    if m.rs.kind == 'residual':
        s2 = float(th[m.rs.pidx[0]]) if m.rs.fixed_scale is None else m.rs.fixed_scale
        w = f' / Sqrt({formula_ref(m.spec["weight"])})' if m.spec['weight'] else ''
        parts.append(f'Random Normal(0, {formula_num(math.sqrt(s2))}{w})')
    else:
        notes.append(f'The {m.rdesc.get("label", "")} structure needs correlated draws: the residuals are drawn independently with its variance.')
        diag = float(np.mean([th[k] for k in m.rs.pidx if m.pars[k].kind == 'var'] or [1.0]))
        parts.append(f'Random Normal(0, {formula_num(math.sqrt(diag))})')
    return models.formula_where(tid, where, ' + '.join(parts)), notes


@api('mixed.save')
def save(table, y, effects=(), rows=None, where=None, weight=None, freq=None, no_intercept=False, alpha=0.05, center=True, mixed=None,
         table_name='data'):
    """Save Columns of a mixed model for every row whose predictors are
    present: {rows, columns: {name: values}, formulas: [{name, expr}]}."""
    m = _payload_model(table, rows, y, effects, weight, freq, no_intercept, center, mixed)
    idx, _X, cols = _save_values(m, where, alpha)
    sim, notes = _simulation_formula(m, where, table)
    return {'rows': [int(i) for i in idx], 'columns': cols, 'formulas': _formulas(m, where, table),
            'simulation': {'name': f'{m.spec["y"][0]} Simulation Formula', 'expr': sim, 'notes': notes}, 'n_fit': int(len(m.d.df))}


# ---------------------------------------------------------------------------
# Compare Structures, the variogram
# ---------------------------------------------------------------------------

_CAT_KINDS = ('residual', 'uneqvar', 'cs', 'csh', 'ar1', 'arh', 'toep', 'toeph', 'antevar', 'ante', 'un')


@api('mixed.structures')
def structures(table, y, effects=(), rows=None, weight=None, freq=None, no_intercept=False, center=True, mixed=None, kinds=None, table_name='data'):
    """Compare Structures: the model fitted with each repeated structure its
    Repeated and Subject columns allow, by AICc and BIC (the fixed and
    random effects as in the report)."""
    mx0 = dict(mixed or {})
    rep, subj = list(mx0.get('repeated') or []), list(mx0.get('subject') or [])
    spec0 = _mx_spec(y=y, effects=effects, weight=weight, freq=freq, no_intercept=no_intercept, center=center, mixed=mx0)
    base_m = _mixed_model(table, rows, spec0)
    d = base_m.d
    if not rep:
        return {'error': 'Compare Structures needs a Repeated column (and a Subject): choose them in the launch dialog\'s Repeated Structure'}
    cont = all(d.alias[c] not in d.categorical for c in rep)
    if kinds:
        todo = [k for k in kinds if k in _STRUCTS]
    elif len(rep) > 1:
        todo = ['residual'] + [f'sp:{t}' for t in _SP_LABEL] + [f'spn:{t}' for t in _SP_LABEL]
    else:
        todo = list(_CAT_KINDS) if subj else ['residual', 'uneqvar', 'ar1', 'arh']
        if cont:
            todo += ['sp:exp', 'spn:exp']
    out = []
    n_all = len(todo)
    for i, kind in enumerate(todo):
        k, _, t = kind.partition(':')
        opts = dict(mx0, structure=k, **({'sptype': t} if t else {}))
        print(f'smui:progress structures {i} {n_all}', flush=True)
        try:
            m = _mixed_model(table, rows, _mx_spec(y=y, effects=effects, weight=weight, freq=freq, no_intercept=no_intercept, center=center, mixed=opts))
            fs = _fit_stats(m)
            label = _R_LABEL[k] + (f' {_SP_LABEL[t]}' if t else '')
            out.append({'structure': label, 'kind': kind, 'params': fs['q'], 'm2rll': fs['m2rll'], 'm2ll': fs['m2ll'], 'aicc': fs['aicc'], 'bic': fs['bic'],
                        'converged': 'yes' if m.res.converged else 'no', 'current': kind == (mx0.get('structure') or 'residual') + (f':{mx0.get("sptype")}' if k in ('sp', 'spn') else '')})
        except ValueError as e:
            out.append({'structure': _R_LABEL.get(k, k), 'kind': kind, 'error': str(e)})
    print(f'smui:progress structures {n_all} {n_all}', flush=True)
    ok = [r for r in out if 'aicc' in r and np.isfinite(r['aicc'])]
    if ok:
        ba = min(r['aicc'] for r in ok)
        bb = min(r['bic'] for r in ok)
        for r in ok:
            r['best_aicc'] = r['aicc'] == ba
            r['best_bic'] = r['bic'] == bb
    out.sort(key=lambda r: r.get('aicc', float('inf')))
    code = '\n'.join(_mixed_fit_code(base_m, table, table_name, rows) + [
        '# each structure is fitted as above with its own R(th); smaller AICc and BIC are better:',
        '# -2 log L = n log(2 pi) + log|V| + r\'V^-1 r at the REML estimates; k = fixed + covariance parameters',
        'm2ll = n * np.log(2 * np.pi) + f["logdet"] + f["r"] @ f["Vi"] @ f["r"]; k = p + len(th)',
        'print("AICc", m2ll + 2 * k + 2 * k * (k + 1) / (n - k - 1), "BIC", m2ll + k * np.log(n))'])
    return {'rows': out, 'code': code}


def _vario_fns():
    """The semivariograms by the distance and the range, or (the power's) by the
    distance and the correlation at the distance 1, of a sill of 1."""
    return {'pow': lambda h, u: 1 - u ** h, 'exp': lambda h, r: 1 - np.exp(-h / r), 'gau': lambda h, r: 1 - np.exp(-(h / r) ** 2),
            'sph': lambda h, r: np.where(h < r, 1.5 * h / r - 0.5 * (h / r) ** 3, 1.0)}


@api('mixed.variogram')
def variogram(table, y, effects=(), rows=None, weight=None, freq=None, no_intercept=False, center=True, mixed=None, columns=None, curves=None,
              bins=10, table_name='data'):
    """The empirical semivariogram of the marginal residuals y - X b: the
    pairs' distances cut into equal intervals (10, JMP's), the semivariance
    sum (r_i - r_j)^2 / (2 N) of each; pairs within a subject when there is
    one. The fitted structure's curve from its estimates, and the curves
    asked for (AR(1), the spatial types, with a nugget) by weighted least
    squares on the empirical points."""
    m = _payload_model(table, rows, y, effects, weight, freq, no_intercept, center, mixed)
    d, rs = m.d, m.rs
    cols = list(columns or m.opts['repeated'])
    if not cols:
        return {'error': 'the variogram needs the coordinate columns (the Repeated columns, or those you choose)'}
    for c in cols:
        if c not in d.alias:
            return {'error': f'{c} is not in the model: choose it as a Repeated column'}
        if d.alias[c] in d.categorical:
            return {'error': f'{c} is categorical: the variogram takes continuous coordinates'}
    r = (d.df[d.y_alias].to_numpy(float) if not m.glmm else m.y[:len(d.df)]) - m.X0 @ m.res.beta
    sub = rs.sub[:len(d.df)] if rs.kind != 'residual' else np.zeros(len(d.df), dtype=np.int64)
    if m.spec['freq']:
        sub = _cat_codes(d, m.tid, m.opts['subject'])[0] if m.opts['subject'] else np.zeros(len(d.df), dtype=np.int64)
    units = m.rdesc['apart'] if m.rdesc.get('repeated') == cols and 'apart' in m.rdesc else _apart_units(d, cols, sub)
    xy = np.column_stack([_along(d, c, units) for c in cols])
    iu = np.triu_indices(len(r), 1)
    same = sub[iu[0]] == sub[iu[1]]
    dist = np.sqrt(((xy[iu[0]] - xy[iu[1]]) ** 2).sum(-1))[same]
    sq = ((r[iu[0]] - r[iu[1]]) ** 2)[same]
    pos = dist > 0
    dist, sq = dist[pos], sq[pos]
    if not len(dist):
        return {'error': 'no pairs of rows at a distance above zero'}
    hi = float(dist.max())
    nb = int(max(1, min(bins, len(np.unique(dist)))))
    edges = np.linspace(0, hi, nb + 1)
    k = np.minimum(np.searchsorted(edges, dist, side='right') - 1, nb - 1)
    pts = []
    for b in range(nb):
        s_ = k == b
        if s_.any():
            pts.append({'lo': float(edges[b]), 'hi': float(edges[b + 1]), 'h': float(dist[s_].mean()), 'n': int(s_.sum()),
                        'gamma': float(sq[s_].sum() / (2 * s_.sum()))})
    hh = np.linspace(0, hi, 121)
    fns = _vario_fns()
    out_curves = []
    th = m.res.theta
    if rs.kind in ('sp', 'spn', 'ar1'):
        if rs.kind == 'ar1':
            rho, s2 = th[rs.pidx[0]], th[rs.pidx[1]]
            g = s2 * (1 - (rs._spatial(hh, rho, False)[0] if rs.by_range else np.power(rho, hh))) if rho > 0 else s2 * np.ones_like(hh)
            lab = 'AR(1) (the fit)'
        else:
            rho = th[rs.pidx[0]]
            s2 = th[rs.pidx[-1]]
            nug = th[rs.pidx[1]] * s2 if rs.kind == 'spn' else 0.0
            g = s2 * (1 - rs._spatial(hh, rho, False)[0]) + nug
            lab = f'{_SP_LABEL[rs.sptype]}{" with nugget" if rs.kind == "spn" else ""} (the fit)'
        g = np.where(hh > 0, g, 0.0)
        out_curves.append({'label': lab, 'h': hh, 'gamma': g, 'fit': True})
    from scipy.optimize import least_squares
    H = np.array([p_['h'] for p_ in pts])
    G = np.array([p_['gamma'] for p_ in pts])
    Wt = np.sqrt(np.array([p_['n'] for p_ in pts], dtype=float))
    for cv in curves or []:
        kind, _, t = str(cv).partition(':')
        t = t or 'exp'
        if kind == 'ar1':
            t = 'pow'
        nug = kind == 'spn'
        f = fns.get(t)
        if f is None or len(H) < (3 if nug else 2):
            continue
        # in units of the middle of the distances and of the greatest semivariance, whatever these are measured in
        # (a power by the unit of distance: the correlation at the middle of the distances is what is fitted)
        far, most = float(np.median(H)), float(G.max())
        if not (far > 0 and most > 0):
            continue
        x0 = [0.5 if t == 'pow' else 1.0, 1.0] + ([0.1] if nug else [])
        lb = [1e-6, 0.0, 0.0] if nug else [1e-6, 0.0]
        ub = [1 - 1e-9 if t == 'pow' else np.inf, np.inf, np.inf] if nug else [1 - 1e-9 if t == 'pow' else np.inf, np.inf]

        def resid(p_, f=f, nug=nug):
            return Wt * (p_[1] * f(H / far, p_[0]) + (p_[2] if nug else 0.0) - G / most)
        try:
            sol = least_squares(resid, x0, bounds=(lb, ub))
            p_ = sol.x
            g = most * (p_[1] * f(hh / far, p_[0]) + (p_[2] if nug else 0.0))
            g = np.where(hh > 0, g, 0.0)
            out_curves.append({'label': ('AR(1)' if kind == 'ar1' else _SP_LABEL[t]) + (' with nugget' if nug else ''), 'h': hh, 'gamma': g, 'fit': False,
                               'params': {'range': float(p_[0]) ** (1 / far) if t == 'pow' else float(p_[0]) * far,
                                           'sill': float(p_[1] + (p_[2] if nug else 0)) * most, 'nugget': float(p_[2]) * most if nug else 0.0}})
        except Exception:
            continue
    code = _vario_code(m, table, table_name, rows, cols, nb, units)
    return {'points': pts, 'curves': out_curves, 'columns': cols, 'units': {c: _APART[u] for c, u in units.items()}, 'plot_code': code}


def _vario_code(m, table, table_name, rows, cols, nb, units):
    L = [ln for ln in _mixed_fit_code(m, table, table_name, rows, [PLT]) if not ln.startswith('print(')]
    subj = m.opts['subject'] if m.rs.kind != 'residual' else []
    L += ['r = y - X @ beta   # the marginal residuals',
          f'xy = {_coords_code(cols, units)}' + _said_units(units, '   #'),
          (f'sub_ = codes({J(subj)})' if subj else 'sub_ = np.zeros(len(r), dtype=int)'),
          'i, j = np.triu_indices(len(r), 1); keep = sub_[i] == sub_[j]',
          'dist = np.sqrt(((xy[i] - xy[j]) ** 2).sum(-1))[keep]; sq = ((r[i] - r[j]) ** 2)[keep]',
          'sq, dist = sq[dist > 0], dist[dist > 0]',
          f'edges = np.linspace(0, dist.max(), {nb} + 1); k = np.minimum(np.searchsorted(edges, dist, side="right") - 1, {nb - 1})',
          f'h = [dist[k == b].mean() for b in range({nb}) if (k == b).any()]',
          f'gamma = [sq[k == b].sum() / (2 * (k == b).sum()) for b in range({nb}) if (k == b).any()]',
          'fig, ax = plt.subplots(figsize=(5.2, 3.6))',
          'ax.plot(h, gamma, "o", color="#2f6690")']
    rs = m.rs
    if rs.kind in ('sp', 'spn'):
        f = {'pow': 'np.exp(-hh / rho)', 'exp': 'np.exp(-hh / rho)', 'gau': 'np.exp(-(hh / rho) ** 2)',
             'sph': 'np.where(hh < rho, 1 - 1.5 * hh / rho + 0.5 * (hh / rho) ** 3, 0.0)'}[rs.sptype]
        L += ['hh = np.linspace(0, dist.max(), 121); rho, s2 = th[nG], th[-1]',
              f'g = np.where(hh > 0, s2 * (1 - {f})' + (' + th[nG + 1] * s2' if rs.kind == 'spn' else '') + ', 0.0)' + ('   # the nugget: scaled by the residual' if rs.kind == 'spn' else ''),
              f'ax.plot(hh, g, color="{FIT}", linewidth=1.4)']
    elif rs.kind == 'ar1':
        rho = m.res.theta[rs.range_at] if rs.by_range else m.res.theta[rs.pidx[0]]
        f = 's2' if not rho > 0 else 's2 * (1 - np.exp(-hh / r))' if rs.by_range else 's2 * (1 - rho ** hh)'
        L += [f'hh = np.linspace(0, dist.max(), 121); {"r" if rs.by_range else "rho"}, s2 = th[nG], th[-1]',
              f'ax.plot(hh, np.where(hh > 0, {f}, 0.0), color="{FIT}", linewidth=1.4)']
    along = ', '.join(c + (_said_units({c: units[c]}, ', in').replace(f'{one_line(c)} in ', '') if c in units else '') for c in cols)
    L += [f'ax.set_xlabel({J("Distance (" + along + ")")}); ax.set_ylabel("Semivariance"); ax.set_title({J(m.spec["y"][0] + " variogram")})', 'plt.show()']
    return '\n'.join(L)


# ---------------------------------------------------------------------------
# Simulate: responses from the model (the parameters as given), refitted
# ---------------------------------------------------------------------------

def _true_theta(m, theta=None):
    """The covariance parameters a simulation draws with, given as the reports
    have them, as the engine has them, and the same in the engine's own
    coordinates: the fit's (both as it holds them), where none are given or
    where those given are the fit's. One of several that is the fit's is taken
    as the fit has it too: a rho by the year, of rows a minute apart, is 0 in
    the report, and its range is not."""
    given = m.res.said if theta is None else np.asarray(theta, dtype=float)
    if len(given) != len(m.pars):
        return given, given
    if np.allclose(given, m.res.said, rtol=1e-13, atol=0):
        return _at(m.res)
    th = np.array([t if v == s else p.meant(v) for p, v, s, t in zip(m.pars, given, m.res.said, m.res.theta)])
    if _power(m) and th[m.rs.range_at] == 0:
        th = _without_range(m.eng, th)
    Bi = m.eng.own()[2]
    return th, th if Bi is None else Bi @ th


def _sqrt_parts(m, eng, both):
    """The symmetric square roots that draw e ~ N(0, V), of the covariance
    parameters both (_true_theta): one per block of V's block-diagonal part B
    (the same, row for row, as the square root of the whole of B, in any order
    of the rows), and G's of the crossed random effects (their variances at or
    above zero) with their matrix: of an effect whose columns lie far from
    zero, those of columns of its own, as the code has them."""
    from scipy import linalg as sla, sparse
    roots = []
    theta, at = both
    own, far = eng.own()[0], _code_own(m)[1]
    for g, rows in enumerate(own.grows):
        R, _ = own.rs.block(at, own.gr[g])
        V = R.copy()
        for k, D in own.gd[g]:
            V += at[k] * D
        w, Q = np.linalg.eigh(V)
        roots.append(np.einsum('bij,bj,bkj->bik', Q, np.sqrt(np.maximum(w, 0)), Q))
    Gh = Zl = None
    if eng.ql:
        low = [(own.comps[i], at) if i in far else (eng.comps[i], theta) for i in eng.low]
        w, Q = np.linalg.eigh(sla.block_diag(*[np.kron(np.eye(c.nl), c.sigma(t)) for c, t in low]))
        if w.min() < -1e-10 * abs(w).max():
            raise ValueError('a crossed random effect has a variance below zero: it cannot be drawn apart (give it zero or more)')
        Gh, Zl = (Q * np.sqrt(np.maximum(w, 0))) @ Q.T, sparse.hstack([c.sparse() for c, _t in low], format='csr')
    return roots, Gh, Zl


def _draw(eng, parts, rng):
    """e = B^(1/2) z1 + Zl G^(1/2) z2, z1 over the rows (in their order) and
    z2 over the crossed effects' levels, from rng."""
    roots, Gh, Zl = parts
    z = rng.standard_normal(eng.n)
    e = np.zeros(eng.n)
    for Rh, rows in zip(roots, eng.grows):
        e[rows] = np.einsum('bij,bj->bi', Rh, z[rows])
    if Gh is not None:
        e += np.asarray(Zl @ (Gh @ rng.standard_normal(Gh.shape[0]))).reshape(-1)
    return e


@api('mixed.simulate')
def simulate(table, y, effects=(), rows=None, weight=None, freq=None, no_intercept=False, alpha=0.05, center=True, mixed=None, beta=None, theta=None,
             n=25, seed=1, start=0, table_name='data'):
    """Simulate (one chunk of n samples): y* = X b + e, e ~ N(0, V(theta)),
    b and theta as given (the report's parameterization; the fit's by
    default), each sample refitted as the report fits it; the p-values of
    the Fixed Effects Tests and the parameter estimates, and whether each
    interval covers the true value. Sample k (start, start + 1, ...) draws
    from the seed (seed, k): the samples do not depend on how many are asked
    for at once. The draws: the symmetric square root of V's blocks times
    normal deviates (and of G for crossed effects), as the code shows."""
    m = _payload_model(table, rows, y, effects, weight, freq, no_intercept, center, mixed)
    if m.glmm:
        return {'error': 'Simulate is for the linear mixed models here (not the generalized ones)'}
    method = m.opts['ddfm']
    p = len(m.fe_names)
    T = m.T if m.T is not None else np.eye(p)
    bJ = np.asarray(beta, dtype=float) if beta is not None else None
    # the report's order and parameterization back to the fit's
    if bJ is not None:
        full = np.zeros(p)
        full[m.order] = bJ
        b_true = np.linalg.solve(T, full)
    else:
        b_true = m.res.beta.copy()
    both = th_true, at = _true_theta(m, theta)
    if len(th_true) != len(m.pars) or len(b_true) != p:
        return {'error': 'give a value for every fixed effect and every covariance parameter'}
    th_said = m.res.said if theta is None else np.asarray(theta, dtype=float)
    eng0 = m.eng
    if eng0.own()[0].evaluate(at, 0) is None:
        far = [c.coefs[-1] for i, c in enumerate(m.comps) if i in _code_own(m)[1]]
        return {'error': 'these covariance parameters do not give a positive definite covariance of the rows'
                         + (f': the variance of the intercepts is that at {far[0]} = 0, far from the rows, and has to fit the slopes\' to many digits (a column with its mean subtracted needs no such care)' if far else '')}
    try:
        parts = _sqrt_parts(m, eng0, both)
    except ValueError as e:
        return {'error': str(e)}
    mean = m.X @ b_true
    bJtrue = (T @ b_true)[m.order]
    tests = {e['label']: [] for e in m.d.effects if len(_effect_L(m, e))}
    terms = {_tlabel(m.d, m.fe_names[j]): [] for j in m.order}
    cover = {k: [] for k in terms}
    est_ = {k: [] for k in terms}
    cp = {pp.label: [] for pp in m.pars}
    cp_cover = {pp.label: [] for pp in m.pars}
    failed = 0
    import copy
    for i in range(int(n)):
        rng = np.random.default_rng([int(seed), int(start) + i])      # each sample its own seed
        ys_ = mean + _draw(eng0, parts, rng)
        eng = copy.copy(eng0)
        eng.take(ys_)
        try:
            res = _fit(eng, m.pars, both)
        except ValueError:
            failed += 1
            continue
        m2 = copy.copy(m)
        m2.res, m2.eng, m2.y = res, eng, ys_
        for r in _test_rows(m2, method):
            tests[r['source']].append(r['p'])
        for (lab, bt), r in zip(zip(terms, bJtrue), _fixed_rows(m2, alpha, method)):
            terms[lab].append(r['p'])
            est_[lab].append(r['estimate'])
            cover[lab].append(1.0 if r['lower'] <= bt <= r['upper'] else 0.0)
        z = float(stats.norm.ppf(1 - alpha / 2))
        for k, pp in enumerate(m.pars):
            v = float(res.said[k])
            cp[pp.label].append(v)
            se = _se_of(res, k)
            if se:
                lo, hi = (_satt_ci(v, se, alpha) if pp.kind == 'var' and (pp.side == 'R' or pp.tr == 'nonneg') else (v - z * se, v + z * se))
                cp_cover[pp.label].append(1.0 if lo is not None and lo <= th_said[k] <= hi else 0.0)
    return {'tests': tests, 'terms': terms, 'cover': cover, 'estimates': est_, 'covparms': cp, 'cp_cover': cp_cover, 'failed': failed, 'n': int(n),
            'true': {'beta': bJtrue, 'theta': th_said, 'terms': list(terms), 'params': [pp.label for pp in m.pars]}}


def _wilson(k, n, alpha=0.05):
    if n == 0:
        return None, None
    z = float(stats.norm.ppf(1 - alpha / 2))
    ph = k / n
    den = 1 + z * z / n
    c = (ph + z * z / (2 * n)) / den
    h = z * math.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n)) / den
    return max(0.0, c - h), min(1.0, c + h)


@api('mixed.power')
def power(results=None, levels=(0.01, 0.05, 0.10, 0.20), alpha=0.05, conf=0.95):
    """The Simulate report from the samples' results (mixed.simulate's, joined):
    the rejection rate of each test at each alpha with its Wilson interval,
    and the intervals' coverage."""
    R = results or {}
    rows = []
    for kind, block in (('Fixed Effects Tests', R.get('tests') or {}), ('Fixed Effects Parameter Estimates', R.get('terms') or {})):
        for name, ps in block.items():
            ps = np.array([np.nan if v is None else v for v in ps], dtype=float)
            ps = ps[np.isfinite(ps)]
            for a in levels:
                k = int(np.sum(ps < a))
                lo, hi = _wilson(k, len(ps), 1 - conf)
                rows.append({'report': kind, 'term': name, 'alpha': a, 'rate': k / len(ps) if len(ps) else None, 'lower': lo, 'upper': hi, 'n': len(ps)})
    cov_rows = []
    truth = R.get('true') or {}
    for name, hits in (R.get('cover') or {}).items():
        h = np.array(hits, dtype=float)
        k = int(h.sum())
        lo, hi = _wilson(k, len(h), 1 - conf)
        ests = np.array((R.get('estimates') or {}).get(name) or [], dtype=float)
        tv = truth.get('beta')[truth.get('terms').index(name)] if truth.get('terms') and name in truth.get('terms') else None
        cov_rows.append({'param': name, 'kind': 'fixed', 'true': tv, 'mean': float(ests.mean()) if len(ests) else None,
                         'sd': float(ests.std(ddof=1)) if len(ests) > 1 else None, 'coverage': k / len(h) if len(h) else None, 'lower': lo, 'upper': hi,
                         'n': len(h)})
    for name, hits in (R.get('cp_cover') or {}).items():
        h = np.array(hits, dtype=float)
        k = int(h.sum())
        lo, hi = _wilson(k, len(h), 1 - conf)
        ests = np.array((R.get('covparms') or {}).get(name) or [], dtype=float)
        params = truth.get('params') or []
        tv = truth.get('theta')[params.index(name)] if name in params else None
        cov_rows.append({'param': name, 'kind': 'covariance', 'true': tv, 'mean': float(ests.mean()) if len(ests) else None,
                         'sd': float(ests.std(ddof=1)) if len(ests) > 1 else None, 'coverage': k / len(h) if len(h) else None, 'lower': lo, 'upper': hi,
                         'n': len(h)})
    return {'power': rows, 'coverage': cov_rows, 'levels': list(levels)}


def _simulate_code(m, table, table_name, rows, alpha, beta, theta, n, seed):
    """Simulate as code: the same draws (each sample's seed, the square
    roots of V's blocks and of G's crossed part), each sample refitted by the
    code's REML and Kenward-Roger (or Satterthwaite) tests."""
    L = _mixed_fit_code(m, table, table_name, rows, full=True, alpha=alpha, tables=False, refit=True)
    eng = m.eng
    p = len(m.fe_names)
    T = m.T if m.T is not None else np.eye(p)
    Tm = T[m.order]
    low = set(eng.low)
    own_x, own_z = _code_own(m)
    L.append(f'Tm = np.array({J([[float(f"{v:.15g}") for v in r] for r in Tm])}){" @ T" if own_x else ""}   # the report\'s parameters from the fit\'s')
    L.append(f'b_true = np.linalg.solve(Tm, np.array({J([float(v) for v in beta])}))   # the true fixed effects (the report\'s coding) in the fit\'s')
    L.append(f'theta_true = np.array({J([float(v) for v in _code_theta(m, _true_theta(m, theta))])})   # the true covariance parameters, in the order of names'
             + (f' ({_code_said(m).replace("th", "theta_true")}: the report\'s)' if own_z or _power(m) else ''))
    if m.rs.by_range:
        begin = [t for i, t in enumerate(_starts(eng, _true_theta(m, theta))) if i == 0 or not t[2]]
        L.append(f'starts = np.array({J([[float(f"{v:.6g}") for v in _code_theta(m, t)] for t in begin])})   # where the search begins in each sample: the likelihood of such a range can have several maxima')
    lowk = [k for i in sorted(low) for k in m.comps[i].pidx]
    L.append(f'low = {J(lowk)}   # the crossed random effects\' parameters, drawn apart from the rest of V (as the report does)')
    L += ['th_B = theta_true.copy(); th_B[low] = 0   # V without the crossed random effects: block diagonal',
          'w_, Q_ = np.linalg.eigh(V(th_B)); Bh = (Q_ * np.sqrt(np.maximum(w_, 0))) @ Q_.T   # its symmetric square root']
    if low:
        zi = [m.comps.index(m.comps[i]) for i in sorted(low)]
        several = any(m.comps[i].c > 1 for i in low)
        if several:
            zl = [f'np.stack(Zs[{i}], axis=2)' for i in zi]
            L += [f'Zl = np.hstack([v.reshape(n, -1) for v in [{", ".join(zl)}]])   # the crossed effects\' levels (a level\'s coefficients together)']
        else:
            L += [f'Zl = np.hstack([np.hstack(Zs[i]) for i in {J(zi)}])   # the crossed effects\' levels (a coefficient\'s columns together)']
        L += ['G = np.zeros((Zl.shape[1], Zl.shape[1])); o = 0']
        for i in sorted(low):
            c = m.comps[i]
            if c.c == 1:
                L.append(f'G[o:o + {c.q}, o:o + {c.q}] = theta_true[{c.pidx[0]}] * np.eye({c.q}); o += {c.q}')
            else:
                L.append(f'G[o:o + {c.q}, o:o + {c.q}] = np.kron(np.eye({c.nl}), unvech(theta_true[{c.pidx[0]}:{c.pidx[0] + len(c.pidx)}], {c.c})); o += {c.q}')
        L += ['w2, Q2 = np.linalg.eigh(G); Gh = (Q2 * np.sqrt(np.maximum(w2, 0))) @ Q2.T']
    tests = []
    for e in m.d.effects:
        cols = [m.fe_names.index(t) for t in e.get('terms', []) if t in m.fe_names]
        if cols:
            tests.append((e['label'], cols))
    L.append(f'effects = {J([[lab, cols] for lab, cols in tests])}')
    yc = 'yc' if eng.y0 else 'y'
    L += ['pvals = {lab: [] for lab, _ in effects}',
          f'{yc}0 = {yc}',
          f'for s in range({int(n)}):',
          f'    rng = np.random.default_rng([{int(seed)}, s])   # each sample its own seed',
          '    e = Bh @ rng.standard_normal(n)' + (' + Zl @ (Gh @ rng.standard_normal(Gh.shape[0]))' if low else ''),
          f'    {yc} = X @ b_true + e' + (' - y.mean()' if eng.y0 else ''),
          ('    th_s, f_s = fit_reml(theta_true.copy())' if not m.rs.by_range else
           '    th_s, f_s = min((fit_reml(t) for t in starts), key=lambda v: v[1]["m2"])'),
          '    PhiA_s, ddf_s, _W, _free, C_s = inference(th_s, f_s)',
          '    for lab, cols in effects:',
          f'        Lm = {"T" if own_x else "np.eye(p)"}[cols]; q = np.linalg.matrix_rank(Lm @ C_s @ Lm.T); lam, dfd = ddf_s(Lm)',
          '        F = lam * (Lm @ f_s["b"]) @ np.linalg.pinv(Lm @ PhiA_s @ Lm.T) @ (Lm @ f_s["b"]) / q',
          '        pvals[lab].append(stats.f.sf(F, q, dfd))',
          f'{yc} = {yc}0',
          'for lab, ps in pvals.items():   # the rejection rates',
          '    print(lab, [np.mean(np.array(ps) < a) for a in (0.01, 0.05, 0.1, 0.2)])']
    return '\n'.join(L)


@api('mixed.simulate_code')
def simulate_code(table, y, effects=(), rows=None, weight=None, freq=None, no_intercept=False, alpha=0.05, center=True, mixed=None, beta=None, theta=None,
                  n=25, seed=1, table_name='data'):
    m = _payload_model(table, rows, y, effects, weight, freq, no_intercept, center, mixed)
    return {'code': _simulate_code(m, table, table_name, rows, alpha, beta if beta is not None else [r['estimate'] for r in _fixed_rows(m, alpha, m.opts['ddfm'])],
                                   theta if theta is not None else list(m.res.said), n, seed)}


# ---------------------------------------------------------------------------
# the likelihood ratio, the Skeleton ANOVA, profile-likelihood intervals
# ---------------------------------------------------------------------------

@api('mixed.lrt')
def lrt(chisq=0.0, df=1, mixture=False):
    """Compare Models: the likelihood ratio's p-value on df degrees of freedom,
    and for a variance component tested at zero the 50:50 mixture of chi2(0)
    and chi2(1) (Self and Liang 1987): half the chi2(1) p-value."""
    x = max(float(chisq), 0.0)
    p = float(stats.chi2.sf(x, int(df)))
    out = {'p': p, 'code': '\n'.join(['from scipy import stats', f'x, df = {x!r}, {int(df)}   # the difference of the -2 log likelihoods, of the parameters',
                                      'print(stats.chi2.sf(x, df))' + ('   # and the 50:50 mixture of chi2(0) and chi2(1):' if mixture else ''),
                                      *(['print(0.5 * stats.chi2.sf(x, 1))'] if mixture else [])])}
    if mixture:
        out['p_mix'] = 0.5 * float(stats.chi2.sf(x, 1)) if x > 0 else 1.0
    return out


def _rank(M):
    if M.shape[1] == 0:
        return 0
    size = models.uneven(M)
    s = np.linalg.svd(M if size is None else M / size, compute_uv=False)
    return int(np.sum(s > s.max() * max(M.shape) * np.finfo(float).eps * 10)) if len(s) else 0


@api('mixed.skeleton')
def skeleton(table, y, effects=(), rows=None, weight=None, freq=None, no_intercept=False, center=True, mixed=None, table_name='data'):
    """The Skeleton ANOVA: the degrees of freedom of each source, the rank it
    adds to the design in the model's order (the intercept, the fixed
    effects, the random effects), and the residual's; warnings for a random
    effect that adds nothing (confounded with a fixed effect or an earlier
    random one) or that leaves the residual nothing (confounded with it)."""
    m = _payload_model(table, rows, y, effects, weight, freq, no_intercept, center, mixed)
    X = m.X0 @ models.own_parts(m.X0)         # (the same ranks, of columns far from zero too)
    n = len(X)
    names = m.fe_names
    rows_out, warn = [], []
    cur = np.zeros((n, 0))
    if 'Intercept' in names:
        cur = X[:, [names.index('Intercept')]]
    for e in m.d.effects:
        cols = [names.index(t) for t in e.get('terms', []) if t in names]
        if not cols:
            continue
        new = np.hstack([cur, X[:, cols]])
        rows_out.append({'source': e['label'], 'kind': 'Fixed', 'df': _rank(new) - _rank(cur)})
        cur = new
    for c, inf in zip(m.comps, m.ginfo):
        Z = np.zeros((len(m.d.df), c.q))
        ok = c.codes0 >= 0
        vals = c.vals0 @ models.own_parts(c.vals0[ok])
        for a in range(c.c):
            Z[np.arange(len(m.d.df))[ok], c.codes0[ok] * c.c + a] = vals[ok, a]
        new = np.hstack([cur, Z])
        dfv = _rank(new) - _rank(cur)
        rows_out.append({'source': inf['label'], 'kind': 'Random', 'df': dfv})
        if dfv == 0:
            warn.append(f'{inf["label"]} adds no degrees of freedom: it is confounded with the effects before it (its levels are those of a fixed effect, or of another random effect), so its variance cannot be told apart.')
        elif _rank(new) == n:
            warn.append(f'{inf["label"]} leaves the residual no degrees of freedom: it is confounded with the residual (each of its levels is a single row, or the rows that share a level share every other effect too); take it out of the model.')
        cur = new
    res_df = n - _rank(cur)
    rows_out.append({'source': 'Residual', 'kind': 'Residual', 'df': res_df})
    rows_out.append({'source': 'Total', 'kind': '', 'df': n - (1 if 'Intercept' in names else 0)})
    code = '\n'.join(_mixed_fit_code(m, table, table_name, rows)[:-1] + [
        'rank = lambda M: np.linalg.matrix_rank(M) if M.shape[1] else 0',
        f'cur = X[:, [{names.index("Intercept")}]]' if 'Intercept' in names else 'cur = np.zeros((n, 0))',
        f'for lab, cols in {J([[e["label"], [names.index(t) for t in e.get("terms", []) if t in names]] for e in m.d.effects])}:   # the fixed effects, in order',
        '    new = np.hstack([cur, X[:, cols]]); print(lab, rank(new) - rank(cur)); cur = new',
        f'for lab, Zc in zip({J([inf["label"] for inf in m.ginfo])}, Zs):   # then the random effects',
        '    new = np.hstack([cur] + Zc); print(lab, rank(new) - rank(cur)); cur = new',
        'print("Residual", n - rank(cur))'])
    return {'rows': rows_out, 'warnings': warn, 'code': code}


@api('mixed.profile_ci')
def profile_ci(table, y, effects=(), rows=None, weight=None, freq=None, no_intercept=False, alpha=0.05, center=True, mixed=None, table_name='data'):
    """Profile-likelihood intervals of the covariance parameters: where
    -2 log L_R, maximized over the others with the parameter fixed, rises
    by the chi2(1) quantile above its minimum (a limit is missing where V
    stops being positive definite, or a variance reaches zero, first)."""
    m = _payload_model(table, rows, y, effects, weight, freq, no_intercept, center, mixed)
    if m.glmm:
        return {'error': 'profile-likelihood intervals are for the linear mixed models here'}
    res, eng, pars = m.res, m.eng, m.pars
    target = -2 * res.ll + float(stats.chi2.ppf(1 - alpha, 1))
    tr = _Trans.of(eng, pars)
    z = float(stats.norm.ppf(1 - alpha / 2))
    out = []
    total = len(pars)
    sizes = eng.sizes()
    for k, pp in enumerate(pars):
        print(f'smui:progress profile {k} {total}', flush=True)
        est, said = float(res.theta[k]), float(res.said[k])          # (the steps are taken in the engine's parameter)
        se = float(math.sqrt(max(res.Wcov[k, k], 0.0)))
        w = _se_of(res, k)
        row = {'param': pp.label, 'estimate': said, 'lower': None, 'upper': None, 'wald_lower': said - z * w if w else None, 'wald_upper': said + z * w if w else None}
        if k in res.boundary or not se or k in tr.in_group:
            out.append(row)
            continue
        lo_ok = pp.tr in ('free', 'nonneg') or pp.kind in ('cov',)
        warm = [_at(res)[1]]          # (in the engine's own coordinates; this parameter is the same in both)

        def prof(t):
            th0 = warm[0].copy()
            th0[k] = t
            if pp.tr == 'log' and t <= 0 and not (pp.power and eng.rs.both and t < 0):
                return None
            if pp.tr == 'nonneg' and t < 0:
                return None
            if pp.tr in ('tanh',) and abs(t) >= 1:
                return None
            try:
                th, E, _c, _i, _h = _search(eng, th0, tr, fixed=(k,), maxit=100)
            except Exception:
                return None
            if E is None:
                return None
            warm[0] = np.array(E['theta'], dtype=float)
            return -2 * E['ll']

        for side in (-1, 1):
            step = se
            a = est
            b = None
            for _ in range(80):
                t = a + side * step
                ft = prof(t)
                if ft is None:
                    # past the positive definite region (or a variance's zero): a shorter step from the last good point
                    step *= 0.5
                    if step < 1e-8 * max(sizes[k], abs(est)):
                        break
                    continue
                if ft >= target:
                    b = (t, ft)
                    break
                a = t
                step *= 1.6
            warm[0] = _at(res)[1]
            if b is None:
                if side < 0 and not lo_ok and pp.tr == 'log':
                    row['lower'] = None
                continue
            lo_t, hi_t = (a, b[0]) if side > 0 else (b[0], a)
            for _ in range(60):
                mid = 0.5 * (lo_t + hi_t)
                fm = prof(mid)
                if fm is None:
                    break
                if (fm >= target) == (side > 0):
                    hi_t = mid
                else:
                    lo_t = mid
                if abs(hi_t - lo_t) < 1e-7 * max(sizes[k], abs(est)):
                    break
            row['upper' if side > 0 else 'lower'] = pp.said(0.5 * (lo_t + hi_t))
            warm[0] = _at(res)[1]
        out.append(row)
    print(f'smui:progress profile {total} {total}', flush=True)
    code = '\n'.join([ln for ln in _mixed_fit_code(m, table, table_name, rows) if not ln.startswith('print(')] + [
        f'target = f["m2"] + stats.chi2.ppf(1 - {alpha!r}, 1)   # the profile rises by the chi-square quantile',
        'from scipy.optimize import brentq, minimize',
        'def profile(k, t):   # -2 log L_R with th[k] = t, the other parameters at their best',
        '    free_ = [j for j in range(len(th)) if j != k]',
        '    def obj(v):',
        '        t_ = th.copy(); t_[free_] = v; t_[k] = t; r = reml(t_)',
        '        return r["m2"] if r is not None else 1e300',
        '    return minimize(obj, th[free_], method="Nelder-Mead", options={"xatol": 1e-9, "fatol": 1e-10, "maxiter": 20000}).fun if free_ else obj([])',
        'for k, nm in enumerate(names):',
        '    se = np.sqrt(W[k, k]) if "W" in dir() else None',
        f'    print(nm, {_code_said(m)}[k])' if _code_said(m) != 'B @ th' else '    print(nm, (B @ th)[k])'])
    return {'rows': out, 'code': code}


# ---------------------------------------------------------------------------
# the Conditional Profiler: the random effects' levels as factors
# ---------------------------------------------------------------------------

def _cond_build(table, rows=None, alpha=0.05, ys=None, **model):
    spec = _mx_spec(**{k: v for k, v in model.items() if k in ('y', 'effects', 'weight', 'freq', 'no_intercept', 'center', 'mixed')})
    m = _mixed_model(table, rows, spec)
    d = m.d
    facs = _factors(d)
    have = {f['name'] for f in facs}
    extra = []
    for inf, c in zip(m.ginfo, m.comps):
        for nm in inf['cats']:
            if nm not in have:
                a = d.alias[nm]
                extra.append({'name': nm, 'type': 'categorical', 'levels': list(d.levels[a]), 'labels': [data.level_label(table, nm, v, level_label(v)) for v in d.levels[a]]})
                have.add(nm)
        for cname in c.coefs:
            if cname != 'Intercept':
                for nm in cname.split('*'):
                    if nm not in have:
                        x = d.df[d.alias[nm]].to_numpy(float)
                        extra.append({'name': nm, 'type': 'continuous', 'min': float(x.min()), 'max': float(x.max()), 'mean': float(x.mean())})
                        have.add(nm)
    allf = facs + extra
    bl = m.res.blups()
    name = m.spec['y'][0]
    inv = _LINKS[m.glmm['link']][1] if m.glmm else None

    def run(settings):
        L = m.coder.rows([_setting(d, s) for s in settings])
        pred = L @ m.res.beta
        for b, inf, c in zip(bl, m.ginfo, m.comps):
            pos = {tuple(level_label(v) for v in r): i for i, r in enumerate(inf['raw'])}
            for i, s in enumerate(settings):
                key = tuple(level_label(s.get(nm)) for nm in inf['cats'])
                li = pos.get(key)
                if li is None:
                    continue
                for a, cname in enumerate(c.coefs):
                    v = 1.0
                    if cname != 'Intercept':
                        for nm in cname.split('*'):
                            xv = s.get(nm)
                            v *= (float(xv) if xv is not None else float(d.df[d.alias[nm]].mean())) / d.unit.get(d.alias[nm], 1)
                    pred[i] += b['u'][li, a] * v
        return [{'name': f'{name} (conditional)', 'pred': inv(pred) if inv else pred, 'lower': None, 'upper': None, 'bounded': bool(m.glmm and m.glmm['dist'] == 'binomial')}]
    observed = {}
    for f in allf:
        a = d.alias[f['name']]
        observed[f['name']] = [None if v is None or (isinstance(v, float) and math.isnan(v)) else (v.item() if hasattr(v, 'item') else v) for v in d.df[a].astype(object)]
    return profile_mod.Predictor(allf, run, observed)


profile_mod.expose('mixedcond', _cond_build, alpha=True)


# ---------------------------------------------------------------------------
# Indicator Parameterization Estimates
# ---------------------------------------------------------------------------

_SUM = re.compile(r'C\((v\d+), Sum\)')


def _indicator_rhs(d):
    """The fixed effects with every categorical factor coded 0/1, its last
    level the reference (SAS GLM's parameterization, as JMP's Indicator
    Parameterization Estimates), over _indicator_frame(d); continuous columns
    as in the report."""
    return _SUM.sub(lambda mo: f'C({mo.group(1)}, Treatment)', d.rhs)


def _indicator_frame(d):
    """The design's frame with each categorical column's last level first,
    so that Treatment coding makes it the reference: no level's text goes
    into the formula (a level from the table may hold brackets and quotes,
    which the names of patsy's columns would then carry)."""
    df = d.df.copy()
    for a in d.categorical:
        if a in df and isinstance(df[a].dtype, pd.CategoricalDtype) and len(df[a].cat.categories) > 1:
            cats = list(df[a].cat.categories)
            df[a] = df[a].cat.reorder_categories(cats[-1:] + cats[:-1])
    return df


@api('mixed.indicator')
def indicator(table, y, effects=(), rows=None, weight=None, freq=None, no_intercept=False, alpha=0.05, center=True, mixed=None, table_name='data'):
    """The fixed effects' estimates in the indicator coding: the same fit, the
    estimates b_ind = M b with X_ind M = X (both designs span the same
    columns), their covariance M C M' (Kenward-Roger's or the model-based
    one) and each estimate's own df."""
    import patsy
    m = _payload_model(table, rows, y, effects, weight, freq, no_intercept, center, mixed)
    d = m.d
    rhs = _indicator_rhs(d)
    Xi = patsy.dmatrix(rhs, _indicator_frame(d), return_type='dataframe')
    names = list(Xi.columns)
    Xi = np.asarray(Xi, dtype=float)
    # M and its rows are of the engine's columns, which lie at right angles however far from zero the model's do
    Ui, Xo = models.own_parts(Xi), m.X0 @ m.eng.C
    K = models.lstsq(Xi @ Ui, Xo)[0]
    noise = 64 * np.finfo(float).eps * np.abs(m.X0).max(axis=0) @ np.abs(m.eng.C)          # (the model's columns are larger than their own parts far from zero)
    if np.any(np.abs(Xi @ Ui @ K - Xo).max(axis=0) > 1e-8 * np.abs(Xo).max(axis=0) + noise):
        return {'error': 'the indicator coding spans other columns than the report\'s design here (an interaction without its main effects)'}
    method = m.opts['ddfm']
    M = Ui @ K
    b = M @ np.linalg.solve(m.eng.C, m.res.beta)
    V = m.res.var(M, method, own=True)
    out = []
    for j, nm in enumerate(names):
        se = float(math.sqrt(max(V[j, j], 0.0)))
        df = _df_of(m, M[j], own=True)
        t = b[j] / se if se > 0 else float('nan')
        tc = _tq(alpha, df)
        out.append({'term': d.label(nm), 'estimate': float(b[j]), 'se': se, 'dfden': df, 't': t,
                    'p': float(2 * stats.t.sf(abs(t), df)) if np.isfinite(df) and df > 0 else float(2 * stats.norm.sf(abs(t))),
                    'lower': float(b[j] - tc * se), 'upper': float(b[j] + tc * se)})
    code = [ln for ln in _mixed_fit_code(m, table, table_name, rows, full=True, alpha=alpha, tables=False)] + [
        f'Xi = np.asarray(patsy.dmatrix({J(_indicator_code_rhs(d))}, d), dtype=float)   # every level 0/1 but the last',
        'Qi, Ri = np.linalg.qr(Xi); M = np.linalg.solve(Ri, Qi.T @ X)   # Xi M = X: the indicator parameters from the report\'s',
        'bi, Ci = M @ beta, M @ PhiA @ M.T',
        'for j in range(len(bi)):',
        '    se = np.sqrt(Ci[j, j]); dfd = ddf(M[j][None, :])[1]',
        '    print(j, bi[j], se, dfd, bi[j] / se, 2 * stats.t.sf(abs(bi[j] / se), dfd))']
    return {'rows': out, 'm2rll': -2 * m.res.ll, 'code': '\n'.join(code)}


def _indicator_code_rhs(d):
    """_indicator_rhs over the real column names (for the code)."""
    return _mx_formula(d, lhs=False, indicator=True)
