"""Solving a model in its independent parts, at the same time.

A port of the application's ``src/sim/split.js`` and of the coordinator in its
simulation worker. :mod:`kompartment.engine.partition` finds the parts of a
model that cannot reach each other -- on an assessment, one per decay chain --
and this decides whether solving them side by side pays for the model in
hand, and does it: the whole model is built (its Jacobian says where the parts
are, and its system is what every series is worked out from afterwards), the
*jobs* -- sets of materials whose states reach no other job's -- are packed
into one bin per core, each bin -- the model with every material switched off
but its jobs' -- is built once and run in a worker process on the model's
output grid at its own steps, and every state is filed back into the whole
model's vector by name. What comes out is an ordinary
:class:`~kompartment.engine.runner.Results` of the whole model whose states
were integrated in pieces.

**Not bit for bit the whole model's.** Each bin takes the steps its own
states need rather than the steps the stiffest state anywhere needs, which is
the point, and so agrees with the whole to within the tolerance. The jobs of
one bin share its steps, so how they are packed -- which follows the number of
processes -- changes the last digits, as it does in the application; a bin is
the same run in whichever process takes it.

**A bin is built once, as in the application.** Wherever the model's
equations and transports come along into every part -- on a real assessment,
most of a build -- a build costs about the same whatever part of the model it
holds: a job built on its own pays nearly a whole build to solve a sliver of
the model, and a model of a few dozen parts spends its run building. So the
jobs are packed by their states into as many bins as there
are processes, the application's ``packJobs`` and ``binJobs``, and the plans
are the application's (``PlanParity`` in the tests) in everything but how
auto weighs the cost: a build here is taken to shrink with the part, as it
does on a model of independent chains -- a twelfth of a 10,080-state model
built in 0.18 of the whole's time, half of it in 0.46 -- until a split of the
model has been timed and the part of a build that does not shrink is known.

**Each part apart, once a run is timed, as in the application.** A bin takes
at least the steps its stiffest part needs, and often more, and every part in
it takes them all. So once a run of the model has been timed here, auto
solves each part apart (``apart``, :func:`plan_split`), as the application
and the C++ engine do: the processes take the parts one after another, the
largest first, as each comes free (:func:`split_work`), up to
:data:`PARTS_A_WORKER` a process; past it, and for a split asked for
(``on``), the parts are packed as above. Not before: until then the whole is
estimated from a split's bins (:func:`whole_solve_ms`), and parts alone take
fewer steps than it does. A part alone is held to the tolerances at its own
steps, so a small state that empties fast may be further off at an output
time than in a bin, within what the tolerances allow.

**What auto learns** -- a whole solve's time, a split's measured gain, the
part of a build that does not shrink -- is kept by the model's layout, the
path it runs on (compiled or not) and this engine's code, in a file in the
cache directory (``KOMPARTMENT_CACHE``, else the user's cache directory), so a
script run in a process of its own decides from the runs before it.
Compilation is timed apart and left out: it is paid once.

**Refused, whatever the setting, where it would be wrong or cannot work:** a
model the partition declines (a delay, a snapshot or an event reaches across
parts without showing in the Jacobian); output at the solver's own steps,
which differ in every part; a model with no materials to divide by; one part
holding everything; one core; and a run that is itself in a worker process.
Unlike the application, a SciPy solver is allowed: here it is native, where
each of the application's workers would download a Python runtime. And one
refusal the application does not make, because it gets it wrong: a min/max
whose target reads states of more than one job (a peak of a total over
nuclides) cannot be given back by any part, so such a model is solved whole.
The application splits it and reports the target's current value as its
peak.

**Carried back:** besides the states, each part's run leaves its recorders'
histories (``System.run_state``); a min/max or running mean is taken from the
job that owns the states its target reads, and put on the whole system, so
their series are the run's.

The processes are started with ``spawn``, so this is safe on every platform,
and they load only this package, never the caller's script: a script needs no
``if __name__ == '__main__':`` guard for a run to be split, as it would for a
process pool of its own.
"""

from __future__ import annotations

import contextlib
import copy
import hashlib
import json
import math
import multiprocessing as mp
import os
import re
import sys
import time
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence

import numpy as np

from ..io.csv import JS_WHITESPACE
from ..simulation import add_method_steps
from .partition import partition_of

__all__ = ['SPLIT_MODES', 'SHARED_WORK', 'AUTO_STATES', 'AUTO_SOLVE_MS', 'AUTO_GAIN', 'AUTO_GAIN_UNTIMED',
           'START_MS', 'PARTS_A_WORKER', 'state_keys', 'state_materials', 'split_jobs', 'job_cost', 'pack_jobs',
           'plan_split', 'bin_jobs', 'split_work', 'part_model', 'place_states', 'assemble_parts', 'build_part',
           'run_split', 'whole_solve_ms', 'whole_layers',
           'run_whole_or_split']

#: The setting, as the application's Simulation section offers it.
SPLIT_MODES = [
    ('auto', 'auto', 'Split the model into its independent parts when that is expected to be clearly faster on '
                     'this machine: a large model that falls apart into several decay chains of comparable size, '
                     'with the cores to run them side by side.'),
    ('on', 'always', 'Split whenever the model can be split: every part that cannot reach another is solved in a '
                     'worker of its own, at its own steps.'),
    ('off', 'never', 'Solve the whole model as one system, as it always was.'),
]

# --- the cost model: the application's structure, this engine's numbers ----------------------
#
# The formulas are the application's; the numbers were measured on this engine
# (made-up models of independent decay chains, 2,400 to 28,800 states, on a
# 10-core machine), not copied: the application's workers are threads of a
# browser that start in a quarter of a second, where each of these is a new
# Python process that has to import the engine and load its compiled kernels.

#: The share of a derivative call every part pays whatever its size. Here it
#: is the solver's own work per step, which does not shrink with the part: a
#: part of an eighth of a 9,600-state model took 22% of the whole model's
#: solve, which is ``0.1 + 0.9 x 0.125`` (with its fewer steps counted in).
#: The share falls as the model grows -- 0.3 at 2,400 states, near nothing at
#: 19,200 -- so this is its value where auto has a choice to make, and the
#: prediction is pessimistic for anything larger.
SHARED_WORK = 0.1

#: Auto splits a model it has not timed only from this many states up: below
#: about 7,000 states a split of these models was measured slower than the
#: whole, the processes' start eating what the parts save.
AUTO_STATES = 10000

#: Auto splits a model it has timed only when a whole solve took this long: a
#: split was measured at break-even about a second, and at 1.3x or more from
#: a second and a half.
AUTO_SOLVE_MS = 1500.0

#: How much faster auto wants the split to be expected, or measured, to be.
AUTO_GAIN = 1.2

#: The same, for a model whose solve time is not known yet: a larger margin
#: than the application's 1.6, since the start below is a larger share of a
#: run here and the shape alone does not see it.
AUTO_GAIN_UNTIMED = 2.0

#: Starting a worker process and loading the engine into it, in wall time,
#: once per run (the processes start side by side): spawning and importing,
#: 0.2 to 0.3 s for one to ten processes; the first build in a process, which
#: loads the compiled kernels, 0.2 to 0.3 s more than any later one; and the
#: states coming back and the processes closing.
START_MS = 650.0

