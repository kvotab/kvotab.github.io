/* ==========================================================================
   RTM.HTML: A RUN TAKEN ACCOUNT OF

   A solver answers the equations it is given, and says "done". Whether what
   it answered can be so is another question, and what is here asks it of
   every run, in the worker, with no page in it:

     fromNothing(model, ts, ys, opts)   the matter that came from nowhere: a
                          species that stands at nought while a rate goes on
                          using it. The solver keeps it at nought (Keep every
                          species non-negative), and what the rate makes of it
                          is made of nothing. How much, from when, in which
                          cell and by which lines
     sums(model)          what nothing in the model changes: A + B + C of
                          A => B => C, the sulphur of a water whose every line
                          balances it
     balance(model, sum, ts, c, n, width)   such a sum over a run, set against
                          what crossed the ends: how far it is from closing
     atEnds(model, ts, c, n, width)   what crossed the ends of a column that
                          is no sum over its concentrations: the pull of the
                          ions on each other, the activity gradient's part
     filled(model, ts, c, n, width)   the room the minerals of a column take
                          more than at the start, and from when, and where,
                          it is all that the pores have
     why(model, t, y, said)   why a run came no further: the species that
                          grows without limit, the line whose rate is no
                          number and what it divides by, what has run out

     stopWith(line, species, most)   a line of <REACTIONS> whose rate is made
                          to go to nought with what it uses

   What these give is numbers and names; the page's words for them are
   nothingWords(), sumWords(), filledWords(), roomWords() and whyWords() at
   the foot, given the page's ways of writing a time and an amount, so that a
   test can read them too.

   rtm/tests/test-account.js runs these in Node on models with known answers
   and on every example of the page.

   One global, RtmAccount.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmAccount = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** What is made of nothing is said from this share of the most the species reaches. */
  const SHARE = 1e-3;
  /** A sum that nothing changes is off by this share of itself, or it holds. */
  const OFF = 1e-3;
  /** Milliseconds a look over a run may take: a large one is looked at in fewer of its points. */
  const LOOK = 400;

  const listOf = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

  /** Which of n points are looked at, the first and the last among them: all, or as many as take `time` ms at `each` ms. */
  function points(n, each, time) {
    const most = Math.max(50, Math.floor(time / Math.max(each, 1e-6)));
    if (n <= most) return Array.from({ length: n }, (_, i) => i);
    return Array.from({ length: most }, (_, i) => Math.round((i * (n - 1)) / (most - 1)));
  }

  /**
   * How far along the column cell `cell` is, { x, far } in metres, `far` how far the column goes, or { x, far, round: true }
   * with its radius in a cylinder or a sphere; { x: null } past its end.
   */
  function alongOf(model, cell) {
    if (!(cell < model.fracture && model.grid)) return { x: null };
    const round = !!(model.transport && model.shape.geometry !== 'plane');
    const from = round ? model.shape.inner : 0;
    return { x: from + model.grid.centres[cell], far: from + model.grid.L, ...(round ? { round } : {}) };
  }
  /** The place of model cell c: the fracture cell and the layer behind it, and how far along it is; null in a batch. */
  function placeOf(model, c) {
    if (!model.transport || model.cells <= 1) return null;
    const stride = model.stride || 1;
    const cell = Math.floor(c / stride);
    return { cell, layer: c % stride, ...alongOf(model, cell) };
  }

  const concentrationsAt = (model, y, t) => (model.toConcentrations ? model.toConcentrations(y, t) : y);

  /* ---------------------------------------------------------------------
     Matter from nothing
     --------------------------------------------------------------------- */
  /**
   * The species the run held at nought while the lines went on using them: [{ species, k, cell, place, from, put, most,
   * lines: [{ line, index, reads }] }], the one furthest from its own size first; only those past SHARE of it.
   *
   * ts, ys: the stored points, the state as the solver has it. What is put in at a point is what the derivative would
   * have taken of a species that stands at nought there, summed over the points by the trapezoidal rule.
   */
  function fromNothing(model, ts, ys, { nonNegative = true, share = SHARE, time = LOOK } = {}) {
    const n = ts.length;
    if (n < 2 || !(model.reactions || []).length) return [];
    const ns = model.speciesNames.length;
    const width = model.stateWidth || model.nspecies;
    const mask = model.nonNegativeMask;
    const mass = model.massOf;
    const f = new Float64Array(ys[0].length);
    const t0 = Date.now();
    model.rhs(ts[0], ys[0], f);
    const which = points(n, Math.max(Date.now() - t0, 0.01), time);
    const now = new Float64Array(width);
    const before = new Float64Array(width);
    const put = new Float64Array(width);
    const from = new Float64Array(width).fill(NaN);
    // Where each is taken fastest, for the lines that take it.
    const worst = new Float64Array(width);
    const at = new Int32Array(width).fill(-1);
    const most = new Float64Array(ns);
    let last = -1;
    for (const i of which) {
      const y = ys[i];
      for (let j = 0; j < width; j++) {
        // A logarithm, or an amount held at a relation's, is no concentration that could reach nought.
        if ((mask && !mask[j]) || (model.fixedAt && model.fixedAt[j])) continue;
        if (y[j] > most[j % ns]) most[j % ns] = y[j];
      }
      let any = false;
      for (let j = 0; j < width && !any; j++) any = y[j] <= 0 && !(mask && !mask[j]);
      if (any) model.rhs(ts[i], y, f);
      const dt = last < 0 ? 0 : ts[i] - ts[last];
      for (let j = 0; j < width; j++) {
        let v = 0;
        if (any && y[j] <= 0 && f[j] < 0 && !(mask && !mask[j]) && !(model.fixedAt && model.fixedAt[j])) {
          // Below nought, where the rule is off: what it is below by is what was taken that was not there.
          v = nonNegative ? -f[j] / (mass ? mass[j] : 1) : 0;
          if (!nonNegative && -y[j] > put[j]) put[j] = -y[j];
          if (Number.isNaN(from[j]) && (nonNegative || -y[j] > 0)) from[j] = ts[i];
          if (v > worst[j] || at[j] < 0) { worst[j] = v; at[j] = i; }
        }
        now[j] = v;
        if (nonNegative && last >= 0) put[j] += 0.5 * (v + before[j]) * dt;
      }
      before.set(now);
      last = i;
    }
    // Of each species the cell it is worst in.
    const found = [];
    for (let k = 0; k < ns; k++) {
      let j = -1;
      for (let q = k; q < width; q += ns) if (put[q] > 0 && (j < 0 || put[q] > put[j])) j = q;
      if (j < 0 || !(put[j] > share * most[k])) continue;
      const cell = (j - k) / ns;
      const lines = takers(model, concentrationsAt(model, ys[at[j]], ts[at[j]]), ts[at[j]], cell, k, most[k]);
      // What the moving water or a relation takes of it, and no line, is another matter.
      if (!lines.length) continue;
      found.push({ species: model.speciesNames[k], k, cell, place: placeOf(model, cell), from: from[j], put: put[j], most: most[k], below: !nonNegative, lines });
    }
    return found.sort((a, b) => b.put / (b.most || 1e-300) - a.put / (a.most || 1e-300));
  }

  /** The lines that take species k in a cell of the concentrations c, most first, and whether each one's rate reads it. */
  function takers(model, c, t, cell, k, most) {
    const ns = model.speciesNames.length;
    const rx = model.reactions;
    const w = new Float64Array(ns);
    w[k] = 1;
    const out = new Float64Array(rx.length);
    model.lineTermsAt(c, t, cell, w, out);
    const took = Float64Array.from(out);
    // Some of it there: a rate that reads it is another.
    const some = Float64Array.from(c);
    some[cell * ns + k] = most > 0 ? most / 2 : 1e-6;
    model.lineTermsAt(some, t, cell, w, out);
    const all = took.reduce((s, v) => s + Math.min(v, 0), 0);
    return rx.map((r, index) => ({ line: r.line, index, takes: -took[index], reads: Math.abs(out[index] - took[index]) > 1e-9 * Math.abs(took[index]) }))
      .filter((l) => l.takes > 0.05 * -all).sort((a, b) => b.takes - a.takes);
  }

  /* ---------------------------------------------------------------------
     What nothing changes
     --------------------------------------------------------------------- */
  /** Everything that moves matter from species to species: [Map species → net], held species with the rest. */
  function processesOf(model) {
    const out = [];
    for (const r of model.reactions || []) out.push(new Map(r.net));
    for (const eq of model.equilibria || []) {
      const net = new Map(eq.net);
      for (const [k, v] of eq.carry || []) net.set(k, (net.get(k) || 0) + v);
      for (const [k, v] of eq.moves || []) net.set(k, (net.get(k) || 0) + v);
      out.push(net);
    }
    return out;
  }

  /**
   * The sums that nothing in the model changes: [{ name, weights, of }], `of` the names of the species in it. The elements
   * that every line and every relation balances, where the species' names are formulas; and where they are not, the sums
   * the lines themselves leave as they are, those that are sums of amounts and not differences.
   */
  function sums(model) {
    const names = model.speciesNames;
    const ns = names.length;
    const processes = processesOf(model);
    if (!processes.length) return [];
    const moved = new Uint8Array(ns);
    for (const p of processes) for (const [k, v] of p) if (v) moved[k] = 1;
    const kept = (w) => processes.every((p) => {
      let s = 0;
      let size = 0;
      for (const [k, v] of p) { s += w[k] * v; size += Math.abs(w[k] * v); }
      return Math.abs(s) <= 1e-9 * size;
    });
    // A species held fixed takes what comes and gives what goes, and an electron, an exchanger's sites or a potential is
    // no amount: no sum with one of them in stays as it is, where anything moves it.
    const free = names.map((_, k) => !(model.fixed && model.fixed[k]) && !anyHeld(model, k) && k !== model.electron
      && !(model.rank && model.rank[k] >= 2));
    const stands = (w) => names.every((_, k) => !w[k] || !moved[k] || free[k]) && kept(w);
    const out = [];
    const C = model.composition;
    for (const e of (C && C.elements) || []) {
      const w = new Float64Array(ns);
      for (const [k, count] of e.terms) w[k] += count;
      const of = names.filter((_, k) => w[k] && moved[k]);
      if (of.length > 1 && stands(w)) out.push({ name: e.el, element: true, weights: w, of });
    }
    // And the sums the lines themselves leave as they are, whatever the species are called: A + B + C.
    const ks = names.map((_, k) => k).filter((k) => moved[k] && free[k]);
    if (ks.length > 1 && ks.length <= 80 && processes.length <= 400) {
      for (const w of leftNull(processes, ks, ns)) {
        const of = names.filter((_, k) => w[k]);
        if (of.length < 2 || w.some((v) => v < 0) || !stands(w) || out.some((s) => sameSum(s.weights, w, moved))) continue;
        out.push({ name: names.map((name, k) => (w[k] ? `${w[k] === 1 ? '' : `${+w[k].toPrecision(6)} `}${name}` : '')).filter(Boolean).join(' + '),
          element: false, weights: w, of });
      }
    }
    return out;
  }

  /** Whether two sums are the same one, but for a factor and for what nothing moves. */
  function sameSum(a, b, moved) {
    let r = 0;
    for (let k = 0; k < a.length; k++) {
      if (!moved[k]) continue;
      if (!a[k] !== !b[k]) return false;
      if (!a[k]) continue;
      if (!r) r = b[k] / a[k];
      if (Math.abs(b[k] - r * a[k]) > 1e-9 * Math.abs(b[k])) return false;
    }
    return true;
  }

  /** Whether species k is held in some cell. */
  function anyHeld(model, k) {
    if (!model.fixedAt) return false;
    const ns = model.speciesNames.length;
    for (let j = k; j < model.fixedAt.length; j += ns) if (model.fixedAt[j]) return true;
    return false;
  }

  /** The weights of the species `ks` that every process leaves a sum of as it is: a basis, each whole numbers where it can be. */
  function leftNull(processes, ks, ns) {
    // A row a process, a column a species, reduced; each column with no pivot gives one weight vector.
    const rows = processes.map((p) => Float64Array.from(ks, (k) => p.get(k) || 0)).filter((r) => r.some((v) => v));
    const m = ks.length;
    const pivots = [];
    let row = 0;
    for (let col = 0; col < m && row < rows.length; col++) {
      let best = row;
      for (let i = row + 1; i < rows.length; i++) if (Math.abs(rows[i][col]) > Math.abs(rows[best][col])) best = i;
      if (Math.abs(rows[best][col]) < 1e-10) continue;
      [rows[row], rows[best]] = [rows[best], rows[row]];
      const d = rows[row][col];
      for (let j = 0; j < m; j++) rows[row][j] /= d;
      for (let i = 0; i < rows.length; i++) {
        if (i === row || !rows[i][col]) continue;
        const v = rows[i][col];
        for (let j = 0; j < m; j++) rows[i][j] -= v * rows[row][j];
      }
      pivots.push(col);
      row += 1;
    }
    const out = [];
    for (let free = 0; free < m; free++) {
      if (pivots.includes(free)) continue;
      const w = new Float64Array(ns);
      w[ks[free]] = 1;
      pivots.forEach((col, i) => { const v = -rows[i][free]; if (Math.abs(v) > 1e-10) w[ks[col]] = v; });
      // The least of them once: X + 2 Y, not half of it.
      const least = w.reduce((s, v) => (v ? Math.min(s, Math.abs(v)) : s), Infinity);
      out.push(w.map((v) => v / least));
    }
    return out;
  }

  /**
   * A sum that nothing changes, over a run: { off, beyond, most, share, at, start, end, open }. `off`, the furthest what
   * is there less what was there at the start, less what came in and with what went out, is from nought, `at` the time of
   * it; `most`, the most the sum comes to. What is owed to the summing itself -- what crosses the ends, summed over the
   * stored points -- is told by the sum over every other point: `beyond` is `off` without it, and `share` that over the
   * most. `start` and `end`, what there is of it to each litre at either end of the run; `open`, whether any of it crosses
   * the column's ends. Null where the ends cannot be followed.
   */
  function balance(model, weights, ts, c, n, width, { time = LOOK, besides = atEnds(model, ts, c, n, width) } = {}) {
    if (n < 2) return null;
    const ns = model.speciesNames.length;
    const terms = [];
    for (let k = 0; k < ns; k++) if (weights[k]) terms.push([k, weights[k]]);
    const cells = cellsOf(model);
    const mass = model.massOf;
    const water = (t) => (model.evaporation ? 1 - model.evaporation * t : 1);
    const totalAt = (i) => {
      let s = 0;
      for (const [cell, scale] of cells) for (const [k, w] of terms) s += scale * w * (mass ? mass[cell * ns + k] : 1) * c[i * width + cell * ns + k];
      return s * water(ts[i]);
    };
    const t0 = Date.now();
    const start = totalAt(0);
    const which = points(n, Math.max(Date.now() - t0, 0.002), time);
    // What crosses the ends: in at the left, out at the right.
    const flow = new Float64Array(n);
    let open = false;
    if (model.transport && model.faces) {
      const stretches = terms.some(([k]) => ['left', 'right'].some((side) => model.faces[side][k] && model.faces[side][k].at));
      if (stretches) return null;
      for (const [k, w] of terms) {
        for (const [side, sign] of [['left', 1], ['right', -1]]) {
          const face = model.faces[side][k];
          if (!face) continue;
          if (face.constant || face.terms.length) open = true;
          for (let i = 0; i < n; i++) {
            let v = face.constant;
            for (const [idx, wt] of face.terms) v += wt * c[i * width + idx];
            if (besides) v += besides[side][i * ns + k];
            flow[i] += sign * w * v;
          }
        }
      }
    }
    const crossed = new Float64Array(n);
    const coarse = new Float64Array(n);
    let size = 0;
    for (let i = 1; i < n; i++) {
      const part = 0.5 * (flow[i] + flow[i - 1]) * (ts[i] - ts[i - 1]);
      crossed[i] = crossed[i - 1] + part;
      size = Math.max(size, Math.abs(crossed[i]));
      coarse[i] = i % 2 ? coarse[i - 1] + part : coarse[i - 2] + 0.5 * (flow[i] + flow[i - 2]) * (ts[i] - ts[i - 2]);
    }
    let most = Math.abs(start);
    let off = 0;
    let at = 0;
    let slack = 0;
    for (const i of which) {
      const total = totalAt(i);
      if (!Number.isFinite(total)) return null;
      most = Math.max(most, Math.abs(total));
      slack = Math.max(slack, Math.abs(crossed[i] - coarse[i]));
      const d = Math.abs(total - start - crossed[i]);
      if (d > off) { off = d; at = i; }
    }
    most = Math.max(most, open ? size : 0);
    const beyond = Math.max(0, off - (open ? slack : 0));
    // The water it is spread over: what is said of it is said as a concentration.
    const over = cells.reduce((sum, [, scale]) => sum + scale, 0) || 1;
    return { off, beyond, most, share: most > 0 ? beyond / most : 0, at: ts[at], start: start / over, end: totalAt(n - 1) / over, open };
  }

  /**
   * What crosses the ends at each stored point besides what model.faces says of them (model.endsBesides): { left, right },
   * a number a species a point, positive to the right; null where nothing does.
   */
  function atEnds(model, ts, c, n, width) {
    if (!model.endsBesides) return null;
    const ns = model.speciesNames.length;
    const left = new Float64Array(n * ns);
    const right = new Float64Array(n * ns);
    for (let i = 0; i < n; i++) {
      model.endsBesides(ts[i], c.subarray(i * width, (i + 1) * width), left.subarray(i * ns, (i + 1) * ns), right.subarray(i * ns, (i + 1) * ns));
    }
    return { left, right };
  }

  /** Every model cell with the water it stands for, as the budget weighs them. */
  function cellsOf(model) {
    const stride = model.stride || 1;
    const nf = model.transport ? model.fracture : model.cells;
    const mx = model.matrix || null;
    const out = [];
    for (let cell = 0; cell < nf; cell++) {
      const wd = model.transport ? model.shape.water[cell] : 1;
      for (let j = 0; j < stride; j++) out.push([cell * stride + j, j === 0 ? wd : wd * mx.aw * mx.d[j - 1]]);
    }
    return out;
  }

  /* ---------------------------------------------------------------------
     The room the minerals take
     --------------------------------------------------------------------- */
  /**
   * What the minerals of a column take up more than at the start, litres to each litre of the water (or kilogram, `per`):
   * { most, full, per, without }. A litre is all there is, as the water fills the pores.
   *   most   the most of it anywhere: { room, at, cell, place }
   *   full   where it first comes to a litre, null where it does not: { from, cell, place, room, more, by }: when; the most
   *          it comes to in that cell; how many cells besides it come to a litre; and the minerals that take it, the most first
   * Null in a batch, which has no pores, and where the volume of none is known (model.room).
   */
  function filled(model, ts, c, n, width, { time = LOOK } = {}) {
    const { room } = model;
    if (!room || !model.transport || n < 2) return null;
    const ns = model.speciesNames.length;
    const cells = cellsOf(model).map(([cell]) => cell);
    const taken = (i, cell) => room.terms.reduce((s, [k, v]) => s + v * c[i * width + cell * ns + k], 0);
    const t0 = Date.now();
    const first = cells.map((cell) => taken(0, cell));
    const which = points(n, Math.max(Date.now() - t0, 0.002), time);
    const past = new Uint8Array(cells.length);
    let most = null;
    let q = -1;
    let from = 0;
    let last = 0;
    for (const i of which) {
      let here = 0;
      let at = -1;
      cells.forEach((cell, j) => {
        const more = taken(i, cell) - first[j];
        if (!most || more > most.room) most = { room: more, at: ts[i], cell };
        if (more >= 1) past[j] = 1;
        if (more >= 1 && more > here) { here = more; at = j; }
      });
      if (q < 0 && at >= 0) {
        // Between two points, by a straight line.
        const before = taken(last, cells[at]) - first[at];
        q = at;
        from = ts[last] + ((ts[i] - ts[last]) * (1 - before)) / (here - before);
      }
      last = i;
    }
    let full = null;
    if (q >= 0) {
      const cell = cells[q];
      const best = which.reduce((a, i) => (taken(i, cell) > taken(a, cell) ? i : a), 0);
      const all = taken(best, cell) - first[q];
      const by = room.terms.map(([k, v]) => [model.speciesNames[k], v * (c[best * width + cell * ns + k] - c[cell * ns + k])])
        .filter(([, v]) => v > 0.05 * all).sort((a, b) => b[1] - a[1]).map(([name]) => name);
      full = { from, cell, place: placeOf(model, cell), room: all, more: past.reduce((s, v) => s + v, 0) - 1, by };
    }
    return { most: { ...most, place: placeOf(model, most.cell) }, full, per: room.per, without: room.without };
  }

  /* ---------------------------------------------------------------------
     Why a run came no further
     --------------------------------------------------------------------- */
  /** What kind of failure a solver's words are: by its code, else by what every one of them says of it. */
  function kindOf(e) {
    const said = String((e && e.message) || e || '');
    if (e && e.code === 'steps' || /^Exceeded .* steps|steps? budget/i.test(said)) return 'steps';
    if (e && e.code === 'consistent') return 'start';
    if (e && e.code === 'events') return 'events';
    if (/allocation failed|out of memory|Invalid (typed )?array length/i.test(said)) return 'memory';
    if (e && e.code === 'singular' || /singular/i.test(said)) return 'singular';
    if (e && e.code === 'nonfinite' || /not a number|non-finite|NaN/i.test(said)) return 'nonfinite';
    if (/stiff/i.test(said)) return 'stiff';
    if (e && e.code === 'tolerance' || /integration tolerances|step size/i.test(said)) return 'tolerance';
    return 'other';
  }

  /** The species a line's text names in its rate: [X] and {X}, and its reactants where it has no law of its own. */
  function readsOf(model, r) {
    const text = String(r.text || '');
    const names = new Set([...text.matchAll(/[[{]\s*([^\]}]+?)\s*[\]}]/g)].map((m) => m[1]));
    if (!/(^|,)\s*r\s*=/.test(text)) for (const [k, v] of r.net) if (v < 0) names.add(model.speciesNames[k]);
    return [...names].map((name) => model.speciesNames.indexOf(name)).filter((k) => k >= 0);
  }

  /**
   * Why a run came no further than the state y at time t: { kind, t, cause, species, cell, place, value, lines, by }.
   * `kind`, the solver's failure (kindOf); `cause`, what is behind it as the state there tells:
   *   'norate'   a line whose rate is no number there: `lines` it, `by` the species it reads that is at nought (or below)
   *              and that a little of would make it one
   *   'grows'    a species that grows without limit, `value`, and the lines that make it
   *   'gone'     an element that has been used up in the cell, while the relations held need some
   *   'fastest'  nothing of that: the species that moves fastest for its size, and the lines that move it most
   * start: the state the run began with, to tell a species that has grown from one that was large.
   */
  function why(model, t, y, e, start) {
    const out = { kind: kindOf(e), t, cause: '', species: '', cell: 0, place: null, value: null, lines: [], by: '' };
    const ns = model.speciesNames.length;
    const width = model.stateWidth || model.nspecies;
    const c = Float64Array.from(concentrationsAt(model, y, t).subarray(0, width));
    const first = start ? concentrationsAt(model, start, 0) : null;
    const nc = Math.floor(width / ns);
    const rx = model.reactions || [];
    const rates = rx.map((_, l) => model.quantities.findIndex((q) => q.key === `rate(${l + 1})`));
    const known = rates.map((q, l) => [q, l]).filter(([q]) => q >= 0);
    const which = Int32Array.from(known.map(([q]) => q));
    const v = new Float64Array(which.length);
    const badLines = (conc, cell) => {
      if (!which.length) return [];
      model.quantitiesAt(conc, t, cell, which, v);
      return known.filter((_, i) => !Number.isFinite(v[i])).map(([, l]) => l);
    };
    // A rate that is no number: at the state itself, or a hair past it the way it is going.
    const f = new Float64Array(y.length);
    try { model.rhs(t, y, f); } catch (x) { f.fill(NaN); }
    const looks = [c];
    if (!model.toConcentrations) {
      const span = Math.max(t, (model.settings && model.settings.TEND) || 1);
      for (const h of [1e-15, 1e-12, 1e-9, 1e-6]) looks.push(Float64Array.from(c, (x, j) => x + h * span * (Number.isFinite(f[j]) ? f[j] : 0)));
    }
    for (const conc of looks) {
      for (let cell = 0; cell < nc; cell++) {
        const bad = badLines(conc, cell);
        if (!bad.length) continue;
        const l = bad[0];
        const reads = readsOf(model, rx[l]);
        // The one at nought, or below, that a little of would make the rate a number.
        const culprit = reads.filter((k) => !(conc[cell * ns + k] > 0)).find((k) => {
          const some = Float64Array.from(conc);
          some[cell * ns + k] = 1e-6;
          return !badLines(some, cell).includes(l);
        });
        return { ...out, cause: 'norate', cell, place: placeOf(model, cell), lines: [{ line: rx[l].line, index: l }],
          by: culprit === undefined ? '' : model.speciesNames[culprit], value: culprit === undefined ? null : conc[cell * ns + culprit],
          reads: reads.map((k) => model.speciesNames[k]) };
      }
    }
    // An element used up where the relations need some of it.
    if (model.heldEquilibria && first) {
      for (const el of (model.composition && model.composition.elements) || []) {
        for (let cell = 0; cell < nc; cell++) {
          const sum = (z) => el.terms.reduce((s, [k, n]) => s + n * z[cell * ns + k], 0);
          const was = sum(first);
          if (el.terms.length > 1 && was > 0 && sum(c) < 1e-6 * was) {
            return { ...out, cause: 'gone', species: el.el, cell, place: placeOf(model, cell), value: sum(c), lines: movers(model, c, t, cell, el.terms, -1) };
          }
        }
      }
    }
    // What grows without limit; else what moves fastest for its size.
    let w = -1;
    let best = 0;
    let grown = -1;
    const top = new Float64Array(ns);
    if (first) for (let j = 0; j < width; j++) top[j % ns] = Math.max(top[j % ns], Math.abs(first[j]));
    for (let j = 0; j < width; j++) {
      if (model.nonNegativeMask && !model.nonNegativeMask[j]) continue;
      const speed = Number.isFinite(f[j]) ? Math.abs(f[j]) / Math.max(Math.abs(c[j]), 1e-20) : Infinity;
      if (speed > best && c[j] !== 0) { best = speed; w = j; }
      const most = Math.max(...top);
      if (f[j] > 0 && c[j] > 1e3 * Math.max(most, 1e-20) && (grown < 0 || c[j] > c[grown])) grown = j;
    }
    const j = grown >= 0 ? grown : w;
    if (j < 0) return out;
    const k = j % ns;
    const cell = (j - k) / ns;
    return { ...out, cause: grown >= 0 ? 'grows' : 'fastest', species: model.speciesNames[k], cell, place: placeOf(model, cell), value: c[j],
      lines: movers(model, c, t, cell, [[k, 1]], f[j] > 0 ? 1 : -1) };
  }

  /** The lines that make (sign 1) or take (-1) a sum of species in a cell, the most first. */
  function movers(model, c, t, cell, terms, sign) {
    const w = new Float64Array(model.speciesNames.length);
    for (const [k, n] of terms) w[k] += n;
    const out = new Float64Array((model.reactions || []).length);
    if (!out.length) return [];
    model.lineTermsAt(c, t, cell, w, out);
    const all = out.reduce((s, v) => s + Math.max(sign * v, 0), 0);
    return model.reactions.map((r, index) => ({ line: r.line, index, part: all > 0 ? Math.max(sign * out[index], 0) / all : 0 }))
      .filter((l) => l.part > 0.05).sort((a, b) => b.part - a.part).slice(0, 3);
  }

  /**
   * A run taken account of: { nothing, sums, worst, filled }. `nothing`, as fromNothing gives it, without what is only of use
   * here; `sums`, how many sums were followed; `worst`, the one furthest from closing: { name, element, share, start, end, at,
   * open }; `filled`, the room the minerals take (filled).
   */
  function of(model, ts, ys, c, n, width, opts = {}) {
    const nothing = fromNothing(model, ts, ys, opts).map(({ k, ...x }) => x);
    const all = sums(model);
    // Where nothing reacts, or nothing is kept by what does: each species that only the water moves, on its own.
    if (model.transport) {
      const moved = new Set(processesOf(model).flatMap((p) => [...p.keys()]));
      model.speciesNames.forEach((name, k) => {
        if (all.length > 5 || moved.has(k) || (model.fixed && model.fixed[k]) || anyHeld(model, k) || (model.mobile && !model.mobile[k])) return;
        const weights = new Float64Array(model.speciesNames.length);
        weights[k] = 1;
        all.push({ name, element: false, weights, of: [name] });
      });
    }
    let worst = null;
    let followed = 0;
    const besides = opts.besides !== undefined ? opts.besides : atEnds(model, ts, c, n, width);
    for (const s of all.slice(0, 24)) {
      const b = balance(model, s.weights, ts, c, n, width, { time: LOOK / Math.min(24, all.length), besides });
      if (!b) continue;
      followed += 1;
      if (!worst || b.share > worst.share) worst = { name: s.name, element: s.element, of: s.of.slice(0, 12), ...b };
    }
    return { nothing, sums: followed, worst, filled: filled(model, ts, c, n, width, opts) };
  }

  /* ---------------------------------------------------------------------
     A rate that stops with what it uses
     --------------------------------------------------------------------- */
  /**
   * A line of <REACTIONS> with its rate law made to go to nought with a species: r = (...)*[X]/(K + [X]), K a thousandth of
   * the most the species comes to, so that the rate is what it was until next to none is left. Null where the line has no
   * rate law of its own, or goes both ways by one law.
   */
  function stopWith(line, species, most) {
    const comment = /(^|\s)#/.exec(line);
    const code = comment ? line.slice(0, comment.index) : line;
    if (/<=>/.test(code)) return null;
    let depth = 0;
    let from = 0;
    const parts = [];
    for (let i = 0; i <= code.length; i++) {
      const ch = code[i];
      if (ch === '(' || ch === '[' || ch === '{') depth += 1;
      else if (ch === ')' || ch === ']' || ch === '}') depth -= 1;
      else if (i === code.length || (ch === ',' && depth === 0)) { parts.push([from, i]); from = i + 1; }
    }
    for (const [a, b] of parts.slice(1)) {
      const m = /^(\s*r\s*=\s*)(\S(?:.*\S)?)(\s*)$/.exec(code.slice(a, b));
      if (!m) continue;
      const half = Number((Math.max(most, 1e-30) / 1000).toPrecision(1));
      return `${code.slice(0, a)}${m[1]}${sumIn(m[2]) ? `(${m[2]})` : m[2]}*[${species}]/(${half} + [${species}])${m[3]}${code.slice(b)}${line.slice(code.length)}`;
    }
    return null;
  }

  /** Whether an expression is a sum, a difference or a choice at its outermost, which another factor would be taken into. */
  function sumIn(expr) {
    let depth = 0;
    for (let i = 0; i < expr.length; i++) {
      const ch = expr[i];
      if (ch === '(' || ch === '[' || ch === '{') depth += 1;
      else if (ch === ')' || ch === ']' || ch === '}') depth -= 1;
      else if (depth === 0 && /[+\-?<>&|]/.test(ch) && !(i && /[eE]/.test(expr[i - 1]) && /[\d.]/.test(expr[i - 2] || ''))) return true;
    }
    return false;
  }

  /* ---------------------------------------------------------------------
     While it goes on
     --------------------------------------------------------------------- */
  /** From when a pace is told, ms; how much it may change and still hold; from what share of the steps allowed, and how far from the end, their end is told. */
  const PACE = { from: 3000, by: 1.5, steps: 0.02, short: 0.8 };
  /**
   * What a run that goes on is headed for, by its pace: { left, ends }. `seen`: what it has said of itself, { w, t, n }: how long it has gone on
   * (ms, by its own clock), the time it has come to, its steps. `left` is how long there is yet to wait (ms); `ends`, the time at which it will
   * have used up the steps it is allowed, where that is well before its end. Null where it cannot be told: the last third of the wait, or of the
   * steps, is held against the third before it, and a run that goes faster and faster, as most do that begin with something quick, has no pace to
   * go by.
   */
  function pace(seen, { tend, maxSteps = 0 }) {
    const now = seen[seen.length - 1];
    if (!now || now.w < PACE.from) return { left: null, ends: null };
    /** How far the run comes in one of `by`, as long as that holds; else null. */
    const steady = (by) => {
      const at = (most) => { let i = seen.length - 1; while (i > 0 && seen[i][by] > most) i -= 1; return seen[i]; };
      const a = at(now[by] / 3);
      const b = at((2 * now[by]) / 3);
      const was = (b.t - a.t) / (b[by] - a[by]);
      const is = (now.t - b.t) / (now[by] - b[by]);
      return was > 0 && is > 0 && Number.isFinite(was) && Number.isFinite(is) && is < PACE.by * was && was < PACE.by * is ? is : null;
    };
    const stride = maxSteps > 0 && now.n > PACE.steps * maxSteps ? steady('n') : null;
    const last = stride === null ? tend : now.t + (maxSteps - now.n) * stride;
    if (last < PACE.short * tend) return { left: null, ends: last };
    const speed = steady('w');
    return { left: speed === null ? null : (tend - now.t) / speed, ends: null };
  }

  /** A wait (ms) in words, no closer than it is known. */
  function waitWords(ms) {
    const s = ms / 1000;
    if (s < 5) return 'a few seconds';
    if (s < 90) return `about ${5 * Math.round(s / 5)} s`;
    if (s < 5400) return `about ${Math.round(s / 60)} min`;
    if (s < 172800) return `about ${Number((s / 3600).toPrecision(2))} h`;
    return `about ${Math.round(s / 86400)} days`;
  }

  /* ---------------------------------------------------------------------
     In words
     --------------------------------------------------------------------- */
  /** Where a place is: '' in a batch. f: { length(x, far) }, the page's way of writing a distance along a column that goes `far`. */
  const whereWords = (p, f) => (!p ? '' : p.x === null || p.x === undefined ? ` in cell ${p.cell}`
    : ` in cell ${p.cell}, ${p.round ? `at a radius of ${f.length(p.x, p.far)}` : `${f.length(p.x, p.far)} along`}${p.layer ? `, rock layer ${p.layer}` : ''}`);
  /** Each by its number, as the page makes a link of it. */
  const linesWords = (lines) => listOf(lines.map((l) => `line ${l.line}`));

  /**
   * Matter from nothing, in words. f: { time(t), amount(species, value), length(x, far) }, the page's ways of writing them.
   */
  function nothingWords(x, f) {
    const { lines } = x;
    const one = lines.length === 1;
    const blind = lines.every((l) => !l.reads);
    const what = x.below
      ? `${x.species} goes below nought from ${f.time(x.from)}${whereWords(x.place, f)}, to −${f.amount(x.species, x.put)}: ${linesWords(lines)} ${one ? 'goes' : 'go'} on using it when it is gone.`
      : `${x.species} ran out at ${f.time(x.from)}${whereWords(x.place, f)}, and ${linesWords(lines)} went on using it: ${f.amount(x.species, x.put)} more than there was, made of nothing.`;
    return `${what} ${blind ? `The rate${one ? '' : 's'} of ${linesWords(lines)} ${one ? 'does' : 'do'} not read [${x.species}].`
      : `The rate${one ? '' : 's'} of ${linesWords(lines)} ${one ? 'does' : 'do'} not go to nought with it.`}`;
  }

  /** A sum that should not change and does, in words; '' where it holds. */
  function sumWords(w, f) {
    if (!w || !(w.share > OFF)) return '';
    const by = `${Number((100 * w.share).toPrecision(2))} %`;
    if (w.open) {
      return `What there is of ${w.name}, less what has come in and with what has gone out, should stay as it is: it is off by ${by} at ${f.time(w.at)}. `
        + 'The run is not to be trusted: use smaller tolerances.';
    }
    const one = w.of.length === 1 ? w.of[0] : null;
    return `${w.element ? `All the ${w.name} in the model` : w.name} should stay at ${f.amount(one, w.start)} and ends at ${f.amount(one, w.end)}. `
      + 'The run is not to be trusted: use smaller tolerances.';
  }

  const roomOf = (v) => `${Number(v.toPrecision(2))} L`;
  /** That the minerals fill the pores, in words; '' where they do not. x: what filled() gives. */
  function filledWords(x, f) {
    if (!x || !x.full) return '';
    const { from, place, room, more, by } = x.full;
    return `The pores${whereWords(place, f)}, are full from ${f.time(from)} on${more ? `, and in ${more} more cell${more === 1 ? '' : 's'} later` : ''}: `
      + `what has formed there of ${listOf(by)} takes up to ${roomOf(room)} to each ${x.per} of water. `
      + 'This model does not close the pores: the run goes on as if there were room.';
  }
  /** How much room the minerals take, in words, for the record of a run: '' where none of it is known. */
  function roomWords(x, f) {
    if (!x) return '';
    const but = x.without.length ? `, without ${listOf(x.without)}, whose Vm is not given` : '';
    if (!(x.most.room > 0)) return `nowhere more than at the start${but}`;
    return `at most ${roomOf(x.most.room)} more to each ${x.per} of water than at the start,${whereWords(x.most.place, f)}, at ${f.time(x.most.at)}${but}`;
  }

  /** The kinds of failure whose words are the solver's own: they say what is wrong and what to do. */
  const SAYS_IT = new Set(['start', 'events', 'stiff']);
  /**
   * Why a run came no further, in words: a sentence, to follow "The run stopped at 10.5 s of 100 s: ". opts: the solver's own
   * words (`said`) and how many steps it was allowed (`maxSteps`).
   */
  function whyWords(w, f, { said = '', maxSteps = 0 } = {}) {
    if (!w) return said;
    const at = whereWords(w.place, f);
    const by = w.lines.length ? linesWords(w.lines) : '';
    if (w.kind === 'memory') return 'there is not memory enough for it. Fewer cells, or fewer points kept, take less.';
    if (SAYS_IT.has(w.kind)) return said;
    const steps = w.kind === 'steps' ? `it had used up its ${maxSteps ? `${maxSteps.toLocaleString('en-US')} ` : ''}steps` : '';
    let cause = '';
    if (w.cause === 'norate') {
      cause = w.by ? `the rate of ${by} is no number where [${w.by}] is ${w.value < 0 ? 'below nought' : 'nought'}, as it is${at}${w.t > 0 ? (at ? '' : ' there') : ' at the start'}.`
        : `the rate of ${by} is no number${at}${w.reads && w.reads.length ? `: a root or a logarithm of what is below nought is none, and it reads ${listOf(w.reads.map((s) => `[${s}]`))}` : ''}.`;
    } else if (w.cause === 'gone') {
      cause = `all the ${w.species}${at || ' in the water'} has been used up${by ? `, by ${by}` : ''}, and the relations held need some of it.`;
    } else if (w.cause === 'grows') {
      cause = `${w.species} grows without limit${at}: it has come to ${f.amount(w.species, w.value)}${by ? `, made by ${by}` : ''}.`;
    } else if (w.cause === 'fastest' && w.kind !== 'steps') {
      cause = `${w.species} changes faster than any step can follow${at}: it is ${f.amount(w.species, w.value)}${by ? `, and ${by} move${w.lines.length > 1 ? '' : 's'} it` : ''}.`;
    }
    if (steps) return `${steps}.${cause ? ` ${cause[0].toUpperCase()}${cause.slice(1)}` : ' More of them take it further.'}`;
    return cause || said;
  }

  return { SHARE, OFF, fromNothing, sums, balance, atEnds, alongOf, filled, of, kindOf, why, stopWith, pace, waitWords, nothingWords, sumWords,
    filledWords, roomWords, whyWords };
}));
