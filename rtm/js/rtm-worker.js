/* ==========================================================================
   RTM.HTML: THE SOLVER WORKER

   Compiles a model text and integrates it off the page's thread, reporting
   progress as it goes. Messages in:

     { type: 'capabilities', id }
     { type: 'compile', id, text }
     { type: 'run',     id, text, solver: {...}, hands }
     { type: 'cut',     id, text, solver: {...}, t, y, between, nsteps, ended }
     { type: 'verify',  id, text }
     { type: 'equations', id, text }

   and out: { type: 'compiled' | 'progress' | 'kept' | 'result' | 'verified' | 'equations' | 'error' }.

   The page terminates the worker to abort a run, so there is no cancel message.
   What the run had come to is with the page by then, where it asked for that
   (hands: 'kept', every two seconds), and the next worker makes of it what is
   drawn (cut).

   This file is the handler alone; rtm-worker-entry.js is what the Worker
   starts. The split is so that a page with no Worker at all can call this
   directly, which is what a file:// visit does.
   ========================================================================== */
/* global RtmModel, RtmAccount, RtmChecks, RtmEquations, RtmProblems, FacsimileODE, FacsimileOdeJulia */

/**
 * The sparsity pattern, folded into three blocks the page can draw from.
 *
 * The whole pattern is too big to post for a large column -- hundreds of
 * thousands of entries -- but it has only three distinct blocks: the chemistry
 * of a cell against itself, and the transport of a cell against each of its
 * two neighbours. Each is ns by ns whatever the column length, so this is a
 * few kilobytes for any model.
 *
 * The blocks are OR-ed over every cell, so a coupling that exists in one cell
 * only still shows. `outside` counts entries that fall in none of the three;
 * it should be zero, since chemistry stays in a cell and transport reaches one
 * neighbour, and the page says so rather than quietly drawing an incomplete
 * picture if it ever is not.
 */
function rtmPatternBlocks(model) {
  const ns = model.speciesNames.length;
  const p = model.pattern;
  /*
    One mask per distinct cell offset (column cell minus row cell), OR-ed over
    every cell. A plain column has three: 0 and +-1. A dual-porosity model has
    more -- the layers behind a fracture cell sit at +1..nm, the next fracture
    cell at +(1+nm) -- and how many is not the page's business to know in
    advance, so the offsets are whatever the pattern has. `outside` stays as a
    count of nothing: every entry lands in some offset now, and it is kept so
    that the page's caption need not change shape.
  */
  const blocks = new Map();
  // The species only: a model holding its equilibria has its totals after them.
  const last = model.stateWidth || p.n;
  for (let col = 0; col < last; col++) {
    const cc = Math.floor(col / ns);
    const c = col - cc * ns;
    for (let k = p.colPtr[col]; k < p.colPtr[col + 1]; k++) {
      const row = p.rowIdx[k];
      if (row >= last) continue;
      const rc = Math.floor(row / ns);
      const off = cc - rc;
      let mask = blocks.get(off);
      if (!mask) { mask = new Uint8Array(ns * ns); blocks.set(off, mask); }
      mask[(row - rc * ns) * ns + c] = 1;
    }
  }
  const offsets = [...blocks.keys()].sort((a, b) => a - b).map((off) => ({ off, mask: blocks.get(off) }));
  return { ns, offsets, outside: 0 };
}

/**
 * Hold the species the model calls fixed at the values it gave them.
 *
 * Their rows in both the right-hand side and the Jacobian are exactly zero, so
 * the true answer is the value they started at. A stiff step still leaves a
 * little round-off in them -- the iteration matrix is factorised with partial
 * pivoting, which mixes a unit row into the others -- and on the built-in
 * model that reaches about 2.6e-13 relative over nine hundred steps. Reporting
 * that as data would be reporting the arithmetic rather than the model.
 *
 * What is written back is the initial state, which is per cell: <INITIAL> can
 * give a fixed species a different value in every cell, and each keeps its
 * own. The largest thing corrected is returned, so that round-off which is not
 * round-off has somewhere to show up rather than being quietly erased.
 */
function rtmHoldFixed(model, states, n, width) {
  // Held state by state: `fixed` on a species line holds it in every cell,
  // "fixed" in <INITIAL> in the cells that line names.
  const held = model.fixedAt || null;
  if (held ? !held.some(Boolean) : !model.fixed.some(Boolean)) return 0;
  const ns = model.speciesNames.length;
  const y0 = model.initialState();
  let worst = 0;
  for (let k = 0; k < ns * model.cells; k++) {
    if (held ? !held[k] : !model.fixed[k % ns]) continue;
    const v = y0[k];
    const scale = Math.max(Math.abs(v), 1e-300);
    for (let i = 0; i < n; i++) {
      const at = i * width + k;
      const d = Math.abs(states[at] - v) / scale;
      if (d > worst) worst = d;
      states[at] = v;
    }
  }
  return worst;
}

/** A summary of a compiled model, small enough to post to the page; `text`, what it was compiled from. */
function rtmSummary(model, text) {
  // What there is to say of the text, each with its line and what would put it right (rtm-checks.js).
  const problems = RtmChecks.check(text, model);
  return {
    species: model.speciesNames,
    nspecies: model.speciesNames.length,
    states: model.nspecies,
    cells: model.cells,                  // every cell, matrix layers and extra cells included
    fracture: model.fracture,            // the cells along the column
    stride: model.stride,                // cells per fracture cell: 1 + matrix layers
    // The cells past a semi-infinite right-hand end, after the column's own.
    extra: model.extra ? {
      n: model.extra.n,
      centres: rtmPlaces(model, model.extra.centres),
      width: Array.from(model.extra.width),
      area: Array.from(model.shape.area.subarray(model.fracture + 1)),
      volume: Array.from(model.shape.volume.subarray(model.fracture)),
      water: Array.from(model.shape.water.subarray(model.fracture)),
    } : null,
    // The rock matrix, when there is one: how many layers, how thick, and
    // how deep their centres sit, in metres from the fracture wall; how they
    // were laid out and how the first was chosen.
    matrix: model.matrix ? {
      n: model.matrix.n,
      thickness: Array.from(model.matrix.d),
      depth: Array.from(model.matrix.centre),
      total: model.matrix.depth,
      porosity: model.matrix.porosity,
      density: model.matrix.density,
      aw: model.matrix.aw,
      grid: model.matrix.grid,
      rule: model.matrix.rule,
      ratio: model.matrix.q,
      enters: model.speciesNames.filter((_, s) => model.enters[s]),
    } : null,
    // The water's travel time, when the flow gives one.
    travelTime: model.surface && model.surface.tw < Infinity ? model.surface.tw : null,
    // What crosses each end, per species, as a sum over the stored states.
    faces: model.faces,
    // Where each cell's centre is, in metres: from the left-hand face, or, in a cylinder and a sphere, its radius.
    centres: rtmPlaces(model, model.grid.centres),
    width: Array.from(model.grid.width),
    length: model.grid.L,
    // What the column is a cut through, and the faces' areas, the cells' volumes and the water in them (columnShape), its
    // own cells' alone; what its amounts are counted to, in words; what of the porosity, the Ds and the Rs is not the same
    // in every cell; and the layers those make, where they do (layersOf).
    shape: model.transport ? {
      geometry: model.shape.geometry,
      inner: model.shape.inner,
      plain: model.shape.plain,
      counted: RtmModel.COUNTED[model.shape.per],
      area: Array.from(model.shape.area.subarray(0, model.fracture + 1)),
      volume: Array.from(model.shape.volume.subarray(0, model.fracture)),
      water: Array.from(model.shape.water.subarray(0, model.fracture)),
      held: model.shape.held,
    } : null,
    byCell: (model.byCell || []).map(([name, values]) => [name, Array.from(values)]),
    layers: model.layers || null,
    // What the panel says about the layout: the kind and its one number, and
    // a surface layer's thickness when the first cell is pinned.
    grid: { kind: model.settings.GRID, ratio: model.settings.GRID_RATIO,
      power: model.settings.GRID_POWER, surface: model.grid.surface || 0 },
    transport: model.transport,
    mobile: model.mobile,
    fixed: model.fixed,
    held: model.held || [],
    tables: model.tables || [],
    // The tables the rate laws read at the clock, and where the run restarts.
    clockTables: model.clockTables || [],
    breaks: typeof model.breaks === 'function' ? model.breaks(0, model.settings.TEND).length : 0,
    // Of those, the times <INFLOW> changes the water at the left end at.
    inflowBreaks: model.inflowWaters
      ? model.inflowWaters.filter((w) => w.from > 0 && w.from < model.settings.TEND).length : 0,
    nreactions: model.nreactions,
    nchannels: model.nchannels,
    nequilibria: model.nequilibria,
    // Of them, those with a kf: pairs of fast reactions, in force without EQUILIBRATE.
    nfast: model.equilibria.filter((eq) => eq.kf !== null).length,
    nconserved: model.conservation.length,
    nparameters: model.parameters ? model.parameters.length : 0,
    parameters: model.parameters || [],
    // Only present when EQUILIBRATE ran: one entry per cell.
    speciated: model.speciated
      ? { cells: model.speciated.length,
          stuck: model.speciated.filter((c) => !c.converged).length,
          iterations: model.speciated.reduce((most, c) => Math.max(most, c.iterations), 0) }
      : null,
    anyMass: !!model.anyMass,
    nnz: model.nnz,
    density: model.density,
    blocks: rtmPatternBlocks(model),
    timeUnit: model.timeUnit,
    // What the clock counts where it is no time (CLOCK): the page titles its time axes with it.
    clock: model.clock || null,
    // The water taken away to each kg at the start in a unit of time (EVAPORATION), 0 for none.
    evaporation: model.evaporation || 0,
    // How many of the species are minerals (the facts name them where water taken away concentrates them too).
    minerals: (model.speciesList || []).filter((sp) => sp.mineral).length,
    settings: model.settings,
    problems,
    // The same in plain lines, for whatever keeps them with the run.
    warnings: problems.map((p) => (p.line ? `Line ${p.line}: ${p.said}` : p.said)),
    initial: Array.from(model.toConcentrations ? model.toConcentrations(model.initialState()) : model.initialState()),
    // What flows in at the left, each species' left= or else its start -- from the start, where <INFLOW> changes it --
    // the water an inverse model can start from; and the water from each time <INFLOW> changes it on, {from, water}.
    inflow: model.transport ? (model.inflowWaters ? model.inflowWaters[0].water
      : model.speciesList.map((sp) => (sp.left == null ? sp.initial : sp.left))) : null,
    inflowWaters: model.inflowWaters || null,
    // Equilibria held throughout the run (EQUILIBRATE = always): how many
    // relations, conserved totals and species, and the species' share of the state.
    heldEquilibria: model.heldEquilibria || null,
    speciesStates: model.stateWidth || model.nspecies,
    // ACTIVITY: the model, its temperature and A and B, and how many ions.
    activity: model.activity || null,
    // Ion exchange: the exchangers, and how many species are on them.
    exchange: model.act && model.act.ex
      ? { exchangers: model.act.ex.exchangers.map((k) => model.speciesNames[k]), species: model.act.ex.list.length }
      : null,
    // Surface complexation: the sites of each type (the species of each that
    // comes first), how many species are on them, and in how many types.
    surface: model.act && model.act.sf
      ? { sites: model.act.sf.types.map((t) => model.speciesNames[t.members[0]]), species: model.act.sf.list.length,
        // Each double layer's potential, and its psi at the start, in volts, over the cells.
        potentials: model.act.pt ? model.act.pt.list.map((k) => rtmPotentialSummary(model, k)) : [] }
      : null,
    // Redox: the electron, the relations tied to it, and the pe the start has.
    redox: model.electron >= 0 ? rtmRedoxSummary(model) : null,
    // A gas phase: its gases, and the volume or the total pressure it is held at.
    gas: model.act && model.act.gas
      ? { fixed: model.act.gas.fixed, volume: model.act.gas.volume, pressure: model.act.gas.pressure,
        // In a fixed volume, whether the water is at the gas's pressure as it goes (PRESSURE not given).
        follows: !!model.act.gas.follow,
        species: model.act.gas.list.map((k) => model.speciesNames[k]) }
      : null,
    // The solid solutions: each one's name, its members and, for a binary one, a0 and a1 at 25 C and whether there is
    // a miscibility gap.
    solidSolutions: model.solidSolutions && model.solidSolutions.length ? model.solidSolutions : null,
    // The temperature: what TEMPERATURE gives, whether it goes with the cell or the time, how many relations' and
    // phases' log K go with it, and the cells' lowest and highest at the start.
    temperature: model.temperature ? { ...model.temperature, start: rtmTemperatureRange(model, 0) } : null,
    // What the run can be read as besides its species, and what <DATA> measured: the charts' pickers and points.
    quantities: model.quantities || [],
    data: model.data || [],
    // What each species is made of: where an element is, and the water's major ions (compositionOf).
    composition: model.composition || null,
    // Each species' formula mass, g/mol, or null: a concentration in mol/kgw shown in mg/kgw (formulaMassesOf).
    masses: model.masses || null,
    // The species dissolved in the water: those a diagram can hold an activity of.
    solutes: model.speciesNames.filter((_, k) => rtmSolute(model, k)),
  };
}

/** What a chart along the column goes by (RtmColumn), for a reply that is still drawn when the text is another: a sweep's and a fit's. */
function rtmColumn(model) {
  return model.transport ? { shape: { geometry: model.shape.geometry, inner: model.shape.inner }, length: model.grid.L,
    width: Array.from(model.grid.width), layers: model.layers || null } : null;
}

/** Distances along the column as the page draws them: as they are, or the radii they are at in a cylinder and a sphere. */
function rtmPlaces(model, xs) {
  const inner = model.transport ? model.shape.inner : 0;
  return Array.from(xs, (x) => inner + x);
}

/** The cells' lowest and highest temperature at time t, C; null where TEMPERATURE is a number. */
function rtmTemperatureRange(model, t) {
  if (!model.temperature || !model.temperature.varies) return null;
  const tc = model.temperatures(t);
  return [tc.reduce((a, b) => Math.min(a, b)), tc.reduce((a, b) => Math.max(a, b))];
}

/** Each stored point's cells' temperatures, C, point by point, where TEMPERATURE goes with the cell or the time. */
function rtmTemperatures(model, ts, n) {
  if (!model.temperature || !model.temperature.varies) return null;
  const nc = model.cells;
  const out = new Float64Array(n * nc);
  for (let i = 0; i < n; i++) out.set(model.temperatures(ts[i]), i * nc);
  return out;
}

function rtmPotentialSummary(model, k) {
  const ns = model.speciesNames.length;
  const c = model.toConcentrations ? model.toConcentrations(model.initialState()) : model.initialState();
  const pt = model.act.pt;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < model.cells; i++) {
    // F/RT at the cell's temperature, at the start, where it goes with the cell or the time.
    const psi = -Math.log(c[i * ns + k]) / (pt.fRTc ? pt.fRTc[i] : pt.fRT);
    if (Number.isFinite(psi)) { lo = Math.min(lo, psi); hi = Math.max(hi, psi); }
  }
  // CD-MUSIC's planes: 0, 1 and 2 of a surface with three potentials; a double layer's has none.
  const q = pt.list.indexOf(k);
  const plane = q >= 0 && pt.kind ? { c0: 0, c1: 1, cd: 2 }[pt.kind[q]] : undefined;
  return { name: model.speciesNames[k], psi: Number.isFinite(lo) ? [lo, hi] : null, plane: plane === undefined ? null : plane };
}

function rtmRedoxSummary(model) {
  const e = model.electron;
  const ns = model.speciesNames.length;
  const c = model.toConcentrations ? model.toConcentrations(model.initialState()) : model.initialState();
  let lo = Infinity;
  let hi = -Infinity;
  for (let k = 0; k < model.cells; k++) {
    const pe = -Math.log10(c[k * ns + e]);
    if (Number.isFinite(pe)) { lo = Math.min(lo, pe); hi = Math.max(hi, pe); }
  }
  return {
    name: model.speciesNames[e],
    relations: model.equilibria.filter((eq) => eq.net.some(([s]) => s === e)).length,
    fixed: !!model.fixed[e],
    pe: Number.isFinite(lo) ? [lo, hi] : null,
  };
}

/*
  POINTS BETWEEN THE STEPS. The solver takes the steps its tolerances call
  for, and a quiet run takes few: twenty-nine, over five days in which
  oxygen is let into a water with iron. The charts draw a straight line from
  one to the next, and that one had the pe climb all through the last day,
  where it stays low until the last quarter of an hour and then jumps: the
  totals go evenly, which is all the steps have to follow, and the relations
  turn over between two of them. So a run is read between its steps as well,
  off the method's own curve through them and put on the relations there, at
  the times of an even clock over the run and, before that, of one that goes
  by the logarithm, for an axis that does.

  Only where the steps lie further apart than the clock's ticks: a run of
  thousands of steps gets next to none. Not in the first step, unless that is
  a long one: a logarithmic axis begins where the solver first had something
  to say. How many there may be goes by their size and never by the time
  they take, so that a run made again is the same run.
*/
const RTM_CLOCK = { even: 200, decade: 12, bytes: 32e6, fewest: 50 };

/*
  WHAT A RUN HAS COME TO, HANDED OVER WHILE IT GOES ON. A worker at work hears
  nothing: Stop ends it, and all it had worked out went with it; so it did
  when the browser ran out of memory in the last minute of an hour. So where
  the page asks for it (`hands`), the points kept since the last time go to
  the page every two seconds, as the solver has them; what is to be drawn of
  them is worked out only if the run is cut short, by the next worker, which
  is given them back (`cut`). No more than so many bytes a time, the newest
  point always: a run is not slowed by what it hands over.
*/
const RTM_HANDS = { first: 1500, every: 2000, bytes: 4e6, look: 20 };

/** What runModel is to call after every step (onKept) for a run of `width` numbers a point; `clock`, ms. */
function rtmHandOver(post, id, width, tend, clock = Date.now) {
  const most = Math.max(1, Math.floor(RTM_HANDS.bytes / (8 * width)));
  let last = -Infinity;              // the time of the newest point handed over
  const began = clock();
  let seen = began;
  let due = began + RTM_HANDS.first;
  let next = 1;                      // the clock is read at this step...
  let every = 1;                     // ...and then so many further on: some fifty times a second, however quick they are
  /** The part of a list of times, and of the states beside it, that is newer than what was handed over. */
  const newer = (t, y) => {
    let from = t.length;
    while (from > 0 && t[from - 1] > last) from -= 1;
    return { t: t.slice(from), y: y.slice(from) };
  };
  return (nsteps, kept) => {
    if (nsteps < next) return;
    const now = clock();
    const gone = now - seen;
    seen = now;
    every = gone < RTM_HANDS.look / 2 ? Math.min(1024, 2 * every) : gone > 2 * RTM_HANDS.look ? Math.max(1, every >> 1) : every;
    next = nsteps + every;
    if (now < due) return;
    const got = rtmPoints({ ...newer(kept.t, kept.y), grid: newer(kept.gridT, kept.gridY) });
    const all = got.t.length;
    if (all) {
      const n = Math.min(all, most);
      const t = new Float64Array(n);
      const y = new Float64Array(n * width);
      const between = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        const k = n > 1 ? Math.round(i * (all - 1) / (n - 1)) : all - 1;
        t[i] = got.t[k];
        y.set(got.y[k], i * width);
        between[i] = got.between ? got.between[k] : 0;
      }
      last = t[n - 1];
      post({ type: 'kept', id, t, y, between, nsteps, tend, ms: now - began }, [t.buffer, y.buffer, between.buffer]);
    }
    due = clock() + RTM_HANDS.every;
  };
}

/** The clock's times for a run of `width` numbers a point, ascending, and which of them to keep: { outputTimes, keepRow }, or {} for a run too large. */
function rtmClock(tend, width) {
  const most = Math.floor(RTM_CLOCK.bytes / (8 * width));
  if (!(tend > 0) || most < RTM_CLOCK.fewest) return {};
  const even = Math.min(RTM_CLOCK.even, Math.floor(most / 2));
  const tick = tend / even;
  // The even clock's ticks are closer together than the logarithm's from here on.
  const ratio = 10 ** (1 / RTM_CLOCK.decade);
  const turn = Math.ceil(ratio / (ratio - 1));
  const times = [];
  for (let i = even - 1; i >= turn; i--) times.push(i * tick);
  for (let t = Math.min(turn, even) * tick / ratio; times.length < most && t > 1e-15 * tend; t /= ratio) times.push(t);
  const apart = (t) => 0.5 * Math.min(tick, t * (1 - 1 / ratio));
  return {
    outputTimes: Float64Array.from(times.reverse()),
    keepRow: (t, before, after) => (before > 0 || t >= tick) && t - before >= apart(t) && after - t >= apart(t),
  };
}

/**
 * A run that did not come to its end, as far as it came: what the page is given of a whole one, and how it ended -- where, of how far, and why.
 * `msg` has the text and the solver; `got`, the points (rtmPoints).
 */
function rtmPart(model, msg, { t, y, between }, stats, ended) {
  const n = t.length;
  const width = model.stateWidth || model.nspecies;
  const states = rtmConcentrations(model, y, n, width, t, between);
  const heldDrift = rtmHoldFixed(model, states, n, width);
  const runKey = rtmNextKey();
  rtmKept = { key: runKey, text: msg.text, model, t: Float64Array.from(t), states: Float64Array.from(states), n, width, between };
  const besides = rtmBesides(rtmKept);
  return {
    runKey, t, states, between: between ? Uint8Array.from(between) : null, n, width, model: rtmSummary(model, msg.text), stats, heldDrift,
    temps: rtmTemperatures(model, t, n), besides,
    account: RtmAccount.of(model, t, y, states, n, width, { nonNegative: !!rtmSolver(msg.solver || {}, model).nonNegative, besides }),
    ended,
  };
}

/** What a run kept, steps and the clock's points together in the order of time: { t, y, between }, `between` 1 for a point that is no step, or null where there are none. */
function rtmPoints(res) {
  const g = res.grid;
  if (!g || !g.t.length) return { t: res.t, y: res.y, between: null };
  const steps = res.t.length;
  const n = steps + g.t.length;
  const t = new Float64Array(n);
  const y = new Array(n);
  const between = new Uint8Array(n);
  let i = 0;
  let j = 0;
  for (let k = 0; k < n; k++) {
    if (j >= g.t.length || (i < steps && res.t[i] <= g.t[j])) {
      t[k] = res.t[i];
      y[k] = res.y[i++];
    } else {
      t[k] = g.t[j];
      y[k] = g.y[j++];
      between[k] = 1;
    }
  }
  return { t, y, between };
}

/**
 * The stored states as concentrations: the model's own where it keeps
 * concentrations, else converted -- logarithms back, totals dropped -- each
 * at its time ts[i], which the relations are those of where the temperature
 * goes with time. A point between two steps (`between`) is on its relations
 * already: the driver has put it there.
 */
function rtmConcentrations(model, ys, n, width, ts, between = null) {
  const states = new Float64Array(n * width);
  for (let i = 0; i < n; i++) {
    states.set(model.toConcentrations ? model.toConcentrations(ys[i], ts[i], { settled: !!between && !!between[i] }) : ys[i].subarray(0, width), i * width);
  }
  return states;
}

/*
  WHAT A RUN HELD, SET AGAINST WHAT IS SHOWN of it (model.asHeld), for the
  runs the tabs make besides Run's own -- a sweep's, the uncertainty's
  draws, each constant's, a fit's, a careful one: the amount furthest past
  what it was allowed, where its cell is along the column, and the names of
  any others past it; or null where every amount is as the run held it, or
  the model holds none as it is. `shown`, the run read back at the same
  points: flat, or a point at a time.
*/
function rtmUnheld(model, ys, shown, n, ts, s, events) {
  if (!model.asHeld || !n) return null;
  const width = model.stateWidth || model.nspecies;
  let flat = shown;
  if (Array.isArray(shown)) {
    flat = new Float64Array(n * width);
    for (let i = 0; i < n; i++) flat.set(shown[i].subarray(0, width), i * width);
  }
  const { rtol, atol } = rtmSolver(s, model);
  const off = model.asHeld(ys, flat, n, width, ts, rtol, atol, (events || []).map((e) => e.t))
    .filter((x) => x.off > 0).sort((a, b) => b.worst - a.worst);
  if (!off.length) return null;
  const x = off[0];
  const stride = model.stride || 1;
  const fc = Math.floor(x.cell / stride);
  const place = model.cells <= 1 ? null
    : { cell: fc, layer: x.cell % stride, stride, ...RtmAccount.alongOf(model, fc) };
  return { ...x, place, others: off.slice(1).map((o) => o.name) };
}

