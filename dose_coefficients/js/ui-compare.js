/*
  dose_coefficients.html: the Compare tab.

  Calculations side by side. The list starts with what the settings on the
  left ask for, and what goes beside it is one press each: the same in the
  other system, its other forms or geometries, the other routes, other
  aerosol sizes, other decay data -- or whatever the settings ask for next.
  One of them is the reference, and the others' coefficients have their ratio
  to it under them, at every age, and below at one age for every tissue. The
  columns that say what a calculation is are those in which the list differs;
  what they all share is said once, over the table.

  A calculation the page has as its result is taken from it; the others are
  calculated by the page's workers (ui-pool.js), after a single calculation
  and before radon at home and a batch, the doses alone. External exposure is
  a dose rate per unit concentration and not a dose per intake, so the list
  is one table for each unit there is in it, each with a reference of its own.
*/
import { $, h, rowHead, state, part, drawTab, drawOpen, afterPress, sci, listText, count, ageLabel, rateOf, rateUnit, supText } from './ui-base.js';
import { ask, stopRank, RANK } from './ui-pool.js';
import { DECAY, decayLabel, ensureDecay } from './ui-decay.js';
import { catalogOf, aerosolOf, AMAD_SIZES, settingsChoice, choicesOf, intakeWords, cutoffText, SYSTEM_TEXT, ROUTE_WORD } from './ui-settings.js';
import { calculatedAt } from './ui-save.js';
import { plain } from './numbers.js';
import { linkOf } from './link.js';
import { nearestForm, shortNames } from './forms.js';
import { AGES, TISSUE_ROWS } from './tissues.js';

const L = { rows: [], ref: new Map(), age: 7300, seq: 0, running: 0 }; // ref: each table's reference, by its unit (perOf)
const ROUTES = ['ingestion', 'inhalation', 'injection'];

/* ---- a calculation of the list ----------------------------------------------------- */
/* A choice is what an address says of a calculation (link.js); two are the same calculation whatever the ages. */
const keyOf = (c) => JSON.stringify([c.system, c.decay || '', c.nuclide, c.route, c.form, c.amad ? Number(c.amad) : null,
  c.system === '103' && c.route !== 'external' ? Number(c.cutoff) : null, c.route === 'external' ? null : Number(c.rtol)]);
const inList = (c) => L.rows.find((r) => r.key === keyOf(c));
const perOf = (r) => (r.choice.route !== 'external' ? null : r.choice.form === 'surface' ? 'm2' : 'm3');
/* The tables' units, in the order they came, and the reference of each: the row chosen, or its first. */
const unitsThere = () => [...new Set(L.rows.map(perOf))];
const referenceOf = (per) => { const rows = L.rows.filter((r) => perOf(r) === per); return rows.find((r) => r.id === L.ref.get(per)) || rows[0] || null; };
const TABLE = { null: 'Intakes', m2: 'External exposure from the ground', m3: 'External exposure in air, water or soil' };

