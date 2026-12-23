/*
  dose_coefficients.html: the Model tab.

  The model of each chain member as the calculation has it: where it comes
  from, its drawing (diagram.js, laid out as the ICRP's figure of it where
  there is one: figures.js) beside the body it stands for (body.js), its
  transfer coefficients at every age, and how the intake enters. What the
  drawing's boxes show is ui-view.js. For external exposure the model is
  the report's dose per photon and per electron: a chart.
*/
import { $, h, rowHead, refill, part, sci, percent, supText, ageLabel, ageWords, geometryLabel, PER_TEXT } from './ui-base.js';
import { shownSystem, paneHead, aboutShown } from './ui-settings.js';
import { saveDrawing } from './ui-figure.js';
import { byFinger, onTap } from './ui-touch.js';
import { regionName, regionCoded } from './region-names.js';
import { plotTheme, layout, logRange, asImage, fit, readByTap } from './ui-charts.js';
import { VIEW, fillable, viewShown, renderView } from './ui-view.js';
import { AGES, AGE_LABEL } from './tissues.js';
import { lerp } from './interp.js';
import { chooseFigure, drawModel, fmtRate, laneOf, transferKey } from './diagram.js';
import { figureFor, similarFigures } from './figures.js';
import { drawBody, partsOf, PARTS } from './body.js';
import { GEOMETRY } from './external.js';

/* A transfer coefficient at an age: between the model's ages as the calculation takes it; one that does not change with age is given once. */
const rateAt = (ages, rates, age) => (ages?.length === rates.length ? lerp(ages, rates, age) : rates[rates.length - 1]);
/* How activity comes into the drawn model (worker.js entriesOf), in words:
   the name of the arrow that brings it in from outside the drawing, as the
   ICRP's figures name them (none for absorption from the gut's contents,
   whose arrow the drawing has), the sentence above the drawing, the box's
   tooltip and the arrow's. */
