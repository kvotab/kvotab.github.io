"""A run that meets a value that is not a number says where it starts, in the
application's words (``engine/nonfinite.py``, ``src/sim/nonfinite.js``); the
warnings at the start of a run say the same before one; and the seeds of the
blocks that remember are worked out until they settle."""

from __future__ import annotations

import copy
import math
import os
import random
import re
import unittest
from typing import Any, Dict, List

from helpers import needs_app
from test_engine_lang import engine

from kompartment.engine.atstart import values_at_start
from kompartment.engine.builder import BuildError
from kompartment.engine.project import Project
from kompartment.engine.runner import run
from kompartment.engine.solvers import SolverError

SIMULATION = {'start_time': 0, 'end_time': 10, 'output_points': 3, 'spacing': 'linear', 'solver': 'ndf',
              'rtol': 1e-6, 'abstol': 1e-9, 'time_unit': 'year'}

#: Packages that may crack: none have, and the concentration in them is 0/0.
CRACKED: Dict[str, Any] = {
    'name': 'cracked packages', 'nuclides': ['Cs-137', 'Sr-90'], 'simulation': SIMULATION,
    'index_lists': [{'name': 'Radionuclides', 'for_contaminants': True,
                     'indices': [{'name': 'Cs-137'}, {'name': 'Sr-90'}]}],
    'parameters': [{'name': 'N_cracked', 'value': 0}, {'name': 'V', 'value': 2}, {'name': 'limit', 'value': 100}],
    'compartments': [{'name': 'Waste', 'initial': '0', 'index_lists': ['Radionuclides']},
                     {'name': 'Wall', 'initial': '0', 'index_lists': ['Radionuclides']}],
    'expressions': [
        {'name': 'C_waste', 'equation': 'min(Waste/(V*N_cracked), limit)', 'index_lists': ['Radionuclides']},
        {'name': 'C_out', 'equation': 'Wall/(V*N_cracked)', 'index_lists': ['Radionuclides']},
    ],
    'transfers': [{'name': 'Diffusion', 'from': 'Waste', 'to': 'Wall', 'rate': 'N_cracked*C_waste',
                   'multiply_by_donor': False, 'index_lists': ['Radionuclides']}],
    'inflows': [],
}

#: What the engines say of it, word for word (test/run.js holds the same).
CRACKED_SAYS = ('The simulation produced a value that is not a number at t=0. It starts in C_waste '
                '[Radionuclides=Cs-137] (and 1 more of its indices): Waste/(V*N_cracked) comes to 0/0, with Waste = 0, '
                'V = 2 and N_cracked = 0. It reaches 2 compartments, 4 states in all: Waste and Wall, through the '
                'transfer Diffusion.')

STOPS = ('Comes to NaN at the start at Radionuclides=Cs-137 (and 1 more of its indices): Waste/(V*N_cracked) comes to '
         '0/0, with Waste = 0, V = 2 and N_cracked = 0. The run reads it, through the transfer Diffusion, so it will '
         'stop at its first step.')
GOES_ON = ('Comes to NaN at the start at Radionuclides=Cs-137 (and 1 more of its indices): Wall/(V*N_cracked) comes to '
           '0/0, with Wall = 0, V = 2 and N_cracked = 0. Only results read it, so a run goes on, with these values at '
           'its first point.')


