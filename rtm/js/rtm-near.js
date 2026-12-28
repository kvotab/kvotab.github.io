/* ==========================================================================
   RTM.HTML: HOW NEAR A FITTED RUN IS TO WHAT WAS MEASURED, IN WORDS

   What the Fit tab says of a fit (rtmFit's reply, rtm-worker.js), with no
   page in it:

     offBy(res, index, unit)    how far off, for a reader: "3.1 %", "a factor
                                of 2.3", "0.02"
     sideOf(res, index, unit)   the same with its side: "7.2 % above"
     nearness(points)           column by column: how many points, how far off
                                they typically are, now and before the fit,
                                and the furthest of them
     nearSays(cols, say)        that as a sentence or two
     doubts(reply, name)        what to know before the numbers are used: a
                                fit that did not move, a number that nothing
                                measured depends on, two that cannot be told
                                apart, one hardly held, ...

   A residual is as the fit has it: for an amount the log10 of the run over
   what was measured, for pH and the like (index) the run less what was
   measured. How far off a column typically is, is its root mean square.

   rtm/tests/test-near.js runs these in Node.

   One global, RtmNear.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmNear = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Moved ten times up, a number that changes what was measured by less than this has no say in it: 0.001 of a decade is 0.2 %.
  const IDLE = 1e-3;
  // One that changes it by less than this, and is held no better than to a factor of 30, is moved by the solver's own errors.
  const FAINT = 1e-2;
  // Two numbers this close to going together are one number to the measurements.
  const TIED = 0.98;
  // Points of a column it takes before the sides they lie on say anything.
  const ENOUGH = 10;

  /** A number to two figures, as a sentence has it: 3.1, 42, 0.053, 120. */
  const two = (x) => String(Number(x.toPrecision(2)));

  /** How far off a residual is, whichever side. */
  function offBy(res, index = false, unit = '') {
    const d = Math.abs(res);
    if (index) return `${d < 5e-4 ? 'less than 0.001' : two(d)}${unit ? ` ${unit}` : ''}`;
    const f = 10 ** d;
    if (f < 1.0005) return 'less than 0.1 %';
    if (f < 1.5) return `${two(100 * (f - 1))} %`;
    return f < 1e6 ? `a factor of ${two(f)}` : 'more than a factor of a million';
  }

  /** The same with the side the run is on: 7.2 % above what was measured, 0.05 below it. */
  function sideOf(res, index = false, unit = '') {
    const side = res < 0 ? 'below' : 'above';
    // Below by 0.8 of it is 20 % below, as a reader reckons it, and not the 25 % it takes to come back.
    if (!index && res < 0 && 10 ** res > 1 / 1.5 && 10 ** -res >= 1.0005) return `${two(100 * (1 - 10 ** res))} % ${side}`;
    return `${offBy(res, index, unit)} ${side}`;
  }

  /**
   * How near the run is to each column measured, in the order they come:
   * { key, index, n, off, before, worst } -- the root mean square of the
   * residuals, at the fitted numbers and at those the fit started from (NaN
   * where that is not known), and the point furthest off.
   */
  function nearness(points) {
    const by = new Map();
    for (const p of points) {
      if (!by.has(p.key)) by.set(p.key, { key: p.key, index: !!p.index, n: 0, now: 0, was: 0, worst: p });
      const c = by.get(p.key);
      c.n += 1;
      c.now += p.residual ** 2;
      c.was += (typeof p.before === 'number' ? p.before : NaN) ** 2;
      if (Math.abs(p.residual) > Math.abs(c.worst.residual)) c.worst = p;
    }
    return [...by.values()].map(({ key, index, n, now, was, worst }) => ({ key, index, n, off: Math.sqrt(now / n), before: Math.sqrt(was / n), worst }));
  }

  /**
   * How near the run is, said: `say` has name(key) and unit(key) of a column,
   * and place(point), where and when a point was measured. One column with its
   * furthest point -- without it where the words are to be few (brief) --;
   * several by the column, the first `most` of them.
   */
  function nearSays(cols, say, { most = 4, brief = false } = {}) {
    const { name, unit, place } = say;
    const off = (c, res) => offBy(res, c.index, unit(c.key));
    const was = (c) => Number.isFinite(c.before);
    if (cols.length === 1 && brief) {
      const [c] = cols;
      return `The measurements ${c.n > 1 ? 'typically lie' : 'lie'} ${off(c, c.off)} off the run${was(c) ? `, and before the fit ${off(c, c.before)}` : ''}.`;
    }
    if (cols.length === 1) {
      const [c] = cols;
      const at = place(c.worst);
      return `The measurements ${c.n > 1 ? 'typically lie' : 'lie'} ${off(c, c.off)} off the fitted run${
        c.n > 1 ? `, at the most ${off(c, c.worst.residual)}${at ? ` (${at})` : ''}` : ''}.${was(c) ? ` Before the fit it was ${off(c, c.before)}.` : ''}`;
    }
    const each = cols.slice(0, most).map((c) => `${name(c.key)} by ${off(c, c.off)}${was(c) ? ` (${off(c, c.before)} before the fit)` : ''}`);
    const more = cols.length - each.length;
    return `The measurements typically lie off the fitted run: ${each.join(', ')}${more > 0 ? `, and ${more} more` : ''}.`;
  }

  /** How often the run goes from one side of the measurements to the other, against what chance gives: { sides, expected } where it is much too seldom, else null. */
  function oneSided(residuals) {
    const signs = residuals.filter((r) => r !== 0).map((r) => r > 0);
    const n = signs.length;
    const up = signs.filter(Boolean).length;
    const down = n - up;
    if (n < ENOUGH || !up || !down) return n >= ENOUGH ? { sides: 1, expected: Math.round(n / 2) } : null;
    // Runs of one sign among n in a row, by Wald and Wolfowitz.
    const mean = (2 * up * down) / n + 1;
    const sd = Math.sqrt(((mean - 1) * (mean - 2)) / (n - 1));
    let sides = 1;
    for (let i = 1; i < n; i += 1) if (signs[i] !== signs[i - 1]) sides += 1;
    return sides < mean - 2.33 * sd ? { sides, expected: Math.round(mean) } : null;
  }

  /**
   * What to know before the fitted numbers are used, the gravest first:
   * [{ kind, says }], none for a fit there is nothing to say against. `name`
   * gives a fitted number's name, `column` a measured column's.
   */
  function doubts(r, name, column = (key) => key) {
    const out = [];
    const say = (kind, says) => out.push({ kind, says });
    // A number that does nothing where it was to start from, found where it does (rtmFit's seek): told, though nothing is wrong.
    for (const s of r.sought || []) {
      say('sought', `At ${two(s.from)}, where it was to start from, ${name(r.params[s.index])} changes nothing that was measured. It was looked for, ten times more and ten times less at a time, and the fit went on from ${two(s.to)}.`);
    }
    const names = r.params.map(name);
    const pull = r.params.map((p) => (typeof p.pull === 'number' ? p.pull : Infinity));
    const idle = r.params.map((p, i) => pull[i] < IDLE || (pull[i] < FAINT && (p.se === null || p.se > 1.5)));
    // Moved: by more than the seventh figure of where it started.
    const went = r.params.map((p) => Math.abs(p.value - p.start) > 1e-7 * Math.max(Math.abs(p.start), 1e-300));
    names.forEach((nm, i) => {
      if (!idle[i]) return;
      const { value, start } = r.params[i];
      if (went[i]) {
        say('beyond', `The fit took ${nm} to ${two(value)}, where it changes nothing measured any more: anything ${value > start ? 'larger' : 'smaller'} does as well. `
          + `The measurements give it ${value > start ? 'a lower' : 'an upper'} limit, and no more.`);
      } else say('idle', `${nm} changes nothing that was measured, and so nothing here can tell what it is. Leave it as it is, or measure something that it moves.`);
    });
    if (!went.some(Boolean) && !idle.every(Boolean) && r.ssr > 0) {
      say('still', `The fit stayed where it started: no step from there brought the run nearer. Either ${names.length > 1 ? 'these are' : 'this is'} the best already, `
        + `or the start is too far off for the way to be felt. Start from ten times more, or ten times less, and see whether it comes back here.`);
    }
    if (/used up$/.test(r.why || '')) {
      say('spent', 'The fit was not done when it had made all the runs it is allowed. Put the fitted values in the model, and press Fit again to go on from there.');
    }
    if (!r.weighted && r.n <= r.np) {
      say('few', `With ${r.n === 1 ? 'one point' : `${r.n} points`} and ${r.np === 1 ? 'one number' : `${r.np} numbers`} to fit, there is nothing left to judge by how sure ${r.np === 1 ? 'it is' : 'they are'}.`);
    }
    const tied = new Set();
    const pairs = [];
    names.forEach((_, a) => names.forEach((__, b) => {
      if (b > a && !idle[a] && !idle[b] && r.corr && r.corr[a][b] !== null && Math.abs(r.corr[a][b]) >= TIED) pairs.push([a, b]);
    }));
    for (const [a, b] of pairs) {
      tied.add(a).add(b);
      say('tied', `The measurements cannot tell ${names[a]} and ${names[b]} apart (correlation ${r.corr[a][b].toFixed(3).replace('-', '−')}): more of the one makes up for `
        + `${r.corr[a][b] > 0 ? 'more' : 'less'} of the other. Leave one of them as it is, or measure something else as well.`);
    }
    // Three or more in one knot, no two of them alone: a rate that is the product of three constants.
    const knot = (r.free || []).filter((i) => !idle[i] && !tied.has(i));
    if (knot.length > 1) {
      knot.forEach((i) => tied.add(i));
      say('tied', `The measurements cannot tell ${knot.map((i) => names[i]).join(', ').replace(/, ([^,]*)$/, ' and $1')} apart: only together do they change what was measured. Fit one of them, and leave the others as they are.`);
    }
    // Hardly held: about 95 % is ten times either way, or a unit of log K, which is the same.
    r.params.forEach((p, i) => {
      if (idle[i] || tied.has(i) || p.se === null || !(p.logged || p.kind === 'logK') || !(1.96 * p.se >= 1)) return;
      const lo = p.logged ? p.value / 10 ** (1.96 * p.se) : p.value - 1.96 * p.se;
      const hi = p.logged ? p.value * 10 ** (1.96 * p.se) : p.value + 1.96 * p.se;
      say('loose', `The measurements hardly hold ${names[i]}: anything from ${two(lo)} to ${two(hi)} does about as well.`);
    });
    if (r.weighted && r.dof > 0 && typeof r.pChi2 === 'number') {
      const each = two(r.chi2 / r.dof);
      if (r.pChi2 < 0.01) say('worse', `The run is further from the measurements than their standard deviations allow: χ² is ${each} for each degree of freedom, where about 1 is to be expected. The model lacks something, or the deviations are too small.`);
      else if (r.pChi2 > 0.99) say('better', `The run is nearer the measurements than their standard deviations lead one to expect: χ² is ${each} for each degree of freedom, where about 1 is. The deviations are probably too large.`);
    }
    // On one side for long: each series by itself, along its time or its distance, or what its water was held at.
    const series = new Map();
    for (const p of r.points || []) {
      const id = [p.table, p.key, p.kind === 'time' ? p.cell : p.t].join('|');
      if (!series.has(id)) series.set(id, { key: p.key, at: [] });
      series.get(id).at.push([p.kind === 'time' ? p.t : p.x, p.residual]);
    }
    const told = new Set();
    for (const { key, at } of series.values()) {
      const o = oneSided(at.sort((a, b) => a[0] - b[0]).map((x) => x[1]));
      if (!o || told.has(key)) continue;
      told.add(key);
      say('shape', `The fitted run lies on one side of ${column(key)} for long stretches: ${o.sides === 1 ? 'it never crosses over' : `it changes side ${o.sides - 1 === 1 ? 'once' : `${o.sides - 1} times`}`} in ${
        at.length} points, where chance would have it do so some ${o.expected - 1} times. The model bends where the measurements do not. Look at the residuals, under Show.`);
    }
    return out;
  }

  return { offBy, sideOf, nearness, nearSays, oneSided, doubts };
}));
