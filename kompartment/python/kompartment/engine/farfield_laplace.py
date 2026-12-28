"""The far-field path solved in the Laplace domain: the semi-analytical
alternative to the cells of :mod:`kompartment.engine.farfield`.

A port of ``src/domain/farfield-laplace.js``, algorithm for algorithm and
decision for decision, so that the two agree to rounding. That file explains
the method; in short:

* the path is advection and dispersion along a fracture (TW, Pe) with
  sorption on its coating (Kd,f: Rf = 1 + Kd,f aw, aw = F/TW), diffusion into
  the rock matrix beside it (eps_m, rho_m, Kd,m, De,m, depth PENDEP, which may
  be unlimited), and decay and ingrowth along the model's decay network (the
  builder's decay table: ingrowth coefficient k_ij, lower triangular once the
  nuclides are ordered parents first);
* with A = sI + Lambda, M = De^-1 A Rm and tau(z) = sqrt(z) tanh(x0 sqrt(z)),
  G = A Rf + aw De tau(M) and the transfer matrix from inflow to release is
  T(s) = H(G), H(g) = exp((Pe/2)(1 - sqrt(1 + 4 TW g/Pe))), exp(-TW g) for
  plug flow; the path's inventory has K(s) = A^-1 (I - T(s));
* tau(M) and H(G) are functions of triangular matrices: Parlett's recurrence,
  or sums over decay paths of divided differences from Taylor series where
  diagonal entries cluster;
* inversion along a parabola through the saddle point on the real axis, with
  Talbot's contour and de Hoog's method as checks, nearby times summed from
  the nodes of one parabola (the shared contours), under plug flow the delay
  taken out of each member's exponent as it is formed, and sinh-spaced nodes
  next to a weak singularity; responses tabulated with
  their first two derivatives on adaptive grids, quintic Hermite between
  samples; the exact convolution of a piecewise-linear inflow.

The complex numbers are Python's own complex type, with the application's
formulas for the square root, tanh and division (Smith's, which is also
CPython's). A product of two of them is written out in its real and imaginary
parts, as the application writes it, never as ``a * b``: that one is compiled
C, and the compilers of some Pythons (clang 14 and later, on ARM) round a
product and the sum it goes into once instead of twice, so that the last digits
would follow from which Python runs the model. The exponential and trigonometric
functions are the C library's rather than V8's, which is where the last digits
part.
"""

from __future__ import annotations

import math
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

__all__ = [
    'LaplacePathError', 'LaplacePath', 'MAX_BLOCK', 'KINDS', 'decay_table', 'prepare_path', 'transfer',
    'inventory_transfer', 'transfer_at_zero', 'pairs', 'response_at', 'unit_response', 'unit_responses',
    'inflow_series', 'convolve', 'release_at', 'inventory_at',
]


class LaplacePathError(ValueError):
    """A path this method cannot solve, and why."""


#: The largest set of nuclides one pair's transform couples.
MAX_BLOCK = 16

#: Which transform: what leaves the path, or what it holds.
KINDS = ('release', 'inventory')

RELEASE = 0
# What the path holds: K = A^-1 (I - T), inverted whole where most of a pulse
# has left, and otherwise as e^(-Lambda t) minus the inverse of A^-1 T -- the
# decayed cumulative release, DECAYED -- which has a saddle of its own.
INVENTORY = 1
DECAYED = 2

PI = math.pi
EPS = 2.220446049250313e-16
INF = math.inf
NAN = math.nan
CNAN = complex(NAN, NAN)


# ---------------------------------------------------------------------------
# Complex arithmetic, with JavaScript's answers where Python would raise
# ---------------------------------------------------------------------------

def _exp(x: float) -> float:
    """``Math.exp``: Infinity past the largest double, not OverflowError."""
    try:
        return math.exp(x)
    except OverflowError:
        return INF


def _cdiv(a: complex, b: complex) -> complex:
    """Smith's division, as the application does it; NaN for 0/0."""
    ar = a.real
    ai = a.imag
    br = b.real
    bi = b.imag
    if abs(br) >= abs(bi):
        if br == 0.0:
            return CNAN
        r = bi / br
        d = br + bi * r
        return complex((ar + ai * r) / d, (ai - ar * r) / d)
    r = br / bi
    d = bi + br * r
    return complex((ar * r + ai) / d, (ai * r - ar) / d)


def _csqrt(z: complex) -> complex:
    """The principal square root; the cut is the negative real axis."""
    ar = z.real
    ai = z.imag
    if ai == 0:
        if ar >= 0:
            return complex(math.sqrt(ar), 0.0)
        if ar != ar:
            return CNAN
        return complex(0.0, math.sqrt(-ar))
    m = math.hypot(ar, ai)
    if ar >= 0:
        t = math.sqrt(0.5 * (m + ar))
        return complex(t, ai / (2 * t))
    if m != m:
        return CNAN
    t = math.sqrt(0.5 * (m - ar))
    return complex(abs(ai) / (2 * t), t if ai >= 0 else -t)


def _cexp(z: complex) -> complex:
    e = _exp(z.real)
    y = z.imag
    if y - y != 0:
        return CNAN
    return complex(e * math.cos(y), e * math.sin(y))


def _ctanh(z: complex) -> complex:
    """tanh, accurate for small arguments and safe for large ones."""
    ar = z.real
    ai = z.imag
    sg = 1.0
    if ar < 0:
        ar = -ar
        ai = -ai
        sg = -1.0
    if ar > 18:
        e = 2 * math.exp(-2 * ar)
        return complex(sg * (1 - e * math.cos(2 * ai)), sg * (e * math.sin(2 * ai)))
    d = math.cosh(2 * ar) + math.cos(2 * ai)
    return complex(sg * math.sinh(2 * ar) / d, sg * math.sin(2 * ai) / d)


def _csech2(z: complex) -> complex:
    """sech^2 = 1 - tanh^2, without the cancellation near tanh = 1."""
    ar = z.real
    ai = z.imag
    if ar < 0:
        ar = -ar
        ai = -ai
    e1 = math.exp(-ar)
    e2 = e1 * e1
    w = complex(e2 * math.cos(2 * ai), -e2 * math.sin(2 * ai))
    num = complex(2 * e1 * math.cos(ai), -2 * e1 * math.sin(ai))
    s = _cdiv(num, 1 + w)
    return complex(s.real * s.real - s.imag * s.imag, 2 * s.real * s.imag)


# ---------------------------------------------------------------------------
# The settings, checked and turned into per-nuclide constants
# ---------------------------------------------------------------------------

NUCLIDE_KEYS = ('kd_f', 'eps_m', 'kd_m', 'de_m')


def _is_list(v: Any) -> bool:
    return isinstance(v, (list, tuple)) or (hasattr(v, 'shape') and getattr(v, 'ndim', 0) > 0)


def decay_table(lambdas: Sequence[float], pairs_: Sequence[Tuple[int, int, float]] = ()) -> Dict[str, List[Any]]:
    """A decay table in the builder's layout -- ``lam``, ``ioff``, ``icnt``,
    ``ipar``, ``icoef`` -- from decay constants and (parent, daughter,
    coefficient) triples, the coefficient being the ingrowth coefficient
    itself."""
    n = len(lambdas)
    by_daughter: List[List[Tuple[int, float]]] = [[] for _ in range(n)]
    for p, d, c in pairs_:
        by_daughter[d].append((p, c))
    ioff: List[int] = []
    icnt: List[int] = []
    ipar: List[int] = []
    icoef: List[float] = []
    for k in range(n):
        ioff.append(len(ipar))
        for p, c in by_daughter[k]:
            ipar.append(int(p))
            icoef.append(float(c))
        icnt.append(len(by_daughter[k]))
    return {'lam': [float(x) for x in lambdas], 'ioff': ioff, 'icnt': icnt, 'ipar': ipar, 'icoef': icoef}


class _DD:
    """Divided differences over subsets of points, and their scratch."""

    def __init__(self, nmax: int) -> None:
        self.n = 0
        self.kind = 0
        self.E = 0.0
        self.t = 0.0
        self.z = [0j] * nmax
        self.f = [0j] * nmax
        self.sc = [0.0] * nmax
        self.cl = [0] * nmax
        self.dist = [0.0] * (nmax * nmax)
        self.memo: Dict[int, complex] = {}
        self.ncl = 0
        self.cl_mask = [0] * nmax
        self.cl_c = [0j] * nmax
        self.cl_ok = [False] * nmax
        self.cl_k = [-1] * nmax
        self.cl_coef: List[List[complex]] = [[] for _ in range(nmax)]


class _Workspace:
    def __init__(self, nmax: int) -> None:
        nn = nmax * nmax
        self.a = [0j] * nmax
        self.mz = [0j] * nmax
        self.tz = [0j] * nmax
        self.g = [0j] * nmax
        self.v = [0j] * nmax
        self.col = [0.0] * nmax
        self.L = [0j] * nn
        self.T = [0j] * nn
        self.F = [0j] * nn
        self.E = 0.0
        self.dd = _DD(nmax)
        self.clustered = 0
        self.evaluations = 0


class _Block:
    """The block of a pair (i, j): the nuclides on some decay path from j to
    i, parents first; local index 0 is j and the last is i."""

    __slots__ = ('i', 'j', 'S', 'm', 'A', 'lam', 'Rf', 'Rm', 'De', 'Rmin', 'matrix', 's0')

    def __init__(self, **kw: Any) -> None:
        for k, v in kw.items():
            setattr(self, k, v)


class LaplacePath:
    """A path, ready to be solved: see :func:`prepare_path`."""

    def __init__(self) -> None:
        self.n = 0
        self.names: List[str] = []
        self.tw = 0.0
        self.f = 0.0
        self.Pe = 0.0
        self.inf_pe = False
        self.aw = 0.0
        self.x0 = 0.0
        self.inf_x0 = False
        self.rho = 0.0
        self.lam: List[float] = []
        self.Rf: List[float] = []
        self.Rm: List[float] = []
        self.De: List[float] = []
        self.matrix: List[int] = []
        self.parents: List[List[List[Any]]] = []
        self.order: List[int] = []
        self.pos: List[int] = []
        self.reach: List[List[int]] = []
        self.max_block = 1
        self.blocks: Dict[int, Optional[_Block]] = {}
        self.axes: Dict[Tuple[int, int, int], Dict[str, Any]] = {}
        self.ws: _Workspace = _Workspace(1)


class _Undefined:
    """JavaScript's ``undefined``: a setting that is not there."""

    def __repr__(self) -> str:
        return 'undefined'


_UNDEFINED = _Undefined()


def _said(v: Any) -> str:
    """``${v}``: a value as a JavaScript template writes it."""
    if v is _UNDEFINED:
        return 'undefined'
    from ..jsonio import js_text  # pylint: disable=import-outside-toplevel
    return js_text(v)


def _num(v: Any) -> float:
    """``Number(v)``: null and blank text 0, ``undefined`` NaN, text by JavaScript's grammar."""
    if v is _UNDEFINED:
        return NAN
    from ..io.csv import js_to_number  # pylint: disable=import-outside-toplevel
    return js_to_number(v)


def prepare_path(settings: Dict[str, Any], decay: Optional[Dict[str, Any]] = None, n: Optional[int] = None,
                 names: Optional[Sequence[str]] = None) -> LaplacePath:
    """A path, ready to be solved.

    ``settings`` holds the block's settings as numbers: ``tw``, ``rho_m``,
    ``pe`` and ``pen_dep`` once for the path, and ``kd_f``, ``eps_m``,
    ``kd_m``, ``de_m`` once or one per nuclide. The wetted surface is given as
    the block gives it: ``surface`` 'f' (the default) reads F, a_w = F/TW;
    'aw' reads a_w; 'aperture' reads the aperture delta, a_w = 2/delta. ``pe``
    and ``pen_dep`` may be infinite (plug flow, an unlimited matrix).
    ``decay`` is the builder's decay table for the path's nuclide list, or
    None for species that neither decay nor grow in.
    """
    if n is None and decay:
        n = len(decay['lam'])
    if n is None:
        for key in NUCLIDE_KEYS:
            if _is_list(settings.get(key)):
                n = len(settings[key])
    if n is None:
        n = 1
    if not n >= 1:
        raise LaplacePathError('A path needs at least one species to carry.')
    nm = list(names) if names is not None else [f'#{k + 1}' for k in range(n)]

    def one(key: str) -> float:
        v = _num(settings.get(key, _UNDEFINED))
        if v != v:
            raise LaplacePathError(f'{key} must be a number (got {_said(settings.get(key, _UNDEFINED))})')
        return v

    def each(key: str) -> List[float]:
        v = settings.get(key, _UNDEFINED)
        out = []
        for k in range(n):
            # `isList(v) ? v[k] : v`: past a list's end, undefined.
            w = (v[k] if k < len(v) else _UNDEFINED) if _is_list(v) else v
            x = _num(w)
            if not math.isfinite(x) or x < 0:
                raise LaplacePathError(f'{key} of {nm[k]} must be zero or a positive number (got {_said(w)})')
            out.append(x)
        return out

    tw = one('tw')
    rho = one('rho_m')
    Pe = one('pe')
    x0 = one('pen_dep')
    if not tw > 0 or not math.isfinite(tw):
        raise LaplacePathError(f'The travel time TW must be a positive number (got {_said(tw)})')
    surface = settings.get('surface') or 'f'
    if surface == 'aw':
        aw = one('aw')
        if not aw >= 0 or not math.isfinite(aw):
            raise LaplacePathError(f'The flow-wetted surface a_w must be zero or positive (got {_said(aw)})')
    elif surface == 'aperture':
        delta = one('aperture')
        if not delta > 0:
            raise LaplacePathError(f'The fracture aperture must be a positive length (got {_said(delta)})')
        aw = 2 / delta
    elif surface == 'f':
        f0 = one('f')
        if not f0 >= 0 or not math.isfinite(f0):
            raise LaplacePathError(f'The flow-related transport resistance F must be zero or positive '
                                   f'(got {_said(f0)})')
        aw = f0 / tw
    else:
        raise LaplacePathError(f"Unknown way of giving the wetted surface '{surface}'")
    f = aw * tw
    if not Pe > 0:
        raise LaplacePathError(f'The Peclet number must be greater than zero (got {_said(Pe)})')
    if not x0 > 0:
        raise LaplacePathError(f'The depth into the matrix must be a positive length, or Infinity (got {_said(x0)})')
    if not rho >= 0 or not math.isfinite(rho):
        raise LaplacePathError(f'The rock density must be zero or positive (got {_said(rho)})')
    kd_f = each('kd_f')
    eps = each('eps_m')
    kd_m = each('kd_m')
    De = each('de_m')
    Rf = [0.0] * n
    Rm = [0.0] * n
    matrix = [0] * n
    for k in range(n):
        Rf[k] = 1 + kd_f[k] * aw
        Rm[k] = eps[k] + rho * kd_m[k]
        if aw > 0 and De[k] > 0 and not Rm[k] > 0:
            raise LaplacePathError(
                f'The matrix capacity eps + rho*Kd of {nm[k]} must be greater than zero: a rock with no porosity '
                'and no sorption has nothing for it to diffuse into.')
        matrix[k] = 1 if aw > 0 and De[k] > 0 else 0

    lam = [0.0] * n
    parents: List[List[List[Any]]] = [[] for _ in range(n)]
    if decay:
        if len(decay['lam']) < n:
            raise LaplacePathError('The decay table is shorter than the nuclide list.')
        for i in range(n):
            lam[i] = float(decay['lam'][i])
            if not math.isfinite(lam[i]) or lam[i] < 0:
                raise LaplacePathError(f'The decay constant of {nm[i]} must be zero or positive (got {_said(lam[i])})')
            o = int(decay['ioff'][i])
            for q in range(int(decay['icnt'][i])):
                p = int(decay['ipar'][o + q])
                c = float(decay['icoef'][o + q])
                if not math.isfinite(c) or c < 0:
                    raise LaplacePathError(f'The ingrowth of {nm[i]} from {nm[p]} must be zero or positive '
                                           f'(got {_said(c)})')
                if c == 0:
                    continue
                if p == i:
                    raise LaplacePathError(f'{nm[i]} is its own parent.')
                had = next((e for e in parents[i] if e[0] == p), None)
                if had:
                    had[1] += c
                else:
                    parents[i].append([p, c])
    indeg = [0] * n
    children: List[List[int]] = [[] for _ in range(n)]
    for i in range(n):
        for p, _ in parents[i]:
            children[p].append(i)
            indeg[i] += 1
    order: List[int] = []
    taken = [False] * n
    for _ in range(n):
        pick = -1
        for k in range(n):
            if not taken[k] and indeg[k] == 0:
                pick = k
                break
        if pick < 0:
            break
        taken[pick] = True
        order.append(pick)
        for c in children[pick]:
            indeg[c] -= 1
    if len(order) < n:
        raise LaplacePathError('The decay network closes on itself, so it has no order to solve it in.')
    pos = [0] * n
    for p, k in enumerate(order):
        pos[k] = p
    reach = [[0] * n for _ in range(n)]
    for p in range(n - 1, -1, -1):
        k = order[p]
        reach[k][k] = 1
        for c in children[k]:
            rc = reach[c]
            rk = reach[k]
            for l in range(n):
                if rc[l]:
                    rk[l] = 1
    for i in range(n):
        for p, _ in parents[i]:
            if matrix[p] != matrix[i]:
                inside, outside = (nm[p], nm[i]) if matrix[p] else (nm[i], nm[p])
                raise LaplacePathError(
                    f'{outside} does not diffuse into the matrix (De = 0) while {inside}, which it decays '
                    f"{'from' if matrix[p] else 'into'}, does: give it a small De, or use the discretised path.")
    inf_pe = not math.isfinite(Pe)
    if inf_pe:
        for k in range(n):
            if not matrix[k]:
                raise LaplacePathError(
                    f'Plug flow (Pe = Infinity) needs matrix diffusion for every nuclide: without it {nm[k]} '
                    'leaves as a pulse with no width at all.')
    max_block = 1
    for j in range(n):
        for i in range(n):
            if i == j or not reach[j][i]:
                continue
            m = sum(1 for k in range(n) if reach[j][k] and reach[k][i])
            if m > MAX_BLOCK:
                raise LaplacePathError(
                    f'{m} nuclides lie on the decay paths from {nm[j]} to {nm[i]}; at most {MAX_BLOCK} can be '
                    'solved together.')
            max_block = max(max_block, m)
    path = LaplacePath()
    path.n = n
    path.names = nm
    path.tw = tw
    path.f = f
    path.Pe = Pe
    path.inf_pe = inf_pe
    path.aw = aw
    path.x0 = x0
    path.inf_x0 = not math.isfinite(x0)
    path.rho = rho
    path.lam = lam
    path.Rf = Rf
    path.Rm = Rm
    path.De = De
    path.matrix = matrix
    path.parents = parents
    path.order = order
    path.pos = pos
    path.reach = reach
    path.max_block = max_block
    path.ws = _Workspace(max_block)
    return path


