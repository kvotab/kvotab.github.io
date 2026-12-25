"""Distribution: one column at a time.

Continuous columns: moments, JMP's quantiles, normality tests, tests of the
mean and the standard deviation, fitted distributions with standard errors,
process capability, and for counts the test of a Poisson rate (with an
exposure). Categorical columns: frequencies with confidence intervals by a
choice of method, and a test of hypothesised probabilities.

The statistics are statsmodels' where it has them (DescrStatsW, the
normality tests, GenericLikelihoodModel for the standard errors of a fit,
proportion_confint) and scipy's otherwise (Shapiro-Wilk, Wilcoxon, the
distribution families).
"""
import json
import math
import warnings

import numpy as np
import pandas as pd
from scipy import optimize, special, stats
from statsmodels.base.model import GenericLikelihoodModel
from statsmodels.tools.sm_exceptions import HessianInversionWarning
from statsmodels.stats.diagnostic import lilliefors, normal_ad
from statsmodels.stats.proportion import proportion_confint
from statsmodels.stats.stattools import jarque_bera
from statsmodels.stats.weightstats import DescrStatsW

from . import data
from .registry import api
from .util import alike, code_head, is_date, is_time, level_index, level_lines, rows_code, source_of

# JMP's quantiles, top down.
QUANTILES = [(1.0, 'maximum'), (0.995, ''), (0.975, ''), (0.90, ''), (0.75, 'quartile'), (0.50, 'median'),
             (0.25, 'quartile'), (0.10, ''), (0.025, ''), (0.005, ''), (0.0, 'minimum')]


def _values(table_id, column, rows, weight=None, freq=None):
    df = data.frame(table_id, [column, weight, freq], rows, as_category=False)
    df, w = data.weights(df, table_id, weight, freq)
    x = df[column].to_numpy(float)
    ok = np.isfinite(x)
    return x[ok], w[ok], df.index.to_numpy()[ok]


def _n_missing(table_id, column, rows):
    v = data.raw(table_id, column, rows)
    return int(np.sum(~np.isfinite(v.astype(float))))


# ---- the graphs as matplotlib code -----------------------------------------
# Under each graph the report shows Python that draws it with matplotlib from
# a CSV export of the table, as the other code does: the report's rows, the
# light theme's colours, the graph's size at 100 pixels an inch.
BASE, BAR, RED = '#2f6690', '#8fa9c2', '#b0413e'
PALETTE = ['#2f6690', '#d9822b', '#3a7d44', '#b0413e', '#6c5b7b', '#1f9e89', '#c0a000', '#8c564b', '#e377c2', '#7f7f7f', '#17becf', '#9467bd']


def _plot_head(table_name, imports=()):
    return [code_head(table_name, ['import matplotlib.pyplot as plt', *imports])]


def _rows_text(table, rows):
    """rows_code as text to go after a code head ('' when the report has
    every row): the statistics' code keeps the report's rows too."""
    return ''.join('\n' + line for line in rows_code(table, rows))


@api('distribution.continuous')
def continuous(table, column, rows=None, weight=None, freq=None, alpha=0.05, table_name='data'):
    x, w, _ = _values(table, column, rows, weight, freq)
    n = len(x)
    out = {'column': column, 'n_rows': n, 'n_missing': _n_missing(table, column, rows)}
    if n == 0:
        out['error'] = 'no non-missing values'
        return out
    d = DescrStatsW(x, weights=w, ddof=1)
    weighted = weight is not None or freq is not None
    mean, sd = float(d.mean), float(d.std) if n > 1 else float('nan')
    se = float(d.std_mean) if n > 1 else float('nan')
    lo, hi = d.tconfint_mean(alpha) if n > 1 else (float('nan'), float('nan'))
    if weighted:
        qv = d.quantile([p for p, _ in QUANTILES], return_pandas=False)
    else:
        qv = np.quantile(x, [p for p, _ in QUANTILES], method='weibull')
    quant = [{'p': p, 'label': lab, 'value': float(v)} for (p, lab), v in zip(QUANTILES, qv)]
    moments = {
        'mean': mean, 'sd': sd, 'se': se, 'lower': float(lo), 'upper': float(hi), 'n': float(d.sum_weights),
        'sum_w': float(np.sum(w)), 'sum': float(np.sum(w * x)), 'var': float(d.var) if n > 1 else float('nan'),
        'cv': 100 * sd / mean if mean else float('nan'), 'min': float(np.min(x)), 'max': float(np.max(x)),
        'median': float(np.quantile(x, 0.5, method='weibull')) if not weighted else float(d.quantile([0.5], return_pandas=False)[0]),
        'range': float(np.max(x) - np.min(x)),
    }
    moments['iqr'] = quant[4]['value'] - quant[6]['value']
    if not weighted and n > 2:
        moments['skewness'] = float(stats.skew(x, bias=False))
    if not weighted and n > 3:
        moments['kurtosis'] = float(stats.kurtosis(x, bias=False))
    moments.update(_more_stats(x, w, weighted, mean))
    out['moments'] = moments
    out['quantiles'] = quant
    out['alpha'] = alpha
    out['normality'] = _normality(x) if not weighted else None
    c = [code_head(table_name, ['from statsmodels.stats.weightstats import DescrStatsW']) + _rows_text(table, rows),
         f'x = df[{json.dumps(column)}].dropna()']
    if weighted:
        wexpr = ' * '.join(f'df[{json.dumps(v)}]' for v in (weight, freq) if v)
        c.append(f'd = DescrStatsW(x, weights=({wexpr}).loc[x.index], ddof=1)')
    else:
        c.append('d = DescrStatsW(x, ddof=1)')
    c += ['print(d.mean, d.std, d.std_mean, d.tconfint_mean(alpha=%g))' % alpha,
          'print(np.quantile(x, [1, .995, .975, .9, .75, .5, .25, .1, .025, .005, 0], method="weibull"))']
    out['code'] = '\n'.join(c)
    return out


def _more_stats(x, w, weighted, mean):
    """The rest of JMP's Customize Summary Statistics: sums of squares,
    counts, robust and trimmed estimates, the shortest half."""
    n = len(x)
    out = {'n_zero': int(np.sum(x == 0)), 'n_unique': int(len(np.unique(x))),
           'uss': float(np.sum(w * x * x)), 'css': float(np.sum(w * (x - mean) ** 2))}
    if not weighted:
        xs = np.sort(x)
        out['geomean'] = float(stats.gmean(x)) if np.all(x > 0) else None
        out['trimmed'] = float(stats.trim_mean(x, 0.05)) if n > 2 else None
        med = float(np.median(x))
        out['mad'] = float(np.median(np.abs(x - med)))
        vals, counts = np.unique(x, return_counts=True)
        out['mode'] = float(vals[np.argmax(counts)])
        out['mode_count'] = int(counts.max())
        out['autocorr'] = float(np.corrcoef(x[:-1], x[1:])[0, 1]) if n > 2 and np.std(x) > 0 else None
        # the shortest interval that holds half the values
        h = n // 2 + 1 if n > 1 else 1
        if n > 1:
            widths = xs[h - 1:] - xs[:n - h + 1]
            i = int(np.argmin(widths))
            out['shortest_half'] = [float(xs[i]), float(xs[i + h - 1])]
        try:
            from statsmodels.robust.scale import Huber
            if n >= 5 and np.std(x) > 0:
                loc, scale = Huber()(x)
                out['robust_mean'] = float(np.asarray(loc).item())
                out['robust_sd'] = float(np.asarray(scale).item())
        except Exception:
            pass
    return out


@api('distribution.intervals')
def intervals(table, column, rows=None, alpha=0.05, k_future=1, coverage=0.90, table_name='data'):
    """Prediction interval for k future values and a two-sided normal
    tolerance interval (Howe's k factor), as JMP's Prediction Interval and
    Tolerance Interval."""
    x, _, _ = _values(table, column, rows)
    n = len(x)
    if n < 2:
        return {'error': 'fewer than two values'}
    m, s = float(np.mean(x)), float(np.std(x, ddof=1))
    k = max(1, int(k_future))
    # Bonferroni over k future values, as JMP does for individual values
    t = stats.t.ppf(1 - alpha / (2 * k), n - 1)
    half = t * s * math.sqrt(1 + 1 / n)
    # the mean of k future values
    tm = stats.t.ppf(1 - alpha / 2, n - 1)
    half_m = tm * s * math.sqrt(1 / k + 1 / n)
    # tolerance: covers `coverage` of the population with confidence 1-alpha
    z = stats.norm.ppf((1 + coverage) / 2)
    chi = stats.chi2.ppf(alpha, n - 1)
    ktol = z * math.sqrt((n - 1) * (1 + 1 / n) / chi)
    return {'n': n, 'mean': m, 'sd': s, 'alpha': alpha, 'k': k, 'coverage': coverage,
            'prediction': {'lower': m - half, 'upper': m + half},
            'prediction_mean': {'lower': m - half_m, 'upper': m + half_m},
            'prediction_sd': {'lower': s * math.sqrt(stats.f.ppf(alpha / 2, k - 1, n - 1)) if k > 1 else None,
                              'upper': s * math.sqrt(stats.f.ppf(1 - alpha / 2, k - 1, n - 1)) if k > 1 else None},
            'tolerance': {'lower': m - ktol * s, 'upper': m + ktol * s, 'k': ktol},
            'code': '\n'.join([code_head(table_name, ['from scipy import stats']) + _rows_text(table, rows),
                               f'x = df[{json.dumps(column)}].dropna().to_numpy(); n, m, s = len(x), x.mean(), x.std(ddof=1)',
                               f't = stats.t.ppf(1 - {alpha}/(2*{k}), n - 1); print(m - t*s*np.sqrt(1 + 1/n), m + t*s*np.sqrt(1 + 1/n))   # prediction',
                               f'k = stats.norm.ppf((1 + {coverage})/2) * np.sqrt((n - 1)*(1 + 1/n)/stats.chi2.ppf({alpha}, n - 1)); print(m - k*s, m + k*s)   # tolerance (Howe)'])}


@api('distribution.equivalence')
def equivalence(table, column, rows=None, low=None, upp=None, alpha=0.05, table_name='data'):
    """Two one-sided t tests that the mean lies between low and upp."""
    x, _, _ = _values(table, column, rows)
    if len(x) < 2 or low is None or upp is None or not low < upp:
        return {'error': 'need two values and a lower bound below the upper'}
    d = DescrStatsW(x, ddof=1)
    p, lower, upper = d.ttost_mean(low, upp)
    return {'low': low, 'upp': upp, 'p': float(p), 'alpha': alpha, 'mean': float(d.mean),
            'lower': {'t': float(lower[0]), 'p': float(lower[1]), 'df': float(lower[2])},
            'upper': {'t': float(upper[0]), 'p': float(upper[1]), 'df': float(upper[2])},
            'ci': [float(v) for v in d.tconfint_mean(2 * alpha)],
            'code': '\n'.join([code_head(table_name, ['from statsmodels.stats.weightstats import DescrStatsW']) + _rows_text(table, rows),
                               f'x = df[{json.dumps(column)}].dropna()',
                               f'print(DescrStatsW(x, ddof=1).ttost_mean({low!r}, {upp!r}))   # p, (t, p, df) lower, (t, p, df) upper'])}


