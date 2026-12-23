/* ==========================================================================
   SVENSK_TEXT.HTML, THE PAGE: THE PREVIEW SCREEN, THE FILM AND THE TIMELINE

   The chosen subtitle as a television shows it, or, playing, each in its
   time: against the clock when there is no film, and with the film when one
   has been opened. The film is played by the browser from the disk; nothing
   of it is sent anywhere. The timeline under the screen has every subtitle
   in the colour of its check.

   S.at is the place in time the screen shows when nothing plays and it is
   not simply the chosen subtitle: a place pressed on the timeline, or where
   the film was stopped.
   ========================================================================== */
(function (ui) {
  'use strict';

  const {
    // svensk_text-ui-core.js
    S, $, button, renderRich, inRun, say, leftOut,
  } = ui;
  const { fmtSrtTime } = ST_CORE;

  S.at = null;
  const video = () => $('#st-video');
  const hasFilm = () => !!(S.film && S.film.ready);
  const filmMs = () => video().currentTime * 1000;

  /* ---------- the screen ---------- */
  function renderStage() {
    const free = S.at != null && !S.editing, c = free ? cueAt(S.at) : S.p.cues[S.sel - 1], t = free ? S.at : c ? c.start : 0;
    showOnScreen(c, t);
    $('#st-tc').textContent = fmtSrtTime(t);
    drawTimeline(false, free ? S.at : null);
  }
  // `typed`: the Swedish as it is being written, in place of the subtitle's own. One that is not translated
  // is shown in English, as it would be saved.
  function showOnScreen(c, t, typed) {
    const sub = $('#st-sub'), empty = $('#st-scr-empty'), there = !!c && !c.removed, text = typed != null ? typed : there ? c.sv ?? c.en : '';
    renderRich(sub, text);
    sub.lang = there && c.sv == null && typed == null ? 'en' : 'sv';
    sub.classList.toggle('st-ital', !!(c && c.ital));
    sub.classList.toggle('st-sub-top', !!(c && /\\an?[789]/.test(c.pos)));
    empty.hidden = !!(S.play || !c || typed != null || (there && c.sv));
    if (!empty.hidden) empty.textContent = c.removed ? leftOut(c) : c.sv == null ? (inRun(c) ? 'Translating…' : 'Not translated yet') : c.by === 'you' ? 'Left out' : 'Left out (only fillers)';
    $('#st-scr-tc').textContent = fmtSrtTime(t);
    renderRich($('#st-en-line'), c ? (c.removed ? c.raw : c.en) : '');
  }

  /* ---------- the timeline ---------- */
  // Every subtitle as a block in its check's colour, drawn once per change on a canvas of its own, with the
  // selection or the playhead on top.
  let tlStatic = null, colours = null, total = 1500;
  function tlColours() {
    const cs = getComputedStyle($('#st')), v = k => cs.getPropertyValue(k).trim();
    return { ok: v('--st-ok-fill'), warn: v('--st-warn-fill'), bad: v('--st-bad-fill'), todo: v('--st-todo-fill'), off: v('--border-color'), bg: v('--bg-surface'), mark: v('--color-kvot-bright'), ink: v('--text-primary') };
  }
  function drawTimeline(rebuild, playT) {
    const cv = $('#st-timeline'), w = cv.clientWidth, h = cv.clientHeight, dpr = window.devicePixelRatio || 1;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); rebuild = true; }
    if (rebuild || !tlStatic) {
      colours = colours || tlColours();
      total = Math.max(1000, hasFilm() ? S.film.ms : 0, S.p.cues.reduce((m, c) => Math.max(m, c.end), 0) + 500);
      tlStatic = document.createElement('canvas');
      tlStatic.width = cv.width; tlStatic.height = cv.height;
      const g = tlStatic.getContext('2d');
      g.scale(dpr, dpr);
      g.fillStyle = colours.bg; g.fillRect(0, 0, w, h);
      for (const c of S.p.cues) {
        const q = S.qa[c.n - 1], x = c.start / total * w;
        g.fillStyle = colours[c.removed ? 'off' : q ? q.level : 'todo'] || colours.todo;
        g.fillRect(x, 9, Math.max(1, (c.end - c.start) / total * w), h - 18);
      }
    }
    const g = cv.getContext('2d'), c = S.p.cues[S.sel - 1];
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(tlStatic, 0, 0);
    g.scale(dpr, dpr);
    if (c && !S.play) {
      const x = c.start / total * w, x2 = Math.max(x + 3, c.end / total * w);
      g.fillStyle = colours.mark; g.fillRect(x - 1, 2, x2 - x + 2, 4); g.fillRect(x - 1, h - 6, x2 - x + 2, 4);
    }
    if (playT != null) { const x = Math.min(w - 2, playT / total * w); g.fillStyle = colours.ink; g.fillRect(x - 1, 1, 2, h - 2); }
  }
  // Pressed or dragged on: with a film to that place in it, without one to the subtitle nearest it.
  function bindTimeline() {
    const cv = $('#st-timeline');
    let down = false;
    const go = e => {
      const r = cv.getBoundingClientRect(), t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * total;
      let best = null, far = Infinity;
      for (const c of S.p.cues) { const d = t < c.start ? c.start - t : t > c.end ? t - c.end : 0; if (d < far) { far = d; best = c; } }
      if (S.play) { if (hasFilm()) video().currentTime = t / 1000; else if (best) goTo(best.n, 'near'); return; }
      if (hasFilm()) { video().currentTime = t / 1000; S.at = t; if (best) ui.select(best.n, 'near'); } else if (best) goTo(best.n, 'near');
    };
    cv.addEventListener('pointerdown', e => { if (e.button) return; down = true; cv.setPointerCapture(e.pointerId); go(e); });
    cv.addEventListener('pointermove', e => { if (down) go(e); });
    for (const x of ['pointerup', 'pointercancel']) cv.addEventListener(x, () => { down = false; });
  }

  /* ---------- playing ---------- */
  function cueAt(t) {
    const cs = S.p.cues;
    let lo = 0, hi = cs.length - 1, k = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (cs[m].start <= t + 260) { k = m; lo = m + 1; } else hi = m - 1; }
    for (let j = k; j >= 0 && j > k - 6; j--) { const c = cs[j], q = S.qa[j] || c; if (!c.removed && t >= q.start && t < q.end) return c; }
    return null;
  }
  const playing = () => (S.play.film ? filmMs() : S.play.base + performance.now() - S.play.t0);
  function togglePlay() { if (S.play) stopPlay(); else startPlay(); }
  // From where the film or the screen is, or from `from` to `until`, one subtitle on its own.
  function startPlay(from, until, only) {
    const c = S.p.cues[S.sel - 1], film = hasFilm();
    if (S.editing) ui.commitEdit();
    if (film && from != null) video().currentTime = Math.max(0, from) / 1000;
    S.play = { film, t0: performance.now(), base: from != null ? from : c ? c.start : 0, until, only, n: 0 };
    playIcon(true);
    if (film) video().play().catch(e => { if (e && e.name !== 'AbortError') { stopPlay(true); say('The browser would not play the film: ' + e.message, 'bad'); } });
    requestAnimationFrame(tick);
  }
  function stopPlay(quiet) {
    if (!S.play) return;
    const P = S.play, t = playing();
    S.play = null;
    if (P.film) video().pause();
    playIcon(false);
    if (quiet) return;
    if (P.only) { goTo(P.only); return; }
    S.at = P.film ? t : null;
    renderStage();
    ui.renderNow();
  }
  function tick() {
    const P = S.play;
    if (!P) return;
    const t = playing(), c = cueAt(t);
    if (c && c.n !== P.n) { P.n = c.n; if (c.n !== S.sel) ui.select(c.n, 'follow'); }
    showOnScreen(c, Math.max(0, t));
    $('#st-tc').textContent = fmtSrtTime(t);
    drawTimeline(false, t);
    if ((P.until != null && t >= P.until) || (!P.film && t > total)) { stopPlay(); return; }
    requestAnimationFrame(tick);
  }
  function playIcon(on) {
    $('#st-play-icon').innerHTML = on ? '<path d="M4 2.5h3v11H4zM9 2.5h3v11H9z"/>' : '<path d="M4 2.5v11L13 8z"/>';
    $('#st-play').setAttribute('aria-label', on ? 'Pause' : 'Play');
  }
  // The chosen subtitle alone, with a moment before it and after it.
  function replay() {
    const c = S.p.cues[S.sel - 1], q = S.qa[S.sel - 1];
    if (!c || c.removed) return;
    stopPlay(true);
    startPlay(Math.max(0, q.start - 400), q.end + 400, c.n);
  }
  // To a subtitle, by a press or a key: the film goes there too, playing or not.
  function goTo(n, how) {
    const c = S.p.cues[n - 1];
    if (!c) return;
    S.at = null;
    if (hasFilm()) video().currentTime = (S.qa[n - 1] || c).start / 1000 + 0.03;
    if (S.play) { S.play.base = c.start; S.play.t0 = performance.now(); S.play.n = n; S.play.until = null; S.play.only = 0; }
    ui.select(n, how);
  }

  /* ---------- the film ---------- */
  const SOUND_TYPES = { 'A_AC3': 'ac-3', 'A_EAC3': 'ec-3', 'A_DTS': 'dtsc', 'A_TRUEHD': 'mlpa' };
  function deaf(look) {
    const s = look && ST_FILM.sound(look);
    if (!s || !s.name) return '';
    const codec = SOUND_TYPES[s.codec.split('/')[0]] || s.codec;
    return video().canPlayType(`audio/mp4; codecs="${codec}"`) ? '' : s.name;
  }
  const HEVC = look => !!look && look.video.some(v => /HEVC|hvc1|hev1/i.test(v.codec));
  function showFilm(file, look) {
    closeFilm();
    const v = video();
    S.film = { name: file.name, url: URL.createObjectURL(file), look, ready: false, err: '', ms: 0 };
    S.p.film = file.name;
    v.hidden = false;
    v.src = S.film.url;
    v.load();
    renderFilm();
    ui.scheduleSave();
  }
  function closeFilm(forget) {
    if (forget) { delete S.p.film; ui.scheduleSave(); }
    if (S.film) {
      stopPlay(true);
      const v = video();
      v.removeAttribute('src');
      v.load();
      v.hidden = true;
      URL.revokeObjectURL(S.film.url);
      S.film = null;
      S.at = null;
    }
    renderFilm();
    if (forget) { renderStage(); drawTimeline(true); }
  }
  function bindFilm() {
    const v = video();
    v.addEventListener('loadedmetadata', () => {
      if (!S.film) return;
      Object.assign(S.film, { ready: true, ms: (Number.isFinite(v.duration) ? v.duration : 0) * 1000, blind: !v.videoWidth });
      renderFilm();
      drawTimeline(true);
      goTo(S.sel);
    });
    v.addEventListener('error', () => {
      if (!S.film || !v.getAttribute('src')) return;
      if (S.play) stopPlay(true);
      Object.assign(S.film, { ready: false, err: 'x' });
      v.hidden = true;
      renderFilm();
    });
    // Stopped or started from outside the page: a key on the keyboard, the headphones, the end of the film.
    v.addEventListener('pause', () => { if (S.play && S.play.film && !v.seeking) stopPlay(); });
    v.addEventListener('play', () => { if (!S.play && hasFilm()) { S.play = { film: true, n: 0 }; playIcon(true); requestAnimationFrame(tick); } });
    document.addEventListener('fullscreenchange', () => fullIcon());
  }
  function renderFilm() {
    const f = S.film, note = $('#st-film-note'), on = !!f && f.ready;
    $('#st-screen').classList.toggle('st-has-film', on && !f.blind);
    $('#st-mute').hidden = !on;
    $('#st-full').hidden = !on || !(document.fullscreenEnabled || document.webkitFullscreenEnabled);
    $('#st-film-btn').hidden = !!f;
    note.replaceChildren();
    note.hidden = !f && !S.p.film;
    if (note.hidden) return;
    if (!f) { note.append(`${S.p.film} has to be opened again to be shown: a page can’t open a file by itself.`); return; }
    const quiet = deaf(f.look);
    const said = f.err ? `This browser can’t play ${f.name}${HEVC(f.look) ? ' (its picture is HEVC)' : ''}. The subtitles are shown without it.`
      : !on ? `Opening ${f.name}…`
      : f.blind ? `This browser can’t show the picture of ${f.name}${HEVC(f.look) ? ' (HEVC)' : ''}, only play its sound.`
      : quiet ? `${f.name} plays without its sound: this browser can’t play ${quiet}.` : f.name;
    note.append(said, ' ', button('Close the film', 'st:film-close', 'st-link'));
  }
  function toggleMute() {
    const v = video();
    v.muted = !v.muted;
    $('#st-mute').setAttribute('aria-pressed', String(v.muted));
    $('#st-mute').setAttribute('aria-label', v.muted ? 'Sound on' : 'Sound off');
    $('#st-mute-icon').innerHTML = v.muted ? '<path d="M2 6v4h2.5L8 13V3L4.5 6zM10.5 6l4 4M14.5 6l-4 4"/>' : '<path d="M2 6v4h2.5L8 13V3L4.5 6zM10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.5 6.5 0 0 1 0 9"/>';
  }
  const fullNow = () => document.fullscreenElement || document.webkitFullscreenElement;
  function toggleFull() {
    const s = $('#st-screen');
    if (fullNow()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else (s.requestFullscreen || s.webkitRequestFullscreen).call(s);
  }
  function fullIcon() { $('#st-full').setAttribute('aria-pressed', String(!!fullNow())); }

  function bindStage() {
    bindTimeline();
    bindFilm();
    new ResizeObserver(() => drawTimeline(true, S.play ? playing() : S.at)).observe($('#st-timeline'));
    document.documentElement.addEventListener('kvot-theme-change', () => requestAnimationFrame(() => { colours = null; drawTimeline(true); }));
  }

  Object.assign(ui, {
    renderStage, showOnScreen, drawTimeline, togglePlay, stopPlay, replay, goTo, showFilm, closeFilm, renderFilm, toggleMute, toggleFull, bindStage, hasFilm,
    filmMs,
  });
}(ST));
