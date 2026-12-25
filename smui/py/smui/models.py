"""Linear models as JMP reports them, shared by Bivariate Analysis and Fit Model.

A model is given as JMP's effects: a list of effects, each a list of column
names; a name twice in one effect is a power, two names a crossing:

    [['age'], ['sex'], ['age', 'sex'], ['height', 'height']]

build() turns that into a patsy formula over short aliases (v0, v1, ...) so
that any column name works, codes nominal and ordinal columns as JMP does
(effect coding, the last level the negative sum of the others) and centres
continuous columns inside crossings and powers (JMP's Center Polynomials).
It keeps JMP's names for the terms: sex[F], (height-157.4)*(height-157.4),
sex[F]*(age-14.5).

A regressor that is a column of dates is counted in days in the formula,
I(v1 / 86400000), and its estimates are per day (util.unit_of has why); in
the frame, and wherever values of it come in or go out, it stays the number
of milliseconds that the table has.

The report tables (Summary of Fit, Analysis of Variance, Parameter
Estimates, Effect Tests, Lack of Fit) are built from statsmodels results
with util.table's shape, so the page formats them.

Saved columns: new_rows() gives the design rows of every row of the table
in a By group whose model columns have values (rows left out of the fit
too: excluded, missing the response, held out for validation), so a saved
prediction covers them as JMP's does; formula_linear() writes a model's
linear predictor in the page's formula language (Save Prediction Formula).
"""
import contextlib
import itertools
import json
import math
import re
import warnings

import numpy as np
import pandas as pd

from . import data
from .util import DAY, col, digits_for, is_date, level_label, one_line, shown, table

_MODELS = {}
_ORDER = []


class Design:
    """The frame, the formula and the names of one model."""

    def __init__(self):
        self.df = None
        self.formula = ''
        self.rhs = ''
        self.alias = {}        # column name -> alias
        self.name = {}         # alias -> column name
        self.categorical = set()
        self.means = {}        # alias -> mean, for centred terms
        self.unit = {}         # alias -> what its values are divided by in the model (DAY): the columns of dates
        self.table = None
        self.effects = []      # [{'label', 'names', 'terms': [patsy term names]}]
        self.weights = None
        self.y = None
        self.y_alias = None
        self.center = True
        self.coding = 'effect'
        self.levels = {}       # alias -> the levels, in the page's order

    # ---- names ----------------------------------------------------------
    def label(self, column_name):
        """JMP's name for one design column (a patsy column name)."""
        if column_name == 'Intercept':
            return 'Intercept'
        if column_name in getattr(self, 'centered_main', {}):
            return self.name[read_factor(column_name)[0]]
        return '*'.join(self._part(p) for p in _split_colon(column_name))

    def _part(self, p):
        m = re.fullmatch(r'C\((v\d+), (?:Sum|Treatment)(?:\([^)]*\))?\)\[(?:S\.|T\.)?(.*)\]', p)
        if m:
            return f'{self.name[m.group(1)]}[{self.level_text(m.group(1), m.group(2))}]'
        f = read_factor(p)
        if f and f[0] in self.name:
            a, mean, _unit, k = f
            return '*'.join([self.name[a] if mean is None else f'({self.name[a]}-{self.value_text(a, mean)})'] * k)
        return p

    def level_text(self, a, v):
        """A level of a categorical column in a term's name (v, or patsy's text of it): a date or a time as such."""
        show = shown(self.table, self.name[a], stat=False)
        try:
            return show(float(str(v).strip().strip('\'"'))) if show else _level_text(str(v))
        except ValueError:
            return _level_text(str(v))

    def value_text(self, a, v):
        """A value of a continuous column in a term's name: a date or a time as such, and in a column that lies far from zero beside what is
        between its values (seconds since 1970) with the digits that tell those apart."""
        show = shown(self.table, self.name[a])
        if show:
            return show(v)
        return f'{v:.{digits_for(v, self.df[a].max() - self.df[a].min()) or 6}g}'

    def effect_of(self, term_name):
        for e in self.effects:
            if term_name in e['terms']:
                return e['label']
        return term_name

    # ---- new points ---------------------------------------------------
    def frame_for(self, values):
        """A DataFrame, in alias space, for points given by column name:
        {'age': [12, 13], 'sex': ['F', 'M']} or {'age': 12, 'sex': 'F'}."""
        n = max((len(v) if isinstance(v, (list, tuple, np.ndarray)) else 1) for v in values.values()) if values else 1
        cols = {}
        for name, a in self.alias.items():
            if a == self.y_alias:
                continue
            v = values.get(name)
            if v is None:
                # an unset factor sits at its mean, or at its first level
                if a in self.categorical:
                    v = self.levels[a][0]
                else:
                    v = float(self.df[a].mean())
            v = list(v) if isinstance(v, (list, tuple, np.ndarray)) else [v] * n
            if a in self.categorical:
                cols[a] = pd.Categorical(v, categories=self.levels[a], ordered=False)
            else:
                cols[a] = np.asarray(v, dtype=float)
        return pd.DataFrame(cols)


def _g(x):
    return f'{x:.6g}'


def factor(d, a, k=1, centred=False, name=None):
    """The factor of a formula for a continuous column (alias a; name: the
    text to write for it, in the shown code): the column, or centred at its
    mean, to the power k; a date in days."""
    s, unit = name or a, d.unit.get(a)
    if centred:
        s = f'{s} - {d.means.get(a)!r}'
    if unit:
        s = f'{f"({s})" if centred else s} / {unit}'
    if k > 1:
        s = f'{f"({s})" if centred or unit else s} ** {k}'
    return s if s == (name or a) else f'I({s})'


_FACTOR = re.compile(r'(?:I\(+)?(v\d+)(?: - ([-0-9.e+]+))?\)*(?: / (\d+))?\)*(?: \*\* (\d+))?\)*')


def read_factor(text):
    """What factor() wrote: (alias, the mean taken off or None, what the
    column is divided by or None, the power), or None for another text."""
    m = _FACTOR.fullmatch(text)
    return (m.group(1), float(m.group(2)) if m.group(2) else None, int(m.group(3)) if m.group(3) else None, int(m.group(4) or 1)) if m else None


def _level_text(s):
    s = s.strip()
    if len(s) >= 2 and s[0] == s[-1] and s[0] in '\'"':
        s = s[1:-1]
    try:
        return level_label(float(s))
    except ValueError:
        return s


def _split_colon(name):
    """Split a patsy column name at the ':' between factors, not inside []."""
    parts, depth, cur = [], 0, ''
    for ch in name:
        if ch in '[(':
            depth += 1
        elif ch in '])':
            depth -= 1
        if ch == ':' and depth == 0:
            parts.append(cur)
            cur = ''
        else:
            cur += ch
    parts.append(cur)
    return parts


def own_parts(X):
    """C, unit upper triangular, such that each column of X C is that column of
    X without its least squares part on the ones before it (the same space,
    the same |X'V^-1 X|): a covariate far from zero (a year, a date) then
    keeps its digits in the products."""
    X = np.asarray(X, dtype=float)
    if X.shape[1] < 2 or X.shape[0] < X.shape[1]:
        return np.eye(X.shape[1])
    R = np.linalg.qr(X, mode='r')
    d = np.diag(R)
    if not np.all(np.abs(d) > 0):
        return np.eye(X.shape[1])
    return np.linalg.solve(R, np.diag(d))


def uneven(X, y=None):
    """The size of each column of a design in which they differ by more than a
    million (the cube of a column of thousands beside the intercept), else
    None: what works on such columns as they are loses their digits, or whole
    terms. y: the response of a fit by least squares; of one that lies far
    from zero beside its spread (a time in seconds since 1970) the rounding
    in the pseudoinverse is a large part, and a hundred is as many as will do."""
    size = np.abs(np.asarray(X, dtype=float)).max(axis=0, initial=0.0)
    some = size > 0
    far = y is not None and len(y) > 0 and abs(float(np.mean(y))) > 1e5 * float(np.std(y)) > 0
    if not some.any() or size[some].max() <= (100 if far else 1e6) * size[some].min():
        return None
    return np.where(some, size, 1.0)


def rank(X):
    """The rank of a design, whatever the sizes of its columns."""
    size = uneven(X)
    return int(np.linalg.matrix_rank(X if size is None else X / size))


def pinv(X):
    """The pseudoinverse of a design, whatever the sizes of its columns."""
    size = uneven(X)
    return np.linalg.pinv(X) if size is None else np.linalg.pinv(X / size, rcond=1e-13) / size[:, None]


def lstsq(X, y):
    """The least squares coefficients of y on a design, whatever the sizes of
    its columns, and the rank."""
    size = uneven(X)
    b, _res, r, _sv = np.linalg.lstsq(X if size is None else X / size, y, rcond=None)
    return (b if size is None else b / (size if b.ndim == 1 else size[:, None])), int(r)


def sized(mod, freq_total=None):
    """A least squares model ready to fit, with the error degrees of freedom of
    the sum of a Freq column's frequencies where that is given. statsmodels
    takes the pseudoinverse of the columns as they are and leaves out what is
    under 1e-15 of the largest: where their sizes differ that much, it is
    worked out here with each column in units of its own size."""
    size = uneven(mod.exog, mod.endog)
    if size is not None:
        own = np.asarray(mod.wexog, dtype=float) / size
        P = np.linalg.pinv(own, rcond=1e-13) / size[:, None]
        mod.pinv_wexog, mod.normalized_cov_params, mod.rank = P, P @ P.T, int(np.linalg.matrix_rank(own))
    if freq_total is not None:
        mod.df_resid = float(freq_total) - rank(mod.exog)
    return mod


