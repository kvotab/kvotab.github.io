#!/usr/bin/env python3
"""Count Regression (smui/py/smui/counts.py) outside the browser.

Against statsmodels called directly, for every model family (Poisson, NB2,
NB1, generalized Poisson, zero-inflated Poisson, negative binomial and
generalized Poisson, hurdle Poisson and negative binomial): estimates,
standard errors, log-likelihood, AIC, AICc, BIC; means, variances, P(Y = 0)
and Pearson residuals against statsmodels' predict and resid_pearson; the
rootogram's expected frequencies as sums of predicted probabilities; the
Vuong statistic by its formula (as R's pscl::vuong) from statsmodels'
loglikeobs; the likelihood-ratio tests and their boundary p-values;
statsmodels' get_margeff; the profiler's predictions and delta-method
intervals; likelihood-ratio effect tests by refitting. Published values:
the RAND Health Insurance Experiment counts (statsmodels.datasets.randhie)
with the Stata and R results statsmodels' own tests use (Poisson, NB2, NB1,
ZIP, ZINB, ZIGP), and R pscl's hurdle Poisson of the docvis data. Freq
equals repeated rows; alpha at its bound, no zeros, bad counts and a
separated zero part give messages, not failures. Every model's Python code,
and the comparison's, runs on a CSV export and gives the report's numbers.
The likelihood's exact derivatives (count_loglik) against sums, statsmodels'
log-likelihoods and differences; the fits of counts in the hundreds and
thousands, where statsmodels' searches and second derivatives fail, against
the likelihood by scipy's distributions: at its top, its curvature the
standard errors.

Run with a Python that has numpy, scipy, pandas, patsy and statsmodels 0.14:

    python3 smui/tests/test_counts.py
"""
import contextlib
import io
import math
import os
import re
import sys
import tempfile
import time
import tracemalloc
import warnings

import numpy as np
import pandas as pd
import patsy
from scipy import special, stats

import statsmodels.api as sm
from statsmodels.discrete.count_model import ZeroInflatedGeneralizedPoisson, ZeroInflatedNegativeBinomialP, ZeroInflatedPoisson
from statsmodels.discrete.discrete_model import GeneralizedPoisson, NegativeBinomial, Poisson
from statsmodels.discrete.truncated_model import HurdleCountModel, TruncatedLFNegativeBinomialP, TruncatedLFPoisson

from backend import FAILED, Checks, call, table

warnings.simplefilter('ignore')
check = Checks()
check('counts imports', FAILED.get('counts'), None)
from smui import counts  # noqa: E402

tmp = tempfile.mkdtemp(prefix='smui-counts-')
ALL = counts.ORDER


def run_code(code, frame, name):
    """Write frame as the page exports it (File > Export CSV) and run code there."""
    frame.to_csv(os.path.join(tmp, f'{name}.csv'), index=False)
    ns = {}
    here = os.getcwd()
    os.chdir(tmp)
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            exec(code, ns)
        return ns, None
    except Exception as e:  # reported as a failed check
        return ns, f'{type(e).__name__}: {e}'
    finally:
        os.chdir(here)


def rows_of(t):
    return {r['term']: r for r in t['rows']}


def jmp(name):
    """JMP's name of a patsy column of this file's formulas."""
    m = re.fullmatch(r"C\((\w+), Sum.*\)\[S\.(.+)\]", name)
    return f'{m.group(1)}[{m.group(2)}]' if m else name


def maxdiff(a, b):
    a, b = np.asarray(a, float), np.asarray(b, float)
    return float(np.max(np.abs(a - b))) if a.shape == b.shape and a.size else float('inf')


def near_all(label, got, want, rel=1e-6, abs_=1e-9):
    got, want = np.asarray(got, float), np.asarray(want, float)
    ok = got.shape == want.shape and bool(np.all(np.abs(got - want) <= np.maximum(abs_, rel * np.maximum(1, np.abs(want)))))
    return check(f'{label} (max diff {maxdiff(got, want):.2g})', ok)


# ---------------------------------------------------------------------------
# simulated data: a zero-inflated negative binomial with an exposure
# ---------------------------------------------------------------------------
rng = np.random.default_rng(20260926)
n = 600
age = rng.integers(18, 85, n).astype(float)
sex = rng.choice(['F', 'M'], n)
region = rng.choice(['east', 'north', 'south'], n, p=[0.3, 0.45, 0.25])
years = np.round(rng.uniform(0.5, 3.0, n), 1)
mu = years * np.exp(0.2 + 0.012 * (age - 50) + 0.25 * (sex == 'F') - 0.3 * (region == 'south'))
lam = rng.gamma(1 / 0.6, 0.6 * mu)
visits = rng.poisson(lam).astype(float)
pi = 1 / (1 + np.exp(-(-1.2 + 1.0 * (region == 'east') - 0.02 * (age - 50))))
visits[rng.uniform(size=n) < pi] = 0
LV = {'sex': ['F', 'M'], 'region': ['east', 'north', 'south']}
frame = pd.DataFrame({'age': age, 'sex': sex, 'region': region, 'years': years, 'visits': visits})
tid = table({c: frame[c].tolist() for c in frame.columns}, levels=LV)
X_EFF = ['age', 'sex', 'region']
BASE = dict(table=tid, y='visits', x=X_EFF, exposure='years')
FORM = "age + C(sex, Sum, levels=['F', 'M']) + C(region, Sum, levels=['east', 'north', 'south'])"
Xd = patsy.dmatrix(FORM, frame, return_type='dataframe')
yv, off = frame['visits'].to_numpy(), np.log(frame['years'].to_numpy())
BF = dict(method='bfgs', maxiter=1000, gtol=1e-8, disp=0)


def direct(key, X=Xd, Z=None, y=yv, offset=off):
    """The model fitted by statsmodels here, independently of the backend:
    (params in statsmodels' order, bse, llf, results or parts)."""
    Z = X if Z is None else Z
    kw = {} if offset is None else {'offset': offset}
    if key == 'poisson':
        r = Poisson(y, X, **kw).fit(method='newton', maxiter=100, disp=0)
    elif key in ('nb2', 'nb1'):
        r = NegativeBinomial(y, X, loglike_method=key, **kw).fit(**BF)
        r = r.model.fit(start_params=r.params, method='newton', maxiter=50, disp=0)
    elif key == 'gp':
        r = GeneralizedPoisson(y, X, p=1, **kw).fit(method='newton', maxiter=100, disp=0)
    elif key == 'zip':
        r = ZeroInflatedPoisson(y, X, exog_infl=Z, inflation='logit', **kw).fit(**BF)
        r = r.model.fit(start_params=r.params, method='newton', maxiter=50, disp=0)
        # its second derivatives leave out those by a coefficient of each part: they are taken here from its first ones, by differences
        q = np.asarray(r.params, float)
        steps = np.diag(1e-5 * np.maximum(np.abs(q), 0.01))
        H = np.array([(r.model.score(q + s) - r.model.score(q - s)) / (2 * s.max()) for s in steps])
        return q, np.sqrt(np.diag(np.linalg.inv(-(H + H.T) / 2))), float(r.llf), r
    elif key in ('zinb', 'zigp'):
        z = direct('zip', X, Z, y, offset)[3]
        cls = ZeroInflatedNegativeBinomialP if key == 'zinb' else ZeroInflatedGeneralizedPoisson
        r = cls(y, X, exog_infl=Z, p=2 if key == 'zinb' else 1, **kw).fit(start_params=np.append(z.params, 0.5 if key == 'zinb' else 0.1), **BF)
    else:
        g = sm.GLM((y > 0).astype(float), Z, family=sm.families.Binomial(link=sm.families.links.CLogLog()), offset=offset).fit(maxiter=100)
        g = g.model.fit(start_params=g.params, method='newton', maxiter=100)
        tp = TruncatedLFPoisson(y, X, **kw).fit(method='newton', maxiter=100, disp=0)
        if key == 'hp':
            c = tp
        else:
            c = TruncatedLFNegativeBinomialP(y, X, p=2, **kw).fit(start_params=np.append(tp.params, 0.5), method='newton', maxiter=100, disp=0)
        return (np.concatenate([np.asarray(g.params), np.asarray(c.params)]), np.concatenate([np.asarray(g.bse), np.asarray(c.bse)]),
                float(g.llf + c.llf), (g, c))
    return np.asarray(r.params, float), np.asarray(r.bse, float), float(r.llf), r


# ---- every model family against statsmodels directly ---------------------------------------------
t0 = time.time()
FITS = {}
for key in ALL:
    r = call('counts.fit', model=key, **BASE)
    FITS[key] = r
    check(f'{key}: fits', r.get('error'), None)
    if r.get('error'):
        continue
    p, se, llf, _res = direct(key)
    m = counts._get(tid, None, counts._spec('visits', X_EFF, 1, [], True, 'years', None, None), key)
    near_all(f'{key}: estimates = statsmodels\'', m['params'], p, rel=2e-5, abs_=2e-6)
    near_all(f'{key}: standard errors = statsmodels\'', np.sqrt(np.diag(m['cov'])), se, rel=2e-4, abs_=1e-6)
    check.near(f'{key}: log-likelihood = statsmodels\'', r['llf'], llf, rel=1e-9)
    k = len(p)
    check(f'{key}: k counts every parameter', r['k'], k)
    check.near(f'{key}: AIC = -2 llf + 2k', r['aic'], -2 * llf + 2 * k, rel=1e-9)
    check.near(f'{key}: AICc = AIC + 2k(k+1)/(n-k-1)', r['aicc'], -2 * llf + 2 * k + 2 * k * (k + 1) / (n - k - 1), rel=1e-9)
    check.near(f'{key}: BIC = -2 llf + k log n', r['bic'], -2 * llf + k * math.log(n), rel=1e-9)
    check(f'{key}: converged, no warnings', (r['converged'], r['warn']), (True, []))
    # the report's table: the count part by JMP's term names
    est = rows_of(r['estimates']['count'])
    names = list(Xd.columns)
    sl = m['parts']['count']
    check(f'{key}: the count part\'s terms are JMP\'s', sorted(est), sorted(jmp(c) for c in names))
    bad = [c for j, c in enumerate(names) if abs(est[jmp(c)]['estimate'] - p[sl][j]) > 2e-5 * max(1, abs(p[sl][j]))]
    check(f'{key}: the count part\'s table = the estimates', bad, [])
print(f'  ({time.time() - t0:.1f} s for the nine models)')

# the parameterizations: NB1's variance, GP's, JMP's NB sigma
check('the NB2 variance is mu + alpha mu^2 (JMP\'s sigma is alpha)', 'Var(Y) = μ + αμ²' in counts.VARIANCE['nb2'], True)

# ---- the fitted distributions against statsmodels' predictions -------------------------------------
spec = counts._spec('visits', X_EFF, 1, [], True, 'years', None, None)
for key in ALL:
    m = counts._get(tid, None, spec, key)
    D = m['D']
    ll = D.logpmf(yv)
    check.near(f'{key}: the log-probabilities of the rows sum to the log-likelihood', float(np.sum(ll)), m['llf'], rel=1e-10)
    if key in counts.ZERO and counts.ZERO[key] == 'hurdle':
        continue
    mod = m['res'].model
    b = np.asarray(m['res'].params, float)
    near_all(f'{key}: E[Y] = statsmodels\' predict(which="mean")', D.mean(), mod.predict(b, which='mean'), rel=1e-9)
    near_all(f'{key}: Var(Y) = statsmodels\' predict(which="var")', D.var(), mod.predict(b, which='var'), rel=1e-8)
    near_all(f'{key}: Pearson residuals = statsmodels\' resid_pearson', m['pearson'], m['res'].resid_pearson, rel=1e-8)
    if key in counts.ZERO:
        near_all(f'{key}: P(Y = 0) = statsmodels\' predict(which="prob-zero")', D.p0(), mod.predict(b, which='prob-zero'), rel=1e-9)
