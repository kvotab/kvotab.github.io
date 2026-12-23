/* ==========================================================================
   ZOTERIFY.HTML, THE PAGE: WHAT IT GIVES

   The document with its citations written (zoterify-docx.js does it), the
   comments that say what was left as text and why, the report of a save;
   and under Export the references as a table, and the works the library
   lacks in the ways Zotero takes them: a file to import, and the DOIs for
   its Add Item by Identifier.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // zoterify-ui-core.js
    $, esc, state, readControls, saveSettings, setStatus, setProgress, tick, inTurn, plural, clip, fileStem,
    STATUS, stand, workOf, worksInOrder,
    // zoterify-ui-cards.js
    groupOf, itemText,
    // zoterify-ui-review.js
    renderAll,
  } = ui;

  const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  function download(name, data, type) {
    const blob = new Blob([data], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /* ---------------------------------------------------------------------
     The comments
     --------------------------------------------------------------------- */
  // Why a reference is left unresolved, for the comment on its citation.
  const UNRESOLVED = {
    none: 'not found in the Zotero library',
    dismissed: 'none of the items offered was the right one',
    unlinked: 'its match was unlinked',
    ambiguous: 'several items fit, and none was chosen',
    year: 'an item from another year fits, but it was not confirmed',
    possible: 'only loose matches were found, and none was chosen',
    left: 'left as text on purpose',
  };
  const statusOf = (ref) => stand(state.run.works.get(ref.key)).status;
  const unresolved = (group) => group.refs.filter((ref, k) => !group.items[k]);
  /** Whether a citation is text because the user wants it so: nothing else keeps it. */
  const isMeant = (group) => !group.problem && unresolved(group).length > 0 && unresolved(group).every((ref) => statusOf(ref) === 'left');

  /** The lines of the comment on a citation left as text; none where that is what the user decided. */
  function commentLines(group, reason, refused) {
    if (refused) return [`Zoterify matched this citation to the Zotero library but could not convert it: ${reason}.`];
    if (group.problem) return [`Zoterify read this as an in-text citation but left it as text: ${group.problem}.`];
    if (isMeant(group)) return null;
    const lines = ['Zoterify read this as an in-text citation but left it as text.'];
    const said = new Set();
    for (const ref of unresolved(group)) {
      if (said.has(ref.key)) continue;
      said.add(ref.key);
      const { note } = state.run.works.get(ref.key).result;
      lines.push(`${ref.label}: ${UNRESOLVED[statusOf(ref)] || 'not resolved'}.${note ? ` ${note}` : ''}`);
    }
    const resolved = group.items.filter(Boolean).length;
    if (resolved) {
      lines.push(`${resolved === 1 ? 'The other reference in it was' : `The other ${resolved} references in it were`} matched; a citation is converted only when all its references are.`);
    }
    return lines;
  }

  /** Why each place was left as text, in words, counted. */
  function leftAsText(skipped) {
    const count = { missing: 0, undecided: 0, problem: 0, refused: 0, meant: 0 };
    for (const { group } of skipped) {
      if (group.problem) count.problem++;
      else if (group.items.every(Boolean)) count.refused++;
      else if (isMeant(group)) count.meant++;
      else if (unresolved(group).some((ref) => STATUS[statusOf(ref)][1] === 'none')) count.missing++;
      else count.undecided++;
    }
    return [
      [count.missing, 'with a reference not found in the library'], [count.undecided, 'with a reference not yet decided'],
      [count.meant, 'left so on purpose'], [count.refused, 'that could not be replaced safely'], [count.problem, 'with a year that has no author'],
    ].filter(([n]) => n).map(([n, what]) => `${n.toLocaleString('en')} ${what}`).join(', ');
  }

  /** Of the citations written, those by abbreviated name, and how many of
      the names in them were not in bold. */
  function namedCitations(written) {
    const named = written.filter((w) => w.group.refs.some((r) => r.abbrev));
    return { citations: named.length, notBold: named.reduce((k, w) => k + w.group.refs.filter((r) => r.at && r.bold === false).length, 0) };
  }

  /** How many references the citations written hold. */
  const referencesIn = (written) => written.reduce((k, w) => k + w.group.refs.length, 0);

  /** "3 places left as text, each with a comment": `commented` says what each comment is. */
  function placesLeft(skipped, commented) {
    const n = skipped.filter((s) => s.commented).length;
    return `${plural(skipped.length, 'place')} left as text${n ? `, ${n === skipped.length ? 'each' : n} ${commented}` : ''}`;
  }

  /** The lines of the comment at the start of the document: what the
      analysis read and matched against, and what the save did. */
  function summaryLines(result) {
    const { run } = state;
    const s = state.settings;
    const d = new Date();
    const two = (n) => String(n).padStart(2, '0');
    const when = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
    const lines = [
      `Zoterify, ${when}: this document was matched against ${run.dbName} (${run.scopeLabel}), with ${run.options.level} matching.`,
      `Found: ${plural(run.parsed.refs.length, 'reference')} in ${plural(run.parsed.groups.length, 'in-text citation')}.`,
    ];
    lines.push(`Converted: ${plural(referencesIn(result.written), 'reference')} in ${plural(result.written.length, 'Zotero citation')}${s.track ? `, each a tracked change by ${s.author}` : ''}.`);
    if (result.skipped.length) {
      const commented = result.skipped.filter((x) => x.commented).length;
      lines.push(`Left as text: ${plural(result.skipped.length, 'citation')} (${leftAsText(result.skipped)})${!commented ? '' : commented === result.skipped.length ? '; each has a comment saying why' : `; ${commented.toLocaleString('en')} of them ${commented === 1 ? 'has' : 'have'} a comment saying why`}.`);
    } else {
      lines.push('Left as text: none.');
    }
    const named = namedCitations(result.written);
    if (named.citations) {
      const now = named.notBold === 1 ? ' and now is' : ' and now are';
      const plain = !named.notBold ? '' : `; ${plural(named.notBold, 'name was', 'names were')} not in bold${s.boldNames ? now : ''}`;
      lines.push(`By abbreviated name: ${plural(named.citations, 'citation')}, each keeping the name as its text, which Zotero leaves as it is${plain}.`);
    }
    if (run.kept.length) lines.push(`Left as they were: ${plural(run.kept.length, 'Zotero citation')} already in the document.`);
    const { lists } = run.parsed;
    const entries = lists.reduce((n, l) => n + l.entries.length, 0);
    const which = `Reference list${lists.length > 1 ? 's' : ''}: ${lists.length > 1 ? `${lists.length} with ` : ''}${plural(entries, 'entry', 'entries')}`;
    const some = (list) => `${list.slice(0, 10).join(' | ')}${list.length > 10 ? ' | …' : ''}`;
    if (!lists.length) lines.push('No reference list was found, so none was checked.');
    else if (!run.uncited.length) lines.push(`${which}, every one cited.`);
    else lines.push(`${which}; ${plural(run.uncited.length, 'entry is', 'entries are')} cited nowhere: ${some(run.uncited.map((e) => clip(e.text, 90)))}`);
    const without = lists.length ? worksInOrder().filter(({ ref }) => !ref.entry && !ref.entries && !ref.target) : [];
    if (without.length) lines.push(`Cited, and not in the reference list: ${some(without.map((w) => w.label))}.`);
    lines.push('Not read: text boxes, headers and footers.');
    if (s.track) lines.push('In Word, accept the tracked changes before pressing Refresh in Zotero’s tab.');
    return lines;
  }

  /* ---------------------------------------------------------------------
     Saving
     --------------------------------------------------------------------- */
  const save = () => inTurn(async () => {
    const { run } = state;
    if (!run) return;
    readControls();
    saveSettings();
    const s = state.settings;
    const all = run.parsed.groups.map((g) => Object.assign({}, g, { items: g.refs.map((ref) => stand(run.works.get(ref.key)).item) }));
    // Unresolved citations go to the writer only to be commented or counted.
    const groups = s.comment || s.summary ? all : all.filter((g) => g.items.some(Boolean));
    if (!all.some((g) => g.items.some(Boolean)) && !s.comment && !s.summary) {
      setStatus('Nothing is resolved yet, so there is nothing to write.', 'warn');
      return;
    }
    setStatus('Writing the Zotero citations…');
    setProgress(0.3);
    await tick();
    try {
      const pkg = await ZFDocx.open(state.doc.bytes, JSZip);
      const analysed = ZFDocx.analyse(pkg, { recode: run.options.recode });
      const same = analysed.paras.length === run.paras.length && analysed.paras.every((p, k) => p.text === run.paras[k].text);
      if (!same) throw new Error('the document reads differently now than when it was analysed; press Analyse again');
      const result = await ZFDocx.writeCitations(pkg, analysed, groups, {
        track: s.track, keepTracking: s.keepTracking, author: s.author, recode: run.options.recode, boldNames: s.boldNames,
        commentText: s.comment ? commentLines : null, summaryText: s.summary ? summaryLines : null,
      });
      setProgress(0.8);
      const bytes = await ZFDocx.save(pkg);
      const fileName = `${fileStem()}_zotero.${/\.docm$/i.test(state.doc.name) ? 'docm' : 'docx'}`;
      state.lastSaved = bytes;
      download(fileName, bytes, DOCX_TYPE);
      state.report = Object.assign(result, { fileName, track: s.track, author: s.author, keepTracking: s.keepTracking });
      setStatus(`Saved ${fileName}: ${plural(referencesIn(result.written), 'reference')} in ${plural(result.written.length, 'Zotero citation')}`
        + `${result.skipped.length ? `; ${placesLeft(result.skipped, 'with a comment')} (see “Resolved”)` : ''}`
        + `${result.summarised ? '; a summary comment at the start' : ''}.`
        + ' In Word, accept the changes, then press Refresh in the Zotero tab.', result.skipped.length ? 'warn' : 'ok');
      renderAll();
    } catch (e) {
      setStatus(`Saving failed: ${e.message}`, 'error');
      reportFailure('zoterify.save', e);
    } finally {
      setProgress(null);
    }
  });

  /** What the last save did, as the box over Resolved. */
  function reportHtml(rep) {
    const parts = [`<div class="zf-report${rep.skipped.length ? ' warn' : ''}"><h4>Saved ${esc(rep.fileName)}</h4>`
      + `${plural(referencesIn(rep.written), 'reference')} written as ${plural(rep.written.length, 'Zotero citation')}${rep.track ? `, each a tracked change by “${esc(rep.author)}”` : ''}.`
      + ` Track Changes is ${rep.keepTracking ? 'on' : 'off'} in the saved document.`];
    const named = namedCitations(rep.written);
    if (named.citations) {
      parts.push(` ${plural(named.citations, 'citation')} by abbreviated name ${named.citations === 1 ? 'keeps its' : 'keep their'} text: Zotero leaves ${named.citations === 1 ? 'it' : 'them'} as written.`);
    }
    if (rep.summarised) parts.push(' A comment at the start of the document says what was done and what was not.');
    if (rep.skipped.length) {
      parts.push(`<br>${placesLeft(rep.skipped, 'with a Word comment saying why')}:<ul>`);
      for (const s of rep.skipped.slice(0, 60)) {
        parts.push(`<li><b>${esc(clip(s.group.text, 120))}</b> <span class="zf-where">${esc(state.run.labels[s.group.para])}</span>: ${isMeant(s.group) ? 'left as text on purpose' : esc(s.reason)}.</li>`);
      }
      if (rep.skipped.length > 60) parts.push(`<li>and ${rep.skipped.length - 60} more.</li>`);
      parts.push('</ul>');
    }
    parts.push('</div>');
    return parts.join('');
  }

  /* ---------------------------------------------------------------------
     Export
     --------------------------------------------------------------------- */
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

  /** Every reference and where it stands, then the uncited entries, as CSV. */
  function exportCsv() {
    const { run } = state;
    const rows = [['where', 'citation', 'reference', 'state', 'zotero key', 'zotero item', 'reference list entry']];
    run.parsed.refs.forEach((ref, i) => {
      const s = stand(workOf(i));
      const g = groupOf(ref);
      rows.push([run.labels[g.para], g.text, ref.label, STATUS[s.status][0], s.item ? s.item.key : '', itemText(s.item),
        ref.entry ? ref.entry.text : (ref.entries || []).map((e) => e.text).join(' | ')]);
    });
    for (const e of run.uncited) rows.push([run.labels[e.para], '', '', 'uncited entry', '', '', e.text]);
    const csv = rows.map((row) => row.map(kvotCsvCell).join(',')).join('\r\n');
    download(`${fileStem()}_zoterify.csv`, `\ufeff${csv}\r\n`, 'text/csv;charset=utf-8');
    setStatus(`Saved ${fileStem()}_zoterify.csv: ${plural(run.parsed.refs.length, 'reference')} and ${plural(run.uncited.length, 'uncited entry', 'uncited entries')}.`, 'ok');
  }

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

  async function copy(text, said) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      setStatus('The browser did not let the page copy.', 'error');
      return;
    }
    setStatus(said, 'ok');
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

  /* The menu over the Export button. */
  function renderMenu() {
    const { entries, without } = missingWorks();
    const dois = doisIn(entries).length;
    const row = (action, title, about, off) => `<button type="button" role="menuitem" tabindex="-1" ${action}${off ? ' disabled' : ''}><b>${title}</b><span>${about}</span></button>`;
    $('zfExportMenu').innerHTML = row('data-on-click="zf:exportCsv"', 'All references', 'where each stands and the item it is linked to: a .csv')
      + `<div class="zf-menu-head">${entries.length ? `Not in the library: ${plural(entries.length, 'work')} of the reference list` : 'Nothing the reference list has is known to be missing from the library'}${without.length ? `${entries.length ? ', and' : ';'} ${plural(without.length, 'reference')} not found ${without.length === 1 ? 'has' : 'have'} no entry to go by` : ''}</div>`
      + row('data-on-click="zf:exportForZotero"', 'For Zotero', `the ${entries.length === 1 ? 'entry as an item' : 'entries as items'} to import: a .json`, !entries.length)
      + row('data-on-click="zf:copyDois"', 'Copy the DOIs', dois ? `${dois.toLocaleString('en')}, for Add Item by Identifier` : 'the entries have none', !dois)
      + row('data-on-click="zf:copyEntries"', 'Copy the entries', 'as text, a line each', !entries.length);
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
  document.addEventListener('pointerdown', (ev) => { if (!ev.target.closest('.zf-menu-box')) closeMenu(false); });
  const chosen = (act) => () => { closeMenu(true); return act(); };

  registerActions({
    'zf:save': () => save(),
    'zf:export': () => { if ($('zfExportMenu').hidden) openMenu(); else closeMenu(true); },
    'zf:menuKey': (ev) => menuKey(ev),
    'zf:exportCsv': chosen(exportCsv),
    'zf:exportForZotero': chosen(exportForZotero),
    'zf:copyDois': chosen(copyDois),
    'zf:copyEntries': chosen(copyEntries),
    'zf:copyDoi': (ev, el) => copy(el.dataset.doi, `${el.dataset.doi} copied. ${PASTE} ${AFTER}`),
  });

  // What the files after this one use of it, and those before it.
  Object.assign(ui, {
    save, reportHtml, missingWorks,
  });
}(ZFUi));
