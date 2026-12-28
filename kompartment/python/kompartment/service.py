"""The Python engine behind the application's local server.

``serve.py`` in the application's folder serves the page, and can hand its
runs to an engine on the same machine instead of solving them in the browser:
this module is the Python one. The server starts it once and keeps it::

    python3 -m kompartment.service

and talks to it in lines of JSON, one message a line. In, on standard input::

    {"op": "job", "id": "j1", "kind": "run", "model": "<the model as JSON text>",
     "options": {...}, "out": "/path/to/j1.zip"}
    {"op": "cancel", "id": "j1"}
    {"op": "series", "id": "q1", "run": "j1", "labels": ["Soil [Cs-137]", ...], "out": "/path/to/q1.f64"}
    {"op": "archive", "id": "q2", "run": "j1", "out": "/path/to/q2.zip"}
    {"op": "forget", "id": "q3", "run": "j1"}
    {"op": "bands", "id": "q4", "run": "j2", "percentiles": [0.05, 0.5, 0.95], "mask": null, "out": "..."}
    {"op": "realisations", "id": "q5", "run": "j2", "series": [0, 3], "out": "..."}
    {"op": "column", "id": "q6", "run": "j2", "series": [0, 3], "at": 120, "out": "..."}
    {"op": "realisation", "id": "q7", "run": "j2", "series": [0, 3], "index": 17, "out": "..."}
    {"op": "holdings", "id": "q8", "run": "j1", "family": "I-129", "out": "..."}
    {"op": "scene-flows", "id": "q9", "run": "j1", "shapes": [...], "nuclide": "*", "out": "..."}
    {"op": "profile", "id": "q10", "run": "j1", "chain": "Rock", "nuclide": "U-234", "out": "..."}
    {"op": "account", "id": "q11", "run": "j1", "family": "Cs-135", "out": "..."}

Out, on standard output -- the protocol's own, and nothing else: anything the
engine prints goes to standard error::

    {"event": "ready", "engine": "python", "version": "...", ...}
    {"id": "j1", "event": "stage", "stage": "building" | "solving" | "writing"}
    {"id": "j1", "event": "progress", "fraction": 0.4, "at": 1200.0}
    {"id": "j1", "event": "progress", "done": 12, "total": 100}
    {"id": "j1", "event": "done", "out": "/path/to/j1.zip"}
    {"id": "j1", "event": "error", "name": "...", "message": "...", "block": null, "hint": null}
    {"id": "j1", "event": "cancelled"}

A ``run`` job writes the model and its run as the archive *Save with results*
writes (:func:`kompartment.io.dataset.write_dataset`); a ``probabilistic`` one
writes the model and the sample (:func:`kompartment.io.dataset.write_sample_archive`).
The page reads either the way it reads a file somebody opened.

A run is solved in its parts, each in a process of its own, where the model's
*Split into parts* says so, or leaves it to be weighed and it is expected to pay
(:func:`kompartment.engine.split.run_whole_or_split`); so are a replay and the run
that checks another. The processes are kept for the next (``CREW_IDLE_S``), and let
go before a sample, which has processes of its own.

A ``replay`` job runs one realisation of a probabilistic run (``index``, from
0, with the run's ``seed``, ``iterations``, ``latin``, ``varied`` and ``tornado``)
as an ordinary run, written as a ``run`` job's is, with ``replayed`` in its
meta: which realisation, of how many, and what each input was.

A ``calibrate`` job searches for the values that meet its ``targets``
(:func:`kompartment.engine.calibrate.calibrate`, with ``variables``, ``method``,
``maxEvals`` and ``seed``), saying each step's best as a progress ``detail``; a
``local-sensitivity`` one integrates dy/dp for its ``parameters``
(:func:`kompartment.engine.localsens.run_sensitivity`). Each writes its answer
as JSON: the calibration's result, or the times, the parameters, the run's
statistics and every state the page shows with its derivatives.

A ``check-run`` job checks a run this engine holds for the page (``run``, its
id; the job's model is not read): the run solved again with both tolerances a
hundred times tighter at its own output times and set against itself state by
state (:func:`kompartment.engine.checkrun.check_run`), its answer written as
JSON -- whether the run holds, and the states that moved most -- so that the
page need not fetch a run to check it.

A ``re-evaluate`` job works an edit out over the states of a run held here
(``run``, its id; the job's model is the edited one): the model built and its
states checked to be laid out as the run's, with nothing that remembers the
path of the run in either (``NotReused`` otherwise, and the page solves the
model), and the run held again with the edit's algebra over the same states --
written and kept as a ``run`` job with ``keep`` is, in place of the one it
replaces, so that the page need not fetch the states to work an edit out.

A ``probabilistic`` job with ``tornado`` or ``gsa`` among its options runs that
design in place of a sample: every input swung alone, or a sensitivity
design's points (:func:`kompartment.engine.probabilistic.run_probabilistic`).

An ``open`` job opens a results file the page handed over (``path``, which the
server gives) rather than solving anything: the run in it (``part`` "run"),
read against this build of the job's model as the page reads one -- refused
where it does not describe it -- or the probabilistic run beside it (``part``
"sample"). It is kept, and written, as a ``run`` or a ``probabilistic`` job with
``keep`` is kept and written, with the file's own account of the run: when it
was made, its log, its statistics and timings.

A ``run`` job with ``"keep": true`` among its options is kept here instead, and
its archive leaves the states out (``onEngine`` in its meta, with the run's
mass-balance audit and ``page``, what the page reads of a run besides its series,
so that it need not build the model -- with ``"outputs": "by block"`` among the
options, its outputs a block at a time, ``byBlock``, a few megabytes where the
whole list is hundreds): the page asks for the series it shows as it shows them --
``series``, the labels' values at the run's times, one series after another as
little-endian doubles -- and for the whole run only when it needs it, to save it
or to work an edit out over its states (``archive``). ``forget`` lets it go.
These are answered beside the jobs, in the order they came, so that a page
reading one run is not kept waiting by the next one solving; each ends with
``done`` or ``error`` under its own id.

A ``probabilistic`` job with ``"keep": true`` (a sample, not a tornado or a
sensitivity design) is kept the same way, and its archive leaves the kept series
out (``onEngine`` in the sample's meta): the page holds the times, the draws and
which realisations ran, and asks for the rest as it needs it. A series is
numbered as the sample's meta lists them, from 0: the kept series, then each
varied parameter as its draws, one value per realisation. ``bands`` is every
series' bands over the realisations ``mask`` keeps (one entry per realisation,
0 to leave it out; null for all), at the ``percentiles`` asked, the median
always among them: for each series in turn, a run of little-endian doubles per
percentile, then the mean, the standard deviation, how many realisations each
time's statistics are over, the median's 95% interval (low, high) and the
middle 68% (low, high) -- each one value a time, or one value for a varied
parameter. ``realisations`` is every realisation of each series asked,
realisation after realisation; ``column`` each one's value at the output time
``at`` (from 0) in every realisation; ``realisation`` each one's values in
realisation ``index`` (from 0). ``archive`` is the whole sample, as a
probabilistic job writes it otherwise.

Jobs run one at a time, in the order they came -- ``ready`` says so
(``concurrent``: 1), and the server sends one at a time. A cancel stops a run at
its next progress report, and a probabilistic run's realisations each at theirs
(``signal``), in this process or in the processes it shares them with; the
server ends the process if it has not stopped soon after.
"""