def _normality(x):
    n = len(x)
    res = []
    if 3 <= n <= 5000:
        w, p = stats.shapiro(x)
        res.append({'test': 'Shapiro-Wilk W', 'stat': float(w), 'p': float(p)})
    if n >= 8:
        a2, p = normal_ad(x)
        res.append({'test': 'Anderson-Darling A²', 'stat': float(a2), 'p': float(p)})
        ks, p = lilliefors(x, dist='norm', pvalmethod='table')
        res.append({'test': 'Lilliefors (Kolmogorov-Smirnov) D', 'stat': float(ks), 'p': float(p)})
        jb, p, _, _ = jarque_bera(x)
        res.append({'test': 'Jarque-Bera', 'stat': float(jb), 'p': float(p)})
    return res


@api('distribution.qq')
def qq(table, column, rows=None, prob_axis=False, table_name='data'):
    """Normal quantile plot: each value against Φ⁻¹(r/(n+1)), as JMP.
    prob_axis: the page's Show Probability Axis (for the graph's code)."""
    x, _, idx = _values(table, column, rows)
    order = np.argsort(x, kind='stable')
    n = len(x)
    r = stats.rankdata(x[order], method='average')
    z = stats.norm.ppf(r / (n + 1))
    mean, sd = float(np.mean(x)), float(np.std(x, ddof=1)) if n > 1 else 0.0
    c = _plot_head(table_name, ['from scipy import stats'])
    c += rows_code(table, rows)
    c += [f'x = np.sort(df[{json.dumps(column)}].dropna().to_numpy())',
          'z = stats.norm.ppf(stats.rankdata(x) / (len(x) + 1))   # each value\'s normal quantile, Φ⁻¹(r/(n+1)) with r its rank',
          'm, s = x.mean(), x.std(ddof=1)',
          'fig, ax = plt.subplots(figsize=(3.8, 3.0), layout="constrained")',
          f'ax.scatter(z, x, s=18, color="{BASE}")',
          f'ax.plot([z.min(), z.max()], [m + s * z.min(), m + s * z.max()], color="{RED}", linewidth=1)   # the normal with the sample mean and standard deviation']
    if prob_axis:
        c += ['p = [0.01, 0.05, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.99]',
              'ax.set_xticks(stats.norm.ppf(p), [str(v) for v in p])   # Show Probability Axis',
              'ax.set_xlabel("Normal Quantile Plot (probability)")']
    else:
        c.append('ax.set_xlabel("Normal Quantile")')
    c += [f'ax.set_ylabel({json.dumps(column)})', f'ax.set_title({json.dumps(column + " normal quantile plot")})', 'plt.show()']
    return {'x': x[order].tolist(), 'z': z.tolist(), 'rows': idx[order].tolist(), 'mean': mean, 'sd': sd, 'plot_code': '\n'.join(c)}


@api('distribution.test_mean')
def test_mean(table, column, rows=None, mu=0.0, sigma=None, wilcoxon=True, weight=None, freq=None, table_name='data'):
    x, w, _ = _values(table, column, rows, weight, freq)
    n = len(x)
    if n < 2:
        return {'error': 'fewer than two values'}
    d = DescrStatsW(x, weights=w, ddof=1)
    t, p2, df = d.ttest_mean(mu)
    res = {'mu': mu, 'mean': float(d.mean), 'sd': float(d.std), 'n': float(d.sum_weights), 'df': float(df)}
    res['t'] = {'stat': float(t), 'p_two': float(p2), 'p_greater': float(stats.t.sf(t, df)), 'p_less': float(stats.t.cdf(t, df))}
    if sigma:
        z = (d.mean - mu) / (sigma / math.sqrt(d.sum_weights))
        res['z'] = {'stat': float(z), 'sigma': sigma, 'p_two': float(2 * stats.norm.sf(abs(z))), 'p_greater': float(stats.norm.sf(z)), 'p_less': float(stats.norm.cdf(z))}
    ties = None
    if wilcoxon and weight is None and freq is None:
        raw = x - mu
        dif, k = alike(raw, x, [mu])
        if not np.array_equal(stats.rankdata(np.abs(dif)), stats.rankdata(np.abs(raw))):
            ties = k      # (rounding tells some equal differences apart: the shown code rounds them too)
        dif = dif[dif != 0]
        if len(dif) >= 2:
            wr = stats.wilcoxon(dif)
            ranks = stats.rankdata(np.abs(dif))
            s = float(np.sum(np.sign(dif) * ranks) / 2)  # JMP's signed-rank statistic
            res['wilcoxon'] = {'stat': s, 'W': float(wr.statistic), 'p_two': float(wr.pvalue),
                               'p_greater': float(stats.wilcoxon(dif, alternative='greater').pvalue),
                               'p_less': float(stats.wilcoxon(dif, alternative='less').pvalue)}
    res['code'] = '\n'.join([code_head(table_name, ['from statsmodels.stats.weightstats import DescrStatsW', 'from scipy import stats']) + _rows_text(table, rows),
                             f'x = df[{json.dumps(column)}].dropna()',
                             f'print(DescrStatsW(x, ddof=1).ttest_mean({mu!r}))   # t, p (two-sided), df',
                             f'dif = x - {mu!r}' if ties is None else
                             f'dif = (x - {mu!r}).round({ties})   # rounded: the same difference of decimal numbers is a tie, though rounding tells the two apart',
                             'print(stats.wilcoxon(dif[dif != 0]))'])
    return res


def _weighted_lines(column, weight, freq):
    """The code lines that read the column (and its weights) as the report does."""
    cols = [v for v in (column, weight, freq) if v]
    lines = [f'd = df[[{", ".join(json.dumps(v) for v in cols)}]].dropna()']
    if weight or freq:
        wexpr = ' * '.join(f'd[{json.dumps(v)}]' for v in (weight, freq) if v)
        lines.append(f'd = d[{wexpr} > 0]; ds = DescrStatsW(d[{json.dumps(column)}], weights={wexpr}, ddof=1)')
    else:
        lines.append(f'ds = DescrStatsW(d[{json.dumps(column)}], ddof=1)')
    lines.append('m, s, n = ds.mean, ds.std, ds.sum_weights')
    return lines


@api('distribution.effect')
def effect(table, column, rows=None, mu=0.0, weight=None, freq=None, alpha=0.05, table_name='data'):
    """Effect Size of Test Mean: Cohen's d = (mean − μ₀)/s with the exact
    interval from the noncentral t of the t test (δ = λ/√n; Steiger and
    Fouladi 1997), and Hedges' g = J(n − 1)·d (Hedges 1981). With Weight or
    Freq, n is the sum of the weights, as in the t test."""
    from .bivariate import NCP_T_CODE, _es_table, smd_rows
    x, w, _ = _values(table, column, rows, weight, freq)
    if len(x) < 2:
        return {'error': 'fewer than two values'}
    d = DescrStatsW(x, weights=w, ddof=1)
    n, sd = float(d.sum_weights), float(d.std)
    if not n > 2:
        return {'error': 'Hedges\' g needs more than two values'}
    if not sd > 0:
        return {'error': 'the values do not vary: no standardized effect'}
    dd = (float(d.mean) - mu) / sd
    rows_out = smd_rows(dd, dd * math.sqrt(n), n - 1, 1 / math.sqrt(n), alpha)
    out = {'table': _es_table(rows_out, alpha), 'mu': mu, 'n': n, 'sd': sd, 'alpha': alpha, 'j': rows_out[1]['j']}
    c = [code_head(table_name, ['from statsmodels.stats.weightstats import DescrStatsW', 'from scipy import stats, optimize, special']) + _rows_text(table, rows)]
    c += _weighted_lines(column, weight, freq)
    c.append(NCP_T_CODE)
    c.append(f'd_ = (m - {mu!r}) / s; t = d_ * np.sqrt(n); lo, hi = ncp(t, n - 1, {1 - alpha / 2!r}) / np.sqrt(n), ncp(t, n - 1, {alpha / 2!r}) / np.sqrt(n)')
    c.append('J = np.exp(special.gammaln((n - 1) / 2) - 0.5 * np.log((n - 1) / 2) - special.gammaln((n - 2) / 2))   # Hedges\' exact correction')
    c.append("print(d_, lo, hi, J * d_, J * lo, J * hi)   # Cohen's d with its exact interval (noncentral t), Hedges' g = J d")
    out['code'] = '\n'.join(c)
    return out


@api('distribution.bayes_t')
def bayes_t(table, column, rows=None, mu=0.0, r=None, weight=None, freq=None, table_name='data'):
    """Bayes Factor of Test Mean (Rouder et al. 2009): the t of the mean
    against μ₀, a Cauchy(0, r) prior on δ = (μ − μ₀)/σ under the
    alternative (r = √2/2 by default); two-sided and one-sided."""
    from .bivariate import JZS_R, _bf_table, jzs_code, jzs_rows
    r = JZS_R if r is None else r
    if not r > 0:
        return {'error': 'the scale of the Cauchy prior must be positive'}
    x, w, _ = _values(table, column, rows, weight, freq)
    if len(x) < 2:
        return {'error': 'fewer than two values'}
    d = DescrStatsW(x, weights=w, ddof=1)
    n, sd = float(d.sum_weights), float(d.std)
    if not sd > 0:
        return {'error': 'the values do not vary: no t statistic'}
    t = (float(d.mean) - mu) / (sd / math.sqrt(n))
    rows_out = jzs_rows(t, n, n - 1, r, [f'mean {s} {mu:.15g}' for s in '≠><'])
    out = {'table': _bf_table(rows_out), 't': t, 'n': n, 'df': n - 1, 'r': r, 'mu': mu}
    c = [code_head(table_name, ['from statsmodels.stats.weightstats import DescrStatsW', 'from scipy import special']) + _rows_text(table, rows)]
    c += _weighted_lines(column, weight, freq)
    c.append(f't = (m - {mu!r}) / (s / np.sqrt(n))')
    c += jzs_code('n - 1', r, 'two-sided, mean above, mean below')
    out['code'] = '\n'.join(c)
    return out


def _lit(v):
    """A level as a Python literal: 12.0 as 12, text quoted."""
    if isinstance(v, (int, float, np.integer, np.floating)) and not isinstance(v, bool):
        f = float(v)
        return str(int(f)) if f.is_integer() else repr(f)
    return json.dumps(str(v))


def log_beta_cdf(x, a, b):
    """The logarithm of the beta distribution's cdf, also where it is below the
    smallest number of the computer: the series of the incomplete beta function."""
    p = special.betainc(a, b, x)
    if p > 1e-290:
        return np.log(p)
    j = np.arange(100000)
    return a * np.log(x) + b * np.log1p(-x) - np.log(a) - special.betaln(a, b) + np.log1p(np.cumprod((a + b + j) / (a + 1 + j) * x).sum())


