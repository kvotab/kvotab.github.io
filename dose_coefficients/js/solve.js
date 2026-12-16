/*
  Solving the compartment system of an intake and integrating the dose.

  The activities q(t) obey dq/dt = A(age) q, linear with coefficients that
  change with age: every transfer rate is a table over reference ages,
  interpolated linearly between them (ICRP 56 onwards; ORNL/TM-2001/190 8.2).
  Activities are carried in becquerels, not atoms, so that a short-lived
  daughter in equilibrium with its parent is of the parent's size instead of
  vanishingly small (decay then enters as lambda_daughter * branch * q_parent).

  The equivalent dose in each target is

      H_T = sum_c ∫ q_c(t) SEE_c(T; age(t)) dt      (x 86400, t in days)

  and SEE changes with age as the body grows. Between two reference ages it is
  one polynomial for every source and target alike: linear in a weight of age
  (ICRP 60: DCAL's, dcalWeight, up to 5 years and the age itself after; ICRP
  103 in the first year: firstYearWeight), or the cubic of PCHIP (ICRP 103
  between the other reference phantoms), which in Bernstein form is

      SEE(u) = sum_j b_j B_j(u),   B_0 = (1-u)^3, B_1 = 3u(1-u)^2, B_2 = 3u^2(1-u), B_3 = u^3,
      b_0 = SEE_lo, b_1 = SEE_lo + h SEE'_lo / 3, b_2 = SEE_hi - h SEE'_hi / 3, b_3 = SEE_hi

  with u the fraction of the interval, h its length (a linear stretch is
  1 - w and w on b_0 = SEE_lo and b_3 = SEE_hi; ICRP 60 chains that share
  their Other activity out take four, see `product`). So

      H_T = sum over stretches, sum_g sum_j b_j(g, T) ∫ B_j(u(t)) q_g(t) dt

  with q_g the activity of the compartments of a group that share their SEE
  (a member in a source region). The integrator carries those integrals, four
  per group (two for ICRP 60), and the doses of all targets are put together
  from them at the end of each stretch -- exactly, for the polynomial: no
  quadrature of sampled dose rates (which is what DCAL's EPACAL does, with a
  monotone spline). The basis functions are not negative and add up to one,
  and PCHIP keeps b_1 and b_2 between b_0 and b_3, so every term of a dose is
  positive and the integrals' relative accuracy is the doses'; their sum over
  j is the group's number of transformations.

  Carrying the doses themselves instead (one equation per target, one value
  per compartment and target in the matrix) is what this did until October
  2026: the matrix then was some ten times larger (226Ra: 52,170 values,
  49,200 of them dose rates; now 5,622), and a run three to four times
  longer. The results differ by the integrator's tolerance (e by at most
  1.4e-6 of its value over 544 cases at six ages; compare-engines.mjs).

  The integrator is the NDF/BDF of resources/js/ode with the exact sparse
  Jacobian. It is restarted at every age where a rate or SEE table has a kink,
  so that no step straddles one.

  The ICRP 103 system in steps (dose.step, days). Publication 158 describes
  rates and S that change continuously with age (para 13, eqs. 2.15-2.16),
  and the integrals above follow them exactly. The coefficients the ICRP
  published do not: they are those of a calculation that moves in steps of
  about nine days from the intake on and takes both the transfer rates and S
  as they are at the start of each step. Read off its InMoP annex (2026-11):
  where the model does not change with age (silver, cobalt, iridium,
  antimony, tellurium ..., by injection) the continuous integral is low for
  3-month-olds by an amount that grows with the half-life, 0.1 % at 6 h,
  0.3 % at 17 h, 1 % at 3 d and 1.2 to 1.8 % from 5 d on, 0.2 to 0.35 % for
  1-year-olds and 0.1 % for 5-year-olds, which is S held for the first days
  and half a step late after them; the step that closes the gap is 9.0 to
  9.1 d at each of the three ages (52 nuclides: median 9.06 d, quartiles
  8.9 to 9.2), taken here as 1/40 year. Where the rates change with age they
  are held too: strontium-90 at 3 months is 1.3 % low with continuous rates
  and S, 0.8 % with S in steps alone, 0.05 % with both (barium-133 1.6, 0.9,
  0.1; radium-226 1.4, 0.8, 0.06; caesium-137 1.35 low, 0.2 high, 0.03).
  For three elements the same reading gives steps of one day until an age
  model103.js lists (OPTIONS103.shortSteps) and the steps of all after it:
  the caller gives both (dose.firstStep until dose.firstUntil days after the
  intake, then dose.step). With one-day steps all the way, every tissue of
  41Ca at 3 months was 0.1 % below the annex; switched at 1 year of age, the
  long-lived calcium, polonium and zinc agree with it too.

  The ICRP 60 system in steps (dose.hold). The coefficients of Publications
  67 to 72 are those of NRPB's program PLEIADES (Fell, Phipps and Smith,
  Radiat. Prot. Dosim. 124, 327-338, 2007), which "breaks up age-dependent
  calculations into intervals within which the SEE is regarded as fixed", at
  "the age at the start of the interval", interpolates the transfer rates
  anew at each step, and takes steps "ranging from nine days in the first
  year of life to half a year during adolescence"; from adulthood on (20 or
  25 years by the model) nothing changes. The lengths are read off the ICRP's
  database of dose coefficients, whose doses to 1, 7 and 30 days, 1 year, 5
  years ... have seven figures: steps from the intake, 9 days long while one
  starts before 1 year of age, 40 days from 1 to 5 years, 50 days from 5 to
  15 years and 180 days after that (dose60.js HOLD_60; README). Here each
  step is a stretch of its own: the rates and the weights of the phantoms
  are those of the age at its start, so the integrals above are exact for
  what PLEIADES does. Without dose.hold (DCAL's way) rates and SEE follow
  the age continuously.

  With a step, each dose group carries one integral, its transformations,
  and a dose grows over a step by the step's own S times the transformations
  in it -- exact for the held S, whatever the activity does within the step.
  The rates are held step by step through the first year of life and for
  the first three steps of any intake; after that they follow the same
  straight lines of age half a step late, which is the mean of the steps and
  within 0.02 % of holding them all the way (41 nuclides with age-dependent
  models, six ages), and saves a restart of the integrator every nine days
  of childhood.
*/
import { ndf } from '../../resources/js/ode/solvers/ndf.js';
import { cscFromTriplets } from '../../resources/js/ode/core/sparse.js';
import { lerp, pchipSlopes } from './interp.js';