#: The most parts a process takes one after another, where a timed model's
#: parts are solved apart (:func:`plan_split`); past it, the parts are packed
#: by their states, a bin per process. The application's ``PARTS_A_WORKER``,
#: and the C++ engine's ``part_bins`` for a thread: the structure's, not a
#: number of this engine's.
PARTS_A_WORKER = 16


def _to_fixed(x: float, digits: int) -> str:
    """``x.toFixed(digits)``: a tie goes to the larger, as JavaScript rounds."""
    q = Decimal(1).scaleb(-digits)
    return str(Decimal(float(x)).quantize(q, rounding=ROUND_HALF_UP))


def _js_round(x: float) -> int:
    """``Math.round``: halves up."""
    return int(math.floor(x + 0.5))


# --- names and materials of the states ------------------------------------------------------

def state_keys(layout: Any) -> Optional[List[str]]:
    """A name for each state that is the same for the same state in any build
    of the model, whichever materials that build has (``stateKeys``): the
    block, its index, and for a far-field path the cell; a mass-balance budget
    by its term and family. None when two states come out with one name."""
    n = int(layout.nstate)
    keys: List[Optional[str]] = [None] * n
    space = layout.index_space
    for entry in layout.states:
        kind = entry.kind
        farf = entry.get('farf')
        if kind == 'farfield' and farf is not None:
            names = space.index_names(farf.list_name) if farf.list_name else [None]
            for o in range(farf.other_width):
                others = space.tuple_at(farf.other_dims, o) if farf.other_dims else []
                base = entry.base + o * farf.ncells * farf.nnuc
                for m in range(farf.nnuc):
                    index = []
                    k = 0
                    for dim in entry.dims:
                        if dim == farf.list_name:
                            index.append(names[m])
                        else:
                            index.append(others[k])
                            k += 1
                    joined = ','.join('' if v is None else str(v) for v in index)
                    for cell in range(farf.ncells):
                        keys[base + cell * farf.nnuc + m] = f'{kind}:{entry.name}[{joined}]#{cell}'
            continue
        budget = entry.get('budget')
        if kind == 'budget' and budget is not None:
            nfam, families, terms = budget['nfam'], budget['families'], budget['terms']
            for t, term in enumerate(terms):
                for f in range(nfam):
                    keys[entry.base + t * nfam + f] = f'budget:{term}:{families[f]}'
            continue
        dims = list(entry.dims or [])
        for off in range(entry.width):
            index = space.tuple_at(dims, off) if dims else []
            keys[entry.base + off] = f"{kind}:{entry.name}[{','.join(index)}]"
    seen = set()
    for k in keys:
        if k is None or k in seen:
            return None
        seen.add(k)
    return keys  # type: ignore[return-value]


def _material_dim(space: Any, root: Optional[str], dims: Sequence[str]) -> int:
    """The dimension of a block that is its material, as the runner reads it:
    a list whose root is the material catalogue and that is not a mapping."""
    if not root:
        return -1
    for i, d in enumerate(dims):
        if not space.has(d):
            continue
        lst = space.get(d)
        if not lst.mapping and lst.root_name == root:
            return i
    return -1


def state_materials(layout: Any) -> List[Optional[str]]:
    """The material each state belongs to, or None for one that is not per
    material (``stateMaterials``)."""
    from .massbalance import UNINDEXED
    out: List[Optional[str]] = [None] * int(layout.nstate)
    space = layout.index_space
    material_list = space.get(layout.material_list) if layout.material_list else None
    root = material_list.root_name if material_list is not None else None
    for entry in layout.states:
        farf = entry.get('farf')
        if entry.kind == 'farfield' and farf is not None:
            if not farf.list_name:
                continue
            names = space.index_names(farf.list_name)
            for o in range(farf.other_width):
                base = entry.base + o * farf.ncells * farf.nnuc
                for m in range(farf.nnuc):
                    for cell in range(farf.ncells):
                        out[base + cell * farf.nnuc + m] = names[m]
            continue
        budget = entry.get('budget')
        if entry.kind == 'budget' and budget is not None:
            nfam, families, terms = budget['nfam'], budget['families'], budget['terms']
            for t in range(len(terms)):
                for f in range(nfam):
                    out[entry.base + t * nfam + f] = None if families[f] == UNINDEXED else families[f]
            continue
        dims = list(entry.dims or [])
        md = _material_dim(space, root, dims)
        if md < 0:
            continue
        for off in range(entry.width):
            out[entry.base + off] = space.tuple_at(dims, off)[md]
    return out


# --- the jobs -------------------------------------------------------------------------------

def _recorder_owners(system: Any, owner: np.ndarray, smallest: int,
                     job_of_material: Optional[Dict[str, int]] = None) -> Any:
    """For every entry of a recorder that remembers (a min/max, a running mean):
    ``(key, job, slot)`` -- its name, the job whose states its target reads,
    and its place in the whole system's histories -- or a refusal, when those
    states are in more than one job and no part can give it back."""
    from .jacobian import state_dependencies
    out = []
    remembering = [r for r in system.recorders if r.kind in ('min_max', 'running_mean') and r.mem >= 0]
    if not remembering:
        return out
    deps = state_dependencies(system)
    layout = system.layout
    space = layout.index_space
    material_list = space.get(layout.material_list) if layout.material_list else None
    root = material_list.root_name if material_list is not None else None
    for rec in remembering:
        target = rec.aux['target']
        md = _material_dim(space, root, list(rec.dims or []))
        for off in range(rec.width):
            reads = deps.get(target.base + off)
            jobs = sorted({int(owner[s]) for s in (reads.tolist() if reads is not None else [])})
            if len(jobs) > 1:
                return (f"'{rec.name}' remembers a value read from more than one part, so no part can give it "
                        'back')
            index = space.tuple_at(rec.dims, off) if rec.dims else []
            # A target that reads no state is the same in every build that holds the
            # entry, but an entry per material is built only where its material is
            # switched on: it is that job's to give back (the smallest job's never
            # held it, and the split was solved whole instead).
            if jobs:
                job = jobs[0]
            elif md >= 0 and job_of_material:
                job = job_of_material.get(index[md], smallest)
            else:
                job = smallest
            out.append((f"{rec.kind}:{rec.name}[{','.join(index)}]", job, rec.mem + off))
    return out


