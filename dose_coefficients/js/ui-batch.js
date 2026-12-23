/*
  dose_coefficients.html: batch calculations, the Batch tab.

  One system and one route; radionuclides typed, pasted or picked from a list
  (ui-picker.js; in the field an element's symbol stands for all its nuclides
  in the system), each with all its forms for the route or only its default
  one, for inhalation at each aerosol size chosen (a gas or vapour has none),
  at each age at intake chosen, with the tab's own decay data, decay chain
  cut-off and tolerance. Every combination at every age is one request to the
  page's pool of workers (ui-pool.js), at the lowest rank, so that a single
  calculation started meanwhile goes first. The results fill one table as
  they come.

  The workers return the effective dose and every equivalent dose of each
  age, so what the table shows -- the results, the ages as columns or a row
  for each age, the digits -- is set apart, under the progress bar, and
  changing it calculates nothing. Nor does the order of the rows (a heading
  pressed) or which of them are shown (Find in the table), and what is saved
  or copied (ui-save.js) is what is found, in that order. A radionuclide's
  name in the table is a link to its own calculation, with every tab of it.

  External exposure (external.js) has geometries in place of forms, one
  request for all the ages of a nuclide in a geometry, and dose rates per
  unit concentration: of the nuclide alone, and with its progeny in
  equilibrium as well if chosen.

  Everything that comes from data or from the field is put in the page as
  text nodes.
*/
import { $, h, rowHead, state, part, redraw, afterPress, load, save, sci, halfLife, nuclideName, nameKey, ageLabel, count, titleProgress } from './ui-base.js';
import { ask, stopRank, RANK, POOL_SIZE } from './ui-pool.js';
import { decayLabel, decayValid, decayOptions, ensureDecay, archiveChosen } from './ui-decay.js';
import { catalogOf, aerosolOf, AMAD_SIZES, SYSTEM_TEXT, externalMethod, decayText } from './ui-settings.js';
import { openPicker } from './ui-picker.js';
import { calculatedAt } from './ui-save.js';
import { linkOf } from './link.js';
import { AGES, TISSUE_ROWS } from './tissues.js';
import { externalForms } from './external.js';
import { elementOf } from './chain.js';

const MAX_SHOWN = 1000; // rows drawn in the page; the files hold them all
const ROUTES = [['ingestion', 'Ingestion'], ['inhalation', 'Inhalation'], ['injection', 'Injection'], ['external', 'External']];
// The cut-offs and the tolerances to choose from are those of the settings' Calculation section, which the page's markup
// lists. (The settings add a count of nuclides to a cut-off's text, and keep the text itself in data-text.)
const optionsOf = (id) => [...$(id).options].map((o) => [o.value, o.dataset.text ?? o.textContent]);
const cutoffs = () => optionsOf('dcCutoff'), rtols = () => optionsOf('dcRtol');
const QUANTITIES = [
  ['e', 'Effective dose, e'],
  ['weighted', 'Equivalent doses of the tissues weighted in e, and the remainder'],
  ['remainder', 'Equivalent doses of the remainder’s tissues'],
  ['other', 'Other equivalent doses'],
  ['sexes', 'Male and female as well (ICRP 103 system)'],
];
const DOSES = ['weighted', 'remainder', 'other']; // what "male and female as well" applies to
// External exposure: the same doses, without the sexes (the reports' phantoms
// are hermaphrodite), with the progeny in equilibrium, and FGR 12's HE.
const QUANTITIES_EXT = [
  ['e', 'Effective dose rate, e'],
  ['weighted', 'Equivalent dose rates of the tissues weighted in e, and the remainder'],
  ['remainder', 'Equivalent dose rates of the remainder’s tissues'],
  ['other', 'Other equivalent dose rates'],
  ['he', 'HE of ICRP 26, as Federal Guidance Report 12 gives it (ICRP 60 system)'],
  ['progeny', 'With the progeny in equilibrium as well'],
];
const GEOMETRY_KEYS = ['air', 'water', 'surface', 'soil1', 'soil5', 'soil15', 'soilInf'];
const textOf = (list, v) => list.find(([k]) => k === v)?.[1].replace(/ \(.*\)$/, '') || v;

/* The tab's settings, its batch (run: the one being calculated, or the last one) and what its field holds, parsed: made at the start. */
let B = null;
function setupBatch(saved) {
  const has = (list, v) => list.some(([k]) => k === v);
  B = {
    system: saved.system === '60' || saved.system === '103' ? saved.system : state.system,
    decay: typeof saved.decay === 'string' && decayValid(saved.decay) ? saved.decay : state.decay,
    route: has(ROUTES, saved.route) ? saved.route : 'ingestion',
    text: typeof saved.text === 'string' ? saved.text : 'Cs-137, Sr-90, I-131',
    forms: saved.forms === 'default' ? 'default' : 'all',
    sizes: new Set(Array.isArray(saved.sizes) ? saved.sizes.map(String) : ['1']),
    geometries: new Set(Array.isArray(saved.geometries) ? saved.geometries.filter((g) => GEOMETRY_KEYS.includes(g)) : ['air', 'surface', 'soilInf']),
    ages: new Set(Array.isArray(saved.ages) ? saved.ages.map(Number).filter((a) => AGES.includes(a)) : AGES),
    // The settings' own cut-off and tolerance until the tab has had its own.
    cutoff: [saved.cutoff, $('dcCutoff').value, '1e-4'].find((v) => has(cutoffs(), v)),
    rtol: [saved.rtol, $('dcRtol').value, '1e-6'].find((v) => has(rtols(), v)),
    shown: new Set(Array.isArray(saved.shown) ? saved.shown : ['e']),
    layout: saved.layout === 'rows' ? 'rows' : 'ages',
    digits: [2, 3, 4].includes(saved.digits) ? saved.digits : 2,
    run: null,
    built: false,
    parsed: null,
  };
}
const settings = () => ({
  system: B.system, decay: B.decay, route: B.route, text: B.text, forms: B.forms, sizes: [...B.sizes], geometries: [...B.geometries], ages: [...B.ages],
  cutoff: B.cutoff, rtol: B.rtol, shown: [...B.shown], layout: B.layout, digits: B.digits,
});
/* The tab's button says how far a batch is. */
function tabText(text) {
  document.querySelector('.dc-tabs button[data-tab="batch"]').textContent = text ? `Batch · ${text}` : 'Batch';
}