/** A choice as a row of the list, with its entry and form of the catalogue (`near`: the form to come nearest to, where the choice names none); throws where the system has it not. */
async function rowOf({ near, ...choice }) {
  await ensureDecay(choice.decay);
  const cat = await catalogOf(choice.system, choice.decay);
  const entry = cat.nuclides.find((n) => n.name === choice.nuclide);
  if (!entry) throw new Error(`${choice.nuclide} is not in the ICRP ${choice.system} system${choice.decay ? ` with ${decayLabel(choice.decay, choice.system)}` : ''}`);
  const forms = entry[choice.route] || [];
  const form = choice.form ? forms.find((f) => f.key === choice.form) : nearestForm(near, forms, choice.route)?.form;
  if (!form) throw new Error(`the ICRP ${choice.system} system has no ${ROUTE_WORD[choice.route]} of ${choice.nuclide}${choice.form ? ' in that form' : ''}`);
  const sized = aerosolOf(choice.system, choice.route, form);
  const sizes = AMAD_SIZES[choice.system].map(([v]) => Number(v));
  const full = { ...choice, form: form.key, amad: !sized ? null : sizes.includes(Number(choice.amad)) ? Number(choice.amad) : 1,
    ages: choice.route === 'external' && choice.system === '60' ? [7300] : choice.ages };
  return { id: ++L.seq, key: keyOf(full), choice: full, entry, form, out: new Map(), error: null, left: 0 };
}
/* What the page's result has of a row's ages. */
function takeResult(row) {
  const r = state.result;
  if (r && keyOf(choicesOf(r)) === row.key) for (const o of r.out) row.out.set(o.age, o);
}
function calculate(row) {
  const c = row.choice, spec = { nuclide: c.nuclide, route: c.route, ...row.form.spec };
  if (c.route !== 'external') spec.cutoff = Number(c.cutoff);
  if (c.amad) spec.amad = Number(c.amad);
  const todo = c.ages.filter((a) => !row.out.has(a));
  const jobs = c.route === 'external' ? (todo.length ? [todo] : []) : todo.map((a) => [a]);
  for (const ages of jobs) {
    row.left++;
    L.running++;
    ask({ type: 'run', system: c.system, decay: c.decay, spec, ages, rtol: Number(c.rtol), withSystem: false, lean: true }, null, RANK.compare)
      .then((outs) => outs.forEach((o, k) => row.out.set(ages[k], o)), (err) => { row.error ||= err.message === 'stopped' ? 'stopped' : err.message; })
      .finally(() => { row.left--; L.running--; drawSoon(); });
  }
}
let drawTimer = 0;
const drawList = () => drawOpen('compare');
function drawSoon() { if (!drawTimer) drawTimer = setTimeout(() => { drawTimer = 0; afterPress(drawList); }, L.running ? 150 : 0); }

/* ---- what can be added ------------------------------------------------------------------ */
const decaysAtHand = () => ['', ...DECAY.releases.map((r) => `ensdf:${r.id}`), ...DECAY.opened.map((r) => `open:${r.key}`)];
const ofNuclide = (c) => state.catalogs[`${c.system}|${c.decay || ''}`]?.nuclides.find((n) => n.name === c.nuclide);
/* The kinds of calculation that can go beside one, in words, each with the
   choices it stands for, those in the list left out. The other system's form,
   the nearest to this one's, is found when it is asked for: its catalogue may
   not have come yet. */
function additions(b) {
  const out = [], entry = ofNuclide(b), ext = b.route === 'external';
  const offer = (kind, text, choices) => { const fresh = choices.filter((c) => !inList(c)); if (fresh.length) out.push({ kind, text: text(fresh), choices: fresh }); };
  const other = b.system === '60' ? '103' : '60', forms = entry?.[b.route] || [], form = forms.find((f) => f.key === b.form);
  if (form && !(other === '60' && b.route === 'injection') && !L.rows.some((r) => r.choice.system === other && r.choice.nuclide === b.nuclide && r.choice.route === b.route && (r.choice.decay || '') === (b.decay || '')
    && (!ext || r.choice.form === b.form))) {
    out.push({ kind: 'system', text: `the same in the ICRP ${other} system${ext || b.route === 'injection' ? '' : ', in the form nearest to it'}`, choices: [ext ? { ...b, system: other } : { ...b, system: other, form: null, near: form }] });
  }
  offer('forms', (n) => (ext ? `the other ${count(n.length, 'geometry', 'geometries')}` : n.length === 1 ? `its other form: ${forms.find((f) => f.key === n[0].form).label}` : `its ${n.length} other forms`),
    forms.filter((f) => f.key !== b.form).map((f) => ({ ...b, form: f.key, amad: aerosolOf(b.system, b.route, f) ? b.amad || 1 : null })));
  if (!ext) {
    offer('routes', (n) => `by ${listText(n.map((c) => ROUTE_WORD[c.route]))}`, ROUTES.filter((r) => r !== b.route && entry?.[r]?.length)
      .map((r) => { const f = entry[r].find((x) => x.default) || entry[r][0]; return { ...b, route: r, form: f.key, amad: aerosolOf(b.system, r, f) ? 1 : null }; }));
  }
  if (form && aerosolOf(b.system, b.route, form)) {
    const sizes = AMAD_SIZES[b.system].map(([v]) => Number(v)).filter((v) => v >= 0.3);
    offer('sizes', (n) => `with an aerosol of ${listText(n.map((c) => String(c.amad)))} µm`, sizes.filter((v) => v !== Number(b.amad)).map((amad) => ({ ...b, amad })));
  }
  for (const decay of decaysAtHand()) if (decay !== (b.decay || '')) offer(`decay:${decay}`, () => `with the decay data ${decayLabel(decay, b.system)}`, [{ ...b, decay }]);
  return out;
}
/* A calculation in words; `brief` with its form's name cut short where that still tells it from the radionuclide's other forms. */
function wordsOf(c, brief) {
  const forms = ofNuclide(c)?.[c.route] || [], label = forms.find((f) => f.key === c.form)?.label || c.form;
  return `${c.nuclide} ${intakeWords(c.route, (brief && shortNames(forms.map((f) => f.label)).get(label)) || label, c.amad)}, ICRP ${c.system}`;
}
/* What the settings on the left ask for, if it is not in the list: [its choice, in words]. */
function fromSettings() {
  const c = settingsChoice();
  return c && !inList(c) ? c : null;
}