# the rootogram's expected frequencies: sums of the predicted probabilities (scipy's pmf of statsmodels' means)
r = FITS['poisson']
muP = counts._get(tid, None, spec, 'poisson')['res'].predict()
K = len(r['dist']['k']) - 1
want = [stats.poisson.pmf(j, muP).sum() for j in range(K)]
near_all('Poisson: expected frequencies = sums of scipy\'s pmf at the fitted means', r['dist']['expected'][:K], want, rel=1e-9)
nb = counts._get(tid, None, spec, 'nb2')['res']
a = float(nb.params[-1])
want = [stats.nbinom.pmf(j, 1 / a, 1 / (1 + a * nb.predict())).sum() for j in range(K)]
near_all('NB2: expected frequencies = sums of the NB2 pmf', FITS['nb2']['dist']['expected'][:K], want, rel=1e-9)
check('observed frequencies = the counts of each value', FITS['poisson']['dist']['observed'][:K], [float(np.sum(yv == j)) for j in range(K)])
if FITS['poisson']['dist']['tail']:
    check('the last bin holds the counts above it', FITS['poisson']['dist']['observed'][K], float(np.sum(yv >= K)))
check.near('Poisson: expected zeros = sum of exp(-mu)', FITS['poisson']['zeros']['predicted'], float(np.sum(np.exp(-muP))), rel=1e-10)

# ... at means that all but vanish, and with next to no overdispersion, where 1 - P(0) and size / (size + mean) lose their digits
tiny = np.array([1e-300, 1e-40, 1e-22, 1e-17, 1e-13, 1e-8])
worst = {}
for fam, p_, a_ in (('poisson', 2, 0.0), ('nb', 2, 1e-12), ('nb', 2, 0.4), ('nb', 1, 0.4), ('gp', 1, 1e-9), ('gp', 1, 0.4)):
    # above zero all but every count is 1 (a negative binomial's by Var = mean (1 + a), and a generalized Poisson's, are of a law of their own)
    first = {('nb', 1): a_ / (1 + a_) / math.log1p(a_), ('gp', 1): math.exp(-a_ / (1 + a_))}.get((fam, p_), 1.0) if a_ else 1.0
    none = {'poisson': tiny, 'nb': tiny if p_ == 2 else tiny * math.log1p(a_) / a_, 'gp': tiny / (1 + a_)}[fam] if a_ else tiny        # P(Y > 0), all but
    H = counts.Dist(fam, p_, a_, tiny, 'hurdle', np.full(6, 0.3))
    V = tiny * {('nb', 1): 1 + a_, ('gp', 1): (1 + a_) ** 2}.get((fam, p_), 1.0)
    one_, zero_ = np.ones(6), np.zeros(6)
    for what, got_, want_ in (('P(Y = 1)', H.pmf(one_), 0.3 * first * one_), ('P(Y <= 1)', H.cdf(one_), 0.7 + 0.3 * first * one_), ('P(Y <= 0)', H.cdf(zero_), 0.7 * one_),
                              ('P(Y > 0)', H.sf(zero_), 0.3 * one_), ('mean', H.mean(), 0.3 * tiny / none), ('variance', H.var(), 0.3 * V / none - (0.3 * tiny / none) ** 2),
                              ('P(0) of the count distribution', counts.Dist(fam, p_, a_, tiny).pmf(zero_), one_), ('its P(Y > 0)', counts.Dist(fam, p_, a_, tiny).sf(zero_), none)):
        worst[what] = max(worst.get(what, 0.0), float(np.max(np.abs(got_ / want_ - 1))) if np.all(np.isfinite(got_)) else np.inf)
check('means of 1e-300 to 1e-8: the hurdle\'s and the count distribution\'s probabilities, mean and variance are their limits', {k_: v_ for k_, v_ in worst.items() if not v_ < 1e-6}, {})
lams_, ks_ = np.repeat([0.2, 3.0, 40.0, 300.0], 5), np.concatenate([[max(0, int(m_ + z_ * math.sqrt(m_))) for z_ in (-3, -1, 0, 1, 4)] for m_ in (0.2, 3.0, 40.0, 300.0)]).astype(float)
worst = 0.0
for p_, a_ in ((1, 1e-14), (2, 1e-14), (1, 1e-11), (2, 1e-11), (1, 1e-10), (2, 1e-10)):
    nb_, po_ = counts.Dist('nb', p_, a_, lams_), counts.Dist('poisson', 2, 0.0, lams_)
    worst = max(worst, *(float(np.max(np.abs(f_(nb_) / f_(po_) - 1))) for f_ in (lambda q: q.pmf(ks_), lambda q: q.cdf(ks_), lambda q: q.sf(ks_))))
check(f'alpha of 1e-14 to 1e-10: the negative binomial\'s probabilities are the Poisson\'s (off by {worst:.0e} at most)', worst < 1e-6, True)

# ---- the tests of a Poisson fit: statsmodels', the two for zeros by formulas that neither overflow nor lose their digits ----------
dg_ = counts._get(tid, None, spec, 'poisson')['res'].get_diagnostic()
near_all('the dispersion tests = statsmodels\'', [v for q in FITS['poisson']['poisson_tests']['dispersion']['rows'] for v in (q['stat'], q['p'])], dg_.test_dispersion().summary_frame()[['statistic', 'pvalue']].to_numpy(float).ravel(), rel=1e-9)
want = [dg_.test_poisson_zeroinflation(method=q) for q in ('prob', 'broek')]
near_all('the tests for excess zeros = statsmodels\'', [v for q in FITS['poisson']['poisson_tests']['zero']['rows'] for v in (q['stat'], q['p'])], [v for q in want for v in (q.statistic, q.pvalue)], rel=1e-9)
gz = np.repeat([0, 1, 2], 8)
Xz = np.column_stack([np.ones(24), gz == 1, gz == 2, np.tile(np.arange(8.0), 3) - 3.5]).astype(float)
for what, means_, zeros_, want in (('means of 800 to 1000, no zeros', (800, 900, 1000), [], (-1.80821762243e-168, -3.14949940543e-224)), ('... a zero', (800, 900, 1000), [0, 5], (1.10606155763e+168, 6.37429656756e+127)),
                                   ('means of 3 and 5, and a level at 1e-12', (3, 1e-12, 5), [0, 5, 17], (4.18016933178, 4.29822714078)), ('... no other zeros', (3, 1e-12, 5), [], (-0.74368271504, -0.447583666534)),
                                   ('means of 200, and a level at 1e-9', (200, 1e-9, 180), [0, 5, 17], (1499212882.4, 1.46405171503e+43))):
    mz = np.array(means_, dtype=float)[gz] * np.exp(0.01 * Xz[:, 3])
    yz = np.round(mz)
    yz[zeros_] = 0
    near_all(f'the tests for excess zeros, {what} (exact arithmetic)', counts._zero_tests(yz, mz, Xz), want, rel=1e-9, abs_=0.0)

# ---- the hurdle model against statsmodels' HurdleCountModel (no exposure, the same effects) -----------
B0 = dict(table=tid, y='visits', x=X_EFF)
spec0 = counts._spec('visits', X_EFF, 1, [], True, None, None, None)
for key, dist in (('hp', 'poisson'), ('hnb', 'negbin')):
    r = call('counts.fit', model=key, **B0)
    h = HurdleCountModel(yv, Xd, dist=dist).fit(method='newton', maxiter=300, disp=0)
    m = counts._get(tid, None, spec0, key)
    near_all(f'{key}: estimates = HurdleCountModel\'s', m['params'], np.asarray(h.params), rel=1e-5, abs_=1e-6)
    near_all(f'{key}: standard errors = HurdleCountModel\'s', np.sqrt(np.diag(m['cov'])), np.asarray(h.bse), rel=1e-4, abs_=1e-6)
    check.near(f'{key}: log-likelihood = HurdleCountModel\'s', r['llf'], float(h.llf), rel=1e-9)
    check.near(f'{key}: AIC = HurdleCountModel\'s', r['aic'], float(h.aic), rel=1e-9)
    b = np.asarray(h.params)
    near_all(f'{key}: E[Y] = HurdleCountModel.predict(which="mean")', m['mean'], h.model.predict(b, which='mean'), rel=1e-5)
    near_all(f'{key}: P(Y = 0) = HurdleCountModel.predict(which="prob-zero")', m['p0'], h.model.predict(b, which='prob-zero'), rel=1e-5)
    near_all(f'{key}: Var(Y) = HurdleCountModel.predict(which="var")', m['var'], h.model.predict(b, which='var'), rel=1e-5)
    Kh = len(r['dist']['k']) - 1
    pr = h.model.predict(b, which='prob', y_values=np.arange(Kh))
    near_all(f'{key}: expected frequencies = sums of HurdleCountModel\'s predict(which="prob")', r['dist']['expected'][:Kh], pr.sum(0), rel=1e-4)
    near_all(f'{key}: Pearson residuals = HurdleCountModel\'s resid_pearson', m['pearson'], h.resid_pearson, rel=1e-4, abs_=1e-6)

# ---- published values: RAND HIE (Stata and R, from statsmodels' own tests) -----------------------------
try:
    from statsmodels.discrete.tests.results.results_discrete import RandHIE
except Exception:  # noqa: BLE001 - a statsmodels install without its tests
    RandHIE = None
if RandHIE is None:
    print('  (statsmodels\' test results are not installed: the RAND HIE checks are skipped)')
else:
    t0 = time.time()
    rh = sm.datasets.randhie.load_pandas().data
    rtid = table({c: rh[c].astype(float).tolist() for c in rh.columns})
    XR = ['lncoins', 'idp', 'lpi', 'fmde', 'physlm', 'disea', 'hlthg', 'hlthf', 'hlthp']

    def order_stata(r, xs, zs=None, alpha=False):
        """The report's estimates in the order of statsmodels' tests: the
        zero part (regressors, const), the count part (regressors, const), alpha."""
        out = []
        if zs is not None:
            e = rows_of(r['estimates']['zero'])
            out += [e[c]['estimate'] for c in zs] + [e['Intercept']['estimate']]
        e = rows_of(r['estimates']['count'])
        out += [e[c]['estimate'] for c in xs] + [e['Intercept']['estimate']]
        if alpha:
            out.append(r['estimates']['alpha']['rows'][0]['estimate'])
        return out

    def se_stata(r, xs):
        e = rows_of(r['estimates']['count'])
        return [e[c]['se'] for c in xs] + [e['Intercept']['se']]

    r = call('counts.fit', table=rtid, y='mdvis', x=XR, model='poisson')
    near_all('RAND HIE Poisson: estimates = Stata\'s', order_stata(r, XR), RandHIE.poisson.params, rel=1e-6)
    near_all('RAND HIE Poisson: standard errors = Stata\'s', se_stata(r, XR), RandHIE.poisson.bse, rel=1e-5)
    check.near('RAND HIE Poisson: log-likelihood = Stata\'s (its printed digits)', r['llf'], RandHIE.poisson.llf, rel=1e-9)
    check.near('RAND HIE Poisson: AIC = Stata\'s', r['aic'], RandHIE.poisson.aic, rel=1e-9)
    check.near('RAND HIE Poisson: BIC = Stata\'s', r['bic'], RandHIE.poisson.bic, rel=1e-9)
    r = call('counts.fit', table=rtid, y='mdvis', x=XR, model='nb2')
    near_all('RAND HIE NB2: estimates and alpha = Stata\'s', order_stata(r, XR, alpha=True), RandHIE.negativebinomial_nb2_bfgs.params, rel=1e-5)
    near_all('RAND HIE NB2: standard errors = Stata\'s', se_stata(r, XR), RandHIE.negativebinomial_nb2_bfgs.bse[:10], rel=2e-3)
    check.near('RAND HIE NB2: log-likelihood = Stata\'s', r['llf'], RandHIE.negativebinomial_nb2_bfgs.llf, rel=1e-9)
    check.near('RAND HIE NB2: AIC = Stata\'s', r['aic'], RandHIE.negativebinomial_nb2_bfgs.aic, rel=1e-9)
    r = call('counts.fit', table=rtid, y='mdvis', x=XR, model='nb1')
    near_all('RAND HIE NB1: estimates and alpha = the reference\'s', order_stata(r, XR, alpha=True), RandHIE.negativebinomial_nb1_bfgs.params, rel=2e-4, abs_=2e-4)
    check.near('RAND HIE NB1: log-likelihood = the reference\'s', r['llf'], RandHIE.negativebinomial_nb1_bfgs.llf, rel=1e-8)
    XZ, ZZ = ['idp', 'lpi', 'fmde'], ['lncoins']
    r = call('counts.fit', table=rtid, y='mdvis', x=XZ, zx=ZZ, model='zip')
    near_all('RAND HIE ZIP: estimates = Stata\'s zip', order_stata(r, XZ, ZZ), RandHIE.zero_inflated_poisson_logit.params, rel=1e-5, abs_=1e-6)
    ez = r['estimates']
    near_all('RAND HIE ZIP: standard errors = Stata\'s', [rows_of(ez['zero'])['lncoins']['se'], rows_of(ez['zero'])['Intercept']['se']]
             + [rows_of(ez['count'])[c]['se'] for c in XZ] + [rows_of(ez['count'])['Intercept']['se']], RandHIE.zero_inflated_poisson_logit.bse, rel=2e-6)
    check.near('RAND HIE ZIP: log-likelihood = Stata\'s', r['llf'], RandHIE.zero_inflated_poisson_logit.llf, rel=1e-9)
    check.near('RAND HIE ZIP: AIC = Stata\'s', r['aic'], RandHIE.zero_inflated_poisson_logit.aic, rel=1e-8)
    r = call('counts.fit', table=rtid, y='mdvis', x=XZ, zx=ZZ, model='zigp')
    check.near('RAND HIE ZIGP: log-likelihood = Stata\'s', r['llf'], RandHIE.zero_inflated_generalized_poisson.llf, rel=2e-6)
    near_all('RAND HIE ZIGP: the count part and alpha = Stata\'s', order_stata(r, XZ, ZZ, alpha=True)[2:], RandHIE.zero_inflated_generalized_poisson.params[2:], rel=2e-3, abs_=2e-3)
    r = call('counts.fit', table=rtid, y='mdvis', x=['idp'], zx=ZZ, model='zinb')
    check('RAND HIE ZINB: fits', r.get('error'), None)
    if not r.get('error'):
        check.near('RAND HIE ZINB: log-likelihood = Stata\'s', r['llf'], RandHIE.zero_inflated_negative_binomial.llf, rel=2e-6)
        near_all('RAND HIE ZINB: the count part and alpha = Stata\'s', order_stata(r, ['idp'], ZZ, alpha=True)[2:], RandHIE.zero_inflated_negative_binomial.params[2:], rel=2e-3, abs_=2e-3)
    print(f'  ({time.time() - t0:.1f} s for RAND HIE)')