/* ---- the nuclides in the field ------------------------------------------------ */
// Names as the nuclide field takes them (cs137, Cs-137, Tc-99m), or an
// element's symbol for all its nuclides in the system.
function parse(text, cat) {
  const byName = new Map(cat.nuclides.map((n) => [n.name.toLowerCase(), n]));
  const byElement = new Map();
  for (const n of cat.nuclides) {
    const el = elementOf(n.name).toLowerCase();
    if (!byElement.has(el)) byElement.set(el, []);
    byElement.get(el).push(n);
  }
  const found = [], unknown = [], elements = [], seen = new Set();
  const add = (n) => { if (!seen.has(n.name)) { seen.add(n.name); found.push(n); } };
  for (const t of String(text).split(/[\s,;]+/).filter(Boolean)) {
    const name = nuclideName(t).toLowerCase();
    if (byName.has(name)) add(byName.get(name));
    else if (/^[a-z]{1,2}$/i.test(t) && byElement.has(t.toLowerCase())) {
      const list = byElement.get(t.toLowerCase());
      list.forEach(add);
      elements.push([elementOf(list[0].name), list.length]);
    } else unknown.push(t);
  }
  return { found, unknown, elements };
}

/** The table's rows -- a nuclide in a form at an aerosol size -- and the ages, for the settings as they are. */
const isExternal = () => B.route === 'external';
// FGR 12, which the ICRP 60 system's external exposure follows, has the adult only.
const agesOf = () => AGES.filter((a) => B.ages.has(a) && !(isExternal() && B.system === '60' && a !== 7300));
function plan(cat) {
  const p = parse(B.text, cat);
  const ages = agesOf();
  const sizes = AMAD_SIZES[B.system].map(([v]) => v).filter((v) => B.sizes.has(v));
  const rows = [], none = [];
  for (const n of p.found) {
    const forms = n[B.route] || [];
    if (!forms.length) { none.push(n.name); continue; }
    if (isExternal()) {
      for (const f of forms) if (B.geometries.has(f.key)) rows.push({ nuclide: n, form: f, size: null, out: {}, error: null });
      continue;
    }
    for (const f of B.forms === 'all' ? forms : [forms.find((x) => x.default) || forms[0]]) {
      for (const size of aerosolOf(B.system, B.route, f) ? sizes : [null]) rows.push({ nuclide: n, form: f, size, out: {}, error: null });
    }
  }
  // External exposure: one request for every age of a row.
  return { ...p, ages, sizes, rows, none, jobs: rows.length * ages.length, requests: isExternal() ? rows.length : rows.length * ages.length };
}
const cutoffNow = () => (B.system === '103' ? B.cutoff : '1e-4'); // the ICRP 60 system cuts chains as Publication 72's coefficients have them
const planKey = (p) => JSON.stringify([B.system, B.decay, B.route, isExternal() ? [...B.geometries].sort() : B.forms, p.found.map((n) => n.name), p.sizes, p.ages, cutoffNow(), B.rtol]);
const decayWords = (R) => (R.decay ? `, decay data ${decayLabel(R.decay, R.system)}` : '');

/* ---- the columns ------------------------------------------------------------------ */
function columns(system, shown, route) {
  if (route === 'external') return columnsExternal(system, shown);
  const T = TISSUE_ROWS[system];
  const cols = [];
  if (shown.has('e')) cols.push({ label: 'e', get: (o) => o.E });
  const names = [];
  if (shown.has('weighted')) names.push(...T.weighted.map(([n]) => n), 'Remainder');
  if (shown.has('remainder')) names.push(...T.remainder);
  if (shown.has('other')) names.push(...T.other);
  for (const n of names) {
    if (system === '103') {
      cols.push({ label: `H ${n}`, get: (o) => o.H.avg?.[n] });
      if (shown.has('sexes')) {
        cols.push({ label: `H ${n}, male`, get: (o) => o.H.M?.[n] });
        cols.push({ label: `H ${n}, female`, get: (o) => o.H.F?.[n] });
      }
    } else cols.push({ label: `H ${n}`, get: (o) => o.H?.[n] });
  }
  return cols;
}
// External exposure: each quantity of the nuclide alone, then with its progeny if chosen.
function columnsExternal(system, shown) {
  const T = TISSUE_ROWS.ext[system];
  const one = [];
  if (shown.has('e')) one.push(['e', (x) => x.E]);
  if (shown.has('he') && system === '60') one.push(['HE', (x) => x.HE]);
  const names = [];
  if (shown.has('weighted')) names.push(...T.weighted.map(([n]) => n), 'Remainder');
  if (shown.has('remainder')) names.push(...T.remainder);
  if (shown.has('other')) names.push(...T.other);
  for (const n of names) one.push([`H ${n}`, (x) => x.H?.[n]]);
  const cols = one.map(([label, f]) => ({ label, get: (o) => f(o) }));
  if (shown.has('progeny')) cols.push(...one.map(([label, f]) => ({ label: `${label}, with progeny`, get: (o) => (o.progeny ? f(o.progeny) : undefined) })));
  return cols;
}
const sizeLabel = (system, size) => (size == null ? '–' : (AMAD_SIZES[system].find(([v]) => v === size)?.[1] || `${size} µm`).replace(/ \(.*\)$/, ''));

