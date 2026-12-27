/* ==========================================================================
   ZOTERIFY.HTML, THE PAGE: THE DOCUMENT SAVED

   The document with its citations written (zoterify-docx.js does it) and the
   comments that say what was left as text and why. What was written is read
   again and held against the document it was made from before it is handed
   over (zoterify-check.js): with a fault in it, it is held back, and given
   only when it is asked for all the same.

   What came of a save is the tab Saved: what was converted, what is to be
   done in Word now, what stayed text, and what was checked.

     state.saved   { fileName, bytes, faults, facts, held, place, made, of,
                   and what writeCitations gave: written, skipped (each
                   with `why`), summarised; the settings it was made with }

   The copy, its comments and what is said of it go by how things stood when
   the save was asked for. One may go on deciding while a long document is
   written: that is not in the copy, and the tab says so.
   ========================================================================== */
(function (ui) {
  'use strict';

  // What this file uses of the files before it.
  const {
    // zoterify-ui-core.js
    $, esc, state, readControls, saveSettings, setStatus, setProgress, tick, inTurn, plural, clip, citeHtml, fileStem,
    STATUS, NUMBER_STYLES, stand,
    // zoterify-ui-out.js
    download,
    // zoterify-ui-cards.js
    placeButton,
    // zoterify-ui-review.js
    renderAll,
  } = ui;

  const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const DOCM_TYPE = 'application/vnd.ms-word.document.macroEnabled.12';
  const typeOf = () => (/\.docm$/iu.test(state.doc.name) ? { type: DOCM_TYPE, ending: 'docm' } : { type: DOCX_TYPE, ending: 'docx' });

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
  /** The citations as they are to be written, each with where its references stand: { ..., items, stands: [{ ref, status, note }] }.
      All of them, those with nothing to write too: the writer says of each why it stays text. */
  const toWrite = (run) => run.parsed.groups.map((group) => {
    const each = group.refs.map((ref) => { const work = run.works.get(ref.key); return Object.assign({ ref, note: work.result.note }, stand(work)); });
    return Object.assign({}, group, { items: each.map((r) => r.item), stands: each });
  });
  /** The references of a citation that have no item, each once. */
  const unresolved = (group) => [...new Map(group.stands.filter((r) => !r.item).map((r) => [r.ref.key, r])).values()];
  /** Of a citation that is text for its references alone: whether the user wants it so. */
  const isMeant = (group) => unresolved(group).every((r) => r.status === 'left');

  /** The lines of the comment on a citation left as text; none where that is what the user decided. */
  function commentLines(group, reason, refused) {
    if (refused) return [`Zoterify matched this citation to the Zotero library but could not convert it: ${reason}.`];
    if (group.problem) return [`Zoterify read this as an in-text citation but left it as text: ${group.problem}.`];
    if (isMeant(group)) return null;
    const lines = ['Zoterify read this as an in-text citation but left it as text.'];
    for (const { ref, status, note } of unresolved(group)) lines.push(`${ref.label}: ${UNRESOLVED[status]}.${note ? ` ${note}` : ''}`);
    const resolved = group.items.filter(Boolean).length;
    if (resolved) {
      lines.push(`${resolved === 1 ? 'The other reference in it was' : `The other ${resolved} references in it were`} matched; a citation is converted only when all its references are.`);
    }
    return lines;
  }

  /** Why a place stayed text: what kept it, or the references in it that are not resolved, each with why. */
  function whyLeft({ group, reason }) {
    if (group.problem || group.items.every(Boolean)) return reason;
    return unresolved(group).map(({ ref, status }) => `${group.refs.length > 1 ? `${ref.label}: ` : ''}${UNRESOLVED[status]}`).join('; ');
  }

  /** Why each place was left as text, in words, counted. */
  function leftAsText(skipped) {
    const count = { missing: 0, undecided: 0, problem: 0, refused: 0, meant: 0 };
    for (const { group } of skipped) {
      if (group.problem) count.problem++;
      else if (group.items.every(Boolean)) count.refused++;
      else if (isMeant(group)) count.meant++;
      else if (unresolved(group).some((r) => STATUS[r.status][1] === 'none')) count.missing++;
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

  /** "8 of the 12 citations in the text": counted as To review counts them. */
  function shareWritten({ written, of: all }) {
    const n = written.length;
    return n < all ? `${n.toLocaleString('en')} of the ${plural(all, 'citation')}` : n === 1 ? 'The one citation' : `All ${plural(n, 'citation')}`;
  }

  /** The lines of the comment at the start of the document: what the
      analysis read and matched against, and what the save did, by the settings `s`. */
  function summaryLines(result, run, s) {
    const d = new Date();
    const two = (n) => String(n).padStart(2, '0');
    const when = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
    const lines = [
      `Zoterify, ${when}: this document was matched against ${run.dbName} (${run.scopeLabel}), with ${run.options.level} matching.`,
      `Found: ${plural(run.parsed.refs.length, 'reference')} in ${plural(run.parsed.groups.length, 'in-text citation')}${run.parsed.refs.some((ref) => ref.num !== null) ? `, of numbers written as ${NUMBER_STYLES[run.style]}` : ''}.`,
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
    const without = lists.length ? [...run.works.values()].filter(({ ref }) => !ref.entry && !ref.entries && !ref.target) : [];
    if (without.length) lines.push(`Cited, and not in the reference list: ${some(without.map((w) => w.label))}.`);
    if (run.apart.length) lines.push(`Not converted: ${plural(run.apart.length, 'citation')} in text boxes, headers and footers: ${some(run.apart.map((a) => clip(a.text, 60)))}.`);
    if (s.track) lines.push('In Word, accept the tracked changes before pressing Refresh in Zotero’s tab.');
    return lines;
  }

  /* ---------------------------------------------------------------------
     Saving
     --------------------------------------------------------------------- */
  const newName = () => `${fileStem()}_zotero.${typeOf().ending}`;
  /** What a copy depends on besides the analysis: with another of these it would be another. */
  const madeOf = () => { const s = state.settings; return [state.run, state.book.last(), JSON.stringify([s.track, s.keepTracking, s.author, s.boldNames, s.comment, s.summary])]; };
  const isStale = (saved) => madeOf().some((v, k) => v !== saved.made[k]);

  const same = (a, b) => a.length === b.length && a.every((v, k) => v === b[k]);

  /** A place chosen for the copy, or null when none was. Not the document itself: it is never written to. */
  async function choosePlace() {
    try {
      const { type, ending } = typeOf();
      const place = await window.showSaveFilePicker({ id: 'zoterify-copy', suggestedName: newName(), types: [{ description: 'Word document', accept: { [type]: [`.${ending}`] } }], ...(state.doc.handle ? { startIn: state.doc.handle } : {}) });
      const there = new Uint8Array(await (await place.getFile()).arrayBuffer());
      if (!(state.doc.handle && await place.isSameEntry(state.doc.handle)) && !same(there, new Uint8Array(state.doc.bytes))) return place;
      setStatus(`${place.name} is the document itself, which this page never changes. Choose another name for the copy.`, 'error');
    } catch (e) {
      if (!e || e.name !== 'AbortError') setStatus(`The place could not be chosen: ${e.message}.`, 'error');
    }
    return null;
  }

  async function writeTo(place, bytes) {
    const out = await place.createWritable();
    await out.write(bytes);
    await out.close();
  }
  /** A file made by choosing its place, and then not written: taken away again, where the browser can. */
  async function drop(place) {
    try { if (place && !(await place.getFile()).size) await place.remove(); } catch (e) { /* it stays, empty */ }
  }

  /** The document written, read again, and handed over: where the browser puts downloads, or in a place that is chosen first. */
  async function save(choose = false) {
    if (!state.run) return;
    const place = choose ? await choosePlace() : null;
    if (choose && !place) return;
    await inTurn(() => write(place));
  }

  async function write(place) {
    if (!state.run) return;
    readControls();
    saveSettings();
    const s = Object.assign({}, state.settings);
    const run = Object.assign({}, state.run);
    const made = madeOf();
    const groups = toWrite(run);
    if (!groups.some((g) => g.items.some(Boolean)) && !s.comment && !s.summary) {
      setStatus('Nothing is resolved yet, so there is nothing to write.', 'warn');
      await drop(place);
      return;
    }
    setStatus('Writing the Zotero citations…');
    setProgress(0.2);
    await tick();
    try {
      const pkg = await ZFDocx.open(state.doc.bytes, JSZip);
      const analysed = ZFDocx.analyse(pkg, { recode: run.options.recode });
      if (analysed.paras.length !== run.paras.length || !analysed.paras.every((p, k) => p.text === run.paras[k].text)) throw new Error('the document reads differently now than when it was analysed. Press Analyse again');
      const result = await ZFDocx.writeCitations(pkg, analysed, groups, {
        track: s.track, keepTracking: s.keepTracking, author: s.author, recode: run.options.recode, boldNames: s.boldNames,
        commentText: s.comment ? commentLines : null, summaryText: s.summary ? (so) => summaryLines(so, run, s) : null,
      });
      for (const left of result.skipped) left.why = whyLeft(left);
      setProgress(0.5);
      const bytes = await ZFDocx.save(pkg);
      setStatus('Reading the copy again, to check it…');
      setProgress(0.7);
      await tick();
      const { faults, facts } = await checked(pkg, bytes, result, s);
      if (faults.length) await drop(place); else if (place) await writeTo(place, bytes);
      state.saved = Object.assign(result, {
        fileName: place ? place.name : newName(), bytes, faults, facts, held: faults.length > 0, place: !!place, made, of: groups.length,
        track: s.track, author: s.author, keepTracking: s.keepTracking,
      });
      if (faults.length) setStatus('The copy did not pass its check, and was not saved. The tab Saved says what is wrong with it.', 'error');
      else handOver();
      renderAll();
      ui.showTab('saved');
    } catch (e) {
      await drop(place);
      setStatus(`Saving failed: ${e.message}.`, 'error');
      reportFailure('zoterify.save', e);
    } finally {
      setProgress(null);
    }
  }

  /** The copy read again beside the original. A check that cannot be made is a fault as well. */
  async function checked(pkg, bytes, result, s) {
    try {
      return await ZFCheck.check(Object.assign({ original: new Uint8Array(state.doc.bytes), saved: bytes }, ZFDocx.edits(pkg), { result, track: s.track, recode: state.run.options.recode }), JSZip);
    } catch (e) {
      reportFailure('zoterify.check', e);
      return { faults: [`it could not be checked (${e.message})`], facts: null };
    }
  }

  /** The copy given to the user, where it is not in its place already: with it the decisions are in a file, but for those made since. */
  function handOver() {
    const { saved } = state;
    if (!saved.place) download(saved.fileName, saved.bytes, typeOf().type);
    if (saved.made[1] === state.book.last()) state.unkept.delete(state.doc.name);
    setStatus(`Saved ${saved.fileName}. ${shareWritten(saved)} in the text ${saved.written.length === 1 ? 'is' : 'are'} now Zotero’s`
      + `${saved.skipped.length ? `; ${placesLeft(saved.skipped, 'with a comment')}` : ''}.`, saved.skipped.length ? 'warn' : 'ok');
  }

  /* ---------------------------------------------------------------------
     Saved
     --------------------------------------------------------------------- */
  const link = (action, label) => `<button type="button" class="zf-btn small secondary" data-on-click="${action}">${label}</button>`;

  function renderSaved() {
    const host = $('zfSaved');
    const { saved, run } = state;
    if (!saved || !run) { host.innerHTML = ''; return; }
    const out = [headHtml(saved)];
    if (!saved.held) out.push(stepsHtml(saved, run));
    if (saved.skipped.length) out.push(leftHtml(saved, run));
    if (run.apart.length) {
      out.push(`<section><h3>In text boxes, headers and footers<small>${run.apart.length.toLocaleString('en')}</small></h3><p>What stands there is not converted: put these in with Zotero, in Word.</p>`
        + `<ul class="zf-left">${run.apart.slice(0, 60).map((a) => `<li><b>${esc(a.text)}</b> <span class="zf-where">${esc(a.where)}</span></li>`).join('')}${run.apart.length > 60 ? `<li class="more">and ${(run.apart.length - 60).toLocaleString('en')} more</li>` : ''}</ul></section>`);
    }
    if (!saved.held) out.push(checkHtml(saved));
    host.innerHTML = out.join('');
  }

  function headHtml(saved) {
    if (saved.held) {
      return '<div class="zf-saved-head error"><h2>The copy was not saved</h2>'
        + `<p>It was read again before it was to be saved, and is not as it should be: ${saved.faults.map(esc).join('; ')}.</p>`
        + '<p>Your document is as it was. Another way may work: untick <em>Comment on each citation left as text</em> or <em>Record every conversion as a tracked change</em> and save again, or save the document anew in Word and open that. If you take the copy all the same, look it over in Word before you use it.</p>'
        + `<div class="zf-step-buttons">${link('zf:saveAnyway', 'Save it all the same')}</div></div>`;
    }
    const one = saved.written.length === 1;
    const lines = [`${shareWritten(saved)} in the text ${one ? 'is' : 'are'} Zotero’s in this copy${saved.track ? `, ${one ? '' : 'each '}a tracked change by “${esc(saved.author)}”` : ''}. Track Changes is ${saved.keepTracking ? 'on' : 'off'} in it. Your own document is as it was.`];
    const named = namedCitations(saved.written);
    if (named.citations) lines.push(`${plural(named.citations, 'citation')} by abbreviated name ${named.citations === 1 ? 'keeps its' : 'keep their'} text: Zotero leaves ${named.citations === 1 ? 'it' : 'them'} as written.`);
    if (saved.summarised) lines.push('A comment at the start of the copy says what was done and what was not.');
    if (saved.faults.length) lines.push(`<b>It did not pass its check</b>: ${saved.faults.map(esc).join('; ')}. Look it over in Word before you use it.`);
    const stale = state.changed ? `<p class="zf-stale">You changed the ${state.changed} after the analysis, and that is not in the copy. <button type="button" class="zf-btn tiny" data-on-click="zf:analyse">Analyse again</button></p>`
      : isStale(saved) ? '<p class="zf-stale">You have changed something since, and that is not in the copy. <button type="button" class="zf-btn tiny" data-on-click="zf:save">Save again</button></p>' : '';
    return `<div class="zf-saved-head ${saved.skipped.length || saved.faults.length ? 'warn' : 'ok'}"><h2>Saved ${esc(saved.fileName)}</h2>${lines.map((l) => `<p>${l}</p>`).join('')}${stale}`
      + `<div class="zf-step-buttons">${saved.place ? '' : link('zf:downloadAgain', 'Download it again')}${link('zf:report', 'Report…')}</div></div>`;
  }

  /** What is left to do, in Word: by what was saved, and what the document has. */
  function stepsHtml(saved, run) {
    if (!saved.written.length) return '';
    const steps = [`Open <b>${esc(saved.fileName)}</b>${saved.track ? ' and look the changes over: the typed citation is struck through, and the one from Zotero stands beside it.' : '.'}`];
    if (saved.track) {
      steps.push(`<b>Accept the changes</b>: Review → Accept → Accept All Changes.${run.inventory.revisions ? ` There are changes by others in it too: to accept these alone, show only those by “${esc(saved.author)}” first (Review → Show Markup → Specific People), and choose Accept All Changes Shown.` : ''} Zotero wants its citations not to be tracked changes.`);
    }
    steps.push('Press <b>Refresh</b> in Zotero’s tab. The first time, Zotero asks for a citation style; then it formats every citation in it.');
    if (run.parsed.lists.length) {
      steps.push(`The reference list is still the typed one. Put the cursor where Zotero’s is to stand, press <b>Add/Edit Bibliography</b>, and delete the typed one.${run.uncited.length ? ` Zotero’s has the works that are cited: ${plural(run.uncited.length, 'entry', 'entries')} of yours that nothing cites ${run.uncited.length === 1 ? 'is' : 'are'} not in it, unless you add ${run.uncited.length === 1 ? 'it' : 'them'} there.` : ''}`);
    }
    return `<section><h3>Now, in Word</h3><ol class="zf-now">${steps.map((s) => `<li>${s}</li>`).join('')}</ol></section>`;
  }

  /** The places left as text: where, with the way there while the text is read so, and why. */
  function leftHtml(saved, run) {
    const { groups, refs } = run.parsed;
    const place = ({ para, refs: [first] }) => {
      const i = refs.findIndex((r) => groups[r.group].para === para && r.span[0] === first.span[0]);
      return i < 0 ? `<span class="zf-where">${esc(run.labels[para])}</span>` : placeButton(i);
    };
    const rows = saved.skipped.slice(0, 200).map((s) => `<li><b>${citeHtml(Object.assign({}, s.group, { text: clip(s.group.text, 120) }))}</b> ${place(s.group)} ${esc(s.why)}</li>`);
    if (saved.skipped.length > 200) rows.push(`<li class="more">and ${(saved.skipped.length - 200).toLocaleString('en')} more</li>`);
    return `<section><h3>What stayed text<small>${saved.skipped.length.toLocaleString('en')}</small></h3><p>${placesLeft(saved.skipped, 'with a Word comment that says why')}.</p><ul class="zf-left">${rows.join('')}</ul></section>`;
  }

  /** What was looked at when the copy was read again. */
  function checkHtml({ facts, faults }) {
    if (faults.length || !facts) return '';
    const n = (k, one, many) => plural(k, one, many);
    const done = [
      `With the changes rejected it is your document again, and with them accepted it reads as before: ${n(facts.paragraphs, 'paragraph')} compared, with their formatting, tables and notes.`,
      `${n(facts.citations, 'new citation')}: each has its text, and the items it is to cite.`,
      `${n(facts.others, 'other part')} of the file, such as pictures, styles and headers, ${facts.others === 1 ? 'is' : 'are'} the same to the last byte.`,
    ];
    if (facts.comments) done.push(`${n(facts.comments, 'comment')}: each has its place.`);
    return `<section><h3>What was checked</h3><p>The copy was read again before it was saved, and held against your document.</p><ul class="zf-checked">${done.map((d) => `<li>${d}</li>`).join('')}</ul></section>`;
  }

  registerActions({
    'zf:save': () => save(),
    'zf:saveAnyway': () => { Object.assign(state.saved, { held: false, place: false }); handOver(); renderAll(); },
    'zf:downloadAgain': () => handOver(),
  });

  // What the files after this one use of it, and those before it.
  Object.assign(ui, {
    save, renderSaved,
  });
}(ZFUi));