# ---- published values: R pscl's hurdle Poisson of the docvis data -------------------------------------
try:
    from statsmodels.discrete.tests.results import results_truncated as rt_
    from statsmodels.sandbox.regression.tests.test_gmm_poisson import DATA as DOC
except Exception:  # noqa: BLE001
    DOC = None
if DOC is None:
    print('  (statsmodels\' test data are not installed: the docvis hurdle checks are skipped)')
else:
    dtid = table({c: DOC[c].astype(float).tolist() for c in ('docvis', 'aget', 'totchr')})
    r = call('counts.fit', table=dtid, y='docvis', x=['aget', 'totchr'], model='hp')
    ref = rt_.hurdle_poisson
    check.near('docvis hurdle Poisson: log-likelihood = R pscl\'s', r['llf'], ref.loglik, rel=1e-9)
    check.near('docvis hurdle Poisson: AIC = R pscl\'s', r['aic'], ref.aic, rel=1e-9)
    check.near('docvis hurdle Poisson: BIC = R pscl\'s', r['bic'], ref.bic, rel=1e-9)
    ez, ec = rows_of(r['estimates']['zero']), rows_of(r['estimates']['count'])
    got = [ez['Intercept']['estimate'], ez['aget']['estimate'], ez['totchr']['estimate'], ec['Intercept']['estimate'], ec['aget']['estimate'], ec['totchr']['estimate']]
    near_all('docvis hurdle Poisson: estimates = R pscl\'s (zero part, count part)', got, ref.params_table[:, 0], rel=1e-4, abs_=2e-5)
    got = [ez['Intercept']['se'], ez['aget']['se'], ez['totchr']['se'], ec['Intercept']['se'], ec['aget']['se'], ec['totchr']['se']]
    near_all('docvis hurdle Poisson: standard errors = R pscl\'s', got, ref.params_table[:, 1], rel=1e-4, abs_=1e-6)
    pr = call('counts.profile', table=dtid, y='docvis', x=['aget', 'totchr'], model='hp', current={'aget': float(DOC['aget'].mean()), 'totchr': float(DOC['totchr'].mean())})
    check.near('docvis hurdle Poisson: the mean at the means = R pscl\'s predict', pr['responses'][0]['current']['pred'], ref.predict_mean, rel=1e-5)
    check.near('docvis hurdle Poisson: P(0) at the means = R pscl\'s predict(type="prob")[0]', pr['responses'][1]['current']['pred'], ref.predict_prob[0], rel=1e-4)

# ---- Model Comparison: the Vuong statistic by its formula, the likelihood ratio tests ----------------------
c = call('counts.compare', which=ALL, **BASE)
check('compare: every model', [x['model'] for x in c['models']], ALL)
check('compare: none failed', c['failed'], [])
byk = {x['model']: x for x in c['models']}
for key in ALL:
    check.near(f'compare: {key} -2LL = the fit\'s', byk[key]['m2ll'], FITS[key]['m2ll'], rel=1e-12)
    check.near(f'compare: {key} dispersion = Pearson chi2/(n - k)', byk[key]['dispersion'], FITS[key]['pearson']['ratio'], rel=1e-12)
check.near('compare: AICc weights sum to 1', sum(x['weight'] for x in c['models']), 1.0, rel=1e-12)


def pscl_vuong(l1, l2, k1, k2):
    m = l1 - l2
    nn = len(m)
    s = np.std(m, ddof=1)
    return [(m.sum() - cc) / (s * math.sqrt(nn)) for cc in (0, k1 - k2, (k1 - k2) * math.log(nn) / 2)]


ll = {}
for key in ('poisson', 'nb2', 'zip', 'zinb'):
    res = direct(key)[3]
    ll[key] = (res.model.loglikeobs(np.asarray(res.params, float)), len(res.params))
vu = {(v['s1'], v['s2']): v for v in c['vuong']}
for a_, b_ in (('zip', 'poisson'), ('zinb', 'nb2'), ('zip', 'nb2'), ('zinb', 'poisson')):
    z = pscl_vuong(ll[a_][0], ll[b_][0], ll[a_][1], ll[b_][1])
    v = vu[(counts.SHORT[a_], counts.SHORT[b_])]
    near_all(f'Vuong {counts.SHORT[a_]} vs {counts.SHORT[b_]}: raw, AIC and BIC z = pscl\'s formula', [v['z'], v['z_aic'], v['z_bic']], z, rel=1e-4, abs_=1e-4)
    check.near(f'Vuong {counts.SHORT[a_]} vs {counts.SHORT[b_]}: one-sided p = Phi(-|z|)', v['p_aic'], float(stats.norm.sf(abs(z[1]))), rel=1e-3, abs_=1e-12)
lr = {x['test']: x for x in c['lr']}
check('LR tests: the nested pairs', sorted(lr), sorted(['Poisson vs NB2', 'Poisson vs NB1', 'Poisson vs GP', 'Poisson vs Hurdle P', 'ZIP vs ZINB', 'ZIP vs ZIGP', 'Hurdle P vs Hurdle NB']))
s_ = 2 * (FITS['nb2']['llf'] - FITS['poisson']['llf'])
check.near('LR Poisson vs NB2: 2 (llf NB2 - llf Poisson)', lr['Poisson vs NB2']['lr'], s_, rel=1e-12)
check.near('LR Poisson vs NB2: alpha = 0 on the boundary, half the chi2(1) p-value', lr['Poisson vs NB2']['p'], 0.5 * float(stats.chi2.sf(s_, 1)), rel=1e-9, abs_=1e-300)
s_ = 2 * (FITS['gp']['llf'] - FITS['poisson']['llf'])
check.near('LR Poisson vs GP: an interior restriction, the full chi2(1) p-value', lr['Poisson vs GP']['p'], float(stats.chi2.sf(s_, 1)), rel=1e-9, abs_=1e-300)
check('LR Poisson vs hurdle Poisson: the zero part\'s parameters, df', lr['Poisson vs Hurdle P']['df'], Xd.shape[1])
check('Vuong: not for the nested pairs', any((v['s1'], v['s2']) == ('NB2', 'Poisson') for v in c['vuong']), False)

# ---- Freq: a row counted f times is f rows ------------------------------------------------------------------
fr = np.where(np.arange(n) % 7 == 0, 3, np.where(np.arange(n) % 5 == 0, 2, 1)).astype(float)
ftid = table({**{c: frame[c].tolist() for c in frame.columns}, 'f': fr.tolist()}, levels=LV)
rep = np.repeat(np.arange(n), fr.astype(int))
etid = table({c: frame[c].to_numpy()[rep].tolist() for c in frame.columns}, levels=LV)
for key in ('poisson', 'zinb', 'hnb'):
    a1 = call('counts.fit', model=key, table=ftid, y='visits', x=X_EFF, exposure='years', freq='f')
    a2 = call('counts.fit', model=key, table=etid, y='visits', x=X_EFF, exposure='years')
    check.near(f'Freq {key}: log-likelihood = the repeated rows\'', a1['llf'], a2['llf'], rel=1e-9)
    near_all(f'Freq {key}: estimates = the repeated rows\'', [x['estimate'] for x in a1['estimates']['count']['rows']], [x['estimate'] for x in a2['estimates']['count']['rows']], rel=1e-6)
    near_all(f'Freq {key}: observed and expected frequencies = the repeated rows\'', a1['dist']['observed'] + a1['dist']['expected'], a2['dist']['observed'] + a2['dist']['expected'], rel=1e-6)
    check(f'Freq {key}: n is the sum of Freq, the rows are the table\'s', (a1['n'], len(a1['rows'])), (float(fr.sum()), n))
c1 = call('counts.compare', which=['poisson', 'zip'], table=ftid, y='visits', x=X_EFF, exposure='years', freq='f')
c2 = call('counts.compare', which=['poisson', 'zip'], table=etid, y='visits', x=X_EFF, exposure='years')
check.near('Freq: the Vuong z = the repeated rows\'', c1['vuong'][0]['z'], c2['vuong'][0]['z'], rel=1e-6)
bad = call('counts.fit', model='poisson', table=table({'y': [0.0, 1, 2, 3], 'f': [1, 1.5, 1, 1]}), y='y', freq='f')
check('Freq must be whole numbers', 'whole numbers' in (bad.get('error') or ''), True)

