/*
  dose_coefficients.html: the settings, the calculation they ask for and the
  result it leaves.

  The settings column: the system, its decay data, the radionuclide, the
  route, the form or geometry, the aerosol size, the ages, and how to
  integrate. As they change a worker assembles the system they ask for
  (state.described: nothing is integrated), which the foot of the column
  sums up and the Model and Decay chain tabs show; Calculate solves it
  (state.result). A result stays on its tabs when the settings change, so
  that it can be compared with the next: until then it says which settings
  it is not of. A link carries a result's choices.
*/
import {
  $, h, checked, radio, dl, state, SYSTEM_LABEL, FGR, part, tell, drawTab, drawOpen, afterPress, load, save, status, progress,
  halfLife, count, listText, sigText, durationText, nuclideName, external, geometryLabel, titleProgress,
} from './ui-base.js';
import { ask, stopRank, RANK, POOL_SIZE } from './ui-pool.js';
import {
  OWN_DECAY, decayRelease, openedOf, decayLabel, decayValid, openedDate, decayOptions, refreshDecayMenus, ensureDecay, openRelease, forgetRelease,
} from './ui-decay.js';
import { hideSuggest } from './ui-suggest.js';
import { PAGE, calculatedAt } from './ui-save.js';
import { note72 } from './names72.js';
import { commitment } from './tissues.js';
import { linkOf } from './link.js';

export const route = () => checked('dcRoute', 'ingestion');
// The ages ticked that the route and system have (FGR 12: the adult only).
export const ages = () => [...$('dcAges').querySelectorAll('input:checked:not(:disabled)')].map((i) => Number(i.value));

/* ---- catalogue and choices ------------------------------------------------- */
/* Settings that apply to one system only. */
function systemSettings() {
  const row = $('dcCutoff').closest('.dc-row');
  if (row) row.hidden = state.system === '60';
  routeSettings();
}
/* Settings that follow the route: for external exposure the geometries in
   place of the forms, the ages of the reports' phantoms (FGR 12 has the
   adult's only), and nothing to set for the integration. */
export function routeSettings() {
  const ext = route() === 'external';
  $('dcFormLabel').textContent = ext ? 'Geometry' : 'Chemical or physical form';
  $('dcAgesTitle').textContent = ext ? 'Ages' : 'Ages at intake';
  $('dcAgeFirst').textContent = ext ? 'Newborn' : '3 months';
  for (const i of $('dcAges').querySelectorAll('input')) {
    const off = ext && state.system === '60' && i.value !== '7300';
    i.disabled = off;
    const label = i.closest('label');
    if (off) label.setAttribute('data-tip', 'Federal Guidance Report 12, which the ICRP 60 system’s external exposure follows, gives the adult only');
    else label.removeAttribute('data-tip');
  }
  $('dcCalcSec').hidden = ext;
}

/** The catalogue of a system with some decay data, asked for once. */
const catKey = (system, decay = state.decay) => `${system}|${decay || ''}`;
export const currentCatalog = () => state.catalogs[catKey(state.system)];
export function catalogOf(system, decay = state.decay) {
  const k = catKey(system, decay);
  return state.catalogP[k] ||= ask({ type: 'catalog', system, decay }).then((c) => (state.catalogs[k] = c))
    .catch((err) => { delete state.catalogP[k]; throw err; });
}
export async function loadCatalog(system) {
  systemSettings();
  const k = catKey(system);
  if (!state.catalogs[k]) {
    status('Loading the list of radionuclides…');
    await catalogOf(system);
  }
  const cat = state.catalogs[k];
  hideSuggest();
  $('dcNuclideCount').textContent = `${cat.nuclides.length} nuclides`;
  tell('settings');
  const decay = state.decay ? ` Decay data: ${decayLabel(state.decay, system)}.` : '';
  status((system === '60'
    ? 'The ICRP 60 system: the ICRP 72 cases, as DCAL’s batch files run them, and the four fissioners they leave out.'
    : `The ICRP 103 system: ${cat.elements.length} elements of Publication 158 and the Part 2 and 3 drafts.`) + decay);
  nuclideChanged();
}