/** Which solvers this worker can actually run; asked for as it starts. */
function rtmSolvers() {
  // The NDF runs the plain BDFs with its BDF formulas switch, and QNDF runs
  // QBDF the same way, so neither is an entry of its own. Rosenbrock 2-3 and
  // Dormand-Prince 4-5 are the solver core's, beside the NDF.
  const out = ['ndf', 'ros23', 'dp45'];
  if (typeof FacsimileOdeJulia !== 'undefined') out.push(...Object.keys(FacsimileOdeJulia.METHODS));
  return out;
}

function rtmErrorMessage(e) {
  return (e && e.message) ? e.message : String(e);
}

/*
  The last run, kept so that the page can ask what it comes to besides its
  species -- pH, saturation indices, totals, the text's <OUTPUT> -- without
  sending it back: its model and its stored concentrations, under the key
  the result carried. A worker started again has none, and says so; the
  page then sends the run with the question. No two runs have one key,
  whichever worker made them: a run that the page has kept since before Stop,
  or since the visit before, is not to be taken for the one made last.
*/
let rtmKept = null;
let rtmRunCount = 0;
const RTM_WORKER_IS = Math.random().toString(36).slice(2);
const rtmNextKey = () => `${RTM_WORKER_IS}-${++rtmRunCount}`;

/**
 * Quantities of a run: for each key and each cell asked for, the value at
 * every stored point, key-major then cell-major then point.
 */
/** The run a message asks about: the one kept, or the one it brings with it, kept from then on; null if neither. */
function rtmRunFor(msg) {
  if (rtmKept && rtmKept.key === msg.runKey) return rtmKept;
  if (!msg.states) return null;
  const model = rtmKept && rtmKept.text === msg.text ? rtmKept.model : RtmModel.compile(msg.text);
  rtmKept = { key: msg.runKey, text: msg.text, model, t: msg.t, states: msg.states, n: msg.n, width: msg.width, between: msg.between || null };
  return rtmKept;
}

function rtmQuantities(msg) {
  const run = rtmRunFor(msg);
  if (!run) return { type: 'quantities', id: msg.id, missing: true };
  const { model, t, states, n, width } = run;
  const keys = msg.keys;
  const qs = model.quantities;
  const known = keys.map((k) => qs.find((q) => q.key === k));
  const unknown = keys.filter((k, q) => !known[q]);
  if (unknown.length) throw new Error(`The model has no quantity ${unknown.join(', ')}.`);
  // An extent is worked out at each point as the rate it sums (`of`), and summed after.
  const which = Int32Array.from(known.map((q) => qs.findIndex((x) => x.key === (q.of || q.key))));
  const cells = msg.cells;
  const values = new Float64Array(keys.length * cells.length * n);
  const out = new Float64Array(keys.length);
  for (let i = 0; i < n; i++) {
    const c = states.subarray(i * width, (i + 1) * width);
    for (let j = 0; j < cells.length; j++) {
      model.quantitiesAt(c, t[i], cells[j], which, out);
      for (let q = 0; q < keys.length; q++) values[(q * cells.length + j) * n + i] = out[q];
    }
  }
  /*
    What a reaction has done since the start: its rate summed over the
    stored points by the trapezoidal rule, none at the start -- as the
    budget sums what crosses the ends, and as close as the stored points
    are to each other.
  */
  known.forEach((q, k) => {
    if (!q.of) return;
    for (let j = 0; j < cells.length; j++) {
      const at = (k * cells.length + j) * n;
      let sum = 0;
      let prev = values[at];
      values[at] = 0;
      for (let i = 1; i < n; i++) {
        const rate = values[at + i];
        sum += 0.5 * (rate + prev) * (t[i] - t[i - 1]);
        prev = rate;
        values[at + i] = sum;
      }
    }
  });
  return { type: 'quantities', id: msg.id, keys, cells, n, values };
}

/*
  A BUDGET OVER THE RUN: of an element, or of one species, per m2 of the
  water's cross-section in a column -- per kilogram of water in a batch. At
  each stored point what the column holds of it, cell by cell, each species
  weighed by its capacity there (R in the fracture, Rm in the rock) and its
  cell's water: the width of a fracture cell, and behind it each layer of
  rock as the fracture's wall area per its water (aw) times the layer's
  thickness -- the matrix's own balance, term for term. Grouped as it is:
  in the water, on an exchanger, on a surface, in each mineral, in a gas,
  and in the rock. And what has crossed each end, the flux there (the
  model's faces, as the time chart draws it) summed over the stored points
  by the trapezoidal rule: in at the left, out at the right. What the
  reactions made of it is what is left over -- what the column holds now
  less what it held at the start and what came in, plus what went out --
  none for what chemistry only moves, the decay for a nuclide, and in it
  the summing's error, which is the stored points'.
*/
/*
  A FACE'S CONSTANT AT A TIME, where <INFLOW> changes the water at the left
  end: the stretch the time is in -- after as many of the face's times as are
  before it, or at or before 0 (the model's stretchAt) -- else its one
  constant; and that constant over [a, b], exactly, a stretch at a time.
*/
function rtmFaceConstant(f, time) {
  if (!f.at) return f.constant;
  let p = 0;
  while (p < f.at.length && (f.at[p] < time || f.at[p] <= 0)) p++;
  return f.constants[p];
}
function rtmFaceOver(f, a, b) {
  if (!f || !(b > a)) return 0;
  if (!f.at) return f.constant * (b - a);
  const cuts = [a, ...f.at.filter((x) => x > a && x < b), b];
  let sum = 0;
  for (let j = 1; j < cuts.length; j++) sum += rtmFaceConstant(f, 0.5 * (cuts[j - 1] + cuts[j])) * (cuts[j] - cuts[j - 1]);
  return sum;
}

/**
 * The water a batch has at `time`, to each kg it had at the start: 1 - E t
 * where EVAPORATION takes it away (or adds it), else 1. An amount to each
 * kg of water times this is in moles to each kg at the start, which
 * evaporation leaves as they are: the balances below are in those.
 */
function rtmWater(model, time) {
  return model.evaporation ? 1 - model.evaporation * time : 1;
}

/**
 * Every model cell of the column with the water it stands for (the model's
 * shape, columnShape): in a column of one porosity a cell's width, 1 in a
 * batch; a layer of rock behind a cell that times the rock's wall area per
 * water and the layer's thickness.
 */
function rtmColumnCells(model) {
  const stride = model.stride || 1;
  const nf = model.transport ? model.fracture : model.cells;
  const mx = model.matrix || null;
  const cells = [];
  for (let cell = 0; cell < nf; cell++) {
    const wd = model.transport ? model.shape.water[cell] : 1;
    for (let j = 0; j < stride; j++) cells.push([cell * stride + j, j === 0 ? wd : wd * mx.aw * mx.d[j - 1]]);
  }
  return cells;
}

/** What crosses the ends at each stored point of a run besides what the model's faces say (RtmAccount.atEnds), worked out once a run. */
function rtmBesides(run) {
  if (run.besides === undefined) run.besides = RtmAccount.atEnds(run.model, run.t, run.states, run.n, run.width);
  return run.besides;
}

/** A rate at the n stored points summed over them by the trapezoidal rule: what it has come to at each. */
function rtmSummed(t, n, rate) {
  const s = new Float64Array(n);
  for (let i = 1; i < n; i++) s[i] = s[i - 1] + 0.5 * (rate[i] + rate[i - 1]) * (t[i] - t[i - 1]);
  return s;
}

/** What a budget is of, as a number for each species: its count of the element, or 1 for the one species. */
function rtmCountsOf(model, of) {
  const names = model.speciesNames;
  const w = new Float64Array(names.length);
  if (of.kind === 'species') {
    const k = names.indexOf(of.name);
    if (k < 0) throw new Error(`The model has no species ${of.name}.`);
    w[k] = 1;
  } else {
    const C = model.composition;
    const e = C ? C.elements.find((x) => x.el === of.name) : null;
    if (!e) throw new Error(`No species of the model has any ${of.name}.`);
    for (const [k, cnt] of e.terms) w[k] += cnt;
  }
  return w;
}

/**
 * The <REACTIONS> lines in groups: each on its own, but a line that undoes
 * one before it, written apart, with that one -- a pair, to be counted as
 * what the two do net.
 */
function rtmLinePairs(rx) {
  const keyOf = (net, sign) => net.map(([k, cnt]) => `${k}:${sign * cnt}`).sort().join(',');
  const groups = [];
  const waiting = new Map();
  rx.forEach((x, l) => {
    if (x.both || x.whole || !x.net || !x.net.length) { groups.push([l]); return; }
    const undo = keyOf(x.net, -1);
    if (waiting.has(undo)) {
      groups[waiting.get(undo)].push(l);
      waiting.delete(undo);
      return;
    }
    groups.push([l]);
    const mine = keyOf(x.net, 1);
    if (!waiting.has(mine)) waiting.set(mine, groups.length - 1);
  });
  return groups;
}

function rtmBudget(msg) {
  const run = rtmRunFor(msg);
  if (!run) return { type: 'budget', id: msg.id, missing: true };
  const { model, t, states, n, width } = run;
  const names = model.speciesNames;
  const ns = names.length;
  const C = model.composition;
  const of = msg.of || {};
  // What counts, and as how much: an element's species by their count of it, or the one species.
  let terms;
  if (of.kind === 'species') {
    const k = names.indexOf(of.name);
    if (k < 0) throw new Error(`The model has no species ${of.name}.`);
    const found = C ? C.elements.flatMap((e) => e.terms).find((tm) => tm[0] === k) : null;
    terms = [[k, 1, found ? found[2] : (model.mineral && model.mineral[k] ? 'mineral' : 'water')]];
  } else {
    const e = C ? C.elements.find((x) => x.el === of.name) : null;
    if (!e) throw new Error(`No species of the model has any ${of.name}.`);
    terms = e.terms.map(([k, c, where]) => [k, c, where]);
  }
  const transport = !!model.transport;
  const stride = model.stride || 1;
  const nf = transport ? model.fracture : model.cells;
  const mx = model.matrix || null;
  const waterOf = (i) => (transport ? model.shape.water[i] : 1);
  // Each band: a mineral its own, the rest by where they are; the rock one band whatever is in it.
  const bandOf = (k, where) => (where === 'mineral' ? names[k] : { water: 'in the water', exchange: 'on an exchanger',
    surface: 'on a surface', gas: 'in a gas' }[where] || 'in the water');
  // In one order whatever the species': the water, an exchanger, a surface, a gas, the minerals by name, the rock.
  const rank = (b) => ({ 'in the water': 0, 'on an exchanger': 1, 'on a surface': 2, 'in a gas': 3 }[b] ?? 4);
  const bandNames = [...new Set(terms.map(([k, , where]) => bandOf(k, where)))]
    .sort((a, b) => rank(a) - rank(b) || (rank(a) === 4 ? a.localeCompare(b, 'en') : 0));
  if (mx && stride > 1) bandNames.push('in the rock');
  const bands = bandNames.map(() => new Float64Array(n));
  const bandAt = new Map(bandNames.map((b, q) => [b, q]));
  const rockAt = bandAt.has('in the rock') ? bandAt.get('in the rock') : -1;
  for (let i = 0; i < n; i++) {
    const base = i * width;
    const water = rtmWater(model, t[i]);
    for (let cell = 0; cell < nf; cell++) {
      const w = waterOf(cell) * water;
      for (let j = 0; j < stride; j++) {
        const c = cell * stride + j;
        const scale = j === 0 ? w : w * mx.aw * mx.d[j - 1];
        for (const [k, cnt, where] of terms) {
          const v = scale * model.massOf[c * ns + k] * cnt * states[base + c * ns + k];
          if (j === 0) bands[bandAt.get(bandOf(k, where))][i] += v;
          else if (rockAt >= 0) bands[rockAt][i] += v;
        }
      }
    }
  }
  // What crosses each end, positive to the right: in at the left, out at the right; `bare` without the faces' constants.
  const besides = rtmBesides(run);
  const fluxAt = (side, bare = false) => {
    const out = new Float64Array(n);
    if (!transport || !model.faces) return out;
    for (let i = 0; i < n; i++) {
      let v = 0;
      for (const [k, cnt] of terms) {
        const f = model.faces[side][k];
        if (!f) continue;
        let fv = bare ? 0 : rtmFaceConstant(f, t[i]);
        for (const [idx, wt] of f.terms) fv += wt * states[i * width + idx];
        if (besides) fv += besides[side][i * ns + k];
        v += cnt * fv;
      }
      out[i] = v;
    }
    return out;
  };
  const fluxIn = fluxAt('left');
  const fluxOut = fluxAt('right');
  /*
    Where <INFLOW> changes the water at the left end, what came in between
    two stored points is the faces' constants over the stretches between
    them, exactly, and a trapezoid of the rest: the step not spread over the
    interval it falls in.
  */
  const stepsIn = !!(transport && model.faces && terms.some(([k]) => model.faces.left[k] && model.faces.left[k].at));
  const restIn = stepsIn ? fluxAt('left', true) : null;
  const cumIn = new Float64Array(n);
  const cumOut = new Float64Array(n);
  const total = new Float64Array(n);
  const byReactions = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    for (const b of bands) total[i] += b[i];
    if (i > 0) {
      const dt = t[i] - t[i - 1];
      cumIn[i] = cumIn[i - 1] + (stepsIn
        ? 0.5 * (restIn[i] + restIn[i - 1]) * dt
          + terms.reduce((acc, [k, cnt]) => acc + cnt * rtmFaceOver(model.faces.left[k], t[i - 1], t[i]), 0)
        : 0.5 * (fluxIn[i] + fluxIn[i - 1]) * dt);
      cumOut[i] = cumOut[i - 1] + 0.5 * (fluxOut[i] + fluxOut[i - 1]) * dt;
    }
    byReactions[i] = total[i] - total[0] - cumIn[i] + cumOut[i];
  }
  // What holding put in, where a species the sum counts is held in some cell; the reactions then made what is left.
  const w = new Float64Array(ns);
  for (const [k, cnt] of terms) w[k] += cnt;
  const hold = rtmHolding(model, t, states, n, width, w, rtmColumnCells(model));
  let byHolding = null;
  if (hold) {
    byHolding = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      if (hold.complete) {
        byHolding[i] = hold.direct[i];
        byReactions[i] -= hold.direct[i];
      } else {
        byHolding[i] = byReactions[i] - hold.lines[i];
        byReactions[i] = hold.lines[i];
      }
    }
  }
  return { type: 'budget', id: msg.id, of: { kind: of.kind === 'species' ? 'species' : 'element', name: of.name }, transport,
    bands: bandNames.map((name, q) => ({ name, values: bands[q] })), fluxIn, fluxOut, cumIn, cumOut, total, byReactions,
    byHolding, heldBy: hold ? hold.by : [] };
}

/*
  WHAT HOLDING PUT IN. A species held fixed stays at its value because
  whatever the reactions, the relations or the moving water would do to it
  is made up for. Of a budget's sum -- each species weighed by w, its count
  of an element, or 1 for the one species a budget is of -- over `cells`,
  each [model cell, its water]: what the <REACTIONS> lines made of it, held
  species and all (model.lineTermsAt with `held`), summed over the stored
  points, `lines`; and what the lines would have moved of each held species
  the sum counts, where it is held, which the holding made up for -- the
  sum of them since the start `direct`, and each species' over the run in
  `by`, [{ name, put }], the most first.
  Where every held species the sum counts is held everywhere and takes
  part in no relation (`complete`), nothing but the lines moves any of
  them -- the water carries no species held everywhere -- and `direct` is
  all that was made up for, the reactions having made the balance less it,
  the summing's error with them as it always was (rtmBudget). Else what
  holding put in is the balance less `lines`: the relations move an element
  only from one of its species to another and the water only from cell to
  cell, so for an element that is all of it, and for a species all of it
  where the species takes part in no relation. Null where no species the
  sum counts is held in any of the cells.
*/
function rtmHolding(model, t, states, n, width, w, cells) {
  const ns = model.speciesNames.length;
  const heldK = [];
  for (let k = 0; k < ns; k++) {
    if (!w[k]) continue;
    if (cells.some(([cell]) => model.fixedAt[cell * ns + k])) heldK.push(k);
  }
  if (!heldK.length) return null;
  const nl = (model.reactions || []).length;
  const out = new Float64Array(Math.max(nl, 1));
  const bySp = new Float64Array(ns);
  const rate = new Float64Array(n);
  const direct = heldK.map(() => new Float64Array(n));
  if (nl) {
    for (let i = 0; i < n; i++) {
      const c = states.subarray(i * width, (i + 1) * width);
      const water = rtmWater(model, t[i]);
      for (const [cell, cellScale] of cells) {
        const scale = cellScale * water;
        model.lineTermsAt(c, t[i], cell, w, out, true);
        let v = 0;
        for (let l = 0; l < nl; l++) v += out[l];
        rate[i] += scale * v;
        model.linesBySpeciesAt(c, t[i], cell, bySp, true);
        heldK.forEach((k, q) => { if (model.fixedAt[cell * ns + k]) direct[q][i] -= scale * w[k] * bySp[k]; });
      }
    }
  }
  const each = direct.map((r) => rtmSummed(t, n, r));
  const all = new Float64Array(n);
  for (const s of each) for (let i = 0; i < n; i++) all[i] += s[i];
  const inRelation = (k) => (model.equilibria || []).some((eq) => (eq.net || []).some(([s]) => s === k));
  const by = heldK.map((k, q) => ({ name: model.speciesNames[k], put: each[q][n - 1] }))
    .sort((a, b) => Math.abs(b.put) - Math.abs(a.put));
  return { lines: rtmSummed(t, n, rate), direct: all, complete: heldK.every((k) => model.fixed[k] && !inRelation(k)), by };
}

/*
  WHERE AN ELEMENT GOES, over the run and the whole column: from one of its
  species to another, and in and out of the column -- each species weighed
  by its count of the element, by its capacity in its cell and by the
  cell's water, as rtmBudget weighs them. Each <REACTIONS> line's part of
  each species' rate of change (model.lineSpeciesAt), held species and
  all, summed over the stored points -- a line and one written apart that
  undoes it as one, the two netted at each point before they are summed:
  a fast pair moves 1e14 each way where 4 stays, and summed apart the
  rounding of each would be the most of what stays -- what the line took
  of each species and gave to each, the takings sent to the givings in
  proportion; what it took and gave nowhere lost, what it gave and took
  from nowhere made. What the lines did to each species, all of them, is
  netted at each point too, for the balance below. Of
  each species besides, what the column holds more or less of it at the
  end than at the start, and what came in or went out at each end; and
  what is left of its balance once those and the lines are counted: for a
  species held somewhere, what holding put in or took out; for one in a
  relation, what the relations moved, sent from species to species in
  proportion as a line's takings are, together; for any other, the
  summing's error, left out. A pair of species both ways is set against
  itself, the link what moved net; each link keeps the lines that carried
  it, and those that carried some of it back. Nodes the species and the
  ends of the account (`kind` source or sink), links { from, to, value,
  by: [[line, name, amount]], back }.
*/
function rtmFlows(msg) {
  const run = rtmRunFor(msg);
  if (!run) return { type: 'flows', id: msg.id, missing: true };
  const { model, t, states, n, width } = run;
  const names = model.speciesNames;
  const ns = names.length;
  const of = msg.of || {};
  const C = model.composition;
  const el = C && of.kind !== 'species' ? C.elements.find((x) => x.el === of.name) : null;
  if (!el) throw new Error(of.kind === 'species' ? 'Where it goes follows an element through its species: choose an element.'
    : `No species of the model has any ${of.name}.`);
  const cnt = new Float64Array(ns);
  for (const [k, c] of el.terms) cnt[k] += c;
  const ks = [];
  for (let k = 0; k < ns; k++) if (cnt[k]) ks.push(k);
  const nk = ks.length;
  const slot = new Int32Array(ns).fill(-1);
  ks.forEach((k, q) => { slot[k] = q; });
  const transport = !!model.transport;
  const cells = rtmColumnCells(model);
  const rx = model.reactions || [];
  const nl = rx.length;
  // The lines, and the pairs (as rtmLines has them).
  const groups = rtmLinePairs(rx);
  const ng = groups.length;
  const buf = new Float64Array(Math.max(nl * nk, 1));
  // Each group's rate on each species at a point, then every line's together, the last nk of the row.
  const width2 = (ng + 1) * nk;
  let prev = new Float64Array(width2);
  let cur = new Float64Array(width2);
  const A = new Float64Array(width2);
  const first = new Float64Array(nk);
  const last = new Float64Array(nk);
  for (let i = 0; i < n; i++) {
    const c = states.subarray(i * width, (i + 1) * width);
    cur.fill(0);
    const water = rtmWater(model, t[i]);
    for (const [cell, cellScale] of cells) {
      const scale = cellScale * water;
      if (nl) {
        model.lineSpeciesAt(c, t[i], cell, slot, nk, buf);
        for (let q = 0; q < nk; q++) {
          const f = scale * cnt[ks[q]];
          let all = 0;
          for (let g = 0; g < ng; g++) {
            let v = 0;
            for (const l of groups[g]) v += buf[l * nk + q];
            cur[g * nk + q] += f * v;
            all += v;
          }
          cur[ng * nk + q] += f * all;
        }
      }
      if (i === 0) ks.forEach((k, q) => { first[q] += scale * model.massOf[cell * ns + k] * cnt[k] * c[cell * ns + k]; });
      if (i === n - 1) ks.forEach((k, q) => { last[q] += scale * model.massOf[cell * ns + k] * cnt[k] * c[cell * ns + k]; });
    }
    if (i > 0) {
      const dt = t[i] - t[i - 1];
      for (let x = 0; x < width2; x++) A[x] += 0.5 * (cur[x] + prev[x]) * dt;
    }
    [prev, cur] = [cur, prev];
  }
  // What crossed each end, positive into the column at the left and out of it at the right.
  const inLeft = new Float64Array(nk);
  const outRight = new Float64Array(nk);
  const besides = rtmBesides(run);
  if (transport && model.faces) {
    for (const [side, acc] of [['left', inLeft], ['right', outRight]]) {
      ks.forEach((k, q) => {
        const f = model.faces[side] && model.faces[side][k];
        if (!f) return;
        let before = 0;
        // A constant that <INFLOW> steps is taken over each interval exactly, the rest by the trapezoid (rtmBudget).
        for (let i = 0; i < n; i++) {
          let v = f.at ? 0 : f.constant;
          for (const [idx, wt] of f.terms) v += wt * states[i * width + idx];
          if (besides) v += besides[side][i * ns + k];
          v *= cnt[k];
          if (i > 0) acc[q] += 0.5 * (v + before) * (t[i] - t[i - 1]) + (f.at ? cnt[k] * rtmFaceOver(f, t[i - 1], t[i]) : 0);
          before = v;
        }
      });
    }
  }
  const links = new Map();
  const add = (a, b, v, by) => {
    if (!(v > 0)) return;
    const key = `${a}\u0000${b}`;
    let x = links.get(key);
    if (!x) { x = { from: a, to: b, value: 0, by: new Map() }; links.set(key, x); }
    x.value += v;
    if (by !== undefined) x.by.set(by, (x.by.get(by) || 0) + v);
  };
  // A line's, or the relations', takings sent to its givings in proportion: what it took and gave nowhere lost, what it gave from nowhere made.
  const share = (moves, by) => {
    const took = moves.filter(([, v]) => v < 0);
    const gave = moves.filter(([, v]) => v > 0);
    const T = took.reduce((s, [, v]) => s - v, 0);
    const G = gave.reduce((s, [, v]) => s + v, 0);
    const most = Math.max(T, G);
    if (!(most > 0)) return;
    for (const [a, va] of took) {
      for (const [b, vb] of gave) add(names[ks[a]], names[ks[b]], (-va * vb) / most, by);
      if (T > G) add(names[ks[a]], '#lost', (-va * (T - G)) / T, by);
    }
    if (G > T) for (const [b, vb] of gave) add('#made', names[ks[b]], (vb * (G - T)) / G, by);
  };
  const lineNet = A.subarray(ng * nk, (ng + 1) * nk);
  for (let g = 0; g < ng; g++) {
    const moves = [];
    for (let q = 0; q < nk; q++) {
      const v = A[g * nk + q];
      if (v !== 0) moves.push([q, v]);
    }
    share(moves, g);
  }
  const heldSomewhere = (k) => cells.some(([cell]) => model.fixedAt[cell * ns + k]);
  const inRelation = (k) => (model.equilibria || []).some((eq) => (eq.net || []).some(([s]) => s === k));
  const relMoves = [];
  let heldAndRelated = false;
  for (let q = 0; q < nk; q++) {
    const k = ks[q];
    const nm = names[k];
    const rest = (last[q] - first[q]) - inLeft[q] + outRight[q] - lineNet[q];
    if (heldSomewhere(k)) {
      if (inRelation(k)) heldAndRelated = true;
      if (rest > 0) add('#heldIn', nm, rest);
      else add(nm, '#heldOut', -rest);
    } else if (inRelation(k) && rest !== 0) relMoves.push([q, rest]);
    if (inLeft[q] > 0) add('#inLeft', nm, inLeft[q]);
    else add(nm, '#outLeft', -inLeft[q]);
    if (outRight[q] > 0) add(nm, '#outRight', outRight[q]);
    else add('#inRight', nm, -outRight[q]);
    const d = last[q] - first[q];
    if (d > 0) add(nm, '#builtUp', d);
    else add('#drawn', nm, -d);
  }
  share(relMoves, 'relations');
  // Each pair of species both ways set against itself.
  const net = [];
  const seen = new Set();
  for (const [key, x] of links) {
    if (seen.has(key)) continue;
    seen.add(key);
    const backKey = `${x.to}\u0000${x.from}`;
    const y = links.get(backKey);
    if (y) seen.add(backKey);
    const v = x.value - (y ? y.value : 0);
    const [fwd, rev] = v >= 0 ? [x, y] : [y, x];
    const lineOf = (by) => {
      if (by === 'relations') return [null, 'the relations, together'];
      const ls = groups[by];
      const one = rx[ls[0]];
      return ls.length === 1 ? [String(one.line), one.name || one.text]
        : [ls.map((l) => rx[l].line).join(', '), (one.eq || one.name).replace('=>', '<=>')];
    };
    const list = (z) => (z ? [...z.by].map(([by, amt]) => [...lineOf(by), amt]).sort((a, b) => b[2] - a[2]) : []);
    net.push({ from: fwd.from, to: fwd.to, value: Math.abs(v), by: list(fwd), back: list(rev) });
  }
  const top = net.reduce((m, x) => Math.max(m, x.value), 0);
  const kept = net.filter((x) => x.value > 1e-12 * top).sort((a, b) => b.value - a.value);
  const ends = { '#heldIn': 'source', '#inLeft': 'source', '#inRight': 'source', '#made': 'source', '#drawn': 'source',
    '#heldOut': 'sink', '#outLeft': 'sink', '#outRight': 'sink', '#lost': 'sink', '#builtUp': 'sink' };
  const used = new Set(kept.flatMap((x) => [x.from, x.to]));
  const nodes = [...used].map((key) => ({ key, kind: ends[key] || 'species' }));
  return { type: 'flows', id: msg.id, of: { kind: 'element', name: of.name }, transport, nodes, links: kept, heldAndRelated,
    held: ks.filter(heldSomewhere).map((k) => names[k]) };
}

