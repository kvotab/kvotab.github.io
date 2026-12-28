/* ==========================================================================
   RTM.HTML, THE PAGE: NOTHING LOST

   What is kept of the work beside the text itself, in this browser and
   nowhere else (the rules and the store are rtm-history.js):

     the text as it was   each time it was run, before another model took its
                          place, now and then while it was written, and as
                          the page was left: a window lists them, says what
                          differs from the text in the page, and puts one back
     the last run         drawn again when the page is loaded again on the
                          text it is of
     the last batch       the table of waters that was opened and what came of
                          it, offered on the Batch tab when the page is
                          loaded again (rtm-pqbatch.js has its rules)

   And what is said where that cannot be: a browser that keeps nothing, or
   has no room; the page left in the middle of a long piece of work.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, howMany, afterPress, redraw, state, CHARTS, life, lifeBefore, saveState, busyFor, setStatus, notice, noNotice,
    // rtm-ui-pq.js
    pq,
    // rtm-ui-panel.js
    openWindow,
    // rtm-ui-text.js
    takeText, asideWhen, worthKeeping, asideTitle, changesCount, changeEl, toClipboard,
    // rtm-ui-run.js
    showRun,
    // rtm-ui-batch.js
    pqBatchBring,
  } = ui;

  const store = RtmHistory.openStore();
  /** Which version of the page this is: a run is drawn again by the one that made it. */
  const build = () => document.documentElement.dataset.build || '';

  /* ---------------------------------------------------------------------
     The versions kept
     --------------------------------------------------------------------- */
  let versions = null;        // as the store has them, the latest first; null until they have been read
  let writing = Promise.resolve();

  /** One thing done to the store after the other: what is asked twice in a hurry is kept once. */
  function inTurn(work) {
    writing = writing.then(work).catch((e) => ignoreFailure('the earlier versions', e));
    return writing;
  }

  /** The text kept as one more version, for a reason of RtmHistory.WHY's, where it is one: not an example as it comes. One saved over is, whatever it was. */
  let nth = 0;
  function keepVersion(why, text = state.text) {
    if (why !== 'saved' && !worthKeeping(text)) return;
    const at = Date.now();
    const title = asideTitle(text);
    inTurn(async () => {
      if (!versions) versions = await store.versions();
      if (!RtmHistory.isNew(versions, text)) {
        // Kept while it was written, and run now: it is the one that was run.
        const same = versions.find((v) => !RtmHistory.isNew([v], text));
        if (!RtmHistory.saysMore(why, same.why)) return;
        await store.keep({ ...same, at, why });
        versions = await store.versions();
        if (looking()) render();
        return;
      }
      const before = versions.find((v) => v.title === title);
      const change = before ? changesCount(RtmModel.lineChanges(before.text, text)) : '';
      await store.keep({ id: `${at.toString(36)}-${life}-${nth += 1}`, at, title, text, why, change });
      versions = await store.versions();
      if (looking()) render();
    });
  }

  /** What is being written, some minutes after the last version: asked at every compile. */
  function keepTyped() {
    const { text } = state;
    if (versions && RtmHistory.isDue(versions, text, Date.now())) keepVersion('typed', text);
  }

  /* ---------------------------------------------------------------------
     The window
     --------------------------------------------------------------------- */
  const looking = () => $('rtmVersions').open;
  let chosen = '';            // the id of the one looked at
  let whole = false;          // its whole text shown, and not what differs
  let guest = null;           // the text of the run on show, where it is none of the versions: an example as it comes

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  /** The versions, and among them the text of the run where that is asked after and is none of them. */
  const shown = () => (guest ? [...versions, guest].sort((a, b) => b.at - a.at) : versions);

  /** The window opened, on the text of the run on show where that is asked for, else on the last that is not the text in the page. */
  async function openVersions(ofRun) {
    whole = false;
    guest = null;
    openWindow('rtmVersions');
    versions = await store.versions();
    const same = (v, text) => !RtmHistory.isNew([v], text);
    let at = versions.find((v) => (ofRun ? same(v, ofRun.of) : !same(v, state.text))) || (ofRun ? null : versions[0]);
    if (!at && ofRun) {
      guest = { id: 'run', at: ofRun.at, title: asideTitle(ofRun.of), text: ofRun.of, why: 'run', change: '' };
      at = guest;
    }
    chosen = at ? at.id : '';
    render();
    const row = $('rtmVersionsList').querySelector('[aria-current]');
    if (row) row.focus({ preventScroll: true });
  }

  const chosenOne = () => shown().find((v) => v.id === chosen) || null;

  function render() {
    const list = $('rtmVersionsList');
    const now = chosenOne();
    const all = shown();
    let title = null;
    redraw(list, all.map((v) => {
      const row = el('button', 'rtm-version-row');
      row.type = 'button';
      row.dataset.id = v.id;
      row.dataset.onClick = 'rtm:versionLook';
      if (v === now) row.setAttribute('aria-current', 'true');
      row.append(el('span', 'rtm-version-when', asideWhen(v.at)));
      // The model's name where it is another than that of the one above.
      if (v.title !== title) row.append(el('span', 'rtm-version-title', v.title));
      title = v.title;
      const here = !RtmHistory.isNew([v], state.text);
      row.append(el('span', 'rtm-version-why', [here ? 'in the page now' : RtmHistory.WHY[v.why] || '', v.change].filter(Boolean).join(' · ')));
      return row;
    }));
    $('rtmVersionsNone').hidden = all.length > 0;
    $('rtmVersionsBody').hidden = !all.length;
    $('rtmVersionsForget').hidden = !versions.length;
    $('rtmVersionsSaid').textContent = store.keeps()
      ? 'They stay in this browser on this computer; nothing is sent anywhere.'
      : 'This browser keeps nothing for the page once it is closed: these go with it.';
    for (const b of $('rtmVersions').querySelectorAll('[data-on-click="rtm:versionHow"]')) b.setAttribute('aria-pressed', String((b.dataset.how === 'whole') === whole));
    look(now);
  }

  /** What there is to see of a version: what differs from the text in the page, or the whole of it. */
  function look(v) {
    const box = $('rtmVersionsLook');
    const same = !!v && !RtmHistory.isNew([v], state.text);
    $('rtmVersionsBack').disabled = !v || same;
    $('rtmVersionsCopy').disabled = !v;
    if (!v) { redraw(box, []); return; }
    if (whole) { redraw(box, [el('pre', 'rtm-version-text', v.text)]); return; }
    const hunks = RtmModel.lineChanges(v.text, state.text);
    redraw(box, [el('p', 'rtm-version-said', same || !hunks.length ? 'This is the text in the page now.'
      : `From ${asideWhen(v.at)} to the text in the page: ${changesCount(hunks)}.`), ...hunks.map(changeEl)]);
  }

  function putBack() {
    const v = chosenOne();
    if (!v) return;
    $('rtmVersions').close();
    takeText(v.text, { opened: { kind: 'back', name: `${v.title}, ${asideWhen(v.at)}` }, fileName: state.modelName });
    setStatus(`The text of ${asideWhen(v.at)} is back; the one it replaced is under Earlier versions.`, 'ok');
  }

  async function copyIt() {
    const v = chosenOne();
    if (!v) return;
    $('rtmVersionsSaid').textContent = (await toClipboard(v.text)) ? 'Its text is on the clipboard.' : 'The browser would not let it onto the clipboard.';
  }

  /** What takes something from the browser asks once more by its own button: whether that is the second press, within five seconds of the first. */
  const asked = new Map();    // the buttons that have been pressed once, each with what gives it its own word back
  function sureOf(id, word, again) {
    const own = () => { clearTimeout(asked.get(id)); asked.delete(id); redraw($(id), [word]); };
    if (asked.has(id)) { own(); return true; }
    asked.set(id, setTimeout(() => afterPress(own), 5000));
    redraw($(id), [again]);
    return false;
  }
  /** All of them gone from the browser, and with them the last run and the last batch. */
  function forgetAll() {
    if (!sureOf('rtmVersionsForget', 'Forget them all', `Forget ${howMany(versions.length, 'version')} for good`)) return;
    inTurn(async () => {
      await store.forget(versions.map((v) => v.id));
      versions = await store.versions();
      render();
    });
    forgetRuns();
    forgetBatches();
  }

  /* ---------------------------------------------------------------------
     The last run
     --------------------------------------------------------------------- */
  let toKeep = 0;

  /** After a run of the text in the page: the text is a version, and the run is kept once the page has a moment; at once, where it took long. */
  const LONG = 10000;   // ms
  function ranNow() {
    keepVersion('run', state.ran.text);
    clearTimeout(toKeep);
    toKeep = setTimeout(putRun, state.ran.ms > LONG ? 0 : 1500);
  }
  /** The run to be kept: that on show, or the one before where that is whole and this was stopped, or broke off; null where there is none. */
  function runToKeep() {
    const { result, ran, runBefore } = state;
    return !result || !ran ? null : result.ended && runBefore ? runBefore : { ...ran, result };
  }
  function putRun() {
    clearTimeout(toKeep);
    toKeep = 0;
    const run = runToKeep();
    // One of a text with a number of it moved is not the text's own.
    if (!run || run.text !== state.text) return;
    inTurn(() => store.keepRun({ id: life, at: run.at, text: run.text, solver: run.solver, build: build(), ms: run.ms, result: run.result }));
  }

  /** Those of every tab gone from the browser, one that was just to be kept too: the one on show stays. */
  function forgetRuns() {
    clearTimeout(toKeep);
    toKeep = 0;
    return inTurn(() => store.forgetRuns());
  }

  /** The page loaded again on the text of the last run: that run, drawn as it was. */
  async function bringRun() {
    const { text } = state;
    let kept = null;
    try { kept = await store.run(lifeBefore, text); } catch (e) { ignoreFailure('the last run', e); }
    // Something else by now: a run of its own, another text, or one that does not compile.
    if (!kept || kept.build !== build() || state.result || state.running || state.text !== text || !state.compiled) return;
    showRun(kept);
    // After what the compile said, its warnings among it.
    $('rtmStatus').append(` The run of ${asideWhen(kept.at)} is drawn as it was.`);
  }

  /* ---------------------------------------------------------------------
     The last batch
     --------------------------------------------------------------------- */
  const batches = RtmPqBatch.openStore();
  let last = null;            // what is known of the batch of the visit before, or of its table, while it is offered
  let has = { table: null, result: null };   // the table and the batch that this has been seen to for: kept, or said not to be
  let batchDue = 0;
  let batching = Promise.resolve();          // one keeping after the other

  /** The table or the batch is another, or may be: it is kept once the page has a moment. */
  function batchChanged() {
    drawOffer();
    clearTimeout(batchDue);
    batchDue = 0;
    const { batchTable: table, batchResult: result } = pq;
    if ((table || result) && (table !== has.table || result !== has.result)) batchDue = setTimeout(putBatch, 1500);
  }
  function putBatch() {
    clearTimeout(batchDue);
    batchDue = 0;
    const { batchTable: table, batchResult: result } = pq;
    has = { table, result };
    batching = batching.then(async () => {
      let why = '';
      try {
        // (a batch takes the place of the one this tab had at the visit before; a table that is opened does not yet)
        if (!await batches.keep(life, { at: Date.now(), table, result }, result ? lifeBefore : '')) why = 'large';
      } catch (e) {
        why = e.refused ? 'refused' : e.name === 'QuotaExceededError' ? 'full' : e.message;
      }
      if (table !== has.table || result !== has.result) return;
      sayUnkept(why && RtmPqBatch.unkept(why, result, RtmFiles.sizeSaid(RtmPqBatch.sizeOf(table, result)), RtmFiles.sizeSaid(RtmPqBatch.ROOM)));
    });
  }
  /** Under the table: that it is not there when the page is loaded again, and why; or nothing. */
  function sayUnkept(said) {
    afterPress(() => {
      $('rtmPqBatchUnkept').hidden = !said;
      $('rtmPqBatchUnkept').textContent = said;
    });
  }
  /** The offer over the Batch tab: a batch until another has been run, a table until another is opened. */
  function drawOffer() {
    const on = !!last && !pq.batchResult && (!!last.run || !pq.batchTable);
    if (on) $('rtmPqBatchLastText').textContent = RtmPqBatch.said(last, asideWhen);
    $('rtmPqBatchLast').hidden = !on;
  }
  async function offerBatch() {
    try { last = await batches.last(lifeBefore); } catch (e) { ignoreFailure('the last batch', e); }
    afterPress(drawOffer);
  }
  /** Those of every tab gone from the browser, one that was just to be kept too: what is open stays open. */
  function forgetBatches() {
    clearTimeout(batchDue);
    batchDue = 0;
    has = { table: pq.batchTable, result: pq.batchResult };
    last = null;
    drawOffer();
    batching = batching.then(() => batches.forgetAll()).catch((e) => ignoreFailure('the last batch', e));
    return batching;
  }
  const whatOf = (one) => (one.run ? 'The last batch' : 'The last table');
  async function bringBatch() {
    const one = last;
    if (!one) return;
    let how;
    setStatus(`${whatOf(one)} is being read…`);
    try {
      how = await pqBatchBring(async () => {
        const got = await batches.read(one.id);
        if (!got) throw new Error('this browser does not give it back');
        // It is kept already.
        has = got;
        return got;
      });
    } catch (e) {
      last = null;
      drawOffer();
      setStatus(`${whatOf(one)} could not be brought back: ${e.message}.`, 'error');
      return;
    }
    // (a table chosen while it was read stays, and says so itself)
    if (how === null) return;
    last = null;
    sayUnkept('');
    setStatus(`${RtmPqBatch.backSaid(one, asideWhen)}${how === 'other' ? ' The input or a setting of it has changed since: “Bring back the input before”, under the box, has the batch’s own.' : ''}`, 'ok');
    $('rtmPqBatchGo').focus({ preventScroll: true });
    batches.take(one.id, life).catch((e) => ignoreFailure('the last batch', e));
  }
  async function forgetBatch() {
    if (!last || !sureOf('rtmPqBatchLeave', 'Forget it', 'Forget it for good')) return;
    const one = last;
    try {
      await batches.forget(one.id);
      setStatus(`${whatOf(one)} is no longer kept in this browser.`, 'ok');
    } catch (e) { setStatus(`${whatOf(one)} could not be taken away: ${e.message}.`, 'error'); }
    // One that another tab has kept, or an earlier visit, is offered then: what is kept can always be got rid of.
    await offerBatch();
    if (!last) document.querySelector('[data-on-click="rtm:pqBatchOpen"]').focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------------
     What cannot be kept, and the page left at work
     --------------------------------------------------------------------- */
  let told = false;
  /** Whether what was just to be kept was: by its error, where not. Said once, until it goes again. */
  function keptSaid(why) {
    if (!why === !told) return;
    told = !!why;
    if (!why) { noNotice('kept'); return; }
    notice('kept', `${why.name === 'QuotaExceededError' ? 'This browser has no more room for what the page keeps'
      : 'This browser lets the page keep nothing'}: the model goes when the page is closed. Save it as a file.`,
    { tone: 'warn', shut: true, buttons: [{ word: 'Save…', action: 'rtm:saveFile' }] });
  }

  /** How much there is of it: the versions, and of the runs, those kept to compare with and the batches when each was, and how large it is. */
  const keptHere = async () => ({ versions: (await store.versions()).length, runs: await store.runs(),
    beside: (await store.beside()).map((r) => ({ at: r.at, size: RtmHistory.sizeOf(r) })), batches: await batches.kept() });

  /** What was just to be kept, kept now; settled when all of it is written. */
  function keepNow() {
    if (toKeep) putRun();
    if (batchDue) putBatch();
    return Promise.all([writing, batching]);
  }
  /** The versions there are, the one being written among them. */
  const keptVersions = async () => { await keepNow(); return store.versions(); };

  // Longer work than this is asked about before the page is left.
  const LONG_WORK = 10e3;
  let leaving = false;
  /** Loaded again at the reader's word, whatever is at work. */
  function loadAgain() {
    leaving = true;
    location.reload();
  }

  function initKept() {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      // What was typed in the last moment too: it is kept as it is compiled, a moment after the last key.
      saveState();
      keepVersion('left');
      keepNow();
    });
    window.addEventListener('beforeunload', (ev) => {
      if (leaving || busyFor() < LONG_WORK) return;
      ev.preventDefault();
    });
    store.versions().then((all) => { if (!versions) versions = all; });
    offerBatch();
  }

  registerActions({
    // From the Model tab, or from the window of the models or of what is kept, which it takes the place of.
    'rtm:versions': () => { for (const id of ['rtmGallery', 'rtmKeeps']) $(id).close(); openVersions(); },
    // Of the run on show, or of what the tab has worked out by runs of its own.
    'rtm:versionsOfRun': () => { const own = CHARTS[state.tab] && CHARTS[state.tab].asked ? CHARTS[state.tab].asked() : null; openVersions(own ? own.asked : state.ran); },
    'rtm:versionLook': (ev, b) => { chosen = b.dataset.id; render(); $('rtmVersionsLook').scrollTop = 0; },
    // Up and Down in the list, as in any.
    'rtm:versionKey': (ev, list) => {
      const rows = [...list.children];
      const to = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
      const next = to && rows[rows.indexOf(document.activeElement) + to];
      if (!next) return;
      ev.preventDefault();
      next.focus();
      next.click();
    },
    'rtm:versionHow': (ev, b) => { whole = b.dataset.how === 'whole'; render(); $('rtmVersionsLook').scrollTop = 0; },
    'rtm:versionBack': () => putBack(),
    'rtm:versionCopy': () => { copyIt(); },
    'rtm:versionsForget': () => forgetAll(),
    // On the Batch tab.
    'rtm:batchBring': () => { bringBatch(); },
    'rtm:batchForget': () => { forgetBatch(); },
  });

  // What the files after this one use of it, and those before it by ui.name.
  Object.assign(ui, {
    build, keepVersion, keepTyped, sureOf, runToKeep, forgetRuns, bringRun, ranNow, batchChanged, forgetBatches, keptSaid, keepNow, keptVersions, keptHere,
    loadAgain, initKept,
  });
}(RtmUI));