const INTAKE_WORDS = { inhalation: ['Inhaled', 'The inhaled gas'], ingestion: ['Ingested', 'The ingested activity'], injection: ['Injected', 'The injected activity'] };
const ENTRY_WAYS = ['intake', 'ingested', 'airways', 'cleared', 'swallowed', 'gut'];
function entryWords(how, routeName) {
  const [name, what] = INTAKE_WORDS[routeName] || ['Taken in', 'The intake'];
  const mouth = ' through the mouth and the oesophagus';
  return {
    intake: { arrow: name, says: `${what} enters`, box: `where ${what.toLowerCase()} enters`, tip: 'the intake' },
    ingested: { arrow: 'Ingested', says: 'The ingested activity reaches', via: mouth, box: `where the ingested activity arrives,${mouth}`, tip: `the intake,${mouth}` },
    airways: { arrow: 'Respiratory tract', says: 'Activity absorbed from the airways enters', box: 'where activity absorbed from the airways enters', tip: 'activity absorbed from the airways' },
    cleared: { arrow: 'Respiratory tract', says: 'Activity cleared from the airways reaches', box: 'where activity cleared from the airways arrives', tip: 'activity cleared from the airways and swallowed' },
    swallowed: { arrow: 'Swallowed', says: 'Swallowed activity reaches', via: mouth, box: 'where swallowed activity arrives', tip: mouth.trim() },
    gut: { arrow: null, says: 'Activity absorbed from the gut enters', box: 'where activity absorbed from the gut enters' },
  }[how];
}
function entrySentences(entries, routeName) {
  return ENTRY_WAYS.map((how) => {
    const names = entries.filter((e) => e.how.includes(how)).map((e) => `“${e.name}”`);
    if (!names.length) return '';
    const w = entryWords(how, routeName);
    return `${w.says} ${names.join(' and ')}${w.via || ''}. `;
  }).join('');
}
/* For drawModel: each box's tooltip and its arrows in. */
const entriesDrawn = (entries, routeName) => entries.map((e) => {
  const ws = e.how.map((x) => entryWords(x, routeName));
  return { name: e.name, tip: ws.map((w) => w.box).join('; '), arrows: ws.filter((w) => w.arrow).map((w) => ({ label: w.arrow, tip: `${w.arrow} → ${e.name}: ${w.tip}` })) };
});
/* Where the drawing's layout comes from, in a sentence. */
function layoutSentence(model, figure) {
  if (!figure) return 'No figure of the ICRP draws this model, so its boxes are laid out as their figures are, each where the arrows cross the fewest other boxes. ';
  const own = model.modelId && figure.models.includes(model.modelId);
  const element = model.el && figure.models.some((id) => id.startsWith(`${model.el}/`));
  const whose = own ? '' : element ? ` (the figure of ${model.element}’s own model)` : ' (the figure of a model with nearly the same compartments)';
  return `The boxes stand as in ${figure.figure}${whose}; what it does not show is beside it and below. `;
}
function renderModel() {
  const r = shownSystem();
  $('dcModelEmpty').hidden = !!r;
  $('dcModel').hidden = !r;
  if (!r) return;
  paneHead('dcModelHead', r);
  const ext = !!r.first?.external;
  for (const id of ['dcModelMember', 'dcModelShow']) $(id).closest('label').hidden = ext;
  $('dcModelAge').closest('label').firstChild.textContent = ext ? 'Age ' : 'Age at intake ';
  $('dcModelDrawing').hidden = ext;
  $('dcModelDose').hidden ||= ext;
  $('dcModelFrom').hidden ||= ext;
  $('dcBuckets').hidden ||= ext;
  $('dcTransfers').closest('.dc-table-wrap').hidden = ext;
  $('dcTransfers').closest('.dc-table-wrap').previousElementSibling.hidden = ext;
  if (ext) { renderModelExternal(r); return; }
  const first = r.first;
  const msel = $('dcModelMember');
  refill(msel, first.models.map((m, k) => h('option', { value: k }, `${m.member}${k === 0 ? ' (parent)' : ''}`)), '0');
  const model = first.models[Number(msel.value)];
  // What the drawing shows: the model, or after a calculation its boxes filled.
  const shown = viewShown(r, model);
  const ssel = $('dcModelShow');
  for (const o of ssel.options) {
    o.dataset.text ??= o.textContent;
    o.disabled = o.value !== 'model' && shown === 'model' && !(fillable(r) && model.compartments.length);
    o.textContent = o.disabled && !fillable(r) ? `${o.dataset.text} (after Calculate)` : o.dataset.text;
  }
  ssel.value = shown;
  $('dcModelDose').value = VIEW.dose;
  $('dcModelFrom').value = VIEW.from;
  $('dcModelDose').hidden = shown !== 'dose';
  $('dcModelFrom').hidden = shown !== 'dose' || first.models.length < 2;
  // The age of the rates on the arrows, and the age at intake of what fills
  // the boxes: then one of the ages the calculation has.
  const asel = $('dcModelAge');
  const done = shown === 'model' ? AGES : r.run.ages;
  const near = (a) => done.reduce((b, x) => (Math.abs(AGES.indexOf(x) - AGES.indexOf(a)) < Math.abs(AGES.indexOf(b) - AGES.indexOf(a)) ? x : b), done[done.length - 1]);
  const chosen = near(VIEW.age ?? 7300); // the age last chosen, or adults
  asel.replaceChildren(...AGES.map((a) => h('option', { value: a, disabled: !done.includes(a) }, `${AGE_LABEL[a]}${done.includes(a) ? '' : ' (not calculated)'}`)));
  asel.value = String(chosen);
  const age = chosen === 7300 ? (first.spec.adultAge || 7300) : chosen;
  const text = [];
  if (model.label) {
    const where = [model.table && !model.label.includes(model.table) ? model.table : null, model.source || null, model.file ? `DCAL file ${model.file}` : null].filter(Boolean).join(', ');
    text.push(h('p', {}, h('b', {}, model.label), where ? ` (${where})` : ''));
  }
  const kinds = {
    parent: 'The parent’s own systemic model.', independent: 'Independent kinetics: this progeny follows its own element’s model after it is produced in the body or absorbed to blood.',
    mirror: `Shared kinetics: it moves with ${model.of || 'the member it comes from'}, whose model this is.`, gas: 'A noble gas produced in the body.',
    shared: 'Shared kinetics: the parent’s model.', 'own model': 'Its own model, as DCAL’s batch files assign it for this chain.',
    spec: 'Independent kinetics, with the model that the parent element’s section of the OIR series (Publications 134, 137, 141, 151) gives this element as a progeny: where it is formed in a compartment this model has, it is in that compartment; elsewhere it moves to its blood at the rates that section gives.',
    decay: 'It decays where it is formed (OIR series).',
  };
  if (kinds[model.kind]) text.push(h('p', {}, kinds[model.kind]));
  // The systemic model, and after it the alimentary tract and the bladder (dashed).
  const onward = model.onward || [];
  const transfers = [
    ...model.transfers.map(([a, b, rates]) => ({ from: a, to: b, rate: rateAt(model.ages, rates, age) })),
    ...onward.map((t) => ({ from: t.from, to: t.to, rate: rateAt(model.ages, t.rates, age), model: t.model })),
  ].filter((t) => t.rate > 0);
  const known = new Set(model.compartments.map((c) => c.name));
  const added = [];
  const add = (name, region) => { if (!known.has(name) && laneOf(region, name) !== 'sink') { known.add(name); added.push({ name, region }); } };
  for (const t of onward) { add(t.from, t.fromRegion); add(t.to, t.toRegion); }
  for (const c of model.tract || []) add(c.name, c.region);
  const comps = [...model.compartments, ...added].filter((c) => laneOf(c.region, c.name) !== 'sink' || transfers.some((t) => t.to === c.name));
  // Every pair a transfer joins at any age: the boxes stay put when the age changes.
  const links = [...model.transfers.map(([a, b]) => [a, b]), ...onward.map((t) => [t.from, t.to])];
  // The ICRP's figure of the model; else of a model like it, where its arrows cross no more boxes than in one made for it.
  const figure = figureFor(model) || (comps.length
    ? chooseFigure({ compartments: comps, transfers: links.map(([from, to]) => ({ from, to })), links }, similarFigures(model)) : null);
  const routeName = r.spec.route, entries = model.entries || [];
  if (model.compartments.length) text.push(h('p', {}, `${entrySentences(entries, routeName)}${layoutSentence(model, figure)}Point at an arrow, or tap it, for its transfer coefficient at ${ageWords(chosen)}.`));
  if (model.onward?.length) text.push(h('p', {}, 'Dashed arrows: what the alimentary tract and urinary bladder models, which the calculation adds around every systemic model, do with the activity that reaches the gut or the bladder — swallowed, cleared from the airways or sent there by this model: down the tract to faeces, back to blood by absorption, out in urine.'));
  $('dcModelText').replaceChildren(...text);
  const diagram = $('dcDiagram'), body = $('dcBody');
  if (model.compartments.length) {
    // The part of the body each compartment stands for, numbered from head to feet.
    const partsBy = new Map(comps.map((c) => [c.name, partsOf(c.region)]));
    const usedIds = new Set([...partsBy.values()].flat());
    const used = new Map(PARTS.filter((p) => usedIds.has(p.id)).map((p, k) => [p.id, k + 1]));
    const namesOf = (id) => comps.filter((c) => partsBy.get(c.name).includes(id)).map((c) => c.name);
    const labelOf = (id) => PARTS.find((p) => p.id === id).label + (namesOf(id).length ? `: ${namesOf(id).join(', ')}` : '');
    diagram.replaceChildren(drawModel({
      compartments: comps.map((c) => ({ ...c, parts: partsBy.get(c.name), badge: partsBy.get(c.name).map((id) => used.get(id)).join(',') || null })),
      transfers, entries: entriesDrawn(entries, routeName), figure, links,
    }));
    diagram.hidden = false;
    body.replaceChildren(
      drawBody(used, labelOf),
      h('figcaption', {},
        h('ol', { class: 'dc-body-key' }, [...used].map(([id, n]) => h('li', { 'data-part': id, tabindex: 0 },
          h('span', { class: 'num' }, String(n)),
          h('span', {}, PARTS.find((p) => p.id === id).label, h('span', { class: 'names' }, ` · ${namesOf(id).join(', ')}`))))),
        h('p', { class: 'dc-note' }, 'Schematic, not to scale. Point at a box, an organ or a line, or tap it, to see the others it goes with; at a box of the model to see the transfers into it (blue) and out of it (red).')));
    body.hidden = used.size === 0;
  } else { diagram.replaceChildren(); diagram.hidden = true; body.replaceChildren(); body.hidden = true; }
  // The transfer table, all ages.
  const tt = $('dcTransfers');
  const agesHead = (model.ages || []).map((a) => h('th', {}, AGE_LABEL[a] || `${a} d`));
  const onwardRows = (model.onward || []).length ? [
    h('tr', { class: 'group' }, h('td', { colspan: 2 + Math.max(1, agesHead.length) }, h('span', {}, 'Around the systemic model: the alimentary tract and the urinary bladder, as the calculation adds them'))),
    ...model.onward.map((t) => h('tr', { class: 'tract', 'data-t': transferKey(t.from, t.to) }, rowHead({}, t.from), rowHead({ class: 'text' }, t.to), t.rates.map((x) => h('td', {}, fmtRate(x))))),
  ] : [];
  tt.replaceChildren(
    h('thead', {}, h('tr', {}, h('th', {}, 'From'), h('th', { class: 'text' }, 'To'), agesHead)),
    h('tbody', {}, model.transfers.map(([a, b, rates]) => h('tr', { 'data-t': transferKey(a, b) }, rowHead({}, a), rowHead({ class: 'text' }, b), rates.map((x) => h('td', {}, fmtRate(x))))), onwardRows));
  renderIntakeModel(r, first);
  renderView();
}

