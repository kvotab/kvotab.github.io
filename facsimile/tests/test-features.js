#!/usr/bin/env node
/*
  The five things the model language gained to close the gap with FACSIMILE's
  own, checked against what FACSIMILE says they mean.

    1. A reaction may name its net rate, which then reads out beside the
       outputs (Technical Reference 1.6, the FXn parameters of the original
       canister model).
    2. deriv(X) reads a species' time derivative in <OUTPUTS>, which is what
       the original's five dummy variables were carrying.
    3. An event may be crossed downwards or either way, and may stop the run
       rather than only change a setting (Technical Reference 4.1).
    4. <TIMES> gives the times a run is to be reported at, interpolated
       between the solver's own steps, as WHEN/WHENEVER lists did.
    5. sin, cos, tan, artan, tanh, amod, sign and stepf (User Guide 9.3).

      node facsimile/tests/test-features.js

  Exit status is 0 when every check passes. Nothing here needs the network.
*/
'use strict';
const path = require('path');

const jsDir = path.join(__dirname, '..', 'js');
const sharedJs = path.join(__dirname, '..', '..', 'resources', 'js');  // facsimile-solver.js, the shared integrator's entry
const FacsimileModel = require(path.join(jsDir, 'facsimile-model.js'));
const FacsimileODE = require(path.join(sharedJs, 'facsimile-solver.js'));
const { FACSIMILE_DEFAULT_MODEL, FACSIMILE_PRESETS } = require(path.join(jsDir, 'facsimile-default.js'));

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const ok = got === want;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${got} (expected ${want})`}`);
  if (!ok) failures.push(label);
}
function near(label, got, want, tol) {
  const rel = want === 0 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want);
  checks++;
  const ok = rel <= tol;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: ${got} against ${want}, relative ${rel.toExponential(2)} > ${tol}`}`);
  if (!ok) failures.push(label);
}
function throws(label, fn, fragment) {
  checks++;
  let message = '';
  try { fn(); } catch (e) { message = e.message; }
  const ok = message.includes(fragment);
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `: got "${message || 'no error'}", wanted "${fragment}"`}`);
  if (!ok) failures.push(label);
}
const at = (model, obs, name) => obs[model.observeNames.indexOf(name)];

/* ======================================================================
   1 and 2. Named reaction rates, and deriv()
   ====================================================================== */
console.log('\n--- named rates and deriv() ---');
{
  // A + B -> C at kf, C -> A + B at kb, and a constant source of A.
  const model = FacsimileModel.compile(`
<SETTINGS>
KF = 3.0
KB = 0.5
SRC = 0.25
<SPECIES>
A B C
<INITIAL>
A = 2
B = 1.5
C = 0.75
<EQUATIONS>
Z = 0
<REACTIONS>
RMAIN%KF%KB : A + B = C
= A, rf = SRC, rate = RSRC
<OUTPUTS>
DA = deriv(A)
DC = deriv(C)
SUM = RMAIN + RSRC
`);
  check('the rates are observables, in the order the reactions were written',
    model.rateNames.join(','), 'RMAIN,RSRC');
  const y = model.initialState(0);
  const obs = model.observe(0, y);
  const f = new Float64Array(model.nspecies);
  model.rhs(0, y, f);
  const [A, B, C] = [y[0], y[1], y[2]];
  near('a named reversible rate is kf[A][B] - kb[C]', at(model, obs, 'RMAIN'), 3 * A * B - 0.5 * C, 1e-12);
  near('a named absolute rate is the expression itself', at(model, obs, 'RSRC'), 0.25, 1e-12);
  near('deriv(A) is the derivative the solver integrates', at(model, obs, 'DA'), f[0], 1e-12);
  near('deriv(C) too', at(model, obs, 'DC'), f[2], 1e-12);
  near('and deriv(A) is the sum of the fluxes that reach A',
    at(model, obs, 'DA'), 0.25 - (3 * A * B - 0.5 * C), 1e-12);
  near('a rate may be used in an output', at(model, obs, 'SUM'),
    at(model, obs, 'RMAIN') + at(model, obs, 'RSRC'), 1e-12);

  // The rates and the derivatives must still be right away from t = 0, and
  // the analytic Jacobian must not have been disturbed by emitting them.
  const res = FacsimileODE.runModel(model, { solver: 'ndf', tend: 5, rtol: 1e-10, atol: 1e-16 });
  const k = res.t.length - 1;
  const o2 = model.observe(res.t[k], res.y[k]);
  model.rhs(res.t[k], res.y[k], f);
  near('deriv() at the end of a run', at(model, o2, 'DA'), f[0], 1e-12);
  check('the Jacobian still matches finite differences',
    model.verifyJacobian(2.5, res.y[k]).discrepancies.length, 0);
}
{
  // Two reactions may not share a name, and a name may not be taken twice.
  throws('two reactions with one name are refused',
    () => FacsimileModel.compile(`
<SPECIES>
A B
<EQUATIONS>
Z = 0
<REACTIONS>
R%1.0 : A = B
R%2.0 : B = A
`), 'Two reactions are both called "R"');
  throws('a rate may not take a name already in use',
    () => FacsimileModel.compile(`
<CONSTANTS>
R = 1
<SPECIES>
A B
<EQUATIONS>
Z = 0
<REACTIONS>
R%1.0 : A = B
`), 'already the name of something else');
  throws('deriv() is refused outside <OUTPUTS>',
    () => FacsimileModel.compile(`
<SPECIES>
A B
<EQUATIONS>
Z = deriv(A)
<REACTIONS>
%1.0 : A = B
`), 'deriv');
}

/* ======================================================================
   3. Event direction and the stop action
   ====================================================================== */
console.log('\n--- event direction and stopping ---');
{
  // A decays at 0.5/s from 1, so it falls through 0.5 at ln 2 / 0.5.
  const half = Math.log(2) / 0.5;
  const build = (clause) => FacsimileModel.compile(`
<SETTINGS>
K = 0.5
ON = 1
<SPECIES>
A B
<INITIAL>
A = 1
<EQUATIONS>
Z = 0
<REACTIONS>
A = B, kf = K*ON
<EVENTS>
${clause}
<OUTPUTS>
AA = A
`);
  const run = (m) => FacsimileODE.runModel(m, { solver: 'ndf', tend: 10, rtol: 1e-10, atol: 1e-16 });

  let res = run(build('A - 0.5, down, stop'));
  near('a downward event fires where the crossing is', res.events[0].t, half, 1e-7);
  near('and the run ends there', res.t[res.t.length - 1], half, 1e-7);
  check('the log says the event stopped it', res.events[0].stop);
  check('and so do the statistics', !!res.stats.stoppedBy);

  res = run(build('A - 0.5, stop'));
  check('an event with no direction is upward only, so a fall does not fire it', res.events.length, 0);
  near('and the run goes to the end', res.t[res.t.length - 1], 10, 1e-12);

  res = run(build('A - 0.5, both, stop'));
  near('"both" fires on the fall', res.events[0].t, half, 1e-7);

  res = run(build('A - 0.5, down, ON = 0'));
  check('an event may still only assign, and the run carries on', res.events.length, 1);
  check('the assignment is reported', res.events[0].changed.join(''), 'ON = 0');
  near('and the decay stops where it fired', res.y[res.y.length - 1][0], 0.5, 1e-6);
  check('a pure assignment does not stop the run', res.stats.stoppedBy, null);

  throws('an event that does nothing is refused',
    () => build('A - 0.5, down'), 'must do something');
  throws('two directions are refused', () => build('A - 0.5, up, down, stop'), 'only give one direction');
}

/* ======================================================================
   4. The output grid
   ====================================================================== */
console.log('\n--- output times ---');
{
  const model = FacsimileModel.compile(`