# ---------------------------------------------------------------------------
# The two scalar functions, their Taylor series and length scales
# ---------------------------------------------------------------------------

def _tau_at(path: LaplacePath, z: complex) -> complex:
    u = _csqrt(z)
    if path.inf_x0:
        return u
    ur = u.real
    ui = u.imag
    t = _ctanh(complex(path.x0 * ur, path.x0 * ui))
    tr = t.real
    ti = t.imag
    return complex(ur * tr - ui * ti, ur * ti + ui * tr)


def _tau_scale(path: LaplacePath, z: complex) -> float:
    zr = z.real
    zi = z.imag
    sc = math.hypot(zr, zi)
    if not path.inf_x0:
        a = PI / path.x0
        n0 = 0
        if zr < 0:
            n0 = max(0, math.floor(math.sqrt(-zr) / a - 0.5))
        for n in range(max(0, n0 - 1), n0 + 2):
            zp = -((n + 0.5) * a) * ((n + 0.5) * a)
            d = math.hypot(zr - zp, zi)
            if d < sc:
                sc = d
    return sc


def _phi_at(path: LaplacePath, g: complex) -> complex:
    """phi(g); under plug flow -TW g, g then the shifted exponent g - Rmin s
    wherever the transform has its delay taken out (see :func:`_g_fracture`)."""
    tw = path.tw
    if path.inf_pe:
        return complex(-tw * g.real, -tw * g.imag)
    B = 4 * tw / path.Pe
    S = _csqrt(complex(1 + B * g.real, B * g.imag))
    return _cdiv(complex(-2 * tw * g.real, -2 * tw * g.imag), complex(1 + S.real, S.imag))


def _g_fracture(blk: _Block, p: int, sr: float, si: float, d: float) -> complex:
    """The fracture's part of member p's g at s: Rf_p (s + lambda_p), less d s
    when the pair's transform has the delay e^(-TW d s) taken out (d = Rmin
    under plug flow, else 0), formed directly as Rf_p lambda_p + (Rf_p - d) s
    (``gFracture``): subtracting d s afterwards left the small remainder with
    the rounding of the large terms."""
    rf = blk.Rf[p]
    if d > 0:
        e = rf - d
        return complex(rf * blk.lam[p] + e * sr, e * si)
    return complex((sr + blk.lam[p]) * rf, si * rf)


def _h_scale(path: LaplacePath, g: complex) -> float:
    tw = path.tw
    if path.inf_pe:
        return 1 / tw
    B = 4 * tw / path.Pe
    S = math.sqrt(math.hypot(1 + B * g.real, B * g.imag))
    return min(S / tw, S * S / B)


def _binom_half() -> List[float]:
    b = [0.0] * 260
    b[0] = 1.0
    for n in range(1, 260):
        b[n] = b[n - 1] * (0.5 - (n - 1)) / n
    return b


BINOM_HALF = _binom_half()


def _sqrt_series(A: complex, B: complex, K: int) -> List[complex]:
    """Taylor coefficients of sqrt(A + B w) about w = 0."""
    s0 = _csqrt(A)
    q = _cdiv(B, A)
    qr = q.real
    qi = q.imag
    pr = s0.real
    pi = s0.imag
    out = [0j] * (K + 1)
    for n in range(K + 1):
        out[n] = complex(BINOM_HALF[n] * pr, BINOM_HALF[n] * pi)
        t = pr * qr - pi * qi
        pi = pr * qi + pi * qr
        pr = t
    return out


def _tau_series(path: LaplacePath, c: complex, K: int) -> List[complex]:
    s1 = _sqrt_series(c, 1 + 0j, K)
    if path.inf_x0:
        return s1
    x0 = path.x0
    s2 = [0j] * (K + 1)
    s3 = [0j] * (K + 1)
    s2[0] = _ctanh(complex(x0 * s1[0].real, x0 * s1[0].imag))
    s3[0] = _csech2(complex(x0 * s1[0].real, x0 * s1[0].imag))
    for n in range(1, K + 1):
        ar = 0.0
        ai = 0.0
        for k in range(1, n + 1):
            vr = k * x0 * s1[k].real
            vi = k * x0 * s1[k].imag
            q = s3[n - k]
            ar += vr * q.real - vi * q.imag
            ai += vr * q.imag + vi * q.real
        s2[n] = complex(ar / n, ai / n)
        br = 0.0
        bi = 0.0
        for k in range(n + 1):
            a = s2[k]
            b = s2[n - k]
            br += a.real * b.real - a.imag * b.imag
            bi += a.real * b.imag + a.imag * b.real
        s3[n] = complex(-br, -bi)
    out = [0j] * (K + 1)
    for n in range(K + 1):
        ar = 0.0
        ai = 0.0
        for k in range(n + 1):
            a = s1[k]
            b = s2[n - k]
            ar += a.real * b.real - a.imag * b.imag
            ai += a.real * b.imag + a.imag * b.real
        out[n] = complex(ar, ai)
    return out


def _h_series(path: LaplacePath, c: complex, E: float, K: int) -> List[complex]:
    tw = path.tw
    if path.inf_pe:
        s1 = [0j] * (K + 1)
        s1[0] = complex(-tw * c.real, -tw * c.imag)
        if K >= 1:
            s1[1] = complex(-tw, 0.0)
    else:
        B = 4 * tw / path.Pe
        half = path.Pe / 2
        s1 = _sqrt_series(complex(1 + B * c.real, B * c.imag), complex(B, 0.0), K)
        for n in range(1, K + 1):
            s1[n] = complex(s1[n].real * -half, s1[n].imag * -half)
        s1[0] = _phi_at(path, c)
    out = [0j] * (K + 1)
    out[0] = _cexp(complex(s1[0].real + E, s1[0].imag))
    for n in range(1, K + 1):
        ar = 0.0
        ai = 0.0
        for k in range(1, n + 1):
            pr = k * s1[k].real
            pi = k * s1[k].imag
            h = out[n - k]
            ar += pr * h.real - pi * h.imag
            ai += pr * h.imag + pi * h.real
        out[n] = complex(ar / n, ai / n)
    return out


def _exp_series(t: float, c: complex, K: int) -> List[complex]:
    """Taylor coefficients of exp(-t (c + w)): e^(-t c) (-t)^n/n!."""
    out = [0j] * (K + 1)
    e = _cexp(complex(-t * c.real, -t * c.imag))
    r = e.real
    i = e.imag
    out[0] = e
    for n in range(1, K + 1):
        r = r * (-t / n)
        i = i * (-t / n)
        out[n] = complex(r, i)
    return out


# ---------------------------------------------------------------------------
# Divided differences over subsets of points, robust for clusters
# ---------------------------------------------------------------------------

LINK_FRAC = 0.3
TAYLOR_FRAC = 0.5


def _dd_scale(path: LaplacePath, dd: _DD, z: complex) -> float:
    if dd.kind == 0:
        return _tau_scale(path, z)
    if dd.kind == 1:
        return _h_scale(path, z)
    return 1 / dd.t


def _dd_series(path: LaplacePath, dd: _DD, c: complex, K: int) -> List[complex]:
    if dd.kind == 0:
        return _tau_series(path, c, K)
    if dd.kind == 1:
        return _h_series(path, c, dd.E, K)
    return _exp_series(dd.t, c, K)


def _dd_setup(path: LaplacePath, dd: _DD, n: int) -> bool:
    dd.n = n
    dd.memo = {}
    z = dd.z
    for k in range(n):
        dd.sc[k] = _dd_scale(path, dd, z[k])
        dd.cl[k] = k
    anyc = False
    for a in range(n):
        for b in range(a + 1, n):
            dx = z[a].real - z[b].real
            dy = z[a].imag - z[b].imag
            d = math.sqrt(dx * dx + dy * dy)
            dd.dist[a * n + b] = d
            dd.dist[b * n + a] = d
            if d <= LINK_FRAC * min(dd.sc[a], dd.sc[b]):
                anyc = True
                ca = dd.cl[a]
                cb = dd.cl[b]
                if ca != cb:
                    for k in range(n):
                        if dd.cl[k] == cb:
                            dd.cl[k] = ca
    dd.ncl = 0
    if not anyc:
        return False
    seen = [-1] * n
    for k in range(n):
        root = dd.cl[k]
        if seen[root] < 0:
            seen[root] = dd.ncl
            dd.cl_mask[dd.ncl] = 0
            dd.ncl += 1
        c = seen[root]
        dd.cl[k] = c
        dd.cl_mask[c] |= 1 << k
    for c in range(dd.ncl):
        dd.cl_ok[c] = False
        dd.cl_k[c] = -1
    return True


def _low(mask: int) -> int:
    return (mask & -mask).bit_length() - 1


def _dd_get(path: LaplacePath, dd: _DD, mask: int) -> complex:
    v = dd.memo.get(mask)
    if v is not None:
        return v
    n = dd.n
    lo = _low(mask)
    hi = mask.bit_length() - 1
    if lo == hi:
        v = dd.f[lo]
    else:
        c0 = dd.cl[lo] if dd.ncl else -1
        cnt = 0
        m = mask
        while m:
            cnt += 1
            if c0 >= 0 and dd.cl[_low(m)] != c0:
                c0 = -1
            m &= m - 1
        t = _dd_taylor(path, dd, mask, cnt, c0) if c0 >= 0 else None
        if t is not None:
            v = t
        else:
            a = lo
            b = hi
            if dd.ncl and dd.cl[a] == dd.cl[b]:
                bd = -1.0
                bb = -1
                m = mask
                while m:
                    k = _low(m)
                    if dd.cl[k] != dd.cl[a] and dd.dist[a * n + k] > bd:
                        bd = dd.dist[a * n + k]
                        bb = k
                    m &= m - 1
                if bb < 0:
                    m = mask
                    while m:
                        p = _low(m)
                        m2 = m & (m - 1)
                        while m2:
                            q = _low(m2)
                            if dd.dist[p * n + q] > bd:
                                bd = dd.dist[p * n + q]
                                a = p
                                bb = q
                            m2 &= m2 - 1
                        m &= m - 1
                b = bb
            x = _dd_get(path, dd, mask & ~(1 << a))
            y = _dd_get(path, dd, mask & ~(1 << b))
            v = _cdiv(x - y, dd.z[b] - dd.z[a])
    dd.memo[mask] = v
    return v


def _dd_taylor(path: LaplacePath, dd: _DD, mask: int, cnt: int, c: int) -> Optional[complex]:
    m = cnt - 1
    if dd.cl_k[c] < 0:
        cm = dd.cl_mask[c]
        cr = 0.0
        ci = 0.0
        k0 = 0
        for k in range(dd.n):
            if cm & (1 << k):
                cr += dd.z[k].real
                ci += dd.z[k].imag
                k0 += 1
        cr /= k0
        ci /= k0
        rad = 0.0
        for k in range(dd.n):
            if cm & (1 << k):
                rad = max(rad, math.hypot(dd.z[k].real - cr, dd.z[k].imag - ci))
        sc = _dd_scale(path, dd, complex(cr, ci))
        q = rad / sc
        dd.cl_c[c] = complex(cr, ci)
        if not q <= TAYLOR_FRAC:
            dd.cl_ok[c] = False
            dd.cl_k[c] = 0
            return None
        dd.cl_ok[c] = True
        mmax = k0 - 1
        extra = 2
        if q > 0:
            term = 1.0
            extra = 1
            while extra < 240:
                term *= q * (extra + mmax) / extra
                if term < 1e-17 and extra > 2:
                    break
                extra += 1
        K = min(255, mmax + extra + 2)
        dd.cl_k[c] = K
        dd.cl_coef[c] = _dd_series(path, dd, complex(cr, ci), K)
    if not dd.cl_ok[c]:
        return None
    K = dd.cl_k[c]
    cc = dd.cl_c[c]
    L = K - m
    h = [0j] * (L + 1)
    h[0] = 1 + 0j
    mm = mask
    while mm:
        k = _low(mm)
        w = dd.z[k] - cc
        wr = w.real
        wi = w.imag
        for j in range(1, L + 1):
            p = h[j - 1]
            h[j] = complex(h[j].real + (wr * p.real - wi * p.imag), h[j].imag + (wr * p.imag + wi * p.real))
        mm &= mm - 1
    f = dd.cl_coef[c]
    sr = 0.0
    si = 0.0
    for j in range(L, -1, -1):
        a = f[m + j]
        b = h[j]
        sr += a.real * b.real - a.imag * b.imag
        si += a.real * b.imag + a.imag * b.real
    return complex(sr, si)


# ---------------------------------------------------------------------------
# Functions of lower-triangular matrices
# ---------------------------------------------------------------------------

NEED_ALL = 0
NEED_COLUMN = 1
NEED_CORNER = 2


def _tri_fun(path: LaplacePath, ws: _Workspace, m: int, L: List[complex], F: List[complex], need: int) -> None:
    dd = ws.dd
    for p in range(m):
        F[p * m + p] = dd.f[p]
    if m == 1:
        return
    if not _dd_setup(path, dd, m):
        z = dd.z
        for d in range(1, m):
            for q in range(m - d):
                p = q + d
                l = L[p * m + q]
                e = F[p * m + p] - F[q * m + q]
                ar = l.real * e.real - l.imag * e.imag
                ai = l.real * e.imag + l.imag * e.real
                for k in range(q + 1, p):
                    g1 = L[p * m + k]
                    f1 = F[k * m + q]
                    f2 = F[p * m + k]
                    g2 = L[k * m + q]
                    ar += f2.real * g2.real - f2.imag * g2.imag - (g1.real * f1.real - g1.imag * f1.imag)
                    ai += f2.real * g2.imag + f2.imag * g2.real - (g1.real * f1.imag + g1.imag * f1.real)
                F[p * m + q] = _cdiv(complex(ar, ai), z[p] - z[q])
        return
    ws.clustered += 1
    if need == NEED_ALL:
        for p in range(1, m):
            for q in range(p):
                F[p * m + q] = 0j
        for q in range(m - 1):
            _path_visit(path, ws, m, L, F, q, q, 1 << q, 1 + 0j, False)
    else:
        for p in range(1, m):
            F[p * m] = 0j
        _path_visit(path, ws, m, L, F, 0, 0, 1, 1 + 0j, need == NEED_CORNER)