@api('distribution.bayes_binom')
def bayes_binom(table, column, rows=None, probs=None, a=1.0, b=1.0, weight=None, freq=None, table_name='data'):
    """Bayes Factor of Test Probabilities for a column of two levels: the
    count k of the first level out of n against its hypothesized
    probability p₀, a beta(a, b) prior on the probability under the
    alternative (a = b = 1, uniform, by default): BF10 = B(k + a, n − k +
    b)/(B(a, b) p₀^k (1 − p₀)^(n−k)); one-sided, the prior cut at p₀:
    BF±0 = BF10·P(p ≷ p₀ | data)/P(p ≷ p₀)."""
    from .bivariate import _bf_row, _bf_table
    if not (a and a > 0 and b and b > 0):
        return {'error': 'the beta prior needs positive a and b'}
    res = categorical(table, column, rows, weight, freq)
    if 'error' in res:
        return res
    lv = res['levels']
    if len(lv) != 2:
        return {'error': f'the binomial Bayes factor is for a column of two levels; {column} has {len(lv)}'}
    labels = [l['level'] for l in lv]
    p = np.array([float((probs or {}).get(str(l), (probs or {}).get(l, 0)) or 0) for l in labels], dtype=float)
    if not p.sum() > 0:
        return {'error': 'give hypothesized probabilities'}
    p0 = float(p[0] / p.sum())
    if not 0 < p0 < 1:
        return {'error': 'the hypothesized probabilities must both be above zero'}
    k, n = float(lv[0]['count']), float(res['n'])
    lb = special.betaln(k + a, n - k + b) - special.betaln(a, b) - k * math.log(p0) - (n - k) * math.log1p(-p0)
    lpos = lb + log_beta_cdf(1 - p0, n - k + b, k + a) - log_beta_cdf(1 - p0, b, a)
    lneg = lb + log_beta_cdf(p0, k + a, n - k + b) - log_beta_cdf(p0, a, b)
    # (where the factors, or the posterior's two sides of p0, are out of the range of the computer's numbers, the code takes logarithms too)
    far = abs(lb) > 600 or min(special.betainc(n - k + b, k + a, 1 - p0), special.betainc(k + a, n - k + b, p0)) < 1e-200
    name = str(labels[0]) if not isinstance(labels[0], float) or not labels[0].is_integer() else str(int(labels[0]))
    rows_out = [_bf_row(f'P({name}) ≠ {p0:g}', lb), _bf_row(f'P({name}) > {p0:g}', lpos), _bf_row(f'P({name}) < {p0:g}', lneg)]
    notes = []
    if abs(k - round(k)) > 1e-9 or abs(n - round(n)) > 1e-9:
        notes.append('The counts are sums of weights and not whole numbers; the Bayes factor takes them as they are.')
    out = {'table': _bf_table(rows_out), 'k': k, 'n': n, 'p0': p0, 'a': a, 'b': b, 'level': labels[0], 'notes': notes}
    c = [code_head(table_name, ['from scipy import stats, special']) + _rows_text(table, rows)]
    if weight or freq:
        wexpr = ' * '.join(f'df[{json.dumps(v)}]' for v in (weight, freq) if v)
        c.append(f'counts = ({wexpr}).groupby(df[{json.dumps(column)}]).sum().reindex([{_lit(labels[0])}, {_lit(labels[1])}])')
    else:
        c.append(f'counts = df[{json.dumps(column)}].value_counts().reindex([{_lit(labels[0])}, {_lit(labels[1])}])')
    c.append(f'k, n, p0, a, b = counts.iloc[0], counts.sum(), {p0!r}, {a!r}, {b!r}   # the first level\'s count, its hypothesized probability, the beta prior')
    if far:
        c.append(source_of(log_beta_cdf))
        c.append('lb = special.betaln(k + a, n - k + b) - special.betaln(a, b) - k*np.log(p0) - (n - k)*np.log1p(-p0)')
        c.append('lb = lb + np.array([0, log_beta_cdf(1 - p0, n - k + b, k + a) - log_beta_cdf(1 - p0, b, a), log_beta_cdf(p0, k + a, n - k + b) - log_beta_cdf(p0, a, b)])')
        c.append('print(np.exp(lb), lb / np.log(10))   # BF10: ≠, >, <; and their log₁₀. BF01 = 1/BF10')
    else:
        c.append('bf = np.exp(special.betaln(k + a, n - k + b) - special.betaln(a, b) - k*np.log(p0) - (n - k)*np.log1p(-p0))')
        c.append('print(bf, bf * stats.beta.sf(p0, k + a, n - k + b) / stats.beta.sf(p0, a, b), bf * stats.beta.cdf(p0, k + a, n - k + b) / stats.beta.cdf(p0, a, b))   # BF10: ≠, >, <; BF01 = 1/BF10')
    out['code'] = '\n'.join(c)
    return out


@api('distribution.test_sd')
def test_sd(table, column, rows=None, sigma=1.0):
    x, _, _ = _values(table, column, rows)
    n = len(x)
    if n < 2 or not sigma or sigma <= 0:
        return {'error': 'need two values and a positive hypothesised σ'}
    s = float(np.std(x, ddof=1))
    chi2 = (n - 1) * s * s / (sigma * sigma)
    lo, hi = stats.chi2.cdf(chi2, n - 1), stats.chi2.sf(chi2, n - 1)
    return {'sigma': sigma, 'sd': s, 'n': n, 'df': n - 1, 'chi2': chi2, 'p_two': float(min(1.0, 2 * min(lo, hi))), 'p_greater': float(hi), 'p_less': float(lo)}


@api('distribution.ci')
def conf_intervals(table, column, rows=None, alpha=0.05):
    x, _, _ = _values(table, column, rows)
    n = len(x)
    if n < 2:
        return {'error': 'fewer than two values'}
    d = DescrStatsW(x, ddof=1)
    m_lo, m_hi = d.tconfint_mean(alpha)
    s = float(d.std)
    v_lo = (n - 1) * s * s / stats.chi2.ppf(1 - alpha / 2, n - 1)
    v_hi = (n - 1) * s * s / stats.chi2.ppf(alpha / 2, n - 1)
    return {'alpha': alpha, 'rows': [
        {'parameter': 'Mean', 'estimate': float(d.mean), 'lower': float(m_lo), 'upper': float(m_hi)},
        {'parameter': 'Std Dev', 'estimate': s, 'lower': math.sqrt(v_lo), 'upper': math.sqrt(v_hi)},
        {'parameter': 'Variance', 'estimate': s * s, 'lower': v_lo, 'upper': v_hi},
    ]}


# ---- fitted distributions -------------------------------------------------

class _Known(Exception):
    """The estimates have a formula: there is nothing to search for."""


class _Fit(GenericLikelihoodModel):
    """Maximum likelihood on the natural parameters, for the Hessian-based
    standard errors of statsmodels' GenericLikelihoodModel."""

    def __init__(self, endog, logpdf, names):
        self._logpdf = logpdf
        super().__init__(endog, exog=None, extra_params_names=list(names))

    def loglike(self, params):
        with np.errstate(all='ignore'):
            v = self._logpdf(self.endog, params)
        s = np.sum(v)
        return s if np.isfinite(s) else -1e300


# A fit of counts is drawn at no more than so many whole numbers.
_MOST = 2000


def _dated(table, column):
    """Whether a column holds dates or times of day, which are no counts though they be whole numbers."""
    return is_date(table, column) or is_time(table, column)


def _families(x, dated=False):
    """(key, label, names, fit(x)->params, logpdf(x, params), pdf(grid, params), cdf(x, params), k, applicable)"""
    from .counts import _base_cdf, _base_logpmf
    pos = bool(np.all(x > 0))
    unit = bool(np.all((x > 0) & (x < 1)))
    counts = not dated and bool(np.all(x >= 0) and np.all(np.equal(np.mod(x, 1), 0)))
    fam = []
    fam.append(('normal', 'Normal', ['μ (location)', 'σ (dispersion)'],
                lambda v: [np.mean(v), np.std(v, ddof=1)],
                lambda v, p: stats.norm.logpdf(v, p[0], p[1]) if p[1] > 0 else np.full_like(v, -np.inf),
                lambda g, p: stats.norm.pdf(g, p[0], p[1]), lambda v, p: stats.norm.cdf(v, p[0], p[1]), True))
    fam.append(('lognormal', 'Lognormal', ['μ (scale, log)', 'σ (shape, log)'],
                lambda v: [np.mean(np.log(v)), np.std(np.log(v), ddof=1)],
                lambda v, p: stats.lognorm.logpdf(v, p[1], scale=np.exp(p[0])) if p[1] > 0 else np.full_like(v, -np.inf),
                lambda g, p: stats.lognorm.pdf(g, p[1], scale=np.exp(p[0])), lambda v, p: stats.lognorm.cdf(v, p[1], scale=np.exp(p[0])), pos))
    fam.append(('weibull', 'Weibull', ['α (scale)', 'β (shape)'],
                lambda v: (lambda c, loc, sc: [sc, c])(*stats.weibull_min.fit(v, floc=0)),
                lambda v, p: stats.weibull_min.logpdf(v, p[1], scale=p[0]) if p[0] > 0 and p[1] > 0 else np.full_like(v, -np.inf),
                lambda g, p: stats.weibull_min.pdf(g, p[1], scale=p[0]), lambda v, p: stats.weibull_min.cdf(v, p[1], scale=p[0]), pos))
    fam.append(('exponential', 'Exponential', ['σ (scale)'],
                lambda v: [np.mean(v)],
                lambda v, p: stats.expon.logpdf(v, scale=p[0]) if p[0] > 0 else np.full_like(v, -np.inf),
                lambda g, p: stats.expon.pdf(g, scale=p[0]), lambda v, p: stats.expon.cdf(v, scale=p[0]), pos))
    fam.append(('gamma', 'Gamma', ['α (shape)', 'σ (scale)'],
                lambda v: (lambda a, loc, sc: [a, sc])(*stats.gamma.fit(v, floc=0)),
                lambda v, p: stats.gamma.logpdf(v, p[0], scale=p[1]) if p[0] > 0 and p[1] > 0 else np.full_like(v, -np.inf),
                lambda g, p: stats.gamma.pdf(g, p[0], scale=p[1]), lambda v, p: stats.gamma.cdf(v, p[0], scale=p[1]), pos))
    fam.append(('beta', 'Beta', ['α (shape 1)', 'β (shape 2)'],
                _beta_start,
                lambda v, p: stats.beta.logpdf(v, p[0], p[1]) if p[0] > 0 and p[1] > 0 else np.full_like(v, -np.inf),
                lambda g, p: stats.beta.pdf(g, p[0], p[1]), lambda v, p: stats.beta.cdf(v, p[0], p[1]), unit))
    fam.append(('logistic', 'Logistic', ['μ (location)', 's (scale)'],
                lambda v: list(stats.logistic.fit(v, loc=np.mean(v) + np.std(v) / 10)),      # (a search that begins at a location of 0 does not leave it)
                lambda v, p: stats.logistic.logpdf(v, p[0], p[1]) if p[1] > 0 else np.full_like(v, -np.inf),
                lambda g, p: stats.logistic.pdf(g, p[0], p[1]), lambda v, p: stats.logistic.cdf(v, p[0], p[1]), True))
    fam.append(('cauchy', 'Cauchy', ['θ (location)', 'σ (scale)'],
                lambda v: list(stats.cauchy.fit(v)),
                lambda v, p: stats.cauchy.logpdf(v, p[0], p[1]) if p[1] > 0 else np.full_like(v, -np.inf),
                lambda g, p: stats.cauchy.pdf(g, p[0], p[1]), lambda v, p: stats.cauchy.cdf(v, p[0], p[1]), True))
    fam.append(('t', "Student's t", ['μ (location)', 'σ (scale)', 'ν (degrees of freedom)'],
                lambda v: (lambda df, loc, sc: [loc, sc, min(df, 200.0)])(*stats.t.fit(v)),
                lambda v, p: stats.t.logpdf(v, p[2], p[0], p[1]) if p[1] > 0 and 0 < p[2] <= _T_DF_MAX else np.full_like(v, -np.inf),
                lambda g, p: stats.t.pdf(g, p[2], p[0], p[1]), lambda v, p: stats.t.cdf(v, p[2], p[0], p[1]), True))
    fam.append(('johnsonsu', 'Johnson Su', ['γ (shape)', 'δ (shape)', 'θ (location)', 'σ (scale)'],
                lambda v: list(stats.johnsonsu.fit(v)),
                lambda v, p: stats.johnsonsu.logpdf(v, p[0], p[1], p[2], p[3]) if p[1] > 0 and p[3] > 0 else np.full_like(v, -np.inf),
                lambda g, p: stats.johnsonsu.pdf(g, p[0], p[1], p[2], p[3]), lambda v, p: stats.johnsonsu.cdf(v, p[0], p[1], p[2], p[3]), True))
    fam.append(('johnsonsb', 'Johnson Sb', ['γ (shape)', 'δ (shape)', 'θ (lower threshold)', 'σ (range)'],
                lambda v: _sb_start(v),
                lambda v, p: stats.johnsonsb.logpdf(v, p[0], p[1], p[2], p[3]) if p[1] > 0 and p[3] > 0 else np.full_like(v, -np.inf),
                lambda g, p: stats.johnsonsb.pdf(g, p[0], p[1], p[2], p[3]), lambda v, p: stats.johnsonsb.cdf(v, p[0], p[1], p[2], p[3]), len(x) >= 8))
    for k in (2, 3):
        fam.append((f'normal{k}', f'Normal {k} Mixture', [f'μ{i + 1}' for i in range(k)] + [f'σ{i + 1}' for i in range(k)] + [f'π{i + 1} (proportion)' for i in range(k - 1)],
                    (lambda kk: lambda v: _mix_em(v, kk))(k),
                    (lambda kk: lambda v, p: _mix_logpdf(v, p, kk))(k),
                    (lambda kk: lambda g, p: np.exp(_mix_logpdf(g, p, kk)))(k),
                    (lambda kk: lambda v, p: _mix_cdf(v, p, kk))(k), len(x) >= 6 * k))
    fam.append(('poisson', 'Poisson', ['λ (mean)'],
                lambda v: [np.mean(v)],
                lambda v, p: stats.poisson.logpmf(v, p[0]) if p[0] > 0 else np.full_like(v, -np.inf),
                None, lambda v, p: stats.poisson.cdf(v, p[0]), counts))
    fam.append(('negbin', 'Gamma Poisson (negative binomial)', ['λ (mean)', 'σ (overdispersion: variance/mean)'],
                lambda v: [np.mean(v), max(1.05, np.var(v, ddof=1) / max(np.mean(v), 1e-9))],
                lambda v, p: _base_logpmf('nb', 1, p[1] - 1, np.float64(p[0]), v) if p[0] > 0 and p[1] >= 1 else np.full_like(v, -np.inf),
                None, lambda v, p: _base_cdf('nb', 1, p[1] - 1, np.float64(p[0]), v), counts))      # (at σ = 1 the Poisson's)
    return fam


