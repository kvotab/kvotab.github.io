/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: THE DATA TAB

   The thermodynamic data, an element at a time or the major ions of the
   water: each species and each solid with its reaction and its constant in
   fields, and beside them what follows from the reaction -- the activity
   term, what the concentration goes as, whether it balances. Whatever is
   changed is listed against SR-Site's data and can be put back one by one,
   and every step can be undone.

   The fields stay while what follows from them is written anew, so that
   nothing is taken from under the hands of whoever types.
   ========================================================================== */
/* global SFModel, SFData, SFCase, SFNumber, SFChem, registerActions */
(function (ui) {
  'use strict';

  const { $, state, esc, many, numberIn, put, status } = ui;

  /* ---------------------------------------------------------------------
     Undo: the data as they were before each step
     --------------------------------------------------------------------- */
  const past = [], future = [];
  const STEPS = 100;
  function beforeEdit() {
    past.push(SFData.clone(state.data));
    if (past.length > STEPS) past.shift();
    future.length = 0;
  }
  function goBack(from, to, word) {
    if (!from.length) return;
    to.push(SFData.clone(state.data));
    ui.setData(from.pop(), true);
    const n = ui.edits().length;
    status(`${word}. ${n ? `The data differ from SR-Site’s in ${many(n, 'place')}.` : 'The data are SR-Site’s.'}`, 'ok');
  }

  /* ---------------------------------------------------------------------
     The entries of what is shown
     --------------------------------------------------------------------- */
  const isMajor = () => state.dataEl === 'major';
  const element = () => state.data.elements.find((E) => E.el === state.dataEl);
  const listOf = (kind) => (kind === 'major' ? state.data.major : kind === 'solid' ? element().solids : element().species);
  /** The entry a control of the table belongs to, from the row it stands in: {kind, i, s}. */
  function entryOf(el) {
    const [kind, i] = el.closest('tr').dataset.row.split(':');
    return { kind, i: Number(i), s: listOf(kind)[Number(i)] };
  }
  const originalOf = (kind, s) => SFCase.original(isMajor() ? 'major' : state.dataEl, kind === 'solid' ? 'solid' : 'species', s.id);
  const changedIn = (kind, s) => SFCase.changedFields(isMajor() ? 'major' : state.dataEl, kind === 'solid' ? 'solid' : 'species', s);

  const SOLID_MAJORS = ['Calcite', 'Magnetite', 'Goethite'];
  const qHtml = (q) => SFModel.qText(q).replace(/q(\d)/g, '<i>q</i><sub>$1</sub>');

  /** What follows from an entry: {q, goes, remark, bad}, as markup. */
  function follows(kind, s) {
    const own = !state.options.reactionTerms;
    const out = { q: '', goes: '', remark: '', bad: false };
    const theirs = (html, reaction) => `${html}<small>as the workbooks have it; the reaction gives ${reaction}</small>`;
    if (s.off && !s.rx.trim()) { out.remark = 'Not in use yet: write its reaction and its constant.'; return out; }
    try {
      const rx = SFModel.parseReaction(s.rx);
      if (kind === 'major') {
        const q = SFModel.activityTerm(rx, (f) => SOLID_MAJORS.includes(s.id) && /\(s\)$/.test(f));
        out.q = own && s.qSRSite ? theirs(qHtml(s.qSRSite), qHtml(q)) : qHtml(q);
      } else {
        const { master } = element();
        const c = kind === 'solid' ? SFModel.compileSolid(s, master) : SFModel.compileSpecies(s, master);
        out.q = own && s.qSRSite ? theirs(qHtml(s.qSRSite), qHtml(c.q)) : qHtml(c.q);
        const say = (lig) => {
          const html = SFChem.dependenceHtml(lig, SFModel.LIGANDS);
          if (kind === 'solid') return c.m === 1 ? html : `(${html})<sup>1/${c.m}</sup>`;
          // "[UO2+2]³ / [H+]⁵", with no 1 over the line where the master ion stands there.
          return c.n > 1 ? `[${SFChem.html(master)}]<sup>${c.n}</sup>${html === '1' ? '' : html.startsWith('1 / ') ? html.slice(1) : `·${html}`}` : html;
        };
        if (own && s.ligSRSite) {
          const lig = c.lig.slice();
          for (const [k, v] of Object.entries(s.ligSRSite)) lig[SFModel.LIG[k]] = v;
          out.goes = theirs(say(lig), say(c.lig));
        } else out.goes = say(c.lig);
      }
      const wrong = SFModel.balanceIssues(rx);
      if (wrong.length) out.remark = `${wrong.join('; ')}.`;
      if (s.off) out.remark = `Not in use yet: ${wrong.length ? `${wrong.join('; ')}.` : 'give it its constant.'}`;
    } catch (e) {
      out.bad = true;
      out.remark = `${s.off ? 'Not in use yet: ' : ''}${e.message}.`;
    }
    return out;
  }

  /* ---------------------------------------------------------------------
     The table: made when it is another list of entries, and otherwise only
     what follows written anew
     --------------------------------------------------------------------- */
  const HINT = { species: (E) => `${E.master} + H2O = … + H+`, solid: (E) => `…(s) + 2 H+ = ${E.master} + H2O` };
  function rowHtml(kind, s, i) {
    const key = `${kind}:${i}`;
    const field = (f, value, size, label, more = '') => `<input type="text" class="${f}" name="${f}-${kind}-${i}" data-f="${f}" data-key="${key}:${f}" data-on-change="sf:dataEdit" value="${esc(value)}" size="${size}" autocomplete="off" spellcheck="false" aria-label="${label}"${more}>`;
    return `<tr data-row="${key}">
      <th scope="row" class="text">${field('id', s.id, 20, 'Name', kind === 'major' ? ' readonly' : '')}<small data-d="id"></small></th>
      <td class="text">${field('rx', s.rx, 48, 'Reaction', kind === 'major' ? '' : ` placeholder="${esc(HINT[kind](element()))}"`)}<small data-d="rx"></small><small class="remark" data-d="remark"></small><button type="button" class="sf-link" data-d="back" data-key="${key}:back" data-on-click="sf:entryBack">Put back SR-Site’s</button></td>
      <td>${field('logK', s.logK === null ? '' : SFNumber.write(s.logK), 8, 'log K°', ' inputmode="decimal"')}</td>
      <td>${field('dlogK', SFNumber.write(s.dlogK || 0), 6, 'Uncertainty of log K°', ` inputmode="decimal"${s.fixed ? ' disabled title="Not sampled: Eh and iron are taken from it as it stands"' : ''}`)}</td>
      <td class="text" data-d="q"></td><td class="text" data-d="goes"></td>
      ${isMajor() ? '' : `<td>${kind === 'solid' ? `<input type="checkbox" name="use-${i}" data-f="use" data-key="${key}:use" data-on-change="sf:dataEdit" aria-label="Used in the minimum">` : ''}</td>`}
      <td>${kind === 'major' ? '' : `<button type="button" class="sf-x" data-key="${key}:x" data-on-click="sf:entryGone" aria-label="Delete ${esc(s.id)}">×</button>`}</td></tr>`;
  }

  let shape = '';
  function drawTable() {
    const major = isMajor();
    const E = major ? null : element();
    const now = JSON.stringify(major ? ['major', state.data.major.length] : [E.el, E.species.length, E.solids.length]);
    if (now !== shape) {
      shape = now;
      const head = `<thead><tr><th scope="col" class="text">Name</th><th scope="col" class="text">Reaction</th><th scope="col">log K°</th><th scope="col">Δ log K</th><th scope="col" class="text">Activity term</th><th scope="col" class="text">Goes as</th>${major ? '' : '<th scope="col">Used</th>'}<th></th></tr></thead>`;
      const group = (text) => `<tr class="group"><th scope="colgroup" colspan="8"><span>${text}</span></th></tr>`;
      $('sfDataTable').innerHTML = `<table class="sf-table sf-data">${head}<tbody>${major ? state.data.major.map((s, i) => rowHtml('major', s, i)).join('')
        : `${group(`In solution, from ${SFChem.html(E.master)}`)}${E.species.map((s, i) => rowHtml('species', s, i)).join('')}${group('Solids')}${E.solids.map((s, i) => rowHtml('solid', s, i)).join('')}`}</tbody></table>`;
    }
    for (const tr of $('sfDataTable').querySelectorAll('tr[data-row]')) {
      const { kind, s } = entryOf(tr.firstElementChild);
      const got = follows(kind, s);
      const fields = s.off ? [] : changedIn(kind, s);
      const at = (d) => tr.querySelector(`[data-d="${d}"]`);
      for (const f of ['id', 'rx', 'logK', 'dlogK']) {
        const field = tr.querySelector(`[data-f="${f}"]`);
        if (f === 'id' || f === 'rx') { if (document.activeElement !== field) field.value = s[f]; } else if (s[f] !== null) put(field, s[f] || 0); else if (document.activeElement !== field) field.value = '';
        field.classList.toggle('changed', !!fields && fields.includes(f));
      }
      const use = tr.querySelector('[data-f="use"]');
      if (use) use.checked = s.use !== false;
      // The formula set as print has it, where that is not what the field shows already.
      const plain = (html, text) => (html === esc(text) ? '' : html);
      at('id').innerHTML = plain(SFChem.html(s.id), s.id);
      at('rx').innerHTML = s.rx.trim() ? plain(SFChem.reactionHtml(s.rx), s.rx) : '';
      at('q').innerHTML = got.q;
      at('goes').innerHTML = got.goes;
      at('remark').innerHTML = SFChem.prose(got.remark);
      at('remark').classList.toggle('bad', got.bad && !s.off);
      at('back').hidden = !fields || !fields.length;
      at('back').title = fields && fields.length ? `SR-Site has ${SFNumber.print(originalOf(kind, s).logK, 6)} ± ${SFNumber.print(originalOf(kind, s).dlogK || 0, 6)}` : '';
      tr.classList.toggle('added', !fields && !s.off);
    }
  }

  /* ---------------------------------------------------------------------
     What is changed, and what is wrong, over the table
     --------------------------------------------------------------------- */
  let said = '', open = null;
  function drawSaid() {
    const changes = ui.edits();
    const plan = ui.plan();
    const wrong = plan ? plan.issues : [{ where: '', message: ui.planError() }];
    const now = JSON.stringify([changes, wrong]);
    if (now === said) return;
    said = now;
    const host = $('sfDataSaid');
    const fold = host.querySelector('details');
    if (fold) open = fold.open;
    const place = (c) => (c.el === 'major' ? 'the water' : c.el);
    host.innerHTML = `${wrong.length ? `<ul class="sf-notes">${wrong.map((w) => `<li>${SFChem.prose(`${w.where ? `${w.where}: ` : ''}${w.message}`)}.</li>`).join('')}</ul>` : ''}
      ${changes.length ? `<details class="sf-fold"${open === null ? (changes.length <= 8 ? ' open' : '') : open ? ' open' : ''}><summary>${many(changes.length, 'change')} from SR-Site’s data</summary><ul class="sf-changes">${changes.map((c, i) => `<li><button type="button" class="sf-link" data-on-click="sf:changeShow" data-el="${esc(c.el)}">${esc(place(c))}</button> ${c.kind === 'element' ? '' : SFChem.html(c.id)}: ${SFChem.prose(c.text)} <button type="button" class="sf-btn secondary small" data-on-click="sf:changeBack" data-i="${i}" data-key="change:${i}">Put back</button></li>`).join('')}</ul></details>` : ''}`;
  }

  function draw() {
    const select = $('sfDataEl');
    const count = {};
    for (const c of ui.edits()) count[c.el] = (count[c.el] || 0) + 1;
    const mark = (el) => (count[el] ? ` (${count[el]} changed)` : '');
    if (!isMajor() && !element()) state.dataEl = state.data.elements[0].el;
    select.innerHTML = `<option value="major">the water: major ions${mark('major')}</option>${state.data.elements.map((E) => `<option value="${esc(E.el)}">${esc(E.el)} – ${esc(E.name)}${mark(E.el)}</option>`).join('')}`;
    select.value = state.dataEl;
    $('sfAddSpecies').hidden = isMajor();
    $('sfAddSolid').hidden = isMajor();
    // Not the attribute: a button that goes dead under the keyboard loses it.
    $('sfUndo').setAttribute('aria-disabled', String(!past.length));
    $('sfRedo').setAttribute('aria-disabled', String(!future.length));
    drawSaid();
    drawTable();
  }
  ui.TABS.data = { draw };

  /* ---------------------------------------------------------------------
     Changes
     --------------------------------------------------------------------- */
  /** An entry changed: the data are compiled anew, and all that hangs on them is told. */
  function edited() { ui.dataChanged(); ui.settingsChanged(); }

  function edit(el) {
    const { kind, s } = entryOf(el);
    const { f } = el.dataset;
    let value;
    if (f === 'use') value = el.checked;
    else if (f === 'logK') value = numberIn(el, { least: -1000, most: 1000 });
    else if (f === 'dlogK') value = numberIn(el, { least: 0, most: 100 });
    else {
      value = el.value.trim();
      const twin = f === 'id' && listOf(kind).some((x) => x !== s && x.id === value);
      ui.why(el, f === 'id' && !value ? 'Give it a name.' : twin ? 'There is one of that name already.' : '');
      if (f === 'id' && (!value || twin)) value = undefined;
    }
    const now = f === 'use' ? s.use !== false : f === 'dlogK' ? s.dlogK || 0 : s[f];
    if (value === undefined || value === now) return;
    beforeEdit();
    if (f === 'use') { if (value) delete s.use; else s.use = false; } else s[f] = value;
    if (s.off && !originalOf(kind, s)) {
      // A new entry counts from when it is whole: a reaction that can be read and balances, and a constant.
      const got = follows(kind, s);
      let balanced = false;
      try { balanced = !got.bad && !!s.rx.trim() && !SFModel.balanceIssues(SFModel.parseReaction(s.rx)).length; } catch (e) { /* not yet */ }
      if (balanced && s.logK !== null) { delete s.off; status(`${s.id} is used from now on.`, 'ok'); }
    }
    edited();
  }

  registerActions({
    'sf:dataElement': (ev, el) => { state.dataEl = el.value; if (!isMajor()) state.el = el.value; ui.saveState(); ui.draw(); },
    'sf:dataEdit': (ev, el) => edit(el),
    'sf:addEntry': (ev, el) => {
      const { kind } = el.dataset;
      const E = element();
      if (!E) return;
      const list = listOf(kind);
      let id = `new ${kind}`;
      for (let k = 2; list.some((s) => s.id === id); k++) id = `new ${kind} ${k}`;
      beforeEdit();
      list.push({ id, rx: '', logK: null, dlogK: 0, off: true });
      edited();
      ui.drawNow();
      const field = $('sfDataTable').querySelector(`[data-key="${kind}:${list.length - 1}:rx"]`);
      if (field) { field.focus(); field.scrollIntoView({ block: 'nearest' }); }
      status(`Write the reaction of the new ${kind}, as the others are written, and its constant. Until then nothing is calculated with it.`);
    },
    'sf:entryGone': (ev, el) => {
      const { kind, i, s } = entryOf(el);
      beforeEdit();
      listOf(kind).splice(i, 1);
      shape = '';
      edited();
      status(`${s.id} is deleted. Undo brings it back.`, 'ok');
    },
    'sf:entryBack': (ev, el) => {
      const { kind, i, s } = entryOf(el);
      const was = originalOf(kind, s);
      if (!was) return;
      beforeEdit();
      listOf(kind)[i] = SFData.clone(was);
      el.closest('tr').querySelectorAll('[data-f]').forEach((f) => ui.why(f, ''));
      edited();
    },
    'sf:changeShow': (ev, el) => { state.dataEl = el.dataset.el; ui.saveState(); ui.draw(); },
    'sf:changeBack': (ev, el) => {
      const c = ui.edits()[Number(el.dataset.i)];
      if (!c) return;
      const E0 = state.data.elements;
      if (c.kind === 'element' && c.what === 'added' && E0.length === 1) { status(`${c.el} is the only element there is: put another back first.`, 'warn'); return; }
      beforeEdit();
      if (c.kind === 'element') {
        const from = SFData.SRSITE.elements;
        const at = from.findIndex((E) => E.el === c.el);
        const i = E0.findIndex((E) => E.el === c.el);
        if (c.what === 'added') E0.splice(i, 1);
        else if (c.what === 'changed') E0[i] = { ...SFData.clone(from[at]), species: E0[i].species, solids: E0[i].solids };
        else {
          // One that is gone: back where SR-Site has it.
          const next = from.slice(at + 1).map((E) => E0.findIndex((x) => x.el === E.el)).find((k) => k >= 0);
          E0.splice(next === undefined ? E0.length : next, 0, SFData.clone(from[at]));
        }
      } else {
        const E = c.el === 'major' ? null : state.data.elements.find((x) => x.el === c.el);
        const list = E ? (c.kind === 'solid' ? E.solids : E.species) : state.data.major;
        const i = list.findIndex((s) => s.id === c.id);
        const was = SFCase.original(c.el, c.kind, c.id);
        if (c.what === 'added') list.splice(i, 1);
        else if (i >= 0) list[i] = SFData.clone(was);
        else {
          const O = c.el === 'major' ? SFData.SRSITE.major : SFData.SRSITE.elements.find((x) => x.el === c.el)[c.kind === 'solid' ? 'solids' : 'species'];
          list.splice(Math.min(list.length, O.findIndex((s) => s.id === c.id)), 0, SFData.clone(was));
        }
      }
      shape = '';
      edited();
    },
    'sf:undo': () => goBack(past, future, 'Undone'),
    'sf:redo': () => goBack(future, past, 'Done again'),
  });
  document.addEventListener('keydown', (ev) => {
    if (state.tab !== 'data' || !(ev.ctrlKey || ev.metaKey) || ev.altKey || !/^[zy]$/i.test(ev.key)) return;
    // In a field the browser's own undo goes back in what is typed.
    if (ev.target.closest && ev.target.closest('input[type="text"], textarea, dialog')) return;
    ev.preventDefault();
    if (/y/i.test(ev.key) || ev.shiftKey) goBack(future, past, 'Done again'); else goBack(past, future, 'Undone');
  });

  /* ---------------------------------------------------------------------
     Files
     --------------------------------------------------------------------- */
  function rows() {
    const out = [['Element', 'Kind', 'Name', 'Reaction', 'log K', 'delta log K', 'Used in the minimum', 'log K in SR-Site', 'delta log K in SR-Site']];
    const add = (el, kind, s) => {
      if (s.off) return;
      const o = SFCase.original(el, kind, s.id);
      out.push([el === 'major' ? 'major ions' : el, kind, s.id, s.rx, s.logK, s.dlogK || 0, kind === 'solid' ? (s.use === false ? 'no' : 'yes') : '', o ? o.logK : null, o ? o.dlogK || 0 : null]);
    };
    state.data.major.forEach((s) => add('major', 'species', s));
    for (const E of state.data.elements) { E.species.forEach((s) => add(E.el, 'species', s)); E.solids.forEach((s) => add(E.el, 'solid', s)); }
    return out;
  }
  const changeRows = () => [['Element', 'Entry', 'Change'], ...ui.edits().map((c) => [c.el === 'major' ? 'major ions' : c.el, c.kind === 'element' ? '' : c.id, c.text])];
  ui.atStart(() => ui.exports('data', [
    { label: 'CSV', hint: 'every constant, SR-Site’s beside it', run: () => ui.saveCsv('simplefunctions_data.csv', rows()) },
    { label: 'Excel', hint: 'the same, and the changes', run: () => ui.saveExcel('simplefunctions_data.xlsx', [{ name: 'Data', rows: rows(), widths: [12, 10, 28, 60, 10, 12, 20, 16, 20], freezeColumns: 0 }, { name: 'Changes', rows: changeRows(), widths: [12, 28, 60] }]) },
    { label: 'Copy for a spreadsheet', hint: 'every constant', run: () => ui.copyRows(rows()) },
    { label: 'JSON', hint: 'to open here again', run: () => ui.saveData() },
  ]));
  Object.assign(ui, { beforeEdit });
}(window.SFUI));
