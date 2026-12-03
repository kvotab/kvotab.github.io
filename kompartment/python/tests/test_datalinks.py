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


class LinkedByHand(unittest.TestCase):
    """A list linked by hand -- ``set_distribution('pg', values=link)``, ``set_point_distribution`` and
    ``value_list`` -- to a dataset of a data file the model names: the same run as the list written out."""

    # Where save(data=True) puts the lists of _sampled_model: a group per block, a row per list.
    LINKS = {
        'k': {'h5': '/parameters/k/values', 'row': 0},
        'share [p1]': {'h5': '/parameters/share/values', 'row': 0},
        'share [p2]': {'h5': '/parameters/share/values', 'row': 1},
        'g @ 0': {'h5': '/lookups/g/values', 'row': 0},
        'g @ 60': {'h5': '/lookups/g/values', 'row': 1},
    }

    def test_a_list_linked_by_hand_runs_as_the_list_written_out(self):
        import numpy as np
        from kompartment import distributions as dist
        raw = _sampled_model()
        with tempfile.TemporaryDirectory() as tmp:
            kp.Model.from_dict(raw).save(Path(tmp) / 'written.json', data=Path(tmp) / 'lists.h5')
            m = kp.Model.from_dict(raw, data_dir=tmp)
            m.raw['data_file'] = {'path': 'lists.h5'}
            m['k'].set_distribution('pg', values=self.LINKS['k'])
            m['share'].set_distribution('pg', values=self.LINKS['share [p1]'], at='p1')
            m['share'].set_distribution('pg', values=self.LINKS['share [p2]'], at='p2')
            m['g'].set_point_distribution(0, 'pg', values=self.LINKS['g @ 0'])
            m['g'].points[2][2] = dist.value_list(self.LINKS['g @ 60'])
            self.assertEqual(dict(m.data_links()), self.LINKS)
            self.assertEqual(m['k'].distribution['values'], self.LINKS['k'])
            # Saved and opened again, as a model linked by hand is used.
            m.save(Path(tmp) / 'byhand.json')
            saved = json.loads((Path(tmp) / 'byhand.json').read_text())
            self.assertEqual(saved['parameters'][0]['pdf']['values'], self.LINKS['k'])
            linked = kp.load(Path(tmp) / 'byhand.json')
            a = kp.Model.from_dict(raw).run_probabilistic(12, seed=3, compiled=False)
            b = linked.run_probabilistic(12, seed=3, compiled=False)
        self.assertEqual(len(a.values), len(b.values))
        for x, y in zip(a.values, b.values):
            self.assertTrue(np.array_equal(np.asarray(x), np.asarray(y), equal_nan=True))
        for x, y in zip(a.samples, b.samples):
            self.assertTrue(np.array_equal(np.asarray(x), np.asarray(y), equal_nan=True))

    def _linked_by_hand(self, folder):
        """The sampled model with its lists written out, and the same with them linked by hand to a data file
        beside it: (written, linked), the two model files."""
        raw = _sampled_model()
        kp.Model.from_dict(raw).save(folder / 'written.json')
        kp.Model.from_dict(raw).save(folder / 'saved.json', data=folder / 'lists.h5')
        m = kp.Model.from_dict(raw, data_dir=folder)
        m.raw['data_file'] = {'path': 'lists.h5'}
        m['k'].set_distribution('pg', values=self.LINKS['k'])
        m['share'].set_distribution('pg', values=self.LINKS['share [p1]'], at='p1')
        m['share'].set_distribution('pg', values=self.LINKS['share [p2]'], at='p2')
        m['g'].set_point_distribution(0, 'pg', values=self.LINKS['g @ 0'])
        m['g'].set_point_distribution(2, 'pg', values=self.LINKS['g @ 60'])
        m.save(folder / 'byhand.json')
        return folder / 'written.json', folder / 'byhand.json'

    @staticmethod
    def _series(path):
        return {d['path']: list(d['values']) for d in read_hdf5(Path(path).read_bytes())['datasets']}

    def test_the_cpp_engine_runs_it_as_the_list_written_out(self):
        import importlib.util
        import subprocess
        spec = importlib.util.spec_from_file_location('enginesetup', APP / 'enginesetup.py')
        setup = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(setup)
        program = setup.cpp_program()
        if program is None or setup.cpp_state(str(APP / 'cpp'))['stale']:
            self.skipTest('needs the C++ engine built from this source')
        with tempfile.TemporaryDirectory() as tmp:
            out = {}
            for model in self._linked_by_hand(Path(tmp)):
                done = subprocess.run([program, str(model), '--probabilistic', '12', '--seed', '3', '--h5',
                                       str(model.with_suffix('.out.h5')), '--want', 'all',
                                       '--stamp', '2026-12-03 12:00:00'], capture_output=True, text=True, timeout=600)
                self.assertEqual(done.returncode, 0, done.stderr)
                out[model.stem] = self._series(model.with_suffix('.out.h5'))
        self.assertEqual(out['written'], out['byhand'])

    def test_the_julia_package_runs_it_as_the_list_written_out(self):
        import shutil
        import subprocess
        julia = shutil.which('julia')
        if julia is None or not (APP / 'julia' / 'Project.toml').is_file():
            self.skipTest('needs Julia and the Julia package')
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            written, byhand = self._linked_by_hand(folder)
            runner = folder / 'run.jl'
            runner.write_text('using Kompartment, Dates\n'
                              'for (model, out) in ((ARGS[1], ARGS[2]), (ARGS[3], ARGS[4]))\n'
                              '    p = run_probabilistic(Kompartment.load(model), 12; seed=3)\n'
                              '    save(p, out; now=DateTime(2026, 12, 3, 12))\n'
                              'end\n', 'utf-8')
            args = [str(written), str(folder / 'written.jl.h5'), str(byhand), str(folder / 'byhand.jl.h5')]
            done = subprocess.run([julia, f'--project={APP / "julia"}', str(runner), *args], capture_output=True,
                                  text=True, timeout=1800)
            self.assertEqual(done.returncode, 0, done.stderr[-2000:])
            self.assertEqual(self._series(folder / 'written.jl.h5'), self._series(folder / 'byhand.jl.h5'))

    def test_a_link_keeps_whole_numbers_as_json_writes_them(self):
        import numpy as np
        from kompartment import distributions as dist
        spec = dist.make_pdf('pg', values={'h5': '/samples/m', 'row': np.int64(2), 'start': 1.0, 'count': np.int32(3)})
        self.assertEqual(spec['values'], {'h5': '/samples/m', 'row': 2, 'start': 1, 'count': 3})
        self.assertTrue(all(type(spec['values'][k]) is int for k in ('row', 'start', 'count')))
        self.assertEqual(json.loads(json.dumps(spec))['values'], spec['values'])
        # Its keys in the order every writer puts them, whatever order they were given in.
        self.assertEqual(list(dist.make_pdf('pg', values={'count': 2, 'row': 1, 'h5': '/x'})['values']),
                         ['h5', 'row', 'count'])
        # A list with nothing in it yet, as the application has one.
        self.assertEqual(dist.make_pdf('pg')['values'], [])
        # Read from the fixture where the link says.
        m = _model(spec['values'])
        datalinks.resolve(m, FIXTURE.parent)
        self.assertEqual(m['parameters'][0]['pdf']['values'], [31.5, 32.5, 33.5])

    def test_a_link_no_engine_could_read_is_refused_saying_why(self):
        from kompartment import distributions as dist
        cases = [
            ({'h5': '/x', 'rows': 3}, "linked by h5, row, start and count; 'rows' is none of them"),
            ({'row': 3}, 'names its dataset'),
            ({'h5': '  '}, 'names its dataset'),
            ({'h5': '/x', 'row': -1}, "row in the data file is a whole number of at least 0, not -1"),
            ({'h5': '/x', 'row': 2.5}, 'not 2.5'),
            ({'h5': '/x', 'row': True}, 'not True'),
            ({'h5': '/x', 'start': '1'}, "not '1'"),
            ({'h5': '/x', 'count': 0}, 'count in the data file is a whole number of at least 1, not 0'),
        ]
        m = kp.Model.from_dict(_sampled_model())
        for link, said in cases:
            with self.subTest(link=link):
                with self.assertRaises(dist.DistributionError) as made:
                    m['k'].set_distribution('pg', values=link)
                self.assertIn(said, str(made.exception))
                # The same, given whole to the parameter or to an index of it.
                with self.assertRaises(kp.EditError) as given:
                    m['k'].distribution = {**_list(None), 'values': link}
                self.assertIn(said, str(given.exception))
        # The parameter is as it was.
        self.assertEqual(len(m['k'].distribution['values']), 12)


