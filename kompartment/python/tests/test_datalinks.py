"""Lists of values kept in a data file beside the model (kompartment.io.datalinks).

The reading is checked on ``test/fixtures/data-links.h5``, the file the application's tests and the Julia and C++
engines' read with the same expectations; the writing by saving models and reading them back; and the whole by a
probabilistic run of a model whose lists are written out against the same model with them in a data file, which
must agree to the bit.
"""

from __future__ import annotations

import copy
import json
import math
import tempfile
import unittest
from pathlib import Path

from helpers import APP

import kompartment as kp
from kompartment.engine.project import Project, ValidationError
from kompartment.io import datalinks
from kompartment.io.hdf5read import read_hdf5

FIXTURE = APP / 'test' / 'fixtures' / 'data-links.h5'
SHA = 'deed7f03549ccb45e0fc1671ef7dc09a344c2c2265b5f59a08ce92f08ea10a32'


def _list(values):
    return {'kind': 'pg', 'params': {}, 'values': values, 'trmin': None, 'trmax': None, 'inorder': True, 'pos': 0}


def _model(*links, sha=SHA):
    return {'data_file': {'path': FIXTURE.name, 'sha256': sha},
            'parameters': [{'name': f'p{i}', 'value': 1, 'index_lists': [], 'pdf': _list(link)}
                           for i, link in enumerate(links)]}


def _same(a, b):
    return len(a) == len(b) and all((x == y) or (math.isnan(x) and math.isnan(y)) for x, y in zip(a, b))


class ReadingTheFixture(unittest.TestCase):
    """The same file and the same answers as the application's test 'a list of values kept in a data file is
    read where its values would be'."""

    def read(self, link):
        m = _model(link)
        datalinks.resolve(m, FIXTURE.parent)
        return m['parameters'][0]['pdf']['values']

    def test_the_fixture_is_the_one_these_numbers_are_of(self):
        self.assertEqual(datalinks.sha256_of(FIXTURE.read_bytes()), SHA)

    def test_each_kind_of_dataset_reads_as_the_list_it_holds(self):
        f32 = [0.10000000149011612, 0.20000000298023224, 0.30000001192092896]
        cases = [
            ({'h5': '/samples/a'}, [1.0, 2, 3, 4, 5, 6, 7, 8]),
            ({'h5': 'samples/m', 'row': 2}, [30.5, 31.5, 32.5, 33.5, 34.5]),
            ({'h5': '/samples/m', 'row': 1, 'start': 1, 'count': 3}, [21.5, 22.5, 23.5]),
            ({'h5': '/samples/f32'}, f32),
            ({'h5': '/samples/i32be'}, [-2.0, 7, 40000]),
            ({'h5': '/samples/raw', 'start': 1}, [4.0, 6, 5.5]),
            ({'h5': '/samples/gap'}, [1.0, math.nan, 3]),
            ({'h5': '/parameters/NF.Kd/values', 'row': 1}, [3e-3, 4e-3]),
        ]
        for link, want in cases:
            with self.subTest(link=link):
                got = self.read(link)
                self.assertIsInstance(got, list)
                self.assertTrue(all(type(v) is float for v in got))
                self.assertTrue(_same(got, want), got)

    def test_every_refusal_names_the_list_and_says_what_was_wrong(self):
        cases = [
            (_model({'h5': '/samples/nothing'}),
             r'p0: its list is /samples/nothing in data-links\.h5, which holds no such dataset'),
            (_model({'h5': '/samples/text'}), 'holds text, not numbers'),
            (_model({'h5': '/samples/cube'}), 'could not be read: is 2×2×2, and this reads one or two dimensions'),
            (_model({'h5': '/samples/m'}), 'which is 3×5, and the link names no row of it'),
            (_model({'h5': '/samples/m', 'row': 3}), 'which has 3 rows, and the link names row 3'),
            (_model({'h5': '/samples/a', 'row': 1}), 'which has one dimension, and the link names row 1'),
            (_model({'h5': '/samples/a', 'start': 6, 'count': 3}), 'which has 8 values, and the link asks for 3 from value 6'),
            (_model({'h5': '/samples/a', 'count': 0}), 'asks for 0 from value 0'),
            (_model({'h5': '/samples/a', 'start': -1}), 'its start is -1, which is not a whole number'),
            (_model({'h5': '/samples/a'}, sha='0' * 64),
             r'data-links\.h5 is not the data file this model was saved with: its SHA-256 is deed7f03'),
            ({'parameters': _model({'h5': '/samples/a'})['parameters']},
             r'p0: its list is kept in a data file \(/samples/a\), and the model names none \(data_file\)'),
            ({**_model({'h5': '/samples/a'}), 'data_file': {'path': 'x.h5', 'sha256': 'abc'}},
             'gives "abc" as the file\'s SHA-256'),
            ({**_model({'h5': '/samples/a'}), 'data_file': {'path': 'nowhere.h5'}},
             r'The model keeps lists of values in nowhere\.h5, which is not there'),
        ]
        for m, want in cases:
            with self.subTest(want=want):
                with self.assertRaisesRegex(datalinks.DataLinkError, want):
                    datalinks.resolve(m, FIXTURE.parent)

    def test_where_the_lists_are_in_the_order_every_engine_walks_them(self):
        where = [w for _, _, _, w in datalinks.lists({
            'parameters': [{'name': 'Kd', 'system': 'NF', 'pdf': _list([1]),
                            'entries': [{'index': {'R': 'Cs', 'S': 'DSI'}, 'pdf': _list([2])}]}],
            'lookups': [{'name': 'Q', 'points': [[0, 1, _list([3])], [10, 2], {'x': 20, 'y': 3, 'pdf': _list([4])}],
                         'entries': [{'index': {'R': 'I'}, 'points': [[5, 1, _list([5])]]}]}],
            'expressions': [{'name': 'e', 'equation': '1', 'pdf': _list([6])}],
        })]
        self.assertEqual(' | '.join(where), 'e | NF.Kd | NF.Kd [Cs, DSI] | Q @ 0 | Q @ 20 | Q [I] @ 5')