# ---- alpha at its bound, no zeros, bad counts, separation: messages, not failures ------------------------------
rng2 = np.random.default_rng(7)
x1 = rng2.normal(size=400)
yp = rng2.poisson(np.exp(0.5 + 0.4 * x1)).astype(float)
ptid = table({'x': x1.tolist(), 'y': yp.tolist()})
r = call('counts.fit', model='nb2', table=ptid, y='y', x=['x'])
rp = call('counts.fit', model='poisson', table=ptid, y='y', x=['x'])
check('Poisson data: NB2 goes to alpha = 0', r['boundary'], 'alpha')
check.near('Poisson data: the NB2 is the Poisson', r['llf'], rp['llf'], rel=1e-8)
check('Poisson data: alpha = 0 is said', any('lower bound 0' in w for w in r['warn']), True)
check('Poisson data: alpha 0 shown without a standard error', (r['estimates']['alpha']['rows'][0]['estimate'], r['estimates']['alpha']['rows'][0]['se']), (0.0, None))
check('Poisson data: NB2 k without alpha', r['k'], 2)
cc = call('counts.compare', which=['poisson', 'nb2', 'zip', 'zinb', 'hp', 'hnb'], table=ptid, y='y', x=['x'])
lrp = {x['test']: x for x in cc['lr']}
check('Poisson data: the LR test of alpha = 0 is 0 with p = 1', (round(lrp['Poisson vs NB2']['lr'], 6), lrp['Poisson vs NB2']['p']), (0.0, 1.0))
check('Poisson data: every model still reports', cc['failed'], [])
m1 = call('counts.margeff', model='nb2', table=ptid, y='y', x=['x'])
m2 = call('counts.margeff', model='poisson', table=ptid, y='y', x=['x'])
check('Poisson data: the NB2\'s marginal effects are the Poisson\'s', [x['effect'] for x in m1['table']['rows']], [x['effect'] for x in m2['table']['rows']])
zb = call('counts.fit', model='zinb', table=ptid, y='y', x=['x'])
check('Poisson data: the ZINB goes to alpha = 0 (it is the ZIP)', zb['boundary'], 'alpha')
zp = call('counts.fit', model='zip', table=ptid, y='y', x=['x'])
check.near('Poisson data: the ZINB at alpha = 0 is the ZIP', zb['llf'], zp['llf'], rel=1e-7)
ntid = table({'x': x1[:100].tolist(), 'y': (yp[:100] + 1).tolist()})
check('no zeros: the zero-inflated model says so', 'no zeros' in (call('counts.fit', model='zip', table=ntid, y='y', x=['x']).get('error') or ''), True)
check('no zeros: the Poisson fits', call('counts.fit', model='poisson', table=ntid, y='y', x=['x']).get('error'), None)
cn = call('counts.compare', which=['poisson', 'zip', 'hp'], table=ntid, y='y', x=['x'])
check('no zeros: the comparison leaves the zero models out', [f['model'] for f in cn['failed']], ['zip', 'hp'])
btid = table({'y': [0.0, 1, 2.5, 3], 'x': [1.0, 2, 3, 4]})
check('a Y that is not a count is refused', 'whole numbers' in (call('counts.fit', model='poisson', table=btid, y='y', x=['x']).get('error') or ''), True)
check('... in the comparison too', 'whole numbers' in (call('counts.compare', which=['poisson'], table=btid, y='y', x=['x']).get('error') or ''), True)
etid2 = table({'y': [0.0, 1, 2, 3], 'x': [1.0, 2, 3, 4], 't': [1.0, 0, 2, 1]})
check('an exposure of 0 is refused', 'above zero' in (call('counts.fit', model='poisson', table=etid2, y='y', x=['x'], exposure='t').get('error') or ''), True)
# a zero part with a level where every count is zero: the inflation runs off; a warning, no failure
g = np.where(np.arange(300) < 60, 'A', np.where(np.arange(300) < 180, 'B', 'C'))
ys = rng2.poisson(2.0, 300).astype(float)
ys[g == 'A'] = 0
stid = table({'g': list(g), 'y': ys.tolist()})
r = call('counts.fit', model='zip', table=stid, y='y', x=[], zx=['g'])
check('separation: the zip reports', r.get('error'), None)
check('separation: its zero part is flagged', any('beyond ±12' in w or 'Hessian' in w for w in r['warn']), True)
r = call('counts.fit', model='hp', table=stid, y='y', x=['g'])
check('separation: the hurdle reports', r.get('error'), None)
# only the zero part of that level is at infinity: its rows are certain, and all the rest is what the table without them gives
for seed in range(3):
    rs = np.random.default_rng([41, seed])
    ys = np.where(g == 'A', 0, np.where((g == 'B') & (rs.random(300) < 0.3), 0, rs.negative_binomial(2, 0.4, 300))).astype(float)
    whole, less = pd.DataFrame({'g': g, 'y': ys}), pd.DataFrame({'g': g[g != 'A'], 'y': ys[g != 'A']})
    wtid, ltid = (table({'g': f_['g'].tolist(), 'y': f_['y'].tolist()}) for f_ in (whole, less))
    worst, flagged, codes = 0.0, [], 0.0
    for key in ('zip', 'hp', 'zinb', 'hnb', 'zigp'):          # (one after the other: a model's search may set the units of all)
        a_, b_ = (call('counts.fit', model=key, table=t_, y='y', x=[], zx=['g'], table_name='data') for t_ in (wtid, ltid))
        if a_.get('error') or not a_['converged'] or sum('beyond ±12' in w for w in a_['warn']) != 1 or any('Hessian' in w or 'convergence' in w for w in a_['warn']):
            flagged.append((key, a_.get('error'), a_.get('converged'), a_.get('warn')))
            continue
        pa, pb = ([(e['estimate'], e['se']) for part in ('count', 'alpha') for e in rows_of(r_['estimates'].get(part) or {'rows': []}).values()] for r_ in (a_, b_))
        worst = max(worst, abs(a_['llf'] - b_['llf']), float(np.max(np.abs(np.array(pa) / np.array(pb) - 1))))
        ns, err = run_code(a_['code'], whole, 'data')
        said = [(e['estimate'], e['se']) for part in ('zero', 'count', 'alpha') for e in rows_of(a_['estimates'].get(part) or {'rows': []}).values()]
        se_ = ns['fit_se'] if 'fit_se' in (ns or {}) else np.concatenate([ns['zero'].bse, ns['count'].bse]) if key[0] == 'h' else ns['fit'].bse if ns else None
        codes = max(codes, 9.0 if err else float(np.max(np.abs(np.column_stack([ns['fit_params'], se_]) / np.array(said, dtype=float) - 1))))
    check(f'separation, table {seed}: five models report it, converged, with one warning', flagged, [])
    check.near('... the log-likelihood, the count part and alpha are those without that level', worst, 0.0, abs_=2e-5)
    check.near('... the codes give the reports\' numbers', codes, 0.0, abs_=2e-4)


# ---------------------------------------------------------------------------
# every count of a level is zero, in the count part: its estimate runs to minus infinity (a mean of 0), and the
# rest is what the table without that level gives
# ---------------------------------------------------------------------------
def in_code(ns, key):
    """The estimates and standard errors of a code: the zero part, the count part, alpha."""
    se_ = ns['fit_se'] if 'fit_se' in ns else np.concatenate([ns['zero'].bse, ns['count'].bse]) if key[0] == 'h' else ns['fit'].bse
    return np.column_stack([ns['fit_params'], se_])


def two_kinds(y_):
    """The log-likelihood of one probability of a zero for all rows."""
    p_ = np.mean(y_ > 0)
    return float(np.sum(np.where(y_ > 0, np.log(p_), np.log1p(-p_))))


def rows_of_effect(t_, name):
    return next(q for q in t_['rows'] if q['source'] == name)


ZI_H = ('zip', 'zinb', 'zigp', 'hp', 'hnb')
for seed, mean_ in enumerate((3, 12, 300)):          # (with counts of hundreds a zero-inflated search can stop where that level's zeros are all of the other kind)
    rs = np.random.default_rng([43, seed])
    lv_ = np.repeat(['A', 'B', 'C', 'D'], 50)
    ys = rs.negative_binomial(4, 4 / (4 + mean_ * np.repeat([1, 1, 0.7, 1.4], 50))).astype(float)
    ys[(rs.random(200) < 0.15) | (lv_ == 'A')] = 0
    whole, less = pd.DataFrame({'g': lv_, 'y': ys}), pd.DataFrame({'g': lv_[lv_ != 'A'], 'y': ys[lv_ != 'A']})
    wtid, ltid = (table({'g': f_['g'].tolist(), 'y': f_['y'].tolist()}) for f_ in (whole, less))
    flagged, worst, codes, wald, lr_off = [], {'llf': 0.0, 'ratios': 0.0, 'alpha': 0.0}, {}, [], 0.0
    for key, zx_ in [(k_, []) for k_ in ALL] + [(k_, ['g']) for k_ in ZI_H]:
        tag = key + (' g' if zx_ else '')
        a_, b_ = (call('counts.fit', model=key, table=t_, y='y', x=['g'], zx=zx_, zero_same=False, table_name='data') for t_ in (wtid, ltid))
        if a_.get('error') or not a_['converged'] or sum('estimates of the count part' in w for w in a_['warn']) != 1 or any('Hessian' in w or 'convergence' in w or 'computed for the report' in w for w in a_['warn']):
            flagged.append((tag, a_.get('error'), a_.get('converged'), a_.get('warn')))
            continue
        own_ = 0.0 if key[0] != 'h' or zx_ else two_kinds(ys) - two_kinds(less['y'].to_numpy())        # (one probability of a zero: that of the whole table is another)
        worst['llf'] = max(worst['llf'], abs(a_['llf'] - own_ - b_['llf']))
        ra, rb = ({(q['level1'], q['level2']): [q['ratio'], q['lower'], q['upper']] for q in r_['ratios']['count']['levels'] if 'A' not in (q['level1'], q['level2'])} for r_ in (a_, b_))
        worst['ratios'] = max(worst['ratios'], max(float(np.max(np.abs(np.array(ra[q]) / np.array(rb[q]) - 1))) for q in rb))
        if 'alpha' in b_['estimates'] and rows_of(b_['estimates']['alpha'])['α (dispersion)']['se']:
            pa, pb = (rows_of(r_['estimates']['alpha'])['α (dispersion)'] for r_ in (a_, b_))
            worst['alpha'] = max(worst['alpha'], abs(pa['estimate'] - pb['estimate']) / pb['se'], abs(pa['se'] / pb['se'] - 1))
        ns, err = run_code(a_['code'], whole, 'data')
        said = np.array([(e['estimate'], e['se'] or np.nan) for part in ('zero', 'count', 'alpha') for e in rows_of(a_['estimates'].get(part) or {'rows': []}).values()], dtype=float)
        got_ = None if err else in_code(ns, key)
        n_ = 0 if err else min(len(said), len(got_))         # (alpha = 0 has no row in the code)
        far_ = said[:n_, 1] > 100                            # (an estimate at infinity is wherever the search stopped)
        codes[tag] = err or float(np.nanmax(np.abs(got_[:n_] / said[:n_] - 1) / np.where(far_, 0.05, 2e-4)[:, None]))
        wald.append(abs(rows_of_effect(a_['effects']['count'], 'g')['stat'] - rows_of_effect(b_['effects']['count'], 'g')['stat']))
        lr_ = rows_of_effect(call('counts.lr_effects', model=key, table=wtid, y='y', x=['g'], zx=zx_, zero_same=False)['effects']['count'], 'g')
        none = call('counts.fit', model=key, table=wtid, y='y', x=[], zx=zx_, zero_same=False)
        lr_off = max(lr_off, abs(lr_['stat'] - max(0.0, 2 * (a_['llf'] - none['llf']))) if a_['boundary'] == none['boundary'] else 0.0)
        if key[0] == 'h' and lr_['df'] != 2 or key[0] != 'h' and lr_['df'] != 3 or key in ('poisson', 'nb2', 'nb1', 'gp') and not lr_['p'] < 1e-12:
            flagged.append((tag, 'likelihood ratio', lr_))
    check(f'a level of zeros only, counts of about {mean_}: nine models report it, converged, with one warning, and test it by the likelihood ratio', flagged, [])
    check.near('... the log-likelihood is that without the level', worst['llf'], 0.0, abs_=1e-4)
    check.near('... and the rate ratios of the other levels, with their limits', worst['ratios'], 0.0, abs_=1e-4)
    check.near('... and alpha', worst['alpha'], 0.0, abs_=1e-4)
    check('... the codes give the reports\' numbers', {k_: v_ for k_, v_ in codes.items() if isinstance(v_, str) or not v_ < 1}, {})
    check.near('... Wald\'s test of the effect sees nothing of that level, as the warning says', max(wald, default=9.0), 0.0, abs_=0.02)
    check.near('... the likelihood ratio is that of the two fits', lr_off, 0.0, abs_=1e-3)

# two such levels, the last one among them: a column of the design is then zero in every row above zero
last = pd.DataFrame({'g': np.where(whole['g'] == 'D', 'B', whole['g']), 'y': np.where(whole['g'] == 'D', 0, whole['y'])})
last.loc[whole['g'] == 'D', 'g'] = 'D'
dtid = table({'g': last['g'].tolist(), 'y': last['y'].tolist()})
kept_ = ~last['g'].isin(['A', 'D'])
ktid = table({'g': last['g'][kept_].tolist(), 'y': last['y'][kept_].tolist()})
off_, bad_ = 0.0, []
for key in ALL:
    a_, b_ = (call('counts.fit', model=key, table=t_, y='y', x=['g'], zx=['g'], zero_same=False) for t_ in (dtid, ktid))
    if a_.get('error') or not a_['converged']:
        bad_.append((key, a_.get('error'), a_.get('warn')))
        continue
    qa, qb = (next(q for q in r_['ratios']['count']['levels'] if (q['level1'], q['level2']) == ('B', 'C')) for r_ in (a_, b_))
    off_ = max(off_, abs(a_['llf'] - b_['llf']), *(abs(qa[c_] / qb[c_] - 1) for c_ in ('ratio', 'lower', 'upper')))