# Above this many degrees of freedom a t is a normal for any sample size
# here; the likelihood is flat out there and the optimiser would wander.
_T_DF_MAX = 1000.0


def _beta_start(v):
    """scipy's estimates, or, where its solver ends in an error (proportions
    that lie close together, small ones), those of the mean and the variance."""
    try:
        a, b, _, _ = stats.beta.fit(v, floc=0, fscale=1)
        return [a, b]
    except Exception:
        m = float(np.mean(v))
        k = max(m * (1 - m) / float(np.var(v)) - 1, 0.1)
        return [m * k, (1 - m) * k]


def _sb_start(v):
    lo, hi = float(np.min(v)), float(np.max(v))
    pad = 0.05 * (hi - lo if hi > lo else 1.0)
    try:
        a, b, loc, sc = stats.johnsonsb.fit(v, loc=lo - pad, scale=hi - lo + 2 * pad)
        return [a, b, loc, sc]
    except Exception:
        return [0.0, 1.0, lo - pad, hi - lo + 2 * pad]


def _mix_unpack(p, k):
    mu = np.asarray(p[:k], dtype=float)
    sd = np.asarray(p[k:2 * k], dtype=float)
    pi = np.asarray(list(p[2 * k:3 * k - 1]) + [1 - float(np.sum(p[2 * k:3 * k - 1]))], dtype=float)
    return mu, sd, pi


def _mix_logpdf(v, p, k):
    mu, sd, pi = _mix_unpack(p, k)
    if np.any(sd <= 0) or np.any(pi <= 0):
        return np.full(np.shape(v), -np.inf)
    comp = np.stack([np.log(pi[j]) + stats.norm.logpdf(v, mu[j], sd[j]) for j in range(k)])
    return np.logaddexp.reduce(comp, axis=0)


def _mix_cdf(v, p, k):
    mu, sd, pi = _mix_unpack(p, k)
    return sum(pi[j] * stats.norm.cdf(v, mu[j], sd[j]) for j in range(k))


def _mix_em(x, k, iters=500):
    """Normal mixture by EM from quantile starts: the starting values for
    the likelihood fit (which then gives the standard errors)."""
    x = np.asarray(x, dtype=float)
    qs = np.quantile(x, (np.arange(k) + 0.5) / k)
    mu, sd, pi = qs.copy(), np.full(k, np.std(x) / k + 1e-9), np.full(k, 1 / k)
    for _ in range(iters):
        dens = np.stack([pi[j] * stats.norm.pdf(x, mu[j], sd[j]) for j in range(k)])
        tot = dens.sum(axis=0) + 1e-300
        w = dens / tot
        nk = w.sum(axis=1) + 1e-12
        mu_new = (w * x).sum(axis=1) / nk
        sd = np.sqrt((w * (x - mu_new[:, None]) ** 2).sum(axis=1) / nk) + 1e-9
        pi = nk / len(x)
        if np.max(np.abs(mu_new - mu)) < 1e-10 * (1 + np.max(np.abs(mu))):
            mu = mu_new
            break
        mu = mu_new
    order = np.argsort(mu)
    mu, sd, pi = mu[order], sd[order], pi[order]
    return list(mu) + list(sd) + list(pi[:-1])


# What a family's parameters are where the search goes in units u of the
# column's own, x = at + size u: 'at' a place, 'size' a length, '' a number
# without a unit.
_KINDS = {
    'logistic': ('at', 'size'), 'cauchy': ('at', 'size'), 't': ('at', 'size', ''),
    'johnsonsu': ('', '', 'at', 'size'), 'johnsonsb': ('', '', 'at', 'size'),
    'normal2': ('at',) * 2 + ('size',) * 2 + ('',), 'normal3': ('at',) * 3 + ('size',) * 3 + ('',) * 2,
}
# The sizes that the searches are made for.
PLAIN = (0.05, 50.0)


def own_units(x, key='normal2'):
    """(at, size): the units (x - at) / size in which the estimates of a
    family are searched for, (0, 1) where the column's own will do. The
    searches end at steps of a fixed size, and the steps that give the
    curvature, and with it the standard errors, are a share of each estimate:
    with large or small numbers, or with numbers far from zero beside their
    spread (dates, years), they go wrong or find no standard errors."""
    m, s = float(np.mean(x)), float(np.std(x))
    return (0.0, 1.0) if key not in _KINDS or not s > 0 or PLAIN[0] <= s <= PLAIN[1] and abs(m) <= 50 * s else (m, s)


def _by_formula(x, key):
    """(estimates, standard errors, log likelihood) of the families whose
    estimates have a formula, or None."""
    n = len(x)
    if key == 'normal':   # JMP reports the sample standard deviation for σ
        m, s = float(np.mean(x)), float(np.std(x, ddof=1))
        return [m, s], [s / math.sqrt(n), s / math.sqrt(2 * (n - 1))], float(np.sum(stats.norm.logpdf(x, m, s)))
    if key == 'lognormal':
        v = np.log(x)
        m, s = float(np.mean(v)), float(np.std(v))
        return [m, s], [s / math.sqrt(n), s / math.sqrt(2 * n)], float(np.sum(stats.norm.logpdf(v, m, s)) - np.sum(v))
    if key == 'exponential':
        m = float(np.mean(x))
        return [m], [m / math.sqrt(n)], float(-n * math.log(m) - n)
    if key == 'poisson' and np.any(x > 0):
        m = float(np.mean(x))
        return [m], [math.sqrt(m / n)], float(np.sum(stats.poisson.logpmf(x, m)))
    if key == 'gamma':
        # log α − ψ(α) = s, the log of the mean less the mean of the logs; of
        # the differences from the mean, so that values that lie close
        # together (an α of millions) keep their digits, and by the series of
        # ψ, ψ' and log Γ where α is large
        m = float(np.mean(x))
        d = (x - m) / m
        s = float(np.log1p(np.mean(d)) - np.mean(np.where(d < -0.5, np.log(x / m), np.log1p(np.maximum(d, -0.5)))))
        a = 1 / (2 * s) + 1 / 6
        if s > 1e-6:
            near = (3 - s + math.sqrt((s - 3) ** 2 + 24 * s)) / (12 * s)
            a = optimize.brentq(lambda v: math.log(v) - special.digamma(v) - s, 0.6 * near, 1.4 * near, xtol=1e-14 * near)
        large = a > 1e5
        c = 1 / (2 * a) + 1 / (6 * a * a) if large else a * special.polygamma(1, a) - 1
        rest = 0.5 * math.log(a / (2 * math.pi)) - 1 / (12 * a) if large else a * math.log(a) - a - special.gammaln(a)
        return ([a, m / a], [math.sqrt(a / (n * c)), m / a * math.sqrt((1 + c) / (a * n * c))],
                float(n * (rest - (a - 1) * s - math.log(m))))
    if key == 'negbin' and np.any(x > 0):
        m, fit = float(np.mean(x)), _negbin(x)
        if fit is None:
            return [m, 1.0], [math.sqrt(m / n), math.nan], float(np.sum(stats.poisson.logpmf(x, m)))
        a, se, ll, _ = fit
        return [m, 1 + a * m], [math.sqrt(m * (1 + a * m) / n), math.hypot(m * se, a * math.sqrt(m * (1 + a * m) / n))], ll
    return None


