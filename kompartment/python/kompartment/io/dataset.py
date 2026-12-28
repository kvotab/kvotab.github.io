"""A model and the run it produced, in one archive, as Kompartment writes one.

A port of the application's ``src/io/dataset.js`` -- *Save with results* and
opening such a file again -- so an archive written from Python opens in the
application as a live run, and one the application wrote opens here::

    import kompartment as kp
    from kompartment.io import dataset

    res = kp.load('biosphere.json').run()
    dataset.write_dataset(res, 'biosphere-results.zip')

    again = dataset.load_results('biosphere-results.zip')   # a live Results
    again['Dose [I-129]']

**What is kept is the state vector, not the series**: every other series is
worked out from ``(t, y)`` on demand, so a reopened run answers every
question a fresh one does. The archive is the ZIP a compressed save writes,
with the run beside the model::

    <name>.json          the model
    results/meta.json    the run report, the run log, the layout signature, the lengths
    results/t.f64        the output times
    results/y.f64        the state vector at each of them, time-major
    results/held.i32     per state, how many steps the zero-floor moved it
    results/mem.f64      the histories of the blocks that remember

The **layout signature** says what every number in ``y`` is -- every state and
every recorder slot by name and offset -- and a stored run is refused against
a system whose signature differs, since the numbers would read as plausible
values against the wrong labels.

The archive is laid out as the application lays it out (the ZIP writer is
:mod:`kompartment.io.xlsx`'s port of the application's); with
``compress=False`` every entry is stored and the file is the application's to
the byte, as it is when the platform cannot compress.

Two things differ from a run's own record, by necessity: the Python engine
names some of its statistics and its timings in snake case, and they are
written under the application's names (``solverPoints``, ``thinnedBy``,
``stepsBy``, ``krylovIters``, ``buildMs``, ``solveMs``, ``totalMs``), so that
the application reads them as its own.
"""

from __future__ import annotations

import datetime as _dt
import json
import math
import numbers
import re
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional, Sequence, Union

import numpy as np

from ..errors import KompartmentError
from ..jsonio import dumps, slug
from ..modelshape import check_shape
from .csv import is_js_boolean, js_string, js_to_number
from .xlsx import _zip
from .zipread import unzip as _read_zip

__all__ = ['FORMAT', 'DIR', 'META', 'DatasetError', 'layout_signature', 'dataset_entries', 'is_dataset',
           'read_dataset', 'rows_of', 'restore_results', 'describe_dataset', 'unzip', 'dataset_archive',
           'write_dataset', 'read_archive', 'load_results', 'SAMPLE_DIR', 'SAMPLE_FORMAT', 'sample_entries',
           'sample_archive', 'write_sample_archive', 'read_sample', 'sample_results', 'load_sample']

#: Bumped only for a change that an older reader could not make sense of.
FORMAT = 1

#: Where the run lives inside the archive.
DIR = 'results/'
META = f'{DIR}meta.json'
_T = f'{DIR}t.f64'
_Y = f'{DIR}y.f64'
_HELD = f'{DIR}held.i32'
_MEM = f'{DIR}mem.f64'

#: The most a whole archive may expand to, as the application's reader allows.
MAX_INFLATED = 256 * 1024 * 1024

#: Where a probabilistic run lives inside the archive, when it carries one
#: (``SAMPLE_DIR`` in the application's src/io/dataset.js).
SAMPLE_DIR = f'{DIR}sample/'
_SAMPLE_META = f'{SAMPLE_DIR}meta.json'
_SAMPLE_T = f'{SAMPLE_DIR}t.f64'
_SAMPLE_DRAWS = f'{SAMPLE_DIR}draws.f64'
_SAMPLE_RAN = f'{SAMPLE_DIR}ran.u8'

#: The sample's own format, bumped only as ``FORMAT`` is.
SAMPLE_FORMAT = 1

#: The Python engine's names for what the application calls otherwise.
_STATS_NAMES = {'solver_points': 'solverPoints', 'thinned_by': 'thinnedBy', 'steps_by': 'stepsBy',
                'krylov_iters': 'krylovIters'}
_TIMING_NAMES = {'build_ms': 'buildMs', 'solve_ms': 'solveMs', 'total_ms': 'totalMs'}

_DEFAULT = object()


class DatasetError(KompartmentError, ValueError):
    """An archive whose run cannot be read: damaged, from a newer version, or
    not a description of the model it is read against."""


# --- JavaScript's rules, where Python's differ ----------------------------------------------

def _prop(obj: Any, name: str, default: Any = None) -> Any:
    """``obj.name`` for an object or a dictionary."""
    if isinstance(obj, Mapping):
        return obj.get(name, default)
    return getattr(obj, name, default)


def _truthy(v: Any) -> bool:
    """JavaScript's ToBoolean: an object or array is true however empty."""
    if v is None:
        return False
    if is_js_boolean(v):
        return bool(v)
    if isinstance(v, numbers.Real):
        return not (v == 0 or v != v)
    if isinstance(v, str):
        return v != ''
    return True


def _utf8(s: str) -> bytes:
    """``TextEncoder``: UTF-8, a lone surrogate written as U+FFFD."""
    try:
        return s.encode('utf-8')
    except UnicodeEncodeError:
        return s.encode('utf-16-le', 'surrogatepass').decode('utf-16-le', 'replace').encode('utf-8')


def _decode(b: bytes) -> str:
    """``new TextDecoder().decode(b)``: UTF-8, bad bytes replaced, a BOM dropped."""
    s = bytes(b).decode('utf-8', 'replace')
    return s[1:] if s.startswith('﻿') else s


def _no_constant(name: str) -> Any:
    raise ValueError(f'Unexpected token {name[0]} in JSON')


