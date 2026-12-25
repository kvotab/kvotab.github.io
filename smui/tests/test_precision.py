#!/usr/bin/env python3
"""No digit is lost to the size of a column's numbers, nor to how far from zero
they lie.

test_units.py asks every platform for the same results whatever the unit, with
columns some million times larger or smaller, or a million away from zero.
Here are the sizes at which the arithmetic itself gives way where a model is
fitted to the numbers as they are: the square of a column of 1e-12 is 1e-24
beside the ones of the intercept, and in the cube of a number of seconds since
1970 nothing is left of what lies between two of them. One table made here,
and the same table with

    x-40, x+40    the regressors a trillion times smaller, or larger
    y-40, y+40    the responses
    xfar, yfar    the regressors, or the responses, a thousand million away
                  from zero, as a time in seconds since 1970 is

(by powers of two, so that not a digit of the numbers changes). Then

    calls      the models with powers and products of a column, the searches,
               the systems of equations, the tests of many kinds: each gives
               on the six tables what it gives on the first, but for the unit
               (paired.py). DESIGN says what the form does change, and why
    codes      the code shown gives the report's estimates and their standard
               errors on each of the tables
    writers    a number of a column far from zero is written with the digits
               that tell its values apart, in the same way by the page, by the
               engine and by the code shown
    names      so are the numbers in the names of terms, levels and splits, in
               equations and in a chart's code; a level's name is its own; what
               differs after six digits is not taken for the same

    python3 smui/tests/test_precision.py             all of it (two or three minutes)
    python3 smui/tests/test_precision.py 1of4        a part of the calls and the codes; writers and names go with the first
    python3 smui/tests/test_precision.py gee iv      the calls and codes with these in their names
    python3 smui/tests/test_precision.py names       one of the four
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import warnings

import numpy as np

import paired
from backend import Checks, call, table
from paired import Pair

from smui import graph, util

check = Checks()
paired.POWERS = (0, 1, -1, 2, -2, 0.5, -0.5, 3, -3, 4, -4, 5, -5, 6, -6, 8, -8, 10, -10, 12, -12)       # (the covariance of two cubes, the determinant of three series)
HERE = os.path.dirname(os.path.abspath(__file__))
N = 90
XS, YS = ('x', 'w', 'hole'), ('ys', 'y', 'part', 'pos', 't', 'a1', 'a2', 'se')
FAR_YS = ('ys', 'y', 'part', 'a1', 'a2')           # (a lifetime begins at zero, and so does what a gamma distribution is for)
FORMS = {'x-40': {c: (2.0 ** -40, 0.0) for c in XS}, 'x+40': {c: (2.0 ** 40, 0.0) for c in XS}, 'y-40': {c: (2.0 ** -40, 0.0) for c in YS}, 'y+40': {c: (2.0 ** 40, 0.0) for c in YS},
         'xfar': {c: (1.0, 2.0 ** 30) for c in XS}, 'yfar': {c: (1.0, 2.0 ** 30) for c in FAR_YS}}
# (beside a thousand million a double has seven digits left for a number of about one)
TOL = {'x-40': 1e-6, 'x+40': 1e-6, 'y-40': 1e-6, 'y+40': 1e-6, 'xfar': 1e-4, 'yfar': 1e-3}


def columns():
    r, i = np.random.default_rng(3), np.arange(N)
    q = lambda v: np.round(np.asarray(v) * 1024.0) / 1024.0   # noqa: E731 (exact in every form of the table)
    x, z = q(4 * r.random(N)), q(r.normal(size=N))
    w = q(0.8 * x + 0.5 * r.normal(size=N))
    y = q(6 + 1.1 * x - 0.3 * x ** 2 + 0.4 * (i % 3) + 0.4 * r.normal(size=18)[i // 5] + 0.5 * r.normal(size=N))
    late = np.where(r.random(N) < 1 / (1 + np.exp(-(-1 + 1.8 * x - 0.4 * x ** 2 + 0.5 * z))), 'yes', 'no')
    size = np.array(['lo', 'mid', 'hi'])[np.digitize(1.5 * x - .3 * x ** 2 + r.logistic(size=N), [0.6, 2.2])]
    m = np.exp(0.8 + 0.7 * x - 0.12 * x ** 2)
    count = r.negative_binomial(4, 4 / (4 + m)).astype(float)
    zeros = np.where(r.random(N) < 0.25, 0.0, count)
    pos = q(np.exp(0.5 + 0.6 * x - 0.1 * x ** 2) * r.gamma(8, 1 / 8, N) + 0.05)
    t = q(np.exp(1 + 0.5 * x - 0.1 * x ** 2) * r.weibull(2.0, N) + 0.05)
    cens = (r.random(N) < .25).astype(float)
    e, a = r.normal(size=(N, 2)), np.zeros((N, 2))
    for k in range(1, N):
        a[k] = np.array([[.5, .2], [-.1, .6]]) @ a[k - 1] + e[k]
    r2 = np.random.default_rng(11)
    b0, b1 = r2.normal(size=18) * .8, r2.normal(size=18) * .6
    ys = q(3 + .5 * x + .1 * x ** 2 + .3 * z + .4 * (i % 3) + b0[i // 5] + b1[i // 5] * x + .4 * r2.normal(size=N))
    return {'ys': ys, 'x': x, 'z': z, 'w': w, 'y': y, 'g': np.array(['a', 'b', 'c'])[i % 3], 'h': np.array(['u', 'v'])[i // 3 % 2], 's': np.array([f's{k:02d}' for k in i // 5]),
            'late': late, 'size': size, 'count': count, 'zeros': zeros, 'pos': pos, 't': t, 'cens': cens, 'v': (i % 5).astype(float), 'part': np.where(i % 9 == 4, np.nan, y),
            'hole': np.where(i % 8 == 3, np.nan, x), 'a1': q(5 + a[:, 0]), 'a2': q(7 + a[:, 1]), 'se': q(0.2 + 0.5 * r.random(N)), 'week': (19000.0 + 7 * i) * 86400000}


SQUARE, CUBE = [['x'], ['x', 'x'], ['z']], [['x'], ['x', 'x'], ['x', 'x', 'x'], ['z']]
BY_G, BY_Z = [['x'], ['g'], ['x', 'g']], [['x'], ['z'], ['x', 'z']]


def cases():
    """[(the function, a label, its arguments), ...]."""
    out = []

    def add(fn, label='', **kw):
        out.append((fn, label, kw))
    for nm, E in (('square', SQUARE), ('cube', CUBE), ('x*g', BY_G), ('x*z', BY_Z)):
        add('fitmodel.ls', nm, y='y', effects=E, vif=True, dw=True, sequential=True, corr=True)
        for dist, resp in (('normal', 'y'), ('binomial', 'late'), ('poisson', 'count'), ('gamma', 'pos'), ('invgauss', 'pos'), ('negbin', 'count'), ('tweedie', 'zeros')):
            add('fitmodel.glm', f'{dist}, {nm}', y=resp, effects=E, dist=dist)
        for kind, kw in (('of two levels', dict(y='late')), ('nominal', dict(y='size', ordinal=False)), ('ordinal', dict(y='size', ordinal=True)), ('ordinal probit', dict(y='size', ordinal=True, distr='probit'))):
            add('fitmodel.logistic', f'{kind}, {nm}', effects=E, **kw)
        for dist, resp in (('normal', 'y'), ('binomial', 'late'), ('poisson', 'count'), ('gamma', 'pos')):
            add('fitmodel.gee', f'{dist}, {nm}', y=resp, effects=E, subject='s', dist=dist)
        add('fitmodel.recursive', nm, y='y', effects=E)
        add('fitmodel.stepwise', nm, y='y', effects=E, action='go')
    for nm, E in (('cube', CUBE), ('x*g', BY_G)):
        add('fitmodel.ls', f'HC3, {nm}', y='y', effects=E, robust={'type': 'HC3'})
        for mth in ('lasso', 'enet', 'forward'):
            add('fitmodel.penreg', f'{mth}, {nm}', y='y', effects=E, method=mth, n_grid=15)
        add('fitmodel.penreg', f'binomial, {nm}', y='late', effects=E, method='enet', dist='binomial', n_grid=15)
        add('fitmodel.penreg', f'poisson, {nm}', y='count', effects=E, method='lasso', dist='poisson', n_grid=15)
        add('fitmodel.manova', nm, y=['y', 'z'] if nm == 'x*g' else ['y', 'a1'], effects=E)
        add('fitmodel.manova', f'repeated, {nm}', y=['y', 'a1', 'a2'], effects=E, response='repeated')
        add('fitmodel.mixed', nm, y='y', effects=[{'names': e} for e in E] + [{'names': ['s'], 'random': True}])
        add('fitmodel.regdiag', nm, y='y', effects=E, tests=['bp', 'white', 'gq', 'reset', 'hc', 'rainbow', 'bg', 'jb', 'omni'])
        add('fitmodel.stepwise', f'logistic, {nm}', y='late', effects=E, action='go')
        add('fitmodel.all_models', nm, y='y', effects=E)
        add('fitmodel.model_average', nm, y='y', effects=E)
        add('fitmodel.interaction', nm, y='y', effects=E)
        add('fitmodel.boxcox', nm, y='pos', effects=E, n=9)
    for nm, kw in (('probit', dict(y='late', dist='binomial', link='probit')), ('cloglog', dict(y='late', dist='binomial', link='cloglog')), ('sqrt', dict(y='count', dist='poisson', link='sqrt')),
                   ('HC0', dict(y='count', dist='poisson', robust={'type': 'HC0'})), ('overdispersed', dict(y='count', dist='poisson', overdispersion=True))):
        add('fitmodel.glm', f'{nm}, cube', effects=CUBE, **kw)
    # instruments
    for nm, kw in (('square', dict(effects=SQUARE, instruments=['w'], ols=True)), ('x*g', dict(effects=BY_G, instruments=['w'], ols=True)), ('two', dict(effects=[['x'], ['z']], instruments=['w', 'a1'])),
                   ('two, HC3', dict(effects=[['x'], ['z']], instruments=['w', 'a1'], robust={'type': 'HC3'})), ('square, HAC', dict(effects=SQUARE, instruments=['w'], robust={'type': 'HAC'})),
                   ('square, clusters', dict(effects=SQUARE, instruments=['w'], robust={'type': 'cluster', 'cluster': 's'}))):
        add('fitmodel.iv', nm, y='y', endog=['x'], **kw)
    # a random intercept and slope that go together
    for nm, E in (('x', [['x'], ['g'], ['z']]), ('square', [['x'], ['x', 'x'], ['g'], ['z']])):
        M = dict(y='ys', effects=[{'names': e} for e in E] + [{'names': ['s'], 'random': True}, {'names': ['x', 's'], 'random': True}], mixed={'rc': [['s', 1], ['x*s', 1]]})
        add('fitmodel.mixed', f'coefficients, {nm}', **M)
        add('mixed.save', nm, **M)
        if nm == 'x':
            for fn, kw in (('lsmeans', dict(effect='g')), ('compare', dict(effect='g', method='tukey')), ('contrast', dict(effect='g', coefs=[[1, -1, 0], [0, 1, -1]])), ('indicator', {}), ('skeleton', {}),
                           ('variogram', dict(columns=['x'])), ('profile_ci', {}), ('simulate', dict(n=3))):
                add(f'mixed.{fn}', nm, **kw, **M)
    # one regressor, and what a graph fits
    for k in range(1, 7):
        add('bivariate.fit_poly', f'degree {k}', y='y', x='x', degree=k, want_rows=True)
    add('graph.fit', 'degree 3', x='x', y='y', degree=3)
    add('bivariate.logistic', 'of two levels', y='late', x='x')
    add('bivariate.logistic', 'of three', y='size', x='x')
    for m in ('linear', 'quadratic', 'cubic', 'exp3', 'logistic4'):
        add('fitcurve.fit', m, y='y', x='x', model=m)
    # counts, lifetimes, causes, studies
    for k in ('poisson', 'nb2', 'nb1', 'gp', 'zip', 'zinb', 'zigp', 'hp', 'hnb'):
        add('counts.fit', f'{k}, square', y='zeros' if k.startswith(('zi', 'h')) else 'count', x=['x', 'z'], model=k, degree=2)
    for k in ('weibull', 'lognormal', 'normal'):
        add('parametric.fit', k, time='t', censor='cens', effects=['x', 'z', 'g'], dist=k)
    add('phreg.fit', time='t', censor='cens', effects=['x', 'z', 'g'])
    for m in ('fit', 'estimates', 'outcome_models'):
        add(f'treatment.{m}', y='y', treatment='h', outcome=['x', 'z'])
    add('meta.regression', inputs={'layout': 'es', 'effect': 'y', 'se': 'se'}, covariates=['x', 'z'])
    # smooth terms
    for nm, kw in (('normal', dict(y='y', smooth=['x', 'z'], linear=['g'])), ('binomial', dict(y='late', smooth=['x', 'z'], linear=['g'], family='binomial')), ('of z, linear in x', dict(y='y', smooth=['z'], linear=['x', 'g'])),
                   ('poisson, linear in x', dict(y='count', smooth=['z'], linear=['x', 'g'], family='poisson')), ('gamma, linear in w', dict(y='pos', smooth=['x', 'z'], linear=['w', 'g'], family='gamma'))):
        add('gam.fit', nm, **kw)
    add('gam.compare', 'of z, linear in x', y='y', smooth=['z'], linear=['x', 'g'])
    add('gam.compare', 'gamma, linear in w', y='pos', smooth=['x', 'z'], linear=['w', 'g'], family='gamma')
    add('gam.profile', y='y', smooth=['z'], linear=['x', 'g'], settings={'x': None, 'z': None, 'g': 'a'})
    # many columns, many models
    add('pca.fit', columns=['y', 'x', 'w', 'z'])
    add('factor.fit', columns=['y', 'x', 'w', 'z', 'a1'], n_factors=1)
    for m in ('linear', 'quadratic', 'regularized'):
        add('discriminant.fit', m, y=['y', 'x', 'z'], x='g', method=m)
    add('multivariate.fit', columns=['y', 'x', 'w', 'z'])
    add('multivariate.distance', columns=['y', 'x', 'z'])
    add('mixtures.fit', columns=['y', 'x'], k_min=2, seed=3, tours=3)
    add('manytests.fit', y=['y', 'late', 'size', 'g'], x=['x', 'z', 'w', 'h'])
    add('pls.fit', y=['y'], x=['x', 'w', 'z'], seed=1)
    add('doe.evaluate', factors=['x', 'z'])
    many = dict(x=['x', 'z', 'g'], seed=1, portion=0.3, methods=['linear', 'stepwise', 'enet'], interactions=True, quadratic=True)
    add('manymodels.fit', 'squares', y='y', **many)
    add('manymodels.fit', 'squares, two levels', y='late', **many)
    # several series
    for lab, kw in (('', {}), ('trend', dict(trend='ct')), ('a column beside them', dict(exog=['x'])), ('that, a trend, two lags', dict(exog=['x'], trend='ct', p=2)), ('differences', dict(diff=True, p=2)), ('three', dict(y=['a1', 'a2', 'y'], p=2))):
        for m in ('var', 'granger', 'irf', 'fevd', 'forecast', 'select_order'):
            add(f'multits.{m}', lab, **{'y': ['a1', 'a2'], 'time': 'week', **({k: v for k, v in kw.items() if k != 'p'} if m == 'select_order' else kw)})
    add('multits.irf', 'cumulative', y=['a1', 'a2'], time='week', orth=False, cumulative=True)
    for det in ('co', 'ci', 'colo', 'cili'):
        add('multits.vecm', det, y=['a1', 'a2'], time='week', deterministic=det)
    add('multits.vecm', 'co, a column beside them', y=['a1', 'a2'], time='week', exog=['x'], k_ar_diff=2)
    add('multits.vecm', 'co, three, two relations', y=['a1', 'a2', 'y'], time='week', rank=2)
    add('multits.johansen', y=['a1', 'a2'], time='week')
    add('multits.engle_granger', y=['a1', 'a2'], time='week')
    add('timeseries.ardl', y='a1', time='week', inputs=['a2'], maxlag=2, maxorder=2, h=0)
    for fn, kw in (('series', {}), ('ccf', dict(inputs=['a2'])), ('zivot', {})):
        add(f'timeseries.{fn}', y='a1', time='week', **kw)
    return out


# What the form of a table does change, by what the number is, or by how a search goes: [(the calls, the forms, paths not to compare, or a tolerance), ...]
DESIGN = [
    ('', '', r'^history|converged_in|n_fits|score_norm|max_abs_estimate'),                                           # how a search went
    ('logistic|counts|phreg|gee|glm', '', r'(odds|ratios)\S*unit|^unit\.rows'),                                              # an odds ratio is per unit
    ('fit_poly', '', r'plot\.fit'),                                                                                  # (lines of the graph's code: some more where a column needs a unit of its own)
    ('gam', '', r'summary\.fits|^estimates\.rows\[0\]\.chisq'),
    ('gee gamma', 'y[-+]', r'qic_sm'),                                                                               # (a quasi-likelihood with the logarithm of the response in it)
    ('glm|gee', 'y[-+]', r'^gof\[\d\]\.p$|^overdispersion$|estimates\[0\]\.(wald|lr|p|p_wald|z|t|lower|upper|estimate)$'),      # an intercept against 0, a deviance in the response's units
    ('parametric', 'y[-+]', r'estimates\.rows\[0\]'),
    ('glm normal', 'yfar', r'\.lr$'),                                                                                # (what is between two sums of squares of numbers of a thousand million)
    ('boxcox', 'y[-+]', '^values'),
    ('manymodels', 'y[-+]', '^best'),
    ('parametric|mixtures|timeseries', '', 1e-4),                                                                    # as exact as their searches
    ('fitcurve', 'far', r'letters|estimates\[\d\]\.(t|p)$|\.params$|summary\.code|curve\.fn'),                       # (counted from a place near the values, which is a letter more in its table)
    ('fitcurve', '', r'^groups\[0\]\.(params|estimates|curve)'),                                                     # (curves whose parameters this table says little of)
    # models of a column far from zero: what they say of x = 0, or against a response of 0, is another thing there
    ('', 'far', r'(^|\.)(mape|mpe|cv|sum|uss|me)(\[|$)|(estimates|terms|expression|pooled|ecm)(\.rows)?\[0\]\.(estimate|se|lower|upper|t|z|p|wald|lr|chisq|w|b|p_wald)$|^constant|resid_diag\.mean'),
    ('ardl', 'yfar', r'^summary\[\d\]'),
    ('coefficients|^mixed', 'xfar', r'coefs\[0\]\.(u|sigma)|covparms\.cov|varcomp\[[01]\]|covparms\.(Var\(Int|Cov)|cp_cover\.(Var\(Int|Cov)|blups.*Intercept|^true|(tests|terms|cover|estimates)\.g'),
    ('profile_ci', 'xfar', r'rows\[[01]\]'),
    ('indicator', 'xfar', r'rows\[0\]'),
    ('mixed coefficients', 'xfar', r'estimates\[\d\]\.(t|p|dfd)'),
    ('repeated', 'xfar', r'within_tests\[1\]'),                                                                       # the times at x = 0
    ('iv', 'xfar', r'first|estimates\.rows\[[12]\]\.(estimate|t|p|lower|upper)$'),
    ('phreg', 'xfar', r'scores\.lp|baseline'),
    ('gam', 'far', r'se_c|^intercept'),
    ('gam', 'far', 1e-3),
    ('treatment', 'far', r'pom\d\.(z|p)|balance'),
    ('meta', 'yfar', r'\.(z|p)$'),
    ('pls', 'far', 'intercept|^b0'),
    ('multits|timeseries', 'far', r'constant|det\[|long_run|params(\.rows)?\[\d+\]\.(z|t)|(params|equations\[\d\])\.rows\[0\]|adf\[0\]'),
    ('vecm (ci|cili)', 'far', r'(beta|alpha)\S*\.(z|t|p)$'),
]
# A random slope over a column far from zero, and its square beside it: refused with a message (names() has it)
REFUSED = re.compile(r'(coefficients,|mixed\.save) square')
INTERCEPT = re.compile(r'^(Intercept|const|Constant|Threshold)')


def without(v):
    """A result without the rows of intercepts and thresholds, and what else stands for a response or a regressor of zero."""
    if isinstance(v, dict):
        return {k: without(q) for k, q in v.items() if not re.search(r'^(intercept|const|H$|warnings_x|covfixed|corr$|design_se|coef$|lin$|recursive|ols)', str(k), re.I)}
    if isinstance(v, list):
        return [without(q) for q in v if not (isinstance(q, dict) and any(INTERCEPT.match(str(q.get(k, ''))) for k in ('term', 'name', 'parameter', 'label', 'source', 'effect', 'variable')))]
    return v


def options(what, form):
    """What DESIGN says of a call on a form of the table: (a pattern of paths not to compare, the tolerance)."""
    leave, tol = [], TOL[form]
    for calls, forms, said in DESIGN:
        if re.search(calls, what) and re.search(forms, form):
            if isinstance(said, float):
                tol = max(tol, said)
            else:
                leave.append(said)
    return '|'.join(leave), tol


PAIRS = {}


def pair(form):
    if form not in PAIRS:
        PAIRS[form] = Pair(check, columns(), FORMS[form], both={'week': 'date'})
    return PAIRS[form]


def quiet(fn, **kw):
    with warnings.catch_warnings():
        warnings.simplefilter('ignore')
        try:
            return call(fn, **kw)
        except Exception as e:   # reported as a failed check
            return {'error': f'{type(e).__name__}: {e}'[:300]}


def calls(argv):
    print('---- calls')
    for fn, label, kw in paired.part_of(cases(), argv):
        what, off, one = f'{fn} {label}'.strip(), {}, None
        for form in FORMS:
            if form == 'xfar' and REFUSED.search(what):
                continue
            P = pair(form)
            one = one if one is not None else quiet(fn, table=P.a, **kw)
            two = quiet(fn, table=P.b, **kw)
            if one.get('error') or two.get('error'):
                off[form] = [one.get('error'), two.get('error')]
                continue
            leave, tol = options(what, form)
            a, b = (without(one), without(two)) if 'far' in form else (one, two)
            bad = paired.walk(a, b, P.units, tol, tiny=1e-6, leave=leave or None)
            if bad:
                off[form] = bad[:3]
        check(f'{what}: the same in every form but for the unit', off, {})


# ---- the codes ----------------------------------------------------------------------------------------------------------------
# The calls whose code is run: a model's report has its estimates, and the code beside it is to give the same.
CODES = r'^(fitmodel\.(ls|gee|logistic|glm) .*cube|fitmodel\.(ls|glm (normal|poisson)|mixed)\S* .*x\*g|fitmodel\.(model_average|iv square|iv two)$|fitmodel\.mixed .*(cube|coefficients)|bivariate\.(fit_poly degree [35]|logistic)|' \
        r'counts\.fit (poisson|nb2|gp|zip|hnb)|phreg|treatment\.|gam\.fit|fitcurve\.fit (quadratic|exp3)|multits\.(var|vecm)|timeseries\.ardl)'
# These give the estimates alone in the units of the table (and the report's standard errors of a relation in the long run are by the delta method)
ESTIMATES = r'vecm|ardl'
# Put before a code and after it: what it prints, and what its fits have as attributes, goes with the numbers that its variables hold.
BEFORE = """
_told = []
def print(*said, **_):
    for q in said:
        q = q.select_dtypes('number').to_numpy() if hasattr(q, 'select_dtypes') else q
        try:
            _told.append(np.asarray(q, dtype=float).ravel())
        except (TypeError, ValueError):
            pass
