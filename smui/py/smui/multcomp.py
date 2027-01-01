"""Every pair of many levels at once: the distributions, the letters, the ranks.

300 levels make 44,850 pairs. scipy's and statsmodels' functions take one pair,
or one integral, at a time, and that is minutes in the browser. What is here
takes all of them together, and gives the same numbers (test_multcomp.py
compares them):

    Studentized(range_tail(k))         the studentized range of k means: Tukey,
                                       Games-Howell, Steel-Dwass
    Studentized(control_tail(n, n0))   the largest |t| of comparisons with one
                                       level: Dunnett, Steel
    Studentized(mean_tail(n))          the largest |t| of comparisons with the
                                       mean of all: Analysis of Means
    best(m)                            the largest t of m, correlations 1/2:
                                       Hsu's comparisons with the best
    letters(near)                      connecting letters
    PairRanks(y, code, k)              every two levels ranked together
    hodges_lehmann(...)                the shift between every two levels
    rate_test(...), rate_interval(...) two Poisson rates

Each statistic is W/s: W is the largest of several normal variables, and s² a
chi-square over its degrees of freedom, apart from W. Given one normal variable
that they share, the levels are independent, so P(W > w) is an integral in one
dimension: exact, and cheap. (scipy's dunnett, multivariate_normal and
multivariate_t simulate theirs, in as many dimensions as there are levels.)
"""
import math

import numpy as np
from scipy import special, stats
from scipy.interpolate import RectBivariateSpline, make_interp_spline
from scipy.optimize import brentq

BLOCK = 1 << 20        # numbers worked on at a time
FEW = 30_000           # hodges_lehmann makes every difference of a pair with up to this many, and some of more
HELD = 1 << 22         # ... and no more than this at a time


# ---- the distributions --------------------------------------------------------

def _hazard(P, F):
    """log(-log F) of a distribution function F = 1 - P, from whichever of the
    two is small. For the largest of k variables -log F is nearly k times the
    tail of one: this is as smooth, and interpolates as well, for thousands as
    for two."""
    return np.log(np.where(F < 0.5, -np.log(np.maximum(F, 1e-300)), -np.log1p(-np.clip(P, 1e-300, 0.6))))