/* The decay-data select of the settings, for the system chosen, and its note. */
export function populateDecay() {
  if (!decayValid(state.decay)) state.decay = '';
  $('dcDecay').replaceChildren(...decayOptions(state.system, state.decay));
  $('dcDecay').value = state.decay;
  const rel = decayRelease(state.decay), rec = openedOf(state.decay);
  $('dcDecayForget').hidden = !rec;
  $('dcDecayNote').textContent = rel
    ? `Made on this site from the decay data sets of ${rel.label}, the way ICRP 107 was made from those of 2004; the ICRP’s own coefficients are of ${OWN_DECAY[state.system]}.`
    : rec ? `Made in this browser from ${rec.names?.join(', ') || rec.label}, opened ${openedDate(rec)}, the way ICRP 107 was made from ENSDF in 2004; the ICRP’s own coefficients are of ${OWN_DECAY[state.system]}.`
      : '';
}

/** The name in the field, written as the page writes names (cs137 -> Cs-137). */
const typedName = () => nuclideName($('dcNuclide').value.trim().replace(/\s+/g, ''));

export function findEntry() {
  const cat = currentCatalog();
  if (!cat) return null;
  const v = typedName();
  return cat.nuclides.find((n) => n.name === v) || null;
}

export function nuclideChanged() {
  const e = findEntry();
  state.entry = e;
  const note = $('dcNuclideNote');
  // The ICRP 60 system has Publication 119's names; Publication 72 printed some otherwise (names72.js).
  const as72 = (found, listed) => { const t = state.system === '60' ? note72(typedName(), found, listed) : ''; return t ? ` ${t}` : ''; };
  if (!e) {
    note.textContent = $('dcNuclide').value.trim() ? `Not a radionuclide of ${decayLabel(state.decay, state.system)}, the decay data chosen.${as72(false, false)}` : '';
    $('dcForm').replaceChildren();
    ready();
    describeSoon();
    return;
  }
  const intakes = ['ingestion', 'inhalation', 'injection'].some((r) => e[r]?.length);
  note.textContent = `Half-life ${e.T ? halfLife(e.T) : e.t || '?'}.${intakes ? '' : state.system === '103'
    ? ' External exposure only: the ICRP 103 system has models of intakes for the elements of Publication 158 and the Part 2 and 3 drafts, and nuclides with half-lives of 10 minutes or more.'
    : ' External exposure only: it is not one of the nuclides of ICRP Publication 72.'}${as72(true, intakes)}${e.from && state.system === '60'
    ? ` Publication 38 has no ${e.name}: its radiations here are Publication 107’s, with Publication 72’s half-life, and the coefficients come out 4 to 8 % above Publication 72’s (Help: “Decay data” under the ICRP 60 system).` : ''}`;
  // Routes this nuclide has.
  for (const r of document.querySelectorAll('input[name="dcRoute"]')) {
    r.disabled = !e[r.value]?.length;
    const label = r.closest('label');
    if (r.disabled) label.setAttribute('data-tip', `Not available for ${e.name} in the ICRP ${state.system} system: it has no model of the body there`);
    else label.removeAttribute('data-tip');
  }
  if (!e[route()]?.length) {
    const other = ['ingestion', 'inhalation', 'injection', 'external'].find((r) => e[r]?.length);
    if (other) radio('dcRoute', other).checked = true;
  }
  routeSettings();
  populateForms();
}

export function populateForms(keep) {
  const e = state.entry;
  const sel = $('dcForm');
  const prev = keep ?? sel.value;
  const forms = e ? e[route()] || [] : [];
  sel.replaceChildren(...forms.map((f) => h('option', { value: f.key }, f.label + (f.default ? ' (default)' : ''))));
  const def = forms.find((f) => f.key === prev) || forms.find((f) => f.default) || forms[0];
  if (def) sel.value = def.key;
  ready();
  formChanged();
}

export function currentForm() {
  const e = state.entry;
  return e ? (e[route()] || []).find((f) => f.key === $('dcForm').value) || null : null;
}

/** An inhaled form that is an aerosol, with a size to choose: not a gas or a vapour. */
export const aerosolOf = (system, routeName, f) => routeName === 'inhalation' && (system === '103' ? f.aerosol !== false : /^[FMS]\|/.test(f.key));

export function formChanged() {
  const f = currentForm();
  const aerosol = f && aerosolOf(state.system, route(), f);
  $('dcAmadRow').hidden = !aerosol;
  populateAmad();
  $('dcFormNote').textContent = route() === 'inhalation' && f && !aerosol
    ? 'A gas or vapour: its deposition in the respiratory tract and its absorption are given for the form, so there is no aerosol size.'
    : route() === 'external' && f ? GEOMETRY_NOTE[f.key]?.(state.system) || '' : '';
  describeSoon();
}