/** Calculations added to the list: `kind` one of the additions' beside the reference of the table of the unit `per`, or 'settings' for what the settings ask for; `byKey` where a key asked. */
export async function compareAdd(kind, per = null, byKey = false) {
  const said = $('dcCompareSaid'), first = !L.rows.length;
  said.textContent = '';
  try {
    const b = first ? settingsChoice() : referenceOf(per)?.choice;
    let choices = [];
    if (kind === 'settings') choices = [settingsChoice()].filter(Boolean);
    else if (b) choices = [...(first ? [b] : []), ...(additions(b).find((a) => a.kind === kind)?.choices || [])];
    const failed = [];
    for (const c of choices) {
      try {
        const row = await rowOf(c);
        if (L.rows.some((r) => r.key === row.key)) continue;
        takeResult(row);
        L.rows.push(row);
        calculate(row);
      } catch (err) { failed.push(err.message); }
    }
    if (failed.length) said.textContent = `Not added: ${failed.join('; ')}.`;
  } catch (err) { said.textContent = `Not added: ${err.message}.`; }
  drawTab('compare');
  // What was pressed can have gone, the first steps or the Add of what is in the list now: the keyboard to what was added.
  if (byKey && !document.activeElement?.closest('a, button, input, select, textarea')?.getClientRects().length) $('dcCompareTables').querySelector(`input[value="${L.rows[L.rows.length - 1]?.id}"]`)?.focus();
}
export function compareRemove(id) {
  const at = L.rows.findIndex((r) => r.id === id);
  if (at < 0) return;
  L.rows.splice(at, 1);
  $('dcCompareSaid').textContent = '';
  drawTab('compare');
  // The keyboard to the row that took its place, or what is there when none is left.
  ($('dcCompareTables').querySelectorAll('[data-on-click="dc:compareRemove"]')[Math.min(at, L.rows.length - 1)] || $('dcCompareStart').querySelector('button'))?.focus();
}
export function compareClear(byKey = false) {
  stopRank(RANK.compare);
  L.rows = [];
  L.ref.clear();
  $('dcCompareSaid').textContent = '';
  drawTab('compare');
  if (byKey) $('dcCompareStart').querySelector('button')?.focus();
}
export function compareReference(id) {
  const row = L.rows.find((r) => r.id === id);
  if (!row) return;
  L.ref.set(perOf(row), id);
  drawTab('compare');
  $('dcCompareTables').querySelector(`input[value="${id}"]`)?.focus();
}
export const compareStop = () => stopRank(RANK.compare);