def _json_parse(text: str) -> Any:
    """``JSON.parse``: NaN and Infinity are not JSON."""
    return json.loads(text, parse_constant=_no_constant)


def _plain(v: Any) -> Any:
    """A value as ``JSON.stringify`` sees it: numpy's numbers as numbers, a
    typed array as the object of numbered keys it stringifies to, a function
    dropped (``_DEFAULT`` marks it)."""
    if v is None or isinstance(v, (str, bool)):
        return v
    if is_js_boolean(v):
        return bool(v)
    if isinstance(v, numbers.Integral):
        return int(v)
    if isinstance(v, numbers.Real):
        return float(v)
    if isinstance(v, Mapping):
        out = {}
        for k, x in v.items():
            p = _plain(x)
            if p is not _DEFAULT:
                out[k if isinstance(k, str) else js_string(k)] = p
        return out
    if isinstance(v, (list, tuple)):
        return [None if p is _DEFAULT else p for p in (_plain(x) for x in v)]
    if isinstance(v, np.ndarray):
        return {str(i): _plain(x) for i, x in enumerate(v.reshape(-1).tolist())}
    if callable(v):
        return _DEFAULT
    return {}


def _stringify(value: Any) -> str:
    """``JSON.stringify(value, null, 2)``."""
    return dumps(_plain(value), 2)


def _locale(v: Any) -> str:
    """``v.toLocaleString()`` as an en-US page writes it: grouped in threes, at
    most three decimals."""
    if isinstance(v, str):
        return v
    if v is None or is_js_boolean(v) or not isinstance(v, numbers.Real):
        return js_string(v)
    x = float(v)
    if math.isnan(x):
        return 'NaN'
    if math.isinf(x):
        return '∞' if x > 0 else '-∞'
    d = Decimal(repr(abs(x))).quantize(Decimal('0.001'), rounding=ROUND_HALF_UP)
    whole, _, frac = f'{d:f}'.partition('.')
    frac = frac.rstrip('0')
    text = f'{int(whole):,}' + (f'.{frac}' if frac else '')
    return ('-' if x < 0 and text != '0' else '') + text


# --- the layout signature --------------------------------------------------------------------

def _text(v: Any) -> str:
    return 'undefined' if v is None else js_string(v)


def layout_signature(system: Any, counts: bool = True) -> str:
    """What the numbers mean, as one string (``layoutSignature``): every entry of
    the state vector and every recorder slot, by the name and offset the builder
    gave it. Two models that produce this string produce the same ``y``.

    A saved run's signature carries the counts of algebraic slots and
    parameters beside the states (``counts``, the default); the re-evaluate
    path asks without them, since an edit worked out over the states may add an
    expression or a parameter, and the states are still the states."""
    layout = _prop(system, 'layout') if system is not None else None
    states = (_prop(layout, 'states') if layout is not None else None) or []
    s = ','.join(f"{_text(_prop(x, 'kind'))}:{_text(_prop(x, 'name'))}@{_text(_prop(x, 'base'))}"
                 f"+{_text(_prop(x, 'width'))}" for x in states)
    recorders = (_prop(system, 'recorders') if system is not None else None) or []

    def entry_name(r: Any) -> str:
        entry = _prop(r, 'entry')
        name = _prop(entry, 'name') if entry is not None else None
        return '?' if name is None else js_string(name)

    m = ','.join(f"{_text(_prop(r, 'kind'))}:{entry_name(r)}@{_text(_prop(r, 'mem'))}+{_text(_prop(r, 'width'))}"
                 for r in recorders)

    def count(key: str) -> str:
        v = _prop(layout, key) if layout is not None else None
        return js_string(0 if v is None else v)

    n = f"{count('nstate')},{count('nalg')},{count('nparam')}" if counts else count('nstate')
    return f"v{FORMAT}|n={n}|s={s}|m={m}"


def state_signature(system: Any) -> str:
    """What a run's states are, for working an edit out over them (``stateSignature``):
    the layout's signature without its counts, and the order of the values inside each
    block -- the lists each block is indexed by, in its order, and the enabled indices
    of each of those lists in theirs.

    Names, offsets and widths alone do not say it: a list whose indices were put in
    another order, or a block whose dimensions were, lays out the same blocks at the
    same offsets and widths with the values of each in another order. Never written
    to a file, so it can grow without a saved run failing to open."""
    layout = _prop(system, 'layout') if system is not None else None
    states = (_prop(layout, 'states') if layout is not None else None) or []
    space = _prop(layout, 'index_space') if layout is not None else None
    lists: List[str] = []
    dims = []
    for x in states:
        own = list(_prop(x, 'dims') or [])
        for d in own:
            if d not in lists:
                lists.append(d)
        dims.append('*'.join(js_string(d) for d in own))

    def order(d: str) -> str:
        try:
            return ','.join(js_string(n) for n in space.index_names(d))
        except Exception:  # noqa: BLE001 -- a list the space does not hold, as the application's '?'
            return '?'

    o = ';'.join(f'{js_string(d)}:{order(d)}' for d in lists)
    return f"{layout_signature(system, counts=False)}|d={','.join(dims)}|o={o}"


# --- writing ---------------------------------------------------------------------------------

class RangeError(DatasetError):
    """What a typed array says when it is asked to hold more than it has room for."""


def _set_at(out: np.ndarray, values: Any, at: int) -> None:
    """``out.set(values, at)``: past the end is a RangeError, as a typed array says."""
    if values is None or not hasattr(values, '__len__'):
        return
    v = np.asarray(values, dtype=np.float64).reshape(-1)
    if at + v.size > out.size:
        raise RangeError('offset is out of bounds')
    out[at:at + v.size] = v