/* What each geometry of external exposure is, and per what its coefficients are. */
const GEOMETRY_NOTE = {
  air: () => 'Per Bq per m³ of air: a person standing on uncontaminated ground in a cloud of uniform concentration filling the half-space above it.',
  water: () => 'Per Bq per m³ of water: a person surrounded by water of uniform concentration, as when swimming.',
  surface: (sys) => (sys === '60'
    ? 'Per Bq per m² of ground: a person standing on a smooth plane of uniform activity at the ground’s surface.'
    : 'Per Bq per m² of ground: a person standing on it; the photons come from 3 mm deep (0.5 g/cm², for the ground’s roughness), the electrons from the surface.'),
  soil1: () => 'Per Bq per m³ of soil (1.6 g/cm³), uniform from the surface to 1 cm deep.',
  soil5: () => 'Per Bq per m³ of soil (1.6 g/cm³), uniform from the surface to 5 cm deep.',
  soil15: () => 'Per Bq per m³ of soil (1.6 g/cm³), uniform from the surface to 15 cm deep.',
  soilInf: () => 'Per Bq per m³ of soil (1.6 g/cm³), uniform from the surface down: deep enough that the deepest add nothing.',
};

/* ---- the chosen system, before any run ---------------------------------------- */
/* The chain, the models and the size of what Calculate would solve: a worker
   assembles the system each time the choice changes (milliseconds: nothing is
   integrated), the settings' foot sums it up, and the Model and Decay chain
   tabs show it until a run of the same choice brings its own. */
let describeTimer = 0;
export function describeSoon() {
  markStale();
  tell('settings');
  clearTimeout(describeTimer);
  describeTimer = setTimeout(describeNow, 50);
}

/* ---- results and the settings they were calculated with --------------------- */
/* A result stays on its tabs when the settings change, so that it can be
   compared with the next; until then it says which settings it is not of,
   and its numbers and charts are dimmed. */
const formOf = (spec) => JSON.stringify(Object.keys(spec).filter((k) => !['nuclide', 'route', 'cutoff', 'amad'].includes(k)).sort().map((k) => [k, spec[k]]));
export const ROUTE_WORD = { ingestion: 'ingestion', inhalation: 'inhalation', injection: 'injection', external: 'external exposure' };
/** The settings changed since r was calculated, in words; none when it is of the current ones. */
function changesSince(r) {
  const out = [];
  const s = currentSpec();
  if (r.system !== state.system) out.push(`the system (now ICRP ${state.system})`);
  if ((r.decay || '') !== state.decay) out.push(`the decay data (now ${decayLabel(state.decay, state.system)})`);
  if (!s) out.push('the radionuclide (none chosen now)');
  else {
    // The form, the aerosol and the cut-off only for the same nuclide by the same route.
    if (s.nuclide !== r.spec.nuclide) out.push(`the radionuclide (now ${s.nuclide})`);
    if (s.route !== r.spec.route) out.push(`the route (now ${ROUTE_WORD[s.route]})`);
    else if (r.system === state.system && s.nuclide === r.spec.nuclide) {
      if (formOf(s) !== formOf(r.spec)) out.push(`${s.route === 'external' ? 'the geometry' : 'the form'} (now ${currentForm()?.label || 'another'})`);
      if ((s.amad ?? null) !== (r.spec.amad ?? null)) out.push(`the aerosol size${s.amad != null ? ` (now ${s.amad} µm)` : ''}`);
      if (state.system === '103' && s.cutoff !== r.spec.cutoff) out.push('the decay chain cut-off');
    }
  }
  if (ages().join() !== r.ages.join()) out.push(external(r) ? 'the ages' : 'the ages at intake');
  if (!external(r) && Number($('dcRtol').value) !== r.rtol) out.push('the tolerance');
  return out;
}

/** The notice over a result's tab, or null when it is of the current settings. */
export function staleNote(r) {
  const changed = r ? changesSince(r) : [];
  if (!changed.length) return null;
  return h('div', { class: 'dc-stale-note', role: 'status' },
    h('span', {}, h('b', {}, 'Not for the current settings. '),
      `These are the results for ${r.entry.name} (${ROUTE_WORD[r.spec.route]}, ICRP ${r.system}${r.decay ? `, ${decayLabel(r.decay, r.system)}` : ''}); `,
      `since they were calculated, ${listText(changed)} ${changed.length === 1 ? 'has' : 'have'} changed.`),
    h('button', { type: 'button', class: 'dc-btn small', 'data-on-click': 'dc:run', disabled: state.running || !currentSpec() || !ages().length }, 'Calculate'));
}
/* It is drawn when it says something else than it does, and not each time the settings are read: Calculate
   on it, pressed with the keyboard still in the field of the radionuclide, begins with that field left. */
