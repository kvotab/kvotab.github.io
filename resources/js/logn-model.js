/* ==========================================================================
   logn.html: THE LOGNORMAL ARITHMETIC

   What the page works out, and nothing of how it shows it: the metrics and
   which of them go together, the panel each one fills, what the values typed
   into those panels amount to, μ and σ from any pair of metrics, the fits to
   a data set, and every statistic from μ and σ. resources/js/logn-ui.js draws
   it, and resources/tests/logn/test-model.mjs checks it under Node.

   It runs on erf.js (erfc, erfcinv), which the page loads first, and is
   LognModel in the browser. The formulas are written as the page has always
   evaluated them: another order of the same operations can move a result in
   its last digit.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root.erfc, root.erfcinv);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LognModel = api;
}(typeof self !== 'undefined' ? self : this, function (erfc, erfcinv) {
  'use strict';

  /* ---- The normal and the lognormal distribution ------------------------ */

  function norminv(mu, sigma, p) { return -Math.sqrt(2) * erfcinv(2 * p) * sigma + mu; }
  function normpdf(mu, sigma, x) { return Math.exp(-.5 * ((x - mu) / sigma) ** 2) / (Math.sqrt(2 * Math.PI) * sigma); }
  function logninv(mu, sigma, p) { return Math.exp(sigma * (-Math.sqrt(2) * erfcinv(2 * p)) + mu); }
  function logncdf(mu, sigma, x) { return .5 * erfc(-(Math.log(x) - mu) / sigma / Math.sqrt(2)); }
  function lognpdf(mu, sigma, x) { return Math.exp(-.5 * ((Math.log(x) - mu) / sigma) ** 2) / (x * Math.sqrt(2 * Math.PI) * sigma); }
  function linspace(start, stop, n) { const step = (stop - start) / (n - 1); return Array.from({ length: n }, (_, i) => start + i * step); }

  /* ---- The metrics -------------------------------------------------------- */

  /* The field a metric's panel holds its one number in. percentile, min/max
     and data have panels of several fields, read where they are used. */
  const METRIC_FIELD = Object.freeze({
    mu: 'mu', GM: 'GM', mean: 'mean', mode: 'mode', sigma: 'sigma',
    SD: 'SD', GSD: 'GSD', CV: 'CV', error: 'error_factor',
  });
  /* The metrics μ and σ can rebuild, which are those of one number. */
  const REBUILDABLE = new Set(Object.keys(METRIC_FIELD));
  /* The statistic (statsFrom's key) each such field's number is. */
  const STAT_OF_FIELD = Object.freeze({
    mu: 'mu', sigma: 'sigma', mean: 'mean', GM: 'median', mode: 'mode',
    SD: 'sd', GSD: 'gsd', CV: 'cv', error_factor: 'error_factor',
  });

  /* How many panels a distribution can fill. */
  const SLOT_COUNT = 2;

  /* A data set and a min/max interval each fix a distribution on their own,
     so neither goes with anything. */
  const ALONE = new Set(['data', 'minmax']);
  /* The pairs not offered: gm is e^μ; σ, gsd, CV and the error factor each
     fix σ; and the page has no formula for sd with any of those, nor with
     the mode or a percentile. */
  const NOT_OFFERED = [
    ['mu', 'GM'],
    ['sigma', 'GSD'], ['sigma', 'CV'], ['sigma', 'error'], ['GSD', 'CV'], ['GSD', 'error'], ['CV', 'error'],
    ['SD', 'sigma'], ['SD', 'GSD'], ['SD', 'CV'], ['SD', 'error'], ['SD', 'mode'], ['SD', 'percentile'],
  ];

  /** Whether two different metrics can be chosen together. */
  function pairAllowed(a, b) {
    if (!a || !b) return true;
    if (ALONE.has(a) || ALONE.has(b)) return false;
    return !NOT_OFFERED.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  }

  /*
    Which metric each panel slot shows, for a given selection.

    This is the one place that decides it. The panels, the value store and
    the computation all read it, so a panel can no longer show an input that
    the computation does not look at -- which is what made "data + percentile"
    offer five fields and then produce nothing.
  */
  function slotMetrics(metrics) {
    /* A data set is fitted to a distribution of its own, so it fills the
       first panel and admits nothing beside it. */
    if (metrics.includes('data')) return ['data', null];
    const slots = [metrics[0] || null, metrics[1] || null];
    /* One percentile does not fix a distribution, so it claims both slots
       and the pair of points is fitted. */
    if (!slots[1] && metrics[0] === 'percentile') slots[1] = 'percentile';
    return slots;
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

  /* The positive numbers in pasted text: anything else is left out. */
  function parseData(text) {
    return String(text || '').split(/[\s,;]+/).map(Number).filter((n) => !Number.isNaN(n) && n > 0);
  }

  /* μ and σ fitted to positive values: by maximum likelihood, the mean and
     the standard deviation of ln x; by the method of moments ('MOM'), from
     the mean and the variance of x. Both divide by n. */
  function fitData(values, method) {
    const n = values.length;
    if (method === 'MOM') {
      const mean = values.reduce((a, b) => a + b, 0) / n;
      const v = values.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
      const sigma = Math.sqrt(Math.log(1 + v / (mean * mean)));
      return { mu: Math.log(mean) - sigma * sigma / 2, sigma };
    }
    const logs = values.map((v) => Math.log(v));
    const mu = logs.reduce((a, b) => a + b, 0) / n;
    return { mu, sigma: Math.sqrt(logs.reduce((a, b) => a + (b - mu) ** 2, 0) / n) };
  }

  /* The largest distance between the fitted CDF and the step CDF of the
     values, taken at the top of each step. */
  function ksDistance(values, mu, sigma) {
    const sorted = values.slice().sort((a, b) => a - b);
    let ks = 0;
    for (let i = 0; i < sorted.length; i++) {
      ks = Math.max(ks, Math.abs((i + 1) / sorted.length - logncdf(mu, sigma, sorted[i])));
    }
    return ks;
  }

  /* ---- μ and σ from the metrics --------------------------------------------- */

  /* Why two percentile points fix no distribution, or ''. */
  function percentilePairError(p1, x1, p2, x2) {
    if (![p1, x1, p2, x2].every(Number.isFinite)) return 'Please provide two complete percentile/value pairs.';
    if (p1 <= 0 || p1 >= 100 || p2 <= 0 || p2 >= 100) return 'Percentiles must be greater than 0 and less than 100.';
    if (x1 <= 0 || x2 <= 0) return 'Percentile values must be positive.';
    if (Math.abs(p1 - p2) < 1e-9) return 'The two percentile probabilities must be different.';
    if (Math.abs(x1 - x2) <= Math.max(1, Math.abs(x1), Math.abs(x2)) * 1e-12) return 'Different percentiles must have different values.';
    if ((p2 - p1) * (x2 - x1) <= 0) return 'The value for the higher percentile must be greater than the value for the lower percentile.';
    return '';
  }

  /*
    μ and σ from the arguments one pair of metrics amounts to, in closed form;
    undefined where they do not fix them. The keys are the fields' (mu, GM,
    mean, mode, sigma, SD, GSD, CV, error_factor; p and x for one percentile
    point, p1, x1, p2, x2 for two; min, max and p for an interval), already
    checked one by one.
  */
  function solve(args) {
    const has = (k) => Object.prototype.hasOwnProperty.call(args, k);
    let mu, sigma;
    if ((has('p1') || has('x1')) && (has('p2') || has('x2'))) {
      const z1 = norminv(0, 1, args.p1 / 100), z2 = norminv(0, 1, args.p2 / 100);
      sigma = Math.log(args.x1 / args.x2) / (z1 - z2); mu = Math.log(args.x1) - z1 * sigma;
      return [mu, sigma];
    }
    if (has('min') && has('max') && has('p')) {
      const p = (1 - args.p / 100) / 2, z1 = norminv(0, 1, p), z2 = norminv(0, 1, 1 - p);
      sigma = Math.log(args.min / args.max) / (z1 - z2); mu = Math.log(args.min) - z1 * sigma;
      return [mu, sigma];
    }
    if (has('sigma')) sigma = args.sigma;
    if (has('GSD')) sigma = Math.log(args.GSD);
    if (has('CV')) sigma = Math.sqrt(Math.log(args.CV ** 2 + 1));
    if (has('error_factor')) sigma = Math.log(args.error_factor) / 1.645;
    if (has('mu') || has('GM')) {
      mu = has('GM') ? Math.log(args.GM) : args.mu;
      if (has('mean')) sigma = Math.sqrt((Math.log(args.mean) - mu) * 2);
      else if (has('mode')) sigma = Math.sqrt(mu - Math.log(args.mode));
      else if (has('x') && has('p')) sigma = (mu - Math.log(args.x)) / -norminv(0, 1, args.p / 100);
      else if (has('SD')) sigma = Math.sqrt(Math.log((1 + Math.sqrt(1 + 4 * args.SD ** 2 / Math.exp(2 * mu))) / 2));
      return [mu, sigma];
    }
    if (has('mean')) {
      if (has('mode')) sigma = Math.sqrt(2 * Math.log(args.mean / args.mode) / 3);
      else if (has('x') && has('p')) sigma = norminv(0, 1, args.p / 100) + Math.sqrt(norminv(0, 1, args.p / 100) ** 2 + 2 * Math.log(args.mean / args.x));
      else if (has('SD')) sigma = Math.sqrt(Math.log(args.SD ** 2 / args.mean ** 2 + 1));
      mu = Math.log(args.mean) - sigma ** 2 / 2;
      return [mu, sigma];
    }
    if (has('mode')) {
      if (has('p') && has('x')) { const zp = norminv(0, 1, args.p / 100); sigma = (-zp + Math.sqrt(zp ** 2 + 4 * Math.log(args.x / args.mode))) / 2; }
      mu = Math.log(args.mode) + sigma ** 2;
      return [mu, sigma];
    }
    if (has('p') && has('x')) { mu = Math.log(args.x) + sigma * Math.sqrt(2) * erfcinv(2 * args.p / 100); return [mu, sigma]; }
    return [undefined, undefined];
  }

  /** Every statistic the page shows, from the two parameters. */
  function statsFrom(mu, sigma) {
    const cv = Math.sqrt(Math.exp(sigma ** 2) - 1);
    const variance = (Math.exp(sigma ** 2) - 1) * Math.exp(2 * mu + sigma ** 2);
    return {
      mu, sigma,
      mean: Math.exp(mu + sigma ** 2 / 2),
      median: Math.exp(mu),
      mode: Math.exp(mu - sigma ** 2),
      variance, sd: Math.sqrt(variance),
      gsd: Math.exp(sigma), cv,
      skewness: cv ** 3 + 3 * cv,
      kurtosis: cv ** 8 + 6 * cv ** 6 + 15 * cv ** 4 + 16 * cv ** 2,
      entropy: (1 + Math.log(2 * Math.PI * sigma ** 2)) / 2 + mu,
      error_factor: Math.exp(sigma * 1.645),
      p5: logninv(mu, sigma, .05), p25: logninv(mu, sigma, .25),
      p50: Math.exp(mu),
      p75: logninv(mu, sigma, .75), p95: logninv(mu, sigma, .95),
    };
  }

  /* ---- Numbers as the results write them ----------------------------------- */

  /* To `digits` significant digits; from 0.0001 to under a million written
     out, otherwise in exponent notation with one digit fewer. */
  function format(v, digits) {
    if (v === undefined || v === null || !isFinite(v)) return '—';
    if (v === 0) return '0';
    const n = +v.toPrecision(digits);
    const abs = Math.abs(n);
    if (abs >= 0.0001 && abs < 1e6) return n.toString();
    return n.toExponential(digits - 2);
  }

  /* A limit v > 0 that a message gives for a typed value, written as
     format() writes it but rounded toward the values that pass: up for a
     least value, down for a greatest. Rounded to nearest, the number shown
     can be one the page refuses. Where format() would write exponent
     notation, with one digit fewer, it is rounded to that. */
  function formatLimit(v, digits, up) {
    const toward = (d) => {
      const [mantissa, exponent] = v.toExponential(d - 1).split('e');
      const m = Number(mantissa.replace('.', '')), e = Number(exponent) - d + 1;
      const n = Number(`${m}e${e}`);
      if (up ? n >= v : n <= v) return n;
      if (up) return Number(`${m + 1}e${e}`);
      /* below 10…0 comes 9…9, a place further down */
      return m === 10 ** (d - 1) ? Number(`${10 ** d - 1}e${e - 1}`) : Number(`${m - 1}e${e}`);
    };
    let n = toward(digits);
    if (!(n >= 0.0001 && n < 1e6)) n = toward(digits - 1);
    return format(n, digits);
  }

  /* ---- One distribution ------------------------------------------------------ */

  const MUST_BE_POSITIVE = ['sigma', 'SD', 'GSD', 'CV', 'error_factor', 'mean', 'GM', 'mode', 'x', 'x1', 'x2', 'min', 'max'];

  /*
    The arguments the typed values of a selection amount to, keyed as solve()
    reads them. An empty field is not an argument, wherever it is. A percentile
    in the first slot keeps the names p1 and x1, which its messages use, and is
    also p and x when another metric stands beside it.
  */
  function collectArgs(slots, number) {
    const [tab1, tab2] = slots;
    const args = {};
    const put = (key, value) => { if (value !== undefined) args[key] = value; };
    if (tab1 === 'percentile') {
      put('p1', number(1, 'p'));
      put('x1', number(1, 'x'));
      if (tab2 === 'percentile') {
        put('p2', number(2, 'p'));
        put('x2', number(2, 'x'));
      } else if (tab2) {
        const field = METRIC_FIELD[tab2];
        if (field) put(field, number(2, field));
        if (Number.isFinite(args.p1) && Number.isFinite(args.x1)) { args.p = args.p1; args.x = args.x1; }
      }
    } else if (tab1) {
      const field = METRIC_FIELD[tab1];
      if (field) put(field, number(1, field));
      if (tab2 === 'percentile') {
        put('p', number(2, 'p'));
        put('x', number(2, 'x'));
      } else if (tab2) {
        const field2 = METRIC_FIELD[tab2];
        if (field2) put(field2, number(2, field2));
      }
    }
    if (tab1 === 'minmax') {
      put('min', number(1, 'min'));
      put('max', number(1, 'max'));
      put('p', number(1, 'p'));
    }
    return args;
  }

  /* Why one argument cannot be, or ''. */
  function argumentError(key, value) {
    if (!isFinite(value)) return `Invalid value for ${key}`;
    if (MUST_BE_POSITIVE.includes(key) && value <= 0) return `${key} must be positive`;
    if (key === 'GSD' && value < 1) return 'GSD must be ≥ 1';
    if (key === 'error_factor' && value < 1) return 'Error factor must be ≥ 1';
    if ((key === 'p' || key === 'p1' || key === 'p2') && (value <= 0 || value >= 100)) {
      return 'Percentile must be greater than 0 and less than 100';
    }
    return '';
  }

  /*
    Why a pair given whole has no lognormal, the solver having found none,
    or ''. Two kinds of pair can have none:
      gm with a mean below it or a mode above it (with μ they are refused
      before solving);
      a percentile point, z = Φ⁻¹(p/100), with μ or gm on the wrong side of
      the median, or at P50, the median itself; with the mean above it at
      P50 and below, or above mean · e^(z²/2) higher up; with the mode below
      it at P50 and above, or below mode · e^(−z²/4) lower down.
    At each limit there is still a distribution. The median, the mean and
    the mode are written as the results write them; the two limits that are
    no statistic are rounded toward the values that pass, so that the number
    shown is taken when typed.
  */
  function noFit(args, digits) {
    const has = (key) => typeof args[key] === 'number';
    const number = (v) => format(v, digits);
    if (has('GM') && has('mean')) return `Mean cannot be below gm = ${number(args.GM)}`;
    if (has('GM') && has('mode')) return `Mode cannot be above gm = ${number(args.GM)}`;
    if (!has('p') || !has('x')) return '';
    const P = `P${args.p}`, z = norminv(0, 1, args.p / 100);
    if (has('mu') || has('GM')) {
      const [name, median] = has('GM') ? ['gm', args.GM] : ['e<sup>μ</sup>', Math.exp(args.mu)];
      if (z === 0) return `P50 is the median, which ${has('GM') ? 'gm' : 'μ'} already fixes: choose another percentile`;
      return `${P} cannot be ${z > 0 ? 'below' : 'above'} the median, ${name} = ${number(median)}`;
    }
    if (has('mean')) {
      if (z <= 0) return `${P} cannot be above the mean, ${number(args.mean)}`;
      return `${P} cannot be above ${formatLimit(args.mean * Math.exp(z * z / 2), digits, false)} when the mean is ${number(args.mean)}`;
    }
    if (has('mode')) {
      if (z >= 0) return `${P} cannot be below the mode, ${number(args.mode)}`;
      return `${P} cannot be below ${formatLimit(args.mode * Math.exp(-z * z / 4), digits, true)} when the mode is ${number(args.mode)}`;
    }
    return '';
  }

  /* A data set: its fit, or why there is none. `data` is there for any set
     of at least one value, the fit's KS distance once there is a fit. */
  function resolveData(values, method) {
    const data = values.length ? { values, n: values.length, method } : null;
    if (values.length < 2) return { error: 'Please provide at least two positive values.', data };
    const { mu, sigma } = fitData(values, method);
    const error = argumentError('mu', mu) || argumentError('sigma', sigma);
    if (error) return { error, data };
    data.ks = ksDistance(values, mu, sigma);
    return { stats: statsFrom(mu, sigma), data };
  }

  /**
   * What a distribution's typed values amount to: its statistics, a message
   * saying why they contradict each other or why no lognormal fits them, or
   * neither -- the ordinary state of a half-filled form, which is not an
   * error: the results are simply not shown yet.
   *
   * @param {string[]} metrics  the selection, in the order chosen
   * @param {Object<string, Object<string, string>>} values  the typed values, by storeKey
   * @param {number} digits  significant digits for numbers in a message
   * @returns {{stats: ?Object, error: ?string, data: ?{values: number[], n: number, method: string, ks: ?number}}}
   */
  function resolve(metrics, values, digits) {
    const slots = slotMetrics(metrics);
    const text = (slot, field) => {
      const metric = slots[slot - 1];
      const store = metric ? values[storeKey(metric, slot)] : undefined;
      const value = store ? store[field] : undefined;
      return value === undefined || value === '' ? undefined : String(value);
    };
    if (slots[0] === 'data') return resolveData(parseData(text(1, 'data')), text(1, 'data_method') || 'MLE');

    const args = collectArgs(slots, (slot, field) => {
      const value = text(slot, field);
      return value === undefined ? undefined : Number(value);
    });
    for (const key of Object.keys(args)) {
      const error = argumentError(key, args[key]);
      if (error) return { error };
    }
    if (typeof args.mu === 'number' && typeof args.mean === 'number' && Math.log(args.mean) <= args.mu)
      return { error: `Mean must exceed e<sup>μ</sup> = ${format(Math.exp(args.mu), digits)}` };
    if (typeof args.mu === 'number' && typeof args.mode === 'number' && args.mode >= Math.exp(args.mu))
      return { error: `Mode must be less than e<sup>μ</sup> = ${format(Math.exp(args.mu), digits)}` };
    if (typeof args.mean === 'number' && typeof args.mode === 'number' && args.mean <= args.mode)
      return { error: 'Mean must exceed mode' };
    if (typeof args.min === 'number' && typeof args.max === 'number' && args.min >= args.max)
      return { error: 'Min must be smaller than max' };
    if (slots[0] === 'percentile' && slots[1] === 'percentile') {
      const error = percentilePairError(args.p1, args.x1, args.p2, args.x2);
      if (error) return { error };
    }

    const [mu, sigma] = solve(args);
    /* σ = 0, a gsd or error factor of 1, is a distribution with no spread,
       and stays one. A σ below zero is no lognormal, nor is one that is no
       number: they are what a pair solves to that none fits (a percentile on
       the wrong side of μ, the mean or the mode gave σ < 0, and drawn it put
       P5 above P95), and noFit says why. Or the form is not filled in yet. */
    if (!(sigma >= 0) || !isFinite(sigma) || !isFinite(mu)) {
      const error = noFit(args, digits);
      return error ? { error } : {};
    }
    return { stats: statsFrom(mu, sigma) };
  }

  return Object.freeze({
    norminv, normpdf, logninv, logncdf, lognpdf, linspace,
    METRIC_FIELD, STAT_OF_FIELD, REBUILDABLE, SLOT_COUNT,
    pairAllowed, slotMetrics, storeKey, metricOfKey,
    parseData, fitData, ksDistance, percentilePairError, solve, statsFrom, format, formatLimit, resolve,
  });
}));