const DAY = 86400;
const FIRST_YEAR = 365; // days: the rates are held step by step while a step starts within it
const STEPS_HELD = 3;   // and for this many steps after the intake at least

/** Index of the interval of `xs` (sorted) that holds x, and the weight within it. */
function bracket(xs, x) {
  const n = xs.length;
  if (n === 1 || x <= xs[0]) return [0, 0];
  if (x >= xs[n - 1]) return [n - 2, 1];
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; }
  return [lo, (x - xs[lo]) / (xs[hi] - xs[lo])];
}

/*
  The weight of the 1-year phantom between birth and age 1 (ICRP 158, eqs.
  2.15 and 2.16, after the growth curves of ICRP 89): organs grow fastest in
  the first months, so a linear weight in age would hold the newborn's
  values far too long. t is the age in years.

      x = t^(0.3 + 0.7 (1 - t)^10)     t < 100/365
      x = t^(0.16 + 0.84 (1 - t)^5)    100/365 <= t < 1

  Just below 100 d, x = 0.6536 -- the factor DCAL's newborn mass file
  (REGMASS.A00) cites for its 3-month values -- and from 100 d the second
  branch gives 0.6528. The ICRP 103 system takes it as Publication 158 gives
  it; the ICRP 60 system takes DCAL's own weights (dcalWeight), which keep
  the first branch for the whole year. A linear weight (0.274 at 100 d)
  overestimates the ICRP 72 coefficients of 3-month-olds by up to a quarter.
*/
export function firstYearWeight(ageDays) {
  const t = ageDays / 365;
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const e = t < 100 / 365 ? 0.3 + 0.7 * (1 - t) ** 10 : 0.16 + 0.84 * (1 - t) ** 5;
  return t ** e;
}

/*
  The weights DCAL's EPACAL gives the older phantom's SEE, read off its own
  dose rates (DCAL run in DOSBox-X, 2026-10-06: each rate rebuilt from its
  activities and SEE files leaves one weight per time, the same for every
  target): in the first year the first branch above for the whole year,
  t^(0.3 + 0.7 (1 - t)^10); between 1 and 5 years, with x the fraction of
  the interval, x^(0.5 + 0.5 (1 - x)^5); linear from 5 years on. Both
  reproduce its weights within 0.001 at every time of its output grid.
  With them the ICRP 60 system's 1-year-olds come within a per cent of DCAL
  (210Pb by ingestion was 6 % higher with linear weights from 1 to 5 years).
*/
export function dcalWeight(ageDays, interval = ageDays < 365 ? 0 : 1) {
  if (interval === 0) { const t = Math.min(1, Math.max(0, ageDays / 365)); return t ** (0.3 + 0.7 * (1 - t) ** 10); }
  const x = Math.min(1, Math.max(0, (ageDays - 365) / 1460));
  return x ** (0.5 + 0.5 * (1 - x) ** 5);
}