/* ---- the settings ---------------------------------------------------------------- */
const radio = (name, value, label, checked, extra = {}) => h('label', {}, h('input', { type: 'radio', name, value, checked, ...extra }), h('span', {}, label));
const check = (name, value, label, checked, extra = {}) => h('label', { class: 'dc-check' }, h('input', { type: 'checkbox', name, value, checked, ...extra }), h('span', {}, label));
const choose = (id, list, value) => h('select', { id }, ...list.map(([v, l]) => h('option', { value: v, selected: v === value }, l)));
// What is calculated: the form above the button.
function buildForm() {
  const form = $('dcBatchForm');
  form.replaceChildren(
    h('div', { class: 'dc-batch-row' },
      h('fieldset', {}, h('legend', {}, 'System'),
        h('div', { class: 'dc-seg', role: 'radiogroup', 'aria-label': 'System' },
          radio('dcBatchSystem', '60', 'ICRP 60', B.system === '60'), radio('dcBatchSystem', '103', 'ICRP 103', B.system === '103'))),
      h('fieldset', {}, h('legend', {}, 'Decay data'),
        h('select', { id: 'dcBatchDecay', 'aria-label': 'Decay data' }, ...decayOptions(B.system, B.decay))),
      h('fieldset', {}, h('legend', {}, 'Route'),
        h('div', { class: 'dc-seg', role: 'radiogroup', 'aria-label': 'Route' },
          ...ROUTES.map(([r, l]) => radio('dcBatchRoute', r, l, B.route === r, { disabled: B.system === '60' && r === 'injection' })))),
      h('fieldset', { id: 'dcBatchFormsSet', hidden: isExternal() }, h('legend', {}, 'Forms'),
        h('div', { class: 'dc-seg', role: 'radiogroup', 'aria-label': 'Forms' },
          radio('dcBatchForms', 'all', 'All forms of each', B.forms === 'all'), radio('dcBatchForms', 'default', 'The default form', B.forms === 'default')))),
    h('div', { class: 'dc-batch-nuclides' },
      h('div', { class: 'dc-batch-label-row' },
        h('label', { class: 'dc-batch-label', for: 'dcBatchText' }, 'Radionuclides'),
        h('button', { type: 'button', class: 'dc-btn secondary small', id: 'dcBatchPick' }, 'Choose from the list…')),
      h('textarea', { id: 'dcBatchText', rows: 2, spellcheck: 'false', autocomplete: 'off', autocorrect: 'off', placeholder: 'Cs-137, Sr-90, I-131 — names separated by commas, spaces or lines; an element’s symbol, such as Cs, for all its nuclides' })),
    h('p', { class: 'dc-muted dc-batch-parsed', id: 'dcBatchParsed', 'aria-live': 'polite' }),
    h('fieldset', { id: 'dcBatchSizes', hidden: B.route !== 'inhalation' }, h('legend', {}, 'Aerosol sizes (a gas or vapour has none)'),
      h('div', { class: 'dc-batch-checks' }, ...AMAD_SIZES[B.system].map(([v, l]) => check('dcBatchSize', v, l, B.sizes.has(v))))),
    h('fieldset', { id: 'dcBatchGeometries', hidden: !isExternal() }, h('legend', {}, 'Geometries'),
      h('div', { class: 'dc-batch-checks' }, ...externalForms(B.system).map((f) => check('dcBatchGeometry', f.key, f.label, B.geometries.has(f.key))))),
    h('fieldset', {}, h('legend', { id: 'dcBatchAgesLegend' }, isExternal() ? 'Ages' : 'Ages at intake'),
      h('div', { class: 'dc-batch-checks' }, ...AGES.map((a) => check('dcBatchAge', String(a), ageLabel(a, isExternal()), B.ages.has(a),
        { disabled: isExternal() && B.system === '60' && a !== 7300 })))),
    h('div', { class: 'dc-batch-row', id: 'dcBatchCalc', hidden: isExternal() },
      B.system === '103'
        ? h('label', { class: 'dc-batch-select' }, h('span', { class: 'dc-batch-label' }, 'Decay chain cut-off'), choose('dcBatchCutoff', cutoffs(), B.cutoff),
          h('span', { class: 'dc-muted' }, 'progeny carrying less of the energy emitted in 100 years are left out'))
        : h('p', { class: 'dc-muted dc-batch-select' }, 'Decay chains as Publication 72’s coefficients have them.'),
      h('label', { class: 'dc-batch-select' }, h('span', { class: 'dc-batch-label' }, 'Relative tolerance'), choose('dcBatchRtol', rtols(), B.rtol))),
    h('div', { class: 'dc-batch-go' },
      h('p', { class: 'dc-batch-count', id: 'dcBatchCount', 'aria-live': 'polite' }),
      h('div', { class: 'dc-actions' },
        h('button', { type: 'button', class: 'dc-btn', id: 'dcBatchRun' }, 'Calculate the batch'),
        h('button', { type: 'button', class: 'dc-btn secondary', id: 'dcBatchStop', hidden: true }, 'Stop')),
      h('div', { class: 'dc-batch-progress', id: 'dcBatchProgress', hidden: true },
        h('div', { class: 'dc-progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Batch progress' }, h('div')),
        h('span', { id: 'dcBatchProgressText' }))));
  $('dcBatchText').value = B.text;
  $('dcBatchRun').addEventListener('click', run);
  $('dcBatchStop').addEventListener('click', stop);
  $('dcBatchPick').addEventListener('click', pick);
  $('dcBatchStop').hidden = !B.run?.running;
  if (B.run) renderProgress();
  if (!B.built) {
    form.addEventListener('submit', (e) => e.preventDefault());
    form.addEventListener('input', (e) => { if (e.target.id === 'dcBatchText') { B.text = e.target.value; refresh(); save(); } });
    form.addEventListener('change', onChange);
  }
  B.built = true;
}
// What the table shows: apart, under the progress bar; changing it calculates nothing.
function buildShow() {
  const box = $('dcBatchShow');
  const doses = DOSES.some((k) => B.shown.has(k));
  // The quantities of the route and system chosen above, so that they can be
  // ticked before a batch runs; the table takes those of its own route.
  const ext = B.route === 'external', system = B.system;
  box.replaceChildren(
    h('div', { class: 'dc-batch-show-head' }, h('b', {}, 'In the table'),
      h('span', { class: 'dc-muted' }, ' · nothing is calculated again when these change: every dose of every age is kept')),
    h('div', { class: 'dc-batch-checks dc-batch-results', role: 'group', 'aria-label': ext ? 'Results, dose rates per unit concentration' : 'Results, Sv per Bq' },
      ...(ext
        ? QUANTITIES_EXT.filter(([k]) => k !== 'he' || system === '60').map(([k, l]) => check('dcBatchShown', k, l, B.shown.has(k)))
        : QUANTITIES.map(([k, l]) => (k === 'sexes'
          ? (B.system === '60' ? null : check('dcBatchShown', k, l, B.shown.has(k), { disabled: !doses }))
          : check('dcBatchShown', k, l, B.shown.has(k)))))),
    h('div', { class: 'dc-batch-view' },
      h('label', {}, 'Layout ', h('select', { id: 'dcBatchLayout' },
        h('option', { value: 'ages', selected: B.layout === 'ages' }, 'ages as columns'), h('option', { value: 'rows', selected: B.layout === 'rows' }, 'a row for each age'))),
      h('label', {}, 'Digits ', choose('dcBatchDigits', [['2', '2, as ICRP'], ['3', '3'], ['4', '4']], String(B.digits)))));
  const sexes = box.querySelector('input[value="sexes"]');
  if (sexes && !doses) sexes.closest('label').setAttribute('data-tip', 'For the equivalent doses: tick one of them first');
  if (!box.dataset.wired) {
    box.dataset.wired = '1';
    box.addEventListener('change', onShowChange);
  }
}
function onChange(e) {
  const t = e.target;
  if (t.name === 'dcBatchSystem' || t.name === 'dcBatchRoute') {
    B[t.name === 'dcBatchSystem' ? 'system' : 'route'] = t.value;
    if (B.system === '60' && B.route === 'injection') B.route = 'ingestion';
    B.parsed = null;
    redraw($('pane-batch'), () => { buildForm(); buildShow(); }); // the geometries, the ages and the forms follow the route
  }
  else if (t.id === 'dcBatchDecay') {
    if (archiveChosen(t, B.decay)) return;
    B.decay = decayValid(t.value) ? t.value : '';
    B.parsed = null;
    save();
    // A release opened in this browser is made first, where it must be.
    ensureDecay(B.decay).then(refresh, (err) => { $('dcBatchParsed').textContent = `The decay data could not be made: ${err.message}`; });
    return;
  }
  else if (t.name === 'dcBatchForms') B.forms = t.value;
  else if (t.name === 'dcBatchSize') { if (t.checked) B.sizes.add(t.value); else B.sizes.delete(t.value); }
  else if (t.name === 'dcBatchGeometry') { if (t.checked) B.geometries.add(t.value); else B.geometries.delete(t.value); }
  else if (t.name === 'dcBatchAge') { const a = Number(t.value); if (t.checked) B.ages.add(a); else B.ages.delete(a); }
  else if (t.id === 'dcBatchCutoff') B.cutoff = t.value;
  else if (t.id === 'dcBatchRtol') B.rtol = t.value;
  else return;
  refresh();
  save();
}
function onShowChange(e) {
  const t = e.target;
  if (t.name === 'dcBatchShown') {
    if (t.checked) B.shown.add(t.value); else B.shown.delete(t.value);
    if (DOSES.includes(t.value)) redraw($('dcBatchShow'), buildShow); // male and female follow the equivalent doses
  } else if (t.id === 'dcBatchLayout') B.layout = t.value;
  else if (t.id === 'dcBatchDigits') B.digits = Number(t.value);
  else return;
  renderTable();
  save();
}
async function pick() {
  let cat;
  try { cat = await catalogOf(B.system, B.decay); } catch (err) { $('dcBatchParsed').textContent = `The list of radionuclides did not load: ${err.message}`; return; }
  const p = parse(B.text, cat);
  openPicker({
    nuclides: cat.nuclides, system: B.system, route: B.route, chosen: p.found.map((n) => n.name), left: p.unknown,
    onUse: (names) => {
      B.text = names.join(', ');
      $('dcBatchText').value = B.text;
      refresh();
      save();
      $('dcBatchPick').focus();
    },
  });
}