/* ---- what a row says ---------------------------------------------------------------------- */
/* Each thing a calculation can differ in: its heading (that of external exposure where another), its value, by which two are told apart, and its text. */
const COLUMNS = [
  { is: 'system', head: 'System', value: (c) => c.system, text: (c) => `ICRP ${c.system}` },
  { is: 'route', head: 'Route', value: (c) => c.route, text: (c) => ROUTE_WORD[c.route] },
  { is: 'form', head: 'Form', ext: 'Geometry', value: (c) => c.form, text: (c, r) => r.form.label },
  { is: 'amad', head: 'Aerosol', value: (c) => c.amad ?? null, text: (c) => (c.amad ? `${c.amad} µm` : '–') },
  { is: 'decay', head: 'Decay data', value: (c) => c.decay || '', text: (c) => decayLabel(c.decay || '', c.system) },
  { is: 'cutoff', head: 'Chain cut-off', value: (c) => (c.system === '103' && c.route !== 'external' ? Number(c.cutoff) : null), text: (c) => (c.system === '103' ? cutoffText(c.cutoff) : 'Publication 72’s') },
  { is: 'rtol', head: 'Tolerance', value: (c) => (c.route === 'external' ? null : Number(c.rtol)), text: (c) => Number(c.rtol).toExponential(0).toUpperCase() },
];
const CALCULATION = ['cutoff', 'rtol']; // what external exposure has not
/* In what the rows of a table differ, and what they have in common. A cut-off is of the ICRP 103 system only, so two systems do not differ in it. */
function differences(rows) {
  const differ = [], same = [];
  for (const col of COLUMNS) {
    const values = new Set(rows.map((r) => col.value(r.choice)));
    if (col.is === 'cutoff') values.delete(null);
    (values.size > 1 ? differ : same).push(col);
  }
  return { differ, same };
}
/* What the rows of a table have in common, in words. Decay data that are each system's own are the same choice, but another set in each system. */
function inCommon(g) {
  const first = g.rows[0], c = first.choice;
  const said = g.same.filter((col) => !CALCULATION.includes(col.is) && !(col.is === 'amad' && !c.amad) && !(col.is === 'decay' && !c.decay && g.differ.some((x) => x.is === 'system')))
    .map((col) => (col.is === 'decay' ? `decay data ${col.text(c)}` : col.is === 'amad' ? `an aerosol of ${col.text(c)}` : col.text(c, first)));
  return [g.rows.every((r) => r.choice.nuclide === c.nuclide) ? c.nuclide : null, ...said].filter(Boolean);
}
const withProgeny = () => $('dcCompareWith').value === 'with';
const doseOf = (r, age) => { const o = r.out.get(age); return !o ? null : r.choice.route === 'external' && withProgeny() ? o.progeny : o; };
const eOf = (r, age) => doseOf(r, age)?.E ?? null;
const tissueOf = (r, age, name) => { const o = doseOf(r, age); if (!o) return null; const H = o.H.avg || o.H; return H[name] ?? H[SAME_TISSUE[name]] ?? null; };
/* The extrathoracic airways: ET in the ICRP 60 system's tables, the extrathoracic region in the ICRP 103 system's. */
const SAME_TISSUE = { 'Extrathoracic region': 'ET' };
const ratioText = (v, ref) => (v != null && ref > 0 ? `× ${plain(v / ref, 3)}` : '');

/* The list in tables of one unit each, in the order they came. */
function groups() {
  const out = [];
  for (const r of L.rows) {
    const per = perOf(r);
    let g = out.find((x) => x.per === per);
    if (!g) out.push(g = { per, rows: [] });
    g.rows.push(r);
  }
  for (const g of out) {
    g.ext = g.per !== null;
    g.ref = referenceOf(g.per);
    g.ages = AGES.filter((a) => g.rows.some((r) => r.choice.ages.includes(a)));
    Object.assign(g, differences(g.rows));
  }
  return out;
}
/* The tissues of a group's systems, one list: those with a weighting factor, the remainder's, the others. */
function tissuesOf(g) {
  const names = [];
  for (const kind of ['weighted', 'remainder', 'other']) {
    for (const system of new Set(g.rows.map((r) => r.choice.system))) {
      const T = g.ext ? TISSUE_ROWS.ext[system] : TISSUE_ROWS[system];
      for (const n of kind === 'weighted' ? [...T.weighted.map(([x]) => x), 'Remainder'] : T[kind]) {
        const name = Object.keys(SAME_TISSUE).find((k) => SAME_TISSUE[k] === n) || n;
        if (!names.includes(name)) names.push(name);
      }
    }
  }
  return names;
}
/* Text in which a value stays with its name: ICRP 60, f1 = 1. */
const kept = (text) => text.replace(/ICRP (?=\d)/g, 'ICRP\u00a0').replace(/ = /g, '\u00a0=\u00a0').replace(/ (?=µm)/g, '\u00a0');
/** A row in few words: what sets it apart from the others of its table, its form's name cut short where that still tells it from the others of its system. */
function shortOf(r, g) {
  const short = shortNames(g.rows.filter((x) => x.choice.system === r.choice.system).map((x) => x.form.label));
  return [g.rows.some((x) => x.choice.nuclide !== r.choice.nuclide) || !g.differ.length ? r.choice.nuclide : null,
    ...g.differ.map((c) => (c.is === 'form' ? short.get(r.form.label) : c.is === 'amad' && !r.choice.amad ? null : c.text(r.choice, r)))].filter(Boolean).join(' · ');
}

