"""Split into parts: the plan against the application's, and split runs against whole ones.

* The partition of every bundled example, and of made-up models, is the
  application's (``partitionOf``), and so are the jobs, the names every state
  is filed back by, the plan (``planSplit``) -- whether its parts are solved
  apart included -- and every refusal's words -- the automatic choice with
  the application's constants put in, since this engine's are its own.
* A split run agrees with the whole model's to within the tolerance, every
  series. Its parts are packed into one bin per process and each bin is
  built once, as the application does; a bin is the same run, filed back as
  it came, in whichever process takes it. Once a run of the model has been
  timed, auto solves each part apart, and each is its own model solved
  alone, to the bit.
* What a split measured is weighed against a whole solve estimated from its
  bins, and the series after a compiled split are worked out on the whole
  model compiled, to the Python passes' last bit.
* Where this engine does what the application does not -- a SciPy solver
  split, the histories of a min/max and a running mean carried back, a
  min/max that reads more than one part refused -- it is tested here too.
* The processes a run is split over are the next run's too where they are kept,
  and end with their run where they are not: finished, stopped, interrupted, or
  its own process gone.

Set ``KOMPARTMENT_SPLIT_TIMING=1`` for a timing on a made-up model of
independent decay chains, whole against split.
"""

from __future__ import annotations

import concurrent.futures as cf
import contextlib
import copy
import gc
import importlib
import itertools
import json
import math
import os
import pickle
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import weakref
from pathlib import Path
from typing import Any, Dict, List
from unittest import mock

import numpy as np

from helpers import EXAMPLES as EXAMPLES_DIR, PACKAGE, example, needs_app
from test_engine_lang import engine

from kompartment.engine.builder import BuildError, build_system
from kompartment.engine.partition import partition_of, state_partition
from kompartment.engine.project import Project
from kompartment.engine.runner import run
from kompartment.engine.solvers import SolverError

try:
    import numba  # noqa: F401
    from kompartment.engine.compiled import loop_refusal
    # A numba that drops a model's errors inside a compiled loop runs none
    # (LOOP_NUMBA): its runs are the Python path's.
    HAVE_NUMBA = loop_refusal() is None
except Exception:  # noqa: BLE001 - optional
    HAVE_NUMBA = False

S = importlib.import_module('kompartment.engine.split')

EXAMPLES = ['four-compartment', 'decay-chain', 'biosphere', 'lookup-driver', 'post-processing', 'scenarios',
            'landscape', 'recorders', 'farfield', 'waste-packages']

#: How far a split run may be from the whole run, as a share of each series'
#: peak: the application's own test allows the same.
AGREE = 2e-4

SIM = {'start_time': 0, 'end_time': 100, 'output_points': 21, 'spacing': 'linear', 'solver': 'ndf',
       'rtol': 1e-8, 'abstol': 1e-14, 'time_unit': 'year'}


# --- made-up models -------------------------------------------------------------------------