def sized_code(X, mod='mod', y=None):
    """sized() in the shown code: the lines between making the model and
    fitting it, none where statsmodels is right as it is (X: the design, or
    whether its columns are uneven; y: the response)."""
    if X is False or (X is not True and uneven(X, y) is None):
        return []
    return [f'size = np.abs({mod}.exog).max(axis=0); own = {mod}.wexog / size   # columns of such different sizes are solved in units of their own',
            f'{mod}.pinv_wexog = np.linalg.pinv(own, rcond=1e-13) / size[:, None]; {mod}.normalized_cov_params = {mod}.pinv_wexog @ {mod}.pinv_wexog.T; '
            f'{mod}.rank = np.linalg.matrix_rank(own)']


def _wald_own(R, L):
    """What wald_test() needs to test L b = 0 in units of each contrast's own
    standard error (the inverse of the covariance and its rank), where these
    differ so much that the covariance as it is passes for singular, or its
    inverse loses digits; else nothing: statsmodels is right as it is."""
    V = L @ np.asarray(R.cov_params(), dtype=float) @ L.T
    s = np.sqrt(np.maximum(np.diag(V), 0.0))
    if not (np.isfinite(V).all() and s.min(initial=np.inf) > 0) or s.max() <= 1e3 * s.min():
        return {}
    C = V / np.outer(s, s)
    return {'invcov': np.linalg.pinv(C) / np.outer(s, s), 'df_constraints': int(np.linalg.matrix_rank(C))}


def wald(R, L, use_f=None):
    """statsmodels' joint test of L b = 0 (wald_test; with use_f=True its
    f_test), whatever the sizes of the coefficients: the fit R of a year beside
    a share, or of two instruments in other units."""
    L = np.atleast_2d(np.asarray(L, dtype=float))
    return R.wald_test(L, scalar=True, use_f=use_f, **_wald_own(R, L))


def whole_wald(R):
    """The F test of every coefficient but the constant's by the results R of
    a least squares fit with a robust covariance (statsmodels' fvalue and
    f_pvalue), whatever the sizes of the coefficients."""
    at, k = R.model.data.const_idx, len(R.params)
    L = np.eye(k)[[j for j in range(k) if j != at]]
    if (R.model.data.k_constant and at is None) or not len(L) or not _wald_own(R, L):
        return float(np.squeeze(R.fvalue)), float(np.squeeze(R.f_pvalue))
    w = wald(R, L, use_f=True)
    return float(np.squeeze(w.statistic)), float(np.squeeze(w.pvalue))


WALD_CODE = [
    'def joint(res, L):   # res.f_test(L), each contrast in units of its standard error: they differ too much for the covariance as it is',
    '    V = L @ np.asarray(res.cov_params()) @ L.T',
    '    s = np.sqrt(np.diag(V)); own = V / np.outer(s, s)',
    '    return res.wald_test(L, invcov=np.linalg.pinv(own) / np.outer(s, s), df_constraints=np.linalg.matrix_rank(own), use_f=True, scalar=True)']


def wald_uneven(R, L):
    """Whether the shown code needs WALD_CODE's joint() to test L b = 0 from R."""
    return bool(_wald_own(R, np.atleast_2d(np.asarray(L, dtype=float))))


class OrderedFit:
    """statsmodels' OrderedModel of an ordinal response, fitted to the columns
    about their means in units of their SDs, with its results in the columns'
    own: its search and the inverse of its Hessian go wrong among columns of
    other sizes (a regressor in millions, or its square)."""

    def __init__(self, y, X, distr='logit', maxiter=1000):
        from statsmodels.miscmodels.ordinal_model import OrderedModel
        A = np.asarray(X, dtype=float)
        p = A.shape[1]
        m, s = A.mean(axis=0), A.std(axis=0)
        if np.any(~(s > 1e-13 * np.abs(m))):
            raise ValueError('There should not be a constant in the model')
        own = OrderedModel(y, (A - m) / s, distr=distr)
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')      # (a search that stops short is taken further)
            f = own.fit(method='bfgs', disp=0, maxiter=maxiter, gtol=1e-8)
        if not f.mle_retvals.get('converged', True):
            f = own.fit(start_params=f.params, method='newton', disp=0, maxiter=100)
        b = np.asarray(f.params, dtype=float)
        T = np.eye(len(b))                   # F(c - (x - m)'b / s): the slopes b / s, the thresholds c + m'b / s
        T[np.arange(p), np.arange(p)] = 1 / s
        T[p, :p] = m / s
        self._own, self._T = own, T
        self.own = (own.loglike, b, np.asarray(f.cov_params(), dtype=float), T)   # the fit in its own units, and the way back: for unstable_params
        names = list(X.columns) if isinstance(X, pd.DataFrame) else [f'x{j + 1}' for j in range(p)]
        self.params = pd.Series(T @ b, index=names + list(own.exog_names)[p:])
        self._cov = T @ np.asarray(f.cov_params(), dtype=float) @ T.T
        self.bse = pd.Series(np.sqrt(np.diag(self._cov)), index=self.params.index)
        self.llf, self.llnull, self.mle_retvals = float(f.llf), float(f.llnull), f.mle_retvals
        self.model = self

    def cov_params(self):
        return self._cov

    def loglike(self, v):
        return self._own.loglike(np.linalg.solve(self._T, np.asarray(v, dtype=float)))

    def transform_threshold_params(self, v):
        """The thresholds, between -inf and inf, of a vector of parameters."""
        return self._own.transform_threshold_params(np.asarray(v, dtype=float))


# OrderedFit in the shown code: the lines that define ordered_fit(y, X, distr)
ORDERED_CODE = [
    'def ordered_fit(y, X, distr):   # each column about its mean in units of its SD, where the search and the standard errors keep their digits',
    '    X = np.asarray(X, float); p = X.shape[1]; m, s = X.mean(axis=0), X.std(axis=0); om = OrderedModel(y, (X - m) / s, distr=distr)',
    '    f = om.fit(method="bfgs", disp=0, maxiter=1000, gtol=1e-8)',
    '    if not f.mle_retvals.get("converged", True):',
    '        f = om.fit(start_params=f.params, method="newton", disp=0, maxiter=100)',
    '    T = np.eye(len(f.params)); T[range(p), range(p)] = 1 / s; T[p, :p] = m / s; b = T @ np.asarray(f.params)   # back in the columns\' own units',
    '    return b, T @ np.asarray(f.cov_params()) @ T.T, om.transform_threshold_params(b)[1:-1], f   # the parameters, their covariance, the thresholds']


def counted(d, a):
    """A continuous column's values as the models count them: a date in days."""
    return d.df[a].to_numpy(float) / d.unit.get(a, 1)


def usual_gap(t, sub):
    """The usual distance between neighbouring values of t in a subject (the
    median), None where no subject has two."""
    o = np.lexsort((t, sub))
    gaps = np.diff(t[o])[np.diff(sub[o]) == 0]
    gaps = gaps[gaps > 0]
    return float(np.median(gaps)) if len(gaps) else None


def far(d, a, sds=100):
    """Whether a column lies far from zero beside its spread (more than so many
    standard deviations), as a year or a date does: its main effect is then a
    copy of the intercept's column in all but the last digits, and the fits
    that work with X'X (every generalized linear model) lose the estimates,
    unless it is centred."""
    x = d.df[a].to_numpy(float)
    return len(x) > 1 and float(np.ptp(x)) > 0 and abs(d.means[a]) > sds * float(np.std(x))


def center_main_effects(d, sds=100):
    """A workaround for build(). In x + g + x*g it writes the crossing with x
    centred, I(x - m), and the main effect as the raw x; patsy takes them for
    two factors and codes g at full rank inside the crossing, which adds the
    column (x - m)*[mean], a copy of x, and a singular design whose tests are
    wrong. The main effect of a column that is centred in a crossing is
    centred the same way here, so patsy sees one factor. Only the intercept
    changes (to the prediction at the mean); the reports put it back at x = 0,
    as JMP has it (uncentre). In a model with an intercept the main effect of
    a column far from zero (far) is centred too, unless a crossing has the
    column as it is."""
    d.centered_main = {}
    d.centered_far = set()
    terms = [e['term'] for e in d.effects]
    intercept = not d.rhs.endswith(' - 1')
    for e in d.effects:
        if len(e['names']) != 1:
            continue
        a = d.alias[e['names'][0]]
        if a in d.categorical or a not in d.means:
            continue
        cterm = factor(d, a, 1, True)
        others = [p for t in terms if t != e['term'] for p in _split_colon(t)]
        if cterm not in others and intercept and factor(d, a) not in others and far(d, a, sds):
            d.centered_far.add(a)
        if cterm in others or a in d.centered_far:
            e['term'] = cterm
            d.centered_main[cterm] = float(d.means[a]) / d.unit.get(a, 1)   # (in the model's unit)
    if d.centered_main:
        rhs = ' + '.join(e['term'] for e in d.effects) or '1'
        if d.rhs.endswith(' - 1'):
            rhs += ' - 1'
        d.rhs = rhs
        d.formula = f'{d.y_alias} ~ {rhs}' if d.y_alias else rhs
    return d


def centred_code(d):
    """The comment the code carries when a main effect was centred."""
    cm = getattr(d, 'centered_main', None)
    if not cm:
        return []
    apart = getattr(d, 'centered_far', set())
    at = [read_factor(t)[0] for t in cm]
    crossed, alone = [d.name[a] for a in at if a not in apart], [d.name[a] for a in at if a in apart]
    lines = []
    if crossed:
        lines.append(f'# {one_line(", ".join(crossed))}: the main effect is centred like its crossings, so patsy codes the crossing as JMP does')
    if alone:
        lines.append(f'# {one_line(", ".join(alone))}: centred, for a column this far from zero is a copy of the intercept\'s in all but its last digits')
    return lines + ['# The report\'s Intercept is at 0 instead of the mean: Intercept - sum(mean * slope)']


