/* ==========================================================================
   distributions.html: THE DISTRIBUTIONS AS CODE

   A set written for use somewhere else:

     pythonText(items)     a Python script that makes every distribution of
                           the set with NumPy and SciPy, each under its
                           letter, with the methods SciPy's have: pdf or pmf,
                           cdf, sf, ppf, isf, mean, var, std, rvs
     kompartmentText(item) one distribution as Kompartment's data workbooks
                           hold it in their PDF column, logn(gm=10,gsd=2)

   A family SciPy has is SciPy's own, frozen at the parameters. What SciPy
   has no object for (a truncation, a mixture, the log-triangular shapes, a
   distribution from data or a table) is one of a few small classes, written
   into the script only when something in it uses them.

   A name or a label typed on the page, or brought by a link, goes into the
   script only inside a comment, on one line: see oneLine().

   No page in it: tests/test-code.py runs the scripts and compares them with
   the page's numbers.
   ========================================================================== */

import { familyById } from './families.js';
import { parseExpression } from './expr.js';
import { groupsOf } from './correlate.js';
import { fmtStat } from './format.js';

/** Values written out in the script, at most: a longer sample is read from a file. */
export const DATA_MOST = 2000;

/* ---- pieces of Python ------------------------------------------------------------------ */

/* A number as Python reads it: the shortest that is the same double. */
function num(v) {
  if (v === Infinity) return 'np.inf';
  if (v === -Infinity) return '-np.inf';
  if (Number.isNaN(v)) return 'np.nan';
  return String(v + 0);
}

/* A parameter worked out from the one typed can come back a last bit off:
   10.000000000000002 for a geometric mean of 10, by way of its logarithm.
   One that near a number of at most twelve figures is that number. */
function tidy(v) {
  const short = Number(Number(v).toPrecision(12));
  return Math.abs(v - short) <= 4 * Number.EPSILON * Math.abs(v) ? short : v;
}

/* A text for a comment: one line, whatever was typed. A line break in a name
   would end the comment and make the rest of it code. */
