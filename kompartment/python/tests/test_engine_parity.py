"""The engine against the application's: projects, built systems, and runs.

Every bundled example is built and run by both, and compared:

* the Project the model loads into, field by field;
* the built system's layout (every state, parameter and algebraic slot at the
  same offset, the same dependency order, the same slot classes), and its
  values: parameters, initial state, algebraic slots and the derivative at
  random states and times;
* a run: the same number of solver steps, to within a percent, and every
  reported series within a small multiple of the run's own tolerance.

A run cannot be the application's to the last bit even where its derivative
is: the solvers choose each step size with a power, ``(rtol/err)**(1/(k+1))``,
and V8's ``Math.pow`` rounds differently from the C library's in the last
place for about one argument in ten. The step sequences part in the last
digits after a few steps and usually end on the same count, not always.
"""

from __future__ import annotations

import copy
import math
import os
import random
import unittest
from typing import Any, Dict, List

import numpy as np

from helpers import audit_model, example, needs_app
from test_engine_lang import engine, number

from kompartment.engine.builder import BuildError, build_system
from kompartment.engine.probabilistic import design_for
from kompartment.engine.project import BLOCK_COLLECTIONS, Project, ValidationError
from kompartment.engine.runner import run

EXAMPLES = ['four-compartment', 'decay-chain', 'biosphere', 'lookup-driver', 'post-processing', 'scenarios',
            'landscape', 'recorders', 'farfield', 'waste-packages']

#: Examples whose derivative cannot be the application's to the last bit: the
#: far-field path's transport coefficients go through exp and sqrt, which V8
#: and the C library round differently in the last place for some arguments.
NOT_BIT_IDENTICAL = {'farfield'}


def steps_agree(mine: int, theirs: int) -> bool:
    """The same number of solver steps, give or take a percent (see above)."""
    return abs(mine - theirs) <= max(2, 0.01 * theirs)


def numbers(values: List[Any]) -> np.ndarray:
    return np.array([number(v) for v in values], dtype=float)


def close(a: np.ndarray, b: np.ndarray, rtol: float) -> bool:
    a = np.asarray(a, dtype=float)
    b = np.asarray(b, dtype=float)
    if a.shape != b.shape:
        return False
    same = (a == b) | (np.isnan(a) & np.isnan(b))
    scale = np.maximum(np.abs(a), np.abs(b))
    return bool(np.all(same | (np.abs(a - b) <= rtol * scale)))


