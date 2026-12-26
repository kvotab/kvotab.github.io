/* ==========================================================================
   WINNETKAKORT - THE BOXES

   What opens over the first view, and what goes out of the page and comes
   into it:

     a pile of one's own   written in a box, a card on each line, with what
                           the page has understood under it;
     a shared pile         a link that carries it, after #hog=, and the line
                           that offers a pile which has come that way;
     printing              what to print, and the printing;
     the file              everybody's progress, saved and read again.

   A pile in a link is shown by its name and size and added when somebody
   says so. What is after the # is never sent to a server.
   ========================================================================== */

const WK_BOXES = (() => {
  'use strict';

  const S = WK_SETS, O = WK_OWN, K = WK_KEEP, D = WK_DRAW, W = WK_PAPER;
  const $ = id => document.getElementById(id);
  const esc = kvotEscapeHtml;
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  /* ── A pile of one's own ─────────────────────────────────────────────── */

  let editing = null; // { id: '' for a new pile, name, text } as the box was opened
  let draft = null;   // the same, as it was when the box was closed for them

  function openEditor(id) {
    const own = WK.store().own.find(o => o.id === id);
    if (!own && WK.store().own.length >= O.LIMITS.piles) {
      notifyUser(`Det får plats ${O.LIMITS.piles} egna högar. Ta bort någon för att göra en ny.`);
      return;
    }
    editing = { id: own ? id : '', name: own ? own.name : '', text: own ? own.text : '' };
    const { name, text } = draft && draft.id === editing.id ? draft : editing;
    draft = null;
    $('wk-ed-title').textContent = own ? 'Ändra högen' : 'Ny hög';
    $('wk-ed-called').value = name;
    $('wk-ed-text').value = text;
    $('wk-ed-text').maxLength = O.LIMITS.text;
    $('wk-ed-leave').hidden = true;
    readEditor();
    $('wk-editor').returnValue = '';
    $('wk-editor').showModal();
    $(own ? 'wk-ed-text' : 'wk-ed-called').focus();
  }

  const changed = () => $('wk-ed-called').value !== editing.name || $('wk-ed-text').value !== editing.text;

  /* What the lines have become: the first cards as they will be asked, and
     every line that could not be read, by its number and why. */
  function readEditor() {
    const { facts, errors } = O.readCards($('wk-ed-text').value);
    const { signs } = WK.settings(), some = facts.slice(0, 12);
    const card = f => `<li class="wk-ed-card">${esc(S.plainText(D.answered(S.question(f, f.kind === 'op' ? f.form0 : 'text')), signs))}</li>`;
    $('wk-ed-count').textContent = facts.length ? count(facts.length, 'kort', 'kort') : 'Inga kort än.';
    $('wk-ed-cards').innerHTML = some.map(card).join('') + (facts.length > some.length ? `<li class="wk-ed-more">och ${facts.length - some.length} till</li>` : '');
    $('wk-ed-errors').innerHTML = errors.slice(0, 5).map(e => `<li>Rad ${e.line}, ”${esc(e.text)}”, ${esc(D.withSigns(e.why, signs))}.</li>`).join('')
      + (errors.length > 5 ? `<li>och ${errors.length - 5} rader till</li>` : '');
    $('wk-ed-save').disabled = !facts.length;
    return facts.length;
  }

  function saveEditor() {
    if (!readEditor()) return;
    const { own } = WK.store();
    const name = O.tidyName($('wk-ed-called').value), text = $('wk-ed-text').value.trim();
    let id = editing.id;
    const here = own.find(o => o.id === id);
    if (here) {
      if (!WK.sameCards(O.readCards(here.text).facts, O.readCards(text).facts)) K.forgetBest(WK.store(), id);
      Object.assign(here, { name, text });
    } else {
      id = K.nextId('e', own.map(o => o.id), !!WK.store().mark);
      own.push({ id, name, text });
    }
    WK.save();
    $('wk-editor').close('saved');
    WK_HOME.render();
    WK_HOME.select(id);
  }

  /*
    What has been written is not thrown away by Esc, nor by a phone's way
    back: the box says how it is done. A browser lets a page hold that back
    only once, unless somebody presses something in between: Esc is therefore
    held by its key, and what is in the box when it is closed all the same is
    there again the next time it is opened.
  */
  function holdEditor() {
    const box = $('wk-editor');
    const hold = e => {
      if (!changed()) return;
      e.preventDefault();
      $('wk-ed-leave').hidden = false;
    };
    box.addEventListener('keydown', e => { if (e.key === 'Escape') hold(e); });
    box.addEventListener('cancel', hold);
    box.addEventListener('close', () => {
      if (!box.returnValue && changed()) draft = { id: editing.id, name: $('wk-ed-called').value, text: $('wk-ed-text').value };
    });
  }

  function dropPile(el) {
    if (!WK.armed(el, 'Tryck igen')) return;
    const gone = K.dropPile(WK.store(), el.dataset.set);
    if (!gone) return;
    WK.save();
    WK_HOME.render();
    $('wk-newpile').focus();
    notifyUser(`Högen ${gone.name} är borttagen${WK.everywhere()}. Det ni har lärt er finns kvar.`, { tone: 'success' });
  }

  /* ── A shared pile ───────────────────────────────────────────────────── */

  const MARK = '#hog=';
  const LONG = 2000; // a link longer than this does not survive every app it is sent through

  async function sharePile(id) {
    const own = WK.store().own.find(o => o.id === id);
    if (!own) return;
    const link = location.href.split('#')[0] + MARK + O.encode(own);
    /* A phone has a sheet for sending things on; a computer has the clipboard. */
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: `Winnetkakort: ${own.name}`, url: link });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return; // closed without choosing anybody
        ignoreFailure('winnetkakort: the share sheet', e);
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      notifyUser(`Länken till ${own.name} är kopierad. Klistra in den i ett meddelande.${link.length > LONG ? ` Den är lång, ${link.length.toLocaleString('sv-SE')} tecken, och kan bli avkortad i vissa appar.` : ''}`, { tone: 'success' });
    } catch (e) {
      ignoreFailure('winnetkakort: copy the link', e);
      showLink(own.name, link);
    }
  }

  /* Where the page may not write on the clipboard, the link is there to copy by hand. */
  function showLink(name, link) {
    $('wk-link-title').textContent = `Dela ${name}`;
    $('wk-link').value = link;
    $('wk-linkbox').showModal();
    $('wk-link').select();
  }

  let offered = null;

  function readLink() {
    if (!location.hash.startsWith(MARK)) return;
    const pile = O.decode(location.hash.slice(MARK.length));
    /* Read once: reloading the page is not to offer it again. */
    history.replaceState(null, '', location.pathname + location.search);
    if (!pile) {
      notifyUser('Länken till högen gick inte att läsa. Den kan ha blivit avkortad på vägen: be om den igen.');
      return;
    }
    const here = WK.store().own.find(o => o.name === pile.name && o.text === pile.text);
    if (here) {
      WK_HOME.select(here.id);
      notifyUser(`Högen ${pile.name} finns redan här.`, { tone: 'success' });
      return;
    }
    offered = pile;
    $('wk-offer').hidden = false;
    $('wk-offer-text').textContent = `Någon har delat en hög med dig: ”${pile.name}”, ${pile.n} kort.`;
  }

  function takeOffer(yes) {
    const pile = offered, { own } = WK.store();
    offered = null;
    $('wk-offer').hidden = true;
    if (!pile || !yes) { $('wk-home').focus({ preventScroll: true }); return; }
    if (own.length >= O.LIMITS.piles) {
      notifyUser(`Det får plats ${O.LIMITS.piles} egna högar. Ta bort någon och öppna länken igen.`);
      return;
    }
    const id = K.nextId('e', own.map(o => o.id), !!WK.store().mark);
    own.push({ id, name: pile.name, text: pile.text });
    WK.save();
    WK_HOME.render();
    WK_HOME.select(id);
  }

  /* ── Printing ────────────────────────────────────────────────────────── */

  const known = set => WK.isReal(set.id) && set.facts.length > 0 && set.facts.every(f => WK.statusOf(f.key) === 'kan');

  function openPrint() {
    const ids = WK_HOME.selectedIds(), facts = WK.factsOf(ids);
    if (!facts.length) return;
    const sheets = Math.ceil(facts.length / W.PER_SHEET);
    $('wk-print-cards').textContent = `${facts.length} kort på ${count(sheets, 'ark', 'ark')}, med svaret på baksidan. Skriv ut dubbelsidigt och vänd längs långsidan.`;
    $('wk-print-sheet').textContent = `En sida med ${W.roomFor(facts)} uppgifter och en med facit. Det du behöver öva mest på kommer med först.`;
    const set = ids.length === 1 && WK.setOf(ids[0]);
    const can = !!set && known(set);
    $('wk-print-dip-row').hidden = !can;
    if (can) $('wk-print-dip').textContent = `${set.title} sitter: varje kort snabbt och rätt.`;
    const chosen = document.querySelector('#wk-printbox input[name=paper]:checked');
    if (!chosen || (chosen.value === 'diplom' && !can)) document.querySelector('#wk-printbox input[value=kort]').checked = true;
    $('wk-printbox').showModal();
    document.querySelector('#wk-printbox input[name=paper]:checked').focus();
  }

  function paperHtml(paper) {
    const ids = WK_HOME.selectedIds(), facts = WK.factsOf(ids);
    const { signs } = WK.settings(), { name, best, look } = WK.profile();
    const who = name === K.FIRST_NAME ? '' : name;
    const titles = ids.map(id => WK.setOf(id).title);
    if (paper === 'blad') {
      const most = WK_PLAN.mostNeeded(WK.shuffle(facts.slice()), WK.record, WK.today());
      return W.problems({ facts: W.fill(most, W.roomFor(facts), WK.shuffle), title: titles.length <= 3 ? titles.join(', ') : `${titles.length} högar`, name: who, signs });
    }
    if (paper === 'diplom') {
      const set = WK.setOf(ids[0]), motif = CARD_LOOKS.LOOKS.find(l => l.id === look);
      return W.diploma({
        name: who, set, cards: set.facts.length, date: `${WK_PLAN.dayName(WK.today()).split(' ').slice(1).join(' ')} ${WK.today().slice(0, 4)}`,
        best: best[set.id] ? WK.mmss(best[set.id]) : '', motif: motif ? motif.motif : '',
      });
    }
    return W.cards({ facts, setOf: WK.setOf, signs });
  }

  let made = 0; // when a sheet was last handed to the browser

  function print() {
    const paper = document.querySelector('#wk-printbox input[name=paper]:checked').value;
    let box = $('wk-print');
    if (!box) {
      box = document.createElement('div');
      box.id = 'wk-print';
      box.setAttribute('aria-hidden', 'true');
      document.body.appendChild(box);
    }
    box.innerHTML = paperHtml(paper);
    $('wk-printbox').close();
    made = performance.now();
    window.print();
  }

  /* The next press takes the sheet away, and the browser's own command prints
     the page again. Not a press at once, though: a computer waits in print()
     until its dialog is closed, but a phone goes on and makes its papers a
     while later. */
  function putAway() {
    const box = $('wk-print');
    if (box && performance.now() - made > 5000) box.remove();
  }

  /* ── The file ────────────────────────────────────────────────────────── */

  const LARGEST = 20e6; // bytes: a file of everybody's progress is a few hundred thousand

  async function saveFile() {
    const name = `winnetkakort-${WK.today()}.json`;
    const file = new File([K.toFile(WK.store(), WK.today())], name, { type: 'application/json' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
        ignoreFailure('winnetkakort: share the file', e);
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  async function readFile(input) {
    const file = input.files[0];
    if (!file) return;
    let read = null;
    try {
      if (file.size <= LARGEST) read = K.fromFile(await file.text());
    } catch (e) {
      /* On a phone a file can be chosen that lies in a cloud and is not there to be read. */
      ignoreFailure('winnetkakort: read the file', e);
      notifyUser(`${file.name} gick inte att läsa. Ligger filen i molnet behöver den laddas ner först.`);
      return;
    } finally {
      input.value = ''; // the same file can be chosen again
    }
    if (!read) {
      notifyUser(`${file.name} är ingen fil med framsteg från Winnetkakort.`);
      return;
    }
    const { added, updated, same, own } = K.merge(WK.store(), read);
    WK.save();
    WK.applySettings();
    WK_PROGRESS.start();
    WK_HOME.render();
    const names = [...added.map(n => `${n} (ny här)`), ...updated.map(n => `${n} (uppdaterad)`), ...same.map(n => `${n} (inget nytt)`)];
    notifyUser(`Filen är läst: ${[...names, own ? count(own, 'egen hög', 'egna högar') : ''].filter(Boolean).join(', ') || 'den var tom'}.`, { tone: 'success' });
  }

  /* ── The start ───────────────────────────────────────────────────────── */

  function init() {
    registerActions({
      'wk:newPile': () => openEditor(''),
      'wk:editPile': (e, el) => openEditor(el.dataset.set),
      'wk:sharePile': (e, el) => sharePile(el.dataset.set),
      'wk:dropPile': (e, el) => dropPile(el),
      'wk:edTyped': () => { $('wk-ed-leave').hidden = true; readEditor(); },
      'wk:edSave': () => saveEditor(),
      'wk:edClose': () => $('wk-editor').close('left'),
      'wk:linkClose': () => $('wk-linkbox').close(),
      'wk:offerYes': () => takeOffer(true),
      'wk:offerNo': () => takeOffer(false),
      'wk:print': () => openPrint(),
      'wk:printGo': () => print(),
      'wk:printClose': () => $('wk-printbox').close(),
      'wk:fileSave': () => saveFile(),
      'wk:filePick': () => $('wk-file').click(),
      'wk:fileRead': (e, el) => readFile(el),
    });
    holdEditor();
    window.addEventListener('hashchange', readLink);
    for (const press of ['pointerdown', 'keydown']) window.addEventListener(press, putAway);
  }

  return { init, readLink };
})();