/* ---- drawing -------------------------------------------------------------------------------- */
const digits = () => Number($('dcCompareDigits').value) || 2;
function renderCompare() {
  const any = L.rows.length > 0;
  $('dcCompareTools').hidden = !any;
  $('dcCompareSave').hidden = !L.rows.some((r) => r.out.size);
  $('dcCompareStop').hidden = !L.running;
  renderOffer();
  $('dcCompareProgeny').hidden = !L.rows.some((r) => r.choice.route === 'external');
  const box = $('dcCompareTables'), was = [...box.children], list = groups(), now = list.flatMap((g) => drawGroup(g, list.length > 1)).filter(Boolean);
  // What is the same stays: the list of ages, open as a result comes, is not shut.
  if (now.length === was.length) now.forEach((e, i) => { if (!e.isEqualNode(was[i])) was[i].replaceWith(e); });
  else box.replaceChildren(...now);
}
/* The empty list's first steps, and the list's Add. They are drawn when they
   change and not each time the settings are read: a press that begins with a
   typed radionuclide in its field ends on what is drawn after the field has
   lost the keyboard, and would be lost with it. */
let offered = null;
function renderOffer() {
  const box = $('dcCompareStart'), button = $('dcCompareResult'), any = L.rows.length > 0, next = fromSettings();
  const tables = (any ? unitsThere().map((per) => ({ per, items: additions(referenceOf(per).choice) })) : [{ per: null, items: next ? additions(next) : [] }]).filter((t) => t.items.length);
  const now = JSON.stringify([any, next && wordsOf(next), tables.map((t) => [t.per, t.items.map((a) => [a.kind, a.text])])]);
  if (now === offered) return;
  offered = now;
  button.hidden = !any || !next;
  if (next) button.replaceChildren(h('span', {}, `Add ${wordsOf(next, true)}`));
  box.hidden = any;
  if (any) {
    $('dcCompareAdd').replaceChildren(...(tables.length ? tables.flatMap((t) => [
      h('p', { class: 'dc-menu-head' }, unitsThere().length > 1 ? `${TABLE[t.per]}, beside the reference:` : 'Beside the reference:'),
      ...t.items.map((a) => h('button', { type: 'button', role: 'menuitem', 'data-on-click': 'dc:compareAdd', 'data-add': a.kind, 'data-per': t.per }, a.text))])
      : [h('p', { class: 'dc-menu-head' }, 'All that goes beside the reference is in the list. For another radionuclide, form or route choose it in the settings.')]));
    return;
  }
  if (!next) {
    box.replaceChildren(h('p', { class: 'dc-empty' }, 'Choose a radionuclide, its form and at least one age in the settings; what to compare it with appears here.'));
    return;
  }
  const item = (kind, text) => h('li', {}, h('button', { type: 'button', class: 'dc-link', 'data-on-click': 'dc:compareAdd', 'data-add': kind }, text));
  box.replaceChildren(h('div', { class: 'dc-offer' },
    h('p', {}, 'Compare ', h('b', {}, wordsOf(next)), ', which the settings ask for, with'),
    h('ul', {}, (tables[0]?.items || []).map((a) => item(a.kind, a.text))),
    h('p', {}, 'or ', h('button', { type: 'button', class: 'dc-link', 'data-on-click': 'dc:compareAdd', 'data-add': 'settings' }, 'start the list with it alone'),
      ', then choose another radionuclide, form or route in the settings and add that.')));
}
function drawGroup(g, several) {
  const d = digits(), f = g.ext ? rateOf()[0] : 1, unit = g.ext ? rateUnit(g.per) : 'Sv per Bq';
  const common = inCommon(g), name = `dcCompareRef${g.per || ''}`;
  const called = (table) => (several ? `${TABLE[g.per]}: ${table}` : table[0].toUpperCase() + table.slice(1));
  const value = (r, age) => {
    const v = eOf(r, age), ref = eOf(g.ref, age);
    if (v == null) return h('td', { class: 'dim' }, r.left ? '…' : '–');
    return h('td', {}, h('span', { class: 'dc-cmp-v' }, sci(v * f, d)), r === g.ref ? null : h('span', { class: 'dc-cmp-r' }, ratioText(v, ref)));
  };
  const head = h('tr', {}, h('th', { class: 'text' }, 'Reference'), h('th', { class: 'text' }, 'Radionuclide'), g.differ.map((c) => h('th', { class: 'text' }, (g.ext && c.ext) || c.head)),
    g.ages.map((a) => h('th', {}, ageLabel(a, g.ext))), h('th', { 'aria-label': 'Take out of the list' }));
  const body = g.rows.map((r) => h('tr', { class: r === g.ref ? 'dc-cmp-ref' : null },
    h('td', { class: 'text' }, h('input', { type: 'radio', name, value: r.id, checked: r === g.ref, 'data-on-change': 'dc:compareRef', 'aria-label': `The reference: ${shortOf(r, g)}` })),
    rowHead({ class: 'text' }, h('a', { href: `#${linkOf(r.choice)}`, 'data-tip': 'Open this calculation: its tables, charts, model and chain on the other tabs' }, r.choice.nuclide)),
    g.differ.map((c) => rowHead({ class: c.is === 'form' ? 'text dc-cmp-form' : 'text' }, kept(c.text(r.choice, r)))),
    r.error && !r.out.size ? h('td', { class: 'text dim', colspan: g.ages.length }, r.error === 'stopped' ? 'Stopped before it was calculated.' : `Could not be calculated: ${r.error}`) : g.ages.map((a) => value(r, a)),
    h('td', {}, h('button', { type: 'button', class: 'dc-x', 'data-on-click': 'dc:compareRemove', 'data-id': r.id, 'aria-label': `Remove ${shortOf(r, g)} from the list` }, '×'))));
  const age = g.ages.includes(L.age) ? L.age : g.ages[g.ages.length - 1];
  const tissues = tissuesOf(g).filter((n) => g.rows.some((r) => tissueOf(r, age, n) != null));
  const pick = h('select', { 'aria-label': 'Age of the tissues’ doses', 'data-on-change': 'dc:compareAge' }, g.ages.map((a) => h('option', { value: a, selected: a === age }, ageLabel(a, g.ext))));
  return [
    several ? h('h3', { class: 'dc-h3' }, TABLE[g.per], g.ext ? h('span', { class: 'dc-unit' }, 'per unit concentration') : null) : null,
    h('p', { class: 'dc-muted dc-cmp-common' }, ...supText(`${common.length && g.rows.length > 1 ? `All of them: ${common.join(', ')}. ` : ''}${g.ext ? `Effective dose rate e${withProgeny() ? ' with the progeny in equilibrium' : ' of the nuclide alone'}` : 'Committed effective dose e'}, ${unit}${g.rows.length > 1 ? '; under it its ratio to the reference’s' : ''}.`)),
    h('div', { class: 'dc-table-wrap' }, h('table', { class: 'dc-table dc-cmp', 'aria-label': called('the calculations compared') }, h('thead', {}, head), h('tbody', {}, body))),
    h('h3', { class: 'dc-h3 dc-cmp-h' }, `Equivalent dose${g.ext ? ' rate' : ''} at `, pick, h('span', { class: 'dc-unit' }, ...supText(unit))),
    h('div', { class: 'dc-table-wrap' }, h('table', { class: 'dc-table dc-cmp', 'aria-label': called(`equivalent dose${g.ext ? ' rate' : ''}, ${ageLabel(age, g.ext).toLowerCase()}`) },
      h('thead', {}, h('tr', {}, h('th', {}, 'Tissue'), g.rows.map((r) => h('th', { class: 'dc-cmp-item' }, kept(shortOf(r, g)), r === g.ref ? h('span', { class: 'dc-cmp-r' }, 'reference') : null)))),
      h('tbody', {}, tissues.map((n) => h('tr', {}, rowHead({}, n), g.rows.map((r) => {
        const v = tissueOf(r, age, n), ref = tissueOf(g.ref, age, n);
        if (v == null) return h('td', { class: 'dim' }, r.left ? '…' : '–');
        return h('td', {}, h('span', { class: 'dc-cmp-v' }, sci(v * f, d)), r === g.ref ? null : h('span', { class: 'dc-cmp-r' }, ratioText(v, ref)));
      })))))),
  ];
}
export function compareAge(age) { L.age = age; drawTab('compare'); }