from __future__ import annotations

import json
import math
import numbers
import os
import queue
import sys
import threading
import time
from typing import Any, Callable, Dict, List, Optional, TextIO

from .modelshape import check_shape

#: Progress is said at most this often: the page polls, and a line per step
#: of a fast model would be most of the work.
PROGRESS_EVERY = 0.1

#: How long the processes a run was solved in are kept for the next one, in
#: seconds (:func:`kompartment.engine.split.keep_crew`).
CREW_IDLE_S = 120.0


class _Stopped(Exception):
    """A run the page has stopped -- raised out of a progress report."""


class NotReused(Exception):
    """An edit that cannot be worked out over a held run's states -- they moved,
    or the model remembers the path of the run -- so the page solves it."""


def _remembers(system: Any) -> bool:
    """Whether a system remembers the path of its run (``system.memory`` in the
    application): a recorder, or a semi-analytical far-field path, which keeps
    what it took in -- neither of which a system built afresh over kept states has."""
    return bool(system.MEM) or any(p.farf.laplace for p in system.builder.farf_layout)


def _protocol_stream() -> TextIO:
    """Standard output for the protocol alone. What anything else writes to
    file descriptor 1 -- a library's print, a warning -- goes to standard
    error, where the server shows it, rather than into the middle of a line."""
    out = os.fdopen(os.dup(1), 'w', encoding='utf-8', buffering=1)
    os.dup2(2, 1)
    sys.stdout = sys.stderr
    return out


