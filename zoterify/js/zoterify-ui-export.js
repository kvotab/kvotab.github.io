/* ==========================================================================
   ZOTERIFY.HTML, THE PAGE: EXPORT

   What the menu Export gives besides the document: the references as tables,
   a workbook or a CSV file; a report of them, to print or to keep as a web
   page; the decisions (zoterify-ui-kept.js); and the works the library lacks
   in the ways Zotero takes them, a file to import and the DOIs for its Add
   Item by Identifier.

   The site's Excel writer is asked for when a workbook is first wanted.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // zoterify-ui-core.js
    $, esc, state, setStatus, plural, cut, clip, citeText, fileStem, version, STATUS, NUMBER_STYLES, RESOLVED, stand, workOf, worksInOrder,
    // zoterify-ui-out.js
    download, copy,
    // zoterify-ui-cards.js
    groupOf, itemText, restsOn,
    // zoterify-ui-views.js
    notInList, isLooked,
    // zoterify-ui-kept.js
    saveDecisions,
    // zoterify-ui-save.js
    save,
  } = ui;

  /** The works cited that the library lacks: their entries, each once, and
      the works that have none to go by. */
  function missingWorks() {
    const entries = new Set();
    const without = [];
    for (const w of worksInOrder()) {
      if (STATUS[stand(w).status][1] !== 'none') continue;
      const some = w.ref.entries || (w.ref.entry ? [w.ref.entry] : []);
      if (!some.length) without.push(w);
      for (const e of some) entries.add(e);
    }
    return { entries: [...entries], without };
  }
  const doisIn = (entries) => [...new Set(entries.map((e) => ZFEntry.doiOf(e.text)).filter(Boolean))];
  const entryText = (ref) => (ref.entry ? ref.entry.text : (ref.entries || []).map((e) => e.text).join(' | '));

  /* ---------------------------------------------------------------------
     Tables
     --------------------------------------------------------------------- */
  /** A row for every reference: how often it is cited, where it stands, and what its link rests on. */
  const workRows = () => worksInOrder().map((w) => {
    const s = stand(w);
    const linked = RESOLVED.has(s.status);
    return [w.label, w.at.length, state.run.labels[groupOf(w.ref).para], STATUS[s.status][0], s.item ? s.item.key : '', itemText(s.item), linked ? restsOn(w, s).text : '',
      !linked ? '' : isLooked(w, s) ? 'yes' : 'no', entryText(w.ref)];
  });
  const WORK_HEAD = ['Reference', 'Cited', 'First at', 'State', 'Zotero key', 'Zotero item', 'What the link rests on', 'Looked over', 'Reference list entry'];

  /** A row for every place a reference is cited. */
  const placeRows = () => state.run.parsed.refs.map((ref, i) => {
    const s = stand(workOf(i));
    const g = groupOf(ref);
    return [state.run.labels[g.para], citeText(g), ref.label, STATUS[s.status][0], s.item ? s.item.key : '', itemText(s.item), entryText(ref)];
  });

  function exportCsv() {
    const { run } = state;
    const rows = [['where', 'citation', 'reference', 'state', 'zotero key', 'zotero item', 'reference list entry'], ...placeRows()];
    for (const e of run.uncited) rows.push([run.labels[e.para], '', '', 'uncited entry', '', '', e.text]);
    const name = `${fileStem()}_zoterify.csv`;
    download(name, `\ufeff${rows.map((row) => row.map(kvotCsvCell).join(',')).join('\r\n')}\r\n`, 'text/csv;charset=utf-8');
    setStatus(`Saved ${name}: ${plural(run.parsed.refs.length, 'reference')} and ${plural(run.uncited.length, 'uncited entry', 'uncited entries')}.`, 'ok');
  }

  const WRITER = './resources/js/xlsxwrite.js?v=20261223';
  let writing = null;
  /** The site's Excel writer; asked for again after it failed to come. */
  function writer() {
    if (!writing) {
      writing = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        const failed = () => { s.remove(); reject(new Error('the part that writes Excel files did not come. Save as CSV, or try again')); };
        setTimeout(failed, 20000);
        s.src = WRITER;
        s.onload = () => (window.XlsxWriter ? resolve(window.XlsxWriter) : failed());
        s.onerror = failed;
        document.head.append(s);
      });
      writing.catch(() => { writing = null; });
    }
    return writing;
  }

  /** A text as a cell takes it: without control characters, which make a workbook unreadable, and no longer than Excel holds. */
  const cellText = (v) => cut(String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/gu, ''), 32767); // eslint-disable-line no-control-regex

  async function exportWorkbook() {
    const { run, doc } = state;
    const name = `${fileStem()}_zoterify.xlsx`;
    setStatus(`Making ${name}…`);
    try {
      // (What is in it is read before the writer is waited for: another document may be opened meanwhile.)
      const missing = new Set(missingWorks().entries);
      const uncited = new Set(run.uncited);
      const entries = run.parsed.lists.flatMap((l) => l.entries);
      const sheets = [
        { name: 'References', head: WORK_HEAD, rows: workRows(), widths: [26, 8, 11, 15, 11, 60, 30, 12, 80] },
        { name: 'Places', head: ['Where', 'Citation', 'Reference', 'State', 'Zotero key', 'Zotero item'], rows: placeRows().map((r) => r.slice(0, 6)), widths: [11, 40, 26, 15, 11, 60] },
        { name: 'Reference list', head: ['Entry', 'Cited', 'In the library', 'DOI'], rows: entries.map((e) => [e.text, uncited.has(e) ? 'no' : 'yes', uncited.has(e) ? '' : missing.has(e) ? 'no' : 'yes', ZFEntry.doiOf(e.text)]), widths: [110, 8, 14, 32] },
        { name: 'About', head: ['Document', doc.name], rows: aboutRows(), widths: [26, 90] },
      ];
      const x = new (await writer())(name);
      const bold = x.addFormat({ bold: true });
      for (const { name: sheet, head, rows, widths } of sheets) {
        head.forEach((h, j) => x.writeString(0, j, cellText(h), bold, sheet));
        rows.forEach((row, i) => row.forEach((v, j) => {
          if (typeof v === 'number') x.writeNumber(i + 1, j, v, undefined, sheet);
          else if (v) x.writeString(i + 1, j, cellText(v), undefined, sheet);
        }));
        x.freezePanes(sheet, 1);
        widths.forEach((w, j) => x.setColumn(j, j, w, undefined, {}, sheet));
      }
      download(name, await x.save(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      setStatus(`Saved ${name}: a sheet each of the references, their places and the reference list.`, 'ok');
    } catch (e) {
      setStatus(`The workbook could not be made: ${e.message}.`, 'error');
    }
  }

  /** What the tables and the report are of. */
  function aboutRows() {
    const { run } = state;
    const numbered = run.parsed.refs.some((ref) => ref.num !== null);
    return [
      ['Library', `${run.dbName}: ${run.scopeLabel}`], ['Matching', `${run.options.level}; a year off by ${run.options.yearTolerance} at most is offered`],
      ...(numbered ? [['Numbers cite as', NUMBER_STYLES[run.style]]] : []),
      ['Made', new Date().toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' })], ['By', `Zoterify, https://kvotab.se/zoterify.html, version ${version()}`],
    ];
  }

  /* ---------------------------------------------------------------------
     The report
     --------------------------------------------------------------------- */
  const REPORT_CSS = `
* { box-sizing: border-box; }
body { margin: 0; background: #fff; color: #1b222b; font: 13px/1.5 "IBM Plex Sans", "Helvetica Neue", Helvetica, Arial, sans-serif; }
article { max-width: 1000px; margin: 0 auto; padding: 32px 36px 40px; }
h1 { margin: 0 0 4px; font-size: 24px; line-height: 1.25; font-weight: 600; overflow-wrap: anywhere; }
h2 { margin: 26px 0 6px; font-size: 16px; font-weight: 600; break-inside: avoid; }
h2 small { margin-left: 8px; color: #5d6773; font-size: 13px; font-weight: 400; }
p { margin: 0 0 8px; }
.lead { color: #454e59; }
table { width: 100%; margin: 4px 0 14px; border-collapse: collapse; font-size: 11.5px; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { padding: 5px 12px 5px 0; border-bottom: 1px solid #e6eaee; text-align: left; vertical-align: top; overflow-wrap: break-word; }
td { overflow-wrap: anywhere; }
thead th { border-bottom: 1px solid #aab3bd; font-weight: 600; vertical-align: bottom; }
tbody th { font-weight: 600; }
.at { white-space: nowrap; }
.facts { width: auto; } .facts th { padding-right: 20px; font-weight: 400; color: #5d6773; white-space: nowrap; }
.in { display: block; margin: 2px 0 0; color: #5d6773; }
ol, ul { margin: 0 0 12px; padding-left: 20px; } li { margin: 0 0 4px; overflow-wrap: anywhere; break-inside: avoid; }
.wrong { color: #a3260f; }
footer { margin: 30px 0 0; padding: 8px 0 0; border-top: 1px solid #dbe0e6; color: #5d6773; font-size: 11px; }
@media screen and (max-width: 700px) {
  article { padding: 18px 16px 30px; }
  .rows, .rows tbody, .rows tr, .rows th, .rows td { display: block; padding: 0; border: 0; } .rows thead { display: none; }
  .rows tr { padding: 8px 0; border-bottom: 1px solid #e6eaee; }
  .rows td[data-is]::before { content: attr(data-is) ': '; color: #5d6773; } .rows td:empty { display: none; }
}
@page { margin: 16mm 15mm; }
@page { @bottom-right { content: counter(page) " / " counter(pages); color: #5d6773; font: 9px "Helvetica Neue", Helvetica, Arial, sans-serif; } }
@media print { body { font-size: 11.5px; } article { max-width: none; padding: 0; } table { font-size: 10px; } h1 { font-size: 20px; } h2 { font-size: 14px; }
  h2::after { content: ''; display: block; height: 90px; margin-bottom: -90px; } }
@media print { @supports (-webkit-touch-callout: none) { article { width: 620px; } } }`;

  /** The report as a page of its own. */
  function reportPage() {
    const { run, doc, saved } = state;
    const works = worksInOrder().map((w) => ({ w, s: stand(w) }));
    const open = works.filter(({ s }) => !RESOLVED.has(s.status) && s.status !== 'left');
    const left = works.filter(({ s }) => s.status === 'left');
    const linked = works.filter(({ s }) => RESOLVED.has(s.status));
    const n = (list) => `<small>${list.length.toLocaleString('en')}</small>`;
    const cited = (w) => `${esc(run.labels[groupOf(w.ref).para])}${w.at.length > 1 ? `, ${plural(w.at.length, 'place')}` : ''}`;
    const inList = (ref) => { const t = entryText(ref); return t ? `<span class="in">In the list: ${esc(clip(t, 400))}</span>` : ''; };
    const table = (heads, rows) => `<table class="rows"><thead><tr>${heads.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
    const list = (items, tag = 'ul') => `<${tag}>${items.map((t) => `<li>${t}</li>`).join('')}</${tag}>`;
    const out = [
      `<h1>The citations of ${esc(doc.name)}</h1>`,
      `<p class="lead">${plural(run.works.size, 'reference')} in ${plural(run.parsed.groups.length, 'citation')}: ${linked.length.toLocaleString('en')} linked to an item of the Zotero library, ${open.length.toLocaleString('en')} open, ${left.length.toLocaleString('en')} left as text.</p>`,
      `<table class="facts"><tbody>${aboutRows().map(([k, v]) => `<tr><th scope="row">${k}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>`,
    ];
    if (saved && !saved.held) {
      out.push('<h2>The copy with Zotero citations</h2>', `<p>${esc(saved.fileName)}: ${plural(saved.written.length, 'citation')} converted${saved.track ? `, each a tracked change by “${esc(saved.author)}”` : ''}; ${plural(saved.skipped.length, 'place')} left as text. ${saved.faults.length ? `<span class="wrong">It did not pass its check: ${saved.faults.map(esc).join('; ')}.</span>` : 'It was read again before it was saved, and held against the document it was made from.'}</p>`);
      if (saved.skipped.length) out.push(list(saved.skipped.map((s) => `<b>${esc(citeText(s.group))}</b>, ${esc(run.labels[s.group.para])}: ${esc(s.why)}`)));
    }
    if (open.length) out.push(`<h2>Open${n(open)}</h2>`, table(['Reference', 'Where', 'State'], open.map(({ w, s }) => `<tr><th scope="row">${esc(w.label)}</th><td class="at">${cited(w)}</td><td>${esc(STATUS[s.status][0])}${inList(w.ref)}</td></tr>`)));
    if (linked.length) {
      out.push(`<h2>Linked${n(linked)}</h2>`, table(['Reference', 'Where', 'Zotero item', 'What the link rests on', 'Looked over'], linked.map(({ w, s }) => `<tr><th scope="row">${esc(w.label)}</th><td class="at">${cited(w)}</td>`
        + `<td>${esc(itemText(s.item))}<span class="in">${esc(s.item.key)}</span>${inList(w.ref)}</td><td data-is="The link rests on">${esc(restsOn(w, s).text)}</td><td data-is="Looked over">${isLooked(w, s) ? 'yes' : 'no'}</td></tr>`)));
    }
    if (left.length) out.push(`<h2>Left as text${n(left)}</h2>`, list(left.map(({ w }) => `<b>${esc(w.label)}</b>, ${cited(w)}`)));
    if (run.apart.length) out.push(`<h2>In text boxes, headers and footers${n(run.apart)}</h2>`, '<p>Found, and not converted.</p>', list(run.apart.map((a) => `<b>${esc(a.text)}</b>, ${esc(a.where)}`)));
    if (run.parsed.lists.length) {
      const lacking = notInList();
      const { entries } = missingWorks();
      out.push(`<h2>Cited, and not in the reference list${n(lacking)}</h2>`, lacking.length ? list(lacking.map((w) => `<b>${esc(w.label)}</b>, ${cited(w)}`)) : '<p>None.</p>');
      out.push(`<h2>In the reference list, and cited nowhere${n(run.uncited)}</h2>`, run.uncited.length ? list(run.uncited.map((e) => esc(e.text))) : '<p>None.</p>');
      out.push(`<h2>Cited, and not in the library${n(entries)}</h2>`, entries.length ? list(entries.map((e) => esc(e.text))) : '<p>None.</p>');
    }
    return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>${esc(`Citations of ${doc.name}`)}</title>\n<style>${REPORT_CSS}\n</style>\n</head>\n<body>\n<article>\n${out.join('\n')}\n<footer>Made with Zoterify, https://kvotab.se/zoterify.html</footer>\n</article>\n</body>\n</html>\n`;
  }

  // On a phone or a tablet a frame's own print would print the page around it: there the report is opened by itself.
  const alone = () => window.matchMedia('(hover: none) and (pointer: coarse)').matches;

  function showReport() {
    $('zfReportPrint').textContent = alone() ? 'Open it to print or share' : 'Print or save as PDF';
    $('zfReportView').srcdoc = reportPage();
    $('zfReport').showModal();
  }
  function printReport() {
    if (alone()) { window.open(URL.createObjectURL(new Blob([reportPage()], { type: 'text/html' })), '_blank'); return; }
    const view = $('zfReportView').contentWindow;
    view.focus();
    view.print();
    $('zfReportPrint').focus();
  }
  function saveReport() {
    const name = `${fileStem()}_report.html`;
    download(name, reportPage(), 'text/html;charset=utf-8');
    setStatus(`Saved ${name}.`, 'ok');
  }
  /** The browser's own command prints the report while it is open. */
  function reportKey(ev) {
    if (!(ev.metaKey || ev.ctrlKey) || ev.altKey || ev.shiftKey || ev.key.toLowerCase() !== 'p') return;
    ev.preventDefault();
    printReport();
  }
  // With the keyboard in the report the keys are told to its own page: they do there what they do in the box around it.
  $('zfReportView').addEventListener('load', () => {
    $('zfReportView').contentDocument.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') $('zfReport').close(); else reportKey(ev); });
  });
  // By the browser's own menu the tab in view is printed (zoterify.css), and says of which document it is; or the report,
  // while it is open: the box is then as long on paper as what is in it.
  window.addEventListener('beforeprint', () => {
    const label = $(`zfTab-${state.tab}`).firstChild.textContent;
    document.querySelector('.zf-main').dataset.paper = state.run && state.tab !== 'help' ? `${state.doc.name}: ${label}` : '';
    if ($('zfReport').open) $('zfReportView').style.height = `${$('zfReportView').contentDocument.documentElement.scrollHeight}px`;
  });
  window.addEventListener('afterprint', () => { $('zfReportView').style.height = ''; });

  /* ---------------------------------------------------------------------
     What the library lacks
     --------------------------------------------------------------------- */
  const AFTER = 'Then read the library again here: the works are matched, and your decisions stay.';

  /** The entries of the works not found, as items for Zotero to import. */
  function exportForZotero() {
    const { entries } = missingWorks();
    const { items, unread, json } = ZFEntry.importFile(entries);
    const name = `${fileStem()}_missing.json`;
    download(name, json, 'application/json');
    setStatus(`Saved ${name}, with ${plural(items.length, 'work')}. In Zotero: File → Import → A file. Look the new items over: they are read from the reference list. ${AFTER}`
      + `${unread.length ? ` ${plural(unread.length, 'entry has', 'entries have')} no title that could be read, and ${unread.length === 1 ? 'is' : 'are'} not in it: ${unread.map((e) => clip(e.text, 80)).join(' | ')}` : ''}`, 'ok');
  }

  const PASTE = 'In Zotero, paste into Add Item by Identifier (the wand).';
  function copyDois() {
    const dois = doisIn(missingWorks().entries);
    return copy(dois.join('\n'), `${plural(dois.length, 'DOI')} copied. ${PASTE} ${AFTER}`);
  }
  function copyEntries() {
    const { entries } = missingWorks();
    return copy(entries.map((e) => e.text).join('\n'), `${plural(entries.length, 'entry', 'entries')} copied, a line each.`);
  }

  /* ---------------------------------------------------------------------
     The menu over the Export button
     --------------------------------------------------------------------- */
  function renderMenu() {
    const { entries, without } = missingWorks();
    const dois = doisIn(entries).length;
    const row = (action, title, about, off) => `<button type="button" role="menuitem" tabindex="-1" data-on-click="${action}"${off ? ' disabled' : ''}><b>${title}</b><span>${about}</span></button>`;
    const head = (text) => `<div class="zf-menu-head">${text}</div>`;
    const decisions = state.book.size + state.book.looked;
    $('zfExportMenu').innerHTML = (typeof window.showSaveFilePicker === 'function' ? row('zf:saveAs', 'Save the document as…', 'choose the folder and the name of the copy') : '')
      + row('zf:report', 'Report…', 'every reference and how it was settled, to print or keep')
      + row('zf:exportWorkbook', 'Excel workbook', 'the references, their places and the reference list: a .xlsx')
      + row('zf:exportCsv', 'CSV', 'every place a reference stands: a .csv')
      + row('zf:saveDecisions', 'Decisions', decisions ? 'to go on in another browser, or hand over: a .json' : 'none made yet', !decisions)
      + head(`${entries.length ? `Not in the library: ${plural(entries.length, 'work')} of the reference list` : 'Nothing the reference list has is known to be missing from the library'}${without.length ? `${entries.length ? ', and' : ';'} ${plural(without.length, 'reference')} not found ${without.length === 1 ? 'has' : 'have'} no entry to go by` : ''}`)
      + row('zf:copyDois', 'Copy the DOIs', dois ? `${dois.toLocaleString('en')}, for Add Item by Identifier` : 'the entries have none', !dois)
      + row('zf:exportForZotero', 'For Zotero', `the ${entries.length === 1 ? 'entry as an item' : 'entries as items'} to import: a .json`, !entries.length)
      + row('zf:copyEntries', 'Copy the entries', 'as text, a line each', !entries.length);
  }
  const menuRows = () => [...$('zfExportMenu').querySelectorAll('button:not(:disabled)')];
  function openMenu() {
    renderMenu();
    $('zfExportMenu').hidden = false;
    $('zfExport').setAttribute('aria-expanded', 'true');
    menuRows()[0].focus();
  }
  function closeMenu(back) {
    if ($('zfExportMenu').hidden) return;
    $('zfExportMenu').hidden = true;
    $('zfExport').setAttribute('aria-expanded', 'false');
    if (back) $('zfExport').focus();
  }
  function menuKey(ev) {
    const rows = menuRows();
    const at = rows.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1 + rows.length, Home: 0, End: rows.length - 1 }[ev.key];
    if (to !== undefined) { ev.preventDefault(); rows[to % rows.length].focus(); }
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeMenu(true); }
    if (ev.key === 'Tab') closeMenu(true);
  }
  // A press anywhere else, or the keyboard gone elsewhere, closes it.
  document.addEventListener('pointerdown', (ev) => { if (!ev.target.closest('.zf-menu-box')) closeMenu(); });
  const chosen = (act) => () => { closeMenu(true); return act(); };

  registerActions({
    'zf:export': () => { if ($('zfExportMenu').hidden) openMenu(); else closeMenu(true); },
    'zf:menuKey': (ev) => menuKey(ev),
    'zf:saveAs': chosen(() => save(true)),
    'zf:exportWorkbook': chosen(exportWorkbook),
    'zf:exportCsv': chosen(exportCsv),
    'zf:saveDecisions': chosen(saveDecisions),
    'zf:exportForZotero': chosen(exportForZotero),
    'zf:copyDois': chosen(copyDois),
    'zf:copyEntries': chosen(copyEntries),
    'zf:copyDoi': (ev, el) => copy(el.dataset.doi, `${el.dataset.doi} copied. ${PASTE} ${AFTER}`),
    'zf:report': chosen(showReport),
    'zf:reportPrint': () => printReport(),
    'zf:reportSave': () => saveReport(),
    'zf:reportClose': () => $('zfReport').close(),
    'zf:reportKey': (ev) => reportKey(ev),
  });

  // What the files before this one use of it.
  Object.assign(ui, {
    missingWorks, closeMenu,
  });
}(ZFUi));
