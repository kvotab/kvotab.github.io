#!/usr/bin/env node
/*
  Draws the pictures of the Help into rtm.html.

  Every <figure class="rtm-fig" data-fig="NAME"> of the page's Help gets what NAME draws here: one drawing or a few beside
  each other, inline SVG, and the caption, which stands in the page and is left as it is. A curve is worked out by the page's
  own engine from the model text that stands in the Help above it, so a picture shows what a reader who runs that text gets.
  The colours are the page's, by class (rtm.css, .rtm-fig), and follow its theme.

      node rtm/scripts/gen-help-figures.js            writes them
      node rtm/scripts/gen-help-figures.js --check    says which are not as they would be written

  rtm/tests/test-help.js asks the same as --check does.

  Each drawing is 320 units wide and is shown about as large, on a phone too: so a letter of 12 is 12 pixels everywhere.
*/
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const at = (...p) => path.join(ROOT, ...p);
const PAGE = at('rtm.html');

/* ----------------------------------------------------------------------
   The engine, and the texts of the Help
   ---------------------------------------------------------------------- */
require(at('resources', 'js', 'ode-core.js'));
global.FacsimileModel = require(at('facsimile', 'js', 'facsimile-model.js'));
const ODE = require(at('resources', 'js', 'facsimile-solver.js'));
const RtmModel = require(at('rtm', 'js', 'rtm-model.js'));

const read = (s) => s.replace(/<[^>]+>/g, '').replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (all, e) => (e[0] === '#'
  ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
  : { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ' }[e.toLowerCase()] || all));

/** A model text run to its end: what each species is, in a cell, at any time; and what the model can be read as besides. */
function run(text, tend) {
  const m = RtmModel.compile(text);
  const end = tend || m.settings.TEND;
  const r = ODE.runModel(m, { solver: 'ndf', rtol: 1e-7, atol: 1e-20, nonNegative: true, stagnationTol: 0.5, tend: end, maxSteps: 5e5, maxPoints: 1e9, outputTimes: steps(0, end, 400) });
  // The solver's own steps, and four hundred times between them: a quiet run takes steps a tenth of it long.
  const all = [r, r.grid].flatMap((part) => Array.from(part.t, (t, k) => [t, part.y[k]])).sort((a, b) => a[0] - b[0]);
  const [t, y] = [all.map((a) => a[0]), all.map((a) => a[1])];
  const n = m.speciesNames.length;
  const stride = m.stride || 1;
  const states = y.map((one, k) => (m.toConcentrations ? m.toConcentrations(one, t[k]) : one));
  const between = (when, of) => {
    let hi = t.findIndex((x) => x >= when);
    if (hi < 0) hi = t.length - 1;
    if (hi === 0) return of(0);
    const f = (when - t[hi - 1]) / (t[hi] - t[hi - 1]);
    return of(hi - 1) + f * (of(hi) - of(hi - 1));
  };
  const cells = Math.floor(states[0].length / n / stride);
  return {
    m, cells, x: m.grid ? Array.from(m.grid.centres) : [0],
    of: (name, when, cell = 0) => between(when, (k) => states[k][cell * stride * n + m.speciesNames.indexOf(name)]),
    quantity: (key, when, cell = 0) => {
      const which = Int32Array.of(m.quantities.findIndex((q) => q.key === key));
      return between(when, (k) => m.quantitiesAt(states[k], t[k], cell, which, new Float64Array(1))[0]);
    },
  };
}
const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/* ----------------------------------------------------------------------
   SVG
   ---------------------------------------------------------------------- */
const f1 = (v) => String(Math.round(v * 10) / 10);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const svg = (h, label, body, w = 320) => `<svg viewBox="0 0 ${w} ${h}" style="flex-basis:${Math.round(w * 0.82)}px;max-width:${Math.round(w * 1.15)}px" role="img" aria-label="${esc(label)}">${body}</svg>`;
const text = (x, y, s, cls = '', anchor = '') => `<text x="${f1(x)}" y="${f1(y)}"${cls ? ` class="${cls}"` : ''}${anchor ? ` text-anchor="${anchor}"` : ''}>${s}</text>`;
const line = (x1, y1, x2, y2, cls = 'ln') => `<path class="${cls}" d="M${f1(x1)} ${f1(y1)}L${f1(x2)} ${f1(y2)}"/>`;
/** A filled part of a drawing, so much of its colour in it. */
const box = (x, y, w, h, cls, full = 1) => `<rect class="${cls}"${full < 1 ? ` fill-opacity="${Math.round(full * 100) / 100}"` : ''} x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}"/>`;
const ring = (x, y, r, cls = 'ln') => `<circle class="${cls}" cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}"/>`;
/** An arrow from one point to another, its head at the second. */
function arrow(x1, y1, x2, y2, cls = 'ln') {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const p = (d, s) => `${f1(x2 - d * Math.cos(a) + s * Math.sin(a))} ${f1(y2 - d * Math.sin(a) - s * Math.cos(a))}`;
  return `<path class="${cls}" d="M${f1(x1)} ${f1(y1)}L${f1(x2)} ${f1(y2)}M${p(6, 3.5)}L${f1(x2)} ${f1(y2)}L${p(6, -3.5)}"/>`;
}
/** The error function, to 1e-12, by its series: for the quantiles of a normal distribution within six deviations. */
function erf(x) {
  if (Math.abs(x) > 5) return Math.sign(x);
  let [term, sum] = [x, x];
  for (let k = 1; k < 200; k++) { term *= -x * x / k; sum += term / (2 * k + 1); }
  return (2 / Math.sqrt(Math.PI)) * sum;
}
/** A picture of so many points across and down, each from nothing to the whole of a blue that stands out on either theme's ground, as an address: a PNG. */
function shade(w, h, alpha) {
  const zlib = require('zlib');
  const raw = Buffer.alloc(h * (1 + 4 * w));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) raw.set([36, 122, 184, Math.round(255 * alpha[j * w + i])], j * (1 + 4 * w) + 1 + 4 * i);
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]); const out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(zlib.crc32(body), body.length + 4); return out; };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6;
  return `data:image/png;base64,${Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]).toString('base64')}`;
}
/** A length told, between two short bars. */
const measure = (x1, x2, y, s) => `${line(x1, y - 4, x1, y + 4, 'thin')}${line(x2, y - 4, x2, y + 4, 'thin')}${line(x1, y, x2, y, 'thin')}${text((x1 + x2) / 2, y + 15, s, '', 'middle')}`;

