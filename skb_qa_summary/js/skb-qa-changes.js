/* ==========================================================================
   SKB QC SUMMARY: the comparison

   The review with an earlier state of it, or one workbook, input set or
   calculation case with another, in one table: a line for each parameter that
   says something else on the other side, or is on one side only. What is
   compared is skb-qa-compare.js's.
   ========================================================================== */
'use strict';
/* eslint-disable no-unused-vars */

const comparing = { kind: 'earlier', a: null, b: null, aspect: '' };
const KINDS = [
  { key: 'earlier', label: 'With an earlier state', there: () => rows.length > 0 },
  { key: 'books', label: 'Two workbooks', there: () => new Set(rows.map((r) => r.path)).size > 1 },
  { key: 'sets', label: 'Two input sets', there: () => knownSets().length > 1 && (rows.length > 0 || exportFiles.length > 1) },
  { key: 'cases', label: 'Two calculation cases', there: () => cases?.list.length > 1 },
];
/* What each kind has to choose from: [{ value, label }]. */
function sidesOf(kind) {
  if (kind === 'books') return facetOptions('file').map((o) => ({ value: o.value, label: o.sub ? `${o.label} (${o.sub})` : o.label }));
  if (kind === 'sets') return knownSets().map((s) => ({ value: s.key, label: s.name }));
  if (kind === 'cases') return cases.list.map((c) => ({ value: c.key, label: c.label }));
  return [];
}
/* The other side to begin with: the workbook with the most of the same IDs, the input set or case with the most of the same rows. */
function nearest(kind, a) {
  const others = sidesOf(kind).map((s) => s.value).filter((v) => v !== a);
  let best = others[0] ?? null, most = 0;
  if (kind === 'books') {
    const n = new Map();
    for (const e of model.params) if (e.path === a) for (const x of model.byParamId.get(normalize(e.id))) if (x !== e) n.set(x.path, (n.get(x.path) || 0) + 1);
    for (const [path, k] of n) if (k > most) { most = k; best = path; }
  } else {
    const own = membersOf(kind === 'sets' ? 'set' : 'case', a);
    for (const v of others) { let k = 0; for (const i of membersOf(kind === 'sets' ? 'set' : 'case', v)) if (own.has(i)) k++; if (k > most) { most = k; best = v; } }
  }
  return best;
}
/* The comparison asked for: { lines, same, … }, kept until the files or the sides change. */
function comparison() {
  const { kind, a, b } = comparing;
  if (kind === 'earlier') return currentChanges();
  const tag = JSON.stringify([kind, a, b]);
  if (model.compared?.tag === tag) return model.compared.result;
  let result;
  if (kind === 'books') result = compareSides(workbookSide(a), workbookSide(b));
  else if (kind === 'sets') result = compareInputs([a], [b]);
  else { const [x, y] = [a, b].map((k) => cases.list.find((c) => c.key === k)); result = { ...compareInputs(setKeysOf(x), setKeysOf(y)), settings: compareSettings(x, y) }; }
  model.compared = { tag, result };
  return result;
}
/* Does a line, or a parameter that is the same, pass the filters? By the parameters of its sides; what is no longer here passes when nothing is filtered. */
function linePasses(x, st) {
  if (!anyFilter()) return true;
  if (x.e !== undefined) return !!x.e && st.kept[x.e.p] === 1;
  return [x.a, x.b].some((f) => f && st.kept[f.row === undefined ? model.whole.get(f.key)?.p : f.row < 0 ? -1 : model.paramOf[f.row]] === 1);
}
/* The kinds of difference there are, as buttons that keep the lines with them. */
const LINE_KINDS = [
  { key: 'slipped', label: 'Approved then and now, with another value', is: (x) => x.slipped },
  ...ASPECTS.map((s) => ({ key: s.key, label: s.label, is: (x) => x.diffs.some((d) => d.what === s.key) })),
  { key: 'a', label: 'Only in the first', earlier: 'Gone', is: (x) => x.only === 'a' },
  { key: 'b', label: 'Only in the second', earlier: 'New', is: (x) => x.only === 'b' },
];
const lineKindLabel = (k) => (comparing.kind === 'earlier' && k.earlier ? k.earlier : k.label);
/* The lines as the filters and the kind chosen leave them. */
function comparedLines(st, result) {
  const all = result.lines.filter((x) => linePasses(x, st)), kind = LINE_KINDS.find((k) => k.key === comparing.aspect);
  return { all, list: kind ? all.filter(kind.is) : all };
}
/* A difference in words, "Value: 3 → 4". */
function diffHtml(d) {
  const change = d.what === 'status' ? `${badge(d.from)} → ${badge(d.to)}` : d.note ? esc(d.note) : `<span class="was">${esc(d.from)}</span> → <span class="now">${esc(d.to)}</span>`;
  return `<div class="diff"><b>${esc(aspectLabel(d.what))}</b> <span>${change}</span></div>`;
}