def _flatten(rows: Sequence[Any], width: int) -> np.ndarray:
    out = np.zeros(len(rows) * width)
    for i, row in enumerate(rows):
        _set_at(out, row, i * width)
    return out


def _to_int32(x: float) -> int:
    if math.isnan(x) or math.isinf(x):
        return 0
    i = int(x) & 0xFFFFFFFF
    return i - (1 << 32) if i & 0x80000000 else i


def _int32(values: Any) -> np.ndarray:
    """``Int32Array.from(values)``."""
    if values is None:
        return np.zeros(0, dtype='<i4')
    a = np.asarray(values)
    if a.dtype.kind in 'biu':
        return a.reshape(-1).astype(np.int64).astype('<i4')
    return np.array([_to_int32(js_to_number(x)) for x in a.reshape(-1).tolist()], dtype='<i4')


def _memory(system: Any) -> List[Any]:
    """The recorders' histories a system carries: ``memory`` in the application, ``MEM`` here."""
    if system is None:
        return []
    for name in ('memory', 'MEM'):
        m = _prop(system, name)
        if m is not None:
            return list(m)
    return []


def _field(m: Any, js_name: str, py_name: str) -> Any:
    """A recorder's field by the application's name, or this engine's."""
    if isinstance(m, Mapping):
        return m.get(js_name, _DEFAULT)
    if hasattr(m, py_name):
        return getattr(m, py_name)
    return getattr(m, js_name, _DEFAULT)


def _engine_project(project: Any) -> Any:
    """The engine's Project of a model dictionary or a :class:`kompartment.Model` -- whose lists kept in a data
    file are read, which the dictionary :func:`_project_dict` gives does not have."""
    from ..engine.project import Project
    if hasattr(project, 'project') and hasattr(project, 'raw'):  # a kompartment.Model
        return project.project()
    return Project(check_shape(_project_dict(project)))


def _project_dict(project: Any) -> Dict[str, Any]:
    """The model as the dictionary a file holds."""
    if project is None:
        return {}
    if isinstance(project, Mapping):
        return project  # type: ignore[return-value]
    if hasattr(project, 'to_dict') and hasattr(project, 'raw'):  # a kompartment.Model
        return project.to_dict()
    raw = getattr(project, '_raw', None)  # an engine Project: the file it was read from
    if isinstance(raw, Mapping):
        return raw  # type: ignore[return-value]
    return {'name': getattr(project, 'name', None), 'description': getattr(project, 'description', None),
            'simulation': getattr(project, 'simulation', None)}


def _renamed(d: Any, names: Mapping[str, str]) -> Any:
    if not isinstance(d, Mapping):
        return d
    return {names.get(k, k): v for k, v in d.items()}


def dataset_entries(project: Any, results: Any, inner: str, stamp: Optional[str] = None,
                    log: Optional[Sequence[str]] = None, *, states: bool = True,
                    extra: Optional[Mapping[str, Any]] = None) -> List[Dict[str, Any]]:
    """The entries a results archive holds, the model aside (``datasetEntries``).

    ``project`` is the model as it will be saved (for its name), ``results`` a
    :class:`kompartment.engine.Results`, ``inner`` the model entry's name
    (``biosphere.json``), ``stamp`` when the run was made (ISO, the caller's
    clock) and ``log`` the run log as lines. Returns ``[{'name', 'bytes'}]``:
    ``results/meta.json``, ``t.f64`` and ``y.f64``, then ``held.i32`` and
    ``mem.f64`` when there is anything to put in them.

    ``states=False`` leaves the states and the histories out, for a run an
    engine holds and answers for (see :mod:`kompartment.service`): the meta
    says ``onEngine``, with ``extra`` beside what it always says.
    """
    project = _project_dict(project)
    t = np.asarray(results.t, dtype=np.float64).reshape(-1)
    rows = results.y
    first = rows[0] if len(rows) else None
    nstate = len(first) if first is not None and hasattr(first, '__len__') else 0
    y = _flatten(rows, nstate) if states else None
    stats_in = results.stats if results.stats is not None else {}
    held = _int32(stats_in.get('held') if isinstance(stats_in, Mapping) else None)

    # Every recorder's history end to end: its times, then its values.
    memory = _memory(getattr(results, 'system', None)) if states else []
    lengths = [len(m.history.t) for m in memory]
    total = sum(lengths)
    mem = np.zeros(total * 2)
    at = 0
    for m in memory:
        n = len(m.history.t)
        _set_at(mem, m.history.t, at)
        _set_at(mem, m.history.v, at + n)
        at += n * 2

    # The scalars a recorder carries beside its history; a field it does not
    # have is left out, as JSON.stringify leaves out an undefined one.
    recorders = []
    for m, n in zip(memory, lengths):
        kind = _field(m, 'kind', 'kind')
        recording = _field(m, 'recording', 'recording')
        r: Dict[str, Any] = {} if kind is _DEFAULT else {'kind': kind}
        r['n'] = n
        r['recording'] = _truthy(None if recording is _DEFAULT else recording)
        for js_name, py_name in (('totalTime', 'total_time'), ('lastTime', 'last_time'),
                                 ('resetSum', 'reset_sum')):
            v = _field(m, js_name, py_name)
            if v is not _DEFAULT:
                r[js_name] = v
        recorders.append(r)

    # Everything but the big arrays, so that a reader can say what the file
    # holds without decompressing megabytes of it.
    stats = {k: v for k, v in (stats_in.items() if isinstance(stats_in, Mapping) else []) if k != 'held'}
    outputs = getattr(results, 'outputs', None)
    timing = getattr(results, 'timing', None)
    meta = {
        'format': FORMAT,
        'kind': 'ecolego-results',
        'model': inner,
        'name': project.get('name') if project.get('name') is not None else '',
        'stamp': stamp,
        'times': int(t.size),
        'states': nstate,
        'outputs': len(outputs()) if callable(outputs) else None,
        'signature': layout_signature(getattr(results, 'system', None)),
        'stats': _renamed(stats, _STATS_NAMES),
        'timing': _renamed(timing, _TIMING_NAMES),
        'recorders': recorders,
        'log': list(log) if isinstance(log, (list, tuple)) else None,
    }
    if not states:
        meta['onEngine'] = True
    if extra:
        meta.update(extra)
    out = [
        {'name': META, 'bytes': _utf8(_stringify(meta))},
        {'name': _T, 'bytes': t.astype('<f8').tobytes()},
    ]
    if y is not None:
        out.append({'name': _Y, 'bytes': y.astype('<f8').tobytes()})
    if held.size:
        out.append({'name': _HELD, 'bytes': held.astype('<i4').tobytes()})
    if total:
        out.append({'name': _MEM, 'bytes': mem.astype('<f8').tobytes()})
    return out