export const oneLine = (text) => String(text ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim().slice(0, 160);

/* Lines no longer than about a hundred characters, of a list of numbers. */
function list(values, indent) {
  const lines = [];
  let line = '';
  for (let i = 0; i < values.length; i++) {
    const piece = num(values[i]) + (i < values.length - 1 ? ', ' : '');
    if (line && line.length + piece.length > 96 - indent) { lines.push(line.trimEnd()); line = ''; }
    line += piece;
  }
  if (line) lines.push(line);
  return `[${lines.join(`\n${' '.repeat(indent + 1)}`)}]`;
}

/* The classes and functions a script may need: each a text, or a function of
   what else is needed to one, for a method there is only sometimes a use for. */
const HELPERS = {
  Law: (has) => `class Law:
    """What the distributions below have in common, worked out from cdf, sf and ppf."""

    def isf(self, q):
        return self.ppf(1 - np.asarray(q, float))

    def expect(self, f):
        """The mean of f(X), by tanh-sinh quadrature over the quantile function; nan where there is none."""
        t = np.linspace(-4.5, 4.5, 289)
        s = np.pi / 2 * np.sinh(t)
        p = 1 / (1 + np.exp(2 * np.abs(s)))      # how far from the nearer end of 0 to 1
        with np.errstate(all='ignore'):
            x = np.where(t < 0, self.ppf(p), self.isf(p))
            sound = (self.cdf(x) > 0) & (self.sf(x) > 0)      # a few of SciPy's fail far out in a tail
            y = (np.pi / 4 * np.cosh(t) / np.cosh(s) ** 2 * f(x))[sound]
        there = len(y) and max(abs(y[0]), abs(y[-1])) < 1e-6 * np.sum(np.abs(y))
        return np.sum(y) * (t[1] - t[0]) if there else np.nan

    def mean(self):
        return self.expect(lambda x: x)

    def var(self):
        m = self.mean()
        return self.expect(lambda x: (x - m) ** 2)

    def std(self):
        return self.var() ** 0.5

    def rvs(self, size=None, random_state=None):
        return self.ppf(np.random.default_rng(random_state).random(size))

    def halve(self, lo, hi, below):
        """The x between lo and hi up to which below(x) holds."""
        for _ in range(90):
            mid = (lo + hi) / 2
            low = below(mid)
            lo, hi = np.where(low, mid, lo), np.where(low, hi, mid)
        return hi${has('Moved') ? `

    def moved(self, s):
        return Moved(self, s)` : ''}${has('Truncated') ? `

    def between(self, lo, hi=np.inf):
        return Truncated(self, lo, hi)` : ''}`,
  Truncated: `class Truncated(Law):
    """X, given that it lies between two bounds."""

    def __init__(self, X, lo=-np.inf, hi=np.inf):
        self.X, self.lo, self.hi = X, lo, hi
        self.F, self.S = X.cdf(lo), X.sf(lo)
        self.high = self.F > 0.5      # reckoned from the tail the bounds are in
        self.mass = self.S - X.sf(hi) if self.high else X.cdf(hi) - self.F

    def pdf(self, x):
        x = np.asarray(x, float)
        return np.where((x >= self.lo) & (x <= self.hi), self.X.pdf(x) / self.mass, 0.0)

    def cdf(self, x):
        y = np.clip(x, self.lo, self.hi)
        F = (self.S - self.X.sf(y) if self.high else self.X.cdf(y) - self.F) / self.mass
        return np.where(np.asarray(x) < self.lo, 0.0, F)

    def sf(self, x):
        y = np.clip(x, self.lo, self.hi)
        return np.where(np.asarray(x) < self.lo, 1.0, (self.X.sf(y) - self.X.sf(self.hi)) / self.mass)

    def ppf(self, u):
        u = np.asarray(u, float)
        x = self.X.isf(self.S - u * self.mass) if self.high else self.X.ppf(self.F + u * self.mass)
        return np.clip(x, self.lo, self.hi)

    def isf(self, q):
        return np.clip(self.X.isf(self.X.sf(self.hi) + np.asarray(q, float) * self.mass), self.lo, self.hi)`,
  Mixture: (has) => `class Mixture(Law):
    """A value from one of the parts, each as often as its weight says."""

    def __init__(self, weights, parts):
        self.w, self.parts = np.array(weights, float) / np.sum(weights), parts

    def total(self, name, x):
        return sum(w * getattr(P, name)(x) for w, P in zip(self.w, self.parts))

    def pdf(self, x):
        return self.total('pdf', x)

    def cdf(self, x):
        return self.total('cdf', x)

    def sf(self, x):
        return self.total('sf', x)

    def ppf(self, u):
        ends = [P.ppf(u) for P in self.parts]      # it lies between the parts' own
        return self.halve(np.min(ends, axis=0), np.max(ends, axis=0), lambda x: self.cdf(x) < u)

    def isf(self, q):
        ends = [P.isf(q) for P in self.parts]
        return self.halve(np.min(ends, axis=0), np.max(ends, axis=0), lambda x: self.sf(x) > q)

    def mean(self):
        return sum(w * P.mean() for w, P in zip(self.w, self.parts))

    def var(self):
        m = self.mean()
        return sum(w * (P.var() + (P.mean() - m) ** 2) for w, P in zip(self.w, self.parts))

    def rvs(self, size=None, random_state=None):
        rng = np.random.default_rng(random_state)
        part, u = rng.choice(len(self.w), size, p=self.w), rng.random(size)
        return np.choose(part, [P.ppf(u) for P in self.parts])${has('cut') ? `

    def between(self, lo, hi=np.inf):
        """The mixture of the parts between the bounds, each by how much of it lies there."""
        before = np.nextafter(lo, -np.inf)
        mass = [w * (P.sf(before) - P.sf(hi) if P.cdf(lo) > 0.5 else P.cdf(hi) - P.cdf(before)) for w, P in zip(self.w, self.parts)]
        there = [(m, P) for m, P in zip(mass, self.parts) if m > 1e-15 * max(mass)]
        return Mixture([m for m, _ in there], [P.between(lo, hi) if isinstance(P, Law) else Truncated(P, lo, hi) for _, P in there])` : ''}`,
  ExpOf: `class ExpOf(Law):
    """The distribution whose logarithm is Y."""

    def __init__(self, Y):
        self.Y = Y

    def log(self, x):
        with np.errstate(divide='ignore'):
            return np.log(np.maximum(x, 0))

    def pdf(self, x):
        x = np.asarray(x, float)
        return np.where(x > 0, self.Y.pdf(self.log(x)) / np.where(x > 0, x, 1), 0.0)

    def cdf(self, x):
        return self.Y.cdf(self.log(x))

    def sf(self, x):
        return self.Y.sf(self.log(x))

    def ppf(self, u):
        return np.exp(self.Y.ppf(u))

    def isf(self, q):
        return np.exp(self.Y.isf(q))`,
  Moved: `class Moved(Law):
    """X + s."""

    def __init__(self, X, s):
        self.X, self.s = X, s

    def pdf(self, x):
        return self.X.pdf(np.asarray(x) - self.s)

    def cdf(self, x):
        return self.X.cdf(np.asarray(x) - self.s)

    def sf(self, x):
        return self.X.sf(np.asarray(x) - self.s)

    def ppf(self, u):
        return self.X.ppf(u) + self.s

    def isf(self, q):
        return self.X.isf(q) + self.s

    def mean(self):
        return self.X.mean() + self.s

    def var(self):
        return self.X.var()`,
  Lines: `class Lines(Law):
    """The cumulative curve of straight lines through the points (x, F)."""

    def __init__(self, x, F):
        self.x, self.F = np.asarray(x, float), np.asarray(F, float)

    def pdf(self, x):
        x, wide = np.asarray(x, float), np.diff(self.x) > 0
        slope = np.diff(self.F)[wide] / np.diff(self.x)[wide]
        i = np.minimum(np.searchsorted(self.x[1:][wide], x, side='right'), len(slope) - 1)
        return np.where((x >= self.x[0]) & (x <= self.x[-1]), slope[i], 0.0)

    def cdf(self, x):
        return np.interp(x, self.x, self.F, left=0, right=1)

    def sf(self, x):
        return 1 - self.cdf(x)

    def ppf(self, u):
        return np.interp(u, self.F, self.x)

    def moved(self, s):
        return Lines(self.x + s, self.F)

    def between(self, lo, hi=np.inf):
        lo, hi = max(lo, self.x[0]), min(hi, self.x[-1])
        inside = (self.x >= lo) & (self.x <= hi)
        below = np.interp(np.nextafter(lo, -np.inf), self.x, self.F, left=0)      # P(X < lo)
        F = np.concatenate([[below], self.F[inside], [self.cdf(hi)]])
        return Lines(np.concatenate([[lo], self.x[inside], [hi]]), (F - F[0]) / (F[-1] - F[0]))

    def mean(self):
        return np.sum(np.diff(self.F) * (self.x[1:] + self.x[:-1])) / 2

    def var(self):
        a, b = self.x[:-1] - self.mean(), self.x[1:] - self.mean()
        return np.sum(np.diff(self.F) * (a * a + a * b + b * b)) / 3`,
  Steps: `class Steps(Law):
    """Probability p at each x."""

    def __init__(self, x, p):
        self.x, at = np.unique(np.asarray(x, float), return_inverse=True)
        self.p = np.bincount(at.ravel(), np.asarray(p, float)) / np.sum(p)
        self.F, self.S = np.cumsum(self.p), np.append(np.cumsum(self.p[::-1])[::-1], 0)

    def moved(self, s):
        return Steps(self.x + s, self.p)

    def between(self, lo, hi=np.inf):
        inside = (self.x >= lo) & (self.x <= hi)
        return Steps(self.x[inside], self.p[inside])

    def pmf(self, x):
        x = np.asarray(x, float)
        i = np.clip(np.searchsorted(self.x, x), 0, len(self.x) - 1)
        return np.where(self.x[i] == x, self.p[i], 0.0)

    def cdf(self, x):
        return np.append(0, self.F)[np.searchsorted(self.x, x, side='right')]

    def sf(self, x):
        return self.S[np.searchsorted(self.x, x, side='right')]

    def ppf(self, u):
        return self.x[np.clip(np.searchsorted(self.F, np.asarray(u, float) - 1e-14), 0, len(self.x) - 1)]

    def mean(self):
        return np.sum(self.x * self.p)

    def var(self):
        return np.sum((self.x - self.mean()) ** 2 * self.p)`,
  counts: `def counts(weights, parts, lo=-np.inf, hi=np.inf):
    """Whole numbers from one of the parts, between two bounds: their probabilities, one by one."""
    k = np.arange(max(lo, min(P.ppf(1e-16) for P in parts)), min(hi, max(P.isf(1e-16) for P in parts)) + 1)
    return Steps(k, sum(w * P.pmf(k) for w, P in zip(weights, parts)))`,
  pooled: `def pooled(weights, parts):
    """Separate values from one of the parts, put together."""
    parts = [P if isinstance(P, Steps) else counts([1], [P]) for P in parts]
    return Steps(np.concatenate([P.x for P in parts]), np.concatenate([w * P.p for w, P in zip(weights, parts)]))`,
  Kernel: `class Kernel(Law):
    """A kernel density: a normal of width h on every value of x."""

    def __init__(self, x, h):
        self.x, self.h = np.sort(np.asarray(x, float)), h

    def each(self, f, x):
        x = np.asarray(x, float)
        rows = np.array_split(x.ravel(), 1 + x.size * len(self.x) // 10 ** 6)      # a million numbers at a time
        return np.concatenate([f((r[:, None] - self.x) / self.h).mean(axis=1) for r in rows]).reshape(x.shape)

    def pdf(self, x):
        return self.each(lambda z: np.exp(-z * z / 2), x) / (self.h * np.sqrt(2 * np.pi))

    def cdf(self, x):
        return self.each(special.ndtr, x)

    def sf(self, x):
        return self.each(lambda z: special.ndtr(-z), x)

    def ppf(self, u):
        if np.size(u) > 2000:      # many at once: read off the curve at points around the values
            some = np.concatenate([self.x[:99], self.x[::1 + len(self.x) // 999], self.x[-99:]])
            x = np.unique(np.add.outer(some, self.h * np.linspace(-9, 9, 13)))
            return np.interp(u, self.cdf(x), x)
        z = self.h * special.ndtri(u)
        return self.halve(self.x[0] + z, self.x[-1] + z, lambda x: self.cdf(x) < u)

    def isf(self, q):
        z = -self.h * special.ndtri(q)
        return self.halve(self.x[0] + z, self.x[-1] + z, lambda x: self.sf(x) > q)

    def mean(self):
        return self.x.mean()

    def var(self):
        return self.x.var() + self.h ** 2

    def rvs(self, size=None, random_state=None):
        rng = np.random.default_rng(random_state)
        return rng.choice(self.x, size) + self.h * rng.normal(size=size)`,
  together: `def together(u, r):
    """The columns of u in an order that has the rank correlations r (Iman and Conover 1982)."""
    z = special.ndtri(stats.rankdata(u, axis=0) / (len(u) + 1))
    P = np.linalg.cholesky(2 * np.sin(np.pi * np.asarray(r) / 6))
    Q = np.linalg.cholesky(np.corrcoef(z, rowvar=False))
    place = (z @ np.linalg.inv(Q).T @ P.T).argsort(axis=0).argsort(axis=0)
    return np.take_along_axis(np.sort(u, axis=0), place, axis=0)`,
};

/* What each of them uses of the others. */
const USES = {
  Truncated: ['Law'], Mixture: ['Law'], cut: ['Truncated'], ExpOf: ['Law'], Moved: ['Law'], Lines: ['Law'],
  Steps: ['Law'], counts: ['Steps'], pooled: ['Steps', 'counts'], Kernel: ['Law'],
};
const ORDER = Object.keys(HELPERS);

/* ---- the families -------------------------------------------------------------------------- */

const triang = (a, c, b) => ['triang', { c: (c - a) / (b - a), loc: a, scale: b - a }];

/* Each family as SciPy names it: a function of the canonical parameters to
   the name and the arguments. The four that SciPy lacks are LACKING's. */
const SCIPY = {
  normal: (p) => ['norm', { loc: p.mu, scale: p.sigma }],
  lognormal: (p) => ['lognorm', { s: p.sigma, scale: Math.exp(p.mu) }],
  uniform: (p) => ['uniform', { loc: p.a, scale: p.b - p.a }],
  loguniform: (p) => ['loguniform', { a: p.a, b: p.b }],
  triangular: (p) => triang(p.a, p.c, p.b),
  pert: (p) => ['beta', { a: 1 + p.lambda * (p.c - p.a) / (p.b - p.a), b: 1 + p.lambda * (p.b - p.c) / (p.b - p.a), loc: p.a, scale: p.b - p.a }],
  beta: (p) => ['beta', { a: p.alpha, b: p.beta, loc: p.lo, scale: p.hi - p.lo }],
  trapezoidal: (p) => ['trapezoid', { c: (p.b - p.a) / (p.d - p.a), d: (p.c - p.a) / (p.d - p.a), loc: p.a, scale: p.d - p.a }],
  gamma: (p) => ['gamma', { a: p.k, scale: p.theta }],
  exponential: (p) => ['expon', { scale: 1 / p.lambda }],
  weibull: (p) => ['weibull_min', { c: p.k, scale: p.lambda }],
  chisquare: (p) => ['chi2', { df: p.k }],
  f: (p) => ['f', { dfn: p.d1, dfd: p.d2 }],
  pareto: (p) => ['pareto', { b: p.alpha, scale: p.xm }],
  rayleigh: (p) => ['rayleigh', { scale: p.sigma }],
  halfnormal: (p) => ['halfnorm', { scale: p.sigma }],
  invgauss: (p) => ['invgauss', { mu: p.mu / p.lambda, scale: p.lambda }],
  invgamma: (p) => ['invgamma', { a: p.alpha, scale: p.beta }],
  loglogistic: (p) => ['fisk', { c: p.beta, scale: p.alpha }],
  logistic: (p) => ['logistic', { loc: p.mu, scale: p.s }],
  laplace: (p) => ['laplace', { loc: p.mu, scale: p.b }],
  cauchy: (p) => ['cauchy', { loc: p.x0, scale: p.gamma }],
  studentt: (p) => ['t', { df: p.nu, loc: p.mu, scale: p.sigma }],
  gumbel: (p) => ['gumbel_r', { loc: p.mu, scale: p.beta }],
  gumbelmin: (p) => ['gumbel_l', { loc: p.mu, scale: p.beta }],
  gev: (p) => ['genextreme', { c: -p.xi, loc: p.mu, scale: p.sigma }],
  genpareto: (p) => ['genpareto', { c: p.xi, loc: p.mu, scale: p.sigma }],
  bernoulli: (p) => ['bernoulli', { p: p.p }],
  binomial: (p) => ['binom', { n: p.n, p: p.p }],
  poisson: (p) => ['poisson', { mu: p.lambda }],
  negbinomial: (p) => ['nbinom', { n: p.r, p: p.p }],
  geometric: (p) => ['geom', { p: p.p, loc: -1 }],
  hypergeometric: (p) => ['hypergeom', { M: p.N, n: p.K, N: p.n }],
  discreteuniform: (p) => ['randint', { low: p.a, high: p.b + 1 }],
  betabinomial: (p) => ['betabinom', { n: p.n, a: p.alpha, b: p.beta }],
};

const call = ([name, args]) => `stats.${name}(${Object.entries(args).filter(([k, v]) => !(k === 'loc' && v === 0)).map(([k, v]) => `${k}=${num(tidy(v))}`).join(', ')})`;

/* Two triangles that meet at the mode, half the probability in each. */
const twoTriangles = (a, c, b) => [call(triang(a, c, c)), call(triang(c, c, b))];

/* ---- one distribution --------------------------------------------------------------------------- */

/* A family, or what stands for one SciPy lacks; `loc` of SciPy's own holds the shift. */
function familyText({ letter, spec }, shift, need, lines) {
  const fam = familyById(spec.family);
  const p = spec.params;
  if (fam.id === 'logtriangular') { need('ExpOf'); return [`ExpOf(${call(triang(Math.log(p.a), Math.log(p.c), Math.log(p.b)))})`, 'law']; }
  if (fam.id === 'dtriangular' || fam.id === 'logdtriangular') {
    const log = fam.id === 'logdtriangular';
    const parts = log ? twoTriangles(Math.log(p.a), Math.log(p.c), Math.log(p.b)).map((t) => `ExpOf(${t})`) : twoTriangles(p.a, p.c, p.b);
    if (log) need('ExpOf');
    need('Mixture');
    const name = `${letter.toLowerCase()}_halves`;
    lines.push(`${name} = [${parts.join(`,\n${' '.repeat(name.length + 4)}`)}]`);
    return [`Mixture([1, 1], ${name})`, 'mixture'];
  }
  /* a median too large or too small for a number has a logarithm all the same */
  if (fam.id === 'lognormal' && !(Math.exp(p.mu) > 1e-300 && Math.exp(p.mu) < 1e300)) { need('ExpOf'); return [`ExpOf(${call(SCIPY.normal(p))})`, 'law']; }
  const [name, args] = SCIPY[fam.id](p);
  if (shift) args.loc = (args.loc || 0) + shift;
  return [call([name, args]), 'scipy'];
}

/* A distribution made from a list of values: spec.method's. */
function fromValues(spec, D, values, need) {
  if (spec.method === 'ecdf') { need('Steps'); return [`Steps(*np.unique(${values}, return_counts=True))`, 'steps']; }
  if (spec.method === 'histogram') {
    need('Lines');
    const bins = D.prepared.bins.counts.length;
    return [`Lines(np.histogram_bin_edges(${values}, ${bins}),\n          np.append(0, np.cumsum(np.histogram(${values}, ${bins})[0])) / len(${values}))`, 'lines'];
  }
  if (spec.method === 'kde') {
    need('Kernel');
    if (!spec.log) return [`Kernel(${values}, ${num(D.prepared.h)})`, 'law'];
    need('ExpOf');
    return [`ExpOf(Kernel(np.log(${values}), ${num(D.prepared.h)}))`, 'law'];
  }
  need('Lines');
  return [`Lines(np.sort(${values}), np.linspace(0, 1, len(${values})))`, 'lines'];
}

/**
 * The lines that make one distribution.
 *
 * @param {Object} item            { letter, title, spec, D, mc }
 * @param {function(string)} need  told of every helper the lines use
 */
function blockOf(item, need) {
  const { letter, spec, D, mc } = item;
  const st = D.stats();
  const lines = [`# ${letter}: ${oneLine(item.title)}`, `# on the page: mean ${fmtStat(st.mean, 6)}, SD ${fmtStat(st.sd, 6)}, median ${fmtStat(st.median, 6)}`];
  const shift = Number(spec.shift) || 0;
  const cut = D.truncated;
  /* the bounds, before a move of s, as arguments */
  const bounds = (s) => [Number.isFinite(cut.lo) ? num(cut.lo - s) : '-np.inf', ...(Number.isFinite(cut.hi) ? [num(cut.hi - s)] : [])].join(', ');
  const weights = () => spec.parts.map((p) => num(p.w)).join(', ');
  const letters = () => spec.parts.map((p) => p.letter).join(', ');
  let text;
  /* what it is in the script: 'lines' or 'steps', which know how to move and
     be cut; a 'mixture', cut part by part; 'law', another of the classes;
     'scipy', with its shift in it already; 'done', with its bounds too */
  let is;
  if (mc) {
    lines.push(...monteCarloLines(item, need));
    [text, is] = fromValues(spec, D, `${letter.toLowerCase()}_draws`, need);
  } else if (spec.family === 'mixture') {
    if (D.kind === 'continuous') {
      need('Mixture');
      text = `Mixture([${weights()}], [${letters()}])`;
      is = 'mixture';
    } else if (D.integer) {
      need('counts');
      text = `counts([${weights()}], [${letters()}]${cut ? `, ${bounds(shift)}` : ''})${shift ? `.moved(${num(shift)})` : ''}`;
      is = 'done';
    } else { need('pooled'); text = `pooled([${weights()}], [${letters()}])`; is = 'steps'; }
  } else if (spec.family === 'table') {
    const pad = letter.length + 9;
    const rows = spec.rows.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const kind = spec.mode === 'pmf' ? 'Steps' : 'Lines';
    need(kind);
    text = `${kind}(${list(rows.map((r) => r[0]), pad)},\n${' '.repeat(pad)}${list(rows.map((r) => r[1]), pad)})`;
    is = spec.mode === 'pmf' ? 'steps' : 'lines';
  } else if (spec.family === 'empirical') {
    const name = `${letter.toLowerCase()}_values`;
    if (spec.data.length <= DATA_MOST) lines.push(`${name} = np.array(${list(Array.from(spec.data), name.length + 12)})`);
    else lines.push(`# its ${spec.data.length.toLocaleString('en')} values are not written out here: put them in this file, one on a line`, `${name} = np.loadtxt('${name}.txt')`);
    [text, is] = fromValues(spec, D, name, need);
  } else [text, is] = familyText(item, shift, need, lines);

  if (is === 'lines' || is === 'steps') {
    if (shift) text += `.moved(${num(shift)})`;
    if (cut) text += `.between(${bounds(0)})`;
  } else if (is === 'mixture') {
    if (cut) { need('cut'); text += `.between(${bounds(shift)})`; }
    if (shift) { need('Moved'); text += `.moved(${num(shift)})`; }
  } else if (is !== 'done') {
    if (shift && is === 'law') { need('Moved'); text += `.moved(${num(shift)})`; }
    if (cut && D.kind === 'discrete') { need('counts'); text = `counts([1], [${text}], ${bounds(0)})`; }
    else if (cut) { need('Truncated'); text = is === 'law' ? `${text}.between(${bounds(0)})` : `Truncated(${text}, ${bounds(0)})`; }
  }
  const at = cut ? [cut.plo, cut.phi].filter((v) => v !== null && v !== undefined).map((v) => `${+(100 * v).toPrecision(12)} %`) : [];
  if (at.length) lines.push(`# cut at its ${at.join(' and ')} percentile${at.length > 1 ? 's' : ''}`);
  lines.push(`${letter} = ${text}`);
  return lines.join('\n');
}

const UNIFORMS = {
  random: (n, k, seed) => `np.random.default_rng(${seed}).random((${n}, ${k}))`,
  lhs: (n, k, seed) => `stats.qmc.LatinHypercube(${k}, seed=${seed}).random(${n})`,
  'lhs-centred': (n, k, seed) => `stats.qmc.LatinHypercube(${k}, scramble=False, seed=${seed}).random(${n})`,
  sobol: (n, k, seed) => `stats.qmc.Sobol(${k}, seed=${seed}).random(${n})`,
  halton: (n, k, seed) => `stats.qmc.Halton(${k}, seed=${seed}).random(${n})`,
};

const PY_FUNCTIONS = { exp: 'np.exp', ln: 'np.log', log: 'np.log', log10: 'np.log10', sqrt: 'np.sqrt', abs: 'np.abs', floor: 'np.floor', ceil: 'np.ceil' };
/* how tightly each binds: a part of an operation that binds less than it goes in parentheses */
const TIGHT = { '+': 1, '-': 1, '*': 2, '/': 2, neg: 3, '^': 4 };

/** An expression's tree (expr.js) in Python. */
export function pythonExpression(tree) {
  const write = (node, least) => {
    if (node.num !== undefined) return node.num === Math.PI ? 'np.pi' : node.num === Math.E ? 'np.e' : num(node.num);
    if (node.v !== undefined) return node.v;
    if (node.fn) {
      const args = node.args.map((a) => write(a, 0));
      if (node.fn === 'pow') return `np.power(${args.join(', ')})`;
      if (node.fn === 'min' || node.fn === 'max') return args.reduce((a, b) => `np.${node.fn}imum(${a}, ${b})`);
      return `${PY_FUNCTIONS[node.fn]}(${args.join(', ')})`;
    }
    const t = TIGHT[node.op];
    let text;
    if (node.op === 'neg') text = `-${write(node.a, 3)}`;
    /* a power of a power, and a power of a negative, need theirs on the left; a difference and a quotient on the right */
    else if (node.op === '^') text = `${write(node.a, 5)} ** ${write(node.b, 3)}`;
    else text = `${write(node.a, t)} ${node.op} ${write(node.b, node.op === '+' || node.op === '*' ? t : t + 1)}`;
    return t < least ? `(${text})` : text;
  };
  return write(tree, 0);
}

/* The draws of an expression: uniforms by the page's scheme, in the order the correlations ask for. */
function monteCarloLines({ letter, mc }, need) {
  const { tree, variables } = parseExpression(mc.expr, (v) => mc.letters.includes(v));
  const names = variables.slice().sort();
  const u = `${letter.toLowerCase()}_u`;
  const x = `${letter.toLowerCase()}_draws`;
  const lines = [
    '# drawn with random numbers of its own, so it differs by chance from the page’s',
    `${u} = ${UNIFORMS[mc.scheme](num(mc.n), names.length, num(mc.seed))}      # ${names.length > 1 ? 'a column for each of ' : 'for '}${names.join(', ')}`,
  ];
  /* the rank correlations between the letters of the expression, as the draws have them */
  const groups = groupsOf(mc.pairs || []);
  const r = names.map((a) => names.map((b) => {
    const g = a === b ? null : groups.find((k) => k.letters.includes(a) && k.letters.includes(b));
    return a === b ? 1 : g ? (6 / Math.PI) * Math.asin(g.C[g.letters.indexOf(a)][g.letters.indexOf(b)] / 2) : 0;
  }));
  if (r.some((row, i) => row.some((v, j) => i !== j && v !== 0))) {
    need('together');
    lines.push(`${u} = together(${u}, [${r.map((row) => `[${row.map((v) => num(+v.toPrecision(12))).join(', ')}]`).join(', ')}])`);
  }
  lines.push('with np.errstate(all=\'ignore\'):');
  lines.push(`    ${x} = (lambda ${names.join(', ')}: ${pythonExpression(tree)})(${names.map((v, i) => `${v}.ppf(${u}[:, ${i}])`).join(', ')})`);
  lines.push(`${x} = ${x}[np.isfinite(${x})]`);
  return lines;
}

/* ---- the script ------------------------------------------------------------------------------------- */

const HEAD = `"""Probability distributions, as they stand on https://kvotab.se/distributions.html

Each is under its letter: A.pdf(x) (A.pmf(x) for one on separate values),
A.cdf(x), A.sf(x), A.ppf(u), A.isf(q), A.mean(), A.var(), A.std() and
A.rvs(size). Needs NumPy and SciPy; tried with SciPy 1.16.
"""`;

/**
 * The set as a Python script.
 *
 * @param {Object[]} items   { letter, title, spec, D, mc }, those another is made of above it
 * @param {{left?: string[]}} [opts]   left: the letters of distributions with an error, named and left out
 * @returns {string}
 */
export function pythonText(items, { left = [] } = {}) {
  const needed = new Set();
  const need = (name) => { if (needed.has(name)) return; needed.add(name); for (const other of USES[name] || []) need(other); };
  const blocks = items.map((item) => blockOf(item, need));
  const has = (name) => needed.has(name);
  const helpers = ORDER.filter(has).map((name) => (typeof HELPERS[name] === 'function' ? HELPERS[name](has) : HELPERS[name]));
  const all = [...helpers, ...blocks].join('\n');
  const from = ['special', 'stats'].filter((m) => new RegExp(`\\b${m}\\.`).test(all));
  const imports = [...(/\bnp\./.test(all) ? ['import numpy as np'] : []), ...(from.length ? [`from scipy import ${from.join(', ')}`] : [])].join('\n');
  if (left.length) blocks.unshift(`# Left out, for the error the page shows: ${left.join(', ')}`);
  /* two blank lines about a class or a function, as Python is written */
  return `${[`${HEAD}\n${imports}`, ...helpers, blocks.join('\n\n')].join('\n\n\n')}\n`;
}

/* ---- Kompartment ----------------------------------------------------------------------------------------- */

const KOMPARTMENT = {
  normal: (p, s) => ['norm', { mean: p.mu + s, sd: p.sigma }],
  uniform: (p, s) => ['unif', { min: p.a + s, max: p.b + s }],
  triangular: (p, s) => ['triang', { min: p.a + s, max: p.b + s, mode: p.c + s }],
  dtriangular: (p, s) => ['dtriang', { min: p.a + s, max: p.b + s, mode: p.c + s }],
  lognormal: (p, s) => (s ? null : ['logn', { gm: Math.exp(p.mu), gsd: Math.exp(p.sigma) }]),
  loguniform: (p, s) => (s ? null : ['logu', { min: p.a, max: p.b }]),
  logtriangular: (p, s) => (s ? null : ['logt', { min: p.a, max: p.b, mode: p.c }]),
  logdtriangular: (p, s) => (s ? null : ['logdt', { min: p.a, max: p.b, mode: p.c }]),
};

/**
 * One distribution as Kompartment writes it, or why it cannot be.
 *
 * @param {{spec: Object, D: Object, mc: ?Object}} item
 * @returns {{text: string} | {why: string}}
 */
export function kompartmentText({ spec, D, mc }) {
  const make = !mc && Object.prototype.hasOwnProperty.call(KOMPARTMENT, spec.family) ? KOMPARTMENT[spec.family] : null;
  if (!make) return { why: `Kompartment has no ${mc ? 'Monte Carlo distribution of an expression' : spec.family === 'mixture' ? 'mixture' : spec.family === 'table' ? 'distribution from a table' : spec.family === 'empirical' ? 'distribution made from data this way' : `${familyById(spec.family).label} distribution`}` };
  const got = make(spec.params, Number(spec.shift) || 0);
  if (!got || !Object.values(got[1]).every(Number.isFinite)) return { why: got ? 'its parameters are too large' : 'Kompartment has no shift for a distribution of this family' };
  const bits = Object.entries(got[1]);
  const cut = D.truncated;
  if (cut && ((cut.plo ?? null) !== null || (cut.phi ?? null) !== null)) {
    if ((cut.plo ?? null) !== null) bits.push(['pmin', cut.plo]);
    if ((cut.phi ?? null) !== null) bits.push(['pmax', cut.phi]);
  } else if (cut) {
    if (Number.isFinite(cut.lo)) bits.push(['trmin', cut.lo]);
    if (Number.isFinite(cut.hi)) bits.push(['trmax', cut.hi]);
  }
  return { text: `${got[0]}(${bits.map(([k, v]) => `${k}=${tidy(v)}`).join(',')})` };
}