/*
  WHAT HOLDING PUT IN AT ONE CELL, species by species, for the table of
  every species: of each species held in model cell `at`, what the
  <REACTIONS> lines would have moved of it there over the run, made up for
  by the holding -- put, positive where they took more of it than they
  made. All of what was made up for (`whole`) where nothing else moves it:
  no relation it takes part in, and no water carrying it in or out, as
  none does a species held everywhere.
*/
function rtmHeld(msg) {
  const run = rtmRunFor(msg);
  if (!run) return { type: 'held', id: msg.id, missing: true };
  const { model, t, states, n, width } = run;
  const ns = model.speciesNames.length;
  const cell = Number(msg.at);
  if (!(Number.isInteger(cell) && cell >= 0 && cell < model.cells)) throw new Error(`The model has no cell ${msg.at}.`);
  const ks = [];
  for (let k = 0; k < ns; k++) if (model.fixedAt[cell * ns + k]) ks.push(k);
  const inRelation = (k) => (model.equilibria || []).some((eq) => (eq.net || []).some(([s]) => s === k));
  const rate = ks.map(() => new Float64Array(n));
  const bySp = new Float64Array(ns);
  if (ks.length && (model.reactions || []).length) {
    for (let i = 0; i < n; i++) {
      model.linesBySpeciesAt(states.subarray(i * width, (i + 1) * width), t[i], cell, bySp, true);
      ks.forEach((k, q) => { rate[q][i] = -bySp[k]; });
    }
  }
  const held = ks.map((k, q) => {
    let put = 0;
    for (let i = 1; i < n; i++) put += 0.5 * (rate[q][i] + rate[q][i - 1]) * (t[i] - t[i - 1]);
    const moves = model.transport && model.mobile && model.mobile[k] && !model.fixed[k];
    return { name: model.speciesNames[k], put, whole: !inRelation(k) && !moves };
  });
  return { type: 'held', id: msg.id, at: cell, held };
}

/*
  WHAT EACH REACTION MADE AND TOOK of what a budget is of: each <REACTIONS>
  line's part of the rate of change the derivative gives it
  (model.lineTermsAt) at each stored point -- over the whole column, each
  model cell weighed by its water as rtmBudget weighs it, or in one model
  cell, a kilogram of its water -- what it made apart from what it took,
  cell by cell, each summed over the stored points by the trapezoidal rule,
  none at the start, as the budget sums what crosses the ends. Over the
  column the lines' parts together are what the budget counts the
  reactions as having made, but for what the relations moved, held or as
  fast pairs, and the summing's error. A line and one written apart that
  undoes it -- the same species, each coefficient the other way, neither
  on the inventory -- count as one pair, what the two do net: a fast
  equilibrium written as two lines would otherwise make and take far more
  than ever happens, and hide what does. Only what moves any of it is sent.
*/
function rtmLines(msg) {
  const run = rtmRunFor(msg);
  if (!run) return { type: 'lines', id: msg.id, missing: true };
  const { model, t, states, n, width } = run;
  const of = msg.of || {};
  // Each species by its count of the element, or the one species.
  const w = rtmCountsOf(model, of);
  const rx = model.reactions || [];
  const nl = rx.length;
  const transport = !!model.transport;
  // Where: the whole column, each model cell with its water, or one model cell.
  const column = msg.at === undefined || msg.at === 'column';
  let cells;
  if (column) cells = rtmColumnCells(model);
  else {
    const c = Number(msg.at);
    if (!(Number.isInteger(c) && c >= 0 && c < model.cells)) throw new Error(`The model has no cell ${msg.at}.`);
    cells = [[c, 1]];
  }
  // The lines, and the pairs: each line that undoes one before it, written apart, joins it.
  const groups = rtmLinePairs(rx);
  const ng = groups.length;
  const made = Array.from({ length: ng }, () => new Float64Array(n));
  const taken = Array.from({ length: ng }, () => new Float64Array(n));
  const out = new Float64Array(nl);
  for (let i = 0; i < n; i++) {
    const c = states.subarray(i * width, (i + 1) * width);
    for (const [cell, scale] of cells) {
      // Held species and all: what a line takes of one, the holding makes up for, and the line moves it none the less.
      model.lineTermsAt(c, t[i], cell, w, out, true);
      for (let g = 0; g < ng; g++) {
        const ls = groups[g];
        const v = scale * (ls.length === 1 ? out[ls[0]] : out[ls[0]] + out[ls[1]]);
        if (v > 0) made[g][i] += v;
        else if (v < 0) taken[g][i] += v;
      }
    }
  }
  const lines = [];
  for (let g = 0; g < ng; g++) {
    if (!made[g].some((v) => v !== 0) && !taken[g].some((v) => v !== 0)) continue;
    const ls = groups[g];
    const first = rx[ls[0]];
    // A pair by the first of its lines, both ways.
    const name = ls.length === 1 ? first.name || first.text : (first.eq || first.name).replace('=>', '<=>');
    lines.push({ index: ls[0], lines: ls.map((l) => rx[l].line), name, made: made[g], taken: taken[g],
      madeCum: rtmSummed(t, n, made[g]), takenCum: rtmSummed(t, n, taken[g]) });
  }
  return { type: 'lines', id: msg.id, of: { kind: of.kind === 'species' ? 'species' : 'element', name: of.name },
    at: column ? 'column' : Number(msg.at), transport, n, nlines: nl, lines };
}

/*
  WHAT THE RELATIONS MOVED, relation by relation, over the whole column. Of
  every species that is an amount -- not the electron or a potential, nor
  one held fixed in every cell, whatever the relations want of which the
  holding gives -- what the budget counts the reactions as having made (as
  rtmBudget has it: what the column holds now less what it held at the
  start and what came in, plus what went out) less what the <REACTIONS>
  lines made of it (model.linesBySpeciesAt, summed over the stored points)
  is what the relations moved of it. Each relation's extent follows through
  their stoichiometry, read off a species of its own, each relation making
  a species no other makes; what does not fit is the summing's error, each
  species' own. Worked out once a run (rtmRelationsSolve), then weighed
  for the budget asked for: a relation's part is its extent times what it
  makes of the budget's species, or of its element in them.
*/
let rtmRelKept = null;
function rtmRelationsSolve(run) {
  if (rtmRelKept && rtmRelKept.run === run) return rtmRelKept;
  const { model, t, states, n, width } = run;
  const ns = model.speciesNames.length;
  const sl = model.speciesList || [];
  const eqs = model.equilibria || [];
  const ne = eqs.length;
  const transport = !!model.transport;
  const nc = model.cells;
  const fixedEverywhere = (k) => {
    for (let c = 0; c < nc; c++) if (!model.fixedAt[c * ns + k]) return false;
    return true;
  };
  const rows = [];
  for (let k = 0; k < ns; k++) if (!(sl[k] && (sl[k].electron || sl[k].potential)) && !fixedEverywhere(k)) rows.push(k);
  const rowOf = new Int32Array(ns).fill(-1);
  rows.forEach((k, q) => { rowOf[k] = q; });
  const nr = rows.length;
  const cells = rtmColumnCells(model);
  // What the column holds of each species, what crosses each end, and what the lines move of it, at each stored point.
  const held = new Float64Array(n * ns);
  const fin = new Float64Array(n * ns);
  const fout = new Float64Array(n * ns);
  const byLines = new Float64Array(n * ns);
  const buf = new Float64Array(ns);
  // A constant that <INFLOW> steps is left out here and taken over each interval exactly below (rtmBudget).
  const besides = rtmBesides(run);
  const faceFlux = (side, i, k) => {
    const f = transport && model.faces ? model.faces[side][k] : null;
    if (!f) return 0;
    let v = f.at ? 0 : f.constant;
    for (const [idx, wt] of f.terms) v += wt * states[i * width + idx];
    return besides ? v + besides[side][i * ns + k] : v;
  };
  const leftFace = (k) => (transport && model.faces ? model.faces.left[k] : null);
  for (let i = 0; i < n; i++) {
    const c = states.subarray(i * width, (i + 1) * width);
    const water = rtmWater(model, t[i]);
    for (const [cell, cellScale] of cells) {
      const scale = cellScale * water;
      for (let k = 0; k < ns; k++) held[i * ns + k] += scale * model.massOf[cell * ns + k] * c[cell * ns + k];
      if (model.linesBySpeciesAt) {
        model.linesBySpeciesAt(c, t[i], cell, buf);
        for (let k = 0; k < ns; k++) byLines[i * ns + k] += scale * buf[k];
      }
    }
    for (let k = 0; k < ns; k++) {
      fin[i * ns + k] = faceFlux('left', i, k);
      fout[i * ns + k] = faceFlux('right', i, k);
    }
  }
  // What the relations moved of each species since the start.
  const moved = new Float64Array(n * nr);
  const cumIn = new Float64Array(ns);
  const cumOut = new Float64Array(ns);
  const cumLines = new Float64Array(ns);
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      const dt = t[i] - t[i - 1];
      for (let k = 0; k < ns; k++) {
        const a = i * ns + k;
        const z = a - ns;
        cumIn[k] += 0.5 * (fin[a] + fin[z]) * dt;
        const lf = leftFace(k);
        if (lf && lf.at) cumIn[k] += rtmFaceOver(lf, t[i - 1], t[i]);
        cumOut[k] += 0.5 * (fout[a] + fout[z]) * dt;
        cumLines[k] += 0.5 * (byLines[a] + byLines[z]) * dt;
      }
    }
    for (let q = 0; q < nr; q++) {
      const k = rows[q];
      moved[i * nr + q] = held[i * ns + k] - held[k] - cumIn[k] + cumOut[k] - cumLines[k];
    }
  }
  /*
    The relations' stoichiometry through those species, A (nr x ne). Each
    relation's extent is read off one species of its own: the one fewest
    relations share -- the species it defines, mostly -- chosen column by
    column as Gaussian elimination would pivot, so that the extents are the
    run's wherever no two relations' moves can stand in for each other. Read
    so, a relation's extent rests on its own species' balance, and a shared
    species' summing error stays in its own budget instead of spreading to
    small relations through a least-squares fit.
  */
  const A = Array.from({ length: nr }, () => new Float64Array(ne));
  eqs.forEach((eq, j) => { for (const [k, cnt] of eq.net) if (rowOf[k] >= 0) A[rowOf[k]][j] += cnt; });
  const count = A.map((row) => row.reduce((s, v) => s + (v !== 0 ? 1 : 0), 0));
  const W = A.map((row) => Float64Array.from(row));
  const used = new Uint8Array(nr);
  const pivots = [];
  let determined = ne > 0 && ne <= nr;
  for (let j = 0; determined && j < ne; j++) {
    let colMax = 0;
    for (let q = 0; q < nr; q++) if (!used[q]) colMax = Math.max(colMax, Math.abs(W[q][j]));
    let best = -1;
    for (let q = 0; q < nr; q++) {
      if (used[q] || !(Math.abs(W[q][j]) > 1e-10 * colMax)) continue;
      if (best < 0 || count[q] < count[best] || (count[q] === count[best] && Math.abs(W[q][j]) > Math.abs(W[best][j]))) best = q;
    }
    if (best < 0) { determined = false; break; }
    used[best] = 1;
    pivots.push(best);
    for (let q = 0; q < nr; q++) {
      if (used[q] || W[q][j] === 0) continue;
      const f = W[q][j] / W[best][j];
      for (let jj = j; jj < ne; jj++) W[q][jj] -= f * W[best][jj];
    }
  }
  // The square system of those species, LU with partial pivoting once, solved at each stored point.
  const xi = new Float64Array(n * ne);
  if (determined) {
    const S = pivots.map((q) => Float64Array.from(A[q]));
    const perm = Int32Array.from({ length: ne }, (_, i) => i);
    for (let k = 0; k < ne; k++) {
      let p = k;
      for (let i = k + 1; i < ne; i++) if (Math.abs(S[i][k]) > Math.abs(S[p][k])) p = i;
      if (p !== k) { [S[p], S[k]] = [S[k], S[p]]; [perm[p], perm[k]] = [perm[k], perm[p]]; }
      for (let i = k + 1; i < ne; i++) {
        const f = S[i][k] / S[k][k];
        S[i][k] = f;
        for (let jj = k + 1; jj < ne; jj++) S[i][jj] -= f * S[k][jj];
      }
    }
    const y = new Float64Array(ne);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < ne; k++) {
        let v = moved[i * nr + pivots[perm[k]]];
        for (let jj = 0; jj < k; jj++) v -= S[k][jj] * y[jj];
        y[k] = v;
      }
      for (let k = ne - 1; k >= 0; k--) {
        let v = y[k];
        for (let jj = k + 1; jj < ne; jj++) v -= S[k][jj] * xi[i * ne + jj];
        xi[i * ne + k] = v / S[k][k];
      }
    }
  }
  rtmRelKept = { run, rows, rowOf, xi, moved, determined, ne, nr };
  return rtmRelKept;
}

function rtmRelations(msg) {
  const run = rtmRunFor(msg);
  if (!run) return { type: 'relations', id: msg.id, missing: true };
  const { model, n } = run;
  const of = msg.of || {};
  const w = rtmCountsOf(model, of);
  const S = rtmRelationsSolve(run);
  const eqs = model.equilibria || [];
  // What the relations moved of it all together, and each one's part where they can be told apart.
  const together = new Float64Array(n);
  for (let q = 0; q < S.nr; q++) {
    const wk = w[S.rows[q]];
    if (!wk) continue;
    for (let i = 0; i < n; i++) together[i] += wk * S.moved[i * S.nr + q];
  }
  const relations = [];
  if (S.determined) {
    eqs.forEach((eq, j) => {
      let wn = 0;
      for (const [k, cnt] of eq.net) if (S.rowOf[k] >= 0) wn += w[k] * cnt;
      if (wn === 0) return;
      const part = new Float64Array(n);
      let any = false;
      for (let i = 0; i < n; i++) {
        part[i] = wn * S.xi[i * S.ne + j];
        if (part[i] !== 0) any = true;
      }
      if (any) relations.push({ index: j, line: eq.line, name: eq.eqn || `relation ${j + 1}`, part });
    });
  }
  return { type: 'relations', id: msg.id, of: { kind: of.kind === 'species' ? 'species' : 'element', name: of.name }, n,
    nrel: eqs.length, determined: S.determined, relations, together };
}

/**
 * One water of a run as PHREEQC lists it: the stored point `index` in cell
 * `cell` -- each species' ln of its activity coefficient, every quantity of
 * the model there, and each phase's log IAP and log K (model.listingAt).
 */
function rtmListing(msg) {
  const run = rtmRunFor(msg);
  if (!run) return { type: 'listing', id: msg.id, missing: true };
  const { model, t, states, width } = run;
  const c = states.subarray(msg.index * width, (msg.index + 1) * width);
  const got = model.listingAt(c, t[msg.index], msg.cell);
  return { type: 'listing', id: msg.id, index: msg.index, cell: msg.cell, lnG: got.lnG, values: got.values, phases: got.phases,
    tc: got.tc };
}

/*
  DIAGRAMS: the water of one cell -- as the model starts it, or as the run
  left it -- held at each point of a range of pH, pe or Eh, a species'
  activity, a cation's activity over the hydrogen ion's, or an element's
  total, or of two such ranges, and speciated there by the
  model's own relations (RtmModel.speciate), as PhreePlot does with
  PHREEQC's. Each point starts from the one before it, the grid walked to and
  fro so that the one before is always beside it, and from the water itself
  where that does not settle. An activity is held through the concentration
  that gives it, the activity coefficient taken again from the speciation
  until it stops moving. Returns each point's concentrations in that cell and
  every quantity of the model there; a point that did not settle is NaN.
*/
const RTM_DIAGRAM_KINDS = { pH: 'pH', pe: 'pe', Eh: 'Eh', la: 'log activity', ratio: 'log activity ratio', tot: 'log total' };

/**
 * Whether species k is dissolved in the water: the activity model's solute, or without one what is no mineral, gas or
 * site -- the model an exchanger or a surface makes for itself without ACTIVITY, kind none, being none.
 */
function rtmSolute(model, k) {
  const sp = model.speciesList[k];
  return model.act && model.act.kind !== 'none' ? !!model.act.solute[k] : !(sp.mineral || sp.exchange || sp.exchanger || sp.electron || sp.surface
    || sp.potential || sp.gas || sp.name === 'H2O');
}

/**
 * The species an element's total is set through on a diagram: dissolved, and made of it and H and O alone -- Zn+2 and
 * ZnOH+, not ZnCl+ nor a surface's Hfo_sOZn+ -- so that what else holds it, a surface's sites or the chloride of ZnCl+,
 * stays as it is (RtmModel.speciate adds it as the most of them in the water).
 */
function rtmElementVia(model, el) {
  const els = (model.composition && model.composition.elements) || [];
  const others = new Set();
  for (const e of els) if (e.el !== el) for (const [k] of e.terms) others.add(k);
  const own = els.find((e) => e.el === el);
  return own ? own.terms.filter(([k, , where]) => where === 'water' && !others.has(k)).map(([k]) => k) : [];
}

/** One axis of a diagram: what it holds, and its values from `from` to `to` in `n` steps. */
function rtmDiagramAxis(model, ax) {
  const ns = model.speciesNames.length;
  // Its values given outright -- a fit's, the values a table measured at -- or from and to in n points.
  const given = !!ax.values;
  const values = given ? Float64Array.from(ax.values)
    : Float64Array.from({ length: ax.n }, (_, i) => (ax.n === 1 ? ax.from : ax.from + ((ax.to - ax.from) * i) / (ax.n - 1)));
  if (given ? !(values.length >= 1 && values.every(Number.isFinite))
    : !(ax.n >= 2 && ax.n <= 400) || !Number.isFinite(ax.from) || !Number.isFinite(ax.to) || ax.from === ax.to) {
    throw new Error(`${RTM_DIAGRAM_KINDS[ax.kind] || ax.kind}: from and to two different numbers, and from 2 to 400 points.`);
  }
  const solute = (k) => rtmSolute(model, k);
  if (ax.kind === 'pH') {
    const k = model.speciesNames.indexOf('H+');
    if (k < 0 || !solute(k)) throw new Error('A pH is the activity of H+, and the model has no H+ in its water.');
    return { kind: 'pH', k, values, sign: -1 };
  }
  // An Eh is the electron's pe in volts: held at the pe it is at the water's temperature (RtmModel.ehPerPe).
  if (ax.kind === 'pe' || ax.kind === 'Eh') {
    if (!(model.electron >= 0)) throw new Error(`A${ax.kind === 'Eh' ? 'n Eh' : ' pe'} is the electron's, and the model has none: e- electron.`);
    return { kind: ax.kind, k: model.electron, values, sign: -1 };
  }
  if (ax.kind === 'la') {
    const k = model.speciesNames.indexOf(ax.species);
    if (k < 0 || !solute(k)) throw new Error(`log a(${ax.species}): it is no species dissolved in the water.`);
    return { kind: 'la', k, values, sign: 1, species: ax.species };
  }
  /*
    log a(X)/a(H+)^z, X a cation of charge z, as the axes of Garrels and
    Christ's silicate diagrams are: X held at the activity that gives the
    ratio over the H+ there -- the pH of the other axis, or the water's,
    held where it has it.
  */
  if (ax.kind === 'ratio') {
    const k = model.speciesNames.indexOf(ax.species);
    const h = model.speciesNames.indexOf('H+');
    if (k < 0 || !solute(k)) throw new Error(`log a(${ax.species})/a(H+): it is no species dissolved in the water.`);
    if (h < 0 || !solute(h)) throw new Error('An activity ratio is over the activity of H+, and the model has no H+ in its water.');
    const z = RtmModel.chargeOf(ax.species);
    if (!(z > 0) || k === h) throw new Error(`log a(${ax.species})/a(H+): a ratio is a cation's, over H+ to the power of its charge.`);
    return { kind: 'ratio', k, z, values, sign: 1, species: ax.species };
  }
  if (ax.kind === 'tot') {
    const comp = (model.composition && model.composition.elements || []).find((e) => e.el === ax.species);
    if (!comp) throw new Error(`The total of ${ax.species}: no species of the model has any.`);
    const weights = new Float64Array(ns);
    for (const [k, n] of comp.terms) weights[k] = n;
    return { kind: 'tot', weights, values, name: ax.species, via: rtmElementVia(model, ax.species) };
  }
  throw new Error(`"${ax.kind}" is no axis of a diagram: pH, pe, Eh, la, ratio or tot.`);
}

