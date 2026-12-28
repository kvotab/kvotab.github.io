"""A file that has not the form of a model is refused, in the application's words,
wherever a model is taken in."""

from __future__ import annotations

import gzip
import io
import json
import random
import subprocess
import tempfile
import types
import unittest
import zipfile
from pathlib import Path
from typing import Any, Callable, Dict, Iterator, List

from helpers import APP, HERE, NODE, SRC, example, needs_app

import kompartment as kp
from kompartment import service
from kompartment.modelshape import check_shape, shape_problems

TABLE = json.loads((APP / 'python' / 'kompartment' / 'data' / 'modelshape.json').read_text('utf-8'))
#: What stands in a file and may be the wrong thing where it stands.
VALUES = [None, True, False, 0, 5, -1.5, '', 'x', [], [None], ['x'], [5], [[]], [{}], {}, {'a': 1}, {'a': None}, {'a': {}},
          {'a': []}, {'name': ' N\u00a0', 'entries': 5}, {'10': [], '9': {}, 'b': 5}]


def the_application(models: List[Any]) -> List[Any]:
    """What the application says of each: None, or the message and every problem
    (see tests/node/engine.mjs)."""
    assert NODE is not None
    proc = subprocess.run([NODE, str(HERE / 'node' / 'engine.mjs'), str(SRC)],
                          input=json.dumps({'task': 'shapes', 'models': models}), capture_output=True,
                          text=True, timeout=600, encoding='utf-8')
    if proc.returncode:
        raise RuntimeError(proc.stderr)
    return json.loads(proc.stdout)['said']


def here(raw: Any, what: str = 'x.json') -> Any:
    try:
        assert check_shape(raw, what) is raw
        return None
    except kp.ModelShapeError as e:
        return {'message': str(e), 'problems': e.problems}


def places(shape: Any, put: Callable[[Any], Any] = lambda v: v) -> Iterator[Callable[[Any], Any]]:
    """Every place the table has, as what puts a value there in a file with nothing
    else in it: the file itself, and each item and key below."""
    yield put
    if isinstance(shape, str):
        return
    for s in shape.get('either', []):
        yield from places(s, put)
    if 'list' in shape:
        yield from places(shape['list'], lambda v: put([v]))
    if 'map' in shape:
        yield from places(shape['map'], lambda v: put({'k': v}))
    keys = shape.get('keys', {})
    for k, s in {**keys, **{old: keys[now] for old, now in TABLE['renamed'].items() if now in keys}}.items():
        yield from places(s, lambda v, k=k: put({'name': 'B', k: v}))


def odd(rng: random.Random, shape: Any, wrong: float) -> Any:
    """Something made after the table by chance, where a share ``wrong`` of the places
    in it holds what need not belong there."""
    if shape is not TABLE and rng.random() < wrong:
        return rng.choice(VALUES)
    if isinstance(shape, str):
        return rng.choice([1, 'x', '', None, True]) if shape != 'any' else rng.choice(VALUES)
    if 'either' in shape:
        return odd(rng, rng.choice(shape['either']), wrong)
    if 'list' in shape:
        return [odd(rng, shape['list'], wrong) for _ in range(rng.choice([0, 1, 1, 2, 5]))]
    if 'map' in shape:
        return {k: odd(rng, shape['map'], wrong) for k in rng.sample(['I-129', 'A', '10', '9', '0', '01', 'toString'], rng.randrange(4))}
    keys = shape['keys']
    out = {k: odd(rng, keys[k], wrong) for k in rng.sample(sorted(keys), min(len(keys), rng.randrange(6)))}
    if keys.get('name') and rng.random() < 0.7:
        out['name'] = rng.choice(['A', ' B\ufeff', '\u0085', '  ', 7, 'å 😀'])
    for old in rng.sample(sorted(TABLE['renamed']), 2):
        if TABLE['renamed'][old] in keys:
            out[old] = odd(rng, keys[TABLE['renamed'][old]], wrong)
    return out


