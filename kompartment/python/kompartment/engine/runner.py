"""Runs a project and collects its results.

A port of ``src/sim/runner.js``: the solver is driven over the output grid --
restarted at every switch time, every jump and every discrete event -- and
only the states are kept. Every other series (an expression, a rate, a table
read at the clock, what a recorder holds) is worked out from ``(t, y)`` when
it is asked for, exactly as the application does.
"""

from __future__ import annotations

import math
import time
from typing import Any, Callable, Dict, Iterable, Iterator, List, Optional, Sequence

import numpy as np

from ..io.csv import js_to_number
from ..jsonio import js_number
from ..modelshape import check_shape
from ..names import resolve_reference, system_of
from ..simulation import add_method_steps, describe_method_steps
from .builder import BuildError, build_system, tuple_by_list
from .project import Project, value_at
from .solvers import SolverError
from .switchtimes import switch_times
from .timeseries import with_times

MAX_SOLVER_POINTS = 4000
MAX_EVENTS = 10000
POINT_LIST = 'Time point'
HISTORY_KINDS = {'min_max', 'running_mean', 'snapshot', 'delay', 'trigger', 'event'}

SOLVER_LABELS = {
    'ndf': 'stiff, NDF', 'ros23': 'stiff, low order, Rosenbrock 2-3', 'dp45': 'non-stiff, Dormand-Prince 4-5',
    'auto': 'stiff or non-stiff, switching as it runs',
    'auto_julia': 'stiff or non-stiff, as DifferentialEquations.jl chooses',
    'rodas5p': 'stiff, Rosenbrock 5', 'radau5': 'stiff, Radau IIA 5', 'fbdf': 'stiff, fixed-leading-coefficient BDF',
    'fbdf_krylov': 'stiff, FBDF by GMRES, no matrix',
    'qndf': 'stiff, quasi-constant-step NDF', 'kencarp4': 'stiff, ESDIRK 4',
    'trbdf2': 'stiff, ESDIRK 2 (loose tolerances)',
    'rosenbrock23': 'stiff, low order, Rosenbrock 2-3 as in Julia', 'tsit5': 'non-stiff, Tsitouras 5',
    'vern7': 'non-stiff, Verner 7', 'scipy_bdf': 'SciPy BDF, stiff',
    'scipy_radau': 'SciPy Radau IIA, stiff', 'scipy_lsoda': 'SciPy LSODA, auto-switching',
}


def _solver_for(solver_id: str) -> Optional[Callable[..., Dict[str, Any]]]:
    from . import solverset
    return solverset.SOLVERS.get(solver_id)


def check_initial_state(system: Any, y0: np.ndarray) -> None:
    bad = np.nonzero(~np.isfinite(y0))[0]
    if not bad.size:
        return
    i = int(bad[0])
    at = next((s for s in system.layout.states if s.base <= i < s.base + s.width), None)
    where = ''
    if at is not None and at.dims:
        tup = tuple_by_list(system.layout.index_space, at.dims, i - at.base)
        where = ' at ' + ', '.join(f'{k}={v}' for k, v in tup.items())
    name = at.name if at is not None else f'State {i}'
    v = js_number(float(y0[i]))
    raise SolverError('nonfinite', f'{name} starts at {v}{where}, which is not a number the simulation can start from. '
                                   f'Its initial inventory works out to {v} -- most often a division by a parameter '
                                   'that is zero, or a log or square root of one.', 0.0)


def absolute_tolerance(project: Project, layout: Any) -> Any:
    """The absolute tolerance per state, or one number when nothing asked for more."""
    fallback = float(project.simulation['abstol'])
    per_state = np.full(layout.nstate, fallback)
    asked = False
    for s in layout.states:
        if s.kind not in ('compartment', 'waste_package'):
            continue
        for off in range(s.width):
            v = value_at(s.block, 'abstol', tuple_by_list(layout.index_space, s.dims, off))
            if v is None or v == '':
                continue
            # As the application reads it, with `Number()`.
            n = js_to_number(v)
            if not math.isfinite(n) or not (n > 0):
                continue
            per_state[s.base + off] = n
            asked = True
    return per_state if asked else fallback


def non_negative_states(project: Project, system: Any) -> List[bool]:
    out = [False] * system.nstate
    if project.simulation.get('non_negative') is False:
        return out
    for s in system.layout.states:
        if s.kind not in ('compartment', 'waste_package'):
            continue
        for i in range(s.width):
            v = value_at(s.block, 'non_negative', tuple_by_list(system.layout.index_space, s.dims, i))
            out[s.base + i] = v is not False
    return out


def _stop_asked(signal: Any) -> bool:
    """``signal?.aborted``: an object with ``aborted``, a mapping with that key,
    or a callable answering whether to stop."""
    if signal is None:
        return False
    if callable(signal):
        return bool(signal())
    if isinstance(signal, dict):
        return bool(signal.get('aborted'))
    return bool(getattr(signal, 'aborted', False))


def jumps_of(system: Any) -> List[Any]:
    """Every jump the state makes in a run of ``system``, as ``(jump, at)``:
    waste packages failing all at one time, at the time their slot holds -- read
    now, since a probabilistic run moves the parameter behind it -- and a
    disruptive event's occurrences, one per occurrence (``jumpsOf``)."""
    out = []
    for j in system.jumps:
        if j.slot is not None:
            out.append((j, system.slot_value(j.slot)))
        else:
            for at in (j.times() if j.times else []):
                out.append((j, at))
    return out


def _values_of(system: Any) -> Callable[[str], Optional[float]]:
    """What a run has a parameter at, by its name: the number in its slot, which
    a realisation, a tornado's point or an optimiser has moved from the model's.
    ``None`` for one that holds a value for each index of a list, and for a name
    that is no parameter of this build."""
    base: Optional[Dict[str, int]] = None

    def held(name: str) -> Optional[float]:
        nonlocal base
        if base is None:
            base = {p.name: p.base for p in system.layout.parameters if p.width == 1}
        at = base.get(name)
        return None if at is None else float(system.P[at])

    return held