# --- reading ---------------------------------------------------------------------------------

def is_dataset(entries: Any) -> bool:
    """Whether an unzipped archive carries a run as well as a model (``isDataset``)."""
    return isinstance(entries, Mapping) and META in entries


def _read_floats(data: Any, dtype: str = '<f8') -> np.ndarray:
    """A typed array out of an entry's bytes: as many whole values as fit."""
    if data is None:
        return np.zeros(0, dtype=dtype)
    per = np.dtype(dtype).itemsize
    b = bytes(data) if not isinstance(data, (bytes, bytearray)) else data
    n = len(b) // per
    return np.frombuffer(b, dtype=dtype, count=n)


def _index(x: Any, length: int) -> int:
    """A ``subarray`` bound: truncated, counted from the end when negative, clamped."""
    v = js_to_number(x)
    if math.isnan(v):
        return 0
    if math.isinf(v):
        return length if v > 0 else 0
    v = int(v)
    return max(length + v, 0) if v < 0 else min(v, length)


def _subarray(a: np.ndarray, begin: Any, end: Any) -> np.ndarray:
    return a[_index(begin, a.size):_index(end, a.size)]


def read_dataset(entries: Mapping[str, Any]) -> Optional[Dict[str, Any]]:
    """The run out of an archive, as plain arrays (``readDataset``); ``None`` when
    the archive holds none.

    ``entries`` maps each entry's name to its bytes (:func:`unzip`). Returns
    ``{'meta', 't', 'flat', 'held', 'memory'}``: the parsed ``meta.json``, the
    times as a list, the trajectory flat (a read-only numpy view: :func:`rows_of`
    cuts it into rows), the held counts or ``None``, and one dictionary per
    recorder with its history as ``t`` and ``v``. Nothing is checked against a
    model here -- that is :func:`restore_results`. Raises :class:`DatasetError`
    for a run from a newer version or a trajectory that is not as long as the
    file says.
    """
    if not is_dataset(entries):
        return None
    meta = _json_parse(_decode(entries[META]))
    info: Mapping[str, Any] = meta if isinstance(meta, Mapping) else {}
    fmt = info.get('format')
    if fmt is not None and js_to_number(fmt) > FORMAT:
        raise DatasetError(f'These results were written by a newer version of this editor (format '
                           f'{js_string(fmt)}; this one reads {FORMAT}). The model in the file opens either way.')
    t = _read_floats(entries.get(_T))
    flat = _read_floats(entries.get(_Y))
    states = info.get('states') if info.get('states') is not None else 0
    want = t.size * js_to_number(states)
    if flat.size != want:
        raise DatasetError(f'The trajectory is {_locale(int(flat.size))} numbers and the file says it should be '
                           f'{_locale(want)} ({_locale(int(t.size))} times × {_locale(states)} states). '
                           'The archive is damaged.')
    held = _read_floats(entries[_HELD], '<i4') if _HELD in entries else None
    mem = _read_floats(entries[_MEM]) if _MEM in entries else np.zeros(0)
    memory = []
    at: Any = 0
    for r in info.get('recorders') or []:
        # `at + r.n`: a missing count is NaN and a null one 0, as JavaScript adds them.
        n = js_to_number(r['n']) if isinstance(r, Mapping) and 'n' in r else math.nan
        memory.append({**(r if isinstance(r, Mapping) else {}),
                       't': _subarray(mem, at, at + n).tolist(),
                       'v': _subarray(mem, at + n, at + n * 2).tolist()})
        at = at + n * 2
    return {'meta': meta, 't': t.tolist(), 'flat': flat, 'held': held, 'memory': memory}


def rows_of(flat: np.ndarray, times: Any, states: Any) -> List[np.ndarray]:
    """The flat trajectory as one row per output time (``rowsOf``): views into
    the one array, not copies."""
    k = js_to_number(states)
    return [_subarray(flat, i * k, (i + 1) * k) for i in range(int(js_to_number(times)))]


def _set_field(m: Any, js_name: str, py_name: str, value: Any) -> None:
    if hasattr(m, py_name):
        setattr(m, py_name, value)
    else:
        setattr(m, js_name, value)


