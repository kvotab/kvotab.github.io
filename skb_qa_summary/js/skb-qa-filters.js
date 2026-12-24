/* ==========================================================================
   SKB QC SUMMARY: narrowing what is shown

   Every view follows the filters: a set of values for each list, a search in
   the IDs or in all texts, and a list of IDs pasted in. The lists combine. They
   look at rows, and what they decide is which parameters are shown: a
   parameter with a row that matches is shown as it is, with the status and
   the value of all its rows. The view as a whole - the tab, the filters, the
   parameter that is open - is one value, which the browser's Back goes through
   and a link can carry.
   ========================================================================== */
'use strict';
/* eslint-disable no-unused-vars */

const FACETS = [
  { key: 'status', label: 'Status', title: 'QC status', hint: 'A parameter whose rows disagree is Mixed.', of: (r) => { const p = model.paramOf[r.i]; return p >= 0 ? model.params[p].status : r.label; } },
  { key: 'reviewer', label: 'Reviewer', title: 'QC reviewer', of: (r) => r.who },
  { key: 'comment', label: 'Comment', title: 'QC comment', of: (r) => display(r.comment) },
  { key: 'folder', label: 'Folder', title: 'Folder', hint: 'A folder takes its subfolders along.' },
  { key: 'file', label: 'Workbook', title: 'Source workbook', of: (r) => r.path },
  { key: 'sheet', label: 'Sheet', title: 'Sheet', of: (r) => r.sheetKey, hint: 'Sheets with ID and the three QC columns.' },
  { key: 'set', label: 'Input set', title: 'Input set', hint: 'The rows each input set uses: traced from its export, or the sheets data.toml names when none was read.' },
  { key: 'case', label: 'Case', title: 'Calculation case', hint: 'The rows of the input sets the case reads.' },
  { key: 'check', label: 'Checks', title: 'What deserves a look' },
  { key: 'change', label: 'Changed', title: 'Changed since', hint: '' },
];
const facetOf = (key) => FACETS.find((f) => f.key === key);
const filters = Object.fromEntries(FACETS.map((f) => [f.key, new Set()]));
/* Whether the search looks in the IDs or in every text of a row, and a list of IDs pasted in: { given, keys, missing }. */
let searchAll = false, idList = null;
let filterVersion = 0, filterCache = null;
const NOT_IN_A_FOLDER = '(added without a folder)';

function facetShown(key) {
  if (!rows.length) return false;
  if (key === 'folder') return rows.some((r) => r.folder);
  if (key === 'comment') return rows.some((r) => !isBlank(r.comment));
  if (key === 'set') return exportFiles.length > 0 || !!cases?.configs.some((c) => c.link);
  if (key === 'case') return !!cases?.list.length;
  if (key === 'change') return !!snapshot;
  return true;
}
/* Every value a list offers, whatever the other filters: [{ value, label, sub, depth, style, group }]. */
function facetOptions(key) {
  const distinct = (of) => [...new Set(rows.map(of))];
  const blankLast = (a, b) => (a === BLANK) - (b === BLANK) || byName(a, b);
  if (key === 'status') return distinct(facetOf(key).of).sort(byStatus).map((v) => ({ value: v, label: v, style: styleOf(v) }));
  if (key === 'reviewer' || key === 'comment') return distinct(facetOf(key).of).sort(blankLast).map((v) => ({ value: v, label: v }));
  if (key === 'folder') {
    /* Each folder holding a workbook, and every folder above it, so a branch
       can be chosen whole. Indented by depth, the list reads as the tree it is. */
    const folders = new Set();
    for (const r of rows) for (let f = r.folder; f && !folders.has(f); f = folderOf(f)) folders.add(f);
    return [...[...folders].sort(comparePaths).map((f) => ({ value: f, label: nameOf(f), depth: f.split('/').length - 1 })), ...(rows.some((r) => !r.folder) ? [{ value: '', label: NOT_IN_A_FOLDER, depth: 0 }] : [])];
  }
  if (key === 'file') return distinct((r) => r.path).sort(comparePaths).map((p) => ({ value: p, label: nameOf(p), sub: folderOf(p) }));
  if (key === 'sheet') {
    const seen = new Map();
    for (const r of rows) if (!seen.has(r.sheetKey)) seen.set(r.sheetKey, r);
    return [...seen.keys()].sort(comparePaths).map((k) => { const r = seen.get(k); return { value: k, label: `${r.file} › ${r.sheet}`, sub: r.folder }; });
  }
  if (key === 'set') return knownSets().map((s) => ({ value: s.key, label: s.name, sub: s.exports.length ? (s.exports.some((e) => e.stale) ? 'export out of date' : '') : 'no export read: by data.toml' }));
  if (key === 'case') return (cases?.list || []).map((c) => ({ value: c.key, label: c.label }));
  if (key === 'check') return CHECKS.map((c) => ({ value: c.key, label: c.label, group: c.level === 1 ? 'Needing attention' : 'Worth a look' }));
  if (key === 'change') return snapshot ? CHANGES.map((c) => ({ value: c.key, label: c.label })) : [];
  return [];
}
const facetLabel = (key, value) => facetOptions(key).find((o) => o.value === value)?.label ?? value;