class QuantileFit:
    """QuantReg in the units of quantile_units, with what the reports read of
    statsmodels' results in the table's."""

    def __init__(self, y, X, units, q, **options):
        from statsmodels.regression.quantile_regression import QuantReg
        from scipy import stats
        s, T, c = units
        yv = np.asarray(y, dtype=float)
        Xo = np.asarray(X, dtype=float) @ T
        names = list(X.columns) if isinstance(X, pd.DataFrame) else None
        f = QuantReg((yv - c) / s, Xo).fit(q=q, **options)
        self.params = pd.Series(T @ (s * np.asarray(f.params) + c * Xo.mean(axis=0)), index=names)          # (the constant is X T times the means of its columns)
        self._cov = s * s * (T @ np.asarray(f.cov_params()) @ T.T)
        self.bse = pd.Series(np.sqrt(np.diag(self._cov)), index=names)
        self.resid = pd.Series(s * np.asarray(f.resid), index=getattr(y, 'index', None))
        self.bandwidth, self.sparsity = s * float(f.bandwidth), s * float(f.sparsity)
        self.iterations, self.prsquared, self.df_resid = f.iterations, f.prsquared, f.df_resid
        self.tvalues = self.params / self.bse
        self.pvalues = pd.Series(2 * stats.t.sf(np.abs(self.tvalues), self.df_resid), index=names)

    def cov_params(self):
        return self._cov

    def conf_int(self, alpha=0.05):
        from scipy import stats
        half = stats.t.ppf(1 - alpha / 2, self.df_resid) * self.bse
        return np.column_stack([self.params - half, self.params + half])


def own_basis(X):
    """The matrix T that makes the columns of a design X, X T, orthogonal and
    of mean square 1: units of its own, in which every search and every
    inverse keeps its digits. Each column points the way of the design's, so
    that an intercept stays one of +1, where the searches start from the
    mean. Estimates b on X T are T b on X, their covariance V is T V T'."""
    X = np.asarray(X, dtype=float)
    size = np.maximum(np.abs(X).max(axis=0, initial=0.0), 1e-300)
    R = np.linalg.qr(X, mode='r')
    return np.linalg.inv(R * np.where(np.diag(R) < 0, -1.0, 1.0)[:, None] / size) / size[:, None] * math.sqrt(len(X))


def own_units(X, apart=100, sizes=100, least=0.0):
    """own_basis(X) for a design that statsmodels' maximum likelihood fits
    cannot search as it is, else None. They start every slope at 0.001, take
    steps and stop by the parameters' own sizes and add 1e-10 to the
    Hessian's diagonal: they go wrong with a column that lies far from zero
    beside its spread (a year, a date) and with one much larger or smaller
    than 1 or than the others. None for a singular design too.
    apart, sizes: how many times a column may be longer than its part of its
    own, and larger than another; least: how small one may be."""
    X = np.asarray(X, dtype=float)
    size = np.abs(X).max(axis=0, initial=0.0)
    if not X.shape[1] or not np.all(size > 0) or np.linalg.matrix_rank(X / size) < X.shape[1]:
        return None
    alone = np.linalg.norm(X, axis=0) / np.abs(np.diag(np.linalg.qr(X, mode='r')))       # a column's length to that of its part of its own
    return own_basis(X) if alone.max() > apart or max(1.0, size.max()) > sizes * min(1.0, size.min()) or size.min() < least else None


def glm_units(X):
    """The units T in which a generalized linear model is fitted, on X T, None
    where statsmodels is right with X as it is. Its reweighted least squares
    leave out what is under 1e-15 of the largest: columns that differ by more
    than a million in size (the square of a column of thousands beside the
    intercept), or are copies of others in their first six digits, lose
    their digits, or whole terms. A singular design has the columns' own
    sizes."""
    T = own_units(X, 1e6, 1e6)
    size = uneven(X) if T is None else None
    return T if size is None else np.diag(1 / size)


@contextlib.contextmanager
def perfect_by_size(y):
    """While statsmodels fits the response y: its generalized linear models
    warn of a perfect prediction where every error is below 1e-8, which a
    response in billionths always has; not for one that small."""
    with warnings.catch_warnings():
        if float(np.ptp(np.asarray(y, dtype=float))) < 1e-3:
            warnings.filterwarnings('ignore', 'Perfect separation or prediction detected')
        yield


def newton_units(X):
    """The units T in which statsmodels' Newton fits (Logit, MNLogit) work, on
    X T, None where they are right with X as it is. They add 1e-10 to the
    diagonal of the Hessian over the rows: a column of small numbers (the
    square of one in thousandths) then hardly moves, and the search stops
    with it unfitted."""
    T = own_units(X, 1e3, 1e6, 1e-2)
    return glm_units(X) if T is None else T


class OwnFit:
    """statsmodels' results of a fit on X T, a design in units of its own, as
    the reports read them: the estimates, their covariance and their standard
    errors are those on X, T b and T V T' (of each equation, where there are
    several); SAME is what is the same in both. fit: the fit on X T itself."""
    SAME = ('converged', 'deviance', 'df_resid', 'family', 'fittedvalues', 'get_hat_matrix_diag', 'llf', 'llf_scaled', 'llnull', 'mle_retvals', 'pearson_chi2',
            'resid_deviance', 'resid_pearson', 'scale')

    def __init__(self, fit, T, X=None):
        b = np.asarray(fit.params, dtype=float)
        W = T if b.ndim == 1 else np.kron(np.eye(b.shape[1]), T)           # (MNLogit's covariance has one equation after the other)
        self.fit, self.T, self.params = fit, T, T @ b
        self._cov = W @ np.asarray(fit.cov_params(), dtype=float) @ W.T
        self.bse = np.sqrt(np.maximum(np.diag(self._cov), 0.0)).reshape(b.shape, order='F')
        if isinstance(X, pd.DataFrame):
            self.params, self.bse, self._cov = pd.Series(self.params, X.columns), pd.Series(self.bse, X.columns), pd.DataFrame(self._cov, X.columns, X.columns)

    def cov_params(self):
        return self._cov

    def __getattr__(self, name):
        if name not in OwnFit.SAME:
            raise AttributeError(name)
        return getattr(self.fit, name)


def own_units_code(X, T, what='X'):
    """The lines that make T, the units of glm_units or newton_units, in the
    shown code (none where T is None); what: the design's name there."""
    if T is None:
        return []
    if np.count_nonzero(T) == len(T) < T.size:
        return [f'T = np.diag(1 / np.abs(np.asarray({what})).max(axis=0))   # columns of such different sizes are fitted in units of their own']
    return [*OWN_CODE, f'T = own({what})']


# own_basis in the shown code, for a design the searches need it for
OWN_CODE = [
    '# the fit goes wrong with columns this far from zero, this small or this different in size: it is made in units of the design\'s own, orthogonal columns of mean square 1',
    'def own(A):',
    '    R = np.linalg.qr(np.asarray(A, float), mode="r"); return np.linalg.inv(R * np.sign(np.diag(R))[:, None]) * np.sqrt(len(A))',
]


def quantile_units(y, X):
    """QuantReg weighs each row by 1/|residual|, down to residuals of 1e-6,
    solves with the products of the columns, and stops when no estimate moves
    by 1e-6: it goes wrong for a response of very small numbers, for a
    regressor far from zero (a year, a date) and for columns of very
    different sizes (a square of thousands); and for a response far from zero
    beside its spread. (s, T, c) for those, a fit of (y - c) / s on X T whose
    estimates b are T (s b + c e) in the table's units, X T e the constant
    (c is 0 but for a response that far from zero, with the constant among
    what X spans); None where QuantReg is right as it is."""
    y, X = np.asarray(y, dtype=float), np.asarray(X, dtype=float)
    s = float(np.std(y))
    size = np.abs(X).max(axis=0, initial=0.0)
    if not s > 0 or not np.all(size > 0) or np.linalg.matrix_rank(X / size) < X.shape[1]:
        return None
    c = float(np.mean(y))
    T = own_basis(X)
    Xo = X @ T
    far = abs(c) > 1e5 * s and float(np.abs(Xo @ Xo.mean(axis=0) - 1).max()) < 1e-6
    return (s / 100, T, c if far else 0.0) if far or own_units(X, 100, 1e4) is not None or not 1e-2 <= s <= 1e8 else None


def quantile_code(options, units):
    """The lines that define quantile_fit(q) in the shown code, for fits that
    need units of their own; options: the text of QuantReg's; units: those of
    quantile_units."""
    far = units[2] != 0
    return ['# QuantReg weighs each row by 1/|residual| and stops at differences of 1e-6: columns this far from zero or this different in size,',
            '# or a response this small, this large or this far from zero, need units of their own, and the estimates and their covariance come back in the table\'s',
            'S = y.std(ddof=0) / 100; R_ = np.linalg.qr(X.to_numpy(float), mode="r"); T_ = np.linalg.inv(R_ * np.sign(np.diag(R_))[:, None]) * np.sqrt(len(y))',
            *(['y0, one = y.mean(), T_ @ (X.to_numpy(float) @ T_).mean(axis=0)   # y is fitted from its mean, which X @ one, the constant, takes back'] if far else []),
            'def quantile_fit(q):',
            f'    f = QuantReg({"(y.to_numpy(float) - y0)" if far else "y.to_numpy(float)"} / S, X.to_numpy(float) @ T_).fit(q=q{", " + options if options else ""})',
            f'    b, V = S * T_ @ f.params{" + y0 * one" if far else ""}, S ** 2 * T_ @ f.cov_params() @ T_.T',
            '    return SimpleNamespace(params=pd.Series(b, X.columns), cov_params=lambda: pd.DataFrame(V, X.columns, X.columns), bse=pd.Series(np.sqrt(np.diag(V)), X.columns),',
            '                           resid=pd.Series(S * f.resid, y.index), bandwidth=S * f.bandwidth, sparsity=S * f.sparsity, df_resid=f.df_resid)']


