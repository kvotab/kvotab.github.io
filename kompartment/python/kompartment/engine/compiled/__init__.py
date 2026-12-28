"""The compiled path: a model's derivative and the solver's loop compiled
with numba, so that a run returns to Python only when it ends.

* :mod:`.model` compiles a built model -- its derivative, what its recorders
  and discrete events do at each step, its algebra for the results -- into
  functions of fixed signature, cached on disk by their code;
* :mod:`.runtime` holds what that code calls: every function of the
  language, the lookup tables, the recorders' histories; :mod:`.farfield`
  the rates of a far-field path whose settings move, worked out again as
  they move;
* :mod:`.solvers` holds the NDF, Rosenbrock (2,3) and Dormand-Prince loops,
  and :mod:`.julia` that of the Julia-derived methods and the switch between
  them (with :mod:`.krylov`, GMRES, under the MPL 2.0 as the Python port it
  compiles is), ports of ``engine/solvers`` with the same arithmetic, events
  located as they locate them, compiled once for every model;
* :mod:`.run` and :mod:`.julia_run` drive a run on those loops -- or, for
  SciPy's solvers, which keep their own loop in Python, on that loop, given
  the compiled model.

Every model takes the path, and a compiled run takes the same steps as the
Python path, to the last bit. A few things are worked out in Python and
called back from the compiled code: LAPACK, for a dense matrix past 200
states, an analytic Jacobian, progress, and a far-field path worked out
semi-analytically (its history and step are the Python path's, worked out by
numba kernels of their own in :mod:`kompartment.engine.farfield_semi`).
numba is optional; without it there is only the Python path.

What numba compiles is cached on disk by every process that compiles it,
under a lock (:func:`guard_numba_cache`), and one process at a time compiles
a function that others are waiting for (:func:`_take_turn`).
"""


import contextlib
import functools
import hashlib
import os
import re
import sys
import threading
import time
from pathlib import Path
from typing import Any, Iterator, List, Optional


def cache_root() -> Path:
    """The directory this package keeps what it works out for later runs in:
    ``KOMPARTMENT_CACHE``, else the user's cache directory (compiled models
    in ``compiled/`` under it)."""
    base = os.environ.get('KOMPARTMENT_CACHE')
    if base:
        return Path(base)
    if sys.platform == 'darwin':
        return Path.home() / 'Library' / 'Caches' / 'kompartment'
    return Path(os.environ.get('XDG_CACHE_HOME') or Path.home() / '.cache') / 'kompartment'


# --- numba's cache, shared by processes ---------------------------------------------------------
# numba keeps a function's compiled versions in one index file and numbered
# data files beside it, and adds one by reading the index, taking the first
# free number, and writing the index and then the data -- with no lock. Two
# processes adding versions of one function at once (a split run's workers
# compiling their parts) can both take a number, and the index then files one
# version's types against the other's code. A process that loads it gets code
# for other types and fails to compile its caller (a TypingError, which sent
# the part to the Python path), as does one that reads an index entry before
# its data is written. So this package's functions read and write their cache
# under a file lock: shared to read, sole to write.
#
# And numba files a function's code by its own module's source alone, while
# building into it the code of what it calls in other modules and the
# constants it imports from them: runtime's far-field refresh carries
# farfield.py's code, and every generated module runtime's. A change to
# farfield.py alone left the old code in both. So this package's functions
# are filed by their engine's sources as well (:func:`sources_stamp`).
#
# And processes that need the same function at once -- a split run's, whose
# parts share the model's code, or a sample's -- each found it missing and
# each compiled it: ten processes a minute of work each where one would have
# done, and after an update, when the solvers' loops themselves are compiled
# anew, two minutes each. So the first of them compiles it, and the others
# wait for that and load it (:func:`_take_turn`).

#: The lock's file, in each cache directory it guards.
CACHE_LOCK_NAME = '.kompartment.lock'
#: How long, in seconds, a process waits for another that is compiling the
#: function it needs, before it compiles that itself: longer than any
#: compilation takes, and there for a process that is stopped but not gone.
COMPILE_WAIT_S = 900.0
_GUARDED = [False]
_HELD = threading.local()
_STAMP: List[str] = []
#: What this process has spent on having this package's functions compiled --
#: compiling them, or waiting for another process that does -- and on loading
#: compiled ones from the cache: seconds by the clock, seconds of processor
#: time, for the one and for the other (:class:`Stretch`).
_SPENT = [0.0, 0.0, 0.0, 0.0]