_LIST = ['Radionuclides']
#: Settings without an end: plug flow in a rock with no bottom, which an equation says, and packages that never stop
#: failing (test/run.js holds the same).
ENDLESS: Dict[str, Any] = {
    'name': 'without an end', 'nuclides': ['I-129'],
    'simulation': {**SIMULATION, 'end_time': 20},
    'index_lists': [{'name': 'Radionuclides', 'for_contaminants': True, 'indices': [{'name': 'I-129'}]}],
    'compartments': [{'name': 'Sea', 'initial': '0', 'index_lists': _LIST}],
    'expressions': [{'name': 'Endless', 'equation': '1/0', 'index_lists': []}],
    'farfields': [{'name': 'Rock', 'index_lists': _LIST, 'method': 'semi-analytical', 'surface': 'f', 'tw': '10',
                   'f': '1e4', 'pe': '1/0', 'pen_dep': 'Endless', 'kd_f': '0', 'kd_m': '1e-3', 'de_m': '1e-6',
                   'eps_m': '0.0018', 'rho_m': '2700'}],
    'waste_packages': [{'name': 'Cans', 'index_lists': _LIST, 'inventory': '1', 'irf': '0.1',
                        'degradation_rate': '0.01', 'failure': 'exponential', 'fail_start': '-1/0',
                        'fail_rate': '0.01'}],
    'events': [{'name': 'Quake', 'timing': 'poisson', 'rate': '0.01', 'from': '5', 'until': '1/0',
                'actions': [{'kind': 'move', 'from': 'Sea', 'to': None, 'fraction': '0.5'}]}],
    'inflows': [{'name': 'In', 'to': 'Rock', 'rate': '1', 'index_lists': _LIST}],
    'transfers': [{'name': 'Release', 'from': 'Rock', 'to': 'Sea', 'rate': 'Rock', 'multiply_by_donor': False,
                   'index_lists': _LIST},
                  {'name': 'Leak', 'from': 'Cans', 'to': 'Sea', 'rate': 'Cans', 'multiply_by_donor': False,
                   'index_lists': _LIST}],
    'parameters': [],
}


def endless(packages: Dict[str, Any] = {}, event: Dict[str, Any] = {}, inflow: Dict[str, Any] = {}) -> Dict[str, Any]:
    m = copy.deepcopy(ENDLESS)
    m['waste_packages'][0].update(packages)
    m['events'][0].update(event)
    m['inflows'][0].update(inflow)
    return m


#: A snapshot of a division by zero, which the run goes on from once its trigger has fired.
def after_a_trigger(solver: str) -> Dict[str, Any]:
    return {
        'name': 'after a trigger', 'simulation': {**SIMULATION, 'solver': solver}, 'parameters': [], 'inflows': [],
        'compartments': [{'name': 'A', 'initial': '1'}, {'name': 'B', 'initial': '0'}], 'expressions': [],
        'triggers': [{'name': 'T', 'first': 'time()', 'second': '3', 'direction': 'rising'}],
        'snapshots': [{'name': 'Then', 'target': '1/(A - A)', 'initial': '1', 'event': 'T'}],
        'transfers': [{'name': 'Out', 'from': 'A', 'to': 'B', 'rate': '0.01*Then'}]}