/* The rows an input set or a case brings. */
const membersOf = (key, value) => { if (key === 'set') return setMembers(value); const c = cases?.list.find((x) => x.key === value); return c ? caseMembers(c) : new Set(); };
/* Does row i pass the filter of one list? */
function facetTester(key) {
  const sel = filters[key];
  if (!sel.size) return null;
  if (key === 'folder') return (i) => { const { folder } = rows[i]; if (!folder) return sel.has(''); for (let f = folder; f; f = folderOf(f)) if (sel.has(f)) return true; return false; };
  if (key === 'set' || key === 'case') {
    const mask = new Uint8Array(rows.length);
    for (const v of sel) for (const i of membersOf(key, v)) mask[i] = 1;
    return (i) => mask[i] === 1;
  }
  if (key === 'check') {
    const { bits } = checksOf(), want = [...sel].reduce((b, k) => b | (CHECK_BIT[k] || 0), 0);
    return (i) => { const p = model.paramOf[i]; return p >= 0 && (bits[p] & want) !== 0; };
  }
  if (key === 'change') {
    const now = currentChanges(), tests = CHANGES.filter((c) => sel.has(c.key)), keep = new Uint8Array(model.params.length);
    for (const [p, line] of now?.byParam || []) if (tests.some((c) => c.is(line))) keep[p] = 1;
    return (i) => { const p = model.paramOf[i]; return p >= 0 && keep[p] === 1; };
  }
  const of = facetOf(key).of;
  return (i) => sel.has(of(rows[i]));
}
/*
  The words of the search, all of which a row must hold: in its ID, or in any
  of its texts and its value. A text is looked at once, however many rows it
  stands in.
*/
function searchTester() {
  const words = normalize($('id-search').value).split(' ').filter(Boolean);
  if (!words.length) return null;
  const holds = words.map((w) => {
    const seen = new Map();
    return (v) => {
      if (v == null || v === '') return false;
      let hit = seen.get(v);
      if (hit === undefined) { hit = (typeof v === 'string' ? v : showValue(v)).toLowerCase().includes(w); seen.set(v, hit); }
      return hit;
    };
  });
  if (!searchAll) return (i) => { const { id } = rows[i]; return holds.every((f) => f(id)); };
  return (i) => {
    const r = rows[i];
    return holds.every((f) => f(r.id) || f(r.file) || f(r.sheet) || f(r.value) || f(r.unit) || f(r.reference) || f(r.information) || f(r.note) || f(r.group) || f(r.type)
      || f(r.who) || f(r.label) || f(r.comment) || (r.rest !== null && r.rest.some(f)));
  };
}
/* The parameters of the pasted list. */
function listTester() {
  if (!idList) return null;
  const keep = new Uint8Array(model.params.length);
  for (const e of model.params) if (listKeys(e).some((k) => idList.keys.has(k))) keep[e.p] = 1;
  return (i) => { const p = model.paramOf[i]; return p >= 0 && keep[p] === 1; };
}
/* A parameter by its ID, or with its sheet's name before it, as an input set has it. */
const listKeys = (e) => [sourceIdKey(e.id), ...[...e.sheets].map((sheet) => sourceIdKey(`${sheet}.${e.id}`))];
function takeIdList(text) {
  /* A column copied from a workbook has a line for each, and its IDs may hold spaces; a list on one line has them between. */
  return listOfIds(String(text).split(/[\r\n\t]/.test(text) ? /[\r\n\t]+/ : /[\s,;]+/).map((s) => s.trim().replace(/^['"]|['"]$/g, '')));
}
function listOfIds(ids) {
  const given = [...new Set(ids.map(String).filter(Boolean))];
  if (!given.length) return null;
  const known = new Set(model ? model.params.flatMap(listKeys) : []);
  return { given, keys: new Set(given.map(sourceIdKey)), missing: given.filter((id) => !known.has(sourceIdKey(id))) };
}

/* 1 for each row the filters keep, those of one list aside. */
function rowMask(except = null) {
  const n = rows.length, mask = new Uint8Array(n);
  const tests = [...FACETS.filter((f) => f.key !== except).map((f) => facetTester(f.key)), searchTester(), listTester()].filter(Boolean);
  if (!tests.length) return mask.fill(1);
  outer: for (let i = 0; i < n; i++) {
    for (const t of tests) if (!t(i)) continue outer;
    mask[i] = 1;
  }
  return mask;
}
function invalidate() { filterVersion++; filterCache = null; }
/* The filters as one value: the lists change only through rerender(), the search also by hand. */
const filterSignature = () => `${filterVersion}|${searchAll}|${$('id-search').value}`;
/* What they leave: the rows (mask and list) and the parameters with a row among them (kept and params). */
function filterState() {
  if (filterCache && filterCache.version === filterSignature()) return filterCache;
  const mask = rowMask(), list = [], kept = new Uint8Array(model.params.length);
  for (let i = 0; i < rows.length; i++) if (mask[i]) { list.push(rows[i]); if (model.paramOf[i] >= 0) kept[model.paramOf[i]] = 1; }
  filterCache = { version: filterSignature(), mask, list, kept, params: model.params.filter((e) => kept[e.p]) };
  return filterCache;
}
function filtered() { return filterState().list; }
const anyFilter = () => FACETS.some((f) => filters[f.key].size) || !!normalize($('id-search').value) || !!idList;

/* The parameters under each value of a list, of the rows in the mask: value → a set of their numbers. What a filter by that value keeps. */
function paramsByValue(key, mask) {
  const under = new Map();
  const add = (value, p) => { let s = under.get(value); if (!s) under.set(value, s = new Set()); s.add(p); };
  if (key === 'set' || key === 'case') {
    for (const o of facetOptions(key)) for (const i of membersOf(key, o.value)) if (mask[i] && model.paramOf[i] >= 0) add(o.value, model.paramOf[i]);
  } else if (key === 'check' || key === 'change') {
    const there = new Set();
    for (let i = 0; i < rows.length; i++) if (mask[i] && model.paramOf[i] >= 0) there.add(model.paramOf[i]);
    const { bits } = key === 'check' ? checksOf() : { bits: null }, now = key === 'change' ? currentChanges() : null;
    for (const p of there) {
      if (bits) { if (bits[p]) for (const c of CHECKS) if (bits[p] & CHECK_BIT[c.key]) add(c.key, p); }
      else { const line = now?.byParam.get(p); if (line) for (const c of CHANGES) if (c.is(line)) add(c.key, p); }
    }
  } else {
    const of = key === 'folder' ? null : facetOf(key).of;
    for (let i = 0; i < rows.length; i++) {
      const p = mask[i] ? model.paramOf[i] : -1;
      if (p < 0) continue;
      if (of) add(of(rows[i]), p);
      else if (!rows[i].folder) add('', p);
      else for (let f = rows[i].folder; f; f = folderOf(f)) add(f, p);
    }
  }
  return under;
}
/* How many parameters each value of a list would keep, with the other filters as they are. */
const facetCounts = (key) => new Map([...paramsByValue(key, rowMask(key))].map(([value, s]) => [value, s.size]));
/* Is a value of a list among those its filter has chosen? A folder is with the one above it. */
function isChosen(key, value) {
  const sel = filters[key];
  if (!sel.size || sel.has(value)) return true;
  if (key === 'folder') for (let f = folderOf(value); f; f = folderOf(f)) if (sel.has(f)) return true;
  return false;
}
function setFilter(key, values) {
  filters[key] = new Set(values);
  rerender();
}
function emptyFilters() {
  for (const f of FACETS) filters[f.key].clear();
  $('id-search').value = ''; idList = null;
}
function clearFilters() { emptyFilters(); rerender(); }

/* The filter buttons and the line of chips saying what is in force. */
function renderFilterBar() {
  $('filters').hidden = !rows.length;
  redraw($('facets'), FACETS.filter((f) => facetShown(f.key)).map((f) => {
    const n = filters[f.key].size;
    return `<button type="button" class="qc-facet${n ? ' active' : ''}" data-facet="${f.key}" aria-haspopup="dialog" aria-expanded="${openFacet === f.key}">${esc(f.label)}${n ? ` <span class="qc-facet-n">${n}</span>` : ''}</button>`;
  }).join(''));
  $('search-where').setAttribute('aria-pressed', String(searchAll));
  $('id-search').placeholder = searchAll ? 'Search all texts' : 'Search parameter ID';
  const line = $('active-filters'), chips = filterWords();
  line.hidden = !chips.length;
  redraw(line, chips.length ? `<span class="qc-active-label">Showing only</span>${chips.map((c) => `<span class="qc-chip"${c.all ? ` data-tip="${esc(c.all)}"` : ''}><span class="qc-chip-text"><b>${esc(c.name)}:</b> ${esc(c.text)}</span><button type="button" data-unfilter="${c.key}" aria-label="Remove the filter ${esc(c.name)}">×</button></span>`).join('')}<button type="button" class="link-btn" id="clear-filters">Clear filters</button>` : '');
}
/* The filters in words: [{ key, name, text, all }]. */
function filterWords() {
  const out = [];
  for (const f of FACETS) {
    const sel = [...filters[f.key]];
    if (!sel.length) continue;
    const names = sel.map((v) => facetLabel(f.key, v)), text = names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', ');
    out.push({ key: f.key, name: f.label, text, all: names.length > 3 ? some(names, 30) : '' });
  }
  const q = $('id-search').value.trim();
  if (q) out.push({ key: 'search', name: searchAll ? 'Any text holds' : 'ID holds', text: q });
  if (idList && idList.given.length === 1) out.push({ key: 'ids', name: 'ID', text: `${idList.given[0]}${idList.missing.length ? ', not found' : ''}`, all: '' });
  else if (idList) out.push({ key: 'ids', name: 'IDs', text: `a list of ${fmt(idList.given.length)}${idList.missing.length ? `, ${fmt(idList.missing.length)} not found: ${some(idList.missing)}` : ', all found'}`, all: idList.missing.length > 4 ? some(idList.missing, 30) : '' });
  return out;
}
function unfilter(what) {
  if (what === 'search') $('id-search').value = '';
  else if (what === 'ids') idList = null;
  else filters[what].clear();
  rerender();
  if (!$('active-filters').contains(document.activeElement)) ($('active-filters').querySelector('[data-unfilter]') || $('id-search')).focus({ preventScroll: true });
}

/* ---- The list a filter button opens ------------------------------------------------------------ */
let openFacet = null;
/* More than this in one list is found by its search. */
const LIST_MOST = 600;
function openFacetList(key, button) {
  const pop = $('facet-pop');
  if (typeof pop.showPopover !== 'function') return;
  openFacet = key;
  drawFacetList(key);
  for (const b of document.querySelectorAll('.qc-facet')) b.setAttribute('aria-expanded', String(b === button));
  if (!pop.matches(':popover-open')) pop.showPopover();
  placeUnder(pop, button);
  /* On a phone the search of a long list waits to be asked for: it would bring up the keyboard over the list. */
  const first = matchMedia('(pointer: coarse)').matches ? null : pop.querySelector('.qc-pop-find input');
  (first || pop.querySelector('.qc-pop-list input') || pop).focus({ preventScroll: true });
}
function drawFacetList(key) {
  const pop = $('facet-pop'), f = facetOf(key), options = facetOptions(key), counts = facetCounts(key), sel = filters[key];
  const title = key === 'change' ? `Changed since ${snapshot ? stateName(snapshot) : ''}` : f.title;
  let group = '';
  const items = options.slice(0, LIST_MOST).map((o) => {
    const n = counts.get(o.value) || 0, head = o.group && o.group !== group ? `<li class="opt-group" role="presentation">${esc(group = o.group)}</li>` : '';
    return `${head}<li class="${n ? '' : 'zero'}" data-text="${esc(normalize(`${o.label} ${o.sub || ''}`))}"><label${o.depth ? ` style="padding-left:${6 + 14 * o.depth}px"` : ''}><input type="checkbox" value="${esc(o.value)}"${sel.has(o.value) ? ' checked' : ''}>${o.style ? swatch(o.value) : ''}<span class="opt-text">${esc(o.label)}${o.sub ? ` <span class="opt-sub">${esc(o.sub)}</span>` : ''}</span><span class="opt-n">${fmt(n)}</span></label></li>`;
  }).join('');
  pop.innerHTML = `<div class="qc-pop-head"><span class="qc-pop-title">${esc(title)}</span><span class="muted">parameters</span></div>`
    + (f.hint ? `<div class="qc-pop-hint">${esc(f.hint)}</div>` : '')
    + (key === 'status' ? '<div class="qc-pop-quick"><button type="button" class="btn small" data-quick="approved">OK statuses</button><button type="button" class="btn small" data-quick="open">The others</button></div>' : '')
    + (options.length > 8 ? '<div class="qc-pop-find"><input type="search" placeholder="Find in the list" aria-label="Find in the list" autocomplete="off" spellcheck="false"></div>' : '')
    + `<ul class="qc-pop-list" role="group" aria-label="${esc(title)}">${items}</ul><div class="qc-pop-empty" hidden>Nothing in the list matches.</div>`
    + `<div class="qc-pop-foot"><span></span><button type="button" class="link-btn" data-pop-shown hidden></button><button type="button" class="link-btn" data-pop-clear>Clear</button></div>`;
  pop.setAttribute('aria-label', `Filter by ${title.toLowerCase()}`);
  facetFoot();
}
function facetFoot() {
  const n = filters[openFacet]?.size || 0, pop = $('facet-pop');
  pop.querySelector('.qc-pop-foot span').textContent = n ? `${n} chosen` : 'None chosen: all are shown';
  pop.querySelector('[data-pop-clear]').hidden = !n;
}
const shownBoxes = () => [...$('facet-pop').querySelectorAll('.qc-pop-list li:not([hidden]) input')];
function wireFacets() {
  const pop = $('facet-pop');
  /* A press on the button of the list that is open shuts the list by itself
     (the browser's light dismiss), so the click after it must not open it again. */
  let pressedOpen = null;
  $('facets').addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.qc-facet');
    pressedOpen = b && pop.matches(':popover-open') && openFacet === b.dataset.facet ? b.dataset.facet : null;
  }, true);
  $('facets').addEventListener('click', (e) => {
    const b = e.target.closest('.qc-facet');
    if (!b) return;
    const was = pressedOpen;
    pressedOpen = null;
    if (was === b.dataset.facet || (pop.matches(':popover-open') && openFacet === b.dataset.facet)) { if (pop.matches(':popover-open')) pop.hidePopover(); return; }
    openFacetList(b.dataset.facet, b);
  });
  pop.addEventListener('change', (e) => {
    const box = e.target.closest('.qc-pop-list input[type=checkbox]');
    if (!box || !openFacet) return;
    if (box.checked) filters[openFacet].add(box.value); else filters[openFacet].delete(box.value);
    facetFoot();
    rerender();
  });
  pop.addEventListener('input', (e) => {
    if (!e.target.closest('.qc-pop-find')) return;
    const q = normalize(e.target.value), all = pop.querySelector('[data-pop-shown]');
    for (const li of pop.querySelectorAll('.qc-pop-list li')) li.hidden = li.classList.contains('opt-group') ? !!q : !!q && !li.dataset.text.includes(q);
    const n = shownBoxes().length;
    pop.querySelector('.qc-pop-empty').hidden = n > 0;
    all.hidden = !q || n < 2;
    all.textContent = `Choose these ${n}`;
  });
  pop.addEventListener('click', (e) => {
    if (!openFacet) return;
    const quick = e.target.closest('[data-quick]')?.dataset.quick;
    if (quick) { const all = facetOptions('status').map((o) => o.value); setFilter('status', all.filter((v) => isApproved(v) === (quick === 'approved'))); }
    else if (e.target.closest('[data-pop-shown]')) setFilter(openFacet, new Set([...filters[openFacet], ...shownBoxes().map((b) => b.value)]));
    else if (e.target.closest('[data-pop-clear]')) setFilter(openFacet, []);
    else return;
    for (const box of pop.querySelectorAll('.qc-pop-list input')) box.checked = filters[openFacet].has(box.value);
    facetFoot();
  });
  pop.addEventListener('toggle', (e) => {
    if (e.newState !== 'closed') return;
    const key = openFacet, at = document.activeElement;
    for (const b of document.querySelectorAll('.qc-facet')) b.setAttribute('aria-expanded', 'false');
    openFacet = null;
    /* Focus left in the list, or nowhere, goes back to its button. */
    if (key && (!at || at === document.body || pop.contains(at))) $('facets').querySelector(`[data-facet="${key}"]`)?.focus({ preventScroll: true });
  });
  $('active-filters').addEventListener('click', (e) => {
    if (e.target.closest('#clear-filters')) { clearFilters(); $('id-search').focus({ preventScroll: true }); return; }
    const b = e.target.closest('[data-unfilter]');
    if (b) unfilter(b.dataset.unfilter);
  });
  let timer = 0;
  const search = $('id-search');
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(rerender, 120); });
  /* A column of IDs pasted from a workbook or a list is a list, not one ID of many words. */
  search.addEventListener('paste', (e) => {
    const text = e.clipboardData?.getData('text/plain') || '';
    if (!/\S[\r\n\t]+\S/.test(text)) return;
    e.preventDefault();
    idList = takeIdList(text);
    search.value = '';
    rerender();
  });
  $('search-where').addEventListener('click', () => { searchAll = !searchAll; rerender(); });
}