/**
 * What a diagram holds and how a point of it settles, shared by the grid and
 * by the boundaries found between its points: the model, the water it starts
 * from, the axes and the species held. Null where it is of a run that is not
 * kept, which the page then sends.
 */
function rtmDiagramSetup(msg) {
  let model;
  let base;
  let t = 0;
  if (msg.at === 'end') {
    const run = rtmRunFor(msg);
    if (!run) return null;
    model = run.model;
    t = run.t[run.n - 1];
    base = Float64Array.from(run.states.subarray((run.n - 1) * run.width, run.n * run.width));
  } else {
    // A fit's model, compiled already with the numbers it is trying; else the text's.
    model = msg.model || (rtmKept && rtmKept.text === msg.text ? rtmKept.model : RtmModel.compile(msg.text));
    const y0 = model.initialState();
    base = Float64Array.from(model.toConcentrations ? model.toConcentrations(y0) : y0);
  }
  if (!model.equilibria || !model.equilibria.length) {
    throw new Error('The model has no relations in <EQUILIBRIUM>: a diagram is its water speciated by them, and there are none.');
  }
  const ns = model.speciesNames.length;
  const cell = msg.cell;
  if (!(Number.isInteger(cell) && cell >= 0 && cell < model.cells)) throw new Error(`There is no cell ${cell}.`);
  const b = cell * ns;
  const axes = msg.axes.map((ax) => rtmDiagramAxis(model, ax));
  if (axes.length === 2 && ((axes[0].k !== undefined && axes[0].k === axes[1].k)
    || (axes[0].kind === 'tot' && axes[1].kind === 'tot'))) {
    throw new Error('The two axes hold the same thing, or two totals: give them one each.');
  }
  // Held: the model's fixed species, and what an axis holds at an activity.
  const held = Array.from({ length: ns }, (_, k) => !!(model.fixed && model.fixed[k]));
  for (const ax of axes) if (ax.kind !== 'tot') held[ax.k] = true;
  const totAxis = axes.findIndex((ax) => ax.kind === 'tot');
  /*
    The water at saturation with a phase, or with each of several: the
    phase's first element, H and O aside -- gibbsite's aluminium, calcite's
    calcium -- set at every point to the total at which the phase's
    saturation index is the one asked, 0 unless given, as PHREEQC's SOLUTION
    sets an element by a phase ("Al 1 Gibbsite 0"). Against one thing
    varied, which is not a total and holds nothing of that element.
  */
  let sat = null;
  if (msg.sat && msg.sat.length) {
    if (axes.length !== 1) throw new Error('A water at saturation is drawn against one thing varied, not two.');
    if (totAxis >= 0) throw new Error('A total varied cannot be set by a saturation as well: vary the pH, the pe, an Eh or an activity.');
    const els = (model.composition && model.composition.elements) || [];
    const phases = model.quantities.filter((q) => q.key.startsWith('SI(')).map((q) => q.key.slice(3, -1));
    sat = msg.sat.map((s) => {
      const q = model.quantities.findIndex((x) => x.key === `SI(${s.phase})`);
      if (q < 0) {
        throw new Error(`${s.phase}: the model has no phase of that name. Its phases: `
          + `${phases.join(', ') || 'none -- give one in <PHASES>'}.`);
      }
      const makeup = model.quantities[q].makeup || {};
      const el = Object.keys(makeup).find((e) => els.some((c) => c.el === e));
      if (!el) throw new Error(`${s.phase}: nothing it is made of, H and O aside, has a total in the water to set.`);
      const weights = new Float64Array(ns);
      for (const [k, n] of els.find((c) => c.el === el).terms) weights[k] = n;
      if (axes[0].k !== undefined && weights[axes[0].k]) {
        throw new Error(`${s.phase}: its ${el} is held by what is varied, which leaves no total of it to set. Vary something else.`);
      }
      const si = s.si === undefined || s.si === null || s.si === '' ? 0 : Number(s.si);
      if (!Number.isFinite(si)) throw new Error(`${s.phase}: the saturation index to hold it at is a number.`);
      return { phase: s.phase, si, q, el, n: makeup[el], weights, via: rtmElementVia(model, el) };
    });
  }
  /*
    A total varied without the pH: the pH held where the water has it, as
    PHREEQC's SOLUTION holds the pH it is given. Left to itself, the element
    would come in as whichever species its conserved total is kept in, and
    the pH would go with that choice, which is no choice of the reader's. An
    activity ratio without the pH holds it there too: the ratio is over it.
  */
  const holds = axes.map((ax, a) => ({ ax, a }));
  let pHHeld = null;
  const iH = model.speciesNames.indexOf('H+');
  if (model.thermoAt) model.thermoAt(t);
  // Volts to a pe, at the cell's temperature as the water is taken.
  const ehPe = RtmModel.ehPerPe((model.temperatures ? model.temperatures(t)[cell] : 25) + 273.15);
  const pHAxis = axes.findIndex((ax) => ax.kind === 'pH');
  // A pH asked for, where nothing varied is the pH: held there, as PHREEQC's SOLUTION holds the pH it is given.
  if (msg.pHAt !== undefined && msg.pHAt !== null) {
    if (pHAxis >= 0) throw new Error('The pH is what is varied: it cannot be held as well.');
    if (!(iH >= 0 && rtmSolute(model, iH))) throw new Error('A pH held is the activity of H+, and the model has no H+ in its water.');
    if (!Number.isFinite(msg.pHAt)) throw new Error('The pH to hold the water at is a number.');
    pHHeld = msg.pHAt;
    held[iH] = true;
    holds.push({ ax: { kind: 'pH', k: iH }, a: -1 });
  } else if ((totAxis >= 0 || sat || axes.some((ax) => ax.kind === 'ratio')) && pHAxis < 0 && iH >= 0 && rtmSolute(model, iH) && !held[iH]) {
    const g0 = new Float64Array(ns);
    if (model.act) RtmModel.activityAt(model.act, base, b, g0, new Float64Array(ns), cell);
    pHHeld = -(Math.log(base[b + iH]) + g0[iH]) / Math.LN10;
    held[iH] = true;
    holds.push({ ax: { kind: 'pH', k: iH }, a: -1 });
  }
  const lnG = new Float64Array(ns);
  const lnD = new Float64Array(ns);
  /*
    The water y (every cell; this one is speciated) held at vals, from each
    held species' ln gamma as lnGamma has it: both are moved to the answer.
    False where it does not settle. total: an element's total to set, in
    place of a total axis's -- a saturation's.
  */
  const settle = (y, vals, lnGamma, total) => {
    for (let it = 0; it < 40; it++) {
      holds.forEach(({ ax, a }, h) => {
        const v = a >= 0 ? vals[a] : pHHeld;
        if (ax.kind === 'pe') y[b + ax.k] = 10 ** -v;
        else if (ax.kind === 'Eh') y[b + ax.k] = 10 ** -(v / ehPe);
        else if (ax.kind === 'pH') y[b + ax.k] = 10 ** -v * Math.exp(-lnGamma[h]);
        else if (ax.kind === 'la') y[b + ax.k] = 10 ** v * Math.exp(-lnGamma[h]);
        else if (ax.kind === 'ratio') y[b + ax.k] = 10 ** (v - ax.z * (pHAxis >= 0 ? vals[pHAxis] : pHHeld)) * Math.exp(-lnGamma[h]);
      });
      const r = RtmModel.speciate(model, y, { fixed: held, cells: [cell], t,
        total: total || (totAxis >= 0 ? { weights: axes[totAxis].weights, value: 10 ** vals[totAxis], name: axes[totAxis].name,
          via: axes[totAxis].via } : undefined) });
      if (!r.cells.length || !r.cells[0].converged) return false;
      y.set(r.y.subarray(b, b + ns), b);
      if (!model.act) return true;
      RtmModel.activityAt(model.act, y, b, lnG, lnD, cell);
      let moved = 0;
      holds.forEach(({ ax }, h) => {
        if (ax.kind !== 'pH' && ax.kind !== 'la' && ax.kind !== 'ratio') return;
        moved = Math.max(moved, Math.abs(lnG[ax.k] - lnGamma[h]));
        lnGamma[h] = lnG[ax.k];
      });
      if (moved < 1e-11) return true;
    }
    return false;
  };
  /** Each held species' ln gamma in the water y: where a point near it starts. */
  const gammas = (y) => {
    const out = holds.map(() => 0);
    if (!model.act) return out;
    RtmModel.activityAt(model.act, y, b, lnG, lnD, cell);
    holds.forEach(({ ax }, h) => { if (ax.kind === 'pH' || ax.kind === 'la' || ax.kind === 'ratio') out[h] = lnG[ax.k]; });
    return out;
  };
  return { model, base, t, b, cell, ns, axes, holds, pHHeld, settle, gammas, ehPe, sat };
}

/*
  A WATER AT SATURATION with each phase asked, at every point of the one
  thing varied: the phase's element set to the total at which its
  saturation index is the one asked. The index rises with the log of that
  total, n to one where the element's species keep their shares -- n the
  phase's count of it -- so Newton in the log total, its slope n at first
  and then the last two tries', gets there in a few speciations. Each point
  starts from the one before, then from the water itself. One that cannot
  be settled -- the total out of 1e-30 to 100 mol/kgw, or a speciation
  that does not settle -- is left blank. The reply is a diagram's of one
  thing varied, the waters of the first phase as its own, and each phase's
  waters, quantities and totals in sat.
*/
function rtmDiagramSat(S, msg, post) {
  const { model, base, t, b, cell, ns, axes, holds, pHHeld, settle } = S;
  const n1 = axes[0].values.length;
  const nq = model.quantities.length;
  const which = Int32Array.from({ length: nq }, (_, q) => q);
  const qOut = new Float64Array(nq);
  const one = new Float64Array(1);
  const npts = n1 * S.sat.length;
  let done = 0;
  let lastReport = Date.now();
  const out = S.sat.map((ph) => {
    const states = new Float64Array(n1 * ns).fill(NaN);
    const quant = new Float64Array(n1 * nq).fill(NaN);
    const total = new Float64Array(n1).fill(NaN);
    const only = Int32Array.of(ph.q);
    const siOf = (y) => { model.quantitiesAt(y, t, cell, only, one); return one[0]; };
    const totalOf = (y) => {
      let v = 0;
      for (let k = 0; k < ns; k++) if (ph.weights[k]) v += ph.weights[k] * y[b + k];
      return v;
    };
    // One try: the water from y0, the element at 10^L, settled; its index less the one asked.
    const tryAt = (y0, g0, vals, L) => {
      const y = Float64Array.from(y0);
      const g = g0.slice();
      let ok = false;
      try { ok = settle(y, vals, g, { weights: ph.weights, value: 10 ** L, name: ph.el, via: ph.via }); } catch (e) { ok = false; }
      if (!ok) return null;
      const f = siOf(y) - ph.si;
      return Number.isFinite(f) ? { y, g, L, f } : null;
    };
    const solve = (y0, g0, vals) => {
      const T0 = totalOf(y0);
      let a = T0 > 0 ? tryAt(y0, g0, vals, Math.log10(T0)) : null;
      if (!a) a = tryAt(y0, g0, vals, -6);
      if (!a) return null;
      let slope = ph.n || 1;
      for (let it = 0; it < 60 && Math.abs(a.f) > 1e-10; it++) {
        let step = Math.max(-4, Math.min(4, -a.f / slope));
        let c = null;
        for (let h = 0; h < 12 && !c; h++, step /= 2) {
          const L = a.L + step;
          if (L >= -30 && L <= 2) c = tryAt(a.y, a.g, vals, L);
        }
        if (!c) return null;
        const s = (c.f - a.f) / (c.L - a.L);
        if (Number.isFinite(s) && s > 0) slope = s;
        a = c;
      }
      // To 1e-10 where it gets there; within 1e-8, the noise of an activity model's own settling, it is taken.
      return Math.abs(a.f) <= 1e-8 ? a : null;
    };
    let failed = 0;
    let cur = Float64Array.from(base);
    let lnGamma = holds.map(() => 0);
    for (let i = 0; i < n1; i++) {
      const vals = [axes[0].values[i], 0];
      let a = solve(cur, lnGamma, vals);
      if (!a) a = solve(Float64Array.from(base), holds.map(() => 0), vals);
      if (a) {
        cur = a.y;
        lnGamma = a.g;
        states.set(a.y.subarray(b, b + ns), i * ns);
        model.quantitiesAt(a.y, t, cell, which, qOut);
        quant.set(qOut, i * nq);
        total[i] = 10 ** a.L;
      } else failed++;
      done++;
      if (post && Date.now() - lastReport > 250) {
        lastReport = Date.now();
        post({ type: 'progress', id: msg.id, frac: done / npts, done, npts });
      }
    }
    return { phase: ph.phase, si: ph.si, el: ph.el, n: ph.n, total, states, quant, failed };
  });
  return { type: 'diagram', id: msg.id, n1, n2: 1, x: axes[0].values, y: null, ns, species: model.speciesNames,
    states: out[0].states, nq, keys: model.quantities.map((q) => q.key), quant: out[0].quant,
    failed: out.reduce((acc, o) => acc + o.failed, 0), t, cell, pHHeld, sat: out };
}

function rtmDiagram(msg, post) {
  const S = rtmDiagramSetup(msg);
  if (!S) return { type: 'diagram', id: msg.id, missing: true };
  if (S.sat) return rtmDiagramSat(S, msg, post);
  const { model, base, t, b, cell, ns, axes, holds, pHHeld, settle } = S;
  const n1 = axes[0].values.length;
  const n2 = axes[1] ? axes[1].values.length : 1;
  const npts = n1 * n2;
  const nq = model.quantities.length;
  const which = Int32Array.from({ length: nq }, (_, q) => q);
  const states = new Float64Array(npts * ns).fill(NaN);
  const quant = new Float64Array(npts * nq).fill(NaN);
  const qOut = new Float64Array(nq);
  // Each held species' ln gamma, carried from point to point.
  const lnGamma = holds.map(() => 0);
  let failed = 0;
  let cur = Float64Array.from(base);
  let done = 0;
  let lastReport = Date.now();
  for (let j = 0; j < n2; j++) {
    for (let step = 0; step < n1; step++) {
      // To and fro: the point before is always beside this one.
      const i = j % 2 ? n1 - 1 - step : step;
      const p = j * n1 + i;
      const vals = [axes[0].values[i], axes[1] ? axes[1].values[j] : 0];
      let y = Float64Array.from(cur);
      let ok = false;
      try { ok = settle(y, vals, lnGamma); } catch (e) { ok = false; }
      if (!ok) {
        y = Float64Array.from(base);
        lnGamma.fill(0);
        try { ok = settle(y, vals, lnGamma); } catch (e) { ok = false; }
      }
      if (ok) {
        cur = y;
        states.set(y.subarray(b, b + ns), p * ns);
        model.quantitiesAt(y, t, cell, which, qOut);
        quant.set(qOut, p * nq);
      } else failed++;
      done++;
      if (post && Date.now() - lastReport > 250) {
        lastReport = Date.now();
        post({ type: 'progress', id: msg.id, frac: done / npts, done, npts });
      }
    }
  }
  /*
    A point that settled neither from the point before it nor from the
    water itself, tried again from the point after it: the walk back the
    other way. The walk starts at one end of the range, which may be far
    from the water -- pe -10 from a water at pe 4, its sulfate and
    carbonate to be turned into sulfide and methane in one go -- and every
    point after it then starts from the water too, until one is near enough;
    from that one back, each is a step from a point settled beside it.
  */
  if (failed) {
    let near = null;
    for (let jj = 0; jj < n2; jj++) {
      const j = n2 - 1 - jj;
      for (let step = 0; step < n1; step++) {
        const i = j % 2 ? step : n1 - 1 - step;
        const p = j * n1 + i;
        if (!Number.isNaN(states[p * ns])) { near = states.subarray(p * ns, (p + 1) * ns); continue; }
        if (!near) continue;
        const y = Float64Array.from(base);
        y.set(near, b);
        let ok = false;
        try { ok = settle(y, [axes[0].values[i], axes[1] ? axes[1].values[j] : 0], S.gammas(y)); } catch (e) { ok = false; }
        if (!ok) continue;
        states.set(y.subarray(b, b + ns), p * ns);
        model.quantitiesAt(y, t, cell, which, qOut);
        quant.set(qOut, p * nq);
        near = states.subarray(p * ns, (p + 1) * ns);
        failed--;
      }
    }
  }
  return { type: 'diagram', id: msg.id, n1, n2, x: axes[0].values, y: axes[1] ? axes[1].values : null, ns,
    species: model.speciesNames, states, nq, keys: model.quantities.map((q) => q.key), quant, failed, t, cell, pHHeld };
}

/*
  THE BOUNDARIES OF A MAP: where two fields of a diagram over two things
  meet -- the species that holds most of an element, or the phase furthest
  over saturation -- found between each two neighbouring points of the grid
  whose fields differ, by holding the water at points between them and
  speciating it again, as PhreePlot finds PHREEQC's boundaries rather than
  colouring a grid. Along the edge, false position on what tells the two
  fields apart -- the log of the one's amount of the element over the
  other's, or the difference of their saturation indices -- Illinois' way,
  to 1e-10 in the axis' units; a third field met on the way is two
  boundaries. Where three fields meet in one square of the grid, the point
  they share is solved for, Newton's way, the two differences zero at once.
  Each square is then cut along its boundaries into the pieces of its
  fields, and the pieces of a field joined by dropping the sides two of them
  share: what is left, followed round, is the field's outline.
*/
const RTM_BOUND_TOL = 1e-10;
// Two fields within this of each other (a log of amounts, or saturation indices) are a tie, the first of them taken:
// a point on a boundary that lies along a grid line is then of one field for certain, not of whichever the rounding says.
const RTM_BOUND_TIE = 1e-10;

/**
 * What tells the fields of a map apart: each point's field, and between two
 * fields a difference that is positive in the first, negative in the second
 * and zero where they meet.
 *   predominance: { terms: [[k, n], ...] } -- the species of an element and
 *     the element's count in each; the field is the one holding most of it.
 *   phase: { keys: ['SI(Calcite)', ...] } -- the field is the phase whose
 *     saturation index is the largest, if that is zero or more, else the one
 *     past them all: none. A mineral of the model's own, held at saturation
 *     where there is any of it, its SI zero to the rounding, counts as at it
 *     there whatever the rounding says.
 *     With per: [n, ...], each phase's count of an element, each index is
 *     over its count -- the phases weighed per mole of aluminium, say -- and
 *     the field is the largest, saturated or not: the phase the others would
 *     turn into, the element kept in the solids, whatever is dissolved of
 *     it, as Garrels and Christ's silicate diagrams are drawn. No none.
 */
function rtmMapCriterion(model, crit, base, b, t, cell) {
  if (crit.kind === 'predominance') {
    const terms = crit.terms;
    if (!Array.isArray(terms) || terms.length < 2) throw new Error('A predominance map needs two species of the element or more.');
    const labelOf = (c) => {
      let best = -1;
      let most = -Infinity;
      for (let q = 0; q < terms.length; q++) {
        const v = terms[q][1] * c[terms[q][0]];
        if (!Number.isFinite(v)) return -1;
        if (v > most && (best < 0 || !(Math.log(v) - Math.log(most) <= RTM_BOUND_TIE))) { most = v; best = q; }
      }
      return best;
    };
    const disc = (c, a, z) => Math.log(terms[a][1] * c[terms[a][0]]) - Math.log(terms[z][1] * c[terms[z][0]]);
    return { labelOf, disc, n: terms.length };
  }
  if (crit.kind === 'phase') {
    const which = Int32Array.from(crit.keys.map((key) => model.quantities.findIndex((q) => q.key === key)));
    if (!which.length || [...which].some((x) => x < 0)) throw new Error('The phases of the map are not the model\'s.');
    const none = which.length;
    const per = Array.isArray(crit.per) ? crit.per.map(Number) : null;
    if (per && (per.length !== which.length || per.some((n) => !(n > 0 && Number.isFinite(n))))) {
      throw new Error('Each phase weighed by its count of the element: a positive number for each.');
    }
    const mineral = crit.keys.map((key) => {
      const k = model.speciesNames.indexOf(key.slice(3, -1));
      return k >= 0 && model.speciesList[k].mineral ? k : -1;
    });
    const y = Float64Array.from(base);
    const out = new Float64Array(which.length);
    // Each phase's saturation index, a mineral there taken as at saturation.
    const score = new Float64Array(which.length);
    const scores = (c) => {
      y.set(c, b);
      model.quantitiesAt(y, t, cell, which, out);
      for (let q = 0; q < out.length; q++) {
        score[q] = (mineral[q] >= 0 && c[mineral[q]] > 0 ? Math.max(0, out[q]) : out[q]) / (per ? per[q] : 1);
      }
      return score;
    };
    const labelOf = (c) => {
      const s = scores(c);
      let best = -1;
      let most = -Infinity;
      for (let q = 0; q < s.length; q++) if (Number.isFinite(s[q]) && s[q] > most + (best < 0 ? 0 : RTM_BOUND_TIE)) { most = s[q]; best = q; }
      if (best < 0) return -1;
      return per || most >= 0 ? best : none;
    };
    const disc = (c, a, z) => {
      const s = scores(c);
      return (a === none ? 0 : s[a]) - (z === none ? 0 : s[z]);
    };
    return { labelOf, disc, n: per ? none : none + 1 };
  }
  /*
    mixed: { terms: [[k, n], ...], keys: ['SI(Hematite)', ...], per: [n, ...] }
    -- the species of an element dissolved, with their counts of it, and the
    phases made of it, with theirs: where the phase most stable per mole of
    the element -- its saturation index over its count -- is at saturation
    or over, the field is that phase, the element held in a solid there;
    elsewhere the species holding most of it. The species are labelled
    first, then the phases. Between two species the log of the one's amount
    of the element over the other's, between two phases the difference of
    their indices per mole, and between a phase and a species the phase's
    own index per mole, zero where it comes to saturation: a Pourbaix
    diagram with its solids, the dissolved element at the water's total.
  */
  if (crit.kind === 'mixed') {
    const terms = crit.terms;
    if (!Array.isArray(terms) || !terms.length) throw new Error('A map of species and phases needs a species of the element.');
    const which = Int32Array.from((crit.keys || []).map((key) => model.quantities.findIndex((q) => q.key === key)));
    if (!which.length || [...which].some((x) => x < 0)) throw new Error('The phases of the map are not the model\'s.');
    const per = (crit.per || []).map(Number);
    if (per.length !== which.length || per.some((n) => !(n > 0 && Number.isFinite(n)))) {
      throw new Error('Each phase weighed by its count of the element: a positive number for each.');
    }
    const mineral = crit.keys.map((key) => {
      const k = model.speciesNames.indexOf(key.slice(3, -1));
      return k >= 0 && model.speciesList[k].mineral ? k : -1;
    });
    const nt = terms.length;
    const y = Float64Array.from(base);
    const out = new Float64Array(which.length);
    const score = new Float64Array(which.length);
    const scores = (c) => {
      y.set(c, b);
      model.quantitiesAt(y, t, cell, which, out);
      for (let q = 0; q < out.length; q++) score[q] = (mineral[q] >= 0 && c[mineral[q]] > 0 ? Math.max(0, out[q]) : out[q]) / per[q];
      return score;
    };
    const labelOf = (c) => {
      const s = scores(c);
      let best = -1;
      let most = -Infinity;
      for (let q = 0; q < s.length; q++) if (Number.isFinite(s[q]) && s[q] > most + (best < 0 ? 0 : RTM_BOUND_TIE)) { most = s[q]; best = q; }
      if (best >= 0 && most >= 0) return nt + best;
      let held = -1;
      let amount = -Infinity;
      for (let q = 0; q < nt; q++) {
        const v = terms[q][1] * c[terms[q][0]];
        if (!Number.isFinite(v)) return -1;
        if (v > amount && (held < 0 || !(Math.log(v) - Math.log(amount) <= RTM_BOUND_TIE))) { amount = v; held = q; }
      }
      return held;
    };
    const disc = (c, a, z) => {
      if (a < nt && z < nt) return Math.log(terms[a][1] * c[terms[a][0]]) - Math.log(terms[z][1] * c[terms[z][0]]);
      const s = scores(c);
      if (a >= nt && z >= nt) return s[a - nt] - s[z - nt];
      return a >= nt ? s[a - nt] : -s[z - nt];
    };
    return { labelOf, disc, n: nt + which.length };
  }
  /*
    states: { hi: [[k, n], ...], lo: [[k, n], ...] } -- an element's amounts in
    a couple's two valence states; the field is the state holding more of it,
    the oxidised where they are as much, and between them the log of the one
    amount over the other: the boundary is where the couple turns over, the
    redox ladder's rung traced across the map.
  */
  if (crit.kind === 'states') {
    if (!Array.isArray(crit.hi) || !Array.isArray(crit.lo) || !crit.hi.length || !crit.lo.length) {
      throw new Error('A couple needs a species in each of its two valence states.');
    }
    const amount = (c, terms) => {
      let s = 0;
      for (const [k, n] of terms) s += n * Math.max(0, c[k]);
      return s;
    };
    const lnRatio = (c) => Math.log(amount(c, crit.hi)) - Math.log(amount(c, crit.lo));
    const labelOf = (c) => {
      const d = lnRatio(c);
      return Number.isNaN(d) ? -1 : d >= -RTM_BOUND_TIE ? 0 : 1;
    };
    const disc = (c, a) => (a === 0 ? 1 : -1) * lnRatio(c);
    return { labelOf, disc, n: 2 };
  }
  throw new Error(`"${crit.kind}" is no map to find the boundaries of: predominance, phase, mixed or states.`);
}

