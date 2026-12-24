"""The running half of the public API, end to end, without the application.

What the parity tests compare number by number with the application is here
used the way a script uses it: a made-up model built, run, calibrated, its
data written out and read back, its run saved and opened again. The models
are made up or the bundled examples.
"""

from __future__ import annotations

import json
import math
import tempfile
import unittest
from pathlib import Path
from typing import Any, List

import numpy as np

from helpers import example, needs_app

import kompartment as kp


def two_boxes(k: float = 0.1) -> kp.Model:
    """100 units draining from A to B at rate k over ten years: B(10) = 100 (1 - e^-10k)."""
    m = kp.Model.new('Two boxes')
    m.simulation.update(end_time=10, output_points=21, rtol=1e-8, abstol=1e-10, solver='ros23')
    m.add_compartment('A', initial='100')
    m.add_compartment('B')
    m.add_parameter('k', k, unit='1/year')
    m.add_transfer('A', 'B', rate='k')
    return m


class Running(unittest.TestCase):
    def test_a_run_is_the_analytic_answer(self) -> None:
        res = two_boxes().run()
        t = res.t
        self.assertTrue(np.allclose(res['B'], 100 * (1 - np.exp(-0.1 * t)), rtol=1e-6, atol=1e-8))
        self.assertIn('B', res.labels)
        self.assertEqual(res.max('A')['value'], 100.0)
        self.assertTrue(res.jacobian['available'])
        self.assertIn('Kompartment run log', res.run_log())
        csv = res.to_csv()
        self.assertEqual(len(csv.strip().splitlines()), t.size + 1)

    def test_simulation_settings_for_one_run(self) -> None:
        m = two_boxes()
        res = m.run(end_time=20, solver='ndf')
        self.assertEqual(res.t[-1], 20.0)
        self.assertEqual(res.stats['solver'], 'ndf')
        self.assertEqual(m.simulation.end_time, 10)  # the model itself is untouched

    def test_a_time_asked_for_is_in_the_merged_output_itself(self) -> None:
        # Spaced 'both', a run reports the times asked for and the solver's steps, and a time
        # asked for is a row itself, not the step nearest to it. A rate that is a table read at
        # the clock steps up at 61,900 years, and the solver closes on that time with ever
        # shorter steps, the last of them within the merging tolerance of it. The row kept was
        # that step: the state of the time with the rate of before it, so the run had no row at
        # the time asked for and none with the top of the release, which is at that time.
        T = 61900.0
        asked = [0, 1000, T * (1 - 1e-7), T, T + 50, 100000]

        def thaw(spacing: str) -> kp.Results:
            m = kp.Model.new('Thaw')
            m.simulation.update(end_time=100000, rtol=1e-3, abstol=1e-3, solver='ndf')
            m.add_compartment('A', initial='1e12')
            m.add_compartment('B')
            m.add_lookup('k', [[0, 0], [T, 1000], [100000, 1000]], interpolation='below', unit='1/year')
            m.add_transfer('A', 'B', rate='k')
            m.add_expression('release', 'k * A')
            m.simulation.add_output_series('times', times=asked)
            m.simulation.spacing = spacing
            m.simulation.switch_times = [T]
            return m.run(compiled=False)

        def just_before(t: np.ndarray) -> np.ndarray:
            return t[(t < T) & (T - t <= T * 1e-9)]

        # What makes this a test: without such a step it would show nothing.
        self.assertGreater(just_before(thaw('solver').t).size, 0)
        res = thaw('both')
        self.assertTrue(np.isin(asked, res.t).all(), np.asarray(asked)[~np.isin(asked, res.t)])
        self.assertEqual(just_before(res.t).size, 0)
        self.assertTrue(np.all(np.diff(res.t) > 0))
        at = int(np.flatnonzero(res.t == T)[0])
        release = res['release']
        self.assertAlmostEqual(release[at] / 1e15, 1.0, places=6)
        self.assertEqual(release[at - 1], 0.0)
        self.assertTrue(np.all(release[at + 1:] < release[at]))

    def test_a_realisation_restarts_at_the_times_it_drew(self) -> None:
        # The year a source opens is drawn, and the switch times name it: 100 a year for five
        # years, and nothing leaves. The solver restarts where this realisation opens. Restarted
        # at the model's own year it steps over the source, and every realisation holds nothing.
        m = kp.Model.new('Drawn')
        m.simulation.update(end_time=1000, output_points=11, spacing='linear', rtol=1e-6, abstol=1e-9, solver='ndf')
        m.add_parameter('t_on', 400)
        m.add_expression('t_off', 't_on + 5')
        m.add_compartment('Lake')
        m.add_inflow('Lake', 'if(time > t_on, if(time <= t_off, 100, 0), 0)', name='Leak')
        m['t_on'].distribution = kp.distributions.uniform(100, 900)
        m.simulation.switch_times = ['t_on', 't_off']
        for tornado in (None, {'low': 0.1, 'high': 0.9}):
            r = m.run_probabilistic(6, seed=3, compiled=False, tornado=tornado)
            held = np.asarray(r.realisations('Lake'))
            ends = held[:, -1] if held.shape[1] == len(r.t) else held[-1]
            self.assertGreater(len(ends), 2)
            np.testing.assert_allclose(ends, 500.0, rtol=1e-4, err_msg=str(tornado))
        # The model's own year is its own again.
        self.assertAlmostEqual(m.run(compiled=False)['Lake'][-1] / 500, 1.0, places=4)

    def test_which_of_two_rows_at_one_time_is_kept(self) -> None:
        # Two rows within 1e-9 of their time are one row: the one asked for where the other is
        # a step, whichever came first, and the first of two steps or of two times asked for.
        from kompartment.engine.runner import merge_steps
        row = lambda v: np.array([float(v)])  # noqa: E731 - a state that says which row it is
        solution = {'t': np.array([0.0, 100.0, 100.0 + 5e-8, 200.0]), 'y': [row(0), row(1), row(2), row(3)],
                    'stats': {}}
        steps = {'t': [50.0, 50.0 + 1e-8, 100.0 - 4e-8, 100.0, 100.0 + 9e-8, 150.0, 200.0 - 1e-7, 200.0],
                 'y': [row(10), row(11), row(12), row(13), row(14), row(15), row(16), row(17)], 'stride': 1, 'seen': 8}
        merged = merge_steps(solution, steps)
        self.assertEqual(merged['t'].tolist(), [0.0, 50.0, 100.0, 150.0, 200.0])
        self.assertEqual([float(v[0]) for v in merged['y']], [0.0, 10.0, 1.0, 15.0, 3.0])
        self.assertEqual(merged['stats']['points'], 5)
        self.assertEqual(merged['stats']['solver_points'], 8)

    def test_an_equation_of_hundreds_of_terms_runs(self) -> None:
        # A sum of 400 blocks is a chain of 399 additions, and the code written for it had a pair of
        # brackets for each, one inside the other: Python reads no more than 200 so, and the model
        # did not run ("too many nested parentheses"; the inventory of the barriers of a repository
        # vault is such a sum, of 390 compartments). A chain of one precedence is written without
        # them now, which Python groups from the left as the equation is, and one this long in
        # several statements of the same additions in the same order, so the values are the same.
        n = 400
        m = kp.Model.new('Sum')
        m.simulation.update(end_time=10, output_points=5, spacing='linear', rtol=1e-8, abstol=1e-10, solver='ndf')
        m.add_parameter('k', 0.1, unit='1/year')
        for i in range(n):
            m.add_compartment(f'A{i}', initial=str(i + 1))
            m.add_transfer(f'A{i}', None, rate='k')
        m.add_expression('Total', ' + '.join(f'A{i}' for i in range(n)))
        m.add_expression('Mixed', ' - '.join(f'A{i} * k / 2' for i in range(n)))
        # And a max() of 400 blocks, a call in a call 399 deep, which was too many brackets too.
        m.add_expression('Largest', 'max(' + ', '.join(f'A{i}' for i in range(n)) + ')')
        m.add_expression('Smallest', '2 * min(' + ', '.join(f'A{i}' for i in reversed(range(n))) + ')')
        # And one in a branch of a conditional, which is worked out with its branch.
        m.add_expression('Late', 'if(time > 5, max(' + ', '.join(f'A{i}' for i in range(n)) + '), -1)')
        res = m.run(compiled=False)
        decayed = np.exp(-0.1 * res.t)
        self.assertTrue(np.allclose(res['Total'], n * (n + 1) / 2 * decayed, rtol=1e-6))
        self.assertTrue(np.allclose(res['Mixed'], (1 - (n * (n + 1) / 2 - 1)) * 0.05 * decayed, rtol=1e-6))
        # The sums are those of the terms added one after the other from the left, to the bit.
        columns = [res[f'A{i}'] for i in range(n)]
        total = columns[0]
        mixed = columns[0] * 0.1 / 2
        for c in columns[1:]:
            total = total + c
            mixed = mixed - c * 0.1 / 2
        self.assertTrue(np.array_equal(res['Total'], total))
        self.assertTrue(np.array_equal(res['Mixed'], mixed))
        self.assertTrue(np.array_equal(res['Largest'], columns[-1]))
        self.assertTrue(np.array_equal(res['Smallest'], 2 * columns[0]))
        self.assertEqual(res.t.tolist(), [0.0, 2.5, 5.0, 7.5, 10.0])
        self.assertTrue(np.array_equal(res['Late'], np.where(res.t > 5, columns[-1], -1.0)))

    def test_a_chain_is_written_as_python_groups_it(self) -> None:
        # The brackets left out are those Python reads into a chain anyway: a chain of + and -, or
        # of * and /, grouped from the left. Any other grouping keeps its brackets.
        from kompartment.engine.codegen import CodeWriter, Leaf
        writer = CodeWriter()
        k = lambda v: ('leaf', Leaf('K', v))  # noqa: E731
        op = lambda o, a, b: ('bin', o, a, b)  # noqa: E731
        cases = [
            (op('+', op('-', op('+', k(1), k(2)), k(3)), k(4)), '(1.0 + 2.0 - 3.0 + 4.0)'),
            (op('/', op('*', op('/', k(1), k(2)), k(3)), k(4)), '(1.0 / 2.0 * 3.0 / 4.0)'),
            (op('-', k(1), op('-', k(2), k(3))), '(1.0 - (2.0 - 3.0))'),
            (op('/', k(1), op('*', k(2), k(3))), '(1.0 / (2.0 * 3.0))'),
            (op('*', op('+', k(1), k(2)), k(3)), '((1.0 + 2.0) * 3.0)'),
            (op('+', op('*', k(1), k(2)), op('*', k(3), k(4))), '((1.0 * 2.0) + (3.0 * 4.0))'),
            (op('-', op('+', k(1), ('neg', k(2))), k(-3)), '(1.0 + (-2.0) - (-3.0))'),
        ]
        for tree, written in cases:
            with self.subTest(written=written):
                self.assertEqual(writer.expression(tree, vector=False), written)

    def test_a_long_chain_is_written_as_several_statements(self) -> None:
        # numba works out an expression over arrays by walking down it, and a sum of 390 arrays in
        # one expression was past Python's recursion limit there: a statement that is a chain of
        # more than RUN_MOST operands is written that many a statement, the value so far in a name
        # of its own each time, and the target written once, by the last.
        from kompartment.engine.codegen import RUN_MOST, CodeWriter, Leaf
        k = lambda v: ('leaf', Leaf('K', v))  # noqa: E731
        values = [0.1 * (i + 1) for i in range(3 * RUN_MOST + 5)]

        def chain(n: int, ops: str) -> Any:
            tree = k(values[0])
            for i in range(1, n):
                tree = ('bin', ops[i % len(ops)], tree, k(values[i]))
            return tree

        def folded(n: int, ops: str) -> float:
            v = values[0]
            for i in range(1, n):
                o = ops[i % len(ops)]
                v = v + values[i] if o == '+' else v - values[i] if o == '-' else v * values[i] if o == '*' \
                    else v / values[i]
            return v

        def worked_out(lines: List[str], start: float = float('nan')) -> float:
            x = [start]
            exec('\n'.join(lines), {'np': np}, {'x': x})
            return x[0]

        def operands(line: str) -> int:
            return (len(line.split(' = ', 1)[1].split(' ')) + 1) // 2

        writer = CodeWriter()
        for ops in ('+-+', '*/'):
            with self.subTest(ops=ops):
                lines = writer.assignment(lambda: 'x[0]', chain(len(values), ops), vector=False)
                self.assertEqual([operands(line) for line in lines], [RUN_MOST, RUN_MOST, RUN_MOST, 8])
                self.assertEqual([line.startswith('x[0] = ') for line in lines], [False, False, False, True])
                self.assertEqual(sum('x[0]' in line for line in lines), 1)
                self.assertEqual(worked_out(lines), folded(len(values), ops))
        # The names of one statement's values are no other statement's.
        again = writer.assignment(lambda: 'x[0]', chain(len(values), '+'), vector=False)
        self.assertNotEqual(again[0].split(' = ')[0], lines[0].split(' = ')[0])
        # As many operands as one statement takes are one statement; one more are two.
        self.assertEqual(len(writer.assignment(lambda: 'x[0]', chain(RUN_MOST, '+-'), vector=False)), 1)
        two = writer.assignment(lambda: 'x[0]', chain(RUN_MOST + 1, '+-'), vector=False)
        self.assertEqual([operands(line) for line in two], [RUN_MOST, 2])
        self.assertEqual(worked_out(two), folded(RUN_MOST + 1, '+-'))
        # sum() and prod() of that many arguments are such chains.
        for key, ops in (('sum', '+'), ('prod', '*')):
            with self.subTest(key=key):
                n = RUN_MOST + 5
                lines = writer.assignment(lambda: 'x[0]', ('call', key, [k(v) for v in values[:n]]), vector=False)
                self.assertEqual([operands(line) for line in lines], [RUN_MOST, 6])
                self.assertEqual(worked_out(lines), folded(n, ops))
        # A long chain inside something else is written before the statement that reads it, and what
        # is left of it stays where the chain was: numba walks down the whole expression, whatever
        # the chain is an operand of. So with a mean(), which is a sum divided, and where a
        # statement multiplies into its target.
        long = len(values)
        total = folded(long, '+')
        greater = ('bin', '>', chain(long, '+'), k(0.0))
        for name, tree, vector, value in (
                ('negated', ('neg', chain(long, '+')), False, -total),
                ('doubled', ('bin', '*', k(2.0), chain(long, '+-+')), False, 2.0 * folded(long, '+-+')),
                ('an argument', ('call', 'exp', [('neg', chain(long, '+'))]), True, np.exp(-total)),
                ('a mean', ('call', 'mean', [k(v) for v in values]), False, total / long),
                ('a condition', ('cond', greater, k(1.0), k(2.0)), False, 1.0),
                ('a branch, many elements at once', ('cond', k(0.0), k(1.0), chain(long, '+')), True, total)):
            with self.subTest(name=name):
                lines = writer.assignment(lambda: 'x[0]', tree, vector=vector)
                self.assertEqual([operands(line) for line in lines[:-1]], [RUN_MOST] * 3)
                self.assertEqual(sum('x[0]' in line for line in lines), 1)
                self.assertTrue(lines[-1].startswith('x[0] = '))
                self.assertEqual(worked_out(lines), value)
        times = writer.assignment(lambda: 'x[0]', chain(long, '+'), vector=False, op='*=')
        self.assertEqual([operands(line) for line in times[:-1]], [RUN_MOST] * 3)
        self.assertTrue(times[-1].startswith('x[0] *= (_r'))
        self.assertEqual(worked_out(times, 3.0), 3.0 * total)
        # And an expression asked for by itself is all of it.
        self.assertNotIn('_r', writer.expression(('neg', chain(long, '+')), vector=False))

    def test_a_long_chain_in_a_branch_for_one_element_is_worked_out_with_its_branch(self) -> None:
        # A conditional worked out for one element is ``a if test else b``, of which Python works
        # out the branch it takes and no other, so the statements of a long chain in a branch may
        # not go before it as they are: the conditional is then a statement, ``if test:`` with the
        # statements of the one branch, ``else:`` with the other's, its value in a name.
        from kompartment.engine.codegen import RUN_MOST, CodeWriter, Leaf
        k = lambda v: ('leaf', Leaf('K', v))  # noqa: E731
        long = 3 * RUN_MOST + 5

        def chain(n: int) -> Any:
            tree = k(1.0)
            for i in range(1, n):
                tree = ('bin', '+', tree, k(float(i + 1)))
            return tree

        def worked_out(lines: List[str]) -> float:
            x = [float('nan')]
            exec('\n'.join(lines), {'np': np}, {'x': x})
            return x[0]

        total = float(long * (long + 1) // 2)
        writer = CodeWriter()
        for test, value in ((1.0, total), (0.0, 7.0)):
            with self.subTest(test=test):
                lines = writer.assignment(lambda: 'x[0]', ('cond', k(test), chain(long), k(7.0)), vector=False)
                self.assertEqual(lines[0], f'if {test} != 0:')
                # The chain's three statements and the value of the branch, then the other branch.
                self.assertTrue(all(line.startswith('    _r') for line in lines[1:5]), lines[1:5])
                self.assertEqual(lines[5], 'else:')
                name = lines[4].split(' = ')[0].strip()
                self.assertEqual(lines[6:], [f'    {name} = 7.0', f'x[0] = {name}'])
                self.assertEqual(worked_out(lines), value)
        # The branch that is not taken is not worked out: one that cannot be -- a number divided
        # by zero is an error to Python -- raises where it is taken and nowhere else.
        failing = ('bin', '/', chain(long), k(0.0))
        spared = writer.assignment(lambda: 'x[0]', ('cond', k(1.0), k(7.0), failing), vector=False)
        self.assertEqual(worked_out(spared), 7.0)
        with self.assertRaises(ZeroDivisionError):
            worked_out(writer.assignment(lambda: 'x[0]', ('cond', k(0.0), k(7.0), failing), vector=False))
        # A conditional in a branch is a statement inside the statement, and one elsewhere in the
        # expression leaves the rest of it as it was.
        inner = ('cond', k(0.0), k(7.0), ('neg', chain(long)))
        nested = writer.assignment(lambda: 'x[0]', ('bin', '*', k(2.0), ('cond', k(1.0), inner, k(9.0))), vector=False)
        self.assertEqual([line for line in nested if line.lstrip().startswith(('if ', 'else:'))],
                         ['if 1.0 != 0:', '    if 0.0 != 0:', '    else:', 'else:'])
        self.assertTrue(nested[-1].startswith('x[0] = (2.0 * _r'))
        self.assertEqual(worked_out(nested), -2.0 * total)
        # A min() or max() of many arguments in a branch, which was more brackets than Python reads.
        values = [float((37 * i) % 251) - 100.5 for i in range(250)]
        largest = ('call', 'max', [k(v) for v in values])
        lines = writer.assignment(lambda: 'x[0]', ('cond', k(1.0), largest, k(7.0)), vector=False)
        self.assertEqual(lines[0], 'if 1.0 != 0:')
        self.assertEqual(worked_out(lines), max(values))
        # No long chain in either branch: the expression it always was, in one statement. And an
        # expression asked for by itself is all of it, whatever is in its branches.
        short = ('cond', k(1.0), chain(RUN_MOST), k(7.0))
        one = writer.assignment(lambda: 'x[0]', short, vector=False)
        self.assertEqual(len(one), 1)
        self.assertEqual(one[0], f'x[0] = {writer.expression(short, vector=False)}')
        self.assertIn(' if 1.0 != 0 else 7.0)', one[0])
        alone = writer.expression(('cond', k(1.0), chain(long), k(7.0)), vector=False)
        self.assertNotIn('_r', alone)
        self.assertIn(' if 1.0 != 0 else 7.0)', alone)

    def test_a_min_or_max_of_many_arguments_is_written_as_several_statements(self) -> None:
        # A min() or max() is written as a call in a call, an argument each, and one of more than
        # 200 arguments was more brackets than Python reads ("too many nested parentheses"): it is
        # written RUN_MOST arguments a statement, as a long chain is.
        from kompartment.engine.codegen import RUN_MOST, CodeWriter, Leaf
        values = [float((37 * i) % 251) - 100.5 for i in range(250)]
        writer = CodeWriter()
        for key, call, value in (('min', 'np.minimum(', min(values)), ('max', 'np.maximum(', max(values))):
            with self.subTest(key=key):
                tree = ('call', key, [('leaf', Leaf('K', v)) for v in values])
                lines = writer.assignment(lambda: 'x[0]', ('neg', tree), vector=False)
                # 64 arguments, then the value so far and 63 more each time: 64 + 63 + 63 + 60.
                self.assertEqual([line.count(call) for line in lines], [RUN_MOST - 1] * 3 + [60])
                self.assertTrue(lines[-1].startswith(f'x[0] = (-{call}'))
                x = [float('nan')]
                exec('\n'.join(lines), {'np': np}, {'x': x})
                self.assertEqual(x[0], -value)
                few = writer.assignment(lambda: 'x[0]', ('call', key, tree[2][:RUN_MOST]), vector=False)
                self.assertEqual(len(few), 1)
                one = writer.expression(('call', key, tree[2][:1]), vector=False)
                self.assertEqual(one, f'(+{writer.number(values[0])})')

    def test_values_at_the_start(self) -> None:
        m = two_boxes()
        self.assertEqual(m.values_at_start('A')['own'][0]['value'], 100.0)
        self.assertEqual(m.values_at_start('k')['own'][0]['value'], 0.1)
        self.assertIsNone(m.values_at_start('Nothing'))

    def test_every_scenario_in_one_process_or_several(self) -> None:
        m = kp.Model.from_dict(example('scenarios'))
        one = m.run_scenarios()
        two = m.run_scenarios(workers=2)
        self.assertEqual(list(one), list(two))
        self.assertGreater(len(one), 1)
        for name in one:
            for a, b in zip(one[name].series_many(one[name].outputs()), two[name].series_many(two[name].outputs())):
                self.assertTrue(np.array_equal(a, b, equal_nan=True), name)


class Probabilistic(unittest.TestCase):
    def test_the_answer_does_not_depend_on_the_workers(self) -> None:
        m = kp.Model.from_dict(example('biosphere'))
        m.simulation.update(output_points=20)
        a = m.run_probabilistic(12, seed=3, keep=['Dose'])
        b = m.run_probabilistic(12, seed=3, keep=['Dose'], workers=2)
        label = a.labels[0]
        self.assertEqual(a.realisations(label).shape, (12, 20))
        self.assertTrue(np.array_equal(a.realisations(label), b.realisations(label), equal_nan=True))
        q = a.quantiles(label)
        self.assertEqual(len(q), 3)

    @staticmethod
    def _listed_raw(values: list) -> dict:
        """The biosphere example with geoTransit handed out from a list, realisation by realisation."""
        raw = example('biosphere')
        raw['simulation']['output_points'] = 20
        for p in raw['parameters']:
            if p['name'] == 'geoTransit':
                p['pdf'] = {'kind': 'pg', 'values': list(values), 'inorder': True, 'pos': 0}
        return raw

    @classmethod
    def _listed(cls, values: list) -> kp.Model:
        return kp.Model.from_dict(cls._listed_raw(values))

    @needs_app
    def test_a_draw_that_is_no_number_is_held_as_the_application_holds_it(self) -> None:
        # A gap, a word and a true in the list: each realisation of them runs with, and
        # records, the value the one before it ran with -- here as in the application.
        from test_engine_lang import engine, number

        from kompartment.engine.probabilistic import run_probabilistic
        raw = self._listed_raw([2e-4, 'x', 3e-4, None, 2.5e-4, True, 4e-4, None, 1e-4, 'x', 2e-4, 3e-4])
        js = engine('probabilistic', model=raw, opts={'iterations': 12, 'seed': 3}, keep=['Dose'])
        self.assertNotIn('error', js, js.get('error'))
        mine = run_probabilistic(raw, iterations=12, seed=3, keep=['Dose'])
        drawn = np.asarray(mine.samples, dtype=float)
        self.assertTrue(np.array_equal(drawn.ravel(), np.array([number(v) for v in np.ravel(js['samples'])])))
        self.assertEqual(list(drawn[mine.names.index('geoTransit')]),
                         [2e-4, 2e-4, 3e-4, 3e-4, 2.5e-4, 2.5e-4, 4e-4, 4e-4, 1e-4, 1e-4, 2e-4, 3e-4])
        for k, label in enumerate(mine.labels):
            a = np.asarray(mine.values[k], dtype=float).ravel()
            b = np.array([number(v) for v in np.ravel(js['values'][js['labels'].index(label)])])
            self.assertLess(float(np.max(np.abs(a - b)) / np.max(np.abs(b))), 1e-9, label)

    @staticmethod
    def _sub_systems(spacing: str = 'linear') -> dict:
        """Sub-systems, one inside the other: an indexed compartment in each, a scalar one beside them, an
        expression that holds nothing, and a compartment outside them all."""
        return {
            'name': 'sub-systems',
            'simulation': {'start_time': 0, 'end_time': 10, 'output_points': 5, 'spacing': spacing, 'solver': 'ndf',
                           'rtol': 1e-6, 'abstol': 1e-9, 'time_unit': 'year'},
            'index_lists': [{'name': 'N', 'indices': [{'name': 'a'}, {'name': 'b'}]}],
            'systems': ['Vault', 'Vault.Inner'],
            'parameters': [{'name': 'k', 'value': 0.05, 'unit': '1/year',
                            'pdf': {'kind': 'logu', 'params': {'min': 0.01, 'max': 0.2}}}],
            'compartments': [{'name': 'Waste', 'system': 'Vault', 'initial': '1', 'index_lists': ['N']},
                             {'name': 'Buffer', 'system': 'Vault', 'initial': '0', 'index_lists': ['N']},
                             {'name': 'Core', 'system': 'Vault.Inner', 'initial': '2', 'index_lists': ['N']},
                             {'name': 'Lone', 'system': 'Vault', 'initial': '3'},
                             {'name': 'Rock', 'initial': '0', 'index_lists': ['N']}],
            'transfers': [{'name': 'leach', 'from': 'Vault.Waste', 'to': 'Vault.Buffer', 'rate': 'k', 'index_lists': ['N']},
                          {'name': 'core', 'from': 'Vault.Inner.Core', 'to': 'Vault.Buffer', 'rate': 'k * 0.5',
                           'index_lists': ['N']},
                          {'name': 'escape', 'from': 'Vault.Buffer', 'to': 'Rock', 'rate': '0.5', 'index_lists': ['N']},
                          {'name': 'lone', 'from': 'Vault.Lone', 'to': None, 'rate': 'k'}],
            'expressions': [{'name': 'Twice', 'system': 'Vault', 'equation': 'k * 2'}],
            'inflows': [],
        }

    @needs_app
    def test_a_sub_system_named_in_keep_is_kept_as_what_it_holds_added_up(self) -> None:
        # As the application keeps one for a scene's shape that stands for it (`heldSums`): a series of
        # the sub-system's own for each unit and index of what holds an amount inside it, after the
        # blocks kept -- a name given twice summed once, a path nothing is in nothing, an expression
        # in it no part of it -- the same descriptors as the application's, and its numbers.
        from test_engine_lang import engine, number

        from kompartment.engine.probabilistic import held_sums, run_probabilistic
        from kompartment.engine.builder import build_system
        from kompartment.engine.project import Project
        from kompartment.engine.runner import outputs_of
        raw = self._sub_systems()
        keep = ['Vault', 'Vault.Inner', 'Rock', 'Vault', 'Nowhere']
        js = engine('probabilistic', model=raw, opts={'iterations': 8, 'seed': 3}, keep=keep, sums=True)
        self.assertNotIn('error', js, js.get('error'))
        mine = run_probabilistic(raw, iterations=8, seed=3, keep=keep)
        self.assertEqual(json.dumps(mine.outputs), json.dumps(js['outputs']))
        self.assertEqual(mine.labels, ['Rock [a]', 'Rock [b]', 'Vault [a]', 'Vault [b]', 'Vault', 'Vault.Inner [a]',
                                       'Vault.Inner [b]'])
        for k, label in enumerate(mine.labels):
            a = np.asarray(mine.values[k], dtype=float).ravel()
            b = np.array([number(v) for v in np.ravel(js['values'][k])])
            self.assertLess(float(np.max(np.abs(a - b)) / np.max(np.abs(b))), 1e-9, label)
        # Each sum is its parts in the same realisation, added in their order: to the bit.
        parts = run_probabilistic(raw, iterations=8, seed=3, keep=['Vault.Waste', 'Vault.Buffer', 'Vault.Inner.Core',
                                                                   'Vault.Lone'])
        at = {o['label']: k for k, o in enumerate(parts.outputs)}
        for x in ('a', 'b'):
            want = np.zeros_like(np.asarray(parts.values[0], dtype=float))
            for member in ('Vault.Waste', 'Vault.Buffer', 'Vault.Inner.Core'):
                want = want + np.asarray(parts.values[at[f'{member} [{x}]']], dtype=float)
            self.assertTrue(np.array_equal(np.asarray(mine[f'Vault [{x}]'], dtype=float), want), x)
            self.assertTrue(np.array_equal(np.asarray(mine[f'Vault.Inner [{x}]'], dtype=float),
                                           np.asarray(parts.values[at[f'Vault.Inner.Core [{x}]']], dtype=float)), x)
        self.assertTrue(np.array_equal(np.asarray(mine['Vault'], dtype=float),
                                       np.asarray(parts.values[at['Vault.Lone']], dtype=float)))
        ends = np.asarray(mine['Vault [a]'], dtype=float)[:, -1]
        self.assertEqual(len(set(ends.tolist())), 8, 'the realisations are all the same')
        # Shared between processes, the same numbers.
        pooled = run_probabilistic(raw, iterations=8, seed=3, keep=keep, workers=2)
        self.assertEqual(json.dumps(pooled.outputs), json.dumps(mine.outputs))
        for k in range(len(mine.outputs)):
            self.assertTrue(np.array_equal(np.asarray(pooled.values[k]), np.asarray(mine.values[k])), mine.labels[k])
        # On its own times too: a sum is its parts there as well, and at the output times what the
        # run on the grid keeps.
        own_raw = self._sub_systems('both')
        own = run_probabilistic(own_raw, iterations=4, seed=3, keep=['Vault', 'Vault.Waste', 'Vault.Buffer',
                                                                    'Vault.Inner.Core'], own_times=True)
        on = {o['label']: k for k, o in enumerate(own.outputs)}
        for i in range(4):
            got = np.asarray(own.own('Vault [b]', i), dtype=float)
            want = np.zeros_like(got)
            for member in ('Vault.Waste', 'Vault.Buffer', 'Vault.Inner.Core'):
                want = want + np.asarray(own.own(f'{member} [b]', i), dtype=float)
            self.assertTrue(np.array_equal(got, want), i)
            self.assertGreater(got.size, own.t.size, 'no steps between the output times')
        self.assertTrue(all(own.labels[k] == lab for lab, k in on.items()))
        # Which names are sums: a list of names, never a function or a block's name; counted in the size.
        project = Project(raw)
        outs = outputs_of(build_system(project), project)
        self.assertEqual([g['output']['label'] for g in held_sums(['Vault.Inner', 'Rock', 'Vault.Waste'], outs)],
                         ['Vault.Inner [a]', 'Vault.Inner [b]'])
        self.assertEqual(held_sums(lambda name, o: True, outs), [])
        self.assertEqual(held_sums('Vault', outs), [])
        self.assertEqual(held_sums(None, outs), [])
        with self.assertRaises(MemoryError) as said:
            run_probabilistic(raw, iterations=8, seed=3, keep=['Vault', 'Rock'], most_bytes=10)
        self.assertIn('8 realisations of 5 series over 5 times', str(said.exception))

    def test_how_far_along_the_realisations_being_solved_are_is_heard_and_changes_no_number(self) -> None:
        # `on_part(done, total, part)`: while the realisations are solved, how many are in and how far along
        # the ones being solved are between them, in realisations -- each its share of the output times
        # passed -- so that the application's bar moves while a realisation of minutes is solved on an engine.
        from kompartment.engine.probabilistic import grid_share, run_probabilistic
        self.assertEqual([grid_share([0, 10, 20, 30], at) for at in (15, -1, 30, 0, math.nan)], [0.5, 0, 1, 0.25, 0])
        raw = example('biosphere')
        heard: List[Any] = []
        told = run_probabilistic(raw, iterations=6, seed=3, keep=['Dose'], on_part=lambda *a: heard.append(a))
        plain = run_probabilistic(raw, iterations=6, seed=3, keep=['Dose'])
        for k in range(len(plain.outputs)):
            self.assertTrue(np.array_equal(np.asarray(told.values[k]), np.asarray(plain.values[k])), plain.labels[k])
        self.assertTrue(heard, 'nothing was heard')
        self.assertTrue(all(total == 6 and 0 <= done <= 6 and 0 <= part <= 1 for done, total, part in heard), heard)
        self.assertTrue(any(0 < part < 1 for _, _, part in heard), heard)
        self.assertEqual([d for d, _, _ in heard], sorted(d for d, _, _ in heard), 'the count went back')
        # Shared between processes: each process's realisation heard, at most one each.
        pooled: List[Any] = []
        shared = run_probabilistic(raw, iterations=6, seed=3, keep=['Dose'], workers=2, on_part=lambda *a: pooled.append(a))
        for k in range(len(plain.outputs)):
            self.assertTrue(np.array_equal(np.asarray(shared.values[k]), np.asarray(plain.values[k])), plain.labels[k])
        self.assertTrue(pooled and all(total == 6 and 0 <= part <= 2 for _, total, part in pooled), pooled)
        self.assertEqual(pooled[-1][0], 6)

    def test_a_parameter_given_a_distribution_per_scenario_draws_from_the_scenario_that_runs(self) -> None:
        # A run reads the scenario's value, so a realisation draws from the
        # scenario's distribution -- with a spread of the block's own or without
        # one -- and dy/dp and a calibration read the value the run reads.
        from kompartment.engine.builder import build_system
        from kompartment.engine.calibrate import variables_of
        from kompartment.engine.localsens import parameter_slots
        from kompartment.engine.probabilistic import design_for, sampling_plan
        per = {
            'Present': {'kind': 'unif', 'params': {'min': 0.01, 'max': 0.03}},
            'Warmer and wetter': {'kind': 'triang', 'params': {'min': 0.04, 'max': 0.06, 'mode': 0.05}},
            'Drier': {'kind': 'logu', 'params': {'min': 0.001, 'max': 0.009}},
        }
        values = {'Present': 0.02, 'Warmer and wetter': 0.05, 'Drier': 0.005}
        for own in (True, False):
            for scenario, spec in per.items():
                raw = example('scenarios')
                runoff = next(p for p in raw['parameters'] if p['name'] == 'Runoff')
                runoff['entries'] = [{'index': {'Climate': c}, 'value': values[c], 'pdf': per[c]} for c in per]
                if own:
                    runoff['pdf'] = {'kind': 'unif', 'params': {'min': 0.1, 'max': 0.2}}
                else:
                    runoff.pop('pdf', None)
                raw['scenario'] = scenario
                proj = kp.Model.from_dict(raw).project()
                sys_ = build_system(proj)
                plan = sampling_plan(proj, sys_)
                k = next(i for i, e in enumerate(plan) if e['name'] == 'Runoff')
                self.assertEqual(plan[k]['spec'], spec, scenario)
                self.assertEqual(plan[k]['index'], {}, scenario)
                d = design_for(proj, sys_, seed=4, iterations=20)
                lo, hi = spec['params']['min'], spec['params']['max']
                for i in range(20):
                    self.assertTrue(lo <= d.value_for(k, i) <= hi, (scenario, i, d.value_for(k, i)))
                slot = next(e for e in parameter_slots(sys_) if e['name'] == 'Runoff')
                self.assertEqual(slot['value'], values[scenario], scenario)
                variable = next(e for e in variables_of(raw) if e['key'] == 'Runoff')
                self.assertEqual(variable['value'], values[scenario], scenario)

    def test_a_chunk_starts_as_one_process_would(self) -> None:
        # A word in the list is no number: that realisation keeps the value the last one
        # left, as one process running them in order holds it -- in whichever process,
        # and at whichever end of its chunk, the realisation runs; and the value it ran
        # with is what the run records of it.
        held = [2e-4, 2e-4, 3e-4, 2.5e-4, 2.5e-4, 2.5e-4, 4e-4, 4e-4, 1e-4, 2e-4, 2e-4, 3e-4]
        words = self._listed([2e-4, 'x', 3e-4, 2.5e-4, 'x', 'x', 4e-4, 'x', 1e-4, 2e-4, 'x', 3e-4])
        numbers = self._listed(held)
        want = numbers.run_probabilistic(12, seed=3, keep=['Dose'])
        label = want.labels[0]
        for workers in (1, 3):
            with self.subTest(workers=workers):
                got = words.run_probabilistic(12, seed=3, keep=['Dose'], workers=workers)
                self.assertTrue(np.array_equal(got.realisations(label), want.realisations(label), equal_nan=True))
                self.assertEqual(list(got.samples[got.names.index('geoTransit')]), held)
        # Replayed on its own, a realisation whose draw is no number runs as it ran in the run.
        from kompartment.engine.probabilistic import run_realization
        replay = run_realization(words, 4, seed=3, iterations=12)
        entry = next(v for v in replay['values'] if v['name'] == 'geoTransit')
        self.assertEqual((entry['value'], entry['held']), (2.5e-4, True))
        series = replay['results'].series_many([o for o in replay['results'].outputs() if o['label'] == label])[0]
        self.assertTrue(np.array_equal(series, want.realisations(label)[4], equal_nan=True))

    def test_what_a_run_may_hold_can_be_the_machines(self) -> None:
        # A tab's limits by default; for a sample an engine holds, the application's
        # numbers in their place: float32 past ``most_bytes``, refused past it without
        # the go-ahead, and past ``asked_bytes`` even with it -- with workers too.
        from kompartment.engine.probabilistic import run_probabilistic
        raw = self._listed_raw([2e-4, 3e-4, 2.5e-4])
        whole = run_probabilistic(raw, iterations=12, seed=3, keep=['Dose'])
        held = 12 * len(whole.labels) * whole.t.size * 8
        for workers in (1, 2):
            with self.subTest(workers=workers):
                small = run_probabilistic(raw, iterations=12, seed=3, keep=['Dose'], workers=workers,
                                          most_bytes=held - 1, asked_bytes=held)
                self.assertEqual(small.values[0].dtype, np.float32)
                self.assertTrue(np.array_equal(small.values[0], whole.values[0].astype(np.float32)))
                with self.assertRaises(MemoryError):
                    run_probabilistic(raw, iterations=12, seed=3, keep=['Dose'], workers=workers,
                                      most_bytes=held // 4, asked_bytes=held)
                asked = run_probabilistic(raw, iterations=12, seed=3, keep=['Dose'], workers=workers, large=True,
                                          most_bytes=held // 4, asked_bytes=held)
                self.assertEqual(asked.values[0].dtype, np.float32)
                same = run_probabilistic(raw, iterations=12, seed=3, keep=['Dose'], workers=workers,
                                         most_bytes=held)
                self.assertTrue(np.array_equal(same.values[0], whole.values[0]))
        # Refused, large=True offered where it would go ahead -- and not where it was given, nor
        # where the run is past what it may come to as well; in the Julia and C++ engines' words.
        from kompartment.engine.probabilistic import estimate

        def refusal(**kw) -> str:
            with self.assertRaises(MemoryError) as caught:
                run_probabilistic(raw, iterations=12, seed=3, keep=['Dose'], most_bytes=held // 4, **kw)
            return str(caught.exception)
        head = (f"12 realisations of {len(whole.labels)} series over {whole.t.size} times is "
                f"{estimate(len(whole.labels), whole.t.size, 12, 'float32')['text']} even held as float32")
        self.assertEqual(refusal(asked_bytes=held), head + '; pass large=True to go ahead on a machine with the memory '
                         'for it, or choose fewer endpoints, or fewer realisations.')
        for kw in ({'large': True, 'asked_bytes': held // 4}, {'asked_bytes': held // 4}):
            self.assertEqual(refusal(**kw), head + ', more than a run may hold with large=True or without; '
                             'choose fewer endpoints, or fewer realisations.', kw)

    def test_a_tornados_ends_are_read_as_numbers_are_read(self) -> None:
        # ``Number(tornado.low ?? 0.05)``, as the application reads them: text as the number it
        # says, None as no end given; ``True`` has no ends of its own.
        from kompartment.engine.builder import build_system
        from kompartment.engine.probabilistic import design_for
        from kompartment.engine.project import Project
        project = Project(example('biosphere'))
        system = build_system(project)
        for tornado, want in ((True, (0.05, 0.95)), ({'low': None, 'high': None}, (0.05, 0.95)),
                              ({'low': '0.2', 'high': ' 0.8 '}, (0.2, 0.8)), ({'low': 'x'}, (math.nan, 0.95)),
                              ({'low': '', 'high': '0x1'}, (0.0, 1.0)), ({'low': True, 'high': [0.9]}, (1.0, 0.9)),
                              ({'low': 0.1, 'high': 0.7}, (0.1, 0.7))):
            t = design_for(project, system, tornado=tornado).stats['tornado']
            got = (t['low'], t['high'])
            self.assertTrue(all((math.isnan(a) and math.isnan(b)) or a == b for a, b in zip(got, want)), (tornado, got))

    @needs_app
    def test_a_tornado_or_a_design_is_asked_for_as_the_application_asks(self) -> None:
        # By any value JavaScript takes for true: an empty dictionary or list asks for one; 0, NaN
        # and '' do not. A design that is not a dictionary, or names no method, has an undefined
        # one and is refused by that name; settings that are not a dictionary are none.
        from test_engine_lang import engine

        from kompartment.engine.builder import build_system
        from kompartment.engine.probabilistic import design_for
        from kompartment.engine.project import Project
        cases = ([{'tornado': v} for v in ({}, [], 0, '', math.nan, 'x', '0', [0], 1, True, False, None)]
                 + [{'gsa': v} for v in ({}, [], 0, '', math.nan, True, 'sobol', False, None, {'method': None},
                                         {'options': {'samples': 4}}, {'method': 'ff', 'options': 5},
                                         {'method': 'ff', 'options': 'abc'}, {'method': 'ff', 'options': [1, 2]},
                                         {'method': 'ff', 'options': None}, {'method': 'morris', 'options': 0})]
                 + [{'tornado': {}, 'gsa': {'method': 'ff'}}, {'tornado': 0, 'gsa': {'method': 'ff'}}])
        js = engine('design', model=example('biosphere'), opts=cases)['designs']
        for opts, want in zip(cases, js):
            project = Project(example('biosphere'))
            try:
                d = design_for(project, build_system(project), **opts)
                s = d.stats
                got = {'kind': 'tornado' if s.get('tornado') else f"gsa {s['gsa']['method']}" if s.get('gsa')
                       else 'sample', 'iterations': d.iterations}
            except ValueError as e:
                got = {'error': str(e)}
            self.assertEqual(got, want, opts)

    def test_a_realisation_is_asked_for_among_those_held(self) -> None:
        # A part of a run holds fewer realisations than its design has: one asked for by
        # number is brought into those held, as the Julia and C++ engines bring it.
        from kompartment.engine.probabilistic import run_probabilistic
        from kompartment.service import _answer_sample
        raw = example('biosphere')
        part = run_probabilistic(raw, iterations=30, seed=3, keep=['Dose'], range_=(10, 20))
        with tempfile.TemporaryDirectory() as d:
            out = str(Path(d) / 'answer')
            for index, row in ((0, 0), (4, 4), (25, 9), (-3, 0)):
                _answer_sample('realisation', part, raw, {'series': [0], 'index': index, 'out': out})
                got = np.frombuffer(Path(out).read_bytes(), dtype='<f8')
                self.assertTrue(np.array_equal(got, np.asarray(part.values[0][row], dtype=float)), index)

    def test_only_the_first_realisation_fails_the_run(self) -> None:
        # An absurd rate breaks one realisation. The first fails the run; any other is
        # recorded and the run goes on -- with workers too, where it starts a chunk.
        for workers in (1, 2):
            with self.subTest(workers=workers):
                with self.assertRaises(Exception):
                    self._listed([1e308, 2e-4, 2e-4, 2e-4]).run_probabilistic(4, seed=1, keep=['Dose'], workers=workers)
                p = self._listed([2e-4, 2e-4, 1e308, 2e-4]).run_probabilistic(4, seed=1, keep=['Dose'],
                                                                              workers=workers)
                self.assertEqual((p.stats['failed'], list(p.ran)), (1, [1, 1, 0, 1]))
                self.assertTrue(np.isnan(p.realisations(p.labels[0])[2]).all())

    def test_progress_is_heard_after_every_realisation(self) -> None:
        # With workers too: each process says how far its slice has got, so
        # the caller hears the realisations as they are done, not only the
        # slices as they end. And watching changes nothing.
        import io
        m = kp.Model.from_dict(example('biosphere'))
        m.simulation.update(output_points=20)
        plain = m.run_probabilistic(12, seed=3, keep=['Dose'])
        label = plain.labels[0]
        for workers in (1, 2):
            with self.subTest(workers=workers):
                heard = []
                shown = io.StringIO()
                p = m.run_probabilistic(12, seed=3, keep=['Dose'], workers=workers, progress=shown,
                                        on_progress=lambda done, total: heard.append((done, total)))
                self.assertEqual(heard[-1], (12, 12))
                self.assertTrue(all(a[0] < b[0] for a, b in zip(heard, heard[1:])), heard)
                if workers == 1:
                    self.assertEqual([d for d, _ in heard], list(range(1, 13)))
                lines = shown.getvalue().splitlines()
                self.assertTrue(lines[0].startswith('Probabilistic run [') and '0/12 realisations' in lines[0], lines)
                self.assertEqual(lines[-1].split(' in ')[0], 'Probabilistic run: 12 realisations')
                self.assertTrue(np.array_equal(p.realisations(label), plain.realisations(label), equal_nan=True))

    def test_each_realisation_on_its_own_times(self) -> None:
        # own_times keeps each realisation on the solver's steps and the output times, as
        # the realisation replayed as a run reports them -- to the bit, compiled or not, in
        # one process or several -- and its series at the output times as a run on the
        # output times alone keeps them.
        from kompartment.engine.probabilistic import run_probabilistic, run_realization
        raw = example('biosphere')
        raw['simulation'].update(spacing='both', output_points=20)
        grid = run_probabilistic(raw, iterations=5, seed=3, keep=['Dose'])
        for compiled, workers in ((False, 1), (False, 2), ('auto', 1)):
            with self.subTest(compiled=compiled, workers=workers):
                own = run_probabilistic(raw, iterations=5, seed=3, keep=['Dose'], own_times=True, compiled=compiled,
                                        workers=workers)
                self.assertTrue(own.on_own_times)
                for label in own.labels:
                    self.assertTrue(np.array_equal(own.realisations(label), grid.realisations(label), equal_nan=True))
                for i in range(5):
                    replay = run_realization(raw, i, iterations=5, seed=3, compiled=compiled)['results']
                    self.assertTrue(np.array_equal(own.times_of(i), replay.t), i)
                    self.assertGreater(own.times_of(i).size, 20)
                    self.assertTrue(np.isin(grid.t, own.times_of(i)).all(), i)
                    for label, values in zip(own.labels, replay.series_many(own.outputs)):
                        self.assertTrue(np.array_equal(own.own(label, i), values), (label, i))
        # Without it, a realisation's own times are the output times.
        label = grid.labels[0]
        self.assertFalse(grid.on_own_times)
        self.assertTrue(np.array_equal(grid.times_of(2), grid.t))
        self.assertTrue(np.array_equal(grid.own(label, 2), grid.realisations(label)[2]))

    def test_own_times_are_the_steps_and_the_output_times(self) -> None:
        # Spaced otherwise, the output times would not be in every realisation, and the
        # statistics would have no times to be read at: refused before anything runs.
        from kompartment.engine.probabilistic import run_probabilistic
        raw = example('biosphere')
        for spacing, said in (('log', 'a grid'), ('linear', 'a grid'), ('solver', "the solver's steps alone")):
            raw['simulation']['spacing'] = spacing
            for workers in (1, 2):
                with self.subTest(spacing=spacing, workers=workers), self.assertRaises(ValueError) as caught:
                    run_probabilistic(raw, iterations=2, own_times=True, workers=workers)
                self.assertIn(f"spaced 'both' (this model's are {said})", str(caught.exception))

    def test_a_failed_realisation_on_its_own_times(self) -> None:
        # It has the output times, and NaN at them; the run goes on, its other realisations
        # on their own times.
        raw = self._listed_raw([2e-4, 2e-4, 1e308, 2e-4])
        raw['simulation']['spacing'] = 'both'
        for workers in (1, 2):
            with self.subTest(workers=workers):
                p = kp.Model.from_dict(raw).run_probabilistic(4, seed=1, keep=['Dose'], workers=workers, own_times=True)
                self.assertEqual((p.stats['failed'], list(p.ran)), (1, [1, 1, 0, 1]))
                self.assertTrue(np.array_equal(p.times_of(2), p.t))
                self.assertTrue(np.isnan(p.own(p.labels[0], 2)).all())
                self.assertGreater(p.times_of(3).size, p.t.size)
                self.assertFalse(np.isnan(p.own(p.labels[0], 3)).any())

    def test_the_progress_line(self) -> None:
        import io
        from kompartment.engine.progress import ProgressLine, clock

        class Terminal(io.StringIO):
            def isatty(self) -> bool:
                return True

        self.assertEqual((clock(5), clock(65), clock(3725)), ('0:05', '1:05', '1:02:05'))
        # In a terminal: redrawn in place, and the last word ends the line.
        t = Terminal()
        line = ProgressLine(4, stream=t)
        for done in range(1, 5):
            line(done)
        line.close(failed=1)
        out = t.getvalue()
        self.assertTrue(out.startswith('\r') and out.endswith('\n') and out.count('\n') == 1, repr(out))
        self.assertIn('Probabilistic run: 4 realisations in ', out)
        self.assertTrue(out.rstrip().endswith('1 failed'), repr(out))
        # In a file: a line per tenth, never the same tenth twice, then the last word.
        f = io.StringIO()
        line = ProgressLine(30, what='runs', stream=f)
        for done in range(1, 31):
            line(done)
        line.close()
        lines = f.getvalue().splitlines()
        self.assertEqual(len(lines), 1 + 9 + 1, lines)
        self.assertEqual(lines[-1].split(' in ')[0], 'Probabilistic run: 30 runs')
        # A run that stops says where.
        f = io.StringIO()
        line = ProgressLine(10, stream=f)
        line(3)
        line.close(stopped=True)
        self.assertTrue(f.getvalue().splitlines()[-1].startswith('Probabilistic run stopped after 3 of 10'))


class SensitivityAndCalibration(unittest.TestCase):
    def test_local_sensitivity_is_the_derivative(self) -> None:
        s = two_boxes().local_sensitivity(['k'])
        t = np.asarray(s['t'])
        b = next(st.base for st in s['states'] if st.name == 'B')  # the state's place in y
        # dB/dk = 100 t e^-kt
        got = np.asarray(s['sens'][0][b])
        want = 100 * t * np.exp(-0.1 * t)
        self.assertTrue(np.allclose(got, want, rtol=1e-4, atol=1e-6))

    def test_calibration_finds_the_rate(self) -> None:
        m = two_boxes(k=1.0)
        want = 100 * (1 - math.exp(-1.0))  # what k = 0.1 gives
        cal = m.calibrate([{'output': 'B', 'when': 'end', 'value': want}],
                          [{'key': 'k', 'lower': 1e-3, 'upper': 10, 'space': 'log'}],
                          max_evals=200, apply=True)
        self.assertTrue(cal['matched'], cal)
        self.assertAlmostEqual(m['k'].value, 0.1, delta=1e-3)

    def test_put_values(self) -> None:
        m = kp.Model.from_dict(example('biosphere'))
        self.assertEqual(m.put_values([{'key': 'Kd[I-129]', 'value': 0.25}, {'key': 'geoTransit', 'value': 7},
                                       {'key': 'Missing', 'value': 1}, {'key': 'Kd[I-129]', 'value': math.nan}]), 2)
        self.assertEqual(float(m['Kd'].value_at('I-129')), 0.25)
        self.assertEqual(float(m['geoTransit'].value), 7.0)


class Files(unittest.TestCase):
    def test_a_saved_run_opens_again(self) -> None:
        with tempfile.TemporaryDirectory() as d:
            res = kp.Model.from_dict(example('recorders')).run()
            res.save(Path(d) / 'run.zip')
            back = kp.load_results(Path(d) / 'run.zip')
            for label in res.labels:
                self.assertTrue(np.array_equal(back[label], res[label], equal_nan=True), label)
            data = res.to_hdf5(Path(d) / 'run.h5')
            self.assertEqual(data[:8], b'\x89HDF\r\n\x1a\n')
            self.assertEqual((Path(d) / 'run.h5').read_bytes(), data)

    def test_data_goes_out_and_comes_back(self) -> None:
        with tempfile.TemporaryDirectory() as d:
            m = kp.Model.from_dict(example('biosphere'))
            for suffix in ('.xlsx', '.h5'):
                path = Path(d) / f'data{suffix}'
                m.export_data(path)
                edited = kp.Model.from_dict(example('biosphere'))
                edited['Kd'].set_value(99.0, at='I-129')
                report = edited.import_data(path)
                self.assertEqual(report.values, len(m.data_rows()), suffix)
                self.assertEqual(float(edited['Kd'].value_at('I-129')), float(m['Kd'].value_at('I-129')))
                self.assertIn('values', str(report))
            with self.assertRaises(kp.EditError):
                m.export_data(Path(d) / 'data.csv')


if __name__ == '__main__':
    unittest.main()