let marked = null;
function markStale() {
  const note = staleNote(state.result), now = `${state.system} ${note?.outerHTML}`; // (the risk tab is the system's)
  if (now === marked) return;
  marked = now;
  for (const [slot, body] of [['dcCoefStale', 'dcCoef'], ['dcRetStale', 'dcRet']]) {
    $(slot).replaceChildren(...(note ? [note.cloneNode(true)] : []));
    $(slot).hidden = !note;
    $(body).classList.toggle('dc-stale', !!note);
  }
  drawOpen('risk', 'chain'); // which carry the notice themselves
}
async function describeNow() {
  const spec = currentSpec(), system = state.system;
  if (!spec) {
    state.described = null;
    renderSize();
    refreshShown();
    return;
  }
  const age = ages()[0] ?? 7300; // the intake differs with age: as a run's first age shows it
  const decay = state.decay;
  const key = choiceKey(system, spec, decay);
  if (state.described?.key === key && state.described.age === age) { renderSize(); return; }
  const d = { key, age, system, decay, spec, entry: state.entry, form: currentForm(), info: null, error: null };
  state.described = d;
  try {
    // With the cut-offs of the settings' list, for the number of nuclides each would keep.
    const cutoffs = [...$('dcCutoff').options].map((o) => Number(o.value));
    d.info = await ask({ type: 'describe', system, decay, spec, age, cutoffs }, null, RANK.show);
  } catch (err) {
    d.error = err.message;
  }
  if (state.described !== d) return; // the choice has moved on
  renderSize();
  refreshShown();
  tell('settings'); // the cut-off's count of nuclides
}
const drawShown = () => drawOpen('model', 'chain'), refreshShown = () => afterPress(drawShown);
/* What the Model and Decay chain tabs show: the run if it is of the current
   choice (it has the numbers of transformations too), else the current choice
   as described, else the last run. */
export function shownSystem() {
  const r = state.result, d = state.described;
  const fromRun = r && { first: r.out[0], run: r, system: r.system, decay: r.decay, spec: r.spec, entry: r.entry, form: r.form, amad: r.amad, ages: r.ages };
  if (r && (!d || d.key === r.key)) return fromRun;
  if (d?.info) return { first: d.info, run: null, system: d.system, decay: d.decay, spec: d.spec, entry: d.entry, form: d.form, amad: d.spec.amad, ages: [d.age] };
  return fromRun || null;
}
export function paneHead(id, s) {
  $(id).replaceChildren(headline(s), ...(s.run ? [] : [h('span', { class: 'dc-head-note' }, 'not calculated yet: the model Calculate will solve')]));
}

/* The size of the model in the settings' foot, and each cut-off's number of
   nuclides in its list. */
function renderSize() {
  const box = $('dcSize'), d = state.described;
  for (const o of $('dcCutoff').options) {
    o.dataset.text ??= o.textContent;
    const c = d?.info?.cutoffs?.find((x) => x.cutoff === Number(o.value));
    o.textContent = c ? `${o.dataset.text} (${count(c.nuclides, 'nuclide')})` : o.dataset.text;
  }
  if (!d) { box.hidden = true; return; }
  if (!d.info && !d.error) return; // the last one stays until this one is assembled
  box.hidden = false;
  if (d.error) {
    $('dcSizeSum').textContent = `The model could not be assembled: ${d.error}`;
    $('dcSizeBody').replaceChildren();
    return;
  }
  if (d.info.external) { renderSizeExternal(d); return; }
  const z = d.info.size, n = ages().length * z.perAge;
  $('dcSizeSum').textContent = `${count(z.nuclides, 'nuclide')} · ${count(z.compartments, 'compartment')} · ${count(z.equations, 'equation')}`;
  const dropped = d.info.dropped || [], minor = d.info.minor || [];
  const targets = z.sexes === 2 ? `the ${z.regions} target regions of each sex`
    : z.sexes === 1 ? `the ${z.regions} target regions of one sex` : `the ${z.regions} target regions and the remainder`;
  const rows = [
    ['Chain', `${d.info.members.map((m) => m.name).join(', ')}${dropped.length ? `; left out by the cut-off: ${dropped.join(', ')}` : ''}${minor.length ? `; not followed, as in the ICRP’s calculations: ${minor.join(', ')}` : ''}`],
    ['Transfers', `${count(z.transfers, 'transfer')} between compartments and ${count(z.decays, 'decay')} from one member to the next`],
    ['Equations', `${count(z.compartments, 'activity', 'activities')}, and ${z.perGroup === 1 ? 'the number of transformations in' : `${z.perGroup} integrals of activity for`} each of the ${count(z.groups, 'group')} of compartments that share a source region${z.perGroup === 1 ? '' : ` (${(z.perGroup * z.groups).toLocaleString('en')})`}; the doses to ${targets} follow from these`],
    ['Matrix', `${count(z.coefficients, 'coefficient')}: the transfer and decay rates, and the weights of the integrals`],
    ['Runs', n ? `${count(n, 'integration')}${z.perAge > 1 ? ', one for each age and sex: the model differs between the sexes' : ', one for each age at intake'}; over 50 years for adults and to age 70 for children; ${Math.min(n, POOL_SIZE)} at a time on this device` : 'none: no age at intake is ticked'],
  ];
  $('dcSizeBody').replaceChildren(dl(rows));
}