def _negbin(x):
    """(α, its standard error, the log likelihood, a factor) of the negative
    binomial with the variance m + α m² of the counts x, its mean m being
    theirs: the root of the likelihood's slope by α, which lies between that
    of the sample variance over the factor and times it. None where the
    counts vary no more than Poisson counts: the likelihood is highest at α = 0."""
    from .counts import count_rows
    m, v = float(np.mean(x)), float(np.var(x))
    k, w = np.unique(x, return_counts=True)
    rows = lambda t: count_rows('nb2', k, math.log(m), math.exp(t))
    slope = lambda t: float(w @ rows(t)[1][1])
    if not v > m * (1 + 1e-12):
        return None
    t, factor = math.log((v - m) / m ** 2), 8
    while not slope(t - math.log(factor)) > 0 > slope(t + math.log(factor)):
        factor *= 8
        if factor > 1e12:
            return None
    t = optimize.brentq(slope, t - math.log(factor), t + math.log(factor), xtol=1e-14)
    l, _, h = rows(t)
    return math.exp(t), 1 / math.sqrt(-float(w @ h[1][1])), float(w @ l), factor


def _sev_logpdf(v, p):
    return stats.gumbel_l.logpdf(v, p[0], p[1]) if p[1] > 0 else np.full_like(v, -np.inf)


def _converged(model, res):
    """Whether BFGS reached the maximum.

    Its own verdict, when it says yes. When it says no it has mostly met the
    edge of the parameters' range (a t whose ν reaches its bound), where the
    likelihood is at its maximum and only the step fails: a short Powell search
    from the estimate then gains nothing. A search that gains more than 0.01 in the
    log likelihood (two-point data: Johnson Sb, a normal mixture) did not converge."""
    rv = getattr(res, 'mle_retvals', None) or {}
    if rv.get('converged', True):
        return True
    est = np.asarray(res.params, dtype=float)
    n = model.endog.shape[0]
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        r = optimize.minimize(lambda p: -model.loglike(p) / n, est, method='Powell', options={'maxiter': 20, 'xtol': 1e-8, 'ftol': 1e-12})
    return bool(-r.fun * n - model.loglike(est) < 0.01)


def _fit_one(x, key, alpha=0.05, full=True, dated=False):
    """One maximum likelihood fit. full=False (Compare Distributions) leaves
    out what only the fit's own outline shows: the standard errors, the
    goodness of fit and the curve.

    The normal, the lognormal, the exponential, the gamma, the Poisson and the
    negative binomial have formulas, or the root of one equation.
    The others are fitted by Nelder-Mead from the start, then BFGS from
    there, in the units of own_units (the Weibull as a smallest extreme value
    of the logs, at mean 0 and SD 1). Nelder-Mead only polishes the start: on
    a flat likelihood (Johnson Su's) it often stops at its 4000 steps a hair
    from the maximum that BFGS then reaches, so its warnings and its Hessian
    say nothing about the estimate and are left out. BFGS's are not: a search
    that did not converge, or standard errors that cannot be had, come back
    as 'warning', in words."""
    fam = {f[0]: f for f in _families(x, dated)}
    if key not in fam:
        raise KeyError(f'no distribution {key!r}')
    k, label, names, start, logpdf, pdf, cdf, ok = fam[key]
    if not ok:
        return {'dist': key, 'label': label, 'error': {
            'lognormal': 'needs every value above zero', 'weibull': 'needs every value above zero', 'exponential': 'needs every value above zero',
            'gamma': 'needs every value above zero', 'beta': 'needs every value strictly between 0 and 1',
            **dict.fromkeys(('poisson', 'negbin'), 'needs counts, which dates and times are not' if dated else 'needs whole non-negative numbers'),
            'normal2': 'needs at least 12 values', 'normal3': 'needs at least 18 values', 'johnsonsb': 'needs at least 8 values'}.get(key, 'not applicable')}
    n = len(x)
    if pdf is not None and key not in ('normal', 'exponential') and not np.ptp(x) > 0:
        return {'dist': key, 'label': label, 'error': 'needs values that differ'}
    known = _by_formula(x, key)
    (at, size), v, find = own_units(x, key), x, logpdf
    if key == 'weibull':   # the logarithm is a smallest extreme value: its location is log α, its scale 1/β
        v, start, find = np.log(x), (lambda q: list(stats.gumbel_l.fit(q))), _sev_logpdf
        at, size = float(np.mean(v)), float(np.std(v))
    u = (v - at) / size
    warning, converged = None, True
    p0 = np.zeros(len(names))
    model = _Fit(u, find, names)
    try:
        if known:
            raise _Known
        p0 = np.asarray(start(u), dtype=float)
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            res = model.fit(start_params=p0, method='nm', maxiter=4000, disp=0, skip_hessian=True)
        # the warnings of BFGS's steps through impossible values (a log of a
        # negative scale) are the search's own business; its verdict is not
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter('always')
            res = model.fit(start_params=res.params, method='bfgs', maxiter=200, disp=0, skip_hessian=not full)
        est = np.asarray(res.params, dtype=float)
        se = np.full(len(est), np.nan)
        if full and not any(issubclass(w.category, HessianInversionWarning) for w in caught):
            try:
                se = np.asarray(res.bse, dtype=float)
            except Exception:
                pass
        llf = float(model.loglike(est))
        converged = _converged(model, res)
        if not converged:
            warning = 'The maximum likelihood search did not converge: the likelihood rises further from the estimate, so the estimates, the likelihood, AICc and BIC are not those of the best fit. Data with few distinct values can make a family degenerate.'
        elif full and not np.all(np.isfinite(se)):
            warning = 'No standard errors: the curvature of the likelihood at the estimate cannot be inverted (a parameter at the edge of its range, or a likelihood flat in some direction), so the estimates have no intervals.'
    except _Known:
        est, se, llf = (np.asarray(q, dtype=float) for q in known)
        llf = float(llf)
    except Exception:
        est, se, llf = p0, np.full(len(p0), np.nan), float(model.loglike(p0))
        converged = False
        warning = 'The maximum likelihood search failed: the starting values are shown, with no standard errors.'
    if not known:   # back in the column's units
        kinds = _KINDS.get(key, ('',) * len(est))
        se[se < 1e-12 * np.maximum(1.0, np.abs(est))] = np.nan   # an estimate at its bound, beyond which there is no likelihood: no standard error
        est = np.array([at + size * e if w == 'at' else size * e if w == 'size' else e for e, w in zip(est, kinds)])
        se = np.array([size * e if w else e for e, w in zip(se, kinds)])
        llf -= n * math.log(size)
        if key == 'weibull':
            llf -= float(np.sum(v))
            a, b = math.exp(at + size * est[0]), 1 / (size * est[1])
            est, se = np.array([a, b]), np.array([a * size * se[0], b * se[1] / est[1]])
    z = stats.norm.ppf(1 - alpha / 2)
    params = [{'name': nm, 'estimate': float(e), 'se': float(s), 'lower': float(e - z * s), 'upper': float(e + z * s)} for nm, e, s in zip(names, est, se)]
    kp = len(est)
    aic = -2 * llf + 2 * kp
    aicc = aic + (2 * kp * (kp + 1) / (n - kp - 1) if n - kp - 1 > 0 else float('nan'))
    bic = -2 * llf + kp * math.log(n)
    out = {'dist': key, 'label': label, 'params': params, 'loglik': llf, 'aic': aic, 'aicc': aicc, 'bic': bic, 'n': n, 'k': kp, 'converged': converged}
    if warning:
        out['warning'] = warning
    if not full:
        return out
    # Goodness of fit: KS with estimated parameters (approximate), plus the
    # exact normal tests for the normal.
    try:
        d, p = stats.kstest(x, lambda v: cdf(v, est))
        out['gof'] = [{'test': 'Kolmogorov-Smirnov D (parameters estimated: p is approximate)', 'stat': float(d), 'p': float(p)}]
    except Exception:
        out['gof'] = []
    if key == 'normal':
        out['gof'] = _normality(x) + out['gof'][1:]
    lo, hi = float(np.min(x)), float(np.max(x))
    pad = 0.08 * (hi - lo if hi > lo else abs(hi) + 1)
    if pdf is not None:
        a = lo - pad
        if key in ('lognormal', 'weibull', 'exponential', 'gamma'):
            a = max(a, 1e-9 * min(1.0, hi))
        if key == 'beta':
            a, hi2 = 1e-6, 1 - 1e-6
        else:
            hi2 = hi + pad
        g = np.linspace(a, hi2, 200)
        out['curve'] = {'x': g.tolist(), 'pdf': pdf(g, est).tolist()}
    else:
        ks = np.arange(int(lo), int(hi) + 1) if hi - lo < _MOST else np.unique(np.linspace(int(lo), int(hi), _MOST).round())
        pmf = np.exp(logpdf(ks.astype(float), est))
        out['curve'] = {'x': ks.tolist(), 'pmf': pmf.tolist(), 'discrete': True}
    if key.startswith('normal') and key != 'normal':
        out['note'] = 'Estimates by EM, then maximum likelihood; the proportions of the components sum to one (the last is one minus the others).'
    if key == 't' and est[2] > 0.95 * _T_DF_MAX:
        out['note'] = f'ν is at its bound ({_T_DF_MAX:g}): the tails are no heavier than a normal distribution\'s, and the normal fit says the same with one parameter less.'
    if key == 'negbin' and est[1] == 1:
        out['note'] = 'σ is at its bound 1: the counts vary no more than Poisson counts, and the Poisson fit says the same with one parameter less.'
    return out


def _kde(x):
    kde = stats.gaussian_kde(x)
    lo, hi = float(np.min(x)), float(np.max(x))
    bw = float(kde.factor * np.std(x, ddof=1))
    pad = 3 * bw   # the kernels' tails, so that the curve holds its whole area
    g = np.linspace(lo - pad, hi + pad, 300)
    return {'dist': 'kde', 'label': 'Smooth Curve', 'params': [], 'bandwidth': bw, 'n': len(x),
            'loglik': float(np.sum(np.log(kde(x)))), 'aicc': None, 'bic': None, 'gof': [],
            'curve': {'x': g.tolist(), 'pdf': kde(g).tolist()},
            'note': f"A Gaussian kernel density estimate (scipy gaussian_kde, Scott's bandwidth); JMP's Smooth Curve chooses its own bandwidth."}


# How the shown codes fit a family to xf, the column's values (each row once,
# as the fits take them): the lines, the parameters in the order of the
# report, the distribution, and the function of the density. scipy's fit is
# the maximum likelihood estimate the report's fit starts from (statsmodels'
# GenericLikelihoodModel: Nelder-Mead, then BFGS); where that moves it, the
# code does the same.
_POLISH = ('p = optimize.minimize(nll, {start}, method="Nelder-Mead", options={{"maxiter": 4000, "xatol": 1e-4, "fatol": 1e-4}}).x   # the likelihood maximised from scipy\'s estimate, as the report\'s fit\n'
           '{out} = optimize.minimize(nll, p, method="BFGS", options={{"maxiter": 200}}).x')
