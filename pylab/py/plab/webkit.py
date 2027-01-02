"""SciPy's distributions in Safari.

Safari's engine (27.2, with Pyodide 314) compiles the functions that SciPy
has from the Boost library as they are used, and the first two or three that
are used much go wrong: after some hundred or thousand values betainc, tcdf
or the quantiles of beta give NaN, or a constant, until others have been used
as much, or for good. Once a number of them have been used all stay right.
So as scipy.special is loaded, whoever asks for it, each of these is used
until all give the answers known.

Browsers on an iPhone or an iPad have the same engine. The worker imports
this module there alone (boot, in pylab-worker.mjs), in a parallel pool's
workers too. smui/py/smui/webkit.py does the same for that page.
"""
import importlib.machinery
import sys
import time

import numpy as np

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


def pieces():
    """The family that this SciPy has: each function, its arguments ten values at a time, and its known sum."""
    from scipy.special import _ufuncs as sc
    for name, args, want in FAMILY:
        if hasattr(sc, name):
            yield getattr(sc, name), [[a[k::50] if isinstance(a, np.ndarray) else a for a in args] for k in range(50)], want


def wrong(family, patience=0.05):
    """How many of the family do not give their known answer. One that has gone wrong may search for 20 ms for each
    value: it is left, as wrong, when it has taken longer than `patience` (seconds)."""
    n = 0
    with np.errstate(all='ignore'):
        for f, parts, want in family:
            total, end = 0.0, time.perf_counter() + patience
            for args in parts:
                total += f(*args).sum()
                if time.perf_counter() > end:
                    break
            n += not abs(total - want) < 1e-9 * abs(want)
    return n


def settle(most=40):
    """Use the family until all of it is right twice over; whether that came."""
    good, family = 0, list(pieces())
    for _ in range(most):
        good = 0 if wrong(family) else good + 1
        if good == 2:
            return True
    print('PyLAB: this browser does not compute SciPy\'s distributions rightly: some values may be NaN', file=sys.stderr)
    return False


class Loading:
    """Among Python's finders: scipy.special is loaded as ever, and settle() is called then."""
    @staticmethod
    def find_spec(name, path=None, target=None):
        if name != 'scipy.special':
            return None
        spec = importlib.machinery.PathFinder.find_spec(name, path)
        load = spec.loader.exec_module

        def exec_module(module):
            load(module)
            settle()
        spec.loader.exec_module = exec_module
        return spec


sys.meta_path.insert(0, Loading)
