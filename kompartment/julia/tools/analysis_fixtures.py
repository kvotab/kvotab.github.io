"""Reference analyses for the Julia port's tests, from the Python package.

Writes, as JSON with every float as its hex text (``float.hex``), what the
Julia ports of the sensitivity designs (``kompartment/stats/gsa.py`` and
``salib.py``), the calibration (``kompartment/engine/calibrate.py`` and
``kompartment/stats/optimise.py``) and the local sensitivity
(``kompartment/engine/localsens.py``) must reproduce bit for bit:

- ``designs/<case>.json``: a sensitivity design over a variant of the
  biosphere example -- every method, settings given as text, correlation
  groups, correlated pairs (Shapley's copula, weakened where they are not
  consistent), lists read by the size of their values, a varied subset -- with
  each factor's probability at every run, every value drawn and the statistics
  the page reads;
- ``drawn.json``: samples, tornados and designs of small models drawn at random
  (KOMPARTMENT_DESIGN_FUZZ of them, 80) by the generator of the Python
  package's own tests: lists of values with gaps in them, read in order and
  not, and curves, in groups and in correlations with one another;
- ``ranks.json``: how inputs correlate with an output that some realisations
  have no number of, at a time and over time;
- ``checkruns/<case>.json``: Check the run of a bundled example (the states'
  names and the report) and the comparison of runs made up to reach every rule;
- ``calibrations/<case>.json``: a calibration of a bundled example by each
  method -- every step the search took, and the result with how well its
  values are known -- and the refusals;
- ``sensitivity/<case>.json``: dy/dp of the bundled examples, with df/dp
  differentiated and differenced: the
  times, every state and every sensitivity; and the refusals, the words of a
  solve that gives up with a difference in it among them;
- ``tangents.json``: for every bundled example, whether df/dp can be
  generated, and why not;
- ``pvp.json``: df/dp itself along every parameter of the far-field example on
  two cells of each kind, at three states, on matched and reference layers and
  with the path's own settings as parameters: its rates' derivative, which a
  run's dy/dp only reaches through the solve.

    python3 tools/analysis_fixtures.py OUT_DIR

Run it with the repository's Python package on the path
(``PYTHONPATH=kompartment/python``). Nothing is written in the repository.
"""

from __future__ import annotations

import copy
import json
import math
import os
import random
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
EXAMPLES = HERE.parent.parent / 'examples'


def hexes(v):
    return [float(x).hex() for x in np.asarray(v, dtype=float).ravel()]