_FITS = {
    'normal': (['mu, sigma = xf.mean(), xf.std(ddof=1)   # JMP\'s σ is the sample standard deviation'], 'mu, sigma', 'norm', 'mu, sigma'),
    'lognormal': (['s_, loc_, scale_ = stats.lognorm.fit(xf, floc=0)'], 'np.log(scale_), s_', 'lognorm', 's_, scale=scale_'),
    'weibull': (['c_, loc_, scale_ = stats.weibull_min.fit(xf, floc=0)'], 'scale_, c_', 'weibull_min', 'c_, scale=scale_'),
    'exponential': (['loc_, scale_ = stats.expon.fit(xf, floc=0)'], 'scale_', 'expon', 'scale=scale_'),
    'gamma': (['a_, loc_, scale_ = stats.gamma.fit(xf, floc=0)'], 'a_, scale_', 'gamma', 'a_, scale=scale_'),
    'beta': (['a_, b_, loc_, scale_ = stats.beta.fit(xf, floc=0, fscale=1)'], 'a_, b_', 'beta', 'a_, b_'),
    'logistic': (['loc_, scale_ = stats.logistic.fit(xf, loc=xf.mean() + xf.std() / 10)   # (a search that begins at a location of 0 does not leave it)'], 'loc_, scale_', 'logistic', 'loc_, scale_'),
    'cauchy': (['loc_, scale_ = stats.cauchy.fit(xf)'], 'loc_, scale_', 'cauchy', 'loc_, scale_'),
    't': (['df_, loc_, scale_ = stats.t.fit(xf)',
           'nll = lambda p: -np.mean(stats.t.logpdf(xf, p[2], p[0], p[1])) if p[1] > 0 and 0 < p[2] <= 1000 else 1e300   # ν at most 1000',
           *_POLISH.format(start='[loc_, scale_, min(df_, 200)]', out='loc_, scale_, df_').split('\n')], 'loc_, scale_, df_', 't', 'df_, loc_, scale_'),
    'johnsonsu': (['nll = lambda p: -np.mean(stats.johnsonsu.logpdf(xf, *p)) if p[1] > 0 and p[3] > 0 else 1e300',
                   *_POLISH.format(start='stats.johnsonsu.fit(xf)', out='a_, b_, loc_, scale_').split('\n')], 'a_, b_, loc_, scale_', 'johnsonsu', 'a_, b_, loc_, scale_'),
    'johnsonsb': (['w_ = 0.05 * (xf.max() - xf.min() if xf.max() > xf.min() else 1.0)   # the threshold and range start just outside the values',
                   'nll = lambda p: -np.mean(stats.johnsonsb.logpdf(xf, *p)) if p[1] > 0 and p[3] > 0 and np.all(np.isfinite(stats.johnsonsb.logpdf(xf, *p))) else 1e300',
                   *_POLISH.format(start='stats.johnsonsb.fit(xf, loc=xf.min() - w_, scale=xf.max() - xf.min() + 2 * w_)', out='a_, b_, loc_, scale_').split('\n')],
                  'a_, b_, loc_, scale_', 'johnsonsb', 'a_, b_, loc_, scale_'),
    'poisson': (['lam = xf.mean()   # λ: the mean'], 'lam', 'poisson', 'lam'),
    'negbin': ([], 'lam, sig', 'nbinom', ''),       # (_negbin_lines)
}
# In units of the column's own (own_units): the lines before a fit, which then goes to xu, and those after it.
_IN_OWN = 'm0, s0 = xf.mean(), xf.std(); xu = (xf - m0) / s0   # the searches go wrong with numbers this large, small or far from zero: at mean 0 and SD 1'
_BACK = 'loc_, scale_ = m0 + s0 * loc_, s0 * scale_   # back in the column\'s units'
# The logarithm of a Weibull variable is a smallest extreme value, whose fit is exact for any shape.
_WEIBULL = ['mu_, sig_ = stats.gumbel_l.fit(np.log(xf))   # the logarithm of a Weibull variable is a smallest extreme value: the search in α and β is too coarse for a shape this large',
            'scale_, c_ = np.exp(mu_), 1 / sig_']
# The root of log α − ψ(α) = s for a large α, which scipy's solver finds from logs that differ by less than their last digits.
_GAMMA = ['d_ = (xf - xf.mean()) / xf.mean(); s_ = np.log1p(d_.mean()) - np.log1p(d_).mean()   # the log of the mean less the mean of the logs: scipy\'s solver loses its digits for a shape this large',
          'a_ = 1 / (2 * s_) + 1 / 6; scale_ = xf.mean() / a_   # log(a) - digamma(a) = s, for a large a']
_BETA = ['m_ = xf.mean(); k_ = m_ * (1 - m_) / xf.var() - 1   # scipy\'s solver finds no end here: from the mean and the variance',
         'nll = lambda p: -np.mean(stats.beta.logpdf(xf, *p)) if min(p) > 0 else 1e300',
         *_POLISH.format(start='[m_ * k_, (1 - m_) * k_]', out='a_, b_').replace(' from scipy\'s estimate', '').split('\n')]


def _mixture_lines(k):
    return [f'k = {k}   # a normal mixture by EM from quantile starts, as the report\'s fit starts',
            'mu, sd, pi = np.quantile(xf, (np.arange(k) + 0.5) / k), np.full(k, xf.std() / k + 1e-9), np.full(k, 1 / k)',
            'for _ in range(5000):',
            '    dens = pi[:, None] * stats.norm.pdf(xf, mu[:, None], sd[:, None])',
            '    r = dens / (dens.sum(axis=0) + 1e-300)',
            '    nk = r.sum(axis=1) + 1e-12',
            '    mu_new = (r * xf).sum(axis=1) / nk',
            '    sd = np.sqrt((r * (xf - mu_new[:, None]) ** 2).sum(axis=1) / nk) + 1e-9',
            '    pi = nk / len(xf)',
            '    done = np.max(np.abs(mu_new - mu)) < 1e-10 * (1 + np.max(np.abs(mu)))',
            '    mu = mu_new',
            '    if done:',
            '        break']


def steep(x):
    """Whether a Weibull shape is too large for scipy's search in α and β: a
    spread of the logs below 0.03, as dates have it, is one of more than 40."""
    return float(np.std(np.log(x))) < 0.03


def close(x):
    """Whether the values lie too close together, for their size, for scipy's gamma fit: a shape of a million and more."""
    return float(np.mean(x)) > 1e3 * float(np.std(x))


def shape_scale(dist, x):
    """(shape, scale) of the maximum likelihood fit of a Weibull or a gamma
    distribution with its threshold at zero, as scipy gives it, and for
    values that lie close together for their size (dates) as fit_lines' code does."""
    if dist == 'weibull' and steep(x):
        mu, sigma = stats.gumbel_l.fit(np.log(x))
        return 1 / sigma, math.exp(mu)
    if dist == 'gamma' and close(x):
        return tuple(_by_formula(x, 'gamma')[0])
    shape, _, scale = (stats.weibull_min if dist == 'weibull' else stats.gamma).fit(x, floc=0)
    return shape, scale


def log_likelihood(dist, x, frozen):
    """The log likelihood of a fitted scipy distribution, the gamma's by its
    formula: scipy's density loses its digits for a shape of billions (dates)."""
    return _by_formula(x, 'gamma')[2] if dist == 'gamma' else float(np.sum(frozen.logpdf(x)))


def fit_lines(dist, x):
    """(lines, parameters, distribution) in the shown code: the lines that fit
    a family to xf as the report fits it to x, its parameters in the report's
    order and the scipy distribution with them; None for a mixture's."""
    mixture = dist in ('normal2', 'normal3')
    if mixture:
        lines, params, frozen = _mixture_lines(int(dist[-1])), '*mu, *sd, *pi[:-1]', None
    else:
        lines, params, name, args = _FITS[dist]
        frozen = f'stats.{name}({args})'
    if dist == 'negbin':
        lines, frozen = _negbin_lines(x)
    elif dist == 'weibull' and steep(x):
        lines = _WEIBULL
    elif dist == 'gamma' and close(x):
        lines = _GAMMA
    elif dist == 'beta':
        try:
            stats.beta.fit(x, floc=0, fscale=1)
        except Exception:
            lines = _BETA
    elif 'at' in _KINDS.get(dist, ()) and own_units(x, dist) != (0.0, 1.0):
        back = 'mu, sd = m0 + s0 * mu, s0 * sd   # back in the column\'s units' if mixture else _BACK
        lines = [_IN_OWN, *(ln.replace('xf', 'xu') for ln in lines), back]
    return list(lines), params, frozen


def _negbin_lines(x):
    """The shown code of a Gamma Poisson fit, and its distribution: the root of
    the likelihood's slope by the size λ/(σ − 1) of a negative binomial."""
    fit = _negbin(x) if np.any(x > 0) else None
    if fit is None:
        return ['lam, sig = xf.mean(), 1.0   # the counts vary no more than Poisson counts: σ is at its bound 1, and this is the Poisson distribution'], 'stats.poisson(lam)'
    a, _, _, factor = fit
    slope = ('slope = lambda r: np.sum(np.log1p((xf - lam) / (r + lam)) + xf / (2 * r * (xf + r)) + (1 / r ** 2 - 1 / (xf + r) ** 2) / 12)   # of the log likelihood, by the size (digamma by its series, the size being large)'
             if a < 1e-3 else 'slope = lambda r: np.sum(special.digamma(xf + r) - special.digamma(r) - np.log1p(lam / r))   # of the log likelihood, by the size')
    return [*(['from scipy import special'] if 'special' in slope else []),
            'lam = xf.mean(); r0 = lam ** 2 / (xf.var() - lam)   # λ: the mean; r = λ/(σ − 1): the size of the negative binomial, first from the variance', slope,
            f'r = optimize.brentq(slope, r0 / {factor}, r0 * {factor}); sig = 1 + lam / r   # σ: variance/mean'], 'stats.nbinom(r, r / (r + lam))'


def _curve_code(dist, x):
    """The fitted curve on the histogram, as code for the graph's snippet:
    the fit to xf and its density f on the grid g of the report's curve (a
    discrete fit: its probabilities f at the whole numbers g). The page
    scales f to the histogram's axis."""
    if dist == 'kde':
        return ['kde = stats.gaussian_kde(xf)   # Scott\'s bandwidth', 'bw = kde.factor * xf.std(ddof=1)',
                'g = np.linspace(xf.min() - 3 * bw, xf.max() + 3 * bw, 300)', 'f = kde(g)']
    lines, _, frozen = fit_lines(dist, x)
    if dist in ('poisson', 'negbin'):
        lo, hi = int(np.min(x)), int(np.max(x))
        grid = ['g = np.arange(int(xf.min()), int(xf.max()) + 1)' if hi - lo < _MOST else f'g = np.unique(np.linspace(int(xf.min()), int(xf.max()), {_MOST}).round())']
        f = frozen.replace('(', '.pmf(g, ', 1)
    else:
        grid = ['g = np.linspace(1e-6, 1 - 1e-6, 200)'] if dist == 'beta' else [
            'pad = 0.08 * (xf.max() - xf.min() if xf.max() > xf.min() else abs(xf.max()) + 1)', grid_line(dist, x)]
        f = frozen.replace('(', '.pdf(g, ', 1) if frozen else 'sum(pi[j] * stats.norm.pdf(g, mu[j], sd[j]) for j in range(k))'
    return [*grid, *lines, f'f = {f}']


def grid_line(dist, x):
    """The grid of a fitted density, in the shown code: pad beyond the values, above zero for the families that are."""
    if dist not in ('lognormal', 'weibull', 'exponential', 'gamma'):
        return 'g = np.linspace(xf.min() - pad, xf.max() + pad, 200)'
    least = '1e-9' if np.max(x) >= 1 else '1e-9 * xf.max()'
    return f'g = np.linspace(max(xf.min() - pad, {least}), xf.max() + pad, 200)'