class ReadingTheNewerDialect(unittest.TestCase):
    """``test/fixtures/data-links-latest.h5``, what h5py writes with libver='latest', as the application's test 'a
    data file in HDF5 1.10's dialect says what it cannot read rather than reading it wrong'."""

    def test_what_cannot_be_read_is_said_and_the_rest_read(self):
        from kompartment.io.hdf5read import DENSE_LINKS, VERSION_4_CHUNKS
        path = APP / 'test' / 'fixtures' / 'data-links-latest.h5'
        got = read_hdf5(path)
        self.assertEqual([(d['path'], list(d['values'])) for d in got['datasets']], [('/plain', [1.5, 2.5, 3.5])])
        self.assertEqual(got['problems'], [f'/chunked: is stored with {VERSION_4_CHUNKS}, which this reader does not open.',
                                           f'/dense: {DENSE_LINKS}'])
        for h5, why in (('/chunked', f'is stored with {VERSION_4_CHUNKS}, which this reader does not open.'),
                        ('/dense/d3', DENSE_LINKS)):
            m = {'data_file': {'path': path.name}, 'parameters': [{'name': 'k', 'pdf': _list({'h5': h5, 'row': 0})}]}
            with self.subTest(h5=h5):
                with self.assertRaises(datalinks.DataLinkError) as e:
                    datalinks.resolve(m, path.parent)
                self.assertEqual(str(e.exception), f'k: its list is {h5} in {path.name}, which could not be read: {why}')

    def test_hdf5_1_8_s_filter_pipelines_are_read(self):
        # Version 2 pipelines, whose fields were read at version 1's places ("filter 0").
        got = read_hdf5(APP / 'test' / 'fixtures' / 'data-links-v108.h5')
        self.assertEqual(got['problems'], [])
        self.assertEqual([(d['path'], d['dims'], list(d['values'])) for d in got['datasets']],
                         [('/chunked', [2, 5], [float(v) for v in range(1, 11)]), ('/fletcher', [3], [0.25, 0.5, 0.75])])


def _sampled_model(R=12, seed=9):
    """A list per parameter, on two points of a table and per entry of an indexed parameter: the three places a
    list can be. As the application's test 'a model written with its lists in a data file runs as ...'."""
    state = [seed]

    def nxt():
        state[0] = (state[0] * 16807) % 2147483647
        return state[0] / 2147483647

    def draws(centre):
        return [centre * math.exp(nxt() - 0.5) for _ in range(R)]

    return {
        'name': 'lists',
        'simulation': {'start_time': 0, 'end_time': 60, 'output_points': 7, 'spacing': 'linear', 'solver': 'ndf',
                       'rtol': 1e-9, 'abstol': 1e-13, 'time_unit': 'year', 'iterations': R},
        'index_lists': [{'name': 'Paths', 'indices': [{'name': 'p1', 'enabled': True}, {'name': 'p2', 'enabled': True}]}],
        'parameters': [
            {'name': 'k', 'unit': '1/year', 'value': 0.05, 'index_lists': [], 'pdf': _list(draws(0.05))},
            {'name': 'share', 'value': 0.5, 'index_lists': ['Paths'], 'entries': [
                {'index': {'Paths': 'p1'}, 'value': 0.5, 'pdf': _list(draws(0.5))},
                {'index': {'Paths': 'p2'}, 'value': 0.25, 'pdf': _list(draws(0.25))},
            ]},
        ],
        'lookups': [{'name': 'g', 'interpolation': 'linear', 'index_lists': [],
                     'points': [[0, 1, _list(draws(1))], [30, 1.5], [60, 2, _list(draws(2))]]}],
        'compartments': [{'name': 'A', 'initial': '1', 'index_lists': ['Paths']},
                         {'name': 'B', 'initial': '0', 'index_lists': ['Paths']}],
        'transfers': [{'name': 'out', 'from': 'A', 'to': 'B', 'rate': 'k * g * share', 'index_lists': ['Paths']}],
    }