def main_unit(d, term):
    """What takes the values of a design column back to its column's own: DAY
    for the main effect of a column of dates, else 1."""
    f = read_factor(term)
    return d.unit.get(f[0], 1) if f and f[3] == 1 else 1


def build(table_id, y, effects, rows=None, weight=None, freq=None, center=True, coding='effect',
          intercept=True, y_as_category=False, extra=()):
    """The design of a model: y (a column name, or a list for several
    responses), effects as above. Rows with a missing value in any column
    used are dropped. extra: more columns to keep in the frame (by name)."""
    d = Design()
    d.table = table_id
    d.center = center
    d.coding = coding
    ys = y if isinstance(y, (list, tuple)) else ([y] if y else [])
    names = []
    for e in effects:
        for n in e:
            if n not in names:
                names.append(n)
    used = list(dict.fromkeys(list(ys) + names + [c for c in extra if c]))
    frame = data.frame(table_id, used + [c for c in (weight, freq) if c], rows, dropna=True, as_category=True)
    frame, w = data.weights(frame, table_id, weight, freq)
    d.weights = w if (weight or freq) else None
    df = pd.DataFrame(index=frame.index)
    for i, n in enumerate(used):
        a = f'v{i}'
        d.alias[n] = a
        d.name[a] = n
        s = frame[n]
        if isinstance(s.dtype, pd.CategoricalDtype) and not (n in ys and not y_as_category):
            s = s.cat.remove_unused_categories()
            d.categorical.add(a)
            d.levels[a] = list(s.cat.categories)
            df[a] = s
        elif isinstance(s.dtype, pd.CategoricalDtype):
            df[a] = s  # a categorical response kept as it is (logistic fits)
            d.levels[a] = list(s.cat.categories)
        else:
            df[a] = s.astype(float)
    d.df = df
    if ys:
        d.y = ys[0] if len(ys) == 1 else ys
        d.y_alias = d.alias[ys[0]]
    for a in d.alias.values():
        if a not in d.categorical and a != d.y_alias and a in df:
            if pd.api.types.is_numeric_dtype(df[a]):
                d.means[a] = float(df[a].mean())
                if d.name[a] not in ys and is_date(table_id, d.name[a]):
                    d.unit[a] = DAY
    terms = []
    for e in effects:
        counts = {}
        for n in e:
            counts[n] = counts.get(n, 0) + 1
        crossed = len(e) > 1
        parts = []
        for n, k in counts.items():
            a = d.alias[n]
            if a in d.categorical:
                code = 'Sum' if coding == 'effect' else 'Treatment'
                parts.append(f'C({a}, {code})')
            else:
                parts.append(factor(d, a, k, crossed and center))
        term = ':'.join(parts)
        terms.append(term)
        d.effects.append({'label': '*'.join(e), 'names': list(e), 'term': term, 'terms': []})
    # A continuous column centred in a crossing is centred in its main effect
    # too: patsy must see one factor, I(x - m), in x + g + x*g, or it codes g
    # at full rank inside the crossing and the design is singular. Only the
    # intercept moves (to the prediction at the mean); estimates() puts it
    # back at x = 0, as JMP reports it.
    d.centered_main = {}
    for i, e in enumerate(d.effects):
        if len(e['names']) != 1:
            continue
        a = d.alias[e['names'][0]]
        if a in d.categorical or a not in d.means:
            continue
        cterm = factor(d, a, 1, True)
        if any(cterm in _split_colon(t) for j, t in enumerate(terms) if j != i):
            terms[i] = cterm
            e['term'] = cterm
            d.centered_main[cterm] = float(d.means[a]) / d.unit.get(a, 1)   # (in the model's unit)
    rhs = ' + '.join(terms) if terms else '1'
    if not intercept:
        rhs += ' - 1'
    d.rhs = rhs
    d.formula = f'{d.y_alias} ~ {rhs}' if d.y_alias else rhs
    return d


def attach_terms(d, res):
    """After fitting: which design columns belong to which effect."""
    di = res.model.data.design_info
    for e in d.effects:
        e['terms'] = []
    for term, sl in di.term_name_slices.items():
        cols = di.column_names[sl]
        for e in d.effects:
            if _same_term(term, e['term']):
                e['terms'] = cols
                e['patsy'] = term
    return d


def _same_term(a, b):
    return sorted(_split_colon(a)) == sorted(_split_colon(b))


def fit_ols(d, alpha=0.05, freq_total=None):
    """Least squares; with a Freq column pass the sum of the frequencies, and
    the error degrees of freedom are JMP's (that sum less the rank)."""
    import statsmodels.formula.api as smf
    mod = smf.wls(d.formula, data=d.df, weights=d.weights) if d.weights is not None else smf.ols(d.formula, data=d.df)
    res = sized(mod, freq_total).fit()
    attach_terms(d, res)
    return res


def uncentre(d, names):
    """The linear map from the fitted parameters to JMP's, the intercept at
    x = 0 rather than at the means of the main effects centred to keep the
    design of full rank (d.centered_main); None when nothing was centred."""
    cm = getattr(d, 'centered_main', None)
    if not cm or 'Intercept' not in names:
        return None
    T = np.eye(len(names))
    i0 = names.index('Intercept')
    for t, m in cm.items():
        if t in names:
            T[i0, names.index(t)] = -m
    return T


# ---- report tables ----------------------------------------------------------

def summary_of_fit(d, res):
    y = d.df[d.y_alias].to_numpy(float)
    w = d.weights
    mean = float(np.average(y, weights=w)) if w is not None else float(np.mean(y))
    n = float(np.sum(w)) if w is not None else float(len(y))
    rows = [
        {'stat': 'RSquare', 'value': float(res.rsquared) if res.df_model or not res.k_constant else 0.0},
        {'stat': 'RSquare Adj', 'value': float(res.rsquared_adj) if res.df_model or not res.k_constant else 0.0},
        {'stat': 'Root Mean Square Error', 'value': float(np.sqrt(res.mse_resid)) if res.df_resid > 0 else None},
        {'stat': 'Mean of Response', 'value': mean},
        {'stat': 'Observations (or Sum Wgts)', 'value': n},
    ]
    return table([col('stat', '', 'text'), col('value', '')], rows)


def anova(d, res):
    rows = [
        # (with the intercept alone, the difference of two sums of squares is their rounding)
        {'source': 'Model', 'df': float(res.df_model), 'ss': float(res.ess) if res.df_model else 0.0, 'ms': float(res.ess / res.df_model) if res.df_model else None,
         'f': float(res.fvalue) if res.df_model and res.df_resid > 0 else None, 'p': float(res.f_pvalue) if res.df_model and res.df_resid > 0 else None},
        {'source': 'Error', 'df': float(res.df_resid), 'ss': float(res.ssr), 'ms': float(res.mse_resid) if res.df_resid > 0 else None, 'f': None, 'p': None},
        {'source': 'C. Total', 'df': float(res.df_model + res.df_resid), 'ss': float(res.centered_tss if res.k_constant else res.uncentered_tss), 'ms': None, 'f': None, 'p': None},
    ]
    return table([col('source', 'Source', 'text'), col('df', 'DF', 'num'), col('ss', 'Sum of Squares'), col('ms', 'Mean Square'),
                  col('f', 'F Ratio'), col('p', 'Prob > F', 'p')], rows)


def variance_inflation(X):
    """statsmodels' variance inflation factor of each column of a design,
    whatever their sizes; None where it has none."""
    from statsmodels.stats.outliers_influence import variance_inflation_factor
    X = np.asarray(X, dtype=float)
    size = uneven(X)
    out = []
    for j in range(X.shape[1]):
        try:
            out.append(float(variance_inflation_factor(X if size is None else X / size, j)))
        except Exception:
            out.append(None)
    return out