def sources_stamp() -> str:
    """A hash of every source the compiled code is built from: the engine's
    modules (this package among them, and the functions and settings whose
    constants it imports) and the statistics' (the error function's
    coefficients)."""
    if not _STAMP:
        engine = Path(__file__).resolve().parent.parent
        h = hashlib.sha256()
        for root in (engine, engine.parent / 'stats'):
            for path in sorted(root.rglob('*.py')):
                try:
                    data = path.read_bytes()
                except OSError:
                    continue
                h.update(path.relative_to(engine.parent).as_posix().encode())
                h.update(data)
        _STAMP.append(h.hexdigest()[:16])
    return _STAMP[0]


def guard_numba_cache() -> None:
    """Files every numba cache this package's code makes (its modules and the
    generated ones) by :func:`sources_stamp` as well as by numba's own stamp,
    puts their reads and writes under :func:`cache_lock`, and has one process
    at a time compile a function that is not in the cache
    (:func:`_take_turn`). Called by each module that compiles, before its
    first function; does nothing a second time, without numba, or with a
    numba whose cache is not the one this knows. Without ``fcntl`` (Windows)
    the files are not locked, and every process compiles what it misses."""
    if _GUARDED[0]:
        return
    _GUARDED[0] = True
    try:
        from numba.core import caching
    except ImportError:
        return
    try:
        import fcntl  # noqa: F401 - the lock this uses
        lock = True
    except ImportError:
        lock = False
    plain = getattr(caching, 'IndexDataCacheFile', None)
    cache = getattr(caching, 'Cache', None)
    if plain is None or cache is None or not all(callable(getattr(plain, n, None)) for n in ('load', 'save')):
        return

    class Locked(plain):  # type: ignore[misc, valid-type]
        def _look(self, key: Any) -> Any:
            with cache_lock(self._cache_path, shared=True):
                return super().load(key)

        def load(self, key: Any) -> Any:
            found = self._look(key)
            turns = _turns()
            if found is not None or not turns or turns[-1][0] is not self:
                return found
            # Not in the cache, and about to be compiled: by one process, the
            # others waiting for it. Looked for again either way, since
            # another may have compiled it between the look and the lock.
            _HELD.missed = True
            turn = _take_turn(self._cache_path, f'{self._index_name} {key!r}')
            found = self._look(key)
            if turn is not None:
                if found is None:
                    turns[-1][1].append(turn)   # held until it is compiled and saved
                else:
                    _end_turn(turn)
            return found

        def save(self, key: Any, data: Any) -> Any:
            with cache_lock(self._cache_path, shared=False):
                return super().save(key, data)

    made = cache.__init__

    def __init__(self: Any, py_func: Any, *args: Any, **kwargs: Any) -> None:
        made(self, py_func, *args, **kwargs)
        f = getattr(self, '_cache_file', None)
        if _own(py_func) and type(f) is plain and hasattr(f, '_source_stamp'):
            f._source_stamp = (f._source_stamp, sources_stamp())
            if lock:
                f.__class__ = Locked

    cache.__init__ = __init__
    _time_compiling(Locked if lock else None)


def _own(py_func: Any) -> bool:
    """Whether a function is this package's, or one it generated."""
    module = getattr(py_func, '__module__', None) or ''
    return module == 'kompartment' or module.startswith(('kompartment.', 'kompartment_compiled_'))


class Stretch:
    """A stretch of work timed, from when this is made, with what it spends on
    compiled code told apart: compiling is paid once, by whichever process
    comes first, and loading what is compiled once in every process, where
    the work itself is there every time.

    ``ms`` is the stretch by the clock; ``compiled_ms`` what compiling took of
    it, waiting for another process to compile included; ``loaded_ms`` what
    loading compiled code took; ``worked_ms`` the rest -- the processor time
    of it, where that is less: on a machine with other work, a process that
    waits for a core is not a slower one. (It is more where a library works
    on several threads.) With a numba :func:`guard_numba_cache` does not know
    the rest is all of it."""

    def __init__(self) -> None:
        self._from = (time.perf_counter(), time.process_time(), *_SPENT)

    def read(self) -> 'Stretch':
        wall, cpu, compiled, compiled_cpu, loaded, loaded_cpu = (
            1000 * (b - a) for a, b in zip(self._from, (time.perf_counter(), time.process_time(), *_SPENT)))
        self.ms = wall
        self.compiled_ms = compiled
        self.loaded_ms = loaded
        self.worked_ms = max(0.0, min(wall - compiled - loaded, cpu - compiled_cpu - loaded_cpu))
        return self