/*
  THE COUPLES ACROSS A MAP of pH and pe, or Eh: each couple's line, where the
  water holds as much of its element in the oxidised state as in the reduced
  one -- the boundary between the two, found as a map's boundaries are, the
  redox ladder's rungs traced over the pH. With the water's own pe and pH.
*/
function rtmDiagramCouples(msg, post) {
  const S = rtmDiagramSetup(msg);
  if (!S) return { type: 'diagramCouples', id: msg.id, missing: true };
  const { model, base, b, ns, axes, ehPe, cell } = S;
  const kinds = axes.map((ax) => ax.kind);
  if (axes.length !== 2 || !kinds.includes('pH') || !(kinds.includes('pe') || kinds.includes('Eh'))) {
    throw new Error('The couples\' lines are a map\'s of pH and pe, or of pH and Eh.');
  }
  const couples = msg.couples || [];
  const out = couples.map((cp, q) => {
    const r = rtmDiagramBounds({ ...msg, criterion: { kind: 'states', hi: cp.hi, lo: cp.lo } }, post ? (p) => {
      post({ ...p, frac: (q + (p.frac || 0)) / couples.length, done: q + 1, npts: couples.length });
    } : null);
    // Which state holds more at the map's corners, for a couple whose line does not cross it.
    const L = r.labels;
    return { lines: r.lines.map(({ x, y }) => ({ x, y })), unsolved: r.unsolved,
      states: [...new Set(Array.from(L).filter((l) => l >= 0))] };
  });
  const iH = model.speciesNames.indexOf('H+');
  const lnG = new Float64Array(ns);
  if (model.act) RtmModel.activityAt(model.act, base, b, lnG, new Float64Array(ns), cell);
  const waterPe = model.electron >= 0 && base[b + model.electron] > 0 ? -Math.log10(base[b + model.electron]) : null;
  const waterPH = iH >= 0 && base[b + iH] > 0 ? -(Math.log(base[b + iH]) + lnG[iH]) / Math.LN10 : null;
  return { type: 'diagramCouples', id: msg.id, couples: out, ehPe, waterPe, waterPH };
}

/*
  A REDOX LADDER: where each of the model's couples turns over at a pH --
  the pe, or the Eh, at which the water holds as much of the element in the
  couple's oxidised state as in its reduced one, the two states' amounts in
  the water or in the whole cell -- as the textbooks' ladders place them,
  but for this water: its totals, its complexes and its activity model.
  Found along the diagram's pe or Eh at the pH held, between each two
  neighbouring points whose sign of the log of the one amount over the
  other differs, by holding the water at points between them and speciating
  it again: false position, Illinois' way, to 1e-10 in the axis' units, and
  halving where an amount is none -- a mineral not there yet.
*/
function rtmDiagramLadder(msg, post) {
  const S = rtmDiagramSetup(msg);
  if (!S) return { type: 'diagramLadder', id: msg.id, missing: true };
  const { model, base, b, ns, axes, holds, settle, gammas, pHHeld, ehPe } = S;
  if (axes.length !== 1 || (axes[0].kind !== 'pe' && axes[0].kind !== 'Eh') || pHHeld === null) {
    throw new Error('A redox ladder is along pe or Eh alone, the pH held.');
  }
  const xs = axes[0].values;
  const n1 = xs.length;
  const grid = msg.grid;
  if (!grid || grid.length !== n1 * ns) throw new Error('The points sent are not the diagram\'s.');
  const couples = msg.couples || [];
  const amount = (c, terms) => {
    let s = 0;
    for (const [k, n] of terms) s += n * Math.max(0, c[k]);
    return s;
  };
  // The log of the oxidised state's amount over the reduced one's: zero where the couple turns over.
  const disc = (c, cp) => Math.log(amount(c, cp.hi)) - Math.log(amount(c, cp.lo));
  const y = new Float64Array(base.length);
  const at = (v, near) => {
    for (const start of near ? [near, null] : [null]) {
      y.set(base);
      if (start) y.set(start, b);
      const lnGamma = start ? gammas(y) : holds.map(() => 0);
      let ok = false;
      try { ok = settle(y, [v], lnGamma); } catch (e) { ok = false; }
      if (ok) return y.slice(b, b + ns);
    }
    return null;
  };
  let unsolved = 0;
  let lastReport = Date.now();
  const rungs = couples.map((cp, q) => {
    const g = Array.from({ length: n1 }, (_, i) => disc(grid.subarray(i * ns, (i + 1) * ns), cp));
    const roots = [];
    for (let i = 0; i + 1 < n1; i++) {
      let gLo = g[i];
      let gHi = g[i + 1];
      if (Number.isNaN(gLo) || Number.isNaN(gHi) || gLo === gHi || Math.sign(gLo) === Math.sign(gHi)) continue;
      if (gLo === 0) { roots.push(xs[i]); continue; }
      let lo = xs[i];
      let hi = xs[i + 1];
      let cLo = grid.subarray(i * ns, (i + 1) * ns);
      let cHi = grid.subarray((i + 1) * ns, (i + 2) * ns);
      const up = gLo < 0;
      let side = 0;
      let solved = true;
      for (let it = 0; it < 200 && Math.abs(hi - lo) > RTM_BOUND_TOL; it++) {
        let v = (lo + hi) / 2;
        if (Number.isFinite(gLo) && Number.isFinite(gHi)) {
          const f = lo + (hi - lo) * (gLo / (gLo - gHi));
          if (f > Math.min(lo, hi) && f < Math.max(lo, hi)) v = f;
        }
        const c = at(v, Math.abs(v - lo) <= Math.abs(hi - v) ? cLo : cHi);
        if (!c) { solved = false; break; }
        const gv = disc(c, cp);
        if (Number.isNaN(gv)) { solved = false; break; }
        // Illinois: an end kept twice running has its difference halved, so that both ends close in.
        if ((gv < 0) === up) {
          lo = v; cLo = c; gLo = gv;
          if (side === 1) gHi /= 2;
          side = 1;
        } else {
          hi = v; cHi = c; gHi = gv;
          if (side === -1) gLo /= 2;
          side = -1;
        }
        if (gv === 0) { lo = v; hi = v; }
      }
      if (!solved) unsolved++;
      roots.push((lo + hi) / 2);
    }
    if (post && Date.now() - lastReport > 250) {
      lastReport = Date.now();
      post({ type: 'progress', id: msg.id, frac: (q + 1) / couples.length, done: q + 1, npts: couples.length });
    }
    // Where it does not turn over in the range: its sign at either end -- above it, below it, or none of the element.
    const finite = g.filter((v) => !Number.isNaN(v));
    return { roots, first: finite.length ? finite[0] : null, last: finite.length ? finite[finite.length - 1] : null };
  });
  // The water's own pe, and its pH, where it has an electron and an H+.
  const iH = model.speciesNames.indexOf('H+');
  const lnG = new Float64Array(ns);
  if (model.act) RtmModel.activityAt(model.act, base, b, lnG, new Float64Array(ns), S.cell);
  const waterPe = model.electron >= 0 && base[b + model.electron] > 0 ? -Math.log10(base[b + model.electron]) : null;
  const waterPH = iH >= 0 && base[b + iH] > 0 ? -(Math.log(base[b + iH]) + lnG[iH]) / Math.LN10 : null;
  return { type: 'diagramLadder', id: msg.id, rungs, unsolved, pHHeld, ehPe, waterPe, waterPH };
}

