/* ==========================================================================
   EROSION_CORROSION.HTML: THE SETTINGS COLUMN

   The case's name, the sulphide distribution and the parameters, whose rows
   are built from the engine's own catalogue (ECModel.PARAMS). A field takes
   a number as it is written, with a unit after it when it is not in the
   catalogue's ("47 mm"); one that cannot be read keeps what was typed and
   says why, and the case is left as it was. The hydro data are
   ec-ui-files.js's.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, el, T, C, M, HS, state, fmt, count, numberText } = F;

  /** The model's year, for times and rates typed in other units. */
  const year = () => state.kase.params.secPerYear;

  /* ----------------------------------------------------------------------
     The parameters
     ---------------------------------------------------------------------- */

  const rows = new Map();      // key -> { row, field, back, idle, hints }

  function buildParams() {
    const out = [];
    for (const g of M.GROUPS) {
      const items = M.PARAMS.filter((d) => d.group === g.id);
      if (!items.length) continue;
      const box = el('details', { class: 'ec-sec', id: `sec-${g.id}` },
        el('summary', {}, el('span', { class: 'ec-sec-title', text: g.label }), el('span', { class: 'ec-count', id: `ecChanged-${g.id}` })),
        g.about && el('p', { class: 'ec-about', text: g.about }),
        ...items.flatMap((d) => [paramRow(d), d.key === 'highFlowFiltering' && inflowRow()]));
      // The heading's (i) goes before the <details>, not in its summary (kvot-info.css).
      out.push(el('div', { class: 'kvot-info-sec' }, el('span', { class: 'kvot-info-slot', 'data-info-key': `sec:${g.id}` }), box));
    }
    $('ecParamSections').replaceChildren(...out);
  }

  /** One parameter: what it is, its field, and what is to be said of it as the case is. */
  function paramRow(d) {
    const id = `ecp-${d.key}`;
    const slot = el('span', { class: 'kvot-info-slot', 'data-info-key': `p:${d.key}` });
    const back = el('button', { type: 'button', class: 'ec-icon ec-back', hidden: true, 'aria-label': `${d.label} back to its default`, text: '↺', on: { click: () => setParams({ [d.key]: d.def }, `${d.label} back to its default`) } });
    const names = [d.xl && `Excel ${d.xl}`, d.py && `Python ${d.py}`].filter(Boolean).join(' · ');
    const under = [d.desc && el('p', { class: 'ec-desc', text: d.desc }), names && el('p', { class: 'ec-name', text: names })];
    const idle = el('p', { class: 'ec-idle', hidden: true });
    const hints = el('ul', { class: 'ec-hints' });
    let row;
    let field;
    if (d.type === 'bool') {
      field = el('input', { type: 'checkbox', id, 'data-key': d.key, 'data-on-change': 'ec:param' });
      row = el('div', { class: 'ec-row ec-param tick' }, el('label', { class: 'ec-check' }, field, el('span', { text: d.label })), back, slot, ...under, idle, hints);
    } else if (d.type === 'select') {
      field = el('select', { id, 'data-key': d.key, 'data-on-change': 'ec:param' }, F.options(d.options));
      row = el('div', { class: 'ec-row ec-param choice' }, el('label', { for: id, text: d.label }), back, slot, field, ...under, idle, hints);
    } else {
      field = el('input', { type: 'text', id, inputmode: d.unit ? 'text' : 'numeric', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'data-key': d.key, 'data-on-change': 'ec:param' });
      row = el('div', { class: 'ec-row ec-param number' }, el('label', { for: id }, d.label, d.unit && el('span', { class: 'ec-unit', text: d.unit })), back, field, slot, ...under, idle, hints);
    }
    row.dataset.key = d.key;
    rows.set(d.key, { row, field, back, idle, hints, words: [d.label, d.desc, d.xl, d.py, d.key, d.unit].join(' ').toLowerCase() });
    return row;
  }

  /** Under "High inflow filtering": the list it goes by. */
  function inflowRow() {
    return el('div', { class: 'ec-row ec-param-more', 'data-key': 'highFlowFiltering' },
      el('div', { class: 'ec-label-line' }, el('span', { class: 'ec-label-text', id: 'ecInflowNote' }),
        el('button', { type: 'button', class: 'ec-btn secondary small', 'data-on-click': 'ec:open', 'data-input': 'ecInflowFile', text: 'Open a list…' }),
        el('button', { type: 'button', class: 'ec-icon', id: 'ecInflowOut', 'aria-label': 'Take the list out', text: '×', hidden: true, 'data-on-click': 'ec:inflowOut' }),
        el('span', { class: 'kvot-info-slot', 'data-info-key': 'set:inflow' })));
  }

  /** Set parameters, and run. */
  function setParams(set, what) {
    Object.assign(state.kase.params, set);
    F.commit(what, { fields: Object.keys(set) });
  }

  /** Why a text is not taken, and what the case goes on with; '' where nothing is wrong. */
  const refused = (why, value) => why && `${why.replace(/\.$/, '')}. The case keeps ${value}.`;

  function param(field) {
    const d = M.PARAM_BY_KEY[field.dataset.key];
    if (d.type === 'bool') { setParams({ [d.key]: field.checked }, d.label); return; }
    if (d.type === 'select') { setParams({ [d.key]: field.value }, d.label); return; }
    const got = C.read(d.key, field.value, year());
    if (F.taken(field, refused(got.error, C.withUnit(d.key, state.kase.params[d.key])))) setParams({ [d.key]: got.value }, d.label);
  }

  /** A hint, with a button for each way to put it right. */
  function hintItem(h) {
    return el('li', {}, el('span', { text: h.text }), ...h.fixes.map((f) => el('button', { type: 'button', class: 'ec-btn secondary small', text: f.label, on: { click: () => fix(f) } })));
  }
  function fix(f) {
    if (f.open === 'inflow') { $('ecInflowFile').click(); return; }
    if (f.particles) { state.kase.particles = f.particles; F.commit('which particle is used'); return; }
    setParams(f.set, M.PARAM_BY_KEY[Object.keys(f.set)[0]].label);
  }

  function drawParams(force) {
    const k = state.kase;
    const hints = C.hints(k, state.hydro.map((h) => h.table));
    const changed = {};
    for (const d of M.PARAMS) {
      const r = rows.get(d.key);
      const v = k.params[d.key];
      if (d.type === 'bool') r.field.checked = v;
      else if (d.type === 'select') r.field.value = v;
      else F.putField(r.field, numberText(v), force === true || (Array.isArray(force) && force.includes(d.key)));
      const other = v !== d.def;
      r.row.classList.toggle('changed', other);
      r.back.hidden = !other;
      if (other) r.back.setAttribute('aria-label', `${d.label} back to its default, ${C.withUnit(d.key, d.def)}`);
      const why = C.idle(k, d.key);
      r.row.classList.toggle('idle', !!why);
      r.idle.hidden = !why;
      r.idle.textContent = why ? `${T.capital(why)}.` : '';
      const own = hints.filter((h) => h.key === d.key);
      const text = JSON.stringify(own.map((h) => h.text));
      if (r.hints.dataset.text !== text) { r.hints.dataset.text = text; r.hints.replaceChildren(...own.map(hintItem)); }
      if (other) changed[d.group] = (changed[d.group] || 0) + 1;
    }
    for (const g of M.GROUPS) {
      const mark = $(`ecChanged-${g.id}`);
      if (!mark) continue;
      const odd = hints.some((h) => h.key && M.PARAM_BY_KEY[h.key].group === g.id);
      mark.textContent = [changed[g.id] && `${changed[g.id]} changed`, odd && 'a note'].filter(Boolean).join(', ');
      mark.classList.toggle('odd', odd);
    }
    const loose = hints.filter((h) => !h.key);
    $('ecHydroHints').replaceChildren(...loose.map(hintItem));
    drawInflow();
    drawFound();
  }

  function drawInflow() {
    const list = state.kase.inflow;
    const ids = list ? new Set(list.ids.map(String)) : null;
    const found = new Set();
    if (ids) for (const h of state.hydro) for (const id of h.table.id) if (ids.has(String(id))) found.add(String(id));
    $('ecInflowNote').textContent = !list ? 'No list of holes' : `${list.name}: ${count(ids.size, 'hole')}${state.hydro.length ? `, ${fmt(found.size)} found in the data` : ''}`;
    $('ecInflowOut').hidden = !list;
  }

  /* ----------------------------------------------------------------------
     Finding a parameter
     ---------------------------------------------------------------------- */

  let found = '';      // what is looked for
  let folded = null;   // which sections were open before that

  function drawFound() {
    const words = found.toLowerCase().split(/\s+/).filter(Boolean);
    const only = state.view.changedOnly;
    const some = words.length > 0 || only;
    const all = [...document.querySelectorAll('#ecParamSections details')];
    if (some && !folded) folded = new Map(all.map((d) => [d.id, d.open]));
    let n = 0;
    for (const d of M.PARAMS) {
      const r = rows.get(d.key);
      const on = words.every((w) => r.words.includes(w)) && (!only || state.kase.params[d.key] !== d.def);
      r.row.hidden = !on;
      if (on) n++;
    }
    for (const more of document.querySelectorAll('.ec-param-more')) more.hidden = rows.get(more.dataset.key).row.hidden;
    for (const d of all) {
      const any = !some || [...d.querySelectorAll('.ec-param')].some((r) => !r.hidden);
      d.parentElement.hidden = !any;
      if (some) d.open = any; else if (folded) d.open = folded.get(d.id);
      d.classList.toggle('searched', some);
    }
    if (!some) folded = null;
    $('ecFound').textContent = !some ? '' : n ? `${count(n, 'parameter')}` : words.length ? 'No parameter has this in its name or description.' : 'Every parameter is at its default.';
    $('ecParamSections').classList.toggle('names', state.view.showNames || words.length > 0);
  }

  function find(text) { found = text.trim(); drawFound(); }

  /** From a place that names a setting to the setting itself: in sight, and with the keyboard. */
  function toParam(key) {
    const { row, field } = rows.get(key);
    if (row.hidden) {
      $('ecFind').value = found = '';
      state.view.changedOnly = false;
      F.save();
      F.draw();
      drawFound();
    }
    row.closest('details').open = true;
    if (F.phone()) F.showTab('settings');
    row.scrollIntoView({ block: 'center' });
    field.focus({ preventScroll: true });
    row.classList.remove('pointed');
    void row.offsetWidth;                  // the mark starts anew, also on the one it was on
    row.classList.add('pointed');
  }

  /* ----------------------------------------------------------------------
     Sulphide
     ---------------------------------------------------------------------- */

  const TABLES = [
    ...Object.entries(HS.TABLES).map(([id, t]) => [id, t.label]),
    ['generic', 'Generated: a lognormal distribution'],
    ['custom', 'Own list: typed or pasted values'],
  ];
  const GENERIC = {
    mean: { id: 'ecHsMean', name: 'the mean of the sulphide', unit: 'M' }, std: { id: 'ecHsStd', name: 'the spread of the sulphide', unit: 'M' }, shift: { id: 'ecHsShift', name: 'the shift of the sulphide', unit: 'M' },
    mu10: { id: 'ecHsMu', name: 'μ of the sulphide' }, sigma10: { id: 'ecHsSigma', name: 'σ of the sulphide' }, n: { id: 'ecHsN', name: 'the number of sulphide values', whole: true },
  };

  const seriesOf = (h) => state.series.findIndex((s) => h.file && s.name === h.file.name && s.from === h.file.from);

  function drawSulphide(force) {
    const h = state.kase.hs;
    const g = h.generic;
    const at = h.table === 'file' ? seriesOf(h) : -1;
    const list = TABLES.map(([v, t]) => [v, t]);
    state.series.forEach((s, j) => list.push([`series:${j}`, `${s.name}: ${count(s.values.length, 'value')}`, s.from]));
    if (h.table === 'file' && at < 0) list.push(['file', `${h.file.name}: ${h.file.values.length ? count(h.file.values.length, 'value') : 'not here'}`, h.file.from || 'From a file']);
    F.fillSelect($('ecHsTable'), list, at >= 0 ? `series:${at}` : h.table);
    $('ecHsGeneric').hidden = h.table !== 'generic';
    $('ecHsKind').value = g.kind;
    $('ecHsShifted').hidden = g.kind !== 'shifted-lognormal';
    $('ecHsLog10').hidden = g.kind !== 'log10-normal';
    for (const [k, f] of Object.entries(GENERIC)) F.putField($(f.id), numberText(g[k]), force);
    $('ecHsCustom').hidden = h.table !== 'custom';
    F.putField($('ecHsText'), h.customText, force);
    $('ecHsUnit').value = h.customUnit;
    const s = at >= 0 ? state.series[at] : null;
    $('ecHsFileUnitRow').hidden = !s || s.said;
    if (s) $('ecHsFileUnit').value = s.unit;
    let text = '';
    let odd = [];
    try {
      const { values, note, remarks } = C.sulphide(state.kase);
      const d = HS.describe(values);
      text = `${count(d.n, 'value')}: highest ${fmt(d.max, 3)} M, mean ${fmt(d.mean, 3)} M, lowest ${fmt(d.min, 3)} M.${note ? ` ${note}` : ''}`;
      odd = remarks;
    } catch (e) { if (h.table === 'custom' && !h.customText.trim()) text = 'Give the values above.'; else odd = [e.message]; }
    $('ecHsNote').textContent = text;
    $('ecHsOdd').replaceChildren(...odd.map((t) => el('li', { text: t })));
  }

  function sulphideTable(select) {
    const h = state.kase.hs;
    const [kind, j] = select.value.split(':');
    if (kind === 'series') useSeries(Number(j)); else if (kind !== 'file') h.table = kind;
    F.commit('the sulphide distribution');
    if (kind === 'custom' && !h.customText.trim()) $('ecHsText').focus();
  }

  /** The j-th series of the file that was opened. */
  function useSeries(j) {
    const s = state.series[j];
    state.kase.hs.table = 'file';
    state.kase.hs.file = { name: s.name, from: s.from, values: s.values };
  }

  function sulphideKind(select) { state.kase.hs.generic.kind = select.value; F.commit('the form of the sulphide distribution'); }

  function sulphideField(input) {
    const k = input.dataset.field;
    const f = GENERIC[k];
    const g = state.kase.hs.generic;
    const got = f.whole ? { value: C.readCount(input.value).value } : T.quantity(input.value, f.unit || '', year());   // no whole number is 0, which genericError() has words for
    if (!F.taken(input, refused(got.error || C.genericError({ ...g, [k]: got.value }), `${numberText(g[k])}${f.unit ? ` ${f.unit}` : ''}`))) return;
    g[k] = got.value;
    F.commit(f.name);
  }

  function sulphideText(box) {
    const h = state.kase.hs;
    const { values } = HS.parseCustom(box.value, h.customUnit);
    if (!F.taken(box, values.length ? '' : 'There is no positive number in it')) return;
    h.customText = box.value;
    F.commit('the list of sulphide values');
  }

  function sulphideUnit(select) { state.kase.hs.customUnit = select.value; F.commit('the unit of the sulphide values'); }

  /** The unit of a file's values, which its headings do not say. */
  function sulphideFileUnit(select) {
    const j = seriesOf(state.kase.hs);
    const s = state.series[j];
    s.unit = select.value;
    s.values = HS.toMolar(s.given, s.unit);
    useSeries(j);
    F.commit('the unit of the sulphide values');
  }

  /* ----------------------------------------------------------------------
     The column as a whole
     ---------------------------------------------------------------------- */

  function caseName(input) {
    F.taken(input);
    state.kase.name = input.value.trim().slice(0, 120);
    F.commit('the name of the case');
  }

  /** Every field in line with the case. `force`: also those being typed in, for another case or a step back; or the keys of the parameters it is for. */
  function drawCase(force) { F.paint('case', () => drawAll(force)); }
  function drawAll(force) {
    const k = state.kase;
    F.putField($('ecCaseName'), k.name, force === true);
    $('ecCaseName').placeholder = C.describe(k);
    F.drawHydro(force === true);
    drawSulphide(force === true);
    drawParams(force);
    const notes = F.caseNotes();
    $('ecCaseNotes').hidden = !notes.length;
    if (notes.length) $('ecCaseNotes').replaceChildren(el('div', { class: 'ec-label-line' }, el('b', { text: state.notes.about }), el('button', { type: 'button', class: 'ec-icon', 'aria-label': 'Close', text: '×', on: { click: () => { state.notes = null; drawCase(); } } })), el('ul', {}, notes.map((t) => el('li', { text: t }))));
  }

  Object.assign(F, { year, buildParams, param, setParams, fixHint: fix, hintItem, find, toParam, drawFound, drawSulphide, sulphideTable, sulphideKind, sulphideField, sulphideText, sulphideUnit, sulphideFileUnit, useSeries, caseName, drawCase });
}(window.EC));