check('two levels of zeros only: nine models report them', bad_, [])
check.near('... with the log-likelihood and the ratio without them', off_, 0.0, abs_=1e-4)

# a slope that runs to minus infinity: in one level every count but those at the least x is zero. The likelihood of a model with a slope
# of its own for each level is the product of the levels', and that level's is then the one of the counts at that x alone
rs = np.random.default_rng(44)
gx, xx = np.repeat(['A', 'B', 'C'], 40), np.tile(np.repeat([1.0, 2.0, 3.0, 5.0], 10), 3)
yx = rs.poisson(np.exp(0.4 + 0.2 * xx)).astype(float)
yx[(gx == 'A') & (xx > 1)] = 0
xtid = table({'g': gx.tolist(), 'x': xx.tolist(), 'y': yx.tolist()})
parts_ = [sm.Poisson(yx[gx == l_], sm.add_constant(xx[gx == l_])).fit(disp=0, method='newton') for l_ in ('B', 'C')]
first = yx[(gx == 'A') & (xx == 1)]
r = call('counts.fit', model='poisson', table=xtid, y='y', x=['g', 'x'], degree=2)
check('a slope that runs to minus infinity: reported, converged, with one warning', (r.get('error'), r.get('converged'), [w[:44] for w in r.get('warn', [])]), (None, True, ['Some estimates of the count part have no fin']))
check.near('... the log-likelihood is the sum of the levels\'', r['llf'], sum(p_.llf for p_ in parts_) + float(np.sum(first * np.log(first.mean()) - first.mean() - special.gammaln(first + 1))), abs_=1e-4)


def held_by_code(r_, frame_, key):
    """How far a code is from its report, or what is missing in the report."""
    if r_.get('error') or not r_['converged'] or any('computed for the report' in w for w in r_['warn']) or r_.get('warnings'):
        return r_.get('error') or [*r_['warn'], *(r_.get('warnings') or [])]
    figures = {k_: np.asarray([np.nan if v is None else v for v in np.ravel(r_[k_])], dtype=float) for k_ in ('mean', 'p0', 'resid_pearson', 'resid_quantile')}
    if not all(np.all(np.isfinite(v)) for v in figures.values()):
        return [k_ for k_, v in figures.items() if not np.all(np.isfinite(v))]
    ns, err = run_code(r_['code'], frame_, 'data')
    if err:
        return err
    said = np.array([(e['estimate'], e['se'] or np.nan) for part in ('zero', 'count', 'alpha') for e in rows_of(r_['estimates'].get(part) or {'rows': []}).values()], dtype=float)
    got_ = in_code(ns, key)[:len(said)]
    told = said[:len(got_), 1] < 30                      # (the others are at infinity)
    return max(abs(ns['fit_llf'] - r_['llf']), float(np.max(np.abs(got_[told] - said[:len(got_)][told]) / said[:len(got_)][told][:, 1:], initial=0.0)),
               float(np.max(np.abs(np.asarray(ns['mean'], dtype=float) - figures['mean']))), float(np.max(np.abs(np.asarray(ns['expected'], dtype=float) - r_['dist']['expected']))),
               float(np.max(np.abs(ns['quantile_resid'] - figures['resid_quantile']))))


off_ = {}
for shift in (0.0, 1e6):                                  # (the second in units of the design's own: means of all but 0, and estimates in the thousands)
    fx = pd.DataFrame({'g': gx, 'x': xx + shift, 'y': yx})
    xtid = table({q: fx[q].tolist() for q in fx})
    for key in ALL:
        r = call('counts.fit', model=key, table=xtid, y='y', x=['g', 'x'], degree=2, zx=[], zero_same=False, table_name='data')
        off_[f'{key} {shift:g}'] = held_by_code(r, fx, key)
check('... the nine models\' reports have every figure, and their codes give them', {k_: v_ for k_, v_ in off_.items() if isinstance(v_, (str, list)) or not v_ < 1e-3}, {})

# a hurdle, and a level whose counts above zero are all 1: the mean above zero goes to 0 there, and the count to 1
f1 = pd.DataFrame({'g': np.repeat(['A', 'B', 'C'], 60), 'y': np.concatenate([np.repeat([0.0, 1.0], [24, 36]), rs.poisson(3.0, 60).astype(float), rs.negative_binomial(3, 0.4, 60).astype(float)])})
f1.loc[[60, 61, 120, 121], 'y'] = 0.0
only = f1[f1['g'] != 'A']
tid1, tid2 = (table({q: f_[q].tolist() for q in f_}) for f_ in (f1, only))
for key in ('hp', 'hnb'):
    r, r2 = (call('counts.fit', model=key, table=t_, y='y', x=['g'], zx=['g'], zero_same=False, table_name='data') for t_ in (tid1, tid2))
    check(f'{key}, a level whose counts above zero are all 1: one warning says so', [w[:104] for w in r['warn']], ['Some estimates of the count part have no finite value: in a level or a range every count above zero is 1'])
    check.near('... the log-likelihood is the other levels\', and that level\'s of a zero', r['llf'], r2['llf'] + two_kinds(f1['y'].to_numpy()[:60]), abs_=1e-4)
    near_all('... its mean and its zeros are the share of the ones, and of the zeros', [*r['mean'][:60:59], *r['p0'][:60:59]], [0.6, 0.6, 0.4, 0.4], rel=1e-4)
    near_all('... its Pearson residuals those of a one or a zero', [r['resid_pearson'][0], r['resid_pearson'][59]], [-0.6 / math.sqrt(0.24), 0.4 / math.sqrt(0.24)], rel=1e-3)
    off_ = held_by_code(r, f1, key)
    check(f'... its code gives the report\'s numbers ({off_})', isinstance(off_, float) and off_ < 1e-3, True)

# few rows, a level of zeros only and next to no overdispersion: the search meets second derivatives without a number
few = [0, 3, 0, 2, 0, 0, 0, 0, 1, 0, 2, 0, 0, 0, 2, 2, 0, 0, 3, 0, 0, 0, 0, 0]
r = call('counts.fit', model='nb1', table=table({'g': [f'L{q}' for q in '012345012345021150104323'], 'y': few}), y='y', x=['g'])
check('24 rows, the negative binomial of Var = mean (1 + alpha): the Poisson, no error', (r.get('error'), r.get('converged'), r.get('boundary')), (None, True, 'alpha'))

# ---- effects: crossings, a zero part of its own, Intercept only, JMP's intercept at x = 0 --------------------------
r = call('counts.fit', model='zip', x=['age', 'sex'], degree=2, zx=['region'], table=tid, y='visits', exposure='years')
sF = np.where(frame['sex'] == 'F', 1.0, -1.0)   # JMP's effect coding of sex, by hand: the crossing centred, the main effect not
Xc = pd.DataFrame({'Intercept': 1.0, 'sex[F]': sF, 'age': frame['age'], 'cross': (frame['age'] - frame['age'].mean()) * sF})
Zc = patsy.dmatrix("C(region, Sum, levels=['east', 'north', 'south'])", frame, return_type='dataframe')
p, se, llf, res = direct('zip', Xc, Zc)
check.near('crossing, zero effects of its own: log-likelihood = statsmodels\'', r['llf'], llf, rel=1e-8)
e = rows_of(r['estimates']['count'])
check.near('crossing: the Intercept is JMP\'s, at age = 0', e['Intercept']['estimate'], float(res.params['Intercept']), rel=1e-5)
check.near('crossing: its standard error too', e['Intercept']['se'], float(se[list(res.params.index).index('Intercept')]), rel=1e-6)
cross = [t for t in e if '*' in t]
check('crossing: JMP\'s name of the centred crossing', len(cross) == 1 and cross[0].startswith('(age-') and cross[0].endswith(')*sex[F]'), True)
check('the zero part has its own terms', sorted(rows_of(r['estimates']['zero'])), ['Intercept', 'region[east]', 'region[north]'])
r = call('counts.fit', model='zinb', zero_same=False, **BASE)
check('Intercept only: the zero part is a constant', sorted(rows_of(r['estimates']['zero'])), ['Intercept'])
p, se, llf, _ = direct('zinb', Xd, Xd[['Intercept']])
check.near('Intercept only: log-likelihood = statsmodels\'', r['llf'], llf, rel=1e-8)

# ---- effect tests: Wald, and likelihood ratio by refitting ------------------------------------------------------
r = FITS['zinb']
m = counts._get(tid, None, spec, 'zinb')
res = m['res']
cols = [j for j, cname in enumerate(Xd.columns) if cname.startswith('C(region')]
kz = Xd.shape[1]
idx = [kz + j for j in cols]
bb, VV = np.asarray(res.params)[idx], np.asarray(res.cov_params())[np.ix_(idx, idx)]
wald = float(bb @ np.linalg.solve(VV, bb))
et = {x['source']: x for x in r['effects']['count']['rows']}
check.near('Wald test of region (count part) = b\' V^-1 b, V by statsmodels', et['region']['stat'], wald, rel=1e-5)
check('Wald test: DF', et['region']['df'], 2)
le = call('counts.lr_effects', model='poisson', **BASE)
Xr = Xd.drop(columns=[cname for cname in Xd.columns if cname.startswith('C(region')])
red = Poisson(yv, Xr, offset=off).fit(method='newton', maxiter=100, disp=0)
lrt = {x['source']: x for x in le['effects']['count']['rows']}
check.near('LR effect test of region = 2 (llf - llf without region)', lrt['region']['stat'], 2 * (FITS['poisson']['llf'] - red.llf), rel=1e-7)
le = call('counts.lr_effects', model='hp', **BASE)
check('LR effect tests of the hurdle: both parts', sorted(le['effects']), ['count', 'zero'])

# ---- rate ratios -----------------------------------------------------------------------------------------------------
R = FITS['poisson']['ratios']['count']
b = counts._get(tid, None, spec, 'poisson')['res'].params
bi = dict(zip(Xd.columns, np.asarray(b)))
u = {x['term']: x for x in R['unit']}
check.near('unit rate ratio of age = exp(b)', u['age']['ratio'], math.exp(bi['age']), rel=1e-12)
lvr = {(x['term'], x['level1'], x['level2']): x for x in R['levels']}
bs = bi["C(region, Sum, levels=['east', 'north', 'south'])[S.east]"], bi["C(region, Sum, levels=['east', 'north', 'south'])[S.north]"]
check.near('rate ratio east/south = exp(b_east - (-b_east - b_north))', lvr[('region', 'east', 'south')]['ratio'], math.exp(bs[0] - (-bs[0] - bs[1])), rel=1e-10)
check('zero-inflation ratios are odds ratios', FITS['zip']['ratios']['zero']['kind'], 'odds')

# ---- marginal effects: statsmodels' get_margeff ---------------------------------------------------------------------------
for key, at in (('poisson', 'overall'), ('nb2', 'mean')):
    me = call('counts.margeff', model=key, at=at, **BASE)
    res = counts._get(tid, None, spec, key)['res']
    sf = res.get_margeff(at=at).summary_frame()
    near_all(f'margins {key} at {at} = get_margeff', sorted(x['effect'] for x in me['table']['rows']), sorted(sf.iloc[:, 0]), rel=1e-10)
    check(f'margins {key}: the exposure note', any('rate per unit of exposure' in x for x in me['notes']), True)