/* External exposure: what Calculate adds up -- the members in equilibrium
   with the parent -- and from which report. */
function renderSizeExternal(d) {
  const chain = d.info.chain, inEq = chain.filter((m, j) => j > 0 && m.ratio > 0), out = chain.filter((m) => m.ratio == null);
  $('dcSizeSum').textContent = `${count(1 + inEq.length, 'nuclide')} with the progeny in equilibrium · ${FGR[d.system]}`;
  const rows = [
    ['Nuclide', `${chain[0].name}: its own photons and electrons, as the report gives a coefficient`],
    ['Progeny', inEq.length ? `${inEq.map((m) => `${m.name} ${sigText(m.ratio)}`).join(', ')} Bq per Bq of ${chain[0].name}, once in equilibrium${d.info.days > 0 ? ` (within 1 % after ${durationText(d.info.days)})` : ''}` : 'none in equilibrium with it'],
    out.length ? ['Not in equilibrium', `${out.map((m) => m.name).join(', ')}: as long-lived as ${chain[0].name} or longer, or formed from one that is`] : null,
    ['Data', d.system === '60' ? 'Federal Guidance Report 12: the adult hermaphrodite phantom, 12 photon energies, ICRP 38 decay data by default'
      : 'Federal Guidance Report 15 (2025): the six phantoms of its reference persons, 13 photon energies, ICRP 107 decay data by default'],
  ].filter(Boolean);
  $('dcSizeBody').replaceChildren(dl(rows));
}

export const AMAD_SIZES = {
  103: [['0.001', '0.001 µm AMTD'], ['0.003', '0.003 µm AMTD'], ['0.01', '0.01 µm AMTD'], ['0.03', '0.03 µm AMTD'], ['0.1', '0.1 µm AMTD'],
    ['0.3', '0.3 µm AMAD'], ['1', '1 µm AMAD (members of the public)'], ['3', '3 µm AMAD'], ['5', '5 µm AMAD (workers)'], ['10', '10 µm AMAD'], ['20', '20 µm AMAD']],
  60: [['0.3', '0.3 µm AMAD'], ['0.5', '0.5 µm AMAD'], ['1', '1 µm AMAD (members of the public)'], ['2', '2 µm AMAD'], ['3', '3 µm AMAD'], ['5', '5 µm AMAD (workers)'], ['10', '10 µm AMAD']],
};
function populateAmad() {
  const sel = $('dcAmad');
  const prev = sel.value || load().amad || '1';
  const sizes = AMAD_SIZES[state.system];
  sel.replaceChildren(...sizes.map(([v, l]) => h('option', { value: v }, l)));
  sel.value = sizes.some(([v]) => v === prev) ? prev : '1';
}

/* ---- running ---------------------------------------------------------------- */
function outputTimes(intakeAges) {
  const tEnd = Math.max(...intakeAges.map(commitment));
  const out = [];
  for (let e = -3; ; e += 1 / 10) {
    const t = 10 ** e;
    if (t >= tEnd) break;
    out.push(+t.toPrecision(6));
  }
  return out;
}

