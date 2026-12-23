#!/usr/bin/env python3
"""The Python that distributions.html writes, run: every distribution it
makes against the page's own numbers.

    python3 distributions/tests/test-code.py [--verbose]

code-cases.mjs, run by Node, writes the scripts and what the engine says of
each: densities, both cumulative functions and their inverses, the mean and
the SD. The scripts are then run here with the installed NumPy and SciPy, in
a folder of their own that is deleted afterwards. So this is also the engine
against SciPy, with every family moved and between bounds, and the mixtures
and the distributions from data against a second way of working them out.

Exit status 0 when every check passes. Needs Node, NumPy and SciPy 1.16.
"""
import json
import math
import os
import subprocess
import sys
import tempfile
import warnings
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from scipy import stats

HERE = os.path.dirname(os.path.abspath(__file__))
VERBOSE = '--verbose' in sys.argv


def value(v):
    return {'NaN': math.nan, 'Infinity': math.inf, '-Infinity': -math.inf}[v] if isinstance(v, str) else float(v)


def close(got, want, rtol, atol):
    got, want = float(got), value(want)
    if math.isnan(want):
        return True          # what the page calls undefined SciPy may call anything
    if math.isinf(want):
        return math.isinf(got) or math.isnan(got) or abs(got) > 1e8
    return abs(got - want) <= max(rtol * abs(want), atol)


def run(case):
    """One script run and compared: a list of (label, passed, detail)."""
    out = []

    def check(label, ok, detail=''):
        out.append((f"{case['name']}: {label}", bool(ok), detail))

    here = os.getcwd()
    with tempfile.TemporaryDirectory() as folder:
        os.chdir(folder)
        try:
            for name, values in case.get('files', {}).items():
                np.savetxt(name, values, fmt='%.17g')
            space = {'__name__': 'a script'}
            with warnings.catch_warnings(record=True) as said:
                warnings.simplefilter('always')
                try:
                    exec(compile(case['text'], case['name'], 'exec'), space)
                except BaseException as e:      # a SystemExit would be a name run as code
                    check('runs', False, f'{type(e).__name__}: {e}')
                    return out
            check('runs without a warning', not said, '; '.join(str(w.message)[:200] for w in said))
            longest = max(map(len, case['text'].split('\n')))
            check('has no line of more than 160 characters', longest <= 160, longest)
            X = space[case['letter']]
            if 'ranks' in case:
                u = space['d_u']
                for pair, (i, j) in {'AB': (0, 1), 'AC': (0, 2), 'BC': (1, 2)}.items():
                    got = stats.spearmanr(u[:, i], u[:, j]).statistic
                    check(f'rank correlation {pair}', close(got, case['ranks'][pair], 0, 0.02), f"{got} vs {case['ranks'][pair]}")
                return out
            if 'about' in case:
                a = case['about']
                se = a['sd'] / math.sqrt(a['n'])
                check('mean, but for chance', abs(X.mean() - a['mean']) < 5 * se * math.sqrt(2), f"{X.mean()} vs {a['mean']}")
                check('SD, but for chance', abs(X.std() / a['sd'] - 1) < 0.1, f"{X.std()} vs {a['sd']}")
                for u, q in zip((0.05, 0.25, 0.5, 0.75, 0.95), a['q']):
                    check(f'percentile {100 * u:g}, but for chance', abs(float(X.ppf(u)) - q) < 0.15 * a['sd'], f'{float(X.ppf(u))} vs {q}')
                check('draws', X.rvs(7, random_state=1).shape == (7,))
                return out
            x = np.array(case['x'])
            density = X.pmf if case['kind'] == 'discrete' else X.pdf
            for label, f, want in (('density', density, 'pdf'), ('cdf', X.cdf, 'cdf'), ('sf', X.sf, 'sf')):
                got = f(x)
                for xi, g, w in zip(x, got, case[want]):
                    if label == 'density' and xi in case.get('jumps', []):
                        continue        # where it jumps it has two values
                    check(f'{label} at {xi:.6g}', close(g, w, 1e-8, 1e-12), f'{g!r} vs {w!r}')
                one = next(i for i in range(2, len(x)) if x[i] not in case.get('jumps', []))
                g = f(float(x[one]))
                check(f'{label} of one number', close(g, case[want][one], 1e-8, 1e-12), f'{g!r}')
            for label, f, want in (('ppf', X.ppf, 'ppf'), ('isf', X.isf, 'isf')):
                scale = max(1.0, abs(case['ppf'][3]))
                for u, g, w in zip(case['u'], f(np.array(case['u'])), case[want]):
                    check(f'{label} at {u:g}', close(g, w, 1e-7, 1e-9 * scale), f'{g!r} vs {w!r}')
            with warnings.catch_warnings():
                warnings.simplefilter('ignore')
                # what is worked out by quadrature has a corner in its quantile function here and there
                spread = value(case['sd']) if math.isfinite(value(case['sd'])) else 0.01
                check('mean', close(X.mean(), case['mean'], 1e-6, 1e-6 * spread), f"{X.mean()!r} vs {case['mean']!r}")
                check('SD', close(X.std(), case['sd'], 1e-5, 1e-8), f"{X.std()!r} vs {case['sd']!r}")
            draws = np.asarray(X.rvs(size=400, random_state=2), float)
            check('draws: as many as asked for', draws.shape == (400,), draws.shape)
            # within the 1e-5 bound of Kolmogorov and Smirnov, the steps of the curve apart
            draws.sort()
            # SciPy's own counts are asked at whole numbers only: its hypergeometric is nan between them
            before = draws - 1 if case['kind'] == 'discrete' and hasattr(X, 'dist') else np.nextafter(draws, -np.inf)
            d = max(np.max(X.cdf(before) - np.arange(400) / 400 - 1 / 400), np.max(np.arange(1, 401) / 400 - X.cdf(draws) - 1 / 400))
            check('draws: from the distribution', d < 0.123, d)
        finally:
            os.chdir(here)
    return out


def main():
    made = subprocess.run(['node', os.path.join(HERE, 'code-cases.mjs')], capture_output=True, text=True)
    if made.returncode:
        print(made.stderr)
        sys.exit(1)
    data = json.loads(made.stdout)
    results = []
    with ProcessPoolExecutor(4) as pool:
        for out in pool.map(run, data['cases'], chunksize=8):
            results += out
    env = {k: np.array(v) for k, v in data['env'].items()}
    for e in data['expressions']:
        with np.errstate(all='ignore'):
            got = np.broadcast_to(eval(e['python'], {'np': np}, env), (3,))
        same = all(close(g, w, 1e-13, 0) or (math.isnan(value(w)) and math.isnan(g)) for g, w in zip(got, e['want']))
        results.append((f"{e['text']} in Python, {e['python']}", same, f"{got.tolist()} vs {e['want']}"))
    failed = [r for r in results if not r[1]]
    for label, ok, detail in results:
        if VERBOSE or not ok:
            print(f"{'ok   ' if ok else 'FAIL '} {label}{'' if ok else f': {detail}'}")
    print(f"\n{len(results) - len(failed)} of {len(results)} checks passed, over {len(data['cases'])} scripts")
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