def restore_results(project: Any, system: Any, data: Mapping[str, Any], results_class: Any = None) -> Any:
    """Puts a stored run back onto a freshly built system (``restoreResults``).

    ``project`` is the engine ``Project`` the system was built from (a model
    dictionary or a :class:`kompartment.Model` is loaded into one), ``system``
    its :class:`kompartment.engine.System` (built here when ``None``), ``data``
    what :func:`read_dataset` returned. The layout signature is the gate:
    raises :class:`DatasetError` when the stored run does not describe this
    system's state vector. Returns a live :class:`kompartment.engine.Results`
    whose rows share the stored trajectory, with the recorders' histories put
    back. A run stored without its timings gets ``{}`` rather than ``None``,
    which the Python ``Results`` could not describe itself with.
    """
    from ..engine.project import Project
    if not isinstance(project, Project):
        project = _engine_project(project)
    if system is None:
        from ..engine.builder import build_system
        system = build_system(project)
    if results_class is None:
        from ..engine.runner import Results as results_class  # noqa: N813
    meta = data['meta']
    if layout_signature(system) != meta.get('signature'):
        raise DatasetError('The stored run does not describe this model’s state vector, so the numbers in it '
                           'cannot be read against it.')
    stats = dict(meta.get('stats')) if isinstance(meta.get('stats'), Mapping) else {}
    if data.get('held') is not None:
        stats['held'] = data['held']

    # Back into the histories the blocks read, as plain lists that they can
    # go on pushing onto.
    saved_all = data.get('memory') or []
    for i, m in enumerate(_memory(system)):
        saved = saved_all[i] if i < len(saved_all) else None
        if saved is None:
            continue
        m.history.t = saved.get('t')
        m.history.v = saved.get('v')
        m.recording = saved.get('recording')
        _set_field(m, 'totalTime', 'total_time', saved.get('totalTime'))
        _set_field(m, 'lastTime', 'last_time', saved.get('lastTime'))
        _set_field(m, 'resetSum', 'reset_sum', saved.get('resetSum'))

    states = meta.get('states') if meta.get('states') is not None else 0
    y = rows_of(data['flat'], len(data['t']), states)
    timing = meta.get('timing')
    return results_class(project, system, {'t': data['t'], 'y': y, 'stats': stats},
                         timing if timing is not None else {})


# --- a date, as the page shows one -----------------------------------------------------------

_ISO = re.compile(r'([+-]\d{6}|\d{4})(?:-(\d{2})(?:-(\d{2}))?)?'
                  r'(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:\d{2})?)?', re.A)


def _parse_date(value: Any) -> Optional[_dt.datetime]:
    """``new Date(value)``, for a number (milliseconds) or an ISO string; ``None``
    for what would be an Invalid Date (the application's parser also takes
    other spellings, which are not read here)."""
    try:
        if isinstance(value, numbers.Real) and not is_js_boolean(value):
            ms = float(value)
            if not math.isfinite(ms):
                return None
            return _dt.datetime(1970, 1, 1, tzinfo=_dt.timezone.utc) + _dt.timedelta(milliseconds=ms)
        if not isinstance(value, str):
            return None
        m = _ISO.fullmatch(value.strip())
        if not m:
            return None
        year, month, day, hh, mm, ss, frac, zone = m.groups()
        ms = int((frac or '0')[:3].ljust(3, '0'))
        d = _dt.datetime(int(year), int(month or 1), int(day or 1), int(hh or 0), int(mm or 0), int(ss or 0),
                         ms * 1000)
        if hh is None:  # a date alone is midnight UTC
            return d.replace(tzinfo=_dt.timezone.utc)
        if zone is None:  # a date and time without a zone is local
            return d.astimezone()
        if zone == 'Z':
            return d.replace(tzinfo=_dt.timezone.utc)
        sign = 1 if zone[0] == '+' else -1
        offset = _dt.timedelta(hours=int(zone[1:3]), minutes=int(zone[4:6]))
        return d.replace(tzinfo=_dt.timezone(sign * offset))
    except (ValueError, OverflowError):
        return None


def _locale_datetime(d: _dt.datetime) -> str:
    """``date.toLocaleString()`` as an en-US page writes it, in local time."""
    d = d.astimezone()
    hour = d.hour % 12 or 12
    return f"{d.month}/{d.day}/{d.year}, {hour}:{d.minute:02d}:{d.second:02d} {'AM' if d.hour < 12 else 'PM'}"


def describe_dataset(meta: Any) -> str:
    """One line saying what is in the file, for the notice after opening it
    (``describeDataset``). Numbers and the date are written as an en-US page
    writes them."""
    if not _truthy(meta):
        return ''
    stamp = meta.get('stamp')
    when = _parse_date(stamp) if _truthy(stamp) else None
    ran = f'run {_locale_datetime(when)}, ' if when is not None else ''
    times, states = meta.get('times'), meta.get('states')

    def one(v: Any) -> bool:
        return isinstance(v, numbers.Real) and not is_js_boolean(v) and v == 1

    stats = meta.get('stats')
    solver = stats.get('solver') if isinstance(stats, Mapping) else None
    return (f"{ran}{_locale(times)} output time{'' if one(times) else 's'} over "
            f"{_locale(states)} state{'' if one(states) else 's'}"
            + (f', {js_string(solver)}' if _truthy(solver) else ''))


# --- the archive -----------------------------------------------------------------------------

def unzip(data: Union[bytes, bytearray, memoryview], inflate_limit: int = MAX_INFLATED) -> Mapping[str, bytes]:
    """The entries of a ZIP archive, by name, in the order its directory lists
    them, as the application's ``unzip`` reads one (:mod:`kompartment.io.zipread`):
    names as UTF-8, directories left out, stored and deflated entries only, no
    encrypted ones, checksums not checked, a deflated entry inflated when it is
    first asked for, and what comes out held to one allowance for the whole
    archive (``inflate_limit``, the application's 256 MB unless a test says
    otherwise). What cannot be read is a :class:`DatasetError`, as the archive
    is read or as an entry is. The writer here keeps to the same allowance (see
    :func:`dataset_archive`), so an archive written here always opens."""
    return _read_zip(data, inflate_limit=inflate_limit, error=DatasetError)


