"""What a scene's arrows, the diagram's holdings and *Where it goes* read of a
run (``kompartment.engine.flows``), against the application's own
(test/fixtures/flows.json in the application, written by
test/flows-fixtures.mjs): the same run's states, as the application solved
them, given to this package's build of the same model, and every name, unit and
number of what each question comes to compared -- the numbers to the bit. And
the answers as the engine sends them to the page: a header and then the
series."""

from __future__ import annotations

import json
import struct
import unittest
from typing import Any, List, Tuple

import numpy as np

from helpers import APP

from kompartment.engine.builder import build_system
from kompartment.engine.flows import (ALL_NUCLIDES, account_answer, flow_account, held_and_carried, holdings_answer,
                                      scene_flows, scene_flows_answer)
from kompartment.engine.project import Project
from kompartment.engine.runner import Results

FIXTURE = APP / 'test' / 'fixtures' / 'flows.json'


def numbers(a: List[Any]) -> np.ndarray:
    return np.array([np.nan if v is None else float(v) for v in a], dtype=float)


def same(a: Any, b: Any) -> bool:
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    return a.shape == b.shape and bool(np.all((a == b) | (np.isnan(a) & np.isnan(b))))


def read_answer(data: bytes) -> Tuple[Any, np.ndarray]:
    """An answer read back as the page reads it: the header, and the series after it."""
    n = struct.unpack('<I', data[:4])[0]
    header = json.loads(data[4:4 + n].decode('utf-8'))
    at = 4 + n + (-(4 + n)) % 8
    return header, np.frombuffer(data[at:], dtype='<f8')


def run_of(case: Any) -> Results:
    project = Project(case['model'])
    system = build_system(project)
    rows = [numbers(row) for row in case['y']]
    return Results(project, system, {'t': numbers(case['t']), 'y': rows, 'stats': {}}, {})


class AsTheApplicationReadsIt(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.fx = json.loads(FIXTURE.read_text())

    def test_holdings_and_arrows(self) -> None:
        compared = 0
        for c in self.fx['cases']:
            r = run_of(c)
            for q in c['holdings']:
                want = q['expected']
                with self.subTest(c['name'], family=q['family']):
                    h = held_and_carried(r, q['family'])
                    self.assertEqual(h['family'], want['family'])
                    self.assertEqual([f['name'] for f in h['families']], [f['name'] for f in want['families']])
                    self.assertTrue(same([f['start'] for f in h['families']], [f['start'] for f in want['families']]))
                    self.assertEqual(h['unit'], want['unit'])
                    for part in ('held', 'carried'):
                        self.assertEqual([x['name'] for x in h[part]], [x['name'] for x in want[part]], part)
                        for got, expected in zip(h[part], want[part]):
                            self.assertTrue(same(got['series'], numbers(expected['series'])), got['name'])
                            compared += 1
                    header, data = read_answer(holdings_answer(h, len(r.t)))
                    self.assertEqual((header['family'], header['unit'], header['times']), (want['family'], want['unit'], len(r.t)))
                    flat = [x['series'] for x in h['held']] + [x['series'] for x in h['carried']]
                    self.assertTrue(same(data, np.concatenate(flat) if flat else np.zeros(0)))
            for q in c['flows']:
                want = q['expected']
                with self.subTest(c['name'], nuclide=q['nuclide']):
                    f = scene_flows(r, q['shapes'], q['nuclide'])
                    self.assertEqual((f['nuclide'], f['unit']), (want['nuclide'], want['unit']))
                    self.assertEqual([(a['from'], a['to'], a['lines'], a['others']) for a in f['arrows']],
                                     [(a['from'], a['to'], a['lines'], a['others']) for a in want['arrows']])
                    for got, expected in zip(f['arrows'], want['arrows']):
                        self.assertTrue(same(got['series'], numbers(expected['series'])))
                        compared += 1
                    header, data = read_answer(scene_flows_answer(f, len(r.t)))
                    self.assertEqual(len(header['arrows']), len(f['arrows']))
                    self.assertEqual(len(data), len(f['arrows']) * len(r.t))
        self.assertEqual(compared, 89)

    def test_where_it_goes(self) -> None:
        compared = 0
        for c in self.fx['cases']:
            r = run_of(c)
            for q in c['accounts']:
                want = q['expected']
                with self.subTest(c['name'], family=q['family']):
                    a = flow_account(r, q['family'])
                    self.assertEqual(a['family'], want['family'])
                    self.assertEqual([f['name'] for f in a['families']], [f['name'] for f in want['families']])
                    self.assertTrue(same([f['start'] for f in a['families']], [f['start'] for f in want['families']]))
                    self.assertEqual(a.get('unit', 'none'), want.get('unit', 'none'))
                    self.assertTrue(same(a['t'], numbers(want['t'])))
                    self.assertEqual([(x['key'], x['label'], x['block']) for x in a['places']],
                                     [(x['key'], x['label'], x['block']) for x in want['places']])
                    for got, expected in zip(a['places'], want['places']):
                        self.assertTrue(same(got['series'], numbers(expected['series'])), got['key'])
                        compared += 1
                    self.assertEqual([(x['kind'], x['name'], x['from'], x['to']) for x in a['links']],
                                     [(x['kind'], x['name'], x['from'], x['to']) for x in want['links']])
                    for got, expected in zip(a['links'], want['links']):
                        self.assertTrue(same(got['cum'], numbers(expected['cum'])), (got['kind'], got['name'], got['to']))
                        compared += 1
                    header, data = read_answer(account_answer(a))
                    T = len(a['t'])
                    self.assertEqual((header['family'], header['times'], len(header['places']), len(header['links'])),
                                     (want['family'], T, len(want['places']), len(want['links'])))
                    self.assertEqual(len(data), T * (1 + len(a['places']) + len(a['links'])))
                    flat = [a['t'], *[x['series'] for x in a['places']], *[x['cum'] for x in a['links']]]
                    self.assertTrue(same(data, np.concatenate(flat)))
        self.assertEqual(compared, 101)

    def test_too_many_numbers_to_draw_are_refused_in_the_applications_words(self) -> None:
        c = self.fx['cases'][2]
        project = Project(c['model'])
        r = Results(project, build_system(project), {'t': np.zeros(4_000_000), 'y': [], 'stats': {}}, {})
        with self.assertRaises(ValueError) as said:
            scene_flows(r, c['flows'][0]['shapes'], ALL_NUCLIDES)
        self.assertTrue(str(said.exception).startswith('What moves between the shapes is '))
        self.assertIn('4,000,000 output times', str(said.exception))


if __name__ == '__main__':
    unittest.main()
