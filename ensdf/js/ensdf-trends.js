/* ==========================================================================
   ENSDF.HTML: A QUANTITY ALONG A LINE OF THE CHART OF NUCLIDES

   How a quantity goes from one nuclide to the next: along the isotopes of an
   element, the isotones of a neutron number or the isobars of a mass number.
   Shell closures, pairing and the valley of stability are seen there, and so
   is a value that does not belong. No DOM in it, so Node runs it too.

     QUANTITIES   what can be followed, by the ids that the chart's colours
                  have for them (ensdf-core.js's COLOUR_MODES)
     along()      a line, each nuclide on it with its value
     beside()     the lines next to one, two on each side
     titled()     what a line is called, and tagged() in a few letters
     axis()       from where to where the values go, and the ticks between
     magic()      the full shells that a line goes past

   A value is of the ground state. It is the file's own, or what follows from
   the values of its neighbours (ensdf-derive.js), and says which of the two
   it is, whether it is an estimate, a limit or one that cannot be right.

   One global: KVOT_ENSDF_TRENDS (module.exports under Node). Reads numbers
   with KVOT_ENSDF (ensdf-parse.js) and knows names from KVOT_ENSDF_CORE
   (ensdf-core.js) and values from KVOT_ENSDF_DERIVE (ensdf-derive.js), which
   must load first.
   ========================================================================== */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./ensdf-parse.js') : root.KVOT_ENSDF, node ? require('./ensdf-core.js') : root.KVOT_ENSDF_CORE, node ? require('./ensdf-derive.js') : root.KVOT_ENSDF_DERIVE);
  if (node) module.exports = api;
  else root.KVOT_ENSDF_TRENDS = api;
})(typeof self !== 'undefined' ? self : this, function (P, C, DERIVE) {
  'use strict';

  const QUANTITIES = ['halflife', 'qb', 'qe', 'qa', 'q2b', 'qbn', 'sn', 'sp', 's2n', 's2p', 'e2'];
  const WAYS = ['isotopes', 'isotones', 'isobars'];
  /* The number that all on a line share, the place of each along it, and the nuclide at a place: its Z and its A. */
  const LINE = {
    isotopes: { no: (z) => z, at: (z, a) => a - z, who: (no, at) => [no, no + at], most: 200 },
    isotones: { no: (z, a) => a - z, at: (z) => z, who: (no, at) => [at, at + no], most: 130 },
    isobars: { no: (z, a) => a, at: (z) => z, who: (no, at) => [at, no], most: 130 },
  };
  /* The numbers of protons, or of neutrons, that fill a shell. */
  const MAGIC = [2, 8, 20, 28, 50, 82, 126];
  /* The file's own values, by their place in a nuclide's q. */
  const OWN = { qb: 0, sn: 2, sp: 4, qa: 6 };

  /* An uncertainty that says that the value is not measured. */
  const estimated = (unc) => /^(SY|CA)$/i.test(unc);
  /* A nuclide that the chart shows. */
  const nucOf = (idx, z, a) => { const n = idx.get(z, a); return n && !n.hidden ? n : null; };

  /* ---------------------------------------------------------------------
     A value
     --------------------------------------------------------------------- */
  /* "-2681" turned round, figure for figure, with the same uncertainty in its last ones. */
  const negated = (t) => (t.startsWith('-') ? t.slice(1) : `-${t.replace(/^\+/, '')}`);
  const sided = (v, u) => ({ lo: v - u, hi: v + u });

  /**
   * A quantity of a nuclide's ground state.
   *
   * @returns {{v: number, lo: number, hi: number, sign: string, est: boolean, text?: string, unc?: string, u?: number,
   *   doubt?: Object, stable?: boolean, of?: Array}|null}
   *   v in s for a half-life and in keV for the others; lo and hi: what its
   *   uncertainty lets it be, v itself where none is given; sign: '>', '≥',
   *   '<', '≤', '≈' or ''; est: from systematics, calculated, or worked out
   *   from such a value; text and unc: the file's own figures; u: the
   *   uncertainty of one worked out; of: the values that it is worked out
   *   from; doubt: ensdf-derive.js's doubtful(). Infinity for the half-life
   *   of one that is stable. Null where there is none.
   */
  function valueOf(idx, z, a, what) {
    const n = nucOf(idx, z, a);
    if (!n) return null;
    if (what === 'halflife') {
      const g = n.s[0];
      if (!g) return null;
      if (g.st) return { v: Infinity, lo: Infinity, hi: Infinity, sign: '', est: false, stable: true };
      if (!(g.ts > 0)) return null;
      const part = C.halfLifeError(g), u = part > 0 ? part * g.ts : 0;
      return { v: g.ts, ...sided(g.ts, u), sign: C.lifeSign(g), est: estimated(String(g.dt ?? '').trim()) };
    }
    if (what === 'e2') {
      const v = n.e2 ? P.num(n.e2) : NaN;
      return v > 0 ? { v, lo: v, hi: v, sign: '', est: false, text: String(n.e2), unc: '' } : null;
    }
    if (what in OWN || what === 'qe') {
      /* Q(EC) is the Q(beta-) of the isobar one step down, turned round. */
      const from = what === 'qe' ? nucOf(idx, z - 1, a) : n, field = what === 'qe' ? 'qb' : what, i = OWN[field];
      const raw = from && from.q ? String(from.q[i] ?? '').trim() : '', num = raw ? P.num(raw) : NaN;
      if (!Number.isFinite(num)) return null;
      const text = what === 'qe' ? negated(raw) : raw, unc = String(from.q[i + 1] ?? '').trim(), v = what === 'qe' ? -num : num;
      const x = P.uncertainty(raw, unc), u = x ? x.abs ?? Math.max(x.plus || 0, x.minus || 0) : 0;
      const doubt = DERIVE.doubtful(idx, z, a, what);
      return {
        v, ...sided(v, u || 0), sign: C.signOf(unc), est: estimated(unc), text, unc,
        ...(doubt ? { doubt } : {}), ...(what === 'qe' ? { of: [{ sign: -1, z: from.z, a: from.a, field: 'qb' }] } : {}),
      };
    }
    const d = DERIVE.derived(idx, z, a, what);
    return d ? { v: d.v, ...sided(d.v, d.u), sign: '', est: d.est, u: d.u, of: d.of } : null;
  }

  /* ---------------------------------------------------------------------
     A line
     --------------------------------------------------------------------- */
  /** The number of the line that a nuclide is on, and its place along it. */
  const lineOf = (way, z, a) => LINE[way].no(z, a);
  const placeOf = (way, z, a) => LINE[way].at(z, a);

  /**
   * The nuclides of a line, in order.
   *
   * @param {string} way - one of WAYS
   * @param {number} no - their Z, their N or their A
   * @returns {Array<{z: number, a: number, at: number, stable: boolean, value: Object|null}>}
   *   at: the neutron number along isotopes, the atomic number along the others
   */
  function along(idx, way, no, what) {
    const out = [], { who, most } = LINE[way];
    for (let at = 0; at <= most; at++) {
      const [z, a] = who(no, at), n = nucOf(idx, z, a);
      if (n) out.push({ z, a, at, stable: !!(n.s[0] && n.s[0].st), value: valueOf(idx, z, a, what) });
    }
    return out;
  }

  /** The numbers of the lines next to one: the nearest two on each side that have a value of the quantity, in order. Every other
      line has none of a first 2+ level. */
  function beside(idx, way, no, what) {
    const { who, most } = LINE[way];
    const has = (m) => {
      for (let at = 0; at <= most; at++) { const v = valueOf(idx, ...who(m, at), what); if (v && !v.doubt) return true; }
      return false;
    };
    const near = (side) => [1, 2, 3, 4].map((d) => no + side * d).filter(has).slice(0, 2);
    return [...near(-1).reverse(), ...near(1)];
  }

  const symbol = (z) => (C.ELEMENTS[z] || [`Z ${z}`])[0];
  const element = (z) => (C.ELEMENTS[z] || [`Z ${z}`, `element ${z}`])[1];
  /** What a line is called: "the isotopes of tin (Z = 50)", "the isotones with N = 82", "the isobars with A = 137". */
  const titled = (way, no) => (way === 'isotopes' ? (no ? `the isotopes of ${element(no)} (Z = ${no})` : 'the nuclides of neutrons alone') : way === 'isotones' ? `the isotones with N = ${no}` : `the isobars with A = ${no}`);
  /** The same in a few letters: "Sn", "N 82", "A 137". */
  const tagged = (way, no) => (way === 'isotopes' ? symbol(no) : `${way === 'isotones' ? 'N' : 'A'} ${no}`);

  /** The full shells between two places of a line: [{at, name}], of neutrons along isotopes and of protons along the others. */
  const magic = (way, from, to) => MAGIC.filter((m) => m >= from && m <= to).map((at) => ({ at, name: `${way === 'isotopes' ? 'N' : 'Z'} = ${at}` }));

  /* ---------------------------------------------------------------------
     The axis of the values
     --------------------------------------------------------------------- */
  const YEAR = C.YEAR_S;
  /* Half-lives that a reader knows by name, s: those of the first rank are on an axis before those of the second. */
  const TIMES = [
    ...Array.from({ length: 12 }, (_, i) => i - 24).map((e) => [10 ** e, `10${C.sup(String(e).replace('-', '−'))} s`, e % 3 ? 2 : 1]),
    [1e-12, '1 ps', 1], [1e-11, '10 ps', 2], [1e-10, '100 ps', 2], [1e-9, '1 ns', 1], [1e-8, '10 ns', 2], [1e-7, '100 ns', 2],
    [1e-6, '1 µs', 1], [1e-5, '10 µs', 2], [1e-4, '100 µs', 2], [1e-3, '1 ms', 1], [1e-2, '10 ms', 2], [1e-1, '100 ms', 2],
    [1, '1 s', 1], [10, '10 s', 2], [60, '1 min', 1], [600, '10 min', 2], [3600, '1 h', 1], [36000, '10 h', 2],
    [86400, '1 d', 1], [864000, '10 d', 2], [8640000, '100 d', 2], [YEAR, '1 y', 1], [10 * YEAR, '10 y', 2], [100 * YEAR, '100 y', 2],
    ...Array.from({ length: 22 }, (_, i) => i + 3).map((e) => [10 ** e * YEAR, `10${C.sup(String(e))} y`, e % 3 ? 2 : 1]),
  ];

  /* The lowest chart has room for as many. */
  const MOST_TICKS = 6;
  /* Ticks at 1, 2 or 5 times a power of ten, n of them at the most. */
  function evenly(lo, hi, n) {
    const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw);
    const out = [];
    for (let i = Math.ceil(lo / step); i * step <= hi; i++) out.push(+(i * step).toPrecision(12));
    return out;
  }

  /**
   * The axis for the values of one or several lines.
   *
   * @param {string} what - the quantity
   * @param {Array<{v: number, lo: number, hi: number, doubt?: Object}|null>} values
   * @returns {{log: boolean, lo: number, hi: number, unit: string, per: number, stable: boolean, ticks: Array<{v: number, text: string}>}|null}
   *   lo, hi and the ticks in the unit of the values; unit: that of the
   *   axis, '' for a half-life, whose ticks have their own, and per: how
   *   many of the values' it is; stable: whether one of them has no end.
   *   Null where there is nothing to draw.
   */
  function axis(what, values) {
    const given = values.filter((x) => x && !x.doubt), some = given.filter((x) => Number.isFinite(x.v)), stable = given.some((x) => x.stable);
    if (!some.length && !stable) return null;
    if (what === 'halflife') {
      /* Of stable nuclides alone, the half-lives that would be just under them. */
      let lo = some.length ? Math.min(...some.map((x) => x.v)) : YEAR, hi = some.length ? Math.max(...some.map((x) => x.v)) : 1e6 * YEAR;
      const decades = Math.log10(hi / lo), pad = Math.max(decades * 0.05, (2 - decades) / 2);
      lo /= 10 ** pad; hi *= 10 ** pad;
      const inside = TIMES.filter(([v]) => v >= lo && v <= hi), apart = Math.log10(hi / lo) / MOST_TICKS;
      const ticks = [];
      for (const rank of [1, 2]) {
        for (const [v, text, r] of inside) if (r === rank && ticks.every((t) => Math.abs(Math.log10(t.v / v)) >= apart)) ticks.push({ v, text });
        if (ticks.length >= 3) break;
      }
      ticks.sort((p, q) => p.v - q.v);
      return { log: true, lo, hi, unit: '', per: 1, stable, ticks };
    }
    let lo = Math.min(...some.map((x) => x.v)), hi = Math.max(...some.map((x) => x.v));
    if (what === 'e2') lo = 0;
    const pad = Math.max((hi - lo) * 0.06, Math.abs(hi) * 0.01, 1);
    if (what !== 'e2') lo -= pad;
    hi += pad;
    const per = Math.max(Math.abs(lo), Math.abs(hi)) >= 5000 ? 1000 : 1;
    return { log: false, lo, hi, unit: per > 1 ? 'MeV' : 'keV', per, stable: false, ticks: evenly(lo / per, hi / per, MOST_TICKS).map((v) => ({ v: v * per, text: String(v).replace('-', '−') })) };
  }

  return { QUANTITIES, WAYS, MAGIC, valueOf, lineOf, placeOf, along, beside, symbol, titled, tagged, magic, axis };
});
