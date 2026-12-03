"""The equation language against the application's: parser, functions, tables."""

from __future__ import annotations

import json
import math
import random
import subprocess
import unittest
from typing import Any, Dict, List

import numpy as np

from helpers import EXAMPLES, HERE, NODE, SRC, needs_app

from kompartment import jsmath
from kompartment.engine.codegen import CodeWriter, Leaf, js_pow
from kompartment.engine.functions import FUNCTIONS, erf, erfc, np_power, smooth_down
from kompartment.engine.lang import Binary, Call, Cond, Num, ParseError, Ref, Unary, parse
from kompartment.engine.lookup import Table
from kompartment.engine.reduce import percentile


def engine(task: str, **request: Any) -> Dict[str, Any]:
    """Asks the application's engine (see tests/node/engine.mjs)."""
    def enc(x: Any) -> Any:
        if isinstance(x, float) and not math.isfinite(x):
            return 'NaN' if x != x else ('Infinity' if x > 0 else '-Infinity')
        if isinstance(x, dict):
            return {k: enc(v) for k, v in x.items()}
        if isinstance(x, (list, tuple)):
            return [enc(v) for v in x]
        return x
    proc = subprocess.run([NODE, str(HERE / 'node' / 'engine.mjs'), str(SRC)],
                          input=json.dumps(enc({'task': task, **request})), capture_output=True, text=True,
                          timeout=900, encoding='utf-8')
    if proc.returncode:
        raise RuntimeError(proc.stderr)
    return json.loads(proc.stdout, parse_constant=float)


def number(v: Any) -> float:
    if isinstance(v, str):
        return {'NaN': math.nan, 'Infinity': math.inf, '-Infinity': -math.inf}[v]
    return float(v)


def decode(x: Any) -> Any:
    """The app's JSON with its non-finite numbers put back."""
    if isinstance(x, dict):
        return {k: (number(v) if k == 'value' and isinstance(v, str) else decode(v)) for k, v in x.items()}
    if isinstance(x, list):
        return [decode(v) for v in x]
    return x


def as_json(node: Any) -> Dict[str, Any]:
    if isinstance(node, Num):
        out: Dict[str, Any] = {'type': 'num', 'value': node.value}
        if node.unit is not None:
            out['unit'] = node.unit
        return out
    if isinstance(node, Ref):
        return {'type': 'ref', 'name': node.name, 'indices': list(node.indices)}
    if isinstance(node, Call):
        return {'type': 'call', 'name': node.name, 'args': [as_json(a) for a in node.args]}
    if isinstance(node, Unary):
        return {'type': 'unary', 'op': node.op, 'operand': as_json(node.operand)}
    if isinstance(node, Binary):
        return {'type': 'binary', 'op': node.op, 'left': as_json(node.left), 'right': as_json(node.right)}
    if isinstance(node, Cond):
        return {'type': 'cond', 'test': as_json(node.test), 'then': as_json(node.then),
                'otherwise': as_json(node.otherwise)}
    raise TypeError(node)


def example_equations() -> List[str]:
    out = []
    keys = ('equation', 'rate', 'initial', 'dydt', 'target', 'first', 'second', 'delay')
    for path in sorted(EXAMPLES.glob('*.json')):
        model = json.loads(path.read_text('utf-8'))
        for coll, blocks in model.items():
            if not isinstance(blocks, list):
                continue
            for b in blocks:
                if not isinstance(b, dict):
                    continue
                for holder in [b, *(b.get('entries') or [])]:
                    for k in keys:
                        if isinstance(holder.get(k), str):
                            out.append(holder[k])
    return out


TRICKY = [
    '', '0', '1e-3', '.5', '2^3^2', '-a^2', '2^-1', '-2^-2', 'a ? b : c ? d : e', '(a ? b : c) + 1',
    'a && b || c', 'a || b && c', 'a == b ~= c', 'a != b', 'a .* b ./ c .^ d', 'max(a, b, c)', 'min(1)',
    'if(a > 0, b)', 'if(a, b, c)', 'pi', 'pi()', 'time', 'time()', 'eps + ulp(x)', 'M[Cs-137][]', 'M[][Lake]',
    'M[ 11 ][Lake]', 'k[_source_] * C1', '0.01[m] + x', '5[ mm ]', '3[]', 'sum(a,b)', 'sgn(x)', 'ln(x)',
    'pow(a, b)', 'fabs(-1)', 'product(a, b)', 'a -- b', 'a - -b', '+a', '-(-a)', 'a+', '(a', 'a)', 'f(x)',
    'max()', 'if(a)', 'Table(x)', 'a ? b', '1 2', 'a[', 'exp(1, 2)', 'x <= y >= z < w > v',
    'mod(a, b) + rem(-a, b)', 'interpolationUseEndValues(t, 0, 1, 10, 2)', '!a', 'a ! b',
    '1e309', '-1e309 * 0', 'a^b^c^d', '((((((a))))))', 'not(a)', 'xor(a, b, c)',
]