/**
 * A chart: x and y are [from, to]; ticks the places with a number; series [{ c: 1 to 4, pts: [[x, y], …], dash, rings }]; names
 * [{ s, x, y, anchor, c }] put where the curves are, a | in one for a new line, c for a stroke in that colour before it, dashed with dash; log and logX
 * where an axis is logarithmic.
 */
function chart({ x, y, xTicks, yTicks, xTitle, yTitle, series, names = [], extra = () => '', label, h = 200, log = false, logX = false, w = 320, left = 38 }) {
  const box4 = { l: left, r: w - 10, t: 24, b: h - 36 };
  const xx = (v) => (logX ? Math.log10(v) : v);
  const px = (v) => box4.l + ((xx(v) - xx(x[0])) / (xx(x[1]) - xx(x[0]))) * (box4.r - box4.l);
  const yy = (v) => (log ? Math.log10(v) : v);
  const py = (v) => box4.b - ((yy(v) - yy(y[0])) / (yy(y[1]) - yy(y[0]))) * (box4.b - box4.t);
  const tick = (t) => (Array.isArray(t) ? t : [t, String(t)]);
  const parts = [];
  parts.push(yTicks.map(tick).map(([v, s]) => `${line(box4.l, py(v), box4.r, py(v), v === y[0] ? 'ax' : 'gr')}${text(box4.l - 6, py(v) + 4, s, '', 'end')}`).join(''));
  if (!yTicks.map(tick).some(([v]) => v === y[0])) parts.push(line(box4.l, box4.b, box4.r, box4.b, 'ax'));
  parts.push(xTicks.map(tick).map(([v, s]) => `${line(px(v), box4.b, px(v), box4.b + 4, 'ax')}${text(px(v), box4.b + 16, s, '', 'middle')}`).join(''));
  parts.push(text(box4.r, h - 4, xTitle, '', 'end'), text(0, 12, yTitle));
  parts.push(extra({ px, py, box: box4 }));
  for (const s of series) {
    if (s.rings) parts.push(s.pts.map(([a, b]) => `<circle class="c${s.c} ring" cx="${f1(px(a))}" cy="${f1(py(b))}" r="4"/>`).join(''));
    else parts.push(`<path class="c${s.c}${s.dash ? ' kept' : ''}${s.faint ? ' faint' : ''}" d="${s.pts.map(([a, b], i) => `${i ? 'L' : 'M'}${f1(px(a))} ${f1(py(Math.max(b, log ? y[0] : -Infinity)))}`).join('')}"/>`);
  }
  parts.push(names.map((n) => {
    const [a, b] = [px(n.x) + (n.dx || 0), py(n.y) + (n.dy || 0)];
    return (n.c ? `<path class="c${n.c}${n.dash ? ' kept' : ''}" d="M${f1(a)} ${f1(b - 4)}h14"/>` : '') + n.s.split('|').map((s, i) => text(a + (n.c ? 19 : 0), b + 15 * i, s, 'nm', n.anchor || '')).join('');
  }).join(''));
  return svg(h, label, parts.join(''), w);
}

/* ----------------------------------------------------------------------
   The pictures
   ---------------------------------------------------------------------- */