def split_jobs(system: Any) -> Dict[str, Any]:
    """The jobs a model's parts make: sets of materials, each with the states it
    owns (``splitJobs``).

    A job is built by switching every other material off, so parts that share
    a material are merged. A part with no material at all is in every job's
    build and is taken from whichever job is smallest.
    """
    part = partition_of(system)
    if not part['ok']:
        return {'ok': False, 'why': part['refusal']}
    layout = system.layout
    if not layout.material_list:
        return {'ok': False, 'why': 'the model has no materials to divide it by'}
    if part['count'] < 2:
        return {'ok': False, 'why': 'the model is one part: every state can reach every other'}
    keys = state_keys(layout)
    if keys is None:
        return {'ok': False, 'why': 'two states of the model share a name, so a part could not be filed back by it'}
    materials = state_materials(layout)
    n = int(layout.nstate)
    of = part['of']
    count = part['count']

    # Parts that share a material are one job.
    parent = list(range(count))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    first_part: Dict[str, int] = {}
    for i in range(n):
        m = materials[i]
        if m is None:
            continue
        p = int(of[i])
        was = first_part.get(m)
        if was is None:
            first_part[m] = p
        elif find(was) != find(p):
            parent[find(p)] = find(was)
    # The groups with a material, numbered in the order they first appear.
    job_of = [-1] * count
    jobs: List[Dict[str, Any]] = []
    carries = [False] * count
    for i in range(n):
        if materials[i] is not None:
            carries[int(of[i])] = True
    for p in range(count):
        if not carries[p]:
            continue
        r = find(p)
        if job_of[r] < 0:
            job_of[r] = len(jobs)
            jobs.append({'materials': [], 'seen': set(), 'states': 0})
        job_of[p] = job_of[r]
    if len(jobs) < 2:
        return {'ok': False, 'why': 'every part shares a material with another, so the model builds as one job'}
    owner = np.zeros(n, dtype=np.int64)
    for i in range(n):
        j = job_of[find(int(of[i]))]
        owner[i] = j
        if j >= 0:
            jobs[j]['states'] += 1
            m = materials[i]
            if m is not None and m not in jobs[j]['seen']:
                jobs[j]['seen'].add(m)
                jobs[j]['materials'].append(m)
    # The parts with no material go to the smallest job, which every build
    # holds them anyway.
    smallest = 0
    for k, jb in enumerate(jobs):
        if jb['states'] < jobs[smallest]['states']:
            smallest = k
    for i in range(n):
        if owner[i] < 0:
            owner[i] = smallest
            jobs[smallest]['states'] += 1
    # A material the model has but no state carries rides with the smallest
    # job, so that every material is switched on somewhere.
    placed = {m for jb in jobs for m in jb['materials']}
    for m in layout.index_space.index_names(layout.material_list):
        if m not in placed:
            jobs[smallest]['materials'].append(m)
            jobs[smallest]['seen'].add(m)
    job_of_material = {m: k for k, jb in enumerate(jobs) for m in jb['materials']}
    recorders = _recorder_owners(system, owner, smallest, job_of_material)
    if isinstance(recorders, str):
        return {'ok': False, 'why': recorders}
    return {'ok': True, 'jobs': [{'materials': list(jb['materials']), 'states': jb['states']} for jb in jobs],
            'owner': owner, 'keys': keys, 'parts': count, 'recorders': recorders}


def job_cost(states: int, total: int) -> float:
    """A job's share of a whole derivative call, from its share of the states."""
    return SHARED_WORK + (1 - SHARED_WORK) * (states / total if total > 0 else 1)


def pack_jobs(costs: Sequence[float], workers: int) -> List[List[int]]:
    """Jobs into ``workers`` bins, largest first into the least loaded: the
    longest-processing-time rule (``packJobs``)."""
    n = max(1, min(int(workers), len(costs)))
    load = [0.0] * n
    bins: List[List[int]] = [[] for _ in range(n)]
    order = sorted(range(len(costs)), key=lambda i: (-costs[i], i))
    for j in order:
        k = 0
        for b in range(1, n):
            if load[b] < load[k]:
                k = b
        load[k] += costs[j]
        bins[k].append(j)
    return [sorted(b) for b in bins]


def plan_split(system: Any, project: Any, *, mode: Any = 'auto', workers: int = 1, nest: bool = True,
               build_ms: float = 0.0, known: Optional[Dict[str, Any]] = None, on_grid: bool = False,
               apart: bool = True) -> Dict[str, Any]:
    """Whether to split this run, and how (``planSplit``).

    The jobs are packed by their states into one bin per core, as the
    application packs them, and a bin is built once (:func:`bin_jobs`). The
    prediction is the application's cost model: each bin costs its share of
    the whole model's build and of its solve, the bins run side by side, and
    each worker costs a start -- with this engine's numbers. ``known`` is the
    whole model's solve time from an earlier run of this layout here
    (``{'solve_ms', 'gain'}``); without it the ratio is judged on the model's
    shape alone, with a larger margin and only for a large model. ``known``
    may hold ``build_fixed`` too, the share of a whole build each part pays
    whatever it holds, as a split measured it; without it a part's build is
    taken to shrink as its solve does.

    Then, where the split is auto's and a run of the model has been timed
    (``known['solve_ms']``), each part is solved apart instead (``apart``):
    as many processes as there are bins take the parts one after another, the
    largest first (:func:`split_work`), up to :data:`PARTS_A_WORKER` a
    process; past it the bins stand. ``apart=False`` keeps the bins whatever
    has been timed. The application's rule, and the C++ engine's.

    Returns ``{'use', 'mode', 'why', ...}``; when ``use``, also ``jobs``,
    ``owner``, ``keys``, ``bins``, ``parts``, ``predicted`` and ``recorders``;
    where the parts are solved apart, ``apart`` and ``workers``, the processes
    that solve them.
    """
    plan = _plan_by_states(system, project, mode=mode, workers=workers, nest=nest, build_ms=build_ms, known=known,
                           on_grid=on_grid)
    solve_ms = _known_value(known, 'solve_ms')
    if not apart or not plan['use'] or plan['mode'] != 'auto' or solve_ms is None or not math.isfinite(solve_ms):
        return plan
    parts = len(plan['jobs'])
    # As many processes as the bins, one a core. The application may give
    # parts solved apart more workers than it has shares, a browser's shares
    # stopping short of its cores (``MOST_APART_WORKERS``); here a share is a
    # core already.
    processes = len(plan['bins'])
    if parts <= processes or parts > PARTS_A_WORKER * processes:
        return plan
    plan['apart'] = True
    plan['workers'] = processes
    plan['why'] = (re.sub(r',? on \d+ cores$', '', plan['why'])
                   + f'; each of its {parts} parts solved apart, on {processes} cores')
    return plan