def run(project: Any, system: Any = None, on_progress: Optional[Callable[[float, float], Any]] = None,
        on_grid: bool = False, signal: Any = None, equations: Optional[Dict[str, Any]] = None,
        workers: Optional[int] = None, compiled: Any = 'auto',
        layers: Optional[Dict[str, Dict[str, Any]]] = None,
        also_at: Optional[Iterable[float]] = None) -> 'Results':
    """Runs a project (a :class:`Project`, a model dict, or a :class:`kompartment.Model`).

    ``on_progress(fraction, t)`` hears how far the run has come and the time it
    has reached: ``nan`` for one whose parts are solved one after another
    (:mod:`kompartment.engine.split`), which have no one time between them.
    ``signal`` (an object with ``aborted``, a mapping, or a callable) stops the
    run, read with the progress, as the application reads it: only when
    ``on_progress`` is given, and for a model with nothing to integrate once it
    is done. ``equations`` is a system of equations standing over the model's
    own, integrated by this run's machinery in its place (the application's
    ``opts.equations``, and ``kompartment.engine.localsens`` its one user):
    ``{'dydt', 'y0', 'abstol', 'jacobian', 'solver', 'on_segment'}``, the first
    ``nstate`` entries of ``y0`` being the model's states; ``weight_floor``,
    given, weighs some entries against others' sizes as well, ``held_with``
    holds some with the states the floor holds, and ``iteration_matrix`` makes
    the matrix Newton iterates with (see :func:`.solvers.ndf.ndf`).

    A run that builds its own system is solved in its independent parts on
    several processes when ``simulation.split`` says so and the plan agrees
    (see :mod:`kompartment.engine.split`); ``workers`` caps the processes
    (every core by default), and ``stats['split']`` says what was done.

    ``also_at`` are times to report beside the grid's own, for a caller that
    hands in its ``system`` and reads the results at them (a calibration's
    targets). The solver answers at any time out of its own interpolant, so one
    more changes none of its steps.

    ``compiled`` -- 'auto' (the default), True or False -- is whether the
    solve runs on the compiled path (:mod:`kompartment.engine.compiled`): the
    model and the solver's loop compiled with numba, the same steps as the
    Python path to the last bit and several times quicker on a small model.
    Every model and every solver takes it; SciPy's solvers, which keep their
    own loop in Python, run that loop on the compiled model. 'auto' takes it
    when numba is installed, True insists
    (raising ``NotCompiled`` when it cannot), False keeps to Python.
    ``stats['compiled']`` says which path ran and ``stats['compiled_why']``
    why not, when it was not; ``stats['compiled_loop']`` whether the
    solver's loop was compiled too, and ``stats['compiled_loop_why']`` why not;
    ``stats['compiled_jacobian']`` whether the analytic Jacobian, where there
    is one, was worked out compiled, and ``stats['compiled_jacobian_why']``
    why not.
    """
    if not isinstance(project, Project):
        raw = project._engine_dict() if hasattr(project, '_engine_dict') else (  # a Model: its data file read
            project.to_dict() if hasattr(project, 'to_dict') else check_shape(project))
        project = Project(raw)
    if system is None and equations is None:
        from .split import run_whole_or_split
        return run_whole_or_split(project, on_progress=on_progress, on_grid=on_grid, signal=signal, workers=workers,
                                  compiled=compiled)
    t0 = time.perf_counter()
    system = system if system is not None else build_system(project)
    # Layers handed in are held instead of laid out: a part of a split run is
    # given the whole model's (``split.whole_layers``). Any other run lays out
    # its own, so a system handed from run to run lets go of the last one's.
    pin = getattr(system, 'pin_layers', None)
    if pin is not None:
        pin(layers)
    # A far-field path lays its matched layers out at the first instant of a
    # run and holds them to the end of it: this is that instant, every run.
    restart = getattr(system, 'restart_paths', None)
    if restart is not None:
        restart()
    build_ms = (time.perf_counter() - t0) * 1000
    grid = with_times(project.time_grid(), also_at) if also_at else project.time_grid()
    eq = equations or {}
    y0 = eq['y0'] if eq.get('y0') is not None else system.initial_state()
    check_initial_state(system, y0)
    nstate = system.nstate
    # As long as the vector integrated: the model's states come first, and
    # nothing after them is an inventory.
    non_negative = non_negative_states(project, system) + [False] * (len(y0) - system.nstate)
    abstol = eq['abstol'] if eq.get('abstol') is not None else absolute_tolerance(project, system.layout)
    steps = ({'t': [], 'y': [], 'stride': 1, 'seen': 0, 'last': -math.inf}
             if project.solver_points and not on_grid else None)
    span = np.array([grid[0], grid[-1]]) if steps is not None and project.output_mode == 'solver' else grid

    def collect(t: float, y: np.ndarray) -> None:
        if not (t > steps['last']):  # type: ignore[index]
            return
        steps['last'] = t  # type: ignore[index]
        seen = steps['seen']  # type: ignore[index]
        steps['seen'] = seen + 1  # type: ignore[index]
        if seen % steps['stride']:  # type: ignore[index]
            return
        steps['t'].append(t)  # type: ignore[index]
        steps['y'].append(np.array(y, dtype=float))  # type: ignore[index]
        if len(steps['t']) >= MAX_SOLVER_POINTS * 2:  # type: ignore[index]
            steps['t'] = steps['t'][::2]  # type: ignore[index]
            steps['y'] = steps['y'][::2]  # type: ignore[index]
            steps['stride'] *= 2  # type: ignore[index]

    solve_start = time.perf_counter()
    if nstate == 0:
        empty = np.zeros(0)
        solution = {'t': grid, 'y': [empty for _ in grid], 'stats': {'solver': None, 'integrated': False,
                                                                      'points': len(grid)}}
        if system.has_store_step:
            system.prime_recorders(float(grid[0]), empty)
            for tt in grid:
                system.store_step(float(tt), empty)
        if on_progress:
            on_progress(1.0, float(grid[-1]))
        if _stop_asked(signal):
            raise RuntimeError('Cancelled')
        return Results(project, system, solution, {'build_ms': build_ms,
                                                   'solve_ms': (time.perf_counter() - solve_start) * 1000})
    solver_id = eq.get('solver') or project.simulation.get('solver') or 'ndf'
    solver = _solver_for(solver_id)
    if solver is None:
        known = ', '.join(SOLVER_LABELS)
        raise ValueError(f"Unknown solver '{solver_id}'. Available: {known}.")
    system.prime_recorders(float(grid[0]), y0)
    sim = project.simulation

    def _step(fraction: float, at: float) -> bool:
        # The stop is read with the progress, as the application reads it.
        if _stop_asked(signal):
            return False
        on_progress(fraction, at)  # type: ignore[misc]
        return True

    # What records a step accepted: the system's own recorders, or -- for a
    # solver whose loop stays in Python on the compiled model -- the compiled
    # model's (see below).
    store_hook = [system.store_step]

    def stored(t: float, y: np.ndarray) -> None:
        store_hook[0](t, y)

    # The last step the solver accepted, should the run fail on a value that
    # is not a number: the equations are looked at there to say where it came
    # from (:mod:`.nonfinite`). The NDF hands back its own with its error, and
    # is spared the copy; the others say only when, so the runner keeps it.
    # A loop run compiled never calls back, and keeps none.
    held: Optional[Dict[str, Any]] = None if solver_id == 'ndf' else {'t': math.nan, 'y': np.zeros(len(y0))}

    def hold_step(t: float, y: np.ndarray) -> None:
        held['t'] = t  # type: ignore[index]
        held['y'][:] = y  # type: ignore[index]

    hooks = [h for h in (stored if system.has_store_step else None, collect if steps is not None else None,
                         hold_step if held is not None else None) if h is not None]
    on_accepted: Optional[Callable[[float, np.ndarray], None]] = None
    if len(hooks) == 1:
        on_accepted = hooks[0]
    elif hooks:
        def on_accepted(t: float, y: np.ndarray) -> None:
            for hook in hooks:
                hook(t, y)
    opts: Dict[str, Any] = {
        'rtol': float(sim['rtol']), 'abstol': abstol,
        'jacobian': _jacobian_option(system, sim),
        'non_negative': non_negative,
        'auto_abstol': sim.get('auto_abstol') is True,
        'hmax': sim.get('max_step') if (sim.get('max_step') or 0) > 0 else None,
        'h0': sim.get('initial_step') if (sim.get('initial_step') or 0) > 0 else None,
        'max_steps': sim.get('max_steps'), 'max_order': sim.get('max_order'), 'min_order': sim.get('min_order'),
        'bdf': sim.get('bdf') is True, 'norm_control': sim.get('norm_control') is True,
        'error_norm': sim.get('error_norm'), 'newton_kappa': sim.get('newton_kappa'),
        'stagnation_tol': sim.get('stagnation_tol'), 'max_jac_age': sim.get('max_jac_age'),
        'below_tol_run': sim.get('below_tol_run'), 'matrix': sim.get('matrix'),
        'on_accepted': on_accepted,
        'on_output': stored if system.has_store_step else None,
        'ends_only': steps is not None and project.output_mode == 'solver',
        'events': system.events,
        # What a solver may carry from one solve of this run to the next, the
        # run being restarted at every event and switch time: the switching
        # solvers keep here whether they ended stiff, and go on from there --
        # `auto_julia` with the method it had, as DifferentialEquations.jl's
        # carries on across a callback, and `auto` with the NDF -- and the NDF
        # whether its iteration matrix took the block LU, which the next start
        # takes again without the trials that chose it (solvers/matrix.py). A
        # run of its own, each realisation and each part, starts with none.
        'carry': {},
        # The times the model's clock-read tables turn at, which the switching
        # solver's explicit methods land on (``System.table_corners``).
        'table_corners': getattr(system, 'table_corners', None),
        # Where a step ends instead of passing over a pulse in one of those
        # tables, which no solver would otherwise see (:mod:`.landing`). Made
        # for each run from the tables as they stand, so a realisation is
        # judged by its own points.
        'landing': system.table_landing(float(sim['rtol'])) if hasattr(system, 'table_landing') else None,
        'on_step': (lambda fraction, n, at: _step(fraction, at)) if on_progress else None,
    }
    if equations is not None:
        opts['jacobian'] = eq.get('jacobian')
        # Some of the caller's entries weighed against others as well
        # (``weight_floor`` in .solvers.ndf).
        if eq.get('weight_floor') is not None:
            opts['weight_floor'] = eq['weight_floor']
        # ...some held with the model's states the floor holds (``held_with``).
        if eq.get('held_with') is not None:
            opts['held_with'] = eq['held_with']
        # ...and the matrix Newton iterates with, solved a block at a time.
        if eq.get('iteration_matrix') is not None:
            opts['iteration_matrix'] = eq['iteration_matrix']
    jumps = jumps_of(system)
    for j, at in jumps:
        if j.slot is None:
            continue
        if not math.isfinite(at) or system.slot_class[j.slot] != 0:
            what = 'The time an event happens' if j.event else 'The time every package fails'
            raise BuildError(f"{what} has to come to a number before the run; '{j.name}' says '{j.text}'.", j.name)

    def inside(t: float) -> bool:
        return span[0] < t < span[-1]

    breaks = sorted({b for b in [*switch_times(project, _values_of(system)), *(at for _, at in jumps)] if inside(b)})
    jumped = [0]

    def jump_at(t: float, y: np.ndarray) -> np.ndarray:
        due = [j for j, at in jumps if at == t]
        if not due:
            return y
        nxt = np.array(y, dtype=float)
        for j in due:
            j.apply(nxt)
        jumped[0] += len(due)
        return nxt

    # `Number(min_change_time ?? 0)`; one that is no positive number asks for none.
    min_change = js_to_number(sim.get('min_change_time'))
    f = eq['dydt'] if eq.get('dydt') is not None else system.rhs
    on_segment = eq.get('on_segment')
    # Compiling a model (or loading it from the cache) is timed apart from
    # the solve it is part of: a split run weighs solves, not compilations.
    # And so is compiling the solver's loop, which the first step of the first
    # run after an update waits minutes for.
    from .compiled import Stretch
    compile_start = time.perf_counter()
    compiled_run, compiled_why = _compiled_run(compiled, system, solver_id, opts, min_change, steps is not None,
                                               equations is not None, solver)
    compile_ms = (time.perf_counter() - compile_start) * 1000
    solving = Stretch()
    if compiled_run is not None and not getattr(compiled_run, 'loop', True):
        store_hook[0] = compiled_run.store_step

    start_segment = getattr(system, 'start_segment', None)
    # Where the stretch being solved began: a solver that fails at its first
    # instant has nothing later to say where, and this is where.
    stretch: List[Any] = [(float(span[0]), y0)]

    def began(t: float, y: np.ndarray) -> None:
        stretch[0] = (t, y)

    def solve_span(grid2: np.ndarray, start: np.ndarray) -> Dict[str, Any]:
        stretch[0] = (float(grid2[0]), start)
        system.use_clock_interpolation(min_change, float(grid2[0]))
        if on_segment is not None:
            on_segment(float(grid2[0]), min_change)
        # A semi-analytical path records the instant a segment starts at: the
        # inflow may have stepped at the corner, and a jump may have delivered
        # an amount into it at once.
        if start_segment is not None:
            start_segment(float(grid2[0]), start)
        if system.events is not None:
            if compiled_run is not None:
                # The compiled solve between events, and the events fired on
                # the recorders it keeps.
                return solve_with_events(system, f, lambda _f, span, y, _opts: compiled_run(span, y), grid2, start,
                                         opts, fire=compiled_run.fire, store=compiled_run.store_step, began=began)
            return solve_with_events(system, f, solver, grid2, start, opts, began=began)
        if compiled_run is not None:
            return compiled_run(grid2, start)
        return solver(f, grid2, start, opts)

    try:
        # One error state for the whole solve: the derivative (System.rhs)
        # sets none of its own. A division by zero or an overflow is the
        # model's, reported by the solver as a non-finite state, not a warning.
        with np.errstate(all='ignore'):
            if compiled_run is None:
                solution = (solve_across_breaks(solve_span, span, y0, breaks, jump_at if jumps else None) if breaks
                            else solve_span(span, y0))
            else:
                from .compiled.run import HistoryFull, UsePython, restart_state
                tolerances = restart_state(abstol)
                while True:
                    compiled_run.start()
                    try:
                        solution = (solve_across_breaks(solve_span, span, y0, breaks, jump_at if jumps else None)
                                    if breaks else solve_span(span, y0))
                        break
                    except (HistoryFull, UsePython) as e:
                        # Made again from the start: with more room for the
                        # histories, or on the Python path.
                        compiled_run.finish()
                        if isinstance(e, UsePython):
                            if compiled is True:
                                raise
                            compiled_run, compiled_why = None, str(e)
                            store_hook[0] = system.store_step
                        else:
                            compiled_run.grow()
                        if tolerances is not None:
                            abstol[:] = tolerances
                        # A run made again is a run of its own: nothing carried from the attempt.
                        opts['carry'] = {}
                        jumped[0] = 0
                        system.prime_recorders(float(grid[0]), y0)
                        if compiled_run is None:
                            solution = (solve_across_breaks(solve_span, span, y0, breaks, jump_at if jumps else None)
                                        if breaks else solve_span(span, y0))
                            break
                    except BaseException:
                        compiled_run.finish()
                        raise
                if compiled_run is not None:
                    if steps is not None:
                        compiled_run.steps_into(steps)
                    compiled_run.finish()
        if solution.get('stats') is not None:
            solution['stats']['compiled'] = compiled_run is not None
            if compiled_run is not None:
                looped = getattr(compiled_run, 'loop', True)
                solution['stats']['compiled_loop'] = looped
                if not looped:
                    solution['stats']['compiled_loop_why'] = getattr(compiled_run, 'loop_why', None)
                # Whether the analytic Jacobian was worked out compiled too, where there is one.
                jac_compiled = getattr(compiled_run, 'jacobian_compiled', None)
                if jac_compiled is not None:
                    solution['stats']['compiled_jacobian'] = jac_compiled
                    if not jac_compiled:
                        solution['stats']['compiled_jacobian_why'] = compiled_run.jacobian_why
            if compiled_why and compiled_run is None:
                solution['stats']['compiled_why'] = compiled_why
            # What a semi-analytical path could not hold to its mass balance,
            # said with the run rather than kept quiet (``stats.farfield``).
            warned = [w for F in getattr(system, 'laplace', None) or [] for w in F.balance_warnings()]
            if warned:
                solution['stats']['farfield'] = warned
            # And a path on cells whose matched layers grow coarse at depth (``stats.layers``).
            coarse = [w for F in getattr(system, 'FARF', None) or [] if hasattr(F, 'layer_warnings')
                      for w in F.layer_warnings()]
            if coarse:
                solution['stats']['layers'] = coarse
        # The corners' jumps, added to those the triggers set off.
        if jumps and solution.get('stats') is not None:
            solution['stats']['jumps'] = solution['stats'].get('jumps', 0) + jumped[0]
        if steps is not None:
            solution = merge_steps(solution, steps) if project.output_mode == 'both' else from_steps(steps, solution)
    except SolverError as e:
        hints = []
        # Whether the solver has named the floor already, and whether a stall
        # of ros23 or dp45 has looked and found it did nothing: neither hint
        # below then contradicts or repeats it (the application's runner).
        said = 'cannot go negative' in str(e)
        stalled_one_step = solver_id in ('ros23', 'dp45') and 'stopped making progress' in str(e)
        # The explicit methods grind on a stiff model rather than fail
        # cleanly, and say so only as a step budget run out.
        if not said and solver_id in ('dp45', 'tsit5', 'vern7'):
            hints.append(f'This model looks stiff; switch the solver to "{SOLVER_LABELS["ndf"]}" or '
                         f'"{SOLVER_LABELS["ros23"]}", or to "{SOLVER_LABELS["auto"]}", which finds that out for '
                         'itself.')
        if not said and not stalled_one_step and solver_id != 'ndf' and any(non_negative):
            hints.append('If a compartment reaches zero at this time, its "cannot go negative" setting is the likely '
                         f'cause: "{SOLVER_LABELS["ndf"]}" carries a binding constraint, and turning the setting off '
                         'on that compartment shows what the model is really doing.')
        # A value that is not a number is the model's, whatever the solver made
        # of it, and no hint about solvers is the answer to it: said instead,
        # where it starts and what it reaches (the application's runner).
        from .nonfinite import explain_non_finite
        if explain_non_finite(e, system, start=stretch[0], held=held, end=float(span[-1])):
            hints = []
        if hints:
            e.hint = ' '.join(hints)
        raise
    results = Results(project, system, solution, {'build_ms': build_ms,
                                                  'solve_ms': (time.perf_counter() - solve_start) * 1000,
                                                  'total_ms': (time.perf_counter() - t0) * 1000})
    # Kept apart from the timing a saved run carries, which is the application's.
    solving.read()
    results.compile_ms = compile_ms + solving.compiled_ms + solving.loaded_ms
    results.worked_ms = solving.worked_ms
    return results