def estimates(d, res, alpha=0.05, vif=False, std_beta=False, design_se=False):
    """Parameter Estimates in JMP's form (the intercept at x = 0, the terms in
    the order of the effects), with the optional columns VIF, Std Beta (the
    estimate had Y and the term's design column been standardized, b sd(x) /
    sd(y), by the fit's weights) and Design Std Error (the standard error
    over sigma: the square root of the diagonal of (X'WX)^-1)."""
    ci = res.conf_int(alpha)
    ci = np.asarray(ci)
    names = list(res.params.index)
    tv = np.asarray(res.tvalues, dtype=float)
    pv = np.asarray(res.pvalues, dtype=float)
    se = np.asarray(res.bse, dtype=float)
    est = np.asarray(res.params, dtype=float)
    T = uncentre(d, names)
    if T is not None:
        from scipy import stats as _st
        i0 = names.index('Intercept')
        V = np.asarray(res.cov_params(), dtype=float)
        est = T @ est
        se = se.copy()
        se[i0] = float(np.sqrt(max(T[i0] @ V @ T[i0], 0.0)))
        tv, pv, ci = tv.copy(), pv.copy(), ci.copy()
        tv[i0] = est[i0] / se[i0] if se[i0] > 0 else float('nan')
        use_t = getattr(res, 'use_t', True)
        dfe = float(getattr(res, 'df_resid', np.inf))
        crit = _st.t.ppf(1 - alpha / 2, dfe) if use_t else _st.norm.ppf(1 - alpha / 2)
        pv[i0] = float(2 * (_st.t.sf(abs(tv[i0]), dfe) if use_t else _st.norm.sf(abs(tv[i0]))))
        ci[i0] = [est[i0] - crit * se[i0], est[i0] + crit * se[i0]]
    vifs = None
    if vif:
        vifs = [None if nm == 'Intercept' else v for nm, v in zip(names, variance_inflation(res.model.exog))]
    sbeta = dse = None
    if std_beta or design_se:
        X = np.asarray(res.model.exog, dtype=float)
        if std_beta:
            yv = np.asarray(res.model.endog, dtype=float)
            wv = np.broadcast_to(np.asarray(getattr(res.model, 'weights', 1.0), dtype=float), yv.shape)

            def _ss(v):
                return float(np.sum(wv * (v - np.sum(wv * v) / np.sum(wv)) ** 2))
            syy = _ss(yv)
            sbeta = [None if nm == 'Intercept' or not syy > 0 else float(est[j] * math.sqrt(_ss(X[:, j]) / syy)) for j, nm in enumerate(names)]
        if design_se:
            NC = np.asarray(res.normalized_cov_params, dtype=float)
            if T is not None:
                NC = T @ NC @ T.T
            dse = [float(math.sqrt(max(v, 0.0))) for v in np.diag(NC)]
    rows = []
    zero, biased = set(getattr(d, 'zeroed', None) or ()), set(getattr(d, 'biased', None) or ())
    for j, nm in enumerate(names):
        r = {'term': d.label(nm), 'estimate': est[j], 'se': se[j], 't': tv[j], 'p': pv[j], 'lower': ci[j, 0], 'upper': ci[j, 1], 'name': nm}
        if vifs is not None:
            r['vif'] = vifs[j]
        if sbeta is not None:
            r['std_beta'] = sbeta[j]
        if dse is not None:
            r['design_se'] = dse[j]
        if zero:   # a singular design, as JMP marks it
            r['bias'] = 'Zeroed' if nm in zero else 'Biased' if nm in biased else ''
            if nm in zero:
                r.update({k: None for k in ('se', 't', 'p', 'lower', 'upper', 'vif', 'std_beta', 'design_se') if k in r or k in ('se', 't', 'p', 'lower', 'upper')})
                r['estimate'] = 0.0
        rows.append(r)
    # In the order of the effects as given (patsy sorts terms its own way).
    rank = {'Intercept': -1}
    for i, e in enumerate(d.effects):
        for c in e.get('terms', []):
            rank.setdefault(c, i)
    rows.sort(key=lambda r: rank.get(r['name'], len(d.effects)))
    stat = 'z Ratio' if getattr(res, 'use_t', True) is False else 't Ratio'
    pl = 'Prob>|z|' if stat == 'z Ratio' else 'Prob>|t|'
    lv = f'{100 * (1 - alpha):g}%'
    cols = [col('term', 'Term', 'text'), col('estimate', 'Estimate'), col('se', 'Std Error'), col('t', stat), col('p', pl, 'p'),
            col('lower', f'Lower {lv}'), col('upper', f'Upper {lv}')]
    if getattr(d, 'zeroed', None):
        cols.insert(1, col('bias', '', 'text'))
    if std_beta:
        cols.append(col('std_beta', 'Std Beta'))
    if vif:
        cols.append(col('vif', 'VIF'))
    if design_se:
        cols.append(col('design_se', 'Design Std Error'))
    return table(cols, rows)


def effect_tests(d, res):
    """F tests of each effect, all others in the model (JMP's Effect Tests;
    Type III with effect coding). A singular design with zeroed columns
    (d.zeroed): each effect is tested on its other columns, DF the number of
    them and LostDFs the zeroed ones, as JMP."""
    if getattr(d, 'zeroed', None):
        return _effect_tests_zeroed(d, res)
    rows = []
    try:
        frame = res.wald_test_terms(skip_single=False, scalar=True).table
    except Exception:
        frame = None
    linear = hasattr(res, 'mse_resid') and getattr(res, 'df_resid', 0) > 0 and hasattr(res, 'ssr')
    mse = float(res.mse_resid) if linear else float('nan')
    for e in d.effects:
        term = e.get('patsy')
        if frame is None or term not in frame.index:
            continue
        r = frame.loc[term]
        nparm = int(r['df_constraint'])
        stat = float(r['statistic'])
        row = {'source': e['label'], 'nparm': nparm, 'df': nparm, 'stat': stat, 'p': float(r['pvalue'])}
        if linear:
            row['ss'] = stat * nparm * mse
        rows.append(row)
    if linear:
        cols = [col('source', 'Source', 'text'), col('nparm', 'Nparm', 'int'), col('df', 'DF', 'int'), col('ss', 'Sum of Squares'),
                col('stat', 'F Ratio'), col('p', 'Prob > F', 'p')]
    else:
        cols = [col('source', 'Source', 'text'), col('nparm', 'Nparm', 'int'), col('df', 'DF', 'int'),
                col('stat', 'Wald ChiSquare'), col('p', 'Prob > ChiSq', 'p')]
    return table(cols, rows)


def _effect_tests_zeroed(d, res):
    from scipy import stats as st_
    names = list(res.params.index)
    b = np.asarray(res.params, dtype=float)
    V = np.asarray(res.cov_params(), dtype=float)
    linear = hasattr(res, 'mse_resid') and getattr(res, 'df_resid', 0) > 0 and hasattr(res, 'ssr')
    mse = float(res.mse_resid) if linear else float('nan')
    dfe = float(getattr(res, 'df_resid_inference', None) or res.df_resid)
    zero = set(d.zeroed)
    rows = []
    for e in d.effects:
        cols = [names.index(c) for c in e.get('terms', []) if c in names]
        if not cols:
            continue
        tested = [j for j in cols if names[j] not in zero]
        q = len(tested)
        row = {'source': e['label'], 'nparm': len(cols), 'df': q, 'lost': len(cols) - q, 'stat': None, 'p': None}
        if q:
            bs = b[tested]
            stat = float(bs @ np.linalg.solve(V[np.ix_(tested, tested)], bs)) / q
            row['stat'] = stat
            row['p'] = float(st_.f.sf(stat, q, dfe)) if linear else float(st_.chi2.sf(stat * q, q))
            if not linear:
                row['stat'] = stat * q
            if linear:
                row['ss'] = stat * q * mse
        elif linear:
            row['ss'] = 0.0
        rows.append(row)
    if linear:
        cols_ = [col('source', 'Source', 'text'), col('nparm', 'Nparm', 'int'), col('df', 'DF', 'int'), col('lost', 'LostDFs', 'int'),
                 col('ss', 'Sum of Squares'), col('stat', 'F Ratio'), col('p', 'Prob > F', 'p')]
    else:
        cols_ = [col('source', 'Source', 'text'), col('nparm', 'Nparm', 'int'), col('df', 'DF', 'int'), col('lost', 'LostDFs', 'int'),
                 col('stat', 'Wald ChiSquare'), col('p', 'Prob > ChiSq', 'p')]
    return table(cols_, rows)


def lack_of_fit(d, res):
    """Pure error from rows with the same values of every factor; the rest of
    the error is lack of fit. None when nothing is replicated."""
    xs = [a for a in d.alias.values() if a != d.y_alias and a in d.df]
    if not xs:
        return None
    codes = d.df[xs].groupby(xs, observed=True, sort=False).ngroup().to_numpy()
    groups = int(codes.max()) + 1 if len(codes) else 0
    n = len(codes)
    if groups >= n:
        return None
    y = d.df[d.y_alias].to_numpy(float)
    w = d.weights if d.weights is not None else np.ones(n)
    sw = np.bincount(codes, weights=w, minlength=groups)
    mean = np.bincount(codes, weights=w * y, minlength=groups) / sw
    pe_ss = float(np.sum(w * (y - mean[codes]) ** 2))
    pe_df = n - groups
    lof_df = float(res.df_resid) - pe_df
    if pe_df <= 0 or lof_df <= 0:
        return None
    lof_ss = float(res.ssr) - pe_ss
    from scipy import stats
    f = (lof_ss / lof_df) / (pe_ss / pe_df) if pe_ss > 0 else float('nan')
    p = float(stats.f.sf(f, lof_df, pe_df)) if np.isfinite(f) else None
    max_r2 = 1 - pe_ss / float(res.centered_tss) if res.centered_tss else None
    rows = [
        {'source': 'Lack Of Fit', 'df': lof_df, 'ss': lof_ss, 'ms': lof_ss / lof_df, 'f': f, 'p': p},
        {'source': 'Pure Error', 'df': pe_df, 'ss': pe_ss, 'ms': pe_ss / pe_df, 'f': None, 'p': None},
        {'source': 'Total Error', 'df': float(res.df_resid), 'ss': float(res.ssr), 'ms': None, 'f': None, 'p': None},
    ]
    return table([col('source', 'Source', 'text'), col('df', 'DF', 'num'), col('ss', 'Sum of Squares'), col('ms', 'Mean Square'),
                  col('f', 'F Ratio'), col('p', 'Prob > F', 'p')], rows, max_rsquare=max_r2)


