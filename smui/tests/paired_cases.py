"""The calls of test_dates.py and test_units.py: every platform of smui once,
over one made-up table whose columns are days since 1970 (paired.py compares
what they give in two forms of the table).

    columns()               the table, {name: values}
    cases(at, by)           [(function, label, arguments, options), ...]; at
                            and by take a column's name and a number, a place
                            in the column and a length of it, and give the
                            number in the form of the table that is asked for
"""
import numpy as np

DAYS = ['y', 'x', 'w', 'v', 'walk', 'wave', 'level', 'grow', 'since', 'when', 'heavy', 'part', 'se']     # the columns that are days
LENGTHS = ['se']                                                                                         # ... and no date among them, but a length of time
WHENS = ['when', 'heavy']                                                                                # with a time of day
CALENDAR = {'week': 'date'}                                                                              # a date in both forms: a Time ID
N = 72


def columns():
    r, i = np.random.default_rng(7), np.arange(N)
    g, h, s = np.array(['a', 'b', 'c'])[i % 3], np.array(['u', 'v'])[i // 3 % 2], np.array([f's{k:02d}' for k in i // 6])
    x = np.round(19800 + 400 * r.random(N))
    w = np.round(19700 + 0.4 * (x - 19800) + 60 * r.normal(size=N))
    z, q = np.round(r.normal(5, 1, N), 3), np.round(r.normal(0, 1, N), 3)
    of_subject = r.normal(size=12)[i // 6]
    y = np.round(19900 + 0.5 * (x - 19800) + 12 * (i % 3) + 9 * (i // 3 % 2) + 14 * of_subject + 25 * r.normal(size=N))
    late = np.where(r.random(N) < 1 / (1 + np.exp(-(y - 20020) / 50)), 'yes', 'no')
    size = np.array(['lo', 'mid', 'hi'])[np.digitize(y + 30 * r.normal(size=N), [19985, 20050])]
    count = r.negative_binomial(4, 4 / (4 + np.exp(0.6 + 0.004 * (x - 19800)))).astype(float)
    zeros = np.where(r.random(N) < 0.25, 0.0, count)
    cens = (r.random(N) < 0.25).astype(float)
    walk = np.round(20000 + np.cumsum(r.normal(0, 9, N)))
    wave = np.round(20000 + 2 * i + 30 * np.sin(2 * np.pi * i / 12) + 6 * r.normal(size=N))
    grow = np.round(20000 + 300 / (1 + np.exp(-(x - 20000) / 60)) + 8 * r.normal(size=N))
    pos = np.round(np.exp(1 + 0.004 * (x - 19800) + 0.3 * r.normal(size=N)), 3)
    se = np.round(2 + 6 * r.random(N))
    r2, r3 = np.random.default_rng(5), np.random.default_rng(11)
    heavy = np.round(20000 + 20 * r2.standard_t(3, N), 2)
    level = np.round(20000 + np.cumsum(r3.normal(1, 9, N)) + np.cumsum(r3.normal(0, 4, N).reshape(6, 12), axis=0).ravel() + 12 * np.sin(np.pi * i / 6))
    return {'y': y, 'x': x, 'w': w, 'z': z, 'q': q, 'g': g, 'h': h, 's': s, 'late': late, 'size': size, 'count': count, 'zeros': zeros, 'cens': cens, 'v': 19800.0 + 14 * (i % 6),
            'week': (19000.0 + 7 * i) * 86400000, 'walk': walk, 'wave': wave, 'level': level, 'grow': grow, 'pos': pos, 'when': y + 0.25 * (i % 4), 'heavy': heavy,
            'since': x - x.min(), 'part': np.where(i % 9 == 4, np.nan, y), 'se': se}


# What differs between the two forms by design, or is no more exact than a search leaves it: options of Pair's calls.
# A time series is fitted in units of its own: the code's variables of the fit are in them, MAPE is blank for dates
SERIES = {'leave': r'mape|summary\[\d+\]\[1\]|resid_diag\.mean|params\.rows\[\d+\]\.(t|p)$', 'tol': 2e-3, 'tiny': 1e-7,
          'vars_leave': r'^(yf|xs|x|q|fc|fv|v|Y|X|x_at|Xf|spread|cycle|trend|u0|best|s|p|yd|lev|prev|pi|fr)(\[|$)'}
META = {'leave': r'measure\.null'}                                     # (no effect is 0, of a date there is none)
STANDARD = {'vars_leave': '^(X|S|e|m|L|V)'}                            # (the code standardizes columns that need it)
# Fit Curve counts dates from the first: a model has a parameter less or more in its table, an inflection is a date and has no test.
# A response, or a column, far from zero is fitted from an origin of its own: params (what the codes start from) and the codes' columns are from there
CURVE = {'leave': r'letters|estimates\[\d\]\.(t|p)$|\.params$', 'tol': 1e-4, 'code_tol': 1e-3, 'vars_leave': r'^(p0|d|s)(\[|$)'}
# The additive model is fitted in units of its own where the columns need them: the search for the smoothness is in these
ADDITIVE = {'vars_leave': r'^(xs|xo|crit|start|simplex|alpha)(\[|$)'}
FAMILIES = ('normal', 'lognormal', 'weibull', 'exponential', 'gamma', 'logistic', 't', 'cauchy', 'normal2', 'johnsonsu', 'johnsonsb')


def cases(at=lambda column, v: v, by=lambda column, v: v):
    xgz, trees = [['x'], ['g'], ['z']], {'x': ['x', 'w', 'z', 'g'], 'seed': 1}
    limits = {'lsl': at('y', 19900.0), 'usl': at('y', 20200.0), 'target': at('y', 20050.0)}
    study = {'inputs': {'layout': 'es', 'effect': 'y', 'se': 'se'}}
    member = lambda k, c: {'id': k, 'name': c, 'kind': 'pred', 'columns': [{'name': c}]}   # noqa: E731
    series = lambda fn, label='', opts=SERIES, **kw: (f'timeseries.{fn}', label, {'time': 'week', **kw}, opts)   # noqa: E731
    return [
        # ---- Distribution
        ('distribution.continuous', '', dict(column='y'), {}),
        ('distribution.test_mean', '', dict(column='y', mu=at('y', 20000.0)), {}),
        ('distribution.test_sd', '', dict(column='y', sigma=by('y', 40.0)), {}),
        ('distribution.effect', '', dict(column='y', mu=at('y', 20000.0)), {}),
        ('distribution.bayes_t', '', dict(column='y', mu=at('y', 20000.0)), {}),
        ('distribution.equivalence', '', dict(column='y', low=at('y', 19990.0), upp=at('y', 20050.0)), {}),
        ('distribution.intervals', '', dict(column='y', k_future=2), {}),
        ('distribution.ci', '', dict(column='y'), {}),
        ('distribution.qq', '', dict(column='y'), {}),
        ('distribution.capability', '', dict(column='y', **limits), {}),
        ('distribution.fit_all', '', dict(column='when'), {}),
        *(('distribution.fit', k, dict(column='heavy' if k == 'johnsonsu' else 'when', dist=k), dict(tol=5e-3 if 'johnson' in k else 1e-5, after='curve_code')) for k in FAMILIES),
        # ---- Fit Y by X, Matched Pairs
        ('bivariate.bivariate', '', dict(y='y', x='x'), {}),
        ('bivariate.fit_mean', '', dict(y='y', x='x', want_rows=True), {}),
        *(('bivariate.fit_poly', f'of degree {k}', dict(y='y', x='x', degree=k, want_rows=True), {}) for k in (1, 2, 3)),
        ('bivariate.fit_spline', '', dict(y='y', x='x', want_rows=True), {}),
        ('bivariate.fit_lowess', '', dict(y='y', x='x', want_rows=True), {}),
        ('bivariate.fit_each', '', dict(y='y', x='v', want_rows=True), {}),
        *(('bivariate.fit_orthogonal', m, dict(y='y', x='x', mode=m), dict(leave=r'plot\.fit')) for m in ('univariate', 'equal')),               # (lines of the graph's code)
        ('bivariate.fit_robust', '', dict(y='y', x='x', want_rows=True), {}),
        ('bivariate.fit_quantile', '', dict(y='y', x='x', tau=0.7, want_rows=True), {}),
        ('bivariate.density_ellipse', '', dict(y='y', x='x'), {}),
        ('bivariate.nonpar_density', '', dict(y='y', x='x'), {}),
        ('bivariate.bivariate_bf', '', dict(y='y', x='x'), {}),
        ('bivariate.oneway', '', dict(y='y', x='g'), {}),
        ('bivariate.oneway', 'with a block', dict(y='y', x='g', block='h'), {}),
        ('bivariate.oneway_ttest', '', dict(y='y', x='h'), {}),
        ('bivariate.oneway_anom', '', dict(y='y', x='g'), {}),
        *(('bivariate.oneway_compare', m, dict(y='y', x='g', method=m), {}) for m in ('student', 'tukey')),
        ('bivariate.oneway_nonpar', '', dict(y='y', x='g'), {}),
        ('bivariate.oneway_effect', '', dict(y='y', x='g'), {}),
        ('bivariate.ttest_effect', '', dict(y='y', x='h'), {}),
        ('bivariate.oneway_equivalence', '', dict(y='y', x='h', delta=by('y', 20.0)), {}),
        ('bivariate.oneway_unequal_var', '', dict(y='y', x='g'), {}),
        ('bivariate.oneway_bf', '', dict(y='y', x='h'), {}),
        ('bivariate.oneway_densities', '', dict(y='y', x='g'), {}),
        ('bivariate.logistic', '', dict(y='late', x='x'), {}),
        ('bivariate.logistic', 'of three levels', dict(y='size', x='x'), {}),
        ('bivariate.logistic_inverse', '', dict(y='late', x='x'), {}),
        ('bivariate.logistic_rows', '', dict(y='late', x='x'), {}),
        ('matchedpairs.analyze', '', dict(y1='y', y2='w'), {}),
        ('matchedpairs.effect', '', dict(y1='y', y2='w'), {}),
        ('matchedpairs.bayes', '', dict(y1='y', y2='w'), {}),
        ('manytests.fit', '', dict(y=['y', 'z'], x=['x', 'g', 'w']), {}),
        # ---- Fit Model
        ('fitmodel.ls', '', dict(y='y', effects=xgz, vif=True, dw=True, sequential=True, corr=True, ccpr=True), {}),
        ('fitmodel.ls', 'with a square and a product', dict(y='y', effects=[['x'], ['x', 'x'], ['g'], ['x', 'g']]), dict(tiny=1e-7)),
        ('fitmodel.ls', 'with robust errors', dict(y='z', effects=[['x'], ['w']], robust={'type': 'HC3'}), {}),
        ('fitmodel.stepwise', '', dict(y='y', effects=[['x'], ['w'], ['z'], ['q'], ['g']], action='go'), {}),
        ('fitmodel.all_models', '', dict(y='y', effects=[['x'], ['w'], ['z']]), {}),
        ('fitmodel.model_average', '', dict(y='y', effects=[['x'], ['w'], ['z']]), {}),
        ('fitmodel.quantreg', '', dict(y='y', effects=[['x'], ['z']]), dict(tol=1e-3, leave=r'summary\.rows\[7\]')),
        ('fitmodel.glm', 'normal', dict(y='y', effects=xgz), {}),
        ('fitmodel.glm', 'binomial', dict(y='late', effects=[['x'], ['z']], dist='binomial'), {}),
        ('fitmodel.glm', 'Poisson', dict(y='count', effects=[['x'], ['g']], dist='poisson'), {}),
        ('fitmodel.glm', 'negative binomial', dict(y='count', effects=[['x'], ['g']], dist='negbin'), {}),
        ('fitmodel.glm', 'gamma', dict(y='pos', effects=[['x'], ['z']], dist='gamma', link='log'), {}),
        ('fitmodel.logistic', 'nominal', dict(y='late', effects=[['x'], ['z']]), {}),
        ('fitmodel.logistic', 'nominal, of three levels', dict(y='size', effects=[['x']], ordinal=False), {}),
        ('fitmodel.logistic', 'ordinal', dict(y='size', effects=[['x'], ['z']], ordinal=True), {}),
        *(('fitmodel.penreg', m, dict(y='y', effects=[['x'], ['w'], ['z'], ['q']], method=m, n_grid=25), {}) for m in ('lasso', 'enet', 'ridge', 'forward')),
        ('fitmodel.penreg', 'adaptive', dict(y='y', effects=[['x'], ['w'], ['z']], method='lasso', adaptive=True, n_grid=25), {}),
        ('fitmodel.gee', '', dict(y='y', effects=[['x'], ['g']], subject='s'), dict(leave='score_norm')),
        ('fitmodel.gee', 'AR(1)', dict(y='y', effects=[['z']], subject='s', time='v', corr='ar1'), dict(leave='score_norm')),
        ('fitmodel.iv', '', dict(y='y', effects=[['x'], ['z']], endog=['x'], instruments=['w']), {}),
        ('fitmodel.manova', '', dict(y=['y', 'w'], effects=[['g'], ['x']]), dict(leave=r'tests\[1\]|H\.Intercept')),      # (the Intercept's test: a covariate of dates at its mean, a plain one at 0)
        ('fitmodel.mixed', '', dict(y='y', effects=[{'names': ['x']}, {'names': ['g']}, {'names': ['s'], 'random': True}]), {}),
        ('fitmodel.regdiag', '', dict(y='y', effects=[['x'], ['z']], tests=['bp', 'white', 'gq', 'reset', 'hc', 'rainbow', 'bg', 'jb', 'omni']), {}),
        ('fitmodel.recursive', '', dict(y='y', effects=[['x']]), {}),
        ('fitmodel.compare', '', dict(y='y', effects=xgz, effect='g'), {}),
        ('fitmodel.contrast', '', dict(y='y', effects=xgz, effect='g', coefs=[[1, -1, 0]]), {}),
        ('fitmodel.interaction', '', dict(y='y', effects=xgz), {}),
        ('fitmodel.inverse', '', dict(y='y', effects=[['x'], ['g']], factor='x', values=[at('y', 20030.0)]), {}),
        ('gam.fit', '', dict(y='y', smooth=['x', 'z'], linear=['g']), ADDITIVE),
        # ---- lifetimes and curves
        ('survival.km', '', dict(time='y', censor='cens', group='h'), dict(leave=r'plot\.x')),                             # (a curve over dates begins at the first)
        ('survival.fit_groups', '', dict(time='y', censor='cens', group='h', dists=['weibull', 'lognormal', 'exponential']), {}),
        ('lifedist.fit', '', dict(time='y', censor='cens', dists=['weibull', 'lognormal', 'normal', 'logistic']), dict(leave='curves|grids')),
        *(('parametric.fit', k, dict(time='y', censor='cens', effects=['x', 'g'], dist=k), dict(leave=r'estimates\.rows\[0\]\.chisq')) for k in ('weibull', 'normal')),
        ('phreg.fit', '', dict(time='y', censor='cens', effects=['x', 'g']), dict(leave='baseline.time')),
        *(('fitcurve.fit', m, dict(y='grow', x='since', model=m), CURVE) for m in ('linear', 'quadratic', 'logistic4', 'gompertz4', 'probit4')),
        # ---- quality
        ('quality.control_chart', 'of single values', dict(y='y', chart='ir'), {}),
        ('quality.control_chart', 'EWMA', dict(y='y', chart='ewma'), {}),
        ('quality.control_chart', 'of means', dict(y='y', chart='xbar_s', subgroup='s'), {}),
        ('quality.runs_test', '', dict(y='y'), {}),
        ('quality.capability', '', dict(columns=['y'], specs={'y': limits}), {}),
        ('quality.variability', '', dict(y='y', xs=['g', 'h']), {}),
        # ---- many columns
        ('multivariate.fit', '', dict(columns=['y', 'x', 'w', 'z']), {}),
        ('multivariate.distance', '', dict(columns=['y', 'x', 'z']), {}),
        ('multivariate.nonparametric', '', dict(columns=['y', 'x', 'z']), {}),
        ('multivariate.outliers', '', dict(columns=['y', 'x', 'z']), STANDARD),
        ('pca.fit', '', dict(columns=['y', 'x', 'w', 'z']), {}),
        ('factor.fit', '', dict(columns=['y', 'x', 'w', 'z', 'q'], n_factors=1), {}),
        ('discriminant.fit', '', dict(y=['y', 'x', 'z'], x='g'), {}),
        ('discriminant.stepwise', '', dict(y=['y', 'x', 'z'], x='g', entered=['y']), {}),
        ('hcluster.fit', '', dict(columns=['y', 'x', 'z'], n_clusters=3), {}),
        ('hcluster.fit', 'of columns as they are', dict(columns=['y', 'x'], standardize='none', n_clusters=3), {}),
        ('kmeans.fit', '', dict(columns=['y', 'x', 'z']), {}),
        ('kmeans.fit', 'of columns as they are', dict(columns=['y', 'x'], standardize=False), {}),
        ('mixtures.fit', '', dict(columns=['y', 'x'], k_min=2, seed=3, tours=3), {}),
        ('mds.fit', '', dict(columns=['y', 'x', 'z']), STANDARD),
        ('outliers.quantile', '', dict(columns=['y', 'x']), {}),
        ('outliers.robust', '', dict(columns=['y', 'x']), {}),
        ('outliers.knn', '', dict(columns=['y', 'x', 'z']), {}),
        ('outliers.multivariate', '', dict(columns=['y', 'x', 'z']), STANDARD),
        ('copula.margins', '', dict(columns=['when', 'z']), {}),
        ('copula.fit', '', dict(columns=['y', 'x'], families=['gaussian', 'clayton']), {}),
        # ---- counts, causes, imputation, studies, designs
        *(('counts.fit', m, dict(y='zeros', x=['x', 'z'], model=m), {}) for m in ('poisson', 'nb2', 'zip')),
        ('counts.margeff', '', dict(y='count', x=['x', 'z'], model='poisson'), {}),
        ('treatment.fit', '', dict(y='y', treatment='h', outcome=['x', 'z']), {}),
        ('treatment.estimates', '', dict(y='y', treatment='h', outcome=['x', 'z']), {}),
        ('treatment.outcome_models', '', dict(y='y', treatment='h', outcome=['x', 'z']), {}),
        ('mediation.fit', '', dict(y='y', treatment='h', mediator='x', covariates=['z'], n_rep=100), {}),
        ('mi.fit', '', dict(columns=['part', 'x', 'z'], response='part', effects=[['x'], ['z']], m=5), {}),
        ('tables.missing_report', '', dict(columns=['y', 'x', 'part']), {}),
        *((f'meta.{m}', '', study, META) for m in ('combine', 'leave_one_out', 'cumulative')),
        ('meta.regression', '', {**study, 'covariates': ['x']}, META),
        ('doe.evaluate', '', dict(factors=['x', 'z']), {}),
        ('sensitivity.measures', '', dict(y='y', x=['x', 'w', 'z']), {}),
        ('sensitivity.regional', '', dict(y='y', x=['x', 'w', 'z']), {}),
        ('sensitivity.distribution', '', dict(y='y', x=['x', 'z'], boots=20), {}),
        # ---- trees, forests, networks, neighbours
        ('partition.fit', '', dict(y='y', **trees, steps=[{'op': 'split', 'n': 4}]), {}),
        ('partition.cart_fit', '', dict(y='y', **trees), {}),
        ('ensemble.fit', 'forest', dict(y='y', **trees, kind='forest', settings={'trees': 20}), {}),
        ('ensemble.fit', 'boosted', dict(y='y', **trees, kind='boosted'), {}),
        ('uplift.fit', '', dict(y='y', treatment='h', x=['x', 'z', 'g'], steps=[{'op': 'split', 'n': 3}]), dict(codes=r'^(?!plots\.tree)')),      # (the boxes are as wide as their texts)
        ('knn.fit', '', dict(y='y', x=['x', 'z'], k=5), {}),
        ('naivebayes.fit', '', dict(y='size', x=['x', 'z', 'g']), {}),
        ('svm.fit', '', dict(y='late', x=['x', 'z'], seed=1), {}),
        ('svm.fit', 'regression', dict(y='y', x=['x', 'z'], seed=1), dict(tol=1e-3, leave=r'\.mp?e$')),                    # (as exact as libsvm's search; the mean error is a rest of it)
        ('neural.fit', '', dict(y=['y'], x=['x', 'z'], seed=1), {}),
        ('gaussproc.fit', '', dict(y='y', x=['x', 'z'], seed=1, restarts=2, nugget=True), {}),
        ('pls.fit', '', dict(y=['y'], x=['x', 'w', 'z', 'q'], seed=1), {}),
        ('manymodels.fit', '', dict(y='y', **trees, portion=0.3, methods=['linear', 'stepwise', 'enet', 'tree', 'forest', 'knn', 'svm']), {}),
        ('compare.fit', '', dict(y='y', models=[member('m1', 'walk'), member('m2', 'w')]), {}),
        # ---- time series
        series('series', y='walk'),
        series('arima', '(1,1,1)', y='walk', p=1, d=1, q=1, h=6),
        series('arima', 'seasonal', y='wave', p=1, P=1, s=12, h=6),
        series('arima', 'with an input', y='wave', p=1, inputs=[{'name': 'x'}], h=0),
        *(series('smooth', m, y='wave', method=m, h=6) for m in ('simple', 'linear', 'winters')),
        series('ets', opts={**SERIES, 'tol': 1e-2}, y='level', trend='N', seasonal='A', h=6),
        series('structural', y='wave', trend='local level', seasonal=12, h=6),
        series('theta', y='walk', h=6),
        series('benchmark', y='walk', method='drift', h=6),
        series('sma', y='walk'),
        series('decompose', y='wave'),
        series('filter', y='walk'),
        series('detrend', y='wave'),
        series('difference', y='walk'),
        series('zivot', y='walk'),
        series('ardl', y='walk', inputs=['wave'], maxlag=2, maxorder=2, h=0),
        series('ccf', y='walk', inputs=['wave']),
        series('spectral', y='wave'),
        series('subseries', y='wave'),
        series('markov', y='walk', h=6),
        series('cv', y='walk', models=[{'id': 1, 'name': 'a', 'fn': 'timeseries.arima', 'args': {'p': 1, 'd': 1}}], origins=3, horizon=4),
        ('tsforecast.fit', '', dict(series=[{'key': 'w', 'label': 'w', 'y': 'wave', 'rows': None, 'excluded': []}], time='week', h=6, period=12, models='additive'), SERIES),
        *((f'multits.{m}', '', dict(y=['walk', 'wave'], time='week'), SERIES) for m in ('series', 'select_order', 'var', 'granger', 'irf', 'fevd', 'forecast', 'engle_granger', 'johansen', 'vecm')),
        # ---- what graphs and tables are made of
        ('graph.fit', '', dict(x='x', y='y', degree=2), {}),
        ('graph.smoother', '', dict(x='x', y='y', conf=True), {}),
        ('graph.smoother', 'lowess', dict(x='x', y='y', method='lowess'), {}),
        ('graph.kde1', '', dict(y='y'), {}),
        ('graph.density', '', dict(x='x', y='y'), {}),
        ('graph.ellipse', '', dict(x='x', y='y'), {}),
        ('graph.summary', '', dict(y='y', boxes=True), {}),
        ('graph.bean', '', dict(y='y'), {}),
        ('graph.interp', '', dict(x='x', y='w', z='y'), {}),
        ('graph.fbox', '', dict(y=['y', 'walk', 'w']), {}),
        ('graph.hdr', '', dict(y=['y', 'walk', 'w']), {}),
        ('tables.summary', '', dict(group=['g'], columns=['y', 'x'], stats=['Mean', 'Std Dev', 'Min', 'Max', 'Range', 'Std Err', 'Median']), {}),
        ('tables.tabulate', '', dict(row_chains=[['g']], analysis=['y'], stats=['N', 'Mean', 'Std Dev']), {}),
    ]
