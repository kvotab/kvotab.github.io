/* ==========================================================================
   ENSDF.HTML: THE NUCLIDES BEHIND THE PEAKS OF A WHOLE SPECTRUM

   ensdf-lines.js finds the nuclides that have a line at every energy asked
   for. The peaks of a measured spectrum are seldom one nuclide's: 661.7,
   1173.2 and 1332.5 keV are Cs-137 beside Co-60, and no nuclide has all
   three. Here a list of peaks is shared out among nuclides, one after the
   other: first the nuclide that explains the most of it, then the one that
   explains the most of what is left, until nothing is left that any nuclide
   explains well enough. No DOM in it, so Node runs it too.

     read()      a list of peaks as typed or pasted
     explain()   the nuclides that together explain the peaks, and what is left
     arithmetic()  a peak that others account for: an escape, a sum

   How well a nuclide explains peaks is judged by its other lines, which
   ought to be there as well. A line counts by its intensity and by how well
   a germanium detector sees its energy, about as 1/E above 150 keV. A
   nuclide's share is that of its lines, so counted, that have a peak; the
   strong lines that have none are named with it. It is a suggestion and no
   identification: nothing is known here of the areas of the peaks, of the
   background, or of the detector.

   One global: KVOT_ENSDF_PEAKS (module.exports under Node). Reads and
   follows lines with KVOT_ENSDF_LINES (ensdf-lines.js), which must load
   first.
   ========================================================================== */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./ensdf-lines.js') : root.KVOT_ENSDF_LINES);
  if (node) module.exports = api;
  else root.KVOT_ENSDF_PEAKS = api;
})(typeof self !== 'undefined' ? self : this, function (L) {
  'use strict';

  /* How many peaks one search takes. */
  const MOST = 100;
  /* A line explains a peak only if it counts for this much of the nuclide's strongest: without it Ra-226 is taken for
     238.6 keV by a line of one decay in 10^11. */
  const WEAKEST = 0.01;
  /* A line that counts for this much of the strongest ought to be seen, and is named where it has no peak. */
  const STRONG = 0.1;
  /* The least share a nuclide is taken with, and the least score. */
  const LEAST_SHARE = 0.2, LEAST_SCORE = 0.1;
  /* Two nuclides whose scores are this near explain the peaks equally well: the one with the stronger line goes first. */
  const TIE = 0.05;
  /* The energy of an electron at rest, keV: that of each of the two photons a positron ends in. */
  const ELECTRON = 510.999;
  /* About how well a germanium detector sees an energy, against 150 keV. */
  const seen = (e) => (e >= 150 ? 150 / e : 1);

  /* A number as a table has it: with a point or a comma for its decimals, or a power of ten, and with its MeV where read()
     has put the two together. */
  const isNumber = (t) => /^(\d+[.,]?\d*|[.,]\d+)(e[-+]?\d+)?(MeV)?$/i.test(t || '');
  /* What a table set out with blanks is made of. What stands in brackets belongs to what is before it: "Energy (keV)". */
  const CELLS = /[^\s;]+(?:[ ]+\([^)]{0,60}\))?/g;
  /* And its heading, where the unit may be written in other ways: "E [MeV]", "Energy / keV", "Energy in keV". */
  const TITLES = /[^\s;]+(?:[ ]+(?:[([][^)\]]{0,60}[)\]]|(?:[/,][ ]?|in[ ])?[km]ev\b))?/gi;

  /**
   * A list of peaks as typed or pasted: energies in keV, set apart by blanks,
   * semicolons or lines. What a spectrum program lists has a peak on each
   * line, and its area and more beside it: where several lines have as many
   * columns, more than one, only one of the columns is the energies. It is
   * the one with "energy", "keV", "MeV" or "centroid" at its head, or else
   * the first that is all numbers and does more than count the peaks. A line
   * may have fewer columns or more, as where only some peaks have a
   * nuclide's name after them, or a mark before them. Numbers that grow from
   * the first to the last, line after line, are a list that goes on over
   * several lines.
   *
   * @returns {{list: number[], bad: string[], more: boolean, column: number, columns: number}}
   *   column, columns: which of how many the energies were taken from, 1 of 1
   *   for a list that is no table
   */
  function read(text) {
    const lines = L.bare(String(text || '')).replace(/(\d)[ \t]*kev\b/gi, '$1').replace(/(\d)[ \t]*mev\b/gi, '$1MeV').split(/\r\n?|\n/).filter((t) => t.trim());
    const list = () => ({ ...L.energies(lines.join(' '), MOST), column: 1, columns: 1 });
    const most = (has) => lines.filter(has).length > lines.length / 2;
    /* Tabs set columns apart, and so do commas where the numbers have a point; or else blanks and semicolons do. */
    const mark = most((t) => t.includes('\t')) ? '\t' : most((t) => t.includes(',') && /\d\.\d/.test(t)) ? ',' : '';
    const rows = lines.map((t) => (mark ? t.split(mark).map((c) => c.trim().replace(/^"(.*)"$/, '$1')) : (t.match(CELLS) || [])));
    const peaks = rows.filter((r) => r.some(isNumber));
    /* As many columns as most of the lines have, and half of them at the least; of two such numbers the lower. */
    const of = (n) => peaks.filter((r) => r.length === n);
    const wide = [...new Set(peaks.map((r) => r.length))].filter((n) => of(n).length >= peaks.length / 2).sort((p, q) => (of(q).length - of(p).length) || (p - q))[0];
    const full = of(wide), words = rows.some((r) => r.some((c) => c && !isNumber(c)));
    if (!(wide > 1) || full.length < 3 || !(words || full.length === peaks.length)) return list();
    if (!words && full.flat().every((c, i, all) => !i || valueOf(c) > valueOf(all[i - 1]))) return list();
    if (mark === ',' && lines.slice(0, -1).every((t) => /,\s*$/.test(t))) return list();
    const first = rows.indexOf(full[0]), lineOf = new Map(rows.map((r, i) => [r, lines[i]]));
    const filled = full[0].map((_, c) => c).filter((c) => full.every((r) => isNumber(r[c])));
    const counts = (c) => { const v = full.map((r) => +r[c]); return v.every((x, i) => Number.isInteger(x) && (!i || x > v[i - 1])) && v[v.length - 1] - v[0] < 2 * v.length; };
    /* The words over each column, a line of the heading after the other, the one next to the numbers first. */
    const over = mark ? (t, i) => (rows[i].length === wide ? rows[i] : []) : wordsOver(full.map((r) => lineOf.get(r)), wide, filled.includes(0) && !counts(0));
    const heads = lines.slice(0, first).map(over).reverse();
    const named = (is) => { for (const h of heads) { const c = filled.find((x) => h[x] && is(h[x])); if (c !== undefined) return c; } return undefined; };
    const energy = (w) => /nerg|^e(?:\u03B3|[_ ]?g(?:amma)?)?$/i.test(w);
    const at = named((w) => energy(w) && !ANOTHER.test(w)) ?? named((w) => /[km]ev/i.test(w) && !ANOTHER.test(w)) ?? named((w) => /centroid/i.test(w)) ?? named(energy) ?? filled.find((c) => !counts(c));
    if (at === undefined) return list();
    /* A line of another length is a peak's where all up to the energy is of the same kind as in the others, a mark before
       it apart: "M 2 661.66 9000" is, and "Total 10700" is not. */
    const alike = (r) => r.length > at && r.slice(0, at + 1).every((c, i) => isNumber(c) === isNumber(full[0][i]));
    const cellOf = (r) => (r.length === wide || alike(r) ? r[at] : r.length > wide && !isNumber(r[0]) && alike(r.slice(1)) ? r[at + 1] : null);
    /* In MeV where that is over the column, or where the heading has no other unit and no peak is at 20 keV or more. */
    const said = lines.slice(0, first).join(' ');
    const inMeV = heads.some((h) => /mev/i.test(h[at] || '')) || (/mev/i.test(said) && !/kev/i.test(said) && full.every((r) => valueOf(r[at]) < 20));
    const got = L.energies(`${peaks.map(cellOf).filter((c) => c !== null).join(' ')}${inMeV ? ' MeV' : ''}`, MOST);
    const other = peaks.slice(peaks.indexOf(full[0])).filter((r) => cellOf(r) === null);
    return { ...got, bad: got.bad.concat(other.map((r) => r.join(' '))), column: at + 1, columns: wide };
  }
  const valueOf = (t) => parseFloat(t.replace(',', '.'));
  /* An energy that is not the peak's: "FWHM (keV)", "Range (keV)", "Library energy", "Energy error". */
  const ANOTHER = /fwhm|fwtm|width|range|resol|window|librar|tabul|start|end\b|err|unc|sigma|delta|diff|[\u00B1%]/i;

  /**
   * What stands over each column of a table set out with blanks, whose
   * heading may have more words than there are columns. A line with as many
   * words as columns has one for each: words with their unit, or by
   * themselves, or with those that belong together as one ("Net area",
   * "Peak No."). Otherwise, where the columns are in line, as a program
   * prints them, each word is over the column that it is nearest to. And
   * where they are not, as the blanks between them are lost on the way out
   * of many a report, only the first word of all is known to be over the
   * first column.
   *
   * @param {string[]} lines - those of the peaks, each with as many columns
   * @param {number} wide - how many
   * @param {boolean} begins - whether the first column may be the energies
   * @returns {function(string): string[]} for a line of the heading, the
   *   words over each column, with '' or nothing for one that has none
   */
  function wordsOver(lines, wide, begins) {
    const spans = lines.map((t) => [...t.matchAll(CELLS)].map((m) => [m.index, m.index + m[0].length]));
    const cols = spans[0].map((_, c) => spans.reduce(([from, to], s) => [Math.min(from, s[c][0]), Math.max(to, s[c][1])], [Infinity, 0]));
    const inLine = cols.every((col, c) => [0, 1].some((side) => spans.every((s) => s[c][side] === spans[0][c][side])) && (!c || col[0] > cols[c - 1][1]));
    return (t) => {
      const cells = t.match(TITLES) || [];
      if (cells.length === wide) return cells;
      const out = Array(wide).fill('');
      if (inLine) {
        for (const m of t.matchAll(/[^\s;]+/g)) {
          const mid = m.index + m[0].length / 2, off = cols.map(([from, to]) => Math.max(from - mid, mid - to, 0)), c = off.indexOf(Math.min(...off));
          out[c] = `${out[c]} ${m[0]}`.trim();
        }
        return out;
      }
      const joined = t.replace(BEFORE, '$1_');
      const fits = [t.match(/[^\s;]+/g) || [], joined.match(TITLES) || [], joined.replace(AFTER, '_').match(TITLES) || []].find((way) => way.length === wide);
      if (fits) return fits;
      if (begins && cells.length) out[0] = cells[0];
      return out;
    };
  }
  /* Words that go with the next one, and those that go with the one before. */
  const BEFORE = /\b(net|gross|peak|roi|rel\.?|relative|count|continuum|background)[ ]+(?=[^\s(;])/gi;
  const AFTER = /[ ]+(?=(?:unc|err|sigma|rate|no\b|nr\b|number))/gi;

  /* The lines of every nuclide that lives long enough, its own and those of the daughters it carries: kept for each
     list of lines and each half-life. */
  const TABLES = new WeakMap();
  function tableOf(rd, idx, minLifeS) {
    let per = TABLES.get(rd);
    if (!per) { per = new Map(); TABLES.set(rd, per); }
    let table = per.get(minLifeS);
    if (table) return table;
    const set = rd.g, own = new Map();
    for (let j = 0; j < set.n; j++) {
      const s = set.sets[set.who[j]], key = `${s[0]},${s[1]},${s[2]}`;
      if (!own.has(key)) own.set(key, []);
      own.get(key).push({ e: set.e[j], i: set.i[j], from: { z: s[0], a: s[1], k: s[2] }, mode: s[3], f: 1, ask: 0 });
    }
    const all = new Map();
    for (const n of idx.list) {
      (n.s || []).forEach((st, k) => {
        if (st.st || (minLifeS > 0 && !(st.ts >= minLifeS))) return;
        const key = `${n.z},${n.a},${k}`;
        all.set(key, { key, z: n.z, a: n.a, k, st, lines: (own.get(key) || []).slice() });
      });
    }
    if (minLifeS > 0) {
      for (const [key, by] of L.carriers(idx, minLifeS)) {
        for (const c of by) {
          const one = all.get(`${c.z},${c.a},${c.k}`);
          if (one && own.has(key)) for (const l of own.get(key)) one.lines.push({ ...l, i: l.i * c.f, f: c.f });
        }
      }
      for (const one of all.values()) one.lines = one.lines.filter((l) => !L.twiceTold(l, one));
    }
    table = [...all.values()].filter((one) => one.lines.length);
    per.set(minLifeS, table);
    return table;
  }

  /* What a nuclide explains of the peaks: null for nothing. */
  function weigh(one, peaks, opt) {
    let all = 0, most = 0;
    const inRange = one.lines.filter((l) => l.e >= opt.from && l.e <= opt.to);
    for (const l of inRange) { const w = l.i * seen(l.e); all += w; if (w > most) most = w; }
    if (!(all > 0)) return null;
    const hits = new Map(), missing = [];
    let got = 0;
    for (const l of inRange) {
      const w = l.i * seen(l.e);
      if (w < WEAKEST * most) continue;
      let at = -1, off = Infinity;
      peaks.forEach((p, i) => { const d = Math.abs(p - l.e); if (d <= opt.tol && d < off) { off = d; at = i; } });
      if (at < 0) { if (w >= STRONG * most) missing.push({ e: l.e, i: l.i, from: l.from, w }); continue; }
      got += w;
      const h = hits.get(at);
      if (!h || w > h.w) hits.set(at, { peak: at, e: l.e, i: l.i, de: l.e - peaks[at], from: l.from, w });
    }
    if (!hits.size) return null;
    missing.sort((p, q) => q.w - p.w);
    return { key: one.key, z: one.z, a: one.a, k: one.k, st: one.st, hits, missing, share: got / all };
  }

  /**
   * The nuclides that together explain a list of peaks.
   *
   * @param {Object} rd - ensdf-lines' ready()
   * @param {Object} idx - ensdf-core's index()
   * @param {{peaks: number[], tol?: number, from?: number, to?: number, minLifeS?: number}} opt
   *   tol: how far a line may be from its peak, keV; from, to: the range that
   *   was measured, keV, outside of which no line is missed; minLifeS: the
   *   least half-life of a nuclide, in seconds: the shorter-lived daughters
   *   are counted with it, in equilibrium
   * @returns {{found: Array, left: Array, aside: number[], outside: number[]}}
   *   found, in the order they were taken: {key, z, a, k, st, share, hits: [{peak,
   *     e, i, de, from}], missing: [{e, i, from}], or: Array}, where peak is
   *     the number of the peak, missing the strong lines that have none, and
   *     `or` other nuclides that explain the same peaks nearly as well
   *   left: {peak, near: [the likeliest nuclides for it, as in found]}
   *   aside: the numbers of the peaks at 511 keV, the annihilation of
   *     positrons, for which no nuclide is chosen
   *   outside: the peaks that lie outside the range
   */
  function explain(rd, idx, opt) {
    const o = { tol: opt.tol > 0 ? opt.tol : 0.01, from: opt.from >= 0 ? opt.from : 0, to: opt.to > 0 ? opt.to : Infinity, minLifeS: opt.minLifeS > 0 ? opt.minLifeS : 0 };
    const peaks = opt.peaks || [];
    const inside = (e) => e >= o.from && e <= o.to;
    /* Peaks outside the range keep their numbers and are looked for by nobody. */
    const asked = peaks.map((e) => (inside(e) ? e : NaN));
    const cands = tableOf(rd, idx, o.minLifeS).map((one) => weigh(one, asked, o)).filter(Boolean);
    /* A peak at 511 keV is there in nearly every spectrum, whatever made it: no nuclide is chosen for it. */
    const aside = asked.map((e, i) => (Math.abs(e - ELECTRON) <= o.tol ? i : -1)).filter((i) => i >= 0);
    const left = new Set(asked.map((e, i) => (Number.isNaN(e) || aside.includes(i) ? -1 : i)).filter((i) => i >= 0));
    const score = (c) => { let s = 0; for (const [p, h] of c.hits) if (left.has(p)) s += 1 - Math.abs(h.de) / (2 * o.tol); return s * c.share; };
    const strongest = (c) => { let m = 0; for (const [p, h] of c.hits) if (left.has(p) && h.i > m) m = h.i; return m; };
    const able = cands.filter((c) => c.share >= LEAST_SHARE);
    const taken = [];
    while (left.size) {
      const now = able.filter((c) => !taken.some((t) => t.c === c)).map((c) => ({ c, s: score(c) })).filter((x) => x.s > LEAST_SCORE).sort((p, q) => q.s - p.s);
      if (!now.length) break;
      const near = now.filter((x) => x.s >= now[0].s * (1 - TIE));
      near.sort((p, q) => (strongest(q.c) - strongest(p.c)) || (q.s - p.s));
      const best = near[0];
      const mine = [...best.c.hits.keys()].filter((p) => left.has(p));
      /* Others that would do nearly as well for just these peaks. */
      const or = now.filter((x) => x !== best && x.s >= best.s * 0.8 && mine.every((p) => x.c.hits.has(p))).slice(0, 4).map((x) => x.c);
      taken.push({ c: best.c, s: best.s, mine, or });
      for (const p of best.c.hits.keys()) left.delete(p);
    }
    /* One taken early for some peaks, all of which a later one explains and more besides, was not needed: 238.6, 583.2 and
       911.2 keV give U-232 first and then Th-232, whose chain has them all. */
    const needed = taken.filter((t, i) => !taken.slice(i + 1).some((u) => u.c.hits.size > t.c.hits.size && [...t.c.hits.keys()].every((p) => u.c.hits.has(p))));
    const out = (c) => ({ key: c.key, z: c.z, a: c.a, k: c.k, st: c.st, share: c.share, hits: [...c.hits.values()].sort((p, q) => p.peak - q.peak), missing: c.missing });
    return {
      found: needed.map((t) => ({ ...out(t.c), or: t.or.filter((c) => !needed.some((n) => n.c === c)).map(out) })),
      left: [...left].sort((p, q) => p - q).map((p) => ({ peak: p, near: cands.filter((c) => c.hits.has(p)).sort((x, y) => (y.share - x.share) || (y.hits.get(p).i - x.hits.get(p).i)).slice(0, 3).map(out) })),
      aside,
      outside: peaks.filter((e) => !inside(e)),
    };
  }

  /**
   * What other peaks of the list make of one: the escape from the detector
   * of one or both of the photons that a pair ends in, which needs a gamma
   * ray of more than 1022 keV, and two photons counted as one.
   *
   * @returns {Array<{what: string, of: number[]}>} what: 'escape', 'escape2'
   *   or 'sum'; of: the energies it is made of
   */
  function arithmetic(peak, peaks, tol) {
    const out = [], near = (e) => Math.abs(e - peak) <= tol;
    const others = peaks.filter((e) => e !== peak);
    for (const e of others) {
      if (e <= 2 * ELECTRON) continue;
      /* One photon less than a peak that is itself one photon less than another is two less than that, which is told. */
      if (near(e - ELECTRON) && !others.some((f) => Math.abs(f - ELECTRON - e) <= tol)) out.push({ what: 'escape', of: [e] });
      if (near(e - 2 * ELECTRON)) out.push({ what: 'escape2', of: [e] });
    }
    others.forEach((e, i) => { for (const f of others.slice(i)) if (near(e + f)) out.push({ what: 'sum', of: [e, f] }); });
    return out;
  }

  return { MOST, read, explain, arithmetic };
});