class Studentized:
    """W/s, given tail(w) = (P(W > w), P(W <= w)) for an array of w >= 0.

    With x = log q and t = log s, P(W/s > q) is the integral over t of
    P(W > e^(x + t)) times the density of t: two smooth functions on one grid
    of logarithms, and the trapezoid rule gives it to some eleven digits,
    those of a tail of 1e-17 as well (one of 1e-40 is only known to be tiny)."""

    STEP = 0.02
    TOP = 3.0          # log w; beyond e^3, 20 standard errors, there is no more than 1e-44

    def __init__(self, tail):
        at0 = tail(np.zeros(1))[1][0]
        for low in (-0.5, -1, -2, -3, -4, -6, -8, -12, -16, -24, -32, -40):       # below e^low P(W <= w) is what it is at 0
            if abs(tail(np.exp(np.array([float(low)])))[1][0] - at0) < 1e-14:
                break
        x = np.linspace(low, self.TOP, int(round((self.TOP - low) / self.STEP)) + 1)
        self.low = low
        self._known = make_interp_spline(x, _hazard(*tail(np.exp(x))), k=5)

    def known(self, x):
        """log(-log P(W <= e^x)): the variance known."""
        return self._known(np.clip(x, self.low, self.TOP))

    def _grid(self, x0, n, df):
        """log(-log P(W/s <= e^x)) at x = x0 + STEP (0, 1, ... n - 1)."""
        x = x0 + self.STEP * np.arange(n)
        if not np.isfinite(df):
            return self.known(x)
        h = min(self.STEP, 0.7 / math.sqrt(2 * df))
        r = 42 / df                   # the density of t has fallen by e^-42 at both ends
        t = h * np.arange(-math.ceil((r + math.sqrt(r)) / h), math.ceil(min(math.sqrt(r), 2.5) / h) + 1)
        f = np.exp(df * (t - np.expm1(2 * t) / 2))
        f /= f.sum()
        if h < self.STEP:
            z = -np.exp(self.known(x[:, None] + t))
            return _hazard(-np.expm1(z) @ f, np.exp(z) @ f)
        z = -np.exp(self.known(x0 + t[0] + h * np.arange(n + len(t) - 1)))
        return _hazard(np.correlate(-np.expm1(z), f, 'valid'), np.correlate(np.exp(z), f, 'valid'))

    def _logs(self, q):
        return np.log(np.clip(np.asarray(q, float), math.exp(self.low - 3), 1e100))

    def _spline(self, x, df):
        """log(-log P(W/s <= e^x)) as a function over the logs x, from a grid that
        goes on beyond them: a spline is least exact at its ends."""
        a, n = self._span(x)
        return make_interp_spline(a + self.STEP * np.arange(n), self._grid(a, n, df), k=5)

    def _span(self, x):
        a, b = float(np.min(x)) - 10 * self.STEP, float(np.max(x)) + 10 * self.STEP
        return a, math.ceil((b - a) / self.STEP) + 1

    def sf(self, q, df=np.inf):
        """P(W/s > q) for an array of q >= 0, on df degrees of freedom."""
        x = self._logs(q)
        if not np.isfinite(df):
            return -np.expm1(-np.exp(self.known(x)))
        return -np.expm1(-np.exp(self._spline(x, df)(x)))

    def isf(self, p, df=np.inf):
        """The q with P(W/s > q) = p."""
        want, a = math.log(-math.log1p(-p)), 0.0
        while self._grid(a, 1, df)[0] < want:
            a -= 1
        while self._grid(a + 1, 1, df)[0] > want:
            a += 1
        f = self._spline([a, a + 1], df)
        return math.exp(brentq(lambda x: float(f(x)) - want, a, a + 1, xtol=1e-14))

    def sf_each(self, q, df):
        """P(W/s > q) with degrees of freedom of each q's own: smooth in log df,
        and interpolated there as well."""
        x, v = self._logs(q), np.log(df)
        at = self._nodes(v)
        a, n = self._span(x)
        g = np.array([self._grid(a, n, math.exp(u)) for u in at])
        return -np.expm1(-np.exp(RectBivariateSpline(at, a + self.STEP * np.arange(n), g, kx=5, ky=5, s=0).ev(v, x)))

    def isf_each(self, p, df):
        """The quantiles of the tail p for an array of degrees of freedom."""
        v = np.log(df)
        at = self._nodes(v)
        return np.exp(make_interp_spline(at, [math.log(self.isf(p, math.exp(u))) for u in at], k=5)(v))

    @staticmethod
    def _nodes(v):
        lo, hi = float(np.min(v)) - 0.6, float(np.max(v)) + 0.6
        return np.linspace(lo, hi, math.ceil((hi - lo) / 0.1) + 1)


def _blocks(tail):
    """tail(w) for a long w, some at a time."""
    def whole(w):
        return np.concatenate([tail(w[i:i + 256]) for i in range(0, len(w), 256)], axis=1)
    return whole


def range_tail(k):
    """P(the range of k standard normal variables > w), and <= w."""
    @_blocks
    def tail(w):
        h = 0.05
        z = np.arange(-9.0, max(9.0, w.max() / 2 + 8) + h, h)          # the largest of them
        lz = special.log_ndtr(z)
        f = k * h / math.sqrt(2 * math.pi) * np.exp(-0.5 * z * z + (k - 1) * lz)
        with np.errstate(divide='ignore'):
            inside = (k - 1) * np.log1p(-np.exp(np.minimum(special.log_ndtr(z - w[:, None]) - lz, 0.0)))
        return -np.expm1(inside) @ f, np.exp(inside) @ f
    return tail


def control_tail(n, n0):
    """P(the largest |Z| > w), and <= w, for the comparisons of means of n
    values (an array) with one of n0: given the control's mean they are
    independent."""
    v, m = np.unique(np.asarray(n, float), return_counts=True)
    a, b = np.sqrt(v / (v + n0)), np.sqrt(n0 / (v + n0))
    h = min(0.05, max(0.0005 + 0.0002 * len(v), 0.18 * math.sqrt(n0 / v[-1])))      # finer for a small control: the steps in u are b/a wide

    @_blocks
    def tail(w):
        u = np.arange(0.0, max(9.0, a[-1] * w.max() + 9) + h, h)
        f = 2 * h / math.sqrt(2 * math.pi) * np.exp(-0.5 * u * u)
        f[0] /= 2
        inside = np.zeros((len(w), len(u)))
        with np.errstate(divide='ignore'):
            for ai, bi, mi in zip(a, b, m):
                out = special.ndtr((ai * u - w[:, None]) / bi) + special.ndtr(-(ai * u + w[:, None]) / bi)
                inside += mi * np.log1p(-np.minimum(out, 1.0))
        return -np.expm1(inside) @ f, np.exp(inside) @ f
    return tail


