/* ==========================================================================
   RTM.HTML, THE PAGE: ALL OF THE WORK AS ONE FILE

   Save everything…: the text and the settings, the runs, the earlier
   versions, the reader's own models, the last batch and the databases, as
   one file that is the reader's to keep, to take to another computer, or to
   hand on. Open… takes it back, and so does a drop on the page. What the file
   is, and what may be taken out of one, is rtm-work.js's to say; here are the
   window, the same for both ways, and what the page has to do.

   Nothing that is here goes for what a file brings. The one thing that has a
   single place is the text in the page, with its settings: the text there is
   put aside as when any other is opened, and a line over the page offers the
   two back. For these the page is loaded again, on what it then finds in the
   browser as if it had left it there itself: there is one way to start it,
   and it is tried at every visit.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    $, listOf, howMany, redraw, state, lifeBefore, stampOf, saveState, stateNow, keysNow, keysBack, startWith, request, fileName, setStatus, notice, busyFor,
    // rtm-ui-libs.js
    need,
    // rtm-ui-pq.js
    pq, pqNow, pqBringKept,
    // rtm-ui-export.js
    saveBlob,
    // rtm-ui-panel.js
    openWindow,
    // rtm-ui-text.js
    asideWhen, asideTitle, putAside, asideAgain, ASIDE_MAX,
    // rtm-ui-gallery.js
    galleryOpen, gallerySay, myModels, refreshMine,
    // rtm-ui-kept.js
    build, keepVersion, runToKeep, keepNow, keptVersions, loadAgain,
    // rtm-ui-beside.js
    ownRuns, bringKept,
    // rtm-ui-keeps.js
    askToKeep,
  } = ui;

  const store = RtmHistory.openStore();
  const library = RtmLibrary.openStore();
  const databases = RtmDatabases.openStore();
  const batches = RtmPqBatch.openStore();
  const { sizeSaid } = RtmFiles;

  const WHAT = {
    now: 'The text in the page, the settings, and what you typed on the PHREEQC and Batch tabs and over a report',
    run: 'The run on show',
    kept: 'The runs that you keep to compare with',
    versions: 'Earlier versions of your texts',
    models: 'Your models',
    batch: 'The table of waters on the Batch tab, and what came out of it',
    databases: 'Your databases for PHREEQC',
  };
  /** How many of a part there are, in words; '' of what there is one of. */
  const COUNTED = { kept: 'run', versions: 'text', models: 'model', databases: 'database' };
  const manyOf = (part, n) => (COUNTED[part] ? howMany(n, COUNTED[part]) : '');

  const say = (text, tone = '') => {
    $('rtmWorkSaid').textContent = text;
    $('rtmWorkSaid').className = `rtm-win-said${tone ? ` ${tone}` : ''}`;
  };
  const looking = () => $('rtmWork').open;
  const sum = (list, of) => list.reduce((all, x) => all + of(x), 0);
  const newName = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

  /* ---------------------------------------------------------------------
     The window: a line for each part, ticked or not
     --------------------------------------------------------------------- */
  let shown = null;           // what it is open on: { go, parts: [{ part, many, size, note, off }], ... }
  let wanted = new Set();     // the parts that the reader has ticked
  let atWork = false;

  function rowOf({ part, many, size, note = '', off = false }) {
    const row = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    const label = document.createElement('label');
    label.className = 'rtm-check';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.dataset.part = part;
    box.dataset.onChange = 'rtm:workTick';
    const words = document.createElement('span');
    words.textContent = WHAT[part];
    if (note) {
      const small = document.createElement('small');
      small.textContent = note;
      words.append(small);
    }
    label.append(box, words);
    th.append(label);
    const td = document.createElement('td');
    td.textContent = off ? '' : [manyOf(part, many), sizeSaid(size)].filter(Boolean).join(', ');
    row.append(th, td);
    return row;
  }
  const boxes = () => [...$('rtmWorkParts').querySelectorAll('input')];
  // The run on show is drawn with the text it is of, and the table belongs to what is typed on its tab: neither goes without those.
  const WITH_NOW = ['run', 'batch'];
  const canGo = (part) => !shown.parts.find((p) => p.part === part).off && (!WITH_NOW.includes(part) || wanted.has('now'));
  /** The parts that are ticked, and can be had. */
  const ticked = () => boxes().filter((b) => b.checked).map((b) => b.dataset.part);
  /** The boxes as they are to be: one that cannot be had is not ticked either, and is so again once it can. */
  function drawTicks() {
    for (const b of boxes()) {
      const can = canGo(b.dataset.part);
      b.disabled = atWork || !can;
      b.checked = can && wanted.has(b.dataset.part);
    }
    $('rtmWorkGo').disabled = atWork || !ticked().length;
  }

  function show(it, only = null) {
    shown = it;
    $('rtmWorkTitle').textContent = it.title;
    $('rtmWorkLead').textContent = it.lead;
    redraw($('rtmWorkGo'), [it.word]);
    redraw($('rtmWorkParts'), it.parts.map(rowOf));
    wanted = new Set(it.parts.map((p) => p.part).filter((part) => !only || only === part));
    drawTicks();
    openWindow('rtmWork');
  }

  /** What the window is for, done: it may take a while, and says in the foot how far it has come; and why, where it cannot. */
  async function go() {
    if (atWork || !shown) return;
    const asked = ticked();
    atWork = true;
    drawTicks();
    try { await shown.go(asked); } catch (e) {
      ignoreFailure('a file of work', e);
      say(e.name === 'QuotaExceededError' ? 'The browser has no room for all of it. What was put here before it was full is here, and the rest is still in the file.' : `That could not be done: ${e.message}.`, 'error');
    } finally {
      atWork = false;
      drawTicks();
    }
  }

  /* ---------------------------------------------------------------------
     Into a file
     --------------------------------------------------------------------- */
  /**
   * What there is to save, a part each: { part, many, size, note, off, take }, `take` giving it as RtmWork.pack has it. Of
   * what the page has in hand, that; of the rest, what this browser keeps.
   */
  async function partsHere() {
    await bringKept();
    const out = [];
    const put = (part, many, size, take, more = {}) => out.push({ part, many, size, take, ...more });
    const settings = () => ({ page: stateNow(), opened: state.opened, phreeqc: pqNow(), formulas: state.formulas ? 'on' : 'off' });
    put('now', 1, state.text.length + JSON.stringify(settings()).length, () => ({ text: state.text, file: state.modelName || '', settings: settings() }));

    const run = runToKeep();
    if (run) {
      const size = RtmHistory.sizeOf(run);
      const note = run.text !== state.text ? 'Not in the file: it is of the text as it was before you changed it. “Keep this run”, under “Run”, puts it among those that you keep, and they go along.'
        : size > RtmHistory.RUN_ROOM ? `Not in the file: it takes ${sizeSaid(size)}, and a browser keeps ${sizeSaid(RtmHistory.RUN_ROOM)} of a run at most. “HDF5”, under “Export” on “Against time”, has all of it.` : '';
      put('run', 1, size, () => run, { note, off: !!note });
    }
    const all = ownRuns().map(({ key: id, at, name, file, text, solver, ms, r: result }) => ({ id, at, name, file, text, solver, ms, result }));
    const kept = all.filter((k) => RtmHistory.sizeOf(k) <= RtmHistory.BESIDE_ROOM);
    if (all.length) {
      put('kept', kept.length, sum(kept, RtmHistory.sizeOf), () => kept, { off: !kept.length,
        note: kept.length < all.length ? `Without ${howMany(all.length - kept.length, 'run')} of more than ${sizeSaid(RtmHistory.BESIDE_ROOM)}, the most that a browser keeps of one.` : '' });
    }
    const versions = await keptVersions();
    const texts = [...versions, ...state.aside];
    if (texts.length) put('versions', texts.length, sum(texts, (v) => v.text.length), () => ({ versions, aside: state.aside }));
    const models = await myModels();
    if (models.length) put('models', models.length, sum(models, (m) => m.text.length + (m.picture || '').length), () => models);

    const { batchTable: table, batchResult: result } = pq;
    if (table || result) {
      const size = RtmPqBatch.sizeOf(table, result);
      const off = size > RtmPqBatch.ROOM;
      put('batch', 1, size, () => ({ at: (result && result.at) || Date.now(), packed: RtmPqBatch.pack(table, result) }), { off, note: off ? `Not in the file: it takes ${sizeSaid(size)}, and a browser keeps ${sizeSaid(RtmPqBatch.ROOM)} at most. “Export”, on the Batch tab, has every row.` : '' });
    } else {
      const last = await batches.last(lifeBefore);
      if (last) {
        put('batch', 1, last.size, async () => {
          const got = await batches.read(last.id);
          if (!got) throw new Error('this browser does not give back the last table of waters: leave that out');
          return { at: last.at, packed: RtmPqBatch.pack(got.table, got.result) };
        });
      }
    }
    // Those this browser keeps, and the one in use where it was opened for this visit.
    const mine = await databases.list();
    const own = pq.opened.get(pq.db);
    const bases = [...mine.map(({ name, date, size }) => ({ name, date, size })), ...(own && own.bytes && !mine.some((d) => d.name === pq.db) ? [{ name: pq.db, date: own.date, size: own.size }] : [])];
    if (bases.length) {
      put('databases', bases.length, sum(bases, (d) => d.size), async () => {
        const taken = [];
        for (const { name, date } of bases) {
          const open = pq.opened.get(name);
          // eslint-disable-next-line no-await-in-loop
          const bytes = (open && open.bytes) || await databases.bytes(name);
          if (!bytes) throw new Error(`this browser does not give back ${name}: leave the databases out, or forget it first`);
          taken.push({ name, date, bytes });
        }
        return taken;
      }, { note: listOf(bases.map((d) => d.name)) });
    }
    return out;
  }

  const LEAD = 'One file with what is ticked here. “Open…”, on the Model tab, takes it back: in this browser, in another, or on another computer. If it is for somebody else, untick what is not for them.';
  async function openSave(only) {
    for (const id of ['rtmKeeps', 'rtmKeptRuns', 'rtmGallery']) $(id).close();
    const parts = await partsHere();
    say('');
    show({ title: 'Save everything as a file', lead: LEAD, word: 'Save…', parts, go: (asked) => save(parts, asked) }, only);
  }

  async function save(parts, asked) {
    say('Putting it together…');
    const JSZip = await need('jszip');
    const work = { at: Date.now(), build: build(), title: asideTitle(state.text) };
    for (const { part, take } of parts) {
      if (!asked.includes(part)) continue;
      // eslint-disable-next-line no-await-in-loop
      const got = await take();
      if (part === 'versions') Object.assign(work, got); else work[part] = got;
    }
    const zip = new JSZip();
    for (const { path, data, date } of RtmWork.pack(work)) {
      // Rows of numbers get little smaller for being pressed harder, and take their time over it.
      zip.file(path, data, { date: new Date(date), compression: 'DEFLATE', compressionOptions: { level: typeof data === 'string' ? 6 : 1 } });
    }
    const blob = await zip.generateAsync({ type: 'blob', comment: RtmWork.SAYS, mimeType: RtmWork.TYPE },
      ({ percent }) => { if (looking()) say(`Putting it together: ${Math.round(percent)} %`); });
    const saved = await saveBlob(blob, `${fileName([RtmWork.dayOf(work.at)])}${RtmWork.EXT}`);
    say(saved ? `${saved.asked ? `Saved as ${saved.name}` : `${saved.name} is on its way to your downloads`}, ${sizeSaid(blob.size)}.` : 'Nothing was saved.');
  }

  /* ---------------------------------------------------------------------
     Out of one
     --------------------------------------------------------------------- */
  // The most a file is, and what it holds: more than the page can have made.
  const FILE_MOST = 600e6;
  const ONE_MOST = 250e6;

  /** One file of the .zip, its bytes: refused where it is more than it may be, or not what was put there. */
  function readOne(zip, path, most) {
    const entry = zip.file(path);
    if (!entry) return Promise.resolve(null);
    return new Promise((resolve, reject) => {
      const parts = [];
      let size = 0;
      const stream = entry.internalStream('uint8array');
      stream.on('data', (part) => {
        size += part.length;
        if (size > most) { stream.pause(); reject(new Error('it is larger than anything the page saves')); return; }
        parts.push(part);
      }).on('error', () => reject(new Error('it is damaged'))).on('end', () => {
        const bytes = new Uint8Array(size);
        let at = 0;
        for (const part of parts) { bytes.set(part, at); at += part.length; }
        // eslint-disable-next-line no-underscore-dangle
        const { crc32 } = entry._data;
        if (Number.isInteger(crc32) && RtmWork.crcOf(bytes) !== crc32 >>> 0) reject(new Error('it is damaged'));
        else resolve(bytes);
      }).resume();
    });
  }

  /** What is said of a file that cannot be opened, where the reader is looking. */
  function refused(why) { if (galleryOpen()) gallerySay(why); else setStatus(why, 'error'); }

  async function openWork(file) {
    if (atWork) return;
    if (file.size > FILE_MOST) { refused(RtmFiles.tooLarge(file.name, file.size, FILE_MOST, 'a file of work')); return; }
    let zip;
    let head;
    try {
      const JSZip = await need('jszip');
      try { zip = await JSZip.loadAsync(file); } catch (e) { throw new Error('it is damaged, or is something else by that name'); }
      const bytes = await readOne(zip, RtmWork.HEAD, 50e6);
      if (!bytes) throw new Error('it is no file of work from this page');
      head = RtmWork.readHead(new TextDecoder().decode(bytes));
      if (!RtmWork.PARTS.some((part) => RtmWork.things(head, part).length)) throw new Error('there is nothing in it');
    } catch (e) { refused(`${file.name} could not be opened: ${e.message}.`); return; }
    await bringKept();
    for (const id of ['rtmGallery', 'rtmKeeps', 'rtmKeptRuns']) $(id).close();
    const { left } = RtmWork.runsToAdd(ownRuns().map((k) => ({ id: k.key })), head.kept, RtmHistory.BESIDE);
    const notes = {
      now: `They take the place of those in the page. Your text is put aside, and you can have both back.${busyFor() || state.running || pq.busy ? ' What is at work now is ended.' : ''}`,
      run: 'Drawn with its text, as it was.',
      kept: left.length ? `There is room for ${left.length === head.kept.length ? 'none' : head.kept.length - left.length} of them beside those that you have here, ${RtmHistory.BESIDE} being the most. “Kept runs…” is where you make room first.` : '',
      databases: listOf(head.databases.map((d) => d.name)),
    };
    const parts = RtmWork.PARTS.filter((part) => RtmWork.things(head, part).length).map((part) => ({ part, many: RtmWork.things(head, part).length, size: RtmWork.sizeOf(head, part), note: notes[part],
      off: part === 'kept' && left.length === head.kept.length }));
    say('');
    show({ title: 'Open a file of work', word: 'Put it in the page', parts, go: (asked) => take(file.name, zip, head, asked),
      lead: `${file.name}, saved ${asideWhen(head.at)}${head.title ? `: “${head.title}”` : ''}. Tick what you want of it. What you have here stays, and this is put beside it.` });
  }

  /** The text of a run made a model again, and the run with it; it fails where this page reads the text as another model than the run was of. */
  async function runAgain({ result, shape, ...run }) {
    let model;
    try { ({ model } = await request({ type: 'compile', text: run.text })); } catch (e) { throw new Error('this version of the page cannot read its text'); }
    if (!RtmWork.sameShape(model, shape)) throw new Error('this version of the page reads its text as another model');
    // (By a name of its own to the worker, which has none of it yet.)
    return { ...run, build: build(), result: { ...result, type: 'result', runKey: `file-${newName()}`, model } };
  }

  async function take(name, zip, head, asked) {
    const paths = RtmWork.files(head, asked);
    const got = new Map();
    for (const path of paths) {
      say(`Reading it: ${Math.round((100 * got.size) / paths.length)} %`);
      // eslint-disable-next-line no-await-in-loop
      got.set(path, await readOne(zip, path, ONE_MOST).catch((e) => e));
      // (Shut meanwhile: nothing has been put anywhere yet.)
      if (!looking()) return;
    }
    const it = RtmWork.unpack(head, got, asked);
    if (asked.includes('now') && !it.now) throw new Error(`the text in the page cannot be read: ${it.lost.find((x) => x.what === 'now').why}`);
    const again = async (what, run) => {
      try { return await runAgain(run); } catch (e) {
        it.lost.push({ what, why: e.message });
        it.spare.push({ at: run.at, text: run.text });
        return null;
      }
    };
    const { add: fits } = RtmWork.runsToAdd(ownRuns().map((k) => ({ id: k.key })), it.kept, RtmHistory.BESIDE);
    const kept = [];
    // eslint-disable-next-line no-await-in-loop
    for (const run of fits) kept.push(await again('kept', run));
    const run = it.run && await again('run', it.run);
    if (!looking()) return;

    say('Putting it in the page…');
    const { said, before: was } = await put({ ...it, run, kept: kept.filter(Boolean) });
    const words = `Out of ${name}: ${said.length ? listOf(said) : 'nothing that was not here already'}.${lostSaid(it)}`;
    $('rtmWork').close();
    if (!it.now) {
      notice('work', words, { shut: true, tone: it.lost.length ? 'warn' : '' });
      askToKeep();
    } else startAgain({ said: words, name, lost: it.lost.length > 0, before: was });
  }

  const LOST = { run: 'the run on show', kept: 'a run that was kept', batch: 'the table of waters', models: 'a model', versions: 'an earlier version', aside: 'an earlier text', databases: 'a database' };
  /** What of a file could not be had, and why. */
  function lostSaid({ lost, spare }) {
    if (!lost.length) return '';
    return ` Not to be had: ${listOf([...new Set(lost.map(({ what, why }) => `${LOST[what]} (${why})`))])}.${
      spare.length ? ` ${spare.length === 1 ? 'The text of that run is' : 'The texts of those runs are'} among the earlier versions.` : ''}`;
  }

  /**
   * All of it put where it belongs, in this order so that what names another thing finds it there: `said`, what there was
   * that is new here, in words, and `before`, the text and the settings that stood in the page, where the file's take their place.
   */
  async function put(it) {
    const { now } = it;
    // The last run and the batch are kept by this name, as those of a life of the page: the one that this tab then goes on from.
    const of = `work-${newName()}`;
    if (now) putAside(now.text);
    await keepNow();

    const { add: models, ids } = RtmWork.modelsToAdd(await library.all(), it.models, newName);
    if (models.length) await library.put(models);
    const bases = RtmWork.databasesToAdd(await databases.list(), it.databases);
    // eslint-disable-next-line no-await-in-loop
    for (const d of bases.add) await databases.keep(d);
    // What a text was opened as may be one of the models: which of those here that is.
    const openedHere = (o) => o && { ...o, mine: (o.mine && ids.get(o.mine)) || null };

    const here = new Set((await store.versions()).map((v) => v.id));
    // (The text of a run that could not be had is of today: one of days ago has a place only where no other is of its hour.)
    const spare = it.spare.map(({ text }) => ({ at: Date.now(), text, id: '', title: '', why: 'run', change: '' }));
    const versions = await store.bring([...it.versions, ...spare].map((v) => ({ ...v, id: v.id && !here.has(v.id) ? v.id : newName(), title: v.title || asideTitle(v.text) })), Date.now());
    const aside = RtmWork.asideToAdd(state.aside, it.aside.filter((x) => !now || x.text !== now.text), ASIDE_MAX);
    if (aside.length) asideAgain(aside.map((x) => ({ ...x, title: x.title || asideTitle(x.text), opened: openedHere(x.opened) })));
    let kept = 0;
    const called = ownRuns().map((k) => k.label);
    for (const k of it.kept) {
      const name = k.name && RtmBeside.named(k.name, called);
      called.push(name);
      // eslint-disable-next-line no-await-in-loop
      if (await store.putBeside({ ...k, name })) kept += 1;
    }
    const run = !!it.run && await store.keepRun({ ...it.run, id: of });
    const batch = !!it.batch && !!await batches.keep(of, { at: it.batch.at, ...RtmPqBatch.unpack(it.batch.packed) });

    let was = null;
    if (now) {
      saveState();
      was = keysNow(Object.values(RtmWork.KEYS));
      startOn(now, { of, openedHere, called: bases.names });
    } else await Promise.all([refreshMine(), pqBringKept(), bringKept()]);
    const said = [now && 'the text and the settings', run && 'the run', kept && howMany(kept, 'kept run'), versions.length + aside.length && howMany(versions.length + aside.length, 'earlier text'),
      models.length && howMany(models.length, 'model'), batch && 'the table of waters (the Batch tab offers it)',
      bases.add.length && `the database${bases.add.length > 1 ? 's' : ''} ${listOf(bases.add.map((d) => d.name))}`].filter(Boolean);
    return { said, before: was };
  }

  /* ---------------------------------------------------------------------
     The page loaded again, on the file's text and settings
     --------------------------------------------------------------------- */
  const { page: PAGE, opened: OPENED, phreeqc: PHREEQC, formulas: FORMULAS } = RtmWork.KEYS;

  /** `called`: by which name each of the file's databases is here. */
  function startOn({ text, file, settings }, { of, openedHere, called }) {
    const own = stateNow();
    // (The built-in model of the day it was saved is a text like any other: it is what was in the page.)
    const page = { ...settings.page, text, modelName: file || null, modelStamp: stampOf(RTM_DEFAULT_MODEL), textEdited: text !== RTM_DEFAULT_MODEL };
    for (const key of RtmWork.OF_HERE) if (key in own) page[key] = own[key];
    const { phreeqc, formulas, opened } = settings;
    startWith(of, [[PAGE, page], [OPENED, openedHere(opened) || { text, kind: 'loaded', at: Date.now() }]], [
      ...(phreeqc ? [[PHREEQC, JSON.stringify({ ...phreeqc, db: called.get(phreeqc.db) || phreeqc.db })]] : []),
      ...(formulas ? [[FORMULAS, formulas]] : []),
    ]);
  }

  // What the page has to say once it has been loaded again, and what was there before.
  const NOTE = 'kvot-rtm-work-v1';
  function startAgain(note) {
    for (const what of [note, { ...note, before: null }]) {
      try { sessionStorage.setItem(NOTE, JSON.stringify(what)); break; } catch (e) { /* no room for what was there before: its text is among the earlier ones all the same */ }
    }
    loadAgain();
  }

  let before = null;          // what was there before the file that this page was loaded on: { name, keys }
  /** As the page starts: loaded on a file's work, it says what came of that, and offers what was there before. */
  function initWork() {
    let note = null;
    try {
      note = JSON.parse(sessionStorage.getItem(NOTE));
      sessionStorage.removeItem(NOTE);
    } catch (e) { /* a browser that keeps nothing has brought none */ }
    if (!note || typeof note.said !== 'string') return;
    if (note.before) before = { name: note.name, keys: note.before };
    notice('work', note.said, { shut: true, tone: note.lost ? 'warn' : '', buttons: before ? [{ word: 'Put the text and settings back that were here', action: 'rtm:workBack' }] : [] });
    if (!note.back) askToKeep();
  }
  async function putBack() {
    if (!before) return;
    const { name, keys } = before;
    before = null;
    keepVersion('open');
    await keepNow();
    keysBack(keys);
    startAgain({ said: `The text and the settings are those that were here before ${name} was opened. What else came out of it is still here.`, back: true });
  }

  registerActions({
    'rtm:work': (ev, b) => { openSave(b.dataset.part || null); },
    'rtm:workTick': (ev, b) => { if (b.checked) wanted.add(b.dataset.part); else wanted.delete(b.dataset.part); drawTicks(); },
    'rtm:workGo': () => { go(); },
    'rtm:workBack': () => { putBack(); },
    // From the window of what is kept, which makes way.
    'rtm:workOpen': () => { $('rtmKeeps').close(); $('rtmFile').click(); },
  });

  // What the file after this one uses of it, and those before it by ui.name.
  Object.assign(ui, {
    openWork, initWork,
  });
}(RtmUI));
