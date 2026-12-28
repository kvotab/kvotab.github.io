/* ==========================================================================
   RTM.HTML: CASES WHOSE ANSWER IS KNOWN WITHOUT THE PAGE

   Each case is a model text and an answer that owes the page nothing: a
   formula somebody else has worked out, numbers that have been published, or
   PHREEQC itself. rtm/tests/test-cases.js runs them in Node, by the page's
   own solver, and says how far the two are apart. The text, the answer and
   how the two are compared are here and not in the test, so that whatever
   runs them elsewhere, a browser among it, has the same.

     CASES              the cases, in the order of the table: what each is,
                        where its answer is from, how far off it may be and why
     of(id)             one of them
     text(id, other)    its model text; `other`, settings to have in place of
                        its own, null for one to leave out
     opened(id)         the text as it is put in the page: with the answer
                        under <DATA>, which the charts draw as rings
     check(id, ask)     the case run and compared: { off, of, where }, the
                        largest difference, in what, and where. `ask` runs a
                        text, reads quantities of a run, and asks PHREEQC
     exact              the answers themselves, by what they are of

   HOW FAR OFF. A curve is compared at every stored point of the run, or in
   every cell at its end, and the largest difference is what counts, as a
   share of the highest value on that curve. A case that is counted
   otherwise says so (`counted`).

   THE LIMITS are for the settings the page comes with. A case without a grid
   is allowed a hundred times the relative tolerance of 1e-6. One with a grid
   is allowed what a grid of that many cells must cost, worked out here from
   the same numbers its text is written with, and rounded up to 1, 2 or 5
   times a power of ten; `why` says it in words.

   One global, RtmCases.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmCases = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------------------------------------------------------------------
     The answers
     --------------------------------------------------------------------- */
  /** What erfc(x) is of exp(-x²), for x of 2 and more: the continued fraction, which has every digit there. */
  function tail(x) {
    let f = 0;
    for (let k = 80; k >= 1; k--) f = (k / 2) / (x + f);
    return 1 / (Math.sqrt(Math.PI) * (x + f));
  }
  /** The complementary error function: by its series near 0, by its continued fraction beyond. */
  function erfc(x) {
    if (x < 0) return 2 - erfc(-x);
    if (x >= 2) return Math.exp(-x * x) * tail(x);
    let term = x;
    let sum = x;
    for (let n = 1; Math.abs(term) > 1e-18; n++) {
      term *= (-x * x) / n;
      sum += term / (2 * n + 1);
    }
    return 1 - (2 / Math.sqrt(Math.PI)) * sum;
  }
  /** exp(a) erfc(x), where the first can be too large for a number and the second too small for one. */
  const expErfc = (a, x) => (x >= 2 ? Math.exp(a - x * x) * tail(x) : Math.exp(a) * erfc(x));

  const exact = {
    erfc,
    expErfc,

    /** Of a chain in which each decays to the next at the rates k, the n-th (from 1) at time t, from one of the first alone. */
    chain(n, t, k) {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        let below = 1;
        for (let j = 0; j < n; j++) if (j !== i) below *= k[j] - k[i];
        sum += Math.exp(-k[i] * t) / below;
      }
      return k.slice(0, n - 1).reduce((a, b) => a * b, 1) * sum;
    },

    /** What is left of a0 where two of a kind meet: 2 A => B at the rate k [A]². */
    pairs: (t, k, a0 = 1) => a0 / (1 + 2 * k * a0 * t),

    /** Into a half-space from a face held at 1. */
    halfSpace: (x, t, D) => (t > 0 ? erfc(x / (2 * Math.sqrt(D * t))) : 0),

    /** Into a sheet as thick as L, one face held at 1 and the other closed: by its images while they are few, by Fourier's series after. */
    sheet(x, t, L, D) {
      if (!(t > 0)) return 0;
      const s = 2 * Math.sqrt(D * t);
      let sum = 0;
      if (s < L) {
        for (let n = 0; n < 6; n++) sum += (n % 2 ? -1 : 1) * (erfc((2 * n * L + x) / s) + erfc((2 * (n + 1) * L - x) / s));
        return sum;
      }
      for (let n = 0; n < 40; n++) {
        const k = ((2 * n + 1) * Math.PI) / (2 * L);
        sum += (4 / ((2 * n + 1) * Math.PI)) * Math.sin(k * x) * Math.exp(-D * k * k * t);
      }
      return 1 - sum;
    },

    /** Carried at v and spread by D, from an inlet held at 1. */
    heldInlet(x, t, v, D) {
      const s = 2 * Math.sqrt(D * t);
      return 0.5 * (erfc((x - v * t) / s) + expErfc((v * x) / D, (x + v * t) / s));
    },

    /** The same, from an inlet where the water brings 1 in and nothing else crosses. */
    fluxInlet(x, t, v, D) {
      const s = 2 * Math.sqrt(D * t);
      return 0.5 * erfc((x - v * t) / s) + Math.sqrt((v * v * t) / (Math.PI * D)) * Math.exp(-(((x - v * t) / s) ** 2))
        - 0.5 * (1 + (v * x) / D + (v * v * t) / D) * expErfc((v * x) / D, (x + v * t) / s);
    },

    /** From an inlet held at 1, held back R times by the solid, and decaying at the rate k in the water and on the solid alike. */
    heldBack(x, t, v, D, R, k) {
      const u = v * Math.sqrt(1 + (4 * k * R * D) / (v * v));
      const s = 2 * Math.sqrt((D * t) / R);
      return 0.5 * (expErfc(((v - u) * x) / (2 * D), (x - (u * t) / R) / s) + expErfc(((v + u) * x) / (2 * D), (x + (u * t) / R) / s));
    },

    /** Out of a crack that the water passes in tw, its wall aw to each volume of water, beside rock without end that takes in De. */
    crack: (t, tw, aw, De, porosity) => (t > tw ? erfc((aw * tw * Math.sqrt(De * porosity)) / (2 * Math.sqrt(t - tw))) : 0),

    /** At rest through layers [thickness, porosity, D] between 1 and 0: { at(x), through }. */
    layers(layers) {
      const held = layers.map(([thick, porosity, D]) => thick / (porosity * D));
      const through = 1 / held.reduce((a, b) => a + b, 0);
      return {
        through,
        at(x) {
          let c = 1;
          let from = 0;
          for (const [thick, porosity, D] of layers) {
            if (x <= from + thick) return c - (through * (x - from)) / (porosity * D);
            c -= (through * thick) / (porosity * D);
            from += thick;
          }
          return 0;
        },
      };
    },

    /** At rest between two faces: how much of the way from the inner to the outer is behind radius r. */
    cylinder: (r, a, b) => Math.log(r / a) / Math.log(b / a),
    sphere: (r, a, b) => (1 / a - 1 / r) / (1 / a - 1 / b),

    /** The pH of C of an acid with the constant K once `base` of a strong base is in it: where the charges balance, by halving. */
    titrated(base, C, K, Kw = 1e-14) {
      const wanted = (h) => (K * C) / (K + h) + Kw / h - h;
      let [lo, hi] = [0, 14];
      for (let i = 0; i < 60; i++) {
        const pH = (lo + hi) / 2;
        if (wanted(10 ** -pH) < base) lo = pH; else hi = pH;
      }
      return (lo + hi) / 2;
    },

    /**
     * A mineral, m of it to each volume of water, that clean water carries off as it comes: the water is at saturation, cs,
     * where the mineral still is. How far the front has come at time t, how fast it goes, and the length over which the
     * water behind it comes to saturation: { at, speed, over }.
     */
    front(t, v, D, cs, m) {
      const speed = (v * cs) / (m + cs);
      const over = D / (v - speed);
      return { at: speed * t + (speed / v) * over, speed, over };
    },
  };

  /* ---------------------------------------------------------------------
     A run read back, and what is compared of it
     --------------------------------------------------------------------- */
  const valueAt = (r, name, cell, i) => r.states[i * r.width + cell * r.model.stride * r.model.nspecies + r.model.species.indexOf(name)];
  /** Of a species in one cell at every stored point: [[time, value, answer]]. */
  const inTime = (r, name, answer, cell = 0) => Array.from(r.t, (t, i) => [t, valueAt(r, name, cell, i), answer(t)]);
  /** Of a species in every cell at the end. */
  const atEnd = (r, name, answer) => r.model.centres.map((x, c) => [x, valueAt(r, name, c, r.n - 1), answer(x)]);
  /** What crosses an end of the column at the end of the run. */
  function through(r, end) {
    const { constant, terms } = r.model.faces[end][0];
    return terms.reduce((sum, [k, w]) => sum + w * r.states[(r.n - 1) * r.width + k], constant);
  }
  const middle = (r) => r.model.centres;

  /** The largest difference over the curves of a case: { off, of, where }; one that is no number is beyond any limit. */
  function largest(curves) {
    let most = { off: -1, of: '', where: '' };
    for (const { of: what, pts, high, own, place } of curves) {
      const top = high || Math.max(...pts.map(([, , want]) => Math.abs(want)));
      for (const [at, got, want] of pts) {
        const d = Math.abs(got - want) / (own ? Math.abs(want) : top);
        const off = Number.isFinite(d) ? d : Infinity;
        if (off > most.off) most = { off, of: what, where: place ? place(at) : '' };
      }
    }
    return most;
  }

  /** The value at time t of a curve that is smooth in the logarithm of the time: through the four stored points about it. */
  function between(r, name, t) {
    let j = 1;
    while (j < r.n - 1 && r.t[j] < t) j++;
    const from = Math.max(1, Math.min(r.n - 4, j - 2));
    let sum = 0;
    for (let a = from; a < from + 4; a++) {
      let w = 1;
      for (let b = from; b < from + 4; b++) if (b !== a) w *= Math.log(t / r.t[b]) / Math.log(r.t[a] / r.t[b]);
      sum += w * valueAt(r, name, 0, a);
    }
    return sum;
  }

  /* ---------------------------------------------------------------------
     The cases
     --------------------------------------------------------------------- */
  /** Up to 1, 2 or 5 times a power of ten. */
  function roundUp(x) {
    const e = Math.floor(Math.log10(x));
    return Number(`${[1, 2, 5, 10].find((k) => k * 10 ** e >= x * (1 - 1e-12))}e${e}`);
  }
  /** Six figures of a number, as a text has them: 0.5, 6.4e-5, 3e5. */
  const six = (v) => (v && (Math.abs(v) < 1e-3 || Math.abs(v) >= 1e5) ? v.toExponential(5).replace(/\.?0*e\+?/, 'e') : String(Number(v.toPrecision(6))));
  /** Lines of numbers in columns. */
  const lined = (rows) => rows.map((row) => row.map((v) => six(v).padEnd(11)).join('  ').trimEnd()).join('\n');
  /** n places from a to b, as far apart as each other; or so in the logarithm. */
  const spread = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
  const spreadLog = (a, b, n) => Array.from({ length: n }, (_, i) => Number((a * (b / a) ** (i / (n - 1))).toPrecision(3)));
  const when = (unit) => (t) => `at ${Number(t.toPrecision(3))} ${unit}`;
  const where = (x) => `${Number((x * 1000).toPrecision(3))} mm in`;
  const radius = (x) => `at a radius of ${Number(x.toPrecision(3))} m`;

  const NO_GRID = 1e-4;
  const NO_GRID_WHY = 'There is no grid here. Each step of the solver may be off by the relative tolerance, one part in a million, and there '
    + 'are many steps: a hundred times that is allowed.';
  const AT_REST = 1e-6;
  const AT_REST_WHY = 'At rest the page has the flow exactly, on a grid of any size. What is left is the relative tolerance, one part in a million.';

  // The numbers of each case, once: its text, its answer and its limit are made of them.
  const CHAIN = [8.5484e-5, 0.13827, 5.0092e-3, 0];
  const CHAIN_NAMES = ['Pb210', 'Bi210', 'Po210', 'Pb206'];
  const PAIRS = { k: 0.3 };
  const ACID = { C: 0.01, logK: -4.76, base: 1e-4 };
  const HALF = { D: 1e-9, L: 0.1, T: 1e5, cells: 200 };
  const SHEET = { D: 8.64e-5, L: 0.1, T: 30, cells: 50 };
  const LAYERS = [[0.35, 0.43, 1e-3], [1, 0.2, 2e-2]];
  const ROUND = { a: 0.05, b: 2.15, porosity: 0.3, D: 0.01, inner: 1, outer: 0.2 };
  const CARRIED = { v: 0.1, D: 5e-3, L: 1, T: 3, cells: 200 };
  const INLET = { v: 1e-6, D: 2e-8, L: 1, T: 3e5, cells: 200 };
  const HELD = { v: 30, D: 60, R: 12, k: 0.024068, L: 200, T: 40, cells: 200 };
  const CRACK = { tw: 1, L: 100, aw: 2e4, De: 3.156e-6, porosity: 0.005, T: 50, cells: 50 };
  const FRONT = { v: 0.1, D: 1e-3, L: 0.2, m: 0.02, logK: -2.71, T: 12, cells: 50 };
  FRONT.cs = 10 ** FRONT.logK;

  /** What a scheme of second order costs: the square of a cell over the front's width, for each time the front moves by its own width. */
  function secondOrder({ L, cells, D, T, R = 1, v = 0 }) {
    const width = 2 * Math.sqrt((D * T) / R);
    return { width, wide: (width * cells) / L, moved: (v * T) / R / width, cost: Math.max(1, (v * T) / R / width) * (L / cells / width) ** 2 };
  }

  /**
   * Robertson's problem, by the time: A, B and C. The last row is the one published with the Test Set for IVP Solvers; the
   * ones before it were worked out with SciPy's Radau method at a relative tolerance of 1e-13.
   */
  const ROBERTSON = [
    [1, 0.966459737333, 3.074626578579e-5, 0.03350951640121],
    [1e2, 0.6172348823961, 6.153591274639e-6, 0.3827589640126],
    [1e4, 0.1073004285378, 4.800166972572e-7, 0.8926990914455],
    [1e6, 2.031483924974e-3, 8.142277783357e-9, 0.9979685079328],
    [1e8, 2.08241751218e-5, 8.32984142991e-11, 0.9999791757416],
    [1e11, 2.083340149701255e-8, 8.333360770334713e-14, 0.999999979166505],
  ];

  const CRANK = 'Crank, J., 1975. The Mathematics of Diffusion, 2nd edn. Clarendon Press, Oxford.';
  const GENUCHTEN = 'van Genuchten, M.Th., Alves, W.J., 1982. Analytical solutions of the one-dimensional convective-dispersive solute '
    + 'transport equation. Technical Bulletin 1661, U.S. Department of Agriculture, Washington, D.C.';

  /** The two cases at rest between an inner and an outer face: what differs is the shape and how the concentration goes with the radius. */
  const roundCase = (shape, { name, against, says, way, area }) => ({
    id: shape,
    group: 'Diffusion',
    name,
    title: `Diffusion ${name.toLowerCase()}`,
    what: `Between a face of ${ROUND.a * 100} cm radius held at ${ROUND.inner} and one of ${ROUND.b} m held at ${ROUND.outer}, on 7 cells, until nothing changes any more.`,
    against,
    source: CRANK,
    says,
    limit: AT_REST,
    why: AT_REST_WHY,
    settings: { MODE: 'transport', TIME_UNIT: 'year', GEOMETRY: shape, INNER_RADIUS: ROUND.a, LENGTH: 2.1, CELLS: 7, POROSITY: ROUND.porosity,
      DIFFUSION: 1, LEFT: 'dirichlet', RIGHT: 'dirichlet', TEND: 3000 },
    body: `<SPECIES>\nA   0   D=${ROUND.D}  left=${ROUND.inner}  right=${ROUND.outer}`,
    at: (r) => ROUND.inner + (ROUND.outer - ROUND.inner) * way(r, ROUND.a, ROUND.b),
    points() {
      return `radius  A\n${lined(spreadLog(ROUND.a, ROUND.b, 12).map((r) => [r, this.at(r)]))}`;
    },
    compare(r) {
      const flow = ROUND.porosity * ROUND.D * (ROUND.inner - ROUND.outer) * area(ROUND.a, ROUND.b);
      return [
        { of: 'the profile', pts: atEnd(r, 'A', this.at), place: radius },
        { of: 'what goes through', pts: ['left', 'right'].map((end) => [end, through(r, end), flow]), place: (end) => `at the ${end === 'left' ? 'inner' : 'outer'} face` },
      ];
    },
    view: { tab: 'profile', picked: ['A'], profile: { species: 'A', times: '3000', log: false } },
  });

  const CASES = [
    {
      id: 'chain',
      group: 'Reactions',
      name: 'A decay chain',
      what: 'Lead-210 to bismuth-210 to polonium-210 to lead-206, over 900 days.',
      against: 'Bateman’s solution',
      source: 'Bateman, H., 1910. The solution of a system of differential equations occurring in the theory of radio-active transformations. '
        + 'Proceedings of the Cambridge Philosophical Society 15, 423–427.',
      says: ['Lead-210 decays to bismuth-210, that to polonium-210, and that to lead-206, which is stable. The half-lives are 22.2 years, '
        + '5.013 days and 138.4 days.',
      'The n-th of a chain is k1 k2 … k(n-1) times the sum over i of exp(-ki t) over the product of (kj - ki), j being each of the others.'],
      limit: NO_GRID,
      why: NO_GRID_WHY,
      settings: { MODE: 'batch', TIME_UNIT: 'day', TEND: 900 },
      body: `<SPECIES>\n${CHAIN_NAMES.map((n, i) => `${n}   ${i ? 0 : 1}`).join('\n')}\n\n<REACTIONS>\n${
        CHAIN_NAMES.slice(1).map((n, i) => `${CHAIN_NAMES[i]} => ${n},  k = ${six(CHAIN[i])}`).join('\n')}`,
      points: () => `time  ${CHAIN_NAMES.join('  ')}\n${lined(spreadLog(1, 900, 14).map((t) => [t, ...CHAIN_NAMES.map((_, i) => exact.chain(i + 1, t, CHAIN))]))}`,
      compare: (r) => CHAIN_NAMES.map((name, i) => ({ of: name, pts: inTime(r, name, (t) => exact.chain(i + 1, t, CHAIN)), place: when('days') })),
      view: { tab: 'time', picked: CHAIN_NAMES, cell: 0, logT: true, logY: true, tMin: '0.5', yFrom: '1e-6' },
    },
    {
      id: 'pairs',
      group: 'Reactions',
      name: 'Two of a kind that meet',
      what: 'A reaction of second order, 2 A => B.',
      against: 'the rate law, integrated by hand',
      source: '1/[A] grows by 2 k in each unit of time, so [A] = 1/(1 + 2 k t) from [A] = 1. That is found in any book on reaction rates.',
      says: ['Two of A have to meet to make one B, so the rate goes with the square of A.', '[A] = 1/(1 + 2 k t), and [B] is half of what A has lost.'],
      limit: NO_GRID,
      why: NO_GRID_WHY,
      settings: { MODE: 'batch', TEND: 20 },
      body: `<SPECIES>\nA   1\nB   0\n\n<REACTIONS>\n2 A => B,  k = ${PAIRS.k}`,
      points: () => `time  A  B\n${lined(spread(0, 20, 11).map((t) => [t, exact.pairs(t, PAIRS.k), (1 - exact.pairs(t, PAIRS.k)) / 2]))}`,
      compare: (r) => [
        { of: 'A', pts: inTime(r, 'A', (t) => exact.pairs(t, PAIRS.k)), place: when('s') },
        { of: 'B', pts: inTime(r, 'B', (t) => (1 - exact.pairs(t, PAIRS.k)) / 2), place: when('s') },
      ],
      view: { tab: 'time', picked: ['A', 'B'], cell: 0, logT: false, logY: false },
    },
    {
      id: 'robertson',
      group: 'Reactions',
      name: 'Robertson’s problem',
      what: 'Three reactions whose rates are nine powers of ten apart, over 3,000 years: what solvers for such problems are tried on.',
      against: 'numbers that have been published',
      source: 'Robertson, H.H., 1966. The solution of a set of reaction rate equations. In: Walsh, J. (ed.), Numerical Analysis: An Introduction. '
        + 'Academic Press, London, 178–182. The numbers at the end: Mazzia, F., Magherini, C., 2008. Test Set for Initial Value Problem Solvers, release 2.4, '
        + 'problem ROBER. University of Bari, https://archimede.uniba.it/~testset. Those at five earlier times were worked out with SciPy’s '
        + 'Radau method at a relative tolerance of 1e-13.',
      says: ['Three reactions whose rate constants are nine powers of ten apart. B is made slowly and used up at once, so that there is never more than '
        + '0.004 % of it, and the run goes on for 100,000,000,000 seconds.'],
      counted: 'Each number is compared at six times, as a share of itself: of B there is less than one part in 10,000,000,000,000 at the end.',
      limit: NO_GRID,
      why: NO_GRID_WHY,
      settings: { MODE: 'batch', TEND: '1e11' },
      body: '<SPECIES>\nA   1\nB   0\nC   0\n\n<REACTIONS>\nA => B,           k = 0.04\nB + B => C + B,   k = 3e7\nB + C => A + C,   k = 1e4',
      points: () => `time  A  B  C\n${lined(ROBERTSON)}`,
      compare: (r) => ['A', 'B', 'C'].map((name, k) => ({ of: name, own: true, place: when('s'),
        pts: ROBERTSON.map((row) => [row[0], row[0] < r.t[r.n - 1] ? between(r, name, row[0]) : valueAt(r, name, 0, r.n - 1), row[k + 1]]) })),
      view: { tab: 'time', picked: ['A', 'B', 'C'], cell: 0, logT: true, logY: true, tMin: '1e-3', yFrom: '1e-14' },
    },
    {
      id: 'half-space',
      group: 'Diffusion',
      name: 'Into a thick layer',
      title: 'Diffusion into a thick layer',
      what: 'One face held at 1 for 100,000 s; the other, 10 cm away, is not felt.',
      against: 'the error function',
      source: `${CRANK} The chapter on infinite and semi-infinite media.`,
      says: ['A layer with nothing in it, one face held at 1. It is so thick that the far face makes no difference, as if there were none.',
        'c = erfc(x/(2 √(D t))).'],
      limit: roundUp(secondOrder(HALF).cost),
      why: `By the end the front has spread over ${six(secondOrder(HALF).width * 1000)} mm, which is ${six(secondOrder(HALF).wide)} cells. The error of this grid goes with the square of one `
        + `cell in ${six(secondOrder(HALF).wide)}, which is ${tenth(secondOrder(HALF).cost)}.`,
      settings: { MODE: 'transport', CELLS: HALF.cells, LENGTH: HALF.L, DIFFUSION: 1, LEFT: 'dirichlet', RIGHT: 'neumann', TEND: HALF.T },
      body: `<SPECIES>\nX   0   D=${HALF.D}  left=1`,
      points: () => [1e4, 3e4, 1e5].map((t) => `distance  X  at = ${six(t)}\n${lined(spread(0, 6 * Math.sqrt(HALF.D * t), 10)
        .map((x) => [x, exact.halfSpace(x, t, HALF.D)]))}`).join('\n\n'),
      compare: (r) => [{ of: 'X', pts: atEnd(r, 'X', (x) => exact.halfSpace(x, HALF.T, HALF.D)), place: where }],
      view: { tab: 'profile', picked: ['X'], profile: { species: 'X', times: '1e4, 3e4, 1e5', log: false } },
    },
    {
      id: 'sheet',
      group: 'Diffusion',
      name: 'Into a sheet',
      title: 'Diffusion into a sheet',
      what: 'One face held at 1, the other closed, 10 cm away: it fills up over 30 days.',
      against: 'Fourier’s series',
      source: `${CRANK} The chapter on diffusion in a plane sheet.`,
      says: ['A sheet with nothing in it, one face held at 1 and nothing crossing the other.',
        'c = 1 - the sum over n = 0, 1, 2 … of 4/((2n+1) π) sin(k x) exp(-D k² t), with k = (2n+1) π/(2 L).'],
      limit: roundUp(secondOrder(SHEET).cost),
      why: `What has come in spreads over ${six(Number((secondOrder(SHEET).width * 1000).toPrecision(3)))} mm in 30 days, which is ${Math.round(secondOrder(SHEET).wide)} cells. The error of this grid goes with the square of `
        + `one cell in ${Math.round(secondOrder(SHEET).wide)}, which is ${tenth(secondOrder(SHEET).cost)}.`,
      settings: { MODE: 'transport', TIME_UNIT: 'day', CELLS: SHEET.cells, LENGTH: SHEET.L, DIFFUSION: 1, LEFT: 'dirichlet', RIGHT: 'neumann', TEND: SHEET.T },
      body: `<SPECIES>\nX   0   D=${six(SHEET.D)}  left=1`,
      points: () => [3, 10, 30].map((t) => `distance  X  at = ${t}\n${lined(spread(0, SHEET.L, 11).map((x) => [x, exact.sheet(x, t, SHEET.L, SHEET.D)]))}`).join('\n\n'),
      compare: (r) => [{ of: 'X', pts: atEnd(r, 'X', (x) => exact.sheet(x, SHEET.T, SHEET.L, SHEET.D)), place: where }],
      view: { tab: 'profile', picked: ['X'], profile: { species: 'X', times: '3, 10, 30', log: false } },
    },
    {
      id: 'layers',
      group: 'Diffusion',
      name: 'Through two layers',
      title: 'Diffusion through two layers',
      what: `${LAYERS[0][0] * 100} cm of clay and 1 m of sand, held at 1 on one side and at 0 on the other, until nothing changes any more.`,
      against: 'resistances that add up',
      source: 'Fick’s first law: each layer resists by its thickness over its porosity times D, and in a row the resistances add up. '
        + 'What goes through is the difference between the two sides over their sum.',
      says: ['A layer of clay and one of sand, held at 1 on one side and at 0 on the other, long enough that nothing changes any more.',
        'What goes through is 1/(L1/(p1 D1) + L2/(p2 D2)), p being the porosity, and the concentration falls in a straight line in each layer.'],
      limit: AT_REST,
      why: AT_REST_WHY,
      settings: { MODE: 'transport', TIME_UNIT: 'year', CELLS: 27, LENGTH: 1.35, POROSITY: 'p', DIFFUSION: 1, LEFT: 'dirichlet', RIGHT: 'dirichlet', TEND: 2000 },
      body: `<SPECIES>\nA   0   D=Dp  left=1  right=0\n\n<PARAMETERS>\np    0-0.35m      ${LAYERS[0][1]}\np    0.35-1.35m   ${LAYERS[1][1]}\nDp   0-0.35m      ${
        LAYERS[0][2]}\nDp   0.35-1.35m   ${LAYERS[1][2]}`,
      points: () => `distance  A\n${lined([0, 0.075, 0.175, 0.275, 0.325, 0.375, 0.525, 0.725, 0.925, 1.125, 1.35].map((x) => [x, Number(exact.layers(LAYERS).at(x).toFixed(9))]))}`,
      compare(r) {
        const answer = exact.layers(LAYERS);
        return [
          { of: 'the profile', pts: atEnd(r, 'A', answer.at), place: where },
          { of: 'what goes through', pts: ['left', 'right'].map((end) => [end, through(r, end), answer.through]), place: (end) => `at the ${end} end` },
        ];
      },
      view: { tab: 'profile', picked: ['A'], profile: { species: 'A', times: '20, 200, 2000', log: false } },
    },
    roundCase('cylinder', {
      name: 'Out through a cylinder',
      against: 'the logarithm of the radius',
      says: ['A hollow cylinder, its inner face held at 1 and its outer at 0.2, long enough that nothing changes any more.',
        'How far the concentration has gone from the one to the other is ln(r/a)/ln(b/a), and what goes through a metre of it is 2 π p D times the difference over ln(b/a).'],
      way: exact.cylinder,
      area: (a, b) => (2 * Math.PI) / Math.log(b / a),
    }),
    roundCase('sphere', {
      name: 'Out through a sphere',
      against: 'one over the radius',
      says: ['A hollow sphere, its inner face held at 1 and its outer at 0.2, long enough that nothing changes any more.',
        'How far the concentration has gone from the one to the other is (1/a - 1/r)/(1/a - 1/b), and what goes through is 4 π p D times the difference over (1/a - 1/b).'],
      way: exact.sphere,
      area: (a, b) => (4 * Math.PI) / (1 / a - 1 / b),
    }),
    {
      id: 'held-inlet',
      group: 'Water that flows',
      name: 'Carried from an inlet held at 1',
      what: 'A front that moves 10 cm a day and spreads, after 3 days, carried upwind as the page does unless told otherwise.',
      against: 'Ogata and Banks’ solution',
      source: 'Ogata, A., Banks, R.B., 1961. A solution of the differential equation of longitudinal dispersion in porous media. '
        + 'U.S. Geological Survey Professional Paper 411-A, A1–A7. https://doi.org/10.3133/pp411A',
      says: ['Water that flows into a column whose left end is held at 1. The page carries it upwind unless told otherwise, which spreads the front a little more than D does.',
        'c = ½ (erfc((x - v t)/(2 √(D t))) + exp(v x/D) erfc((x + v t)/(2 √(D t)))).'],
      limit: roundUp(smeared().cost),
      why: `Carried upwind, the water spreads the front as a diffusion of half a cell times the speed would. Here that is ${six(smeared().share * 100)} % on top of D, which moves the `
        + `exact curve by up to ${tenth(smeared().cost)}. With ADVECTION_SCHEME = limited in its text the difference is less than a tenth of that.`,
      settings: { MODE: 'transport', TIME_UNIT: 'day', CELLS: CARRIED.cells, LENGTH: CARRIED.L, DIFFUSION: 1, ADVECTION: 1, ADVECTION_SCHEME: 'upwind',
        VELOCITY: CARRIED.v, LEFT: 'dirichlet', RIGHT: 'free', TEND: CARRIED.T },
      body: `<SPECIES>\nX   0   D=${CARRIED.D}  left=1`,
      points: () => [1, 3].map((t) => `distance  X  at = ${t}\n${lined(spread(0, CARRIED.v * t + 5 * Math.sqrt(CARRIED.D * t), 12)
        .map((x) => [x, exact.heldInlet(x, t, CARRIED.v, CARRIED.D)]))}`).join('\n\n'),
      compare: (r) => [{ of: 'X', pts: atEnd(r, 'X', (x) => exact.heldInlet(x, CARRIED.T, CARRIED.v, CARRIED.D)), place: where }],
      view: { tab: 'profile', picked: ['X'], profile: { species: 'X', times: '1, 3', log: false } },
    },
    {
      id: 'flux-inlet',
      group: 'Water that flows',
      name: 'Carried from an inlet that lets in the flow alone',
      what: 'The water brings 1 in, and nothing spreads back out past the inlet.',
      against: 'van Genuchten and Alves’ solution',
      source: `${GENUCHTEN} The solution for a semi-infinite column with an inlet of the third type.`,
      says: ['Water with 1 in it flows into a column of clean water. Nothing crosses the inlet but what the flow brings, so that just inside it there is less than 1 for a long time.',
        'c = ½ erfc((x - v t)/s) + √(v² t/(π D)) exp(-(x - v t)²/s²) - ½ (1 + v x/D + v² t/D) exp(v x/D) erfc((x + v t)/s), with s = 2 √(D t).'],
      limit: roundUp(secondOrder(INLET).cost),
      why: secondWhy(secondOrder(INLET)),
      settings: { MODE: 'transport', CELLS: INLET.cells, LENGTH: INLET.L, DIFFUSION: 1, ADVECTION: 1, ADVECTION_SCHEME: 'limited', VELOCITY: INLET.v,
        LEFT: 'robin', RIGHT: 'free', TEND: INLET.T },
      body: `<SPECIES>\nX   0   D=${INLET.D}  left=1`,
      points: () => [1e5, 3e5].map((t) => `distance  X  at = ${six(t)}\n${lined(spread(0, INLET.v * t + 5 * Math.sqrt(INLET.D * t), 12)
        .map((x) => [x, Math.max(0, exact.fluxInlet(x, t, INLET.v, INLET.D))]))}`).join('\n\n'),
      compare: (r) => [{ of: 'X', pts: atEnd(r, 'X', (x) => exact.fluxInlet(x, INLET.T, INLET.v, INLET.D)), place: where }],
      view: { tab: 'profile', picked: ['X'], profile: { species: 'X', times: '1e5, 3e5', log: false } },
    },
    {
      id: 'held-back',
      group: 'Water that flows',
      name: 'Held back by the solid, and decaying',
      what: 'Strontium-90, of which the solid holds eleven times as much as the water, 40 years on its way.',
      against: 'van Genuchten and Alves’ solution',
      source: `${GENUCHTEN} The solution with decay, for an inlet held at one concentration.`,
      says: ['Strontium-90 in water that flows 30 m a year. The solid holds eleven times as much of it as the water does, so that it comes along twelve times as '
        + 'slowly (R = 12), and it decays wherever it is, with a half-life of 28.8 years.',
      'c = ½ (exp((v - u) x/(2 D)) erfc((x - u t/R)/s) + exp((v + u) x/(2 D)) erfc((x + u t/R)/s)), with u = v √(1 + 4 k R D/v²) and s = 2 √(D t/R).'],
      limit: roundUp(secondOrder(HELD).cost),
      why: secondWhy(secondOrder(HELD)),
      settings: { MODE: 'transport', TIME_UNIT: 'year', CELLS: HELD.cells, LENGTH: HELD.L, DIFFUSION: 1, ADVECTION: 1, ADVECTION_SCHEME: 'limited',
        VELOCITY: HELD.v, LEFT: 'dirichlet', RIGHT: 'free', TEND: HELD.T },
      body: `<SPECIES>\nSr90   0   D=${HELD.D}  left=1  R=${HELD.R}\n\n<REACTIONS>\nSr90 => ,  k = ${HELD.k}, on = inventory`,
      points: () => [10, 40].map((t) => `distance  Sr90  at = ${t}\n${lined(spread(0, (HELD.v * t) / HELD.R + 5 * Math.sqrt((HELD.D * t) / HELD.R), 12)
        .map((x) => [x, exact.heldBack(x, t, HELD.v, HELD.D, HELD.R, HELD.k)]))}`).join('\n\n'),
      compare: (r) => [{ of: 'Sr90', pts: atEnd(r, 'Sr90', (x) => exact.heldBack(x, HELD.T, HELD.v, HELD.D, HELD.R, HELD.k)),
        place: (x) => `${Number(x.toPrecision(3))} m in` }],
      view: { tab: 'profile', picked: ['Sr90'], profile: { species: 'Sr90', times: '10, 40', log: false } },
    },
    {
      id: 'crack',
      group: 'Water that flows',
      name: 'Along a crack beside deep rock',
      what: 'Water passes a crack in a year; what it carries goes into the pores of the rock and comes out late.',
      against: 'Neretnieks’ solution',
      source: 'Neretnieks, I., 1980. Diffusion in the rock matrix: an important factor in radionuclide retardation? Journal of Geophysical Research 85(B8), '
        + '4379–4397. https://doi.org/10.1029/JB085iB08p04379. The same from Tang, D.H., Frind, E.O., Sudicky, E.A., 1981. Contaminant transport in '
        + 'fractured porous media: analytical solution for a single fracture. Water Resources Research 17(3), 555–564.',
      says: ['Water flows through a crack in a year, and what it carries spreads into the still water in the pores of the rock on either side. What comes out rises slowly for decades.',
        'c = erfc(a tw √(De p)/(2 √(t - tw))) once the water has passed, tw being the year it takes, a the wall to each volume of water and p the porosity of the rock.'],
      limit: roundUp(steepest() * (CRACK.tw / CRACK.cells)),
      why: `The crack is in ${CRACK.cells} cells, each of them the water of a ${CRACK.cells}th of a year, and the outflow cannot be told closer in time than that. Where it climbs `
        + `fastest, by ${six(Number(steepest().toPrecision(2)))} a year, that is ${tenth(steepest() * (CRACK.tw / CRACK.cells))}.`,
      settings: { MODE: 'transport', TIME_UNIT: 'year', CELLS: CRACK.cells, LENGTH: CRACK.L, DIFFUSION: 1, ADVECTION: 1, ADVECTION_SCHEME: 'limited',
        VELOCITY: CRACK.L / CRACK.tw, LEFT: 'robin', RIGHT: 'free', MATRIX_CELLS: 20, MATRIX_DEPTH: 2, MATRIX_POROSITY: CRACK.porosity,
        WETTED_SURFACE: CRACK.aw, TEND: CRACK.T },
      body: `<SPECIES>\nX   0   D=0  left=1  De=${six(CRACK.De)}`,
      points: () => `time  X  cell = ${CRACK.cells - 1}\n${lined([1.5, 2, 3, 4, 6, 8, 12, 17, 25, 35, 50].map((t) => [t, leaves(t)]))}`,
      compare: (r) => [{ of: 'what comes out', pts: inTime(r, 'X', leaves, CRACK.cells - 1), place: when('years') }],
      view: { tab: 'time', picked: ['X'], cell: CRACK.cells - 1, logT: false, logY: false },
    },
    {
      id: 'titration',
      group: 'Equilibrium',
      name: 'An acid and a base',
      what: 'A strong base dripped into acetic acid, the water at equilibrium at every step.',
      against: 'the balance of the charges, solved by hand',
      source: 'The charges of all that is in the water add up to nothing, which leaves one equation for [H+]. Any book on the chemistry of water has it.',
      says: ['Acetic acid, 0.01 mol/L, and a strong base that comes in at 0.0001 mol/L a minute. The equilibria hold at every step (EQUILIBRATE = always).',
        'The pH is where the charges balance: B = K C/(K + h) + Kw/h - h, h being [H+], C the acid and B the base that has come in.'],
      counted: 'The pH is compared at every stored point.',
      limit: NO_GRID,
      why: NO_GRID_WHY,
      held: true,
      settings: { MODE: 'batch', TIME_UNIT: 'minute', TEND: 120, EQUILIBRATE: 'always' },
      body: `<SPECIES>\nCH3COOH   ${ACID.C}\nCH3COO-   0\nH+        1e-7\nOH-       1e-7\nNa+       0\n\n<EQUILIBRIUM>\nCH3COOH <=> CH3COO- + H+,  logK = ${
        ACID.logK}\n <=> H+ + OH-,              logK = -14\n\n<REACTIONS>\n=> Na+ + OH-,  r = ${six(ACID.base)}`,
      points: () => `time  pH\n${lined([0, 10, 25, 50, 75, 90, 97, 99, 100, 101, 103, 110, 120].map((t) => [t, exact.titrated(t * ACID.base, ACID.C, 10 ** ACID.logK)]))}`,
      compare: (r) => [{ of: 'pH', place: when('min'),
        pts: inTime(r, 'H+', (t) => exact.titrated(t * ACID.base, ACID.C, 10 ** ACID.logK)).map(([t, h, want]) => [t, -Math.log10(h), want]) }],
      view: { tab: 'time', picked: ['pH'], cell: 0, logT: false, logY: false },
    },
    {
      id: 'front',
      group: 'Equilibrium',
      name: 'A mineral that dissolves as a front',
      what: 'Clean water carries off amorphous silica; the edge of what is left moves on by 9 mm a day.',
      against: 'a balance of the silica',
      source: 'What the water has carried out of the column is what has gone from it. The water leaves saturated all the while, so that the place of the edge follows from the time alone.',
      says: ['Clean water flows in and takes up amorphous silica until it is saturated. Where the silica is used up there is an edge, which moves on as more water comes.',
        'The edge moves at U = v cs/(m + cs), cs being what saturated water holds and m the mineral there was. Behind it, at the distance d, the water has cs exp(-(v - U) d/D).'],
      counted: 'The place of the edge is compared at every stored point of the second half of the run, as a share of the way it has come at the end.',
      limit: roundUp(FRONT.L / FRONT.cells / 2 / frontAt(FRONT.T).at),
      why: `The page knows which cell the edge is in, and not where in the cell. Half a cell of ${six((1000 * FRONT.L) / FRONT.cells)} mm is allowed, of the ${
        Math.round(1000 * frontAt(FRONT.T).at)} mm it has come: ${tenth(FRONT.L / FRONT.cells / 2 / frontAt(FRONT.T).at)}.`,
      held: true,
      settings: { MODE: 'transport', TIME_UNIT: 'day', CELLS: FRONT.cells, LENGTH: FRONT.L, DIFFUSION: 1, ADVECTION: 1, ADVECTION_SCHEME: 'limited', VELOCITY: FRONT.v,
        LEFT: 'robin', RIGHT: 'free', TEND: FRONT.T, EQUILIBRATE: 'always' },
      body: `<SPECIES>\nH4SiO4   ${six(FRONT.cs)}   D=${FRONT.D}  left=0\nSilica   ${FRONT.m}        mineral\n\n<EQUILIBRIUM>\nSilica <=> H4SiO4,  logK = ${FRONT.logK}`,
      points: () => `distance  H4SiO4  Silica\n${lined([0.03, 0.05, 0.07, 0.08, 0.09, 0.1, 0.12, 0.14, 0.17, 0.2].map((x) => {
        const f = frontAt(FRONT.T);
        return [x, FRONT.cs * Math.exp(Math.min(0, (x - f.at) / f.over)), x < f.at ? 0 : FRONT.m];
      }))}`,
      compare(r) {
        const wide = FRONT.L / middle(r).length;
        const pts = [];
        for (let i = 0; i < r.n; i++) {
          if (r.t[i] < FRONT.T / 2) continue;
          pts.push([r.t[i], middle(r).reduce((sum, _, c) => sum + wide * (1 - valueAt(r, 'Silica', c, i) / FRONT.m), 0), frontAt(r.t[i]).at]);
        }
        return [{ of: 'the place of the edge', pts, place: when('days') }];
      },
      view: { tab: 'profile', picked: ['H4SiO4', 'Silica'], profile: { species: '*ticked', times: '12', log: false } },
    },
    {
      id: 'water',
      group: 'Equilibrium',
      name: 'A water with carbonate, beside PHREEQC',
      what: 'Its pH, its ionic strength and how near it is to calcite, worked out here and by PHREEQC from the same amounts.',
      against: 'PHREEQC itself, which comes with the page',
      source: 'Parkhurst, D.L., Appelo, C.A.J., 2013. Description of input and examples for PHREEQC version 3. U.S. Geological Survey Techniques and Methods, book 6, '
        + 'chap. A43, 497 pp. https://doi.org/10.3133/tm6A43. PHREEQC works the same water out in your browser, with its own database phreeqc.dat.',
      says: ['Salts and carbon dioxide put into a water with no regard to how they will share themselves out. The page brings them to equilibrium, with the ionic strength and the '
        + 'activity coefficients that go with it.',
      'The constants are those of phreeqc.dat at 25 °C, so that PHREEQC has the same answer to find. On the Composition tab each species has PHREEQC’s number beside the page’s.'],
      counted: 'The pH and the saturation index are compared in their own units, the ionic strength as a share of itself.',
      limit: 1e-4,
      why: 'Both work with the same constants, which stand in this text to five decimals, and two pairs of which there is next to nothing are left out of it. A ten-thousandth of a pH unit is allowed.',
      held: true,
      phreeqc: true,
      settings: { MODE: 'batch', TEND: 1, EQUILIBRATE: 'always', ACTIVITY: 'debye-huckel', TEMPERATURE: 25 },
      body: `<SPECIES>
Na+       0.010    a=4.08  b=0.082
Ca+2      0.002    a=5     b=0.165
Cl-       0.012    a=3.63  b=0.017
HCO3-     0.002    a=5.4   b=0
CO2       0.0002   b=0.066
CO3-2     0        a=5.4   b=0
H+        1e-7     a=9     b=0
OH-       1e-7     a=3.5   b=0
NaHCO3    0        b=0.2
CaHCO3+   0        a=6     b=0
CaCO3     0
CaOH+     0

<EQUILIBRIUM>
H2O <=> H+ + OH-,                logK = -13.99475
CO2 + H2O <=> HCO3- + H+,        logK = -6.35186
HCO3- <=> CO3-2 + H+,            logK = -10.32885
Na+ + HCO3- <=> NaHCO3,          logK = -0.06
Ca+2 + CO3-2 + H+ <=> CaHCO3+,   logK = 10.91514
Ca+2 + CO3-2 <=> CaCO3,          logK = 3.22528
Ca+2 + H2O <=> CaOH+ + H+,       logK = -12.78

<PHASES>
Calcite <=> Ca+2 + CO3-2,        logK = -8.47996`,
      points: null,
      quantities: ['pH', 'SI(Calcite)', 'I'],
      input: `SOLUTION 1
  temp    25
  units   mmol/kgw
  pH      7  charge
  Na      10
  Ca      2
  Cl      12
  C(4)    2.2
SELECTED_OUTPUT
  -reset  false
  -high_precision  true
USER_PUNCH
  -headings  pH  SI  I
  10 PUNCH -LA("H+"), SI("Calcite"), MU
END
`,
      compare: (r, here, there) => ['pH', 'SI of calcite', 'ionic strength'].map((name, k) => ({
        of: name, high: k < 2 ? 1 : 0, pts: [[0, here[k], there[k]]] })),
      view: { tab: 'composition', comp: { view: 'listing', along: 'time', cell: 0, beside: true } },
    },
  ];

  /** What carrying the water upwind adds to D, as a share of it, and how far a D that much larger moves the exact curve at the most. */
  function smeared() {
    const { v, D, L, T, cells } = CARRIED;
    const share = (v * L) / cells / 2 / D;
    const moves = (x) => Math.abs(exact.heldInlet(x, T, v, D * (1 + share)) - exact.heldInlet(x, T, v, D));
    return { share, cost: Math.max(...spread(L / 200, L, 200).map(moves)) };
  }
  /** Out of the crack at time t, by its own numbers. */
  function leaves(t) { return exact.crack(t, CRACK.tw, CRACK.aw, CRACK.De, CRACK.porosity); }
  /** How fast that climbs where it climbs fastest: where the time since the water came out is a sixth of the square of a tw √(De p). */
  function steepest() {
    const g = CRACK.aw * CRACK.tw * Math.sqrt(CRACK.De * CRACK.porosity);
    const s = (g * g) / 6;
    return (g / (2 * Math.sqrt(Math.PI))) * s ** -1.5 * Math.exp((-g * g) / (4 * s));
  }
  function frontAt(t) { return exact.front(t, FRONT.v, FRONT.D, FRONT.cs, FRONT.m); }
  /** A share, for a sentence: "0.06 %". */
  function tenth(x) { return `${Number((100 * x).toPrecision(1))} %`; }
  /** Why a front that a second-order scheme carries may be so far off. */
  function secondWhy({ wide, moved, cost }) {
    return `By the end the front is spread over ${Math.round(wide)} cells and has moved ${six(Number(moved.toPrecision(2)))} times its own width. The error of this grid goes with the square of one cell in ${
      Math.round(wide)}, for each time: ${tenth(cost)}.`;
  }

  const of = (id) => {
    const c = CASES.find((x) => x.id === id);
    if (!c) throw new Error(`There is no case called ${id}.`);
    return c;
  };

  /* ---------------------------------------------------------------------
     The texts
     --------------------------------------------------------------------- */
  /** Words as the comment of a model text, in lines a reader can take in. */
  function comment(words, wide = 92) {
    const lines = [];
    let line = '#';
    for (const word of words.split(' ')) {
      if (line.length + word.length + 1 > wide && line !== '#') { lines.push(line); line = '#'; }
      line += ` ${word}`;
    }
    return [...lines, line].join('\n');
  }

  /** The model text of a case; `other`, settings in place of its own, null for one to leave out. */
  function text(id, other = {}) {
    const c = of(id);
    const settings = Object.entries({ ...c.settings, ...other }).filter(([, v]) => v !== null);
    return `## ${c.title || c.name}\n${c.says.map((s) => comment(s)).join('\n#\n')}\n#\n${comment(`Compared with ${c.against}. ${c.source}`)}\n\n<SETTINGS>\n${
      settings.map(([name, v]) => `${name} = ${typeof v === 'number' ? six(v) : v}`).join('\n')}\n\n${c.body}\n`;
  }

  /** The same with the answer beside it. */
  function opened(id) {
    const c = of(id);
    if (!c.points) return text(id);
    return `${text(id)}\n<DATA>\n# Not measured, but the exact answer: ${c.against}.\n${c.points()}\n`;
  }

  /* ---------------------------------------------------------------------
     A case run and compared
     --------------------------------------------------------------------- */
  /**
   * `ask`: run(text), what the worker answers a run with; quantities(run, keys), the first stored value of each of those in
   * cell 0; phreeqc(input), the row it punches. Each may be a promise.
   */
  async function check(id, ask) {
    const c = of(id);
    const r = await ask.run(text(id));
    if (!c.phreeqc) return largest(c.compare(r));
    const here = await ask.quantities(r, c.quantities);
    return largest(c.compare(r, here, await ask.phreeqc(c.input)));
  }

  return { CASES, ROBERTSON, exact, of, text, opened, check, largest, roundUp };
}));
