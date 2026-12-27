/* ==========================================================================
   ENSDF.HTML: A LIST OF THE READER'S OWN, AND THE LINES OF WHAT IS ON IT

   Nuclides put together by name -- the sources on a shelf, those of a waste
   stream -- to be set side by side, or to have all their lines in one list:
   the library that a program for gamma or alpha spectra works from. No DOM
   in it, so Node runs it too.

     names()      names as typed or pasted
     taken()      the daughters counted with a nuclide
     masses()     the mass numbers whose details the list needs
     facts()      what a nuclide comes to: its activity, energy and heat
     strongest()  its strongest lines
     library()    every line of the list, per 100 decays of its nuclide

   A line's intensity is that of ENSDF where the nuclide gives it off
   itself, and where a daughter does, that at the share of the nuclide's
   decays that passes through the daughter: what is there once the daughter
   decays as fast as it is made.

   One global: KVOT_ENSDF_LIBRARY (module.exports under Node). Uses
   ensdf-parse.js, ensdf-core.js, ensdf-lines.js and ensdf-derive.js, which
   must load first.
   ========================================================================== */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = node ? factory(require('./ensdf-parse.js'), require('./ensdf-core.js'), require('./ensdf-lines.js'), require('./ensdf-derive.js'))
    : factory(root.KVOT_ENSDF, root.KVOT_ENSDF_CORE, root.KVOT_ENSDF_LINES, root.KVOT_ENSDF_DERIVE);
  if (node) module.exports = api;
  else root.KVOT_ENSDF_LIBRARY = api;
})(typeof self !== 'undefined' ? self : this, function (P, C, LINES, DERIVE) {
  'use strict';

  /**
   * Nuclides by name, set apart by blanks, commas or lines: "60Co, Cs-137",
   * "Tc 99 m". A name of two or three words is one where the element and the
   * mass number stand apart, or the energy of an isomer's level after them:
   * "124Sn (2325.01)".
   *
   * @param {string} text
   * @param {Object} idx - ensdf-core's index()
   * @returns {{list: Array<{z, a, k}>, bad: Array<{text: string, why: string}>}}
   *   each nuclide once, in the order they are named
   */
  function names(text, idx) {
    /* What stands in brackets is one word: (70.0+Y). */
    const words = String(text ?? '').match(/[^\s,;:|/+()]*\([^()\r\n]*\)|[^\s,;:|/+]+/g) || [];
    const list = new Map(), bad = [];
    for (let i = 0; i < words.length;) {
      let used = 0, p = null;
      for (let n = Math.min(3, words.length - i); n > 0 && !used; n--) {
        const q = C.parseQuery(words.slice(i, i + n).join(' '));
        if (q && (q.a !== undefined || n === 1)) { p = q; used = n; }
      }
      const name = words.slice(i, i + Math.max(1, used)).join(' ');
      i += Math.max(1, used);
      const at = p && p.a !== undefined ? C.findState(idx, name) : null;
      if (at) { const key = `${at.z},${at.a},${at.k}`; if (!list.has(key)) list.set(key, at); continue; }
      bad.push({ text: name, why: !p ? 'is not the name of a nuclide' : p.a === undefined ? 'needs its mass number too' : 'is not in this database' });
    }
    return { list: [...list.values()], bad };
  }

  /**
   * The daughters counted with a state: those that live less than a
   * half-life, and less than the state itself, down to the first that lives
   * as long.
   *
   * @param {{z, a, k}} who
   * @param {string} how - '' for none, an id of ensdf-core's LIFE_OPTIONS, or
   *   'all' for every one that lives shorter than the state
   * @returns {Array<{z, a, k, f: number, more: boolean}>} as buildChain()'s
   *   root.carried has them
   */
  function taken(idx, { z, a, k }, how) {
    const nuc = idx.get(z, a), st = nuc && nuc.s[k];
    if (!how || !st || st.st || !(st.ts > 0)) return [];
    const opt = C.LIFE_OPTIONS.find((o) => o.id === how);
    const under = how === 'all' ? st.ts : Math.min(st.ts, opt ? opt.life : 0);
    if (!(under > 0)) return [];
    return (C.buildChain(idx, z, a, k, { minHalfLifeS: under, maxNodes: 1 }).root.carried || []).filter((c) => c.f > 0);
  }

  /** The mass numbers of the states of a list and of the daughters counted with them. */
  function masses(idx, list, how) {
    const out = new Set();
    for (const who of list) { out.add(who.a); for (const c of taken(idx, who, how)) out.add(c.a); }
    return [...out].sort((p, q) => p - q);
  }

  /**
   * What a state comes to, with the daughters counted with it.
   *
   * @returns {{life: number, activity: number, aSign: string, emit: number[]|null, energy: number, partly: boolean, perTBq: number, perG: number, gSign: string}}
   *   life in seconds, Infinity for a stable one and NaN for one not known;
   *   activity of the state itself, Bq/g, and its sign, '≤' where the
   *   half-life is known only to be at least so much; emit the energies of
   *   the alpha particles, electrons and photons per decay, MeV, null where
   *   the database has none, energy their sum, and partly whether there is
   *   more than is known or counted; perTBq the heat in W of 1 TBq of the
   *   state, and perG that of a gram, with its sign
   */
  function facts(idx, { z, a, k }, carried) {
    const st = idx.get(z, a).s[k];
    const e = C.chainEmission(idx, { st, carried });
    const mev = e.v[0] + e.v[1] + e.v[2], more = DERIVE.notAll(st, idx, e);
    const g = DERIVE.activity(st, a), heat = DERIVE.heat(st, a, { mev, more });
    return {
      life: st.st ? Infinity : st.ts > 0 ? st.ts : NaN,
      activity: g ? g.v : NaN, aSign: g ? g.sign : '',
      emit: heat ? e.v : null, energy: heat ? mev : NaN, partly: more,
      perTBq: heat ? heat.perTBq : NaN, perG: heat ? heat.perG : NaN, gSign: heat ? heat.gSign : '',
    };
  }

  /** So many of a state's lines, the strongest first: {lines, relative}, none where the intensities are only relative. */
  function strongest(who, carried, detailOf, kind, most) {
    const s = LINES.spectrum(who, carried, detailOf, kind);
    return { lines: s.relative ? [] : s.lines.slice().sort((p, q) => q.i - p.i).slice(0, most), relative: s.relative };
  }

  /* An uncertainty of the file, "3" beside 661.657, as a number of its own: 0.003. Of two that are not alike, the larger. */
  function absolute(value, unc) {
    const u = P.uncertainty(String(value ?? ''), String(unc ?? ''));
    return !u || u.q ? '' : u.abs ?? Math.max(u.plus, u.minus);
  }
  const SAID = { AP: 'about', CA: 'calculated', SY: 'from systematics', GT: 'more than', GE: 'at least' };
  const figures = (v, n) => (v === '' ? '' : +v.toPrecision(n));

  /**
   * Every line of the nuclides of a list, in the order of the list and then
   * of the energy.
   *
   * @param {Object} idx
   * @param {Array<{z, a, k}>} list
   * @param {{how?: string, kind?: string, minI?: number, detailOf: function(number): (Object|null)}} opt
   *   how: as taken() has it; kind 'g' or 'a'; minI the least intensity, per
   *   100 decays of the nuclide; detailOf the details of a mass number
   * @returns {{rows: Array, without: Array<{who, why: string}>}}
   *   rows: {who, st, line, e, de, i, di, is, from, f, set, made}: e and de
   *     keV, i and di per 100 decays of `who`, uncertainties '' where the file
   *     has none, is what the file says of the intensity ('about'), set the
   *     data set's name, made for the annihilation of positrons, which is
   *     worked out; line as spectrum() has it
   *   without: the nuclides that have no line in it, and why
   */
  function library(idx, list, { how = '', kind = 'g', minI = 0, detailOf }) {
    const rows = [], without = [];
    for (const who of list) {
      const st = idx.get(who.z, who.a).s[who.k];
      const s = LINES.spectrum(who, taken(idx, who, how), detailOf, kind);
      const some = s.relative ? [] : s.lines.filter((l) => l.i >= minI);
      for (const l of some) {
        const said = l.made ? '' : String(l.row[3] || '').trim().toUpperCase();
        rows.push({
          who, st, line: l,
          e: l.made ? 511 : l.e, de: l.made ? '' : figures(absolute(l.row[0], l.row[1]), 6),
          i: figures(l.i, 6), di: l.made ? '' : figures(absolute(l.row[2], l.row[3]) === '' ? '' : absolute(l.row[2], l.row[3]) * l.f, 3),
          is: l.more ? 'at least' : SAID[said] || '',
          from: l.from, f: l.f, set: l.rad.dsid, made: !!l.made,
        });
      }
      if (some.length) continue;
      const why = st.st ? 'stable' : s.relative || s.left.relative ? 'only relative intensities' : s.lines.length ? 'none so strong' : s.left.limit ? 'only upper limits' : s.left.none ? 'no intensities' : 'none in this database';
      without.push({ who, why });
    }
    return { rows, without };
  }

  return { names, taken, masses, facts, strongest, library };
});
