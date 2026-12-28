/* ==========================================================================
   RTM.HTML: A RUN AS PHREEQC SEES IT, IN WORDS

   What stands under the chart of the PHREEQC tab, once PHREEQC has looked at
   the waters of a run (rtm-phreeqc.js viewRun): what matters first, in few
   words, for a reader who is no geochemist. With no page in it; `view` is
   the worker's answer, { report, table, database, version }, with `said`, the
   database as a record names it, and `water`, whether what the model lacks
   was filled in from the water on the Model tab.

     head(view, say)      which waters, and at what temperature: a sentence
     phases(view)         how the waters stand to each phase, the most over
                          saturation first: { name, how, most, model }.
                          how: 'over', 'at' or 'under' saturation, or 'gas',
                          or 'none' where no water has an index of it; most:
                          its highest index, { si, t, cell, layer }; model:
                          what the model has of it, '' where it has none
     standing(phase)      `how` in words
     shown(phases, most)  those to be listed first, in their order: all that
                          the model has, and the first of the rest, `most`
                          of them together
     under(view, phases)  what is said under the list: sentences
     wrong(view, say)     what is wrong with what PHREEQC was given, or could
                          not be done: sentences
     lines(view, say)     how the run compares with PHREEQC: { label, said,
                          tone }, tone 'warn' where they are further apart
                          than they should be
     given(view, say)     what PHREEQC was given: { label, said }
     note(view, say)      all of it in a few sentences, for the chart saved as
                          a page of its own

   `say` is how the page writes a number, a time and a cell of the column: {
   num(x), time(t), place({ cell, layer }) }.

   A phase is AT SATURATION within a hundredth of an index of 0, which is as
   near as two sets of constants come to each other; what the model itself
   holds there comes out at 0.00 and not a hair over. A GAS has no saturation
   of its own: its index is the logarithm of the pressure that the water would
   hold it at, in atm, and it would bubble out where that is over what is
   there.

   rtm/tests/test-pqview.js runs these in Node, on runs that PHREEQC looks at
   there.

   One global, RtmPqView.
   ========================================================================== */