def _iso_now() -> str:
    """``new Date().toISOString()``."""
    d = _dt.datetime.now(_dt.timezone.utc)
    return f'{d:%Y-%m-%dT%H:%M:%S}.{d.microsecond // 1000:03d}Z'


def _default_log(project: Dict[str, Any], results: Any) -> List[str]:
    from .. import __version__
    from ..engine.runlog import payload_of, run_log_lines, run_log_text
    lines = run_log_lines(project, payload_of(results), build=f'Python {__version__}')
    return run_log_text(lines).split('\n')


def dataset_archive(results: Any, *, project: Any = None, inner: Optional[str] = None, stamp: Any = _DEFAULT,
                    log: Any = _DEFAULT, compress: bool = True, modified: Any = None, states: bool = True,
                    extra: Optional[Mapping[str, Any]] = None) -> bytes:
    """A model and its run as the archive *Save with results* writes: the model
    at the root as ``<slug of its name>.json`` (``JSON.stringify(model, null,
    2)``), the run beside it under ``results/``.

    ``project`` is the model (a dictionary or a :class:`kompartment.Model`),
    by default the one the run was built from -- it has to be, or the file is a
    pair of things that do not go together. ``inner`` names the model entry;
    ``stamp`` defaults to now and ``log`` to the run log of ``results`` (pass
    ``None`` for either to write none). ``compress=False`` stores every entry,
    as the application does where the platform cannot compress; ``modified`` is
    the entries' time stamp, local time, the epoch by default. What would take
    the deflated total past the reader's 256 MB allowance is stored, as the
    application stores it, so every archive written opens again. ``states`` and
    ``extra`` are :func:`dataset_entries`'.
    """
    raw = _project_dict(results.project if project is None else project)
    name = f"{slug(raw.get('name'))}.json" if inner is None else inner
    if stamp is _DEFAULT:
        stamp = _iso_now()
    if log is _DEFAULT:
        log = _default_log(raw, results)
    entries = dataset_entries(raw, results, name, stamp=stamp, log=log, states=states, extra=extra)
    return _zip([(name, _utf8(dumps(raw, 2))), *((e['name'], e['bytes']) for e in entries)],
                modified=modified, compress=compress)


def write_dataset(results: Any, path: Union[str, Path], **options: Any) -> bytes:
    """Writes :func:`dataset_archive` to ``path`` and returns the bytes."""
    data = dataset_archive(results, **options)
    Path(path).write_bytes(data)
    return data


def _plain_only(v: Any) -> Any:
    """A value as ``JSON.stringify(v, plainOnly)`` sees it in the application's
    sample writer: functions dropped, and a typed array dropped too -- which in
    Python is any ndarray that is not a plain list of what a design holds. A
    list of numbers here is a list of numbers there, so arrays are written as
    lists rather than lost."""
    if isinstance(v, np.ndarray):
        return [_plain_only(x) for x in v.tolist()]
    if isinstance(v, Mapping):
        out = {}
        for k, x in v.items():
            p = _plain_only(x)
            if p is not _DEFAULT:
                out[k if isinstance(k, str) else js_string(k)] = p
        return out
    if isinstance(v, (list, tuple)):
        return [None if p is _DEFAULT else p for p in (_plain_only(x) for x in v)]
    return _plain(v)


def sample_entries(result: Any, *, stamp: Optional[str] = None, series: bool = True) -> List[Dict[str, Any]]:
    """A probabilistic run as the entries of ``results/sample/`` (the
    application's ``sampleEntries``): what the page reads back as the sample
    the run was, in the precision it was held in.

    ``result`` is a :class:`kompartment.engine.probabilistic.ProbabilisticResults`.
    The varied parameters are put beside the kept series first, as the page puts
    them (:func:`kompartment.engine.analysis.with_inputs`, which is idempotent):
    only the kept series are written as series, and a varied one comes back
    from its draws.

    ``series=False`` leaves the kept series out, for a sample the local server's
    engine holds and answers for (``onEngine`` in the meta): the page asks for
    what it shows as it shows it, and holds the draws, the times and which
    realisations ran."""
    from ..engine.analysis import with_inputs
    result = with_inputs(result)
    n = int(result.iterations)
    t = np.asarray(result.t, dtype='<f8')
    each = n * t.size
    flat = [int(x) for x in result.flat]
    kept = [k for k in range(len(result.values)) if not flat[k]]
    single = any(np.asarray(result.values[k]).dtype == np.float32 for k in kept)
    precision = 'float32' if single else 'double'
    held = '<f4' if single else '<f8'

    def held_series() -> np.ndarray:
        return (np.concatenate([np.asarray(result.values[k], dtype=held).reshape(-1)[:each] for k in kept])
                if kept else np.zeros(0, dtype=held))

    draws = (np.concatenate([np.asarray(s, dtype='<f8').reshape(-1)[:n] for s in result.samples])
             if len(result.samples) else np.zeros(0, dtype='<f8'))
    ran = (np.ones(n, dtype=np.uint8) if result.ran is None
           else np.asarray(result.ran, dtype=np.uint8).reshape(-1)[:n])
    meta = {
        'format': SAMPLE_FORMAT,
        'kind': 'kompartment-sample',
        'stamp': stamp,
        'iterations': n,
        'times': int(t.size),
        'precision': precision,
        'kept': len(kept),
        'outputs': result.outputs,
        'flat': flat,
        'drawnFrom': [int(x) for x in result.drawn_from],
        'plan': result.plan,
        'stats': result.stats or {},
    }
    if not series:
        meta['onEngine'] = True
    return [
        {'name': _SAMPLE_META, 'bytes': _utf8(dumps(_plain_only(meta), 1))},
        {'name': _SAMPLE_T, 'bytes': t.tobytes()},
        *([{'name': f"{SAMPLE_DIR}series.{'f32' if single else 'f64'}",
            'bytes': np.ascontiguousarray(held_series()).tobytes()}] if series else []),
        {'name': _SAMPLE_DRAWS, 'bytes': np.ascontiguousarray(draws).tobytes()},
        {'name': _SAMPLE_RAN, 'bytes': ran.tobytes()},
    ]