def _path_visit(path: LaplacePath, ws: _Workspace, m: int, L: List[complex], F: List[complex], q: int, k: int,
                mask: int, prod: complex, corner_only: bool) -> None:
    if k != q and (not corner_only or k == m - 1):
        v = _dd_get(path, ws.dd, mask)
        F[k * m + q] += complex(prod.real * v.real - prod.imag * v.imag, prod.real * v.imag + prod.imag * v.real)
    for l in range(k + 1, m):
        e = L[l * m + k]
        if e == 0:
            continue
        _path_visit(path, ws, m, L, F, q, l, mask | (1 << l),
                    complex(prod.real * e.real - prod.imag * e.imag, prod.real * e.imag + prod.imag * e.real),
                    corner_only)


# ---------------------------------------------------------------------------
# One pair's transform
# ---------------------------------------------------------------------------

def _block_of(path: LaplacePath, i: int, j: int) -> Optional[_Block]:
    key = i * path.n + j
    if key in path.blocks:
        return path.blocks[key]
    blk = None
    if path.reach[j][i]:
        S = [k for k in path.order if path.reach[j][k] and path.reach[k][i]]
        m = len(S)
        local = {k: p for p, k in enumerate(S)}
        A = [0.0] * (m * m)
        for p in range(m):
            for par, c in path.parents[S[p]]:
                q = local.get(par)
                if q is not None:
                    A[p * m + q] -= c
        Rf = [path.Rf[k] for k in S]
        blk = _Block(i=i, j=j, S=S, m=m, A=A, lam=[path.lam[k] for k in S], Rf=Rf, Rm=[path.Rm[k] for k in S],
                     De=[path.De[k] for k in S], Rmin=min(Rf), matrix=path.matrix[S[0]] == 1, s0=NAN)
    path.blocks[key] = blk
    return blk


def _eval_block(path: LaplacePath, ws: _Workspace, blk: _Block, s: complex, kind: int) -> complex:
    """The pair's transform at s, scaled: the value is the result times
    e^(-ws.E). RELEASE gives T_ij and DECAYED (A^-1 T)_ij, under plug flow
    both without their delay e^(-TW Rmin s); INVENTORY gives K_ij."""
    m = blk.m
    aw = path.aw
    ws.evaluations += 1
    # under plug flow T and A^-1 T have their delay e^(-TW Rmin s) taken out:
    # G's diagonal holds g_p - Rmin s, formed directly (see _g_fracture); the
    # shift is one for the whole block, so exp(-TW G) is H(G) without it
    delay = blk.Rmin if kind != INVENTORY and path.inf_pe else 0.0
    phi_max = -INF
    lam = blk.lam
    Rf = blk.Rf
    De = blk.De
    for p in range(m):
        a = complex(s.real + lam[p], s.imag)
        ws.a[p] = a
        g0 = _g_fracture(blk, p, s.real, s.imag, delay)
        gr = g0.real
        gi = g0.imag
        if blk.matrix:
            fm = blk.Rm[p] / De[p]
            mz = complex(fm * a.real, fm * a.imag)
            ws.mz[p] = mz
            tz = _tau_at(path, mz)
            ws.tz[p] = tz
            gr += aw * De[p] * tz.real
            gi += aw * De[p] * tz.imag
        g = complex(gr, gi)
        ws.g[p] = g
        ph = _phi_at(path, g)
        if ph.real > phi_max:
            phi_max = ph.real
    E = -phi_max if math.isfinite(phi_max) else 0.0
    L = ws.L
    dd = ws.dd
    A = blk.A
    if m > 1:
        if blk.matrix:
            dd.kind = 0
            for p in range(m):
                dd.z[p] = ws.mz[p]
                dd.f[p] = ws.tz[p]
                for q in range(p):
                    L[p * m + q] = complex(A[p * m + q] * blk.Rm[q] / De[p], 0.0)
            _tri_fun(path, ws, m, L, ws.T, NEED_ALL)
            T = ws.T
            for p in range(1, m):
                c = aw * De[p]
                for q in range(p):
                    t = T[p * m + q]
                    L[p * m + q] = complex(A[p * m + q] * Rf[q] + c * t.real, c * t.imag)
        else:
            for p in range(1, m):
                for q in range(p):
                    L[p * m + q] = complex(A[p * m + q] * Rf[q], 0.0)
    dd.kind = 1
    dd.E = E
    for p in range(m):
        dd.z[p] = ws.g[p]
        ph = _phi_at(path, ws.g[p])
        dd.f[p] = _cexp(complex(ph.real + E, ph.imag))
    F = ws.F
    _tri_fun(path, ws, m, L, F, NEED_CORNER if kind == RELEASE else NEED_COLUMN)
    if kind == RELEASE:
        ws.E = E
        return F[(m - 1) * m]
    if kind == DECAYED:
        EK = E
        c0 = 0.0
        c1 = -1.0
    else:
        EK = E if E < 0 else 0.0
        c0 = math.exp(EK)
        c1 = _exp(EK - E)
    v = ws.v
    for p in range(m):
        fp = F[p * m]
        wr = (c0 if p == 0 else 0.0) - c1 * fp.real
        wi = -c1 * fp.imag
        for q in range(p):
            a = A[p * m + q]
            if a != 0:
                wr -= a * v[q].real
                wi -= a * v[q].imag
        v[p] = _cdiv(complex(wr, wi), ws.a[p])
    ws.E = EK
    return v[m - 1]


def _kind_of(kind: Any) -> int:
    if kind is None:
        k = RELEASE
    elif isinstance(kind, int) and not isinstance(kind, bool):
        k = kind
    elif kind in KINDS:
        k = KINDS.index(kind)
    else:
        k = -1
    if k not in (RELEASE, INVENTORY, DECAYED):
        raise LaplacePathError(f"Unknown response kind '{kind}'")
    return k


def transfer(path: LaplacePath, sr: float, si: float, i: int, j: int) -> complex:
    """T_ij(s); 0 when j never becomes i."""
    blk = _block_of(path, i, j)
    if blk is None:
        return 0j
    v = _eval_block(path, path.ws, blk, complex(sr, si), RELEASE)
    lr = -path.ws.E - (path.tw * blk.Rmin * sr if path.inf_pe else 0.0)
    li = -path.tw * blk.Rmin * si if path.inf_pe else 0.0
    e = _cexp(complex(lr, li))
    return complex(v.real * e.real - v.imag * e.imag, v.real * e.imag + v.imag * e.real)


def inventory_transfer(path: LaplacePath, sr: float, si: float, i: int, j: int) -> complex:
    """K_ij(s), the transform of what the path holds."""
    blk = _block_of(path, i, j)
    if blk is None:
        return 0j
    v = _eval_block(path, path.ws, blk, complex(sr, si), INVENTORY)
    f = _exp(-path.ws.E)
    return complex(v.real * f, v.imag * f)


def transfer_at_zero(path: LaplacePath) -> List[float]:
    """T(0) for every pair, row-major n x n."""
    n = path.n
    out = [0.0] * (n * n)
    for i in range(n):
        for j in range(n):
            if _block_of(path, i, j) is None:
                continue
            v = transfer(path, 0.0, 0.0, i, j).real
            if not math.isfinite(v):
                v = transfer(path, 1e-300, 0.0, i, j).real
            out[i * n + j] = v
    return out


def pairs(path: LaplacePath) -> List[Tuple[int, int]]:
    """Which pairs (i, j) have a response: j is i, or decays into it."""
    return [(i, j) for j in range(path.n) for i in range(path.n) if path.reach[j][i]]


# ---------------------------------------------------------------------------
# Numerical inversion
# ---------------------------------------------------------------------------

M_DEFAULT = 28
TALBOT_M_MAX = 96


def _tau_real(path: LaplacePath, z: float) -> float:
    if z >= 0:
        u = math.sqrt(z)
        return u if path.inf_x0 else u * math.tanh(path.x0 * u)
    u = math.sqrt(-z)
    return NAN if path.inf_x0 else -u * math.tan(path.x0 * u)


def _singularity(path: LaplacePath, blk: _Block, kind: int = RELEASE) -> float:
    if kind == DECAYED:
        s0 = _singularity(path, blk)
        for p in range(blk.m):
            if -blk.lam[p] > s0:
                s0 = -blk.lam[p]
        return s0
    if blk.s0 == blk.s0:
        return blk.s0
    s0 = -INF
    for p in range(blk.m):
        lam = blk.lam[p]
        Rf = blk.Rf[p]
        if not blk.matrix:
            sk = -INF if path.inf_pe else -lam - path.Pe / (4 * path.tw * Rf)
        elif path.inf_x0:
            sk = -lam
        else:
            f = blk.Rm[p] / blk.De[p]
            pole = -lam - (PI / (2 * path.x0)) * (PI / (2 * path.x0)) / f
            if path.inf_pe:
                sk = pole
            else:
                gs = -path.Pe / (4 * path.tw)
                a = pole
                b = -lam
                it = 0
                while it < 200 and b - a > 1e-15 * max(abs(a), abs(b)):
                    c = 0.5 * (a + b)
                    g = (c + lam) * Rf + path.aw * blk.De[p] * _tau_real(path, f * (c + lam))
                    if g > gs:
                        b = c
                    else:
                        a = c
                    it += 1
                sk = b
        if sk > s0:
            s0 = sk
    blk.s0 = s0
    return s0


def _off_lambda(blk: _Block, s: float, gap: float) -> float:
    for _ in range(blk.m + 1):
        moved = False
        for p in range(blk.m):
            if abs(s + blk.lam[p]) < gap:
                s = -blk.lam[p] + gap
                moved = True
        if not moved:
            break
    return s


def _real_axis(path: LaplacePath, ws: _Workspace, pr: Dict[str, Any], t_lo: float, t_hi: float) -> Dict[str, Any]:
    blk = pr['blk']
    kind = pr['kind']
    s0 = _singularity(path, blk, kind)
    fac = 10 ** (1 / 8)

    def psi_at(s: float) -> float:
        at = _off_lambda(blk, s, 1e-7 * (s - s0)) if kind == INVENTORY else s
        v = _eval_block(path, ws, blk, complex(at, 0.0), kind)
        F = v.real
        return math.log(F) - ws.E if F > 0 and math.isfinite(F) else -INF

    x0 = max(abs(s0), 0.0) + 1 / t_hi
    up: List[Tuple[float, float]] = []
    dn: List[Tuple[float, float]] = []
    def d_of(a: Tuple[float, float], b: Tuple[float, float]) -> float:
        return -(b[1] - a[1]) / (b[0] - a[0])

    # w = s D + psi(s), D the tilted mean between two points, is the
    # saddle-point exponent of the response at the time D; it is largest at
    # s = 0 and falls as s grows: away from s0 the scan goes on until w is
    # e^-120 below its top, and so to before the response's rising edge (psi
    # itself may be far below what exp can hold). A psi that is not finite, x
    # past 1e12/t_lo and 800 points end the scan too.
    wmax = -INF
    x = x0
    for _ in range(800):
        p = psi_at(s0 + x)
        up.append((s0 + x, p))
        if not math.isfinite(p) or x > 1e12 / t_lo:
            break
        m = len(up)
        if m >= 2:
            a = up[m - 2]
            b = up[m - 1]
            w = 0.5 * (a[0] + b[0]) * d_of(a, b) + 0.5 * (a[1] + b[1])
            if w > wmax:
                wmax = w
            if w < wmax - 120:
                break
        x *= fac

    # Toward s0 the tilted mean D grows without bound. w there is the
    # Chernoff bound: the part of the response after the time D is at most e^w
    # (s < 0). The scan stops where that part is negligible, where D passes 10
    # t_hi, and where D no longer grows: psi is convex, so a D that does not
    # grow is rounding next to the singularity.
    prev = up[0]
    d_prev = d_of(up[0], up[1]) if len(up) > 1 else 0.0
    x = x0 / fac
    for _ in range(800):
        s = s0 + x
        if not s > s0:
            break
        p = psi_at(s)
        if not math.isfinite(p):
            break
        D = d_of((s, p), prev)
        if not D > d_prev:
            break
        dn.append((s, p))
        w = 0.5 * (s + prev[0]) * D + 0.5 * (p + prev[1])
        if w > wmax:
            wmax = w
        prev = (s, p)
        d_prev = D
        if D > 10 * t_hi or x < 1e-13 * max(abs(s0), 1 / t_hi) or w < wmax - 120:
            break
        x /= fac
    pts = dn[::-1] + up
    # A grid geometric in s - s0 steps by about |s0|/3 near s = 0: add s = +-e,
    # e geometric from 1/t_hi, on either side of 0 (on the left no nearer s0
    # than half way), and keep the tilted mean positive and falling.
    extra: List[float] = []
    e_hi = max(pts[-1][0], 0.0)
    e_left = 0.5 * abs(s0)
    e = 1 / t_hi
    while e < max(e_hi, e_left):
        if e < e_hi:
            extra.append(e)
        if e < e_left:
            extra.append(-e)
        e *= fac
    if extra:
        have = [q[0] for q in pts]
        lo0 = have[0]

        def near(a: float, b: float) -> bool:
            return abs(a - b) < 1e-6 * max(abs(a), abs(b), 1 / t_hi)

        for e in extra:
            if not e > lo0 or any(near(h, e) for h in have):
                continue
            pv = psi_at(e)
            if math.isfinite(pv):
                pts.append((e, pv))
        pts.sort(key=lambda q: q[0])
        kept = [pts[0]]
        for k in range(1, len(pts)):
            Dn = d_of(kept[-1], pts[k])
            if not Dn > 0 or (len(kept) >= 2 and not Dn < d_of(kept[-2], kept[-1])):
                continue
            kept.append(pts[k])
        pts = kept
    # Resolve the saddles: where D falls from one interval to the next by more
    # than the tilted spread allows, put a node between, as far as the
    # response matters (w within 80 of its top).
    for _ in range(14):
        if len(pts) >= 4000:
            break
        out = [pts[0]]
        added = False
        for k in range(len(pts) - 1):
            a = pts[k]
            b = pts[k + 1]
            Dk = d_of(a, b)
            Dl = d_of(pts[k - 1], a) if k > 0 else NAN
            Dr = d_of(b, pts[k + 2]) if k + 2 < len(pts) else NAN
            drop = max(Dl - Dk if math.isfinite(Dl) else 0.0, Dk - Dr if math.isfinite(Dr) else 0.0)
            w = 0.5 * (a[0] + b[0]) * Dk + 0.5 * (a[1] + b[1])
            if drop * (b[0] - a[0]) > 1 and w > wmax - 80:
                s_mid = s0 + math.sqrt((a[0] - s0) * (b[0] - s0))
                if a[0] < s_mid < b[0]:
                    p = psi_at(s_mid)
                    if math.isfinite(p):
                        out.append((s_mid, p))
                        added = True
            out.append(b)
        pts = out
        if not added:
            break
    K = len(pts)
    sv = [q[0] for q in pts]
    psi = [q[1] for q in pts]
    sm = [0.0] * max(0, K - 1)
    D = [0.0] * max(0, K - 1)
    for k in range(K - 1):
        sm[k] = s0 + math.sqrt((sv[k] - s0) * (sv[k + 1] - s0))
        D[k] = -(psi[k + 1] - psi[k]) / (sv[k + 1] - sv[k]) if math.isfinite(psi[k + 1]) and math.isfinite(
            psi[k]) else NAN
    return {'pr': pr, 's0': s0, 's': sv, 'psi': psi, 'sm': sm, 'D': D}