class TheForm(unittest.TestCase):
    def test_each_file_the_application_has_an_answer_for_is_answered_so(self):
        # ../test/fixtures/modelshape.json, written by the application's test/modelshape-fixtures.mjs: a wrong value in
        # every place the format has, and files where what is said takes more than the table.
        cases = json.loads((APP / 'test' / 'fixtures' / 'modelshape.json').read_text('utf-8'))['cases']
        self.assertGreater(len(cases), 1000)
        for c in cases:
            got = here(json.loads(c['text']))
            self.assertEqual(got and got['message'], c['said'], c['text'])
            if 'problems' in c:
                self.assertEqual(got['problems'], c['problems'], c['text'])

    @needs_app
    def test_any_value_in_any_place_is_answered_as_the_application_answers_it(self):
        models = [put(v) for put in places(TABLE) for v in VALUES]
        self.assertGreater(len(models), 20_000)
        for m, theirs in zip(models, the_application(models)):
            if here(m) != theirs:
                self.assertEqual(here(m), theirs, json.dumps(m))

    @needs_app
    def test_files_that_are_wrong_in_several_places_are_answered_as_the_application_answers_them(self):
        rng = random.Random(20261227)
        models = [odd(rng, TABLE, wrong) for wrong in (0.0, 0.05, 0.2, 0.4) for _ in range(500)]
        said = the_application(models)
        for m, theirs in zip(models, said):
            if here(m) != theirs:
                self.assertEqual(here(m), theirs, json.dumps(m))
        # Some of them have the form, and some more that is wrong than is named or looked for.
        self.assertGreater(sum(s is None for s in said), 300)
        self.assertGreater(sum(s is not None and len(s['problems']) > 4 for s in said), 100)

    def test_the_first_hundred_are_looked_for_or_as_many_as_are_asked(self):
        raw = {'compartments': [5] * 200}
        self.assertEqual(len(here(raw)['problems']), 100)
        self.assertEqual(len(shape_problems(raw)), 200)
        self.assertEqual(shape_problems(raw, 1), ['number 1 in “compartments” is a number, and should be a compartment'])

    def test_what_a_file_cannot_hold_is_left_to_what_reads_it(self):
        # A tuple is a list, any mapping an object, any number a number; an array, a set, a view of
        # a dictionary may be what the place takes, and nothing here can say that it is not.
        fine = {'nuclides': ('I-129', 'Cs-137'), 'systems': {'A'}, 'half_lives': types.MappingProxyType({'I-129': 5}),
                'transports': dict(a=1).keys(), 'compartments': ({'name': 'A', 'initial': 3 + 0j},), 'layout': bytes(2),
                'parameters': [{'name': 'k', 'entries': [{'index': types.MappingProxyType({'Object': 'Lake'}), 'value': 1}]}]}
        self.assertIsNone(here(fine))
        self.assertEqual(here({'nuclides': ('I-129', ())})['problems'],
                         ['number 2 in “nuclides” is a list, and should be a plain value'])
        self.assertEqual(here(types.MappingProxyType({'systems': types.MappingProxyType({})}))['problems'],
                         ['“systems” is an object in braces, and should be a list'])
        try:
            import numpy as np
        except ImportError:
            return
        self.assertIsNone(here({'nuclides': np.array(['I-129']), 'compartments': [{'name': 'A', 'initial': np.float64(2)}],
                                'lookups': [{'name': 'L', 'points': np.eye(2)}], 'half_lives': {'I-129': np.int64(5)}}))
        self.assertEqual(here({'nuclides': np.int64(5)})['problems'], ['“nuclides” is a number, and should be a list'])

    def test_every_example_has_the_form_as_it_is_and_as_the_package_writes_it(self):
        for path in sorted((APP / 'examples').glob('*.json')):
            with self.subTest(path.stem):
                self.assertEqual(shape_problems(json.loads(path.read_text('utf-8'))), [])
                self.assertEqual(shape_problems(kp.load(path).to_dict()), [])


def spoilt() -> Dict[str, Any]:
    """An example with an object for the list of a transfer's entries, which a run would
    pass over without a word."""
    m = example('four-compartment')
    m['transfers'][0]['entries'] = {}
    return m