/* ---- The view as one value ------------------------------------------------------------------------ */
/* What is looked at: the tab, the filters, the parameter that is open, and what is compared. */
function viewNow() {
  const v = { tab: activeTab };
  for (const f of FACETS) if (filters[f.key].size) v[f.key] = [...filters[f.key]];
  const q = $('id-search').value.trim();
  if (q) v.q = q;
  if (searchAll) v.all = 1;
  if (idList) v.ids = idList.given;
  if (activeTab === 'files') v.part = filesPart;
  if (activeTab === 'overview' && matrixBy !== 'reviewer') v.by = matrixBy;
  if (activeTab === 'compare') v.compare = [comparing.kind, comparing.a, comparing.b].map((x) => x ?? '');
  if (openCard) v.card = openCard;
  return v;
}
/* The filters of a view, as one value. */
const filtersOf = ({ tab, card, part, by, compare, ...rest }) => JSON.stringify(rest);
/*
  The same made so again. A link may come from somebody whose folder begins
  higher up or lower down: a path that is not here stands for the one that
  ends as it does. What a link names and is not here is kept, so that the page
  says what it looked for; a step of the browser's history, which may be one
  from before other files were read, leaves it out. A step that leaves the
  filters as they are leaves the lists where they are too.
*/
function showView(v, { step = false } = {}) {
  /* A link may be anybody's: words, and nothing else, are taken from it. */
  const words = (list) => (Array.isArray(list) ? list.filter((x) => typeof x === 'string') : []), was = filtersOf(viewNow()), from = openCard ? model.whole.get(openCard) : null;
  emptyFilters();
  const here = (list, x) => (list.includes(x) ? x : list.find((y) => samePlace(y, x)) ?? (step ? null : x));
  for (const f of FACETS) if (Array.isArray(v[f.key])) { const known = facetOptions(f.key).map((o) => o.value); filters[f.key] = new Set(words(v[f.key]).map((x) => (known.length || step ? here(known, x) : x)).filter((x) => x !== null)); }
  $('id-search').value = typeof v.q === 'string' ? v.q : '';
  searchAll = !!v.all;
  idList = words(v.ids).length ? listOfIds(words(v.ids)) : null;
  if (v.part) filesPart = v.part === 'sets' ? 'sets' : 'books';
  matrixBy = MATRICES.some((m) => m.key === v.by) ? v.by : 'reviewer';
  const [kind, a, b] = words(v.compare);
  if (kind !== undefined) Object.assign(comparing, { kind: kind || 'earlier', a: a || null, b: b || null });
  openCard = null;
  if (typeof v.card === 'string') { const at = v.card.indexOf('\u0000'), e = model?.whole.get(v.card) || model?.byParamId.get(v.card.slice(at + 1))?.find((x) => samePlace(x.path, v.card.slice(0, at))); openCard = e ? e.key : null; }
  const others = filtersOf(viewNow()) !== was, still = from && (!others || openCard === from.key);
  if (others) fromTheTop();
  holdStill(() => (still ? lineOf(from.p, openRow) : null), () => showTab(v.tab || 'overview'));
  showLine();
}
/*
  Each step is one of the browser's history, so that Back undoes a filter or
  shuts a parameter instead of leaving the page with everything read. A search
  is one step however long it is typed, and so is a walk from parameter to
  parameter through a list.
*/
let notedView = null, restoring = false, typedLast = false;
function noteView(walking = false) {
  if (restoring || !model) return;
  const now = JSON.stringify(viewNow());
  if (now === notedView) return;
  const typing = document.activeElement === $('id-search');
  /* Safari allows a hundred steps in half a minute, and throws at the next. */
  try { if (notedView === null || walking || (typing && typedLast)) history.replaceState({ qc: now }, ''); else history.pushState({ qc: now }, ''); } catch (e) { /* this step is not one of the history's */ }
  typedLast = typing;
  notedView = now;
}
window.addEventListener('popstate', (e) => {
  const v = e.state?.qc;
  if (!v || !model) return;
  restoring = true;
  try { showView(JSON.parse(v), { step: true }); notedView = JSON.stringify(viewNow()); } finally { restoring = false; }
});
/* A link to the page as it stands. What it names stays with whoever has the link: the part after # is not sent to the server. */
const linkToView = () => `${location.origin}${location.pathname}#view=${encodeURIComponent(JSON.stringify(viewNow()))}`;
let linkedView = null;
function readLink() {
  const m = /^#view=(.+)$/.exec(location.hash);
  if (!m) return;
  try { const v = JSON.parse(decodeURIComponent(m[1])); linkedView = v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch (e) { linkedView = null; }
  /* The address is the page's own again: a copy of it would otherwise carry the link's view for good. */
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* as it is */ }
}