/* External exposure: the report's model is its dose per photon emitted at
   each energy (Monte Carlo in its phantoms) and per electron (to the skin):
   drawn for the age chosen, with the nuclide's photon lines that give the
   most after a calculation. */
function renderModelExternal(r) {
  const first = r.first, sixty = r.system === '60';
  const asel = $('dcModelAge');
  const have = first.mono.map((m) => m.age);
  const chosen = have.includes(VIEW.age) ? VIEW.age : have[have.length - 1];
  asel.replaceChildren(...have.map((a) => h('option', { value: a }, ageLabel(a, true))));
  asel.value = String(chosen);
  const mono = first.mono.find((m) => m.age === chosen);
  const per = GEOMETRY[r.spec.geometry]?.per || 'm3';
  const p = (...kids) => h('p', {}, ...kids.flatMap(supText));
  $('dcModelText').replaceChildren(
    p(h('b', {}, sixty ? 'Federal Guidance Report 12 (Eckerman and Ryman 1993)' : 'Federal Guidance Report 15 (Bellamy et al., revised 2025)'), ` · ${geometryLabel(r)}`),
    p(sixty
      ? 'Photons of 12 energies from 10 keV to 5 MeV, transported through the environment (discrete ordinates) and the Cristy–Eckerman adult hermaphrodite phantom (Monte Carlo, ALGAMP), give each organ’s dose rate per photon emitted.'
      : 'Photons of 13 energies from 10 keV to 5 MeV, transported by Monte Carlo (MCNP6) through the environment and the stylised phantoms of Han et al. (newborn, 1, 5, 10 and 15 years, adult), give each of 29 tissues’ dose rate per photon emitted; the reference adult takes the adult phantom for the male and the 15-year-old’s for the female.'),
    p('A nuclide’s coefficient adds up its photon lines of 10 keV or more, each at its yield, interpolated between those energies (a monotone cubic of the logarithms); the bremsstrahlung of its beta particles slowing down in the medium, folded with the same coefficients; and the dose its electrons give the skin, 70 µm deep, from the DOSFACTER calculations of FGR 12 (the lower curve). Electrons reach no other tissue.'),
  );
  // The chart: e and the skin's dose rate per photon, and the skin's per electron.
  const diagram = $('dcDiagram');
  $('dcBody').hidden = true;
  diagram.hidden = false;
  diagram.replaceChildren(h('div', { class: 'plot', id: 'dcPlotMono' }));
  const t = plotTheme();
  const x = mono.points.map((q) => q.E);
  const traces = [
    { x, y: mono.points.map((q) => q.e), name: 'e per photon', mode: 'lines+markers', line: { width: 3 } },
    { x, y: mono.points.map((q) => q.skin), name: 'skin per photon', mode: 'lines+markers' },
    { x: first.electronSkin.E, y: first.electronSkin.h, name: 'skin per electron', mode: 'lines', line: { dash: 'dot' } },
  ];
  const lines = r.run?.out.find((o) => o.age === chosen)?.lines || [];
  if (lines.length) traces.push({ x: lines.map((l) => l[0]), y: lines.map((l) => l[2] / l[1]), name: `${r.entry.name} photon lines`, mode: 'markers', marker: { size: 9, symbol: 'diamond' } });
  if (typeof Plotly !== 'undefined') {
    const title = `Dose rate per particle emitted, ${ageLabel(chosen, true).toLowerCase()}`, lay = layout(title, `Sv s<sup>−1</sup> per Bq m<sup>${per === 'm2' ? '−2' : '−3'}</sup>, per particle`, 'Energy (MeV)');
    lay.yaxis.range = logRange(traces, 8);
    Object.assign(lay, { hovermode: 'closest', hoverdistance: 20 });
    const el = $('dcPlotMono');
    Plotly.react(el, traces, fit(lay, traces, el), { responsive: true, displaylogo: false });
    asImage(el, title);
    readByTap(el);
  }
  // After a calculation: the lines that give the most of e.
  const box = $('dcIntakeModel');
  if (!lines.length) { box.replaceChildren(r.run ? h('p', { class: 'dc-muted' }, `${r.entry.name} emits no photons of 10 keV or more: its dose rate is its electrons’ and their bremsstrahlung.`) : h('p', { class: 'dc-muted' }, 'Calculate, and the photon lines that give the most appear here.')); return; }
  const o = r.run.out.find((x2) => x2.age === chosen);
  box.replaceChildren(
    h('h3', { class: 'dc-h3' }, `The photon lines of ${r.entry.name} that give the most of e`, h('span', { class: 'dc-unit' }, `${ageLabel(chosen, true).toLowerCase()}, the nuclide alone`)),
    h('div', { class: 'dc-table-wrap' }, h('table', { class: 'dc-table', 'aria-label': `The photon lines of ${r.entry.name} that give the most of e` },
      h('thead', {}, h('tr', {}, h('th', {}, 'Energy, keV'), h('th', {}, 'Yield per decay'), h('th', {}, ...supText(`e, Sv s⁻¹ ${PER_TEXT[per]}`)), h('th', {}, 'Share of e'))),
      h('tbody', {}, lines.map(([E, y, e]) => h('tr', {}, rowHead({}, (1000 * E).toFixed(E < 0.1 ? 2 : 1)), h('td', {}, sci(y, 3)), h('td', {}, sci(e, 3)), h('td', {}, percent(100 * e / o.E))))))),
  );
}

