/* ==========================================================================
   logn.html: THE DISTRIBUTION WRITTEN FOR OTHER PROGRAMS

   One lognormal as the text each program takes: its density, the share
   below a value, a percentile and random values. What the programs call by
   the same name is not the same number -- the mean and the standard
   deviation of ln x, the median, the arithmetic mean, a precision -- which
   is what goes wrong when it is done by hand. Each form is as the program's
   own documentation gives it; logn/tests/test-code.mjs checks them, and
   runs those for Python. It is LognCode in the browser and has nothing of
   the page in it.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory(root.LognNumber);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.LognCode = api;
}(typeof self !== 'undefined' ? self : this, function (LognNumber) {
  'use strict';

  const DENSITY = 'Density at x', BELOW = 'Share below x', PERCENTILE = '95th percentile', RANDOM = 'Random values';

  /*
    Each program: its name, its lines and what to know about them. The lines
    get the statistics, a number writer and, for a spreadsheet, the mark
    between arguments: a semicolon where the decimal mark is a comma.
  */
  const PROGRAMS = [
    {
      id: 'excel', name: 'Excel', sheet: true,
      note: 'mean and standard_dev in these functions are μ and σ, those of ln x. x is taken from cell A1. An Excel in another language has its own names for the functions.',
      lines: (s, n, sep) => [
        [DENSITY, `=LOGNORM.DIST(A1${sep}${n(s.mu)}${sep}${n(s.sigma)}${sep}FALSE)`],
        [BELOW, `=LOGNORM.DIST(A1${sep}${n(s.mu)}${sep}${n(s.sigma)}${sep}TRUE)`],
        [PERCENTILE, `=LOGNORM.INV(${n(0.95)}${sep}${n(s.mu)}${sep}${n(s.sigma)})`],
        ['A random value', `=LOGNORM.INV(RAND()${sep}${n(s.mu)}${sep}${n(s.sigma)})`],
      ],
    },
    {
      id: 'scipy', name: 'Python, SciPy',
      note: 'SciPy calls σ the shape, s, and takes the median e^μ as the scale; loc stays 0.',
      lines: (s, n) => {
        const d = `lognorm(s=${n(s.sigma)}, scale=${n(s.median)})`;
        return [['To begin with', 'from scipy.stats import lognorm'], [DENSITY, `${d}.pdf(x)`], [BELOW, `${d}.cdf(x)`], [PERCENTILE, `${d}.ppf(0.95)`], [RANDOM, `${d}.rvs(size=1000)`]];
      },
    },
    {
      id: 'numpy', name: 'Python, NumPy',
      note: 'mean and sigma are μ and σ, those of ln x.',
      lines: (s, n) => [['To begin with', 'import numpy as np'], [RANDOM, `np.random.default_rng().lognormal(mean=${n(s.mu)}, sigma=${n(s.sigma)}, size=1000)`]],
    },
    {
      id: 'r', name: 'R',
      note: 'meanlog and sdlog are μ and σ.',
      lines: (s, n) => {
        const both = `meanlog = ${n(s.mu)}, sdlog = ${n(s.sigma)}`;
        return [[DENSITY, `dlnorm(x, ${both})`], [BELOW, `plnorm(x, ${both})`], [PERCENTILE, `qlnorm(0.95, ${both})`], [RANDOM, `rlnorm(1000, ${both})`]];
      },
    },
    {
      id: 'matlab', name: 'MATLAB',
      note: 'With the Statistics and Machine Learning Toolbox. mu and sigma are μ and σ.',
      lines: (s, n) => [
        [DENSITY, `lognpdf(x, ${n(s.mu)}, ${n(s.sigma)})`], [BELOW, `logncdf(x, ${n(s.mu)}, ${n(s.sigma)})`],
        [PERCENTILE, `logninv(0.95, ${n(s.mu)}, ${n(s.sigma)})`], [RANDOM, `lognrnd(${n(s.mu)}, ${n(s.sigma)}, 1000, 1)`],
      ],
    },
    {
      id: 'julia', name: 'Julia',
      note: 'With the package Distributions. The two arguments are μ and σ.',
      lines: (s, n) => {
        const d = `LogNormal(${n(s.mu)}, ${n(s.sigma)})`;
        return [['To begin with', 'using Distributions'], [DENSITY, `pdf(${d}, x)`], [BELOW, `cdf(${d}, x)`], [PERCENTILE, `quantile(${d}, 0.95)`], [RANDOM, `rand(${d}, 1000)`]];
      },
    },
    {
      id: 'mathematica', name: 'Mathematica',
      note: 'The two arguments are μ and σ.',
      lines: (s, n) => {
        /* 1e-7 would be e less 7 */
        const m = (v) => n(v).replace('e', '*^').replace('^+', '^');
        const d = `LogNormalDistribution[${m(s.mu)}, ${m(s.sigma)}]`;
        return [[DENSITY, `PDF[${d}, x]`], [BELOW, `CDF[${d}, x]`], [PERCENTILE, `InverseCDF[${d}, 0.95]`], [RANDOM, `RandomVariate[${d}, 1000]`]];
      },
    },
    {
      id: 'stan', name: 'Stan',
      note: 'The two arguments are μ and σ, those of ln x: a standard deviation, not a precision.',
      lines: (s, n) => [['In the model', `x ~ lognormal(${n(s.mu)}, ${n(s.sigma)});`], ['A random value', `lognormal_rng(${n(s.mu)}, ${n(s.sigma)})`]],
    },
    {
      id: 'bugs', name: 'BUGS and JAGS',
      note: 'The second argument is the precision, 1/σ², not σ.',
      lines: (s, n) => [['In the model', `x ~ dlnorm(${n(s.mu)}, ${n(1 / s.sigma ** 2)})`]],
    },
    {
      id: 'risk', name: '@RISK', sheet: true,
      note: 'Two functions: RiskLognorm2 takes μ and σ, those of ln x, and RiskLognorm the arithmetic mean and standard deviation. They give the same distribution.',
      lines: (s, n, sep) => [['From μ and σ', `=RiskLognorm2(${n(s.mu)}${sep}${n(s.sigma)})`], ['From mean and sd', `=RiskLognorm(${n(s.mean)}${sep}${n(s.sd)})`]],
    },
    {
      id: 'kompartment', name: 'Kompartment',
      note: 'The PDF of a parameter, in either form: gm and gsd are the geometric mean and standard deviation, mean and sd the arithmetic ones.',
      lines: (s, n) => [['From gm and gsd', `logn(gm=${n(s.median)},gsd=${n(s.gsd)})`], ['From mean and sd', `logn(mean=${n(s.mean)},sd=${n(s.sd)})`]],
    },
  ];

  /** The programs, for a list to choose from. */
  const list = PROGRAMS.map(({ id, name }) => Object.freeze({ id, name }));

  /**
   * The lines for one program.
   *
   * @param {string} id
   * @param {Object} stats  the distribution's statistics, as LognModel.statsFrom gives them
   * @param {{comma: ?boolean}} [options]  whether a spreadsheet has the
   *   decimal comma; the other programs always have the point
   * @returns {?{note: string, lines: Array<{what: string, code: string}>}}
   *   null for no such program, or no spread, which no program has as a
   *   lognormal, or numbers past what a double holds
   */
  function lines(id, stats, options = {}) {
    const program = PROGRAMS.find((p) => p.id === id);
    if (!program || !stats || !(stats.sigma > 0)) return null;
    const comma = !!(program.sheet && options.comma);
    let whole = true;
    const n = (v) => {
      const text = LognNumber.write(v);
      if (!text) whole = false;
      return comma ? text.replace('.', ',') : text;
    };
    const out = program.lines(stats, n, comma ? '; ' : ', ').map(([what, code]) => ({ what, code }));
    return whole ? { note: program.note, lines: out } : null;
  }

  /**
   * The distribution in words, for a report.
   *
   * @param {Object} stats
   * @param {function(number): string} number  a number as the results write it
   * @param {string} [unit]
   */
  function sentence(stats, number, unit) {
    const u = unit ? ` ${unit}` : '';
    /* with very much spread these are past what a number can be */
    const arithmetic = Number.isFinite(stats.mean) && Number.isFinite(stats.sd) ? `arithmetic mean ${number(stats.mean)}${u}, standard deviation ${number(stats.sd)}${u}; ` : '';
    return `Lognormal distribution with geometric mean ${number(stats.median)}${u} and geometric standard deviation ${number(stats.gsd)}`
      + ` (${arithmetic}μ = ${number(stats.mu)} and σ = ${number(stats.sigma)} for the natural logarithm).`;
  }

  return Object.freeze({ list, lines, sentence });
}));
