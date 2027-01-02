/*
  test-out.js -- vectorize-out.js: the drawing as SVG and as DXF, and a PNG's
  size and density.

  Run: node vectorize/tests/test-out.js
*/
'use strict';

const path = require('path');
const zlib = require('zlib');
const O = require(path.join(__dirname, '..', 'js', 'vectorize-out.js'));

let checks = 0;
const failures = [];
const check = (name, ok, got) => { checks++; if (!ok) failures.push(name); console.log(`${ok ? 'ok   ' : 'FAIL '} ${name}${got === undefined || ok ? '' : `: ${got}`}`); };
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

// A circle of radius 30 round (50, 40) in four curves, a square, and a square
// with a corner said twice, as a trace says it.
const K = 0.5522847498, circle = (x, y, r) => `M${x + r} ${y}C${x + r} ${y + K * r} ${x + K * r} ${y + r} ${x} ${y + r}C${x - K * r} ${y + r} ${x - r} ${y + K * r} ${x - r} ${y}` +
  `C${x - r} ${y - K * r} ${x - K * r} ${y - r} ${x} ${y - r}C${x + K * r} ${y - r} ${x + r} ${y - K * r} ${x + r} ${y}Z`;
const D = (more) => ({
  layers: [{ color: '#ff0000', d: circle(50, 40, 30), id: 'colour-ff0000' }, { color: '#1a1a1a', d: 'M10 10L20 10L20 20L10 20L10 10Z', id: 'lines' }],
  view: [0, 0, 100, 80], width: 200, unit: 'mm', background: null, ...more,
});

// ── SVG ─────────────────────────────────────────────────────────────────────

{
  const s = O.svg(D());
  check('an SVG says its size in the unit asked for', /<svg [^>]*width="200mm" height="160mm" viewBox="0 0 100 80">/.test(s), s.slice(0, 200));
  check('a path a colour, the bottom one first, each by its name',
    /<path id="colour-ff0000" fill="#ff0000" d="M80 40C[^"]*Z"\/>\n<path id="lines" fill="#1a1a1a" d="M10 10[^"]*Z"\/>\n<\/svg>\n$/.test(s), s.slice(-160));
  check('no ground unless there is one', !/<rect/.test(s));
  const p = O.svg(D({ unit: 'px', width: 100, background: '#ffffff', view: [10.123, 5, 60.123, 45] }));
  check('in pixels no unit is written', /width="100" height="80" viewBox="10.12 5 50 40">/.test(p), p.slice(0, 200));
  check('a ground lies under it all, as large as the view', /viewBox="[^"]*">\n<rect x="10.12" y="5" width="50" height="40" fill="#ffffff"\/>\n<path/.test(p), p.slice(100, 260));
  const plain = O.svg(D({ layers: [{ color: '#000000', d: 'M0 0L1 0L1 1Z' }] }));
  check('a shape with no name has no id', !/ id=/.test(plain) && /<path fill="#000000"/.test(plain));
  check('the size of a third of an inch is not cut short', /width="0.333in"/.test(O.svg(D({ unit: 'in', width: 1 / 3 }))));
}

// ── How large an SVG is ─────────────────────────────────────────────────────

{
  const all = [
    ['200', '100', '', 200, 100], ['50mm', '1in', '', 50 * 96 / 25.4, 96], ['12pt', '1pc', '', 16, 16], ['2em', '40q', '', 32, 40 * 96 / 101.6],
    [null, null, '0 0 120 240', 120, 240], ['100%', '100%', '0,0,64,64', 64, 64], ['60', null, '0 0 120 240', 60, 120], [null, '60', '-5 -5 120 240', 30, 60],
    [null, null, null, 300, 150], ['80', null, null, 80, 150], ['0', '0', '0 0 0 0', 300, 150], ['1e2px', '.5cm', null, 100, 0.5 * 96 / 2.54], ['wide', 'high', '0 0 10 20', 10, 20],
  ];
  const wrong = all.filter(([w, h, box, x, y]) => { const s = O.svgSize(w, h, box); return !near(s.w, x, 1e-9) || !near(s.h, y, 1e-9); });
  check('an SVG is as large as it says, in any unit, or as its viewBox, or 300 by 150', !wrong.length, JSON.stringify(wrong.map(r => [r, O.svgSize(...r)])));
}

// ── Straight pieces ─────────────────────────────────────────────────────────

