"""What a Profile part reads of a run (``kompartment.engine.profiles``), against
the application's own (test/fixtures/profiles.json in the application, written
by test/profiles-fixtures.mjs): the same run's states, as the application
solved them, given to this package's build of the same model, and every field
and number of what each chain comes to compared -- the numbers to the bit --
or the words it is refused in. And the answer as the engine sends it to the
page: a header, then the depths, then the values."""

from __future__ import annotations

import json
import struct
import unittest
from typing import Any, List, Tuple

import numpy as np

from helpers import APP

from kompartment.engine.builder import build_system
from kompartment.engine.profiles import PROFILE_MOST, ProfileError, chain_profile, profile_answer
from kompartment.engine.project import Project
from kompartment.engine.runner import Results

FIXTURE = APP / 'test' / 'fixtures' / 'profiles.json'
FIELDS = ('chain', 'kind', 'nuclide', 'nuclides', 'unit', 'along', 'release', 'layers', 'times')


def numbers(a: List[Any]) -> np.ndarray:
    return np.array([np.nan if v is None else float(v) for v in a], dtype=float)


def same(a: Any, b: Any) -> bool:
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    return a.shape == b.shape and bool(np.all((a == b) | (np.isnan(a) & np.isnan(b))))


def read_answer(data: bytes) -> Tuple[Any, np.ndarray]:
    """An answer read back as the page reads it: the header, and the numbers after it."""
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

    def test_chains_read_by_place(self) -> None:
        compared = refused = 0
        for c in self.fx['cases']:
            r = run_of(c)
            for q in c['profiles']:
                with self.subTest(c['name'], chain=q['chain'], nuclide=q['nuclide']):
                    if 'error' in q:
                        with self.assertRaises(ProfileError) as said:
                            chain_profile(r, q['chain'], q['nuclide'])
                        self.assertEqual(str(said.exception), q['error'])
                        refused += 1
                        continue
                    want = q['expected']
                    p = chain_profile(r, q['chain'], q['nuclide'])
                    self.assertEqual({k: p[k] for k in FIELDS}, {k: want[k] for k in FIELDS})
                    self.assertEqual(p.get('names'), want.get('names'))
                    self.assertEqual(p['depth'] is None, want['depth'] is None)
                    if want['depth'] is not None:
                        self.assertTrue(same(p['depth'], numbers(want['depth'])), (list(p['depth']), want['depth']))
                    self.assertTrue(same(p['values'], numbers(want['values'])))
                    compared += 1
                    header, data = read_answer(profile_answer(p))
                    self.assertEqual({k: header[k] for k in FIELDS}, {k: want[k] for k in FIELDS})
                    self.assertEqual(header.get('names'), want.get('names'))
                    depth = header['depth'] or 0
                    self.assertEqual(depth, 0 if p['depth'] is None else len(p['depth']))
                    self.assertTrue(same(data[depth:], p['values']))
                    if depth:
                        self.assertTrue(same(data[:depth], p['depth']))
        self.assertEqual((compared, refused), (40, 14))

    def test_too_many_numbers_to_draw_are_refused_in_the_applications_words(self) -> None:
        c = self.fx['cases'][0]
        project = Project(c['model'])
        many = int(PROFILE_MOST // (25 * 21)) + 1
        r = Results(project, build_system(project), {'t': np.zeros(many), 'y': [], 'stats': {}}, {})
        with self.assertRaises(ProfileError) as said:
            chain_profile(r, 'Rock')
        self.assertEqual(str(said.exception), "'Rock' is 525 places at 60,953 output times, which is more than can be "
                                              'drawn: report the run at fewer times.')


if __name__ == '__main__':
    unittest.main()
