/*
  dose_coefficients.html: the Radon at home tab.

  Effective dose per exposure to radon or thoron and their progeny in a home
  (radon.js, ICRP 103): the inhalations run once per gas in the workers; the
  aerosol, the equilibrium factor and the exposure only recombine them. The
  tab has its own choice of decay data.

  The numbers typed are used while each is one the field can have; where a
  field has none, the last it had stays in use, and the tab says so. Each gas
  has its own, but for the hours, whichever decay data are chosen.
*/
import { $, h, rowHead, checked, state, part, drawTab, drawOpen, save, status, progress, sci, supText, noteList, unitSpan } from './ui-base.js';
import { ask, RANK } from './ui-pool.js';
import { decayLabel, decayValid, decayOptions, ensureDecay, archiveChosen } from './ui-decay.js';
import { fieldValue, fieldLimits } from './ui-fields.js';
import { calculatedAt } from './ui-save.js';
import { AGES, AGE_LABEL } from './tissues.js';
import { radonDoses, radonAssemble, radonJobText, KINDS as RADON_KINDS, MODE_LABEL, PAE_PER_BQ, EEC_J_PER_BQ, MJ_PER_WLM } from './radon.js';

/* The coefficients that have come, by gas and decay data, and the publication's values, which come before any; the one being calculated and how far it is; the failures; the tab's decay data. */
const RADON = { co: {}, inputs: null, running: null, progress: null, error: {}, decay: '' };
/* The numbers in use, by field: what is typed, where it is one the field can have. */
const FIELDS = { dcRadonFp: 'fp', dcRadonFpn: 'fpn', dcRadonF: 'F', dcRadonC: 'C', dcRadonHours: 'hours' };
const HOURS = 7000; // a year at home, as the ICRP takes it
const used = { fp: 0, fpn: 0, F: 0.4, C: 300, hours: HOURS };
let shownKind = null; // the gas whose numbers the fields hold
const typed = {}; // those of the other, for when it is shown again
const radonKind = () => checked('dcRadonKind', 'radon');
// Results are kept per gas and decay data (the tab's own choice, ICRP 107 or a release of ENSDF).
const radonKey = (kind) => `${kind}|${RADON.decay}`;
function populateRadonDecay() {
  if (!decayValid(RADON.decay)) RADON.decay = '';
  $('dcRadonDecay').replaceChildren(...decayOptions('103', RADON.decay));
  $('dcRadonDecay').value = RADON.decay;
}
/* The tab's decay data, chosen: made first where they must be. */
export async function chooseRadonDecay(sel) {
  if (archiveChosen(sel, RADON.decay)) return;
  RADON.decay = decayValid(sel.value) ? sel.value : '';
  save();
  try { await ensureDecay(RADON.decay); } catch (err) { status(`Could not make the decay data: ${err.message}`, 'error'); }
  drawTab('radon');
}
const set = (id, v) => { $(id).value = v; $(id).removeAttribute('aria-invalid'); used[FIELDS[id]] = v; };
/* The fields as Publication 158 has them for the gas; the hours stay as they are typed, or where that is no number as they are in use. */
function radonDefaults(kind) {
  const A = RADON.inputs?.aerosol[kind];
  if (!A) return;
  if ($('dcRadonHours').hasAttribute('aria-invalid')) set('dcRadonHours', used.hours);
  set('dcRadonFp', A.fp);
  set('dcRadonFpn', A.modes.find((m) => m.mode === 'n').fpi);
  if (A.F != null) set('dcRadonF', A.F);
  // Radon: the upper reference level for homes (Publication 158 para 536);
  // thoron: an example EEC.
  set('dcRadonC', kind === 'radon' ? 300 : 1);
  $('dcRadonSaid').textContent = '';
}
/* The other gas: its numbers, as they were when it was last shown, or the publication's. */
function showGas(kind) {
  const { hours, ...own } = used;
  if (shownKind) typed[shownKind] = own;
  shownKind = kind;
  radonDefaults(kind);
  for (const [id, name] of Object.entries(FIELDS)) if (typed[kind] && name in typed[kind]) set(id, typed[kind][name]);
}
/** A number typed (left: and its field left): in use where it is one the field can have. */
export function radonTyped(el, left) {
  const v = fieldValue(el, left), name = FIELDS[el.id];
  if (v !== null && Number.isFinite(v)) { used[name] = v; $('dcRadonSaid').textContent = ''; }
  else if (left) {
    el.setAttribute('aria-invalid', 'true');
    const what = el.closest('label').querySelector('span').textContent;
    $('dcRadonSaid').textContent = `${what}: ${el.value.trim() ? `“${el.value.trim()}” is not a number ${fieldLimits(el)}` : 'nothing is typed'}. The results are for ${used[name]}.`;
  }
  drawTab('radon');
}
/* The button that puts them back, and the hours. */
export function radonReset() {
  radonDefaults(radonKind());
  set('dcRadonHours', HOURS);
  drawTab('radon');
}
/* After a failure: once more. */
export function radonRetry() {
  delete RADON.error[radonKey(radonKind())];
  drawTab('radon');
}
async function ensureRadon(kind) {
  // After a failure, only the Try again button starts it again.
  const key = radonKey(kind), decay = RADON.decay;
  if (RADON.co[key] || RADON.running || RADON.error[key]) return;
  RADON.running = key;
  try { await ensureDecay(decay); } catch (err) { RADON.running = null; RADON.error[key] = err.message; drawTab('radon'); return; }
  const name = kind === 'radon' ? 'radon' : 'thoron';
  status(`Calculating the doses per exposure to ${name} in a home…`);
  progress(0);
  try {
    // The plan from one worker, then its inhalations in the pool, in parallel.
    const plan = await ask({ type: 'radon-plan', kind, decay }, null, RANK.radon);
    RADON.inputs = plan.inputs;
    drawOpen('radon');
    let done = 0;
    const values = await Promise.all(plan.jobs.map((job) => ask({ type: 'radon-job', job, decay }, null, RANK.radon).then((v) => {
      RADON.progress = { done: ++done, total: plan.jobs.length, text: radonJobText(job, plan.ages) };
      status(`${name[0].toUpperCase()}${name.slice(1)} at home: ${done} of ${plan.jobs.length} inhalations…`);
      progress(done / plan.jobs.length);
      if (state.tab === 'radon' && !RADON.co[key]) drawTab('radon');
      return v;
    })));
    RADON.co[key] = { ...radonAssemble(plan, values), inputs: plan.inputs, decay };
    status(`${name[0].toUpperCase()}${name.slice(1)} at home: done. ICRP 103 system (Publication 158, Section 32), decay data ${decayLabel(decay, '103')}.`, 'ok');
  } catch (err) {
    RADON.error[key] = err.message;
    status(`Could not calculate ${name}: ${err.message}`, 'error');
  } finally {
    RADON.running = null;
    RADON.progress = null;
    progress(null);
    drawOpen('radon');
  }
}
function renderRadon() {
  const kind = radonKind();
  const radon = kind === 'radon';
  $('dcRadonFLabel').hidden = !radon;
  $('dcRadonCLabel').replaceChildren(...supText(radon ? 'Radon concentration, Bq m⁻³' : 'Thoron progeny, EEC, Bq m⁻³'));
  const box = $('dcRadon');
  const key = radonKey(kind);
  const co = RADON.co[key];
  $('dcRadonSave').hidden = !co;
  if (shownKind !== kind && RADON.inputs) showGas(kind);
  if (!co && RADON.error[key]) {
    box.replaceChildren(...radonContext(kind), h('p', { class: 'dc-muted' }, `The calculation failed: ${RADON.error[key]}`),
      h('button', { type: 'button', class: 'dc-btn secondary', 'data-on-click': 'dc:radonRetry' }, 'Try again'));
    return;
  }
  if (!co) {
    const p = RADON.running === key ? RADON.progress : null;
    box.replaceChildren(...radonContext(kind), h('p', { class: 'dc-muted' }, RADON.running && RADON.running !== key
      ? 'Waiting for the other calculation to finish…'
      : `Calculating the inhalations${p ? `: ${p.text} (${p.done} of ${p.total})` : '…'} This is done once, in parallel on the device’s cores: seconds on a desktop computer.`));
    ensureRadon(kind);
    return;
  }
  const { fp, fpn, F, C, hours, r, rec, eec, annual, annualRec } = radonResult(kind);
  const g3 = (x) => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2));
  const head = radon
    ? ['Age', 'Progeny, mSv per mJ h m⁻³', 'Progeny, nSv per Bq h m⁻³ EEC', 'Progeny, mSv per WLM', 'Gas, mSv per Bq h m⁻³', `Gas and progeny at F = ${F}, mSv per Bq h m⁻³`, 'Gas and progeny, mSv per mJ h m⁻³', `Year at ${C} Bq m⁻³, ${hours} h: mSv`]
    : ['Age', 'Progeny, mSv per mJ h m⁻³', 'Progeny, nSv per Bq h m⁻³ EEC', 'Progeny, mSv per WLM', 'Thoron gas alone, mSv per Bq h m⁻³', `Year at ${C} Bq m⁻³ EEC, ${hours} h: mSv`];
  const rows = AGES.map((age, a) => (radon
    ? [AGE_LABEL[age], g3(r.progeny[a]), g3(r.perEEC[a] * 1e9), g3(r.perWLM[a]), sci(r.gas[a] * 1e3, 2), sci(r.total[a] * 1e3, 2), g3(r.totalPerPAE[a]), g3(annual[a])]
    : [AGE_LABEL[age], g3(r.progeny[a]), g3(r.perEEC[a] * 1e9), g3(r.perWLM[a]), sci(r.gas[a] * 1e3, 2), g3(annual[a])]));
  const weights = [fp, (1 - fp) * fpn, (1 - fp) * (1 - fpn)];
  const K = RADON_KINDS[kind];
  return box.replaceChildren(
    ...radonContext(kind),
    h('h3', { class: 'dc-h3' }, 'Effective dose per exposure', unitSpan(`f_p ${fp}, f_pn ${fpn}${radon ? `, F ${F}` : ''}; breathing at home, Tables 2.1 and 2.2`)),
    h('div', { class: 'dc-table-wrap' }, h('table', { class: 'dc-table dc-radon-main', 'aria-label': 'Effective dose per exposure' },
      h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: i ? '' : 'text' }, ...supText(t))))),
      h('tbody', {}, rows.map((cells) => h('tr', {}, cells.map((c, i) => (i ? h('td', { class: i === (radon ? 7 : 5) ? 'big' : null }, ...supText(c)) : rowHead({}, c))))),
        h('tr', { class: 'sum' }, rowHead({}, 'ICRP recommendation, all ages'), h('td', {}, String(rec)), h('td', {}, g3(rec * eec * 1e9)), h('td', {}, g3(rec * MJ_PER_WLM)),
          ...(radon ? [h('td', {}, '–'), h('td', {}, sci(rec * eec * F * 1e3, 2)), h('td', {}, String(rec))] : [h('td', {}, '–')]), h('td', { class: 'big' }, g3(annualRec)))))),
    h('h3', { class: 'dc-h3' }, 'By aerosol mode', unitSpan('mSv per mJ h m⁻³; E = f_p · unattached + (1 − f_p) [f_pn · nucleation + (1 − f_pn) · accumulation]')),
    h('div', { class: 'dc-table-wrap' }, h('table', { class: 'dc-table', 'aria-label': 'Effective dose by aerosol mode' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Age'), h('th', {}, `Unattached (weight ${+weights[0].toFixed(3)})`), h('th', {}, `Nucleation (${+weights[1].toFixed(3)})`),
        h('th', {}, `Accumulation (${+weights[2].toFixed(3)})`), h('th', {}, 'E, progeny'), h('th', {}, ...supText('Breathing rate, m³ h⁻¹')))),
      h('tbody', {}, AGES.map((age, a) => h('tr', {}, rowHead({}, AGE_LABEL[age]), h('td', {}, g3(r.D.u[a])), h('td', {}, g3(r.D.n[a])), h('td', {}, g3(r.D.a[a])),
        h('td', { class: 'big' }, g3(r.progeny[a])), h('td', {}, r.breathing[a].toFixed(3))))))),
    h('h3', { class: 'dc-h3' }, 'Each progeny nuclide in each mode', unitSpan('effective dose coefficient e, Sv per Bq inhaled (Annex C, Table C.8)')),
    h('div', { class: 'dc-table-wrap' }, h('table', { class: 'dc-table', 'aria-label': 'Each progeny nuclide in each mode' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Nuclide'), h('th', { class: 'text' }, 'Mode'), AGES.map((age) => h('th', {}, AGE_LABEL[age])))),
      h('tbody', {}, K.progeny.flatMap((nuc) => Object.entries(co.e[nuc] || {}).map(([mode, e]) => h('tr', {}, rowHead({}, nuc), rowHead({ class: 'text' }, MODE_LABEL[mode]),
        e.map((x) => h('td', {}, sci(x, 2))))))))),
    noteList(radonNotes(kind, co, r)),
  );
}
/* The doses for the numbers in use: per exposure (radonDoses), and of a year, mSv: the exposure (Bq h m^-3 of the gas,
   or of the progeny's EEC for thoron) times the dose per exposure, and the same with the ICRP's recommended coefficient. */
