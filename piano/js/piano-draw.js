/* ==========================================================================
   PIANO - WHAT IS DRAWN

   The pictures of piano.html, apart from what happens on it:

     h, sv, ICON   elements of the page, of a drawing, and the small pictures;
     staff         notes on one long line that slides under its box, for
                   playing: a cursor, a line that moves in time, notes that
                   turn green;
     sheet         a whole melody on as many lines as it needs, for reading
                   through, for choosing a part and for what went wrong;
     keys          the keyboard, with its lights.

   Both kinds of staff are set by the same code (system), in units of a tenth
   of the space between two staff lines: the staff's top line is at y 40, its
   bottom line at 80, and one step - from a line to the space above it - is 5.

   The names of the notes follow the chosen style: use({ style }) gives the
   function that says it.
   ========================================================================== */

const PN_DRAW = (() => {
  'use strict';

  const S = typeof PN_SONGS !== 'undefined' ? PN_SONGS : require('./piano-songs.js');
  const SVGNS = 'http://www.w3.org/2000/svg';

  let style = () => 'h';
  function use(o) { if (o.style) style = o.style; }
  const nameOf = n => S.nameOf(n, style());
  const sayName = n => S.sayName(n, style());

  /* ── Elements ─────────────────────────────────────────────────────────── */

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'icon') e.innerHTML = ICON[v] || '';
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      e.append(kid);
    }
    return e;
  }

  function sv(name, attrs, ...kids) {
    const e = document.createElementNS(SVGNS, name);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') e.textContent = v;
      else e.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid) e.append(kid);
    return e;
  }

  /* The page's pictures: 24 by 24, drawn with the text's colour. */
  const svgIcon = (body, more) => `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"${more || ''}>${body}</svg>`;
  const ICON = {
    star: svgIcon('<path fill="currentColor" stroke-width="1.4" d="M12 2.9l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.3l-5.6 3 1.1-6.3L2.9 9.6l6.3-.9z"/>'),
    flame: svgIcon('<path fill="currentColor" stroke-width="1.2" d="M12.4 2.6c.5 3.2 5 5.3 5 10.4a5.4 5.4 0 0 1-10.8 0c0-2 .8-3.5 2-4.7.1 1.5.7 2.5 1.7 3 .1-3.3.7-6.3 2.1-8.7z"/>'),
    lock: svgIcon('<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>'),
    mic: svgIcon('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>'),
    note: svgIcon('<ellipse cx="8.5" cy="17.5" rx="3.4" ry="2.6" fill="currentColor" transform="rotate(-20 8.5 17.5)"/><path d="M11.7 16.8V4.5c2.6.6 4.8 2.2 5 5.3"/>'),
    notes: svgIcon('<ellipse cx="6.8" cy="18" rx="2.9" ry="2.2" fill="currentColor" transform="rotate(-20 6.8 18)"/><ellipse cx="16.8" cy="16" rx="2.9" ry="2.2" fill="currentColor" transform="rotate(-20 16.8 16)"/><path d="M9.5 17.4V6.5l10-2v11"/><path d="M9.5 9.7l10-2" stroke-width="2.6"/>'),
    keys: svgIcon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M9 5v14M15 5v14"/><path d="M9 5v8M15 5v8" stroke-width="3.4" stroke-linecap="butt"/>'),
    eye: svgIcon('<path d="M2.5 12s3.5-6.2 9.5-6.2S21.5 12 21.5 12s-3.5 6.2-9.5 6.2S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/>'),
    hand: svgIcon('<path d="M7.5 12.5V6.3a1.5 1.5 0 0 1 3 0v4.2V4.8a1.5 1.5 0 0 1 3 0v5.7V6a1.5 1.5 0 0 1 3 0v5.5V8.8a1.4 1.4 0 0 1 2.8 0v5.7c0 3.8-2.7 6.5-6.3 6.5-2.9 0-4.4-1.2-5.8-3.5l-2.5-4.2a1.5 1.5 0 0 1 2.5-1.6z"/>'),
    trophy: svgIcon('<path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 5.5H4.3c0 3 1.3 4.7 3.7 5M16.5 5.5h3.2c0 3-1.3 4.7-3.7 5M12 14v3.5M8.5 20h7M9.5 17.5h5"/>'),
    target: svgIcon('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.6"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>'),
    tree: svgIcon('<path d="M12 2.8l4 5.2h-2.2l3.7 4.8h-2.3l3.8 5H5l3.8-5H6.5l3.7-4.8H8z"/><path d="M12 17.8V21"/>'),
    gift: svgIcon('<rect x="4" y="10" width="16" height="10.5" rx="1.5"/><path d="M3 7h18v3H3zM12 7v13.5M12 7c-1.5-3.5-5.5-3.7-5.5-1.5S9 7 12 7zm0 0c1.5-3.5 5.5-3.7 5.5-1.5S15 7 12 7z"/>'),
    pen: svgIcon('<path d="M4 20l1-4.5L16.2 4.3a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8.5 19z"/><path d="M14.5 6l3.5 3.5"/>'),
    check: svgIcon('<path d="M5 12.5l4.5 4.5L19 7.5" stroke-width="2.6"/>'),
    ear: svgIcon('<path d="M7 9.5a5.5 5.5 0 0 1 11 0c0 3.5-3.2 4.2-3.2 7.3a3.3 3.3 0 0 1-6 1.7"/><path d="M10 10a2.6 2.6 0 0 1 5 .5"/>'),
    plus: svgIcon('<path d="M12 5v14M5 12h14" stroke-width="2.4"/>'),
    chevron: svgIcon('<path d="M6 9.5l6 6 6-6" stroke-width="2.2"/>'),
    stairs: svgIcon('<path d="M3.5 20h4.3v-4.5h4.3V11h4.3V6.5h4.1" stroke-width="2.3"/>'),
    repeat: svgIcon('<path d="M5 12a7 7 0 0 1 12-4.9L19.5 9.5M19.5 4.5v5h-5M19 12a7 7 0 0 1-12 4.9L4.5 14.5M4.5 19.5v-5h5"/>'),
    heart: svgIcon('<path fill="currentColor" d="M12 20S3.8 15.2 3.8 9.3A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 8.2 1.7C20.2 15.2 12 20 12 20z"/>'),
    cake: svgIcon('<path d="M4 20.5h16M5.5 20.5V14a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v6.5M5.5 16c2.2 1.6 4.3 1.6 6.5 0s4.3-1.6 6.5 0M12 12V8.5"/><path fill="currentColor" d="M12 3.5c1.3 1.5 1.3 2.8 0 3.5-1.3-.7-1.3-2 0-3.5z"/>'),
  };

  function starRow(n, cls) {
    const row = h('span', { class: `pn-stars ${cls || ''}`, role: 'img', 'aria-label': `${n} av 3 stjärnor` });
    for (let k = 1; k <= 3; k++) row.append(h('span', { class: k <= n ? 'pn-star is-on' : 'pn-star', icon: 'star' }));
    return row;
  }

  /* ── One line of notes ────────────────────────────────────────────────── */

  /* The G clef, drawn as one line: staff's top line at y 0, the G line at 30. */
  const CLEF = 'M-5.5 47.5c-.3 5.4 7.9 6.3 8.3.3.2-3-1-9.5-2.3-17.8C-1 20.5-3.2 8.5-3 1.5-2.8-5.5 0-11.5 3-12.5c2.3-.8 3.8 3 3.3 7.5C5.5 2.5-9.5 10-9.5 22.5c0 7 4.7 12.3 10.8 12.3 5 0 8.5-3.5 8.5-7.8 0-4.3-3.3-7.2-7-7.2-3.5 0-6 2.5-6 5.6 0 2.3 1.5 4.1 3.4 4.6';
  /* The F clef, with the F line at y 0 and its two dots on either side of it. */
  const CLEF_F = 'M-8.5 .5C-9.5-6.5-4-10.3 1.5-10.3 7.5-10.3 10.5-6 10.5-.5 10.5 8 3 16.5-9 21.5';

  /* What differs between the clefs: the step of the staff's bottom line (E4
     or G2), and how high and how low the clef itself reaches. */
  const CLEFS = {
    treble: { base: 30, top: 26, bottom: 97 },
    bass: { base: 18, top: 34, bottom: 86 },
  };

  function shape(beats) {
    if (beats >= 4) return { open: true, stem: false, flags: 0, dot: beats >= 6 };
    if (beats >= 2) return { open: true, stem: true, flags: 0, dot: beats >= 3 };
    if (beats >= 1) return { open: false, stem: true, flags: 0, dot: beats >= 1.5 };
    if (beats >= 0.5) return { open: false, stem: true, flags: 1, dot: beats >= 0.75 };
    return { open: false, stem: true, flags: 2, dot: false };
  }

  /* A rest. Silence for a whole bar is the whole rest's sign without a dot,
     however many beats (per) the bar has. */
  function drawRest(g, n, x, per) {
    const bar = n.beat === 0 && n.beats === per;
    const sh = shape(n.beats);
    if (bar || n.beats >= 4) g.append(sv('rect', { x: x - 7, y: 50, width: 14, height: 5, class: 'pn-ink' }));
    else if (n.beats >= 2) g.append(sv('rect', { x: x - 7, y: 55, width: 14, height: 5, class: 'pn-ink' }));
    else if (n.beats >= 1) g.append(sv('path', { d: `M${x - 3} 46l6 8-5 6 6 8c-5-2-8.5 1-5.5 6`, class: 'pn-line' }));
    else if (n.beats >= 0.5) g.append(sv('path', { d: `M${x + 3.5} 54l-4.5 15M${x + 3.5} 54c-1.5 2.5-4 3.5-6.5 2.5`, class: 'pn-line' }));
    else g.append(sv('path', { d: `M${x + 3.5} 54l-6 20M${x + 3.5} 54c-1.5 2.5-4 3.5-6.5 2.5M${x + 2} 59c-1.5 2.5-4 3.5-6.5 2.5`, class: 'pn-line' }));
    if (sh.dot && !bar) g.append(sv('circle', { cx: x + (n.beats >= 2 ? 12 : 9), cy: 55, r: 1.9, class: 'pn-ink' }));
  }

  /* The sign before each note: 1 sharp, -1 flat, 'n' a natural - the white
     key again, after the black one of its place earlier in the bar - or 0. */
  function signs(notes) {
    const altered = new Map();
    let bar = null;
    return notes.map(n => {
      if (n.bar !== bar) { altered.clear(); bar = n.bar; }
      if (n.rest) return 0;
      const was = altered.get(n.step) || 0;
      altered.set(n.step, n.acc);
      return n.acc || (was ? 'n' : 0);
    });
  }

  const VERDICT = { early: '‹', late: '›', missed: '×', weak: '!' };

  /* Two eighth notes that share a beat share a beam: the partner of each. */
  function pairs(notes) {
    const other = new Map();
    for (let i = 0; i + 1 < notes.length; i++) {
      const a = notes[i], b = notes[i + 1];
      if (a.rest || b.rest || a.beats !== 0.5 || b.beats !== 0.5 || !Number.isInteger(a.beat) || a.bar !== b.bar) continue;
      other.set(i, i + 1).set(i + 1, i);
      i++;
    }
    return other;
  }

  /* The room each note takes, up to the next: on a sheet (tight) less than on
     the strip, but enough for the sign of the note after it, and for a flag
     beside a bar line. */
  function rooms(notes, o) {
    if (o.plain) return notes.map(() => 46);
    if (!o.tight) return notes.map(n => 18 + 16 * Math.min(4, n.beats));
    const sign = signs(notes);
    const other = pairs(notes);
    return notes.map((n, i) => {
      const next = notes[i + 1];
      const flag = next && next.bar !== n.bar && !n.rest && n.beats < 1 && !other.has(i);
      return Math.max(16 + 13 * Math.min(4, n.beats), flag || (next && next.bar === n.bar && sign[i + 1] !== 0) ? 28 : 0);
    });
  }
  const leadOf = o => (o.plain ? 62 : o.noTime ? 50 : 78);

  /* The width of a line, before it is stretched. */
  function natural(notes, o) {
    const lines = o.plain ? 0 : notes.filter((n, i) => i > 0 && n.bar !== notes[i - 1].bar).length;
    return leadOf(o) + 13 * lines + rooms(notes, o).reduce((sum, r) => sum + r, 0) + (o.plain ? 14 : 20);
  }

  /**
   * Where everything on one line of notes goes. o: time, clef ('bass'),
   * letters, fingers (the lowest key of the hand) and left (the left hand's),
   * fing (a finger per sounding note, as a string), plain (whole notes with no
   * rhythm), tight (a sheet's closer spacing), noTime (no time signature: a
   * line after the first), open (the melody goes on: a single bar line at the
   * end), width (stretch the line to this), marks (a sign over a note:
   * 'early', 'late', 'missed' or 'weak'), parts (a number over the first note
   * of each part), goesOn (the first note goes on with the part of the line
   * before).
   *
   * The line is only as tall as what is on it - the staff and its clef, the
   * highest and the lowest note, the rows of fingers and letters where there
   * are any - so that a low box (a phone on its side) is filled with notes and
   * not with empty paper.
   */
  function measure(notes, o) {
    const clef = CLEFS[o.clef] || CLEFS.treble;
    const yOf = step => 80 - (step - clef.base) * 5;
    const mid = clef.base + 4;
    const lead = leadOf(o);
    const own = natural(notes, o);
    const wide = o.width && o.width > own ? (o.width - lead - 20) / (own - lead - 20) : 1;
    const room = rooms(notes, o);
    const xs = [];
    const barXs = [];
    let x = lead;
    notes.forEach((n, i) => {
      if (i > 0 && !o.plain && n.bar !== notes[i - 1].bar) { barXs.push(x + 1); x += 13 * wide; }
      xs.push(x + 11);
      x += room[i] * wide;
    });
    const W = x + (o.plain ? 14 : 20);

    const beamWith = new Map();
    for (const [i, other] of o.plain ? [] : pairs(notes)) {
      const a = notes[i], b = notes[other];
      const up = (a.step + b.step) / 2 < mid;
      const y = up ? Math.min(yOf(a.step), yOf(b.step)) - 29 : Math.max(yOf(a.step), yOf(b.step)) + 29;
      beamWith.set(i, { up, y, first: other > i, other });
    }

    // Each note's shape, its sign, and where its stem ends.
    const sign = signs(notes);
    const geo = notes.map((n, i) => {
      if (n.rest) return null;
      const y = yOf(n.step);
      const sh = o.plain ? { open: true, stem: false, flags: 0, dot: false } : shape(n.beats);
      const beam = beamWith.get(i) || null;
      const up = beam ? beam.up : n.step < mid;
      const end = !sh.stem ? y : beam ? beam.y : up ? y - 31 : y + 31;
      return { y, sh, beam, up, end };
    });

    // How high and how low the drawing reaches: the clef, then the notes.
    const low = o.fingers ? S.fromMidi(o.fingers).step : null;
    let top = clef.top;
    let bottom = clef.bottom;
    notes.forEach((n, i) => {
      const q = geo[i];
      if (!q) return;
      const mark = o.marks && VERDICT[o.marks[i]] ? 14 : 0;
      top = Math.min(top, q.y - (sign[i] === 0 ? 6 : sign[i] < 0 ? 14 : 11) - mark, q.end - 1 - mark);
      bottom = Math.max(bottom, q.y + (sign[i] === 0 || sign[i] < 0 ? 6 : 10), q.end + 1);
    });
    const starts = !o.parts ? [] : notes.map((n, i) => (i === 0 || n.part !== notes[i - 1].part) && !(i === 0 && o.goesOn) ? i : -1).filter(i => i >= 0);
    const partY = starts.length ? top - 9 : null;
    if (partY !== null) top = partY - 9;
    const fingerY = o.fing || low !== null ? top - 5 : null;
    if (fingerY !== null) top = fingerY - 10;
    const letterY = o.letters ? bottom + 14 : null;
    if (letterY !== null) bottom = letterY + 3;
    top -= 4;
    bottom += 4;
    return { clef, yOf, xs, barXs, W, H: bottom - top, top, bottom, sign, geo, low, starts, partY, fingerY, letterY };
  }

  /* The five lines, and the clef that begins them. */
  const staffLines = (x1, x2) => [0, 1, 2, 3, 4].map(k => sv('line', { x1, x2, y1: 40 + 10 * k, y2: 40 + 10 * k, class: 'pn-staffline' }));
  function clefSign(clef) {
    if (clef !== 'bass') return sv('path', { d: CLEF, transform: 'translate(24 40)', class: 'pn-clef' });
    return sv('g', { transform: 'translate(22 50)', class: 'pn-clef pn-clef-f' },
      sv('path', { d: CLEF_F }), sv('circle', { cx: -5.8, cy: 0.4, r: 3, class: 'pn-clefdot' }),
      sv('circle', { cx: 16, cy: -5, r: 2, class: 'pn-clefdot' }), sv('circle', { cx: 16, cy: 5, r: 2, class: 'pn-clefdot' }));
  }

  /* One line of notes, drawn: options as for measure. */
  function system(notes, o) {
    const per = o.time || 4;
    const { clef, yOf, xs, barXs, W, H, top, bottom, sign, geo, low, starts, partY, fingerY, letterY } = measure(notes, o);

    const root = sv('svg', { class: 'pn-staff', viewBox: `0 ${top} ${W} ${H}`, role: 'img', 'aria-label': o.label || 'Noter' });
    const cursor = sv('rect', { class: 'pn-cursor', x: -14, y: top + 2, width: 28, height: H - 4, rx: 9, visibility: 'hidden' });
    root.append(cursor);
    root.append(...staffLines(4, W - 4), clefSign(o.clef));
    if (!o.plain) {
      if (!o.noTime) {
        root.append(sv('text', { x: 56, y: 59, class: 'pn-timesig', text: String(per) }));
        root.append(sv('text', { x: 56, y: 79, class: 'pn-timesig', text: '4' }));
      }
      for (const bx of barXs) root.append(sv('line', { x1: bx, x2: bx, y1: 40, y2: 80, class: 'pn-barline' }));
      if (o.open) {
        root.append(sv('line', { x1: W - 5, x2: W - 5, y1: 40, y2: 80, class: 'pn-barline' }));
      } else {
        root.append(sv('line', { x1: W - 10, x2: W - 10, y1: 40, y2: 80, class: 'pn-barline' }));
        root.append(sv('line', { x1: W - 5.5, x2: W - 5.5, y1: 40, y2: 80, class: 'pn-barline pn-barline-end' }));
      }
    }
    for (const i of starts) {
      root.append(sv('g', { class: 'pn-partmark', transform: `translate(${xs[i]} ${partY})` }, sv('circle', { r: 8 }), sv('text', { y: 3.9, text: String(notes[i].part + 1) })));
    }

    let sounding = 0;
    const groups = notes.map((n, i) => {
      const g = sv('g', { class: 'pn-n' });
      const nx = xs[i];
      if (n.rest) {
        drawRest(g, n, nx, per);
        root.append(g);
        return g;
      }
      const { y, sh, beam, up, end } = geo[i];
      for (let e = clef.base - 2; e >= n.step; e -= 2) g.append(sv('line', { x1: nx - 10, x2: nx + 10, y1: yOf(e), y2: yOf(e), class: 'pn-staffline pn-ledger' }));
      for (let e = clef.base + 10; e <= n.step; e += 2) g.append(sv('line', { x1: nx - 10, x2: nx + 10, y1: yOf(e), y2: yOf(e), class: 'pn-staffline pn-ledger' }));
      if (sign[i] === -1) g.append(sv('path', { d: `M${nx - 15.5} ${y - 13}v17c4-2 6.5-4.5 6.5-7.5 0-3.5-4.5-3.5-6.5-.5`, class: 'pn-line' }));
      if (sign[i] === 1) g.append(sv('path', { d: `M${nx - 16} ${y - 8}v17M${nx - 11.5} ${y - 9.5}v17M${nx - 18.5} ${y - 1.5}l9.5-3M${nx - 18.5} ${y + 5}l9.5-3`, class: 'pn-line pn-sharp' }));
      if (sign[i] === 'n') g.append(sv('path', { d: `M${nx - 16} ${y - 10}v14.5l6-2M${nx - 10} ${y + 10}v-14.5l-6 2`, class: 'pn-line pn-natural' }));
      g.append(sv('ellipse', {
        cx: nx, cy: y, rx: sh.stem ? 6.4 : 7.2, ry: 4.6, transform: `rotate(-22 ${nx} ${y})`,
        class: sh.open ? 'pn-head pn-head-open' : 'pn-head',
      }));
      const sx = up ? nx + 5.7 : nx - 5.7;
      if (sh.stem) {
        g.append(sv('line', { x1: sx, x2: sx, y1: up ? y - 1.5 : y + 1.5, y2: end, class: 'pn-stem' }));
        if (beam && beam.first) {
          const ox = beam.up ? xs[beam.other] + 5.7 : xs[beam.other] - 5.7;
          g.append(sv('rect', { x: Math.min(sx, ox) - 0.7, y: beam.up ? beam.y - 0.5 : beam.y - 4, width: Math.abs(ox - sx) + 1.4, height: 4.5, class: 'pn-ink' }));
        }
        if (!beam) {
          for (let f = 0; f < sh.flags; f++) {
            const fy = up ? end + 7 * f : end - 7 * f;
            g.append(sv('path', {
              d: up ? `M${sx} ${fy}c1 7 9 8.5 7.5 18.5-1-5.5-4.5-8-7.5-9.5z` : `M${sx} ${fy}c1-7 9-8.5 7.5-18.5-1 5.5-4.5 8-7.5 9.5z`,
              class: 'pn-ink',
            }));
          }
        }
      }
      if (sh.dot) g.append(sv('circle', { cx: nx + 11.5, cy: (n.step - clef.base) % 2 === 0 ? y - 5 : y, r: 1.9, class: 'pn-ink' }));
      if (o.letters) g.append(sv('text', { x: nx, y: letterY, class: 'pn-letter', text: nameOf(n) }));
      const step = low === null ? -1 : n.step - low;
      const finger = o.fing ? o.fing[sounding] || null : step >= 0 && step <= 4 ? String(o.left ? 5 - step : step + 1) : null;
      if (finger) g.append(sv('text', { x: nx, y: fingerY, class: 'pn-finger', text: finger }));
      const verdict = o.marks && VERDICT[o.marks[i]];
      if (verdict) g.append(sv('text', { x: nx, y: Math.min(y - 9, end - 4), class: `pn-verdict is-${o.marks[i]}`, text: verdict }));
      sounding++;
      root.append(g);
      return g;
    });

    const head = sv('line', { class: 'pn-playhead', x1: 0, x2: 0, y1: top + 4, y2: bottom - 4, visibility: 'hidden' });
    root.append(head);

    /* The place of a moment, in beats, among these notes. */
    function xAt(beat) {
      if (!notes.length) return 0;
      if (beat <= notes[0].start) return xs[0] + (beat - notes[0].start) * 34;
      for (let i = 0; i + 1 < notes.length; i++) {
        if (beat < notes[i + 1].start) return xs[i] + (xs[i + 1] - xs[i]) * (beat - notes[i].start) / (notes[i + 1].start - notes[i].start);
      }
      const last = notes[notes.length - 1];
      return xs[xs.length - 1] + Math.min(1, (beat - last.start) / last.beats) * (W - 12 - xs[xs.length - 1]);
    }

    return { root, groups, xs, W, H, top, cursor, head, xAt };
  }

  /* ── The strip: one long line, for playing ────────────────────────────── */

  /* A box of notes whose size changes - a card appears beside it, the phone
     is turned - puts its notes back in sight. */
  const fitWatch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(entries => {
    for (const { target } of entries) if (target.pnFit) target.pnFit();
  });
  function watch(host, fit) {
    host.pnFit = fit;
    if (fitWatch) fitWatch.observe(host);
  }
  /* The boxes of notes inside `host` set at once: what was out of sight when
     it was drawn has its size only now. */
  function refit(host) {
    for (const box of host.querySelectorAll('.pn-staffbox')) if (box.pnFit) box.pnFit(true);
  }

  const STATES = ['is-right', 'is-missed', 'is-now', 'is-shake', 'is-strong', 'is-fair', 'is-weak'];

  /**
   * Draw notes on one line inside `host`; opts as for system, and whole: every
   * note is to be in sight at once, however small. Returns
   * { now, mark, shake, clear, playhead, fit, states, count }.
   */
  function staff(host, notes, opts) {
    const o = opts || {};
    host.textContent = '';
    host.classList.remove('is-sheet');
    host.scrollTop = 0;
    host.onclick = null;
    const { root, groups, xs, W, H, top, cursor, head, xAt } = system(notes, o);
    // The clef stays at the left edge when the notes have moved on.
    const pin = sv('svg', { class: 'pn-staff pn-clefpin', viewBox: `0 ${top} 48 ${H}`, 'aria-hidden': 'true' }, staffLines(0, 48), clefSign(o.clef));
    for (const [e, w] of [[root, W], [pin, 48]]) {
      e.style.aspectRatio = `${w} / ${H}`;
      // The stylesheet sizes the drawing by its own height, so that a note is
      // as large in a tall drawing as in a low one.
      e.style.setProperty('--pn-h', String(H));
    }
    root.classList.toggle('is-whole', !!o.whole);
    host.append(root, pin);
    let lastX = xs.length ? xs[0] : 0;

    /* Keep x in sight: the notes scroll under the window of the box. */
    function follow(fx, smooth) {
      lastX = fx;
      const { width: total, height } = root.getBoundingClientRect();
      const scale = height / H;
      if (!(scale > 0)) return;
      const room = host.clientWidth;
      const tx = total <= room ? (room - total) / 2 : Math.max(room - total, Math.min(0, room * 0.36 - fx * scale));
      root.style.transition = smooth ? 'transform .28s ease' : 'none';
      root.style.transform = `translateX(${Math.round(tx)}px)`;
      pin.classList.toggle('is-on', tx < -8);
    }

    follow(lastX, false);
    watch(host, () => follow(lastX, false));
    return {
      now(i) {
        for (const g of groups) g.classList.remove('is-now');
        if (i === null || i === undefined || !groups[i]) { cursor.setAttribute('visibility', 'hidden'); return; }
        groups[i].classList.add('is-now');
        cursor.setAttribute('visibility', 'visible');
        cursor.setAttribute('transform', `translate(${xs[i]} 0)`);
        follow(xs[i], true);
      },
      mark(i, cls) {
        if (!groups[i]) return;
        groups[i].classList.remove(...STATES);
        if (cls) groups[i].classList.add(cls);
      },
      shake(i) {
        const g = groups[i];
        if (!g) return;
        g.classList.remove('is-shake');
        void g.getBoundingClientRect();
        g.classList.add('is-shake');
      },
      clear() {
        for (const g of groups) g.classList.remove(...STATES);
        cursor.setAttribute('visibility', 'hidden');
        head.setAttribute('visibility', 'hidden');
      },
      playhead(beat) {
        if (beat === null) { head.setAttribute('visibility', 'hidden'); return; }
        const px = xAt(beat);
        head.setAttribute('visibility', 'visible');
        head.setAttribute('transform', `translate(${px.toFixed(1)} 0)`);
        follow(px, false);
      },
      fit: () => follow(lastX, false),
      states: () => groups.map(g => STATES.find(s => g.classList.contains(s)) || ''),
      count: notes.length,
    };
  }

  /* A note of some length by itself, for a button. */
  function lengthIcon(beats) {
    const g = sv('g', { class: 'pn-n' });
    const sh = shape(beats);
    g.append(sv('ellipse', { cx: 12, cy: 70, rx: sh.stem ? 6.4 : 7.2, ry: 4.6, transform: 'rotate(-22 12 70)', class: sh.open ? 'pn-head pn-head-open' : 'pn-head' }));
    if (sh.stem) g.append(sv('line', { x1: 17.7, x2: 17.7, y1: 68.5, y2: 42, class: 'pn-stem' }));
    if (sh.flags) g.append(sv('path', { d: 'M17.7 42c1 7 9 8.5 7.5 18.5-1-5.5-4.5-8-7.5-9.5z', class: 'pn-ink' }));
    if (sh.dot) g.append(sv('circle', { cx: 24, cy: 68, r: 2.1, class: 'pn-ink' }));
    return sv('svg', { viewBox: '0 38 30 40', width: 24, height: 32, 'aria-hidden': 'true' }, g);
  }

  const NO_STAFF = { now() {}, mark() {}, shake() {}, clear() {}, playhead() {}, fit() {}, states: () => [], count: 0 };

  /* ── The sheet: a whole melody, line by line ──────────────────────────── */

  /* The bars of some notes: { from, to }, places in the list. */
  function barsOf(notes) {
    const bars = [];
    notes.forEach((n, i) => {
      const last = bars[bars.length - 1];
      if (last && notes[last.to].bar === n.bar) last.to = i;
      else bars.push({ from: i, to: i });
    });
    return bars;
  }

  /* The notes cut into lines of at most `most` bars, and where a part begins,
     if the line is more than half full by then. The few notes before the first
     bar line stand before the first line's bars; a part that begins with a
     pickup begins its line with the bar after it. */
  function breakLines(notes, most, o) {
    const lines = [];
    const bars = barsOf(notes);
    const pickup = !o.plain && bars.length > 1 && notes.slice(0, bars[0].to + 1).reduce((sum, n) => sum + n.beats, 0) < (o.time || 4);
    let count = 0;
    bars.forEach((b, k) => {
      const line = lines[lines.length - 1];
      const newPart = k > 0 && notes[b.from].part !== notes[bars[k - 1].from].part;
      if (line && count < most && !(newPart && count > most / 2)) line.to = b.to;
      else { lines.push({ from: b.from, to: b.to }); count = 0; }
      if (k > 0 || !pickup) count++;
    });
    return lines;
  }

  /* What a line of a sheet is drawn with: line k of these lines. */
  function lineOpts(notes, lines, k, o) {
    const l = lines[k];
    const total = o.parts ? new Set(notes.map(n => n.part)).size : 0;
    return Object.assign({}, o, {
      noTime: k > 0, open: k < lines.length - 1, parts: total > 1 ? total : 0,
      goesOn: k > 0 && notes[l.from].part === notes[l.from - 1].part,
      marks: o.marks ? o.marks.slice(l.from, l.to + 1) : null, width: 0,
      label: `${o.label || 'Noter'}, rad ${k + 1} av ${lines.length}`,
    });
  }

  /* The space between two staff lines, in pixels: the least that can be read,
     and the most a sheet is set with. Paper is read closer to the eye. */
  const leastGap = (px, o) => (o.paper ? 7 : px < 500 ? 8 : 10);
  const mostGap = o => (o.paper ? 12 : 16);
  /* On paper, the room under each line (piano.css, .pn-print .pn-staff). */
  const between = o => (o.paper ? 12 : 0);

  /**
   * How a sheet is set in a box px pixels wide and tall pixels high (0: as
   * high as the notes need): { gap, lines }, the space between two staff lines
   * and the notes on each line.
   *
   * A line has one, two, four or eight bars, as melodies are built. For each
   * of these the notes are as large as the widest line lets them be, and no
   * larger than keeps every line in sight. The largest is taken; where a longer
   * line is nearly as large, the longer line. A melody too long for its box is
   * set with the most bars to a line that can be read, and scrolls.
   */
  function layout(notes, px, tall, o) {
    const least = leastGap(px, o);
    if (o.plain) {
      const gap = Math.max(least, Math.min(14, px * 10 / natural(notes.slice(0, 6), o)));
      const each = rooms(notes, o)[0];
      return { gap, lines: breakLines(notes, Math.max(1, Math.floor((px * 10 / gap - leadOf(o) - 14) / each)), o) };
    }
    const plans = [8, 4, 2, 1].map(bars => {
      const lines = breakLines(notes, bars, o);
      const each = lines.map((l, k) => ({ part: notes.slice(l.from, l.to + 1), opt: lineOpts(notes, lines, k, o) }));
      const gap = Math.min(mostGap(o), px * 10 / Math.max(...each.map(l => natural(l.part, l.opt))));
      const high = tall > 0 ? each.reduce((sum, l) => sum + measure(l.part, l.opt).H, 0) : 0;
      return { gap, lines, fits: high ? Math.min(gap, 10 * (tall - between(o) * lines.length) / high) : 0 };
    });
    const top = Math.max(...plans.map(p => p.fits));
    if (top >= 0.9 * least) {
      const p = plans.find(q => q.fits >= Math.max(0.87 * top, Math.min(least, top)));
      return { gap: p.fits, lines: p.lines };
    }
    const p = plans.find(q => q.gap >= 0.95 * least) || plans[plans.length - 1];
    return { gap: Math.min(14, p.gap), lines: p.lines };
  }

  /**
   * A melody on as many lines as `host` is wide for. opts as for system, and
   * paper ([width, height] in pixels to set it for, whatever the box: for
   * printing), onPick(i) (a note, or the place nearest one, is pressed). It is set as
   * large as the box takes, and again when the box changes its size: what was
   * in sight is so then too.
   *
   * Returns { now, mark, dim, clear, fit, top, stay, states, lines, count }:
   * dim(set) leaves only those notes in full strength (null: all); top() is where the
   * sheet has been scrolled to (null: it has not), and stay(place) goes there
   * on another sheet of the same song.
   */
  function sheet(host, notes, opts) {
    const o = Object.assign({ tight: true }, opts);
    const cls = notes.map(() => '');
    let lines = [];
    let only = null;
    let nowAt = null;
    let size = '';
    let aim = null;          // the note last brought into sight, until somebody scrolls by hand
    let asked = 0;           // and when
    let stood = null;        // the place stay() was asked for, and how far down the sheet went
    host.classList.add('is-sheet');
    host.onwheel = host.ontouchmove = host.onpointerdown = host.onkeydown = () => { aim = null; };

    const lineOf = i => lines.find(l => i >= l.from && i <= l.to) || null;

    function dress() {
      for (const l of lines) {
        l.view.groups.forEach((g, k) => {
          const i = l.from + k;
          g.classList.toggle('is-dim', !!only && !only.has(i));
          for (const s of STATES) g.classList.toggle(s, cls[i] === s || (s === 'is-now' && nowAt === i));
        });
        const here = nowAt !== null && nowAt >= l.from && nowAt <= l.to;
        l.view.cursor.setAttribute('visibility', here ? 'visible' : 'hidden');
        if (here) l.view.cursor.setAttribute('transform', `translate(${l.view.xs[nowAt - l.from]} 0)`);
      }
    }

    const room = () => (o.paper ? o.paper[0] : host.clientWidth - 16);
    // The box's own size: a scrollbar coming or going does not change it.
    const boxSize = () => `${host.offsetWidth}/${host.offsetHeight}`;

    function draw() {
      if (!o.paper && (host.offsetWidth < 60 || boxSize() === size)) return;
      const keep = aim !== null ? aim : atTop();
      host.textContent = '';
      const full = room();
      // Empty, a box that is as tall as its notes has nothing but its padding.
      const tall = o.paper ? o.paper[1] : host.clientHeight - 14;
      const plan = layout(notes, full, tall > 40 ? tall : 0, o);
      lines = plan.lines;
      set(full, plan.gap);
      // Beside the scrollbar, where that takes room.
      if (room() < full) set(room(), plan.gap * room() / full);
      size = boxSize();
      if (keep !== null) bring(keep, 'auto');
    }

    /* The first note of the line at the top of the box, where it has been
       scrolled to. */
    function atTop() {
      if (!host.scrollTop) return null;
      const top = host.getBoundingClientRect().top;
      const l = lines.find(x => x.view.root.getBoundingClientRect().bottom > top + 12);
      return l ? l.from : null;
    }

    /* Where it has been scrolled to: how far the line at the top of the box
       has gone out of it, or the end. What stay() was asked for is still the
       place while nothing has moved since: a sheet with lower lines may not
       have gone as far, and the next one is to. */
    function top() {
      if (stood && stood.at === host.scrollTop) return stood.place;
      const i = atTop();
      if (i === null) return null;
      if (host.scrollTop >= host.scrollHeight - host.clientHeight - 1) return { end: true };
      const b = lineOf(i).view.root.getBoundingClientRect();
      return { i, off: (b.top - host.getBoundingClientRect().top) / b.height };
    }
    function stay(place) {
      aim = null;
      let to = 0;
      if (place && place.end) to = host.scrollHeight;
      else if (place) {
        const b = lineOf(place.i).view.root.getBoundingClientRect();
        to = host.scrollTop + b.top - host.getBoundingClientRect().top - place.off * b.height;
      }
      host.scrollTo({ top: to, behavior: 'auto' });
      stood = { place, at: host.scrollTop };
    }

    /* The lines drawn, with this space between two staff lines. */
    function set(room, gap) {
      const scale = gap / 10;
      const units = room / scale;
      host.textContent = '';
      lines.forEach((l, k) => {
        const mine = notes.slice(l.from, l.to + 1);
        const opt = lineOpts(notes, lines, k, o);
        const own = natural(mine, opt);
        // A line that is nearly full is stretched to the margin, a short one
        // only a little: the last line of a book is short too.
        opt.width = own > units * 0.62 ? units : Math.min(units, own * 1.25);
        l.view = system(mine, opt);
        const { root, W, H } = l.view;
        root.style.width = o.paper ? `${(100 * W / units).toFixed(3)}%` : `${(W * scale).toFixed(1)}px`;
        root.style.aspectRatio = `${W} / ${H}`;
        host.append(root);
      });
      dress();
    }

    /* The line a note is on, brought into sight. */
    function bring(i, behavior) {
      const l = lineOf(i);
      if (!l || host.scrollHeight <= host.clientHeight) return;
      const box = host.getBoundingClientRect();
      const b = l.view.root.getBoundingClientRect();
      if (b.top < box.top || b.bottom > box.bottom) host.scrollTo({ top: host.scrollTop + b.top - box.top - 6, behavior });
    }
    function see(i) {
      const now = performance.now();
      // On the way there already? Begun again at every note of a line that is
      // played, the way there would be long on a slow device.
      const going = aim !== null && now - asked < 1000 && lineOf(aim) === lineOf(i);
      aim = i;
      stood = null;
      if (going) return;
      asked = now;
      bring(i, 'smooth');
    }

    if (o.onPick) {
      host.onclick = e => {
        const l = lines.find(x => { const b = x.view.root.getBoundingClientRect(); return e.clientY >= b.top && e.clientY <= b.bottom; });
        if (!l) return;
        const b = l.view.root.getBoundingClientRect();
        const at = (e.clientX - b.left) / b.width * l.view.W;
        let best = 0;
        l.view.xs.forEach((x, k) => { if (Math.abs(x - at) < Math.abs(l.view.xs[best] - at)) best = k; });
        o.onPick(l.from + best);
      };
    } else host.onclick = null;

    draw();
    // A frame later, unless asked for at once: drawing may change the size of
    // the box that is watched.
    const again = now => (now ? draw() : requestAnimationFrame(() => { if (host.pnFit === again) draw(); }));
    if (!o.paper) watch(host, again);
    return {
      now(i) {
        nowAt = i === undefined || !notes[i] ? null : i;
        dress();
        if (nowAt !== null) see(nowAt);
      },
      mark(i, c) { if (i in cls) { cls[i] = c || ''; dress(); } },
      dim(set) { only = set; dress(); },
      shake() {},
      clear() { cls.fill(''); nowAt = null; dress(); },
      playhead() {},
      fit: draw,
      see,
      top,
      stay,
      states: () => cls.slice(),
      lines: () => lines.map(l => [l.from, l.to]),
      count: notes.length,
    };
  }

  /* ── The keyboard ─────────────────────────────────────────────────────── */

  const isBlack = midi => [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);

  /* The keys to draw for some notes: from middle C, a whole octave at least;
     for the left hand the octave under it. */
  function rangeFor(midis, left) {
    const list = midis.filter(m => m !== null && m !== undefined);
    const min = list.length ? Math.min(...list) : left ? 48 : 60;
    const max = list.length ? Math.max(...list) : left ? 60 : 72;
    if (max <= 60 && (left || min < 55)) return [min >= 48 ? 48 : 45, 60];
    const lo = min >= 60 ? 60 : min >= 55 ? 55 : 48;
    const hi = max <= 72 ? 72 : max <= 77 ? 77 : max <= 84 ? 84 : 89;
    return [lo, hi];
  }

  /* What a key says on itself: short, so that it fits a black key. */
  function keyLabel(midi, spelled) {
    const n = spelled || S.fromMidi(midi);
    if (n.acc === 0) return nameOf(n);
    if (n.letter === 'B' && n.acc < 0 && style() !== 'b') return 'B';
    return n.letter + (n.acc > 0 ? '♯' : '♭');
  }

  /**
   * Draw the keys from lo to hi inside `host`. opts.named: the names show;
   * opts.spell: notes whose spelling names their keys (F sharp, not G flat).
   */
  function keys(host, lo, hi, opts) {
    const o = opts || {};
    host.textContent = '';
    const spell = new Map((o.spell || []).filter(n => !n.rest).map(n => [n.midi, n]));
    const whites = [];
    for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites.push(m);
    const box = h('div', { class: 'pn-keys' + (o.named ? ' is-named' : ''), style: `--n: ${whites.length}`, role: 'group', 'aria-label': 'Tangenter' });
    const byMidi = new Map();
    function make(m, black) {
      const b = h('button', {
        type: 'button', class: `pn-key ${black ? 'pn-black' : 'pn-white'}`, 'data-midi': m, tabindex: '-1',
        'aria-label': sayName(spell.get(m) || S.fromMidi(m)),
      }, h('span', { class: 'pn-keyfinger' }), h('span', { class: 'pn-keyname', text: keyLabel(m, spell.get(m)) }));
      if (m === 60) b.classList.add('pn-middle');
      byMidi.set(m, b);
      return b;
    }
    for (const m of whites) box.append(make(m, false));
    for (let m = lo + 1; m < hi; m++) {
      if (!isBlack(m)) continue;
      const b = make(m, true);
      b.style.left = `calc(5px + (100% - 10px) * ${whites.indexOf(m - 1) + 1} / var(--n))`;
      box.append(b);
    }
    host.append(box);
    return {
      lo, hi,
      has: m => byMidi.has(m),
      named(show) { box.classList.toggle('is-named', !!show); },
      hint(midi) {
        for (const b of byMidi.values()) b.classList.remove('is-hint');
        if (midi !== null && midi !== undefined && byMidi.has(midi)) byMidi.get(midi).classList.add('is-hint');
      },
      show(midis) {
        for (const b of byMidi.values()) b.classList.remove('is-show');
        for (const m of midis || []) if (byMidi.has(m)) byMidi.get(m).classList.add('is-show');
      },
      /* Finger numbers on the five keys from the hand's lowest one. */
      fingers(lowMidi, left) {
        for (const b of byMidi.values()) b.querySelector('.pn-keyfinger').textContent = '';
        if (!lowMidi) return;
        const base = S.fromMidi(lowMidi).step;
        for (const [m, b] of byMidi) {
          const n = spell.get(m) || S.fromMidi(m);
          const d = n.step - base;
          if (d >= 0 && d <= 4 && (n.acc === 0 || spell.has(m))) b.querySelector('.pn-keyfinger').textContent = String(left ? 5 - d : d + 1);
        }
      },
      light(midi, c) {
        const b = byMidi.get(midi);
        if (!b) return;
        b.classList.remove('is-down', 'is-right', 'is-wrong');
        void b.getBoundingClientRect();
        b.classList.add(c);
        setTimeout(() => b.classList.remove(c), 420);
      },
      classes: m => (byMidi.has(m) ? [...byMidi.get(m).classList] : []),
    };
  }

  return { use, h, sv, ICON, starRow, lengthIcon, staff, sheet, refit, keys, rangeFor, keyLabel, isBlack, signs, measure, breakLines, lineOpts, layout, NO_STAFF };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = PN_DRAW;