/** The parsed nuclides and the count of calculations, for the settings as they are. */
async function refresh() {
  let cat;
  try { cat = await catalogOf(B.system, B.decay); } catch (err) { $('dcBatchParsed').textContent = `The list of radionuclides did not load: ${err.message}`; return; }
  if (!B.built) return;
  const p = plan(cat);
  B.parsed = p;
  const names = p.found.map((n) => n.name);
  const parts = [];
  if (names.length) parts.push(`${names.length} ${names.length === 1 ? 'radionuclide' : 'radionuclides'}: ${names.slice(0, 24).join(', ')}${names.length > 24 ? ` and ${names.length - 24} more` : ''}.`);
  for (const [el, k] of p.elements) parts.push(`${el}: all ${k} of its nuclides.`);
  if (p.unknown.length) parts.push(`Not in the ICRP ${B.system} system${B.decay ? ` with ${decayLabel(B.decay, B.system)}` : ''}: ${p.unknown.slice(0, 12).join(', ')}${p.unknown.length > 12 ? '…' : ''}.`);
  if (p.none.length) parts.push(`No ${B.route} in this system for ${p.none.join(', ')}.`);
  $('dcBatchParsed').textContent = parts.join(' ') || 'Type or paste the radionuclides, or choose them from the list.';
  const what = B.route === 'inhalation' ? 'radionuclide, form and aerosol size' : isExternal() ? 'radionuclide and geometry' : 'radionuclide and form';
  let count;
  if (!p.found.length) count = 'No radionuclide yet.';
  else if (!p.ages.length) count = isExternal() ? (B.system === '60' ? 'Tick the adult: Federal Guidance Report 12 has no other age.' : 'Tick at least one age.') : 'Tick at least one age at intake.';
  else if (!p.rows.length) count = B.route === 'inhalation' && !p.sizes.length ? 'Tick at least one aerosol size.' : isExternal() && !B.geometries.size ? 'Tick at least one geometry.' : `Nothing to calculate by ${B.route}.`;
  else if (isExternal()) {
    count = `${p.rows.length} ${p.rows.length === 1 ? 'combination' : 'combinations'} of ${what} × ${p.ages.length} ${p.ages.length === 1 ? 'age' : 'ages'} = ${p.jobs.toLocaleString('en')} ${p.jobs === 1 ? 'value' : 'values'} of each quantity, in ${p.requests.toLocaleString('en')} ${p.requests === 1 ? 'request' : 'requests'} of milliseconds each, ${POOL_SIZE} at a time.`;
  } else {
    count = `${p.rows.length} ${p.rows.length === 1 ? 'combination' : 'combinations'} of ${what} × ${p.ages.length} ${p.ages.length === 1 ? 'age' : 'ages'} = ${p.jobs.toLocaleString('en')} ${p.jobs === 1 ? 'calculation' : 'calculations'}, ${POOL_SIZE} at a time.`
      + (p.jobs > 2000 ? ' That is many: it can be stopped at any time, and what is done stays in the table.' : '');
  }
  $('dcBatchCount').textContent = count;
  $('dcBatchRun').disabled = !!B.run?.running || !p.jobs;
  renderNotice();
}

