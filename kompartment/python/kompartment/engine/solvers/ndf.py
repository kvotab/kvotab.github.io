"""The variable-order NDF/BDF integrator: Kompartment's default solver.

A port of ``src/ode/solvers/ndf.js`` -- the numerical differentiation
formulas of orders one to five (Shampine and Reichelt, "The MATLAB ODE
Suite", 1997), with the backward differentiation formulas as the case of
every kappa zero, in backward-difference form with a quasi-constant step. The
three things the application adds beyond the published method are here too:

* ``non_negative`` states are integrated as the projected system -- a state
  at zero whose equation pushes it lower is held there, its Jacobian row with
  it -- and every hold is counted; the rows a caller holds with such a state
  (``held_with``) are held, and put onto zero, with it;
* a Jacobian that declines a point is differenced there instead;
* a run that accepts steps but covers none of the interval stops, saying so.

The per-state arithmetic is the application's, element for element. With
numba so are the LUs (see :mod:`.matrix`), if not always the one the
application would choose, but for a dense matrix of more than 200 states,
which is LAPACK's; without numba every matrix is LAPACK's or SuperLU's. Every
step size goes through a power, the C library's here and V8's in the
application, which round differently now and then; so results agree with
the application's to the tolerance, not to the last bit.
"""

from __future__ import annotations

import math
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

import numpy as np

from ...jsonio import js_text
from ..jacobian import Pattern, colour_columns, difference_increment, difference_jacobian
from . import SolverError
from . import kernels
from .events import locate_crossing
from .matrix import IterationMatrix

EPS = 2.0 ** -52
MAX_ORDER = 5
KAPPA = (-0.185, -1 / 9, -0.0823, -0.0415, 0.0)
GAMMA = (1.0, 3 / 2, 11 / 6, 25 / 12, 137 / 60)
NEWTON_MAX = 4
NEWTON_TOL = 0.3
RATE_LIMIT = 0.9
RATE_FLOOR = 0.02
#: The same floor where the Jacobian is exact and constant -- a linear model, said so by the
#: caller (``state_free`` and ``constant``): one iteration solves the step's equations to
#: round-off, and the rate measured is round-off too, so a step stops after one iteration where
#: the floor above would ask for two.
EXACT_RATE_FLOOR = 1e-6
CONVERGED_FLOOR = 1e-3
SAFETY = 0.8
SAFETY_LOWER = 0.75
SAFETY_HIGHER = 0.7
MAX_GROWTH = 10.0
NEWTON_CUT = 0.25
STALL_WINDOW_STEPS = 2000
STALL_SPAN_FRACTION = 1e-10
MAX_BELOW_TOLERANCE = 20
TRACE_STEPS = 12


def ulp(x: float) -> float:
    a = abs(x)
    if not (a > 0):
        return 5e-324
    return 2.0 ** max(math.floor(math.log2(a)) - 52, -1074)


def step_floor(t: float) -> float:
    return 16 * ulp(t)


def floor_failure(t: float, nonfinite: bool) -> SolverError:
    """No step size above the smallest allowed will do at ``t``."""
    hmin = step_floor(t)
    if nonfinite:
        return SolverError('nonfinite', f'The state or its derivative became non-finite at t={t}, and no step size '
                                        f'above the smallest allowed ({hmin}) gives a number.', t)
    return SolverError('tolerance', f'Failure at t={t}: unable to meet the integration tolerances without reducing '
                                    f'the step size below the smallest value allowed ({hmin}).', t)


def steps_failure(max_steps: float, t: float) -> SolverError:
    return SolverError('steps', f'Exceeded {int(max_steps)} steps at t={t}. Nothing this solver can do with '
                                'the step size will finish this run.', t)


def stall_failure(t: float, window: int, covered: float) -> SolverError:
    return SolverError('stalled', f'The solver stopped making progress at t={t}: {window} accepted steps advanced '
                                  f'the clock by less than {covered}, and the step size is no longer growing.', t)


def error_nonfinite(t: float) -> SolverError:
    return SolverError('nonfinite', f'The error estimate is not a number at t={t}: a tolerance or a state weight '
                                    'is NaN.', t)


def initial_nonfinite(t0: float, state: int) -> SolverError:
    return SolverError('nonfinite', f'The state or its derivative is not a number at t={t0} (state {state}).', t0)


def basis_at(s: float, k: int) -> List[float]:
    out = [1.0] * (k + 1)
    for j in range(1, k + 1):
        out[j] = out[j - 1] * ((s + j - 1) / j)
    return out


def _choose(n: int, r: int) -> float:
    v = 1.0
    for i in range(1, r + 1):
        v = (v * (n - r + i)) / i
    return v