/** The calculation the settings ask for, or null while they ask for none. */
function currentSpec() {
  const e = state.entry, f = currentForm();
  if (!e || !f) return null;
  const spec = { nuclide: e.name, route: route(), ...f.spec, cutoff: Number($('dcCutoff').value) };
  if (spec.route === 'external') delete spec.cutoff; // the whole chain, in equilibrium
  if (!$('dcAmadRow').hidden) spec.amad = Number($('dcAmad').value);
  return spec;
}
/** The same as an address has it (link.js), with the ages and what is under Calculation; null while they ask for none, or for no age. */
export function settingsChoice() {
  const e = state.entry, f = currentForm(), as = ages();
  if (!e || !f || !as.length) return null;
  return {
    system: state.system, decay: state.decay, nuclide: e.name, route: route(), form: f.key, amad: $('dcAmadRow').hidden ? null : Number($('dcAmad').value),
    ages: as, cutoff: Number($('dcCutoff').value), rtol: Number($('dcRtol').value),
  };
}
const choiceKey = (system, spec, decay = '') => JSON.stringify([system, spec, decay || '']);

/** Whether the settings name a radionuclide and a form of it, and nothing is being calculated: Calculate works then, and only then. */
export const settled = () => !state.running && !!currentForm();
const ready = () => { $('dcRun').disabled = !settled(); };

/** The calculation the settings ask for; true once its result is there, false where it has none or another is on. */
let on = null; // the calculation that is on: a promise of its end
export const run = () => (on ? Promise.resolve(false) : (on = solve().finally(() => { on = null; })));
async function solve() {
  const e = state.entry, f = currentForm();
  if (!e || !f) { status('Choose a radionuclide and a form first.', 'error'); return false; }
  const as = ages();
  if (!as.length) { status('Tick at least one age at intake.', 'error'); return false; }
  const spec = currentSpec();
  const system = state.system, decay = state.decay;
  state.running = true;
  $('dcRun').disabled = true;
  $('dcStop').hidden = false;
  status(`Calculating ${e.name}…`);
  progress(0);
  titleProgress('run', 0);
  const t0 = performance.now();
  try {
    // One request per age, to as many workers as there are; the first age's
    // result carries the chain and the models. External exposure takes
    // milliseconds an age: one request.
    const outputs = outputTimes(as), rtol = Number($('dcRtol').value);
    let done = 0;
    const out = spec.route === 'external'
      ? await ask({ type: 'run', system, decay, spec, ages: as }, null, RANK.run)
      : await Promise.all(as.map((age, k) => ask({ type: 'run', system, decay, spec, ages: [age], outputs, rtol, withSystem: k === 0 }, null, RANK.run)
        .then(([o]) => {
          done++;
          status(`Calculating ${e.name}: ${done} of ${as.length} ages done…`);
          progress(done / as.length);
          titleProgress('run', done / as.length);
          return o;
        })));
    state.result = { system, decay, spec, form: f, entry: e, ages: as, rtol, out, amad: spec.amad, when: new Date(), key: choiceKey(system, spec, decay) };
    progress(null);
    const ms = performance.now() - t0;
    status(`${e.name}: done in ${ms < 100 ? `${Math.max(1, Math.round(ms))} ms` : `${(ms / 1000).toFixed(1)} s`}. ${SYSTEM_LABEL[system]}${spec.route === 'external' ? `, external exposure as ${FGR[system]}` : ''}${decay ? `, decay data ${decayLabel(decay, system)}` : ''}.`, 'ok');
    titleProgress('run', null);
    renderAll();
    writeHash();
    save();
    return true;
  } catch (err) {
    progress(null);
    titleProgress('run', null, err.message === 'stopped' ? 'Stopped' : 'Failed');
    status(err.message === 'stopped' ? 'Stopped.' : `Could not calculate: ${err.message}`, err.message === 'stopped' ? '' : 'error');
  } finally {
    state.running = false;
    ready();
    markStale(); // of settings changed meanwhile: its Calculate works from now on
    $('dcStop').hidden = true;
  }
  return false;
}

const TAKEN = { ingestion: 'ingested', inhalation: 'inhaled', injection: 'taken into blood' };
/** What is calculated, as it follows the radionuclide's name: 'inhaled · Type M, 5 µm', 'external exposure · Submersion in air'. */
export const intakeWords = (routeName, label, amad) => (routeName === 'external' ? `external exposure · ${label}`
  : `${TAKEN[routeName]} · ${label}${routeName === 'inhalation' && amad ? `, ${amad} µm` : ''}`);
export const headlineText = (r) => intakeWords(r.spec.route, geometryLabel(r), r.amad);
export function headline(r) {
  return h('div', { class: 'dc-headline' }, h('b', {}, r.entry.name), ` ${headlineText(r)}`,
    h('span', { class: 'dc-tag' }, `ICRP ${r.system}`),
    r.decay ? h('span', { class: 'dc-tag', 'data-decay': r.decay }, `decay data ${decayLabel(r.decay, r.system)}`) : null);
}

