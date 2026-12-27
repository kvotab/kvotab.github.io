/* ==========================================================================
   ZOTERIFY.HTML, THE PAGE: WHAT IS KEPT

   The decisions about a document, for its next analysis: in this window for
   as long as it is open, and in the browser (zoterify-keep.js) while the
   setting For the next visit is ticked, with the way to the two files. What
   is kept there can be seen, and forgotten a document at a time or all of
   it; what was forgotten can be put back until the page is closed.

   The decisions can be saved as a file as well (ZFChoices.toFile), to go on
   in another browser or to give to somebody, and be opened from it.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // zoterify-ui-core.js
    $, esc, state, readControls, saveSettings, storageRefused, keepAsSaved, renderFolded, appendNames, setStatus, whenLetGo, plural, fileStem,
    // zoterify-ui-out.js
    download,
    // zoterify-ui-review.js
    renderAll,
    // zoterify-ui-files.js
    renderFiles, refuse,
  } = ui;

  const ROLES = ['library', 'document'];
  const thisVisit = new Map(); // name -> { name, example, when, entries }: also what the browser does not keep
  const windows = typeof BroadcastChannel === 'function' ? new BroadcastChannel('kvot-zoterify') : null;
  let elsewhere = ''; // the document that another window of this browser decides about too

  /* ---------------------------------------------------------------------
     The decisions
     --------------------------------------------------------------------- */
  /** The decisions as they are now, kept for the document's next analysis; with `all`, those about the documents before it on this visit too. */
  function keepDecisions(all) {
    const { bookOf } = state;
    if (bookOf) thisVisit.set(bookOf.name, Object.assign({ when: Date.now(), entries: state.book.entries() }, bookOf));
    for (const d of thisVisit.values()) if (!d.example && (all || d.name === bookOf.name)) store(d);
    if (windows && state.settings.keep && bookOf && !bookOf.example) windows.postMessage({ name: bookOf.name });
  }
  /** Decisions about a document put in the browser's storage; or noted as being in this window alone, where they are not to be there or cannot. */
  function store(d) {
    const { name, when, entries } = d;
    const note = (kept) => { if (kept || !entries.length) state.unkept.delete(name); else state.unkept.add(name); };
    if (!state.settings.keep) { note(false); return; }
    onTheWay.set(name, d);
    ZFKeep.keep(name, entries, when).then((ok) => {
      if (onTheWay.get(name) === d) onTheWay.delete(name);
      note(ok);
      another = ok || ZFKeep.trouble() === 'silent';
      renderKept();
    });
  }
  let another = false; // whether another try is worth it for those that the browser did not take: it has taken one since, or gave no answer then

  /* What is on its way to the browser's storage as the page goes may not get there. So it is written down beside the
     settings, where that is done at once, and is sent on by the next visit. */
  const LAST = 'kvot-zf-last';
  const onTheWay = new Map(); // name -> the decisions the storage was given last, and has not said that it has
  function writeDown() {
    if (onTheWay.size) try { localStorage.setItem(LAST, JSON.stringify([...onTheWay.values()])); } catch (e) { /* there is no other place */ }
  }
  /** What was written down: read once. */
  function takeUp() {
    try {
      const last = JSON.parse(localStorage.getItem(LAST));
      localStorage.removeItem(LAST);
      return last.filter((d) => d && typeof d.name === 'string' && Array.isArray(d.entries));
    } catch (e) { return []; }
  }

  /** The documents there are decisions about: those of this visit, and those the browser has. */
  async function keptDocuments() {
    const stored = state.settings.keep ? await ZFKeep.documents() : [];
    return [...thisVisit.values(), ...stored.filter((d) => !thisVisit.has(d.name))].filter((d) => d.entries.length);
  }

  function saveDecisions() {
    const name = `${fileStem()}_decisions.json`;
    download(name, ZFChoices.toFile({ name: state.doc.name, entries: state.book.entries(), names: state.settings.names }), 'application/json');
    state.unkept.delete(state.doc.name);
    setStatus(`Saved ${name}, with ${plural(state.book.size, 'decision')}. Opened on this page, in any browser, it brings them back.`, 'ok');
  }

  /** A file of decisions opened: used now, or with the analysis to come. What has been decided here already stays. */
  function takeDecisions(name, text) {
    const read = ZFChoices.fromFile(text);
    if (!read) {
      const isList = /"(?:issued|itemType|citation-key)"/u.test(text.slice(0, 5000));
      return refuse(name, `It is not a file of decisions saved on this page.${isList ? ' It is a list of references exported from a library; what this page reads is the library itself, the folder with zotero.sqlite in it.' : ''}`);
    }
    const names = addNamesOf(read.names);
    state.waiting = { entries: read.entries, from: name };
    const took = state.run ? takeWaiting() : `${plural(read.entries.length, 'decision')} in ${name}, about “${read.name}”, will be used by the analysis.`;
    setStatus(`${took}${names ? ` ${plural(names, 'name')} added to the list of abbreviated names${state.run ? ': press Analyse again to use them' : ''}.` : ''}`, names && state.run ? 'warn' : 'ok');
    return true;
  }

  /** The names of a file's list that are not in the user's, added to it; how many. */
  function addNamesOf(text) {
    const nameIn = (line) => { const [n] = ZFParse.readNameList(line).names; return n ? ZFParse.fold(n.name) : ''; };
    const have = new Set(state.settings.names.split('\n').map(nameIn));
    const lines = text.split('\n').filter((line) => nameIn(line) && !have.has(nameIn(line)));
    if (lines.length) appendNames(lines);
    return lines.length;
  }

  /** The decisions that wait for an analysis, put in with those there are; what came of it, in a sentence. */
  function takeWaiting() {
    const { entries, from } = state.waiting;
    state.waiting = null;
    const { works, aside } = state.run;
    const here = entries.filter((e) => works.has(e.key) || aside.has(e.key));
    const n = state.book.take(here, plural(here.length, 'decision'));
    if (n && state.book.last().ofText) ui.readAgainWith();
    if (n) keepDecisions();
    whenLetGo(renderAll);
    const rest = [[here.length - n, 'about references that have one here already'], [entries.length - here.length, 'about references that this document does not cite']]
      .filter(([k]) => k).map(([k, what]) => `${k.toLocaleString('en')} ${what}`).join(' and ');
    return `${n ? plural(n, 'decision') : 'No decision'} taken over from ${from}${rest ? `; left out: ${rest}` : ''}.${n ? ` Undo takes ${n === 1 ? 'it' : 'them'} back.` : ''}`;
  }

  /* ---------------------------------------------------------------------
     What the browser has
     --------------------------------------------------------------------- */
  const gone = new Map(); // what was forgotten on this visit, to be put back: name -> document, role -> file

  /** Under For the next visit: what the browser keeps now. */
  let asked = 0;
  let soon = 0;
  async function renderKept() {
    const mine = ++asked;
    if (!state.settings.keep) await forgetAll(() => !state.settings.keep); // (also what an earlier visit could not have forgotten)
    const { docs, files } = await kept();
    if (state.settings.keep && state.unkept.size && another && !ZFKeep.trouble()) {
      another = false;
      for (const d of thisVisit.values()) if (state.unkept.has(d.name)) store(d); // (and drawn after that)
    } else if (mine === asked) whenLetGo(() => drawKept(docs, files)); // (what is asked for later is drawn later)
    clearTimeout(soon);
    if (ZFKeep.trouble() === 'silent') soon = setTimeout(renderKept, 31000); // (when the storage has been left in peace for a while)
  }
  function drawKept(docs, files) {
    const { keep: keeps } = state.settings;
    const trouble = ZFKeep.trouble();
    const box = $('zfKeptInfo');
    const button = (action, label) => ` <button type="button" class="zf-btn tiny secondary" data-on-click="${action}">${label}</button>`;
    const bits = [];
    const n = docs.reduce((k, d) => k + d.entries.length, 0);
    if (n) bits.push(`${plural(n, 'decision')} about ${plural(docs.length, 'document')}`);
    for (const f of files) bits.push(`the way to “${f.name}”`);
    const lines = [];
    const warn = (text) => lines.push(`<span class="zf-kept-warn">${text}</span>`);
    const WINDOW = 'Decisions last until the window is closed, or as a file: Export → Decisions.';
    if (trouble === 'silent') {
      warn(`The browser’s storage does not answer. ${keeps ? 'For now nothing is kept in it, and nothing there can be forgotten; closing the browser and opening it again puts that right.' : 'What was kept in it before, if anything, is not forgotten yet; the page tries again each time it is opened.'} ${WINDOW}`);
    } else if (keeps && trouble) warn(`This browser lets the page keep nothing: its window is private, or its storage is blocked or full. ${WINDOW}`);
    else {
      if (keeps && state.unkept.size) warn(`The latest decisions could not be kept: the browser’s storage for this site is full. ${WINDOW}`);
      if (bits.length) lines.push(`${esc(`Kept: ${bits.join('; ')}.`)}${button('zf:showKept', 'See or forget…')}`);
      else if (!keeps) lines.push(`Nothing is kept. ${WINDOW}${gone.size ? ` What was kept has been forgotten.${button('zf:putAllBack', 'Put it back')}` : ''}`);
      if (storageRefused()) warn(`The browser’s storage for settings is ${storageRefused()}: a changed setting lasts until the window is closed.`);
    }
    if (elsewhere && state.bookOf && state.bookOf.name === elsewhere) warn('This document is open in another window too. What is kept is what was decided last, there or here.');
    box.innerHTML = lines.map((l) => `<p>${l}</p>`).join('');
    box.hidden = !lines.length;
    renderFolded();
    if (trouble) $('zfKept').close(); else if ($('zfKept').open) renderKeptList(docs, files);
  }

  async function kept() {
    const docs = await ZFKeep.documents();
    const files = [];
    for (const role of ROLES) {
      const f = await ZFKeep.file(role);
      if (f) files.push(f);
    }
    return { docs, files };
  }

  /** The box with all of it: a row for each document and each file, those forgotten on this visit with a way back. */
  function renderKeptList(docs, files) {
    const list = $('zfKeptList');
    const at = document.activeElement && list.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    const day = (when) => new Date(when).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const row = (id, name, about, isGone) => `<li${isGone ? ' class="gone"' : ''}><div><b>${esc(name)}</b><span>${esc(isGone ? 'forgotten' : about)}</span></div>`
      + `<button type="button" class="zf-btn tiny secondary" data-on-click="${isGone ? 'zf:putBack' : 'zf:forget'}" data-id="${esc(id)}" aria-label="${isGone ? 'Put back' : 'Forget'} ${esc(name)}">${isGone ? 'Put back' : 'Forget'}</button></li>`;
    const all = [
      ...files.map((f) => ({ id: f.role, name: f.name, about: f.role === 'library' ? 'the way to your library' : 'the way to the document' })),
      ...docs.map((d) => ({ id: `doc:${d.name}`, name: d.name, when: d.when, about: `${plural(d.entries.length, 'decision')}, ${day(d.when)}` })),
    ];
    const there = new Set(all.map((r) => r.id));
    for (const [id, what] of gone) if (!there.has(id)) all.push({ id, name: what.name, when: what.when, isGone: true });
    const rank = (r) => (ROLES.includes(r.id) ? Infinity : r.when || 0);
    all.sort((a, b) => (rank(a) === rank(b) ? 0 : rank(b) - rank(a)));
    list.innerHTML = all.length ? `<ul>${all.map((r) => row(r.id, r.name, r.about, r.isGone)).join('')}</ul>` : '<p>Nothing is kept.</p>';
    $('zfForgetAll').disabled = !there.size;
    const back = at && [...list.querySelectorAll('[data-id]')].find((b) => b.dataset.id === at);
    if (back) back.focus();
  }

  /** The box shown when it has what is in it: filled after, it would grow, and its buttons move from under the hand. */
  async function showKept() {
    const { docs, files } = await kept();
    if (ZFKeep.trouble()) return renderKept();
    renderKeptList(docs, files);
    return $('zfKept').showModal();
  }

  /** One of them forgotten, or put back: a document's decisions (`doc:` and its name), or the way to a file (its role). */
  async function forget(id) {
    const { docs, files } = await kept();
    const what = ROLES.includes(id) ? files.find((f) => f.role === id) : docs.find((d) => `doc:${d.name}` === id);
    if (!what) return;
    if (!await (what.role ? ZFKeep.keepFile(id, null) : ZFKeep.keep(what.name, []))) return;
    gone.set(id, what);
    if (what.role) { delete state.remembered[id]; renderFiles(); }
  }
  async function putBack(id) {
    const what = gone.get(id);
    if (!what) return;
    if (!await (what.role ? ZFKeep.keepFile(id, what.handle) : ZFKeep.keep(what.name, what.entries, what.when))) return;
    gone.delete(id);
    if (what.role) { state.remembered[id] = what.handle; renderFiles(); }
  }
  /** All of them, for as long as that is wanted. */
  async function forgetAll(wanted = () => true) {
    const { docs, files } = await kept();
    const all = [...files.map((f) => f.role), ...docs.map((d) => `doc:${d.name}`)];
    for (const id of all) if (wanted()) await forget(id);
    return all;
  }
  /** What was forgotten in the box, this window does not go by either at the document's next analysis. What is open goes on as it is. */
  const notHere = (ids) => { for (const id of ids) thisVisit.delete(id.replace('doc:', '')); };

  /** The setting For the next visit as it is ticked now: saved, and told to the page's other windows. */
  function tellSetting() {
    readControls();
    saveSettings();
    if (windows) windows.postMessage({ keep: state.settings.keep });
  }
  /** Ticked or not, here or in another window: what is there now is kept from here on, or nothing is. */
  async function followSetting() {
    readControls();
    if (state.settings.keep) {
      if (state.doc && state.doc.handle) ZFKeep.keepFile('document', state.doc.handle);
      if (state.db && state.db.folder) ZFKeep.keepFile('library', state.db.folder);
    }
    keepDecisions(true);
    KvotInfo.refresh();
    await renderKept();
  }

  async function putAllBack() {
    $('zfKeep').checked = true;
    tellSetting();
    for (const id of [...gone.keys()]) await putBack(id);
    keepDecisions(true);
    KvotInfo.refresh();
    await renderKept();
  }

  /** At the start: what the last visit left. */
  async function recall() {
    const { docs, files } = await kept();
    const last = takeUp();
    if (state.settings.keep) {
      for (const f of files) state.remembered[f.role] = f.handle;
      for (const d of last) if (!thisVisit.has(d.name) && !docs.some((o) => o.name === d.name && o.when >= d.when)) { thisVisit.set(d.name, d); store(d); }
    }
    whenLetGo(renderFiles);
  }

  function initKept() {
    if (windows) {
      windows.onmessage = ({ data }) => {
        if (typeof data.keep === 'boolean') { $('zfKeep').checked = data.keep; followSetting(); } else { elsewhere = data.name; renderKept(); }
      };
    }
    window.addEventListener('beforeunload', (ev) => { if (state.unkept.size) { ev.preventDefault(); ev.returnValue = 'unkept'; } });
    window.addEventListener('pagehide', writeDown);
    window.addEventListener('pageshow', ({ persisted }) => {
      if (!persisted) return;
      takeUp(); // (it goes on its way from here)
      if (keepAsSaved() !== state.settings.keep) { $('zfKeep').checked = keepAsSaved(); followSetting(); } // (no window tells one that is away)
    });
    recall();
  }

  registerActions({
    'zf:keepChanged': () => { tellSetting(); return followSetting(); },
    'zf:showKept': () => showKept(),
    'zf:closeKept': () => $('zfKept').close(),
    'zf:forget': async (ev, el) => { await forget(el.dataset.id); notHere([el.dataset.id]); await renderKept(); },
    'zf:putBack': async (ev, el) => { await putBack(el.dataset.id); await renderKept(); },
    'zf:forgetAll': async () => { notHere(await forgetAll()); await renderKept(); },
    'zf:putAllBack': () => putAllBack(),
    'zf:openDecisions': () => $('zfDecisionsFile').click(),
  });

  // What the files after this one use of it, and those before it.
  Object.assign(ui, {
    keepDecisions, keptDocuments, saveDecisions, takeDecisions, takeWaiting, renderKept, initKept,
  });
}(ZFUi));
