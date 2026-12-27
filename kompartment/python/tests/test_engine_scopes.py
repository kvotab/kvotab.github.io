"""What the engine reads for a name, and in which order a block that reads itself is worked out.

A name is looked up at many places -- to put the blocks in order, to find which never change, to convert a number with
a unit, to find the slot -- and each has to look from where the name was written: in an equation the sub-system of its
block, in the body of a function that of the function, wherever it is called from. One that looks elsewhere than the
others gives a number that is wrong without a word: nought, or what the evaluation before left.

The application's own tests of it are in ``test/scopes.js``, with a reading of the rules by itself. Here models made by
chance (the same from the same seeds) go to both engines: refused with the same words, or put together in the same order
and coming to the same values, derivatives and entries of the Jacobian. What is written by hand has its numbers here.
"""

from __future__ import annotations

import copy
import random
import unittest
from typing import Any, Dict, List, Optional

import numpy as np

from helpers import example, needs_app
from test_engine_lang import engine
from test_engine_parity import close, numbers

from kompartment.engine.builder import BuildError, build_system
from kompartment.engine.lang import parse, reference_nodes
from kompartment.engine.project import Project

SIMULATION = {'start_time': 0, 'end_time': 10, 'output_points': 3, 'spacing': 'linear', 'time_unit': 'year'}


def lists(**named: str) -> List[Dict[str, Any]]:
    return [{'name': name, 'indices': [{'name': i, 'enabled': True} for i in indices.split()]}
            for name, indices in named.items()]


def model(**more: Any) -> Dict[str, Any]:
    out = {'name': 'x', 'simulation': dict(SIMULATION), 'index_lists': [],
           'compartments': [{'name': 'C', 'initial': '1', 'index_lists': []}], **copy.deepcopy(more)}
    for kind in ('parameters', 'expressions', 'lookups', 'compartments'):
        for b in out.get(kind, []):
            b.setdefault('index_lists', [])
    return out


def block(name: str, equation: str, **more: Any) -> Dict[str, Any]:
    return {'name': name, 'equation': equation, **more}


def function(name: str, parameters: str, equation: str, **more: Any) -> Dict[str, Any]:
    return {'name': name, 'parameters': parameters.split(), 'equation': equation, **more}


def curve(top: float, **more: Any) -> Dict[str, Any]:
    return {'name': 'Curve', 'argument': 'x', 'points': [[0, 0], [10, top]], **more}


def values(m: Dict[str, Any], name: str) -> List[Any]:
    """What a block comes to at 0, 5 and 10, asked for in that order, and then at 0 again."""
    s = build_system(Project(m))
    a = s.builder.alg_by_name[name]
    y = s.initial_state()

    def at(t: float) -> List[float]:
        return [float(f'{v:.12g}') for v in np.array(s.evaluate_algebraic(t, y))[a.base:a.base + a.width]]
    out = [at(t) for t in (0.0, 5.0, 10.0)]
    assert at(0.0) == out[0], f'{name} at 0, asked for again: {at(0.0)}, not {out[0]}'
    return [v[0] for v in out] if a.width == 1 else out


def start(m: Dict[str, Any]) -> List[float]:
    return build_system(Project(m)).initial_state().tolist()