/* ---- running ------------------------------------------------------------------------ */
/* The table is drawn again as results come. */
let drawTimer = 0;
function drawRun() {
  renderProgress();
  if (state.tab === 'batch') redraw($('dcBatchTable'), renderTable);
}
function drawSoon() { if (!drawTimer) drawTimer = setTimeout(() => { drawTimer = 0; afterPress(drawRun); }, 300); }
function progressSoon() {
  titleProgress('batch', B.run.done / B.run.total);
  drawSoon();
}
async function run() {
  if (B.run?.running) return;
  try { await ensureDecay(B.decay); } catch (err) { $('dcBatchParsed').textContent = `The decay data could not be made: ${err.message}`; return; }
  const cat = await catalogOf(B.system, B.decay);
  const p = plan(cat);
  if (!p.jobs) { refresh(); return; }
  const R = {
    system: B.system, decay: B.decay, route: B.route, forms: B.forms, ages: p.ages, sizes: p.sizes, rows: p.rows, nuclides: p.found.length,
    geometries: isExternal() ? GEOMETRY_KEYS.filter((g) => B.geometries.has(g)) : null,
    cutoff: Number(cutoffNow()), rtol: Number(B.rtol), cutoffText: textOf(cutoffs(), cutoffNow()), rtolText: textOf(rtols(), B.rtol), key: planKey(p),
    total: p.jobs, done: 0, failed: 0, when: new Date(), t0: performance.now(), ms: 0, running: true, stopped: false,
  };
  B.run = R;
  titleProgress('batch', 0);
  $('dcBatchStop').hidden = false;
  refresh();
  renderProgress();
  renderTable();
  const tasks = [];
  for (const row of R.rows) {
    if (R.route === 'external') {
      // Every age at once: milliseconds.
      const spec = { nuclide: row.nuclide.name, route: 'external', ...row.form.spec };
      tasks.push(ask({ type: 'run', system: R.system, decay: R.decay, spec, ages: R.ages, withSystem: false, lean: true }, null, RANK.batch)
        .then((outs) => { outs.forEach((o, k) => { row.out[R.ages[k]] = o; }); R.done += R.ages.length; }, (err) => {
          if (err.message === 'stopped') return;
          row.error ||= err.message;
          R.done += R.ages.length;
          R.failed += R.ages.length;
        })
        .finally(progressSoon));
      continue;
    }
    const spec = { nuclide: row.nuclide.name, route: R.route, ...row.form.spec, cutoff: R.cutoff, ...(row.size != null ? { amad: Number(row.size) } : {}) };
    for (const age of R.ages) {
      tasks.push(ask({ type: 'run', system: R.system, decay: R.decay, spec, ages: [age], rtol: R.rtol, withSystem: false, lean: true }, null, RANK.batch)
        .then(([o]) => { row.out[age] = o; R.done++; }, (err) => {
          if (err.message === 'stopped') return;
          row.error ||= err.message;
          R.done++;
          R.failed++;
        })
        .finally(progressSoon));
    }
  }
  await Promise.all(tasks);
  R.running = false;
  R.ms = performance.now() - R.t0;
  titleProgress('batch', null, R.stopped ? 'Stopped' : R.failed ? `${R.failed} failed` : 'Done');
  clearTimeout(drawTimer);
  drawTimer = 0;
  $('dcBatchStop').hidden = true;
  refresh();
  afterPress(drawRun);
}
function stop() {
  if (!B.run?.running) return;
  B.run.stopped = true;
  stopRank(RANK.batch);
}