/* Pointing at a box of the model, a part of the body or a line of the key
   lights the others that stand for the same organ or tissue. A finger's tap
   does too, and here and below what it lit stays lit until the next: the
   table is under the drawing, and the page is moved to see it. */
export function linkParts(box) {
  const light = (ids) => {
    box.classList.toggle('dc-lit', !!ids);
    for (const e of box.querySelectorAll('[data-part]')) {
      e.classList.toggle('lit', !!ids && e.getAttribute('data-part').split(' ').some((x) => ids.includes(x)));
    }
  };
  const at = (e) => { const t = e.closest?.('[data-part]'); light(t ? t.getAttribute('data-part').split(' ') : null); };
  box.addEventListener('pointerover', (ev) => { if (!byFinger(ev)) at(ev.target); });
  box.addEventListener('focusin', (ev) => at(ev.target));
  box.addEventListener('pointerleave', (ev) => { if (!byFinger(ev)) light(null); });
  onTap(at);
  box.addEventListener('focusout', () => light(null));
}

/* Pointing at an arrow of the model or a row of the transfer table lights
   the other, and the two boxes the transfer joins. Pointing at a box lights
   every transfer into it (blue) and out of it (red), arrows and rows, and
   the boxes at their other ends. */
export function linkTransfers(box) {
  const clear = () => {
    box.classList.remove('dc-tlit', 'dc-nlit');
    for (const e of box.querySelectorAll('.tlit, .tin, .tout, .tend, .nend, .nsel')) e.classList.remove('tlit', 'tin', 'tout', 'tend', 'nend', 'nsel');
  };
  const nodes = () => box.querySelectorAll('.dc-diagram .node[data-names]');
  const namesOf = (n) => n.getAttribute('data-names').split('|');
  const lightTransfer = (key) => {
    box.classList.add('dc-tlit');
    const [a, b] = key.split('\u2192');
    for (const e of box.querySelectorAll('[data-t]')) e.classList.toggle('tlit', e.getAttribute('data-t') === key);
    for (const n of nodes()) n.classList.toggle('tend', namesOf(n).includes(a) || namesOf(n).includes(b));
  };
  const lightNode = (node) => {
    const mine = new Set(namesOf(node));
    const ends = new Set();
    box.classList.add('dc-nlit');
    node.classList.add('nsel');
    for (const e of box.querySelectorAll('[data-t]')) {
      const [a, b] = e.getAttribute('data-t').split('\u2192');
      const into = mine.has(b) && !mine.has(a), out = mine.has(a) && !mine.has(b);
      e.classList.toggle('tin', into);
      e.classList.toggle('tout', out);
      if (into) ends.add(a);
      if (out) ends.add(b);
    }
    for (const n of nodes()) if (n !== node && namesOf(n).some((x) => ends.has(x))) n.classList.add('nend');
  };
  const at = (e) => {
    const t = e.closest?.('[data-t], .dc-diagram .node[data-names]');
    clear();
    if (t?.hasAttribute('data-t')) lightTransfer(t.getAttribute('data-t'));
    else if (t) lightNode(t);
  };
  box.addEventListener('pointerover', (ev) => { if (!byFinger(ev)) at(ev.target); });
  box.addEventListener('pointerleave', (ev) => { if (!byFinger(ev)) clear(); });
  onTap(at);
}