def chains(count: int, length: int, compartments: int, *, points: int = 40, rtol: float = 1e-6) -> Dict[str, Any]:
    """``count`` decay chains of ``length`` made-up nuclides, through
    ``compartments`` compartments in a line. No chain reaches another, so the
    model is ``count`` parts, each with its own stiffness."""
    letters = 'abcdefghijklmnopqrstuvwxyz'
    names: List[str] = []
    half: Dict[str, float] = {}
    pairs: List[List[Any]] = []
    for c in range(count):
        element = 'Q' + letters[c % 26] + ('' if c < 26 else letters[c // 26])
        chain = [f'{element}-{100 + k}' for k in range(length)]
        for k, name in enumerate(chain):
            names.append(name)
            half[name] = 10 ** (1 + ((k * 7 + c * 3) % 11) * 0.5)
        pairs += [[chain[k], chain[k + 1], 1.0] for k in range(length - 1)]
    return {
        'name': f'{count} chains of {length} through {compartments}',
        'nuclides': names,
        'half_lives': half,
        'chains': pairs,
        'simulation': {'start_time': 0, 'end_time': 1e5, 'output_points': points, 'spacing': 'log',
                       'solver': 'ndf', 'rtol': rtol, 'abstol': 1e-6, 'time_unit': 'year'},
        'parameters': [{'name': f'k{j}', 'value': 10 ** (-1 - j * 0.7), 'index_lists': []} for j in range(5)],
        'compartments': [{'name': f'C{i}', 'initial': '1e6' if i == 0 else '0', 'index_lists': ['Radionuclides']}
                         for i in range(compartments)],
        'transfers': [{'name': f'T{i}', 'from': f'C{i}', 'to': f'C{i + 1}', 'rate': f'k{i % 5}',
                       'index_lists': ['Radionuclides']} for i in range(compartments - 1)],
    }


def two(**extra: Any) -> Dict[str, Any]:
    """Two nuclides through three compartments, the middle one filling and
    emptying: two parts, one per nuclide."""
    m = {
        'name': 'two',
        'nuclides': ['Cs-137', 'Sr-90'],
        'simulation': dict(SIM),
        'parameters': [{'name': 'k1', 'value': 0.2}, {'name': 'k2', 'value': 0.05}],
        'compartments': [{'name': 'A', 'initial': '1'}, {'name': 'B', 'initial': '0'}, {'name': 'C', 'initial': '0'}],
        'transfers': [{'name': 'AB', 'from': 'A', 'to': 'B', 'rate': 'k1'},
                      {'name': 'BC', 'from': 'B', 'to': 'C', 'rate': 'k2'}],
    }
    m.update(extra)
    return m


def with_split(model: Dict[str, Any], mode: str, **simulation: Any) -> Project:
    m = copy.deepcopy(model)
    m['simulation'] = {**(m.get('simulation') or {}), 'split': mode, **simulation}
    return Project(m)


#: Models that are refused, one for each reason the application gives, and
#: what they are refused for.
REFUSED = {
    'nothing to integrate': {'name': 'no states', 'simulation': dict(SIM), 'parameters': [{'name': 'a', 'value': 1}]},
    'no analytic Jacobian': two(transfers=[{'name': 'AB', 'from': 'A', 'to': 'B', 'rate': '0.1 * factorial(B)'}]),
    'a delay': two(delays=[{'name': 'Late', 'target': 'B', 'delay': '10'}]),
    'a trigger': two(triggers=[{'name': 'Half', 'first': 'B', 'second': '0.5', 'direction': 'rising'}]),
    'one material in two parts': {
        'name': 'shared', 'nuclides': ['Cs-137'], 'simulation': dict(SIM),
        'compartments': [{'name': n, 'initial': '1' if n in 'AC' else '0'} for n in 'ABCD'],
        'transfers': [{'name': 'AB', 'from': 'A', 'to': 'B', 'rate': '0.1'},
                      {'name': 'CD', 'from': 'C', 'to': 'D', 'rate': '0.3'}],
    },
}

#: A min/max and a running mean per nuclide, whose histories a split carries
#: back; and a min/max of the total over nuclides, which no part can give.
RECORDING = two(min_maxes=[{'name': 'PeakB', 'target': 'B', 'operation': 'max'},
                           {'name': 'LowA', 'target': 'A', 'operation': 'min'}],
                running_means=[{'name': 'MeanB', 'target': 'B'}])
ACROSS = two(index_reductions=[{'name': 'TotalB', 'target': 'B', 'operation': 'sum', 'per_nuclide': False,
                                'index_lists': []}],
             min_maxes=[{'name': 'PeakTotal', 'target': 'TotalB', 'operation': 'max', 'index_lists': []}])

#: Coef[Cs-137] read by every nuclide: strontium's part has caesium switched
#: off and must switch it back on to build (the application's own case).
PINNED = {
    'name': 'pinned', 'nuclides': ['Cs-137', 'Sr-90'],
    'simulation': {**SIM, 'output_points': 11, 'rtol': 1e-9},
    'parameters': [{'name': 'Coef', 'index_lists': ['Radionuclides'], 'value': 0.01,
                    'entries': [{'index': {'Radionuclides': 'Cs-137'}, 'value': 0.05}]}],
    'compartments': [{'name': 'A', 'initial': '1'}, {'name': 'B', 'initial': '0'}],
    'transfers': [{'name': 'AB', 'from': 'A', 'to': 'B', 'rate': 'Coef[Cs-137]'}],
}
#: The same with Coef over a list of some of the materials: a part has them
#: off in the list of them all, and so in that one.
PINNED_IN_SOME = {
    **{k: v for k, v in PINNED.items() if k != 'nuclides'}, 'name': 'pinned in some',
    'index_lists': [
        {'name': 'Contaminants', 'for_contaminants': True, 'indices': ['Cs-137', 'Sr-90']},
        {'name': 'Radionuclides', 'for_nuclides': True, 'sub_set_of': 'Contaminants', 'indices': ['Cs-137', 'Sr-90']},
        {'name': 'Sorbing', 'sub_set_of': 'Contaminants', 'indices': ['Cs-137']}],
    'parameters': [{'name': 'Coef', 'index_lists': ['Sorbing'], 'value': 0.01,
                    'entries': [{'index': {'Sorbing': 'Cs-137'}, 'value': 0.05}]}],
}


# --- comparing ------------------------------------------------------------------------------

def worst(a: Any, b: Any) -> float:
    """The largest difference over every series, each as a share of its peak."""
    outs = a.outputs()
    theirs = {o['label']: o for o in b.outputs()}
    ca = a.series_many(outs)
    cb = b.series_many([theirs[x['label']] for x in outs])
    out = 0.0
    for x, y in zip(ca, cb):
        x = np.asarray(x, dtype=float)
        y = np.asarray(y, dtype=float)
        peak = float(np.max(np.abs(x))) if x.size else 0.0
        out = max(out, float(np.max(np.abs(x - y))) / (peak or 1.0) if x.size else 0.0)
    return out


def python_opts(o: Dict[str, Any]) -> Dict[str, Any]:
    """The application's ``planSplit`` options, as :func:`plan_split` takes them."""
    out: Dict[str, Any] = {'mode': o.get('mode', 'auto'), 'workers': o.get('workers', 1),
                           'nest': o.get('nest', True), 'build_ms': o.get('buildMs', 0)}
    if o.get('known') is not None:
        out['known'] = {'solve_ms': o['known'].get('solveMs'), 'gain': o['known'].get('gain')}
    if 'apart' in o:
        out['apart'] = o['apart']
    if 'memoryCap' in o:
        out['memory_cap'] = o['memoryCap']
    return out


def plan_view(p: Dict[str, Any]) -> Dict[str, Any]:
    """What a plan says, in the application's terms."""
    out = {'use': p['use'], 'mode': p['mode'], 'why': p['why'], 'predicted': p.get('predicted')}
    if p['use']:
        out.update(jobs=[{'materials': j['materials'], 'states': j['states']} for j in p['jobs']],
                   owner=[int(v) for v in p['owner']], bins=[list(b) for b in p['bins']], parts=p['parts'],
                   apart=bool(p.get('apart')), workers=p.get('workers'))
    return out


def app_view(p: Dict[str, Any]) -> Dict[str, Any]:
    # The memory is a page's there, and a machine's here.
    why = p['why'].replace('one worker in the page’s', 'one process in the machine’s').replace('page’s', 'machine’s')
    out = {'use': p['use'], 'mode': p['mode'], 'why': why, 'predicted': p['predicted']}
    if p['use']:
        out.update(jobs=p['jobs'], owner=p['owner'], bins=p['bins'], parts=p['parts'], apart=bool(p['apart']),
                   workers=p['workers'])
    return out


#: The options every model is planned under by both: off, on at several
#: core counts and one, and every branch of auto -- a measured split with
#: its parts solved apart on several core counts, more parts than sixteen a
#: core among them, and with them kept in bins; and with room in the memory
#: for fewer than the cores, for one, and for more.
OPTIONS = [
    {'mode': 'off', 'workers': 4},
    {'mode': 'on', 'workers': 4},
    {'mode': 'on', 'workers': 3},
    {'mode': 'on', 'workers': 16},
    {'mode': 'on', 'workers': 1},
    {'mode': 'auto', 'workers': 4},
    {'mode': 'auto', 'workers': 8, 'known': {'solveMs': 200}},
    {'mode': 'auto', 'workers': 4, 'known': {'solveMs': 60000}, 'buildMs': 100},
    {'mode': 'auto', 'workers': 2, 'known': {'solveMs': 5000}, 'buildMs': 2000},
    {'mode': 'auto', 'workers': 4, 'known': {'solveMs': 60000, 'gain': 1.1}},
    {'mode': 'auto', 'workers': 4, 'known': {'solveMs': 900, 'gain': 2.1}},
    {'mode': 'auto', 'workers': 2, 'known': {'solveMs': 900, 'gain': 2.1}},
    {'mode': 'auto', 'workers': 3, 'known': {'solveMs': 900, 'gain': 2.1}},
    {'mode': 'auto', 'workers': 8, 'known': {'solveMs': 900, 'gain': 2.1}},
    {'mode': 'auto', 'workers': 4, 'known': {'solveMs': 900, 'gain': 2.1}, 'apart': False},
    {'mode': 'auto', 'workers': 4, 'known': {'gain': 2.1}},
    {'mode': 'nonsense', 'workers': 4, 'known': {'solveMs': 60000}, 'buildMs': 10},
    {'mode': 'on', 'workers': 4, 'memoryCap': 2},
    {'mode': 'on', 'workers': 4, 'memoryCap': 1},
    {'mode': 'on', 'workers': 4, 'memoryCap': 9},
    {'mode': 'on', 'workers': 1, 'memoryCap': 1},
    {'mode': 'auto', 'workers': 8, 'memoryCap': 3},
    {'mode': 'auto', 'workers': 8, 'memoryCap': 3, 'known': {'gain': 2.1}},
    {'mode': 'auto', 'workers': 8, 'memoryCap': 3, 'apartWorkers': 8, 'apartCap': 3, 'known': {'solveMs': 900, 'gain': 2.1}},
    {'mode': 'auto', 'workers': 8, 'memoryCap': 3, 'apartWorkers': 8, 'apartCap': 3, 'known': {'solveMs': 60000}, 'buildMs': 100},
]


# --- the plan, against the application's ------------------------------------------------------

class PartitionByHand(unittest.TestCase):
    def test_the_applications_cases(self) -> None:
        class P:
            def __init__(self, n: int, col_ptr: List[int], row_idx: List[int]) -> None:
                self.n, self.col_ptr, self.row_idx = n, col_ptr, row_idx

        three = state_partition(P(5, [0, 2, 4, 5, 7, 9], [0, 1, 0, 1, 2, 3, 4, 3, 4]))
        self.assertEqual(three['count'], 3)
        self.assertEqual(three['of'].tolist(), [0, 0, 1, 2, 2])
        self.assertEqual(three['sizes'].tolist(), [2, 1, 2])
        self.assertEqual(three['largest'], 2)
        # One direction is enough to join two states.
        one_way = state_partition(P(4, [0, 1, 2, 3, 4], [3, 1, 2, 3]))
        self.assertEqual(one_way['count'], 3)
        self.assertEqual(one_way['of'][0], one_way['of'][3])
        # Numbered by first appearance, whatever the components' own order.
        late = state_partition(P(4, [0, 1, 2, 3, 4], [2, 3, 0, 1]))
        self.assertEqual(late['of'].tolist(), [0, 1, 0, 1])
        self.assertEqual(state_partition(P(0, [0], []))['count'], 0)


@needs_app
class PartitionParity(unittest.TestCase):
    def check(self, name: str, model: Dict[str, Any]) -> None:
        theirs = engine('partition', model=model)
        self.assertNotIn('error', theirs, theirs.get('stack'))
        mine = partition_of(build_system(Project(copy.deepcopy(model))))
        got = {'ok': mine['ok'], 'refusal': mine['refusal'], 'count': mine['count'],
               'of': None if mine['of'] is None else mine['of'].tolist(),
               'sizes': None if mine['sizes'] is None else mine['sizes'].tolist(), 'largest': mine['largest']}
        self.assertEqual(got, theirs, name)

    def test_every_bundled_example(self) -> None:
        for name in EXAMPLES:
            with self.subTest(name):
                self.check(name, example(name))

    def test_made_up_models(self) -> None:
        models = {'chains': chains(3, 4, 3), 'two': two(), 'recording': RECORDING, 'across': ACROSS,
                  'pinned': PINNED, 'pinned in some': PINNED_IN_SOME, **REFUSED}
        for name, model in models.items():
            with self.subTest(name):
                self.check(name, model)


@needs_app
class PlanParity(unittest.TestCase):
    """The jobs, the state names and every plan -- its bins included, packed
    by states as the application packs them, and whether its parts are solved
    apart and on how many processes -- with the application's constants put in
    for auto: its structure is the application's, its numbers this engine's
    own, and so is weighing the parts' builds against the steps they save
    (``PART_SAVES``).

    Except where a plan weighs a whole solve that has been timed against what
    a split costs. The application takes a bin to cost half a whole build
    whatever it holds, its generated code not shrinking with the part; here a
    build is taken to shrink with the part (a twelfth of a 10,080-state model
    built in 0.18 of the whole's time, half of it in 0.46) until a split of
    the model has measured it. Such a plan is held to this engine's own
    formula (``OwnConstants``); against the application's it is compared in
    everything but the weighing."""

    def check(self, name: str, model: Dict[str, Any]) -> None:
        theirs = engine('plan', model=model, opts=OPTIONS)
        self.assertNotIn('error', theirs, theirs.get('stack'))
        project = Project(copy.deepcopy(model))
        system = build_system(project)
        if system.layout.nstate:
            self.assertEqual(S.state_keys(system.layout), theirs['keys'], f'{name}: the names states are filed by')
            self.assertEqual(S.state_materials(system.layout), theirs['materials'], f'{name}: the materials')
        jobs = S.split_jobs(system)
        if theirs['jobs']['ok']:
            self.assertTrue(jobs['ok'], f"{name}: {jobs.get('why')}")
            self.assertEqual([{'materials': j['materials'], 'states': j['states']} for j in jobs['jobs']],
                             theirs['jobs']['jobs'], name)
            self.assertEqual(jobs['owner'].tolist(), theirs['jobs']['owner'], name)
            self.assertEqual(jobs['parts'], theirs['jobs']['parts'], name)
        else:
            self.assertEqual(jobs.get('why'), theirs['jobs']['why'], name)
        app = theirs['constants']
        with mock.patch.multiple(S, SHARED_WORK=app['SHARED_WORK'], START_MS=app['START_MS'],
                                 AUTO_SOLVE_MS=app['AUTO_SOLVE_MS'], AUTO_STATES=app['AUTO_STATES'],
                                 AUTO_GAIN=app['AUTO_GAIN'], AUTO_GAIN_UNTIMED=app['AUTO_GAIN_UNTIMED'],
                                 PARTS_A_WORKER=app['PARTS_A_WORKER'], PART_SAVES=None):
            for o, p in zip(OPTIONS, theirs['plans']):
                mine = plan_view(S.plan_split(system, project, **python_opts(o)))
                app = app_view(p)
                known = o.get('known') or {}
                if p['predicted'] is not None and known.get('gain') is None and known.get('solveMs') is not None:
                    # A timed solve weighed against a split, each engine by its
                    # own build costs: the same model and the same question,
                    # and the answer may differ. The bins do not.
                    self.assertIsNotNone(mine['predicted'], f'{name} {o}')
                    self.assertEqual((mine['mode'], mine['why'].split(';')[0]), (app['mode'], app['why'].split(';')[0]),
                                     f'{name} {o}')
                    if app['use'] and mine['use']:
                        self.assertEqual(mine['bins'], app['bins'], f'{name} {o}')
                        self.assertEqual((mine['apart'], mine['workers']), (app['apart'], app['workers']),
                                         f'{name} {o}')
                    continue
                self.assertEqual(mine, app, f'{name} {o}')
                if app['use']:
                    # What each process is given: the bin's jobs' materials
                    # together, and the states it files.
                    binned = S.bin_jobs(S.plan_split(system, project, **python_opts(o)))
                    self.assertEqual({'jobs': binned['jobs'], 'owner': binned['owner'].tolist()}, p['binned'],
                                     f'{name} {o}')

    def test_every_bundled_example(self) -> None:
        for name in EXAMPLES:
            with self.subTest(name):
                self.check(name, example(name))

    def test_made_up_models(self) -> None:
        models = {'chains': chains(5, 3, 4), 'big chains': chains(12, 4, 45), 'many chains': chains(34, 2, 3),
                  'two': two(), 'recording': RECORDING, 'pinned': PINNED, 'pinned in some': PINNED_IN_SOME, **REFUSED}
        for name, model in models.items():
            with self.subTest(name):
                self.check(name, model)

    def test_every_refusal_in_the_applications_words(self) -> None:
        """Each reason the application gives, given here in its words."""
        cases = [(example('biosphere'), {'mode': 'off', 'workers': 4}, 'switched off'),
                 (REFUSED['nothing to integrate'], {'mode': 'on', 'workers': 4}, 'nothing to integrate'),
                 (example('farfield'), {'mode': 'on', 'workers': 4}, 'solver’s own steps'),
                 (REFUSED['no analytic Jacobian'], {'mode': 'on', 'workers': 4}, 'no analytic Jacobian'),
                 (example('recorders'), {'mode': 'on', 'workers': 4}, 'is a snapshot'),
                 (REFUSED['a delay'], {'mode': 'on', 'workers': 4}, 'is a delay'),
                 (REFUSED['a trigger'], {'mode': 'on', 'workers': 4}, 'is a trigger'),
                 (example('scenarios'), {'mode': 'on', 'workers': 4}, 'no materials'),
                 (example('decay-chain'), {'mode': 'on', 'workers': 4}, 'is one part'),
                 (REFUSED['one material in two parts'], {'mode': 'on', 'workers': 4}, 'builds as one job'),
                 (example('biosphere'), {'mode': 'on', 'workers': 1}, 'one core')]
        for model, o, words in cases:
            with self.subTest(words):
                theirs = engine('plan', model=model, opts=[o])['plans'][0]
                project = Project(copy.deepcopy(model))
                mine = S.plan_split(build_system(project), project, **python_opts(o))
                self.assertFalse(theirs['use'])
                self.assertIn(words, theirs['why'])
                self.assertFalse(mine['use'])
                self.assertEqual(mine['why'], theirs['why'])

    def test_where_this_engine_differs(self) -> None:
        """SciPy is split here, where the application's workers would each
        download it; and the words for a run in a worker are this engine's."""
        model = example('biosphere')
        model['simulation'] = {**model['simulation'], 'solver': 'scipy_bdf'}
        theirs = engine('plan', model=model, opts=[{'mode': 'on', 'workers': 4, 'scipy': True},
                                                   {'mode': 'on', 'workers': 4, 'nest': False}])['plans']
        self.assertIn('Python runtime', theirs[0]['why'])
        self.assertIn('worker from a worker', theirs[1]['why'])
        project = Project(model)
        system = build_system(project)
        self.assertTrue(S.plan_split(system, project, mode='on', workers=4)['use'])
        nested = S.plan_split(system, project, mode='on', workers=4, nest=False)
        self.assertEqual(nested['why'], 'this run is itself in a worker process, which does not start more')


class OwnConstants(unittest.TestCase):
    """This engine's own numbers for auto: the application's structure, with
    a start measured in processes rather than threads."""

    def setUp(self) -> None:
        self.bio = Project(example('biosphere'))
        self.system = build_system(self.bio)

    def plan(self, **opts: Any) -> Dict[str, Any]:
        return S.plan_split(self.system, self.bio, **{'mode': 'auto', 'workers': 8, **opts})

    def test_structure(self) -> None:
        self.assertEqual(S.job_cost(25, 100), S.SHARED_WORK + (1 - S.SHARED_WORK) * 0.25)
        self.assertEqual(S.pack_jobs([5, 3, 3, 2, 1], 2), [[0, 3], [1, 2, 4]])
        # The prediction is the application's formula with this engine's start.
        p = self.plan(known={'solve_ms': 40000.0}, build_ms=500.0)
        load = S.SHARED_WORK + (1 - S.SHARED_WORK) * 0.25
        self.assertEqual(p['predicted'], 40000.0 / (load * 40500.0 + S.START_MS))
        self.assertTrue(p['use'], p['why'])
        # Processes that are there already cost no start.
        kept = self.plan(known={'solve_ms': 40000.0}, build_ms=500.0, start_ms=0.0)
        self.assertEqual(kept['predicted'], 40000.0 / (load * 40500.0))

    def test_decisions(self) -> None:
        small = self.plan()
        self.assertFalse(small['use'])
        self.assertEqual(small['why'], '16 states, too few to be worth dividing before a run has been timed')
        short = self.plan(known={'solve_ms': S.AUTO_SOLVE_MS - 1})
        self.assertFalse(short['use'])
        self.assertIn('too short to be worth dividing', short['why'])
        # Long enough, but the start eats the gain on two cores.
        two_cores = self.plan(workers=2, known={'solve_ms': 1600.0}, build_ms=100.0)
        self.assertFalse(two_cores['use'], two_cores['why'])
        self.assertRegex(two_cores['why'], r'expected \d\.\d× on 2 cores, not enough')
        # A measured split decides, either way.
        self.assertTrue(self.plan(known={'solve_ms': 10.0, 'gain': 1.3})['use'])
        self.assertFalse(self.plan(known={'solve_ms': 1e6, 'gain': 1.1})['use'])

    def test_a_measured_build_that_does_not_shrink(self) -> None:
        # A split measured parts that each cost a whole build: the same
        # solve, weighed with that, is not worth dividing.
        S_ms, B_ms = 12000.0, 9000.0
        shrinking = self.plan(known={'solve_ms': S_ms}, build_ms=B_ms)
        self.assertTrue(shrinking['use'], shrinking['why'])
        whole_builds = self.plan(known={'solve_ms': S_ms, 'build_fixed': 1.0}, build_ms=B_ms)
        self.assertFalse(whole_builds['use'], whole_builds['why'])
        self.assertIn('not enough', whole_builds['why'])
        # The learned share at the default is the default's prediction, to rounding.
        same = self.plan(known={'solve_ms': S_ms, 'build_fixed': S.SHARED_WORK}, build_ms=B_ms)
        self.assertAlmostEqual(same['predicted'], shrinking['predicted'], places=12)

    def test_the_bins_and_their_weight(self) -> None:
        """Packed by states, as the application packs them, and a bin of two
        parts weighed as one build: the work every part repeats paid once."""
        project = Project(chains(12, 4, 6))
        system = build_system(project)
        n = system.layout.nstate
        p = S.plan_split(system, project, mode='on', workers=8)
        sizes = [j['states'] for j in p['jobs']]
        self.assertEqual(len(sizes), 12)
        self.assertEqual(p['bins'], S.pack_jobs(sizes, 8))
        heaviest = max(sum(sizes[j] for j in b) for b in p['bins'])
        self.assertEqual(heaviest, 2 * sizes[0])
        timed = S.plan_split(system, project, mode='auto', workers=8, known={'solve_ms': 40000.0}, build_ms=500.0)
        self.assertEqual(timed['predicted'], 40000.0 / (S.job_cost(heaviest, n) * 40500.0 + S.START_MS))
        measured = S.plan_split(system, project, mode='auto', workers=8,
                                known={'solve_ms': 40000.0, 'build_fixed': 0.8}, build_ms=500.0)
        bin_ms = 500.0 * (0.8 + 0.2 * heaviest / n) + 40000.0 * S.job_cost(heaviest, n)
        self.assertAlmostEqual(measured['predicted'], 40000.0 / (bin_ms + S.START_MS), places=12)

    def test_the_jobs_a_process_is_given(self) -> None:
        plan = {'jobs': [{'materials': ['A'], 'states': 3}, {'materials': ['B', 'C'], 'states': 5},
                         {'materials': ['D'], 'states': 2}],
                'bins': [[1], [0, 2]], 'owner': np.array([0, 0, 0, 1, 1, 1, 1, 1, 2, 2]),
                'recorders': [('min_max:Peak[D]', 2, 7), ('running_mean:Mean[B]', 1, 3)]}
        got = S.bin_jobs(plan)
        self.assertEqual(got['jobs'], [{'materials': ['B', 'C'], 'states': 5}, {'materials': ['A', 'D'], 'states': 5}])
        self.assertEqual(got['owner'].tolist(), [1, 1, 1, 0, 0, 0, 0, 0, 1, 1])
        self.assertEqual(got['recorders'], [('min_max:Peak[D]', 1, 7), ('running_mean:Mean[B]', 0, 3)])
        same = S.split_work(plan)
        self.assertEqual((same['jobs'], same['owner'].tolist(), same['recorders']),
                         (got['jobs'], got['owner'].tolist(), got['recorders']))
        # Solved apart, each part is a job of its own: its states and its
        # recorders' histories are its own, whatever bin it was packed into.
        apart = S.split_work({**plan, 'apart': True, 'workers': 2})
        self.assertEqual(apart['jobs'], plan['jobs'])
        self.assertEqual(apart['owner'].tolist(), plan['owner'].tolist())
        self.assertEqual(apart['recorders'], plan['recorders'])

    def test_the_largest_job_goes_first_and_one_of_a_single_material_with_it(self) -> None:
        """Those have code of their own, for a process to compile beside the others'."""
        def order(*jobs: Any) -> List[int]:
            return S._job_order([{'materials': list(materials), 'states': states} for materials, states in jobs])

        self.assertEqual(order(('AB', 10), ('C', 3), ('DE', 7), ('F', 2)), [0, 3, 2, 1])
        self.assertEqual(order(('A', 2), ('BC', 10), ('DE', 7)), [1, 0, 2])
        # Where there is only the one kind, or it is first as it is.
        self.assertEqual(order(('AB', 3), ('CD', 10), ('EF', 3)), [1, 0, 2])
        self.assertEqual(order(('A', 3), ('B', 10), ('C', 2)), [1, 0, 2])
        self.assertEqual(order(('A', 30), ('BC', 10), ('DE', 2)), [0, 1, 2])

    def test_parts_apart_once_timed(self) -> None:
        """Once a run of the model has been timed, auto solves each part
        apart, on as many processes as it has bins, which stand; not before,
        not when asked for, not when every part has a process of its own, not
        past sixteen parts a process, and not where the bins are kept."""
        project = Project(chains(12, 4, 6))
        system = build_system(project)
        timed = {'solve_ms': 40000.0, 'gain': 2.0}

        def plan(**opts: Any) -> Dict[str, Any]:
            return S.plan_split(system, project, **{'mode': 'auto', 'workers': 8, 'known': timed, **opts})

        measured = plan()
        self.assertEqual((measured['apart'], measured['workers']), (True, 8))
        self.assertEqual(measured['bins'], S.pack_jobs([j['states'] for j in measured['jobs']], 8))
        self.assertEqual(measured['why'], '12 parts, the largest 8% of the states; measured at 2.0× the last time; '
                                          'each of its 12 parts solved apart, on 8 cores')
        expected = plan(known={'solve_ms': 40000.0}, build_ms=500.0)
        self.assertEqual(expected['why'], '12 parts, the largest 8% of the states; expected 3.4× faster; '
                                          'each of its 12 parts solved apart, on 8 cores')
        self.assertEqual(expected['predicted'], plan(known={'solve_ms': 40000.0}, build_ms=500.0, apart=False)['predicted'])
        for name, kept in [('kept in bins', plan(apart=False)), ('asked for', plan(mode='on')),
                           ('not timed', plan(known={'gain': 2.0})),
                           ('timed by hand as no number', plan(known={'solve_ms': float('inf'), 'gain': 2.0})),
                           ('a core a part', plan(workers=12))]:
            with self.subTest(name):
                self.assertTrue(kept['use'], kept['why'])
                self.assertNotIn('apart', kept)
                self.assertNotIn('workers', kept)
                self.assertNotIn('solved apart', kept['why'])
        with mock.patch.object(S, 'PARTS_A_WORKER', 1):
            past = plan()
        self.assertTrue(past['use'], past['why'])
        self.assertNotIn('apart', past)
        self.assertEqual(plan(workers=2, known=timed)['workers'], 2)

    def test_parts_apart_only_where_the_steps_they_save_cost_more_than_their_builds(self) -> None:
        """Twelve parts alike on four processes: apart, a process makes three
        builds where its bin of three parts is one, each with what of a build
        does not shrink. That is weighed against a quarter of the bin's solve,
        a quarter of the whole's."""
        project = Project(chains(12, 4, 6))
        system = build_system(project)

        def apart(solve_ms: float, build_ms: float, **known: Any) -> bool:
            plan = S.plan_split(system, project, mode='auto', workers=4, build_ms=build_ms,
                                known={'solve_ms': solve_ms, 'gain': 2.0, **known})
            self.assertTrue(plan['use'], plan['why'])
            if not plan.get('apart'):
                self.assertEqual(plan['why'], '12 parts, the largest 8% of the states; measured at 2.0× the last '
                                              'time, on 4 cores')
            return bool(plan.get('apart'))

        # Two builds' fixed share more, of a build of a second: until a split has measured it the
        # share is taken to be the solve's.
        even = 2 * S.SHARED_WORK * 1000.0 / (S.PART_SAVES / 4)
        self.assertTrue(apart(even * 1.01, 1000.0))
        self.assertFalse(apart(even * 0.99, 1000.0))
        # As a split of the model measured it, half a build.
        self.assertFalse(apart(even * 1.01, 1000.0, build_fixed=0.5))
        self.assertTrue(apart(5.05 * even, 1000.0, build_fixed=0.5))
        self.assertFalse(apart(4.95 * even, 1000.0, build_fixed=0.5))
        # The application's rule does not weigh them.
        with mock.patch.object(S, 'PART_SAVES', None):
            self.assertTrue(apart(even * 0.01, 1000.0))

    def test_no_more_processes_than_the_memory_has_room_for(self) -> None:
        """Half of the machine's, less what the states take between them, by what each process has
        of its own."""
        def room(memory: Any, *model: int) -> Any:
            with mock.patch.object(S, '_machine_memory', return_value=memory):
                return S._room_for(*model)
        small, large = (10 ** 6, 10 ** 4, 100), (27 * 10 ** 6, 330_000, 400)
        self.assertEqual(room(16e9, *small), 33)       # (8e9 - 4.9e7) / 2.4e8
        self.assertEqual(room(64e9, *large), 36)       # (32e9 - 3.993e9) / 7.6e8
        self.assertEqual(room(16e9, *large), 5)
        self.assertEqual(room(8e9, *large), 1)
        self.assertEqual(room(2e9, *large), 1)
        self.assertIsNone(room(None, *large))
        # Asked of a model that is to be split and can be, and of no other.
        asked = mock.Mock(return_value=3)
        self.assertFalse(self.plan(mode='off', memory_cap=asked)['use'])
        self.assertFalse(self.plan(mode='on', workers=1, memory_cap=asked)['use'])
        line = Project(example('decay-chain'))
        self.assertFalse(S.plan_split(build_system(line), line, mode='on', workers=8, memory_cap=asked)['use'])
        asked.assert_not_called()
        few = self.plan(mode='on', memory_cap=asked)
        asked.assert_called_once_with()
        self.assertEqual((len(few['bins']), few['capped']), (3, True))
        self.assertEqual((len(self.plan(mode='on')['bins']), self.plan(mode='on')['capped']), (4, False))
        # It says what it has, where it does.
        self.assertGreater(S._machine_memory() or 0, 1e9)
        with mock.patch.object(S.os, 'sysconf', side_effect=ValueError, create=True):
            self.assertIsNone(S._machine_memory())

    def test_what_auto_learned_is_weighed_for_the_processes_at_hand(self) -> None:
        """What is kept of a split is what it took in processes that were
        there and what starting them added: its gain is with the start where a
        run starts its own, and without where they are kept."""
        entry = {'solve_ms': 2000.0, 'split_ms': 1000.0, 'start_ms': 1500.0, 'build_fixed': 0.1}
        self.assertEqual(S._as_known(entry, 1500.0), {**entry, 'gain': 0.8})
        self.assertEqual(S._as_known(entry, 0.0), {**entry, 'gain': 2.0})
        for less in (None, {}, {'solve_ms': 2000.0}, {'split_ms': 1000.0}, {'solve_ms': 'x', 'split_ms': 1000.0},
                     {'solve_ms': 2000.0, 'gain': 3.0}):
            self.assertEqual(S._as_known(less, 0.0), less)
        self.assertEqual(S._as_known({'solve_ms': 1.0, 'split_ms': 0.0}, 0.0), {'solve_ms': 1.0, 'split_ms': 0.0})
        model = with_split(example('biosphere'), 'auto')
        with mock.patch.object(S, 'recall', return_value=dict(entry)):
            alone = run(model, workers=4, compiled=False).stats['split']
            self.assertEqual((alone['used'], alone['why']),
                             (False, 'split, it was measured at 0.8×, which is not enough to be worth it'))
            S.keep_crew(60.0)
            self.addCleanup(S.let_crew_go)
            kept = run(model, workers=4, compiled=False).stats['split']
        self.assertTrue(kept['used'], kept['why'])
        self.assertEqual(kept['why'], '4 parts, the largest 25% of the states; measured at 2.0× the last time, on 4 cores')

    def test_the_whole_solve_estimated_from_the_bins(self) -> None:
        # Bins that cost what their states say: the two estimates agree.
        even = [{'states': 50, 'nsteps': 1000}, {'states': 50, 'nsteps': 1000}]
        self.assertAlmostEqual(S.whole_solve_ms(even, [1000.0, 1000.0], 100), 1000.0 / S.job_cost(50, 100))
        # A small bin that costs the most per state -- nuclides decaying into
        # each other -- stretched by its states overstates the whole; its
        # cost per step summed with the other's, over the most steps either
        # took, is the estimate.
        uneven = [{'states': 10, 'nsteps': 1000}, {'states': 90, 'nsteps': 800}]
        summed = (900.0 / 1000 + 300.0 / 800) / (2 * S.SHARED_WORK + 1 - S.SHARED_WORK) * 1000
        self.assertLess(summed, 900.0 / S.job_cost(10, 100))
        self.assertAlmostEqual(S.whole_solve_ms(uneven, [900.0, 300.0], 100), summed)
        # A small bin that took a tenth of the steps and repeats more than the
        # shared work at each: summed over the most steps, it would overstate
        # the whole, and the stretched is the smaller.
        apart = [{'states': 10, 'nsteps': 100}, {'states': 90, 'nsteps': 1000}]
        self.assertAlmostEqual(S.whole_solve_ms(apart, [100.0, 1000.0], 100), 1000.0 / S.job_cost(90, 100))
        # A bin that did not say how many steps it took: the stretched alone.
        unsaid = [{'states': 10, 'nsteps': None}, {'states': 90, 'nsteps': 800}]
        self.assertEqual(S.whole_solve_ms(unsaid, [900.0, 300.0], 100), 900.0 / S.job_cost(10, 100))
        # Compiled, a process repeats less of the work each step.
        self.assertEqual(S.job_cost(50, 100, 0.0), 0.5)
        self.assertAlmostEqual(S.whole_solve_ms(even, [1000.0, 1000.0], 100, 0.0), 2000.0)
        summed = (900.0 / 1000 + 300.0 / 800) / (2 * 0.03 + 0.97) * 1000
        self.assertAlmostEqual(S.whole_solve_ms(uneven, [900.0, 300.0], 100, 0.03), summed)
        with mock.patch.dict(S._MEMORY, clear=True):
            for compiled, shared in ((False, None), *([(True, S.SHARED_COMPILED)] if HAVE_NUMBA else [])):
                with mock.patch.object(S, 'whole_solve_ms', wraps=S.whole_solve_ms) as estimate:
                    run(with_split(example('biosphere'), 'on'), workers=2, compiled=compiled)
                self.assertEqual(estimate.call_args.args[3], shared, compiled)

    def test_the_build_share_measured(self) -> None:
        jobs = [{'states': 10, 'buildMs': 550.0}, {'states': 30, 'buildMs': 650.0}]
        # Each part paid a whole build (500 ms) and a tenth more.
        f = S.build_fixed(jobs, 100, 500.0)
        self.assertAlmostEqual(f, ((1.1 - 0.1) / 0.9 + (1.3 - 0.3) / 0.7) / 2)
        self.assertEqual(S.build_fixed(jobs, 100, 0.0), None)
        self.assertEqual(S.build_fixed([{'states': 100, 'buildMs': 1.0}], 100, 1.0), None)
        self.assertEqual(S.build_fixed([{'states': 10, 'buildMs': 1e9}], 100, 1.0), 2.0)

    def test_untimed_needs_a_large_model_of_many_parts(self) -> None:
        big = chains(12, 4, 210)                       # 10,080 states, twelve parts
        project = Project(big)
        system = build_system(project)
        self.assertGreaterEqual(system.layout.nstate, S.AUTO_STATES)
        p = S.plan_split(system, project, mode='auto', workers=8)
        self.assertTrue(p['use'], p['why'])
        self.assertIn('up to', p['why'])
        # Two parts, the largest half the model, promise too little.
        few = S.plan_split(system, project, mode='auto', workers=2)
        self.assertFalse(few['use'], few['why'])
        self.assertIn('not enough', few['why'])


# --- split runs -----------------------------------------------------------------------------

class SplitReplay(unittest.TestCase):
    """A replayed realisation solved in its parts, where a run of the model would
    be split, is the realisation solved whole: each part's process given the
    realisation's inputs by name with the seed and its number (``inputs_of``,
    ``set_inputs``). The biosphere; the waste packages with an earthquake at a
    drawn rate, whose occurrences every part draws from the seed and the number;
    the far field with a nuclide added and its Kd drawn, whose path's layers are
    the realisation's; and a tornado's point, which draws no events -- as the
    application's own test of its split replay. Every series at every time,
    within so much of the larger of its peak and the model's absolute
    tolerance."""

    def setUp(self) -> None:
        patcher = mock.patch.dict(S._MEMORY, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_the_parts_are_the_whole(self) -> None:
        from kompartment.engine.probabilistic import run_realization

        def floor_worst(a: Any, b: Any, abstol: float) -> float:
            outs = a.outputs()
            self.assertEqual([o['label'] for o in outs], [o['label'] for o in b.outputs()])
            out = 0.0
            for x, y in zip(a.series_many(outs), b.series_many(b.outputs())):
                x = np.asarray(x, dtype=float)
                y = np.asarray(y, dtype=float)
                finite = x[np.isfinite(x)]
                peak = float(np.max(np.abs(finite))) if finite.size else 0.0
                out = max(out, float(np.max(np.abs(x - y) / max(peak, abstol))) if x.size else 0.0)
            return out

        bio = example('biosphere')
        wp = example('waste-packages')
        next(p for p in wp['parameters'] if p['name'] == 'quake_rate')['pdf'] = {
            'kind': 'logu', 'params': {'min': 1e-6, 'max': 1e-4}, 'values': None, 'trmin': None, 'trmax': None,
            'inorder': True, 'pos': 0}
        ff = example('farfield')
        ff['nuclides'] = [*ff['nuclides'], 'I-129']
        ff['simulation'] = {**ff['simulation'], 'spacing': 'log'}
        ff['simulation'].pop('output_times', None)
        ff['expressions'] = []
        ff['compartments'][0]['entries'] = [*(ff['compartments'][0].get('entries') or []),
                                            {'index': {'Radionuclides': 'I-129'}, 'initial': '1e12'}]
        kd = next(p for p in ff['parameters'] if p['name'] == 'Kd_matrix')
        kd['entries'].append({'index': {'Radionuclides': 'I-129'}, 'value': 0})
        kd['pdf'] = {'kind': 'unif', 'params': {'min': 0.0005, 'max': 0.002}}
        # Where a run of the model has been timed, auto solves a replayed
        # realisation's parts apart, as it does a run's.
        timed = {'solve_ms': 60000.0, 'gain': 3.0}
        for name, model, opts, index, most, apart in [
                ('the biosphere', bio, dict(iterations=8, seed=5), 3, 1e-4, False),
                ('the biosphere, its parts apart', bio, dict(iterations=8, seed=5), 3, 1e-4, True),
                ('the waste packages', wp, dict(iterations=8, seed=5), 6, 1e-4, False),
                ('the waste packages, their parts apart', wp, dict(iterations=8, seed=5), 6, 1e-4, True),
                ('the far field', ff, dict(iterations=5, seed=7), 2, 1e-8, False),
                ('a tornado of the biosphere', bio, dict(tornado={'low': 0.05, 'high': 0.95}), 4, 1e-4, False)]:
            with self.subTest(name):
                whole = run_realization(with_split(model, 'off'), index, **opts)
                with mock.patch.object(S, 'recall', return_value=dict(timed)) if apart else contextlib.nullcontext():
                    parted = run_realization(with_split(model, 'auto' if apart else 'on'), index, workers=2, **opts)
                account = parted['results'].stats['split']
                self.assertTrue(account['used'], account['why'])
                self.assertEqual(account['workers'], 2)
                self.assertIs(account.get('apart', False), apart)
                if apart:
                    self.assertEqual(len(account['jobs']), 4)
                self.assertFalse(whole['results'].stats['split']['used'])
                self.assertTrue(np.array_equal(np.asarray(parted['results'].t), np.asarray(whole['results'].t)))
                abstol = float(model['simulation'].get('abstol') or 0.0)
                self.assertLess(floor_worst(parted['results'], whole['results'], abstol), most)
                self.assertEqual([(v['name'], v['value']) for v in parted['values']],
                                 [(v['name'], v['value']) for v in whole['values']])


class SplitRuns(unittest.TestCase):
    """Runs through :func:`run`, as a script makes them."""

    def setUp(self) -> None:
        # Each test decides from a clean slate, not from what an earlier one timed.
        patcher = mock.patch.dict(S._MEMORY, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_examples_agree_with_the_whole(self) -> None:
        for name, parts in [('biosphere', 4), ('landscape', 3), ('waste-packages', 4)]:
            with self.subTest(name):
                model = example(name)
                whole = run(with_split(model, 'off'))
                parted = run(with_split(model, 'on'), workers=4)
                account = parted.stats['split']
                self.assertTrue(account['used'], account['why'])
                self.assertEqual(len(account['jobs']), parts)
                self.assertTrue(np.array_equal(np.asarray(parted.t), np.asarray(whole.t)))
                self.assertLess(worst(whole, parted), AGREE)
                self.assertGreater(parted.stats['nsteps'], 0)
                self.assertEqual(parted.stats['solver'], whole.stats['solver'])
                self.assertEqual(whole.stats['split'], {'used': False, 'mode': 'off', 'why': 'switched off',
                                                        'predicted': None})

    def test_the_account_and_the_log(self) -> None:
        parted = run(with_split(example('biosphere'), 'on'), workers=3)
        account = parted.stats['split']
        self.assertEqual(list(account), ['used', 'mode', 'why', 'predicted', 'parts', 'workers', 'jobs', 'wallMs',
                                         'gain'])
        self.assertEqual(account['why'], 'asked for: 4 parts, the largest 25% of the states, on 3 cores')
        self.assertEqual((account['used'], account['mode'], account['parts'], account['workers']), (True, 'on', 4, 3))
        self.assertIsNone(account['predicted'])
        # A line per process: four parts of four states on three cores, the
        # first core given two of them.
        self.assertEqual([j['materials'] for j in account['jobs']], [['I-129', 'Se-79'], ['Cl-36'], ['Tc-99']])
        self.assertEqual([j['states'] for j in account['jobs']], [8, 4, 4])
        for job in account['jobs']:
            self.assertEqual(list(job), ['materials', 'states', 'nsteps', 'buildMs', 'solveMs'])
            self.assertGreater(job['nsteps'], 0)
        self.assertGreater(account['wallMs'], 0)
        self.assertGreater(account['gain'], 0)
        self.assertEqual(parted.timing['solve_ms'], account['wallMs'])
        log = parted.run_log()
        self.assertIn('split: 4 independent parts on 3 cores (on) — asked for: 4 parts', log)
        self.assertIn('I-129, Se-79: 8 states,', log)

    def test_a_bin_is_one_build_and_the_same_run_wherever_it_goes(self) -> None:
        """Each process is given a bin: its parts' materials switched on
        together, built once and solved at the steps they need together. So
        the bins follow the number of processes, and so do the last digits;
        a bin's run is the run of that model, filed back as it came."""
        model = example('biosphere')
        project = with_split(model, 'on')
        two = run(project, workers=2)
        account = two.stats['split']
        self.assertEqual(account['workers'], 2)
        self.assertEqual([j['materials'] for j in account['jobs']], [['I-129', 'Tc-99'], ['Cl-36', 'Se-79']])
        again = run(with_split(model, 'on'), workers=2)
        self.assertTrue(np.array_equal(np.asarray(again.y), np.asarray(two.y)))
        self.assertEqual(again.stats['nsteps'], two.stats['nsteps'])
        # Each bin is a run of the model with its materials alone switched on.
        whole = build_system(project)
        work = S.bin_jobs(S.plan_split(whole, project, mode='on', workers=2))
        where = {key: i for i, key in enumerate(S.state_keys(whole.layout))}
        Y = np.asarray(two.y)
        for b, job in enumerate(account['jobs']):
            part_project, part_system, _ = S.build_part(S.part_model(project.to_json(), job['materials']))
            alone = run(part_project, system=part_system, on_grid=True)
            self.assertEqual(alone.stats['nsteps'], job['nsteps'])
            got = np.asarray(alone.y)
            filed = 0
            for k, key in enumerate(S.state_keys(part_system.layout)):
                i = where[key]
                if work['owner'][i] == b:
                    self.assertTrue(np.array_equal(Y[:, i], got[:, k]), key)
                    filed += 1
            self.assertEqual(filed, job['states'])
        # A process per part: each part at its own steps, which agree with
        # the bins' to the tolerance.
        four = run(with_split(model, 'on'), workers=4)
        self.assertEqual([j['materials'] for j in four.stats['split']['jobs']],
                         [['I-129'], ['Cl-36'], ['Tc-99'], ['Se-79']])
        self.assertLess(worst(two, four), AGREE)

    def test_a_far_field_path_in_several_parts_is_solved_on_the_whole_models_layers(self) -> None:
        """The far-field example with I-129 beside its U-238 chain: two parts, the chain and the
        tracer. Alone, the tracer's part would size the path's matched layers by I-129 only -- a
        first layer of 12 mm where the whole model's is 3.6 mm -- and solve another path; handed the
        whole model's layers (``whole_layers``), every part solves the whole model's."""
        model = example('farfield')
        model['nuclides'] = model['nuclides'] + ['I-129']
        model['simulation'] = {**model['simulation'], 'spacing': 'log'}
        model['simulation'].pop('output_times', None)
        # One of its expressions reads U-238 by name, which a part without it refuses.
        model['expressions'] = []
        model['compartments'][0].setdefault('entries', []).append(
            {'index': {'Radionuclides': 'I-129'}, 'initial': '1e12'})
        next(p for p in model['parameters'] if p['name'] == 'Kd_matrix')['entries'].append(
            {'index': {'Radionuclides': 'I-129'}, 'value': 0})
        whole = run(with_split(model, 'off'))
        parted = run(with_split(model, 'on'), workers=2)
        self.assertTrue(parted.stats['split']['used'], parted.stats['split']['why'])
        self.assertEqual(len(parted.stats['split']['jobs']), 2)
        self.assertLess(worst(whole, parted), 1e-6)
        # The layers a split hands its parts are the ones the whole run lays out, to the bit.
        project = with_split(model, 'on')
        system = build_system(project)
        given = S.whole_layers(system, project)['Rock']['']
        ran = whole.system.FARF[0].layers[0]
        self.assertEqual(given['d'], [float(v) for v in ran['d']])
        self.assertEqual(given['h'], [float(v) for v in ran['h']])
        self.assertEqual(given['q'], float(ran['q']))
        # A part alone lays out its own; given them, it holds them; run again without, lets go.
        tracer, kept, _ = S.build_part(S.part_model(project.to_json(), ['I-129']))
        run(tracer, system=kept, on_grid=True, layers={'Rock': {'': given}})
        self.assertEqual(float(kept.FARF[0].layers[0]['d'][0]), given['d'][0])
        run(tracer, system=kept, on_grid=True)
        self.assertGreater(float(kept.FARF[0].layers[0]['d'][0]), 3 * given['d'][0])

    def test_a_run_holds_the_layers_of_its_first_instant_once_its_recorders_are_seeded(self) -> None:
        """A travel time that reads a history -- the least of a positive value, the most of a
        negative one, a snapshot -- read 0 in the first pass of ``prime_recorders``, before the
        seeds are in, and the layers laid out there were held for the run: from 50 where it starts
        at 75, 55 and 80. Laid out again at each pass that moves a seed, the run holds those of its
        first instant, which a split hands its parts (``whole_layers``), as the application does."""
        def reading(value: str, tw: str, block: Dict[str, Any]) -> Dict[str, Any]:
            model = example('farfield')
            model['expressions'].append({'name': 'Base_tw', 'equation': value, 'unit': 'year', 'index_lists': []})
            model.update(copy.deepcopy(block))
            model['farfields'][0]['tw'] = tw
            return model
        cases = {
            'the least of a positive value': reading('25', '50 + Low_tw', {'min_maxes': [
                {'name': 'Low_tw', 'target': 'Base_tw', 'operation': 'min', 'unit': 'year', 'index_lists': []}]}),
            'the most of a negative value': reading('-25', '80 + Peak_tw', {'min_maxes': [
                {'name': 'Peak_tw', 'target': 'Base_tw', 'operation': 'max', 'unit': 'year', 'index_lists': []}]}),
            'a snapshot': reading('25', '50 + Snap_tw', {
                'triggers': [{'name': 'Never', 'first': 'time', 'second': '1e12', 'direction': 'rising', 'index_lists': []}],
                'snapshots': [{'name': 'Snap_tw', 'target': 'Base_tw', 'initial': '30', 'unit': 'year',
                               'trigger': 'Never', 'index_lists': []}]}),
        }
        for name, model in cases.items():
            with self.subTest(name):
                whole = run(with_split(model, 'off'))
                project = with_split(model, 'off')
                given = S.whole_layers(build_system(project), project)['Rock']['']
                ran = whole.system.FARF[0].layers[0]
                self.assertEqual(given['d'], [float(v) for v in ran['d']])
                self.assertEqual(given['h'], [float(v) for v in ran['h']])
                self.assertEqual(given['q'], float(ran['q']))

    def test_made_up_chains(self) -> None:
        model = chains(6, 5, 4)
        whole = run(with_split(model, 'off'))
        parted = run(with_split(model, 'on'), workers=3)
        self.assertEqual(parted.stats['split']['parts'], 6)
        self.assertEqual(parted.stats['split']['workers'], 3)
        self.assertLess(worst(whole, parted), AGREE)

    def test_each_part_apart_once_timed(self) -> None:
        """Once a run of the model has been timed, auto solves each part
        apart: on a machine of two cores, two processes take four parts one
        after another -- not a process a part -- and each part's states are
        those of its model solved alone, to the bit, filed back by name. The
        whole solve's time stands in what auto learns, and the gain is the
        split's against it, the start of its processes counted."""
        model = chains(4, 3, 3)
        timed = {'solve_ms': 60000.0, 'gain': 3.0}
        with mock.patch.object(S, 'recall', return_value=dict(timed)), \
                mock.patch.object(S.os, 'cpu_count', return_value=2), \
                mock.patch('concurrent.futures.ProcessPoolExecutor', wraps=cf.ProcessPoolExecutor) as pool:
            parted = run(with_split(model, 'auto'), compiled=False)
        self.assertEqual(pool.call_args.kwargs['max_workers'], 2)
        account = parted.stats['split']
        self.assertTrue(account['used'], account['why'])
        (entry,) = S._MEMORY.values()
        self.assertEqual(set(entry), {'solve_ms', 'split_ms', 'start_ms', 'build_fixed', 'when'})
        self.assertEqual(entry['solve_ms'], 60000.0)
        self.assertGreater(entry['split_ms'], 0)
        self.assertGreater(entry['start_ms'], 0)
        self.assertEqual(account['gain'], 60000.0 / (entry['split_ms'] + entry['start_ms']))
        self.assertLess(entry['split_ms'], account['wallMs'])
        self.assertEqual(list(account), ['used', 'mode', 'why', 'predicted', 'parts', 'workers', 'jobs', 'wallMs',
                                         'gain', 'apart'])
        self.assertEqual((account['apart'], account['workers'], account['parts']), (True, 2, 4))
        self.assertEqual(account['why'], '4 parts, the largest 25% of the states; measured at 3.0× the last time; '
                                         'each of its 4 parts solved apart, on 2 cores')
        self.assertIn('split: 4 independent parts on 2 cores (auto) — 4 parts', parted.run_log())
        project = with_split(model, 'auto')
        whole = build_system(project)
        owner = S.plan_split(whole, project, mode='auto', workers=2, known=timed)['owner']
        where = {key: i for i, key in enumerate(S.state_keys(whole.layout))}
        Y = np.asarray(parted.y)
        self.assertEqual(len(account['jobs']), 4)
        for j, job in enumerate(account['jobs']):
            self.assertEqual(len(job['materials']), 3)
            part_project, part_system, _ = S.build_part(S.part_model(project.to_json(), job['materials']))
            alone = run(part_project, system=part_system, on_grid=True, compiled=False)
            self.assertEqual(alone.stats['nsteps'], job['nsteps'])
            got = np.asarray(alone.y)
            filed = 0
            for k, key in enumerate(S.state_keys(part_system.layout)):
                i = where[key]
                if owner[i] == j:
                    self.assertTrue(np.array_equal(Y[:, i], got[:, k]), key)
                    filed += 1
            self.assertEqual(filed, job['states'])
        self.assertLess(worst(run(with_split(model, 'off'), compiled=False), parted), AGREE)

    def test_a_min_max_and_a_running_mean_come_back_from_parts_apart(self) -> None:
        model = copy.deepcopy(RECORDING)
        model['nuclides'] = ['Cs-137', 'Sr-90', 'I-129']
        whole = run(with_split(model, 'off'), compiled=False)
        with mock.patch.object(S, 'recall', return_value={'solve_ms': 60000.0, 'gain': 3.0}):
            parted = run(with_split(model, 'auto'), workers=2, compiled=False)
        account = parted.stats['split']
        self.assertTrue(account.get('apart'), account['why'])
        self.assertEqual(len(account['jobs']), 3)
        self.assertLess(worst(whole, parted), AGREE)
        for nuclide in model['nuclides']:
            self.assertGreater(parted[f'PeakB [{nuclide}]'][-1], parted[f'B [{nuclide}]'][-1] * 1.5, nuclide)

    def test_scipy_is_split_here(self) -> None:
        model = example('biosphere')
        model['simulation'] = {**model['simulation'], 'solver': 'scipy_bdf'}
        whole = run(with_split(model, 'off'))
        parted = run(with_split(model, 'on'), workers=4)
        self.assertTrue(parted.stats['split']['used'], parted.stats['split']['why'])
        self.assertLess(worst(whole, parted), AGREE)

    def test_a_min_max_and_a_running_mean_come_back(self) -> None:
        whole = run(with_split(RECORDING, 'off'))
        parted = run(with_split(RECORDING, 'on'), workers=2)
        self.assertTrue(parted.stats['split']['used'], parted.stats['split']['why'])
        # Every series, the remembered ones included: a peak is caught at the
        # steps each run takes, so it agrees to the tolerance as the states do.
        self.assertLess(worst(whole, parted), AGREE)
        # The peak is a peak, not the value at the end.
        peak = parted['PeakB [Cs-137]']
        self.assertGreater(peak[-1], parted['B [Cs-137]'][-1] * 1.5)

    def test_a_min_max_per_nuclide_of_what_no_state_moves_comes_back_from_its_nuclides_part(self) -> None:
        # Its entries went to the smallest job, whose part holds only its own
        # nuclide's entry, so the split was abandoned and solved whole.
        raw = {'name': 'two', 'nuclides': ['Cs-137', 'Sr-90'],
               'simulation': {'start_time': 0, 'end_time': 50, 'output_points': 11, 'spacing': 'linear',
                              'solver': 'ndf', 'rtol': 1e-8, 'abstol': 1e-12, 'time_unit': 'year'},
               'parameters': [{'name': 'k1', 'value': 0.2}, {'name': 'k2', 'value': 0.05}],
               'compartments': [{'name': 'A', 'initial': '1'}, {'name': 'B', 'initial': '0'},
                                {'name': 'C', 'initial': '0'}],
               'transfers': [{'name': 'AB', 'from': 'A', 'to': 'B', 'rate': 'k1'},
                             {'name': 'BC', 'from': 'B', 'to': 'C', 'rate': 'k2'}],
               'expressions': [{'name': 'E', 'equation': 'k1 * (1 + sin(time))', 'index_lists': ['Radionuclides']}],
               'min_maxes': [{'name': 'PeakE', 'target': 'E', 'operation': 'max', 'index_lists': ['Radionuclides']}]}
        whole = run(with_split(raw, 'off'))
        parted = run(with_split(raw, 'on'), workers=2)
        self.assertTrue(parted.stats['split']['used'], parted.stats['split']['why'])
        # The states to the tolerance; the peak as each part's steps sample it.
        for label in ('C [Cs-137]', 'C [Sr-90]'):
            self.assertLess(float(np.max(np.abs(parted[label] - whole[label]))), 1e-9, label)
        for label in ('PeakE [Cs-137]', 'PeakE [Sr-90]'):
            self.assertTrue(np.allclose(parted[label], whole[label], rtol=1e-3), label)

    def test_a_min_max_of_more_than_one_part_is_solved_whole(self) -> None:
        r = run(with_split(ACROSS, 'on'), workers=2)
        account = r.stats['split']
        self.assertFalse(account['used'])
        self.assertEqual(account['why'],
                         "'PeakTotal' remembers a value read from more than one part, so no part can give it back")
        whole = run(with_split(ACROSS, 'off'))
        self.assertTrue(np.array_equal(r['PeakTotal'], whole['PeakTotal']))

    def test_a_part_switches_on_what_it_names(self) -> None:
        for model in (PINNED, PINNED_IN_SOME):
            with self.subTest(model['name']):
                whole = run(with_split(model, 'off'))
                parted = run(with_split(model, 'on'), workers=2)
                self.assertTrue(parted.stats['split']['used'], parted.stats['split']['why'])
                self.assertLess(worst(whole, parted), 1e-6)

    def test_an_index_off_in_a_list_is_off_in_what_is_some_of_it(self) -> None:
        """Said of the list where it can be switched on; one that the sub-set has not is no index of it."""
        def why(equation: str) -> str:
            model = {'name': 'off', 'simulation': dict(SIM), 'compartments': [{'name': 'C', 'index_lists': ['Wet'], 'initial': '0'}],
                     'index_lists': [{'name': 'Object', 'indices': ['Lake', {'name': 'Mire', 'enabled': False},
                                                                    {'name': 'Sea', 'enabled': False}]},
                                     {'name': 'Wet', 'sub_set_of': 'Object', 'indices': ['Lake', 'Mire']}],
                     'expressions': [{'name': 'E', 'index_lists': [], 'equation': equation}]}
            with self.assertRaises(BuildError) as said:
                build_system(Project(model))
            return str(said.exception)
        self.assertEqual(why('C[Mire]'), "E: 'Mire' is disabled in 'Object', so 'C[Mire]' has no value. Re-enable it, or "
                                         'change this equation.')
        self.assertEqual(why('C[Sea]'), "E: 'Sea' is not an index of any list that 'C' is indexed by (Wet)")

    def test_the_compiled_setting_reaches_the_parts(self) -> None:
        model = example('biosphere')
        # Kept to Python: no part compiled, and none says why not, as a part
        # left at 'auto' would (compiled, or numba missing).
        python = run(with_split(model, 'on'), workers=2, compiled=False)
        self.assertTrue(python.stats['split']['used'], python.stats['split']['why'])
        self.assertIs(python.stats['compiled'], False)
        self.assertNotIn('compiled_why', python.stats)
        if not HAVE_NUMBA:
            return
        # Insisted on: every part compiled. One bin built and run here first,
        # so that the processes find its compiled model on disk rather than
        # all writing it at once.
        project = with_split(model, 'on')
        first = S.bin_jobs(S.plan_split(build_system(project), project, mode='on', workers=2))['jobs'][0]
        part_project, part_system, _ = S.build_part(S.part_model(project.to_json(), first['materials']))
        run(part_project, system=part_system, on_grid=True, compiled=True)
        fast = run(project, workers=2, compiled=True)
        self.assertTrue(fast.stats['split']['used'], fast.stats['split']['why'])
        self.assertIs(fast.stats['compiled'], True)
        self.assertTrue(np.array_equal(np.asarray(fast.y), np.asarray(python.y)))

    @unittest.skipUnless(HAVE_NUMBA, 'needs numba')
    def test_the_series_of_a_compiled_split_are_worked_out_compiled(self) -> None:
        """The whole model's system, on which every series is worked out, was
        never solved in this process: its compiled model is made when a series
        that is not a state is first asked for, and gives the Python passes'
        numbers to the last bit."""
        from kompartment.engine.compiled.model import CompiledModel
        parted = run(with_split(example('biosphere'), 'on'), workers=2, compiled=True)
        self.assertTrue(parted.stats['split']['used'], parted.stats['split']['why'])
        self.assertIs(parted.stats['compiled'], True)
        self.assertIsNone(getattr(parted.system, '_compiled_model', None))
        worked = [o for o in parted.outputs() if o['source'] == 'X']
        self.assertGreater(len(worked), 10)
        compiled = parted.series_many(worked)
        self.assertIsInstance(parted.system._compiled_model, CompiledModel)
        # The Python passes, as a run that was not compiled works them out.
        parted.system._compiled_model = 'kept to the Python passes for the test'
        python = parted.series_many(worked)
        for o, a, b in zip(worked, compiled, python):
            self.assertTrue(np.array_equal(a, b, equal_nan=True), o['label'])
        self.assertTrue(any(np.any(a != 0) for a in compiled))

    @unittest.skipUnless(HAVE_NUMBA, 'needs numba')
    def test_the_whole_model_is_compiled_beside_the_parts(self) -> None:
        """A compiled split starts compiling the whole model in a process of
        its own beside the parts, into the cache; the first series asked for
        waits for it and loads the model from there, compiling nothing."""
        # (As in a process that has not loaded the model's module: it holds that of another
        # model of these chains, however long, through however many compartments.)
        from kompartment.engine.compiled import model as compiled_model
        with tempfile.TemporaryDirectory() as d, mock.patch.dict(os.environ, {'KOMPARTMENT_CACHE': d}), \
                mock.patch.dict(compiled_model._CACHE, clear=True):
            parted = run(with_split(chains(3, 3, 5), 'on'), workers=2, compiled=True)
            self.assertTrue(parted.stats['split']['used'], parted.stats['split']['why'])
            self.assertIs(parted.stats['compiled'], True)
            warming = parted.system._warming
            worked = [o for o in parted.outputs() if o['source'] == 'X']
            self.assertTrue(worked)
            parted.series_many(worked)
            self.assertIsNone(parted.system._warming)
            self.assertEqual(warming.exitcode, 0)
            module = parted.system._compiled_model.module
            for name in ('rhs', 'algebraic_rows'):
                stats = getattr(module, name).stats
                self.assertTrue(stats.cache_hits, name)
                self.assertFalse(stats.cache_misses, name)
            # Once this process has the module, the next run starts no process for it.
            again = run(with_split(chains(3, 3, 6), 'on'), workers=2, compiled=True)
            self.assertTrue(again.stats['split']['used'], again.stats['split']['why'])
            self.assertFalse(hasattr(again.system, '_warming'))

    @unittest.skipUnless(HAVE_NUMBA, 'needs numba')
    def test_a_run_given_up_ends_the_compiling_beside_it(self) -> None:
        for given_up in (False, True):
            began: List[float] = []
            beside = mock.Mock()
            with mock.patch.object(S, '_warm_whole_model', lambda system: setattr(system, '_warming', beside)), \
                    contextlib.suppress(SolverError):
                run(with_split(endless() if given_up else example('biosphere'), 'on'), workers=2, compiled=True,
                    on_progress=lambda f, at: began.append(f) if f > 0 else None,
                    signal=lambda: given_up and bool(began))
            self.assertTrue(began)
            self.assertEqual(beside.terminate.call_count, int(given_up))

    @unittest.skipUnless(HAVE_NUMBA, 'needs numba')
    def test_a_model_and_its_parts_are_compiled_once(self) -> None:
        """numba compiles a text, so a size or a number written into the code
        made it code of its own: every part of a model compiled, seconds each,
        and compiled again when a number changed. The code holds the model's
        shape alone: every bin of several nuclides runs the whole model's --
        or one other, where the code writer sums a small model's flows in
        another way for two nuclides than for four -- and the parts of one
        nuclide, whose equations are written for numbers, share one more."""
        from kompartment.engine.compiled.model import model_source

        def code(model: Any) -> str:
            return model_source(build_system(model if isinstance(model, Project) else Project(model)))[0]

        line = chains(4, 3, 5)
        whole = code(line)
        other = copy.deepcopy(line)
        other['parameters'][1]['value'] = 0.0123
        other['compartments'][0]['initial'] = '3.5e5'
        other['transfers'][0]['rate'] = 'k0 * (1 + 0.75 * sin(time))'
        other['simulation'].update(start_time=10, end_time=3e4, output_points=17, rtol=1e-4, abstol=1e-3)
        again = copy.deepcopy(other)
        again['transfers'][0]['rate'] = 'k0 * (1 + 0.0625 * sin(time))'
        self.assertEqual(code(chains(7, 2, 9)), whole)
        self.assertNotEqual(code(other), whole)          # another equation
        self.assertEqual(code(again), code(other))       # another number in it
        for name, model, processes, others in (('chains', line, 3, 0), ('biosphere', example('biosphere'), 2, 0),
                                               ('waste-packages', example('waste-packages'), 2, 0),
                                               ('landscape', example('landscape'), 2, 1)):
            with self.subTest(name):
                project = with_split(model, 'on')
                plan = S.plan_split(build_system(project), project, mode='on', workers=processes)
                made = {}
                for kind, jobs in (('bins', S.bin_jobs(plan)['jobs']),
                                   ('parts', S.split_work({**plan, 'apart': True})['jobs'])):
                    self.assertGreater(len(jobs), 1)
                    made[kind] = [(len(j['materials']), code(S.build_part(S.part_model(project.to_json(), j['materials']))[0]))
                                  for j in jobs]
                several = {key for some in made.values() for n, key in some if n > 1}
                single = {key for some in made.values() for n, key in some if n == 1}
                self.assertEqual(len(several - {code(project)}), others)
                self.assertLessEqual(len(single), 1)
                self.assertTrue(several)

    def test_the_model_is_handed_over_in_a_file_that_goes_with_the_run(self) -> None:
        with tempfile.TemporaryDirectory() as d, mock.patch.object(tempfile, 'tempdir', d):
            with S.handed_over('{"name": "Å"}') as path:
                self.assertEqual(os.path.dirname(path), d)
                self.assertEqual(Path(path).read_text('utf-8'), '{"name": "Å"}')
            self.assertEqual(os.listdir(d), [])
            with self.assertRaises(KeyError), S.handed_over('x'):
                raise KeyError
            self.assertEqual(os.listdir(d), [])
            # And a job is handed where it is, not what is in it.
            project, handed = with_split(example('biosphere'), 'on'), []
            submit = S.Crew.submit
            with mock.patch.object(S.Crew, 'submit', lambda crew, *job: handed.append(job) or submit(crew, *job)):
                r = run(project, workers=2, compiled=False)
            self.assertTrue(r.stats['split']['used'], r.stats['split']['why'])
            self.assertEqual(os.listdir(d), [])
            self.assertEqual(len(handed), 2)
            self.assertLess(max(len(pickle.dumps(job)) for job in handed), len(json.dumps(project.to_json())) / 4)

    def test_a_stop_is_looked_for_seldom_and_heard_soon(self) -> None:
        """A look takes a lock that all the processes of a run share, and a
        solver asks at every step: with eight of them asking, a sample of a
        small model took three times as long as one nobody could stop."""
        class Stop:
            looks, told = 0, False

            def is_set(self) -> bool:
                self.looks += 1
                return self.told

        self.assertIsNone(S.seldom(None))
        stop = Stop()
        asked = S.seldom(stop)
        self.assertFalse(asked())
        self.assertEqual(stop.looks, 1)                  # the first time at once
        with mock.patch.object(S, 'STOP_ASKED_S', 3600.0):
            stop.told = True
            self.assertFalse(any(asked() for _ in range(1000)))
            self.assertEqual(stop.looks, 1)
        with mock.patch.object(S, 'STOP_ASKED_S', 0.0):
            self.assertTrue(asked())
            self.assertTrue(all(asked() for _ in range(1000)))
            self.assertEqual(stop.looks, 2)              # told, it asks no more
        # And so do a part and a sample's realisations, once at the most with an hour between looks.
        from kompartment.engine import probabilistic as P
        model = example('biosphere')
        for name in ('a part', 'a sample'):
            stop = Stop()
            with self.subTest(name), mock.patch.object(S, 'STOP_ASKED_S', 3600.0), \
                    tempfile.TemporaryDirectory() as d:
                if name == 'a part':
                    path = os.path.join(d, 'model.json')
                    with open(path, 'w', encoding='utf-8') as f:
                        json.dump(Project(model).to_json(), f)
                    with mock.patch.dict(S._WORKER, {'stop': stop}, clear=True):
                        S._part_job(0, ['I-129'], None, None, {'id': 1, 'model': path, 'compiled': False, 'stops': True})
                    self.assertEqual(stop.looks, 2)      # before it begins, and as it solves
                else:
                    with mock.patch.dict(P._SLICE_WORKER, clear=True):
                        P._start_slice_worker(None, Project(model).to_json(), {'iterations': 3, 'seed': 1, 'compiled': False}, stop)
                        P._pool_chunk((0, 3, 0))
                    self.assertEqual(stop.looks, 1)

    def test_progress_and_stop(self) -> None:
        heard: List[Any] = []
        model = example('biosphere')
        r = run(with_split(model, 'on'), workers=4, on_progress=lambda f, at: heard.append((f, at)))
        self.assertTrue(r.stats['split']['used'])
        self.assertTrue(heard)
        self.assertEqual(heard[-1], (1.0, float(model['simulation']['end_time'])))
        for (f0, t0), (f1, t1) in zip(heard, heard[1:]):
            self.assertLessEqual(f0, f1)
            self.assertLessEqual(t0, t1)
        # Of parts solved apart, taken in turn, no clock.
        heard.clear()
        timed = {'solve_ms': 60000.0, 'gain': 3.0}
        with mock.patch.object(S, 'recall', return_value=timed):
            r = run(with_split(model, 'auto'), workers=2, on_progress=lambda f, at: heard.append((f, at)))
        self.assertTrue(r.stats['split']['apart'])
        self.assertEqual(heard[-1][0], 1.0)
        self.assertEqual([f for f, _ in heard], sorted(f for f, _ in heard))
        self.assertTrue(all(math.isnan(at) for _, at in heard), heard)
        # Stopped once it has begun: the parts stop and the run says so.
        for mode, workers, known in (('on', 4, None), ('auto', 2, timed)):
            began: List[float] = []
            long = with_split(model, mode, end_time=model['simulation']['end_time'] * 1000)
            started = time.perf_counter()
            with self.subTest(mode), mock.patch.object(S, 'recall', return_value=known), \
                    self.assertRaises(SolverError) as caught:
                run(long, workers=workers, on_progress=lambda f, at: began.append(f), signal=lambda: bool(began))
            self.assertEqual(caught.exception.code, 'aborted')
            self.assertLess(time.perf_counter() - started, 60)

    def test_how_far_along_parts_taken_in_turn_are(self) -> None:
        """Parts that outnumber the processes, which take them one after
        another, each count by their states; with a process each, all alike.
        With it the slowest one's clock, which is the start until every one has
        begun -- so for parts solved apart, none. The last part to begin is
        held until the others are done and what that comes to has been said,
        the processes being threads of this one."""
        class Threads(cf.ThreadPoolExecutor):
            def __init__(self, max_workers: int, mp_context: Any, initializer: Any, initargs: Any) -> None:
                super().__init__(max_workers, initializer=initializer, initargs=initargs)

        project = with_split(example('landscape'), 'auto')
        system = build_system(project)
        apart = S.plan_split(system, project, mode='auto', workers=2, known={'solve_ms': 60000.0, 'gain': 3.0})
        bins = S.plan_split(system, project, mode='on', workers=3)
        self.assertEqual((apart.get('apart'), len(apart['jobs'])), (True, 3), apart['why'])
        self.assertEqual((bins.get('apart'), len(bins['bins'])), (None, 3), bins['why'])
        sizes = sorted(j['states'] for j in apart['jobs'])
        others = (sizes[1] + sizes[2]) / sum(sizes)
        self.assertGreater(others, 0.7)
        part_job = S._part_job
        for plan, processes, share in ((apart, 1, others), (bins, 1, others), (bins, 3, 2 / 3)):
            begun, said = itertools.count(1), threading.Event()
            heard: List[Any] = []

            def held(*args: Any) -> Any:
                if next(begun) == 3:
                    said.wait(60)
                return part_job(*args)

            def hear(fraction: float, at: float) -> None:
                heard.append((fraction, at))
                if fraction == share:
                    said.set()

            with self.subTest(apart=plan is apart, processes=processes), mock.patch.dict(S._WORKER), \
                    mock.patch('concurrent.futures.ProcessPoolExecutor', Threads), \
                    mock.patch.object(S, '_part_job', held):
                S.run_split(project, system, plan, workers=processes, on_progress=hear, compiled=False)
                clocks = [at for fraction, at in heard if fraction == share]
                self.assertTrue(clocks, heard)
                if plan is apart:
                    self.assertTrue(all(math.isnan(at) for _, at in heard), heard)
                else:
                    self.assertEqual(set(clocks), {float(system.start_time)})
                self.assertEqual(heard[-1][0], 1.0)
                self.assertEqual([f for f, _ in heard], sorted(f for f, _ in heard))

    def test_a_script_needs_no_main_guard(self) -> None:
        """The processes load this package and nothing of the caller's: a
        script with no ``if __name__ == '__main__':`` guard is not run again
        in each of them, and one piped in, with no file to load, is split all
        the same."""
        with tempfile.TemporaryDirectory() as tmp:
            marker = os.path.join(tmp, 'ran')
            script = ('import sys\n'
                      f'sys.path.insert(0, {str(PACKAGE)!r})\n'
                      f'open({marker!r}, "a").write("top level\\n")\n'
                      'import kompartment as kp\n'
                      f'res = kp.run({str(EXAMPLES_DIR / "biosphere.json")!r}, split="on")\n'
                      'print(res.stats["split"]["used"], res.stats["split"].get("parts"))\n')
            path = os.path.join(tmp, 'unguarded.py')
            with open(path, 'w', encoding='utf-8') as f:
                f.write(script)
            for how in ('a file', 'a pipe'):
                with self.subTest(how):
                    with open(marker, 'w', encoding='utf-8'):
                        pass
                    command = [sys.executable, path] if how == 'a file' else [sys.executable, '-']
                    proc = subprocess.run(command, input=None if how == 'a file' else script, capture_output=True,
                                          text=True, timeout=600)
                    self.assertEqual(proc.returncode, 0, proc.stderr)
                    self.assertEqual(proc.stdout.split(), ['True', '4'], proc.stderr)
                    with open(marker, encoding='utf-8') as f:
                        self.assertEqual(f.read(), 'top level\n')

    def test_what_auto_learns_is_kept_for_the_next_process(self) -> None:
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, 'split-memory.json')
            with mock.patch.object(S, 'memory_path', return_value=Path(path)), \
                    mock.patch.object(S, '_MEMORY_READ', [False]):
                run(Project(example('biosphere')))
                self.assertTrue(os.path.isfile(path))
                with open(path, encoding='utf-8') as f:
                    kept = json.load(f)
                self.assertEqual(len(kept), 1)
                key, entry = next(iter(kept.items()))
                self.assertIn('|compiled|' if HAVE_NUMBA else '|python|', key)
                self.assertGreater(entry['solve_ms'], 0)
                # A process that starts afresh reads it before it plans.
                S._MEMORY.clear()
                S._MEMORY_READ[0] = False
                again = run(Project(example('biosphere')))
                self.assertRegex(again.stats['split']['why'], r'^a whole solve takes \d+ ms, too short')
                # Kept apart by path: the Python path has not been timed.
                python = run(Project(example('biosphere')), compiled=False)
                if HAVE_NUMBA:
                    self.assertIn('before a run has been timed', python.stats['split']['why'])

    def test_a_measurement_written_by_hand_as_anything_but_a_number_is_not_known(self) -> None:
        # Close: within a quarter; one that is not a number is unknown, and close only to another.
        self.assertTrue(S._close(None, None) and not S._close(None, 1.0))
        self.assertTrue(S._close(100.0, 125.0) and not S._close(100.0, 134.0) and S._close(0, 0.0))
        self.assertTrue(S._close('x', None) and S._close(True, [1]))
        self.assertTrue(not S._close('x', 1.0) and not S._close(True, 1))
        bad = {'solve_ms': 'fast', 'gain': 'x', 'split_ms': {}, 'start_ms': None, 'build_fixed': [1], 'when': 'then'}
        project = Project(example('biosphere'))
        untimed = '16 states, too few to be worth dividing before a run has been timed'
        self.assertEqual(S.plan_split(build_system(project), project, workers=4, known=bad)['why'], untimed)
        # A file whose entry for the model holds such things: planned as a model never timed,
        # solved, and what it measured written over the entry.
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, 'split-memory.json')
            with mock.patch.object(S, 'memory_path', return_value=Path(path)), \
                    mock.patch.object(S, '_MEMORY_READ', [False]), mock.patch.object(S, '_MEMORY', {}):
                run(Project(example('biosphere')))
                with open(path, encoding='utf-8') as f:
                    (key,) = json.load(f)
                with open(path, 'w', encoding='utf-8') as f:
                    json.dump({key: bad}, f)
                S._MEMORY.clear()
                S._MEMORY_READ[0] = False
                again = run(Project(example('biosphere')))
                self.assertEqual(again.stats['split']['why'], untimed)
                with open(path, encoding='utf-8') as f:
                    self.assertIsInstance(json.load(f)[key]['solve_ms'], float)

    @unittest.skipUnless(HAVE_NUMBA, 'needs numba')
    def test_a_run_that_went_to_python_is_not_kept_as_compiled(self) -> None:
        """A run asked to compile whose model -- or one of whose parts -- went
        to the Python path measured neither path: auto keeps nothing of it."""
        from kompartment.engine.compiled import NotCompiled
        from kompartment.engine.compiled import run as compiled_run

        def refuse(*args: Any, **kwargs: Any) -> Any:
            raise NotCompiled('turned down for the test')

        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, 'split-memory.json')
            with mock.patch.object(S, 'memory_path', return_value=Path(path)), \
                    mock.patch.object(S, '_MEMORY_READ', [False]), mock.patch.object(S, '_MEMORY', {}):
                with mock.patch.object(compiled_run, 'prepare', refuse):
                    r = run(Project(example('biosphere')))
                self.assertIs(r.stats['compiled'], False)
                self.assertEqual(r.stats['compiled_why'], 'turned down for the test')
                self.assertEqual(S._MEMORY, {})
                self.assertFalse(os.path.isfile(path))
                # Compiled, it is kept.
                run(Project(example('biosphere')))
                self.assertEqual([k.split('|')[-2] for k in S._MEMORY], ['compiled'])

        class Ran:
            stats: Dict[str, Any] = {}

        for ran, compiling, kept in ((True, True, True), (False, True, False), (False, False, True),
                                     (True, False, False), (None, True, True)):
            Ran.stats = {} if ran is None else {'compiled': ran}
            self.assertIs(S._ran_as(Ran, compiling), kept, (ran, compiling))

    def test_compiling_is_not_counted_as_solving(self) -> None:
        r = run(Project(example('biosphere')))
        self.assertGreaterEqual(r.compile_ms, 0.0)
        self.assertLessEqual(r.compile_ms, r.timing['solve_ms'])
        self.assertNotIn('compile_ms', r.timing)   # what a saved run carries is the application's
        # What auto learns of the whole is the work alone: a model compiled anew, whose compiling takes
        # a hundred times its solve, is not remembered as a long one.
        self.assertGreater(r.worked_ms, 0.0)
        self.assertLessEqual(r.worked_ms + r.compile_ms, r.timing['solve_ms'])
        (entry,) = S._MEMORY.values()
        self.assertEqual(entry['solve_ms'], r.worked_ms)
        # Nor is what the solver's own loop took, which the first step has compiled, or loaded.
        from kompartment.engine import compiled

        class Told(compiled.Stretch):
            def read(self) -> Any:
                super().read()
                self.compiled_ms, self.loaded_ms, self.worked_ms = 1e6, 2e5, 3.0
                return self

        with mock.patch.object(compiled, 'Stretch', Told):
            first = run(Project(example('biosphere')))
        self.assertGreaterEqual(first.compile_ms, 1.2e6)
        self.assertEqual(first.worked_ms, 3.0)

    def test_the_whole_is_estimated_by_what_its_own_path_repeats_of_a_step(self) -> None:
        for compiled, shared in ((False, None), *([(True, S.SHARED_COMPILED)] if HAVE_NUMBA else [])):
            with mock.patch.object(S, 'whole_solve_ms', wraps=S.whole_solve_ms) as asked:
                r = run(with_split(example('biosphere'), 'on'), workers=2, compiled=compiled)
            self.assertTrue(r.stats['split']['used'], r.stats['split']['why'])
            self.assertEqual([call.args[3] for call in asked.call_args_list], [shared])

    def test_auto_is_the_default_and_learns(self) -> None:
        model = example('biosphere')
        first = run(Project(model))
        self.assertEqual(first.stats['split'], {
            'used': False, 'mode': 'auto', 'predicted': first.stats['split']['predicted'],
            'why': '16 states, too few to be worth dividing before a run has been timed'})
        again = run(Project(model))
        self.assertFalse(again.stats['split']['used'])
        self.assertRegex(again.stats['split']['why'], r'^a whole solve takes \d+ ms, too short to be worth dividing$')

    def test_not_split_in_a_worker_process_or_with_the_system_given(self) -> None:
        with mock.patch.object(S, '_in_worker_process', return_value=True):
            r = run(with_split(example('biosphere'), 'on'), workers=4)
        self.assertFalse(r.stats['split']['used'])
        self.assertEqual(r.stats['split']['why'], 'this run is itself in a worker process, which does not start more')
        project = with_split(example('biosphere'), 'on')
        self.assertNotIn('split', run(project, system=build_system(project)).stats)

    def test_a_split_that_does_not_add_up_is_solved_whole(self) -> None:
        def broken(*args: Any, **kwargs: Any) -> Any:
            raise RuntimeError('the parts came back on different output times')

        model = example('biosphere')
        with mock.patch.object(S, 'run_split', broken):
            r = run(with_split(model, 'on'), workers=4)
        self.assertFalse(r.stats['split']['used'])
        self.assertEqual(r.stats['split']['why'],
                         'tried, and solved whole instead: the parts came back on different output times')
        self.assertLess(worst(run(with_split(model, 'off')), r), 1e-12)


def still_there(pids: Any, within: float = 15.0) -> List[int]:
    """Those of some processes that have not ended ``within`` so many seconds (one that has, and
    that nobody has asked about, is a zombie)."""
    left = [int(pid) for pid in pids]
    until = time.monotonic() + within
    while left:
        said = subprocess.run(['ps', '-o', 'pid=,stat=', '-p', ','.join(map(str, left))], capture_output=True,
                              text=True).stdout.split('\n')
        left = [int(line.split()[0]) for line in said if line.split() and not line.split()[1].startswith('Z')]
        if time.monotonic() > until:
            break
        time.sleep(0.05)
    return left


class KeptProcesses(unittest.TestCase):
    """A split run's processes kept for the next one (``keep_crew``), as the
    engine behind the page keeps them."""

    def setUp(self) -> None:
        patcher = mock.patch.dict(S._MEMORY, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        S.keep_crew(60.0)
        self.addCleanup(S.let_crew_go)
        (self.crew,) = S._KEPT

    def pids(self) -> List[int]:
        return sorted(self.crew._pool._processes)

    def test_run_after_run_in_the_same_processes(self) -> None:
        """Each is the run it is in processes of its own, to the bit, whatever
        the processes ran before it: another model, or the same with another
        number in it. What starting them added is kept from the run that did."""
        bio, line = example('biosphere'), chains(3, 3, 4)
        longer = with_split(bio, 'on', end_time=2 * bio['simulation']['end_time'])
        runs = [(with_split(bio, 'on'), 3), (with_split(line, 'on'), 2), (longer, 3), (with_split(bio, 'on'), 3)]
        with mock.patch.object(S, '_KEPT', []):
            alone = [run(model, workers=n, compiled=False) for model, n in runs]
        self.assertFalse(np.array_equal(np.asarray(alone[0].y), np.asarray(alone[2].y)))
        S._MEMORY.clear()
        seen, starts = [], []
        for (model, n), own in zip(runs, alone):
            r = run(model, workers=n, compiled=False)
            self.assertTrue(r.stats['split']['used'], r.stats['split']['why'])
            self.assertTrue(np.array_equal(np.asarray(r.y), np.asarray(own.y)))
            self.assertEqual([j['nsteps'] for j in r.stats['split']['jobs']],
                             [j['nsteps'] for j in own.stats['split']['jobs']])
            seen.append(self.pids())
            starts.append([e['start_ms'] for e in S._MEMORY.values()])
        self.assertEqual(len(seen[0]), 3)
        self.assertEqual(seen, [seen[0]] * 4)
        self.assertGreater(starts[0][0], 0)
        self.assertEqual(starts, [starts[0], [starts[0][0], None], [starts[0][0], None], [starts[0][0], None]])

    def test_they_are_let_go_when_no_run_has_come(self) -> None:
        timers: List[Any] = []

        class Timer:
            def __init__(self, seconds: float, then: Any) -> None:
                self.seconds, self.then, self.on = seconds, then, False
                timers.append(self)

            def start(self) -> None:
                self.on = True

            def cancel(self) -> None:
                self.on = False

        model = with_split(example('biosphere'), 'on')
        with mock.patch.object(S.threading, 'Timer', Timer):
            run(model, workers=2, compiled=False)
            first = self.pids()
            self.assertEqual([(x.seconds, x.on) for x in timers], [(60.0, True)])
            run(model, workers=2, compiled=False)
            self.assertEqual([x.on for x in timers], [False, True])
            self.assertEqual(self.pids(), first)
            # Too late: a run has them.
            self.assertTrue(self.crew.begin(2))
            timers[1].then()
            self.assertEqual(self.pids(), first)
            self.crew.end([], True)
            self.assertEqual(len(still_there(first, 0)), 2)
            timers[-1].then()
            self.assertIsNone(self.crew._pool)
            self.assertEqual(still_there(first), [])
            r = run(model, workers=2, compiled=False)
        self.assertTrue(r.stats['split']['used'], r.stats['split']['why'])
        self.assertFalse(set(self.pids()) & set(first))
        last = self.pids()
        S.let_crew_go()
        self.assertEqual((S._KEPT, still_there(last)), ([], []))

    def test_a_stopped_run_leaves_them_to_the_next(self) -> None:
        model = with_split(example('biosphere'), 'on')
        first = run(model, workers=2, compiled=False)
        # (Three times: on a machine with much else to do a process may be so late to hear that it goes.)
        for _ in range(3):
            pids, began = self.pids(), []
            with self.assertRaises(SolverError) as caught:
                run(with_split(endless(), 'on'), workers=2, compiled=False,
                    on_progress=lambda f, at: began.append(f) if f > 0 else None, signal=lambda: bool(began))
            self.assertEqual(caught.exception.code, 'aborted')
            kept = self.crew._pool is not None
            again = run(model, workers=2, compiled=False)
            self.assertTrue(again.stats['split']['used'], again.stats['split']['why'])
            self.assertTrue(np.array_equal(np.asarray(again.y), np.asarray(first.y)))
            if kept:
                break
        self.assertTrue(kept)
        self.assertEqual(self.pids(), pids)

    def test_one_that_does_not_hear_a_stop_is_ended_and_the_next_run_has_others(self) -> None:
        """What a process is building or compiling hears nothing. It is not
        waited for: the crew goes with it, and the next run starts another."""
        self.assertTrue(self.crew.begin(2))
        deaf = self.crew._pool.submit(time.sleep, 300)
        while not deaf.running():
            time.sleep(0.01)
        pids, told = self.pids(), time.monotonic()
        self.crew.end([deaf], False)
        self.assertLess(time.monotonic() - told, 30)
        self.assertIsNone(self.crew._pool)
        self.assertEqual(still_there(pids), [])
        r = run(with_split(example('biosphere'), 'on'), workers=2, compiled=False)
        self.assertTrue(r.stats['split']['used'], r.stats['split']['why'])
        # So with one that was late: the others may be about to end.
        with mock.patch.object(S, 'STOP_GRACE_S', 0.0):
            self.assertTrue(self.crew.begin(2))
            self.crew.end([], False)
        self.assertIsNone(self.crew._pool)

    def test_one_that_is_gone_is_no_matter_to_the_next_run(self) -> None:
        model = with_split(example('biosphere'), 'on')
        run(model, workers=2, compiled=False)
        pids = self.pids()
        os.kill(pids[0], signal.SIGKILL)
        until = time.monotonic() + 30
        while not self.crew._pool._broken and time.monotonic() < until:
            time.sleep(0.01)
        r = run(model, workers=2, compiled=False)
        self.assertTrue(r.stats['split']['used'], r.stats['split']['why'])
        self.assertFalse(set(self.pids()) & set(pids))

    def test_they_are_let_go_for_now_where_their_memory_is_wanted(self) -> None:
        model = with_split(example('biosphere'), 'on')
        run(model, workers=2, compiled=False)
        first = self.pids()
        S.let_crew_rest()
        self.assertEqual((still_there(first), S._KEPT), ([], [self.crew]))
        run(model, workers=2, compiled=False)
        second = self.pids()
        self.assertEqual((len(second), set(second) & set(first)), (2, set()))
        # Not from under a run that has them.
        self.assertTrue(self.crew.begin(2))
        S.let_crew_rest()
        self.assertEqual(self.pids(), second)
        self.crew.end([], True)

    def test_a_run_of_fewer_has_no_more(self) -> None:
        """Where its parts outnumber its processes, and would each find one; and where the memory
        has room for no more, whichever took them."""
        bio, timed = example('biosphere'), {'solve_ms': 60000.0, 'split_ms': 20000.0, 'start_ms': 1.0}
        run(with_split(bio, 'on'), workers=4, compiled=False)
        first = self.pids()
        self.assertEqual(len(first), 4)
        with mock.patch.object(S, 'recall', return_value=timed):
            apart = run(with_split(bio, 'auto'), workers=2, compiled=False)
        self.assertEqual((apart.stats['split']['apart'], len(apart.stats['split']['jobs'])), (True, 4))
        second = self.pids()
        self.assertEqual((len(second), set(second) & set(first)), (2, set()))
        run(with_split(bio, 'on'), workers=2, compiled=False)
        self.assertEqual(self.pids(), second)
        run(with_split(bio, 'on'), workers=4, compiled=False)
        self.assertEqual(len(self.pids()), 4)
        with mock.patch.object(S, '_room_for', return_value=3) as asked:
            capped = run(with_split(bio, 'on'), workers=4, compiled=False)
        (characters, states, times), _ = asked.call_args
        self.assertEqual((characters, states, times),
                         (len(json.dumps(with_split(bio, 'on').to_json())), 16, len(capped.t)))
        account = capped.stats['split']
        self.assertEqual((account['workers'], len(self.pids())), (3, 3))
        self.assertTrue(account['why'].endswith(' on 3 cores, as many as the machine’s memory allows for a model this '
                                                'size'), account['why'])
        self.assertTrue(np.array_equal(np.asarray(capped.y),
                                       np.asarray(run(with_split(bio, 'on'), workers=3, compiled=False).y)))
        with mock.patch.object(S, '_room_for', return_value=1):
            whole = run(with_split(bio, 'on'), workers=4, compiled=False)
        self.assertEqual((whole.stats['split']['used'], whole.stats['split']['why']),
                         (False, 'a model this size leaves room for one process in the machine’s memory'))

    def test_what_a_part_left_is_let_go_of_while_a_process_waits(self) -> None:
        class Ring:
            pass

        ring = Ring()
        ring.itself = ring  # type: ignore[attr-defined]
        left = weakref.ref(ring)
        del ring
        self.addCleanup(gc.enable)
        gc.disable()
        with mock.patch.dict(S._WORKER, {}, clear=True):
            S._tidy()
            with mock.patch.object(S, '_part_job', side_effect=lambda *job: (S._tidy(), S._WORKER['done'], job)):
                self.assertEqual(S._take_part(3, 'A'), (None, None, (3, 'A')))
            S._tidy()
            self.assertIsNotNone(left())
            S._WORKER['done'] -= 1.5
            S._tidy()
            self.assertIsNone(left())
            self.assertIsNone(S._WORKER['done'])
        # And a process does it by itself.
        run(with_split(example('biosphere'), 'on'), workers=2, compiled=False)
        done = "__import__('sys').modules['kompartment.engine.split']._WORKER['done']"
        self.assertIsNotNone(self.crew._pool.submit(eval, done).result())
        until = time.monotonic() + 30
        while self.crew._pool.submit(eval, done).result() is not None and time.monotonic() < until:
            time.sleep(0.1)
        self.assertIsNone(self.crew._pool.submit(eval, done).result())

    def test_a_run_beside_another_has_its_own(self) -> None:
        self.assertTrue(self.crew.begin(1))
        other = S._crew_for(1)
        self.assertIsNot(other, self.crew)
        self.assertIsNone(other.idle_s)
        self.assertEqual(other.submit.__self__, other)
        other.end([], True)
        self.assertIsNone(other._pool)
        self.crew.end([], True)
        self.assertIs(S._crew_for(1), self.crew)
        self.crew.end([], True)

    def test_what_the_run_before_said_last_is_not_this_ones(self) -> None:
        heard: List[float] = []
        model = with_split(example('biosphere'), 'auto')
        with mock.patch.object(S, 'recall', return_value={'solve_ms': 60000.0, 'split_ms': 20000.0, 'start_ms': 1.0}):
            run(model, workers=2, compiled=False)
            # The processes have something else to do first, so that no part says where it is over it.
            for _ in range(2):
                self.crew._pool.submit(time.sleep, 2.0)
            self.crew.heard.put((self.crew.run, 0, 0.75, 1.0))
            time.sleep(0.2)
            run(model, workers=2, compiled=False, on_progress=lambda f, at: heard.append(f))
        self.assertEqual((heard[0], heard[-1]), (0.0, 1.0))

    def test_a_part_handed_over_before_a_stop_and_taken_after_is_not_begun(self) -> None:
        stop = threading.Event()
        stop.set()
        told = {'id': 1, 'model': os.path.join(tempfile.gettempdir(), 'no such model.json'), 'stops': True}
        with mock.patch.dict(S._WORKER, {'stop': stop}, clear=True):
            with self.assertRaises(SolverError) as caught:
                S._part_job(0, ['I-129'], None, None, told)
            self.assertEqual(caught.exception.code, 'aborted')
            # Begun, it reads its model.
            with self.assertRaises(FileNotFoundError):
                S._part_job(0, ['I-129'], None, None, {**told, 'stops': False})


def endless() -> Dict[str, Any]:
    """A model of four parts that is never done: its rates swing, and every
    swing takes the solver some steps, for as long as there is something for
    them to move, which an inflow sees to."""
    model = chains(4, 3, 3)
    model['inflows'] = [{'name': 'In', 'to': 'C0', 'rate': '1e6', 'index_lists': ['Radionuclides']}]
    for flow in model['transfers']:
        flow['rate'] = f"{flow['rate']} * (1 + sin(time))"
    model['simulation'].update(end_time=1e12, spacing='linear', max_steps=10 ** 12)
    model['parameters'][0]['pdf'] = {'kind': 'unif', 'params': {'min': 0.09, 'max': 0.11}}
    return model


class ProcessesEndWithTheirRun(unittest.TestCase):
    """What a run in several processes leaves behind when its own process goes
    before it is done: nothing. The run is a script's, told of once its
    processes solve."""

    # (Started from a script in the background, these tests would hand on an interrupt switched off.)
    RUN = """import json, multiprocessing, signal, sys
signal.signal(signal.SIGINT, signal.default_int_handler)
sys.path.insert(0, {package!r})
from kompartment.engine.probabilistic import run_probabilistic
from kompartment.engine.project import Project
from kompartment.engine.runner import run
model = json.load(open({path!r}))
told = []
def hear(*said):
    if said[-1] and not told:
        told.append(1)
        print(*[p.pid for p in multiprocessing.active_children()], flush=True)
{call}
"""
    SPLIT = "run(Project(model), workers=2, on_progress=lambda fraction, at: hear(fraction))"
    SAMPLE = "run_probabilistic(model, iterations=4, workers=2, on_part=hear)"

    def script(self, call: str) -> Any:
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        path = os.path.join(d.name, 'model.json')
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(with_split(endless(), 'on').to_json(), f)
        proc = subprocess.Popen([sys.executable, '-B', '-c', self.RUN.format(package=str(PACKAGE), path=path, call=call)],
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, start_new_session=True)
        self.addCleanup(proc.stderr.close)
        self.addCleanup(proc.stdout.close)
        self.addCleanup(lambda: proc.poll() is None and proc.kill())
        pids = [int(pid) for pid in proc.stdout.readline().split()]
        # The run is never done: what a failed test has found left is not to go on for good.
        self.addCleanup(lambda: still_there(pids, 0) and os.killpg(proc.pid, signal.SIGKILL))
        self.assertGreaterEqual(len(pids), 2, proc.stderr.read() if not pids else '')
        self.assertEqual(sorted(still_there(pids, 0)), sorted(pids))
        return proc, pids

    def test_when_it_is_killed(self) -> None:
        for name, call in (('a run in parts', self.SPLIT), ('a sample', self.SAMPLE)):
            with self.subTest(name):
                proc, pids = self.script(call)
                proc.kill()
                proc.wait()
                self.assertEqual(still_there(pids), [])

    @unittest.skipUnless(hasattr(signal, 'pthread_sigmask'), 'an interrupt cannot be held back here')
    def test_an_interrupt_waits_while_processes_are_started_or_let_go(self) -> None:
        def held() -> bool:
            return signal.SIGINT in signal.pthread_sigmask(signal.SIG_BLOCK, [])

        self.assertFalse(held())
        was = signal.signal(signal.SIGINT, signal.default_int_handler)
        self.addCleanup(signal.signal, signal.SIGINT, was)
        reached = []
        with self.assertRaises(KeyboardInterrupt), S._undisturbed():
            signal.pthread_kill(threading.get_ident(), signal.SIGINT)
            time.sleep(0.05)
            reached.append(held())
        self.assertEqual((reached, held()), ([True], False))
        # So it does as they are let go of,
        crew, letting = S.Crew(), []
        crew._pool, crew.heard = mock.Mock(), mock.Mock()
        crew._pool.shutdown.side_effect = lambda **how: letting.append((held(), how['wait']))
        crew.close()
        self.assertEqual(letting, [(True, True)])
        # and as they are started, the first of a program's included, for as long as they are there.
        ask = ('import signal\nfrom kompartment.engine.split import _undisturbed\nimport multiprocessing as mp\n'
               'with _undisturbed():\n    p = mp.get_context("spawn").Process(target=print)\n    p.start()\n'
               '    print(signal.SIGINT in signal.pthread_sigmask(signal.SIG_BLOCK, []), flush=True)\np.join()\n')
        said = subprocess.run([sys.executable, '-B', '-c', ask], capture_output=True, text=True, timeout=120,
                              env={**os.environ, 'PYTHONPATH': str(PACKAGE)})
        self.assertEqual((said.stdout.split(), said.stderr), (['True'], ''))
        S.keep_crew(60.0)
        self.addCleanup(S.let_crew_go)
        run(with_split(example('biosphere'), 'on'), workers=2, compiled=False)
        told = S._KEPT[0]._pool.submit(signal.pthread_sigmask, signal.SIG_BLOCK, []).result()
        self.assertIn(signal.SIGINT, told)
        self.assertFalse(held())

    def test_when_it_is_interrupted_from_the_keyboard(self) -> None:
        # Which every process of the terminal is: only the script's own says so.
        proc, pids = self.script(self.SPLIT)
        os.killpg(proc.pid, signal.SIGINT)
        said = proc.communicate(timeout=60)[1]
        self.assertNotEqual(proc.returncode, 0)
        self.assertEqual(said.count('Traceback'), 1, said)
        self.assertIn('KeyboardInterrupt', said)
        self.assertEqual(still_there(pids), [])


@unittest.skipUnless(os.environ.get('KOMPARTMENT_SPLIT_TIMING'), 'set KOMPARTMENT_SPLIT_TIMING=1 for the timing')
class Timing(unittest.TestCase):
    def test_independent_chains(self) -> None:
        model = chains(16, 12, 150, points=300, rtol=1e-8)
        started = time.perf_counter()
        whole = run(with_split(model, 'off'))
        whole_s = time.perf_counter() - started
        lines = [f"{len(model['nuclides'])} nuclides x {len(model['compartments'])} compartments = "
                 f"{whole.system.layout.nstate:,} states, {os.cpu_count()} cores",
                 f"  whole: {whole_s:.2f} s (build {whole.timing['build_ms']:.0f} ms, "
                 f"solve {whole.timing['solve_ms']:.0f} ms, {whole.stats['nsteps']} steps)"]
        ref = np.asarray(whole.y)
        for workers in (2, 4, 8, os.cpu_count() or 1):
            started = time.perf_counter()
            parted = run(with_split(model, 'on'), workers=workers)
            split_s = time.perf_counter() - started
            jobs = parted.stats['split']['jobs']
            # Every state, against the largest: the far end of the line holds
            # amounts at the absolute tolerance, which agree only to it.
            off = float(np.max(np.abs(np.asarray(parted.y) - ref)) / np.max(np.abs(ref)))
            lines.append(f"  split on {workers}: {split_s:.2f} s, {whole_s / split_s:.2f}x "
                         f"(solve wall {parted.stats['split']['wallMs']:.0f} ms; parts: build "
                         f"{min(j['buildMs'] for j in jobs):.0f}-{max(j['buildMs'] for j in jobs):.0f} ms, solve "
                         f"{min(j['solveMs'] for j in jobs):.0f}-{max(j['solveMs'] for j in jobs):.0f} ms, "
                         f"{min(j['nsteps'] for j in jobs)}-{max(j['nsteps'] for j in jobs)} steps; "
                         f"worst {off:.1e} of the peak)")
            self.assertLess(off, 1e-6)
        print('\n' + '\n'.join(lines))


if __name__ == '__main__':
    unittest.main()