{
  const [c] = O.straight(circle(50, 40, 30), 0.05);
  let worst = 0;
  const n = c.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    for (let t = 0; t <= 1; t += 0.1) {
      const x = c[2 * i] + t * (c[2 * j] - c[2 * i]), y = c[2 * i + 1] + t * (c[2 * j + 1] - c[2 * i + 1]);
      worst = Math.max(worst, Math.abs(Math.hypot(x - 50, y - 40) - 30));
    }
  }
  check('the straight pieces keep within what was asked of the curve', worst < 0.06, worst.toFixed(4));
  check('with no more pieces than that takes', n >= 40 && n <= 90, n);
  check('fewer where more may be strayed', O.straight(circle(50, 40, 30), 1)[0].length / 2 < 24);
  const two = O.straight('M0 0L10 0L10 10L0 0ZM20 20L30 20L30 30Z', 0.1);
  check('each shape by itself, its first point not said twice', two.length === 2 && two[0].length === 6 && two[1].length === 6, JSON.stringify(two));
  check('what has no area is left out', O.straight('M0 0L10 0ZM5 5Z', 0.1).length === 0);
  check('numbers with exponents and signs run together are read', JSON.stringify(O.straight('M1e1-5L-2.5e-1 3L.5.25Z', 1)) === '[[10,-5,-0.25,3,0.5,0.25]]', JSON.stringify(O.straight('M1e1-5L-2.5e-1 3L.5.25Z', 1)));
}

// ── DXF ─────────────────────────────────────────────────────────────────────

/* A DXF as pairs of a code and a value, and what they say: the layers, and
   each polyline's layer and corners. */
function readDxf(s) {
  const l = s.split('\r\n'), pairs = [];
  for (let i = 0; i + 1 < l.length; i += 2) pairs.push([parseInt(l[i], 10), l[i + 1]]);
  const layers = [], lines = [];
  let vars = {}, name = null, v = null, kind = null, cur = null;
  for (const [c, x] of pairs) {
    if (c === 9) { name = x; continue; }
    if (name && c !== 0) { (vars[name] = vars[name] || {})[c] = x; if (kind === null && c === 1) name = null; continue; }
    if (c === 0) {
      name = null; kind = x;
      if (x === 'LAYER') { v = {}; layers.push(v); } else if (x === 'POLYLINE') { cur = { p: [], closed: false }; lines.push(cur); } else if (x === 'VERTEX') cur.p.push([0, 0]);
    } else if (kind === 'LAYER' && v) { if (c === 2) v.name = x; if (c === 62) v.colour = +x; } else if (kind === 'POLYLINE') { if (c === 8) cur.layer = x; if (c === 70) cur.closed = x === 1 || x === '1'; } else if (kind === 'VERTEX') {
      if (c === 10) cur.p[cur.p.length - 1][0] = +x;
      if (c === 20) cur.p[cur.p.length - 1][1] = +x;
    }
  }
  return { pairs, layers, lines, vars };
}