<SETTINGS>
K = 0.5
<SPECIES>
A B
<INITIAL>
A = 1
<EQUATIONS>
Z = 0
<REACTIONS>
A = B, kf = K
<TIMES>
0 .. 10 lin 11
<OUTPUTS>
AA = A
`);
  check('the times are on the model, in seconds', Array.from(model.outputTimes).join(','),
    '0,1,2,3,4,5,6,7,8,9,10');
  const res = FacsimileODE.runModel(model, { solver: 'ndf', tend: 10, rtol: 1e-10, atol: 1e-16 });
  check('every asked-for time is reported', res.grid.t.length, 11);
  let worst = 0;
  for (let i = 0; i < res.grid.t.length; i++) {
    const exact = Math.exp(-0.5 * res.grid.t[i]);
    worst = Math.max(worst, Math.abs(res.grid.y[i][0] - exact) / exact);
  }
  console.log(`      worst relative error on the grid: ${worst.toExponential(2)}`);
  // Without `ownRows` the driver draws the cubic through both ends and both
  // derivatives, which serves on a decay like this. What the page asks for
  // instead, and why, is under "the rows between the steps" below.
  check('the interpolated values are accurate to 1e-7', worst < 1e-7);

  // Every solver on the menu is served by the same code, so one other is
  // enough to show that it does not depend on the built-in one: the NDF with
  // its BDF formulas switch on.
  const bdf = FacsimileODE.runModel(model, { solver: 'ndf', bdf: true, tend: 10, rtol: 1e-10, atol: 1e-16 });
  check('a second solver gets the same grid', bdf.grid.t.length, 11);
  near('and agrees on it', bdf.grid.y[5][0], res.grid.y[5][0], 1e-7);
  check('the BDF formulas switch runs the BDF, and says so', bdf.stats.solver, 'BDF');
  check('without it the NDF runs', res.stats.solver, 'NDF');
  // QNDF has the same switch, which makes it QBDF; the ported solvers are
  // handed it the same way.
  const OdeJuliaPage = require(path.join(jsDir, 'facsimile-ode-julia.js'));
  const qbdf = FacsimileODE.runModel(model, {
    solver: OdeJuliaPage.solver('julia_qndf'), bdf: true, tend: 10, rtol: 1e-10, atol: 1e-16,
  });
  check('QNDF with the BDF formulas switch runs as QBDF', qbdf.stats.solver, 'QBDF');
  near('and agrees on the grid', qbdf.grid.y[5][0], res.grid.y[5][0], 1e-6);
  const qndf = FacsimileODE.runModel(model, {
    solver: OdeJuliaPage.solver('julia_qndf'), tend: 10, rtol: 1e-10, atol: 1e-16,
  });
  check('and without it as QNDF', qndf.stats.solver, 'QNDF');
  check('QBDF is not on the menu of its own any more', OdeJuliaPage.is('julia_qbdf'), false);
  check('and the switch is offered on QNDF only among the ports',
    Object.keys(OdeJuliaPage.METHODS).filter((id) => /^julia_/.test(id) && OdeJuliaPage.options(id).includes('bdf')).join(), 'julia_qndf');
  // Auto hands its stiff part to the NDF, which reads it.
  check('and on Auto, through the NDF', OdeJuliaPage.options('auto').includes('bdf'), true);

  // Times past the end of the run are simply not reached.
  const short = FacsimileODE.runModel(model, { solver: 'ndf', tend: 4.5, rtol: 1e-8, atol: 1e-16 });
  check('a grid time after the end of the run is left out', short.grid.t.length, 5);

  const hours = FacsimileModel.compile(`
<SPECIES>
A B
<INITIAL>
A = 1
<EQUATIONS>
Z = 0
<REACTIONS>
A = B, kf = 1.0
<TIMES h>
1 2
0.5 + 0.5 * 2
1 .. 100 log 3
`);
  check('the unit in the header is applied, and the times are sorted and unique',
    Array.from(hours.outputTimes, (v) => v / 3600).join(','), '0.5,1,1.5,2,10,100');
  throws('a malformed <TIMES> line says so', () => FacsimileModel.compile(`
<SPECIES>
A
<EQUATIONS>
Z = 0
<REACTIONS>
%1.0 : A =
<TIMES>
1 .. 10 log
`), '<TIMES> line');
  throws('an unknown time unit says so', () => FacsimileModel.compile(`
<SPECIES>
A
<EQUATIONS>
Z = 0
<REACTIONS>
%1.0 : A =
<TIMES furlongs>
1
`), 'the unit must be one of');
}

/* ======================================================================
   5. The functions FACSIMILE has and this did not
   ====================================================================== */
console.log('\n--- new functions ---');
{
  const x = 0.7;
  const model = FacsimileModel.compile(`
<CONSTANTS>
X = ${x}
<SPECIES>
A B
<INITIAL>
A = 0.7
<EQUATIONS>
Z = 0
<REACTIONS>
A = B, kf = 1.0
<OUTPUTS>
FSIN = sin(X)
FCOS = cos(X)
FTAN = tan(X)
FATAN = atan(X)
FARTAN = artan(X)
FTANH = tanh(X)
FSIGN = sign(0 - X)
FSTEPF = stepf(0)
FSTEP = step(0)
FAMOD = amod(9.9, 8.0)
`);
  const obs = model.observe(0, model.initialState(0));
  near('sin', at(model, obs, 'FSIN'), Math.sin(x), 1e-15);
  near('cos', at(model, obs, 'FCOS'), Math.cos(x), 1e-15);
  near('tan', at(model, obs, 'FTAN'), Math.tan(x), 1e-15);
  near('atan', at(model, obs, 'FATAN'), Math.atan(x), 1e-15);
  near('artan is FACSIMILE’s spelling of the same thing',
    at(model, obs, 'FARTAN'), Math.atan(x), 1e-15);
  near('tanh', at(model, obs, 'FTANH'), Math.tanh(x), 1e-15);
  check('sign', at(model, obs, 'FSIGN'), -1);
  // The one place the two differ: FACSIMILE's STEPF is 1 at zero, and the
  // step() this page already had is 0 there.
  check('stepf(0) is 1, as FACSIMILE has it', at(model, obs, 'FSTEPF'), 1);
  check('step(0) is still 0', at(model, obs, 'FSTEP'), 0);
  near('amod(9.9, 8) is 1.9', at(model, obs, 'FAMOD'), 1.9, 1e-12);

  // Used in a rate law, each has to carry its own derivative into the
  // Jacobian; finite differences are the judge.
  const rates = FacsimileModel.compile(`