def _plan_by_states(system: Any, project: Any, *, mode: Any, workers: int, nest: bool, build_ms: float,
                    known: Optional[Dict[str, Any]], on_grid: bool) -> Dict[str, Any]:
    """The split by states (``planByStates``): whether to split, and into how
    many bins; see :func:`plan_split`."""
    m = mode if mode in ('on', 'off') else 'auto'

    def no(why: str, **extra: Any) -> Dict[str, Any]:
        return {'use': False, 'mode': m, 'why': why, **extra}

    if m == 'off':
        return no('switched off')
    if not getattr(system.layout, 'nstate', 0):
        return no('the model has nothing to integrate')
    if not on_grid and getattr(project, 'output_mode', 'grid') != 'grid':
        return no('the results are reported at the solver’s own steps, which would be different in every part')
    if not nest:
        return no('this run is itself in a worker process, which does not start more')
    found = split_jobs(system)
    if not found['ok']:
        return no(found['why'])
    n = int(system.layout.nstate)
    cores = max(1, int(math.floor(workers)))
    if cores < 2:
        return no('there is one core to run on')
    # Packed by states: a bin is one build, so the work every part repeats is
    # paid once per bin whatever it holds.
    bins = pack_jobs([j['states'] for j in found['jobs']], cores)
    bin_states = [sum(found['jobs'][j]['states'] for j in b) for b in bins]
    load = max(job_cost(s, n) for s in bin_states)
    plan = {'use': True, 'mode': m, 'jobs': found['jobs'], 'owner': found['owner'], 'keys': found['keys'],
            'bins': bins, 'parts': found['parts'], 'predicted': None, 'why': '', 'recorders': found['recorders']}
    largest = max(j['states'] for j in found['jobs'])
    size = f"{len(found['jobs'])} parts, the largest {_js_round(100 * largest / n)}% of the states"
    if m == 'on':
        plan['why'] = f'asked for: {size}, on {len(bins)} cores'
        return plan
    # Auto. A split this model has had, measured, decides. (What earlier runs measured is
    # a number or nothing: an entry written by hand as anything else is not known.)
    gain = _known_value(known, 'gain')
    if gain is not None:
        if gain < AUTO_GAIN:
            return no(f'split, it was measured at {_to_fixed(gain, 1)}×, which is not enough to be worth it')
        plan['predicted'] = gain
        plan['why'] = f'{size}; measured at {_to_fixed(gain, 1)}× the last time, on {len(bins)} cores'
        return plan
    S = _known_value(known, 'solve_ms')
    if S is not None and math.isfinite(S):
        B = max(0.0, float(build_ms))
        fixed = _known_value(known, 'build_fixed')
        if fixed is None:
            predicted = S / (load * (B + S) + START_MS)
        else:
            # The part of a build that does not shrink with the part, as a
            # split of this model measured it.
            bin_ms = max(B * (fixed + (1 - fixed) * s / n) + S * job_cost(s, n) for s in bin_states)
            predicted = S / (bin_ms + START_MS)
        if S < AUTO_SOLVE_MS:
            return no(f'a whole solve takes {_js_round(S)} ms, too short to be worth dividing', predicted=predicted)
        if predicted < AUTO_GAIN:
            return no(f'{size}; expected {_to_fixed(predicted, 1)}× on {len(bins)} cores, not enough',
                      predicted=predicted)
        plan['predicted'] = predicted
        plan['why'] = f'{size}; expected {_to_fixed(predicted, 1)}× faster on {len(bins)} cores'
        return plan
    shape = 1 / load
    if n < AUTO_STATES:
        return no(f'{n:,} states, too few to be worth dividing before a run has been timed', predicted=shape)
    if shape < AUTO_GAIN_UNTIMED:
        return no(f'{size}; at most {_to_fixed(shape, 1)}× on {len(bins)} cores, not enough', predicted=shape)
    plan['predicted'] = shape
    plan['why'] = f'{size}; up to {_to_fixed(shape, 1)}× faster on {len(bins)} cores'
    return plan


def bin_jobs(plan: Dict[str, Any]) -> Dict[str, Any]:
    """The plan's bins as the jobs the processes are given (``binJobs``): one
    per bin, its jobs' materials together, built once however many of the
    model's parts it holds -- with which of the whole model's states each
    files (``owner``) and which recorders' histories each gives back
    (``recorders``, as :func:`split_jobs` gives them, by bin)."""
    bin_of = np.zeros(len(plan['jobs']), dtype=np.int64)
    for b, members in enumerate(plan['bins']):
        for j in members:
            bin_of[j] = b
    jobs = [{'materials': [m for j in members for m in plan['jobs'][j]['materials']],
             'states': sum(plan['jobs'][j]['states'] for j in members)} for members in plan['bins']]
    owner = bin_of[np.asarray(plan['owner'], dtype=np.int64)]
    recorders = [(key, int(bin_of[job]), slot) for key, job, slot in plan.get('recorders') or []]
    return {'jobs': jobs, 'owner': owner, 'recorders': recorders}


def split_work(plan: Dict[str, Any]) -> Dict[str, Any]:
    """What the processes are given (``splitWork``): each part on its own,
    where the plan solves the parts apart (``apart``), else each process's
    bin, its jobs' materials together (:func:`bin_jobs`) -- with which job
    owns each of the whole model's states (``owner``) and which recorders'
    histories each gives back (``recorders``), as :func:`bin_jobs` gives
    them."""
    if not plan.get('apart'):
        return bin_jobs(plan)
    return {'jobs': [{'materials': list(j['materials']), 'states': j['states']} for j in plan['jobs']],
            'owner': np.asarray(plan['owner'], dtype=np.int64),
            'recorders': [(key, int(job), slot) for key, job, slot in plan.get('recorders') or []]}


# --- one job's model -------------------------------------------------------------------------

def part_model(model: Dict[str, Any], keep: Sequence[str], copy_it: bool = True) -> Dict[str, Any]:
    """The model as one job builds it: every material switched off but its own
    (``partModel``)."""
    out = copy.deepcopy(model) if copy_it else model
    want = set(keep)
    for lst in out.get('index_lists') or []:
        if not (lst.get('for_contaminants') or lst.get('for_nuclides')):
            continue
        indices = []
        for i in lst.get('indices') or []:
            idx = {'name': i, 'enabled': True} if isinstance(i, str) else dict(i)
            if idx.get('name') not in want:
                idx['enabled'] = False
            indices.append(idx)
        lst['indices'] = indices
    if isinstance(out.get('nuclides'), list):
        out['nuclides'] = [n for n in out['nuclides'] if n in want]
    return out


def _is_material_index(model: Dict[str, Any], name: str) -> bool:
    for lst in model.get('index_lists') or []:
        if not (lst.get('for_contaminants') or lst.get('for_nuclides')):
            continue
        for i in lst.get('indices') or []:
            if (i if isinstance(i, str) else (i or {}).get('name')) == name:
                return True
    return False


def _switch_on(model: Dict[str, Any], name: str) -> Dict[str, Any]:
    out = copy.deepcopy(model)
    for lst in out.get('index_lists') or []:
        if not (lst.get('for_contaminants') or lst.get('for_nuclides')):
            continue
        for i in lst.get('indices') or []:
            if isinstance(i, dict) and i.get('name') == name:
                i['enabled'] = True
    if isinstance(out.get('nuclides'), list) and name not in out['nuclides']:
        catalogue = next((lst for lst in out.get('index_lists') or [] if lst.get('for_contaminants')), None)
        order = [(i if isinstance(i, str) else i.get('name')) for i in (catalogue or {}).get('indices') or []]
        on = set(out['nuclides']) | {name}
        out['nuclides'] = [n for n in order if n in on]
    return out


_PINNED = re.compile(r"'([^']+)' is disabled in '([^']+)'")


def build_part(model: Dict[str, Any]) -> Any:
    """A job's model, built, switching back on any material its equations name
    outright -- ``k[C-14]`` -- and trying again (``buildPart``). ``(project,
    system, pinned)``."""
    from .builder import build_system
    from .project import Project
    pinned: List[str] = []
    current = model
    while True:
        try:
            project = Project(current)
            return project, build_system(project), pinned
        except Exception as e:  # noqa: BLE001 - only a pin to a switched-off material is retried
            found = _PINNED.search(str(e))
            if not found or found.group(1) in pinned or not _is_material_index(current, found.group(1)):
                raise
            pinned.append(found.group(1))
            current = _switch_on(current, found.group(1))


def place_states(whole: Dict[str, int], keys: Sequence[str], owner: np.ndarray, job: int) -> Any:
    """Where a job's states go in the whole model's vector (``placeStates``):
    ``(from, to)``, for the states the job owns."""
    frm, to = [], []
    for k, key in enumerate(keys):
        i = whole.get(key)
        if i is None or owner[i] != job:
            continue
        frm.append(k)
        to.append(i)
    return np.array(frm, dtype=np.int64), np.array(to, dtype=np.int64)


_SUMMED = ('nsteps', 'nfailed', 'nfevals', 'npds', 'ndecomps', 'restarts', 'breaks', 'events', 'jumps', 'nbelowtol',
           'negative')