@api('distribution.fit')
def fit(table, column, rows=None, dist='normal', alpha=0.05, table_name='data'):
    x, _, _ = _values(table, column, rows)
    if len(x) < 3:
        return {'error': 'fewer than three values'}
    head = [code_head(table_name, ['from scipy import stats']) + _rows_text(table, rows),
            f'xf = df[{json.dumps(column)}].dropna().to_numpy()']
    if dist == 'kde':
        out = _kde(x)
        out['code'] = '\n'.join(head + ['kde = stats.gaussian_kde(xf)   # Scott\'s bandwidth', 'print(kde.factor * xf.std(ddof=1))'])
        out['curve_code'] = _curve_code(dist, x)
        return out
    out = _fit_one(x, dist, alpha, dated=_dated(table, column))
    if 'error' in out:
        return out
    out['curve_code'] = _curve_code(dist, x)
    lines, params, _ = fit_lines(dist, x)
    lines = [*lines, f'print({params})   # {", ".join(p["name"] for p in out["params"])}']
    if dist == 'poisson':
        from statsmodels.stats.rates import confint_poisson
        lo, hi = confint_poisson(float(np.sum(x)), float(len(x)), method='exact-c', alpha=alpha)
        out['exact'] = {'lower': float(lo), 'upper': float(hi), 'method': 'exact (Garwood)'}
        lines += [f'from statsmodels.stats.rates import confint_poisson; print(confint_poisson(xf.sum(), len(xf), method="exact-c", alpha={alpha!r}))   # the exact interval of λ']
    if any('optimize.' in ln for ln in lines):
        head[0] = head[0].replace('from scipy import stats', 'from scipy import optimize, stats', 1)
    out['code'] = '\n'.join(head + lines + ['# standard errors: subclass statsmodels\' GenericLikelihoodModel with loglike = the log density summed, then .fit().bse'])
    return out


@api('distribution.fit_all')
def fit_all(table, column, rows=None, alpha=0.05):
    x, _, _ = _values(table, column, rows)
    if len(x) < 3:
        return {'error': 'fewer than three values'}
    # the families this column can have, each fitted in turn; the page shows
    # the 'smui:progress' lines (the label after the counts)
    dated = _dated(table, column)
    fams = [f for f in _families(x, dated) if f[-1]]
    fits = []
    for i, (key, label, *_rest) in enumerate(fams):
        print(f'smui:progress fitall {i} {len(fams)} Fitting the {label} distribution', flush=True)
        r = _fit_one(x, key, alpha, full=False, dated=dated)
        if 'error' not in r:
            note = None if r['converged'] else ('the search failed: its start' if 'failed' in r.get('warning', '') else 'the search did not converge')
            fits.append({'dist': key, 'label': r['label'], 'k': r['k'], 'loglik': r['loglik'], 'aicc': r['aicc'], 'bic': r['bic'], 'note': note})
    print(f'smui:progress fitall {len(fams)} {len(fams)} Comparing the fits', flush=True)
    fits.sort(key=lambda r: (np.inf if r['aicc'] is None or not np.isfinite(r['aicc']) else r['aicc']))
    best = fits[0]['aicc'] if fits else None
    for r in fits:
        r['delta'] = (r['aicc'] - best) if best is not None and np.isfinite(r['aicc']) else None
        r['weight'] = None
    tot = sum(math.exp(-0.5 * r['delta']) for r in fits if r['delta'] is not None)
    for r in fits:
        if r['delta'] is not None and tot > 0:
            r['weight'] = math.exp(-0.5 * r['delta']) / tot
    return {'fits': fits, 'n': len(x)}


@api('distribution.capability')
def capability(table, column, rows=None, lsl=None, usl=None, target=None, alpha=0.05):
    x, _, _ = _values(table, column, rows)
    n = len(x)
    if n < 3:
        return {'error': 'fewer than three values'}
    if lsl is None and usl is None:
        return {'error': 'give at least one specification limit'}
    mean = float(np.mean(x))
    s_overall = float(np.std(x, ddof=1))
    mr = np.abs(np.diff(x))
    s_within = float(np.mean(mr) / 1.128) if len(mr) else float('nan')   # moving range / d2(2)
    out = {'n': n, 'mean': mean, 'lsl': lsl, 'usl': usl, 'target': target, 'sigma': {}}
    for key, s in (('within', s_within), ('overall', s_overall)):
        r = {'sigma': s}
        if lsl is not None and usl is not None:
            r['cp'] = (usl - lsl) / (6 * s)
        if lsl is not None:
            r['cpl'] = (mean - lsl) / (3 * s)
        if usl is not None:
            r['cpu'] = (usl - mean) / (3 * s)
        r['cpk'] = min(v for k, v in r.items() if k in ('cpl', 'cpu'))
        if target is not None and lsl is not None and usl is not None:
            r['cpm'] = (usl - lsl) / (6 * math.sqrt(s * s + (mean - target) ** 2))
        # Expected fraction outside, from a normal with this sigma
        below = stats.norm.cdf((lsl - mean) / s) if lsl is not None else 0.0
        above = stats.norm.sf((usl - mean) / s) if usl is not None else 0.0
        r['expected'] = {'below': float(below), 'above': float(above), 'total': float(below + above)}
        # Confidence interval of Cpk (Bissell) and Cp (chi-square)
        z = stats.norm.ppf(1 - alpha / 2)
        cpk = r['cpk']
        se = math.sqrt(1 / (9 * n) + cpk * cpk / (2 * (n - 1)))
        r['cpk_ci'] = [cpk - z * se, cpk + z * se]
        if 'cp' in r:
            r['cp_ci'] = [r['cp'] * math.sqrt(stats.chi2.ppf(alpha / 2, n - 1) / (n - 1)), r['cp'] * math.sqrt(stats.chi2.ppf(1 - alpha / 2, n - 1) / (n - 1))]
        out['sigma'][key] = r
    obs_below = float(np.mean(x < lsl)) if lsl is not None else 0.0
    obs_above = float(np.mean(x > usl)) if usl is not None else 0.0
    out['observed'] = {'below': obs_below, 'above': obs_above, 'total': obs_below + obs_above}
    return out


# ---- categorical columns --------------------------------------------------

# Confidence Interval Method for the level probabilities: statsmodels'
# proportion_confint names, and what the report calls them
CI_METHODS = {'wilson': 'Wilson score', 'agresti_coull': 'Agresti-Coull', 'jeffreys': 'Jeffreys', 'beta': 'Clopper-Pearson (exact)', 'normal': 'Wald'}


def _counts_code(table, column, rows, weight, freq, levels, labels):
    """The lines that count the levels as the report does (Weight times
    Freq, in the table's level order), and name them as the page does."""
    c = rows_code(table, rows)
    J = json.dumps
    lv = '[' + ', '.join(_lit(v) for v in levels) + ']'
    if weight or freq:
        cols = [v for v in (column, weight, freq) if v]
        wexpr = ' * '.join(f'd[{J(v)}]' for v in (weight, freq) if v)
        c += [f'd = df[{J(cols)}].dropna()', f'wt = {wexpr}', 'd, wt = d[wt > 0], wt[wt > 0]   # rows with a positive weight',
              f'counts = wt.groupby(d[{J(column)}]).sum().reindex({lv}, fill_value=0)   # the sums of the weights, in the table\'s level order']
    else:
        c.append(f'counts = df[{J(column)}].value_counts().reindex({lv}, fill_value=0)   # the levels in the table\'s order')
    names = labels if labels and len(labels) == len(levels) else None
    if names and any(str(n) != _lvtext(v) for n, v in zip(names, levels)):
        c.append('names = {' + ', '.join(f'{_lit(v)}: {J(str(n))}' for v, n in zip(levels, names)) + '}   # the levels as the table shows them')
    else:
        c.append('names = {v: str(v) for v in counts.index}')
    return c


def _lvtext(v):
    if isinstance(v, (int, float, np.integer, np.floating)) and not isinstance(v, bool):
        f = float(v)
        return str(int(f)) if f.is_integer() else repr(f)
    return str(v)


def _bar_code(table, column, rows, weight, freq, levels, plot, table_name):
    """Distribution's bar chart of a categorical column, as the page draws it:
    plot = {order: None | 'desc' | 'asc', prob, horizontal, counts, percents,
    labels (the page's level labels, in the table's order)}."""
    J = json.dumps
    c = _plot_head(table_name) + _counts_code(table, column, rows, weight, freq, levels, plot.get('labels'))
    order = plot.get('order')
    if order in ('desc', 'asc'):
        c.append(f'counts = counts.sort_values(ascending={order == "asc"}, kind="stable")   # Order By: Count {"Ascending" if order == "asc" else "Descending"}')
    prob, horizontal = bool(plot.get('prob')), bool(plot.get('horizontal'))
    c.append('labels = [names[v] for v in counts.index]')
    c.append('heights = counts / counts.sum()   # Prob Axis' if prob else 'heights = counts')
    k = len(levels)
    if horizontal:
        c += [f'fig, ax = plt.subplots(figsize=({max(320, min(760, 80 + 40 * k)) / 100:g}, 2.8), layout="constrained")',
              f'bars = ax.bar(labels, heights, width=0.85, color="{BAR}")',
              f'ax.set_xlabel({J(column)})', f'ax.set_ylabel("{"Probability" if prob else "Count"}")']
    else:
        c += [f'fig, ax = plt.subplots(figsize=(3.3, {max(200, min(520, 60 + 26 * k)) / 100:g}), layout="constrained")',
              f'bars = ax.barh(labels, heights, height=0.85, color="{BAR}")',
              'ax.invert_yaxis()   # the first level at the top',
              f'ax.set_ylabel({J(column)})', f'ax.set_xlabel("{"Probability" if prob else "Count"}")']
    c += _bar_text_code(plot.get('counts'), plot.get('percents'))
    c += [f'ax.set_title({J(column + " bar chart")})', 'plt.show()']
    return '\n'.join(c)


def _bar_text_code(show_counts, show_percents):
    """Show Counts and Show Percents: the text at the end of each bar."""
    if show_counts and show_percents:
        return ['ax.bar_label(bars, labels=[f"{v:.7g} {100 * v / counts.sum():.1f}%" for v in counts], fontsize=8)   # Show Counts and Show Percents']
    if show_counts:
        return ['ax.bar_label(bars, labels=[f"{v:.7g}" for v in counts], fontsize=8)   # Show Counts']
    if show_percents:
        return ['ax.bar_label(bars, labels=[f"{100 * v / counts.sum():.1f}%" for v in counts], fontsize=8)   # Show Percents']
    return []


