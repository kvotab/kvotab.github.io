/* ==========================================================================
   SVENSK_TEXT.HTML, THE PAGE: ITS PANELS

   The run's card with its four steps, the translator and the style rules;
   the chosen subtitle, under the preview, or under its own row where the
   window has room for one column only; the times of them all; and how the
   file is saved.
   ========================================================================== */
(function (ui) {
  'use strict';

  const {
    // svensk_text-ui-core.js
    S, $, el, button, chip, plural, renderRich, say, opts, isLive, pendingIds, needsLook, besides, change, blocked, flush,
    // svensk_text-ui-engines.js
    started, changeEnglish,
    // svensk_text-ui-stage.js
    hasFilm, filmMs, goTo, renderStage, renderFilm, drawTimeline,
    // svensk_text-ui-list.js
    commitEdit, focusRow, renderCounts,
  } = ui;
  const { fmtSrtTime, fmtClock, buildUnits, buildFile, encodeText, outName } = ST_CORE;

  const TITLE = document.title;

  /* ---------- the run's card ---------- */
  function setAlert(msg, kind, act) {
    const a = $('#st-alert');
    a.hidden = !msg;
    a.dataset.kind = kind || 'bad';
    a.replaceChildren(...(msg ? [msg] : []), ...(msg && act ? [' ', button(act.label, act.action, 'st-link')] : []));
  }
  // What the card says about a run, said by the list as well when the card is out of sight.
  function showAlert() {
    const a = $('#st-alert'), b = a.getBoundingClientRect(), top = $('#st-content').getBoundingClientRect().top;
    if (!a.hidden && (b.bottom < top + 10 || b.top > innerHeight - 40)) say(a.firstChild.textContent, a.dataset.kind === 'bad' ? 'bad' : a.dataset.kind);
  }
  function runEnded() {
    showAlert();
    if (document.hidden) { document.title = (pendingIds().length ? 'Stopped' : 'Done') + ' · ' + TITLE; S.told = true; }
  }

  function renderEngines() {
    const st = S.chrome.state, pill = $('#st-chrome-state'), google = S.set.engine === 'chrome';
    const map = {
      checking: ['Checking…', ''], available: ['Ready', 'ok'], downloadable: ['Ready to download', 'warn'], downloading: ['Downloading', 'warn'],
      unavailable: ['Not for Swedish here', 'bad'], missing: ['Not in this browser', 'bad'], timeout: ['Not responding', 'bad'],
    };
    const [label, s] = map[st] || [st, ''];
    pill.textContent = label; pill.dataset.s = s;
    $('#st-chrome-note').textContent = st === 'downloadable' || st === 'downloading' ? 'The first translation starts a one-time download of the language model. Keep the tab open until it finishes.'
      : st === 'missing' ? 'This browser has no built-in translator. Open the page in Chrome or Edge on a computer, or use the open model.'
      : st === 'unavailable' ? 'Chrome says it can’t translate English to Swedish on this computer. Use the open model.'
      : st === 'timeout' ? 'The built-in translator didn’t answer. This happens in browsers based on Chrome that don’t include Google’s models. Use the open model.'
      : '';
    $('#st-eng-chrome').checked = google;
    $('#st-eng-opus').checked = !google;
    const o = S.opus, op = $('#st-opus-state');
    op.textContent = o.state === 'ready' ? 'Ready' : o.state === 'downloading' ? `Downloading ${Math.round(o.progress * 100)}%` : 'Not downloaded';
    op.dataset.s = o.state === 'ready' ? 'ok' : o.state === 'downloading' ? 'warn' : '';
    $('#st-opus-note').textContent = o.state === 'downloading' ? 'Keep the tab open until the download finishes.' : '';
    $('#st-eng-now').textContent = google ? 'Google in Chrome' : 'Open model';
  }

  let units = { rev: -1, n: 0 };
  const sentences = () => {
    const k = S.p.rev + '|' + S.set.sdh + '|' + S.p.cues.length + '|' + S.p.name;
    if (units.k !== k) units = { k, n: S.job.running && units.n ? units.n : buildUnits(S.p.cues, opts()).length };
    return units.n;
  };
  function left(J) {
    const used = (performance.now() - J.t0) / 1000, part = J.total ? J.done / J.total : 0;
    if (!J.t0 || used < 3 || part < 0.04 || part >= 1) return '';
    const s = used / part - used;
    return s < 8 ? ' · a few seconds left' : s < 90 ? ` · about ${Math.round(s / 5) * 5} s left` : ` · about ${Math.round(s / 60)} min left`;
  }
  function renderRun() {
    const p = S.p, J = S.job, o = opts(), live = p.cues.filter(isLive), pend = pendingIds().length, done = live.length - pend;
    const sample = p.kind === 'sample', alone = !p.cues.some(c => c.raw), google = S.set.engine === 'chrome', pill = $('#st-state');
    const [s, label] = sample ? ['idle', 'Example'] : J.running ? ['run', 'Translating'] : alone ? ['idle', 'In Swedish'] : !pend ? ['done', 'Done'] : done ? ['paused', 'Paused'] : ['idle', 'Ready'];
    pill.dataset.s = s; pill.textContent = label;
    $('.st-run').dataset.s = s;

    const without = (kind, one, many) => { const n = p.cues.filter(c => c.removed && besides(c) === kind).length; return n ? [plural(n, one, many)] : []; };
    const gone = [...without('Sound description', 'sound description'), ...without('Advert or credit', 'advert or credit', 'adverts or credits'), ...without('', 'subtitle')].join(', ').replace(/, ([^,]*)$/, ' and $1');
    $('#st-lede').hidden = p.kind !== 'sample';
    $('#st-intro').textContent = sample ? 'A sample scene with Google’s real output, to try things on. Open your own English subtitles to translate a film or an episode.'
      : alone ? `${plural(live.length, 'subtitle')}, in Swedish already${gone ? `, plus ${gone} left out` : ''}. They are checked here, and can be edited and saved again. Open the English file too, to see both side by side.`
      : `${plural(live.length, 'subtitle')}${gone ? `, plus ${gone} left out` : ''}.`;

    const fixed = live.filter(c => /is “|is "|converted|Filler|[Ss]tandard|put back/.test(c.why || '')).length, attn = p.cues.filter(needsLook).length, all = !pend && !J.running;
    const state = { prep: done || J.running ? 'done' : 'todo', translate: J.running ? 'run' : all ? 'done' : 'todo', clean: all ? 'done' : 'todo', check: all ? 'done' : 'todo' };
    const count = { prep: plural(sentences(), 'sentence'), translate: live.length ? `${done} of ${live.length}` : '', clean: done ? `${fixed} mended` : '', check: all ? `${attn} to look at` : '' };
    $('#st-steps').hidden = alone;
    for (const li of document.querySelectorAll('#st-steps li')) { li.dataset.state = state[li.dataset.step]; li.querySelector('.st-cnt').textContent = count[li.dataset.step]; }
    const out = [S.set.sdh === 'remove' && 'sound descriptions', S.set.fillers && 'fillers (um, you know, like)'].filter(Boolean);
    $('#st-prep-desc').textContent = (out.length ? `Removes ${out.join(' and ')} and joins` : 'Joins') + ' sentences that run over several subtitles.';
    $('#st-check-desc').textContent = `Two lines, ${o.maxLen} characters per line, ${o.cps} characters per second. What is over the limit is marked, with a shorter wording where the page finds one.`;
    $('#st-step-tr-h').textContent = google ? 'Translate with Google' : 'Translate with the open model';
    $('#st-step-tr-d').textContent = `Whole sentences go to ${google ? 'Google' : 'the model'}, not the pieces the subtitles cut them into, so the word order comes out right.`;

    $('#st-progress').hidden = !J.running;
    if (J.running) {
      const part = J.total ? J.done / J.total : 0;
      $('#st-bar-fill').style.width = Math.max(3, Math.round(part * 100)) + '%';
      $('#st-ptext').textContent = (J.note || '') + (J.total ? ` · ${J.done} of ${J.total} sentences` : '') + left(J);
      if (!J.small) document.title = `${Math.round(part * 100)}% · ${TITLE}`;
    } else if (!S.told) document.title = TITLE;
    const go = $('#st-go'), est = $('#st-estimate'), save = $('#st-save');
    $('#st-stop').hidden = !J.running;
    go.hidden = J.running || !(sample || pend);
    go.textContent = sample ? 'Translate the sample live' : done ? 'Resume' : 'Translate';
    est.hidden = go.hidden;
    if (go.hidden) est.textContent = '';
    else if (google) est.textContent = `Free, and runs on this computer.${S.chrome.state === 'downloadable' ? ' The first time, Chrome downloads Google’s language model.' : ''}${sample ? '' : ' A film takes a minute or so.'}`;
    else est.textContent = `Free, and runs on this computer.${S.opus.state === 'ready' ? '' : ' The first time, the page downloads the open model (about 105 MB).'}${sample ? '' : ' A film takes several minutes.'}`;
    // One button is the next thing to do: open a file, translate it, save it.
    $('#st-open').classList.toggle('st-btn-go', p.kind === 'sample');
    go.classList.toggle('st-btn-go', p.kind !== 'sample' && !!pend);
    save.classList.toggle('st-btn-go', p.kind !== 'sample' && !pend);
    $('#st-save-more').classList.toggle('st-btn-go', p.kind !== 'sample' && !pend);
  }

  function renderFile() {
    const p = S.p, dur = p.cues.length ? p.cues[p.cues.length - 1].end : 0;
    $('#st-file-name').textContent = p.kind === 'file' ? p.name : 'Sample scene';
    $('#st-file-meta').textContent = `${plural(p.cues.length, 'subtitle')} · ${fmtClock(dur)}`;
    $('#st-close').hidden = p.kind === 'sample';
  }

  function renderSettings() {
    const s = S.set, f = $('#st-settings').elements, o = opts(), going = S.job.running;
    f.audience.value = s.audience; f.maxLen.value = o.maxLen; f.dash.value = s.dash; f.sdh.value = s.sdh;
    f.fillers.checked = !!s.fillers; f.extend.checked = !!s.extend; f.borrow.checked = !!s.borrow;
    $('#st-encoding').value = s.encoding;
    $('#st-format').value = s.format;
    $('#st-both').value = s.both ? 'both' : 'sv';
    $('#st-words').checked = !!s.words;
    // Not while a run is going: it would change the English of sentences on their way to the translator.
    f.sdh.disabled = f.fillers.disabled = going;
    $('#st-sdh-note').textContent = going ? 'Wait for the translation to finish, or stop it, to change this.' : '';
    $('#st-guide-lbl').textContent = `${o.maxLen} characters`;
    $('#st-rules-now').replaceChildren(`${o.cps} characters per second`, el('span', 'st-more', `, ${o.maxLen} per line`));
  }

  /* ---------- the chosen subtitle ---------- */
  // Where the window has two columns, under the preview; in one, under the subtitle's own row, which then
  // stays where it is on the screen.
  function parkNow() { const b = $('#st-now'); if (b.parentElement !== $('#st-side')) $('#st-side').append(b); }
  function placeNow() {
    const box = $('#st-now'), row = S.rows.get(S.sel);
    if (S.wide || !row) { parkNow(); box.hidden = false; return; }
    const y = row.getBoundingClientRect().top, moves = row.nextElementSibling !== box;
    box.hidden = row.hidden;
    if (!moves) return;
    row.after(box);
    $('#st-content').scrollTop += row.getBoundingClientRect().top - y;
  }
  const readTime = t => {
    const m = /^\s*(?:(?:(\d+)\s*:\s*)?(\d+)\s*:\s*)?(\d+)(?:[.,](\d{1,3}))?\s*$/.exec(t);
    return m ? ((+(m[1] || 0) * 60 + +(m[2] || 0)) * 60 + +m[3]) * 1000 + +String(m[4] || '0').padEnd(3, '0') : null;
  };
  let nowOf = '';                     // which subtitle, and what of it, the panel shows
  function renderNow() {
    placeNow();
    const box = $('#st-now'), c = S.p.cues[S.sel - 1];
    if (!c) { box.replaceChildren(); return; }
    // Not while somebody types in it; the times are left alone then, and what is around them follows.
    const live = document.activeElement, here = box.contains(live) && box.dataset.n === String(c.n), old = here && live.tagName === 'INPUT' ? live.closest('.st-times') : null;
    if (here && live.tagName === 'TEXTAREA') return;
    const q = S.qa[c.n - 1] || { issues: [], lens: [], start: c.start, end: c.end }, o = opts(), next = ST_WORK.nextTo(S.p.cues, c.n);
    const id = JSON.stringify([c, q, next && next.n, o.maxLen, hasFilm(), S.wide, S.p.cues.length]);
    if (nowOf === id && box.dataset.n === String(c.n) && box.firstChild) return;
    const had = box.contains(live) ? live.dataset.onClick : '';
    nowOf = id;
    box.dataset.n = c.n;
    // Under its own row the panel leaves out what the row says: the number, the speed and the English.
    const head = el('div', 'st-now-h');
    if (S.wide) head.append(el('h2', '', `Subtitle ${c.n}`), el('span', 'st-fine', ((c.end - c.start) / 1000).toFixed(1) + ' s'));
    if (S.wide && c.sv && !c.removed) {
      const x = q.issues.find(i => i.code === 'cps');
      head.append(chip(q.cps.toFixed(1) + ' per second', x && !q.fine ? x.lv : 'ok'), chip(`${q.lens.join(' · ')} of ${o.maxLen}`, q.lens.some(l => l > o.maxLen) || q.lens.length > 2 ? 'bad' : ''));
    }
    const at = old || times(c), kids = S.wide ? [head, at] : [at];
    if (c.raw && S.wide) kids.push(english(c));
    if (c.removed) { const row = el('div', 'st-acts'); row.append('Left out of the Swedish.', button('Keep it', 'st:keep-now')); kids.push(row); }
    else {
      const notes = [];
      if (c.why) notes.push(c.why);
      if (q.ext > 40 || q.early > 40) notes.push(`On screen from ${fmtSrtTime(q.start)} to ${fmtSrtTime(q.end)}: ${q.early > 40 ? (q.early / 1000).toFixed(1) + ' s earlier' : ''}${q.early > 40 && q.ext > 40 ? ' and ' : ''}${q.ext > 40 ? (q.ext / 1000).toFixed(1) + ' s longer' : ''}, to be readable.`);
      else if (q.ext < -40 || q.early < -40) notes.push('It lends a moment to the subtitle beside it, which needs it more.');
      if (notes.length) kids.push(el('p', 'st-fine', notes.join(' ')));
      if (c.mt && c.sv != null && c.mt !== c.sv) {
        const was = el('div', 'st-was'), t = el('div', 'st-was-t', null, { lang: 'sv' });
        renderRich(t, c.mt);
        was.append(el('span', 'st-lbl', 'Translated as'), t, button('Put back', 'st:put-back-now', 'st-link'));
        kids.push(was);
      }
      const acts = el('div', 'st-acts');
      if (next) acts.append(button(`Join with ${next.n}`, 'st:join'), button(`Join as two speakers`, 'st:join-two'));
      acts.append(button('Split in two', 'st:split'));
      if (c.raw && !S.wide) acts.append(button('Edit the English', 'st:en-edit'));
      acts.append(button('Leave out', 'st:leave-out-now'));
      kids.push(acts);
    }
    if (old) {
      for (const k of [...box.children]) if (k !== old) k.remove();
      old.before(...kids.slice(0, kids.indexOf(old)));
      old.after(...kids.slice(kids.indexOf(old) + 1));
    } else box.replaceChildren(...kids);
    (S.wide ? head : box).append(KvotInfo.slot('now'));
    KvotInfo.mount(box);
    // The keyboard stays where it was; where the button pressed is gone, it goes to Keep it or to the Swedish.
    const b = had && (box.querySelector(`[data-on-click="${had}"]`) || box.querySelector('[data-on-click="st:keep-now"]'));
    if (b) b.focus({ preventScroll: true }); else if (had) focusRow(c.n);
  }
  function times(c) {
    const row = el('div', 'st-times');
    for (const [name, label, t] of [['start', 'From', c.start], ['end', 'To', c.end]]) {
      const l = el('label', 'st-time');
      l.append(el('span', '', label), el('input', '', null, { name, value: fmtSrtTime(t), inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', 'data-on-change': 'st:time', 'data-on-keydown': 'st:time-key' }));
      row.append(l);
      if (hasFilm()) row.append(button('Here', 'st:time-here', 'st-btn st-btn-sm', { 'data-which': name, 'aria-label': `${label === 'From' ? 'Start' : 'End'} it where the film is` }));
    }
    return row;
  }
  function english(c) {
    const box = el('div', 'st-now-en'), t = el('div', 'st-now-t' + (c.ital ? ' st-ital' : ''), null, { lang: 'en' });
    renderRich(t, c.removed ? c.raw : c.en);
    box.append(el('span', 'st-lbl', 'EN'), t);
    if (!c.removed) box.append(button('Edit', 'st:en-edit', 'st-link', { 'aria-label': 'Edit the English, and translate it again' }));
    return box;
  }
  function editEnglish() {
    const c = S.p.cues[S.sel - 1];
    if (!c || c.removed || !c.raw) return;
    let box = $('#st-now .st-now-en');
    if (!box) { box = el('div', 'st-now-en'); $('#st-now .st-times').after(box); }
    const ta = el('textarea', 'st-en-ta', null, { lang: 'en', 'aria-label': `English for subtitle ${c.n}`, rows: Math.max(2, c.en.split('\n').length) }), row = el('div', 'st-acts');
    ta.value = c.en;
    row.append(button(started() ? 'Translate it' : 'Save', 'st:en-save', 'st-btn st-btn-sm st-btn-go'), button('Cancel', 'st:en-cancel'));
    ta.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endEnglish(false); }
      else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); endEnglish(true); }
    });
    box.replaceChildren(ta, row);
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }
  function endEnglish(keep) {
    const n = +$('#st-now').dataset.n, ta = $('#st-now .st-en-ta'), v = ta ? ta.value.replace(/\r/g, '').split('\n').map(l => l.trim()).filter(Boolean).join('\n') : '';
    if (ta) ta.blur();
    nowOf = '';
    if (keep && v) { changeEnglish(n, v); flush(); }
    renderNow();
  }
  // Returns the step, or null when it was refused, or was the time it had. `onto` as in change().
  function setTime(which, ms, onto) {
    if (blocked()) { nowOf = ''; renderNow(); return null; }
    const c = S.p.cues[S.sel - 1], start = which === 'start' ? ms : c.start, end = which === 'end' ? ms : c.end;
    const { cues, why } = ms == null ? { why: 'A time is written as 0:01:23,4, or in seconds as 83.4.' } : ST_WORK.setTimes(S.p.cues, c.n, start, end);
    nowOf = '';
    if (why) { say(why, 'warn'); renderNow(); return null; }
    // The one subtitle's own two fields, so the list needs no drawing anew.
    const x = cues[c.n - 1], st = change(`the time of ${c.n}`, [c.n], () => { c.start = x.start; c.end = x.end; }, onto);
    flush();
    renderNow();
    renderStage();
    return st;
  }
  // An arrow key sets the time at once. One press after the other in the same field is one step to take back.
  let pressed = { of: '', st: null };
  function timeKey(e, field) {
    if (e.key === 'Enter') { e.preventDefault(); field.blur(); return; }
    if (e.key === 'Escape') { e.stopPropagation(); field.value = fmtSrtTime(S.p.cues[S.sel - 1][field.name]); field.blur(); return; }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const ms = readTime(field.value), of = S.sel + field.name;
    if (ms == null) return;
    e.preventDefault();
    const st = setTime(field.name, Math.max(0, ms + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 1000 : 100)), pressed.of === of ? pressed.st : null);
    if (st) { pressed = { of, st }; field.value = fmtSrtTime(S.p.cues[S.sel - 1][field.name]); }
  }

  /* ---------- the times of all of them ---------- */
  const point = { a: null };          // the first of two places where the film has said when a line is said
  function moveAll(arg, label) {
    if (blocked()) return;
    if (S.editing) commitEdit();
    const { cues, why } = ST_WORK.retime(S.p.cues, arg);
    if (why) { timesSay(why, 'warn'); return false; }
    const at = S.sel;
    change(label, null, () => { S.p.cues = cues; });
    S.at = null;
    goTo(at);
    timesSay(label[0].toUpperCase() + label.slice(1) + '.', 'ok');
    return true;
  }
  function timesSay(text, kind) { const s = $('#st-times-say'); s.hidden = !text; s.dataset.kind = kind || 'info'; s.replaceChildren(...(text ? [text, ' ', ...(kind === 'ok' ? [button('Undo', 'st:undo', 'st-link')] : [])] : [])); }
  function shift(dir) {
    const f = $('#st-shift'), v = parseFloat(f.value.trim().replace(',', '.')), from = $('#st-shift-from').value === 'on' ? S.sel : 1;
    if (!(v > 0)) { timesSay('Write how many seconds, as 0.5.', 'warn'); f.focus(); return; }
    point.a = null;
    moveAll({ ms: dir * Math.round(v * 1000), from }, `${from > 1 ? `subtitles from ${from} on` : 'all subtitles'} moved ${v} s ${dir > 0 ? 'later' : 'earlier'}`);
  }
  function pace() {
    const a = +$('#st-fps-from').value, b = +$('#st-fps-to').value;
    if (a === b) { timesSay('Choose two different frame rates.', 'warn'); return; }
    point.a = null;
    moveAll({ factor: a / b }, `times changed from ${a} to ${b} frames per second`);
  }
  // "It is said here": the chosen subtitle starts where the film is. The first time that moves them all; the
  // second time, at a place far from the first, the two together also say how the pace differs.
  function saidHere() {
    const c = S.p.cues[S.sel - 1], to = filmMs(), old = point.a;
    if (!hasFilm() || !c) return;
    // The first place counts as long as a subtitle still starts there: no other move has come in between.
    if (old && S.p.cues.some(x => x.start === old.at) && Math.abs(c.start - old.at) >= 60000) {
      const { factor, ms } = ST_WORK.through({ at: old.at, to: old.at }, { at: c.start, to });
      if (moveAll({ factor, ms }, `times fitted to two places in the film (${((factor - 1) * 100).toFixed(2)} % ${factor < 1 ? 'shorter' : 'longer'})`)) point.a = null;
      return;
    }
    const n = c.n;
    if (moveAll({ ms: to - c.start }, `all subtitles moved ${(Math.abs(to - c.start) / 1000).toFixed(1)} s ${to > c.start ? 'later' : 'earlier'}`)) {
      point.a = { at: S.p.cues[n - 1].start };
      timesSay('Moved, so that this line starts here. If they drift apart later in the film, go to a line near its end and press again: then the pace is set too.', 'ok');
    }
  }
  function renderTimes() { $('#st-here').hidden = !hasFilm(); $('#st-here-none').hidden = hasFilm(); $('#st-shift-n').textContent = `from subtitle ${S.sel} on`; }

  /* ---------- saving ---------- */
  const fileName = () => (S.p.kind === 'file' ? outName(S.p.name, opts()) : outName('sample.srt', opts()));
  function renderSave() {
    const p = S.p, todo = pendingIds().length, o = opts(), ext = o.format === 'vtt' ? '.vtt' : '.srt';
    $('#st-save').textContent = `Save ${ext}`;
    $('#st-save-name').textContent = fileName();
    $('#st-encoding').disabled = o.format === 'vtt';
    $('#st-save-info').textContent = (S.kept ? '' : 'This browser has no room to keep the work, so save it before you close the page. ')
      + (todo ? `${plural(todo, 'subtitle is', 'subtitles are')} not translated yet and will be saved in English. ` : '')
      + (o.format === 'vtt' ? 'For a video on a web page.' : 'Put the .srt next to the video with the same name, and players like VLC and Plex pick it up as Swedish.');
  }
  function saveSay(text, kind) { const a = $('#st-save-alert'); a.hidden = !text; a.dataset.kind = kind || 'ok'; a.textContent = text; }
  const fileText = () => buildFile(S.p.cues, S.qa, opts());
  function saveFile() {
    if (S.editing) { commitEdit(); flush(); }
    const o = opts(), name = fileName(), { bytes, bad } = encodeText(fileText().replace(/\n/g, '\r\n'), o.format === 'vtt' ? 'utf8' : o.encoding);
    const url = URL.createObjectURL(new Blob([bytes], { type: o.format === 'vtt' ? 'text/vtt' : 'application/x-subrip' })), a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    S.p.saved = S.p.rev;
    ui.scheduleSave();
    const text = `Saved ${name} to your downloads.` + (bad ? ` ${plural(bad, 'character')} had no Windows-1252 version and became "?".` : '');
    saveSay(text, bad ? 'info' : 'ok');
    say(text, bad ? 'warn' : 'ok');
  }
  function copyText() {
    if (S.editing) { commitEdit(); flush(); }
    const text = fileText(), box = $('#st-copy-box'), name = fileName();
    const byHand = () => { box.hidden = false; box.value = text; box.focus(); box.select(); saveSay(`Copy the selected text below, paste it into a plain text file and save it as ${name}.`, 'info'); };
    try { navigator.clipboard.writeText(text).then(() => { box.hidden = true; saveSay(`Copied. Paste it into a plain text file and save it as ${name}.`); }, byHand); }
    catch { byHand(); }
  }

  /* ---------- panels that open and close ---------- */
  // A button names its panel in aria-controls. The two of the toolbar lie over the list and close when
  // something else is pressed; the two of the run's card stay until they are closed.
  const POP = ['st-times-panel', 'st-save-panel'];
  function toggle(id, on) {
    const p = $('#' + id), b = document.querySelector(`[aria-controls="${id}"]`), open = on != null ? on : p.hidden;
    if (open && POP.includes(id)) for (const x of POP) if (x !== id) toggle(x, false);
    if (open === !p.hidden) return;
    p.hidden = !open;
    b.setAttribute('aria-expanded', String(open));
    if (open && id === 'st-times-panel') { timesSay(''); renderTimes(); }
    if (open && id === 'st-save-panel') { saveSay(''); $('#st-copy-box').hidden = true; }
  }
  const openPop = () => POP.find(id => !$('#' + id).hidden);
  function bindPanels() {
    document.addEventListener('pointerdown', e => { const id = openPop(); if (id && !e.target.closest('.st-menu') && !e.target.closest('.kvot-info-panel, #kvot-info-panel')) toggle(id, false); }, true);
    document.addEventListener('keydown', e => {
      const id = e.key === 'Escape' && openPop();
      if (!id) return;
      e.preventDefault(); e.stopPropagation();
      toggle(id, false);
      document.querySelector(`[aria-controls="${id}"]`).focus();
    }, true);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && S.told) { S.told = false; document.title = TITLE; } });
    const wide = matchMedia('(min-width: 1000px)'), fit = () => { S.wide = wide.matches; $('#st').classList.toggle('st-wide', S.wide); if (S.p) { nowOf = ''; renderNow(); } };
    wide.addEventListener('change', fit);
    fit();
  }
  function renderHistory() {
    for (const [id, list, word] of [['st-undo', S.hist.back, 'Undo'], ['st-redo', S.hist.fwd, 'Redo']]) {
      const b = $('#' + id), st = list[list.length - 1], label = st ? `${word}: ${st.label}` : word;
      b.disabled = !st;
      b.setAttribute('aria-label', label);
      b.title = label;
    }
  }
  function renderAll() { renderFile(); renderSettings(); renderEngines(); renderRun(); renderSave(); renderHistory(); renderFilm(); renderCounts(); drawTimeline(true); renderStage(); renderNow(); }

  Object.assign(ui, {
    setAlert, showAlert, runEnded, renderEngines, renderRun, renderSettings, renderNow, parkNow, renderSave, renderHistory, renderAll, editEnglish, endEnglish,
    setTime, timeKey, readTime, shift, pace, saidHere, timesSay, saveFile, copyText, toggle, bindPanels,
  });
}(ST));
