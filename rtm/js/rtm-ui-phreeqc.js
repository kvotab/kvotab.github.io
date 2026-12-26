/* ==========================================================================
   RTM.HTML, THE PAGE: THE PHREEQC TAB

   A water through PHREEQC into the model text, a run back out through PHREEQC
   beside the page's own, and PHREEQC's inverse models between two waters of
   the run. The chemistry of the hand-off is rtm-phreeqc.js; PHREEQC itself is
   reached through rtm-ui-pq.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, Plotly, esc, someOf, state, TABS, CHARTS, saveState, fileStem, infoRefresh, setStatus, setProgress, timeUnit,
    fmtTime, parseTimes, nearestIndex, timeTitle, showT,
    // rtm-ui-pq.js
    PQ_EXAMPLE, pq, pqSave, pqDependents, pqHasTransport, pqHasPath, pqReadControls, pqNumber, pqCellList, pqNum,
    pqShowPanel, pqRenderDatabases, pqDatabase, pqFileText, pqDatabaseChosen, pqRequest, pqBusy,
    // rtm-ui-charts.js
    renderBeside, PLOT_CONFIG, themeColors, baseLayout, stretchOf,
    // rtm-ui-diagrams.js
    DG_PALETTE,
    // rtm-ui-export.js
    csvOf, saveBlob, saidSaved,
    // rtm-ui-text.js
    anotherModel, renderHighlight, putAside, showAside, setOpened,
  } = ui;

  /* ---------------------------------------------------------------------
     The PHREEQC tab: a water into the model, a run back out, inverse models
     --------------------------------------------------------------------- */

  /* ---- a water into the model ---- */
  /** The water's input opened from a file. */
  async function pqWaterChosen(ev) {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    pq.water = await pqFileText(file);
    $('rtmPqWater').value = pq.water;
    pqSave();
  }

  function pqReport(html) {
    const el = $('rtmPqReport');
    el.innerHTML = html;
    el.hidden = !html;
  }

  function pqWaterReport(reply) {
    const r = reply.report;
    const out = [];
    out.push(`<p>Written into the text below: <strong>${r.species} species</strong> and <strong>${r.equilibria} `
      + `equilibria</strong>, the water at ${pqNum(r.temperature)} °C and ionic strength `
      + `${pqNum(r.ionicStrength)} mol/kgw, pH ${r.pH.toFixed(3)} as PHREEQC has it; from ${esc(reply.database)}, `
      + `PHREEQC ${esc(reply.version)}.</p>`);
    // A file the input wrote and read back (INCLUDE$): its lines taken as PHREEQC read them.
    if (r.included && r.included.length) {
      out.push(`<p>The input reads back what it wrote itself: ${r.included.map((n) => `<code>INCLUDE$ ${esc(n)}</code>`).join(', ')}, `
        + 'each taken as the lines PHREEQC read there.</p>');
    }
    // The column of the input's TRANSPORT (or ADVECTION): what the water above starts every cell as.
    if (r.transport) {
      const c = r.transport;
      const end = (kind, s, where) => (kind === 'robin' ? `SOLUTION ${s} flows in at the ${where}`
        : kind === 'dirichlet' ? `SOLUTION ${s} holds the ${where} end` : kind === 'free'
          ? `the water leaves at the ${where}` : `the ${where} end is closed`);
      out.push(`<p>A column, the input's <code>${esc(c.kind)}</code>: ${c.cells} cell${c.cells === 1 ? '' : 's'}, ${pqNum(c.length)} m, `
        + (c.byShift ? `the water moving a cell at each 1 on the clock for ${c.shifts} shifts — the input gives no time step, and `
          + 'with nothing at a rate only how far the water has moved matters (<code>CLOCK</code>)'
          : c.velocity ? `the water crossing a cell in ${pqNum(c.timeStep)} s (${pqNum(Math.abs(c.velocity))} m/s) for `
          + `${c.shifts} shifts` : `diffusing for ${c.shifts} periods of ${pqNum(c.timeStep)} s`)
        + `${c.dispersivity ? `, dispersivity ${pqNum(c.dispersivity)} m` : ''}`
        + `${c.correction !== 1 ? ` (times ${pqNum(c.correction)}, <code>-correct_disp</code>)` : ''}, `
        + `${c.multiD ? 'each species diffusing at its own coefficient' : `diffusion coefficient ${pqNum(c.diffusion)} m²/s`}; `
        + `${end(c.left, c.leftSolution, 'left')}, ${end(c.right, c.rightSolution, 'right')}. `
        // A pulse: the input's TRANSPORT blocks one after another, and where the water flowing in changes (<INFLOW>).
        + (c.parts && c.parts.length > 1 ? `Its ${c.parts.length} <code>TRANSPORT</code> blocks one after another, `
          + `${c.parts.join(' + ')} shifts, the cells going on where the last left them; `
          + (c.inflows && c.inflows.length ? `the water flowing in another from ${c.inflows.map((x) => fmtTime(x.at)).join(', ')} `
            + 'on, as the input makes it, in <code>&lt;INFLOW&gt;</code>. ' : 'the same water flowing in all through. ') : '')
        + (c.zones && c.zones.length > 1 ? `Its cells start as PHREEQC equilibrates them before the first shift, in `
          + `${c.zones.length} zones — ${c.zones.map((z) => `${z.cells[0]}-${z.cells[1]}`).join(', ')} — the first as the `
          + 'water above, the others in <code>&lt;INITIAL&gt;</code>.</p>'
          : 'Every cell starts as the water above, cell 1 as PHREEQC equilibrates it before the first shift.</p>'));
      // One cell: a stirred tank, where PHREEQC's shift replaces the cell's water whole.
      if (c.cells === 1 && c.velocity) {
        out.push('<p class="warn">One cell is a stirred tank: the water flowing in mixes with what is there and flows out with '
          + 'it, where PHREEQC\'s shift puts the water flowing in in place of the cell\'s, whole. The two part most while the '
          + 'water the cell starts with is being flushed out, and meet again once it is gone.</p>');
      }
      // Multicomponent diffusion: each species' Dw times the porosity to the n, the ions coupled, down their activities.
      if (c.multiD) {
        const md = c.multiD;
        const none = md.withoutDw.length;
        out.push(`<p>Multicomponent diffusion, <code>-multi_D</code>: each species at its <code>Dw</code> in the database at `
          + `${pqNum(r.temperature)} °C${none ? ` (${pqNum(md.defaultDw)} m²/s for the ${none} without one)` : ''} times the `
          + `porosity ${pqNum(md.porosity)} to the ${pqNum(md.n)}, its <code>D</code>; the ions coupled so that no current `
          + 'flows, <code>DIFFUSION = nernst-planck</code>, and each '
          + (md.gradient === 'activity' ? 'down its activity, <code>DIFFUSION_GRADIENT = activity</code>, as PHREEQC has them.'
            : md.implicit ? 'down its concentration, as PHREEQC\'s <code>-implicit</code> scheme takes it.'
              : 'down its concentration, the activity coefficients folded into the log K.') + '</p>');
      }
      // Stagnant cells: a rock matrix of one layer, exchanging as PHREEQC's first order does.
      if (c.stagnant) {
        const st = c.stagnant;
        const apart = st.zones.filter((z) => !z.same);
        out.push(`<p>Stagnant water behind every cell, <code>-stagnant 1 ${pqNum(st.alpha)} ${pqNum(st.thm)} `
          + `${pqNum(st.thim)}</code>: exchanged with the cell's at α = ${pqNum(st.alpha)} /s, as PHREEQC does, by a rock `
          + `matrix of one layer of porosity ${pqNum(st.thim)} (<code>MATRIX_CELLS = 1</code>, every species' `
          + `<code>Dm</code> α/2). ${apart.length ? `It starts as PHREEQC equilibrates it, behind cells `
            + `${apart.map((z) => `${z.cells[0]}-${z.cells[1]}`).join(', ')} in <code>&lt;INITIAL&gt;</code> (<code>matrix</code>)`
            + `${apart.length < st.zones.length ? ' and elsewhere as the water above' : ''}.` : 'It starts as the water above.'}</p>`);
      }
      // PHREEQC's own TRANSPORT of the input, run beside: its cells under <DATA>, for the run to be set against.
      if (reply.beside) {
        const b = reply.beside;
        const yr = 3.15576e7;
        const when = b.times.length ? b.times.map((t) => pqNum(t >= yr ? t / yr : t)).join(', ') + (b.times[0] >= yr ? ' years' : ' s') : '';
        out.push(`<p>PHREEQC's own <code>TRANSPORT</code> of the input, run beside it in ${pqNum(b.seconds)} s: `
          + (b.times.length ? `its ${pqNum(b.cells)} cells${b.tables > b.times.length ? ' and the stagnant ones behind them' : ''} `
            + `in ${b.tables} table${b.tables === 1 ? '' : 's'} in distance, at ${when}, `
            : 'the cell it punches in a table in time, ')
          + `${b.rows} rows of ${b.columns.map((col) => `<code>${esc(col)}</code>`).join(', ')}, under <code>&lt;DATA&gt;</code> `
          + 'at the end of the text. Run draws them beside the run as points; the Fit tab\'s <em>the run against what was '
          + 'measured</em> sets each against it, with the Nash–Sutcliffe efficiency. A cell of PHREEQC\'s after a shift is read '
          + `as the model's half a time step later${b.faces ? '; with KINETICS, its water at the cell\'s downstream face at the '
            + 'shift, reacted as long, its minerals in tables of their own' : ''}.`
          + (b.held && b.held.length ? ` Left out, PHREEQC's cells holding each at one value: `
            + `${b.held.map((col) => `<code>${esc(col)}</code>`).join(', ')}.` : '')
          + '</p>');
      }
      if (c.elsewhere && c.elsewhere.length) {
        out.push(`<p>Cell 1's water has none of ${c.elsewhere.map((sp) => `<code>${esc(sp)}</code>`).join(', ')}, which `
          + 'another water of the column brings: written at the trace cell 1 takes of that water, with the database\'s '
          + 'log K.</p>');
      }
      if (c.after) {
        out.push(`<p class="warn">The input goes on after this column; what it does then is not carried${c.notCarried
          ? ` (${esc(c.notCarried)})` : ''}${reply.beside
          ? ', and PHREEQC\'s own column beside it stops there too' : ''}.</p>`);
      }
    }
    if (r.withTemperature) {
      const who = r.withTemperature === r.relations ? 'Every relation’s'
        : `${r.withTemperature} of the ${r.relations} relations’`;
      out.push(`<p>${who} log K goes with temperature as the database’s does, by its <code>delta_h</code> or its `
        + `analytic expression: <code>TEMPERATURE = ${pqNum(r.temperature)}</code> may be changed, or made to follow `
        + 'the cells or the clock, and the relations follow it.</p>');
    }
    const c = reply.check;
    if (c && c.error) {
      out.push(`<p class="error">rtm.html does not compile the text it was given: ${esc(c.error)}</p>`);
    } else if (c) {
      const good = c.converged && c.worst < 1e-6;
      // From what the text holds: the database's constants and the page's
      // own activity coefficients, or conditional constants alone.
      const from = r.activity ? 'from the database\'s constants and its own activity coefficients'
        : 'from the conditional constants alone';
      out.push(`<p${good ? '' : ' class="warn"'}>rtm.html's own speciation, ${from}, `
        + `${c.converged ? 'lands on' : 'does not converge to'} PHREEQC's molalities`
        + `${c.converged ? ` to ${c.worst.toExponential(1)}` : ''}.</p>`);
      if (r.activity && r.activity.kind === 'sit') {
        const np = r.activity.sitPairs;
        out.push(`<p>The activity coefficients are SIT's, as PHREEQC's are with this database: <code>ACTIVITY = sit</code> `
          + `and, in <code>&lt;SIT&gt;</code>, ${np} of its interaction coefficient${np === 1 ? '' : 's'} between the `
          + `species written, at ${pqNum(r.activity.temperature)} °C.</p>`);
      }
      if (r.activity && r.activity.kind === 'llnl') {
        out.push('<p>The activity coefficients are LLNL’s, as PHREEQC’s are with this database: <code>ACTIVITY = llnl</code>, '
          + 'each ion’s B-dot form with the database’s <code>-llnl_gamma</code> as <code>a=</code>, CO2 and its like by '
          + 'Drummond’s formula, and A, B and B-dot from its tables in <code>&lt;LLNL&gt;</code>.</p>');
      }
      if (r.pressure && r.pressure.atm > 0 && Math.abs(r.pressure.atm - 1) > 1e-12) {
        const pr = r.pressure;
        out.push(`<p>The water is at ${pqNum(pr.atm)} atm${pr.vapour ? ', its vapour pressure times a(H2O)' : ''}, written as `
          + '<code>PRESSURE</code>'
          + (pr.volumes ? `: PHREEQC corrects each log K for the pressure with the reaction's molar volumes, and so does the `
            + `model with the database's <code>-Vm</code> in <code>&lt;VOLUMES&gt;</code> (${pr.volumes}), each going with `
            + 'the ionic strength; the log K are written at one atmosphere.</p>' : '.</p>'));
      }
      if (r.conductance) {
        out.push(`<p>The water's specific conductance, density and viscosity are worked out as PHREEQC works them out, `
          + `from the solutes' <code>-dw</code> (${r.conductance.dw} of them), <code>-viscosity</code> and gram formula `
          + `weights in <code>&lt;CONDUCTANCE&gt;</code>${r.conductance.volumes ? ' and their molar volumes in '
            + '<code>&lt;VOLUMES&gt;</code>' : ''}: the quantities SC, rho and viscos, and a USSL diagram on the `
          + 'Composition tab.</p>');
      }
      if (r.activity && r.activity.kind === 'pitzer') {
        const np = r.activity.pitzer;
        out.push(`<p>The activity coefficients are Pitzer's, as PHREEQC's are with this database: <code>ACTIVITY = pitzer</code> `
          + `and, in <code>&lt;PITZER&gt;</code>, ${np} of its parameter${np === 1 ? '' : 's'} between the species `
          + 'written, each with its terms in the temperature.</p>');
      }
      if (r.minerals && r.minerals.length) {
        // An alternative reaction holds its phase's SI; dissolve_only, precipitate_only and force_equality bound it.
        out.push(`<p>Kept at saturation: ${r.minerals.map((mn) => `${esc(mn.as)} (${pqNum(mn.amount)} mol/kgw`
          + `${mn.alt ? `, ${esc(mn.alt)} added or taken away to hold ${esc(mn.phase)} at SI ${pqNum(mn.si)}`
            : mn.si ? `, SI ${pqNum(mn.si)}` : ''}`
          + `${mn.only ? `, ${mn.only}_only` : ''}${mn.forced ? ', force_equality' : ''})`).join(', ')}.</p>`);
      }
      if (r.phasesSkipped && r.phasesSkipped.length) {
        out.push(`<p class="warn">Not carried: ${r.phasesSkipped.map((ps) => `${esc(ps.name)}, ${esc(ps.why)}`).join('; ')}.</p>`);
      }
      // What the input's other calculations hold, and the water's does not: they made the water, and are not carried.
      if (r.otherCalculations && r.otherCalculations.length) {
        out.push(`<p>Not carried, as ${esc(r.otherWhy || 'the calculation the water is from does not hold them')}: ${r.otherCalculations
          .map((x) => `<code>${esc(x.block)}</code> ${x.names.map(esc).join(', ')}`).join('; ')}.</p>`);
      }
      if (r.exchange) {
        out.push(`<p>On the exchanger ${r.exchange.exchangers.map(esc).join(', ')}: ${r.exchange.species
          .map((e) => `${esc(e.as)} (${pqNum(e.amount)} mol/kgw)`).join(', ')}, held on it by Gaines–Thomas.</p>`);
        for (const x of r.exchange.per || []) {
          out.push(`<p>The sites of ${esc(x.exchanger)} go with ${esc(x.mineral)}, ${pqNum(x.ratio)} of ${esc(x.as)} to each `
            + `mole of it (PHREEQC's ${esc(x.kind)}): ${pqNum(x.sites)} sites a mole, coming and going with it.</p>`);
        }
        for (const x of r.exchange.linked || []) {
          out.push(`<p class="warn">In PHREEQC the capacity of ${esc(x.exchanger)} goes with ${esc(x.phase)}, `
            + `${pqNum(x.ratio)} to each mole of it; here it is held at what PHREEQC loaded at the start: ${esc(x.why)}.</p>`);
        }
      }
      if (r.exchangeSkipped && r.exchangeSkipped.length) {
        out.push(`<p class="warn">Not carried from the exchanger: ${r.exchangeSkipped
          .map((x) => `${esc(x.name)}, ${esc(x.why)}`).join('; ')}.</p>`);
      }
      if (r.surface) {
        const pots = r.surface.potentials || [];
        out.push(`<p>On the surface, the sites ${r.surface.sites.map(esc).join(', ')}: ${r.surface.species
          .map((e) => `${esc(e.as)} (${pqNum(e.amount)} mol/kgw)`).join(', ')}, each with its fraction of the sites `
          + 'for its activity, '
          + ((r.surface.per || []).length ? `the sites of ${r.surface.per.map((x) => `${esc(x.site)} ${pqNum(x.ratio)} to each `
            + `mole of ${esc(x.mineral)}`).join(' and ')}, going with it, ` : '')
          + (pots.some((pp) => pp.cd) ? `by CD-MUSIC: ${pots.filter((pp) => !pp.plane).map((pp) => `the planes 0, 1 and 2 of `
            + `${esc(pp.surface)}, ${pots.filter((x) => x.surface === pp.surface).map((x) => `${esc(x.name)} at `
              + `${pqNum(x.psi * 1e3)} mV`).join(', ')}, with the capacitances ${pqNum(pp.cap[0])} and ${pqNum(pp.cap[1])} `
            + 'F/m² between them').join('; ')}.</p>`
            : pots.length ? `with the diffuse double layer: ${pots.map((pp) => `${esc(pp.name)}, the potential of `
            + `${esc(pp.surface)} (${pp.phase ? `${pqNum(pp.area)} m² to each mole of ${esc(pp.phase)}`
              : `${pqNum(pp.area)} m² per gram, ${pqNum(pp.grams)} g per kgw`}), at `
            + `${pqNum(pp.psi * 1e3)} mV`).join('; ')}.</p>` : 'without electrostatics as PHREEQC\'s -no_edl.</p>'));
      }
      if (r.surfaceSkipped && r.surfaceSkipped.length) {
        out.push(`<p class="warn">Not carried from the surface: ${r.surfaceSkipped
          .map((x) => `${esc(x.name)}, ${esc(x.why)}`).join('; ')}.</p>`);
      }
      if (r.gas) {
        out.push(`<p>A gas phase ${r.gas.fixed === 'volume' ? `in a fixed volume of ${pqNum(r.gas.volume)} L per kgw`
          : `at a fixed total pressure of ${pqNum(r.gas.pressure)} atm`}: ${r.gas.species
          .map((g) => `${esc(g.as)} (${pqNum(g.amount)} mol/kgw, ${pqNum(g.pressure)} atm)`).join(', ')}, each gas's `
          + `activity its partial pressure${r.gas.fixed === 'volume' ? ', n R T/V' : ', its share of the bubble times the '
            + 'total, the bubble there only while the water holds its gases at the total between them'}.</p>`);
      }
      if (r.gasSkipped && r.gasSkipped.length) {
        out.push(`<p class="warn">Not carried from the gas phase: ${r.gasSkipped
          .map((x) => `${esc(x.name)}, ${esc(x.why)}`).join('; ')}.</p>`);
      }
      for (const ss of r.solids || []) {
        const there = ss.members.some((mb) => mb.amount > 0);
        out.push(`<p>A solid solution, ${esc(ss.name)}: ${ss.members.map((mb) => `${esc(mb.as)}${there
          ? ` (${pqNum(mb.amount)} mol/kgw)` : ''}`).join(', ')}${there ? '' : ', none of it, the water undersaturated in it'}`
          + `, each member's activity its mole fraction${ss.binary ? ` times Guggenheim's lambda, a0 ${pqNum(ss.binary.a0)} and a1 `
            + `${pqNum(ss.binary.a1)} at ${pqNum(ss.binary.tk - 273.15)} °C` : ', ideal'}.</p>`);
      }
      if (r.solidsSkipped && r.solidsSkipped.length) {
        out.push(`<p class="warn">Not carried from the solid solutions: ${r.solidsSkipped
          .map((x) => `${esc(x.name)}, ${esc(x.why)}`).join('; ')}.</p>`);
      }
      if (r.kinetics) {
        const k = r.kinetics;
        out.push(`<p>Kinetics: ${k.reactants.map((x) => `${esc(x.as)} (${pqNum(x.amount)} mol/kgw)`).join(', ')}, each `
          + 'reacting at the rate its RATES program comes to, written as a rate law in <code>&lt;REACTIONS&gt;</code> '
          + `below the program${k.phases.length ? `, the phases it reads the saturation of, ${k.phases.map(esc).join(', ')}, `
            + 'in <code>&lt;PHASES&gt;</code>' : ''}. The run goes as long as PHREEQC\'s steps, ${pqNum(k.tend)} s`
          + (k.trace ? `, from the water with ${pqNum(k.trace)} mol of the reactants in it, so that what they bring that `
            + 'it had none of is there to grow' : '') + '.</p>');
      }
      if (r.kineticsSkipped && r.kineticsSkipped.length) {
        out.push(`<p class="warn">Not carried from the kinetics: ${r.kineticsSkipped
          .map((x) => `${esc(x.name)}, ${esc(x.why)}`).join('; ')}.</p>`);
      }
      // The path the run is: PHREEQC's REACTION, its reactants at a steady rate, the clock counting what has gone in.
      if (r.path && r.path.kind === 'temperature') {
        // A path in temperature: the water at the first step's, heated or cooled a degree a second.
        const pth = r.path;
        const up = pth.to > pth.from;
        out.push(`<p>A path, PHREEQC's <code>REACTION_TEMPERATURE ${pth.block}</code>: ${pth.steps.length} steps from `
          + `${pqNum(pth.from)} to ${pqNum(pth.to)} °C. The model is of the water at ${pqNum(pth.from)} °C, and the run is the `
          + `path: the water ${up ? 'heated' : 'cooled'} a degree to each 1 on its clock, <code>TEMPERATURE = ${pqNum(pth.from)} `
          + `${up ? '+' : '-'} t</code>, the clock counting the degrees, as the charts say (<code>CLOCK</code>). <code>TEND</code> is `
          + `${pqNum(pth.tend)}; PHREEQC's steps are equilibria the run passes through.</p>`);
      } else if (r.path) {
        const pth = r.path;
        const u = esc(pth.unit);
        out.push(`<p>A path, PHREEQC's <code>REACTION ${pth.reaction}</code>: ${pth.steps.length} steps up to `
          + `${pqNum(pth.tend)} ${u} of reaction, ${pth.reactants.map((x) => `<code>${esc(x.name)}</code>`).join(', ')}. The `
          + 'model is of the water before it'
          + (pth.trace ? `, with ${pqNum(pth.trace)} mol of the reaction in it, so that what its reactants bring that it had `
            + 'none of is there to grow' : '')
          + `, and the run is the path: the reactants come in at a steady rate, a ${u} of reaction to each 1 on its clock, `
          + `which counts the ${u} of reaction added, as the charts say (<code>CLOCK</code>). <code>TEND</code> is the last step's ${pqNum(pth.tend)}; `
          + 'PHREEQC\'s steps are equilibria the run passes through.</p>');
      }
      if (r.path) {
        const pth = r.path;
        // The water the path takes away or adds (EVAPORATION).
        if (pth.evaporation) {
          const E = pth.evaporation;
          out.push(`<p>It takes the water ${E > 0 ? 'away' : 'in'}: ${pqNum(Math.abs(E))} kg to each kg the path starts with in each 1 on `
            + `the clock, <code>EVAPORATION</code>, ${pqNum(1 - E * pth.tend)} kg of it left at the end. Everything in the water `
            + `${E > 0 ? 'concentrates' : 'is diluted'} as it goes, the minerals with it, and what else the reaction brings comes to `
            + 'each kilogram of the water there is. The water a mineral takes or gives as it forms or dissolves, which PHREEQC '
            + 'counts, the page does not.</p>');
        }
        if (pth.atmMoved) {
          out.push(`<p class="warn">PHREEQC's gas phase, in a fixed volume, takes the water from ${pqNum(pth.atmMoved.from)} to `
            + `${pqNum(pth.atmMoved.to)} atm along the path, where the run holds it at the first: the log K, A and B that go `
            + 'with the pressure stay where they start, and the run leaves PHREEQC\'s as the pressure rises.</p>');
        }
        if (reply.besidePath) {
          const b = reply.besidePath;
          out.push(`<p>PHREEQC's own steps along the path, run beside it in ${pqNum(b.seconds)} s: ${b.rows} rows of `
            + `${b.columns.map((col) => `<code>${esc(col)}</code>`).join(', ')}, under <code>&lt;DATA&gt;</code> at the end of `
            + `the text, each at the clock the run has ${pth.kind === 'temperature' ? 'at its temperature'
            : 'when it has added as much'}. Run draws them beside the run as points; `
            + 'the Fit tab\'s <em>the run against what was measured</em> sets each against it.'
            + (b.held && b.held.length ? ` Left out, PHREEQC's steps holding each at one value: `
              + `${b.held.map((col) => `<code>${esc(col)}</code>`).join(', ')}.` : '') + '</p>');
        }
      }
      if (r.pathSkipped) {
        out.push(`<p class="warn">The calculation the water is from is a path, which is not carried: ${esc(r.pathSkipped.why)}. `
          + 'The model is of the water at its end, as PHREEQC leaves it.</p>');
      }
      if (r.electron) {
        const e = r.electron;
        const moved = e.settled && Math.abs(e.settled.to - e.settled.from) > 1e-6;
        out.push(`<p>Redox: ${e.tied.length} species tied to the electron ${esc(e.name)} by the database's reactions `
          + `(${esc(someOf(e.tied, 8))})${e.minerals.length ? `, and ${e.minerals.map(esc).join(', ')} with them` : ''}, `
          + 'so that the couples share one pe'
          + (e.spread ? `. PHREEQC's water is out of redox equilibrium, its couples at pe ${pqNum(e.spread[0])} to `
            + `${pqNum(e.spread[1])}: the run starts where they settle on one, the electrons kept.`
            : moved ? `. The water is PHREEQC's next step, its valence states put on one pe: ${pqNum(e.settled.to)}, `
              + `where it was given ${pqNum(e.settled.from)}.` : `, PHREEQC's pe of ${pqNum(e.pe)} to start with.`)
          + (e.atNone.length ? ` ${e.atNone.length} species PHREEQC finds none of are written at none, so that they can `
            + 'arrive and form.' : '') + '</p>');
      }
    }
    const items = [];
    if (r.dropped) {
      items.push(`${r.dropped} species below the floor left out; the largest of them is ${esc(r.droppedTop)}, at `
        + `${pqNum(r.droppedTopValue)} mol/kgw.`);
    }
    if (r.pulled) items.push(`${r.pulled} below the floor kept, because a relation kept needs them.`);
    if (r.faint && r.faint.length) {
      items.push(`Written at PHREEQC's own log molality, below the 10⁻³⁰ it lists, as a relation kept or a reaction needs `
        + `${r.faint.length > 1 ? 'them' : 'it'}: ${r.faint.map((x) => `${esc(x.as)} (${pqNum(x.molality)} mol/kgw)`).join(', ')}.`);
    }
    if (r.redox.length) {
      items.push(`No redox relation for ${esc(someOf(r.redox, 8))}: each valence state keeps its own total, `
        + 'and electrons move only through the reactions you write.');
    }
    if (r.renamed.length) {
      items.push(`Renamed, since rtm.html cannot write the name as PHREEQC does: ${r.renamed.slice(0, 6)
        .map(([a, b]) => `${esc(a)} as ${esc(b)}`).join(', ')}${r.renamed.length > 6 ? ', and more' : ''}.`);
    }
    if (r.unknown.length) items.push(`Not in the database, kept with no relation: ${esc(someOf(r.unknown, 8))}.`);
    for (const s of r.skipped) items.push(`No relation for ${esc(s.species)}: it needs ${esc(s.missing.join(', '))}.`);
    for (const w of reply.warnings || []) items.push(`PHREEQC: ${esc(w.replace(/\s+/g, ' '))}`);
    if (items.length) out.push(`<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>`);
    return out.join('');
  }

  async function pqWrite() {
    if (pq.busy) return;
    pqReadControls();
    if (!pq.water.trim()) {
      pqReport('<p class="error">Give PHREEQC a water first: a SOLUTION, as in a PHREEQC input file. '
        + '“An example water” puts one in.</p>');
      return;
    }
    const floor = pqNumber($('rtmPqFloor'));
    const relax = pq.eq === 'pairs' ? pqNumber($('rtmPqRelax'), { positive: true }) : null;
    const D = pq.diff === 'one' ? pqNumber($('rtmPqD'), { positive: true }) : null;
    if (floor === null || (pq.eq === 'pairs' && relax === null) || (pq.diff === 'one' && D === null)) {
      pqReport('<p class="error">A number in the settings is not one: the field is marked. A comma or a '
        + 'point is the decimal mark, and 1e-20 is written as here.</p>');
      return;
    }
    const beside = pq.besideT && pqHasTransport();
    const besidePath = pq.besideP && pqHasPath();
    pqBusy(true, beside ? 'Writing the model through PHREEQC, and running its own TRANSPORT of the input beside it…'
      : besidePath ? 'Writing the model through PHREEQC, and running its own steps along the path beside it…'
        : 'Writing the model through PHREEQC…');
    try {
      const reply = await pqRequest({
        type: 'toModel', database: pqDatabase(), water: { name: 'The water', text: pq.water },
        options: { floor, activity: pq.act === 'follow', exact: pq.eq === 'exact',
          phases: pq.minerals && pq.eq === 'exact', redox: pq.redox && pq.eq === 'exact', relax, D, dw: pq.diff === 'dw',
          date: new Date().toISOString().slice(0, 10), beside, besidePath },
      });
      // As an example is loaded: the text replaced, the one there put aside, and said so below the panel.
      const kept = putAside(reply.text);
      setOpened({ text: reply.text, kind: 'phreeqc' });
      state.text = reply.text;
      state.modelName = null;
      $('rtmText').value = reply.text;
      renderHighlight();
      showAside(kept);
      $('rtmExample').value = '';
      $('rtmExampleAbout').hidden = true;
      state.result = null;
      state.verify = null;
      anotherModel();
      renderBeside();
      pqReport(pqWaterReport(reply));
      saveState();
      ui.compile();
    } catch (e) {
      pqReport(`<p class="error">PHREEQC could not make a model of that water: ${esc(e.message)}</p>`);
      setStatus('PHREEQC could not make a model of that water: the panel on the Model tab says why.', 'error');
    } finally {
      pqBusy(false);
    }
  }

  /* ---- a run back out ---- */
  async function pqView() {
    if (pq.busy) return;
    pqReadControls();
    const r = state.result;
    if (!r) {
      setStatus('Run the model first: PHREEQC looks at a run that has finished.', 'warn');
      return;
    }
    const times = pqNumber($('rtmPqTimes'), { integer: true });
    if (times === null) { setStatus('Times per cell is a whole number; 0 reads every stored time.', 'error'); return; }
    let cells = null;
    if (pq.cells) {
      cells = pqCellList(pq.cells);
      if (!cells) { setStatus('Cells is a list such as 0, 5, 10-19; empty for all of them.', 'error'); return; }
    }
    const phases = pq.phases ? pq.phases.split(/[,;]/).map((s) => s.trim()).filter(Boolean) : null;
    const water = pq.fill && pq.water.trim() ? { name: 'The water', text: pq.water } : null;
    // Which run it is of: another may be made while PHREEQC looks at this one.
    const { runNumber } = state;
    pqBusy(true, 'Looking at the run through PHREEQC…');
    setProgress(0);
    const started = Date.now();
    try {
      const reply = await pqRequest({
        type: 'view', database: pqDatabase(), water,
        // temps: each stored point's cells' temperatures, where the model's go with the cell or the time.
        run: { t: r.t, states: r.states, temps: r.temps || null, n: r.n, width: r.width, model: r.model },
        modelText: (state.ran && state.ran.text) || state.text,
        options: { times, cells, phases, siFloor: -3, unit: timeUnit().symbol },
      }, (m) => setProgress(m.total ? m.done / m.total : 0));
      // The cells' centres as the run had them, for the view against distance.
      pq.view = { ...reply, runNumber, water: !!water, centres: (r.model.centres || []).slice() };
      const shown = [...new Set(reply.table.cell)];
      if (!shown.includes(pq.cell)) pq.cell = shown[0];
      pqRenderView();
      setStatus(`PHREEQC looked at ${reply.report.waters.toLocaleString()} waters in `
        + `${((Date.now() - started) / 1000).toFixed(1)} s.`, 'ok');
    } catch (e) {
      setStatus(`PHREEQC could not look at the run: ${e.message}`, 'error');
    } finally {
      setProgress(null);
      pqBusy(false);
    }
  }

  function pqSummary(v) {
    const r = v.report;
    const where = (x) => `${r.cells > 1 ? `cell ${x.cell}, ` : ''}${x.t > 0 ? fmtTime(x.t) : 'at the start'}`;
    const tempWhy = {
      'the model text': ', as the top of the model text has it',
      'the water': ', the water’s',
      none: ': nothing said otherwise',
    }[r.temperatureFrom] || '';
    // A run whose temperature goes with the cell or the time: each water at its own.
    const tempAt = r.temperatures
      ? (r.temperatures[0] === r.temperatures[1] ? `at ${pqNum(r.temperatures[0])} °C, the run’s`
        : `each at its own temperature in the run, ${pqNum(r.temperatures[0])} to ${pqNum(r.temperatures[1])} °C`)
      : `at ${pqNum(r.temperature)} °C${tempWhy}`;
    const out = [];
    out.push(`<p>${r.waters.toLocaleString()} waters (${r.cells} cell${r.cells === 1 ? '' : 's'} × ${r.times} times) `
      + `${tempAt}, through ${esc(v.database)} and PHREEQC ${esc(v.version)}: pH `
      + `${r.pH[0].toFixed(2)} to ${r.pH[1].toFixed(2)}, ionic strength ${pqNum(r.ionicStrength[0])} to `
      + `${pqNum(r.ionicStrength[1])} mol/kgw.</p>`);
    if (r.waterError) {
      out.push(`<p class="warn">PHREEQC would not take the water in the panel on the Model tab, so nothing was `
        + `filled in from it: ${esc(r.waterError)}</p>`);
    }
    if (r.supersaturated.length) {
      out.push(`<p>Supersaturated: ${r.supersaturated.slice(0, 8).map((s) => `<strong>${esc(s.phase)}</strong>, `
        + `saturation index up to ${s.si.toFixed(2)} (${where(s)})`).join('; ')}`
        + `${r.supersaturated.length > 8 ? `; and ${r.supersaturated.length - 8} more` : ''}.</p>`);
    } else {
      out.push('<p>No phase is supersaturated anywhere in the run.</p>');
    }
    if (r.activity) {
      // The model works its activity coefficients out itself: how closely
      // they follow PHREEQC's is the question, not how far PHREEQC's moved.
      const d = r.drift[0];
      const g = r.activity.gap[0];
      const moved = d && Math.abs(d.by) > 0
        ? `moved by up to ${pqNum(Math.abs(d.by))} in log K (${esc(d.rel)}${d.t !== null ? `; ${where(d)}` : ''})`
        : 'did not move';
      if (g) {
        const big = Math.abs(g.by) > 0.02;
        out.push(`<p${big ? ' class="warn"' : ''}>The model works its activity coefficients out as the run goes `
          + `(ACTIVITY = ${esc(r.activity.kind)}). PHREEQC's ${moved}, and the model's own are within `
          + `${pqNum(Math.abs(g.by))} of PHREEQC's in log K (${esc(g.rel)}${g.t !== null ? `; ${where(g)}` : ''}).`
          + (big ? ' That is further than it should be: the database may work some activities out in a way this '
            + 'page does not, or PHREEQC counts species the model leaves out.' : '') + '</p>');
      }
    } else if (r.drift.length) {
      const d = r.drift[0];
      const big = Math.abs(d.by) > 0.02;
      out.push(`<p${big ? ' class="warn"' : ''}>The activity coefficients in the model's equilibria moved by up to `
        + `${pqNum(Math.abs(d.by))} in log K (${esc(d.rel)}${d.t !== null ? `; ${where(d)}` : ''}). `
        + (big ? 'Conditional constants made for the start are that far off by then: write the model again from a '
          + 'water nearer the run, or read what depends on them with that in mind.'
          : 'Conditional constants made for the start still hold.') + '</p>');
    }
    // The model's exchanger, against PHREEQC's loaded from the same water.
    if (r.exchange) {
      const x = r.exchange;
      if (x.error) {
        out.push(`<p class="warn">PHREEQC would not load the exchanger from the waters: ${esc(x.error)}.</p>`);
      } else {
        const big = Math.abs(x.gap) > 1e-3;
        out.push(`<p${big ? ' class="warn"' : ''}>The exchanger (${x.exchangers.map(esc).join(', ')}): loaded by PHREEQC `
          + 'from each water at the capacity the run has there, every species on it is within '
          + `${pqNum(Math.abs(x.gap))} of the run's equivalent fraction`
          + `${x.worst ? ` (${esc(x.worst)}${x.t !== null ? `; ${where(x)}` : ''})` : ''}.`
          + (big ? ' That is further than holding the relations leaves it: the water the run has may be missing '
            + 'species PHREEQC counts, or the relations are not the database\'s.' : '') + '</p>');
      }
    }
    // The model's surface, against PHREEQC's loaded from the same water.
    if (r.surface) {
      const x = r.surface;
      if (x.error) {
        out.push(`<p class="warn">PHREEQC would not load the surface from the waters: ${esc(x.error)}.</p>`);
      } else {
        const pg = x.psiGap;
        const big = Math.abs(x.gap) > 1e-3 || (pg && Math.abs(pg.by) > 1e-4);
        out.push(`<p${big ? ' class="warn"' : ''}>The surface (sites ${x.sites.map(esc).join(', ')}): loaded by PHREEQC `
          + `from each water with the sites the run has there, ${pg ? (x.cd ? 'by CD-MUSIC' : 'with its double layer')
            : 'without electrostatics'}, `
          + `every species on it is within ${pqNum(Math.abs(x.gap))} of the run's fraction of its sites`
          + `${x.worst ? ` (${esc(x.worst)}${x.t !== null ? `; ${where(x)}` : ''})` : ''}`
          + (pg ? `, and ${x.potentials.length > 1 ? 'every potential' : 'the potential'} within ${pqNum(Math.abs(pg.by) * 1e3)} mV of the run's`
            + `${pg.name ? ` (${esc(pg.name)}${pg.t !== null ? `; ${where(pg)}` : ''})` : ''}` : '') + '.'
          + (big ? ' That is further than holding the relations leaves it: the water the run has may be missing '
            + 'species PHREEQC counts, or the relations are not the database\'s.' : '') + '</p>');
      }
    }
    // The model's gases, against the pressure each water holds them at.
    if (r.gas && r.gas.compared) {
      const x = r.gas;
      const big = Math.abs(x.gap) > 1e-4;
      out.push(`<p${big ? ' class="warn"' : ''}>The gas phase (${x.species.map(esc).join(', ')}, ${x.fixed === 'volume'
        ? `in ${pqNum(x.volume)} L per kgw` : `at ${pqNum(x.pressure)} atm`}): each gas's partial pressure in the run is `
        + `within ${pqNum(Math.abs(x.gap))} in log of the pressure PHREEQC finds each water holds it at`
        + `${x.worst ? ` (${esc(x.worst)}${x.t !== null ? `; ${where(x)}` : ''})` : ''}.`
        + (big ? ' That is further than holding the relations leaves it: the water the run has may be missing species '
          + 'PHREEQC counts, or the relations are not the database\'s.' : '') + '</p>');
    }
    // The model's redox couples, against PHREEQC sharing out each element at the run's pe.
    if (r.redox) {
      const x = r.redox;
      const pe = x.pe ? (x.pe[1] - x.pe[0] < 5e-3 ? `pe ${pqNum(x.pe[0])}` : `pe ${pqNum(x.pe[0])} to ${pqNum(x.pe[1])}`)
        : 'no pe';
      if (x.error) {
        out.push(`<p class="warn">The electron ${esc(x.electron)}, ${pe} over the waters: PHREEQC would not share the `
          + `valence states out at that pe: ${esc(x.error)}.</p>`);
      } else if (!x.elements.length) {
        out.push(`<p>The electron ${esc(x.electron)}, ${pe} over the waters, which PHREEQC is given with each. No `
          + 'element the run carries has more than one valence state for it to share out.</p>');
      } else {
        const big = Math.abs(x.gap) > 1e-3;
        out.push(`<p${big ? ' class="warn"' : ''}>The electron ${esc(x.electron)}, ${pe} over the waters. Given each `
          + `water at its pe, with ${x.elements.map(esc).join(', ')} each one total, PHREEQC shares the valence states `
          + `out to within ${pqNum(Math.abs(x.gap))} of the run's, as a part of their element`
          + `${x.worst ? ` (${esc(x.worst)}${x.t !== null ? `; ${where(x)}` : ''})` : ''}.`
          + (big ? ' That is further than holding the relations leaves it: the run may be missing a valence state '
            + 'PHREEQC has, or the relations are not the database\'s.' : '') + '</p>');
      }
    }
    // The model's solid solutions, each member against x lambda in the run.
    for (const x of r.solids || []) {
      if (!x.compared) {
        out.push(`<p>The solid solution ${esc(x.name)}: the run has none of it in the waters looked at.</p>`);
        continue;
      }
      const big = Math.abs(x.gap) > 1e-4;
      out.push(`<p${big ? ' class="warn"' : ''}>The solid solution ${esc(x.name)} (${x.members.map(esc).join(', ')}): each `
        + `member's saturation index PHREEQC finds in the water is log10 of its activity in the run's solid, its mole fraction`
        + `${x.binary ? ' times lambda' : ''}, to within ${pqNum(Math.abs(x.gap))}`
        + `${x.worst ? ` (${esc(x.worst)}${x.t !== null ? `; ${where(x)}` : ''})` : ''}.`
        + (big ? ' That is further than holding the relations leaves it: the run may be missing species PHREEQC counts, or '
          + 'the relations are not the database\'s.' : '') + '</p>');
    }
    // The model's minerals, as PHREEQC sees the water around them.
    for (const mn of r.minerals || []) {
      const at = mn.present ? (mn.present[1] - mn.present[0] < 5e-5 ? `SI ${pqNum(mn.present[0])}`
        : `SI ${pqNum(mn.present[0])} to ${pqNum(mn.present[1])}`) : null;
      out.push(`<p>${esc(mn.name)}, a mineral of the model: ${at ? `where it has some, PHREEQC finds the water at ${at}` : 'the model has none of it in the waters looked at'}`
        + `${mn.absent !== null ? `${at ? '; where' : ', and where'} it has none, SI up to ${pqNum(mn.absent)}` : ''}.</p>`);
    }
    if (r.notNeutral) {
      out.push(`<p class="warn">The waters are not neutral: ${pqNum(r.notNeutral.cb)} eq/kgw at `
        + `${where(r.notNeutral)}. The model probably leaves out a counter-ion, and the ionic strength is then too `
        + `low${v.water ? '' : '; “fill in from the water” takes what the model does not carry from the water on the Model tab'}.</p>`);
    }
    if (r.noH) out.push('<p class="warn">The run has no H+, so PHREEQC set the pH by charge balance.</p>');
    if (r.failed.length) {
      out.push(`<p class="warn">PHREEQC could not calculate ${r.failed.length} of the waters; the first at `
        + `${where(r.failed[0])}: ${esc(r.failed[0].error)}</p>`);
    }
    out.push(`<p>Counted (${r.counted.length}): ${r.counted.map((c) => esc(c.name)
      + (c.as !== c.name ? ` as ${esc(c.as)}` : '')).join(', ')}.</p>`);
    if (r.skipped.length) out.push(`<p>Left out: ${r.skipped.map((s) => `${esc(s.name)}, ${esc(s.why)}`).join('; ')}.</p>`);
    if (r.unmapped.length) {
      out.push(`<p>Not in the database, so left out (${r.unmapped.length}): ${r.unmapped.slice(0, 12)
        .map((u) => `${esc(u.name)} (up to ${pqNum(u.peak)})`).join(', ')}${r.unmapped.length > 12 ? ', and more' : ''}.</p>`);
    }
    if (r.background.length) {
      out.push(`<p>From the water, held as it was: ${r.background.map(([k, x]) => `${esc(k)} ${pqNum(x)}`).join(', ')} `
        + 'mol/kgw.</p>');
    }
    if (r.unchecked.length) {
      out.push(`<p>${r.unchecked.length} of the model's equilibria could not be followed: a species in them is not in `
        + 'the database.</p>');
    }
    return out.join('');
  }

  // The PHREEQC tab: a run looked at through PHREEQC, and the inverse models, its chart drawn again where it was cleared.
  TABS.phreeqc = { show: (afresh) => { pqRenderView(); if (afresh.some((el) => el.id === 'rtmChartPqInv')) pqInvDraw(); } };
  CHARTS.phreeqc = { plot: 'rtmChartPq', note: 'rtmPqSummary', name: 'through PHREEQC' };
  CHARTS.inverse = { plot: 'rtmChartPqInv', note: 'rtmPqInvNote', name: 'inverse models through PHREEQC' };

  function pqRenderView() {
    pqInvRender();
    const v = pq.view;
    const plot = $('rtmChartPq');
    $('rtmPqEmpty').hidden = !!v;
    $('rtmPqShow').hidden = !v;
    $('rtmPqSummary').hidden = !v;
    const stale = !!v && v.runNumber !== state.runNumber;
    $('rtmPqStale').hidden = !stale;
    if (stale) {
      $('rtmPqStale').textContent = 'This is the run before the latest one, as PHREEQC saw it. Look through '
        + 'PHREEQC again to see the new one.';
    }
    if (!v) {
      if (typeof Plotly !== 'undefined') Plotly.purge(plot);
      plot.hidden = true;
      $('rtmPqEmpty').textContent = state.result
        ? 'Look at the run through PHREEQC: the pH as an activity, the ionic strength and the saturation index '
          + 'of every phase, at each stored time.'
        : 'Run the model, then look at it through PHREEQC: the pH as an activity, the ionic strength and the '
          + 'saturation index of every phase, at each stored time.';
      return;
    }
    const cells = [...new Set(v.table.cell)];
    // Against distance needs more than one cell, and then one of the times.
    const across = cells.length > 1;
    if (!across) pq.mode = 'time';
    const times = [...new Set(v.table.t)].sort((a, b) => a - b);
    if (!(pq.at >= 0 && pq.at < times.length)) pq.at = times.length - 1;
    $('rtmPqModeWrap').hidden = !across;
    $('rtmPqMode').value = pq.mode;
    $('rtmPqCellWrap').hidden = !across || pq.mode !== 'time';
    $('rtmPqCell').innerHTML = cells.map((c) => `<option value="${c}">${c}</option>`).join('');
    $('rtmPqCell').value = String(pq.cell);
    $('rtmPqTimeWrap').hidden = pq.mode !== 'distance';
    $('rtmPqTime').innerHTML = times.map((t, k) => `<option value="${k}">${esc(t > 0 ? fmtTime(t) : 'the start')}</option>`).join('');
    $('rtmPqTime').value = String(pq.at);
    $('rtmPqLogTWrap').hidden = pq.mode !== 'time';
    $('rtmPqSummary').innerHTML = pqSummary(v);
    pqDraw();
  }

  /** The pH above, the saturation indices below, against time, for one cell. */
  function pqDraw() {
    const v = pq.view;
    const plot = $('rtmChartPq');
    if (!v || typeof Plotly === 'undefined') return;
    if (state.tab !== 'phreeqc') return;
    plot.hidden = false;
    const T = v.table;
    const distance = pq.mode === 'distance';
    const logT = pq.logT && !distance;
    const times = distance ? [...new Set(T.t)].sort((a, b) => a - b) : null;
    const at = distance ? times[Math.min(Math.max(pq.at, 0), times.length - 1)] : null;
    const rows = [];
    for (let i = 0; i < T.t.length; i++) {
      if (T.layer[i] !== 0 || T.pH[i] === null) continue;
      if (distance ? T.t[i] !== at : T.cell[i] !== pq.cell) continue;
      if (logT && !(T.t[i] > 0)) continue;
      rows.push(i);
    }
    // Against distance, each cell at its centre along the column, in order.
    if (distance) rows.sort((a, b) => T.cell[a] - T.cell[b]);
    const where = (i) => (v.centres && v.centres[T.cell[i]] !== undefined ? v.centres[T.cell[i]] : T.cell[i]);
    const x = rows.map((i) => (distance ? where(i) : showT(T.t[i])));
    const traces = [{ name: 'pH, −log a(H+)', x, y: rows.map((i) => T.pH[i]), mode: 'lines', type: 'scatter',
      yaxis: 'y', line: { width: 2 } }];
    for (const p of v.phases) {
      traces.push({ name: p, x, y: rows.map((i) => T.si[p][i]), mode: 'lines', type: 'scatter', yaxis: 'y2' });
    }
    const layout = baseLayout();
    const c = themeColors();
    layout.xaxis = { ...layout.xaxis, type: logT ? 'log' : 'linear', anchor: 'y2',
      title: { text: distance ? `distance (m), at ${at > 0 ? fmtTime(at) : 'the start'}` : timeTitle(),
        font: { size: 11 } }, uirevision: stretchOf(distance ? 'distance' : timeTitle(), x[x.length - 1]) };
    layout.yaxis = { ...layout.yaxis, domain: [0.62, 1], exponentformat: 'none',
      title: { text: 'pH', font: { size: 11 } } };
    layout.yaxis2 = { gridcolor: c.grid, linecolor: c.grid, domain: [0, 0.52], anchor: 'x', zeroline: true, automargin: true,
      zerolinecolor: c.text, zerolinewidth: 1, title: { text: 'saturation index', font: { size: 11 } }, uirevision: [...v.phases] };
    layout.margin = { ...layout.margin, b: 48 };
    layout.legend = { ...layout.legend, y: -0.16 };
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
  }

  async function pqCsv() {
    if (!pq.view) { setStatus('Look at a run through PHREEQC first: there is no table yet.', 'warn'); return; }
    saidSaved(await saveBlob(new Blob([pq.view.csv], { type: 'text/csv' }), `${fileStem()}_phreeqc.csv`));
  }

  /* ---- inverse models: PHREEQC's INVERSE_MODELING between two waters of the run ---- */

  /** The waters an inverse model can go between: what flows in, and each cell of the column. */
  function pqInvWaters() {
    const r = state.result;
    const m = r && r.model;
    if (!m) return [];
    const n = m.fracture || 1;
    // Where <INFLOW> changes it, each water that flows in: from the start, and from each of its times on.
    const later = m.inflowWaters && m.inflowWaters.length > 1 ? m.inflowWaters.slice(1) : [];
    return [...(m.inflow ? [{ value: 'inflow', label: later.length ? 'the water flowing in at the start' : 'the water flowing in' }] : []),
      ...later.map((w, k) => ({ value: `inflow:${k + 1}`, label: `the water flowing in from ${fmtTime(w.from)}` })),
      ...Array.from({ length: n }, (_, i) => ({ value: String(i), label: n > 1 ? `cell ${i}` : 'the water' }))];
  }

  function pqInvRender() {
    const waters = pqInvWaters();
    // Unless chosen: from what flows in, or the water as it starts; to the last cell as the run ends.
    const has = (v) => waters.some((w) => w.value === v);
    if (waters.length && !has(pq.inv.from)) pq.inv.from = waters[0].value;
    if (waters.length && !has(pq.inv.to)) pq.inv.to = waters[waters.length - 1].value;
    const options = (v) => (waters.length ? waters.map((w) => `<option value="${w.value}"${w.value === v ? ' selected' : ''}>`
      + `${esc(w.label)}</option>`).join('') : `<option value="${esc(v)}">a water of the run</option>`);
    $('rtmPqInvFrom').innerHTML = options(pq.inv.from);
    $('rtmPqInvTo').innerHTML = options(pq.inv.to);
    $('rtmPqInvFromAt').value = pq.inv.fromAt;
    $('rtmPqInvToAt').value = pq.inv.toAt;
    // A water flowing in has no time to be read at.
    $('rtmPqInvFromAtWrap').hidden = /^inflow/.test(pq.inv.from);
    $('rtmPqInvToAtWrap').hidden = /^inflow/.test(pq.inv.to);
    $('rtmPqInvPhases').value = pq.inv.phases;
    $('rtmPqInvU').value = pq.inv.u;
    $('rtmPqInvRange').checked = pq.inv.range;
    $('rtmPqInvMinimal').checked = pq.inv.minimal;
    pqInvDraw();
  }

  function pqInvRead() {
    pq.inv.from = $('rtmPqInvFrom').value;
    pq.inv.to = $('rtmPqInvTo').value;
    pq.inv.fromAt = $('rtmPqInvFromAt').value.trim() || 'start';
    pq.inv.toAt = $('rtmPqInvToAt').value.trim() || 'end';
    pq.inv.phases = $('rtmPqInvPhases').value.trim();
    pq.inv.u = $('rtmPqInvU').value.trim();
    pq.inv.range = $('rtmPqInvRange').checked;
    pq.inv.minimal = $('rtmPqInvMinimal').checked;
    pqSave();
  }

  /** A water of the run as the inverse model is given it: what flows in, or a cell at the stored point nearest a time. */
  function pqInvPick(which, at, r) {
    if (which === 'inflow') {
      if (!r.model.inflow) return { error: 'The run has no water flowing in: choose a cell.' };
      const later = r.model.inflowWaters && r.model.inflowWaters.length > 1;
      return { pick: { state: Array.from(r.model.inflow), label: later ? 'the water flowing in at the start' : 'the water flowing in' } };
    }
    const changed = /^inflow:([0-9]+)$/.exec(which);
    if (changed) {
      const w = r.model.inflowWaters && r.model.inflowWaters[Number(changed[1])];
      if (!w) return { error: 'The run has no such water flowing in: choose another.' };
      return { pick: { state: Array.from(w.water), label: `the water flowing in from ${fmtTime(w.from)}` } };
    }
    const n = r.model.fracture || 1;
    const cell = Number(which);
    if (!(which !== '' && Number.isInteger(cell) && cell >= 0 && cell < n)) return { error: 'Choose a water of the run to go from and one to go to.' };
    const word = String(at).trim().toLowerCase();
    let k;
    if (word === 'start' || word === 'the start' || word === '0') k = 0;
    else if (word === 'end' || word === 'the end') k = r.n - 1;
    else {
      const { times, bad } = parseTimes(at);
      if (bad.length || times.length !== 1) return { error: `"${at}" is no time of the run: start, end, or a time such as 2 d.` };
      k = nearestIndex(r.t, times[0]);
    }
    const where = n > 1 ? `cell ${cell}` : 'the water';
    const when = k === 0 ? 'as it starts' : k === r.n - 1 ? 'as the run ends' : `at ${fmtTime(r.t[k])}`;
    return { pick: { cell, k, label: `${where} ${when}` } };
  }

  async function pqInverse() {
    if (pq.busy) return;
    pqInvRead();
    const r = state.result;
    if (!r) { setStatus('Run the model first: an inverse model goes between two waters of a run.', 'warn'); return; }
    const a = pqInvPick(pq.inv.from, pq.inv.fromAt, r);
    const b = pqInvPick(pq.inv.to, pq.inv.toAt, r);
    if (a.error || b.error) { setStatus(a.error || b.error, 'error'); return; }
    if (a.pick.label === b.pick.label) { setStatus('From and to are the same water: choose two.', 'error'); return; }
    const u = pqNumber($('rtmPqInvU'));
    if (u === null || !(u < 1)) { setStatus('The uncertainty is a fraction of each total, from 0 to below 1: 0.05 is 5 %.', 'error'); return; }
    const phases = pq.inv.phases ? pq.inv.phases.split(/[,;]/).map((x) => x.trim()).filter(Boolean) : [];
    const water = pq.fill && pq.water.trim() ? { name: 'The water', text: pq.water } : null;
    const { runNumber } = state;
    pqBusy(true, 'PHREEQC is looking for inverse models…');
    const started = Date.now();
    try {
      const reply = await pqRequest({
        type: 'inverse', database: pqDatabase(), water,
        run: { t: r.t, states: r.states, temps: r.temps || null, n: r.n, width: r.width, model: r.model },
        modelText: (state.ran && state.ran.text) || state.text,
        options: { only: [a.pick, b.pick], inverse: { phases, uncertainty: u, range: pq.inv.range, minimal: pq.inv.minimal } },
      });
      pq.invResult = { ...reply.inverse, runNumber };
      pqInvDraw();
      const n = reply.inverse.models.length;
      const secs = ((Date.now() - started) / 1000).toFixed(1);
      if (n) setStatus(`PHREEQC found ${n} inverse model${n === 1 ? '' : 's'} in ${secs} s.`, 'ok');
      else setStatus('PHREEQC found no inverse model: no mixture of the phases named makes the one water of the other '
        + 'within the uncertainty. More phases, or a larger uncertainty, may find one.', 'warn');
    } catch (e) {
      setStatus(`PHREEQC could not work out inverse models: ${e.message}`, 'error');
    } finally {
      pqBusy(false);
    }
  }

  /** What PHREEQC found: the phases' mole transfers of each model as bars, and a table of each model. */
  function pqInvDraw() {
    const v = pq.invResult;
    const plot = $('rtmChartPqInv');
    $('rtmPqInvShow').hidden = !v;
    $('rtmPqInvOut').hidden = !v;
    if (!v) {
      if (typeof Plotly !== 'undefined') Plotly.purge(plot);
      plot.hidden = true;
      return;
    }
    const label = (n) => (v.waters.find((w) => w.n === n) || { label: `solution ${n}` }).label;
    const from = v.waters.slice(0, -1).map((w) => w.label).join(' and ');
    const to = v.waters[v.waters.length - 1].label;
    const nMin = v.models.filter((m) => m.minimal).length;
    $('rtmPqInvNote').textContent = `${v.models.length} model${v.models.length === 1 ? '' : 's'}`
      + `${v.minimal ? ', minimal ones only' : v.models.length ? `, ${nMin} of them minimal` : ''}: from ${from} to ${to}, `
      + `${v.balances.join(', ')} balanced to ${Number((v.uncertainty * 100).toPrecision(3))} %`
      + `${v.runNumber !== state.runNumber ? '; of the run before the latest one' : ''}`;
    const f3 = (x) => (x === 0 ? '0' : x.toExponential(3));
    const range = (x) => (v.range ? ` (${f3(x.min)} to ${f3(x.max)})` : '');
    const rows = v.models.map((m, i) => {
      const phases = m.phases.length ? m.phases.map((ph) => `${esc(ph.name)} ${f3(ph.value)}${range(ph)}`).join('<br>')
        : 'none: the waters are the same to within the uncertainty';
      const fractions = m.fractions.length > 2 || m.fractions.some((x) => x.value !== 1)
        ? m.fractions.map((x) => `${esc(label(x.n))} ${f3(x.value)}${range(x)}`).join('<br>') : '1 each';
      const deltas = m.solutions.flatMap((sl) => sl.balances.filter((bl) => bl.delta !== 0)
        .map((bl) => `${esc(bl.name)} in ${esc(label(sl.n))} ${bl.delta > 0 ? '+' : ''}${f3(bl.delta)}`));
      return `<tr><td>${i + 1}${m.minimal ? ', minimal' : ''}</td><td>${phases}</td><td>${fractions}</td>`
        + `<td>${deltas.length ? deltas.join('<br>') : 'none'}</td>`
        + `<td>${f3(m.residuals)}; ${f3(m.deltaOverU)}; ${f3(m.maxFraction)}</td></tr>`;
    });
    $('rtmPqInvOut').innerHTML = v.models.length
      ? `<table class="rtm-table rtm-pq-models"><thead><tr><th>Model</th><th>Phases, mol${v.range ? ' (from, to)' : ''}: `
        + 'dissolving above zero</th><th>Fractions of the waters</th><th>Adjusted within the uncertainty</th>'
        + '<th>Residuals; delta over uncertainty; largest fraction</th></tr></thead>'
        + `<tbody>${rows.join('')}</tbody></table>`
      : '<p class="warn">No model: no mixture of the phases named makes the one water of the other within the uncertainty.</p>';
    // Bars where a model moves a phase; none where none does.
    const moved = v.models.some((m) => m.phases.length);
    if (!moved || typeof Plotly === 'undefined' || state.tab !== 'phreeqc') {
      if (!moved) { if (typeof Plotly !== 'undefined') Plotly.purge(plot); plot.hidden = true; }
      return;
    }
    plot.hidden = false;
    const names = v.phases.map((ph) => ph.name);
    const traces = v.models.map((m, i) => {
      const at = names.map((nm) => m.phases.find((ph) => ph.name === nm) || null);
      const tr = { type: 'bar', name: `model ${i + 1}${m.minimal ? '' : ', not minimal'}`, x: names,
        y: at.map((ph) => (ph ? ph.value : null)), marker: { color: DG_PALETTE[i % DG_PALETTE.length] },
        hovertemplate: `model ${i + 1}: %{x} %{y:.3e} mol<extra></extra>` };
      if (v.range) {
        tr.error_y = { type: 'data', symmetric: false, thickness: 1.2, width: 4,
          array: at.map((ph) => (ph ? ph.max - ph.value : null)), arrayminus: at.map((ph) => (ph ? ph.value - ph.min : null)) };
      }
      return tr;
    });
    const layout = baseLayout();
    layout.barmode = 'group';
    layout.bargap = 0.5;
    layout.hovermode = 'closest';
    layout.xaxis.title = { text: 'phase', font: { size: 11 } };
    layout.yaxis.title = { text: 'mole transfer (mol), dissolving above zero', font: { size: 11 } };
    layout.yaxis.exponentformat = 'power';
    Plotly.react(plot, traces, layout, PLOT_CONFIG);
  }

  async function pqInvCsv() {
    const v = pq.invResult;
    if (!v) { setStatus('Find inverse models first: there is no table yet.', 'warn'); return; }
    const label = (n) => (v.waters.find((w) => w.n === n) || { label: `solution ${n}` }).label;
    const rows = [];
    v.models.forEach((m, i) => {
      const add = (what, name, x, lo, hi) => rows.push([i + 1, m.minimal, what, name, x, v.range ? lo : null, v.range ? hi : null]);
      for (const x of m.fractions) add('fraction', label(x.n), x.value, x.min, x.max);
      for (const ph of m.phases) add('phase mole transfer (mol)', ph.name, ph.value, ph.min, ph.max);
      for (const rx of m.redox) add('redox mole transfer (mol)', rx.name, rx.value, null, null);
      for (const sl of m.solutions) for (const bl of sl.balances) if (bl.delta !== 0) add(`delta in ${label(sl.n)}`, bl.name, bl.delta, null, null);
      add('sum of residuals', '', m.residuals, null, null);
      add('sum of delta over uncertainty', '', m.deltaOverU, null, null);
      add('largest fractional adjustment', '', m.maxFraction, null, null);
    });
    const tab = { head: ['model', 'minimal', 'what', 'name', 'value', 'minimum', 'maximum'], rows };
    saidSaved(await saveBlob(new Blob([`${csvOf(tab)}\n`], { type: 'text/csv' }), `${fileStem()}_inverse.csv`));
  }

  /* ---------------------------------------------------------------------
     Actions
     --------------------------------------------------------------------- */
  registerActions({
    'rtm:pqPanel': () => { pqShowPanel(!pq.open); pqSave(); },
    'rtm:pqWaterEdited': () => { pq.water = $('rtmPqWater').value; pqSave(); pqDependents(); },
    'rtm:pqOpenWater': () => $('rtmPqWaterFile').click(),
    'rtm:pqWaterChosen': (ev) => { pqWaterChosen(ev); },
    'rtm:pqExample': () => {
      pq.water = PQ_EXAMPLE;
      $('rtmPqWater').value = PQ_EXAMPLE;
      pqSave();
    },
    'rtm:pqDbChosen': (ev, el) => {
      if (el.value === '__open') {
        pqRenderDatabases();
        $('rtmPqDbFile').click();
        return;
      }
      pq.db = el.value;
      pq.dbPicks++;
      pq.missingDb = null;
      pqRenderDatabases();
      pqSave();
      infoRefresh();
    },
    'rtm:pqDbFileChosen': (ev) => { pqDatabaseChosen(ev); },
    'rtm:pqSettings': () => { pqReadControls(); infoRefresh(); },
    'rtm:pqWrite': () => { pqWrite(); },
    'rtm:pqView': () => { pqView(); },
    'rtm:pqRedraw': () => {
      pq.cell = Number($('rtmPqCell').value) || 0;
      pq.logT = $('rtmPqLogT').checked;
      pq.mode = $('rtmPqMode').value === 'distance' ? 'distance' : 'time';
      pq.at = Number($('rtmPqTime').value);
      pqSave();
      // The controls follow the choice: a cell against time, a time against distance.
      if (pq.view) pqRenderView(); else pqDraw();
    },
    'rtm:pqCsv': () => pqCsv(),
    'rtm:pqInvSettings': () => { pqInvRead(); pqInvRender(); infoRefresh(); },
    'rtm:pqInverse': () => { pqInverse(); },
    'rtm:pqInvCsv': () => pqInvCsv(),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    pqReport, pqRenderView, pqInverse,
  });
}(RtmUI));