class CompressedDataFiles(unittest.TestCase):
    """``save(data=True, compress=...)``: the data file's datasets of at least ``COMPRESS_FROM`` bytes one chunk
    each, shuffled and deflated, which every engine reads as the same lists -- the Python package, the C++ engine
    and the Julia package run the model as they run it with its data file uncompressed."""

    R = 3000  # lists of 24 KB, which are compressed

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        model = kp.Model.from_dict(_sampled_model(R=self.R))
        model.save(self.dir / 'plain.json', data=True)
        model.save(self.dir / 'deflated.json', data=True, compress=True)
        self.raw = _sampled_model(R=self.R)

    def tearDown(self):
        self.tmp.cleanup()

    def test_the_larger_datasets_are_deflated_and_read_back_the_same(self):
        plain, deflated = (self.dir / 'plain.h5').read_bytes(), (self.dir / 'deflated.h5').read_bytes()
        self.assertLess(len(deflated), len(plain))
        got = {d['path']: d for d in read_hdf5(deflated)['datasets']}
        want = {d['path']: d for d in read_hdf5(plain)['datasets']}
        self.assertEqual(sorted(got), sorted(want))
        for path, d in want.items():
            self.assertEqual(got[path]['dims'], d['dims'], path)
            if d['values'] and isinstance(d['values'][0], str):
                self.assertEqual(got[path]['values'], d['values'], path)
            else:
                self.assertTrue(_same(list(got[path]['values']), list(d['values'])), path)
        try:
            import h5py  # libhdf5 reads them too, where it is installed
        except ImportError:
            h5py = None
        if h5py is not None:
            with h5py.File(self.dir / 'deflated.h5', 'r') as h5:
                values = h5['parameters/k/values']
                self.assertEqual((values.compression, values.shuffle), ('gzip', True))
                self.assertEqual(list(values[0]), list(want['/parameters/k/values']['values']))
        back = kp.load(self.dir / 'deflated.json')
        back.inline_data()
        self.assertEqual([spec['values'] for _, _, spec, _ in datalinks.lists(back.raw)],
                         [spec['values'] for _, _, spec, _ in datalinks.lists(self.raw)])

    def test_a_level_is_from_1_to_9_and_strings_are_not_compressed(self):
        from kompartment.io import hdf5
        for level in (0, 10, 2.5, 'fast'):
            with self.subTest(level=level), self.assertRaises(hdf5.HDF5Error):
                hdf5.dataset([1.0, 2.0], hdf5.F64, compress=level)
        with self.assertRaises(hdf5.HDF5Error):
            hdf5.dataset(['a'], hdf5.STR, compress=4)

    def test_the_python_package_runs_the_same(self):
        import numpy as np
        a = kp.load(self.dir / 'plain.json').run_probabilistic(12, seed=3, compiled=False)
        b = kp.load(self.dir / 'deflated.json').run_probabilistic(12, seed=3, compiled=False)
        for x, y in zip(a.values, b.values):
            self.assertTrue(np.array_equal(np.asarray(x), np.asarray(y), equal_nan=True))

    def _series(self, path):
        return {d['path']: list(d['values']) for d in read_hdf5(Path(path).read_bytes())['datasets']}

    def test_the_cpp_engine_runs_the_same(self):
        import importlib.util
        import subprocess
        spec = importlib.util.spec_from_file_location('enginesetup', APP / 'enginesetup.py')
        setup = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(setup)
        program = setup.cpp_program()
        if program is None or setup.cpp_state(str(APP / 'cpp'))['stale']:
            self.skipTest('needs the C++ engine built from this source')
        out = {}
        for name in ('plain', 'deflated'):
            done = subprocess.run([program, str(self.dir / f'{name}.json'), '--probabilistic', '12', '--seed', '3', '--h5',
                                   str(self.dir / f'{name}.out.h5'), '--want', 'all', '--stamp', '2026-12-03 12:00:00'],
                                  capture_output=True, text=True, timeout=600)
            self.assertEqual(done.returncode, 0, done.stderr)
            out[name] = self._series(self.dir / f'{name}.out.h5')
        self.assertEqual(out['plain'], out['deflated'])

    def test_the_julia_package_runs_the_same(self):
        import shutil
        import subprocess
        julia = shutil.which('julia')
        if julia is None or not (APP / 'julia' / 'Project.toml').is_file():
            self.skipTest('needs Julia and the Julia package')
        runner = self.dir / 'run.jl'
        runner.write_text('using Kompartment, Dates\n'
                          'for (model, out) in ((ARGS[1], ARGS[2]), (ARGS[3], ARGS[4]))\n'
                          '    p = run_probabilistic(Kompartment.load(model), 12; seed=3)\n'
                          '    save(p, out; now=DateTime(2026, 12, 3, 12))\n'
                          'end\n', 'utf-8')
        args = [str(self.dir / n) for n in ('plain.json', 'plain.jl.h5', 'deflated.json', 'deflated.jl.h5')]
        done = subprocess.run([julia, f'--project={APP / "julia"}', str(runner), *args], capture_output=True, text=True,
                              timeout=1800)
        self.assertEqual(done.returncode, 0, done.stderr[-2000:])
        self.assertEqual(self._series(self.dir / 'plain.jl.h5'), self._series(self.dir / 'deflated.jl.h5'))