function rtmDiagramBounds(msg, post) {
  const S = rtmDiagramSetup(msg);
  if (!S) return { type: 'diagramBounds', id: msg.id, missing: true };
  const { model, base, t, b, cell, ns, axes, holds, settle, gammas } = S;
  if (axes.length !== 2) throw new Error('Boundaries are a map\'s: two things varied.');
  const xs = axes[0].values;
  const ys = axes[1].values;
  const n1 = xs.length;
  const n2 = ys.length;
  const grid = msg.grid;
  if (!grid || grid.length !== n1 * n2 * ns) throw new Error('The points sent are not the diagram\'s.');
  const crit = rtmMapCriterion(model, msg.criterion, base, b, t, cell);
  const L = new Int32Array(n1 * n2);
  for (let p = 0; p < n1 * n2; p++) L[p] = crit.labelOf(grid.subarray(p * ns, (p + 1) * ns));
  const waterAt = (p) => grid.subarray(p * ns, (p + 1) * ns);

  // The water held at a point, from the water `near` it, or else from the water the diagram starts from.
  let evals = 0;
  const y = new Float64Array(base.length);
  const at = (vals, near) => {
    for (const start of near ? [near, null] : [null]) {
      y.set(base);
      if (start) y.set(start, b);
      const lnGamma = start ? gammas(y) : holds.map(() => 0);
      let ok = false;
      evals++;
      try { ok = settle(y, vals, lnGamma); } catch (e) { ok = false; }
      if (ok) {
        const c = y.slice(b, b + ns);
        return { c, label: crit.labelOf(c) };
      }
    }
    return null;
  };

  // The edges whose two ends differ: along x, (i, j) to (i + 1, j); along y, (i, j) to (i, j + 1).
  const todo = [];
  for (let j = 0; j < n2; j++) {
    for (let i = 0; i < n1; i++) {
      const p = j * n1 + i;
      if (i + 1 < n1 && L[p] !== L[p + 1]) todo.push([0, i, j]);
      if (j + 1 < n2 && L[p] !== L[p + n1]) todo.push([1, i, j]);
    }
  }
  let unsolved = 0;
  let lastReport = Date.now();
  const report = (done) => {
    if (!post || Date.now() - lastReport < 250) return;
    lastReport = Date.now();
    post({ type: 'progress', id: msg.id, frac: done / Math.max(1, todo.length), done, npts: todo.length });
  };

  /** The boundaries along one edge, in order along it: [{ s, x, y, from, to, solved }]. */
  const crossingsOf = (dir, i, j) => {
    const p0 = j * n1 + i;
    const p1 = dir === 0 ? p0 + 1 : p0 + n1;
    const lo0 = dir === 0 ? xs[i] : ys[j];
    const hi0 = dir === 0 ? xs[i + 1] : ys[j + 1];
    const width = Math.abs(hi0 - lo0);
    const pointAt = (s) => (dir === 0 ? [lo0 + s * (hi0 - lo0), ys[j]] : [xs[i], lo0 + s * (hi0 - lo0)]);
    const found = [];
    const between = (lo, eLo, hi, eHi, depth) => {
      const la = eLo.label;
      const lb = eHi.label;
      if (la < 0 || lb < 0) { found.push({ s: (lo + hi) / 2, from: la, to: lb, solved: false }); return; }
      let gLo = crit.disc(eLo.c, la, lb);
      let gHi = crit.disc(eHi.c, la, lb);
      let side = 0;
      for (let it = 0; it < 200 && (hi - lo) * width > RTM_BOUND_TOL; it++) {
        // False position where both differences are of their side's sign, else halfway.
        let s = (lo + hi) / 2;
        if (Number.isFinite(gLo) && Number.isFinite(gHi) && gLo > 0 && gHi < 0) {
          const f = lo + (hi - lo) * (gLo / (gLo - gHi));
          if (f > lo && f < hi) s = f;
        }
        const e = at(pointAt(s), s - lo <= hi - s ? eLo.c : eHi.c);
        if (!e) { unsolved++; found.push({ s, from: la, to: lb, solved: false }); return; }
        if (e.label !== la && e.label !== lb) {
          // A third field between them: a boundary either side of it.
          if (depth < 8 && e.label >= 0) {
            between(lo, eLo, s, e, depth + 1);
            between(s, e, hi, eHi, depth + 1);
          } else { unsolved++; found.push({ s, from: la, to: lb, solved: false }); }
          return;
        }
        // Which side of the boundary by the sign of the difference, and where it is zero -- a tie, or a mineral there at
        // saturation -- by the field.
        const g = crit.disc(e.c, la, lb);
        // Illinois: an end kept twice running has its difference halved, so that both ends close in.
        if (g > 0 || (!(g < 0) && e.label === la)) {
          lo = s; eLo = e; gLo = g;
          if (side === 1) gHi /= 2;
          side = 1;
        } else {
          hi = s; eHi = e; gHi = g;
          if (side === -1) gLo /= 2;
          side = -1;
        }
      }
      found.push({ s: (lo + hi) / 2, from: la, to: lb, solved: true });
    };
    between(0, { c: waterAt(p0), label: L[p0] }, 1, { c: waterAt(p1), label: L[p1] }, 0);
    return found.map((f) => {
      const [x, yv] = pointAt(f.s);
      return { ...f, x, y: yv };
    });
  };
  const cross = [new Map(), new Map()];
  todo.forEach(([dir, i, j], q) => {
    cross[dir].set(j * n1 + i, crossingsOf(dir, i, j));
    report(q + 1);
  });

  /*
    The point where three fields meet in square (i, j): both differences
    zero, Newton's way, from each guess in turn -- the middle of the
    crossings, then each crossing, where both amounts of a mineral's
    boundary are there to take the log of. A step that lands where a
    difference has no value (a mineral gone) is halved. Null if no guess
    finds it inside the square.
  */
  const triple = (i, j, labs, guesses) => {
    const [a, m, z] = labs;
    const wx = Math.abs(xs[i + 1] - xs[i]);
    const wy = Math.abs(ys[j + 1] - ys[j]);
    const hx = 1e-6 * (xs[i + 1] - xs[i]);
    const hy = 1e-6 * (ys[j + 1] - ys[j]);
    const res = (ev) => [crit.disc(ev.c, a, m), crit.disc(ev.c, m, z)];
    const finite = (r) => Number.isFinite(r[0]) && Number.isFinite(r[1]);
    // The differences' change along one axis, forward or else backward.
    const slope = (p, e, r, d, h) => {
      for (const sg of [1, -1]) {
        const q = d === 0 ? [p[0] + sg * h, p[1]] : [p[0], p[1] + sg * h];
        const ev = at(q, e.c);
        const rq = ev && res(ev);
        if (rq && finite(rq)) return [(rq[0] - r[0]) / (sg * h), (rq[1] - r[1]) / (sg * h)];
      }
      return null;
    };
    const newton = (guess) => {
      let p = [guess.x, guess.y];
      let e = at(p, waterAt(j * n1 + i));
      let r = e && res(e);
      if (!r || !finite(r)) return null;
      for (let it = 0; it < 30; it++) {
        if (Math.abs(r[0]) < 1e-13 && Math.abs(r[1]) < 1e-13) break;
        const cx = slope(p, e, r, 0, hx);
        const cy = slope(p, e, r, 1, hy);
        if (!cx || !cy) return null;
        const det = cx[0] * cy[1] - cy[0] * cx[1];
        if (!Number.isFinite(det) || det === 0) return null;
        const dx = (-r[0] * cy[1] + r[1] * cy[0]) / det;
        const dy = (-r[1] * cx[0] + r[0] * cx[1]) / det;
        if (!(Math.abs(dx) < 4 * wx && Math.abs(dy) < 4 * wy)) return null;
        let lam = 1;
        let moved = null;
        for (let bt = 0; bt < 30 && !moved; bt++, lam /= 2) {
          const q = [p[0] + lam * dx, p[1] + lam * dy];
          const ev = at(q, e.c);
          const rq = ev && res(ev);
          if (rq && finite(rq)) moved = { q, ev, rq };
        }
        if (!moved) return null;
        p = moved.q;
        e = moved.ev;
        r = moved.rq;
        if (Math.abs(lam * dx) <= 2e-13 * wx && Math.abs(lam * dy) <= 2e-13 * wy) break;
      }
      if (!(Math.abs(r[0]) < 1e-9 && Math.abs(r[1]) < 1e-9) || !labs.includes(e.label)) return null;
      const inside = (v, u, w) => v >= Math.min(u, w) - 1e-9 * Math.abs(w - u) && v <= Math.max(u, w) + 1e-9 * Math.abs(w - u);
      if (!inside(p[0], xs[i], xs[i + 1]) || !inside(p[1], ys[j], ys[j + 1])) return null;
      const clamp = (v, u, w) => Math.min(Math.max(v, Math.min(u, w)), Math.max(u, w));
      return { x: clamp(p[0], xs[i], xs[i + 1]), y: clamp(p[1], ys[j], ys[j + 1]) };
    };
    for (const guess of guesses) {
      const found = newton(guess);
      if (found) return found;
    }
    return null;
  };

  // Each square cut into the pieces of its fields; the boundaries between them as segments.
  const pieces = [];
  const segs = [];
  const junctions = [];
  for (let j = 0; j + 1 < n2; j++) {
    for (let i = 0; i + 1 < n1; i++) {
      const corner = (ii, jj) => ({ key: `c${ii}_${jj}`, x: xs[ii], y: ys[jj] });
      const along = (dir, ii, jj, rev) => {
        const its = (cross[dir].get(jj * n1 + ii) || []).map((c, q) => ({ key: `${dir ? 'v' : 'h'}${ii}_${jj}_${q}`, x: c.x, y: c.y,
          cross: true, from: rev ? c.to : c.from, to: rev ? c.from : c.to }));
        return rev ? its.reverse() : its;
      };
      // Round the square: along its bottom, up its right side, back along its top and down its left.
      const walk = [corner(i, j), ...along(0, i, j, false), corner(i + 1, j), ...along(1, i + 1, j, false),
        corner(i + 1, j + 1), ...along(0, i, j + 1, true), corner(i, j + 1), ...along(1, i, j, true)];
      const X = [];
      walk.forEach((w, q) => { if (w.cross) X.push(q); });
      const k = X.length;
      if (!k) { pieces.push({ label: L[j * n1 + i], verts: walk }); continue; }
      // Arc m runs from crossing m to the next, round the square; its field is what crossing m goes to.
      const arcs = X.map((q) => walk[q].to);
      const arc = (m) => {
        const out = [];
        const end = X[(m + 1) % k];
        for (let q = X[m]; ; q = (q + 1) % walk.length) {
          out.push(walk[q]);
          if (q === end && out.length > 1) break;
        }
        return out;
      };
      const centre = () => ({ x: X.reduce((sum, q) => sum + walk[q].x, 0) / k, y: X.reduce((sum, q) => sum + walk[q].y, 0) / k });
      // Four crossings: the field on two opposite arcs runs through the square, and the other two are cut off its corners.
      let through = -1;
      if (k === 4) {
        const even = arcs[0] === arcs[2];
        const odd = arcs[1] === arcs[3];
        if (even && odd) {
          const e = at([(xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2], waterAt(j * n1 + i));
          through = e && e.label === arcs[0] ? 0 : e && e.label === arcs[1] ? 1 : -1;
        } else if (even) through = 0;
        else if (odd) through = 1;
      }
      if (k === 2) {
        pieces.push({ label: arcs[0], verts: arc(0) }, { label: arcs[1], verts: arc(1) });
        segs.push({ u: walk[X[0]], v: walk[X[1]], a: arcs[1], b: arcs[0] });
      } else if (through >= 0) {
        const [m0, m1, m2, m3] = [through, through + 1, through + 2, (through + 3) % 4];
        pieces.push({ label: arcs[m1], verts: arc(m1) }, { label: arcs[m3], verts: arc(m3) },
          { label: arcs[m0], verts: [...arc(m0), ...arc(m2)] });
        segs.push({ u: walk[X[m1]], v: walk[X[m2]], a: arcs[m1], b: arcs[m0] },
          { u: walk[X[m3]], v: walk[X[m0]], a: arcs[m3], b: arcs[m0] });
      } else {
        // Three fields, or more: each one's arc to the point they meet at.
        const three = k === 3 && new Set(arcs).size === 3 && arcs.every((a) => a >= 0);
        const solved = three ? triple(i, j, arcs, [centre(), ...X.map((q) => walk[q])]) : null;
        const J = solved || centre();
        const jv = { key: `j${i}_${j}`, x: J.x, y: J.y };
        junctions.push({ x: J.x, y: J.y, labels: [...new Set(arcs)], solved: !!solved });
        for (let m = 0; m < k; m++) {
          pieces.push({ label: arcs[m], verts: [...arc(m), jv] });
          segs.push({ u: walk[X[m]], v: jv, a: arcs[(m + k - 1) % k], b: arcs[m] });
        }
      }
    }
  }

  // A field's pieces joined: the sides two of its pieces share go, and what is left is followed round.
  const byField = new Map();
  for (const pc of pieces) {
    if (pc.label < 0) continue;
    let F = byField.get(pc.label);
    if (!F) byField.set(pc.label, (F = { edges: new Map(), at: new Map() }));
    const vs = pc.verts;
    for (let q = 0; q < vs.length; q++) {
      const u = vs[q];
      const v = vs[(q + 1) % vs.length];
      if (u.key === v.key) continue;
      F.at.set(u.key, u);
      const back = `${v.key}>${u.key}`;
      if (F.edges.has(back)) F.edges.delete(back);
      else F.edges.set(`${u.key}>${v.key}`, [u.key, v.key]);
    }
  }
  const area = (lx, ly) => {
    let sum = 0;
    for (let q = 0; q < lx.length; q++) {
      const r = (q + 1) % lx.length;
      sum += lx[q] * ly[r] - lx[r] * ly[q];
    }
    return sum / 2;
  };
  const fields = [];
  for (const [label, F] of byField) {
    const next = new Map();
    for (const [u, v] of F.edges.values()) {
      if (!next.has(u)) next.set(u, []);
      next.get(u).push(v);
    }
    const loops = [];
    for (const start of next.keys()) {
      while (next.get(start).length) {
        const keys = [start];
        let u = start;
        for (;;) {
          const outs = next.get(u);
          if (!outs || !outs.length) break;
          const v = outs.pop();
          if (v === start) break;
          keys.push(v);
          u = v;
        }
        // A point where the one before is (a boundary met at a corner) goes, and then, one at a time, each point in a
        // straight line between its neighbours, along the frame or a grid line: neither changes the area.
        const flat = (u, v, w) => (v.x - u.x) * (w.y - v.y) - (v.y - u.y) * (w.x - v.x) === 0;
        let pts = keys.map((key) => F.at.get(key));
        pts = pts.filter((pt, q) => q === 0 || pt.x !== pts[q - 1].x || pt.y !== pts[q - 1].y);
        while (pts.length > 1 && pts[0].x === pts[pts.length - 1].x && pts[0].y === pts[pts.length - 1].y) pts.pop();
        const kept = [];
        for (const pt of pts) {
          kept.push(pt);
          while (kept.length >= 3 && flat(kept[kept.length - 3], kept[kept.length - 2], kept[kept.length - 1])) kept.splice(kept.length - 2, 1);
        }
        for (let turn = 0; turn < 2; turn++) {
          while (kept.length >= 3 && flat(kept[kept.length - 2], kept[kept.length - 1], kept[0])) kept.pop();
          while (kept.length >= 3 && flat(kept[kept.length - 1], kept[0], kept[1])) kept.shift();
        }
        pts = kept;
        if (pts.length < 3) continue;
        const lx = pts.map((pt) => pt.x);
        const ly = pts.map((pt) => pt.y);
        loops.push({ x: lx, y: ly, area: area(lx, ly) });
      }
    }
    const net = loops.reduce((sum, lp) => sum + lp.area, 0);
    fields.push({ label, loops: loops.map(({ x, y: ly }) => ({ x, y: ly })), area: Math.abs(net),
      gross: Math.max(0, ...loops.map((lp) => Math.abs(lp.area))) });
  }

  // The boundaries as lines, one for each two fields and each stretch of it.
  const lines = [];
  const byPair = new Map();
  for (const sg of segs) {
    if (sg.a < 0 || sg.b < 0 || sg.a === sg.b) continue;
    const key = sg.a < sg.b ? `${sg.a}|${sg.b}` : `${sg.b}|${sg.a}`;
    if (!byPair.has(key)) byPair.set(key, []);
    byPair.get(key).push(sg);
  }
  for (const [key, list] of byPair) {
    const [a, z] = key.split('|').map(Number);
    const ends = new Map();
    list.forEach((sg, q) => {
      for (const e of [sg.u.key, sg.v.key]) {
        if (!ends.has(e)) ends.set(e, []);
        ends.get(e).push(q);
      }
    });
    const used = new Uint8Array(list.length);
    const follow = (startKey) => {
      const pts = [];
      let k = startKey;
      for (;;) {
        const q = (ends.get(k) || []).find((s) => !used[s]);
        if (q === undefined) break;
        used[q] = 1;
        const sg = list[q];
        if (!pts.length) pts.push(sg.u.key === k ? sg.u : sg.v);
        const other = sg.u.key === k ? sg.v : sg.u;
        pts.push(other);
        k = other.key;
      }
      if (pts.length > 1) lines.push({ a, b: z, x: pts.map((pt) => pt.x), y: pts.map((pt) => pt.y) });
    };
    // From the ends first, then round whatever closes on itself.
    for (const [e, qs] of ends) if (qs.length === 1 && !used[qs[0]]) follow(e);
    list.forEach((sg, q) => { if (!used[q]) follow(sg.u.key); });
  }
  const crossings = [...cross[0].values(), ...cross[1].values()].reduce((n, list) => n + list.length, 0);
  return { type: 'diagramBounds', id: msg.id, labels: L, fields, lines, junctions, crossings, unsolved,
    edges: todo.length, evals };
}

/*
  SWEEPS: the model run again for each value of what is varied -- a
  setting, a parameter, a species' start or what flows in -- or for each
  pair of values of two, as Gibbs Studio's parametric runs: the text with
  that number put in (RtmModel.withValue), compiled and run with the page's
  solver settings. Kept of each run: every species and quantity at one cell
  at each stored point, thinned to 400 points, and along the column at its
  end. A run that fails says why and the rest go on.
*/
function rtmSweep(msg, post) {
  const s = msg.solver || {};
  const vary = msg.vary;
  const lists = msg.values;
  // The runs: every value of one, every pair of two, or -- a part of a sweep, or of the draws of an uncertainty -- those that
  // the page gives, a value of each thing varied to a run.
  const combos = msg.combos || (lists.length === 2 ? lists[1].flatMap((b) => lists[0].map((a) => [a, b])) : lists[0].map((a) => [a]));
  const runs = [];
  let names = null;
  let keys = null;
  let column = null;
  const started = Date.now();
  let lastReport = 0;
  combos.forEach((combo, r) => {
    const t0 = Date.now();
    try {
      let text = msg.text;
      vary.forEach((v, d) => { text = RtmModel.withValue(text, v, combo[d]); });
      const model = RtmModel.compile(text);
      const tend = s.tend > 0 ? s.tend : model.settings.TEND;
      // msg.times: every run read at the same times, as bands across the runs need, rather than at the steps it stored.
      const times = msg.times ? msg.times.filter((x) => x <= tend * (1 + 1e-12)) : null;
      const res = FacsimileODE.runModel(model, { ...rtmSolveOptions(s, tend, (t, nsteps) => {
        const now = Date.now();
        if (now - lastReport < 250) return true;
        lastReport = now;
        post({ type: 'progress', id: msg.id, run: r, runs: combos.length, t, tend, nsteps,
          frac: Math.min(1, (r + Math.min(1, t / tend)) / combos.length) });
        return true;
      }, model), ...(times ? { outputTimes: times, maxPoints: 4 } : {}) });
      const at = times ? res.grid : res;
      if (times && (!at || at.t.length < times.length)) throw new Error('the run did not reach every time asked for');
      const n = at.t.length;
      const width = model.stateWidth || model.nspecies;
      const states = rtmConcentrations(model, at.y, n, width, at.t);
      const ns = model.speciesNames.length;
      const nq = model.quantities.length;
      names = names || model.speciesNames;
      keys = keys || model.quantities.map((q) => q.key);
      column = column || rtmColumn(model);
      const which = Int32Array.from({ length: nq }, (_, q) => q);
      const qOut = new Float64Array(nq);
      // At the cell, thinned to 400 points, the first and the last kept.
      const cell = Math.min(msg.cell, model.fracture - 1) * (model.stride || 1);
      const step = Math.max(1, Math.ceil(n / 400));
      const pick = [];
      for (let i = 0; i < n; i += step) pick.push(i);
      if (pick[pick.length - 1] !== n - 1) pick.push(n - 1);
      const m = pick.length;
      const t = new Float64Array(m);
      const cellStates = new Float64Array(m * ns);
      const cellQuant = new Float64Array(m * nq);
      pick.forEach((i, j) => {
        const c = states.subarray(i * width, (i + 1) * width);
        t[j] = at.t[i];
        cellStates.set(c.subarray(cell * ns, (cell + 1) * ns), j * ns);
        model.quantitiesAt(c, at.t[i], cell, which, qOut);
        cellQuant.set(qOut, j * nq);
      });
      // Along the column at the end, the fracture's cells.
      const nf = model.fracture;
      const stride = model.stride || 1;
      const last = states.subarray((n - 1) * width, n * width);
      const endStates = new Float64Array(nf * ns);
      const endQuant = new Float64Array(nf * nq);
      for (let k = 0; k < nf; k++) {
        endStates.set(last.subarray(k * stride * ns, (k * stride + 1) * ns), k * ns);
        model.quantitiesAt(last, at.t[n - 1], k * stride, which, qOut);
        endQuant.set(qOut, k * nq);
      }
      runs.push({ values: combo, ok: true, m, t, cellStates, cellQuant, nf, centres: Float64Array.from(rtmPlaces(model, model.grid.centres.slice(0, nf))),
        // Where the material changes along it, by layersOf.
        changes: rtmPlaces(model, (model.layers || []).slice(1).map((l) => model.grid.faces[l.from])), endStates, endQuant, tend: at.t[n - 1], steps: res.stats ? res.stats.nsteps : null, seconds: (Date.now() - t0) / 1000,
        unheld: rtmUnheld(model, at.y, states, n, at.t, s, res.events) });
    } catch (e) {
      runs.push({ values: combo, ok: false, error: rtmErrorMessage(e), seconds: (Date.now() - t0) / 1000 });
    }
  });
  const transfer = [];
  for (const run of runs) {
    if (!run.ok) continue;
    for (const key of ['t', 'cellStates', 'cellQuant', 'centres', 'endStates', 'endQuant']) transfer.push(run[key].buffer);
  }
  return { reply: { type: 'sweep', id: msg.id, runs, species: names || [], keys: keys || [], cell: msg.cell, column,
    seconds: (Date.now() - started) / 1000 }, transfer };
}

/*
  EACH CONSTANT IN TURN: the model as written, then again with each
  constant named -- a reaction's, or a parameter, given one value -- raised
  by `delta` of itself and lowered by as much (RtmModel.withValue), one at a
  time, the page's solver settings each time; or put at the values the
  page gives it, `up` and `down` -- a relation's log K a little either way,
  which moves its K by a factor. With `times`, each run is also read at
  those times, the same for every run, from the solver itself, and keeps at
  the cell every species and every quantity but a reaction's at each: what
  each constant does through the run. Kept of each run, at one cell:
  every species and quantity at the end of the run, and its largest and
  smallest over the stored points -- what the page sets against the run as
  written to say how much each constant moves what it draws. A run that
  fails says why and the rest go on.
*/
function rtmEach(msg, post) {
  const s = msg.solver || {};
  const targets = msg.targets || [];
  const delta = msg.delta > 0 ? msg.delta : 0.01;
  // Those the page asks for, of all there are: several workers have a part each.
  const jobs = msg.jobs || [{ target: -1, factor: 1 }, ...targets.flatMap((_, j) => [{ target: j, factor: 1 + delta }, { target: j, factor: 1 - delta }])];
  const runs = [];
  let names = null;
  let keys = null;
  let seriesKeys = null;
  let seriesTimes = null;
  const started = Date.now();
  let lastReport = 0;
  jobs.forEach((job, r) => {
    const t0 = Date.now();
    try {
      const tg = job.target >= 0 ? targets[job.target] : null;
      const put = !tg ? null : job.factor > 1 ? (Number.isFinite(tg.up) ? tg.up : tg.base * job.factor)
        : (Number.isFinite(tg.down) ? tg.down : tg.base * job.factor);
      const text = tg ? RtmModel.withValue(msg.text, tg.vary, put) : msg.text;
      const model = RtmModel.compile(text);
      const tend = s.tend > 0 ? s.tend : model.settings.TEND;
      const times = Array.isArray(msg.times) && msg.times.length ? msg.times.filter((x) => x <= tend * (1 + 1e-12)) : null;
      const res = FacsimileODE.runModel(model, { ...rtmSolveOptions(s, tend, (t, nsteps) => {
        const now = Date.now();
        if (now - lastReport < 250) return true;
        lastReport = now;
        post({ type: 'progress', id: msg.id, run: r, runs: jobs.length, t, tend, nsteps,
          frac: Math.min(1, (r + Math.min(1, t / tend)) / jobs.length) });
        return true;
      }, model), ...(times ? { outputTimes: times } : {}) });
      if (times && (!res.grid || res.grid.t.length < times.length)) throw new Error('the run did not reach every time asked for');
      const n = res.t.length;
      const width = model.stateWidth || model.nspecies;
      const states = rtmConcentrations(model, res.y, n, width, res.t);
      const ns = model.speciesNames.length;
      const nq = model.quantities.length;
      names = names || model.speciesNames;
      keys = keys || model.quantities.map((q) => q.key);
      const cell = Math.min(msg.cell, model.fracture - 1) * (model.stride || 1);
      // Every quantity but what is a sum over the run, which is worked out otherwise.
      const which = Int32Array.from(model.quantities.map((q, k) => (q.of ? -1 : k)).filter((k) => k >= 0));
      const qOut = new Float64Array(which.length);
      const end = new Float64Array(ns + nq).fill(NaN);
      const max = new Float64Array(ns + nq).fill(-Infinity);
      const min = new Float64Array(ns + nq).fill(Infinity);
      const keep = (k, v, last) => {
        if (!Number.isFinite(v)) return;
        if (v > max[k]) max[k] = v;
        if (v < min[k]) min[k] = v;
        if (last) end[k] = v;
      };
      for (let i = 0; i < n; i++) {
        const c = states.subarray(i * width, (i + 1) * width);
        const last = i === n - 1;
        for (let k = 0; k < ns; k++) keep(k, c[cell * ns + k], last);
        if (which.length) {
          model.quantitiesAt(c, res.t[i], cell, which, qOut);
          for (let q = 0; q < which.length; q++) keep(ns + which[q], qOut[q], last);
        }
      }
      // Through the run: at the times asked for, every species at the cell and every quantity but a reaction's.
      let series = null;
      if (times) {
        const keep = model.quantities.map((q, k) => (q.group === 'reactions' || q.of ? -1 : k)).filter((k) => k >= 0);
        seriesKeys = seriesKeys || [...model.speciesNames, ...keep.map((k) => model.quantities[k].key)];
        const nk = ns + keep.length;
        const gt = res.grid.t;
        const gs = rtmConcentrations(model, res.grid.y, gt.length, width, gt);
        const keepWhich = Int32Array.from(keep);
        const kOut = new Float64Array(keep.length);
        series = new Float64Array(gt.length * nk);
        for (let i = 0; i < gt.length; i++) {
          const c = gs.subarray(i * width, (i + 1) * width);
          for (let k = 0; k < ns; k++) series[i * nk + k] = c[cell * ns + k];
          if (keep.length) {
            model.quantitiesAt(c, gt[i], cell, keepWhich, kOut);
            for (let q = 0; q < keep.length; q++) series[i * nk + ns + q] = kOut[q];
          }
        }
        seriesTimes = seriesTimes || Array.from(gt);
      }
      runs.push({ target: job.target, factor: job.factor, ok: true, end, max, min, tend: res.t[n - 1], ...(series ? { series } : {}),
        steps: res.stats ? res.stats.nsteps : null, seconds: (Date.now() - t0) / 1000,
        unheld: rtmUnheld(model, res.y, states, n, res.t, s, res.events) });
    } catch (e) {
      runs.push({ target: job.target, factor: job.factor, ok: false, error: rtmErrorMessage(e), seconds: (Date.now() - t0) / 1000 });
    }
  });
  const transfer = [];
  for (const run of runs) {
    if (run.ok) transfer.push(run.end.buffer, run.max.buffer, run.min.buffer, ...(run.series ? [run.series.buffer] : []));
  }
  return { reply: { type: 'each', id: msg.id, runs, species: names || [], keys: keys || [], cell: msg.cell, delta,
    ...(seriesKeys ? { seriesKeys, times: seriesTimes } : {}), seconds: (Date.now() - started) / 1000 }, transfer };
}

/*
  HOW FAR A RUN HOLDS: the run on show solved again under the solver
  settings the page sends -- its own, the tolerances tighter -- and read
  from the solver itself at the run's own stored times, so that each
  species in each cell is set against the run point by point. Of each:
  the largest difference over the run, as a share of the most it reaches
  there in either run -- or of a millionth of the most it reaches in any
  cell, or of `floor`, where either is more: the page sends the run's
  absolute tolerance over its relative one, the size below which a species
  was held to the one and not the other. So a cell a front barely touches,
  or a species smaller than the run was asked to resolve, is not judged on
  its last digits. And the stored point where the difference is largest,
  and what the careful run has there. The careful run is a
  model of its own, compiled again: the kept one answers the page's
  questions about the run on show and stays as it was. One that fails is
  compared as far as it got, and says why.
*/
function rtmCheck(msg, post) {
  const run = rtmRunFor(msg);
  if (!run) return { reply: { type: 'check', id: msg.id, missing: true }, transfer: [] };
  const s = msg.solver || {};
  const started = Date.now();
  const model = RtmModel.compile(run.text);
  const tend = s.tend > 0 ? s.tend : model.settings.TEND;
  // At the run's own steps: what lies between them was read off the solver's curve, and is no answer of its own to check.
  const rows = [];
  for (let i = 0; i < run.n; i++) if (!(run.between && run.between[i]) && run.t[i] <= tend * (1 + 1e-12)) rows.push(i);
  const times = Float64Array.from(rows, (i) => run.t[i]);
  let lastReport = 0;
  let res = null;
  let failed = '';
  try {
    res = FacsimileODE.runModel(model, { ...rtmSolveOptions(s, tend, (t, nsteps) => {
      const now = Date.now();
      if (now - lastReport < 250) return true;
      lastReport = now;
      post({ type: 'progress', id: msg.id, t, tend, nsteps, frac: Math.min(1, t / tend) });
      return true;
    }, model), outputTimes: times });
  } catch (e) {
    failed = rtmErrorMessage(e);
    res = e && e.partial ? e.partial : null;
  }
  const grid = res && res.grid;
  const m = grid ? Math.min(grid.t.length, times.length) : 0;
  if (!failed && m < times.length) failed = 'it did not reach every time the run stored';
  const base = { type: 'check', id: msg.id, failed, upTo: m,
    failedAt: failed && res && res.t && res.t.length ? res.t[res.t.length - 1] : null,
    steps: res && res.stats ? res.stats.nsteps : null, seconds: (Date.now() - started) / 1000 };
  if (m < 2) return { reply: { ...base, upTo: 0 }, transfer: [] };
  const width = run.width;
  const careful = rtmConcentrations(model, grid.y, m, width, grid.t);
  // The careful run's own amounts against what is read back of it, as of any run.
  const unheld = rtmUnheld(model, grid.y, careful, m, grid.t, s, res && res.events);
  rtmHoldFixed(model, careful, m, width);
  const ns = model.speciesNames.length;
  const nc = Math.min(model.cells, Math.floor(width / ns));
  const states = run.states;
  // The most each species reaches in each cell, in either run, and in any cell: what a difference is a share of.
  const peak = new Float64Array(nc * ns);
  const most = new Float64Array(ns);
  for (let c = 0; c < nc; c++) {
    for (let k = 0; k < ns; k++) {
      const j = c * ns + k;
      let p = 0;
      for (let i = 0; i < m; i++) {
        const a = Math.abs(states[rows[i] * width + j]);
        const b = Math.abs(careful[i * width + j]);
        if (a > p && a < Infinity) p = a;
        if (b > p && b < Infinity) p = b;
      }
      peak[j] = p;
      if (p > most[k]) most[k] = p;
    }
  }
  const floor = Number(msg.floor) > 0 ? Number(msg.floor) : 0;
  const moved = new Float64Array(nc * ns);
  const at = new Int32Array(nc * ns).fill(-1);
  const there = new Float64Array(nc * ns).fill(NaN);
  for (let c = 0; c < nc; c++) {
    for (let k = 0; k < ns; k++) {
      const j = c * ns + k;
      const scale = Math.max(peak[j], 1e-6 * most[k], floor);
      let d = 0;
      let iAt = -1;
      for (let i = 0; i < m; i++) {
        const a = states[rows[i] * width + j];
        const b = careful[i * width + j];
        // Where the run itself has no number there is nothing to check; where the careful run has none, it blew
        // up there, and that is the whole of it.
        if (!Number.isFinite(a)) continue;
        const x = Number.isFinite(b) ? Math.abs(a - b) : Infinity;
        if (x > d) { d = x; iAt = i; }
      }
      moved[j] = d === 0 ? 0 : scale > 0 ? d / scale : Infinity;
      at[j] = iAt < 0 ? -1 : rows[iAt];
      if (iAt >= 0) there[j] = careful[iAt * width + j];
    }
  }
  return { reply: { ...base, cells: nc, species: ns, moved, at, there, unheld }, transfer: [moved.buffer, at.buffer, there.buffer] };
}

/*
  FITTING: the numbers named -- a setting, a parameter, a species' start or
  what flows in, a relation's log K, a reaction's constant -- moved until the
  run is as near as it can be to what <DATA> measured, as PhreePlot's fit and
  Gibbs Studio's do: least squares by Levenberg and Marquardt, each
  derivative from a run with one number moved a little. An amount's residual
  is the log10 of the run's value over the one measured, pH, SI and the like
  the difference. A number above zero is fitted in its logarithm, so that it
  stays above zero and its steps are relative; a log K and the temperature as
  they are. The standard errors and correlations are those of the Jacobian at
  the end, the misfit's variance taken from the residuals.
*/
/** Each value <DATA> measured of the columns asked for, where it is in the model and what kind of residual it has. */
function rtmFitPoints(model, columns, tend) {
  const stride = model.stride || 1;
  const points = [];
  let skipped = 0;
  model.data.forEach((tab, ti) => {
    tab.columns.forEach((key, j) => {
      // A column's standard deviation, sd(Ca+2), is read with the column.
      if (/^sd\(.+\)$/.test(key)) return;
      if (columns && !columns.includes(key)) return;
      const k = model.speciesNames.indexOf(key);
      const q = k >= 0 ? -1 : model.quantities.findIndex((qq) => qq.key === key);
      const index = q >= 0 && model.quantities[q].axis === 'index';
      const jsd = tab.columns.indexOf(`sd(${key})`);
      for (const row of tab.rows) {
        const value = row[j + 1];
        if (value === null) continue;
        // An amount is compared in its logarithm, which none and less have not got.
        if (!index && !(value > 0)) { skipped++; continue; }
        const sd = jsd >= 0 ? row[jsd + 1] : null;
        if (tab.kind === 'time') {
          points.push({ table: ti, kind: 'time', t: row[0], cell: (tab.cell || 0) * stride + Math.min(tab.layer || 0, stride - 1),
            x: null, key, k, q, index, value, sd });
        } else if (tab.kind === 'speciation') {
          points.push({ table: ti, kind: 'speciation', axis: tab.axis, species: tab.species || null,
            pH: tab.pH !== undefined ? tab.pH : null, t: null, cell: (tab.cell || 0) * stride, x: row[0], key, k, q, index, value, sd });
        } else if (tab.kind === 'depth') {
          // Into the rock behind a cell: cell is the model cell of its fracture water, x the depth from the wall.
          points.push({ table: ti, kind: 'depth', t: tab.at !== null ? tab.at : tend, cell: (tab.cell || 0) * stride, layer: 0,
            x: row[0], key, k, q, index, value, sd });
        } else {
          points.push({ table: ti, kind: 'distance', t: tab.at !== null ? tab.at : tend, cell: null, layer: Math.min(tab.layer || 0, stride - 1),
            x: row[0], key, k, q, index, value, sd });
        }
      }
    });
  });
  return { points, skipped };
}

/*
  THE WATERS OF A TABLE AGAINST pH, pe, Eh OR AN ELEMENT IN THE SYSTEM, as
  a fit reads them: the water of the table's cell as the model starts it,
  held at each value and speciated there as the Diagrams tab speciates it,
  walking up the values from the water and each from the one before; the
  water itself where one does not settle from the one before. Against
  sys(Zn), each value is the element's total in the cell, set as Diagrams
  sets a log total, and the pH stays where the water has it unless the
  table holds it, pH = 6.5 on its line, as any table of a water may. A map
  from each value to its water, and the model they are of. Throws where a
  water does not settle at all. A table with a water of its own, Zn+2 =
  1e-4 on its line, is of the text with those species started there,
  compiled afresh (rtmTableText).
*/
function rtmTableText(text, tab) {
  let out = text;
  for (const [name, v] of tab.water || []) out = RtmModel.withValue(out, { kind: 'initial', name }, v);
  return out;
}

/** What a table of a water is against, as its first column names it: pH, pe, Eh or sys(Zn). */
function rtmTableAxisName(tab) {
  return tab.axis === 'tot' ? `sys(${tab.species})` : tab.axis;
}

function rtmSpeciationTable(model, tab, values) {
  const stride = model.stride || 1;
  // A total held in its logarithm, as Diagrams varies one.
  const held = tab.axis === 'tot' ? values.map((x) => Math.log10(x)) : values;
  const S = rtmDiagramSetup({ model, at: 'start', cell: (tab.cell || 0) * stride,
    axes: [{ kind: tab.axis, species: tab.species, values: held }], pHAt: tab.pH !== undefined ? tab.pH : null });
  const waters = new Map();
  let cur = Float64Array.from(S.base);
  let lnGamma = S.holds.map(() => 0);
  values.forEach((x, i) => {
    let y = Float64Array.from(cur);
    let g = lnGamma.slice();
    let ok = false;
    try { ok = S.settle(y, [held[i], 0], g); } catch (e) { ok = false; }
    if (!ok) {
      y = Float64Array.from(S.base);
      g = S.holds.map(() => 0);
      try { ok = S.settle(y, [held[i], 0], g); } catch (e) { ok = false; }
    }
    if (!ok) throw new Error(`the water${model.fracture > 1 ? ` of cell ${tab.cell || 0}` : ''} does not settle at ${rtmTableAxisName(tab)} ${x}`);
    cur = y;
    lnGamma = g;
    waters.set(x, y);
  });
  return { waters, t: S.t, model };
}

/** A key's value in model cell `cell` of concentrations c at time t: a species', or a quantity's. */
function rtmValueAt(model, c, t, cell, k, q, out) {
  if (k >= 0) return c[cell * model.speciesNames.length + k];
  model.quantitiesAt(c, t, cell, [q], out);
  return out[0];
}

/** Along the fracture at distance x: between the two cells either side, as a straight line; past the ends, the end cell. */
function rtmValueAlong(model, c, t, layer, x, k, q, out) {
  const nf = model.fracture;
  const stride = model.stride || 1;
  const xs = model.grid.centres;
  const at = (i) => rtmValueAt(model, c, t, i * stride + layer, k, q, out);
  if (nf === 1 || x <= xs[0]) return at(0);
  if (x >= xs[nf - 1]) return at(nf - 1);
  let i = 0;
  while (i < nf - 2 && xs[i + 1] < x) i++;
  const f = (x - xs[i]) / (xs[i + 1] - xs[i]);
  return at(i) * (1 - f) + at(i + 1) * f;
}

/**
  Into the rock behind the cell whose fracture water is model cell `base`, at depth x from the wall: the fracture's water
  at nought, each layer at its centre, a straight line between; past the last layer's centre, the last layer.
*/
function rtmValueDepth(model, c, t, base, x, k, q, out) {
  const ys = model.matrix ? model.matrix.centre : [];
  const at = (j) => rtmValueAt(model, c, t, base + j, k, q, out);
  if (!ys.length || x <= 0) return at(0);
  if (x >= ys[ys.length - 1]) return at(ys.length);
  let j = 0;
  let lo = 0;
  while (j < ys.length && ys[j] < x) { lo = ys[j]; j++; }
  const f = (x - lo) / (ys[j] - lo);
  return at(j) * (1 - f) + at(j + 1) * f;
}

/*
  THE CHANCE OF A CHI-SQUARE AT LEAST AS LARGE, on nu degrees of freedom:
  Q(nu/2, x/2), the upper regularised incomplete gamma function -- its
  series below a + 1, Lentz's continued fraction above, as Numerical
  Recipes gives them -- with ln Gamma by Lanczos' approximation (g = 7,
  nine terms, to 1e-15).
*/
function rtmLnGamma(z) {
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * z))) - rtmLnGamma(1 - z);
  const x = z - 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