def diagnostics(d, res):
    """Per row: predicted, residual, studentized residual, leverage, Cook's D,
    with the page's row numbers. In closed form, from the SVD of the
    whitened design, so weighted fits have them too (statsmodels' own
    external studentized residuals refit the model once per row)."""
    X = np.asarray(res.model.wexog, dtype=float)
    size = uneven(X)
    U, sv, _vt = np.linalg.svd(X if size is None else X / size, full_matrices=False)
    r = int(np.sum(sv > sv.max() * max(X.shape) * np.finfo(float).eps)) if len(sv) else 0
    h = np.sum(U[:, :r] ** 2, axis=1)
    e = np.asarray(res.wresid, dtype=float)
    s2 = float(res.scale)
    dfe = float(res.df_resid)
    with np.errstate(invalid='ignore', divide='ignore'):
        ri = e / np.sqrt(s2 * (1 - h))
        ext = ri * np.sqrt((dfe - 1) / np.maximum(dfe - ri * ri, 1e-300))
        cooks = ri * ri * h / (r * (1 - h))
    return {'rows': [int(i) for i in d.df.index], 'predicted': np.asarray(res.fittedvalues, dtype=float),
            'residual': np.asarray(res.resid, dtype=float), 'actual': d.df[d.y_alias].to_numpy(float),
            'studentized': ri, 'externally': ext, 'hat': h, 'cooks': cooks}


def durbin_watson(res):
    from statsmodels.stats.stattools import durbin_watson as dw
    e = np.asarray(res.resid, dtype=float)
    return {'dw': float(dw(e)), 'n': len(e), 'autocorr': float(np.corrcoef(e[:-1], e[1:])[0, 1]) if len(e) > 2 else None}


# ---- remembered fits, for profilers and predictions -----------------------

def remember(key, value, keep=24):
    _MODELS[key] = value
    if key in _ORDER:
        _ORDER.remove(key)
    _ORDER.append(key)
    while len(_ORDER) > keep:
        _MODELS.pop(_ORDER.pop(0), None)
    return key


def recall(key):
    return _MODELS.get(key)


def model_key(*parts):
    return json.dumps(parts, sort_keys=True, default=str)


# ---- code shown under the reports -------------------------------------------

def code_formula(d, lhs=True):
    """The model as a statsmodels formula over the real names, which gives
    the report's estimates exactly: the page's level order, the means in
    full, the centred main effects, '- 1' without an intercept. lhs=False
    gives the right-hand side only."""
    from .util import q
    cm = getattr(d, 'centered_main', {})
    parts = []
    for e in d.effects:
        counts = {}
        for n in e['names']:
            counts[n] = counts.get(n, 0) + 1
        crossed = len(e['names']) > 1
        ps = []
        for n, k in counts.items():
            a = d.alias[n]
            if a in d.categorical:
                # The page's level order, so that the shown code drops the same
                # level (and gives the same signs) as the report.
                lv = [x.item() if hasattr(x, 'item') else x for x in d.levels[a]]
                ps.append(f'C({q(n)}, {"Sum" if d.coding == "effect" else "Treatment"}, levels={lv!r})')
            else:
                ps.append(factor(d, a, k, (crossed and d.center) or (k == 1 and factor(d, a, 1, True) in cm), q(n)))
        parts.append(':'.join(ps))
    rhs = ' + '.join(parts) if parts else '1'
    if d.rhs.endswith(' - 1'):
        rhs += ' - 1'
    y = d.y if isinstance(d.y, str) else (d.y[0] if d.y else '')
    return f'{q(y)} ~ {rhs}' if (y and lhs) else rhs


def full_factorial(names, degree=None):
    """JMP's Full Factorial macro: every crossing of the names (up to degree)."""
    out = []
    k = len(names) if degree is None else min(degree, len(names))
    for r in range(1, k + 1):
        for combo in itertools.combinations(names, r):
            out.append(list(combo))
    return out


# ---- saved columns: every row's design, and the prediction formula ----------

def group_mask(tid, where):
    """The rows of the table in a By group: those whose By columns hold the
    group's values (every row of the table without By)."""
    n = data.TABLES[tid]['n']
    mask = np.ones(n, dtype=bool)
    for w in where or []:
        name, val = w['column'], w['value']
        v = data.raw(tid, name)
        if data.meta(tid, name).get('dataType') == 'numeric':
            try:
                fv = float(val)
            except (TypeError, ValueError):
                return np.zeros(n, dtype=bool)
            mask &= np.asarray(v, dtype=float) == fv
        else:
            mask &= np.array([x == val for x in v], dtype=bool)
    return mask


def design_columns(d):
    """The columns a design's effects read (crossed and nested ones too), in
    the order they first appear; not the response."""
    ys = set(d.y if isinstance(d.y, (list, tuple)) else ([d.y] if d.y else []))
    out = []
    for e in d.effects:
        for n in (e.get('cols') or e['names']):
            if n not in ys and n not in out:
                out.append(n)
    return out


def new_rows(d, di, tid, where=None, rows=None, extra=()):
    """The design rows, as the fit's design_info makes them, of every row of
    the table in the By group (where) or of the given rows, whose model
    columns and extra columns all have values: rows the fit left out
    (excluded, missing the response, held out for validation) included, as a
    formula column would compute them. A level the fit did not see (a
    categorical value outside the design's levels) gives no row. Returns
    (index, X, extra values): the table's row numbers, the design rows, and
    {extra column: values} for those rows."""
    import patsy
    cols = design_columns(d)
    extra = [c for c in dict.fromkeys(extra) if c and c not in cols]
    if cols or extra:
        fr = data.frame(tid, cols + extra, rows, dropna=False)
    else:   # the intercept alone: every row, no column
        fr = pd.DataFrame(index=np.arange(data.TABLES[tid]['n']) if rows is None else np.asarray(rows, dtype=int))
    if rows is None:
        fr = fr[group_mask(tid, where)]
    ok = np.ones(len(fr), dtype=bool)
    parts = {}
    for nm in cols:
        a = d.alias[nm]
        s = fr[nm]
        if a in d.categorical:
            if not isinstance(s.dtype, pd.CategoricalDtype):
                s = pd.Series(pd.Categorical(s, categories=d.levels[a]), index=s.index)
            else:
                s = s.cat.set_categories(d.levels[a])
            ok &= s.notna().to_numpy()
            parts[a] = s
        else:
            v = pd.to_numeric(pd.Series(np.asarray(s, dtype=object)), errors='coerce').to_numpy(float)
            ok &= np.isfinite(v)
            parts[a] = v
    ex = {}
    for nm in extra:
        v = pd.to_numeric(pd.Series(np.asarray(fr[nm], dtype=object)), errors='coerce').to_numpy(float)
        ok &= np.isfinite(v)
        ex[nm] = v
    idx = fr.index.to_numpy()[ok]
    p = len(di.column_names)
    if not len(idx):
        X = np.zeros((0, p))
    elif not cols:
        X = np.ones((len(idx), p))           # the intercept alone
    else:
        frame = pd.DataFrame({a: (v.array[ok] if isinstance(v, pd.Series) else v[ok]) for a, v in parts.items()}, index=idx)
        X = np.asarray(patsy.build_design_matrices([di], frame, NA_action='raise')[0], dtype=float)
    return idx, X, {k: v[ok] for k, v in ex.items()}


def combos(widths):
    """Column combinations of a patsy subterm, the left-most factor iterating
    fastest, as patsy orders them."""
    for rev in itertools.product(*[range(w) for w in reversed(widths)]):
        yield rev[::-1]


_CAT_FACTOR = re.compile(r'C\((v\d+)')


def _shifted(r, mean):
    from .util import formula_num
    return f'({r} - {formula_num(mean)})' if mean >= 0 else f'({r} + {formula_num(-mean)})'


def numeric_text(code, ref):
    """A continuous factor of a design (x, x centred, a date in days, a power
    of these) in formula text; ref(alias) gives the column's reference."""
    f = read_factor(code)
    if f is None:
        raise ValueError(f'no formula for the design factor {code}')
    a, mean, unit, k = f
    s = ref(a) if mean is None else _shifted(ref(a), mean)
    if unit:
        s = f'({s} / {unit})'
    return s if k == 1 else f'{s}^{k}'


def formula_linear(d, di, b, tid):
    """The linear predictor b'x of a design as formula text over the table's
    columns (the page's formula language, smui-formula.js), in JMP's form:
    each term's categorical factors as a Match of their levels (nested for a
    crossing) giving the term's coefficient at that level, its effect
    coding folded in (the last level minus the sum of the others); a
    continuous factor as the design has it, centred ((:x - mean)) where the
    fit centred it, a power as ^; a level the fit did not see gives a
    missing value."""
    from .util import formula_num, formula_ref, formula_value
    b = np.asarray(b, dtype=float)

    def ref(a):
        return formula_ref(d.name[a])

    def lit(a, v):
        return formula_value(tid, d.name[a], v)
    pieces = []
    j = 0
    for _term, subterms in di.term_codings.items():
        for st in subterms:
            cats, nums, widths = [], [], []
            for f in st.factors:
                fi = di.factor_infos[f]
                if fi.type == 'categorical':
                    cm = np.asarray(st.contrast_matrices[f].matrix, dtype=float)
                    cats.append((_CAT_FACTOR.match(f.code).group(1), cm, len(widths), list(fi.categories)))
                    widths.append(cm.shape[1])
                else:
                    nums.append(numeric_text(f.code, ref))
                    widths.append(int(fi.num_columns))
            ncol = int(np.prod(widths)) if widths else 1
            coef = b[j:j + ncol]
            cmb = list(combos(widths)) if widths else [()]
            j += ncol
            if not cats:
                c = float(coef[0])
                if c != 0:
                    pieces.append(' * '.join([formula_num(c)] + nums))
                continue

            def value(levels):
                v = 0.0
                for cc, combo in zip(coef, cmb):
                    prod = float(cc)
                    for (_a, cm, pos, _lv), li in zip(cats, levels):
                        prod *= cm[li, combo[pos]]
                    v += prod
                return v
            grid = {}
            for lv in itertools.product(*[range(len(c[3])) for c in cats]):
                grid[lv] = value(lv)
            if all(v == 0 for v in grid.values()):
                continue

            def match(k, prefix):
                a, _cm, _pos, levels = cats[k]
                parts = []
                for li, lv in enumerate(levels):
                    inner = formula_num(grid[prefix + (li,)]) if k == len(cats) - 1 else match(k + 1, prefix + (li,))
                    parts.append(f'{lit(a, lv)}, {inner}')
                return f'Match({ref(a)}, {", ".join(parts)}, .)'
            pieces.append(' * '.join([match(0, ())] + nums))
    return ' + '.join(pieces) if pieces else '0'


