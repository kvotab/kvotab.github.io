"""The engine behind the application's local server, and the archives it hands the page.

``serve.py`` hands a run to this package's engine (``kompartment.service``)
and gives the page back what it wrote: the archive *Save with results* writes,
or the model with a probabilistic run's sample. These hold the service to its
protocol, the sample to the layout the page reads (read here by the page's own
code), and the server to answering only the page it served.
"""

import concurrent.futures as cf
import io
import json
import os
import re
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
import zipfile
from pathlib import Path
from unittest import mock

import numpy as np

from helpers import APP, EXAMPLES, HAVE_APP, NODE, SRC

from kompartment.engine.probabilistic import run_probabilistic
from kompartment.engine.runner import run
from kompartment.io.dataset import sample_archive, sample_entries
from kompartment.service import serve

#: How many times a job is asked after, a tenth of a second apart, before it is given up. An engine that has only just
#: started compiles before it solves, which takes minutes on a computer with much else to do.
PATIENCE = 6000


def _job(job_id, kind, model, out, **options):
    return json.dumps({'op': 'job', 'id': job_id, 'kind': kind, 'model': model, 'options': options, 'out': out})


class Protocol(unittest.TestCase):
    def test_jobs_in_and_what_became_of_each_out(self):
        four = (EXAMPLES / 'four-compartment.json').read_text()
        bio = (EXAMPLES / 'biosphere.json').read_text()
        with tempfile.TemporaryDirectory() as d:
            lines = [
                # Stopped before it was started: it says so, and is not run.
                json.dumps({'op': 'cancel', 'id': 'c1'}),
                _job('r1', 'run', four, f'{d}/r1.zip'),
                _job('p1', 'probabilistic', bio, f'{d}/p1.zip', iterations=10, seed=4),
                _job('c1', 'run', four, f'{d}/c1.zip'),
                _job('x1', 'draw', four, f'{d}/x1.zip'),
            ]
            out = io.StringIO()
            serve(stdin=io.StringIO('\n'.join(lines) + '\n'), stdout=out)
            events = [json.loads(line) for line in out.getvalue().splitlines()]
            self.assertEqual(events[0]['event'], 'ready')
            self.assertEqual(events[0]['engine'], 'python')
            # The readings it answers, which serve.py asks of it and of no engine that does not say so.
            self.assertEqual(events[0]['readings'], ['holdings', 'scene-flows', 'profile', 'account'])
            ends = {e['id']: e['event'] for e in events if e.get('event') in ('done', 'error', 'cancelled')}
            self.assertEqual(ends, {'r1': 'done', 'p1': 'done', 'c1': 'cancelled', 'x1': 'error'})
            # A run is the archive Save with results writes; a sample the model and results/sample/.
            with zipfile.ZipFile(f'{d}/r1.zip') as z:
                self.assertIn('results/meta.json', z.namelist())
                log = json.loads(z.read('results/meta.json'))['log']
                self.assertTrue(any('Python' in line for line in log[:2]), log[:2])
            with zipfile.ZipFile(f'{d}/p1.zip') as z:
                names = set(z.namelist())
            self.assertTrue({'results/sample/meta.json', 'results/sample/t.f64', 'results/sample/series.f64',
                             'results/sample/draws.f64', 'results/sample/ran.u8'} <= names, names)
            self.assertFalse(os.path.exists(f'{d}/c1.zip'))
            stages = [e['stage'] for e in events if e.get('id') == 'r1' and e.get('event') == 'stage']
            self.assertEqual(stages, ['building', 'solving', 'writing'])
            # A sample says how many of its realisations are in, and how far along the ones being solved are
            # between them, in realisations: the page's bar moves while one is solved.
            said = [e for e in events if e.get('id') == 'p1' and e.get('event') == 'progress']
            self.assertTrue(any('part' in e and 0 <= e['part'] <= 1 and e['total'] == 10 for e in said), said[:3])
            problem = next(e for e in events if e.get('id') == 'x1' and e.get('event') == 'error')
            self.assertIn("'draw' is not a kind of job", problem['message'])


class _Said(io.StringIO):
    """Standard output that says when a job has ended."""

    def __init__(self, job_id: str) -> None:
        super().__init__()
        self.job_id = job_id
        self.ended = threading.Event()

    def write(self, s: str) -> int:
        for line in s.splitlines():
            if line.strip():
                e = json.loads(line)
                if e.get('id') == self.job_id and e.get('event') in ('done', 'error', 'cancelled'):
                    self.ended.set()
        return super().write(s)


class _Staged(_Said):
    """Standard output that also says when a job has said a stage."""

    def __init__(self, job_id: str, stage: str) -> None:
        super().__init__(job_id)
        self.stage = stage
        self.staged = threading.Event()

    def write(self, s: str) -> int:
        for line in s.splitlines():
            if line.strip():
                e = json.loads(line)
                if e.get('id') == self.job_id and e.get('event') == 'stage' and e.get('stage') == self.stage:
                    self.staged.set()
        return super().write(s)


def _long_realisations() -> dict:
    """The Lorenz example over 20,000 s, its rho drawn: some ten seconds a realisation here."""
    model = json.loads((EXAMPLES / 'lorenz.json').read_text())
    model['simulation'].update(end_time=20000, output_points=400)
    model['parameters'][1]['pdf'] = {'kind': 'unif', 'params': {'min': 27, 'max': 29}, 'values': None,
                                     'trmin': None, 'trmax': None, 'inorder': True, 'pos': 0}
    return model


class Replay(unittest.TestCase):
    def test_a_replay_stopped_while_it_solves_says_so_and_writes_nothing(self):
        # Stopped as a run is: left to finish, a Stop could only end the engine, and every
        # run and sample it holds with it. Stopped as soon as it says it is solving, while
        # it builds, compiles or solves -- a realisation of some ten seconds, so that a busy
        # computer reads the stop before the realisation is done.
        long = json.dumps(_long_realisations())
        with tempfile.TemporaryDirectory() as d:
            out = _Staged('r2', 'solving')

            def lines():
                yield _job('r2', 'replay', long, f'{d}/r2.zip', index=3, seed=5, iterations=8)
                out.staged.wait(120)
                yield json.dumps({'op': 'cancel', 'id': 'r2'})
                out.ended.wait(120)

            serve(stdin=lines(), stdout=out)
            events = [json.loads(x) for x in out.getvalue().splitlines() if x.strip()]
            end = next(e for e in events if e.get('id') == 'r2' and e.get('event') in ('done', 'error', 'cancelled'))
            self.assertEqual(end['event'], 'cancelled', end)
            self.assertFalse(os.path.exists(f'{d}/r2.zip'))


class _UnderWay(_Said):
    """Standard output that also says when a job's realisations are under way -- some share
    of one solved, said while it solves -- or a run is, and when the job ended."""

    def __init__(self, job_id: str) -> None:
        super().__init__(job_id)
        self.under_way = threading.Event()
        self.ended_at = None

    def write(self, s: str) -> int:
        for line in s.splitlines():
            if line.strip():
                e = json.loads(line)
                if (e.get('id') == self.job_id and e.get('event') == 'progress'
                        and (e.get('part', 0) > 0 or e.get('fraction', 0) > 0)):
                    self.under_way.set()
                if e.get('id') == self.job_id and e.get('event') in ('done', 'error', 'cancelled'):
                    self.ended_at = time.perf_counter()
        return super().write(s)


class StoppedSample(unittest.TestCase):
    """A sample stopped while its realisations solve: they stop where they are, not at their
    end -- left to finish, a sample of realisations of minutes could be stopped only by ending
    the engine, and every run and sample it holds with it. It says it was cancelled and writes
    nothing, in one process and shared between processes."""

    def stopped(self, workers: int) -> float:
        model = _long_realisations()
        with tempfile.TemporaryDirectory() as d:
            out = _UnderWay('s1')
            asked = [0.0]

            def lines():
                yield _job('s1', 'probabilistic', json.dumps(model), f'{d}/s1.zip', iterations=4, seed=2,
                           workers=workers)
                out.under_way.wait(600)
                asked[0] = time.perf_counter()
                yield json.dumps({'op': 'cancel', 'id': 's1'})
                out.ended.wait(600)

            serve(stdin=lines(), stdout=out)
            events = [json.loads(x) for x in out.getvalue().splitlines() if x.strip()]
            end = next(e for e in events if e.get('id') == 's1' and e.get('event') in ('done', 'error', 'cancelled'))
            self.assertTrue(out.under_way.is_set(), 'the realisations never said how far along they were')
            self.assertEqual(end['event'], 'cancelled', end)
            self.assertFalse(os.path.exists(f'{d}/s1.zip'))
            return out.ended_at - asked[0]

    def test_in_one_process(self):
        took = self.stopped(1)
        self.assertLess(took, 2.0, 'the realisation was solved to its end: %.2f s' % took)

    def test_shared_between_processes(self):
        # Each process reads the stop with its realisation's progress, and the chunks not
        # begun are never begun.
        took = self.stopped(2)
        self.assertLess(took, 6.0, 'the realisations were solved to their end: %.2f s' % took)


class Kept(unittest.TestCase):
    def test_a_kept_run_is_sent_without_its_states_and_answers_for_its_series(self):
        four = (EXAMPLES / 'four-compartment.json').read_text()
        made = run(json.loads(four))
        labels = [o['label'] for o in made.outputs()]
        shapes = [{'id': c['name'], 'series': [{'block': c['name']}]} for c in json.loads(four)['compartments']]
        with tempfile.TemporaryDirectory() as d:
            out = _Said('r1')

            def lines():
                yield _job('r1', 'run', four, f'{d}/r1.zip', keep=True)
                out.ended.wait(120)
                # Asked about once it is done, as the server asks.
                for q in ({'op': 'series', 'id': 'q1', 'run': 'r1', 'labels': labels, 'out': f'{d}/q1.f64'},
                          {'op': 'series', 'id': 'q2', 'run': 'r1', 'labels': ['Nowhere [Xx-0]'], 'out': f'{d}/q2'},
                          {'op': 'holdings', 'id': 'qh', 'run': 'r1', 'family': None, 'out': f'{d}/qh.bin'},
                          {'op': 'scene-flows', 'id': 'qf', 'run': 'r1', 'shapes': shapes, 'nuclide': '*',
                           'out': f'{d}/qf.bin'},
                          {'op': 'profile', 'id': 'qp', 'run': 'r1', 'chain': 'A', 'nuclide': None, 'out': f'{d}/qp.bin'},
                          {'op': 'account', 'id': 'qa', 'run': 'r1', 'family': None, 'out': f'{d}/qa.bin'},
                          {'op': 'archive', 'id': 'q3', 'run': 'r1', 'out': f'{d}/q3.zip'},
                          {'op': 'forget', 'id': 'q4', 'run': 'r1'},
                          {'op': 'series', 'id': 'q5', 'run': 'r1', 'labels': labels, 'out': f'{d}/q5.f64'}):
                    yield json.dumps(q)

            serve(stdin=lines(), stdout=out)
            ends = {e['id']: e for e in (json.loads(x) for x in out.getvalue().splitlines()) if 'id' in e
                    and e.get('event') in ('done', 'error')}
            self.assertEqual({k: e['event'] for k, e in ends.items()},
                             {'r1': 'done', 'q1': 'done', 'q2': 'error', 'qh': 'done', 'qf': 'done', 'qp': 'error',
                              'qa': 'done', 'q3': 'done', 'q4': 'done', 'q5': 'error'})
            # A block that is no chain is refused in the application's words.
            self.assertEqual(ends['qp']['message'], "'A' is no far-field path and no transport of this run.")
            # What the diagram and a scene's arrows read of the run, worked out where it is held:
            # the answers this package gives of the same run, as they are sent.
            from kompartment.engine.flows import held_and_carried, holdings_answer, scene_flows, scene_flows_answer
            self.assertEqual(Path(f'{d}/qh.bin').read_bytes(), holdings_answer(held_and_carried(made, None), len(made.t)))
            self.assertEqual(Path(f'{d}/qf.bin').read_bytes(), scene_flows_answer(scene_flows(made, shapes, '*'), len(made.t)))
            # Where it goes, worked out where the run is held, as this package works it out of the same run.
            from kompartment.engine.flows import account_answer, flow_account
            self.assertEqual(Path(f'{d}/qa.bin').read_bytes(), account_answer(flow_account(made, None)))
            # Without its states, saying so, with the run's audit.
            with zipfile.ZipFile(f'{d}/r1.zip') as z:
                names = set(z.namelist())
                meta = json.loads(z.read('results/meta.json'))
            self.assertNotIn('results/y.f64', names)
            self.assertTrue(meta['onEngine'])
            self.assertIn('massBalance', meta)
            # What the page reads of the run besides its series.
            page = meta['page']
            self.assertEqual([o['label'] for o in page['outputs']], labels)
            self.assertEqual((page['stateCount'], page['nuclides']), (len(made.y[0]), list(made.nuclides)))
            self.assertTrue(set(page) >= {'jacobian', 'heldAtZero'})
            self.assertEqual((meta['times'], meta['states']), (len(made.t), len(made.y[0])))
            # Every series, by label, as a run here works them out.
            got = np.fromfile(f'{d}/q1.f64', '<f8').reshape(len(labels), -1)
            want = np.array(made.series_many(made.outputs()))
            self.assertTrue(np.array_equal(got.view(np.int64), want.view(np.int64)))
            self.assertIn("no series called 'Nowhere [Xx-0]'", ends['q2']['message'])
            # The whole run, states and all, as Save with results writes it.
            with zipfile.ZipFile(f'{d}/q3.zip') as z:
                self.assertIn('results/y.f64', z.namelist())
            # Let go of, and then said to be gone.
            self.assertIn('no longer holds that run', ends['q5']['message'])


class _Listing:
    """A run whose list of outputs is another one: the rest of it the run's."""

    def __init__(self, res, outputs):
        self._res, self._outputs = res, outputs

    def outputs(self):
        return self._outputs

    def __getattr__(self, name):
        return getattr(self._res, name)


class OutputsByBlock(unittest.TestCase):
    def test_a_kept_run_sends_its_outputs_a_block_at_a_time_as_the_application_writes_them(self):
        # test/fixtures/byblock.json, written by the application's test/byblock-fixtures.mjs: each model's outputs a
        # block at a time, as the page reads them back -- the same lists, in the same order, sent from here.
        cases = json.loads((APP / 'test' / 'fixtures' / 'byblock.json').read_text())['cases']
        with tempfile.TemporaryDirectory() as d:
            lines = [_job(f'c{i}', 'run', json.dumps(c['model']), f'{d}/c{i}.zip', keep=True, outputs='by block')
                     for i, c in enumerate(cases)]
            # Not asked so -- a page from before this -- the list whole.
            lines.append(_job('w', 'run', json.dumps(cases[0]['model']), f'{d}/w.zip', keep=True))
            out = io.StringIO()
            serve(stdin=io.StringIO('\n'.join(lines) + '\n'), stdout=out)
            ends = {e['id']: e for e in (json.loads(x) for x in out.getvalue().splitlines())
                    if e.get('event') in ('done', 'error')}

            def page(name):
                with zipfile.ZipFile(f'{d}/{name}.zip') as z:
                    return json.loads(z.read('results/meta.json'))['page']
            for i, c in enumerate(cases):
                self.assertEqual(ends[f'c{i}']['event'], 'done', ends[f'c{i}'])
                got = page(f'c{i}')
                self.assertNotIn('outputs', got)
                self.assertEqual(got['byBlock'], c['byBlock'], c['name'])
            whole = page('w')
            self.assertNotIn('byBlock', whole)
            self.assertEqual(len(whole['outputs']), cases[0]['byBlock']['count'])

    def test_an_output_that_is_not_its_block_and_its_index_sends_the_list_whole(self):
        from kompartment.service import _by_block, _page
        made = run(json.loads((EXAMPLES / 'four-compartment.json').read_text()))
        self.assertIsNotNone(_by_block(made))
        for change in ({'label': 'Nowhere'}, {'nuclide': 'Xx-0'}, {'index': []}):
            odd = [dict(o) for o in made.outputs()]
            odd[1].update(change)
            listing = _Listing(made, odd)
            self.assertIsNone(_by_block(listing), change)
            page = _page(listing, by_block=True)
            self.assertNotIn('byBlock', page)
            self.assertEqual([o['label'] for o in page['outputs']], [o['label'] for o in odd])