<CONSTANTS>
W = 1.3
<SPECIES>
A B C
<INITIAL>
A = 0.8
B = 0.3
C = 0.2
<EQUATIONS>
Z = 0
<REACTIONS>
A = B, kf = 1 + sin(A) + cos(B) + tanh(A*B)
B = C, kf = 2 + atan(A + B) + tan(0.3*C)
C = A, kf = 0.5 + amod(A + 3*B, W) + abs(sin(C))
`);
  const y = rates.initialState(0);
  const v0 = rates.verifyJacobian(0, y);
  const v1 = rates.verifyJacobian(1.5, Float64Array.from([0.41, 0.52, 0.63]));
  console.log(`      Jacobian entries checked: ${v0.checked} at t = 0, ${v1.checked} at t = 1.5`);
  check('the new functions differentiate correctly at t = 0', v0.discrepancies.length, 0);
  check('and away from it', v1.discrepancies.length, 0);
  check('nothing appears outside the pattern', !v0.outsidePattern && !v1.outsidePattern);
}

/* ======================================================================
   The canister model: the features in the model the page ships
   ====================================================================== */
console.log('\n--- the built-in canister model ---');
{
  const preset = FACSIMILE_PRESETS.find((p) => p.id === '13g');
  const model = FacsimileModel.compile(FACSIMILE_DEFAULT_MODEL, { settings: preset.settings });
  check('the corrosion and water-release rates are named',
    model.rateNames.join(','), 'RH2OIN,ROXID,ROXIDW,RANOX');
  check('it asks for output times', model.outputTimes.length > 0);

  const res = FacsimileODE.runModel(model, {
    solver: 'ndf', tend: 2 * 365.25 * 86400, rtol: 1e-6, atol: 1e-30, nonNegative: true,
  });
  check('the grid is filled as the run goes', res.grid.t.length > 100);
  check('and never runs past the end of the run',
    res.grid.t[res.grid.t.length - 1] <= res.t[res.t.length - 1] + 1e-6);

  // The two corrosion outputs are now multiples of the reactions' own rates
  // rather than a second copy of the rate laws. They must still be what the
  // Python port and the FACSIMILE model reported.
  const obs = model.observe(res.t[res.t.length - 1], res.y[res.y.length - 1]);
  near('dDUMO2 is three times the oxic corrosion rate',
    at(model, obs, 'dDUMO2'), 3 * at(model, obs, 'ROXID'), 1e-14);
  near('dDUMH2 is four times the anoxic one',
    at(model, obs, 'dDUMH2'), 4 * at(model, obs, 'RANOX'), 1e-14);
  const c1 = at(model, obs, 'c1'), c2 = at(model, obs, 'c2');
  const f1 = at(model, obs, 'f1'), f2 = at(model, obs, 'f2');
  near('and both still equal the rate laws they replaced',
    at(model, obs, 'dDUMO2'), c1 * 3 / 4 * f1 * f2, 1e-12);
  near('(the anoxic one too)', at(model, obs, 'dDUMH2'), c2 * 4 / 3 * (1 - f1) * f2, 1e-12);

  // GHNO3 is the original's apparent G-value, which needed five dummy
  // species there and one line of deriv() here.
  const f = new Float64Array(model.nspecies);
  model.rhs(res.t[res.t.length - 1], res.y[res.y.length - 1], f);
  const idx = (nm) => model.species.indexOf(nm);
  const want = (f[idx('HNO3')] + f[idx('HNO2')] + f[idx('NO2')] + f[idx('NO3')] + f[idx('NO')])
    / at(model, obs, 'DOSER');
  near('GHNO3 is the five derivatives over the dose rate', at(model, obs, 'GHNO3'), want, 1e-12);

  // A sanity check on the sign as well as the arithmetic: early in the run the
  // radiolysis is fixing nitrogen and the apparent G-value is positive; by two
  // years the oxygen is gone, the nitric acid is being destroyed again, and it
  // has turned round. That is the quantity the original reported.
  const early = model.observe(res.t[20], res.y[20]);
  console.log(`      GHNO3 at t = ${(res.t[20] / 3600).toExponential(2)} h: ${
    at(model, early, 'GHNO3').toExponential(3)} per 100 eV;`
    + ` at two years: ${at(model, obs, 'GHNO3').toExponential(3)}`);
  check('GHNO3 is positive while nitrogen is being fixed', at(model, early, 'GHNO3') > 0);
}

/* ======================================================================
   The scenarios whose humidity comes to rest at its limit: settled at the
   tolerance they come with
   ====================================================================== */
console.log('\n--- the scenarios that come with a relative tolerance of 1e-8 ---');
{
  // The water left after 500 years, in grams, as runs at 1e-9 have it. A
  // change in the sixteenth digit makes another run of this model, and at 1e-8
  // one run in a hundred of 10a and of 13g-fac still ends some per cent off.
  // Where one of these fails after a change of round-off (another Node,
  // another order of the sums), run the case with rtol nudged in its tenth
  // digit before looking for a fault.
  const settled = { '10a': 68.6930, '13f': 79.1226, '13g': 65.9355, '13g-fac': 65.9355 };
  const tight = FACSIMILE_PRESETS.filter((p) => p.solver.rtol <= 1e-8);
  check('they are 10a, 13f, 13g and 13g-fac', tight.map((p) => p.id).join(' '), Object.keys(settled).join(' '));
  for (const preset of tight) {
    const model = FacsimileModel.compile(FACSIMILE_DEFAULT_MODEL, { settings: preset.settings });
    const res = FacsimileODE.runModel(model, {
      solver: 'ndf', tend: preset.settings.TEND * 365.25 * 86400, rtol: preset.solver.rtol, atol: 1e-30,
      nonNegative: true, belowTolRun: 5,
    });
    const obs = model.observe(res.t[res.t.length - 1], res.y[res.y.length - 1]);
    near(`${preset.id} leaves the water that a tighter run leaves`, at(model, obs, 'H2OTOTAL'), settled[preset.id], 2e-3);
    near('  at the humidity under which nothing corrodes', at(model, obs, 'H2ORH'), preset.settings.RHLIM, 1e-6);
  }
}

/* ======================================================================
   6. Algebraic variables: the model is a differential-algebraic system
   ====================================================================== */
console.log('\n--- algebraic variables ---');
{
  // The circle of the FACSIMILE User Guide 18.1.2: y1' = y2, y1^2 + y2^2 = 1,
  // started at its own documented y2 = -0.9 where the constraint wants
  // -sqrt(3)/2. Exact: y1 = sin(pi/6 - t), y2 = -cos(pi/6 - t).
  const circle = FacsimileModel.compile(`
<SPECIES>
Y1
<ALGEBRAIC>
Y2 : Y1*Y1 + Y2*Y2 - 1
<INITIAL>
Y1 = 0.5
Y2 = -0.9
<EQUATIONS>
Z = 0
<REACTIONS>
= Y1, rf = Y2
`, { clampNegative: false });
  check('the algebraic variable is a state variable', circle.species.join(','), 'Y1,Y2');
  check('and the mass matrix says which is which', Array.from(circle.mass).join(','), '1,0');
  check('it is not reported as an unreacting species', circle.warnings.length, 0);

  const c = Math.PI / 6;
  const res = FacsimileODE.runModel(circle, { solver: 'ndf', tend: 1.5, rtol: 1e-10, atol: 1e-12 });
  const start = res.stats.consistentStart;
  check('the start is put on its constraint before the run', start.solved);
  near('and the constraint is then satisfied', start.residual, 0, 1e-12);
  near('having moved the variable from -0.9 to -sqrt(3)/2',
    res.y[0][1], -Math.sqrt(3) / 2, 1e-12);

  let worst = 0, worstG = 0;
  for (let k = 0; k < res.t.length; k++) {
    const t = res.t[k];
    worst = Math.max(worst, Math.abs(res.y[k][0] - Math.sin(c - t)), Math.abs(res.y[k][1] + Math.cos(c - t)));
    worstG = Math.max(worstG, Math.abs(res.y[k][0] ** 2 + res.y[k][1] ** 2 - 1));
  }
  console.log(`      ${res.stats.nsteps} steps; worst error ${worst.toExponential(2)}, `
    + `worst constraint residual ${worstG.toExponential(2)}`);
  check('the solution follows the exact one', worst < 1e-8);
  check('and stays on the constraint throughout', worstG < 1e-9);

  // Robertson's problem in its usual index-1 form. The values at the end are
  // the ones every DAE code is checked against.
  const rob = FacsimileModel.compile(`