const duration = (ms) => {
  const s = Math.round(ms / 1000);
  if (s < 60) return ms < 10000 ? `${(ms / 1000).toFixed(1)} s` : `${s} s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min ${s % 60} s` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
function renderProgress() {
  const R = B.run;
  const box = $('dcBatchProgress');
  if (!R) { box.hidden = true; tabText(null); return; }
  box.hidden = false;
  const frac = R.total ? R.done / R.total : 0;
  const bar = box.querySelector('.dc-progress');
  bar.firstChild.style.width = `${Math.round(100 * frac)}%`;
  bar.setAttribute('aria-valuenow', String(Math.round(100 * frac)));
  const failed = R.failed ? `, ${R.failed} failed` : '';
  let text;
  if (R.running) {
    const elapsed = performance.now() - R.t0;
    const left = R.done ? (R.total - R.done) * elapsed / R.done : null;
    text = `${R.done.toLocaleString('en')} of ${R.total.toLocaleString('en')} calculations done${failed}`
      + (left != null && R.done < R.total ? ` · about ${duration(left)} left` : ' · starting');
  } else if (R.stopped) text = `Stopped after ${R.done.toLocaleString('en')} of ${R.total.toLocaleString('en')} calculations${failed}, in ${duration(R.ms)}: the table holds what was done.`;
  else text = `${R.total.toLocaleString('en')} ${R.route === 'external' ? 'values' : 'calculations'}${failed} in ${duration(R.ms)}.`;
  $('dcBatchProgressText').textContent = text;
  tabText(R.running ? `${Math.floor(100 * frac)} %` : null);
}

/* ---- the table ---------------------------------------------------------------------- */
/* How the table is looked at, for as long as the page is open: the column it is ordered by (null: as calculated), and what is looked for in it. */
const look = { by: null, down: true, find: '' };

// The values of a row of the table: per column, per age (the 'ages'
// layout), or the row's ages one by one ('rows').
function tableRows(R, cols, layout) {
  const out = [];
  for (const row of R.rows) {
    const base = { row, nuclide: row.nuclide, form: row.form, size: row.size };
    if (layout === 'ages') out.push({ ...base, cells: cols.flatMap((c) => R.ages.map((a) => (row.out[a] ? c.get(row.out[a]) : undefined))) });
    else for (const a of R.ages) out.push({ ...base, age: a, cells: cols.map((c) => (row.out[a] ? c.get(row.out[a]) : undefined)) });
  }
  return out;
}
/* The columns before the values: what heads each, and what the rows are ordered by in it. */
function leading(R, layout) {
  const ext = R.route === 'external';
  return [
    { key: 'nuclide', label: 'Nuclide', of: (r) => r.nuclide.name },
    { key: 'T', label: 'Half-life', of: (r) => r.nuclide.T || null },
    { key: 'form', label: ext ? 'Geometry' : 'Form', text: true, of: (r) => r.form.label },
    R.route === 'inhalation' ? { key: 'size', label: 'Aerosol', of: (r) => (r.size == null ? null : Number(r.size)) } : null,
    ext ? { key: 'per', label: 'Per', of: (r) => perOf(r.row) } : null,
    layout === 'rows' ? { key: 'age', label: ext ? 'Age' : 'Age at intake', of: (r) => r.age } : null,
  ].filter(Boolean);
}
const perOf = (row) => (row.form.key === 'surface' ? 'Bq/m2' : 'Bq/m3');
const ageText = (R, a) => ageLabel(a, R.route === 'external');
/* The columns of values, one by one as they stand: each column's own key, whatever others are shown. */
const valueKeys = (R, cols, layout) => (layout === 'ages' ? cols.flatMap((c) => R.ages.map((a) => `${c.label}|${a}`)) : cols.map((c) => c.label));

const inOrder = new Intl.Collator('en', { numeric: true }).compare; // Cs-134 before Cs-137, Te-99 before Te-125m
const missing = (v) => v == null || Number.isNaN(v);
/** The rows with every word looked for (in the radionuclide's name, the form, the aerosol size or the age), in the order chosen; a row without a value there last. */
function rowsShown(R, cols) {
  const lead = leading(R, B.layout), at = valueKeys(R, cols, B.layout).indexOf(look.by);
  let rows = tableRows(R, cols, B.layout);
  const words = look.find.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length) {
    rows = rows.filter((r) => {
      const text = [r.nuclide.name, r.form.label, R.route === 'inhalation' ? sizeLabel(R.system, r.size) : '', r.age ? ageText(R, r.age) : ''].join(' ').toLowerCase(), name = nameKey(r.nuclide.name);
      return words.every((w) => text.includes(w) || name.includes(nameKey(w) || w));
    });
  }
  const of = lead.find((c) => c.key === look.by)?.of ?? (at >= 0 ? (r) => r.cells[at] : null);
  if (!of) return rows;
  const way = look.down ? -1 : 1;
  return rows.sort((p, q) => {
    const x = of(p), y = of(q);
    if (missing(x) || missing(y)) return missing(x) - missing(y);
    return way * (typeof x === 'number' ? x - y : inOrder(x, y));
  });
}
/** A heading pressed: the largest first (a name: A first), pressed again the other way round, and then as calculated. */
export function batchSort(by) {
  const first = !['nuclide', 'form', 'per'].includes(by);
  if (look.by !== by) Object.assign(look, { by, down: first });
  else if (look.down === first) look.down = !first;
  else look.by = null;
  renderTable();
  [...$('dcBatchTable').querySelectorAll('.dc-sort')].find((b) => b.dataset.by === by)?.focus();
}
export function batchFind(text) { look.find = text; renderTable(); }