def _engine_detail() -> Dict[str, Any]:
    from . import __version__
    detail: Dict[str, Any] = {
        'event': 'ready', 'engine': 'python', 'version': __version__,
        'python': sys.version.split()[0], 'cores': os.cpu_count() or 1,
        # Jobs at once: one, since a run holds the interpreter while it solves.
        'concurrent': 1,
        # What it works out of a run it holds besides its series: serve.py asks an engine no
        # reading it does not name, since one built before it would never answer.
        'readings': ['holdings', 'scene-flows', 'profile', 'account'],
    }
    try:
        import numba  # noqa: F401
        detail['numba'] = numba.__version__
    except Exception:
        detail['numba'] = None
    return detail


def _error_event(job_id: str, e: BaseException) -> Dict[str, Any]:
    return {
        'id': job_id, 'event': 'error', 'name': type(e).__name__, 'message': str(e) or type(e).__name__,
        'block': getattr(e, 'block_name', None), 'hint': getattr(e, 'hint', None),
    }


#: The kinds of job that come with a model: all but a check, which is of a run held here.
_OF_A_MODEL = ('run', 'replay', 'calibrate', 'local-sensitivity', 're-evaluate', 'probabilistic', 'open')


def run_job(job: Dict[str, Any], say: Callable[..., None], stopped: Callable[[], bool],
            kept: Optional[Dict[str, Any]] = None) -> None:
    """One job, said as it goes; the last thing said is ``done``, ``error`` or
    ``cancelled``. A run asked to be kept goes into ``kept`` under its id, with
    the model it was made from."""
    job_id = str(job.get('id'))
    kind = job.get('kind')
    options = job.get('options') or {}
    started = time.perf_counter()
    last = [0.0]

    def throttled(**fields: Any) -> None:
        now = time.perf_counter()
        if now - last[0] >= PROGRESS_EVERY:
            last[0] = now
            say(id=job_id, event='progress', **fields)

    def along(fraction: float, at: float) -> None:
        # Parts solved one after another have no clock between them: null, since
        # JSON has no word for a number that is none.
        throttled(fraction=float(fraction), at=float(at) if math.isfinite(at) else None)

    try:
        raw = json.loads(job['model']) if isinstance(job.get('model'), str) else job.get('model')
        if kind in _OF_A_MODEL:
            check_shape(raw)
        if kind == 'run':
            from .engine.builder import build_system
            from .engine.project import Project
            from .engine.split import run_whole_or_split
            say(id=job_id, event='stage', stage='building')
            project = Project(raw)
            built = time.perf_counter()
            system = build_system(project)
            build_ms = (time.perf_counter() - built) * 1000
            say(id=job_id, event='stage', stage='solving')
            # In its parts where the model's Split into parts says so and it pays, as `run` solves
            # a model it builds itself; built here, so that the page is told when it is.
            res = run_whole_or_split(project, system=system, build_ms=build_ms, on_progress=along, signal=stopped)
            if stopped():
                raise _Stopped()
            say(id=job_id, event='stage', stage='writing')
            _write_run(res, raw, job, options, kept)
        elif kind == 'replay':
            from .engine.probabilistic import run_realization
            say(id=job_id, event='stage', stage='building')
            design = {k: options[k] for k in ('seed', 'iterations', 'latin', 'varied', 'tornado')
                      if options.get(k) is not None}
            say(id=job_id, event='stage', stage='solving')
            # How far along it is, as a run says it, and stopped as a run is: left to
            # finish, a Stop could only end the engine, and all it holds with it.
            r = run_realization(raw, int(options.get('index') or 0), on_progress=along, signal=stopped, **design)
            if stopped():
                raise _Stopped()
            say(id=job_id, event='stage', stage='writing')
            _write_run(r['results'], raw, job, options, kept, replayed={
                'index': int(r['index']), 'iterations': int(r['iterations']),
                'values': [{'name': v['name'], 'value': float(v['value']), 'held': bool(v['held'])}
                           for v in r['values']]})
        elif kind == 'calibrate':
            from .engine.calibrate import calibrate
            say(id=job_id, event='stage', stage='solving')

            def step(p: Dict[str, Any]) -> None:
                # As JSON carries it to the page: a misfit that is not a number is null.
                throttled(detail=_plain({k: p.get(k) for k in ('evals', 'fx', 'best', 'values')}))

            result = calibrate(raw, targets=options.get('targets'), variables=options.get('variables'),
                               method=options.get('method'), max_evals=options.get('maxEvals'),
                               seed=options.get('seed'), on_progress=step, signal=stopped)
            if stopped():
                raise _Stopped()
            _write_json(job['out'], result)
        elif kind == 'local-sensitivity':
            from .engine.localsens import run_sensitivity
            say(id=job_id, event='stage', stage='solving')
            r = run_sensitivity(raw, options.get('parameters'), on_progress=along, signal=stopped)
            if stopped():
                raise _Stopped()
            say(id=job_id, event='stage', stage='writing')
            # Every state the page shows, by its name, with its derivatives.
            _write_json(job['out'], {
                't': r['t'], 'chosen': r['chosen'], 'stats': r['stats'],
                'states': [{'name': s['label'], 'y': r['y'][s['offset']],
                            'sens': [block[s['offset']] for block in r['sens']]}
                           for s in r['series'] if not s.get('hidden')],
            })
        elif kind == 'check-run':
            from .engine.checkrun import check_run
            from .engine.runner import run
            # The run this engine holds for the page, solved again more carefully
            # here and set against itself: the page need not fetch it to check it.
            held = (kept or {}).get(str(options.get('run')))
            if held is None or 'results' not in held:
                raise LookupError('This engine no longer holds that run: it may have been restarted since, '
                                  'or the run let go of. Run it again.')
            say(id=job_id, event='stage', stage='building')

            def careful(project: Any) -> Any:
                say(id=job_id, event='stage', stage='solving')
                res = run(project, on_progress=along, signal=stopped)
                if stopped():
                    raise _Stopped()
                return res

            report = check_run(held['results'], careful, model=held['model'])
            say(id=job_id, event='stage', stage='writing')
            _write_json(job['out'], report)
        elif kind == 're-evaluate':
            from .engine.builder import build_system
            from .engine.project import Project
            from .engine.runner import Results
            from .io.dataset import state_signature
            # An edit worked out over the states of a run held here, held in its
            # place: only the algebra over them changes, which is a build without a
            # single step -- as the page re-evaluates a run it holds itself.
            held = (kept or {}).get(str(options.get('run')))
            if held is None or 'results' not in held:
                raise LookupError('This engine no longer holds that run: it may have been restarted since, '
                                  'or the run let go of. Run it again.')
            was = held['results']
            say(id=job_id, event='stage', stage='building')
            project = Project(raw)
            built = time.perf_counter()
            system = build_system(project)
            if _remembers(system) or _remembers(was.system):
                raise NotReused('the model remembers')
            # The states, their order inside each block and what remembers, not the
            # counts of slots: an expression or a parameter added is still worked out
            # over the same states, and a list put in another order is not.
            if state_signature(system) != state_signature(was.system):
                raise NotReused('the states moved')
            res = Results(project, system, {'t': was.t, 'y': was.y, 'stats': was.stats},
                          {**(was.timing or {}), 'build_ms': (time.perf_counter() - built) * 1000, 'reused': True})
            say(id=job_id, event='stage', stage='writing')
            _write_run(res, raw, job, options, kept)
        elif kind == 'probabilistic':
            from .engine.probabilistic import run_probabilistic
            from .engine.project import js_truthy
            from .engine.split import let_crew_rest
            from .io.dataset import write_sample_archive
            say(id=job_id, event='stage', stage='building')
            # How many realisations at once the machine's memory has room for is the page's reckoning,
            # without the processes that a run in parts left waiting for the next.
            let_crew_rest()

            def tick(done: int, total: int) -> None:
                if stopped():
                    raise _Stopped()
                throttled(done=int(done), total=int(total))

            blocks = options.get('blocks')
            # A sample the page asked the engine to keep is this machine's to hold, and
            # may come to what the page drew from its memory rather than a tab's limits.
            held = (options.get('keep') is True and kept is not None
                    and not js_truthy(options.get('tornado')) and not js_truthy(options.get('gsa')))
            limits = {k: int(options[o]) for k, o in (('most_bytes', 'most'), ('asked_bytes', 'asked'))
                      if held and isinstance(options.get(o), (int, float)) and not isinstance(options.get(o), bool)}
            prob = run_probabilistic(
                raw,
                iterations=int(options.get('iterations', 100)),
                seed=int(options.get('seed', 1)),
                latin=options.get('latin', True) is not False,
                varied=options.get('varied'),
                keep=list(blocks) if blocks else None,
                workers=max(1, int(options.get('workers') or 1)),
                on_progress=tick,
                # And how far along the realisations being solved are, so that the
                # page's bar moves while a realisation of minutes is solved.
                on_part=lambda done, total, part: throttled(done=int(done), total=int(total), part=float(part)),
                # Stopped inside a realisation, not only between two: left to finish one of
                # minutes, a Stop could only end the engine, and all it holds with it.
                signal=stopped,
                large=options.get('large') is True,
                # A tornado, or a sensitivity design, in place of a sample.
                tornado=_unless_false(options.get('tornado')),
                gsa=_unless_false(options.get('gsa')),
                **limits,
            )
            say(id=job_id, event='stage', stage='writing')
            # A sample the page asked the engine to keep goes without its series.
            write_sample_archive(prob, job['out'], project=raw, series=not held)
            if held:
                kept[job_id] = {'sample': prob, 'model': raw}
        elif kind == 'open':
            # A results file the page handed over, opened here rather than in the tab, and held
            # as a run or a sample made here is.
            from .engine.builder import build_system
            from .engine.project import Project
            from .io.dataset import (DatasetError, read_dataset, read_sample, restore_results, sample_results,
                                     unzip, write_sample_archive)
            if options.get('keep') is not True or kept is None:
                raise ValueError('A file is opened here only to be held for the page: ask with "keep": true.')
            say(id=job_id, event='stage', stage='opening')
            with open(str(options.get('path')), 'rb') as f:
                entries = unzip(f.read())
            if options.get('part') == 'sample':
                sample = read_sample(entries)
                if sample is None:
                    raise DatasetError('The file carries no probabilistic run.')
                if sample['series'] is None:
                    raise DatasetError('The probabilistic run in the file was written without its series.')
                prob = sample_results(sample)
                if stopped():
                    raise _Stopped()
                say(id=job_id, event='stage', stage='writing')
                write_sample_archive(prob, job['out'], project=raw, stamp=sample['meta'].get('stamp'), series=False)
                kept[job_id] = {'sample': prob, 'model': raw}
            else:
                data = read_dataset(entries)
                if data is None:
                    raise DatasetError('The file holds a model and no run.')
                # Read against the page's model, built here: refused where its states are laid
                # out otherwise, as the page refuses it.
                project = Project(raw)
                res = restore_results(project, build_system(project), data)
                if stopped():
                    raise _Stopped()
                say(id=job_id, event='stage', stage='writing')
                meta = data['meta']
                _write_run(res, raw, job, options, kept, account={'stamp': meta.get('stamp'), 'log': meta.get('log')})
        else:
            raise ValueError(f"'{kind}' is not a kind of job this engine runs")
    except _Stopped:
        say(id=job_id, event='cancelled')
        return
    except Exception as e:  # noqa: BLE001 - every failure is the page's to show
        if stopped() or getattr(e, 'code', None) == 'aborted':
            say(id=job_id, event='cancelled')
            return
        say(**_error_event(job_id, e))
        return
    say(id=job_id, event='done', out=job['out'], ms=round((time.perf_counter() - started) * 1000))