def _compiled_run(compiled: Any, system: Any, solver_id: str, opts: Dict[str, Any], min_change: float,
                  solver_points: bool, equations: bool, solver: Any = None) -> Any:
    """``(compiled solver, None)`` for a run that takes the compiled path,
    ``(None, why not)`` for one that does not."""
    if compiled is False or compiled is None:
        return None, None
    from .compiled import NotCompiled
    try:
        from .compiled.run import prepare
    except ImportError as e:
        if compiled is True:
            raise NotCompiled(f'numba is not installed ({e})') from None
        return None, f'numba is not installed ({e})'
    try:
        return prepare(system, solver_id, opts, min_change=min_change, solver_points=solver_points,
                       equations=equations, solver=solver), None
    except NotCompiled as e:
        if compiled is True:
            raise
        return None, str(e)
    except Exception as e:  # noqa: BLE001 - a model the compiler trips on: 'auto' runs it on the Python path
        if compiled is True:
            raise
        return None, f'the compiler failed on it ({type(e).__name__}: {e})'


def _jacobian_option(system: Any, sim: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    j = system.jacobian
    if not j or j.get('pattern') is None:
        return None
    if sim.get('jacobian') == 'numeric':
        return {'pattern': j['pattern'], 'groups': j['groups'], 'constant': False, 'evaluate': None}
    return j


def from_steps(steps: Dict[str, Any], solution: Dict[str, Any]) -> Dict[str, Any]:
    t = [float(solution['t'][0])]
    y = [solution['y'][0]]
    for tt, yy in zip(steps['t'], steps['y']):
        if not (tt > t[-1]):
            continue
        t.append(tt)
        y.append(yy)
    end_t = float(solution['t'][-1])
    if end_t > t[-1]:
        t.append(end_t)
        y.append(solution['y'][-1])
    stats = dict(solution.get('stats') or {})
    stats.update(points=len(t), solver_points=steps['seen'], thinned_by=steps['stride'] if steps['stride'] > 1 else 0)
    return {**solution, 't': np.array(t), 'y': y, 'stats': stats}


def merge_steps(solution: Dict[str, Any], steps: Dict[str, Any]) -> Dict[str, Any]:
    """The times that were asked for and the collected steps, in one list (``mergeSteps``).

    Two rows within 1e-9 of their time are one time and one row. Where one of
    them was asked for and the other is a step, the one asked for is the row,
    whichever came first: a solver closes on a time where the model switches
    with ever shorter steps, the last of them nearer to it than that, and the
    row somebody asked for is the one at the time itself, where a table read
    at the clock has the value it has from then on. Of two steps, or of two
    times asked for, the first is the row.
    """
    t: List[float] = []
    y: List[np.ndarray] = []
    asked = [False]  # whether the last row is a time that was asked for

    def push(tv: float, yv: np.ndarray, wanted: bool) -> None:
        if t and abs(tv - t[-1]) <= abs(t[-1] or tv) * 1e-9:
            if wanted and not asked[0]:
                t[-1] = tv
                y[-1] = yv
                asked[0] = True
            return
        t.append(tv)
        y.append(yv)
        asked[0] = wanted

    i = j = 0
    st, sy = solution['t'], solution['y']
    while i < len(st) or j < len(steps['t']):
        a = float(st[i]) if i < len(st) else math.inf
        b = steps['t'][j] if j < len(steps['t']) else math.inf
        if a <= b:
            push(a, sy[i], True)
            i += 1
        else:
            push(b, steps['y'][j], False)
            j += 1
    stats = dict(solution.get('stats') or {})
    stats.update(points=len(t), solver_points=steps['seen'], thinned_by=steps['stride'] if steps['stride'] > 1 else 0)
    return {**solution, 't': np.array(t), 'y': y, 'stats': stats}


def solve_across_breaks(solve: Callable[[np.ndarray, np.ndarray], Dict[str, Any]], grid: np.ndarray, y0: np.ndarray,
                        breaks: Sequence[float],
                        jump_at: Optional[Callable[[float, np.ndarray], np.ndarray]] = None) -> Dict[str, Any]:
    """Integrates in segments, restarting at every declared corner."""
    times: List[float] = []
    rows: List[np.ndarray] = []
    stats: Dict[str, Any] = {'nsteps': 0, 'nfailed': 0, 'nfevals': 0, 'restarts': 0, 'breaks': len(breaks)}
    ends = [*breaks, float(grid[-1])]
    y = y0
    at = float(grid[0])
    nxt = 0
    for end in ends:
        if not (end > at):
            continue
        inside = [at]
        while nxt < len(grid) and grid[nxt] <= at:
            nxt += 1
        while nxt < len(grid) and grid[nxt] < end:
            inside.append(float(grid[nxt]))
            nxt += 1
        inside.append(end)
        seg = solve(np.array(inside), y)
        for i, tt in enumerate(seg['t']):
            if i == 0 and times and tt == times[-1]:
                continue
            times.append(float(tt))
            rows.append(seg['y'][i])
        s = seg.get('stats') or {}
        for key in ('nsteps', 'nfailed', 'nfevals', 'restarts'):
            stats[key] += s.get(key, 0) or 0
        if s:
            if not stats.get('solver') and s.get('solver'):
                stats['solver'] = s['solver']
            if s.get('sparse') is not None:
                stats['sparse'] = s['sparse']
            if s.get('fill') is not None:
                stats['fill'] = s['fill']
            # `jumps` here are the events a trigger set off inside the segment;
            # the corners' own are added by `run`.
            for key in ('npds', 'ndecomps', 'negative', 'events', 'jumps'):
                if s.get(key) is not None:
                    stats[key] = stats.get(key, 0) + s[key]
            if s.get('held') is not None:
                stats['held'] = s['held'] if stats.get('held') is None else stats['held'] + s['held']
            add_method_steps(stats, s)
        y = seg['y'][-1]
        at = float(seg['t'][-1])
        if jump_at is not None:
            y = jump_at(at, y)
    stats['restarts'] += len(ends) - 1
    return {'t': np.array(times), 'y': rows, 'stats': stats}


def solve_with_events(system: Any, f: Callable[..., np.ndarray], solver: Callable[..., Dict[str, Any]],
                      grid: np.ndarray, y0: np.ndarray, opts: Dict[str, Any],
                      fire: Optional[Callable[[Sequence[int], float, np.ndarray], None]] = None,
                      store: Optional[Callable[[float, np.ndarray], None]] = None,
                      began: Optional[Callable[[float, np.ndarray], None]] = None) -> Dict[str, Any]:
    """Integrates a model with discrete events, restarting at each crossing.
    ``fire`` and ``store`` are what firing events and recording the instant
    do -- the system's own unless the compiled run keeps the recorders.
    ``began`` is told where each solve starts, for what is said of one that
    fails there."""
    events = system.events
    fire = fire if fire is not None else events.fire
    store = store if store is not None else system.store_step
    last = float(grid[-1])
    times: List[float] = []
    rows: List[np.ndarray] = []
    stats: Dict[str, Any] = {'nsteps': 0, 'nfailed': 0, 'nfevals': 0, 'events': 0, 'restarts': 0}
    t = float(grid[0])
    y = y0
    nxt = 0
    guard = 0
    while True:
        if guard > MAX_EVENTS:
            raise RuntimeError(f'Triggers fired {MAX_EVENTS} times before the run reached t={last}. One whose two '
                               'expressions stay equal fires again the moment the solver restarts; check which way '
                               'it fires.')
        guard += 1
        while nxt < len(grid) and grid[nxt] <= t:
            nxt += 1
        if nxt >= len(grid):
            break
        span = np.concatenate([[t], grid[nxt:]])
        if began is not None:
            began(t, y)
        seg = solver(f, span, y, opts)
        for i, tt in enumerate(seg['t']):
            if i == 0 and times and tt == times[-1]:
                continue
            times.append(float(tt))
            rows.append(seg['y'][i])
        s = seg['stats']
        stats['nsteps'] += s.get('nsteps', 0) or 0
        stats['nfailed'] += s.get('nfailed', 0) or 0
        stats['nfevals'] += s.get('nfevals', 0) or 0
        stats.setdefault('solver', s.get('solver'))
        stats['sparse'] = s.get('sparse', stats.get('sparse'))
        stats['negative'] = stats.get('negative', 0) + (s.get('negative') or 0)
        if s.get('held') is not None:
            stats['held'] = s['held'] if stats.get('held') is None else stats['held'] + s['held']
        add_method_steps(stats, s)
        stopped = seg.get('stopped')
        if not stopped:
            break
        t = stopped['t']
        y = stopped['y']
        fire(stopped['which'], t, y)
        # An event a trigger sets off moves the state, and the next segment
        # starts from what it leaves. The row *at* the crossing is the state
        # before, as a timed event's corner is: the segment ends on it here, so
        # the next segment's first row, the state after, is the seam dropped.
        crossing = getattr(system, 'jumps_at_crossing', None)
        acted = crossing(stopped['which'], y) if crossing is not None else None
        if acted is not None:
            if not times or times[-1] != t:
                times.append(float(t))
                rows.append(np.array(y, dtype=float))
            y = acted[0]
            stats['jumps'] = stats.get('jumps', 0) + acted[1]
        store(t, y)
        stats['events'] += len(stopped['which'])
        stats['restarts'] += 1
    return {'t': np.array(times), 'y': rows, 'stats': stats}


# --- what a run reports -----------------------------------------------------------------------

def _material_dim(layout: Any, dims: Sequence[str]) -> Optional[str]:
    space, material = layout.index_space, layout.material_list
    root = space.get(material).root_name if material else None
    for d in dims:
        if not root or not space.has(d):
            continue
        lst = space.get(d)
        if not lst.mapping and lst.root_name == root:
            return d
    return None


def time_dependent_of(layout: Any, kind: str, source: str, offset: int) -> bool:
    if source == 'P':
        return False
    if source == 'X' and kind not in HISTORY_KINDS:
        return int(layout.slot_class[offset]) != 0
    return True


#: Where a kind of block names those whose values it may hand on.
_HANDED_ON = {'expression': 'equation', 'index_reduction': 'target', 'block_reduction': 'targets',
              'min_max': 'target', 'running_mean': 'target', 'snapshot': 'target', 'delay': 'target'}


def _handed_on(kind: str, block: Dict[str, Any]) -> List[Any]:
    """The blocks a block hands the values of on, as it writes them: none where it makes something else of them, or not
    one thing at every index."""
    key = _HANDED_ON.get(kind)
    own = any(isinstance(e, dict) and e.get(key) is not None for e in block.get('entries') or [])
    if not key or own or block.get('operation') == 'product':
        return []
    value = block.get(key)
    return list(value) if isinstance(value, (list, tuple)) else [value]


def holds_inventory(layout: Any, entry: Any, source: str) -> bool:
    """Whether what an entry comes to is an inventory, which is in the unit of the material it is of where its block
    states none.

    A compartment's is, and so is what hands the values of one on: an operation over an index or over several of them,
    all but a product; a recorder that watches one; an expression that is its name and no more. A parameter, a table, a
    rate and every other equation may be anything, and are what they say they are.
    """
    if source != 'X':
        return source == 'y'
    known = layout.get('_inventories')
    if known is None:
        by_name = {s.name: s for s in layout.states if s.kind == 'compartment'}
        by_name.update((a.name, a) for a in layout.algebraic)
        known = layout.__dict__['_inventories'] = (by_name, {})
    by_name, held = known

    def holds(e: Any) -> bool:
        if e.kind in ('compartment', 'compartment:dydt'):
            return True
        block = e.get('block') or {}
        if id(block) in held:
            return held[id(block)]
        # While its own are looked at, one that comes back to itself is none.
        held[id(block)] = False
        of = _handed_on(e.kind.split(':')[0], block)
        names = [resolve_reference(str('' if w is None else w).strip(), system_of(block), by_name.__contains__) for w in of]
        held[id(block)] = bool(of) and all(n is not None and holds(by_name[n]) for n in names)
        return held[id(block)]

    return holds(entry)


def describe_entry(layout: Any, entry: Any, kind: str, source: str) -> List[Dict[str, Any]]:
    """The series one layout entry stands for: one per index tuple, or one."""
    space = layout.index_space
    dims = list(entry.dims or [])
    block = entry.get('block') or {}
    unit = entry.get('unit') if entry.get('unit') is not None else (block.get('unit') or '')

    def still(offset: int) -> Dict[str, Any]:
        return {} if time_dependent_of(layout, kind, source, offset) else {'timeDependent': False}

    if not dims:
        return [{'kind': kind, 'block': entry.name, 'nuclide': None, 'index': None, 'dims': [], 'label': entry.name,
                 'unit': unit, 'source': source, 'offset': entry.base, **still(entry.base)}]
    md = _material_dim(layout, dims)
    holds = not unit and md and holds_inventory(layout, entry, source)
    out = []
    for off in range(entry.width):
        names = space.tuple_at(dims, off)
        material = names[dims.index(md)] if md else None
        u = layout.material_units.get(material, '') if holds else unit
        out.append({'kind': kind, 'block': entry.name, 'nuclide': material, 'index': names, 'dims': dims,
                    'label': f"{entry.name} [{', '.join(names)}]", 'unit': u, 'source': source,
                    'offset': entry.base + off, **still(entry.base + off)})
    return out


def lookup_point_outputs(layout: Any) -> List[Dict[str, Any]]:
    out = []
    for pt in layout.lookup_points:
        # A table read whole per realisation is not a sampled input: its points have slots, and no series.
        if pt.get('realisation'):
            continue
        dims = list(pt['dims'] or [])
        names = [pt['index'].get(d) for d in dims]
        md = _material_dim(layout, dims)
        material = pt['index'].get(md) if md else None
        at = f"@{js_number(pt['at'])}"
        out.append({'kind': 'lookup', 'block': pt['name'], 'nuclide': material, 'index': [*names, at],
                    'dims': [*dims, POINT_LIST], 'label': f"{pt['name']} [{', '.join([*names, at])}]",
                    'unit': pt['unit'],
                    'source': 'P', 'offset': pt['slot'], 'timeDependent': False})
    return out


def farfield_outputs(entry: Any, space: Any, material_list: Optional[str]) -> List[Dict[str, Any]]:
    from .farfield import cell_names, held_cells
    farf, block = entry.farf, entry.block
    # What the path holds: a semi-infinite outlet's extra cells are rock past
    # the release point, and what is in them has been released.
    held = held_cells(block)
    unit_text = str(block.get('unit') if block.get('unit') is not None else '')
    import re
    unit = re.sub(r'/[^/]*$', '', unit_text) or 'Bq'
    cells = cell_names(block) if block.get('report_cells') else None
    names = space.index_names(farf.list_name) if farf.list_name else [None]
    out = []
    for o in range(farf.other_width):
        others = space.tuple_at(farf.other_dims, o) if farf.other_dims else []
        base = entry.base + o * farf.ncells * farf.nnuc
        for m in range(farf.nnuc):
            nuclide = names[m]
            index = []
            k = 0
            for dim in entry.dims:
                if dim == farf.list_name:
                    index.append(nuclide)
                else:
                    index.append(others[k])
                    k += 1
            suffix = f" [{', '.join(index)}]" if index else ''
            offsets = base + np.arange(held) * farf.nnuc + m
            out.append({'kind': 'farfield_inventory', 'block': f'{entry.name} held',
                        'nuclide': nuclide if material_list else None, 'index': index or None, 'dims': entry.dims,
                        'label': f'{entry.name} held{suffix}', 'unit': unit, 'source': 'y',
                        'offsets': offsets.astype(np.int64)})
            if not cells:
                continue
            for cell in range(farf.ncells):
                out.append({'kind': 'farfield_cell', 'block': f'{entry.name}.{cells[cell]}',
                            'nuclide': nuclide if material_list else None, 'index': index or None,
                            'dims': entry.dims, 'label': f'{entry.name}.{cells[cell]}{suffix}', 'unit': unit,
                            'source': 'y', 'offset': int(base + cell * farf.nnuc + m)})
    return out


def outputs_of(system: Any, project: Project) -> List[Dict[str, Any]]:
    """Every series a run of this system can report."""
    layout = system.layout
    out: List[Dict[str, Any]] = []
    for s in layout.states:
        if s.kind == 'compartment':
            if not s.get('hidden'):
                out.extend(describe_entry(layout, s, 'compartment', 'y'))
            continue
        if s.kind == 'farfield':
            out.extend(farfield_outputs(s, layout.index_space, layout.material_list))
        if s.kind == 'waste_package':
            out.extend(describe_entry(layout, s, 'waste_inventory', 'y'))
        if s.kind == 'event':
            out.extend(describe_entry(layout, s, 'event', 'y'))
    for a in layout.algebraic:
        if a.kind == 'inflow' or a.get('hidden'):
            continue
        out.extend(describe_entry(layout, a, a.kind, 'X'))
    for p in layout.parameters:
        out.extend(describe_entry(layout, p, 'parameter', 'P'))
    out.extend(lookup_point_outputs(layout))
    from .derived import derived_outputs
    out.extend(derived_outputs(project, out))
    return out


class Results:
    """What a run produced: the states at every output time, and every other
    series worked out from them on demand."""

    def __init__(self, project: Project, system: Any, solution: Dict[str, Any], timing: Dict[str, float]) -> None:
        self.project = project
        self.system = system
        self.t = np.asarray(solution['t'], dtype=float)
        self.y = solution['y']
        self.stats = solution.get('stats') or {}
        self.timing = timing if timing is not None else {}
        #: How much of the solve's time went to compiling the model and the
        #: solver's own loop, or loading them from the cache (ms): part of
        #: ``timing['solve_ms']``.
        self.compile_ms = 0.0
        #: And how much to the solving itself, by the processor where the
        #: clock says more: what auto learns of the model (:mod:`.split`).
        self.worked_ms = 0.0

    @property
    def nuclides(self) -> List[str]:
        return self.system.layout.nuclides

    def outputs(self) -> List[Dict[str, Any]]:
        """Every series the run can report, as descriptors: ``label``, ``block``,
        ``kind``, ``index``, ``unit``, ``source``... One per block per index."""
        if getattr(self, '_outputs', None) is None:
            self._outputs = outputs_of(self.system, self.project)
        return self._outputs

    @property
    def labels(self) -> List[str]:
        """The label of every series, as the application's chart and table name them."""
        return [o['label'] for o in self.outputs()]

    def __getitem__(self, label: str) -> np.ndarray:
        """A series by its label: ``res['Soil [Cs-137]']``."""
        return self.series(label)

    def __contains__(self, label: object) -> bool:
        try:
            return label in self._by_label()
        except TypeError:                    # not a label at all
            return False

    def select(self, block: Optional[str] = None, *, kind: Optional[str] = None,
               nuclide: Optional[str] = None) -> List[Dict[str, Any]]:
        """The output descriptors of one block, one kind, one nuclide, or any mix."""
        out = []
        for o in self.outputs():
            if block is not None and o.get('block') != block:
                continue
            if kind is not None and o.get('kind') != kind:
                continue
            if nuclide is not None and o.get('nuclide') != nuclide:
                continue
            out.append(o)
        return out

    def to_dict(self, outputs: Optional[Sequence[Any]] = None) -> Dict[str, np.ndarray]:
        """``{'time': t, label: series, ...}``."""
        outs = self._resolve(outputs)
        cols = self.series_many(outs)
        return {'time': self.t.copy(), **{o['label']: c for o, c in zip(outs, cols)}}

    def to_dataframe(self, outputs: Optional[Sequence[Any]] = None) -> Any:
        """The series as a pandas DataFrame indexed by time (pandas required)."""
        import pandas as pd
        data = self.to_dict(outputs)
        t = data.pop('time')
        return pd.DataFrame(data, index=pd.Index(t, name='time'))

    def _resolve(self, outputs: Optional[Sequence[Any]]) -> List[Dict[str, Any]]:
        if outputs is None:
            return self.outputs()
        return [self._find(o) if isinstance(o, str) else o for o in outputs]

    def held_at_zero(self) -> List[Dict[str, Any]]:
        held = self.stats.get('held')
        if held is None or not self.stats.get('nsteps'):
            return []
        out = []
        layout = self.system.layout
        for i in np.nonzero(held)[0]:
            state = next((s for s in layout.states if s.base <= i < s.base + s.width), None)
            if state is None:
                continue
            if state.dims:
                tup = tuple_by_list(layout.index_space, state.dims, int(i) - state.base)
                label = f"{state.name} [{', '.join(tup.values())}]"
            else:
                label = state.name
            out.append({'label': label, 'steps': int(held[i]), 'fraction': int(held[i]) / self.stats['nsteps']})
        return sorted(out, key=lambda r: (-r['fraction'], r['label'].casefold()))

    def mass_balance(self) -> Optional[Dict[str, Any]]:
        budget = self.system.layout.budget
        if not budget:
            return None
        from .massbalance import audit
        return audit(budget, self.t, self.y, rtol=self.project.simulation.get('rtol'),
                     abstol=absolute_tolerance(self.project, self.system.layout))

    def series(self, output: Any) -> np.ndarray:
        return self.series_many([output])[0]

    def series_many(self, outputs: Sequence[Any]) -> List[np.ndarray]:
        outputs = [self._find(o) if isinstance(o, str) else o for o in outputs]
        n = self.t.size
        cols = [np.zeros(n) for _ in outputs]
        live, derived = [], []
        for k, o in enumerate(outputs):
            if o['source'] == 'P':
                cols[k][:] = self.constant_of(o)
            elif o['source'] == 'D':
                derived.append(k)
            else:
                live.append(k)
        if derived:
            from ..stats.pdf import _MISSING
            from .derived import reduce as reduce_derived
            wanted = list(dict.fromkeys(outputs[k]['derived']['of'] for k in derived))
            by_label = self._by_label()
            frm = [o for o in (by_label.get(label) for label in wanted) if o]
            got = {}
            if frm:
                for o, col in zip(frm, self.series_many(frm)):
                    got[o['label']] = col
            for k in derived:
                d = outputs[k]['derived']
                src = got.get(d['of'])
                if src is None:
                    cols[k][:] = math.nan
                    continue
                v = reduce_derived(d['kind'], self.t, src, at=d.get('at', _MISSING), period=d.get('period', _MISSING))
                if isinstance(v, np.ndarray):
                    cols[k][:] = v[:n]
                else:
                    cols[k][:] = v
        if not live:
            return cols
        needs_x = any(outputs[k]['source'] != 'y' for k in live)
        Y = np.array(self.y) if len(self.y) else np.zeros((0, self.system.nstate))
        state_only = [k for k in live if outputs[k]['source'] == 'y']
        for k in state_only:
            o = outputs[k]
            if o.get('offsets') is not None:
                cols[k][:] = _sequential_sum(Y[:, o['offsets']])
            else:
                cols[k][:] = Y[:, o['offset']]
        alg = [k for k in live if outputs[k]['source'] != 'y']
        if needs_x and alg:
            # The slots asked for, at every output time, then whole columns of them.
            need = sorted({int(off) for k in alg for off in (outputs[k]['offsets'] if outputs[k].get('offsets')
                                                               is not None else [outputs[k]['offset']])})
            column = {off: j for j, off in enumerate(need)}
            XS = self._algebraic_rows(Y, np.asarray(need, dtype=np.int64))
            for k in alg:
                o = outputs[k]
                if o.get('offsets') is not None:
                    cols[k][:] = _sequential_sum(XS[:, [column[int(off)] for off in o['offsets']]])
                else:
                    cols[k][:] = XS[:, column[int(o['offset'])]]
        return cols

    def _algebraic_rows(self, Y: np.ndarray, need: np.ndarray) -> np.ndarray:
        """The algebraic slots ``need`` at every output time, a row per time:
        through the compiled passes when the run was compiled (the Python
        passes' numbers to the last bit, the histories read as the system
        holds them), else the Python passes."""
        n = self.t.size
        out = np.zeros((n, need.size))
        system = self.system
        if self.stats.get('compiled') and n:
            cm = getattr(system, '_compiled_model', None)
            if cm is None:
                # A split run: its parts were compiled in processes of their
                # own, and the whole model, whose system every series is
                # worked out on, was not -- a process began compiling it
                # beside the parts (``split._warm_whole_model``), and this
                # loads what it put in the cache, or compiles it, once per
                # model as every compiled model is, rather than working it out
                # in Python at every output time: tens of times slower on a
                # large model. One that cannot be compiled is worked out in
                # Python.
                from .compiled.run import compiled_model
                try:
                    cm = compiled_model(system)
                except Exception:  # noqa: BLE001 - the Python passes give the same numbers
                    cm = None
            rows = getattr(cm, 'algebraic_rows', None)
            if rows is not None:
                try:
                    cm.load()
                    rows(np.ascontiguousarray(self.t, dtype=float), np.ascontiguousarray(Y, dtype=float), need, out,
                         system.P, system.X, cm.W, cm.IW, cm.py_callback)
                    return out
                except Exception:  # noqa: BLE001 - the Python passes give the same numbers
                    pass
                finally:
                    system._clock_at = math.nan
        with np.errstate(all='ignore'):
            for i in range(n):
                system.at_instant(float(self.t[i]), self.y[i])
                system._step(float(self.t[i]), self.y[i], system.X)
                out[i] = system.X[need]
        return out

    def _by_label(self) -> Dict[str, Dict[str, Any]]:
        """Each label's output -- the first, where two share one -- made once:
        a large model reports hundreds of thousands of series, and a search
        through them for every label asked for is the slow part of asking."""
        outs = self.outputs()
        index = getattr(self, '_label_index', None)
        if index is None or index[0] is not outs:
            found: Dict[str, Dict[str, Any]] = {}
            for o in outs:
                found.setdefault(o['label'], o)
            index = (outs, found)
            self._label_index = index
        return index[1]

    def _find(self, label: str) -> Dict[str, Any]:
        o = self._by_label().get(label)
        if o is None:
            raise KeyError(f"No output labelled '{label}'")
        return o

    def constant_of(self, output: Dict[str, Any]) -> Optional[float]:
        if output['source'] != 'P':
            return None
        return float(self.system.P[output['offset']])

    def total(self, block_name: str, over: Optional[Sequence[str]] = None) -> Any:
        layout = self.system.layout
        s = next((x for x in layout.states if x.name == block_name), None)
        if s is None:
            raise KeyError(f"No compartment named '{block_name}'")
        Y = np.array(self.y)
        if not over:
            return _sequential_sum(Y[:, s.base:s.base + s.width])
        keep = [d for d in s.dims if d not in over]
        groups: Dict[str, List[int]] = {}
        for off in range(s.width):
            names = layout.index_space.tuple_at(s.dims, off)
            key = '\u0000'.join(names[s.dims.index(d)] for d in keep)
            groups.setdefault(key, []).append(s.base + off)
        out = []
        for key, offs in groups.items():
            out.append({'index': key.split('\u0000') if key else [], 'dims': keep,
                        'label': f"{block_name} [{', '.join(key.split(chr(0)))}]" if keep else block_name,
                        'values': _sequential_sum(Y[:, offs])})
        if not keep and len(out) == 1:
            return out[0]['values']
        return out

    def max(self, output: Any) -> Dict[str, float]:
        v = self.series(output)
        best, at = -math.inf, float(self.t[0])
        for i in range(v.size):
            if v[i] > best:
                best, at = float(v[i]), float(self.t[i])
        return {'value': best, 'time': at}

    def csv_lines(self, outputs: Optional[Sequence[Any]] = None) -> Iterator[str]:
        from ..io.csv import csv_cell
        outputs = self.outputs() if outputs is None else [self._find(o) if isinstance(o, str) else o for o in outputs]
        yield ','.join(['time', *(csv_cell(o['label']) for o in outputs)])
        cols = self.series_many(outputs)
        for i in range(self.t.size):
            yield ','.join([js_number(float(self.t[i])), *(js_number(float(c[i])) for c in cols)])

    def to_csv(self, path: Any = None, outputs: Optional[Sequence[Any]] = None) -> Optional[str]:
        """The run as the application's CSV export: a time column, then one
        column per series, numbers written as JavaScript writes them. Written
        to ``path`` when one is given (line by line, so a large run is never
        held as one string); returned as text otherwise."""
        if path is None:
            return '\n'.join(self.csv_lines(outputs))
        from pathlib import Path
        with Path(path).open('w', encoding='utf-8', newline='') as fh:
            first = True
            for line in self.csv_lines(outputs):
                if not first:
                    fh.write('\n')
                fh.write(line)
                first = False
        return None

    @property
    def jacobian(self) -> Dict[str, Any]:
        """How df/dy was obtained, as the application's run log says it:
        ``{'available': False, 'reason'}`` for a differenced one, the analytic
        one's colours, non-zeros, density and fill otherwise."""
        from .runlog import jacobian_of
        return jacobian_of(self)

    def run_log(self) -> str:
        """The run log the application writes beside a saved run: the model,
        its settings, and how the solver went."""
        from .runlog import run_log
        return run_log(self)

    def to_hdf5(self, path: Any = None, outputs: Optional[Sequence[Any]] = None, **options: Any) -> bytes:
        """The run as an HDF5 result file, as the application's *Export to
        HDF5* writes it (the shape the assessment tools read): its bytes,
        written to ``path`` too when one is given. ``outputs`` picks the
        series (labels, indices or descriptors), every one by default; see
        :func:`kompartment.io.resultfile.results_tree` for the rest."""
        from ..io.resultfile import write_results_hdf5
        return write_results_hdf5(self, path, outputs, **options)

    def save(self, path: Any, **options: Any) -> bytes:
        """The model and this run as one archive, as *Save with results*
        writes it: the application opens it with the run in place, and so
        does :func:`kompartment.load_results`. See
        :func:`kompartment.io.dataset.dataset_archive` for the options."""
        from ..io.dataset import write_dataset
        return write_dataset(self, path, **options)

    def summary(self) -> str:
        """One line on how the run went: solver, steps, time taken."""
        st = self.stats
        parts = [f"{st.get('solver') or 'no solver'}"]
        if st.get('nsteps') is not None:
            parts.append(f"{st['nsteps']} steps")
        if st.get('nfailed'):
            parts.append(f"{st['nfailed']} failed")
        # The switching solver: which of its methods took the steps, and how
        # often it changed between them, as the application's status line says.
        methods = describe_method_steps(st)
        if methods:
            parts.append(f'methods: {methods}')
        parts.append(f"{len(self.t)} output times")
        if self.timing.get('total_ms') is not None:
            parts.append(f"{self.timing['total_ms'] / 1000:.2f} s")
        held = self.held_at_zero()
        if held:
            parts.append(f'{len(held)} state(s) held at zero')
        return ', '.join(parts)

    def __repr__(self) -> str:
        return f'<Results {self.project.name!r}: {self.summary()}>'


def _sequential_sum(M: np.ndarray) -> np.ndarray:
    """Rows summed left to right, as the application's loops sum them."""
    if M.shape[1] == 0:
        return np.zeros(M.shape[0])
    acc = np.zeros(M.shape[0])
    for j in range(M.shape[1]):
        acc = acc + M[:, j]
    return acc
