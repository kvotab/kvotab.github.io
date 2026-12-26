/* ==========================================================================
   OPENING A FILE FROM THE LANDING PAGE  (index.html)

   A file dropped on the page, or chosen with "Open a file…", brings up the
   projects that take such a file, the likeliest first. The one chosen opens in
   a tab of its own and is given the file as if it had been dropped there: this
   page waits until the project's page answers a drag, as it answers a real
   one, and lets go of the file on it. So nothing is sent or stored, and a
   project needs nothing of its own for this but the drop it already takes.

   What a project takes, and where on its page, is known here from how its page
   is made. resources/tests/site/test-chrome-landing-files.py hands a file to
   every project below and looks for it there: run it after a change to how a
   project takes files, and after one here.
   ========================================================================== */

(() => {
  'use strict';

  // ── Which project takes which file ─────────────────────────────────────────
  /*
    By a file's type, the projects that open it and what each opens it as, the
    likeliest first: the one Enter chooses. Only what a person might mean is
    here, not everything that a page would put up with.
  */
  const TAKERS = [
    ['h5 hdf5 he5', {
      'rb.html': 'to look through, plot and export',
      'smui.html': 'as a data table',
      'SimpleFunctions.html': 'as results to compare with',
    }],
    ['hdf', { 'rb.html': 'to look through, plot and export', 'smui.html': 'as a data table' }],
    ['nxs h5ad h5mu loom keras cdf npy npz', { 'rb.html': 'to look through, plot and export' }],
    ['nc nc4', { 'rb.html': 'to look through, plot and export', 'smui.html': 'as a data table' }],
    ['mat', {
      'rb.html': 'to look through, plot and export',
      'pylab.html': 'loaded into its workspace',
      'smui.html': 'as a data table',
      'SimpleFunctions.html': 'as results to compare with',
    }],
    ['fig', { 'rb.html': 'as a figure, with its data' }],
    ['xml', { 'rb.html': 'to look through and export' }],
    ['json', {
      'rb.html': 'to look through and export',
      'smui.html': 'as a data table',
      'kompartment.html': 'as a model',
    }],
    ['eco', { 'kompartment.html': 'as an Ecolego project' }],
    ['eas', {
      'kompartment.html': 'as an Ecolego project',
      'rb.html': 'to look through, plot and export',
    }],
    ['csv tsv', {
      'smui.html': 'as a data table',
      'rb.html': 'to look through, plot and export',
      'distributions.html': 'as values to fit a distribution to',
      'proj.html': 'as a list of points',
      'erosion_corrosion.html': 'as hydrogeological data',
      'SimpleFunctions.html': 'as groundwater compositions',
      'FARF31.html': 'as a release over time',
      'facsimile.html': 'as results to compare with',
      'pylab.html': 'in its Current Folder',
    }],
    ['txt', {
      'smui.html': 'as a data table',
      'distributions.html': 'as values to fit a distribution to',
      'proj.html': 'as a list of points',
      'rtm.html': 'as a reaction model',
      'svensk_text.html': 'as subtitles',
      'pylab.html': 'in its Editor',
    }],
    ['dat', {
      'smui.html': 'as a data table',
      'distributions.html': 'as values to fit a distribution to',
      'FARF31.html': 'as one of FARF31’s own files',
      'erosion_corrosion.html': 'as hydrogeological data',
    }],
    ['xlsx xlsm', {
      'smui.html': 'as a data table',
      'proj.html': 'as a list of points',
      'skb_qa_summary.html': 'as a workbook under review',
      'erosion_corrosion.html': 'as hydrogeological data',
      'SimpleFunctions.html': 'as groundwater compositions',
      'canister_inventory.html': 'as PSAR’s inventory',
    }],
    ['xls', {
      'smui.html': 'as a data table',
      'proj.html': 'as a list of points',
      'skb_qa_summary.html': 'as a workbook under review',
    }],
    ['xlsb', { 'smui.html': 'as a data table', 'skb_qa_summary.html': 'as a workbook under review' }],
    ['tab', { 'smui.html': 'as a data table' }],
    ['ods', { 'smui.html': 'as a data table', 'proj.html': 'as a list of points' }],
    ['toml', { 'skb_qa_summary.html': 'as a calculation case' }],
    ['sav zsav dta sas7bdat xpt jmp parquet pq feather arrow', { 'smui.html': 'as a data table' }],
    ['ipynb', { 'smui.html': 'as a notebook' }],
    ['jsl', { 'smui.html': 'as a JMP script, to turn into Python' }],
    ['m', { 'pylab.html': 'in its Editor' }],
    ['py', { 'smui.html': 'as a script', 'pylab.html': 'in its Editor' }],
    ['gpx kml', { 'proj.html': 'as a list of points' }],
    ['geojson', { 'proj.html': 'as a list of points', 'rb.html': 'to look through and export' }],
    ['jsonc', { 'rb.html': 'to look through and export' }],
    ['docx', { 'zoterify.html': 'to make its citations live', 'skbref.html': 'as a report to check' }],
    ['docm', { 'zoterify.html': 'to make its citations live' }],
    ['pdf', { 'skbref.html': 'as a report to check' }],
    ['sqlite', { 'zoterify.html': 'as your Zotero library', 'skbref.html': 'as your Zotero library' }],
    ['se si sie', {
      'arsredovisning.html': 'as the books, for an annual report',
      'inkomstdeklaration.html': 'as the books, for a tax return',
    }],
    ['sru', { 'inkomstdeklaration.html': 'as a return to go on with' }],
    ['xhtml', { 'arsredovisning.html': 'as an iXBRL report to check' }],
    ['html htm', { 'smui.html': 'as a data table', 'arsredovisning.html': 'as an iXBRL report to check' }],
    ['rtm', { 'rtm.html': 'as a reaction model' }],
    ['fac', { 'facsimile.html': 'as a reaction model' }],
    ['prn', { 'facsimile.html': 'as results to compare with' }],
    ['par ts prm response', { 'FARF31.html': 'as one of FARF31’s own files' }],
    ['ptb dtpm', { 'erosion_corrosion.html': 'as hydrogeological data' }],
    ['ens ensdf', { 'ensdf.html': 'as decay data', 'dose_coefficients.html': 'as decay data' }],
    ['zip', {
      'kompartment.html': 'as a model',
      'canister_inventory.html': 'as an inventory',
      'rtm.html': 'as reaction models',
      'rb.html': 'for the data files in it',
    }],
    ['gz', {
      'canister_inventory.html': 'as an inventory',
      'kompartment.html': 'as a model',
      'rb.html': 'for the data file in it',
    }],
    ['srt vtt ass ssa', { 'svensk_text.html': 'as subtitles to translate' }],
    ['mkv webm mp4 m4v mov', { 'svensk_text.html': 'for the subtitles in it' }],
    ['lrc', { 'karaoke.html': 'as words, once their song is chosen there' }],
    ['mp3 m4a aac flac wav ogg oga opus aif aiff', { 'karaoke.html': 'as music to sing to' }],
    ['png jpg jpeg gif webp bmp avif heic', {
      'vectorize.html': 'to trace into a drawing',
      'sudoku.html': 'as a photo of a puzzle',
    }],
    ['svg', { 'vectorize.html': 'as a picture to trace' }],
  ];

  // A file one of the projects saved says whose it is, and so do a few others
  // that a type alone does not tell apart: looked for in its first letters.
  const SIGNS = [
    [/"app"\s*:\s*"kvot-erosion-corrosion"/, 'erosion_corrosion.html', 'as a case saved there'],
    [/"app"\s*:\s*"kvot-simplefunctions"/, 'SimpleFunctions.html', 'as a file saved there'],
    [/"app"\s*:\s*"kvot-farf31"/, 'FARF31.html', 'as a case saved there'],
    [/"format"\s*:\s*"smui-(project|table)"/, 'smui.html', 'as a project saved there'],
    [/"kvotKaraoke"\s*:/, 'karaoke.html', 'as songs saved there'],
    [/"kind"\s*:\s*"skb-qc-snapshot"/, 'skb_qa_summary.html', 'as an earlier state to compare with'],
    [/"fuel_elements"\s*:/, 'canister_inventory.html', 'as an inventory'],
    [/"type"\s*:\s*"(FeatureCollection|Feature|Point|MultiPoint)"/, 'proj.html', 'as a list of points'],
    [/^.{9}ADOPTED LEVELS/m, 'ensdf.html', 'as decay data'],
  ];
  const SIGNED = /^(json|txt|dat|ens|ensdf|\d{3})?$/;      // the types that are looked into
  const HEAD = 16384;

  /*
    Where on a project's page a file is dropped, when it is not anywhere on it:
    the element, the frame the page's tool is in, the tab to have open, and
    whether the place is far down the page and has to be brought into view. The
    page of the annual reports has a place for each kind of file.
  */
  const PLACES = {
    'kompartment.html': { frame: '#komp-frame' },
    'smui.html': { on: '#smApp' },
    'erosion_corrosion.html': { on: '.ec' },
    'SimpleFunctions.html': { on: '.sf' },
    'zoterify.html': { on: '#zf' },
    'distributions.html': { on: '#dsFitDrop', tab: '#tab-fit' },
    'arsredovisning.html': type => /^x?html?$/.test(type) ? { on: '#drop-zone', show: true } : { on: '#bygg-drop' },
  };

  const typeOf = name => {
    if (/^ensdf[._-]?\d+$/i.test(name)) return 'ensdf';       // ensdf.208, as the releases name them
    const dot = name.lastIndexOf('.');
    return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  };

  // The projects that take a file, the likeliest first: Map of page to "as what".
  async function takersOf(file) {
    const type = typeOf(file.name);
    const found = new Map();
    if (SIGNED.test(type)) {
      const head = await file.slice(0, HEAD).text();
      for (const [sign, page, as] of SIGNS) if (sign.test(head)) found.set(page, as);
    }
    const byType = TAKERS.find(([types]) => types.split(' ').includes(type));
    for (const [page, as] of Object.entries(byType ? byType[1] : {})) if (!found.has(page)) found.set(page, as);
    return found;
  }

  // The projects that take every one of these files.
  async function takersOfAll(files) {
    const each = await Promise.all(files.map(takersOf));
    return [...each[0]].filter(([page]) => each.every(t => t.has(page))).map(([page, as]) => {
      const place = PLACES[page];
      return {
        project: KVOT.PROJECTS.find(p => p.href === `./${page}`),
        as,
        place: typeof place === 'function' ? place(typeOf(files[0].name)) : place || {},
      };
    }).filter(t => t.project);
  }

  // ── Handing the file over ──────────────────────────────────────────────────

  const PATIENCE = 120000;       // a page that starts Python takes its time
  const STEP = 200;

  // A little later: by the new tab's clock, which runs at full speed since the
  // tab is in view, and by this page's own, which a browser slows once it is not.
  const moment = tab => new Promise(done => {
    setTimeout(done, STEP);
    try { tab.setTimeout(done, STEP); } catch (e) { /* closed, or on its way */ }
  });

  // The files held over the project's page and, if so asked, let go of there.
  // False when it does not take them yet: it is still loading, or it has a
  // question open.
  function offer(tab, place, files, letGo) {
    let doc = tab.document;
    if (place.frame) {
      const frame = doc.querySelector(place.frame);
      doc = frame && frame.contentDocument;
    }
    const at = doc && doc.querySelector(place.on || 'body');
    if (!at || doc.readyState === 'loading') return false;

    // Made by that page's own window: a page may ask whether what it gets is a File.
    const view = doc.defaultView;
    const send = type => {
      const carried = new view.DataTransfer();
      for (const f of files) carried.items.add(new view.File([f], f.name, { type: f.type, lastModified: f.lastModified }));
      // A page says with dropEffect that it takes nothing just now. Chrome ignores
      // that on what a script carries, so this one is given a dropEffect to set.
      Object.defineProperty(carried, 'dropEffect', { value: 'copy', writable: true });
      // Asked for its place on the disk, which may be a folder's, a file that a
      // script carries has none. Safari gives it one, where nothing can be read.
      const items = [...carried.items];
      for (const i of items) Object.defineProperty(i, 'webkitGetAsEntry', { value: () => null });
      const event = new view.DragEvent(type, { bubbles: true, cancelable: true, composed: true, dataTransfer: carried });
      const refused = at.dispatchEvent(event);
      return items.length > 0 && !refused && carried.dropEffect !== 'none';
    };
    if (!send('dragover')) return false;
    if (!letGo) return true;
    if (place.tab) doc.querySelector(place.tab).click();
    if (place.show) at.scrollIntoView({ block: 'center' });
    send('dragenter');
    send('dragover');
    send('drop');
    return true;
  }

  // Resolves to 'taken', 'closed' (the tab was), or 'refused'. A page that has
  // just come up may answer a drag a little before it can do anything with a
  // file, which no hand is quick enough to notice. So it has to answer twice, a
  // moment apart.
  async function handOver(tab, place, files) {
    const until = Date.now() + PATIENCE;
    let answered = false;
    while (Date.now() < until) {
      if (tab.closed) return 'closed';
      try {
        const answers = offer(tab, place, files, answered);
        if (answers && answered) return 'taken';
        answered = answers;
      } catch (e) {
        answered = false;
        ignoreFailure('landing-open.offer', e);      // between two documents, most likely
      }
      await moment(tab);
    }
    return 'refused';
  }

  // ── The window that asks which ─────────────────────────────────────────────

  const { element, iconOf, remember } = LANDING;
  const title = element('h2', { className: 'opener-title', id: 'opener-title' });
  const note = element('p', { className: 'opener-note' });
  const list = element('ul', { className: 'opener-list' });
  const said = element('p', { className: 'opener-said', role: 'status' });
  const shut = element('button', { type: 'button', className: 'opener-close', 'aria-label': 'Close' });
  shut.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3 3l10 10M13 3L3 13"/></svg>';
  const dialog = element('dialog', { className: 'opener', 'aria-labelledby': 'opener-title' }, title, shut, note, list, said);

  const say = (text, wrong = false) => {
    said.textContent = text;
    said.classList.toggle('wrong', wrong);
  };

  function show(heading, text, items = []) {
    title.textContent = heading;
    note.textContent = text;
    list.replaceChildren(...items);
    list.hidden = !items.length;
    say('');
    if (!dialog.open) dialog.showModal();
    (list.querySelector('button') || shut).focus();
  }

  const spoken = files => files.length === 1 ? files[0].name : `${files.length} files`;

  async function ask(files) {
    if (!files.length) return;
    let takers = [];
    try {
      takers = await takersOfAll(files);
    } catch (e) {
      // A folder chosen for a file, or a file taken away since.
      ignoreFailure('landing-open.ask', e);
      show(spoken(files), 'This could not be read. Is it a folder, or has it been moved? Open the project first, and open it from there.');
      return;
    }
    if (!takers.length) {
      const type = typeOf(files[0].name);
      show(spoken(files), files.length > 1 ? 'No project takes all of these together. Try one of them at a time.'
        : type ? `No project here opens .${type} files.` : 'The file’s name does not say what type it is, so there is no telling which project opens it.');
      return;
    }
    show(`Open ${spoken(files)} in`, `The project opens in a new tab and gets the ${files.length > 1 ? 'files' : 'file'} from this one, all on your own machine.`,
      takers.map(taker => {
        const button = element('button', { type: 'button' },
          element('img', { src: iconOf(taker.project), alt: '', width: 32, height: 32 }),
          element('span', { className: 'opener-name' }, taker.project.label),
          element('span', { className: 'opener-as' }, taker.as));
        button.addEventListener('click', () => choose(taker, files));
        return element('li', {}, button);
      }));
  }

  let turn = 0;                  // a later choice silences an earlier one

  async function choose({ project, place }, files) {
    const mine = ++turn;
    const it = files.length > 1 ? 'the files' : 'the file';
    const tab = window.open(project.href, '_blank');
    if (!tab) {
      say(`The browser did not let a new tab open. Allow it for this page, or open ${project.label} yourself and drop ${it} there.`, true);
      return;
    }
    remember(project);
    say(`Opening ${project.label}. Leave this page open until it has ${it}.`);
    const how = await handOver(tab, place, files);
    if (mine !== turn) return;
    if (how === 'taken') { say(''); dialog.close(); }
    else if (how === 'closed') say(`${project.label} was closed before it had ${it}.`, true);
    else say(`${project.label} did not take ${it}. Its tab is open: drop ${it} there.`, true);
  }

  shut.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });     // beside it
  dialog.addEventListener('close', () => { turn++; });
  list.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const all = [...list.querySelectorAll('button')];
    const next = all[all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1)];
    e.preventDefault();
    if (next) next.focus();
  });
  document.body.append(dialog);

  // ── The button, and a file dropped on the page ─────────────────────────────

  const input = element('input', { type: 'file', multiple: true, hidden: true, tabIndex: -1, 'aria-label': 'A file to open' });
  const button = element('button', { type: 'button', className: 'finder-open', title: 'Or drop a file anywhere on this page' }, 'Open a file…');
  button.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const files = [...input.files];
    input.value = '';                    // the same file can be chosen again
    ask(files);
  });
  document.querySelector('.finder-tools').append(button, input);

  const veil = element('div', { className: 'drop-veil', hidden: true }, element('p', {}, 'Drop it to see which projects open it'));
  document.body.append(veil);

  // Something of this page's own that is dragged, a link or a picture, is no file.
  let own = false;
  window.addEventListener('dragstart', () => { own = true; });
  window.addEventListener('dragend', () => { own = false; });
  const carriesFiles = e => !own && [...(e.dataTransfer ? e.dataTransfer.types : [])].includes('Files');

  // dragover keeps coming for as long as files are held over the page. That
  // they have left it, or were given up, is not always told.
  let over = 0;
  const lift = () => { clearTimeout(over); veil.hidden = true; };
  window.addEventListener('dragenter', e => { if (carriesFiles(e)) e.preventDefault(); });
  window.addEventListener('dragover', e => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    veil.hidden = false;
    clearTimeout(over);
    over = setTimeout(lift, 700);
  });
  window.addEventListener('drop', e => {
    if (!carriesFiles(e)) return;
    e.preventDefault();
    lift();
    const folder = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).find(entry => entry && entry.isDirectory);
    if (folder) {
      show(folder.name, 'This is a folder. SKB QC Summary, PyLAB and Reactive Transport take whole folders: open the one it is for and drop the folder there.');
      return;
    }
    ask([...e.dataTransfer.files]);
  });
})();