# quantile residuals of counts far above their mean: from the probability above, which u, all but 1, no longer holds
rq_ = np.random.default_rng(12)
xq_ = np.round(rq_.uniform(0, 2, 400), 3)
yq_ = rq_.poisson(np.exp(0.5 + 0.8 * xq_)).astype(float)
yq_[rq_.random(400) < 0.25] = 0
yq_[[7, 80, 200]] = 60, 45, 38
fq_ = pd.DataFrame({'y': yq_, 'x': xq_})
tq_ = table({'y': yq_, 'x': xq_})
vq_ = np.random.default_rng(1).random(400)
for key in ('poisson', 'nb2', 'gp', 'zip', 'zinb', 'hp', 'hnb'):
    r_ = call('counts.fit', table=tq_, y='y', x=['x'], model=key)
    D_ = counts._get(tq_, None, counts._spec('y', ['x'], 1, [], True, None, None, None), key)['D']
    want_ = []
    for i in range(400):                         # each row's own: the sums of the probabilities at and above the count, or below it
        D1 = D_.rows(np.array([i]))
        below = float(D1.pmf(np.arange(yq_[i])[None]).sum()) if yq_[i] > 0 else 0.0
        at = float(D1.pmf(np.array([[yq_[i]]])).item())
        u_ = below + vq_[i] * at
        above = float(D1.pmf(np.arange(yq_[i] + 1, yq_[i] + 4000)[None]).sum())
        want_.append(stats.norm.ppf(u_) if u_ < 0.5 else stats.norm.isf(above + (1 - vq_[i]) * at))
    got_ = np.asarray(r_['resid_quantile'], dtype=float)
    near_all(f'quantile residuals {key}: three counts far above the mean, up to {np.max(want_):.1f}, by the sums of the probabilities above', got_, want_, rel=1e-6, abs_=1e-6)
    ns, err = run_code(r_['code'], fq_, 'data')
    check(f'... its code runs{"" if not err else ": " + err}', err, None)
    if not err:
        near_all('... and gives the same residuals', ns['quantile_resid'], got_, rel=1e-6, abs_=1e-6)
check('... beyond 8.2, where u is 1 to the last digit, the Poisson model has some', bool(np.max(np.asarray(call('counts.fit', table=tq_, y='y', x=['x'], model='poisson')['resid_quantile'], dtype=float)) > 9), True)

# a generalized Poisson with an exposure: the effects at an exposure of 1 by their formulas, the standard errors by the delta method with
# differences (get_margeff adds the model's exposure to every mean, and at the means of x it fails)
bg, _, _, rg = direct('gp')
Vg, Xg = np.asarray(rg.cov_params()), np.asarray(Xd)
for at in ('overall', 'mean', 'median'):
    for method in ('dydx', 'eydx', 'dyex', 'eyex'):
        at_x = Xg if at == 'overall' else (Xg.mean(axis=0) if at == 'mean' else np.median(Xg, axis=0))[None]

        def effect(b):
            e = b[None, :-1] * (np.exp(at_x @ b[:-1])[:, None] if method[0] == 'd' else np.ones((len(at_x), 1)))
            return (e * at_x if method.endswith('ex') else e).mean(axis=0)[1:]
        step = 1e-5 * np.maximum(np.abs(bg), 1e-2)
        Jg = np.array([(effect(bg + s) - effect(bg - s)) / (2 * s.max()) for s in np.diag(step)]).T
        me = call('counts.margeff', model='gp', at=at, method=method, **BASE)
        got = np.array([[x['effect'], x['se']] for x in me['table']['rows']])
        near_all(f'margins gp at {at}, {method}: at an exposure of 1', sorted(got[:, 0]), sorted(effect(bg)), rel=1e-6)
        near_all('... the standard errors', sorted(got[:, 1]), sorted(np.sqrt(np.diag(Jg @ Vg @ Jg.T))), rel=1e-5)
        ns, err = run_code(me['code'], frame, 'data')
        check(f'... its code runs{"" if not err else ": " + err}', err, None)
        near_all('... and gives the same', sorted(np.asarray(ns['effect'])[1:]) + sorted(np.asarray(ns['se'])[1:]), sorted(got[:, 0]) + sorted(got[:, 1]), rel=1e-9)
check('margins: none for zero-inflated models, said', 'no marginal effects' in call('counts.margeff', model='zinb', **BASE).get('error', ''), True)

# ---- the profiler: predictions at the current values, delta-method intervals ----------------------------------------------
cur = {'age': 40.0, 'sex': 'M', 'region': 'north', 'years': 2.0}
pr = call('counts.profile', model='zinb', current=cur, **BASE)
row = pd.DataFrame({'age': [40.0], 'sex': ['M'], 'region': ['north']})
Xn = patsy.build_design_matrices([Xd.design_info], row, return_type='dataframe')[0]
res = counts._get(tid, None, spec, 'zinb')['res']
mz = res.model.predict(np.asarray(res.params), exog=np.asarray(Xn), exog_infl=np.asarray(Xn), exposure=np.array([2.0]), which='mean')
p0z = res.model.predict(np.asarray(res.params), exog=np.asarray(Xn), exog_infl=np.asarray(Xn), exposure=np.array([2.0]), which='prob-zero')
check.near('profiler: the ZINB mean at the current values = statsmodels\' predict', pr['responses'][0]['current']['pred'], float(mz[0]), rel=1e-9)
check.near('profiler: P(0) at the current values = statsmodels\' predict(which="prob-zero")', pr['responses'][1]['current']['pred'], float(p0z[0]), rel=1e-9)
check('profiler: the factors, the exposure last', [f['name'] for f in pr['factors']], ['age', 'sex', 'region', 'years'])
check('profiler: a trace per factor and response', [len(x['traces']) for x in pr['responses']], [4, 4])
pr = call('counts.profile', model='poisson', current=cur, **BASE)
resp = counts._get(tid, None, spec, 'poisson')['res']
fresh = Poisson(yv, Xd, offset=off).fit(start_params=np.asarray(resp.params), method='newton', maxiter=5, disp=0)
gp_ = fresh.get_prediction(exog=np.asarray(Xn), offset=np.array([math.log(2.0)]), which='linear')
zc = stats.norm.ppf(0.975)
lin, sel = float(np.asarray(gp_.predicted)[0]), float(np.asarray(gp_.se)[0])
check.near('profiler: the Poisson interval = exp(linear prediction ± z se) (statsmodels get_prediction)', pr['responses'][0]['current']['lower'], math.exp(lin - zc * sel), rel=1e-5)
check.near('... its upper limit', pr['responses'][0]['current']['upper'], math.exp(lin + zc * sel), rel=1e-5)

# ---- randomized quantile residuals: seeded, uniform between F(y-1) and F(y) ----------------------------------------------
m = counts._get(tid, None, spec, 'nb2')
res = m['res']
a = float(res.params[-1])
mu_ = res.predict()
F = lambda k: stats.nbinom.cdf(k, 1 / a, 1 / (1 + a * mu_))  # noqa: E731
u = np.random.default_rng(1).uniform(F(yv - 1), F(yv))
near_all('quantile residuals = Phi^-1 of a seeded uniform between F(y-1) and F(y)', FITS['nb2']['resid_quantile'], stats.norm.ppf(u), rel=1e-9)
r5 = call('counts.fit', model='nb2', seed=5, **BASE)
check('another seed, other residuals', maxdiff(r5['resid_quantile'], FITS['nb2']['resid_quantile']) > 0.01, True)
check.near('quantile residuals of a good model are about standard normal (sd)', float(np.std(FITS['zinb']['resid_quantile'])), 1.0, rel=0.1)

# ---- every result's Python code runs on a CSV export and gives the report's numbers ----------------------------------------
for tag, B, fr_ in (('exposure', BASE, frame), ('no exposure', B0, frame)):
    sp = counts._spec('visits', X_EFF, 1, [], True, B.get('exposure'), None, None)
    for key in ALL:
        r = call('counts.fit', model=key, table_name='visits', **B)
        ns, err = run_code(r['code'], fr_, 'visits')
        check(f'code {key} ({tag}) runs', err, None)
        if err:
            continue
        m = counts._get(B['table'], None, sp, key)
        near_all(f'code {key} ({tag}): the estimates', ns['fit_params'], m['params'], rel=1e-9)
        check.near(f'code {key} ({tag}): the log-likelihood', float(ns['fit_llf']), r['llf'], rel=1e-10)
        near_all(f'code {key} ({tag}): the expected frequencies', ns['expected'], r['dist']['expected'], rel=1e-9)
        near_all(f'code {key} ({tag}): P(Y = 0)', ns['p0'], r['p0'], rel=1e-9)
        near_all(f'code {key} ({tag}): the quantile residuals', ns['quantile_resid'], r['resid_quantile'], rel=1e-8, abs_=1e-9)
c = call('counts.compare', which=ALL, table_name='visits', **BASE)
ns, err = run_code(c['code'], frame, 'visits')
check('code of the comparison runs', err, None)
if not err:
    for v in c['vuong']:
        a1 = next(k for k in ALL if counts.LABEL[k] == v['m1'])
        a2 = next(k for k in ALL if counts.LABEL[k] == v['m2'])
        near_all(f'code of the comparison: Vuong {v["s1"]} vs {v["s2"]}', ns['vuong'](a1, a2), [v['z'], v['z_aic'], v['z_bic']], rel=1e-8)
    for x in c['models']:
        check.near(f'code of the comparison: -2LL {x["model"]}', float(-2 * ns['ll'][x['model']].sum()), x['m2ll'], rel=1e-10)
r = call('counts.fit', model='zinb', table=ftid, y='visits', x=X_EFF, exposure='years', freq='f', table_name='visitsf')
ns, err = run_code(r['code'], pd.concat([frame, pd.Series(fr, name='f')], axis=1), 'visitsf')
check('code with Freq runs', err, None)
if not err:
    check.near('code with Freq: the log-likelihood', float(ns['fit_llf']), r['llf'], rel=1e-10)
    near_all('code with Freq: the quantile residuals, one a row', ns['quantile_resid'], r['resid_quantile'], rel=1e-8, abs_=1e-9)
sub = [i for i in range(n) if i % 3]
r = call('counts.fit', model='hnb', rows=sub, table_name='visits', **BASE)
ns, err = run_code(r['code'], frame, 'visits')
check('code of a subset of rows runs', err, None)
if not err:
    check.near('code of a subset of rows: the log-likelihood', float(ns['fit_llf']), r['llf'], rel=1e-10)
me = call('counts.margeff', model='poisson', at='overall', table_name='visits', **BASE)
ns, err = run_code(me['code'], frame, 'visits')
check('code of the marginal effects runs', err, None)

# ---- the exact derivatives of the likelihood ------------------------------------------------------------------------------------
# lgamma, digamma and trigamma from s to y + s, against the sums they are
worst = [0.0, 0.0, 0.0]
for s_ in (1e-6, 1e-3, 0.7, 29.0, 31.0, 1e4, 1e9, 1e13):
    for y_ in (0, 1, 7, 400, 30000):
        j_ = s_ + np.arange(y_, dtype=float)
        want_ = [math.fsum(np.log1p(np.arange(y_) / s_)), math.fsum(1 / j_), -math.fsum(1 / j_ ** 2)]
        for i, (g_, w_) in enumerate(zip(counts.gamma_steps(np.array([float(y_)]), np.array([s_])), want_)):
            worst[i] = max(worst[i], abs(float(g_[0]) - w_) / max(abs(w_), [max(y_, 1), 1e-300, 1e-300][i]) if w_ or i == 0 else abs(float(g_[0])))
check(f'gamma_steps: lgamma, digamma and trigamma from s to y + s = their sums, s from 1e-6 to 1e13 (off by {worst[0]:.1e}, {worst[1]:.1e}, {worst[2]:.1e} at most)', max(worst) < 1e-10, True)
OWNERS = {'poisson': Poisson, 'nb2': NegativeBinomial, 'nb1': NegativeBinomial, 'gp': GeneralizedPoisson, 'zip': ZeroInflatedPoisson, 'zinb': ZeroInflatedNegativeBinomialP,
          'zigp': ZeroInflatedGeneralizedPoisson, 'hp': TruncatedLFPoisson, 'hnb': TruncatedLFNegativeBinomialP}