class KeptSample(unittest.TestCase):
    def test_a_kept_sample_is_sent_without_its_series_and_answers_for_them(self):
        from kompartment.engine.analysis import bands, with_inputs
        bio = (EXAMPLES / 'biosphere.json').read_text()
        prob = with_inputs(run_probabilistic(json.loads(bio), iterations=10, seed=4))
        n, times, count = prob.iterations, prob.t.size, len(prob.values)
        kept = [k for k in range(count) if not prob.flat[k]]
        varied = [k for k in range(count) if prob.flat[k]]
        mask = [1, 1, 0, 1, 0, 1, 1, 1, 0, 1]
        with tempfile.TemporaryDirectory() as d:
            out = _Said('p1')

            def lines():
                yield _job('p1', 'probabilistic', bio, f'{d}/p1.zip', iterations=10, seed=4, keep=True)
                out.ended.wait(300)
                for q in ({'op': 'bands', 'id': 'q1', 'run': 'p1', 'percentiles': [0.05, 0.5, 0.95], 'mask': None,
                           'out': f'{d}/q1'},
                          {'op': 'bands', 'id': 'q2', 'run': 'p1', 'percentiles': [0.25, 0.75], 'mask': mask,
                           'out': f'{d}/q2'},
                          {'op': 'realisations', 'id': 'q3', 'run': 'p1', 'series': [kept[1], varied[0]],
                           'out': f'{d}/q3'},
                          {'op': 'column', 'id': 'q4', 'run': 'p1', 'series': [kept[0], varied[0]], 'at': 7,
                           'out': f'{d}/q4'},
                          {'op': 'realisation', 'id': 'q5', 'run': 'p1', 'series': [kept[2], varied[1]], 'index': 3,
                           'out': f'{d}/q5'},
                          {'op': 'column', 'id': 'q6', 'run': 'p1', 'series': [count], 'at': 0, 'out': f'{d}/q6'},
                          {'op': 'bands', 'id': 'q7', 'run': 'p1', 'percentiles': [0.5], 'mask': [1, 0],
                           'out': f'{d}/q7'},
                          {'op': 'series', 'id': 'q8', 'run': 'p1', 'labels': ['A'], 'out': f'{d}/q8'},
                          {'op': 'archive', 'id': 'q9', 'run': 'p1', 'out': f'{d}/q9.zip'},
                          {'op': 'forget', 'id': 'q10', 'run': 'p1'},
                          {'op': 'column', 'id': 'q11', 'run': 'p1', 'series': [0], 'at': 0, 'out': f'{d}/q11'}):
                    yield json.dumps(q)

            serve(stdin=lines(), stdout=out)
            ends = {e['id']: e for e in (json.loads(x) for x in out.getvalue().splitlines()) if 'id' in e
                    and e.get('event') in ('done', 'error')}
            self.assertEqual({k: e['event'] for k, e in ends.items()},
                             {'p1': 'done', **{f'q{i}': 'done' for i in (1, 2, 3, 4, 5, 9, 10)},
                              **{f'q{i}': 'error' for i in (6, 7, 8, 11)}})
            # Without its series, saying so; the draws, the times and which ran are there.
            with zipfile.ZipFile(f'{d}/p1.zip') as z:
                names = set(z.namelist())
                meta = json.loads(z.read('results/sample/meta.json'))
            self.assertFalse(any('series.' in x for x in names))
            self.assertTrue({'results/sample/draws.f64', 'results/sample/t.f64', 'results/sample/ran.u8'} <= names)
            self.assertTrue(meta['onEngine'])
            self.assertEqual((meta['iterations'], meta['times'], len(meta['outputs'])), (n, times, count))

            def doubles(name):
                return np.fromfile(f'{d}/{name}', '<f8')

            def laid_out(bs):
                # Per series: a run per percentile, the mean, the deviation and its
                # count, and the median's two intervals.
                return np.concatenate([np.concatenate([*b['q'], b['mean'], b['sd']['sd'], b['sd']['n'],
                                                       b['med']['errLo'], b['med']['errHi'], b['med']['bodyLo'],
                                                       b['med']['bodyHi']]) for b in bs])

            def same(a, b):
                return a.shape == b.shape and np.array_equal(a.view(np.int64), b.view(np.int64))

            self.assertTrue(same(doubles('q1'), laid_out(bands(prob, [0.05, 0.5, 0.95], None))))
            # The median always among the percentiles, and the mask leaving realisations out.
            self.assertTrue(same(doubles('q2'), laid_out(bands(prob, [0.25, 0.5, 0.75], np.array(mask, bool)))))
            self.assertEqual(doubles('q2').size, sum((3 + 7) * (1 if prob.flat[k] else times) for k in range(count)))
            got = doubles('q3')
            self.assertTrue(same(got[:n * times], np.asarray(prob.values[kept[1]], '<f8').ravel()))
            self.assertTrue(same(got[n * times:], np.asarray(prob.values[varied[0]], '<f8').ravel()))
            got = doubles('q4')
            self.assertTrue(same(got, np.concatenate([np.asarray(prob.values[kept[0]])[:, 7],
                                                      np.asarray(prob.values[varied[0]])[:, 0]])))
            got = doubles('q5')
            self.assertTrue(same(got, np.concatenate([np.asarray(prob.values[kept[2]])[3],
                                                      np.asarray(prob.values[varied[1]])[3]])))
            self.assertIn(f'no series {count}', ends['q6']['message'])
            self.assertIn('2 entries for 10 realisations', ends['q7']['message'])
            self.assertIn("'series' is not something", ends['q8']['message'])
            # The whole sample, series and all, as a probabilistic job writes it otherwise.
            with zipfile.ZipFile(f'{d}/q9.zip') as z:
                self.assertIn('results/sample/series.f64', z.namelist())
            self.assertIn('no longer holds that run', ends['q11']['message'])

    def test_a_kept_sample_may_come_to_what_the_page_says_this_machine_holds(self):
        # The page's limits for a sample the engine holds (`engineLimits`): taken for a
        # kept sample, and not for one that goes back whole, which a tab must hold.
        bio = (EXAMPLES / 'biosphere.json').read_text()
        held = run_probabilistic(json.loads(bio), iterations=6, seed=4)
        kept = sum(1 for _ in held.outputs)
        size = 6 * kept * held.t.size * 8
        with tempfile.TemporaryDirectory() as d:
            lines = [_job('k1', 'probabilistic', bio, f'{d}/k1.zip', iterations=6, seed=4, keep=True, most=size - 1,
                          asked=size),
                     _job('k2', 'probabilistic', bio, f'{d}/k2.zip', iterations=6, seed=4, keep=True, most=size // 4,
                          asked=size),
                     _job('w1', 'probabilistic', bio, f'{d}/w1.zip', iterations=6, seed=4, most=size - 1,
                          asked=size)]
            out = io.StringIO()
            serve(stdin=io.StringIO('\n'.join(lines) + '\n'), stdout=out)
            ends = {e['id']: e for e in (json.loads(x) for x in out.getvalue().splitlines())
                    if e.get('event') in ('done', 'error')}
            self.assertEqual({k: e['event'] for k, e in ends.items()}, {'k1': 'done', 'k2': 'error', 'w1': 'done'})
            self.assertIn('pass large=True', ends['k2']['message'])

            def precision(name):
                with zipfile.ZipFile(f'{d}/{name}.zip') as z:
                    return json.loads(z.read('results/sample/meta.json'))['precision']

            self.assertEqual((precision('k1'), precision('w1')), ('float32', 'double'))


CAL = {
    'name': 'cal',
    'simulation': {'start_time': 0, 'end_time': 100, 'output_points': 101, 'spacing': 'linear', 'solver': 'ndf',
                   'rtol': 1e-8, 'abstol': 1e-12, 'time_unit': 'year'},
    'parameters': [{'name': 'k', 'value': '0.05', 'unit': '1/year'}, {'name': 'A0', 'value': '1', 'unit': 'Bq'}],
    'compartments': [{'name': 'A', 'initial': 'A0', 'unit': 'Bq', 'dydt': '-k*A'}],
}


class Analyses(unittest.TestCase):
    def test_designs_replays_calibrations_and_dydp_are_run_and_written(self):
        bio = (EXAMPLES / 'biosphere.json').read_text()
        targets = [{'output': 'A', 'when': 'at', 'time': t, 'scale': 'log', 'weight': 1,
                    'value': 5 * 2.718281828459045 ** (-0.03 * t)} for t in (20, 80)]
        variables = [{'key': 'k', 'lower': 1e-3, 'upper': 1, 'space': 'log'},
                     {'key': 'A0', 'lower': 0.1, 'upper': 100, 'space': 'log'}]
        with tempfile.TemporaryDirectory() as d:
            lines = [
                _job('t1', 'probabilistic', bio, f'{d}/t1.zip', seed=3, tornado={'low': 0.05, 'high': 0.95}),
                _job('g1', 'probabilistic', bio, f'{d}/g1.zip', seed=7,
                     gsa={'method': 'morris', 'options': {'trajectories': 6, 'levels': 4}}),
                _job('r1', 'replay', bio, f'{d}/r1.zip', index=5, seed=11, iterations=20),
                _job('c1', 'calibrate', json.dumps(CAL), f'{d}/c1.json', targets=targets, variables=variables,
                     method='nelder', maxEvals=400, seed=1),
                _job('s1', 'local-sensitivity', bio, f'{d}/s1.json', parameters=['leachRate[I-129]', 'leachRate[Cl-36]']),
            ]
            out = io.StringIO()
            serve(stdin=io.StringIO('\n'.join(lines) + '\n'), stdout=out)
            events = [json.loads(line) for line in out.getvalue().splitlines()]
            ends = {e['id']: e['event'] for e in events if e.get('event') in ('done', 'error', 'cancelled')}
            self.assertEqual(ends, {'t1': 'done', 'g1': 'done', 'r1': 'done', 'c1': 'done', 's1': 'done'},
                             [e for e in events if e.get('event') == 'error'])

            def sample_meta(path):
                with zipfile.ZipFile(path) as z:
                    return json.loads(z.read('results/sample/meta.json'))

            # Every input swung alone, counted from 0 as the page counts them.
            tornado = sample_meta(f'{d}/t1.zip')
            self.assertEqual(tornado['iterations'], 31)
            self.assertEqual(tornado['stats']['tornado']['swung'], list(range(15)))
            self.assertEqual(sample_meta(f'{d}/g1.zip')['stats']['gsa']['method'], 'morris')
            # A realisation replayed: an ordinary run, saying which.
            with zipfile.ZipFile(f'{d}/r1.zip') as z:
                self.assertIn('results/y.f64', z.namelist())
                replayed = json.loads(z.read('results/meta.json'))['replayed']
            self.assertEqual((replayed['index'], replayed['iterations'], len(replayed['values'])), (5, 20, 15))
            # And how far along it is, as a run says it: on an assessment it is minutes.
            said = [e for e in events if e.get('id') == 'r1' and e.get('event') == 'progress']
            self.assertTrue(said and all(0 <= e['fraction'] <= 1 and isinstance(e['at'], float) for e in said), said[:3])
            # A calibration, its best so far said on the way.
            result = json.loads(Path(f'{d}/c1.json').read_text())
            self.assertTrue(result['ok'] and result['matched'], result)
            got = {v['key']: v['value'] for v in result['values']}
            self.assertAlmostEqual(got['k'], 0.03, delta=1e-5)
            # How well the values are known, beside them.
            self.assertTrue(result['precision'] and result['precision']['runs'] > 0, result.get('precision'))
            steps = [e['detail'] for e in events if e.get('id') == 'c1' and 'detail' in e]
            self.assertTrue(steps and all(set(x) == {'evals', 'fx', 'best', 'values'} for x in steps), steps[:2])
            # dy/dp: every state the page shows, with a derivative per parameter.
            dydp = json.loads(Path(f'{d}/s1.json').read_text())
            self.assertEqual([c['label'] for c in dydp['chosen']], ['leachRate[I-129]', 'leachRate[Cl-36]'])
            self.assertTrue(dydp['states'] and all(len(s['y']) == len(dydp['t']) and len(s['sens']) == 2
                                                   for s in dydp['states']))


class SolvedApart(unittest.TestCase):
    def test_a_run_whose_parts_are_solved_one_after_another_says_no_clock(self):
        # Once a run of a model has been timed, more parts than cores are solved apart, taken in turn, and
        # have no clock between them: null, since JSON has no word for a number that is none. Here two
        # cores, and the biosphere's four parts, of a run, of a check of it and of a realisation.
        from kompartment.engine import split
        bio = (EXAMPLES / 'biosphere.json').read_text()
        out = _Said('r1')
        with tempfile.TemporaryDirectory() as d, \
                mock.patch.object(split, 'recall', return_value={'solve_ms': 60000.0, 'gain': 3.0}), \
                mock.patch.object(split.os, 'cpu_count', return_value=2):
            lines = [_job('h1', 'run', bio, f'{d}/h1.zip', keep=True),
                     _job('c1', 'check-run', None, f'{d}/c1.json', run='h1'),
                     _job('r1', 'replay', bio, f'{d}/r1.zip', index=1, seed=3, iterations=4)]
            serve(stdin=io.StringIO('\n'.join(lines) + '\n'), stdout=out)
            for job in ('h1', 'r1'):
                with zipfile.ZipFile(f'{d}/{job}.zip') as z:
                    account = json.loads(z.read('results/meta.json'))['stats']['split']
                self.assertTrue(account['used'] and account['apart'], account)
        self.assertNotIn('NaN', out.getvalue())
        events = [json.loads(line) for line in out.getvalue().splitlines()]
        self.assertEqual({e['id']: e['event'] for e in events if e.get('event') in ('done', 'error')},
                         {'h1': 'done', 'c1': 'done', 'r1': 'done'}, [e for e in events if e.get('event') == 'error'])
        for job, clock in (('h1', type(None)), ('c1', type(None)), ('r1', type(None))):
            said = [e for e in events if e.get('id') == job and e.get('event') == 'progress']
            self.assertTrue(said and all(isinstance(e['at'], clock) and 0 <= e['fraction'] <= 1 for e in said),
                            (job, said[:3]))