def fix(x: Any) -> Any:
    if isinstance(x, float) and not math.isfinite(x):
        return 'NaN' if x != x else ('Infinity' if x > 0 else '-Infinity')
    if isinstance(x, dict):
        return {k: fix(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [fix(v) for v in x]
    if hasattr(x, 'tolist'):
        return fix(x.tolist())
    if isinstance(x, set):
        return sorted(x)
    return x


@needs_app
class ProjectParity(unittest.TestCase):
    def test_every_example_loads_into_the_same_project(self) -> None:
        for name in EXAMPLES:
            with self.subTest(example=name):
                js = engine('project', model=example(name))['project']
                p = Project(example(name))
                mine = fix({
                    'simulation': p.simulation, 'index_lists': p.index_lists, 'chains': p.chains,
                    'materialListName': p.material_list_name, 'nuclideListName': p.nuclide_list_name,
                    'scenario': p.scenario, 'disabled': sorted(p.disabled), 'systems': p.systems,
                    'decayModel': p.decay_model(),
                    'blocks': {c: p.blocks[c] for c in BLOCK_COLLECTIONS},
                })
                for key in ('simulation', 'index_lists', 'chains', 'materialListName', 'nuclideListName',
                            'scenario', 'disabled', 'systems', 'decayModel', 'blocks'):
                    self.assertEqual(mine[key], js[key], key)
                self.assertTrue(close(p.time_grid(), numbers(js['timeGrid']), 1e-15))

    def test_text_is_trimmed_as_the_application_trims_it(self) -> None:
        # JavaScript's white space at the ends of a model's text, not Python's: U+001C to U+001F
        # and U+0085 are none there, a byte-order mark is. A trigger, a target, an operation, a
        # unit, a list of systems and an equation, each with one of them before or after it.
        places = [('bouncing-ball', ('snapshots', 0, 'trigger')), ('landscape', ('block_reductions', 0, 'targets', 1)),
                  ('scenarios', ('min_maxes', 0, 'operation')), ('decay-chain', ('compartments', 0, 'unit')),
                  ('four-compartment', ('expressions', 0, 'equation')), ('scenarios', ('decay_unit',))]
        models, said = [], []
        for name, path in places:
            for c in ('\x1c', '\x1f', '\x85', '\ufeff', '\u2028', '\xa0'):
                for before in (True, False):
                    model = example(name)
                    at = model
                    for k in path[:-1]:
                        at = at[k]
                    text = str(at.get(path[-1], 'Bq') if isinstance(at, dict) else at[path[-1]])
                    at[path[-1]] = c + text if before else text + c
                    models.append(model)
                    said.append((name, path, hex(ord(c)), before))
        theirs = engine('projects', models=models)['projects']
        for model, what, js in zip(models, said, theirs):
            with self.subTest(case=what):
                try:
                    p = Project(model)
                except ValidationError as e:
                    self.assertEqual(str(e), js.get('error'))
                    continue
                self.assertNotIn('error', js)
                mine = fix({'index_lists': p.index_lists, 'disabled': sorted(p.disabled), 'systems': p.systems,
                            'blocks': {c: p.blocks[c] for c in BLOCK_COLLECTIONS}})
                for key in mine:
                    self.assertEqual(mine[key], js['project'][key], key)
                try:
                    build_system(p, jacobian=False)
                    built = None
                except Exception as e:  # noqa: BLE001 -- whatever the build says, the application says it too
                    built = str(e)
                self.assertEqual(built, js['built'])

    def test_a_model_s_numbers_are_read_as_the_application_reads_them(self) -> None:
        # With `Number()`, not `float()`: a far-field count left blank is 0, one in hex a number,
        # 1_000 none, a list what its text reads as; a percentile left out is the 0th, as
        # `null >= 0` holds; and the messages write their numbers as JavaScript does.
        models = []
        for key, v in (('n_f', ''), ('n_f', '0x10'), ('n_f', '1_000'), ('n_f', [20]), ('n_m', None), ('o_b', ' 4 '),
                       ('o_b', True), ('pen_dep_0', '\xa0'), ('pen_dep_0', '1'), ('de_m', '-1e-5'), ('de_m', '-0x1'),
                       ('pen_dep', '1e-5'), ('pe', '0x0a')):
            model = example('farfield')
            model['farfields'][0][key] = v
            models.append(model)
        for pc in (None, 'abc', 120, '50'):
            model = example('post-processing')
            model['index_reductions'][0]['operation'] = 'percentile'
            if pc is None:
                model['index_reductions'][0].pop('percentile', None)
            else:
                model['index_reductions'][0]['percentile'] = pc
            models.append(model)
        theirs = engine('projects', models=models)['projects']
        for model, js in zip(models, theirs):
            with self.subTest(farfield=model.get('farfields', [{}])[0], reduction=model.get('index_reductions')):
                try:
                    p = Project(model)
                except ValidationError as e:
                    self.assertEqual(str(e), js.get('error'))
                    continue
                self.assertNotIn('error', js)
                try:
                    build_system(p, jacobian=False)
                    built = None
                except Exception as e:  # noqa: BLE001 -- whatever the build says, the application says it too
                    built = str(e)
                self.assertEqual(built, js['built'])

    def test_a_pattern_matches_as_the_application_s_does(self) -> None:
        # JavaScript's `\\d`, `\\b` and `/i` know ASCII alone: Arabic-Indic digits are no number,
        # "perµg" is per µg, and the long s, the dotted capital I and the Kelvin sign are no
        # letters of "stable" or "inf".
        from kompartment.engine.switchtimes import switch_times
        from kompartment.engine.unitcheck import parse_unit
        texts = ['m perµg', 'perµg', 'm peré', 'm perµ', 'm per2', 'm perish', 'm per_s', 'perm', 'm\u0662', 'm2',
                 'kg per s', 'm per s', 'm^\u0662', 'm-\u0661']
        for t, ref in zip(texts, engine('units', texts=texts)['units']):
            with self.subTest(unit=t):
                d = parse_unit(t)
                self.assertEqual(None if d is None else {'powers': dict(d.powers), 'scale': d.scale}, ref)
        models = []
        for entries in (['\u0661\u0662'], ['12'], ['\uff11\uff12', '30'], ['1\u0662']):
            model = example('four-compartment')
            model['simulation'] = {**model['simulation'], 'switch_times': entries}
            models.append(model)
        for model, ref in zip(models, engine('switch_times', models=models)['models']):
            with self.subTest(switch_times=model['simulation']['switch_times']):
                self.assertEqual(switch_times(model), ref)
        models = []
        for v in ('\u017ftable', 'STABLE', '\u0130nf', 'Infinity', 'inf', 'INF', '\u212afoo'):
            model = example('decay-chain')
            model['half_lives'] = {**(model.get('half_lives') or {}), 'Cs-137': v}
            models.append(model)
        for model, js in zip(models, engine('projects', models=models)['projects']):
            with self.subTest(half_life=model['half_lives']['Cs-137']):
                try:
                    p = Project(model)
                except ValidationError as e:
                    self.assertEqual(str(e), js.get('error'))
                    continue
                self.assertNotIn('error', js)
                self.assertEqual(fix(p.decay_model()), js['project']['decayModel'])

    def test_output_points_are_asked_of_the_two_shorthands_alone(self) -> None:
        # A list of series, the solver's own points and the two together carry their own times, so a
        # count left in the field from a shorthand is refused only where a grid is spread over it; where
        # those spacings fall back to the shorthand grid, one that could not be a count is the default.
        listed = [{'kind': 'linear', 'points': 5, 'from': 0, 'to': 10}]
        cases = [(spacing, count, listed if spacing == 'series' else [])
                 for spacing in ('log', 'linear', 'series', 'solver', 'both')
                 for count in (0, 1.4, 2.4, 40, 1e9, None)]
        cases += [('both', count, listed) for count in (0, 1e9)]
        for spacing, count, times in cases:
            model = example('four-compartment')
            model['simulation'] = {**model['simulation'], 'spacing': spacing, 'output_points': count,
                                   'output_times': times}
            with self.subTest(spacing=spacing, count=count, series=len(times)):
                js = engine('project', model=model)
                refused = spacing in ('log', 'linear') and not (count is not None and 2 <= count <= 100000)
                if refused:
                    with self.assertRaises(ValidationError):
                        Project(model)
                    self.assertEqual(js.get('kind'), 'ValidationError', js)
                    continue
                self.assertNotIn('error', js)
                grid = Project(model).time_grid()
                self.assertTrue(close(grid, numbers(js['project']['timeGrid']), 0))
                if spacing in ('solver', 'both') and not times:
                    usable = count is not None and 2 <= count <= 100000
                    self.assertEqual(len(grid), round(count) if usable else 250)

    def test_an_empty_chain_list_means_no_decay_chains_as_in_the_application(self) -> None:
        # `chains: []` states that there are no decay pairs; an absent list
        # would leave the default ones (Pu-241 -> Am-241 -> Np-237 ...) in force.
        model = example('decay-chain')
        model['chains'] = []
        js = engine('project', model=model)['project']
        p = Project(model)
        self.assertEqual(p.chains, [])
        self.assertEqual(fix(p.chains), js['chains'])
        self.assertEqual(fix(p.decay_model()), js['decayModel'])
        self.assertEqual(p.to_json()['chains'], [])
        s = build_system(p, jacobian=False)
        y = np.linspace(1.0, 2.0, s.nstate)
        q = engine('dydt', model=model, points=[{'t': s.start_time, 'y': y.tolist()}])['points'][0]
        self.assertTrue(close(s.dydt(s.start_time, y), numbers(q['dydt']), 1e-12))
        self.assertNotEqual(fix(p.decay_model()), fix(Project(example('decay-chain')).decay_model()))


@needs_app
class BuildParity(unittest.TestCase):
    def test_every_example_builds_the_same_system(self) -> None:
        for name in EXAMPLES:
            with self.subTest(example=name):
                model = example(name)
                js = engine('layout', model=model)
                s = build_system(Project(model), jacobian=False)
                self.assertEqual((s.nstate, s.nalg, s.nparam), (js['nstate'], js['nalg'], js['nparam']))
                self.assertEqual([(e.name, e.base, e.width, list(e.dims), e.kind) for e in s.layout.states],
                                 [(e['name'], e['base'], e['width'], e['dims'], e['kind']) for e in js['states']])
                self.assertEqual([(a.name, a.base, a.width, list(a.dims), a.kind, list(a.reads_alg))
                                  for a in s.layout.algebraic],
                                 [(a['name'], a['base'], a['width'], a['dims'], a['kind'], a['readsAlg'])
                                  for a in js['algebraic']])
                self.assertEqual(list(s.slot_class[:s.nalg]), js['slotClass'][:js['nalg']])
                self.assertTrue(close(s.P[:s.nparam], numbers(js['P'])[:js['nparam']], 0))
                y0 = s.initial_state()
                self.assertTrue(close(y0, numbers(js['y0']), 1e-14))
                X = s.evaluate_algebraic(s.start_time, y0)
                self.assertTrue(close(X[:s.nalg], numbers(js['X'])[:js['nalg']], 1e-13))

    def test_df_dy_is_generated_and_constant_where_the_applications_is(self) -> None:
        for name in EXAMPLES:
            with self.subTest(example=name):
                model = example(name)
                js = engine('jacobian', model=model)
                j = build_system(Project(model)).jacobian
                self.assertEqual(bool(j.get('available')), js['available'], j.get('reason'))
                if js['available']:
                    self.assertEqual(bool(j.get('constant')), js['constant'])
                    self.assertEqual(j['pattern'].nnz, js['nnz'])
                    self.assertEqual(len(j['groups']), js['colours'])

    def test_the_derivative_leaves_out_what_only_results_read(self) -> None:
        # As the application's builder.js does: lookup-driver's concentration
        # and dose follow the state, but only results read them, so the
        # derivative and its Jacobian leave them out and the results still
        # have them, from the pass that works everything out.
        model = example('lookup-driver')
        s = build_system(Project(model))
        b = s.builder
        self.assertEqual(sorted(a.name for a in b.algebraic if a.cls == 2), ['Conc_lake', 'Dose'])
        self.assertIsNotNone(b.derivative_blocks)
        self.assertFalse({'Conc_lake', 'Dose'} & b.derivative_blocks)
        self.assertNotIn('X[', s.source['moving_derivative'])
        rng = np.random.default_rng(3)
        j = s.jacobian
        self.assertTrue(j['available'], j.get('reason'))
        for t in (10.0, 5000.0, 15000.0):
            y = rng.uniform(0.0, 1e9, s.nstate)
            d = s.dydt(t, y).copy()
            s.evaluate_algebraic(t, y)
            self.assertTrue(np.array_equal(d, s._assemble(t, y, s.X)), t)
            J = j['pattern'].matrix(j['evaluate'](t, y)).toarray()
            for c in range(s.nstate):
                h = 1e-6 * max(1.0, abs(y[c]))
                yh = y.copy()
                yh[c] += h
                np.testing.assert_allclose(J[:, c], (s.dydt(t, yh) - d) / (yh[c] - y[c]), rtol=1e-6, atol=1e-12)
        res = run(Project(model))
        by = {o['label']: o for o in res.outputs()}
        dose = res.series(by['Dose [I-129]'])
        np.testing.assert_array_equal(dose, res.series(by['Conc_lake [I-129]']) * 1.1e-7)
        self.assertGreater(float(dose[-1]), 0.0)

    def test_a_jacobian_infinite_at_the_start_is_refused(self) -> None:
        # The application's refuseNonFinite: d/dB of k*sqrt(B)*B at an empty B.
        import kompartment as kp
        m = kp.Model.new('Root')
        m.simulation.update(end_time=10, output_points=5)
        for name, initial in (('A', '1'), ('B', '0'), ('C', '0')):
            m.add_compartment(name, initial=initial)
        m.add_parameter('k', 0.1)
        m.add_transfer('A', 'B', rate='k')
        m.add_transfer('B', 'C', rate='k*sqrt(B)')
        model = m.to_dict()
        js = engine('jacobian', model=model)
        j = build_system(Project(model)).jacobian
        self.assertFalse(js['available'])
        self.assertFalse(j['available'])
        self.assertEqual(j['reason'], js['reason'])
        self.assertEqual(j['pattern'].nnz, js['nnz'])
        self.assertEqual(len(j['groups']), js['colours'])

    def test_a_jacobian_that_reads_the_runs_start_and_end_is_the_applications(self) -> None:
        # The start and the end read with the state: their tangents once read them as 0.
        import kompartment as kp
        m = kp.Model.new('Clocks')
        m.simulation.update(start_time=5, end_time=30, output_points=6)
        m.add_compartment('A', initial='1')
        m.add_compartment('B')
        m.add_parameter('k', 0.1)
        m.add_expression('e', 'A * start_time() + A * A * end_time() / (1 + time)')
        m.add_transfer('A', 'B', rate='k * (1 + e)')
        model = m.to_dict()
        s = build_system(Project(copy.deepcopy(model)))
        j = s.jacobian
        self.assertTrue(j['available'], j.get('reason'))
        points = [{'t': 5.0, 'y': [1.0, 0.0]}, {'t': 7.0, 'y': [1.3, 0.2]}, {'t': 29.5, 'y': [0.4, 0.9]}]
        js = engine('matrix', model=model, points=points)
        for p, theirs in zip(points, js['values']):
            mine = j['evaluate'](p['t'], np.array(p['y']))
            s._clock_at = math.nan
            self.assertEqual(np.asarray(mine).tolist(), theirs)
        # d/dA of k*(1 + A*5 + A^2*30/(1 + t))*A at t = 7, A = 1.3: not k*(1 + e) alone.
        J = j['pattern'].matrix(j['evaluate'](7.0, np.array([1.3, 0.2]))).toarray()
        self.assertAlmostEqual(-J[0, 0], 0.1 * (1 + 6.5 + 1.69 * 30 / 8) + 0.13 * (5 + 2.6 * 30 / 8), places=12)

    def test_matrix_layers_as_the_application_lays_them(self) -> None:
        # Many layers from a thin first one once overflowed q**j in the
        # bracket search (a Python OverflowError where JavaScript has Infinity).
        from kompartment.engine.farfield import layer_depths
        cases = [[12.5, 20, 2000, None], [12.5, 160, 2000, 1e-5], [12.5, 200, 2000, 1e-6], [3, 400, 500, 1e-7]]
        for (pen_dep, nm, aw, first), ref in zip(cases, engine('layer_depths', cases=cases)):
            with self.subTest(layers=nm, first=first):
                d = layer_depths(pen_dep, nm, aw, first)
                self.assertEqual(d.size, nm)
                self.assertLessEqual(float(np.max(np.abs(d / np.array(ref) - 1))), 4.5e-16)

    def test_a_far_field_setting_is_checked_as_the_application_reads_it(self) -> None:
        # With `Number()`: null and blank are 0, a setting not given NaN, 0x10 16, 1_000 and inf NaN,
        # [5] 5 -- and the messages write numbers as JavaScript does.
        from kompartment.engine.farfield import (dispersion_warning, extra_cells, geometry_problem, rock_problem,
                                                 structure_problem)
        base = {'n_f': 20, 'n_m': 12, 'o_b': 4, 'n_b': '', 'pe': '10', 'pen_dep': '12.5', 'pen_dep_0': '',
                'de_m': '1e-4'}
        values = [None, '', ' ', '\xa0', '0', '1', '2', 2.5, '2.5', '0x10', '0x0c', '1_000', 'inf', 'Infinity', '-3',
                  [5], ['7'], [], [1, 2], True, False, '1e1', ' 12 ', '\ufeff4', '\x854', 'abc', {}]
        blocks = []
        for key in ('n_f', 'n_m', 'n_b', 'o_b', 'pe', 'pen_dep', 'pen_dep_0', 'de_m'):
            blocks.append({k: v for k, v in base.items() if k != key})
            blocks += [dict(base, **{key: v}) for v in values]
        blocks += [dict(base, pen_dep='1', pen_dep_0='1', n_m=5), dict(base, pen_dep='1e-5', pen_dep_0='0.5', n_m=3),
                   dict(base, pe='12.3456789', n_f=4), dict(base, pe=40, n_f=1), dict(base, pe='2.5e1', n_f=3)]
        js = engine('farfield_checks', blocks=blocks)['checks']
        for b, ref in zip(blocks, js):
            with self.subTest(block=b):
                self.assertEqual(structure_problem(b), ref['structure'])
                self.assertEqual(geometry_problem(b), ref['geometry'])
                self.assertEqual(rock_problem(b), ref['rock'])
                self.assertEqual(dispersion_warning(b), ref['dispersion'])
                if ref['structure'] is None:
                    self.assertEqual(extra_cells(b), ref['extra'])

    def test_matched_layers_and_extra_cells_as_the_application_works_them_out(self) -> None:
        # Square roots, the four operations and repeated multiplication only,
        # so the two engines lay the matched layers out to the last bit. Made-up
        # numbers: one nuclide, a chain with a fast-decaying member, a given
        # first layer, and an even split.
        from kompartment.engine.farfield import auto_extra_cells, coefficients, matched_grid
        u = {'de': 3e-5, 'rm': 4.5, 'lam': 1e-10, 'rf': 1.0}
        grids = [
            {'penDep': 12.5, 'nm': 20, 'first': None, 'aw': 2000.0, 'tw': 50.0, 'pe': 10.0, 'nucs': [u]},
            {'penDep': 5.0, 'nm': 20, 'first': None, 'aw': 400.0, 'tw': 20.0, 'pe': 30.0,
             'nucs': [u, {'de': 4e-5, 'rm': 54.0, 'lam': 0.03, 'rf': 5.0}, {'de': 1e-4, 'rm': 1.0, 'lam': 70.0}]},
            {'penDep': 12.5, 'nm': 40, 'first': 1e-4, 'aw': 2000.0, 'tw': 50.0, 'pe': 10.0, 'nucs': [u]},
            {'penDep': 0.05, 'nm': 10, 'first': None, 'aw': 2000.0, 'tw': 50.0, 'pe': 10.0, 'nucs': [u]},
            {'penDep': 12.5, 'nm': 20, 'first': 1.0, 'aw': 2000.0, 'tw': 50.0, 'pe': 10.0, 'nucs': [u]},
        ]
        extra = [[20, 10], [40, 10], [5, 10], [3, 10], [20, 'Pe'], [100, 2], [1, 10], [7, 13.5]]
        base = {'nf': 20, 'nm': 12, 'tw': 50.0, 'f': 1e5, 'aw': 2000.0, 'aperture': 1e-3, 'kd_f': 0.01, 'kd_m': 0.002,
                'de_m': 3e-5, 'eps_m': 0.004, 'rho_m': 2650.0, 'pe': 10.0, 'pen_dep': 8.0, 'pen_dep_0': None,
                'lam': 1e-5}
        rates = [dict(base, surface=sf, grid=gr) for sf in ('f', 'aw', 'aperture') for gr in ('matched', 'reference')]
        js = engine('farfield_grids', grids=grids, extra=extra, rates=rates)
        for g, ref in zip(grids, js['grids']):
            with self.subTest(grid=g):
                try:
                    mine = matched_grid(g['penDep'], g['nm'], g['first'], g['aw'], g['tw'], g['pe'], g['nucs'])
                except Exception as e:  # noqa: BLE001 - both engines refuse the same case
                    self.assertIn('error', ref, str(e))
                    continue
                self.assertEqual(list(mine['d']), ref['d'])
                self.assertEqual(list(mine['h']), ref['h'])
                self.assertEqual(mine['q'], ref['q'])
        self.assertEqual([auto_extra_cells(nf, pe) for nf, pe in extra], js['extra'])
        for s, ref in zip(rates, js['rates']):
            with self.subTest(surface=s['surface'], grid=s['grid']):
                c = coefficients(dict(s))
                for key in ('aw', 'advF', 'dF', 'fDf', 'diffFM1', 'diffM1F'):
                    self.assertTrue(close(np.array([c[key]]), np.array([ref[key]]), 4.5e-16), key)
                for key in ('diffMMF', 'diffMMB', 'd'):
                    self.assertTrue(close(np.asarray(c[key]), np.array(ref[key]), 4.5e-16), key)
                if s['grid'] == 'matched':
                    self.assertEqual(list(c['d']), ref['d'])

    def test_a_path_of_species_and_one_given_by_its_aperture_build_and_run_as_the_applications(self) -> None:
        # A made-up model: a path per chemical species (a list that is not the
        # radionuclides, so nothing decays) with the rock going on and matched
        # layers, beside a nuclide path given by its aperture on the reference
        # layers with a closed outlet.
        model = {
            'name': 'species',
            'simulation': {'start_time': 0, 'end_time': 5e4, 'output_points': 60, 'spacing': 'log',
                           'solver': 'ndf', 'rtol': 1e-8, 'abstol': 1e-18, 'time_unit': 'year'},
            'nuclides': ['Cs-135'],
            'index_lists': [{'name': 'Species', 'indices': ['A', 'B']}],
            'compartments': [{'name': 'Out', 'initial': '0', 'index_lists': ['Species']},
                             {'name': 'Well', 'initial': '0', 'index_lists': ['Radionuclides']}],
            'inflows': [{'name': 'In', 'to': 'Rock', 'rate': '1', 'index_lists': ['Species']},
                        {'name': 'In2', 'to': 'Slot', 'rate': '1', 'index_lists': ['Radionuclides']}],
            'transfers': [{'name': 'Rel', 'from': 'Rock', 'to': 'Out', 'rate': 'Rock', 'multiply_by_donor': False,
                           'index_lists': ['Species']},
                          {'name': 'Rel2', 'from': 'Slot', 'to': 'Well', 'rate': 'Slot', 'multiply_by_donor': False,
                           'index_lists': ['Radionuclides']}],
            'farfields': [
                {'name': 'Rock', 'index_lists': ['Species'], 'tw': '20', 'surface': 'aw', 'aw': '300',
                 'kd_f': '0', 'kd_m': '1e-3', 'de_m': '2e-5', 'eps_m': '0.004', 'rho_m': '2650', 'pe': '10',
                 'pen_dep': '3', 'pen_dep_0': '', 'n_f': 12, 'n_m': 10, 'o_b': 4, 'n_b': '', 'grid': 'matched',
                 'entries': [{'index': {'Species': 'B'}, 'kd_m': '0.02', 'de_m': '5e-5'}]},
                {'name': 'Slot', 'index_lists': ['Radionuclides'], 'tw': '30', 'surface': 'aperture',
                 'aperture': '2e-3', 'kd_f': '1e-3', 'kd_m': '5e-3', 'de_m': '3e-5', 'eps_m': '0.004',
                 'rho_m': '2650', 'pe': '8', 'pen_dep': '2', 'pen_dep_0': '1e-3', 'n_f': 8, 'n_m': 6, 'o_b': 1,
                 'n_b': 0, 'grid': 'reference'},
            ],
        }
        js = engine('layout', model=model)
        s = build_system(Project(model), jacobian=False)
        self.assertEqual((s.nstate, s.nalg), (js['nstate'], js['nalg']))
        self.assertEqual([(e.name, e.base, e.width, e.kind) for e in s.layout.states],
                         [(e['name'], e['base'], e['width'], e['kind']) for e in js['states']])
        self.assertEqual([a.name for a in s.layout.algebraic], [a['name'] for a in js['algebraic']])
        # 12 fracture cells and the extra ones at Pe 10 (3), 11 cells deep, per species.
        self.assertEqual(s.layout.states[2].width, 2 * 15 * 11)
        rng = np.random.default_rng(3)
        points = [{'t': t, 'y': (rng.uniform(0, 1, s.nstate) * 10 ** rng.uniform(-3, 2, s.nstate)).tolist()}
                  for t in (0.0, 10.0, 3e3)]
        jd = engine('dydt', model=model, points=points)
        for p, q in zip(points, jd['points']):
            y = np.array(p['y'])
            X = s.evaluate_algebraic(p['t'], y).copy()
            self.assertTrue(close(X[:s.nalg], numbers(q['X'])[:s.nalg], 1e-12))
            self.assertTrue(close(s.dydt(p['t'], y), numbers(q['dydt']), 1e-12))
        jr = engine('run', model=model)
        res = run(Project(model))
        self.assertEqual([o['label'] for o in res.outputs()], jr['labels'])
        for label, a, b in zip(jr['labels'], res.series_many(res.outputs()), jr['columns']):
            b = numbers(b)
            scale = np.max(np.abs(b)) if b.size else 0.0
            self.assertLess(float(np.max(np.abs(a - b)) / scale) if scale > 0 else 0.0, 1e-6, label)

    def test_a_path_whose_settings_follow_the_state_has_the_applications_exact_jacobian(self) -> None:
        # A travel time that follows a compartment, a Kd that follows another: the path's matrix
        # moves with the state, and df/dy is worked out exactly, as the application works it out
        # -- each cell's rate and the release along the setting, chained along its gradient.
        for key, equation, grid in (('tw', '50 * (1 + Vault[U-238] / 1e12)', 'reference'),
                                    ('kd_m', 'Kd_matrix * (1 + Well / (1e3 + Well))', 'matched')):
            with self.subTest(setting=key):
                model = example('farfield')
                path = model['farfields'][0]
                path[key] = equation
                path['grid'] = grid
                s = build_system(Project(copy.deepcopy(model)))
                j = s.jacobian
                self.assertTrue(j.get('available'), j.get('reason'))
                n = s.nstate
                y = np.abs(s.initial_state()) + 1 + (np.arange(n) % 5) * 0.37
                t = 3e5
                js = engine('matrix', model=model, points=[{'t': t, 'y': y.tolist()}])
                self.assertTrue(js['available'], js.get('reason'))

                def dense(col_ptr: Any, row_idx: Any, values: Any) -> np.ndarray:
                    M = np.zeros((n, n))
                    for c in range(n):
                        for q in range(col_ptr[c], col_ptr[c + 1]):
                            M[row_idx[q], c] = values[q]
                    return M
                mine = dense(j['pattern'].col_ptr, j['pattern'].row_idx, j['evaluate'](t, y))
                theirs = dense(js['colPtr'], js['rowIdx'], numbers(js['values'][0]))
                gap = np.abs(mine - theirs)
                bound = 1e-12 * np.maximum(np.abs(mine), np.abs(theirs)) + 1e-14 * float(np.max(np.abs(theirs)))
                self.assertTrue(np.all(gap <= bound), float(np.max(gap / np.maximum(bound, 1e-300))))

    def test_the_derivative_is_the_applications(self) -> None:
        for name in EXAMPLES:
            model = example(name)
            s = build_system(Project(model), jacobian=False)
            if not s.nstate:
                continue
            rng = np.random.default_rng(7)
            points = []
            for k, frac in enumerate((0.0, 0.001, 0.3, 0.9)):
                y = rng.uniform(0, 10, s.nstate) * 10 ** rng.uniform(-3, 3, s.nstate)
                points.append({'t': s.start_time + (s.end_time - s.start_time) * frac, 'y': y.tolist()})
            js = engine('dydt', model=model, points=points)
            for p, q in zip(points, js['points']):
                with self.subTest(example=name, t=p['t']):
                    y = np.array(p['y'])
                    X = s.evaluate_algebraic(p['t'], y).copy()
                    d = s.dydt(p['t'], y)
                    self.assertTrue(close(X[:s.nalg], numbers(q['X'])[:s.nalg], 1e-12))
                    self.assertTrue(close(d, numbers(q['dydt']), 1e-12))


# A solver of each kind as the mass-balance audit sees it: the budgets' rows at
# their diagonal (the NDF, `auto`, an explicit method) or whole (a Rosenbrock,
# the Julia-derived methods, DifferentialEquations.jl's switch).
BUDGET_SOLVERS = ('ndf', 'auto', 'dp45', 'ros23', 'rodas5p', 'fbdf', 'radau5', 'auto_julia')


@needs_app
class BudgetRows(unittest.TestCase):
    """The audit's rows in df/dy follow the run's solver, as the
    application's do (``DIAGONAL_BUDGET_IDS``): the pattern, the colouring
    that differences it (the budgets in a group of their own where their rows
    are at the diagonal), what ``budget_rows`` says, and the generated values,
    all the application's to the last bit."""

    def models(self) -> List[Dict[str, Any]]:
        out = []
        for name in ('decay-chain', 'biosphere', 'waste-packages', 'landscape', 'lookup-driver'):
            m = example(name)
            m['simulation']['mass_balance'] = True
            out.append(m)
        return out + [audit_model()]

    def test_the_matrix_is_the_applications(self) -> None:
        from kompartment.engine.jacobian import DIAGONAL_BUDGET_IDS
        rng = np.random.default_rng(11)
        for base in self.models():
            for solver in BUDGET_SOLVERS:
                with self.subTest(model=base['name'], solver=solver):
                    model = copy.deepcopy(base)
                    model['simulation']['solver'] = solver
                    s = build_system(Project(copy.deepcopy(model)))
                    j = s.jacobian
                    y0 = s.initial_state()
                    points = [{'t': s.start_time, 'y': y0.tolist()},
                              {'t': s.start_time + 7.5, 'y': (y0 + rng.random(y0.size) * (np.abs(y0) + 1)).tolist()}]
                    js = engine('matrix', model=model, points=points)
                    self.assertTrue(js['available'] and j['available'], js.get('reason') or j.get('reason'))
                    whole = solver not in DIAGONAL_BUDGET_IDS
                    self.assertEqual(j['budget_rows'], 'exact' if whole else 'diagonal')
                    self.assertEqual(j['budget_rows'], js['budgetRows'])
                    self.assertEqual(j['pattern'].col_ptr.tolist(), js['colPtr'])
                    self.assertEqual(j['pattern'].row_idx.tolist(), js['rowIdx'])
                    self.assertEqual([g.tolist() for g in j['groups']], js['groups'])
                    for p, theirs in zip(points, js['values']):
                        mine = j['evaluate'](p['t'], np.array(p['y']))
                        s._clock_at = math.nan
                        self.assertEqual(np.asarray(mine).tolist(), theirs)
                    budget = s.builder.budget
                    frm = budget['base']
                    to = frm + len(budget['terms']) * budget['nfam']
                    rows = j['pattern'].row_idx
                    in_budget = (rows >= frm) & (rows < to)
                    if whole:
                        # Rows that reach the states feeding them.
                        self.assertGreater(int(np.count_nonzero(in_budget)), to - frm)
                    else:
                        # The diagonal alone, and the budgets coloured apart.
                        self.assertEqual(int(np.count_nonzero(in_budget)), to - frm)
                        self.assertEqual(j['groups'][-1].tolist(), list(range(frm, to)))

    def test_a_run_with_the_audit_is_the_applications(self) -> None:
        """Runs with the audit, generated and differenced: the same steps as
        the application's, give or take a percent, and the audit's account
        within the run's tolerance of its own."""
        for base in (self.models()[0], audit_model()):
            for solver in ('ndf', 'auto', 'rodas5p', 'fbdf', 'auto_julia'):
                for numeric in (False, True):
                    with self.subTest(model=base['name'], solver=solver, numeric=numeric):
                        model = copy.deepcopy(base)
                        model['simulation']['solver'] = solver
                        if numeric:
                            model['simulation']['jacobian'] = 'numeric'
                        js = engine('run', model=model, overrides={})
                        self.assertNotIn('error', js)
                        res = run(Project(copy.deepcopy(model)), compiled=False)
                        self.assertEqual(res.jacobian.get('budgetRows'),
                                         'diagonal' if solver in ('ndf', 'auto') else 'exact')
                        # Where a last bit decides, measured and put through
                        # test_engine_julia's BitIdentity, which has them the
                        # application's runs bit for bit with V8's pow: FBDF's
                        # order on the decay chain's plateau (3301 steps against
                        # 2969 when written), and the switch from Vern7 to
                        # Rodas5P there, decided by verdicts at its threshold
                        # (495 against 483).
                        share = {'fbdf': 0.15, 'auto_julia': 0.2}.get(solver, 0.01)
                        n_js = js['stats']['nsteps']
                        self.assertLessEqual(abs(res.stats['nsteps'] - n_js), max(2, share * n_js))
                        mine, theirs = res.mass_balance(), js['mass']
                        self.assertEqual([f['name'] for f in mine['families']],
                                         [f['name'] for f in theirs['families']])


@needs_app
class RunParity(unittest.TestCase):
    def test_every_example_runs_as_the_application_runs_it(self) -> None:
        for name in EXAMPLES:
            with self.subTest(example=name):
                model = example(name)
                js = engine('run', model=model)
                res = run(Project(model))
                if res.stats.get('nsteps') is None:
                    self.assertIsNone(js['stats'].get('nsteps'))
                else:
                    self.assertTrue(steps_agree(res.stats['nsteps'], js['stats']['nsteps']),
                                    (res.stats['nsteps'], js['stats']['nsteps']))
                outs = res.outputs()
                self.assertEqual([o['label'] for o in outs], js['labels'])
                self.assertEqual([o['unit'] or '' for o in outs], js['units'])
                cols = res.series_many(outs)
                tj = numbers(js['t'])
                rtol = float(model['simulation'].get('rtol', 1e-3))
                if res.t.shape == tj.shape and close(res.t, tj, 1e-12):
                    mine, theirs = cols, [numbers(c) for c in js['columns']]
                else:
                    common = np.intersect1d(np.round(res.t, 9), np.round(tj, 9))
                    mi = np.isin(np.round(res.t, 9), common)
                    ji = np.isin(np.round(tj, 9), common)
                    mine = [c[mi] for c in cols]
                    theirs = [numbers(c)[ji] for c in js['columns']]
                for label, a, b in zip(js['labels'], mine, theirs):
                    scale = np.max(np.abs(b[np.isfinite(b)])) if np.isfinite(b).any() else 0.0
                    diff = np.abs(a - b)
                    diff = diff[np.isfinite(diff)]
                    worst = diff.max() / scale if diff.size and scale > 0 else 0.0
                    self.assertLess(worst, 10 * rtol, label)

    def in_units(self, model: Dict[str, Any]) -> Dict[str, str]:
        """What each series of a run is in, the same here and in the application."""
        js, outs = engine('run', model=model), run(Project(copy.deepcopy(model))).outputs()
        self.assertEqual([(o['label'], o['unit'] or '') for o in outs], list(zip(js['labels'], js['units'])))
        return {o['label']: o['unit'] or '' for o in outs}

    def test_a_block_without_a_unit_is_in_its_material_s_where_it_holds_an_inventory_or_hands_one_on(self) -> None:
        both, nuclide = ['Contaminants'], ['Radionuclides']
        units = self.in_units({
            'simulation': {'start_time': 0, 'end_time': 4, 'output_points': 5, 'spacing': 'linear', 'solver': 'dp45', 'time_unit': 'year'},
            'index_lists': [
                {'name': 'Contaminants', 'for_contaminants': True, 'indices': [{'name': 'C-14'}, {'name': 'Carbon', 'unit': 'kgC'}]},
                {'name': 'Radionuclides', 'for_nuclides': True, 'sub_set_of': 'Contaminants', 'indices': [{'name': 'C-14'}]},
                {'name': 'Site', 'indices': [{'name': 'x'}, {'name': 'y'}]}],
            'compartments': [{'name': 'A', 'initial': '4', 'index_lists': both}, {'name': 'B', 'initial': '2', 'index_lists': both},
                             {'name': 'Pools', 'initial': '1', 'index_lists': ['Site', *both]},
                             {'name': 'Told', 'initial': '1', 'index_lists': both, 'unit': 'Bq/m^3'},
                             {'name': 'C', 'system': 'Inner', 'initial': '1', 'index_lists': both}],
            'parameters': [{'name': 'share', 'value': 0.5, 'index_lists': nuclide},
                           {'name': 'rate', 'value': 0.5, 'index_lists': nuclide, 'unit': '1/year'}],
            'lookups': [{'name': 'Table', 'index_lists': nuclide,
                         'points': [[0, 1], [4, 2, {'kind': 'unif', 'params': {'min': 1, 'max': 3}}]]}],
            'expressions': [{'name': 'Same', 'equation': ' A ', 'index_lists': both}, {'name': 'Half', 'equation': 'A * 0.5', 'index_lists': both},
                            {'name': 'Mixed', 'equation': 'A', 'index_lists': both,
                             'entries': [{'index': {'Contaminants': 'C-14'}, 'equation': 'A * 2'}]},
                            {'name': 'Lent', 'equation': 'share', 'index_lists': nuclide},
                            {'name': 'Here', 'system': 'Inner', 'equation': 'C', 'index_lists': both}],
            'index_reductions': [{'name': 'Over', 'target': 'Pools', 'operation': 'sum', 'index_lists': both},
                                 {'name': 'Times', 'target': 'Pools', 'operation': 'product', 'index_lists': both}],
            'block_reductions': [{'name': 'Both', 'targets': ['A', 'B'], 'operation': 'sum', 'index_lists': both},
                                 {'name': 'Odd', 'targets': ['A', 'Half'], 'operation': 'sum', 'index_lists': both}],
            'min_maxes': [{'name': 'Peak', 'target': 'Same', 'operation': 'max', 'index_lists': both}],
            'running_means': [{'name': 'Mean', 'target': 'Peak', 'index_lists': both}]})
        for name in ('A', 'B', 'Inner.C', 'Same', 'Inner.Here', 'Over', 'Both', 'Peak', 'Mean'):
            self.assertEqual((units[f'{name} [C-14]'], units[f'{name} [Carbon]']), ('Bq', 'kgC'), name)
        for name in ('Half', 'Mixed', 'Times', 'Odd'):
            self.assertEqual((units[f'{name} [C-14]'], units[f'{name} [Carbon]']), ('', ''), name)
        self.assertEqual({units['share [C-14]'], units['Lent [C-14]']} | {u for label, u in units.items() if label.startswith('Table')}, {''})
        self.assertEqual((units['rate [C-14]'], units['Told [C-14]']), ('1/year', 'Bq/m^3'))

    def test_what_leaves_a_path_or_packages_is_in_the_unit_of_the_block_it_leaves(self) -> None:
        releases = {'Rock': 'farfields', 'Clay': 'farfields', 'Drums': 'waste_packages', 'Tins': 'waste_packages'}
        stated = {'Clay': 'kg/day', 'Tins': 'Bq/s'}
        model: Dict[str, Any] = {
            'simulation': {'start_time': 0, 'end_time': 1, 'output_points': 3, 'spacing': 'linear', 'time_unit': 'day'},
            'nuclides': ['Cs-137'], 'decay_unit': 'mol', 'compartments': [{'name': 'A', 'initial': '1'}],
            'farfields': [], 'waste_packages': [],
            'transfers': [{'name': f'From{name}', 'from': name, 'to': 'A', 'rate': name, 'multiply_by_donor': False} for name in releases]}
        for name, kind in releases.items():
            more = {} if kind == 'farfields' else {'packages': 10, 'inventory': '1', 'failure': 'never'}
            model[kind].append({'name': name, **more, **({'unit': stated[name]} if name in stated else {})})
        units = self.in_units(model)
        for name in releases:
            self.assertEqual(units[f'From{name} [Cs-137]'], stated.get(name, 'mol/day'), name)

    def test_a_flux_kept_to_a_part_of_the_scenarios_runs_in_that_part(self) -> None:
        cases = [('Case', 'a b c', {'for_scenarios': True}), ('Wet', 'a b', {'sub_set_of': 'Case'}),
                 ('Class', 'x y', {'mapping': {'to': 'Case', 'pairs': [{'from': o, 'to': i} for o, i in ('xa', 'yb', 'yc')]}})]
        lists = [{**more, 'name': name, 'indices': [{'name': i} for i in indices.split()]} for name, indices, more in cases]
        for over, at, left in (('Wet', 'b', {'a': 1, 'b': np.exp(-2), 'c': 1}), ('Class', 'y', {'a': 1, 'b': np.exp(-2), 'c': np.exp(-2)})):
            for scenario, share in left.items():
                model = {'simulation': {'start_time': 0, 'end_time': 10, 'output_points': 3, 'spacing': 'linear', 'solver': 'ndf',
                                        'rtol': 1e-8, 'abstol': 1e-10, 'time_unit': 'year'},
                         'scenario': scenario, 'index_lists': lists, 'compartments': [{'name': 'A', 'index_lists': ['Case'], 'initial': '100'}],
                         'transfers': [{'name': 'Loss', 'from': 'A', 'to': None, 'rate': '0', 'multiply_by_donor': True, 'index_lists': [over],
                                        'entries': [{'index': {over: at}, 'rate': '0.2'}]}]}
                with self.subTest(over=over, scenario=scenario):
                    self.in_units(model)
                    res = run(Project(model))
                    end = next(c for o, c in zip(res.outputs(), res.series_many(res.outputs())) if o['label'] == 'A')[-1]
                    self.assertAlmostEqual(end, 100 * share, 3)

    def test_two_transports_each_read_their_own_counter(self) -> None:
        # A block reads its chain's counter by its bare name, and every counter
        # in the Ecolego files has the same one. The check that keeps a counter
        # inside its chain once read the other chain's own as this one's. The
        # soil column of the application's 'two transports each read their own
        # counter', twice over.
        def column(path: str) -> Dict[str, Any]:
            return {
                'compartments': [
                    {'name': 'Begin', 'system': path, 'transport': 'begin', 'initial': 'if(Counter == 1, 10, 0)'},
                    {'name': 'End', 'system': path, 'transport': 'end', 'initial': '999'},
                ],
                'expressions': [
                    {'name': 'N', 'system': path, 'transport': 'number', 'equation': '3'},
                    {'name': 'Counter', 'system': path, 'transport': 'counter'},
                    {'name': 'Rate', 'system': path, 'equation': 'k * Counter'},
                ],
                'transfers': [
                    {'name': 'Down', 'system': path, 'from': f'{path}.Begin', 'to': f'{path}.End', 'rate': 'Rate'},
                    {'name': 'Up', 'system': path, 'from': f'{path}.End', 'to': f'{path}.Begin', 'rate': 'kb'},
                    {'name': 'Out', 'system': path, 'from': f'{path}.End', 'to': 'Sink', 'rate': 'k'},
                ],
            }
        a, b = column('Col'), column('Col2')
        model: Dict[str, Any] = {
            'simulation': {'start_time': 0, 'end_time': 30, 'output_points': 4, 'spacing': 'linear',
                           'solver': 'dp45', 'rtol': 1e-10, 'abstol': 1e-14},
            'parameters': [{'name': 'k', 'value': 0.2}, {'name': 'kb', 'value': 0.05}],
            'transports': ['Col', 'Col2'],
            'compartments': [*a['compartments'], *b['compartments'], {'name': 'Sink', 'initial': '0'}],
            'expressions': [*a['expressions'], *b['expressions']],
            'transfers': [*a['transfers'], *b['transfers']],
            'inflows': [{'name': 'Feed', 'to': 'Col.Begin', 'rate': '0.5'},
                        {'name': 'Feed2', 'to': 'Col2.Begin', 'rate': '0.5'}],
        }
        js = engine('run', model=model)
        res = run(Project(copy.deepcopy(model)))
        self.assertEqual(res.labels, js['labels'])
        by = dict(zip(res.labels, res.series_many(res.outputs())))
        for label, theirs in zip(js['labels'], js['columns']):
            self.assertTrue(close(by[label], numbers(theirs), 1e-8), label)
        for name in ('Begin', 'End'):
            self.assertTrue(close(by[f'Col2.{name}'], by[f'Col.{name}'], 1e-12), name)
        # What the check is for still holds, and is said as the application says it.
        model['expressions'].append({'name': 'Peek', 'system': 'Col2', 'equation': 'Col.Counter * 2'})
        theirs = engine('run', model=model)
        with self.assertRaises(Exception) as caught:
            run(Project(copy.deepcopy(model)))
        self.assertIn("'Col2.Peek' reads 'Col.Counter'", str(caught.exception))
        self.assertEqual(str(caught.exception), theirs.get('error'))

    def test_every_scenario_runs_as_the_application_runs_it(self) -> None:
        from kompartment.engine.atstart import run_scenarios
        model = example('scenarios')
        mine = run_scenarios(model)
        self.assertEqual(list(mine), Project(model).scenarios)
        for name, res in mine.items():
            with self.subTest(scenario=name):
                js = engine('run', model={**model, 'scenario': name})
                self.assertTrue(steps_agree(res.stats['nsteps'], js['stats']['nsteps']))
                self.assertEqual(res.labels, js['labels'])
                rtol = float(model['simulation'].get('rtol', 1e-3))
                for label, a, b in zip(js['labels'], res.series_many(res.outputs()), js['columns']):
                    b = numbers(b)
                    scale = np.max(np.abs(b)) if b.size else 0.0
                    self.assertLessEqual(np.max(np.abs(a - b)) if b.size else 0.0, 10 * rtol * scale, label)
        # The same runs over processes: the recorders' histories travel back
        # with the solution, so every series is the one run in this process.
        pooled = run_scenarios(model, workers=2)
        for name, res in pooled.items():
            for a, b in zip(res.series_many(res.outputs()), mine[name].series_many(mine[name].outputs())):
                self.assertTrue(close(a, b, 0), name)


@needs_app
class DesignParity(unittest.TestCase):
    """What each input is given in every run of a design. A tornado, a sensitivity design and an input that moves with
    another read a list of values by the size of them, whatever order it is written in; one drawn at random on its own
    is read by its places, and one read in order by the number of the realisation, so that nothing moves with it."""

    #: Every method, as small as it goes.
    METHODS = (('morris', {'trajectories': 3}), ('sobol', {'samples': 5}), ('efast', {'samples': 65}), ('rbdfast', {'samples': 25, 'harmonics': 3}),
               ('ff', {}), ('dgsm', {'samples': 4}), ('radial', {'samples': 3}), ('shapley', {'nVar': 9, 'nOuter': 2, 'nInner': 2}))

    @staticmethod
    def drawn(rng: random.Random) -> tuple:
        """A model whose inputs are lists of values, with gaps in them, and curves, in groups and in correlations with one
        another; and what is asked of it: ``(model, options)``."""
        def distribution() -> Dict[str, Any]:
            if rng.random() < 0.7:
                v = [None if rng.random() < 0.08 else rng.choice([rng.randrange(-3, 9), rng.random(), 1e-9, 2.5e6])
                     for _ in range(rng.choice([1, 2, 3, 5, 8, 20]))]
                d = {'kind': 'pg', 'values': v, 'params': {}, **rng.choice([{}, {'inorder': True}, {'inorder': False}, {'inorder': False}])}
                if rng.random() < 0.3:
                    d['pos'] = rng.randrange(4)
            else:
                d = {'kind': 'unif', 'params': {'min': rng.randrange(3), 'max': rng.randrange(3, 9)}}
            if rng.random() < 0.4:
                d['group'] = rng.choice(['G', 'G', ' G ', 'H'])
            return d

        names = 'abcdef'[:rng.randrange(2, 7)]
        parameters = []
        for name in names:
            p = {'name': name, 'value': 1, 'index_lists': []}
            if rng.random() < 0.9:
                p['pdf'] = distribution()
            if rng.random() < 0.3:
                p.update(index_lists=['L'], entries=[{'index': {'L': i}, 'value': 2, 'pdf': distribution()} for i in 'ij'])
            parameters.append(p)
        slots = [f"{p['name']}[{i}]" if p['index_lists'] else p['name'] for p in parameters for i in ('ij' if p['index_lists'] else 'i')]
        pairs = [{'a': rng.choice(slots), 'b': rng.choice(slots), 'r': rng.choice([0.9, 0.5, -0.7, 1, -1])} for _ in range(rng.randrange(4))]
        pairs += [{'group': rng.choice(names), 'r': 0.8}] if rng.random() < 0.3 else []
        model = {'name': 'Lists', 'simulation': {'start_time': 0, 'end_time': 1, 'output_points': 2, 'correlations': pairs},
                 'index_lists': [{'name': 'L', 'indices': ['i', 'j']}], 'parameters': parameters,
                 'compartments': [{'name': 'Box', 'initial': '1', 'index_lists': []}]}

        def asked(**more: Any) -> Dict[str, Any]:
            return {'seed': rng.randrange(1, 99), **({'varied': rng.sample(slots, rng.randrange(1, len(slots) + 1))}
                                                     if rng.random() < 0.3 else {}), **more}
        return model, [asked(iterations=rng.choice([1, 2, 7, 12]), latin=rng.random() < 0.6), asked(iterations=20, latin=True),
                       asked(tornado=rng.choice([True, {'low': 0, 'high': 1}, {'low': 0.25, 'high': 0.5}, {'low': 0.1}])),
                       *(asked(gsa={'method': m, 'options': options}) for m, options in rng.sample(DesignParity.METHODS, 2))]

    @staticmethod
    def design(model: Dict[str, Any], options: Dict[str, Any]) -> Dict[str, Any]:
        """The package's own, in the shape the application's comes in."""
        project = Project(copy.deepcopy(model))
        try:
            d = design_for(project, build_system(project), **options)
        except ValueError as e:
            return {'error': str(e)}
        kind = 'tornado' if d.stats.get('tornado') else f"gsa {d.stats['gsa']['method']}" if d.stats.get('gsa') else 'sample'
        return {'kind': kind, 'iterations': d.iterations, 'names': d.names, 'stats': d.stats,
                'values': [[d.value_for(k, i) for i in range(d.iterations)] for k in range(len(d.plan))]}

    @staticmethod
    def unlike(mine: Dict[str, Any], theirs: Dict[str, Any]) -> List[str]:
        """Where the two differ, past the last bits of a point of a design that is drawn through a sine."""
        def same(a: Any, b: Any) -> bool:
            if isinstance(a, dict) and isinstance(b, dict):
                return a.keys() == b.keys() and all(same(a[k], b[k]) for k in a)
            if isinstance(a, list) and isinstance(b, list):
                return len(a) == len(b) and all(map(same, a, b))
            return a == b or (isinstance(a, float) and isinstance(b, (int, float)) and math.isclose(a, b, rel_tol=1e-11))
        a, b = fix(mine), fix(theirs)
        return [f'{key}: {str(a.get(key))[:300]} for {str(b.get(key))[:300]}' for key in {**a, **b} if not same(a.get(key), b.get(key))]

    def test_designs_drawn_at_random(self) -> None:
        # KOMPARTMENT_DESIGN_FUZZ: over how many models, five designs of each.
        rng = random.Random(20261227)
        cases = [self.drawn(rng) for _ in range(int(os.environ.get('KOMPARTMENT_DESIGN_FUZZ', '80')))]
        kinds, said = set(), ''
        for (model, asked), theirs in zip(cases, engine('designs', cases=[{'model': m, 'opts': o} for m, o in cases])['cases']):
            for options, want in zip(asked, theirs):
                kinds.add(want.get('kind') or want['error'])
                said += ' '.join((want.get('stats') or {}).get('correlationProblems') or [])
                self.assertEqual(self.unlike(self.design(model, options), want), [], (options, model))
        self.assertLessEqual({'sample', 'tornado', *(f'gsa {m}' for m, _ in self.METHODS)}, kinds)
        for words in ('and the rest of the group G: ', 'is a list of values read in order', 'is in a correlation group'):
            self.assertIn(words, said)


class ListsReadBySize(unittest.TestCase):
    """What a list of values gives a design, by hand."""

    @staticmethod
    def design(pdfs: Dict[str, Dict[str, Any]], correlations: Any = (), **options: Any) -> Any:
        project = Project({'name': 'Lists', 'index_lists': [], 'compartments': [{'name': 'Box', 'initial': '1'}],
                           'simulation': {'start_time': 0, 'end_time': 1, 'correlations': list(correlations)},
                           'parameters': [{'name': n, 'value': 5, 'pdf': {'kind': 'pg', 'params': {}, **pdf}} for n, pdf in pdfs.items()]})
        d = design_for(project, build_system(project), **options)
        return [[d.value_for(k, i) for i in range(d.iterations)] for k in range(len(d.plan))], d.stats.get('correlationProblems')

    def test_a_tornado_swings_between_values_by_their_size(self) -> None:
        # Whichever order they are written in, a gap being none of them; the first run is the model's own.
        for order in ({'inorder': True, 'pos': 2}, {'inorder': False}, {}):
            pdf = {'values': [40, 10, None, 30, 20], **order}
            for low, high, ends in ((0.05, 0.95, [10, 40]), (0.25, 0.75, [10, 30]), (0.26, 0.76, [20, 40]), (0, 1, [10, 40])):
                (got,), _ = self.design({'K': pdf}, tornado={'low': low, 'high': high})
                self.assertEqual(got, [5, *ends], (order, low, high))

    def test_what_moves_together_goes_by_size_and_what_does_not_by_place(self) -> None:
        up, down = {'values': [1, 2, 3, 4], 'inorder': False}, {'values': [40, 30, 20, 10], 'inorder': False}
        (a, b), _ = self.design({'a': up, 'b': down}, seed=3, iterations=4)
        self.assertEqual((sorted(a), sorted(b)), ([1, 2, 3, 4], [10, 20, 30, 40]))  # each once: one in each quarter
        (a, b), said = self.design({'a': {**up, 'group': 'G'}, 'b': {**down, 'group': 'G'}}, seed=3, iterations=4)
        self.assertEqual(([10 * v for v in a], said), (b, []))
        (a, b), said = self.design({'a': up, 'b': down}, [{'a': 'a', 'b': 'b', 'r': 1}], seed=3, iterations=4)
        self.assertEqual(([10 * v for v in a], said), (b, []))

    def test_nothing_is_made_to_move_with_a_list_read_in_order(self) -> None:
        listed, free = {'values': [3, 1, 2]}, {'values': [40, 30, 20, 10], 'inorder': False}
        for correlations, group, words in (
                ([{'a': 'free', 'b': 'K', 'r': 0.9}], {}, ['K and free: K is a list of values read in order, which already fixes its '
                                                           'sample. The correlation was ignored.']),
                ([], {'group': 'G'}, ['K and the rest of the group G: K is a list of values read in order, which already fixes its '
                                      'sample. The correlation was ignored.'])):
            (k, other), said = self.design({'K': {**listed, **group}, 'free': {**free, **group}}, correlations, seed=3, iterations=5)
            self.assertEqual((k, said), ([3, 1, 2, 3, 1], words))
            self.assertLessEqual(set(other), {10, 20, 30, 40})
        # A group of nothing but such lists goes together as it is.
        both, said = self.design({'K': {**listed, 'group': 'G'}, 'L': {'values': [6, 4, 5], 'group': 'G'}}, iterations=3)
        self.assertEqual((both, said), ([[3, 1, 2], [6, 4, 5]], []))

    @needs_app
    def test_a_model_with_nothing_to_vary_is_told_where_to_give_it_something(self) -> None:
        # With an event that draws its occurrences there is something for a sample, and nothing for a tornado or a
        # sensitivity design. The words are the application's own.
        options = [{'iterations': 5}, {'tornado': {'low': 0.05, 'high': 0.95}}, {'gsa': {'method': 'morris'}}]
        drawn = {'name': 'Quake', 'timing': 'poisson', 'rate': '0.1', 'sampled': True,
                 'actions': [{'kind': 'move', 'from': 'Box', 'to': None, 'fraction': '1'}]}
        cases = [{'model': {'name': 'Still', 'index_lists': [], 'compartments': [{'name': 'Box', 'initial': '1'}], 'events': events,
                            'simulation': {'start_time': 0, 'end_time': 1}, 'parameters': [{'name': 'k', 'value': 5}]},
                  'opts': options} for events in ([], [drawn])]
        said = []
        for case, theirs in zip(cases, engine('designs', cases=cases)['cases']):
            for o, js in zip(options, theirs):
                project = Project(copy.deepcopy(case['model']))
                try:
                    design_for(project, build_system(project), **o)
                    said.append(None)
                except ValueError as e:
                    said.append(str(e))
                self.assertEqual(said[-1], js.get('error'), o)
        self.assertEqual(said[:4], ['No parameter in this model has a distribution, so every realisation would be the same run. Give a '
                                    'parameter one first, in its settings or on the Inputs tab — or add a disruptive event that draws '
                                    'its occurrences.'] * 3 + [None])
        self.assertTrue(all('they need a probabilistic run' in words for words in said[4:]), said[4:])


@needs_app
class NumbersWrittenAsText(unittest.TestCase):
    """A block's value written as text is read as the application reads it -- by JavaScript's
    ``Number()`` -- by every reader the engine has for one, and not as Python's ``float()``
    would: no underscore between digits, no ``inf`` nor any case of Infinity but its own, ASCII
    digits only; blank is 0, and ``0x10`` 16."""

    WANT = {' 1 ': 1.0, '1e0': 1.0, '0x10': 16.0, '0o17': 15.0, '0b101': 5.0, '': 0.0, '1.': 1.0, '.5': 0.5,
            'Infinity': math.inf, '+Infinity': math.inf, '-Infinity': -math.inf, '1e400': math.inf,
            '1_0e-1': math.nan, '1_000': math.nan, 'inf': math.nan, 'infinity': math.nan, 'INFINITY': math.nan,
            'nan': math.nan, '-0x10': math.nan, '\u0661': math.nan, '1e': math.nan, 'abc': math.nan}

    def test_every_reader_reads_text_as_number_does(self) -> None:
        from kompartment import model
        from kompartment.engine import builder, lookup, project, switchtimes, timeseries
        readers = (project.js_number, builder._js_number, switchtimes._number, lookup._number,
                   timeseries._number, model._js_number)
        for text, want in self.WANT.items():
            for read in readers:
                with self.subTest(text=text, reader=f'{read.__module__}.{read.__name__}'):
                    got = read(text)
                    self.assertTrue(got == want or (math.isnan(got) and math.isnan(want)), got)

    def test_a_transport_s_length_from_text_as_the_application_works_it_out(self) -> None:
        # The cases of run.js's "what a transport refuses, and why".
        def column(value: Any, equation: str) -> Dict[str, Any]:
            return {'name': 'col', 'simulation': {'start_time': 0, 'end_time': 10, 'output_points': 5},
                    'parameters': [{'name': 'k', 'value': 0.2}, {'name': 'p', 'value': value}],
                    'transports': ['Col'],
                    'compartments': [
                        {'name': 'Begin', 'system': 'Col', 'transport': 'begin', 'initial': '1'},
                        {'name': 'End', 'system': 'Col', 'transport': 'end', 'initial': '0'}],
                    'expressions': [{'name': 'N', 'system': 'Col', 'transport': 'number', 'equation': equation}],
                    'transfers': [{'name': 'Down', 'system': 'Col', 'from': 'Col.Begin', 'to': 'Col.End',
                                   'rate': 'k'}]}
        self.assertEqual(build_system(Project(column(' 0x2 ', 'p + 1'))).nstate, 3)
        self.assertEqual(build_system(Project(column('2e0', 'p'))).nstate, 2)
        for value in ('1_0e-1', 'infinity', 'inf', None):
            with self.subTest(value=value):
                with self.assertRaisesRegex(Exception, 'cannot be worked out before the run starts'):
                    build_system(Project(column(value, 'p + 1')))


#: A model with something of every kind in it, for `spoilt` to put odd values into.
WHOLE: Dict[str, Any] = {
    'name': 'Whole', 'nuclides': ['Cs-137', 'Ra-226', 'Rn-222'], 'half_lives': {'Ra-226': 1600, 'Rn-222': 0.01},
    'chains': [['Ra-226', 'Rn-222', 1]], 'decay_unit': 'Bq', 'scenario': 'cold', 'systems': ['Empty', 'Sub'],
    'disabled_systems': [], 'transports': [],
    'simulation': {'start_time': 0, 'end_time': 10, 'output_points': 5, 'spacing': 'linear', 'rtol': 1e-3, 'abstol': 1e-6,
                   'time_unit': 'year', 'solver': 'ndf',
                   'output_times': [{'kind': 'linear', 'points': 4, 'from': 0, 'to': 5}, {'times': [1, 2]}]},
    'index_lists': [
        {'name': 'Site', 'indices': ['x', 'y', {'name': 'z', 'enabled': True}]},
        {'name': 'Part', 'sub_set_of': 'Site', 'indices': [{'name': 'x', 'enabled': True}]},
        {'name': 'Region', 'mapping': {'to': 'Site', 'pairs': [{'from': 'n', 'to': 'x'}, {'from': 's', 'to': 'y'},
                                                               {'from': 'n', 'to': 'z'}]},
         'indices': [{'name': 'n', 'enabled': True}, {'name': 's', 'enabled': True}]},
        {'name': 'Climate', 'for_scenarios': True, 'indices': [{'name': 'warm', 'enabled': True},
                                                               {'name': 'cold', 'enabled': True}]}],
    'parameters': [{'name': 'k', 'value': 1, 'index_lists': ['Site'], 'entries': [{'index': {'Site': 'x'}, 'value': 2}]},
                   {'name': 'p', 'value': 2, 'index_lists': []},
                   {'name': 'v', 'value': 2, 'values_by_nuclide': {'Cs-137': 3}}],
    'compartments': [{'name': 'A', 'initial': '1', 'entries': [{'index': 'Cs-137', 'initial': '2', 'abstol': 1e-4}]},
                     {'name': 'B', 'initial': {'Cs-137': '1'}, 'system': 'Sub'},
                     {'name': 'S', 'initial': '1', 'index_lists': ['Site'], 'dydt': '0',
                      'entries': [{'index': ['x'], 'initial': '3'}]}],
    'expressions': [{'name': 'E', 'equation': 'p * 2', 'index_lists': []}],
    'transfers': [{'name': 'T', 'from': 'A', 'to': 'Sub.B', 'rate': '1'}, {'name': 'Out', 'from': 'Sub.B', 'rate': '2'},
                  {'name': 'Rel', 'from': 'Path', 'to': 'A', 'multiply_by_donor': False, 'rate': 'Path'}],
    'inflows': [{'name': 'In', 'to': 'A', 'rate': '1'}],
    'lookups': [{'name': 'L', 'points': [[0, 1], [1, 2]], 'interpolation': 'linear', 'index_lists': [], 'argument': 'a'}],
    'index_reductions': [{'name': 'R', 'target': 'S', 'operation': 'percentile', 'percentile': 50, 'index_lists': []}],
    'block_reductions': [{'name': 'Sum', 'targets': ['p', 'E'], 'operation': 'sum', 'index_lists': []}],
    'functions': [{'name': 'f', 'parameters': ['a', 'b'], 'equation': 'a + b'}],
    'min_maxes': [{'name': 'M', 'target': 'p', 'operation': 'max', 'index_lists': []}],
    'running_means': [{'name': 'Mean', 'target': 'p', 'index_lists': []}],
    'snapshots': [{'name': 'Snap', 'target': 'p', 'trigger': 'Tr', 'index_lists': []}],
    'delays': [{'name': 'D', 'target': 'p', 'delay': '1', 'index_lists': []}],
    'triggers': [{'name': 'Tr', 'first': 'time', 'second': '5', 'direction': 'rising', 'index_lists': [], 'entries': []}],
    'farfields': [{'name': 'Path', 'n_f': 3, 'n_m': 3, 'entries': [{'index': 'Cs-137', 'kd_f': '1'}]}],
    'waste_packages': [{'name': 'W', 'failure': 'uniform', 'fail_from': '1', 'fail_to': '2', 'packages': 3,
                        'inventory': '5', 'entries': [{'index': {'Radionuclides': 'Cs-137'}, 'irf': '0.1'}]}],
    'events': [{'name': 'Ev', 'timing': 'at', 'at': '3', 'actions': [
        {'kind': 'move', 'from': 'A', 'to': 'Sub.B', 'fraction': '0.5'}, {'kind': 'fail', 'block': 'W'}]}],
}
#: What a file may hold where something else belongs.
ODD = [None, False, True, 0, 1, 7, -2.5, 1e21, 1e-7, '', ' ', 'x', 'a b', 'null', '1bad', 'A.B', '.x', 'x..y', '__proto__',
       'time', 'é', 'q\n<r>', [], ['x'], [None], [1, 'a'], {}, {'a': 1}, {'name': None}, {'name': 5}, {'name': 'Zed'}]


def spoilt(rng: random.Random) -> Dict[str, Any]:
    """The model of every kind with something else in one place of it, or in two, or with nothing there."""
    def places(v: Any, path: tuple = ()) -> List[tuple]:
        inside = v.items() if isinstance(v, dict) else enumerate(v) if isinstance(v, list) else ()
        return [path] * bool(path) + [p for k, x in inside for p in places(x, (*path, k))]

    model = copy.deepcopy(WHOLE)
    if rng.random() < 0.5:  # what is said of paths, packages and events comes before what is said of others
        for key in ('farfields', 'waste_packages', 'events'):
            del model[key]
        del model['transfers'][-1]
    for _ in range(rng.choice((1, 1, 1, 2))):
        path = rng.choice(places(model))
        at = model
        for k in path[:-1]:
            at = at[k]
        value = rng.choice([*ODD, ...])
        if value is ...:
            del at[path[-1]]
        else:
            at[path[-1]] = copy.deepcopy(value)
    return model


@needs_app
class RefusalParity(unittest.TestCase):
    def said(self, model: Dict[str, Any]) -> Any:
        """What is said of a model as it is read or as its system is built; None where nothing is."""
        try:
            build_system(Project(copy.deepcopy(model)), jacobian=False)
        except (ValidationError, BuildError) as e:
            return str(e)
        return None

    def test_a_malformed_file_is_refused_in_the_application_s_words(self) -> None:
        # KOMPARTMENT_MALFORMED_FUZZ: how many of them. Names that are numbers, lists or nothing at all, words that are
        # none of those there are, a list where a text belongs: what is wrong is told by the application's sentence,
        # with what the file holds written as JavaScript writes it. Where the application itself breaks off on a file,
        # there is no sentence to hold this one to.
        rng = random.Random(20261227)
        models = [spoilt(rng) for _ in range(int(os.environ.get('KOMPARTMENT_MALFORMED_FUZZ', '500')))]
        # An unknown half-life is told by the nuclide's name, which may be a number or none.
        for name in (7, None, False, ['x'], 'Zz-9'):
            models.append({**copy.deepcopy(WHOLE), 'nuclides': ['Cs-137', name]})
        compared = 0
        for model, js in zip(models, engine('projects', models=models)['projects']):
            if js.get('kind', 'ValidationError') != 'ValidationError':
                continue
            compared += 1
            where = {k: v for k, v in model.items() if v != WHOLE.get(k)}
            with self.subTest(in_place_of_the_whole_one_s=where, without=sorted(set(WHOLE) - set(model))):
                self.assertEqual(self.said(model), js.get('error', js.get('built')))
        self.assertGreater(compared, 0.8 * len(models))

    def test_what_an_equation_cannot_read_is_told_in_the_application_s_words(self) -> None:
        def model(*expressions: Dict[str, Any], **more: Any) -> Dict[str, Any]:
            return {'name': 'Read', 'simulation': WHOLE['simulation'], 'index_lists': WHOLE['index_lists'],
                    'compartments': [{'name': 'A', 'initial': '1', 'index_lists': []}],
                    'expressions': [{'name': 'q', 'equation': '1', 'index_lists': ['Site'], 'enabled': False},
                                    *({'name': 'E', 'index_lists': [], **e} for e in expressions)], **more}

        off = ("'q' is disabled, so it has no value for this equation to read. Enable 'q', or disable this block as well.")
        cases = [
            (model({'equation': 'q[Site=x]'}), f'E: {off}'),
            (model(index_reductions=[{'name': 'R', 'target': 'q', 'operation': 'sum', 'index_lists': []}]), f'R: {off}'),
            (model(block_reductions=[{'name': 'Sum', 'targets': ['A', 'q'], 'operation': 'sum', 'index_lists': ['Site']}]),
             f'Sum: {off}'),
            (model(min_maxes=[{'name': 'M', 'target': 'q', 'operation': 'max', 'index_lists': ['Site']}]), None),
            (model({'equation': 'nosuch(1)'}), None), (model({'equation': 'A(1)'}), None),
            (model({'equation': '1', 'index_lists': ['Site', 'Region']}), None),
            (model({'equation': '1', 'index_lists': ['Site', 'Part']}), None),
        ]
        # An amount to begin with, and what an event acts on: off is another thing than nowhere.
        dark = {'name': 'Dark', 'initial': '1', 'index_lists': [], 'enabled': False}
        tins = {'name': 'Tins', 'index_lists': [], 'packages': 10, 'inventory': '1', 'failure': 'never', 'enabled': False}
        lit = {'name': 'A', 'initial': '1', 'index_lists': []}
        for q, why in (('q', off), ('nowhere', None), ('A', None)):
            cases.append((model(compartments=[lit, {'name': 'B', 'initial': q, 'index_lists': ['Site']}]), why and f'B: {why}'))
        for action, why in (({'kind': 'move', 'from': 'A', 'to': 'Dark'}, 'nothing can be moved into it'),
                            ({'kind': 'move', 'from': 'Dark', 'to': 'A'}, 'there is nothing to move out of it'),
                            ({'kind': 'fail', 'block': 'Tins'}, 'it has no packages to fail'),
                            ({'kind': 'move', 'from': 'A', 'to': 'Nowhere'}, None), ({'kind': 'fail', 'block': 'A'}, None)):
            name = 'Tins' if action['kind'] == 'fail' else 'Dark'
            cases.append((model(compartments=[lit, dark], waste_packages=[tins],
                                events=[{'name': 'V', 'timing': 'at', 'at': '2', 'actions': [{**action, 'fraction': '1'}]}]),
                          why and f"V: '{name}' is disabled, so {why}. Enable '{name}', or disable this block as well."))
        for (raw, words), js in zip(cases, engine('projects', models=[raw for raw, _ in cases])['projects']):
            with self.subTest(js.get('error', js.get('built'))):
                self.assertIsNotNone(js.get('error', js.get('built')))
                self.assertEqual(self.said(raw), js.get('error', js.get('built')))
                if words:
                    self.assertEqual(self.said(raw), words)
        # A function that is none of those there are is named, and not where to look for it.
        self.assertNotIn('Functions', self.said(cases[4][0]))
        self.assertIn('at two different granularities. Pick one.', self.said(cases[6][0]))

    def test_what_a_flux_may_run_between_is_said_in_the_application_s_words(self) -> None:
        # Two of every block that holds an inventory, the world outside, and each of them at either end.
        names = {'A': 'compartments', 'B': 'compartments', 'Rock': 'farfields', 'Clay': 'farfields',
                 'Drums': 'waste_packages', 'Tins': 'waste_packages'}
        more = {'compartments': {'initial': '1'}, 'farfields': {}, 'waste_packages': {'packages': 10, 'inventory': '1', 'failure': 'never'}}
        base: Dict[str, Any] = {'simulation': {'start_time': 0, 'end_time': 1}, 'nuclides': ['Cs-137'],
                                **{kind: [{'name': n, **more[kind]} for n, k in names.items() if k == kind] for kind in more}}
        cases = []
        for source in (None, *names):
            for target in (None, *names):
                # The way it has to be written, and the way it must not be: a release takes no donor.
                for by_donor in (False, True):
                    cases.append((f'{source} -> {target}, {by_donor}', {**base, 'transfers': [
                        {'name': 'T', 'from': source, 'to': target, 'rate': '1', 'multiply_by_donor': by_donor}]}))
        for target in names:
            cases.append((f'a source into {target}', {**base, 'inflows': [{'name': 'In', 'to': target, 'rate': '1'}]}))
        answers = engine('projects', models=[raw for _, raw in cases])['projects']
        refused = {}
        for (label, raw), js in zip(cases, answers):
            with self.subTest(label):
                try:
                    Project(copy.deepcopy(raw))
                except ValidationError as e:
                    refused[label] = str(e)
                self.assertEqual(refused.get(label), js.get('error'))
        self.assertEqual(refused['A -> Drums, True'],
                         "T: 'Drums' is a set of waste packages: nothing flows into them, their release comes out.")
        self.assertEqual(refused['a source into Tins'],
                         "In: 'Tins' is a set of waste packages: nothing flows into them, their release comes out.")
        self.assertEqual(refused['Drums -> Rock, False'],
                         'T: A release from Drums cannot be delivered straight into Rock: give it a compartment in between.')
        self.assertIn('the flux out of the packages themselves.', refused['Tins -> A, True'])
        self.assertNotIn('A -> Rock, True', refused)
        self.assertNotIn('Rock -> A, False', refused)
        self.assertNotIn('a source into Clay', refused)

    def test_what_cannot_be_is_refused_as_the_application_refuses_it(self) -> None:
        # As the model is loaded: an order that is not a whole number, and a
        # sorption on the fracture coating written as a number below zero --
        # the block's own or an entry's.
        bio, path = example('biosphere'), example('farfield')
        cases = []
        for key, value in (('max_order', 2.5), ('min_order', '1.5'), ('max_order', 9), ('max_steps', 1000.5),
                           ('max_jac_age', 2.5), ('below_tol_run', '0.5')):
            raw = copy.deepcopy(bio)
            raw['simulation'][key] = value
            cases.append((f'{key} {value}', raw))
        for key, value in (('kd_f', '-0.1'), ('kd_m', '-1e-3'), ('de_m', -1e-5), ('eps_m', '-1e-4'),
                           ('rho_m', '-2700')):
            raw = copy.deepcopy(path)
            raw['farfields'][0][key] = value
            cases.append((key, raw))
        raw = copy.deepcopy(path)
        raw['farfields'][0]['entries'] = [{'index': {'Radionuclides': 'U-238'}, 'kd_f': -2}]
        cases.append(('kd_f at an index', raw))
        # A point of a table with one of its numbers missing, however that is written.
        for point in ([5], [5, None], [5, ''], [None, 2], [' ', 2], None, {'x': 5}, [5, 'x']):
            raw = copy.deepcopy(bio)
            raw.setdefault('lookups', []).append({'name': 'Gap', 'index_lists': [], 'points': [[0, 1], point]})
            cases.append((f'point {point}', raw))
        # What is one of a list, and nothing at all or a word that is none of them; and a source that goes nowhere.
        for key in ('time_unit', 'spacing', 'error_norm', 'matrix'):
            for value in ('nosuch', None):
                raw = copy.deepcopy(bio)
                raw['simulation'][key] = value
                if value is not None or key in ('time_unit', 'spacing'):
                    cases.append((f'{key} {value}', raw))
        for to in ('Nowhere', None):
            raw = copy.deepcopy(bio)
            raw.setdefault('inflows', []).append({'name': 'In', 'index_lists': [], 'to': to, 'rate': '1'})
            cases.append((f'source into {to}', raw))
        for label, raw in cases:
            with self.subTest(label):
                theirs = engine('project', model=raw)
                with self.assertRaises(ValidationError) as caught:
                    Project(copy.deepcopy(raw))
                self.assertEqual((str(caught.exception), 'ValidationError'), (theirs.get('error'), theirs.get('kind')))
        # And as a run works an equation out below zero, however little --
        # on either layout, and on the Python path and the compiled one.
        for grid, key in (('matched', 'kd_f'), ('reference', 'kd_f'), ('matched', 'de_m'), ('reference', 'eps_m')):
            raw = copy.deepcopy(path)
            raw['farfields'][0].update({key: '-1e-6 * rampUp(time, 0, 1)', 'grid': grid})
            raw['simulation']['end_time'] = 2e4
            theirs = engine('run', model=raw)
            for compiled in (False, 'auto'):
                with self.subTest(grid=grid, key=key, compiled=compiled):
                    with self.assertRaises(Exception) as caught:
                        run(Project(copy.deepcopy(raw)), compiled=compiled)
                    self.assertEqual((str(caught.exception), type(caught.exception).__name__),
                                     (theirs.get('error'), theirs.get('kind')))


@needs_app
class AtStartParity(unittest.TestCase):
    def test_values_at_the_start_are_the_applications(self) -> None:
        from kompartment.engine.atstart import values_at_start
        for name in EXAMPLES:
            with self.subTest(example=name):
                model = example(name)
                p = Project(model)
                names = [b['name'] for c in BLOCK_COLLECTIONS for b in p.blocks[c]] + ['No such block']
                js = engine('atstart', model=model, names=names)
                v = values_at_start(p)
                self.assertEqual(v.size, js['size'])
                for n in names:
                    a, b = v.of(n), js['of'][n]
                    if b is None:
                        self.assertIsNone(a, n)
                        continue
                    self.assertEqual((a['kind'], a['dims']), (b['kind'], b['dims']), n)
                    self.assertEqual(list(a['fields']), list(b['fields']), n)
                    pairs = [(a['own'], b['own'])] + [(a['fields'][k], b['fields'][k]) for k in b['fields']]
                    for mine, theirs in pairs:
                        if theirs is None:
                            self.assertIsNone(mine, n)
                            continue
                        self.assertEqual([(r['index'], r['label'], r['unit']) for r in mine],
                                         [(r['index'], r['label'], r['unit']) for r in theirs], n)
                        self.assertTrue(close([r['value'] for r in mine], numbers([r['value'] for r in theirs]),
                                              1e-13), n)


if __name__ == '__main__':
    unittest.main()


class MaterialUnits(unittest.TestCase):
    """``material_reader`` reads the index lists once for many names; it must
    answer what ``material_unit`` answers for each, and ``dimension_unit``
    what it answered when it asked ``material_unit`` name by name."""

    @staticmethod
    def dimension_unit_one_by_one(p: Project, list_name: str) -> str:
        lists = p.index_lists
        lst = next((l for l in lists if l.get('name') == list_name), None)  # noqa: E741
        if lst is None:
            return '' if any(l.get('for_contaminants') or l.get('for_nuclides') for l in lists) else (  # noqa: E741
                'mol' if p.decay_unit == 'mol' else 'Bq')
        one = None
        for i in lst.get('indices') or []:
            if i.get('enabled') is False:
                continue
            u = p.material_unit(i.get('name'))
            if not u:
                return ''
            if one is None:
                one = u
            elif one != u:
                return ''
        return one or ''

    def projects(self) -> List[Project]:
        out = [Project(example(name)) for name in EXAMPLES]
        # The landscape's catalogue with units of its own stated (one with spaces
        # about it, one empty), and a list of nuclides of its own; and in mol.
        raw = example('landscape')
        catalogue = raw['index_lists'][0]
        units = {'I-129': ' kg ', 'Tc-99': '', 'Ra-226': 'm3'}
        for i in catalogue['indices']:
            if i['name'] in units:
                i['unit'] = units[i['name']]
        raw['index_lists'].append({'name': 'Nuclides', 'for_nuclides': True,
                                   'indices': [{'name': 'I-129'}, {'name': 'Pb-210'}]})
        out.append(Project(copy.deepcopy(raw)))
        raw['decay_unit'] = 'mol'
        out.append(Project(copy.deepcopy(raw)))
        # No list of contaminants or nuclides at all: the project's own nuclides.
        raw = example('decay-chain')
        out.append(Project(raw))
        return out

    def test_read_once_as_one_at_a_time(self) -> None:
        names = ['Water', 'Ore', 'I-129', 'Tc-99', 'Ra-226', 'Pb-210', 'Cs-137', 'Lake', 'nothing', '', None]
        for p in self.projects():
            read = p.material_reader()
            with self.subTest(project=p.name):
                for n in names + list(p.material_names) + list(p.nuclides):
                    self.assertEqual(read(n), p.material_unit(n), n)
                self.assertEqual(p.material_units(p.material_names),
                                 {n: p.material_unit(n) for n in p.material_names})
                for lst in [l.get('name') for l in p.index_lists] + ['no such list']:  # noqa: E741
                    self.assertEqual(p.dimension_unit(lst), self.dimension_unit_one_by_one(p, lst), lst)
