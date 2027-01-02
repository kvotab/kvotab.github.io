"""Bivariate Analysis and Matched Pairs.

Bivariate Analysis studies one response against one factor; their modeling types
choose the analysis, as JMP does:

    Y continuous,  X continuous   Bivariate     line, polynomial, special,
                                                spline, local smoother, each
                                                value, robust, orthogonal,
                                                quantile, ellipses, contours
    Y continuous,  X categorical  Oneway        ANOVA, t tests, comparisons,
                                                rank tests, Brunner-Munzel,
                                                variances, equivalence,
                                                power, ANOM, Poisson rates
    Y categorical, X continuous   Logistic      Logit (GLM with weights),
                                                MNLogit, OrderedModel
    Y categorical, X categorical  Contingency   the crosstab, chi-square and
                                                exact tests, measures,
                                                kappa, relative risk, two
                                                proportions, CMH and
                                                Breslow-Day

Matched Pairs compares paired responses (their difference against their
mean); binary responses get Cochran's Q and McNemar's tests.

Weight and Freq. Freq counts a row that many times; Weight weights it. The
least-squares fits use both: weighted least squares on weight x freq, with
the residual degrees of freedom counted from Freq (statsmodels counts rows,
so the model's df_resid is set before fitting). Where the statsmodels or
scipy function takes no weights (rank tests, robust and quantile fits, the
local smoother, MNLogit, OrderedModel), whole-number frequencies are
counted by repeating rows and Weight is not used; the result says so in
'notes'.

Every result carries 'code', Python that computes it from a CSV export of
the table, and results about rows carry 'rows', the page's row numbers.
"""
import json
import math

import numpy as np
import pandas as pd
from scipy import special, stats

from . import data, models, multcomp
from .registry import api
from .util import Rows, alike, code_head, col, density_unit, digits_for, enough_weight, lowess_units, one_line, plain_spline, shown, smoothing_spline, source_of, unit_of
from .util import table as rtable

J = json.dumps
MAX_EXPANDED = 3_000_000     # rows after repeating Freq, at most
SEED = 20260926              # quasi-Monte Carlo integrals, random tables and subsamples: the same numbers every time
MOST_PAIRS = 2_000_000       # pairs of levels compared, at most: those of 2000 levels
MOST_IN_MATRIX = 100         # levels in a threshold matrix, at most: a row and a column for each
MOST_LETTERS = 200           # connecting letters, at most: a column for each
SIMULATED = 20               # levels up to which Dunnett's test and the Analysis of Means are scipy's, simulated; with more they are integrated (multcomp.py)
FITTED = 100                 # levels up to which the code shown fits their means with statsmodels, by a matrix with a column for each; with more it is slow, and the code works from each level's sums
PAIR_BY_PAIR = 6             # levels up to which the code shown for Games-Howell takes scipy's studentized range for each pair, some tenths of a second


# ---- shared pieces -----------------------------------------------------------

def _q(name):
    """A column name in a patsy formula."""
    return name if str(name).isidentifier() else f'Q({J(str(name))})'


def _lvtext(v):
    """A level as text: 12.0 as 12."""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v)


def _head(table_name, where=None, imports=(), table=None, rows=None):
    """The top of a code snippet: read the table, keep the group's rows (and,
    given the table and the report's rows, leave out the group's rows the
    report does not use: excluded, or filtered out)."""
    lines = [code_head(table_name, list(imports))]
    for w in where or []:
        shows = shown(table, w['column'], stat=False)   # (a date or a time as its cells show it)
        text = shows(float(w['value'])) if shows else _lvtext(w['value'])
        lines.append(f'df = df[df[{J(w["column"])}] == {J(w["value"])}]   # only the rows where {one_line(w["column"])} is {one_line(text)}')
    if table is not None:
        lines += _rows_drop(table, rows, where)
    return lines


# ---- the graphs as matplotlib code ----------------------------------------------
# Under each graph the report shows Python that draws it with matplotlib from a
# CSV export of the table (the notebook runs it), with the light theme's
# colours and the graph's size at 100 pixels an inch. A Bivariate graph is put
# together in the page (the points, and a fragment from each fit: 'plot'); the
# other graphs' code comes whole from the function that makes their numbers.
BASE, BAR, RED, GREEN, PURPLE, GREY, TEXT, MUTED = '#2f6690', '#8fa9c2', '#b0413e', '#3a7d44', '#6c5b7b', '#8a8a8a', '#161b22', '#5d6773'
PALETTE = ['#2f6690', '#d9822b', '#3a7d44', '#b0413e', '#6c5b7b', '#1f9e89', '#c0a000', '#8c564b', '#e377c2', '#7f7f7f', '#17becf', '#9467bd']
PLT = 'import matplotlib.pyplot as plt'


def _rows_drop(table, rows, where):
    """The line that leaves out the rows of the group (the By's where) that
    the report does not use: excluded, or filtered out."""
    if rows is None or table not in data.TABLES:
        return []
    n = data.TABLES[table]['n']
    mask = np.ones(n, dtype=bool)
    for w in where or []:
        v = data.raw(table, w['column'])
        mask &= np.asarray(v == w['value'], dtype=bool)
    drop = sorted(set(np.flatnonzero(mask).tolist()) - {int(r) for r in rows})
    return [f'df = df.drop(index={drop})   # the rows the report leaves out (excluded, or filtered out)'] if drop else []


def _plot_head(table, rows, where, table_name, imports=()):
    """The top of a graph's code: the table, the group's rows, matplotlib."""
    return _head(table_name, where, [PLT, *imports]) + _rows_drop(table, rows, where)


def _frame_code(cols, weight, freq, frame='d', src='df'):
    """The rows with every column and a positive Weight and Freq, as the report takes them."""
    c = [f'{frame} = {src}[{J(list(dict.fromkeys(v for v in cols if v)))}].dropna()']
    we = _wexpr(weight, freq, frame)
    if we:
        c.append(f'{frame} = {frame}[{we} > 0]   # the rows with a positive weight')
    return c


def _figure(w, h, extra=''):
    return f'fig, ax = plt.subplots(figsize=({w / 100:g}, {h / 100:g}), layout="constrained"{extra})'


def _wf(df, table, weight, freq):
    """The Weight and Freq of the rows of df; rows with a missing, zero or
    negative weight or frequency are dropped."""
    n = len(df)
    w = data.series(table, weight, df.index, as_category=False).to_numpy(float) if weight else np.ones(n)
    f = data.series(table, freq, df.index, as_category=False).to_numpy(float) if freq else np.ones(n)
    ok = np.isfinite(w) & np.isfinite(f) & (w > 0) & (f > 0)
    return df[ok], w[ok], f[ok]


def _reps(f):
    """Freq as whole repeat counts, for functions that take no weights."""
    if f is None:
        return None
    r = np.rint(f)
    if np.any(np.abs(f - r) > 1e-9):
        raise ValueError('Freq must hold whole numbers for this analysis (it is counted by repeating rows)')
    if r.sum() > MAX_EXPANDED:
        raise ValueError(f'Freq adds up to {int(r.sum())} rows, more than {MAX_EXPANDED} for this analysis')
    return r.astype(int)


def _wexpr(weight, freq, frame='d'):
    parts = [f'{frame}[{J(c)}]' for c in (weight, freq) if c]
    return ' * '.join(parts) if parts else None


def _unexpand(values, reps):
    """Values of repeated rows back to one per row (the first copy)."""
    if reps is None:
        return values
    starts = np.concatenate([[0], np.cumsum(reps)[:-1]])
    return np.asarray(values)[starts]


def _tab(cols, rows, **extra):
    return rtable(cols, rows, **extra)


class _XY:
    """Continuous Y and X with the rows' weights and frequencies; unit: what
    the fits divide X by (a date is counted in days, util.unit_of)."""

    def __init__(self, y, x, w, f, rows, weight, freq, unit=1):
        self.y, self.x, self.w, self.f, self.rows = y, x, w, f, rows
        self.weight, self.freq, self.unit = weight, freq, unit
        self.wf = w * f
        self.n = len(y)
        self.N = float(np.sum(f))
        self.weighted = bool(weight or freq)

    def expand(self):
        """(y, x, reps) with Freq counted by repeating rows."""
        if not self.freq:
            return self.y, self.x, None
        r = _reps(self.f)
        return np.repeat(self.y, r), np.repeat(self.x, r), r


def _xy(table, y, x, rows=None, weight=None, freq=None):
    if y == x:
        raise ValueError('Y and X are the same column')
    df = data.frame(table, [y, x, weight, freq], rows, as_category=False)
    df, w, f = _wf(df, table, weight, freq)
    yv = df[y].to_numpy(float)
    xv = df[x].to_numpy(float)
    ok = np.isfinite(yv) & np.isfinite(xv)
    return _XY(yv[ok], xv[ok], w[ok], f[ok], df.index.to_numpy()[ok], weight, freq, unit_of(table, x))


def _off(v, sds=1e4):
    """What a fit takes off its regressor v: the mean of one so far from zero
    beside its spread (dates and times within a day) that a line's band would
    lose its digits, else 0."""
    m = float(np.mean(v))
    return m if abs(m) > sds * float(np.std(v)) > 0 else 0.0


def _size(v):
    """What a fit divides its regressor v by: a power of ten for one so large
    or so small beside the column of ones that least squares may lose one of
    the two, else 1."""
    s = float(np.std(v))
    return 1.0 if not s > 0 or 1e-5 < s < 1e5 else 10.0 ** round(math.log10(s))


def _x_code(expr, unit=1, off=0.0, factor=False, size=1.0):
    """X as the fits take it, in the shown code: expr, in days for a date, and
    from off (in that unit) where the fit takes it off, and by size where it
    divides it; factor: to be multiplied, so in parentheses where it needs
    them."""
    s = (expr if unit == 1 else f'{expr} / {unit}') + (f' - {off!r}' if off else '')
    if size != 1:
        return f'{f"({s})" if off else s} / {size:g}'
    return f'({s})' if factor and off else s


def _at_zero(off, p=2, size=1.0):
    """The matrix that puts the parameters (Intercept, slope, ...; p of them)
    of a fit on (X - off) / size back at X = 0 and per unit of X; None
    without off and size."""
    if not off and size == 1:
        return None
    T = np.eye(p)
    T[0, 1], T[1, 1] = -off / size, 1 / size
    return T


OFF_NOTE = '   # about X\'s mean, for X lies far from zero: the report has the Intercept at X = 0, Intercept - mean * slope'


def _fit_wls(X, yv, xy):
    """Least squares with the page's weights, the residual df from Freq."""
    import statsmodels.api as sm
    mod = sm.WLS(yv, X, weights=xy.wf) if xy.weighted else sm.OLS(yv, X)
    return models.sized(mod, xy.N if xy.freq else None).fit()


def _fit_design(d, f):
    """models.build's design, fitted with the residual df from Freq."""
    import statsmodels.formula.api as smf
    if d.weights is not None:
        mod = smf.wls(d.formula, data=d.df, weights=d.weights)
    else:
        mod = smf.ols(d.formula, data=d.df)
    res = models.sized(mod, None if f is None else float(np.sum(f))).fit()
    models.attach_terms(d, res)
    return res


def _freq_of(table, freq, index):
    return data.series(table, freq, index, as_category=False).to_numpy(float) if freq else None


def _all_x(table, y, x, where, domain=None, need_x=True):
    """The rows a saved prediction covers, as JMP's: every row of the
    report's group (the By's and a Group By level's rows) whose X has a
    value (in the domain of X's transformation, when given), the rows the
    fit left out (excluded, missing Y) too. Returns (rows, x, y), y NaN
    where it is missing."""
    xv = np.asarray(data.raw(table, x), dtype=float)
    ok = models.group_mask(table, where)
    if need_x:
        ok &= np.isfinite(xv)
    if domain is not None:
        with np.errstate(all='ignore'):
            ok &= np.asarray(domain(np.where(np.isfinite(xv), xv, 0.0)), dtype=bool)
    idx = np.flatnonzero(ok)
    yv = data.raw(table, y, idx)
    return idx, xv[idx], (np.asarray(yv, dtype=float) if data.meta(table, y).get('dataType') == 'numeric' else yv)


def _fit_formula(table, where, expr):
    """A fit's prediction as formula text, for the rows of its group only."""
    return models.formula_where(table, where, expr)


def _fit_formula_parts(table, where, expr):
    """A Bivariate fit's formula as its expression and its group's condition
    (None without By or Group By): the page joins a Group By's levels into
    one column, If(cond1, expr1, cond2, expr2, .)."""
    return {'expr': expr, 'cond': models.where_condition(table, where)}


def _row_weights(table, weight, freq, idx):
    """Weight times Freq of rows, 1 where a row has none (a row outside the
    fit is an individual of weight 1)."""
    w = np.ones(len(idx))
    for c in (weight, freq):
        if c:
            v = np.asarray(data.raw(table, c, idx), dtype=float)
            w = w * np.where(np.isfinite(v) & (v > 0), v, 1.0)
    return w


def _all_linear(res, d, table, where, weight, freq, alpha):
    """Every row's prediction of a least squares fit on models.build's design
    (the rows of _all_x), with the confidence limits of the mean and of an
    individual (as _row_values gives them for the rows of the fit)."""
    di = res.model.data.design_info
    idx, X, _ = models.new_rows(d, di, table, where)
    b, V = np.asarray(res.params, float), np.asarray(res.cov_params(), float)
    pred = X @ b
    se = np.sqrt(np.maximum(np.einsum('ij,jk,ik->i', X, V, X), 0))
    t = float(stats.t.ppf(1 - alpha / 2, res.df_resid))
    si = np.sqrt(se ** 2 + float(res.scale) / _row_weights(table, weight, freq, idx))
    yv = np.asarray(data.raw(table, d.y, idx), dtype=float)
    return {'rows': idx, 'predicted': pred, 'residual': yv - pred, 'lo_mean': pred - t * se, 'hi_mean': pred + t * se,
            'lo_indiv': pred - t * si, 'hi_indiv': pred + t * si}


def _line_formula(a, b, x, unit=1):
    """a + b x as formula text (a date in days)."""
    from .util import formula_num, formula_ref
    return f'{formula_num(a)} + {formula_num(b)} * {_x_text(formula_ref(x), unit)}'


def _x_text(ref, unit):
    return ref if unit == 1 else f'({ref} / {unit})'


def _summary_of_fit(res, yv, wf, count):
    """JMP's Summary of Fit. count: the observations (Freq summed)."""
    df_total = float(res.df_resid + res.df_model)
    r2 = float(res.rsquared)
    r2a = 1 - (1 - r2) * df_total / res.df_resid if res.df_resid > 0 else None
    rows = [
        {'stat': 'RSquare', 'value': r2},
        {'stat': 'RSquare Adj', 'value': r2a},
        {'stat': 'Root Mean Square Error', 'value': float(np.sqrt(res.mse_resid)) if res.df_resid > 0 else None},
        {'stat': 'Mean of Response', 'value': float(np.average(yv, weights=wf))},
        {'stat': 'Observations (or Sum Wgts)', 'value': float(count)},
    ]
    return _tab([col('stat', '', 'text'), col('value', '')], rows)


def _estimates(res, names, alpha, stat='t', T=None):
    """Parameter Estimates from any statsmodels result with params, bse; T:
    the matrix that takes its parameters to the report's (_at_zero)."""
    ci = np.asarray(res.conf_int(alpha))
    lv = f'{100 * (1 - alpha):g}%'
    rows = []
    for j, nm in enumerate(names):
        rows.append({'term': nm, 'estimate': float(np.asarray(res.params)[j]), 'se': float(np.asarray(res.bse)[j]),
                     't': float(np.asarray(res.tvalues)[j]), 'p': float(np.asarray(res.pvalues)[j]),
                     'lower': float(ci[j, 0]), 'upper': float(ci[j, 1])})
    if T is not None:
        b, V = T @ np.asarray(res.params, float), T @ np.asarray(res.cov_params(), float) @ T.T
        law = stats.norm if stat == 'z' else stats.t(float(res.df_resid))
        for j, r in enumerate(rows):
            se = math.sqrt(V[j, j])
            t, half = b[j] / se if se > 0 else float('nan'), float(law.ppf(1 - alpha / 2)) * se
            r.update({'estimate': float(b[j]), 'se': se, 't': float(t), 'p': float(2 * law.sf(abs(t))), 'lower': float(b[j] - half), 'upper': float(b[j] + half)})
    lab = 'z Ratio' if stat == 'z' else 't Ratio'
    pl = 'Prob>|z|' if stat == 'z' else 'Prob>|t|'
    return _tab([col('term', 'Term', 'text'), col('estimate', 'Estimate'), col('se', 'Std Error'), col('t', lab), col('p', pl, 'p'),
                 col('lower', f'Lower {lv}', hidden=True), col('upper', f'Upper {lv}', hidden=True)], rows)


def _lack_of_fit(res, xv, yv, wf, f):
    """Pure error from rows with the same X; the rest of the error is lack
    of fit. None when no X value repeats."""
    ux, inv = np.unique(xv, return_inverse=True)
    g = len(ux)
    sw = np.bincount(inv, weights=wf)
    m = np.bincount(inv, weights=wf * yv) / sw
    pe_ss = float(np.sum(wf * (yv - m[inv]) ** 2))
    pe_df = float(np.sum(f)) - g
    lof_df = float(res.df_resid) - pe_df
    if pe_df <= 0 or lof_df <= 0:
        return None
    lof_ss = float(res.ssr) - pe_ss
    fr = (lof_ss / lof_df) / (pe_ss / pe_df) if pe_ss > 0 else None
    p = float(stats.f.sf(fr, lof_df, pe_df)) if fr is not None else None
    tss = float(res.centered_tss)
    rows = [
        {'source': 'Lack Of Fit', 'df': lof_df, 'ss': lof_ss, 'ms': lof_ss / lof_df, 'f': fr, 'p': p},
        {'source': 'Pure Error', 'df': pe_df, 'ss': pe_ss, 'ms': pe_ss / pe_df, 'f': None, 'p': None},
        {'source': 'Total Error', 'df': float(res.df_resid), 'ss': float(res.ssr), 'ms': None, 'f': None, 'p': None},
    ]
    return _tab([col('source', 'Source', 'text'), col('df', 'DF'), col('ss', 'Sum of Squares'), col('ms', 'Mean Square'),
                 col('f', 'F Ratio'), col('p', 'Prob > F', 'p')], rows, max_rsq=1 - pe_ss / tss if tss > 0 else None)


def _anova(res, source='Model'):
    t = models.anova(None, res)
    t['rows'][0]['source'] = source
    return t


def _thin(n, most=400):
    """Indices of at most `most` points spread over n, first and last kept."""
    if n <= most:
        return np.arange(n)
    return np.unique(np.linspace(0, n - 1, most).round().astype(int))


def _grid(lo, hi, n=160):
    if not hi > lo:
        return np.array([lo, hi], float)
    return np.linspace(lo, hi, n)


def _lvcode(v):
    """A level as a Python literal for the code under a result: 12.0 as 12,
    text quoted."""
    if isinstance(v, (bool, np.bool_)):
        return repr(bool(v))
    if isinstance(v, (int, float, np.integer, np.floating)):
        f = float(v)
        return str(int(f)) if f.is_integer() else repr(f)
    return J(str(v))


def _fin(v):
    """A float, or None for a missing or undefined value (NaN)."""
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) else f


# ---- Effect sizes and Bayes factors (Distribution's Test Mean uses them too) ----
#
# Exact intervals invert the noncentral t and F distributions: the
# noncentralities at which the observed statistic is the upper and the lower
# alpha/2 point (Steiger and Fouladi 1997, Cumming and Finch 2001, Smithson
# 2003, Steiger 2004). The Bayes factors are Rouder et al.'s (2009) JZS t
# tests and Ly, Verhagen and Wagenmakers' (2016) test of a correlation.

JZS_R = math.sqrt(2) / 2     # the default scale of the Cauchy prior on δ ("medium")


def hedges_j(df):
    """Hedges' (1981) exact correction J = Γ(ν/2)/(√(ν/2) Γ((ν−1)/2)): J·d
    is unbiased for δ under normality (about 1 − 3/(4ν − 1))."""
    if not df > 1:
        return float('nan')
    return math.exp(math.lgamma(df / 2) - 0.5 * math.log(df / 2) - math.lgamma((df - 1) / 2))


def _falls_to(fun, target, start, scale, low=-math.inf):
    """The x at which fun, decreasing in x, equals target: a bracket grown
    outward from start, then brentq. None when fun stays below target down
    to low (the root would be below the limit)."""
    from scipy.optimize import brentq
    g = lambda v: fun(v) - target
    a, b = max(low, start - scale), start + scale
    for _ in range(80):
        ga = g(a)
        if ga < 0:
            if a <= low:
                return None
            a = max(low, a - 2 * (b - a))
            continue
        if g(b) > 0:
            b = b + 2 * (b - a)
            continue
        return float(brentq(g, a, b, xtol=1e-12, rtol=1e-13, maxiter=500))
    return float('nan')


def nct_cdf(t, df, lam):
    """stats.nct.cdf(t, df, λ), and the 0 or 1 for which scipy gives nan where
    λ lies far on the other side of zero from t."""
    p = float(stats.nct.cdf(t, df, lam))
    return p if p == p else float(lam < t)


def nct_interval(t, df, alpha):
    """The 1 − alpha interval of the noncentrality λ of a t statistic on df
    degrees of freedom: stats.nct.cdf(t, df, λ) is 1 − alpha/2 at the lower
    limit and alpha/2 at the upper."""
    cdf = lambda lam: nct_cdf(t, df, lam)
    s = 2 * math.sqrt(1 + t * t / (2 * df))
    return _falls_to(cdf, 1 - alpha / 2, t, s), _falls_to(cdf, alpha / 2, t, s)


def ncf_interval(F, d1, d2, alpha):
    """The 1 − alpha interval of the noncentrality λ ≥ 0 of an F statistic:
    stats.ncf.cdf(F, d1, d2, λ) is 1 − alpha/2 at the lower limit and
    alpha/2 at the upper; a limit is 0 when even λ = 0 puts F below that
    point."""
    cdf = lambda lam: float(stats.ncf.cdf(F, d1, d2, lam)) if lam > 0 else float(stats.f.cdf(F, d1, d2))
    start = max(1.0, (F - 1) * d1)
    s = 2 + 2 * math.sqrt(max(start, 1.0))
    lo = _falls_to(cdf, 1 - alpha / 2, start, s, low=0.0)
    hi = _falls_to(cdf, alpha / 2, start, s, low=0.0)
    return (0.0 if lo is None else lo), (0.0 if hi is None else hi)


def smd_rows(d, t, df, k, alpha, names=("Cohen's d", "Hedges' g")):
    """The rows of an Effect Size table for a standardized mean difference d
    whose t statistic is t = d/k on df degrees of freedom: the exact
    interval of δ from the noncentral t (λ = δ/k), and Hedges' g = J·d with
    the interval multiplied by J."""
    lo, hi = nct_interval(t, df, alpha)
    lo, hi = (lo * k if lo is not None else None), (hi * k if hi is not None else None)
    j = hedges_j(df)
    return [{'effect': names[0], 'estimate': d, 'lower': lo, 'upper': hi, 'method': 'noncentral t'},
            {'effect': names[1], 'estimate': j * d, 'lower': j * lo if lo is not None else None, 'upper': j * hi if hi is not None else None,
             'method': 'noncentral t × J', 'j': j}]


def bonett_se(d, v1, v2, n1, n2, r=None):
    """Bonett's (2008) standard error of a mean difference standardized by
    √((s₁² + s₂²)/2): two independent groups, or (r given) two paired
    measurements of n units."""
    s2 = (v1 + v2) / 2
    if r is None:
        df1, df2 = n1 - 1, n2 - 1
        return math.sqrt(d * d * (v1 * v1 / df1 + v2 * v2 / df2) / (8 * s2 * s2) + (v1 / df1 + v2 / df2) / s2)
    df = n1 - 1
    vd = v1 + v2 - 2 * r * math.sqrt(v1 * v2)
    return math.sqrt(d * d * (v1 * v1 + v2 * v2 + 2 * r * r * v1 * v2) / (8 * df * s2 * s2) + vd / (df * s2))


def jzs(t, n, df, r):
    """The logarithms of the Bayes factors of a t statistic against δ = 0 (Rouder
    et al. 2009, eq. 1) for δ ~ Cauchy(0, r), for δ > 0 and for δ < 0 alone (that
    half of the prior, doubled). n is the sample size, n₁n₂/(n₁ + n₂) of two
    samples, df the t's degrees of freedom. δ | g ~ N(0, g r²) with g ~ inverse
    gamma(½, ½): a sum over u = log g. The part of the likelihood with δ on the
    other side than t is an incomplete beta function, far out by its integral."""
    a, u = (df + 1) / 2, np.arange(-8, 60 + 2 * np.log1p(abs(t) / (r * np.sqrt(n))), 0.05)
    k = n * r ** 2 * np.exp(u)
    x = (df + t ** 2 / (1 + k)) / (df + t ** 2)
    w = np.log(0.05) - (u + np.exp(-u) + np.log(2 * np.pi * (1 + k))) / 2
    both = special.logsumexp(w - a * np.log(x))
    far, (v, q) = -a * np.log(x) > 30, special.roots_laguerre(40)
    tail = (q * (1 - x[:, None] * np.exp(-v / a)) ** -0.5).sum(axis=1) / (a * special.beta(a, 0.5))
    against = special.logsumexp(w + np.where(far, np.log(tail), np.log(special.betainc(a, 0.5, np.where(far, 1, x))) - a * np.log(x)))
    along = both + np.log(2 - np.exp(against - both))
    return np.array([both, along, against] if t > 0 else [both, against, along])


def _bf_row(label, log_bf10):
    """A row of a Bayes Factor table from log BF10 (BF01 its inverse)."""
    lb = float(log_bf10)
    big = 700.0   # exp overflows beyond about 709
    bf10 = math.exp(lb) if lb < big else float('inf')
    bf01 = math.exp(-lb) if -lb < big else float('inf')
    return {'alternative': label, 'bf10': bf10, 'bf01': bf01, 'log10': lb / math.log(10)}


def jzs_rows(t, n, df, r, labels):
    """The Bayes Factor table of a t statistic: two-sided, then δ > 0, δ < 0
    (labels in that order)."""
    return [_bf_row(label, lb) for label, lb in zip(labels, jzs(t, n, df, r))]


def jzs_code(df, r, what):
    """The lines under a shown t and n: the function, and the three factors."""
    return [source_of(jzs), f'lb = jzs(t, n, {df}, {r!r}); print(np.exp(lb), lb / np.log(10))   # BF10: {what}; and their log₁₀. BF01 = 1/BF10']


def pearson_bf(r, n, kappa):
    """The logarithms of the Bayes factors of a correlation r of n pairs against
    ρ = 0 (Ly, Verhagen and Wagenmakers 2016), for ρ of a beta(1/κ, 1/κ)
    distribution stretched to (-1, 1), for ρ > 0 and for ρ < 0 alone (that half
    of the prior, doubled): the exact likelihood of ρ given r (Hotelling's form
    of the density of r), a sum over u = log|atanh ρ| on each side."""
    h = min(0.05, 0.4 / (np.arctanh(abs(r)) * np.sqrt(n + 2 / kappa) + 1))      # (a likelihood about 1/√n wide in atanh ρ)
    u = np.arange(-45, 3.5, h)
    z = np.exp(u)
    log_1_rho2 = np.log(4) - 2 * z - 2 * np.log1p(np.exp(-2 * z))
    prior = (1 - 2 / kappa) * np.log(2) - special.betaln(1 / kappa, 1 / kappa)

    def side(sign):
        p = sign * r * np.tanh(z)
        ratio = special.hyp2f1(0.5, 0.5, n - 0.5, (1 + p) / 2) / special.hyp2f1(0.5, 0.5, n - 0.5, 0.5)
        return prior + np.log(h) + special.logsumexp(u + ((n - 1) / 2 + 1 / kappa) * log_1_rho2 - (n - 1.5) * np.log1p(-p) + np.log(ratio))
    above, below = side(1), side(-1)
    return np.array([np.logaddexp(above, below), np.log(2) + above, np.log(2) + below])


def _es_table(rows, alpha):
    lv = f'{100 * (1 - alpha):g}%'
    return _tab([col('effect', 'Effect Size', 'text'), col('estimate', 'Estimate'), col('lower', f'Lower {lv}'), col('upper', f'Upper {lv}'),
                 col('method', 'Interval', 'text')], rows)


def _bf_table(rows):
    return _tab([col('alternative', 'Alternative', 'text'), col('bf10', 'BF10'), col('bf01', 'BF01'), col('log10', 'log10 BF10', hidden=True)], rows)


# ---- Bivariate ----------------------------------------------------------------

@api('bivariate.bivariate')
def bivariate(table, y, x, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Summary Statistics of a scatterplot: the means, standard deviations,
    correlation and covariance of X and Y."""
    from statsmodels.stats.weightstats import DescrStatsW
    xy = _xy(table, y, x, rows, weight, freq)
    if xy.n < 2:
        return {'error': 'fewer than two rows with both values', 'n': xy.n}
    enough_weight(xy.wf)
    d = DescrStatsW(np.column_stack([xy.x, xy.y]), weights=xy.wf, ddof=1)
    cov = np.asarray(d.cov)
    sd = np.sqrt(np.diag(cov))
    r = float(cov[0, 1] / (sd[0] * sd[1])) if sd[0] > 0 and sd[1] > 0 else None
    out = {'n': xy.N, 'n_rows': xy.n, 'mean_x': float(d.mean[0]), 'mean_y': float(d.mean[1]), 'sd_x': float(sd[0]), 'sd_y': float(sd[1]),
           'r': r, 'cov': float(cov[0, 1])}
    c = _head(table_name, where, ['from statsmodels.stats.weightstats import DescrStatsW'], table=table, rows=rows)
    c.append(f'd = df[[{J(x)}, {J(y)}]].dropna()')
    we = _wexpr(weight, freq)
    if we:
        c[-1] = f'd = df[[{", ".join(J(v) for v in (x, y, weight, freq) if v)}]].dropna()'
        c.append(f'print(DescrStatsW(d[[{J(x)}, {J(y)}]], weights={we}, ddof=1).cov)')
    else:
        c.append('print(d.mean(), d.std(), d.corr(), d.cov())')
    out['code'] = '\n'.join(c)
    return out


@api('bivariate.bivariate_bf')
def bivariate_bf(table, y, x, kappa=1.0, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Bayes Factor of the Pearson correlation (Ly, Verhagen and Wagenmakers
    2016): ρ ~ stretched beta(1/κ, 1/κ) on (−1, 1) under the alternative
    (κ = 1, uniform, by default), the exact likelihood of ρ given r;
    two-sided and one-sided (ρ > 0, ρ < 0). Freq counts rows; Weight is
    not used."""
    xy = _xy(table, y, x, rows, weight, freq)
    if not (kappa and kappa > 0):
        return {'error': 'the width κ of the prior must be positive'}
    try:
        yv, xv, _ = xy.expand()
    except ValueError as e:
        return {'error': str(e)}
    n = len(yv)
    if n < 3:
        return {'error': 'fewer than three rows with both values'}
    if np.std(xv) == 0 or np.std(yv) == 0:
        return {'error': 'a column is constant: no correlation'}
    r = float(stats.pearsonr(xv, yv).statistic)
    if abs(r) >= 1 - 1e-12:
        return {'error': 'the points lie on a line (r = ±1): the Bayes factor is infinite'}
    rows_out = [_bf_row(label, lb) for label, lb in zip(('ρ ≠ 0', 'ρ > 0', 'ρ < 0'), pearson_bf(r, n, kappa))]
    out = {'table': _bf_table(rows_out), 'r': r, 'n': n, 'kappa': kappa, 'notes': ['Weight is not used by the Bayes factor; Freq is.'] if weight else []}
    c = _head(table_name, where, ['from scipy import special, stats'], table=table, rows=rows)
    c.append(f'd = df[[{", ".join(J(v) for v in (x, y, freq) if v)}]].dropna()')
    if freq:
        c.append(_repeat_code(freq))
    c.append(f'r, n = stats.pearsonr(d[{J(x)}], d[{J(y)}]).statistic, len(d)')
    c.append(source_of(pearson_bf))
    c.append(f'lb = pearson_bf(r, n, {kappa!r}); print(np.exp(lb), lb / np.log(10))   # BF10: ρ ≠ 0, ρ > 0, ρ < 0; and their log₁₀. BF01 = 1/BF10')
    out['code'] = '\n'.join(c)
    return out


def _poly_labels(d, x):
    lab = {}
    a = d.alias[x]
    m = d.value_text(a, d.means.get(a))
    for i, e in enumerate(d.effects):
        for c in e.get('terms', []):
            lab[c] = x if i == 0 else f'({x}-{m})^{i + 1}'
    return lab


@api('bivariate.fit_poly')
def fit_poly(table, y, x, degree=1, rows=None, weight=None, freq=None, alpha=0.05, want_rows=False, where=None, table_name='data'):
    """Fit Line (degree 1) and Fit Polynomial (2 to 6): least squares on X
    and centred powers of X, JMP's Summary of Fit, Lack Of Fit, Analysis of
    Variance and Parameter Estimates, and the fitted curve with confidence
    curves for the mean and for individuals."""
    if y == x:
        return {'error': 'Y and X are the same column'}
    degree = int(max(1, min(6, int(degree))))
    d = models.center_main_effects(models.build(table, y, [[x] * k for k in range(1, degree + 1)], rows, weight, freq, center=True), 1e4)
    n = len(d.df)
    if n < degree + 2:
        return {'error': f'{n} rows with both values: too few for degree {degree}'}
    f = _freq_of(table, freq, d.df.index)
    wf = np.asarray(d.weights, float) if d.weights is not None else np.ones(n)
    count = float(np.sum(f)) if f is not None else float(n)
    res = _fit_design(d, f)
    yv = d.df[d.y_alias].to_numpy(float)
    xv = d.df[d.alias[x]].to_numpy(float)
    est = models.estimates(d, res, alpha)
    lab = _poly_labels(d, x)
    for r in est['rows']:
        r['term'] = lab.get(r['name'], r['term'])
    for c in est['columns']:
        if c['key'] in ('lower', 'upper'):
            c['hidden'] = True
    g = _grid(float(xv.min()), float(xv.max()))
    sf = res.get_prediction(d.frame_for({x: g})).summary_frame(alpha=alpha)
    out = {'kind': 'poly', 'degree': degree, 'n': count, 'alpha': alpha,
           'terms': [{'term': r['term'], 'estimate': r['estimate']} for r in est['rows']],
           'summary': _summary_of_fit(res, yv, wf, count if d.weights is None or not weight else float(np.sum(wf))),
           'lack_of_fit': _lack_of_fit(res, xv, yv, wf, f if f is not None else np.ones(n)),
           'anova': _anova(res), 'estimates': est,
           'rmse': float(np.sqrt(res.mse_resid)), 'rsquare': float(res.rsquared),
           'curve': {'x': g, 'fit': sf['mean'].to_numpy(), 'lo_fit': sf['mean_ci_lower'].to_numpy(), 'hi_fit': sf['mean_ci_upper'].to_numpy(),
                     'lo_ind': sf['obs_ci_lower'].to_numpy(), 'hi_ind': sf['obs_ci_upper'].to_numpy()}}
    if want_rows:
        out['row_values'] = _row_values(res, d.df.index.to_numpy(), yv, np.asarray(res.model.exog), wf, alpha)
        out['all_rows'] = _all_linear(res, d, table, where, weight, freq, alpha)
        out['formula'] = _fit_formula_parts(table, where, models.formula_linear(d, res.model.data.design_info, np.asarray(res.params, float), table))
    formula = models.code_formula(d)
    c = _head(table_name, where, table=table, rows=rows)
    c.append(f'd = df[[{J(x)}, {J(y)}{", " + J(weight) if weight else ""}{", " + J(freq) if freq else ""}]].dropna()')
    we = _wexpr(weight, freq)
    if we:
        c.append(f'mod = smf.wls({J(formula)}, d, weights={we})')
    else:
        c.append(f'mod = smf.ols({J(formula)}, d)')
    own = models.sized_code(res.model.exog, y=res.model.endog)
    c += own
    if freq:
        c.append(f'mod.df_resid = d[{J(freq)}].sum() - {degree + 1}   # Freq counts rows; statsmodels counts rows once')
    c += ['res = mod.fit()', 'print(res.summary())', *models.centred_code(d),
          f'print(res.get_prediction(pd.DataFrame({{{J(x)}: np.linspace(d[{J(x)}].min(), d[{J(x)}].max(), 5)}})).summary_frame(alpha={alpha}))   # confidence curves']
    out['code'] = '\n'.join(c)
    # the fragment for the graph's code: the fit to the rows s, its curve and bands
    we = _wexpr(weight, freq, 's')
    p = [f'mod = smf.wls({J(formula)}, s, weights={we})' if we else f'mod = smf.ols({J(formula)}, s)']
    p += own
    if freq:
        p.append(f'mod.df_resid = s[{J(freq)}].sum() - {"mod.rank" if own else "np.linalg.matrix_rank(mod.exog)"}   # Freq counts rows')
    p += ['res = mod.fit()', f'gx = np.linspace(s[{J(x)}].min(), s[{J(x)}].max(), 160)',
          f'band = res.get_prediction(pd.DataFrame({{{J(x)}: gx}})).summary_frame(alpha={alpha!r})',
          'fy, lo_fit, hi_fit, lo_ind, hi_ind = (band[k].to_numpy() for k in ("mean", "mean_ci_lower", "mean_ci_upper", "obs_ci_lower", "obs_ci_upper"))']
    out['plot'] = {'imports': [], 'fit': p, 'pred': ['pred = res.fittedvalues.to_numpy()']}
    return out


def _row_values(res, rows, yv, exog, wf, alpha):
    """Per row: predicted, residual, studentized residual and the
    confidence limits of the mean and of an individual."""
    out = {'rows': rows, 'predicted': np.asarray(res.fittedvalues, float), 'residual': yv - np.asarray(res.fittedvalues, float)}
    try:
        inf = res.get_influence()
        out['studentized'] = np.asarray(inf.resid_studentized_internal, float)
    except Exception:
        pass
    try:
        sf = res.get_prediction(exog, weights=wf).summary_frame(alpha=alpha)
        out['lo_mean'] = sf['mean_ci_lower'].to_numpy()
        out['hi_mean'] = sf['mean_ci_upper'].to_numpy()
        out['lo_indiv'] = sf['obs_ci_lower'].to_numpy()
        out['hi_indiv'] = sf['obs_ci_upper'].to_numpy()
    except Exception:
        pass
    return out


@api('bivariate.fit_mean')
def fit_mean(table, y, x, rows=None, weight=None, freq=None, alpha=0.05, want_rows=False, where=None, table_name='data'):
    """Fit Mean: the mean of Y as a horizontal line."""
    xy = _xy(table, y, x, rows, weight, freq)
    if xy.n < 2:
        return {'error': 'fewer than two rows with both values'}
    X = np.ones((xy.n, 1))
    res = _fit_wls(X, xy.y, xy)
    mean = float(res.params[0])
    out = {'kind': 'mean', 'n': xy.N, 'mean': mean, 'sd': float(np.sqrt(res.mse_resid)), 'se': float(res.bse[0]), 'sse': float(res.ssr),
           'curve': {'x': [float(xy.x.min()), float(xy.x.max())], 'fit': [mean, mean]}}
    if want_rows:
        out['row_values'] = {'rows': xy.rows, 'predicted': np.full(xy.n, mean), 'residual': xy.y - mean}
        ia, _xa, ya = _all_x(table, y, x, where, need_x=False)   # the mean for every row of the group, as JMP's
        out['all_rows'] = {'rows': ia, 'predicted': np.full(len(ia), mean), 'residual': ya - mean}
        from .util import formula_num
        out['formula'] = _fit_formula_parts(table, where, formula_num(mean))
    c = _head(table_name, where, ['from statsmodels.stats.weightstats import DescrStatsW'], table=table, rows=rows)
    c.append(f'd = df[[{J(x)}, {J(y)}{", " + J(weight) if weight else ""}{", " + J(freq) if freq else ""}]].dropna()')
    we = _wexpr(weight, freq)
    c.append(f'res = sm.WLS(d[{J(y)}], np.ones(len(d)), weights={we}).fit()' if we else f'res = sm.OLS(d[{J(y)}], np.ones(len(d))).fit()')
    c.append('print(res.params, np.sqrt(res.mse_resid), res.bse, res.ssr)   # mean, Std Dev [RMSE], Std Error, SSE')
    out['code'] = '\n'.join(c)
    ws = _wexpr(weight, freq, 's')
    out['plot'] = {'imports': [], 'fit': [f'm = np.average(s[{J(y)}]{", weights=" + ws if ws else ""})   # the mean of {y}',
                                          f'gx, fy = np.array([s[{J(x)}].min(), s[{J(x)}].max()]), np.full(2, m)'],
                   'pred': ['pred = np.full(len(s), m)']}
    return out


# Fit Special: name, forward, inverse, domain, text in the report
_TRANSFORMS = {
    'none': ('{}', lambda v: v, lambda v: v, lambda v: np.isfinite(v)),
    'log': ('Log({})', np.log, np.exp, lambda v: v > 0),
    'sqrt': ('Sqrt({})', np.sqrt, lambda v: np.where(v >= 0, v * v, np.nan), lambda v: v >= 0),
    'square': ('{}^2', np.square, lambda v: np.sqrt(np.where(v >= 0, v, np.nan)), lambda v: v >= 0),
    'reciprocal': ('1/{}', lambda v: 1 / v, lambda v: 1 / v, lambda v: v != 0),
    'exp': ('Exp({})', np.exp, lambda v: np.log(np.where(v > 0, v, np.nan)), lambda v: v <= 709),
}
# X is only transformed forward: a square takes any X (the domain above is
# Y's, whose fit is taken back by the square root)
_X_DOMAIN = {'square': lambda v: np.isfinite(v)}
_TR_TITLE = {'log': 'Log', 'sqrt': 'Sqrt', 'square': 'Square', 'reciprocal': 'Recip', 'exp': 'Exp'}
_TR_CODE = {'none': '{}', 'log': 'np.log({})', 'sqrt': 'np.sqrt({})', 'square': '{}**2', 'reciprocal': '1/{}', 'exp': 'np.exp({})'}
# the domains (Y's, and X's where it differs) and the way back to Y's scale, as code
_TR_DOMAIN = {'none': 'np.isfinite({0})', 'log': '({0} > 0)', 'sqrt': '({0} >= 0)', 'square': '({0} >= 0)', 'reciprocal': '({0} != 0)',
              'exp': '({0} <= 709)'}
_TR_INVERSE = {'none': '{0}', 'log': 'np.exp({0})', 'sqrt': 'np.where({0} >= 0, {0} * {0}, np.nan)', 'square': 'np.sqrt(np.where({0} >= 0, {0}, np.nan))',
               'reciprocal': '1 / {0}', 'exp': 'np.log(np.where({0} > 0, {0}, np.nan))'}


# the transformations in formula text: X forward, Y back to its scale (the page's formula language)
_TR_FX = {'none': '{}', 'log': 'Log({})', 'sqrt': 'Sqrt({})', 'square': '{}^2', 'reciprocal': '(1 / {})', 'exp': 'Exp({})'}
_TR_FY = {'none': '{}', 'log': 'Exp({})', 'sqrt': 'If({0} >= 0, ({0})^2, .)', 'square': 'Sqrt({})', 'reciprocal': '1 / ({})', 'exp': 'Log({})'}


def _special_formula(x, ytr, xtr, coef, mx, unit=1):
    """Fit Special's prediction as formula text: the polynomial (its powers
    centred at mx) in the transformed X, taken back to Y's scale."""
    from .util import formula_num, formula_ref
    xt = _TR_FX[xtr].format(_x_text(formula_ref(x), unit))
    lin = f'{formula_num(coef[0])} + {formula_num(coef[1])} * {xt}'
    for k in range(2, len(coef)):
        lin += f' + {formula_num(coef[k])} * {models._shifted(xt, mx)}^{k}'
    return _TR_FY[ytr].format(lin)


def _special_plot(y, x, ytr, xtr, degree, intercept, slope, weight, freq, alpha, unit=1, off=0.0, own=()):
    """Fit Special's fragment: the transformed fit to the rows s in the
    transformations' domain, its curve and bands on the original scale."""
    dx = 'np.isfinite({0})' if xtr == 'square' else _TR_DOMAIN[xtr]
    tx = lambda v: _TR_CODE[xtr].format(v if unit == 1 else f'({v} / {unit})' if xtr != 'none' else f'{v} / {unit}')
    back = lambda v: _TR_INVERSE[ytr].format(f'({v})' if ' ' in v else v)   # an expression in parentheses
    we = _wexpr(weight, freq, 's')
    p = [f'yv, xv = s[{J(y)}].to_numpy(), s[{J(x)}].to_numpy()',
         f'ok = {_TR_DOMAIN[ytr].format("yv")} & {dx.format("xv")}   # the rows in the domain of the transformations',
         's, yv, xv = s[ok], yv[ok], xv[ok]',
         f'w = ({we}).to_numpy()' if we else 'w = np.ones(len(s))',
         f'yt, xt = {_TR_CODE[ytr].format("yv")}, {tx("xv")}',
         'gx = np.linspace(xv.min(), xv.max(), 200)', f'gt = {tx("gx")}']
    pred = []
    if intercept is not None and slope is not None:
        p.append(f'a, b = {float(intercept)!r}, {float(slope)!r}   # the intercept and the slope held')
        p.append(f'fy = {back("a + b * gt")}')
        pred = [f'pred = {back("a + b * xt")}']
    elif intercept is not None:
        p.append(f'a = {float(intercept)!r}   # the intercept held: the slope alone is fitted')
        p.append(f'b = sm.{"WLS" if we else "OLS"}(yt - a, xt{", weights=w" if we else ""}).fit().params[0]')
        p.append(f'fy = {back("a + b * gt")}')
        pred = [f'pred = {back("a + b * xt")}']
    elif slope is not None:
        p.append(f'b = {float(slope)!r}   # the slope held: the intercept alone is fitted')
        p.append('a = np.average(yt - b * xt, weights=w)')
        p.append(f'fy = {back("a + b * gt")}')
        pred = [f'pred = {back("a + b * xt")}']
    else:
        powers = lambda v: ''.join(f', ({v} - mx) ** {k}' for k in range(2, degree + 1))
        first = lambda v: f'{v} - mx' if off else v
        if degree > 1 or off:
            p.append(f'mx = np.average(xt, weights=w)   # {"the powers are" if degree > 1 else "x is"} centred at the mean')
        p.append(f'X = sm.add_constant(np.column_stack([{first("xt")}{powers("xt")}]), has_constant="add")')
        p.append(f'mod = sm.{"WLS" if we else "OLS"}(yt, X{", weights=w" if we else ""})')
        p += own
        if freq:
            p.append(f'mod.df_resid = s[{J(freq)}].sum() - {"mod.rank" if own else "np.linalg.matrix_rank(X)"}   # Freq counts rows')
        p.append('res = mod.fit()')
        p.append(f'band = res.get_prediction(sm.add_constant(np.column_stack([{first("gt")}{powers("gt")}]), has_constant="add")).summary_frame(alpha={alpha!r})')
        p.append(f'fy, lo_fit, hi_fit, lo_ind, hi_ind = ({back("band[k].to_numpy()")} for k in ("mean", "mean_ci_lower", "mean_ci_upper", "obs_ci_lower", "obs_ci_upper"))'
                 + ('   # back on the original scale' if ytr != 'none' else ''))
        if ytr == 'reciprocal':
            p.append('lo_fit, hi_fit, lo_ind, hi_ind = hi_fit, lo_fit, hi_ind, lo_ind   # 1/y turns the bands over')
        pred = [f'pred = {back("np.asarray(res.fittedvalues)")}']
    return {'imports': [], 'fit': p, 'pred': pred}


@api('bivariate.fit_special')
def fit_special(table, y, x, ytr='none', xtr='none', degree=1, intercept=None, slope=None, rows=None, weight=None, freq=None, alpha=0.05,
                want_rows=False, where=None, table_name='data'):
    """Fit Special: transform Y and X (log, square root, square,
    reciprocal, exponential), a polynomial of degree 1 to 5 in the
    transformed X, and optionally the intercept or the slope held at a
    value. The curve is drawn on the original scale; with Y transformed,
    the fit is also measured on the original scale."""
    import statsmodels.api as sm
    if ytr not in _TRANSFORMS or xtr not in _TRANSFORMS:
        return {'error': 'unknown transformation'}
    xy = _xy(table, y, x, rows, weight, freq)
    ok = _TRANSFORMS[ytr][3](xy.y) & _X_DOMAIN.get(xtr, _TRANSFORMS[xtr][3])(xy.x / xy.unit)
    dropped = int(np.sum(~ok))
    yv, xv, wf, f, rws = xy.y[ok], xy.x[ok], xy.wf[ok], xy.f[ok], xy.rows[ok]
    unit = xy.unit
    sub = _XY(yv, xv, xy.w[ok], f, rws, weight, freq, unit)
    yt = _TRANSFORMS[ytr][1](yv)
    xt = _TRANSFORMS[xtr][1](xv / unit)
    degree = int(max(1, min(5, int(degree))))
    if intercept is not None or slope is not None:
        degree = 1
    n = len(yv)
    if n < degree + 2:
        return {'error': 'too few rows in the domain of the transformations'}
    ylab = _TRANSFORMS[ytr][0].format(y)
    xlab = _TRANSFORMS[xtr][0].format(x)
    mx = float(np.average(xt, weights=wf))
    off = mx if _off(xt) and intercept is None and slope is None else 0.0
    cols = [xt - off] + [(xt - mx) ** k for k in range(2, degree + 1)]
    at = shown(table, x) if xtr == 'none' else None
    names = [xlab] + [f'({xlab}-{at(mx * unit) if at else f"{mx:.{digits_for(mx, np.ptp(xt)) or 6}g}"})^{k}' for k in range(2, degree + 1)]
    notes = []
    if dropped:
        notes.append(f'{dropped} rows outside the domain of the transformations are left out.')
    fixed = {}
    if intercept is not None and slope is not None:
        fixed = {'Intercept': float(intercept), xlab: float(slope)}
        pred_t = intercept + slope * xt
        res = None
        terms = [{'term': 'Intercept', 'estimate': float(intercept)}, {'term': xlab, 'estimate': float(slope)}]
    elif intercept is not None:
        fixed = {'Intercept': float(intercept)}
        res = _fit_wls(xt[:, None], yt - intercept, sub)
        pred_t = intercept + res.params[0] * xt
        terms = [{'term': 'Intercept', 'estimate': float(intercept)}, {'term': xlab, 'estimate': float(res.params[0])}]
    elif slope is not None:
        fixed = {xlab: float(slope)}
        res = _fit_wls(np.ones((n, 1)), yt - slope * xt, sub)
        pred_t = res.params[0] + slope * xt
        terms = [{'term': 'Intercept', 'estimate': float(res.params[0])}, {'term': xlab, 'estimate': float(slope)}]
    else:
        X = sm.add_constant(np.column_stack(cols), has_constant='add')
        res = _fit_wls(X, yt, sub)
        pred_t = np.asarray(res.fittedvalues)
        T = _at_zero(off, len(names) + 1)
        terms = [{'term': nm, 'estimate': float(b)} for nm, b in zip(['Intercept'] + names, res.params if T is None else T @ res.params)]
    count = float(np.sum(f))
    sst_t = float(np.sum(wf * (yt - np.average(yt, weights=wf)) ** 2))
    sse_t = float(np.sum(wf * (yt - pred_t) ** 2))
    out = {'kind': 'special', 'ytr': ytr, 'xtr': xtr, 'degree': degree, 'fixed': fixed, 'n': count, 'ylab': ylab, 'xlab': xlab, 'terms': terms, 'notes': notes}
    title = 'Transformed Fit' + (f' {_TR_TITLE[ytr]}' if ytr != 'none' else '') + (f' to {_TR_TITLE[xtr]}' if xtr != 'none' else '')
    if ytr == 'none' and xtr == 'none':
        title = 'Constrained Fit' if fixed else ('Linear Fit' if degree == 1 else f'Polynomial Fit Degree={degree}')
    out['title'] = title
    if res is not None and not fixed:
        out['summary'] = _summary_of_fit(res, yt, wf, count if not weight else float(np.sum(wf)))
        out['anova'] = _anova(res)
        out['estimates'] = _estimates(res, ['Intercept'] + names, alpha, T=T)
    elif res is not None:
        df_r = float(res.df_resid)
        out['summary'] = _tab([col('stat', '', 'text'), col('value', '')], [
            {'stat': 'RSquare', 'value': 1 - sse_t / sst_t if sst_t > 0 else None},
            {'stat': 'Root Mean Square Error', 'value': math.sqrt(sse_t / df_r) if df_r > 0 else None},
            {'stat': 'Mean of Response', 'value': float(np.average(yt, weights=wf))},
            {'stat': 'Observations (or Sum Wgts)', 'value': count if not weight else float(np.sum(wf))}])
        free = ['Intercept'] if slope is not None else [xlab]
        out['estimates'] = _estimates(res, free, alpha)
        notes.append('With a parameter held fixed, RSquare is 1 − SSE/SST about the mean of the (transformed) response.')
    else:
        out['summary'] = _tab([col('stat', '', 'text'), col('value', '')], [
            {'stat': 'Sum of Squared Error', 'value': sse_t}, {'stat': 'RSquare', 'value': 1 - sse_t / sst_t if sst_t > 0 else None},
            {'stat': 'Observations (or Sum Wgts)', 'value': count}])
    inv = _TRANSFORMS[ytr][2]
    if ytr != 'none':
        pred = inv(pred_t)
        sse = float(np.nansum(wf * (yv - pred) ** 2))
        sst = float(np.sum(wf * (yv - np.average(yv, weights=wf)) ** 2))
        dfr = float(res.df_resid) if res is not None else count
        out['original'] = _tab([col('stat', '', 'text'), col('value', '')], [
            {'stat': 'Sum of Squared Error', 'value': sse}, {'stat': 'Root Mean Square Error', 'value': math.sqrt(sse / dfr) if dfr > 0 else None},
            {'stat': 'RSquare', 'value': 1 - sse / sst if sst > 0 else None}, {'stat': 'Sum of Residuals', 'value': float(np.nansum(wf * (yv - pred)))}])
    else:
        pred = pred_t
    # the curve on the original scale
    g = _grid(float(xv.min()), float(xv.max()), 200)
    gt = _TRANSFORMS[xtr][1](g / unit)
    curve = {'x': g}
    if res is not None and not fixed:
        Xg = sm.add_constant(np.column_stack([gt - off] + [(gt - mx) ** k for k in range(2, degree + 1)]), has_constant='add')
        sf = res.get_prediction(Xg).summary_frame(alpha=alpha)
        a, b = sf['mean_ci_lower'].to_numpy(), sf['mean_ci_upper'].to_numpy()
        c_, d_ = sf['obs_ci_lower'].to_numpy(), sf['obs_ci_upper'].to_numpy()
        lo_f, hi_f, lo_i, hi_i = inv(a), inv(b), inv(c_), inv(d_)
        if ytr == 'reciprocal':
            lo_f, hi_f, lo_i, hi_i = hi_f, lo_f, hi_i, lo_i
        curve.update({'fit': inv(sf['mean'].to_numpy()), 'lo_fit': lo_f, 'hi_fit': hi_f, 'lo_ind': lo_i, 'hi_ind': hi_i})
    else:
        a0 = terms[0]['estimate']
        b0 = terms[1]['estimate']
        curve['fit'] = inv(a0 + b0 * gt)
    out['curve'] = curve
    if want_rows:
        out['row_values'] = {'rows': rws, 'predicted': pred, 'residual': yv - pred}
        domain = _X_DOMAIN.get(xtr, _TRANSFORMS[xtr][3])
        ia, xa, ya = _all_x(table, y, x, where, lambda v: domain(v / unit))
        with np.errstate(all='ignore'):
            xta = _TRANSFORMS[xtr][1](xa / unit)
            if res is not None and not fixed:
                coef = np.asarray(res.params, float)
                pa_t = coef[0] + coef[1] * (xta - off) + sum(coef[k] * (xta - mx) ** k for k in range(2, degree + 1))
                coef = coef if T is None else T @ coef
            else:
                coef = np.array([terms[0]['estimate'], terms[1]['estimate']])
                pa_t = coef[0] + coef[1] * xta
            pa = inv(pa_t) if ytr != 'none' else pa_t
        out['all_rows'] = {'rows': ia, 'predicted': pa, 'residual': ya - pa}
        out['formula'] = _fit_formula_parts(table, where, _special_formula(x, ytr, xtr, coef, mx, unit))
    c = _head(table_name, where, table=table, rows=rows)
    c.append(f'd = df[[{J(x)}, {J(y)}{", " + J(weight) if weight else ""}{", " + J(freq) if freq else ""}]].dropna()')
    c.append(f'yt = {_TR_CODE[ytr].format("d[" + J(y) + "]")}; xt = {_TR_CODE[xtr].format(_x_text("d[" + J(x) + "]", unit))}')
    we = _wexpr(weight, freq)
    own = models.sized_code(res.model.exog, y=res.model.endog) if res is not None and not fixed else []
    if intercept is not None and slope is None:
        c.append(f'res = sm.{"WLS" if we else "OLS"}(yt - {intercept!r}, xt{", weights=" + we if we else ""}).fit()   # the intercept held at {intercept!r}')
    elif slope is not None and intercept is None:
        c.append(f'res = sm.{"WLS" if we else "OLS"}(yt - {slope!r} * xt, np.ones(len(d)){", weights=" + we if we else ""}).fit()   # the slope held at {slope!r}')
    elif intercept is None:
        powers = ''.join(f', (xt - {mx!r})**{k}' for k in range(2, degree + 1))
        c.append(f'X = sm.add_constant(np.column_stack([xt{f" - {off!r}" if off else ""}{powers}]))' + (OFF_NOTE if off else ''))
        if own:
            c += [f'mod = sm.{"WLS" if we else "OLS"}(yt, X{", weights=" + we if we else ""})', *own, 'res = mod.fit()']
        else:
            c.append(f'res = sm.{"WLS" if we else "OLS"}(yt, X{", weights=" + we if we else ""}).fit()')
    if freq and res is not None:
        c.insert(len(c) - 1, f'# Freq: set mod.df_resid = d[{J(freq)}].sum() - (number of parameters) before .fit() to count rows as JMP does')
    c.append('print(res.summary())' if res is not None else f'print(({_TR_CODE[ytr].format("d[" + J(y) + "]")} - ({intercept!r} + {slope!r} * xt))**2).sum())')
    out['code'] = '\n'.join(c)
    out['plot'] = _special_plot(y, x, ytr, xtr, degree, intercept, slope, weight, freq, alpha, unit, off, own)
    return out


def gcv_lambda(x, y, w, n):
    """The λ whose smoothing spline of y on x (weights w, n observations) has
    the least generalised cross-validation score, (RSS / n) / (1 - df / n)²,
    ties of x and all: a search over log λ with x in units of its mean gap, so
    that the units of x do not matter. (make_smoothing_spline's own, lam=None,
    looks between 0 and the number of points, whatever those units are.) The
    spline's second derivatives solve a system of five bands (Green and
    Silverman 1994, 2.3); df is from the bands of its inverse (Hutchinson and
    de Hoog 1985), every λ at once."""
    ux, inv = np.unique(np.asarray(x, float), return_inverse=True)
    new = np.append(True, np.diff(ux) > 1e-9 * (ux[-1] - ux[0]))   # (the same x, but for rounding)
    ux, inv = ux[new], (np.cumsum(new) - 1)[inv]
    if len(ux) > 2000:                                        # more points than the choice needs: neighbours together
        inv = (np.arange(len(ux)) * 2000 // len(ux))[inv]
    total = float(np.sum(w))
    w = np.asarray(w, float) * n / total
    W = np.bincount(inv, w)
    gap = (ux[-1] - ux[0]) / (len(W) - 1)
    t, m = np.bincount(inv, w * (x - ux[0])) / W / gap, np.bincount(inv, w * y) / W
    within = float(np.sum(w * (y - m[inv]) ** 2))
    h, v = np.diff(t), 1 / W
    q0, q1, q2 = 1 / h[:-1], -1 / h[:-1] - 1 / h[1:], 1 / h[1:]         # the second differences, Q'm
    z = q0 * m[:-2] + q1 * m[1:-1] + q2 * m[2:]
    K = [q0 ** 2 * v[:-2] + q1 ** 2 * v[1:-1] + q2 ** 2 * v[2:],        # the bands of Q'W⁻¹Q and of R
         np.append(q1[:-1] * q0[1:] * v[1:-2] + q2[:-1] * q1[1:] * v[2:-1], 0), np.append(q2[:-2] * q0[2:] * v[2:-2], [0, 0])]
    R = [(h[:-1] + h[1:]) / 3, np.append(h[1:-1] / 6, 0)]
    N = len(z)

    def score(lam):
        L, zero = len(lam), np.zeros(len(lam))
        D, E, F, u = np.ones((N + 2, L)), np.zeros((N + 2, L)), np.zeros((N + 2, L)), np.zeros((N + 2, L))
        for i in range(N):                                    # R + λK = LDL', the last two rows empty ones that stand before the first
            d1, d2, e1, f1, f2 = D[i - 1], D[i - 2], E[i - 1], F[i - 1], F[i - 2]
            D[i] = R[0][i] + lam * K[0][i] - d1 * e1 * e1 - d2 * f2 * f2
            E[i] = (R[1][i] + lam * K[1][i] - d1 * e1 * f1) / D[i]
            F[i] = lam * K[2][i] / D[i]
            u[i] = z[i] - e1 * u[i - 1] - f2 * u[i - 2]
        g, s0, s1, s2, tr = np.zeros((N + 2, L)), zero, zero, zero, zero
        t0 = t1 = zero                                        # the inverse's diagonal at i + 1 and i + 2, s1 between them
        for i in range(N - 1, -1, -1):
            g[i] = u[i] / D[i] - E[i] * g[i + 1] - F[i] * g[i + 2]
            s2 = -E[i] * s1 - F[i] * t1
            b1 = -E[i] * t0 - F[i] * s1
            s0 = 1 / D[i] - E[i] * b1 - F[i] * s2
            tr = tr + s0 * K[0][i] + 2 * b1 * K[1][i] + 2 * s2 * K[2][i]
            t1, t0, s1 = t0, s0, b1
        r = np.zeros((N + 2, L))                              # y minus the spline, over λW⁻¹
        r[:-2] += q0[:, None] * g[:N]; r[1:-1] += q1[:, None] * g[:N]; r[2:] += q2[:, None] * g[:N]
        rss = within + np.sum((lam * r) ** 2 * v[:, None], axis=0)
        return rss / n / ((n - len(W) + lam * tr) / n) ** 2
    at = np.linspace(-6, 4 * np.log10(len(W)) + 2, 41)
    for _ in range(4):                                        # the grid about its best point, finer each time
        k = int(np.nanargmin(score(10.0 ** at)))
        best = at[k]
        at = np.linspace(at[max(k - 1, 0)], at[min(k + 1, 40)], 41)
    return float(10.0 ** best * gap ** 3 * total / n)


@api('bivariate.fit_spline')
def fit_spline(table, y, x, lam=None, standardize=False, rows=None, weight=None, freq=None, want_rows=False, alpha=0.05, where=None, table_name='data'):
    """Fit Spline: the cubic smoothing spline that minimises
    sum w (y - f(x))^2 + lambda * integral f''(x)^2 dx,
    scipy.interpolate.make_smoothing_spline's; found by smoothing_spline, whose
    rounding errors do not grow with the number of points (the code calls
    scipy's where that gives the same). Rows with the same X are combined
    (their weighted mean, their weights summed), which leaves the criterion
    unchanged. lam None chooses lambda by generalised cross-validation
    (gcv_lambda; 'lam_used' is the lambda of the fit). A date counts in days,
    so that lambda is in cubic days."""
    xy = _xy(table, y, x, rows, weight, freq)
    ux = np.unique(xy.x)
    if len(ux) < 5:
        return {'error': 'a smoothing spline needs at least five distinct X values'}
    unit = xy.unit
    mx, sx = 0.0, float(unit)
    if standardize:
        enough_weight(xy.wf)
        mx = float(np.average(xy.x, weights=xy.wf))
        sx = float(np.sqrt(np.sum(xy.wf * (xy.x - mx) ** 2) / (np.sum(xy.wf) - 1)))
        if not sx > 0:
            sx = float(unit)
    zx = (xy.x - mx) / sx
    lam_used = gcv_lambda(zx, xy.y, xy.wf, xy.N) if lam is None else float(lam)
    spl = smoothing_spline(zx, xy.y, xy.wf, lam_used)
    pred = spl(zx)
    plain = plain_spline(zx, xy.y, xy.wf, lam_used, zx, pred, 1e-7)
    sse = float(np.sum(xy.wf * (xy.y - pred) ** 2))
    sst = float(np.sum(xy.wf * (xy.y - np.average(xy.y, weights=xy.wf)) ** 2))
    g = _grid(float(ux[0]), float(ux[-1]), int(min(600, max(200, len(ux)))))
    out = {'kind': 'spline', 'lam': lam, 'lam_used': lam_used, 'standardize': bool(standardize), 'n': xy.N, 'rsquare': 1 - sse / sst if sst > 0 else None, 'sse': sse,
           'curve': {'x': g, 'fit': spl((g - mx) / sx)}}
    if want_rows:
        out['row_values'] = {'rows': xy.rows, 'predicted': pred, 'residual': xy.y - pred}
        ia, xa, ya = _all_x(table, y, x, where)
        pa = spl((xa - mx) / sx)
        out['all_rows'] = {'rows': ia, 'predicted': pa, 'residual': ya - pa}
    imports = ['from scipy.interpolate import make_smoothing_spline'] if plain else []
    c = _head(table_name, where, imports, table=table, rows=rows)
    c.append(f'd = df[[{J(x)}, {J(y)}{", " + J(weight) if weight else ""}{", " + J(freq) if freq else ""}]].dropna()')
    we = _wexpr(weight, freq)
    c.append(f'd = d.assign(_w={we if we else "1.0"})')
    if plain:
        c.append(f'g = d.groupby({J(x)}).apply(lambda s: pd.Series({{"y": np.average(s[{J(y)}], weights=s["_w"]), "w": s["_w"].sum()}}))   # rows with the same X combined')
    xs = f'(g.index - {mx!r}) / {sx!r}' if standardize else _x_code('g.index', unit)
    xd = xs.replace('g.index', f'd[{J(x)}]')
    if lam is None or not plain:
        c += ['', '', source_of(*([gcv_lambda] if lam is None else []), *([] if plain else [smoothing_spline])), '', '']
    if lam is None:
        c.append(f'lam = gcv_lambda({xd}, d[{J(y)}], d["_w"], {"d[" + J(freq) + "].sum()" if freq else "len(d)"})   # by generalised cross-validation')
    lt = 'lam' if lam is None else repr(lam)
    c.append(f'spl = make_smoothing_spline({xs}, g["y"], w=g["w"], lam={lt})' if plain else f'spl = smoothing_spline({xd}, d[{J(y)}], d["_w"], lam={lt})')
    c.append(f'print(spl(({xs})[:5]))' if plain else f'print(spl(np.unique({xd})[:5]))')
    out['code'] = '\n'.join(c)
    ws = _wexpr(weight, freq, 's')
    p = [f'sw = {ws}' if ws else 'sw = pd.Series(1.0, index=s.index)']
    p += [f'W = sw.groupby(s[{J(x)}]).sum(); yb = (sw * s[{J(y)}]).groupby(s[{J(x)}]).sum() / W   # the rows with the same X combined',
          'ux = W.index.to_numpy()'] if plain else [f'ux = np.unique(s[{J(x)}])']
    if standardize:
        p += [f'mx = np.average(s[{J(x)}], weights=sw); sx = np.sqrt(np.sum(sw * (s[{J(x)}] - mx) ** 2) / (sw.sum() - 1)) or 1.0   # Standardize X']
    else:
        p += [f'mx, sx = 0.0, {float(unit)!r}' + ('' if unit == 1 else '   # in days')]
    call = 'make_smoothing_spline((ux - mx) / sx, yb.to_numpy(), w=W.to_numpy(), ' if plain else f'smoothing_spline((s[{J(x)}] - mx) / sx, s[{J(y)}], sw, '
    p += [f'spl = {call}lam={lam_used!r})' + ('   # λ by generalised cross-validation' if lam is None else ''),
          'gx = np.linspace(ux[0], ux[-1], int(min(600, max(200, len(ux)))))', 'fy = spl((gx - mx) / sx)']
    out['plot'] = {'imports': imports, 'defs': [] if plain else [source_of(smoothing_spline)], 'fit': p, 'pred': [f'pred = spl((s[{J(x)}].to_numpy() - mx) / sx)']}
    return out


@api('bivariate.fit_lowess')
def fit_lowess(table, y, x, frac=2 / 3, it=0, rows=None, weight=None, freq=None, want_rows=False, alpha=0.05, where=None, table_name='data'):
    """Kernel Smoother as statsmodels' LOWESS: at each point a line fitted
    by tricube weights to the nearest fraction `frac` of the points, `it`
    robustifying iterations."""
    from statsmodels.nonparametric.smoothers_lowess import lowess
    xy = _xy(table, y, x, rows, weight, freq)
    if xy.n < 4:
        return {'error': 'too few rows for a local smoother'}
    notes = []
    yv, xv, reps = xy.expand()
    if weight:
        notes.append('statsmodels\' lowess takes no weights: Weight is not used here.')
    n = len(yv)
    frac = float(min(1.0, max(0.02, frac)))
    it = int(max(0, min(6, int(it))))
    rng_x = float(xv.max() - xv.min())
    delta = 0.005 * rng_x if n > 3000 else 0.0
    own = lowess_units(xv, yv)
    x0, y0, size = own or (0.0, 0.0, 1.0)
    fitted = y0 + lowess(yv - y0, (xv - x0) / size, frac=frac, it=it, delta=delta / size, return_sorted=False)
    sse = float(np.sum((yv - fitted) ** 2))
    sst = float(np.sum((yv - yv.mean()) ** 2))
    order = np.argsort(xv, kind='stable')
    xs, fs = xv[order], fitted[order]
    ux, first = np.unique(xs, return_index=True)
    fu = fs[first]
    keep = _thin(len(ux), 500)
    out = {'kind': 'lowess', 'frac': frac, 'it': it, 'n': float(n), 'rsquare': 1 - sse / sst if sst > 0 else None, 'sse': sse, 'notes': notes,
           'delta': delta, 'curve': {'x': ux[keep], 'fit': fu[keep]}}
    if want_rows:
        pr = _unexpand(fitted, reps)
        out['row_values'] = {'rows': xy.rows, 'predicted': pr, 'residual': xy.y - pr}
        ia, xa, ya = _all_x(table, y, x, where)
        # a row of the fit keeps its own value; another row takes the smoother between the X values of the fit (none outside them)
        of_row = pd.Series(pr, index=xy.rows)
        pa = np.where((xa >= ux[0]) & (xa <= ux[-1]), np.interp(xa, ux, fu), np.nan)
        pa = np.where(np.isin(ia, xy.rows), of_row.reindex(ia).to_numpy(), pa)
        out['all_rows'] = {'rows': ia, 'predicted': pa, 'residual': ya - pa}
    c = _head(table_name, where, ['from statsmodels.nonparametric.smoothers_lowess import lowess'], table=table, rows=rows)
    c.append(f'd = df[[{J(x)}, {J(y)}{", " + J(freq) if freq else ""}]].dropna()')
    if freq:
        c.append(f'd = d.loc[d.index.repeat(d[{J(freq)}].astype(int))]   # Freq: each row counted that many times')
    if own:
        c += [f'x0, y0, size = d[{J(x)}].min(), d[{J(y)}].mean(), np.ptp(d[{J(x)}])   # in units of their own: the smoother loses digits of columns this small, or this far from zero',
              f'fit = lowess(d[{J(y)}] - y0, (d[{J(x)}] - x0) / size, frac={frac!r}, it={it}, delta={delta!r} / size) * [size, 1] + [x0, y0]   # sorted (x, fitted) pairs']
    else:
        c.append(f'fit = lowess(d[{J(y)}], d[{J(x)}], frac={frac!r}, it={it}, delta={delta!r})   # sorted (x, fitted) pairs')
    c.append('print(fit[:5])')
    out['code'] = '\n'.join(c)
    p = [f'r = s.loc[s.index.repeat(s[{J(freq)}].round().astype(int))]   # Freq: each row counted that many times' if freq else 'r = s',
         f'delta = 0.005 * (r[{J(x)}].max() - r[{J(x)}].min()) if len(r) > 3000 else 0.0',
         *([f'x0, y0, size = r[{J(x)}].min(), r[{J(y)}].mean(), np.ptp(r[{J(x)}])   # in units of their own: the smoother loses digits of columns this small, or this far from zero',
            f'fit = lowess(r[{J(y)}] - y0, (r[{J(x)}] - x0) / size, frac={frac!r}, it={it}, delta=delta / size) * [size, 1] + [x0, y0]   # the (x, fitted) pairs, sorted by x'] if own else
           [f'fit = lowess(r[{J(y)}], r[{J(x)}], frac={frac!r}, it={it}, delta=delta)   # the (x, fitted) pairs, sorted by x']),
         'gx, fy = fit[:, 0], fit[:, 1]']
    pred = [f'fitted = y0 + lowess(r[{J(y)}] - y0, (r[{J(x)}] - x0) / size, frac={frac!r}, it={it}, delta=delta / size, return_sorted=False)' if own else
            f'fitted = lowess(r[{J(y)}], r[{J(x)}], frac={frac!r}, it={it}, delta=delta, return_sorted=False)',
            'pred = pd.Series(fitted, index=r.index).groupby(level=0).first().reindex(s.index).to_numpy()   # a row\'s first copy']
    out['plot'] = {'imports': ['from statsmodels.nonparametric.smoothers_lowess import lowess'], 'fit': p, 'pred': pred}
    return out


@api('bivariate.fit_each')
def fit_each(table, y, x, rows=None, weight=None, freq=None, want_rows=False, alpha=0.05, where=None, table_name='data'):
    """Fit Each Value: the mean of Y at each distinct X, whose error is the
    pure error of the lack-of-fit test."""
    xy = _xy(table, y, x, rows, weight, freq)
    if xy.n < 2:
        return {'error': 'fewer than two rows'}
    ux, inv = np.unique(xy.x, return_inverse=True)
    W = np.bincount(inv, weights=xy.wf)
    m = np.bincount(inv, weights=xy.wf * xy.y) / W
    sse = float(np.sum(xy.wf * (xy.y - m[inv]) ** 2))
    dfe = xy.N - len(ux)
    sst = float(np.sum(xy.wf * (xy.y - np.average(xy.y, weights=xy.wf)) ** 2))
    out = {'kind': 'each', 'n': xy.N, 'n_unique': len(ux), 'df': dfe, 'sse': sse, 'ms': sse / dfe if dfe > 0 else None,
           'rsquare': 1 - sse / sst if sst > 0 else None, 'curve': {'x': ux, 'fit': m}}
    if want_rows:
        out['row_values'] = {'rows': xy.rows, 'predicted': m[inv], 'residual': xy.y - m[inv]}
        ia, xa, ya = _all_x(table, y, x, where)
        at = np.searchsorted(ux, xa)
        hit = (at < len(ux)) & (ux[np.minimum(at, len(ux) - 1)] == xa)
        pa = np.where(hit, m[np.minimum(at, len(ux) - 1)], np.nan)   # the mean at that X; an X the fit does not have: none
        out['all_rows'] = {'rows': ia, 'predicted': pa, 'residual': ya - pa}
    c = _head(table_name, where, table=table, rows=rows)
    c.append(f'd = df[[{J(x)}, {J(y)}]].dropna()')
    c.append(f'means = d.groupby({J(x)})[{J(y)}].transform("mean"); sse = ((d[{J(y)}] - means)**2).sum()')
    c.append(f'print(d[{J(x)}].nunique(), sse, sse / (len(d) - d[{J(x)}].nunique()))   # unique values, SS, mean square')
    out['code'] = '\n'.join(c)
    ws = _wexpr(weight, freq, 's')
    out['plot'] = {'imports': [], 'fit': [f'sw = {ws}' if ws else 'sw = pd.Series(1.0, index=s.index)',
                                          f'm = (sw * s[{J(y)}]).groupby(s[{J(x)}]).sum() / sw.groupby(s[{J(x)}]).sum()   # the mean of {y} at each {x}',
                                          'gx, fy = m.index.to_numpy(), m.to_numpy()'],
                   'pred': [f'pred = s[{J(x)}].map(m).to_numpy()']}
    return out


# RLM's search as it comes stops when the sum of the rows' losses, in units of 1 / the response, moves by less than
# 1e-8: at once for a response of millions, or a small one with the bisquare. The weights have no unit.
ROBUST_FIT = {'conv': 'weights', 'maxiter': 200}
ROBUST_CODE = 'conv="weights", maxiter=200'


@api('bivariate.fit_robust')
def fit_robust(table, y, x, method='huber', rows=None, weight=None, freq=None, alpha=0.05, want_rows=False, where=None, table_name='data'):
    """Robust ▸ Fit Robust: an M-estimated line (statsmodels RLM) with
    Huber's or Tukey's bisquare norm; the scale is the MAD, re-estimated
    as the fit iterates."""
    import statsmodels.api as sm
    xy = _xy(table, y, x, rows, weight, freq)
    if xy.n < 3:
        return {'error': 'too few rows'}
    yv, xv, reps = xy.expand()
    notes = []
    if weight:
        notes.append('statsmodels\' RLM takes no weights: Weight is not used here.')
    norm = sm.robust.norms.TukeyBiweight() if method == 'bisquare' else sm.robust.norms.HuberT()
    unit = xy.unit
    off = _off(xv / unit)
    size = _size(xv / unit - off)
    T = _at_zero(off, size=size)
    X = sm.add_constant((xv / unit - off) / size, has_constant='add')
    res = sm.RLM(yv, X, M=norm).fit(**ROBUST_FIT)
    b = np.asarray(res.params, float) if T is None else T @ np.asarray(res.params, float)
    line = lambda v: res.params[0] + res.params[1] * ((v / unit - off) / size)
    g = np.array([float(xv.min()), float(xv.max())])
    out = {'kind': 'robust', 'method': method, 'n': float(len(yv)), 'estimates': _estimates(res, ['Intercept', x], alpha, stat='z', T=T),
           'terms': [{'term': 'Intercept', 'estimate': float(b[0])}, {'term': x, 'estimate': float(b[1])}],
           'scale': float(res.scale), 'iterations': int(res.fit_history['iteration']) if hasattr(res, 'fit_history') else None,
           'norm': 'Huber (t = 1.345)' if method != 'bisquare' else 'Tukey bisquare (c = 4.685)',
           'notes': notes, 'curve': {'x': g, 'fit': line(g)}}
    if want_rows:
        pr = line(xy.x)
        out['row_values'] = {'rows': xy.rows, 'predicted': pr, 'residual': xy.y - pr, 'weights': _unexpand(np.asarray(res.weights, float), reps)}
        ia, xa, ya = _all_x(table, y, x, where)
        out['all_rows'] = {'rows': ia, 'predicted': line(xa), 'residual': ya - line(xa)}
        out['formula'] = _fit_formula_parts(table, where, _line_formula(b[0], b[1], x, unit))
    c = _head(table_name, where, table=table, rows=rows)
    c.append(f'd = df[[{J(x)}, {J(y)}]].dropna()')
    xc = lambda s, factor=False: _x_code(s, unit, off, factor, size)
    c.append(f'res = sm.RLM(d[{J(y)}], sm.add_constant({xc("d[" + J(x) + "]")}), M=sm.robust.norms.{"TukeyBiweight" if method == "bisquare" else "HuberT"}()).fit({ROBUST_CODE})' + (OFF_NOTE if off else '')
             + (f'   # X in units of {size:g}: the report has the slope per unit of X, slope / {size:g}' if size != 1 else ''))
    c.append('print(res.summary())')
    out['code'] = '\n'.join(c)
    p = [f'r = s.loc[s.index.repeat(s[{J(freq)}].round().astype(int))]   # Freq: each row counted that many times' if freq else 'r = s',
         f'res = sm.RLM(r[{J(y)}].to_numpy(), sm.add_constant({xc("r[" + J(x) + "].to_numpy()")}), M=sm.robust.norms.{"TukeyBiweight" if method == "bisquare" else "HuberT"}()).fit({ROBUST_CODE})',
         'a, b = res.params', f'gx = np.array([r[{J(x)}].min(), r[{J(x)}].max()]); fy = a + b * {xc("gx", True)}']
    out['plot'] = {'imports': [], 'fit': p, 'pred': [f'pred = a + b * {xc("s[" + J(x) + "].to_numpy()", True)}']}
    return out


def _deming(sxx, syy, sxy, delta):
    """The orthogonal (Deming) slope for error variance ratio delta =
    var(error in Y) / var(error in X); delta 0 fits X to Y."""
    sxx, syy, sxy = np.asarray(sxx, float), np.asarray(syy, float), np.asarray(sxy, float)
    delta = np.asarray(delta, float)
    with np.errstate(divide='ignore', invalid='ignore'):
        dm = syy - delta * sxx
        b = (dm + np.sqrt(dm * dm + 4 * delta * sxy * sxy)) / (2 * sxy)
        b = np.where(delta == 0, syy / sxy, b)
    return b


@api('bivariate.fit_orthogonal')
def fit_orthogonal(table, y, x, mode='univariate', ratio=None, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Fit Orthogonal: the line that minimises the distances to the points
    measured with the error variance ratio delta = var(Y error)/var(X
    error): Univariate Variances (delta = s_y²/s_x², the standardised
    principal component), Equal Variances (delta = 1), Fit X to Y (delta =
    0) or a given ratio; dates count in days, X and Y alike, in the ratio
    too. Standard errors by the jackknife over the observations (the delta
    of Univariate Variances re-estimated each time)."""
    xy = _xy(table, y, x, rows, weight, freq)
    if xy.n < 3:
        return {'error': 'too few rows'}
    w, wf, f = xy.w, xy.wf, xy.f
    N = xy.N
    W = wf.sum()
    unit, uy = xy.unit, unit_of(table, y)
    x0, y0 = float(np.mean(xy.x)) / unit, float(np.mean(xy.y)) / uy
    xv, yv = xy.x / unit - x0, xy.y / uy - y0     # about the means: the sums of squares of numbers far from zero lose their digits
    Sx, Sy = np.sum(wf * xv), np.sum(wf * yv)
    Sxx, Syy, Sxy = np.sum(wf * xv ** 2), np.sum(wf * yv ** 2), np.sum(wf * xv * yv)

    def fit(W_, Sx_, Sy_, Sxx_, Syy_, Sxy_):
        mx_, my_ = Sx_ / W_, Sy_ / W_
        cxx, cyy, cxy = Sxx_ - Sx_ * mx_, Syy_ - Sy_ * my_, Sxy_ - Sx_ * my_
        if mode == 'univariate':
            dl = cyy / cxx
        elif mode == 'equal':
            dl = np.ones_like(cxx)
        elif mode == 'x_to_y':
            dl = np.zeros_like(cxx)
        else:
            dl = np.full_like(cxx, float(ratio if ratio is not None else 1.0))
        b_ = _deming(cxx, cyy, cxy, dl)
        return b_, my_ - b_ * (mx_ + x0), dl       # the intercept at X = 0, less the mean of Y

    b, a, dl = fit(np.array(W), np.array(Sx), np.array(Sy), np.array(Sxx), np.array(Syy), np.array(Sxy))
    b, a, dl = float(b), float(a) + y0, float(dl)
    # the jackknife: leave out one observation (one unit of a row's Freq)
    bi, ai, _ = fit(W - w, Sx - w * xv, Sy - w * yv, Sxx - w * xv ** 2, Syy - w * yv ** 2, Sxy - w * xv * yv)
    keep = np.isfinite(bi) & (f > 0)
    bm = np.sum(f[keep] * bi[keep]) / np.sum(f[keep])
    am = np.sum(f[keep] * ai[keep]) / np.sum(f[keep])
    se_b = float(np.sqrt((N - 1) / N * np.sum(f[keep] * (bi[keep] - bm) ** 2)))
    se_a = float(np.sqrt((N - 1) / N * np.sum(f[keep] * (ai[keep] - am) ** 2)))
    t = float(stats.t.ppf(1 - alpha / 2, N - 2))
    mx, my = Sx / W, Sy / W
    sdx = unit * math.sqrt((Sxx - Sx * mx) / W * N / (N - 1))
    sdy = uy * math.sqrt((Syy - Sy * my) / W * N / (N - 1))
    r = (Sxy - Sx * my) / math.sqrt((Sxx - Sx * mx) * (Syy - Sy * my))
    g = np.array([float(xy.x.min()), float(xy.x.max())])
    line = uy * (float(my) + y0 + b * (g / unit - x0 - float(mx)))
    a, b, se_a, se_b = a * uy, b * uy, se_a * uy, se_b * uy         # in Y's own numbers, the slope to X's unit
    out = {'kind': 'orth', 'mode': mode, 'ratio': dl, 'n': N, 'intercept': a, 'slope': b, 'se_intercept': se_a, 'se_slope': se_b,
           'lower': b - t * se_b, 'upper': b + t * se_b, 'lower_intercept': a - t * se_a, 'upper_intercept': a + t * se_a, 'alpha': alpha,
           'means': [{'variable': x, 'mean': float((mx + x0) * unit), 'sd': sdx}, {'variable': y, 'mean': float((my + y0) * uy), 'sd': sdy}], 'r': float(r),
           'terms': [{'term': 'Intercept', 'estimate': a}, {'term': x, 'estimate': b}], 'curve': {'x': g, 'fit': line}}
    delta = {'univariate': 'syy / sxx   # Univariate Variances', 'equal': '1.0   # Equal Variances', 'x_to_y': '0.0   # Fit X to Y'}.get(mode, f'{float(ratio if ratio is not None else 1.0)!r}   # the variance ratio given')

    def slope(s):
        """The lines that work out the slope b and the means from the rows s."""
        ws = _wexpr(weight, freq, s)
        vx, vy = f'{s}[{J(x)}]' if unit == 1 else 'sx', f'{s}[{J(y)}]' if uy == 1 else 'sy'
        return [f'sw = {ws}' if ws else f'sw = pd.Series(1.0, index={s}.index)',
                *([] if unit == 1 else [f'sx = {s}[{J(x)}] / {unit}   # in days']), *([] if uy == 1 else [f'sy = {s}[{J(y)}] / {uy}   # in days']),
                f'mx, my = np.average({vx}, weights=sw), np.average({vy}, weights=sw)',
                f'sxx, syy, sxy = (sw * ({vx} - mx) ** 2).sum(), (sw * ({vy} - my) ** 2).sum(), (sw * ({vx} - mx) * ({vy} - my)).sum()',
                f'delta = {delta}, var(Y error) / var(X error)',
                'b = syy / sxy if delta == 0 else (syy - delta * sxx + np.sqrt((syy - delta * sxx) ** 2 + 4 * delta * sxy ** 2)) / (2 * sxy)   # the Deming slope']

    back = '' if uy == 1 else f' * {uy}'
    c = _head(table_name, where, table=table, rows=rows) + _frame_code([x, y, weight, freq], weight, freq) + slope('d')
    c.append(f'print((my - b * mx){back}, b{back})   # intercept, slope; the standard errors are jackknifed')
    out['code'] = '\n'.join(c)
    fy = f'my + b * ({_x_code("gx", unit)} - mx)'
    p = slope('s') + [f'gx = np.array([s[{J(x)}].min(), s[{J(x)}].max()]); fy = {fy if uy == 1 else f"({fy}){back}"}']
    out['plot'] = {'imports': [], 'fit': p, 'pred': []}
    return out


@api('bivariate.density_ellipse')
def density_ellipse(table, y, x, levels=(0.95,), rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Density Ellipse: contours of the bivariate normal with the sample
    means and covariance that hold probability P; the correlation with its
    test and its Fisher-z confidence interval."""
    from statsmodels.stats.weightstats import DescrStatsW
    xy = _xy(table, y, x, rows, weight, freq)
    if xy.n < 3:
        return {'error': 'too few rows'}
    enough_weight(xy.wf)
    d = DescrStatsW(np.column_stack([xy.x, xy.y]), weights=xy.wf, ddof=1)
    mean = np.asarray(d.mean, float)
    cov = np.asarray(d.cov, float)
    sd = np.sqrt(np.diag(cov))
    N = xy.N
    if not (sd[0] > 0 and sd[1] > 0):
        return {'error': 'X or Y is constant'}
    r = float(cov[0, 1] / (sd[0] * sd[1]))
    if not xy.weighted:
        pr = stats.pearsonr(xy.x, xy.y)
        p = float(pr.pvalue)
        ci = pr.confidence_interval(1 - alpha)
        lo, hi = float(ci.low), float(ci.high)
    else:
        tt = r * math.sqrt((N - 2) / max(1e-300, 1 - r * r))
        p = float(2 * stats.t.sf(abs(tt), N - 2))
        z, s = math.atanh(max(-0.999999999, min(0.999999999, r))), 1 / math.sqrt(N - 3) if N > 3 else float('nan')
        q = stats.norm.ppf(1 - alpha / 2)
        lo, hi = math.tanh(z - q * s), math.tanh(z + q * s)
    try:
        L = np.linalg.cholesky(cov)
    except np.linalg.LinAlgError:
        return {'error': 'X and Y lie on a line'}
    th = np.linspace(0, 2 * np.pi, 121)
    circle = np.vstack([np.cos(th), np.sin(th)])
    ell = []
    for P in levels:
        c = math.sqrt(stats.chi2.ppf(float(P), 2))
        pts = mean[:, None] + c * (L @ circle)
        ell.append({'p': float(P), 'x': pts[0], 'y': pts[1]})
    out = {'kind': 'ellipse', 'n': N, 'means': [{'variable': x, 'mean': float(mean[0]), 'sd': float(sd[0])}, {'variable': y, 'mean': float(mean[1]), 'sd': float(sd[1])}],
           'r': r, 'p': p, 'lower': lo, 'upper': hi, 'alpha': alpha, 'cov': float(cov[0, 1]), 'ellipses': ell}
    c = _head(table_name, where, ['from scipy import stats'], table=table, rows=rows)
    c.append(f'd = df[[{J(x)}, {J(y)}]].dropna()')
    c.append(f'r = stats.pearsonr(d[{J(x)}], d[{J(y)}]); print(r.statistic, r.pvalue, r.confidence_interval({1 - alpha!r}))   # Fisher z interval')
    c.append('m, S = d.mean().to_numpy(), d.cov().to_numpy(); L = np.linalg.cholesky(S); t = np.linspace(0, 2*np.pi, 100)')
    c.append(f'ellipse = m[:, None] + np.sqrt(stats.chi2.ppf({levels[0] if levels else 0.95!r}, 2)) * (L @ np.vstack([np.cos(t), np.sin(t)]))')
    out['code'] = '\n'.join(c)
    ws = _wexpr(weight, freq, 's')
    P = float(levels[0]) if levels else 0.95
    p = [f'ds = DescrStatsW(s[[{J(x)}, {J(y)}]].to_numpy(){", weights=(" + ws + ").to_numpy()" if ws else ""}, ddof=1)   # the means and the covariance',
         'L = np.linalg.cholesky(ds.cov); t = np.linspace(0, 2 * np.pi, 121)',
         f'ex, ey = ds.mean[:, None] + np.sqrt(stats.chi2.ppf({P!r}, 2)) * (L @ np.vstack([np.cos(t), np.sin(t)]))   # the contour that holds P = {P:g}']
    out['plot'] = {'imports': ['from scipy import stats', 'from statsmodels.stats.weightstats import DescrStatsW'], 'fit': p, 'pred': []}
    return out


@api('bivariate.nonpar_density')
def nonpar_density(table, y, x, rows=None, weight=None, freq=None, grid=64, quantiles=(0.1, 0.25, 0.5, 0.75, 0.9), max_points=3000, alpha=0.05, where=None, table_name='data'):
    """Nonpar Density: a Gaussian kernel density of the standardised points
    (scipy.stats.gaussian_kde, Scott's bandwidth) with contours at the
    density exceeded by 90%, 75%, 50%, 25% and 10% of the points, so that
    each contour holds about that share of the points. Large tables are
    estimated from a random subsample of max_points rows (a fixed seed)."""
    xy = _xy(table, y, x, rows, weight, freq)
    if xy.n < 5:
        return {'error': 'too few rows'}
    idx = np.arange(xy.n)
    sub = False
    if xy.n > max_points:
        idx = np.sort(np.random.default_rng(SEED).choice(xy.n, max_points, replace=False))
        sub = True
    xv, yv, wv = xy.x[idx], xy.y[idx], xy.wf[idx]
    mx, my = np.average(xv, weights=wv), np.average(yv, weights=wv)
    sx = math.sqrt(np.average((xv - mx) ** 2, weights=wv)) or 1.0
    sy = math.sqrt(np.average((yv - my) ** 2, weights=wv)) or 1.0
    kde = stats.gaussian_kde(np.vstack([(xv - mx) / sx, (yv - my) / sy]), weights=wv)
    px = 0.12 * (xv.max() - xv.min() or 1)
    py = 0.12 * (yv.max() - yv.min() or 1)
    gx = np.linspace(xv.min() - px, xv.max() + px, grid)
    gy = np.linspace(yv.min() - py, yv.max() + py, grid)
    GX, GY = np.meshgrid(gx, gy)
    z = kde(np.vstack([((GX.ravel() - mx) / sx), ((GY.ravel() - my) / sy)])).reshape(GX.shape) / (sx * sy)
    dens = kde(np.vstack([(xv - mx) / sx, (yv - my) / sy])) / (sx * sy)
    order = np.argsort(dens)
    cw = np.cumsum(wv[order]) / wv.sum()
    lv = [{'q': float(q), 'value': float(dens[order][min(len(order) - 1, np.searchsorted(cw, q))])} for q in quantiles]
    out = {'kind': 'kde', 'x': gx, 'y': gy, 'z': z, 'levels': lv, 'bw': float(kde.factor), 'subsample': int(len(idx)) if sub else None, 'n': xy.N}
    c = _head(table_name, where, ['from scipy import stats'], table=table, rows=rows)
    c.append(f'd = df[[{J(x)}, {J(y)}]].dropna(); z = (d - d.mean()) / d.std(ddof=0)')
    c.append('kde = stats.gaussian_kde(z.to_numpy().T)   # density of the standardised points')
    c.append(f'levels = np.quantile(kde(z.to_numpy().T), {list(quantiles)!r})   # contour q holds about 1 - q of the points')
    out['code'] = '\n'.join(c)
    ws = _wexpr(weight, freq, 's')
    p = [f'xv, yv = s[{J(x)}].to_numpy(), s[{J(y)}].to_numpy(); wv = {"(" + ws + ").to_numpy()" if ws else "np.ones(len(s))"}',
         f'if len(xv) > {int(max_points)}:   # a random subsample, as the report takes',
         f'    k = np.sort(np.random.default_rng({SEED}).choice(len(xv), {int(max_points)}, replace=False)); xv, yv, wv = xv[k], yv[k], wv[k]',
         'mx, my = np.average(xv, weights=wv), np.average(yv, weights=wv)',
         'sx, sy = np.sqrt(np.average((xv - mx) ** 2, weights=wv)) or 1.0, np.sqrt(np.average((yv - my) ** 2, weights=wv)) or 1.0',
         'kde = stats.gaussian_kde(np.vstack([(xv - mx) / sx, (yv - my) / sy]), weights=wv)   # the standardised points',
         'px, py = 0.12 * ((xv.max() - xv.min()) or 1), 0.12 * ((yv.max() - yv.min()) or 1)',
         f'gx, gy = np.linspace(xv.min() - px, xv.max() + px, {int(grid)}), np.linspace(yv.min() - py, yv.max() + py, {int(grid)})',
         'GX, GY = np.meshgrid(gx, gy)',
         'Z = kde(np.vstack([(GX.ravel() - mx) / sx, (GY.ravel() - my) / sy])).reshape(GX.shape) / (sx * sy)',
         'dens = kde(np.vstack([(xv - mx) / sx, (yv - my) / sy])) / (sx * sy)',
         'order = np.argsort(dens); cw = np.cumsum(wv[order]) / wv.sum()',
         f'levels = [dens[order][min(len(order) - 1, np.searchsorted(cw, q))] for q in {list(quantiles)!r}]   # the density exceeded by 90%, 75%, 50%, 25% and 10% of the points']
    out['plot'] = {'imports': ['from scipy import stats'], 'fit': p, 'pred': [], 'quantiles': list(quantiles)}
    return out


@api('bivariate.fit_quantile')
def fit_quantile(table, y, x, tau=0.5, rows=None, weight=None, freq=None, alpha=0.05, want_rows=False, where=None, table_name='data'):
    """Fit Quantile: the line of the tau-quantile of Y given X (statsmodels
    QuantReg; standard errors by its default kernel sandwich)."""
    import statsmodels.api as sm
    xy = _xy(table, y, x, rows, weight, freq)
    if xy.n < 3:
        return {'error': 'too few rows'}
    tau = float(min(0.99, max(0.01, tau)))
    yv, xv, reps = xy.expand()
    notes = ['statsmodels\' QuantReg takes no weights: Weight is not used here.'] if weight else []
    unit = xy.unit
    X = sm.add_constant(xv / unit, has_constant='add')
    own = models.quantile_units(yv, X)
    res = sm.QuantReg(yv, X).fit(q=tau) if own is None else models.QuantileFit(yv, X, own, tau)
    b = np.asarray(res.params, float)
    line = lambda v: b[0] + b[1] * (v / unit)
    g = np.array([float(xv.min()), float(xv.max())])
    out = {'kind': 'quantile', 'tau': tau, 'n': float(len(yv)), 'estimates': _estimates(res, ['Intercept', x], alpha),
           'terms': [{'term': 'Intercept', 'estimate': float(b[0])}, {'term': x, 'estimate': float(b[1])}],
           'prsquared': float(res.prsquared), 'notes': notes, 'curve': {'x': g, 'fit': line(g)}}
    if want_rows:
        pr = line(xy.x)
        out['row_values'] = {'rows': xy.rows, 'predicted': pr, 'residual': xy.y - pr}
        ia, xa, ya = _all_x(table, y, x, where)
        out['all_rows'] = {'rows': ia, 'predicted': line(xa), 'residual': ya - line(xa)}
        out['formula'] = _fit_formula_parts(table, where, _line_formula(b[0], b[1], x, unit))
    xc = lambda s: _x_code(s, unit)
    c = _head(table_name, where, table=table, rows=rows)
    c.append(f'd = df[[{J(x)}, {J(y)}]].dropna()')
    if own is None:
        c.append(f'res = smf.quantreg({J(_q(y) + " ~ " + _q(x))}, d).fit(q={tau!r}); print(res.summary())')
    else:
        c += ['from statsmodels.regression.quantile_regression import QuantReg', 'from types import SimpleNamespace',
              f'y, X = d[{J(y)}], sm.add_constant({xc("d[[" + J(x) + "]]")})', *models.quantile_code('', own),
              f'res = quantile_fit({tau!r}); print(pd.DataFrame({{"Estimate": res.params, "Std Error": res.bse}}))']
    out['code'] = '\n'.join(c)
    p = [f'r = s.loc[s.index.repeat(s[{J(freq)}].round().astype(int))]   # Freq: each row counted that many times' if freq else 'r = s']
    if own is None:
        p.append(f'a, b = sm.QuantReg(r[{J(y)}].to_numpy(), sm.add_constant(r[{J(x)}].to_numpy())).fit(q={tau!r}).params   # the {tau:g} quantile of {y} given {x}')
    else:
        far = own[2] != 0
        p += [f'xm, xs, ys = r[{J(x)}].mean(), r[{J(x)}].std(ddof=0), r[{J(y)}].std(ddof=0) / 100   # units of their own, for x far from zero or a response of such a size',
              f'a, b = sm.QuantReg({f"(r[{J(y)}].to_numpy() - r[{J(y)}].mean())" if far else f"r[{J(y)}].to_numpy()"} / ys, sm.add_constant((r[{J(x)}].to_numpy() - xm) / xs)).fit(q={tau!r}).params * ys'
              + (f' + np.array([r[{J(y)}].mean(), 0])' if far else '') + f'   # the {tau:g} quantile of {y} given {x}']
    at = (lambda s: s) if own is None else (lambda s: f'({s} - xm) / xs')
    p.append(f'gx = np.array([r[{J(x)}].min(), r[{J(x)}].max()]); fy = a + b * {at("gx")}')
    out['plot'] = {'imports': [], 'fit': p, 'pred': [f'pred = a + b * {at("s[" + J(x) + "].to_numpy()")}']}
    return out


# ---- Oneway -------------------------------------------------------------------

class _OW:
    """A continuous Y by the levels of a categorical X."""

    def __init__(self, table, y, x, rows=None, weight=None, freq=None, block=None):
        df = data.frame(table, [y, x, block, weight, freq], rows)
        df, w, f = _wf(df, table, weight, freq)
        xs = df[x]
        if not isinstance(xs.dtype, pd.CategoricalDtype):
            xs = pd.Series(pd.Categorical(xs), index=df.index)
        xs = xs.cat.remove_unused_categories()
        self.levels = list(xs.cat.categories)
        self.code = xs.cat.codes.to_numpy().astype(int)
        self.y = df[y].to_numpy(float)
        self.w, self.f = w, f
        self.wf = w * f
        self.rows = df.index.to_numpy()
        self.k = len(self.levels)
        self.names = (y, x, block, weight, freq)
        self.table, self.given_rows = table, rows          # for the code's rows line
        self.weight, self.freq = weight, freq
        self.N = float(np.sum(f))
        self.block_code = None
        if block:
            bs = df[block]
            if not isinstance(bs.dtype, pd.CategoricalDtype):
                bs = pd.Series(pd.Categorical(bs), index=df.index)
            bs = bs.cat.remove_unused_categories()
            self.blocks = list(bs.cat.categories)
            self.block_code = bs.cat.codes.to_numpy().astype(int)

    def expanded(self):
        """(y, code, reps): Freq counted by repeating rows."""
        if not self.freq:
            return self.y, self.code, None
        r = _reps(self.f)
        return np.repeat(self.y, r), np.repeat(self.code, r), r

    def samples(self):
        y, code, _ = self.expanded()
        return np.split(y[np.argsort(code, kind='stable')], np.cumsum(np.bincount(code, minlength=self.k))[:-1])

    def moments(self):
        """Each level's number of values (Freq counted by repeating rows), their
        mean and the sum of squares about it. A level is counted from its
        first value, as in _OneWayFit: equal values have no spread at all."""
        y, code, _ = self.expanded()
        n = np.bincount(code, minlength=self.k).astype(float)
        first = y[np.unique(code, return_index=True)[1]]
        own = y - first[code]
        off = np.bincount(code, weights=own, minlength=self.k) / n
        return n, first + off, np.bincount(code, weights=(own - off[code]) ** 2, minlength=self.k)


class _OneWayFit:
    """The least squares fit of a one-way layout with the page's weights, the
    residual df from Freq, under statsmodels' names: the level means, their
    pooled standard errors and intervals, the sums of squares and the F test.
    It is what OLS and WLS give (test_bivariate.py compares them), from the
    sums of each level: their matrix has a column for every level, and 1500
    levels took the page half a minute.

    A level is counted from its first value, and the means from the first
    level's: numbers far from zero keep their digits, and a level of equal
    values has no error at all."""

    k_constant = 1

    def __init__(self, G):
        nan = float('nan')
        first = G.y[np.unique(G.code, return_index=True)[1]]
        own = G.y - first[G.code]
        self.sw = np.bincount(G.code, weights=G.wf)          # each level's weight
        off = np.bincount(G.code, weights=G.wf * own) / self.sw
        self.params = first + off
        d = first - first[0] + off
        d = d - np.average(d, weights=self.sw)               # each mean less that of all rows
        self.ess = float(np.sum(self.sw * d ** 2))
        self.ssr = float(np.sum(G.wf * (own - off[G.code]) ** 2))
        self.centered_tss = self.ess + self.ssr
        self.rsquared = self.ess / self.centered_tss if self.centered_tss > 0 else nan
        self.df_model, self.df_resid = G.k - 1.0, G.N - G.k
        self.mse_resid = self.ssr / self.df_resid if self.df_resid > 0 else nan
        self.bse = np.sqrt(self.mse_resid / self.sw)
        ms = self.ess / self.df_model
        self.fvalue = ms / self.mse_resid if self.mse_resid > 0 else float('inf') if self.mse_resid == 0 and ms > 0 else nan
        self.f_pvalue = float(stats.f.sf(self.fvalue, self.df_model, self.df_resid))

    def conf_int(self, alpha):
        half = stats.t.ppf(1 - alpha / 2, self.df_resid) * self.bse
        return np.column_stack([self.params - half, self.params + half])


def _ow_code(G, table_name, where, imports=()):
    y, x, block, weight, freq = G.names
    return _head(table_name, where, imports, table=G.table, rows=G.given_rows) + _frame_code([y, x, block, weight, freq], weight, freq)


def _sums_code(G, weight, freq, why="statsmodels\' fit has a column for each, and is slow"):
    """The lines that give the weight n and the mean m of each level and the
    pooled error, sse on dfe and mse, from the levels' sums: for more levels
    than FITTED, with the Weight and Freq that the code still has to count."""
    y, x = G.names[:2]
    w, by = _wexpr(weight, freq), f'groupby(d[{J(x)}], observed=True)'
    c = [f'# {G.k} levels: from the sums of each ({why})']
    if not w:
        return c + [f'g = d[{J(y)}].{by}; n, m = g.count(), g.mean()   # the number of rows and the mean of each level',
                    f'sse = ((d[{J(y)}] - g.transform("mean"))**2).sum(); dfe = len(d) - len(n); mse = sse / dfe   # the pooled error']
    return c + [f'w = {w}; n = w.{by}.sum(); m = (w * d[{J(y)}]).{by}.sum() / n   # the weight and the mean of each level',
                f'sse = (w * (d[{J(y)}] - m.reindex(d[{J(x)}]).to_numpy())**2).sum(); dfe = {f"d[{J(freq)}].sum()" if freq else "len(d)"} - len(n); mse = sse / dfe   # the pooled error' + (' (Freq counts rows)' if freq else '')]


def _typ(weighted):
    """The sums of squares for anova_lm of a fit with one effect, where types 1
    and 2 are the same: but those of type 1 leave the weights out."""
    return 2 if weighted else 1


def _pairs_code(se, q, p, says):
    """The lines for the table of every two levels with the means m (a
    Series): se, q and p are lines that find the standard error, the quantile
    and the p-values of t, each pair's or one for all."""
    return ['i, j = np.triu_indices(len(m), 1); dif = m.to_numpy()[i] - m.to_numpy()[j]', *se, 't = np.abs(dif) / se', *q, *p,
            f'print(pd.DataFrame({{"a": m.index[i], "b": m.index[j], "dif": dif, "se": se, "lower": dif - q*se, "upper": dif + q*se, "p": p}}))   # {says}']


_POOLED_SE = ['se = np.sqrt(mse * (1 / n.to_numpy(float)[i] + 1 / n.to_numpy(float)[j]))']


def _fit_code(formula, weight, freq, name='res'):
    """The line that fits a formula, Weight and Freq counted as the reports count them."""
    w = _wexpr(weight, freq)
    if not freq:
        return f'{name} = smf.{"wls" if w else "ols"}({J(formula)}, d{", weights=" + w if w else ""}).fit()'
    return f'mod = smf.wls({J(formula)}, d, weights={w}); mod.df_resid += d[{J(freq)}].sum() - len(d); {name} = mod.fit()   # Freq counts rows'


def _level_stats(G, alpha):
    from statsmodels.stats.weightstats import DescrStatsW
    try:
        y, code, _ = G.expanded()
    except ValueError:
        y = code = None   # fractional Freq: weighted quantiles instead
    out = []
    for i in range(G.k):
        yi = G.y[G.code == i]
        fi = G.f[G.code == i]
        n = float(fi.sum())
        d = DescrStatsW(yi, weights=fi, ddof=1)
        s = {'level': G.levels[i], 'index': i, 'n': n, 'mean_raw': float(d.mean), 'min': float(yi.min()), 'max': float(yi.max())}
        if n > 1:
            s['sd'] = float(d.std)
            s['se'] = float(d.std_mean)
            lo, hi = d.tconfint_mean(alpha)
            s['lower'], s['upper'] = float(lo), float(hi)
        if y is not None:
            ye = y[code == i]
            qs = np.quantile(ye, [0.1, 0.25, 0.5, 0.75, 0.9], method='weibull')
        else:
            ye = yi
            qs = np.asarray(d.quantile([0.1, 0.25, 0.5, 0.75, 0.9], return_pandas=False), float)
        s.update({'q10': float(qs[0]), 'q25': float(qs[1]), 'median': float(qs[2]), 'q75': float(qs[3]), 'q90': float(qs[4])})
        # the whiskers of an outlier box plot: the furthest values within 1.5 IQR
        iqr = qs[3] - qs[1]
        inside = ye[(ye >= qs[1] - 1.5 * iqr) & (ye <= qs[3] + 1.5 * iqr)]
        s['lo_fence'] = float(inside.min()) if len(inside) else float(qs[1])
        s['hi_fence'] = float(inside.max()) if len(inside) else float(qs[3])
        out.append(s)
    return out


def _level_names(table, col, levels, labels):
    """The page's names of some levels of a column (labels: one for each of the
    table's levels), or the levels as text."""
    try:
        all_levels = data.meta(table, col).get('levels') or []
    except KeyError:
        all_levels = []
    if labels and len(labels) == len(all_levels):
        by = {_lvtext(v): str(t) for v, t in zip(all_levels, labels)}
        return [by.get(_lvtext(v), _lvtext(v)) for v in levels]
    show = shown(table, col, stat=False)
    return [show(float(v)) if show else _lvtext(v) for v in levels]


def _oneway_plot(G, out, plot, table, rows, where, table_name, alpha):
    """The Oneway graph as the page draws it, from its display options (plot):
    points (jittered), box plots, means diamonds, mean lines, error bars and
    standard deviation lines, confidence lines, the grand mean, connected
    means and the comparison circles of plot['circles'] ({method, control})."""
    y, x, block, weight, freq = G.names
    o = lambda k: bool(plot.get(k))
    k = G.k
    circ = plot.get('circles') if k >= 2 and not block else None
    circ = circ if circ and circ.get('method') in ('student', 'tukey', 'dunnett', 'hsu', 'hsu_min') else None
    diamonds = o('diamonds') and k >= 2
    need_q = o('box')
    need_raw = o('meanLines') or o('errorBars') or o('sdLines')
    need_cm = (diamonds and not block) or o('ciLines') or o('connect') or circ is not None
    need_ls = diamonds and block
    fitted = k <= FITTED
    imports = []
    if need_raw:
        imports.append('from statsmodels.stats.weightstats import DescrStatsW')
    if circ or need_ls or (need_cm and not fitted):
        imports.append('from scipy import stats')
    if circ:
        imports.append('from matplotlib.patches import Ellipse')
    if need_ls:
        imports.append('from patsy import build_design_matrices')
    c = _plot_head(table, rows, where, table_name, imports)
    c += _frame_code([y, x, block, weight, freq], weight, freq)
    names = _level_names(table, x, G.levels, plot.get('labels'))
    c.append(f'levels = [{", ".join(_lvcode(v) for v in G.levels)}]   # the levels of {x} in these rows, in the table\'s order')
    if names != [_lvtext(v) for v in G.levels]:
        c.append(f'names = {J(names)}   # as the table shows them')
    else:
        c.append('names = [str(v) for v in levels]')
    we = _wexpr(weight, freq)
    c.append(f'wf = ({we}).to_numpy()' if we else 'wf = np.ones(len(d))')
    c.append(f'pos = d[{J(x)}].map({{v: i for i, v in enumerate(levels)}}).to_numpy()   # each row\'s place on the axis')
    whole = freq is None or bool(np.all(np.abs(G.f - np.rint(G.f)) < 1e-9))
    own = circ is not None and bool(weight) and circ['method'] in ('tukey', 'dunnett')       # a comparison that takes no weights, beside means that do
    if need_q or own or (circ and circ['method'] == 'dunnett'):
        c.append(f'e = d.loc[d.index.repeat(d[{J(freq)}].round().astype(int))]   # Freq: each row counted that many times' if freq and whole else 'e = d')
    if need_cm and not fitted:
        c.append(f'sw = np.bincount(pos, wf); means = np.bincount(pos, wf * d[{J(y)}]) / sw   # the level means, from the sums of each: statsmodels\' fit has a column for each of the {k}, and is slow')
        c.append(f'dfe = {f"d[{J(freq)}].sum()" if freq else "len(d)"} - len(levels); mse = (wf * (d[{J(y)}] - means[pos])**2).sum() / dfe   # the pooled error' + (' (Freq counts rows)' if freq else ''))
        c.append(f'ci = means[:, None] + np.outer(np.sqrt(mse / sw), stats.t.ppf([{alpha / 2!r}, {1 - alpha / 2!r}], dfe))')
    elif need_cm:
        c.append(f'X = pd.get_dummies(pd.Categorical(d[{J(x)}], categories=levels)).to_numpy(float)   # an indicator of each level')
        c.append(f'mod = sm.{"WLS" if we else "OLS"}(d[{J(y)}].to_numpy(), X{", weights=wf" if we else ""})')
        if freq:
            c.append(f'mod.df_resid = d[{J(freq)}].sum() - len(levels)   # Freq counts rows')
        c.append(f'cm = mod.fit(); means, ci = cm.params, cm.conf_int(alpha={alpha!r})   # the level means, with the pooled error')
    counts = f'd.groupby({J(x)})[{J(freq)}].sum().reindex(levels).to_numpy()' if freq else f'd[{J(x)}].value_counts().reindex(levels).to_numpy()'
    if diamonds or (circ and circ['method'] == 'dunnett'):
        c.append(f'n = {counts}   # the rows of each level (Freq counted)')
    if need_ls:
        blocks = G.blocks
        c.append(f'blocks = [{", ".join(_lvcode(v) for v in blocks)}]')
        c.append(f'res = smf.{"wls" if we else "ols"}({J(_q(y) + " ~ C(" + _q(x) + ", Sum) + C(" + _q(block) + ", Sum)")}, d{", weights=wf" if we else ""}).fit()')
        c.append('ls = []   # the least squares means: the block effect averaged over its levels')
        c.append('for v in levels:')
        c.append(f'    L = np.asarray(build_design_matrices([res.model.data.design_info], pd.DataFrame({{{J(x)}: [v] * len(blocks), {J(block)}: blocks}}))[0]).mean(axis=0)')
        c.append(f'    t = res.t_test(L); ls.append([t.effect[0], *t.conf_int(alpha={alpha!r})[0]])')
        c.append('ls = np.array(ls); lsm, lci = ls[:, 0], ls[:, 1:]')
    if need_raw:
        of = f'd.loc[d[{J(x)}] == v, {{}}]'
        if not fitted:
            c.append(f'own = dict(iter(d.groupby({J(x)})))   # the rows of each level')
            of = 'own[v][{}]'
        c.append(f'raw = [DescrStatsW({of.format(J(y))}, weights={of.format(J(freq)) if freq else "None"}, ddof=1) for v in levels]   # each level\'s mean and standard deviation')
        c.append('mr, sd, se = np.array([r.mean for r in raw]), np.array([r.std for r in raw]), np.array([r.std_mean for r in raw])')
    if need_q:
        ev = f'e.loc[e[{J(x)}] == v, {J(y)}]'
        if not fitted:
            c.append(f'ey = dict(iter(e.groupby({J(x)})[{J(y)}]))   # the values of each level')
            ev = 'ey[v]'
        if whole:
            c.append(f'q = np.array([np.quantile({ev}, [0.25, 0.5, 0.75], method="weibull") for v in levels])   # JMP\'s quartiles')
        else:
            if not need_raw:
                imports.append('from statsmodels.stats.weightstats import DescrStatsW')
                c[0] = _plot_head(table, rows, where, table_name, imports)[0]
            c.append(f'q = np.array([DescrStatsW(d.loc[d[{J(x)}] == v, {J(y)}], weights=d.loc[d[{J(x)}] == v, {J(freq)}]).quantile([0.25, 0.5, 0.75], return_pandas=False) for v in levels])   # weighted quartiles')
        c.append('boxes = []')
        c.append('for v, (q1, med, q3) in zip(levels, q):')
        c.append(f'    ev = {ev}')
        c.append('    inside = ev[(ev >= q1 - 1.5 * (q3 - q1)) & (ev <= q3 + 1.5 * (q3 - q1))]   # the whiskers: the furthest values within 1.5 IQR')
        c.append('    boxes.append({"q1": q1, "med": med, "q3": q3, "whislo": inside.min(), "whishi": inside.max()})')
    width, height = float(plot.get('width') or 480), float(plot.get('height') or 380)
    if circ:
        c.append(f'fig, (ax, cx) = plt.subplots(1, 2, sharey=True, figsize=({width / 100:g}, {height / 100:g}), layout="constrained", gridspec_kw={{"width_ratios": [78, 18]}})')
    else:
        c.append(_figure(width, height))
    if o('points'):
        if o('jitter'):
            c.append('rng = np.random.default_rng(1)   # the points jittered across their level, as the page does (with random numbers of its own)')
            c.append(f'ax.scatter(pos + (rng.uniform(size=len(d)) - 0.5) * 0.46, d[{J(y)}], s={8 if len(G.y) > 3000 else 18}, color="{BASE}")')
        else:
            c.append(f'ax.scatter(pos, d[{J(y)}], s={8 if len(G.y) > 3000 else 18}, color="{BASE}")')
    if need_q:
        edge = f'{{"color": "{TEXT}", "linewidth": 0.7}}'
        c.append(f'ax.bxp(boxes, positions=range(len(levels)), widths=0.28, showfliers=False, patch_artist=True, manage_ticks=False, boxprops={{"facecolor": "#8fa9c22e", "edgecolor": "{TEXT}", "linewidth": 0.7}}, '
                 f'medianprops={edge}, whiskerprops={edge}, capprops={edge})   # Box Plots')
    if diamonds and not fitted and not block:
        c += ['i, m, (lo, hi), none = np.arange(len(levels)), means, ci.T, np.full(len(levels), np.nan)   # the means diamonds: the mean, its confidence interval and the overlap marks; the width grows with the level\'s rows',
              'w = 0.08 + 0.3 * n / n.max(); ov = (hi - m) / np.sqrt(2)',
              'dx = np.array([i - w, i, i + w, i, i - w, none, i - w, i + w, none, i - 0.7 * w, i + 0.7 * w, none, i - 0.7 * w, i + 0.7 * w, none])',
              'dy = np.array([m, hi, m, lo, m, none, m, m, none, m + ov, m + ov, none, m - ov, m - ov, none])',
              f'ax.plot(dx.T.ravel(), dy.T.ravel(), color="{GREEN}", linewidth=1)   # all in one line, with gaps']
    elif diamonds:
        c.append(f'for i, (m, (lo, hi)) in enumerate(zip({"lsm, lci" if block else "means, ci"})):   # the means diamonds: the mean, its confidence interval and the overlap marks; the width grows with the level\'s rows')
        c.append('    w = 0.08 + 0.3 * n[i] / n.max(); ov = (hi - m) / np.sqrt(2)')
        c.append(f'    ax.plot([i - w, i, i + w, i, i - w], [m, hi, m, lo, m], color="{GREEN}", linewidth=1)')
        c.append(f'    ax.plot([i - w, i + w], [m, m], [i - 0.7 * w, i + 0.7 * w], [m + ov, m + ov], [i - 0.7 * w, i + 0.7 * w], [m - ov, m - ov], color="{GREEN}", linewidth=1)')
    at = 'np.arange(len(levels))'
    if o('meanLines'):
        c.append(f'ax.hlines(mr, {at} - 0.3, {at} + 0.3, color="{RED}", linewidth=1)   # Mean Lines')
    if o('errorBars'):
        c.append(f'ax.vlines({at} + 0.18, mr - se, mr + se, color="{RED}", linewidth=0.9)   # Mean Error Bars: ± one standard error')
        c.append(f'ax.hlines(np.r_[mr - se, mr + se], np.r_[{at}, {at}] + 0.13, np.r_[{at}, {at}] + 0.23, color="{RED}", linewidth=0.9)')
    if o('sdLines'):
        c.append(f'ax.hlines(np.r_[mr - sd, mr + sd], np.r_[{at}, {at}] - 0.24, np.r_[{at}, {at}] + 0.24, color="{PURPLE}", linewidth=0.8, linestyle="--")   # Std Dev Lines')
    if o('ciLines'):
        c.append(f'ax.hlines(ci.ravel(), np.repeat({at}, 2) - 0.2, np.repeat({at}, 2) + 0.2, color="{GREEN}", linewidth=0.8, linestyle=":")   # Mean CI Lines')
    if o('grandMean'):
        c.append(f'ax.axhline(np.average(d[{J(y)}], weights=wf), color="{GREY}", linewidth=0.7, linestyle=":")   # Grand Mean')
    if o('connect'):
        c.append(f'ax.plot({at}, means, color="{RED}", linewidth=1, marker="o", markersize=3.6)   # Connect Means')
    if k > 30:       # (the names that stand 11 pixels apart, as on the page's axis)
        step = math.ceil((k + 0.2) * 11 / ((width - 74) * (0.78 if circ else 1)))
        c.append(f'ax.set_xticks(range(0, len(levels), {step}), names[::{step}], rotation=90, fontsize=8)   # as many names as there is room for')
    else:
        c.append('ax.set_xticks(range(len(levels)), names)')
    c += ['ax.set_xlim(-0.6, len(levels) - 0.4)', f'ax.set_xlabel({J(x)})', f'ax.set_ylabel({J(y)})']
    if circ:
        method = circ['method']
        on, se = ('cm.df_resid', 'cm.bse') if fitted else ('dfe', 'np.sqrt(mse / sw)')
        if own:
            c.append(f'g = e.groupby({J(x)})[{J(y)}]; means, n = g.mean().reindex(levels).to_numpy(), g.count().reindex(levels).to_numpy()   # {"Dunnett" if method == "dunnett" else "Tukey"}\'s test takes no weights: the means without them')
        if own or method == 'dunnett':
            se = 'np.sqrt(mse / n)'
        if method == 'student':
            c.append(f'q = stats.t.ppf({1 - alpha / 2!r}, {on})   # Student\'s t: each pair')
        elif method == 'tukey':
            if own:
                c.append(f'mse = ((e[{J(y)}] - g.transform("mean")) ** 2).sum() / {on}')
            c.append(f'q = stats.studentized_range.ppf({1 - alpha!r}, len(levels), {on}) / np.sqrt(2)   # Tukey-Kramer HSD: all pairs')
        elif method in ('hsu', 'hsu_min'):
            c.append('from scipy.integrate import quad')
            c += _MCB_CODE
            c.append(f'q = mcb_quantile(len(levels) - 1, {on}, {alpha!r})   # Hsu\'s MCB: the one-sided Dunnett quantile')
        else:
            ctl = circ.get('control')
            ci_ = next((i for i, v in enumerate(G.levels) if ctl is not None and _lvtext(v) == _lvtext(ctl)), 0)
            against = f'   # Dunnett\'s: each level against the control {one_line(_level_names(table, x, [G.levels[ci_]], None)[0])}'
            if k <= SIMULATED:
                c.append(f'smp = [e.loc[e[{J(x)}] == v, {J(y)}].to_numpy() for v in levels]; c0 = {ci_}{against}')
                c.append('others = [i for i in range(len(levels)) if i != c0]')
                c.append(f'dn = stats.dunnett(*[smp[i] for i in others], control=smp[c0], rng=np.random.default_rng({SEED}))')
                c.append('mse = sum(((v - v.mean()) ** 2).sum() for v in smp) / (sum(len(v) for v in smp) - len(levels))')
                c.append('se_ = np.array([np.sqrt(mse * (1 / len(smp[i]) + 1 / len(smp[c0]))) for i in others])')
                c.append(f'q = np.median((dn.confidence_interval({1 - alpha!r}).high - np.array([smp[i].mean() - smp[c0].mean() for i in others])) / se_)   # the |d| of the intervals')
            else:
                c.append(f'c0 = {ci_}; others, n0, dfe = np.delete(n, c0).astype(float), float(n[c0]), float(n.sum() - len(levels)){against}')
                c.append(f'mse = ((e[{J(y)}] - e.groupby({J(x)})[{J(y)}].transform("mean")) ** 2).sum() / dfe')
                c += _STUDENTIZED_CODE + _control_code('others', 'n0')
                c.append(f'tail = studentized(known); q = quantile(tail, {alpha!r}, dfe)   # the |d| of the intervals')
        title = {'student': "Student's t", 'tukey': 'Tukey', 'dunnett': 'Dunnett', 'hsu': 'Hsu MCB', 'hsu_min': 'Hsu MCB'}[method]
        c += [f'r = q * {se}   # the comparison circles: two means differ when their circles cross at less than a right angle',
              f'colors = {J(PALETTE)}',
              'circles = [Ellipse((0, m), 2 * ri, 2 * ri, fill=False, edgecolor=colors[i % len(colors)], linewidth=1) for i, (m, ri) in enumerate(zip(means, r))]',
              'for p_ in circles:', '    cx.add_patch(p_)',
              f'cx.set_xlim(-1.05, 1.05); cx.set_xticks([]); cx.set_xlabel({J(title)}, fontsize=8)',
              'fig.canvas.draw()   # the layout first, so that the circles can be made round',
              'bb = cx.get_window_extent(); k_ = (2.1 / bb.width) / (np.diff(cx.get_ylim())[0] / bb.height)',
              'for p_, ri in zip(circles, r):', '    p_.set_width(2 * ri * k_)']
    c += [f'ax.set_title({J(y + " by " + x)})' if not circ else f'fig.suptitle({J(y + " by " + x)}, fontsize=10)', 'plt.show()']
    return '\n'.join(c)


@api('bivariate.oneway')
def oneway(table, y, x, rows=None, weight=None, freq=None, block=None, alpha=0.05, plot=None, where=None, table_name='data'):
    """Oneway: the levels' counts, means, standard deviations and
    quantiles; the one-way ANOVA (with a Block: the randomized block
    ANOVA, the block an additive effect) with its Summary of Fit and Means
    for Oneway Anova (pooled standard errors); for two levels the pooled t
    test."""
    from statsmodels.stats.weightstats import CompareMeans, DescrStatsW
    G = _OW(table, y, x, rows, weight, freq, block)
    if G.k < 1 or G.N < 2:
        return {'error': 'fewer than two rows with both values'}
    notes = []
    levels = _level_stats(G, alpha)
    out = {'levels': levels, 'k': G.k, 'n': G.N, 'n_rows': len(G.y), 'alpha': alpha, 'notes': notes,
           'grand_mean': float(np.average(G.y, weights=G.wf))}
    if G.k < 2:
        out['error_anova'] = 'X has one level: no analysis of variance'
        out['code'] = '\n'.join(_ow_code(G, table_name, where))
        if plot is not None:
            out['plot_code'] = _oneway_plot(G, out, plot, table, rows, where, table_name, alpha)
        return out
    # the cell-means model: weighted means with the pooled standard error
    cm = _OneWayFit(G)
    ci = cm.conf_int(alpha)
    for i, s in enumerate(levels):
        s['mean'] = float(cm.params[i])
        s['se_pooled'] = float(cm.bse[i])
        s['lower_pooled'], s['upper_pooled'] = float(ci[i, 0]), float(ci[i, 1])
    res = cm
    if block:
        d = models.build(table, y, [[x], [block]], rows, weight, freq)
        res = _fit_design(d, _freq_of(table, freq, d.df.index))
    out['summary'] = _summary_of_fit(res, G.y, G.wf, float(np.sum(G.wf)))
    for r_ in out['summary']['rows']:
        r_['stat'] = {'RSquare': 'Rsquare', 'RSquare Adj': 'Adj Rsquare'}.get(r_['stat'], r_['stat'])
    out['rmse'] = float(np.sqrt(res.mse_resid)) if res.df_resid > 0 else None
    out['df_error'] = float(res.df_resid)
    if block:
        et = models.effect_tests(d, res)['rows']
        mse = float(res.mse_resid)
        arows = []
        for e in et:
            arows.append({'source': e['source'], 'df': float(e['df']), 'ss': e['ss'], 'ms': e['ss'] / e['df'], 'f': e['stat'], 'p': e['p']})
        arows.append({'source': 'Error', 'df': float(res.df_resid), 'ss': float(res.ssr), 'ms': mse, 'f': None, 'p': None})
        arows.append({'source': 'C. Total', 'df': float(res.df_resid + res.df_model), 'ss': float(res.centered_tss), 'ms': None, 'f': None, 'p': None})
        out['anova'] = _tab([col('source', 'Source', 'text'), col('df', 'DF'), col('ss', 'Sum of Squares'), col('ms', 'Mean Square'),
                             col('f', 'F Ratio'), col('p', 'Prob > F', 'p')], arows)
        # least squares means of X, the block effect averaged
        from patsy import build_design_matrices
        di = res.model.data.design_info
        blocks = d.levels[d.alias[block]]
        L = []
        for lv in d.levels[d.alias[x]]:
            fr = d.frame_for({x: [lv] * len(blocks), block: blocks})
            L.append(np.asarray(build_design_matrices([di], fr)[0]).mean(axis=0))
        tt = res.t_test(np.array(L))
        eff = np.asarray(tt.effect).ravel()
        sd = np.asarray(tt.sd).ravel()
        tci = np.asarray(tt.conf_int(alpha))
        for i, s in enumerate(levels):
            s['lsmean'] = float(eff[i])
            s['se_lsmean'] = float(sd[i])
            s['lower_lsmean'], s['upper_lsmean'] = float(tci[i, 0]), float(tci[i, 1])
        bm = []
        for j, b in enumerate(G.blocks):
            sel = G.block_code == j
            bm.append({'level': b, 'n': float(G.f[sel].sum()), 'mean': float(np.average(G.y[sel], weights=G.wf[sel]))})
        out['block_means'] = bm
        out['block_levels'] = len(G.blocks)
    else:
        out['anova'] = _anova(res, x)
    if G.k == 2 and not block:
        a, b = [G.y[G.code == i] for i in (0, 1)]
        fa, fb = [G.f[G.code == i] for i in (0, 1)]
        cmp = CompareMeans(DescrStatsW(b, weights=fb), DescrStatsW(a, weights=fa))
        t, p, dof = cmp.ttest_ind(usevar='pooled')
        lo, hi = cmp.tconfint_diff(alpha=alpha, usevar='pooled')
        diff = float(np.average(b, weights=fb) - np.average(a, weights=fa))
        out['pooled_t'] = {'diff': diff, 'se': float(cmp.std_meandiff_pooledvar), 'lower': float(lo), 'upper': float(hi), 't': float(t), 'df': float(dof),
                           'p': float(p), 'p_greater': float(stats.t.sf(t, dof)), 'p_less': float(stats.t.cdf(t, dof)), 'confidence': 1 - alpha}
        if weight:
            notes.append('The pooled t test uses Freq and not Weight (statsmodels\' CompareMeans counts weights as frequencies).')
    if G.k > FITTED and not block:
        c = _ow_code(G, table_name, where, ['from scipy import stats']) + _sums_code(G, weight, freq)
        c.append('ssx = (n * (m - np.average(m, weights=n))**2).sum(); dfx = len(n) - 1; F = ssx / dfx / mse')
        c.append(f'print(pd.DataFrame({{"df": [dfx, dfe], "sum_sq": [ssx, sse], "mean_sq": [ssx / dfx, mse], "F": [F, np.nan], "PR(>F)": [stats.f.sf(F, dfx, dfe), np.nan]}}, index=[{J(x)}, "Residual"]))   # the Analysis of Variance')
    else:
        c = _ow_code(G, table_name, where)
        c.append(_fit_code(f'{_q(y)} ~ C({_q(x)})' + (f' + C({_q(block)})' if block else ''), weight, freq))
        c.append(f'print(sm.stats.anova_lm(res, typ={3 if block else _typ(weight or freq)}))   # the Analysis of Variance')
    c.append(f'print(d.groupby({J(x)})[{J(y)}].agg(["count", "mean", "std"]))   # Means and Std Deviations')
    if G.k == 2 and not block:
        c.append(f'from scipy import stats; a, b = [g[{J(y)}] for _, g in d.groupby({J(x)})]; print(stats.ttest_ind(b, a))   # pooled t test, second level minus first')
    out['code'] = '\n'.join(c)
    if plot is not None:
        out['plot_code'] = _oneway_plot(G, out, plot, table, rows, where, table_name, alpha)
    return out


@api('bivariate.oneway_ttest')
def oneway_ttest(table, y, x, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """t Test: two levels, the second minus the first, without assuming
    equal variances (Welch-Satterthwaite degrees of freedom)."""
    from statsmodels.stats.weightstats import CompareMeans, DescrStatsW
    G = _OW(table, y, x, rows, weight, freq)
    if G.k != 2:
        return {'error': 't Test needs exactly two levels of X'}
    a, b = [G.y[G.code == i] for i in (0, 1)]
    fa, fb = [G.f[G.code == i] for i in (0, 1)]
    if fa.sum() < 2 or fb.sum() < 2:
        return {'error': 'each level needs two values'}
    cmp = CompareMeans(DescrStatsW(b, weights=fb), DescrStatsW(a, weights=fa))
    t, p, dof = cmp.ttest_ind(usevar='unequal')
    lo, hi = cmp.tconfint_diff(alpha=alpha, usevar='unequal')
    diff = float(np.average(b, weights=fb) - np.average(a, weights=fa))
    out = {'diff': diff, 'se': float(cmp.std_meandiff_separatevar), 'lower': float(lo), 'upper': float(hi), 't': float(t), 'df': float(dof), 'p': float(p),
           'p_greater': float(stats.t.sf(t, dof)), 'p_less': float(stats.t.cdf(t, dof)), 'confidence': 1 - alpha,
           'levels': G.levels, 'notes': ['Weight is not used by the t test.'] if weight else []}
    c = _ow_code(G, table_name, where, ['from scipy import stats'])
    c.append(f'a, b = [g[{J(y)}] for _, g in d.groupby({J(x)}, observed=True)]')
    c.append('print(stats.ttest_ind(b, a, equal_var=False))   # Welch: the second level minus the first')
    out['code'] = '\n'.join(c)
    return out


NCP_T_CODE = '''def ncp(t, df, q):   # the noncentrality at which t is the q quantile of the noncentral t
    s = np.sqrt(1 + t ** 2 / (2 * df))   # its standard error, about
    cdf = lambda lam: np.nan_to_num(stats.nct.cdf(t, df, lam), nan=float(lam < t))   # (scipy has nan for a 0 or 1 on the other side of zero)
    return optimize.brentq(lambda lam: cdf(lam) - q, t - 8 * s, t + 8 * s)'''


def _two_levels(G):
    """The two levels' values and frequencies, the first level first."""
    a, b = [G.y[G.code == i] for i in (0, 1)]
    fa, fb = [G.f[G.code == i] for i in (0, 1)]
    return a, b, fa, fb


@api('bivariate.oneway_effect')
def oneway_effect(table, y, x, rows=None, weight=None, freq=None, block=None, alpha=0.05, where=None, table_name='data'):
    """Effect Size of the one-way ANOVA: η² = SS_X/SS_total, ε² = (SS_X −
    df_X MS_E)/SS_total (Kelley 1935) and ω² = (SS_X − df_X MS_E)/(SS_total +
    MS_E) (Hays 1963); with a Block their partial forms, the block's sum of
    squares left out. The interval is the exact one of the population
    proportion of variance η²_pop = λ/(λ + df_X + df_E + 1), from the
    noncentral F whose λ puts the observed F at its upper and lower α/2
    points (Steiger 2004); the three estimates estimate that same
    proportion, with less bias from η² to ω²."""
    G = _OW(table, y, x, rows, weight, freq, block)
    if G.k < 2:
        return {'error': 'X has one level: no analysis of variance'}
    if block:
        d = models.build(table, y, [[x], [block]], rows, weight, freq)
        res = _fit_design(d, _freq_of(table, freq, d.df.index))
    else:
        res = _OneWayFit(G)
    df_e, ss_e = float(res.df_resid), float(res.ssr)
    if df_e <= 0:
        return {'error': 'no degrees of freedom for error'}
    if block:
        et = models.effect_tests(d, res)['rows'][0]
        ss_x, df_x = float(et['ss']), float(et['df'])
    else:
        ss_x, df_x = float(res.ess), float(res.df_model)
    ms_e = ss_e / df_e
    N = df_x + df_e + 1          # the observations (Freq summed) in the one-way layout
    count = G.N
    ss_t = ss_x + ss_e
    if not ss_t > 0:
        return {'error': f'{y} has one value: no variation to explain'}
    F = (ss_x / df_x) / ms_e if ms_e > 0 else float('inf')
    lam_lo, lam_hi = ncf_interval(F, df_x, df_e, alpha) if math.isfinite(F) else (float('nan'), float('nan'))
    pop = lambda lam: lam / (lam + N)
    lo, hi = pop(lam_lo), pop(lam_hi)
    pre = 'Partial ' if block else ''
    rows_out = [
        {'effect': f'{pre}η² (eta²)', 'estimate': ss_x / ss_t, 'lower': lo, 'upper': hi, 'method': 'noncentral F'},
        {'effect': f'{pre}ε² (epsilon²)', 'estimate': (ss_x - df_x * ms_e) / ss_t, 'lower': lo, 'upper': hi, 'method': 'noncentral F'},
        {'effect': f'{pre}ω² (omega²)', 'estimate': (ss_x - df_x * ms_e) / (ss_x + (count - df_x) * ms_e), 'lower': lo, 'upper': hi, 'method': 'noncentral F'},
    ]
    notes = []
    if weight:
        notes.append('With Weight the sums of squares are weighted, as in the Analysis of Variance.')
    out = {'table': _es_table(rows_out, alpha), 'F': F, 'df_num': df_x, 'df_den': df_e, 'lambda': [lam_lo, lam_hi], 'n': count, 'alpha': alpha,
           'partial': bool(block), 'notes': notes}
    c = _ow_code(G, table_name, where, ['from scipy import stats, optimize'])
    if freq:
        c.append(_repeat_code(freq))
    if G.k > FITTED and not block:
        c += _sums_code(G, weight, None)
        c.append('ss_x, df_x, ss_e, df_e, ms_e = (n * (m - np.average(m, weights=n))**2).sum(), len(n) - 1, sse, dfe, mse')
    else:
        c.append(_fit_code(f'{_q(y)} ~ C({_q(x)})' + (f' + C({_q(block)})' if block else ''), weight, None) + f'; a = sm.stats.anova_lm(res, typ={3 if block else _typ(weight)})')
        c.append(f'ss_x, df_x = a.loc[{J("C(" + _q(x) + ")")}, "sum_sq"], a.loc[{J("C(" + _q(x) + ")")}, "df"]; ss_e, df_e = res.ssr, res.df_resid; ms_e = ss_e / df_e')
    c.append('print(ss_x / (ss_x + ss_e), (ss_x - df_x*ms_e) / (ss_x + ss_e), (ss_x - df_x*ms_e) / (ss_x + (len(d) - df_x)*ms_e))   # η², ε², ω²' + (' (partial)' if block else ''))
    c.append('F = ss_x / df_x / ms_e')
    c.append('def ncp(q):   # the noncentrality at which F is the q quantile of the noncentral F (0 when λ = 0 already puts it lower)')
    c.append('    g = lambda lam: stats.ncf.cdf(F, df_x, df_e, lam) - q')
    c.append('    return 0.0 if g(0) < 0 else optimize.brentq(g, 0, 100 + 10 * F * df_x)')
    c.append(f'lo, hi = ncp({1 - alpha / 2!r}), ncp({alpha / 2!r}); N = df_x + df_e + 1')
    c.append('print(lo / (lo + N), hi / (hi + N))   # the exact interval of the population η² (Steiger 2004)')
    out['code'] = '\n'.join(c)
    return out


@api('bivariate.ttest_effect')
def ttest_effect(table, y, x, kind='pooled', rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Effect Size of a two-level t test, the second level minus the first.
    pooled: Cohen's d = difference/s_pooled with the exact interval from the
    noncentral t of the pooled t (δ = λ√(1/n₁ + 1/n₂)), and Hedges' g =
    J(n₁ + n₂ − 2)·d. welch: d* = difference/√((s₁² + s₂²)/2), Cohen's
    (1988) standardizer for unequal variances, with Bonett's (2008)
    interval d* ± z·SE (no exact interval exists without equal variances),
    and g* = J(n₁ + n₂ − 2)·d*. Freq counts rows; Weight is not used, as in
    the t tests."""
    from statsmodels.stats.weightstats import DescrStatsW
    G = _OW(table, y, x, rows, weight, freq)
    if G.k != 2:
        return {'error': 'an effect size of a t test needs exactly two levels of X'}
    if kind not in ('pooled', 'welch'):
        return {'error': f'unknown t test {kind!r}'}
    a, b, fa, fb = _two_levels(G)
    da, db = DescrStatsW(a, weights=fa, ddof=1), DescrStatsW(b, weights=fb, ddof=1)
    n1, n2 = float(da.sum_weights), float(db.sum_weights)
    if n1 < 2 or n2 < 2:
        return {'error': 'each level needs two values'}
    v1, v2 = float(da.var), float(db.var)
    diff = float(db.mean - da.mean)
    df = n1 + n2 - 2
    z = float(stats.norm.ppf(1 - alpha / 2))
    notes = ['Weight is not used here, as in the t tests; Freq is.'] if weight else []
    if kind == 'pooled':
        sp = math.sqrt(((n1 - 1) * v1 + (n2 - 1) * v2) / df)
        if not sp > 0:
            return {'error': 'no variation within the levels'}
        d = diff / sp
        k = math.sqrt(1 / n1 + 1 / n2)
        rows_out = smd_rows(d, d / k, df, k, alpha)
        out = {'table': _es_table(rows_out, alpha), 'standardizer': sp, 't': d / k, 'df': df, 'n1': n1, 'n2': n2, 'j': rows_out[1]['j']}
    else:
        s = math.sqrt((v1 + v2) / 2)
        if not s > 0:
            return {'error': 'no variation within the levels'}
        d = diff / s
        se = bonett_se(d, v1, v2, n1, n2)
        j = hedges_j(df)
        rows_out = [{'effect': "Cohen's d*", 'estimate': d, 'lower': d - z * se, 'upper': d + z * se, 'method': 'Bonett (2008)', 'se': se},
                    {'effect': "Hedges' g*", 'estimate': j * d, 'lower': j * (d - z * se), 'upper': j * (d + z * se), 'method': 'Bonett (2008) × J', 'se': j * se}]
        t_ = _tab([col('effect', 'Effect Size', 'text'), col('estimate', 'Estimate'), col('lower', f'Lower {100 * (1 - alpha):g}%'), col('upper', f'Upper {100 * (1 - alpha):g}%'),
                   col('method', 'Interval', 'text'), col('se', 'Std Err', hidden=True)], rows_out)
        out = {'table': t_, 'standardizer': s, 'df': df, 'n1': n1, 'n2': n2, 'j': j}
    out.update({'kind': kind, 'diff': diff, 'levels': G.levels, 'alpha': alpha, 'notes': notes})
    c = _ow_code(G, table_name, where, ['from scipy import stats, optimize, special'])
    if freq:
        c.append(_repeat_code(freq))
    c.append(f'a, b = [g[{J(y)}].to_numpy() for _, g in d.groupby({J(x)}, observed=True)]   # the first level, the second')
    c.append('n1, n2, v1, v2 = len(a), len(b), a.var(ddof=1), b.var(ddof=1); df_ = n1 + n2 - 2')
    c.append('J = np.exp(special.gammaln(df_ / 2) - 0.5 * np.log(df_ / 2) - special.gammaln((df_ - 1) / 2))   # Hedges\' exact correction')
    if kind == 'pooled':
        c.append(NCP_T_CODE)
        c.append('sp = np.sqrt(((n1 - 1)*v1 + (n2 - 1)*v2) / df_); d_ = (b.mean() - a.mean()) / sp; k = np.sqrt(1/n1 + 1/n2); t = d_ / k')
        c.append(f'lo, hi = ncp(t, df_, {1 - alpha / 2!r}) * k, ncp(t, df_, {alpha / 2!r}) * k')
        c.append("print(d_, lo, hi, J * d_, J * lo, J * hi)   # Cohen's d with its exact interval (noncentral t), Hedges' g = J d")
    else:
        c.append('s = np.sqrt((v1 + v2) / 2); d_ = (b.mean() - a.mean()) / s')
        c.append('se = np.sqrt(d_**2 * (v1**2/(n1 - 1) + v2**2/(n2 - 1)) / (8 * s**4) + (v1/(n1 - 1) + v2/(n2 - 1)) / s**2)   # Bonett (2008)')
        c.append(f'z = stats.norm.ppf({1 - alpha / 2!r}); print(d_, d_ - z*se, d_ + z*se, J * d_)   # d* with Bonett\'s interval, Hedges\' g* = J d*')
    out['code'] = '\n'.join(c)
    return out


@api('bivariate.oneway_bf')
def oneway_bf(table, y, x, r=JZS_R, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Bayes Factor of the two-sample t test (Rouder et al. 2009): the
    pooled t of the second level minus the first, a Cauchy(0, r) prior on δ
    = (μ₂ − μ₁)/σ under the alternative, equal variances; two-sided and
    one-sided (δ > 0, δ < 0). Freq counts rows; Weight is not used."""
    from statsmodels.stats.weightstats import DescrStatsW
    G = _OW(table, y, x, rows, weight, freq)
    if G.k != 2:
        return {'error': 'the Bayes factor of the t test needs exactly two levels of X'}
    if not (r and r > 0):
        return {'error': 'the scale of the Cauchy prior must be positive'}
    a, b, fa, fb = _two_levels(G)
    da, db = DescrStatsW(a, weights=fa, ddof=1), DescrStatsW(b, weights=fb, ddof=1)
    n1, n2 = float(da.sum_weights), float(db.sum_weights)
    if n1 < 2 or n2 < 2:
        return {'error': 'each level needs two values'}
    df = n1 + n2 - 2
    sp = math.sqrt(((n1 - 1) * float(da.var) + (n2 - 1) * float(db.var)) / df)
    if not sp > 0:
        return {'error': 'no variation within the levels'}
    t = float(db.mean - da.mean) / (sp * math.sqrt(1 / n1 + 1 / n2))
    ne = n1 * n2 / (n1 + n2)
    lv = _level_names(table, x, G.levels, None)
    rows_out = jzs_rows(t, ne, df, r, ['δ ≠ 0', f'δ > 0 ({lv[1]} higher)', f'δ < 0 ({lv[1]} lower)'])
    out = {'table': _bf_table(rows_out), 't': t, 'df': df, 'n1': n1, 'n2': n2, 'n_eff': ne, 'r': r, 'levels': G.levels,
           'notes': ['Weight is not used here, as in the t tests; Freq is.'] if weight else []}
    c = _ow_code(G, table_name, where, ['from scipy import special, stats'])
    if freq:
        c.append(_repeat_code(freq))
    c.append(f'a, b = [g[{J(y)}].to_numpy() for _, g in d.groupby({J(x)}, observed=True)]')
    c.append('t, n1, n2 = stats.ttest_ind(b, a).statistic, len(a), len(b); n, df_ = n1*n2/(n1 + n2), n1 + n2 - 2   # the pooled t, second level minus first')
    c += jzs_code('df_', r, 'δ ≠ 0, δ > 0, δ < 0')
    out['code'] = '\n'.join(c)
    return out


def _letters(order, sig):
    """Connecting letters: levels in `order` (by mean, highest first);
    sig[i][j] true when i and j differ. Levels that share a letter are not
    significantly different. Returns each level's letters as a string with
    one position per letter column (a space where the level has not that
    letter), and the number of columns; (None, None) where there would be
    more than MOST_LETTERS."""
    sets = multcomp.letters(~np.asarray(sig, bool)[np.ix_(order, order)], MOST_LETTERS)
    if sets is None:
        return None, None
    alphabet = [chr(65 + i) for i in range(26)] + [chr(97 + i) for i in range(26)]
    names = [alphabet[n] if n < len(alphabet) else f'[{n + 1}]' for n in range(len(sets))]
    has = np.zeros((len(order), len(sets)), bool)
    for n, s in enumerate(sets):
        has[s, n] = True
    return {int(lv): ' '.join(nm if h else ' ' * len(nm) for h, nm in zip(row, names)).rstrip() for lv, row in zip(order, has.tolist())}, len(sets)


def _too_many(k, instead='Compare each level with a control instead, or join levels first (Cols > Recode).'):
    """What to say of more pairs than there is room for, or None."""
    n = k * (k - 1) // 2
    return {'error': f'{k} levels make {n:,} pairs, more than the {MOST_PAIRS:,} there is room for. {instead}'} if n > MOST_PAIRS else None


def _by_p(columns):
    """The pairs in the order of the levels; where the page does not list them
    all, those with the smallest p-values first."""
    if len(columns['p']) > Rows.LISTED:
        at = np.argsort(columns['p'], kind='stable')
        columns = {c: v[at] for c, v in columns.items()}
    return Rows(columns)


def _ordered(out, means, i, j, se, quantile, p, own, alpha, **more):
    """The report on every pair i < j of levels with these means: the ordered
    differences with their intervals (quantile: one for all, or each pair's),
    the threshold matrix Abs(Dif) - quantile x se, its diagonal of `own`, and
    the connecting letters, both in the order of the means."""
    k = len(means)
    d = means[i] - means[j]
    size, half = np.abs(d), quantile * se
    order = np.argsort(-means, kind='stable')
    at = np.argsort(-size, kind='stable')
    first = np.where(d >= 0, i, j)
    columns = {'i': first, 'j': i + j - first, 'diff': size, 'se': se, 'lower': size - half, 'upper': size + half, 'p': p, **more}
    top = order[:MOST_IN_MATRIX]
    a, b = np.minimum(top[:, None], top), np.maximum(top[:, None], top)
    half = np.where(a == b, own[a], half[np.where(a == b, 0, a * (2 * k - a - 1) // 2 + b - a - 1)])      # the pair (a, b) among all i < j
    differ = np.zeros((k, k), bool)
    differ[i, j] = differ[j, i] = p < alpha
    lets, _ = _letters(order, differ)
    out.update({'order': order, 'matrix': np.abs(means[top, None] - means[top]) - half, 'pairs': Rows({c: np.asarray(v)[at] for c, v in columns.items()}),
                'letters': None if lets is None else [{'index': int(v), 'letters': lets[int(v)], 'mean': float(means[v])} for v in order]})
    if lets is None:
        out['most_letters'] = MOST_LETTERS


def _cell_means_code(G):
    """The level means with the pooled error, from statsmodels, Weight and Freq counted as the report counts them."""
    y, x, _, weight, freq = G.names
    formula, w = J(_q(y) + ' ~ C(' + _q(x) + ') - 1'), _wexpr(weight, freq)
    if not freq:
        return [f'res = smf.{"wls" if w else "ols"}({formula}, d{", weights=" + w if w else ""}).fit()   # the cell means, pooled error']
    return [f'mod = smf.wls({formula}, d, weights={w}); mod.df_resid = d[{J(freq)}].sum() - d[{J(x)}].nunique()   # Freq counts rows',
            'res = mod.fit()   # the cell means, pooled error']


# The distributions of the comparisons and the Analysis of Means for many
# levels, as multcomp.py has them, for the code shown.
_STUDENTIZED_CODE = [
    'from scipy import special; from scipy.interpolate import make_interp_spline; from scipy.optimize import brentq',
    'def studentized(known):',
    '    """The tail P(W/s > q) as a function of q (an array) and df, from the tail known(w) = P(W > w) of W with the variance known; s² is chi-square(df)/df: a sum over log s."""',
    '    x = np.arange(-3, 3, 0.02); g = make_interp_spline(x, np.log(-np.log1p(-np.clip(known(np.exp(x)), 1e-300, 1 - 1e-16))), k=5)   # smooth in log w',
    '    def tail(q, df):',
    '        h = min(0.02, 0.5 / np.sqrt(2 * df)); r = 42 / df; t = np.arange(-r - np.sqrt(r), min(np.sqrt(r), 2.5), h); f = np.exp(df * (t - np.expm1(2 * t) / 2))',
    '        return -np.expm1(-np.exp(g(np.clip(np.log(np.maximum(q, 1e-9))[..., None] + t, x[0], x[-1])))) @ f / f.sum()',
    '    return tail',
    'def quantile(tail, p, df): return np.exp(brentq(lambda v: tail(np.exp(v), df) - p, -3, 30))   # the q with P(W/s > q) = p',
]


def _range_code(k):
    """tail(q, df) of the studentized range of k means."""
    return _STUDENTIZED_CODE + [
        'def known(w):',
        f'    """P(the range of {k} standard normal variables > w): given the largest, z, the others are independent, and the sum is over z."""',
        f'    z = np.arange(-9, 19, 0.05); lz = special.log_ndtr(z); f = 0.05 * {k} * np.exp(-z * z / 2 + {k - 1} * lz) / np.sqrt(2 * np.pi)',
        f'    return -np.expm1({k - 1} * np.log1p(-np.exp(np.minimum(special.log_ndtr(z - w[:, None]) - lz, -2e-16)))) @ f',
        'tail = studentized(known); x = np.log(np.maximum(np.sqrt(2) * t, 0.05)); v = np.arange(-3.2, x.max() + 0.2, 0.02)   # the tail at the points v of log q, and between them interpolated']


def _control_code(n, n0):
    """known(w) for the comparisons of means of n values (an array in the code) with a control's of n0."""
    return [f'v, c_ = np.unique({n}, return_counts=True); a, b = np.sqrt(v / (v + {n0})), np.sqrt({n0} / (v + {n0}))   # the levels\' sizes, and how many have each',
            f'h_ = min(0.05, max(0.0005 + 0.0002 * len(v), 0.18 * np.sqrt({n0} / v.max()))); u = np.arange(0, 30, h_); fu = 2 * h_ * stats.norm.pdf(u); fu[0] /= 2',
            'def known(w):',
            '    """P(the largest |Z| > w): given the control\'s mean u the comparisons are independent, and the sum is over u."""',
            '    out = lambda ai, bi: special.ndtr((ai * u - w[:, None]) / bi) + special.ndtr(-(ai * u + w[:, None]) / bi)',
            '    return -np.expm1(sum(ci * np.log1p(-np.minimum(out(ai, bi), 1 - 1e-16)) for ai, bi, ci in zip(a, b, c_))) @ fu']


def _mean_code(reach):
    """known(w) for the level means less the mean of all (the Analysis of Means), of n values (an array in the code) out of N."""
    return ['v, c_ = np.unique(n, return_counts=True)   # the levels\' sizes, and how many have each',
            f'u = np.arange(0, {reach:g}, 0.25); fu = np.full(len(u), 0.5 / np.sqrt(2 * np.pi)); fu[0] /= 2',
            'def known(w):',
            '    """P(the largest |Z| > w): the Z would be independent but for their weighted sum, which is zero; its density there is the integral of a product of characteristic functions."""',
            '    def one(s):',
            '        b, a = u * np.sqrt(s), w[:, None] * np.sqrt(1 - s)',
            '        return np.exp(-b * b / 2) - np.exp(-a * a / 2) * (np.exp(1j * a * b) * special.wofz((b + 1j * a) / np.sqrt(2))).real',
            '    each = 2 * len(n) * special.ndtr(-w)   # far out the sum of the single tails is exact',
            '    return np.where(each < 1e-7, each, 1 - np.prod([one(vi / N) ** ci for vi, ci in zip(v, c_)], axis=0) @ fu)']


@api('bivariate.oneway_compare')
def oneway_compare(table, y, x, method='student', control=None, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Compare Means: Each Pair, Student's t (pooled error, no
    adjustment); All Pairs, Tukey HSD (Tukey-Kramer: the differences of
    pairwise_tukeyhsd, the studentized range for q* and the p-values);
    All Pairs, Games-Howell (unequal variances: each pair's Welch standard
    error and degrees of freedom, the studentized range); With Control,
    Dunnett's (scipy.stats.dunnett, with many levels the same distribution
    integrated); With Best, Hsu's MCB against the largest of the others
    ('hsu') or the smallest ('hsu_min')."""
    G = _OW(table, y, x, rows, weight, freq)
    if G.k < 2:
        return {'error': 'Compare Means needs two levels of X'}
    compare = {'student': _student, 'tukey': _tukey, 'gameshowell': _games_howell, 'dunnett': _dunnett, 'hsu': _hsu, 'hsu_min': _hsu}.get(method)
    if compare is None:
        return {'error': f'unknown comparison {method!r}'}
    cm = _OneWayFit(G)
    dfe, mse = float(cm.df_resid), float(cm.mse_resid)
    if dfe <= 0:
        return {'error': 'no degrees of freedom for error'}
    if not mse > 0:
        return {'error': 'no variation within the levels'}
    if method in ('student', 'tukey', 'gameshowell') and _too_many(G.k):
        return _too_many(G.k)
    # the error variance of a mean is mse / n: n is its level's weight, and where a comparison takes no weights its rows
    out = {'method': method, 'alpha': alpha, 'df': dfe, 'mse': mse, 'order': np.argsort(-cm.params, kind='stable'), 'means': cm.params,
           'n': cm.sw, 'levels': G.levels, 'notes': []}
    code = compare(G, cm, out, control)
    if isinstance(code, dict):
        return code
    head = _ow_code(G, table_name, where, out.pop('imports', ()))
    out['code'] = '\n'.join(head + code)
    return out


# Each takes the layout G, its fit cm and the report `out` to fill in, and
# returns the lines of its code (or what is wrong).

def _student(G, cm, out, control):
    alpha, dfe, mse = out['alpha'], out['df'], out['mse']
    i, j = np.triu_indices(G.k, 1)
    se = np.sqrt(mse * (1 / cm.sw[i] + 1 / cm.sw[j]))
    t = float(stats.t.ppf(1 - alpha / 2, dfe))
    out['quantile'] = {'label': 't', 'value': t}
    _ordered(out, cm.params, i, j, se, t, 2 * stats.t.sf(np.abs(cm.params[i] - cm.params[j]) / se, dfe), t * np.sqrt(2 * mse / cm.sw), alpha)
    if G.k > FITTED:
        out['imports'] = ['from scipy import stats']
        return _sums_code(G, *G.names[3:]) + _pairs_code(_POOLED_SE, [f'q = stats.t.ppf({1 - alpha / 2!r}, dfe)'], ['p = 2 * stats.t.sf(t, dfe)'], 'every pair, no adjustment')
    return _cell_means_code(G) + ['print(res.t_test_pairwise(res.model.data.design_info.term_names[0]).result_frame)   # every pair, no adjustment']


def _tukey(G, cm, out, control):
    alpha, k, (y, x, _, weight, freq) = out['alpha'], G.k, G.names
    n, means, ss = G.moments()
    dfe = float(n.sum() - k)
    mse = float(ss.sum() / dfe)
    if not mse > 0:
        return {'error': 'no variation within the levels'}
    i, j = np.triu_indices(k, 1)
    se = np.sqrt(mse * (1 / n[i] + 1 / n[j]))
    T = multcomp.Studentized(multcomp.range_tail(k))
    q = T.isf(alpha, dfe) / math.sqrt(2)
    out.update({'quantile': {'label': 'q*', 'value': q}, 'df': dfe, 'mse': mse, 'means': means, 'n': n})
    _ordered(out, means, i, j, se, q, T.sf(np.abs(means[i] - means[j]) / se * math.sqrt(2), dfe), q * np.sqrt(2 * mse / n), alpha)
    if weight:
        out['notes'].append('pairwise_tukeyhsd takes no weights: Weight is not used here.')
    out['notes'].append('The differences and their standard errors are those of statsmodels\' pairwise_tukeyhsd; q* and the p-values are from the studentized range distribution, as scipy.stats.studentized_range gives it '
                        '(pairwise_tukeyhsd\'s own approximation keeps p-values between 0.001 and 0.9).')
    c = [_repeat_code(freq)] if freq else []
    if k > SIMULATED:
        return c + _sums_code(G, None, None, 'pairwise_tukeyhsd takes the pairs one by one, and is slow') + _pairs_code(
            _POOLED_SE, _range_code(k) + [f'q = quantile(tail, {alpha!r}, dfe) / np.sqrt(2)   # q*'],
            ['p = np.exp(make_interp_spline(v, np.log(tail(np.exp(v), dfe)), k=5)(x))'], 'Tukey-Kramer: every pair')
    return c + ['from statsmodels.stats.multicomp import pairwise_tukeyhsd',
                f'tk = pairwise_tukeyhsd(d[{J(y)}], d[{J(x)}], alpha={alpha!r}); print(tk.summary())',
                f'from scipy import stats; print(stats.studentized_range.ppf({1 - alpha!r}, {k}, {dfe:g}) / np.sqrt(2))   # q*',
                f'# the p-values of the report, an integral for each pair: stats.studentized_range.sf(np.abs(tk.meandiffs) / tk.std_pairs, {k}, {dfe:g})']


def _games_howell(G, cm, out, control):
    """Games and Howell (1976): each pair with its own (Welch) standard error
    and degrees of freedom, p and intervals from the studentized range of k
    levels on those degrees of freedom."""
    alpha, k, (y, x, _, weight, freq) = out['alpha'], G.k, G.names
    n, means, ss = G.moments()
    if np.any(n < 2):
        return {'error': 'Games-Howell needs two values in every level (it uses each level\'s own variance)'}
    if not np.all(ss > 0):
        return {'error': 'a level has no variation: Games-Howell divides by each level\'s variance'}
    u = ss / (n - 1) / n                                  # the variance of each mean
    i, j = np.triu_indices(k, 1)
    se = np.sqrt(u[i] + u[j])
    df = (u[i] + u[j]) ** 2 / (u[i] ** 2 / (n[i] - 1) + u[j] ** 2 / (n[j] - 1))
    T = multcomp.Studentized(multcomp.range_tail(k))
    q = T.isf_each(alpha, np.concatenate([df, 2 * (n - 1)])) / math.sqrt(2)          # each pair's, and each level's with itself
    out.update({'means': means, 'n': n, 'quantile': {'label': 'q* (each pair\'s)', 'value': None}})
    _ordered(out, means, i, j, se, q[:len(i)], T.sf_each(np.abs(means[i] - means[j]) / se * math.sqrt(2), df), q[len(i):] * np.sqrt(2 * u), alpha, df=df, q=q[:len(i)])
    if weight:
        out['notes'].append('Games-Howell uses each level\'s own variance and takes no weights: Weight is not used here.')
    out['notes'].append('Games-Howell: each difference over its own standard error √(s²ᵢ/nᵢ + s²ⱼ/nⱼ), with the Welch-Satterthwaite degrees of freedom of the pair; p-values and intervals from the studentized range distribution '
                        'of k levels on those degrees of freedom, as scipy.stats.studentized_range gives it. It does not assume equal variances.')
    c = [_repeat_code(freq)] if freq else []
    if k > PAIR_BY_PAIR:
        return c + [f'g = d.groupby({J(x)}, observed=True)[{J(y)}]; m, v, n = g.mean(), g.var().to_numpy(), g.count().to_numpy(); u = v / n'] + _pairs_code(
            ['se = np.sqrt(u[i] + u[j]); df_ = (u[i] + u[j])**2 / (u[i]**2 / (n[i] - 1) + u[j]**2 / (n[j] - 1))'],
            _range_code(k) + ['from scipy.interpolate import RectBivariateSpline; at = np.arange(np.log(df_.min()) - 0.6, np.log(df_.max()) + 0.7, 0.1)   # and at some degrees of freedom, the pairs\' being between them',
                              f'q = np.exp(make_interp_spline(at, [np.log(quantile(tail, {alpha!r}, np.exp(a))) for a in at], k=5)(np.log(df_))) / np.sqrt(2)   # each pair\'s own quantile'],
            ['p = np.exp(RectBivariateSpline(at, v, [np.log(tail(np.exp(v), np.exp(a))) for a in at], kx=5, ky=5, s=0).ev(np.log(df_), x))'], 'Games-Howell: every pair')
    out['imports'] = ['from scipy import stats', 'import itertools']
    return c + [f'g = d.groupby({J(x)}, observed=True)[{J(y)}]; m, v, n = g.mean(), g.var(), g.count(); k = len(m)',
                'for i, j in itertools.combinations(m.index, 2):   # Games-Howell, each pair',
                '    a, b = v[i]/n[i], v[j]/n[j]; se = np.sqrt(a + b); df_ = (a + b)**2 / (a**2/(n[i] - 1) + b**2/(n[j] - 1))',
                f'    q = stats.studentized_range.ppf({1 - alpha!r}, k, df_) / np.sqrt(2)   # the pair\'s own quantile',
                '    print(i, j, m[i] - m[j], se, df_, stats.studentized_range.sf(abs(m[i] - m[j]) / se * np.sqrt(2), k, df_), m[i] - m[j] - q*se, m[i] - m[j] + q*se)']


def _dunnett(G, cm, out, control):
    alpha, k, (y, x, _, weight, freq) = out['alpha'], G.k, G.names
    n, means, ss = G.moments()
    dfe = float(n.sum() - k)
    mse = float(ss.sum() / dfe)
    c0 = G.levels.index(control) if control in G.levels else 0
    others = np.delete(np.arange(k), c0)
    d, se = means[others] - means[c0], np.sqrt(mse * (1 / n[others] + 1 / n[c0]))
    if weight:
        out['notes'].append('Dunnett\'s comparisons take no weights: Weight is not used here.')
    c = [_repeat_code(freq)] if freq else []
    c.append(f'from scipy import stats; s = {{k: g[{J(y)}].to_numpy() for k, g in d.groupby({J(x)}, observed=True)}}; ctrl = s.pop({_lvcode(G.levels[c0])})')
    if k <= SIMULATED:
        smp = G.samples()
        r = stats.dunnett(*[smp[i] for i in others], control=smp[c0], rng=np.random.default_rng(SEED))
        ci = r.confidence_interval(1 - alpha)
        p, lower, upper = r.pvalue, ci.low, ci.high
        q = float(np.median((upper - d) / se))
        out['notes'].append('scipy.stats.dunnett computes the p-values and intervals from the multivariate t distribution by quasi-Monte Carlo integration (fixed seed).')
        c.append(f'r = stats.dunnett(*s.values(), control=ctrl, rng=np.random.default_rng({SEED})); print(r.pvalue, r.confidence_interval({1 - alpha!r}))')
    else:
        T = multcomp.Studentized(multcomp.control_tail(n[others], n[c0]))
        q = T.isf(alpha, dfe)
        p, lower, upper = T.sf(np.abs(d) / se, dfe), d - q * se, d + q * se
        out['notes'].append(f'With more than {SIMULATED} levels the multivariate t distribution of the comparisons is integrated here (over the control\'s mean, which they have in common, and the error variance), not simulated as scipy.stats.dunnett does it.')
        c += ['n, n0 = np.array([len(v) for v in s.values()], float), len(ctrl); dfe = n.sum() + n0 - len(n) - 1',
              'mse = (sum(((v - v.mean())**2).sum() for v in s.values()) + ((ctrl - ctrl.mean())**2).sum()) / dfe; dif = np.array([v.mean() for v in s.values()]) - ctrl.mean(); se = np.sqrt(mse * (1/n + 1/n0))']
        c += _STUDENTIZED_CODE + _control_code('n', 'n0')
        c += [f'tail = studentized(known); q = quantile(tail, {alpha!r}, dfe)   # |d|',
              'print(pd.DataFrame({"dif": dif, "se": se, "lower": dif - q*se, "upper": dif + q*se, "p": tail(np.abs(dif) / se, dfe)}, index=list(s)))']
    at = np.argsort(-d, kind='stable')
    out.update({'quantile': {'label': '|d|', 'value': q}, 'control': c0, 'df': dfe, 'mse': mse, 'means': means, 'n': n,
                'pairs': Rows({'i': others[at], 'j': np.full(k - 1, c0), 'diff': d[at], 'se': se[at], 'lower': lower[at], 'upper': upper[at], 'p': p[at]}),
                'matrix_control': Rows({'index': others, 'value': np.abs(d) - q * se})})
    return c


def _hsu(G, cm, out, control):
    """Hsu's MCB (Hsu 1984, 1996): each mean against the best of the others,
    the largest (With Best) or the smallest; constrained intervals from the
    one-sided Dunnett quantile of k - 1 comparisons (equal correlations
    1/2)."""
    alpha, dfe, mse, k, (y, x, _, weight, freq) = out['alpha'], out['df'], out['mse'], G.k, G.names
    vs_max = out['method'] == 'hsu'
    sign = 1 if vs_max else -1                            # against the smallest: the largest of the means with their signs turned
    m, sw = sign * cm.params, cm.sw
    tail, quantile = multcomp.best(k - 1)
    d = quantile(alpha, dfe)
    best, low, high, t = np.empty((4, k))
    step = max(1, multcomp.BLOCK // k)
    for a in range(0, k, step):
        b = np.arange(a, min(k, a + step))
        D = m[b, None] - m
        D[np.arange(len(b)), b] = np.inf                  # not with itself
        S = np.sqrt(mse * (1 / sw[b, None] + 1 / sw))
        best[b], low[b], high[b], t[b] = D.min(axis=1), (D - d * S).min(axis=1), (D + d * S).min(axis=1), (-D / S).max(axis=1)
    low, high = np.minimum(0, low), np.maximum(0, high)
    if not vs_max:
        low, high = 0.0 - high, 0.0 - low
    top = out['order'][:MOST_IN_MATRIX]
    M = cm.params[top, None] - cm.params[top] + sign * d * np.sqrt(mse * (1 / sw[top, None] + 1 / sw[top]))
    out.update({'quantile': {'label': 'd', 'value': d}, 'mcb_matrix': M, 'vs': 'max' if vs_max else 'min',
                'mcb': Rows({'index': np.arange(k), 'mean': cm.params, 'diff': sign * best, 'lower': low, 'upper': high, 'p': tail(t, dfe)})})
    out['notes'].append('Hsu\'s MCB: the quantile d is the one-sided Dunnett quantile of k − 1 comparisons with the correlations ½ that equal '
                        'group sizes give (computed by integrating the multivariate t, not simulated); with unequal sizes it approximates '
                        'the exact correlations. Each interval is the constrained one, [min(0, ·), max(0, ·)], of the mean less the best of the others.')
    if k > SIMULATED:
        ends = 'min' if vs_max else 'max'
        out['imports'] = ['from scipy import special, stats']
        return _sums_code(G, weight, freq) + _BEST_CODE + [
            f'k = len(m); M, r = m.to_numpy(), 1 / n.to_numpy(float); tail = best(k - 1); dq = brentq(lambda c: tail(c, dfe) - {alpha!r}, 0, 20, xtol=1e-12); print("d", dq)',
            'rows = []',
            'for i in range(k):   # ' + ('each mean less the largest of the others' if vs_max else 'each mean less the smallest of the others'),
            '    D, S = np.delete(M[i] - M, i), np.delete(np.sqrt(mse * (r[i] + r)), i)',
            f'    rows.append([min(0, np.{ends}(D - dq * S)), max(0, np.{ends}(D + dq * S)), np.max({"-D" if vs_max else "D"} / S)])',
            'lower, upper, t = np.transpose(rows); print(pd.DataFrame({"mean": M, "lower": lower, "upper": upper, "p": tail(t, dfe)}, index=m.index))']
    out['imports'] = ['from scipy import stats', 'from scipy.integrate import quad']
    wg = _wexpr(weight, freq, 'g')
    c = _cell_means_code(G) + ['m, mse, dfe = res.params.to_numpy(), res.mse_resid, res.df_resid',
                               f'n = d.groupby({J(x)}, observed=True).apply(lambda g: {"(" + wg + ").sum()" if wg else "len(g)"}).to_numpy()   # each level\'s weight'] + _MCB_CODE
    c += [f'k = len(m); dq = mcb_quantile(k - 1, dfe, {alpha!r}); print("d", dq)',
          'for i in range(k):   # ' + ('each mean less the largest of the others' if vs_max else 'each mean less the smallest of the others'),
          '    oth = [j for j in range(k) if j != i]; D = m[i] - m[oth]; S = np.sqrt(mse * (1 / n[i] + 1 / n[oth]))']
    if vs_max:
        c.append('    lo, hi = min(0, np.min(D - dq * S)), max(0, np.min(D + dq * S)); p = 1 - max_t_cdf(np.max(-D / S), k - 1, dfe)')
    else:
        c.append('    lo, hi = min(0, np.max(D - dq * S)), max(0, np.max(D + dq * S)); p = 1 - max_t_cdf(np.max(D / S), k - 1, dfe)')
    c.append('    print(res.params.index[i], m[i], lo, hi, p)')
    return c


def _mcb_quantile(m, df, alpha):
    """The one-sided Dunnett quantile d of m comparisons: P(max <= d) = 1 - alpha."""
    return multcomp.best(m)[1](alpha, df)


_MCB_CODE = [
    'def max_t_cdf(c, m, df, rho=0.5):',
    '    """P(the largest of m equicorrelated t variables on df is at most c): Gauss-Hermite over the common part, quad over the chi."""',
    '    z, wz = np.polynomial.hermite_e.hermegauss(96); wz = wz / np.sqrt(2 * np.pi)',
    '    G = lambda cs: np.sum(wz * stats.norm.cdf((cs - np.sqrt(rho) * z) / np.sqrt(1 - rho)) ** m)',
    '    r = np.sqrt(df)',
    '    return quad(lambda s: G(c * s) * stats.chi.pdf(s * r, df) * r, 0, np.inf, limit=200, epsabs=1e-12, epsrel=1e-10)[0]',
    'def mcb_quantile(m, df, alpha):',
    '    """The one-sided Dunnett quantile of m comparisons (Hsu\'s MCB)."""',
    '    from scipy.optimize import brentq',
    '    return brentq(lambda c: max_t_cdf(c, m, df) - (1 - alpha), 0.0, 20.0, xtol=1e-10)',
]


# The same for an array: the p-values of many levels, each with many others.
_BEST_CODE = [
    'from scipy.interpolate import make_interp_spline; from scipy.optimize import brentq',
    'def best(m):',
    '    """The tail P(T > t), as a function of t (an array) and df, of the largest T of m t variables with correlations 1/2: given the part that they share, z, they are independent; a sum over z, and one over log s."""',
    '    w = np.arange(-9, 20, 0.05); z = np.arange(-9, 24, 0.05); f = 0.05 * stats.norm.pdf(z)',
    '    g = make_interp_spline(w, np.log(-np.expm1(m * special.log_ndtr(np.sqrt(2) * w[:, None] - z)) @ f), k=5)   # the variance known',
    '    def tail(t, df):',
    '        h = min(0.02, 0.5 / np.sqrt(2 * df)); r = 42 / df; u = np.arange(-r - np.sqrt(r), min(np.sqrt(r), 2.5), h); f = np.exp(df * (u - np.expm1(2 * u) / 2))',
    '        return np.exp(g(np.clip(np.multiply.outer(t, np.exp(u)), w[0], w[-1]))) @ f / f.sum()',
    '    return tail',
]


def _scores(y, kind):
    """Linear rank scores of the pooled values: Wilcoxon (ranks), Median
    (1 above the median, averaged over ties) or van der Waerden (normal
    quantiles of the mid-ranks)."""
    N = len(y)
    r = stats.rankdata(y, method='average')
    if kind == 'wilcoxon':
        return r
    if kind == 'median':
        a = (r > (N + 1) / 2).astype(float)
        # tied values share the average of their scores
        s = pd.Series(a).groupby(y).transform('mean').to_numpy()
        return s
    return stats.norm.ppf(r / (N + 1))


@api('bivariate.oneway_nonpar')
def oneway_nonpar(table, y, x, test='wilcoxon', rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Nonparametric ▸ Wilcoxon / Kruskal-Wallis, Median and van der
    Waerden tests as linear rank tests (the form SAS and JMP use): each
    level's score sum against its expectation, the one-way chi-square
    (N-1) sum n_i (mean_i - mean)^2 / sum (a - mean)^2 on k-1 df, and for
    two levels the normal approximation (with a continuity correction for
    the Wilcoxon test)."""
    G = _OW(table, y, x, rows, weight, freq)
    if G.k < 2:
        return {'error': 'a rank test needs two levels of X'}
    yv, code, _ = G.expanded()
    N = len(yv)
    a = _scores(yv, test)
    abar = float(a.mean())
    ss = float(np.sum((a - abar) ** 2))
    s2 = ss / (N - 1)
    lv = []
    for i in range(G.k):
        ai = a[code == i]
        ni = len(ai)
        S = float(ai.sum())
        E = ni * abar
        V = ni * (N - ni) * s2 / N
        lv.append({'index': i, 'count': ni, 'score_sum': S, 'expected': E, 'score_mean': S / ni if ni else None,
                   'std0': (S - E) / math.sqrt(V) if V > 0 else None})
    chi = float((N - 1) * sum(l['count'] * (l['score_mean'] - abar) ** 2 for l in lv if l['count']) / ss) if ss > 0 else None
    dfree = G.k - 1
    out = {'test': test, 'levels': lv, 'chisq': chi, 'df': dfree, 'p': float(stats.chi2.sf(chi, dfree)) if chi is not None else None,
           'notes': ['Weight is not used by the rank tests.'] if weight else []}
    if G.k == 2:
        small = 0 if lv[0]['count'] <= lv[1]['count'] else 1
        l0 = lv[small]
        V = l0['count'] * (N - l0['count']) * s2 / N
        dev = l0['score_sum'] - l0['expected']
        if test == 'wilcoxon' and dev != 0:
            dev = dev - 0.5 * np.sign(dev)
        z = dev / math.sqrt(V) if V > 0 else None
        out['two_sample'] = {'S': l0['score_sum'], 'level': small, 'Z': z, 'p': float(2 * stats.norm.sf(abs(z))) if z is not None else None,
                             'p_greater': float(stats.norm.sf(z)) if z is not None else None, 'p_less': float(stats.norm.cdf(z)) if z is not None else None}
    c = _ow_code(G, table_name, where, ['from scipy import stats'])
    c.append(f'groups = [g[{J(y)}].to_numpy() for _, g in d.groupby({J(x)}, observed=True)]')
    if test == 'wilcoxon':
        c.append('print(stats.kruskal(*groups))   # the ChiSquare approximation (ties corrected)')
        if G.k == 2:
            c.append('print(stats.mannwhitneyu(groups[0], groups[1], use_continuity=True, method="asymptotic"))   # the 2-sample normal approximation')
    elif test == 'median':
        c.append('stat, p, med, tab = stats.median_test(*groups, correction=False)')
        c.append(f'print(stat * ({N} - 1) / {N}, p)   # scipy\'s Pearson chi-square times (N-1)/N is the linear rank form')
    else:
        c.append(f'a = stats.norm.ppf(stats.rankdata(d[{J(y)}]) / (len(d) + 1)); m = pd.Series(a).groupby(d[{J(x)}].to_numpy()).agg(["count", "mean"])')
        c.append('print((len(a) - 1) * (m["count"] * (m["mean"] - a.mean())**2).sum() / ((a - a.mean())**2).sum())   # van der Waerden chi-square')
    out['code'] = '\n'.join(c)
    return out


@api('bivariate.oneway_ks')
def oneway_ks(table, y, x, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Kolmogorov-Smirnov Two-Sample Test (scipy.stats.ks_2samp): D =
    max |F1 - F2| and the one-sided D+ = max(F1 - F2), D- = max(F2 - F1),
    with JMP's KS = D sqrt(n1 n2)/n and KSa = KS sqrt(n)."""
    G = _OW(table, y, x, rows, weight, freq)
    if G.k != 2:
        return {'error': 'the Kolmogorov-Smirnov test needs exactly two levels of X'}
    a, b = G.samples()
    n1, n2 = len(a), len(b)
    two = stats.ks_2samp(a, b)
    gr = stats.ks_2samp(a, b, alternative='greater')
    ls = stats.ks_2samp(a, b, alternative='less')
    n = n1 + n2
    D = float(two.statistic)
    KS = D * math.sqrt(n1 * n2) / n
    grid = np.sort(np.concatenate([a, b]))
    F1 = np.searchsorted(np.sort(a), grid, side='right') / n1
    F2 = np.searchsorted(np.sort(b), grid, side='right') / n2
    Fp = (n1 * F1 + n2 * F2) / n
    j = int(np.argmax(np.abs(F1 - F2)))
    out = {'n1': n1, 'n2': n2, 'D': D, 'p': float(two.pvalue), 'D_plus': float(gr.statistic), 'p_plus': float(gr.pvalue), 'D_minus': float(ls.statistic),
           'p_minus': float(ls.pvalue), 'KS': KS, 'KSa': KS * math.sqrt(n),
           'levels': [{'index': 0, 'count': n1, 'edf': float(F1[j]), 'dev': float(F1[j] - Fp[j])}, {'index': 1, 'count': n2, 'edf': float(F2[j]), 'dev': float(F2[j] - Fp[j])}],
           'method': getattr(two, 'method', None), 'notes': ['Weight is not used here.'] if weight else []}
    c = _ow_code(G, table_name, where, ['from scipy import stats'])
    c.append(f'a, b = [g[{J(y)}].to_numpy() for _, g in d.groupby({J(x)}, observed=True)]')
    c.append('print(stats.ks_2samp(a, b), stats.ks_2samp(a, b, alternative="greater"), stats.ks_2samp(a, b, alternative="less"))')
    out['code'] = '\n'.join(c)
    return out


@api('bivariate.oneway_nonpar_mc')
def oneway_nonpar_mc(table, y, x, method='wilcoxon', control=None, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Nonparametric Multiple Comparisons: Wilcoxon Each Pair (no
    adjustment), Steel-Dwass All Pairs (p from the studentized range with
    infinite df), Steel With Control (p from the multivariate normal of the
    comparisons), Dunn All Pairs and Dunn With Control for joint ranks
    (Bonferroni adjusted with statsmodels' multipletests)."""
    from statsmodels.stats.multitest import multipletests
    if method not in ('wilcoxon', 'steel_dwass', 'steel_control', 'dunn_all', 'dunn_control'):
        return {'error': f'unknown method {method!r}'}
    G = _OW(table, y, x, rows, weight, freq)
    k = G.k
    if k < 2:
        return {'error': 'needs two levels of X'}
    c0 = G.levels.index(control) if control in G.levels else 0
    if method.endswith('_control'):
        i = np.delete(np.arange(k), c0)
        j = np.full(k - 1, c0)
    elif _too_many(k):
        return _too_many(k)
    else:
        i, j = np.triu_indices(k, 1)
    yv, code, _ = G.expanded()
    notes = ['Weight is not used by the rank comparisons.'] if weight else []
    out = {'method': method, 'k': k, 'control': c0, 'alpha': alpha, 'notes': notes}
    c = _ow_code(G, table_name, where, ['from scipy import stats'])
    if freq:
        c.append(_repeat_code(freq))
    c.append(f'groups = {{lv: g[{J(y)}].to_numpy() for lv, g in d.groupby({J(x)}, observed=True)}}')
    if method.startswith('dunn'):
        N = len(yv)
        r = stats.rankdata(yv, method='average')
        t = np.unique(yv, return_counts=True)[1].astype(float)
        s2 = N * (N + 1) / 12 - float(np.sum(t ** 3 - t)) / (12 * (N - 1))
        n = np.bincount(code, minlength=k).astype(float)
        rbar = np.bincount(code, weights=r, minlength=k) / n
        d, se = rbar[i] - rbar[j], np.sqrt(s2 * (1 / n[i] + 1 / n[j]))
        z = np.divide(d, se, out=np.zeros(len(d)), where=se > 0)
        raw = 2 * stats.norm.sf(np.abs(z))
        columns = {'i': i, 'j': j, 'diff': d, 'se': se, 'z': z, 'p': multipletests(raw, method='bonferroni')[1], 'p_raw': raw}
        notes.append('Dunn\'s test: the levels\' mean ranks in the joint ranking; the p-values are Bonferroni adjusted (statsmodels multipletests) over the comparisons shown.')
        c.append(f'r = stats.rankdata(d[{J(y)}]); rb = pd.Series(r).groupby(d[{J(x)}].to_numpy()).agg(["mean", "count"])')
        c.append('# z = (rb_i - rb_j) / sqrt(s2 (1/n_i + 1/n_j)), s2 = N(N+1)/12 - sum(t^3-t)/(12(N-1)); from statsmodels.stats.multitest import multipletests')
    else:
        R = multcomp.PairRanks(yv, code, k, control=c0 if method == 'steel_control' else None)
        d, se, z = R.wilcoxon(i, j, continuity=method == 'wilcoxon')
        hl, lower, upper = multcomp.hodges_lehmann(yv[np.lexsort((yv, code))], R.n, i, j, stats.norm.ppf(1 - alpha / 2))
        if method == 'wilcoxon':
            p = 2 * stats.norm.sf(np.abs(z))
            c.append('a, b = list(groups.values())[:2]; print(stats.mannwhitneyu(a, b, use_continuity=True, method="asymptotic"))   # one pair; repeat for each')
        elif method == 'steel_dwass':
            T = multcomp.Studentized(multcomp.range_tail(k))
            p = T.sf(np.abs(z) * math.sqrt(2))
            out['quantile'] = T.isf(alpha) / math.sqrt(2)
            notes.append('Steel-Dwass: each pair ranked on its own, Z without a continuity correction, p = P(Q > √2|Z|) for the studentized range of k levels with infinite degrees of freedom.')
            c.append(f'# each pair: z from the ranks of the two groups; p = stats.studentized_range.sf(np.sqrt(2) * abs(z), {k}, np.inf)')
        else:
            p = multcomp.Studentized(multcomp.control_tail(R.n[i], R.n[c0])).sf(np.abs(z))
            notes.append('Steel with control: each level ranked with the control, p from the multivariate normal of the comparisons (correlations √(n_i n_j/((n_i+n_0)(n_j+n_0)))), integrated over the part that they have in common.')
            c.append(f'from scipy import special; ctrl = groups.pop({_lvcode(G.levels[c0])}); n, n0 = np.array([len(g) for g in groups.values()], float), len(ctrl)')
            c += ['def score(a, b):   # Z of the rank sum of a, ranked together with b',
                  '    r = stats.rankdata(np.r_[a, b]); V = len(a) * len(b) * r.var(ddof=1) / len(r); return (r[:len(a)].sum() - len(a) * (len(r) + 1) / 2) / np.sqrt(V) if V > 0 else 0.0']
            c += _control_code('n', 'n0')
            c.append('z = np.array([score(g, ctrl) for g in groups.values()]); print(pd.DataFrame({"z": z, "p": known(np.abs(z))}, index=list(groups)))')
        columns = {'i': i, 'j': j, 'diff': d, 'se': se, 'z': z, 'hl': hl, 'lower': lower, 'upper': upper, 'p': p}
    out['pairs'] = _by_p(columns)
    out['code'] = '\n'.join(c)
    return out


@api('bivariate.oneway_unequal_var')
def oneway_unequal_var(table, y, x, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Unequal Variances: O'Brien[.5], Brown-Forsythe, Levene and Bartlett
    (scipy), the two-sided F test for two levels, and Welch's ANOVA
    (statsmodels anova_oneway, use_var='unequal')."""
    from statsmodels.stats.oneway import anova_oneway
    G = _OW(table, y, x, rows, weight, freq)
    if G.k < 2:
        return {'error': 'needs two levels of X'}
    smp = G.samples()
    if any(len(s) < 2 for s in smp):
        return {'error': 'every level needs two values'}
    lv = []
    for i, s in enumerate(smp):
        lv.append({'index': i, 'count': len(s), 'sd': float(np.std(s, ddof=1)), 'mad_mean': float(np.mean(np.abs(s - s.mean()))),
                   'mad_median': float(np.mean(np.abs(s - np.median(s))))})
    N = sum(len(s) for s in smp)
    k = G.k
    tests = []
    ob = stats.f_oneway(*stats.obrientransform(*smp)) if all(len(s) > 2 for s in smp) else None
    if ob is not None:
        tests.append({'test': 'O\'Brien[.5]', 'f': float(ob.statistic), 'dfn': k - 1, 'dfd': N - k, 'p': float(ob.pvalue)})
    bf = stats.levene(*smp, center='median')
    tests.append({'test': 'Brown-Forsythe', 'f': float(bf.statistic), 'dfn': k - 1, 'dfd': N - k, 'p': float(bf.pvalue)})
    le = stats.levene(*smp, center='mean')
    tests.append({'test': 'Levene', 'f': float(le.statistic), 'dfn': k - 1, 'dfd': N - k, 'p': float(le.pvalue)})
    ba = stats.bartlett(*smp)
    tests.append({'test': 'Bartlett', 'f': float(ba.statistic) / (k - 1), 'dfn': k - 1, 'dfd': None, 'p': float(ba.pvalue)})
    if k == 2:
        v = [np.var(s, ddof=1) for s in smp]
        big = int(np.argmax(v))
        F = v[big] / v[1 - big]
        dn, dd = len(smp[big]) - 1, len(smp[1 - big]) - 1
        tests.append({'test': 'F Test 2-sided', 'f': float(F), 'dfn': dn, 'dfd': dd, 'p': float(min(1.0, 2 * stats.f.sf(F, dn, dd)))})
    ye, ce, _ = G.expanded()
    wr = anova_oneway(ye, ce, use_var='unequal')
    welch = {'f': float(wr.statistic), 'dfn': float(wr.df_num), 'dfd': float(wr.df_denom), 'p': float(wr.pvalue)}
    if k == 2:
        welch['t'] = math.sqrt(welch['f'])
    out = {'levels': lv, 'tests': tests, 'welch': welch, 'notes': (['Weight is not used by these tests.'] if weight else []) +
           ['Bartlett\'s χ² is shown as F = χ²/(k−1) on (k−1, ∞) degrees of freedom, as JMP shows it; the p-value is the χ² test\'s.']}
    c = _ow_code(G, table_name, where, ['from scipy import stats', 'from statsmodels.stats.oneway import anova_oneway'])
    c.append(f'groups = [g[{J(y)}].to_numpy() for _, g in d.groupby({J(x)}, observed=True)]')
    c.append('print(stats.f_oneway(*stats.obrientransform(*groups)))   # O\'Brien[.5]')
    c.append('print(stats.levene(*groups, center="median"), stats.levene(*groups, center="mean"), stats.bartlett(*groups))   # Brown-Forsythe, Levene, Bartlett')
    c.append(f'print(anova_oneway(d[{J(y)}], d[{J(x)}], use_var="unequal"))   # Welch\'s ANOVA')
    out['code'] = '\n'.join(c)
    return out


@api('bivariate.oneway_equivalence')
def oneway_equivalence(table, y, x, delta=1.0, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Equivalence Test ▸ Means: for every pair, two one-sided t tests that
    the difference lies within ±delta, with the pair's pooled variance
    (what statsmodels' ttost_ind gives for two samples)."""
    G = _OW(table, y, x, rows, weight, freq)
    if G.k < 2:
        return {'error': 'needs two levels of X'}
    if not delta or delta <= 0:
        return {'error': 'the difference considered practically zero must be positive'}
    n, means, ss = G.moments()
    notes = ['Each pair uses its own pooled variance (statsmodels ttost_ind); with more than two levels JMP pools the error of all levels.'] + (['Weight is not used here.'] if weight else [])
    use = np.flatnonzero(n > 1)                           # a level of one value has no variance
    if len(use) < G.k:
        notes.append(_left_out(G, n < 2, 'has one value: it is not compared, as it has no variance', 'have one value: they are not compared, as they have no variance'))
    if _too_many(len(use)):
        return _too_many(len(use), 'Join levels first (Cols > Recode).')
    b, a = np.triu_indices(len(use), 1)
    i, j = use[a], use[b]                                 # the later level less the earlier
    df = n[i] + n[j] - 2
    d, se = means[i] - means[j], np.sqrt((ss[i] + ss[j]) / df * (1 / n[i] + 1 / n[j]))
    with np.errstate(divide='ignore', invalid='ignore'):
        above, below = (d + delta) / se, (d - delta) / se
    p_above, p_below, half = stats.t.sf(above, df), stats.t.cdf(below, df), stats.t.ppf(1 - alpha, df) * se
    out = {'delta': delta, 'alpha': alpha, 'notes': notes,
           'pairs': _by_p({'i': i, 'j': j, 'diff': d, 'se': se, 't_lower': above, 'p_lower': p_above, 't_upper': below, 'p_upper': p_below,
                           'p': np.maximum(p_above, p_below), 'df': df, 'lower': d - half, 'upper': d + half})}
    c = _ow_code(G, table_name, where, ['from statsmodels.stats.weightstats import ttost_ind'])
    if freq:
        c.append(_repeat_code(freq))
    c.append(f'g = [s[{J(y)}].to_numpy() for _, s in d.groupby({J(x)}, observed=True)]')
    c.append(f'print(ttost_ind(g[1], g[0], {-delta!r}, {delta!r}, usevar="pooled"))   # p, (t, p, df) lower, (t, p, df) upper')
    out['code'] = '\n'.join(c)
    return out


def _left_out(G, which, one, several):
    """A note on the levels that a comparison leaves out: their names, or of more than five their number."""
    at = np.flatnonzero(which)
    names = _level_names(G.table, G.names[1], [G.levels[v] for v in at[:5]], None)
    return f'{names[0]} {one}.' if len(at) == 1 else f'{", ".join(names) if len(at) <= 5 else f"{len(at)} of the {G.k} levels"} {several}.'


def _pairs_without(names, i, j, which, what):
    """Notes on the pairs i, j that have no test: each by the names of its
    levels, or of more than five their number."""
    of = np.flatnonzero(which)
    if len(of) > 5:
        return [f'For {len(of):,} of the {len(which):,} pairs {what}']
    return [f'{names[i[v]]} against {names[j[v]]}: {what}' for v in of]


@api('bivariate.oneway_power')
def oneway_power(table, y, x, alpha=0.05, sigma=None, delta=None, nobs=None, rows=None, weight=None, freq=None, where=None, table_name='data'):
    """Power: the power of the one-way F test (statsmodels
    FTestAnovaPower, effect size f = delta/sigma, noncentrality N f²) for
    the given alpha, sigma (default: the RMSE), delta (default: the
    standard deviation of the level effects, sqrt(sum n_i (mean_i -
    mean)^2 / N)) and numbers of observations; the least significant
    number and value."""
    from statsmodels.stats.power import FTestAnovaPower
    from scipy.optimize import brentq
    G = _OW(table, y, x, rows, weight, freq)
    if G.k < 2:
        return {'error': 'needs two levels of X'}
    cm = _OneWayFit(G)
    means = cm.params
    n = np.array([G.f[G.code == i].sum() for i in range(G.k)])
    N = float(n.sum())
    gm = float(np.sum(n * means) / N)
    if sigma is None:
        sigma = float(np.sqrt(cm.mse_resid))
    if delta is None:
        delta = float(np.sqrt(np.sum(n * (means - gm) ** 2) / N))
    k = G.k
    nlist = [float(v) for v in (nobs if nobs else [N])]
    alist = [float(a) for a in (alpha if isinstance(alpha, (list, tuple)) else [alpha])]
    pw = FTestAnovaPower()
    rows_out = []
    for a in alist:
        for nn in nlist:
            if nn <= k:
                continue
            p = float(pw.power(effect_size=delta / sigma, nobs=nn, alpha=a, k_groups=k)) if sigma > 0 else None
            rows_out.append({'alpha': a, 'sigma': sigma, 'delta': delta, 'n': nn, 'power': p})
    # least significant number: the N at which F = N delta^2/((k-1) sigma^2) reaches its critical value
    a0 = alist[0]
    lsn = None
    if delta > 0 and sigma > 0:
        fn = lambda nn: nn * delta ** 2 / ((k - 1) * sigma ** 2) - stats.f.ppf(1 - a0, k - 1, nn - k)
        try:
            lsn = float(brentq(fn, k + 1e-6, 1e9))
        except ValueError:
            lsn = None
    lsv = float(math.sqrt(stats.f.ppf(1 - a0, k - 1, N - k) * (k - 1) * sigma ** 2 / N)) if N > k else None
    n80 = None
    try:
        n80 = float(pw.solve_power(effect_size=delta / sigma, nobs=None, alpha=a0, power=0.8, k_groups=k)) if delta > 0 and sigma > 0 else None
    except Exception:
        n80 = None
    out = {'rows': rows_out, 'k': k, 'lsn': lsn, 'lsv': lsv, 'n80': n80, 'sigma': sigma, 'delta': delta, 'n': N}
    c = _ow_code(G, table_name, where, ['from statsmodels.stats.power import FTestAnovaPower'])
    c.append(f'print(FTestAnovaPower().power(effect_size={delta!r} / {sigma!r}, nobs={nlist[0]!r}, alpha={a0!r}, k_groups={k}))')
    out['code'] = '\n'.join(c)
    return out


def _anom_h(n, alpha, df=None):
    """The exact ANOM critical value: P(max_i |T_i| <= h) = 1 - alpha for
    the multivariate t (df None: normal) of (mean_i - mean)/(s sqrt((N -
    n_i)/(N n_i))), whose correlations are -sqrt(n_i n_j/((N - n_i)(N -
    n_j))). scipy's quasi-Monte Carlo integral does not take the singular
    matrix, so it gets the matrix plus 1e-8 on the diagonal. Of more than
    SIMULATED levels the integral is multcomp's."""
    from scipy.optimize import brentq
    n = np.asarray(n, float)
    N = n.sum()
    k = len(n)
    if k > SIMULATED:
        return multcomp.Studentized(multcomp.mean_tail(n)).isf(alpha, np.inf if df is None else df)
    lam = np.sqrt(n / (N - n))
    R = -np.outer(lam, lam)
    np.fill_diagonal(R, 1.0)
    R = R + 1e-8 * np.eye(k)
    d = np.sqrt(np.diag(R))
    R = R / np.outer(d, d)
    if df is None:
        f = lambda h: stats.multivariate_normal.cdf(np.full(k, h), cov=R, maxpts=40000 * k, lower_limit=np.full(k, -h), rng=np.random.default_rng(SEED)) - (1 - alpha)
        lo, hi = stats.norm.ppf(1 - alpha / 2) * 0.9, stats.norm.ppf(1 - alpha / (2 * k)) * 1.1
    else:
        mv = stats.multivariate_t(shape=R, df=df)
        f = lambda h: mv.cdf(np.full(k, h), lower_limit=np.full(k, -h), maxpts=40000, random_state=np.random.default_rng(SEED)) - (1 - alpha)
        lo, hi = stats.t.ppf(1 - alpha / 2, df) * 0.9, stats.t.ppf(1 - alpha / (2 * k), df) * 1.1
    return float(brentq(f, lo, hi, xtol=1e-5))


@api('bivariate.oneway_anom')
def oneway_anom(table, y, x, rows=None, weight=None, freq=None, alpha=0.05, labels=None, where=None, table_name='data'):
    """Analysis of Means: each level's mean against decision limits around
    the grand mean, mean ± h s sqrt((N - n_i)/(N n_i)), with the exact
    critical value h (see _anom_h)."""
    G = _OW(table, y, x, rows, weight, freq)
    if G.k < 2:
        return {'error': 'needs two levels of X'}
    n, means, ss = G.moments()
    N = n.sum()
    dfe = N - G.k
    if dfe <= 0:
        return {'error': 'no degrees of freedom for error'}
    gm = float(np.sum(n * means) / N)
    s = math.sqrt(ss.sum() / dfe)
    h = _anom_h(n, alpha, dfe)
    half = h * s * np.sqrt((N - n) / (N * n))
    lv = [{'index': i, 'n': v[0], 'mean': v[1], 'ldl': gm - v[2], 'udl': gm + v[2], 'out': abs(v[1] - gm) > v[2]} for i, v in enumerate(zip(n.tolist(), means.tolist(), half.tolist()))]
    out = {'levels': lv, 'grand_mean': gm, 'h': h, 'simulated': G.k <= SIMULATED, 's': s, 'df': dfe, 'alpha': alpha, 'notes': ['Weight is not used here.'] if weight else []}
    c = _ow_code(G, table_name, where, ['from scipy import stats'])
    if freq:
        c.append(_repeat_code(freq))
    c.append(f'g = d.groupby({J(x)}, observed=True)[{J(y)}]; n, m = g.count().to_numpy(float), g.mean().to_numpy(); N, k = n.sum(), len(n)')
    c.append('s = np.sqrt(np.nan_to_num(g.var().to_numpy()).dot(n - 1) / (N - k))   # the pooled standard deviation')
    if G.k <= SIMULATED:
        c.append('lam = np.sqrt(n / (N - n)); R = -np.outer(lam, lam); np.fill_diagonal(R, 1 + 1e-8)')
        c.append(f'mv = stats.multivariate_t(shape=R / (1 + 1e-8), df=N - k)   # then solve mv.cdf(h*ones, lower_limit=-h*ones) = {1 - alpha} for h')
        c.append(f'h = {h!r}')
    else:
        c += _anom_h_code(alpha, 'N - k', n)
    c.append('print(m.dot(n) / N - h * s * np.sqrt((N - n) / (N * n)), m.dot(n) / N + h * s * np.sqrt((N - n) / (N * n)))   # decision limits')
    out['code'] = '\n'.join(c)
    out['plot_code'] = _anom_plot(G.names[1], G.levels, _level_names(table, x, G.levels, labels), table, rows, where, table_name, alpha,
                                  _frame_code([y, x, weight, freq], weight, freq) + ([_repeat_code(freq)] if freq else []),
                                  [f'g = d.groupby({J(x)})[{J(y)}]; n, m = g.count().reindex(levels).to_numpy(float), g.mean().reindex(levels).to_numpy()   # Freq counted by repeating rows',
                                   'N, k = n.sum(), len(n)', 's = np.sqrt((np.nan_to_num(g.var().reindex(levels).to_numpy()) * (n - 1)).sum() / (N - k))   # the pooled standard deviation'],
                                  n, 'N - k', 'Mean', 'Analysis of Means')
    return out


def _anom_h_code(alpha, df, n):
    """The lines that find the exact ANOM critical value h, as _anom_h does for
    levels of n values (df: what the code calls them, None for infinite)."""
    if len(n) > SIMULATED:
        c = ['from scipy import special; from scipy.optimize import brentq'] if df is None else _STUDENTIZED_CODE
        c = c + _mean_code(multcomp.mean_tail(n).reach)
        if df is None:
            return c + [f'h = brentq(lambda v: known(np.array([v]))[0] - {alpha!r}, 0.1, 20, xtol=1e-12)   # P(max |Z| > h) = {alpha:g}']
        return c + [f'h = quantile(studentized(known), {alpha!r}, {df})   # P(max |T| > h) = {alpha:g}']
    c = ['lam = np.sqrt(n / (N - n)); R = -np.outer(lam, lam); np.fill_diagonal(R, 1.0)',
         'R = R + 1e-8 * np.eye(k); R = R / np.sqrt(np.outer(np.diag(R), np.diag(R)))   # the correlations of the ANOM statistics (made regular)']
    if df is None:
        c.append(f'cover = lambda h: stats.multivariate_normal.cdf(np.full(k, h), cov=R, maxpts=40000 * k, lower_limit=np.full(k, -h), rng=np.random.default_rng({SEED})) - {1 - alpha!r}')
        c.append(f'h = optimize.brentq(cover, stats.norm.ppf({1 - alpha / 2!r}) * 0.9, stats.norm.ppf(1 - {alpha!r} / (2 * k)) * 1.1, xtol=1e-5)   # P(max |T| <= h) = {1 - alpha:g}')
    else:
        c.append(f'mv = stats.multivariate_t(shape=R, df={df})')
        c.append(f'cover = lambda h: mv.cdf(np.full(k, h), lower_limit=np.full(k, -h), maxpts=40000, random_state=np.random.default_rng({SEED})) - {1 - alpha!r}')
        c.append(f'h = optimize.brentq(cover, stats.t.ppf({1 - alpha / 2!r}, {df}) * 0.9, stats.t.ppf(1 - {alpha!r} / (2 * k), {df}) * 1.1, xtol=1e-5)   # P(max |T| <= h) = {1 - alpha:g}')
    return c


def _anom_plot(x, levels, names, table, rows, where, table_name, alpha, frame, stats_lines, n, df, ylabel, title, proportion=False):
    """An Analysis of Means chart: each level's mean (or proportion) with the
    decision limits about the overall one."""
    c = _plot_head(table, rows, where, table_name, ['from scipy import stats, optimize']) + frame
    c.append(f'levels = [{", ".join(_lvcode(v) for v in levels)}]   # the levels of {x}, in the table\'s order')
    c += stats_lines
    c += _anom_h_code(alpha, None if proportion else df, n)
    if proportion:
        c += ['half = h * np.sqrt(pbar * (1 - pbar) * (N - n) / (N * n))', 'ldl, udl = np.maximum(0, pbar - half), np.minimum(1, pbar + half)', 'm, gm = p, pbar']
    else:
        c += ['gm = m.dot(n) / N; half = h * s * np.sqrt((N - n) / (N * n))', 'ldl, udl = gm - half, gm + half   # the decision limits']
    width = max(360, 120 + 60 * len(levels))
    c += [_figure(width, 280), 'i = np.arange(k)',
          f'ax.hlines(np.r_[ldl, udl], np.r_[i, i] - 0.5, np.r_[i, i] + 0.5, color="{RED}", linewidth=0.9)   # LDL and UDL',
          f'ax.axhline(gm, color="{GREY}", linewidth=0.7)',
          f'ax.plot(i, m, color="{GREY}", linewidth=0.7)',
          f'ax.scatter(i, m, s=40, color=np.where((m < ldl) | (m > udl), "{RED}", "{BASE}"), zorder=3)   # outside the limits in red',
          f'ax.set_xticks(i, {J(names)})', 'ax.set_xlim(-0.6, k - 0.4)']
    if proportion:
        c.append(f'ax.set_xlabel({J(x)})')
    c += [f'ax.set_ylabel({J(ylabel)})', f'ax.set_title({J(title)})', 'plt.show()']
    return '\n'.join(c)


@api('bivariate.oneway_densities')
def oneway_densities(table, y, x, rows=None, weight=None, freq=None, grid=160, alpha=0.05, mode='compare', labels=None, where=None, table_name='data'):
    """Densities: a Gaussian kernel density of Y in each level (scipy
    gaussian_kde, Scott's bandwidth) on a common grid, and the levels'
    shares of the rows."""
    G = _OW(table, y, x, rows, weight, freq)
    lo, hi = float(G.y.min()), float(G.y.max())
    pad = 0.1 * (hi - lo if hi > lo else 1)
    g = np.linspace(lo - pad, hi + pad, grid)
    dens = []
    for i in range(G.k):
        yi, fi = G.y[G.code == i], G.f[G.code == i]
        share = float(fi.sum() / G.N)
        if len(np.unique(yi)) < 2:
            dens.append({'index': i, 'share': share, 'density': None})
            continue
        kd = stats.gaussian_kde(yi, weights=fi)
        dens.append({'index': i, 'share': share, 'density': kd(g)})
    out = {'x': g, 'levels': dens}
    c = _ow_code(G, table_name, where, ['from scipy import stats'])
    c.append(f'for lv, s in d.groupby({J(x)}, observed=True)[{J(y)}]: print(lv, stats.gaussian_kde(s.to_numpy())(np.linspace(s.min(), s.max(), 5)))')
    out['code'] = '\n'.join(c)
    names = _level_names(table, x, G.levels, labels)
    p = _plot_head(table, rows, where, table_name, ['from scipy import stats']) + _frame_code([y, x, weight, freq], weight, freq)
    fw = f'd[{J(freq)}]' if freq else 'pd.Series(1.0, index=d.index)'
    by, title = (1, 'Proportion') if mode == 'proportion' else density_unit(table, y)
    per = f' * {by}' if by > 1 else ''
    p += [f'levels = [{", ".join(_lvcode(v) for v in G.levels)}]; names = {J(names)}   # the levels of {x}, in the table\'s order',
          f'lo, hi = d[{J(y)}].min(), d[{J(y)}].max(); pad = 0.1 * (hi - lo if hi > lo else 1)', f'g = np.linspace(lo - pad, hi + pad, {int(grid)})',
          f'f = {fw}   # Freq weighs the densities (Weight is not used)',
          f'colors = {J(PALETTE)}', 'curves = []   # each level\'s density (with two values or more), and its share of the rows',
          'for i, v in enumerate(levels):',
          f'    s = d[d[{J(x)}] == v]',
          f'    if s[{J(y)}].nunique() > 1:',
          f'        curves.append((i, f[s.index].sum() / f.sum(), stats.gaussian_kde(s[{J(y)}], weights=f[s.index])(g){per}))' + (f'   # {title[9:-1]}' if per else ''),
          _figure(480, 320)]
    if mode == 'compare':
        p += ['for i, share, dens in curves:', '    ax.plot(g, dens, color=colors[i % len(colors)], linewidth=1.2, label=names[i])']
    else:
        p += ['parts = np.array([share * dens for _, share, dens in curves])   # the densities weighted by the levels\' shares']
        if mode == 'proportion':
            p += ['tot = parts.sum(axis=0); parts = np.divide(parts, tot, out=np.zeros_like(parts), where=tot > 0)   # each level\'s share at each value']
        p += ['ax.stackplot(g, parts, colors=[colors[i % len(colors)] for i, _, _ in curves], labels=[names[i] for i, _, _ in curves], alpha=0.8)']
    p += ['ax.set_ylim(bottom=0)', f'ax.set_xlabel({J(y)})', f'ax.set_ylabel({J(title)})',
          'fig.legend(loc="outside lower center", ncols=4, frameon=False, fontsize=8)', 'ax.set_title("Densities")', 'plt.show()']
    out['plot_code'] = '\n'.join(p)
    return out


def _repeat_code(freq, frame='d'):
    """The line that counts Freq by repeating rows, for the code shown."""
    return f'{frame} = {frame}.loc[{frame}.index.repeat({frame}[{J(freq)}].round().astype(int))]   # Freq: each row counted that many times'


@api('bivariate.oneway_brunner')
def oneway_brunner(table, y, x, rows=None, weight=None, freq=None, alpha=0.05, tost=None, where=None, table_name='data'):
    """Nonparametric ▸ Brunner-Munzel: for each pair of levels (a later
    level against an earlier one) the probability of superiority p =
    P(Y_a > Y_b) + P(Y_a = Y_b)/2 from the ranks, its confidence interval
    and the Brunner-Munzel test of p = 1/2, which does not assume that the
    two distributions are the same under the null (the numbers of
    statsmodels' rank_compare_2indep, t with Welch-Satterthwaite type
    degrees of freedom). With tost = {low, upp} instead the equivalence test
    low < p < upp (tost_prob_superior), two one-sided tests."""
    from statsmodels.stats.multitest import multipletests
    G = _OW(table, y, x, rows, weight, freq)
    if G.k < 2:
        return {'error': 'the Brunner-Munzel test needs two levels of X'}
    low = upp = None
    if tost:
        low, upp = float(tost.get('low')), float(tost.get('upp'))
        if not (0 <= low < upp <= 1):
            return {'error': 'the equivalence bounds must satisfy 0 ≤ lower < upper ≤ 1'}
    yv, code, _ = G.expanded()
    n = np.bincount(code, minlength=G.k)
    notes = []
    use = np.flatnonzero(n > 1)
    if len(use) < G.k:
        notes.append(_left_out(G, n < 2, 'has one value: each level needs two', 'have one value: each level needs two'))
    if _too_many(len(use)):
        return _too_many(len(use), 'Join levels first (Cols > Recode).')
    # the later level of each pair against the earlier, among the levels that are used
    place = np.full(G.k, -1)
    place[use] = np.arange(len(use))
    keep = place[code] >= 0
    b, a = np.triu_indices(len(use), 1)
    i, j = use[a], use[b]
    columns = {}
    if len(a):
        R = multcomp.PairRanks(yv[keep], place[code[keep]], len(use), spread=True)
        prob, var, df = R.brunner(a, b)
        # a zero variance (the levels do not overlap, or every value is the
        # same) makes the statistic infinite: no test, no interval
        none = ~(var > 0)
        se, df = np.sqrt(np.where(none, np.nan, var)), np.where(none, np.nan, df)
        if tost:
            at = np.flatnonzero(~none)
            if len(at):
                i, j, prob, se, df = i[at], j[at], prob[at], se[at], df[at]
                above, below, half = (prob - low) / se, (prob - upp) / se, stats.t.ppf(1 - alpha, df) * se
                p_above, p_below = stats.t.sf(above, df), stats.t.cdf(below, df)
                columns = {'i': i, 'j': j, 'prob': prob, 'lower': prob - half, 'upper': prob + half, 't_lower': above, 'p_lower': p_above, 't_upper': below, 'p_upper': p_below,
                           'p': np.maximum(p_above, p_below), 'df': df}
        else:
            t, half = (prob - 0.5) / se, stats.t.ppf(1 - alpha / 2, df) * se
            p = 2 * stats.t.sf(np.abs(t), df)
            columns = {'i': i, 'j': j, 'n1': n[i], 'n2': n[j], 'prob': prob, 'somersd': 2 * prob - 1, 'se': np.where(none, 0.0, se), 'lower': prob - half, 'upper': prob + half,
                       'stat': t, 'df': df, 'p': p, 'p_greater': stats.t.sf(t, df), 'p_less': stats.t.cdf(t, df)}
            if (~none).sum() > 1:
                columns['p_holm'] = np.full(len(p), np.nan)
                columns['p_holm'][~none] = multipletests(p[~none], method='holm')[1]
        notes += _pairs_without(_level_names(table, x, G.levels, None), use[a], use[b], none,
                                'the rank variance is zero (the levels do not overlap, or every value is the same), so there is no Brunner-Munzel test or interval.')
    if weight:
        notes.append('Weight is not used by the rank statistics; Freq is counted by repeating rows.')
    pairs = _by_p(columns) if columns else []
    out = {'alpha': alpha, 'k': G.k, 'levels': G.levels, 'notes': notes, **({'tost': {'low': low, 'upp': upp, 'pairs': pairs}} if tost else {'pairs': pairs})}
    c = _ow_code(G, table_name, where, ['from statsmodels.stats.nonparametric import rank_compare_2indep'])
    if freq:
        c.append(_repeat_code(freq))
    c.append(f'g = {{lv: s.to_numpy() for lv, s in d.groupby({J(x)}, observed=True)[{J(y)}]}}')
    if len(a):
        a_, b_ = G.levels[use[a[0]]], G.levels[use[b[0]]]
        said = _level_names(table, x, [a_, b_], None)
        c.append(f'r = rank_compare_2indep(g[{_lvcode(a_)}], g[{_lvcode(b_)}])   # P({one_line(said[0])} > {one_line(said[1])}) + P(=)/2; the same for each pair')
        c.append(f'print(r.prob1, r.conf_int(alpha={alpha!r}), r.statistic, r.df, r.pvalue)   # estimate, interval, Brunner-Munzel t, DF, Prob>|t|')
        if tost:
            c.append(f'print(r.tost_prob_superior({low!r}, {upp!r}))   # the equivalence test: p, then the two one-sided tests')
    out['code'] = '\n'.join(c)
    return out


# Compare Rates: the methods statsmodels has for the test and the interval
RATE_TESTS = {'ratio': ['score', 'wald', 'score-log', 'wald-log', 'sqrt', 'exact-cond', 'cond-midp', 'etest-score', 'etest-wald'],
              'diff': ['score', 'wald', 'waldccv', 'etest-score', 'etest-wald']}
RATE_CIS = {'ratio': ['score', 'score-log', 'wald-log', 'waldcc', 'sqrtcc', 'mover', 'exact-cond'],
            'diff': ['score', 'wald', 'waldccv', 'mover']}
ETEST_MOST = 1000           # the E-tests sum over the counts there may be: with more events than this in a level the score test is as good


def _counts_check(yv):
    return bool(len(yv)) and bool(np.all(yv >= 0)) and bool(np.all(np.abs(yv - np.rint(yv)) < 1e-9))


@api('bivariate.oneway_rates')
def oneway_rates(table, y, x, exposure=None, compare='ratio', method='score', ci_method='score', control=None, rows=None,
                 weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Compare Rates: Y counts events, each row a unit observed for its
    Exposure (1 without one). Each level's rate is its total count over its
    total exposure, with the exact (Garwood) interval (confint_poisson).
    Each pair of levels, or each level against a control, is compared by
    the ratio or the difference of the rates (statsmodels
    test_poisson_2indep, confint_poisson_2indep), and all levels together
    by the likelihood-ratio test of a Poisson GLM with the log exposure as
    offset, whose fit is each level's rate."""
    from statsmodels.stats.multitest import multipletests
    from statsmodels.stats.rates import confint_poisson
    if compare not in RATE_TESTS:
        return {'error': f'unknown comparison {compare!r}'}
    if method not in RATE_TESTS[compare]:
        return {'error': f'the {method} test is not one statsmodels has for a rate {compare}'}
    if ci_method not in RATE_CIS[compare]:
        return {'error': f'the {ci_method} interval is not one statsmodels has for a rate {compare}'}
    if exposure and exposure in (y, x):
        return {'error': 'the exposure must be a column other than Y and X'}
    df = data.frame(table, [y, x, exposure, weight, freq], rows)
    df, w, f = _wf(df, table, weight, freq)
    yv = df[y].to_numpy(float)
    ev = df[exposure].to_numpy(float) if exposure else np.ones(len(df))
    ok = np.isfinite(yv) & np.isfinite(ev) & (ev > 0)
    notes = []
    if exposure and (~ok).sum():
        notes.append(f'{int((~ok).sum())} row(s) with an exposure that is not positive are left out.')
    df, yv, ev, f = df[ok], yv[ok], ev[ok], f[ok]
    if not _counts_check(yv):
        return {'error': 'Compare Rates needs counts in Y: whole numbers of zero or more'}
    try:
        reps = _reps(f) if freq else None
    except ValueError as e:
        return {'error': str(e)}
    fr = reps.astype(float) if reps is not None else np.ones(len(yv))
    xs = df[x]
    if not isinstance(xs.dtype, pd.CategoricalDtype):
        xs = pd.Series(pd.Categorical(xs), index=df.index)
    xs = xs.cat.remove_unused_categories()
    levels = list(xs.cat.categories)
    code = xs.cat.codes.to_numpy().astype(int)
    k = len(levels)
    if k < 2:
        return {'error': 'Compare Rates needs two levels of X'}
    C = np.bincount(code, weights=fr * yv, minlength=k)
    E = np.bincount(code, weights=fr * ev, minlength=k)
    Nu = np.bincount(code, weights=fr, minlength=k)
    low, high = confint_poisson(C, E, method='exact-c', alpha=alpha)
    lv_rows = [dict(zip(('index', 'n', 'count', 'exposure', 'rate', 'lower', 'upper'), v), level=lv) for lv, v in zip(levels, zip(range(k), *(v.tolist() for v in (Nu, C, E, C / E, low, high))))]
    ci_ = None
    if control is not None:
        for i, lv in enumerate(levels):
            if _lvtext(lv) == _lvtext(control):
                ci_ = i
    if ci_ is not None:
        i = np.delete(np.arange(k), ci_)
        j = np.full(k - 1, ci_)
    elif _too_many(k):
        return _too_many(k)
    else:
        j, i = np.triu_indices(k, 1)                        # the later level against the earlier
    # levels with the same count and exposure have the same comparisons: each two that are not alike once
    alike = np.unique(np.c_[C, E], axis=0, return_inverse=True)[1].ravel().astype(np.int64)      # (whole numbers are of 32 bits in the browser)
    _, once, back = np.unique(alike[i] * k + alike[j], return_index=True, return_inverse=True)
    c1, e1, c2, e2 = C[i[once]], E[i[once]], C[j[once]], E[j[once]]
    events, zero = c1 + c2 > 0, (c1 == 0) | (c2 == 0)
    logs = ('score-log', 'wald-log') if compare == 'ratio' else ()
    tested = events & ~(zero & (method in logs)) & ~((np.maximum(c1, c2) > ETEST_MOST) & method.startswith('etest'))
    limited = events & ~(zero & (ci_method in logs))
    test, limits = np.full((4, len(once)), np.nan), np.full((2, len(once)), np.nan)
    with np.errstate(divide='ignore', invalid='ignore'):
        if tested.any():
            test[:, tested] = multcomp.rate_test(c1[tested], e1[tested], c2[tested], e2[tested], method, compare)
        if limited.any():
            limits[:, limited] = multcomp.rate_interval(c1[limited], e1[limited], c2[limited], e2[limited], ci_method, compare, alpha)
        estimate = (c1 / e1) / (c2 / e2) if compare == 'ratio' else c1 / e1 - c2 / e2      # (the ratio infinite with no events in the second, missing with none in both)
    names = _level_names(table, x, levels, None)
    for which, what in ((~events, 'there are no events in either level, so no test and no interval of the ratio.' if compare == 'ratio' else 'there are no events in either level, so no test and no interval.'),
                        (events & zero & (method in logs), f'the {method} test takes the logs of both counts, and one level has no events.'),
                        (events & zero & (ci_method in logs), f'the {ci_method} interval takes the logs of both counts, and one level has no events.'),
                        (events & ~tested & method.startswith('etest'), f'there is no E-test, as a level has more than {ETEST_MOST:,} events: the score test is accurate there.')):
        notes += _pairs_without(names, i, j, which[back], what)
    columns = {'i': i, 'j': j, **{c: v[back] for c, v in zip(('estimate', 'lower', 'upper', 'stat', 'p', 'p_greater', 'p_less'), (estimate, *limits, *test))}}
    given = np.isfinite(columns['p'])
    if given.sum() > 1:
        columns['p_holm'] = np.full(len(i), np.nan)
        columns['p_holm'][given] = multipletests(columns['p'][given], method='holm')[1]
    # every level together: the Poisson GLM of the rows with the log exposure as
    # offset, a rate for each level against one for all. Its fit is the rates
    # themselves, so its likelihood ratio and Pearson's chi-square are sums.
    lr = None
    if C.sum() > 0:
        with np.errstate(divide='ignore', invalid='ignore'):
            stat = max(0.0, float(2 * np.sum(np.where(C > 0, C * np.log(C / (E * (C.sum() / E.sum()))), 0.0))))
            mu = ev * (C / E)[code]
            pearson = float(np.sum(np.where(mu > 0, fr * (yv - mu) ** 2 / mu, 0.0)))
        dfr = float(fr.sum() - k)
        lr = {'chisq': stat, 'df': k - 1, 'p': float(stats.chi2.sf(stat, k - 1)), 'dispersion': pearson / dfr if dfr > 0 else None, 'df_resid': dfr}
        if np.any(C == 0):
            notes.append('A level has no events: its GLM estimate would be minus infinity, and the likelihood ratio is its limit.')
    if lr and lr['dispersion'] is not None and lr['dispersion'] > 1.5:
        notes.append(f'The Pearson χ²/DF of the Poisson model is {lr["dispersion"]:.3g}: the counts vary more than a Poisson allows, and these tests treat the evidence as stronger than it is. A negative binomial model (Count Regression) allows for it.')
    if weight:
        notes.append('Weight is not used; Freq is counted as that many units.')
    out = {'levels': lv_rows, 'pairs': _by_p(columns), 'lr': lr, 'compare': compare, 'method': method, 'ci_method': ci_method, 'control': ci_, 'k': k,
           'alpha': alpha, 'exposure': exposure, 'level_values': levels, 'notes': notes}
    # the code: totals per level, the pair tests, the GLM
    c = _head(table_name, where, ['from statsmodels.stats.rates import test_poisson_2indep, confint_poisson_2indep'], table=table, rows=rows)
    c.append(f'd = df[[{", ".join(J(v) for v in (y, x, exposure, freq) if v)}]].dropna()')
    if exposure:
        c.append(f'd = d[d[{J(exposure)}] > 0]')
    fw = f'd[{J(freq)}]' if freq else '1'
    ex = f'd[{J(exposure)}]' if exposure else '1'
    c.append(f'd = d.assign(_count=d[{J(y)}] * {fw}, _exposure={ex} * {fw})')
    c.append(f't = d.groupby({J(x)}, observed=True)[["_count", "_exposure"]].sum(); print(t.assign(rate=t._count / t._exposure))   # each level\'s total count, exposure and rate')
    both = (tested & limited)[back]
    first = int(np.argmax(both if both.any() else events[back]))             # a pair that has the test and the interval, if one does
    a_, b_ = levels[i[first]], levels[j[first]]
    c.append(f'c1, e1 = t.loc[{_lvcode(a_)}]; c2, e2 = t.loc[{_lvcode(b_)}]   # {one_line(" against ".join(_level_names(table, x, [a_, b_], None)))}; the same for each pair')
    if tested[back[first]]:
        c.append(f'print(test_poisson_2indep(c1, e1, c2, e2, method={J(method)}, compare={J(compare)}))')
    if not limited[back[first]]:
        pass
    elif (compare, ci_method) == ('ratio', 'score'):
        c.append(f'from scipy import stats; z = stats.norm.isf({alpha / 2!r}); n = c1 + c2; b = 2 * c1 * c2 + z**2 * n + z * np.sqrt(n * (4 * c1 * c2 + z**2 * n))')
        c.append('print(2 * c1**2 / b * e2 / e1, b / (2 * c2**2) * e2 / e1 if c2 else np.inf)   # the score interval: the ratios at which the score test\'s statistic is z and -z')
    elif (compare, ci_method) == ('diff', 'score'):
        c.append(f'from scipy.optimize import brentq; dif = c1 / e1 - c2 / e2; w = 20 * np.sqrt(c1 / e1**2 + c2 / e2**2) + 100 / min(e1, e2); gap = lambda v: test_poisson_2indep(c1, e1, c2, e2, value=v, method="score", compare="diff").pvalue - {alpha!r}')
        c.append(f'print(brentq(gap, dif - w, dif, xtol=1e-15 * w), brentq(gap, dif, dif + w, xtol=1e-15 * w))   # the score interval: the differences at which the score test\'s p-value is {alpha:g}')
    elif ci_method == 'score-log':
        c.append(f'from scipy import stats; from scipy.optimize import brentq; a, b = np.log(c1 / c2), 2 * stats.norm.isf({alpha / 2!r}) / np.sqrt(c1 + c2); m = 2 * np.arcsinh(2 / b)')
        c.append('near = lambda a: brentq(lambda u: u - a - b * np.cosh(u / 2), a, m, xtol=1e-14) if m > a and m - a >= b * np.cosh(m / 2) else np.inf')
        c.append(f'print(np.exp(-near(-a)) * e2 / e1, np.exp(near(a)) * e2 / e1)   # the score interval of the log ratio: the nearest ratios at which its test\'s p-value is {alpha:g}')
    elif ci_method == 'exact-cond':
        c.append('from statsmodels.stats.proportion import proportion_confint')
        c.append(f'pl, pu = proportion_confint(c1, c1 + c2, alpha={alpha!r}, method="beta"); print(pl / (1 - pl) * e2 / e1, pu / (1 - pu) * e2 / e1 if pu < 1 else np.inf)   # exact conditional interval of the ratio')
    else:
        none = "   # nan: no upper limit, as the second level has no events" if (compare, ci_method) == ('ratio', 'mover') and C[j[first]] == 0 else ''
        c.append(f'print(confint_poisson_2indep(c1, e1, c2, e2, method={J(ci_method)}, compare={J(compare)}, alpha={alpha!r})){none}')
    glm_kw = f'family=sm.families.Poisson(){", exposure=d[" + J(exposure) + "]" if exposure else ""}{", freq_weights=d[" + J(freq) + "]" if freq else ""}'
    c.append(f'full = smf.glm({J(_q(y) + " ~ C(" + _q(x) + ")")}, d, {glm_kw}).fit()')
    c.append(f'null = smf.glm({J(_q(y) + " ~ 1")}, d, {glm_kw}).fit()')
    c.append('print(2 * (full.llf - null.llf), full.pearson_chi2 / full.df_resid)   # the likelihood-ratio chi-square (k - 1 DF), the dispersion')
    out['code'] = '\n'.join(c)
    return out


# ---- Logistic -----------------------------------------------------------------

def _expit(v):
    return 1 / (1 + np.exp(-v))


def _logit_frame(table, y, x, rows, weight, freq):
    df = data.frame(table, [y, x, weight, freq], rows)
    df, w, f = _wf(df, table, weight, freq)
    ys = df[y]
    if not isinstance(ys.dtype, pd.CategoricalDtype):
        raise ValueError(f'{y} is not ordinal or nominal')
    xv = df[x].to_numpy(float)
    ok = np.isfinite(xv)
    df, w, f, xv = df[ok], w[ok], f[ok], xv[ok]
    ys = df[y].cat.remove_unused_categories()
    return df, ys, xv, w, f


def _probs(model, xv):
    """The probability of each level at xv from the model description the
    page also gets: binary {coef: [a, b]} for the log odds of the first
    level; nominal {coef: [[a_j, b_j]]} against the last level; ordinal
    {alpha: [a_j], beta} for logit P(Y <= level j) = a_j + beta x."""
    xv = np.asarray(xv, float)
    if model['kind'] == 'binary':
        a, b = model['coef']
        p0 = _expit(a + b * xv)
        return np.column_stack([p0, 1 - p0])
    if model['kind'] == 'nominal':
        eta = np.column_stack([a + b * xv for a, b in model['coef']] + [np.zeros_like(xv)])
        eta -= eta.max(axis=1, keepdims=True)
        e = np.exp(eta)
        return e / e.sum(axis=1, keepdims=True)
    cum = np.column_stack([_expit(a + model['beta'] * xv) for a in model['alpha']] + [np.ones_like(xv)])
    return np.diff(np.column_stack([np.zeros_like(xv), cum]), axis=1)


def _needs_own_units(v):
    """Whether statsmodels' logistic fits lose digits with the regressor v as
    it is: their search adds 1e-10 to the Hessian's diagonal, which tells
    where v lies far from zero beside its spread or is very small."""
    m, s = float(np.mean(v)), float(np.std(v))
    return bool(s > 0 and (abs(m) > 1000 * s or not 1e-3 <= s <= 1e8))


def _logistic_fit(table, y, x, rows, weight, freq, target):
    """Fit the logistic model JMP would: binary (Logit, or GLM Binomial
    with frequency weights when weighted), nominal (MNLogit, the last level
    the reference) or ordinal (OrderedModel, cumulative logit). The search is
    in z = (X - centre) / scale; params, cov and lines (the linear
    predictors, (intercept, slope)) are in X's units, a date counted in days,
    and model, the description that _probs and the page read, in the table's
    own numbers."""
    import statsmodels.api as sm
    df, ys, xv, w, f = _logit_frame(table, y, x, rows, weight, freq)
    levels = list(ys.cat.categories)
    k = len(levels)
    if k < 2:
        raise ValueError(f'{y} has one level in these rows')
    code = ys.cat.codes.to_numpy().astype(int)
    wf = w * f
    notes = []
    fit = {'levels': levels, 'k': k, 'code': code, 'x': xv, 'wf': wf, 'rows': df.index.to_numpy(), 'notes': notes, 'N': float(wf.sum())}
    unit = unit_of(table, x)
    xu = xv / unit
    c0, s0 = float(np.mean(xu)), float(np.std(xu))
    if not s0 > 0:
        c0, s0 = 0.0, 1.0
    T = np.array([[1.0, -c0 / s0], [0.0, 1 / s0]])        # from the parameters on z to those on X
    scale_x = float(np.sqrt(np.mean(xu ** 2)))
    fit.update({'unit': unit, 'centre': c0, 'scale': s0, 'own': _needs_own_units(xu)})
    X = sm.add_constant((xu - c0) / s0, has_constant='add')
    if k == 2:
        t = 0
        if target is not None:
            for i, lv in enumerate(levels):
                if _lvtext(lv) == _lvtext(target):
                    t = i
        yb = (code == t).astype(float)
        if weight or freq:
            res = sm.GLM(yb, X, family=sm.families.Binomial(), freq_weights=wf).fit()
            llnull = float(res.llnull)
        else:
            res = sm.Logit(yb, X).fit(disp=0)
            llnull = float(res.llnull)
        bz, Vz = np.asarray(res.params, float), np.asarray(res.cov_params(), float)
        b, cov = T @ bz, T @ Vz @ T.T
        fit.update({'kind': 'binary', 'target': t, 'llf': float(res.llf), 'llnull': llnull, 'nparm': 2, 'df': 1,
                    'params': [{'term': 'Intercept', 'estimate': b[0], 'se': math.sqrt(cov[0, 0]), 'group': t}, {'term': x, 'estimate': b[1], 'se': math.sqrt(cov[1, 1]), 'group': t}],
                    'cov': cov, 'lines': [(float(b[0]), float(b[1]))], 'z': (bz, Vz)})
        s = 1.0 if t == 0 else -1.0
        fit['model'] = {'kind': 'binary', 'coef': [s * b[0], s * b[1] / unit]}

        def ll(v):   # by log-sigmoids: finite where separation makes the probabilities 0 and 1
            eta = X @ np.asarray(v, dtype=float)
            return float(-np.sum(wf * (yb * np.logaddexp(0.0, -eta) + (1 - yb) * np.logaddexp(0.0, eta))))
        fit['unstable'] = _unstable_list(ll, bz, Vz, [1.0, scale_x], T)
        return fit
    if weight:
        notes.append(f'statsmodels\' {"OrderedModel" if ys.cat.ordered else "MNLogit"} takes no weights: Weight is not used here.')
    reps = _reps(f) if freq else None
    if reps is not None:
        xe, ce = np.repeat(xu, reps), np.repeat(code, reps)
    else:
        xe, ce = xu, code
    if ys.cat.ordered:
        endog = pd.Series(pd.Categorical.from_codes(ce, categories=list(range(k)), ordered=True))
        res = models.OrderedFit(endog, xe[:, None])
        p = np.asarray(res.params, float)
        cov = np.asarray(res.cov_params(), float)
        th = res.transform_threshold_params(p)[1:-1]
        # d theta_j / d (theta_0, u_1, ..., u_j): 1, exp(u_1), ..., exp(u_j)
        Jm = np.zeros((k - 1, k))
        Jm[:, 0] = 0.0
        for j in range(k - 1):
            Jm[j, 1] = 1.0
            for m in range(1, j + 1):
                Jm[j, 1 + m] = math.exp(p[1 + m])
        # the page's parameters: [alpha_1..alpha_{k-1}, beta], beta = -beta_statsmodels
        Jfull = np.zeros((k, k))
        Jfull[:k - 1, :] = Jm
        Jfull[k - 1, 0] = -1.0
        cv = Jfull @ cov @ Jfull.T
        names = _level_names(table, y, levels, None)
        params = [{'term': f'Intercept[{names[j]}]', 'estimate': float(th[j]), 'se': math.sqrt(cv[j, j]), 'group': None} for j in range(k - 1)]
        params.append({'term': x, 'estimate': float(-p[0]), 'se': math.sqrt(cv[k - 1, k - 1]), 'group': None})
        fit.update({'kind': 'ordinal', 'llf': float(res.llf), 'llnull': float(res.llnull), 'nparm': k, 'df': 1, 'params': params, 'cov': cv,
                    'lines': [(0.0, float(-p[0]))], 'model': {'kind': 'ordinal', 'alpha': [float(v) for v in th], 'beta': float(-p[0]) / unit}})
        llz, pz, Vz, Tz = res.own
        un = _unstable_list(llz, pz, Vz, [scale_x] + [1.0] * (len(p) - 1), Tz)
        # OrderedModel's vector: the slope, the first threshold, the log increments; Intercept[j] rests on the first j + 1 of them
        fit['unstable'] = [any(un[1:j + 2]) for j in range(k - 1)] + [un[0]] if un else None
        return fit
    # nominal: statsmodels' reference is its first category, so the last level goes first
    ce2 = (ce + 1) % k
    res = sm.MNLogit(ce2, sm.add_constant((xe - c0) / s0, has_constant='add')).fit(disp=0, maxiter=200)
    Pz, Vz, Tk = np.asarray(res.params, float), np.asarray(res.cov_params(), float), np.kron(np.eye(k - 1), T)
    P = T @ Pz                              # (2, k-1): column m is level m against the last
    cov = Tk @ Vz @ Tk.T
    params = []
    coef = []
    for m in range(k - 1):
        coef.append((float(P[0, m]), float(P[1, m])))
        params.append({'term': 'Intercept', 'estimate': float(P[0, m]), 'se': math.sqrt(cov[2 * m, 2 * m]), 'group': m})
        params.append({'term': x, 'estimate': float(P[1, m]), 'se': math.sqrt(cov[2 * m + 1, 2 * m + 1]), 'group': m})
    fit.update({'kind': 'nominal', 'llf': float(res.llf), 'llnull': float(res.llnull), 'nparm': 2 * (k - 1), 'df': k - 1, 'params': params, 'cov': cov,
                'lines': coef, 'model': {'kind': 'nominal', 'coef': [[a, b / unit] for a, b in coef]}})
    # MNLogit's covariance is column by column: (Intercept, x) of each level, the order of params above
    fit['unstable'] = _unstable_list(lambda v: res.model.loglike(np.asarray(v, dtype=float).reshape(Pz.shape, order='F')), Pz.ravel(order='F'), Vz,
                                     [1.0, scale_x] * (k - 1), Tk)
    return fit


def _unstable_list(ll, b, cov, scales=None, to=None):
    """models.unstable_params as a list of booleans, or None when it cannot be judged."""
    try:
        return [bool(v) for v in models.unstable_params(ll, b, cov, scales=scales, to=to)]
    except Exception:
        return None


def _roc(score, pos, w):
    """The ROC curve of a score for positives `pos` (weights w): the
    thresholds from high to low; ties move together, as the Mann-Whitney
    AUC counts them."""
    order = np.argsort(-score, kind='stable')
    s, p, ww = score[order], pos[order], w[order]
    tp = np.cumsum(ww * p)
    fp = np.cumsum(ww * (1 - p))
    last = np.r_[np.nonzero(np.diff(s))[0], len(s) - 1]
    TP = np.r_[0, tp[last]]
    FP = np.r_[0, fp[last]]
    P, Nn = TP[-1], FP[-1]
    if P <= 0 or Nn <= 0:
        return None
    tpr, fpr = TP / P, FP / Nn
    auc = float(np.trapezoid(tpr, fpr)) if hasattr(np, 'trapezoid') else float(np.trapz(tpr, fpr))
    keep = _thin(len(tpr), 400)
    return {'fpr': fpr[keep], 'tpr': tpr[keep], 'auc': auc, 'cut': np.r_[np.inf, s[last]][keep]}


def _lift(score, pos, w):
    order = np.argsort(-score, kind='stable')
    p, ww = pos[order], w[order]
    cw = np.cumsum(ww)
    rate = np.sum(ww * p) / cw[-1]
    if rate <= 0:
        return None
    lift = (np.cumsum(ww * p) / cw) / rate
    portion = cw / cw[-1]
    keep = _thin(len(lift), 300)
    return {'portion': portion[keep], 'lift': lift[keep]}


@api('bivariate.logistic')
def logistic(table, y, x, rows=None, weight=None, freq=None, alpha=0.05, target=None, where=None, table_name='data'):
    """Logistic: the Whole Model Test (likelihood ratio chi-square, the
    -LogLikelihoods, RSquare (U), AICc, BIC), Fit Details, Parameter
    Estimates with Wald chi-squares, unit and range Odds Ratios (the unit of
    a date is a day), the confusion matrix, ROC and lift curves."""
    fit = _logistic_fit(table, y, x, rows, weight, freq, target)
    k, levels, code, xv, wf = fit['k'], fit['levels'], fit['code'], fit['x'], fit['wf']
    N = fit['N']
    llf, lln = fit['llf'], fit['llnull']
    chi = 2 * (llf - lln)
    p = fit['nparm']
    P = _probs(fit['model'], xv)
    pa = P[np.arange(len(code)), code]
    pred = np.argmax(P, axis=1)
    z = stats.norm.ppf(1 - alpha / 2)
    est = []
    un = fit.get('unstable') or [False] * len(fit['params'])
    for q, u in zip(fit['params'], un):
        e, se = q['estimate'], q['se']
        est.append({'term': q['term'], 'estimate': e, 'se': se, 'chisq': (e / se) ** 2 if se > 0 else None, 'p': float(stats.chi2.sf((e / se) ** 2, 1)) if se > 0 else None,
                    'lower': e - z * se, 'upper': e + z * se, 'group': q['group'], 'unstable': 'Unstable' if u else ''})
    rng_x = float(xv.max() - xv.min())
    rng_u = rng_x / fit['unit']
    odds = []
    for q in est:
        if q['term'] != x:
            continue
        b, se = q['estimate'], q['se']
        xp = lambda v: math.exp(v) if v < 709.0 else float('inf')   # an unstable (separated) slope's odds ratio overflows
        odds.append({'group': q['group'], 'unit': xp(b), 'unit_lower': xp(b - z * se), 'unit_upper': xp(b + z * se),
                     'range': xp(b * rng_u), 'range_lower': xp((b - z * se) * rng_u), 'range_upper': xp((b + z * se) * rng_u), 'range_width': rng_x})
    conf = np.zeros((k, k))
    np.add.at(conf, (code, pred), wf)
    whole = [
        {'model': 'Difference', 'nll': llf - lln, 'df': fit['df'], 'chisq': chi, 'p': float(stats.chi2.sf(chi, fit['df']))},
        {'model': 'Full', 'nll': -llf, 'df': None, 'chisq': None, 'p': None},
        {'model': 'Reduced', 'nll': -lln, 'df': None, 'chisq': None, 'p': None},
    ]
    aicc = -2 * llf + 2 * p + (2 * p * (p + 1) / (N - p - 1) if N - p - 1 > 0 else float('nan'))
    bic = -2 * llf + p * math.log(N)
    gen = (1 - math.exp(2 * (lln - llf) / N)) / (1 - math.exp(2 * lln / N)) if lln < 0 else None
    details = [
        {'measure': 'Entropy RSquare', 'value': 1 - llf / lln if lln else None},
        {'measure': 'Generalized RSquare', 'value': gen},
        {'measure': 'Mean -Log p', 'value': -llf / N},
        {'measure': 'RMSE', 'value': math.sqrt(float(np.sum(wf * (1 - pa) ** 2)) / N)},
        {'measure': 'Mean Abs Dev', 'value': float(np.sum(wf * np.abs(1 - pa))) / N},
        {'measure': 'Misclassification Rate', 'value': float(np.sum(wf * (pred != code))) / N},
        {'measure': 'N', 'value': N},
    ]
    roc, lift = [], []
    targets = [fit['target']] if k == 2 else list(range(k))
    for j in targets:
        r = _roc(P[:, j], (code == j).astype(float), wf)
        if r:
            r['level'] = j
            roc.append(r)
        lf = _lift(P[:, j], (code == j).astype(float), wf)
        if lf:
            lf['level'] = j
            lift.append(lf)
    if any(e['unstable'] for e in est):
        fit['notes'].insert(0, f'Unstable estimates: the levels of {y} are separated along {x} (every row beyond some value of {x} has the '
                               'same level, or a level is sparse), so the likelihood keeps rising as the marked estimates move away from zero '
                               'and the fit stops somewhere on the way. Their values, standard errors and tests mean little.')
    out = {'kind': fit['kind'], 'levels': levels, 'k': k, 'target': fit.get('target'), 'n': N, 'whole': whole, 'rsquare_u': 1 - llf / lln if lln else None,
           'unstable': any(e['unstable'] for e in est),
           'aicc': aicc, 'bic': bic, 'details': details, 'estimates': est, 'odds': odds, 'confusion': conf, 'roc': roc, 'lift': lift,
           'model': fit['model'], 'x_range': [float(xv.min()), float(xv.max())], 'notes': fit['notes'], 'alpha': alpha}
    g = _grid(float(xv.min()), float(xv.max()), 200)
    Pg = _probs(fit['model'], g)
    out['curve'] = {'x': g, 'cum': np.cumsum(Pg, axis=1)[:, :-1].T}
    c = _head(table_name, where, table=table, rows=rows)
    c.append(f'd = df[[{J(x)}, {J(y)}{", " + J(weight) if weight else ""}{", " + J(freq) if freq else ""}]].dropna()')
    lv = _level_names(table, y, levels, None)
    we = _wexpr(weight, freq)
    zc = _logistic_x_code(fit)
    lc = lambda order: f'[{", ".join(_lvcode(levels[i]) for i in order)}]'
    if fit['own'] and fit['kind'] != 'ordinal':
        c.append(f'm, s = {fit["centre"]!r}, {fit["scale"]!r}   # X about its mean in units of its SD, for the search loses digits with an X this far from zero or this small')
        zc = lambda expr: f'({_x_code(expr, fit["unit"])} - m) / s'
        c.append('T = np.array([[1, -m / s], [0, 1 / s]])   # from the estimates on that scale to those of the report')
    if fit['kind'] == 'binary':
        tl = lv[fit['target']]
        c.append(f'd["_y"] = (d[{J(y)}] == {_lvcode(levels[fit["target"]])}).astype(int)   # log odds of {one_line(tl)} against {one_line(lv[1 - fit["target"]])}')
        rhs = _q(x) if zc('v') == 'v' else f'I({zc(_q(x))})'
        c.append(f'res = smf.glm({J("_y ~ " + rhs)}, d, family=sm.families.Binomial(), freq_weights={we}).fit()' if we else f'res = smf.logit({J("_y ~ " + rhs)}, d).fit()')
        if fit['own']:
            c += ['b, V = T @ np.asarray(res.params), T @ np.asarray(res.cov_params()) @ T.T',
                  f'print(pd.DataFrame({{"Estimate": b, "Std Error": np.sqrt(np.diag(V))}}, ["Intercept", {J(x)}]), res.llf, res.llnull)']
        else:
            c.append('print(res.summary(), res.llf, res.llnull)')
    else:
        if freq:
            c.append(f'd = d.loc[d.index.repeat(d[{J(freq)}].round().astype(int))]   # Freq: each row counted that many times')
        if fit['kind'] == 'nominal':
            c.append(f'yc = pd.Categorical(d[{J(y)}], categories={lc([k - 1] + list(range(k - 1)))}).codes   # the last level first: statsmodels\' reference')
            c.append(f'res = sm.MNLogit(yc, sm.add_constant({zc("d[" + J(x) + "]")})).fit()   # log odds of each level against {one_line(lv[-1])}')
            if fit['own']:
                c += [f'K = np.kron(np.eye({k - 1}), T); V = K @ np.asarray(res.cov_params()) @ K.T',
                      f'print(pd.DataFrame({{"Estimate": (T @ np.asarray(res.params)).ravel(order="F"), "Std Error": np.sqrt(np.diag(V))}}, ["Intercept", {J(x)}] * {k - 1}), res.llf, res.llnull)']
            else:
                c.append('print(res.summary())')
        else:
            c.append('from statsmodels.miscmodels.ordinal_model import OrderedModel')
            c += models.ORDERED_CODE
            c.append(f'yc = pd.Series(pd.Categorical(d[{J(y)}], categories={lc(range(k))}, ordered=True))')
            c.append(f'b, V, cuts, res = ordered_fit(yc, {_x_code("d[[" + J(x) + "]]", fit["unit"])}, "logit")')
            c.append('print(b[0], np.sqrt(V[0, 0]), cuts, res.llf, res.llnull)   # P(Y <= j) = F(cuts_j - b x): the report has the cuts and -b')
    out['code'] = '\n'.join(c)
    # Lack of Fit (JMP's): the fitted curve against the saturated model, the levels' shares at each distinct X
    # the counts the fit's likelihood uses (MNLogit and OrderedModel: Freq, not Weight)
    lw = wf if fit['kind'] == 'binary' else (_freq_of(table, freq, fit['rows']) if freq else np.ones(len(code)))
    lof = models.logistic_lack_of_fit(xv, code, lw, k, llf, fit['df'])
    if lof is not None:
        lc = _head(table_name, where, ['from scipy import stats'], table=table, rows=rows) + _frame_code([x, y, weight, freq], weight, freq) + \
            _logistic_probs_code(fit, table, y, x, weight, freq)
        wexpr = _wexpr(weight, freq) if fit['kind'] == 'binary' else (f'd[{J(freq)}]' if freq else None)
        note = '' if fit['kind'] == 'binary' else '; res.llf is of the rows repeated by Freq, as the fit'
        lof['code'] = '\n'.join(lc + models.LOGISTIC_LOF_CODE + [
            f'print(lack_of_fit(d[{J(x)}].to_numpy(), j, {"(" + wexpr + ").to_numpy(float)" if wexpr else "np.ones(len(d))"}, len(levels), res.llf, {fit["df"]}))   # the patterns: the distinct values of {x}{note}'])
    out['lack_of_fit'] = lof
    out.update(_logistic_plots(fit, table, y, x, rows, weight, freq, where, table_name))
    if fit['kind'] == 'binary':
        out['threshold'] = _logistic_threshold(fit, P, table, y, x, rows, weight, freq, where, table_name)
    return out


def _logistic_threshold(fit, P, table, y, x, rows, weight, freq, where, table_name):
    """The Decision Threshold of a two-level fit (predictive.threshold, WP3's
    report): each row's level and fitted probabilities, its Weight x Freq,
    one Training set; the code under it fits the model as the report's code
    does. The target level is the fit's (the first level unless Target Level
    says otherwise), as JMP has it."""
    from . import predictive
    we = _wexpr(weight, freq)
    head = _plot_head(table, rows, where, table_name) + _frame_code([x, y, weight, freq], weight, freq) + \
        _logistic_probs_code(fit, table, y, x, weight, freq) + [
            f'y, fitted, sets = j, probs(d[{J(x)}]), np.zeros(len(d), dtype=int)   # each row\'s level, its probabilities of both levels, one Training set',
            f'w = ({we}).to_numpy(float)' if we else 'w = None   # every row counts once']
    th = predictive.threshold(fit['code'], P, _level_names(table, y, fit['levels'], None), None, fit['wf'] if (weight or freq) else None, fit['rows'],
                              head='\n'.join(head), values=fit['levels'])
    th['target'] = int(fit['target'])
    return th


def _logistic_x_code(fit):
    """X as the code's fits take it: as it is, a date in days, and in units of
    its own where statsmodels' search needs them."""
    def text(expr):
        s = _x_code(expr, fit['unit'])
        return f'({s} - {fit["centre"]!r}) / {fit["scale"]!r}' if fit['own'] and fit['kind'] != 'ordinal' else s
    return text


def _logistic_probs_code(fit, table, y, x, weight, freq):
    """The lines that fit the logistic model to the rows d as the report does
    and give probs(v): the probability of each level (in the table's order) at
    the values v of X."""
    k, levels = fit['k'], fit['levels']
    names = _level_names(table, y, levels, None)
    c = [f'levels = [{", ".join(_lvcode(v) for v in levels)}]   # the levels of {y} in these rows, in the table\'s order',
         f'names = {J(names)}',
         f'j = pd.Categorical(d[{J(y)}], categories=levels).codes   # each row\'s level']
    we = _wexpr(weight, freq)
    zc = _logistic_x_code(fit)
    own = '   # X about its mean in units of its SD, where the search keeps its digits' if fit['own'] else ''
    if fit['kind'] == 'binary':
        t = fit['target']
        rhs = _q(x) if zc('v') == 'v' else f'I({zc(_q(x))})'
        c.append(f'd["_event"] = (j == {t}).astype(float)   # the target level, {one_line(names[t])}')
        if we:
            c.append(f'res = smf.glm({J("_event ~ " + rhs)}, d, family=sm.families.Binomial(), freq_weights={we}).fit(){own}')
        else:
            c.append(f'res = smf.logit({J("_event ~ " + rhs)}, d).fit(disp=0){own}')
        c.append(f'pt = lambda v: res.predict(pd.DataFrame({{{J(x)}: np.asarray(v, float)}})).to_numpy()   # P({one_line(names[t])})')
        c.append('probs = lambda v: np.column_stack([pt(v), 1 - pt(v)])' if t == 0 else 'probs = lambda v: np.column_stack([1 - pt(v), pt(v)])')
        return c
    c.append(f'e = d.loc[d.index.repeat(d[{J(freq)}].round().astype(int))]   # Freq: each row counted that many times' if freq else 'e = d')
    if fit['kind'] == 'nominal':
        c.append(f'res = sm.MNLogit((pd.Categorical(e[{J(y)}], categories=levels).codes + 1) % {k}, sm.add_constant({zc("e[" + J(x) + "].to_numpy()")}, has_constant="add")).fit(disp=0, maxiter=200)   # the last level first: statsmodels\' reference')
        c.append(f'probs = lambda v: res.predict(sm.add_constant({zc("np.asarray(v, float)")}, has_constant="add"))[:, list(range(1, {k})) + [0]]   # back in the table\'s order')
    else:
        c.append('from statsmodels.miscmodels.ordinal_model import OrderedModel')
        c.append(f'yc = pd.Series(pd.Categorical.from_codes(pd.Categorical(e[{J(y)}], categories=levels).codes, categories=list(range({k})), ordered=True))')
        c += models.ORDERED_CODE
        c.append(f'b, V, cuts, res = ordered_fit(yc, {zc("e[[" + J(x) + "]].to_numpy()")}, "logit")   # the cumulative logit, P(Y <= j) = F(cuts_j - b x)')
        c.append(f'upto = lambda v: 1 / (1 + np.exp(-(cuts - b[0] * {_x_code("np.asarray(v, float)[:, None]", fit["unit"])})))')
        c.append('probs = lambda v: np.diff(np.column_stack([np.zeros(len(v)), upto(v), np.ones(len(v))]), axis=1)')
    return c


def _roc_code():
    return ['def roc(score, event, w):   # the thresholds from high to low; tied scores move together',
            '    o = np.argsort(-score, kind="stable"); s_, e_, w_ = score[o], event[o], w[o]',
            '    last = np.r_[np.nonzero(np.diff(s_))[0], len(s_) - 1]',
            '    tp, fp = np.r_[0, np.cumsum(w_ * e_)[last]], np.r_[0, np.cumsum(w_ * (1 - e_))[last]]',
            '    return fp / fp[-1], tp / tp[-1]']


def _logistic_plots(fit, table, y, x, rows, weight, freq, where, table_name):
    """The Logistic report's graphs: the logistic plot (the cumulative
    probabilities over X, each row at random in its level's band), the ROC
    and the lift curves."""
    k = fit['k']
    we = _wexpr(weight, freq)
    head = lambda imports=(): _plot_head(table, rows, where, table_name, imports) + _frame_code([x, y, weight, freq], weight, freq)
    probs = _logistic_probs_code(fit, table, y, x, weight, freq)
    lp = head() + probs + [
        f'g = np.linspace(d[{J(x)}].min(), d[{J(x)}].max(), 200)',
        'cum = np.cumsum(probs(g), axis=1)[:, :-1]   # P(level or lower), for every level but the last',
        f'colors = {J(PALETTE)}',
        _figure(560, 380),
        f'ax.plot(g, cum, color="{TEXT}", linewidth=1.2)',
        f'P = probs(d[{J(x)}]); i = np.arange(len(d)); lo = np.cumsum(P, axis=1)[i, j] - P[i, j]',
        'u = np.random.default_rng(3).uniform(size=len(d))   # each row at random in its level\'s band at its X, as the page places it (with random numbers of its own)',
        f'ax.scatter(d[{J(x)}], lo + (0.06 + 0.88 * u) * P[i, j], s={8 if len(fit["x"]) > 3000 else 18}, c=[colors[v % len(colors)] for v in j])',
        f'pr = probs([d[{J(x)}].max()])[0]; mids = np.cumsum(pr) - pr / 2   # the level names at the right, in their bands, a line apart',
        'for v in range(1, len(mids)):', '    mids[v] = max(mids[v], mids[v - 1] + 0.045)',
        'over = mids[-1] - (1 - 0.045 / 2)',
        'if over > 0:',
        '    for v in range(len(mids) - 1, -1, -1):',
        '        mids[v] = min(mids[v] - (over if v == len(mids) - 1 else 0), mids[v + 1] - 0.045 if v < len(mids) - 1 else 1)',
        'for v, nm in enumerate(names):',
        '    ax.text(1.01, max(0.01, mids[v]), nm, transform=ax.get_yaxis_transform(), color=colors[v % len(colors)], fontsize=8, va="center")',
        'ax.set_ylim(0, 1)', f'ax.set_xlabel({J(x)})', f'ax.set_ylabel({J(y)})', f'ax.set_title({J(f"{y} by {x} logistic plot")})', 'plt.show()']
    targets = [fit['target']] if k == 2 else list(range(k))
    wv = f'({we}).to_numpy()' if we else 'np.ones(len(d))'
    roc = head() + probs + _roc_code() + [
        f'P, w = probs(d[{J(x)}]), {wv}', f'colors = {J(PALETTE)}', _figure(360, 360),
        f'for v in {targets!r}:   # {"the target level" if k == 2 else "each level against the rest"}, by its fitted probability',
        '    fpr, tpr = roc(P[:, v], (j == v).astype(float), w)',
        '    ax.plot(fpr, tpr, color=colors[v % len(colors)], linewidth=1.3, label=f"{names[v]} (AUC {np.trapezoid(tpr, fpr):.4f})")',
        f'ax.plot([0, 1], [0, 1], color="{GREY}", linewidth=0.7, linestyle=":")', 'ax.set_xlim(0, 1); ax.set_ylim(0, 1)',
        'ax.set_xlabel("1-Specificity (False Positive Rate)")', 'ax.set_ylabel("Sensitivity (True Positive Rate)")',
        'fig.legend(loc="outside lower center", ncols=2, frameon=False, fontsize=8)', 'ax.set_title("ROC Curve")', 'plt.show()']
    lift = head() + probs + [
        f'P, w = probs(d[{J(x)}]), {wv}', f'colors = {J(PALETTE)}', _figure(420, 320),
        f'for v in {targets!r}:',
        '    o = np.argsort(-P[:, v], kind="stable"); e_, w_ = (j[o] == v).astype(float), w[o]   # the rows by their fitted probability, highest first',
        '    cw = np.cumsum(w_)',
        '    ax.plot(cw / cw[-1], (np.cumsum(w_ * e_) / cw) / (np.sum(w_ * e_) / cw[-1]), color=colors[v % len(colors)], linewidth=1.2, label=names[v])   # the rate among them over the overall rate',
        f'ax.axhline(1, color="{GREY}", linewidth=0.7, linestyle=":")', 'ax.set_xlim(0, 1); ax.set_ylim(bottom=0)',
        'ax.set_xlabel("Portion")', 'ax.set_ylabel("Lift")',
        'fig.legend(loc="outside lower center", ncols=4, frameon=False, fontsize=8)', 'ax.set_title("Lift Curve")', 'plt.show()']
    return {'plot_code': '\n'.join(lp), 'roc_code': '\n'.join(roc), 'lift_code': '\n'.join(lift)}


@api('bivariate.logistic_rows')
def logistic_rows(table, y, x, rows=None, weight=None, freq=None, target=None, alpha=0.05, where=None, table_name='data'):
    """Save Probability Formula: each level's probability and the most likely
    level of every row of the group whose X has a value (the rows the fit
    left out, excluded or missing Y, too), and the formulas of the saved
    columns (models.probability_formulas): Lin[level] (binary: the target's
    log odds; nominal: each level's against the last) or, ordinal, Linear
    (b x) and Cum[level]; Prob[level]; Most Likely y."""
    from .util import formula_num, formula_ref
    fit = _logistic_fit(table, y, x, rows, weight, freq, target)
    ia, xa, _ya = _all_x(table, y, x, where)
    P = _probs(fit['model'], xa)
    labels = _level_names(table, y, fit['levels'], None)
    if fit['kind'] == 'binary':
        (a, b), = fit['lines']
        F = models.probability_formulas('binary', labels, [_fit_formula(table, where, _line_formula(a, b, x, fit['unit']))], y, target=fit['target'])
    elif fit['kind'] == 'nominal':
        F = models.probability_formulas('multinomial', labels, [_fit_formula(table, where, _line_formula(a, b, x, fit['unit'])) for a, b in fit['lines']], y)
    else:
        lin = _fit_formula(table, where, f'{formula_num(fit["lines"][0][1])} * {_x_text(formula_ref(x), fit["unit"])}')
        F = models.probability_formulas('ordinal', labels, [lin], y, cuts=fit['model']['alpha'])
    # names and prob (rows x levels): the Decision Threshold's Save Threshold Formula saves them first (SM.predict's runSave)
    return {'rows': ia, 'levels': fit['levels'], 'probs': P.T, 'most_likely': np.argmax(P, axis=1) if len(ia) else [], 'formulas': F,
            'names': [f'Prob[{lab}]' for lab in labels], 'prob': P}


@api('bivariate.logistic_inverse')
def logistic_inverse(table, y, x, probs=(0.5,), rows=None, weight=None, freq=None, alpha=0.05, target=None, where=None, table_name='data'):
    """Inverse Prediction (binary response): the X at which the probability
    of the target level is p, with Fieller's confidence limits (solved on
    the fit's own scale, z, where an X far from zero keeps its digits)."""
    fit = _logistic_fit(table, y, x, rows, weight, freq, target)
    if fit['kind'] != 'binary':
        return {'error': 'Inverse Prediction is for a two-level response'}
    (a, b), V = fit['z']
    at = lambda v: float((fit['centre'] + fit['scale'] * v) * fit['unit'])
    z = stats.norm.ppf(1 - alpha / 2)
    out = []
    for p in probs:
        p = float(p)
        if not 0 < p < 1:
            continue
        L = math.log(p / (1 - p))
        xp = (L - a) / b
        A = b * b - z * z * V[1, 1]
        B = 2 * ((a - L) * b - z * z * V[0, 1])
        C = (a - L) ** 2 - z * z * V[0, 0]
        lo = hi = None
        disc = B * B - 4 * A * C
        if A > 0 and disc >= 0:
            r1, r2 = (-B - math.sqrt(disc)) / (2 * A), (-B + math.sqrt(disc)) / (2 * A)
            lo, hi = at(min(r1, r2)), at(max(r1, r2))
        out.append({'p': p, 'x': at(xp), 'lower': lo, 'upper': hi})
    c = _head(table_name, where, ['from scipy import stats'], table=table, rows=rows) + _frame_code([x, y, weight, freq], weight, freq) + _logistic_probs_code(fit, table, y, x, weight, freq)
    back = lambda v: _x_code(f'({fit["centre"]!r} + {fit["scale"]!r} * {v})' if fit['own'] else v) + ('' if fit['unit'] == 1 else f' * {fit["unit"]}')
    c += [f'(a, b), V, z = res.params, np.asarray(res.cov_params()), stats.norm.ppf({1 - alpha / 2!r})   # log odds = a + b x',
          f'for p in {[float(p) for p in probs]!r}:',
          '    L = np.log(p / (1 - p)); A, B, D = b ** 2 - z ** 2 * V[1, 1], 2 * ((a - L) * b - z ** 2 * V[0, 1]), (a - L) ** 2 - z ** 2 * V[0, 0]',
          '    lim = np.sort(np.roots([A, B, D])) if A > 0 and B * B >= 4 * A * D else np.array([np.nan, np.nan])   # Fieller: (a + b x - L)^2 = z^2 (V00 + 2 x V01 + x^2 V11)',
          f'    print(p, {back("(L - a) / b")}, {back("lim")})']
    return {'rows': out, 'alpha': alpha, 'target': fit['target'], 'levels': fit['levels'], 'code': '\n'.join(c)}


# ---- Contingency --------------------------------------------------------------

def _crosstab(table, y, x, rows, weight, freq):
    df = data.frame(table, [y, x, weight, freq], rows)
    df, w, f = _wf(df, table, weight, freq)

    def cat(s):
        if not isinstance(s.dtype, pd.CategoricalDtype):
            s = pd.Series(pd.Categorical(s), index=s.index)
        return s.cat.remove_unused_categories()
    xs, ys = cat(df[x]), cat(df[y])
    xl, yl = list(xs.cat.categories), list(ys.cat.categories)
    xc, yc = xs.cat.codes.to_numpy(), ys.cat.codes.to_numpy()
    n = np.zeros((len(xl), len(yl)))
    np.add.at(n, (xc, yc), w * f)
    return n, xl, yl, df, w, f


def _counts_code(y, x, xl, yl, weight, freq):
    """The lines that count the table of X by Y (Weight times Freq) from the rows
    d, the levels in the table's order: cnt, X's levels as rows."""
    lx, ly = ', '.join(_lvcode(v) for v in xl), ', '.join(_lvcode(v) for v in yl)
    c = [f'xl, yl = [{lx}], [{ly}]   # the levels of {x} and {y} in these rows, in the table\'s order']
    we = _wexpr(weight, freq)
    if we:
        c.append(f'cnt = ({we}).groupby([d[{J(x)}], d[{J(y)}]]).sum().unstack(fill_value=0).reindex(index=xl, columns=yl, fill_value=0).to_numpy(float)   # the sums of the weights')
    else:
        c.append(f'cnt = pd.crosstab(d[{J(x)}], d[{J(y)}]).reindex(index=xl, columns=yl, fill_value=0).to_numpy(float)   # {x} as rows, {y} as columns')
    return c


def _mosaic_plot(table, rows, where, table_name, y, x, xl, yl, weight, freq):
    """Contingency's Mosaic Plot: a column for each level of X, as wide as its
    share of the rows, split by the shares of Y's levels in it; Y's overall
    shares in the narrow column on the right."""
    gap = 0 if len(xl) > 250 else min(0.012, 0.5 / max(1, len(xl) - 1))      # (as on the page: smui-p-bivariate.js, mosaic())
    if len(xl) < 30:
        ticks = ['ax.set_xticks([*centers, 1.07], xnames + ["all"])']
    else:            # (the names that stand 11 pixels apart, as on the page's axis)
        ticks = ['named = [0]   # the levels with their names: as many as there is room for', 'for i, v in enumerate(centers):',
                 '    if v - centers[named[-1]] >= 0.031:', '        named.append(i)', 'ax.set_xticks([*centers[named], 1.07], [xnames[i] for i in named] + ["all"], rotation=90, fontsize=8)']
    legend = [] if len(yl) > 60 else ['handles, texts = ax.get_legend_handles_labels()',
                                      'ax.legend(handles[::-1], texts[::-1], loc="upper left", bbox_to_anchor=(1.02, 1), frameon=False, fontsize=8)']
    c = _plot_head(table, rows, where, table_name) + _frame_code([y, x, weight, freq], weight, freq) + _counts_code(y, x, xl, yl, weight, freq)
    c += [f'xnames, ynames = {J(_level_names(table, x, xl, None))}, {J(_level_names(table, y, yl, None))}',
          'N, rowT, colT = cnt.sum(), cnt.sum(axis=1), cnt.sum(axis=0)', f'colors = {J(PALETTE)}',
          _figure(560, 360),
          f'gap = {gap}   # between the columns',
          'w = (1 - gap * (len(xl) - 1)) * rowT / N   # a column for each level of X, as wide as its share',
          'centers = np.cumsum(w + gap) - gap - w / 2',
          'x, w = np.append(centers, 1.07), np.append(w, 0.06)   # and the overall shares of the levels of Y, on the right',
          'h = np.vstack([cnt, colT]) / np.append(np.where(rowT > 0, rowT, 1), N)[:, None]',
          'base = np.cumsum(h, axis=1) - h',
          'for j in range(len(yl)):',
          '    edge = np.where((w > 0.01) & (h[:, j] > 0.01), 0.7, 0)   # no border around a cell no wider than it',
          '    ax.bar(x, h[:, j], width=w, bottom=base[:, j], color=colors[j % len(colors)], edgecolor="white", linewidth=edge, label=ynames[j])',
          'ax.set_xlim(0, 1.11); ax.set_ylim(0, 1)', *ticks, *legend,
          f'ax.set_xlabel({J(x)})', f'ax.set_ylabel({J(y)})', f'ax.set_title({J(f"{y} by {x} mosaic")})', 'plt.show()']
    return '\n'.join(c)


def _ct_code(table_name, where, y, x, weight, freq, imports=(), table=None, rows=None):
    c = _head(table_name, where, imports, table=table, rows=rows)
    we = _wexpr(weight, freq, 'df')
    if we:
        c.append(f'n = df.assign(_w={we}).pivot_table(index={J(x)}, columns={J(y)}, values="_w", aggfunc="sum", fill_value=0)')
    else:
        c.append(f'n = pd.crosstab(df[{J(x)}], df[{J(y)}])   # X levels as rows, Y levels as columns')
    return c


def fisher_exact(n, limit=4e6):
    """Fisher's exact test of a table of counts of any shape (Freeman and Halton 1951): the
    probability, given the row and the column sums, of all tables that are no more probable
    than n. An OverflowError where that takes more than `limit` steps.

    The columns are dealt into two halves. Given the row sums t of the one, the halves are
    independent: the values of log P are listed for each by itself, equal ones as one, and put
    together through cumulative sums. Tables that cannot be more probable than n, whatever
    the rest of them is, are added as a whole and not looked at one by one."""
    n = np.rint(np.asarray(n, float)).astype(np.int64)
    n = n[n.sum(1) > 0][:, n.sum(0) > 0]
    n = n if len(n) <= n.shape[1] else n.T
    if len(n) < 2:
        return 1.0
    rows, cols, N = -np.sort(-n.sum(1)), -np.sort(-n.sum(0)), int(n.sum())
    if np.prod(rows[1:] + 1.0) > 2.0 ** 62:
        raise OverflowError('too many rows and columns')
    radix, steps = np.cumprod(np.r_[1, rows[1:-1] + 1]), 0
    known = special.gammaln(np.arange(N + 1 if N < 10 ** 6 else 0) + 1.0)

    def lf(k):
        """log k!"""
        return known[k] if len(known) else special.gammaln(k + 1.0)

    def choose(a, b):
        return lf(a) - lf(b) - lf(a - b)

    # log P of n; a table whose own is less than 1e-7 away (more where N leaves fewer digits) is as probable
    cut = lf(rows).sum() + lf(cols).sum() - lf(N) - lf(n).sum() + max(1e-7, 4e-15 * lf(N))
    grid = 2.0 ** 39 / max(1, -cut)             # values of log P closer together than 1/grid count as one

    def each(size):
        """Each i as many times as size[i] says, and 0, 1, 2 ... beside it"""
        nonlocal steps
        size = size.astype(np.int64)            # (whole numbers have 32 bits in a browser)
        steps += int(size.sum())
        if steps > limit:
            raise OverflowError('the table takes too many steps')
        i = np.repeat(np.arange(len(size)), size.astype(np.intp))
        return i, np.arange(len(i)) - (np.cumsum(size) - size)[i]

    def most(t, cols):
        """No table with the row sums t and these columns has a greater log P: each cell has the likeliest
        count of a Poisson distribution"""
        peak = lambda k: lf(k) - special.xlogy(k, k)
        c = np.array(cols)
        e = t[:, :, None] * (c / c.sum())
        k = e.astype(np.int64)
        return peak(t).sum(1) + peak(c).sum() - peak(c.sum()) + (k * np.log(np.maximum(e, 1)) - lf(k)).sum((1, 2))

    def ways(t, c, cut):
        """Every way to take c counts out of the row sums t[i]: i, what is left of them, log P; and for
        each i the P of all the ways with log P <= cut[i], which are not listed"""
        if len(t) > 1 and (np.minimum(t, c)[:, 1:] + 1.0).prod(1).sum() > 1e6:      # (many at once take much memory: in two parts)
            h = len(t) // 2
            one, two = ways(t[:h], c, cut[:h]), ways(t[h:], c, cut[h:])
            return np.r_[one[0], two[0] + h], *(np.concatenate(v) for v in zip(one[1:], two[1:]))
        low, i, part = np.zeros(len(t)), np.arange(len(t)), np.zeros(len(t))
        need, all_, rest = np.full(len(t), c), t.sum(1), np.zeros((len(t), 0), np.int64)
        for j in range(t.shape[1]):
            after = t[:, j + 1:].sum(1)[i]
            least = np.maximum(0, need - after)
            q, x = each(np.minimum(t[i, j], need) - least + 1)
            x += least[q]
            i, need, part = i[q], need[q] - x, part[q] + choose(t[i[q], j], x)
            lp = part + choose(after[q], need) - choose(all_[i], c)
            keep = lp > cut[i]
            low += np.bincount(i[~keep], np.exp(lp[~keep]), len(t))
            i, need, part, lp = i[keep], need[keep], part[keep], lp[keep]
            rest = np.column_stack([rest[q[keep]], t[i, j] - x[keep]])
        return i, rest, lp, low

    def once(t, cols, cut):
        """spread() of the row sums that differ: their order does not matter (and their total is always the same)"""
        t = -np.sort(-t, 1)
        _, first, back = np.unique(t[:, 1:] @ radix, return_index=True, return_inverse=True)
        least = np.full(len(first), np.inf)
        np.minimum.at(least, back, cut)
        return back, *spread(t[first], cols, least)

    def spread(t, cols, cut):
        """The values of log P of the tables with the row sums t[i] and these columns: where those of i begin,
        the values, falling, and their P; and for each i the P of all with log P <= cut[i]"""
        if len(cols) == 1:
            return np.arange(len(t) + 1), np.zeros(len(t)), np.ones(len(t)), np.zeros(len(t))
        i, rest, value, low = ways(t, cols[0], cut)
        p = np.exp(value)
        if len(cols) > 2:
            keep = value + most(rest, cols[1:]) > cut[i]
            low += np.bincount(i[~keep], p[~keep], len(t))
            i, rest, value, p = i[keep], rest[keep], value[keep], p[keep]
            back, start, v, w, under = once(rest, cols[1:], cut[i] - value)
            low += np.bincount(i, p * under[back], len(t))
            q, x = each(np.diff(start)[back])
            x += start[back[q]]
            i, value, p = i[q], value[q] + v[x], p[q] * w[x]
            keep = value > cut[i]
            low += np.bincount(i[~keep], p[~keep], len(t))
            i, value, p = i[keep], value[keep], p[keep]
        key = i.astype(np.int64) * 2 ** 40 + (-value * grid).astype(np.int64)
        order = np.argsort(key, kind='stable')
        new = np.flatnonzero(np.diff(key[order], prepend=-1))
        i, value = i[order][new], value[order][new]
        return np.searchsorted(i, np.arange(len(t) + 1)), value, np.add.reduceat(p[order], new) if len(new) else p, low

    halves = [[cols[0]], [cols[1]]]
    for c in cols[2:]:
        min(halves, key=lambda h: np.prod(np.array(h) + 1.0) / sum(h)).append(c)
    A, B = halves
    _, t, lp, low = ways(rows[None], sum(B), np.array([cut]))                       # t: the row sums of A
    a, b = most(t, A), most(rows - t, B)
    keep = lp + a + b > cut
    total = low[0] + np.exp(lp[~keep]).sum()
    t, lp, a, b = t[keep], lp[keep], a[keep], b[keep]
    if len(t):
        one, two = once(t, A, cut - lp - b), once(rows - t, B, cut - lp - a)
        if np.diff(one[1])[one[0]].sum() > np.diff(two[1])[two[0]].sum():
            one, two = two, one
        (i, start, v, w, under), (j, begin, v2, w2, under2) = one, two
        P = np.exp(lp)
        total += (P * under[i]).sum()
        q, x = each(np.diff(start)[i])
        x += start[i[q]]
        tail = np.r_[w2, 0.0]                   # the P of a value and of all below it
        for f, g in zip(begin[:-1], begin[1:]):
            tail[f:g] = np.cumsum(w2[f:g][::-1])[::-1]
        key = np.repeat(np.arange(len(begin) - 1), np.diff(begin)).astype(np.int64) * 2 ** 40 + (-v2 * grid).astype(np.int64)
        far = np.clip((lp[q] + v[x] - cut) * grid, 0, 2.0 ** 40 - 1).astype(np.int64)
        at = np.searchsorted(key, j[q].astype(np.int64) * 2 ** 40 + far)
        total += (P[q] * w[x] * (under2[j[q]] + np.where(at < begin[j[q] + 1], tail[at], 0))).sum()
    return min(1.0, float(total))


def fisher_simulated(n, draws, seed):
    """Fisher's exact test of a table of counts, estimated: the share of tables that are no
    more probable than n among n and random tables with its row and column sums."""
    n = np.rint(np.asarray(n, float)).astype(np.int64)
    n = n[n.sum(1) > 0][:, n.sum(0) > 0]
    lf = special.gammaln(np.arange(n.sum() + 1) + 1.0)      # log k!
    tables, rng, hits = stats.random_table(n.sum(1), n.sum(0)), np.random.default_rng(seed), 0
    size = 1 + 300000 // n.size
    for k in range(0, draws, size):
        some = tables.rvs(size=min(size, draws - k), random_state=rng).astype(np.int64)
        hits += int((lf[some].sum((1, 2)) >= lf[n].sum() - 1e-7).sum())
    return (hits + 1) / (draws + 1)


def _fisher_work(n):
    """About how much work fisher_exact has with a table, as a power of ten: the tables that
    are more probable than n fill an ellipsoid, whose volume is their number."""
    n = n if len(n) <= n.shape[1] else n.T
    (R, C), N, r, c = n.shape, n.sum(), n.sum(1), n.sum(0)
    E, d = np.outer(r, c) / N, (R - 1) * (C - 1)
    v = d / 2 * np.log(np.pi * max(1e-9, ((n - E) ** 2 / E).sum()) / (N - 1)) - special.gammaln(d / 2 + 1)
    v += (C - 1) / 2 * (np.log(r).sum() - np.log(N)) + (R - 1) / 2 * (np.log(c).sum() - np.log(N))
    return v / np.log(10) * np.ceil(C / 2) / (C - 1)


def _fisher(n, suspect, head, quick=False):
    """Fisher's exact test of a table of whole counts larger than 2x2 (scipy only estimates it,
    from other random tables each time): summed where that takes a second at most, else
    estimated from random tables, and that where it is needed: for few rows, and where the
    chi-square is suspect. None for other tables. head(imports): the top of its code.
    quick: with about a tenth of the work."""
    n = np.rint(n)[n.sum(1) > 0][:, n.sum(0) > 0]
    N, cells = n.sum(), n.size
    if min(n.shape) < 2:
        return None
    if _fisher_work(n) <= 8:
        try:
            return {'two': fisher_exact(n, 2e5 if quick else 4e6), 'code': '\n'.join([*head(['from scipy import special']), '', '', source_of(fisher_exact), '', '',
                    'print(fisher_exact(n))   # (for tables larger than 2x2 scipy.stats.fisher_exact estimates this from random tables)'])}
        except (OverflowError, MemoryError):
            pass
    if cells > 2000 or N > 3e6 or not (suspect or N <= 300 and cells <= 30):
        return None
    draws = 99999 if cells <= 50 and not quick else 9999
    p = fisher_simulated(n, draws, SEED)
    return {'two': p, 'se': math.sqrt(p * (1 - p) / draws), 'draws': draws,
            'code': '\n'.join([*head(['from scipy import special, stats']), '', '', source_of(fisher_simulated), '', '',
                               f'p = fisher_simulated(n, {draws}, {SEED}); print(p, np.sqrt(p * (1 - p) / {draws}))   # and its standard error'])}


@api('bivariate.contingency')
def contingency(table, y, x, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data', fisher='full'):
    """Contingency: the table of counts (X levels as rows, Y levels as
    columns; the page works out the expected counts, deviations and cell
    chi-squares of the cells it shows); Tests: the likelihood ratio and
    Pearson chi-squares, and Fisher's exact test (2x2 with its one-sided
    forms; larger tables by _fisher, and for these fisher 'quick' or
    'none')."""
    n, xl, yl, df, w, f = _crosstab(table, y, x, rows, weight, freq)
    N = float(n.sum())
    r, c_ = n.shape
    out = {'x_levels': xl, 'y_levels': yl, 'counts': n, 'n': N}
    if N <= 0:
        return {'error': 'no rows with both values'}
    rs, cs = n.sum(1), n.sum(0)
    E = np.outer(rs, cs) / N
    notes = []
    if r >= 2 and c_ >= 2:
        pe = stats.chi2_contingency(n, correction=False)
        lr = stats.chi2_contingency(n, correction=False, lambda_='log-likelihood')
        dof = int(pe.dof)
        # -LogLikelihoods: the model is the association, C. Total the entropy of Y
        with np.errstate(divide='ignore', invalid='ignore'):
            tot = float(-np.sum(np.where(cs > 0, cs * np.log(cs / N), 0.0)))
        model = float(lr.statistic) / 2
        out['loglike'] = {'n': N, 'df': dof, 'nll': model, 'rsq': model / tot if tot > 0 else None, 'nll_total': tot}
        out['tests'] = [{'test': 'Likelihood Ratio', 'chisq': float(lr.statistic), 'df': dof, 'p': float(lr.pvalue)},
                        {'test': 'Pearson', 'chisq': float(pe.statistic), 'df': dof, 'p': float(pe.pvalue)}]
        out['rsquare_u'] = model / tot if tot > 0 else None
        small = float(np.mean(E < 5))
        if small > 0.2:
            notes.append(f'Warning: {100 * small:.0f}% of the cells have an expected count less than 5, ChiSquare suspect.')
        if N / (r * c_) < 5:
            notes.append('Warning: the average cell count is less than 5, LR ChiSquare suspect.')
        integer = bool(np.all(np.abs(n - np.rint(n)) < 1e-9))
        if integer and r == 2 and c_ == 2:
            ni = np.rint(n).astype(int)
            fl = stats.fisher_exact(ni, alternative='less')
            fr = stats.fisher_exact(ni, alternative='greater')
            ft = stats.fisher_exact(ni)
            out['fisher'] = {'left': float(fl.pvalue), 'right': float(fr.pvalue), 'two': float(ft.pvalue), 'odds': float(ft.statistic)}
        elif integer and fisher != 'none':
            fe = _fisher(n, bool(notes), lambda imports: _ct_code(table_name, where, y, x, weight, freq, imports, table=table, rows=rows), fisher == 'quick')
            if fe:
                out['fisher'] = fe
    out['notes'] = notes
    c = _ct_code(table_name, where, y, x, weight, freq, ['from scipy import stats'], table=table, rows=rows)
    c.append('print(stats.chi2_contingency(n, correction=False))   # Pearson')
    c.append('print(stats.chi2_contingency(n, correction=False, lambda_="log-likelihood"))   # likelihood ratio G²')
    if r == 2 and c_ == 2:
        c.append('print(stats.fisher_exact(n), stats.fisher_exact(n, alternative="less"), stats.fisher_exact(n, alternative="greater"))   # 2-Tail, Left, Right')
    out['code'] = '\n'.join(c)
    out['plot_code'] = _mosaic_plot(table, rows, where, table_name, y, x, xl, yl, weight, freq)
    return out


def _pq(n):
    """A_ij and D_ij: the counts concordant and discordant with cell ij."""
    r, c = n.shape
    P = np.zeros((r + 1, c + 1))
    P[1:, 1:] = n.cumsum(0).cumsum(1)
    tot = P[r, c]
    i = np.arange(r)[:, None]
    j = np.arange(c)[None, :]
    below_left = P[i, j]
    above_right = tot - P[i + 1, c] - P[r, j + 1] + P[i + 1, j + 1]
    below_right = P[i, c] - P[i, j + 1]
    above_left = P[r, j] - P[i + 1, j]
    return above_right + below_left, below_right + above_left


def _measures(n):
    """Measures of association with their asymptotic standard errors
    (ASE1), by the formulas of SAS PROC FREQ, which JMP follows."""
    n = np.asarray(n, float)
    N = n.sum()
    r, c = n.shape
    ni, nj = n.sum(1), n.sum(0)
    A, D = _pq(n)
    P = float(np.sum(n * A))
    Q = float(np.sum(n * D))
    d = A - D
    out = []

    def add(name, v, se):
        out.append({'measure': name, 'value': v, 'se': se})
    if P + Q > 0:
        g = (P - Q) / (P + Q)
        add('Gamma', g, 4 / (P + Q) ** 2 * math.sqrt(float(np.sum(n * (Q * A - P * D) ** 2))))
    wr = N * N - float(np.sum(ni ** 2))
    wc = N * N - float(np.sum(nj ** 2))
    if wr > 0 and wc > 0:
        wv = math.sqrt(wr * wc)
        tb = (P - Q) / wv
        v = ni[:, None] * wc + nj[None, :] * wr
        s = float(np.sum(n * (2 * wv * d + tb * v) ** 2)) - N ** 3 * tb * tb * (wr + wc) ** 2
        add('Kendall\'s Tau-b', tb, math.sqrt(max(0.0, s)) / wv ** 2)
    m = min(r, c)
    if m > 1:
        tc = m * (P - Q) / (N * N * (m - 1))
        add('Stuart\'s Tau-c', tc, 2 * m / ((m - 1) * N * N) * math.sqrt(max(0.0, float(np.sum(n * d * d)) - (P - Q) ** 2 / N)))
    if wr > 0:
        add('Somers\' D C|R', (P - Q) / wr, 2 / wr ** 2 * math.sqrt(float(np.sum(n * (wr * d - (P - Q) * (N - ni[:, None])) ** 2))))
    if wc > 0:
        add('Somers\' D R|C', (P - Q) / wc, 2 / wc ** 2 * math.sqrt(float(np.sum(n * (wc * d - (P - Q) * (N - nj[None, :])) ** 2))))
    # lambda: the proportional reduction in the error of guessing
    ri = n.max(1)
    rmax = nj.max()
    li = n.argmax(1)
    l_ = int(nj.argmax())
    if N - rmax > 0:
        lam = (float(ri.sum()) - rmax) / (N - rmax)
        s = float(ri.sum() + rmax - 2 * ri[li == l_].sum())
        add('Lambda Asymmetric C|R', lam, math.sqrt(max(0.0, (N - ri.sum()) / (N - rmax) ** 3 * s)))
    cj = n.max(0)
    cmax = ni.max()
    lj = n.argmax(0)
    k_ = int(ni.argmax())
    if N - cmax > 0:
        lam = (float(cj.sum()) - cmax) / (N - cmax)
        s = float(cj.sum() + cmax - 2 * cj[lj == k_].sum())
        add('Lambda Asymmetric R|C', lam, math.sqrt(max(0.0, (N - cj.sum()) / (N - cmax) ** 3 * s)))
    if 2 * N - rmax - cmax > 0:
        def lam_sym(p):
            return (p.max(1).sum() + p.max(0).sum() - p.sum(0).max() - p.sum(1).max()) / (2 - p.sum(0).max() - p.sum(1).max())
        add('Lambda Symmetric', float(lam_sym(n / N)), _delta_se(lam_sym, n))
    # uncertainty coefficients, from the entropies
    with np.errstate(divide='ignore', invalid='ignore'):
        Hx = float(-np.sum(np.where(ni > 0, ni / N * np.log(ni / N), 0)))
        Hy = float(-np.sum(np.where(nj > 0, nj / N * np.log(nj / N), 0)))
        Hxy = float(-np.sum(np.where(n > 0, n / N * np.log(n / N), 0)))
        ln_ij = np.where(n > 0, np.log(n / N), 0)
        ln_i = np.log(ni / N)[:, None]
        ln_j = np.log(nj / N)[None, :]
    if Hy > 0:
        u = (Hx + Hy - Hxy) / Hy
        s = float(np.sum(n * (Hy * (ln_ij - ln_i) + (Hx - Hxy) * ln_j) ** 2))
        add('Uncertainty Coef C|R', u, math.sqrt(max(0.0, s)) / (N * Hy * Hy))
    if Hx > 0:
        u = (Hx + Hy - Hxy) / Hx
        s = float(np.sum(n * (Hx * (ln_ij - ln_j) + (Hy - Hxy) * ln_i) ** 2))
        add('Uncertainty Coef R|C', u, math.sqrt(max(0.0, s)) / (N * Hx * Hx))
    if Hx + Hy > 0:
        u = 2 * (Hx + Hy - Hxy) / (Hx + Hy)
        s = float(np.sum(n * (Hxy * (ln_i + ln_j) - (Hx + Hy) * ln_ij) ** 2))
        add('Uncertainty Coef Symmetric', u, 2 * math.sqrt(max(0.0, s)) / (N * (Hx + Hy) ** 2))
    return out


def _delta_se(fn, n, h=1e-6):
    """The delta-method standard error of fn(proportions) under the
    multinomial: sqrt((sum p d^2 - (sum p d)^2)/N), d the gradient."""
    n = np.asarray(n, float)
    N = n.sum()
    p = n / N
    g = np.zeros_like(p)
    for idx in np.ndindex(p.shape):
        a, b = p.copy(), p.copy()
        a[idx] += h
        b[idx] -= h
        g[idx] = (fn(a) - fn(b)) / (2 * h)
    v = float(np.sum(p * g * g) - np.sum(p * g) ** 2)
    return math.sqrt(max(0.0, v / N))


@api('bivariate.contingency_measures')
def contingency_measures(table, y, x, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Measures of Association: gamma, Kendall's tau-b, Stuart's tau-c,
    Somers' D, lambda, uncertainty coefficients (SAS/JMP formulas, numpy),
    with Wald intervals from their ASE; Cramér's V, the contingency
    coefficient and Tschuprow's T (scipy.stats.contingency.association)."""
    n, xl, yl, df, w, f = _crosstab(table, y, x, rows, weight, freq)
    if n.shape[0] < 2 or n.shape[1] < 2:
        return {'error': 'needs two levels of each variable'}
    z = stats.norm.ppf(1 - alpha / 2)
    ms = _measures(n)
    for m in ms:
        m['lower'] = m['value'] - z * m['se'] if m['se'] is not None else None
        m['upper'] = m['value'] + z * m['se'] if m['se'] is not None else None
    other = []
    ni = np.rint(n).astype(int)
    if np.all(np.abs(n - ni) < 1e-9):
        for meth, lab in (('cramer', 'Cramér\'s V'), ('pearson', 'Contingency Coefficient'), ('tschuprow', 'Tschuprow\'s T')):
            try:
                other.append({'measure': lab, 'value': float(stats.contingency.association(ni, method=meth))})
            except Exception:
                pass
    out = {'measures': ms, 'other': other, 'alpha': alpha,
           'notes': ['Gamma, tau-b, tau-c, Somers\' D, lambda and the uncertainty coefficients are computed with numpy by the formulas of SAS PROC FREQ (statsmodels has none of them); tau-b and Somers\' D agree with scipy\'s kendalltau and somersd. The intervals are value ± z·Std Err.']}
    c = _ct_code(table_name, where, y, x, weight, freq, ['from scipy import stats'], table=table, rows=rows)
    c.append('print(stats.somersd(n.to_numpy()).statistic, stats.contingency.association(n.to_numpy(), method="cramer"))   # Somers\' D R|C in scipy\'s orientation, Cramér\'s V')
    c.append(f'print(stats.kendalltau(df[{J(x)}].astype("category").cat.codes, df[{J(y)}].astype("category").cat.codes))   # tau-b (level order = sorted)')
    out['code'] = '\n'.join(c)
    return out


@api('bivariate.contingency_agreement')
def contingency_agreement(table, y, x, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Agreement Statistic: Cohen's kappa (statsmodels cohens_kappa) of the
    square table over the levels of both columns, and Bowker's test of
    symmetry (statsmodels SquareTable.symmetry)."""
    from statsmodels.stats.inter_rater import cohens_kappa
    from statsmodels.stats.contingency_tables import SquareTable
    n, xl, yl, df, w, f = _crosstab(table, y, x, rows, weight, freq)
    names = []
    for v in list(xl) + list(yl):
        if _lvtext(v) not in names:
            names.append(_lvtext(v))
    k = len(names)
    sq = np.zeros((k, k))
    for i, a in enumerate(xl):
        for j, b in enumerate(yl):
            sq[names.index(_lvtext(a)), names.index(_lvtext(b))] += n[i, j]
    if k < 2:
        return {'error': 'needs two levels'}
    if not set(_lvtext(v) for v in xl) & set(_lvtext(v) for v in yl):
        return {'error': 'Agreement Statistic compares two ratings on the same scale: X and Y have no level in common'}
    kr = cohens_kappa(sq)
    zq = stats.norm.ppf(1 - alpha / 2)
    out = {'levels': names, 'table': sq, 'kappa': float(kr.kappa), 'se': float(kr.std_kappa), 'lower': float(kr.kappa - zq * kr.std_kappa), 'upper': float(kr.kappa + zq * kr.std_kappa),
           'z': float(kr.z_value), 'p_greater': float(kr.pvalue_one_sided), 'p_two': float(kr.pvalue_two_sided), 'se0': float(kr.std_kappa0)}
    try:
        b = SquareTable(sq, shift_zeros=False).symmetry(method='bowker')
        out['bowker'] = {'chisq': float(b.statistic), 'df': int(b.df), 'p': float(b.pvalue)}
    except Exception:
        pass
    out['notes'] = ['The levels are matched by their text; a level missing from one column is a row or column of zeros.',
                    'Prob>Z uses the standard error under no agreement (std_kappa0); the interval uses the standard error of the estimate.']
    c = _ct_code(table_name, where, y, x, weight, freq, ['from statsmodels.stats.inter_rater import cohens_kappa', 'from statsmodels.stats.contingency_tables import SquareTable'], table=table, rows=rows)
    c.append('lv = sorted(set(n.index.astype(str)) | set(n.columns.astype(str))); sq = n.rename(index=str, columns=str).reindex(index=lv, columns=lv, fill_value=0)')
    c.append('print(cohens_kappa(sq.to_numpy()))   # kappa, its standard error, a 95% interval, the z test')
    c.append('print(SquareTable(sq.to_numpy(), shift_zeros=False).symmetry())   # Bowker')
    out['code'] = '\n'.join(c)
    return out


@api('bivariate.contingency_2x2')
def contingency_2x2(table, y, x, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Relative Risk, Odds Ratio and Risk Difference of a 2x2 table
    (statsmodels Table2x2 and confint_proportions_2indep), and McNemar's
    test."""
    from statsmodels.stats.contingency_tables import Table2x2, mcnemar
    from statsmodels.stats.proportion import confint_proportions_2indep
    n, xl, yl, df, w, f = _crosstab(table, y, x, rows, weight, freq)
    if n.shape != (2, 2):
        return {'error': 'Relative Risk and Odds Ratio need a 2x2 table'}
    risks = []
    for j in (0, 1):
        t = Table2x2(n[:, [j, 1 - j]], shift_zeros=False)
        lo, hi = t.riskratio_confint(alpha=alpha)
        p1, p2 = n[0, j] / n[0].sum(), n[1, j] / n[1].sum()
        dl, dh = confint_proportions_2indep(n[0, j], n[0].sum(), n[1, j], n[1].sum(), method='wald', compare='diff', alpha=alpha)
        risks.append({'response': j, 'rr': float(t.riskratio), 'lower': float(lo), 'upper': float(hi), 'p1': float(p1), 'p2': float(p2),
                      'diff': float(p1 - p2), 'diff_lower': float(dl), 'diff_upper': float(dh)})
    t = Table2x2(n, shift_zeros=False)
    lo, hi = t.oddsratio_confint(alpha=alpha)
    out = {'risks': risks, 'odds': {'or': float(t.oddsratio), 'lower': float(lo), 'upper': float(hi), 'se_log': float(t.log_oddsratio_se)}, 'alpha': alpha}
    ni = np.rint(n)
    if np.all(np.abs(n - ni) < 1e-9):
        mc = mcnemar(ni, exact=False, correction=False)
        me = mcnemar(ni, exact=True)
        out['mcnemar'] = {'chisq': float(mc.statistic), 'p': float(mc.pvalue), 'p_exact': float(me.pvalue)}
    c = _ct_code(table_name, where, y, x, weight, freq, ['from statsmodels.stats.contingency_tables import Table2x2, mcnemar'], table=table, rows=rows)
    c.append('t = Table2x2(n.to_numpy()); print(t.riskratio, t.riskratio_confint(), t.oddsratio, t.oddsratio_confint())   # P(first Y level | first X level) / P(... | second)')
    c.append('print(mcnemar(n.to_numpy(), exact=False, correction=False), mcnemar(n.to_numpy(), exact=True))')
    out['code'] = '\n'.join(c)
    return out


# Two Sample Test for Proportions: (statsmodels method, correction, label, needs every cell > 0, test available)
TWOPROP_METHODS = {
    'diff': [('wald', True, 'Wald', False, True), ('agresti-caffo', True, 'Agresti-Caffo (adjusted Wald, as JMP)', False, True),
             ('newcomb', True, 'Newcombe (hybrid score)', False, False), ('score', True, 'Miettinen-Nurminen (score)', False, True)],
    'ratio': [('log', True, 'Katz (log)', True, True), ('log-adjusted', True, 'Adjusted log (0.5 added)', False, True),
              ('score', False, 'Koopman (score)', False, True), ('score', True, 'Miettinen-Nurminen (score)', False, True)],
    'odds-ratio': [('logit', True, 'Woolf (logit)', True, True), ('logit-adjusted', True, 'Gart (adjusted logit, 0.5 added)', False, True),
                   ('logit-smoothed', True, 'Independence-smoothed logit', False, True), ('score', True, 'Miettinen-Nurminen (score)', False, True)],
}


@api('bivariate.contingency_twoprop')
def contingency_twoprop(table, y, x, compare='diff', response=None, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Two Sample Test for Proportions: the proportion of one Y level
    (response, default the first) in the first X level against the second,
    compared as a difference, a ratio (relative risk) or an odds ratio, by
    each of statsmodels' methods: confint_proportions_2indep for the
    interval, test_proportions_2indep for the test that the two are equal.
    JMP's report is the Agresti-Caffo (adjusted Wald) difference."""
    from statsmodels.stats.proportion import confint_proportions_2indep, test_proportions_2indep
    if compare not in TWOPROP_METHODS:
        return {'error': f'unknown comparison {compare!r}'}
    n, xl, yl, df, w, f = _crosstab(table, y, x, rows, weight, freq)
    if n.shape != (2, 2):
        return {'error': 'the Two Sample Test for Proportions needs two levels of X and two of Y'}
    j = 0
    if response is not None:
        for jj, lv in enumerate(yl):
            if _lvtext(lv) == _lvtext(response):
                j = jj
    c1, n1, c2, n2 = float(n[0, j]), float(n[0].sum()), float(n[1, j]), float(n[1].sum())
    if n1 <= 0 or n2 <= 0:
        return {'error': 'each level of X needs rows'}
    p1, p2 = c1 / n1, c2 / n2
    null = 0.0 if compare == 'diff' else 1.0
    with np.errstate(divide='ignore', invalid='ignore'):
        est = {'diff': p1 - p2, 'ratio': p1 / p2 if p2 > 0 else (np.inf if p1 > 0 else np.nan),
               'odds-ratio': (p1 / (1 - p1)) / (p2 / (1 - p2)) if 0 < p2 < 1 and p1 < 1 else np.nan}[compare]
    zero = min(c1, c2, n1 - c1, n2 - c2) <= 0
    cell0 = {'diff': False, 'ratio': min(c1, c2) <= 0, 'odds-ratio': zero}[compare]
    rows_out, notes = [], []
    for m, corr, label, needs, has_test in TWOPROP_METHODS[compare]:
        row = {'method': label, 'key': m, 'correction': corr, 'lower': None, 'upper': None, 'z': None, 'p': None, 'p_greater': None, 'p_less': None}
        if needs and cell0:
            row['note'] = 'not defined with a zero count'
            rows_out.append(row)
            continue
        # zero cells make statsmodels' root finding divide by zero on the way: the results are checked below
        with np.errstate(divide='ignore', invalid='ignore'):
            try:
                lo, hi = confint_proportions_2indep(c1, n1, c2, n2, method=m, compare=compare, alpha=alpha, correction=corr)
                row['lower'], row['upper'] = _fin(lo), _fin(hi)
            except (ValueError, ZeroDivisionError, FloatingPointError):
                row['note'] = 'statsmodels\' interval fails with a zero count'
            if has_test:
                try:
                    t2 = test_proportions_2indep(c1, n1, c2, n2, value=null, method=m, compare=compare, correction=corr)
                    tg = test_proportions_2indep(c1, n1, c2, n2, value=null, method=m, compare=compare, correction=corr, alternative='larger')
                    tl = test_proportions_2indep(c1, n1, c2, n2, value=null, method=m, compare=compare, correction=corr, alternative='smaller')
                    row.update({'z': _fin(t2.statistic), 'p': _fin(t2.pvalue), 'p_greater': _fin(tg.pvalue), 'p_less': _fin(tl.pvalue)})
                except (ValueError, ZeroDivisionError, FloatingPointError):
                    pass
        if row['lower'] is not None and row['upper'] is not None and not row['lower'] <= row['upper']:
            row['lower'] = row['upper'] = None
            row['note'] = 'statsmodels\' interval fails with a zero count'
        rows_out.append(row)
    if zero:
        notes.append('A cell of the table is zero: the Katz, Woolf and some score methods are not defined or fall back; the adjusted methods add 0.5 (or 1) to the counts.')
    if weight or freq:
        integer = bool(np.all(np.abs(n - np.rint(n)) < 1e-9))
        if not integer:
            notes.append('The counts are weighted (not whole numbers): the methods are used as they are, which assumes the weights are frequencies.')
    ylab, x1, x2 = _level_names(table, y, [yl[j]], None) + _level_names(table, x, xl[:2], None)
    what = {'diff': f'P({ylab}|{x1}) − P({ylab}|{x2})', 'ratio': f'P({ylab}|{x1}) / P({ylab}|{x2})',
            'odds-ratio': f'Odds({ylab}|{x1}) / Odds({ylab}|{x2})'}[compare]
    out = {'compare': compare, 'response': j, 'y_levels': yl, 'x_levels': xl, 'counts': n, 'count1': c1, 'nobs1': n1, 'count2': c2, 'nobs2': n2,
           'p1': p1, 'p2': p2, 'estimate': _fin(est), 'null': null, 'description': what, 'methods': rows_out, 'alpha': alpha, 'notes': notes}
    c = _ct_code(table_name, where, y, x, weight, freq, ['from statsmodels.stats.proportion import test_proportions_2indep, confint_proportions_2indep'], table=table, rows=rows)
    c.append(f'count1, nobs1 = n.loc[{_lvcode(xl[0])}, {_lvcode(yl[j])}], n.loc[{_lvcode(xl[0])}].sum()   # {one_line(ylab)} in {one_line(x1)}')
    c.append(f'count2, nobs2 = n.loc[{_lvcode(xl[1])}, {_lvcode(yl[j])}], n.loc[{_lvcode(xl[1])}].sum()   # {one_line(ylab)} in {one_line(x2)}')
    for m, corr, label, needs, has_test in TWOPROP_METHODS[compare]:
        args = f'count1, nobs1, count2, nobs2, method={J(m)}, compare={J(compare)}{"" if corr else ", correction=False"}'
        line = f'print({J(label)}, confint_proportions_2indep({args}, alpha={alpha!r})'
        line += f', test_proportions_2indep({args}).pvalue)' if has_test else ')'
        c.append(line)
    out['code'] = '\n'.join(c)
    return out


@api('bivariate.contingency_cmh')
def contingency_cmh(table, y, x, strata, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Cochran Mantel Haenszel: a 2x2 table (X by Y) in each level of the
    grouping column, their pooled Mantel-Haenszel odds ratio, the CMH test
    that it is one and the Breslow-Day test that the odds ratios are equal
    (statsmodels StratifiedTable)."""
    from statsmodels.stats.contingency_tables import StratifiedTable
    df = data.frame(table, [y, x, strata, weight, freq], rows)
    df, w, f = _wf(df, table, weight, freq)

    def cat(s):
        if not isinstance(s.dtype, pd.CategoricalDtype):
            s = pd.Series(pd.Categorical(s), index=s.index)
        return s.cat.remove_unused_categories()
    xs, ys, ss = cat(df[x]), cat(df[y]), cat(df[strata])
    if len(xs.cat.categories) != 2 or len(ys.cat.categories) != 2:
        return {'error': 'statsmodels\' Cochran-Mantel-Haenszel test is for 2x2 tables in each stratum: X and Y need two levels each'}
    tabs = []
    names = []
    for j, lv in enumerate(ss.cat.categories):
        sel = (ss.cat.codes == j).to_numpy()
        t = np.zeros((2, 2))
        np.add.at(t, (xs.cat.codes.to_numpy()[sel], ys.cat.codes.to_numpy()[sel]), (w * f)[sel])
        if t.sum(1).min() > 0 and t.sum(0).min() > 0:
            tabs.append(t)
            names.append(lv)
    if not tabs:
        return {'error': 'no stratum has both levels of X and of Y'}
    from statsmodels.stats.contingency_tables import Table2x2
    st = StratifiedTable([t for t in tabs])
    tn = st.test_null_odds(correction=False)
    lo, hi = st.oddsratio_pooled_confint(alpha=alpha)
    notes = []
    out = {'strata': len(tabs), 'strata_levels': names, 'cmh': {'chisq': float(tn.statistic), 'df': 1, 'p': float(tn.pvalue)},
           'or_mh': float(st.oddsratio_pooled), 'lower': float(lo), 'upper': float(hi), 'alpha': alpha,
           'rr_mh': _fin(st.riskratio_pooled), 'se_log_or': _fin(st.logodds_pooled_se)}
    # R's mantelhaen.test corrects by 0.5 only when |sum(a - E(a))| >= 0.5;
    # statsmodels always subtracts it: the same guard is kept here
    cube = st.table
    dev = float(np.abs(np.sum(cube[0, 0, :] - cube[0, :, :].sum(0) * cube[:, 0, :].sum(0) / cube.sum((0, 1)))))
    if dev >= 0.5:
        tc = st.test_null_odds(correction=True)
        out['cmh_cc'] = {'chisq': float(tc.statistic), 'df': 1, 'p': float(tc.pvalue)}
    else:
        out['cmh_cc'] = {'chisq': 0.0, 'df': 1, 'p': 1.0}
        notes.append('|Σ(a − E(a))| is below 0.5: the continuity-corrected statistic is 0, as in R\'s mantelhaen.test (statsmodels would square a negative difference).')
    if len(tabs) > 1:
        with np.errstate(divide='ignore', invalid='ignore'):
            te = st.test_equal_odds(adjust=False)
            ta = st.test_equal_odds(adjust=True)
        if np.isfinite(te.statistic):
            out['breslow_day'] = {'chisq': float(te.statistic), 'df': len(tabs) - 1, 'p': float(te.pvalue)}
        if np.isfinite(ta.statistic):
            out['breslow_day_tarone'] = {'chisq': float(ta.statistic), 'df': len(tabs) - 1, 'p': float(ta.pvalue)}
    by = []
    for lv, t in zip(names, tabs):
        row = {'level': lv, 'n': float(t.sum()), 'a': float(t[0, 0]), 'b': float(t[0, 1]), 'c': float(t[1, 0]), 'd': float(t[1, 1]),
               'or': None, 'lower': None, 'upper': None}
        if np.all(t > 0):
            t2 = Table2x2(t, shift_zeros=False)
            l2, h2 = t2.oddsratio_confint(alpha=alpha)
            row.update({'or': float(t2.oddsratio), 'lower': float(l2), 'upper': float(h2)})
        by.append(row)
    out['by_stratum'] = by
    if any(r_['or'] is None for r_ in by):
        notes.append('A stratum with a zero cell has no finite odds ratio of its own; it still counts in the Mantel-Haenszel estimate and tests.')
    out['notes'] = notes
    c = _head(table_name, where, ['from statsmodels.stats.contingency_tables import StratifiedTable'], table=table, rows=rows)
    we = _wexpr(weight, freq, 'df')
    order = f'.reindex(index=[{", ".join(_lvcode(v) for v in xs.cat.categories)}], columns=[{", ".join(_lvcode(v) for v in ys.cat.categories)}], fill_value=0)'
    if we:
        c.append(f'df = df.assign(_n={we})')
        c.append(f'tabs = [g.pivot_table(index={J(x)}, columns={J(y)}, values="_n", aggfunc="sum", fill_value=0){order}.to_numpy() for _, g in df.groupby({J(strata)})]')
    else:
        c.append(f'tabs = [pd.crosstab(g[{J(x)}], g[{J(y)}]){order}.to_numpy() for _, g in df.groupby({J(strata)})]   # the levels in the table\'s order')
    c.append('st = StratifiedTable([t for t in tabs if t.sum(0).min() > 0 and t.sum(1).min() > 0])')
    c.append(f'print(st.test_null_odds(correction=False), st.test_null_odds(correction=True), st.oddsratio_pooled, st.oddsratio_pooled_confint(alpha={alpha!r}), st.riskratio_pooled)')
    c.append('print(st.test_equal_odds(adjust=False), st.test_equal_odds(adjust=True))   # Breslow-Day, and with Tarone\'s adjustment')
    out['code'] = '\n'.join(c)
    return out


@api('bivariate.contingency_trend')
def contingency_trend(table, y, x, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Cochran Armitage Trend Test: a two-level variable against the
    ordered levels of the other (scores 0, 1, 2, ...), statsmodels'
    Table.test_ordinal_association; shown also with the binomial variance
    of the Cochran-Armitage test as SAS and JMP compute it."""
    from statsmodels.stats.contingency_tables import Table
    n, xl, yl, df, w, f = _crosstab(table, y, x, rows, weight, freq)
    r, c_ = n.shape
    if 2 not in (r, c_) or min(r, c_) < 2:
        return {'error': 'the trend test needs a two-level variable'}
    res = Table(n, shift_zeros=False).test_ordinal_association()
    N = float(n.sum())
    z_ca = float(res.zscore) * math.sqrt(N / (N - 1))
    out = {'z_perm': float(res.zscore), 'p_perm': float(res.pvalue), 'z': z_ca, 'p_two': float(2 * stats.norm.sf(abs(z_ca))),
           'p_greater': float(stats.norm.sf(z_ca)), 'p_less': float(stats.norm.cdf(z_ca)), 'statistic': float(res.statistic), 'n': N,
           'notes': ['statsmodels\' test_ordinal_association uses the permutation variance, (N−1)r²; the Cochran-Armitage test of SAS and JMP uses the binomial variance, N r², so its Z is √(N/(N−1)) times statsmodels\' z. Both are shown.']}
    c = _ct_code(table_name, where, y, x, weight, freq, ['from statsmodels.stats.contingency_tables import Table'], table=table, rows=rows)
    c.append('r = Table(n.to_numpy(), shift_zeros=False).test_ordinal_association(); print(r.zscore, r.pvalue)')
    c.append('print(r.zscore * np.sqrt(n.to_numpy().sum() / (n.to_numpy().sum() - 1)))   # the Cochran-Armitage Z')
    out['code'] = '\n'.join(c)
    return out


@api('bivariate.contingency_anomp')
def contingency_anomp(table, y, x, event=None, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Analysis of Means for Proportions: the proportion of one response
    level in each X level against decision limits around the overall
    proportion, p ± h sqrt(p(1 - p)(N - n_i)/(N n_i)), the normal
    approximation to the binomial with the exact ANOM critical value for
    infinite degrees of freedom."""
    n, xl, yl, df, w, f = _crosstab(table, y, x, rows, weight, freq)
    if len(yl) != 2:
        return {'error': 'Analysis of Means for Proportions needs a two-level response'}
    if len(xl) < 2:
        return {'error': 'needs two levels of X'}
    j = 0
    if event is not None:
        for i, lv in enumerate(yl):
            if _lvtext(lv) == _lvtext(event):
                j = i
    ni = n.sum(1)
    N = float(ni.sum())
    pbar = float(n[:, j].sum() / N)
    h = _anom_h(ni, alpha)
    lv = []
    for i in range(len(xl)):
        half = h * math.sqrt(pbar * (1 - pbar) * (N - ni[i]) / (N * ni[i]))
        p = float(n[i, j] / ni[i])
        lv.append({'index': i, 'level': xl[i], 'n': float(ni[i]), 'p': p, 'ldl': max(0.0, pbar - half), 'udl': min(1.0, pbar + half), 'out': bool(abs(p - pbar) > half)})
    c = _ct_code(table_name, where, y, x, weight, freq, table=table, rows=rows)
    c.append(f'p = n.iloc[:, {j}] / n.sum(1); pbar = n.iloc[:, {j}].sum() / n.to_numpy().sum(); ni, N = n.sum(1), n.to_numpy().sum()')
    c.append(f'h = {h!r}   # the ANOM critical value for infinite df (multivariate normal)')
    c.append('print(p, pbar - h*np.sqrt(pbar*(1-pbar)*(N-ni)/(N*ni)), pbar + h*np.sqrt(pbar*(1-pbar)*(N-ni)/(N*ni)))')
    yname = _level_names(table, y, [yl[j]], None)[0]
    stats_lines = _counts_code(y, x, xl, yl, weight, freq) + [
        f'n = cnt.sum(axis=1); p = cnt[:, {j}] / n; pbar = cnt[:, {j}].sum() / n.sum()   # the proportion of {one_line(yname)} in each level, and overall',
        'N, k = n.sum(), len(n)']
    frame = _frame_code([y, x, weight, freq], weight, freq)
    plot = _anom_plot(x, xl, _level_names(table, x, xl, None), table, rows, where, table_name, alpha, frame, stats_lines, ni, None,
                      f'Proportion of {yname}', 'Analysis of Means for Proportions', proportion=True)
    return {'levels': lv, 'event': j, 'y_levels': yl, 'pbar': pbar, 'h': h, 'alpha': alpha, 'code': '\n'.join(c), 'plot_code': plot}


@api('bivariate.contingency_ca')
def contingency_ca(table, y, x, rows=None, weight=None, freq=None, alpha=0.05, where=None, table_name='data'):
    """Correspondence Analysis: the singular value decomposition of the
    standardised residuals (P - r c')/sqrt(r c'), the principal inertias
    and the principal coordinates of the X and Y levels."""
    n, xl, yl, df, w, f = _crosstab(table, y, x, rows, weight, freq)
    r, c_ = n.shape
    if min(r, c_) < 2:
        return {'error': 'needs two levels of each variable'}
    N = n.sum()
    P = n / N
    rm, cm = P.sum(1), P.sum(0)
    S = (P - np.outer(rm, cm)) / np.sqrt(np.outer(rm, cm))
    U, s, Vt = np.linalg.svd(S, full_matrices=False)
    k = min(r, c_) - 1
    s = s[:k]
    F = U[:, :k] * s / np.sqrt(rm)[:, None]
    G = Vt.T[:, :k] * s / np.sqrt(cm)[:, None]
    # a sign convention: the largest coordinate of each dimension among the X levels is positive
    for d in range(k):
        if F[np.argmax(np.abs(F[:, d])), d] < 0:
            F[:, d] *= -1
            G[:, d] *= -1
    inertia = s ** 2
    tot = inertia.sum()
    out = {'details': [{'dim': d + 1, 'sv': float(s[d]), 'inertia': float(inertia[d]), 'portion': float(inertia[d] / tot) if tot > 0 else None,
                        'cum': float(inertia[:d + 1].sum() / tot) if tot > 0 else None} for d in range(k)],
           'rows': [{'level': xl[i], 'mass': float(rm[i]), 'c1': float(F[i, 0]), 'c2': float(F[i, 1]) if k > 1 else None} for i in range(r)],
           'cols': [{'level': yl[j], 'mass': float(cm[j]), 'c1': float(G[j, 0]), 'c2': float(G[j, 1]) if k > 1 else None} for j in range(c_)],
           'chisq': float(N * tot)}
    c = _ct_code(table_name, where, y, x, weight, freq, table=table, rows=rows)
    c.append('P = n.to_numpy() / n.to_numpy().sum(); r, c = P.sum(1), P.sum(0); S = (P - np.outer(r, c)) / np.sqrt(np.outer(r, c))')
    c.append('U, s, Vt = np.linalg.svd(S, full_matrices=False); print(s**2)   # principal inertias')
    c.append('print(U * s / np.sqrt(r)[:, None], Vt.T * s / np.sqrt(c)[:, None])   # row and column principal coordinates')
    out['code'] = '\n'.join(c)
    p = _plot_head(table, rows, where, table_name) + _frame_code([y, x, weight, freq], weight, freq) + _counts_code(y, x, xl, yl, weight, freq)
    two = k > 1
    p += [f'xnames, ynames = {J(_level_names(table, x, xl, None))}, {J(_level_names(table, y, yl, None))}',
          'P = cnt / cnt.sum(); rm, cm = P.sum(axis=1), P.sum(axis=0)',
          'S = (P - np.outer(rm, cm)) / np.sqrt(np.outer(rm, cm))   # the standardised residuals',
          'U, sv, Vt = np.linalg.svd(S, full_matrices=False); k = min(cnt.shape) - 1',
          'F = U[:, :k] * sv[:k] / np.sqrt(rm)[:, None]; G = Vt.T[:, :k] * sv[:k] / np.sqrt(cm)[:, None]   # the principal coordinates',
          'for dim in range(k):   # the sign of each dimension: its largest coordinate among the X levels is positive',
          '    if F[np.argmax(np.abs(F[:, dim])), dim] < 0:',
          '        F[:, dim] *= -1; G[:, dim] *= -1',
          'portion = sv[:k] ** 2 / (sv[:k] ** 2).sum()',
          _figure(460, 380),
          f'ax.axhline(0, color="{GREY}", linewidth=0.5); ax.axvline(0, color="{GREY}", linewidth=0.5)',
          f'fy, gy = {"F[:, 1], G[:, 1]" if two else "np.zeros(len(F)), np.zeros(len(G))"}',
          f'ax.scatter(F[:, 0], fy, s=40, color="{BASE}", label={J(x)})',
          f'ax.scatter(G[:, 0], gy, s=40, marker="s", color="{RED}", label={J(y)})',
          'for a, b, t in zip(F[:, 0], fy, xnames):', '    ax.annotate(t, (a, b), textcoords="offset points", xytext=(0, 5), ha="center", va="bottom", fontsize=8)',
          'for a, b, t in zip(G[:, 0], gy, ynames):', '    ax.annotate(t, (a, b), textcoords="offset points", xytext=(0, -5), ha="center", va="top", fontsize=8)',
          'ax.set_xlabel(f"c1 ({100 * portion[0]:.1f}%)")', 'ax.set_ylabel(f"c2 ({100 * portion[1]:.1f}%)")' if two else 'ax.set_ylabel("")',
          'fig.legend(loc="outside lower center", ncols=2, frameon=False, fontsize=8)', 'ax.set_title("Correspondence Analysis")', 'plt.show()']
    out['plot_code'] = '\n'.join(p)
    return out


# ---- Matched Pairs ----------------------------------------------------------------

@api('matchedpairs.analyze')
def matched_pairs(table, y1, y2, group=None, rows=None, alpha=0.05, where=None, table_name='data'):
    """Matched Pairs: the difference y2 - y1 against zero (paired t test,
    Wilcoxon signed rank, sign test), the correlation of the pair, the
    points of the Tukey mean-difference plot, and with a grouping column
    the differences and means compared across the groups."""
    from statsmodels.stats.weightstats import DescrStatsW
    from statsmodels.stats.descriptivestats import sign_test
    if y1 == y2:
        return {'error': 'the two responses are the same column'}
    df = data.frame(table, [y1, y2, group], rows)
    a = df[y1].to_numpy(float)
    b = df[y2].to_numpy(float)
    d = b - a
    m = (a + b) / 2
    n = len(d)
    if n < 2:
        return {'error': 'fewer than two complete pairs'}
    ds = DescrStatsW(d, ddof=1)
    t, p, dof = ds.ttest_mean(0.0)
    lo, hi = ds.tconfint_mean(alpha)
    r = stats.pearsonr(a, b) if n > 2 and np.std(a) > 0 and np.std(b) > 0 else None
    out = {'n': n, 'mean1': float(a.mean()), 'mean2': float(b.mean()), 'diff': float(ds.mean), 'se': float(ds.std_mean), 'sd': float(ds.std),
           'lower': float(lo), 'upper': float(hi), 't': float(t), 'df': float(dof), 'p': float(p), 'p_greater': float(stats.t.sf(t, dof)), 'p_less': float(stats.t.cdf(t, dof)),
           'r': float(r.statistic) if r is not None else None, 'alpha': alpha, 'rows': df.index.to_numpy(), 'd': d, 'm': m}
    dr, k = alike(d, a, b)
    ties = k if not np.array_equal(stats.rankdata(np.abs(dr)), stats.rankdata(np.abs(d))) else None      # (rounding tells some equal differences apart)
    nz = dr[dr != 0]
    if len(nz) >= 1:
        ranks = stats.rankdata(np.abs(nz))
        S = float(np.sum(np.sign(nz) * ranks) / 2)
        wt = stats.wilcoxon(nz) if len(nz) >= 2 else None
        out['wilcoxon'] = {'S': S, 'p_two': float(wt.pvalue) if wt is not None else None,
                           'p_greater': float(stats.wilcoxon(nz, alternative='greater').pvalue) if wt is not None else None,
                           'p_less': float(stats.wilcoxon(nz, alternative='less').pvalue) if wt is not None else None, 'n': len(nz)}
        M, ps = sign_test(dr, 0.0)
        npos = int(np.sum(dr > 0))
        out['sign'] = {'M': float(M), 'p_two': float(ps), 'p_greater': float(stats.binomtest(npos, len(nz), 0.5, alternative='greater').pvalue),
                       'p_less': float(stats.binomtest(npos, len(nz), 0.5, alternative='less').pvalue), 'n_pos': npos, 'n_neg': int(np.sum(dr < 0)), 'n': len(nz)}
    if group:
        gs = df[group]
        if not isinstance(gs.dtype, pd.CategoricalDtype):
            gs = pd.Series(pd.Categorical(gs), index=df.index)
        gs = gs.cat.remove_unused_categories()
        gl = list(gs.cat.categories)
        gc = gs.cat.codes.to_numpy()
        across = []
        for i, lv in enumerate(gl):
            s = gc == i
            across.append({'level': lv, 'count': int(s.sum()), 'diff': float(d[s].mean()), 'mean': float(m[s].mean())})
        out['across'] = across
        if len(gl) >= 2 and all(np.sum(gc == i) >= 1 for i in range(len(gl))) and n > len(gl):
            fd = stats.f_oneway(*[d[gc == i] for i in range(len(gl))])
            fm = stats.f_oneway(*[m[gc == i] for i in range(len(gl))])
            out['across_tests'] = [{'what': 'Mean Difference', 'f': float(fd.statistic), 'dfn': len(gl) - 1, 'dfd': n - len(gl), 'p': float(fd.pvalue)},
                                   {'what': 'Mean Mean', 'f': float(fm.statistic), 'dfn': len(gl) - 1, 'dfd': n - len(gl), 'p': float(fm.pvalue)}]
        out['group_levels'] = gl
        out['group_code'] = gc
    c = _head(table_name, where, ['from scipy import stats', 'from statsmodels.stats.descriptivestats import sign_test'], table=table, rows=rows)
    c.append(f'd = df[[{J(y1)}, {J(y2)}{", " + J(group) if group else ""}]].dropna(); dif = d[{J(y2)}] - d[{J(y1)}]')
    c.append(f'print(stats.ttest_rel(d[{J(y2)}], d[{J(y1)}]))   # the paired t test of {y2} - {y1}')
    if ties is None:
        c.append('print(stats.wilcoxon(dif[dif != 0]), sign_test(dif, 0))   # Wilcoxon signed rank, sign test (M, p)')
    else:
        c.append(f'dr = dif.round({ties})   # the same difference of decimal numbers is a tie, though rounding tells the two apart')
        c.append('print(stats.wilcoxon(dr[dr != 0]), sign_test(dr, 0))   # Wilcoxon signed rank, sign test (M, p)')
    c.append(f'print(stats.pearsonr(d[{J(y1)}], d[{J(y2)}]))')
    if group:
        c.append(f'print(stats.f_oneway(*[g for _, g in dif.groupby(d[{J(group)}])]))   # the mean difference across the groups')
    out['code'] = '\n'.join(c)
    out['plot_code'], out['row_code'] = _mp_plot_codes(table, rows, where, table_name, y1, y2, group, out.get('group_levels'), alpha)
    return out


def _mp_plot_codes(table, rows, where, table_name, y1, y2, group, levels, alpha):
    """Matched Pairs' two graphs as matplotlib code: the Tukey mean-difference
    plot (Plot Dif by Mean: each pair's difference against its mean, the
    mean difference and its confidence interval; the points coloured by
    group) and the differences by row (Plot Dif by Row)."""
    names = [c for c in dict.fromkeys((y1, y2, group)) if c]

    def head(imports=()):
        return _plot_head(table, rows, where, table_name, imports) + [
            f'd = df[{J(names)}].dropna()   # the complete pairs{", with a group" if group else ""}, as the report takes them',
            f'a, b = d[{J(y1)}].to_numpy(float), d[{J(y2)}].to_numpy(float)',
            'dif, mean = b - a, (a + b) / 2   # each pair\'s difference and mean']
    lv = f'{100 * (1 - alpha):g}%'
    p = head(['from statsmodels.stats.weightstats import DescrStatsW']) + ['ds = DescrStatsW(dif, ddof=1)',
                f'lower, upper = ds.tconfint_mean({alpha!r})   # the {one_line(lv)} confidence interval of the mean difference',
                _figure(480, 360)]
    if group:
        p += [f'levels = [{", ".join(_lvcode(v) for v in levels or [])}]   # the levels of {group} in these pairs, in the table\'s order',
              f'palette = {J(PALETTE)}',
              'color_of = {v: palette[i % len(palette)] for i, v in enumerate(levels)}',
              f'ax.scatter(mean, dif, s=18, color=[color_of[v] for v in d[{J(group)}]])   # each pair in the colour of its group']
    else:
        p.append(f'ax.scatter(mean, dif, s=18, color="{BASE}")')
    p += [f'ax.axhline(0, color="{GREY}", linewidth=0.72)',
          f'ax.axhline(ds.mean, color="{RED}", linewidth=1.15)   # the mean difference',
          f'ax.axhline(lower, color="{RED}", linewidth=0.72, linestyle="--")   # and its {one_line(lv)} confidence interval',
          f'ax.axhline(upper, color="{RED}", linewidth=0.72, linestyle="--")',
          f'ax.set_xlabel({J(f"Mean: ({y1}+{y2})/2")})', f'ax.set_ylabel({J(f"Difference: {y2}-{y1}")})',
          f'ax.set_title({J(f"{y2}-{y1} by mean")})', 'plt.show()']
    r = head() + [_figure(420, 300),
                f'ax.scatter(d.index + 1, dif, s=18, color="{BASE}")   # each pair at its row number',
                f'ax.axhline(dif.mean(), color="{RED}", linewidth=1)   # the mean difference',
                'ax.set_xlabel("Row")', f'ax.set_ylabel({J(f"Difference: {y2}-{y1}")})', f'ax.set_title({J(f"{y2}-{y1} by row")})', 'plt.show()']
    return '\n'.join(p), '\n'.join(r)


def _pairs_of(table, y1, y2, rows):
    df = data.frame(table, [y1, y2], rows)
    a = df[y1].to_numpy(float)
    b = df[y2].to_numpy(float)
    return a, b, b - a


@api('matchedpairs.effect')
def matched_effect(table, y1, y2, rows=None, alpha=0.05, where=None, table_name='data'):
    """Effect Size of the paired difference y2 − y1: Cohen's d_z = mean
    difference/SD of the differences, with the exact interval from the
    noncentral t of the paired t (δ_z = λ/√n), Hedges' g_z = J(n − 1)·d_z,
    and d_av = mean difference/√((s₁² + s₂²)/2), comparable with a
    two-group d (Cumming 2012; Lakens 2013), with Bonett's (2008)
    interval."""
    if y1 == y2:
        return {'error': 'the two responses are the same column'}
    a, b, d = _pairs_of(table, y1, y2, rows)
    n = len(d)
    if n < 3:
        return {'error': 'fewer than three complete pairs'}
    sd = float(np.std(d, ddof=1))
    v1, v2 = float(np.var(a, ddof=1)), float(np.var(b, ddof=1))
    if not sd > 0 or not (v1 + v2) > 0:
        return {'error': 'the differences do not vary: no standardized effect'}
    dz = float(d.mean()) / sd
    rows_out = smd_rows(dz, dz * math.sqrt(n), n - 1, 1 / math.sqrt(n), alpha, names=("Cohen's d_z", "Hedges' g_z"))
    rho = float(np.corrcoef(a, b)[0, 1]) if v1 > 0 and v2 > 0 else 0.0
    dav = float(d.mean()) / math.sqrt((v1 + v2) / 2)
    se = bonett_se(dav, v1, v2, n, n, r=rho)
    z = float(stats.norm.ppf(1 - alpha / 2))
    rows_out.append({'effect': "Cohen's d_av", 'estimate': dav, 'lower': dav - z * se, 'upper': dav + z * se, 'method': 'Bonett (2008)', 'se': se})
    lv = f'{100 * (1 - alpha):g}%'
    t_ = _tab([col('effect', 'Effect Size', 'text'), col('estimate', 'Estimate'), col('lower', f'Lower {lv}'), col('upper', f'Upper {lv}'),
               col('method', 'Interval', 'text'), col('se', 'Std Err', hidden=True)], rows_out)
    out = {'table': t_, 'n': n, 'r': rho, 'sd_diff': sd, 'alpha': alpha}
    c = _head(table_name, where, ['from scipy import stats, optimize, special'], table=table, rows=rows)
    c.append(f'd = df[[{J(y1)}, {J(y2)}]].dropna(); a, b = d[{J(y1)}].to_numpy(), d[{J(y2)}].to_numpy(); dif = b - a; n = len(dif)')
    c.append(NCP_T_CODE)
    c.append(f'dz = dif.mean() / dif.std(ddof=1); t = dz * np.sqrt(n); lo, hi = ncp(t, n - 1, {1 - alpha / 2!r}) / np.sqrt(n), ncp(t, n - 1, {alpha / 2!r}) / np.sqrt(n)')
    c.append('J = np.exp(special.gammaln((n - 1) / 2) - 0.5 * np.log((n - 1) / 2) - special.gammaln((n - 2) / 2))   # Hedges\' exact correction')
    c.append("print(dz, lo, hi, J * dz)   # Cohen's d_z with its exact interval (noncentral t), Hedges' g_z")
    c.append('v1, v2, r = a.var(ddof=1), b.var(ddof=1), np.corrcoef(a, b)[0, 1]; s2 = (v1 + v2) / 2; dav = dif.mean() / np.sqrt(s2)')
    c.append('se = np.sqrt(dav**2 * (v1**2 + v2**2 + 2*r**2*v1*v2) / (8*(n - 1)*s2**2) + (v1 + v2 - 2*r*np.sqrt(v1*v2)) / ((n - 1)*s2))   # Bonett (2008)')
    c.append(f'z = stats.norm.ppf({1 - alpha / 2!r}); print(dav, dav - z*se, dav + z*se)   # d_av with Bonett\'s interval')
    out['code'] = '\n'.join(c)
    return out


@api('matchedpairs.bayes')
def matched_bayes(table, y1, y2, r=JZS_R, rows=None, alpha=0.05, where=None, table_name='data'):
    """Bayes Factor of the paired t test (Rouder et al. 2009): the
    differences y2 − y1 as one sample, a Cauchy(0, r) prior on δ = mean
    difference/SD under the alternative; two-sided and one-sided."""
    if y1 == y2:
        return {'error': 'the two responses are the same column'}
    if not (r and r > 0):
        return {'error': 'the scale of the Cauchy prior must be positive'}
    a, b, d = _pairs_of(table, y1, y2, rows)
    n = len(d)
    if n < 2:
        return {'error': 'fewer than two complete pairs'}
    sd = float(np.std(d, ddof=1))
    if not sd > 0:
        return {'error': 'the differences do not vary: no t statistic'}
    t = float(d.mean()) / (sd / math.sqrt(n))
    rows_out = jzs_rows(t, n, n - 1, r, ['δ ≠ 0', f'δ > 0 ({y2} higher)', f'δ < 0 ({y2} lower)'])
    out = {'table': _bf_table(rows_out), 't': t, 'n': n, 'df': n - 1, 'r': r}
    c = _head(table_name, where, ['from scipy import special, stats'], table=table, rows=rows)
    c.append(f'd = df[[{J(y1)}, {J(y2)}]].dropna(); dif = d[{J(y2)}] - d[{J(y1)}]; n = len(dif)')
    c.append('t = stats.ttest_1samp(dif, 0).statistic   # the paired t')
    c += jzs_code('n - 1', r, 'δ ≠ 0, δ > 0, δ < 0')
    out['code'] = '\n'.join(c)
    return out


def _binary_text(table, columns, rows):
    """The responses as text (12.0 as 12, missing as None) and the values
    found, in the order of the columns' levels (numbers ascending)."""
    df = data.frame(table, columns, rows, dropna=False)
    txt, order = {}, []
    for c in columns:
        s = df[c]
        if isinstance(s.dtype, pd.CategoricalDtype):
            t = pd.Series([None if pd.isna(v) else _lvtext(v) for v in s.astype(object)], index=s.index, dtype=object)
            cand = [_lvtext(v) for v in s.cat.categories]
        else:
            vals = s.to_numpy(float)
            t = pd.Series([_lvtext(float(v)) if np.isfinite(v) else None for v in vals], index=s.index, dtype=object)
            cand = [_lvtext(float(v)) for v in np.unique(vals[np.isfinite(vals)])]
        present = set(t.dropna())
        order += [v for v in cand if v in present and v not in order]
        txt[c] = t
    return pd.DataFrame(txt), order


@api('matchedpairs.binary')
def matched_binary(table, columns, success=None, exact=True, correction=False, rows=None, alpha=0.05, where=None, table_name='data'):
    """Matched Pairs with binary responses: Cochran's Q test that every
    column has the same probability of the success level (statsmodels
    cochrans_q, on the rows with every response), and McNemar's test for
    each pair of columns (statsmodels mcnemar, each pair on its own complete
    rows): the chi-square, with or without the continuity correction, and
    the exact binomial test."""
    from statsmodels.stats.contingency_tables import cochrans_q, mcnemar
    from statsmodels.stats.multitest import multipletests
    cols = list(dict.fromkeys(c for c in columns if c))
    if len(cols) < 2:
        return {'error': 'Cochran\'s Q and McNemar\'s test need two or more responses'}
    T, order = _binary_text(table, cols, rows)
    if len(order) > 2:
        return {'error': f'Cochran\'s Q and McNemar\'s test take binary responses: these columns hold {len(order)} different values'}
    if len(order) < 2:
        return {'error': 'every response has the same value: there is nothing to compare'}
    succ = _lvtext(success) if success is not None and _lvtext(success) in order else order[-1]
    fail = order[0] if order[1] == succ else order[1]
    notes = []
    comp = T.notna().all(axis=1).to_numpy()
    X = (T[comp] == succ).astype(int).to_numpy()
    n, k = X.shape
    colsum, rowsum = X.sum(0), X.sum(1)
    columns_out = [{'column': c, 'n': n, 'count': int(colsum[i]), 'prop': float(colsum[i] / n) if n else None} for i, c in enumerate(cols)]
    discordant = int(np.sum((rowsum > 0) & (rowsum < k)))
    q = None
    if n < 2:
        notes.append('Fewer than two rows have every response: no Cochran\'s Q test.')
    elif discordant == 0:
        notes.append('No row has both outcomes, so every column has the same proportion: Cochran\'s Q is not defined (0/0).')
    else:
        r = cochrans_q(X, return_object=True)
        q = {'q': float(r.statistic), 'df': int(r.df), 'p': float(r.pvalue), 'n': n, 'k': k, 'discordant': discordant}
    pairs = []
    for i in range(k):
        for j in range(i + 1, k):
            a, b = T[cols[i]], T[cols[j]]
            ok = (a.notna() & b.notna()).to_numpy()
            xa = (a[ok] == succ).to_numpy()
            xb = (b[ok] == succ).to_numpy()
            m = int(ok.sum())
            n11, n10, n01, n00 = int(np.sum(xa & xb)), int(np.sum(xa & ~xb)), int(np.sum(~xa & xb)), int(np.sum(~xa & ~xb))
            row = {'i': i, 'j': j, 'n': m, 'n11': n11, 'n10': n10, 'n01': n01, 'n00': n00,
                   'p1': float(xa.mean()) if m else None, 'p2': float(xb.mean()) if m else None, 'diff': float(xb.mean() - xa.mean()) if m else None,
                   'chisq': None, 'p': None, 'p_exact': None}
            if m and n10 + n01 == 0:
                # statsmodels divides by n10 + n01: without a discordant pair
                # the statistic is 0/0 (or 1/0 with the correction)
                row.update({'chisq': 0.0, 'p': 1.0, 'p_exact': 1.0})
                notes.append(f'{cols[i]} and {cols[j]}: no discordant pair, so the proportions are equal (χ² = 0, p = 1).')
            elif m:
                tab = np.array([[n11, n10], [n01, n00]], float)
                if correction and n10 == n01:
                    row.update({'chisq': 0.0, 'p': 1.0})   # R's convention; statsmodels gives (0 - 1)²/(b + c)
                else:
                    mc = mcnemar(tab, exact=False, correction=bool(correction))
                    row.update({'chisq': float(mc.statistic), 'p': float(mc.pvalue)})
                row['p_exact'] = float(mcnemar(tab, exact=True).pvalue)
            pairs.append(row)
    key = 'p_exact' if exact else 'p'
    ps = [p_[key] for p_ in pairs if p_[key] is not None]
    if len(ps) > 1:
        adj = iter(multipletests(ps, method='holm')[1])
        for p_ in pairs:
            if p_[key] is not None:
                p_['p_holm'] = float(next(adj))
    out = {'columns': columns_out, 'cochran': q, 'pairs': pairs, 'success': succ, 'failure': fail, 'values': order, 'exact': bool(exact),
           'correction': bool(correction), 'n_complete': n, 'notes': notes, 'names': cols}
    # the code: the success indicator of each column, then the tests
    def is_succ(c, frame='d'):
        num = data.meta(table, c).get('dataType') == 'numeric'
        lit = _lvcode(float(succ)) if num else J(succ)
        return f'({frame}[{J(c)}] == {lit})'
    c = _head(table_name, where, ['from statsmodels.stats.contingency_tables import cochrans_q, mcnemar'], table=table, rows=rows)
    c.append(f'd = df[[{", ".join(J(v) for v in cols)}]].dropna()')
    c.append(f'X = pd.DataFrame({{{", ".join(f"{J(v)}: {is_succ(v)}" for v in cols)}}}).astype(int)   # 1: {one_line(succ)}')
    c.append('print(cochrans_q(X.to_numpy()))   # Q, DF and p on the rows with every response')
    c.append(f'dd = df[[{J(cols[0])}, {J(cols[1])}]].dropna()   # one pair on its own complete rows; the same for each pair')
    c.append(f't = pd.crosstab({is_succ(cols[0], "dd")}, {is_succ(cols[1], "dd")}).reindex(index=[True, False], columns=[True, False], fill_value=0).to_numpy()')
    c.append(f'print(mcnemar(t, exact=False, correction={bool(correction)}), mcnemar(t, exact=True))   # chi-square, exact binomial')
    out['code'] = '\n'.join(c)
    return out