def sample_archive(result: Any, *, project: Any, inner: Optional[str] = None, stamp: Any = _DEFAULT,
                   compress: bool = True, modified: Any = None, series: bool = True) -> bytes:
    """The model and a probabilistic run of it, as one archive: the model at
    the root, the sample under ``results/sample/``. The page reads the sample
    out of it (``readSample``) and holds it as the run it is; the local
    server's engines hand a probabilistic run back this way -- without its
    series (``series=False``) when the engine holds the sample."""
    raw = _project_dict(project)
    name = f"{slug(raw.get('name'))}.json" if inner is None else inner
    if stamp is _DEFAULT:
        stamp = _iso_now()
    entries = sample_entries(result, stamp=stamp, series=series)
    return _zip([(name, _utf8(dumps(raw, 2))), *((e['name'], e['bytes']) for e in entries)],
                modified=modified, compress=compress)


def write_sample_archive(result: Any, path: Union[str, Path], **options: Any) -> bytes:
    """Writes :func:`sample_archive` to ``path`` and returns the bytes."""
    data = sample_archive(result, **options)
    Path(path).write_bytes(data)
    return data


def _source_bytes(source: Any) -> bytes:
    if isinstance(source, (bytes, bytearray, memoryview)):
        return bytes(source)
    return Path(source).read_bytes()


def read_archive(source: Any) -> Dict[str, Any]:
    """A model archive read as opening one reads it: the model, and the run
    beside it when there is one.

    ``source`` is the archive's bytes or its path. Returns ``{'project',
    'dataset', 'problem'}``: the model (the first ``.json`` entry outside
    ``results/``), what :func:`read_dataset` made of the run (``None`` when
    there is none) and, when the run would not read, why -- the model opens
    either way. An Ecolego project (an archive with a ``model.xml``) is not
    read here, and a model that has not the form of one is refused
    (:class:`kompartment.ModelShapeError`).
    """
    entries = unzip(_source_bytes(source))
    if any(re.search(r'(^|/)model\.xml$', n, re.I | re.A) for n in entries):
        raise DatasetError('This is an Ecolego project (it holds a model.xml); import it with '
                           'kompartment.importers rather than opening it as a model archive.')
    name = next((n for n in entries if not n.startswith(DIR) and n.lower().endswith('.json')), None)
    if name is None:
        raise DatasetError(f"This is a ZIP archive with no model in it — no .json file and no model.xml. It holds "
                           f"{', '.join(list(entries)[:4])}.")
    project = check_shape(_json_parse(_decode(entries[name])), name)
    out: Dict[str, Any] = {'project': project, 'dataset': None, 'problem': None}
    if not is_dataset(entries):
        return out
    try:
        out['dataset'] = read_dataset(entries)
    except Exception as e:  # noqa: BLE001 -- the model opens whatever the run did
        out['problem'] = str(e)
    return out


def load_results(source: Any, *, project: Any = None) -> Any:
    """The run in a model archive, as a live :class:`kompartment.engine.Results`,
    the way the application opens one: the model in the archive loaded and
    built, the stored run checked against it and put back, and the timings
    marked as those of a run that was opened (``opened``, and ``buildMs`` the
    time this build took).

    ``project`` replaces the model in the archive (it must lay its states out
    the same way). Raises :class:`DatasetError` when the archive holds no run,
    when the run will not read, or when it does not describe the model.
    """
    import time
    from ..engine.builder import build_system
    got = read_archive(source)
    if got['problem']:
        raise DatasetError(got['problem'])
    if got['dataset'] is None:
        raise DatasetError('This archive holds a model and no run.')
    started = time.perf_counter()
    engine_project = _engine_project(got['project'] if project is None else project)
    system = build_system(engine_project)
    results = restore_results(engine_project, system, got['dataset'])
    timing = got['dataset']['meta'].get('timing')
    results.timing = {**(timing if isinstance(timing, Mapping) else {}),
                      'buildMs': (time.perf_counter() - started) * 1000, 'opened': True}
    return results


# --- a probabilistic run, read back --------------------------------------------------------

def _js_round(v: Any) -> float:
    """``Math.round(Number(v))``: halves up, NaN for what is no number."""
    x = js_to_number(v) if v is not None else math.nan
    return math.floor(x + 0.5) if math.isfinite(x) else x


def _u8(v: Any) -> int:
    """A value as ``Uint8Array.from`` holds it."""
    x = js_to_number(v)
    return int(x) % 256 if math.isfinite(x) else 0