class Names(unittest.TestCase):
    def refused(self, m: Dict[str, Any], words: str) -> None:
        with self.assertRaises(BuildError) as e:
            build_system(Project(m))
        self.assertIn(words, str(e.exception))

    def test_the_body_of_a_function_reads_its_own_sub_system_wherever_it_is_called_from(self) -> None:
        twice = function('Twice', 'x', 'x * Rain', system='Bio')
        for rain, want in (('1 + time', [2, 12, 22]), ('7', [14, 14, 14]), ('1 + C', [4, 4, 4])):
            with self.subTest(rain=rain):
                m = model(functions=[twice], expressions=[block('A', 'Bio.Twice(2)'), block('Rain', rain, system='Bio')])
                self.assertEqual(values(m, 'A'), want)
        # One at the top level, called where the name it reads is another block's: by one beside it, and by that block.
        mix = function('Mix', 'x', 'x * Water')
        water = block('Water', '1 + time')
        m = model(functions=[mix], expressions=[block('Water', '100', system='Bio'), block('A', 'Mix(2)', system='Bio'), water])
        self.assertEqual(values(m, 'Bio.A'), [2, 12, 22])
        m = model(functions=[mix], expressions=[block('Water', 'Mix(2)', system='Bio'), water])
        self.assertEqual(values(m, 'Bio.Water'), [2, 12, 22])
        # An argument means what it means at the call.
        m = model(functions=[function('F', 'x', 'x * Water', system='Bio')],
                  expressions=[block('A', 'Bio.F(Water)'), block('Water', '3', system='Bio'), water])
        self.assertEqual(values(m, 'A'), [3, 18, 33])

    def test_a_table_that_is_called_in_a_body_is_the_one_the_body_could_see(self) -> None:
        m = model(functions=[function('F', 'x', 'Curve(x)', system='Bio')], lookups=[curve(100, system='Bio')],
                  expressions=[block('A', 'Bio.F(time)')])
        self.assertEqual(values(m, 'A'), [0, 50, 100])
        m = model(functions=[function('F', 'x', 'Curve(x)')], lookups=[curve(1), curve(100, system='NF')],
                  expressions=[block('A', 'F(time)', system='NF')])
        self.assertEqual(values(m, 'NF.A'), [0, 0.5, 1])
        # One in an argument, on its way into a body of another sub-system, is the caller's.
        m = model(functions=[function('F', 'x', '2 * x', system='Bio')], lookups=[curve(1), curve(100, system='Bio')],
                  expressions=[block('A', 'Bio.F(Curve(time))')])
        self.assertEqual(values(m, 'A'), [0, 1, 2])
        # ...and so is one with a number in it that has a unit, of which each place it goes to has a copy.
        m['parameters'] = [{'name': 'Depth', 'value': 2, 'unit': 'm', 'index_lists': []}]
        m['expressions'][0]['equation'] = 'Bio.F(Curve(Depth + 1000[mm]))'
        self.assertEqual(values(m, 'A'), [0.6, 0.6, 0.6])

    def test_every_name_of_an_equation_is_met_in_the_order_they_are_written_wherever_in_it_they_stand(self) -> None:
        self.assertEqual([node.name for node in reference_nodes(parse('(a > -b ? c + d : max(e, -f)) * g'))], list('abcdefg'))
        # So what is read there is worked out first, wherever its block stands among the others.
        for equation, want in (('-W', [-1, -6, -11]), ('max(2, W)', [2, 6, 11]), ('if(W > 3, 1, 2)', [2, 1, 1]), ('W > 3 ? 1 : 2', [2, 1, 1]),
                               ('time < 3 ? W : 0', [1, 0, 0]), ('time < 3 ? 0 : W', [0, 6, 11])):
            with self.subTest(equation=equation):
                self.assertEqual(values(model(expressions=[block('A', equation), block('W', '1 + time')]), 'A'), want)

    def test_a_number_with_a_unit_is_converted_in_a_body_and_as_an_argument(self) -> None:
        depth = {'name': 'Depth', 'value': 2, 'unit': 'm'}
        wide = {'name': 'Wide', 'value': 5, 'unit': 'cm'}
        for body, called, want in (
                (None, 'Depth + 1000[mm]', 3), ('x + 1000[mm]', 'F(Depth)', 3), ('x + Depth', 'F(1000[mm])', 3),
                # One number that goes to two places is converted at each by what it stands against there.
                ('(x + Depth) * (x + Wide)', 'F(1000[mm])', 315), ('x + 1000[mm]', 'F(Depth) * F(Wide)', 315)):
            with self.subTest(body=body, called=called):
                m = model(parameters=[depth, wide], functions=[function('F', 'x', body)] if body else [],
                          expressions=[block('A', called)])
                self.assertEqual(values(m, 'A')[0], want)
        # By the unit of the block that the body reads, not of the caller's of that name.
        m = model(functions=[function('F', 'x', 'x * (Depth + 1000[mm])', system='Bio')], expressions=[block('A', 'Bio.F(1)')],
                  parameters=[depth, {'name': 'Depth', 'value': 5, 'unit': 'cm', 'system': 'Bio'}])
        self.assertEqual(values(m, 'A')[0], 105)

    def test_a_name_is_the_block_of_its_own_sub_system_whatever_kind_that_is(self) -> None:
        # Water reads NF.A, and NF.A the Water of NF: nothing goes round.
        top = [block('Water', 'NF.A * 2'), block('A', 'Water + 1', system='NF')]
        own = {'name': 'Water', 'system': 'NF'}
        self.assertEqual(values(model(expressions=top, compartments=[{**own, 'initial': '4'}]), 'Water'), [10, 10, 10])
        self.assertEqual(values(model(expressions=top, parameters=[{**own, 'value': 4}]), 'Water'), [10, 10, 10])
        self.assertEqual(values(model(expressions=top, lookups=[{**own, 'points': [[0, 4], [10, 9]]}]), 'Water'), [10, 15, 20])
        # One with dots in it is a block's whole path, wherever it is written.
        self.assertEqual(values(model(expressions=[block('A', 'NF.Water', system='Bio'), block('Water', '1', system='NF'),
                                                   block('Water', '2', system='Bio.NF')]), 'Bio.A'), [1, 1, 1])

    def test_a_function_shares_its_names_with_the_other_blocks(self) -> None:
        f = function('F', 'x', 'x * 2', system='Bio')
        self.assertEqual(values(model(functions=[f], expressions=[block('A', 'Bio.F(3)')]), 'A'), [6, 6, 6])
        two = [f, function('F', 'x y', 'x * y')]
        m = model(functions=two, expressions=[block('A', 'F(3, 4)'), block('B', 'F(3)', system='Bio')])
        self.assertEqual((values(m, 'A')[0], values(m, 'Bio.B')[0]), (12, 6))
        self.refused(model(functions=[f], expressions=[block('A', 'F(3)')]), "Unknown function 'F' in \"F(3)\". If 'F'")
        # Hidden by a block of another kind, read as what it is not, and switched off.
        three = {'name': 'F', 'value': 3}
        self.refused(model(functions=[function('F', 'x', 'x')], parameters=[{**three, 'system': 'Bio'}],
                           expressions=[block('A', '1 + F(2)', system='Bio')]),
                     "'F' has a value and is not a function, so it is not called as in \"1 + F(2)\". To multiply it by "
                     'what is in the brackets, write F * (…).')
        self.refused(model(functions=[f], parameters=[three], expressions=[block('A', 'F * 2', system='Bio')]),
                     "'F' is a function, so it has no value of its own: call it, as F(x).")
        self.refused(model(functions=[{**function('F', 'x', 'x'), 'enabled': False}], expressions=[block('A', 'F(2)')]),
                     "'F' is disabled, so it has no value for this equation to read. Enable 'F', or disable this block "
                     'as well.')

    def test_an_initial_condition_reads_what_every_other_equation_there_would_read(self) -> None:
        def beginning(initial: str, **more: Any) -> Dict[str, Any]:
            c = {'name': 'C', 'system': 'NF', 'initial': initial}
            return model(**{'parameters': [{'name': 'Water', 'value': 5}], **more,
                            'compartments': [c, *more.get('compartments', [])]})
        own = {'name': 'Water', 'system': 'NF'}
        self.assertEqual(start(beginning('Water')), [5])
        for more, why in (({'expressions': [{**own, 'equation': 'time'}]}, 'its value changes over the run. Only'),
                          ({'compartments': [{**own, 'initial': '1'}]}, 'it is a compartment'),
                          ({'lookups': [{**own, 'points': [[0, 1], [10, 2]]}]}, 'being read from a table at the clock')):
            with self.subTest(why=why):
                self.refused(beginning('Water', **more), 'Initial condition cannot read \'Water\': ')
                self.refused(beginning('Water', **more), why)
        self.assertEqual(start(beginning('Curve(2) * 3', lookups=[curve(10)])), [6])
        self.assertEqual(start(beginning('Curve(Water)', lookups=[curve(10)])), [5])
        by_index = {**curve(10), 'index_lists': ['D'], 'entries': [{'index': {'D': 'b'}, 'points': [[0, 0], [10, 100]]}]}
        self.assertEqual(start(model(index_lists=lists(D='a b'), lookups=[by_index],
                                     compartments=[{'name': 'C', 'initial': 'Curve(2)', 'index_lists': ['D']}])), [2, 20])
        # Through a function: what stands still in the function's sub-system may be read, what moves may not.
        bio = function('F', 'x', 'x * Rain', system='Bio')
        for initial in ('Bio.F(2)', 'A'):
            for rain, why in (('6', None), ('6 + time', 'its value changes over the run')):
                with self.subTest(initial=initial, rain=rain):
                    m = beginning(initial, functions=[bio], expressions=[block('Rain', rain, system='Bio'), block('A', 'Bio.F(2)')])
                    if why:
                        self.refused(m, why)
                    else:
                        self.assertEqual(start(m), [12])
        # A name that is nobody's, where it is written; and that of a block which is switched off.
        self.refused(beginning('Bio.F(2)', functions=[bio]), "'Rain' is not one of those in 'Bio' or at the top level.")
        off = "'Water' is disabled, so it has no value for this equation to read. Enable 'Water', or disable this block as well."
        dark = {'parameters': [{'name': 'Water', 'value': 5, 'enabled': False}]}
        self.refused(beginning('Water', **dark), off)
        self.refused(model(expressions=[block('A', 'Water + 1', system='NF')], **dark), off)

    def test_a_release_is_a_constant_weighing_only_where_the_name_is_the_paths(self) -> None:
        # Whether the matrix is one for the whole run, which a solver then factorises once.
        rock = {**example('farfield')['farfields'][0], 'name': 'Rock', 'kd_m': '0.01', 'de_m': '1e-6', 'index_lists': []}
        flow = {'multiply_by_donor': False, 'rate': 'Rock', 'index_lists': []}

        def constant(out: Dict[str, Any], **more: Any) -> bool:
            into = {'name': 'In', 'from': 'S', 'to': 'Rock', 'rate': '0.1', 'index_lists': []}
            m = model(farfields=[rock], transfers=[into, {'name': 'Out', **flow, **out}], **more, compartments=[
                {'name': 'S', 'initial': '1'}, {'name': 'V', 'system': 'NF', 'initial': '3'}])
            return bool(build_system(Project(m)).jacobian['constant'])
        self.assertTrue(constant({'from': 'Rock', 'to': 'S'}))
        other = [block('Rock', 'V * V', system='NF')]
        self.assertFalse(constant({'from': 'NF.V', 'system': 'NF'}, expressions=other))
        # ...where it is written: read by a function, in that one's sub-system.
        let = function('Let', '', 'Rock')
        self.assertTrue(constant({'from': 'Rock', 'to': 'S', 'system': 'NF', 'rate': 'Let()'}, functions=[let], expressions=other))
        self.assertFalse(constant({'from': 'NF.V', 'rate': 'NF.Let()'}, functions=[{**let, 'system': 'NF'}], expressions=other))


