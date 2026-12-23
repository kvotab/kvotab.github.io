/* ==========================================================================
   SVENSK_TEXT.HTML, THE PAGE: THE CONTROLS, THE KEYS AND THE START

   The last of the page's files (svensk_text-ui-core.js lists them): what every
   control does, by the names in the data-on-* attributes, the keys, and the
   page started.
   ========================================================================== */
(function (ui) {
  'use strict';

  const {
    // svensk_text-ui-core.js
    S, $, opts, touch, flush, say, undo, redo, setProject,
    // svensk_text-ui-engines.js
    sdhChanged, fillersChanged, openSample, run, stopRun, keep, checkChrome,
    // svensk_text-ui-stage.js
    stopPlay, togglePlay, replay, closeFilm, toggleMute, toggleFull, filmMs, bindStage,
    // svensk_text-ui-list.js
    countPlaces, setFilter, toList, firstShown, step, search, focusRow, replaceAll, takeShorter, accept, putBack, joinAt, saveEdit, cancelEdit, useAllShorter,
    splitAt, bindList, MAC, look, startEdit,
    // svensk_text-ui-panels.js
    renderSettings, renderRun, renderSave, renderEngines, toggle, setTime, readTime, timeKey, editEnglish, endEnglish, shift, pace, saidHere,
    saveFile, copyText, bindPanels,
    // svensk_text-ui-files.js
    scheduleSave, closeProject, reply, bindFiles, loadSaved,
    // svensk_text-ui-topics.js
    TOPICS,
  } = ui;
  const { polish, isDialogue } = ST_CORE;

  /* ---------- what a setting changes at once ---------- */
  const redraw = () => { S.qa = []; touch(S.p.cues.map(c => c.n)); flush(); };
  // The lines broken anew, and the hyphens written the other way, in all there is. A break that is where the page
  // itself put it with the settings as they were is made anew; another is somebody's own, and stays where it fits.
  const reline = was => {
    const o = opts(), anew = t => { const one = t.split('\n').join(' '); return polish(!isDialogue(t) && polish(one, was) === t ? one : t, o); };
    for (const c of S.p.cues) { const fine = c.ok != null && c.ok === c.sv; if (c.sv) c.sv = anew(c.sv); if (c.mt) c.mt = anew(c.mt); if (fine) c.ok = c.sv; }
    S.p.rev++;
    redraw();
  };
  const EFFECTS = {
    audience: redraw, extend: redraw, borrow: redraw, maxLen: reline, dash: reline,
    sdh: () => { sdhChanged(); flush(); }, fillers: () => { fillersChanged(); flush(); }, words: () => countPlaces(),
  };
  function set(name, value) {
    const was = opts();
    S.set[name] = value;
    scheduleSave();
    if (EFFECTS[name]) EFFECTS[name](was);
    renderSettings(); renderRun(); renderSave();
    KvotInfo.refresh();
  }

  const rowOf = el => +el.closest('.st-row').dataset.n;
  const again = () => { const a = document.activeElement; if (!a || a === document.body) $('.st-seg [aria-pressed="true"]').focus({ preventScroll: true }); };   // the button pressed is gone
  function bind() {
    registerActions({
      // files
      'st:open': () => $('#st-file-input').click(),
      'st:close': () => closeProject(),
      'st:confirm-no': () => reply(null),
      'st:confirm-other': () => reply('other'),
      'st:confirm-yes': () => reply('yes'),
      // the run
      'st:go': () => { if (S.p.kind === 'sample') openSample(true); run(); },
      'st:stop': () => stopRun(),
      'st:engine': (e, el) => { S.set.engineChosen = true; set('engine', el.value); renderEngines(); },
      'st:setting': (e, el) => set(el.name, el.type === 'checkbox' ? el.checked : el.name === 'both' ? el.value === 'both' : el.value),
      'st:panel': (e, el) => toggle(el.getAttribute('aria-controls')),
      'st:look': () => { setFilter('attn'); toList(); firstShown(); },
      // the preview
      'st:prev': () => { stopPlay(true); step(-1); },
      'st:next': () => { stopPlay(true); step(1); },
      'st:play': () => togglePlay(),
      'st:replay': () => replay(),
      'st:film': () => $('#st-film-input').click(),
      'st:film-close': () => closeFilm(true),
      'st:mute': () => toggleMute(),
      'st:full': () => toggleFull(),
      // the list
      'st:filter': (e, el) => setFilter(el.dataset.f),
      'st:kind': (e, el) => { setFilter('attn', S.kind === el.dataset.k ? '' : el.dataset.k); again(); },
      'st:search': (e, el) => search(el.value),
      'st:search-key': e => { if (e.key !== 'Enter' && e.key !== 'ArrowDown') return; e.preventDefault(); firstShown(); focusRow(S.sel); },
      'st:replace': () => { replaceAll(); again(); },
      'st:replace-key': e => { if (e.key === 'Enter') { e.preventDefault(); replaceAll(); } },
      'st:undo': () => undo(),
      'st:redo': () => redo(),
      'st:keep': (e, el) => keep(rowOf(el), true),
      'st:leave-out': (e, el) => keep(rowOf(el), false),
      'st:shorter': (e, el) => takeShorter(rowOf(el)),
      'st:fine': (e, el) => accept(rowOf(el)),
      'st:again': (e, el) => accept(rowOf(el)),
      'st:put-back': (e, el) => putBack(rowOf(el)),
      'st:join-here': (e, el) => joinAt(+el.dataset.n),
      'st:edit-save': () => saveEdit(),
      'st:edit-cancel': () => cancelEdit(),
      'st:shorter-all': () => { useAllShorter(); again(); },
      'st:borrow': () => { set('borrow', true); say('A subtitle that is too fast now borrows up to ¼ second from the one beside it. It is one of the style rules.', 'ok'); again(); },
      'st:quick': () => { set('audience', 'quick'); say('The limit is now 20 characters per second. It is one of the style rules.', 'ok'); again(); },
      // the chosen subtitle
      'st:keep-now': () => keep(S.sel, true),
      'st:leave-out-now': () => keep(S.sel, false),
      'st:put-back-now': () => putBack(S.sel),
      'st:join': () => joinAt(S.sel),
      'st:join-two': () => joinAt(S.sel, true),
      'st:split': () => splitAt(S.sel),
      'st:time': (e, el) => setTime(el.name, readTime(el.value)),
      'st:time-key': (e, el) => timeKey(e, el),
      'st:time-here': (e, el) => setTime(el.dataset.which, Math.round(filmMs())),
      'st:en-edit': () => editEnglish(),
      'st:en-save': () => endEnglish(true),
      'st:en-cancel': () => endEnglish(false),
      // the times of them all
      'st:earlier': () => shift(-1),
      'st:later': () => shift(1),
      'st:pace': () => pace(),
      'st:here': () => saidHere(),
      // saving
      'st:save': () => saveFile(),
      'st:copy': () => copyText(),
    });
    // Enter in "Characters per line" would otherwise submit the form and reload the page.
    $('#st-settings').addEventListener('submit', e => e.preventDefault());
    // The buttons of the editor are pressed without the text losing the keyboard first.
    $('#st-list').addEventListener('mousedown', e => { if (e.target.closest('.st-foot button')) e.preventDefault(); });
    bindStage();
    bindList();
    bindFiles();
    bindPanels();
    document.addEventListener('keydown', onKey);
  }

  /* ---------- the keys ---------- */
  const FIELD = t => !!t && (/^(?:TEXTAREA|SELECT)$/.test(t.tagName) || (t.tagName === 'INPUT' && !/^(?:checkbox|radio|button)$/.test(t.type)) || t.isContentEditable);
  function onKey(e) {
    if (e.defaultPrevented || $('#st-confirm').open) return;
    const t = e.target, mod = e.ctrlKey || e.metaKey, k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const does = fn => { e.preventDefault(); fn(); };
    if (mod && !e.altKey && k === 's' && !e.shiftKey) { does(saveFile); return; }
    if (FIELD(t) || e.altKey) return;
    if (mod) {
      if (k === 'z') does(e.shiftKey ? redo : undo); else if (k === 'y' && !MAC) does(redo);
      return;
    }
    const on = t && t.classList && t.classList.contains('st-sv-text');
    if (k === ' ') { if (on || !/^(?:BUTTON|SUMMARY|A|INPUT)$/.test(t.tagName)) does(togglePlay); return; }
    const to = dir => { stopPlay(true); const n = step(dir); if (n) focusRow(n); };
    const KEYS = {
      j: () => to(1), k: () => to(-1), n: () => look(e.shiftKey ? -1 : 1), e: () => startEdit(S.sel), r: replay,
      s: () => { takeShorter(S.sel, true); focusRow(S.sel); }, a: () => { accept(S.sel, true); focusRow(S.sel); },
      '/': () => { const q = $('#st-q'); q.focus(); q.select(); }, '?': () => KvotInfo.open('keys'),
    };
    if (Object.hasOwn(KEYS, k)) does(KEYS[k]);
  }

  function boot() {
    KvotInfo.setup({ topics: TOPICS });
    const saved = loadSaved();
    bind();
    KvotInfo.mount(document);
    if (saved) setProject(saved.p, saved.sel); else openSample();
    checkChrome();
  }
  // Started when the page is parsed.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
}(ST));