<SPECIES>
Y1 Y2
<ALGEBRAIC>
Y3 : Y1 + Y2 + Y3 - 1
<INITIAL>
Y1 = 1
<EQUATIONS>
Z = 0
<REACTIONS>
Y1 = Y2, kf = 0.04
Y2 + Y3 = Y1 + Y3, kf = 1.0E4
Y2 = , rf = 3.0E7*Y2*Y2
<TIMES>
40 4000000000 40000000000
`, { clampNegative: false });
  check('a reaction may use an algebraic variable as a catalyst', rob.nalgebraic, 1);
  const rr = FacsimileODE.runModel(rob, { solver: 'ndf', tend: 4e10, rtol: 1e-8, atol: 1e-12 });
  const at40 = rr.grid.y[0], atEnd = rr.grid.y[rr.grid.y.length - 1];
  console.log(`      Robertson in ${rr.stats.nsteps} steps; at t = 40 y = `
    + Array.from(at40, (v) => v.toExponential(6)).join(', '));
  near('Robertson y1 at t = 40', at40[0], 0.71582706, 1e-6);
  near('Robertson y2 at t = 40', at40[1], 9.1855491e-6, 1e-5);
  near('Robertson y3 at t = 40', at40[2], 0.28416375, 1e-6);
  near('Robertson y1 at t = 4e10', atEnd[0], 5.2083e-8, 1e-3);
  // y3 is 1 - y1 - y2 exactly, so it is 1 less about 5.2e-8 rather than 1.
  near('Robertson y3 at t = 4e10', atEnd[2], 1 - atEnd[0] - atEnd[1], 1e-15);
  near('and that is 1 to seven figures', atEnd[2], 0.99999995, 1e-7);
  let gg = 0;
  for (const y of rr.grid.y) gg = Math.max(gg, Math.abs(y[0] + y[1] + y[2] - 1));
  // The output grid interpolates between accepted steps, and a point between
  // two states that each satisfy the constraint does not satisfy it; every
  // grid point is put back on it, so this is exact rather than merely small.
  check('the reported grid satisfies the constraint exactly', gg, 0);

  throws('a ported solver is refused rather than given a mass matrix it ignores',
    () => FacsimileODE.runModel(rob, { solver: () => {}, tend: 1 }), 'differential-algebraic');
  throws('a reaction may not change an algebraic variable',
    () => FacsimileModel.compile(`
<SPECIES>
A
<ALGEBRAIC>
C : C - 2*A
<EQUATIONS>
Z = 0
<REACTIONS>
A = C, kf = 1.0
`), 'has no rate of change');
  throws('and it may not also be declared a species',
    () => FacsimileModel.compile(`
<SPECIES>
A C
<ALGEBRAIC>
C : C - 2*A
<EQUATIONS>
Z = 0
<REACTIONS>
A = , kf = 1.0
`), 'cannot be both');
  throws('a constraint that does not determine its variable says so',
    () => FacsimileODE.runModel(FacsimileModel.compile(`
<SPECIES>
A
<ALGEBRAIC>
C : A - 1
<INITIAL>
A = 2
<EQUATIONS>
Z = 0
<REACTIONS>
A = , kf = 1.0
`), { solver: 'ndf', tend: 1, rtol: 1e-6, atol: 1e-9 }), 'could not be put on their constraints');

  // A model with nothing algebraic must be handed a mass matrix of ones and
  // integrated by the same arithmetic as before.
  const plain = FacsimileModel.compile(`
<SPECIES>
A B
<INITIAL>
A = 1
<EQUATIONS>
Z = 0
<REACTIONS>
A = B, kf = 0.5
`);
  check('a model with no constraints has an identity mass matrix',
    Array.from(plain.mass).every((v) => v === 1) && plain.nalgebraic === 0);
}

/* ======================================================================
   7. WHEN and WHENEVER: value lists, and firing once
   ====================================================================== */
console.log('\n--- event value lists, and once ---');
{
  const build = (clause) => FacsimileModel.compile(`
