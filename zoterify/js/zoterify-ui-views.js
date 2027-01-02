/* ==========================================================================
   ZOTERIFY.HTML, THE PAGE: THE TABS THAT SHOW WHAT WAS FOUND

   Document         the text of the document, each citation in it marked by
                    where it stands. A press on one opens its card under
                    the paragraph. The numbers of a range, "[1–3]", stand in
                    one place and share a mark: over the card are the others.
   Resolved         the references linked to an item, with what each link
                    rests on and whether it has been looked over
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
    $, esc, state, plural, cut, clip, STATUS, NUMBER_STYLES, RESOLVED, TO_DECIDE, stand, workOf, worksInOrder, counts,
    // zoterify-ui-cards.js
    numberOf, workAt, itemLine, itemText, textHtml, spanOf, placeButton, nameTag, howFound, restsOn, cardHtml, asideHtml, makeCard,
    // zoterify-ui-review.js
    renderReview, cardKey, decided,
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

  /* What a card can be opened of is `one`: { ref } or { aside }, a place in run.parsed.refs or in run.parsed.aside. */
  let shownText = null;  // the reading of the document (run.parsed) whose text is in the page
  const shownOf = { name: '', top: 0 }; // the document it is of, and how far down it stands
  let opened = null;     // the one whose card is open, with its placeOf()
  let last = {};         // the one opened last

  /** The kind a one is of. */
  const kindOf = ({ ref }) => (ref === undefined ? 'aside' : MARKS.find((m) => m.of(stand(workOf(ref)).status)).id);
  const marksIn = () => [...$('zfDocText').querySelectorAll('.zf-p .zf-m')];
  /** What a mark stands for: the references of its place, or what was put aside there. */
  const onesOf = (mark) => (mark.dataset.refs ? mark.dataset.refs.split(' ').map((i) => ({ ref: Number(i) })) : [{ aside: Number(mark.dataset.aside) }]);
  /** The one of a mark that most is left to do about: the mark has its colour, and a press opens it. */
  const MOST = ['none', 'sug', 'stays', 'ok', 'aside'];
  const mostOf = (mark) => onesOf(mark).sort((a, b) => MOST.indexOf(kindOf(a)) - MOST.indexOf(kindOf(b)))[0];
  const markAt = ({ ref, aside }) => $('zfDocText').querySelector(ref === undefined ? `[data-aside="${aside}"]` : `[data-refs~="${ref}"]`);
  /** Where a one stands, [start, end) of a paragraph, and the key it goes by. */
  function placeOf({ ref, aside }) {
    const { refs, groups, aside: put } = state.run.parsed;
    if (ref === undefined) { const a = put[aside]; return { para: a.para, start: a.start, end: a.end, key: ZFParse.refKey(a.ref) }; }
    const r = refs[ref];
    return { para: groups[r.group].para, start: r.span[0], end: r.span[1], key: r.key };
  }

  /** The paragraphs, with a mark for every place a reference stands and for all that was put aside. */
  function documentHtml(run) {
    const marks = run.shown.map(() => []);
    run.parsed.refs.forEach((ref, i) => {
      const own = marks[run.parsed.groups[ref.group].para];
      const [a, b] = spanOf(ref);
      const before = own[own.length - 1];
      if (before && before.a === a) before.refs.push(i); else own.push({ a, b, refs: [i] });
    });
    run.parsed.aside.forEach((x, i) => marks[x.para].push({ a: x.start, b: x.end, aside: i }));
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
      for (const { a, b, refs, aside } of marks[p].sort((x, y) => x.a - y.a)) {
        const what = refs ? `data-refs="${refs.join(' ')}"` : `data-aside="${aside}"`;
        html += `${textHtml(p, at, a)}<span class="zf-m" role="button" tabindex="-1" data-on-click="zf:openHere" ${what}>${textHtml(p, a, b)}</span>`;
        at = b;
      }
      const kind = para.story === 'body' && Number.isInteger(para.level) ? ' head' : inList(p) ? ' list' : '';
      out.push(`<p class="zf-p${kind}" data-label="${esc(run.labels[p])}">${html}${textHtml(p, at, text.length)}${uncited.has(p) ? ' <span class="zf-uncited">nothing cites it</span>' : ''}</p>`);
    });
    return out.join('');
  }

  function renderDocument() {
    const host = $('zfDocText');
    const { run } = state;
    if (shownText) shownOf.top = host.scrollTop; // (once put away, the text no longer says where it stood)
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
      if (shownOf.name !== state.doc.name) { Object.assign(shownOf, { name: state.doc.name, top: 0 }); opened = null; last = {}; }
      const { top } = shownOf;
      host.innerHTML = documentHtml(run);
      host.scrollTop = top;
      shownText = run.parsed;
      if (opened) reopen();
    }
    const n = Object.fromEntries(MARKS.map((m) => [m.id, 0]));
    for (const el of marksIn()) {
      for (const one of onesOf(el)) n[kindOf(one)]++;
      el.className = `zf-m ${kindOf(mostOf(el))}${el.classList.contains('open') ? ' open' : ''}`;
    }
    $('zfMarks').innerHTML = MARKS.filter((m) => n[m.id]).map((m) => `<button type="button" class="zf-chip" data-on-click="zf:nextMark" data-mark="${m.id}" aria-label="${m.label}, ${n[m.id].toLocaleString('en')}: go to the next"><span class="zf-m ${m.id}">${m.label}</span><span class="zf-count">${n[m.id].toLocaleString('en')}</span></button>`).join('')
      || '<span class="zf-where">No citation was found.</span>';
    if (opened) drawHere();
  }

  /** Over the card: the references that share its place, when there are several, each with how it stands. */
  function sharingHtml() {
    const all = onesOf(markAt(opened));
    if (all.length < 2) return '';
    return all.map(({ ref }) => {
      const work = workOf(ref);
      const [label, tone] = STATUS[stand(work).status];
      return `<button type="button" class="zf-chip" data-on-click="zf:openRef" data-ref="${ref}" aria-pressed="${ref === opened.ref}">${esc(work.label)} <span class="zf-status-tag ${tone}">${esc(label)}</span></button>`;
    }).join('');
  }

  /** The open card, and what is over it, as things stand now: what reads as it did is left alone. */
  function drawHere() {
    const box = $('zfDocText').querySelector('.zf-here');
    const over = box.querySelector('.zf-chips');
    const sharing = sharingHtml();
    if (over.zfHtml !== sharing) { over.innerHTML = sharing; over.zfHtml = sharing; }
    over.hidden = !sharing;
    const html = opened.ref === undefined ? asideHtml(state.run.aside.get(opened.key)) : cardHtml(workOf(opened.ref), true);
    const old = box.querySelector('.zf-item');
    if (old && old.zfHtml === html) return;
    const card = makeCard(html);
    card.zfHtml = html;
    card.tabIndex = 0;
    if (old) old.replaceWith(card); else box.append(card);
  }

  /** A card under its paragraph, put in, with the keyboard on it. */
  function openHere(one, focus = true) {
    closeHere(false);
    last = one;
    opened = Object.assign({}, one, placeOf(one));
    const mark = markAt(one);
    mark.classList.add('open');
    const box = document.createElement('div');
    box.className = 'zf-here';
    box.innerHTML = '<div class="zf-chips" role="group" aria-label="The references that stand here"></div>';
    mark.closest('.zf-p').after(box);
    drawHere();
    if (focus) box.querySelector('.zf-item').focus({ preventScroll: true });
    box.scrollIntoView({ block: 'nearest' });
  }

  function closeHere(focus = true) {
    if (!opened) return;
    const mark = markAt(opened);
    $('zfDocText').querySelector('.zf-here').remove();
    mark.classList.remove('open');
    if (focus) mark.focus({ preventScroll: true });
    opened = null;
  }

  /** After another reading of the text, the card where it was: what was a
      reference may have been put aside with the others of its bracket, or be
      one again. */
  function reopen() {
    const was = opened;
    opened = null;
    const there = marksIn().flatMap(onesOf).map((one) => ({ one, at: placeOf(one) }))
      .filter(({ at }) => at.para === was.para && at.start < was.end && was.start < at.end);
    const again = there.find(({ at }) => at.key === was.key) || there[0];
    if (again) openHere(again.one, false);
  }

  /** One come to from elsewhere: its card open, and its place in the middle of what is seen. */
  function goTo(one) {
    openHere(one);
    markAt(one).scrollIntoView({ block: 'center' });
  }
  function showInDocument(ref) {
    ui.showTab('doc');
    goTo({ ref });
  }

  /** On from the one opened last: to the next of a kind, round from the end to the beginning; or to the one after or before it. */
  const isLast = (one) => one.ref === last.ref && one.aside === last.aside;
  function nextOf(kind) {
    const all = marksIn().flatMap(onesOf);
    const from = all.findIndex(isLast);
    const is = (one) => kindOf(one) === kind;
    goTo(all.find((one, k) => k > from && is(one)) || all.find(is));
  }
  function stepBy(step) {
    const all = marksIn().flatMap(onesOf);
    const next = all[all.findIndex(isLast) + step];
    if (next) goTo(next);
  }

  /* ---------------------------------------------------------------------
     Resolved and All citations
     --------------------------------------------------------------------- */
  /** Whether a row's text has all the words of a filter. */
  const hasWords = (text, filter) => {
    const t = ZFParse.fold(text);
    // ("[1]" as it is typed: without its brackets it is in every year of this century)
    return filter.split(/\s+/u).every((w) => (/[[\]]/u.test(w) ? text.includes(w) : ZFParse.fold(w).split(' ').every((x) => t.includes(x))));
  };

  /** A select's options, with how many rows each leaves: [[value, label, n]]. */
  function setOptions(id, options, value) {
    const select = $(id);
    const html = options.map(([v, label, n]) => `<option value="${v}">${esc(label)} (${n.toLocaleString('en')})</option>`).join('');
    if (select.zfHtml !== html) { select.innerHTML = html; select.zfHtml = html; }
    select.value = options.some(([v]) => v === value) ? value : '';
  }

  /* A table's rows in the order asked for by its headings: a press sorts by one, the next turns it round, the third gives back the order of the document. */
  const byWord = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;
  function sorted(rows, table) {
    const { by, down } = state.sort[table];
    if (!by) return rows;
    return rows.sort((a, b) => (down ? byWord(b.sort[by], a.sort[by]) : byWord(a.sort[by], b.sort[by])));
  }
  /** The headings: [[what it is sorted by, or '', the words]]. */
  const headRow = (table, heads) => `<thead><tr>${heads.map(([by, words]) => {
    const on = by && state.sort[table].by === by;
    return `<th scope="col"${on ? ` aria-sort="${state.sort[table].down ? 'descending' : 'ascending'}"` : ''}${by ? ` data-words="${words}"` : ''}>${by ? `<button type="button" class="zf-sort" data-on-click="zf:sort" data-table="${table}" data-by="${by}">${words}</button>` : words}</th>`;
  }).join('')}</tr></thead>`;
  function sortBy(table, by) {
    const s = state.sort[table];
    state.sort[table] = s.by !== by ? { by, down: false } : s.down ? { by: '', down: false } : { by, down: true };
    if (table === 'linked') renderLinked(); else renderAllTab();
    $(table === 'linked' ? 'zfLinked' : 'zfAll').querySelector(`[data-by="${by}"]`).focus({ preventScroll: true });
  }

  const RESTS = [['name', 'Name and year alone'], ['title', 'The title in the reference list'], ['number', 'A report number, designation or key'], ['you', 'Your choice']];

  /** Whether the user has seen to a link: made it, or looked it over. */
  const isLooked = (work, s) => s.status !== 'matched' || state.book.isSeen(work.key, s.item.uri);
  /** The references linked, in order: { work, s, rests, looked, same }, `same` being the others that go to the same
      item without having the same entry. */
  function linkedWorks() {
    const linked = worksInOrder().map((work) => ({ work, s: stand(work) })).filter(({ s }) => RESOLVED.has(s.status));
    const toItem = new Map();
    for (const l of linked) toItem.set(l.s.item, [...(toItem.get(l.s.item) || []), l.work]);
    for (const l of linked) {
      l.rests = restsOn(l.work, l.s);
      l.looked = isLooked(l.work, l.s);
      l.same = toItem.get(l.s.item).filter((w) => w !== l.work && !(w.ref.entry && w.ref.entry === l.work.ref.entry));
    }
    return linked;
  }
  /** Those shown: by the words and the choice over the table. */
  function linkedShown(linked) {
    const { text } = state.filters.linked;
    const kind = $('zfLinkedKind').value;
    return linked.filter((l) => (!kind || (kind === 'look' ? !l.looked : kind === 'same' ? l.same.length : l.rests.kind === kind))
      && (!text || hasWords(`${l.work.label} ${itemText(l.s.item)} ${l.s.item.key} ${l.work.ref.entry ? l.work.ref.entry.text : ''}`, text)));
  }

  function renderLinked() {
    const host = $('zfLinked');
    const { run } = state;
    $('zfLinkedEmpty').hidden = !!run;
    $('zfLinkedBar').hidden = !run;
    if (!run) { host.innerHTML = ''; return; }
    const linked = linkedWorks();
    const count = (kind) => linked.filter((l) => l.rests.kind === kind).length;
    const toLook = linked.filter((l) => !l.looked).length;
    setOptions('zfLinkedKind', [['', 'All links', linked.length], ['look', 'To look over', toLook], ['same', 'Several references to one item', linked.filter((l) => l.same.length).length],
      ...RESTS.map(([id, label]) => [id, `By: ${label.toLowerCase()}`, count(id)])].filter(([id, , n]) => n || !id), state.filters.linked.state);
    const shown = linkedShown(linked);
    const rows = shown.map((l) => {
      const { work, s, rests } = l;
      const { ref, result } = work;
      const n = numberOf(work.key);
      const matched = s.status === 'matched';
      const action = matched
        ? `<button type="button" class="zf-btn tiny secondary" data-on-click="zf:unlink" data-work="${n}">Unlink</button>`
        : `<button type="button" class="zf-btn tiny secondary" data-on-click="zf:withdraw" data-work="${n}">Undo</button>`;
      const cand = result.candidates.find((c) => c.item === s.item);
      const fit = cand ? howFound(cand).replace(/^.* · /u, '') : '';
      const entry = ref.entry ? `<span class="zf-entry"><b>In the list:</b> ${esc(clip(ref.entry.text, 260))}</span>` : '';
      const same = l.same.length ? `<span class="zf-same">The same item as ${esc(clip(l.same.map((w) => w.label).join(', '), 160))}</span>` : '';
      return {
        sort: { look: l.looked ? 1 : 0, ref: work.label, item: itemText(s.item), rests: rests.text, fit: parseFloat(fit) || 0 },
        html: `<tr data-work="${n}"><td class="look">${matched ? `<label class="zf-look"><input type="checkbox" data-on-change="zf:look" data-work="${n}"${l.looked ? ' checked' : ''} aria-label="${esc(work.label)}: looked over"><span>looked over</span></label>` : '<span class="zf-where">yours</span>'}</td>`
          + `<td><b>${esc(work.label)}</b><br>${placesOf(work)}${ref.abbrev ? `<br>${nameTag(work)}` : ''}</td><td>${itemLine(s.item)}${entry}${same}</td>`
          + `<td><span class="zf-status-tag ${rests.kind === 'name' ? 'sug' : 'ok'}">${esc(rests.text)}</span></td><td class="num">${esc(fit)}</td><td>${action}</td></tr>`,
      };
    });
    host.innerHTML = rows.length
      ? `<table class="zf-table">${headRow('linked', [['look', 'Looked over'], ['ref', 'Reference'], ['item', 'Zotero item'], ['rests', 'What the link rests on'], ['fit', 'Fit'], ['', '']])}<tbody>${sorted(rows, 'linked').map((r) => r.html).join('')}</tbody></table>`
      : `<p class="zf-empty">${linked.length ? 'No link has those words.' : 'No reference is resolved yet.'}</p>`;
    const some = shown.filter((l) => !l.looked).length;
    $('zfLooked').textContent = !linked.length ? '' : toLook ? `${(linked.length - toLook).toLocaleString('en')} of ${linked.length.toLocaleString('en')} looked over` : 'All looked over';
    $('zfLookAll').hidden = some < 2;
    $('zfLookAll').textContent = `Mark ${some === toLook ? 'all' : 'these'} ${some.toLocaleString('en')}`;
  }

  /** Links marked as looked over, or not. */
  const leftToLook = () => { const n = linkedWorks().filter((l) => !l.looked).length; return n ? `${plural(n, 'link')} left to look over.` : 'Every link has been looked over.'; };
  const seenEntry = ({ work, s }) => ({ key: work.key, how: 'seen', label: work.label, uri: s.item.uri, what: cut(itemText(s.item), 200) });
  function look(el) {
    const work = workAt(el);
    if (el.checked) state.book.decide(seenEntry({ work, s: stand(work) })); else state.book.unsee([work.key], work.label);
    decided(`${work.label}: ${el.checked ? 'looked over' : 'to look over again'}.`, leftToLook());
  }
  function lookAll() {
    const some = linkedShown(linkedWorks()).filter((l) => !l.looked);
    state.book.decideAll(some.map(seenEntry), plural(some.length, 'link'));
    decided(`${plural(some.length, 'link')} looked over.`, leftToLook());
  }

  /** In a table: the first place, and the way to all of them when there are more. */
  function placesOf(work) {
    const count = work.at.length;
    return placeButton(work.at[0]) + (count > 1 ? ` <button type="button" class="zf-link zf-where" data-on-click="zf:allOf" data-work="${numberOf(work.key)}">${count === 2 ? 'both' : `all ${count.toLocaleString('en')}`} places</button>` : '');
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
    if (!run.works.has(filter.work)) filter.work = ''; // one of another document
    const rows = [];
    run.parsed.refs.forEach((ref, i) => {
      const work = workOf(i);
      const s = standing.get(ref.key);
      if (is && !is(s.status)) return;
      const [label, tone] = STATUS[s.status];
      const best = s.item || (s.status === 'left' || STATUS[s.status][1] === 'none' ? null : work.result.candidates[0] && work.result.candidates[0].item);
      if (filter.work && ref.key !== filter.work) return;
      if (filter.text && !filter.work && !hasWords(`${run.labels[run.parsed.groups[ref.group].para]} ${work.label} ${label} ${itemText(best)}`, filter.text)) return;
      const plain = ref.at && ref.bold === false ? ' <span class="zf-kind">not in bold</span>' : '';
      rows.push({
        sort: { where: i, ref: work.label, state: label, item: itemText(best) },
        html: `<tr><td class="nowrap">${placeButton(i)}</td><td><b>${esc(work.label)}</b>${plain}</td><td><span class="zf-status-tag ${tone}">${esc(label)}</span></td><td>${best ? itemLine(best) : ''}</td></tr>`,
      });
    });
    host.innerHTML = rows.length
      ? `<table class="zf-table">${headRow('all', [['where', 'Where'], ['ref', 'Reference'], ['state', 'State'], ['item', 'Zotero item']])}<tbody>${sorted(rows, 'all').map((r) => r.html).join('')}</tbody></table>`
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
    if (run.parsed.refs.some((ref) => ref.num !== null)) out.push(`<p>The text cites with ${NUMBER_STYLES[run.style]}. Another way can be chosen under Matching, Numbered citations.</p>`);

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
    if (run.apart.length) {
      out.push(heading('In text boxes, headers and footers', run.apart.length, 'In text boxes'));
      out.push(`<p>These stay text: this page does not change what stands there. Put them in with Zotero, in Word. They are counted as cited above.</p><ul class="zf-reflist">${run.apart.map((a) => `<li>${esc(a.text)} <span class="zf-where">${esc(a.where)}</span></li>`).join('')}</ul>`);
    }
    out.push('</div>');
    host.innerHTML = out.join('');
    $('zfRefsBar').innerHTML = chips.join('');
  }

  /* ---------------------------------------------------------------------
     The tabs' numbers, and the tab in view
     --------------------------------------------------------------------- */
  function renderTabCounts() {
    const { run, saved } = state;
    $('zfTab-saved').hidden = !saved;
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
    if (!run) { for (const t of ['review', 'linked', 'all', 'refs', 'saved']) set(t, null); return; }
    const c = counts();
    const lacking = notInList().length + run.uncited.length;
    set('review', c.review + c.missing, c.review + c.missing > 0);
    set('linked', c.resolved, false);
    set('all', run.parsed.refs.length, false);
    set('refs', lacking, lacking > 0);
    set('saved', saved && (saved.faults.length || saved.skipped.length) ? saved.faults.length || saved.skipped.length : null, true);
  }

  const DRAW = { review: renderReview, doc: renderDocument, linked: renderLinked, all: renderAllTab, refs: renderRefs, saved: () => ui.renderSaved(), help: () => {} };
  /** The tab in view, drawn if anything changed since it was. */
  function renderTab() {
    const { tab } = state;
    if (state.drawn.has(tab)) return;
    state.drawn.add(tab);
    // (a table is drawn whole: the keyboard goes back to the row it was in, or the one that took its place)
    const host = { linked: $('zfLinked') }[tab];
    const active = document.activeElement;
    const row = host && host.contains(active) ? active.closest('tbody tr') : null;
    const at = row ? [...host.querySelectorAll('tbody tr')].indexOf(row) : -1;
    const inLook = !!row && !!active.closest('.look');
    DRAW[tab]();
    if (at < 0) return;
    const rows = [...host.querySelectorAll('tbody tr')];
    const there = rows.find((r) => r.dataset.work === row.dataset.work) || rows[Math.min(at, rows.length - 1)];
    const control = there && ((inLook && there.querySelector('.look input')) || there.querySelector('td:last-child button'));
    if (control) control.focus({ preventScroll: true });
  }

  function filterChanged(which, part, value) {
    state.filters[which][part] = value;
    if (part === 'text') state.filters[which].work = '';
    if (which === 'linked') renderLinked(); else renderAllTab();
  }

  registerActions({
    'zf:openHere': (ev, el) => { if (el.classList.contains('open')) closeHere(); else openHere(mostOf(el)); },
    'zf:openRef': (ev, el) => openHere({ ref: Number(el.dataset.ref) }),
    'zf:closeHere': () => closeHere(),
    'zf:nextMark': (ev, el) => nextOf(el.dataset.mark),
    'zf:docKey': (ev) => {
      if (ev.key === 'Escape' && opened && !ev.target.matches('input')) { ev.preventDefault(); closeHere(); return; }
      if (ev.target.matches('.zf-m') && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); ev.target.click(); return; }
      cardKey(ev, stepBy);
    },
    'zf:allOf': (ev, el) => {
      // Of this work alone: the words "Smith 2020" are in "Smith 2020a" too.
      const { key, label } = workAt(el);
      Object.assign(state.filters.all, { text: label, state: '', work: key });
      $('zfAllText').value = label;
      state.drawn.delete('all');
      ui.showTab('all', true);
    },
    'zf:toSection': (ev, el) => {
      const h = $(el.dataset.to);
      h.scrollIntoView({ block: 'start' });
      h.focus({ preventScroll: true });
    },
    'zf:sort': (ev, el) => sortBy(el.dataset.table, el.dataset.by),
    'zf:look': (ev, el) => look(el),
    'zf:lookAll': () => lookAll(),
    'zf:filterLinked': (ev, el) => filterChanged('linked', 'text', el.value),
    'zf:filterLinkedKind': (ev, el) => filterChanged('linked', 'state', el.value),
    'zf:filterAll': (ev, el) => filterChanged('all', 'text', el.value),
    'zf:filterAllKind': (ev, el) => filterChanged('all', 'state', el.value),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderTabCounts, renderTab, showInDocument, notInList, isLooked,
  });
}(ZFUi));