def _saddle_at(ax: Dict[str, Any], t: float) -> Optional[Dict[str, Any]]:
    D = ax['D']
    sm = ax['sm']
    K = len(D)
    s0 = ax['s0']
    if K < 2:
        return None
    k = 0
    while k < K and not D[k] <= t:
        if not math.isfinite(D[k]) and k > 0:
            break
        k += 1
    if k == 0:
        psi2 = (D[0] - D[1]) / (sm[1] - sm[0])
        return {'s': sm[0], 'psi2': psi2, 'w': sm[0] * t + ax['psi'][0], 'edge': True, 'beyond': False}
    if k >= K or not math.isfinite(D[k]):
        return {'s': sm[min(k, K) - 1], 'psi2': NAN, 'w': -INF, 'edge': False, 'beyond': True}
    a = k - 1
    b = k
    la = math.log(D[a])
    lb = math.log(D[b])
    f = (la - math.log(t)) / (la - lb)
    xa = sm[a] - s0
    xb = sm[b] - s0
    ss = s0 + xa * (xb / xa) ** f
    psi2 = (D[a] - D[b]) / (sm[b] - sm[a])
    psi = ax['psi'][b] + (ax['s'][b] - ss) * 0.5 * (t + D[b])
    return {'s': ss, 'psi2': psi2, 'w': ss * t + psi, 'edge': False, 'beyond': False}


def _sinh(x: float) -> float:
    """``Math.sinh``: +-Infinity past the largest double, not OverflowError."""
    try:
        return math.sinh(x)
    except OverflowError:
        return math.copysign(INF, x)


def _cosh(x: float) -> float:
    """``Math.cosh``: Infinity past the largest double, not OverflowError."""
    try:
        return math.cosh(x)
    except OverflowError:
        return INF


def _parabola_term(path: LaplacePath, ws: _Workspace, pr: Dict[str, Any], t: float, ss: float, kappa: float,
                   Y: float, jac: float, wgt: float, acc: Dict[str, Any]) -> float:
    """One term of the parabola sum at Y, jac = dY/du the node map's Jacobian
    (1 for uniform nodes) and wgt the trapezoidal weight: adds wgt jac z to
    acc and returns jac |z| (``parabolaTerm``)."""
    sr = ss - kappa * Y * Y
    si = Y
    F = _eval_block(path, ws, pr['blk'], complex(sr, si), pr['kind'])
    ex = t * sr - ws.E
    if ex > 700:
        acc['bad'] = True
        return INF
    if ex < -740 or F == 0:
        return 0.0
    e = _cexp(complex(ex, t * si))
    ar = e.real * F.real - e.imag * F.imag
    ai = e.real * F.imag + e.imag * F.real
    q = 2 * kappa * Y
    zr = ar - ai * q
    zi = ai + ar * q
    w = wgt * jac
    acc['h'] += w * zr
    yr = sr * zr - si * zi
    yi = sr * zi + si * zr
    acc['dh'] += w * yr
    acc['d2'] += w * (sr * yr - si * yi)
    mod = math.hypot(zr, zi)
    acc['abs'] += w * mod
    return jac * mod


def _parabola_sweep(path: LaplacePath, ws: _Workspace, pr: Dict[str, Any], t: float, ss: float, kappa: float,
                    step: float, off: float, acc: Dict[str, Any], c: float = 0.0) -> None:
    """Trapezoidal sum over u = off, off + 2 step, ... until the terms die
    out, the nodes Y = u or, with c > 0, Y = c sinh(u); terms that grow back
    after they have fallen away set `regrow` (the envelope is the largest of
    the last seven terms), and a sum out of nodes or budget before the terms
    died out is `cut` short."""
    max_mod = 0.0
    min_env = INF
    small = 0
    last = [0.0] * 7
    for k in range(20000):
        u = off + k * (2 * step if off else step)
        Y = c * _sinh(u) if c > 0 else u
        jac = c * _cosh(u) if c > 0 else 1.0
        if u == 0:
            m0 = _parabola_term(path, ws, pr, t, ss, kappa, 0.0, jac, 0.5, acc)
            max_mod = max(max_mod, m0)
            continue
        m = _parabola_term(path, ws, pr, t, ss, kappa, Y, jac, 1.0, acc)
        if k > 3 and (m > 100 * max_mod or (min_env < 1e-6 * max_mod and m > 1e-3 * max_mod)):
            acc['regrow'] = True
            break
        if m > max_mod:
            max_mod = m
        last[k % 7] = m
        if k >= 7:
            min_env = min(min_env, max(last))
        if m <= 1e-18 * max_mod:
            small += 1
            if small >= 3 and k > 3:
                return
        else:
            small = 0
        if acc['bad']:
            return
        if ws.evaluations > acc['stop']:
            break
    acc['cut'] = True


def _psi_real(path: LaplacePath, ws: _Workspace, pr: Dict[str, Any], s: float) -> float:
    v = _eval_block(path, ws, pr['blk'], complex(s, 0.0), pr['kind'])
    F = v.real
    return math.log(F) - ws.E if F > 0 and math.isfinite(F) else NAN


def _local_axis(path: LaplacePath, ws: _Workspace, ax: Dict[str, Any], s: float, scale: float) -> Dict[str, float]:
    """psi, the tilted mean D = -psi' and psi'' at s, by central differences a
    thousandth of s - s0 apart, or a tenth of `scale` when that is less."""
    dl = min(1e-3 * (s - ax['s0']), 0.1 * scale if scale > 0 else INF)
    pm = _psi_real(path, ws, ax['pr'], s - dl)
    p0 = _psi_real(path, ws, ax['pr'], s)
    pp = _psi_real(path, ws, ax['pr'], s + dl)
    return {'psi': p0, 'D': (pm - pp) / (2 * dl), 'psi2': (pp - 2 * p0 + pm) / (dl * dl)}


def _ln_hk(path: LaplacePath, blk: _Block, p: int, sr: float, si: float, rfc: float) -> float:
    """ln |H(g_p(s))|, the size of member p's own transform at s, with the
    delay e^(-TW rfc s) taken out as the pair's transform has it."""
    lam = blk.lam[p]
    g0 = _g_fracture(blk, p, sr, si, rfc)
    gr = g0.real
    gi = g0.imag
    if blk.matrix:
        fm = blk.Rm[p] / blk.De[p]
        tz = _tau_at(path, complex(fm * (sr + lam), fm * si))
        gr += path.aw * blk.De[p] * tz.real
        gi += path.aw * blk.De[p] * tz.imag
    return _phi_at(path, complex(gr, gi)).real


def _clears_ridge(path: LaplacePath, blk: _Block, v: float, t: float, kappa: float, lev: List[float],
                  lev_min: float, rfc: float) -> bool:
    """Whether, along the parabola, no member's own transform times e^(st)
    grows above its level: the fracture's transform is large next to its
    branch point (under plug flow, next to the poles of tanh), and a parabola
    that bends too fast passes there low."""
    if path.inf_pe:
        ymax = math.sqrt(80 / (t * kappa))
    else:
        if t * v + path.Pe / 2 <= lev_min:
            return True
        ymax = math.sqrt((t * v + path.Pe / 2 - lev_min + 40) / (t * kappa))
    for q in range(1, 97):
        Y = ymax * q / 96
        sr = v - kappa * Y * Y
        for p in range(blk.m):
            if t * sr + _ln_hk(path, blk, p, sr, Y, rfc) > lev[p]:
                return False
    return True


def _path_frequency(path: LaplacePath, blk: _Block, v: float, t: float, kappa: float, floor: float,
                    rfc: float, t2: Optional[float] = None, c: float = 0.0) -> Tuple[float, float]:
    """How fast, at most, the phase of any member's own transform times e^(st)
    turns along the parabola (per unit Y), over the stretch where its size is
    above e^floor (``pathFrequency``): the trapezoidal step must follow it.
    With t2, the larger of the rates at t and t2 (the rate is linear in t).
    Returns (the rate per unit Y, and with c > 0 the rate per unit u of sinh
    nodes Y = c sinh(u), else 0); rfc the delay the transform has taken out."""
    ymax = math.sqrt(max(0.0, (t * v - floor + (40 if path.inf_pe else path.Pe / 2 + 40)) / (t * kappa)))
    wmax = 0.0
    wmax_u = 0.0
    for q in range(97):
        Y = ymax * q / 96
        sr = v - kappa * Y * Y
        si = Y
        for p in range(blk.m):
            zr0 = sr + blk.lam[p]
            # g (under plug flow g - rfc s, see _g_fracture) and dg/ds
            g0 = _g_fracture(blk, p, sr, si, rfc)
            gr = g0.real
            gi = g0.imag
            dgr = blk.Rf[p] - rfc if path.inf_pe else blk.Rf[p]
            dgi = 0.0
            if blk.matrix:
                f = blk.Rm[p] / blk.De[p]
                aw_de = path.aw * blk.De[p]
                u = _csqrt(complex(f * zr0, f * si))
                tr, ti = u.real, u.imag
                hh = _cdiv(complex(0.5, 0.0), u)
                if path.inf_x0:
                    dr, di = hh.real, hh.imag
                else:
                    th = _ctanh(complex(path.x0 * u.real, path.x0 * u.imag))
                    tr = u.real * th.real - u.imag * th.imag
                    ti = u.real * th.imag + u.imag * th.real
                    se = _csech2(complex(path.x0 * u.real, path.x0 * u.imag))
                    dr = th.real * hh.real - th.imag * hh.imag + 0.5 * path.x0 * se.real
                    di = th.real * hh.imag + th.imag * hh.real + 0.5 * path.x0 * se.imag
                gr += aw_de * tr
                gi += aw_de * ti
                dgr += aw_de * f * dr
                dgi += aw_de * f * di
            ph = _phi_at(path, complex(gr, gi))
            if t * sr + ph.real < floor:
                continue
            # phi'(s) = dphi/dg g'(s), or -TW g'(s) under plug flow (g' then
            # the derivative of g - rfc s)
            if path.inf_pe:
                pr_ = -path.tw * dgr
                pi_ = -path.tw * dgi
            else:
                B = 4 * path.tw / path.Pe
                sq = _csqrt(complex(1 + B * gr, B * gi))
                q_ = _cdiv(complex(-path.tw, 0.0), sq)
                pr_ = q_.real * dgr - q_.imag * dgi
                pi_ = q_.real * dgi + q_.imag * dgr
            w = abs((t + pr_) - 2 * kappa * Y * pi_)
            if t2 is not None:
                w = max(w, abs((t2 + pr_) - 2 * kappa * Y * pi_))
            if w > wmax:
                wmax = w
            if c > 0:
                wu = w * math.sqrt(c * c + Y * Y)
                if wu > wmax_u:
                    wmax_u = wu
    return wmax, wmax_u


def _zero(**extra: Any) -> Dict[str, Any]:
    out = {'h': 0.0, 'dh': 0.0, 'd2': 0.0, 'err': 0.0, 'cond': 1.0, 'nodes': 0}
    out.update(extra)
    return out


def _new_acc(stop: float = INF) -> Dict[str, Any]:
    return {'h': 0.0, 'dh': 0.0, 'd2': 0.0, 'abs': 0.0, 'bad': False, 'regrow': False, 'cut': False, 'stop': stop}


VERTEX_BETA = 1.5


def _parabola_vertex(path: LaplacePath, ws: _Workspace, ax: Dict[str, Any], tt: float,
                     sad: Dict[str, Any]) -> Tuple[float, Optional[Dict[str, float]], float]:
    """The vertex of the parabola for time tt (``parabolaVertex``): the saddle
    from the table, at least 1.5/tt right of s0, polished by Newton's method
    on D(v) = tt -- except K's, which stays where the scan put it. Returns
    (v, the local axis at v or None for K, psi'')."""
    v_min = ax['s0'] + VERTEX_BETA / tt
    v = max(sad['s'], v_min)
    loc = None
    psi2 = NAN
    if ax['pr']['kind'] != INVENTORY:
        # the differences on the scale of the saddle's own width
        scale = min(1 / tt, 1 / math.sqrt(sad['psi2']) if math.isfinite(sad['psi2']) and sad['psi2'] > 0 else INF)
        loc = _local_axis(path, ws, ax, v, scale)
        for _ in range(3):
            if not (v > v_min and loc['psi2'] > 0 and abs(loc['D'] - tt) > 0.5 * math.sqrt(loc['psi2'])):
                break
            vn = max(v + (loc['D'] - tt) / loc['psi2'], v_min)
            ln = _local_axis(path, ws, ax, vn, scale)
            if not abs(ln['D'] - tt) < abs(loc['D'] - tt) or not ln['psi2'] > 0:
                break
            v = vn
            loc = ln
        psi2 = loc['psi2']
    if not psi2 > 0 or not math.isfinite(psi2):
        psi2 = sad['psi2'] if math.isfinite(sad['psi2']) and sad['psi2'] > 0 else tt * tt
    return v, loc, psi2


def _flatten_for_ridge(path: LaplacePath, blk: _Block, v: float, t: float, wv: float, kappa: float,
                       rfc: float) -> float:
    """kappa, divided by 4 until no member's own transform times e^(st) grows
    along the parabola at time t (``flattenForRidge``); wv = t v + psi(v)."""
    m = blk.m
    lev = [0.0] * m
    lev_min = INF
    for p in range(m):
        lev[p] = max(t * v + _ln_hk(path, blk, p, v, 0.0, rfc), wv) + 2
        lev_min = min(lev_min, lev[p])
    for _ in range(16):
        if _clears_ridge(path, blk, v, t, kappa, lev, lev_min, rfc):
            break
        kappa /= 4
    return kappa


