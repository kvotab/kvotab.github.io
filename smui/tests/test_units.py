#!/usr/bin/env python3
"""What a platform finds may not depend on the unit its columns are given in,
nor on how far from zero they lie: millionths of a mole or moles, a year or
the years since 1900. Every platform (paired_cases.py) over one table, and
over the same table with

    small    the responses in numbers a few million times smaller, the
             regressors in numbers some million times larger
    far      the responses moved a million away from zero

gives the same numbers but for the unit (paired.py): p-values, R², the rows
chosen and the splits made as they were, a slope times the one unit and
divided by the other; and so do the codes shown. DESIGN says what the unit or
the place of zero does change, by what the number is: an odds ratio per unit,
clusters of columns as they are, a test of an intercept against 0.

    python3 smui/tests/test_units.py                 all of it (some five minutes)
    python3 smui/tests/test_units.py small 1of4      a part
    python3 smui/tests/test_units.py far gee iv      the calls with these in their names
"""
import re
import sys

import paired_cases as PC
from backend import Checks
from paired import Pair

check = Checks()
# (powers of two: not a digit of the numbers changes, and what ties in the one table does in the other)
SMALL = {c: (2.0 ** (23 if c in ('x', 'v', 'since', 'when') else -22), 0.0) for c in PC.DAYS}
FAR = {c: (1.0, 1e6) for c in PC.DAYS if c not in ('x', 'v', 'since', 'se')}

# [(the calls, the options of Pair they have besides, or None: not compared)]
PER_UNIT = r'odds\S*unit|ratios\S*unit|^unit\.rows'
OWN = r'^(X|Xh|Xs|Y|xbar|xb|b0|bbar|T|B|C|Cr|U|L|A|V|Vd|a|b|bf|Cf|se|ellipse|cov)(\[|$)'      # what the codes hold in units of their own, or of several units
DESIGN = {
    'small': [
        (r'logistic|counts\.fit|phreg', dict(leave=PER_UNIT)),
        (r'fit_poly', dict(leave=r'plot\.fit')),                                              # (lines of the graph's code: some more where columns need units of their own)
        (r'fitmodel\.|bivariate\.(logistic_inverse|density_ellipse)|timeseries\.(arima|cv)', dict(vars_leave=OWN)),
        (r'as they are|orthogonal equal', None),                                              # distances of columns of two units
        (r'mediation', None),                                                                 # (its random draws are others)
        (r'fit_all|margins', None),                                                           # (shares below 1 may be a beta's, whole numbers counts)
        (r'gam\.fit', dict(leave=r'summary\.fits')),                                          # (how many the search made)
        (r'timeseries\.', dict(vars_leave=r'^(sd|f_se|half|b0|scale|x_unit)(\[|$)')),         # (the series in a unit of its own)
        (r'timeseries\.ets', dict(leave=r'params\.rows')),
        (r'timeseries\.structural', dict(tol=1e-2)),
        (r'tsforecast', dict(leave=r'candidates')),                                           # (two models as good as each other change places)
    ],
    'far': [
        (r'', dict(leave=r'(^|\.)(mape|mpe|cv|sum|uss)(\[|$)|(estimates|terms|expression|pooled|cc|ecm)(\.rows)?\[0\]\.(estimate|se|lower|upper|t|z|p|wald|chisq|w|b|riv|fmi\w*)$')),      # shares of the mean, sums, an intercept against 0
        (r'fit (lognormal|weibull|exponential|gamma)|fit_all|margins|lifedist|parametric|fit_groups', None),      # models of numbers that begin at 0
        (r'fitmodel\.|bivariate\.density_ellipse', dict(vars_leave=OWN[:-7] + r'|y|m)(\[|$)')),
        (r'quantreg', dict(leave='process', codes=r'^(?!plot_code\.process)')),                # (a standard error jumps where a residual comes inside the kernel's width)
        (r'as they are', dict(codes=r'^(?!twoway)')),
        (r'treatment', dict(leave=r'pom\d\.(z|p)')),
        (r'meta', dict(leave=r'\.(z|p)$')),
        (r'svm\.fit regression', dict(tol=1e-2)),
        (r'forest', dict(vars_leave='^oob_sum')),
        (r'pls', dict(leave='intercept', vars_leave='^b0')),
        (r'multits\.var', dict(vars_leave=r'^(B|se|back)(\[|$)')),                            # (the constants of the equations among them)
        (r'timeseries\.(arima|ardl|markov|detrend)|multits\.(var|vecm)', dict(leave=r'constant|det\[|long_run|params(\.rows)?\[\d+\]\.(z|t)|(params|equations\[\d\])\.rows\[0\]')),
        (r'timeseries\.cv', dict(vars_leave=r'cv\[MAPE\]')),
        (r'timeseries\.filter', dict(leave=r'cycle_diag\.mean')),
        (r'timeseries\.series', dict(leave=r'adf\[0\]')),                                     # the test without a constant
        (r'timeseries\.spectral', dict(leave=r'sine|periodogram0', vars_leave=r'^(a|I)(\[|$)')),      # the frequency 0
    ],
}


def cases(design):
    """paired_cases.cases with what DESIGN has for each."""
    def both(at=lambda c, v: v, by=lambda c, v: v):
        out = []
        for fn, label, kw, o in PC.cases(at, by):
            more = [extra for calls, extra in design if re.search(calls, f'{fn} {label}'.strip())]
            if None in more:
                continue
            for extra in more:
                o = {**o, **{k: f'{o[k]}|{v}' if k in ('leave', 'vars_leave') and o.get(k) else v for k, v in extra.items()}}
            out.append((fn, label, kw, o))
        return out
    return both


args = sys.argv[1:]
which = args.pop(0) if args and args[0] in ('small', 'far') else None
for name, units in (('small', SMALL), ('far', FAR)):
    if which in (None, name):
        print(f'---- {name}')
        Pair(check, PC.columns(), units, both=PC.CALENDAR).run(cases(DESIGN[name]), args)
sys.exit(check.done())
