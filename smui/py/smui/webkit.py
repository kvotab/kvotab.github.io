"""SciPy's distributions in Safari.

Safari's engine (27.2, with Pyodide 314) compiles the functions that SciPy
has from the Boost library as they are used, and the first two or three that
are used much go wrong: after some hundred or thousand values Student's t, the
quantiles of beta or the binomial give NaN, or a constant, until others have
been used as much, or for good. P-values and confidence limits were missing
from reports. Once a number of them have been used all stay right. So here
each is used, before anything else, until all give the answers known.

Browsers on an iPhone or an iPad have the same engine. The others do nothing
here. test-ui-manylevels.py looks for it, first of all, in Safari's engine.
"""
import re
import sys
import time

import numpy as np
import scipy.special._ufuncs as sc

from . import registry

X, U, K = np.linspace(0.02, 6, 500), np.linspace(0.01, 0.99, 500), np.floor(np.linspace(0, 30, 500))
FAMILY = [          # a function, its arguments, and what its values add up to
    ('stdtr', (7.5, -X), 36.55552629465883),
    ('stdtrit', (12.0, U * U), -400.72566289527197),
    ('betainc', (2.0, 9.0, U), 412.0076456083579),
    ('betaincc', (0.5, 15.0, U), 13.060662952084071),
    ('betaincinv', (2.0, 9.0, U), 89.94852868217359),
    ('fdtrc', (3.0, 40.0, X), 86.51129233246152),
    ('fdtri', (3.0, 40.0, U), 511.0805983694043),
    ('_beta_ppf', (U, 2.0, 5.0), 141.90345631112513),
    ('_binom_sf', (K, 40, 0.3), 200.06127889288786),
    ('_binom_ppf', (U, 40, 0.3), 5996.0),
    ('_nbinom_cdf', (K, 5, 0.4), 374.7724190883513),
    ('erfinv', (U,), 277.7601576597228),
    ('chndtr', (X, 5.0, 2.0), 93.66353664447163),
    ('_ncx2_sf', (X, 5.0, 2.0), 406.3364633555284),
]
# the functions themselves (another SciPy may lack one), and their arguments ten values at a time
FAMILY = [(getattr(sc, name), [[a[k::50] if isinstance(a, np.ndarray) else a for a in args] for k in range(50)], want) for name, args, want in FAMILY if hasattr(sc, name)]


def wrong(patience=10.0):
    """How many of the family do not give their known answer; each is used 500 times. One that has gone wrong may search
    for 20 ms for each value: it is left, as wrong, when it has taken longer than `patience` (seconds)."""
    n = 0
    for f, parts, want in FAMILY:
        total, end = 0.0, time.perf_counter() + patience
        for args in parts:
            total += f(*args).sum()
            if time.perf_counter() > end:
                break
        n += not abs(total - want) < 1e-9 * abs(want)
    return n


def settle(most=40):
    """Use the family until all of it is right twice over; whether that came. (A pause of the computer is one round more.)"""
    good = 0
    for _ in range(most):
        good = 0 if wrong(0.05) else good + 1
        if good == 2:
            return True
    return False


def still_right():
    """After an analysis: False when the family had gone wrong, which is put
    right here, and the analysis is to be made again."""
    if not wrong():
        return True
    print('smui: this browser had gone wrong in SciPy\'s distributions; the analysis is made again', file=sys.stderr)
    settle()
    return False


def in_safari():
    try:
        from js import navigator
    except ImportError:             # Python without a page
        return False
    return bool(re.search(r'AppleWebKit/(?!.*Chrom(e|ium)/)', str(navigator.userAgent)))


if in_safari():
    registry.still_right = still_right
    if not settle():
        print('smui: this browser does not compute SciPy\'s distributions rightly: p-values and limits may be missing', file=sys.stderr)