def _invert_parabola(path: LaplacePath, ws: _Workspace, ax: Dict[str, Any], t: float,
                     opt: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """The response and its first two derivatives at t on a parabola through
    the saddle (polished by Newton's method), at least 1.5/t right of the
    rightmost singularity, bent no less than to put its focus there and no
    more than keeps every member's own transform from growing along it."""
    pr = ax['pr']
    tt = t - pr['shift']
    if not tt > 0:
        return _zero()
    opt = opt or {}
    rtol = opt.get('rtol') or 1e-11
    atol = opt.get('atol') or 0.0
    max_eval = opt.get('maxEval') or 6000
    sad = _saddle_at(ax, tt)
    if sad is None or sad['beyond'] or sad['w'] < -720:
        return _zero(negligible=True)
    n0 = ws.evaluations
    # K's removable points s = -lambda would spoil the differences: its vertex
    # stays where the scan put it
    v, loc, psi2 = _parabola_vertex(path, ws, ax, tt, sad)
    wv = tt * v + loc['psi'] if loc is not None and math.isfinite(loc['psi']) else sad['w']
    omega = abs(tt - loc['D']) if loc is not None and math.isfinite(loc['D']) else 0.0
    kappa = max(psi2 / (2 * tt), 0.25 / (v - ax['s0']))
    # the delay the pair's transform has taken out (under plug flow)
    rfc = pr['blk'].Rmin if pr['shift'] > 0 else 0.0
    if not path.inf_pe or not path.inf_x0:
        kappa = _flatten_for_ridge(path, pr['blk'], v, tt, wv, kappa, rfc)
    res: Dict[str, Any] = {}
    for _ in range(4):
        strip = _parabola_strip(ax, v, kappa)
        psi2e = _path_curvature(psi2, tt, loc['D'] if loc is not None else NAN, kappa)
        # the phase rates per unit Y and per unit u of sinh nodes: the
        # answer's |t - D(v)| and the members' own (pathFrequency), under
        # plug flow as well
        w_y, rate_u = _path_frequency(path, pr['blk'], v, tt, kappa, wv - 25, rfc, None, strip)
        w_y = max(omega, w_y)
        w_u = max(omega * math.sqrt(strip * strip + 50 / psi2e), rate_u)
        c = _node_scale(strip, psi2e, 1.5 * PI / math.sqrt(18.5 * psi2), w_y, w_u)
        res = _parabola_sums(path, ws, ax, tt, v, kappa, psi2, w_u if c > 0 else w_y, rtol, atol, n0 + max_eval,
                             strip, c)
        if not res.get('regrow'):
            break
        kappa /= 8
    if res.get('regrow') or res.get('bad'):
        return {'h': NAN, 'dh': NAN, 'd2': NAN, 'err': INF, 'cond': INF, 'nodes': ws.evaluations - n0}
    res['nodes'] = ws.evaluations - n0
    return res


def _parabola_strip(ax: Dict[str, Any], v: float, kappa: float) -> float:
    """The half-width of the strip of analyticity about the real Y axis along
    the parabola through v (``parabolaStrip``)."""
    dist = v - ax['s0']
    strip = INF
    if dist > 0 and math.isfinite(dist):
        if kappa * dist < 1e-12:
            strip = dist
        elif 4 * kappa * dist >= 1:
            strip = 1 / (2 * kappa)
        else:
            strip = (1 - math.sqrt(1 - 4 * kappa * dist)) / (2 * kappa)
    if not strip > 0:
        strip = dist if dist > 0 else INF
    return strip


def _path_curvature(psi2: float, t: float, dv: float, kappa: float) -> float:
    """The curvature of the integrand's Gaussian in Y at time t: psi'' at the
    saddle, and more for a vertex held right of it (``pathCurvature``)."""
    return psi2 + 2 * max(0.0, t - dv if math.isfinite(dv) else 0.0) * kappa


SINH_RATIO = 0.1  # sinh nodes only where the strip is below this times the Gaussian's width
SINH_STEP = 0.3  # the first step in u of sinh nodes


def _node_scale(strip: float, psi2e: float, gauss_step: float, w_y: float, w_u: float) -> float:
    """The node map of the sums along a parabola (``nodeScale``): 0 for
    uniform nodes, or c = strip for Y = c sinh(u) where the strip of
    analyticity is below a tenth of the Gaussian's width, sets the uniform
    step, and sinh nodes reach the end of the Gaussian in fewer nodes."""
    if not psi2e > 0 or not strip * math.sqrt(psi2e) < SINH_RATIO:
        return 0.0
    step_y = min(gauss_step, 0.5 * PI / w_y if w_y > 0 else INF)
    if not 0.5 * strip < step_y:
        return 0.0
    reach = math.sqrt(83 / psi2e)
    n_y = reach / (0.5 * strip)
    n_u = math.asinh(reach / strip) / _sinh_step(strip, gauss_step, w_u)
    return strip if n_u < n_y else 0.0


def _sinh_step(c: float, gauss_step: float, w_u: float) -> float:
    """The first step in u of sinh nodes (``sinhStep``)."""
    return min(SINH_STEP, 0.5 * PI / w_u if w_u > 0 else INF, gauss_step / c)


def _parabola_sums(path: LaplacePath, ws: _Workspace, ax: Dict[str, Any], tt: float, v: float, kappa: float,
                   psi2: float, omega: float, rtol: float, atol: float, stop: float, strip: float,
                   c: float = 0.0) -> Dict[str, Any]:
    pr = ax['pr']
    if c > 0:
        # sinh nodes: the strip in u is pi/4
        strip_u = PI / 4
        step = _sinh_step(c, 1.5 * PI / math.sqrt(18.5 * psi2), omega)
    else:
        step = 1.5 * PI / math.sqrt(18.5 * psi2)
        if omega > 0:
            step = min(step, 0.5 * PI / omega)
        strip_u = strip
        step = min(step, 0.5 * strip)
    # K's node on the real axis a quarter step clear of s = -lambda
    ss = _off_lambda(pr['blk'], v, 0.25 * (c * step if c > 0 else step)) if pr['kind'] == INVENTORY else v
    acc = _new_acc(stop)
    _parabola_sweep(path, ws, pr, tt, ss, kappa, step, 0.0, acc, c)
    if acc['regrow']:
        return {'regrow': True}
    h = acc['h'] * step / PI
    dh = acc['dh'] * step / PI
    d2 = acc['d2'] * step / PI
    err = INF
    agreed = 0
    for level in range(12):
        if acc['bad'] or ws.evaluations > stop:
            break
        half = step / 2
        a2 = _new_acc(stop)
        _parabola_sweep(path, ws, pr, tt, ss, kappa, half, half, a2, c)
        if a2['regrow']:
            return {'regrow': True}
        if a2['bad']:
            acc['bad'] = True
            break
        if a2['cut']:
            acc['cut'] = True
        acc['h'] += a2['h']
        acc['dh'] += a2['dh']
        acc['d2'] += a2['d2']
        acc['abs'] += a2['abs']
        step = half
        h2 = acc['h'] * step / PI
        err = abs(h2 - h)
        h = h2
        dh = acc['dh'] * step / PI
        d2 = acc['d2'] * step / PI
        floor = 1e-15 * acc['abs'] * step / PI + atol
        rel = err / max(abs(h), 1e-300)
        edge = 2 * _exp(-2 * PI * strip_u / step) if math.isfinite(strip_u) else 0.0
        nxt = max(rel * rel, edge)
        # under plug flow two agreements in a row (a finite matrix puts an
        # essential singularity at every pole of tanh, with a ridge beside it)
        ok = err <= floor or (level >= 1 and err <= rtol * abs(h) and nxt <= rtol) or (
            not c > 0 and step <= 0.3 * strip_u and nxt <= rtol * 1e-2)
        agreed = agreed + 1 if ok else 0
        if ok and (agreed >= 2 or not path.inf_pe):
            err = min(err, nxt * abs(h) + floor)
            break
    if acc['bad']:
        return {'bad': True}
    cond = acc['abs'] * step / PI / max(abs(h), 1e-300)
    # a sum cut short can agree with the next one and still be wrong
    if acc['cut']:
        err = INF
    return {'h': h, 'dh': dh, 'd2': d2, 'err': err, 'cond': cond, 's': ss, 'kappa': kappa, 'c': c}


# ---------------------------------------------------------------------------
# Shared contours: one parabola for the times of a cell
#
# The nodes of one parabola give the response at any time near its own from
# the same values of the transform, only e^(st) changing. The times of each
# axis are divided into cells on a lattice in ln t taken from its real-axis
# table alone (at most two tilted standard deviations and a factor 2 either
# side of a cell's middle), so that a time's value does not depend on which
# times were asked for before it; each cell has one parabola, made valid for
# all its times and held to the tests of the single parabola at five probe
# times across it, and a time it cannot serve gets a parabola of its own. See
# the application's ``makeCells``, whose decisions these are.
# ---------------------------------------------------------------------------

CELL_C = 2  # a cell spans at most 2 tilted standard deviations either side
CELL_F = 2  # and at most a factor 2 either side
CELL_PROBES = (-0.5, -0.25, 0.0, 0.25, 0.5)  # the probe times, in u about the cell's middle
CELL_COND = 1e6  # the largest sum of moduli over the answer a shared time may have
CELL_PRUNE = 1e-20  # nodes below this times the vertex's term at both ends are dropped
CELL_NEGLIGIBLE = 1e-20  # terms below this times the response's peak need no condition
CELL_MAX_EVAL = 24000  # the evaluations a cell may take: four times a single time's budget
CELL_SLOPE = 1 / (2 * math.log(CELL_F))  # du/d ln t where the factor rules
LN_PRUNE = math.log(CELL_PRUNE)
LN2 = math.log(2)


def _ln(x: float) -> float:
    """``Math.log``: -Infinity at zero and NaN below it, not ValueError."""
    if x > 0:
        return math.log(x)
    return -INF if x == 0 else NAN


def _cell_span(t1: float, t2: float, sig: float) -> float:
    """The part of u over [t1, t2] within one interval of the table."""
    if not sig > 0 or not math.isfinite(sig):
        return CELL_SLOPE * math.log(t2 / t1)
    tk = CELL_C * sig / math.log(CELL_F)
    if t2 <= tk:
        return CELL_SLOPE * math.log(t2 / t1)
    if t1 >= tk:
        return (t2 - t1) / (2 * CELL_C * sig)
    return CELL_SLOPE * math.log(tk / t1) + (t2 - tk) / (2 * CELL_C * sig)


def _cell_u(C: Dict[str, Any], tt: float) -> float:
    """u at time tt (the time less the plug-flow delay)."""
    tb = C['tb']
    nb = len(tb)
    if not nb:
        return CELL_SLOPE * math.log(tt)
    if tt <= tb[0]:
        return CELL_SLOPE * math.log(tt / tb[0])
    if tt >= tb[nb - 1]:
        return C['U'][nb - 1] + CELL_SLOPE * math.log(tt / tb[nb - 1])
    lo = 0
    hi = nb - 1
    while hi - lo > 1:
        c = (lo + hi) >> 1
        if tb[c] <= tt:
            lo = c
        else:
            hi = c
    return C['U'][lo] + _cell_span(tb[lo], tt, C['sig'][lo])


def _cell_t(C: Dict[str, Any], u: float) -> float:
    """The time tt at u, the inverse of :func:`_cell_u`."""
    tb = C['tb']
    nb = len(tb)
    U = C['U']
    if not nb:
        return _exp(u / CELL_SLOPE)
    if u <= 0:
        return tb[0] * _exp(u / CELL_SLOPE)
    if u >= U[nb - 1]:
        return tb[nb - 1] * _exp((u - U[nb - 1]) / CELL_SLOPE)
    lo = 0
    hi = nb - 1
    while hi - lo > 1:
        c = (lo + hi) >> 1
        if U[c] <= u:
            lo = c
        else:
            hi = c
    t1 = tb[lo]
    sig = C['sig'][lo]
    du = u - U[lo]
    if not sig > 0 or not math.isfinite(sig):
        return t1 * _exp(du / CELL_SLOPE)
    tk = CELL_C * sig / math.log(CELL_F)
    if t1 >= tk:
        return t1 + du * 2 * CELL_C * sig
    uk = CELL_SLOPE * math.log(tk / t1)
    return t1 * _exp(du / CELL_SLOPE) if du <= uk else tk + (du - uk) * 2 * CELL_C * sig


def _make_cells(path: LaplacePath, ax: Dict[str, Any], opt: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """The cells of one axis, built as times ask for them (``makeCells``):
    opt ``rtol`` (1e-11), ``atol`` (0), ``peak`` (from the table when left
    out) and ``maxEval``; ``stats`` counts the times served by their cell,
    those that fell back to their own parabola, those negligible by the
    saddle rule, the cells built and those that failed, and the times whose own
    parabola failed too and that went on to de Hoog's method."""
    opt = opt or {}
    # the tilted means of the table, falling, as _saddle_at reads them; the
    # lattice's anchor u = 0 is the earliest of them
    D = ax['D']
    sm = ax['sm']
    tb: List[float] = []
    sb: List[float] = []
    last = INF
    for k in range(len(D)):
        d = D[k]
        if not math.isfinite(d):
            if tb:
                break
            continue
        if not d > 0 or not d < last:
            continue
        tb.append(d)
        sb.append(sm[k])
        last = d
    tb.reverse()
    sb.reverse()
    nb = len(tb)
    U = [0.0] * nb
    sig = [0.0] * max(0, nb - 1)
    for m in range(nb - 1):
        den = sb[m] - sb[m + 1]
        psi2 = (tb[m + 1] - tb[m]) / den if den != 0 else NAN
        sig[m] = math.sqrt(psi2) if psi2 > 0 and math.isfinite(psi2) else NAN
        U[m + 1] = U[m] + _cell_span(tb[m], tb[m + 1], sig[m])
    peak = opt.get('peak') or 0.0
    if not peak > 0:
        lp = -INF
        for t in tb:
            lp = max(lp, _log_estimate(ax, t + ax['pr']['shift']))
        peak = _exp(lp) if math.isfinite(lp) else 0.0
    return {'ax': ax, 'tb': tb, 'U': U, 'sig': sig, 'map': {}, 'peak': peak, 'infPe': path.inf_pe,
            'rtol': opt.get('rtol') or 1e-11, 'atol': opt.get('atol') or 0.0,
            'maxEval': opt.get('maxEval') or CELL_MAX_EVAL,
            'stats': {'shared': 0, 'fallback': 0, 'negligible': 0, 'cells': 0, 'failed': 0, 'dehoog': 0},
            'pt': [0.0] * len(CELL_PROBES)}


def _cell_sweep(path: LaplacePath, ws: _Workspace, C: Dict[str, Any], ss: float, kappa: float, step: float,
                off: float, level: int, acc: Dict[str, Any], nodes: Dict[str, List[float]], c: float = 0.0) -> None:
    """One trapezoidal sweep of a cell's parabola with the terms of every
    probe time (``cellSweep``): it stops when they have died out at all of
    them, and a regrowth at any one is a regrowth. The nodes are appended
    with their level, each as s and the weighted factor T(s) (1 + 2 i kappa Y)
    of its term, scaled by e^E."""
    pr = C['ax']['pr']
    blk = pr['blk']
    kind = pr['kind']
    P = C['pt']
    npr = len(P)
    ah = acc['h']
    aa = acc['abs']
    mods = [0.0] * npr
    max_mod = [0.0] * npr
    min_env = [INF] * npr
    small = [0] * npr
    last = [0.0] * (7 * npr)
    n_sr = nodes['sr']
    n_si = nodes['si']
    n_gr = nodes['gr']
    n_gi = nodes['gi']
    n_e = nodes['E']
    n_lev = nodes['lev']
    for k in range(20000):
        u = off + k * (2 * step if off else step)
        Y = c * _sinh(u) if c > 0 else u
        jac = c * _cosh(u) if c > 0 else 1.0
        wgt = 0.5 if u == 0 else 1.0
        w = wgt * jac
        sr = ss - kappa * Y * Y
        si = Y
        F = _eval_block(path, ws, blk, complex(sr, si), kind)
        Fr = F.real
        Fi = F.imag
        E = ws.E
        q = 2 * kappa * Y
        gr = w * (Fr - Fi * q)
        gi = w * (Fi + Fr * q)
        n_sr.append(sr)
        n_si.append(si)
        n_gr.append(gr)
        n_gi.append(gi)
        n_e.append(E)
        n_lev.append(level)
        for p in range(npr):
            t = P[p]
            ex = t * sr - E
            m = 0.0
            if ex > 700:
                acc['bad'] = True
                m = INF
            elif not (ex < -740 or (Fr == 0 and Fi == 0)):
                e = _cexp(complex(ex, t * si))
                zr = e.real * gr - e.imag * gi
                zi = e.real * gi + e.imag * gr
                ah[p] += zr
                m = math.hypot(zr, zi)
                aa[p] += m
                m /= wgt
            mods[p] = m
        if u == 0:
            for p in range(npr):
                max_mod[p] = max(max_mod[p], mods[p])
            continue
        dead = k > 3
        for p in range(npr):
            m = mods[p]
            if k > 3 and (m > 100 * max_mod[p] or (min_env[p] < 1e-6 * max_mod[p] and m > 1e-3 * max_mod[p])):
                acc['regrow'] = True
                return
            if m > max_mod[p]:
                max_mod[p] = m
            last[7 * p + k % 7] = m
            if k >= 7:
                env = 0.0
                for r in range(7 * p, 7 * p + 7):
                    if last[r] > env:
                        env = last[r]
                if env < min_env[p]:
                    min_env[p] = env
            if m <= 1e-18 * max_mod[p]:
                small[p] += 1
            else:
                small[p] = 0
            if small[p] < 3:
                dead = False
        if dead:
            return
        if acc['bad']:
            return
        if ws.evaluations > acc['stop']:
            break
    # out of nodes or budget before the terms died out: the sum is cut short
    acc['cut'] = True


def _cell_sums(path: LaplacePath, ws: _Workspace, C: Dict[str, Any], v: float, kappa: float, psi2: float,
               omega: float, stop: float, strip: float, c: float = 0.0) -> Dict[str, Any]:
    """The sums of a cell's parabola: those of :func:`_parabola_sums`, at every
    probe time (``cellSums``); step and strip in the node variable."""
    pr = C['ax']['pr']
    npr = len(C['pt'])
    rtol = C['rtol']
    # the step for the narrowest Gaussian and the fastest phase of the cell
    if c > 0:
        strip_u = PI / 4
        step = _sinh_step(c, 1.5 * PI / math.sqrt(18.5 * psi2), omega)
    else:
        step = 1.5 * PI / math.sqrt(18.5 * psi2)
        if omega > 0:
            step = min(step, 0.5 * PI / omega)
        strip_u = strip
        step = min(step, 0.5 * strip)
    # K's node on the real axis a quarter step clear of s = -lambda
    ss = _off_lambda(pr['blk'], v, 0.25 * (c * step if c > 0 else step)) if pr['kind'] == INVENTORY else v
    acc: Dict[str, Any] = {'h': [0.0] * npr, 'abs': [0.0] * npr, 'bad': False, 'regrow': False, 'cut': False,
                           'stop': stop}
    nodes: Dict[str, List[float]] = {'sr': [], 'si': [], 'gr': [], 'gi': [], 'E': [], 'lev': []}
    _cell_sweep(path, ws, C, ss, kappa, step, 0.0, 0, acc, nodes, c)
    if acc['regrow']:
        return {'regrow': True}
    if acc['bad'] or acc['cut']:
        return {'ok': False, 'why': 'overflow' if acc['bad'] else 'cut short'}
    h = [x * step / PI for x in acc['h']]
    agreed = 0
    for level in range(12):
        if ws.evaluations > stop:
            break
        half = step / 2
        _cell_sweep(path, ws, C, ss, kappa, half, half, level + 1, acc, nodes, c)
        if acc['regrow']:
            return {'regrow': True}
        if acc['bad'] or acc['cut']:
            return {'ok': False, 'why': 'overflow' if acc['bad'] else 'cut short'}
        step = half
        edge = 2 * _exp(-2 * PI * strip_u / step) if math.isfinite(strip_u) else 0.0
        every = True
        for p in range(npr):
            h2 = acc['h'][p] * step / PI
            err = abs(h2 - h[p])
            h[p] = h2
            floor = 1e-15 * acc['abs'][p] * step / PI + C['atol']
            rel = err / max(abs(h2), 1e-300)
            nxt = max(rel * rel, edge)
            if not (err <= floor or (level >= 1 and err <= rtol * abs(h2) and nxt <= rtol) or (
                    not c > 0 and step <= 0.3 * strip_u and nxt <= rtol * 1e-2)):
                every = False
        agreed = agreed + 1 if every else 0
        if every and (agreed >= 2 or not path.inf_pe):
            return {'ok': True, 'step': step, 'levels': level + 1, 'strip': strip_u, 'c': c, 'ss': ss,
                    'nodes': nodes}
    return {'ok': False, 'why': 'budget' if ws.evaluations > stop else 'no agreement'}


def _build_cell(path: LaplacePath, ws: _Workspace, C: Dict[str, Any], k: float) -> Dict[str, Any]:
    """Cell k: its parabola, built and summed at its probe times, and its
    nodes, the negligible ones dropped (``buildCell``); ``ok`` False when it
    cannot serve."""
    ax = C['ax']
    pr = ax['pr']
    t_a = _cell_t(C, k)
    t_lo = _cell_t(C, k - 0.5)
    t_hi = _cell_t(C, k + 0.5)

    def fail(why: str) -> Dict[str, Any]:
        return {'ok': False, 'k': k, 'tLo': t_lo, 'tA': t_a, 'tHi': t_hi, 'why': why}

    if not t_lo > 0 or not t_a > t_lo or not t_hi > t_a or not math.isfinite(t_hi):
        return fail('lattice')
    sad = _saddle_at(ax, t_a)
    if sad is None or sad['beyond'] or sad['w'] < -720:
        return fail('negligible')
    n0 = ws.evaluations
    v, loc, psi2 = _parabola_vertex(path, ws, ax, t_a, sad)
    # psi(v) and the tilted mean D(v); K's vertex is the scan's saddle for the
    # middle time, as the single parabola takes it
    psi_v = sad['w'] - t_a * v
    d_v = t_a
    if loc is not None:
        if not math.isfinite(loc['psi']) or not math.isfinite(loc['D']):
            return fail('axis')
        psi_v = loc['psi']
        d_v = loc['D']
    # the phase turns at |t - D(v)| at the vertex: the larger of the two ends
    omega = max(abs(t_lo - d_v), abs(t_hi - d_v))
    kappa = max(psi2 / (2 * t_a), 0.25 / (v - ax['s0']))
    rfc = pr['blk'].Rmin if pr['shift'] > 0 else 0.0
    # the ridge at the earliest time: t (Re s - v) is largest there
    if not path.inf_pe or not path.inf_x0:
        kappa = _flatten_for_ridge(path, pr['blk'], v, t_lo, t_lo * v + psi_v, kappa, rfc)
    C['pt'] = [_cell_t(C, k + p) for p in CELL_PROBES]
    res: Dict[str, Any] = {}
    for _ in range(4):
        # the phase rates and the node map as for a single time, the widest
        # Gaussian (earliest time) for the stretch and the narrowest (latest)
        # for the step; the members' own rates under plug flow as well
        strip = _parabola_strip(ax, v, kappa)
        psi2lo = max(psi2 * t_lo / t_a, psi2 + 2 * (t_lo - d_v) * kappa)
        psi2hi = psi2 * t_hi / t_a
        w_y, rate_u = _path_frequency(path, pr['blk'], v, t_lo, kappa, t_lo * v + psi_v - 25, rfc, t_hi, strip)
        w_y = max(omega, w_y)
        w_u = max(omega * math.sqrt(strip * strip + 50 / psi2lo), rate_u)
        c = _node_scale(strip, psi2lo, 1.5 * PI / math.sqrt(18.5 * psi2hi), w_y, w_u)
        res = _cell_sums(path, ws, C, v, kappa, psi2hi, w_u if c > 0 else w_y, n0 + C['maxEval'], strip, c)
        if not res.get('regrow'):
            break
        kappa /= 8
    if not res.get('ok'):
        return fail('regrowth' if res.get('regrow') else res['why'])
    # drop the nodes whose terms stay below CELL_PRUNE times the vertex's (the
    # first node) at both ends: ln |term| is linear in t
    nd = res['nodes']
    n_sr = nd['sr']
    n_gr = nd['gr']
    n_gi = nd['gi']
    n_e = nd['E']
    ss = res['ss']
    lg = [_ln(math.hypot(n_gr[q], n_gi[q])) - n_e[q] for q in range(len(n_sr))]
    top = lg[0] + LN2 + LN_PRUNE  # the vertex's weight 1/2 undone
    keep = [q for q in range(len(n_sr))
            if q == 0 or not (t_lo * (n_sr[q] - ss) + lg[q] < top and t_hi * (n_sr[q] - ss) + lg[q] < top)]
    ag = [math.hypot(n_gr[q], n_gi[q]) for q in keep]
    return {'ok': True, 'k': k, 'tLo': t_lo, 'tHi': t_hi, 'tA': t_a, 'v': v, 'step': res['step'],
            'levels': res['levels'], 'strip': res['strip'], 'c': res['c'], 'n': len(keep),
            'sr': [n_sr[q] for q in keep], 'si': [nd['si'][q] for q in keep], 'gr': [n_gr[q] for q in keep],
            'gi': [n_gi[q] for q in keep], 'ag': ag, 'la': [_ln(x) for x in ag], 'mE': [-n_e[q] for q in keep],
            'lev': [nd['lev'][q] for q in keep]}


def _cell_sample(C: Dict[str, Any], cell: Dict[str, Any], tt: float) -> Optional[Dict[str, float]]:
    """The response, h' and h'' at tt from a cell's nodes, or None when the
    result does not pass (``cellSample``): its own error estimate from the
    last two levels (under plug flow also the two before), and a sum of
    moduli within CELL_COND of the answer unless negligible beside the
    response's peak."""
    n = cell['n']
    sr = cell['sr']
    si = cell['si']
    gr = cell['gr']
    gi = cell['gi']
    ag = cell['ag']
    la = cell['la']
    mE = cell['mE']
    lev = cell['lev']
    L = cell['levels']
    # a term below CELL_PRUNE times the vertex's at tt is left out, as the
    # pruning leaves out those below it at both ends
    low = tt * sr[0] + mE[0] + la[0] + LN_PRUNE
    h = 0.0
    d1 = 0.0
    d2 = 0.0
    a = 0.0
    h1 = 0.0
    a1 = 0.0
    h2 = 0.0
    exp = math.exp
    cos = math.cos
    sin = math.sin
    for q in range(n):
        ex = tt * sr[q] + mE[q]
        if ex > 700:
            return None
        if ex < -740 or ex + la[q] < low:
            continue
        e = exp(ex)
        ph = tt * si[q]
        er = e * cos(ph)
        ei = e * sin(ph)
        g_r = gr[q]
        g_i = gi[q]
        zr = er * g_r - ei * g_i
        zi = er * g_i + ei * g_r
        s_r = sr[q]
        s_i = si[q]
        yr = s_r * zr - s_i * zi
        yi = s_r * zi + s_i * zr
        m = e * ag[q]
        h += zr
        d1 += yr
        d2 += s_r * yr - s_i * yi
        a += m
        if lev[q] < L:
            h1 += zr
            a1 += m
            if lev[q] < L - 1:
                h2 += zr
    rtol = C['rtol']
    atol = C['atol']
    strip = cell['strip']

    def passes(hn: float, hp: float, an: float, st: float, level: int) -> float:
        # the test of the single parabola on level `level` against the one before
        err = abs(hn - hp)
        floor = 1e-15 * an + atol
        rel = err / max(abs(hn), 1e-300)
        nxt = max(rel * rel, 2 * _exp(-2 * PI * strip / st) if math.isfinite(strip) else 0.0)
        ok = err <= floor or (level >= 1 and err <= rtol * abs(hn) and nxt <= rtol) or (
            not cell['c'] > 0 and st <= 0.3 * strip and nxt <= rtol * 1e-2)
        return min(err, nxt * abs(hn) + floor) if ok else -1.0

    st = cell['step']
    c = st / PI
    H = h * c
    H1 = h1 * 2 * c
    A = a * c
    err = passes(H, H1, A, st, L - 1)
    if not err >= 0:
        return None
    if C['infPe'] and not passes(H1, h2 * 4 * c, a1 * 2 * c, 2 * st, L - 2) >= 0:
        return None
    cond = A / max(abs(H), 1e-300)
    if not math.isfinite(H) or not (cond <= CELL_COND or A <= CELL_NEGLIGIBLE * C['peak']):
        return None
    if err > 1e-6 * abs(H) + atol:
        return None
    return {'h': H, 'dh': d1 * c, 'd2': d2 * c, 'err': err, 'cond': cond}


def _invert_shared(path: LaplacePath, ws: _Workspace, C: Dict[str, Any], t: float) -> Optional[Dict[str, Any]]:
    """The response and its first two derivatives at t from the shared
    parabola of t's cell, building the cell when first asked for
    (``invertShared``); the zeros of :func:`_invert_parabola` where the
    saddle rule makes the response negligible, or None when the cell cannot
    serve t."""
    ax = C['ax']
    stats = C['stats']
    tt = t - ax['pr']['shift']
    if not tt > 0:
        stats['negligible'] += 1
        return _zero()
    sad = _saddle_at(ax, tt)
    if sad is None or sad['beyond'] or sad['w'] < -720:
        stats['negligible'] += 1
        return _zero(negligible=True)
    u = _cell_u(C, tt) + 0.5
    k: float = math.floor(u) if math.isfinite(u) else (u if u == u else NAN)
    cell = C['map'].get(k)
    if cell is None:
        cell = _build_cell(path, ws, C, k)
        C['map'][k] = cell
        stats['cells'] += 1
        if not cell['ok']:
            stats['failed'] += 1
    r = _cell_sample(C, cell, tt) if cell['ok'] and math.isfinite(k) else None
    if r is not None:
        stats['shared'] += 1
        r['cell'] = k
    else:
        stats['fallback'] += 1
    return r


def _talbot_sum(path: LaplacePath, ws: _Workspace, pr: Dict[str, Any], t: float, r: float,
                M: int) -> Tuple[float, float, float]:
    sh = 0.0
    sd = 0.0
    s2 = 0.0
    bad = False
    for k in range(M):
        if k == 0:
            sr = r
            si = 0.0
            sig = 0.0
        else:
            th = k * PI / M
            cot = math.cos(th) / math.sin(th)
            sr = r * th * cot
            si = r * th
            sig = th + (th * cot - 1) * cot
        F = _eval_block(path, ws, pr['blk'], complex(sr, si), pr['kind'])
        if F == 0:
            continue
        ex = t * sr - ws.E
        if ex < -740:
            continue
        if ex > 700:
            bad = True
            continue
        e = _cexp(complex(ex, t * si))
        ar = e.real * F.real - e.imag * F.imag
        ai = e.real * F.imag + e.imag * F.real
        tr = ar - ai * sig
        ti = ai + ar * sig
        w = 0.5 if k == 0 else 1.0
        yr = sr * tr - si * ti
        yi = sr * ti + si * tr
        sh += w * tr
        sd += w * yr
        s2 += w * (sr * yr - si * yi)
    c = r / M
    return (NAN, NAN, NAN) if bad else (c * sh, c * sd, c * s2)


def _invert_talbot(path: LaplacePath, ws: _Workspace, ax: Dict[str, Any], t: float,
                   opt: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    pr = ax['pr']
    M0 = (opt or {}).get('M') or M_DEFAULT
    tt = t - pr['shift']
    if not tt > 0:
        return {'h': 0.0, 'dh': 0.0, 'd2': 0.0, 'r': 0.0, 'M': 0, 'saddle': False}
    rdef = 2 * M0 / (5 * tt)
    sad = _saddle_at(ax, tt)
    r = rdef
    M = M0
    use_sad = False
    if sad is not None and sad['s'] > rdef:
        if sad['beyond'] or sad['w'] < -720:
            return {'h': 0.0, 'dh': 0.0, 'd2': 0.0, 'r': sad['s'], 'M': 0, 'saddle': True}
        use_sad = True
        r = sad['s']
        need = 2.2 * r * math.sqrt(sad['psi2']) if math.isfinite(sad['psi2']) and sad['psi2'] > 0 else 0.0
        M = min(TALBOT_M_MAX, max(M0, math.ceil(need + 0.6 * M0)))
    h, dh, d2 = _talbot_sum(path, ws, pr, tt, r, M)
    return {'h': h, 'dh': dh, 'd2': d2, 'r': r, 'M': M, 'saddle': use_sad}


def _de_hoog_terms(path: LaplacePath, ax: Optional[Dict[str, Any]] = None, t: float = 0.0) -> int:
    """De Hoog's M for this path (``deHoogTerms``): about 1.2 sqrt(Pe), 24 to
    160, and with the axis and a time also 1.7 t/sigma."""
    m = 24 if path.inf_pe else max(24, math.ceil(1.2 * math.sqrt(path.Pe)))
    if ax is not None:
        tt = t - ax['pr']['shift']
        sad = _saddle_at(ax, tt) if tt > 0 else None
        if sad is not None and not sad['beyond'] and sad['psi2'] > 0:
            m = max(m, math.ceil(1.7 * tt / math.sqrt(sad['psi2'])))
    return min(160, m)


def _invert_de_hoog(path: LaplacePath, ws: _Workspace, pr: Dict[str, Any], t: float,
                    opt: Optional[Dict[str, Any]] = None) -> float:
    tt = t - pr['shift']
    if not tt > 0:
        return 0.0
    opt = opt or {}
    M = opt.get('M') or 24
    tol = opt.get('tol') or 1e-12
    deriv = opt.get('deriv') or 0
    if deriv is True:
        deriv = 1
    T = (opt.get('Tfac') or 2) * tt
    gamma = -math.log(tol) / (2 * T)
    K = 2 * M
    a = [0j] * (K + 1)
    E0 = 0.0
    k_use = K
    for k in range(K + 1):
        F = _eval_block(path, ws, pr['blk'], complex(gamma, k * PI / T), pr['kind'])
        if k == 0:
            E0 = ws.E
        sc = _exp(E0 - ws.E)
        v = complex(F.real * sc, F.imag * sc)
        for _ in range(deriv):
            sr = gamma
            si = k * PI / T
            v = complex(sr * v.real - si * v.imag, sr * v.imag + si * v.real)
        for _ in range(-deriv if deriv < 0 else 0):
            v = _cdiv(v, complex(gamma, k * PI / T))
        a[k] = v
        if not (v.real != 0 or v.imag != 0) or not math.isfinite(v.real) or not math.isfinite(v.imag):
            k_use = k - 1
            break
    if k_use % 2 == 1:
        k_use -= 1
    if k_use < 2:
        return NAN
    Mu = k_use // 2
    a[0] = complex(a[0].real * 0.5, a[0].imag * 0.5)
    q = [0j] * k_use
    e = [0j] * (k_use + 1)
    d = [0j] * (k_use + 1)
    for k in range(k_use):
        q[k] = _cdiv(a[k + 1], a[k])
    d[0] = a[0]
    for r in range(1, Mu + 1):
        for k in range(k_use - 2 * r + 1):
            e[k] = q[k + 1] - q[k] + e[k + 1]
        d[2 * r - 1] = -q[0]
        d[2 * r] = -e[0]
        if r < Mu:
            for k in range(k_use - 2 * r):
                x = q[k + 1]
                y = e[k + 1]
                q[k] = _cdiv(complex(x.real * y.real - x.imag * y.imag, x.real * y.imag + x.imag * y.real), e[k])
    zr = math.cos(PI * tt / T)
    zi = math.sin(PI * tt / T)
    A2 = 0j
    A1 = d[0]
    B2 = 1 + 0j
    B1 = 1 + 0j
    for k in range(1, k_use + 1):
        c = complex(d[k].real * zr - d[k].imag * zi, d[k].real * zi + d[k].imag * zr)
        if k < k_use:
            An = A1 + complex(c.real * A2.real - c.imag * A2.imag, c.real * A2.imag + c.imag * A2.real)
            Bn = B1 + complex(c.real * B2.real - c.imag * B2.imag, c.real * B2.imag + c.imag * B2.real)
        else:
            d1 = d[k_use - 1] - d[k_use]
            hr = 0.5 * (1 + d1.real * zr - d1.imag * zi)
            hi = 0.5 * (d1.real * zi + d1.imag * zr)
            h2 = complex(hr * hr - hi * hi, 2 * hr * hi)
            u = _cdiv(c, h2)
            w = _csqrt(complex(1 + u.real, u.imag))
            Rr = -(hr * (1 - w.real) - hi * (-w.imag))
            Ri = -(hr * (-w.imag) + hi * (1 - w.real))
            An = A1 + complex(Rr * A2.real - Ri * A2.imag, Rr * A2.imag + Ri * A2.real)
            Bn = B1 + complex(Rr * B2.real - Ri * B2.imag, Rr * B2.imag + Ri * B2.real)
        A2 = A1
        A1 = An
        B2 = B1
        B1 = Bn
    res = _cdiv(A1, B1)
    return _exp(gamma * tt - E0) / T * res.real


# ---------------------------------------------------------------------------
# Unit responses on adaptive grids
# ---------------------------------------------------------------------------

RESP_PER_DECADE = 10
RESP_RTOL = 2e-8
RESP_ATOL = 1e-13
RESP_MAXPTS = 6000
T_CAP = 1e12


def _log_estimate(ax: Dict[str, Any], t: float) -> float:
    tt = t - ax['pr']['shift']
    if not tt > 0:
        return -INF
    sad = _saddle_at(ax, tt)
    if sad is None or sad['beyond'] or not math.isfinite(sad['w']):
        return -INF
    c = -0.5 * math.log(2 * PI * sad['psi2']) if math.isfinite(sad['psi2']) and sad['psi2'] > 0 else 0.0
    return sad['w'] + c


def _response_support(ax: Dict[str, Any], t_min: float, t_max: float) -> Optional[Dict[str, float]]:
    # under plug flow the grid is logarithmic in t - d, d the delay
    d = ax['pr']['shift']
    u_min = t_min - d
    u_max = t_max - d
    per = 16
    n = max(2, math.ceil(math.log10(u_max / u_min) * per) + 1)
    ts = [0.0] * n
    est = [0.0] * n
    wmax = -INF
    kmax = -1
    for k in range(n):
        ts[k] = d + u_min * (u_max / u_min) ** (k / (n - 1))
        est[k] = _log_estimate(ax, ts[k])
        if est[k] > wmax:
            wmax = est[k]
            kmax = k
    if not math.isfinite(wmax):
        return None
    k_lo = 0
    while k_lo < n and not est[k_lo] > wmax - 62:
        k_lo += 1
    k_hi = n - 1
    while k_hi > kmax and not est[k_hi] > wmax - 72:
        k_hi -= 1
    k_tail = n - 1
    while k_tail > kmax and not est[k_tail] > wmax - 20.7:
        k_tail -= 1
    return {
        'tLo': ts[max(0, k_lo - 1)], 'tHi': t_max if k_hi >= n - 1 else ts[min(n - 1, k_hi + 1)],
        'tPeak': ts[kmax], 'logPeak': wmax,
        'tTail': t_max if k_tail >= n - 1 else ts[min(n - 1, k_tail + 1)],
    }


def _sample(path: LaplacePath, ws: _Workspace, ax: Dict[str, Any], t: float, method: Optional[str],
            atol: float, hint: Optional[Dict[str, int]] = None,
            cells: Optional[Dict[str, Any]] = None) -> Tuple[float, float, float, float, float]:
    """One sample (h, h', h'', cond, err) by the chosen method; ``cells`` the
    axis's shared parabolas, for the default method."""
    if method == 'talbot':
        r = _invert_talbot(path, ws, ax, t)
        if math.isfinite(r['h']) and math.isfinite(r['dh']) and math.isfinite(r['d2']):
            return (r['h'], r['dh'], r['d2'], 1.0, 0.0)
    elif method == 'dehoog':
        mh = _de_hoog_terms(path, ax, t)
        v = (_invert_de_hoog(path, ws, ax['pr'], t, {'M': mh}), _invert_de_hoog(path, ws, ax['pr'], t, {'M': mh, 'deriv': 1}),
             _invert_de_hoog(path, ws, ax['pr'], t, {'M': mh, 'deriv': 2}), 1.0, 0.0)
        if math.isfinite(v[0]) and math.isfinite(v[1]) and math.isfinite(v[2]):
            return v
    # the default, and where the other two break down; a response whose
    # samples mostly fell back to de Hoog goes there first
    if hint is not None:
        hint['tries'] += 1
    # the shared parabola of t's cell, and t's own where that cannot serve
    if cells is not None:
        s = _invert_shared(path, ws, cells, t)
        if s is not None:
            return (s['h'], s['dh'], s['d2'], s['cond'] or 1.0, s['err'])
    direct = hint is not None and hint['tries'] > 16 and hint['fails'] > 0.75 * hint['tries']
    r = {'h': NAN, 'err': INF} if direct else _invert_parabola(path, ws, ax, t, {'atol': atol})
    if math.isfinite(r['h']) and not r['err'] > 1e-6 * abs(r['h']) + atol:
        return (r['h'], r['dh'], r['d2'], r['cond'] or 1.0, r['err'])
    if hint is not None:
        hint['fails'] += 1
    if cells is not None:
        cells['stats']['dehoog'] += 1
    # de Hoog's Bromwich line with twice the terms the spread asks for; the
    # parabola only when it has an error estimate below de Hoog's
    m1 = _de_hoog_terms(path, ax, t)
    m2 = min(2 * m1, 320)
    a_ = _invert_de_hoog(path, ws, ax['pr'], t, {'M': m1})
    b_ = _invert_de_hoog(path, ws, ax['pr'], t, {'M': m2})
    e_h = abs(a_ - b_)
    if math.isfinite(b_) and (not math.isfinite(r['h']) or not math.isfinite(r['err']) or e_h < r['err']):
        d1 = _invert_de_hoog(path, ws, ax['pr'], t, {'M': m2, 'deriv': 1})
        d2 = _invert_de_hoog(path, ws, ax['pr'], t, {'M': m2, 'deriv': 2})
        if math.isfinite(d1) and math.isfinite(d2):
            return (b_, d1, d2, 1.0, e_h + atol)
    if math.isfinite(r['h']):
        return (r['h'], r['dh'], r['d2'], r['cond'] or 1.0, r['err'])
    if direct:
        s2 = _invert_parabola(path, ws, ax, t, {'atol': atol})
        if math.isfinite(s2['h']):
            return (s2['h'], s2['dh'], s2['d2'], s2['cond'] or 1.0, s2['err'])
    return (0.0, 0.0, 0.0, INF, INF)


def _bateman(path: LaplacePath, ws: _Workspace, blk: _Block, t: float) -> Tuple[float, float, float]:
    """The block's e^(-Lambda t), entry (i, j), and its first two derivatives."""
    m = blk.m
    last = m - 1
    lam = blk.lam
    A = blk.A

    def L(p: int, q: int) -> float:
        return lam[p] if p == q else A[p * m + q]

    col = ws.col
    if not t > 0:
        for p in range(m):
            col[p] = 1.0 if p == 0 else 0.0
    else:
        dd = ws.dd
        dd.kind = 2
        dd.t = t
        for p in range(m):
            dd.z[p] = complex(lam[p], 0.0)
            dd.f[p] = complex(math.exp(-t * lam[p]), 0.0)
            for q in range(p):
                ws.L[p * m + q] = complex(A[p * m + q], 0.0)
        _tri_fun(path, ws, m, ws.L, ws.T, NEED_COLUMN)
        for p in range(m):
            col[p] = ws.T[p * m].real
    b1 = 0.0
    b2 = 0.0
    for k in range(m):
        b1 += L(last, k) * col[k]
        u = 0.0
        for l in range(k + 1):
            u += L(k, l) * col[l]
        b2 += L(last, k) * u
    return (col[last], -b1, b2)


def _sample_inventory(path: LaplacePath, ws: _Workspace, ax_c: Dict[str, Any], ax_k: Dict[str, Any], t: float,
                      method: Optional[str], atol: float, hint: Optional[Dict[str, int]] = None,
                      cells: Optional[Sequence[Dict[str, Any]]] = None) -> Tuple[float, float, float, float, float]:
    """One sample of an inventory response: e^(-Lambda t) - c while the path
    still holds at least half of that, and otherwise whichever of that and K
    inverted whole carries the smaller error estimate (see the application's
    ``sampleInventory``); ``cells`` the shared parabolas of the two axes."""
    b0, b1, b2 = _bateman(path, ws, ax_c['pr']['blk'], t)
    c0, c1, c2, cc, ce = _sample(path, ws, ax_c, t, method, atol, hint, cells[0] if cells else None)
    k0 = b0 - c0
    err_split = ce + EPS * (cc * abs(c0) + 2 * abs(b0))
    split = (k0, b1 - c1, b2 - c2, cc, err_split)
    if abs(k0) >= 0.5 * abs(b0):
        return split
    r = _sample(path, ws, ax_k, t, method, atol, None, cells[1] if cells else None)
    err_whole = r[4] + EPS * r[3] * abs(r[0])
    return r if err_whole < err_split else split


def _hermite5(ta: float, ya: float, da: float, ea: float, tb: float, yb: float, db: float, eb: float,
              t: float) -> float:
    d = tb - ta
    x = (t - ta) / d
    x2 = x * x
    x3 = x2 * x
    x4 = x3 * x
    x5 = x4 * x
    h0 = 1 - 10 * x3 + 15 * x4 - 6 * x5
    h1 = x - 6 * x3 + 8 * x4 - 3 * x5
    h2 = 0.5 * (x2 - 3 * x3 + 3 * x4 - x5)
    h4 = -4 * x3 + 7 * x4 - 3 * x5
    h5 = 0.5 * (x3 - 2 * x4 + x5)
    return h0 * ya + d * h1 * da + d * d * h2 * ea + (1 - h0) * yb + d * h4 * db + d * d * h5 * eb


def _compute_response(sampler: Callable[..., Tuple[float, float, float, float, float]],
                      start: Optional[Tuple[float, float, float]], t_a: float, t_b: float,
                      opt: Dict[str, Any]) -> Dict[str, Any]:
    method = opt.get('method') or 'parabola'
    rtol = opt.get('rtol') or RESP_RTOL
    atol_rel = RESP_ATOL if method == 'parabola' else 1e-9 if method == 'talbot' else 1e-8
    max_pts = opt.get('maxPts') or RESP_MAXPTS
    per = opt.get('perDecade') or RESP_PER_DECADE
    # logarithmic in t - d, d the plug-flow delay
    dl = opt.get('delay') or 0.0
    n0 = max(16, math.ceil(math.log10((t_b - dl) / (t_a - dl)) * per) + 1)
    T: List[float] = []
    H: List[float] = []
    D: List[float] = []
    D2: List[float] = []
    peak = 0.0
    max_cond = 1.0
    max_err = 0.0
    pe = opt.get('peakEstimate') or 0.0
    atol = 1e-3 * RESP_ATOL * pe if pe > 0 else 0.0
    hint = {'tries': 0, 'fails': 0}
    if start is not None:
        T.append(0.0)
        H.append(start[0])
        D.append(start[1])
        D2.append(start[2])
        peak = abs(start[0])
    for k in range(n0):
        t = dl + (t_a - dl) * ((t_b - dl) / (t_a - dl)) ** (k / (n0 - 1))
        h, dh, d2, c, e = sampler(t, atol, hint)
        if e > max_err:
            max_err = e
        T.append(t)
        H.append(h)
        D.append(dh)
        D2.append(d2)
        if abs(h) > peak:
            peak = abs(h)
        if c > max_cond:
            max_cond = c
    flag = [True] * (len(T) - 1)
    for _ in range(30):
        nT = [T[0]]
        nH = [H[0]]
        nD = [D[0]]
        nD2 = [D2[0]]
        nF: List[bool] = []
        inserted = False
        for k in range(len(T) - 1):
            if flag[k] and len(T) + len(nT) < 2 * max_pts and (
                    T[k] == dl or (T[k + 1] - dl) / (T[k] - dl) > 1 + 1e-9):
                tm = dl + 0.5 * (T[k + 1] - dl) if T[k] == dl else dl + math.sqrt((T[k] - dl) * (T[k + 1] - dl))
                h, dh, d2, c, e = sampler(tm, max(atol, 1e-3 * RESP_ATOL * peak), hint)
                if e > max_err:
                    max_err = e
                if abs(h) > peak:
                    peak = abs(h)
                if c > max_cond:
                    max_cond = c
                p = _hermite5(T[k], H[k], D[k], D2[k], T[k + 1], H[k + 1], D[k + 1], D2[k + 1], tm)
                # where de Hoog made most samples, to what de Hoog can deliver
                dh0 = hint['fails'] > 0.5 * hint['tries']
                ok = abs(h - p) <= (max(rtol, 1e-7) if dh0 else rtol) * abs(h) + (
                    max(atol_rel, 1e-10) if dh0 else atol_rel) * peak
                nT.append(tm)
                nH.append(h)
                nD.append(dh)
                nD2.append(d2)
                nF.append(not ok)
                nF.append(not ok)
                if not ok:
                    inserted = True
            else:
                nF.append(False)
            nT.append(T[k + 1])
            nH.append(H[k + 1])
            nD.append(D[k + 1])
            nD2.append(D2[k + 1])
        T, H, D, D2, flag = nT, nH, nD, nD2, nF
        if not inserted or len(T) >= max_pts:
            break
    n = len(T)
    integral = 0.0
    t_peak = T[0]
    pk = -INF
    for k in range(n):
        if H[k] > pk:
            pk = H[k]
            t_peak = T[k]
    for k in range(n - 1):
        d = T[k + 1] - T[k]
        integral += d * (0.5 * (H[k] + H[k + 1]) + d * (D[k] - D[k + 1]) / 10 + d * d * (D2[k] + D2[k + 1]) / 120)
    return {'t': T, 'h': H, 'dh': D, 'd2h': D2, 'peak': max(pk, 0.0), 'tPeak': t_peak, 'integral': integral,
            'maxCond': max_cond, 'maxErr': max_err / max(pk, 1e-300)}


def _pair_of(path: LaplacePath, i: int, j: int, kind: Any) -> Optional[Dict[str, Any]]:
    blk = _block_of(path, i, j)
    if blk is None:
        return None
    k = _kind_of(kind)
    return {'blk': blk, 'kind': k, 'shift': path.tw * blk.Rmin if k != INVENTORY and path.inf_pe else 0.0}


def _axis_of(path: LaplacePath, pr: Dict[str, Any]) -> Dict[str, Any]:
    key = (pr['blk'].i, pr['blk'].j, pr['kind'])
    ax = path.axes.get(key)
    if ax is None:
        t_lo = pr['shift'] * (1 + 1e-9) if pr['shift'] > 0 else path.tw * 1e-6
        ax = _real_axis(path, path.ws, pr, t_lo, T_CAP)
        ax['tLo'] = t_lo
        path.axes[key] = ax
    return ax


def _inventory_axes(path: LaplacePath, i: int, j: int) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    return (_axis_of(path, _pair_of(path, i, j, DECAYED)), _axis_of(path, _pair_of(path, i, j, INVENTORY)))


def response_at(path: LaplacePath, i: int, j: int, t: float, kind: Any = 'release',
                method: Optional[str] = None, **opt: Any) -> Dict[str, Any]:
    """The response of i to a unit pulse of j at t = 0 -- the release rate,
    or with ``kind='inventory'`` what the path holds -- and its first two
    derivatives, inverted at t directly: on a parabola of its own, and where
    that one's error estimate does not pass, by de Hoog's method at twice its
    terms (as a tabulated response's samples, without the shared parabolas)."""
    pr = _pair_of(path, i, j, kind)
    if pr is None:
        return {'h': 0.0, 'dh': 0.0, 'd2': 0.0}
    ws = path.ws
    if pr['kind'] == INVENTORY:
        if not t > 0:
            h, dh, d2 = _bateman(path, ws, pr['blk'], 0.0)
            return {'h': h, 'dh': dh, 'd2': d2}
        ax_c, ax_k = _inventory_axes(path, i, j)
        h, dh, d2, cond, err = _sample_inventory(path, ws, ax_c, ax_k, t, method, 0.0)
        return {'h': h, 'dh': dh, 'd2': d2, 'cond': cond, 'err': err}
    if method == 'dehoog':
        return {'h': _invert_de_hoog(path, ws, pr, t, opt),
                'dh': _invert_de_hoog(path, ws, pr, t, {**opt, 'deriv': 1}),
                'd2': _invert_de_hoog(path, ws, pr, t, {**opt, 'deriv': 2})}
    ax = _axis_of(path, pr)
    if method == 'talbot':
        return _invert_talbot(path, ws, ax, t, opt)
    h, dh, d2, cond, err = _sample(path, ws, ax, t, 'parabola', opt.get('atol') or 0.0)
    return {'h': h, 'dh': dh, 'd2': d2, 'cond': cond, 'err': err}


def _add_early_mass(path: LaplacePath, pr: Dict[str, Any], resp: Dict[str, Any]) -> None:
    """Under plug flow, what arrives before a response's first time, kept as a
    point mass ``m0`` there and added to its integral (``addEarlyMass``)."""
    resp['m0'] = 0.0
    if not path.inf_pe or pr['kind'] == INVENTORY or len(resp['t']) < 2:
        return
    S = _invert_de_hoog(path, path.ws, pr, resp['t'][0], {'M': _de_hoog_terms(path), 'deriv': -1})
    if S > 0 and math.isfinite(S):
        resp['m0'] = S
        resp['integral'] += S


def _mass_balance(path: LaplacePath, ax: Dict[str, Any], resp: Dict[str, Any], tol: float) -> Dict[str, Any]:
    """A release response's integral against what leaves the path by its last
    time (``massBalance``): ``{ok, checked, expected, rel}``."""
    T0 = resp['T0']
    if not abs(T0) > 1e-30:
        return {'ok': True, 'checked': False, 'expected': T0, 'rel': 0.0}
    expected = T0
    n = len(resp['t'])
    if n:
        tl = resp['t'][n - 1]
        tt = tl - ax['pr']['shift']
        sad = _saddle_at(ax, tt) if tt > 0 else None
        rest = _exp(sad['w']) if sad is not None and not sad['beyond'] and sad['s'] <= 0 else INF
        if not rest <= 1e-10 * abs(T0):
            S = _invert_de_hoog(path, path.ws, ax['pr'], tl, {'M': _de_hoog_terms(path), 'deriv': -1})
            if math.isfinite(S):
                expected = S
    rel = abs(resp['integral'] - expected) / max(abs(T0), 1e-10)
    return {'ok': rel <= tol, 'checked': True, 'expected': expected, 'rel': rel}


def unit_response(path: LaplacePath, i: int, j: int, kind: Any = 'release', t_max: Optional[float] = None,
                  method: Optional[str] = None, rtol: Optional[float] = None,
                  per_decade: Optional[int] = None, max_pts: Optional[int] = None,
                  shared: bool = True) -> Dict[str, Any]:
    """One unit response, tabulated on an adaptive grid over [0, t_max]:
    ``{i, j, kind, t, h, dh, d2h, peak, tPeak, integral, T0}``, and for a
    release ``m0``, ``expected``, ``balanced`` and ``rel``: its integral held
    to what leaves the path by its last time, worked out again from far
    earlier on a finer grid when it misses (``unitResponse``). The default
    inversion samples nearby times on shared parabolas, and ``shared`` in the
    result counts how the samples were taken; ``shared=False`` gives every
    sample a parabola of its own (the count is then None)."""
    pr = _pair_of(path, i, j, kind)
    kname = KINDS[_kind_of(kind)]

    def empty() -> Dict[str, Any]:
        return {'t': [], 'h': [], 'dh': [], 'd2h': [], 'peak': 0.0, 'tPeak': NAN, 'integral': 0.0, 'maxCond': 1.0,
                'maxErr': 0.0}

    if pr is None:
        return {'i': i, 'j': j, 'kind': kname, **empty(), 'T0': 0.0}
    ws = path.ws
    tm = min(T_CAP if t_max is None else t_max, T_CAP)
    o = {'method': method, 'perDecade': per_decade, 'rtol': rtol, 'maxPts': max_pts}
    T0 = transfer(path, 0.0, 0.0, i, j).real
    if not math.isfinite(T0):
        T0 = transfer(path, 1e-300, 0.0, i, j).real
    # the shared parabolas, a set per axis, held to the absolute floor of the
    # response's peak estimate (one that grew with the peak found so far would
    # make a cell depend on the times asked for before it)
    share = (method or 'parabola') == 'parabola' and shared is not False

    def cells_of(axis: Dict[str, Any], peak: float) -> Dict[str, Any]:
        return _make_cells(path, axis, {'atol': 1e-3 * RESP_ATOL * peak if peak > 0 else 0.0, 'peak': peak})

    if pr['kind'] == INVENTORY:
        ax_c, ax_k = _inventory_axes(path, i, j)
        cells_ck = [cells_of(ax_c, 1.0), cells_of(ax_k, 1.0)] if share else None

        def sampler_k(t: float, atol: float, hint: Optional[Dict[str, int]] = None) -> Tuple[float, float, float,
                                                                                            float, float]:
            return _sample_inventory(path, ws, ax_c, ax_k, t, method, atol, hint, cells_ck)

        start = _bateman(path, ws, pr['blk'], 0.0)
        sup = _response_support(ax_k, ax_k['tLo'], T_CAP)
        t_a = min(sup['tLo'] if sup else ax_k['tLo'], ax_k['tLo'], tm / 2)
        t_b = min(max(sup['tHi'], 2 * t_a), tm) if sup else tm
        resp = _compute_response(sampler_k, start, t_a, t_b, {**o, 'peakEstimate': 1.0})
        return {'i': i, 'j': j, 'kind': kname, **resp, 'T0': T0, 'shared': _cell_counts(cells_ck)}
    ax = _axis_of(path, pr)
    sup = _response_support(ax, ax['tLo'], T_CAP)
    t_a = sup['tLo'] if sup else NAN
    t_b = min(sup['tHi'], tm) if sup else NAN
    peak_estimate = _exp(sup['logPeak']) if sup else 0.0
    cells = cells_of(ax, peak_estimate) if share else None

    def sampler(t: float, atol: float, hint: Optional[Dict[str, int]] = None) -> Tuple[float, float, float, float,
                                                                                     float]:
        return _sample(path, ws, ax, t, method, atol, hint, cells)

    ropt = {**o, 'peakEstimate': peak_estimate, 'delay': pr['shift']}
    resp = _compute_response(sampler, None, t_a, t_b, ropt) if sup and t_b > t_a * (1 + 1e-9) else empty()
    _add_early_mass(path, pr, resp)
    resp['T0'] = T0
    # a check for failures, not for the last digits
    tol = max(1e-5, 50 * (rtol or RESP_RTOL))
    bal = _mass_balance(path, ax, resp, tol)
    if not bal['ok']:
        t_a2 = max(ax['tLo'], (sup['tLo'] if sup else ax['tLo']) / 1e3)
        t_b2 = t_b if sup else min(T_CAP, tm)
        if t_b2 > t_a2 * (1 + 1e-9):
            r2 = _compute_response(sampler, None, t_a2, t_b2, {**ropt, 'perDecade': 2 * (per_decade or RESP_PER_DECADE),
                                                              'maxPts': 2 * (max_pts or RESP_MAXPTS)})
            _add_early_mass(path, pr, r2)
            r2['T0'] = T0
            b2 = _mass_balance(path, ax, r2, tol)
            if b2['rel'] < bal['rel']:
                resp = r2
                bal = b2
    return {'i': i, 'j': j, 'kind': kname, **resp, 'T0': T0, 'expected': bal['expected'], 'balanced': bal['ok'],
            'rel': bal['rel'], 'checked': bal['checked'], 'shared': _cell_counts([cells] if cells is not None else None)}


def _cell_counts(sets: Optional[Sequence[Dict[str, Any]]]) -> Optional[Dict[str, int]]:
    """How the samples of a response's axes were taken, summed; None without
    shared parabolas (``cellCounts``)."""
    if not sets:
        return None
    out = {'shared': 0, 'fallback': 0, 'negligible': 0, 'cells': 0, 'failed': 0, 'dehoog': 0}
    for C in sets:
        for key in out:
            out[key] += C['stats'][key]
    return out


def unit_responses(path: LaplacePath, kinds: Sequence[str] = KINDS, sources: Optional[Sequence[int]] = None,
                   **opt: Any) -> Dict[str, List[Optional[Dict[str, Any]]]]:
    """Every unit response of the path: ``{'release': [...], 'inventory':
    [...]}``, each indexed i*n + j (None where j never becomes i)."""
    n = path.n
    out: Dict[str, List[Optional[Dict[str, Any]]]] = {'release': [None] * (n * n), 'inventory': [None] * (n * n)}
    srcs = range(n) if sources is None else sources
    for kind in kinds:
        for j in srcs:
            for i in range(n):
                if not path.reach[j][i]:
                    continue
                out[kind][i * n + j] = unit_response(path, i, j, kind=kind, **opt)
    return out


# ---------------------------------------------------------------------------
# Inflow series and the convolution
# ---------------------------------------------------------------------------

def inflow_series(points: Sequence[Sequence[float]], name: str = 'Inflow') -> Dict[str, Any]:
    """An inflow history from [t, rate] points: piecewise linear, zero before
    the first and after the last; a repeated time is a step."""
    t: List[float] = []
    v: List[float] = []
    for p in points or []:
        a = _num(p[0])
        b = _num(p[1])
        if not math.isfinite(a) or not math.isfinite(b):
            raise LaplacePathError(f'{name}: every point needs a finite time and rate.')
        if t and a < t[-1]:
            raise LaplacePathError(f'{name}: the times must not decrease ({_said(a)} after {_said(t[-1])}).')
        if t and a == t[-1] and b == v[-1]:
            continue
        t.append(a)
        v.append(b)
    if len(t) < 2:
        raise LaplacePathError(f'{name}: at least two points are needed.')
    first = -1
    last = -1
    for k in range(len(t)):
        nz = v[k] != 0 or (k + 1 < len(t) and v[k + 1] != 0 and t[k + 1] > t[k]) or (
            k > 0 and v[k - 1] != 0 and t[k] > t[k - 1])
        if nz:
            if first < 0:
                first = k
            last = k
    mass = 0.0
    for k in range(len(t) - 1):
        mass += 0.5 * (t[k + 1] - t[k]) * (v[k] + v[k + 1])
    return {'t': t, 'v': v, 'tFirst': NAN if first < 0 else t[first], 'tLast': NAN if last < 0 else t[last],
            'mass': mass, 'empty': first < 0}


GL_X1 = 0.3399810435848563
GL_X2 = 0.8611363115940526
GL_W1 = 0.6521451548625461
GL_W2 = 0.3478548451374538
_GL = ((-GL_X1, GL_W1), (GL_X1, GL_W1), (-GL_X2, GL_W2), (GL_X2, GL_W2))


def _series_at(ser: Dict[str, Any], x: float) -> float:
    """The inflow at time x: linear between its points, zero outside them."""
    st = ser['t']
    n = len(st)
    if not n or x < st[0] or x > st[n - 1]:
        return 0.0
    lo = 0
    hi = n - 1
    while hi - lo > 1:
        c = (lo + hi) >> 1
        if st[c] <= x:
            lo = c
        else:
            hi = c
    d = st[hi] - st[lo]
    return ser['v'][lo] + (ser['v'][hi] - ser['v'][lo]) * (x - st[lo]) / d if d > 0 else ser['v'][hi]


def convolve(resp: Dict[str, Any], ser: Dict[str, Any], t: float) -> float:
    """(h * in)(t): the integral over u of h(u) in(t - u), exactly, and the
    point mass before the first time (``m0``, under plug flow)."""
    rt = resp['t']
    nr = len(rt)
    st = ser['t']
    sv = ser['v']
    ns = len(st)
    if nr < 2 or ser['empty']:
        return 0.0
    m0 = resp.get('m0') or 0.0
    lump = m0 * _series_at(ser, t - rt[0]) if m0 > 0 else 0.0
    u_lo = max(rt[0], t - st[ns - 1])
    u_hi = min(rt[nr - 1], t - st[0], t)
    if not u_hi > u_lo:
        return lump
    a = 0
    b = nr - 1
    while b - a > 1:
        c = (a + b) >> 1
        if rt[c] <= u_lo:
            a = c
        else:
            b = c
    k = a
    x0 = t - u_lo
    lo = 0
    hi = ns - 1
    while hi - lo > 1:
        c = (lo + hi) >> 1
        if st[c] < x0:
            lo = c
        else:
            hi = c
    m = lo
    rh = resp['h']
    rd = resp['dh']
    r2 = resp['d2h']
    total = 0.0
    u = u_lo
    while u < u_hi:
        while k + 1 < nr - 1 and rt[k + 1] <= u:
            k += 1
        while m > 0 and t - st[m] <= u:
            m -= 1
        nxt = u_hi
        if u < rt[k + 1] < nxt:
            nxt = rt[k + 1]
        um = t - st[m]
        if u < um < nxt:
            nxt = um
        if nxt <= u:
            break
        tm0 = st[m]
        tm1 = st[m + 1]
        dseg = tm1 - tm0
        if dseg > 0:
            vm0 = sv[m]
            slope = (sv[m + 1] - vm0) / dseg
            c = 0.5 * (u + nxt)
            hw = 0.5 * (nxt - u)
            q = 0.0
            ta = rt[k]
            tb = rt[k + 1]
            for x, w in _GL:
                uu = c + x * hw
                q += w * _hermite5(ta, rh[k], rd[k], r2[k], tb, rh[k + 1], rd[k + 1], r2[k + 1], uu) * (
                    vm0 + slope * (t - uu - tm0))
            total += hw * q
        u = nxt
    return total + lump


def _sum_over(path: LaplacePath, table: List[Optional[Dict[str, Any]]], inflows: Sequence[Optional[Dict[str, Any]]],
              t: float) -> List[float]:
    n = path.n
    out = [0.0] * n
    for i in range(n):
        s = 0.0
        for j in range(n):
            r = table[i * n + j]
            if r is not None and inflows[j] is not None:
                s += convolve(r, inflows[j], t)
        out[i] = s
    return out


def release_at(path: LaplacePath, responses: Dict[str, List[Optional[Dict[str, Any]]]],
               inflows: Sequence[Optional[Dict[str, Any]]], t: float) -> List[float]:
    """The release of every nuclide at t, from the release responses and one
    inflow series per nuclide (None for none)."""
    return _sum_over(path, responses['release'], inflows, t)


def inventory_at(path: LaplacePath, responses: Dict[str, List[Optional[Dict[str, Any]]]],
                 inflows: Sequence[Optional[Dict[str, Any]]], t: float) -> List[float]:
    """What the path holds of every nuclide at t."""
    return _sum_over(path, responses['inventory'], inflows, t)