def holed(rng: random.Random) -> Dict[str, Any]:
    """A small model drawn at random whose equations divide by nought, take the logarithm of it, or read one that does,
    and what reads them: flows, plainly or behind a ``min()`` or a condition; a peak; and results only."""
    def lists() -> List[str]:
        return ['N'] if rng.random() < 0.35 else []

    model: Dict[str, Any] = {
        'name': 'holed', 'nuclides': ['Cs-137', 'Sr-90'], 'simulation': SIMULATION,
        'index_lists': [{'name': 'N', 'for_contaminants': True, 'indices': [{'name': 'Cs-137'}, {'name': 'Sr-90'}]}],
        'parameters': [{'name': f'P{i}', 'value': rng.choice((0, 0, 0, 1, 2, -1)), 'index_lists': []} for i in range(3)],
        'compartments': [{'name': f'C{i}', 'initial': rng.choice(('0', '0', '1', 'P0')), 'index_lists': [] if i else lists()}
                         for i in range(3)],
        'expressions': [], 'transfers': [], 'inflows': [], 'min_maxes': []}
    boxes = [c['name'] for c in model['compartments']]
    names = [p['name'] for p in model['parameters']] + boxes
    wide = {c['name'] for c in model['compartments'] if c['index_lists']}

    def read(over: List[str]) -> str:
        return rng.choice([n for n in names if over or n not in wide])

    def expression(name: str) -> None:
        over = lists()
        a, b, c = read(over), read(over), read(over)
        model['expressions'].append({'name': name, 'index_lists': over, 'equation': rng.choice((
            f'{a}/{b}', f'{a}/{b}', f'1/{a}', '0/0', '1/0', f'log({a})', f'sqrt({a})', f'0*{a}', f'{a}*{b}', f'{a}+{b}',
            f'{a}-{b}/{c}', f'max({a}, {b})', f'min({a}/{b}, {c})', f'if({a} > 0, {b}, {c})', f'if({a} > 0, {a}/{b}, 0)'))})
        names.append(name)
        wide.update([name] if over else [])

    for i in range(rng.randint(2, 6)):
        expression(f'E{i}')
    if rng.random() < 0.4:
        target = rng.choice(model['expressions'])
        model['min_maxes'].append({'name': 'Peak', 'operation': 'max', 'target': target['name'],
                                   'index_lists': target['index_lists']})
        names.append('Peak')
        wide.update(['Peak'] if target['index_lists'] else [])
        expression('After')

    def rate(over: List[str]) -> str:
        r = read(over)
        return rng.choice((r, r, '0.1', f'0*{r}', f'min({r}, 1)', f'if(time > 5, {r}, 0)', f'if(time > 5, {r}, 0)',
                           f'if({read(over)} > 0, {r}, 0)'))

    for i in range(rng.randint(1, 4)):
        a, b = rng.sample(boxes, 2)
        if (a in wide) == (b in wide):
            over = ['N'] if a in wide else []
            model['transfers'].append({'name': f'T{i}', 'from': a, 'to': b, 'rate': rate(over), 'index_lists': over,
                                       'multiply_by_donor': rng.random() < 0.5})
    if rng.random() < 0.5:
        to = rng.choice(boxes)
        over = ['N'] if to in wide else []
        model['inflows'].append({'name': 'In', 'to': to, 'rate': rate(over), 'index_lists': over})
    return model


def cracked(solver: str = 'ndf') -> Dict[str, Any]:
    m = copy.deepcopy(CRACKED)
    m['simulation']['solver'] = solver
    return m


def failure(model: Dict[str, Any], compiled: Any = False) -> SolverError:
    try:
        run(Project(model), compiled=compiled)
    except SolverError as e:
        return e
    raise AssertionError('the run went')


class WhereItStarts(unittest.TestCase):
    def test_every_solver_on_either_path_says_where_it_starts_and_what_it_reaches(self) -> None:
        for solver in ('ndf', 'ros23', 'dp45'):
            for compiled in (False, 'auto'):
                with self.subTest(solver=solver, compiled=compiled):
                    e = failure(cracked(solver), compiled)
                    self.assertEqual(str(e), CRACKED_SAYS)
                    self.assertEqual(e.block_name, 'C_waste')
                    self.assertNotEqual(e.solver_message, str(e))
                    self.assertIsNone(e.hint)

    @needs_app
    def test_the_application_says_it_in_the_same_words(self) -> None:
        for solver in ('ndf', 'ros23', 'dp45'):
            with self.subTest(solver=solver):
                theirs = engine('run', model=cracked(solver))
                self.assertEqual(theirs['error'], CRACKED_SAYS)
                self.assertEqual(theirs['block'], 'C_waste')

    def test_a_value_that_is_not_a_number_a_step_past_the_state_held_is_found_there(self) -> None:
        model = {
            'name': 'below zero',
            'simulation': {**SIMULATION, 'output_points': 20, 'non_negative': False},
            'compartments': [{'name': 'A', 'initial': '1', 'non_negative': False}, {'name': 'B', 'initial': '0'}],
            'expressions': [{'name': 'R', 'equation': 'sqrt(A)'}],
            'transfers': [{'name': 'Drain', 'from': 'A', 'to': 'B', 'rate': '0.5 + 0*R', 'multiply_by_donor': False},
                          {'name': 'Leak', 'from': 'B', 'to': None, 'rate': '0.01*R', 'multiply_by_donor': False}],
            'parameters': [], 'inflows': [],
        }
        said = re.compile(r'^The simulation produced a value that is not a number at t=([\d.e+-]+)\. The state it held '
                          r'there gives numbers; a step of [\d.e+-]+ past it does not\. It starts in R: sqrt\(A\) comes '
                          r'to sqrt\(-[\d.e+-]+\), with A = -[\d.e+-]+\. It reaches 2 compartments, 2 states in all: A '
                          r'and B, through the transfers Drain and Leak\.$')
        for solver in ('ndf', 'ros23', 'dp45'):
            with self.subTest(solver=solver):
                model['simulation']['solver'] = solver
                e = failure(model)
                m = said.match(str(e))
                self.assertIsNotNone(m, str(e))
                self.assertAlmostEqual(float(m.group(1)), 2.0, places=9)
                self.assertEqual(e.block_name, 'R')


