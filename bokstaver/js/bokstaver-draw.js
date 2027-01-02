/* ==========================================================================
   BOKSTÄVER: DRAWING LETTERS, LINES AND INK

   Everything that puts a letter on the screen or on paper, for a canvas and
   as SVG. A frame { base, unit, left } says where: the line it stands on,
   how large a hundredth of a small letter is, and where the letter's room
   begins, all in px.

   The colours are the page's own (css/bokstaver.css, --bk-…), read again when
   the theme changes. A line of ink is a tenth of a small letter thick, as a
   soft pencil is on lined paper, whatever the size.
   ========================================================================== */
(function (root) {
  'use strict';

  const GL = root.BK_GLYPHS, S = root.BK_STORE;
  const TAU = Math.PI * 2;

  // ── Colours ──────────────────────────────────────────────────────────────

  let colours = null;
  const NAMES = ['paper', 'rule', 'mid', 'track', 'trackdone', 'model', 'guide', 'start', 'way', 'other', 'soft', 'text', 'muted', 'good'];
  function palette() {
    if (!colours) {
      const css = getComputedStyle(document.documentElement);
      colours = {};
      for (const n of NAMES) colours[n] = css.getPropertyValue('--bk-' + n).trim() || '#888';
      colours.dark = document.documentElement.getAttribute('data-theme') === 'dark';
    }
    return colours;
  }
  const newColours = () => { colours = null; };

  /** The colours of an ink by its name, for the theme that is on. */
  function inkOf(id) {
    const i = S.INKS.find(k => k.id === id) || S.INKS[0];
    return palette().dark ? i.dark : i.day;
  }
  const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  /** An ink of several colours at a place along the line, `at` in units. */
  function shade(list, at) {
    if (list.length === 1) return list[0];
    const round = list.length * 130, k = ((at % round) + round) % round / 130, i = Math.floor(k), f = k - i, a = hex(list[i]), b = hex(list[(i + 1) % list.length]);
    return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * f)).join(' ')})`;
  }

  // ── Lines to write on ────────────────────────────────────────────────────

  /*
    The four lines of a writing book from x0 to x1: the one the letters stand
    on is the strongest, the middle one is dashed, and the ones for tall
    letters and for tails are faint.
  */
  function lines(ctx, f, x0, x1, opt = {}) {
    const c = palette(), y = u => Math.round(f.base + u * f.unit) + 0.5;
    ctx.save();
    ctx.lineCap = 'butt';
    const row = (u, colour, w, dash) => { ctx.strokeStyle = colour; ctx.lineWidth = w; ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(x0, y(u)); ctx.lineTo(x1, y(u)); ctx.stroke(); };
    if (opt.outer !== false) { row(-GL.CAP, c.mid, 1); row(GL.DEEP, c.mid, 1); }
    if (opt.middle !== false) row(-GL.X, c.mid, 1.25, [6, 6]);
    row(0, c.rule, 1.75);
    ctx.restore();
  }

  // ── Letters ──────────────────────────────────────────────────────────────

  const X = (f, q) => (f.left || 0) + q.x * f.unit, Y = (f, q) => f.base + q.y * f.unit;

  function trail(ctx, f, pts, from = 0, to = pts.length - 1) {
    ctx.beginPath();
    ctx.moveTo(X(f, pts[from]), Y(f, pts[from]));
    if (to === from) ctx.lineTo(X(f, pts[from]) + 0.01, Y(f, pts[from]));
    for (let i = from + 1; i <= to; i++) ctx.lineTo(X(f, pts[i]), Y(f, pts[i]));
    ctx.stroke();
  }

  /** The letter as it should look: { colour, width (in units), only: a stroke, or none }. */
  function letter(ctx, g, f, opt = {}) {
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = opt.colour || palette().model;
    g.strokes.forEach((s, k) => {
      if (opt.only !== undefined && opt.only !== k) return;
      ctx.lineWidth = Math.max(1.5, (opt.width || 9) * (s.tap ? 1.35 : 1) * f.unit);
      trail(ctx, f, s.points);
    });
    ctx.restore();
  }

  /*
    The guide on a wide track: a thin line in two lanes with arrowheads, so
    that the way down a stem and the way up again are seen beside each other.
    `strokes` limits it to some of them; `from` is where the pen has come.
  */
  function guide(ctx, g, f, opt = {}) {
    const c = palette();
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    g.strokes.forEach((s, k) => {
      if (s.dot || (opt.strokes && !opt.strokes.includes(k))) return;
      ctx.strokeStyle = ctx.fillStyle = opt.colour || c.guide;
      ctx.globalAlpha = opt.alpha || 1;
      ctx.lineWidth = Math.max(1.2, 1.7 * f.unit);
      trail(ctx, f, s.guide);
      for (const q of s.heads) head(ctx, f, q, Math.max(5, 7.5 * f.unit));
    });
    ctx.restore();
  }
  function head(ctx, f, q, w) {
    const { ux, uy } = q, x = X(f, q), y = Y(f, q);
    ctx.beginPath();
    ctx.moveTo(x + ux * w * 0.55, y + uy * w * 0.55);
    ctx.lineTo(x - ux * w * 0.55 - uy * w * 0.55, y - uy * w * 0.55 + ux * w * 0.55);
    ctx.lineTo(x - ux * w * 0.55 + uy * w * 0.55, y - uy * w * 0.55 - ux * w * 0.55);
    ctx.closePath(); ctx.fill();
  }

  /** The track to trace: as wide as a finger, with what has been traced filled in. */
  function track(ctx, lanes, f, opt = {}) {
    const c = palette();
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    const wide = (opt.width || 34) * f.unit, broad = s => (s.tap ? wide * 0.9 : s.dot ? wide * 0.5 : wide);
    lanes.forEach(s => { ctx.strokeStyle = c.track; ctx.lineWidth = broad(s); trail(ctx, f, s.pts); });
    if (opt.done) {
      ctx.strokeStyle = c.trackdone;
      lanes.forEach((s, k) => { const upto = k < opt.done.stroke || opt.done.done ? s.pts.length - 1 : k === opt.done.stroke ? opt.done.i : -1; if (upto > 0 || (upto === 0 && s.tap && (k < opt.done.stroke || opt.done.done))) { ctx.lineWidth = broad(s); trail(ctx, f, s.pts, 0, upto); } });
    }
    ctx.restore();
  }

  /*
    The dots where strokes begin, numbered when there are several. Where two
    begin at the same place the later number stands a little way along its own
    stroke. `now` is the one to begin with, `grow` makes it breathe (0 to 1).
  */
  function starts(ctx, g, f, opt = {}) {
    const c = palette(), n = g.strokes.length, r = Math.max(5, (opt.size || 10) * f.unit), put = [];
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    g.strokes.forEach((s, k) => {
      let q = s.points[0];
      // Never on top of a number that is there already.
      for (let i = 0; i < s.points.length && put.some(p => Math.hypot(p.x - q.x, p.y - q.y) < 2.1 * r / f.unit); i += 2) q = s.points[i];
      put.push(q);
      if (opt.only !== undefined && opt.only !== k) return;
      const now = opt.now === k, x = X(f, q), y = Y(f, q);
      if (now && opt.grow) { ctx.globalAlpha = 0.28 * (1 - opt.grow); ctx.fillStyle = c.start; ctx.beginPath(); ctx.arc(x, y, r * (1 + opt.grow * 1.3), 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
      ctx.fillStyle = opt.now === undefined || now ? c.start : c.guide;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      if (n > 1 && opt.numbers !== false && r > 6.5) { ctx.fillStyle = c.paper; ctx.font = `700 ${Math.round(r * 1.35)}px ${fonts()}`; ctx.fillText(String(k + 1), x, y + r * 0.06); }
    });
    ctx.restore();
  }
  let family = '';
  const fonts = () => family || (family = getComputedStyle(document.documentElement).getPropertyValue('--font-sans') || 'sans-serif');

  // ── Ink ──────────────────────────────────────────────────────────────────

  /** How thick the line is at a point, in px: a pen that is pressed harder writes thicker. */
  const thick = (q, f, w) => Math.max(1.4, w * f.unit * (q.p === undefined ? 1 : 0.62 + 0.76 * q.p));

  /*
    A stroke of ink through its points, softened by curves between their
    middles. `from` draws only what has come since that point, for a pen that
    is still moving; `upto` stops there, for one that is shown again.
  */
  function ink(ctx, run, f, colour, opt = {}) {
    const n = opt.upto === undefined ? run.length : Math.min(run.length, opt.upto), w = opt.width || 9;
    if (!n) return;
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    if (opt.alpha !== undefined) ctx.globalAlpha = opt.alpha;
    const paint = at => (typeof colour === 'string' ? colour : shade(colour, at));
    if (n === 1 || (n === 2 && Math.hypot(run[1].x - run[0].x, run[1].y - run[0].y) < 1)) {
      ctx.fillStyle = paint(opt.at || 0);
      ctx.beginPath(); ctx.arc(X(f, run[0]), Y(f, run[0]), thick(run[0], f, w) * 0.62, 0, TAU); ctx.fill();
      ctx.restore();
      return;
    }
    let long = opt.at || 0, first = Math.max(1, opt.from || 1);
    const many = typeof colour !== 'string' && colour.length > 1;
    if (many) for (let i = 1; i < first; i++) long += Math.hypot(run[i].x - run[i - 1].x, run[i].y - run[i - 1].y);
    for (let i = first; i < n; i++) {
      const a = run[Math.max(0, i - 2)], b = run[i - 1], c = run[i];
      ctx.strokeStyle = paint(long); ctx.lineWidth = (thick(b, f, w) + thick(c, f, w)) / 2;
      ctx.beginPath();
      if (i === 1) ctx.moveTo(X(f, b), Y(f, b)); else ctx.moveTo((X(f, a) + X(f, b)) / 2, (Y(f, a) + Y(f, b)) / 2);
      ctx.quadraticCurveTo(X(f, b), Y(f, b), (X(f, b) + X(f, c)) / 2, (Y(f, b) + Y(f, c)) / 2);
      if (i === n - 1) ctx.lineTo(X(f, c), Y(f, c));
      ctx.stroke();
      if (many) long += Math.hypot(c.x - b.x, c.y - b.y);
    }
    ctx.restore();
  }

  /** The pen that shows how it is done, its point at q; for a left hand it leans the other way. */
  function pen(ctx, q, f, opt = {}) {
    const x = X(f, q), y = Y(f, q), k = opt.size || 1, dir = opt.left ? -1 : 1, c = palette();
    ctx.save();
    ctx.translate(x, y); ctx.rotate(dir * 0.62); ctx.scale(k, k);
    if (!q.down) ctx.globalAlpha = 0.72;
    ctx.fillStyle = c.dark ? '#d9c8a8' : '#e8d3ae';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-7, -17); ctx.lineTo(7, -17); ctx.closePath(); ctx.fill();
    ctx.fillStyle = c.dark ? '#e6ebf1' : '#2f3640';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-2.6, -6.4); ctx.lineTo(2.6, -6.4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = c.start; ctx.fillRect(-7, -78, 14, 61);
    ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(-3, -78, 4, 61);
    ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.fillRect(3.4, -78, 3.6, 61);
    ctx.fillStyle = c.dark ? '#9aa7b5' : '#c3ccd6'; ctx.fillRect(-7, -84, 14, 6);
    ctx.restore();
  }

  // ── As SVG, for tiles and for paper ──────────────────────────────────────

  const r1 = v => Math.round(v * 10) / 10;
  const dOf = pts => (pts.length === 1 ? `M${r1(pts[0].x)} ${r1(pts[0].y)}h.01` : 'M' + S.thin(pts, 0.18).map(q => `${r1(q.x)} ${r1(q.y)}`).join('L'));
  /*
    The middle of what is drawn, and a box of the letters' full height around
    it. Somebody's own letter may be larger than that: it is then shown from
    further away, in a picture of the same shape.
  */
  function view(box, opt = {}) {
    const top = opt.top === undefined ? -GL.CAP - 14 : opt.top, low = opt.low === undefined ? GL.DEEP + 12 : opt.low, up = Math.min(top, box.y0 - 8), down = Math.max(low, box.y1 + 8);
    const w = Math.max((opt.wide || 0) * (down - up) / (low - top), box.w + 24), mid = (box.x0 + box.x1) / 2;
    return `${r1(mid - w / 2)} ${r1(up)} ${r1(w)} ${r1(down - up)}`;
  }
  function letterSvg(g, opt = {}) {
    return `<svg viewBox="${view(g.box, opt)}" class="bk-letter${opt.cls ? ' ' + opt.cls : ''}" aria-hidden="true" focusable="false">` +
      g.strokes.map(s => `<path d="${dOf(s.points)}"${s.tap ? ' class="dot"' : ''}/>`).join('') + '</svg>';
  }
  /** Ink that was kept (store's rows), drawn the same way. */
  function inkSvg(rows, opt = {}) {
    const runs = S.unpack(rows), box = GL.boxOf(runs);
    return `<svg viewBox="${view(box, opt)}" class="bk-letter own${opt.cls ? ' ' + opt.cls : ''}" aria-hidden="true" focusable="false">` + runs.map(r => `<path d="${soft(r)}"/>`).join('') + '</svg>';
  }
  /** A kept stroke as a smooth path. */
  function soft(run) {
    if (run.length < 3) return `M${run.map(q => `${q.x} ${q.y}`).join('L')}${run.length === 1 ? 'h.01' : ''}`;
    let d = `M${run[0].x} ${run[0].y}`;
    for (let i = 1; i < run.length - 1; i++) d += `Q${run[i].x} ${run[i].y} ${r1((run[i].x + run[i + 1].x) / 2)} ${r1((run[i].y + run[i + 1].y) / 2)}`;
    return d + `L${run[run.length - 1].x} ${run[run.length - 1].y}`;
  }

  const edges = page => { const boxes = page.map(r => GL.boxOf(S.unpack(r))); return { x0: Math.min(...boxes.map(b => b.x0)) - 14, x1: Math.max(...boxes.map(b => b.x1)) + 14 }; };
  /** How wide the rows are that somebody has written: two pages drawn as wide as the wider of them have letters of the same size. */
  const pageWide = page => { const e = edges(page); return e.x1 - e.x0; };
  /** Rows that somebody has written (store's page), on their lines and all as large as each other; `wide` when that is to be more than they need. */
  function pageSvg(page, opt = {}) {
    const rows = page.map(S.unpack), { x0, x1: to } = edges(page), x1 = Math.max(to, x0 + (opt.wide || 0)), step = GL.CAP + GL.DEEP + 26;
    return `<svg viewBox="${r1(x0)} ${-GL.CAP - 20} ${r1(x1 - x0)} ${rows.length * step + 4}" class="bk-letter own bk-pagepic${opt.cls ? ' ' + opt.cls : ''}" aria-hidden="true" focusable="false">` +
      rows.map((r, k) => `<g transform="translate(0 ${k * step})"><path class="line" d="M${r1(x0)} 0H${r1(x1)}"/>${r.map(q => `<path d="${soft(q)}"/>`).join('')}</g>`).join('') + '</svg>';
  }

  // ── Text ─────────────────────────────────────────────────────────────────

  const GAP = 24, SPACE = 58, UNDER = 12;

  /*
    GAP is between what reaches furthest of two letters, and mostly that is
    right. But the hook of an f and the arm of an r reach out over nothing, and
    the letter after them would stand adrift, as if a word began there. So a
    small letter comes closer while the white between the two, over its height,
    is more than EVEN in the mean, and until some ink of theirs is GAP apart.
    An r and an n do not become an m by that, and the dots of an ö do not run
    into the hook of an f. Capitals and figures stand as they are.
  */
  const EVEN = 50, OPEN = 90, ROW = 5, TOP = -GL.CAP - 60, ROWS = Math.round((GL.DEEP + 40 - TOP) / ROW) + 1, rowOf = y => Math.max(0, Math.min(ROWS - 1, Math.round((y - TOP) / ROW)));
  const SIDES = new WeakMap(), APART = new WeakMap();
  /** How far to the left and to the right a letter reaches, row by row from above. */
  function sides(key, lists) {
    let s = SIDES.get(key);
    if (s) return s;
    SIDES.set(key, s = { left: new Float64Array(ROWS).fill(Infinity), right: new Float64Array(ROWS).fill(-Infinity) });
    for (const run of lists) run.forEach((p, i) => {
      const q = run[i + 1] || p, top = Math.min(p.y, q.y), low = Math.max(p.y, q.y);
      for (let k = rowOf(top); k <= rowOf(low); k++) {
        const y = Math.max(top, Math.min(low, TOP + k * ROW));
        for (const x of low - top < 1e-9 ? [p.x, q.x] : [p.x + (q.x - p.x) * (y - p.y) / (q.y - p.y)]) { if (x < s.left[k]) s.left[k] = x; if (x > s.right[k]) s.right[k] = x; }
      }
    });
    return s;
  }
  /** How far after one letter the next one stands: each is { key, lists, on, st, set }. */
  function apart(a, b) {
    const own = APART.get(a.key) || APART.set(a.key, new WeakMap()).get(a.key);
    let x = own.get(b.key);
    if (x !== undefined) return x;
    x = a.on.x1 + GAP - b.on.x0;
    // Two tails beside each other, as in gj, need their room as well.
    if (a.st[2] && b.st[2]) x = Math.max(x, a.st[2].x1 + UNDER - b.st[2].x0);
    if (b.set === 'small' && a.set !== 'sign') {
      const { right } = sides(a.key, a.lists), { left } = sides(b.key, b.lists), near = Math.floor(GAP / ROW), from = rowOf(-GL.X), to = rowOf(0);
      let least = -Infinity;
      for (let i = 0; i < ROWS; i++) for (let k = Math.max(0, i - near); k <= Math.min(ROWS - 1, i + near); k++) least = Math.max(least, right[i] - left[k] + Math.sqrt(GAP * GAP - ((i - k) * ROW) ** 2));
      const white = () => { let sum = 0; for (let k = from; k <= to; k++) sum += Math.min(OPEN, x + left[k] - right[k]); return sum / (to - from + 1); };
      while (x - 1 >= least && white() > EVEN) x--;
    }
    own.set(b.key, x);
    return x;
  }

  /*
    A text set in letters on a line: { items: [{ char, x, g | runs }], width },
    in units, where x is what the letter is moved by. `own` gives the ink
    somebody has written a letter with, if there is any; the model stands in
    for the rest.
  */
  function set(text, opt = {}) {
    const items = [];
    let wide = 0, room = 0, was = null;
    for (const c of text.normalize('NFC')) {
      if (c === ' ') { room += SPACE; continue; }
      const ch = GL.plain(c), runs = opt.own ? opt.own(ch) : null, g = runs ? null : GL.glyph(ch, opt.style) || GL.sign(ch, opt.style);
      if (!runs && !g) { room += 40; continue; }
      const box = runs ? GL.boxOf(runs) : g.body, st = runs ? GL.storeys(runs) : g.storeys, now = { key: runs || g, lists: runs || g.strokes.map(s => s.points), on: GL.standing(st), st, set: GL.setOf(ch) };
      const x = was ? items[items.length - 1].x + apart(was, now) + room : room - box.x0;
      items.push({ char: ch, x, runs, g, box });
      was = now; room = 0;
      wide = Math.max(wide, x + box.x1);
    }
    return { items, width: wide + room };
  }
  /** The text parted into rows no wider than `most` units, between words. */
  function wrap(text, most, opt) {
    const rows = [];
    let row = '';
    for (const w of text.split(/\s+/).filter(Boolean)) {
      const next = row ? row + ' ' + w : w;
      if (row && set(next, opt).width > most) { rows.push(row); row = w; } else row = next;
    }
    if (row) rows.push(row);
    return rows;
  }
  /** Text drawn on a canvas: f.left is where the first letter begins. */
  function text(ctx, t, f, opt = {}) {
    const s = typeof t === 'string' ? set(t, opt) : t;
    for (const i of s.items) {
      const at = { ...f, left: (f.left || 0) + i.x * f.unit };
      if (i.g) letter(ctx, i.g, at, opt); else for (const r of i.runs) ink(ctx, r, at, opt.ink || opt.colour || palette().text, { width: opt.width });
    }
    return s;
  }
  /** Text as SVG, a single row. */
  function textSvg(t, opt = {}) {
    const s = typeof t === 'string' ? set(t, opt) : t, top = opt.top === undefined ? -GL.CAP - 32 : opt.top, low = opt.low === undefined ? GL.DEEP + 10 : opt.low;
    return `<svg viewBox="-8 ${top} ${r1(s.width + 16)} ${low - top}" class="bk-letter${opt.cls ? ' ' + opt.cls : ''}" aria-hidden="true" focusable="false">` +
      s.items.map(i => `<g transform="translate(${r1(i.x)} 0)">${(i.g ? i.g.strokes.map(q => `<path d="${dOf(q.points)}"${q.tap ? ' class="dot"' : ''}/>`) : i.runs.map(r => `<path d="${soft(r)}"/>`)).join('')}</g>`).join('') + '</svg>';
  }

  // ── Written once more ────────────────────────────────────────────────────

  /*
    Ink shown again the way it was written: { length, at(t) } where at(t) is
    { stroke, upto, q, down, done }. It goes at the pace it was written at, a
    little quicker or slower if need be so that it takes between `least` and
    `most` seconds, and never dwells where the writer stopped to think.
  */
  function replay(strokes, opt = {}) {
    const keys = [];
    let t = 0, was = null;
    strokes.forEach((run, k) => {
      run.forEach((q, i) => {
        const o = i ? run[i - 1] : was, far = o ? Math.hypot(q.x - o.x, q.y - o.y) : 0;
        let dt = o && Number.isFinite(q.t) && Number.isFinite(o.t) ? (q.t - o.t) / 1000 : far / 300;
        // A pen that stands still, and one that is moved through the air.
        dt = i ? Math.max(0, Math.min(dt, 0.12)) : k ? Math.max(0.12, Math.min(dt, 0.32)) : 0;
        t += dt;
        keys.push({ t, k, i });
        was = q;
      });
      if (run.length === 1) { t += 0.12; keys.push({ t, k, i: 0 }); }
    });
    const real = t || 1, want = Math.max(opt.least || 0.5, Math.min(opt.most || 2.6, real)), scale = want / real;
    const at = now => {
      if (now >= want || !keys.length) { const k = strokes.length - 1, r = strokes[k] || []; return { stroke: k, upto: r.length, q: r[r.length - 1], down: false, done: true }; }
      const goal = now / scale;
      let lo = 0, hi = keys.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (keys[m].t <= goal) lo = m; else hi = m; }
      const a = keys[lo], b = keys[hi], f = b.t > a.t ? Math.max(0, Math.min(1, (goal - a.t) / (b.t - a.t))) : 0, p = strokes[a.k][a.i], q = strokes[b.k][b.i];
      return { stroke: a.k, upto: a.i + 1, q: { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f - (a.k === b.k ? 0 : Math.sin(f * Math.PI) * 14) }, down: a.k === b.k, done: false };
    };
    return { length: want, at };
  }

  root.BK_DRAW = { palette, newColours, inkOf, shade, lines, letter, guide, track, starts, ink, pen, thick, letterSvg, inkSvg, pageSvg, pageWide, soft, dOf, view, set, wrap, text, textSvg, replay };
})(window);