def mean_tail(n):
    """P(the largest |Z| > w), and <= w, for the means of n values (an array,
    more than some ten) less the mean of all. Their weighted sum is zero;
    without that they would be independent, and the density at zero of a sum of
    variables cut off at -w and w is an integral of their characteristic
    functions."""
    v, m = np.unique(np.asarray(n, float), return_counts=True)
    share = v / np.sum(v * m)

    def product(w, u):
        """The product of E exp(ibZ) over |Z| < a, by the Faddeeva function, which
        neither overflows nor cancels: the log of its size, and its sign."""
        size, sign = np.zeros((len(w), len(u))), np.ones((len(w), len(u)))
        with np.errstate(divide='ignore'):
            for q, mi in zip(share, m):
                b, a = u * math.sqrt(q), w[:, None] * math.sqrt(1 - q)
                g = np.exp(-0.5 * b * b) - np.exp(-0.5 * a * a) * (np.exp(1j * a * b) * special.wofz((b + 1j * a) / math.sqrt(2))).real
                size += mi * np.log(np.abs(g))
                sign *= np.sign(g) ** mi
        return size, sign

    top = 12.0                                                        # where nothing is left of it: far out if a few levels have nearly all the rows
    while top < 3000 and product(np.array([1.0, 2.0, 4.0]), top * np.linspace(1, 1.5, 100))[0].max() > -30:
        top *= 1.5
    u = np.arange(0.0, top, 0.25)
    f = np.full(len(u), 2 * 0.25 / math.sqrt(2 * math.pi))
    f[0] /= 2

    @_blocks
    def tail(w):
        size, sign = product(w, u)
        F = np.clip((sign * np.exp(size)) @ f, 0.0, 1.0)
        # far out the sum of the single tails is exact: two at once are as rare as its square
        each = 2 * m.sum() * special.ndtr(-w)
        return np.where(each < 1e-7, each, 1 - F), F
    tail.reach = top
    return tail


def best(m):
    """The largest of m t variables with correlations 1/2: a function (t, df)
    that gives P(the largest > t), t an array of numbers of either sign, and
    one (p, df) that gives the quantile of the upper tail p < 1/2."""
    def side(s):
        @_blocks
        def tail(w):
            h = 0.05
            u = np.arange(-9.0, max(9.0, w.max() / math.sqrt(2) + 9) + h, h)
            f = h / math.sqrt(2 * math.pi) * np.exp(-0.5 * u * u)
            inside = m * special.log_ndtr(s * w[:, None] * math.sqrt(2) - u)
            return -np.expm1(inside) @ f, np.exp(inside) @ f
        return Studentized(tail)
    up = side(1)

    def sf(t, df=np.inf):
        t = np.asarray(t, float)
        out = up.sf(np.maximum(t, 0), df)
        if np.any(t < 0):
            out[t < 0] = side(-1).sf(-t[t < 0], df)
        return out
    return sf, up.isf


# ---- connecting letters ---------------------------------------------------------

def letters(near, most=200):
    """The sets of levels that share a letter: every largest set in which no two
    levels differ. near[a][b] is true where the levels a and b do not differ.
    The sets come in the order of their first levels, the longest first, each as
    a list of levels; None when there are more than `most`.

    The levels are taken one by one. With a new one, each set that it is near to
    as a whole grows by it, and of the others the part that it is near to is a
    set of its own, if no other holds it. These are the sets of the insert and
    absorb algorithm (Piepho 2004), whose own steps grow with the number of
    pairs that differ. Their number never falls, so it can stop at `most`."""
    near = np.asarray(near, bool)
    k = len(near)
    of = [int.from_bytes(row.tobytes(), 'little') for row in np.packbits(near, axis=1, bitorder='little')]
    sets = []
    for v in range(k):
        mine = of[v]
        whole, parts = [], set()
        for s in sets:
            part = s & mine
            if part != s:
                whole.append(s)
            parts.add(part)
        kept = []
        for p in sorted(parts or {0}, key=int.bit_count, reverse=True):
            if not any(p & q == p for q in kept):
                kept.append(p)
        sets = whole + [p | 1 << v for p in kept]
        if len(sets) > most:
            return None
    out = [[v for v in range(k) if s >> v & 1] for s in sets]
    return sorted(out, key=lambda s: (s[0], -len(s), [-v for v in s]))


# ---- ranks ------------------------------------------------------------------------