function rtmChiSquareTail(x, nu) {
  const a = nu / 2;
  const z = x / 2;
  if (!(z > 0)) return 1;
  const lead = -z + a * Math.log(z) - rtmLnGamma(a);
  if (z < a + 1) {
    let sum = 1 / a;
    let del = sum;
    for (let n = 1; n < 1000; n++) {
      del *= z / (a + n);
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-16) break;
    }
    return Math.max(0, 1 - sum * Math.exp(lead));
  }
  const tiny = 1e-300;
  let b = z + 1 - a;
  let c = 1 / tiny;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-16) break;
  }
  return Math.exp(lead) * h;
}

/** x of A x = b, A small and dense, by Gaussian elimination with partial pivoting; null where A is singular. */
function rtmSolveSmall(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let best = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[best][col])) best = r;
    if (!(Math.abs(M[best][col]) > 0)) return null;
    [M[col], M[best]] = [M[best], M[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      if (f) for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/**
 * What the measurements say of fitted numbers they cannot all tell apart,
 * from the normal equations' matrix A = J'J and the residuals' variance:
 * { cov, corr, free }. A combination of the numbers that changes nothing
 * measured has an eigenvalue of nought in A, to the errors of the runs; the
 * numbers in it are `free`, none of them determined, and their correlation is
 * the one they have along it. What is left of A is inverted, for the rest of
 * the numbers and for the curve, which such a combination does not move.
 */
function rtmLooseCovariance(A, scale) {
  const n = A.length;
  // Each number in units of what it does, so that one that does much hides none that does little.
  const size = A.map((row, i) => Math.sqrt(Math.max(row[i], 0)));
  const M = A.map((row, a) => row.map((v, b) => (size[a] > 0 && size[b] > 0 ? v / (size[a] * size[b]) : 0)));
  const V = A.map((_, a) => A.map((__, b) => (a === b ? 1 : 0)));
  // Jacobi's rotations: for the few numbers of a fit, a handful of rounds.
  for (let round = 0; round < 60; round++) {
    let off = 0;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) off = Math.max(off, Math.abs(M[a][b]));
    if (off < 1e-15) break;
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        if (M[a][b] === 0) continue;
        const h = (M[b][b] - M[a][a]) / (2 * M[a][b]);
        const tan = (h >= 0 ? 1 : -1) / (Math.abs(h) + Math.sqrt(h * h + 1));
        const cos = 1 / Math.sqrt(tan * tan + 1);
        const sin = tan * cos;
        for (let k = 0; k < n; k++) { const x = M[k][a]; const y = M[k][b]; M[k][a] = cos * x - sin * y; M[k][b] = sin * x + cos * y; }
        for (let k = 0; k < n; k++) { const x = M[a][k]; const y = M[b][k]; M[a][k] = cos * x - sin * y; M[b][k] = sin * x + cos * y; }
        for (let k = 0; k < n; k++) { const x = V[k][a]; const y = V[k][b]; V[k][a] = cos * x - sin * y; V[k][b] = sin * x + cos * y; }
      }
    }
  }
  const seen = M.map((row, k) => row[k] > 1e-7);
  const over = (a, b, held) => {
    let v = 0;
    for (let k = 0; k < n; k++) if (seen[k] === held) v += (V[a][k] * V[b][k]) / (held ? M[k][k] : 1);
    return v;
  };
  const none = A.map((_, a) => over(a, a, false));
  const free = none.map((v, a) => a).filter((a) => none[a] > 1e-4 || !(size[a] > 0));
  const cov = A.map((_, a) => A.map((__, b) => (size[a] > 0 && size[b] > 0 ? (scale * over(a, b, true)) / (size[a] * size[b]) : 0)));
  const corr = A.map((_, a) => A.map((__, b) => {
    if (a === b) return 1;
    if (!(size[a] > 0) || !(size[b] > 0)) return null;
    const [fa, fb] = [free.includes(a), free.includes(b)];
    if (fa && fb) return Math.max(-1, Math.min(1, over(a, b, false) / Math.sqrt(none[a] * none[b])));
    return fa || fb ? null : cov[a][b] / Math.sqrt(cov[a][a] * cov[b][b]);
  }));
  return { cov, corr, free };
}

function rtmFit(msg, post) {
  const s = msg.solver || {};
  const params = msg.params;
  const np = params.length;
  if (!np) throw new Error('Name at least one number to fit.');
  const logged = params.map((p) => p.kind !== 'logK' && !(p.kind === 'setting' && p.name === 'TEMPERATURE'));
  params.forEach((p, i) => {
    if (!Number.isFinite(p.start)) throw new Error(`${p.name}: give it a number to start from.`);
    if (logged[i] && !(p.start > 0)) {
      throw new Error(`${p.name} is fitted in its logarithm, so that it stays above zero: give it a start above zero.`);
    }
  });
  const fromTheta = (th, i) => (logged[i] ? 10 ** th : th);
  const textAt = (theta) => {
    let text = msg.text;
    params.forEach((p, i) => { text = RtmModel.withValue(text, p, fromTheta(theta[i], i)); });
    return text;
  };
  let theta = params.map((p, i) => (logged[i] ? Math.log10(p.start) : p.start));
  const model0 = RtmModel.compile(textAt(theta));
  const tend0 = s.tend > 0 ? s.tend : model0.settings.TEND;
  const { points, skipped } = rtmFitPoints(model0, msg.columns || null, tend0);
  const n = points.length;
  if (!n) throw new Error('<DATA> has no values of the columns asked for to fit to.');
  // The points of a run, in time or in distance, and those of a water held at a pH, a pe or an Eh, which need no run.
  const times = [...new Set(points.filter((p) => p.kind !== 'speciation').map((p) => p.t))].sort((a, b) => a - b);
  if (times.length && times[times.length - 1] > tend0 * (1 + 1e-12)) {
    throw new Error(`<DATA> has a value at ${times[times.length - 1]}, after the run ends at ${tend0}: run it longer (TEND).`);
  }
  /*
    WEIGHTED, where <DATA> gives each value a standard deviation, sd(Ca+2):
    each residual over its own, in its own units -- for an amount, compared
    in its log10, sd / (value ln 10) -- so that the misfit is chi-square and
    the standard errors come from the standard deviations given, not from
    the scatter. Every value fitted, or none: a misfit half of numbers over
    their deviations and half of bare numbers means nothing.
  */
  const weighted = points.some((p) => p.sd !== null);
  if (weighted && points.some((p) => p.sd === null)) {
    const bare = [...new Set(points.filter((p) => p.sd === null).map((p) => p.key))];
    throw new Error(`Some values fitted have a standard deviation and some have not (${bare.join(', ')}): give one, `
      + `sd(${bare[0]}), to every value fitted, or to none.`);
  }
  points.forEach((p) => { p.sdr = !weighted ? 1 : p.index ? p.sd : p.sd / (p.value * Math.LN10); });
  const specTables = [...new Set(points.filter((p) => p.kind === 'speciation').map((p) => p.table))];
  // A table's own water: the text at theta with its species started as the table says, compiled; else the model itself.
  const tableModel = (model, th, ti) => (model.data[ti].water && model.data[ti].water.length
    ? RtmModel.compile(rtmTableText(textAt(th), model.data[ti])) : model);
  const specValues = new Map(specTables.map((ti) => [ti,
    [...new Set(points.filter((p) => p.table === ti).map((p) => p.x))].sort((a, b) => a - b)]));
  const out1 = new Float64Array(1);
  let runs = 0;
  // What each run the fit makes held, against what is shown of it (rtmUnheld): how many of them part, of how many, and
  // the one furthest past what it was allowed, with the numbers it was run at.
  const unheld = { off: 0, of: 0, worst: null };
  const tallyUnheld = (u, th) => {
    unheld.of++;
    if (!u) return;
    unheld.off++;
    if (!unheld.worst || u.worst > unheld.worst.worst) unheld.worst = { ...u, values: params.map((_, i) => fromTheta(th[i], i)) };
  };
  const maxRuns = msg.maxRuns || 60 * (np + 2);
  let lastReport = 0;
  const history = [];
  // The residuals at theta, from a run of the text with those numbers; keep the run when asked.
  const evaluate = (th, keep = false) => {
    if (runs >= maxRuns) throw Object.assign(new Error('the runs allowed are used up'), { budget: true });
    runs++;
    const model = RtmModel.compile(textAt(th));
    let res = null;
    let conc = null;
    if (times.length) {
      const tend = s.tend > 0 ? s.tend : model.settings.TEND;
      res = FacsimileODE.runModel(model, { ...rtmSolveOptions(s, tend, () => true, model), outputTimes: times,
        maxPoints: keep ? 400 : 4 });
      if (!res.grid || res.grid.t.length < times.length) throw new Error('the run did not reach every time measured');
      conc = res.grid.y.map((y, i) => (model.toConcentrations ? model.toConcentrations(y, res.grid.t[i]) : y));
      tallyUnheld(rtmUnheld(model, res.grid.y, conc, res.grid.t.length, res.grid.t, s, res.events), th);
    }
    // Each table against pH, pe, Eh or sys(): its water speciated at every value it measured, with these numbers -- a table
    // with a water of its own, of the text with its species started there.
    const spec = new Map(specTables.map((ti) => [ti, rtmSpeciationTable(tableModel(model, th, ti), model.data[ti], specValues.get(ti))]));
    const r = new Float64Array(n);
    points.forEach((p, i) => {
      let v;
      if (p.kind === 'speciation') {
        const w = spec.get(p.table);
        v = rtmValueAt(w.model, w.waters.get(p.x), w.t, p.cell, p.k, p.q, out1);
      } else {
        const c = conc[times.indexOf(p.t)];
        v = p.kind === 'time' ? rtmValueAt(model, c, p.t, p.cell, p.k, p.q, out1)
          : p.kind === 'depth' ? rtmValueDepth(model, c, p.t, p.cell, p.x, p.k, p.q, out1)
            : rtmValueAlong(model, c, p.t, p.layer, p.x, p.k, p.q, out1);
      }
      r[i] = (p.index ? v - p.value : Math.log10(Math.max(v, 1e-300) / p.value)) / p.sdr;
    });
    let ssr = 0;
    for (const x of r) ssr += x * x;
    if (!Number.isFinite(ssr)) throw new Error('the run gave no number at a point measured');
    const now = Date.now();
    if (post && now - lastReport > 250) {
      lastReport = now;
      post({ type: 'progress', id: msg.id, runs, maxRuns, ssr: history.length ? history[history.length - 1].ssr : ssr,
        iteration: history.length, frac: Math.min(1, runs / maxRuns) });
    }
    return keep ? { r, ssr, model, res, conc } : { r, ssr };
  };
  const step = (i) => (logged[i] ? 1e-3 : 1e-4 * Math.max(1, Math.abs(theta[i])));
  // How much the solver's tolerance alone moves the misfit: 2 |r| |dr|, each residual off by rtol / ln 10. A speciation
  // alone, no run, settles to the rounding: 1e-10 of a value.
  const rtolRun = !times.length ? 1e-10 : Number(s.rtol) > 0 ? Number(s.rtol) : 1e-6;
  // Weighted, a residual's noise is over its standard deviation: the smallest deviation the largest.
  const noiseScale = weighted ? Math.max(...points.map((p) => 1 / p.sdr)) : 1;
  const noise = (ssr) => 2 * Math.sqrt(ssr * n) * (rtolRun / Math.LN10) * noiseScale;
  // Forward differences to steer by; central ones at the end, for the standard errors, whose forward bias is half a step.
  const jacobian = (th, r0, central = false) => {
    const J = Array.from({ length: n }, () => new Float64Array(np));
    for (let j = 0; j < np; j++) {
      const h = step(j);
      const up = th.slice();
      up[j] += h;
      const r2 = evaluate(up).r;
      let r1 = r0;
      if (central) {
        const down = th.slice();
        down[j] -= h;
        r1 = evaluate(down).r;
      }
      for (let i = 0; i < n; i++) J[i][j] = (r2[i] - r1[i]) / (central ? 2 * h : h);
    }
    return J;
  };
  /** J'J, the normal equations' matrix. */
  const normal = (jac) => Array.from({ length: np }, (_, a) => Array.from({ length: np }, (_, b) => {
    let v = 0;
    for (let i = 0; i < n; i++) v += jac[i][a] * jac[i][b];
    return v;
  }));
  const started = Date.now();
  let cur = evaluate(theta);
  const ssr0 = cur.ssr;
  // How far off each point was at the numbers the fit starts from, for what it gained to be told.
  const { r: r0 } = cur;
  history.push({ iteration: 0, ssr: cur.ssr, runs });
  let lambda = 1e-3;
  let why = '';
  let J = null;
  /*
    The most any point is moved by each number -- made ten times as large where
    it is fitted in its logarithm, a unit of log K, any other by its own size.
    Under a thousandth of a decade, 0.2 %, nothing measured says anything of it.
  */
  const decades = (j) => logged[j] || params[j].kind === 'logK';
  const pullOf = (jac) => params.map((_, j) => jac.reduce((most, row, i) => Math.max(most, Math.abs(row[j]) * points[i].sdr), 0)
    * (decades(j) ? 1 : Math.max(1, Math.abs(theta[j]))));
  /*
    LOOKED FOR. A number that does nothing where it starts -- a rate constant
    guessed at a millionth of what it is, or at a million times as much --
    leaves the fit no slope to go by. It is tried ten times more and ten times
    less, a hundred times, and so on to ten decades either way, on in the
    direction where the run comes nearer until it comes no nearer; and the fit
    goes on from the nearest.
  */
  const sought = [];
  const begun = theta;
  let pull0 = null;
  const seek = (pulls) => {
    pull0 = pulls;
    let went = false;
    pulls.forEach((pull, j) => {
      if (pull >= 1e-3 || !decades(j)) return;
      const from = theta[j];
      let best = null;
      const tryAt = (far) => {
        const trial = theta.slice();
        trial[j] = from + far;
        let next = null;
        // Where the text cannot be run with it, or the run fails, it is no better there.
        try { next = evaluate(trial); } catch (e) { if (e.budget) throw e; return false; }
        const so = (best ? best.next : cur).ssr;
        // Nearer by a thousandth at the least, and by more than the runs' own errors: what does nothing is not to wander.
        if (!(next.ssr < so * 0.999 - noise(so))) return false;
        best = { trial, next, far };
        return true;
      };
      for (let far = 1; far <= 10 && !best; far++) if (!tryAt(far)) tryAt(-far);
      if (!best) return;
      const side = Math.sign(best.far);
      for (let far = Math.abs(best.far) + 1; far <= 11 && tryAt(side * far); far++);
      theta = best.trial;
      cur = best.next;
      went = true;
      sought.push({ index: j, from: fromTheta(from, j), to: fromTheta(theta[j], j) });
      history.push({ iteration: 0, ssr: cur.ssr, runs });
    });
    return went;
  };
  try {
    for (let it = 1; it <= (msg.maxIter || 50); it++) {
      J = jacobian(theta, cur.r);
      if (it === 1 && seek(pullOf(J))) J = jacobian(theta, cur.r);
      // One that does nothing here stays where it is: the errors of the runs, taken for its slope, would send it a decade off at every step and hold the rest back.
      const does = pullOf(J).map((v) => v >= 1e-3);
      if (does.some(Boolean)) for (const row of J) does.forEach((d, j) => { if (!d) row[j] = 0; });
      const A = normal(J);
      const g = Array.from({ length: np }, (_, a) => {
        let v = 0;
        for (let i = 0; i < n; i++) v += J[i][a] * cur.r[i];
        return v;
      });
      let accepted = false;
      let refused = 0;
      while (refused < 6) {
        const Ad = A.map((row, a) => row.map((v, b) => (a === b ? v + lambda * Math.max(v, 1e-12) : v)));
        let d = rtmSolveSmall(Ad, g.map((v) => -v));
        if (!d) { lambda *= 10; refused++; continue; }
        // A decade, or a unit of log K, at most a step: the misfit's quadratic is not to be trusted further.
        const big = Math.max(...d.map(Math.abs));
        if (big > 1) d = d.map((v) => v / big);
        /*
          What the step should take off the misfit, by the quadratic. Where
          that is below what the runs' own tolerance moves the misfit by --
          every residual off by rtol of its value, log10 of 1 + rtol at the
          most -- no run can tell a better number from this one: this is the
          least, as near as the solver can say.
        */
        let pred = 0;
        for (let a = 0; a < np; a++) {
          pred -= g[a] * d[a];
          for (let b = 0; b < np; b++) pred -= 0.5 * d[a] * A[a][b] * d[b];
        }
        if (pred <= Math.max(1e-10 * cur.ssr, noise(cur.ssr)) + 1e-300) {
          why = 'the misfit is at its least, as near as the solver\'s tolerance can tell';
          break;
        }
        const trial = theta.map((v, a) => v + d[a]);
        let next = null;
        try { next = evaluate(trial); } catch (e) { if (e.budget) throw e; next = null; }
        if (next && next.ssr < cur.ssr) {
          const drop = cur.ssr - next.ssr;
          theta = trial;
          cur = next;
          lambda = Math.max(lambda / 10, 1e-9);
          accepted = true;
          history.push({ iteration: it, ssr: cur.ssr, runs });
          if (drop <= 1e-10 * cur.ssr + 1e-300 || Math.max(...d.map(Math.abs)) < 1e-8) why = 'the misfit stopped falling';
          break;
        }
        lambda *= 10;
        refused++;
      }
      if (why) break;
      if (!accepted) { why = 'no step made the misfit smaller: it is at its least, as near as the solver\'s tolerance can tell'; break; }
      if (cur.ssr === 0) { why = 'the misfit is zero'; break; }
    }
    if (!why) why = 'the iterations allowed are used up';
  } catch (e) {
    if (!e.budget) throw e;
    why = 'the runs allowed are used up';
  }
  // A number that did nothing where it started, and does nothing where it ended, has been moved by the errors of the runs: back to where it was.
  if (J && pull0) {
    const now = pullOf(J);
    const back = theta.map((v, j) => (now[j] < 1e-3 && pull0[j] < 1e-3 ? begun[j] : v));
    if (back.some((v, j) => v !== theta[j])) {
      try { if (evaluate(back).ssr <= cur.ssr * 1.001 + 10 * noise(cur.ssr)) theta = back; } catch (e) { /* it cannot be run there now: it stays where it is */ }
    }
  }
  // At the end: the Jacobian there for the standard errors, and the run itself, kept to draw.
  let cov = null;
  let corr = null;
  let free = [];
  let sd = null;
  const best = evaluate(theta, true);
  // Weighted, the covariance is (J'J)^-1 of the residuals over their deviations, as it stands; unweighted, scaled by the
  // scatter the residuals show, which needs a point more than the numbers fitted.
  if (weighted ? n >= np : n > np) {
    try {
      J = jacobian(theta, best.r, true);
      const A = normal(J);
      if (n > np) sd = Math.sqrt(best.ssr / (n - np));
      const scale = weighted ? 1 : sd * sd;
      const inv = Array.from({ length: np }, (_, a) => rtmSolveSmall(A, Array.from({ length: np }, (_, b) => (a === b ? 1 : 0))));
      /*
        How much less is known of each number for the others being fitted with
        it, 1 for one that has nothing to do with them. Beyond 1e7 the matrix
        is singular to the errors of the runs, and its inverse is those errors
        and nothing else -- a variance below nought as likely as not.
      */
      const well = inv.every((col, a) => col && col.every(Number.isFinite) && col[a] * A[a][a] > 0.5 && col[a] * A[a][a] < 1e7);
      if (well) cov = inv.map((col, a) => col.map((v, b) => scale * inv[b][a]));
      else ({ cov, corr, free } = rtmLooseCovariance(A, scale));
    } catch (e) { if (!e.budget) throw e; }
  }
  const se = cov ? cov.map((row, a) => (free.includes(a) ? null : Math.sqrt(Math.max(0, row[a])))) : null;
  if (cov && !corr) corr = cov.map((row, a) => row.map((v, b) => v / Math.sqrt(cov[a][a] * cov[b][b])));
  const pull = J && pullOf(J);
  // The best run where it was measured: each table's columns at its cell along the run, or along the column at its time;
  // a table against pH, pe or Eh its water speciated at 101 values from a little below the least measured to a little above
  // the most, or at those measured alone where the water does not settle that far out.
  const { model, res } = best;
  const conc = res ? res.y.map((y, i) => (model.toConcentrations ? model.toConcentrations(y, res.t[i]) : y)) : null;
  // The fitted run at every point it stored, whose curves are drawn: one of the runs already counted, at more points.
  const fittedUnheld = res ? rtmUnheld(model, res.y, conc, res.t.length, res.t, s, res.events) : null;
  if (fittedUnheld) {
    unheld.fitted = true;
    if (!unheld.off) unheld.off = 1;
    if (!unheld.worst || fittedUnheld.worst > unheld.worst.worst) {
      unheld.worst = { ...fittedUnheld, values: params.map((_, i) => fromTheta(theta[i], i)) };
    }
  }
  const curves = [];
  const seen = new Set();
  const specCurve = new Map();
  for (const p of points) {
    const id = p.kind === 'time' ? `t|${p.cell}|${p.key}` : p.kind === 'speciation' ? `s|${p.table}|${p.key}`
      : p.kind === 'depth' ? `d|${p.t}|${p.cell}|${p.key}` : `x|${p.t}|${p.layer}|${p.key}`;
    if (seen.has(id)) continue;
    seen.add(id);
    if (p.kind === 'speciation') {
      if (!specCurve.has(p.table)) {
        const vals = specValues.get(p.table);
        // A total over decades, in its logarithm: a little either side of the least and the most measured, evenly in log.
        const inLog = model.data[p.table].axis === 'tot';
        const lo = inLog ? Math.log10(vals[0]) : vals[0];
        const hi = inLog ? Math.log10(vals[vals.length - 1]) : vals[vals.length - 1];
        const pad = hi > lo ? 0.05 * (hi - lo) : 0.5;
        const grid = Array.from({ length: 101 }, (_, i) => {
          const v = lo - pad + ((hi - lo + 2 * pad) * i) / 100;
          return inLog ? 10 ** v : v;
        });
        const tm = tableModel(model, theta, p.table);
        let w;
        try { w = { x: grid, ...rtmSpeciationTable(tm, model.data[p.table], grid) }; } catch (e) {
          w = { x: vals, ...rtmSpeciationTable(tm, model.data[p.table], vals) };
        }
        specCurve.set(p.table, w);
      }
      const w = specCurve.get(p.table);
      curves.push({ kind: 'speciation', axis: p.axis, species: p.species, pH: p.pH, table: p.table, cell: p.cell, key: p.key,
        k: p.k, q: p.q, index: p.index, water: model.data[p.table].water || [], x: w.x.slice(),
        y: w.x.map((x) => rtmValueAt(w.model, w.waters.get(x), w.t, p.cell, p.k, p.q, out1)) });
    } else if (p.kind === 'time') {
      curves.push({ kind: 'time', cell: p.cell, key: p.key, k: p.k, q: p.q, index: p.index, x: Array.from(res.t),
        y: conc.map((c, i) => rtmValueAt(model, c, res.t[i], p.cell, p.k, p.q, out1)) });
    } else if (p.kind === 'depth') {
      // Into the rock: the fracture's water at nought, then each layer at its centre.
      const c = best.conc[times.indexOf(p.t)];
      const ys = [0, ...Array.from(model.matrix.centre)];
      curves.push({ kind: 'depth', t: p.t, cell: p.cell, key: p.key, k: p.k, q: p.q, index: p.index, x: ys,
        y: ys.map((_, j) => rtmValueAt(model, c, p.t, p.cell + j, p.k, p.q, out1)) });
    } else {
      const c = best.conc[times.indexOf(p.t)];
      const stride = model.stride || 1;
      const xs = Array.from(model.grid.centres.slice(0, model.fracture));
      curves.push({ kind: 'distance', t: p.t, layer: p.layer, key: p.key, k: p.k, q: p.q, index: p.index, x: xs,
        y: xs.map((_, i) => rtmValueAt(model, c, p.t, i * stride + p.layer, p.k, p.q, out1)) });
    }
  }
  /*
    THE BAND, about 95 % either way of the fitted run: 1.96 of its standard
    deviation from the fitted numbers' covariance by the delta method,
    g' C g, g the run's derivative in each number fitted (in theta, as C is)
    -- an amount's in its log10, as the fit compares amounts, so that the
    band goes as a factor either way and stays above nought; pH, a share
    and the like as they are. At each point measured g is the Jacobian's own
    row, times the point's deviation; along each curve, central differences
    of the curves at theta a fit's step either side, worked out as the
    curves are -- a run with the curves' times among its output times, a
    table's water at its curve's values. None without a covariance, nor
    where a curve moved off does not settle.
  */
  const BAND = 1.96;
  const spread = (g) => {
    let v = 0;
    for (let a = 0; a < np; a++) for (let b = 0; b < np; b++) v += g[a] * cov[a][b] * g[b];
    return BAND * Math.sqrt(Math.max(0, v));
  };
  const banded = (y, w, index) => (!Number.isFinite(y) || !Number.isFinite(w) ? [null, null]
    : index ? [y - w, y + w] : y > 0 ? [y / 10 ** w, y * 10 ** w] : [null, null]);
  const pointBand = cov && J ? points.map((p, i) => {
    const run = p.index ? p.value + best.r[i] * p.sdr : p.value * 10 ** (best.r[i] * p.sdr);
    return banded(run, spread(J[i].map((x) => x * p.sdr)), p.index);
  }) : null;
  if (cov) {
    const curvesAt = (th) => {
      const m = RtmModel.compile(textAt(th));
      const at = new Map();
      const runTimes = [...new Set(curves.flatMap((c) => (c.kind === 'time' ? c.x : c.kind === 'distance' || c.kind === 'depth'
        ? [c.t] : [])))]
        .sort((a, b) => a - b);
      if (runTimes.length) {
        const tend = s.tend > 0 ? s.tend : m.settings.TEND;
        const r = FacsimileODE.runModel(m, { ...rtmSolveOptions(s, tend, () => true, m), outputTimes: runTimes, maxPoints: 4 });
        if (!r.grid || r.grid.t.length < runTimes.length) throw new Error('the run did not reach every time of the curves');
        runTimes.forEach((t, i) => at.set(t, m.toConcentrations ? m.toConcentrations(r.grid.y[i], r.grid.t[i]) : r.grid.y[i]));
        tallyUnheld(rtmUnheld(m, r.grid.y, runTimes.map((t) => at.get(t)), runTimes.length, r.grid.t, s, r.events), th);
      }
      const stride = m.stride || 1;
      const spec = new Map();
      return curves.map((c) => {
        if (c.kind === 'time') return c.x.map((t) => rtmValueAt(m, at.get(t), t, c.cell, c.k, c.q, out1));
        if (c.kind === 'distance') return c.x.map((_, i) => rtmValueAt(m, at.get(c.t), c.t, i * stride + c.layer, c.k, c.q, out1));
        if (c.kind === 'depth') return c.x.map((_, j) => rtmValueAt(m, at.get(c.t), c.t, c.cell + j, c.k, c.q, out1));
        if (!spec.has(c.table)) spec.set(c.table, rtmSpeciationTable(tableModel(m, th, c.table), m.data[c.table], c.x));
        const w = spec.get(c.table);
        return c.x.map((x) => rtmValueAt(w.model, w.waters.get(x), w.t, c.cell, c.k, c.q, out1));
      });
    };
    const tr = (c, v) => (c.index ? v : Math.log10(Math.max(v, 1e-300)));
    try {
      const g = curves.map((c) => c.y.map(() => new Float64Array(np)));
      for (let j = 0; j < np; j++) {
        const h = step(j);
        const up = theta.slice();
        const dn = theta.slice();
        up[j] += h;
        dn[j] -= h;
        const yu = curvesAt(up);
        const yd = curvesAt(dn);
        curves.forEach((c, q) => c.y.forEach((_, i) => { g[q][i][j] = (tr(c, yu[q][i]) - tr(c, yd[q][i])) / (2 * h); }));
      }
      curves.forEach((c, q) => {
        const both = c.y.map((y, i) => banded(y, spread(g[q][i]), c.index));
        c.band = { lo: both.map((b) => b[0]), hi: both.map((b) => b[1]) };
      });
    } catch (e) {
      // A curve moved off that does not settle: no band, the fit as it is.
      for (const c of curves) delete c.band;
    }
  }
  for (const c of curves) { delete c.k; delete c.q; }
  return {
    type: 'fit', id: msg.id, why, runs, seconds: (Date.now() - started) / 1000, n, np, skipped, ssr0, ssr: best.ssr, sd, weighted,
    unheld: unheld.off ? unheld : null,
    // Weighted: the misfit is chi-square on n - np degrees of freedom, and the chance of one at least as large by the deviations alone.
    chi2: weighted ? best.ssr : null, dof: n - np,
    pChi2: weighted && n > np ? rtmChiSquareTail(best.ssr, n - np) : null,
    params: params.map((p, i) => ({ kind: p.kind, name: p.name, start: p.start, logged: logged[i], value: fromTheta(theta[i], i),
      theta: theta[i], se: se ? se[i] : null, pull: pull ? pull[i] : null })),
    corr, free, sought,
    history,
    points: points.map((p, i) => ({ kind: p.kind, axis: p.axis || null, species: p.species || null,
      pH: p.kind === 'speciation' ? p.pH : null, table: p.table, t: p.t, x: p.x, cell: p.cell, key: p.key,
      water: p.kind === 'speciation' ? model0.data[p.table].water || [] : null,
      index: p.index, value: p.value, residual: best.r[i] * p.sdr, before: r0[i] * p.sdr, sd: p.sd, normalized: weighted ? best.r[i] : null,
      band: pointBand ? pointBand[i] : null })),
    curves,
    // The column of the fitted run, which is where its points and its curves in distance are.
    column: rtmColumn(model),
    text: textAt(theta),
  };
}