class ReadsItself(unittest.TestCase):
    def over(self, entries: Dict[str, str], equation: str = '1', dims: str = 'D') -> Dict[str, Any]:
        """``Head`` with an equation of its own at some indices, written ``a`` or ``a u``."""
        return model(index_lists=lists(D='a b c', E='u v'), expressions=[block('Head', equation, index_lists=dims.split(), entries=[
            {'index': dict(zip(dims.split(), at.split())), 'equation': e} for at, e in entries.items()])])

    def refusal(self, m: Dict[str, Any]) -> str:
        with self.assertRaises(BuildError) as e:
            build_system(Project(m))
        return str(e.exception)

    def test_at_another_index_that_is_worked_out_first_whichever_stands_first_in_the_list(self) -> None:
        for order in ('top mid low', 'low mid top', 'mid low top', 'low top mid'):
            with self.subTest(order=order):
                head = values(model(index_lists=lists(D=order), expressions=[block('Head', '1 + time', index_lists=['D'], entries=[
                    {'index': {'D': 'mid'}, 'equation': 'Head[top] * 2'}, {'index': {'D': 'low'}, 'equation': 'Head[mid] * 2'}])]), 'Head')
                at = [dict(zip(order.split(), row)) for row in head]
                self.assertEqual([(v['top'], v['mid'], v['low']) for v in at], [(1, 2, 4), (6, 12, 24), (11, 22, 44)])
        # Each after all that it reads, whichever of them stands first.
        for order in ('a b c', 'b c a', 'c b a', 'b a c'):
            with self.subTest(order=order):
                head = values(model(index_lists=lists(D=order), expressions=[block('H', '1 + time', index_lists=['D'], entries=[
                    {'index': {'D': 'a'}, 'equation': 'H[b] + 10 * H[c]'}, {'index': {'D': 'c'}, 'equation': '3 * time'}])]), 'H')
                self.assertEqual([row[order.split().index('a')] for row in head], [1, 156, 311])
        # Over two lists, where only one of them is read across.
        p = {'name': 'p', 'value': 1, 'index_lists': ['E'], 'entries': [{'index': {'E': 'v'}, 'value': 10}]}
        two = model(index_lists=lists(D='a b', E='u v'), parameters=[p], expressions=[block(
            'H', 'H[b] + 1', index_lists=['D', 'E'], entries=[{'index': {'D': 'b'}, 'equation': 'p * (1 + time)'}])])
        self.assertEqual(values(two, 'H'), [[2, 11, 1, 10], [7, 61, 6, 60], [12, 111, 11, 110]])

    def test_what_the_state_does_reaches_it_in_the_same_evaluation_and_the_jacobian_has_it(self) -> None:
        s = build_system(Project(model(
            index_lists=lists(D='a b'), compartments=[{'name': 'C', 'initial': '1', 'dydt': 'H[a]'}],
            expressions=[block('H', 'H[b] * 3', index_lists=['D'], entries=[{'index': {'D': 'b'}, 'equation': 'C * C'}])])))
        for c in (2.0, 5.0):
            y = np.array([c])
            self.assertEqual(s.dydt(0.0, y).tolist(), [3 * c * c])
            self.assertEqual(s.jacobian['pattern'].matrix(s.jacobian['evaluate'](0.0, y)).toarray().tolist(), [[6 * c]])

    def test_a_chain_may_be_as_long_as_its_list(self) -> None:
        names = [f'i{k}' for k in range(3000)]
        chain = values(model(index_lists=lists(D=' '.join(names)), expressions=[block('H', '1 + time', index_lists=['D'], entries=[
            {'index': {'D': name}, 'equation': f'H[{after}] + 1'} for name, after in zip(names, names[1:])])]), 'H')
        self.assertEqual((chain[0][0], chain[1][0], chain[2][2999]), (3000, 3005, 11))

    def test_round_a_ring_is_refused_and_it_is_said_which(self) -> None:
        self.assertEqual(self.refusal(self.over({}, 'Head[a] * 2 + 1')),
                         "Head: 'Head' refers to itself at a. An equation cannot read its own value: there is nothing to read "
                         'until it has been worked out. Give that index an equation of its own.')
        self.assertIn("'Head' refers to itself at a, u. ", self.refusal(self.over({'a u': 'Head[a][u]'}, dims='D E')))
        themselves = '. Expressions and transfer rates may not depend on themselves, directly or indirectly.'
        self.assertEqual(self.refusal(self.over({'a': 'Head[c]', 'b': 'Head[a]', 'c': 'Head[b]'})),
                         'Head: Circular reference: Head[a] -> Head[c] -> Head[b] -> Head[a]' + themselves)
        self.assertEqual(self.refusal(self.over({'a u': 'Head[a][v]', 'a v': 'Head[a][u]'}, dims='D E')),
                         'Head: Circular reference: Head[a][u] -> Head[a][v] -> Head[a][u]' + themselves)
        # Which of them comes first is another at another time, so no order will do.
        self.assertIn('Circular reference: Head[a] -> Head[b] -> Head[a]. ',
                      self.refusal(self.over({'a': 'if(time > 5, Head[b], 3)', 'b': 'if(time > 5, 4, Head[a])'})))
        self.assertIn("name that index -- 'Head[<index>]'", self.refusal(self.over({}, 'Head + 1')))
        # One that reads itself at an index there is not is refused in its turn: after what is wrong with a block before it.
        wrong = [block('A', 'Nobody'), block('Head', 'Head[z]', index_lists=['D'])]
        for expressions, words in ((wrong, "A: Unknown name 'Nobody'. "), (wrong[::-1], "Head: 'z' is not an index of any list that 'Head' is indexed by (D)")):
            self.assertIn(words, self.refusal(model(index_lists=lists(D='a b'), expressions=expressions)))
        # With an equation of its own for that index it runs.
        self.assertEqual(values(self.over({'a': '1'}, 'Head[a] * 2 + 1'), 'Head')[0], [1, 3, 3])