class PairRanks:
    """Every two levels ranked together, ties at their mean rank; or every level
    with the one numbered `control`, then the only column of the tables here.

    wins[a, b] is the number of pairs of a value of a and one of b in which a's
    is the greater, a tie as a half (the Mann-Whitney U): the sum over a's rows
    of how many of b's values lie below. With spread, off[a, b] is the sum of
    squares of those numbers about their mean. The sum of t³ - t over the values
    that a and b have t times is ties[a] + ties[b] + 3 tied[a, b]."""

    def __init__(self, y, code, k, spread=False, control=None):
        values, at = np.unique(y, return_inverse=True)
        order = np.argsort(code, kind='stable')
        at, code = at[order], code[order]
        self.n = n = np.bincount(code, minlength=k).astype(float)
        self.control = control
        starts = (np.cumsum(n) - n).astype(int)
        M = len(values)
        columns = [(a, min(k, a + max(1, BLOCK // len(y)))) for a in range(0, k, max(1, BLOCK // len(y)))] if control is None else [(control, control + 1)]
        shape = (k, k if control is None else 1)
        self.wins = np.empty(shape)
        self.off = np.empty(shape) if spread else None
        self.ties, self.tied = np.zeros(k), None
        if M < len(y):
            pair, back, c = np.unique(code.astype(np.int64) * M + at, return_inverse=True, return_counts=True)
            own = c[back].astype(float)                     # how often a row's value is in its own level
            self.ties = np.bincount(pair // M, weights=c.astype(float) ** 3 - c, minlength=k)
            self.tied = np.empty(shape)
        for a, b in columns:
            to = slice(a, b) if control is None else slice(0, 1)
            some = (code >= a) & (code < b)
            count = np.bincount(at[some] * (b - a) + code[some] - a, minlength=M * (b - a)).reshape(M, b - a).astype(float)
            below = (np.cumsum(count, axis=0) - 0.5 * count)[at]       # a row for each row, a column for each level of this block
            if self.tied is not None:
                count = count[at]
                self.tied[:, to] = np.add.reduceat(count * (count + own[:, None]), starts, axis=0)
            if spread:
                # counted from each level's first row: no spread at all is a zero
                first = below[starts]
                below -= first[code]
                total = np.add.reduceat(below, starts, axis=0)
                self.off[:, to] = np.add.reduceat(below * below, starts, axis=0) - total ** 2 / n[:, None]
                self.wins[:, to] = total + first * n[:, None]
            else:
                self.wins[:, to] = np.add.reduceat(below, starts, axis=0)

    def wilcoxon(self, i, j, continuity):
        """For the pairs i, j: the difference of the mean ranks, its standard
        error and the normal score Z of the rank sum of i."""
        at = (i, j) if self.control is None else (i, 0)
        a, b, u = self.n[i], self.n[j], self.wins[at]
        N = a + b
        cubes = N ** 3 - N
        if self.tied is not None:
            cubes = cubes - (self.ties[i] + self.ties[j] + 3 * self.tied[at])
        s2 = cubes / (12 * (N - 1))                         # the variance of the ranks
        dev = u - a * b / 2
        if continuity:
            dev = dev - 0.5 * np.sign(dev)
        V = a * b * s2 / N
        z = np.divide(dev, np.sqrt(V), out=np.zeros(len(V)), where=V > 0)
        return u * N / (a * b) - N / 2, np.sqrt(s2 * (1 / a + 1 / b)), z

    def brunner(self, i, j):
        """For the pairs i, j (with spread): P(i > j) + P(i = j)/2, the variance
        of that estimate and its degrees of freedom (Brunner and Munzel 2000)."""
        a, b = self.n[i], self.n[j]
        s1, s2 = self.off[i, j] / (a - 1), self.off[j, i] / (b - 1)
        var = s1 / (a * b ** 2) + s2 / (a ** 2 * b)
        with np.errstate(divide='ignore', invalid='ignore'):
            df = (a * s1 + b * s2) ** 2 / ((a * s1) ** 2 / (a - 1) + (b * s2) ** 2 / (b - 1))
        return self.wins[i, j] / (a * b), var, df


def hodges_lehmann(y, n, i, j, z):
    """For the pairs i, j of levels with n values, y all of them, level after
    level and each in order: the median of the differences of a value of i and
    one of j, and its limits, the differences whose places the Mann-Whitney
    distribution's normal approximation gives at the normal quantile z, NaN
    where there are no such places."""
    n = np.asarray(n, np.int64)
    if len(np.unique(j)) < len(np.unique(i)):               # all of them with one level: that one first
        mid, low, high = hodges_lehmann(y, n, j, i, z)
        return 0.0 - np.array([mid, high, low])
    top = np.abs(y[np.isfinite(y)]).max(initial=0) or 1.0
    y = np.clip(y, -4 * top, 4 * top)                       # an infinite value: farther off than any other
    m = n[i] * n[j]
    c = np.floor(m / 2 - z * np.sqrt(m * (n[i] + n[j] + 1) / 12)).astype(np.int64)
    none = c < 1
    places = np.array([np.where(none, m // 2, c - 1), (m - 1) // 2, m // 2, np.where(none, m // 2, m - c)])
    found = np.empty(places.shape)
    starts = np.cumsum(n) - n
    few = m <= FEW
    for way, which, by in ((_all_differences, few, n[i] * (n.max() + 1) + n[j]), (_some_differences, ~few, np.asarray(i))):
        which = np.flatnonzero(which)
        which = which[np.argsort(by[which], kind='stable')]
        for p in np.split(which, np.flatnonzero(np.diff(by[which])) + 1):
            if len(p):
                found[:, p] = way(y, starts, n, i[p], j[p], places[:, p])
    found[0, none] = found[3, none] = np.nan
    found = np.where(np.abs(found) > 2.5 * top, np.copysign(np.inf, found), found)
    return np.array([0.5 * (found[1] + found[2]), found[0], found[3]])


def _all_differences(y, starts, n, i, j, places):
    """hodges_lehmann for pairs of one size, from every difference."""
    a, b = int(n[i[0]]), int(n[j[0]])
    at, step = places[:, 0], max(1, BLOCK // (a * b))
    found = np.empty(places.shape)
    for s in range(0, len(i), step):
        p = slice(s, s + step)
        left, right = y[starts[i[p], None] + np.arange(a)], y[starts[j[p], None] + np.arange(b)]
        d = (left[:, :, None] - right[:, None, :]).reshape(len(left), a * b)
        d.partition(np.unique(at), axis=1)
        found[:, p] = d[:, at].T
    return found


def _some_differences(y, starts, n, i, j, places):
    """hodges_lehmann for pairs of one level i with others, without making every
    difference. Those of some values of each level, evenly spaced in its order,
    tell between which two numbers a place should lie. The differences between
    the two are made, those below them counted, and the count tells whether the
    place is there: so the answer is that of every difference, to the last bit."""
    own = y[starts[i[0]]:][:n[i[0]]]
    a = len(own)
    q = int(min(2.4 * a ** (4 / 7), 2000))
    grid = (np.arange(q) + 0.5) / q
    share = 2 / np.minimum(np.minimum(a, n[j]), q) ** 1.5   # how far off a place may be, as a part of all
    step = max(1, int(2 * BLOCK / (q * q + np.max((1 + 2 * share * a) * n[j]))))
    found = np.empty(places.shape)
    for s in range(0, len(j), step):
        p = slice(s, s + step)
        size, m = n[j[p]].astype(np.intp), a * n[j[p]]
        at = np.cumsum(size) - size
        other = y[np.repeat(starts[j[p]] - at, size) + np.arange(size.sum())]
        some = own[(grid * a).astype(int), None] - other[at[:, None] + (grid * size[:, None]).astype(int)][:, None, :]
        some = some.reshape(len(size), q * q)
        ends = [np.floor((places[[0, 1, 3], p] / m - share[p]) * q * q), np.ceil((places[[0, 2, 3], p] / m + share[p]) * q * q)]
        ends = np.clip(ends, 0, q * q - 1).astype(int)
        some.partition(np.unique(ends), axis=1)
        for (one, two), low, high in zip(((0, 0), (1, 2), (3, 3)), *some[np.arange(len(some)), ends]):
            first = _first(own, other, np.repeat(low, size))
            number = _first(own, other, np.repeat(high, size), beyond=True) - first
            below, within = (np.add.reduceat(v, at, dtype=np.int64) for v in (first, number))
            f, g = places[one, p] - below, places[two, p] - below
            there = (f >= 0) & (g < within)
            equal = there & (low == high)
            make = there & ~equal
            make &= np.cumsum(np.where(make, within, 0)) <= HELD
            u, v = found[one, p], found[two, p]
            u[equal] = v[equal] = low[equal]
            number[np.repeat(~make, size)] = 0
            d = _between(own, other, first, number)
            f, g, e = f.tolist(), g.tolist(), 0
            for r in np.flatnonzero(make).tolist():
                x = d[e:e + within[r]]
                e += within[r]
                x.partition((f[r], g[r]))
                u[r], v[r] = x[f[r]], x[g[r]]
            for r in np.flatnonzero(~make & ~equal).tolist():
                u[r], v[r] = (_by_halving(own, other[at[r]:at[r] + size[r]], int(places[w, s + r])) for w in (one, two))
    return found


def _first(own, other, limit, beyond=False):
    """For each of other, the place in own, which is in order, of the first value
    whose difference from it is no less than the limit, or is beyond it. The
    limit added to the other value is rounded, and so is the difference: where
    the two disagree the place is found by the differences themselves."""
    less = np.less_equal if beyond else np.less
    at = np.searchsorted(own, other + limit, side='right' if beyond else 'left')
    padded = np.concatenate([[-np.inf], own, [np.inf]])
    wrong = np.flatnonzero(~less(padded[at] - other, limit) | less(padded[at + 1] - other, limit))
    if len(wrong):
        other, limit = other[wrong], np.broadcast_to(limit, at.shape)[wrong]
        low, high = np.zeros(len(wrong), np.int64), np.full(len(wrong), len(own), np.int64)
        while np.any(low < high):
            mid = (low + high) // 2
            up = less(padded[mid + 1] - other, limit)       # (never at the end of own: there it is infinite)
            low, high = np.where(up, mid + 1, low), np.where(up, high, mid)
        at[wrong] = low
    return at


def _between(own, other, first, number):
    """For each of other, its differences from `number` of own, from the one at `first` on."""
    ends = np.cumsum(number, dtype=np.int64)
    number = number.astype(np.intp)
    return own[np.repeat(first - (ends - number), number) + np.arange(ends[-1])] - np.repeat(other, number)


def _by_halving(own, other, place):
    """The difference of a value of own and one of other, both in order, at this
    place in the order of size. For each of other, those of own from `first` to
    `last` are left: one of their differences, at random, tells on which side
    of it the place is."""
    first, last = np.zeros(len(other), np.int64), np.full(len(other), len(own), np.int64)
    rng = np.random.default_rng(0)
    while True:
        ends = np.cumsum(last - first)
        if ends[-1] <= HELD:
            d = _between(own, other, first, last - first)
            d.partition(place - first.sum())
            return d[place - first.sum()]
        at = rng.integers(ends[-1])
        r = np.searchsorted(ends, at, side='right')
        one = own[last[r] - (ends[r] - at)] - other[r]
        less = np.clip(_first(own, other, one), first, last)
        upto = np.clip(_first(own, other, one, beyond=True), first, last)
        if place < less.sum():
            last = less
        elif place >= upto.sum():
            first = upto
        else:
            return one


# ---- two Poisson rates ------------------------------------------------------------

def rate_test(c1, e1, c2, e2, method, compare):
    """The test of equal rates, count/exposure, for arrays of pairs with an event
    or more: what statsmodels' test_poisson_2indep gives for one pair at a time.
    The statistic (NaN where the method has none), and the p-values against
    rates that differ, a greater first rate and a smaller one."""
    if method.startswith('etest'):
        return _etest(c1, e1, c2, e2, method.endswith('wald'))
    if method in ('exact-cond', 'cond-midp'):               # given the sum of the two counts the first is binomial
        n, p = c1 + c2, e1 / (e1 + e2)
        half = 0.5 * stats.binom.pmf(c1, n, p) if method == 'cond-midp' else 0.0
        return np.full(len(n), np.nan), _binom_test(c1, n, p) - half, stats.binom.sf(c1 - 1, n, p) - half, stats.binom.cdf(c1, n, p) - half
    from statsmodels.stats.rates import test_poisson_2indep
    z = test_poisson_2indep(c1, e1, c2, e2, method=method, compare=compare).statistic
    return z, 2 * special.ndtr(-np.abs(z)), special.ndtr(-z), special.ndtr(z)


def _binom_test(k, n, p):
    """The two-sided exact test of k of n at the probability p: that of every
    number no likelier than k (scipy.stats.binomtest, for arrays)."""
    pmf, rare = stats.binom.pmf, stats.binom.pmf(k, n, p) * (1 + 1e-7)
    up = k < n * p                                          # the other tail is the upper one, from lo on, or the lower one, to lo
    lo, hi = np.where(up, np.ceil(n * p), -1.0), np.where(up, n + 1, np.floor(n * p))
    while np.any(lo < hi):
        mid = np.where(up, np.floor((lo + hi) / 2), np.ceil((lo + hi) / 2))
        in_tail = pmf(mid, n, p) <= rare
        lo, hi = np.where(up == in_tail, lo, mid + 1), np.where(up == in_tail, mid, hi)
        lo, hi = np.where(up, lo, np.where(in_tail, mid, lo)), np.where(up, hi, np.where(in_tail, hi, mid - 1))
    cdf, sf = stats.binom.cdf, stats.binom.sf
    return np.minimum(1, np.where(up, cdf(k, n, p) + sf(lo - 1, n, p), cdf(lo, n, p) + sf(k - 1, n, p)))


def _etest(c1, e1, c2, e2, wald):
    """The E-test: the statistic T of the score or the Wald test, and its
    distribution when both counts are Poisson with the rate of the two together
    (Krishnamoorthy and Thomson 2004; Gu et al. 2008). T grows with the first
    count x1. So for each x2 the x1 with T >= t are those from a root of a
    quadratic equation on: a sum over x2, and not over every pair of counts."""
    q, n = e1 / e2, c1 + c2
    t = (c1 - c2 * q) / np.sqrt(c1 + c2 * q * q if wald else n * q)
    m1, m2 = n * e1 / (e1 + e2), n * e2 / (e1 + e2)
    # the counts that matter: beyond h standard deviations there is less than 1e-13 of the p-value
    h = np.abs(t) + 8
    low1, low2 = (np.maximum(0, np.floor(m - h * np.sqrt(m))).astype(int) for m in (m1, m2))
    top1, top2 = (np.ceil(m + h * h / 6 + h * np.sqrt(h * h / 36 + m)).astype(int) for m in (m1, m2))
    wide = np.maximum(top1 - low1, top2 - low2) + 1
    factorial = special.gammaln(np.arange(max(low1.max(), low2.max()) + wide.max()) + 1.0)
    out = np.empty((3, len(n)))
    order = np.argsort(wide, kind='stable')
    s = 0
    while s < len(order):
        p = order[s:s + max(1, BLOCK // 4 // int(wide[order[s]]))]
        s += len(p)
        x = np.arange(wide[p[-1]])
        M1, M2, Q, T = m1[p, None], m2[p, None], q[p, None], np.abs(t[p, None])
        x1, x2 = low1[p, None] + x, low2[p, None] + x
        f1, f2 = np.exp(x1 * np.log(M1) - M1 - factorial[x1]), np.exp(x2 * np.log(M2) - M2 - factorial[x2])
        none = np.zeros((len(p), 1))
        upper = np.concatenate([np.cumsum(f1[:, ::-1], axis=1)[:, ::-1], none], axis=1)
        lower = np.concatenate([none, np.cumsum(f1, axis=1)], axis=1)
        at_least = lambda a: np.take_along_axis(upper, np.clip(a - x1[:, :1], 0, len(x)).astype(int), axis=1)
        at_most = lambda b: np.take_along_axis(lower, np.clip(b - x1[:, :1] + 1, 0, len(x)).astype(int), axis=1)
        # T(x1, x2) = T and = -T; whole numbers within the rounding of the roots are ties
        mid = Q * x2 + T * T / 2 * (1 if wald else Q)
        half = T * np.sqrt(Q * x2 + T * T / 4 + Q * Q * x2) if wald else T * np.sqrt(Q * (Q * x2 + T * T * Q / 4 + x2))
        near = 1e-10 * (1 + mid + half)
        above = np.sum(f2 * at_least(np.ceil(mid + half - near)), axis=1)
        below = np.sum(f2 * np.where(x2 > 0, at_most(np.floor(mid - half + near)), 0.0), axis=1)        # (with x2 = 0 T is not negative)
        first = t[p] >= 0
        out[0, p] = np.minimum(1, above + below)
        out[1, p] = np.where(first, above, np.sum(f2 * at_least(np.ceil(mid - half - near)), axis=1))
        out[2, p] = np.where(first, np.sum(f2 * at_most(np.floor(mid + half + near)), axis=1), below)
    return t, *np.minimum(1, out)


def rate_interval(c1, e1, c2, e2, method, compare, alpha):
    """The limits, at 1 - alpha, of the ratio or the difference of two rates, for
    arrays of pairs with an event or more: what statsmodels'
    confint_poisson_2indep gives for one pair at a time, and the exact
    conditional interval of the ratio. The intervals that invert a test are its
    roots, to the last digits and with a zero count as well."""
    z = stats.norm.isf(alpha / 2)
    n, scale = c1 + c2, e2 / e1                             # the ratio of the rates is that of the counts times this
    if method == 'exact-cond':
        from statsmodels.stats.proportion import proportion_confint
        low, high = proportion_confint(c1, n, alpha=alpha, method='beta')
        return low / (1 - low) * scale, np.divide(high, 1 - high, out=np.full(len(n), np.inf), where=high < 1) * scale
    if compare == 'ratio' and method == 'score':            # (c1 - c2 r)² = z² n r
        b = 2 * c1 * c2 + z * z * n
        b = b + z * np.sqrt(n * (4 * c1 * c2 + z * z * n))
        return 2 * c1 * c1 / b * scale, np.divide(b, 2 * c2 * c2, out=np.full(len(n), np.inf), where=c2 > 0) * scale
    if method == 'score-log':
        # |log(c1/c2) - u| = 2z/sqrt(n) cosh(u/2), u the log of r: the roots next to log(c1/c2) on both sides
        mid, width = np.log(c1 / c2), 2 * z / np.sqrt(n)
        return np.exp(-_up_to_cosh(-mid, width)) * scale, np.exp(_up_to_cosh(mid, width)) * scale
    if compare == 'diff' and method == 'score':
        return -_score_limit(c2, e2, c1, e1, z), _score_limit(c1, e1, c2, e2, z)
    from statsmodels.stats.rates import confint_poisson, confint_poisson_2indep
    if method == 'mover' and compare == 'ratio':            # from each rate's score interval (Li, Tang and Wong 2014)
        r1, r2 = c1 / e1, c2 / e2
        (low1, high1), (low2, high2) = (confint_poisson(c, e, method='score', alpha=alpha) for c, e in ((c1, e1), (c2, e2)))
        part = lambda other, own: np.sqrt(np.maximum(0, (r1 * r2) ** 2 - other * (2 * r2 - other) * own * (2 * r1 - own)))
        low = (r1 * r2 - part(high2, low1)) / (high2 * (2 * r2 - high2))
        return np.maximum(0, low), np.divide(r1 * r2 + part(low2, high1), low2 * (2 * r2 - low2), out=np.full(len(n), np.inf), where=c2 > 0)
    return confint_poisson_2indep(c1, e1, c2, e2, method=method, compare=compare, alpha=alpha)


def _up_to_cosh(a, b):
    """The first u above a at which u - a = b cosh(u/2), infinity where there is none."""
    last = 2 * np.arcsinh(2 / b)                            # there u - a - b cosh(u/2) is largest
    gap = lambda u: b * np.cosh(u / 2) - (u - a)
    some = (last > a) & (gap(last) <= 0)
    u = np.where(some, a, 0.0)
    for _ in range(200):                                    # Newton's steps, which stay below the root
        step = np.where(some, gap(u) / (1 - b / 2 * np.sinh(u / 2)), 0.0)
        u = np.where(some, np.minimum(u + np.maximum(0, step), last), u)
        if not np.any(step > 1e-15 * (1 + np.abs(u))):
            break
    return np.where(some, u, np.inf)


def _score_limit(c1, e1, c2, e2, z):
    """The upper limit of the difference of two rates: where the score test's
    statistic, with the rates that fit best at that difference, is -z."""
    r1, r2, all_, pooled = c1 / e1, c2 / e2, e1 + e2, (c1 + c2) / (e1 + e2)

    def over(d):
        """How far d lies beyond that place, and the derivative."""
        g = pooled - d
        root = np.sqrt(g * g + 4 * d * c2 / all_)
        s = np.where(g >= 0, (g + root) / 2, np.divide(2 * d * c2 / all_, root - g, out=np.zeros(len(d)), where=root > g))    # the second rate
        ds = np.divide(2 * c2 / all_ - g, 2 * root, out=np.zeros(len(d)), where=root > 0) - 0.5
        v = (s + d) / e1 + s / e2
        sd = np.sqrt(v)
        return d - (r1 - r2) - z * sd, 1 - z * ((1 + ds) / e1 + ds / e2) / (2 * sd)
    low = r1 - r2
    step = z * np.sqrt(r1 / e1 + r2 / e2) + z * z / e1
    high = low + step
    for _ in range(100):
        short = over(high)[0] < 0
        if not short.any():
            break
        step = np.where(short, 2 * step, step)
        high = np.where(short, high + step, high)
    d = high
    for _ in range(200):                                    # Newton's steps, and halves where they leave the bracket
        f, slope = over(d)
        low, high = np.where(f < 0, d, low), np.where(f < 0, high, d)
        with np.errstate(divide='ignore', invalid='ignore'):
            new = d - f / slope
        new = np.where((new > low) & (new < high), new, np.where(f == 0, d, (low + high) / 2))
        done = np.abs(new - d) <= 1e-15 * (np.abs(d) + r1 + r2)
        d = new
        if done.all():
            break
    return d