def regrid_matrix(k: int, s_end: float, ratio: float) -> List[List[float]]:
    values = [basis_at(s_end - i * ratio, k) for i in range(k + 1)]
    T = []
    for m in range(k + 1):
        row = [0.0] * (k + 1)
        for j in range(m, k + 1):
            acc = 0.0
            for i in range(m + 1):
                acc += (-1 if i % 2 else 1) * _choose(m, i) * values[i][j]
            row[j] = acc
        T.append(row)
    return T


class DifferenceTable:
    """The backward differences of the solution: ``cols[j]`` is ∇^j y_n."""

    def __init__(self, neq: int, max_order: int) -> None:
        self.cols = np.zeros((max_order + 3, neq))

    def start(self, y: np.ndarray, hf: np.ndarray) -> None:
        self.cols[0] = y
        self.cols[1] = hf
        self.cols[2:] = 0.0

    @property
    def y(self) -> np.ndarray:
        return self.cols[0]

    def predict(self, k: int) -> np.ndarray:
        out = self.cols[0].copy()
        for j in range(1, k + 1):
            out += self.cols[j]
        return out

    def history(self, k: int) -> np.ndarray:
        out = np.zeros(self.cols.shape[1])
        for j in range(1, k + 1):
            out += GAMMA[j - 1] * self.cols[j]
        return out

    def advance(self, k: int, d: np.ndarray) -> None:
        c = self.cols
        c[k + 2] = d - c[k + 1]
        c[k + 1] = d
        for j in range(k, -1, -1):
            c[j] += c[j + 1]

    def rescale(self, k: int, ratio: float) -> None:
        self.regrid(k, 0.0, ratio)

    def regrid(self, k: int, s_end: float, ratio: float) -> None:
        T = regrid_matrix(k, s_end, ratio)
        c = self.cols
        for m in range(k + 1):
            row = T[m]
            tmp = np.zeros(c.shape[1])
            for j in range(m, k + 1):
                w = row[j]
                if w == 0:
                    continue
                tmp += w * c[j]
            c[m] = tmp

    def value_at(self, k: int, s: float, clamp: Optional[np.ndarray],
                 followers: Optional['_Followers'] = None) -> np.ndarray:
        b = basis_at(s, k)
        out = self.cols[0].copy()
        for j in range(1, k + 1):
            out += b[j] * self.cols[j]
        if clamp is not None and clamp.size:
            sub = out[clamp]
            out[clamp] = np.where(sub < 0, 0.0, sub)
            # ...and the rows held with a state put onto zero, put there with it.
            if followers is not None:
                out[followers.rows_of(sub < 0)] = 0.0
        return out

    def forget(self, i: Any) -> None:
        self.cols[1:, i] = 0.0


def _seq_sum_squares(v: np.ndarray) -> float:
    if v.size == 0:
        return 0.0
    return float(np.cumsum(v * v)[-1])


class Weighting:
    """The norm every test is measured in (``Weighting``). ``floor``, set after
    construction, weighs some states against another's size as well: see
    ``weight_floor`` in :func:`ndf`."""

    def __init__(self, neq: int, threshold: np.ndarray, norm_control: bool, rms: bool = False,
                 skip: Optional[np.ndarray] = None) -> None:
        self.threshold = threshold
        self.norm_control = norm_control
        self.rms = (not norm_control) and rms
        self.inv = np.zeros(1 if norm_control else neq)
        self.skip = skip if (not norm_control and skip is not None and skip.size) else None
        self.inv_error = np.zeros(neq) if self.skip is not None else self.inv
        self._scaled_max = kernels.kernel('scaled_max')
        self.floor: Optional[Tuple[np.ndarray, np.ndarray, np.ndarray]] = None

    def update(self, y: np.ndarray, ynew: np.ndarray) -> None:
        if self.norm_control:
            self.inv[0] = 1 / max(math.sqrt(_seq_sum_squares(y)), math.sqrt(_seq_sum_squares(ynew)),
                                  float(self.threshold[0]))
            return
        w = np.maximum(np.maximum(np.abs(y), np.abs(ynew)), self.threshold)
        if self.floor is not None:
            # States weighed against another's size as well: the larger, where
            # it is larger (a NaN floor leaves the weight as it was).
            which, frm, factor = self.floor
            v = factor * np.maximum(np.abs(y[frm]), np.abs(ynew[frm]))
            w[which] = np.where(v > w[which], v, w[which])
        self.inv[:] = 1 / w
        if self.skip is not None:
            self.inv_error[:] = self.inv
            self.inv_error[self.skip] = 0.0

    def of(self, v: np.ndarray, inv: Optional[np.ndarray] = None) -> float:
        inv = self.inv if inv is None else inv
        if self.norm_control:
            return math.sqrt(_seq_sum_squares(v)) * float(inv[0])
        if self.rms:
            a = v * inv
            return math.sqrt(_seq_sum_squares(a) / v.size) if v.size else 0.0
        if self._scaled_max is not None:
            return float(self._scaled_max(v, inv))
        a = np.abs(v) * inv
        if a.size == 0:
            return 0.0
        if np.isnan(a).any():
            return math.nan
        return float(max(0.0, a.max()))

    def of_error(self, v: np.ndarray) -> float:
        return self.of(v, self.inv_error)

    def of_sum(self, a: np.ndarray, b: np.ndarray) -> float:
        return self.of(a + b)


