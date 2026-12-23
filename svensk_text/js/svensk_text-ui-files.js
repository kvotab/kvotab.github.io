/* ==========================================================================
   SVENSK_TEXT.HTML, THE PAGE: FILES IN, AND WHAT THIS BROWSER KEEPS

   A subtitle file, English or Swedish, or a film: chosen by the button or
   dropped on the page, one or a few at a time. A film may have its subtitles
   in it (svensk_text-film.js), and is shown behind the preview. A Swedish
   file goes beside the English one that is open, or an English one beside
   the Swedish.

   The work is kept in this browser only (localStorage), so that it is there
   after a reload; the film is not, since a page cannot open a file by itself.
   ========================================================================== */
(function (ui) {
  'use strict';

  const {
    // svensk_text-ui-core.js
    S, $, DEFAULTS, el, plural, say, makeProject, prepare, unsaved, setProject, change, pendingIds, flush,
    // svensk_text-ui-engines.js
    openSample,
    // svensk_text-ui-stage.js
    showFilm, closeFilm, stopPlay,
    // svensk_text-ui-list.js
    commitEdit,
    // svensk_text-ui-panels.js
    setAlert, renderSave, showAlert, saveFile, toggle, renderHistory,
  } = ui;
  const { decodeBytes, parseSubtitles, unroll } = ST_CORE;

  const KEY = 'kvot-st-v1';

  /* ---------- this browser's memory of the work ---------- */
  let saveTimer = 0;
  function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 700); }
  function saveNow() {
    clearTimeout(saveTimer);
    let kept = true;
    try {
      localStorage.setItem(KEY + ':settings', JSON.stringify(S.set));
      if (S.p && S.p.kind === 'file') localStorage.setItem(KEY + ':project', JSON.stringify({ p: S.p, sel: S.sel }));
    } catch { kept = !S.p || S.p.kind !== 'file'; }         // storage full or blocked: the work goes on without it, and the page says so
    if (kept === S.kept) return;
    S.kept = kept;
    renderSave();
    if (!kept) say('This browser has no room to keep the work. Save it before you close the page.', 'warn');
  }
  function loadSaved() {
    try { const s = JSON.parse(localStorage.getItem(KEY + ':settings') || 'null'); if (s && typeof s === 'object') S.set = { ...DEFAULTS, ...s }; } catch { /* ignore */ }
    if (S.set.engine !== 'chrome' && S.set.engine !== 'opus') S.set.engine = 'chrome';
    try {
      const d = JSON.parse(localStorage.getItem(KEY + ':project') || 'null');
      if (d && d.p && Array.isArray(d.p.cues) && d.p.cues.length) return { p: upToDate(d.p), sel: d.sel };
    } catch { /* ignore */ }
    return null;
  }
  // Work kept by an earlier version of the page has no labels of who speaks, and the text before an edit as prev.
  function upToDate(p) {
    if (p.v >= 2) return p;
    p.v = 2;
    p.rev = 1; p.saved = 0;
    for (const c of p.cues) { c.mt = c.by === 'you' ? c.prev ?? null : c.sv; delete c.prev; delete c.notes; delete c.via; c.pieces = null; }
    p.labels = [...ST_CORE.speakerLabels(p.cues.map(c => c.raw))];
    return p;
  }
  function forgetProject() { clearTimeout(saveTimer); try { localStorage.removeItem(KEY + ':project'); } catch { /* ignore */ } }

  /* ---------- a question, in the page's own dialog ---------- */
  let answer = null;
  // Resolves to the choice's value, or 'yes', or 'other', or null when it was waved away.
  function ask({ title, text, choices, yes, other, no = 'Cancel', value }) {
    if (answer) answer(null);
    const d = $('#st-confirm'), list = $('#st-confirm-list');
    $('#st-confirm-title').textContent = title;
    $('#st-confirm-text').textContent = text || '';
    $('#st-confirm-text').hidden = !text;
    list.replaceChildren(...(choices || []).map((c, i) => {
      const l = el('label', 'st-choice' + (c.off ? ' st-off' : '')), r = el('input', '', null, { type: 'radio', name: 'st-choice', value: c.value, disabled: !!c.off });
      r.checked = value != null ? c.value === value : i === 0;
      l.append(r, el('b', '', c.label), el('span', 'st-fine', c.note || ''));
      return l;
    }));
    list.hidden = !(choices && choices.length);
    $('#st-confirm-bar').hidden = true;
    for (const [id, label] of [['st-confirm-yes', yes], ['st-confirm-other', other], ['st-confirm-no', no]]) { const b = $('#' + id); b.hidden = !label; b.textContent = label || ''; }
    return new Promise(done => {
      answer = v => { answer = null; if (d.open) d.close(); done(v); };
      if (!d.open) d.showModal();
      (choices && choices.length ? list.querySelector('input:checked') : $('#st-confirm-yes')).focus();
    });
  }
  function reply(which) {
    if (!answer) return;
    const r = $('#st-confirm-list input:checked');
    answer(which === 'yes' && r ? r.value : which);
  }
  // The same dialog with a bar in it, while a long file is read. Returns { move(part), stopped(), end() }.
  function wait(title, text) {
    let gone = false;
    ask({ title, text, no: 'Cancel' }).then(() => { gone = true; });
    $('#st-confirm-bar').hidden = false;
    $('#st-confirm-fill').style.width = '0';
    $('#st-confirm-no').focus();
    return { move: p => { $('#st-confirm-fill').style.width = Math.round(p * 100) + '%'; }, stopped: () => gone, end: () => { if (answer && !gone) answer(null); } };
  }

  /* ---------- opening ---------- */
  const FILM = /\.(?:mkv|mk3d|webm|mp4|m4v|mov|avi|mpe?g|m2?ts|wmv|flv|ogv)$/i;
  const isFilm = f => /^video\//.test(f.type) || FILM.test(f.name);
  class Said extends Error {}
  async function readSubtitles(file) {
    if (file.size > 20 * 1024 * 1024) throw new Said(`${file.name} is larger than 20 MB, which is far more than a subtitle file. Pick the .srt file.`);
    let parsed;
    try { parsed = parseSubtitles(decodeBytes(new Uint8Array(await file.arrayBuffer()))); }
    catch { throw new Said(`Couldn’t read ${file.name}. Pick an English .srt, .vtt or .ass file.`); }
    if (!parsed.length) throw new Said(`No subtitles found in ${file.name}. Pick an English .srt, .vtt or .ass file.`);
    return { name: file.name, parsed, lang: ST_WORK.language(parsed.map(c => c.raw)) };
  }
  async function openFiles(files) {
    files = Array.from(files || []);
    if (!files.length) return;
    if (S.job.running) { setAlert('Stop the current translation before opening another file.', 'bad'); showAlert(); return; }
    if (S.editing) { commitEdit(); flush(); }
    stopPlay(true);
    try {
      const film = files.find(isFilm), subs = [];
      for (const f of files) if (!isFilm(f)) subs.push(await readSubtitles(f));
      if (!subs.length) { await openFilm(film); return; }
      const english = subs.find(s => s.lang !== 'sv'), swedish = subs.find(s => s.lang === 'sv');
      if (english) { if (!await openEnglish(english, !!swedish)) return; if (swedish) putBeside(swedish, true); }
      else if (!await openSwedish(swedish)) return;
      if (film) showFilm(film, await ST_FILM.look(film).catch(() => null));
      if (subs.length > (english && swedish ? 2 : 1)) say(`One film at a time: ${(english || swedish).name} is open.`, 'warn');
    } catch (e) {
      setAlert(e instanceof Said || e instanceof ST_FILM.Unreadable ? e.message : `Couldn’t read ${files[0].name}.`, 'bad');
      showAlert();
      if (!(e instanceof Said || e instanceof ST_FILM.Unreadable)) throw e;
    }
  }
  // May what is open be let go of? Asked only when there is something in it that has not been saved.
  async function letGo(name) {
    if (!unsaved()) return true;
    const a = await ask({ title: `Open ${name}?`, text: `The translation of ${S.p.name} has changes you have not saved. This browser keeps one film at a time.`, yes: 'Save it, then open', other: 'Open without saving' });
    if (a === 'yes') saveFile();
    return !!a;
  }
  // The English does not look as it does in the file, and the page says why.
  const sayCapitals = p => { if (p.capitals) setAlert(`${p.name} is written all in capitals. Its English is shown in ordinary letters here, and some names may lack their capital.`, 'info'); };
  function begin(p, filmName) {
    closeFilm();
    setAlert('');
    toggle('st-save-panel', false);
    toggle('st-times-panel', false);
    if (filmName) p.film = filmName;
    setProject(p);
    saveNow();
    sayCapitals(p);
    $('#st-content').scrollTo({ top: 0 });
  }
  async function openEnglish(s, more) {
    const p = S.p, alone = p.kind === 'file' && !p.cues.some(c => c.raw);
    if (alone && !more && s.lang === 'en') {
      const a = await ask({ title: s.name, yes: 'Open', choices: [{ value: 'beside', label: `Put it beside the Swedish of ${p.name}`, note: 'The Swedish keeps its subtitles and its times.' }, { value: 'alone', label: 'Open it by itself', note: 'To translate it anew.' }] });
      if (!a) return false;
      if (a === 'beside') { besideSwedish(s); return true; }
    }
    if (!await letGo(s.name)) return false;
    begin(makeProject(s.name, s.parsed, 'file'));
    if (!s.lang && s.parsed.length > 12) setAlert(`${s.name} doesn’t look like English. The translators here take English only.`, 'info');
    return true;
  }
  async function openSwedish(s) {
    const p = S.p;
    if (p.kind === 'file' && p.cues.some(c => c.raw)) {
      const a = await ask({ title: `${s.name} is in Swedish`, yes: 'Open', choices: [{ value: 'beside', label: `Put it beside the English of ${p.name}`, note: 'To check it, or to go on with it. It takes the place of the Swedish that is there.' }, { value: 'alone', label: 'Open it by itself', note: 'To check it and save it again.' }] });
      if (!a) return false;
      if (a === 'beside') { putBeside(s); return true; }
    }
    if (!await letGo(s.name)) return false;
    begin(makeProject(s.name, s.parsed, 'file', { swedish: true }));
    return true;
  }
  function matched(r, total, undo) {
    saveNow();
    if (r.both < total * 0.6) { say(`Only ${r.both} of ${total} found their English by the times. The two files may be of different versions of the film.`, 'warn', undo); return; }
    const todo = pendingIds().length;
    say(`The Swedish is beside the English.${todo ? ` ${plural(todo, 'subtitle is', 'subtitles are')} not translated: press Resume for those.` : ''}`, 'ok', undo);
  }
  // A Swedish file beside the English that is open; its own cutting and its own times are kept.
  function putBeside(s, fresh) {
    const p = S.p, r = ST_WORK.beside(p.cues.filter(c => c.raw), s.parsed);
    change(`${s.name} put beside the English`, null, () => { p.cues = r.cues; prepare(p); });
    if (fresh) { S.hist.back = []; renderHistory(); }
    matched(r, s.parsed.length, !fresh);
  }
  function besideSwedish(s) {
    const p = S.p, asFile = p.cues.map(c => ({ start: c.start, end: c.end, raw: (c.pos || '') + (c.ital ? `<i>${c.sv || ''}</i>` : c.sv || '') })), e = makeProject(s.name, s.parsed, 'file'), r = ST_WORK.beside(e.cues, asFile);
    change(`the English of ${s.name} put beside it`, null, () => { p.cues = r.cues; prepare(p); });
    matched(r, asFile.length, true);
    sayCapitals(e);
  }

  /* ---------- a film ---------- */
  function trackName(t) {
    const lang = ST_FILM.langName(t.lang), more = [t.name && !new RegExp(`^${lang}$`, 'i').test(t.name) ? t.name : '', t.sdh && !/sdh|cc|hearing/i.test(t.name) ? 'with sound descriptions' : '', t.forced && !/forced/i.test(t.name) ? 'only what is not in English' : ''].filter(Boolean);
    return lang + (more.length ? ` (${more.join(', ')})` : '');
  }
  async function openFilm(file) {
    const look = await ST_FILM.look(file).catch(e => { if (!(e instanceof ST_FILM.Unreadable)) throw e; return null; });
    const text = look ? look.subs.filter(t => t.text) : [], open = S.p.kind === 'file', best = look && ST_FILM.best(look);
    if (!text.length) {
      showFilm(file, look);
      const pictures = look && look.subs.length;
      setAlert(`${file.name} has ${pictures ? 'its subtitles as pictures, which can’t be read as text' : look ? 'no subtitles in it' : 'no subtitles this page can read'}. ${open ? 'It is shown with the subtitles that are open.' : 'Open an English .srt file for it.'}`, 'info');
      showAlert();
      return;
    }
    const choices = [...(open ? [{ value: 'show', label: `None: show it with ${S.p.name}`, note: 'The subtitles that are open stay.' }] : []),
      ...look.subs.map(t => ({ value: 't' + t.id, label: trackName(t), note: t.text ? t.format : `${t.format}: ${t.why}`, off: !t.text }))];
    const same = open && (S.p.film === file.name || S.p.name === file.name);
    // One track and nothing open: there is nothing to ask.
    const a = !open && look.subs.length === 1 ? 't' + text[0].id : await ask({ title: file.name, text: `The film has ${plural(look.subs.length, 'subtitle track')} in it. Which one shall be opened?`, choices, value: same ? 'show' : best ? 't' + best.id : 't' + text[0].id, yes: 'Open' });
    if (!a) return;
    if (a === 'show') { showFilm(file, look); return; }
    const t = look.subs.find(x => 't' + x.id === a);
    if (!await letGo(`the subtitles in ${file.name}`)) return;
    const w = wait(file.name, `Reading the subtitles (${trackName(t)}) out of the film…`);
    let parsed;
    try { parsed = await ST_FILM.subtitles(file, look, t.id, { onProgress: w.move, stopped: w.stopped }); }
    finally { if (w.stopped()) parsed = null; w.end(); }
    if (!parsed) return;
    parsed = unroll(parsed.filter(c => ST_CORE.stripTags(c.raw).trim()));
    if (!parsed.length) throw new Said(`That track of ${file.name} has no subtitles in it.`);
    const swedish = ST_WORK.language(parsed.map(c => c.raw)) === 'sv';
    begin(makeProject(file.name, parsed, 'file', { swedish }), file.name);
    showFilm(file, look);
  }

  /* ---------- closing ---------- */
  async function closeProject() {
    if (S.job.running) { setAlert('Stop the translation before closing the file.', 'bad'); showAlert(); return; }
    if (S.editing) { commitEdit(); flush(); }
    if (unsaved()) {
      const a = await ask({ title: `Close ${S.p.name}?`, text: 'Its translation has changes you have not saved, and is removed from this browser.', yes: 'Save it, then close', other: 'Close without saving' });
      if (!a) return;
      if (a === 'yes') saveFile();
    }
    forgetProject();
    closeFilm();
    setAlert('');
    openSample();
    $('#st-content').scrollTo({ top: 0 });
  }

  function bindFiles() {
    for (const id of ['st-file-input', 'st-film-input']) $('#' + id).addEventListener('change', e => { const f = Array.from(e.target.files || []); e.target.value = ''; openFiles(f); });
    const d = $('#st-confirm');
    d.addEventListener('cancel', e => { e.preventDefault(); reply(null); });
    // Enter on a choice takes it, as it would in a form.
    d.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.type === 'radio') { e.preventDefault(); reply('yes'); } });
    // The event comes a moment after the closing, when the next question may be open already.
    d.addEventListener('close', () => { if (answer && !d.open) answer(null); });
    let depth = 0;
    const hasFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    window.addEventListener('dragenter', e => { if (!hasFiles(e)) return; e.preventDefault(); depth++; $('#st-drop').hidden = false; });
    window.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
    window.addEventListener('dragleave', e => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) $('#st-drop').hidden = true; });
    window.addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; $('#st-drop').hidden = true; openFiles(e.dataTransfer.files); });
    // Left behind: what is on its way is kept now. Asked about only when it could not be.
    document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
    window.addEventListener('beforeunload', e => { if (S.editing) commitEdit(); saveNow(); if (!S.kept && unsaved()) e.preventDefault(); });
  }

  Object.assign(ui, {
    scheduleSave, saveNow, loadSaved, closeProject, reply, bindFiles,
  });
}(ST));