# the mean from the linear predictor, as formula text (statsmodels' links)
INVERSE_LINK = {'identity': '{}', 'log': 'Exp({})', 'logit': 'Squash({})', 'probit': 'Normal Distribution({})',
                'cloglog': '1 - Exp(-Exp({}))', 'reciprocal': '1 / ({})', 'inverse_squared': '1 / Sqrt({})', 'sqrt': '({})^2'}


def where_condition(tid, where):
    """The condition, in formula text, that holds for the rows of a By group
    (:by == value & ...), or None without By."""
    from .util import formula_ref, formula_value
    if not where:
        return None
    return ' & '.join(f'{formula_ref(w["column"])} == {formula_value(tid, w["column"], w["value"])}' for w in where)


def formula_where(tid, where, expr):
    """A formula for the rows of a By group only: If(:by == value, expr, .)."""
    cond = where_condition(tid, where)
    return expr if cond is None else f'If({cond}, {expr}, .)'


class Ref:
    """A reference, in a formula, to the k-th column saved with it."""
    __slots__ = ('k',)

    def __init__(self, k):
        self.k = k


def segs(*parts):
    """Formula text that refers to columns saved with it: a list of text and
    {'ref': k}, the k-th column of the save (the page puts in its name, which
    the table may have changed to keep names unique)."""
    out = []
    for p in parts:
        if isinstance(p, Ref):
            out.append({'ref': p.k})
        elif p:
            if out and isinstance(out[-1], str):
                out[-1] += p
            else:
                out.append(p)
    return out


def probability_formulas(mode, labels, lins, y_name, target=0, cuts=None, distr='logit'):
    """Save Probability Formula of a logistic model, as JMP names and writes
    it: the linear predictors, then Prob[level] from them, then Most Likely
    y, the level with the largest probability (the first of equals). mode
    'binary': lins = [the target's log odds] (Lin[target]); 'multinomial':
    lins = each level's log odds against the last (Lin[level]); 'ordinal':
    lins = [x'b] (Linear) with cuts, the thresholds a_j of P(Y <= j) =
    F(a_j + x'b), F logistic or normal (Cum[level])."""
    from .util import formula_num, formula_str
    k = len(labels)
    F = []
    if mode == 'binary':
        F.append({'name': f'Lin[{labels[target]}]', 'expr': lins[0]})
        probs = [segs('Squash(', Ref(0), ')') if j == target else segs('1 - Squash(', Ref(0), ')') for j in range(k)]
    elif mode == 'multinomial':
        for q in range(k - 1):
            F.append({'name': f'Lin[{labels[q]}]', 'expr': lins[q]})
        den = ['1']
        for q in range(k - 1):
            den += [' + Exp(', Ref(q), ')']
        probs = [segs('Exp(', Ref(q), ') / (', *den, ')') for q in range(k - 1)] + [segs('1 / (', *den, ')')]
    else:
        F.append({'name': 'Linear', 'expr': lins[0]})
        cdf = 'Squash' if distr == 'logit' else 'Normal Distribution'
        for j in range(k - 1):
            F.append({'name': f'Cum[{labels[j]}]', 'expr': segs(f'{cdf}({formula_num(cuts[j])} + ', Ref(0), ')')})
        probs = [segs(Ref(1))] + [segs(Ref(1 + j), ' - ', Ref(j)) for j in range(1, k - 1)] + [segs('1 - ', Ref(k - 1))]
    first = len(F)
    for j in range(k):
        F.append({'name': f'Prob[{labels[j]}]', 'expr': probs[j]})
    mx = ['Max(']
    for j in range(k):
        mx += ([', '] if j else []) + [Ref(first + j)]
    mx.append(')')
    parts = ['If(']
    for j in range(k - 1):
        parts += ([', '] if j else []) + [Ref(first + j), ' == ', *mx, f', {formula_str(labels[j])}']
    parts.append(f', {formula_str(labels[-1])})')
    F.append({'name': f'Most Likely {y_name}', 'expr': segs(*parts), 'character': True,
              'modelingType': 'ordinal' if mode == 'ordinal' else 'nominal', 'valueOrder': list(labels)})
    return F


def logistic_lack_of_fit(pattern, y, w, k, llf, df_fit):
    """JMP's Lack of Fit of a logistic model: the fitted model against the
    saturated one, which gives each distinct pattern of the X values its own
    probabilities of the k levels (their shares among the pattern's rows,
    each row counted by its weight). pattern: each row's pattern (codes), y:
    its level index, llf: the fitted model's log-likelihood, df_fit: its
    parameters beyond the intercepts. -LogLikelihood of Lack Of Fit is
    -llf - (-LL_saturated), ChiSquare twice that on (patterns - 1)(k - 1) -
    df_fit degrees of freedom. None when no pattern holds two rows or no
    degree of freedom is left."""
    from scipy import stats as st_
    pattern = np.asarray(pd.factorize(np.asarray(pattern))[0], dtype=int)
    y = np.asarray(y, dtype=int)
    w = np.ones(len(y)) if w is None else np.asarray(w, dtype=float)
    m = int(pattern.max()) + 1 if len(pattern) else 0
    if m >= len(y):
        return None
    cnt = np.zeros((m, k))
    np.add.at(cnt, (pattern, y), w)
    tot = cnt.sum(axis=1, keepdims=True)
    with np.errstate(divide='ignore', invalid='ignore'):
        ll_sat = float(np.sum(np.where(cnt > 0, cnt * np.log(cnt / tot), 0.0)))
    df_sat = (m - 1) * (k - 1)
    df_lof = df_sat - int(df_fit)
    if df_lof <= 0:
        return None
    nll_lof = max(-llf - (-ll_sat), 0.0)
    chi = 2 * nll_lof
    rows = [{'source': 'Lack Of Fit', 'df': float(df_lof), 'nll': nll_lof, 'chisq': chi, 'p': float(st_.chi2.sf(chi, df_lof))},
            {'source': 'Saturated', 'df': float(df_sat), 'nll': -ll_sat, 'chisq': None, 'p': None},
            {'source': 'Fitted', 'df': float(df_fit), 'nll': -float(llf), 'chisq': None, 'p': None}]
    return table([col('source', 'Source', 'text'), col('df', 'DF', 'num'), col('nll', '-LogLikelihood'), col('chisq', 'ChiSquare'),
                  col('p', 'Prob>ChiSq', 'p')], rows, patterns=m)


LOGISTIC_LOF_CODE = [
    'def lack_of_fit(pattern, y, w, k, llf, df_fit):',
    '    """The fitted model against the saturated one (each X pattern its own shares of the levels), as JMP\'s Lack of Fit."""',
    '    p_ = pd.factorize(pattern)[0]; m = p_.max() + 1',
    '    cnt = np.zeros((m, k)); np.add.at(cnt, (p_, y), w)',
    '    ll_sat = np.sum(np.where(cnt > 0, cnt * np.log(np.where(cnt > 0, cnt, 1) / cnt.sum(axis=1, keepdims=True)), 0.0))',
    '    df_lof = (m - 1) * (k - 1) - df_fit; chi = 2 * (ll_sat - llf)',
    '    return df_lof, ll_sat - llf, chi, stats.chi2.sf(chi, df_lof)   # DF, -LogLikelihood, ChiSquare and Prob>ChiSq of Lack Of Fit',
]


# ---- the Estimates menu: Indicator Parameterization and Expanded Estimates ------------------------------
# JMP's effect coding reparametrized: Indicator Parameterization Estimates code each effect-coded factor 0/1,
# its last level the reference (the same fit when the model holds the effects a crossing contains; otherwise
# a fit of its own), and Expanded Estimates give every level (combination) of a term its parameter, the
# last level's the negative sum of the others'. Both keep the report's intercept at x = 0 (estimates()).

def _last_level(d, a):
    cats = d.df[a].cat.categories if isinstance(d.df[a].dtype, pd.CategoricalDtype) else d.levels[a]
    v = list(cats)[-1]
    return v.item() if hasattr(v, 'item') else v


def indicator_rhs(d):
    """The design's right-hand side with each effect-coded factor 0/1 coded, its last level the reference."""
    return re.sub(r'C\((v\d+), Sum\)', lambda m: f'C({m.group(1)}, Treatment(reference={_last_level(d, m.group(1))!r}))', d.rhs)


def _indicator_to_effect(nm):
    """An indicator column's name as the effect-coded design names the same level (both leave out the last)."""
    return re.sub(r'C\((v\d+), Treatment\(reference=[^)]*\)\)\[T\.', r'C(\1, Sum)[S.', nm)