/* ---- the tables, to save or copy -------------------------------------------------------------- */
function compareTables() {
  const list = groups().filter((g) => g.rows.some((r) => r.out.size));
  if (!list.length) return null;
  const sheets = [], many = list.length > 1;
  for (const g of list) {
    const f = g.ext ? rateOf()[0] : 1, unit = g.ext ? `Sv/${rateOf()[1]} per Bq/${g.per}` : 'Sv/Bq';
    const suffix = many ? (g.ext ? (g.per === 'm2' ? ', ground' : ', external') : ', intakes') : '', ages = g.ages;
    const fields = COLUMNS.filter((c) => !(g.ext && CALCULATION.includes(c.is)));
    const said = (r) => [r.choice.nuclide, ...fields.map((c) => c.text(r.choice, r))];
    sheets.push({
      name: `Effective dose${suffix}`,
      head: ['Radionuclide', ...fields.map((c) => (g.ext && c.ext) || c.head), ...ages.map((a) => `e, ${ageLabel(a, g.ext)} (${unit})`), ...ages.map((a) => `Ratio to the reference, ${ageLabel(a, g.ext)}`), 'Note'],
      rows: g.rows.map((r) => [...said(r), ...ages.map((a) => (eOf(r, a) == null ? null : eOf(r, a) * f)), ...ages.map((a) => (eOf(r, a) != null && eOf(g.ref, a) > 0 ? eOf(r, a) / eOf(g.ref, a) : null)),
        [r === g.ref ? 'the reference' : '', r.error || ''].filter(Boolean).join('; ')]),
      widths: [13, ...fields.map((c) => (c.is === 'form' ? 44 : 14)), 20],
    });
    sheets.push({
      name: `Equivalent doses${suffix}`,
      head: ['Tissue', 'Age', ...g.rows.map((r) => `${shortOf(r, g)} (${unit})`)],
      rows: tissuesOf(g).flatMap((n) => ages.map((a) => [n, ageLabel(a, g.ext), ...g.rows.map((r) => { const v = tissueOf(r, a, n); return v == null ? null : v * f; })])).filter((r) => r.slice(2).some((v) => v != null)),
      widths: [24, 11, 30], freeze: 2,
    });
  }
  const systems = [...new Set(L.rows.map((r) => r.choice.system))].sort();
  return {
    file: `dose-comparison-${[...new Set(L.rows.map((r) => r.choice.nuclide))].slice(0, 3).join('-')}`,
    sheets,
    about: [
      ['What', 'Dose coefficients side by side, each with its ratio to one of them, the reference'],
      ...systems.map((s) => [`System ICRP ${s}`, SYSTEM_TEXT[s]]),
      list.some((g) => g.ext) ? ['External exposure', withProgeny() ? 'with the progeny in equilibrium with the radionuclide' : 'of the radionuclide alone'] : null,
      list.some((g) => !g.ext) ? ['Commitment period', '50 years for adults, to age 70 for children'] : null,
      ['Calculated', calculatedAt()],
    ].filter(Boolean),
  };
}

part({
  tab: 'compare', draw: renderCompare, tables: compareTables,
  settings() { if (state.tab === 'compare') renderOffer(); },
});