@needs_app
class ParserParity(unittest.TestCase):
    def test_equations_parse_as_the_app_parses_them(self) -> None:
        equations = sorted(set(example_equations())) + TRICKY
        js = engine('parse', equations=equations, calls=['Table'])['results']
        for eq, want in zip(equations, js):
            with self.subTest(equation=eq):
                try:
                    got = {'ast': as_json(parse(eq, calls=lambda n: n == 'Table'))}
                except ParseError as e:
                    got = {'error': str(e), 'position': e.position}
                if 'ast' in want:
                    self.assertEqual(json.loads(json.dumps(got), parse_constant=float), decode(want))
                else:
                    self.assertEqual(got.get('error'), want['error'])
                    self.assertEqual(got.get('position'), want.get('position'))


SPECIAL = [0.0, -0.0, 1.0, -1.0, 0.5, -0.5, 2.5, -2.5, 1e-300, 1e300, math.inf, -math.inf, math.nan, 3.0, 170.0,
           171.0, 0.49999999999999994, 1e16 + 1]


def draw(rng: random.Random) -> float:
    r = rng.random()
    if r < 0.25:
        return rng.choice(SPECIAL)
    if r < 0.5:
        return rng.uniform(-3, 3)
    if r < 0.75:
        return rng.uniform(0, 1)
    return rng.uniform(-50, 50)


def argcount(spec: Dict[str, Any], rng: random.Random) -> int:
    lo = spec['arity']
    hi = spec.get('maxArity')
    if hi is None:
        hi = lo + 4 if spec.get('varargs') else lo
    return rng.randint(lo, hi)


def close(a: float, b: float) -> bool:
    if a != a or b != b:
        return a != a and b != b
    if a == b:
        return True
    if math.isinf(a) or math.isinf(b):
        return False
    return abs(a - b) <= 4e-15 * max(abs(a), abs(b)) or abs(a - b) < 1e-300


@needs_app
class FunctionParity(unittest.TestCase):
    def test_every_function_answers_as_the_app_does(self) -> None:
        rng = random.Random(11)
        calls = []
        for name, spec in FUNCTIONS.items():
            for _ in range(60):
                n = argcount(spec, rng)
                args = [draw(rng) for _ in range(n)]
                if name.startswith('transport_'):
                    # the position arguments are fractions of the chain
                    k = 1 if name == 'transport_point' else 2
                    args[-k:] = [rng.choice([rng.random(), 0.0, 1.0, rng.uniform(-0.2, 1.2)]) for _ in range(k)]
                if name == 'percentile':
                    args[0] = rng.choice([0, 25, 50, 75, 100, rng.uniform(-10, 110)])
                calls.append([name, *args])
        js = engine('functions', calls=calls)['results']

        class Ctx:
            t, start_time, end_time = 12.5, 0.0, 1000.0

        bad = []
        for call, want in zip(calls, js):
            name, args = call[0], [number(a) if isinstance(a, str) else a for a in call[1:]]
            spec = FUNCTIONS[name]
            try:
                got = spec['fn'](Ctx, *args) if spec.get('needsContext') else spec['fn'](*args)
                got = float(got)
            except Exception as e:  # noqa: BLE001 - compared with the app's error below
                got = e
            if 'error' in want:
                if not isinstance(got, Exception):
                    bad.append(f'{name}{tuple(args)}: {got} but the app raised {want["error"]}')
                continue
            w = number(want['value'])
            if isinstance(got, Exception) or not close(got, w):
                bad.append(f'{name}{tuple(args)}: {got!r} != {w!r}')
        self.assertEqual(bad, [])


