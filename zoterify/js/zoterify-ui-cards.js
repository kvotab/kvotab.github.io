/* ==========================================================================
   ZOTERIFY.HTML, THE PAGE: HOW THINGS ARE DRAWN

   An item of the library, a place in the document, an entry of the
   reference list, and the card of a reference: its text, its entry, the
   items offered, and the search of the library. To review is a list of such
   cards; Document opens one under the paragraph a citation is in.

   A card is made from its work's state alone, as a string, so that a list
   of cards can be drawn again and only those that read differently be put
   in anew (zoterify-ui-review.js). What the user has done to a card without
   deciding -- a search typed, a list unfolded -- is kept beside it (`seen`)
   and given back to it. In the markup a work goes by a number of its own,
   which it has for as long as the page is open.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // zoterify-ui-core.js
    esc, state, TARGET, plural, clip, pct, STATUS, RESOLVED, TO_DECIDE, stand,
  } = ui;

  /* ---------------------------------------------------------------------
     The number of a work, and what is unfolded in its card
     --------------------------------------------------------------------- */
  const numbers = new Map(); // key -> number
  const keys = [];           // number -> key
  function numberOf(key) {
    if (!numbers.has(key)) { numbers.set(key, keys.length); keys.push(key); }
    return numbers.get(key);
  }
  const keyOf = (el) => keys[Number(el.dataset.work)];
  /** The work a control in a card is about. */
  const workAt = (el) => state.run.works.get(keyOf(el));

  const seen = new Map();    // number -> { query, hits, all, places, near }
  function seenOf(n) {
    if (!seen.has(n)) seen.set(n, { query: '', hits: 0, all: false, places: false, near: false });
    return seen.get(n);
  }

  /* ---------------------------------------------------------------------
     An item of the library
     --------------------------------------------------------------------- */
  /** The names an item is cited by: its authors, or failing them its editors. */
  const creators = (item) => (item.authors.length ? item.authors : item.editors);
  /** "Follin; Hartley; Rhén et al." */
  function names(item) {
    const all = creators(item);
    return all.slice(0, 3).join('; ') + (all.length > 3 ? ' et al.' : '');
  }

  const pagesOf = (s) => String(s || '').replace(/\s*[-–—]+\s*/gu, '–');
  /** Where an item was published: "Ambio 18(2), 326–332", "P-14-04, SKB", "Springer, Berlin". */
  function published(item) {
    const c = item.csl || {};
    const short = (s) => clip(String(s || ''), 70);
    if (c['container-title']) {
      const volume = `${c.volume || ''}${c.issue ? `(${c.issue})` : ''}`;
      return [`${short(c['container-title'])}${volume ? ` ${volume}` : ''}`, pagesOf(c.page)].filter(Boolean).join(', ');
    }
    const parts = [short(c.number), short(c.publisher), c.number ? '' : short(c['publisher-place'])].filter(Boolean);
    return parts.length ? parts.join(', ') : item.itemTypeZotero ? item.itemTypeZotero.replace(/([a-z])([A-Z])/gu, '$1 $2').toLowerCase() : '';
  }

  /** The link that shows an item in Zotero, '' for a library Zotero has no address for, and for the example's. */
  function selectLink(item) {
    if (state.db.example) return '';
    const m = /\/groups\/(\d+)\/items\/([A-Z0-9]+)$/u.exec(item.uri);
    if (m) return `zotero://select/groups/${m[1]}/items/${m[2]}`;
    return /\/users\/.+\/items\/[A-Z0-9]+$/u.test(item.uri) ? `zotero://select/library/items/${item.key}` : '';
  }

  /** An item: creators, year, title, and on a line of its own where it was
      published, its key and its library when there are several. */
  function itemLine(item) {
    const facts = [esc(published(item)), `<span class="zf-key">${esc(item.key)}</span>`];
    if (state.run.multiLibrary) facts.push(esc(state.run.libraryNames.get(item.libraryId) || ''));
    const link = selectLink(item);
    return `<span class="zf-itemline">${esc(names(item) || '—')} <span class="zf-year">(${esc(item.year || 'n.d.')})</span> ${esc(clip(item.title, 160))}`
      + `<span class="zf-facts">${facts.filter(Boolean).join(' · ')}${link ? `<span class="zf-tozotero"> · <a class="zf-inzotero" href="${esc(link)}">Show in Zotero</a></span>` : ''}</span></span>`;
  }

  /** The same in plain text, for a report. */
  const itemText = (item) => (item ? `${names(item)} (${item.year || 'n.d.'}) ${item.title}` : '');

  /* ---------------------------------------------------------------------
     A place in the document
     --------------------------------------------------------------------- */
  const groupOf = (ref) => state.run.parsed.groups[ref.group];

  /** The stretch [a, b) of a paragraph, with what is raised in the document raised here too. */
  function textHtml(para, a, b) {
    const text = state.run.shown[para] || '';
    let html = '';
    let at = a;
    for (const [from, to] of state.run.paras[para].raised || []) {
      const [s, e] = [Math.max(at, from), Math.min(b, to)];
      if (e <= s) continue;
      html += `${esc(text.slice(at, s))}<sup>${esc(text.slice(s, e))}</sup>`;
      at = e;
    }
    return html + esc(text.slice(at, b));
  }

  /** What stands around [a, b) in a paragraph, with that marked. */
  function around(para, a, b) {
    const { length } = state.run.shown[para] || '';
    const from = Math.max(0, a - 90);
    const to = Math.min(length, b + 70);
    return `${from > 0 ? '…' : ''}${textHtml(para, from, a)}<mark>${textHtml(para, a, b)}</mark>${textHtml(para, b, to)}${to < length ? '…' : ''}`;
  }
  /** Where a reference stands in its paragraph, [start, end): with the
      author's name where that is before the bracket, "Smith (2020)". */
  function spanOf(ref) {
    const g = groupOf(ref);
    if (ref.index > 0 || g.authorStart >= g.start) return ref.span;
    return [g.authorStart, g.refs.length === 1 ? g.end : ref.span[1]];
  }
  /** A reference in its sentence. */
  const contextOf = (ref) => around(groupOf(ref).para, ...spanOf(ref));

  /** "¶ 12", which goes to the place in the document. */
  const placeButton = (i) => `<button type="button" class="zf-link zf-where" data-on-click="zf:goTo" data-ref="${i}" aria-label="${esc(state.run.labels[groupOf(state.run.parsed.refs[i]).para])}: show it in the document">${esc(state.run.labels[groupOf(state.run.parsed.refs[i]).para])}</button>`;

  /** In a card, beside the reference's name: where it stands, and the other places when it is cited more than once. */
  function whereCited(work, n) {
    const count = work.at.length;
    const first = placeButton(work.at[0]);
    if (count === 1) return first;
    const open = seenOf(n).places;
    return `${first}<button type="button" class="zf-link zf-where" data-on-click="zf:places" data-work="${n}" aria-expanded="${open}">cited ${count.toLocaleString('en')} times</button>`;
  }
  function placesList(work, n) {
    if (!seenOf(n).places || work.at.length < 2) return '';
    const rows = work.at.slice(0, 200).map((i) => `<li>${placeButton(i)}<span>${contextOf(state.run.parsed.refs[i])}</span></li>`);
    if (work.at.length > 200) rows.push(`<li><span></span><span>and ${(work.at.length - 200).toLocaleString('en')} more</span></li>`);
    return `<ul class="zf-places">${rows.join('')}</ul>`;
  }

  /* ---------------------------------------------------------------------
     What the lists say of a reference
     --------------------------------------------------------------------- */
  const hint = (html) => `<div class="zf-hint">${html}</div>`;
  const undoButton = (n, label) => `<button type="button" class="zf-btn tiny secondary" data-on-click="zf:withdraw" data-work="${n}">${label}</button>`;

  /** The user's line for a name, the entry or entries the reference is tied
      to, or, with none in a list there is, the nearest ones. */
  function listHints(ref) {
    const { parsed } = state.run;
    const out = [];
    if (ref.target) out.push(hint(`<b>Your list:</b> ${esc(ref.abbrev)} → ${esc(TARGET[ref.target.kind](ref.target))}`));
    if (ref.entry) out.push(hint(`<b>Reference list:</b> ${esc(clip(ref.entry.text, 420))}`));
    if (ref.entries) out.push(hint(`<b>Reference list, one of:</b>${ref.entries.map((e) => `<span class="zf-entry">${esc(clip(e.text, 300))}</span>`).join('')}`));
    if (!ref.entry && !ref.entries && !ref.target && parsed.lists.length) {
      if (ref.num !== null) out.push(hint('The reference list has no entry with this number.'));
      else {
        const near = ZFParse.nearestEntries(parsed, ref);
        out.push(hint(`<b>Not in the reference list.</b>${near.length ? ` Near it:${near.map((e) => `<span class="zf-entry">${esc(clip(e.text, 300))}</span>`).join('')}` : ''}`));
      }
    }
    return out.join('');
  }

  /** "abbreviated name · 2 of 3 not in bold", beside a reference by name. */
  function nameTag(work) {
    if (!work.ref.abbrev) return '';
    const n = state.run.notBold.get(work.key) || 0;
    const count = work.at.length;
    const plain = !n ? '' : count > 1 ? ` · ${n} of ${count} not in bold` : ' · not in bold';
    return `<span class="zf-kind">abbreviated name${plain}</span>`;
  }

  /* ---------------------------------------------------------------------
     The items offered
     --------------------------------------------------------------------- */
  // How a candidate was found when it was not by name.
  const BY = { report: 'report number', designation: 'designation', key: 'item key', words: 'words', title: 'title in list' };
  const howFound = (c) => [BY[c.by] || (c.entryConfirmed ? 'title in list' : ''), pct(c.confidence)].filter(Boolean).join(' · ');
  const FIRST = 5; // so many are shown, and the rest when asked for

  /** The button that takes an item; `action` is what it does, as an attribute. */
  const useButton = (action, n, item) => `<button type="button" class="zf-btn tiny" ${action} data-work="${n}" data-uri="${esc(item.uri)}" aria-label="Use ${esc(clip(item.title, 80))}">Use</button>`;

  /** The items offered, the first nine under the figure that takes each. */
  function candidateList(n, candidates) {
    const all = seenOf(n).all;
    const shown = all ? candidates : candidates.slice(0, FIRST);
    const rows = shown.map((c, k) => `<li><span class="zf-digit" aria-hidden="true">${k < 9 ? k + 1 : ''}</span>${itemLine(c.item)}<span class="zf-conf">${esc(howFound(c))}</span>${useButton('data-on-click="zf:choose"', n, c.item)}</li>`);
    if (candidates.length > FIRST) rows.push(`<li class="zf-morerow"><button type="button" class="zf-link" data-on-click="zf:showAll" data-work="${n}" aria-expanded="${all}">${all ? `Only the first ${FIRST}` : `Show all ${candidates.length.toLocaleString('en')}`}</button></li>`);
    return `<ul class="zf-cands">${rows.join('')}</ul>`;
  }

  /** Items by the same name whose titles are not the entry's: folded. */
  function nearList(n, near) {
    if (!near || !near.length) return '';
    const open = seenOf(n).near;
    return `<button type="button" class="zf-link zf-unfold" data-on-click="zf:near" data-work="${n}" aria-expanded="${open}">${plural(near.length, 'item')} by that name, with ${near.length === 1 ? 'another title' : 'other titles'}</button>`
      + (open ? candidateList(n, near) : '');
  }

  const searchBox = (n) => `<div class="zf-search"><input type="search" placeholder="Search the library: author, year, title words, report number" data-work="${n}" data-on-input="zf:search" aria-label="Search the library for this reference" autocomplete="off" spellcheck="false"></div><ul class="zf-cands zf-found"></ul>`;

  /** Under a search field, what it finds: eight items, and fifty more each time they are asked for. */
  function fillSearch(card, more) {
    const field = card.querySelector('.zf-search input');
    if (!field) return;
    const n = Number(field.dataset.work);
    const s = seenOf(n);
    if (document.activeElement !== field && field.value !== s.query) field.value = s.query;
    const q = s.query.trim();
    s.hits = more ? s.hits + 50 : 8;
    const hits = q.length >= 2 ? ZFMatch.searchLibrary(state.run.library, q, Infinity) : [];
    const rows = hits.slice(0, s.hits).map((item) => `<li><span></span>${itemLine(item)}<span></span>${useButton('data-on-click="zf:pick"', n, item)}</li>`);
    if (hits.length > s.hits) rows.push(`<li class="zf-morerow"><button type="button" class="zf-link" data-on-click="zf:moreHits" data-work="${n}">${(hits.length - s.hits).toLocaleString('en')} more</button></li>`);
    if (q.length >= 2 && !hits.length) rows.push('<li class="zf-morerow"><span class="zf-hint">Nothing in the library has all of those words.</span></li>');
    card.querySelector('.zf-found').innerHTML = rows.join('');
  }

  /* ---------------------------------------------------------------------
     The card of a reference
     --------------------------------------------------------------------- */
  // What a link rests on: how it was found, in words, and whether that is a
  // name and a year alone, as where there is no reference list to check by.
  function restsOn(work, s) {
    if (s.status === 'chosen') return { text: 'your choice', kind: 'you' };
    if (s.status === 'picked') return { text: 'your search', kind: 'you' };
    const r = work.result;
    if (r.preferred) return { text: `the same work is in several libraries; taken from ${state.run.libraryNames.get(s.item.libraryId)}`, kind: 'you' };
    if (r.by === 'words') return { text: 'words of its title', kind: 'title' };
    if (BY[r.by]) return { text: BY[r.by], kind: 'number' };
    if (r.entryConfirmed || r.fit >= 0.7) return { text: 'title in the reference list', kind: 'title' };
    if (Number.isFinite(r.fit)) return { text: 'name and year; the title in the list differs', kind: 'name' };
    return { text: 'name and year alone', kind: 'name' };
  }

  const doiHint = (ref) => {
    const doi = ref.entry ? ZFEntry.doiOf(ref.entry.text) : '';
    return doi ? hint(`<b>DOI:</b> ${esc(doi)} <button type="button" class="zf-btn tiny secondary" data-on-click="zf:copyDoi" data-doi="${esc(doi)}">Copy for Zotero</button>`) : '';
  };

  function body(work, n, s) {
    const r = work.result;
    const { ref } = work;
    const out = [listHints(ref)];
    if (r.note) out.push(hint(esc(r.note)));
    if (s.lost) out.push(hint(`You took ${s.lost.what ? esc(s.lost.what) : 'an item'}, which is not among the items looked in now. ${undoButton(n, 'Forget that')}`));
    if (s.again) out.push(hint('There are other items than when you decided about it last.'));
    if (RESOLVED.has(s.status)) {
      out.push(`<ul class="zf-cands"><li><span></span>${itemLine(s.item)}<span class="zf-conf">${esc(restsOn(work, s).text)}</span>${s.status === 'matched'
        ? `<button type="button" class="zf-btn tiny secondary" data-on-click="zf:unlink" data-work="${n}">Unlink</button>` : undoButton(n, 'Undo')}</li></ul>`);
      return out.join('');
    }
    if (TO_DECIDE.has(s.status)) {
      out.push(candidateList(n, r.candidates));
      out.push(`<div class="zf-none"><span class="zf-digit" aria-hidden="true">0</span><button type="button" class="zf-btn tiny secondary" data-on-click="zf:dismiss" data-work="${n}">None of these</button></div>`);
    } else if (s.status === 'unlinked') {
      const was = state.run.byUri.get(state.book.of(work.key).uri);
      out.push(hint(`You unlinked the match: ${was ? itemLine(was) : 'an item'} ${undoButton(n, 'Restore')}`));
      const others = r.candidates.filter((c) => c.item !== was);
      if (others.length) out.push(candidateList(n, others));
    } else if (s.status === 'dismissed') {
      out.push(hint(`None of the ${plural(r.candidates.length, 'item')} offered. ${undoButton(n, 'Undo')}`));
    } else if (s.status === 'left') {
      out.push(hint(`It stays as text. ${undoButton(n, 'Undo')}`));
      return out.join('');
    }
    if (!TO_DECIDE.has(s.status)) out.push(nearList(n, r.near), doiHint(ref));
    out.push(searchBox(n));
    return out.filter(Boolean).join('');
  }

  /** A work's card, as a string: `inDocument` leaves out what is around it there. */
  function cardHtml(work, inDocument) {
    const n = numberOf(work.key);
    const s = stand(work);
    const [label, tone] = STATUS[s.status];
    const quiet = [];
    if (!RESOLVED.has(s.status) && s.status !== 'left') quiet.push(`<button type="button" class="zf-btn tiny secondary" data-on-click="zf:leave" data-work="${n}">Leave as text</button>`);
    if (!work.ref.target) quiet.push(`<button type="button" class="zf-btn tiny secondary" data-on-click="zf:notCitation" data-work="${n}">Not a citation</button>`);
    if (inDocument) quiet.push('<button type="button" class="zf-btn tiny secondary" data-on-click="zf:closeHere" aria-label="Close">✕</button>');
    return `<div class="zf-item ${tone}" data-work="${n}" tabindex="-1" role="group" aria-label="${esc(work.label)}: ${esc(label)}">`
      + `<div class="zf-item-head"><span class="zf-cite">${esc(work.label)}</span>${inDocument ? `<span class="zf-status-tag ${tone}">${esc(label)}</span>` : ''}${nameTag(work)}${whereCited(work, n)}<span class="zf-spacer"></span><span class="zf-quiet">${quiet.join('')}</span></div>`
      + `${inDocument ? '' : `<div class="zf-context">${contextOf(work.ref)}</div>`}${placesList(work, n)}${body(work, n, s)}</div>`;
  }

  // Why something that has the form of a citation was not read as one.
  const WHY = {
    user: 'you said that it is not a citation', date: 'read as a date', name: 'read as a name with a year in it', future: 'its year has not come yet',
    word: 'read as a word of the sentence', number: 'the reference list has no number near it',
    power: 'read as a power, a unit or an index', count: 'read as a count, since a number stands before it', alone: 'alone in a cell of a table, so read as the mark of a note',
  };
  /** The card of what was put aside: { key, label, why, at: [the places] }. */
  function asideHtml(a) {
    const n = numberOf(a.key);
    const first = a.at[0];
    const more = a.at.length > 1 ? `<span class="zf-where">${a.at.length.toLocaleString('en')} times</span>` : '';
    return `<div class="zf-item stays" data-work="${n}" tabindex="-1" role="group" aria-label="${esc(a.label)}: not a citation">`
      + `<div class="zf-item-head"><span class="zf-cite">${esc(a.label)}</span><span class="zf-where">${esc(state.run.labels[first.para])}</span>${more}<span class="zf-kind">${WHY[a.why]}</span><span class="zf-spacer"></span>`
      + `<span class="zf-quiet"><button type="button" class="zf-btn tiny secondary" data-on-click="zf:isCitation" data-work="${n}">It is a citation</button></span></div>`
      + `<div class="zf-context">${around(first.para, first.start, first.end)}</div></div>`;
  }

  /** A card as an element, its search as the user left it. */
  function makeCard(html) {
    const box = document.createElement('div');
    box.innerHTML = html;
    const el = box.firstElementChild;
    const field = el.querySelector('.zf-search input');
    if (field && seenOf(Number(field.dataset.work)).query) fillSearch(el);
    return el;
  }

  /** What is unfolded in a card, turned over: the card is drawn again, and
      the keyboard stays on the button. */
  function unfold(el, what) {
    const s = seenOf(Number(el.dataset.work));
    s[what] = !s[what];
    state.drawn = new Set([state.tab]); // (the card may stand in another tab as well)
    redrawCard(el.closest('.zf-item'), `[data-on-click="${el.dataset.onClick}"]`);
  }
  function redrawCard(card, focus) {
    const work = workAt(card);
    const inDocument = !!card.closest('.zf-here');
    const html = cardHtml(work, inDocument);
    const fresh = makeCard(html);
    fresh.zfHtml = html;
    fresh.tabIndex = card.tabIndex;
    if (card.dataset.id) fresh.dataset.id = card.dataset.id; // what the list knows it by
    card.replaceWith(fresh);
    const to = focus && fresh.querySelector(focus);
    if (to) to.focus({ preventScroll: true });
  }

  registerActions({
    'zf:places': (ev, el) => unfold(el, 'places'),
    'zf:near': (ev, el) => unfold(el, 'near'),
    'zf:showAll': (ev, el) => unfold(el, 'all'),
    'zf:search': (ev, el) => {
      seenOf(Number(el.dataset.work)).query = el.value;
      fillSearch(el.closest('.zf-item'));
    },
    'zf:moreHits': (ev, el) => {
      const card = el.closest('.zf-item');
      const before = card.querySelectorAll('.zf-found .zf-btn').length;
      fillSearch(card, true);
      const next = card.querySelectorAll('.zf-found .zf-btn')[before];
      if (next) next.focus({ preventScroll: true });
    },
    'zf:goTo': (ev, el) => ui.showInDocument(Number(el.dataset.ref)),
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    numberOf, keyOf, workAt, itemLine, itemText, groupOf, textHtml, spanOf, placeButton, nameTag, howFound, restsOn, cardHtml,
    asideHtml, makeCard,
  });
}(ZFUi));
