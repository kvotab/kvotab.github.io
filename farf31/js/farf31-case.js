/* ==========================================================================
   FARF31.HTML: THE CASE, THE RULES

   What the page calculates from, and what may be done to it:

     sanitize, forJson     a case from anything (a file, the browser's store,
     copy, same            a link), every field checked; and back to JSON
     renameNuclide,        changes to the nuclides that keep the chains and
     removeNuclide,        the release series right
     moveNuclide,
     setShared, addRow,
     setNuclides, paste
     modelInput            the case as Farf31Model.run takes it, or a sentence
                           saying what it lacks
     hints                 inputs that look like another unit, a half-life far
                           from the known one, a chain that runs backwards
     differences           what two cases do not have in common
     History               undo and redo
     toLink, fromLink      a case in a web address

   A case is

     { casename, print, diffusivity: 'SINGLE' | 'ELEMENT_SPECIFIC',
       params: { tw, Pe, aw, F, awMode: 'aw' | 'F', eps, de, x0, rho },
       nuclides: [{ name, thalf, kd, ka, de, factor, daughter, source }],
       series: { <name>: [[time (a), rate (mol/a)], ...] },
       settings: { method, check, allResponses, tStart, tEnd, perDecade,
                   relint, npMax, npMin, bqMin } }

   in the page's units (a, m, kg, mol); `factor` is Sv/Bq, null when there is
   none. Kd, Ka and De belong to the element: nuclides whose names share their
   first two characters share them, as in FARF31's KDR_XX.

   No DOM: runs in the page and under Node for the tests.
   ONE GLOBAL: Farf31Case.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  /* eslint-disable global-require */
  const api = factory(node ? require('./farf31-model.js') : root.Farf31Model, node ? require('./farf31-text.js') : root.Farf31Text, node ? require('./farf31-io.js') : root.Farf31IO, node ? require('./farf31-data.js') : root.Farf31Data);
  if (node) module.exports = api;
  root.Farf31Case = api;
}(typeof self !== 'undefined' ? self : this, function (M, T, IO, DATA) {
  'use strict';

  const SETTINGS = Object.freeze({ method: 'parabola', check: true, allResponses: true, tStart: null, tEnd: null, perDecade: null, relint: null, npMax: null, npMin: null, bqMin: null });
  const DEFAULT_SERIES = Object.freeze([[0, 1e-3], [1e5, 1e-3]]);
  const keyOf = (name) => IO.elementKey(name);

  /* ----------------------------------------------------------------------
     A case from anything, and back
     ---------------------------------------------------------------------- */

  /** A case with every field checked, or null when there is none in it. */
  function sanitize(o) {
    if (!o || typeof o !== 'object') return null;
    const num = (v, def) => { if (v === 'inf' || v === Infinity) return Infinity; const x = v === null || v === '' || typeof v === 'boolean' ? NaN : Number(v); return Number.isFinite(x) ? x : def; };
    const p = o.params || {};
    const k = {
      casename: typeof o.casename === 'string' && o.casename.trim() ? o.casename.trim().replace(/\s+/g, '_').slice(0, 80) : 'farf',
      print: ['ON', 'OFF', 'DEBUG'].includes(o.print) ? o.print : 'DEBUG',
      diffusivity: o.diffusivity === 'ELEMENT_SPECIFIC' ? 'ELEMENT_SPECIFIC' : 'SINGLE',
      params: {
        tw: num(p.tw, 100), Pe: num(p.Pe, 10), aw: num(p.aw, 1000), F: num(p.F, NaN), awMode: p.awMode === 'F' ? 'F' : 'aw',
        eps: num(p.eps, 0.005), de: num(p.de, 3e-6), x0: num(p.x0, 1), rho: num(p.rho, 2700),
      },
      nuclides: [],
      series: {},
      settings: { ...SETTINGS },
    };
    if (!Number.isFinite(k.params.F)) k.params.F = k.params.tw * k.params.aw;
    tie(k.params);
    const seen = new Set();
    for (const n of Array.isArray(o.nuclides) ? o.nuclides : []) {
      if (!n || typeof n.name !== 'string' || !n.name.trim()) continue;
      const name = n.name.trim();
      if (seen.has(name.toUpperCase())) continue;   // a second row of the same name would share its release series
      seen.add(name.toUpperCase());
      const ka = num(n.ka, 0), factor = num(n.factor, null);
      k.nuclides.push({
        name, thalf: num(n.thalf, 1e4), kd: num(n.kd, 0), ka: ka >= 0 && ka !== Infinity ? ka : 0, de: num(n.de, k.params.de),
        factor: factor !== null && factor >= 0 && factor !== Infinity ? factor : null, daughter: !!n.daughter, source: !!n.source,
      });
    }
    endChain(k);
    const s = o.series && typeof o.series === 'object' ? o.series : {};
    for (const n of k.nuclides) {
      const pts = s[n.name];
      if (!Array.isArray(pts)) continue;
      const clean = pts.filter((q) => Array.isArray(q) && q.length >= 2 && Number.isFinite(Number(q[0])) && Number.isFinite(Number(q[1]))).map((q) => [Number(q[0]), Number(q[1])]);
      if (clean.length) k.series[n.name] = clean;
    }
    const st = o.settings && typeof o.settings === 'object' ? o.settings : {};
    if (['parabola', 'talbot', 'dehoog'].includes(st.method)) k.settings.method = st.method;
    for (const key of ['check', 'allResponses']) if (typeof st[key] === 'boolean') k.settings[key] = st[key];
    for (const key of ['tStart', 'tEnd', 'perDecade', 'relint', 'npMax', 'npMin', 'bqMin']) {
      const x = Number(st[key]);
      k.settings[key] = st[key] !== null && st[key] !== undefined && st[key] !== '' && Number.isFinite(x) && x >= 0 ? x : null;
    }
    return k;
  }

  /** aw and F say the same in two ways, F = tw·aw: the one that is given
      (awMode) decides the other. */
  function tie(p) { if (p.awMode !== 'F') p.F = p.tw * p.aw; else if (p.tw > 0) p.aw = p.F / p.tw; }

  /** The last nuclide of the list has no next one to decay into. */
  function endChain(k) { if (k.nuclides.length) k.nuclides[k.nuclides.length - 1].daughter = false; }

  /** A case as JSON takes it: infinity is 'inf'. */
  const forJson = (k) => JSON.parse(JSON.stringify(k, (key, v) => (v === Infinity ? 'inf' : v)));
  const copy = (k) => sanitize(forJson(k));
  const textOf = (k) => JSON.stringify(k, (key, v) => (v === Infinity ? 'inf' : v));
  const same = (a, b) => textOf(a) === textOf(b);
  /** One of farf31-data.js's examples as a case. */
  function example(id) {
    const ex = DATA.EXAMPLES.find((e) => e.id === id) || DATA.EXAMPLES[0];
    return sanitize(forJson(ex));
  }

  /* ----------------------------------------------------------------------
     The nuclides
     ---------------------------------------------------------------------- */

  /** Why a text cannot be the name of row `i`, or '' when it can. */
  function nameError(k, i, name) {
    const v = String(name).trim();
    if (!v || !/^[A-Za-zÅÄÖåäö]/.test(v) || /[\s,;#"<>]/.test(v)) return 'A name: letters, then digits, no spaces (U238, Am241)';
    const at = k.nuclides.findIndex((n, q) => q !== i && n.name.toUpperCase() === v.toUpperCase());
    return at >= 0 ? `${k.nuclides[at].name} is already in row ${at + 1}` : '';
  }

  /**
   * Give row `i` another name; its release goes with it. A name the page
   * knows brings its half-life, unless the row had one of its own, and an
   * element the case has already brings its Kd, Ka and De.
   * @returns {string} why not, or ''
   */
  function renameNuclide(k, i, name) {
    const v = String(name).trim(), n = k.nuclides[i], error = nameError(k, i, v);
    if (error || !n || v === n.name) return error;
    const old = n.name, known = DATA.halfLife(old);
    const untouched = known ? n.thalf === known : /^N\d+$/.test(old) && n.thalf === 1e4;
    if (k.series[old]) { const s = k.series[old]; delete k.series[old]; k.series[v] = s; }
    n.name = v;
    const of = k.nuclides.find((m) => m !== n && keyOf(m.name) === keyOf(v));
    if (of) { n.kd = of.kd; n.ka = of.ka; n.de = of.de; }
    if (DATA.halfLife(v) && untouched) n.thalf = DATA.halfLife(v);
    return '';
  }

  /** Whether the half-life of a row that has just got its name is yet to be
      looked up: the page has none for that name, or cannot tell by itself
      whether the one there is was typed or came with the name before. */
  const unsure = (n, old, was) => n.thalf === was && (!DATA.halfLife(n.name) || (n.thalf !== DATA.halfLife(n.name) && !DATA.halfLife(old) && !/^N\d+$/.test(old)));

  /** A row more, with a name that no other has: "N5". The first of all is a source. */
  function addRow(k) {
    let q = k.nuclides.length + 1;
    while (k.nuclides.some((n) => n.name.toUpperCase() === `N${q}`)) q++;
    k.nuclides.push({ name: `N${q}`, thalf: 1e4, kd: 0, ka: 0, de: k.params.de, factor: null, daughter: false, source: false });
    if (k.nuclides.length === 1) setSource(k, 0, true);
  }

  /** Take row `i` out. In the middle of a chain its parent then decays into
      what it decayed into; the last of a chain leaves its parent the last. */
  function removeNuclide(k, i) {
    const n = k.nuclides[i];
    if (!n) return;
    if (i > 0 && k.nuclides[i - 1].daughter && !n.daughter) k.nuclides[i - 1].daughter = false;
    k.nuclides.splice(i, 1);
    delete k.series[n.name];
  }

  /** Move row `i` up (-1) or down (1). The rows change places and the
      chains stay where they are: which row decays into the next is a matter
      of the place, not of the nuclide. */
  function moveNuclide(k, i, d) {
    const j = i + d;
    if (j < 0 || j >= k.nuclides.length || i < 0 || i >= k.nuclides.length) return false;
    const [a, b] = [k.nuclides[i], k.nuclides[j]];
    [a.daughter, b.daughter] = [b.daughter, a.daughter];
    k.nuclides[i] = b; k.nuclides[j] = a;
    endChain(k);
    return true;
  }

  /** Kd, Ka or De of row `i`, and of the rows with the same element key. */
  function setShared(k, i, field, x) {
    const key = keyOf(k.nuclides[i].name);
    for (const m of k.nuclides) if (keyOf(m.name) === key) m[field] = x;
  }

  /**
   * Rows for these names, the values of elements the case has kept.
   * @param {Array<{name, thalf?, daughter?, source?}>} rows
   */
  function makeRows(k, rows) {
    const old = new Map(k.nuclides.map((n) => [keyOf(n.name), n]));
    return rows.map((r) => {
      const o = old.get(keyOf(r.name));
      const was = k.nuclides.find((n) => n.name.toUpperCase() === r.name.toUpperCase());
      return {
        name: r.name, thalf: r.thalf || DATA.halfLife(r.name) || (was ? was.thalf : 1e4),
        kd: o ? o.kd : 0, ka: o ? o.ka || 0 : 0, de: o ? o.de : k.params.de, factor: was ? was.factor : null,
        daughter: !!r.daughter, source: !!r.source,
      };
    });
  }

  /** Put rows in the place of all there are, or after them. Series of the
      nuclides that stay are kept; a new source gets a plain one. */
  function setNuclides(k, rows, after) {
    const made = makeRows(k, rows);
    if (after) {
      const have = new Set(k.nuclides.map((n) => n.name.toUpperCase()));
      const add = made.filter((n, i) => {
        if (!have.has(n.name.toUpperCase())) return true;
        if (i > 0) made[i - 1].daughter = false;   // the chain is cut where a nuclide is in the case already
        return false;
      });
      k.nuclides = k.nuclides.concat(add);
    } else k.nuclides = made;
    endChain(k);
    const series = {};
    for (const n of k.nuclides) {
      if (k.series[n.name]) series[n.name] = k.series[n.name];
      else if (n.source) series[n.name] = DEFAULT_SERIES.map((q) => q.slice());
    }
    k.series = series;
  }

  /** Mark a row as a source or not; a new source gets a plain series. */
  function setSource(k, i, on) {
    const n = k.nuclides[i];
    n.source = !!on;
    if (on && !k.series[n.name]) k.series[n.name] = DEFAULT_SERIES.map((q) => q.slice());
  }

  /** The chains of the case: lists of row numbers. */
  function chains(k) {
    const out = [];
    k.nuclides.forEach((n, i) => { if (i > 0 && k.nuclides[i - 1].daughter) out[out.length - 1].push(i); else out.push([i]); });
    return out;
  }

  /* ----------------------------------------------------------------------
     What the model is given
     ---------------------------------------------------------------------- */

  const effectiveAw = (k) => (k.params.awMode === 'F' ? k.params.F / k.params.tw : k.params.aw);
  const fFactor = (k) => (k.params.awMode === 'F' ? k.params.F : k.params.tw * k.params.aw);

  /** The case as Farf31Model.run takes it, { input }, or { error }: why it
      cannot be run, as a sentence, and `at`: 'nuclides' or 'series' when it
      has no release to enter the tube, else 'settings'. */
  function modelInput(k) {
    const p = k.params;
    if (!k.nuclides.length) return { error: 'There are no nuclides: add one on the Input tab, or load an example.', at: 'nuclides' };
    const names = k.nuclides.map((n) => n.name.toUpperCase());
    const dup = names.find((n, i) => names.indexOf(n) !== i);
    if (dup) return { error: `Two nuclides are called ${dup}.`, at: 'nuclides' };
    const src = k.nuclides.filter((n) => n.source);
    if (!src.length) return { error: 'No nuclide has a release: tick “Source” for one on the Input tab.', at: 'nuclides' };
    for (const n of src) if (!k.series[n.name] || k.series[n.name].length < 2) return { error: `${n.name} is a source but has no release series (Input tab).`, at: 'series' };
    const s = k.settings;
    if (s.tStart !== null && s.tEnd !== null && s.tEnd <= s.tStart) return { error: `The output is asked for from ${T.fmt(s.tStart)} to ${T.fmt(s.tEnd)} a: the end must come after the start (Numerics and output).`, at: 'settings' };
    const settings = { method: s.method, check: s.check, allResponses: s.allResponses };
    for (const key of ['tStart', 'tEnd', 'perDecade', 'relint', 'npMax', 'npMin']) if (s[key] !== null) settings[key] = s[key];
    const series = {};
    for (const n of src) series[n.name] = k.series[n.name];
    const params = { tw: p.tw, Pe: p.Pe, aw: effectiveAw(k), eps: p.eps, x0: p.x0, rho: p.rho };
    const nuclides = k.nuclides.map((n) => ({ name: n.name, thalf: n.thalf, kd: n.kd, ka: n.ka || 0, de: k.diffusivity === 'SINGLE' ? p.de : n.de, daughter: n.daughter, source: n.source }));
    // what the model cannot calculate, such as a chain of which one member does not diffuse; with a negative travel time it has nothing to do
    if (!(p.tw < 0)) try { M.prepare({ ...params, nuclides }); } catch (e) { return { error: e.message, at: 'settings' }; }
    return { input: { params, nuclides, series, settings } };
  }

  /* ----------------------------------------------------------------------
     Inputs that look wrong
     ---------------------------------------------------------------------- */

  /**
   * What looks like a slip. Each is { at, i, text, fix }: `at` the field
   * (a key of params, or 'thalf', 'kd', 'chain', 'series'), `i` the row for
   * a nuclide's, `fix` { label, value } when the page can put it right.
   */
  function hints(k) {
    const out = [], p = k.params;
    const say = (at, text, fix, i) => out.push({ at, i, text, fix: fix || null });
    const de = (v, at, i) => {
      if (v > 0 && v < 1e-9) say(at, `${T.fmt(v)} m²/a is ${T.fmt(v / T.YEAR, 2)} m²/s, far below any rock’s: is the number in m²/s?`, { label: `Read it as ${T.fmt(v)} m²/s`, value: v * T.YEAR }, i);
      else if (v > 0.1) say(at, `Diffusion in water itself is about 0.06 m²/a.`, null, i);
    };
    if (k.diffusivity === 'SINGLE') de(p.de, 'de');
    if (p.eps > 1) say('eps', 'A porosity is a share of the volume, 1 at most.', { label: `Read it as ${T.fmt(p.eps)} %`, value: p.eps / 100 });
    if (p.rho > 0 && p.rho < 100) say('rho', `${T.fmt(p.rho)} kg/m³ is lighter than any rock.`, { label: `Read it as ${T.fmt(p.rho)} g/cm³`, value: p.rho * 1000 });
    if (p.Pe > 0 && p.Pe < 0.5) say('Pe', 'Below 1 the dispersion reaches farther than the tube is long.');
    const elements = new Set();
    k.nuclides.forEach((n, i) => {
      const key = keyOf(n.name);
      if (!elements.has(key)) {
        elements.add(key);
        if (n.kd >= 50) say('kd', `A Kd of ${T.fmt(n.kd)} m³/kg for ${n.name} is very high: is it in L/kg or mL/g?`, { label: `Read it as ${T.fmt(n.kd)} L/kg`, value: n.kd / 1000 }, i);
        if (k.diffusivity === 'ELEMENT_SPECIFIC') de(n.de, 'nde', i);
      }
      const known = DATA.halfLife(n.name);
      if (known && Math.abs(n.thalf / known - 1) > 0.1) say('thalf', `The half-life of ${n.name} is ${T.fmt(n.thalf)} a here; the page’s own value is ${T.fmt(known)} a.`, { label: `Use ${T.fmt(known)} a`, value: known }, i);
      if (n.daughter && i + 1 < k.nuclides.length) {
        const order = decayOrder(n.name, k.nuclides[i + 1].name);
        if (order < 0) say('chain', `${n.name} does not decay into ${k.nuclides[i + 1].name}; it is the other way round.`, null, i);
        else if (order === 0) say('chain', `${n.name} and ${k.nuclides[i + 1].name} are not of the same decay series.`, null, i);
      }
      if (n.source && k.series[n.name]) {
        const s = k.series[n.name];
        if (s.some(([, v]) => v < 0)) say('series', `The release of ${n.name} is below zero in places.`, null, i);
        else if (!s.some(([, v]) => v > 0)) say('series', `The release of ${n.name} is zero all the way.`, null, i);
      }
    });
    return out;
  }

  /** 1 when the first of two known nuclides comes before the second in one of
      the decay series, -1 when after it, 0 when they are of different ones,
      NaN when either is not in any (nothing is said of it then). */
  function decayOrder(a, b) {
    const lists = DATA.PRESETS.filter((q) => q.chain).map((q) => q.chain.map((n) => n.toUpperCase()));
    const A = a.toUpperCase(), B = b.toUpperCase();
    if (![A, B].every((n) => lists.some((l) => l.includes(n)))) return NaN;
    for (const l of lists) if (l.includes(A) && l.includes(B)) return Math.sign(l.indexOf(B) - l.indexOf(A));
    return 0;
  }

  /* ----------------------------------------------------------------------
     Cells copied from a spreadsheet, put into the table of the nuclides
     ---------------------------------------------------------------------- */

  const notBelow = (x) => (x >= 0 ? '' : 'zero or a positive number');
  /* The table's columns: what a heading over pasted ones may call them (`is`),
     what their numbers are, and why one of them cannot be (`bad`). */
  const COLUMNS = [
    { field: 'name', called: 'Name', is: /^(name|nuclide|nuklid|isotope?)/i },
    { field: 'thalf', called: 'Half-life', kind: 'time', inf: true, is: /^(t\s*(½|1\/2)|half|halv)/i, bad: (x) => (x > 0 ? '' : 'a positive number of years, or inf for a stable nuclide') },
    { field: 'kd', called: 'Kd', kind: 'Kd', is: /^kd/i, bad: notBelow },
    { field: 'ka', called: 'Ka', kind: 'Ka', is: /^ka/i, bad: notBelow },
    { field: 'de', called: 'De', kind: 'De', is: /^(de(?![a-z])|diffus)/i, bad: notBelow },
    { field: 'factor', called: 'Factor', kind: 'factor', is: /^(dose|factor)/i, bad: notBelow },
  ];

  /**
   * What the first of some pasted lines says of the columns, when it is a
   * heading: [{ column, unit, head }], `column` one of COLUMNS or undefined
   * for a column that is none of the table's; null when it is not one.
   */
  function headings(cells) {
    const heads = cells.map((text) => ({ ...T.heading(text), text })), of = heads.map((h) => COLUMNS.find((c) => c.is.test(h.name)));
    if (!of.some(Boolean) || !cells.every((v) => Number.isNaN(T.number(v)))) return null;
    return heads.map((h, q) => {
      const c = of[q], rest = c && !h.unit ? h.name.replace(c.is, '').trim() : '';   // "Kd L/kg"
      return { column: of.indexOf(c) === q ? c : undefined, unit: h.unit || (c && rest && !Number.isNaN(T.unitFactor(rest, c.kind)) ? rest : ''), head: h.text };
    });
  }

  /**
   * A copy of the case with the cells in it, from row `top` and the column
   * `field` on; rows it has not are added. A heading over the cells says which
   * column is which; without one they are in the table's own order.
   * @param {string} text  rows of cells, tabs between them
   * @returns {{kase, rows, named, unused, error}}  `rows` how many there were;
   *   `named` the rows with a new name whose half-life is yet to be looked up:
   *   [{ name, old, was }]; `unused` the headings of columns
   *   that are none of the table's; `error` why nothing was taken, or ''
   */
  function paste(kase, text, top, field) {
    const k = copy(kase), lines = String(text).replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').map((l) => l.split('\t').map((c) => c.trim()));
    const fail = (error) => ({ kase: null, rows: 0, named: [], unused: [], error }), small = (s) => `${s[0].toLowerCase()}${s.slice(1)}`, short = (v) => `“${T.clip(v, 20)}”`;
    const shown = COLUMNS.filter((c) => c.field !== 'de' || k.diffusivity !== 'SINGLE'), from = shown.findIndex((c) => c.field === field);
    const by = lines.length > 1 ? headings(lines[0]) : null;
    if (by && field === 'name' && !by.some((h) => h.column === COLUMNS[0]) && !by[0].column) by[0].column = COLUMNS[0];   // whatever the names are called
    // a line over the numbers that says nothing the page knows is no row either
    const bare = !by && lines.length > 1 && lines[0].every((v, q) => { const c = shown[from + q]; return !c || !v || (c.field === 'name' ? !/\d/.test(v) : Number.isNaN(T.quantity(v, c.kind, c.inf).value)); });
    if (by || bare) lines.shift();
    const column = (q) => (by ? (by[q] || {}).column : shown[from + q]), at = by ? by.findIndex((h) => h.column === COLUMNS[0]) : -from;   // where the names are
    const named = new Map(), unused = by ? by.filter((h) => h.head && !shown.includes(h.column)).map((h) => h.head) : [];
    if (by) for (const h of by) if (h.unit && h.column && h.column.kind && Number.isNaN(T.unitFactor(h.unit, h.column.kind))) return fail(`The column ${short(h.head)}: “${h.unit}” is not a unit of ${h.column.called}.`);
    for (let r = 0; r < lines.length; r++) {
      const i = top + r, name = lines[r][at];
      if (i >= k.nuclides.length) {
        if (!name) return fail(`${lines.length} rows from row ${top + 1} are more than the table has. Paste them with their names, from the first column.`);
        addRow(k);
      }
      const n = k.nuclides[i];
      if (name) {   // before the numbers: Kd is the element's
        const old = n.name, was = n.thalf, why = renameNuclide(k, i, name.replace(/^([A-Za-z]{1,3})[-\s](\d)/, '$1$2'));
        if (why) return fail(`Row ${r + 1}, Name: ${/^A name/.test(why) ? `${short(name)} instead of ${small(why)}` : why}.`);
        if (n.name !== old && unsure(n, old, was)) named.set(i, { name: n.name, old, was });
      }
      for (let q = 0; q < lines[r].length; q++) {
        const c = column(q), v = lines[r][q];
        if (!v || q === at || !shown.includes(c)) continue;
        const unit = by && by[q].unit && !Number.isNaN(T.number(v)) ? ` ${by[q].unit}` : '', x = T.quantity(v + unit, c.kind, c.inf), why = x.error || c.bad(x.value);
        if (why) return fail(`Row ${r + 1}, ${c.called}: ${short(v)}${why.startsWith('“') ? ': ' : ' instead of '}${small(why)}.`);
        if (c.field === 'thalf') named.delete(i);
        if (c.field === 'thalf' || c.field === 'factor') n[c.field] = x.value; else setShared(k, i, c.field, x.value);
      }
    }
    return { kase: k, rows: lines.length, named: [...named.values()], unused, error: '' };
  }

  /* ----------------------------------------------------------------------
     What two cases do not have in common
     ---------------------------------------------------------------------- */

  const METHOD = { parabola: 'saddle-point contour', talbot: 'Talbot’s fixed contour', dehoog: 'de Hoog' };

  /** The amount of a series, mol. */
  function amount(s) {
    let mass = 0;
    for (let q = 0; q + 1 < (s || []).length; q++) mass += 0.5 * (s[q + 1][0] - s[q][0]) * (s[q][1] + s[q + 1][1]);
    return mass;
  }

  /** The inputs that differ: [{ what, a, b }], a and b as they are written;
      numerics last. Both cases' texts, so a table of many can be made of it. */
  function inputsOf(k) {
    const p = k.params, m = new Map(), unit = (v, u) => `${T.fmt(v)}${u ? ` ${u}` : ''}`;
    m.set('tw', unit(p.tw, 'a')); m.set('Pe', unit(p.Pe));
    m.set('F', unit(fFactor(k), 'a/m')); m.set('aw', unit(effectiveAw(k), '1/m'));
    m.set('ε', unit(p.eps));
    if (k.diffusivity === 'SINGLE') m.set('De', unit(p.de, 'm²/a'));
    m.set('x0', unit(p.x0, 'm')); m.set('ρ', unit(p.rho, 'kg/m³'));
    m.set('nuclides', chains(k).map((c) => c.map((i) => k.nuclides[i].name).join(' → ')).join(', '));
    const elements = new Map();
    for (const n of k.nuclides) {
      const key = keyOf(n.name);
      if (!elements.has(key)) elements.set(key, k.nuclides.filter((q) => keyOf(q.name) === key).map((q) => q.name).join(', '));
      m.set(`T½ of ${n.name}`, unit(n.thalf, 'a'));
      m.set(`Kd of ${elements.get(key)}`, unit(n.kd, 'm³/kg'));
      m.set(`Ka of ${elements.get(key)}`, unit(n.ka || 0, 'm'));
      if (k.diffusivity !== 'SINGLE') m.set(`De of ${elements.get(key)}`, unit(n.de, 'm²/a'));
      m.set(`factor of ${n.name}`, n.factor === null || n.factor === undefined ? '–' : unit(n.factor, 'Sv/Bq'));
      const s = n.source ? k.series[n.name] : null;
      m.set(`release of ${n.name}`, s ? `${T.fmt(amount(s))} mol, ${T.fmt(s[0][0])} to ${T.fmt(s[s.length - 1][0])} a, ${s.length} points` : 'none');
    }
    m.set('inversion', METHOD[k.settings.method]);
    return m;
  }

  function differences(a, b) {
    const A = inputsOf(a), B = inputsOf(b), out = [];
    for (const what of new Set([...A.keys(), ...B.keys()])) {
      const x = A.has(what) ? A.get(what) : '–', y = B.has(what) ? B.get(what) : '–';
      if (x !== y) out.push({ what, a: x, b: y });
      else if (what.startsWith('release of ') && x !== 'none') {
        const name = what.slice(11);
        if (JSON.stringify(a.series[name]) !== JSON.stringify(b.series[name])) out.push({ what, a: `${x} (another course)`, b: y });
      }
    }
    return out;
  }

  /* ----------------------------------------------------------------------
     Undo and redo
     ---------------------------------------------------------------------- */

  class History {
    constructor(limit = 100) { this.limit = limit; this.past = []; this.future = []; this.now = null; }

    /** The case the steps start from. */
    start(k) { this.now = textOf(k); this.past = []; this.future = []; }

    /** Note what the case has become; false when that is what it was. */
    record(k, what) {
      const now = textOf(k);
      if (this.now === null) { this.now = now; return false; }
      if (now === this.now) return false;
      this.past.push({ text: this.now, what });
      if (this.past.length > this.limit) this.past.shift();
      this.now = now;
      this.future = [];
      return true;
    }

    get undoing() { return this.past.length ? this.past[this.past.length - 1].what : null; }

    get redoing() { return this.future.length ? this.future[this.future.length - 1].what : null; }

    undo() {
      const step = this.past.pop();
      if (!step) return null;
      this.future.push({ text: this.now, what: step.what });
      this.now = step.text;
      return { kase: sanitize(JSON.parse(step.text)), what: step.what };
    }

    redo() {
      const step = this.future.pop();
      if (!step) return null;
      this.past.push({ text: this.now, what: step.what });
      this.now = step.text;
      return { kase: sanitize(JSON.parse(step.text)), what: step.what };
    }
  }

  /* ----------------------------------------------------------------------
     A case in a web address: what follows "#case=", z and the case's JSON
     compressed (deflate), or j and the JSON as it is, in base64url
     ---------------------------------------------------------------------- */

  const MAX_LINK_JSON = 5e6;
  const toB64 = (bytes) => { let s = ''; for (let k = 0; k < bytes.length; k += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(k, k + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const fromB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

  async function toLink(k) {
    const bytes = new TextEncoder().encode(JSON.stringify(forJson(k)));
    if (typeof CompressionStream !== 'function') return `j${toB64(bytes)}`;
    const out = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
    return `z${toB64(new Uint8Array(out))}`;
  }

  /** The case of a link, or null: what is cut short, too large or no case. */
  async function fromLink(text) {
    try {
      const s = String(text).trim(), bytes = fromB64(s.slice(1)), packed = s[0] === 'z';
      const whole = new Blob([bytes]).stream(), reader = (packed ? whole.pipeThrough(new DecompressionStream('deflate-raw')) : whole).getReader();
      const parts = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > MAX_LINK_JSON) { await reader.cancel(); return null; }
        parts.push(value);
      }
      const k = sanitize(JSON.parse(await new Blob(parts).text()));
      return k && k.nuclides.length ? k : null;
    } catch (e) { return null; }
  }

  return {
    SETTINGS, METHOD, keyOf, sanitize, forJson, copy, same, example,
    COLUMNS, nameError, renameNuclide, unsure, addRow, removeNuclide, moveNuclide, setShared, setNuclides, setSource, chains, paste,
    tie, effectiveAw, fFactor, modelInput, hints, decayOrder, amount, inputsOf, differences, History, toLink, fromLink,
  };
}));
