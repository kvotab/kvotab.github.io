/* ==========================================================================
   ZOTERIFY.HTML, THE PAGE: TO REVIEW

   The references that want a decision, a card each, in groups; and the
   decisions, wherever on the page they are made. The groups are the states
   the matcher and the user leave a reference in. The chips over the list
   show one of them alone, and are the way to what is apart from it: the
   references left as text, and what was not read as a citation.

   A decision takes its card off the list, and the next one comes under the
   keyboard; the others stay as they are, with what was typed and unfolded
   in them. Every decision can be taken back, the last one first, and made
   again: the row with Undo and Redo is in each tab where one is made.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // zoterify-ui-core.js
    $, esc, state, setStatus, plural, updateButtons, handOn, renderNamesToAdd, stand, worksInOrder, counts,
    // zoterify-ui-cards.js
    numberOf, keyOf, workAt, itemText, cardHtml, asideHtml, makeCard,
  } = ui;

  // The groups in the order they are listed. Those `apart` are only shown
  // when asked for: there is nothing to decide about them.
  const GROUPS = [
    { id: 'amb', states: ['ambiguous'], chip: 'Choose', title: 'Choose the item', about: 'more than one fits equally well' },
    { id: 'year', states: ['year'], chip: 'Year differs', title: 'The year differs', about: 'the authors fit an item from another year' },
    { id: 'possible', states: ['possible'], chip: 'Possible', title: 'Possible matches', about: 'only looser fits, or a title under another name' },
    { id: 'none', states: ['none', 'dismissed', 'unlinked'], chip: 'Not found', title: 'Not found', about: 'search the library, or leave it as text' },
    { id: 'left', states: ['left'], chip: 'Left as text', title: 'Left as text', about: 'by you', apart: true },
    { id: 'aside', states: [], chip: 'Not citations', title: 'Not read as citations', about: 'they have the form of one', apart: true },
  ];

  /** The cards of each group: [{ id, html }] by group id. */
  function cardsByGroup() {
    const out = new Map(GROUPS.map((g) => [g.id, []]));
    const groupOfState = new Map(GROUPS.flatMap((g) => g.states.map((s) => [s, g.id])));
    for (const w of worksInOrder()) {
      const id = groupOfState.get(stand(w).status);
      if (id) out.get(id).push(() => ({ id: `w${numberOf(w.key)}`, html: cardHtml(w) }));
    }
    for (const a of state.run.aside.values()) out.get('aside').push(() => ({ id: `a${numberOf(a.key)}`, html: asideHtml(a) }));
    return out;
  }

  /** The elements a list is to have, put into it: what is there already and
      reads the same stays where it is, with what was typed in it. */
  function reconcile(host, wanted) {
    const old = new Map([...host.children].map((el) => [el.dataset.id, el]));
    const nodes = wanted.map(({ id, html }) => {
      const el = old.get(id);
      if (el && el.zfHtml === html) return el;
      const fresh = makeCard(html);
      fresh.dataset.id = id;
      fresh.zfHtml = html;
      return fresh;
    });
    const stays = new Set(nodes);
    for (const el of [...host.children]) if (!stays.has(el)) el.remove();
    let at = host.firstElementChild;
    for (const el of nodes) { if (el === at) at = at.nextElementSibling; else host.insertBefore(el, at); }
  }

  const cardsIn = (host) => [...host.querySelectorAll('.zf-item')];
  /** The keyboard put on a card: the list is one stop of the Tab key, and the arrows go along it. */
  function focusCard(card) {
    for (const c of cardsIn($('zfReview'))) c.tabIndex = c === card ? 0 : -1;
    card.focus({ preventScroll: true });
    card.scrollIntoView({ block: 'nearest' });
  }

  // A key whose card the keyboard is to follow, wherever a change puts it, as all is drawn again after that.
  let follow = null;

  function renderReview() {
    const host = $('zfReview');
    const { run } = state;
    $('zfReviewEmpty').hidden = !!run;
    $('zfReviewBar').hidden = !run;
    host.hidden = !run;
    if (!run) { host.replaceChildren(); renderOffer(); return; }
    const byGroup = cardsByGroup();
    if (state.group && !byGroup.get(state.group).length) state.group = '';
    renderProgress();
    renderChips(byGroup);
    renderOffer();

    const active = document.activeElement && document.activeElement.closest('.zf-item');
    const from = active && host.contains(active) ? { card: active, at: cardsIn(host).indexOf(active) } : null;
    const wanted = [];
    for (const g of GROUPS) {
      if (state.group ? g.id !== state.group : g.apart) continue;
      const cards = byGroup.get(g.id);
      if (!cards.length) continue;
      const all = g.id === 'none' && cards.length > 1 ? `<button type="button" class="zf-btn tiny secondary" data-on-click="zf:leaveAll">Leave all ${cards.length.toLocaleString('en')} as text</button>` : '';
      wanted.push({ id: `h-${g.id}`, html: `<div class="zf-group-head"><h3 class="zf-group-title">${g.title}<small>${g.about}</small></h3>${all}</div>` });
      for (const make of cards) wanted.push(make());
    }
    if (!wanted.length) wanted.push({ id: 'done', html: `<div class="zf-empty" tabindex="-1">${nothingLeft()}</div>` });
    reconcile(host, wanted);
    const cards = cardsIn(host);
    if (cards.length && !cards.some((c) => c.tabIndex === 0)) cards[0].tabIndex = 0;

    const followed = follow !== null && host.querySelector(`.zf-item[data-work="${numberOf(follow)}"]`);
    if (followed) focusCard(followed);
    else if (from && !(from.card.isConnected && from.card.contains(document.activeElement))) {
      const next = cards[Math.min(from.at, cards.length - 1)];
      if (next) focusCard(next); // (with none left, handOn finds the line that says so)
    }
  }

  /** What the list says when it has no card: that all is done, or that no citation was found, and where to look then. */
  function nothingLeft() {
    const { works, aside, kept, parsed, apart } = state.run;
    if (works.size) return '<p>Nothing left to go through: every reference is resolved, or left as text by you. Save the document.</p><button type="button" class="zf-btn small secondary" data-on-click="zf:tab" data-tab="linked">Look the links over first</button>';
    const say = ['No plain-text citation was found in the document.'];
    const [is, it] = kept.length === 1 ? ['is left as it is', 'it'] : ['are left as they are', 'them'];
    if (kept.length) say.push(`${plural(kept.length, 'Zotero citation')} already in it ${is}: to match ${it} again, tick “Match Zotero citations again as well” under Citations that are already fields, and press Analyse again.`);
    if (aside.size) say.push('What has the form of a citation and was not read as one is under “Not citations”.');
    if (parsed.lists.length) say.push('The paragraphs of the reference list are not searched: the tab Reference list says where it begins and ends.');
    if (Object.values(parsed.besides).some((n) => n > 1)) say.push('Numbers of the reference list stand in the text in another way than was looked for: see Numbered citations, under Matching.');
    if (apart.length) say.push(`${plural(apart.length, 'citation')} in text boxes, headers and footers ${apart.length === 1 ? 'was' : 'were'} found: this page reads those, and does not change them.`);
    return `<p>${say.join(' ')}</p>`;
  }

  function renderProgress() {
    const c = counts();
    const all = state.run.works.size;
    const apart = state.run.apart.length;
    $('zfSummary').hidden = !all;
    const left = c.review + c.missing;
    $('zfSummary').innerHTML = `<div class="zf-far"><b>${c.resolved.toLocaleString('en')}</b> of ${plural(all, 'reference')} resolved${c.left ? `, ${c.left.toLocaleString('en')} left as text` : ''}${left ? `, <b>${left.toLocaleString('en')}</b> to go through` : ''}</div>`
      + `<div class="zf-bar" aria-hidden="true"><span class="ok" style="width:${(100 * c.resolved) / (all || 1)}%"></span><span class="stays" style="width:${(100 * c.left) / (all || 1)}%"></span></div>`
      + `<div class="zf-far-note">Saved now, ${c.converted.toLocaleString('en')} of the ${plural(c.citations, 'citation')} in the text ${c.converted === 1 ? 'becomes a Zotero citation' : 'become Zotero citations'}.${apart ? ` ${apart.toLocaleString('en')} more ${apart === 1 ? 'is' : 'are'} in text boxes, headers or footers, and ${apart === 1 ? 'stays' : 'stay'} text.` : ''}</div>`;
  }

  function renderChips(byGroup) {
    const main = GROUPS.filter((g) => !g.apart).reduce((n, g) => n + byGroup.get(g.id).length, 0);
    const chip = (id, label, n, apart) => `<button type="button" class="zf-chip${apart ? ' apart' : ''}" data-on-click="zf:group" data-group="${id}" aria-pressed="${state.group === id}">${label}<span class="zf-count">${n.toLocaleString('en')}</span></button>`;
    const html = chip('', 'To go through', main) + GROUPS.map((g) => (byGroup.get(g.id).length ? chip(g.id, g.chip, byGroup.get(g.id).length, g.apart) : '')).join('');
    const host = $('zfChips');
    if (host.zfHtml === html) return;
    const on = host.contains(document.activeElement) ? document.activeElement.dataset.group : null;
    host.innerHTML = html;
    host.zfHtml = html;
    if (on !== null) (host.querySelector(`[data-group="${on}"]`) || host.firstElementChild).focus({ preventScroll: true });
  }

  // The last step, in words, beside the button that takes it back.
  const DID = {
    chosen: 'linked', picked: 'linked', dismissed: 'none of the items', unlinked: 'unlinked', left: 'left as text', aside: 'not a citation',
    cited: 'a citation', withdrawn: 'as it was', kept: 'taken over', seen: 'looked over', unseen: 'to look over again',
  };
  function renderUndo() {
    const last = state.run && state.book.last();
    const next = state.run && state.book.next();
    for (const box of document.querySelectorAll('.zf-undo')) {
      const [what, undoing, redoing] = box.children;
      box.hidden = !last && !next;
      what.textContent = last ? `${last.label}: ${DID[last.how]}` : '';
      // A button that has the keyboard keeps it when there is nothing more to take back: disabled it would lose it. (Redo
      // with nothing to make again is in view only as long as that: zoterify.css.)
      for (const [b, step] of [[undoing, last], [redoing, next]]) b.setAttribute('aria-disabled', String(!step));
      undoing.setAttribute('aria-label', last ? `Undo: ${last.label}, ${DID[last.how]}` : 'Undo');
      redoing.setAttribute('aria-label', next ? `Redo: ${next.label}, ${DID[next.how]}` : 'Redo');
    }
  }

  /** Decisions kept from before: that they are in use, or that they can be. */
  function renderOffer() {
    const box = $('zfOffer');
    const offer = state.run && state.run.offer;
    box.hidden = !offer;
    if (!offer) { box.replaceChildren(); return; }
    const n = offer.entries.length;
    const day = new Date(offer.doc.when).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
    box.innerHTML = offer.same
      ? `<span>${plural(n, 'decision')} you made about this document (last on ${day}) ${n === 1 ? 'is' : 'are'} in use again.</span><button type="button" class="zf-btn tiny secondary" data-on-click="zf:startAfresh">Start without ${n === 1 ? 'it' : 'them'}</button>`
      : `<span>You decided about ${plural(n, 'of these references', 'of these references')} in <b>${esc(offer.doc.name)}</b> (${day}).</span><button type="button" class="zf-btn tiny" data-on-click="zf:takeOffer">Use ${n === 1 ? 'that decision' : 'those decisions'} here</button><button type="button" class="zf-btn tiny secondary" data-on-click="zf:refuseOffer">No</button>`;
  }

  /* ---------------------------------------------------------------------
     Decisions
     --------------------------------------------------------------------- */
  /** Everything that shows where references stand, drawn again: the tab in
      view now, the others when they are come to. */
  function renderAll() {
    state.drawn.clear();
    ui.renderTabCounts();
    ui.renderTab();
    follow = null; // (with another tab in view there is no card to go to: not when this one is come to either)
    ui.renderNumbers();
    renderUndo();
    renderNamesToAdd();
    updateButtons();
    handOn();
  }

  /** What is left after a decision, on the status line. */
  function sayHowFar(what) {
    const c = counts();
    const left = c.review + c.missing;
    setStatus(`${what} ${left ? `${left.toLocaleString('en')} to go through.` : 'Nothing left to go through: save the document.'}`, left ? 'warn' : 'ok');
  }

  /** The decisions have changed: kept, and shown. What was done is said, and how far one has come by it. */
  function decided(what, far) {
    ui.keepDecisions();
    renderAll();
    if (far) setStatus(`${what} ${far}`, 'ok'); else sayHowFar(what);
  }

  function decide(work, how, item) {
    const entry = { key: work.key, how, label: work.label };
    if (item) Object.assign(entry, { uri: item.uri, what: itemText(item).slice(0, 200) });
    if (!item || how === 'unlinked') entry.against = ZFChoices.urisOf(work.result);
    state.book.decide(entry);
    decided(`${work.label}: ${item && how !== 'unlinked' ? `linked to ${itemText(item).slice(0, 120)}.` : `${DID[how]}.`}`);
  }

  /** Whether something is a citation: the text is read again with that known. */
  function decideReading(key, label, how) {
    state.book.decide({ key, how, label });
    ui.readAgainWith();
    decided(`${label}: ${DID[how]}.`);
  }

  /** The last step taken back, or the last one taken back made again: while there is an analysis for it to be seen in. */
  function undo(again = false) {
    const step = state.run && (again ? state.book.redo() : state.book.undo());
    if (!step) return;
    if (!again) [follow] = step.keys;
    if (step.ofText) ui.readAgainWith();
    decided(again ? `${step.label}: ${DID[step.how]}, again.` : `${step.label}: taken back.`);
  }

  /** All that was not found left as text. */
  function leaveAll() {
    const some = worksInOrder().filter((w) => GROUPS.find((g) => g.id === 'none').states.includes(stand(w).status));
    state.book.decideAll(some.map((w) => ({ key: w.key, how: 'left', label: w.label, against: ZFChoices.urisOf(w.result) })), plural(some.length, 'reference'));
    decided(`${plural(some.length, 'reference')} left as text.`);
  }

  const itemOf = (el) => state.run.byUri.get(el.dataset.uri);

  /* ---------------------------------------------------------------------
     The keyboard in a card
     --------------------------------------------------------------------- */
  /** What a key does in a card; `go` takes the keyboard on from it, to the next (1) or the one before (-1). */
  function cardKey(ev, go) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing) return;
    const card = ev.target.closest('.zf-item');
    if (!card) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[ev.key] || 0;
    const field = card.querySelector('.zf-search input');
    const found = [...card.querySelectorAll('.zf-found button')];
    if (ev.target === field) {
      if (step === 1 && found.length) { ev.preventDefault(); found[0].focus(); }
      if (ev.key === 'Escape') { ev.preventDefault(); card.focus(); }
      return;
    }
    if (step && found.includes(ev.target)) {
      ev.preventDefault();
      (found[found.indexOf(ev.target) + step] || (step < 0 ? field : ev.target)).focus();
      return;
    }
    if (step) {
      ev.preventDefault();
      go(step, card);
      return;
    }
    const press = (selector, k = 0) => {
      const b = card.querySelectorAll(selector)[k];
      if (!b) return;
      ev.preventDefault();
      b.click();
    };
    const key = ev.key.toLowerCase();
    if (/^[1-9]$/u.test(key)) press('[data-on-click="zf:choose"]', Number(key) - 1);
    else if (key === '0') press('[data-on-click="zf:dismiss"]');
    else if (key === 't') press('[data-on-click="zf:leave"]');
    else if (key === 'x') press('[data-on-click="zf:notCitation"], [data-on-click="zf:isCitation"]');
    else if (key === '/' && field) { ev.preventDefault(); field.focus(); } else if (key === 'u') { ev.preventDefault(); undo(); }
  }

  registerActions({
    'zf:choose': (ev, el) => decide(workAt(el), 'chosen', itemOf(el)),
    'zf:pick': (ev, el) => decide(workAt(el), 'picked', itemOf(el)),
    'zf:dismiss': (ev, el) => decide(workAt(el), 'dismissed'),
    'zf:leave': (ev, el) => decide(workAt(el), 'left'),
    'zf:unlink': (ev, el) => { const w = workAt(el); decide(w, 'unlinked', stand(w).item); },
    'zf:withdraw': (ev, el) => {
      const w = workAt(el);
      follow = w.key;
      state.book.withdraw(w.key);
      decided(`${w.label}: as it was.`);
    },
    'zf:notCitation': (ev, el) => { const w = workAt(el); decideReading(w.key, w.label, 'aside'); },
    'zf:isCitation': (ev, el) => { const a = state.run.aside.get(keyOf(el)); decideReading(a.key, a.label, 'cited'); },
    'zf:leaveAll': () => leaveAll(),
    'zf:undo': () => undo(),
    'zf:redo': () => undo(true),
    'zf:cardKey': (ev) => cardKey(ev, (step, card) => {
      const cards = cardsIn($('zfReview'));
      const next = cards[cards.indexOf(card) + step];
      if (next) focusCard(next);
    }),
    'zf:group': (ev, el) => {
      state.group = el.dataset.group;
      renderReview();
      $('zfReview').scrollTop = 0;
    },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    renderReview, renderAll, cardKey, decided, undo,
  });
}(ZFUi));