def _weight_floor(option: Any, neq: int) -> Optional[Tuple[np.ndarray, np.ndarray, np.ndarray]]:
    """``weight_floor`` checked (``weightFloorOf``): None, or the states it
    floors, the states they are weighed against, and the factors."""
    if option is None:
        return None
    frm, factor = option
    frm = np.asarray(frm)
    factor = np.asarray(factor, dtype=float)
    if frm.shape != (neq,) or factor.shape != (neq,):
        raise SolverError('weightFloor', f'weightFloor needs a from and a factor for each of the {neq} equations')
    for i in range(neq):
        k, c = frm[i], float(factor[i])
        if not (float(k).is_integer() and -1 <= k < neq) or not (c >= 0 and math.isfinite(c)):
            raise SolverError('weightFloor', f"weightFloor's entry {i} is not a state and a factor: "
                                             f'{js_text(k)}, {js_text(c)}')
    frm = frm.astype(np.int64)
    which = np.nonzero(frm >= 0)[0]
    return which, frm[which], factor[which]


class _Followers:
    """The rows held with a constrained state (``heldWith``): ``rows``, and for
    each the place in ``constrained`` of the state it is held with (``of``),
    by state and then by row."""

    def __init__(self, rows: np.ndarray, of: np.ndarray) -> None:
        self.rows = rows
        self.of = of

    def rows_of(self, which: np.ndarray) -> np.ndarray:
        """The rows held with the constrained states ``which`` (a mask over ``constrained``) picks."""
        return self.rows[which[self.of]]


def _held_with(option: Any, neq: int, constrained: np.ndarray) -> Optional[_Followers]:
    """``held_with`` checked (``heldWithOf``): None, or the rows held with each
    constrained state; a row held with a state the floor never holds is held
    never, and left out."""
    if option is None:
        return None
    option = np.asarray(option)
    if option.shape != (neq,):
        raise SolverError('heldWith', f'heldWith needs an entry for each of the {neq} equations')
    for r in range(neq):
        i = option[r]
        if not (float(i).is_integer() and -1 <= i < neq and i != r):
            raise SolverError('heldWith', f"heldWith's entry {r} is not another state: {js_text(float(i))}")
    place = np.full(neq, -1, dtype=np.int64)
    place[constrained] = np.arange(constrained.size, dtype=np.int64)
    option = option.astype(np.int64)
    of = np.where(option >= 0, place[np.maximum(option, 0)], -1)
    keep = np.nonzero(of >= 0)[0]
    if not keep.size:
        return None
    # By state, then by row, as the application keeps them.
    order = np.lexsort((keep, of[keep]))
    return _Followers(keep[order], of[keep][order])


class _Projected:
    """The right-hand side of the projected system (``projectedDerivative``).
    The rows held with a constrained state (``followers``) are held whenever it
    is: their derivatives zero, their rows marked."""

    def __init__(self, f: Callable[[float, np.ndarray], np.ndarray], constrained: np.ndarray, neq: int,
                 followers: Optional[_Followers] = None) -> None:
        self.f = f
        self.constrained = constrained
        self.held_rows = np.zeros(neq, dtype=np.uint8)
        self.push = np.zeros(constrained.size)
        self._c64 = np.asarray(constrained, dtype=np.int64)
        self._above = kernels.kernel('all_above_zero')
        self._any_held = False
        self.followers = followers

    def __call__(self, t: float, y: np.ndarray) -> np.ndarray:
        # Every constrained state above zero, which is nearly always: nothing
        # is held, the push cannot grow (it is never below zero), and the
        # derivative -- a fresh array from System.rhs -- is returned as it is.
        if self._above is not None and self._above(y, self._c64):
            dy = self.f(t, y)
            if self._any_held:
                self.held_rows[self.constrained] = 0
                if self.followers is not None:
                    self.held_rows[self.followers.rows] = 0
                self._any_held = False
            return dy
        dy = np.array(self.f(t, y), dtype=float)
        c = self.constrained
        yc = y[c]
        dc = dy[c]
        hold = (yc <= 0) & (dc < 0)
        push = np.where(hold, -dc, 0.0)
        np.maximum(self.push, push, out=self.push)
        dy[c[hold]] = 0.0
        self.held_rows[c] = hold
        fol = self.followers
        if fol is not None:
            held = hold[fol.of]
            dy[fol.rows[held]] = 0.0
            self.held_rows[fol.rows] = held
        self._any_held = bool(hold.any())
        return dy