class WhereAModelIsTakenIn(unittest.TestCase):
    """Every way in, and what the file is called there."""

    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir = Path(folder.name)
        self.name = example('four-compartment')['transfers'][0]['name']

    def refused(self, call: Callable[[], Any], what: str = 'This') -> None:
        with self.assertRaises(kp.ModelShapeError) as got:
            call()
        self.assertEqual(str(got.exception), f'{what} does not have the form of a model: “entries” of the transfer {self.name} '
                                             'is an object in braces, and should be a list.')
        self.assertEqual(len(got.exception.problems), 1)
        # As the errors that stood in its place, for who catches those.
        self.assertIsInstance(got.exception, ValueError)
        self.assertIsInstance(got.exception, kp.KompartmentError)

    def test_a_file(self):
        text = json.dumps(spoilt())
        (self.dir / 'bad.json').write_text(text, 'utf-8')
        (self.dir / 'bad.json.gz').write_bytes(gzip.compress(text.encode()))
        with zipfile.ZipFile(self.dir / 'bad.zip', 'w') as z:
            z.writestr('results/meta.json', '5')
            z.writestr('inside.json', text)
        # As the page calls them: by the file's own name, and in an archive by the entry's.
        for name, what in (('bad.json', 'bad.json'), ('bad.json.gz', 'bad.json.gz'), ('bad.zip', 'inside.json')):
            path = self.dir / name
            for call in (kp.read_model_file, kp.load, kp.Model.load, lambda p: kp.Model.load(p, normalise=False)):
                self.refused(lambda: call(path), what)  # noqa: B023 -- called at once
        (self.dir / 'list.json').write_text('[]', 'utf-8')
        with self.assertRaisesRegex(kp.ModelShapeError, '^list.json does not have the form of a model: the file is a list, and should be a model.$'):
            kp.load(self.dir / 'list.json')

    def test_a_text_and_a_dictionary(self):
        self.refused(lambda: kp.Model.from_json(json.dumps(spoilt())))
        self.refused(lambda: kp.Model.from_json(json.dumps(spoilt()), normalise=False))
        self.refused(lambda: kp.Model.from_dict(spoilt()))
        self.refused(lambda: kp.Model(spoilt()))
        with self.assertRaisesRegex(kp.ModelShapeError, 'the file is a list, and should be a model'):
            kp.Model.from_json('[]')
        # The dictionary exactly as it is, for who asks for that: to mend it, say.
        m = kp.Model(spoilt(), normalise=False)
        self.assertEqual(m.raw['transfers'][0]['entries'], {})
        self.assertEqual(m.copy().raw, m.raw)

    def test_a_run(self):
        try:
            import numpy  # noqa: F401
        except ImportError:
            self.skipTest('needs numpy')
        from kompartment import engine
        from kompartment.engine import probabilistic, runner
        for call in (kp.run, engine.run, runner.run, engine.run_probabilistic, engine.run_tornado, engine.run_scenarios,
                     lambda m: probabilistic.run_realization(m, 0), engine.run_sensitivity,
                     lambda m: engine.calibrate(m, targets=[], variables=[])):
            self.refused(lambda: call(spoilt()))  # noqa: B023 -- called at once
        # Settings for the run alone do not hide what is wrong with the model's own.
        with self.assertRaisesRegex(kp.ModelShapeError, '“simulation” is a number, and should be the simulation settings'):
            kp.run({**example('four-compartment'), 'simulation': 5}, solver='ndf')

    def test_a_run_s_file(self):
        try:
            import numpy  # noqa: F401
        except ImportError:
            self.skipTest('needs numpy')
        from kompartment.io.dataset import load_results, read_archive
        out = io.BytesIO()
        with zipfile.ZipFile(out, 'w') as z:
            z.writestr('model.json', json.dumps(spoilt()))
        for call in (read_archive, load_results):
            self.refused(lambda: call(out.getvalue()), 'model.json')  # noqa: B023 -- called at once
        res = kp.run(example('four-compartment'), compiled=False)
        res.save(self.dir / 'run.zip')
        self.refused(lambda: load_results(self.dir / 'run.zip', project=spoilt()))

    def test_a_job(self):
        for kind in ('run', 'replay', 'calibrate', 'local-sensitivity', 're-evaluate', 'probabilistic', 'open'):
            for model in (spoilt(), json.dumps(spoilt())):
                said: List[Dict[str, Any]] = []
                service.run_job({'id': 'j', 'kind': kind, 'model': model, 'out': str(self.dir / 'out')},
                                lambda **m: said.append(m), lambda: False, {})  # noqa: B023 -- called at once
                self.assertEqual([m['event'] for m in said], ['error'], kind)
                self.assertEqual(said[0]['name'], 'ModelShapeError')
                self.assertIn('“entries” of the transfer', said[0]['message'])
                self.assertFalse((self.dir / 'out').exists())


if __name__ == '__main__':
    unittest.main()
