/* ==========================================================================
   FARF31.HTML: WHAT THE CASE IS MADE OF

   The fields of the settings column, the table of the nuclides and the
   releases into the tube. A field takes a number as it is written, with a
   unit after it when it is not in the page's own ("1e-13 m²/s"); one that
   cannot be read keeps what was typed and says why, and the case is left as
   it was. The rows of the table stay the same elements while the case
   changes, so that a press or the Tab key right after a number was typed
   goes where it was going.
   ========================================================================== */
(function (F) {
  'use strict';

  const { $, el, M, C, IO, T, state, fmt, numberText } = F;
  const keyOf = C.keyOf;

  /* ----------------------------------------------------------------------
     A field
     ---------------------------------------------------------------------- */

  let notes = 0;
  /**
   * Say why a field cannot be read, or take that away again.
   * @returns {boolean} whether there is something wrong
   */
  function fieldError(input, text) {
    const id = input.dataset.error || (input.dataset.error = `f31Error${++notes}`);
    let note = $(id);
    if (!text) {
      if (note) note.remove();
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
      return false;
    }
    if (!note) {
      note = el('p', { class: 'f31-field-error', id });
      const place = input.closest('table') ? $('f31NucErrors') : input.closest('.f31-row, .f31-tool') || input.parentElement;
      place.append(note);
    }
    if (note.textContent !== text) note.textContent = text;
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', id);
    return true;
  }

  /** Write a field: not one that is being typed in, nor one whose text could
      not be read, unless `force`: another case, or a step back. */
  function put(input, text, force) {
    if (force) fieldError(input, '');
    else if (input.getAttribute('aria-invalid') === 'true' || (input === document.activeElement && input.value !== input.dataset.was)) return;
    if (input.value !== text) input.value = text;
    input.dataset.was = input.value;
  }
  /** What was typed has been read: the field may be written again. */
  const taken = (input) => { fieldError(input, ''); input.dataset.was = input.value; };

  const notBelow = (x) => (x >= 0 ? '' : 'Zero or a positive number');
  const PARAMS = {
    tw: { id: 'f31Tw', kind: 'time', name: 'the travel time', bad: (x) => (x === 0 ? 'Not zero: a positive travel time, or a negative one for an empty output' : '') },
    Pe: { id: 'f31Pe', kind: 'number', inf: true, name: 'the Peclet number', bad: (x) => (x > 0 ? '' : 'A positive number, or inf for plug flow') },
    aw: { id: 'f31Aw', kind: 'aw', name: 'the flow-wetted surface', bad: notBelow },
    F: { id: 'f31F', kind: 'F', name: 'the F-factor', bad: notBelow },
    eps: { id: 'f31Eps', kind: 'fraction', name: 'the porosity', bad: notBelow },
    rho: { id: 'f31Rho', kind: 'rho', name: 'the rock density', bad: notBelow },
    de: { id: 'f31De', kind: 'De', name: 'the diffusivity', bad: notBelow },
    x0: { id: 'f31X0', kind: 'length', inf: true, name: 'the penetration depth', bad: (x) => (x > 0 ? '' : 'A positive depth, or inf') },
  };
  const NUMERICS = {
    tStart: { id: 'f31TStart', kind: 'time', name: 'the start of the output' }, tEnd: { id: 'f31TEnd', kind: 'time', name: 'the end of the output' },
    perDecade: { id: 'f31PerDecade', kind: 'number', whole: true, name: 'the points per decade' }, npMax: { id: 'f31NpMax', kind: 'number', whole: true, name: 'the most points' },
    relint: { id: 'f31Relint', kind: 'number', name: 'RELINT' }, bqMin: { id: 'f31BqMin', kind: 'number', name: 'BQMIN' },
  };

  /** Set a parameter, and what goes with it. */
  function setParam(key, x) {
    const k = state.kase;
    k.params[key] = x;
    C.tie(k.params);
    if (key === 'de' && k.diffusivity === 'SINGLE') for (const n of k.nuclides) n.de = x;
  }

  function param(input) {
    const k = state.kase, p = k.params, key = input.dataset.key;
    if (key === 'awMode') { p.awMode = input.value; F.commit('how the flow-wetted surface is given'); return; }
    if (key === 'diffusivity') { k.diffusivity = input.value; F.commit('how the diffusivity is given'); return; }
    if (key === 'x0Inf') {
      if (input.checked) { state.depth = p.x0; p.x0 = Infinity; } else p.x0 = state.depth > 0 ? state.depth : 1;
      F.commit(PARAMS.x0.name, {});
      return;
    }
    const f = PARAMS[key], q = T.quantity(input.value, f.kind, f.inf);
    if (fieldError(input, q.error || f.bad(q.value))) return;
    taken(input);
    setParam(key, q.value);
    F.commit(f.name);
  }

  function setting(input) {
    const s = state.kase.settings, key = input.dataset.key;
    if (key === 'method') { s.method = input.value; F.commit('the inversion method'); return; }
    if (key === 'check' || key === 'allResponses') { s[key] = input.checked; F.commit(key === 'check' ? 'the check' : 'which unit responses there are'); return; }
    const f = NUMERICS[key];
    if (!input.value.trim()) { taken(input); s[key] = null; F.commit(f.name); return; }
    const q = T.quantity(input.value, f.kind);
    if (fieldError(input, q.error || (q.value > 0 ? '' : 'A positive number, or empty for the page’s own'))) return;
    taken(input);
    s[key] = f.whole ? Math.max(1, Math.round(q.value)) : q.value;
    F.commit(f.name);
  }

  function caseName(input) {
    const v = input.value.trim();
    if (fieldError(input, !v ? 'One word' : /\s/.test(v) ? 'One word, as in in.dat' : '')) return;
    taken(input);
    state.kase.casename = v;
    F.commit('the case name');
  }

  /* ----------------------------------------------------------------------
     The settings column
     ---------------------------------------------------------------------- */

  function drawSettings(force) {
    const k = state.kase, p = k.params, s = k.settings, aw = C.effectiveAw(k);
    put($('f31Casename'), k.casename, force);
    $('f31CaseName').textContent = k.casename;
    for (const key of ['tw', 'Pe', 'aw', 'F', 'eps', 'rho', 'de']) put($(PARAMS[key].id), numberText(p[key]), force);
    put($('f31X0'), p.x0 === Infinity ? '' : numberText(p.x0), force);
    $('f31X0').placeholder = p.x0 === Infinity ? 'infinite' : '';
    $('f31X0Inf').checked = p.x0 === Infinity;
    $('f31AwMode').value = p.awMode;
    $('f31AwRow').hidden = p.awMode !== 'aw';
    $('f31FRow').hidden = p.awMode !== 'F';
    $('f31DeMode').value = k.diffusivity;
    $('f31DeRow').hidden = k.diffusivity !== 'SINGLE';
    $('f31DeEach').hidden = k.diffusivity === 'SINGLE';
    $('f31Method').value = s.method;
    $('f31Check').checked = s.check;
    $('f31AllResp').checked = s.allResponses;
    for (const [key, f] of Object.entries(NUMERICS)) put($(f.id), s[key] === null ? '' : numberText(s[key]), force);
    const FF = C.fFactor(k);
    $('f31AwNote').textContent = p.tw > 0 && Number.isFinite(FF) ? `F = ${fmt(FF)} a/m` : '';
    $('f31FNote').textContent = p.tw > 0 && Number.isFinite(aw) ? `aw = ${fmt(aw)} 1/m` : '';
    $('f31DeNote').textContent = p.de > 0 ? `${fmt(p.de / T.YEAR)} m²/s` : '';
    $('f31KaNote').textContent = kaSummary();
    drawChips();
  }

  /** Rf = 1 + Ka aw per element key, or that there is no fracture sorption. */
  function kaSummary() {
    const k = state.kase, aw = C.effectiveAw(k), seen = new Map();
    for (const n of k.nuclides) if (n.ka > 0 && !seen.has(keyOf(n.name))) seen.set(keyOf(n.name), n);
    return seen.size ? `Rf = 1 + Ka·aw: ${[...seen.values()].map((n) => `${n.name} ${fmt(1 + n.ka * aw)}`).join(', ')}` : 'none: Ka = 0 for every element (Rf = 1), as in FARF31';
  }

  function drawChips() {
    const k = state.kase;
    $('f31NucCount').textContent = String(k.nuclides.length);
    $('f31ChainChips').replaceChildren(...C.chains(k).map((c) => el('div', { class: 'f31-chain' }, c.flatMap((i, q) => {
      const n = k.nuclides[i];
      const chip = el('span', { class: `f31-chip${n.source ? ' src' : ''}`, title: n.source ? 'has a release into the tube' : 'no release of its own' }, el('i', { style: `background:${F.colorOf(n.name)}` }), n.name);
      return q ? [' → ', chip] : [chip];
    }))));
  }

  /* ----------------------------------------------------------------------
     What looks like a slip, with the way to put it right
     ---------------------------------------------------------------------- */

  const HINT_AT = { de: 'f31De', eps: 'f31Eps', rho: 'f31Rho', Pe: 'f31Pe' };

  function fix(h) {
    const k = state.kase, v = h.fix.value;
    if (HINT_AT[h.at]) { setParam(h.at, v); F.commit(PARAMS[h.at].name); return; }
    const n = k.nuclides[h.i];
    if (h.at === 'thalf') n.thalf = v; else C.setShared(k, h.i, h.at === 'nde' ? 'de' : 'kd', v);
    F.commit(`${h.at === 'thalf' ? 'the half-life' : h.at === 'nde' ? 'De' : 'Kd'} of ${n.name}`);
  }

  function drawHints() {
    const all = C.hints(state.kase), text = JSON.stringify(all), line = (h) => el('li', {}, el('span', { text: h.text }), h.fix && el('button', { type: 'button', class: 'f31-btn secondary small', text: h.fix.label, on: { click: () => fix(h) } }));
    if ($('f31NucHints').dataset.text === text) return;
    $('f31NucHints').dataset.text = text;
    document.querySelectorAll('.f31-side .f31-hints').forEach((u) => u.remove());
    for (const h of all) if (HINT_AT[h.at]) $(HINT_AT[h.at]).closest('.f31-row').append(el('ul', { class: 'f31-hints' }, line(h)));
    const rows = all.filter((h) => !HINT_AT[h.at]);
    $('f31NucHints').replaceChildren(...rows.map(line));
    const badge = $('f31InputBadge');
    badge.textContent = rows.length ? String(rows.length) : '';
    badge.hidden = !rows.length;
    badge.title = rows.length ? `${rows.length} remark${rows.length === 1 ? '' : 's'} on the input` : '';
  }

  /* ----------------------------------------------------------------------
     The nuclides
     ---------------------------------------------------------------------- */

  const COLS = C.COLUMNS, HEAD = { name: 'Name', thalf: 'T½ (a)', kd: 'Kd (m³/kg)', ka: 'Ka (m)', de: 'De (m²/a)', factor: 'Dose (Sv/Bq)' };
  const textOf = (n, field) => (field === 'name' ? n.name : n[field] === null ? '' : numberText(n[field]));
  const body = () => $('f31NucBody');
  const rowOf = (node) => { const tr = node.closest('tr'); return tr ? tr.sectionRowIndex : -1; };

  function buildNuclides() {
    $('f31NucTable').replaceChildren(el('table', { class: 'f31-table f31-nuc-table' },
      el('caption', { class: 'f31-off', text: 'The nuclides of the case, one to a row' }),
      el('thead', {}, el('tr', {}, COLS.map((c) => el('th', { scope: 'col', class: c.field === 'name' ? 'text' : `c-${c.field}`, text: HEAD[c.field] })),
        el('th', { scope: 'col', class: 'center', text: 'Decays into the next' }), el('th', { scope: 'col', class: 'center', text: 'Source' }),
        el('th', { scope: 'col', text: 'R' }), el('th', { scope: 'col', class: 'c-rf', text: 'Rf' }), el('th', { scope: 'col', class: 'text', text: 'Key' }), el('th', { scope: 'col', class: 'text' }, el('span', { class: 'f31-off', text: 'Move or remove' })))),
      el('tbody', { id: 'f31NucBody' })));
    body().addEventListener('change', (ev) => edit(ev.target));
    body().addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) tool(b); });
    body().addEventListener('paste', paste);
  }

  function newRow() {
    const text = (c) => el('input', { type: 'text', class: c.field === 'name' ? 'name' : 'num', 'data-field': c.field, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
    const tick = (field) => el('input', { type: 'checkbox', 'data-field': field });
    const button = (act, sign) => el('button', { type: 'button', class: 'f31-icon', 'data-act': act, text: sign });
    return el('tr', {}, COLS.map((c) => (c.field === 'name' ? el('th', { scope: 'row', class: 'text' }, el('i', { class: 'f31-dot' }), text(c)) : el('td', { class: `c-${c.field}` }, text(c)))),
      el('td', { class: 'center' }, tick('daughter')), el('td', { class: 'center' }, tick('source')),
      el('td', { class: 'dim' }), el('td', { class: 'dim c-rf' }), el('td', { class: 'dim text' }), el('td', { class: 'tools' }, button('up', '↑'), button('down', '↓'), button('remove', '×')));
  }

  function drawNuclides(force) {
    const k = state.kase, tb = body(), aw = C.effectiveAw(k);
    while (tb.rows.length < k.nuclides.length) tb.append(newRow());
    while (tb.rows.length > k.nuclides.length) { tb.lastElementChild.querySelectorAll('input').forEach((i) => fieldError(i, '')); tb.lastElementChild.remove(); }
    const table = $('f31NucTable').firstElementChild;
    table.classList.toggle('no-de', k.diffusivity === 'SINGLE');
    table.classList.toggle('no-rf', !k.nuclides.some((n) => n.ka > 0));
    k.nuclides.forEach((n, i) => {
      const tr = tb.rows[i], cells = tr.cells, of = (field) => tr.querySelector(`[data-field="${field}"]`);
      for (const c of COLS) { const input = of(c.field); put(input, textOf(n, c.field), force); input.setAttribute('aria-label', c.field === 'name' ? `Name of nuclide ${i + 1}` : `${c.called} of ${n.name}`); }
      of('factor').placeholder = 'none';
      tr.querySelector('.f31-dot').style.background = F.colorOf(n.name);
      of('daughter').checked = n.daughter;
      of('daughter').disabled = i === k.nuclides.length - 1;
      of('daughter').setAttribute('aria-label', `${n.name} decays into the next row`);
      of('source').checked = n.source;
      of('source').setAttribute('aria-label', `${n.name} has a release into the tube`);
      const at = COLS.length + 2;
      cells[at].textContent = fmt(k.params.eps + n.kd * k.params.rho);
      cells[at + 1].textContent = fmt(1 + (n.ka || 0) * aw);
      cells[at + 2].textContent = keyOf(n.name);
      tr.classList.toggle('child', i > 0 && k.nuclides[i - 1].daughter);
      const [up, down, remove] = tr.querySelectorAll('button');
      up.disabled = i === 0; down.disabled = i === k.nuclides.length - 1;
      up.setAttribute('aria-label', `Move ${n.name} up`); down.setAttribute('aria-label', `Move ${n.name} down`); remove.setAttribute('aria-label', `Remove ${n.name}`);
    });
    $('f31NucEmpty').hidden = k.nuclides.length > 0;
    $('f31NucTable').hidden = !k.nuclides.length;
  }

  function edit(input) {
    const k = state.kase, i = rowOf(input), n = k.nuclides[i], field = input.dataset.field;
    if (!n) return;
    if (field === 'daughter') { n.daughter = input.checked; F.commit(`what ${n.name} decays into`); return; }
    if (field === 'source') {
      C.setSource(k, i, input.checked);
      if (input.checked) state.srcSel = n.name;
      F.commit(`whether ${n.name} is a source`);
      return;
    }
    if (field === 'name') { rename(input, i); return; }
    const c = COLS.find((q) => q.field === field), q = field === 'factor' && !input.value.trim() ? { value: null, error: '' } : T.quantity(input.value, c.kind, c.inf), why = q.error || (q.value === null ? '' : c.bad(q.value));
    if (fieldError(input, why ? `${c.called} of ${n.name}: ${why[0].toLowerCase()}${why.slice(1)}` : '')) return;
    taken(input);
    if (field === 'kd' || field === 'ka' || field === 'de') C.setShared(k, i, field, q.value); else n[field] = q.value;
    F.commit(`${c.called === 'Half-life' || c.called === 'Factor' ? `the ${c.called.toLowerCase()}` : c.called} of ${n.name}`);
  }

  function rename(input, i) {
    const k = state.kase, n = k.nuclides[i], old = n.name, was = n.thalf, error = C.renameNuclide(k, i, input.value);
    if (fieldError(input, error ? `Row ${i + 1}: ${error.replace(/^A name/, 'a name')}` : '')) return;
    taken(input);
    if (n.name === old) return;
    if (state.srcSel === old) state.srcSel = n.name;
    F.commit(`the name of ${old}`);
    if (C.unsure(n, old, was)) F.lookUp([{ name: n.name, old, was }]);
  }

  function tool(b) {
    const k = state.kase, i = rowOf(b), act = b.dataset.act, n = k.nuclides[i];
    if (!n) return;
    let at = i;
    if (act === 'remove') {
      C.removeNuclide(k, i);
      at = Math.min(i, k.nuclides.length - 1);
      F.commit(`${n.name} removed`);
    } else {
      if (!C.moveNuclide(k, i, act === 'up' ? -1 : 1)) return;
      at = act === 'up' ? i - 1 : i + 1;
      F.commit(`the place of ${n.name}`);
    }
    // the keyboard goes with the nuclide
    const row = body().rows[at], next = row && [act, 'remove', 'up', 'down'].map((a) => row.querySelector(`[data-act="${a}"]`)).find((q) => q && !q.disabled);
    (next || $('f31AddNuc')).focus({ preventScroll: true });
  }

  function addNuclide() {
    C.addRow(state.kase);
    F.commit('a nuclide added');
    const input = body().lastElementChild.querySelector('.name');
    input.focus();
    input.select();
  }

  /** Cells copied from a spreadsheet, pasted into a field of the table: a
      single one is the field's own. */
  function paste(ev) {
    const text = ev.clipboardData ? ev.clipboardData.getData('text') : '', field = ev.target.dataset.field;
    if (!COLS.some((c) => c.field === field) || !/[\t\n\r]/.test(text.trim())) return;
    ev.preventDefault();
    const got = C.paste(state.kase, text, rowOf(ev.target), field);
    if (got.error) { F.say(`Nothing was pasted. ${got.error}`); return; }
    const told = got.unused.length ? `Not used: the column${got.unused.length === 1 ? '' : 's'} ${got.unused.join(', ')}.` : '';
    state.kase = got.kase;
    F.commit(`${got.rows} row${got.rows === 1 ? '' : 's'} pasted`, { told });
    if (got.named.length) F.lookUp(got.named, told);
  }

  /* ----------------------------------------------------------------------
     The releases into the tube
     ---------------------------------------------------------------------- */

  const sources = () => state.kase.nuclides.filter((n) => n.source);
  const chosen = () => state.kase.nuclides.find((n) => n.name === state.srcSel);

  function drawSeries(force) {
    const src = sources(), k = state.kase, pick = $('f31SrcPick');
    if (!src.some((n) => n.name === state.srcSel)) { state.srcSel = src.length ? src[0].name : null; force = true; }
    const shape = src.map((n) => n.name).join('|');
    if (pick.dataset.shape !== shape) {
      pick.dataset.shape = shape;
      pick.replaceChildren(...src.map((n) => el('button', { type: 'button', text: n.name, 'data-name': n.name, on: { click: () => { state.srcSel = n.name; F.save(); drawSeries(true); F.showFigure('f31ChartInput', F.inputFigure()); } } })));
    }
    for (const b of pick.children) { const on = b.dataset.name === state.srcSel; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); }
    $('f31SrcNone').hidden = src.length > 0;
    $('f31SeriesBox').hidden = !src.length;
    drawShape();
    const n = chosen();
    if (!n) return;
    $('f31SeriesLabel').textContent = `Time (a) and rate (${state.view.seriesUnit}) of ${n.name}, a pair to a line`;
    const s = k.series[n.name] || [], f = F.perMole(n, state.view.seriesUnit), box = $('f31SeriesText');
    box.disabled = f === null;
    document.querySelectorAll('[data-on-click="f31:shape"]').forEach((b) => { b.disabled = f === null; });
    put(box, f === null ? '' : s.map(([t, v]) => `${numberText(t)}\t${numberText(v * f)}`).join('\n'), force);
    const mol = C.amount(s), g = IO.massNumber(n.name), bq = M.bqPerMol(n.thalf);
    $('f31SeriesNote').textContent = f === null ? (state.view.seriesUnit === 'g/a' ? `The name ${n.name} has no mass number, which g/a takes.` : `${n.name} is stable: it has no release in Bq/a.`)
      : s.length ? `${s.length} points, ${fmt(mol)} mol in all${g > 0 ? ` (${fmt(mol * g)} g${bq > 0 ? `, ${fmt(mol * bq)} Bq` : ''})` : ''}` : '';
  }

  /** What is typed or pasted in the box: pairs for the nuclide chosen, or a
      table with a heading that names the nuclides. */
  function seriesText(box) {
    const k = state.kase, n = chosen();
    if (!n) return;
    let r;
    try {
      const has = (name) => k.nuclides.find((m) => IO.plainName(m.name) === IO.plainName(name));
      r = IO.readTable(box.value, '', n.name, (name) => { const m = has(name); return m ? M.bqPerMol(m.thalf) : null; }, state.view.seriesUnit);
      const got = r.order.map((name) => [has(name), r.series[name]]).filter(([m]) => m);
      if (!got.length) throw new Error(`the heading names ${r.order.join(', ')}, which the case does not have.`);
      for (const [m, s] of got) { k.series[m.name] = s; m.source = true; }
      if (!got.some(([m]) => m === n)) state.srcSel = got[0][0].name;   // what has been read is what is shown
      taken(box);
      F.commit(`the release of ${got.map(([m]) => m.name).join(', ')}`, r.notes.length ? { told: r.notes.join(' ') } : {});
    } catch (e) { fieldError(box, `Not used: ${e.message.replace(/^,?\s*line/, 'line').replace(/^[:,\s]+/, '')}`); }
  }

  const SHAPES = {
    constant: { a: 'from (a)', b: 'to (a)', c: 'rate' },
    pulse: { a: 'start (a)', b: 'duration (a)', c: 'amount' },
    exponential: { a: 'from (a)', b: 'to (a)', c: 'rate at first', d: 'half-time (a)' },
    share: { a: 'from (a)', b: 'to (a)', i: 'inventory then', s: 'share leaving in a year' },
  };
  const SHAPE_ID = { a: 'f31ShapeA', b: 'f31ShapeB', c: 'f31ShapeC', d: 'f31ShapeD', i: 'f31ShapeI', s: 'f31ShapeS' };

  function drawShape() {
    const kind = $('f31ShapeKind').value, of = SHAPES[kind], amount = state.view.seriesUnit.replace('/a', '');
    for (const [q, id] of Object.entries(SHAPE_ID)) { $(id).closest('.f31-row').hidden = !of[q]; if (of[q]) $(`${id}Label`).textContent = of[q]; else fieldError($(id), ''); }
    $('f31ShapeUnitC').textContent = kind === 'pulse' ? amount : state.view.seriesUnit;
    $('f31ShapeUnitI').textContent = amount;
  }

  function useShape(add) {
    const n = chosen(), k = state.kase, kind = $('f31ShapeKind').value, of = SHAPES[kind], x = {};
    if (!n) return;
    let bad = false;
    for (const q of Object.keys(of)) {
      const input = $(SHAPE_ID[q]), v = T.quantity(input.value, q === 'a' || q === 'b' || q === 'd' ? 'time' : q === 's' ? 'fraction' : 'number');
      const why = v.error || (q === 'a' ? '' : q === 'b' ? (kind === 'pulse' ? (v.value > 0 ? '' : 'A time above 0') : v.value > x.a ? '' : 'Later than “from”') : v.value > 0 || (q === 'c' && v.value === 0) ? '' : 'Above 0');
      if (fieldError(input, why)) bad = true;
      x[q] = v.value;
    }
    const f = F.perMole(n, state.view.seriesUnit);
    if (bad) return;
    const shape = kind === 'constant' ? { kind, t1: x.a, t2: x.b, rate: x.c / f } : kind === 'pulse' ? { kind, t1: x.a, duration: x.b, amount: x.c / f }
      : kind === 'exponential' ? { kind, t1: x.a, t2: x.b, rate: x.c / f, halfTime: x.d }
        // what is left of the inventory leaves and decays: both make it less
        : { kind: 'exponential', t1: x.a, t2: x.b, rate: x.i / f * x.s, halfTime: Math.LN2 / (x.s + Math.LN2 / n.thalf) };
    const pts = M.seriesFromShapes([shape]), was = k.series[n.name];
    k.series[n.name] = add && was ? sumOf(was, pts) : pts;
    F.commit(`the release of ${n.name}`, { told: `The release of ${n.name} ${add ? 'has the shape added to it' : 'is the shape'}: ${k.series[n.name].length} points.` });
  }

  /** The value of a piecewise-linear series (steps allowed, zero outside)
      just left (side < 0) or right (side > 0) of t. */
  function beside(pts, t, side) {
    const n = pts.length;
    let k = side < 0 ? -1 : n;
    if (side < 0) { for (let q = 0; q < n; q++) if (pts[q][0] < t) k = q; } else for (let q = n - 1; q >= 0; q--) if (pts[q][0] > t) k = q;
    if (side < 0 ? k < 0 || k === n - 1 : k === 0 || k === n) return 0;
    const [t0, v0] = pts[side < 0 ? k : k - 1], [t1, v1] = pts[side < 0 ? k + 1 : k];
    return v0 + (v1 - v0) * (t - t0) / (t1 - t0);
  }

  function sumOf(a, b) {
    const out = [];
    for (const t of [...new Set([...a, ...b].map((p) => p[0]))].sort((x, y) => x - y)) {
      const l = beside(a, t, -1) + beside(b, t, -1), r = beside(a, t, 1) + beside(b, t, 1);
      if (l !== r) out.push([t, l], [t, r]); else out.push([t, r]);
    }
    return out;
  }

  /** What the run gives out, as what enters the next tube of the path. */
  function nextTube() {
    const R = state.result, k = state.kase;
    if (R.stale) { F.say('Run the case first: what leaves this tube is what enters the next.'); return; }
    const series = F.R.nextTube(R);
    if (!Object.keys(series).length) { F.say('Nothing leaves this tube.'); return; }
    const kept = F.keepRun(`${k.casename}, the tube before`);
    const next = C.copy(k);
    for (const n of next.nuclides) { n.source = !!series[n.name]; }
    next.series = series;
    next.casename = `${k.casename.replace(/_tube\d+$/, '')}_tube${Number((k.casename.match(/_tube(\d+)$/) || [0, 1])[1]) + 1}`;
    F.newCase(next, 'the next tube', `What left the tube is now what enters it: give the next tube’s travel time and the rest. ${kept ? 'The run of the tube before is kept in Compare.' : 'Compare is full: the run of the tube before is not kept there.'}`);
    F.say('What left the tube now enters it.', { label: 'Undo', run: F.undo });
  }

  function drawCase(force) {
    F.giveColors();
    drawSettings(force);
    if (!body()) buildNuclides();
    drawNuclides(force);
    drawSeries(force);
    drawHints();
    F.drawButtons();
  }

  Object.assign(F, { fieldError, putField: put, takenField: taken, param, setting, caseName, kaSummary, drawCase, drawSeries, addNuclide, seriesText, drawShape, useShape, nextTube });
}(window.F31));