class ErrorFunction(unittest.TestCase):
    """erf and erfc against mpmath's values at 40 digits.

    FunctionParity shows the app computes the same; this shows it is right.
    Near zero erf is Cody's rational approximation: as ``1 - erfc`` it had
    none of its digits there (erf(0) was -1.6e-15 and erf(1e-20) negative).
    """

    REF = [  # x, erf(x), erfc(x)
        (1e-20, 1.1283791670955125e-20, 1.0),
        (-1e-10, -1.1283791670955126e-10, 1.000000000112838),
        (0.3, 0.3286267594591274, 0.6713732405408726),
        (0.46875, 0.49261347321793797, 0.507386526782062),
        (0.5, 0.5204998778130465, 0.4795001221869535),
        (1.0, 0.8427007929497149, 0.15729920705028513),
        (-1.5, -0.9661051464753108, 1.9661051464753108),
        (2.0, 0.9953222650189527, 0.004677734981047266),
        (10.0, 1.0, 2.088487583762545e-45),
    ]

    def test_values(self) -> None:
        for x, e, c in self.REF:
            self.assertLessEqual(abs(erf(x) - e), 3e-15 * abs(e), f'erf({x})')
            self.assertLessEqual(abs(erfc(x) - c), 3e-15 * abs(c), f'erfc({x})')

    def test_zero_sign_and_arrays(self) -> None:
        self.assertEqual((erf(0.0), erfc(0.0)), (0.0, 1.0))
        self.assertEqual(math.copysign(1.0, erf(-0.0)), -1.0)
        for x in (1e-300, 0.1, 0.46875, 0.5, 1.7, 4.0, 9.0):
            self.assertEqual(erf(-x), -erf(x), x)
        xs = [x for x, _, _ in self.REF]
        self.assertEqual(list(erf(np.array(xs))), [erf(x) for x in xs])
        self.assertEqual(list(erfc(np.array(xs))), [erfc(x) for x in xs])