OPT = {'nb2': {'loglike_method': 'nb2'}, 'nb1': {'loglike_method': 'nb1'}, 'gp': {'p': 1}, 'zip': {'inflation': 'logit'}, 'zinb': {'p': 2}, 'zigp': {'p': 1}, 'hnb': {'p': 2}}
Xa = np.asarray(Xd)
for key in ALL:
    zi, cut = counts.ZERO.get(key) == 'zi', counts.ZERO.get(key) == 'hurdle'
    at = yv > 0 if cut else yv >= 0
    b = counts._get(tid, None, spec, key)['params'][Xa.shape[1] if cut else 0:] * 1.07 + 0.01          # not at the top: the first derivatives are not 0
    arg = (counts.DIST[key], yv[at], Xa[at], off[at], Xa if zi else None, cut)
    l, g, H = counts.count_loglik(b, *arg)
    mod = OWNERS[key](yv[at], Xa[at], offset=off[at], **({'exog_infl': Xa} if zi else {}), **OPT.get(key, {}))
    q = np.append(b[:-1], np.log(b[-1])) if key in ('nb2', 'nb1') else b          # (a NegativeBinomial not yet fitted takes log alpha)
    near_all(f'count_loglik {key}: the log-likelihood of each row = statsmodels\'', l, mod.loglikeobs(q), rel=1e-10, abs_=1e-10)
    s = 1 / np.sqrt(np.abs(np.diag(H)))
    d1 = np.array([(counts.count_loglik(b + 1e-4 * e, *arg)[0].sum() - counts.count_loglik(b - 1e-4 * e, *arg)[0].sum()) / 2e-4 for e in np.diag(s)])
    d2 = np.array([(counts.count_loglik(b + 1e-4 * e, *arg)[1] - counts.count_loglik(b - 1e-4 * e, *arg)[1]) / 2e-4 for e in np.diag(s)]) * s
    near_all('... its first derivatives = differences', g * s, d1, rel=1e-6, abs_=1e-6)
    near_all('... its second derivatives = differences of the first', H * np.outer(s, s), d2, rel=1e-6, abs_=1e-6)

# ---- counts of every size: the top of the likelihood by scipy's distributions, and its curvature -----------------------------------


def counts_of(key, m, infl, n, seed):
    """n counts with a mean about m and a variance about m (1 + infl); a quarter of them 0 for a model of zeros."""
    r = np.random.default_rng([seed, int(m * 10), n])
    x = np.round(r.uniform(0, 2, n), 2)
    mu = m * np.exp(0.5 * (x - 1))
    y = (r.poisson(mu) if infl == 0 else r.negative_binomial(m / infl, 1 / (1 + infl / m * mu))).astype(float)
    if key in counts.ZERO:
        y[r.random(n) < 0.25] = 0
    return x, y


def by_scipy(key, b, y, X):
    """The log-likelihood of a model by scipy's distributions (the generalized Poisson's by its formula)."""
    k = X.shape[1]
    g, c = (b[:k], b[k:]) if key in counts.ZERO else (None, b)
    lam = np.exp(X @ c[:k])
    a = c[k] if len(c) > k else None
    dist = counts.DIST[key]

    def lp(v):
        if a is None:
            return stats.poisson.logpmf(v, lam)
        if dist == 'gp':
            return np.log(lam) + (v - 1) * np.log(lam + a * v) - v * np.log(1 + a) - (lam + a * v) / (1 + a) - special.gammaln(v + 1)
        size = 1 / a if dist == 'nb2' else lam / a
        return stats.nbinom.logpmf(v, size, size / (size + lam))
    zero = y == 0
    with np.errstate(all='ignore'):
        if g is None:
            return math.fsum(lp(y))
        if counts.ZERO[key] == 'zi':
            z = X @ g
            return math.fsum(np.where(zero, np.logaddexp(z, lp(0 * y)), lp(y)) - np.logaddexp(0, z))
        h = np.exp(X @ g)                                      # the hurdle: P(Y > 0) = 1 - exp(-h)
        return math.fsum(np.where(zero, -h, np.log(-np.expm1(-h)) + lp(y) - np.log(-np.expm1(lp(0 * y)))))


# (model, mean, variance / mean - 1, rows, seed): statsmodels' fits of all of these are wrong, stop short of the top, or have wrong
# standard errors or none
SIZES = [('nb1', 500, 250, 60, 0), ('nb1', 500, 0.3, 600, 0), ('nb1', 5000, 2500, 60, 1), ('nb1', 1e5, 5e4, 60, 1), ('nb2', 5000, 3, 600, 0), ('nb2', 1e5, 5e4, 600, 0),
         ('zip', 0.5, 0, 60, 0), ('zip', 3, 0, 60, 0), ('zip', 500, 0, 600, 0), ('zip', 1e5, 0, 60, 0),
         ('zinb', 3, 3, 600, 0), ('zinb', 5000, 0.3, 60, 1), ('zinb', 5000, 2500, 60, 0), ('zinb', 1e5, 3, 600, 1),
         ('zigp', 5000, 0.3, 60, 0), ('zigp', 1e5, 5e4, 600, 0), ('hnb', 5000, 0.3, 60, 1), ('hnb', 1e5, 0.3, 600, 0), ('hnb', 1e5, 3, 600, 1)]
t0 = time.time()
kinds = set()
for key, m_, infl, n_, seed in SIZES:
    x_, y_ = counts_of(key, m_, infl, n_, seed)
    X_ = np.c_[np.ones(n_), x_]
    lab = f'{key}, a mean of {m_:g}, a variance {1 + infl:g} times that, {n_} rows'
    t_ = table({'y': y_, 'x': x_})
    r = call('counts.fit', table=t_, y='y', x=['x'], model=key)
    check(f'{lab}: fits, converged, alpha not at a bound', (r.get('error'), r.get('converged'), r.get('boundary')), (None, True, None))
    if r.get('error'):
        continue
    m = counts._get(t_, None, counts._spec('y', ['x'], 1, [], True, None, None, None), key)
    kinds.add(m['held'])
    b, V = m['params'], m['cov']
    se = np.sqrt(np.diag(V))
    f = lambda v: by_scipy(key, np.asarray(v), y_, X_)
    check.near('... the log-likelihood = scipy\'s', r['llf'], f(b), rel=1e-9)
    # along the axes of the ellipse the covariance is, h standard errors to both sides: the likelihood falls by h^2 / 2 (from h = 0.04 and
    # 0.08, what goes with the third and fourth powers taken out)
    w, U = np.linalg.eigh(V / np.outer(se, se))
    fall = {h: np.array([[f(b + s * h * e) - f(b) for s in (1, -1)] for e in (U * np.sqrt(w)).T * se]) for h in (0.04, 0.08)}
    slope, curve = (np.array([q(fall[h], h) for h in (0.04, 0.08)]) for q in (lambda v, h: (v[:, 0] - v[:, 1]) / (2 * h), lambda v, h: -v.sum(axis=1) / h ** 2))
    slope, curve = (np.max(np.abs((4 * v[0] - v[1]) / 3 - c)) for v, c in ((slope, 0), (curve, 1)))
    check(f'... it is the top: no slope there ({slope:.1e} per standard error)', bool(slope < 1e-3), True)
    check(f'... and its curvature gives the standard errors (off by {curve:.1e})', bool(curve < 2e-3), True)
    ns, err = run_code(r['code'], pd.DataFrame({'y': y_, 'x': x_}), 'data')
    check(f'... its code runs{"" if not err else ": " + err}', err, None)
    if err:
        continue
    near_all('... and gives the report\'s estimates', ns['fit_params'], b, rel=1e-9)
    check.near('... log-likelihood', float(ns['fit_llf']), r['llf'], rel=1e-9)
    got = ns['fit_se'] if 'fit_se' in ns else np.concatenate([ns['zero'].bse, ns['count'].bse]) if 'count' in ns else np.asarray(ns['fit'].bse)
    check(f'... and standard errors (off by {np.max(np.abs(got / se - 1)):.1e})', np.max(np.abs(got / se - 1)) < 2e-5, True)
check('the kinds of fit: statsmodels\', its estimates with the exact covariance, and this module\'s search', kinds >= {'cov', 'count_fit'}, True)
print(f'  ({time.time() - t0:.1f} s for {len(SIZES)} fits of counts of every size)')

# the generalized Poisson's distribution function: the sums of its probabilities, for means up to 100,000
def gp_sums(a_, lam_, k_):
    """P(Y <= k) and P(Y > k), one by one."""
    v_ = np.arange(int(lam_ + 60 * (1 + a_) * math.sqrt(lam_)) + 60, dtype=float)
    p_ = np.exp(np.log(lam_) + (v_ - 1) * np.log(lam_ + a_ * v_) - v_ * np.log1p(a_) - (lam_ + a_ * v_) / (1 + a_) - special.gammaln(v_ + 1))
    return math.fsum(p_[:k_ + 1]), math.fsum(p_[k_ + 1:])


worst = 0.0
for a_, lam_ in ((0.3, 3.0), (2.0, 40.0), (0.05, 900.0), (8.0, 1500.0), (0.5, 2e4), (30.0, 1e5)):
    sd_ = (1 + a_) * math.sqrt(lam_)
    k_ = np.unique(np.clip(np.round(lam_ + sd_ * np.array([-6, -3, -1, -0.1, 0, 0.1, 1, 3, 6, 12])), 0, None)).astype(int)
    got_ = counts._gp_ends(a_, np.full(len(k_), lam_), k_.astype(float))
    want_ = np.array([gp_sums(a_, lam_, int(k)) for k in k_]).T
    worst = max(worst, *(float(np.max(np.abs(g_ / w_ - 1)[w_ > 1e-40])) for g_, w_ in zip(got_, want_)))
check(f'the generalized Poisson\'s P(Y <= k) and P(Y > k), for means from 3 to 100,000, are the sums of its probabilities (off by {worst:.0e} at most)', worst < 1e-7, True)
x_, y_ = counts_of('gp', 1e5, 5e4, 600, 0)
t_ = table({'y': y_, 'x': x_})
tracemalloc.start()
r = call('counts.fit', table=t_, y='y', x=['x'], model='gp')
size_ = tracemalloc.get_traced_memory()[1] / 2 ** 20
tracemalloc.stop()
check(f'a generalized Poisson of counts about 100,000: a report, in {size_:.0f} MB', (r.get('error'), size_ < 600), (None, True))
D_ = counts._get(t_, None, counts._spec('y', ['x'], 1, [], True, None, None, None), 'gp')['D']
at_ = np.argsort(y_)[[0, 5, 300, 594, 599]]
q_ = [gp_sums(D_.alpha, float(D_.lam[i]), int(y_[i])) for i in at_]
near_all('... its distribution function at five rows: the sums', D_.cdf(y_)[at_], [v[0] for v in q_], rel=1e-7, abs_=1e-12)

# the same counts, whichever model was fitted first (a model whose search fails must not change the units another one's estimates are read in)
x_, y_ = counts_of('zinb', 5000, 0, 60, 0)
t_ = table({'y': y_, 'x': x_})
r = call('counts.fit', table=t_, y='y', x=['x'], model='zinb')
zip_ = call('counts.fit', table=table({'y': y_, 'x': x_}), y='y', x=['x'], model='zip')
check('counts about 5000 without more variation: the ZINB is the ZIP', r['boundary'], 'alpha')
near_all('... with its estimates', [q['estimate'] for q in r['estimates']['count']['rows']], [q['estimate'] for q in zip_['estimates']['count']['rows']], rel=1e-8)

# a hurdle negative binomial of small counts, widely spread: alpha grows without end, to a logarithmic series of the counts above zero
x_, y_ = counts_of('hnb', 0.5, 3, 600, 0)
t_ = table({'y': y_, 'x': x_})
r = call('counts.fit', table=t_, y='y', x=['x'], model='hnb')
check('a hurdle negative binomial whose likelihood grows with alpha: alpha at its upper end, said', (r['boundary'], r['converged'], any('upper end of its range, 1,000,000' in w for w in r['warn']), any('Hessian' in w for w in r['warn'])),
      ('top', True, True, False))
check('... shown without a standard error', (round(r['estimates']['alpha']['rows'][0]['estimate'], 3), r['estimates']['alpha']['rows'][0]['se']), (1e6, None))
above = y_ > 0
Xp, yp_ = np.c_[np.ones(n_ := int(above.sum())), x_[above]], y_[above]


def series(c):
    """The log-likelihood of the counts above zero as logarithmic series: P(y) = t^y / (-y log(1 - t)), t = u / (1 + u), log u = c0 + c1 x."""
    t = special.expit(Xp @ c)
    return float(np.sum(yp_ * np.log(t) - np.log(yp_) - np.log(-np.log1p(-t))))