/** The solver a run is given, what it does not say of the method and the tolerances as the model's own text has it: METHOD, RTOL and ATOL. */
function rtmSolver(s, model) {
  const own = model && model.settings ? RtmModel.solverOf(model.settings) : {};
  return { ...s, method: s.method || own.method || 'ndf', bdf: !!(s.bdf || (!s.method && own.bdf)), rtol: s.rtol || own.rtol, atol: s.atol || own.atol };
}

/** The solver's options for a run, from the page's settings (solverPayload in rtm-ui-solver.js): a run's and a sweep's alike. */
function rtmSolveOptions(given, tend, onProgress, model) {
  const s = rtmSolver(given, model);
  // The panel's maximum step, or where it is 0 the model's own MAX_STEP.
  const hmaxModel = model && model.settings && model.settings.MAX_STEP > 0 ? model.settings.MAX_STEP : 0;
  const { method } = s;
  const viaJulia = typeof FacsimileOdeJulia !== 'undefined' && FacsimileOdeJulia.is(method);
  return {
    solver: viaJulia ? FacsimileOdeJulia.solver(method) : method,
    tend,
    rtol: s.rtol,
    atol: s.atol,
    nonNegative: !!s.nonNegative,
    matrix: s.matrix || 'auto',
    // Every κ zero: the NDF as the plain BDFs, QNDF as QBDF.
    bdf: s.bdf,
    maxSteps: s.maxSteps,
    maxPoints: s.maxPoints || 4000,
    norm: s.norm,
    normControl: !!s.normControl,
    // The rest of facsimile.html's settings, which this page now offers too.
    maxOrder: s.maxOrder || 5,
    minOrder: s.minOrder || 1,
    hmax: s.hmax > 0 ? s.hmax : hmaxModel > 0 ? hmaxModel : undefined,
    h0: s.h0 > 0 ? s.h0 : undefined,
    jacobianMode: s.jacobianMode || 'analytic',
    kappa: s.kappa,
    maxJacAge: s.maxJacAge,
    smoothEst: s.smoothEst !== false,
    /*
      Let the corrector stop when it has stopped improving, as long as the
      correction is within half the tolerance and the Jacobian is the one for
      this point. Reaction networks of the kind this page is for -- rate
      constants to 1e16 against concentrations of 1e-9 -- cancel so heavily
      that the residual cannot be evaluated to better than a part in 1e7, and
      the corrections stop shrinking there. Without this the step is thrown
      out as diverging and h is cut, which does nothing at all, because
      arithmetic noise does not scale with h: a run can then take millions of
      steps to cover a few seconds. facsimile.html leaves it off; see the note in
      facsimile-solver.js for what it costs a model that does not need it. The
      page's Stall tolerance, 0.5 unless it says otherwise.
    */
    stagnationTol: s.stagnationTol ?? 0.5,
    belowTolRun: s.belowTolRun,
    autoAtol: s.autoAtol,
    /*
      What is read between two steps comes from the method's own curve through
      them, not from a cubic drawn with the slopes at both ends: with two fast
      reactions against each other those slopes are noise (facsimile-solver.js).
      A sweep, a fit and the check of a run all read at times that are no steps.
    */
    ownRows: true,
    onProgress,
  };
}

/** The equations of a model that is built without asking: some 400 MB, and a run of minutes at the least. */
const RTM_MOST_EQUATIONS = 200000;

function handleRtmMessage(msg, post) {
  const id = msg.id;
  // More where the reader has said to build a larger one all the same (msg.equations).
  RtmModel.allowEquations(Math.max(RTM_MOST_EQUATIONS, msg.equations || 0));
  if (msg.type === 'capabilities') {
    post({ type: 'capabilities', id, solvers: rtmSolvers() });
    return;
  }
  if (msg.type === 'fit') {
    try {
      post(rtmFit(msg, post));
    } catch (e) {
      post({ type: 'error', id, stage: 'fit', error: rtmErrorMessage(e) });
    }
    return;
  }
  if (msg.type === 'sweep') {
    try {
      const { reply, transfer } = rtmSweep(msg, post);
      post(reply, transfer);
    } catch (e) {
      post({ type: 'error', id, stage: 'sweep', error: rtmErrorMessage(e) });
    }
    return;
  }
  if (msg.type === 'each') {
    try {
      const { reply, transfer } = rtmEach(msg, post);
      post(reply, transfer);
    } catch (e) {
      post({ type: 'error', id, stage: 'each', error: rtmErrorMessage(e) });
    }
    return;
  }
  if (msg.type === 'check') {
    try {
      const { reply, transfer } = rtmCheck(msg, post);
      post(reply, transfer);
    } catch (e) {
      post({ type: 'error', id, stage: 'check', error: rtmErrorMessage(e) });
    }
    return;
  }
  if (msg.type === 'diagram') {
    try {
      const reply = rtmDiagram(msg, post);
      // Each buffer once: a saturation's first phase's waters are the diagram's own.
      const buffers = new Set(reply.states ? [reply.states.buffer, reply.quant.buffer] : []);
      for (const s of reply.sat || []) [s.states, s.quant, s.total].forEach((a) => buffers.add(a.buffer));
      post(reply, [...buffers]);
    } catch (e) {
      post({ type: 'error', id, stage: 'diagram', error: rtmErrorMessage(e) });
    }
    return;
  }
  if (msg.type === 'diagramBounds') {
    try {
      const reply = rtmDiagramBounds(msg, post);
      post(reply, reply.labels ? [reply.labels.buffer] : []);
    } catch (e) {
      post({ type: 'error', id, stage: 'diagram', error: rtmErrorMessage(e) });
    }
    return;
  }
  if (msg.type === 'diagramLadder') {
    try {
      post(rtmDiagramLadder(msg, post));
    } catch (e) {
      post({ type: 'error', id, stage: 'diagram', error: rtmErrorMessage(e) });
    }
    return;
  }
  if (msg.type === 'diagramCouples') {
    try {
      post(rtmDiagramCouples(msg, post));
    } catch (e) {
      post({ type: 'error', id, stage: 'diagram', error: rtmErrorMessage(e) });
    }
    return;
  }
  if (msg.type === 'quantities') {
    try {
      const reply = rtmQuantities(msg);
      post(reply, reply.values ? [reply.values.buffer] : []);
    } catch (e) {
      post({ type: 'error', id, stage: 'quantities', error: rtmErrorMessage(e) });
    }
    return;
  }
  if (msg.type === 'budget') {
    try {
      const reply = rtmBudget(msg);
      post(reply, reply.total ? [reply.fluxIn.buffer, reply.fluxOut.buffer, reply.cumIn.buffer, reply.cumOut.buffer,
        reply.total.buffer, reply.byReactions.buffer, ...reply.bands.map((b) => b.values.buffer)] : []);
    } catch (e) {
      post({ type: 'error', id, stage: 'budget', error: rtmErrorMessage(e) });
    }
    return;
  }
  if (msg.type === 'flows') {
    try {
      post(rtmFlows(msg));
    } catch (e) {
      post({ type: 'error', id, stage: 'flows', error: rtmErrorMessage(e) });
    }
    return;
  }
  if (msg.type === 'held') {
    try {
      post(rtmHeld(msg));
    } catch (e) {
      post({ type: 'error', id, stage: 'held', error: rtmErrorMessage(e) });
    }
    return;
  }
  if (msg.type === 'lines') {
    try {
      const reply = rtmLines(msg);
      post(reply, reply.lines ? reply.lines.flatMap((l) => [l.made.buffer, l.taken.buffer, l.madeCum.buffer, l.takenCum.buffer]) : []);
    } catch (e) {
      post({ type: 'error', id, stage: 'lines', error: rtmErrorMessage(e) });
    }
    return;
  }
  if (msg.type === 'relations') {
    try {
      const reply = rtmRelations(msg);
      post(reply, reply.relations ? [reply.together.buffer, ...reply.relations.map((x) => x.part.buffer)] : []);
    } catch (e) {
      post({ type: 'error', id, stage: 'relations', error: rtmErrorMessage(e) });
    }
    return;
  }
  if (msg.type === 'listing') {
    try {
      const reply = rtmListing(msg);
      post(reply, reply.values ? [reply.values.buffer, reply.lnG.buffer] : []);
    } catch (e) {
      post({ type: 'error', id, stage: 'listing', error: rtmErrorMessage(e) });
    }
    return;
  }

  let model;
  try {
    model = RtmModel.compile(msg.text);
  } catch (e) {
    const out = { type: 'error', id, stage: 'compile', error: rtmErrorMessage(e), line: e && e.line };
    // Everything wrong with it, where the page asks what is: the first of them by its line is the one it is refused for.
    if (msg.type === 'compile') {
      Object.assign(out, RtmProblems.findAll(msg.text, RtmModel.compile, { first: e }));
      const [first] = out.faults;
      out.line = first.line || undefined;
      out.error = first.line ? `Line ${first.line}: ${first.said}` : first.said;
    }
    post(out);
    return;
  }

  if (msg.type === 'compile') {
    post({ type: 'compiled', id, model: rtmSummary(model, msg.text) });
    return;
  }

  if (msg.type === 'equations') {
    try {
      post({ type: 'equations', id, parts: RtmEquations.of(msg.text, model) });
    } catch (e) {
      post({ type: 'error', id, stage: 'equations', error: rtmErrorMessage(e) });
    }
    return;
  }

  if (msg.type === 'verify') {
    try {
      const checks = [];
      const y0 = model.initialState();
      checks.push({ label: 'the initial state', ...RtmModel.verifyJacobian(model, 0, y0) });
      // A state with everything present, which exercises rate laws that are
      // identically zero at the start and so are never tested by the first.
      // Made in concentrations: a model holding its equilibria keeps ln C.
      const c0 = model.toConcentrations ? model.toConcentrations(y0) : y0;
      const c1 = Float64Array.from(c0, (v, i) => (v > 0 ? v : 1e-9 * (1 + (i % 5))));
      const y1 = model.fromConcentrations ? model.fromConcentrations(c1) : c1;
      checks.push({ label: 'every species present', ...RtmModel.verifyJacobian(model, 0, y1) });
      post({
        type: 'verified',
        id,
        checks: checks.map((c) => ({
          label: c.label,
          checked: c.checked,
          unresolvable: c.unresolvable,
          ndiscrepancies: c.discrepancies.length,
          discrepancies: c.discrepancies.slice(0, 10).map((d) => ({
            row: model.species[d.row], col: model.species[d.col],
            analytic: d.analytic, numeric: d.numeric,
          })),
          outsidePattern: c.outsidePattern
            ? { row: model.species[c.outsidePattern.row], col: model.species[c.outsidePattern.col] }
            : null,
        })),
        nnz: model.nnz,
      });
    } catch (e) {
      post({ type: 'error', id, stage: 'verify', error: rtmErrorMessage(e) });
    }
    return;
  }

  // A run that was cut short, given back as far as it had been handed over: what there is to draw of it.
  if (msg.type === 'cut') {
    try {
      const n = msg.t.length;
      const wide = model.nspecies;
      const ys = Array.from({ length: n }, (_, i) => msg.y.subarray(i * wide, (i + 1) * wide));
      const between = msg.between.some((b) => b) ? msg.between : null;
      const part = rtmPart(model, msg, { t: msg.t, y: ys, between }, { nsteps: msg.nsteps }, msg.ended);
      post({ type: 'result', id, ...part }, part.temps ? [part.t.buffer, part.states.buffer, part.temps.buffer] : [part.t.buffer, part.states.buffer]);
    } catch (e) {
      post({ type: 'error', id, stage: 'cut', error: rtmErrorMessage(e) });
    }
    return;
  }

  if (msg.type !== 'run') return;

  const s = rtmSolver(msg.solver || {}, model);
  const tend = s.tend > 0 ? s.tend : model.settings.TEND;
  let lastReport = 0;
  const started = Date.now();

  try {
    const res = FacsimileODE.runModel(model, { ...rtmSolveOptions(s, tend, (t, nsteps) => {
      const now = Date.now();
      if (now - lastReport < 250) return true;
      lastReport = now;
      post({ type: 'progress', id, t, tend, nsteps, ms: now - started, frac: Math.min(1, t / tend) });
      return true;
    }, model), ...rtmClock(tend, model.nspecies), ...(msg.hands ? { onKept: rtmHandOver(post, id, model.nspecies, tend) } : {}) });
    const { t: ts, y: ys, between } = rtmPoints(res);

    // The state at every stored time, flattened: point-major, then cell-major
    // within a point, which is the order the model itself uses. A model that
    // holds its equilibria keeps logarithms and totals in its state; what is
    // stored is the concentrations, the shape every other model has.
    const n = ts.length;
    const width = model.stateWidth || model.nspecies;
    const states = rtmConcentrations(model, ys, n, width, ts, between);
    // Each amount the run held as it is -- a mineral, a gas of a bubble, a member of a solid solution -- set against
    // what is shown of it, each cell settled on its own: where the two part, the run did not hold what is shown.
    const asHeld = model.asHeld
      ? model.asHeld(ys, states, n, width, ts, s.rtol, s.atol, (res.events || []).map((e) => e.t)) : null;
    const heldDrift = rtmHoldFixed(model, states, n, width);
    // Each stored point's cells' temperatures, where they go with the cell or the time: the PHREEQC tab reads them.
    const temps = rtmTemperatures(model, ts, n);
    // Kept for the quantities the page asks for (rtmQuantities): copies, as what is posted is handed over.
    const runKey = rtmNextKey();
    rtmKept = { key: runKey, text: msg.text, model, t: Float64Array.from(ts), states: Float64Array.from(states), n, width, between };
    // What nothing in the model could have made or taken, and is there or gone all the same: a tenth of the run's own time at the most.
    const account = RtmAccount.of(model, ts, ys, states, n, width,
      { nonNegative: !!s.nonNegative, time: Math.min(400, Math.max(20, 0.1 * (Date.now() - started))), besides: rtmBesides(rtmKept) });
    const payload = {
      type: 'result',
      id,
      runKey,
      t: ts,
      states,
      // 1 for a point that is no step of the solver's but was read between two (rtmClock), or null where every one is a step.
      between: between ? Uint8Array.from(between) : null,
      temps,
      // What crosses the ends besides what model.faces says, for the charts and the files: { left, right }, or null.
      besides: rtmBesides(rtmKept),
      n,
      width,
      model: rtmSummary(model, msg.text),
      stats: res.stats,
      heldDrift,
      asHeld,
      account,
      // A mineral dissolving away or precipitating, where and when.
      events: (res.events || []).map((e) => ({ t: e.t, what: e.expr })),
      seconds: (Date.now() - started) / 1000,
    };
    post(payload, temps ? [ts.buffer, states.buffer, temps.buffer] : [ts.buffer, states.buffer]);
  } catch (e) {
    const out = { type: 'error', id, stage: 'run', error: rtmErrorMessage(e) };
    // What is behind it, as the state it came to tells: the species, the cell and the line.
    try {
      const p = e && e.partial && e.partial.t && e.partial.t.length ? e.partial : null;
      const start = model.initialState();
      out.why = RtmAccount.why(model, p ? p.t[p.t.length - 1] : 0, p ? p.y[p.y.length - 1] : start, e, start);
    } catch (x) { out.why = null; }
    out.asked = tend;
    // Minerals coming and going at events, the limit reached: complementarity holds them without any.
    if (e && e.code === 'events' && model.heldEquilibria && model.heldEquilibria.minerals > 0
      && !(model.settings && model.settings.MINERALS === 'complementarity')) {
      out.error += ' Where the events are a mineral forming and dissolving again and again in tiny amounts, cell '
        + 'after cell, MINERALS = complementarity in <SETTINGS> holds it at saturation with no events.';
    }
    // Hand back whatever was integrated before the failure, as facsimile does:
    // the part that did run is usually where the trouble can be seen.
    if (e.partial && e.partial.t && e.partial.t.length > 1) {
      const got = rtmPoints(e.partial);
      out.partial = rtmPart(model, msg, got, e.partial.stats || {}, { reached: got.t[got.t.length - 1], asked: tend, why: out.why, error: out.error });
    }
    post(out);
  }
}

/*
  Reached two ways and it does not care which: rtm-worker-entry.js brings this
  in and wires it to onmessage, and a page with no Worker calls it directly.
  Hence a global rather than an export.
*/
if (typeof self !== 'undefined') self.handleRtmMessage = handleRtmMessage;
if (typeof module !== 'undefined' && module.exports) module.exports = { handleRtmMessage, rtmHandOver, RTM_HANDS };