/**
 * @param {object} sys   from assemble60/assemble103: {members, comps, transfers, decays, init}
 * @param {object} dose  {phantomAges: number[], columns: Array<Array<Float64Array>> (per comp,
 *                        per phantom age: SEE per target; compartments with the same SEE may
 *                        share the array), nTargets, groups: Array<number[]> (comp indices whose
 *                        activity counts toward each reported region), interp: 'icrp103' | 'linear',
 *                        functionals: Float64Array[] (optional; weights of the targets' doses, such
 *                        as those that make the effective dose), byCompartment (optional: a dose
 *                        group for every compartment, so that the functionals' shares are each
 *                        compartment's -- the Model tab's boxes; more integrals, the same doses),
 *                        split (optional, per comp or null: the parts its activity is shared among
 *                        by mass, [{cols, mass, total} or {cols, rest: true}], cols per phantom age
 *                        as `columns`, mass and total per phantom age; with ICRP 103's steps, and
 *                        in the ICRP 60 system with dose.hold)}
 * @param {object} opt   {intakeAge, period (days), outputs: number[] (days after intake), rtol}
 * @returns {{H: Float64Array, U: number[], q: Float64Array, series, stats, doseGroups, parts}} the
 *   dose to each target (Sv per Bq), the transformations in each group, the activities at the end,
 *   and at each output time the state as [activities, doses, transformations / 86400]; with
 *   functionals, each output's `parts` and the committed `parts` hold every functional's share of
 *   each dose group (doseGroups: {member, region, comps}), group by group, functional by functional,
 *   and each output's `rates` how fast those shares grow there (per day).
 */