class SavingAndLoading(unittest.TestCase):

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def test_the_lists_go_to_the_data_file_and_come_back_the_same(self):
        m = kp.Model.from_dict(_sampled_model())
        before = copy.deepcopy([spec['values'] for _, _, spec, _ in datalinks.lists(m.raw)])
        m.save(self.dir / 'lists.json.gz', data=True)
        # The model in memory is as it was.
        self.assertEqual([spec['values'] for _, _, spec, _ in datalinks.lists(m.raw)], before)
        self.assertNotIn('data_file', m.raw)
        h5 = self.dir / 'lists.h5'
        self.assertTrue(h5.is_file())

        back = kp.load(self.dir / 'lists.json.gz')
        self.assertEqual(back.raw['data_file'], {'path': 'lists.h5', 'sha256': datalinks.sha256_of(h5.read_bytes())})
        self.assertEqual([w for w, _ in back.data_links()],
                         ['k', 'share [p1]', 'share [p2]', 'g @ 0', 'g @ 60'])
        self.assertEqual(back.data_links()[2][1], {'h5': '/parameters/share/values', 'row': 1})
        from kompartment.distributions import describe
        self.assertEqual(describe(back.raw['parameters'][1]['entries'][1]['pdf']),
                         'list of values in the data file (/parameters/share/values, row 1)')
        self.assertEqual(back.check(), [])
        engine = back._engine_dict()
        self.assertEqual([spec['values'] for _, _, spec, _ in datalinks.lists(engine)], before)
        # The file says whose list each row is.
        rows = {d['path']: d['values'] for d in read_hdf5(h5)['datasets']}
        self.assertEqual(rows['/parameters/share/rows'], ['share [p1]', 'share [p2]'])
        self.assertEqual(rows['/lookups/g/rows'], ['g @ 0', 'g @ 60'])

        n = back.inline_data()
        self.assertEqual(n, 5)
        self.assertNotIn('data_file', back.raw)
        self.assertEqual([spec['values'] for _, _, spec, _ in datalinks.lists(back.raw)], before)

    def test_saved_elsewhere_a_linked_model_names_the_same_file_from_there(self):
        m = kp.Model.from_dict(_sampled_model())
        (self.dir / 'a' / 'data').mkdir(parents=True)
        m.save(self.dir / 'a' / 'm.json', data=self.dir / 'a' / 'data' / 'm.h5')
        back = kp.load(self.dir / 'a' / 'm.json')
        self.assertEqual(back.raw['data_file']['path'], 'data/m.h5')
        (self.dir / 'b' / 'c').mkdir(parents=True)
        back.save(self.dir / 'b' / 'c' / 'copy.json')
        moved = json.loads((self.dir / 'b' / 'c' / 'copy.json').read_text())
        self.assertEqual(moved['data_file']['path'], '../../a/data/m.h5')
        # The model in memory still names it from its own folder.
        self.assertEqual(back.raw['data_file']['path'], 'data/m.h5')
        again = kp.load(self.dir / 'b' / 'c' / 'copy.json')
        self.assertEqual(again.check(), [])
        # A new data file of its own, the lists read from the old one.
        again.save(self.dir / 'b' / 'own.json', data=True)
        own = kp.load(self.dir / 'b' / 'own.json')
        self.assertEqual(own.raw['data_file']['path'], 'own.h5')
        self.assertEqual(datalinks.lists(own._engine_dict()).__next__()[2]['values'],
                         _sampled_model()['parameters'][0]['pdf']['values'])

    def test_a_list_that_is_not_all_finite_numbers_stays_in_the_model(self):
        raw = _sampled_model()
        raw['parameters'][0]['pdf']['values'][3] = None   # a gap
        raw['lookups'][0]['points'][0][2]['values'][0] = 'word'
        m = kp.Model.from_dict(raw)
        m.save(self.dir / 'g.json', data=True)
        saved = json.loads((self.dir / 'g.json').read_text())
        self.assertIsNone(saved['parameters'][0]['pdf']['values'][3])
        self.assertEqual(saved['lookups'][0]['points'][0][2]['values'][0], 'word')
        self.assertTrue(datalinks.is_link(saved['parameters'][1]['entries'][0]['pdf']['values']))

    def test_numpy_lists_are_written_too(self):
        import numpy as np
        raw = _sampled_model()
        m = kp.Model.from_dict(raw)
        m.raw['parameters'][0]['pdf']['values'] = np.array(raw['parameters'][0]['pdf']['values'])
        m.save(self.dir / 'n.json', data=self.dir / 'n.h5')
        back = kp.load(self.dir / 'n.json')
        self.assertEqual(next(datalinks.lists(back._engine_dict()))[2]['values'], raw['parameters'][0]['pdf']['values'])

    def test_a_missing_or_changed_data_file_is_said_by_check_and_refused_by_a_run(self):
        m = kp.Model.from_dict(_sampled_model())
        m.save(self.dir / 'x.json', data=True)
        back = kp.load(self.dir / 'x.json')
        data = (self.dir / 'x.h5').read_bytes()
        (self.dir / 'x.h5').write_bytes(data + b'\0')
        self.assertRegex(' '.join(back.check()), r'x\.h5 is not the data file this model was saved with')
        (self.dir / 'x.h5').unlink()
        self.assertRegex(' '.join(back.check()), r'x\.h5, which is not there')
        with self.assertRaisesRegex(datalinks.DataLinkError, 'which is not there'):
            back.run()

    def test_the_engine_refuses_a_model_handed_over_with_its_lists_unread(self):
        m = kp.Model.from_dict(_sampled_model())
        m.save(self.dir / 'u.json', data=True)
        raw = json.loads((self.dir / 'u.json').read_text())
        with self.assertRaisesRegex(ValidationError, r'^5 lists of values are kept in u\.h5 \(k, first\)'):
            Project(raw)

    def test_an_archive_carrying_its_data_file_opens_as_it_is(self):
        # As the application saves a model whose lists are in a data file as a .zip: the model, its data_file named
        # as the entry, and the file.
        import zipfile
        m = kp.Model.from_dict(_sampled_model())
        m.save(self.dir / 'm.json', data=self.dir / 'data.h5')
        text = json.loads((self.dir / 'm.json').read_text())
        text['data_file']['path'] = 'data.h5'
        (self.dir / 'far').mkdir()
        with zipfile.ZipFile(self.dir / 'far' / 'bundle.zip', 'w') as z:
            z.writestr('lists.json', json.dumps(text))
            z.write(self.dir / 'data.h5', 'data.h5')
        (self.dir / 'data.h5').unlink()          # nothing on disk to read it from
        back = kp.load(self.dir / 'far' / 'bundle.zip')
        self.assertEqual(back.check(), [])
        self.assertEqual(next(datalinks.lists(back._engine_dict()))[2]['values'],
                         _sampled_model()['parameters'][0]['pdf']['values'])
        # Without the entry, the file is looked for beside the archive, and is not there.
        with zipfile.ZipFile(self.dir / 'far' / 'bare.zip', 'w') as z:
            z.writestr('lists.json', json.dumps(text))
        self.assertRegex(' '.join(kp.load(self.dir / 'far' / 'bare.zip').check()), r'data\.h5, which is not there')

    def test_an_ecolego_export_carries_the_lists(self):
        m = kp.Model.from_dict(_sampled_model())
        m.save(self.dir / 'e.json', data=True)
        back = kp.load(self.dir / 'e.json')
        self.assertEqual(back.to_eco().bytes, m.to_eco().bytes)
        self.assertTrue(datalinks.links(back.raw))   # the model keeps its links


class RunsAgree(unittest.TestCase):

    def test_a_probabilistic_run_is_the_same_with_the_lists_in_a_data_file(self):
        import numpy as np
        raw = _sampled_model()
        with tempfile.TemporaryDirectory() as tmp:
            kp.Model.from_dict(raw).save(Path(tmp) / 'l.json', data=True)
            linked = kp.load(Path(tmp) / 'l.json')
            written = kp.Model.from_dict(raw)
            a = written.run_probabilistic(12, seed=3, compiled=False)
            b = linked.run_probabilistic(12, seed=3, compiled=False)
        self.assertEqual(len(a.values), len(b.values))
        for x, y in zip(a.values, b.values):
            self.assertTrue(np.array_equal(np.asarray(x), np.asarray(y), equal_nan=True))
        self.assertEqual(len(a.samples), 5)
        for x, y in zip(a.samples, b.samples):
            self.assertTrue(np.array_equal(np.asarray(x), np.asarray(y), equal_nan=True))


if __name__ == '__main__':
    unittest.main()