#: Equations and what every engine writes them back as (test/run.js and the Julia tests hold the same).
WRITTEN_BACK = [
    ('a/(b*c)', 'a/(b*c)'), ('a-b-c', 'a - b - c'), ('a-(b-c)', 'a - (b - c)'), ('-a^2', '-a^2'),
    ('(-a)^2', '(-a)^2'), ('2^-3', '2^-3'), ('2^-3^2', '2^-3^2'), ('a^b^c', 'a^b^c'), ('a^(b^c)', 'a^(b^c)'),
    ('-(a*b)', '-(a*b)'), ('-a*b', '-a*b'), ('a*-b', 'a*-b'), ('min(a, b*c, -d)', 'min(a, b*c, -d)'),
    ('x>1 && y<2', 'x > 1 && y < 2'), ('(a || b) && c', '(a || b) && c'), ('a ? b : c ? d : e', 'a ? b : (c ? d : e)'),
    ('(a ? b : c) + 1', '(a ? b : c) + 1'), ('if(c, a+1, b)', 'if(c, a + 1, b)'), ('a*(b+c)/d', 'a*(b + c)/d'),
    ('1e-5*a', '0.00001*a'), ('0.01[m]*a', '0.01[m]*a'), ('Cs[Cs-137]*2', 'Cs[Cs-137]*2'),
    ('M[_Ra-226][Pb-210]', 'M[_Ra-226][Pb-210]'), ('M[][x]', 'M[][x]'), ('a == b', 'a == b'), ('a ~= b', 'a ~= b'),
    ('not(z)', 'not(z)'), ('exp(-(a+b)/c)', 'exp(-(a + b)/c)'), ('sqrt(a - b)^0.5', 'sqrt(a - b)^0.5'),
]


class WrittenBack(unittest.TestCase):
    def test_a_run_that_fails_where_it_goes_on_after_a_trigger_says_where_the_value_starts(self) -> None:
        said = re.compile(r'^The simulation produced a value that is not a number at t=([\d.]+)\. It starts in Then: '
                          r'1/\(A - A\) comes to 1/0, with A = 0\.97\d*\. It reaches 2 compartments, 2 states in all: '
                          r'A and B, through the transfer Out\.$')
        for solver in ('ndf', 'ros23', 'dp45'):
            for compiled in (False, 'auto'):
                with self.subTest(solver=solver, compiled=compiled):
                    e = failure(after_a_trigger(solver), compiled)
                    m = said.match(str(e))
                    self.assertIsNotNone(m, str(e))
                    self.assertAlmostEqual(float(m.group(1)), 3, places=9)  # type: ignore[union-attr]
                    self.assertEqual(e.block_name, 'Then')

    def test_a_rate_that_is_infinite_at_the_start_is_said_by_every_solver(self) -> None:
        # The first step is worked out from the size of the derivative, and divided by.
        for solver in ('ndf', 'ros23', 'dp45'):
            with self.subTest(solver=solver):
                m = after_a_trigger(solver)
                m['transfers'][0]['rate'] = '1/(B - B)'
                self.assertIn('It starts in Out: 1/(B - B) comes to 1/0, with B = 0.', str(failure(m)))

    def test_nothing_starts_in_a_setting_that_is_infinite_where_it_may_be(self) -> None:
        e = failure(endless(inflow={'rate': '0/0'}))
        self.assertIn(' It starts in In [Radionuclides=I-129]: 0/0 comes to 0/0. ', str(e))
        self.assertNotRegex(str(e), 'starts? one of (its|their) own')
        self.assertEqual(e.block_name, 'In')

    def test_an_equation_is_written_back_as_the_parser_read_it_and_as_the_application_writes_it(self) -> None:
        from kompartment.engine.lang import parse
        from kompartment.engine.nonfinite import equation_text
        for eq, written in WRITTEN_BACK:
            with self.subTest(eq=eq):
                text = equation_text(parse(eq))
                self.assertEqual(text, written)
                self.assertEqual(repr(parse(text)), repr(parse(eq)))