<SETTINGS>
N = 0
<SPECIES>
A B
<INITIAL>
A = 1
<EQUATIONS>
S = sin(t)
Z = 0
<REACTIONS>
A = B, kf = 0.0
<EVENTS>
${clause}
<OUTPUTS>
AA = A
`);
  const run = (m, o) => FacsimileODE.runModel(m, { solver: 'ndf', tend: 20, rtol: 1e-10, atol: 1e-14, ...o });

  const list = build('t = 1 2 3 4 5, N = N + 1');
  check('a value list becomes one event per value', list.nevents, 5);
  check('and each says which value it is',
    list.events.map((e) => e.shown).join(','), 't = 1,t = 2,t = 3,t = 4,t = 5');
  let r = run(list);
  check('all five fire', r.events.length, 5);
  near('at the values themselves', r.events[3].t, 4, 1e-9);

  check('the increment form of <TIMES> works here too',
    build('t = 0 + 2 * 4, N = N + 1').nevents, 5);

  // sin(t) crosses 0.5 upward at 0.5236 and every 2*pi after it.
  r = run(build('S - 0.5, N = N + 1'));
  check('an event fires at every crossing by default, as WHENEVER does', r.events.length, 4);
  r = run(build('S - 0.5, once, N = N + 1'));
  check('and once makes it fire one time only, as WHEN does', r.events.length, 1);
  near('at the first crossing', r.events[0].t, Math.asin(0.5), 1e-8);
  check('the log says it was a one-shot', r.events[0].once, true);

  r = run(build('S = 0.5 0.9, both, once, N = N + 1'));
  check('in a value list, once applies to each value separately', r.events.length, 2);

  // The ported solvers are handed each event's own direction and the mask of
  // the ones still switched on, as the NDF is. Before, they were handed
  // `direction: 1` and no mask: a downward event was looked for as an upward
  // one and never fired, and `once` fired again at every crossing. This model
  // has nothing moving, so without a cap their steps would grow to span a
  // rise and a fall together, which no sign test can see; the NDF's own cap
  // is a tenth of the run, and a step of at most 1 isolates every crossing.
  const OdeJuliaEvents = require(path.join(jsDir, 'facsimile-ode-julia.js'));
  for (const id of Object.keys(OdeJuliaEvents.METHODS)) {
    const solver = OdeJuliaEvents.solver(id);
    const tol = id === 'julia_trbdf2' ? 1e-4 : 1e-7;
    r = run(build('S - 0.5, once, N = N + 1'), { solver, hmax: 1 });
    check(`${id}: once fires one time only`, r.events.length, 1);
    near(`${id}: at the first crossing`, r.events[0] && r.events[0].t, Math.asin(0.5), tol);
    r = run(build('S - 0.5, down, N = N + 1'), { solver, hmax: 1 });
    // sin(t) falls through 0.5 at 5*pi/6 and every 2*pi after it.
    check(`${id}: a downward event fires on the falls only`, r.events.length, 3);
    near(`${id}: the first at 5 pi / 6`, r.events[0] && r.events[0].t, 5 * Math.PI / 6, tol);
  }

  // A crossing pair inside one step is invisible to a sign test. This is not
  // a defect of the search but of how often it is asked, and capping the
  // step is the remedy -- worth a check because it is silent when it bites.
  const fast = build('S = 0.9, both, N = N + 1');
  const loose = run(fast);
  const capped = run(fast, { hmax: 0.5 });
  console.log(`      crossings of sin(t) = 0.9 found: ${loose.events.length} uncapped, `
    + `${capped.events.length} with hmax 0.5`);
  check('capping the step finds every crossing of a fast trigger', capped.events.length, 7);
  near('and puts the second one where it belongs', capped.events[1].t, Math.PI - Math.asin(0.9), 1e-6);
}

/* ======================================================================
   8. The worked example that ships with the page
   ====================================================================== */
console.log('\n--- the Langmuir example ---');
{
  const fs = require('fs');
  const file = path.join(__dirname, '..', 'data', 'facsimile-langmuir.fac');
  const model = FacsimileModel.compile(fs.readFileSync(file, 'utf8'));
  check('it has one algebraic variable', model.nalgebraic, 1);
  check('and four events, three of them a value list', model.nevents, 4);
  const res = FacsimileODE.runModel(model, { solver: 'ndf', tend: 20, rtol: 1e-9, atol: 1e-12 });

  const K = 3, QMAX = 2, KLOSS = 0.25;
  const start = res.stats.consistentStart;
  check('the guessed coverage is moved onto the isotherm', start.solved && start.moved > 0.5);
  near('to the value the isotherm gives', res.y[0][1], QMAX * K * 1 / (1 + K * 1), 1e-12);

  // C = exp(-k t) exactly, and Q follows from it, at every reported time.
  let worstC = 0, worstQ = 0;
  for (let i = 0; i < res.grid.t.length; i++) {
    const t = res.grid.t[i], C = res.grid.y[i][0], Q = res.grid.y[i][1];
    const exactC = Math.exp(-KLOSS * t);
    worstC = Math.max(worstC, Math.abs(C - exactC) / exactC);
    worstQ = Math.max(worstQ, Math.abs(Q - QMAX * K * C / (1 + K * C)));
  }
  console.log(`      ${res.stats.nsteps} steps; worst error in C ${worstC.toExponential(2)}, `
    + `worst departure from the isotherm ${worstQ.toExponential(2)}`);
  // Loose against rtol because the run is restarted at each of the four
  // events, and each restart drops the order back to one.
  check('the gas follows exp(-kt)', worstC < 1e-7);
  check('and the coverage is on its isotherm at every reported time', worstQ, 0);

  const ln = (x) => Math.log(x) / KLOSS;
  check('all four events fire', res.events.length, 4);
  near('at C = 0.5', res.events[0].t, ln(2), 1e-7);
  near('at C = 0.25', res.events[1].t, ln(4), 1e-7);
  near('at C = 0.1', res.events[2].t, ln(10), 1e-7);
  near('and the run stops at C = 0.05', res.events[3].t, ln(20), 1e-7);
  check('which is what ended it', !!res.stats.stoppedBy);
  near('and where the last point is', res.t[res.t.length - 1], ln(20), 1e-7);
}

/* ======================================================================
   9. Many events, an event that comes to rest, and the far side of a
      crossing
   ====================================================================== */
console.log('\n--- many events, and events at rest ---');
{
  const OdeJuliaMany = require(path.join(jsDir, 'facsimile-ode-julia.js'));
  const solvers = [['ndf', 'ndf'], ['ros23', 'ros23'], ['dp45', 'dp45'],
    ...Object.keys(OdeJuliaMany.METHODS).map((id) => [id, OdeJuliaMany.solver(id)])];

  // sin(t) rises through 0.5 sixty-four times before t = 400. The driver used
  // to stop after fifty and hand the run back as though it were complete, at
  // t = 308.4, without a word.
  const sine = FacsimileModel.compile(`
<SETTINGS>
N = 0
<SPECIES>
A B
<INITIAL>
A = 1
<EQUATIONS>
S = sin(t)
Z = 0
<REACTIONS>
A = B, kf = 0.0
<EVENTS>
S - 0.5, N = N + 1
`);
  const sineRun = (o) => FacsimileODE.runModel(sine, { solver: 'ndf', tend: 400, rtol: 1e-8, atol: 1e-12, hmax: 1, ...o });
  let r = sineRun({});
  check('all 64 upward crossings of 0.5 before t = 400 fire', r.events.length, 64);
  check('and the run reaches its end', r.t[r.t.length - 1], 400);
  // Past the limit the run stops with an error that says so, and hands back
  // what it did.
  let err = null;
  try { sineRun({ maxEvents: 20 }); } catch (e) { err = e; }
  check('a run that needs more events than it may apply stops with an error that names the limit',
    !!err && err.code === 'events' && err.message.includes('applied 20 events'));
  check('and hands back the twenty it applied', err && err.partial ? err.partial.events.length : -1, 20);
  check('the limit is ten thousand unless given', FacsimileODE.MAX_EVENTS, 10000);

  // TOT counts a feed that an event switches off when TOT reaches 3.7, and
  // after it TOT and the event's expression are at rest. FBDF moved them by
  // rounding, 1e-10 back and forth, and the event fired again at every
  // upward pass: fifty times, and then the cap above ended the run at
  // t = 12.7 of 1e5. RadauIIA5 then ground to a halt at one short step: its
  // starting guess went below zero, where the rates, which read max(0, A),
  // are flat.
  const feed = `
<SETTINGS>
R = 1
LIMIT = 3.7
<SPECIES>
A B C D TOT
<INITIAL>
A = 0
<EQUATIONS>
Z = 0
<REACTIONS>
= A + TOT, rf = R
A = B, kf = 1.0e3
B = C, kf = 1.0e-2
A + B = D, kf = 10
C = , kf = 1.0e-4
<EVENTS>
TOT - LIMIT, R = 0
`;
  for (const [id, solver] of solvers) {
    // Stiff (k = 1e3 over a run of 1e5): an explicit method would need tens
    // of millions of steps, which is not what this is about.
    if (['dp45', 'julia_tsit5', 'julia_vern7'].includes(id)) continue;
    const m = FacsimileModel.compile(feed);
    let res = null;
    try {
      res = FacsimileODE.runModel(m, { solver, tend: 1e5, rtol: 1e-6, atol: 1e-12, nonNegative: true });
    } catch (e) {
      check(`${id}: the feed model runs to its end`, e.message, 'no error');
      continue;
    }
    check(`${id}: the feed is switched off once`, res.events.length, 1);
    check(`${id}: and the run reaches its end`, res.t[res.t.length - 1], 1e5);
    const g = new Float64Array(1);
    const after = [];
    for (let i = 0; i < res.t.length; i++) {
      if (res.t[i] < res.events[0].t) continue;
      m.eventValues(res.t[i], res.y[i], g);
      after.push(g[0]);
    }
    check(`${id}: the event's expression does not move after it`, after.every((v) => v === after[0]));
  }

  // A = exp(-0.3 t) falls through exp(-0.03) at t = 0.1. Rodas5P and KenCarp4
  // were handed back a state a hair short of the crossing, and found it again
  // 4e-16 after the restart: the event fired twice.
  const fall = FacsimileModel.compile(`
<SETTINGS>
N = 0
<SPECIES>
A B
<INITIAL>
A = 1
<EQUATIONS>
Z = 0
<REACTIONS>
A = B, kf = 0.3
<EVENTS>
A - 0.9704455335485082, down, N = N + 1
`);
  for (const [id, solver] of solvers) {
    r = FacsimileODE.runModel(fall, { solver, tend: 10, rtol: 1e-8, atol: 1e-12 });
    check(`${id}: a crossing fires once, however close to it the run restarts`, r.events.length, 1);
  }
}