/* The address of a row's own calculation: at every age of the batch, or at the row's. */
const linkTo = (R, r) => `#${linkOf({
  system: R.system, decay: R.decay, nuclide: r.nuclide.name, route: R.route, form: r.form.key, amad: r.size == null ? null : Number(r.size),
  ages: R.ages, cutoff: R.cutoff, rtol: R.rtol,
})}`;

function renderTable() {
  const R = B.run;
  const table = $('dcBatchTable');
  $('dcBatchTools').hidden = $('dcBatchLook').hidden = !R;
  if (!R) { table.replaceChildren(); $('dcBatchCaption').textContent = ''; return; }
  const cols = columns(R.system, B.shown, R.route);
  $('dcBatchCaption').textContent = caption(R);
  if (!cols.length) {
    table.replaceChildren(h('tbody', {}, h('tr', {}, h('td', { class: 'dim' }, 'Tick a result above to show it.'))));
    $('dcBatchLook').hidden = true;
    renderNotice();
    return;
  }
  const lead = leading(R, B.layout), keys = valueKeys(R, cols, B.layout), wide = lead.length + keys.length + 1;
  const rows = rowsShown(R, cols), all = R.rows.length * (B.layout === 'rows' ? R.ages.length : 1);
  $('dcBatchRows').textContent = rows.length === all ? count(all, 'row') : `${rows.length.toLocaleString('en')} of ${count(all, 'row')}`;
  const d = B.digits;
  const pending = R.running && !R.stopped;
  const value = (v, row) => (v != null && Number.isFinite(v) ? sci(v, d) : row.error ? '–' : pending ? '…' : '–');
  const sorted = (key) => (look.by === key ? (look.down ? 'descending' : 'ascending') : 'none');
  const heading = (key, label, attrs = {}) => h('th', { ...attrs, 'aria-sort': sorted(key) }, h('button', { type: 'button', class: 'dc-sort', 'data-on-click': 'dc:batchSort', 'data-by': key }, label));
  const leads = (attrs) => lead.map((c) => heading(c.key, c.label, { ...attrs, class: c.text ? 'text' : null }));
  const head = B.layout === 'ages'
    ? [h('tr', {}, ...leads({ rowspan: 2 }), ...cols.map((c) => h('th', { colspan: R.ages.length, class: 'group' }, c.label)), h('th', { rowspan: 2, class: 'text' }, 'Note')),
      h('tr', {}, ...cols.flatMap((c) => R.ages.map((a) => heading(`${c.label}|${a}`, ageText(R, a)))))]
    : [h('tr', {}, ...leads({}), ...cols.map((c) => heading(c.label, c.label)), h('th', { class: 'text' }, 'Note'))];
  const body = rows.slice(0, MAX_SHOWN).map((r) => h('tr', {},
    rowHead({}, h('a', { href: linkTo(R, r) }, r.nuclide.name)), h('td', {}, r.nuclide.T ? halfLife(r.nuclide.T) : ''), rowHead({ class: 'text' }, r.form.label),
    R.route === 'inhalation' ? rowHead({}, sizeLabel(R.system, r.size)) : null,
    R.route === 'external' ? h('td', {}, perOf(r.row)) : null,
    B.layout === 'rows' ? rowHead({}, ageText(R, r.age)) : null,
    ...r.cells.map((v) => h('td', {}, value(v, r.row))),
    h('td', { class: 'text dim' }, r.row.error || '')));
  if (rows.length > MAX_SHOWN) {
    body.push(h('tr', {}, h('td', { colspan: wide, class: 'dim' }, `The first ${MAX_SHOWN.toLocaleString('en')} of ${rows.length.toLocaleString('en')} rows; what is saved or copied has them all.`)));
  } else if (!rows.length) body.push(h('tr', {}, h('td', { colspan: wide, class: 'dim' }, `No row has “${look.find.trim()}”.`)));
  table.replaceChildren(h('thead', {}, ...head), h('tbody', {}, ...body));
  renderNotice();
}
function caption(R) {
  if (R.route === 'external') {
    const geos = externalForms(R.system).filter((f) => R.geometries.includes(f.key)).map((f) => f.label.replace(/ \(.*\)$/, '').toLowerCase());
    return `ICRP ${R.system} system${decayWords(R)}, external exposure (${R.system === '60' ? 'Federal Guidance Report 12' : 'Federal Guidance Report 15'}): ${R.nuclides} ${R.nuclides === 1 ? 'radionuclide' : 'radionuclides'} in ${geos.join(', ')}; `
      + `${R.ages.length} ${R.ages.length === 1 ? 'age' : 'ages'}. Sv/s per Bq/m³, per Bq/m² on the ground surface.`;
  }
  const forms = R.forms === 'all' ? 'all their forms' : 'the default form of each';
  const sizes = R.route === 'inhalation' ? `, ${R.sizes.map((s) => sizeLabel(R.system, s)).join(', ')}` : '';
  return `ICRP ${R.system} system${decayWords(R)}, ${R.route}: ${R.nuclides} ${R.nuclides === 1 ? 'radionuclide' : 'radionuclides'}, ${forms}${sizes}; `
    + `${R.ages.length} ${R.ages.length === 1 ? 'age' : 'ages'} at intake; ${R.system === '103' ? `decay chain cut-off ${R.cutoffText}, ` : ''}tolerance ${R.rtolText}. Sv per Bq.`;
}
// The settings above, changed since the table was calculated.
function renderNotice() {
  const R = B.run, box = $('dcBatchNotice');
  const changed = R && B.parsed && planKey(B.parsed) !== R.key && !R.running;
  box.hidden = !changed;
  if (changed) box.replaceChildren(h('b', {}, 'Not for the current settings. '), 'The table is of the settings in its caption; those above it have changed since it was calculated.');
}