{
  const s = O.dxf(D()), r = readDxf(s);
  check('a DXF is pairs of a code and a value to its end', s.split('\r\n').length % 2 === 1 && r.pairs[r.pairs.length - 1][1] === 'EOF' && r.pairs.every(([c]) => Number.isInteger(c)));
  check('of the release every program reads, in millimetres', /\$ACADVER\r\n {2}1\r\nAC1009/.test(s) && /\$INSUNITS\r\n 70\r\n4\r\n/.test(s));
  check('a layer a colour, by its name and in its colour', JSON.stringify(r.layers) === '[{"name":"COLOUR-FF0000","colour":1},{"name":"LINES","colour":7}]', JSON.stringify(r.layers));
  check('each shape a closed line on its layer', r.lines.length === 2 && r.lines.every(l => l.closed) && r.lines[0].layer === 'COLOUR-FF0000' && r.lines[1].layer === 'LINES');
  const sq = r.lines[1].p;
  check('at its size and the right way up', JSON.stringify(sq) === '[[20,140],[40,140],[40,120],[20,120]]', JSON.stringify(sq));
  const far = Math.max(...r.lines[0].p.map(([x, y]) => Math.abs(Math.hypot(x - 100, y - 80) - 60)));
  check('a circle still one', far < 0.03 && r.lines[0].p.length > 60, `${far} ${r.lines[0].p.length}`);
  // As near the curve in millimetres at a metre wide as at twenty, and with no
  // more points than that takes: how far the arc bulges from its chord.
  const wide = [20, 1000].map(width => { const p = readDxf(O.dxf(D({ width }))).lines[0].p, r = 30 * width / 100; return { off: Math.max(...p.map((a, i) => { const b = p[(i + 1) % p.length]; return ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) / (8 * r); })), n: p.length }; });
  check('and within 0.03 mm of the curve, however large the drawing', wide.every(w => w.off < 0.03) && wide[0].n < 60 && wide[1].n > 150, JSON.stringify(wide));
  const inch = readDxf(O.dxf(D({ unit: 'in', width: 10, view: [10, 10, 60, 50] })));
  check('from inches and a view inside the picture', near(inch.lines[1].p[0][0], 0) && near(inch.lines[1].p[0][1], 203.2) && near(inch.lines[1].p[1][0], 50.8), JSON.stringify(inch.lines[1].p));
  check('a shape with no name is on a layer all the same', readDxf(O.dxf(D({ layers: [{ color: '#000000', d: 'M0 0L1 0L1 1Z' }] }))).layers[0].name === 'DRAWING');
}
{
  const n = O.colourNumber;
  check('plain colours have their plain numbers', n('#ff0000') === 1 && n('#ffff00') === 2 && n('#00ff00') === 3 && n('#00ffff') === 4 && n('#0000ff') === 5 && n('#ff00ff') === 6, [n('#ff0000'), n('#00ff00'), n('#0000ff')].join());
  check('black, and what is as good as black, is 7', n('#000000') === 7 && n('#0a0a0a') === 7 && n('#141414') === 7);
  check('greys are greys', [8, 251, 252].includes(n('#808080')) && [9, 254, 253].includes(n('#c0c0c0')) && n('#333333') === 250, [n('#808080'), n('#c0c0c0'), n('#333333')].join());
  check('orange, brown and a pale blue come near', n('#ff8000') === 30 && Math.floor(n('#804000') / 10) === 3 && Math.floor(n('#80c0ff') / 10) >= 14 && Math.floor(n('#80c0ff') / 10) <= 16, [n('#ff8000'), n('#804000'), n('#80c0ff')].join());
}

// ── PNG ─────────────────────────────────────────────────────────────────────

{
  check('a picture in pixels is as wide as said', JSON.stringify(O.pixels(D({ unit: 'px', width: 1234 }))) === '{"w":1234,"h":987}', JSON.stringify(O.pixels(D({ unit: 'px', width: 1234 }))));
  check('and one in millimetres 300 dots to the inch', JSON.stringify(O.pixels(D({ width: 254 }))) === '{"w":3000,"h":2400}', JSON.stringify(O.pixels(D({ width: 254 }))));

  // A PNG of one white pixel, chunk by chunk.
  const crc = (b) => { let c = -1; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return (c ^ -1) >>> 0; };
  const chunk = (type, data) => { const b = Buffer.concat([Buffer.alloc(4), Buffer.from(type), data, Buffer.alloc(4)]); b.writeUInt32BE(data.length, 0); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const head = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ihdr = chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]));
  const idat = chunk('IDAT', zlib.deflateSync(Buffer.from([0, 255]))), iend = chunk('IEND', Buffer.alloc(0));
  const read = (u) => { const b = Buffer.from(u), out = []; for (let at = 8; at < b.length;) { const n = b.readUInt32BE(at); out.push({ type: b.toString('latin1', at + 4, at + 8), data: b.subarray(at + 8, at + 8 + n), ok: b.readUInt32BE(at + 8 + n) === crc(b.subarray(at + 4, at + 8 + n)) }); at += 12 + n; } return out; };
  const png = new Uint8Array(Buffer.concat([head, ihdr, idat, iend])), out = read(O.withDensity(png, 300 / 0.0254));
  check('how dense it is goes right after the head', out.map(c => c.type).join() === 'IHDR,pHYs,IDAT,IEND', out.map(c => c.type).join());
  check('with the right sum on it', out.every(c => c.ok));
  check('in dots to the metre, both ways', out[1].data.readUInt32BE(0) === 11811 && out[1].data.readUInt32BE(4) === 11811 && out[1].data[8] === 1, [...out[1].data].join());
  const again = read(O.withDensity(O.withDensity(png, 5000), 11811));
  check('and in place of one it had', again.filter(c => c.type === 'pHYs').length === 1 && again[1].data.readUInt32BE(0) === 11811);
  const part = new Uint8Array(Buffer.concat([Buffer.from([1, 2, 3]), Buffer.from(png)])).subarray(3);
  check('from bytes that lie inside others too', read(O.withDensity(part, 11811)).every(c => c.ok));
}

console.log(`\n${checks - failures.length} of ${checks} checks pass`);
process.exitCode = failures.length ? 1 : 0;
