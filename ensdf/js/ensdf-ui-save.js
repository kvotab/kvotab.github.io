/* ==========================================================================
   ENSDF.HTML, THE PAGE: SAVED, COPIED AND PRINTED

   Every view and every tab saves what it shows by one menu, always in the
   same order: a picture, for a document (PNG) or a drawing program (SVG), or
   copied; the table, as an Excel workbook, as CSV or copied; a link to what
   is on show; and the page on paper. A part of the page tells this file what
   it has, once, by saves(); the menu's markup is saveMenu()'s.

   A picture is drawn anew for its file, in the light theme's colours and in
   the page's own typeface, which goes with it, and has a heading, a key and
   its source (ensdf-dom.js's framed()). A table says in its first lines, or
   on a workbook's last sheet, what it is of and by which settings.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // ensdf-ui-core.js
    $, esc, state, closePop,
  } = ui;

  const DOM = KVOT_ENSDF_DOM;

  /* The writer of Excel files, loaded when the first one is asked for. */
  const WORKBOOK_SCRIPTS = [
    { src: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', integrity: 'sha384-+mbV2IY1Zk/X1p/nWllGySJSUN8uMs+gUAN10Or95UBH0fpj6GfKgPmgC5EXieXG', there: () => window.JSZip },
    { src: './resources/js/xlsxwrite.js?v=20261004', there: () => window.XlsxWriter },
  ];
  const PAGE = 'https://kvotab.se/ensdf.html';

  /* ---------------------------------------------------------------------
     What each part has to save
     --------------------------------------------------------------------- */
  /*
    id -> {
      what       in words: "the decay chain"
      name(how)  the file's name, without its ending; how: 'png', 'svg', 'csv' or 'xlsx'
      picture()  {title, lines, drawing, keys, keysTitle}, for framed(); or null
      tables(how)  [{name, columns, rows}]: a column's name, or {name,
                 width, text}; a row's values, the file's own figures as the
                 file has them. A workbook has them as numbers, but for a
                 column with `text`. how: 'csv', 'xlsx' or 'copy'
      about()    [[what, value]] of the tables: the settings they were made by
      bare       the CSV file is the table alone, for a program to read
      any()      whether there is something to save: always, without it
    }
  */
  const PLACES = new Map();
  const saves = (id, spec) => PLACES.set(id, spec);

  /* The menu of a part: a button and what is under it. */
  function saveMenu(id) {
    const p = PLACES.get(id), box = `nzSave-${id}`;
    const item = (how, text) => `<button type="button" role="menuitem" tabindex="-1" data-on-click="nz:save" data-place="${esc(id)}" data-how="${how}">${text}</button>`;
    const parts = [];
    if (p.picture) parts.push(item('png', 'Picture (PNG)') + item('svg', 'Picture for a drawing program (SVG)') + item('copyPicture', 'Copy the picture'));
    if (p.tables) parts.push(item('xlsx', 'Excel workbook') + item('csv', 'CSV file') + item('copyTable', 'Copy the table'));
    parts.push(item('link', 'Copy a link to this') + item('print', 'Print…'));
    return `<button type="button" class="nz-btn nz-btn-soft nz-pop-btn" aria-haspopup="menu" aria-expanded="false" aria-controls="${box}" aria-label="Save, copy or print ${esc(p.what)}" data-on-click="nz:pop">Save</button>`
      + `<div class="nz-menu" id="${box}" role="menu" aria-label="Save, copy or print ${esc(p.what)}" hidden>${parts.join('<div class="nz-menu-line" role="separator"></div>')}</div>`;
  }

  /* The menus put where the page has a place for them, <span data-save="chain">, once as it starts; and each shown while
     its part has something to save and, in the panel's heading, its tab is the one open (data-for). */
  const holders = () => document.querySelectorAll('[data-save]');
  function setupSaves() {
    for (const el of holders()) el.innerHTML = saveMenu(el.dataset.save);
    showSaves();
  }
  function showSaves() {
    for (const el of holders()) {
      const p = PLACES.get(el.dataset.save);
      el.hidden = (!!el.dataset.for && el.dataset.for !== state.tab) || (!!p.any && !p.any());
    }
  }

  /* ---------------------------------------------------------------------
     Files
     --------------------------------------------------------------------- */
  function download(name, blobOrText, type) {
    const blob = blobOrText instanceof Blob ? blobOrText : new Blob([blobOrText], { type: `${type};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    /* A phone may first ask what to do with it. */
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  const releaseId = () => (state.source ? state.source.summary.release.id || 'ensdf' : 'ensdf');
  const releaseName = () => (state.source ? state.source.label : 'ENSDF');
  const stamp = () => `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;

  /* ---------------------------------------------------------------------
     Pictures
     --------------------------------------------------------------------- */
  /*
    The typeface goes with the picture: a file drawn as a picture sees none of
    the page's fonts, and a stand-in is wider, so that labels run over their
    edges. The files are the site's own, whole; of the weights and alphabets,
    those that the picture has text in.
  */
  const FACES = new Map();   // a file's address -> its bytes as a data: address, once it is fetched
  function facesOf() {
    const out = [];
    for (const sheet of document.styleSheets) {
      let rules = null;
      try { rules = sheet.cssRules; } catch (e) { continue; }   // another site's
      for (const r of rules) {
        if (!(r instanceof CSSFontFaceRule) || !/IBM Plex Sans["']?$/.test(r.style.getPropertyValue('font-family')) || r.style.getPropertyValue('font-style') === 'italic') continue;
        const url = /url\(["']?([^"')]+)/.exec(r.style.getPropertyValue('src'));
        const weight = r.style.getPropertyValue('font-weight') || '400';
        if (!url || !/^(400|600)/.test(weight)) continue;
        const range = r.style.getPropertyValue('unicode-range');
        const spans = range.split(',').map((t) => /U\+([\dA-F]+)(?:-([\dA-F]+))?/i.exec(t)).filter(Boolean).map((m) => [parseInt(m[1], 16), parseInt(m[2] || m[1], 16)]);
        out.push({ url: new URL(url[1], sheet.href || location.href).href, weight, range, spans });
      }
    }
    return out;
  }
  async function dataOf(url) {
    if (!FACES.has(url)) {
      FACES.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); }).then((buf) => {
        const bytes = new Uint8Array(buf);
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return `data:font/woff2;base64,${btoa(s)}`;
      }));
    }
    return FACES.get(url);
  }
  async function withFaces(svg) {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const used = new Set([...doc.documentElement.textContent].map((c) => c.codePointAt(0)));
    const bold = !!doc.querySelector('[font-weight]');
    const need = facesOf().filter((f) => (bold || !/^6/.test(f.weight)) && (!f.spans.length || f.spans.some(([a, b]) => { for (const c of used) if (c >= a && c <= b) return true; return false; })));
    try {
      const rules = await Promise.all(need.map(async (f) => `@font-face{font-family:"IBM Plex Sans";font-weight:${f.weight};src:url(${await dataOf(f.url)}) format("woff2");unicode-range:${f.range}}`));
      return svg.replace(/(<svg[^>]*>)/, `$1<style>${rules.join('')}</style>`);
    } catch (e) {
      /* No network, or a file opened from a disk: the picture is drawn in what stands in for the typeface. */
      ignoreFailure('ensdf:faces', e);
      for (const f of need) FACES.delete(f.url);
      return svg;
    }
  }

  /** The picture of a part: {svg, width, height}, a file by itself. */
  async function pictureOf(id) {
    const p = PLACES.get(id);
    /* Measured in the page's typeface, which has to be here first. */
    if (document.fonts) await Promise.all([document.fonts.load(`12px ${DOM.FONT}`), document.fonts.load(`600 12px ${DOM.FONT}`)]).catch(() => {});
    const made = DOM.inLight(() => { const x = p.picture(); return x && DOM.framed({ ...x, source: `${releaseName()} · ${PAGE.replace('https://', '')}` }); });
    if (!made) throw new Error('there is nothing drawn');
    return { ...made, svg: await withFaces(made.svg) };
  }

  /* An SVG file as a PNG: three dots to a pixel of it, fewer where that is more than the browser can draw on. */
  const SCALES = [3, 2, 1.5, 1, 0.5], MOST_DOTS = 64e6, MOST_SIDE = 16000;
  async function pngOf({ svg, width, height }) {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error('the drawing could not be turned into a picture')); img.src = url; });
      if (img.decode) await img.decode().catch(() => {});
      /* Safari has the typeface of a picture ready only after it has drawn it once. */
      const first = document.createElement('canvas');
      first.width = first.height = 8;
      first.getContext('2d').drawImage(img, 0, 0, 8, 8);
      if (/^((?!chrome|android).)*safari/i.test(navigator.userAgent)) await new Promise((r) => { setTimeout(r, 120); });
      for (const scale of SCALES) {
        if (width * height * scale * scale > MOST_DOTS || Math.max(width, height) * scale > MOST_SIDE) continue;
        const c = document.createElement('canvas');
        c.width = Math.round(width * scale);
        c.height = Math.round(height * scale);
        const g = c.getContext('2d');
        if (!g) continue;
        g.drawImage(img, 0, 0, c.width, c.height);
        const blob = await new Promise((resolve) => { c.toBlob(resolve, 'image/png'); });
        /* Nothing comes where there is no memory for it: smaller, then. */
        if (blob) return blob;
      }
      throw new Error('the drawing is too large for a picture: save it as SVG');
    } finally { URL.revokeObjectURL(url); }
  }

  /* ---------------------------------------------------------------------
     Tables
     --------------------------------------------------------------------- */
  const headOf = (c) => (typeof c === 'string' ? c : c.name);
  const cell = (v) => kvotCsvCell(v === undefined || v === null ? '' : String(v));
  /* What a table is of, over it: the database, the settings, and when it was made. */
  function aboutOf(p) {
    return [[p.title ? p.title() : p.what.replace(/^the /, '').replace(/^./, (c) => c.toUpperCase()), ''], ['Database', releaseName()], ...(p.about ? p.about() : []), ['Made', `${stamp()}, by ${PAGE}`]];
  }
  /* With a mark in front that has Excel read it as the text it is; a table for a program has none, which would be read
     as a part of its first heading. */
  const MARK = String.fromCharCode(0xFEFF);
  function csvOf(p) {
    const tables = p.tables('csv'), rows = [];
    if (!p.bare) { rows.push(...aboutOf(p).map((r) => r.filter((v, i) => i === 0 || v !== '')), []); }
    tables.forEach((t, i) => {
      if (i) rows.push([]);
      if (tables.length > 1) rows.push([t.name]);
      rows.push(t.columns.map(headOf), ...t.rows);
    });
    return (p.bare ? '' : MARK) + rows.map((r) => r.map(cell).join(',')).join('\r\n');
  }

  async function loadWorkbookWriter() {
    for (const one of WORKBOOK_SCRIPTS) {
      if (one.there()) continue;
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = one.src;
        if (one.integrity) { s.integrity = one.integrity; s.crossOrigin = 'anonymous'; }
        s.onload = resolve;
        s.onerror = () => { s.remove(); reject(new Error(`${one.src.split('/').pop().split('?')[0]} did not load`)); };
        document.head.append(s);
      });
    }
  }
  async function workbookOf(p, name) {
    const tables = p.tables('xlsx'), about = aboutOf(p);
    await loadWorkbookWriter();
    const book = new window.XlsxWriter(`${name}.xlsx`);
    const bold = book.addFormat({ bold: true });
    /* A text that begins with one of these would be read as a formula. */
    const text = (v) => (typeof v === 'string' && /^[=+\-@]/.test(v) ? ` ${v}` : v);
    /* A number that the file has as text, "661.657", is one to count with here. */
    const figure = (c) => (v) => (typeof v === 'string' && !(typeof c === 'object' && c.text) && /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(v) ? Number(v) : text(v));
    /* The names of sheets are 31 characters at the most, without the marks a sheet's name may not have. */
    const seen = new Set();
    const sheetName = (t) => {
      const base = t.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Table';
      let n = base;
      for (let i = 2; seen.has(n.toLowerCase()); i++) n = `${base.slice(0, 28)} ${i}`;
      seen.add(n.toLowerCase());
      return n;
    };
    for (const t of tables) {
      const sheet = sheetName(t.name);
      t.columns.forEach((c, i) => { book.write(0, i, text(headOf(c)), bold, sheet); book.setColumn(i, i, (typeof c === 'object' && c.width) || Math.max(9, Math.min(28, headOf(c).length + 2)), undefined, {}, sheet); });
      const as = t.columns.map(figure);
      t.rows.forEach((r, ri) => r.forEach((v, ci) => { if (v !== undefined && v !== null && v !== '' && !(typeof v === 'number' && !Number.isFinite(v))) book.write(ri + 1, ci, (as[ci] || text)(v), undefined, sheet); }));
      book.freezePanes(sheet, 1, 1);
    }
    const sheet = sheetName('About');
    about.forEach((r, ri) => r.forEach((v, ci) => { if (v !== '') book.write(ri, ci, text(v), ci ? undefined : bold, sheet); }));
    book.setColumn(0, 0, 34, undefined, {}, sheet);
    book.setColumn(1, 1, 70, undefined, {}, sheet);
    return book.save();
  }

  /* ---------------------------------------------------------------------
     Copied
     --------------------------------------------------------------------- */
  /* Said once it is copied; and with what to do instead, where the browser does not let the page copy. */
  async function copied(what, promise, instead) {
    try {
      await promise;
      notifyUser(`${what} copied.`, { tone: 'success' });
      return true;
    } catch (e) {
      ignoreFailure('ensdf:copy', e);
      notifyUser(`The browser did not let the page copy. ${instead}`);
      return false;
    }
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return Promise.reject(new Error('there is no clipboard here'));
  }
  function copyPicture(id) {
    const blob = pictureOf(id).then(pngOf);
    let written;
    /* The picture as a promise: Safari takes a copy only while the press lasts. */
    try { written = navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); } catch (e) { written = Promise.reject(e); }
    blob.catch(() => { /* said by the copy that fails with it */ });
    return copied('The picture is', written, 'Save it as a PNG file instead.');
  }
  /* A table both as text set apart by tabs, for a spreadsheet, and as a table, for a document. */
  function copyTable(p) {
    const tables = p.tables('copy');
    const tsv = tables.map((t) => [t.columns.map(headOf), ...t.rows].map((r) => r.map((v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n')).join('\n\n');
    const html = tables.map((t) => `<table><tr>${t.columns.map((c) => `<th>${esc(headOf(c))}</th>`).join('')}</tr>${t.rows.map((r) => `<tr>${r.map((v) => `<td>${esc(String(v ?? ''))}</td>`).join('')}</tr>`).join('')}</table>`).join('<p></p>');
    let written;
    try {
      written = navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([tsv], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
    } catch (e) { written = copyText(tsv); }
    return copied(tables.length > 1 ? 'The tables are' : 'The table is', written.catch(() => copyText(tsv)), 'Save it as a CSV file instead.');
  }

  /* ---------------------------------------------------------------------
     On paper
     --------------------------------------------------------------------- */
  /*
    A menu's Print… has its own part of the page alone. The browser's own
    Print has the view and the tab that are on show, one after the other; or
    the Help by itself, when that is the tab that is open. Each has its table
    at its full length, and its drawing as wide as the paper: a picture made
    for it, whole and in the light theme's colours, whatever part of it the
    page shows and in which (ensdf.css, @media print, by #nz's data-print).
    The heading says what the paper is of, since no control is on it.
  */
  const OF_VIEWS = ['chart', 'chain', 'scheme', 'found'];
  let only = '';           // what a menu asks for: 'view' or 'panel'
  function printed(id) {
    only = OF_VIEWS.includes(id) ? 'view' : 'panel';
    window.print();
    setTimeout(() => { only = ''; }, 1000);
  }
  /* Where each drawing is on the page. */
  const DRAWN = { chart: '#nzChart', chain: '#nzViewChain .nz-chain-draw', scheme: '#nzViewScheme .nz-chain-draw', radiation: '#nzRadChart', inventory: '#nzInvChart', trends: '#nzTrendChart' };
  function onPaper(tag, html, after) {
    const e = document.createElement(tag);
    e.className = 'nz-paper';
    e.innerHTML = html;
    after.after(e);
  }
  function beforePrint() {
    afterPrint(true);
    const what = only || (ui.panelFolded() ? 'view' : state.tab === 'help' ? 'help' : 'both');
    $('nz').dataset.print = what;
    const box = $('nzPrintHead');
    box.textContent = '';
    const add = (tag, text) => { const e = document.createElement(tag); e.appendChild(DOM.supNodes(text)); box.append(e); };
    add('h1', ui.pageHeading(what));
    add('p', what === 'help' ? PAGE.replace('https://', '') : `${releaseName()} · ${stamp()} · ${ui.addressOf({ whole: true })}`);
    for (const [id, where] of Object.entries(DRAWN)) {
      const at = document.querySelector(where);
      if (!at || !at.getClientRects().length || !state.idx) continue;
      try {
        const made = DOM.inLight(() => { const x = PLACES.get(id).picture(true); return x && DOM.framed({ ...x, title: '', source: '' }); }, '#ffffff');
        if (!made) continue;
        onPaper('div', made.svg.replace(/^<\?xml[^>]*>\s*/, ''), at);
        at.classList.add('nz-papered');
      } catch (e) { ignoreFailure(`ensdf:print:${id}`, e); }   // then as it is on the page
    }
    for (const b of document.querySelectorAll('#nz thead .nz-th')) onPaper('span', b.innerHTML, b);
    /* A list that is not on the page at its full length says so, where the button for the rest of it is. */
    for (const b of document.querySelectorAll('#nz [data-rest]')) onPaper('span', esc(b.dataset.rest), b);
    /* A short table goes to the next sheet whole, with its heading. */
    for (const t of document.querySelectorAll('#nz table')) t.classList.toggle('nz-paper-whole', t.rows.length <= 14);
  }
  function afterPrint(again) {
    if (again !== true) only = '';
    delete $('nz').dataset.print;
    for (const e of document.querySelectorAll('.nz-paper')) e.remove();
    for (const name of ['nz-papered', 'nz-paper-whole']) for (const e of document.querySelectorAll(`.${name}`)) e.classList.remove(name);
  }

  /* ---------------------------------------------------------------------
     The menu's choices
     --------------------------------------------------------------------- */
  async function save(id, how) {
    const p = PLACES.get(id);
    if (!p) return;
    try {
      if (how === 'link') { await ui.copyLink(); return; }
      if (how === 'print') { printed(id); return; }
      if (how === 'copyPicture') { await copyPicture(id); return; }
      if (how === 'copyTable') { await copyTable(p); return; }
      const name = p.name(how);
      if (how === 'svg') download(`${name}.svg`, (await pictureOf(id)).svg, 'image/svg+xml');
      if (how === 'png') download(`${name}.png`, await pngOf(await pictureOf(id)));
      if (how === 'csv') download(`${name}.csv`, csvOf(p), 'text/csv');
      if (how === 'xlsx') download(`${name}.xlsx`, await workbookOf(p, name));
    } catch (e) {
      reportFailure(`ensdf:save:${id}:${how}`, e, { userMessage: { png: 'The picture could not be made.', svg: 'The picture could not be made.', xlsx: 'The workbook could not be made. The CSV file has the same table.', csv: 'The file could not be made.' }[how] || 'That could not be copied.' });
    }
  }

  window.addEventListener('beforeprint', () => { try { beforePrint(); } catch (e) { ignoreFailure('ensdf:print', e); } });
  window.addEventListener('afterprint', afterPrint);

  registerActions({
    'nz:save': (ev, el) => {
      const { place, how } = el.dataset;
      closePop(true);
      return save(place, how);
    },
  });

  // What the files after this one use of it.
  Object.assign(ui, {
    saves, setupSaves, showSaves, copied, copyText, releaseId, releaseName,
  });
}(EnsdfUI));
