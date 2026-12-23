/* ==========================================================================
   ZOTERIFY.HTML, THE PAGE: THE TABS THAT SHOW WHAT WAS FOUND

   Document         the text of the document, each citation in it marked by
                    where it stands. A press on one opens its card under
                    the paragraph.
   Resolved         the references linked to an item, with what each link
                    rests on; after a save, what the save did
   All citations    a row for every place a reference stands
   Reference list   where the list is, what is cited and not in it, what is
                    in it and not cited, and what of it the library lacks

   Each is drawn when it is come to, and again when something changed since.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // zoterify-ui-core.js
    $, esc, state, plural, clip, STATUS, RESOLVED, TO_DECIDE, stand, workOf, worksInOrder, counts,
    // zoterify-ui-cards.js
    numberOf, workAt, itemLine, itemText, spanOf, placeButton, nameTag, howFound, restsOn, cardHtml, asideHtml, makeCard,
    // zoterify-ui-review.js
    renderReview, cardKey,
  } = ui;

  /* ---------------------------------------------------------------------
     Document
     --------------------------------------------------------------------- */
  // The kinds of marks: what each stands for, and which states it takes.
  const MARKS = [
    { id: 'ok', label: 'Resolved', of: (s) => RESOLVED.has(s) },
    { id: 'sug', label: 'To decide', of: (s) => TO_DECIDE.has(s) },
    { id: 'none', label: 'Not found', of: (s) => STATUS[s][1] === 'none' },
    { id: 'stays', label: 'Left as text', of: (s) => s === 'left' },
    { id: 'aside', label: 'Not citations', of: () => false },
  ];
  const markOf = (work) => { const { status } = stand(work); return MARKS.find((m) => m.of(status)).id; };

  let shownText = null;  // the reading of the document (run.parsed) whose text is in the page
  const shownOf = { name: '', top: 0 }; // the document it is of, and how far down it stands
  let opened = null;     // the mark whose card is open: { ref } or { aside }, an index

  /** The paragraphs, with a mark for every reference and for all that was put aside. */
  function documentHtml(run) {
    const marks = run.shown.map(() => []);
    run.parsed.refs.forEach((ref, i) => marks[run.parsed.groups[ref.group].para].push([...spanOf(ref), `data-ref="${i}"`]));
    run.parsed.aside.forEach((a, i) => marks[a.para].push([a.start, a.end, `data-aside="${i}"`]));
    const uncited = new Set(run.uncited.map((e) => e.para));
    const inList = (p) => run.parsed.lists.some((l) => p >= l.start && (l.end === null || p < l.end));
    const out = [];
    let story = 'body';
    run.shown.forEach((text, p) => {
      if (!text.trim()) return;
      const para = run.paras[p];
      if (para.story !== story) {
        story = para.story;
        out.push(`<h3 class="zf-group-title">${story === 'endnote' ? 'Endnotes' : 'Footnotes'}</h3>`);
      }
      let html = '';
      let at = 0;
      for (const [a, b, what] of marks[p].sort((x, y) => x[0] - y[0])) {
        if (a < at) continue;
        html += `${esc(text.slice(at, a))}<span class="zf-m" role="button" tabindex="-1" data-on-click="zf:openHere" ${what}>${esc(text.slice(a, b))}</span>`;
        at = b;
      }
      const kind = para.story === 'body' && Number.isInteger(para.level) ? ' head' : inList(p) ? ' list' : '';
      out.push(`<p class="zf-p${kind}" data-label="${esc(run.labels[p])}">${html}${esc(text.slice(at))}${uncited.has(p) ? ' <span class="zf-uncited">nothing cites it</span>' : ''}</p>`);
    });
    return out.join('');
  }

  /** Noted as it is scrolled, and before it is drawn: once put away, the text no longer says where it stood. */
  function noteTop() {
    const host = $('zfDocText');
    if (shownText && host.clientHeight) shownOf.top = host.scrollTop;
  }
  $('zfDocText').addEventListener('scroll', noteTop, { passive: true });

  function renderDocument() {
    noteTop();
    const host = $('zfDocText');
    const { run } = state;
    $('zfDocEmpty').hidden = !!run;
    $('zfMarks').hidden = !run;
    host.hidden = !run;
    if (!run) {
      host.replaceChildren();
      shownText = null;
      opened = null;
      return;
    }
    if (shownText !== run.parsed) {
      const top = shownOf.name === state.doc.name ? shownOf.top : 0;
      shownOf.name = state.doc.name;
      const focused = !!host.querySelector('.zf-here') && host.querySelector('.zf-here').contains(document.activeElement);
      host.innerHTML = documentHtml(run);
      host.scrollTop = top;
      shownText = run.parsed;
      if (opened) reopen(focused);
    }
    const n = Object.fromEntries(MARKS.map((m) => [m.id, 0]));
    for (const el of host.querySelectorAll('.zf-m')) {
      const id = el.dataset.ref ? markOf(workOf(Number(el.dataset.ref))) : 'aside';
      el.className = `zf-m ${id}${el.classList.contains('open') ? ' open' : ''}`;
      n[id]++;
    }
    $('zfMarks').innerHTML = MARKS.filter((m) => n[m.id]).map((m) => `<button type="button" class="zf-chip" data-on-click="zf:nextMark" data-mark="${m.id}" aria-label="${m.label}, ${n[m.id].toLocaleString('en')}: go to the next"><span class="zf-m ${m.id}">${m.label}</span><span class="zf-count">${n[m.id].toLocaleString('en')}</span></button>`).join('')
      || '<span class="zf-where">No citation was found.</span>';
    redrawHere();
  }

  const markAt = (o) => $('zfDocText').querySelector(o.ref !== undefined ? `.zf-m[data-ref="${o.ref}"]` : `.zf-m[data-aside="${o.aside}"]`);

  function hereHtml() {
    const { run } = state;
    if (opened.ref !== undefined) return cardHtml(workOf(opened.ref), true);
    return asideHtml(run.aside.get(ZFParse.refKey(run.parsed.aside[opened.aside].ref)));
  }

  /** The card under a paragraph, put in, with the keyboard on it. */
  function openHere(mark, focus = true) {
    closeHere(false);
    opened = mark.dataset.ref ? { ref: Number(mark.dataset.ref) } : { aside: Number(mark.dataset.aside) };
    mark.classList.add('open');
    const box = document.createElement('div');
    box.className = 'zf-here zf-cardlist';
    const html = hereHtml();
    const card = makeCard(html);
    card.zfHtml = html;
    card.tabIndex = 0;
    box.append(card);
    mark.closest('.zf-p').after(box);
    if (focus) card.focus({ preventScroll: true });
    box.scrollIntoView({ block: 'nearest' });
  }

  function closeHere(focus = true) {
    if (!opened) return;
    const mark = markAt(opened);
    const box = $('zfDocText').querySelector('.zf-here');
    if (box) box.remove();
    if (mark) { mark.classList.remove('open'); if (focus) mark.focus({ preventScroll: true }); }
    opened = null;
  }

  /** The open card as its reference stands now. */
  function redrawHere() {
    const card = opened && $('zfDocText').querySelector('.zf-here .zf-item');
    if (!card) return;
    const html = hereHtml();
    if (card.zfHtml === html) return;
    const had = card.contains(document.activeElement);
    const fresh = makeCard(html);
    fresh.zfHtml = html;
    fresh.tabIndex = 0;
    card.replaceWith(fresh);
    if (had) fresh.focus({ preventScroll: true });
  }

  /** After another reading of the text, the card where it was: what was a
      reference may have been put aside, or the other way round. */
  function reopen(focused) {
    const { parsed } = state.run;
    const { para, start } = opened;
    const ref = parsed.refs.findIndex((r) => parsed.groups[r.group].para === para && r.span[0] === start);
    const aside = parsed.aside.findIndex((a) => a.para === para && a.start === start);
    opened = null;
    const mark = ref >= 0 ? markAt({ ref }) : aside >= 0 ? markAt({ aside }) : null;
    if (mark) openHere(mark, focused);
  }
  /** Where the open card's citation is, for `reopen` to find it by. */
  function noteOpened() {
    if (!opened || !state.run) return;
    const { parsed } = state.run;
    if (opened.ref !== undefined) { const r = parsed.refs[opened.ref]; Object.assign(opened, { para: parsed.groups[r.group].para, start: r.span[0] }); } else {
      const a = parsed.aside[opened.aside];
      Object.assign(opened, { para: a.para, start: a.start });
    }
  }

  /** A reference shown in the text, its card open under it. */
  function showInDocument(i) {
    ui.showTab('doc');
    const mark = markAt({ ref: i });
    if (!mark) return;
    openHere(mark);
    mark.scrollIntoView({ block: 'center' });
  }

  /** To the next mark of a kind after the open one, or after the last one
      come to, and round from the end to the beginning. */
  let last = null;
  function nextMark(kind) {
    const all = [...$('zfDocText').querySelectorAll('.zf-m')];
    const from = opened ? all.indexOf(markAt(opened)) : last ? all.indexOf(last) : -1;
    const next = all.find((m, k) => k > from && m.classList.contains(kind)) || all.find((m) => m.classList.contains(kind));
    if (!next) return;
    last = next;
    openHere(next);
    next.scrollIntoView({ block: 'center' });
  }

  /* ---------------------------------------------------------------------
     Resolved and All citations
     --------------------------------------------------------------------- */
  /** Whether a row's text has all the words of a filter. */
  const hasWords = (text, filter) => { const t = ZFParse.fold(text); return ZFParse.fold(filter).split(' ').every((w) => t.includes(w)); };

  /** A select's options, with how many rows each leaves: [[value, label, n]]. */
  function setOptions(id, options, value) {
    const select = $(id);
    const html = options.map(([v, label, n]) => `<option value="${v}">${esc(label)} (${n.toLocaleString('en')})</option>`).join('');
    if (select.zfHtml !== html) { select.innerHTML = html; select.zfHtml = html; }
    select.value = options.some(([v]) => v === value) ? value : '';
  }

  const RESTS = [['name', 'Name and year alone'], ['title', 'The title in the reference list'], ['number', 'A report number, designation or key'], ['you', 'Your choice']];

  function renderLinked() {
    const host = $('zfLinked');
    const { run } = state;
    const filter = state.filters.linked;
    $('zfLinkedEmpty').hidden = !!run;
    $('zfLinkedBar').hidden = !run;
    renderReport();
    if (!run) { host.innerHTML = ''; return; }
    const linked = worksInOrder().map((work) => ({ work, s: stand(work) })).filter(({ s }) => RESOLVED.has(s.status));
    for (const l of linked) l.rests = restsOn(l.work, l.s);
    const count = (kind) => linked.filter((l) => l.rests.kind === kind).length;
    setOptions('zfLinkedKind', [['', 'All links', linked.length], ...RESTS.map(([id, label]) => [id, label, count(id)]).filter(([, , n]) => n)], filter.state);
    const rows = [];
    for (const { work, s, rests } of linked) {
      if ($('zfLinkedKind').value && rests.kind !== $('zfLinkedKind').value) continue;
      const { ref, result } = work;
      if (filter.text && !hasWords(`${work.label} ${itemText(s.item)} ${s.item.key} ${ref.entry ? ref.entry.text : ''}`, filter.text)) continue;
      const n = numberOf(work.key);
      const action = s.status === 'matched'
        ? `<button type="button" class="zf-btn tiny secondary" data-on-click="zf:unlink" data-work="${n}">Unlink</button>`
        : `<button type="button" class="zf-btn tiny secondary" data-on-click="zf:withdraw" data-work="${n}">Undo</button>`;
      const cand = result.candidates.find((c) => c.item === s.item);
      const entry = ref.entry ? `<span class="zf-entry"><b>In the list:</b> ${esc(clip(ref.entry.text, 260))}</span>` : '';
      rows.push(`<tr data-work="${n}"><td><b>${esc(work.label)}</b><br>${placesOf(work)}${ref.abbrev ? `<br>${nameTag(work)}` : ''}</td><td>${itemLine(s.item)}${entry}</td>`
        + `<td><span class="zf-status-tag ${rests.kind === 'name' ? 'sug' : 'ok'}">${esc(rests.text)}</span></td><td class="num">${s.status === 'picked' || !cand ? '' : esc(howFound(cand).replace(/^.* · /u, ''))}</td><td>${action}</td></tr>`);
    }
    host.innerHTML = rows.length
      ? `<table class="zf-table"><thead><tr><th>Reference</th><th>Zotero item</th><th>What the link rests on</th><th>Fit</th><th></th></tr></thead><tbody>${rows.join('')}</tbody></table>`
      : `<p class="zf-empty">${linked.length ? 'No link has those words.' : 'No reference is resolved yet.'}</p>`;
  }

  /** In a table: the first place, and the way to all of them when there are more. */
  function placesOf(work) {
    const count = work.at.length;
    return placeButton(work.at[0]) + (count > 1 ? ` <button type="button" class="zf-link zf-where" data-on-click="zf:allOf" data-work="${numberOf(work.key)}">all ${count.toLocaleString('en')} places</button>` : '');
  }

  /** What the last save did, over the links. */
  function renderReport() {
    const host = $('zfSaveReport');
    const rep = state.report;
    host.innerHTML = rep ? ui.reportHtml(rep) : '';
  }

  const ALL_STATES = [['ok', 'Resolved', (s) => RESOLVED.has(s)], ['decide', 'To decide', (s) => TO_DECIDE.has(s)], ['none', 'Not found', (s) => STATUS[s][1] === 'none'], ['left', 'Left as text', (s) => s === 'left']];

  function renderAllTab() {
    const host = $('zfAll');
    const { run } = state;
    const filter = state.filters.all;
    $('zfAllEmpty').hidden = !!run;
    $('zfAllBar').hidden = !run;
    if (!run) { host.innerHTML = ''; return; }
    const standing = new Map(worksInOrder().map((w) => [w.key, stand(w)]));
    const statuses = run.parsed.refs.map((r) => standing.get(r.key).status);
    setOptions('zfAllKind', [['', 'All states', statuses.length], ...ALL_STATES.map(([id, label, is]) => [id, label, statuses.filter(is).length]).filter(([, , n]) => n)], filter.state);
    const is = (ALL_STATES.find(([id]) => id === $('zfAllKind').value) || [])[2];
    const rows = [];
    run.parsed.refs.forEach((ref, i) => {
      const work = workOf(i);
      const s = standing.get(ref.key);
      if (is && !is(s.status)) return;
      const [label, tone] = STATUS[s.status];
      const best = s.item || (s.status === 'left' || STATUS[s.status][1] === 'none' ? null : work.result.candidates[0] && work.result.candidates[0].item);
      if (filter.text && !hasWords(`${run.labels[run.parsed.groups[ref.group].para]} ${work.label} ${label} ${itemText(best)}`, filter.text)) return;
      const plain = ref.at && ref.bold === false ? ' <span class="zf-kind">not in bold</span>' : '';
      rows.push(`<tr><td class="nowrap">${placeButton(i)}</td><td><b>${esc(work.label)}</b>${plain}</td><td><span class="zf-status-tag ${tone}">${esc(label)}</span></td><td>${best ? itemLine(best) : ''}</td></tr>`);
    });
    host.innerHTML = rows.length
      ? `<table class="zf-table"><thead><tr><th>Where</th><th>Reference</th><th>State</th><th>Zotero item</th></tr></thead><tbody>${rows.join('')}</tbody></table>`
      : `<p class="zf-empty">${run.parsed.refs.length ? 'No citation has those words.' : 'No citation was found in the document.'}</p>`;
  }

  /* ---------------------------------------------------------------------
     Reference list
     --------------------------------------------------------------------- */
  /** The works cited that no entry of the list is for, where there is a list. */
  const notInList = () => (state.run.parsed.lists.length ? worksInOrder().filter(({ ref }) => !ref.entry && !ref.entries && !ref.target) : []);

  function renderRefs() {
    const host = $('zfRefs');
    const { run } = state;
    $('zfRefsEmpty').hidden = !!run;
    $('zfRefsBar').hidden = !run;
    if (!run) { host.innerHTML = ''; return; }
    const { lists } = run.parsed;
    const out = ['<div class="zf-refs">'];
    const chips = [];
    const heading = (title, n, chip) => {
      const id = `zfRefs-${chips.length}`;
      if (chip) chips.push(`<button type="button" class="zf-chip" data-on-click="zf:toSection" data-to="${id}">${chip}<span class="zf-count">${n.toLocaleString('en')}</span></button>`);
      return `<h3${chip ? ` id="${id}" tabindex="-1"` : ''}>${title}${n === undefined ? '' : `<small class="zf-where"> ${n.toLocaleString('en')}</small>`}</h3>`;
    };
    out.push(heading(lists.length > 1 ? 'The reference lists' : 'The reference list', lists.length > 1 ? lists.length : undefined));
    if (!lists.length) {
      out.push('<p>No reference list was recognised: neither a heading such as “References” or “Referenser” with entries under it, nor a long run of entries. Every paragraph was searched for citations.</p>');
    }
    for (const list of lists) {
      const end = list.end === null ? 'It runs to the end of the document.' : `It ends before ${esc(run.labels[list.end])}: “${esc(clip(run.shown[list.end], 70))}”; what follows is searched for citations again.`;
      out.push(`<p>It begins at ${esc(run.labels[list.start])}: “${esc(clip(run.shown[list.start], 90))}”, with ${plural(list.entries.length, 'entry', 'entries')}. ${end} Paragraphs inside it are not searched for citations.</p>`);
    }

    const lacking = notInList();
    if (lists.length) {
      out.push(heading('Cited, and not in the list', lacking.length, 'Not in the list'));
      out.push(lacking.length ? `<ul class="zf-reflist">${lacking.map((w) => {
        const near = ZFParse.nearestEntries(run.parsed, w.ref, 2);
        return `<li><b>${esc(w.label)}</b> ${placesOf(w)}${near.map((e) => `<span class="zf-entry"><b>Near it:</b> ${esc(clip(e.text, 240))}</span>`).join('')}</li>`;
      }).join('')}</ul>` : '<p>Every work cited has an entry.</p>');
      out.push(heading('Entries nothing cites', run.uncited.length, 'Nothing cites'));
      out.push(run.uncited.length ? `<ol class="zf-reflist">${run.uncited.map((e) => `<li>${esc(e.text)}</li>`).join('')}</ol>` : '<p>Every entry that was read is cited somewhere.</p>');
      const { entries } = ui.missingWorks();
      out.push(heading('Cited, in the list, and not in the library', entries.length, 'Not in the library'));
      out.push(entries.length ? `<p>Export → For Zotero makes a file of these that Zotero imports.</p><ul class="zf-reflist">${entries.map((e) => `<li>${esc(e.text)}</li>`).join('')}</ul>` : '<p>None.</p>');
    }

    out.push(heading('Zotero citations already in the document', run.kept.length, 'Already Zotero'));
    if (run.kept.length) {
      out.push('<p>Left as they are, and counted as cited above.</p><ul class="zf-reflist">');
      for (const e of run.kept.slice(0, 300)) out.push(`<li>${esc(e.items.map((it) => `${it.surname || '?'} ${it.year || ''}`.trim()).join('; ') || '(no item data)')}</li>`);
      if (run.kept.length > 300) out.push(`<li>and ${(run.kept.length - 300).toLocaleString('en')} more</li>`);
      out.push('</ul>');
    } else {
      out.push('<p>None.</p>');
    }
    out.push('</div>');
    host.innerHTML = out.join('');
    $('zfRefsBar').innerHTML = chips.join('');
  }

  /* ---------------------------------------------------------------------
     The tabs' numbers, and the tab in view
     --------------------------------------------------------------------- */
  function renderTabCounts() {
    const { run } = state;
    const set = (tab, n, attention) => {
      const b = $(`zfTab-${tab}`);
      const old = b.querySelector('.zf-count');
      if (old) old.remove();
      if (n === null) return;
      const span = document.createElement('span');
      span.className = `zf-count${attention ? ' attention' : ''}`;
      span.textContent = n.toLocaleString('en');
      b.appendChild(span);
    };
    if (!run) { for (const t of ['review', 'linked', 'all', 'refs']) set(t, null); return; }
    const c = counts();
    const lacking = notInList().length + run.uncited.length;
    set('review', c.review + c.missing, c.review + c.missing > 0);
    set('linked', c.resolved, false);
    set('all', run.parsed.refs.length, false);
    set('refs', lacking, lacking > 0);
  }

  const DRAW = { review: renderReview, doc: renderDocument, linked: renderLinked, all: renderAllTab, refs: renderRefs, help: () => {} };
  /** The tab in view, drawn if anything changed since it was. */
  function renderTab() {
    const { tab } = state;
    if (state.drawn.has(tab)) return;
    state.drawn.add(tab);
    // (a table is drawn whole: the keyboard goes back to the row it was in, or the one that took its place)
    const host = { linked: $('zfLinked') }[tab];
    const row = host && host.contains(document.activeElement) ? document.activeElement.closest('tr') : null;
    const at = row ? [...host.querySelectorAll('tbody tr')].indexOf(row) : -1;
    DRAW[tab]();
    if (at < 0) return;
    const rows = host.querySelectorAll('tbody tr');
    const button = rows.length ? rows[Math.min(at, rows.length - 1)].querySelector('td:last-child button') : null;
    if (button) button.focus({ preventScroll: true });
  }

  function filterChanged(which, part, value) {
    state.filters[which][part] = value;
    if (which === 'linked') renderLinked(); else renderAllTab();
  }

  registerActions({
    'zf:openHere': (ev, el) => { if (el.classList.contains('open')) closeHere(); else { last = el; openHere(el); } },
    'zf:closeHere': () => closeHere(),
    'zf:nextMark': (ev, el) => nextMark(el.dataset.mark),
    'zf:docKey': (ev) => {
      if (ev.key === 'Escape' && opened && !ev.target.matches('input')) { ev.preventDefault(); closeHere(); return; }
      if (ev.target.matches('.zf-m') && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ev.target.click(); return; }
      cardKey(ev);
    },
    'zf:allOf': (ev, el) => {
      Object.assign(state.filters.all, { text: workAt(el).label, state: '' });
      $('zfAllText').value = state.filters.all.text;
      state.drawn.delete('all');
      ui.showTab('all', true);
    },
    'zf:toSection': (ev, el) => {
      const h = $(el.dataset.to);
      h.scrollIntoView({ block: 'start' });
      h.focus({ preventScroll: true });
    },
    'zf:filterLinked': (ev, el) => filterChanged('linked', 'text', el.value),
    'zf:filterLinkedKind': (ev, el) => filterChanged('linked', 'state', el.value),
    'zf:filterAll': (ev, el) => filterChanged('all', 'text', el.value),
    'zf:filterAllKind': (ev, el) => filterChanged('all', 'state', el.value),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderTabCounts, renderTab, showInDocument, noteOpened,
  });
}(ZFUi));