def _unless_false(v: Any) -> Any:
    """A tornado or a sensitivity design as a job gives it: ``false`` is none,
    and anything else is ``design_for``'s to read, as the application reads
    it."""
    return None if v is False else v


def _plain(v: Any) -> Any:
    """A value as JSON holds it: arrays as lists, and a number that is not finite
    as null, as the page's JSON.stringify writes one."""
    import numpy as np
    if isinstance(v, dict):
        return {str(k): _plain(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [_plain(x) for x in v]
    if isinstance(v, np.ndarray):
        return [_plain(x) for x in v.tolist()]
    if isinstance(v, (bool, np.bool_)):
        return bool(v)
    if isinstance(v, (int, np.integer)):
        return int(v)
    if isinstance(v, (float, np.floating)):
        return float(v) if math.isfinite(v) else None
    return v


def _write_json(path: str, value: Any) -> None:
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(_plain(value), f, allow_nan=False)


def _by_block(res: Any) -> Optional[Dict[str, Any]]:
    """A run's outputs a block at a time (``byBlock``), as the page reads them back
    (``unpackOutputs`` in the application's src/sim/byblock.js) and as its
    ``packOutputs`` there writes them: every name an index holds, every kind,
    list of dimensions and unit numbered where it is first met; runs of outputs of
    one block with the same kind, dimensions, place of the nuclide in the index,
    unit, change over the run and one value for it; each output's index as numbers;
    and those values. None where an output is not what the page makes of its block
    and its index -- a label that is not the block and the index, a nuclide that is
    not in it -- for the list to go whole."""
    tables: List[Dict[Any, int]] = [{}, {}, {}, {}]
    lists: List[List[Any]] = [[], [], [], []]
    names, kinds, dims_of, units = range(4)

    def number(table: int, key: Any, value: Any) -> int:
        n = tables[table].get(key)
        if n is None:
            n = tables[table][key] = len(lists[table])
            lists[table].append(value)
        return n

    blocks: List[List[Any]] = []
    index: List[int] = []
    constants: List[float] = []
    last: Optional[List[Any]] = None
    outputs = res.outputs()
    for o in outputs:
        block, kind = o.get('block'), o.get('kind')
        dims = list(o.get('dims') or [])
        ix = o.get('index')
        if not isinstance(block, str) or not isinstance(kind, str) or not all(isinstance(d, str) for d in dims):
            return None
        if (ix is None) != (not dims):
            return None
        if ix is not None:
            ix = list(ix)
            if len(ix) != len(dims) or not all(isinstance(x, str) for x in ix):
                return None
        if o.get('label') != (block if ix is None else f"{block} [{', '.join(ix)}]"):
            return None
        nuclide = o.get('nuclide')
        place = -1
        if nuclide is not None:
            if ix is None or nuclide not in ix:
                return None
            place = ix.index(nuclide)
        unit = o.get('unit')
        if unit is not None and not isinstance(unit, str):
            return None
        k = number(kinds, kind, kind)
        d = number(dims_of, tuple(dims), dims)
        if ix is not None:
            index.extend(number(names, x, x) for x in ix)
        u = number(units, unit, unit)
        changes = 0 if o.get('timeDependent') is False else 1
        value = res.constant_of(o)
        has = 1 if isinstance(value, numbers.Real) and not isinstance(value, bool) and math.isfinite(value) else 0
        if has:
            constants.append(float(value))
        if last is not None and last[1:] == [block, k, d, place, u, changes, has]:
            last[0] += 1
        else:
            last = [1, block, k, d, place, u, changes, has]
            blocks.append(last)
    return {'count': len(outputs), 'names': lists[names], 'kinds': lists[kinds], 'dims': lists[dims_of],
            'units': lists[units], 'blocks': blocks, 'index': index, 'constants': constants}


def _page(res: Any, by_block: bool = False) -> Dict[str, Any]:
    """What the page reads of a run besides its series (the worker's ``donePayload``):
    the outputs as it lists them, each parameter's one value with it, the nuclides,
    the size of the state vector, how df/dy was had and what the zero floor held --
    so that it holds a run the engine holds without building the model itself. The
    outputs a block at a time where the page asks for them so (``by_block``:
    :func:`_by_block`), and whole where it does not or they will not go so."""
    from .engine.runlog import jacobian_of
    listed = _by_block(res) if by_block else None
    if listed is None:
        outputs = []
        for o in res.outputs():
            d = {'kind': o.get('kind'), 'block': o.get('block'), 'nuclide': o.get('nuclide'), 'dims': o.get('dims') or [],
                 'index': o.get('index'), 'label': o['label'], 'unit': o.get('unit'), 'constant': res.constant_of(o)}
            if o.get('timeDependent') is False:
                d['timeDependent'] = False
            outputs.append(d)
        listing = {'outputs': _plain(outputs)}
    else:
        listing = {'byBlock': listed}
    return {**listing, **_plain({'nuclides': list(res.nuclides), 'stateCount': res.system.layout.nstate,
                                 'jacobian': jacobian_of(res), 'heldAtZero': res.held_at_zero()})}


def _write_run(res: Any, raw: Any, job: Dict[str, Any], options: Dict[str, Any], kept: Optional[Dict[str, Any]],
               replayed: Optional[Dict[str, Any]] = None, account: Optional[Dict[str, Any]] = None) -> None:
    """A run's archive -- without its states, and the run kept, when the page asked
    for that -- with which realisation it replays, if it replays one; and, for a
    run opened from a file, the file's account of it (``account``: when it was
    made and its log) in place of this engine's."""
    from .io.dataset import write_dataset
    extra = {'replayed': replayed} if replayed is not None else {}
    if options.get('keep') is True and kept is not None:
        page = _page(res, by_block=options.get('outputs') == 'by block')
        write_dataset(res, job['out'], project=raw, states=False, **(account or {}),
                      extra={**extra, 'massBalance': _plain(res.mass_balance()), 'page': page})
        kept[str(job.get('id'))] = {'results': res, 'model': raw, 'by_label': None}
    else:
        write_dataset(res, job['out'], project=raw, extra=extra or None)


def answer_query(query: Dict[str, Any], kept: Dict[str, Any], say: Callable[..., None]) -> None:
    """A question about a kept run, answered with ``done`` or ``error`` under the
    question's own id."""
    query_id = str(query.get('id'))
    op = query.get('op')
    run_id = str(query.get('run'))
    try:
        if op == 'forget':
            kept.pop(run_id, None)
            say(id=query_id, event='done')
            return
        held = kept.get(run_id)
        if held is None:
            raise LookupError('This engine no longer holds that run: it may have been restarted since, '
                              'or the run let go of. Run it again.')
        raw = held['model']
        if 'sample' in held:
            _answer_sample(op, held['sample'], raw, query)
            say(id=query_id, event='done', out=query.get('out'))
            return
        res = held['results']
        if op == 'series':
            import numpy as np
            labels = [str(x) for x in (query.get('labels') or [])]
            by_label = held['by_label']
            if by_label is None:
                by_label = held['by_label'] = {o['label']: o for o in res.outputs()}
            missing = [x for x in labels if x not in by_label]
            if missing:
                raise LookupError(f"The engine's run has no series called {missing[0]!r}"
                                  + (f' (nor {len(missing) - 1} more)' if len(missing) > 1 else '') + '.')
            columns = res.series_many([by_label[x] for x in labels]) if labels else []
            data = (np.concatenate([np.asarray(c, dtype='<f8').reshape(-1) for c in columns])
                    if columns else np.zeros(0, dtype='<f8'))
            with open(query['out'], 'wb') as f:
                f.write(data.astype('<f8').tobytes())
        elif op == 'archive':
            from .io.dataset import write_dataset
            write_dataset(res, query['out'], project=raw)
        elif op in ('holdings', 'scene-flows'):
            # What the diagram and a scene's arrows read of the run, worked out here
            # where the run is held: only that goes to the page, not every state of it.
            from .engine.flows import held_and_carried, holdings_answer, scene_flows, scene_flows_answer
            which = query.get('family' if op == 'holdings' else 'nuclide')
            which = which if isinstance(which, str) else None
            data = (holdings_answer(held_and_carried(res, which), len(res.t)) if op == 'holdings'
                    else scene_flows_answer(scene_flows(res, query.get('shapes') or [], which), len(res.t)))
            with open(query['out'], 'wb') as f:
                f.write(data)
        elif op == 'account':
            # Where it goes: one family's account over the run, worked out here too.
            from .engine.flows import account_answer, flow_account
            which = query.get('family')
            data = account_answer(flow_account(res, which if isinstance(which, str) else None))
            with open(query['out'], 'wb') as f:
                f.write(data)
        elif op == 'profile':
            # A chain read by place, for a Profile part: worked out here too.
            from .engine.profiles import chain_profile, profile_answer
            chain, which = query.get('chain'), query.get('nuclide')
            data = profile_answer(chain_profile(res, chain if isinstance(chain, str) else None,
                                                which if isinstance(which, str) else None))
            with open(query['out'], 'wb') as f:
                f.write(data)
        elif op in SAMPLE_QUERIES:
            raise LookupError('That run is not a probabilistic run: it has no realisations to ask about.')
        else:
            raise ValueError(f"'{op}' is not something this engine is asked")
    except Exception as e:  # noqa: BLE001 - the page's to show
        say(**_error_event(query_id, e))
        return
    say(id=query_id, event='done', out=query.get('out'))


#: What a kept sample is asked, besides ``archive`` and ``forget``.
SAMPLE_QUERIES = ('bands', 'realisations', 'column', 'realisation')


def _answer_sample(op: str, prob: Any, raw: Any, query: Dict[str, Any]) -> None:
    """A question about a kept sample, its answer written to ``query['out']``:
    little-endian doubles, laid out as the module's notes say."""
    import numpy as np
    from .engine.analysis import bands, with_inputs
    if op == 'archive':
        from .io.dataset import write_sample_archive
        write_sample_archive(prob, query['out'], project=raw)
        return
    if op not in SAMPLE_QUERIES:
        raise ValueError(f"'{op}' is not something this engine is asked of a probabilistic run")
    prob = with_inputs(prob)
    n = int(prob.iterations)
    # The realisations held: all of them, or fewer for a part of a run.
    held = int(np.asarray(prob.ran).size)
    count = len(prob.values)

    def rows(k: int) -> np.ndarray:
        # Realisations down, the times (one for a varied parameter) across, in
        # the precision they are held in until what was asked is taken out.
        return np.asarray(prob.values[k]).reshape(held, -1)

    parts = []
    if op == 'bands':
        mask = query.get('mask')
        if mask is not None:
            mask = np.asarray(mask, dtype=bool)
            if mask.size != n:
                raise ValueError(f'The mask has {mask.size} entries for {n} realisations.')
        for band in bands(prob, query.get('percentiles'), mask):
            parts += [*band['q'], band['mean'], band['sd']['sd'], band['sd']['n'], band['med']['errLo'],
                      band['med']['errHi'], band['med']['bodyLo'], band['med']['bodyHi']]
    else:
        asked = query.get('series') or []
        wrong = [k for k in asked if not (isinstance(k, int) and 0 <= k < count)]
        if wrong:
            raise LookupError(f'The probabilistic run has no series {wrong[0]!r}: it has {count}, from 0.')
        for k in asked:
            m = rows(k)
            if op == 'realisations':
                parts.append(m)
            elif op == 'column':
                parts.append(m[:, min(m.shape[1] - 1, max(0, int(query.get('at') or 0)))])
            else:
                # Brought into the realisations held: a part of a run holds fewer than the design has.
                parts.append(m[min(held - 1, max(0, int(query.get('index') or 0)))])
    data = (np.concatenate([np.asarray(p, dtype='<f8').reshape(-1) for p in parts]) if parts
            else np.zeros(0, dtype='<f8'))
    with open(query['out'], 'wb') as f:
        f.write(data.tobytes())


def serve(stdin: Optional[TextIO] = None, stdout: Optional[TextIO] = None) -> None:
    """Reads jobs until standard input closes. See the module's notes."""
    out = stdout if stdout is not None else _protocol_stream()
    source = stdin if stdin is not None else sys.stdin
    lock = threading.Lock()

    def say(**event: Any) -> None:
        with lock:
            out.write(json.dumps(event) + '\n')
            out.flush()

    jobs: 'queue.Queue[Optional[Dict[str, Any]]]' = queue.Queue()
    queries: 'queue.Queue[Optional[Dict[str, Any]]]' = queue.Queue()
    cancelled = set()
    # The runs kept for their pages to ask about, by job id: the results, the
    # model they were made from, and their series by label once asked for; or a
    # probabilistic run's sample and its model.
    kept: Dict[str, Any] = {}

    def read() -> None:
        # On a thread of its own, so a cancel is heard while a job runs.
        for line in source:
            line = line.strip()
            if not line:
                continue
            try:
                msg = json.loads(line)
            except ValueError:
                continue
            op = msg.get('op')
            if op == 'cancel':
                cancelled.add(str(msg.get('id')))
            elif op == 'job':
                jobs.put(msg)
            elif op in ('series', 'archive', 'forget', 'holdings', 'scene-flows', 'profile', 'account', *SAMPLE_QUERIES):
                queries.put(msg)
        jobs.put(None)
        queries.put(None)

    def answer() -> None:
        # Beside the jobs: a page reading one run while the next one solves.
        while True:
            query = queries.get()
            if query is None:
                return
            answer_query(query, kept, say)

    threading.Thread(target=read, daemon=True).start()
    answering = threading.Thread(target=answer, daemon=True)
    answering.start()
    say(**_engine_detail())
    from .engine.split import keep_crew, let_crew_go
    keep_crew(CREW_IDLE_S)
    try:
        while True:
            job = jobs.get()
            if job is None:
                # What was asked before standard input closed is answered first.
                answering.join()
                return
            job_id = str(job.get('id'))
            if job_id in cancelled:
                say(id=job_id, event='cancelled')
                continue
            run_job(job, say, lambda: job_id in cancelled, kept)
    finally:
        let_crew_go()


if __name__ == '__main__':
    serve()