def busy_ms() -> float:
    """The processor time this process has used since it started, without
    compiling: what it took to start and to load, with what it has done since."""
    return 1000 * (time.process_time() - _SPENT[1])


def _time_compiling(locked: Any) -> None:
    """Counts what numba's ``Dispatcher.compile`` takes for this package's
    functions (:class:`Stretch`; one compiled while another is, as part of
    that), and ends the turn a function of ``locked`` caches took there
    (:func:`_take_turn`), compiled or not. Without a lock (``locked`` None)
    what is loaded is not told from what is compiled, and all of it counts as
    compiled."""
    from numba.core.dispatcher import Dispatcher
    plain = getattr(Dispatcher, 'compile', None)
    if not callable(plain):
        return

    @functools.wraps(plain)
    def compile(self: Any, sig: Any) -> Any:  # noqa: A001 - numba's name for it
        if not _own(getattr(self, 'py_func', None)):
            return plain(self, sig)
        turns = _turns()
        file = getattr(getattr(self, '_cache', None), '_cache_file', None)
        turns.append((file if locked is not None and type(file) is locked else None, []))
        outermost = len(turns) == 1
        if outermost:
            _HELD.missed = locked is None
            wall, cpu = time.perf_counter(), time.process_time()
        try:
            return plain(self, sig)
        finally:
            for turn in turns.pop()[1]:
                _end_turn(turn)
            if outermost:
                kind = 0 if _HELD.missed else 2
                _SPENT[kind] += time.perf_counter() - wall
                _SPENT[kind + 1] += time.process_time() - cpu

    Dispatcher.compile = compile


def _turns() -> List[Any]:
    """The functions this thread is having compiled, the innermost last: each
    one's cache file and the turns it has taken."""
    held = getattr(_HELD, 'turns', None)
    if held is None:
        held = _HELD.turns = []
    return held


def _take_turn(directory: str, what: str) -> Any:
    """This process's turn to compile ``what`` (a function for some types)
    into the cache in ``directory``: the lock on a file of its own, taken at
    once where nobody has it, for :func:`_end_turn` to give back. Where
    another process has it, None, once that is done with it -- after which
    ``what`` is in the cache, or could not be compiled there, or not kept,
    and then every process that waited goes on to try for itself, all at once
    as if there were no turns. None too where there can be no lock: a
    directory that is not writable, a file system without them.

    No two processes can wait for each other: one that has a turn waits only
    for functions its own calls, and none of them calls back."""
    import fcntl
    path = os.path.join(directory, f'.{hashlib.sha256(what.encode()).hexdigest()[:24]}.turn')
    try:
        os.makedirs(directory, exist_ok=True)
        fd = os.open(path, os.O_RDWR | os.O_CREAT, 0o666)
    except OSError:
        return None
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return fd, path
    except BlockingIOError:
        until = time.monotonic() + COMPILE_WAIT_S
        while time.monotonic() < until:
            time.sleep(0.02)
            try:
                fcntl.flock(fd, fcntl.LOCK_SH | fcntl.LOCK_NB)   # shared, so that all who wait go on together
                break
            except BlockingIOError:
                continue
            except OSError:
                break
    except OSError:
        pass
    os.close(fd)
    return None


def _end_turn(turn: Any) -> None:
    """Gives a turn back, and takes its file away."""
    fd, path = turn
    try:
        os.unlink(path)
    except OSError:
        pass
    os.close(fd)


@contextlib.contextmanager
def cache_lock(directory: str, shared: bool) -> Iterator[None]:
    """A cache directory's lock while the block runs: ``shared`` to read,
    sole to write. Taken once by a thread, which a load can come back to (it
    can import a module that compiles); not taken where it cannot be (a
    directory not yet made, which has nothing to read, or one that is not
    writable)."""
    import fcntl
    held = getattr(_HELD, 'dirs', None)
    if held is None:
        held = _HELD.dirs = set()
    if directory in held:
        yield
        return
    try:
        fd = os.open(os.path.join(directory, CACHE_LOCK_NAME), os.O_RDWR | os.O_CREAT, 0o666)
    except OSError:
        fd = -1
    if fd < 0:
        yield
        return
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_SH if shared else fcntl.LOCK_EX)
        except OSError:
            pass
        held.add(directory)
        try:
            yield
        finally:
            held.discard(directory)
    finally:
        os.close(fd)