const FIGURES = {
  /* Your first model: the run, and the run with 2 in place of 0.5, the first kept beside it. */
  first(texts) {
    const abc = texts.get('A turns into B, and B into C');
    const [one, two] = [run(abc), run(abc.replace('0.5', '2'))];
    const T = steps(0, 10, 80);
    const curve = (r, name) => T.map((t) => [t, r.of(name, t)]);
    const axes = { x: [0, 10], y: [0, 1], xTicks: [0, 2, 4, 6, 8, 10], yTicks: [0, 0.5, 1], xTitle: 'seconds', yTitle: 'how much there is' };
    return [
      chart({ ...axes, label: 'A falls from 1, B rises to a half and falls again, and C rises towards 1',
        series: ['A', 'B', 'C'].map((s, i) => ({ c: i + 1, pts: curve(one, s) })),
        names: [{ s: 'A', x: 0.55, y: 0.72 }, { s: 'B', x: 3.7, y: 0.31 }, { s: 'C', x: 4.6, y: 0.87, anchor: 'end' }] }),
      chart({ ...axes, y: [0, 0.6], yTicks: [0, 0.2, 0.4, 0.6], label: 'B of the first run, dashed, comes to a half; B of the second only to a quarter',
        series: [{ c: 2, dash: true, pts: curve(one, 'B') }, { c: 2, pts: curve(two, 'B') }],
        names: [{ s: 'B, the run you kept', c: 2, dash: true, x: 3.4, y: 0.52 }, { s: 'B with 2 in place of 0.5', c: 2, x: 3.4, y: 0.46 }] }),
    ];
  },

  /* A column: what it is, and the front on its way through it. */
  column(texts) {
    const r = run(texts.get('Salt through a column of sand').replace('CELLS = 20', 'CELLS = 50\nADVECTION_SCHEME = limited'));
    const cells = 10;
    const [l, wide, top, high] = [44, 232, 56, 58];
    const w = wide / cells;
    const drawing = [
      Array.from({ length: cells }, (_, i) => box(l + i * w, top, w, high, 'f1', 0.55 * Math.max(0, 1 - i / 7) + 0.05)).join(''),
      Array.from({ length: cells + 1 }, (_, i) => line(l + i * w, top, l + i * w, top + high, 'thin')).join(''), line(l, top, l + wide, top), line(l, top + high, l + wide, top + high),
      arrow(8, top + high / 2, l - 6, top + high / 2), arrow(l + wide + 6, top + high / 2, 312, top + high / 2),
      text(l, top - 28, 'left=0.1', 'nm'), text(l, top - 12, 'what flows in'), text(l + wide, top - 12, 'what flows out', '', 'end'),
      text(l + w / 2, top + high + 16, '0', '', 'middle'), text(l + wide - w / 2, top + high + 16, '9', '', 'middle'), text(l + wide / 2, top + high + 16, 'cells, each one stirred', '', 'middle'),
      measure(l, l + wide, top + high + 30, 'LENGTH'),
    ].join('');
    const times = [2, 5, 8, 11];
    return [
      svg(200, 'A column cut into ten cells, water flowing in at the left with salt in it and out at the right', drawing),
      chart({ x: [0, 0.5], y: [0, 0.1], xTicks: [0, 0.1, 0.2, 0.3, 0.4, 0.5], yTicks: [0, 0.05, [0.1, '0.1']], xTitle: 'metres from the inlet', yTitle: 'chloride, mol/L',
        label: 'The salt at four times: a front half-way along the column after five hours, and at its end after ten',
        series: times.map((t) => ({ c: 1, pts: r.x.map((x, i) => [x, r.of('Cl-', t, i)]) })),
        names: times.map((t) => ({ s: `${t} h`, x: Math.min(0.05 * t, 0.5) + 0.004, y: 0.05, dx: 2, anchor: t === 11 ? 'end' : '', dy: t === 11 ? -16 : 0 })) }),
    ];
  },

  /* A water that reacts: what limestone gives off, and the pH that goes with it. */
  water(texts) {
    const r = run(texts.get('Limestone in water with carbon dioxide'));
    const T = steps(0, 5, 80);
    const mmol = (name) => T.map((t) => [t, 1e3 * r.of(name, t)]);
    const axes = { x: [0, 5], xTicks: [0, 1, 2, 3, 4, 5], xTitle: 'days' };
    return [
      chart({ ...axes, y: [0, 2], yTicks: [0, 0.5, 1, 1.5, 2], yTitle: 'mmol/kgw', label: 'Calcium and bicarbonate rise while the carbon dioxide is used up, and after some two and a half days nothing changes',
        series: ['HCO3-', 'Ca+2', 'CO2'].map((s, i) => ({ c: i + 1, pts: mmol(s) })),
        names: [{ s: 'HCO3-', x: 4.9, y: 1.62, anchor: 'end' }, { s: 'Ca+2', x: 4.9, y: 1.03, anchor: 'end' }, { s: 'CO2', x: 4.9, y: 0.16, anchor: 'end' }] }),
      chart({ ...axes, y: [4, 8], yTicks: [4, 5, 6, 7, 8], yTitle: 'pH', label: 'The pH rises from 4.6 to 7.7', series: [{ c: 1, pts: T.map((t) => [t, r.quantity('pH', t)]) }] }),
    ];
  },

  /* A real water: its carbon dioxide leaves, and calcite comes out. */
  phreeqc(texts) {
    const r = run(`${texts.get('hard').replace('TEND = 1\nTIME_UNIT = second', 'TEND = 12\nTIME_UNIT = hour')}\n${texts.get('air')}\n`);
    const T = steps(0, 12, 120);
    const axes = { x: [0, 12], xTicks: [0, 2, 4, 6, 8, 10, 12], xTitle: 'hours' };
    return [
      chart({ ...axes, y: [7, 8], yTicks: [7, 7.2, 7.4, 7.6, 7.8, 8], yTitle: 'pH', label: 'The pH rises from 7.2 to 8.0, the slower once calcite forms', series: [{ c: 1, pts: T.map((t) => [t, r.quantity('pH', t)]) }] }),
      chart({ ...axes, y: [0, 100], yTicks: [0, 25, 50, 75, 100], yTitle: 'calcite, mg from each litre', label: 'No calcite for the first 38 minutes, then more and more, 87 milligrams from each litre after twelve hours',
        series: [{ c: 2, pts: T.map((t) => [t, r.of('Calcite', t) * 100.09e3]) }], names: [{ s: 'from the 38th minute on', x: 0.9, y: 2, dx: 14, dy: -4 }] }),
    ];
  },

  /* Something you have measured: the two reactions, each at the constant that Fit finds for it. */
  data(texts) {
    const dye = texts.get('A dye that fades in the light');
    const measured = dye.split('<DATA>')[1].trim().split('\n').slice(1).map((s) => s.trim().split(/\s+/).map(Number));
    const with_ = (reaction) => run(dye.replace(/^Dye => , k = .*$/m, reaction));
    const [one, two] = [with_('Dye => , k = 0.2309'), with_('2 Dye => , k = 3.0357e4')];
    const T = steps(0, 12, 60);
    const axes = { x: [0, 12], y: [5e-7, 2e-5], log: true, xTicks: [0, 2, 4, 6, 8, 10, 12], yTicks: [[1e-6, '10⁻⁶'], [1e-5, '10⁻⁵']], xTitle: 'hours', yTitle: 'dye, mol/L' };
    return [[one, 'each molecule by itself', 'A straight line goes through all the rings'], [two, 'two and two together', 'The line bends, and passes the rings by']].map(([r, s, label]) => chart({ ...axes, label,
      series: [{ c: 1, pts: T.map((t) => [t, r.of('Dye', t)]) }, { c: 2, rings: true, pts: measured }], names: [{ s, x: 12, y: 1.5e-5, anchor: 'end' }] }));
  },

  /* Layers, cylinders and spheres: what LENGTH and INNER_RADIUS are in each. */
  geometry() {
    const w = 215;
    const c = [107, 98];
    const name = (s) => text(c[0], 14, s, 'nm', 'middle');
    const plane = [box(57, 58, 34, 80, 'f1', 0.35), box(91, 58, 66, 80, 'f1', 0.14), line(91, 58, 91, 138, 'thin'), '<path class="ln" d="M57 58H157V138H57Z"/>',
      text(49, 102, 'LEFT', 'nm', 'end'), text(165, 102, 'RIGHT', 'nm'), measure(57, 157, 152, 'LENGTH'), name('plane')].join('');
    const cylinder = [ring(...c, 66, 'f1 veil'), ring(...c, 42, 'f1 veil'), ring(...c, 18, 'hole'), ring(...c, 66), ring(...c, 42, 'thin'), ring(...c, 18), ring(...c, 1.5, 'dot'),
      arrow(c[0], c[1], c[0] - 17, c[1]), arrow(c[0] + 18, c[1], c[0] + 65, c[1]), line(c[0] - 9, c[1] + 3, 48, 170, 'thin'), text(2, 182, 'INNER_RADIUS', 'nm'),
      line(c[0] + 50, c[1] + 3, 163, 170, 'thin'), text(141, 182, 'LENGTH', 'nm'), name('cylinder')].join('');
    const sphere = [ring(...c, 66, 'f1 veil'), ring(...c, 66), `<path class="thin" d="M${c[0] - 66} ${c[1]}A66 19 0 0 0 ${c[0] + 66} ${c[1]}"/>`, `<path class="thin kept" d="M${c[0] - 66} ${c[1]}A66 19 0 0 1 ${c[0] + 66} ${c[1]}"/>`,
      ring(...c, 2, 'dot'), arrow(c[0], c[1], c[0] + 46, c[1] - 46), line(c[0] + 26, c[1] - 24, 163, 170, 'thin'), text(141, 182, 'LENGTH', 'nm'), name('sphere')].join('');
    return [svg(188, 'A plane: a column from its left end to its right', plane, w), svg(188, 'A cylinder seen from its end: rings from the inner radius outwards', cylinder, w), svg(188, 'A sphere, solid to its middle: the length is its radius', sphere, w)];
  },

  /* How many cells it takes: why a cell smears a front, and what is left of a sharp one half-way through a column of twenty. */
  cells() {
    const front = (scheme) => run(`<SETTINGS>\nMODE = transport\nLENGTH = 1\nCELLS = 20\nDIFFUSION = 0\nADVECTION = 1\nADVECTION_SCHEME = ${scheme}\nVELOCITY = 1\nLEFT = robin\nRIGHT = free\nTEND = 1\n<SPECIES>\nX 0 left=1\n`);
    const cell = (x, y, parts) => parts.map(([a, b, full]) => box(x + a * 62, y, (b - a) * 62, 46, 'f1', full)).join('') + `<path class="ln" d="M${x} ${y}H${x + 62}V${y + 46}H${x}Z"/>`;
    const two = (y, a, b) => cell(98, y, a) + cell(160, y, b);
    const why = [text(0, 51, 'a front has'), text(0, 66, 'come half-way'), two(32, [[0, 0.5, 0.6]], []), text(0, 135, 'the cell is stirred,'), text(0, 150, 'and the next gets'), text(0, 165, 'some too soon'), two(118, [[0, 1, 0.3]], [[0, 1, 0.07]]),
      arrow(129, 86, 129, 110), arrow(228, 141, 250, 141)].join('');
    const at05 = (r) => r.x.map((x, i) => [x, r.of('X', 0.5, i)]);
    return [
      svg(200, 'A front that has come half-way into a cell is mixed with the rest of the cell, and the next cell gets some of it too soon', why),
      chart({ x: [0, 1], y: [0, 1], xTicks: [0, 0.25, 0.5, 0.75, 1], yTicks: [0, 0.5, 1], xTitle: 'share of the column', yTitle: 'how much of what flows in', label: 'A sharp front half-way through a column of twenty cells: smeared over half of it as it is, over a quarter with limited',
        series: [{ c: 1, pts: at05(front('upwind')) }, { c: 2, pts: at05(front('limited')) }],
        extra: ({ px, py }) => `<path class="ln kept" d="M${f1(px(0))} ${f1(py(1))}H${f1(px(0.5))}V${f1(py(0))}H${f1(px(1))}"/>`,
        names: [{ s: 'as it is', c: 1, x: 0.66, y: 0.6 }, { s: 'limited', c: 2, x: 0.66, y: 0.48 }, { s: 'exact', x: 0.5, y: 0.93, dx: 6 }] }),
    ];
  },

  /* The two ends of the column: what lies beyond the last cells. */
  ends() {
    const w = 146;
    const stub = (body, name, note) => svg(132, `An end that is ${name}: ${note}`, `${body}${text(w / 2, 104, name, 'nm', 'middle')}${note.split('|').map((s, i) => text(w / 2, 119 + 14 * i, s, '', 'middle')).join('')}`, w);
    const cells = (x, n, full) => Array.from({ length: n }, (_, i) => box(x + i * 24, 30, 24, 48, 'f1', full(i)) + `<path class="thin" d="M${x + i * 24} 30H${x + i * 24 + 24}V78H${x + i * 24}Z"/>`).join('');
    const water = (x, full) => box(x, 18, 40, 72, 'f1', full) + `<path class="thin" d="M${x} 18H${x + 40}V90H${x}Z"/>`;
    return [
      stub(arrow(6, 54, 48, 54) + cells(56, 3, (i) => 0.5 - 0.15 * i), 'robin', 'it flows in'),
      stub(water(8, 0.55) + arrow(40, 44, 62, 44) + arrow(62, 62, 40, 62) + cells(70, 3, (i) => 0.42 - 0.13 * i), 'dirichlet', 'a large water'),
      stub('<path class="wall" d="M46 24V84"/>' + cells(50, 3, () => 0.3), 'neumann', 'a wall'),
      stub(cells(18, 3, (i) => 0.4 - 0.1 * i) + arrow(98, 54, 140, 54), 'free', 'it flows out'),
      stub(cells(6, 3, (i) => 0.42 - 0.07 * i) + `<path class="thin kept" d="M78 30H140M78 78H140"/>` + arrow(88, 54, 126, 54), 'semi-infinite', 'it goes on'),
    ];
  },

  /* A rock matrix: the crack and the layers beside it, and when each substance comes out. */
  matrix(texts) {
    const r = run(texts.get('Along a crack in rock'));
    const [l, right, mid] = [14, 262, 122];
    const layers = [8, 18, 31, 48, 70];
    const rock = [box(l, mid - 8 - 70, right - l, 70, 'solid', 0.55), box(l, mid + 8, right - l, 62, 'solid', 0.55), box(l, mid - 8, right - l, 16, 'f1', 0.4), line(l, mid - 8, right, mid - 8), line(l, mid + 8, right, mid + 8),
      layers.map((d) => line(l, mid - 8 - d, right, mid - 8 - d, 'gr')).join(''), arrow(l + 8, mid, l + 60, mid), text(l + 68, mid + 4, 'the crack', 'nm'),
      [150, 185, 220].map((x) => arrow(x, mid - 10, x, mid - 34) + arrow(x, mid + 10, x, mid + 34)).join(''), text(l + 6, mid + 34, 'the rock:', 'nm'), text(l + 6, mid + 49, 'water that stands', ''), text(l + 6, mid + 64, 'still in its pores', ''),
      line(right + 6, mid - 78, right + 14, mid - 78, 'thin'), line(right + 6, mid - 8, right + 14, mid - 8, 'thin'), line(right + 10, mid - 78, right + 10, mid - 8, 'thin'), text(right + 17, mid - 45, 'MATRIX_', ''), text(right + 17, mid - 31, 'DEPTH', ''), text(l, 32, 'layers, wider and wider')].join('');
    const T = steps(1, 9, 160).map((e) => 10 ** e);
    return [
      svg(200, 'A crack that water flows along, and layers of rock beside it that substances spread into', rock),
      chart({ x: [10, 1e9], logX: true, y: [0, 1], xTicks: [[10, '10'], [1e3, '10³'], [1e5, '10⁵'], [1e7, '10⁷'], [1e9, '10⁹']], yTicks: [0, 0.5, 1], xTitle: 'years', yTitle: 'what comes out, of what flows in',
        label: 'The dye comes after a hundred years, iodide after two thousand, radium after a million and caesium after twenty-six million',
        series: ['Dye', 'Iodide', 'Radium', 'Caesium'].map((s, i) => ({ c: i + 1, pts: T.map((t) => [t, r.of(s, t, r.cells - 1)]) })),
        names: [{ s: 'dye', x: 100, y: 0.5, anchor: 'end', dx: -7 }, { s: 'iodide', x: 1800, y: 0.32, dx: 9 }, { s: 'radium', x: 1.2e6, y: 0.62, anchor: 'end', dx: -8 }, { s: 'caesium', x: 2.6e7, y: 0.14, dx: 0 }] }),
    ];
  },

  /* Minerals: gypsum that goes from the inlet on, and what comes out meanwhile. */
  minerals(texts) {
    const r = run(texts.get('Gypsum washed out of a column'));
    const last = r.cells - 1;
    return [
      chart({ x: [0, 0.1], y: [0, 0.05], xTicks: [0, 0.02, 0.04, 0.06, 0.08, 0.1], yTicks: [0, 0.01, 0.02, 0.03, 0.04, 0.05], xTitle: 'metres from the inlet', yTitle: 'gypsum, mol/kgw', label: 'The gypsum is gone from the inlet to a place that moves along the column with time',
        series: [2, 4, 6, 8].map((t) => ({ c: 2, pts: r.x.map((x, i) => [x, r.of('Gypsum', t, i)]) })),
        names: [2, 4, 6, 8].map((t) => { const i = r.x.findIndex((x, k) => r.of('Gypsum', t, k) > 0.018); return { s: `${t} d`, x: r.x[i], y: 0.018, dx: 6 }; }) }),
      chart({ x: [0, 15], y: [0, 0.012], xTicks: [0, 3, 6, 9, 12, 15], yTicks: [0, 0.004, 0.008, 0.012], xTitle: 'days', yTitle: 'calcium in what comes out, mol/kgw', label: 'The water that comes out holds 0.0108 mol of calcium until the last of the gypsum has gone, after nine days, and then none',
        series: [{ c: 1, pts: steps(0, 15, 150).map((t) => [t, r.of('Ca+2', t, last)]) }], names: [{ s: 'the last of the gypsum goes', x: 8.9, y: 0.0052, anchor: 'end' }] }),
    ];
  },

  /* Ion exchange: what comes out of a column that calcium is let into. */
  exchange(texts) {
    const r = run(texts.get('Calcium into a column with an exchanger'));
    const last = r.cells - 1;
    const T = steps(0, 4, 160);
    return [chart({ x: [0, 4], y: [0, 1.4], xTicks: [0, 1, 2, 3, 4], yTicks: [0, 0.4, 0.8, 1.2], xTitle: 'hours', yTitle: 'in what comes out, mmol/kgw', w: 400, left: 38, label: 'Sodium comes out as long as the exchanger has any, and calcium only after that; chloride is not held up',
      series: ['Na+', 'Ca+2', 'Cl-'].map((s, i) => ({ c: i + 1, dash: s === 'Cl-', pts: T.map((t) => [t, 1e3 * r.of(s, t, last)]) })),
      names: [{ s: 'Na+', x: 1.2, y: 1.06, anchor: 'start' }, { s: 'Ca+2', x: 3, y: 0.66 }, { s: 'Cl-', x: 3, y: 1.25 }] })];
  },

  /* Surface complexation: what sits on the oxide in acid water and in less acid, and the share of the zinc that does. */
  surface(texts) {
    const r = run(texts.get('Zinc on iron oxide, as acid is taken away'));
    const T = steps(0, 10, 400);
    const bound = (t) => { const [on, off] = [r.of('Hfo_wOZn+', t), r.of('Zn+2', t)]; return 100 * on / (on + off); };
    // Two pieces of the oxide's face, each with six sites: what sits on a site, and what is in the water over it.
    const ion = (x, y, s, on) => `<circle class="${on ? 'ln hole' : 'thin hole'}" cx="${f1(x)}" cy="${f1(y)}" r="${s === 'H' ? 7 : 10}"/>${text(x, y + 4, s, s === 'H' ? '' : 'nm', 'middle')}`;
    const face = (x, head, sits, free) => [text(x + 74, 14, head, 'nm', 'middle'), box(x, 24, 148, 112, 'f1', 0.16), box(x, 136, 148, 26, 'solid', 0.9), line(x, 136, x + 148, 136),
      sits.map((s, i) => { const at_ = x + 16 + i * 23.2; return line(at_, 136, at_, 126, 'thin') + (s ? ion(at_, s === 'H' ? 119 : 116, s, true) : ring(at_, 124, 1.5, 'dot')); }).join(''),
      free.map(([dx, dy, s]) => ion(x + dx, dy, s)).join('')].join('');
    const drawing = face(4, 'pH 5', ['H', 'H', 'H', 'H', 'H', 'H'], [[30, 48, 'Zn'], [84, 66, 'Zn'], [122, 42, 'Zn'], [58, 82, 'H'], [112, 92, 'H'], [70, 38, 'H']])
      + face(168, 'pH 8', ['Zn', '', 'H', 'Zn', '', 'Zn'], [[92, 58, 'H']]) + text(160, 178, 'the oxide, with a site at each stroke', '', 'middle');
    return [
      svg(200, 'In acid water hydrogen ions sit on the sites of the oxide and the zinc is in the water; in less acid water the zinc sits on the sites', drawing),
      chart({ x: [4, 9], y: [0, 100], xTicks: [4, 5, 6, 7, 8, 9], yTicks: [0, 25, 50, 75, 100], xTitle: 'pH', yTitle: 'zinc on the oxide, %', label: 'The share of the zinc that sits on the oxide: next to none under pH 5.5, half at 6.7 and nearly all over 8',
        series: [{ c: 1, pts: T.map((t) => [r.quantity('pH', t), bound(t)]).filter(([ph]) => ph >= 4 && ph <= 9) }] }),
    ];
  },

  /* Redox: oxygen let into water with iron. */
  redox(texts) {
    const r = run(texts.get('Oxygen let into water with iron'));
    const T = steps(0, 10, 160);
    const axes = { x: [0, 10], xTicks: [0, 2, 4, 6, 8, 10], xTitle: 'days' };
    return [
      chart({ ...axes, y: [0, 0.1], yTicks: [0, 0.02, 0.04, 0.06, 0.08, [0.1, '0.1']], yTitle: 'mmol/kgw', label: 'Iron in the water falls and rust grows as fast, until all the iron is gone after five days; then oxygen builds up',
        series: ['Fe+2', 'Rust', 'O2'].map((s, i) => ({ c: i + 1, pts: T.map((t) => [t, 1e3 * r.of(s, t)]) })),
        names: [{ s: 'Fe+2', x: 0.9, y: 0.088, dx: 4 }, { s: 'rust', x: 7, y: 0.1, dy: 14, anchor: 'end' }, { s: 'oxygen', x: 9.6, y: 0.01, anchor: 'end' }] }),
      chart({ ...axes, y: [0, 15], yTicks: [0, 5, 10, 15], yTitle: 'pe', label: 'The pe stays low as long as there is iron, and jumps when the last of it goes', series: [{ c: 1, pts: T.map((t) => [t, r.quantity('pe', t)]) }], names: [{ s: 'the last of|the iron goes', x: 4.7, y: 9.2, anchor: 'end' }] }),
    ];
  },

  /* A gas phase: shut in, or free to grow. */
  gas(texts) {
    const r = run(texts.get('Acid and baking soda in a closed bottle'));
    const T = steps(0, 10, 80);
    const bottle = (x, bubble) => [`<path class="ln" d="M${x} 44V150H${x + 92}V44"/>`, box(x + 1, bubble ? 78 : 88, 90, bubble ? 71 : 61, 'f1', 0.25), line(x, bubble ? 78 : 88, x + 92, bubble ? 78 : 88, 'thin')];
    const bubble = (x, y, s) => ring(x, y, s, 'ring thin');
    const drawing = [...bottle(18, false), line(12, 44, 116, 44), text(64, 70, 'gas', 'nm', 'middle'), [[40, 134, 3], [58, 118, 4], [84, 128, 3], [92, 106, 4]].map((b) => bubble(...b)).join(''), text(64, 171, 'GAS_VOLUME', 'nm', 'middle'), text(64, 187, 'shut in: pressure grows', '', 'middle'),
      ...bottle(208, true), bubble(254, 114, 21), text(254, 118, 'gas', 'nm', 'middle'), [[222, 138, 3], [286, 126, 3]].map((b) => bubble(...b)).join(''), arrow(238, 42, 238, 66), arrow(270, 42, 270, 66), text(254, 171, 'GAS_PRESSURE', 'nm', 'middle'), text(254, 187, 'a bubble: room grows', '', 'middle')].join('');
    return [
      svg(200, 'A gas shut in over a water, and a bubble of gas in a water under a pressure', drawing),
      chart({ x: [0, 10], y: [0, 1.6], xTicks: [0, 2, 4, 6, 8, 10], yTicks: [0, 0.5, 1, 1.5], xTitle: 'minutes', yTitle: 'pressure of CO2 in the bottle, atm', label: 'The pressure of carbon dioxide in the closed bottle as acid is let in', series: [{ c: 2, pts: T.map((t) => [t, r.quantity('p(CO2(g))', t)]) }] }),
    ];
  },

  /* Reading the charts: one run, and the two cuts through it that Against time and Against distance are. */
  charts(texts) {
    const r = run(texts.get('Salt for five hours, then fresh water'), 16);
    const [nx, ny] = [64, 40];
    const alpha = [];
    for (let j = 0; j < ny; j++) {
      const cell = Math.min(r.cells - 1, Math.floor(((ny - 1 - j) + 0.5) / ny * r.cells));
      for (let i = 0; i < nx; i++) alpha.push(Math.max(0, Math.min(1, r.of('Salt', (i + 0.5) / nx * 16, cell) / 0.1)));
    }
    const picture = shade(nx, ny, alpha);
    const [T, X] = [8, 0.4];
    const cell = r.x.findIndex((x) => x >= X);
    const names = { xTitle: 'hours', yTitle: 'metres' };
    return [
      chart({ x: [0, 16], y: [0, 1], xTicks: [0, 4, 8, 12, 16], yTicks: [0, 0.5, 1], ...names, w: 250, label: 'Everything at once: the time goes to the right, the way along the column upwards, and the pulse of salt is a slanting band',
        series: [], extra: ({ px, py, box: b }) => `<image href="${picture}" x="${f1(b.l)}" y="${f1(b.t)}" width="${f1(b.r - b.l)}" height="${f1(b.b - b.t)}" preserveAspectRatio="none"/>`
          + `<path class="c2" d="M${f1(px(0))} ${f1(py(X))}H${f1(px(16))}"/><path class="c3" d="M${f1(px(T))} ${f1(py(0))}V${f1(py(1))}"/>` }),
      chart({ x: [0, 16], y: [0, 0.1], xTicks: [0, 4, 8, 12, 16], yTicks: [0, 0.05, [0.1, '0.1']], xTitle: 'hours', yTitle: 'salt, 0.4 m along', w: 250, label: 'Against time, at one place: the salt comes, stays for five hours and goes', series: [{ c: 2, pts: steps(0, 16, 120).map((t) => [t, r.of('Salt', t, cell)]) }] }),
      chart({ x: [0, 1], y: [0, 0.1], xTicks: [0, 0.5, 1], yTicks: [0, 0.05, [0.1, '0.1']], xTitle: 'metres', yTitle: 'salt, after 8 hours', w: 250, label: 'Against distance, at one time: where the salt is', series: [{ c: 3, pts: r.x.map((x, i) => [x, r.of('Salt', T, i)]) }] }),
    ];
  },

  /* Uncertainty: forty runs of the column with two numbers drawn, and the band they make. */
  uncertainty(texts) {
    const base = texts.get('Salt through a column of sand').replace('CELLS = 20', 'CELLS = 40\nADVECTION_SCHEME = limited').replace('TEND = 20', 'TEND = 30');
    const n = 40;
    // One of each fortieth of either number, put together in an order that has nothing to do with their size.
    const z = (p) => { let [a, b] = [-6, 6]; for (let i = 0; i < 60; i++) { const c = (a + b) / 2; if (0.5 * (1 + erf(c / Math.SQRT2)) < p) a = c; else b = c; } return (a + b) / 2; };
    const T = steps(0, 30, 90);
    const curves = Array.from({ length: n }, (_, i) => {
      const speed = 0.015 * (1 + 0.1 * z((i + 0.5) / n));
      const held = 1.35 * 1.15 ** z((((i * 17) % n) + 0.5) / n);
      const r = run(base.replace('VELOCITY = 0.015 ', `VELOCITY = ${speed} `).replace('left=0.1', `left=0.1 R=${held}`));
      return T.map((t) => r.of('Cl-', t, r.cells - 1));
    });
    const level = (p) => T.map((t, k) => { const v = curves.map((c) => c[k]).sort((a, b) => a - b); const at_ = p * (n - 1); const lo = Math.floor(at_); return [t, v[lo] + (at_ - lo) * ((v[lo + 1] ?? v[lo]) - v[lo])]; });
    const axes = { x: [0, 30], y: [0, 0.1], xTicks: [0, 5, 10, 15, 20, 25, 30], yTicks: [0, 0.05, [0.1, '0.1']], xTitle: 'hours', yTitle: 'salt in what comes out, mol/L' };
    const [low, high] = [level(0.05), level(0.95)];
    return [
      chart({ ...axes, label: 'Forty runs, each with a speed and a retardation of its own', series: curves.map((c) => ({ c: 1, faint: true, pts: T.map((t, k) => [t, c[k]]).filter((_, k) => k % 2 === 0) })), names: [{ s: 'forty runs', x: 24, y: 0.03 }] }),
      chart({ ...axes, label: 'The same as a band that nine out of ten of them are in, and a line with half of them on either side', series: [{ c: 1, pts: level(0.5) }],
        extra: ({ px, py }) => `<path class="f1 band" d="${low.concat([...high].reverse()).map(([a, b], i) => `${i ? 'L' : 'M'}${f1(px(a))} ${f1(py(b))}`).join('')}Z"/>`, names: [{ s: 'nine out of ten|are in the band', x: 30, y: 0.034, anchor: 'end' }] }),
    ];
  },
};