def assemble_parts(plan: Dict[str, Any], outcomes: Sequence[Dict[str, Any]]) -> Dict[str, Any]:
    """The parts, back into one run of the whole model (``assembleParts``).

    ``outcomes[j]`` is job ``j``'s run: ``t``, ``y`` (a row per time),
    ``keys``, ``stats`` and ``held``. Every state is filed from the job that
    owns it, by name; every part must have come back on the same times, and
    every state must have come from one -- else this raises and the caller
    solves the whole model. The counts are summed; a held-at-zero tally is
    kept as a share of its own part's steps.
    """
    keys = plan['keys']
    owner = plan['owner']
    n = len(keys)
    whole = {k: i for i, k in enumerate(keys)}
    t = np.asarray(outcomes[0]['t'], dtype=float)
    for o in outcomes:
        ot = np.asarray(o['t'], dtype=float)
        if ot.size != t.size or np.any(ot != t):
            raise RuntimeError('the parts came back on different output times')
    Y = np.zeros((t.size, n))
    filled = np.zeros(n, dtype=bool)
    share = np.zeros(n)
    held_any = False
    stats: Dict[str, Any] = {'nsteps': 0, 'nfailed': 0, 'nfevals': 0}
    for j, o in enumerate(outcomes):
        frm, to = place_states(whole, o['keys'], owner, j)
        oy = np.asarray(o['y'], dtype=float).reshape(t.size, -1)
        Y[:, to] = oy[:, frm]
        filled[to] = True
        s = o.get('stats') or {}
        for key in _SUMMED:
            v = s.get(key)
            if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v):
                stats[key] = stats.get(key, 0) + v
        if not stats.get('solver') and s.get('solver'):
            stats['solver'] = s['solver']
        if s.get('sparse') is not None:
            stats['sparse'] = s['sparse']
        add_method_steps(stats, s)
        # What a part said about a far-field path's layers, once however many parts the path is in.
        for w in s.get('layers') or []:
            said = stats.setdefault('layers', [])
            if not any(x.get('block') == w.get('block') and x.get('message') == w.get('message') for x in said):
                said.append(w)
        # This engine's own: the run was compiled when every part was, and
        # the first part that was not says why.
        if 'compiled' in s:
            stats['compiled'] = bool(stats.get('compiled', True) and s['compiled'])
            if s.get('compiled_why') and 'compiled_why' not in stats:
                stats['compiled_why'] = s['compiled_why']
        held = o.get('held')
        if held is not None:
            steps = max(1, s.get('nsteps') or 1)
            h = np.asarray(held, dtype=float)
            v = h[frm]
            hit = v != 0
            if np.any(hit):
                share[to[hit]] = v[hit] / steps
                held_any = True
    missing = np.nonzero(~filled)[0]
    if missing.size:
        raise RuntimeError(f"no part carried the state '{keys[int(missing[0])]}'")
    if held_any:
        stats['held'] = np.array([_js_round(v * stats['nsteps']) for v in share], dtype=np.int64)
    return {'t': t, 'rows': [Y[i].copy() for i in range(t.size)], 'stats': stats}


# --- running the jobs -----------------------------------------------------------------------

#: What a worker process is handed once, when it starts: the model as text,
#: the channels for progress back and a stop in (None where the caller asked
#: for neither), and the run's ``compiled`` setting. Set by
#: :func:`_start_part_worker`.
_WORKER: Dict[str, Any] = {}


#: The numerical libraries' thread pools, held to one thread in each worker
#: process: the parts are the parallelism here, and a library that starts a
#: thread per core in each of several processes spends the machine waiting
#: (OpenBLAS, which numpy's wheels carry on Linux, doubled a split's wall time
#: on eight processes).
_ONE_THREAD = ('OMP_NUM_THREADS', 'OPENBLAS_NUM_THREADS', 'MKL_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS',
               'NUMEXPR_NUM_THREADS')


@contextlib.contextmanager
def _one_thread_each() -> Any:
    """While the worker processes are started, which is when they take their
    environment: one thread per library, except where the caller has set it."""
    added = [k for k in _ONE_THREAD if k not in os.environ]
    for k in added:
        os.environ[k] = '1'
    try:
        yield
    finally:
        for k in added:
            os.environ.pop(k, None)


@contextlib.contextmanager
def _without_main() -> Any:
    """While the worker processes are started: no main module of the caller's
    for them to load. ``spawn`` runs a script's main module again in every
    process it starts -- its whole top level, model runs and all, unless the
    script has the ``if __name__ == '__main__':`` guard -- and a piped script
    has none to load, so its processes die. A part needs only this package,
    so the processes are not told of it."""
    main = sys.modules.get('__main__')
    if main is None:
        yield
        return
    own = vars(main)
    saved = {k: own[k] for k in ('__file__', '__spec__') if k in own}
    try:
        own.pop('__file__', None)
        if '__spec__' in saved:
            own['__spec__'] = None
        yield
    finally:
        own.update(saved)


def _start_part_worker(text: str, heard: Any, stop: Any, compiled: Any = 'auto') -> None:
    """A worker process's start: the model once rather than once per job, and
    the channels, which a process can only be given as it starts."""
    _WORKER.update(text=text, heard=heard, stop=stop, compiled=compiled)


def _remembered(system: Any, mem: Sequence[Any]) -> Dict[str, Any]:
    """The histories of the recorders that remember (a min/max, a running
    mean), by the name :func:`_recorder_owners` gives each entry."""
    out = {}
    space = system.layout.index_space
    for rec in system.recorders:
        if rec.kind not in ('min_max', 'running_mean') or rec.mem < 0:
            continue
        for off in range(rec.width):
            index = space.tuple_at(rec.dims, off) if rec.dims else []
            out[f"{rec.kind}:{rec.name}[{','.join(index)}]"] = mem[rec.mem + off]
    return out


def whole_layers(system: Any, project: Any) -> Optional[Dict[str, Dict[str, Any]]]:
    """The far-field paths' matched layers as a run of the whole model lays them out at its first
    instant, for a split run's parts to hold (``wholeLayers``): by path name, then by combination of
    the path's other dimensions (``layer_key``), each ``{d, h, q}``; None for a model with no
    matched layers. A part holds only its own materials, and left to itself would size a path's
    layers by those alone -- another path than the whole model's."""
    from .farfield import FarfPath, layer_key
    paths = [p for p in system.builder.farf_layout
             if isinstance(system.FARF[p.farf_index], FarfPath) and system.FARF[p.farf_index].grid == 'matched']
    if not paths:
        return None
    t0 = float(project.simulation['start_time'])
    y = system.initial_state()
    system.prime_recorders(t0, y)
    X = system.evaluate_algebraic(t0, y)
    space = system.builder.space
    out: Dict[str, Dict[str, Any]] = {}
    for p in paths:
        F = system.FARF[p.farf_index]
        combos: Dict[str, Any] = {}
        for o in range(p.farf.other_width):
            try:
                g = F._lay_out(X, o)
            except Exception:  # left to the part, which says why when it runs
                continue
            combos[layer_key(space, p.farf.other_dims, o)] = {
                'd': [float(v) for v in g['d']], 'h': [float(v) for v in g['h']], 'q': float(g['q'])}
        out[p.name] = combos
    return out