class Powers(unittest.TestCase):
    """``np_power``: numpy 2's power on any numpy, as the compiled path takes it.

    Where the exponent is one value for every element -- a number, a 0-d
    array, one element spread over more -- 2, 0.5 and -1 are a square, a
    square root and a reciprocal; any other exponent, and an exponent per
    element, go to the C library's pow. numpy 1's ``np.power`` never takes the
    short cut, which put the Python path a last bit apart from the compiled
    one for about one argument in a thousand.
    """

    SHORT: Dict[float, Any] = {2.0: lambda x: x * x, 0.5: np.sqrt, -1.0: lambda x: 1.0 / x}

    @classmethod
    def setUpClass(cls) -> None:
        # Numbers the C library's pow takes to other last bits than the short
        # cut, found with an exponent per element, which numpy takes to pow on
        # every numpy; and some whose difference a smooth step keeps.
        pool = np.random.default_rng(5).uniform(0.001, 10, 100_000)
        cls.apart = {e: pool[short(pool) != np.power(pool, np.full(pool.size, e))][:20]
                     for e, short in cls.SHORT.items()}
        square = pool * pool
        cls.smooth = pool[1.0 / (1.0 + square) != 1.0 / (1.0 + np.power(pool, np.full(pool.size, 2.0)))][:20]

    def numbers(self) -> Any:
        if not all(xs.size for xs in self.apart.values()):
            self.skipTest("this C library's pow gives the short cut's bits for every number tried")
        return self.apart.items()

    def same(self, got: Any, want: Any, what: str) -> None:
        got = np.asarray(got, dtype=float)
        want = np.asarray(want, dtype=float)
        self.assertEqual(got.shape, want.shape, what)
        self.assertTrue(np.array_equal(got.view(np.int64), want.view(np.int64)), f'{what}: {got} for {want}')

    def test_one_exponent_for_every_element_takes_the_short_cut(self) -> None:
        for e, xs in self.numbers():
            short = self.SHORT[e](xs)
            self.same(np_power(xs, e), short, f'[n] ^ {e}')
            self.same(np_power(xs, np.array(e)), short, f'[n] ^ 0-d {e}')
            self.same(np_power(xs, np.array([e])), short, f'[n] ^ [{e}]')
            self.same(np_power(xs[::2], e), short[::2], f'[n] strided ^ {e}')
            for x, s in zip(xs[:5], short[:5]):
                self.same(np_power(float(x), e), s, f'{x!r} ^ {e}')
                self.same(np_power(np.array(x), np.array(e)), s, f'0-d {x!r} ^ 0-d {e}')
                self.same(np_power(np.array([x]), e), [s], f'[{x!r}] ^ {e}')
                self.same(np_power(np.array([x]), np.array(e)), [s], f'[{x!r}] ^ 0-d {e}')

    def test_an_exponent_per_element_goes_to_pow(self) -> None:
        for e, xs in self.numbers():
            cpow = np.power(xs, np.full(xs.size, e))
            self.same(np_power(xs, np.full(xs.size, e)), cpow, f'[n] ^ [{e}] * n')
            for x, p in zip(xs[:5], cpow[:5]):
                self.same(np_power(np.array([x]), np.array([e])), [p], f'[{x!r}] ^ [{e}]')
                self.same(np_power(float(x), np.array([e])), [p], f'{x!r} ^ [{e}]')
                self.same(np_power(np.array(x), np.array([e])), [p], f'0-d {x!r} ^ [{e}]')
                self.same(np_power(float(x), np.full(3, e)), [p, p, p], f'{x!r} ^ [{e}] * 3')
                self.same(np_power(np.array([x]), np.full(3, e)), [p, p, p], f'[{x!r}] ^ [{e}] * 3')

    def test_zeros_infinities_types_and_shapes(self) -> None:
        with np.errstate(all='ignore'):
            r = np_power(-0.0, 0.5)  # a square root: -0, where pow gives +0
            self.assertEqual(r, 0.0)
            self.assertTrue(np.signbit(r))
            self.assertTrue(np.isnan(np_power(-np.inf, 0.5)))  # sqrt(-inf), where pow gives +inf
            self.assertTrue(np.isnan(np_power(-4.0, 0.5)))
            self.assertEqual(np_power(0.0, -1.0), np.inf)
            self.assertEqual(np_power(-0.0, -1.0), -np.inf)
            self.assertEqual(np_power(np.inf, -1.0), 0.0)
            self.assertTrue(np.isnan(np_power(np.nan, 2.0)))
        self.assertIsInstance(np_power(3.0, 2.0), np.float64)
        self.assertIsInstance(np_power(np.array(3.0), 0.5), np.float64)
        self.assertEqual(np_power(3, 2.0), 9.0)
        self.assertIsInstance(np_power(3, 2), np.integer)  # whole numbers keep numpy's integer power
        self.assertEqual(np_power(np.array([1 + 2j]), 2.0)[0], -3 + 4j)  # nor is a complex number made real
        self.assertEqual(np_power(np.array([1.5, 2.5]), np.array([2.0])).shape, (2,))
        self.assertEqual(np_power(np.array([1.5, 2.5]), np.array([[2.0]])).shape, (1, 2))
        self.assertEqual(list(np_power(np.array([4.0, 9.0]), 0.5)), [2.0, 3.0])

    @unittest.skipIf(int(np.__version__.split('.')[0]) < 2, 'numpy 1 never takes the short cut in np.power')
    def test_on_numpy_2_it_is_np_power(self) -> None:
        special = np.array([0.0, -0.0, np.inf, -np.inf, np.nan, 1.0, -1.0, 2.0, -2.0, 0.5, -0.5, 5e-324,
                            -5e-324, 1.7976931348623157e308, 1e-300, 1e300, 3.0, 7.25, -7.25])
        xs = np.concatenate([special, *(v[:8] for v in self.apart.values())])
        with np.errstate(all='ignore'):
            for e in (2.0, 0.5, -1.0, 2, -1, 0.0, 1.0, 3.0, -2.0, 1.5, np.inf, -np.inf, np.nan):
                forms = [(xs, e), (xs, np.array(e)), (xs, np.array([e])), (xs[:1], e), (xs[:1], np.array([e])),
                         (xs, np.full(xs.size, e))]
                forms += [(float(x), e) for x in xs] + [(np.array(x), np.array(e)) for x in xs]
                for a, b in forms:
                    want = np.power(a, b)
                    got = np_power(a, b)
                    self.assertIs(type(got), type(want), f'{a!r} ^ {b!r}')
                    self.same(got, want, f'{a!r} ^ {b!r}')

    def test_the_python_path_takes_it(self) -> None:
        for e, xs in self.numbers():
            short = self.SHORT[e](xs)
            writer = CodeWriter()
            y = ('leaf', Leaf('y', np.arange(xs.size)))
            k = ('leaf', Leaf('K', e))
            for tree in (('bin', '^', y, k), ('call', 'power', [y, k])):
                src = writer.expression(tree)
                self.assertIn('np_power(', src)
                self.same(eval(src, {**writer.ns, 'y': xs}), short, src)  # pylint: disable=eval-used
            self.same(js_pow(xs, e), short, f'Math.pow at {e}')
            self.same(FUNCTIONS['power']['fn'](xs, e), short, f'power() at {e}')
        if self.smooth.size:
            self.same(smooth_down(self.smooth, 1.0, 1.0), 1.0 / (1.0 + self.smooth * self.smooth),
                      'smoothDown at steepness 1, a square')