/** The settings' decay data, chosen: made first where they must be, then the list of radionuclides. */
export async function chooseDecay(decay) {
  state.decay = decayValid(decay) ? decay : '';
  refreshDecayMenus();
  markStale();
  tell('settings');
  $('dcRun').disabled = true;
  try {
    await ensureDecay(state.decay);
    await loadCatalog(state.system);
  } catch (err) { status(`Could not load the decay data: ${err.message}`, 'error'); }
  save();
}
/** The system, chosen: its decay data and its list of radionuclides. */
export async function chooseSystem(system) {
  state.system = system;
  populateDecay();
  markStale();
  tell('settings');
  $('dcRun').disabled = true;
  try { await loadCatalog(state.system); } catch (err) { status(`Could not load the data: ${err.message}`, 'error'); }
  save();
}

/* Files of ENSDF a visitor opens: their decay data, made, are the settings'. */
export async function openEnsdf(files) {
  const decay = await openRelease(files);
  if (decay) await chooseDecay(decay);
}
/* Forget a release opened: every part of the page lets go of it. */
export async function forgetDecay(decay) {
  const rec = await forgetRelease(decay);
  if (!rec) return;
  tell('forget', decay);
  if (state.decay === decay) await chooseDecay('');
  else refreshDecayMenus();
  status(`${rec.label} is no longer kept in this browser.`, 'ok');
  save();
}

/* ENSDF files dropped anywhere on the page are opened. */
export function setupEnsdfDrop() {
  let depth = 0;
  const files = (ev) => [...(ev.dataTransfer?.types || [])].includes('Files');
  document.body.addEventListener('dragenter', (ev) => { if (!files(ev)) return; depth++; document.body.classList.add('dc-dropping'); ev.preventDefault(); });
  document.body.addEventListener('dragover', (ev) => { if (files(ev)) ev.preventDefault(); });
  document.body.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) document.body.classList.remove('dc-dropping'); });
  document.body.addEventListener('drop', (ev) => {
    depth = 0;
    document.body.classList.remove('dc-dropping');
    if (!ev.dataTransfer?.files.length) return;
    ev.preventDefault();
    openEnsdf(ev.dataTransfer.files);
  });
}

/* A result has come, or has gone: the Coefficients tab, the open tab, and the notices. */
function renderAll() {
  drawTab('coef');
  if (state.tab !== 'coef') drawTab(state.tab);
  markStale();
}

/* ---- links -------------------------------------------------------------------- */
/* The address carries the choices of the last result and the open tab (link.js), and a link with choices sets them and calculates. */
/** A result's choices, as an address has them. */
export const choicesOf = (r) => ({
  system: r.system, nuclide: r.entry.name, route: r.spec.route, form: r.form.key, decay: r.decay, amad: r.amad, ages: r.ages, cutoff: r.spec.cutoff, rtol: r.rtol,
});
export function writeHash() {
  const link = linkOf({ ...(state.result ? choicesOf(state.result) : {}), tab: state.tab });
  history.replaceState(null, '', link ? `#${link}` : location.pathname + location.search);
}
/** The link to the result and the open tab, in full. */
export const resultLink = () => `${location.origin}${location.pathname}#${linkOf({ ...choicesOf(state.result), tab: state.tab })}`;