def ndf(f: Callable[[float, np.ndarray], np.ndarray], tspan: Sequence[float], y0: np.ndarray,
        rtol: float = 1e-3, abstol: Any = 1e-6, non_negative: Sequence[int] = (), max_order: int = MAX_ORDER,
        bdf: bool = False, hmax: float = 0.0, h0: float = 0.0, max_steps: float = 1e6,
        error_norm: str = 'max', norm_control: bool = False, jacobian: Optional[Dict[str, Any]] = None,
        matrix: str = 'auto', below_tol_run: Optional[int] = None, stagnation_tol: float = 0.0,
        min_newton: int = 1, stall_window: int = STALL_WINDOW_STEPS, events: Any = None,
        t_start: Optional[float] = None, hints: Optional[Dict[str, str]] = None,
        on_accepted: Optional[Callable[[float, np.ndarray], None]] = None,
        on_output: Optional[Callable[[float, np.ndarray], None]] = None,
        on_step: Optional[Callable[[float, int], Any]] = None, auto_abstol: bool = False,
        ends_only: bool = False, mass: Optional[np.ndarray] = None,
        landing: Optional[Callable[[float, float], float]] = None,
        weight_floor: Optional[Tuple[Sequence[int], Sequence[float]]] = None,
        iteration_matrix: Optional[Callable[..., Any]] = None,
        held_with: Optional[Sequence[int]] = None, carry: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Integrates y' = f(t, y) over ``tspan``, answering at every time in it.

    ``landing(t, t_next)``, where given, says where a step from t to t_next is
    to end instead -- strictly between the two -- or NaN: what the caller reads
    at the clock can turn and turn back between two steps, where the error
    test never looks (``../landing.py``).

    ``weight_floor``, given, is ``(from, factor)`` with one entry per state:
    state i is weighed against ``factor[i]·|y[from[i]]|`` as well as against
    itself (``from[i]`` -1: not), and the error it is held to is rtol of the
    larger (``weightFloor``). The sensitivities of :mod:`..localsens` are
    weighed against their states over |p|. Not under norm control.

    ``held_with``, given, is one entry per state: the ``non_negative`` state it
    is held with, or -1 (``heldWith``). Such a row's derivative is held at zero
    wherever its state's is, its row of the iteration matrix held with its
    state's, and it is put onto zero, its history forgotten, wherever its state
    is put there. The sensitivities of :mod:`..localsens` are held with their
    states: a state held at zero is zero for every nearby value of a parameter,
    so its sensitivity is zero, from the moment the hold begins.

    ``iteration_matrix``, given, makes the matrix Newton iterates with from
    :class:`.matrix.IterationMatrix`'s arguments, in its shape (``form``,
    ``solve``, ``info``): a system of a known block form solved a block at a
    time (``iterationMatrix``).

    ``carry``, given, is a dict that lives as long as the run, handed to every
    solve of it: this solver's own matrix takes again the block LU the run's
    start before took, without the trials that chose it (``carry`` in the
    application's ``iterationMatrix``)."""
    tspan = np.asarray(tspan, dtype=float)
    y0 = np.asarray(y0, dtype=float)
    neq = y0.size
    npts = tspan.size
    t0 = float(tspan[0])
    t_end = float(tspan[-1])
    direction = math.copysign(1.0, t_end - t0) if t_end != t0 else 0.0
    span = abs(t_end - t0)
    if not (span > 0):
        raise SolverError('span', 'The start and end times are equal', t0)
    max_order = max(1, min(MAX_ORDER, int(math.floor(max_order + 0.5))))
    leading = [0.0] * (MAX_ORDER + 2)
    error_const = [0.0] * (MAX_ORDER + 2)
    for k in range(1, MAX_ORDER + 1):
        kappa = 0.0 if bdf else KAPPA[k - 1]
        leading[k] = (1 - kappa) * GAMMA[k - 1]
        error_const[k] = kappa * GAMMA[k - 1] + 1 / (k + 1)
    if auto_abstol and isinstance(abstol, np.ndarray) and abstol.size == neq and abstol.dtype == float:
        atol = abstol
    elif np.ndim(abstol) == 0:
        atol = np.full(neq, float(abstol))
    else:
        atol = np.array(abstol, dtype=float)
    threshold = atol / rtol
    newton_threshold = threshold.copy() if auto_abstol else threshold
    mass_arr = np.asarray(mass, dtype=float) if mass is not None and len(mass) == neq else None
    algebraic = np.nonzero(mass_arr == 0)[0] if mass_arr is not None else np.zeros(0, dtype=np.int64)
    rms = error_norm == 'rms'
    error_weight = Weighting(neq, threshold, norm_control, rms, None)
    newton_weight = Weighting(neq, newton_threshold, norm_control, rms) if auto_abstol else error_weight
    floor = _weight_floor(weight_floor, neq)
    error_weight.floor = floor
    newton_weight.floor = floor
    floor_run = MAX_BELOW_TOLERANCE if below_tol_run is None else max(0, int(round(below_tol_run)))
    floor_newton_run = 0 if below_tol_run is None else floor_run
    hmax = min(hmax, span) if hmax and hmax > 0 else 0.1 * span

    nfevals = [0]

    def raw(tt: float, yy: np.ndarray) -> np.ndarray:
        nfevals[0] += 1
        return np.asarray(f(tt, yy), dtype=float)

    constrained = np.array([i for i in non_negative if not (mass_arr is not None and not mass_arr[i])],
                           dtype=np.int64)
    # Rows held with a constrained state (``held_with``): held where it is held,
    # put onto zero where it is put there.
    followers = _held_with(held_with, neq, constrained)
    projected = _Projected(raw, constrained, neq, followers) if constrained.size else None
    rhs = projected if projected is not None else raw
    clamp = constrained if constrained.size else None

    stats = {'nsteps': 0, 'nfailed': 0, 'npds': 0, 'ndecomps': 0, 'nsolves': 0, 'nbelowtol': 0, 'negative': 0}
    held = np.zeros(neq, dtype=np.int64) if constrained.size else None
    trace: List[Dict[str, Any]] = []

    tout: List[float] = []
    yout: List[np.ndarray] = []

    def record(tv: float, yv: np.ndarray) -> None:
        if ends_only and len(tout) > 1:
            tout[1] = tv
            yout[1] = np.array(yv, dtype=float)
            return
        tout.append(tv)
        yout.append(np.array(yv, dtype=float))

    next_out = 1
    table = DifferenceTable(neq, max_order)
    table.cols[0] = y0
    record(t0, table.y)
    t = t0

    def fail(e: SolverError) -> SolverError:
        e.trace = list(trace)
        e.last_t = t
        e.last_y = table.y.copy()
        e.stats = dict(stats, nfevals=nfevals[0])
        return e

    f0 = rhs(t0, table.y)
    bad = ~np.isfinite(table.y) | ~np.isfinite(f0)
    if bad.any():
        raise initial_nonfinite(t0, int(np.nonzero(bad)[0][0]))
    vl = vr = None
    if events is not None:
        vl = np.array(events.fun(t0, table.y), dtype=float)
        vr = np.zeros(events.n)
    t_start = t0 if t_start is None else t_start
    stopped = None

    # --- the Jacobian and the matrix -------------------------------------------------
    pattern: Optional[Pattern] = jacobian.get('pattern') if jacobian else None
    evaluate = jacobian.get('evaluate') if jacobian else None
    constant = bool(jacobian.get('constant')) if jacobian else False
    # The values exact and not moving with the state (they may with the clock): a linear model,
    # said only by the model's analytic Jacobian. Its Newton iteration keeps the rate it measures
    # at round-off, so the next step can stop after one iteration; with ``constant`` as well that
    # rate survives a new matrix and is floored at EXACT_RATE_FLOOR (the app's ``stateFree``).
    state_free = bool(jacobian.get('state_free')) if jacobian else False
    exact_constant = state_free and constant
    groups = jacobian.get('groups') if jacobian else None
    if pattern is not None and groups is None:
        groups = colour_columns(pattern)
    state = {'J': None, 'fresh': False}

    def differenced(fy: np.ndarray) -> np.ndarray:
        y = table.y
        if pattern is not None:
            return difference_jacobian(raw, t, y, fy, pattern, groups, threshold)
        dl = difference_increment(y, threshold)
        J = np.zeros((neq, neq))
        for j in range(neq):
            ytry = y.copy()
            ytry[j] = y[j] + dl[j]
            J[:, j] = (raw(t, ytry) - fy) / dl[j]
        return J

    def evaluate_jacobian(fy: Optional[np.ndarray]) -> None:
        stats['npds'] += 1
        supplied = evaluate(t, table.y) if evaluate is not None else None
        if supplied is not None:
            state['J'] = np.asarray(supplied, dtype=float)
        else:
            state['J'] = differenced(fy if fy is not None else raw(t, table.y))
        state['fresh'] = True

    evaluate_jacobian(f0)
    try:
        W = (iteration_matrix(neq, pattern, state['J'], matrix or 'auto', mass_arr, hints)
             if iteration_matrix is not None
             else IterationMatrix(neq, pattern, state['J'], matrix or 'auto', mass_arr, hints, carry=carry))
    except RuntimeError as e:
        raise SolverError('singular', str(e), t0) from None

    held_now = np.zeros(neq, dtype=np.uint8) if projected is not None else None
    held_in_w = np.zeros(neq, dtype=np.uint8) if projected is not None else None

    def read_held() -> None:
        if projected is not None:
            held_now[:] = projected.held_rows  # type: ignore[index]

    def held_moved() -> bool:
        if projected is None:
            return False
        return bool(np.any(held_now[constrained] != held_in_w[constrained]))  # type: ignore[index]

    def released_in_w() -> bool:
        if projected is None:
            return False
        rel = (held_in_w[constrained] == 1) & (projected.held_rows[constrained] == 0)  # type: ignore[index]
        if rel.any():
            held_now[constrained[rel]] = 0  # type: ignore[index]
            # ...and the rows held with them, released with them.
            if followers is not None:
                held_now[followers.rows_of(rel)] = 0  # type: ignore[index]
            return True
        return False

    cur = {'h': 0.0, 'k': 1, 'hW': 0.0, 'kW': 0, 'rate': -1.0, 'hTable': 0.0, 'w_held': False}

    def form_w() -> None:
        any_held = False
        if projected is not None:
            held_in_w[:] = held_now  # type: ignore[index]
            any_held = bool(np.any(held_in_w[constrained]))  # type: ignore[index]
        try:
            W.form(cur['h'] / leading[cur['k']], state['J'], held_in_w if any_held else None)
        except RuntimeError as e:
            raise fail(SolverError('singular', f'{e} (at t={t})', t)) from None
        stats['ndecomps'] += 1
        cur['hW'] = cur['h']
        cur['kW'] = cur['k']
        cur['w_held'] = any_held
        # A new matrix converges at a rate of its own -- except an exact one (a constant
        # Jacobian, no rows held), whose rate is round-off whatever the step.
        if not (exact_constant and not any_held):
            cur['rate'] = -1.0

    # --- the first step ----------------------------------------------------------------
    yp = f0.copy()
    if algebraic.size:
        yp[algebraic] = 0.0

    def differential(v: np.ndarray) -> np.ndarray:
        if not algebraic.size:
            return v
        w = v.copy()
        w[algebraic] = 0.0
        return w

    y = table.y
    if h0 and h0 > 0:
        step_size = float(h0)
    else:
        error_weight.update(y, y)
        d0 = error_weight.of(differential(y)) / rtol
        d1 = error_weight.of(yp) / rtol
        guess = 1e-6 if (d0 < 1e-5 or d1 < 1e-5) else 0.01 * (d0 / d1)
        guess = min(guess, hmax)
        trial = y + direction * guess * yp
        f1 = rhs(t0 + direction * guess, trial)
        df = f1 - f0
        d2 = error_weight.of(differential(df)) / rtol / guess
        if not math.isfinite(d2):
            d2 = 100 * d1
        m = max(d1, d2)
        h1 = max(1e-6, guess * 1e-3) if m <= 1e-15 else math.sqrt(0.01 / m)
        step_size = min(100 * guess, h1)
    step_size = min(hmax, max(step_floor(t0), step_size))
    cur['h'] = direction * step_size
    table.start(y, cur['h'] * yp)
    cur['hTable'] = cur['h']
    read_held()
    form_w()

    consecutive = 0
    mask_reforms = 0
    below_run = 0
    tnew = t0
    stall_step = 0
    stall_t = t0
    stall_h = 0.0
    newton_its = 0
    step_fails = 0
    d = np.zeros(neq)

    def dense_at(tq: float) -> np.ndarray:
        return table.value_at(cur['k'], (tq - tnew) / cur['h'], clamp, followers)

    def change_step(factor: float) -> None:
        nonlocal consecutive, mask_reforms
        h_new = direction * max(step_floor(t), abs(cur['h']) * factor)
        if h_new != cur['hTable']:
            table.rescale(cur['k'], h_new / cur['hTable'])
            cur['hTable'] = h_new
        cur['h'] = h_new
        consecutive = 0
        mask_reforms = 0

    def snap_onto_bound(should: Callable[[np.ndarray], np.ndarray]) -> bool:
        yv = table.y
        c = constrained
        sel = (yv[c] > 0) & (yv[c] <= atol[c]) & should(c)
        if not sel.any():
            return False
        idx = c[sel]
        yv[idx] = 0.0
        table.forget(idx)
        if followers is not None:
            rows = followers.rows_of(sel)
            yv[rows] = 0.0
            table.forget(rows)
        stats['negative'] += int(idx.size)
        rhs(t, yv)
        read_held()
        form_w()
        return True

    while True:
        hmin = step_floor(t)
        step_size = min(hmax, max(hmin, abs(cur['h'])))
        last = False
        h_try = direction * step_size
        if 1.1 * step_size >= abs(t_end - t):
            h_try = t_end - t
            last = True
        # A step that would pass over a pulse in what the caller reads at the
        # clock ends on it instead: f is never looked at between two steps.
        if landing is not None:
            at = landing(t, t + h_try)
            if direction * (at - t) > 0 and direction * (t + h_try - at) > 0:
                h_try = at - t
                last = False
        if h_try != cur['hTable']:
            table.rescale(cur['k'], h_try / cur['hTable'])
            cur['hTable'] = h_try
            consecutive = 0
        cur['h'] = h_try
        mask_reforms = 0
        y = table.y
        if projected is not None:
            if np.any(y[constrained] <= 0):
                rhs(t, y)
            read_held()
        if cur['h'] != cur['hW'] or cur['k'] != cur['kW'] or held_moved():
            form_w()

        err = 0.0
        first_failure = True
        while True:
            k = cur['k']
            h = cur['h']
            tnew = t_end if last else t + h
            pred = table.predict(k)
            hist = table.history(k)
            ynew = pred.copy()
            d = np.zeros(neq)
            if projected is not None:
                projected.push[:] = 0.0
            error_weight.update(y, ynew)
            if newton_weight is not error_weight:
                newton_weight.update(y, ynew)
            roundoff = 100 * EPS * newton_weight.of(ynew)
            outcome = 'converged'
            prev = 0.0
            rho = cur['rate']
            scale = 1 / leading[k]
            newton_its = 0
            delta = np.zeros(neq)
            # Whether the system iterated on is the linear one the matrix was formed for: no row
            # held in the matrix, none in any evaluation of this attempt. Where one is, the zero
            # floor makes it linear only in pieces, and the rules of an exact matrix are off: a
            # rate under the floor is not believed, and none is recorded.
            linear = not cur['w_held']
            for it in range(1, NEWTON_MAX + 1):
                fv = rhs(tnew, ynew)
                if projected is not None and projected._any_held:
                    linear = False
                if mass_arr is not None:
                    resid = (h * fv - mass_arr * hist) * scale - mass_arr * d
                else:
                    resid = (h * fv - hist) * scale - d
                delta = W.solve(resid)
                stats['nsolves'] += 1
                newton_its = it
                size = newton_weight.of(delta)
                if not math.isfinite(size):
                    outcome = 'nonfinite'
                    break
                d = d + delta
                ynew = pred + d
                if size <= roundoff or size <= CONVERGED_FLOOR * rtol:
                    # On a linear model a second correction down at round-off is the rate
                    # measured: ode15s keeps none, and so has every next step iterate twice where
                    # once solves it -- with a constant Jacobian, exact, at the floor of an exact
                    # one; with one that moves with the clock, at the usual floor.
                    if it >= 2 and state_free and linear:
                        rho = max(size / prev, EXACT_RATE_FLOOR if exact_constant else RATE_FLOOR)
                    break
                if it == 1:
                    rate = -1.0 if (cur['rate'] < RATE_FLOOR and not linear) else cur['rate']
                    if min_newton <= 1 and rate >= 0 and (rate / (1 - rate)) * size <= NEWTON_TOL * rtol:
                        break
                    prev = size
                    continue
                ratio = size / prev
                if ratio >= RATE_LIMIT:
                    if stagnation_tol > 0 and state['fresh'] and size <= stagnation_tol * rtol:
                        break
                    outcome = 'slow'
                    break
                rho = max(ratio, EXACT_RATE_FLOOR if (exact_constant and linear) else RATE_FLOOR)
                remaining = (rho / (1 - rho)) * size
                if remaining <= NEWTON_TOL * rtol and it >= min_newton:
                    break
                if it == NEWTON_MAX or remaining * rho ** (NEWTON_MAX - it) > NEWTON_TOL * rtol:
                    outcome = 'slow'
                    break
                prev = size

            if outcome != 'converged':
                stats['nfailed'] += 1
                if projected is not None and snap_onto_bound(lambda c: projected.held_rows[c] == 1):
                    continue
                if not state['fresh']:
                    evaluate_jacobian(None)
                    read_held()
                    form_w()
                    continue
                if abs(h) <= hmin:
                    if outcome == 'nonfinite' or below_run >= floor_newton_run:
                        raise fail(floor_failure(t, outcome == 'nonfinite'))
                    below_run += 1
                    stats['nbelowtol'] += 1
                    err = rtol
                    break
                change_step(NEWTON_CUT)
                last = False
                form_w()
                continue
            if mask_reforms < 1 and released_in_w():
                mask_reforms += 1
                stats['nfailed'] += 1
                form_w()
                continue
            cur['rate'] = rho

            err = error_const[k] * error_weight.of_error(d)
            if not math.isfinite(err):
                raise fail(error_nonfinite(t))
            for_constraint = False
            if projected is not None:
                neg = ynew[constrained]
                v = np.where(neg < 0, -neg / threshold[constrained], 0.0)
                worst = float(v.max()) if v.size else 0.0
                if worst > rtol and worst > err:
                    err = worst
                    for_constraint = True
            if err <= rtol:
                below_run = 0
                break
            stats['nfailed'] += 1
            step_fails += 1
            if for_constraint and snap_onto_bound(lambda c, _yn=ynew: _yn[c] < 0):
                continue
            if abs(h) <= hmin:
                if below_run >= floor_run:
                    raise fail(floor_failure(t, False))
                below_run += 1
                stats['nbelowtol'] += 1
                break
            if first_failure:
                first_failure = False
                factor = max(0.1, SAFETY * (rtol / err) ** (1 / (k + 1)))
                if k > 1:
                    err_lower = error_const[k - 1] * error_weight.of_sum(table.cols[k], d)
                    lower = max(0.1, SAFETY_LOWER * (rtol / err_lower) ** (1 / k)) if err_lower > 0 else math.inf
                    if lower > factor:
                        cur['k'] = k - 1
                        factor = min(1.0, lower)
            else:
                factor = 0.5
            change_step(factor)
            last = False
            form_w()

        # --- accepted ---------------------------------------------------------------
        stats['nsteps'] += 1
        trace.append({'t': t, 'h': cur['h'], 'k': cur['k'], 'err': err, 'newton': newton_its, 'failed': step_fails})
        if len(trace) > TRACE_STEPS:
            trace.pop(0)
        step_fails = 0
        if stats['nsteps'] > max_steps:
            raise fail(steps_failure(max_steps, t))
        if stats['nsteps'] - stall_step >= stall_window:
            crawling = abs(tnew - stall_t) < span * STALL_SPAN_FRACTION
            not_growing = abs(cur['h']) <= 2 * stall_h
            if crawling and not_growing:
                raise fail(stall_failure(tnew, stall_window, span * STALL_SPAN_FRACTION))
            stall_step = stats['nsteps']
            stall_t = tnew
            stall_h = abs(cur['h'])

        k = cur['k']
        table.advance(k, d)
        y = table.y
        if projected is not None:
            c = constrained
            below = y[c] < 0
            negs = c[below]
            if negs.size:
                y[negs] = 0.0
                stats['negative'] += int(negs.size)
                table.forget(negs)
                if followers is not None:
                    rows = followers.rows_of(below)
                    y[rows] = 0.0
                    table.forget(rows)
            held[c] += (projected.push * abs(cur['h']) > atol[c]).astype(np.int64)  # type: ignore[index]

        if events is not None:
            hit = locate_crossing(events, t, vl, tnew, y, vr, dense_at, t_start, tspan, next_out)
            if hit is not None:
                t_e = hit['t']
                table.regrid(k, (t_e - tnew) / cur['h'], (t_e - t) / cur['h'])
                cur['h'] = t_e - t
                cur['hTable'] = cur['h']
                tnew = t_e
                consecutive = 0
                y = table.y
                if clamp is not None:
                    sub = y[clamp]
                    y[clamp] = np.where(sub < 0, 0.0, sub)
                    if followers is not None:
                        y[followers.rows_of(sub < 0)] = 0.0
                vr[:] = hit['values']
                stopped = {'t': t_e, 'y': y.copy(), 'which': hit['which']}
                last = True
            vl[:] = vr

        while next_out < npts:
            tq = float(tspan[next_out])
            if direction * (tnew - tq) < 0:
                break
            at = table.y if tq == tnew else dense_at(tq)
            record(tq, at)
            if on_output is not None:
                on_output(tq, at)
            next_out += 1
        if on_accepted is not None:
            on_accepted(tnew, table.y)
        if on_step is not None and (stats['nsteps'] & 15) == 0 and on_step(tnew, stats['nsteps']) is False:
            raise SolverError('aborted', 'Aborted', tnew)

        t = tnew
        if auto_abstol:
            floor = rtol * np.abs(table.y)
            up = floor > atol
            atol[up] = floor[up]
            threshold[up] = floor[up] / rtol
        if last:
            break

        consecutive += 1
        k = cur['k']
        if consecutive >= k + 1:
            def allowed(e: float, q: int, safety: float) -> float:
                return min(MAX_GROWTH, safety * (rtol / e) ** (1 / (q + 1))) if e > 0 else MAX_GROWTH

            best_k = k
            best = allowed(err, k, SAFETY)
            if k > 1:
                e_lower = error_const[k - 1] * error_weight.of(table.cols[k])
                g = allowed(e_lower, k - 1, SAFETY_LOWER)
                if g > best:
                    best, best_k = g, k - 1
            if k < max_order:
                e_higher = error_const[k + 1] * error_weight.of(table.cols[k + 2])
                g = allowed(e_higher, k + 1, SAFETY_HIGHER)
                if g > best:
                    best, best_k = g, k + 1
            if best > 1:
                cur['k'] = best_k
                cur['h'] *= best
                consecutive = 0
        if not constant:
            state['fresh'] = False

    return {
        't': np.array(tout), 'y': yout, 'end': {'t': t, 'y': table.y.copy()}, 'stopped': stopped,
        'stats': dict(stats, nfevals=nfevals[0], held=held, sparse=W.info['sparse'], fill=W.info['fill'],
                      lu=W.info['lu'], solver='BDF' if bdf else 'NDF'),
    }