export function integrate(sys, dose, opt) {
  const n = sys.comps.length;
  const nT = dose.nTargets;
  const groups = dose.groups || [];
  const nU = groups.length;
  const a0 = opt.intakeAge;
  const tEnd = opt.period;
  const pa = dose.phantomAges;
  const icrp103 = dose.interp === 'icrp103';
  const firstYear = pa[0] === 0 && pa[1] === 365 && dose.firstYear !== false;
  // DCAL's weights (dcalWeight) in the first year and from 1 to 5 years.
  const dcal = dose.weights === 'dcal' && firstYear && pa[2] === 1825;
  /* With dose.cross (ICRP 60 chains with independent kinetics), a group's SEE
     is a product: DCAL's ACTACAL counts a share of a member's Other activity
     in other regions by fractions interpolated linearly in age, and EPACAL
     multiplies those activities by SEE interpolated with its weights. Four
     basis functions then, (1-x)(1-w), (1-x)w, x(1-w) and xw, with x the
     linear fraction of the interval and w the SEE's weight; the coefficients
     are the group's columns with the shares and the SEE each at one end
     (cross: shares of the lower phantom with the SEE of the upper one, and
     the reverse). */
  const product = !icrp103 && !!dose.cross;
  // The length of a step (ICRP 103 only; see the head), or 0: rates and SEE continuous in age. Shorter steps may
  // come first: dose.firstStep days long until dose.firstUntil days after the intake (rounded up to whole short
  // steps), dose.step after that.
  const L2 = icrp103 && dose.step > 0 ? dose.step : 0;
  const stepped = L2 > 0;
  const L = stepped && dose.firstStep > 0 && dose.firstUntil > 0 ? dose.firstStep : L2;
  const K1 = L !== L2 && Number.isFinite(dose.firstUntil) ? Math.ceil(dose.firstUntil / L - 1e-9) : Infinity;
  const T1 = K1 === Infinity ? Infinity : K1 * L;
  const stepStart = (k) => (k <= K1 ? k * L : T1 + (k - K1) * L2); // the time step k starts at
  const stepIdx = (t) => (t < T1 ? Math.floor(t / L + 1e-9) : K1 + Math.floor((t - T1) / L2 + 1e-9)); // the step t is in
  const stepCeil = (t) => (t <= T1 ? Math.ceil(t / L - 1e-9) : K1 + Math.ceil((t - T1) / L2 - 1e-9)); // the first step from t on
  const lagAt = (t) => (t >= T1 ? L2 : L) / 2; // half the step in force at t
  const M = stepped ? 1 : icrp103 || product ? 4 : 2; // basis functions per group

  /* --- the rates, as a function of age ------------------------------------ */
  const tr = sys.transfers.map((x) => ({
    from: x.from, to: x.to,
    ages: x.ages && x.rates.length > 1 ? Float64Array.from(x.ages) : null,
    rates: Float64Array.from(x.rates),
  }));
  const lambda = sys.members.map((m) => m.lambda);
  const decays = sys.decays.map((d) => ({ from: d.from, to: d.to, k: lambda[sys.comps[d.to].member] * d.b }));
  const rateAt = (x, age) => (x.ages ? lerp(x.ages, x.rates, age) : x.rates[0]);

  /* dose.hold (ICRP 60): [[age bound, step], ...], days -- the step that
     starts at an age below the bound has that length, the last entry's from
     its bound on. The starts of the steps, days after the intake, until
     nothing changes with age any more: the last phantom's age and the last
     age of any rate table. */
  let holdStarts = null;
  if (!icrp103 && dose.hold && pa.length > 1) {
    const lastAge = Math.max(pa[pa.length - 1], ...tr.map((x) => (x.ages ? x.ages[x.ages.length - 1] : 0)));
    const lengthAt = (age) => (dose.hold.find(([bound]) => age < bound) || dose.hold[dose.hold.length - 1])[1];
    if (a0 < lastAge) {
      holdStarts = [0];
      for (let t = 0; a0 + t < lastAge;) { t += lengthAt(a0 + t); holdStarts.push(t); }
    }
  }
  // The age held at a time: that of the start of its step (the last start, once all is constant).
  const heldAgeAt = (t) => {
    let lo = 0, hi = holdStarts.length - 1;
    if (t >= holdStarts[hi]) return a0 + holdStarts[hi];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (holdStarts[m] <= t) lo = m; else hi = m; }
    return a0 + holdStarts[lo];
  };
  let heldNow = NaN; // dose.hold: the age the current stretch holds

  /* --- the dose groups ------------------------------------------------------ */
  // The compartments of a reported group that share their SEE: by the column
  // array itself, so a caller that gives each compartment its own copy gets
  // a group per compartment, still right.
  const uOf = new Int32Array(n).fill(-1);
  groups.forEach((g, gi) => { for (const c of g) uOf[c] = gi; });
  const any = (cols) => cols.some((col) => col.some((v) => v !== 0));
  const dg = []; // {cols, u, comps}
  const byCols = new Map();
  for (let c = 0; c < n; c++) {
    const cols = dose.columns[c];
    if (uOf[c] < 0 && !any(cols)) continue; // neither dose nor a count to keep
    const by = dose.byCompartment ? c : cols; // a key of its own: a group of its own
    let byU = byCols.get(by);
    if (!byU) byCols.set(by, byU = new Map());
    let g = byU.get(uOf[c]);
    if (g === undefined) { g = dg.length; byU.set(uOf[c], g); dg.push({ cols, cross: dose.cross ? dose.cross[c] : null, parts: dose.split ? dose.split[c] : null, u: uOf[c], comps: [] }); }
    dg[g].comps.push(c);
  }
  const G = dg.length;
  const N = n + G * M;
  // PCHIP slopes of each group's SEE over the phantom ages, per target. Where
  // the columns come with each radiation type's own (cols.byType), the
  // spline is taken type by type: the slopes are the sum of the types' own.
  // The spline is not additive, so that is another curve than the spline of
  // the sum wherever the types change differently with age.
  const slopesOf = (cols) => {
    if (cols.byType) {
      const sum = new Float64Array(pa.length * nT);
      for (const part of cols.byType) { const one = slopesOf(part); for (let i = 0; i < sum.length; i++) sum[i] += one[i]; }
      return sum;
    }
    const v = new Float64Array(pa.length), d = new Float64Array(pa.length), out = new Float64Array(pa.length * nT);
    for (let T = 0; T < nT; T++) {
      for (let p = 0; p < pa.length; p++) v[p] = cols[p][T];
      pchipSlopes(pa, v, d);
      for (let p = 0; p < pa.length; p++) out[p * nT + T] = d[p];
    }
    return out;
  };
  const slopes = icrp103 ? dg.map(({ cols }) => slopesOf(cols)) : null;

  /* --- the sparsity pattern ----------------------------------------------- */
  const I = [], J = [];
  const slot = new Map(); // "i,j" -> triplet position
  const at = (i, j) => {
    const k = `${i},${j}`;
    let p = slot.get(k);
    if (p === undefined) { p = I.length; I.push(i); J.push(j); slot.set(k, p); }
    return p;
  };
  for (let c = 0; c < n; c++) at(c, c);
  const trSlots = tr.map((x) => ({ diag: at(x.from, x.from), off: x.to >= 0 ? at(x.to, x.from) : -1 }));
  const dcSlots = decays.map((d) => at(d.to, d.from));
  const nzA = I.length; // the rates and decays, the diagonal first; the integrals follow
  // Integral j of group g: row n + g*M + j, the basis function's value in the
  // column of each of the group's compartments.
  const basisSlots = Array.from({ length: M }, () => []);
  dg.forEach((g, gi) => { for (let j = 0; j < M; j++) for (const c of g.comps) basisSlots[j].push(at(n + gi * M + j, c)); });
  for (let k = n; k < N; k++) at(k, k); // a zero diagonal keeps every row in the pattern
  const nz = I.length;
  const csc = cscFromTriplets(N, N, Int32Array.from(I), Int32Array.from(J), new Float64Array(nz).fill(1));
  // The integrator takes a pattern as {n, nnz, colPtr, rowIdx}.
  const pattern = { n: N, nnz: csc.nnz, colPtr: csc.colptr, rowIdx: csc.rowind.subarray(0, csc.nnz) };
  // Map each triplet to its place in the CSC value array.
  const pos = new Int32Array(nz);
  for (let p = 0; p < nz; p++) {
    const j = J[p], i = I[p];
    let q = pattern.colPtr[j];
    while (pattern.rowIdx[q] !== i) q++;
    pos[p] = q;
  }
  const basisAt = basisSlots.map((list) => Int32Array.from(list, (p) => pos[p]));

  /* --- a stretch between two kinks ---------------------------------------- */
  // Its SEE: the interval of the phantom ages it lies in and how SEE runs
  // there, and each group's Bernstein coefficients b_j per target.
  const last = pa.length - 1;
  const stretch = { mode: 'linear', kp: 0, h: 0 };
  const coef = new Float64Array(G * nT * M);
  const setStretch = (ageMid) => {
    const [kp] = bracket(pa, ageMid);
    const mode = pa.length > 1 && kp === 0 && firstYear ? 'first'
      : dcal && kp === 1 ? 'dcal'
      : icrp103 && kp > 0 && ageMid < pa[last] ? 'cubic' : 'linear';
    const h = pa.length > 1 ? pa[kp + 1] - pa[kp] : 0;
    Object.assign(stretch, { mode, kp, h });
    const hiP = pa.length > 1 ? kp + 1 : kp;
    coef.fill(0);
    dg.forEach(({ cols, cross }, g) => {
      const lo = cols[kp], hi = cols[hiP];
      const x = product && cross && hiP > kp ? cross[kp] : null;
      for (let T = 0; T < nT; T++) {
        const k = (g * nT + T) * M;
        coef[k] = lo[T];
        coef[k + M - 1] = hi[T];
        if (mode === 'cubic') {
          coef[k + 1] = lo[T] + h * slopes[g][kp * nT + T] / 3;
          coef[k + 2] = hi[T] - h * slopes[g][hiP * nT + T] / 3;
        } else if (product) {
          coef[k + 1] = x ? x[0][T] : hi[T];
          coef[k + 2] = x ? x[1][T] : lo[T];
        }
      }
    });
    /* A group in parts (dose.split) in the ICRP 60 system: the stretch
       has one age (dose.hold's, or one past the last phantom's), and the
       group's SEE is each part's at that age times the part's share of the
       mass there -- the masses straight in age between the phantoms', the
       part marked `rest` with what the others leave. The basis functions
       add up to one, so every coefficient is that SEE. */
    if (!icrp103) dg.forEach(({ parts }, g) => {
      if (!parts) return;
      const w = weightAt(ageMid);
      const share = parts.map((x) => (x.rest ? 0 : lerp(pa, x.mass, ageMid) / lerp(pa, x.total, ageMid)));
      const rest = 1 - share.reduce((sum, v) => sum + v, 0);
      for (let T = 0; T < nT; T++) {
        let v = 0;
        parts.forEach((x, i) => {
          const f = x.rest ? rest : share[i];
          if (f) v += f * (x.cols[kp][T] + w * (x.cols[hiP][T] - x.cols[kp][T]));
        });
        const k = (g * nT + T) * M;
        for (let j = 0; j < M; j++) coef[k + j] = v;
      }
    });
  };
  // The weight of the upper phantom's SEE at an age of the stretch.
  const weightAt = (age) => {
    const w = stretch.mode === 'first' ? (dcal ? dcalWeight(age, 0) : firstYearWeight(age))
      : stretch.mode === 'dcal' ? dcalWeight(age, 1)
      : stretch.h > 0 ? (age - pa[stretch.kp]) / stretch.h : 0;
    return Math.min(1, Math.max(0, w));
  };
  const B = new Float64Array(M);
  const basis = (age) => {
    if (stepped) { B[0] = 1; return; } // the integral is the group's transformations
    if (stretch.mode === 'cubic') {
      const u = (age - pa[stretch.kp]) / stretch.h, v = 1 - u;
      B[0] = v * v * v; B[1] = 3 * u * v * v; B[2] = 3 * u * u * v; B[3] = u * u * u;
      return;
    }
    if (heldNow === heldNow) age = heldNow;
    const w = weightAt(age);
    if (product) {
      const x = stretch.h > 0 ? Math.min(1, Math.max(0, (age - pa[stretch.kp]) / stretch.h)) : 0;
      B[0] = (1 - x) * (1 - w); B[1] = (1 - x) * w; B[2] = x * (1 - w); B[3] = x * w;
      return;
    }
    B.fill(0);
    B[0] = 1 - w;
    B[M - 1] += w;
  };
  // The doses at the end of a part of a stretch, from those at its start and
  // the integrals' growth over it.
  const dosesFrom = (H0, Is, Ie, out) => {
    out.set(H0);
    for (let g = 0; g < G; g++) {
      for (let j = 0; j < M; j++) {
        const dI = Ie[n + g * M + j] - Is[n + g * M + j];
        if (dI === 0) continue;
        const base = g * nT * M + j;
        for (let T = 0; T < nT; T++) out[T] += DAY * coef[base + T * M] * dI;
      }
    }
    return out;
  };
  // The functionals' share of each dose group: per stretch, each functional's
  // weights of the targets applied to the group's coefficients, so that a
  // share grows with the integrals just as the doses do.
  const F = dose.functionals || [];
  const K = F.length;
  /* In steps: the SEE of every dose group at the age a step starts at -- the
     first-year weight, the cubic of PCHIP between the later phantoms, the
     last phantom's from its age on -- and each functional's weights of it. */
  const Sg = stepped ? new Float64Array(G * nT) : null;
  const fwS = stepped && K ? new Float64Array(G * K) : null;
  let kLast = 0; // from this step on SEE is the last phantom's
  const stepOf = (t) => Math.min(kLast, stepIdx(t));
  // A group in parts (dose.split: its activity shared among several source
  // regions by mass) has each part's SEE at the age times the part's share
  // of the mass there, the masses the phantoms' at their ages and straight
  // between them, from birth on, as the rates are between theirs.
  const partSlopes = stepped ? dg.map(({ parts }) => (parts ? parts.map((x) => slopesOf(x.cols)) : null)) : null;
  const seeAt = (age) => {
    const whole = last === 0 || age >= pa[last];
    const [kp] = whole ? [last] : bracket(pa, age);
    const h = whole ? 0 : pa[kp + 1] - pa[kp];
    const cubic = !whole && kp > 0;
    const u = whole ? 0 : (age - pa[kp]) / h, v = 1 - u;
    const b0 = v * v * v, b1 = 3 * u * v * v, b2 = 3 * u * u * v, b3 = u * u * u;
    const w = whole || cubic ? 0 : Math.min(1, Math.max(0, firstYear ? firstYearWeight(age) : u));
    // scale x the columns' SEE at the age, added to the group's
    const add = (cols, d, scale, o) => {
      if (whole) { const c = cols[last]; for (let T = 0; T < nT; T++) Sg[o + T] += scale * c[T]; return; }
      const lo = cols[kp], hi = cols[kp + 1];
      if (cubic) { // the cubic of PCHIP, in Bernstein form as above
        for (let T = 0; T < nT; T++) Sg[o + T] += scale * (b0 * lo[T] + b1 * (lo[T] + h * d[kp * nT + T] / 3) + b2 * (hi[T] - h * d[(kp + 1) * nT + T] / 3) + b3 * hi[T]);
      } else for (let T = 0; T < nT; T++) Sg[o + T] += scale * (lo[T] + w * (hi[T] - lo[T]));
    };
    Sg.fill(0);
    dg.forEach(({ cols, parts }, g) => {
      if (!parts) { add(cols, slopes[g], 1, g * nT); return; }
      parts.forEach((x, k) => { const f = lerp(pa, x.mass, age) / lerp(pa, x.total, age); if (f) add(x.cols, partSlopes[g][k], f, g * nT); });
    });
  };
  let stepNow = -1;
  const useStep = (k) => {
    if (k === stepNow) return;
    stepNow = k;
    seeAt(a0 + stepStart(k));
    for (let g = 0; g < G; g++) {
      for (let j = 0; j < K; j++) {
        const f = F[j];
        let v = 0;
        for (let T = 0; T < nT; T++) if (f[T]) v += f[T] * Sg[g * nT + T];
        fwS[g * K + j] = v;
      }
    }
  };
  const fw = new Float64Array(G * K * M);
  const setShares = () => {
    fw.fill(0);
    for (let g = 0; g < G; g++) {
      for (let k = 0; k < K; k++) {
        const f = F[k];
        for (let j = 0; j < M; j++) {
          let v = 0;
          for (let T = 0; T < nT; T++) if (f[T]) v += f[T] * coef[(g * nT + T) * M + j];
          fw[(g * K + k) * M + j] = v;
        }
      }
    }
  };
  const sharesFrom = (P0, Is, Ie, out) => {
    out.set(P0);
    for (let g = 0; g < G; g++) {
      for (let j = 0; j < M; j++) {
        const dI = Ie[n + g * M + j] - Is[n + g * M + j];
        if (dI === 0) continue;
        for (let k = 0; k < K; k++) out[g * K + k] += DAY * fw[(g * K + k) * M + j] * dI;
      }
    }
    return out;
  };
  // How fast the shares grow at a time: each functional's weights applied to
  // the group's SEE there, times the group's activity, per day.
  const ratesAt = (t, yt, out) => {
    if (stepped) {
      useStep(stepOf(t));
      for (let g = 0; g < G; g++) {
        let q = 0;
        for (const c of dg[g].comps) q += yt[c];
        for (let k = 0; k < K; k++) out[g * K + k] = DAY * fwS[g * K + k] * q;
      }
      return out;
    }
    basis(a0 + t);
    for (let g = 0; g < G; g++) {
      let q = 0;
      for (const c of dg[g].comps) q += yt[c];
      for (let k = 0; k < K; k++) {
        let v = 0;
        for (let j = 0; j < M; j++) v += fw[(g * K + k) * M + j] * B[j];
        out[g * K + k] = DAY * v * q;
      }
    }
    return out;
  };
  // The number of transformations in each reported group: the integrals of
  // its dose groups added up (the basis functions add up to one).
  const countsOf = (y, out) => {
    out.fill(0);
    dg.forEach((g, gi) => {
      if (g.u < 0) return;
      for (let j = 0; j < M; j++) out[g.u] += y[n + gi * M + j];
    });
    return out;
  };

  /* --- the matrix at a time ------------------------------------------------ */
  const vals = new Float64Array(nzA); // triplet order
  const cscVals = new Float64Array(pattern.nnz);
  let cachedT = NaN;
  // In steps: the age whose rates a stretch holds, or NaN where they follow age half a step late.
  let heldAge = NaN;
  const build = (t) => {
    if (t === cachedT) return;
    cachedT = t;
    vals.fill(0);
    const age = a0 + t;
    const rateAge = heldNow === heldNow ? heldNow : !stepped ? age : heldAge === heldAge ? heldAge : Math.max(a0, age - lagAt(t));
    for (let c = 0; c < n; c++) vals[c] = -lambda[sys.comps[c].member]; // diagonal slots come first
    for (let k = 0; k < tr.length; k++) {
      const r = rateAt(tr[k], rateAge);
      if (!r) continue;
      vals[trSlots[k].diag] -= r;
      if (trSlots[k].off >= 0) vals[trSlots[k].off] += r;
    }
    for (let k = 0; k < decays.length; k++) vals[dcSlots[k]] += decays[k].k;
    for (let p = 0; p < nzA; p++) cscVals[pos[p]] = vals[p];
    basis(age);
    for (let j = 0; j < M; j++) {
      const v = B[j], list = basisAt[j];
      for (let k = 0; k < list.length; k++) cscVals[list[k]] = v;
    }
  };

  const f = (t, y, out) => {
    build(t);
    out.fill(0);
    // y' = M y, column by column.
    const { colPtr, rowIdx } = pattern;
    for (let j = 0; j < N; j++) {
      const yj = y[j];
      if (yj === 0) continue;
      for (let q = colPtr[j]; q < colPtr[j + 1]; q++) out[rowIdx[q]] += cscVals[q] * yj;
    }
    return out;
  };
  const jacobian = { pattern, evaluate: (t) => { build(t); return cscVals; } };

  /* --- integrate stretch by stretch ---------------------------------------- */
  const kinks = new Set([0, tEnd]);
  const addKink = (age) => { const t = age - a0; if (t > 0 && t < tEnd) kinks.add(t); };
  let tHeld = 0; // in steps: until here the rates are held step by step
  if (stepped) {
    // Rates that still change after the intake: held over each step at first,
    // then their straight lines of age half a step late (kinks half a step
    // after the tables' ages).
    if (tr.some((x) => x.ages && x.ages[x.ages.length - 1] > a0)) {
      const held = Math.max(STEPS_HELD, stepCeil(FIRST_YEAR - a0));
      tHeld = stepStart(held);
      for (let k = 1; k <= held; k++) if (stepStart(k) < tEnd) kinks.add(stepStart(k));
      for (const x of tr) if (x.ages) for (const a of x.ages) { const t = a - a0 + lagAt(a - a0); if (t > tHeld && t < tEnd) kinks.add(t); }
    }
    // SEE changes from step to step until one starts at the last phantom's age.
    if (last > 0 && a0 < pa[last]) kLast = stepCeil(pa[last] - a0);
  } else {
    for (const x of tr) if (x.ages) x.ages.forEach(addKink);
    if (holdStarts) for (const t of holdStarts) if (t > 0 && t < tEnd) kinks.add(t);
    pa.forEach(addKink);
  }
  const breaks = [...kinks].sort((p, q) => p - q);
  const outputs = (opt.outputs || []).filter((t) => t > 0 && t < tEnd).sort((p, q) => p - q);

  const y = new Float64Array(N);
  for (const [c, v] of sys.init) y[c] += v;
  const abstol = new Float64Array(N);
  abstol.fill(opt.atolQ ?? 1e-14, 0, n);
  abstol.fill(opt.atolI ?? 1e-14, n, N);
  const H = new Float64Array(nT), Hpart = new Float64Array(nT), U = new Float64Array(nU);
  const P = new Float64Array(G * K), Ppart = new Float64Array(G * K);
  // The series in the shape it always had: activities, doses, transformations / 86400;
  // and the functionals' shares and their rates, when asked for.
  const point = (t, yt, Ht, Pt) => {
    const v = new Float64Array(n + nT + nU);
    v.set(yt.subarray(0, n));
    v.set(Ht, n);
    countsOf(yt, U);
    v.set(U, n + nT);
    return K ? { t, y: v, parts: Float64Array.from(Pt), rates: new Float64Array(G * K) } : { t, y: v };
  };
  const series = [point(0, y, H, P)];
  const stats = { steps: 0, segments: 0, failed: 0, equations: N, nonzeros: pattern.nnz };
  // In steps: what a part of one step adds to the doses and the shares.
  const gain = (ya, yb) => {
    for (let g = 0; g < G; g++) {
      const dU = yb[n + g] - ya[n + g];
      if (dU === 0) continue;
      const w = DAY * dU, o = g * nT;
      for (let T = 0; T < nT; T++) H[T] += w * Sg[o + T];
      for (let k = 0; k < K; k++) P[g * K + k] += w * fwS[g * K + k];
    }
  };
  for (let s = 0; s + 1 < breaks.length; s++) {
    const t0 = breaks[s], t1 = breaks[s + 1];
    if (stepped) {
      heldAge = t0 < tHeld ? a0 + stepStart(stepIdx(t0)) : NaN;
      if (K && s === 0) ratesAt(0, y, series[0].rates);
      cachedT = NaN;
      // The times of the stretch: the outputs asked for and, while SEE still
      // changes, the start of each step; its end is a point of the series as
      // every stretch's is.
      const times = [t0], shown = [false];
      let io = 0, k = stepIdx(t0) + 1;
      while (io < outputs.length && outputs[io] <= t0) io++;
      for (;;) {
        const tb = k <= kLast ? stepStart(k) : Infinity, to = io < outputs.length ? outputs[io] : Infinity;
        const t = Math.min(tb, to);
        if (!(t < t1)) break;
        if (t > times[times.length - 1]) { times.push(t); shown.push(to === t); } else if (to === t) shown[shown.length - 1] = shown.length > 1;
        if (tb === t) k++;
        if (to === t) io++;
      }
      times.push(t1); shown.push(true);
      let prev = Float64Array.from(y);
      const res = ndf(f, times, y, {
        rtol: opt.rtol ?? 1e-6, abstol, jacobian, maxOrder: 5,
        hmax: Math.max(t1 - t0, 1e-9), maxSteps: 2e5, denseBelow: 0,
      });
      for (let i = 1; i < res.t.length; i++) {
        useStep(stepOf(res.t[i - 1]));
        gain(prev, res.y[i]);
        prev = res.y[i];
        if (!shown[i]) continue;
        const p = point(res.t[i], res.y[i], H, P);
        if (K) ratesAt(res.t[i], res.y[i], p.rates);
        series.push(p);
      }
      y.set(prev);
      stats.steps += res.stats?.nsteps ?? 0;
      stats.failed += res.stats?.nfailed ?? 0;
      stats.segments++;
      continue;
    }
    if (holdStarts) { heldNow = heldAgeAt(t0 + 1e-9 * (t1 - t0)); setStretch(heldNow); } else setStretch(a0 + (t0 + t1) / 2);
    if (K) setShares();
    if (K && s === 0) ratesAt(0, y, series[0].rates);
    cachedT = NaN; // the same time in a new stretch is another matrix
    const y0 = Float64Array.from(y);
    const span = [t0, ...outputs.filter((t) => t > t0 && t < t1), t1];
    const res = ndf(f, span, y, {
      rtol: opt.rtol ?? 1e-6, abstol, jacobian, maxOrder: 5,
      hmax: Math.max(t1 - t0, 1e-9), maxSteps: 2e5, denseBelow: 0,
    });
    for (let k = 1; k < res.t.length; k++) {
      const p = point(res.t[k], res.y[k], dosesFrom(H, y0, res.y[k], Hpart), K ? sharesFrom(P, y0, res.y[k], Ppart) : P);
      if (K) ratesAt(res.t[k], res.y[k], p.rates);
      series.push(p);
    }
    y.set(res.y[res.y.length - 1]);
    dosesFrom(H, y0, y, Hpart);
    H.set(Hpart);
    if (K) { sharesFrom(P, y0, y, Ppart); P.set(Ppart); }
    stats.steps += res.stats?.nsteps ?? 0;
    stats.failed += res.stats?.nfailed ?? 0;
    stats.segments++;
  }
  countsOf(y, U);
  return {
    H: Float64Array.from(H),                // Sv per Bq intake
    U: Array.from(U, (v) => v * DAY),       // transformations per Bq intake
    q: Float64Array.from(y.subarray(0, n)),
    series, stats,
    doseGroups: dg.map((g) => ({ member: sys.comps[g.comps[0]].member, region: sys.comps[g.comps[0]].region, kind: sys.comps[g.comps[0]].kind, comps: g.comps })),
    parts: K ? Float64Array.from(P) : null,
  };
}