/* ======================================================================
   11. Kompartment's solvers, and the clock worked out once an instant
   ====================================================================== */
console.log('\n--- Kompartment’s solvers, and the clock once an instant ---');
{
  const OJ = require(path.join(jsDir, 'facsimile-ode-julia.js'));
  const YEAR = 365.25 * 86400;
  const bits = (a, b) => a.length === b.length && Array.prototype.every.call(a, (v, i) => Object.is(v, b[i]));
  const preset = FACSIMILE_PRESETS.find((p) => p.id === '13g');

  // The clock pass is the same arithmetic in the same order, so the calls
  // give the same bits whether the pass is fresh or remembered: one model is
  // asked time by time (remembered within each instant), the other state by
  // state (worked out afresh on every call).
  const a = FacsimileModel.compile(FACSIMILE_DEFAULT_MODEL, { settings: preset.settings });
  const b = FacsimileModel.compile(FACSIMILE_DEFAULT_MODEL, { settings: preset.settings });
  const y0 = a.initialState(0);
  b.initialState(0);
  check('the canister model’s derivative has a clock pass', /The clock pass/.test(a.sources.rhs));
  check('and so has its Jacobian', /The clock pass/.test(a.sources.jac));
  const states = [y0, Float64Array.from(y0, (v, i) => (v > 0 ? v * 1.1 : 1e-12 * (1 + (i % 7))))];
  const times = [0, 3600, 3.156e7, 3.156e9];
  const fa = new Map(), fb = new Map(), ja = new Map(), jb = new Map();
  for (const t of times) {
    for (let s = 0; s < states.length; s++) {
      fa.set(`${t}/${s}`, a.rhs(t, states[s], new Float64Array(a.nspecies)));
      ja.set(`${t}/${s}`, a.jac(t, states[s], new Float64Array(a.nnz)));
    }
  }
  for (let s = 0; s < states.length; s++) {
    for (const t of times) {
      fb.set(`${t}/${s}`, b.rhs(t, states[s], new Float64Array(b.nspecies)));
      jb.set(`${t}/${s}`, b.jac(t, states[s], new Float64Array(b.nnz)));
    }
  }
  check('the derivative is the same to the last bit, however the calls fall',
    [...fa.keys()].every((k) => bits(fa.get(k), fb.get(k))));
  check('and so is the Jacobian', [...ja.keys()].every((k) => bits(ja.get(k), jb.get(k))));

  // A constant read by a clock-only term, changed by an event: the next call
  // has to see it, which is what the model's invalidation is for.
  const evText = `
<SETTINGS>
K = 0.5
<SPECIES>
A B
<INITIAL>
A = 1
<EQUATIONS>
KT = K*exp(-t/10)
<REACTIONS>
A = B, kf = KT
<EVENTS>
t - 3, K = 2
`;
  const ev = FacsimileModel.compile(evText);
  const yv = ev.initialState(0);
  const before = ev.rhs(5, yv, new Float64Array(2));
  ev.applyEvent(0, 5, Float64Array.from(yv));
  const after = ev.rhs(5, yv, new Float64Array(2));
  const fresh = FacsimileModel.compile(evText, { settings: { K: 2 } });
  fresh.initialState(0);
  const want = fresh.rhs(5, yv, new Float64Array(2));
  check('an event that changes a constant moves the clock pass with it', bits(after, want) && !bits(after, before));
  // And through a whole run: the event at t = 3 quadruples the rate.
  const evRun = FacsimileODE.runModel(FacsimileModel.compile(evText), { solver: 'ndf', tend: 6, rtol: 1e-10, atol: 1e-14 });
  const exactA = Math.exp(-0.5 * 10 * (1 - Math.exp(-0.3)) - 2 * 10 * (Math.exp(-0.3) - Math.exp(-0.6)));
  near('and the run after it follows the new constant', evRun.y[evRun.y.length - 1][0], exactA, 1e-7);

  // Where the clock-read tables turn: the canister's temperature profile,
  // read as interp(TPROF, t/YEAR_S).
  const corners = a.tableCorners(0, 500 * YEAR, 1000);
  const tprof = a.settings.find((x) => x.name === 'TPROF').value;
  const table = a.tables.find((x) => x.name === tprof);
  const expected = table.x.filter((x) => x * YEAR > 0 && x * YEAR < 500 * YEAR).length;
  check('the temperature profile’s corners are where its points are', corners.length, expected);
  check('in order', corners.every((t, i) => i === 0 || t > corners[i - 1]));
  near('the first at the profile’s first point inside the run', corners[0], table.x.find((x) => x > 0) * YEAR, 1e-12);
  check('none when there are more than allowed', a.tableCorners(0, 500 * YEAR, expected - 1), null);
  check('and backwards for a run backwards', a.tableCorners(500 * YEAR, 0, 1000)[0], corners[corners.length - 1]);
  // VPH2O is read through T, which is no straight line in t, and is left alone.
  check('a table read through anything else is not followed', a.tableCorners(0, 1e-3 * YEAR, 1000).length, 0);

  // Auto: explicit until the run turns stiff, then the NDF.
  const run13 = (solver, o = {}) => FacsimileODE.runModel(
    FacsimileModel.compile(FACSIMILE_DEFAULT_MODEL, { settings: preset.settings }),
    { solver, tend: preset.settings.TEND * YEAR, rtol: 1e-5, atol: 1e-30, nonNegative: true, belowTolRun: 5, maxSteps: 2e6, ...o });
  const auto13 = run13(OJ.solver('auto'));
  check('Auto hands the canister model to the NDF', auto13.stats.stepsBy && auto13.stats.stepsBy.NDF > 1000);
  check('after a few explicit steps', (auto13.stats.stepsBy.Tsit5 ?? auto13.stats.stepsBy.Vern7 ?? -1) >= 0
    && (auto13.stats.stepsBy.Tsit5 ?? auto13.stats.stepsBy.Vern7) < 50);
  check('and switches once', auto13.stats.switches, 1);
  check('and says it was Auto', auto13.stats.solver, 'Auto');

  const decayText = `
<SETTINGS>
K = 0.5
<SPECIES>
A B
<INITIAL>
A = 1
<EQUATIONS>
Z = 0
<REACTIONS>
A = B, kf = K
<TIMES>
0 .. 10 lin 11
`;
  // At rtol 1e-6 the explicit start works at 1e-7, below the 1e-6 at which
  // DifferentialEquations.jl's default takes Vern7 rather than Tsit5.
  const smooth = FacsimileODE.runModel(FacsimileModel.compile(decayText), { solver: OJ.solver('auto'), tend: 10, rtol: 1e-6, atol: 1e-12 });
  check('a model that never turns stiff stays explicit', Object.keys(smooth.stats.stepsBy).join(), 'Vern7');
  const smoothLoose = FacsimileODE.runModel(FacsimileModel.compile(decayText), { solver: OJ.solver('auto'), tend: 10, rtol: 1e-4, atol: 1e-12 });
  check('on Tsit5 at a looser tolerance', Object.keys(smoothLoose.stats.stepsBy).join(), 'Tsit5');
  let worst = 0;
  for (let i = 0; i < smooth.grid.t.length; i++) {
    worst = Math.max(worst, Math.abs(smooth.grid.y[i][0] - Math.exp(-0.5 * smooth.grid.t[i])) / Math.exp(-0.5 * smooth.grid.t[i]));
  }
  // Read off Vern7's own interpolant: a cubic between its long steps was
  // 1e-4 out on this exponential.
  check('and is accurate on the grid, read off its own interpolant', worst < 1e-8);
  for (const id of ['julia_tsit5', 'julia_vern7', 'dp45']) {
    const r = FacsimileODE.runModel(FacsimileModel.compile(decayText), {
      solver: id === 'dp45' ? 'dp45' : OJ.solver(id), tend: 10, rtol: 1e-6, atol: 1e-12 });
    let w = 0;
    for (let i = 0; i < r.grid.t.length; i++) w = Math.max(w, Math.abs(r.grid.y[i][0] - Math.exp(-0.5 * r.grid.t[i])) / Math.exp(-0.5 * r.grid.t[i]));
    check(`${id} reads the grid off its own interpolant, every time once`, r.grid.t.length === 11 && w < 2e-6);
  }

  // A model with algebraic variables is the NDF's throughout, to the bit.
  const lang = require('fs').readFileSync(path.join(__dirname, '..', 'data', 'facsimile-langmuir.fac'), 'utf8');
  const langOpts = { tend: 10 * YEAR, rtol: 1e-6, atol: 1e-20, nonNegative: true };
  const langAuto = FacsimileODE.runModel(FacsimileModel.compile(lang), { ...langOpts, solver: OJ.solver('auto') });
  const langNdf = FacsimileODE.runModel(FacsimileModel.compile(lang), { ...langOpts, solver: 'ndf' });
  check('Auto runs a model with algebraic variables on the NDF', Object.keys(langAuto.stats.stepsBy).join(), 'NDF');
  check('and gives the NDF’s run to the bit', langAuto.y.length === langNdf.y.length
    && langAuto.y.every((y, i) => bits(y, langNdf.y[i])));
  throws('Rosenbrock 2-3 refuses it, by name', () => FacsimileODE.runModel(FacsimileModel.compile(lang), { ...langOpts, solver: 'ros23' }),
    'Rosenbrock 2-3 takes no mass matrix');

  // Across an event, a run that has turned stiff stays on the NDF: one switch.
  const stiffEvent = `
<SETTINGS>
R = 1
<SPECIES>
A B C
<INITIAL>
A = 0
<EQUATIONS>
Z = 0
<REACTIONS>
= A, rf = R
A = B, kf = 1.0e4
B = C, kf = 1.0e-2
<EVENTS>
t - 50, R = 0
`;
  const carried = FacsimileODE.runModel(FacsimileModel.compile(stiffEvent), { solver: OJ.solver('auto'), tend: 100, rtol: 1e-6, atol: 1e-12, nonNegative: true });
  check('a stiff run restarted at an event stays on the NDF', carried.stats.switches, 1);
  check('and both segments are counted', carried.events.length === 1 && carried.stats.stepsBy.NDF > 0);
  const ndfToo = FacsimileODE.runModel(FacsimileModel.compile(stiffEvent), { solver: 'ndf', tend: 100, rtol: 1e-6, atol: 1e-12, nonNegative: true });
  near('and agrees with the NDF at its end', carried.y[carried.y.length - 1][2], ndfToo.y[ndfToo.y.length - 1][2], 1e-5);

  // The two one-step methods, by name.
  for (const id of ['ros23', 'dp45']) {
    const r = FacsimileODE.runModel(FacsimileModel.compile(decayText), { solver: id, tend: 10, rtol: 1e-8, atol: 1e-14 });
    // Rosenbrock 2-3 is second order: its global error is the larger.
    near(`${id} follows exp(-t/2)`, r.y[r.y.length - 1][0], Math.exp(-5), id === 'ros23' ? 1e-4 : 1e-6);
    check(`${id} says which it was`, r.stats.solver, FacsimileODE.LABELS[id]);
  }

  // The first step reaches every solver: the first stored point is at it.
  // Small enough to pass the error test, which is what decides whether the
  // step asked for is the step taken.
  for (const [id, solver] of [['ndf', 'ndf'], ['ros23', 'ros23'], ['dp45', 'dp45'], ['julia_fbdf', OJ.solver('julia_fbdf')],
    ['julia_rodas5p', OJ.solver('julia_rodas5p')], ['julia_tsit5', OJ.solver('julia_tsit5')], ['auto', OJ.solver('auto')]]) {
    const r = FacsimileODE.runModel(FacsimileModel.compile(decayText), { solver, tend: 10, rtol: 1e-6, atol: 1e-12, h0: 1e-8 });
    check(`${id}: the first step is the one asked for`, r.t[1], 1e-8);
  }

  // Norm control reaches the NDF: a species ten orders below the other is
  // no longer controlled, and the run takes fewer steps.
  const scales = FacsimileModel.compile(`
<SPECIES>
A B C D
<INITIAL>
A = 1
C = 1.0e-10
<EQUATIONS>
Z = 0
<REACTIONS>
A = B, kf = 0.1
C = D, kf = 30
`);
  const plain = FacsimileODE.runModel(scales, { solver: 'ndf', tend: 10, rtol: 1e-6, atol: 1e-30 });
  const normed = FacsimileODE.runModel(scales, { solver: 'ndf', tend: 10, rtol: 1e-6, atol: 1e-30, normControl: true });
  check('norm control reaches the NDF, and loosens it', normed.stats.nsteps < plain.stats.nsteps);

  // A Jacobian that cannot change: formed once a segment by Rosenbrock 2-3.
  const linear = FacsimileModel.compile(decayText, { clampNegative: false });
  check('a linear model without the clamp has a constant Jacobian', linear.jacobianConstant, true);
  check('the clamp makes it depend on the sign of the state', FacsimileModel.compile(decayText).jacobianConstant, false);
  check('the canister model’s does not stand still', a.jacobianConstant, false);
  const once = FacsimileODE.runModel(linear, { solver: 'ros23', tend: 10, rtol: 1e-8, atol: 1e-14 });
  check('Rosenbrock 2-3 forms it once', once.stats.npds, 1);
  near('and gets the same answer', once.y[once.y.length - 1][0], Math.exp(-5), 1e-4);
  const every = FacsimileODE.runModel(FacsimileModel.compile(decayText, { clampNegative: false }),
    { solver: 'ros23', tend: 10, rtol: 1e-8, atol: 1e-14, jacobianMode: 'numeric' });
  check('a differenced one is never taken as constant', every.stats.npds > 1);

  // An explicit method out of steps says the model looks stiff.
  throws('Tsit5 out of steps on a stiff model says so', () => FacsimileODE.runModel(FacsimileModel.compile(stiffEvent),
    { solver: OJ.solver('julia_tsit5'), tend: 100, rtol: 1e-6, atol: 1e-12, maxSteps: 2000 }), 'The model looks stiff');
}