def _curves_model(table, R=12):
    """A model whose table ``g`` is given as ``table`` (its points, perhaps its curves per realisation), as the
    application's test 'a table read whole per realisation runs as ...'."""
    return {
        'name': 'curves',
        'simulation': {'start_time': 0, 'end_time': 60, 'output_points': 7, 'spacing': 'linear', 'solver': 'ndf',
                       'rtol': 1e-9, 'abstol': 1e-13, 'time_unit': 'year', 'iterations': R},
        'parameters': [{'name': 'k', 'unit': '1/year', 'value': 0.05, 'index_lists': [],
                        'pdf': {'kind': 'unif', 'params': {'min': 0.03, 'max': 0.07}, 'values': None,
                                'trmin': None, 'trmax': None, 'inorder': True, 'pos': 0}}],
        'lookups': [{'name': 'g', 'interpolation': 'linear', 'index_lists': [], **table}],
        'compartments': [{'name': 'A', 'initial': '1', 'index_lists': []},
                         {'name': 'B', 'initial': '0', 'index_lists': []}],
        'transfers': [{'name': 'out', 'from': 'A', 'to': 'B', 'rate': 'k * g', 'index_lists': []}],
    }


class TablesReadWholePerRealisation(unittest.TestCase):
    """A table's curves, one per realisation, beside its points: the same run as a list read in order on every
    point that varies, and no input. As the application's test of that name."""

    C, R = 5, 12

    def setUp(self):
        state = [4]

        def nxt():
            state[0] = (state[0] * 16807) % 2147483647
            return state[0] / 2147483647

        self.at0 = [0.5 + nxt() for _ in range(self.C)]
        self.at60 = [1.5 + nxt() for _ in range(self.C)]
        self.rows = [[v, 1.5, self.at60[r]] for r, v in enumerate(self.at0)]
        self.pts = [[0, 1], [30, 1.5], [60, 2]]

    def curves(self):
        return _curves_model({'points': copy.deepcopy(self.pts),
                              'realisations': {'values': copy.deepcopy(self.rows), 'pos': 2}}, self.R)

    def per_point(self):
        def lst(values):
            return {**_list(values), 'pos': 2}
        return _curves_model({'points': [[0, 1, lst(self.at0)], [30, 1.5], [60, 2, lst(self.at60)]]}, self.R)

    def test_the_run_is_the_one_with_a_list_on_every_point(self):
        import numpy as np
        from kompartment.engine.probabilistic import run_probabilistic
        for compiled in (False, 'auto'):
            with self.subTest(compiled=compiled):
                a = run_probabilistic(self.per_point(), iterations=self.R, seed=3, compiled=compiled)
                b = run_probabilistic(self.curves(), iterations=self.R, seed=3, compiled=compiled)
                A = dict(zip(a.labels, a.values))
                self.assertTrue(b.labels and all(lab in A for lab in b.labels), b.labels)
                for lab, v in zip(b.labels, b.values):
                    self.assertTrue(np.array_equal(np.asarray(v), np.asarray(A[lab]), equal_nan=True), lab)
                # The table is no input: k is drawn as before, the points have no series.
                self.assertEqual((len(a.inputs), len(b.inputs), len(b.plan)), (3, 1, 1))
                self.assertEqual(b.stats['tables'], [{'name': 'g', 'rows': self.C, 'pos': 2}])
                self.assertNotIn('tables', a.stats)
                from kompartment.engine.runlog import probabilistic_log_lines
                self.assertIn('  table g: a curve per realisation, from curve 3 of 5, back to the first after the last',
                              probabilistic_log_lines(b))

    def test_the_export_to_other_formats_says_the_curves_are_not_in_it(self):
        skipped = kp.Model.from_dict(self.curves()).to_eco().report.skipped
        self.assertIn({'type': 'distribution', 'name': 'g', 'why': 'a lookup table read whole per realisation has no '
                       'Ecolego equivalent; the table keeps the values of its points'}, skipped)

    def test_the_points_of_such_a_table_are_no_series(self):
        from kompartment.engine.builder import build_system
        from kompartment.engine.runner import outputs_of
        project = Project(self.curves())
        labels = [o['label'] for o in outputs_of(build_system(project), project)]
        self.assertFalse([lab for lab in labels if lab.startswith('g [')], labels)

    def test_curves_alone_run_and_a_tornado_holds_them(self):
        import numpy as np
        from kompartment.engine.probabilistic import run_probabilistic
        only = self.curves()
        del only['parameters'][0]['pdf']
        self.assertTrue(len(run_probabilistic(only, iterations=4, seed=1, compiled=False).values) > 0)
        with self.assertRaisesRegex(ValueError, 'its tables read whole per realisation vary in a probabilistic run'):
            run_probabilistic(only, tornado={'low': 0.05, 'high': 0.95}, compiled=False)
        # A tornado over k leaves the table at its own curve: as the model without curves at all.
        ta = run_probabilistic(self.curves(), tornado={'low': 0.05, 'high': 0.95}, compiled=False)
        tb = run_probabilistic(_curves_model({'points': copy.deepcopy(self.pts)}, self.R),
                               tornado={'low': 0.05, 'high': 0.95}, compiled=False)
        self.assertEqual(ta.labels, tb.labels)
        for lab, x, y in zip(ta.labels, ta.values, tb.values):
            self.assertTrue(np.array_equal(np.asarray(x), np.asarray(y), equal_nan=True), lab)

    def test_a_partial_run_varies_a_table_by_its_name(self):
        import numpy as np
        from kompartment.engine.probabilistic import run_probabilistic
        plain = _curves_model({'points': copy.deepcopy(self.pts)}, self.R)
        held = run_probabilistic(self.curves(), iterations=self.R, seed=3, varied=['k'], compiled=False)
        none = run_probabilistic(plain, iterations=self.R, seed=3, varied=['k'], compiled=False)
        self.assertEqual(held.labels, none.labels)
        for lab, x, y in zip(held.labels, held.values, none.values):
            self.assertTrue(np.array_equal(np.asarray(x), np.asarray(y), equal_nan=True), lab)
        self.assertNotIn('tables', held.stats)
        named = run_probabilistic(self.curves(), iterations=self.R, seed=3, varied=['k', 'g'], compiled=False)
        full = run_probabilistic(self.curves(), iterations=self.R, seed=3, compiled=False)
        for lab, x, y in zip(named.labels, named.values, full.values):
            self.assertTrue(np.array_equal(np.asarray(x), np.asarray(y), equal_nan=True), lab)

    def test_what_a_builder_refuses_names_the_table(self):
        from kompartment.engine.builder import BuildError, build_system

        def refused(table):
            try:
                build_system(Project(_curves_model(table)))
            except BuildError as e:
                return str(e)
            return None

        pts = self.pts
        cases = [
            ({'points': pts, 'realisations': {'values': [[1, 2]]}}, 'g: realisation 1 has 2 values, and the table 3 points.'),
            ({'points': pts, 'realisations': {'values': [[1, 'x', 2]]}},
             'g: realisation 1 has "x" at its point 2, which is not a number.'),
            ({'points': pts, 'realisations': {'values': []}}, 'g: its realisations hold no curve.'),
            ({'points': [[0, 1, _list([1, 2])], [30, 1.5], [60, 2]], 'realisations': {'values': [[1, 2, 3]]}},
             'g: a table read whole per realisation has no spread on its own points, and its point at 0 has one.'),
            ({'points': pts, 'realisations': {'values': [[1, 2, 3]], 'pos': -1}},
             'g: its realisations start at -1, which is not a whole number of at least 0.'),
        ]
        for table, want in cases:
            with self.subTest(want=want):
                self.assertEqual(refused(table), want)
        # Beside the points they vary, or not at all.
        apart = _curves_model({'points': pts, 'realisations': {'values': [[1, 2, 3]]}})
        apart['index_lists'] = [{'name': 'X', 'indices': [{'name': 'a', 'enabled': True}]}]
        apart['lookups'][0]['index_lists'] = ['X']
        apart['lookups'][0]['entries'] = [{'index': {'X': 'a'}, 'points': [[0, 5], [30, 6], [60, 7]]}]
        for c in apart['compartments']:
            c['index_lists'] = ['X']
        apart['transfers'][0]['index_lists'] = ['X']
        with self.assertRaises(BuildError) as e:
            build_system(Project(apart))
        self.assertEqual(str(e.exception), 'g: its realisations are not beside the points they vary, at X=a.')

    def test_a_matrix_in_a_data_file_is_a_curve_per_row_or_per_column(self):
        from kompartment.io import hdf5
        root = hdf5.group()
        hdf5.put(root, ['byRow'], hdf5.dataset([v for r in self.rows for v in r], hdf5.F64, dims=[self.C, 3]))
        hdf5.put(root, ['byColumn'], hdf5.dataset([r[j] for j in range(3) for r in self.rows], hdf5.F64,
                                                  dims=[3, self.C]))
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / 'curves.h5').write_bytes(hdf5.write_hdf5(root))

            def linked(link):
                m = self.curves()
                m['data_file'] = {'path': 'curves.h5'}
                m['lookups'][0]['realisations']['values'] = link
                return m

            self.assertEqual([w for _, w in datalinks.links(linked({'h5': '/byRow', 'realisation': 'row'}))], ['g'])
            for link in ({'h5': '/byRow', 'realisation': 'row'}, {'h5': '/byColumn', 'realisation': 'column'}):
                m = linked(link)
                self.assertEqual(datalinks.resolve(m, tmp), 1)
                self.assertEqual(m['lookups'][0]['realisations']['values'], self.rows)
            part = linked({'h5': '/byColumn', 'realisation': 'column', 'start': 1, 'count': 2})
            datalinks.resolve(part, tmp)
            self.assertEqual(part['lookups'][0]['realisations']['values'], self.rows[1:3])
            cases = [
                ({'h5': '/byRow'}, 'g: its realisations are /byRow in curves.h5, and the link says neither '
                                   '"realisation": "row" nor "column": which of its 5×3 the realisations are.'),
                ({'h5': '/byRow', 'realisation': 'row', 'count': 9},
                 'g: its realisations are /byRow in curves.h5, which holds 5 realisations, and the link asks for 9 '
                 'from realisation 0 (from 0).'),
                ({'h5': '/nothing', 'realisation': 'row'},
                 'g: its realisations are /nothing in curves.h5, which holds no such dataset.'),
            ]
            for link, want in cases:
                with self.subTest(link=link):
                    with self.assertRaises(datalinks.DataLinkError) as e:
                        datalinks.resolve(linked(link), tmp)
                    self.assertEqual(str(e.exception), want)
            unnamed = linked({'h5': '/byRow', 'realisation': 'row'})
            del unnamed['data_file']
            with self.assertRaises(datalinks.DataLinkError) as e:
                datalinks.resolve(unnamed, tmp)
            self.assertEqual(str(e.exception), 'g: its realisations are kept in a data file (/byRow), and the model '
                                               'names none (data_file).')

    def test_saved_with_its_data_the_curves_go_to_the_file_and_run_the_same(self):
        import numpy as np
        raw = self.curves()
        # An entry's curves too, and curves of unequal lengths, which stay in the model.
        raw['index_lists'] = [{'name': 'X', 'indices': [{'name': 'a', 'enabled': True}, {'name': 'b', 'enabled': True}]}]
        lk = raw['lookups'][0]
        lk['index_lists'] = ['X']
        lk['entries'] = [{'index': {'X': 'b'}, 'points': [[0, 2], [60, 3]],
                          'realisations': {'values': np.array([[2.0, 3.0], [2.5, 3.5]])}}]
        for c in raw['compartments']:
            c['index_lists'] = ['X']
        raw['transfers'][0]['index_lists'] = ['X']
        with tempfile.TemporaryDirectory() as tmp:
            m = kp.Model.from_dict(copy.deepcopy(raw))
            m.save(Path(tmp) / 'c.json', data=True)
            saved = json.loads((Path(tmp) / 'c.json').read_text())
            self.assertEqual(saved['lookups'][0]['realisations'],
                             {'values': {'h5': '/lookups/g/realisations/_', 'realisation': 'row'}, 'pos': 2})
            self.assertEqual(saved['lookups'][0]['entries'][0]['realisations'],
                             {'values': {'h5': '/lookups/g/realisations/[b]', 'realisation': 'row'}})
            got = {d['path']: (d['dims'], list(d['values'])) for d in read_hdf5(Path(tmp) / 'c.h5')['datasets']}
            self.assertEqual(got['/lookups/g/realisations/_'], ([self.C, 3], [v for r in self.rows for v in r]))
            back = kp.load(Path(tmp) / 'c.json')
            self.assertEqual([w for w, _ in back.data_links()], ['g', 'g [b]'])
            self.assertEqual(back.check(), [])
            a = kp.Model.from_dict(copy.deepcopy(raw)).run_probabilistic(self.R, seed=3, compiled=False)
            b = back.run_probabilistic(self.R, seed=3, compiled=False)
            self.assertEqual(a.labels, b.labels)
            for lab, x, y in zip(a.labels, a.values, b.values):
                self.assertTrue(np.array_equal(np.asarray(x), np.asarray(y), equal_nan=True), lab)
            self.assertEqual(back.inline_data(), 2)
            self.assertEqual(back.raw['lookups'][0]['realisations']['values'], self.rows)

            ragged = self.curves()
            ragged['lookups'][0]['realisations']['values'][1] = [1, 2]
            kp.Model.from_dict(ragged).save(Path(tmp) / 'r.json', data=True)
            kept = json.loads((Path(tmp) / 'r.json').read_text())
            self.assertEqual(kept['lookups'][0]['realisations']['values'][1], [1, 2])
            # Nothing else to move, so no data file.
            self.assertNotIn('data_file', kept)
            self.assertFalse((Path(tmp) / 'r.h5').exists())


if __name__ == '__main__':
    unittest.main()
