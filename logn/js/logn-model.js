/* ==========================================================================
   logn.html: THE LOGNORMAL ARITHMETIC

   What the page works out, and nothing of how it shows it: the metrics and
   which of them go together, what a click on one does to those chosen, what
   the values typed into the panels amount to, μ and σ from any pair of
   metrics, the fits to a data set, a product of other distributions, and
   every statistic from μ and σ. logn/js/logn-ui.js draws it, and
   logn/tests/test-model.mjs checks it under Node.

   It runs on erf.js (erfc, erfcinv, erfcx) and logn-number.js, which the
   page loads first, and is LognModel in the browser.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root.erfc, root.erfcinv, root.erfcx, root.LognNumber);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LognModel = api;
}(typeof self !== 'undefined' ? self : this, function (erfc, erfcinv, erfcx, LognNumber) {
  'use strict';

  /* ---- The normal and the lognormal distribution ------------------------ */

  function norminv(mu, sigma, p) { return -Math.sqrt(2) * erfcinv(2 * p) * sigma + mu; }
  function normpdf(mu, sigma, x) { return Math.exp(-.5 * ((x - mu) / sigma) ** 2) / (Math.sqrt(2 * Math.PI) * sigma); }
  function logninv(mu, sigma, p) { return Math.exp(sigma * (-Math.sqrt(2) * erfcinv(2 * p)) + mu); }
  function logncdf(mu, sigma, x) { return .5 * erfc(-(Math.log(x) - mu) / sigma / Math.sqrt(2)); }
  function lognpdf(mu, sigma, x) { return Math.exp(-.5 * ((Math.log(x) - mu) / sigma) ** 2) / (x * Math.sqrt(2 * Math.PI) * sigma); }
  function linspace(start, stop, n) { const step = (stop - start) / (n - 1); return Array.from({ length: n }, (_, i) => start + i * step); }

  /* The standard normal quantile of a percentile. */
  const zOf = (percent) => norminv(0, 1, percent / 100);

  /* ---- The metrics -------------------------------------------------------- */

  /* The field a metric's panel holds its one number in. percentile, min/max,
     data and product have panels of their own, read where they are used. */
  const METRIC_FIELD = Object.freeze({
    mu: 'mu', GM: 'GM', mean: 'mean', mode: 'mode', sigma: 'sigma',
    SD: 'SD', GSD: 'GSD', CV: 'CV', error: 'error_factor',
  });
  /* The statistic (statsFrom's key) each such field's number is. */
  const STAT_OF_FIELD = Object.freeze({
    mu: 'mu', sigma: 'sigma', mean: 'mean', GM: 'median', mode: 'mode',
    SD: 'sd', GSD: 'gsd', CV: 'cv', error_factor: 'error_factor',
  });

  /* How many panels a distribution can fill. */
  const SLOT_COUNT = 2;

  /* A data set, a min/max interval and a product each fix a distribution on
     their own, so none of them goes with anything. */
  const ALONE = new Set(['data', 'minmax', 'product']);
  /* The metrics that say the same thing: gm is e^μ, and σ, gsd, CV and the
     error factor each fix σ. Any other two fix a distribution together. */
  const SAME = [new Set(['mu', 'GM']), new Set(['sigma', 'GSD', 'CV', 'error'])];

  /** Whether two different metrics can be chosen together. */
  function pairAllowed(a, b) {
    if (!a || !b) return true;
    if (ALONE.has(a) || ALONE.has(b)) return false;
    return !SAME.some((group) => group.has(a) && group.has(b));
  }

  /*
    Which metric each panel slot shows, for a given selection.

    This is the one place that decides it. The panels, the value store and
    the computation all read it, so a panel cannot show an input that the
    computation does not look at.
  */
  function slotMetrics(metrics) {
    const alone = metrics.find((metric) => ALONE.has(metric));
    if (alone) return [alone, null];
    const slots = [metrics[0] || null, metrics[1] || null];
    /* One percentile does not fix a distribution, so it claims both slots
       and the pair of points is fitted. */
    if (!slots[1] && metrics[0] === 'percentile') slots[1] = 'percentile';
    return slots;
  }

  /* The metric that goes with one chosen where the distribution was given
     whole before -- by data, an interval or a product -- and the order of
     the two panels. */
  const PARTNERS = Object.freeze({
    mu: ['mu', 'sigma'], sigma: ['mu', 'sigma'], GM: ['GM', 'GSD'], GSD: ['GM', 'GSD'], mean: ['mean', 'SD'], SD: ['mean', 'SD'],
    CV: ['mean', 'CV'], error: ['GM', 'error'], mode: ['mode', 'sigma'], percentile: ['percentile', 'sigma'],
  });

  /**
   * The selection after a click on a metric.
   *
   * A metric that is chosen is taken out. Another takes its place beside the
   * one there is, or instead of one of the two: the one that says the same
   * thing (gm for μ), or the one chosen longest ago, so that the two clicked
   * last are always the two chosen. 'pair' is two percentile points, which
   * is a percentile chosen alone.
   *
   * @param {string[]} metrics  the selection, by panel
   * @param {string[]} order  the same metrics, the one chosen longest ago first
   * @param {string} id  the metric clicked
   * @returns {{metrics: string[], order: string[], out: string[], why: string}}
   *   `out` what left the selection and `why`: 'clicked', 'same', 'oldest',
   *   'alone' (the metric clicked fixes the distribution by itself), 'whole'
   *   (what it replaced did), 'point' (one of two percentile points) or ''
   */
  function choose(metrics, order, id) {
    const isPair = metrics.length === 1 && metrics[0] === 'percentile';
    const alone = metrics.find((metric) => ALONE.has(metric));
    if (id === 'pair') {
      return isPair ? { metrics: [], order: [], out: ['pair'], why: 'clicked' }
        : { metrics: ['percentile'], order: ['percentile'], out: metrics.slice(), why: metrics.length ? 'alone' : '' };
    }
    if (ALONE.has(id)) {
      return alone === id ? { metrics: [], order: [], out: [id], why: 'clicked' }
        : { metrics: [id], order: [id], out: isPair ? ['pair'] : metrics.slice(), why: metrics.length ? 'alone' : '' };
    }
    if (alone || (isPair && id === 'percentile')) {
      const both = PARTNERS[id];
      return { metrics: both.slice(), order: [both.find((metric) => metric !== id), id], out: [alone || 'pair'], why: 'whole' };
    }
    if (isPair) return { metrics: ['percentile', id], order: ['percentile', id], out: [], why: 'point' };
    if (metrics.includes(id)) {
      const rest = metrics.filter((metric) => metric !== id);
      return { metrics: rest, order: order.filter((metric) => metric !== id), out: [id], why: 'clicked' };
    }
    const clash = metrics.find((metric) => !pairAllowed(metric, id));
    if (!clash && metrics.length < SLOT_COUNT) {
      return { metrics: [...metrics, id], order: [...order, id], out: [], why: '' };
    }
    const out = clash || order.find((metric) => metrics.includes(metric)) || metrics[0];
    return {
      metrics: metrics.map((metric) => (metric === out ? id : metric)),
      order: [...order.filter((metric) => metric !== out), id],
      out: [out], why: clash ? 'same' : 'oldest',
    };
  }

  /*
    Values are stored under "<metric>@<slot>". Keying by metric as well as by
    slot keeps fields that share a name apart: `p` is a percentile under
    "percentile@1" and a two-tailed probability under "minmax@1", and one
    must not be restored into the other.
  */
  function storeKey(metric, slot) { return metric + '@' + slot; }
  function metricOfKey(key) { return key.slice(0, key.lastIndexOf('@')); }

  /* ---- A data set ---------------------------------------------------------- */

  /* ln Φ(t) and φ(t)/Φ(t), for any t. */
  function lnPhi(t) {
    if (t > 0) return Math.log1p(-.5 * erfc(t / Math.SQRT2));
    return Math.log(.5 * erfcx(-t / Math.SQRT2)) - t * t / 2;
  }
  function millsPhi(t) {
    return t > 0 ? normpdf(0, 1, t) / (1 - .5 * erfc(t / Math.SQRT2)) : Math.sqrt(2 / Math.PI) / erfcx(-t / Math.SQRT2);
  }

  /*
    μ and σ by maximum likelihood where some values are known only to lie
    below a limit: a value counts by its density, a limit by the probability
    below it. In 1/σ and μ/σ the log-likelihood has a single top, which
    Newton's method climbs to; the logarithms are first shifted and scaled by
    the mean and the standard deviation of those that are known. Two of them
    must differ, or there is no top.
  */
  function fitBelow(values, below) {
    const logs = values.map(Math.log), n = logs.length;
    const mean = logs.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(logs.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
    const y = logs.map((v) => (v - mean) / sd), limits = below.map((v) => (Math.log(v) - mean) / sd);
    const likelihood = (a, b) => n * Math.log(a) - .5 * y.reduce((sum, v) => sum + (a * v - b) ** 2, 0)
      + limits.reduce((sum, v) => sum + lnPhi(a * v - b), 0);
    let a = 1, b = 0, top = likelihood(a, b);
    for (let k = 0; k < 100; k++) {
      let ga = n / a, gb = 0, haa = -n / (a * a), hab = 0, hbb = -n;
      for (const v of y) { const r = a * v - b; ga -= v * r; gb += r; haa -= v * v; hab += v; }
      for (const v of limits) {
        const t = a * v - b, m = millsPhi(t), w = m * (t + m);
        ga += m * v; gb -= m; haa -= w * v * v; hab += w * v; hbb -= w;
      }
      const det = haa * hbb - hab * hab;
      const da = -(hbb * ga - hab * gb) / det, db = -(haa * gb - hab * ga) / det;
      let step = 1, next = -Infinity;
      for (; step > 1e-12; step /= 2) {
        if (a + step * da > 0) next = likelihood(a + step * da, b + step * db);
        if (next >= top - Math.abs(top) * 1e-14) break;
      }
      if (!(step > 1e-12)) break;
      a += step * da; b += step * db; top = next;
      if (Math.abs(da) < 1e-13 * a && Math.abs(db) < 1e-13 * (1 + Math.abs(b))) break;
    }
    return { mu: mean + sd * b / a, sigma: sd / a };
  }

  /* The least and the greatest, without a call of a hundred thousand
     arguments. */
  function minMax(values) {
    let least = Infinity, greatest = -Infinity;
    for (const v of values) { if (v < least) least = v; if (v > greatest) greatest = v; }
    return [least, greatest];
  }

  /* μ and σ fitted to positive values: by maximum likelihood ('MLE'), the
     mean and the standard deviation of ln x, divided by n; the same with
     n − 1 ('N1'), the sample standard deviation; by the method of moments
     ('MOM'), from the mean and the variance of x, divided by n. */
  function fitData(values, method) {
    const n = values.length;
    if (method === 'MOM') {
      const mean = values.reduce((a, b) => a + b, 0) / n;
      const v = values.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
      const sigma = Math.sqrt(Math.log1p(v / (mean * mean)));
      return { mu: Math.log(mean) - sigma * sigma / 2, sigma };
    }
    const logs = values.map((v) => Math.log(v));
    const mu = logs.reduce((a, b) => a + b, 0) / n;
    return { mu, sigma: Math.sqrt(logs.reduce((a, b) => a + (b - mu) ** 2, 0) / (method === 'N1' ? n - 1 : n)) };
  }

  /**
   * The step CDF of a data set: its different values in order, with the CDF
   * just below each one (`foot`) and at it (`top`).
   *
   * With values known only to lie below a limit the steps are those of
   * Kaplan and Meier's estimate, taken from the greatest value down: each
   * step is the share the value has of all that lie at it or below, a value
   * under a limit counting as below that limit.
   */
  function stepCdf(values, below = []) {
    const sorted = values.slice().sort((a, b) => a - b), limits = below.slice().sort((a, b) => a - b);
    const steps = [];
    for (let i = 0; i < sorted.length; i++) {
      const last = steps[steps.length - 1];
      if (last && last.x === sorted[i]) last.count++;
      else steps.push({ x: sorted[i], count: 1, foot: 0, top: 0 });
    }
    let known = sorted.length, under = limits.length, level = 1;
    for (let k = steps.length - 1; k >= 0; k--) {
      const step = steps[k];
      while (under > 0 && limits[under - 1] > step.x) under--;
      if (limits.length) {
        step.top = level;
        level *= 1 - step.count / (known + under);
        step.foot = level;
      } else {
        step.top = known / sorted.length;
        step.foot = (known - step.count) / sorted.length;
      }
      known -= step.count;
    }
    return steps;
  }

  /* The largest distance between the fitted CDF and the step CDF of the
     values, looked for on both sides of every step. */
  function ksDistance(values, mu, sigma) {
    let ks = 0;
    for (const { x, foot, top } of stepCdf(values)) {
      const F = below(mu, sigma, x);
      ks = Math.max(ks, top - F, F - foot);
    }
    return ks;
  }

  /*
    Anderson and Darling's test of whether ln x is normal, with the mean and
    the standard deviation taken from the values (n − 1), whatever the fit
    method: A² weighs the distance between the two CDFs, most in the tails.
    The p-value is by D'Agostino and Stephens' formulas (Goodness-of-Fit
    Techniques, 1986, table 4.9), for eight values or more.
  */
  function andersonDarling(values) {
    const n = values.length, [least, greatest] = minMax(values);
    if (n < 8 || least === greatest) return null;
    const { mu, sigma } = fitData(values, 'N1');
    if (!Number.isFinite(sigma)) return null;
    const z = values.map((v) => (Math.log(v) - mu) / sigma).sort((a, b) => a - b);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += (2 * i + 1) * (lnPhi(z[i]) + lnPhi(-z[n - 1 - i]));
    const a2 = -n - sum / n, a = a2 * (1 + .75 / n + 2.25 / (n * n));
    const p = a >= 10 ? 0
      : a >= .6 ? Math.exp(1.2937 - 5.709 * a + .0186 * a * a)
        : a > .34 ? Math.exp(.9177 - 4.279 * a - 1.38 * a * a)
          : a > .2 ? 1 - Math.exp(-8.318 + 42.796 * a - 59.938 * a * a)
            : 1 - Math.exp(-13.436 + 101.14 * a - 223.73 * a * a);
    return { a2, p };
  }

  /* ---- Shares of a distribution ---------------------------------------------- */

  /* The share below x and the share above it, each worked out by itself, so
     that a far tail is not lost in 1 − 1. With no spread all of it is at the
     median. */
  function below(mu, sigma, x) {
    if (!(x > 0)) return 0;
    if (sigma === 0) return Math.log(x) >= mu ? 1 : 0;
    return logncdf(mu, sigma, x);
  }
  function above(mu, sigma, x) {
    if (!(x > 0)) return 1;
    if (sigma === 0) return Math.log(x) >= mu ? 0 : 1;
    return .5 * erfc((Math.log(x) - mu) / sigma / Math.sqrt(2));
  }
  function between(mu, sigma, a, b) {
    return Math.log(a) > mu ? above(mu, sigma, a) - above(mu, sigma, b) : below(mu, sigma, b) - below(mu, sigma, a);
  }

  /* The value of a percentile; the 50th is the median to the last digit. */
  function percentile(mu, sigma, percent) {
    return percent === 50 ? Math.exp(mu) : logninv(mu, sigma, percent / 100);
  }

  /* ---- μ and σ from the metrics --------------------------------------------- */

  /*
    The place in [lo, hi] where f, of one sign at lo and the other at hi, is
    zero: Newton's steps, halved into the bracket where one would leave it.
    f gives [value, slope].
  */
  function zero(f, lo, hi) {
    let [low] = f(lo);
    if (low === 0) return lo;
    const rising = low < 0;
    let a = lo, b = hi, x = (lo + hi) / 2;
    for (let k = 0; k < 200; k++) {
      const [value, slope] = f(x);
      if (value === 0) return x;
      if ((value < 0) === rising) a = x; else b = x;
      let next = x - value / slope;
      if (!(next > Math.min(a, b) && next < Math.max(a, b))) next = (a + b) / 2;
      if (Math.abs(next - x) <= 1e-16 * Math.max(1, Math.abs(x)) || next === a || next === b) return next;
      x = next;
    }
    return x;
  }

  /* ½ ln(e^(σ²) − 1), with v = ln σ, for any σ a double holds: with the mean
     it gives the sd, ln sd = ln mean + ½ ln(e^(σ²) − 1). */
  function halfLnExpm1(v) {
    const s = Math.exp(2 * v);
    if (s < 1e-8) return v + s / 4;
    return s > 40 ? s / 2 : Math.log(Math.expm1(s)) / 2;
  }

  /* σ from the CV, σ² = ln(1 + CV²), for any CV a double holds, and for the
     logarithm of one it does not. */
  function sigmaOfCv(lnCv, cv) {
    if (cv < 1e-8) return cv;
    return Math.sqrt(cv > 1e8 ? 2 * lnCv : Math.log1p(cv * cv));
  }

  /* σ from the sd and the mode, L = ln(sd/mode): 1.5 σ² + ½ ln(e^(σ²) − 1)
     = L, which rises with σ, so there is always one. */
  function sigmaFromSdAndMode(L) {
    const f = (v) => {
      const s = Math.exp(2 * v);
      return [1.5 * s + halfLnExpm1(v) - L, 3 * s + (s < 1e-300 ? 1 : s / -Math.expm1(-s))];
    };
    const hi = Math.min(L, .5 * Math.log(Math.max(L, 1) + 1));
    let lo = hi - 1;
    for (let step = 1; f(lo)[0] > 0; step *= 2) lo -= step;
    return Math.exp(zero(f, lo, hi));
  }

  /*
    σ from the sd and one percentile point, L = ln(sd/x): σ²/2 + ½ ln(e^(σ²)
    − 1) − zσ = L. The left side rises with σ for z up to 2.4913, the 99.36th
    percentile, and there is one σ. Above that it turns down and up again,
    and there can be three.
  */
  const TURN_SIGMA = 0.7786333578057828, TURN_Z = 2.4913511481479245;
  function sigmasFromSdAndPoint(L, z) {
    const f = (v) => {
      const s = Math.exp(2 * v), sigma = Math.exp(v);
      return [s / 2 + halfLnExpm1(v) - z * sigma - L, s + (s < 1e-300 ? 1 : s / -Math.expm1(-s)) - z * sigma];
    };
    const down = (from) => { let v = from - 1; for (let step = 1; f(v)[0] > 0; step *= 2) v -= step; return v; };
    const up = (from) => { let v = from + 1; for (let step = 1; f(v)[0] < 0; step *= 2) v += step; return v; };
    if (z <= TURN_Z) {
      const start = Math.log(TURN_SIGMA);
      return [Math.exp(f(start)[0] > 0 ? zero(f, down(start), start) : zero(f, start, up(start)))];
    }
    /* where the slope is nought: σ + σ/(1 − e^(−σ²)) = z, either side of the
       least it can be */
    const slope = (sigma) => {
      const s = sigma * sigma, d = -Math.expm1(-s);
      return [sigma + sigma / d - z, 1 + 1 / d - 2 * s * Math.exp(-s) / (d * d)];
    };
    const crest = Math.log(zero(slope, 1 / z, TURN_SIGMA)), trough = Math.log(zero(slope, TURN_SIGMA, z / 2));
    const high = f(crest)[0], low = f(trough)[0];
    const found = [];
    if (high >= 0) found.push(zero(f, down(crest), crest));
    if (high > 0 && low < 0) found.push(zero(f, crest, trough));
    if (low <= 0) found.push(zero(f, trough, up(trough)));
    return found.map(Math.exp);
  }

  /*
    Every lognormal the arguments of one pair of metrics fit, as [μ, σ], the
    narrowest first; none where nothing fits. The keys are the fields' (mu,
    GM, mean, mode, sigma, SD, GSD, CV, error_factor; p and x for one
    percentile point, p1, x1, p2, x2 for two; min, max and p for an
    interval), already checked one by one.

    A mean and a value above it at a percentile above 50 have two: the value
    is out in the tail of a narrow one, or well inside a very wide one, whose
    mean its own tail has pulled up. So have a mode and a value below it at a
    percentile below 50; and an sd and a percentile above the 99.36th up to
    three.
  */
  function solutions(args) {
    const has = (k) => args[k] !== undefined;
    let found = [];
    const add = (mu, sigma) => found.push([mu, sigma]);

    let sigma;
    if (has('sigma')) sigma = args.sigma;
    if (has('GSD')) sigma = Math.log(args.GSD);
    if (has('CV')) sigma = sigmaOfCv(Math.log(args.CV), args.CV);
    if (has('error_factor')) sigma = Math.log(args.error_factor) / 1.645;
    const point = has('x') && has('p') && !has('min') ? { z: zOf(args.p), x: args.x } : null;

    if (has('p1') && has('p2')) {
      const z1 = zOf(args.p1), z2 = zOf(args.p2);
      const s = Math.log(args.x1 / args.x2) / (z1 - z2);
      if (s > 0) add(Math.log(args.x1) - z1 * s, s);
    } else if (has('min') && has('max') && has('p')) {
      const p = (1 - args.p / 100) / 2, z1 = norminv(0, 1, p), z2 = norminv(0, 1, 1 - p);
      const s = Math.log(args.min / args.max) / (z1 - z2);
      if (s > 0) add(Math.log(args.min) - z1 * s, s);
    } else if (has('mu') || has('GM')) {
      const mu = has('GM') ? Math.log(args.GM) : args.mu;
      if (sigma !== undefined) add(mu, sigma);
      else if (has('mean')) add(mu, Math.sqrt(2 * (Math.log(args.mean) - mu)));
      else if (has('mode')) add(mu, Math.sqrt(mu - Math.log(args.mode)));
      else if (point) add(mu, (Math.log(point.x) - mu) / point.z);
      else if (has('SD')) {
        /* e^(σ²) = (1 + √(1 + 4r²))/2 with r = sd/e^μ, less the 1 */
        const r2 = (args.SD / Math.exp(mu)) ** 2;
        add(mu, Number.isFinite(r2) ? Math.sqrt(Math.log1p(2 * r2 / (1 + Math.sqrt(1 + 4 * r2)))) : Math.sqrt(Math.log(args.SD) - mu));
      }
    } else if (has('mean')) {
      const from = (s) => add(Math.log(args.mean) - s * s / 2, s);
      if (sigma !== undefined) from(sigma);
      else if (has('SD')) from(sigmaOfCv(Math.log(args.SD) - Math.log(args.mean), args.SD / args.mean));
      else if (has('mode')) from(Math.sqrt(2 * Math.log(args.mean / args.mode) / 3));
      else if (point) {
        /* σ²/2 − zσ + L = 0, L = ln(x/mean); each root in the form that
           loses no digits */
        const { z } = point, L = Math.log(point.x / args.mean), root = Math.sqrt(z * z - 2 * L);
        if (z > 0) { from(z + root); if (L >= 0) from(2 * L / (z + root)); } else from(L === 0 ? 0 : -2 * L / (root - z));
      }
    } else if (has('mode')) {
      const from = (s) => add(Math.log(args.mode) + s * s, s);
      if (sigma !== undefined) from(sigma);
      else if (has('SD')) from(sigmaFromSdAndMode(Math.log(args.SD / args.mode)));
      else if (point) {
        /* σ² + zσ − L = 0, L = ln(x/mode) */
        const { z } = point, L = Math.log(point.x / args.mode), root = Math.sqrt(z * z + 4 * L);
        if (z < 0) { from((root - z) / 2); if (L <= 0) from(-2 * L / (root - z)); } else from(L === 0 ? 0 : 2 * L / (z + root));
      }
    } else if (has('SD')) {
      if (sigma > 0) add(Math.log(args.SD) - sigma * sigma / 2 - halfLnExpm1(Math.log(sigma)), sigma);
      else if (point) for (const s of sigmasFromSdAndPoint(Math.log(args.SD / point.x), point.z)) add(Math.log(point.x) - point.z * s, s);
    } else if (point && sigma !== undefined) add(Math.log(point.x) - point.z * sigma, sigma);

    /* σ = 0, a gsd or an error factor of 1, is a distribution with no
       spread, and stays one, unless there is another. A σ below zero is no
       lognormal, nor is one that is no number: they are what a pair comes to
       that none fits. */
    found = found.filter(([mu, s]) => s >= 0 && Number.isFinite(s) && Number.isFinite(mu)).sort((a, b) => a[1] - b[1]);
    return found.length > 1 ? found.filter(([, s]) => s > 0) : found;
  }

  /** Every statistic the page shows, from the two parameters. One that a
      double does not hold is Infinity, or NaN where it is too small: it is
      not 0. */
  function statsFrom(mu, sigma) {
    const s = sigma ** 2, wide = s > 40, held = (v) => (v > 0 ? v : NaN), spread = (v) => (sigma > 0 ? held(v) : v);
    /* √(e^s − 1) is e^(s/2) to the last digit long before e^s is too large */
    const cv = wide ? Math.exp(s / 2) : Math.sqrt(Math.expm1(s)), mean = Math.exp(mu + s / 2);
    const sd = wide ? Math.exp(mu + s) : mean * cv;
    return {
      mu, sigma,
      mean: held(mean),
      median: held(Math.exp(mu)),
      mode: held(Math.exp(mu - s)),
      variance: spread(sd * sd), sd: spread(sd),
      gsd: Math.exp(sigma), cv,
      skewness: cv ** 3 + 3 * cv,
      kurtosis: cv ** 8 + 6 * cv ** 6 + 15 * cv ** 4 + 16 * cv ** 2,
      entropy: (1 + Math.log(2 * Math.PI * sigma ** 2)) / 2 + mu,
      error_factor: Math.exp(sigma * 1.645),
    };
  }

  /* ---- Numbers as the results write them ----------------------------------- */

  /* To `digits` significant digits, a zero at the end left out; from 0.0001 to
     under a million written out, otherwise in exponent notation. */
  function format(v, digits) {
    if (v === undefined || v === null || !isFinite(v)) return '—';
    if (v === 0) return '0';
    const n = +v.toPrecision(digits), abs = Math.abs(n);
    return abs >= 0.0001 && abs < 1e6 ? n.toString() : n.toExponential();
  }

  /* A limit v > 0 that a message gives for a typed value, written as
     format() writes it but rounded toward the values that pass: up for a
     least value, down for a greatest. Rounded to nearest, the number shown
     can be one the page refuses. */
  function formatLimit(v, digits, up) {
    const [mantissa, exponent] = v.toExponential(digits - 1).split('e');
    const m = Number(mantissa.replace('.', '')), e = Number(exponent) - digits + 1;
    let n = Number(`${m}e${e}`);
    if (up && n < v) n = Number(`${m + 1}e${e}`);
    /* below 10…0 comes 9…9, a place further down */
    if (!up && n > v) n = m === 10 ** (digits - 1) ? Number(`${10 ** digits - 1}e${e - 1}`) : Number(`${m - 1}e${e}`);
    return format(n, digits);
  }

  /* ---- One distribution ------------------------------------------------------ */

  /* What a message calls a field. */
  const NAMES = Object.freeze({
    mu: 'μ', sigma: 'σ', mean: 'The mean', GM: 'gm', mode: 'The mode', SD: 'sd', GSD: 'gsd', CV: 'CV', error_factor: 'The error factor',
    p: 'The percentile', x: 'The value of the percentile', p1: 'The first percentile', x1: 'The first value',
    p2: 'The second percentile', x2: 'The second value', min: 'min', max: 'max', coverage: 'The probability',
  });

  /*
    The fields of a selection as solutions() reads them: [key, slot, field].
    The two points of a percentile chosen alone are p1, x1, p2 and x2; one
    beside another metric is p and x.
  */
  function fieldsOf(slots) {
    const [first, second] = slots;
    if (first === 'minmax') return [['min', 1, 'min'], ['max', 1, 'max'], ['p', 1, 'p']];
    if (first === 'percentile' && second === 'percentile') return [['p1', 1, 'p'], ['x1', 1, 'x'], ['p2', 2, 'p'], ['x2', 2, 'x']];
    const out = [];
    slots.forEach((metric, index) => {
      if (metric === 'percentile') out.push(['p', index + 1, 'p'], ['x', index + 1, 'x']);
      else if (METRIC_FIELD[metric]) out.push([METRIC_FIELD[metric], index + 1, METRIC_FIELD[metric]]);
    });
    return out;
  }

  /* What kind of number a field takes, for LognNumber: a percent sign is
     read in a percentile and in a CV. */
  const kindOf = (key) => (/^p/.test(key) ? 'percent' : key === 'CV' ? 'fraction' : '');

  /* Why one argument cannot be, or ''. */
  function argumentError(key, value, name) {
    if (/^p/.test(key)) return value > 0 && value < 100 ? '' : `${name} must be above 0 and below 100.`;
    if (key === 'mu') return '';
    if (!(value > 0)) return `${name} must be above 0.`;
    if ((key === 'GSD' || key === 'error_factor') && value < 1) return `${name} must be 1 or more.`;
    return '';
  }

  /*
    Why arguments that are right one by one have no lognormal, or ''; and the
    field that says so. Of a pair of metrics:
      the mean cannot be below the median, nor the mode above it, nor the
      mean below the mode;
      a percentile point, z = Φ⁻¹(p/100), with μ or gm has to be on its side
      of the median, and at P50 is the median itself; with the mean it cannot
      be above it at P50 and below, nor above mean · e^(z²/2) higher up; with
      the mode it cannot be below it at P50 and above, nor below mode ·
      e^(−z²/4) lower down.
    At each limit there is still a distribution. The median, the mean and
    the mode are written as the results write them; the two limits that are
    no statistic are rounded toward the values that pass, so that the number
    shown is taken when typed.
  */
  function noFit(args, digits) {
    const has = (key) => args[key] !== undefined;
    const number = (v) => format(v, digits);
    const median = has('GM') ? `gm = ${number(args.GM)}` : has('mu') ? `e^μ = ${number(Math.exp(args.mu))}` : '';
    if (median && has('mean')) return ['mean', `The mean cannot be below the median, ${median}.`];
    if (median && has('mode')) return ['mode', `The mode cannot be above the median, ${median}.`];
    if (has('mean') && has('mode')) return ['mode', `The mode cannot be above the mean, ${number(args.mean)}.`];
    if (has('SD') && !has('x')) return ['SD', 'A distribution with no spread, σ = 0, has an sd of 0 and no other.'];
    if (has('p1')) return ['x2', args.x1 === args.x2 ? 'The two percentiles must have different values.' : 'The higher percentile must have the higher value.'];
    if (has('min')) return ['max', 'max must be above min.'];
    if (!has('p') || !has('x')) return ['', ''];
    const P = `P${number(args.p)}`, z = zOf(args.p);
    if (median) {
      if (z === 0) return ['p', `P50 is the median, which ${has('GM') ? 'gm' : 'μ'} already gives: choose another percentile.`];
      return ['x', `${P} cannot be ${z > 0 ? 'below' : 'above'} the median, ${median}.`];
    }
    if (has('mean')) {
      if (z <= 0) return ['x', `${P} cannot be above the mean, ${number(args.mean)}.`];
      return ['x', `${P} cannot be above ${formatLimit(args.mean * Math.exp(z * z / 2), digits, false)} when the mean is ${number(args.mean)}.`];
    }
    if (has('mode')) {
      if (z >= 0) return ['x', `${P} cannot be below the mode, ${number(args.mode)}.`];
      return ['x', `${P} cannot be below ${formatLimit(args.mode * Math.exp(-z * z / 4), digits, true)} when the mode is ${number(args.mode)}.`];
    }
    return ['', ''];
  }

  const FIT_METHODS = Object.freeze(['MLE', 'N1', 'MOM']);

  /* A data set: its fit, or why there is none. `data` is there for any text
     with something in it, what the fit is judged by once there is a fit. */
  function fitOf(text, method, comma) {
    const read = LognNumber.data(text, comma);
    const { values, below: limits } = read;
    const n = values.length + limits.length;
    const data = String(text || '').trim() ? { ...read, n, method } : null;
    if (!data) return { missing: [{ slot: 1, field: 'data' }], data };
    if (n < 2) return { error: 'A fit takes two values above 0, or more.', data };
    [data.least, data.greatest] = minMax(values);
    if (limits.length) {
      if (method !== 'MLE') return { error: 'Values below a limit (<) can only be fitted by maximum likelihood: choose it as the fit method, or take them out.', data };
      if (!(data.least < data.greatest)) return { error: 'With values below a limit (<), a fit takes two different values above it, or more.', data };
    } else if (data.least === data.greatest) return { error: 'These values are all the same: there is no spread to fit.', data };
    const { mu, sigma } = limits.length ? fitBelow(values, limits) : fitData(values, method);
    if (!Number.isFinite(mu) || !Number.isFinite(sigma)) return { error: 'These values are too large or too small for a fit.', data };
    if (!limits.length) {
      data.ks = ksDistance(values, mu, sigma);
      data.ad = andersonDarling(values);
    }
    const stats = statsFrom(mu, sigma);
    return { stats, solutions: [stats], pick: 0, data };
  }

  /* The last fits, one for each distribution the page can hold: a large data
     set takes its time, and every change of anything asks for all of them. */
  const FITS = 8, fits = [];
  function resolveData(text, method, comma) {
    const at = fits.findIndex((one) => one.method === method && one.comma === comma && one.text === text);
    const [fit] = at < 0 ? [{ text, method, comma, outcome: fitOf(text, method, comma) }] : fits.splice(at, 1);
    fits.unshift(fit);
    fits.length = Math.min(fits.length, FITS);
    return { ...fit.outcome };
  }

  /**
   * What a distribution's typed values amount to: its statistics; or a
   * message saying why they contradict each other or why no lognormal fits
   * them; or what is still to be filled in, which is no error.
   *
   * @param {string[]} metrics  the selection, by panel
   * @param {Object<string, Object<string, string>>} values  the typed values, by storeKey
   * @param {number} digits  significant digits for numbers in a message
   * @param {{pick: ?number, typing: ?{slot: number, field: string}}} [options]
   *   `pick` which one, from the narrowest, where several lognormals fit;
   *   `typing` the field someone is typing in, where "2e" is a number on its
   *   way and in any other no number
   * @returns {{stats: ?Object, solutions: ?Object[], pick: ?number, error: ?string,
   *   bad: ?Array<{slot: number, field: string}>, missing: ?Array<{slot: number, field: string}>,
   *   partial: ?boolean, data: ?Object}}
   */
  function resolve(metrics, values, digits, options = {}) {
    const slots = slotMetrics(metrics);
    const text = (slot, field) => {
      const store = values[storeKey(slots[slot - 1], slot)];
      return store && store[field] !== undefined ? String(store[field]) : '';
    };
    if (slots[0] === 'data') {
      const method = text(1, 'data_method');
      return resolveData(text(1, 'data'), FIT_METHODS.includes(method) ? method : 'MLE', text(1, 'data_comma'));
    }
    if (!slots[0]) return { missing: [{ slot: 1, field: '' }] };

    const args = {}, missing = [], where = {};
    let partial = false;
    for (const [key, slot, field] of fieldsOf(slots)) {
      const typed = text(slot, field), got = LognNumber.read(typed, kindOf(key));
      const name = NAMES[slots[0] === 'minmax' && key === 'p' ? 'coverage' : key];
      where[key] = { slot, field };
      if (got.state === 'empty') { missing.push({ slot, field }); continue; }
      if (got.state === 'partial' && options.typing && options.typing.slot === slot && options.typing.field === field) { partial = true; missing.push({ slot, field }); continue; }
      const error = got.state !== 'number' ? `${name}: “${typed.trim()}” is not a number.` : argumentError(key, got.value, name);
      if (error) return { error, bad: [where[key]] };
      args[key] = got.value;
    }
    if (!slots[1] && slots[0] !== 'minmax') missing.push({ slot: 2, field: '' });
    if (missing.length) return partial ? { missing, partial } : { missing };

    if (args.p1 !== undefined && args.p1 === args.p2) {
      return { error: 'The two percentiles must differ.', bad: [where.p2] };
    }
    const found = solutions(args);
    if (!found.length) {
      const [key, message] = noFit(args, digits);
      return { error: message || 'These two numbers are too far apart for the page to work with.', bad: key ? [where[key]] : [] };
    }
    const all = found.map(([mu, sigma]) => statsFrom(mu, sigma));
    const pick = Math.min(Math.max(0, Math.trunc(options.pick) || 0), all.length - 1);
    return { stats: all[pick], solutions: all, pick };
  }

  /* ---- A product of distributions ----------------------------------------------- */

  const SUM = 'A sum or a difference of lognormals is no lognormal: use ×, / and powers.';

  /**
   * An expression of letters, numbers, × and /, powers, brackets and sqrt:
   * the power of each letter and the logarithm of the number they are
   * multiplied by.
   *
   * @param {string} text
   * @param {function(string): string} [letterOf]  the letter of the
   *   distribution that has this name, or '', for the message
   * @returns {{powers: ?Object<string, number>, lnConstant: ?number, readAs: ?number[], error: ?string, unfinished: ?boolean, empty: ?boolean}}
   *   `readAs` the numbers written with marks of their own, 1 000 and 1,5;
   *   `unfinished` with an error at the end of the text, which more of it can put right
   */
  function parseProduct(text, letterOf = () => '') {
    const s = LognNumber.plainMinus(String(text || '')).replace(/\*\*/g, '^'), readAs = [];
    if (!s.trim()) return { empty: true };
    let at = 0;
    const fail = (message) => { throw new SyntaxError(message); };
    const blank = () => { while (/\s/.test(s[at] || '')) at++; };
    const take = (pattern) => {
      blank();
      const m = pattern.exec(s.slice(at));
      if (m) at += m[0].length;
      return m;
    };
    /* 2E3 is a number, 2E a 2 and the letter E */
    const NUMBER = /^(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:[eE][+-]?\d+)?(?![.,\d])/;
    /* 1 000, 1,000.5, 1.000,5 and 1,000,000, as in a field */
    const MARKED = /^\d{1,3}(?:[ \u00a0\u2007\u2009\u202f'’.,]\d{3}(?!\d))+(?:[.,]\d+)?(?:[eE][+-]?\d+)?(?![.,\d])/;
    const number = (m) => Number(m[0].replace(',', '.'));
    const rest = () => { blank(); return s.slice(at); };

    function power() {
      const signed = () => {
        const minus = take(/^[+-]/), m = take(NUMBER);
        if (!m) fail('A power is a number, such as A^2 or A^-1.');
        return (minus && minus[0] === '-' ? -1 : 1) * number(m);
      };
      if (!take(/^\(/)) return signed();
      let value = signed();
      if (take(/^[/÷]/)) value /= signed();
      if (!take(/^\)/)) fail('A power is a number, such as A^2 or A^(1/2).');
      return value;
    }
    const raise = (v, n) => ({ powers: Object.fromEntries(Object.entries(v.powers).map(([k, p]) => [k, p * n])), lnConstant: v.lnConstant * n });
    const times = (a, b, sign) => {
      const powers = { ...a.powers };
      for (const [k, p] of Object.entries(b.powers)) powers[k] = (powers[k] || 0) + sign * p;
      return { powers, lnConstant: a.lnConstant + sign * b.lnConstant };
    };

    function base() {
      let m;
      if (take(/^\(/)) {
        const inside = product();
        if (!take(/^\)/)) fail('A bracket is not closed.');
        return inside;
      }
      if ((m = take(/^(?:sqrt|√)/i))) {
        if (m[0] !== '√' && !/^\s*\(/.test(s.slice(at))) fail('Write sqrt with brackets, such as sqrt(A*B).');
        return raise(base(), .5);
      }
      if ((m = take(MARKED) || take(NUMBER))) {
        const { state, value } = LognNumber.read(m[0]);
        if (state !== 'number') fail(`“${m[0]}” is not a number.`);
        if (!(value > 0)) fail('The number in a product must be above 0.');
        if (Number(m[0]) !== value) readAs.push(value);
        return { powers: {}, lnConstant: Math.log(value) };
      }
      if ((m = take(/^\p{L}[\p{L}\p{N}_]*/u))) {
        if (/^[A-Ha-h]$/.test(m[0])) return { powers: { [m[0].toUpperCase()]: 1 }, lnConstant: 0 };
        const letter = letterOf(m[0]);
        fail(letter ? `Write ${letter} for “${m[0]}”: a product names a distribution by its letter.`
          : `“${m[0]}” is no distribution: a product names each by its letter, such as A.`);
      }
      if (/^[+-]/.test(rest())) fail(SUM);
      return fail(rest() ? `“${rest()[0]}” cannot stand here.` : 'The product is not finished.');
    }
    function factor() {
      let v = base();
      while (take(/^\^/)) v = raise(v, power());
      return v;
    }
    function product() {
      let v = factor();
      for (;;) {
        const m = take(/^(?:[*×·⋅/÷]|[xX](?![\p{L}\p{N}]))/u);
        if (!m) return v;
        v = times(v, factor(), /[/÷]/.test(m[0]) ? -1 : 1);
      }
    }
    try {
      const v = product();
      if (/^[+-]/.test(rest())) fail(SUM);
      if (/^\)/.test(rest())) fail('There is a bracket too many.');
      if (rest()) fail(`Write × or / before “${rest().slice(0, 12)}”.`);
      if (!Object.keys(v.powers).length) fail('Name a distribution by its letter, such as A × B.');
      return { ...v, readAs };
    } catch (error) {
      if (error instanceof SyntaxError) return { error: error.message, unfinished: !rest() };
      throw error;
    }
  }

  /**
   * What each distribution of the page comes to, in their order: resolve()
   * for each, with those that are products of others worked out from them.
   *
   * The factors are taken as independent, so that ln of the product has the
   * sum of the means, each times its power, and the sum of the variances,
   * each times its power squared. A product that names another product is
   * taken apart into the distributions that one is made of, so a factor
   * that comes in twice counts as the same variable: A·B/B is A.
   *
   * A product's outcome has `product`: the number they are multiplied by
   * and, for each distribution it is made of, its power and the share of σ²
   * it brings.
   *
   * @param {Array<{letter: string, name: ?string, metrics: string[],
   *   values: Object, pick: ?number}>} list
   * @param {number} digits
   * @param {{typing: ?{letter: string, slot: number, field: string}}} [options]
   *   the field someone is typing in
   */
  function resolveAll(list, digits, options = {}) {
    const typingIn = (letter) => (options.typing && options.typing.letter === letter ? options.typing : null);
    const byLetter = new Map(list.map((dist) => [dist.letter, dist]));
    const isProduct = (dist) => dist.metrics[0] === 'product';
    const called = (letter) => {
      const name = (byLetter.get(letter) || {}).name;
      return name && name.trim() && name.trim() !== letter ? `${letter} (${name.trim()})` : letter;
    };
    const letterOf = (name) => {
      const same = list.find((dist) => (dist.name || '').trim().toLowerCase() === name.toLowerCase());
      return same ? same.letter : '';
    };
    const textOf = (dist) => { const store = dist.values[storeKey('product', 1)]; return store ? store.product : ''; };
    const parsed = new Map(list.filter(isProduct).map((dist) => [dist.letter, parseProduct(textOf(dist), letterOf)]));
    const factorsOf = (letter) => Object.keys((parsed.get(letter) || {}).powers || {});
    /* Whether a distribution is made of another, by however many steps. */
    const madeOf = (letter, other, seen = new Set()) => factorsOf(letter).some((factor) => {
      if (factor === other) return true;
      if (seen.has(factor)) return false;
      seen.add(factor);
      return madeOf(factor, other, seen);
    });

    const plain = new Map();
    for (const dist of list) {
      if (!isProduct(dist)) plain.set(dist.letter, resolve(dist.metrics, dist.values, digits, { pick: dist.pick, typing: typingIn(dist.letter) }));
    }
    const at = [{ slot: 1, field: 'product' }];

    /* The distributions that are no products a product is made of, with the
       power of each, and the number. */
    function takeApart(letter) {
      const { powers, lnConstant } = parsed.get(letter);
      const out = { powers: {}, lnConstant };
      for (const [factor, power] of Object.entries(powers)) {
        const inner = parsed.has(factor) ? takeApart(factor) : { powers: { [factor]: 1 }, lnConstant: 0 };
        for (const [k, p] of Object.entries(inner.powers)) out.powers[k] = (out.powers[k] || 0) + p * power;
        out.lnConstant += inner.lnConstant * power;
      }
      return out;
    }

    const outcomes = new Map();
    function outcome(letter) {
      if (outcomes.has(letter)) return outcomes.get(letter);
      const result = parsed.has(letter) ? productOutcome(letter) : plain.get(letter);
      outcomes.set(letter, result);
      return result;
    }
    function productOutcome(letter) {
      const own = parsed.get(letter);
      if (own.empty) return { missing: at };
      if (own.unfinished && typingIn(letter)) return { missing: at, partial: true };
      if (own.error) return { error: own.error, bad: at };
      for (const factor of factorsOf(letter)) {
        if (factor === letter) return { error: `${called(letter)} cannot be made from itself.`, bad: at };
        if (!byLetter.has(factor)) return { error: `There is no distribution ${factor} on the page.`, bad: at };
        if (madeOf(factor, letter)) return { error: `${called(factor)} is itself made from ${called(letter)}.`, bad: at };
      }
      for (const factor of factorsOf(letter)) {
        if (!outcome(factor).stats) return { error: `${called(factor)}, which it is made from, has no distribution yet.`, bad: [] };
      }
      const { powers, lnConstant } = takeApart(letter);
      let mu = lnConstant, s = 0;
      const terms = Object.entries(powers).map(([factor, power]) => {
        const stats = outcome(factor).stats, part = (power * stats.sigma) ** 2;
        mu += power * stats.mu; s += part;
        return { letter: factor, power, part };
      });
      const sigma = Math.sqrt(s);
      if (!Number.isFinite(mu) || !Number.isFinite(sigma)) return { error: 'This product is too large or too small for the page to work with.', bad: at };
      const stats = statsFrom(mu, sigma);
      return {
        stats, solutions: [stats], pick: 0,
        product: { constant: Math.exp(lnConstant), terms: terms.map(({ letter: factor, power, part }) => ({ letter: factor, power, share: s > 0 ? part / s : 0 })) },
      };
    }
    return list.map((dist) => outcome(dist.letter));
  }

  return Object.freeze({
    norminv, normpdf, logninv, logncdf, lognpdf, linspace, zOf,
    METRIC_FIELD, STAT_OF_FIELD, SLOT_COUNT, FIT_METHODS, NAMES,
    pairAllowed, slotMetrics, choose, storeKey, metricOfKey, kindOf,
    fitData, fitBelow, stepCdf, ksDistance, andersonDarling,
    below, above, between, percentile,
    solutions, statsFrom, format, formatLimit, resolve, parseProduct, resolveAll,
  });
}));