function radonResult(kind) {
  const radon = kind === 'radon', co = RADON.co[radonKey(kind)];
  const { fp, fpn, C, hours } = used, F = radon ? used.F : null;
  const r = radonDoses({ radon: co.inputs }, co, { fp, fpn, F });
  const rec = co.inputs.recommended[kind], eec = EEC_J_PER_BQ[kind];
  return {
    fp, fpn, F, C, hours, r, rec, eec, co,
    annual: (radon ? r.total : r.perEEC).map((x) => x * C * hours * 1e3),
    annualRec: rec * C * (radon ? F : 1) * hours * eec * 1e3,
  };
}
/* The tab's tables, for a file or the clipboard. */
function radonTables() {
  const kind = radonKind(), radon = kind === 'radon';
  if (!RADON.co[radonKey(kind)]) return null;
  const { fp, fpn, F, C, hours, r, rec, eec, co, annual, annualRec } = radonResult(kind);
  const gas = radon ? 'Radon' : 'Thoron';
  return {
    file: `dose-${kind}-at-home`,
    about: [
      ['What', `${gas} and its progeny in a home: effective dose per exposure`], ['Calculated', calculatedAt()],
      ['Method', 'ICRP Publication 158, Section 32 and Annex C, with the method of Publication 137, Annex A'],
      ['Decay data', decayLabel(RADON.decay, '103')], ['Unattached fraction fp', fp], ['Nucleation share of the attached, fpn', fpn],
      ...(radon ? [['Equilibrium factor F', F]] : []), [radon ? 'Radon concentration, Bq/m3' : 'Thoron progeny, EEC, Bq/m3', C], ['Hours a year at home', hours],
    ],
    sheets: [
      { name: 'Dose per exposure', widths: [30, 22], head: ['Age', 'Progeny, mSv per mJ h/m3', 'Progeny, mSv per Bq h/m3 of EEC', 'Progeny, mSv per WLM', `${gas} gas, mSv per Bq h/m3`,
        ...(radon ? ['Gas and progeny, mSv per Bq h/m3 of gas', 'Gas and progeny, mSv per mJ h/m3'] : []), 'Dose of a year, mSv'],
      rows: [...AGES.map((age, a) => [AGE_LABEL[age], r.progeny[a], r.perEEC[a] * 1e3, r.perWLM[a], r.gas[a] * 1e3, ...(radon ? [r.total[a] * 1e3, r.totalPerPAE[a]] : []), annual[a]]),
        ['ICRP recommendation, all ages', rec, rec * eec * 1e3, rec * MJ_PER_WLM, null, ...(radon ? [rec * eec * F * 1e3, rec] : []), annualRec]] },
      { name: 'By aerosol mode', widths: [14, 24], head: ['Age', 'Unattached, mSv per mJ h/m3', 'Nucleation, mSv per mJ h/m3', 'Accumulation, mSv per mJ h/m3', 'Progeny, mSv per mJ h/m3', 'Breathing rate, m3/h'],
        rows: AGES.map((age, a) => [AGE_LABEL[age], r.D.u[a], r.D.n[a], r.D.a[a], r.progeny[a], r.breathing[a]]) },
      { name: 'Each nuclide', widths: [12, 16, 14], freeze: 2, head: ['Nuclide', 'Mode', ...AGES.map((age) => `e, ${AGE_LABEL[age]} (Sv/Bq inhaled)`)],
        rows: RADON_KINDS[kind].progeny.flatMap((nuc) => Object.entries(co.e[nuc] || {}).map(([mode, e]) => [nuc, MODE_LABEL[mode], ...e])) },
    ],
  };
}
function radonContext(kind) {
  const p = (...kids) => h('p', { class: 'dc-formula' }, ...kids.flatMap(supText));
  return [
    h('h3', { class: 'dc-h3' }, kind === 'radon' ? 'Radon and its progeny in a home' : 'Thoron and its progeny in a home'),
    p(kind === 'radon'
      ? 'Radon (²²²Rn) seeps from the ground into houses. Breathing it, most of the dose comes not from the gas, which is mostly breathed out again, but from its short-lived progeny ²¹⁸Po, ²¹⁴Pb and ²¹⁴Bi (with ²¹⁴Po), which are metals: they stick to the aerosol in the air or stay as tiny unattached clusters, deposit in the airways, and irradiate the bronchial epithelium with alpha particles. Their dose is reckoned per exposure, the potential alpha energy concentration of the progeny (PAEC) times the time spent in it, in mJ h m⁻³; the working level month (WLM) is 3.54 mJ h m⁻³. A measured radon gas concentration gives the progeny’s equilibrium equivalent concentration (EEC) through the equilibrium factor F, typically 0.4 indoors.'
      : 'Thoron (²²⁰Rn) comes from building materials and soil; with a half-life of 56 s it hardly spreads from where it is released, so its gas concentration varies across a room and no reference equilibrium factor is used. The dose comes from its progeny ²¹²Pb (10.6 h) and ²¹²Bi, measured as their equilibrium equivalent concentration (EEC); 1 Bq m⁻³ of EEC is 7.56 × 10⁻⁵ mJ m⁻³ of potential alpha energy.'),
    h('p', { class: 'dc-muted' }, RADON.decay
      ? `Decay data: ${decayLabel(RADON.decay, '103')}, made on this site from ENSDF (Help: “Decay data”); Publication 158’s values are of ICRP 107.`
      : 'Decay data: ICRP 107, as Publication 158’s values.'),
    p('The calculation follows Publication 158 (Section 32, Annex C) with the method of Publication 137 (Annex A): each progeny nuclide inhaled in each mode of the home aerosol — unattached (1 nm), nucleation (', kind === 'radon' ? '30' : '40', ' nm) and accumulation (200 nm), the attached modes growing in the humid airways — is calculated here as an inhalation with the deposition of Table C.1', kind === 'radon' ? '' : ' (for the accumulation mode’s narrower spread, which the table lacks, derived from it by the deposition model of Publication 66)', ', the absorption of Table 32.1 and its element’s systemic model; the modes are combined per unit potential alpha energy with the progeny’s activity ratios, and weighted by the unattached fraction f_p and the nucleation share f_pn of Table 32.2, which you can change above.'),
  ];
}
function radonNotes(kind, co, r) {
  const radon = kind === 'radon';
  const K = RADON_KINDS[kind];
  return [
    `Per mode, the dose per unit potential alpha energy exposure is B Σ r e / Σ r ε: the mean breathing rate at home B (the ventilation rates of sleep, sitting and light exercise, Table 2.1, over the hours spent at each at home, Table 2.2; Table 32.3 prints these to two figures), and for each nuclide its activity ratio r (${radon ? 'unattached 1 : 0.1 : 0, attached 1 : 0.75 : 0.6 for ²¹⁸Po : ²¹⁴Pb : ²¹⁴Bi' : 'unattached 1 : 0, attached 1 : 0.25 for ²¹²Pb : ²¹²Bi'}, Publication 137 paras A80–A81), its dose coefficient e and its potential alpha energy per becquerel ε (${K.progeny.map((n) => `${n} ${sci(PAE_PER_BQ[n], 2)} J`).join(', ')}; Table A.1).`,
    `The gas: its dose coefficient per becquerel inhaled (${sci(co.gas[co.gas.length - 1], 2)} Sv for the adult, the radon model) times the rate at which lung air is breathed out, λ, and the volume of lung air, V, over 24 h (Annex C para C 18). V is the adult male’s 3.858 L (Publication 137) scaled to the other ages and the female by the functional residual capacity, as the note to Table C.3 says (the table prints it to two figures), and averaged over the sexes.${radon ? ` With the values above the gas gives ${(100 * r.gas[r.gas.length - 1] / r.total[r.total.length - 1]).toFixed(1)} % of the adult’s dose.` : ' Thoron gas varies across a room, so its dose is shown per unit gas concentration, apart from the progeny.'}`,
    'The dose per exposure hardly depends on age (Publication 158 para 528): children breathe less, which lowers the intake, but their smaller airways and lungs take more dose per unit deposited.',
    radon
      ? 'The ICRP recommends one rounded coefficient for every age, 3 mSv per mJ h m⁻³ (about 10 mSv per WLM; 6.7 × 10⁻⁶ mSv per Bq h m⁻³ of radon gas at F = 0.4), the value for workers, between the calculated 3–4 and the 2.5 that epidemiology of the general public gives (paras 532–536); 300 Bq m⁻³ for 7000 hours a year at F = 0.4 gives 14 mSv with it.'
      : 'The ICRP recommends 1 mSv per mJ h m⁻³ for thoron progeny at every age (about 4 mSv per WLM, about 80 nSv per Bq h m⁻³ of EEC; para 537).',
    radon
      ? 'More unattached progeny (a higher f_p, clean air with few particles) raise the dose per exposure; without a nucleation mode (f_pn = 0) it falls by about 20 % (Table C.9).'
      : 'Table C.1 gives the deposition of the 200 nm accumulation mode for radon progeny’s spread (σg = 2.0) only. For thoron progeny’s narrower one (σg = 1.8) the page takes that row times the ratio of the two spreads’ deposition by the deposition model of Publication 66, which reproduces Table C.1 to 0.4 %: 4–9 % less in the bronchi, bronchioles and alveoli, 11–15 % less in the nose and throat.',
    radon ? 'Each chain is followed to ²¹⁰Pb, which with its own progeny adds less than 0.01 %.' : 'The progeny of ²¹²Bi, ²¹²Po and ²⁰⁸Tl, decay where they are formed within minutes.',
  ];
}

part({
  tab: 'radon',
  draw: renderRadon,
  tables: radonTables,
  saved: () => ({ radonDecay: RADON.decay }),
  restore(kept) { RADON.decay = decayValid(kept.radonDecay) ? kept.radonDecay || '' : ''; populateRadonDecay(); },
  decayMenu: populateRadonDecay,
  forget(decay) { if (RADON.decay === decay) RADON.decay = ''; },
});