def plain(v):
    """Something JSON can hold, floats as hex text."""
    if isinstance(v, dict):
        return {str(k): plain(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [plain(x) for x in v]
    if isinstance(v, np.ndarray):
        return [plain(x) for x in v.tolist()]
    if isinstance(v, (bool, np.bool_)):
        return bool(v)
    if isinstance(v, (int, np.integer)):
        return int(v)
    if isinstance(v, (float, np.floating)):
        return {'$f': float(v).hex()}
    return v


def example(name):
    return json.loads((EXAMPLES / name).read_text())


# --- sensitivity designs -----------------------------------------------------------------------

def variant(name):
    raw = example('biosphere.json')
    sim = raw['simulation']
    params = {p['name']: p for p in raw['parameters']}
    if name == 'corr':
        sim['correlations'] = [{'group': 'Kd', 'r': 0.9}, {'a': 'soilLeach', 'b': 'geoTransit', 'r': -0.6},
                               {'a': 'wellVolume', 'b': 'intake', 'r': 0.5}]
    elif name == 'clash':
        # Not consistent with each other: Shapley's copula is weakened until they are.
        sim['correlations'] = [{'a': 'leachRate[I-129]', 'b': 'leachRate[Cl-36]', 'r': 0.95},
                               {'a': 'leachRate[Cl-36]', 'b': 'leachRate[Tc-99]', 'r': 0.95},
                               {'a': 'leachRate[I-129]', 'b': 'leachRate[Tc-99]', 'r': -0.95},
                               {'a': 'rho', 'b': 'porosity', 'r': 0.7}, {'a': 'rho', 'b': 'nothere', 'r': 0.2}]
    elif name == 'grouped':
        for e in params['leachRate']['entries']:
            e['pdf']['group'] = 'G'
        params['rho']['pdf']['group'] = 'H'
        params['porosity']['pdf']['group'] = 'H'
        sim['correlations'] = [{'a': 'leachRate[I-129]', 'b': 'soilLeach', 'r': 0.4},
                               {'a': 'rho', 'b': 'intake', 'r': -0.3}, {'a': 'rho', 'b': 'porosity', 'r': 0.3}]
    elif name == 'kinds':
        params['geoTransit']['pdf'] = {'kind': 'norm', 'params': {'mean': 300, 'sd': 40}, 'values': None,
                                       'trmin': 250, 'trmax': None, 'inorder': True, 'pos': 0}
        params['soilLeach']['pdf'] = {'kind': 'unif', 'params': {'min': 0.001, 'max': 0.01}, 'values': None,
                                      'trmin': None, 'trmax': None, 'inorder': True, 'pos': 0}
        params['wellVolume']['pdf'] = {'kind': 'pg', 'params': {}, 'values': [1e5, 2e5, 4e5, 3e5],
                                       'trmin': None, 'trmax': None, 'inorder': True, 'pos': 1}
        params['wellTurnover']['pdf'] = {'kind': 'pg', 'params': {}, 'values': [0.5, 1, 2],
                                         'trmin': None, 'trmax': None, 'inorder': False, 'pos': 0}
        params['intake']['pdf'] = {'kind': 'logu', 'params': {'min': 0.5, 'max': 2}, 'values': None,
                                   'trmin': None, 'trmax': None, 'inorder': True, 'pos': 0}
    elif name == 'lists':
        # Lists of seven values and of a thousand, one of seven in a group with a longer one, gaps in some.
        def listed(values, **more):
            return {'kind': 'pg', 'params': {}, 'values': values, 'inorder': False, 'pos': 0, **more}
        params['geoTransit']['pdf'] = listed([300, 250, None, 400, 270, 330, 290, 350])
        params['soilLeach']['pdf'] = listed([1e-3 + 9e-6 * ((37 * i) % 1000) for i in range(1000)])
        params['wellVolume']['pdf'] = listed([1e5, 2e5, 4e5, 3e5, 2.5e5, 1.5e5, 3.5e5], group='W')
        params['wellTurnover']['pdf'] = listed([0.5 + 0.03 * ((7 * i) % 50) for i in range(50)], group='W', inorder=True)
    return raw


EVERY_METHOD = [
    ('morris', 'morris', {}),
    ('morris2', 'morris', {'trajectories': 4, 'points': 6, 'levels': 8}),
    ('traj', 'morris', {'design': 'trajectories', 'trajectories': 4, 'levels': 6, 'candidates': 10}),
    ('traj0', 'morris', {'design': 'trajectories', 'trajectories': 3, 'levels': 5}),
    ('radial', 'radial', {'samples': 20}),
    ('sobol', 'sobol', {'samples': 16}),
    ('sobol2', 'sobol', {'samples': 8, 'second': True, 'blocks': 2}),
    ('efast', 'efast', {'samples': 70, 'harmonics': 4}),
    ('efast2', 'efast', {'samples': '200', 'harmonics': 2}),
    ('rbdfast', 'rbdfast', {'samples': 64}),
    ('ff', 'ff', {}),
    ('ff2', 'ff', {'low': 0.1, 'high': '0.8'}),
    ('dgsm', 'dgsm', {'samples': 10}),
    ('dgsm2', 'dgsm', {'samples': 6, 'crossed': True, 'step': 0.01}),
    ('shapley', 'shapley', {'perms': 3, 'nVar': 20, 'nOuter': 2, 'nInner': 3}),
]


def design_cases():
    out = []
    for v in ('base', 'grouped', 'kinds', 'lists'):
        for tag, method, options in EVERY_METHOD:
            out.append((f'{v}-{tag}', v, None, {'method': method, 'options': options}))
    for v in ('corr', 'clash', 'grouped'):
        out.append((f'{v}-shapleyc', v, None,
                    {'method': 'shapley', 'options': {'perms': 2, 'nVar': 30, 'nOuter': 2, 'nInner': 2}}))
        out.append((f'{v}-sobolc', v, None, {'method': 'sobol', 'options': {'samples': 10}}))
    small = ['geoTransit', 'Kd[I-129]', 'soilLeach']
    out.append(('small-shapley', 'corr', small, {'method': 'shapley', 'options': {}}))
    out.append(('small-shapley1', 'corr', small,
                {'method': 'shapley', 'options': {'perms': 0, 'nVar': 50, 'nOuter': 3, 'nInner': 2}}))
    out.append(('small-traj', 'corr', small, {'method': 'morris', 'options': {
        'design': 'trajectories', 'trajectories': 2, 'candidates': 6, 'levels': 4}}))
    return out


def write_designs(root):
    from kompartment.engine.builder import build_system
    from kompartment.engine.probabilistic import design_for
    from kompartment.engine.project import Project
    (root / 'designs').mkdir(parents=True, exist_ok=True)
    for case, v, varied, gsa in design_cases():
        raw = variant(v)
        project = Project(raw)
        d = design_for(project, build_system(project), seed=7, gsa=gsa, varied=varied)
        values = [[d.value_for(k, i) for i in range(d.iterations)] for k in range(len(d.plan))]
        (root / 'designs' / f'{case}.json').write_text(json.dumps({
            'case': case, 'model': raw, 'seed': 7, 'gsa': gsa, 'varied': varied, 'names': d.names,
            'iterations': d.iterations, 'u': [hexes(row) for row in np.asarray(d.gsa_design['u'])],
            'values': [hexes(row) for row in values], 'stats': plain(d.stats['gsa']),
        }))
        print('design', case, d.iterations)


def write_drawn(root):
    from test_engine_parity import DesignParity
    rng = random.Random(20261227)
    out = []
    for _ in range(int(os.environ.get('KOMPARTMENT_DESIGN_FUZZ', '80'))):
        model, asked = DesignParity.drawn(rng)
        made = [DesignParity.design(model, options) for options in asked]
        out.append({'model': model, 'designs': [
            {'options': options, 'error': d['error']} if 'error' in d else
            {'options': options, 'iterations': d['iterations'], 'names': d['names'], 'stats': plain(d['stats']),
             'values': [hexes(row) for row in d['values']]} for options, d in zip(asked, made)]})
    (root / 'drawn.json').write_text(json.dumps(out))
    print('designs drawn at random', sum(len(c['designs']) for c in out))


def write_ranks(root):
    from kompartment.stats import sensitivity as S
    r = np.random.default_rng(31)
    out = []
    for case in range(60):
        n, times = int(r.integers(3, 40)), int(r.integers(1, 5))
        cols = [r.normal(size=n), np.round(r.uniform(0, 4, n)), np.exp(r.normal(size=n)), np.full(n, 2.0)]
        cols[2][r.uniform(size=n) < 0.2] = np.nan
        values = np.outer(cols[0] + cols[1], np.ones(times)) + r.normal(size=(n, times))
        if case % 3:
            values = np.round(values)
        # The same realisations have failed at every time, or others at each.
        failed = r.uniform(size=(n, 1)) if case % 2 else r.uniform(size=(n, times))
        values[failed * np.ones(times) < r.choice([0, 0.2, 0.8])] = r.choice([np.nan, np.inf])
        mask = None if case % 4 else r.uniform(size=n) > 0.4
        flat = values.ravel()
        at = [S.at_time(cols, flat, times, n, j, None, mask) for j in range(times)]
        ranked = S.ranked(cols, flat, times, n, times - 1, mask=mask)
        out.append({'cols': [hexes(c) for c in cols], 'values': [hexes(row) for row in values],
                    'mask': None if mask is None else [bool(m) for m in mask],
                    'at': [[hexes(a['pearson']), hexes(a['spearman'])] for a in at],
                    'ranked': [[row['k'], *hexes([row['pearson'], row['spearman']])] for row in ranked],
                    'over': [hexes(S.over_time(c, flat, times, n, mask=mask)) for c in cols]})
    (root / 'ranks.json').write_text(json.dumps(out))
    print('rank correlations', len(out))


# --- calibrations ------------------------------------------------------------------------------

CALIBRATIONS = [
    {'case': 'exp-nelder', 'file': 'exponential-decay.json', 'method': 'nelder', 'maxEvals': 60,
     'variables': [{'key': 'k', 'lower': 0.1, 'upper': 3, 'space': 'linear', 'start': None}],
     'targets': [{'output': 'y', 'when': 'at', 'time': 2, 'value': 0.2, 'scale': 'relative'}]},
    {'case': 'exp-lm', 'file': 'exponential-decay.json', 'method': 'lm', 'maxEvals': 60,
     'variables': [{'key': 'k', 'lower': 0.1, 'upper': 3, 'space': 'log'}, {'key': 'y0', 'lower': 0.5, 'upper': 2}],
     'targets': [{'output': 'y', 'when': 'at', 'time': 2, 'value': 0.2},
                 {'output': 'y', 'when': 'end', 'value': 1e-4, 'scale': 'log'}]},
    {'case': 'exp-de', 'file': 'exponential-decay.json', 'method': 'de', 'maxEvals': 50, 'seed': 3,
     'variables': [{'key': 'k', 'lower': 0.1, 'upper': 3}, {'key': 'y0', 'lower': 0.5, 'upper': 2, 'start': 1.5}],
     'targets': [{'output': 'y', 'when': 'peak', 'value': 1.2, 'weight': 2},
                 {'output': 'y', 'when': 'at', 'time': 5, 'value': 0.01, 'scale': 'absolute'}]},
    {'case': 'mm-nelder', 'file': 'michaelis-menten.json', 'method': 'nelder', 'maxEvals': 40,
     'variables': [{'key': 'kf', 'lower': 0.1, 'upper': 10, 'space': 'log'},
                   {'key': 'kcat', 'lower': 0.05, 'upper': 5, 'space': 'log'}],
     'targets': [{'output': 'P', 'when': 'at', 'time': 100, 'value': 3}, {'output': 'S', 'when': 'at', 'time': 300,
                                                                          'value': 1}]},
    {'case': 'four-lm', 'file': 'four-compartment.json', 'method': 'lm', 'maxEvals': 30,
     'variables': [{'key': 'p12[Fo-42]', 'lower': 1e-7, 'upper': 1e-3, 'space': 'log'},
                   {'key': 'p23[Fo-42]', 'lower': 1e-7, 'upper': 1e-3, 'space': 'log'}],
     'targets': [{'output': 'C2 [Fo-42]', 'when': 'peak', 'value': 2e9, 'scale': 'log'},
                 {'output': 'C3 [Fo-42]', 'when': 'end', 'value': 1e4, 'scale': 'log'}]},
    {'case': 'four-unknown-method', 'file': 'four-compartment.json', 'method': 'simplex', 'maxEvals': 12,
     'variables': [{'key': 'p13[Fo-42]', 'lower': 1e-7, 'upper': 1e-3, 'space': 'nonsense'}],
     'targets': [{'output': 'nothere', 'when': 'peak', 'value': 2}, {'output': 'C4 [Fo-42]', 'when': 'peak',
                                                                     'value': 1e9}]},
    # How well the values are known, with endpoints to spare: ranges in the value
    # and in its logarithm, a value held on its bound, one no endpoint reads, and
    # two the endpoints cannot tell apart (Conc is Fraction over Dilution).
    {'case': 'exp-ranges-held', 'file': 'exponential-decay.json', 'method': 'nelder', 'maxEvals': 80,
     'variables': [{'key': 'k', 'lower': 0.9, 'upper': 3}, {'key': 'y0', 'lower': 0.5, 'upper': 2}],
     'targets': [{'output': 'y', 'when': 'at', 'time': 1, 'value': 0.66},
                 {'output': 'y', 'when': 'at', 'time': 2, 'value': 0.31},
                 {'output': 'y', 'when': 'at', 'time': 4, 'value': 0.081}]},
    {'case': 'mm-lm-ranges', 'file': 'michaelis-menten.json', 'method': 'lm', 'maxEvals': 60,
     'variables': [{'key': 'kf', 'lower': 0.1, 'upper': 10, 'space': 'log'},
                   {'key': 'kcat', 'lower': 0.05, 'upper': 5, 'space': 'log'}],
     'targets': [{'output': 'P', 'when': 'at', 'time': 50, 'value': 1.43},
                 {'output': 'P', 'when': 'at', 'time': 100, 'value': 2.70},
                 {'output': 'P', 'when': 'at', 'time': 200, 'value': 5.52},
                 {'output': 'S', 'when': 'at', 'time': 300, 'value': 1.93, 'scale': 'log'}]},
    {'case': 'four-lm-ranges', 'file': 'four-compartment.json', 'method': 'lm', 'maxEvals': 40,
     'variables': [{'key': 'p12[Fo-42]', 'lower': 1e-7, 'upper': 1e-3, 'space': 'log'},
                   {'key': 'p23[Fo-42]', 'lower': 1e-7, 'upper': 1e-3, 'space': 'log'},
                   {'key': 'p13[Fo-42]', 'lower': 1e-6, 'upper': 1e-4}],
     'targets': [{'output': 'C2 [Fo-42]', 'when': 'at', 'time': 1e4, 'value': 1.6e9},
                 {'output': 'C2 [Fo-42]', 'when': 'at', 'time': 1e5, 'value': 2.2e9},
                 {'output': 'C2 [Fo-42]', 'when': 'peak', 'value': 3.2e9, 'scale': 'log'},
                 {'output': 'C2 [Fo-42]', 'when': 'at', 'time': 3e5, 'value': 2.3e8}]},
    {'case': 'post-lm-no-effect', 'file': 'post-processing.json', 'method': 'lm', 'maxEvals': 40,
     'variables': [{'key': 'Dilution', 'lower': 1e5, 'upper': 1e7, 'space': 'log'},
                   {'key': 'DC[I-129]', 'lower': 1e-9, 'upper': 1e-6, 'space': 'log'}],
     'targets': [{'output': 'Conc [Ni-59]', 'when': 'at', 'time': 2000, 'value': 0.235},
                 {'output': 'Conc [Ni-59]', 'when': 'at', 'time': 6000, 'value': 1.70},
                 {'output': 'Conc [Ni-59]', 'when': 'peak', 'value': 1.78}]},
    {'case': 'post-lm-apart', 'file': 'post-processing.json', 'method': 'lm', 'maxEvals': 40,
     'variables': [{'key': 'Dilution', 'lower': 1e5, 'upper': 1e7, 'space': 'log'},
                   {'key': 'Fraction[Ni-59]', 'lower': 0.05, 'upper': 3, 'space': 'log'}],
     'targets': [{'output': 'Conc [Ni-59]', 'when': 'at', 'time': 2000, 'value': 0.235},
                 {'output': 'Conc [Ni-59]', 'when': 'at', 'time': 6000, 'value': 1.70},
                 {'output': 'Conc [Ni-59]', 'when': 'peak', 'value': 1.78}]},
    {'case': 'err-no-targets', 'file': 'exponential-decay.json', 'method': 'nelder',
     'variables': [{'key': 'k', 'lower': 0.1, 'upper': 3}], 'targets': [{'output': '', 'value': 1}]},
    {'case': 'err-no-variables', 'file': 'exponential-decay.json', 'variables': [],
     'targets': [{'output': 'y', 'value': 1}]},
    {'case': 'err-unknown', 'file': 'exponential-decay.json', 'variables': [{'key': 'kk', 'lower': 0, 'upper': 1}],
     'targets': [{'output': 'y', 'value': 1}]},
    {'case': 'err-range', 'file': 'exponential-decay.json', 'variables': [{'key': 'k', 'lower': 2, 'upper': 1}],
     'targets': [{'output': 'y', 'value': 1}]},
    {'case': 'err-log', 'file': 'exponential-decay.json',
     'variables': [{'key': 'k', 'lower': 0, 'upper': 1, 'space': 'log'}], 'targets': [{'output': 'y', 'value': 1}]},
]


def write_calibrations(root):
    from kompartment.engine.calibrate import calibrate
    (root / 'calibrations').mkdir(parents=True, exist_ok=True)
    for c in CALIBRATIONS:
        steps = []
        out = dict(c)
        try:
            res = calibrate(example(c['file']), targets=c.get('targets'), variables=c.get('variables'),
                            method=c.get('method'), max_evals=c.get('maxEvals'), seed=c.get('seed'),
                            on_progress=steps.append)
            res.pop('ms')
            out.update({'result': plain(res), 'steps': plain(steps)})
        except Exception as e:  # noqa: BLE001 - a refusal is what is being recorded
            out['error'] = [type(e).__name__, str(e)]
        (root / 'calibrations' / f"{c['case']}.json").write_text(json.dumps(out))
        print('calibration', c['case'], out.get('error') or out['result']['reason'])


# --- dy/dp -------------------------------------------------------------------------------------

def small_farfield(grid='matched', surface=None):
    """The far-field example on two cells of each kind: the same physics, few states. Its matrix layers
    laid out ``grid``; with ``surface`` ('f' or 'aperture'), the path's own settings as parameters too
    -- its travel time, Peclet number, depth and wetted surface."""
    m = example('farfield.json')
    ff = m['farfields'][0]
    ff['n_f'] = 2
    ff['n_m'] = 2
    ff['grid'] = grid
    if surface:
        def p(name, value, unit):
            m['parameters'].append({'name': name, 'value': value, 'unit': unit, 'index_lists': []})
        p('TW', 50, 'year')
        p('Pe', 2, '')
        p('Depth', 12.5, 'm')
        ff['tw'], ff['pe'], ff['pen_dep'] = 'TW', 'Pe', 'Depth'
        if surface == 'f':
            p('F', 1e5, 'year/m')
            ff['f'] = 'F'
        else:
            p('Gap', 1e-3, 'm')
            ff['surface'], ff['aperture'] = 'aperture', 'Gap'
    return m


SENSITIVITY = [
    # (case, example (or a function making the model), parameters, differenced)
    ('biosphere', 'biosphere.json', ['leachRate[I-129]', 'geoTransit'], False),
    ('brusselator', 'brusselator.json', ['A', 'B'], False),
    ('brusselator-d', 'brusselator.json', ['A', 'B'], True),
    ('exponential-decay', 'exponential-decay.json', ['k', 'y0'], False),
    ('four-compartment', 'four-compartment.json', ['p12[Fo-42]', 'p23[Fo-42]', 'p13[Fo-42]'], False),
    ('four-compartment-d', 'four-compartment.json', ['p13[Fo-42]', 'p34[Fo-42]'], True),
    ('harmonic-oscillator', 'harmonic-oscillator.json', ['period', 'zeta', 'x0'], False),
    ('lookup-driver', 'lookup-driver.json', ['V_rego', 'k_sed', 'DC'], False),
    ('lookup-driver-d', 'lookup-driver.json', ['V_rego', 'k_sed'], True),
    ('lotka-volterra', 'lotka-volterra.json', ['alpha', 'beta', 'gamma'], False),
    ('michaelis-menten', 'michaelis-menten.json', ['S0', 'E0', 'kf'], False),
    ('michaelis-menten-d', 'michaelis-menten.json', ['kr', 'kcat'], True),
    ('recorders', 'recorders.json', ['k_out[Cs-137]', 'Volume[Cs-137]', 'DoseCoeff[Cs-137]'], False),
    ('recorders-d', 'recorders.json', ['Volume[Cs-137]', 'Limit'], True),
    ('scenarios', 'scenarios.json', ['Runoff', 'LakeVolume', 'Flush'], False),
    ('sir-epidemic', 'sir-epidemic.json', ['N', 'I0', 'beta'], False),
    ('van-der-pol-stiff', 'van-der-pol-stiff.json', ['mu'], False),
    ('van-der-pol-d', 'van-der-pol.json', ['mu'], True),
    # A far-field path's: df/dp generated, through the path's own rates along
    # what its settings read, and differenced as asked -- U-234's leach rate,
    # lost to the rounding of U-238's ingrowth, which gives up and says so.
    ('farfield-leach', small_farfield, ['leach_rate[U-234]'], False),
    ('farfield-well', small_farfield, ['well_flow[U-238]'], False),
    ('farfield-de', small_farfield, ['De_matrix[U-234]'], False),
    ('farfield-kd', small_farfield, ['Kd_matrix[U-234]'], False),
    ('farfield-tw', lambda: small_farfield('matched', 'aperture'), ['TW'], False),
    ('farfield-gap', lambda: small_farfield('matched', 'aperture'), ['Gap'], False),
    ('farfield-depth', lambda: small_farfield('reference', 'f'), ['Depth'], False),
    ('farfield-leach-d', small_farfield, ['leach_rate[U-234]'], True),
    # Refused, each for its own reason.
    ('bouncing-ball', 'bouncing-ball.json', ['g', 'v0'], False),
    ('decay-chain', 'decay-chain.json', [], False),
    ('post-processing', 'post-processing.json', ['DC[I-129]'], False),
    ('waste-packages', 'waste-packages.json', ['matrix_rate'], False),
    ('robertson-d', 'robertson.json', ['k2', 'k3'], True),
]


def write_sensitivities(root):
    from kompartment.engine.localsens import run_sensitivity
    (root / 'sensitivity').mkdir(parents=True, exist_ok=True)
    for case, name, params, differenced in SENSITIVITY:
        model = name() if callable(name) else example(name)
        out = {'case': case, 'model': model, 'parameters': params, 'differenced': differenced}
        try:
            r = run_sensitivity(model, params, differenced=differenced)
        except Exception as e:  # noqa: BLE001 - a refusal is what is being recorded
            out['error'] = [type(e).__name__, str(e), getattr(e, 'hint', None)]
        else:
            out.update({'t': hexes(r['t']), 'y': [hexes(v) for v in r['y']],
                        'sens': [[hexes(v) for v in block] for block in r['sens']],
                        'chosen': plain(r['chosen']), 'nsteps': r['stats']['nsteps'],
                        'restarts': r['stats']['restarts'],
                        'series': [{k: s[k] for k in ('offset', 'label', 'hidden')} for s in r['series']]})
        (root / 'sensitivity' / f'{case}.json').write_text(json.dumps(out))
        print('dy/dp', case, out.get('error', [None, ''])[1][:60] or out['nsteps'])


def write_tangents(root):
    from kompartment.engine.builder import build_system
    from kompartment.engine.paramtangent import build_param_tangent
    from kompartment.engine.project import Project
    out = {}
    for path in sorted(EXAMPLES.glob('*.json')):
        t = build_param_tangent(build_system(Project(example(path.name))))
        out[path.name] = {'available': t['available'], 'reason': t.get('reason')}
    (root / 'tangents.json').write_text(json.dumps(out))
    print('tangents', len(out))


PVP_MODELS = [
    ('matched', lambda: small_farfield()),
    ('reference', lambda: small_farfield('reference')),
    ('settings', lambda: small_farfield('reference', 'f')),
    ('aperture', lambda: small_farfield('matched', 'aperture')),
]


def write_pvps(root):
    from kompartment.engine.builder import build_system
    from kompartment.engine.paramtangent import build_param_tangent
    from kompartment.engine.project import Project
    rng = np.random.default_rng(3)
    out = {}
    for name, make in PVP_MODELS:
        model = make()
        system = build_system(Project(model))
        t = build_param_tangent(system)
        points = []
        for frac in (0.0, 0.01, 0.4):
            y = rng.uniform(0, 10, system.nstate) * 10 ** rng.uniform(-3, 3, system.nstate)
            at = system.start_time + (system.end_time - system.start_time) * frac
            for slot in range(system.nparam):
                seed = np.zeros(system.nparam)
                seed[slot] = 1.0
                points.append({'t': float(at).hex(), 'y': hexes(y), 'slot': slot,
                               'out': hexes(t['pvp'](at, y, seed))})
        out[name] = {'model': model, 'points': points}
    (root / 'pvp.json').write_text(json.dumps(out))
    print('pvp', sum(len(v['points']) for v in out.values()))


# --- Check the run -----------------------------------------------------------------------------

CHECKRUN_EXAMPLES = ['four-compartment', 'decay-chain', 'waste-packages', 'landscape', 'farfield']


def made_up_runs():
    """tests/test_checkrun.py's runs made up to reach every rule: a state not a
    number in one run, infinite in one, in both, one that never moves, one under
    the absolute tolerance over the relative, shares that tie, and careful runs
    at other times."""
    model = {'name': 'made up', 'simulation': {'start_time': 0, 'end_time': 3, 'output_points': 4, 'spacing': 'linear',
                                                'rtol': 1e-3, 'abstol': 1e-6},
             'compartments': [{'name': n, 'initial': '1', 'unit': 'Bq', 'index_lists': []}
                              for n in ('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H')]}
    nan, inf = math.nan, math.inf
    t = [0.0, 1.0, 2.0, 3.0]
    held = [[1, 2, 3, 1e-5, 0, 5, 5, 1], [1, 2, nan, 2e-5, 0, 5, 5, inf], [1, nan, 3, 1e-5, 0, 6, 6, inf],
            [1, 2, nan, 1e-5, 0, 7, 7, 1]]
    careful = [[1, 2, 3, 1e-5, 0, 5, 5, 1], [1.001, 2, 3, 2.0001e-5, 0, 5.5, 5.5, 1], [1, 2, nan, 1e-5, 0, 6, 6, inf],
               [1, 2, 4, 3e-5, 0, 7, 7, 2]]
    cases = [(t, held, t, careful), (t, held, [0.0, 0.9, 1.6, 2.4, 3.0], careful + [careful[-1]]),
             (t, held, [0.0, 1.5, 3.0], [careful[0], careful[1], careful[3]])]
    return model, cases


def write_checkruns(root):
    """``checkruns/<case>.json``: Check the run of a bundled example -- the
    states' names and the report without the careful run's time -- and the
    comparison of the made-up runs."""
    from kompartment.engine.builder import build_system
    from kompartment.engine.checkrun import check_run, compare_runs, state_labels
    from kompartment.engine.project import Project
    from kompartment.engine.runner import run

    class Run:
        def __init__(self, project, system, t, y):
            self.project, self.system, self.t, self.y, self.stats = project, system, t, y, {}

    (root / 'checkruns').mkdir(parents=True, exist_ok=True)
    for name in CHECKRUN_EXAMPLES:
        m = example(f'{name}.json')
        # Solved whole: whether a run is split into its independent parts follows
        # what earlier runs measured, and a run in parts takes other steps.
        m['simulation']['split'] = 'off'
        held = run(Project(copy.deepcopy(m)))
        report = check_run(held, lambda p: run(p), model=copy.deepcopy(m))
        report['careful'].pop('ms')
        (root / 'checkruns' / f'{name}.json').write_text(json.dumps({
            'case': name, 'model': m, 'labels': state_labels(held.system.layout), 'report': plain(report)}))
        print('check the run', name, report['verdict'], report['worst'])
    model, cases = made_up_runs()
    project = Project(copy.deepcopy(model))
    system = build_system(project)
    out = []
    for ht, hy, ct, cy in cases:
        r = compare_runs(Run(project, system, ht, hy), Run(project, system, ct, cy))
        out.append({'held': plain({'t': ht, 'y': [[float(v) for v in row] for row in hy]}),
                    'careful': plain({'t': ct, 'y': [[float(v) for v in row] for row in cy]}), 'report': plain(r)})
    (root / 'checkruns' / 'made-up.json').write_text(json.dumps({'case': 'made-up', 'model': model, 'cases': out}))
    print('check the run: made-up runs', len(out))


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    root = Path(sys.argv[1])
    root.mkdir(parents=True, exist_ok=True)
    sys.path.insert(0, str(HERE.parent.parent / 'python' / 'tests'))
    write_designs(root)
    write_drawn(root)
    write_ranks(root)
    write_calibrations(root)
    write_checkruns(root)
    write_sensitivities(root)
    write_tangents(root)
    write_pvps(root)


if __name__ == '__main__':
    main()