class AtTheStart(unittest.TestCase):
    def test_the_warnings_at_the_start_say_which_values_are_not_numbers_and_which_stop_a_run(self) -> None:
        warnings = values_at_start(Project(cracked())).warnings
        self.assertEqual(warnings, [{'block': 'C_waste', 'stops': True, 'message': STOPS},
                                    {'block': 'C_out', 'stops': False, 'message': GOES_ON}])
        fixed = cracked()
        fixed['parameters'][0]['value'] = 1
        self.assertEqual(values_at_start(Project(fixed)).warnings, [])
        bad = cracked()
        bad['compartments'][0]['initial'] = '0/N_cracked'
        self.assertEqual(values_at_start(Project(bad)).warnings, [{
            'block': 'Waste', 'stops': True,
            'message': 'Its initial value comes to NaN at Radionuclides=Cs-137 (and 1 more of its indices), so a run '
                       'cannot start.'}])

    def test_a_setting_that_is_infinite_where_it_may_be_is_not_warned_about(self) -> None:
        self.assertEqual(values_at_start(Project(endless())).warnings, [])
        self.assertEqual(run(Project(endless())).t[-1], 20)
        said = values_at_start(Project(endless(inflow={'rate': '0/0'}))).warnings
        self.assertEqual([(w['block'], w['stops']) for w in said], [('In', True)])

    def test_one_that_is_no_number_and_that_a_run_starts_in_spite_of_is_said_to_be_so(self) -> None:
        # Read before the packages begin to fail, and not at all: a rate, and when they begin.
        goes = {'block': 'Cans', 'stops': False,
                'message': 'Comes to NaN at the start: 0/0 comes to 0/0. The run reads it, starts all the same, and may '
                           'stop on it later: what depends on it is not to be relied on.'}
        rate = endless(packages={'fail_start': '5', 'fail_rate': '0/0'})
        self.assertEqual(values_at_start(Project(rate)).warnings, [goes])
        e = failure(rate)
        self.assertEqual(e.block_name, 'Cans')
        self.assertAlmostEqual(e.t, 5, places=9)
        begins = endless(packages={'fail_start': '0/0'})
        self.assertEqual(values_at_start(Project(begins)).warnings, [goes])
        self.assertEqual(run(Project(begins)).t[-1], 20)

    def test_the_time_of_a_jump_has_to_be_there_before_the_run(self) -> None:
        for model, block, words in (
                (endless(packages={'failure': 'at', 'fail_at': '0/0'}), 'Cans',
                 "The time every package fails has to come to a number before the run; 'Cans' says '0/0'."),
                (endless(event={'timing': 'at', 'at': '1/0'}), 'Quake',
                 "The time an event happens has to come to a number before the run; 'Quake' says '1/0'.")):
            with self.subTest(block=block):
                said = values_at_start(Project(model)).warnings
                self.assertEqual([(w['block'], w['stops']) for w in said], [(block, True)])
                self.assertTrue(said[0]['message'].endswith(' The run reads it so it will stop at its first step.'),
                                said[0]['message'])
                with self.assertRaises(BuildError) as caught:
                    run(Project(model))
                self.assertTrue(str(caught.exception).endswith(words), str(caught.exception))

    @needs_app
    def test_the_application_warns_in_the_same_words(self) -> None:
        for model in (cracked(), endless(), endless(inflow={'rate': '0/0'}), endless(packages={'fail_start': '0/0'}),
                      endless(packages={'fail_start': '5', 'fail_rate': '1/0'}),
                      endless(packages={'failure': 'at', 'fail_at': '0/0'}), endless(event={'timing': 'at', 'at': '1/0'}),
                      endless(event={'until': '0/0'}), endless(event={'rate': '0/0'}, packages={'fail_rate': '0/0'})):
            with self.subTest(model=model['name']):
                theirs = engine('atstart', model=model, names=[])
                self.assertEqual(theirs['warnings'], values_at_start(Project(model)).warnings)

    def test_one_that_a_condition_keeps_out_of_its_flow_is_read_by_the_run_all_the_same(self) -> None:
        # The flow is nought at the start and reads the concentration later on, through a block between; what no flow
        # reads is only a result's.
        model = cracked()
        model['expressions'] += [{'name': 'Late', 'equation': 'if(time > 5, C_waste, 0)', 'index_lists': _LIST}]
        model['transfers'][0]['rate'] = 'N_cracked*Late'
        said = values_at_start(Project(model)).warnings
        self.assertEqual([(w['block'], w['stops']) for w in said], [('C_waste', False), ('C_out', False)])
        self.assertEqual(said[0]['message'].split('N_cracked = 0. ')[1],
                         'The run reads it, starts all the same, and may stop on it later: what depends on it is not to '
                         'be relied on.')
        self.assertEqual(said[1]['message'].split('N_cracked = 0. ')[1],
                         'Only results read it, so a run goes on, with these values at its first point.')

    @needs_app
    def test_the_application_says_the_same_of_models_drawn_at_random(self) -> None:
        # KOMPARTMENT_START_FUZZ: over how many models.
        rng = random.Random(20261227)
        models = [holed(rng) for _ in range(int(os.environ.get('KOMPARTMENT_START_FUZZ', '300')))]
        ours = [values_at_start(Project(copy.deepcopy(m))).warnings for m in models]
        for model, mine, theirs in zip(models, ours, engine('warnings', models=models)['warnings']):
            with self.subTest(expressions=[e['equation'] for e in model['expressions']]):
                self.assertEqual(mine, theirs)
        every = ' '.join(w['message'] for mine in ours for w in mine)
        for words in ('so it will stop at its first step.', 'The run reads it, starts all the same', 'Only results read it'):
            self.assertIn(words, every)

    def test_a_peak_read_through_a_delay_starts_at_its_target(self) -> None:
        # The seeds were worked out in one pass, before any block that remembers
        # had a history: the delayed volume read 0, the dose divided by it, and
        # the peak kept what that made for the whole run.
        model = {
            'name': 'peak through a delay', 'simulation': SIMULATION,
            'lookups': [{'name': 'V', 'points': [[0, 2], [10, 2]]}],
            'delays': [{'name': 'V_delay', 'target': 'V', 'delay': '0.001'}],
            'compartments': [{'name': 'A', 'initial': '1'}],
            'transfers': [{'name': 'Out', 'from': 'A', 'to': None, 'rate': '0.1'}],
            'expressions': [{'name': 'Dose', 'equation': 'A/V_delay'}],
            'min_maxes': [{'name': 'Peak', 'operation': 'max', 'target': 'Dose'}],
            'parameters': [], 'inflows': [],
        }
        for compiled in (False, 'auto'):
            with self.subTest(compiled=compiled):
                res = run(Project(model), compiled=compiled)
                peak, dose = res['Peak'], res['Dose']
                self.assertTrue(all(math.isfinite(v) for v in peak), list(peak))
                self.assertAlmostEqual(peak[0], 0.5, places=12)
                self.assertAlmostEqual(peak[0], dose[0], places=12)
        self.assertEqual(values_at_start(Project(model)).warnings, [])


if __name__ == '__main__':
    unittest.main()