# ---------------------------------------------------------------- by chance

INDICES = {'Object': 'a b c d', 'Wet': 'a b', 'Site': 'x y z', 'Region': 'n s'}
SYSTEMS = ('', 'Bio', 'NF', 'Bio.Deep')
NAMES = ('Water', 'Flow', 'Kd', 'Soil', 'F', 'Curve')


class Drawn:
    """A small model in which the same few names are used in four sub-systems by blocks of every kind, with equations
    made of the others: by index or not, through functions and tables, and with numbers that have units."""

    def __init__(self, seed: int) -> None:
        self.r = r = random.Random(seed)
        self.blocks: List[Dict[str, Any]] = []
        for system in SYSTEMS:
            for name in NAMES:
                if r.random() > 0.42:
                    continue
                usual = {'F': 'function', 'Curve': 'called'}.get(name)
                kind = usual if usual and r.random() < 0.85 else r.choice(('parameter', 'expression', 'expression', 'compartment', 'clock'))
                dims = [] if kind == 'function' or r.random() < 0.45 else r.choice(
                    (['Object'], ['Wet'], ['Site'], ['Object', 'Site'], ['Site', 'Object'], ['Region']))
                self.blocks.append({'q': f'{system}.{name}' if system else name, 'name': name, 'system': system, 'kind': kind,
                                    'dims': dims, 'parameters': r.choice((['p'], ['p', 'Kd'])) if kind == 'function' else [], 'rank': r.random()})
        self.by_name = {b['q']: b for b in self.blocks}

    def meant(self, written: str, system: str) -> Optional[Dict[str, Any]]:
        own = None if '.' in written or not system else self.by_name.get(f'{system}.{written}')
        return own or self.by_name.get(written)

    def number(self) -> str:
        r = self.r
        unit = f"[{r.choice(('m', 'km', 'cm', '1/year', '1/day'))}]" if r.random() < 0.18 else ''
        return r.choice(('1', '2', '0.5', '3', '10', '1000')) + unit

    def reference(self, me: Dict[str, Any], first: bool) -> str:
        r = self.r
        if me['parameters'] and r.random() < 0.55:
            return r.choice(me['parameters'])
        for _ in range(7):
            written = r.choice([b['q'] for b in self.blocks]) if r.random() < 0.12 else r.choice(NAMES)
            b = self.meant(written, me['system'])
            # It reads those before it, but for once in a while: most would go round otherwise.
            if b is None or b['kind'] in ('function', 'called') and r.random() < 0.98:
                continue
            still = b['kind'] == 'parameter' or b['kind'] == 'expression' and r.random() < 0.4
            if r.random() < 0.005 or (still if first else b['kind'] in ('parameter', 'compartment', 'clock') or b['rank'] < me['rank']):
                return written + ''.join(f'[{r.choice(INDICES[d].split())}]' for d in b['dims']
                                         if d not in me['dims'] or r.random() < 0.25)
        return self.number()

    def equation(self, me: Dict[str, Any], depth: int, first: bool = False) -> str:
        r = self.r
        part = lambda: self.equation(me, depth - 1, first)  # noqa: E731
        at = r.random()
        if depth <= 0 or at < 0.25:
            return self.number() if r.random() < 0.3 else self.reference(me, first)
        if at < 0.6:
            return f"({part()} {r.choice('+-*+')} {part()})"
        if at < 0.72:
            return f'if({part()} > {part()}, {part()}, {part()})'
        if at < 0.78:
            return self.number() if first else 'time()'
        written = r.choice(('F', 'Curve')) if r.random() < 0.9 else r.choice([b['q'] for b in self.blocks])
        b = self.meant(written, me['system'])
        if b is None or b['kind'] not in ('function', 'called') or b['kind'] == 'function' and not (first or b['rank'] < me['rank']):
            return part()
        return f"{written}({', '.join(part() for _ in b['parameters'] or 'x')})"

    def own_index(self, me: Dict[str, Any], index: Dict[str, str]) -> str:
        """The equation of one index, which may read the block at another."""
        r = self.r
        e = self.equation(me, r.choice((1, 2)))
        if r.random() < 0.5:
            return e
        own = me['name'] + ''.join(f'[{index[d] if d in index and r.random() < 0.25 else r.choice(INDICES[d].split())}]' for d in me['dims'])
        return r.choice((f'{own} + 1', f'{own} * 2 + {e}', f'if({e} > 1, {own}, 3)', f'if({own} > 2, 5, {e})'))

    def entries(self, me: Dict[str, Any], share: float, key: str, make: Any) -> List[Dict[str, Any]]:
        r, out = self.r, []
        if me['dims'] and r.random() < share:
            over = [r.choice(me['dims'])] if len(me['dims']) > 1 and r.random() < 0.4 else me['dims']
            tuples: List[Dict[str, str]] = [{}]
            for d in over:
                tuples = [{**t, d: i} for t in tuples for i in INDICES[d].split()]
            out = [{'index': t, key: make(t)} for t in tuples if r.random() < 0.7]
        return out

    def model(self) -> Dict[str, Any]:
        r = self.r
        m = model(compartments=[], parameters=[], expressions=[], lookups=[], functions=[], inflows=[],
                  systems=[s for s in SYSTEMS if s], index_lists=lists(**INDICES))
        m['index_lists'][1]['sub_set_of'] = 'Object'
        m['index_lists'][3]['mapping'] = {'to': 'Object', 'pairs': [
            {'from': 'n', 'to': 'a'}, {'from': 'n', 'to': 'b'}, {'from': 's', 'to': 'c'}, {'from': 's', 'to': 'd'}]}
        for b in self.blocks:
            head = {'name': b['name'], 'system': b['system'], 'index_lists': b['dims'], 'unit': r.choice(('', 'm', 'km', 'cm', '1/year'))}
            if b['kind'] == 'parameter':
                m['parameters'].append({**head, 'value': r.choice((1, 2, 0.5, 7)), 'entries': self.entries(b, 0.5, 'value', lambda _: r.choice((1, 4, 0.1)))})
            elif b['kind'] == 'compartment':
                m['compartments'].append({**head, 'initial': self.equation(b, 2, first=True), 'entries': self.entries(b, 0.3, 'initial', lambda _: self.equation(b, 1, first=True))})
                if r.random() < 0.6:
                    m['inflows'].append({'name': f"To{b['name']}", 'system': b['system'], 'to': b['q'], 'index_lists': b['dims'], 'rate': self.equation({**b, 'rank': 2}, 2)})
            elif b['kind'] == 'function':
                m['functions'].append({'name': b['name'], 'system': b['system'], 'parameters': b['parameters'], 'equation': self.equation(b, 2)})
            elif b['kind'] == 'expression':
                m['expressions'].append({**head, 'equation': self.equation(b, r.choice((1, 2, 3))), 'entries': self.entries(b, 0.6, 'equation', lambda t: self.own_index(b, t))})
            else:
                m['lookups'].append({**head, 'points': [[0, 1], [2, 5], [10, 3]], **({'argument': 'x'} if b['kind'] == 'called' else {})})
        return m