class InParts(unittest.TestCase):
    """A run of the page's solved in its parts, as the model's Split into parts says, in
    processes kept from one job to the next."""

    def setUp(self):
        from kompartment.engine import split
        self.split = split
        patcher = mock.patch.dict(split._MEMORY, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.bio = json.loads((EXAMPLES / 'biosphere.json').read_text())

    def asked(self, how: str) -> str:
        return json.dumps({**self.bio, 'simulation': {**self.bio['simulation'], 'split': how}})

    def test_as_the_setting_says_and_in_the_same_processes(self):
        with tempfile.TemporaryDirectory() as d, \
                mock.patch('concurrent.futures.ProcessPoolExecutor', wraps=cf.ProcessPoolExecutor) as pool:
            lines = [_job('r1', 'run', self.asked('on'), f'{d}/r1.zip', keep=True),
                     _job('c1', 'check-run', None, f'{d}/c1.json', run='r1'),
                     _job('r2', 'run', self.asked('on'), f'{d}/r2.zip'),
                     _job('p1', 'replay', self.asked('on'), f'{d}/p1.zip', index=1, seed=3, iterations=4),
                     _job('w1', 'run', self.asked('off'), f'{d}/w1.zip')]
            out = io.StringIO()
            serve(stdin=io.StringIO('\n'.join(lines) + '\n'), stdout=out)
            events = [json.loads(line) for line in out.getvalue().splitlines()]
            self.assertEqual({e['id']: e['event'] for e in events if e.get('event') in ('done', 'error')},
                             {k: 'done' for k in ('r1', 'c1', 'r2', 'p1', 'w1')},
                             [e for e in events if e.get('event') == 'error'])
            self.assertEqual(json.loads(Path(f'{d}/c1.json').read_text())['verdict'], 'holds')
            metas, states = {}, {}
            for job in ('r1', 'r2', 'p1', 'w1'):
                with zipfile.ZipFile(f'{d}/{job}.zip') as z:
                    metas[job] = json.loads(z.read('results/meta.json'))
                    if 'results/y.f64' in z.namelist():
                        states[job] = np.frombuffer(z.read('results/y.f64'), '<f8')
        # Every one of them in the processes the first was started for, which go with the engine.
        self.assertEqual(pool.call_count, 1)
        self.assertEqual(self.split._KEPT, [])
        for job in ('r1', 'r2', 'p1'):
            account = metas[job]['stats']['split']
            self.assertEqual((account['used'], account['mode'], account['parts']), (True, 'on', 4), (job, account))
        self.assertEqual(metas['w1']['stats']['split'],
                         {'used': False, 'mode': 'off', 'why': 'switched off', 'predicted': None})
        # As the package solves it, to the bit; and the whole's numbers to within the tolerance.
        here = run(json.loads(self.asked('on')))
        self.assertTrue(np.array_equal(states['r2'], np.asarray(here.y, dtype=float).ravel()))
        self.assertLess(np.max(np.abs(states['r2'] - states['w1'])), 1e-4 * np.max(np.abs(states['w1'])))
        # Said as any run is, with what building it took.
        self.assertEqual([e['stage'] for e in events if e.get('id') == 'r1' and e.get('event') == 'stage'],
                         ['building', 'solving', 'writing'])
        said = [e for e in events if e.get('id') == 'r1' and e.get('event') == 'progress']
        self.assertTrue(said and all(isinstance(e['at'], float) and 0 <= e['fraction'] <= 1 for e in said), said[:3])
        timing = metas['r2']['timing']
        self.assertEqual(timing['solveMs'], metas['r2']['stats']['split']['wallMs'])
        self.assertGreater(timing['buildMs'], 0)
        self.assertGreaterEqual(timing['totalMs'], timing['buildMs'] + timing['solveMs'])
        # And what it took is kept for deciding the next, the whole's and the parts'.
        (entry,) = self.split._MEMORY.values()
        self.assertTrue(entry['solve_ms'] > 0 and entry['split_ms'] > 0 and entry['start_ms'] > 0, entry)

    def test_a_sample_has_the_memory_of_the_processes_kept(self):
        from kompartment.engine import probabilistic
        kept, solve = [], probabilistic.run_probabilistic

        def sample(*args, **kwargs):
            (crew,) = self.split._KEPT
            kept.append(crew._pool)
            return solve(*args, **kwargs)

        with tempfile.TemporaryDirectory() as d, \
                mock.patch('concurrent.futures.ProcessPoolExecutor', wraps=cf.ProcessPoolExecutor) as pool, \
                mock.patch.object(probabilistic, 'run_probabilistic', sample):
            lines = [_job('r1', 'run', self.asked('on'), f'{d}/r1.zip'),
                     _job('s1', 'probabilistic', self.asked('on'), f'{d}/s1.zip', iterations=2, seed=1),
                     _job('r2', 'run', self.asked('on'), f'{d}/r2.zip')]
            out = io.StringIO()
            serve(stdin=io.StringIO('\n'.join(lines) + '\n'), stdout=out)
            events = [json.loads(line) for line in out.getvalue().splitlines()]
        self.assertEqual({e['id']: e['event'] for e in events if e.get('event') in ('done', 'error')},
                         {k: 'done' for k in ('r1', 's1', 'r2')}, [e for e in events if e.get('event') == 'error'])
        self.assertEqual(kept, [None])
        self.assertEqual(pool.call_count, 2)

    def test_stopped_while_its_parts_solve_with_a_run_held_beside_it(self):
        from test_engine_split import endless
        model = endless()
        model['simulation']['split'] = 'on'
        with tempfile.TemporaryDirectory() as d:
            out = _UnderWay('s1')
            asked = [0.0]

            def lines():
                yield _job('r1', 'run', self.asked('on'), f'{d}/r1.zip', keep=True)
                yield _job('s1', 'run', json.dumps(model), f'{d}/s1.zip', keep=True)
                out.under_way.wait(600)
                asked[0] = time.perf_counter()
                yield json.dumps({'op': 'cancel', 'id': 's1'})
                out.ended.wait(600)
                yield json.dumps({'op': 'archive', 'id': 'q1', 'run': 'r1', 'out': f'{d}/q1.zip'})
                yield _job('r2', 'run', self.asked('on'), f'{d}/r2.zip')

            serve(stdin=lines(), stdout=out)
            events = [json.loads(x) for x in out.getvalue().splitlines() if x.strip()]
            self.assertTrue(out.under_way.is_set(), 'the run never said how far along it was')
            self.assertEqual({e['id']: e['event'] for e in events if e.get('event') in ('done', 'error', 'cancelled')},
                             {'r1': 'done', 's1': 'cancelled', 'q1': 'done', 'r2': 'done'},
                             [e for e in events if e.get('event') == 'error'])
            self.assertLess(out.ended_at - asked[0], 2.0)
            self.assertFalse(os.path.exists(f'{d}/s1.zip'))
            with zipfile.ZipFile(f'{d}/q1.zip') as z, zipfile.ZipFile(f'{d}/r2.zip') as y:
                self.assertEqual(z.read('results/y.f64'), y.read('results/y.f64'))


class Sample(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = json.loads((EXAMPLES / 'biosphere.json').read_text())
        cls.prob = run_probabilistic(cls.raw, iterations=9, seed=11)

    def test_laid_out_as_the_page_lays_it_out(self):
        entries = {e['name']: e['bytes'] for e in sample_entries(self.prob, stamp='then')}
        meta = json.loads(entries['results/sample/meta.json'])
        n, times = self.prob.iterations, len(self.prob.t)
        flat = meta['flat']
        kept = [k for k, f in enumerate(flat) if not f]
        self.assertEqual((meta['format'], meta['kind'], meta['iterations'], meta['times']),
                         (1, 'kompartment-sample', n, times))
        self.assertEqual(meta['kept'], len(kept))
        series = np.frombuffer(entries['results/sample/series.f64'], '<f8')
        self.assertEqual(series.size, len(kept) * n * times)
        # Realisation after realisation, each one's times together.
        np.testing.assert_array_equal(series[:times], self.prob.values[kept[0]][0])
        np.testing.assert_array_equal(series[times:2 * times], self.prob.values[kept[0]][1])
        draws = np.frombuffer(entries['results/sample/draws.f64'], '<f8')
        np.testing.assert_array_equal(draws[:n], self.prob.samples[0])
        varied = [k for k, f in enumerate(flat) if f]
        self.assertTrue(varied and all(meta['drawnFrom'][k] >= 0 for k in varied))
        self.assertTrue(all(meta['drawnFrom'][k] == -1 for k in kept))

    @unittest.skipUnless(HAVE_APP, 'needs Node and the application')
    def test_the_page_reads_it_back_as_the_run_it_was(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, 'sample.zip')
            with open(path, 'wb') as f:
                f.write(sample_archive(self.prob, project=self.raw))
            script = os.path.join(d, 'read.mjs')
            with open(script, 'w') as f:
                f.write(
                    "import { readFileSync } from 'node:fs';\n"
                    f"const {{ unzip }} = await import({json.dumps((SRC / 'io' / 'zip.js').as_uri())});\n"
                    f"const ds = await import({json.dumps((SRC / 'io' / 'dataset.js').as_uri())});\n"
                    "const entries = await unzip(new Uint8Array(readFileSync(process.argv[2])).buffer);\n"
                    "const r = ds.sampleResult(ds.readSample(entries));\n"
                    "process.stdout.write(JSON.stringify({ n: r.iterations, labels: r.outputs.map((o) => o.label),"
                    " flat: Array.from(r.flat), first: Array.from(r.values[0]), drawn: Array.from(r.samples[0]) }));\n")
            got = json.loads(subprocess.run([NODE, script, path], capture_output=True, text=True,
                                            check=True).stdout)
        self.assertEqual(got['n'], self.prob.iterations)
        self.assertEqual(got['labels'][:len(self.prob.outputs)], [o['label'] for o in self.prob.outputs])
        self.assertEqual(got['first'], self.prob.values[0].ravel().tolist())
        self.assertEqual(got['drawn'], np.asarray(self.prob.samples[0]).tolist())

    def test_read_back_it_is_the_run_it_was(self):
        # Read as the page reads it (`readSample`, `sampleResult`): what it writes again is what the run wrote,
        # entry for entry, with its series and without; one written without them, or damaged, refused.
        from kompartment.io.dataset import DatasetError, load_sample, read_sample, unzip
        archive = sample_archive(self.prob, project=self.raw, stamp='then')
        back = load_sample(archive)
        for series in (True, False):
            self.assertEqual([(e['name'], e['bytes']) for e in sample_entries(back, stamp='then', series=series)],
                             [(e['name'], e['bytes']) for e in sample_entries(self.prob, stamp='then', series=series)])
        self.assertEqual((back.names, back.iterations), (self.prob.names, self.prob.iterations))
        with self.assertRaises(DatasetError) as caught:
            load_sample(sample_archive(self.prob, project=self.raw, series=False))
        self.assertIn('written without its series', str(caught.exception))
        entries = dict(unzip(archive))
        entries['results/sample/ran.u8'] = bytes(entries['results/sample/ran.u8']) + b'\x01'
        with self.assertRaises(DatasetError) as caught:
            read_sample(entries)
        self.assertEqual(str(caught.exception), 'the probabilistic run has 10 realisations where it says 9; the archive is damaged')
        # An archive of nothing: an end record alone.
        with self.assertRaises(DatasetError) as caught:
            load_sample(b'PK\x05\x06' + bytes(18))
        self.assertIn('no probabilistic run', str(caught.exception))


FAKE_ENGINE = """
import json, sys, threading, time
lock = threading.Lock()
stopped = set()

def say(event):
    with lock:
        print(json.dumps(event), flush=True)

def job(m):
    # One that `stops` hears a Stop as it goes, as a run does; any other is deaf to it.
    until = time.time() + float(m['options'].get('takes', 0.6))
    while time.time() < until:
        if m['options'].get('stops') and m['id'] in stopped:
            say({'id': m['id'], 'event': 'cancelled'})
            return
        time.sleep(0.02)
    with open(m['out'], 'wb') as f:
        f.write(b'x')
    say({'id': m['id'], 'event': 'done', 'ms': 1})

say({'event': 'ready', 'engine': 'fake', 'concurrent': 2})
for line in sys.stdin:
    m = json.loads(line)
    if m.get('op') == 'job':
        threading.Thread(target=job, args=(m,), daemon=True).start()
    elif m.get('op') == 'cancel':
        stopped.add(m['id'])
"""


class ManyAtOnce(unittest.TestCase):
    """serve.py's engines take as many jobs at once as they say they do; one stopped among
    others is let go of for its page rather than the process ended under the rest."""

    def test_jobs_side_by_side_and_one_stopped_among_them(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location('kompartment_serve', APP / 'serve.py')
        server = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(server)
        with tempfile.TemporaryDirectory() as d:
            fake = Path(d) / 'fake_engine.py'
            fake.write_text(FAKE_ENGINE)
            engine = server.Engine('fake', [sys.executable, str(fake)], dict(os.environ))
            engines = server.Engines({'fake': engine}, 'fake', tempfile.mkdtemp(dir=d))
            try:
                def settle(jobs, most=0, timeout=30.0):
                    t0 = time.time()
                    while any(j.state in ('queued', 'running') for j in jobs) and time.time() - t0 < timeout:
                        most = max(most, len(engine.running))
                        time.sleep(0.02)
                    return most

                started = time.time()
                jobs = [engines.submit('run', 'fake', f'c{k}', '{}', {'takes': 0.6}) for k in range(3)]
                most = settle(jobs)
                took = time.time() - started
                self.assertEqual([j.state for j in jobs], ['done'] * 3)
                # Two at once, the third after: neither one at a time nor all three at once.
                self.assertEqual(most, 2)
                self.assertGreater(took, 1.1)
                self.assertEqual(engines.info()['engines']['fake']['concurrent'], 2)
                # One stopped among others: let go of for its page after the grace,
                # the other carried on, and the process not ended.
                slow = engines.submit('run', 'fake', 's1', '{}', {'takes': 10})
                other = engines.submit('run', 'fake', 's2', '{}', {'takes': 5})
                time.sleep(0.5)
                self.assertEqual((slow.state, other.state), ('running', 'running'))
                engines.cancel(slow)
                time.sleep(server.GRACE + 0.6)
                self.assertEqual((slow.state, other.state, engine.restarts), ('cancelled', 'running', 0))
                settle([other])
                self.assertEqual(other.state, 'done')
            finally:
                engines.close()


READING_ENGINE = """
import json, sys
# Says it answers the readings it is given as arguments, and answers those; any other question it
# drops, as an engine built before it was asked them does.
answers = sys.argv[1:]
print(json.dumps({'event': 'ready', 'engine': 'fake', 'concurrent': 1, 'readings': answers}), flush=True)
for line in sys.stdin:
    m = json.loads(line)
    if m.get('op') in answers:
        with open(m['out'], 'wb') as f:
            f.write(b'answer')
        print(json.dumps({'id': m['id'], 'event': 'done'}), flush=True)
"""


class ReadingsAsked(unittest.TestCase):
    """serve.py asks an engine only the readings it says it answers: one built before them never
    answers one, so it is refused at once, in the words the page's worker takes for bringing the
    run over -- not after waiting out the answer that does not come."""

    def test_a_reading_is_asked_only_of_an_engine_that_says_it_answers_it(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location('kompartment_serve_asked', APP / 'serve.py')
        server = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(server)
        with tempfile.TemporaryDirectory() as d:
            fake = Path(d) / 'reading_engine.py'
            fake.write_text(READING_ENGINE)
            for says, answered in [(['holdings'], {'holdings'}), ([], set())]:
                engine = server.Engine('fake', [sys.executable, str(fake), *says], dict(os.environ))
                try:
                    with engine.lock:
                        engine.start()
                    t0 = time.time()
                    while engine.ready is None and time.time() - t0 < 20:
                        time.sleep(0.02)
                    self.assertIsNotNone(engine.ready)
                    for op in server.READINGS:
                        t0 = time.time()
                        reply = engine.ask(op, engine.generation, timeout=20, run='r1', out=str(Path(d) / op))
                        took = time.time() - t0
                        self.assertLess(took, 5, f'{op} of an engine that says {says}: {took:.1f} s')
                        if op in answered:
                            self.assertEqual(reply['event'], 'done', reply)
                        else:
                            self.assertEqual(reply['event'], 'error', reply)
                            self.assertIn(f"'{op}' is not something this engine is asked", reply['message'])
                finally:
                    engine.stop()


class ReadingQuestion(unittest.TestCase):
    """What serve.py lets through to an engine of a reading asked of a held run: what the page
    and the engines read -- a nothing included, read as nothing shown -- and no more."""

    def test_what_is_let_through_and_what_is_refused(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location('kompartment_serve_readings', APP / 'serve.py')
        server = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(server)
        ask = server.reading_question
        self.assertEqual(ask('holdings', {}), {'family': None})
        self.assertEqual(ask('holdings', {'family': 'I-129', 'shapes': 'not asked'}), {'family': 'I-129'})
        shapes = [{'id': 's1', 'series': [{'block': 'Soil'}, {'block': 'Well', 'index': {'zone': 'z1'}}]},
                  None, {'id': 's2'}, {'id': 's3', 'series': None}, {'id': 's4', 'series': [None, {'block': 'Lake', 'index': None}]}]
        self.assertEqual(ask('scene-flows', {'shapes': shapes, 'nuclide': '*'}), {'shapes': shapes, 'nuclide': '*'})
        self.assertEqual(ask('scene-flows', {}), {'shapes': [], 'nuclide': None})
        self.assertEqual(ask('profile', {'chain': 'Rock', 'nuclide': '*', 'shapes': 'not asked'}), {'chain': 'Rock', 'nuclide': '*'})
        self.assertEqual(ask('profile', {}), {'chain': None, 'nuclide': None})
        for op, asked, said in [
            ('holdings', [], 'a dictionary of what is asked'),
            ('holdings', {'family': 3}, "'family' is text, or null"),
            ('scene-flows', {'nuclide': ['I-129']}, "'nuclide' is text, or null"),
            ('profile', {'chain': ['Rock']}, "'chain' is text, or null"),
            ('profile', {'chain': 'Rock', 'nuclide': 3}, "'nuclide' is text, or null"),
            ('scene-flows', {'shapes': {'s1': {}}}, 'the shapes are a list'),
            ('scene-flows', {'shapes': ['s1']}, 'a shape is a dictionary'),
            ('scene-flows', {'shapes': [{'series': {'block': 'Soil'}}]}, 'a list of blocks'),
            ('scene-flows', {'shapes': [{'series': ['Soil']}]}, 'each a dictionary with its block'),
            ('scene-flows', {'shapes': [{'series': [{'block': 'Soil', 'index': ['z1']}]}]}, 'index is a dictionary'),
        ]:
            with self.assertRaises(ValueError) as caught:
                ask(op, asked)
            self.assertIn(said, str(caught.exception))


class KeptBeside(unittest.TestCase):
    """A run kept beside its page's next runs stays on its engine under an id of its own: asked of by
    the id the engine holds it by, not replaced by the page's next run, let go of by the engine only
    once no id it is held under is left, kept while its page is heard from, and let go of with the
    page."""

    def test_a_run_kept_beside_is_held_by_its_engine_until_no_id_is_left(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location('kompartment_serve_kept', APP / 'serve.py')
        server = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(server)
        server.SWEEP_EVERY, server.KEPT_RUN_FOR = 0.05, 0.6
        told = []

        class Stand:
            """An engine that says what it is told and asked, and answers every question."""
            name = 'stand'

            def tell(self, op, generation, **fields):
                told.append((op, fields.get('run')))

            def ask(self, op, generation, **fields):
                told.append((f'ask {op}', fields.get('run')))
                return {'event': 'done'}

            def stop(self):
                pass

        engines = server.Engines({'stand': Stand()}, 'stand', tempfile.mkdtemp())
        try:
            def hold(run_id, client='pg', slot='run'):
                with engines.lock:
                    engines.kept[run_id] = {'engine': 'stand', 'client': client, 'generation': 1, 'slot': slot,
                                            'seen': time.time()}

            hold('r1')
            k1 = engines.keep_beside('r1')
            self.assertEqual((engines.kept[k1]['client'], engines.kept[k1]['slot'], engines.kept[k1]['of']),
                             ('pg#kept', 'kept', 'r1'))
            # Asked of by the id its engine holds it by.
            engines.ask(k1, 'series', labels=[])
            self.assertEqual(told[-1], ('ask series', 'r1'))
            # The run on show let go of -- the page's next run, a save: the engine keeps it for the run kept.
            engines.let_go('r1')
            self.assertNotIn(('forget', 'r1'), told)
            # Kept again from the id it is kept under; the last id let go of lets the engine let go of it.
            k2 = engines.keep_beside(k1)
            self.assertEqual(engines.kept[k2]['of'], 'r1')
            engines.let_go(k1)
            self.assertNotIn(('forget', 'r1'), told)
            engines.let_go(k2)
            self.assertEqual(told[-1], ('forget', 'r1'))
            # Nothing is kept of a run no engine holds, nor of a sample.
            hold('s1', slot='sample')
            self.assertIsNone(engines.keep_beside('gone'))
            self.assertIsNone(engines.keep_beside('s1'))
            # Kept while its page is heard from, asked about or not; let go of once it is not.
            hold('r2')
            k3 = engines.keep_beside('r2')
            engines.let_go('r2')
            for _ in range(15):
                engines.alive('pg')
                time.sleep(0.1)
            self.assertIn(k3, engines.kept)
            self.assertNotIn(('forget', 'r2'), told)
            t0 = time.time()
            while k3 in engines.kept and time.time() - t0 < 5:
                time.sleep(0.05)
            self.assertNotIn(k3, engines.kept)
            self.assertIn(('forget', 'r2'), told)
            # The page's going lets go of the runs it kept beside.
            hold('r3')
            k4 = engines.keep_beside('r3')
            engines.let_go('r3')
            gone, _ = engines.let_go_of_client('pg')
            self.assertGreaterEqual(gone, 1)
            self.assertNotIn(k4, engines.kept)
            self.assertIn(('forget', 'r3'), told)
        finally:
            engines.close()


def _js_number(rel, name):
    """A constant of the page's, written `export const NAME = 256 * 1024 * 1024;`."""
    expr = re.search(rf'export const {name} = ([0-9 *]+);', (APP / rel).read_text(encoding='utf-8')).group(1)
    n = 1
    for x in expr.split('*'):
        n *= int(x)
    return n


def _save_body(meta, before=(), after=(), file='m.zip', sample=None):
    """A save as the page asks it (`frameSave`): the header's length, the header, the entries' bytes. An
    entry `(name, None, size)` of `after` is a sample's series for serve.py to take from the engine that
    holds the sample (`sample`, its id): `fromSample`, and none of its bytes here."""
    entries = [(e[0], e[1], False, None) for e in before] + [(e[0], e[1], True, e[2] if e[1] is None else None) for e in after]
    header = json.dumps({'file': file, 'meta': meta, **({'sample': sample} if sample is not None else {}),
                         'entries': [{'name': n, 'size': len(b), 'after': a} if b is not None
                                     else {'name': n, 'size': 0, 'after': a, 'fromSample': s}
                                     for n, b, a, s in entries]}).encode()
    return struct.pack('<I', len(header)) + header + b''.join(b for _, b, _, _ in entries if b is not None)


class SavedStraight(unittest.TestCase):
    """Save -> Model with results of a run an engine holds, put together by serve.py: the page's
    entries first, the run's meta -- the engine's, with the page's account of the save -- then the
    run's own entries as the engine's archive holds them, bytes and compression and all, then a
    sample's; read from what the page sends, and kept for one fetch."""

    @classmethod
    def setUpClass(cls):
        import importlib.util
        spec = importlib.util.spec_from_file_location('kompartment_serve_save', APP / 'serve.py')
        cls.server = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.server)

    META = {'model': 'm.json', 'name': 'M', 'stamp': '2026-12-12T10:00:00.000Z', 'timing': {'solveMs': 5.5},
            'log': ['ndf', 'held: none']}

    def engine_zip(self, folder):
        """An archive as an engine writes one: its own model and meta, then the run's arrays."""
        path = Path(folder) / 'engine.zip'
        meta = {'format': 1, 'kind': 'ecolego-results', 'model': 'engine-name.json', 'name': 'E', 'stamp': 'then',
                'times': 3, 'states': 2, 'outputs': 7, 'signature': 'sig', 'stats': {'steps': 12, 'held': [1]},
                'timing': {'solveMs': 1}, 'recorders': [{'kind': 'peak', 'n': 2}], 'log': ['engine'], 'onEngine': False,
                'page': {'outputs': []}}
        self.arrays = {'results/t.f64': struct.pack('<3d', 0, 1, 2), 'results/y.f64': bytes(range(48)),
                       'results/held.i32': struct.pack('<i', 1), 'results/mem.f64': struct.pack('<4d', 0, 1, 2, 3)}
        with zipfile.ZipFile(path, 'w') as z:
            z.writestr('engine-name.json', '{"name": "E"}', zipfile.ZIP_DEFLATED)
            z.writestr('results/meta.json', json.dumps(meta), zipfile.ZIP_DEFLATED)
            z.writestr('results/t.f64', self.arrays['results/t.f64'], zipfile.ZIP_DEFLATED)
            z.writestr('results/y.f64', self.arrays['results/y.f64'], zipfile.ZIP_STORED)
            z.writestr('results/held.i32', self.arrays['results/held.i32'], zipfile.ZIP_DEFLATED)
            z.writestr('results/mem.f64', self.arrays['results/mem.f64'], zipfile.ZIP_STORED)
        return path, meta

    def test_the_file_is_the_pages_with_the_runs_entries_as_the_engine_wrote_them(self):
        with tempfile.TemporaryDirectory() as d:
            engine, emeta = self.engine_zip(d)
            out = Path(d) / 'saved.zip'
            before = [('m.json', b'{"name": "M"}' * 50), ('lists.csv', b'a,b\n1,2\n')]
            after = [('results/sample/meta.json', b'{"iterations": 2}'), ('results/sample/series.f64', bytes(64))]
            size, raw = self.server.assemble_save(engine, out, self.META, before, after, when=1_800_000_000)
            self.assertEqual(size, out.stat().st_size)
            with zipfile.ZipFile(out) as z, zipfile.ZipFile(engine) as e:
                self.assertIsNone(z.testzip())
                self.assertEqual(z.namelist(), ['m.json', 'lists.csv', 'results/meta.json', 'results/t.f64', 'results/y.f64',
                                                 'results/held.i32', 'results/mem.f64', 'results/sample/meta.json',
                                                 'results/sample/series.f64'])
                for name, data in before + after:
                    self.assertEqual(z.read(name), data, name)
                # The run's own entries: the engine's bytes, compressed as the engine compressed them.
                for name, data in self.arrays.items():
                    self.assertEqual(z.read(name), data, name)
                    self.assertEqual((z.getinfo(name).compress_type, z.getinfo(name).compress_size, z.getinfo(name).CRC),
                                     (e.getinfo(name).compress_type, e.getinfo(name).compress_size, e.getinfo(name).CRC), name)
                # The meta: the page's fields in the page's order, the page's account of the save, the engine's
                # of the run, and no statistic of what was held, which has an entry of its own.
                meta = json.loads(z.read('results/meta.json'))
            self.assertEqual(list(meta), list(self.server.META_KEYS))
            for k in self.server.META_KEYS:
                want = self.META[k] if k in self.server.PAGE_META else emeta[k]
                self.assertEqual(meta[k], {'steps': 12} if k == 'stats' else want, k)
            meta_bytes = len(json.dumps(meta, indent=2, ensure_ascii=False).encode())
            self.assertEqual(raw, meta_bytes + sum(len(v) for v in self.arrays.values()) + sum(len(b) for _, b in after))

    def test_past_what_the_page_reader_inflates_an_entry_is_stored(self):
        with tempfile.TemporaryDirectory() as d:
            engine, _ = self.engine_zip(d)
            out = Path(d) / 'saved.zip'
            big = b'0' * 4000
            self.server.assemble_save(engine, out, self.META, [('m.json', big)], [('results/sample/x.f64', big)],
                                      allowance=6000)
            with zipfile.ZipFile(out) as z:
                self.assertEqual(z.getinfo('m.json').compress_type, zipfile.ZIP_DEFLATED)
                self.assertEqual(z.getinfo('results/sample/x.f64').compress_type, zipfile.ZIP_STORED)
                self.assertEqual(z.read('results/sample/x.f64'), big)

    def test_a_save_is_read_as_the_page_sends_it_and_what_is_wrong_with_one_refused(self):
        read = self.server.save_request
        body = _save_body(self.META, [('m.json', b'{}')], [('results/sample/meta.json', b'[]')])
        self.assertEqual(read(body), ('m.zip', self.META, [('m.json', b'{}')], [('results/sample/meta.json', b'[]')], None))
        for wrong, said in [
            (b'', 'header'),
            (struct.pack('<I', 3) + b'{x}', 'not JSON'),
            (_save_body({'model': 'm.json'}), 'what the page writes of the run'),
            (_save_body(self.META, [('results/y.f64', b'')]), "the run's own"),
            (_save_body(self.META, [('results/meta.json', b'')]), "the run's own"),
            (_save_body(self.META, [('../x', b'')]), 'a path inside the file'),
            (_save_body(self.META, [('m.json', b'ab')])[:-1], 'not as long'),
            (_save_body(self.META, [('m.json', b'ab')]) + b'!', 'more than its entries'),
        ]:
            with self.assertRaises(ValueError) as caught:
                read(wrong)
            self.assertIn(said, str(caught.exception))

    def sample_zip(self, folder, deflated):
        """An engine's archive of a sample it holds: its own model and every entry of the sample, the
        series -- which deflate makes smaller -- deflated or stored."""
        path = Path(folder) / ('sample-deflated.zip' if deflated else 'sample.zip')
        self.series = struct.pack('<16d', *[float(k % 4) for k in range(16)])
        with zipfile.ZipFile(path, 'w') as z:
            z.writestr('engine-name.json', '{"name": "E"}', zipfile.ZIP_DEFLATED)
            z.writestr('results/sample/meta.json', '{"engine": true}', zipfile.ZIP_DEFLATED)
            z.writestr('results/sample/t.f64', struct.pack('<2d', 0, 1), zipfile.ZIP_DEFLATED)
            z.writestr('results/sample/series.f64', self.series, zipfile.ZIP_DEFLATED if deflated else zipfile.ZIP_STORED)
            z.writestr('results/sample/draws.f64', struct.pack('<2d', 0.5, 0.25), zipfile.ZIP_STORED)
            z.writestr('results/sample/ran.u8', b'\x01\x01', zipfile.ZIP_STORED)
        return path

    # A sample's entries as the page sends them where an engine holds the sample: its own, and the series
    # for serve.py to take from the engine (`fromSample`), the bytes they come to.
    PAGE_SAMPLE = [('results/sample/meta.json', b'{"iterations": 2, "page": true}'),
                   ('results/sample/t.f64', struct.pack('<2d', 0, 1)), ('results/sample/series.f64', None, 128),
                   ('results/sample/draws.f64', struct.pack('<2d', 0.5, 0.25)), ('results/sample/ran.u8', b'\x01\x01')]

    def test_a_sample_an_engine_holds_has_its_series_from_the_engines_archive_of_it(self):
        file, meta, before, after, sample = self.server.save_request(
            _save_body(self.META, [('m.json', b'{}')], self.PAGE_SAMPLE, sample='0a1b'))
        self.assertEqual(sample, {'run': '0a1b', 'name': 'results/sample/series.f64', 'size': 128})
        self.assertEqual([(n, None if d is None else bytes(d)) for n, d in after], [e[:2] for e in self.PAGE_SAMPLE])
        with tempfile.TemporaryDirectory() as d:
            engine, _ = self.engine_zip(d)
            out = Path(d) / 'saved.zip'
            for deflated in (False, True):
                held = self.sample_zip(d, deflated)
                size, raw = self.server.assemble_save(engine, out, self.META, before, after, sample=(held, 128))
                self.assertEqual(size, out.stat().st_size)
                with zipfile.ZipFile(out) as z, zipfile.ZipFile(held) as h:
                    self.assertIsNone(z.testzip())
                    # The page's entries in the page's order, and the series where the page would write them.
                    self.assertEqual(z.namelist()[-5:], [e[0] for e in self.PAGE_SAMPLE])
                    for e in self.PAGE_SAMPLE:
                        self.assertEqual(z.read(e[0]), self.series if e[1] is None else e[1], e[0])
                    # The series as they lie in the engine's archive, compressed or not.
                    got, was = z.getinfo('results/sample/series.f64'), h.getinfo('results/sample/series.f64')
                    self.assertEqual((got.compress_type, got.compress_size, got.CRC), (was.compress_type, was.compress_size, was.CRC))
                    self.assertEqual(raw, sum(i.file_size for i in z.infolist() if i.filename.startswith('results/')))
            # Deflated by the engine, but past what the page's reader inflates of this file with the run's: stored,
            # as the page's own writer stores it.
            held = self.sample_zip(d, True)
            self.server.assemble_save(engine, out, self.META, before, after, sample=(held, 128), allowance=150)
            with zipfile.ZipFile(out) as z:
                self.assertIsNone(z.testzip())
                self.assertEqual(z.getinfo('results/sample/series.f64').compress_type, zipfile.ZIP_STORED)
                self.assertEqual(z.read('results/sample/series.f64'), self.series)
            # Not the sample the page has; and one whose deflated series are damaged, found as they are inflated.
            with self.assertRaises(ValueError) as caught:
                self.server.assemble_save(engine, out, self.META, before, after, sample=(held, 120))
            self.assertIn('is not the one the page has', str(caught.exception))
            data = bytearray(held.read_bytes())
            with zipfile.ZipFile(held) as h:
                info = h.getinfo('results/sample/series.f64')
            n, m = struct.unpack('<HH', data[info.header_offset + 26:info.header_offset + 30])
            at = info.header_offset + 30 + n + m
            data[at:at + info.compress_size] = bytes(info.compress_size)
            held.write_bytes(bytes(data))
            with self.assertRaises(ValueError) as caught:
                self.server.assemble_save(engine, out, self.META, before, after, sample=(held, 128), allowance=150)
            self.assertIn("'results/sample/series.f64' in the engine's archive", str(caught.exception))

    def test_a_save_takes_a_samples_series_from_the_sample_it_names_and_nothing_else(self):
        read = self.server.save_request

        def framed(entries, sample='0a'):
            header = json.dumps({'meta': self.META, 'sample': sample, 'entries': entries}).encode()
            return struct.pack('<I', len(header)) + header

        series = {'name': 'results/sample/series.f64', 'size': 0, 'after': True, 'fromSample': 8}
        for wrong, said in [
            (_save_body(self.META, after=[('results/sample/series.f64', None, 8)]), 'cannot come from a sample'),
            (_save_body(self.META, after=[('results/sample/meta.json', b'{}')], sample='0a'), 'takes nothing from it'),
            (_save_body(self.META, after=[('results/sample/series.f64', None, 8)] * 2, sample='0a'), 'cannot come from a sample'),
            (_save_body(self.META, after=[('results/sample/draws.f64', None, 8)], sample='0a'), 'cannot come from a sample'),
            (_save_body(self.META, after=[('results/sample/series.f64', None, 8)], sample='../0a'), 'the id it is held under'),
            (framed([{**series, 'fromSample': -1}]), 'none of its bytes here'),
            (framed([{**series, 'fromSample': True}]), 'none of its bytes here'),
            (framed([{**series, 'size': 8}]), 'none of its bytes here'),
            (framed([{**series, 'after': False}]), 'none of its bytes here'),
        ]:
            with self.assertRaises(ValueError) as caught:
                read(wrong)
            self.assertIn(said, str(caught.exception))

    def test_what_it_takes_and_writes_is_what_the_page_sends_and_reads(self):
        # The page's reader's allowance, and a save as large as the sample the page saves with a run.
        self.assertEqual(self.server.INFLATE_ALLOWANCE, _js_number('src/io/inflate.js', 'MAX_INFLATED'))
        self.assertGreaterEqual(self.server.MOST_SAVE_BODY - self.server.MOST_BODY,
                                _js_number('src/io/dataset.js', 'MOST_SAMPLE_BYTES'))

    def test_a_file_put_together_is_kept_for_one_fetch_or_until_nobody_wants_it(self):
        server = self.server
        was = server.SWEEP_EVERY, server.SAVE_KEPT_FOR
        server.SWEEP_EVERY, server.SAVE_KEPT_FOR = 0.05, 1.0
        self.addCleanup(lambda: (setattr(server, 'SWEEP_EVERY', was[0]), setattr(server, 'SAVE_KEPT_FOR', was[1])))
        with tempfile.TemporaryDirectory() as d:
            engines = server.Engines({}, 'python', tempfile.mkdtemp(dir=d))
            try:
                kept = []
                for k in range(3):
                    p = Path(d) / f'f{k}'
                    p.write_bytes(b'x')
                    kept.append((engines.keep_save(str(p), 'm.zip'), p))
                (t0, p0), (t1, p1), (t2, p2) = kept
                self.assertEqual(len(t0), 32)
                self.assertEqual(engines.take_save(t0)['path'], str(p0))
                self.assertIsNone(engines.take_save(t0))
                engines.drop_save(t1)
                self.assertFalse(p1.exists())
                t = time.time()
                while p2.exists() and time.time() - t < 10:
                    time.sleep(0.05)
                self.assertFalse(p2.exists())
                self.assertIsNone(engines.take_save(t2))
            finally:
                engines.close()


class HandedOver(unittest.TestCase):
    """A results file a page hands over for an engine to open: written to disk as it arrives, kept for
    the page that handed it over, let go of when that page says so, when it goes, or when nothing has
    asked for it for a while -- but not while a job that opens it waits -- and opened by `open` jobs held
    in the page's run and sample slots."""

    @classmethod
    def setUpClass(cls):
        import importlib.util
        spec = importlib.util.spec_from_file_location('kompartment_serve_files', APP / 'serve.py')
        cls.server = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.server)

    def test_an_open_job_is_held_in_the_slot_of_what_it_opens(self):
        Job = self.server.Job
        run = Job('open', 'python', 'pg', '{}', {'keep': True, 'part': 'run', 'file': 'f'}, None)
        sample = Job('open', 'python', 'pg', '{}', {'keep': True, 'part': 'sample', 'file': 'f'}, None)
        self.assertEqual([(run.keep, run.slot), (sample.keep, sample.slot)], [(True, 'run'), (True, 'sample')])
        # Opened beside the page's own run (Open a run...): kept beside it, the run and its sample alike.
        beside = [Job('open', 'python', 'pg', '{}', {'keep': True, 'part': part, 'file': 'f', 'beside': True}, None)
                  for part in ('run', 'sample')]
        self.assertEqual([(j.keep, j.slot) for j in beside], [(True, 'kept'), (True, 'kept')])
        # What the page's writer and serve.py's write at most: no ZIP64.
        self.assertEqual(self.server.MOST_FILE_BODY, 4 * 2 ** 30)

    def test_a_run_opened_beside_is_held_beside_the_run_on_show_and_replaces_none(self):
        server = self.server
        told = []

        class Stand:
            """An engine that says what it is told."""
            name = 'stand'

            def tell(self, op, generation, **fields):
                told.append((op, fields.get('run')))

            def info(self):
                return {}

            def stop(self):
                pass

        with tempfile.TemporaryDirectory() as d:
            engines = server.Engines({'stand': Stand()}, 'stand', tempfile.mkdtemp(dir=d))
            try:
                self.assertIn('beside', engines.info()['opens'])

                def taken(kind, options):
                    job = server.Job(kind, 'stand', 'pg', '{}', {'keep': True, **options}, os.path.join(d, archive_name()))
                    Path(job.out).write_bytes(b'archive')
                    job.state, job.generation = 'done', 1
                    with engines.lock:
                        engines.jobs[job.id] = job
                    engines.take(job)
                    return job.id

                def archive_name():
                    return f'{len(os.listdir(d))}-{time.time_ns()}.zip'
                shown = taken('run', {})
                sample = taken('probabilistic', {'iterations': 2})
                a = taken('open', {'part': 'run', 'file': 'f', 'beside': True})
                b = taken('open', {'part': 'run', 'file': 'f', 'beside': True})
                c = taken('open', {'part': 'sample', 'file': 'f', 'beside': True})
                held = {k: (r['client'], r['slot']) for k, r in engines.kept.items()}
                self.assertEqual(held, {shown: ('pg', 'run'), sample: ('pg', 'sample'), a: ('pg#kept', 'kept'),
                                        b: ('pg#kept', 'kept'), c: ('pg#kept', 'kept')})
                self.assertEqual(told, [])
                # The page's next run replaces the run on show, and nothing opened beside it.
                after = taken('run', {})
                self.assertEqual(told, [('forget', shown)])
                self.assertTrue({after, a, b, c} <= set(engines.kept))
                # Let go of with the page.
                engines.let_go_of_client('pg')
                self.assertEqual(engines.kept, {})
                self.assertEqual(sorted(told), sorted([('forget', k) for k in (shown, after, sample, a, b, c)]))
            finally:
                engines.close()

    def test_a_file_handed_over_is_kept_for_its_page_until_it_is_let_go_of(self):
        server = self.server
        was = server.SWEEP_EVERY, server.FILE_KEPT_FOR
        server.SWEEP_EVERY, server.FILE_KEPT_FOR = 0.05, 1.0
        self.addCleanup(lambda: (setattr(server, 'SWEEP_EVERY', was[0]), setattr(server, 'FILE_KEPT_FOR', was[1])))
        with tempfile.TemporaryDirectory() as d:
            folder = tempfile.mkdtemp(dir=d)
            engines = server.Engines({}, 'python', folder)
            try:
                # Written as it arrives, a piece at a time, under an id of its own; the page's, not another's.
                body = bytes(range(256)) * 9000
                f1 = engines.put_file('pg', io.BytesIO(body), len(body))
                self.assertEqual(len(f1), 32)
                p1 = engines.file_for(f1, 'pg')
                self.assertEqual(Path(p1).read_bytes(), body)
                self.assertIsNone(engines.file_for(f1, 'other'))
                self.assertIsNone(engines.file_for('0' * 32, 'pg'))
                # One that stops short is refused, and leaves nothing behind.
                with self.assertRaises(ValueError) as caught:
                    engines.put_file('pg', io.BytesIO(body[:1000]), len(body))
                self.assertIn('stopped after 1,000 of its', str(caught.exception))
                self.assertEqual(os.listdir(folder), [Path(p1).name])
                # Let go of when the page says so, and when it goes.
                self.assertTrue(engines.drop_file(f1))
                self.assertFalse(Path(p1).exists())
                self.assertFalse(engines.drop_file(f1))
                f2 = engines.put_file('pg', io.BytesIO(b'abc'), 3)
                p2 = engines.file_for(f2, 'pg')
                engines.let_go_of_client('pg')
                self.assertFalse(Path(p2).exists())
                # And when nothing has asked for it for a while -- unless a job that opens it waits.
                f3 = engines.put_file('pg', io.BytesIO(b'abc'), 3)
                p3 = engines.file_for(f3, 'pg')
                f4 = engines.put_file('pg', io.BytesIO(b'abc'), 3)
                p4 = engines.file_for(f4, 'pg')
                waiting = server.Job('open', 'python', 'pg', '{}', {'keep': True, 'part': 'run', 'file': f4}, None)
                with engines.lock:
                    engines.jobs[waiting.id] = waiting
                t = time.time()
                while Path(p3).exists() and time.time() - t < 10:
                    time.sleep(0.05)
                self.assertFalse(Path(p3).exists())
                self.assertIsNone(engines.file_for(f3, 'pg'))
                time.sleep(0.3)
                self.assertTrue(Path(p4).exists())
            finally:
                engines.close()

    def _serving(self, folder):
        """The server itself on a port of its own, with no engine: its address. Shut down with the test."""
        server = self.server
        engines = server.Engines({}, 'python', folder)
        was = {n: getattr(server, n) for n in ('ENGINES', 'TOKEN', 'PORT', 'MOST_FILE_BODY', 'MOST_BODY', 'UNHEARD_FOR',
                                                'ASKED_EVERY')}
        web = server.Server(('127.0.0.1', 0), server.NoCacheHandler)
        server.ENGINES, server.TOKEN, server.PORT = engines, 'its-token', web.server_address[1]
        threading.Thread(target=web.serve_forever, kwargs={'poll_interval': 0.02}, daemon=True).start()

        def shut():
            web.shutdown()
            web.server_close()
            engines.close()
            for name, value in was.items():
                setattr(server, name, value)
        self.addCleanup(shut)
        return web.server_address

    @staticmethod
    def _sent(connection, path, body, token='its-token'):
        """What is answered to one who sends all of it and only then listens, as a browser does."""
        connection.request('POST', path, body=body, headers={'X-Kompartment-Token': token})
        r = connection.getresponse()
        return r.status, json.loads(r.read())

    def test_what_is_refused_is_answered_to_one_who_is_still_sending(self):
        # A connection that closes under a browser that is sending is, to it, a server that cannot be reached, and
        # what the server said is lost: that there is no room for the file, on which the page reads it itself.
        import http.client
        server = self.server
        large = bytes(24 << 20)  # far more than the connection holds on its way
        with tempfile.TemporaryDirectory() as d:
            address = self._serving(tempfile.mkdtemp(dir=d))

            def answer(path, body=large, **more):
                c = http.client.HTTPConnection(*address, timeout=60)
                try:
                    return self._sent(c, path, body, **more)
                finally:
                    c.close()
            code, said = answer('/engine/files?client=')
            self.assertEqual((code, said['error']), (400, 'say which page hands the file over (?client=)'))
            code, said = answer('/engine/files?client=pg', token='another')
            self.assertEqual((code, said['error']), (403, server.NO_TOKEN))
            # Larger than it takes, a file and a model.
            server.MOST_FILE_BODY = server.MOST_BODY = 8 << 20
            code, said = answer('/engine/files?client=pg')
            self.assertEqual(code, 413)
            self.assertIn('larger than this server takes', said['error'])
            self.assertEqual(answer('/engine/jobs'), (413, {'error': 'the model is larger than this server takes'}))
            server.MOST_FILE_BODY = 64 << 20
            # No room for it: nothing can be written where the files lie.
            kept, server.ENGINES.folder = server.ENGINES.folder, os.path.join(d, 'nowhere')
            code, said = answer('/engine/files?client=pg')
            self.assertEqual(code, 507)
            self.assertIn('this machine could not keep the file for the engine', said['error'])
            server.ENGINES.folder = kept
            # And one that is taken, as ever.
            code, said = answer('/engine/files?client=pg')
            self.assertEqual((code, said['size']), (200, len(large)))

    def test_a_connection_goes_on_after_a_little_was_refused_and_one_gone_silent_is_left(self):
        import http.client
        server = self.server
        with tempfile.TemporaryDirectory() as d:
            address = self._serving(tempfile.mkdtemp(dir=d))
            c = http.client.HTTPConnection(*address, timeout=60)
            self.addCleanup(c.close)
            for _ in range(2):
                self.assertEqual(self._sent(c, '/engine/files?client=', b'a file')[0], 400)
                sock = c.sock
                self.assertIsNotNone(sock)
                self.assertEqual(self._sent(c, '/engine/files?client=pg', b'a file')[0], 200)
                self.assertIs(c.sock, sock)
            # One that says it sends a lot, sends a little and then nothing: answered, and left before long.
            server.UNHEARD_FOR = 0.2
            with socket.create_connection(address, timeout=60) as s:
                s.sendall(f'POST /engine/files?client= HTTP/1.1\r\nHost: 127.0.0.1:{address[1]}\r\n'
                          f'X-Kompartment-Token: its-token\r\nContent-Length: {64 << 20}\r\n\r\n'.encode() + bytes(4096))
                heard = b''
                while True:
                    more = s.recv(65536)
                    if not more:
                        break
                    heard += more
            self.assertTrue(heard.startswith(b'HTTP/1.1 400 '), heard[:200])
            self.assertIn(b'Connection: close', heard)

    def test_a_page_that_goes_while_it_sends_is_left_and_one_that_is_only_silent_is_waited_for(self):
        import contextlib
        import http.client
        server = self.server
        part = bytes(1 << 20)

        def gone(sock):
            # As a browser's tab goes: what was on its way is thrown away on both sides.
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack('ii', 1, 0))
            sock.close()
        with tempfile.TemporaryDirectory() as d:
            folder = tempfile.mkdtemp(dir=d)
            address = self._serving(folder)
            server.ASKED_EVERY = 1

            def handing_over(size):
                c = http.client.HTTPConnection(*address, timeout=60)
                self.addCleanup(c.close)
                c.putrequest('POST', '/engine/files?client=pg')
                c.putheader('X-Kompartment-Token', 'its-token')
                c.putheader('Content-Length', str(size))
                c.endheaders(part)
                return c
            told = io.StringIO()
            with contextlib.redirect_stderr(told):
                silent = handing_over(2 * len(part))
                since = time.time()
                # Twenty at once: the word that a page has gone is lost with what it sent only now and then.
                going = [handing_over(64 * len(part)) for _ in range(20)]
                until = time.time() + 30
                while len(os.listdir(folder)) < 21 and time.time() < until:
                    time.sleep(0.01)
                self.assertEqual(len(os.listdir(folder)), 21)
                for c in going:
                    c.send(3 * part)
                    gone(c.sock)
                while len(os.listdir(folder)) > 1 and time.time() < until:
                    time.sleep(0.01)
                self.assertEqual(len(os.listdir(folder)), 1)
                # And some that go before the server has turned to them.
                for _ in range(20):
                    gone(socket.create_connection(address, timeout=60))
                # One that has been silent for longer than an end that does not answer is asked, and is there.
                time.sleep(max(0.0, since + 5 - time.time()))
                silent.send(part)
                r = silent.getresponse()
                self.assertEqual((r.status, json.loads(r.read())['size']), (200, 2 * len(part)))
                # The server answers the next as before.
                c = http.client.HTTPConnection(*address, timeout=60)
                self.addCleanup(c.close)
                self.assertEqual(self._sent(c, '/engine/files?client=pg', b'a file')[0], 200)
            # A page that goes is nothing to tell of in the terminal.
            self.assertNotIn('Traceback', told.getvalue())


class Watched(unittest.TestCase):
    """serve.py stops a job only when its page has gone: one nobody asks after goes on while its
    page says it is there -- a page's worker cannot ask while it works on something else --,
    one nothing at all is heard of is stopped, a page that goes stops its jobs at once, and a
    job stopped says why, for the page to tell a Stop of its own from one it did not ask for."""

    def test_a_job_is_stopped_only_when_its_page_has_gone_and_says_why(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location('kompartment_serve_watched', APP / 'serve.py')
        server = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(server)
        # Seconds rather than minutes.
        server.UNWATCHED = 0.8
        server.SWEEP_EVERY = 0.1
        with tempfile.TemporaryDirectory() as d:
            fake = Path(d) / 'fake_engine.py'
            fake.write_text(FAKE_ENGINE)
            engine = server.Engine('fake', [sys.executable, str(fake)], dict(os.environ))
            engines = server.Engines({'fake': engine}, 'fake', tempfile.mkdtemp(dir=d))
            try:
                def settle(jobs, alive=None, timeout=30.0):
                    t0 = time.time()
                    while any(j.state in ('queued', 'running') for j in jobs) and time.time() - t0 < timeout:
                        if alive:
                            engines.alive(alive)
                        time.sleep(0.05)

                # Asked after by nobody for more than twice as long as the server waits, while the
                # page says it is there: its job and its scenario's beside it carry on to the end.
                busy = engines.submit('run', 'fake', 'busy', '{}', {'takes': 2.0, 'stops': True})
                beside = engines.submit('run', 'fake', 'busy#Scenario 2', '{}', {'takes': 2.0, 'stops': True})
                settle([busy, beside], alive='busy')
                self.assertEqual([(j.state, j.why) for j in (busy, beside)], [('done', None)] * 2)
                # Nothing heard of at all: stopped, saying why, and stopped as asked rather than
                # by ending the engine.
                started = time.time()
                quiet = engines.submit('run', 'fake', 'quiet', '{}', {'takes': 10, 'stops': True})
                settle([quiet])
                self.assertEqual((quiet.state, quiet.status()['why'], engine.restarts), ('cancelled', 'unwatched', 0))
                self.assertLess(time.time() - started, 5)
                # A page that goes stops what it asked for; another page's carries on.
                mine = engines.submit('run', 'fake', 'leaving', '{}', {'takes': 10, 'stops': True})
                theirs = engines.submit('run', 'fake', 'staying', '{}', {'takes': 1.0, 'stops': True})
                time.sleep(0.3)
                self.assertEqual(engines.let_go_of_client('leaving'), (0, 1))
                settle([mine, theirs], alive='staying')
                self.assertEqual([(j.state, j.why) for j in (mine, theirs)], [('cancelled', 'gone'), ('done', None)])
                # A newer one of its kind from the same page replaces it; one its page stops says so.
                older = engines.submit('run', 'fake', 'twice', '{}', {'takes': 10, 'stops': True})
                time.sleep(0.2)
                newer = engines.submit('run', 'fake', 'twice', '{}', {'takes': 10, 'stops': True})
                time.sleep(0.2)
                engines.cancel(newer)
                settle([older, newer], alive='twice')
                self.assertEqual([(j.state, j.why) for j in (older, newer)], [('cancelled', 'replaced'), ('cancelled', 'asked')])
                self.assertEqual(engine.restarts, 0)
            finally:
                engines.close()


def _free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


class Server(unittest.TestCase):
    """serve.py: the page with its token, the refusals, and a run on the Python engine."""

    @classmethod
    def setUpClass(cls):
        cls.port = _free_port()
        # No C++ engine: serve.py would build the user's own again, unasked, whenever its source is newer.
        cls.proc = subprocess.Popen([sys.executable, str(APP / 'serve.py'), str(cls.port), '--engine', 'python',
                                     '--no-julia', '--no-cpp'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        cls.base = f'http://127.0.0.1:{cls.port}'
        page = None
        for _ in range(200):
            try:
                page = urllib.request.urlopen(f'{cls.base}/').read().decode()
                break
            except OSError:
                time.sleep(0.1)
        cls.token = re.search(r'<meta name="kompartment-engines" content="([^"]+)">', page or '').group(1)

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        cls.proc.wait(timeout=10)

    def call(self, path, body=None, **headers):
        req = urllib.request.Request(f'{self.base}{path}', data=None if body is None else json.dumps(body).encode(),
                                     headers={'Content-Type': 'application/json', **headers})
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()

    def test_only_the_page_it_served_is_answered(self):
        ok = {'X-Kompartment-Token': self.token}
        self.assertEqual(self.call('/engine/info')[0], 403)
        self.assertEqual(self.call('/engine/info', **{'X-Kompartment-Token': 'not it'})[0], 403)
        # Another page in the same browser, and a name pointed at this machine.
        self.assertEqual(self.call('/engine/info', **ok, Origin='http://elsewhere.example')[0], 403)
        self.assertEqual(self.call('/engine/info', **ok, Host=f'elsewhere.example:{self.port}')[0], 403)
        code, body = self.call('/engine/info', **ok)
        info = json.loads(body)
        self.assertEqual(code, 200)
        self.assertEqual(info['default'], 'python')
        self.assertTrue(info['explicit'])
        self.assertTrue(info['engines']['python']['available'])
        self.assertEqual(info['engines']['julia']['why'], 'is switched off (--no-julia)')

    def test_a_name_that_is_not_this_machines_gets_no_file_either(self):
        # A page elsewhere can point a name of its own at 127.0.0.1 and read what is answered as its own: the
        # page with the engines' token, a folder's list, any file in it. The port may be another, a tunnel's.
        import http.client

        def said(method, path, host):
            c = http.client.HTTPConnection('127.0.0.1', self.port, timeout=30)
            c.putrequest(method, path, skip_host=True)
            if host is not None:
                c.putheader('Host', host)
            c.endheaders()
            r = c.getresponse()
            body = r.read().decode()
            c.close()
            return r.status, body

        for path in ('/', '/index.html', '/examples/', '/examples/biosphere.json', '/serve.py', '/engine/info'):
            for host in (f'elsewhere.example:{self.port}', 'elsewhere.example', f'localhost.elsewhere.example:{self.port}', '', None):
                code, body = said('GET', path, host)
                self.assertEqual(code, 403, (path, host))
                self.assertNotIn(self.token, body)
                self.assertIn('only to its own name', body)
                self.assertEqual(said('HEAD', path, host), (403, ''), (path, host))
        for host in (f'127.0.0.1:{self.port}', f'localhost:{self.port}', f'LOCALHOST:{self.port}', 'localhost:9000', '127.0.0.1'):
            self.assertEqual(said('GET', '/examples/biosphere.json', host)[0], 200, host)
            self.assertEqual(said('HEAD', '/', host)[0], 200, host)

    def test_a_page_from_before_this_start_is_told_so_and_its_connection_goes_on(self):
        # Each start has a token of its own. A page served before it is refused for that, and is told so in
        # a header, by which it reads the new one out of the page (src/sim/engineserver.js); one refused for
        # anything else is not. And what it sent is read, or is not on a connection used again: left there it
        # would be taken for the next request.
        import http.client
        right, wrong = {'X-Kompartment-Token': self.token}, {'X-Kompartment-Token': 'of a server that is gone'}

        def said(c, method, path, body=None, headers=None):
            c.request(method, path, body=body, headers=headers or {})
            r = c.getresponse()
            return r.status, r.getheader('X-Kompartment-Refused'), r.getheader('Connection'), json.loads(r.read())

        c = http.client.HTTPConnection('127.0.0.1', self.port, timeout=30)
        self.assertEqual(said(c, 'GET', '/engine/info', headers=wrong)[:3], (403, 'token', None))
        self.assertEqual(said(c, 'GET', '/engine/info')[:3], (403, 'token', None))
        code, why, _, body = said(c, 'GET', '/engine/info', headers={**right, 'Origin': 'http://elsewhere.example'})
        self.assertEqual((code, why), (403, None), body)
        # Something sent with it, and the next request on the same connection.
        same = c.sock
        self.assertEqual(said(c, 'POST', '/engine/jobs', body=b'{"kind": "run"}' * 40000, headers=wrong)[:3], (403, 'token', None))
        self.assertIs(c.sock, same)
        self.assertEqual(said(c, 'GET', '/engine/info', headers=right)[0], 200)
        self.assertIs(c.sock, same)
        c.close()
        # More than is read of what is turned away: the answer comes, and says that the connection ends with it.
        large = b'x' * (3 * 1024 * 1024)
        with socket.create_connection(('127.0.0.1', self.port), timeout=30) as s:
            s.sendall((f'POST /engine/files HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nX-Kompartment-Token: gone\r\n'
                       f'Content-Length: {len(large)}\r\n\r\n').encode() + large[:1024 * 1024])
            answer = b''
            while b'\r\n\r\n' not in answer:
                got = s.recv(65536)
                if not got:
                    break
                answer += got
        head = answer.split(b'\r\n\r\n')[0].decode()
        self.assertIn(' 403 ', head.splitlines()[0])
        self.assertIn('X-Kompartment-Refused: token', head)
        self.assertIn('Connection: close', head)

    def test_a_run_comes_back_as_an_archive(self):
        ok = {'X-Kompartment-Token': self.token}
        model = json.loads((EXAMPLES / 'four-compartment.json').read_text())
        code, body = self.call('/engine/jobs', {'kind': 'run', 'engine': 'python', 'client': 't', 'model': model}, **ok)
        self.assertEqual(code, 202, body)
        job = json.loads(body)['id']
        for _ in range(PATIENCE):
            state = json.loads(self.call(f'/engine/jobs/{job}', **ok)[1])
            if state['state'] not in ('queued', 'running'):
                break
            time.sleep(0.1)
        self.assertEqual(state['state'], 'done', state)
        code, data = self.call(f'/engine/jobs/{job}/archive', **ok)
        self.assertEqual(code, 200)
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            self.assertIn('results/meta.json', z.namelist())
        # Handed over once, then let go of.
        self.assertEqual(self.call(f'/engine/jobs/{job}/archive', **ok)[0], 404)
        # A kind the engines do not run, refused before anything is started.
        self.assertEqual(self.call('/engine/jobs', {'kind': 'draw', 'engine': 'python', 'model': model}, **ok)[0], 400)

    def test_a_sample_says_how_far_along_the_realisations_being_solved_are(self):
        # As the page polls a job: while a sample's realisations are solved its status says how many are in
        # (`done` of `total`) and how far along the ones being solved are between them (`part`, in
        # realisations), which moves the page's bar while a realisation of minutes is solved.
        ok = {'X-Kompartment-Token': self.token}
        model = json.loads((EXAMPLES / 'farfield.json').read_text())
        model['simulation'] = {**model['simulation'], 'spacing': 'log'}
        model['simulation'].pop('output_times', None)
        next(p for p in model['parameters'] if p['name'] == 'leach_rate')['pdf'] = {
            'kind': 'unif', 'params': {'min': 5e-5, 'max': 2e-4}}
        code, body = self.call('/engine/jobs', {'kind': 'probabilistic', 'engine': 'python', 'client': 'p', 'model': model,
                                                'options': {'iterations': 3, 'seed': 2, 'blocks': ['Rock']}}, **ok)
        self.assertEqual(code, 202, body)
        job = json.loads(body)['id']
        seen = []
        for _ in range(6000):
            state = json.loads(self.call(f'/engine/jobs/{job}', **ok)[1])
            if 'part' in state:
                seen.append((state['done'], state['total'], state['part']))
            if state['state'] not in ('queued', 'running'):
                break
            time.sleep(0.02)
        self.assertEqual(state['state'], 'done', state)
        self.assertTrue(any(0 < part <= 1 and total == 3 and 0 <= done < 3 for done, total, part in seen), seen[:5])

    def finished(self, model, client, kind='run', **options):
        """A run kept by its engine for this client: its job id and the archive it sent."""
        ok = {'X-Kompartment-Token': self.token}
        code, body = self.call('/engine/jobs', {'kind': kind, 'engine': 'python', 'client': client, 'model': model,
                                                'options': {'keep': True, **options}}, **ok)
        self.assertEqual(code, 202, body)
        job = json.loads(body)['id']
        for _ in range(PATIENCE):
            state = json.loads(self.call(f'/engine/jobs/{job}', **ok)[1])
            if state['state'] not in ('queued', 'running'):
                break
            time.sleep(0.1)
        self.assertEqual(state['state'], 'done', state)
        code, data = self.call(f'/engine/jobs/{job}/archive', **ok)
        self.assertEqual(code, 200)
        return job, data

    def test_a_run_an_engine_holds_is_saved_straight_from_it(self):
        # Put together where the run is held, its run's entries the engine's archive's, fetched once by a
        # download that carries no token -- and only under this server's own name.
        ok = {'X-Kompartment-Token': self.token}
        four = json.loads((EXAMPLES / 'four-compartment.json').read_text())
        job, _ = self.finished(four, 'saver')
        meta = {'model': 'four.json', 'name': four.get('name', ''), 'stamp': '2026-12-12T10:00:00.000Z', 'timing': None,
                'log': ['line']}
        model = json.dumps(four).encode()

        def post(path, body):
            req = urllib.request.Request(f'{self.base}{path}', data=body, headers={'Content-Type': 'application/octet-stream', **ok})
            try:
                with urllib.request.urlopen(req) as r:
                    return r.status, json.loads(r.read())
            except urllib.error.HTTPError as e:
                return e.code, json.loads(e.read())

        code, said = post(f'/engine/runs/{job}/save', _save_body(meta, [('four.json', model)], file='four-results.zip'))
        self.assertEqual(code, 200, said)
        self.assertEqual(self.call(f'/engine/saves/{said["ticket"]}', Host=f'elsewhere.example:{self.port}')[0], 403)
        # Under the name the page gives it, which a browser takes over the one its download link suggests.
        with urllib.request.urlopen(f'{self.base}/engine/saves/{said["ticket"]}') as r:
            code, data, named = r.status, r.read(), r.headers['Content-Disposition']
        self.assertEqual((code, len(data), named), (200, said['bytes'], 'attachment; filename="four-results.zip"'))
        self.assertEqual(self.call(f'/engine/saves/{said["ticket"]}')[0], 404)
        code, archive = self.call(f'/engine/runs/{job}/archive', **ok)
        self.assertEqual(code, 200)
        with zipfile.ZipFile(io.BytesIO(data)) as z, zipfile.ZipFile(io.BytesIO(archive)) as a:
            self.assertEqual(z.read('four.json'), model)
            run = [n for n in a.namelist() if n.startswith('results/') and n != 'results/meta.json']
            self.assertTrue(run and all(z.read(n) == a.read(n) for n in run), run)
            saved, engine = json.loads(z.read('results/meta.json')), json.loads(a.read('results/meta.json'))
        self.assertEqual((saved['model'], saved['stamp'], saved['log']), ('four.json', meta['stamp'], ['line']))
        self.assertEqual((saved['signature'], saved['times'], saved['states']),
                         (engine['signature'], engine['times'], engine['states']))
        # Nobody wanted it after all; and a run no engine holds.
        code, said = post(f'/engine/runs/{job}/save', _save_body(meta, [('four.json', model)]))
        self.assertEqual(self.call(f'/engine/saves/{said["ticket"]}/forget', {}, **ok)[0], 200)
        self.assertEqual(self.call(f'/engine/saves/{said["ticket"]}')[0], 404)
        code, said = post('/engine/runs/0123456789abcdef/save', _save_body(meta, [('four.json', model)]))
        self.assertEqual(code, 404)
        self.assertIn('No engine holds that run', said['error'])
        code, said = post(f'/engine/runs/{job}/save', b'nonsense')
        self.assertEqual(code, 400)
        # Larger than a save may be, or a model: refused before a byte of it is read, each saying which.
        import http.client
        for path, most, said in [(f'/engine/runs/{job}/save', 1536 * 1024 * 1024, 'the file to save'),
                                 ('/engine/jobs', 512 * 1024 * 1024, 'the model')]:
            c = http.client.HTTPConnection('127.0.0.1', self.port, timeout=30)
            try:
                c.putrequest('POST', path)
                c.putheader('X-Kompartment-Token', self.token)
                c.putheader('Content-Length', str(most + 1))
                c.endheaders()
                r = c.getresponse()
                self.assertEqual(r.status, 413)
                self.assertIn(said, json.loads(r.read())['error'])
            finally:
                c.close()

    def test_a_sample_an_engine_holds_is_saved_with_the_run_from_where_it_is_held(self):
        # The server says it takes a sample's series from the engine that holds it, and it does: the series in
        # the file are those of the engine's own archive of the sample, the page's other entries as it sent them.
        ok = {'X-Kompartment-Token': self.token}
        self.assertEqual(json.loads(self.call('/engine/info', **ok)[1])['saves'], ['run', 'sample'])
        four = json.loads((EXAMPLES / 'four-compartment.json').read_text())
        bio = json.loads((EXAMPLES / 'biosphere.json').read_text())
        run, _ = self.finished(four, 'sampler')
        held, light = self.finished(bio, 'sampler', kind='probabilistic', iterations=4, seed=2)
        with zipfile.ZipFile(io.BytesIO(light)) as z:
            meta = json.loads(z.read('results/sample/meta.json'))
            page = {n: z.read(f'results/sample/{n}') for n in ('meta.json', 't.f64', 'draws.f64', 'ran.u8')}
        single = meta['precision'] == 'float32'
        name = 'results/sample/series.f32' if single else 'results/sample/series.f64'
        size = meta['kept'] * meta['iterations'] * meta['times'] * (4 if single else 8)

        def saved(size, sample=held):
            after = [(f'results/sample/{n}', page[n]) for n in ('meta.json', 't.f64')] + [(name, None, size)] \
                + [(f'results/sample/{n}', page[n]) for n in ('draws.f64', 'ran.u8')]
            body = _save_body({'model': 'four.json', 'name': 'F', 'stamp': 'now', 'timing': None, 'log': []},
                              [('four.json', b'{}')], after, sample=sample)
            req = urllib.request.Request(f'{self.base}/engine/runs/{run}/save', data=body,
                                         headers={'Content-Type': 'application/octet-stream', **ok})
            try:
                with urllib.request.urlopen(req) as r:
                    return r.status, json.loads(r.read())
            except urllib.error.HTTPError as e:
                return e.code, json.loads(e.read())

        code, said = saved(size)
        self.assertEqual(code, 200, said)
        with urllib.request.urlopen(f'{self.base}/engine/saves/{said["ticket"]}') as r:
            data = r.read()
        code, whole = self.call(f'/engine/runs/{held}/archive', **ok)
        self.assertEqual(code, 200)
        with zipfile.ZipFile(io.BytesIO(data)) as z, zipfile.ZipFile(io.BytesIO(whole)) as w:
            self.assertIsNone(z.testzip())
            self.assertEqual(z.namelist()[-5:], ['results/sample/meta.json', 'results/sample/t.f64', name,
                                                 'results/sample/draws.f64', 'results/sample/ran.u8'])
            self.assertEqual(len(z.read(name)), size)
            self.assertEqual(z.read(name), w.read(name))
            for n, b in page.items():
                self.assertEqual(z.read(f'results/sample/{n}'), b, n)
            self.assertEqual(said['raw'], sum(i.file_size for i in z.infolist() if i.filename.startswith('results/')))
        # Not the sample the page has, and a sample no engine holds: refused, each saying which.
        code, said = saved(size + 8)
        self.assertEqual(code, 502)
        self.assertIn('is not the one the page has', said['error'])
        code, said = saved(size, sample='0123456789abcdef')
        self.assertEqual(code, 404)
        self.assertIn('No engine holds that probabilistic run', said['error'])

    def test_a_results_file_handed_over_is_opened_by_the_engine_and_held_as_one_it_made(self):
        # The run and the sample beside it, in one file as the page saves them, handed over as they lie and opened
        # by the engine where the file lies -- read against the page's model, and held for the page without being
        # sent: the engine told the file's path by serve.py alone, never the page's. Refused to another page, and
        # let go of when the page says so.
        ok = {'X-Kompartment-Token': self.token}
        self.assertEqual(json.loads(self.call('/engine/info', **ok)[1])['opens'], ['run', 'sample', 'beside'])
        bio = json.loads((EXAMPLES / 'biosphere.json').read_text())
        _, whole_run = self.finished(bio, 'maker', keep=False)
        _, whole_sample = self.finished(bio, 'maker', kind='probabilistic', iterations=4, seed=2, keep=False)
        with zipfile.ZipFile(io.BytesIO(whole_run)) as r, zipfile.ZipFile(io.BytesIO(whole_sample)) as s:
            entries = [(i.filename, r.read(i)) for i in r.infolist()]
            entries += [(i.filename, s.read(i)) for i in s.infolist() if i.filename.startswith('results/sample/')]
        made = io.BytesIO()
        with zipfile.ZipFile(made, 'w', zipfile.ZIP_STORED) as z:
            for name, data in entries:
                z.writestr(name, data)
        results = made.getvalue()
        given = dict(entries)

        def put(body, client='opener'):
            req = urllib.request.Request(f'{self.base}/engine/files?client={client}', data=body,
                                         headers={'Content-Type': 'application/zip', **ok})
            try:
                with urllib.request.urlopen(req) as r:
                    return r.status, json.loads(r.read())
            except urllib.error.HTTPError as e:
                return e.code, json.loads(e.read())

        self.assertEqual(put(results, client='')[0], 400)
        self.assertEqual(put(b'')[0], 400)
        code, said = put(results)
        self.assertEqual((code, said['size']), (200, len(results)), said)
        file = said['file']
        # The run, held without its states, as the file has it -- its stamp and log the file's; a path the page
        # gives is not the one opened.
        run, lean = self.finished(bio, 'opener', kind='open', file=file, part='run', path='/nowhere/else.zip')
        with zipfile.ZipFile(io.BytesIO(lean)) as z:
            meta = json.loads(z.read('results/meta.json'))
            self.assertNotIn('results/y.f64', z.namelist())
        stored = json.loads(given['results/meta.json'])
        self.assertEqual((meta['onEngine'], meta['stamp'], meta['log'], meta['signature']),
                         (True, stored['stamp'], stored['log'], stored['signature']))
        self.assertIn('page', meta)
        code, held = self.call(f'/engine/runs/{run}/archive', **ok)
        self.assertEqual(code, 200)
        with zipfile.ZipFile(io.BytesIO(held)) as z:
            self.assertEqual(z.read('results/y.f64'), given['results/y.f64'])
        # The sample beside it, held without its series; its series the file's.
        sample, lean = self.finished(bio, 'opener', kind='open', file=file, part='sample')
        with zipfile.ZipFile(io.BytesIO(lean)) as z:
            self.assertTrue(json.loads(z.read('results/sample/meta.json'))['onEngine'])
            self.assertNotIn('results/sample/series.f64', z.namelist())
        code, held = self.call(f'/engine/runs/{sample}/archive', **ok)
        self.assertEqual(code, 200)
        with zipfile.ZipFile(io.BytesIO(held)) as z:
            self.assertEqual(z.read('results/sample/series.f64'), given['results/sample/series.f64'])
        # Not another page's to open, nor anything but a run or a sample.
        ask = {'kind': 'open', 'engine': 'python', 'client': 'someone', 'model': bio,
               'options': {'file': file, 'part': 'run', 'keep': True}}
        self.assertEqual(self.call('/engine/jobs', ask, **ok)[0], 410)
        ask['client'] = 'opener'
        ask['options']['part'] = 'both'
        self.assertEqual(self.call('/engine/jobs', ask, **ok)[0], 400)
        # Let go of: then not opened again.
        self.assertEqual(self.call(f'/engine/files/{file}/forget', {}, **ok)[0], 200)
        ask['options']['part'] = 'run'
        code, body = self.call('/engine/jobs', ask, **ok)
        self.assertEqual(code, 410)
        self.assertIn('no longer here', json.loads(body)['error'])

    @unittest.skipUnless(HAVE_APP, 'needs Node and the application')
    def test_the_page_hands_the_engine_its_work_and_gets_back_what_it_works_out_itself(self):
        # The page's own worker, sent what the page sends it -- a run, a tornado, a
        # sensitivity design, a replayed realisation, a calibration, dy/dp -- once
        # with the engine and once without: the same answers.
        script = Path(__file__).parent / 'node' / 'worker_engine.mjs'
        done = subprocess.run([NODE, str(script), str(SRC), self.base, self.token, 'python', str(EXAMPLES)],
                              capture_output=True, text=True, timeout=600)
        self.assertEqual(done.returncode, 0, done.stderr[-2000:])
        got = json.loads(done.stdout)
        # What the page reads of the run besides its series, from the engine
        # without a build of the model in the page: as the page's own run says it.
        self.assertEqual(got['summary'], {'differ': [], 'code': True})
        # The outputs sent a block at a time, read back by the worker: the page's own list, of a model with a unit
        # that changes within a block, a nuclide second in its index, values for the run and derived values.
        self.assertEqual(got['byBlock'], {'engine': 'python', 'outputs': 16, 'same': True})
        # Every run, the engine's and the worker's own, crossed to the page with its outputs a block at a time.
        self.assertEqual(got['crossed']['whole'], 0, got['crossed'])
        self.assertGreater(got['crossed']['byBlock'], 10, got['crossed'])
        self.assertEqual((got['run']['engine'], got['run']['saved']), ('python', True))
        self.assertLessEqual(got['run']['worst'], 1e-12)
        # What the diagram and a scene's arrows read of a run its engine holds, asked of the engine --
        # the run not brought over -- and what the page works out of the same run brought over.
        self.assertEqual(got['readings'], {'fromEngine': True, 'account': True, 'holdings': True,
                                           'arrows': got['readings']['arrows'], 'flows': True})
        self.assertGreater(got['readings']['arrows'], 0)
        # Save -> Model with results of a run its engine holds, put together by serve.py: what the page itself
        # writes of the same run, entry for entry, and fetched once.
        self.assertEqual(got['save'], {'asked': 200, 'again': 404, 'model': True, 'entries': True, 'arrays': True,
                                       'meta': True})
        # A sample saved with the run where the engine holds it too: its series taken from the engine's archive of
        # it, its other entries from the page -- what the page writes of the same sample, entry for entry.
        self.assertEqual(got['saveSample'], {'asked': 200, 'lean': True, 'entries': True, 'order': True})
        # A results file opened on the engine: handed over as it lies, its run and its sample held there as the
        # engine holds what it made, nothing of either brought into the page, and all asked of them what the same
        # file opened in the page answers; a file whose run is not of the model, refused there as in the page; with
        # no engine, read by the worker itself.
        refused = got['openFile'].pop('refused')
        self.assertIn('does not describe this model', refused or '')
        # Opened beside the run on show: held as a run of its own -- one more held, its sample let go of once
        # its bands are read -- and the run on show still answers.
        self.assertEqual(got['openFile'].pop('beside'), {'held': True, 'count': 1, 'shown': 200, 'columns': True,
                                                         'bands': True})
        self.assertEqual(got['openFile'], {'error': None, 'handed': True, 'held': True, 'brought': False,
                                           'columns': True, 'sample': True, 'questions': [], 'here': True,
                                           'handedFirst': True})
        # A run kept beside the next ones: kept on the engine, the next run taking the page's place, and read
        # beside it by a worker holding it as the page's worker holds one -- its series the run's own.
        self.assertEqual(got['keep'], {'kept': True, 'opened': True, 'same': True})
        # A Profile part's chain, read by place where the far-field example's run is held, and as the page reads it.
        self.assertEqual(got['profile'], {'engine': 'python', 'fromEngine': True, 'same': True, 'values': 6 * 25 * 21})
        self.assertTrue(got['tornado']['onEngine'] and got['tornado']['same'], got['tornado'])
        self.assertEqual(got['tornado']['points'], 31)
        self.assertTrue(got['gsa']['onEngine'] and got['gsa']['same'], got['gsa'])
        self.assertTrue(got['replay']['inputs'] and got['replay']['index'] == 5, got['replay'])
        self.assertLessEqual(got['replay']['worst'], 1e-9)
        self.assertTrue(got['calibrate']['onEngine'] and got['calibrate']['matched'] and got['calibrate']['same']
                        and got['calibrate']['precise'], got['calibrate'])
        self.assertTrue(got['sensitivity']['onEngine'] and got['sensitivity']['same'], got['sensitivity'])
        # An edit that moves no state, worked out on the engine over the states it holds.
        self.assertEqual(got['reevaluate'], {'onEngine': True, 'doubled': True, 'refused': [False, 'the states moved']})
        self.assertLessEqual(got['sensitivity']['worst'], 1e-9)
        # A sample the engine holds: its bands the page's own formulas over its
        # realisations, to the last bit, screened or not; and every question asked
        # of it answered as the same sample held in the page answers it.
        sample = got['sample']
        self.assertEqual((sample['engine'], sample['error']), ('python', None), sample)
        self.assertTrue(sample['bands'] and sample['screenedBands'] and sample['payload'], sample)
        self.assertLess(sample['kept'], sample['iterations'])
        self.assertEqual(sample['differ'], [])
        # Four asked for, on a machine whose memory has room for two at once: two, and the footer told why.
        self.assertEqual(got['capped'], {'workers': 2, 'pool': {'workers': 2, 'why': 'engine-memory', 'asked': 4}, 'error': None},
                         got['capped'])

    def test_a_run_its_engine_holds_is_checked_there(self):
        """Check the run, made where the run is held: the run solved again more
        carefully on its engine and set against itself, the answer the report
        the page shows -- and the run still held after. A run no engine holds for
        the page is answered 410, which the page reads as its own to check."""
        ok = {'X-Kompartment-Token': self.token}
        model = json.loads((EXAMPLES / 'four-compartment.json').read_text())
        run_job, _ = self.finished(model, 'k')

        def check(client, run):
            return self.call('/engine/jobs', {'kind': 'check-run', 'engine': 'python', 'client': client, 'model': None,
                                              'options': {'run': run}}, **ok)

        code, body = check('k', run_job)
        self.assertEqual(code, 202, body)
        job = json.loads(body)['id']
        for _ in range(PATIENCE):
            state = json.loads(self.call(f'/engine/jobs/{job}', **ok)[1])
            if state['state'] not in ('queued', 'running'):
                break
            time.sleep(0.1)
        self.assertEqual(state['state'], 'done', state)
        code, data = self.call(f'/engine/jobs/{job}/archive', **ok)
        self.assertEqual(code, 200)
        report = json.loads(data)
        self.assertEqual((report['verdict'], report['states'], report['sameTimes']), ('holds', 4, True), report)
        self.assertEqual(report['times'], 300)
        self.assertTrue(report['moved'] and report['moved'][0]['label'].startswith('C'), report['moved'])
        self.assertEqual((report['run']['rtol'], report['careful']['rtol']), (1e-6, 1e-8))
        self.assertTrue(report['careful']['steps'] > report['run']['steps'] > 0, report)
        # Still held: its series answer as before.
        code, _ = self.call(f'/engine/runs/{run_job}/series', {'labels': ['C2 [Fo-42]']}, **ok)
        self.assertEqual(code, 200)
        # Another page's, or one let go of: the page checks it itself.
        code, body = check('someone else', run_job)
        self.assertEqual((code, json.loads(body).get('gone')), (410, True), body)
        self.assertEqual(self.call(f'/engine/runs/{run_job}/forget', {}, **ok)[0], 200)
        code, body = check('k', run_job)
        self.assertEqual((code, json.loads(body).get('gone')), (410, True), body)
        self.assertEqual(check('k', 'f00d')[0], 410)

    def test_an_edit_is_worked_out_over_the_states_its_engine_holds(self):
        """Run again after an edit that moves no state: the engine holding the run
        works the edit's algebra out over the same states and holds the run again,
        in place of the one it replaces -- the page fetches nothing. An edit that
        moves the states, or a model that remembers the path of its run, is
        refused as NotReused, and the page solves the model; a run no engine
        holds for the page is answered 410."""
        ok = {'X-Kompartment-Token': self.token}
        model = json.loads((EXAMPLES / 'four-compartment.json').read_text())
        run_job, _ = self.finished(model, 'v')

        def edit(m, run, client='v'):
            return self.call('/engine/jobs', {'kind': 're-evaluate', 'engine': 'python', 'client': client, 'model': m,
                                              'options': {'keep': True, 'run': run}}, **ok)

        def ended(job):
            for _ in range(PATIENCE):
                state = json.loads(self.call(f'/engine/jobs/{job}', **ok)[1])
                if state['state'] not in ('queued', 'running'):
                    return state
                time.sleep(0.1)
            return state

        def series(run, label):
            code, data = self.call(f'/engine/runs/{run}/series', {'labels': [label]}, **ok)
            return code, (np.frombuffer(data, '<f8') if code == 200 else None)

        _, before = series(run_job, 'Outflow [Fo-42]')
        edited = json.loads(json.dumps(model))
        out = next(e for e in edited['expressions'] if e['name'] == 'Outflow')
        key = 'equation' if 'equation' in out else 'value'
        out[key] = f'({out[key]})*2'
        code, body = edit(edited, run_job)
        self.assertEqual(code, 202, body)
        job = json.loads(body)['id']
        self.assertEqual(ended(job)['state'], 'done')
        code, data = self.call(f'/engine/jobs/{job}/archive', **ok)
        self.assertEqual(code, 200)
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            meta = json.loads(z.read('results/meta.json'))
            self.assertNotIn('results/y.f64', z.namelist())
        self.assertTrue(meta['onEngine'] and meta['timing']['reused'], meta.get('timing'))
        # The edit's values over the same states, held under the new job; the run
        # it replaced let go of.
        code, after = series(job, 'Outflow [Fo-42]')
        self.assertEqual(code, 200)
        self.assertTrue(np.array_equal(after, 2 * before))
        self.assertEqual(series(run_job, 'Outflow [Fo-42]')[0], 404)
        # An expression and a parameter added: one slot more of each, the states
        # still the states -- worked out over them too.
        added = json.loads(json.dumps(edited))
        added['expressions'].append({'name': 'Half', 'equation': '0.5*Outflow', 'unit': 'Bq/year'})
        added['parameters'].append({'name': 'spare', 'value': 5, 'unit': ''})
        code, body = edit(added, job)
        self.assertEqual(code, 202, body)
        later = json.loads(body)['id']
        self.assertEqual(ended(later)['state'], 'done')
        self.call(f'/engine/jobs/{later}/archive', **ok)
        code, half = series(later, 'Half [Fo-42]')
        self.assertEqual(code, 200)
        self.assertTrue(np.array_equal(half, 0.5 * after))
        job = later
        # Refused: an edit that moves the states, and a model that remembers.
        moved = json.loads(json.dumps(edited))
        moved['compartments'].append({'name': 'C5', 'initial': '0', 'unit': 'Bq', 'index_lists': ['Radionuclides']})
        code, body = edit(moved, job)
        self.assertEqual(code, 202, body)
        state = ended(json.loads(body)['id'])
        self.assertEqual((state['state'], state['error']['name'], state['error']['message']),
                         ('error', 'NotReused', 'the states moved'), state)
        # So does a list put in another order, or a block given its dimensions the
        # other way round: the same states by name, place and width, each one for
        # another index. The run is held still, and the model as it was is worked
        # out over it.
        land = json.loads((EXAMPLES / 'landscape.json').read_text())
        kept_land, _ = self.finished(land, 'u')
        turned = json.loads(json.dumps(land))
        next(x for x in turned['index_lists'] if x['name'] == 'Object')['indices'].reverse()
        swapped = json.loads(json.dumps(land))
        swapped['compartments'][0]['index_lists'].reverse()
        for why, m in (('a list in another order', turned), ('dimensions the other way round', swapped)):
            code, body = edit(m, kept_land, client='u')
            self.assertEqual(code, 202, body)
            state = ended(json.loads(body)['id'])
            said = state.get('error') or {}
            self.assertEqual((state['state'], said.get('name'), said.get('message')),
                             ('error', 'NotReused', 'the states moved'), (why, state))
        code, body = edit(land, kept_land, client='u')
        self.assertEqual(code, 202, body)
        self.assertEqual(ended(json.loads(body)['id'])['state'], 'done')
        recorders = json.loads((EXAMPLES / 'recorders.json').read_text())
        kept_recorders, _ = self.finished(recorders, 'w')
        code, body = edit(recorders, kept_recorders, client='w')
        state = ended(json.loads(body)['id'])
        self.assertEqual((state['error']['name'], state['error']['message']), ('NotReused', 'the model remembers'), state)
        # Not held for this page: 410, and the page solves the model.
        code, body = edit(edited, job, client='someone else')
        self.assertEqual((code, json.loads(body).get('gone')), (410, True), body)

    def test_a_sample_its_engine_holds_is_asked_about_beside_the_run_and_let_go_of(self):
        ok = {'X-Kompartment-Token': self.token}
        model = json.loads((EXAMPLES / 'biosphere.json').read_text())
        run_job, _ = self.finished(json.loads((EXAMPLES / 'four-compartment.json').read_text()), 's')
        job, data = self.finished(model, 's', kind='probabilistic', iterations=8, seed=2)
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            self.assertFalse(any('series.' in x for x in z.namelist()))
            meta = json.loads(z.read('results/sample/meta.json'))
        n, times = meta['iterations'], meta['times']
        # Only for the page the server served.
        self.assertEqual(self.call(f'/engine/runs/{job}/column', {'series': [0], 'at': 2})[0], 403)
        code, body = self.call(f'/engine/runs/{job}/column', {'series': [0, 1], 'at': 2}, **ok)
        self.assertEqual((code, len(body)), (200, 2 * n * 8), body[:200])
        code, body = self.call(f'/engine/runs/{job}/realisations', {'series': [0]}, **ok)
        self.assertEqual((code, len(body)), (200, n * times * 8))
        code, body = self.call(f'/engine/runs/{job}/realisation', {'series': [0], 'index': 3}, **ok)
        self.assertEqual((code, len(body)), (200, times * 8))
        code, body = self.call(f'/engine/runs/{job}/bands', {'percentiles': [0.05, 0.5, 0.95], 'mask': None}, **ok)
        self.assertEqual(code, 200)
        strides = [1 if f else times for f in meta['flat']]
        self.assertEqual(len(body), sum(10 * s for s in strides) * 8)
        # Asked wrongly: said so before the engine is asked.
        for path, ask in (('column', {'series': [0]}), ('column', {'series': ['0'], 'at': 1}),
                          ('bands', {'percentiles': 'all', 'mask': None}),
                          ('bands', {'percentiles': [0.5], 'mask': [2]}),
                          ('realisation', {'series': [0], 'index': -1})):
            self.assertEqual(self.call(f'/engine/runs/{job}/{path}', ask, **ok)[0], 400, (path, ask))
        code, body = self.call(f'/engine/runs/{job}/column', {'series': [10 ** 6], 'at': 0}, **ok)
        self.assertEqual(code, 502)
        self.assertIn('no series', json.loads(body)['error'])
        code, whole = self.call(f'/engine/runs/{job}/archive', **ok)
        with zipfile.ZipFile(io.BytesIO(whole)) as z:
            self.assertIn('results/sample/series.f64', z.namelist())
        # Beside the page's run, which it does not replace; the page's next sample replaces it.
        self.assertEqual(self.call(f'/engine/runs/{run_job}/archive', **ok)[0], 200)
        newer, _ = self.finished(model, 's', kind='probabilistic', iterations=4, seed=2)
        self.assertEqual(self.call(f'/engine/runs/{job}/column', {'series': [0], 'at': 0}, **ok)[0], 404)
        self.assertEqual(self.call(f'/engine/runs/{run_job}/archive', **ok)[0], 200)
        self.assertEqual(self.call(f'/engine/runs/{newer}/forget', {}, **ok)[0], 200)
        self.assertEqual(self.call(f'/engine/runs/{newer}/column', {'series': [0], 'at': 0}, **ok)[0], 404)
        # A tornado is never held: it is read in the page as soon as it is run.
        torn, data = self.finished(model, 's', kind='probabilistic', tornado={'low': 0.05, 'high': 0.95})
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            self.assertIn('results/sample/series.f64', z.namelist())
        self.assertEqual(self.call(f'/engine/runs/{torn}/column', {'series': [0], 'at': 0}, **ok)[0], 404)
        # A page that goes lets go of its run, its sample and its scenarios' runs; another page's stay.
        four = json.loads((EXAMPLES / 'four-compartment.json').read_text())
        mine = [self.finished(four, 'gone')[0], self.finished(four, 'gone#Scenario 2')[0],
                self.finished(model, 'gone', kind='probabilistic', iterations=4, seed=2)[0]]
        theirs, _ = self.finished(model, 'gonero', kind='probabilistic', iterations=4, seed=2)
        self.assertEqual(self.call('/engine/clients/gone/alive', {})[0], 403)
        code, body = self.call('/engine/clients/gone/alive', {}, **ok)
        self.assertEqual((code, json.loads(body)), (200, {'alive': 'gone'}))
        self.assertEqual(self.call('/engine/clients/gone/forget', {})[0], 403)
        code, body = self.call('/engine/clients/gone/forget', {}, **ok)
        self.assertEqual((code, json.loads(body)), (200, {'forgotten': 3, 'stopped': 0}))
        for k in mine:
            self.assertEqual(self.call(f'/engine/runs/{k}/archive', **ok)[0], 404)
        self.assertEqual(self.call(f'/engine/runs/{theirs}/column', {'series': [0], 'at': 0}, **ok)[0], 200)

    def test_a_run_its_engine_holds_is_asked_about_and_let_go_of(self):
        ok = {'X-Kompartment-Token': self.token}
        model = json.loads((EXAMPLES / 'four-compartment.json').read_text())
        made = run(model)
        labels = [o['label'] for o in made.outputs()]
        job, data = self.finished(model, 'k')
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            self.assertNotIn('results/y.f64', z.namelist())
        # Only for the page the server served.
        self.assertEqual(self.call(f'/engine/runs/{job}/series', {'labels': labels[:2]})[0], 403)
        code, body = self.call(f'/engine/runs/{job}/series', {'labels': labels[:2]}, **ok)
        self.assertEqual(code, 200, body)
        got = np.frombuffer(body, '<f8').reshape(2, -1)
        self.assertTrue(np.array_equal(got, np.array(made.series_many(made.outputs()[:2]))))
        self.assertEqual(self.call(f'/engine/runs/{job}/series', {'labels': 'not a list'}, **ok)[0], 400)
        code, body = self.call(f'/engine/runs/{job}/series', {'labels': ['Nowhere']}, **ok)
        self.assertEqual(code, 502)
        self.assertIn('no series called', json.loads(body)['error'])
        code, whole = self.call(f'/engine/runs/{job}/archive', **ok)
        self.assertEqual(code, 200)
        with zipfile.ZipFile(io.BytesIO(whole)) as z:
            self.assertIn('results/y.f64', z.namelist())
        # The page's next run takes the place of its last one; another page's stays.
        other, _ = self.finished(model, 'other page')
        newer, _ = self.finished(model, 'k')
        self.assertEqual(self.call(f'/engine/runs/{job}/series', {'labels': labels[:1]}, **ok)[0], 404)
        self.assertEqual(self.call(f'/engine/runs/{other}/series', {'labels': labels[:1]}, **ok)[0], 200)
        self.assertEqual(self.call(f'/engine/runs/{newer}/series', {'labels': labels[:1]}, **ok)[0], 200)
        # And a run let go of is gone.
        self.assertEqual(self.call(f'/engine/runs/{newer}/forget', {}, **ok)[0], 200)
        self.assertEqual(self.call(f'/engine/runs/{newer}/series', {'labels': labels[:1]}, **ok)[0], 404)



def _enginesetup():
    """serve.py's enginesetup module, loaded from beside it."""
    import importlib.util
    spec = importlib.util.spec_from_file_location('enginesetup', APP / 'enginesetup.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class WhatTheEnginesNeed(unittest.TestCase):
    """What the engines need is checked as serve.py starts, said with how to get it,
    and set up when asked (enginesetup.py)."""

    def test_a_python_is_read_for_what_it_has(self):
        E = _enginesetup()
        state = E.python_state(sys.executable)
        self.assertTrue(state['numpy'] and state['scipy'], state)
        self.assertIsNone(E.python_lacks(state))
        self.assertEqual(E.python_lacks({'version': [3, 12], 'numpy': True, 'scipy': False}), 'needs SciPy')
        self.assertEqual(E.python_lacks({'version': [3, 12], 'numpy': False, 'scipy': False}),
                         'needs NumPy and SciPy')
        self.assertEqual(E.python_lacks({'version': [3, 8], 'numpy': True, 'scipy': True}),
                         'needs Python 3.9 or newer, and this is 3.8')
        gone = E.python_state('/nowhere/python')
        self.assertIn('could not be started with /nowhere/python', E.python_lacks(gone))
        with tempfile.TemporaryDirectory() as d:
            # A Python with nothing in it: what a Python the engine cannot run on looks like.
            subprocess.run([sys.executable, '-m', 'venv', '--without-pip', d], check=True)
            bare = E.python_state(E.venv_python(d))
            self.assertEqual(E.python_lacks(bare), 'needs NumPy and SciPy')

    def test_the_cpp_engine_is_read_for_what_it_has_and_what_a_build_needs(self):
        E = _enginesetup()
        built = {'program': '/somewhere/kompartment-cpp', 'stale': False, 'cmake': '/usr/bin/cmake',
                 'compiler': 'c++', 'source': True}
        self.assertIsNone(E.cpp_lacks(built))
        self.assertEqual(E.cpp_lacks({**built, 'stale': True}), 'is older than its source')
        self.assertEqual(E.cpp_lacks({**built, 'program': None}), 'has not been built')
        self.assertEqual(E.cpp_lacks({**built, 'program': None, 'cmake': None}),
                         'has not been built, and building it needs CMake, which this machine does not have')
        self.assertEqual(E.cpp_lacks({**built, 'program': None, 'cmake': None, 'compiler': None}),
                         'has not been built, and building it needs CMake and a C++ compiler, '
                         'which this machine does not have')
        self.assertEqual(E.cpp_lacks({**built, 'program': None, 'source': False}),
                         'needs its source in cpp/, which is not here')
        # The engine's own source is read as it stands, and nothing is built for the asking.
        state = E.cpp_state(str(APP / 'cpp'))
        self.assertTrue(state['source'], state)
        with tempfile.TemporaryDirectory() as d:
            self.assertFalse(E.cpp_state(d)['source'])
            # Switched off, or a program named that is not there: said, and never built.
            self.assertEqual(E.prepare_cpp(d, use=False)[1], 'is switched off (--no-cpp)')
            missing = os.path.join(d, 'kompartment-cpp')
            self.assertEqual(E.prepare_cpp(d, asked=missing), (missing, f'has no program at {missing}'))
            with open(missing, 'w', encoding='utf-8') as f:
                f.write('')
            self.assertEqual(E.prepare_cpp(d, asked=missing), (missing, None))
            # No source, in a test (no terminal): why it cannot be used, and no question asked.
            program, why = E.prepare_cpp(d)
            if E.cpp_program() is None:
                self.assertEqual(why, 'needs its source in cpp/, which is not here')

    def test_the_cpp_engine_builds_again_after_an_update_of_the_compiler(self):
        # CMake keeps where the compiler's libraries were, and an update of Xcode moves them: the
        # build then failed at every start until somebody threw its folder away.
        E = _enginesetup()
        with tempfile.TemporaryDirectory() as d:
            E.CPP_BUILD = os.path.join(d, 'cpp')
            cache, program = os.path.join(E.CPP_BUILD, 'CMakeCache.txt'), os.path.join(E.CPP_BUILD, E.CPP_PROGRAM)
            asked = []

            def write(path, text=''):
                os.makedirs(os.path.dirname(path), exist_ok=True)
                with open(path, 'w', encoding='utf-8') as f:
                    f.write(text)

            def read(path):
                return Path(path).read_text(encoding='utf-8')

            def cmake(fails):
                def run(step, stdout=None, stderr=None):
                    configures = '-S' in step
                    old = os.path.exists(cache) and read(cache) == 'old'
                    asked.append(('configure' if configures else 'build', old, stderr is not None))
                    if fails(configures, old):
                        return subprocess.CompletedProcess(step, 1)
                    write(cache, 'old' if old else 'new') if configures else write(program, 'new')
                    return subprocess.CompletedProcess(step, 0)
                E.subprocess = type('subprocess', (), {'run': staticmethod(run), 'DEVNULL': subprocess.DEVNULL})

            def before():
                asked.clear()
                write(cache, 'old')
                write(os.path.join(E.CPP_BUILD, 'CMakeFiles', 'kept'), 'old')
                write(program, 'old')

            # Whichever of the two steps it is that finds the libraries gone.
            for at_configure in (True, False):
                before()
                cmake(lambda configures, old: old and configures is at_configure)
                self.assertEqual(E.build_cpp('cpp'), program)
                self.assertEqual((read(program), read(cache)), ('new', 'new'))
                self.assertFalse(os.path.exists(os.path.join(E.CPP_BUILD, 'CMakeFiles')))
                self.assertEqual([step for step, _, _ in asked],
                                 ['configure', 'configure', 'build'] if at_configure else ['configure', 'build', 'configure', 'build'])
                # What the first try said is of a build nobody is left with.
                self.assertEqual([quiet for _, old, quiet in asked], [old for _, old, _ in asked])
            # One that goes over the last build goes once.
            before()
            cmake(lambda configures, old: False)
            self.assertEqual(E.build_cpp('cpp'), program)
            self.assertEqual([step for step, _, _ in asked], ['configure', 'build'])
            self.assertEqual(read(cache), 'old')
            # One that fails from the beginning too leaves the program there was.
            before()
            cmake(lambda configures, old: not configures)
            self.assertIsNone(E.build_cpp('cpp'))
            self.assertEqual(read(program), 'old')
            # And a first build that fails is not tried twice.
            os.remove(cache)
            asked.clear()
            self.assertIsNone(E.build_cpp('cpp'))
            self.assertEqual([step for step, _, _ in asked], ['configure', 'build'])

    def test_a_julia_is_asked_which_of_its_packages_it_lacks_without_installing_them(self):
        E = _enginesetup()
        julia = E.find_julia('julia')
        if julia is None:
            self.skipTest('needs Julia')
        self.assertIsNone(E.find_julia('/nowhere/julia'))
        self.assertEqual(E.find_julia(julia), julia)
        with tempfile.TemporaryDirectory() as d:
            # A fresh checkout on a fresh machine: the project without its manifest, and no depot.
            project = os.path.join(d, 'project')
            os.makedirs(project)
            with open(APP / 'julia' / 'Project.toml', encoding='utf-8') as f, \
                    open(os.path.join(project, 'Project.toml'), 'w', encoding='utf-8') as g:
                g.write(f.read())
            depot = os.path.join(d, 'depot')
            os.makedirs(depot)
            state = E.julia_state(julia, project, env={**os.environ, 'JULIA_DEPOT_PATH': depot})
            self.assertEqual(state['missing'], ['FunctionWrappers', 'OrderedCollections', 'PrecompileTools'], state)
            self.assertIn('needs its packages, which are not installed (FunctionWrappers,', E.julia_lacks(state))
            # Julia may keep a compiled standard library there; no package, registry or artifact.
            self.assertFalse(set(os.listdir(depot)) & {'packages', 'registries', 'artifacts'}, os.listdir(depot))
        self.assertEqual(E.julia_lacks({'version': '1.9.4', 'missing': []}),
                         'needs Julia 1.10 or newer, and this is 1.9.4')
        self.assertIsNone(E.julia_lacks({'version': '1.13.1-DEV', 'missing': []}))

    def test_a_julia_that_never_installed_a_package_gets_a_registry_first(self):
        # Julia's resolve does not fetch a registry, as instantiate would: on a machine
        # that never installed a package it failed with "no registries have been installed".
        E = _enginesetup()
        code = E.JULIA_PACKAGES
        self.assertLess(code.index('Pkg.Registry.add()'), code.index('Pkg.resolve()'))
        self.assertIn('isempty(Pkg.Registry.reachable_registries())', code)
        self.assertLess(code.index('Pkg.resolve()'), code.index('Pkg.instantiate()'))
        self.assertLess(code.index('Pkg.instantiate()'), code.index('Pkg.precompile()'))

    @unittest.skipUnless(os.environ.get('KOMPARTMENT_NETWORK_TESTS') == '1',
                         'downloads Julia\'s registry and packages: KOMPARTMENT_NETWORK_TESTS=1')
    def test_the_julia_engine_s_packages_install_on_a_fresh_machine(self):
        # A fresh checkout (no manifest) on a Julia with an empty depot, installed for real.
        import shutil as sh
        E = _enginesetup()
        julia = E.find_julia('julia')
        if julia is None:
            self.skipTest('needs Julia')
        with tempfile.TemporaryDirectory() as d:
            project = os.path.join(d, 'project')
            sh.copytree(APP / 'julia', project, ignore=sh.ignore_patterns('Manifest.toml', 'test'))
            env = {**os.environ, 'JULIA_DEPOT_PATH': os.path.join(d, 'depot')}
            self.assertTrue(E.julia_state(julia, project, env)['missing'])
            self.assertTrue(E.install_julia_packages(julia, project, env))
            self.assertEqual(E.julia_state(julia, project, env)['missing'], [])

    def test_numba_is_offered_as_julia_s_packages_are(self):
        # Where the engine runs without numba: into its own Python where it has one,
        # else by making it one -- never into the reader's own Python. Probes and
        # installers stood in for, so that nothing is downloaded.
        E = _enginesetup()
        with tempfile.TemporaryDirectory() as d:
            E.HOME, E.VENV = d, os.path.join(d, 'python')
            own = E.venv_python(E.VENV)
            states = {'/my/python': {'version': [3, 12], 'numpy': True, 'scipy': True, 'numba': False},
                      '/old/python': {'version': [3, 9], 'numpy': True, 'scipy': True, 'numba': False}}
            E.python_state = lambda python, env=None: dict(states.get(python, {'error': f'no {python}'}))
            E.interactive = lambda: True
            replies = []
            E.ask = lambda question: replies.pop(0)  # an unexpected question fails the test
            made, installed = [], []

            def set_up(base):
                made.append(base)
                os.makedirs(os.path.dirname(own), exist_ok=True)
                open(own, 'w').close()
                states[own] = {'version': [3, 12], 'numpy': True, 'scipy': True, 'numba': True}
                return own

            def numba(python):
                installed.append(python)
                states[python]['numba'] = True
                return True

            E.set_up_python, E.install_numba = set_up, numba
            project = str(APP / 'julia')
            run = lambda python, asked=False, **kw: E.prepare(python, asked, 'julia', True, False, project, **kw)  # noqa: E731
            # Asked, and told no: nothing made, the no kept, how to get it said -- and not asked again.
            replies[:] = [False]
            python, why, _, _, notes = run('/my/python')
            self.assertEqual((python, why, made, replies), ('/my/python', None, [], []))
            self.assertIn('numba', E.declined())
            self.assertIn('Python engine without numba, which makes it several times quicker: /my/python -m pip '
                          'install numba, or python3 serve.py --setup', notes)
            run('/my/python')
            # --setup: the engine's own Python made, from the reader's, and run on.
            python, why, _, _, notes = run('/my/python', setup=True)
            self.assertEqual((python, why, made), (own, None, ['/my/python']))
            self.assertNotIn('numba', E.declined())
            self.assertIn(f'Python engine on its own Python, {E.VENV}', notes)
            # The engine's own Python without numba: numba installed into it, at a yes.
            states[own]['numba'] = False
            replies[:] = [True]
            python, _, _, _, notes = run('/my/python')
            self.assertEqual((python, installed, replies), (own, [own], []))
            self.assertFalse(any('without numba' in n for n in notes), notes)
            # Not offered on a Python numba does not install on, nor for one named with --python.
            os.remove(own)
            _, _, _, _, notes = run('/old/python')
            self.assertIn('Python engine without numba, which makes it several times quicker and needs Python '
                          '3.10 or newer: pass one with --python', notes)
            python, _, _, _, notes = run('/my/python', asked=True)
            self.assertEqual(python, '/my/python')
            self.assertEqual(made, ['/my/python'])

    def test_a_no_is_remembered_and_nothing_is_asked_without_a_terminal(self):
        E = _enginesetup()
        with tempfile.TemporaryDirectory() as d:
            E.HOME = d
            E.VENV = os.path.join(d, 'python')
            self.assertEqual(E.declined(), set())
            E.remember_declined({'julia'})
            self.assertEqual(E.declined(), {'julia'})
            with open(os.path.join(d, 'serve.json'), 'w', encoding='utf-8') as f:
                f.write('not json')
            self.assertEqual(E.declined(), set())
            # Not at a terminal: what is missing is said, and nothing is offered or installed.
            with tempfile.TemporaryDirectory() as bare:
                subprocess.run([sys.executable, '-m', 'venv', '--without-pip', bare], check=True)
                python, py_why, julia, jl_why, _ = E.prepare(E.venv_python(bare), True, '/nowhere/julia', True,
                                                             True, str(APP / 'julia'))
            self.assertEqual(py_why, 'needs NumPy and SciPy (python3 serve.py --setup sets it up)')
            self.assertEqual(jl_why, 'has no Julia at /nowhere/julia')
            self.assertFalse(os.path.exists(E.VENV))
            # The engine's own Python, where there is one, unless another is asked for.
            python, py_why, _, _, notes = E.prepare(sys.executable, False, 'julia', True, False, str(APP / 'julia'))
            self.assertEqual((python, py_why), (sys.executable, None))
            os.makedirs(os.path.dirname(E.venv_python(E.VENV)))
            os.symlink(sys.executable, E.venv_python(E.VENV))
            python, py_why, _, jl_why, notes = E.prepare(sys.executable, False, 'julia', True, False,
                                                         str(APP / 'julia'))
            self.assertEqual((python, py_why, jl_why), (E.venv_python(E.VENV), None, 'is switched off (--no-julia)'))
            self.assertIn(f'Python engine on its own Python, {E.VENV}', notes)
            python, _, _, _, _ = E.prepare(sys.executable, True, 'julia', True, False, str(APP / 'julia'))
            self.assertEqual(python, sys.executable)

    def test_the_server_says_what_an_engine_lacks_and_how_to_get_it(self):
        with tempfile.TemporaryDirectory() as d:
            subprocess.run([sys.executable, '-m', 'venv', '--without-pip', os.path.join(d, 'bare')], check=True)
            bare = os.path.join(d, 'bare', 'Scripts' if os.name == 'nt' else 'bin',
                                'python.exe' if os.name == 'nt' else 'python')
            port = _free_port()
            proc = subprocess.Popen([sys.executable, str(APP / 'serve.py'), str(port), '--python', bare, '--julia',
                                     '/nowhere/julia'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                    env={**os.environ, 'KOMPARTMENT_HOME': os.path.join(d, 'home')})
            said = []
            try:
                for line in proc.stdout:
                    said.append(line.rstrip())
                    if 'Ctrl+C to stop' in line:
                        break
            finally:
                proc.terminate()
                proc.wait(timeout=10)
            text = '\n'.join(said)
            self.assertIn('python engine not available: needs NumPy and SciPy (python3 serve.py --setup sets it up)',
                          text)
            self.assertIn('julia engine not available: has no Julia at /nowhere/julia', text)
            self.assertFalse(os.path.exists(os.path.join(d, 'home')), 'a server not at a terminal set something up')

if __name__ == '__main__':
    unittest.main()