/* What a file says of the result it is of: rows of [what, text]. */
export const SYSTEM_TEXT = {
  60: 'ICRP 60: the models of Publications 56–71 and the dosimetry of Publication 60, as DCAL holds them (the coefficients of Publication 72)',
  103: 'ICRP 103: Publication 158 and the consultation drafts of its Parts 2 and 3, with the specific absorbed fractions of Publications 133 and 155',
};
const REPORT_TEXT = { 60: 'Federal Guidance Report 12 (1993)', 103: 'Federal Guidance Report 15 (revision of July 2025)' };
export const externalMethod = (system) => `${REPORT_TEXT[system]}: its monoenergetic coefficients for photons and its electron skin doses and bremsstrahlung, added up over each nuclide's radiations (the page's Help: External exposure)`;
export const decayText = (decay, system) => (decay ? `${decayLabel(decay, system)}, made from the decay data sets of that release of ENSDF (the page's Help: Decay data)` : `${decayLabel('', system)}, the system's own`);
export function aboutResult(r) {
  const ext = external(r);
  const size = r.amad ? AMAD_SIZES[r.system].find(([v]) => Number(v) === Number(r.amad))?.[1] || `${r.amad} µm` : null;
  return [
    ['Radionuclide', `${r.entry.name}${r.entry.T ? `, half-life ${halfLife(r.entry.T)}` : ''}`],
    ['System', SYSTEM_TEXT[r.system]],
    ['Decay data', decayText(r.decay, r.system)],
    ['Route', ROUTE_WORD[r.spec.route]],
    [ext ? 'Geometry' : 'Form', r.form.label],
    size ? ['Aerosol size', size] : null,
    ...(ext ? [['Method', externalMethod(r.system)]] : [
      ['Commitment period', '50 years for adults, to age 70 for children'],
      r.system === '103' ? ['Decay chain cut-off', cutoffText(r.spec.cutoff)] : ['Decay chains', 'as Publication 72’s coefficients have them'],
      ['Relative tolerance', r.rtol.toExponential(0).toUpperCase()],
    ]),
    ['Calculated', calculatedAt(r.when)],
    ['Link', `${PAGE}#${linkOf(choicesOf(r))}`],
  ].filter(Boolean);
}
/** What the Model and Decay chain tabs show, in the same words: of a run, or of the choice before any. */
export function aboutShown(s) {
  if (s.run) return aboutResult(s.run);
  return [
    ['Radionuclide', `${s.entry.name}${s.entry.T ? `, half-life ${halfLife(s.entry.T)}` : ''}`],
    ['System', SYSTEM_TEXT[s.system]],
    ['Decay data', decayText(s.decay, s.system)],
    ['Route', ROUTE_WORD[s.spec.route]],
    [s.first?.external ? 'Geometry' : 'Form', s.form.label],
    ['Written', calculatedAt()],
  ];
}
/** A cut-off as the settings' list has it, without the count of nuclides that the list adds. */
export function cutoffText(value) {
  const o = [...$('dcCutoff').options].find((x) => Number(x.value) === Number(value));
  return o ? o.dataset.text ?? o.textContent : String(value);
}

/* The ages ticked and the settings under Calculation, as a link or the last visit has them. */
function setCalculation(c) {
  if (Array.isArray(c.ages)) for (const i of $('dcAges').querySelectorAll('input')) i.checked = c.ages.includes(Number(i.value));
  if (c.cutoff) $('dcCutoff').value = c.cutoff;
  if (c.rtol) $('dcRtol').value = c.rtol;
}
/* Set the panel from a link's choices and calculate. */
export async function applyChoices(c, runIt) {
  const decay = decayValid(c.decay) ? c.decay || '' : '';
  if (((c.system === '60' || c.system === '103') && c.system !== state.system) || decay !== state.decay) {
    if (c.system === '60' || c.system === '103') state.system = c.system;
    state.decay = decay;
    radio('dcSystem', state.system).checked = true;
    populateDecay();
    state.result = null;
    renderAll();
    await ensureDecay(state.decay);
    await loadCatalog(state.system);
  }
  setCalculation(c);
  if (c.nuclide) { $('dcNuclide').value = c.nuclide; nuclideChanged(); }
  if (c.route) { const r = radio('dcRoute', c.route); if (r && !r.disabled) r.checked = true; }
  populateForms(c.form || undefined);
  if (c.amad && [...$('dcAmad').options].some((o) => o.value === c.amad)) $('dcAmad').value = c.amad;
  if (!runIt || !state.entry) return;
  // A calculation still on gives way: two at once would leave the one that ends last.
  if (on) { stopRank(RANK.run); await on; }
  run();
}

/* ---- kept between visits ------------------------------------------------------- */
part({
  saved: () => ({
    system: state.system, decay: state.decay, nuclide: $('dcNuclide').value.trim(), route: route(), form: $('dcForm').value, amad: $('dcAmad').value,
    ages: [...$('dcAges').querySelectorAll('input:checked')].map((i) => Number(i.value)), cutoff: $('dcCutoff').value, rtol: $('dcRtol').value,
  }),
  // The system is set before this, and the form and the aerosol size after it, with the list of radionuclides (ui.js).
  restore(kept) {
    state.decay = decayValid(kept.decay) ? kept.decay || '' : '';
    populateDecay();
    if (kept.nuclide) $('dcNuclide').value = kept.nuclide;
    if (kept.route) { const r = radio('dcRoute', kept.route); if (r) r.checked = true; }
    setCalculation(kept);
  },
  decayMenu: populateDecay,
});