/* ======================================================================
   A section line, a long <TIMES> range, and the LU a run is said to use
   ====================================================================== */
console.log('\n--- section lines, a long <TIMES> range, the LU a run used ---');
{
  // The compiler's reading of a section line, which facsimile.html's editor
  // and its settings panel read a text by as well.
  const sec = (line) => JSON.stringify(FacsimileModel.sectionOf(line));
  check('a section line gives its name in upper case', sec('  <settings> '), '{"name":"SETTINGS"}');
  check('and the word after it', sec('<TIMES h>'), '{"name":"TIMES","arg":"h"}');
  check('a line of anything else opens no section', sec('K = 0.5 # <SETTINGS>'), 'null');

  // Read with a loop: 200,000 times as the arguments of one call ran past
  // the stack ("Maximum call stack size exceeded").
  const times = FacsimileModel.parseModelText('<SETTINGS>\nK = 1\n<TIMES>\n1 .. 1e6 log 200000\n').times;
  check('a <TIMES> range of 200,000 is read whole', times.length, 200000);
  check('from its first end to its last', times[0] === 1 && times[199999] === 1e6);

  // Which LU factorised I - hJ, as the HDF5 file and the page say it. The
  // file said 'sparse LU' of the LU that keeps its pivots, and 'dense LU' of
  // a run that formed no matrix at all.
  const H = require(path.join(jsDir, 'facsimile-hdf5.js'));
  const text = '<SETTINGS>\nK = 0.5\n<SPECIES>\nA B\n<INITIAL>\nA = 1\n<EQUATIONS>\nZ = 0\n<REACTIONS>\nA = B, kf = K\n';
  const luOf = (solver, matrix) => {
    const model = FacsimileModel.compile(text);
    const res = FacsimileODE.runModel(model, { solver, matrix, tend: 10, rtol: 1e-6, atol: 1e-12 });
    const width = model.observeNames.length;
    const observed = new Float64Array(res.t.length * width);
    const states = new Float64Array(res.t.length * model.nspecies);
    const row = new Float64Array(width);
    res.t.forEach((t, k) => {
      model.observe(t, res.y[k], row);
      observed.set(row, k * width);
      states.set(res.y[k], k * model.nspecies);
    });
    const run = {
      t: res.t, states, observed, n: res.t.length, nspecies: model.nspecies, species: model.species,
      observeNames: model.observeNames, events: res.events, stats: res.stats, constants: model.constantValues(),
    };
    const tree = H.resultTree(run, model, { solver: { method: solver } });
    return `${H.luKind(res.stats)}: ${H.luName(res.stats)}; the file: ${tree.attrs.iteration_matrix}`;
  };
  check('the LU that keeps its pivots is named so, in the file too', luOf('ndf', 'refactor'),
    'refactor: sparse LU keeping its pivots; the file: sparse LU keeping its pivots');
  check('the sparse LU', luOf('ndf', 'sparse'), 'sparse: sparse LU; the file: sparse LU');
  check('the dense LU', luOf('ndf', 'dense'), 'dense: dense LU; the file: dense LU');
  check('an explicit run forms none, and its file says so', luOf('dp45'), 'null: null; the file: none');
}

