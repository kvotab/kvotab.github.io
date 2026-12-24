/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: THE ONE WATER TAB

   One water of the table, or one realisation of the run, looked at closely:
   its analysis, which can be changed, what follows from it -- the redox
   state, the free ions, what is saturated, whether it adds up -- and the
   solubility of every element in it, with the solid that controls and the
   one that would come next. Under it, one element taken apart: its solids,
   its species, and the constants its uncertainty comes from.
   ========================================================================== */
/* global SFModel, SFWater, SFNumber, SFChem, registerActions */
(function (ui) {
  'use strict';

  const { $, state, esc, count, many, logText, signed, percent, numberIn, put } = ui;
  const { LIG } = SFModel;

  /* ---------------------------------------------------------------------
     Which water, and with which constants
     --------------------------------------------------------------------- */
  /** The constants of a realisation, or null where they were not kept. */
  function constantsOf(R, i) {
    const { inputs } = R.res;
    if (!inputs || !inputs.index.length) return R.plan.nominal;
    if (i >= inputs.n) return null;
    const K = Float64Array.from(R.plan.nominal);
    inputs.index.forEach((p, j) => { K[p] = inputs.values[j][i]; });
    return K;
  }

  /**
   * What the tab is of: {plan, base, water, name, place, of, realisation, K,
   * lost, edited}. `base` is the water as the table has it, `water` with what
   * was changed here; K the constants of a realisation, null for the nominal
   * ones, `lost` where those of the realisation were not kept. null where
   * there is no water, or the data cannot be used.
   */
  function current() {
    const { edits } = state.water;
    const R = state.result;
    let it;
    if (state.water.realisation && R && state.water.realisation <= R.res.n) {
      const i = state.water.realisation - 1;
      const place = R.res.waterIndex[i];
      const K = constantsOf(R, i);
      it = { plan: R.plan, base: R.waters[place], place, of: R.waters.length, realisation: i + 1, K, lost: !K };
    } else {
      const waters = ui.waters();
      const plan = ui.plan();
      if (!waters.length || !plan || ui.planError()) return null;
      state.water.realisation = 0;
      state.water.row = Math.max(1, Math.min(waters.length, state.water.row));
      it = { plan, base: waters[state.water.row - 1], place: state.water.row - 1, of: waters.length, realisation: 0, K: null, lost: false };
    }
    const water = { ...it.base, ...edits };
    return { ...it, water, name: ui.waterName(it.base, it.place), edited: Object.keys(edits).length > 0 };
  }

  /* ---------------------------------------------------------------------
     The analysis: fields that stay while what follows from them is drawn
     --------------------------------------------------------------------- */
  const fieldsOf = (plan) => ['pH', 'I', 'HCO3', 'SO4', 'Cl', 'Ca', 'Na', 'Si', ...(plan.options.version === 'A' ? ['Eh', 'Fe'] : [])];
  const RULES = { pH: { least: 0, most: 14 }, I: { least: 0, most: 30 }, Eh: { least: -1500, most: 1500 } };
  let form = '';
  function drawForm(it) {
    const host = $('sfWaterForm');
    const keys = fieldsOf(it.plan);
    if (form !== keys.join()) {
      form = keys.join();
      host.innerHTML = keys.map((k) => `<div class="sf-field"><label for="sfW-${k}">${ui.wordOf(k)}</label><input type="text" id="sfW-${k}" size="10" inputmode="decimal" autocomplete="off" data-k="${k}" data-on-change="sf:waterField"><small id="sfW-${k}-was"></small></div>`).join('');
    }
    for (const k of keys) {
      const field = $(`sfW-${k}`);
      const x = it.water[k];
      const changed = k in state.water.edits;
      if (Number.isFinite(x)) put(field, x); else if (document.activeElement !== field) { field.value = ''; ui.why(field, ''); }
      field.classList.toggle('changed', changed);
      $(`sfW-${k}-was`).innerHTML = changed ? `the table has ${Number.isFinite(it.base[k]) ? SFNumber.html(it.base[k], 4) : 'none'}` : ui.WORDS[k][2];
    }
  }

  /* ---------------------------------------------------------------------
     What follows from it
     --------------------------------------------------------------------- */
  /** The redox state, the free ions, what is saturated, and whether it adds up: [[name, value as markup, plain name, number, unit]]. */
  function factsOf(it, got, report) {
    const { gw } = got;
    const free = (k, label, plain) => [label, `${SFNumber.html(gw.lig[LIG[k]], 3)}`, plain, gw.lig[LIG[k]], 'mol/kg'];
    return [
      ['Eh', `${logText(gw.Eh, 0)} mV`, 'Eh', gw.Eh, 'mV'], ['pe', logText(gw.pe), 'pe', gw.pe, ''], ['log <i>p</i>O<sub>2</sub>', logText(gw.logPO2, 1), 'log pO2', gw.logPO2, 'bar'],
      free('Fe', '[Fe<sup>2+</sup>]', 'free Fe+2'), free('CO3', '[CO<sub>3</sub><sup>2−</sup>]', 'free CO3-2'), free('SO4', '[SO<sub>4</sub><sup>2−</sup>]', 'free SO4-2'), free('Ca', '[Ca<sup>2+</sup>]', 'free Ca+2'),
      ['calcite', `SI ${signed(gw.siCalcite)}`, 'saturation index of calcite', gw.siCalcite, ''],
      ['siderite', `SI ${signed(report.siderite)}`, 'saturation index of siderite', report.siderite, ''],
      ['charges', `${signed(report.balance, 1)} %`, 'charge balance', report.balance, '%'],
      ['I by the ions', SFNumber.html(report.I, 3), 'ionic strength by the ions', report.I, 'mol/kg'],
    ];
  }

  function drawSaid(it, got, report) {
    const notes = [];
    if (it.lost) notes.push(`The constants of realisation ${count(it.realisation)} were not kept: the nominal ones stand in for them.`);
    if (it.realisation && ui.isStale()) notes.push(`Realisation ${count(it.realisation)} is of a run made with other settings than the panel has now.`);
    report.flags.forEach((f) => notes.push(`${f.text.charAt(0).toUpperCase()}${f.text.slice(1)}.`));
    if (got.gw.siCalcite > 0) notes.push(`Oversaturated with calcite by ${signed(got.gw.siCalcite)} log units, which is not let precipitate.`);
    const strength = Number.isFinite(report.I) && Math.abs(report.I / it.water.I - 1) > 0.05 ? ' <button type="button" class="sf-link" data-on-click="sf:waterStrength" data-key="strength">use it</button>' : '';
    $('sfWaterSaid').innerHTML = `${notes.length ? `<ul class="sf-notes">${notes.map((x) => `<li>${SFChem.prose(x)}</li>`).join('')}</ul>` : ''}
      <dl class="sf-facts">${factsOf(it, got, report).map(([name, value], i, all) => `<div><dt>${name}</dt><dd>${value}${i === all.length - 1 ? strength : ''}</dd></div>`).join('')}</dl>`;
  }

  /** The solid that would control if the one that does were not there: {k, over}, how many log units higher, or null. */
  function nextSolid(E, r) {
    let k = -1;
    r.solids.forEach((S, i) => { if (i !== r.control && E.solids[i].use && (k < 0 || S < r.solids[k])) k = i; });
    return k < 0 ? null : { k, over: Math.log10(r.solids[k] / r.S) };
  }

  /** What the numbers are held against: the table's water where it was changed here, the nominal constants for a realisation. */
  function against(it) {
    if (it.edited) return { said: 'than the table’s water', got: SFModel.evaluateWater(it.plan, it.base, it.K || it.plan.nominal, false) };
    if (it.realisation && it.K) return { said: 'than the nominal constants', got: SFModel.evaluateWater(it.plan, it.water, it.plan.nominal, false) };
    return null;
  }

  function drawTable(it, got, spread, other) {
    const c = ui.colours();
    const up = ui.shift();
    $('sfWaterTable').innerHTML = `<table class="sf-table sf-one"><thead><tr><th scope="col" class="text">Element</th><th scope="col">S<small>${ui.unitText()}</small></th><th scope="col">log<sub>10</sub> S</th>${spread ? '<th scope="col">± 2σ</th>' : ''}${other ? `<th scope="col">higher by<small>${other.said}</small></th>` : ''}<th scope="col" class="text">Controlling solid</th><th scope="col" class="text">The next</th><th scope="col">above by</th></tr></thead><tbody>${it.plan.elements.map((E, e) => {
      const r = got.elements[e];
      const next = nextSolid(E, r);
      const log = Math.log10(r.S);
      return `<tr class="${E.el === state.el ? 'selected' : ''}"><th scope="row" class="el"><button type="button" class="sf-link" data-on-click="sf:waterElement" data-el="${esc(E.el)}" data-key="el:${esc(E.el)}" aria-pressed="${E.el === state.el}" title="${esc(E.name)}">${esc(E.el)}</button></th>
        <td>${ui.solubility(log)}</td><td>${logText(log + up)}</td>${spread ? `<td>${logText(2 * spread.elements[e].sigma)}</td>` : ''}${other ? `<td>${signed(log - Math.log10(other.got.elements[e].S))}</td>` : ''}
        <td class="text">${ui.swatch(ui.solidColour(r.control, c))}${SFChem.html(E.solids[r.control].id)}</td><td class="text">${next ? SFChem.html(E.solids[next.k].id) : ''}</td><td>${next ? logText(next.over) : ''}</td></tr>`;
    }).join('')}</tbody></table>`;
  }

  /* ---------------------------------------------------------------------
     One element taken apart
     --------------------------------------------------------------------- */
  const bar = (share, colour) => `<span class="sf-bar" aria-hidden="true"><i style="width:${(100 * Math.min(1, share)).toFixed(1)}%${colour ? `;background:${colour}` : ''}"></i></span>`;

  function drawDetail(it, got, spread) {
    const e = Math.max(0, it.plan.elements.findIndex((E) => E.el === state.el));
    const E = it.plan.elements[e];
    const r = got.elements[e];
    const c = ui.colours();
    const up = ui.shift();
    const solids = r.solids.map((S, k) => ({ k, S })).sort((a, b) => a.S - b.S);
    const species = r.speciation.map((s, i) => ({ ...s, i })).sort((a, b) => b.frac - a.frac);
    const seen = species.filter((s, i) => i < 1 || s.frac >= 0.001);
    const terms = spread ? spread.elements[e].terms.filter((t) => t.fZ >= 0.5).slice(0, 12) : [];
    const over = r.S > it.plan.options.limit;
    $('sfWaterDetail').innerHTML = `<h3 class="sf-h">${esc(E.name)} in this water</h3>
      ${over ? `<p>Its solubility is above ${SFNumber.html(it.plan.options.limit * ui.scale(), 3)} ${ui.unitText()}: no solid here can be said to limit it.</p>` : ''}
      <div class="sf-three">
        <div><h4>Its solids</h4><table class="sf-table"><thead><tr><th scope="col" class="text">Solid</th><th scope="col">log<sub>10</sub> S</th><th scope="col">above by</th></tr></thead><tbody>${solids.map((s) => `<tr${E.solids[s.k].use ? '' : ' class="dim"'}><th scope="row" class="text">${ui.swatch(ui.solidColour(s.k, c))}${SFChem.html(E.solids[s.k].id)}</th><td>${logText(Math.log10(s.S) + up)}</td><td>${s.k === r.control ? 'controls' : E.solids[s.k].use ? logText(Math.log10(s.S / r.S)) : 'not used'}</td></tr>`).join('')}</tbody></table></div>
        <div><h4>What it is in solution</h4><table class="sf-table"><thead><tr><th scope="col" class="text">Species</th><th scope="col">${ui.unitText()}</th><th scope="col">%</th><th aria-hidden="true"></th></tr></thead><tbody>${seen.map((s) => `<tr><th scope="row" class="text">${SFChem.html(s.id)}</th><td>${SFNumber.html(s.conc * ui.scale(), 3)}</td><td>${percent(s.frac)}</td><td class="bar">${bar(s.frac)}</td></tr>`).join('')}</tbody></table>${species.length > seen.length ? `<p class="sf-muted">${many(species.length - seen.length, 'other species', 'other species')}, each under 0.1 %.</p>` : ''}</div>
        <div><h4>Where its uncertainty comes from</h4>${spread ? (terms.length ? `<table class="sf-table"><thead><tr><th scope="col" class="text">Constant</th><th scope="col" title="How many log units log S moves when log K° moves by one">∂ log S / ∂ log K</th><th scope="col">% of σ²</th><th aria-hidden="true"></th></tr></thead><tbody>${terms.map((t) => `<tr><th scope="row" class="text">${SFChem.html(t.id)}${t.group === 'Major ions' ? '<small>the water</small>' : ''}</th><td>${signed(t.dlogS)}</td><td>${percent(t.fZ / 100)}</td><td class="bar">${bar(t.fZ / 100, c.constants)}</td></tr>`).join('')}</tbody></table>` : '<p class="sf-muted">None of its constants has an uncertainty.</p>') : '<p class="sf-muted">The constants are those of one realisation. Take the nominal ones to see what each contributes.</p>'}</div>
      </div>`;
  }

  /* ---------------------------------------------------------------------
     The tab
     --------------------------------------------------------------------- */
  /** All that is calculated of the water shown: {it, got, report, spread, other}, or {why}. */
  function calculate() {
    const it = current();
    if (!it) return { why: ui.planError() ? `The data have a mistake: ${ui.planError()}. Put it right on the Data tab.` : 'There is no water to look at. Open or paste a groundwater table, or choose a built-in example, on the left.' };
    let got;
    try { got = SFModel.evaluateWater(it.plan, it.water, it.K || it.plan.nominal, true); } catch (e) { return { it, why: `${ui.waterName(it.base, it.place)} cannot be calculated: ${e.message}.` }; }
    return { it, got, report: SFWater.report(it.plan, it.water), spread: it.K ? null : SFModel.analyse(it.plan, it.water), other: against(it) };
  }

  function draw() {
    const { it, got, report, spread, other, why } = calculate();
    const out = ['sfWaterSaid', 'sfWaterTable', 'sfWaterDetail'];
    $('sfWaterForm').hidden = !it;
    if (it) {
      drawForm(it);
      put($('sfWaterRow'), it.place + 1);
      const name = ui.waterName(it.base, it.place);
      $('sfWaterOf').innerHTML = `of ${count(it.of)}${it.base.id ? ` · <b>${esc(name)}</b>` : ''}${it.base.domain ? ` · ${esc(it.base.domain)}` : ''}${it.realisation ? `, as realisation ${count(it.realisation)} drew it` : ''}${it.edited ? ', changed here' : ''}`;
    } else $('sfWaterOf').textContent = '';
    const last = state.water.realisation || state.water.last;
    $('sfWaterKWrap').hidden = !it || !last || !state.result || last > state.result.res.n;
    if (last) {
      $('sfWaterK').innerHTML = `<option value="nominal">as the data have them</option><option value="${last}">of realisation ${count(last)}</option>`;
      $('sfWaterK').value = state.water.realisation ? String(last) : 'nominal';
    }
    $('sfWaterBack').hidden = !it || !it.edited;
    $('sfWaterAdd').hidden = !it || !it.edited || !state.table;
    if (why) {
      out.forEach((id) => { $(id).innerHTML = ''; });
      $('sfWaterSaid').innerHTML = `<p class="sf-none">${SFChem.prose(why)}</p>`;
      return;
    }
    if (!it.plan.elements.some((E) => E.el === state.el)) state.el = it.plan.elements[0].el;
    drawSaid(it, got, report);
    drawTable(it, got, spread, other);
    drawDetail(it, got, spread);
  }
  ui.TABS.water = { draw };

  /** Before another water is shown: a field that somebody is in gives up what is typed in it, and has the new number like the rest. */
  function leaveForm() {
    const field = document.activeElement;
    if (field && $('sfWaterForm').contains(field)) field.blur();
  }
  function goTo(n) {
    leaveForm();
    state.water = { row: n, edits: {}, realisation: 0, last: 0 };
    ui.saveState();
  }
  /** The n-th of the waters drawn from, shown here. */
  function lookAt(n) { goTo(n); ui.showTab('water'); }
  /** A realisation of the run, counted from 0: its water and its constants. */
  function lookAtRealisation(i) {
    const R = state.result;
    if (!R || !(i >= 0 && i < R.res.n)) return;
    leaveForm();
    state.water = { row: R.res.waterIndex[i] + 1, edits: {}, realisation: i + 1, last: i + 1 };
    ui.saveState();
    ui.showTab('water');
  }

  registerActions({
    'sf:waterPicked': (ev, el) => {
      const it = current();
      const x = numberIn(el, { whole: true, least: 1, most: it ? it.of : Math.max(1, ui.waters().length) });
      if (x === undefined) return;
      goTo(x);
      ui.draw();
    },
    'sf:waterStep': (ev, el) => {
      const it = current();
      const n = ui.waters().length;
      if (!it || !n) return;
      goTo((it.place + Number(el.dataset.by) + n) % n + 1);
      ui.draw();
    },
    'sf:waterConstants': (ev, el) => {
      state.water.last = state.water.realisation || state.water.last;
      state.water.realisation = el.value === 'nominal' ? 0 : Number(el.value);
      ui.draw();
    },
    'sf:waterField': (ev, el) => {
      const { k } = el.dataset;
      const it = current();
      if (!it) return;
      const x = numberIn(el, { ...(RULES[k] || { above: 0, most: 20 }), empty: NaN });
      if (x === undefined) return;
      if (Number.isNaN(x) || x === it.base[k]) delete state.water.edits[k]; else state.water.edits[k] = x;
      ui.saveState();
      ui.draw();
    },
    'sf:waterStrength': () => {
      const { it, report } = calculate();
      if (!it || !report || !Number.isFinite(report.I)) return;
      state.water.edits.I = Number(report.I.toPrecision(6));
      ui.saveState();
      ui.draw();
    },
    'sf:waterBack': () => { state.water.edits = {}; ui.saveState(); ui.draw(); $('sfWaterRow').focus({ preventScroll: true }); },
    'sf:waterElement': (ev, el) => {
      state.el = el.dataset.el;
      ui.saveState();
      ui.drawNow();
      // Where the window is too narrow to have it beside the table it stands under it, out of sight: it is what was asked for.
      const detail = $('sfWaterDetail');
      if (detail.getBoundingClientRect().top > Math.min(window.innerHeight, $('pane-water').getBoundingClientRect().bottom) - 90) detail.scrollIntoView({ block: 'start' });
    },
    'sf:waterAdd': () => {
      const it = current();
      if (!it || !it.edited || !state.table) return;
      const { at, row, Mg, ...water } = it.water;
      // Its magnesium is in the calcium by now, unless it is not added there.
      if (Mg > 0 && !(it.realisation ? state.result.addMg : state.addMg)) water.Mg = Mg;
      const named = `${ui.waterName(it.base, it.place)}, changed`;
      const waters = state.table.waters;
      let id = named;
      for (let k = 2; waters.some((w) => w.id === id); k++) id = `${named} ${k}`;
      ui.addWater({ ...water, id });
    },
  });

  /* ---------------------------------------------------------------------
     Files
     --------------------------------------------------------------------- */
  function parts() {
    const all = calculate();
    if (all.why) throw new Error('there is no water that can be calculated');
    return all;
  }
  function rowsOf({ it, got, spread, other }) {
    const up = ui.shift();
    return [['Element', `S (${ui.unitText()})`, `log10 S (${ui.unitText()})`, ...(spread ? ['2 sigma of log10 S'] : []), ...(other ? [`log units higher ${other.said}`] : []), 'Controlling solid', 'The next solid', 'log units above'],
      ...it.plan.elements.map((E, e) => {
        const r = got.elements[e], next = nextSolid(E, r), log = Math.log10(r.S);
        return [E.el, r.S * ui.scale(), log + up, ...(spread ? [2 * spread.elements[e].sigma] : []), ...(other ? [log - Math.log10(other.got.elements[e].S)] : []), E.solids[r.control].id, next ? E.solids[next.k].id : '', next ? next.over : null];
      })];
  }
  function sheets(all) {
    const { it, got, report, spread } = all;
    const keys = fieldsOf(it.plan);
    return [
      { name: 'Water', widths: [34, 20, 12], rows: [['Quantity', 'Value', 'Unit'], ['Water', ui.waterName(it.base, it.place), ''], ...(it.realisation ? [['Realisation', it.realisation, '']] : []), ...keys.map((k) => [`${ui.WORDS[k][1]}${k in state.water.edits ? ', changed' : ''}`, it.water[k] ?? null, ui.WORDS[k][2]]), ...factsOf(it, got, report).map(([, , name, x, unit]) => [name, x, unit])] },
      { name: 'Solubilities', widths: [10, 16, 16, 18, 26, 26], freezeColumns: 1, rows: rowsOf(all) },
      { name: 'Solids', widths: [10, 28, 18, 10], rows: [['Element', 'Solid', 'log10 S (mol/kg)', 'Used'], ...it.plan.elements.flatMap((E, e) => E.solids.map((s, k) => [E.el, s.id, Math.log10(got.elements[e].solids[k]), s.use ? 'yes' : 'no']))] },
      { name: 'Species', widths: [10, 28, 18, 12], rows: [['Element', 'Species', 'Concentration (mol/kg)', 'Share'], ...it.plan.elements.flatMap((E, e) => got.elements[e].speciation.map((s) => [E.el, s.id, s.conc, s.frac]))] },
      ...(spread ? [{ name: 'Uncertainty', widths: [10, 28, 14, 22, 18], rows: [['Element', 'Constant', 'Group', 'd log S / d log K', 'Share of the variance'], ...spread.elements.flatMap((r) => r.terms.map((t) => [r.el, t.id, t.group, t.dlogS, t.fZ / 100]))] }] : []),
    ];
  }
  ui.atStart(() => ui.exports('water', [
    { label: 'CSV', hint: 'the solubilities', run: () => ui.saveCsv('simplefunctions_water.csv', rowsOf(parts())) },
    { label: 'Excel', hint: 'the water, solids, species, uncertainty', run: () => ui.saveExcel('simplefunctions_water.xlsx', sheets(parts())) },
    { label: 'Copy for a spreadsheet', hint: 'the solubilities', run: () => ui.copyRows(rowsOf(parts())) },
  ]));
  Object.assign(ui, { currentWater: current, lookAt, lookAtRealisation });
}(window.SFUI));
