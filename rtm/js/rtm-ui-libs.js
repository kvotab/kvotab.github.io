/* ==========================================================================
   RTM.HTML, THE PAGE: THE LIBRARIES, AND WHAT ELSE IS FETCHED LATE

   A part of the page that is not needed at every visit is fetched when it is
   first used: a script by loadPart, a module by loadModule. One that does not
   come is said in the same words everywhere (partMissing), and asked for again
   the next time it is wanted. rtm-ui-offline.js keeps them, so that they are
   there without a network.

   What the page uses that others have made, each fetched when it is needed:

     plotly   draws the charts
     jszip    reads and writes .zip files, which an Excel workbook is
     excel    writes a workbook, by way of jszip
     xlsx     reads a workbook that is opened

   The site has a copy of each, and it is asked first. Where that does not
   answer, the same file is asked for where its makers have it, by a hash
   that only that file has (integrity). need(name) answers when the library
   is there and throws, in words for a person, where nobody gives it; asked
   again, it tries again.

   plotly is asked for as the page starts and is not waited for: the model
   can be read, written and run before it is there. A tab with a chart says
   so meanwhile, and says it where it does not come, with a button that asks
   again; so does the browser's word that there is a network once more.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // rtm-ui-core.js
    Plotly, state, TABS, loadScript, setStatus, notice, noNotice,
  } = ui;

  /* ---------------------------------------------------------------------
     A part of the page that is fetched when it is first used
     --------------------------------------------------------------------- */
  /** What is said where one did not come, to go on from "… could not be run:"; `what`, what it is to a person: "PHREEQC", "what reads a workbook". */
  const partMissing = (what) => `this needs ${what}, a part of the page that ${location.protocol !== 'file:' && navigator.onLine === false
    ? 'has not been fetched yet, and there is no connection; try again when there is one.'
    : 'is fetched when it is first used, and it did not come; check the connection and try again.'}`;
  const missing = (what) => Object.assign(new Error(partMissing(what)), { missing: true });
  /** The same, or any error's words, as a sentence by itself. */
  const asSentence = (said) => `${said[0].toUpperCase()}${said.slice(1)}${/[.!?]$/.test(said) ? '' : '.'}`;

  const coming = new Map();
  /** A script of the page's that is not there yet: `there()` gives what it brings, once it has run. What two ask for at once is fetched once. */
  function loadPart(src, what, there) {
    if (there()) return Promise.resolve(there());
    if (!coming.has(src)) {
      coming.set(src, loadScript(src).then(() => there() || Promise.reject(new Error('empty')))
        .catch(() => { throw missing(what); })
        .finally(() => coming.delete(src)));
    }
    return coming.get(src);
  }

  /**
    A module of the site's and what it imports. All of its files are fetched before it is asked for as a module: a browser
    may remember for as long as the page is open that a module did not come, and never ask for it again.
  */
  async function loadModule(src, what) {
    const { href } = new URL(src, document.baseURI);
    // From the disk a page is not given a module's text, nor in most browsers the module.
    if (location.protocol !== 'file:') {
      try {
        await RtmParts.walk([{ url: href, late: true }], async (url) => {
          const res = await fetch(url);
          const text = res.ok ? await res.text() : '';
          if (!text) throw new Error(url);
          return text;
        }, document.baseURI);
      } catch (e) { throw missing(what); }
      return import(href);
    }
    try { return await import(href); } catch (e) {
      throw Object.assign(new Error(`this needs ${what}, a part of the page that this browser does not give to a page opened from the disk. `
        + 'Serve the folder — "python3 resources/tests/serve.py 8000" in it, then the address it prints — and it is there.'), { missing: true });
    }
  }

  /* ---------------------------------------------------------------------
     The libraries
     --------------------------------------------------------------------- */
  /** Each library: what it is to a person, the global it is, and where it is asked for, one place after the other. */
  const LIBS = {
    plotly: {
      said: 'what draws the charts (plotly.js)',
      found: () => window.Plotly,
      from: [
        { src: './vendors/js/plotly-2.27.0.min.js?v=20260911' },
        { src: 'https://cdn.plot.ly/plotly-2.27.0.min.js', integrity: 'sha384-Hl48Kq2HifOWdXEjMsKo6qxqvRLTYqIGbvlENBmkHAxZKIGCXv43H6W1jA671RzC' },
      ],
    },
    jszip: {
      said: 'what reads and writes .zip and Excel files (JSZip)',
      found: () => window.JSZip,
      from: [
        { src: './vendors/js/jszip-3.10.1.min.js?v=20261227' },
        { src: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', integrity: 'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG' },
      ],
    },
    excel: {
      said: 'what writes a workbook',
      found: () => window.XlsxWriter,
      // It takes jszip from the page as it is read itself.
      after: 'jszip',
      from: [{ src: './resources/js/xlsxwrite.js?v=20261223' }],
    },
    xlsx: {
      said: 'what reads a workbook (SheetJS)',
      found: () => window.XLSX,
      from: [{ src: './vendors/js/xlsx-0.20.3.full.min.js' }],
    },
  };
  // A place that has said nothing for so long is given company by the next: whichever comes first is taken.
  const SILENT = 12000;
  const asked = new Map();

  /** The library, when it is there. */
  function need(name) {
    const lib = LIBS[name];
    if (lib.found()) return Promise.resolve(lib.found());
    if (!asked.has(name)) {
      const got = lib.after ? need(lib.after).then(() => fetchLib(lib)) : fetchLib(lib);
      asked.set(name, got);
      got.catch(() => asked.delete(name));
    }
    return asked.get(name);
  }

  function fetchLib(lib) {
    return new Promise((resolve, reject) => {
      let next = 0;
      let out = 0;
      let timer = 0;
      const ask = () => {
        clearTimeout(timer);
        const place = lib.from[next++];
        if (!place) return;
        out += 1;
        timer = setTimeout(ask, SILENT);
        loadScript(place.src, place.integrity).then(() => {
          if (!lib.found()) throw new Error('not what was asked for');
          clearTimeout(timer);
          resolve(lib.found());
        }).catch(() => {
          out -= 1;
          if (next < lib.from.length) ask();
          else if (!out) { clearTimeout(timer); reject(missing(lib.said)); }
        });
      };
      ask();
    });
  }

  /** A workbook to write in, by the name it is saved under; null where there is nothing to write it with, which the status line says. */
  async function newWorkbook(name) {
    try {
      const Writer = await need('excel');
      return new Writer(name);
    } catch (e) {
      setStatus(`${asSentence(e.message)} The numbers can be saved as CSV meanwhile.`, 'error');
      return null;
    }
  }

  /** A library's own text and where it is from, to put into a page that is saved: { src, integrity, text }, text null where it cannot be read. */
  async function libText(name) {
    let linked = null;
    for (const place of LIBS[name].from) {
      const one = { src: new URL(place.src, document.baseURI).href, integrity: place.integrity || '', text: null };
      try {
        const res = await fetch(one.src, { integrity: place.integrity, credentials: 'omit' });
        const text = res.ok ? await res.text() : '';
        // Nothing in it may end the script it goes into.
        if (text && !/<\/script|<!--/i.test(text)) return { ...one, text };
      } catch (e) { /* this place does not give it: the next */ }
      // What a saved page links to instead has to be there for whoever opens it: the makers' address.
      if (place.integrity) linked = one;
    }
    return linked;
  }

  /* ---------------------------------------------------------------------
     The charts while there is nothing to draw them with
     --------------------------------------------------------------------- */
  let charts = 'waiting';   // 'waiting', 'late' once it has taken a moment, 'none' where it did not come
  const SAID = {
    late: 'The charts are on their way: what draws them is still being fetched.',
    none: 'There are no charts: what draws them could not be fetched. The model can be written, run and saved as numbers meanwhile.',
    // The same without a connection, where asking again at once is of no use.
    gone: 'There are no charts: what draws them has not been fetched yet, and there is no connection. It is asked for again when there is one. '
      + 'The model can be written, run and saved as numbers meanwhile.',
  };

  /** The notice over a tab with a chart, there while nothing can be drawn. */
  function chartsNote() {
    const tab = TABS[state.tab];
    if (Plotly.there || charts === 'waiting' || !tab || !tab.show || tab.plots === false) { noNotice('charts'); return; }
    notice('charts', SAID[charts === 'none' && navigator.onLine === false ? 'gone' : charts],
      { tone: 'warn', buttons: charts === 'none' ? [{ word: 'Try again', action: 'rtm:libAgain' }] : [] });
  }

  /** plotly asked for; and what stands on the tab drawn when it comes. */
  function wantCharts() {
    if (Plotly.there) return;
    charts = 'waiting';
    chartsNote();
    const late = setTimeout(() => { if (charts === 'waiting') { charts = 'late'; chartsNote(); } }, 1200);
    need('plotly').then((lib) => {
      clearTimeout(late);
      if (!Plotly.there) Plotly.came(lib);
      chartsNote();
      ui.chartsCame();
    }, () => {
      clearTimeout(late);
      charts = 'none';
      chartsNote();
    });
  }

  window.addEventListener('online', () => { if (charts === 'none') wantCharts(); });

  registerActions({ 'rtm:libAgain': () => wantCharts() });

  // What the files after this one use of it.
  Object.assign(ui, {
    partMissing, asSentence, loadPart, loadModule, need, newWorkbook, libText, wantCharts, chartsNote,
  });
}(RtmUI));