/** The model texts of the Help by their names, and of its waters for PHREEQC the text that the panel writes of the hard one. */
async function textsOf(page) {
  const texts = new Map([...page.matchAll(/<pre data-try="([^"]*)">([\s\S]*?)<\/pre>/g)].map((m) => [read(m[1]), read(m[2])]));
  const water = /<pre data-water="hard">([\s\S]*?)<\/pre>/.exec(page);
  if (water) {
    const P = require(at('rtm', 'js', 'rtm-phreeqc.js'));
    const engine = await require(at('rtm', 'js', 'rtm-phreeqc-engine.js')).create(require(at('vendors', 'phreeqc', 'phreeqc.js')));
    const dat = fs.readFileSync(at('vendors', 'phreeqc', 'phreeqc.dat'), 'latin1');
    engine.load(dat);
    texts.set('hard', P.waterToModel({ engine, database: { name: 'phreeqc.dat', text: dat }, water: { name: 'hard', text: read(water[1]) }, activity: true, exact: true, phases: true, redox: true }).text);
    texts.set('air', read((/<pre data-air>([\s\S]*?)<\/pre>/.exec(page) || [])[1] || ''));
  }
  return texts;
}

/** The page with every figure drawn: what stands between <figure …> and its <figcaption> is made anew. */
async function drawn(page) {
  const texts = await textsOf(page);
  const missing = [];
  const out = page.replace(/( *)(<figure class="rtm-fig" data-fig="([\w-]+)">)[\s\S]*?(<figcaption>)/g, (all, indent, open, name, caption) => {
    if (!FIGURES[name]) { missing.push(name); return all; }
    return `${indent}${open}\n${indent}  <div class="rtm-fig-row">\n${FIGURES[name](texts).map((s) => `${indent}    ${s}\n`).join('')}${indent}  </div>\n${indent}  ${caption}`;
  });
  return { out, missing };
}

/** The figures of a page by name, each as its text: for a comparison. */
const figuresOf = (page) => new Map([...page.matchAll(/<figure class="rtm-fig" data-fig="([\w-]+)">([\s\S]*?)<\/figure>/g)].map((m) => [m[1], m[2]]));

/** The names of the figures in the page that are not as they would be drawn, a tenth of a unit apart at the most. */
async function stale(page) {
  const { out, missing } = await drawn(page);
  const [now, then] = [figuresOf(page), figuresOf(out)];
  const number = /-?\d+(?:\.\d+)?/g;
  return missing.concat([...then].filter(([name, s]) => {
    const old = now.get(name);
    if (old.replace(number, '#') !== s.replace(number, '#')) return true;
    const [a, b] = [old.match(number) || [], s.match(number) || []];
    return a.some((v, i) => Math.abs(v - b[i]) > 0.11);
  }).map(([name]) => name));
}

module.exports = { FIGURES, drawn, stale, figuresOf };

async function main() {
  const page = fs.readFileSync(PAGE, 'utf8');
  if (process.argv.includes('--check')) {
    const old = await stale(page);
    console.log(old.length ? `Not as they would be drawn: ${old.join(', ')}` : `All ${figuresOf(page).size} figures are as they would be drawn.`);
    process.exitCode = old.length ? 1 : 0;
    return;
  }
  const { out, missing } = await drawn(page);
  fs.writeFileSync(PAGE, out);
  for (const [name, s] of figuresOf(out)) console.log(`${name}: ${(s.length / 1024).toFixed(1)} kB`);
  if (missing.length) { console.log(`Not known: ${missing.join(', ')}`); process.exitCode = 1; }
}
if (require.main === module) main();