@needs_app
class ByChance(unittest.TestCase):
    def test_random_models_are_put_together_as_the_application_does_it_or_refused_with_its_words(self) -> None:
        models = [Drawn(seed).model() for seed in range(1, 701)]
        times = [0.0, 3.5]
        became = {'ran': 0, 'refused': 0, 'in another order': 0}
        for seed, (m, theirs) in enumerate(zip(models, engine('built', models=models, times=times)['models']), 1):
            with self.subTest(seed=seed):
                try:
                    s = build_system(Project(m))
                except BuildError as e:
                    self.assertEqual(str(e), theirs.get('error'))
                    became['refused'] += 1
                    continue
                self.assertNotIn('error', theirs)
                blocks = s.builder.algebraic
                turns = {a.name: list(a.turn) for a in blocks if a.turn is not None}
                became['in another order' if turns else 'ran'] += 1
                self.assertEqual([a.name for a in blocks], theirs['order'])
                self.assertEqual(turns, theirs['turns'])
                # A table read at an argument counts with what follows the clock here, whatever the argument is: a
                # matrix may be taken to move that the application keeps, never the other way round.
                self.assertTrue(theirs['constant'] or not s.jacobian.get('constant'))
                self.assertTrue(close(s.initial_state(), numbers(theirs['start']), 1e-12))
                y = numbers(theirs['y'])
                for t, p in zip(times, theirs['points']):
                    self.assertTrue(close(s.dydt(t, y), numbers(p['dydt']), 1e-10), f'the derivative at {t}')
                    self.assertTrue(close(np.array(s.evaluate_algebraic(t, y))[:s.nalg], numbers(p['X'])[:s.nalg], 1e-12), f'the slots at {t}')
                    self.assertEqual(bool(s.jacobian['available']), p['J'] is not None)
                    if p['J']:
                        J = s.jacobian['pattern'].matrix(s.jacobian['evaluate'](t, y)).toarray()
                        self.assertTrue(close(J, np.array([numbers(row) for row in p['J']]), 1e-9), f'the Jacobian at {t}')
        self.assertGreater(min(became['ran'], became['refused']), 100, became)
        self.assertGreater(became['in another order'], 20, became)


if __name__ == '__main__':
    unittest.main()