(function (root, factory) {
  const inNode = typeof module !== 'undefined' && module.exports;
  const api = inNode ? factory(require('./rtm-pqmarks.js'), require('./rtm-pqcheck.js')) : factory(root.RtmPqMarks, root.RtmPqCheck);
  root.RtmPqView = api;
  if (inNode) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function (RtmPqMarks, RtmPqCheck) {
  'use strict';

  /** As near to 0 as counts for being there, in an index. */
  const AT = 0.01;
  // Further apart than these is more than a rounding: in log K, as a share of the sites, in an index, in volts.
  const FAR = { logK: 0.02, share: 1e-3, index: 1e-4, volt: 1e-4 };

  const count = (n) => n.toLocaleString('en');
  const many = (n, one, more = `${one}s`) => `${count(n)} ${n === 1 ? one : more}`;
  const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
  /** The first of some names, and how many more there are. */
  const some = (names, most) => (names.length > most + 1 ? `${names.slice(0, most).join(', ')} and ${count(names.length - most)} more` : listed(names));
  const index = (si) => ((Number(si.toFixed(2)) + 0).toFixed(2)).replace('-', '−');
  const between = ([lo, hi], write) => (write(lo) === write(hi) ? write(lo) : `${write(lo)} to ${write(hi)}`);

  const placed = (view, x) => view.report.cells > 1 && x.cell !== null && x.cell !== undefined;
  const timed = (x) => x.t !== null && x.t !== undefined;
  /** Where and when something was found: "cell 4 (0.195 m), 2.00 h"; the time alone where there is one cell. */
  const where = (view, say, x) => (timed(x) ? [placed(view, x) ? say.place(x) : '', x.t > 0 ? say.time(x.t) : 'at the start'].filter(Boolean).join(', ') : '');
  /** The same in a sentence: "in cell 4 (0.195 m) at 2.00 h". */
  const spot = (view, say, x) => (timed(x) ? `${placed(view, x) ? `in ${say.place(x)} ` : ''}${x.t > 0 ? `at ${say.time(x.t)}` : 'at the start'}` : '');
  /** What was found, and where: ": CaX2, in cell 4 (0.195 m) at 2.00 h". */
  const found = (view, say, thing, x) => (thing ? `: ${[thing, spot(view, say, x)].filter(Boolean).join(', ')}` : '');

  /* ---------------------------------------------------------------------
     Which waters
     --------------------------------------------------------------------- */
  function temperature(r, say) {
    if (r.temperatures) {
      return r.temperatures[0] === r.temperatures[1] ? `at the run’s ${say.num(r.temperatures[0])} °C`
        : `each at its own temperature in the run, ${say.num(r.temperatures[0])} to ${say.num(r.temperatures[1])} °C`;
    }
    const why = { 'the model text': ' (as the top of the model text has it)', 'the water': ' (as the water on the Model tab has it)',
      none: ' (the model gives no temperature)' }[r.temperatureFrom] || '';
    return `at ${say.num(r.temperature)} °C${why}`;
  }
  function head({ report: r }, say) {
    const which = r.cells > 1 ? `: ${many(r.cells, 'cell')} at ${r.times > 1 ? `${many(r.times, 'time')} each` : 'one time'}` : r.times > 1 ? ', from its start to its end' : '';
    return `${many(r.waters, 'water')} of the run${which}, ${temperature(r, say)}.`;
  }

  /* ---------------------------------------------------------------------
     The phases
     --------------------------------------------------------------------- */
  /** What the model has of a phase: a mineral, a gas, a member of a solid solution. */
  function inModel(r, name) {
    const mn = (r.minerals || []).find((m) => m.phase === name);
    if (mn) {
      if (!mn.present) return 'yes, but none of it in these waters';
      const [lo, hi] = mn.present;
      const less = mn.absent === null || mn.absent === undefined ? '' : `; where there is none, ${index(mn.absent)} at most`;
      if (hi - lo > AT) return `yes, at ${index(lo)} to ${index(hi)} where there is some${less}`;
      return `yes, held at ${Math.abs(lo) <= AT && Math.abs(hi) <= AT ? 'saturation' : index(hi)}${less ? ' where there is some' : ''}${less}`;
    }
    const mix = (r.solids || []).find((s) => s.phases.includes(name));
    if (mix) return `yes, in ${mix.name}`;
    return r.gas && r.gas.phases.includes(name) ? 'yes, in the gas' : '';
  }

  const isGas = (name) => /\(g\)$/i.test(name);
  const ORDER = { over: 0, at: 1, under: 2, gas: 3, none: 4 };
  function phases({ report: r, table: T }) {
    return r.phases.map((name) => {
      const si = T.si[name] || [];
      let most = null;
      for (let i = 0; i < T.t.length; i++) {
        const x = si[i];
        if (typeof x === 'number' && x > -990 && (!most || x > most.si)) most = { si: x, t: T.t[i], cell: T.cell[i], layer: T.layer[i] };
      }
      const how = !most ? 'none' : isGas(name) ? 'gas' : most.si > AT ? 'over' : most.si < -AT ? 'under' : 'at';
      return { name, how, most, model: inModel(r, name) };
    }).sort((a, b) => ORDER[a.how] - ORDER[b.how] || (a.most ? b.most.si - a.most.si : 0));
  }
  function standing({ how, most }) {
    if (how === 'gas') { const p = 10 ** most.si; return `a gas at ${p >= 1e-3 && p < 1e4 ? String(Number(p.toPrecision(2))) : `10^${index(most.si)}`} atm`; }
    return { over: 'over saturation', at: 'at saturation', under: 'under saturation', none: 'an element of it is missing' }[how];
  }
  function shown(all, most) {
    const own = all.filter((p) => p.model).length;
    let room = Math.max(most - own, 0);
    const list = all.filter((p) => p.model || room-- > 0);
    // One more takes no more room than the line that says there is one more.
    return all.length - list.length < 2 ? all : list;
  }
  function under({ report: r }, all) {
    const out = [];
    const over = all.filter((p) => p.how === 'over');
    if (over.some((p) => !p.model)) out.push('A phase over saturation that the model does not have would form, sooner or later: it may be worth adding.');
    else if (all.length && !over.length) out.push(`${r.named ? 'None of the phases asked for' : 'No phase'} is over saturation in any of the waters.`);
    const none = RtmPqMarks.said(r.without.map((x) => ({ name: `si_${x.phase}`, none: x.none, of: x.of })), 'waters', 'gap');
    if (none) out.push(none);
    if (!r.named) out.push(`A phase whose index stays under ${index(r.floor)} is not listed: ask for it by name under Phases.`);
    return out;
  }

  /* ---------------------------------------------------------------------
     What is wrong
     --------------------------------------------------------------------- */
  function wrong(view, say) {
    const { report: r } = view;
    const out = [];
    if (r.waterError) out.push(`PHREEQC would not take the water on the Model tab, so nothing was filled in from it: ${RtmPqCheck.refused(r.waterError)}`);
    if (r.failed.length) {
      const [first] = r.failed;
      out.push(`PHREEQC could not work out ${count(r.failed.length)} of the waters, ${r.failed.length > 1 ? 'the first of them' : 'the one'} ${spot(view, say, first)}: ${RtmPqCheck.refused(first.error)}`);
    }
    if (!r.counted.length && !r.background.length) {
      out.push(`${view.database} has none of the model’s species: what PHREEQC has looked at is water with nothing in it.`);
    }
    if (r.unknownPhases.length) {
      out.push(`${view.database} has no phase called ${listed(r.unknownPhases)}: look at the spelling under Phases, or choose a database that has it.`);
    }
    return out;
  }

  /* ---------------------------------------------------------------------
     How the run compares
     --------------------------------------------------------------------- */
  const WHY = 'The model may lack a species that PHREEQC counts, or have other constants than the database.';
  /** A comparison: how near the two are, or, where they are further apart than they should be, by how much, where, and why that may be. */
  const line = (label, far, near, apart) => ({ label, said: far ? `${apart}. ${WHY}` : `${near}.`, tone: far ? 'warn' : '' });

  function pH(r, T) {
    const own = T.mH.filter((x) => typeof x === 'number' && x > 0).map((x) => -Math.log10(x));
    const said = between(r.pH, (x) => x.toFixed(2));
    if (r.noH) return { label: 'pH', said: `${said}, set by PHREEQC so that the charges balance: the run has no H+.`, tone: 'warn' };
    let lo = Infinity;
    let hi = -Infinity;
    for (const x of own) { if (x < lo) lo = x; if (x > hi) hi = x; }
    const plain = between([lo, hi], (x) => x.toFixed(2));
    return { label: 'pH', said: `${said}, from the activity of H+.${plain === said ? ' From its concentration it is the same.' : ` From its concentration alone it would be ${plain}.`}`, tone: '' };
  }

  function charge(view, say) {
    const { report: r, table: T } = view;
    const n = r.notNeutral;
    if (n) {
      return { label: 'Charge', tone: 'warn', said: `The waters have too much ${n.cb > 0 ? 'positive' : 'negative'} charge, ${say.num(Math.abs(n.cb))} eq/kgw where it is worst, ${spot(view, say, n)}. `
        + `The model probably leaves out ${n.cb > 0 ? 'a negative' : 'a positive'} ion, and the ionic strength is then too low.`
        + `${view.water ? '' : ' “Fill in from the water” takes what the model does not have from the water on the Model tab.'}` };
    }
    let most = 0;
    for (let i = 0; i < T.cb.length; i++) if (typeof T.cb[i] === 'number' && T.mu[i] > 0) most = Math.max(most, Math.abs(T.cb[i]) / T.mu[i]);
    return { label: 'Charge', said: `Positive and negative ions balance, to ${100 * most < 0.01 ? 'less than 0.01' : Number((100 * most).toPrecision(2))} % of the ionic strength.`, tone: '' };
  }

  /** Whose activity coefficients: the model's own beside PHREEQC's, or how far PHREEQC's have gone from those the constants were made with. */
  function activity(view, say) {
    const { report: r } = view;
    const label = 'Activity coefficients';
    if (r.activity) {
      const [g] = r.activity.gap;
      if (!g) return [];
      const by = say.num(Math.abs(g.by));
      const how = `The model works them out as the run goes (ACTIVITY = ${r.activity.kind}), and they are`;
      return [Math.abs(g.by) > FAR.logK
        ? { label, tone: 'warn', said: `${how} up to ${by} from PHREEQC’s in log K${found(view, say, g.rel, g)}. The database may work some of them out in a way that this page does not, or PHREEQC counts species that the model leaves out.` }
        : { label, tone: '', said: `${how} PHREEQC’s to within ${by} in log K.` }];
    }
    const [d] = r.drift;
    if (!d) return [];
    if (!d.by) return [{ label, tone: '', said: 'They do not change during the run: the constants that the model starts with hold.' }];
    const by = `The model’s constants have them as they are at the start. During the run PHREEQC’s change by up to ${say.num(Math.abs(d.by))} in log K`;
    return [Math.abs(d.by) > FAR.logK
      ? { label, tone: 'warn', said: `${by}${found(view, say, d.rel, d)}. The constants are that far off by then: write the model again from a water nearer the run, or with coefficients following the ionic strength.` }
      : { label, tone: '', said: `${by}: the constants still hold.` }];
  }

  function exchanger(view, say) {
    const x = view.report.exchange;
    if (!x) return [];
    const label = `Exchanger ${x.exchangers.join(', ')}`;
    if (x.error) return [{ label, tone: 'warn', said: `PHREEQC would not load it from the waters: ${RtmPqCheck.refused(x.error)}` }];
    const by = say.num(Math.abs(x.gap));
    return [line(label, Math.abs(x.gap) > FAR.share, `As PHREEQC loads it from the same waters, every species on it to within ${by} of the sites`,
      `Not as PHREEQC loads it from the same waters. The species on it are up to ${by} of the sites apart${found(view, say, x.worst, x)}`)];
  }

  function surface(view, say) {
    const x = view.report.surface;
    if (!x) return [];
    const label = `Surface ${x.sites.join(', ')}`;
    if (x.error) return [{ label, tone: 'warn', said: `PHREEQC would not load it from the waters: ${RtmPqCheck.refused(x.error)}` }];
    const pg = x.psiGap;
    const by = say.num(Math.abs(x.gap));
    const volts = pg ? `${x.potentials.length > 1 ? 'the potentials' : 'the potential'} ${say.num(Math.abs(pg.by) * 1e3)} mV` : '';
    const how = pg ? (x.cd ? ', by CD-MUSIC' : ', with its double layer') : ', without electrostatics';
    return [line(label, Math.abs(x.gap) > FAR.share || (!!pg && Math.abs(pg.by) > FAR.volt),
      `As PHREEQC loads it from the same waters${how}, every species on it to within ${by} of the sites${volts ? ` and ${volts.replace(/ (\S+ mV)$/, ' to within $1')}` : ''}`,
      `Not as PHREEQC loads it from the same waters${how}. The species on it are up to ${by} of the sites apart${volts ? `, and ${volts}` : ''}${found(view, say, x.worst, x)}`)];
  }

  function gas(view, say) {
    const x = view.report.gas;
    if (!x || !x.compared) return [];
    const by = say.num(Math.abs(x.gap));
    const what = `${x.species.join(', ')}, ${x.fixed === 'volume' ? `in ${say.num(x.volume)} L per kgw` : `at ${say.num(x.pressure)} atm in all`}`;
    return [line('Gas', Math.abs(x.gap) > FAR.index, `${what}: each is at the pressure that PHREEQC works out from the water, to within ${by} in log10`,
      `${what}: up to ${by} in log10 from the pressures that PHREEQC works out from the water${found(view, say, x.worst, x)}`)];
  }

  function electron(view, say) {
    const x = view.report.redox;
    if (!x) return [];
    const label = 'pe';
    const pe = x.pe ? between(x.pe, (v) => (Math.abs(v) < 5e-4 ? '0' : say.num(v))) : 'none';
    const their = x.elements.length > 1 ? 'their' : 'its';
    if (x.error) return [{ label, tone: 'warn', said: `${pe}. PHREEQC would not share the elements out at it: ${RtmPqCheck.refused(x.error)}` }];
    if (!x.elements.length) return [{ label, tone: '', said: `${pe}, given to PHREEQC with each water. No element of the run has more than one valence to share out.` }];
    const by = say.num(Math.abs(x.gap));
    return [line(label, Math.abs(x.gap) > FAR.share, `${pe}. Given each water at its pe, PHREEQC shares ${listed(x.elements)} out between ${their} valences as the run does, to within ${by} of the element`,
      `${pe}. Given each water at its pe, PHREEQC shares ${listed(x.elements)} out between ${their} valences otherwise than the run, by up to ${by} of the element${found(view, say, x.worst, x)}`)];
  }

  function solids(view, say) {
    return (view.report.solids || []).map((x) => {
      const label = `Solid solution ${x.name}`;
      if (!x.compared) return { label, tone: '', said: 'There is none of it in these waters.' };
      const by = say.num(Math.abs(x.gap));
      return line(label, Math.abs(x.gap) > FAR.index,
        `${listed(x.members)}: the water holds each as its share of the solid asks for${x.binary ? ', with its activity coefficient there' : ''}, to within ${by} in its index`,
        `${listed(x.members)}: the water is up to ${by} in the index from what their shares of the solid ask for${found(view, say, x.worst, x)}`);
    });
  }

  function lines(view, say) {
    const { report: r, table: T } = view;
    return [pH(r, T), charge(view, say),
      { label: 'Ionic strength', said: `${between(r.ionicStrength, say.num)} mol/kgw.`, tone: '' },
      ...activity(view, say), ...exchanger(view, say), ...surface(view, say), ...gas(view, say), ...electron(view, say), ...solids(view, say)];
  }

  /* ---------------------------------------------------------------------
     What PHREEQC was given
     --------------------------------------------------------------------- */
  const SHOWN = 12;
  function given(view, say) {
    const { report: r } = view;
    const out = [{ label: 'Database', said: `${view.said}, read by PHREEQC ${view.version}.` }];
    if (r.counted.length) out.push({ label: `Counted, ${count(r.counted.length)}`, said: `${r.counted.map((c) => (c.as !== c.name ? `${c.name} as ${c.as}` : c.name)).join(', ')}.` });
    if (r.skipped.length) {
      const whys = new Map();
      for (const { name, why } of r.skipped) whys.set(why, [...(whys.get(why) || []), name]);
      out.push({ label: 'Left out', said: `${[...whys].map(([why, names]) => `${listed(names)}, ${why}`).join('; ')}.` });
    }
    if (r.unmapped.length) {
      out.push({ label: `Not in the database, ${count(r.unmapped.length)}`,
        said: `Left out: ${r.unmapped.slice(0, SHOWN).map((u) => `${u.name} (${say.num(u.peak)} at most)`).join(', ')}${r.unmapped.length > SHOWN ? ` and ${count(r.unmapped.length - SHOWN)} more` : ''}.` });
    }
    if (r.background.length) out.push({ label: 'From the water on the Model tab', said: `Held as they are there: ${r.background.map(([k, x]) => `${k} ${say.num(x)}`).join(', ')} mol/kgw.` });
    if (r.unchecked.length) {
      out.push({ label: 'Not compared', said: `${r.unchecked.length === 1 ? 'The constant of a relation' : `The constants of ${count(r.unchecked.length)} relations`} with a species that the database does not have: ${some(r.unchecked, 3)}.` });
    }
    return out;
  }

  /* ---- as a few sentences ---- */
  function note(view, say) {
    const { report: r } = view;
    const all = phases(view);
    const of = (how) => some(all.filter((p) => p.how === how).map((p) => (how === 'at' ? p.name : `${p.name} (${index(p.most.si)})`)), 6);
    const [over, at] = [of('over'), of('at')];
    return [`PHREEQC ${view.version} with ${view.said} has looked at ${head(view, say)}`,
      `pH ${between(r.pH, (x) => x.toFixed(2))}.`,
      over ? `Over saturation, with the highest index: ${over}.` : 'No phase is over saturation.',
      at ? `At saturation: ${at}.` : ''].filter(Boolean).join(' ');
  }

  return { head, phases, standing, shown, under, wrong, lines, given, note, index, where, AT };
}));
