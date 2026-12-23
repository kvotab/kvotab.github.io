/* ==========================================================================
   SVENSK_TEXT.HTML, THE PAGE: THE LIST OF SUBTITLES

   A row for each subtitle: its time, the English, the Swedish, which a click
   makes ready to edit, and how fast it reads. What is wrong with it stands
   under the Swedish, and with it, in the list of what needs a look and at
   the chosen subtitle, what can be done about it: a shorter wording, the two
   halves of a sentence as one subtitle, or that it is all right as it is.

   Over the list are the filters, the search with its replacing, and, over
   what needs a look, the ways to deal with many at once, each with how many
   it would settle.
   ========================================================================== */
(function (ui) {
  'use strict';

  const {
    // svensk_text-ui-core.js
    S, $, el, button, chip, plural, renderRich, say, opts, isPending, inRun, needsLook, besides, leftOut, change, blocked, flush, touch,
    // svensk_text-ui-stage.js
    showOnScreen, stopPlay, goTo, renderStage,
  } = ui;
  const { fmtClock, stripTags, visLen, polish, planTimes, computeQA, roomFor } = ST_CORE;

  const MAC = /Mac|iP(?:hone|ad|od)/.test(navigator.platform || '');
  const KEY = k => (MAC ? '⌘' : 'Ctrl+') + k;
  const chars = t => String(t || '').split('\n').reduce((n, l) => n + visLen(l), 0);
  const cueOf = n => S.p.cues[n - 1];

  /* ---------- the rows ---------- */
  function buildList() {
    const list = $('#st-list'), frag = document.createDocumentFragment();
    ui.parkNow();
    list.replaceChildren();
    S.rows.clear();
    $('#st-table').classList.toggle('st-no-en', !S.p.cues.some(c => c.raw));
    for (const c of S.p.cues) {
      const r = el('div', 'st-row', null, { role: 'listitem' });
      r.dataset.n = c.n;
      r.append(el('div', 'st-t'), el('div', 'st-en', null, { lang: 'en' }), el('div', 'st-sv', null, { lang: 'sv' }), el('div', 'st-qa'));
      S.rows.set(c.n, r);
      fillRow(r, c);
      frag.appendChild(r);
    }
    list.appendChild(frag);
    applyFilter();
  }
  const seconds = ms => (ms / 1000).toFixed(1);
  function fillRow(r, c) {
    const q = S.qa[c.n - 1] || { level: 'todo', issues: [], lens: [], start: c.start, end: c.end }, chosen = c.n === S.sel;
    const [tEl, enEl, svEl, qaEl] = r.children, live = document.activeElement, had = r.contains(live) && live.tagName !== 'TEXTAREA' ? live.dataset.onClick || 'text' : '';
    r.dataset.lv = c.removed ? 'off' : q.level;
    r.classList.toggle('st-sel', chosen);
    if (chosen) r.setAttribute('aria-current', 'true'); else r.removeAttribute('aria-current');

    const more = c.removed ? 0 : (q.end - q.start) - (c.end - c.start);
    tEl.replaceChildren(el('b', 'st-n', c.n), el('span', 'st-at', fmtClock(c.start)), el('span', 'st-dur', seconds(c.end - c.start) + ' s' + (Math.abs(more) >= 50 ? (more > 0 ? ' +' : ' −') + seconds(Math.max(100, Math.abs(more))) : '')));
    enEl.classList.toggle('st-gone', c.removed);
    enEl.classList.toggle('st-ital', !!(c.ital && !c.removed));
    renderRich(enEl, c.removed ? c.raw : c.en);

    if (S.editing !== c.n) {
      const box = el('div', 'st-sv-text');
      if (c.removed && !c.raw) { renderRich(box, c.sv); box.classList.add('st-gone'); }   // Swedish by itself: struck out where it stands
      else if (c.removed) { box.classList.add('st-muted'); box.textContent = leftOut(c); }
      else {
        box.setAttribute('role', 'button');
        box.setAttribute('aria-description', 'Press Enter to edit it');
        box.tabIndex = -1;
        if (c.sv == null) { box.classList.add('st-muted'); box.textContent = inRun(c) ? 'Translating…' : c.err ? 'Not translated. Press Resume to try again, or type it here.' : 'Not translated yet'; }
        else if (!c.sv) { box.classList.add('st-muted'); box.textContent = c.by === 'you' ? 'Left out' : 'Left out (only fillers)'; }
        else { renderRich(box, c.sv); box.classList.toggle('st-ital', !!c.ital); }
      }
      svEl.replaceChildren(box);
      const help = helpBlock(c, q, chosen);
      if (help) svEl.append(help);
    }

    qaEl.replaceChildren();
    if (c.removed) qaEl.append(button('Keep', 'st:keep', undefined, { 'aria-label': `Keep subtitle ${c.n}` }));
    else {
      if (c.sv) { const x = q.issues.find(i => i.code === 'cps'); qaEl.append(chip(q.cps.toFixed(1), x ? (q.fine ? 'fine' : x.lv) : 'ok')); }
      if (besides(c)) qaEl.append(button('Leave out', 'st:leave-out', undefined, { 'aria-label': `Leave subtitle ${c.n} out` }));
    }
    tabStops(r, chosen);
    if (had) { const t = had === 'text' ? null : r.querySelector(`[data-on-click="${had}"]`); (t || r.querySelector('.st-sv-text') || r).focus({ preventScroll: true }); }
  }
  // One stop of the Tab key: the chosen row's.
  function tabStops(r, chosen) { for (const x of r.querySelectorAll('.st-sv-text[role], button')) x.tabIndex = chosen ? 0 : -1; }

  const RED = { bad: 'st-bad', warn: 'st-warn' };
  function helpBlock(c, q, chosen) {
    if (c.removed || c.sv == null && !c.err) return null;
    const box = el('div', 'st-help'), full = S.filter === 'attn' || chosen, h = S.help.get(c.n), acts = [];
    for (const x of q.issues) box.append(el('p', 'st-issue ' + (q.fine ? 'st-fine' : RED[x.lv]), x.msg));
    if (q.fine) { if (full) acts.push(button('Look at it again', 'st:again', 'st-link')); box.firstChild.append(' All right as it is.'); }
    if (full && h && h.short) {
      const over = h.short.chars - roomFor(q.end - q.start, opts());
      const p = el('p', 'st-short');
      p.append(el('span', 'st-lbl', h.short.fits || over < 1 ? 'Shorter' : `Shorter, still ${over} too many`), ' ', differ(c.sv, h.short.text));
      box.append(p);
      acts.push(button('Use it', 'st:shorter', undefined, { 'aria-label': `Use the shorter wording of ${c.n}` }));
    }
    if (full && h && h.join) acts.push(button(`Join ${h.join} and ${ST_WORK.nextTo(S.p.cues, h.join).n}`, 'st:join-here', undefined, { 'data-n': h.join }));
    if (full && q.issues.length && !q.fine && c.sv) acts.push(button('OK as it is', 'st:fine', undefined, { 'aria-label': `Subtitle ${c.n} is all right as it is` }));
    if (S.filter === 'edited' && c.by === 'you' && c.mt && c.mt !== c.sv) {
      const p = el('p', 'st-short');
      p.append(el('span', 'st-lbl', 'Changed'), ' ', differ(c.mt, c.sv));
      box.append(p);
      acts.push(button('Put back', 'st:put-back', 'st-link'));
    }
    if (acts.length) { const row = el('div', 'st-acts'); row.append(...acts); box.append(row); }
    return box.childNodes.length ? box : null;
  }
  // What goes struck through and what comes underlined, in one text.
  function differ(a, b) {
    const s = document.createElement('span');
    s.lang = 'sv';
    ST_SHORTER.compare(stripTags(a), stripTags(b)).forEach((x, i) => { if (i) s.append(' '); s.append(x.k ? el(x.k === '-' ? 'del' : 'ins', '', x.t) : x.t); });
    return s;
  }
  function drawRows(ns) {
    for (const n of ns) { const r = S.rows.get(n), c = cueOf(n); if (r && c) { fillRow(r, c); r.hidden = !rowVisible(c); } }
    if (S.q) { markFound(); countPlaces(); }
    emptyNote();
  }

  /* ---------- the filters ---------- */
  const stuck = () => getComputedStyle($('#st-tools')).position === 'sticky';      // the toolbar stays in view: not on a phone
  const KINDS = [['cps', 'Too fast'], ['len', 'Line too long'], ['english', 'Not Swedish'], ['name', 'Name'], ['num', 'Number or time'], ['unit', 'Measure'], ['long', 'Too long or short a time'], ['tags', 'Italics']];
  const KIND_OF = { lines: 'len', missing: 'english', time: 'num', short: 'long' };
  const kindsOf = c => new Set((S.qa[c.n - 1] || { issues: [] }).issues.map(x => KIND_OF[x.code] || x.code));
  const plain = t => stripTags(t || '').split('\n').join(' ');
  function rowVisible(c) {
    if (S.editing === c.n) return true;
    if (S.filter === 'attn' && !(needsLook(c) && (!S.kind || kindsOf(c).has(S.kind)))) return false;
    if (S.filter === 'edited' && !(c.by === 'you' && !c.removed)) return false;
    if (S.filter === 'todo' && !isPending(c)) return false;
    return !S.q || plain(c.removed ? c.raw : c.en + ' ' + (c.sv || '')).toLowerCase().includes(S.q);
  }
  function applyFilter() {
    for (const c of S.p.cues) { const r = S.rows.get(c.n); if (r) r.hidden = !rowVisible(c); }
    $('#st-replace').hidden = !S.q;
    if (S.q || S.marked) { markFound(); countPlaces(); }
    emptyNote();
    renderCounts();
  }
  function setFilter(f, kind) {
    if (S.editing) commitEdit();
    const row = S.rows.get(S.sel), y = stuck() && visible(row) ? row.getBoundingClientRect().top : null;
    S.filter = f;
    S.kind = kind || '';
    say('');
    for (const c of S.p.cues) { const r = S.rows.get(c.n); if (r && rowVisible(c)) fillRow(r, c); }     // what a row says depends on the filter
    applyFilter();
    // The chosen subtitle stays where it is on the screen, unless the button pressed would leave it; not among
    // those shown, it gives way to the first of them.
    if (row && row.hidden && !S.play) { if (!S.wide) $('#st-now').hidden = true; firstShown(); }
    else if (y != null && !row.hidden) $('#st-content').scrollTop += row.getBoundingClientRect().top - y;
    ui.renderNow();
  }
  function emptyNote() {
    const e = $('#st-list-empty'), any = S.p.cues.some(c => { const r = S.rows.get(c.n); return r && !r.hidden; });
    e.hidden = any;
    if (!any) e.textContent = S.q ? `Nothing with “${S.q}” here.` : { attn: 'Nothing more to look at.', edited: 'You have not changed any subtitle.', todo: 'Every subtitle is translated.' }[S.filter] || 'No subtitles.';
  }
  function renderCounts() {
    let attn = 0, edited = 0, todo = 0, all = 0, any = false;
    for (const c of S.p.cues) {
      if (!c.removed) all++;
      if (c.sv != null) any = true;
      if (needsLook(c)) attn++;
      if (c.by === 'you' && !c.removed) edited++;
      if (isPending(c)) todo++;
    }
    $('#st-c-all').textContent = all; $('#st-c-attn').textContent = attn; $('#st-c-edit').textContent = edited; $('#st-c-todo').textContent = todo;
    // A filter that would show nothing is there only while it is the one chosen.
    const none = { attn: !any, edited: !edited, todo: !todo };
    for (const b of document.querySelectorAll('.st-seg button')) { const f = b.dataset.f; b.setAttribute('aria-pressed', String(f === S.filter)); b.hidden = !!none[f] && f !== S.filter; }
    renderWays();
  }

  /* ---------- many at once ---------- */
  // How many are too fast to read with these settings.
  function tooFast(more) {
    const o = opts(more), at = planTimes(S.p.cues, o);
    return S.p.cues.reduce((n, c, i) => n + (c.sv && !c.removed && c.ok !== c.sv && chars(c.sv) > roomFor(at[i].end - at[i].start, o) ? 1 : 0), 0);
  }
  const fitting = () => [...S.help].filter(([n, h]) => h.short && h.short.fits && needsLook(cueOf(n))).map(([n]) => n);
  function renderWays() {
    const box = $('#st-ways'), show = S.filter === 'attn' && !S.job.running;
    box.hidden = !show;
    if (!show) return;
    const kinds = $('#st-kinds'), ways = $('#st-ways-row'), count = {};
    for (const c of S.p.cues) if (needsLook(c)) for (const k of kindsOf(c)) count[k] = (count[k] || 0) + 1;
    const there = KINDS.filter(([k]) => count[k]);
    kinds.hidden = there.length < 2;
    kinds.replaceChildren(...(there.length < 2 ? [] : there.map(([k, label]) => { const b = button('', 'st:kind', 'st-kind', { 'data-k': k, 'aria-pressed': String(S.kind === k) }); b.append(label + ' ', el('b', '', count[k])); return b; })));
    const fast = tooFast(), fits = fitting().length, list = [];
    if (fits) list.push(button(fits === 1 ? 'Use the shorter wording that fits' : `Use the ${fits} shorter wordings that fit`, 'st:shorter-all'));
    if (fast && !S.set.borrow) { const n = fast - tooFast({ borrow: true }); if (n > 0) list.push(button(`Borrow ¼ second from the one beside: ${n} fewer`, 'st:borrow')); }
    if (fast && S.set.audience === 'adult') { const n = fast - tooFast({ audience: 'quick' }); if (n > 0) list.push(button(`Quick readers, 20 characters per second: ${n} fewer`, 'st:quick')); }
    ways.hidden = box.lastElementChild.hidden = !list.length;
    ways.replaceChildren(...list);
    if (!list.length && there.length < 2) box.hidden = true;
  }
  // A shorter wording in the place of the one there is, for these. What stood there can be put back.
  function useShorter(ns) {
    const o = opts();
    ns = ns.filter(n => S.help.has(n) && S.help.get(n).short);
    if (!ns.length) return 0;
    change(ns.length === 1 ? `a shorter wording of ${ns[0]}` : `${ns.length} shorter wordings`, ns, () => {
      for (const n of ns) { const c = cueOf(n); c.sv = polish(S.help.get(n).short.text, o); c.by = 'you'; c.why = 'Shortened.'; delete c.ok; }
    });
    return ns.length;
  }
  function useAllShorter() {
    if (S.editing) { commitEdit(); flush(); }
    const ns = fitting();
    if (useShorter(ns)) { flush(); say(`${plural(ns.length, 'subtitle')} shortened. ${ns.length === 1 ? 'It is' : 'They are'} under Edited.`, 'ok', true); firstShown(); }
  }
  function firstShown() { const c = S.p.cues.find(x => { const r = S.rows.get(x.n); return r && !r.hidden && !x.removed; }); if (c) goTo(c.n, 'near'); }

  /* ---------- going through what needs a look ---------- */
  function nextLook(n, dir = 1) {
    const cs = S.p.cues, N = cs.length;
    for (let k = 1; k <= N; k++) { const c = cs[(n - 1 + dir * k + N * (k + 1)) % N]; if (needsLook(c) && (S.filter !== 'attn' || rowVisible(c)) && c.n !== n) return c.n; }
    return 0;
  }
  function look(dir) {
    const n = nextLook(S.sel, dir);
    if (n) { goTo(n, 'near'); focusRow(n); } else say(needsLook(cueOf(S.sel)) ? 'This is the only one to look at.' : 'Nothing more to look at.', 'ok');
  }
  // After one is settled: on to the next, where one goes through them; elsewhere it stays the chosen one.
  function onward(n, always) {
    flush();
    const m = always || S.filter === 'attn' ? nextLook(n, 1) : 0;
    goTo(m || n, 'near');
    if (!m && (always || S.filter === 'attn')) say('Nothing more to look at.', 'ok', true);
  }
  function takeShorter(n, always) {
    const h = S.help.get(n);
    if (!h || !h.short) { say(`The page has no shorter wording for ${n}. Press E to edit it.`); return; }
    useShorter([n]);
    say(`${n} is shortened.`, 'ok', true);
    onward(n, always);
  }
  function accept(n, always) {
    const c = cueOf(n), q = S.qa[n - 1];
    if (!q || !q.issues.length || !c.sv) return;
    if (q.fine) { change(`${n} to look at again`, [n], () => { delete c.ok; }); flush(); return; }
    change(`${n} all right as it is`, [n], () => { c.ok = c.sv; });
    onward(n, always);
  }
  function putBack(n) {
    const c = cueOf(n);
    if (!c || !c.mt || c.mt === c.sv) return;
    change(`the translation of ${n} put back`, [n], () => { c.sv = c.mt; c.by = 'google'; c.why = ''; delete c.ok; });
    flush();
    goTo(n);
  }
  function joinAt(n, two) {
    if (blocked()) return;
    if (S.editing) commitEdit();
    const m = ST_WORK.nextTo(S.p.cues, n), { cues, why } = ST_WORK.join(S.p.cues, n, opts(), two);
    if (why) { say(why, 'warn'); return; }
    change(`${n} and ${m.n} joined`, null, () => { S.p.cues = cues; });
    say(`${n} and ${m.n} are one subtitle.`, 'ok', true);
    if (S.filter === 'attn' && !needsLook(cueOf(n))) onward(n); else goTo(n, 'near');
  }
  function splitAt(n) {
    if (blocked()) return;
    if (S.editing) commitEdit();
    const { cues, why } = ST_WORK.split(S.p.cues, n, opts());
    if (why) { say(why, 'warn'); return; }
    change(`${n} split`, null, () => { S.p.cues = cues; });
    say(`${n} is two subtitles.`, 'ok', true);
    goTo(n, 'near');
  }

  /* ---------- choosing ---------- */
  const visible = r => { if (!r || r.hidden) return false; const b = r.getBoundingClientRect(), a = $('#st-content').getBoundingClientRect(); return b.bottom > a.top + 40 && b.top < a.bottom - 20; };
  // how: 'near' brings the row into view, but in one column only where the list is what is looked at;
  // 'follow', while playing, only then in any case; nothing leaves the page where it is.
  function select(n, how) {
    if (!cueOf(n)) return;
    const old = S.sel, seen = visible(S.rows.get(old));
    S.sel = n;
    for (const k of new Set([old, n])) { const r = S.rows.get(k), c = cueOf(k); if (r && c) fillRow(r, c); }
    ui.renderNow();
    if (!S.play) renderStage();
    const r = S.rows.get(n);
    if (r && !r.hidden && (how === 'near' ? S.wide || seen : how === 'follow' && seen)) r.scrollIntoView({ block: 'nearest' });
  }
  function step(dir) {
    const cs = S.p.cues;
    for (let n = S.sel + dir; n >= 1 && n <= cs.length; n += dir) { const r = S.rows.get(n); if (!cs[n - 1].removed && !(r && r.hidden)) { goTo(n, 'near'); return n; } }
    return 0;
  }
  function focusRow(n) { const r = S.rows.get(n), t = r && !r.hidden && r.querySelector('.st-sv-text[role]'); if (t) t.focus({ preventScroll: true }); }
  function toList() { $('#st-work').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }

  /* ---------- editing ---------- */
  let pointer = false;                // a button of the mouse, or a finger, is down
  function startEdit(n) {
    if (S.editing === n) return;
    if (S.editing) { commitEdit(); flush(); }
    const c = cueOf(n), r = S.rows.get(n);
    if (!c || c.removed || !r) return;
    stopPlay(true);
    S.editing = n;
    r.hidden = false;
    goTo(n, 'near');
    const ta = el('textarea', 'st-sv-ta', null, { lang: 'sv', spellcheck: 'true', 'aria-label': `Swedish for subtitle ${n}` });
    ta.value = c.sv || '';
    ta.rows = Math.max(2, ta.value.split('\n').length);
    const meter = el('div', 'st-meter', null, { 'aria-live': 'polite' }), foot = el('div', 'st-foot'), next = S.filter === 'attn' || needsLook(c);
    foot.append(button('Save', 'st:edit-save', 'st-btn st-btn-sm st-btn-go'), button('Cancel', 'st:edit-cancel'),
      el('span', 'st-hint', next ? `${KEY('Enter')} saves and opens the next to look at. Esc leaves it as it was.` : `${KEY('Enter')} saves. Esc leaves it as it was.`));
    const measure = () => {
      const o = opts(), from = Math.max(0, n - 4), near = S.p.cues.slice(from, n + 3).map(x => (x === c ? { ...c, sv: ta.value.trim() } : x)), i = n - 1 - from;
      const q = computeQA({ ...near[i], ok: undefined }, null, o, planTimes(near, o)[i]), left = roomFor(q.end - q.start, o) - q.chars, x = q.issues.find(y => y.code === 'cps');
      const long = q.lens.some(l => l > o.maxLen) && polish(ta.value, o).split('\n').some(l => visLen(l) > o.maxLen);
      meter.replaceChildren(el('b', x ? RED[x.lv] : 'st-ok', left < 0 ? `${plural(-left, 'character')} too many` : `${plural(left, 'character')} to spare`),
        chip(q.cps.toFixed(1), x ? x.lv : 'ok', 'Characters per second'), chip(q.lens.join(' · ') || '0', long || q.lens.length > 2 ? 'bad' : '', 'Characters in each line'));
      showOnScreen(c, c.start, ta.value.trim());
    };
    ta.addEventListener('input', () => { ta.rows = Math.max(2, ta.value.split('\n').length); measure(); });
    ta.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelEdit(); }
      else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveEdit(); }
    });
    // Left by a press somewhere else, it is saved, once the press is over: the list may move under it.
    ta.addEventListener('blur', () => {
      const later = () => { if (S.editing !== n || !ta.isConnected || document.activeElement === ta) return; if (pointer) { setTimeout(later, 50); return; } commitEdit(); };
      setTimeout(later, 120);
    });
    r.children[2].replaceChildren(ta, meter, foot);
    measure();
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(ta.value.length, ta.value.length);
    if (S.wide || !visible(r)) r.scrollIntoView({ block: 'nearest' });
  }
  function commitEdit() {
    const n = S.editing;
    if (!n) return;
    const c = cueOf(n), r = S.rows.get(n), ta = r && r.querySelector('.st-sv-ta');
    S.editing = 0;
    if (ta) {
      const v = polish(ta.value.replace(/\r/g, ''), opts());
      if (v !== (c.sv || '') && !(c.sv == null && !v)) change(`the edit of ${n}`, [n], () => { c.sv = v; c.by = 'you'; c.why = ''; c.err = ''; delete c.ok; });
    }
    touch([n]);
  }
  function cancelEdit() { const n = S.editing; S.editing = 0; touch([n]); flush(); focusRow(n); }
  // Saved by the button or its key: and, going through what needs a look, the next one is opened.
  function saveEdit() {
    const n = S.editing, next = S.filter === 'attn' || needsLook(cueOf(n));
    commitEdit();
    flush();
    const m = next ? nextLook(n, 1) : 0;
    if (m) startEdit(m); else { select(n); focusRow(n); if (next) say('Nothing more to look at.', 'ok'); }
  }

  /* ---------- the search ---------- */
  const LETTER = /[\p{L}\p{N}]/u;
  function finder(find, words) {
    const e = find.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    return new RegExp((words && LETTER.test(find.trim()[0]) ? '(?<![\\p{L}\\p{N}])' : '') + e + (words && LETTER.test(find.trim().slice(-1)) ? '(?![\\p{L}\\p{N}])' : ''), 'giu');
  }
  function search(q) {
    S.q = q.trim().toLowerCase().replace(/\s+/g, ' ');
    say('');
    applyFilter();
  }
  // What was looked for, marked in the rows where the browser can (the CSS Custom Highlight API).
  const HL = 'st-found';
  function markFound() {
    S.marked = !!S.q;
    if (!(window.CSS && CSS.highlights && window.Highlight)) return;
    CSS.highlights.delete(HL);
    if (!S.q) return;
    const h = new Highlight();
    let n = 0;
    for (const r of S.rows.values()) {
      if (r.hidden || n > 2000) continue;
      for (const cell of [r.children[1], r.querySelector('.st-sv-text')]) {
        if (!cell || cell.classList.contains('st-muted')) continue;
        const w = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
        for (let t = w.nextNode(); t; t = w.nextNode()) {
          const low = t.data.toLowerCase().replace(/\n/g, ' ');
          for (let i = low.indexOf(S.q); i >= 0; i = low.indexOf(S.q, i + S.q.length)) { const g = new Range(); g.setStart(t, i); g.setEnd(t, i + S.q.length); h.add(g); n++; }
        }
      }
    }
    CSS.highlights.set(HL, h);
  }
  // Only the rows shown: with a filter on, only what it shows is replaced.
  const inSwedish = () => S.p.cues.filter(c => !c.removed && c.sv && c.n !== S.editing && rowVisible(c));
  function countPlaces() {
    const find = $('#st-q').value, b = $('#st-rep-go');
    let n = 0;
    if (find.trim()) { const re = finder(find, S.set.words); for (const c of inSwedish()) n += (c.sv.match(re) || []).length; }
    b.textContent = n ? `Replace ${n} in Swedish` : 'Not in the Swedish';
    b.disabled = !n;
  }
  function replaceAll() {
    const find = $('#st-q').value.trim(), rep = $('#st-rep').value, o = opts();
    if (!find) return;
    if (S.editing) { commitEdit(); flush(); }
    const re = finder(find, S.set.words), small = /^\p{Ll}/u, big = /^\p{Lu}/u, rows = inSwedish();
    let count = 0;
    // "hej" to "tjena" makes "Hej" "Tjena": a capital stays a capital, unless it is what was asked about.
    const like = m => { count++; return m[0] === find[0] || !rep ? rep : big.test(m) && small.test(rep) ? rep[0].toUpperCase() + rep.slice(1) : small.test(m) && big.test(rep) && big.test(find) ? rep[0].toLowerCase() + rep.slice(1) : rep; };
    const st = change(`“${find}” replaced`, rows.map(c => c.n), () => {
      for (const c of rows) { const v = c.sv.replace(re, like); if (v !== c.sv) { c.sv = polish(v, o); c.by = 'you'; c.why = ''; delete c.ok; } }
    });
    if (!st) { say(count ? 'That is what it says already.' : `“${find}” isn’t in the Swedish here.`); return; }
    flush();
    applyFilter();
    say(`Replaced ${count === 1 ? 'one place' : count + ' places'} in ${plural(st.items.length, 'subtitle')}.`, 'ok', true);
  }

  function bindList() {
    const list = $('#st-list');
    // A row is chosen by a click anywhere on it, and its Swedish edited by a click on the Swedish.
    list.addEventListener('click', e => {
      const row = e.target.closest('.st-row');
      if (!row || e.target.closest('[data-on-click]') || e.target.closest('.st-sv-ta')) return;
      const n = +row.dataset.n;
      // Words marked to be copied are not a click.
      if (String(getSelection()) && getSelection().anchorNode && row.contains(getSelection().anchorNode)) return;
      if (e.target.closest('.st-sv-text') && !cueOf(n).removed) { startEdit(n); return; }
      if (S.editing && S.editing !== n) { commitEdit(); flush(); }
      goTo(n);
    });
    list.addEventListener('keydown', e => {
      if (!e.target.classList.contains('st-sv-text') || e.metaKey || e.ctrlKey || e.altKey) return;
      const n = +e.target.closest('.st-row').dataset.n;
      if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); startEdit(n); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const m = step(e.key === 'ArrowDown' ? 1 : -1); if (m) focusRow(m); }
    });
    document.addEventListener('pointerdown', () => { pointer = true; }, true);
    for (const x of ['pointerup', 'pointercancel']) document.addEventListener(x, () => { pointer = false; }, true);
    // The toolbar stays in view over the list; a row brought into view stops under it.
    new ResizeObserver(() => $('#st').style.setProperty('--st-tools-h', (stuck() ? $('#st-tools').offsetHeight : 0) + 'px')).observe($('#st-tools'));
  }

  Object.assign(ui, {
    buildList, drawRows, renderCounts, setFilter, select, step, look, toList, focusRow, firstShown, startEdit, commitEdit, cancelEdit, saveEdit, search,
    countPlaces, replaceAll, takeShorter, useAllShorter, accept, putBack, joinAt, splitAt, bindList, KEY, MAC,
  });
}(ST));