def read_sample(entries: Mapping[str, Any]) -> Optional[Dict[str, Any]]:
    """The probabilistic run out of an archive, or ``None`` when it carries none
    (``readSample``): ``{'meta', 't', 'series', 'draws', 'ran'}`` -- the parsed
    meta, its counts whole numbers, its precision and how many series it keeps
    said; the times; every kept series end to end, a realisation's times
    together, in the precision they were held in (``None`` where an engine holds
    them, ``onEngine``); each input's draws end to end; and 1 for a realisation
    that integrated. Each array is its own, not a view into the archive.

    Raises :class:`DatasetError` for a sample from a newer version, one that
    does not say what it holds, one without an entry it needs and one whose
    arrays are not the lengths it says.
    """
    if not isinstance(entries, Mapping) or _SAMPLE_META not in entries:
        return None
    meta = _json_parse(_decode(entries[_SAMPLE_META]))
    info: Mapping[str, Any] = meta if isinstance(meta, Mapping) else {}
    fmt = info.get('format')
    if fmt is not None and js_to_number(fmt) > SAMPLE_FORMAT:
        raise DatasetError(f'the probabilistic run was written by a newer version of this editor '
                           f'(format {js_string(fmt)}; this one reads {SAMPLE_FORMAT})')
    n = _js_round(info.get('iterations'))
    times = _js_round(info.get('times'))
    outputs = info.get('outputs') if isinstance(info.get('outputs'), list) else []
    flat = info.get('flat') if isinstance(info.get('flat'), list) else []
    plan = info.get('plan') if isinstance(info.get('plan'), list) else []
    if not n >= 1 or not times >= 1 or len(flat) != len(outputs):
        raise DatasetError('the probabilistic run does not say what it holds')
    n, times = int(n), int(times)
    precision = 'float32' if info.get('precision') == 'float32' else 'double'
    named = f"{SAMPLE_DIR}series.{'f32' if precision == 'float32' else 'f64'}"
    # An engine holding the sample sends it without its series.
    on_engine = info.get('onEngine') is True
    for name in (_SAMPLE_T, *(() if on_engine else (named,)), _SAMPLE_DRAWS, _SAMPLE_RAN):
        if name not in entries:
            raise DatasetError(f'the probabilistic run has no {name[len(SAMPLE_DIR):]}')
    t = _read_floats(entries[_SAMPLE_T]).copy()
    series = None if on_engine else _read_floats(entries[named], '<f4' if precision == 'float32' else '<f8').copy()
    draws = _read_floats(entries[_SAMPLE_DRAWS]).copy()
    ran = np.frombuffer(bytes(entries[_SAMPLE_RAN]), dtype=np.uint8).copy()
    kept = sum(1 for f in flat if not _truthy(f))
    sizes = [(t.size, times, 'times'),
             *([(series.size, kept * n * times, 'numbers in its series')] if series is not None else []),
             (draws.size, len(plan) * n, 'draws'), (ran.size, n, 'realisations')]
    for got, want, what in sizes:
        if got != want:
            raise DatasetError(f'the probabilistic run has {_locale(got)} {what} where it says {_locale(want)}; '
                               'the archive is damaged')
    return {'meta': {**info, 'iterations': n, 'times': times, 'precision': precision, 'kept': kept},
            't': t, 'series': series, 'draws': draws, 'ran': ran}


def sample_results(sample: Mapping[str, Any]) -> Any:
    """A sample :func:`read_sample` read, as the
    :class:`kompartment.engine.probabilistic.ProbabilisticResults` the run handed
    back (``sampleResult``): each kept series a (realisations, times) view into
    the one array it came in, in the precision it was held in -- ``None`` where an
    engine holds the sample -- and each varied parameter put back from its draws,
    one value a realisation and NaN where a realisation failed, as the run put
    it there (:func:`kompartment.engine.analysis.with_inputs`)."""
    from ..engine.probabilistic import ProbabilisticResults, slot_name
    meta = sample['meta']
    n, times = meta['iterations'], meta['times']
    each = n * times
    flat = np.array([_u8(f) for f in meta['flat']], dtype=np.uint8)
    drawn_from = np.array([_to_int32(js_to_number(x)) for x in (meta.get('drawnFrom') or [])], dtype=np.int64)
    plan = list(meta.get('plan') or [])
    draws, ran, series = sample['draws'], sample['ran'], sample['series']
    samples = [draws[k * n:(k + 1) * n] for k in range(len(plan))]
    failed = bool(np.any(ran == 0))
    values: List[Any] = []
    j = 0
    for k in range(len(meta['outputs'])):
        if not flat[k]:
            values.append(None if series is None else series[j * each:(j + 1) * each].reshape(n, times))
            j += 1
            continue
        frm = int(drawn_from[k]) if k < drawn_from.size else -1
        drawn = samples[frm].astype(np.float64) if 0 <= frm < len(samples) else np.full(n, np.nan)
        if failed:
            drawn[ran == 0] = np.nan
        values.append(drawn.reshape(-1, 1))
    stats = meta.get('stats')
    result = ProbabilisticResults({
        't': sample['t'], 'outputs': list(meta['outputs']), 'values': values, 'samples': samples, 'plan': plan,
        'names': [slot_name(e) for e in plan], 'ran': ran, 'iterations': n, 'from': 0, 'to': n,
        'precision': meta['precision'], 'stats': dict(stats) if isinstance(stats, Mapping) else {}, 'inputs': [],
    })
    # The varied parameters are among the series already, so `with_inputs` adds nothing.
    result.flat = flat
    result.drawn_from = drawn_from
    return result


def load_sample(source: Any) -> Any:
    """The probabilistic run a model archive carries beside its run, as the
    :class:`kompartment.engine.probabilistic.ProbabilisticResults` it was
    (:func:`sample_results`). ``source`` is the archive's bytes or its path.
    Raises :class:`DatasetError` when the archive carries none, or one that will
    not read."""
    sample = read_sample(unzip(_source_bytes(source)))
    if sample is None:
        raise DatasetError('This archive carries no probabilistic run.')
    if sample['series'] is None:
        raise DatasetError('This probabilistic run was written without its series, by an engine that holds them.')
    return sample_results(sample)
