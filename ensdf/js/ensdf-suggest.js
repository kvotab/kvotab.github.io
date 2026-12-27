/* ==========================================================================
   ENSDF.HTML: NUCLIDES FOR WHAT HAS BEEN TYPED SO FAR

   The search field takes a whole name -- 60Co, U-238, Tc-99m, cobalt-60 --
   and ensdf-core's parseQuery() reads it. This lists what a name still
   being typed may come to, so that "cs" offers the caesium isotopes, "cs13"
   those from 130 to 139, "137" every nuclide of that mass number and
   "tech" technetium. No DOM in it, so Node runs it too.

     suggest()   the nuclides and states to offer, best first

   The order within an element, and within a mass number: the stable ones
   first, the best studied before the others (the number of data sets stands
   in for the abundance, which ENSDF does not record), then the longest
   lived. It is the order the search itself goes by when it is given an
   element alone.

   One global: KVOT_ENSDF_SUGGEST (module.exports under Node). Reads names
   with KVOT_ENSDF_CORE (ensdf-core.js), which must load first.
   ========================================================================== */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./ensdf-core.js') : root.KVOT_ENSDF_CORE);
  if (node) module.exports = api;
  else root.KVOT_ENSDF_SUGGEST = api;
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  /* Spellings of an element's name beside the one in ensdf-parse's list, as parseQuery() takes them. */
  const OTHER_NAMES = [['aluminum', 13], ['cesium', 55], ['sulphur', 16]];
  /* How many other elements a list led by one element's isotopes ends with. */
  const OTHERS = 3;

  /* Stable before radioactive, then the better studied, then the longer lived; a half-life not known last. */
  function rank(n) {
    const g = n.s[0];
    if (g.st) return [2, n.nd || 0];
    return g.ts > 0 ? [1, g.ts] : [0, 0];
  }
  const byRank = (p, q) => { const x = rank(p), y = rank(q); return (y[0] - x[0]) || (y[1] - x[1]) || (p.a - q.a) || (p.z - q.z); };

  /* The nuclides of each element and of each mass number, in that order: made once for a database. */
  const TABLES = new WeakMap();
  function tables(idx) {
    let t = TABLES.get(idx);
    if (t) return t;
    t = { byZ: new Map(), byA: new Map() };
    for (const n of idx.shown) {
      if (!n.s || !n.s.length) continue;
      if (!t.byZ.has(n.z)) t.byZ.set(n.z, []);
      t.byZ.get(n.z).push(n);
      if (!t.byA.has(n.a)) t.byA.set(n.a, []);
      t.byA.get(n.a).push(n);
    }
    for (const list of [...t.byZ.values(), ...t.byA.values()]) list.sort(byRank);
    TABLES.set(idx, t);
    return t;
  }

  /**
   * The elements some letters may be the start of, the likeliest first: the
   * element with that symbol, the one with that name, then those whose
   * symbol and then whose name begins so.
   *
   * @returns {Array<{z: number, exact: boolean}>} exact where the letters
   *   are the whole symbol or the whole name
   */
  function elementsFor(letters) {
    const found = new Map();   // z -> how well: 0 the symbol, 1 the name, 2 a symbol begun, 3 a name begun
    const put = (z, how) => { if (!found.has(z) || found.get(z) > how) found.set(z, how); };
    C.ELEMENTS.forEach((el, z) => {
      if (!el || !z) return;
      const sym = el[0].toLowerCase(), name = el[1].toLowerCase();
      if (sym === letters) put(z, 0);
      else if (name === letters) put(z, 1);
      else if (sym.startsWith(letters)) put(z, 2);
      else if (name.startsWith(letters)) put(z, 3);
    });
    for (const [name, z] of OTHER_NAMES) {
      if (name === letters) put(z, 1);
      else if (name.startsWith(letters)) put(z, 3);
    }
    return [...found].sort((p, q) => (p[1] - q[1]) || (p[0] - q[0])).map(([z, how]) => ({ z, exact: how < 2 }));
  }

  /* One state of a nuclide, as a suggestion. */
  function row(n, k) {
    const st = n.s[k];
    const nm = C.name(n.z, n.a, k, n);
    return {
      z: n.z, a: n.a, k, key: nm.key, name: C.plainName(n.z, n.a, k, n), long: nm.long,
      life: st.st ? 'stable' : C.halfLifeShort(st) || '', stable: !!st.st,
    };
  }

  /* A nuclide's rows for an isomer label typed after it: none typed, the
     ground state; "m", every isomer, the one a search for it selects first;
     "m2", that one. */
  function statesFor(n, iso, withIsomers) {
    if (!iso) return withIsomers ? n.s.map((_, k) => k) : [0];
    if (n.s.length < 2) return [];
    if (iso === 'm') {
      const first = C.stateForLabel(n, 'm');
      return [first].concat(n.s.map((_, k) => k).filter((k) => k > 0 && k !== first));
    }
    const k = C.stateForLabel(n, iso);
    return k > 0 ? [k] : [];
  }

  /**
   * The nuclides to offer for what has been typed so far.
   *
   * @param {Object} idx - ensdf-core's index()
   * @param {string} text - the search field, as it stands
   * @param {number} [limit=8] - the most to offer
   * @returns {Array<{z, a, k, key, name, long, life, stable}>} key as the
   *   address has it ('99mTc'), name with superscripts ('⁹⁹ᵐTc'), long
   *   'technetium-99m', life the half-life in short or 'stable'
   */
  function suggest(idx, text, limit = 8) {
    const t = String(text || '').trim().toLowerCase().replace(/[‐-―]/g, '-').replace(/[\s-]+/g, '');
    if (!idx || !t) return [];
    /* A name of its own stands first once it is whole; begun, after what the letters are else the start of. */
    const own = namedSo(idx, t).slice(0, limit);
    const rest = listFor(idx, t, limit - own.length).filter((r) => !own.some((o) => o.z === r.z && o.a === r.a && o.k === r.k));
    return own.some((o) => o.whole) ? own.concat(rest) : rest.concat(own);
  }

  /* The nuclides that have a name besides their element's, by it: tritium, or its letter T; and "thor", which may be on its
     way to thoron. */
  function namedSo(idx, t) {
    const out = [];
    for (const [name, z, a] of C.OWN_NAMES) {
      const n = idx.get(z, a), whole = name === t || (t.length === 1 && a < 4 && name[0] === t);
      if (!n || !n.s || !n.s.length || !(whole || (t.length > 2 && name.startsWith(t)))) continue;
      const r = row(n, 0);
      out.push({ ...r, long: `${name}, ${r.long}`, whole });
    }
    return out;
  }

  function listFor(idx, t, limit) {
    const out = [];
    const seen = new Set();
    const add = (n, k) => {
      const id = `${n.z},${n.a},${k}`;
      if (out.length >= limit || seen.has(id) || !n.s[k]) return;
      seen.add(id);
      out.push(row(n, k));
    };
    const tb = tables(idx);

    /* The neutron is a name of its own, and the search reads "n" as it. */
    const neutron = idx.get(0, 1);
    if (neutron && neutron.s && neutron.s.length && (t === 'n' || t === '1n' || (t.length > 1 && 'neutron'.startsWith(t)))) add(neutron, 0);

    /* An isomer by the energy of its level, or the start of that: 124Sn (2325.01). */
    const level = /^([^(]+)\(([^()]*)\)?$/.exec(t);
    if (level) {
      const p = C.parseQuery(level[1]), n = p && p.a !== undefined && !p.iso && idx.get(p.z, p.a);
      if (n) n.s.forEach((st, k) => { if (k && String(st.e).toLowerCase().startsWith(level[2])) add(n, k); });
      return out;
    }

    /* A mass number alone: every nuclide that has it. */
    if (/^\d{1,3}$/.test(t)) {
      for (const n of tb.byA.get(+t) || []) add(n, 0);
      return out;
    }

    /* The mass number first, as in 60Co and 99mTc. "99mo" is molybdenum-99
       before it is an isomer of oxygen, as parseQuery() reads it. */
    let m = /^(\d{1,3})([a-z]*)$/.exec(t) || /^(\d{1,3})(m\d[a-z]*)$/.exec(t);
    if (m) {
      const isobars = tb.byA.get(+m[1]) || [];
      const readings = [['', m[2]]];
      const iso = /^(m\d?)([a-z]*)$/.exec(m[2]);
      if (iso) readings.push([iso[1], iso[2]]);
      /* The exact symbols of every reading come before the names only begun. */
      for (const exact of [true, false]) {
        for (const [label, letters] of readings) {
          if (!letters && !label) continue;
          const els = letters ? elementsFor(letters) : null;
          for (const n of isobars) {
            const el = els ? els.find((e) => e.z === n.z) : { exact: false };
            if (!el || el.exact !== exact) continue;
            for (const k of statesFor(n, label, el.exact && isobars.length > 0)) add(n, k);
          }
        }
      }
      return out;
    }

    /* The element first: Co, Co-60, cobalt, Tc-99m, U23. */
    m = /^([a-z]+)(\d{0,3})(m\d?)?$/.exec(t);
    if (!m) return out;
    const [, letters, digits, label] = m;
    const els = elementsFor(letters);
    if (!els.length) return out;
    /* No element has both a mass number and one that begins with it (3 and 30), so the order needs no more. */
    const matches = (z) => (tb.byZ.get(z) || []).filter((n) => !digits || String(n.a).startsWith(digits));
    const lists = els.map((e) => ({ ...e, list: matches(e.z) })).filter((e) => e.list.length);
    if (!lists.length) return out;
    /* The first element's own, with room kept for a few of the others, one
       nuclide each: "c" is carbon, and may be on its way to Ca, Cs or cobalt. */
    const others = Math.min(OTHERS, lists.length - 1);
    const room = Math.max(1, limit - others);
    for (const n of lists[0].list) {
      const whole = digits && String(n.a) === digits;
      for (const k of statesFor(n, label || '', whole)) if (out.length < room) add(n, k);
    }
    for (const e of lists.slice(1)) {
      const n = e.list[0];
      const ks = statesFor(n, label || '', false);
      if (ks.length) add(n, ks[0]);
    }
    /* What room is left goes to the first element again. */
    for (const n of lists[0].list) for (const k of statesFor(n, label || '', false)) add(n, k);
    return out;
  }

  return { suggest, elementsFor };
});