function kvTable(name, rows) {
  return h('table', { class: 'dc-kv', 'aria-label': name }, h('tbody', {}, rows.filter(Boolean).map(([k, v, num]) => h('tr', {}, rowHead({}, k), h('td', { class: num ? 'num' : '' }, ...supText(v))))));
}
function renderIntakeModel(r, first) {
  const box = $('dcIntakeModel');
  const it = first.intake || {};
  const title = r.system === '103' ? { inhalation: 'Respiratory tract', ingestion: 'Alimentary tract', injection: 'Direct uptake to blood' }[r.spec.route]
    : r.spec.route === 'inhalation' ? 'Respiratory and gastrointestinal tracts' : 'Gastrointestinal tract';
  const parts = [h('h3', { class: 'dc-h3' }, title)];
  if (r.system === '103') {
    const f = it.form || {};
    if (r.spec.route === 'injection') {
      parts.push(kvTable(title, [['Intake', 'All of it enters blood at once: the systemic model’s entry compartment (where absorption from the respiratory tract enters, for polonium Plasma 2)']]));
    } else if (r.spec.route === 'inhalation') {
      const a = it.absorb;
      const rows = [['Form', f.label]];
      if (a) {
        if (a.sp != null) rows.push(['Dissolution (Fig. 2.5b)', `sp ${a.sp} d⁻¹, spt ${a.spt} d⁻¹, st ${a.st} d⁻¹`, true]);
        else rows.push(['Dissolution (Fig. 2.5a)', `fr ${a.fr}, sr ${a.sr} d⁻¹${a.ss != null ? `, ss ${a.ss} d⁻¹` : ''}`, true]);
        rows.push(['Bound state', a.fb ? `fb ${a.fb}, sb ${a.sb} d⁻¹, in ${(a.boundIn || ['AI']).join(', ')}` : 'none', !!a.fb]);
      } else rows.push(['Absorption', 'Type V: absorbed at once', false]);
      if (it.deposition) {
        const dpos = it.deposition;
        const tot = ['ET1', 'ET2', 'BB', 'bb', 'AI'].reduce((s, k) => s + (dpos[k] || 0), 0);
        rows.push(['Deposition', ['ET1', 'ET2', 'BB', 'bb', 'AI'].map((k) => `${k} ${(100 * (dpos[k] || 0)).toFixed(2)} %`).join(', ') + `; total ${(100 * tot).toFixed(1)} % (at the age of the first intake)`, true]);
      }
      parts.push(kvTable(title, rows));
      parts.push(h('p', { class: 'dc-model-text' }, ...supText('Particle transport (Publication 130, the same at every age): ET1 → environment 0.6, ET1 → ET2 1.5, ET2 → oesophagus 100, BB → ET2 10, bb → BB 0.2, ALV → bb 0.002, ALV → INT 0.001, INT → LN(TH) 0.00003, and from the sequestered compartments to the lymph nodes 0.001 d⁻¹; 0.2 % of the deposit in ET2, BB and bb is sequestered.')));
    } else parts.push(kvTable(title, [['Form', f.label]]));
    const fa = it.fA || {};
    const ageHead = AGES.map((a) => h('th', {}, AGE_LABEL[a]));
    parts.push(h('div', { class: 'dc-table-wrap' }, h('table', { class: 'dc-table', 'aria-label': 'Absorption from the alimentary tract' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Absorption from the alimentary tract'), ageHead)),
      h('tbody', {},
        fa.intake ? h('tr', {}, rowHead({}, r.spec.route === 'inhalation' ? 'fA of material cleared from the lungs' : 'fA of the intake'), fa.intake.map((x) => h('td', {}, fmtRate(x)))) : null,
        fa.secretions ? h('tr', {}, rowHead({}, 'fA of secreted activity (highest reference value)'), fa.secretions.map((x) => h('td', {}, fmtRate(x)))) : null))));
    parts.push(h('p', { class: 'dc-model-text' }, ...supText('Human Alimentary Tract Model (Publication 100), transit rates of Publication 158 Table 2.10; absorption from the small intestine to blood at fA/(1 − fA) times the small intestine’s emptying rate; urinary bladder emptied at 40, 32 and 12 d⁻¹ at 3 months, 1 year and from 5 years.')));
  } else {
    const rows = [['Progeny kinetics', it.kinetics === 'I' ? 'independent (element-specific models)' : 'shared with the parent']];
    if (it.lung) rows.push(['Respiratory tract model', `${it.lung.name}: ${it.lung.title || ''}`]);
    if (it.deposition) rows.push(['Initial deposition', Object.entries(it.deposition).map(([k, v]) => `${k} ${(100 * v).toFixed(2)} %`).join(', '), true]);
    if (it.f1) rows.push(['f1', `${it.f1.values.map((v, k) => `${AGE_LABEL[it.f1.ages[k]] || it.f1.ages[k] + ' d'} ${fmtRate(v)}`).join(', ')} (${it.f1.file})`, true]);
    parts.push(kvTable(title, rows));
    parts.push(h('p', { class: 'dc-model-text' }, ...supText('ICRP 30 gastrointestinal tract: stomach → small intestine 24, small intestine → upper large intestine 6, → lower large intestine 1.8, → faeces 1 d⁻¹; absorption from the small intestine at f1/(1 − f1) × 6 d⁻¹ (f1 capped at 0.99). Urinary bladder emptied at 40, 32 and 12 d⁻¹ at 3 months, 1 year and from 5 years (Publication 67).')));
  }
  box.replaceChildren(...parts);
}

/* ---- the model as tables, and its drawing, to save ------------------------------------ */
/* What the model is called in a file's name. */
const fileOf = (r) => `model-${r.entry.name}-${r.first?.external ? `external-${r.spec.geometry}` : r.spec.route}-${r.system}`;
/* The tables under the drawing that say how the intake enters: their rows as the page has them, numbers as numbers. */
function intakeRows() {
  const cell = (c) => { const t = c.textContent.trim(); return /^[\d.]+(E[+-]?\d+)?$/i.test(t) ? Number(t) : t; };
  return [...$('dcIntakeModel').querySelectorAll('table')].flatMap((t) => [...t.rows].map((r) => [...r.cells].map(cell)));
}
/** Every member's transfer coefficients at the six ages, its compartments and their source regions, and how the intake enters; for external exposure the report's dose per photon and per electron. */
function modelTables() {
  const r = shownSystem();
  if (!r) return null;
  const first = r.first, about = aboutShown(r);
  if (first.external) {
    const per = GEOMETRY[r.spec.geometry]?.per || 'm3', unit = `Sv/s per Bq/${per}, per particle`, ages = first.mono.map((m) => ageLabel(m.age, true));
    const lines = (r.run?.out || []).flatMap((o) => (o.lines || []).map(([E, y, e]) => [ageLabel(o.age, true), 1000 * E, y, e, 100 * e / o.E]));
    return {
      file: fileOf(r), about,
      sheets: [
        { name: 'Per photon', head: ['Energy (MeV)', ...ages.map((a) => `e, ${a} (${unit})`), ...ages.map((a) => `Skin, ${a} (${unit})`)], widths: [14, 24],
          rows: first.mono[0].points.map((q, i) => [q.E, ...first.mono.map((m) => m.points[i].e), ...first.mono.map((m) => m.points[i].skin)]) },
        { name: 'Skin per electron', head: ['Energy (MeV)', `Skin (${unit})`], rows: first.electronSkin.E.map((E, i) => [E, first.electronSkin.h[i]]), widths: [14, 34] },
        ...(lines.length ? [{ name: 'Photon lines', head: ['Age', 'Energy (keV)', 'Yield per decay', `e (Sv/s per Bq/${per})`, '% of e'], rows: lines, widths: [12, 16], freeze: 2 }] : []),
      ],
    };
  }
  const adult = first.spec.adultAge || 7300, at = (m, rates) => AGES.map((a) => rateAt(m.ages, rates, a === 7300 ? adult : a));
  const rows = [], comps = [];
  for (const m of first.models) {
    for (const [from, to, rates] of m.transfers) rows.push([m.member, from, to, 'systemic model', ...at(m, rates)]);
    for (const t of m.onward || []) rows.push([m.member, t.from, t.to, 'alimentary tract and bladder', ...at(m, t.rates)]);
    for (const c of [...m.compartments, ...(m.tract || [])]) comps.push([m.member, c.name, c.region ?? '', c.region && regionCoded(c.region) ? regionName(c.region) : c.region ?? '']);
  }
  const intake = intakeRows(), wide = Math.max(1, ...intake.map((x) => x.length));
  return {
    file: fileOf(r),
    sheets: [
      { name: 'Transfer coefficients', head: ['Member', 'From', 'To', 'Part', ...AGES.map((a) => `${AGE_LABEL[a]} (per day)`)], rows, widths: [10, 24, 24, 27, 16], freeze: 3 },
      { name: 'Compartments', head: ['Member', 'Compartment', 'Source region', 'In words'], rows: comps, widths: [10, 28, 16, 40], freeze: 2 },
      ...(intake.length ? [{ name: 'Intake', head: ['What', ...Array.from({ length: wide - 1 }, (_, i) => (i ? '' : 'Value'))], rows: intake, widths: [40, 16] }] : []),
    ],
    about: [...about, ['Models', first.models.map((m) => `${m.member}: ${m.label || m.kind}`).join('; ')], ['The adult', `${adult / 365} years at the intake`]],
  };
}
/** The drawing saved as a picture, as it is shown: the member, the age and what fills its boxes. */
export function saveModelDrawing(as, el) {
  const r = shownSystem(), svg = $('dcDiagram').querySelector('svg');
  const member = r?.first?.models?.[Number($('dcModelMember').value)]?.member;
  return saveDrawing(r?.first?.external ? null : svg, r ? `${fileOf(r)}${member && member !== r.entry.name ? `-${member}` : ''}` : 'model', as, el);
}

part({ tab: 'model', draw: renderModel, tables: modelTables });