def _part_job(job: int, materials: Sequence[str], layers: Optional[Dict[str, Dict[str, Any]]] = None,
              inputs: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """One job, in a worker process: build the part, run it on the grid, and
    send back its states by name, its recorders' histories and its timing.
    ``layers`` are the whole model's far-field layers, which the part holds;
    ``inputs`` a realisation's, set into the part's build as into the whole
    model's (``set_inputs``) -- a realisation replayed."""
    from .runner import run
    started = time.perf_counter()
    model = part_model(json.loads(_WORKER['text']), materials, copy_it=False)
    project, system, pinned = build_part(model)
    if inputs is not None:
        from .probabilistic import set_inputs
        set_inputs(system, inputs)
    build_ms = (time.perf_counter() - started) * 1000
    heard, stop = _WORKER.get('heard'), _WORKER.get('stop')
    last = [0.0]

    def hear(fraction: float, at: float) -> None:
        # At most ten a second: each is a message to the caller's process.
        now = time.perf_counter()
        if heard is not None and now - last[0] > 0.1:
            last[0] = now
            heard.put((job, float(fraction), float(at)))

    watched = heard is not None or stop is not None
    results = run(project, system=system, on_grid=True, on_progress=hear if watched else None,
                  signal=stop.is_set if stop is not None else None, compiled=_WORKER.get('compiled', 'auto'),
                  layers=layers)
    keys = state_keys(system.layout)
    if keys is None:
        raise RuntimeError('two states of this part share a name')
    stats = dict(results.stats or {})
    held = stats.pop('held', None)
    state = system.run_state()
    return {
        't': np.asarray(results.t, dtype=float),
        'y': np.array(results.y, dtype=float).reshape(len(results.t), -1),
        'keys': keys,
        'stats': stats,
        'held': None if held is None else np.asarray(held),
        'mem': _remembered(system, state['mem']),
        'dis': state['dis'],
        'sampled': state['sampled'],
        'clock': state['clock'],
        'timing': {'build_ms': build_ms, 'solve_ms': (results.timing or {}).get('solve_ms'),
                   'compile_ms': getattr(results, 'compile_ms', 0.0) or 0.0, 'pinned': pinned},
        'pid': os.getpid(),
    }


def _aborted(signal: Any) -> bool:
    if signal is None:
        return False
    if callable(signal):
        return bool(signal())
    if isinstance(signal, dict):
        return bool(signal.get('aborted'))
    return bool(getattr(signal, 'aborted', False))


def run_split(project: Any, system: Any, plan: Dict[str, Any], *, workers: Optional[int] = None,
              on_progress: Optional[Callable[[float, float], Any]] = None, signal: Any = None,
              compiled: Any = 'auto', inputs: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """The whole model, solved in its parts at once, as one run (``runSplit``).

    Each bin of the plan is one job (:func:`bin_jobs`), or each part where the
    plan solves them apart (:func:`split_work`): the model with the job's
    materials switched on, built once and run in a spawned worker process --
    one process per bin, or the plan's ``workers`` for parts apart, unless
    ``workers`` says fewer, the largest job first to whichever process is
    free. What each sends back is filed into the whole model's vector by
    name, the states each job owns, and its recorders' histories onto the
    whole system. Each part is run with ``compiled`` as
    :func:`~kompartment.engine.runner.run` takes it, and given ``inputs`` -- a
    realisation's, set into its build by name -- where there are some.
    ``on_progress(fraction, t)`` hears the jobs' mean fraction -- each weighed
    by its states where they outnumber the processes -- and the slowest one's
    clock, or ``nan`` for parts solved apart: taken in turn, they have no clock
    between them. Returns
    ``{'solution', 'wall_ms', 'jobs', 'whole_ms', 'expected_ms',
    'processes'}``, ``jobs`` a line per job, ``whole_ms`` None for parts
    solved apart; raises if anything does not add up, and the caller solves
    the whole model instead.
    """
    import concurrent.futures as cf
    import queue as queue_module
    from .solvers import SolverError
    work = split_work(plan)
    jobs = work['jobs']
    most = min(int(plan['workers']), len(jobs)) if plan.get('apart') else len(jobs)
    count = most if workers is None else max(1, min(int(workers), most))
    order = sorted(range(len(jobs)), key=lambda j: (-jobs[j]['states'], j))
    ctx = mp.get_context('spawn')
    started = time.perf_counter()
    outcome: List[Optional[Dict[str, Any]]] = [None] * len(jobs)
    # Progress back and a stop in, only where the caller asked for them.
    heard = ctx.Queue() if on_progress is not None else None
    stop = ctx.Event() if signal is not None else None
    # Where each part is: its fraction, and its clock -- the run's start until
    # it has said, since a part that has not begun is there.
    progress = [(0.0, float(system.start_time))] * len(jobs)
    # How much of the work each is taken to be, as the application weighs them: its states, where
    # they outnumber the processes and are taken one after another.
    weight = [jb['states'] if len(jobs) > count else 1 for jb in jobs]

    def stopped() -> SolverError:
        if stop is not None:
            stop.set()
        return SolverError('aborted', 'Simulation aborted', 0.0)

    # The far-field paths' layers as the whole model lays them out, for every part to hold: a part
    # alone would size them by its own nuclides.
    layers = whole_layers(system, project)
    executor = cf.ProcessPoolExecutor(max_workers=count, mp_context=ctx, initializer=_start_part_worker,
                                      initargs=(json.dumps(project.to_json()), heard, stop, compiled))
    try:
        # A process is started as a job is handed in, while no process is free.
        with _one_thread_each(), _without_main():
            futures = {executor.submit(_part_job, j, jobs[j]['materials'], layers, inputs): j for j in order}
        pending = set(futures)
        while pending:
            if _aborted(signal):
                raise stopped()
            finished, pending = cf.wait(pending, timeout=0.1, return_when=cf.FIRST_COMPLETED)
            while heard is not None:
                try:
                    j, fraction, at = heard.get_nowait()
                except queue_module.Empty:
                    break
                if outcome[j] is None:
                    progress[j] = (fraction, at)
            for f in finished:
                j = futures[f]
                try:
                    outcome[j] = f.result()
                except Exception:
                    # A part that failed because the run was stopped is a
                    # stopped run, not a split that did not add up.
                    if _aborted(signal):
                        raise stopped() from None
                    raise
                progress[j] = (1.0, float(system.end_time))
            if on_progress is not None:
                # The parts' mean fraction, and the slowest part's clock: the
                # run is as far along as its last part. Of parts taken in turn
                # that is the start until the last begins: no clock.
                on_progress(sum(w * p[0] for w, p in zip(weight, progress)) / sum(weight),
                            math.nan if plan.get('apart') else min(p[1] for p in progress))
    except BaseException:
        # Whatever ended it early, the parts still running are told to stop,
        # where they were given the means: a run with a signal.
        if stop is not None:
            stop.set()
        raise
    finally:
        executor.shutdown(wait=True, cancel_futures=True)
        if heard is not None:
            heard.close()
    wall_ms = (time.perf_counter() - started) * 1000
    assembled = assemble_parts({'keys': plan['keys'], 'owner': work['owner']}, outcome)  # type: ignore[arg-type]
    # The recorders' histories, from the job that owns what each one reads.
    state = system.run_state()
    mem = list(state['mem'])
    for key, job, slot in work['recorders']:
        carried = outcome[job]['mem'].get(key)  # type: ignore[index]
        if carried is None:
            raise RuntimeError(f"the part that owns '{key}' did not send its history back")
        mem[slot] = carried
    first = outcome[0]
    system.restore_run_state({'mem': mem, 'dis': first['dis'], 'sampled': first['sampled'],  # type: ignore[index]
                              'clock': first['clock']})  # type: ignore[index]
    summary = []
    solving = []
    for j, jb in enumerate(jobs):
        o = outcome[j]
        timing = o['timing']  # type: ignore[index]
        summary.append({'materials': jb['materials'], 'states': jb['states'],
                        'nsteps': (o['stats'] or {}).get('nsteps'),  # type: ignore[index]
                        'buildMs': timing['build_ms'], 'solveMs': timing['solve_ms']})
        # A part's solve without its compilation, which is paid once.
        solving.append(max(0.0, (timing['solve_ms'] or 0.0) - (timing.get('compile_ms') or 0.0)))
    n = int(system.layout.nstate)
    # What one process would have taken for the whole model, and what the
    # split takes once its parts are compiled (each part's build and solve,
    # packed as the pool hands them out) -- both without compiling: kept for
    # deciding the next run. No whole from parts solved apart, which take
    # fewer steps than the whole does: they are solved so only once a run of
    # the model has been timed, and that time stands (`plan_split`).
    whole_ms = None if plan.get('apart') else whole_solve_ms(summary, solving, n)
    spent = [s['buildMs'] + solving[j] for j, s in enumerate(summary)]
    packed = pack_jobs(spent, count)
    expected_ms = max(sum(spent[j] for j in b) for b in packed) + START_MS
    return {'solution': {'t': assembled['t'], 'y': assembled['rows'], 'stats': assembled['stats']},
            'wall_ms': wall_ms, 'jobs': summary, 'whole_ms': whole_ms, 'expected_ms': expected_ms,
            'processes': len({outcome[j]['pid'] for j in range(len(jobs))})}  # type: ignore[index]


def whole_solve_ms(jobs: Sequence[Dict[str, Any]], solving: Sequence[float], states: int) -> float:
    """What one process would have taken to solve the whole model, from a
    split's bins: each one's ``states`` and ``nsteps``, and its solve without
    compiling (``solving``, in the same order).

    Two estimates, each of which errs high in a way of its own; the smaller
    is taken.

    * The slowest bin stretched to the whole by its share of a derivative
      call (:func:`job_cost`), as the application estimates it. That takes a
      bin's cost per step to follow its states, and a bin of nuclides that
      decay into each other, whose Jacobian is the denser, costs more per
      state than one of nuclides that do not: stretched, it overstates the
      whole.
    * Every bin's cost per step summed, the work each repeats every step
      counted once (:data:`SHARED_WORK`), over as many steps as the most any
      bin took. That weighs each bin as it was measured. It errs high where a
      process repeats more than :data:`SHARED_WORK` of the whole's work each
      step -- a small model -- and low in its steps, since the whole takes at
      least the steps its most demanding part takes, and usually more.
    """
    stretched = max(solving[j] / job_cost(jb['states'], states) for j, jb in enumerate(jobs))
    steps = [jb.get('nsteps') for jb in jobs]
    if not all(isinstance(s, (int, float)) and s > 0 for s in steps):
        return stretched
    per_step = sum(solving[j] / steps[j] for j in range(len(jobs)))
    summed = per_step / (SHARED_WORK * len(jobs) + 1 - SHARED_WORK) * max(steps)
    return min(stretched, summed)


def build_fixed(jobs: Sequence[Dict[str, Any]], states: int, build_ms: float) -> Optional[float]:
    """The share of a whole build each part pays whatever it holds, from the
    parts' builds (``f`` in ``B * (f + (1 - f) * share)``): their mean, held
    to [0, 2] -- a part that rebuilds the whole model's structure costs about
    a whole build, a little more for the process it starts in."""
    if not (build_ms > 0) or not states:
        return None
    seen = []
    for j in jobs:
        share = j['states'] / states
        if share < 1:
            seen.append((j['buildMs'] / build_ms - share) / (1 - share))
    if not seen:
        return None
    return min(2.0, max(0.0, sum(seen) / len(seen)))


#: What runs of each model have cost here, for deciding whether the next one
#: is worth splitting: :func:`memory_key` -> ``{'solve_ms', 'gain',
#: 'build_fixed', 'when'}``, the whole solve and the split's gain without
#: compiling. Read from and written to :func:`memory_path` as well.
_MEMORY: Dict[str, Dict[str, Any]] = {}
_MEMORY_READ = [False]
#: The file the memory is kept in, in the cache directory, and the most entries it keeps.
MEMORY_FILE = 'split-memory.json'
MEMORY_KEEP = 1000
_ENGINE_STAMP: List[str] = []


def memory_path() -> Optional[Path]:
    """Where what auto learns is kept: ``split-memory.json`` in the cache
    directory, or nowhere when ``KOMPARTMENT_SPLIT_MEMORY`` is ``0``."""
    if os.environ.get('KOMPARTMENT_SPLIT_MEMORY', '').strip(JS_WHITESPACE) == '0':
        return None
    from .compiled import cache_root
    return cache_root() / MEMORY_FILE


def _engine_stamp() -> str:
    """A hash of this engine's code: what was measured with other code is
    not taken to hold for this."""
    if not _ENGINE_STAMP:
        h = hashlib.sha256()
        here = Path(__file__).resolve().parent
        for path in sorted(here.rglob('*.py')):
            try:
                h.update(path.relative_to(here).as_posix().encode())
                h.update(path.read_bytes())
            except OSError:
                pass
        _ENGINE_STAMP.append(h.hexdigest()[:16])
    return _ENGINE_STAMP[0]


def memory_key(signature: str, compiled: bool) -> str:
    """What a measurement is kept by: the model's layout, whether its runs are
    compiled, and the engine's code."""
    return f"{signature}|{'compiled' if compiled else 'python'}|{_engine_stamp()}"


def _read_memory() -> None:
    if _MEMORY_READ[0]:
        return
    _MEMORY_READ[0] = True
    path = memory_path()
    if path is None or not path.is_file():
        return
    try:
        kept = json.loads(path.read_text('utf-8'))
    except (OSError, ValueError):
        return
    if isinstance(kept, dict):
        for key, entry in kept.items():
            if isinstance(entry, dict) and key not in _MEMORY:
                _MEMORY[key] = entry


def recall(key: str) -> Optional[Dict[str, Any]]:
    """What auto has learned of a model (see :func:`memory_key`), or None."""
    _read_memory()
    entry = _MEMORY.get(key)
    return dict(entry) if entry is not None else None


def _measured(v: Any) -> Optional[float]:
    """A measurement as what auto learns holds it: a number, or None -- missing,
    or written into the file by hand as anything else."""
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    return float(v)


def _known_value(known: Optional[Dict[str, Any]], key: str) -> Optional[float]:
    """What earlier runs measured of ``key``: a number, or None where it was not, or is not one."""
    return None if not isinstance(known, dict) else _measured(known.get(key))


def _close(a: Any, b: Any) -> bool:
    """Whether two measurements are within a quarter of each other. One that is
    not a number is unknown (see :func:`_measured`), and close only to another
    unknown."""
    x, y = _measured(a), _measured(b)
    if x is None or y is None:
        return x is y
    return abs(x - y) <= 0.25 * max(abs(x), abs(y))


def remember(key: str, entry: Dict[str, Any]) -> None:
    """Keeps what a run measured, here and in the file -- written whole under
    a name of this process's own and moved into place, the oldest entries
    dropped past :data:`MEMORY_KEEP`. A measurement within a quarter of the
    one kept is not written again: a script that runs a model a thousand
    times does not write the file a thousand times."""
    _read_memory()
    before = _MEMORY.get(key)
    _MEMORY[key] = {**entry, 'when': time.time()}
    if before is not None and all(_close(before.get(k), entry.get(k)) for k in ('solve_ms', 'gain', 'build_fixed')):
        return
    path = memory_path()
    if path is None:
        return
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        kept: Dict[str, Any] = {}
        if path.is_file():
            try:
                old = json.loads(path.read_text('utf-8'))
                if isinstance(old, dict):
                    kept.update(old)
            except ValueError:
                pass
        kept[key] = _MEMORY[key]
        if len(kept) > MEMORY_KEEP:
            # (An entry, or its time, written by hand as something else counts as the oldest.)
            def when(k: str) -> float:
                entry = kept[k]
                return (_measured(entry.get('when')) if isinstance(entry, dict) else None) or 0.0
            newest = sorted(kept, key=lambda k: -when(k))[:MEMORY_KEEP]
            kept = {k: kept[k] for k in newest}
        tmp = path.with_name(f'{path.name}.{os.getpid()}.part')
        tmp.write_text(json.dumps(kept), 'utf-8')
        os.replace(tmp, path)
    except OSError:
        pass


def _compiled_on(compiled: Any, solver_id: str) -> bool:
    """Whether a run of ``solver_id`` asked to be compiled ``compiled`` will
    be (see :func:`~kompartment.engine.compiled.compiles`)."""
    if compiled is False or compiled is None:
        return False
    from .compiled import compiles
    return compiles(solver_id)


def _ran_as(results: Any, compiling: bool) -> bool:
    """Whether a run went the way its memory is kept by (compiled or not): a
    run asked to compile whose model, or one of whose parts, went to the
    Python path instead measured neither path, and is not kept."""
    ran = (results.stats or {}).get('compiled')
    return ran is None or bool(ran) == compiling


def _warm_whole_model(system: Any) -> None:
    """Starts compiling the whole model in a process of its own, beside its
    parts. A split run's series that are not states are worked out on the
    whole model's system -- compiled, when the run was -- and on a large model
    compiling it once the parts are in takes as long again as solving them.
    Begun beside them, its module is in the cache by the time a series is
    asked for, and :func:`~kompartment.engine.compiled.run.compiled_model`
    waits for what is left of it rather than compiling it a second time. A
    model the compiled path does not take is not started; its series are
    worked out in Python as before."""
    from .compiled.model import model_source, warm_module
    try:
        key, source, layout, _, _ = model_source(system)
    except Exception:  # noqa: BLE001 - said where it matters, when a series is asked for
        return
    calls_back = bool(layout['semi'] or layout['farf_moving'])
    proc = mp.get_context('spawn').Process(target=warm_module, args=(key, source, calls_back), daemon=True)
    with _one_thread_each(), _without_main():
        proc.start()
    system._warming = proc


def _in_worker_process() -> bool:
    """Whether this is a process some pool started: such a run is not split,
    which would start processes from processes."""
    return mp.parent_process() is not None


def run_whole_or_split(project: Any, *, on_progress: Optional[Callable[[float, float], Any]] = None,
                       on_grid: bool = False, signal: Any = None, workers: Optional[int] = None,
                       compiled: Any = 'auto', system: Any = None, build_ms: Optional[float] = None,
                       inputs: Optional[Dict[str, Any]] = None) -> Any:
    """A run of the whole model -- solved in its parts when
    ``simulation.split`` says so and the plan agrees, whole otherwise -- with
    the plan's account in ``stats['split']``, as the application gives it.
    What :func:`kompartment.engine.runner.run` does with a project it builds
    itself; ``compiled`` goes to every run it makes, the parts' included.

    With ``system``, the run is of that build -- a realisation replayed, its
    inputs set into the whole model's build (``build_ms`` what that took) --
    weighed for a split as a run of the model is, by the same plan and what runs
    of the model have measured, each part given ``inputs`` to set as that build
    was set (``inputs_of``). What it takes is not kept as the model's: its inputs
    are one realisation's."""
    from ..io.dataset import layout_signature
    from .builder import build_system
    from .runner import Results, run
    t0 = time.perf_counter()
    prepared = system is not None
    if not prepared:
        system = build_system(project)
        build_ms = (time.perf_counter() - t0) * 1000
    build_ms = float(build_ms or 0.0)
    compiling = _compiled_on(compiled, project.simulation.get('solver') or 'ndf')
    key = memory_key(layout_signature(system), compiling)
    known = recall(key)
    cores = int(workers) if workers is not None else (os.cpu_count() or 1)
    plan = plan_split(system, project, mode=project.simulation.get('split') or 'auto', workers=cores,
                      nest=not _in_worker_process(), build_ms=build_ms, known=known, on_grid=on_grid)
    results = None
    if plan['use']:
        if compiling:
            _warm_whole_model(system)
        try:
            split = run_split(project, system, plan, workers=workers, on_progress=on_progress, signal=signal,
                              compiled=compiled, inputs=inputs)
            results = Results(project, system, split['solution'],
                              {'build_ms': build_ms, 'solve_ms': split['wall_ms'],
                               'total_ms': (time.perf_counter() - t0) * 1000})
            plan['jobs'] = split['jobs']
            plan['wall_ms'] = split['wall_ms']
            remembered = _known_value(known, 'solve_ms')
            whole_ms = remembered if remembered is not None else split['whole_ms']
            plan['gain'] = whole_ms / split['expected_ms'] if whole_ms is not None and split['expected_ms'] > 0 else None
            if _ran_as(results, compiling) and not prepared:
                remember(key, {'solve_ms': whole_ms, 'gain': plan['gain'],
                               'build_fixed': build_fixed(split['jobs'], int(system.layout.nstate), build_ms)})
        except Exception as e:  # noqa: BLE001 - a split that does not add up is solved whole instead
            from .solvers import SolverError
            if isinstance(e, SolverError) and e.code == 'aborted':
                raise
            plan['use'] = False
            plan['why'] = f'tried, and solved whole instead: {e}'
    if results is None:
        results = run(project, system=system, on_progress=on_progress, on_grid=on_grid, signal=signal,
                      compiled=compiled)
        timing = dict(results.timing or {})
        timing['build_ms'] = build_ms
        timing['total_ms'] = (timing.get('total_ms') or 0.0) + build_ms
        results.timing = timing
        solving = (timing.get('solve_ms') or 0.0) - (getattr(results, 'compile_ms', 0.0) or 0.0)
        if _ran_as(results, compiling) and not prepared:
            remember(key, {**(known or {}), 'solve_ms': max(0.0, solving)})
    account: Dict[str, Any] = {'used': bool(plan['use']), 'mode': plan['mode'], 'why': plan['why'],
                               'predicted': plan.get('predicted')}
    if plan['use']:
        account.update(parts=plan['parts'], workers=plan['workers'] if plan.get('apart') else len(plan['bins']),
                       jobs=plan['jobs'], wallMs=plan['wall_ms'], gain=plan.get('gain'))
        if plan.get('apart'):
            account['apart'] = True
    results.stats = {**(results.stats or {}), 'split': account}
    return results
