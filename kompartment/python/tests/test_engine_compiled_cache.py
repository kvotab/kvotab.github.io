"""numba's cache, shared by processes compiling at once (``compiled.guard_numba_cache``).

numba keeps a function's compiled versions in an index and numbered data
files, and adds one with no lock: two processes adding versions of one
function at once can both take a number, and the index then files one
version's types against the other's code. A split run's workers compiling
their parts did that, and a part whose compile found the wrong code went to
the Python path. This package's functions read and write their cache under a
file lock; the tests here hold it to that: processes compiling versions of
one function at once, and a process after them, never find code that is not
what they asked for. A version that several want at once is compiled by one of
them, and the others wait for it. And a generated module's source, which numba
files its code by the time of, is written once.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

from helpers import PACKAGE
from test_engine_compiled import HAVE_NUMBA, needs_numba

if HAVE_NUMBA:
    from kompartment.engine.compiled import CACHE_LOCK_NAME, cache_lock, guard_numba_cache, sources_stamp
    from kompartment.engine.compiled.model import _write

#: A function a process compiles a version of for every number it is called
#: with (numba compiles a number written into the call as a type of its own),
#: in a module named as the generated ones are.
LIB = '''
from numba import njit


@njit(cache=True)
def helper(a, k, j):
    return a[0] * 1000 + k * 10 + j


@njit(cache=True)
def outer(a, k, j):
    return helper(a, k, j) + helper(a, float(k), j)


@njit(cache=True)
def broken(a, k, j):
    return a.nothing_of_the_kind
'''

#: A process asking for every version of it, in an order of its own, once
#: the clock reaches the start it is given: one line for each it could not
#: compile or that came back wrong.
CHILD = '''
import random
import sys
import time

from kompartment.engine.compiled import guard_numba_cache

guard_numba_cache()

import numpy as np
from numba import njit

import kompartment_compiled_cachetest as lib

me, count, start = int(sys.argv[1]), int(sys.argv[2]), float(sys.argv[3])
order = list(range(count))
random.Random(me).shuffle(order)
while time.time() < start:
    time.sleep(0.001)
for k in order:
    ns = {'helper': lib.helper}
    exec(f'def caller(a):\\n    return helper(a, {k}, {k % 3})\\n', ns)
    try:
        got = njit(ns['caller'])(np.ones(1))
    except Exception as e:
        print('failed', k, type(e).__name__, flush=True)
        continue
    if got != 1000 + 10 * k + k % 3:
        print('wrong', k, got, flush=True)
'''


#: A process asking for one version of a function, once the clock reaches the
#: start it is given: whether it compiled it or loaded it, what came back, and
#: how its time is told apart (``Stretch``) -- the function's own work a tenth of a
#: second of it, and a tenth asleep.
ONE = '''
import json
import sys
import time

from kompartment.engine.compiled import Stretch, busy_ms, guard_numba_cache

guard_numba_cache()

import numpy as np
from numba import njit

import kompartment_compiled_cachetest as lib

name, start = sys.argv[1], float(sys.argv[2])
fn = getattr(lib, name)
before = busy_ms()
while time.time() < start:
    time.sleep(0.001)
spent = Stretch()
try:
    got = float(fn(np.ones(1), 2, 3))
except Exception as e:
    got = type(e).__name__
time.sleep(0.1)
until = time.process_time() + 0.1
while time.process_time() < until:
    pass
spent.read()
print(json.dumps({'got': got, 'compiled': sum(fn.stats.cache_misses.values()), 'loaded': sum(fn.stats.cache_hits.values()),
                  'ms': spent.ms, 'compiled_ms': spent.compiled_ms, 'loaded_ms': spent.loaded_ms,
                  'worked_ms': spent.worked_ms, 'busy_ms': busy_ms() - before}))
'''


def can_lock(directory: str, how: str) -> bool:
    """Whether another process can take the directory's lock ``how``
    (LOCK_SH or LOCK_EX) at once."""
    code = ('import fcntl, os, sys\n'
            f'fd = os.open(os.path.join({directory!r}, {CACHE_LOCK_NAME!r}), os.O_RDWR | os.O_CREAT)\n'
            f'try:\n    fcntl.flock(fd, fcntl.{how} | fcntl.LOCK_NB)\n'
            'except BlockingIOError:\n    sys.exit(1)\n')
    return subprocess.run([sys.executable, '-c', code], timeout=60).returncode == 0


@needs_numba
@unittest.skipUnless(os.name == 'posix', 'the lock is POSIX only')
class Guarded(unittest.TestCase):
    def test_this_packages_functions_and_no_others(self) -> None:
        from numba import njit
        from numba.core import caching

        from kompartment.engine.compiled import runtime
        guard_numba_cache()
        ours = type(runtime.history_hold._cache._cache_file)
        self.assertIsNot(ours, caching.IndexDataCacheFile)
        self.assertTrue(issubclass(ours, caching.IndexDataCacheFile))

        def elsewhere(x):  # pragma: no cover - never compiled, only given a cache
            return x

        elsewhere.__module__ = 'someone_else'
        cache = njit(cache=True)(elsewhere)._cache
        theirs = cache._cache_file
        self.assertIs(type(theirs), caching.IndexDataCacheFile)
        # Filed by numba's own stamp alone, whatever numba makes that: 0.62
        # stamps a source by its time and size, a tuple, and 0.68 by a hash of
        # it. This asked for "not a tuple", which held for the second only.
        self.assertEqual(theirs._source_stamp, cache._impl.locator.get_source_stamp())
        # And ours by numba's stamp and the engine's sources together.
        mine = runtime.history_hold._cache
        self.assertEqual(mine._cache_file._source_stamp, (mine._impl.locator.get_source_stamp(), sources_stamp()))

    def test_filed_by_every_source_the_code_is_built_from(self) -> None:
        # numba files a function's code by its own module's source, and builds
        # into it the code of what it calls in other modules: runtime's
        # far-field refresh carries farfield.py's. A change to farfield.py
        # alone left the old code in it -- and in every model compiled after
        # -- so this package's functions are filed by the engine's sources too.
        from kompartment.engine.compiled import farfield, runtime
        for fn in (runtime.farf_refresh, runtime.recorder_store, farfield.refresh):
            stamp = fn._cache._cache_file._source_stamp
            with self.subTest(fn=fn.__name__):
                self.assertIsInstance(stamp, tuple)
                self.assertEqual(stamp[1], sources_stamp())
        self.assertRegex(sources_stamp(), r'^[0-9a-f]{16}$')

    def test_readers_share_it_and_a_writer_has_it_alone(self) -> None:
        with tempfile.TemporaryDirectory() as d:
            with cache_lock(d, shared=False):
                self.assertFalse(can_lock(d, 'LOCK_SH'))
                # A thread holding it takes it again at once (a load can import a module that compiles).
                with cache_lock(d, shared=True):
                    pass
            with cache_lock(d, shared=True):
                self.assertTrue(can_lock(d, 'LOCK_SH'))
                self.assertFalse(can_lock(d, 'LOCK_EX'))
            self.assertTrue(can_lock(d, 'LOCK_EX'))
        # A directory not yet made has nothing to read: not locked, not made.
        with tempfile.TemporaryDirectory() as d:
            missing = os.path.join(d, 'not yet')
            with cache_lock(missing, shared=True):
                pass
            self.assertFalse(os.path.exists(missing))

    def test_processes_compiling_one_function_at_once(self) -> None:
        processes, versions = 10, 60
        with tempfile.TemporaryDirectory() as d:
            with open(os.path.join(d, 'kompartment_compiled_cachetest.py'), 'w', encoding='utf-8') as f:
                f.write(LIB)
            env = {**os.environ, 'PYTHONPATH': os.pathsep.join([str(PACKAGE), d])}

            def start(me: int, at: float) -> subprocess.Popen:
                return subprocess.Popen([sys.executable, '-c', CHILD, str(me), str(versions), str(at)],
                                        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env)

            at = time.time() + 3.0
            said = []
            for p in [start(i, at) for i in range(processes)]:
                out, err = p.communicate(timeout=600)
                self.assertEqual(p.returncode, 0, err[-2000:])
                said += out.split('\n')
            self.assertEqual([s for s in said if s], [], 'compiling at once')
            # And what they left: every version, as a process after them finds it.
            p = start(processes, 0.0)
            out, err = p.communicate(timeout=600)
            self.assertEqual(p.returncode, 0, err[-2000:])
            self.assertEqual(out.split(), [], 'read afterwards')
            self.assertTrue(os.path.isfile(os.path.join(d, '__pycache__', CACHE_LOCK_NAME)))


@needs_numba
@unittest.skipUnless(os.name == 'posix', 'the turns are POSIX only')
class Turns(unittest.TestCase):
    """Processes that want one version of a function at the same time."""

    def asked(self, d: str, name: str, processes: int) -> list:
        """What each of so many processes says that ask at once."""
        path = os.path.join(d, 'kompartment_compiled_cachetest.py')
        if not os.path.exists(path):
            with open(path, 'w', encoding='utf-8') as f:
                f.write(LIB)
        env = {**os.environ, 'PYTHONPATH': os.pathsep.join([str(PACKAGE), d])}
        env.pop('NUMBA_CACHE_DIR', None)   # beside the module, where it is looked at below
        at = time.time() + (3.0 if processes > 1 else 0.0)
        said = []
        for p in [subprocess.Popen([sys.executable, '-c', ONE, name, str(at)], stdout=subprocess.PIPE,
                                   stderr=subprocess.PIPE, text=True, env=env) for _ in range(processes)]:
            out, err = p.communicate(timeout=600)
            self.assertEqual(p.returncode, 0, err[-2000:])
            said.append(json.loads(out))
        left = [x for x in os.listdir(os.path.join(d, '__pycache__')) if x.endswith('.turn')]
        self.assertEqual(left, [])
        return said

    def test_one_compiles_it_and_the_others_wait_and_load_it(self) -> None:
        with tempfile.TemporaryDirectory() as d:
            said = self.asked(d, 'outer', 6)
            self.assertEqual({x['got'] for x in said}, {2046.0})
            self.assertEqual(sorted(x['compiled'] for x in said), [0, 0, 0, 0, 0, 1])
            self.assertEqual(sorted(x['loaded'] for x in said), [0, 1, 1, 1, 1, 1])
            # Waiting for another to compile it is time spent on compiling, not on the work.
            self.assertTrue(all(x['compiled_ms'] > 0 for x in said), said)
            # A process after them loads it, and its time is told apart.
            (after,) = self.asked(d, 'outer', 1)
            self.assertEqual((after['compiled'], after['loaded'], after['compiled_ms']), (0, 1, 0))
            self.assertGreater(after['loaded_ms'], 0)

    def test_what_compiling_takes_is_told_from_the_work(self) -> None:
        with tempfile.TemporaryDirectory() as d:
            (first,) = self.asked(d, 'outer', 1)
            self.assertEqual((first['compiled'], first['loaded_ms']), (1, 0))
            self.assertGreater(first['compiled_ms'], first['worked_ms'] / 2)
            # The tenth of a second it worked, and not the one it slept.
            self.assertGreaterEqual(first['worked_ms'], 90)
            self.assertLess(first['worked_ms'], first['ms'] - first['compiled_ms'] - 90)
            self.assertGreaterEqual(first['busy_ms'], first['worked_ms'] - 1)
            self.assertLess(first['busy_ms'], first['ms'] - first['compiled_ms'] + 50)

    def test_what_will_not_compile_is_each_ones_own_to_say(self) -> None:
        with tempfile.TemporaryDirectory() as d:
            said = self.asked(d, 'broken', 3)
            self.assertEqual({x['got'] for x in said}, {'TypingError'})

    def test_a_turn_is_one_processes_until_it_is_given_back_or_its_process_goes(self) -> None:
        from kompartment.engine import compiled
        with tempfile.TemporaryDirectory() as d:
            mine = compiled._take_turn(d, 'one')
            self.assertIsNotNone(mine)
            holds = ('import sys, time\nfrom kompartment.engine.compiled import _take_turn\n'
                     f'print(_take_turn({d!r}, sys.argv[1]) is not None, flush=True)\ntime.sleep(600)\n')
            env = {**os.environ, 'PYTHONPATH': str(PACKAGE)}

            def start(what: str) -> subprocess.Popen:
                p = subprocess.Popen([sys.executable, '-c', holds, what], stdout=subprocess.PIPE, text=True, env=env)
                self.addCleanup(p.stdout.close)
                self.addCleanup(p.wait)
                self.addCleanup(p.kill)
                return p

            # Another function's is another turn; this one's is waited for, and then there is nothing left to do.
            self.assertEqual(start('two').stdout.readline().strip(), 'True')
            waiting = start('one')
            time.sleep(1.0)
            compiled._end_turn(mine)
            self.assertEqual(waiting.stdout.readline().strip(), 'False')
            # One whose process is killed is free again.
            other = start('one')
            self.assertEqual(other.stdout.readline().strip(), 'True')
            got = []
            waits = threading.Thread(target=lambda: got.append(compiled._take_turn(d, 'one')))
            waits.start()
            waits.join(0.5)
            self.assertTrue(waits.is_alive())
            other.kill()
            waits.join(30)
            self.assertEqual(got, [None])
            # And one that is held too long is not waited for.
            third = start('one')
            self.assertEqual(third.stdout.readline().strip(), 'True')
            with mock.patch.object(compiled, 'COMPILE_WAIT_S', 0.1):
                self.assertIsNone(compiled._take_turn(d, 'one'))
            # Nor is there one where there can be no lock.
            self.assertIsNone(compiled._take_turn(os.path.join(d, 'kompartment.txt', 'x'), 'one')
                              if Path(d, 'kompartment.txt').write_text('a file') else None)


@needs_numba
class Source(unittest.TestCase):
    def test_written_once_and_kept(self) -> None:
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / 'km_test.py'
            _write(path, b'x = 1\n')
            os.utime(path, ns=(10**18, 10**18))
            # The same source again leaves the file as it is, its time included.
            _write(path, b'x = 1\n')
            self.assertEqual(path.stat().st_mtime_ns, 10**18)
            # Another is put in its place.
            _write(path, b'x = 2\n')
            self.assertEqual(path.read_bytes(), b'x = 2\n')
            self.assertEqual(sorted(os.listdir(d)), ['km_test.py'])


if __name__ == '__main__':
    unittest.main()