function renderCompare(st) {
  const there = KINDS.filter((k) => k.there());
  if (!there.some((k) => k.key === comparing.kind)) Object.assign(comparing, { kind: there[0]?.key || 'earlier', a: null, b: null });
  redraw($('compare-kinds'), there.map((k) => `<button type="button" data-kind="${k.key}" aria-pressed="${k.key === comparing.kind}">${esc(k.label)}</button>`).join(''));
  const earlier = comparing.kind === 'earlier';
  $('compare-states').hidden = !earlier;
  $('compare-sides').hidden = earlier;
  if (earlier) renderStates(); else renderSides();
  const result = earlier ? currentChanges() : comparing.a && comparing.b ? comparison() : null;
  $('compare-result').hidden = !result;
  if (!result) return;
  const { all, list } = comparedLines(st, result), counts = LINE_KINDS.map((k) => [k, all.filter(k.is).length]).filter(([, n]) => n);
  if (comparing.aspect && !counts.some(([k]) => k.key === comparing.aspect)) { comparing.aspect = ''; renderCompare(st); return; }
  $('compare-says').innerHTML = compareSays(result, st, all.length);
  redraw($('compare-aspects'), counts.length > 1 ? [['', 'All', all.length], ...counts.map(([k, n]) => [k.key, lineKindLabel(k), n])].map(([key, label, n]) => `<button type="button" class="aspect${key === 'slipped' ? ' warn' : ''}" data-aspect="${key}" aria-pressed="${key === comparing.aspect}">${esc(label)} <span>${fmt(n)}</span></button>`).join('') : '');
  const shown = Math.min(tableLimit, list.length);
  $('compare-table').hidden = !list.length;
  redraw($('compare-body'), list.slice(0, shown).map((x) => lineHtml(x)).join(''));
  tableFoot('compare', shown, list.length, 'parameter');
  $('compare-extra').innerHTML = compareExtra(result);
}
function compareSays(result, st, differ) {
  const same = result.same.filter((x) => linePasses(x, st)).length, filtering = anyFilter();
  let say = filtering && !same && !differ ? 'Nothing here matches the filters.'
    : `${filtering ? 'Of those that match the filters, ' : ''}${fmt(same)} ${same === 1 ? 'parameter is' : 'parameters are'} the same${differ ? `, <b>${fmt(differ)}</b> ${differ === 1 ? 'is' : 'are'} not` : ''}.`;
  if (result.notRead) say += ` ${plural(result.notRead, 'parameter')} of the earlier state ${result.notRead === 1 ? 'is' : 'are'} in workbooks that are not read here.`;
  if (result.base?.version < 3) say += ' That snapshot was saved with statuses and reviewers only, so values cannot be compared with it.';
  return say;
}
function lineHtml(x) {
  const f = x.b || x.a, p = lineParam(x), only = x.only === 'a' ? (comparing.kind === 'earlier' ? 'Gone' : 'Only in the first') : x.only === 'b' ? (comparing.kind === 'earlier' ? 'New' : 'Only in the second') : '';
  const says = only ? `<div class="diff"><b>${only}</b> <span>${badge(f.status)} ${esc(pointsWord(f))}</span></div>` : x.diffs.map(diffHtml).join('');
  return `<tr${p >= 0 && openCard === model.params[p].key ? ' class="is-open"' : ''}><td>${p >= 0 ? `<button type="button" class="id-btn" data-param="${p}">${esc(f.id)}</button>` : `<span class="mono">${esc(f.id)}</span>`}${x.slipped ? ' <span class="flag bad">approved then and now</span>' : ''}</td><td>${says}</td><td class="path">${breakable(nameOf(f.source || f.path || ''))}</td></tr>`;
}
/* The parameter of the page a line opens, or −1: the second side's, or the first's where that has none. */
function lineParam(x) {
  if (x.e) return x.e.p;
  for (const f of [x.b, x.a]) {
    if (!f) continue;
    if (f.row !== undefined) { if (f.row >= 0) return model.paramOf[f.row]; } else { const e = model.whole.get(f.key); if (e) return e.p; }
  }
  return -1;
}
/* What a side's values come to: its one value, or how many there are. */
const pointsWord = (f) => (!f.points ? '' : f.points.length === 1 ? `${showValue(f.points[0][1])} ${f.unit || ''}`.trim() : plural(f.points.length, 'value'));
/* Under the parameters, for input sets and cases: the raw data and data files, and the settings of cases. */
function compareExtra(result) {
  const cell = (v) => (v == null ? '<span class="muted">—</span>' : esc(typeof v === 'number' ? (v ? plural(v, 'value') : 'yes') : v)), out = [];
  const table = (title, head, lines) => `<h3>${title}</h3><div class="table-wrap"><table class="plain-table"><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${lines.join('')}</tbody></table></div>`;
  const [first, second] = [comparing.a, comparing.b].map((v) => sidesOf(comparing.kind).find((s) => s.value === v)?.label || '');
  if (result.settings) out.push(result.settings.length ? table('Settings that differ', ['Setting', first, second], result.settings.map((s) => `<tr><td class="mono">${esc(s.key)}</td><td>${cell(s.a)}</td><td>${cell(s.b)}</td></tr>`)) : '<h3>Settings</h3><p class="note">The two cases have the same settings.</p>');
  if (result.raw?.length) out.push(table('Raw data that differ', ['Delivery or file', first, second], result.raw.map((s) => `<tr><td class="mono">${esc(s.name)}</td><td>${cell(s.a)}</td><td>${cell(s.b)}</td></tr>`)));
  if (result.files && result.files.a.length + result.files.b.length) out.push(table('Data files on one side only', [first, second], [`<tr><td>${esc(result.files.a.join(', ')) || '<span class="muted">none</span>'}</td><td>${esc(result.files.b.join(', ')) || '<span class="muted">none</span>'}</td></tr>`]));
  return out.join('');
}
function renderSides() {
  const list = sidesOf(comparing.kind), known = new Set(list.map((s) => s.value));
  if (!known.has(comparing.a)) comparing.a = list[0]?.value ?? null;
  if (!known.has(comparing.b) || comparing.b === comparing.a) comparing.b = nearest(comparing.kind, comparing.a);
  for (const side of ['a', 'b']) $(`compare-${side}`).innerHTML = list.map((s) => `<option value="${esc(s.value)}"${s.value === comparing[side] ? ' selected' : ''}>${esc(s.label)}</option>`).join('');
}
/*
  The earlier states, by date, each with its statuses in a bar and the share
  approved, and the review as it is now after them: how far the work had come
  each time.
*/
function renderStates() {
  const line = (key, name, params, { chosen, extra = '', out = false }) => {
    const ok = approvedIn(params);
    return `<tr${chosen ? ' class="is-open"' : ''}><th scope="row">${key ? `<button type="button" class="link-btn" data-state="${key}" aria-pressed="${chosen}">${esc(name)}</button>` : esc(name)}${extra ? `<span class="under">${esc(extra)}</span>` : ''}</th>`
      + `<td class="num">${fmt(params.length)}</td><td class="state-bar">${segBar(statusCounts(params), { label: name })}</td><td class="num">${pct(ok, params.length)}<span class="under">${fmt(ok)} approved</span></td><td>${out ? `<button type="button" class="qc-x" data-drop-state="${key}" aria-label="Take away the snapshot of ${esc(name)}" title="Take this snapshot away">×</button>` : ''}</td></tr>`;
  };
  const lines = snapshots.map((s, k) => line(`s${k + 1}`, stateName(s), [...s.params.values()], { chosen: s === snapshot, extra: s.name, out: true }));
  if (lastReading) lines.push(line('reading', `Before the last reading${lastReading.saved ? `, ${lastReading.saved.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}`, [...lastReading.params.values()], { chosen: lastReading === snapshot, extra: `${plural(lastReading.only.size, 'file')} that had changed` }));
  $('states-none').hidden = lines.length > 0;
  $('states-table').hidden = !lines.length;
  redraw($('states-body'), lines.length ? lines.join('') + line('', 'Now', model.params, { chosen: false }) : '');
}
const stateOf = (key) => (key === 'reading' ? lastReading : snapshots[+key.slice(1) - 1]);
/* Compare the review with a state, under Compare. */
function compareWith(base) {
  snapshot = base;
  Object.assign(comparing, { kind: 'earlier', aspect: '' });
  if (!snapshot) filters.change.clear();
  showWith('compare');
}
function compareOther(kind, a) {
  Object.assign(comparing, { kind, a, b: nearest(kind, a), aspect: '' });
  showWith('compare');
}
function saveSnapshot() {
  const state = snapshotOf(model.params);
  download(new Blob([JSON.stringify(state)], { type: 'application/json' }), `skb_qc_snapshot_${state.saved.slice(0, 10)}.json`);
}
function wireCompare() {
  $('compare-kinds').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kind]');
    if (!b || b.dataset.kind === comparing.kind) return;
    Object.assign(comparing, { kind: b.dataset.kind, a: null, b: null, aspect: '' });
    listAnew();
  });
  for (const side of ['a', 'b']) {
    $(`compare-${side}`).addEventListener('change', (e) => {
      const other = side === 'a' ? 'b' : 'a', was = comparing[side];
      comparing[side] = e.target.value;
      /* The one the other side has, chosen here too, changes places with it. */
      if (comparing[other] === comparing[side]) comparing[other] = was;
      comparing.aspect = '';
      listAnew();
    });
  }
  $('compare-swap').addEventListener('click', () => { [comparing.a, comparing.b] = [comparing.b, comparing.a]; render(); });
  $('compare-aspects').addEventListener('click', (e) => { const b = e.target.closest('[data-aspect]'); if (b) { comparing.aspect = b.dataset.aspect; listAnew(); } });
  $('states-body').addEventListener('click', (e) => {
    const state = e.target.closest('[data-state]'), out = e.target.closest('[data-drop-state]');
    if (state) { const base = stateOf(state.dataset.state); compareWith(base === snapshot ? null : base); }
    else if (out) {
      const base = stateOf(out.dataset.dropState);
      snapshots = snapshots.filter((s) => s !== base);
      if (snapshot === base) { snapshot = snapshots[snapshots.length - 1] ?? null; filters.change.clear(); }
      rerender();
    }
  });
  $('snapshot-save-btn').addEventListener('click', saveSnapshot);
  $('snapshot-load-btn').addEventListener('click', () => $('snapshot-input').click());
  $('snapshot-input').addEventListener('change', () => {
    const files = [...$('snapshot-input').files];
    $('snapshot-input').value = '';
    if (files.length) enqueue(async () => { const got = nothingYet(); got.states = files.map((f) => item(f, f.name)); return got; });
  });
}
