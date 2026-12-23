/* ==========================================================================
   FACSIMILE.HTML: WHAT IS WORKED OUT OF A RUN ONCE IT HAS ENDED

   A run is a list of times and the state at each. Everything else the page
   shows is worked out from those afterwards, here:

     observe   the equations, the named rates and the outputs at each time
     account   how much each reaction has turned over by each time
     thin      which of the times to keep when fewer will do

   and what the Reactions tab makes of an account:

     netOf     what one turn of a reaction does to each species
     between   what made a species, and what consumed it, between two times

   Both of the first two need the constants of the model as they stood at the
   time in question. An event changes them -- the failed rods of scenario 11b
   stop releasing water after 400 hours, which is an event setting H2OINPUTR
   to zero -- and when a run ends the model holds the last of them. So the
   constants are put back to the start and the events the run logged are gone
   through again, in step with the times (replay).

   No page and no worker in here: facsimile-worker.js calls it, the page calls
   it when it has no worker, and Node runs its test. One global,
   FacsimileResults.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.FacsimileResults = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  /** The model's constants as compiled, to be taken before a run and given to `replay` after it. */
  const constantsOf = (model) => Float64Array.from(model.P);

  /**
   * The constants of a run, gone through again from its start.
   *
   * `before(t)` leaves them as they stood when the run came to t: an event at
   * t itself is not applied yet, so the point stored at an event is what led
   * to it. `after(k)` applies the first k of the events that changed anything.
   * Only forwards.
   */
  function replay(model, start, events) {
    model.P.set(start);
    const y0 = model.initialState(0);
    const changes = (events || []).filter((ev) => ev.changed && ev.changed.length);
    let done = 0;
    const apply = () => { const ev = changes[done]; model.applyEvent(ev.event, ev.t, y0); done += 1; };
    return {
      changes,
      before(t) { while (done < changes.length && changes[done].t < t) apply(); },
      after(k) { while (done < Math.min(k, changes.length)) apply(); },
    };
  }

  /**
   * Stored points with the model's observables at each, as the page reads
   * them: the times, and the states and the observables a row per point, flat.
   * An observable that cannot be worked out at a point is NaN there.
   *
   * The model is left with the constants of the start: they are the case's,
   * and what an event made of them is in the run's list of events.
   */
  function observe(model, T, Ys, start, events) {
    const names = model.observeNames;
    const n = T.length;
    const obs = new Float64Array(names.length);
    const observed = new Float64Array(n * names.length);
    const states = new Float64Array(n * model.nspecies);
    const constants = replay(model, start, events);
    for (let k = 0; k < n; k++) {
      constants.before(T[k]);
      try { model.observe(T[k], Ys[k], obs); } catch (_) { obs.fill(NaN); }
      observed.set(obs, k * names.length);
      states.set(Ys[k], k * model.nspecies);
    }
    replay(model, start, null);
    return { t: T, states, observed, n };
  }

  /**
   * Which of a run's points to keep when about `most` are enough.
   *
   * The two ends and the instants in `must`, always. Of the rest half are
   * taken evenly along the solver's own steps, which crowd where something
   * happens, and half evenly in the logarithm of the time, which is what the
   * charts are drawn against.
   */
  function thin(T, most, must = []) {
    const n = T.length;
    if (n <= most) return Array.from({ length: n }, (_, k) => k);
    const keep = new Set([0, n - 1]);
    for (const t of must) {
      const k = lastAt(T, t);
      if (k >= 0) { keep.add(k); if (k + 1 < n) keep.add(k + 1); }
    }
    const half = Math.max(1, Math.floor((most - keep.size) / 2));
    for (let q = 1; q <= half; q++) keep.add(Math.round(q * (n - 1) / (half + 1)));
    let k = 0;
    while (k < n - 1 && !(T[k] > 0)) k++;
    const a = Math.log(T[k]), b = Math.log(T[n - 1]);
    for (let q = 0; q < half; q++) {
      const want = Math.exp(a + (b - a) * q / half);
      while (k < n - 1 && T[k] < want) k++;
      keep.add(k);
    }
    return [...keep].sort((p, q) => p - q);
  }

  /** The last point at or before t, or -1 when there is none. */
  function lastAt(T, t) {
    let lo = 0, hi = T.length - 1;
    if (!(T.length && T[0] <= t)) return -1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (T[mid] <= t) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  /** What one turn of a reaction does to each species: name -> how many are made, less how many are used. */
  function netOf(reaction) {
    const net = new Map();
    const add = (side, sign) => (side || []).forEach((s) => net.set(s.name, (net.get(s.name) || 0) + sign * s.coef));
    add(reaction.reactants, -1);
    add(reaction.products, 1);
    for (const [name, c] of net) if (c === 0) net.delete(name);
    return net;
  }

  /* ------------------------------------------------------------------------
     The account
     ------------------------------------------------------------------------ */

  /** Three-point Gauss: exact for the cubic that is put through the rates. */
  const GAUSS = [[-Math.sqrt(0.6), 5 / 18], [0, 8 / 18], [Math.sqrt(0.6), 5 / 18]];
  /** A neighbour closer than this share of the step adds noise to the cubic and no information. */
  const NEAR = 0.1;
  /** A species' balance is looked into when it is off by more than this share of what has passed through it. */
  const OFF = 1e-3;

  /**
   * How much each reaction has turned over by each of a run's times.
   *
   * The integral of its net rate, forward less backward, from the start: the
   * rates at the solver's own steps with a cubic through each four of them,
   * which on the canister model closes a species' balance to a few parts in a
   * million of what has passed through it.
   *
   * Not for every reaction, though. The corrosion of the steel is switched by
   * the relative humidity over one part in ten million of it, and the solver
   * does not settle the humidity that closely: where it rests on the limit,
   * the rate worked out at one step is the full one and at the next nothing,
   * and neither is the rate the run went by. The same goes for a pair of
   * reactions in balance, of which the net rate is what is left of two large
   * numbers. The balance of a species such a reaction touches does not close.
   * What it has turned over is then taken from that balance instead: what the
   * species has gained, less what the other reactions made of it. Which
   * reaction to put right is the one that closes most when it is, for one that
   * was not at fault opens the balances of the other species it touches.
   * `balanced` says which it was done for and by which species.
   *
   * @param {object} model   compiled with `reactionRates: true`
   * @param {Float64Array} T       the times, in seconds
   * @param {Float64Array} states  the state at each, a row per time, flat
   * @returns {{t, points, amounts, nreactions, balanced, off}} the times kept,
   *   which of the run's points they are, the amounts a row per time in moles
   *   of reaction per cm3 (or whatever the model's own unit is), and how far
   *   each species' balance is from closing, as a share of what has passed
   *   through it (0 for a species no reaction touches)
   */
  function account(model, T, states, start, events, most = 1500) {
    const ns = model.nspecies, nr = model.reactions.length, n = T.length;
    const constants = replay(model, start, events);
    const { changes } = constants;
    const points = thin(T, most, changes.map((ev) => ev.t));
    const rowOf = new Map(points.map((k, row) => [k, row]));
    const amounts = new Float64Array(points.length * nr);
    const sum = new Float64Array(nr), gross = new Float64Array(nr);

    /** One step, from node b to node c of the rows, with a and d beside them where they are of use. */
    const integrate = (a, b, c, d) => {
      const h = c.t - b.t;
      if (h > 0) {
        const nodes = [b, c];
        if (a && b.t - a.t >= NEAR * h) nodes.unshift(a);
        if (d && d.t - c.t >= NEAR * h) nodes.push(d);
        const w = nodes.map((p) => {
          let area = 0;
          for (const [x, weight] of GAUSS) {
            const at = b.t + h * (1 + x) / 2;
            let l = 1;
            for (const q of nodes) if (q !== p) l *= (at - q.t) / (p.t - q.t);
            area += weight * l;
          }
          return h * area;
        });
        for (let j = 0; j < nr; j++) {
          let s = 0;
          for (let q = 0; q < nodes.length; q++) s += w[q] * nodes[q].rate[j];
          sum[j] += s;
          gross[j] += h * (Math.abs(b.rate[j]) + Math.abs(c.rate[j])) / 2;
        }
      }
      if (rowOf.has(c.k)) amounts.set(sum, rowOf.get(c.k) * nr);
    };

    // Between two events the constants stand, and so do the rates' formulas:
    // each stretch on its own, the point at an event worked out twice.
    const ends = [0, ...changes.map((ev) => Math.max(0, lastAt(T, ev.t))), n - 1];
    for (let s = 0; s + 1 < ends.length; s++) {
      constants.after(s);
      const rows = [];
      for (let k = ends[s]; k <= ends[s + 1]; k++) {
        const rate = model.reactionRates(T[k], states.subarray(k * ns, (k + 1) * ns), new Float64Array(nr));
        rows.push({ k, t: T[k], rate });
        if (rows.length > 4) rows.shift();
        const m = rows.length;
        if (m >= 3) integrate(m === 4 ? rows[0] : null, rows[m - 3], rows[m - 2], rows[m - 1]);
      }
      const m = rows.length;
      if (m >= 2) integrate(m >= 3 ? rows[m - 3] : null, rows[m - 2], rows[m - 1], null);
    }
    replay(model, start, null);

    // The balances. A species is a list of { j, c }: the reactions that touch
    // it, and by how much a turn of each. `gap` is what it has gained and the
    // reactions do not account for, at each of the times kept.
    const nrows = points.length;
    const index = new Map(model.species.map((name, i) => [name, i]));
    const touching = Array.from({ length: ns }, () => []);
    const touched = model.reactions.map((r, j) => [...netOf(r)].filter(([name]) => index.has(name)).map(([name, c]) => {
      const i = index.get(name);
      touching[i].push({ j, c });
      return { i, c };
    }));
    const gap = touching.map((list, i) => {
      const g = new Float64Array(nrows);
      if (!list.length) return g;
      const y0 = states[points[0] * ns + i];
      for (let row = 0; row < nrows; row++) {
        let made = 0;
        for (const { j, c } of list) made += c * amounts[row * nr + j];
        g[row] = states[points[row] * ns + i] - y0 - made;
      }
      return g;
    });
    const through = new Float64Array(ns);
    const weigh = (i) => { through[i] = touching[i].reduce((a, { j, c }) => a + Math.abs(c) * gross[j], 0); };
    for (let i = 0; i < ns; i++) weigh(i);
    /** How far a species is from closing: as it stands, or with `c` turns' worth of `fix` taken off. */
    const share = (i, fix, c) => {
      if (!(through[i] > 0)) return 0;
      const g = gap[i];
      let worst = 0;
      for (let row = 0; row < nrows; row++) worst = Math.max(worst, Math.abs(fix ? g[row] - c * fix[row] : g[row]));
      return Math.min(1, worst / through[i]);
    };

    const balanced = [];
    const put = new Set();
    for (;;) {
      const now = touching.map((_, i) => share(i));
      let best = null;
      for (let i = 0; i < ns; i++) {
        if (!(now[i] > OFF)) continue;
        for (const { j, c } of touching[i]) {
          if (put.has(j)) continue;
          const fix = gap[i].map((v) => v / c);
          const gain = touched[j].reduce((a, s) => a + now[s.i] - share(s.i, fix, s.c), 0);
          // More closed than opened, and by more than rounding.
          if (gain > OFF / 2 && (!best || gain > best.gain)) best = { i, j, fix, gain };
        }
      }
      if (!best) break;
      const { i, j, fix } = best;
      let turned = 0;
      for (let row = 0; row < nrows; row++) {
        amounts[row * nr + j] += fix[row];
        if (row) turned += Math.abs(amounts[row * nr + j] - amounts[(row - 1) * nr + j]);
      }
      // Its own rate counted for too much, or for too little.
      gross[j] = turned;
      for (const s of touched[j]) {
        for (let row = 0; row < nrows; row++) gap[s.i][row] -= s.c * fix[row];
        weigh(s.i);
      }
      put.add(j);
      balanced.push({ reaction: j, species: model.species[i] });
    }
    return {
      t: Float64Array.from(points, (k) => T[k]), points: Int32Array.from(points),
      amounts, nreactions: nr, balanced, off: Float64Array.from(touching, (_, i) => share(i)),
    };
  }

  /** Where a time falls among the account's: the row before it and how far on to the next, 0 to 1. */
  function place(t, times) {
    const last = times.length - 1;
    if (!(t > times[0])) return [0, 0];
    if (t >= times[last]) return [Math.max(0, last - 1), last ? 1 : 0];
    const row = lastAt(times, t);
    return [row, (t - times[row]) / (times[row + 1] - times[row])];
  }

  /**
   * What made a species between two times, and what consumed it.
   *
   * @param {object} acc        an account
   * @param {object[]} reactions  the model's reactions, in its order
   * @param {string} name       the species
   * @returns {{made, used, rows}} the two totals, both positive, and a row per
   *   reaction that touches the species: { reaction, amount }, the amount
   *   positive where the reaction makes it, the largest first whichever way
   */
  function between(acc, reactions, name, from, to) {
    const [r0, f0] = place(from, acc.t);
    const [r1, f1] = place(to, acc.t);
    const at = (row, f, j) => {
      const v = acc.amounts[row * acc.nreactions + j];
      return f > 0 ? v + f * (acc.amounts[(row + 1) * acc.nreactions + j] - v) : v;
    };
    const rows = [];
    let made = 0, used = 0;
    reactions.forEach((r, j) => {
      const c = netOf(r).get(name);
      if (!c) return;
      const amount = c * (at(r1, f1, j) - at(r0, f0, j));
      if (amount > 0) made += amount; else used -= amount;
      rows.push({ reaction: j, amount });
    });
    rows.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
    return { made, used, rows };
  }

  return { constantsOf, replay, observe, thin, lastAt, netOf, account, place, between };
});
