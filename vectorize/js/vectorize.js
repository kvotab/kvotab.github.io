/*
  vectorize.js -- the page of vectorize.html: getting a picture in (a dropped
  or chosen file, a pasted picture, a web address, a sample), the settings, the
  worker that traces, and the two panes. The rest of the page has files of its
  own, each set up here with core, what it may use of this one:

    vectorize-edit.js      the tools over the vector, the edits, Undo
    vectorize-palette.js   the colours of a picture traced in colour
    vectorize-crop.js      the Crop and turn dialog
    vectorize-save.js      the files, their size, printing, the poster
    vectorize-keep.js      the last picture, kept in the browser
    vectorize-samples.js   pictures to try the page on
    vectorize-topics.js    what the (i)s say

  The tracing itself is vectorize-trace.js, in a worker, so the page stays
  responsive while it works. The two panes share one view -- a zoom and the
  point at their centre -- so the original and the vector always show the same
  part of the picture. Coordinates are the pixels of what is traced: the whole
  picture, or the part of it that Crop and turn cut out.
*/
'use strict';

(function () {
  const ENGINE = './vectorize/js/vectorize-trace.js?v=20270102';
  // Larger images are scaled down on the way in; the tracer works on at most
  // MAX_WORK pixels after the Detail enlargement (a phone gets fewer).
  const MAX_SOURCE = 16e6;
  const MAX_WORK = (navigator.deviceMemory && navigator.deviceMemory < 4) ? 4e6 : 10e6;
  // An SVG has no pixels of its own: it is drawn with at least so many on its
  // longer side.
  const LEAST_SVG = 1000;
  const QUIET = 20000;       // ms without a word from an address, or from the engine, before that is said
  const STORE = 'vectorize.settings';
  const { MAC, TOUCH, UNDO_KEY, REDO_KEY } = KVOT_VZ_EDIT;
  const PASTE_KEY = MAC ? '⌘V' : 'Ctrl+V', SAVE_KEY = MAC ? '⌘S' : 'Ctrl+S', PRINT_KEY = MAC ? '⌘P' : 'Ctrl+P';
  const NARROW = matchMedia('(max-width: 880px)');

  // What is traced: 'dark' (whatever is darker than the paper), 'black' (black
  // lines only, not colours), 'light' (light lines on dark) or 'colour' (every
  // colour, a shape for each).
  const INKS = ['dark', 'black', 'light', 'colour'];
  const PRESETS = {
    lineart: { detail: 2, smooth: 0.7, faint: 70, weight: 45, ink: 'dark', specks: 4, tolerance: 0.5, corners: 15 },
    cartoon: { detail: 2, smooth: 0.7, faint: 70, weight: 45, ink: 'black', specks: 6, tolerance: 0.5, corners: 15 },
    colour: { detail: 2, smooth: 0.5, faint: 70, weight: 45, ink: 'colour', specks: 8, tolerance: 0.4, corners: 30 },
    logo: { detail: 3, smooth: 0.5, faint: 30, weight: 50, ink: 'dark', specks: 8, tolerance: 0.3, corners: 60 },
    sketch: { detail: 2, smooth: 1.1, faint: 85, weight: 45, ink: 'dark', specks: 16, tolerance: 0.7, corners: 0 },
    shape: { detail: 1, smooth: 2, faint: 0, weight: 50, ink: 'dark', specks: 60, tolerance: 1, corners: 25 },
  };
  // The preset that goes with a way of tracing; with any other goes the one
  // everything dark was last traced with.
  const PRESET_OF = { black: 'cartoon', colour: 'colour' };
  // preset is 'custom' while a setting is not as the preset has it; base is
  // the preset it was moved from, for Reset, and darkly the one everything dark
  // was last traced with. The poster is posterN sheets across or down
  // (posterBy), on paper (Letter where that is the usual size) laid orient.
  const DEFAULTS = Object.assign({
    preset: 'lineart', base: 'lineart', darkly: 'lineart', color: '#000000', background: 'transparent', unit: 'px', trim: false,
    posterBy: 'across', posterN: 4, orient: 'portrait', brush: 28,
    paper: /-(US|CA|MX|PH|CL|CO|VE)$/i.test(navigator.language || '') ? 'letter' : 'a4',
  }, PRESETS.lineart);
  const ONE_OF = {
    ink: INKS, background: ['transparent', 'white'], unit: Object.keys(KVOT_VZ_OUT.UNITS),
    base: Object.keys(PRESETS), darkly: Object.keys(PRESETS).filter(k => PRESETS[k].ink === 'dark'), posterBy: ['across', 'down'], paper: ['a4', 'letter'], orient: ['portrait', 'landscape'], trim: [true, false],
  };
  // What of the settings a picture is kept with.
  const KEPT = ['detail', 'smooth', 'faint', 'weight', 'ink', 'specks', 'tolerance', 'corners', 'base', 'color', 'background', 'unit', 'trim'];

  // Each slider: its range (also in the HTML) and how its value reads.
  const SLIDERS = {
    smooth: { min: 0, max: 3, fmt: v => `${v.toFixed(1)} px` },
    detail: { min: 1, max: 4, fmt: v => `${v}×` },
    faint: { min: 0, max: 100, fmt: v => (v === 0 ? 'off' : `${Math.round(v)} %`) },
    weight: { min: 5, max: 95, fmt: v => `${Math.round(v)} %` },
    specks: { min: 0, max: 100, fmt: v => `${Math.round(v)} px²` },
    tolerance: { min: 0.1, max: 3, fmt: v => `${v.toFixed(2)} px` },
    corners: { min: 0, max: 100, fmt: v => (v === 0 ? 'off' : `${Math.round(v)} %`) },
  };

  // The page's elements, each by its id without the vz-: vz-zoom-in is
  // el.zoomIn.
  const el = {};
  for (const node of document.querySelectorAll('[id^="vz-"]')) el[node.id.slice(3).replace(/-(\w)/g, (m, c) => c.toUpperCase())] = node;
  el.root = document.getElementById('vz');
  el.inks = [...document.querySelectorAll('input[name="vz-ink"]')];
  el.toolBtns = [...document.querySelectorAll('#vz-tools [data-tool]')];

  const settings = loadSettings();
  /*
    The picture: name; blob, the file as it was given, and url, its address;
    sample, which sample it is, if one; svgText, and svgArt for the poster,
    where it is an SVG; full, the picture as a canvas, natW by natH where the
    file is larger, or an SVG of another size, and wide, how wide it was drawn
    (0 in the browser's own way); and of what is traced, all of it or a part:
    canvas, w by h, outW by outH in the file's own pixels. What is chosen for it alone: even,
    whether its light is evened out, null until chosen; colours, how many, 0
    for as many as it takes; pen, how wide the pen is, and width, of the file,
    null until given. sheet is the sheet of paper that lies askew in what is
    traced, if one does: then it is a photograph. look is what the worker said
    it is like, and settled what is not to be offered for it any more
    (consider).
  */
  let src = null;
  /*
    The trace on show: d, and its n pieces -- piece k is d.slice(cuts[k],
    cuts[k + 1]), in the box boxes[4k..4k + 3], and has the point seeds[2k],
    seeds[2k + 1] in it; ops, how far among the edits it goes; and in colour
    layers and palette (vectorize-palette.js). edits is what it was given.
  */
  let result = null;
  let preview = null, previewKey = '';   // what was read from the picture, as a canvas, and the settings it is of
  let mode = 'original';                 // the left pane: 'original', 'prepared', or 'vector' without it
  let autoWeight = null;
  const view = { z: 1, cx: 0, cy: 0, minZ: 0.05, maxZ: 64, fitted: true };

  // ── Settings ──────────────────────────────────────────────────────────────

  /* What is right of saved, over into s. */
  function takeSettings(s, saved) {
    for (const k of Object.keys(SLIDERS)) {
      const v = saved[k] === null || saved[k] === '' ? NaN : +saved[k];
      if (Number.isFinite(v)) s[k] = Math.min(SLIDERS[k].max, Math.max(SLIDERS[k].min, v));
    }
    for (const [k, all] of Object.entries(ONE_OF)) if (all.includes(saved[k])) s[k] = saved[k];
    if (!INKS.includes(saved.ink) && saved.invert === true) s.ink = 'light';
    if (/^#[0-9a-f]{6}$/i.test(saved.color || '')) s.color = saved.color;
    if (Number.isFinite(+saved.brush) && +saved.brush >= 6) s.brush = Math.round(Math.min(120, +saved.brush));
    if (Number.isInteger(saved.posterN) && saved.posterN >= 1 && saved.posterN <= KVOT_VZ_SAVE.POSTER_MAX) s.posterN = saved.posterN;
    if (PRESETS[s.base].ink === 'dark') s.darkly = s.base;
    s.preset = isPreset(s) ? s.base : 'custom';
    return s;
  }

  /* Whether s is as its preset has it; the way of tracing is not asked after
     where but is 'ink'. */
  function isPreset(s, but) { return Object.entries(PRESETS[s.base]).every(([k, v]) => k === but || s[k] === v); }

  function loadSettings() {
    const s = Object.assign({}, DEFAULTS);
    try { takeSettings(s, JSON.parse(localStorage.getItem(STORE) || '{}') || {}); } catch (e) { /* storage unavailable or unreadable: the defaults stand */ }
    return s;
  }

  function saveSettings() {
    try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch (e) { /* not kept, harmless */ }
    keep();
  }

  function showSettings() {
    for (const [k, def] of Object.entries(SLIDERS)) {
      el[k].value = settings[k];
      el[k + 'Out'].textContent = def.fmt(settings[k]);
    }
    el.color.value = settings.color;
    el.background.value = settings.background;
    el.preset.value = settings.preset;
    showTrace();
    applyLook();
  }

  /* The way of tracing chosen, and with it only the settings it uses. */
  function showTrace() {
    const t = settings.ink, colour = t === 'colour', other = el.root.dataset.trace !== t;
    for (const r of el.inks) r.checked = r.value === t;
    el.root.dataset.trace = t;
    el.faintField.hidden = t === 'black' || colour;
    // In colour the weight is that of the black lines, if the picture has any.
    el.weightField.hidden = colour && !!result && !!result.palette && !result.palette.some(c => c.of === 'lines');
    el.auto.hidden = colour;
    el.colorField.hidden = colour;
    el.modePrepared.textContent = colour ? 'As read' : 'Black & white';
    if (mode === 'prepared') el.srcLabel.textContent = el.modePrepared.textContent;
    palette.show();
    edit.show();
    showEven();
    // An open (i) says which way is the one chosen.
    if (other && typeof KvotInfo !== 'undefined') KvotInfo.refresh();
  }

  function usePreset(name) {
    Object.assign(settings, PRESETS[name], { base: name });
    chosen();
  }

  /* A setting has been moved: whether it is a preset still. */
  function moved() {
    settings.preset = isPreset(settings) ? settings.base : 'custom';
    el.preset.value = settings.preset;
    saveSettings();
  }

  /* Trace in another way; its preset with it, unless the settings have been
     moved from the one there was. */
  function trace(ink) {
    if (!INKS.includes(ink) || ink === settings.ink) return;
    if (isPreset(settings, 'ink')) {
      settings.base = PRESET_OF[ink] || settings.darkly;
      Object.assign(settings, PRESETS[settings.base]);
    }
    settings.ink = ink;
    chosen();
  }

  /* A way of tracing has been chosen: no other is to be offered. */
  function chosen() {
    if (PRESETS[settings.base].ink === 'dark') settings.darkly = settings.base;
    moved();
    showSettings();
    if (src) src.settled.add('trace');
    consider();
    schedule(0);
    draw();
  }

  for (const [k, def] of Object.entries(SLIDERS)) {
    el[k].addEventListener('input', () => {
      settings[k] = +el[k].value;
      el[k + 'Out'].textContent = def.fmt(settings[k]);
      moved();
      // The curve settings only refit, which is quick; the rest retrace.
      schedule(k === 'tolerance' || k === 'corners' || k === 'specks' ? 60 : 150);
    });
  }
  for (const r of el.inks) r.addEventListener('change', () => { if (r.checked) trace(r.value); });
  el.color.addEventListener('input', () => { settings.color = el.color.value; saveSettings(); applyLook(); });
  el.background.addEventListener('change', () => { settings.background = el.background.value; saveSettings(); applyLook(); });
  el.preset.addEventListener('change', () => usePreset(el.preset.value));
  el.reset.addEventListener('click', () => usePreset(settings.base));
  el.auto.addEventListener('click', () => {
    if (autoWeight == null) return;
    settings.weight = autoWeight;
    moved();
    showSettings();
    schedule(0);
  });

  /* Colour and background change only how the result is drawn. */
  function applyLook() {
    palette.fill();
    el.page.setAttribute('fill', settings.background === 'white' ? '#ffffff' : 'url(#vz-checker)');
    if (save) save.changed();
  }

  // ── Uneven light ──────────────────────────────────────────────────────────

  /* Whether the light is evened out: as chosen for this picture or, until
     then, where it is uneven and ink is traced, and for a sheet photographed
     on a table, whose lines come out the better for it in any light. In a
     silhouette or a picture in colour, a shade may belong to what is to be
     seen. */
  function isEven() {
    if (!src) return false;
    if (src.even !== null) return src.even;
    if (!src.look || settings.ink === 'colour' || settings.base === 'shape') return false;
    return isUneven() || (!!src.sheet && settings.ink !== 'light');
  }
  const isUneven = () => !!src.look && (settings.ink === 'light' ? src.look.uneven.ground : src.look.uneven.paper);

  function showEven() {
    el.even.checked = isEven();
    el.even.disabled = !src;
  }

  function setEven(on) {
    if (!src) return;
    src.even = on;
    showEven();
    consider();
    keep();
    schedule(0);
  }
  el.even.addEventListener('change', () => setEven(el.even.checked));

  // ── The worker ────────────────────────────────────────────────────────────

  let worker = null;
  let busy = false;          // a trace is under way,
  let job = null;            // this one: { id, edits, key, wants }
  let pending = false;       // and another is wanted when it is done
  let looking = 0;           // the number of the look at a new picture, until it is answered
  let halted = false;        // the engine stopped on this picture: not again until something is changed
  let heard = false;         // the engine has said a word: its files are there
  let failed = '';           // what went wrong with the last trace, in words, if it gave no drawing
  let jobId = 0, timer = 0;
  let waiting = [];

  function startWorker() {
    if (worker) worker.terminate();
    busy = false; pending = false; looking = 0; heard = false;
    let mine;
    try {
      mine = new Worker(ENGINE);
    } catch (e) {
      worker = null;
      setBusy(false);
      setStatus(failed = 'This browser could not start the tracing engine.', true);
      tellIdle();
      return;
    }
    worker = mine;
    const late = 'The tracing engine is slow to come. If nothing happens, check the connection and load the page again.';
    const clock = setTimeout(() => { if (mine === worker && !heard) setStatus(late, true); }, QUIET);
    mine.onmessage = (e) => {
      if (mine !== worker) return;
      if (!heard) { heard = true; clearTimeout(clock); if (el.status.textContent === late) setStatus(''); }
      if (e.data.type !== 'ready') onWorker(e.data);
    };
    mine.onerror = (e) => {
      e.preventDefault();
      clearTimeout(clock);
      if (mine !== worker) return;
      halted = true;
      // Once it has said a word, it is most likely out of memory on a large
      // image at high detail, and is started again. Without one its files have
      // not come, and would not the next moment either.
      if (heard) {
        startWorker();
        failed = 'The tracing stopped part-way, probably for lack of memory. Try a lower Detail.';
      } else {
        mine.terminate();
        worker = null; busy = false; pending = false; looking = 0;
        failed = 'The tracing engine could not be loaded. Check the connection, then load the page again.';
      }
      setBusy(false);
      setStatus(failed, true);
      tellIdle();
    };
    if (src) giveSource();
  }

  /* The picture to the worker, which first says what it is like: of a
     photographed sheet, what the sheet is like, and not the table under it.
     Whatever it is at with the one before is of no use any more. */
  function giveSource() {
    if (!worker) return;
    if (busy || looking) { startWorker(); return; }
    const data = src.canvas.getContext('2d').getImageData(0, 0, src.w, src.h).data;
    worker.postMessage({ type: 'source', width: src.w, height: src.h, buffer: data.buffer }, [data.buffer]);
    looking = ++jobId;
    worker.postMessage({ type: 'look', id: looking, of: src.sheet ? src.sheet.view() : null });
    if (!halted) setBusy(true, 'Looking at the picture');
    tellIdle();
  }

  function schedule(delay) {
    halted = false;
    failed = '';
    fresh = false;
    clearTimeout(timer);
    timer = setTimeout(() => { timer = 0; run(); }, delay == null ? 120 : delay);
    tellIdle();
  }

  const params = () => ({
    detail: settings.detail, smooth: settings.smooth, faint: settings.faint,
    invert: settings.ink === 'light', black: settings.ink === 'black', colour: settings.ink === 'colour',
    threshold: 1 - settings.weight / 100, specks: settings.specks,
    tolerance: settings.tolerance, corners: settings.corners,
    even: isEven(), colours: src.colours, ops: edit.mapped(), paints: edit.now.paints,
  });

  /* What the picture of what was read depends on: all but the curves. */
  const readKey = () => JSON.stringify(Object.assign(params(), { tolerance: 0, corners: 0, ops: edit.version, paints: 0 }));

  /* One trace at a time; a change made meanwhile runs when it is done, with
     the settings as they are then. */
  function run() {
    if (src && !worker) { startWorker(); return; }
    if (!src) { tellIdle(); return; }
    if (busy || looking) { pending = true; return; }
    busy = true;
    job = { id: ++jobId, edits: edit.now, key: readKey(), wants: mode === 'prepared' };
    setBusy(true, 'Working');
    worker.postMessage({ type: 'run', id: job.id, maxWork: MAX_WORK, wantPreview: job.wants, params: params() });
  }

  function onWorker(m) {
    if (m.type === 'progress') { setBusy(true, m.stage); return; }
    if (looking) {
      if (m.id !== looking) return;
      looking = 0; pending = false;
      src.look = m.type === 'look' ? m : null;
      showEven();
      consider();
      if (halted) { setBusy(false); tellIdle(); } else run();
      return;
    }
    busy = false;
    if (m.type === 'result') {
      if (failed && el.status.textContent === failed) setStatus('');   // the trace before this one's
      failed = '';
      showResult(m);
    } else if (m.type === 'error') setStatus(failed = m.message, true);
    if (pending) { pending = false; run(); } else setBusy(false);
    tellIdle();
  }

  const idle = () => !src || (!timer && (!worker || (!busy && !looking && !pending)));
  /* A promise that all asked for has been traced: of '', or of what went wrong
     where the drawing there is still the one from before. */
  const settled = () => (idle() ? Promise.resolve('') : new Promise(done => waiting.push(done)));
  /* To those who wait, that it has; and on the drawing itself, whether more is
     to come. */
  function tellIdle() {
    if (!idle()) { el.svg.setAttribute('aria-busy', 'true'); return; }
    el.svg.removeAttribute('aria-busy');
    const all = waiting;
    waiting = [];
    all.forEach(done => done(failed));
  }

  function showResult(m) {
    result = {
      d: m.d, n: m.n, cuts: m.cuts, boxes: m.boxes, seeds: m.seeds, curves: m.curves, ops: m.ops,
      ms: m.ms, scale: m.scale, stroke: m.stroke, layers: m.layers, palette: m.palette, edits: job.edits,
    };
    autoWeight = m.auto == null ? null : Math.min(95, Math.max(5, Math.round((1 - m.auto) * 100)));
    el.auto.disabled = autoWeight == null;
    if (m.preview) {
      const c = document.createElement('canvas');
      c.width = m.preview.width; c.height = m.preview.height;
      c.getContext('2d').putImageData(new ImageData(m.preview.data, m.preview.width, m.preview.height), 0, 0);
      preview = c;
      previewKey = job.key;
    }
    points = null;
    palette.drawn();
    showTrace();
    edit.drawn();
    showStats(m.ms);
    save.changed();
    // What a trace has to say goes where nothing else is being said; an error
    // from before this trace was asked for is over.
    const said = el.status.textContent;
    if (result.d && (!said || /^Detail held/.test(said) || (el.status.classList.contains('vz-error') && !fresh))) {
      setStatus(m.scale < settings.detail - 0.05 ? `Detail held at ${m.scale.toFixed(1)}× for an image this size.` : '');
    }
    draw();
  }

  /* The drawing without what an edit has just taken out of it. */
  function show(r) {
    result = r;
    points = null;
    palette.draw();
    showStats();
    save.changed();
    draw();
  }

  /* No drawing: a new picture, or another part of it. */
  function clear() {
    result = preview = points = null;
    previewKey = ''; autoWeight = null;
    el.auto.disabled = true;
    el.stats.textContent = '';
    palette.draw();
    showTrace();
    save.changed();
  }

  const count = (n, one, many) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
  const size = (bytes) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1024))} kB` : `${(bytes / 1048576).toFixed(1)} MB`);

  /* The figures under the panes. */
  function showStats(ms) {
    if (!result.d) {
      el.stats.textContent = '';
      if (edit.said()) return;
      setStatus(settings.ink === 'black' ? 'Nothing came out as black. Raise Line weight, or choose Everything dark under Trace.'
        : settings.ink === 'colour' ? 'Nothing is there to trace.'
          : 'Nothing came out as ink. Raise Line weight or Faint lines, or, for light lines on a dark background, choose that under Trace.', true);
      return;
    }
    const parts = [count(result.n, 'shape', 'shapes'), count(result.curves, 'curve', 'curves'), size(save.bytes())];
    if (result.layers) parts.unshift(count(result.layers.length, 'colour', 'colours'));
    if (ms != null) parts.push(`${(ms / 1000).toFixed(1)} s`);
    el.stats.textContent = parts.join(' · ');
  }

  function setBusy(on, stage) {
    el.busy.hidden = !on;
    el.busy.textContent = on ? `${stage}…` : '';
  }

  let fresh = false;         // the error on show came after the last thing that was asked for
  function setStatus(text, isError) {
    el.status.textContent = text || '';
    el.status.classList.toggle('vz-error', !!isError && !!text);
    fresh = !!isError;
  }

  /* had, which had the keyboard, may just have been hidden or switched off:
     then the first of others that is there has it, and not nobody. */
  function passOn(had, ...others) {
    const usable = (e) => !!e && e.isConnected && !e.disabled && e.getClientRects().length > 0;
    if (!had || had === document.body || usable(had)) return;
    const to = others.find(usable);
    if (to) to.focus({ preventScroll: true });
  }

  // ── What the page has to offer ────────────────────────────────────────────

  /* A line over the panes with what would suit the picture, one at a time: a
     text, and buttons that do it. of is what it is about: once it has been
     answered, or closed, nothing more is offered of that for this picture. */
  let offers = [];

  function showOffer() {
    const o = offers[0], had = el.offer.contains(document.activeElement) ? document.activeElement : null;
    el.offer.hidden = !o;
    if (!o) { passOn(had, el.modeOriginal); return; }
    el.offerText.textContent = o.text;
    el.offerActs.replaceChildren(...o.acts.map(([label, act]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'vz-btn vz-btn-sm';
      b.textContent = label;
      b.addEventListener('click', () => { answered(o); act(); });
      return b;
    }));
    passOn(had, el.offerActs.firstElementChild, el.modeOriginal);
  }

  function answered(o) {
    src.settled.add(o.of);
    offers = offers.filter(q => q !== o);
    showOffer();
  }
  el.offerClose.addEventListener('click', () => answered(offers[0]));

  /* What there is to say of the picture, by the worker's look at it: the sheet
     first, as the rest is judged by that, then what to trace, and last the
     light, which where ink is traced has been seen to. */
  function consider() {
    const l = src && src.look, t = settings.ink, all = [];
    if (l) {
      const dark = ['Trace everything dark', () => trace('dark')], colours = ['Trace its colours', () => trace('colour')], black = ['Black lines only', () => trace('black')];
      if (src.sheet && !edit.now.frame) all.push({ of: 'sheet', text: 'A sheet of paper, photographed.', acts: [['Straighten it', () => edit.change({ frame: Object.freeze(src.sheet.frame) })]] });
      if (t === 'dark' && l.dark) all.push({ of: 'trace', text: 'Light lines on a dark ground?', acts: [['Trace the light lines', () => trace('light')]] });
      else if (t === 'light' && !l.dark) all.push({ of: 'trace', text: 'This picture is not light lines on a dark ground.', acts: [dark, ...(l.colour > 0.08 ? [colours] : [])] });
      else if (t === 'dark' && l.colour > 0.08) all.push({ of: 'trace', text: 'A picture in colour.', acts: [colours, ...(l.lines > 0.002 ? [black] : [])] });
      else if (t === 'black' && l.lines < 0.0005) all.push({ of: 'trace', text: 'There are no black lines in this picture.', acts: [dark, ...(l.colour > 0.02 ? [colours] : [])] });
      if (src.even === null && isEven() && isUneven()) all.push({ of: 'even', text: 'The light on this picture is uneven, so it was evened out.', acts: [['Trace it as it is', () => setEven(false)]] });
      else if (src.even === null && t === 'colour' && isUneven()) all.push({ of: 'uneven', text: 'The light on this picture is uneven.', acts: [['Even it out', () => setEven(true)]] });
    }
    offers = all.filter(o => !src.settled.has(o.of));
    showOffer();
  }

  // ── Getting a picture in ──────────────────────────────────────────────────

  /* An SVG, whatever it is called and was sent as: its text, its first element
     and how large it is, or null for a file that is none. */
  async function asSvg(blob, name) {
    if (blob.size > 64e6) return null;
    const head = new Uint8Array(await blob.slice(0, 4096).arrayBuffer()), start = String.fromCharCode(...head);
    const wide = head[0] === 0xff && head[1] === 0xfe ? 'utf-16le' : head[0] === 0xfe && head[1] === 0xff ? 'utf-16be' : '';
    if (!wide && !/svg/i.test(blob.type) && !/\.svg$/i.test(name || '') && !/<([\w-]+:)?svg[\s>]/i.test(start)) return null;
    const named = /^[^<]*<\?xml[^>]*\sencoding\s*=\s*["']([\w.:-]+)/.exec(start);
    let text;
    try { text = new TextDecoder(wide || (named ? named[1] : 'utf-8')).decode(await blob.arrayBuffer()); } catch (e) { text = await blob.text(); }
    const xml = new DOMParser().parseFromString(text, 'image/svg+xml'), root = xml.documentElement;
    if (!root || root.localName !== 'svg' || xml.getElementsByTagName('parsererror').length) return null;
    const own = (k) => (root.style && root.style.getPropertyValue(k)) || root.getAttribute(k);
    return { text, root, ...KVOT_VZ_OUT.svgSize(own('width'), own('height'), root.getAttribute('viewBox')) };
  }

  /* The same SVG, w by h pixels large. Left to themselves browsers draw one
     that gives no size in a box of 300 by 150, each in a way of its own. */
  function svgOf({ root, ...svg }, w, h) {
    if (!root.hasAttribute('viewBox')) root.setAttribute('viewBox', `0 0 ${svg.w} ${svg.h}`);
    for (const k of ['min-width', 'min-height', 'max-width', 'max-height']) root.style.removeProperty(k);
    for (const [k, v] of [['width', w], ['height', h]]) { root.setAttribute(k, v); root.style.setProperty(k, `${v}px`, 'important'); }
    return new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' });
  }

  /* A file's picture, { img, w, h, done }; of an SVG also svg, its text, natW
     and natH, the size it has by itself, and file, as it is drawn here. asIs:
     in the browser's own size, as an SVG was once traced. */
  async function decode(blob, name, asIs) {
    const svg = await asSvg(blob, name);
    if (svg && !asIs) {
      const { w, h } = svg, k = Math.min(Math.max(1, LEAST_SVG / Math.max(w, h)), Math.sqrt(MAX_SOURCE / (w * h)));
      const size = [w, h].map(v => Math.max(1, Math.round(v * k))), file = svgOf(svg, ...size);
      return { ...await viaImage(file, ...size), svg: svg.text, file, natW: Math.max(1, Math.round(w)), natH: Math.max(1, Math.round(h)) };
    }
    if (typeof createImageBitmap === 'function' && !svg) {
      try {
        const bmp = await createImageBitmap(blob);
        return { img: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close() };
      } catch (e) { /* not every format decodes this way; the <img> may manage */ }
    }
    return { ...await viaImage(blob), svg: svg && svg.text };
  }

  async function viaImage(blob, w, h) {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch (e) {
      URL.revokeObjectURL(url);
      if (/^text\/html/i.test(blob.type)) throw new Error('That address is a web page, not an image. Right-click the image itself and copy its address.');
      throw new Error('That is not an image this browser can open.');
    }
    return { img, w: w || img.naturalWidth || 1024, h: h || img.naturalHeight || 1024, done: () => URL.revokeObjectURL(url) };
  }

  /* A file's name without its end, fit to name others by. macOS writes an ä as
     an a and its dots: one letter again, and the marks of scripts that have
     them in no other way are left. */
  function baseName(name) {
    const b = String(name || '').normalize('NFC').split(/[\\/]/).pop().replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[^\p{L}\p{M}\p{N}_.-]+/gu, '-');
    return [...b.replace(/^-+/, '')].slice(0, 60).join('').replace(/-+$/, '') || 'image';
  }

  let loads = 0;

  /* A picture from a file's contents. Of two asked for close together the
     later is the one opened, whichever is ready first: turn is the number it
     was asked for with. kept is what it was left with (keepNow); note is said
     when it is open. */
  async function loadBlob(blob, name, { turn = ++loads, kept = null, sample = '', note = '' } = {}) {
    setStatus('Opening the image…');
    let pic;
    // The edits of a picture kept are in the pixels it was drawn in then.
    const asIs = !!kept && !kept.wide;
    try { pic = await decode(blob, name, asIs); } catch (e) { if (turn !== loads) return; throw e; }
    if (turn !== loads) { pic.done(); return; }
    let w = pic.w, h = pic.h;
    // An SVG is kept as it came too, for the poster to print as it is.
    const natW = pic.natW || w, natH = pic.natH || h, svgText = pic.svg || null;
    if (w * h > MAX_SOURCE) {
      const f = Math.sqrt(MAX_SOURCE / (w * h));
      w = Math.max(1, Math.round(w * f)); h = Math.max(1, Math.round(h * f));
    }
    const full = document.createElement('canvas');
    full.width = w; full.height = h;
    const ctx = full.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(pic.img, 0, 0, w, h);
    pic.done();

    for (const dialog of [el.pp, el.cr]) if (dialog.open) dialog.close();
    if (src) {
      URL.revokeObjectURL(src.url);
      if (src.underUrl) URL.revokeObjectURL(src.underUrl);
      if (src.svgArt && src.svgArt.previewUrl) URL.revokeObjectURL(src.svgArt.previewUrl);
    }
    src = {
      name: (kept && kept.name) || baseName(name), blob, sample, url: URL.createObjectURL(pic.file || blob), underUrl: '', svgText, svgArt: null, full, natW, natH, look: null,
      wide: asIs ? 0 : w, sheet: null, settled: new Set(), even: null, colours: 0, pen: null, width: null,
    };
    if (kept) {
      // All there was to offer has been answered.
      Object.assign(src, { even: kept.even, colours: kept.colours, pen: kept.pen, width: kept.width, settled: new Set(['sheet', 'even', 'uneven', 'trace']) });
      takeSettings(settings, kept.settings);
      showSettings();
    }
    halted = false;
    palette.reset();
    edit.reset(kept && kept.edits);
    const had = document.activeElement;
    el.empty.hidden = true;
    el.root.classList.add('vz-has');
    for (const node of [el.tools, el.views, el.sourceRow]) node.hidden = false;
    passOn(had, el.toolBtns[0]);
    setStatus(note);
    takeFrame();
    edit.setTool('move');
    // A phone's window has room for the panes alone.
    if (NARROW.matches) el.bar.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    if (!kept) keep();
  }

  /* What is traced from here on: the picture, or the part of it that the
     edits' frame says. */
  function takeFrame() {
    const frame = edit.now.frame, c = KVOT_VZ_CROP.cut(src.full, frame), k = src.natW / src.full.width;
    Object.assign(src, { canvas: c, w: c.width, h: c.height, outW: frame ? Math.max(1, Math.round(c.width * k)) : src.natW, outH: frame ? Math.max(1, Math.round(c.height * k)) : src.natH, look: null });
    src.sheet = src.svgText ? null : crop.askew();
    if (src.underUrl) { URL.revokeObjectURL(src.underUrl); src.underUrl = ''; }
    consider();
    clear();
    for (const node of [el.page, el.underimg]) { node.setAttribute('width', src.w); node.setAttribute('height', src.h); }
    showUnder();
    // The masks reach well past the picture.
    for (const mask of [el.maskUpper, el.maskLower]) for (const node of [mask, mask.firstElementChild]) {
      node.setAttribute('x', -src.w); node.setAttribute('y', -src.h); node.setAttribute('width', 3 * src.w); node.setAttribute('height', 3 * src.h);
    }
    el.source.textContent = `${src.name} — ${src.outW} × ${src.outH} px` + (frame ? ` of ${src.natW} × ${src.natH}` : '') +
      (src.w < src.outW ? ` (traced at ${src.w} × ${src.h})` : '') +
      (src.svgText ? '. An SVG: the poster can be printed from it as it is, in vectors.' : '');
    if (worker) giveSource(); else startWorker();
    fit();
  }

  function expected(message) { const e = new Error(message); e.expected = true; return e; }

  function fail(err) {
    setStatus((err && err.message) || String(err), true);
    if (typeof reportFailure === 'function' && !(err && err.expected)) reportFailure('vectorize', err);
  }

  /* What an address has, and that it has gone silent where it has: a fetch
     waits for ever. */
  async function fetchAll(url) {
    const stop = new AbortController();
    let clock = 0;
    const heardOf = () => { clearTimeout(clock); clock = setTimeout(() => stop.abort(), QUIET); };
    heardOf();
    try {
      const res = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: stop.signal });
      if (!res.ok) throw expected(`The address answered ${res.status}${res.statusText ? ' ' + res.statusText : ''}.`);
      const parts = [], from = res.body && res.body.getReader();
      for (let got; from && !(got = await from.read()).done;) { heardOf(); parts.push(got.value); }
      return from ? new Blob(parts, { type: res.headers.get('content-type') || '' }) : await res.blob();
    } catch (e) {
      if (stop.signal.aborted) throw expected('The address has gone silent. Try again, or save the image and drop the file here.');
      throw e;
    } finally { clearTimeout(clock); }
  }

  /* An address that was pasted or dropped; one that is the picture itself,
     data: and a megabyte of letters, is nothing to read in its box. */
  function takeAddress(url) {
    el.url.value = /^data:/i.test(url) ? '' : url;
    return loadUrl(url);
  }

  async function loadUrl(raw) {
    let url = String(raw || '').trim();
    if (!url) return;
    const turn = ++loads;
    if (!/^(https?:|data:|blob:)/i.test(url)) url = 'https://' + url;
    setStatus('Fetching the image…');
    try {
      const blob = await fetchAll(url);
      let name = 'image';
      // (A data: address has no name in it, and a blob: one none to read.)
      if (/^https?:/i.test(url)) try { name = decodeURIComponent(new URL(url).pathname.split('/').pop()) || name; } catch (e) { /* keep 'image' */ }
      try { await loadBlob(blob, name, { turn }); } catch (e) { throw expected(e.message); }
    } catch (e) {
      if (turn !== loads) return;   // another picture was asked for meanwhile
      if (e.expected) throw e;
      throw expected('The image could not be fetched. Many sites do not let other pages read their images: ' +
        `save it and drop the file here, or copy the image itself and paste it with ${PASTE_KEY}.`);
    }
  }

  const ADDRESS = /^(https?:\/\/|data:image\/)\S+$/i;
  const isImage = (file) => /^image\//.test(file.type) || /\.(png|jpe?g|gif|webp|avif|bmp|svg|ico|tiff?|heic)$/i.test(file.name || '');

  /* The first image among files. */
  function loadFiles(files) {
    const all = [...files], images = all.filter(isImage);
    if (!all.length) return;
    if (!images.length) { fail(expected(`${all[0].name || 'That file'} is not an image.`)); return; }
    const note = images.length > 1 ? `The first of ${images.length} images is open: the page takes one at a time.` : '';
    loadBlob(images[0], images[0].name, { note }).catch(e => fail(expected(e.message)));
  }

  async function pasteFromClipboard() {
    if (!navigator.clipboard || !navigator.clipboard.read) {
      setStatus(`Press ${PASTE_KEY} to paste an image.`);
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find(t => /^image\//.test(t));
        if (type) { await loadBlob(await item.getType(type), 'pasted-image'); return; }
      }
      for (const item of items) {
        if (item.types.includes('text/plain')) {
          const text = (await (await item.getType('text/plain')).text()).trim();
          if (ADDRESS.test(text)) { await takeAddress(text); return; }
        }
      }
      setStatus('The clipboard holds no image. Copy an image (not its file) and try again.', true);
    } catch (e) {
      if (e && e.expected) throw e;
      setStatus(`The browser did not let the page read the clipboard. Press ${PASTE_KEY} instead.`);
    }
  }

  document.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.act === 'pick') el.file.click(); else pasteFromClipboard().catch(fail);
  }));
  document.querySelectorAll('[data-sample]').forEach(b => b.addEventListener('click', () => {
    const which = b.dataset.sample, turn = ++loads;
    KVOT_VZ_SAMPLES[which]().then(blob => loadBlob(blob, `sample-${which}`, { turn, sample: which })).catch(fail);
  }));
  el.file.addEventListener('change', () => { loadFiles(el.file.files); el.file.value = ''; });
  el.urlForm.addEventListener('submit', (e) => { e.preventDefault(); loadUrl(el.url.value).catch(fail); });

  // Paste anywhere: an image is loaded; a web address too, unless it is being
  // pasted into a field, where it is just text.
  document.addEventListener('paste', (e) => {
    const dt = e.clipboardData;
    if (!dt) return;
    for (const item of dt.items) {
      if (item.kind === 'file' && /^image\//.test(item.type)) {
        e.preventDefault();
        loadBlob(item.getAsFile(), 'pasted-image').catch(err => fail(expected(err.message)));
        return;
      }
    }
    if (isTyping(e.target)) return;
    const text = (dt.getData('text/plain') || '').trim();
    if (ADDRESS.test(text)) {
      e.preventDefault();
      takeAddress(text).catch(fail);
    }
  });

  // Dropping anywhere: a file, or an image dragged from another page (which
  // arrives as its address).
  let dragDepth = 0;
  const droppable = (e) => {
    const types = Array.from((e.dataTransfer && e.dataTransfer.types) || []);
    return types.includes('Files') || types.includes('text/uri-list') || types.includes('text/html');
  };
  const veil = (on) => document.body.classList.toggle('vz-dragging', on);
  window.addEventListener('dragenter', (e) => { if (!droppable(e)) return; e.preventDefault(); dragDepth++; veil(true); });
  window.addEventListener('dragover', (e) => { if (!droppable(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  window.addEventListener('dragleave', (e) => { if (!droppable(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) veil(false); });
  window.addEventListener('drop', (e) => {
    if (!droppable(e)) return;
    e.preventDefault();
    dragDepth = 0; veil(false);
    const dt = e.dataTransfer;
    if (dt.files && dt.files.length) { loadFiles(dt.files); return; }
    const html = dt.getData('text/html') || '';
    const m = html.match(/<img[^>]+src\s*=\s*["']([^"']+)["']/i);
    const list = (dt.getData('text/uri-list') || '').split(/\r?\n/).find(l => l && l[0] !== '#');
    const text = (dt.getData('text/plain') || '').trim(), url = (m && m[1].replace(/&amp;/g, '&')) || list || (ADDRESS.test(text) ? text : '');
    if (url) takeAddress(url.trim()).catch(fail); else fail(expected('There is no image in what was dropped.'));
  });

  // ── The last picture, kept in this browser ────────────────────────────────

  let keepTimer = 0, unkept = 0;   // unkept, the number of the last change until it is kept
  let changes = 0;

  /* Something of the picture's has changed: soon it is kept as it is then. */
  function keep() {
    if (!src) return;
    unkept = ++changes;
    clearTimeout(keepTimer);
    keepTimer = setTimeout(keepNow, 600);
  }

  /* The picture as it is kept; null where it is not to be: a large one, and a
     sample that nothing has been done to. */
  const untouched = () => { const { ops, paints, frame } = edit.now; return !!src.sample && !ops.length && !paints.length && !frame; };
  function toKeep() {
    if (!src || src.blob.size > KVOT_VZ_KEEP.MOST || untouched()) return null;
    const { ops, paints, frame } = edit.now;
    return {
      at: Date.now(), name: src.name, sample: src.sample, blob: src.blob, edits: { ops, paints, frame },
      wide: src.wide, even: src.even, colours: src.colours, pen: src.pen, width: src.width,
      settings: Object.fromEntries(KEPT.map(k => [k, settings[k]])),
    };
  }

  function keepNow() {
    clearTimeout(keepTimer);
    keepTimer = 0;
    if (!src) return;
    const work = toKeep(), mine = unkept;
    if (!work && untouched()) KVOT_VZ_KEEP.forget(src.blob);   // what was done to it has been undone
    if (!work) { unkept = 0; return; }
    KVOT_VZ_KEEP.put(work).then((done) => { if (done && mine === unkept) unkept = 0; });
  }

  // A page that is left may not come back: a phone's most of all.
  document.addEventListener('visibilitychange', () => { if (document.hidden && keepTimer) keepNow(); });
  window.addEventListener('pagehide', (e) => KVOT_VZ_KEEP.leave(unkept ? toKeep() : null, e.persisted));
  window.addEventListener('pageshow', () => { KVOT_VZ_KEEP.back(); if (unkept && !keepTimer) keep(); });

  /* When it was kept, as one says it. */
  function whenOf(at) {
    const d = new Date(at), now = new Date(), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const days = Math.round((day(now) - day(d)) / 864e5), time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    if (days <= 0) return `today at ${time}`;
    if (days === 1) return `yesterday at ${time}`;
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
  }

  async function offerKept() {
    const work = await KVOT_VZ_KEEP.get();
    if (!work || src || loads) return;
    const done = [edit.said(work.edits, work.settings.ink), work.edits.frame ? 'cropped' : ''].filter(Boolean).join(', ');
    el.keptText.textContent = `${work.name}${done ? `, ${done}` : ''}, from ${whenOf(work.at)}.`;
    el.kept.hidden = false;
    const away = () => { const had = document.activeElement; el.kept.hidden = true; passOn(had, el.empty.querySelector('[data-act="pick"]')); };
    el.keptGo.onclick = async () => {
      away();
      const turn = ++loads, blob = await KVOT_VZ_KEEP.file(work);
      if (!blob) { if (turn === loads) setStatus('That picture is not kept any more.', true); return; }
      loadBlob(blob, work.name, { turn, kept: work, sample: work.sample || '' }).catch(e => fail(expected(e.message)));
    };
    el.keptDrop.onclick = () => { away(); KVOT_VZ_KEEP.drop(); };
  }

  // ── The two panes ─────────────────────────────────────────────────────────

  let raf = 0;
  function draw() {
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; drawSource(); drawVector(); drawPoints(); });
  }

  /* A pane's canvas as large as the pane, cleared, and its context. */
  function canvasOf(c, pane) {
    const r = pane.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    return { g, W, H, dpr, z: view.z * dpr };
  }

  /* A light checker, of 8 px on the screen: nothing is there. */
  let checks = null;
  function checker(g, dpr) {
    if (!checks || checks.dpr !== dpr) {
      const s = Math.round(8 * dpr), c = document.createElement('canvas'), p = c.getContext('2d');
      c.width = c.height = 2 * s;
      p.fillStyle = '#ffffff'; p.fillRect(0, 0, 2 * s, 2 * s);
      p.fillStyle = '#e4e7ea'; p.fillRect(0, 0, s, s); p.fillRect(s, s, s, s);
      checks = { dpr, c };
    }
    return g.createPattern(checks.c, 'repeat');
  }

  /* The zoom at which the picture is as large as it is by itself. */
  const actual = () => src.outW / src.w;

  function drawSource() {
    el.zoomVal.textContent = src ? `${Math.round(view.z / actual() * 100)} %` : '–';
    if (mode === 'vector') return;
    const { g, W, H, dpr, z } = canvasOf(el.canvas, el.paneSrc);
    if (!src) return;
    const read = mode === 'prepared' && preview, x0 = W / 2 - view.cx * z, y0 = H / 2 - view.cy * z;
    // Transparent pixels are traced as background, so they are shown as it;
    // in what was read in colour they are what is left out.
    g.fillStyle = read && settings.ink === 'colour' ? checker(g, dpr) : settings.ink === 'light' ? '#000' : '#fff';
    g.fillRect(x0, y0, src.w * z, src.h * z);
    g.setTransform(z, 0, 0, z, x0, y0);
    const img = read ? preview : src.canvas;
    // Zoomed in, the pixels are shown as pixels: the steps the smoothing is
    // there to remove.
    g.imageSmoothingEnabled = z * (img.width / src.w) < 2;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, src.w, src.h);
  }

  function drawVector() {
    const r = el.paneVec.getBoundingClientRect();
    if (!src || !r.width || !r.height) return;
    const w = r.width / view.z, h = r.height / view.z;
    el.svg.setAttribute('viewBox', `${view.cx - w / 2} ${view.cy - h / 2} ${w} ${h}`);
    // Checker squares 8 screen pixels whatever the zoom.
    const s = 8 / view.z, ground = el.checker.firstElementChild;
    for (const node of [el.checker, ground]) { node.setAttribute('width', 2 * s); node.setAttribute('height', 2 * s); }
    for (const [ck, o] of [[el.ck1, 0], [el.ck2, s]]) {
      ck.setAttribute('x', o); ck.setAttribute('y', o); ck.setAttribute('width', s); ck.setAttribute('height', s);
    }
    edit.zoomed();
  }

  /* The points the curves go through, over the vector. */
  let points = null;
  function drawPoints() {
    const on = el.points.checked && !!result && !!result.d;
    el.dots.hidden = !on;
    if (!on) return;
    if (!points) {
      const out = [];
      for (const m of result.d.matchAll(/([MC])([^MCZ]*)/g)) { const v = m[2].match(/-?\d*\.?\d+/g); out.push(+v[v.length - 2], +v[v.length - 1]); }
      points = new Float32Array(out);
    }
    const { g, W, H, dpr, z } = canvasOf(el.dots, el.paneVec), x0 = W / 2 - view.cx * z, y0 = H / 2 - view.cy * z;
    const seen = [];
    for (let i = 0; i < points.length; i += 2) {
      const x = points[i] * z + x0, y = points[i + 1] * z + y0;
      if (x > -9 && y > -9 && x < W + 9 && y < H + 9) seen.push(x, y);
    }
    // Small squares, smaller where they are many.
    const r = (seen.length > 8000 ? 1.5 : seen.length > 2000 ? 2 : 3) * dpr;
    g.fillStyle = '#1a6fd9';
    for (let i = 0; i < seen.length; i += 2) g.fillRect(seen[i] - r, seen[i + 1] - r, 2 * r, 2 * r);
    if (r < 3 * dpr) return;
    g.fillStyle = '#ffffff';
    for (let i = 0; i < seen.length; i += 2) g.fillRect(seen[i] - r + dpr, seen[i + 1] - r + dpr, 2 * (r - dpr), 2 * (r - dpr));
  }
  el.points.addEventListener('change', draw);

  function fit() {
    if (!src) return;
    const r = el.paneVec.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const z = Math.min(r.width / src.w, r.height / src.h) * 0.94;
    // A small picture fitted in is many times its size: that is within reach too.
    Object.assign(view, { z, cx: src.w / 2, cy: src.h / 2, minZ: Math.min(z / 4, actual()), maxZ: Math.max(64, 4 * z), fitted: true });
    draw();
  }

  /* Zoom by k about a point (mx, my) given from the pane's centre. */
  function zoomAt(mx, my, k) {
    if (!src) return;
    const wx = view.cx + mx / view.z, wy = view.cy + my / view.z;
    const z = Math.min(view.maxZ, Math.max(view.minZ, view.z * k));
    view.cx = wx - mx / z; view.cy = wy - my / z; view.z = z;
    view.fitted = false;
    draw();
  }

  function shift(dx, dy) {
    view.cx -= dx / view.z; view.cy -= dy / view.z;
    view.fitted = false;
    draw();
  }

  /* The point of the picture under a pointer on the vector. */
  function toPicture(e) {
    const r = el.paneVec.getBoundingClientRect();
    return { x: view.cx + (e.clientX - r.left - r.width / 2) / view.z, y: view.cy + (e.clientY - r.top - r.height / 2) / view.z };
  }

  /* Drag to move, scroll or pinch to zoom, double-click to fit. On the
     vector, with another tool than Move, a drag (or a click) is the tool's;
     the picture then moves with the space bar held, the middle button, or
     two fingers. */
  function panes(pane) {
    const pts = new Map();
    const vec = pane === el.paneVec, own = (e) => !!(vec && e.target.closest && e.target.closest('.vz-over'));
    let press = null;        // where a press began that may be a click
    const about = (x, y, k) => { const r = pane.getBoundingClientRect(); zoomAt(x - r.left - r.width / 2, y - r.top - r.height / 2, k); };
    pane.addEventListener('wheel', (e) => {
      if (!src) return;
      e.preventDefault();
      const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? pane.clientHeight : 1);
      about(e.clientX, e.clientY, Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)));
    }, { passive: false });
    // Two fingers on a trackpad are a wheel with Ctrl, but in Safari events of
    // their own. A phone sends those as well, beside the fingers themselves,
    // which are followed below.
    let scale = 1;
    const pinched = (e) => {
      if (!src) return;
      e.preventDefault();
      if (e.type === 'gesturechange' && !pts.size && !edit.gesture) about(e.clientX, e.clientY, e.scale / scale);
      scale = e.scale;
    };
    for (const kind of ['gesturestart', 'gesturechange', 'gestureend']) pane.addEventListener(kind, pinched);
    pane.addEventListener('pointerdown', (e) => {
      if (!src || (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1)) return;
      if (own(e)) return;
      if (e.button === 1) e.preventDefault();
      if (vec && edit.tool !== 'move' && !edit.panning && e.button === 0 && !pts.size && !edit.gesture) {
        pane.setPointerCapture(e.pointerId);
        edit.start(e);
        return;
      }
      if (vec && edit.gesture) {
        // A second finger: the stroke or box is let go, and the two fingers
        // move and zoom the picture.
        const g = edit.gesture;
        edit.cancel();
        pts.set(g.pointerId, g.last);
      }
      pane.setPointerCapture(e.pointerId);
      press = pts.size ? null : { x: e.clientX, y: e.clientY };
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pane.classList.add('vz-grabbing');
    });
    pane.addEventListener('pointermove', (e) => {
      if (vec && edit.gesture && e.pointerId === edit.gesture.pointerId) { edit.move(e); return; }
      const prev = pts.get(e.pointerId);
      if (!prev) { if (vec) edit.hover(e); return; }
      const now = { x: e.clientX, y: e.clientY };
      if (press && Math.hypot(now.x - press.x, now.y - press.y) >= 4) press = null;
      if (pts.size === 1) {
        shift(now.x - prev.x, now.y - prev.y);
      } else if (pts.size === 2) {
        // Pinch: follow the midpoint, and zoom by the change in spread.
        const other = [...pts.entries()].find(([id]) => id !== e.pointerId)[1];
        const m0 = { x: (prev.x + other.x) / 2, y: (prev.y + other.y) / 2 }, m1 = { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 };
        const d0 = Math.hypot(prev.x - other.x, prev.y - other.y), d1 = Math.hypot(now.x - other.x, now.y - other.y);
        shift(m1.x - m0.x, m1.y - m0.y);
        if (d0 > 0) about(m1.x, m1.y, d1 / d0);
      }
      pts.set(e.pointerId, now);
    });
    const end = (e) => {
      if (vec && edit.gesture && e.pointerId === edit.gesture.pointerId) {
        if (e.type === 'pointerup') edit.end(e); else edit.cancel();
        return;
      }
      if (vec && press && e.type === 'pointerup' && pts.has(e.pointerId) && edit.tool === 'move' && e.button === 0) pickColour(e);
      press = null;
      pts.delete(e.pointerId);
      if (!pts.size) pane.classList.remove('vz-grabbing');
    };
    pane.addEventListener('pointerup', end);
    pane.addEventListener('pointercancel', end);
    if (vec) pane.addEventListener('pointerleave', () => edit.leave());
    pane.addEventListener('dblclick', (e) => {
      if (vec && (edit.tool !== 'move' || own(e))) return;
      fit();
    });
  }
  panes(el.paneSrc);
  panes(el.paneVec);

  /* A click on the vector with Move: the colour there opens its swatch. */
  function pickColour(e) {
    if (!result || !result.layers) return;
    const p = toPicture(e), k = edit.pieceAt(p.x, p.y, 3 / view.z), l = k >= 0 && edit.layerOf(k);
    palette.select(l ? l.of : null);
  }

  el.zoomIn.addEventListener('click', () => zoomAt(0, 0, 1.5));
  el.zoomOut.addEventListener('click', () => zoomAt(0, 0, 1 / 1.5));
  el.zoomVal.addEventListener('click', () => { if (src) zoomAt(0, 0, actual() / view.z); });
  el.fit.addEventListener('click', fit);

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => { if (view.fitted) fit(); else draw(); }).observe(el.paneVec);
  } else {
    window.addEventListener('resize', () => { if (view.fitted) fit(); else draw(); });
  }

  function setMode(m) {
    mode = m;
    for (const [name, b] of [['original', el.modeOriginal], ['prepared', el.modePrepared], ['vector', el.modeVector]]) b.setAttribute('aria-pressed', String(m === name));
    el.panes.classList.toggle('vz-solo', m === 'vector');
    el.srcLabel.textContent = m === 'prepared' ? el.modePrepared.textContent : 'Original';
    if (m === 'prepared' && src && previewKey !== readKey()) schedule(0);
    if (view.fitted) fit(); else draw();
  }
  el.modeOriginal.addEventListener('click', () => setMode('original'));
  el.modePrepared.addEventListener('click', () => setMode('prepared'));
  el.modeVector.addEventListener('click', () => setMode('vector'));

  /* The picture faintly behind the vector: the file itself, or a copy of the
     part that is traced, made when it is first wanted. */
  function showUnder() {
    const on = el.under.checked && !!src;
    el.underimg.setAttribute('display', on ? 'inline' : 'none');
    if (!on) return;
    if (!edit.now.frame) { el.underimg.setAttribute('href', src.url); return; }
    if (src.underUrl) { el.underimg.setAttribute('href', src.underUrl); return; }
    const mine = src, c = src.canvas;
    el.underimg.removeAttribute('href');
    c.toBlob(b => {
      if (!b || mine !== src || c !== src.canvas) return;
      src.underUrl = URL.createObjectURL(b);
      el.underimg.setAttribute('href', src.underUrl);
    }, 'image/png');
  }
  el.under.addEventListener('change', showUnder);

  // ── The keys ──────────────────────────────────────────────────────────────

  /* Whether what is typed goes into t, a field for text or a list. */
  function isTyping(t) {
    return !!t && (t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable ||
      (t.tagName === 'INPUT' && !/^(range|radio|checkbox|color|button)$/.test(t.type)));
  }
  const TOOL_KEYS = { m: 'move', r: 'remove', e: 'erase', d: 'draw' };
  const WAYS = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

  /* The space bar presses the button that has the keyboard, and held it lets a
     drag move the picture. Which it is goes by what was used last: after Tab it
     is the button's, and after the pointer the picture's, where that is. */
  let byTab = false, overPicture = false, lastAt = '';
  const pointed = (e) => {
    const at = `${e.screenX} ${e.screenY}`, t = e.target;
    if (e.type === 'pointermove' && at === lastAt) return;   // the page has moved, and not the pointer
    lastAt = at;
    byTab = false;
    overPicture = !!(t && t.closest && t.closest('.vz-pane') && !t.closest('.vz-over'));
  };
  for (const type of ['pointermove', 'pointerdown']) document.addEventListener(type, pointed, true);
  function takesSpace(t) {
    const b = t && t.closest && t.closest('button, input, select, summary, a[href], [role="button"]');
    return !!b && (byTab || (!overPicture && !b.dataset.tool));
  }

  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (e.key === 'Tab') byTab = true;
    if (!src || !e.key || e.defaultPrevented) return;   // (a browser filling in a form sends keys without a name)
    const typing = isTyping(t), key = e.key.length === 1 ? e.key.toLowerCase() : e.key, command = (e.metaKey || e.ctrlKey) && !e.altKey;
    if (el.pp.open || el.cr.open) {
      // The browser's own Save would save the page.
      if (!command || key !== 's' || e.shiftKey) return;
      e.preventDefault();
      if (el.pp.open && !e.repeat) el.ppGo.click();
      return;
    }
    if (command) {
      if (key === 's' && !e.shiftKey) {
        e.preventDefault();
        if (!el.download.disabled) save.saveAs('svg');
      } else if (!typing && (key === 'z' || (key === 'y' && !e.metaKey))) {
        // Text being typed keeps the browser's own undo.
        e.preventDefault();
        if (key === 'y' || e.shiftKey) edit.redo(); else edit.undo();
      }
      return;
    }
    if (typing || e.altKey) return;
    if (key === 'Escape') {
      if (!edit.gesture && edit.tool === 'move') return;
      e.preventDefault();
      if (edit.gesture) edit.cancel(); else edit.setTool('move');
      return;
    }
    if (key === ' ') {
      if (edit.tool === 'move' || (!edit.panning && takesSpace(t))) return;
      e.preventDefault();
      edit.pan(true);
      return;
    }
    if (WAYS[key]) {
      // A slider, a list of choices and a menu have the arrows for themselves.
      if (t && t.closest && t.closest('input, [role="menu"], .info-panel')) return;
      shift(WAYS[key][0] * 48, WAYS[key][1] * 48);
    } else if (TOOL_KEYS[key]) { if (!e.repeat) edit.setTool(TOOL_KEYS[key]); } else if (key === '[' || key === ']') edit.resize(key === ']');
    else if (key === '+' || key === '=') zoomAt(0, 0, 1.5);
    else if (key === '-') zoomAt(0, 0, 1 / 1.5);
    else if (key === '0') fit();
    else if (key === '1') zoomAt(0, 0, actual() / view.z);
    else return;
    e.preventDefault();
  });
  // The space bar's release is prevented too, so a focused button is not pressed by it.
  document.addEventListener('keyup', (e) => { if (e.key === ' ' && edit.panning) { e.preventDefault(); edit.pan(false); } });
  window.addEventListener('blur', () => edit.pan(false));

  // ── The menus ─────────────────────────────────────────────────────────────

  /* Each .vz-menu is a popover with a button that opens it: put under the
     button, or over it low down in the window; the arrow keys go through it,
     and a choice, a press elsewhere, Escape and scrolling its button away
     shut it. The event of a scroll comes a frame later, so one from before the
     menu was opened, where the button stands still, is none of its business. */
  function setupMenus() {
    const menus = [...document.querySelectorAll('.vz-menu[popover]')], open = new Map();
    if (typeof HTMLElement.prototype.showPopover !== 'function') menus.forEach(standIn);
    const items = (menu) => [...menu.querySelectorAll('button')].filter(b => !b.hidden && !b.disabled);
    for (const menu of menus) {
      const button = document.querySelector(`[popovertarget="${menu.id}"]`);
      menu.addEventListener('toggle', (e) => {
        button.setAttribute('aria-expanded', String(e.newState === 'open'));
        open.delete(menu);
        if (e.newState !== 'open') return;
        const r = button.getBoundingClientRect(), m = menu.getBoundingClientRect(), W = document.documentElement.clientWidth;
        const left = menu.dataset.align === 'right' ? r.right - m.width : r.left, H = window.innerHeight;
        const over = r.top - 4 - m.height >= 4 && (r.bottom > 0.7 * H || r.bottom + 4 + m.height > H - 4);
        menu.style.left = `${Math.round(Math.max(6, Math.min(W - 6 - m.width, left)))}px`;
        menu.style.top = `${Math.round(over ? r.top - 4 - m.height : Math.max(4, Math.min(H - 4 - m.height, r.bottom + 4)))}px`;
        menu.classList.add('vz-menu-placed');
        open.set(menu, () => { const q = button.getBoundingClientRect(); return Math.max(Math.abs(q.left - r.left), Math.abs(q.top - r.top)) > 1; });
        const first = items(menu)[0];
        if (first) first.focus({ preventScroll: true });
      });
      menu.addEventListener('beforetoggle', () => menu.classList.remove('vz-menu-placed'));
      menu.addEventListener('click', (e) => { if (e.target.closest('button')) menu.hidePopover(); });
      menu.addEventListener('keydown', (e) => {
        const list = items(menu), at = list.indexOf(document.activeElement);
        const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: list.length - 1 }[e.key];
        if (to === undefined || !list.length) return;
        e.preventDefault();
        list[(to + list.length) % list.length].focus();
      });
    }
    document.addEventListener('scroll', () => { for (const [menu, moved] of open) if (moved()) menu.hidePopover(); }, true);
  }

  /* A menu in a browser from before popovers: shown and hidden here, with a
     popover's own events at its moments. */
  function standIn(menu) {
    const button = document.querySelector(`[popovertarget="${menu.id}"]`), isOpen = () => !menu.hidden;
    const tell = (type, newState) => menu.dispatchEvent(Object.assign(new Event(type), { newState }));
    menu.removeAttribute('popover');
    menu.hidden = true;
    menu.showPopover = () => {
      if (isOpen()) return;
      tell('beforetoggle', 'open');
      menu.hidden = false;
      menu.classList.add('vz-menu-open');
      tell('toggle', 'open');
    };
    menu.hidePopover = () => {
      if (!isOpen()) return;
      const had = menu.contains(document.activeElement);
      tell('beforetoggle', 'closed');
      menu.hidden = true;
      menu.classList.remove('vz-menu-open');
      tell('toggle', 'closed');
      if (had) button.focus({ preventScroll: true });
    };
    button.addEventListener('click', () => { if (isOpen()) menu.hidePopover(); else menu.showPopover(); });
    document.addEventListener('pointerdown', (e) => { if (!menu.contains(e.target) && !button.contains(e.target)) menu.hidePopover(); }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) { e.preventDefault(); menu.hidePopover(); } }, true);
  }

  // ── The parts of the page ─────────────────────────────────────────────────

  const core = {
    el, settings, view, setStatus, fail, saveSettings, schedule, idle, settled, size, show, toPicture, keep, passOn,
    get src() { return src; },
    get result() { return result; },
    /* Another part of the picture is traced from now on. */
    frameChanged() { takeFrame(); },
    /* The edits have changed. */
    editsChanged() { palette.fill(); palette.show(); keep(); schedule(0); },
  };
  let save = null;
  const palette = core.palette = KVOT_VZ_PALETTE.setup(core);
  const edit = core.edit = KVOT_VZ_EDIT.setup(core);
  const crop = KVOT_VZ_CROP.setup(core);
  save = KVOT_VZ_SAVE.setup(core);

  // ── Start ─────────────────────────────────────────────────────────────────

  document.querySelectorAll('.vz-pastekey').forEach(k => { k.textContent = PASTE_KEY; });
  el.print.dataset.hint = PRINT_KEY;
  if (typeof KvotInfo !== 'undefined') KvotInfo.setup({ topics: KVOT_VZ_TOPICS.make({ settings, keys: { undo: UNDO_KEY, redo: REDO_KEY, save: SAVE_KEY, print: PRINT_KEY }, touch: TOUCH }) });
  setupMenus();
  showSettings();
  startWorker();
  offerKept();
  draw();
})();
