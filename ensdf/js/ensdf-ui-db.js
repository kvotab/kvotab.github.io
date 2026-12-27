/* ==========================================================================
   ENSDF.HTML, THE PAGE: ITS DATABASES

   The page starts on the newest release built into the site, or on the one
   used last. A visitor can open another -- a release zip from the NNDC
   archive, or ENSDF text files -- which is read in a worker, never uploaded,
   and kept in this browser so that the menu can switch back to it later.
   NNDC's server sends no CORS header, so the page cannot fetch a release
   from there by itself: the menu lists every release in NNDC's archive
   anyway, and choosing one that is not to hand says which file to download
   and opens it once it is here. Where each of those comes from is
   ensdf-sources.js, which Radionuclide Decay Chains (rdc.html) uses as well.

   Until there is a database to show, a box stands where the chart will be,
   and says what is being waited for or what went wrong, with what can be
   done about it. Once there is one it stays on show until another has been
   read: the box is then a line over the view. The map of the page's files is
   in ensdf-ui-core.js.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, saveState, redraw, lead, offerUndo, say,
    // ensdf-ui-find.js
    renderFind,
    // ensdf-ui-chart.js
    chart, chartIndex, pickOnChart,
    // ensdf-ui-place.js
    showAgain, unselect,
  } = ui;

  const C = KVOT_ENSDF_CORE;
  const SRC = KVOT_ENSDF_SOURCES;
  const IDB = SRC.IDB;
  const MENU = KVOT_ENSDF_MENU;

  const count = (n) => n.toLocaleString('en');
  const many = (n, one, more = `${one}s`) => `${count(n)} ${n === 1 ? one : more}`;

  /* ---------------------------------------------------------------------
     What is being waited for
     --------------------------------------------------------------------- */
  /*
    #nzWait has one of these forms, as its data-form:
      loading   nothing is on show yet: what is on its way, and Try again
                once it has been that for long
      failed    nothing is on show, and what was asked for did not come
      over      a database is on show, and another is being read: a line over
                the view, with a way to stop it
      off       away
    A part of the page itself that did not come is 'missing', which the
    page's own markup sets (ensdf.html), since it is this file that may be
    the one missing.
  */
  let turn = 0;            // the number of the last request for a database: whatever comes for an earlier one is let go
  let reading = null;      // what stops the reading under way
  let overTimer = 0, slowTimer = 0;
  let retry = null;        // what Try again does
  /* As long as ensdf-sources.js waits before it asks for a file once more by itself. */
  const SLOW_MS = 15 * 1000;

  /* again: what Try again does, offered at once; or slow: offered when it has taken long. */
  function wait(form, { title = '', text = '', share = null, again = null, slow = null, stop = false } = {}) {
    clearTimeout(overTimer);
    clearTimeout(slowTimer);
    const box = $('nzWait'), had = box.contains(document.activeElement);
    retry = again;
    box.dataset.form = form;
    /* What the box covers is not there for the keyboard either. */
    for (const view of document.querySelectorAll('.nz-view')) view.inert = form !== 'off' && form !== 'over';
    document.querySelector('.nz-main').setAttribute('aria-busy', String(form === 'loading' || form === 'over'));
    $('nzWaitTitle').textContent = title;
    $('nzWaitText').textContent = text;
    $('nzWaitBar').hidden = form === 'failed';
    progress(share);
    $('nzWaitAgain').hidden = !again;
    $('nzWaitOpen').hidden = form !== 'failed';
    $('nzWaitStop').hidden = !stop;
    if (slow) {
      slowTimer = setTimeout(() => {
        retry = slow;
        $('nzWaitText').textContent = 'This takes longer than it should: the connection may be slow, or lost.';
        $('nzWaitAgain').hidden = false;
      }, SLOW_MS);
    }
    if (had && form === 'off') chart.focus();
  }
  function progress(share, text) {
    const bar = $('nzWaitBar');
    if (share === null || share === undefined) bar.removeAttribute('value'); else bar.value = share;
    if (text) $('nzWaitText').textContent = text;
  }

  /* What is being got, said where the reader looks: in the chart's place while there is none, and over what is on show,
     if it takes a moment, otherwise. */
  function waitFor(title, text, how) {
    if (!state.source) { wait('loading', { title, text, ...how }); return; }
    clearTimeout(overTimer);
    overTimer = setTimeout(() => { wait('over', { title, text, ...how }); say(title); }, 300);
  }

  function failed(title, e, again) {
    if (state.source) { wait('off'); reportFailure('ensdf:database', e, { userMessage: title }); return; }
    ignoreFailure('ensdf:database', e);
    const text = `${e && e.message ? `${e.message.replace(/^./, (c) => c.toUpperCase())}. ` : ''}Check the connection and try again, or open a release you have downloaded.`;
    wait('failed', { title, text, again });
    $('nzStatus').textContent = 'No database loaded';
    const b = $('nzWaitAgain');
    if (document.activeElement === document.body) b.focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------------
     A database on show
     --------------------------------------------------------------------- */
  function sourceStatus() {
    const el = $('nzStatus');
    if (!state.source) { el.textContent = 'No database loaded'; return; }
    const r = state.source.summary.release;
    /* The menu beside it says which database: the name is here for who is told of a new one by ear. */
    el.innerHTML = `<span class="nz-sr">${esc(state.source.label)} · </span><span>${many(r.nuclides, 'nuclide')}</span><span> · ${many(r.datasets, 'data set')}</span>`;
  }

  /* So few nuclides that the chart is brought to them, and the panel names them. */
  const FEW = 300;

  function useSource(src) {
    const small = src.summary.release.nuclides < FEW;
    state.source = src;
    state.idx = C.index(src.summary);
    state.details = new Map();
    state.dbKey = src.key;
    chartIndex();
    renderDbMenu();
    sourceStatus();
    wait('off');
    /* What was picked out was found in the database before. */
    pickOnChart(null);
    if (small) chart.frame(state.idx.list.map((n) => n.z * 1000 + n.a), 4); else if (!state.sel) chart.fit();
    showAgain();
    if (small && state.sel) chart.frame(state.idx.list.map((n) => n.z * 1000 + n.a), 4);
    renderFind();
    saveState();
  }

  const nameFor = (key) => {
    const known = [...state.releases.map((r) => [`b:${r.id}`, r.label]), ...state.stored.map((s) => [`s:${s.key}`, s.label]), ...state.transient.map((t) => [t.key, t.label])].find(([k]) => k === key);
    return known ? known[1] : 'the database';
  };
  const hasDatabase = (key) => nameFor(key) !== 'the database';
  /* The key of the site's newest release: '' until the list of them has come. */
  const newestRelease = () => (state.releases.length ? `b:${state.releases[0].id}` : '');

  function stopReading() {
    if (reading) reading.abort();
    reading = null;
  }

  /**
   * Another database, by its key: 'b:' a release on the site, 's:' one kept
   * in this browser, 'o:' one of this visit, 'n:' one at NNDC.
   * @returns {Promise<boolean>} whether it is the one on show
   */
  async function switchDb(key, { again = false } = {}) {
    if (!key) return false;
    if (key.startsWith('n:')) {
      /* Not to hand: say where to get it, and stay on the database in use. */
      renderDbMenu();
      MENU.showGet('nzGet', state.archive, key.slice(2), GET_WORDS);
      return false;
    }
    const mine = ++turn;
    stopReading();
    if (state.source && state.source.key === key) { wait('off'); renderDbMenu(); return true; }
    const label = nameFor(key);
    try {
      if (key.startsWith('b:')) {
        const rel = state.releases.find((r) => `b:${r.id}` === key);
        if (!rel) throw new Error('that release is not on this site');
        waitFor(`Loading ${rel.label}…`, 'Its nuclides, half-lives and decays.', { slow: () => switchDb(key, { again: true }) });
        const src = await SRC.builtinSource(rel, again);
        if (mine !== turn) return false;
        useSource(src);
      } else if (key.startsWith('o:')) {
        const t = MENU.unkept(state, key);
        if (!t) throw new Error('that database is no longer here');
        /* Opened in this visit where the browser would not keep it: still here, as read. */
        useSource(t.src);
      } else {
        waitFor(`Opening ${label}…`, 'From this browser’s storage.');
        const rec = (await IDB.list()).find((r) => r.key === key.slice(2));
        if (mine !== turn) return false;
        if (!rec) throw new Error('that database is no longer stored in this browser');
        await readFiles(rec.files, rec, '', mine);
      }
      return mine === turn;
    } catch (e) {
      if (mine !== turn || (e && e.name === 'AbortError')) return false;
      renderDbMenu();
      failed(`${label === 'the database' ? 'The database' : label} could not be opened.`, e, () => switchDb(key, { again: true }));
      return false;
    }
  }

  /* Files read into a database, and that on show. */
  async function readFiles(files, rec, folder, mine) {
    const names = folder || (files.length === 1 ? files[0].name : many(files.length, 'file')) || 'the file';
    const stop = new AbortController();
    reading = stop;
    waitFor(`Reading ${names}…`, 'In this browser: nothing is uploaded.', { stop: true });
    const t0 = performance.now();
    const res = await SRC.read(files, rec, (p) => { if (mine === turn) progress(p.total ? p.done / p.total : null, p.total > 1 ? `${count(p.done)} of ${count(p.total)} files` : ''); }, { signal: stop.signal, folder });
    if (mine !== turn) { if (!rec) { MENU.afterRead(state, res); renderDbMenu(); } return; }
    reading = null;
    if (!rec) MENU.afterRead(state, res);
    const r = res.src.summary.release;
    useSource(res.src);
    const took = (performance.now() - t0) / 1000;
    const told = [`${res.src.label}: ${many(r.nuclides, 'nuclide')} read${took < 0.1 ? '' : ` in ${took.toFixed(1)} s`}.`];
    const left = r.skipped || [];
    if (left.length) told.push(`Left out: ${left.slice(0, 3).map((x) => `${x.name} (${x.why})`).join(', ')}${left.length > 3 ? ` and ${left.length - 3} more` : ''}.`);
    if (res.why) told.push(`This browser would not keep it, since ${res.why}: it is here until the page is closed.`);
    notifyUser(told.join(' '), { tone: 'success' });
  }

  /* Files the reader has chosen or dropped. */
  async function openChosen(files, folder = '') {
    const list = MENU.filesToRead(files, closeGet);
    if (!list) return;
    const mine = ++turn;
    stopReading();
    try {
      await readFiles(list, null, folder, mine);
    } catch (e) {
      if (mine !== turn || (e && e.name === 'AbortError')) return;
      if (state.source) { failed('The ENSDF file could not be read.', e); return; }
      failed('The ENSDF file could not be read.', e, () => openChosen(files, folder));
    }
  }

  /* ---------------------------------------------------------------------
     The menu
     --------------------------------------------------------------------- */
  function renderDbMenu() {
    const sel = $('nzDb');
    const ensdf = MENU.entries(state);
    const none = state.source ? '' : '<option value="">none loaded</option>';
    const html = none + MENU.optgroups([
      ['On this site', ensdf.here],
      ['Opened in this browser', ensdf.opened],
      ['At NNDC: download, then open', ensdf.nndc],
    ]);
    /* Drawn anew only when it differs: a menu that is open would close. */
    if (sel.dataset.had !== html) { sel.innerHTML = html; sel.dataset.had = html; }
    /* One forgotten while it is on show, until another is here. */
    sel.value = state.source ? state.source.key : '';
    $('nzManage').hidden = !(state.stored.length || state.transient.length);
    if ($('nzBases').open) renderBases();
  }

  /*
    Where a closed menu goes from entry to entry by the arrow keys, as it
    does on Windows, each entry gone past is a choice made. A release at NNDC
    opens a dialog, which nobody can go past: come to by such a key, it is
    said how to have it, and the dialog waits for Enter.
  */
  let byKey = false;
  function menuKey(ev) {
    if (ev.key === 'Enter' && $('nzDb').value.startsWith('n:')) { ev.preventDefault(); byKey = false; switchDb($('nzDb').value); return; }
    if (ev.key === 'Escape') { renderDbMenu(); return; }
    byKey = !ev.altKey && !['Enter', ' ', 'F4', 'Tab', 'Shift'].includes(ev.key);
  }
  function menuChosen(value) {
    if (value.startsWith('n:') && byKey) {
      const label = $('nzDb').selectedOptions[0].textContent;
      $('nzStatus').textContent = `${label} is at NNDC: press Enter to see how to get it.`;
      return;
    }
    sourceStatus();
    switchDb(value);
  }

  /* A release in NNDC's archive that is not to hand: the dialog that says
     how to get it, as ensdf-menu.js says it, in this page's classes and words. */
  const GET_WORDS = { dim: 'nz-dim', warn: 'nz-note-warn', list: 'nz-files', lacks: 'the chart will have', kept: 'in the menu' };
  const closeGet = () => MENU.closeGet('nzGet');

  /* The key of the database that an address names: a release by its id, or an opened one by its label. */
  function databaseNamed(name) {
    if (name.startsWith('file:')) {
      const label = name.slice(5), it = state.stored.find((s) => s.label === label);
      const t = state.transient.find((x) => x.label === label);
      return it ? `s:${it.key}` : t ? t.key : '';
    }
    const rel = state.releases.find((r) => r.id === name);
    if (rel) return `b:${rel.id}`;
    const nndc = state.archive && state.archive.releases.find((r) => r.id === name);
    const it = nndc && state.stored.find((s) => s.label === nndc.label);
    return it ? `s:${it.key}` : '';
  }
  /* One that a link names and that is not here: what is shown is of another, and where to get the one meant. */
  function tellMissing(name) {
    const nndc = state.archive && state.archive.releases.find((r) => r.id === name);
    const label = nndc ? nndc.label : name.replace(/^file:/, '');
    notifyUser(`The link was made with ${label}, which is not here: what is shown is from ${state.source ? state.source.label : 'another release'}. ${nndc ? 'Choose it in the Database menu to see how to get it.' : 'Open the same file to see the same.'}`);
  }

  /* ---------------------------------------------------------------------
     Those opened: kept and forgotten
     --------------------------------------------------------------------- */
  function renderBases() {
    const row = (x) => {
      const on = !!state.source && state.source.key === x.key;
      const facts = [x.nuclides ? many(x.nuclides, 'nuclide') : '', x.size ? kvotFormatBytes(x.size) : '', x.opened ? `opened ${MENU.openedOn(x.opened).join(' ')}` : '', x.kept ? '' : 'this visit only'].filter(Boolean).join(' · ');
      const names = x.names.length > 3 ? `${x.names.slice(0, 3).join(', ')} and ${x.names.length - 3} more` : x.names.join(', ');
      return `<li><div class="nz-base"><b>${esc(x.label)}</b>${on ? ' <span class="nz-kind">on show</span>' : ''}<div class="nz-dim">${esc(facts)}</div>${names && names !== x.label ? `<div class="nz-dim">${esc(names)}</div>` : ''}</div>`
        + `<button type="button" class="nz-btn secondary small" data-on-click="nz:baseOpen" data-key="${esc(x.key)}" aria-label="Show ${esc(x.label)}"${on ? ' disabled' : ''}>Show</button>`
        + `<button type="button" class="nz-btn secondary small" data-on-click="nz:baseForget" data-key="${esc(x.key)}" aria-label="Forget ${esc(x.label)}">Forget</button></li>`;
    };
    const list = [
      ...state.stored.slice().sort((p, q) => q.opened - p.opened).map((s) => ({ ...s, key: `s:${s.key}`, kept: true })),
      ...state.transient.map((t) => ({ key: t.key, label: t.label, names: (t.rec && t.rec.names) || [], size: t.rec && t.rec.size, opened: t.rec && t.rec.opened, nuclides: t.src.summary.release.nuclides, kept: false })),
    ];
    const room = state.stored.reduce((t, s) => t + (s.size || 0), 0);
    redraw($('nzBasesBody'), () => {
      $('nzBasesBody').innerHTML = list.length
        ? `<ul class="nz-bases">${list.map(row).join('')}</ul><p class="nz-dim">${state.stored.length ? `Kept in this browser, on this computer: ${kvotFormatBytes(room)} in all. ` : ''}Clearing the browser’s data for this site forgets them too.</p>`
        : '<p>No database that you have opened is kept in this browser.</p>';
    }, () => $('nzBasesClose'));
  }

  /* A database forgotten: said once it is, and had back by Undo while its files are still at hand. */
  async function forget(key) {
    const kept = key.startsWith('s:') ? (await IDB.list()).find((s) => `s:${s.key}` === key) : null;
    const loose = MENU.unkept(state, key);
    if (!kept && !loose) { renderDbMenu(); return; }
    if (kept) {
      try { await IDB.remove(kept.key); } catch (e) { reportFailure('ensdf:forget', e, { userMessage: `${kept.label} could not be removed. Try again.` }); return; }
      try { state.stored = await IDB.list(); } catch (e) { state.stored = state.stored.filter((s) => s.key !== kept.key); }
    } else state.transient = state.transient.filter((t) => t !== loose);
    const shown = !!state.source && state.source.key === key;
    renderDbMenu();
    offerUndo(`${(kept || loose).label} is forgotten.`, async () => {
      if (loose) state.transient.push(loose);
      else {
        try {
          await IDB.put(kept);
          state.stored = await IDB.list();
        } catch (e) { reportFailure('ensdf:forgetUndo', e, { userMessage: `${kept.label} could not be had back: open its file again.` }); return; }
      }
      renderDbMenu();
      if (shown) await switchDb(key);
    });
    if (!shown) return;
    /* Another in its place. */
    if (state.releases.length) await switchDb(`b:${state.releases[0].id}`);
    else {
      state.source = null;
      state.idx = null;
      chart.setIndex(C.index({ nuclides: [] }));
      unselect(null);
      renderDbMenu();
      wait('failed', { title: 'No database is open.', text: 'Open an ENSDF release or file to see it here.' });
      sourceStatus();
    }
  }

  /* ---------------------------------------------------------------------
     The first database
     --------------------------------------------------------------------- */
  /**
   * The database a visit begins with: the one an address names, the one
   * wanted, or the newest release of the site.
   * @param {string} named - what the address says, '' for nothing
   * @param {string} wanted - the key of the one that was on show, where that is not the site's newest release
   * @param {boolean} [again] - whether what is still waited for is asked for once more
   */
  let starts = 0;
  async function firstDatabase(named, wanted, again) {
    const mine = ++starts, asked = turn;
    /* Meanwhile the reader has opened a file of their own, or has had all of it asked for once more: that is what they see. */
    const late = () => mine !== starts || turn !== asked;
    wait('loading', { title: 'Loading…', text: 'The chart of nuclides is on its way.', slow: () => ui.startAgain() });
    /* The browser's storage is asked at the same time, and is waited for only by a database that is in it. */
    const listed = IDB.list().then((all) => { state.stored = all; }, (e) => { ignoreFailure('ensdf:stored', e); state.stored = []; });
    /* The NNDC archive only adds to the menu, and may come after the rest. */
    const archived = SRC.archive().then((a) => { state.archive = a; }, (e) => { ignoreFailure('ensdf:archive', e); });
    let missing = null;
    try { state.releases = await SRC.releases(again); } catch (e) { missing = e; }
    listed.then(renderDbMenu);
    archived.then(renderDbMenu);
    if (late()) return;
    let key = '';
    if (named) {
      await Promise.all([listed, archived]);
      key = databaseNamed(named);
    }
    const newest = newestRelease();
    if (!key && wanted.startsWith('b:') && state.releases.some((r) => `b:${r.id}` === wanted)) key = wanted;
    if (!key && wanted.startsWith('s:')) { await listed; if (state.stored.some((s) => `s:${s.key}` === wanted)) key = wanted; }
    if (!key) key = newest;
    if (!key) { await listed; if (state.stored.length) key = `s:${state.stored.slice().sort((p, q) => q.opened - p.opened)[0].key}`; }
    renderDbMenu();
    if (late()) return;
    if (key) await switchDb(key, { again });
    if (mine !== starts || turn > asked + 1) return;
    /* One of the reader's own that cannot be read any longer: the site's, then. */
    if (!state.source && newest && key !== newest) await switchDb(newest);
    if (state.source) { if (named && !databaseNamed(named)) tellMissing(named); return; }
    if (!key) {
      if (missing) failed('The list of ENSDF releases did not arrive.', missing, () => ui.startAgain());
      else wait('failed', { title: 'No ENSDF release is installed on this site.', text: 'Open one that you have downloaded: a release zip from NNDC, or any ENSDF text file.' });
    } else retry = () => ui.startAgain();
    renderDbMenu();
  }

  /* The connection is back: what did not come is asked for once more. */
  window.addEventListener('online', () => { if (!state.source && $('nzWait').dataset.form === 'failed' && retry) retry(); });

  registerActions({
    'nz:db': (ev, el) => menuChosen(el.value),
    'nz:dbKey': (ev) => menuKey(ev),
    'nz:open': () => $('nzFile').click(),
    'nz:getOpen': () => { closeGet(); $('nzFile').click(); },
    'nz:getClose': () => closeGet(),
    'nz:fileChosen': (ev, el) => { const f = [...el.files]; el.value = ''; openChosen(f); },
    'nz:waitAgain': () => { const f = retry; if (f) return f(); return undefined; },
    'nz:waitStop': () => {
      const p = $('nzWaitTitle').textContent;
      turn++;
      stopReading();
      if (state.source) wait('off'); else wait('failed', { title: 'The reading was stopped.', text: 'Open another file, or the release on this site.', again: () => ui.startAgain() });
      renderDbMenu();
      say(`Stopped: ${p.replace(/…$/, '')}.`);
    },
    'nz:bases': () => { renderBases(); $('nzBases').showModal(); },
    'nz:basesClose': () => $('nzBases').close(),
    'nz:baseOpen': (ev, el) => { $('nzBases').close(); return switchDb(el.dataset.key); },
    'nz:baseForget': (ev, el) => forget(el.dataset.key),
  });
  /* The button that opened the dialog is gone with the last database in it. */
  $('nzBases').addEventListener('close', () => lead($('nzDb')));
  $('nzDb').addEventListener('pointerdown', () => { byKey = false; });
  $('nzDb').addEventListener('blur', () => { byKey = false; if (state.source) { renderDbMenu(); sourceStatus(); } });

  // What the files after this one use of it.
  Object.assign(ui, {
    switchDb, hasDatabase, newestRelease, databaseNamed, tellMissing, openChosen, firstDatabase,
  });
}(EnsdfUI));