/* ---- the table, to save ------------------------------------------------------------------ */
/** The rows found, in their order, with the values in full, and the settings they were calculated with; in a CSV file one header row and nothing over it, for a program to read. */
function batchTables() {
  const R = B.run;
  if (!R) return null;
  const ext = R.route === 'external', cols = columns(R.system, B.shown, R.route), lead = leading(R, B.layout).map((c) => c.label);
  const u = ext ? 'Sv/s per Bq/m3, or Bq/m2' : 'Sv/Bq';
  const units = B.layout === 'ages' ? cols.flatMap((c) => R.ages.map((a) => `${c.label}, ${ageText(R, a)} (${u})`)) : cols.map((c) => `${c.label} (${u})`);
  const system = `ICRP ${R.system}${R.decay ? ` (decay data ${decayLabel(R.decay, R.system)})` : ''}`;
  const found = rowsShown(R, cols), all = R.rows.length * (B.layout === 'rows' ? R.ages.length : 1);
  const rows = found.map((r) => [
    system, R.route, r.nuclide.name, r.nuclide.T ? halfLife(r.nuclide.T) : '', r.form.label,
    ...(R.route === 'inhalation' ? [sizeLabel(R.system, r.size)] : []),
    ...(ext ? [perOf(r.row)] : []),
    ...(B.layout === 'rows' ? [ageText(R, r.age)] : []),
    ...r.cells.map((v) => (v != null && Number.isFinite(v) ? v : null)),
    r.row.error || '',
  ]);
  const some = found.length < all ? `${found.length.toLocaleString('en')} of ${count(all, 'row')}` : '';
  const done = `${R.done} of ${R.total}${R.failed ? `, ${R.failed} failed` : ''}${R.stopped ? ' (stopped)' : R.running ? ' (not finished)' : ''}`;
  return {
    file: `dose-batch-icrp${R.system}${R.decay ? `-${R.decay.replace(/\W+/g, '')}` : ''}-${R.route}`,
    said: some, digits: B.digits, tableOnly: true, aboutName: 'Settings',
    // System, Route, Nuclide and Half-life, the form, the rest of what comes before the values, the values, the note.
    sheets: [{ name: 'Results', head: ['System', 'Route', ...lead, ...units, 'Note'], rows, freeze: 3,
      widths: [10, 10, 10, 10, 44, ...lead.slice(3).map(() => 14), ...units.map(() => 13), 40] }],
    about: [
      ['Calculated', calculatedAt(R.when)],
      ['System', SYSTEM_TEXT[R.system]],
      ['Decay data', decayText(R.decay, R.system)],
      ['Route', R.route],
      ...(ext ? [
        ['Geometries', externalForms(R.system).filter((f) => R.geometries.includes(f.key)).map((f) => f.label).join('; ')],
        ['Method', externalMethod(R.system)],
        ['Ages', R.ages.map((a) => ageText(R, a)).join(', ')],
        ['Progeny', 'with the progeny: each member in equilibrium with the parent at its activity per Bq of the parent'],
        ['Values', done],
        ['Unit', 'Sv per s per Bq per m3 (per m2 on the ground surface)'],
      ] : [
        ['Forms', R.forms === 'all' ? 'all forms of each radionuclide' : 'the default form of each radionuclide'],
        ...(R.route === 'inhalation' ? [['Aerosol sizes', R.sizes.map((s) => sizeLabel(R.system, s)).join(', ')]] : []),
        ['Ages at intake', R.ages.map((a) => ageLabel(a)).join(', ')],
        ['Commitment period', '50 years for adults, to age 70 for children'],
        R.system === '103' ? ['Decay chain cut-off', R.cutoffText] : ['Decay chains', 'as Publication 72’s coefficients have them'],
        ['Relative tolerance', R.rtolText],
        ['Calculations', done],
        ['Unit', 'Sv per Bq taken in'],
      ]),
      ...(some ? [['Rows', `${some}: those with “${look.find.trim()}”`]] : []),
    ],
  };
}

/* ---- the tab ------------------------------------------------------------------------------ */
function renderBatch() {
  if (!B.built) {
    buildForm();
    buildShow();
  }
  refresh();
  renderProgress();
  renderTable();
}
part({
  tab: 'batch',
  draw: renderBatch,
  tables: batchTables,
  // Asked before the start has made the tab's settings: those kept stay.
  saved: () => ({ batch: B ? settings() : load().batch ?? null }),
  restore(kept) { setupBatch(kept.batch || {}); },
  decayMenu() {
    if (!B) return;
    if (!decayValid(B.decay)) { B.decay = ''; B.parsed = null; }
    if (B.built) { $('dcBatchDecay').replaceChildren(...decayOptions(B.system, B.decay)); $('dcBatchDecay').value = B.decay; }
  },
  // Back to the system's own decay data if the release was the tab's.
  forget(decay) {
    if (B?.decay !== decay) return;
    B.decay = '';
    B.parsed = null;
    if (B.built) { $('dcBatchDecay').value = ''; refresh(); }
  },
});