#: The oldest numba whose compiled loops this package runs. A model's error
#: inside compiled code -- a transport position below zero, a lookup with no
#: x value -- reaches the solver's loop through a first-class function call,
#: and numba 0.60 drops it there: it prints "Exception ignored" and the loop
#: goes on with whatever the call left, so a run that should have stopped at
#: the error ran on to its end. 0.62 and 0.68 hand it on; 0.61 was not tried.
#: The compiled model's own functions, called from Python, hand their errors
#: on whatever the version, so with an older numba a solver's loop stays in
#: Python, on the compiled model where the solver has a Python loop to run it
#: on (see ``run.prepare``).
LOOP_NUMBA = (0, 62)


def loop_refusal(version: Optional[str] = None) -> Optional[str]:
    """Why the installed numba (or ``version``) cannot run the compiled
    loops, or None when it can -- or when there is no numba, which the
    runner says in its own words."""
    if version is None:
        try:
            import numba
        except ImportError:
            return None
        version = str(getattr(numba, '__version__', '0'))
    parts = [int(x) for x in re.findall(r'\d+', version)[:2]] + [0, 0]
    if (parts[0], parts[1]) >= LOOP_NUMBA:
        return None
    return (f'numba {version} drops an error a model raises inside a compiled loop, and the run would '
            f'go on past it, so the loop stays in Python (numba {LOOP_NUMBA[0]}.{LOOP_NUMBA[1]} or later '
            'compiles it)')


#: The solvers whose compiled form is their compiled loop alone (``run.CompiledRun``):
#: under a numba that runs no compiled loop they keep to the Python path.
LOOP_SOLVERS = ('ndf', 'ros23', 'dp45')


def compiles(solver_id: str) -> bool:
    """Whether a run of ``solver_id`` asked to compile takes the compiled path
    with the numba this Python has: not without numba, and not for
    :data:`LOOP_SOLVERS` under a numba :func:`loop_refusal` refuses (the
    Julia-derived methods keep the compiled model there, and SciPy's always
    run their own loop on it). A model the compiler declines is another
    matter, found when it is built."""
    import importlib.util
    if importlib.util.find_spec('numba') is None:
        return False
    return not (solver_id in LOOP_SOLVERS and loop_refusal() is not None)


class NotCompiled(Exception):
    """This model, or this run of it, is not one the compiled path takes.

    Here rather than beside the compiler so that the runner can catch it on
    a Python without numba, where the rest of this package cannot be imported.
    """


class CompiledFailure(Exception):
    """What compiled code raises where the Python code raises: ``args`` are a
    code (one of the ``FAIL_`` numbers below) and the numbers its message
    needs. :func:`python_error` turns it into the exception the Python path
    raises at the same point, with the same message."""


FAIL_TRANSPORT_BELOW = 1      # the position
FAIL_TRANSPORT_ABOVE = 2      # the position
FAIL_RANGE_START = 3          # where the range starts
FAIL_RANGE_END = 4            # where the range ends
FAIL_INTERPOLATION_ARGS = 5   # how many values follow the lookup value
FAIL_LOOKUP_NO_X = 6
FAIL_PYTHON = 7               # the callback into Python raised; the model's callback holds the exception


def python_error(e: CompiledFailure) -> Exception:
    """The Python path's exception for a :class:`CompiledFailure`."""
    from ...jsonio import js_number as _js_number
    code = int(e.args[0]) if e.args else 0
    a = float(e.args[1]) if len(e.args) > 1 else 0.0
    if code == FAIL_TRANSPORT_BELOW:
        from ..functions import TransportRangeError
        return TransportRangeError(f'transport operation: the position {_js_number(a)} is lower than zero')
    if code == FAIL_TRANSPORT_ABOVE:
        from ..functions import TransportRangeError
        return TransportRangeError(f'transport operation: the position {_js_number(a)} is higher than one')
    if code == FAIL_RANGE_START:
        from ..functions import TransportRangeError
        return TransportRangeError(f'transport operation: the range starts at {_js_number(a)}, '
                                   'which is lower than zero')
    if code == FAIL_RANGE_END:
        from ..functions import TransportRangeError
        return TransportRangeError(f'transport operation: the range ends at {_js_number(a)}, '
                                   'which is higher than one')
    if code == FAIL_INTERPOLATION_ARGS:
        from ..lookup import LookupError_
        return LookupError_(f'interpolation needs a lookup value and then x, y pairs; got {int(a)} value(s) '
                            'after it')
    if code == FAIL_LOOKUP_NO_X:
        from ..lookup import LookupError_
        return LookupError_('A lookup point has no x value')
    return RuntimeError(f'compiled code failed with code {code} {e.args[1:]}')