def _estimate_rows(d, names, b, V, dfe, use_t, alpha, labels=None, order=None):
    from scipy import stats as st_
    se = np.sqrt(np.maximum(np.diag(V), 0.0))
    crit = st_.t.ppf(1 - alpha / 2, dfe) if use_t else st_.norm.ppf(1 - alpha / 2)
    rows = []
    for j, nm in enumerate(names):
        t = b[j] / se[j] if se[j] > 0 else float('nan')
        p = float(2 * (st_.t.sf(abs(t), dfe) if use_t else st_.norm.sf(abs(t)))) if np.isfinite(t) else None
        rows.append({'term': labels[j] if labels else d.label(nm), 'estimate': float(b[j]), 'se': float(se[j]), 't': t, 'p': p,
                     'lower': float(b[j] - crit * se[j]), 'upper': float(b[j] + crit * se[j]), 'name': nm})
    rank = {'Intercept': -1}
    for i, e in enumerate(d.effects):
        for c in e.get('terms', []):
            rank.setdefault(c, i)
    key = order or (lambda r: rank.get(r['name'], len(d.effects)))
    rows.sort(key=key)
    return rows


def _estimate_columns(use_t, alpha):
    stat = 't Ratio' if use_t else 'z Ratio'
    lv = f'{100 * (1 - alpha):g}%'
    return [col('term', 'Term', 'text'), col('estimate', 'Estimate'), col('se', 'Std Error'), col('t', stat),
            col('p', 'Prob>|t|' if use_t else 'Prob>|z|', 'p'), col('lower', f'Lower {lv}'), col('upper', f'Upper {lv}')]


def indicator_estimates(d, res, alpha=0.05, df=None):
    """Indicator Parameterization Estimates: the fit's parameters with each
    effect-coded factor 0/1 coded (the last level the reference, its column
    left out), a crossing the products of the indicators. When the effect
    coded design lies in the indicator design's span (every effect a crossing
    contains is in the model) this is the same fit reparametrized: b_i = K b
    and V_i = K V K' with K = pinv(X_i) X, so the robust covariance carries
    over; otherwise the indicator design is a model of its own, fitted here
    by (weighted) least squares ('refit' True)."""
    import patsy
    Xe = np.asarray(res.model.exog, dtype=float)
    Xi_df = patsy.dmatrix(indicator_rhs(d), d.df, return_type='dataframe', NA_action='raise')
    Xi = Xi_df.to_numpy(float)
    names = list(Xi_df.columns)
    if Xi.shape[0] != Xe.shape[0]:
        raise ValueError('the indicator design does not have the fit\'s rows')
    K = pinv(Xi) @ Xe
    exact = bool(np.all(np.abs(Xi @ K - Xe).max(axis=0) <= 1e-8 * np.abs(Xe).max(axis=0))) if Xe.size else True
    use_t = getattr(res, 'use_t', True) is not False
    dfe = float(getattr(res, 'df_resid', np.inf)) if df is None else float(df)
    if exact:
        b = K @ np.asarray(res.params, dtype=float)
        V = K @ np.asarray(res.cov_params(), dtype=float) @ K.T
    else:
        import statsmodels.api as sm_
        w = np.broadcast_to(np.asarray(getattr(res.model, 'weights', 1.0), dtype=float), (Xi.shape[0],))
        mod = sm_.WLS(np.asarray(res.model.endog, dtype=float), Xi, weights=w)
        mod.df_resid = res.model.df_resid
        r2 = sized(mod).fit()
        b, V, dfe, use_t = np.asarray(r2.params, dtype=float), np.asarray(r2.cov_params(), dtype=float), float(r2.df_resid), True
    T = uncentre(d, names)
    if T is not None:
        b, V = T @ b, T @ V @ T.T
    labels = [d.label(nm) for nm in names]
    rows = _estimate_rows(d, [_indicator_to_effect(nm) for nm in names], b, V, dfe, use_t, alpha, labels=labels)
    return table(_estimate_columns(use_t, alpha), rows, refit=not exact)


def expanded_estimates(d, res, alpha=0.05, df=None):
    """Expanded Estimates: each term with categorical factors at every
    combination of their levels, its estimate the term's coded columns
    there times the parameters (for effect coding the last level's is minus
    the sum of the others'), with its standard error from the covariance;
    continuous terms as they are. The nested effects list the combinations
    that occur. Also 'L': each line's weights of the parameters (the code
    prints them from the fit)."""
    di = res.model.data.design_info
    names = list(res.params.index)
    b = np.asarray(res.params, dtype=float)
    V = np.asarray(res.cov_params(), dtype=float)
    T = uncentre(d, names)
    if T is None:
        T = np.eye(len(names))
    p = len(names)
    lines = []
    j = 0
    for term, subterms in di.term_codings.items():
        e_ = next((e for e in d.effects if e.get('patsy') and _same_term(e['patsy'], term.name())), None)
        nested = bool(e_ and (e_.get('spec') or {}).get('nest'))
        for st in subterms:
            cats, parts, widths = [], [], []
            for f in st.factors:
                fi = di.factor_infos[f]
                if fi.type == 'categorical':
                    cm = np.asarray(st.contrast_matrices[f].matrix, dtype=float)
                    a = _CAT_FACTOR.match(f.code).group(1)
                    cats.append((a, cm, len(widths), list(fi.categories)))
                    parts.append(('cat', len(cats) - 1))
                    widths.append(cm.shape[1])
                else:
                    parts.append(('num', d._part(f.code)))
                    widths.append(int(fi.num_columns))
            ncol = int(np.prod(widths)) if widths else 1
            if not cats:
                for c in range(j, j + ncol):
                    lines.append((names[c], d.label(names[c]), T[c].copy()))
                j += ncol
                continue
            cmb = list(combos(widths))
            seen = None
            if nested:
                codes = np.column_stack([pd.Categorical(d.df[a], categories=lv).codes for a, _cm, _pos, lv in cats])
                seen = {tuple(r) for r in codes.tolist()}
            for lv in itertools.product(*[range(len(c[3])) for c in cats]):
                if seen is not None and lv not in seen:
                    continue
                L = np.zeros(p)
                for k_, combo in enumerate(cmb):
                    prod = 1.0
                    for (_a, cm, pos, _l), li in zip(cats, lv):
                        prod *= cm[li, combo[pos]]
                    L[j + k_] = prod
                if not L.any():
                    continue
                lab = '*'.join(f'{d.name[cats[i][0]]}[{d.level_text(cats[i][0], cats[i][3][lv[i]])}]' if kind == 'cat' else i for kind, i in parts)
                lines.append((names[j], lab, L))
            j += ncol
    use_t = getattr(res, 'use_t', True) is not False
    dfe = float(getattr(res, 'df_resid', np.inf)) if df is None else float(df)
    # in the order of the effects as given, as the Parameter Estimates (patsy sorts terms its own way)
    rank = {'Intercept': -1}
    for i, e in enumerate(d.effects):
        for c in e.get('terms', []):
            rank.setdefault(c, i)
    lines.sort(key=lambda ln: rank.get(ln[0], len(d.effects)))
    Lm = np.array([ln[2] for ln in lines]) if lines else np.zeros((0, p))
    est, C = Lm @ b, Lm @ V @ Lm.T
    rows = _estimate_rows(d, [ln[0] for ln in lines], est, C, dfe, use_t, alpha, labels=[ln[1] for ln in lines], order=lambda r: 0)
    return table(_estimate_columns(use_t, alpha), rows, L=[{int(k): float(v) for k, v in enumerate(ln[2]) if v != 0} for ln in lines])


# ---- Unstable estimates of a logistic fit (JMP marks them) --------------------------------------------
def unstable_params(loglike, params, cov, tol=1e-3, scales=None, to=None):
    """Which parameters of a maximum likelihood fit do not settle: along a
    direction in which the estimates are least determined (an eigenvector of
    their covariance), a step of five standard errors (at most 10 on the
    scale of the linear predictor's coefficients: a flat likelihood's
    standard errors are huge, and so would the step's misalignment be) away
    from zero does not lower the log-likelihood by tol, so the data separate
    the levels along it
    (a level of a factor, or a range of X, where every row has the same
    response level) and the maximum is at infinity. Every parameter that
    takes part in such a direction (a tenth of its largest weight or more,
    each weight times the parameter's scale: the root mean square of its
    design column, so that a slope and an intercept compare by what they do
    to the linear predictor), or whose variance is not finite, is unstable.
    loglike(v) is the fit's log-likelihood at the parameter vector v (in the
    covariance's order). to: for a fit in coordinates of its own, the matrix
    that takes its parameters to the report's: the directions are the fit's,
    the marks (and the scales) the report's parameters'."""
    b = np.asarray(params, dtype=float).ravel()
    C = np.asarray(cov, dtype=float)
    out = np.zeros(len(b), dtype=bool)
    if not len(b):
        return out
    bad = ~np.isfinite(np.diag(C)) | (np.diag(C) < 0)
    out |= bad if to is None else np.abs(to)[:, bad].sum(axis=1) > 0
    ok = ~bad
    if not ok.any():
        return out
    Cs = C[np.ix_(ok, ok)]
    if not np.all(np.isfinite(Cs)):
        return out | ok
    lam, U = np.linalg.eigh((Cs + Cs.T) / 2)
    idx = np.flatnonzero(ok)
    try:
        L0 = float(loglike(b))
    except Exception:
        return out
    for i in range(len(lam)):
        if not lam[i] > 0:
            continue
        u = np.zeros(len(b))
        u[idx] = U[:, i]
        s = 1.0 if float(u @ b) >= 0 else -1.0
        step = min(5 * math.sqrt(lam[i]), 10.0)
        try:
            L1 = float(loglike(b + s * step * u))
        except Exception:
            continue
        if np.isfinite(L1) and L1 > L0 - tol:
            su = np.abs(u if to is None else to @ u) * (1.0 if scales is None else np.asarray(scales, dtype=float))
            out |= su >= 0.1 * np.max(su)
    return out