@needs_app
class TableParity(unittest.TestCase):
    def test_tables_read_as_the_app_reads_them(self) -> None:
        rng = random.Random(5)
        cases = []
        for interp in ('linear', 'extrapolate', 'below', 'above', 'nearest'):
            for cyclic in (False, True):
                for n in (1, 2, 5):
                    xs = sorted(rng.choice([0.0, 1.0, 2.0, 2.0, 5.0, rng.uniform(-3, 8)]) for _ in range(n))
                    pts = [[x, rng.uniform(-5, 5)] for x in xs]
                    rng.shuffle(pts)
                    keys = [rng.uniform(-10, 15) for _ in range(20)] + xs + [math.nan]
                    cases.append({'points': pts, 'interpolation': interp, 'cyclic': cyclic, 'keys': keys})
        script = """
            import { makeTable } from %s;
            const cases = JSON.parse(require_stdin());
        """
        del script
        src = (
            "const src = process.argv[1];\n"
            "import(require('url').pathToFileURL(src + '/domain/lookup.js').href).then(({ makeTable }) => {\n"
            "  const cases = JSON.parse(require('fs').readFileSync(0, 'utf8'), (k, v) => v === 'NaN' ? NaN : v);\n"
            "  const out = cases.map((c) => { const t = makeTable(c.points, c); return {\n"
            "    at: c.keys.map((k) => { const v = t.at(k); return Number.isFinite(v) ? v : String(v); }),\n"
            "    slope: c.keys.map((k) => { const v = t.slopeAt(k); return Number.isFinite(v) ? v : String(v); }) }; });\n"
            "  process.stdout.write(JSON.stringify(out));\n"
            "});\n"
        )
        enc = json.dumps(cases).replace('NaN', '"NaN"')
        proc = subprocess.run([NODE, '-e', src, str(SRC)], input=enc, capture_output=True, text=True, check=True)
        js = json.loads(proc.stdout)
        for case, want in zip(cases, js):
            t = Table(case['points'], case['interpolation'], case['cyclic'])
            import numpy as np
            vec = t.at(np.array(case['keys']))
            for k, w, s, v in zip(case['keys'], want['at'], want['slope'], vec):
                with self.subTest(case=case['interpolation'], cyclic=case['cyclic'], key=k):
                    self.assertTrue(close(t.at(k), number(w)), (t.at(k), w))
                    self.assertTrue(close(float(v), number(w)), (v, w))
                    self.assertTrue(close(t.slope_at(k), number(s)), (t.slope_at(k), s))


class Percentile(unittest.TestCase):
    def test_the_standard_definition(self) -> None:
        self.assertEqual(percentile(50, [3, 1, 2]), 2)
        self.assertEqual(percentile(50, [4, 1, 2, 3]), 2.5)
        self.assertEqual(percentile(0, [4, 1, 2, 3]), 1)
        self.assertEqual(percentile(100, [4, 1, 2, 3]), 4)
        self.assertTrue(math.isnan(percentile(101, [1])))
        self.assertAlmostEqual(percentile(25, [1, 2, 3, 4]), 1.5)


class V8Math(unittest.TestCase):
    def test_grid_functions_match_known_v8_values(self) -> None:
        # Values V8 gives, where the platform's libm may not.
        self.assertEqual(jsmath.log(1e5), 11.512925464970229)
        self.assertEqual(jsmath.exp(1.0), 2.718281828459045)
        self.assertEqual(jsmath.log10(1000.0), 3.0)


if __name__ == '__main__':
    unittest.main()