/* ======================================================================
   The rows between the steps, as the page's worker makes them
   ====================================================================== */
console.log('\n--- the rows between the steps ---');
{
  globalThis.FacsimileModel = FacsimileModel;
  globalThis.FacsimileODE = FacsimileODE;
  globalThis.FacsimileOdeJulia = require(path.join(jsDir, 'facsimile-ode-julia.js'));
  globalThis.FacsimileResults = require(path.join(jsDir, 'facsimile-results.js'));
  require(path.join(jsDir, 'facsimile-worker.js'));
  const preset = FACSIMILE_PRESETS.find((p) => p.id === '16');
  /** Case 16 through the worker's handler, `years` long: its reply. */
  const reply = (method, rtol, years = preset.settings.TEND) => {
    const settings = Object.entries({ ...preset.settings, TEND: years });
    let text = FACSIMILE_DEFAULT_MODEL;
    for (const [name, value] of settings) text = text.replace(new RegExp(`^(${name}\\s*=\\s*)[^#\\n]*`, 'm'), (_all, head) => `${head}${value} `);
    let out = null;
    globalThis.handleFacsimileMessage({ type: 'run', id: 1, text, solver: { method, rtol, atol: 1e-30, nonNegative: true } },
      (m) => { if (m.type !== 'progress') out = m; });
    return out;
  };
  /** The most a row lies outside the two steps it is between, as a factor, over every species above 1e-25 mol/cm3. */
  const outside = (r) => {
    const n = r.nspecies, T = r.t, g = r.grid;
    let worst = 1, k = 0;
    for (let i = 0; i < g.t.length; i++) {
      while (k < T.length - 2 && T[k + 1] < g.t[i]) k++;
      for (let j = 0; j < n; j++) {
        const u = r.states[k * n + j], v = r.states[(k + 1) * n + j], y = g.states[i * n + j];
        if (!(Math.max(u, v) > 1e-25)) continue;
        worst = Math.max(worst, y / Math.max(u, v), Math.min(u, v) > 1e-25 ? Math.min(u, v) / Math.max(y, 1e-300) : 1);
      }
    }
    return worst;
  };
  const run = reply('ndf', 1e-4);
  check('case 16 runs through the worker, and has a row for every time the model asks for', run.type === 'result' && run.grid.n === run.gridWanted && run.grid.n > 200);
  const off = outside(run);
  console.log(`      a row lies at most a factor ${off.toFixed(4)} outside the steps on either side`);
  check('no species leaves the two steps a row lies between', off < 1.1);
  const tight = reply('ndf', 1e-7);
  const water = run.observeNames.indexOf('H2OTOTAL'), w = run.observeNames.length;
  let worst = 0;
  for (let i = 0; i < run.grid.n; i++) {
    const a = run.grid.observed[i * w + water], b = tight.grid.observed[i * w + water];
    worst = Math.max(worst, Math.abs(a - b) / Math.abs(b));
  }
  console.log(`      the water at the output times is within ${worst.toExponential(1)} of a run at rtol 1e-7`);
  check('the water at the output times is the tighter run\'s to 1e-3', worst < 1e-3);
  // Seven days for the methods that are slow on the whole of it. FBDF by GMRES
  // and the explicit methods do not get through this model.
  for (const [method, years] of [['auto'], ['ros23'], ['julia_auto'], ['julia_fbdf'], ['julia_qndf'], ['julia_radau5'], ['julia_kencarp4'],
    ['julia_rodas5p', 0.02], ['julia_rosenbrock23', 0.02], ['julia_trbdf2', 0.02]]) {
    const r = reply(method, 1e-4, years);
    const f = r.type === 'result' ? outside(r) : NaN;
    check(`${method}: none either`, f < 1.1);
  }
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) console.log('failed: ' + failures.join(', '));
process.exit(failures.length ? 1 : 0);