def _mosaic_code(table, column, rows, weight, freq, levels, plot, table_name):
    """Distribution's Mosaic Plot: the probabilities of the levels stacked in one bar."""
    J = json.dumps
    c = _plot_head(table_name) + _counts_code(table, column, rows, weight, freq, levels, plot.get('labels'))
    order = plot.get('order')
    if order in ('desc', 'asc'):
        c.append(f'counts = counts.sort_values(ascending={order == "asc"}, kind="stable")   # Order By: Count {"Ascending" if order == "asc" else "Descending"}')
    c += ['p = counts / counts.sum()',
          f'colors = {J(PALETTE)}',
          'fig, ax = plt.subplots(figsize=(2.4, 3.0), layout="constrained")',
          'bottom = 0.0',
          'for i, (v, pv) in enumerate(p.items()):',
          '    ax.bar(0, pv, bottom=bottom, width=0.8, color=colors[i % len(colors)], label=names[v])',
          '    bottom += pv',
          'ax.set_ylim(0, 1)', 'ax.set_xticks([])', 'ax.set_ylabel("Probability")',
          'handles, texts = ax.get_legend_handles_labels()',
          'ax.legend(handles[::-1], texts[::-1], loc="upper left", bbox_to_anchor=(1.02, 1), frameon=False, fontsize=8)   # the top level first',
          f'ax.set_title({J(column + " mosaic")})', 'plt.show()']
    return '\n'.join(c)


@api('distribution.categorical')
def categorical(table, column, rows=None, weight=None, freq=None, alpha=0.05, ci_method='wilson', plot=None, table_name='data'):
    """Frequencies of an ordinal or nominal column, and a confidence
    interval for each level's probability (statsmodels proportion_confint:
    Wilson's score interval, JMP's, by default; Agresti-Coull, Jeffreys,
    Clopper-Pearson or Wald). plot: the page's choices for the bar chart
    and the mosaic (see _bar_code), whose code comes back as plot_code
    and mosaic_code."""
    if ci_method not in CI_METHODS:
        return {'error': f'unknown interval method {ci_method!r}'}
    s = data.series(table, column, rows)
    df = pd.DataFrame({column: s})
    if weight or freq:
        df, w = data.weights(df.dropna(), table, weight, freq)
    else:
        df = df.dropna()
        w = np.ones(len(df))
    levels = list(s.cat.categories) if hasattr(s, 'cat') else sorted(df[column].unique())
    counts = pd.Series(w, index=df.index).groupby(df[column], observed=False).sum().reindex(levels, fill_value=0)
    total = float(counts.sum())
    rows_out = []
    cum = 0.0
    for lv, c in counts.items():
        p = c / total if total else float('nan')
        cum += p
        lo, hi = proportion_confint(c, total, alpha=alpha, method=ci_method) if total else (float('nan'), float('nan'))
        rows_out.append({'level': lv, 'count': float(c), 'prob': p, 'se': math.sqrt(p * (1 - p) / total) if total else None,
                         'cum': cum, 'lower': float(lo), 'upper': float(hi)})
    if weight or freq:
        wexpr = ' * '.join(f'df[{json.dumps(v)}]' for v in (weight, freq) if v)
        count_line = f'counts = ({wexpr}).groupby(df[{json.dumps(column)}]).sum()'
    else:
        count_line = f'counts = df[{json.dumps(column)}].value_counts().sort_index()'
    out = {'column': column, 'levels': rows_out, 'n': total, 'n_levels': len(levels), 'n_missing': int(s.isna().sum()), 'alpha': alpha,
           'ci_method': ci_method, 'ci_label': CI_METHODS[ci_method],
           'code': '\n'.join([code_head(table_name, ['from statsmodels.stats.proportion import proportion_confint']) + _rows_text(table, rows),
                              *level_lines(table, [column]), count_line + level_index(table, column),
                              f'print(proportion_confint(counts, counts.sum(), alpha={alpha}, method={ci_method!r}))   # {CI_METHODS[ci_method]}'])}
    if plot is not None:
        out['plot_code'] = _bar_code(table, column, rows, weight, freq, levels, plot, table_name)
        out['mosaic_code'] = _mosaic_code(table, column, rows, weight, freq, levels, plot, table_name)
    return out


# Test Rate: statsmodels' methods for one Poisson rate
RATE_TESTS_1 = {'exact-c': 'exact (central)', 'midp-c': 'mid-p (central)', 'score': 'score', 'wald': 'Wald', 'waldccv': 'Wald, 0.5 added to the variance',
                'sqrt-a': 'Anscombe square root', 'sqrt-v': 'Vandenbroucke square root', 'sqrt': 'square root'}
RATE_CIS_1 = {'exact-c': 'exact (Garwood)', 'midp-c': 'mid-p', 'score': 'score', 'jeff': 'Jeffreys', 'wald': 'Wald', 'waldccv': 'Wald, 0.5 added to the variance',
              'sqrt-a': 'Anscombe square root'}


@api('distribution.test_rate')
def test_rate(table, column, rows=None, rate=1.0, exposure=None, method='exact-c', ci_method='exact-c', weight=None, freq=None, alpha=0.05,
              table_name='data'):
    """Test Rate: the column counts events, each row a unit observed for its
    exposure (1 without one). The rate is the total count over the total
    exposure; its test against a hypothesized rate is statsmodels'
    test_poisson (two-sided and each one-sided) and its interval
    confint_poisson. Freq counts a row as that many units."""
    from statsmodels.stats.rates import confint_poisson, test_poisson
    if method not in RATE_TESTS_1:
        return {'error': f'unknown test method {method!r}'}
    if ci_method not in RATE_CIS_1:
        return {'error': f'unknown interval method {ci_method!r}'}
    if rate is None or not rate > 0:
        return {'error': 'the hypothesized rate must be positive'}
    if exposure and exposure == column:
        return {'error': 'the exposure must be another column'}
    df = data.frame(table, [column, exposure, freq], rows, as_category=False)
    y = df[column].to_numpy(float)
    e = df[exposure].to_numpy(float) if exposure else np.ones(len(df))
    f = df[freq].to_numpy(float) if freq else np.ones(len(df))
    ok = np.isfinite(y) & np.isfinite(e) & (e > 0) & np.isfinite(f) & (f > 0)
    notes = []
    if exposure and np.sum(np.isfinite(y) & ~(np.isfinite(e) & (e > 0))):
        notes.append(f'{int(np.sum(np.isfinite(y) & ~(np.isfinite(e) & (e > 0))))} row(s) without a positive exposure are left out.')
    y, e, f = y[ok], e[ok], f[ok]
    if not len(y):
        return {'error': 'no rows with a count' + (' and a positive exposure' if exposure else '')}
    if not (np.all(y >= 0) and np.all(np.abs(y - np.rint(y)) < 1e-9)):
        return {'error': 'Test Rate needs counts: whole numbers of zero or more'}
    count, expo, units = float(np.sum(f * y)), float(np.sum(f * e)), float(np.sum(f))
    if method in ('exact-c', 'midp-c') and abs(count - round(count)) > 1e-9:
        return {'error': 'the exact tests need a whole total count: Freq must hold whole numbers'}
    tests = {}
    for alt in ('two-sided', 'larger', 'smaller'):
        with np.errstate(divide='ignore', invalid='ignore'):
            r = test_poisson(count, expo, value=float(rate), method=method, alternative=alt)
        tests[alt] = r
    with np.errstate(divide='ignore', invalid='ignore'):
        lo, hi = confint_poisson(count, expo, method=ci_method, alpha=alpha)
    lo, hi = float(lo), float(hi)
    if ci_method == 'midp-c' and count == 0:
        lo = 0.0   # statsmodels' root finding returns the upper limit twice when there are no events
        notes.append('With no events the lower mid-p limit is 0 (statsmodels\' inversion returns the upper limit twice).')
    if ci_method == 'wald' and count == 0:
        notes.append('With no events the Wald interval has no width: use the exact or score interval.')
    est = count / expo
    mu = est * e
    with np.errstate(divide='ignore', invalid='ignore'):
        disp = float(np.sum(f * (y - mu) ** 2 / mu) / (units - 1)) if est > 0 and units > 1 else None
    if disp is not None and disp > 1.5:
        notes.append(f'The Pearson χ²/DF of the counts about the rate is {disp:.3g}: they vary more than a Poisson allows, and the test treats the evidence as stronger than it is.')
    if weight:
        notes.append('Weight is not used by the rate test.')
    out = {'column': column, 'rate0': float(rate), 'count': count, 'exposure': expo, 'units': units, 'rate': est, 'lower': lo, 'upper': hi,
           'method': method, 'method_label': RATE_TESTS_1[method], 'ci_method': ci_method, 'ci_label': RATE_CIS_1[ci_method], 'alpha': alpha,
           'statistic': _num(tests['two-sided'].statistic), 'p_two': _num(tests['two-sided'].pvalue), 'p_greater': _num(tests['larger'].pvalue),
           'p_less': _num(tests['smaller'].pvalue), 'dispersion': disp, 'has_exposure': bool(exposure), 'notes': notes}
    c = [code_head(table_name, ['from statsmodels.stats.rates import test_poisson, confint_poisson']) + _rows_text(table, rows),
         f'd = df[[{", ".join(json.dumps(v) for v in (column, exposure, freq) if v)}]].dropna()']
    if exposure:
        c.append(f'd = d[d[{json.dumps(exposure)}] > 0]')
    fw = f'd[{json.dumps(freq)}]' if freq else '1'
    ex = f'd[{json.dumps(exposure)}]' if exposure else '1'
    if exposure or freq:
        c.append(f'count, exposure = (d[{json.dumps(column)}] * {fw}).sum(), ({ex} * {fw}).sum()')
    else:
        c.append(f'count, exposure = d[{json.dumps(column)}].sum(), len(d)   # without an exposure each row is one unit')
    c.append(f'print(count / exposure, confint_poisson(count, exposure, method={ci_method!r}, alpha={alpha!r}))   # the rate and its {RATE_CIS_1[ci_method]} interval')
    c.append(f'for alt in ["two-sided", "larger", "smaller"]: print(alt, test_poisson(count, exposure, value={float(rate)!r}, method={method!r}, alternative=alt).pvalue)')
    out['code'] = '\n'.join(c)
    return out


def _num(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(f) else f


@api('distribution.test_probs')
def test_probs(table, column, rows=None, probs=None, weight=None, freq=None):
    res = categorical(table, column, rows, weight, freq)
    obs = np.array([r['count'] for r in res['levels']], dtype=float)
    labels = [r['level'] for r in res['levels']]
    p = np.array([float((probs or {}).get(str(l), (probs or {}).get(l, 0)) or 0) for l in labels], dtype=float)
    if p.sum() <= 0:
        return {'error': 'give hypothesised probabilities'}
    p = p / p.sum()
    keep = p > 0
    exp = obs.sum() * p
    chi = stats.chisquare(obs[keep], exp[keep])
    g = stats.power_divergence(obs[keep], exp[keep], lambda_='log-likelihood')
    return {'levels': [{'level': l, 'hypothesized': float(pp), 'observed': float(o) / obs.sum(), 'count': float(o), 'expected': float(e)} for l, pp, o, e in zip(labels, p, obs, exp)],
            'tests': [{'test': 'Likelihood Ratio', 'stat': float(g.statistic), 'df': int(keep.sum() - 1), 'p': float(g.pvalue)},
                      {'test': 'Pearson', 'stat': float(chi.statistic), 'df': int(keep.sum() - 1), 'p': float(chi.pvalue)}],
            'min_expected': float(exp[keep].min())}
