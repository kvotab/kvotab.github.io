/* ==========================================================================
   ZOTERIFY.HTML, THE PAGE: THE ANALYSIS

   Reads the document and the library, finds the citations and matches each
   work once. What it leaves is state.run:

     options, library, matcher, byUri   what it was made with
     paras, shown, labels               the document's paragraphs: as read,
                                        as they are shown, "¶ 12"
     parsed                             what the parser found
     works      key -> { key, label, ref, at, result }: the first of its
                places, all of them, and what the matcher made of it
     aside      key -> { key, label, why, at }: what was not read as a citation
     uncited, notBold, kept, inventory  of the reference list, the names, the
                                        fields already there
     offer      decisions kept from before that are in use or can be

   The document is read from its original bytes here and again when saving,
   with the same options, so the offsets the parser found are offsets into
   exactly the text the writer edits; save() checks that.

   The decisions are the document's: they stay through an analysis with
   other settings or a library read again, are kept under the document's
   name, and are looked for when a document is analysed the first time. One
   that says what is a citation is for the parser, and the text is read
   again with it (readAgainWith); the rest is of the review alone.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // zoterify-ui-core.js
    $, LEVEL_NAMES, state, saveSettings, readControls, recodeOptions, setStatus, setProgress, tick, inTurn, plural, counts,
    // zoterify-ui-review.js
    renderAll,
    // zoterify-ui-views.js
    noteOpened,
    // zoterify-ui-files.js
    renderKept,
  } = ui;

  /** "¶ 12", "footnote", "endnote" for every paragraph. */
  function locationLabels(models) {
    let body = 0;
    return models.map((m) => (m.story === 'body' ? `¶ ${++body}` : m.story));
  }

  /* ---------------------------------------------------------------------
     The text read, and each work matched
     --------------------------------------------------------------------- */
  function* reading(run) {
    const { book } = state;
    const parsed = ZFParse.parseDocument(run.paras, { names: run.names, aside: new Set(book.keysRead('aside')), cited: new Set(book.keysRead('cited')) });
    const works = new Map();
    parsed.refs.forEach((ref, i) => {
      const w = works.get(ref.key);
      if (w) w.at.push(i); else works.set(ref.key, { key: ref.key, label: ref.label, ref, at: [i], result: null });
    });
    yield { done: 0, of: works.size };
    let n = 0;
    for (const w of works.values()) {
      // Read again, most works are what they were: as cited, and with the entry they had.
      const as = [w.key, ...(w.ref.entries || [w.ref.entry]).map((e) => (e ? e.text : ''))].join('\n');
      if (!run.matched.has(as)) run.matched.set(as, run.matcher.match(w.ref));
      w.result = run.matched.get(as);
      if (++n % 25 === 0) yield { done: n, of: works.size };
    }
    const aside = new Map();
    for (const a of parsed.aside) {
      const key = ZFParse.refKey(a.ref);
      if (!aside.has(key)) aside.set(key, { key, label: ZFParse.refLabel(a.ref), why: a.why, at: [] });
      aside.get(key).at.push(a);
    }
    // How many places cite each abbreviated name without its being in bold.
    const notBold = new Map();
    for (const r of parsed.refs) if (r.at && r.bold === false) notBold.set(r.key, (notBold.get(r.key) || 0) + 1);
    // The Zotero citations left as they are: not read again, but cited.
    const alsoCited = run.kept.flatMap((e) => e.items.map((it) => [it.surname, it.year])).filter(([s]) => s);
    Object.assign(run, { parsed, works, aside, notBold, uncited: ZFParse.uncitedEntries(parsed, alsoCited) });
  }

  /** The text read again after a decision about what is a citation. */
  function readAgainWith() {
    noteOpened();
    for (const step of reading(state.run)) void step;
  }

  /* ---------------------------------------------------------------------
     Decisions kept
     --------------------------------------------------------------------- */
  let bookOf = null;             // the document state.book is about: { name, example }
  const thisVisit = new Map();   // name -> { name, when, entries }: also what the browser does not keep

  /** The decisions as they are now, kept for the document's next analysis. */
  function keepDecisions() {
    if (!bookOf) return;
    const { name, example } = bookOf;
    const entries = state.book.entries();
    thisVisit.set(name, { name, when: Date.now(), entries });
    if (state.settings.keep && !example) ZFKeep.keep(name, entries).then(renderKept);
  }

  async function keptDocuments() {
    const stored = state.settings.keep ? await ZFKeep.documents() : [];
    return [...thisVisit.values(), ...stored.filter((d) => !thisVisit.has(d.name))].filter((d) => d.entries.length);
  }

  /** The decisions for the document just read: those there are, when they
      are its own; else those kept for it, or another's to offer. */
  async function findDecisions(run) {
    if (bookOf) return;
    const results = new Map([...run.works.values()].map((w) => [w.key, w.result]));
    const found = ZFChoices.forDocument(await keptDocuments(), state.doc.name, results, run.aside, run.byUri);
    state.book = ZFChoices.createBook(found && found.same ? found.entries : []);
    bookOf = { name: state.doc.name, example: state.doc.example };
    run.offer = found;
    if (state.book.keysRead('aside').length || state.book.keysRead('cited').length) for (const step of reading(run)) void step;
  }

  function takeOffer() {
    const { offer } = state.run;
    state.run.offer = null;
    const n = state.book.take(offer.entries, plural(offer.entries.length, 'decision'));
    if (n && state.book.last().ofText) readAgainWith();
    keepDecisions();
    renderAll();
    setStatus(`${plural(n, 'decision')} taken over from ${offer.doc.name}. Undo takes ${n === 1 ? 'it' : 'them'} back.`, 'ok');
  }

  function startAfresh() {
    const n = state.book.clear(plural(state.book.size, 'decision'));
    state.run.offer = null;
    if (n && state.book.last().ofText) readAgainWith();
    keepDecisions();
    renderAll();
    setStatus(`Started without the ${plural(n, 'decision')} from before. Undo brings ${n === 1 ? 'it' : 'them'} back.`, 'ok');
  }

  /* ---------------------------------------------------------------------
     Analyse
     --------------------------------------------------------------------- */
  /** `again`: after a file was read again, in place of the analysis it put away. */
  const analyse = (again = false) => inTurn(async () => {
    if (!state.doc || !state.db || !state.db.sqldb) return;
    readControls();
    saveSettings();
    const t0 = performance.now();
    const first = !state.run && !again;
    try {
      const scope = $('zfScope');
      const options = {
        recode: recodeOptions(),
        level: LEVEL_NAMES[state.settings.level],
        yearTolerance: state.settings.yearTolerance,
        scope: ZFZotero.scopeFromValue(scope.value),
      };
      setStatus('Reading the document…');
      setProgress(0.02);
      await tick();
      const pkg = await ZFDocx.open(state.doc.bytes, JSZip);
      const analysed = ZFDocx.analyse(pkg, { recode: options.recode });
      const inventory = ZFDocx.inventory(pkg, analysed);

      setStatus('Reading the library…');
      setProgress(0.1);
      await tick();
      // All libraries is what opening the database read.
      const library = scope.value ? ZFZotero.readItems(state.db.sqldb, state.db.info, options.scope) : state.db.items;
      const run = {
        options, library, inventory,
        matcher: ZFMatch.createMatcher(library, { level: options.level, yearTolerance: options.yearTolerance, all: true, byTitle: true }),
        matched: new Map(),
        byUri: new Map(library.map((it) => [it.uri, it])),
        names: ZFParse.readNameList(state.settings.names).names,
        paras: analysed.paras,
        shown: analysed.models.map((m) => m.shown),
        labels: locationLabels(analysed.models),
        kept: options.recode.zotero ? [] : inventory.existingZotero,
        // What it was matched against, for the views and the summary: the
        // controls may change before a save, and another database fail to open.
        dbName: state.db.name, scopeLabel: scope.selectedOptions[0] ? scope.selectedOptions[0].textContent : 'all libraries',
        multiLibrary: new Set(library.map((it) => it.libraryId)).size > 1,
        libraryNames: new Map(state.db.info.libraries.map((l) => [l.libraryID, l.name])),
        offer: null,
      };
      if (bookOf && bookOf.name !== state.doc.name) { state.book = ZFChoices.createBook(); bookOf = null; }
      for (const { done, of } of reading(run)) {
        setStatus(`Matching ${plural(of, 'reference')} against ${plural(library.length, 'item')}…`);
        setProgress(0.2 + 0.8 * (of ? done / of : 1));
        await tick();
      }
      ZFMatch.prepareSearch(library);
      await findDecisions(run);
      noteOpened();
      state.run = run;
      state.report = null;
      state.changed = '';
      state.group = first ? '' : state.group;
      run.ms = performance.now() - t0;
      const c = counts();
      const left = c.review + c.missing;
      const took = `(${(run.ms / 1000).toFixed(1)} s)`;
      if (!run.works.size) setStatus(`No plain-text citation was found in the document ${took}.`, 'warn');
      else {
        setStatus(`${plural(run.works.size, 'reference')} in ${plural(run.parsed.groups.length, 'citation')}: ${c.resolved} resolved, ${c.review} to decide, ${c.missing} not found`
          + `${c.left ? `, ${c.left} left as text` : ''} ${took}. ${left ? 'Work through “To review”, then save.' : 'Save the document.'}`, left ? 'warn' : 'ok');
      }
      ui.showTab(first || state.tab === 'help' ? 'review' : state.tab);
    } catch (e) {
      state.run = null;
      setStatus(`The analysis failed: ${e.message}`, 'error');
      reportFailure('zoterify.analyse', e);
    } finally {
      setProgress(null);
      renderAll();
    }
  });

  registerActions({
    'zf:analyse': () => analyse(),
    'zf:takeOffer': () => takeOffer(),
    'zf:refuseOffer': () => { state.run.offer = null; renderAll(); },
    'zf:startAfresh': () => startAfresh(),
  });

  // What the files after this one use of it, and those before it.
  Object.assign(ui, {
    analyse, keepDecisions, readAgainWith,
  });
}(ZFUi));