from scipy import optimize  # noqa: E402

best_ = optimize.minimize(lambda c: -series(c), [0.0, 0.0], method='Nelder-Mead', options={'xatol': 1e-8, 'fatol': 1e-12, 'maxiter': 4000})
ez, ec = rows_of(r['estimates']['zero']), rows_of(r['estimates']['count'])
zero_ll = r['llf'] + best_.fun
g_ = np.array([ez['Intercept']['estimate'], ez['x']['estimate']])
h_ = np.exp(np.c_[np.ones(len(x_)), x_] @ g_)
check.near('... the log-likelihood is that of the logarithmic series, and the hurdle', r['llf'], float(np.sum(np.where(above, np.log(-np.expm1(-h_)), -h_))) - best_.fun, abs_=2e-5)
near_all('... its slope too, and Intercept + log alpha', [ec['x']['estimate'], ec['Intercept']['estimate'] + math.log(1e6)], [best_.x[1], best_.x[0]], rel=1e-4, abs_=1e-4)
ns, err = run_code(r['code'], pd.DataFrame({'y': y_, 'x': x_}), 'data')
check(f'... its code runs{"" if not err else ": " + err}', err, None)
if not err:
    near_all('... and gives the report\'s estimates', ns['fit_params'], [ez['Intercept']['estimate'], ez['x']['estimate'], ec['Intercept']['estimate'], ec['x']['estimate'], 1e6], rel=1e-8)
    near_all('... and standard errors, none of alpha', np.nan_to_num(np.concatenate([ns['zero'].bse, ns['count'].bse]), nan=-1), [ez['Intercept']['se'], ez['x']['se'], ec['Intercept']['se'], ec['x']['se'], -1], rel=1e-6)
c = call('counts.compare', table=t_, y='y', x=['x'], which=['hp', 'hnb'])
check('... in the comparison', [(q['model'], q['boundary']) for q in c['models']], [('hp', None), ('hnb', 'top')])

# ---- the graphs' matplotlib code, run with Agg on the CSV, against the report's numbers ----------------------------------
from test_charts import run_snippet_more  # noqa: E402

COLOR = {k: c for k, c in zip(ALL, ['#b0413e', '#2f6690', '#3a7d44', '#6c5b7b', '#1f8a78', '#9c8200', '#8c564b', '#b8408f', '#12808f'])}


def page_ticks(d):
    """The rootogram's ticks as the page puts them: about a dozen at round steps, the tail's '≥K' last."""
    K = len(d['k']) - 1
    step = next((s_ for s_ in (1, 2, 5, 10, 20, 25, 50) if (K + 1) / s_ <= 12), 50)
    tv = [v for v in d['k'] if v % step == 0 and (not d['tail'] or K - v >= step / 2)]
    if d['tail']:
        tv.append(K)
    return tv, [f'≥{v}' if (v == K and d['tail']) else str(v) for v in tv]


def graph(kind, label, frame_, name, **kw):
    r = call('counts.plot_code', kind=kind, table_name=name, **kw)
    check(f'{label}: the code is written', r.get('error'), None)
    code = r.get('plot_code') or ''
    out, err = run_snippet_more(code, frame_, name, tmp)
    check(f'{label}: the code runs', err, None)
    check(f'{label}: it ends with plt.show()', code.rstrip().split('\n')[-1] if code else None, 'plt.show()')
    check(f'{label}: one figure', len(out['figures']) if out else 0, 1)
    return out['figures'][0] if out and out['figures'] else None


def page_groups(f):
    """Zero Probability's squares as the page makes them: the rows by predicted mean in ten groups at most."""
    mean, y_, w = np.asarray(f['mean']), np.asarray(f['y']), np.asarray(f['freq'] if f['freq'] else np.ones(len(f['y'])), dtype=float)
    order = sorted(range(len(mean)), key=lambda i: mean[i])
    m_ = len(mean)
    g = max(1, min(10, m_ // 15))
    out = []
    for j in range(g):
        idx = order[(j * m_) // g:((j + 1) * m_) // g]
        sw = w[idx].sum()
        if sw:
            out.append((float((w[idx] * mean[idx]).sum() / sw), float((w[idx] * (y_[idx] == 0)).sum() / sw)))
    return out


for tag, B, fr_, nm in (('exposure', BASE, frame, 'visits'), ('Freq', dict(table=ftid, y='visits', x=X_EFF, exposure='years', freq='f'), pd.concat([frame, pd.Series(fr, name='f')], axis=1), 'visitsf'),
                        ('a subset of rows', dict(BASE, rows=sub), frame, 'visits')):
    keys = ALL if tag == 'exposure' else ['poisson', 'zinb', 'hnb']
    for key in keys:
        f = call('counts.fit', model=key, **B)
        if f.get('error'):
            check(f'charts {key} ({tag}): the model fits', f['error'], None)
            continue
        d = f['dist']
        tv, tt = page_ticks(d)
        so, se = np.sqrt(d['observed']), np.sqrt(np.maximum(d['expected'], 0))
        styles = ('hanging', 'standing', 'suspended') if key == 'nb2' and tag == 'exposure' else ('hanging',)
        for style in styles:
            lab = f'rootogram, {style} ({key}, {tag})'
            F = graph('rootogram', lab, fr_, nm, model=key, plot={'style': style, 'tickvals': tv, 'ticktext': tt, 'width': 340}, **B)
            if not F:
                continue
            A = F['axes'][0]
            bars = A['bars']
            if style == 'hanging':
                want_h, want_b = so, se - so
            elif style == 'standing':
                want_h, want_b = so, np.zeros(len(so))
            else:
                want_h, want_b = se - so, np.zeros(len(so))
            check(f'{lab}: a bar for each count', len(bars), len(d['k']))
            if len(bars) == len(d['k']):
                check(f'{lab}: the bars, from the report\'s observed and expected frequencies', maxdiff([b['h'] for b in bars], want_h) < 1e-8 and maxdiff([b['y'] for b in bars], want_b) < 1e-8
                      and maxdiff([b['x'] + b['w'] / 2 for b in bars], d['k']) < 1e-12, True)
            curve = [ln for ln in A['lines'] if len(ln['x']) == len(d['k']) and ln['marker'] == 'o']
            if style == 'suspended':
                check(f'{lab}: no curve', curve, [])
            else:
                check(f'{lab}: the curve √expected, in the model\'s colour', bool(curve) and maxdiff(curve[0]['y'], se) < 1e-8 and curve[0]['color'] == COLOR[key] + 'ff', True)
            check(f'{lab}: the page\'s ticks', (A['xticks'], A['xticklabels']), ([float(v) for v in tv], tt))
            check(f'{lab}: the titles', (A['xlabel'], A['ylabel'], A['title']), ('visits', '√Expected − √Observed' if style == 'suspended' else '√Frequency', counts.LABEL[key]))
        if tag == 'exposure' and key not in ('poisson', 'nb2', 'zinb', 'hnb', 'gp'):
            continue   # the rows' graphs for five of the models (with the exposure), and each model of the other runs
        n_ = len(f['rows'])
        lab = f'zero probability ({key}, {tag})'
        F = graph('zero', lab, fr_, nm, model=key, **B)
        if F:
            A = F['axes'][0]
            rows_pts = [x for x in A['scatter'] if x['label'] == 'Rows']
            check(f'{lab}: a point for each row, (mean, P(Y = 0)) of the report', bool(rows_pts) and len(rows_pts[0]['xy']) == n_
                  and maxdiff([p_[0] for p_ in rows_pts[0]['xy']], f['mean']) < 1e-8 and maxdiff([p_[1] for p_ in rows_pts[0]['xy']], f['p0']) < 1e-8, True)
            sq = [x for x in A['scatter'] if x['label'] == 'Observed share of zeros']
            want = page_groups(f)
            check(f'{lab}: the squares, the page\'s groups', bool(sq) and len(sq[0]['xy']) == len(want) and all(abs(a[0] - b[0]) < 1e-8 and abs(a[1] - b[1]) < 1e-12 for a, b in zip(sq[0]['xy'], want)), True)
            ex = [ln for ln in A['lines'] if ln['label'] == 'Poisson exp(−μ)']
            lo_, hi_ = min(f['mean']), max(f['mean'])
            check(f'{lab}: exp(−μ) over the range of the means', bool(ex) and len(ex[0]['x']) == 80 and abs(ex[0]['x'][0] - lo_) < 1e-9 and abs(ex[0]['x'][-1] - hi_) < 1e-9
                  and maxdiff(ex[0]['y'], np.exp(-np.asarray(ex[0]['x']))) < 1e-12, True)
            check(f'{lab}: the range and the titles', (A['ylim'], A['xlabel'], A['ylabel'], A['title']), ([-0.02, 1.02], 'Predicted mean of visits', 'P(visits = 0)', f'visits zero probability, {counts.SHORT[key]}'))
        lab = f'Pearson residuals ({key}, {tag})'
        F = graph('pearson', lab, fr_, nm, model=key, **B)
        if F:
            A = F['axes'][0]
            pts = A['scatter'][0]['xy'] if A['scatter'] else []
            check(f'{lab}: a point for each row, (mean, Pearson residual) of the report', len(pts) == n_ and maxdiff([p_[0] for p_ in pts], f['mean']) < 1e-8
                  and maxdiff([p_[1] for p_ in pts], f['resid_pearson']) < 1e-7, True)
            check(f'{lab}: the zero line and the titles', ([ln['y'] for ln in A['lines']], A['ylabel'], A['title']), ([[0.0, 0.0]], 'Pearson Residual', f'visits Pearson residuals by predicted, {counts.SHORT[key]}'))
        lab = f'quantile residuals ({key}, {tag})'
        F = graph('quantile', lab, fr_, nm, model=key, seed=1, **B)
        if F:
            A = F['axes'][0]
            pts = A['scatter'][0]['xy'] if A['scatter'] else []
            rq = np.sort(np.asarray([v for v in f['resid_quantile'] if v is not None and math.isfinite(v)]))
            z = stats.norm.ppf(np.arange(1, len(rq) + 1) / (len(rq) + 1))
            check(f'{lab}: the report\'s randomized quantile residuals (seed 1), sorted, against the normal quantiles', len(pts) == len(rq) and maxdiff([p_[1] for p_ in pts], rq) < 1e-7
                  and maxdiff([p_[0] for p_ in pts], z) < 1e-12, True)
            ln = [x for x in A['lines'] if len(x['x']) == 2]
            check(f'{lab}: the line y = x over the quantiles', bool(ln) and maxdiff(ln[0]['x'], [z.min(), z.max()]) < 1e-12 and ln[0]['x'] == ln[0]['y'], True)
fo = call('counts.fit', model='poisson', **BASE)
tv, tt = page_ticks(fo['dist'])
keys = ['poisson', 'nb2', 'zip', 'zinb']
F = graph('overlay', 'rootogram, the models overlaid', frame, 'visits', models=keys, plot={'tickvals': tv, 'ticktext': tt, 'width': 520}, **BASE)
if F:
    A = F['axes'][0]
    check('overlay: standing bars of √observed', maxdiff([b['h'] for b in A['bars']], np.sqrt(fo['dist']['observed'])) < 1e-12 and all(b['y'] == 0 for b in A['bars']), True)
    for key in keys:
        e = call('counts.fit', model=key, **BASE)['dist']['expected']
        ln = [x for x in A['lines'] if x['label'] == counts.SHORT[key]]
        check(f'overlay: the curve of {key}, √expected, in its colour', bool(ln) and maxdiff(ln[0]['y'], np.sqrt(np.maximum(e, 0))) < 1e-8 and ln[0]['color'] == COLOR[key] + 'ff', True)
    check('overlay: the legend, the title', (F['legend'], A['title']), (['Observed'] + [counts.SHORT[k] for k in keys], 'visits rootogram, the models overlaid'))
check('an unknown graph is refused', 'error' in call('counts.plot_code', kind='pie', model='poisson', **BASE), True)
check('a model that cannot be fitted says so', 'error' in call('counts.plot_code', kind='zero', model='zip', table=table({'y': [1.0, 2, 3, 4, 5]}), y='y'), True)

sys.exit(check.done())