"""
AFTER = """
for _q in [_w for _v in list(globals().values()) for _w in (_v.values() if isinstance(_v, dict) else _v if isinstance(_v, (list, tuple)) else [_v])]:
    if not isinstance(_q, type) and any(hasattr(_q, _a) for _a in ('params', 'alpha', 'summary')):
        for _a in ('params', 'bse', 'alpha', 'beta', 'gamma', 'det_coef', 'det_coef_coint', 'exog_coefs', 'exog_coint_coefs', 'exog_coefs_coint', 'ci_params', 'ci_bse'):
            for _b in (_a, 'stderr_' + _a):
                _w = getattr(_q, _b, None)
                if _w is not None and not callable(_w):
                    _told.append(np.ravel(np.asarray(_w, dtype=float)))
told = np.concatenate([np.zeros(1), *_told])
"""


def rows_of(v, out=None):
    """The estimates of a result with their standard errors: [(estimate, se), ...]."""
    out = [] if out is None else out
    if isinstance(v, dict):
        if isinstance(v.get('estimate'), float) and isinstance(v.get('se'), float) and not INTERCEPT.match(str(v.get('term') or v.get('name') or '')):
            out.append((v['estimate'], v['se']))
        for k, q in v.items():
            if not re.search(r'code|plot|expression|script|ols|naive|robust|first|unit', str(k)):
                rows_of(q, out)
    elif isinstance(v, list):
        for q in v:
            rows_of(q, out)
    return out


def codes(argv):
    print('---- codes')
    for fn, label, kw in paired.part_of([c for c in cases() if re.search(CODES, f'{c[0]} {c[1]}'.strip())], argv):
        what, off, count = f'{fn} {label}'.strip(), {}, 0
        for form in FORMS:
            if form == 'xfar' and REFUSED.search(what):
                continue
            P = pair(form)
            res = quiet(fn, table=P.b, **kw)
            want = np.array([v[:1] if re.search(ESTIMATES, what) else v for v in rows_of(res)], dtype=float).ravel()
            if res.get('error') or not len(want):
                off[form] = res.get('error') or 'no estimates'
                continue
            got = paired.run(BEFORE + util.dated_code(res['code'], *P.dated[1]) + AFTER, P.csv[1])
            if isinstance(got, str):
                off[form] = got[:300]
                continue
            has = np.abs(np.concatenate(list(got[0].values())))       # (an ordinal model's slopes have the other sign in the code, which says so)
            has = has[np.isfinite(has)]
            near = np.array([np.min(np.abs(has - abs(v))) / abs(v) if v else 0.0 for v in want])
            count = len(want)
            if near.max() > max(1e-4, options(what, form)[1]):
                i = int(near.argmax())
                off[form] = f'{want[i]:.7g} is not among its numbers, by {near[i]:.0e}'
        check(f'{what}: the code gives the {count} estimates{"" if re.search(ESTIMATES, what) else " and standard errors"} of the report on every form', off, {})


# ---- how numbers are written --------------------------------------------------------------------------------------------------
PAGE = r"""
const fs = require('fs'), vm = require('vm'), path = require('path');
const js = process.argv[2], sb = { console, TextEncoder, TextDecoder, setTimeout, clearTimeout };
sb.self = sb; sb.window = sb;
vm.createContext(sb);
for (const f of ['smui-util.js', 'smui-dates.js', 'smui-table.js']) vm.runInContext(fs.readFileSync(path.join(js, f), 'utf8'), sb, { filename: f });
const U = sb.SM.util, q = JSON.parse(fs.readFileSync(0, 'utf8')), column = (values) => ({ dataType: 'numeric', isNumeric: true, format: null, values });
process.stdout.write(JSON.stringify({
  digits: q.digits.map(([most, apart]) => U.digitsFor(most, apart)),
  texts: q.texts.map(([v, sig, far]) => U.fmt(v, { sig, far })),
  columns: q.columns.map((v) => { const c = column(v); return [U.digitsOf(c), U.equationDigits(7, 4, c), U.equationDigits(4, 4, c, column([1, 2, 3])), v.map((x) => U.fmt(x, U.digitsOf(c)))]; }),
}));
"""


def writers():
    print('---- writers')
    r = np.random.default_rng(8)
    k = 1500
    most, apart = 10 ** r.uniform(-14, 14, k), 10 ** r.uniform(-14, 14, k)
    digits = [(float(a), float(b)) for a, b in zip(most, apart)] + [(1.7e9, 1.7e8), (1.7e9, 1.69e8), (2000.0, 2.0), (2000.0, 1.99), (5.0, 0.0), (0.0, 1.0)]
    texts = [(float(s * 10 ** e), int(d), bool(f)) for s, e, d, f in zip(r.choice([-1, 1], 3 * k), r.uniform(-12, 12, 3 * k), r.integers(4, 16, 3 * k), r.integers(0, 2, 3 * k))]
    texts += [(v, 7, f) for v in (0.0, 1.0, -3.0, 1e15, 1e9, 1e-4, 123456789.0, 0.1) for f in (False, True)]
    cols = [[float(c + s * v) for v in np.sort(r.random(12))] for c, s in [(1.7e9, 600.0), (1.7e9, 3e7), (6.58e6, 200.0), (6.58e6, 2e4), (5e-7, 1e-11), (5e-7, 1e-7), (3.0, 1.0), (-2.4e12, 50.0), (101325.0, 3.0), (0.0, 1e9), (1e15, 1e9), (7e-30, 1e-33)]]
    # what they say
    check('six digits do for numbers that differ by a thousandth of their size and more', [util.digits_for(a, b) for a, b in ((2000.0, 2.0), (1.0, 5.0), (5.0, 0.0), (0.0, 1.0), (1e9, 1e9))], [0] * 5)
    told = []
    for v in cols:
        d = util.digits_for(max(map(abs, v)), max(v) - min(v))
        places = np.min(v) + (np.max(v) - np.min(v)) * np.arange(0, 1001) / 1000
        said = [util.number_text(float(p), d, True) if d else util.number_text(float(p)) for p in places]
        told.append((len(set(said)) == 1001, max(len(re.sub(r'\D', '', s.split('e')[0])) for s in said) <= 15))
    check('two numbers a thousandth of a column\'s spread apart are written differently, in no more than 15 digits', told, [(True, True)] * len(cols))
    shown = {'np': np}
    exec('\n'.join(graph._HELPERS['fmt']), shown)   # noqa: S102 (the code that the page shows)
    say = [util.number_text(*q) for q in texts]
    check(f'the code shown writes {len(texts)} numbers as the engine does', [(q, a, b) for q, a in zip(texts, say) if (b := shown['fmt'](*q)) != a][:5], [])
    if not shutil.which('node'):
        return print('no Node here: the page\'s own functions are left out')
    with tempfile.TemporaryDirectory(prefix='smui-precision-') as tmp:
        with open(os.path.join(tmp, 'page.js'), 'w', encoding='utf-8') as f:
            f.write(PAGE)
        run = subprocess.run(['node', os.path.join(tmp, 'page.js'), os.path.join(HERE, '..', 'js')], input=json.dumps({'digits': digits, 'texts': texts, 'columns': cols}), capture_output=True, text=True)
    if run.returncode:
        return check('the page\'s functions run in Node', run.stderr[-600:], '')
    page = json.loads(run.stdout)
    check('the page has as many digits for a column as the engine', [(q, a, b) for q, a in zip(digits, page['digits']) if (b := util.digits_for(*q)) != a][:5], [])
    check('... and writes the same numbers', [(q, a, b) for q, a, b in zip(texts, page['texts'], say) if a != b][:5], [])
    tid = table({f'c{i}': v for i, v in enumerate(cols)} | {'small': [1.0, 2.0, 3.0] * 4})
    off = []
    for i, (v, (one, seven, four, said)) in enumerate(zip(cols, page['columns'])):
        d = util.column_digits(tid, f'c{i}')
        mine = [d, util.equation_digits(7, 4, tid, f'c{i}'), util.equation_digits(4, 4, tid, f'c{i}', 'small'), [util.number_text(x, d, True) if d else util.number_text(x) for x in v]]
        if mine != [one.get('sig', 0), seven['sig'], four['sig'], said]:
            off.append((v[:2], mine, [one, seven, four, said]))
    check('... for whole columns, and for the terms of an equation', off[:3], [])


# ---- names --------------------------------------------------------------------------------------------------------------------
def texts_of(v, out=None):
    """The texts of a result, its codes left out."""
    out = [] if out is None else out
    if isinstance(v, dict):
        for k, q in v.items():
            if not re.search('code|script|plot', str(k)):
                texts_of(q, out)
    elif isinstance(v, list):
        for q in v:
            texts_of(q, out)
    elif isinstance(v, str):
        out.append(v)
    return out


def names():
    print('---- names')
    r, n = np.random.default_rng(5), 90
    u, z, i = np.round(np.sort(r.uniform(0, 600, n)), 1), np.round(r.normal(size=n), 3), np.arange(n)
    stamp, far = 1712345000 + u, np.round(1073741824 + 0.01 * u + 3e-5 * (u - 300) ** 2 + z + r.normal(0, .3, n), 3)
    lv = [1001.001, 1001.002, 1001.003]
    cols = {'stamp': stamp, 'z': z, 'far': far, 'part': np.where(i % 9 == 4, np.nan, far), 'g': np.array(['a', 'b', 'c'])[i % 3], 'h': np.array(['u', 'v'])[r.integers(0, 2, n)], 'code': np.array(lv)[i % 3]}
    t = table(cols, types={'code': 'nominal'})
    square = [['stamp'], ['stamp', 'stamp'], ['z']]
    # a term says from where it counts the column: to a thousandth of what is between its values
    for fn, kw in (('fitmodel.ls', dict(y='far', effects=square)), ('fitmodel.glm', dict(y='far', effects=square)), ('fitmodel.mixed', dict(y='far', effects=[{'names': e} for e in square] + [{'names': ['g'], 'random': True}])),
                   ('bivariate.fit_poly', dict(y='far', x='stamp', degree=2)), ('mi.fit', dict(columns=['part', 'stamp', 'z'], response='part', effects=square, m=3))):
        res = quiet(fn, table=t, **kw)
        at = [float(q) for s in texts_of(res) for q in re.findall(r'\(stamp-([\d.]+(?:e[-+]?\d+)?)\)', s)]
        check(f'{fn}: a squared term names the middle that it is counted from', res.get('error') or (len(at) > 0, bool(np.all(np.abs(np.array(at) - stamp.mean()) < 0.17)) if at else at), (True, True))
    # the equation of its terms, worked out as they are written
    res = call('fitmodel.ls', table=t, y='far', effects=square)
    X = np.column_stack([np.ones(n), u - u.mean(), (u - u.mean()) ** 2, z])
    fit = X @ np.linalg.lstsq(X, far - far.mean(), rcond=None)[0] + far.mean()
    d = util.equation_digits(7, 4, t, 'far', 'stamp')
    said = sum(float(f'{q["estimate"]:.{d - 1}e}') * (1.0 if q['term'] == 'Intercept' else eval(q['term'].replace('--', '+'), {'__builtins__': {}}, {'stamp': stamp, 'z': z})) for q in res['expression'])   # noqa: S307
    check.near('the terms of an equation, worked out as they are written, give the fitted values', float(np.max(np.abs(said - fit))) / float(np.std(far - fit)), 0.0, abs_=5e-3)
    # levels that differ after six digits have names of their own
    want, factor = {'1001.001', '1001.002', '1001.003'}, lambda q: next(v['labels'] for v in q['factors'] if v.get('labels'))
    mixed = [{'names': ['code']}, {'names': ['h'], 'random': True}]
    for fn, kw, of in (('fitmodel.ls', dict(y='z', effects=[['code']]), factor), ('fitmodel.compare', dict(y='z', effects=[['code']], effect='code'), lambda q: [v['level'] for v in q['letters']]),
                       ('mixed.compare', dict(y='z', effects=mixed, effect='code', method='tukey'), lambda q: [v['level'] for v in q['letters']]), ('gam.fit', dict(y='far', smooth=['stamp'], linear=['code']), factor),
                       ('uplift.fit', dict(y='z', treatment='h', x=['stamp', 'code'], steps=[{'op': 'split', 'n': 3}]), lambda q: re.findall(r'1001[.\d]*', ' '.join(v['rule'] for v in q['leaves']))),
                       ('partition.fit', dict(y='far', x=['code'], steps=[{'op': 'split', 'n': 2}], seed=1), lambda q: [re.sub(r'code|[()]', '', v['rule']) for v in q['leaves']])):
        res = quiet(fn, table=t, **kw)
        got = [] if res.get('error') else of(res)
        check(f'{fn}: three levels of a numeric code, three names', res.get('error') or (sorted(set(got)) if fn != 'uplift.fit' else len(got) > 0 and set(got) <= want), sorted(want) if fn != 'uplift.fit' else True)
    # what cannot be fitted says so
    res = quiet('fitmodel.mixed', table=t, y='far', effects=[{'names': e} for e in square] + [{'names': ['g'], 'random': True}, {'names': ['stamp', 'g'], 'random': True}], mixed={'rc': [['g', 1], ['stamp*g', 1]]})
    check('a random slope over a column far from zero with its square beside it: a message', 'too far from zero beside its spread' in str(res.get('error')), True)
    # transactions and items that differ after six digits
    m = 40
    ids, item = np.repeat(np.arange(m), 3), np.concatenate([r.permutation(5)[:3] for _ in range(m)])
    t2 = table({'id': ids.astype(float), 'stamp': 1712345000.5 + 7 * ids, 'item': np.array(['bread', 'jam', 'milk', 'oats', 'tea'])[item], 'number': 1001.001 + item / 1000})
    sets = {}
    for a, b in (('id', 'item'), ('stamp', 'item'), ('id', 'number')):
        q = quiet('association.fit', table=t2, items=[b], id_col=a, min_support=0.05, min_confidence=0.1, min_lift=0.1)
        sets[a, b] = q.get('error') or (q['n_transactions'], q['n_items'], [round(v['support'], 9) for v in q['item_sets']])
    check('association: forty purchases told apart by their time, half a second in it', sets['stamp', 'item'], sets['id', 'item'])
    check('... and five goods by their numbers', sets['id', 'number'][:2], (m, 5))
    check('... with the same supports', sorted(sets['id', 'number'][2]), sorted(sets['id', 'item'][2]))
    # a control chart's code writes the limits as the report does
    res = call('quality.control_chart', table=t, y='far', chart='ir', plot={'limits': True, 'center': True})
    mr = float(np.mean(np.abs(np.diff(far)))) / 1.128379167
    said = marks_of(res.get('plot_code') or res['code'], cols)
    got = sorted(float(v) for v in re.findall(r'10737\d{5}(?:\.\d+)?', ' '.join(said)) if v)[:3] if isinstance(said, list) else said
    check('a control chart\'s code: the limits and the mean beside the chart, each with the digits it takes', [round(v - w, 2) for v, w in zip(got, (far.mean() - 3 * mr, far.mean(), far.mean() + 3 * mr))] if isinstance(got, list) else got, [0.0, 0.0, 0.0])
    # interaction plots have a line for each end of a continuous factor's range
    cols['sevenths'] = z / 7
    res = call('fitmodel.interaction', table=table({k: cols[k] for k in ('far', 'stamp', 'sevenths')}), y='far', effects=[['stamp'], ['sevenths'], ['stamp', 'sevenths']])
    ends = {res['factors'][c['row']]: [q['label'] for q in c['lines']] for c in res['cells']}
    check('interaction plots: the ends of a factor in six digits, those of a column far from zero with the digits that tell them apart', ends,
          {'stamp': [f'{v:.15g}' for v in (stamp.min(), stamp.max())], 'sevenths': [f'{v:.6g}' for v in (z.min() / 7, z.max() / 7)]})
    said = marks_of(res['plot_code'], cols)
    check('... and so does the code', sorted(said) if isinstance(said, list) else said, sorted([*ends, *ends['stamp'], *ends['sevenths']]))


def marks_of(code, cols):
    """The texts of the graph that a code draws, or its error."""
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    import pandas as pd
    out = []
    keep = plt.close

    def close(*a):
        for f in plt.get_fignums():
            out.extend(s.get_text() for ax in plt.figure(f).axes for s in ax.texts)
        keep(*a)
    plt.close = close
    try:
        got = paired.run(code, pd.DataFrame(cols))
    finally:
        plt.close = keep
    return got if isinstance(got, str) else [s for s in out if s]


if __name__ == '__main__':
    args = sys.argv[1:]
    parts = {'calls': calls, 'codes': codes, 'writers': writers, 'names': names}
    only = args.pop(0) if args and args[0] in parts else None
    for name, fn in parts.items():
        if only in (None, name):
            if name in ('calls', 'codes'):
                fn(args)
            elif not args or args[0].startswith('1of'):
                fn()
    sys.exit(check.done())
