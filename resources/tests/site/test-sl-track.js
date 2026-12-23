/* The rules of the SL boards' line diagram (sl/js/sl-track.js), without a page:

     node resources/tests/site/test-sl-track.js

   Where a train is by its forecasts; where everything on the line stands, at
   every width a panel can have and for the stretches of the two pages as the
   pages themselves give them; and which train is drawn where with what words,
   for some thousands of made-up scenes. Texts are measured with the advance
   widths of IBM Plex Sans, the site's own face. */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..', '..');
const T = require(path.join(ROOT, 'sl/js/sl-track.js'));

let passed = 0;
const failed = [];
function ok(what, right, detail) {
  if (right) passed++; else failed.push(what + (detail === undefined ? '' : ': ' + detail));
}
const same = (what, got, want) => ok(what, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
/* A rule tried on many cases counts once, with the first case that broke it. */
function all(what, cases, right) {
  let bad = null, n = 0;
  for (const c of cases) { n++; const r = right(c); if (r !== true && bad === null) bad = r === false ? JSON.stringify(c) : r; }
  ok(`${what} (${n} cases)`, n > 0 && bad === null, bad);
}

/* Advance widths in thousandths, regular and semibold. */
const CHARS = ' abcdefghijklmnopqrstuvwxyzåäöABCDEFGHIJKLMNOPQRSTUVWXYZÅÄÖ0123456789+·~/→←.';
const REGULAR = [236, 534, 580, 503, 580, 549, 324, 528, 568, 250, 250, 527, 272, 873, 568, 560, 580, 580, 367, 487, 351, 568, 492, 768, 507, 499, 464, 534, 534, 560,
  641, 653, 621, 671, 583, 559, 695, 707, 400, 510, 634, 501, 812, 707, 708, 606, 708, 640, 581, 572, 678, 609, 891, 613, 593, 580, 641, 641, 708,
  600, 600, 600, 600, 600, 600, 600, 600, 600, 600, 600, 326, 600, 383, 820, 820, 272];
const SEMIBOLD = [236, 559, 600, 513, 600, 558, 350, 545, 588, 276, 276, 562, 294, 888, 588, 563, 600, 600, 393, 499, 374, 588, 524, 819, 544, 524, 502, 559, 559, 563,
  672, 663, 642, 689, 600, 577, 712, 719, 423, 545, 678, 521, 816, 719, 712, 641, 712, 664, 611, 580, 690, 638, 949, 655, 632, 599, 672, 672, 712,
  600, 600, 600, 600, 600, 600, 600, 600, 600, 600, 600, 350, 600, 437, 876, 876, 298];
const measure = (text, kind) => {
  const face = kind === 'home' || kind === 'late' ? SEMIBOLD : REGULAR, size = kind === 'home' || kind === 'name' ? 13 : 11;
  return [...text].reduce((sum, c) => {
    const i = CHARS.indexOf(c);
    if (i < 0) throw new Error('no width for ' + c);
    return sum + face[i];
  }, 0) * size / 1000;
};

/* ── Where a train is ─────────────────────────────────────────────────────── */
const AT = (min) => new Date(Date.UTC(2026, 11, 22, 16, 0) + min * 60000);
const t = (...mins) => mins.map((m) => (m === null ? null : AT(m).getTime()));
const none = () => null, order = [0, 1, 2, 3];
const place = (times, min, states = [], run = none, way = order) => T.locate(times, states, AT(min), run, way);

same('before the first station: due there', place(t(10, 20, 28, 38), 4), { approaching: 0, secs: 360 });
same('halfway between two stations, less the half minute it stands', (() => { const p = place(t(0, 10, 18, 28), 4.75); return [p.from, p.to, +p.f.toFixed(3), p.runSec]; })(), [0, 1, 0.5, 570]);
same('in the last half minute it stands at the next one', place(t(0, 10, 18, 28), 9.7).f, 1);
same('on a two-minute hop it stands a quarter of it', place(t(0, 2, 18, 28), 1.5).f, 1);
same('the other way round, the indices are still the corridor\'s', (() => { const p = place(t(28, 18, 10, 0), 5, [], none, [3, 2, 1, 0]); return [p.from, p.to]; })(), [3, 2]);
same('a station without a time is bridged', (() => { const p = place(t(0, null, 18, 28), 9); return [p.from, p.to]; })(), [0, 2]);
same('at the platform by its state', place(t(0, 10, 18, 28), 9.2, ['', 'ATSTOP']), { at: 1 });
same('... but not by a state from long before', (() => { const p = place(t(0, 10, 18, 28), 12, ['', 'ATSTOP']); return [p.from, p.to]; })(), [1, 2]);
same('boarding is at the platform too', place(t(0, 10, 18, 28), 9.2, ['', 'BOARDING']), { at: 1 });
same('past its last station here: a minute there, then gone', [place(t(0, 10, 18, 28), 28.5), place(t(0, 10, 18, 28), 29.1)], [{ at: 3 }, null]);
const hop = (i, k) => Math.abs(i - k) * 10 * 60000;
same('to a last station that lists no arrivals, on a sibling\'s running time',
  (() => { const p = place(t(null, 30, 20, 10), 34.75, [], hop, [3, 2, 1, 0]); return [p.from, p.to, +p.f.toFixed(3), p.inferred]; })(), [1, 0, 0.5, true]);
same('... and stands there a minute', place(t(null, 30, 20, 10), 40.5, [], hop, [3, 2, 1, 0]), { at: 0 });
same('first known at a later station: on its way there by a sibling\'s running time',
  (() => { const p = place(t(null, 20, 28, 38), 15, [], hop); return [p.from, p.to, p.inferred]; })(), [0, 1, true]);
same('nothing known, nowhere', place([null, null, null, null], 5), null);

all('a train is on the way its bearing points', [[0, 0, true], [10, 350, true], [350, 10, true], [89, 0, true], [91, 0, false], [180, 0, false], [270, 0, false], [200, 10, false]],
  ([b, seg, want]) => T.runsForward(b, seg) === want);
ok('without a bearing it is taken to run forward', T.runsForward(null, 0) && T.runsForward(90, undefined));
const near = (a, b, tol) => Math.abs(a - b) <= tol;
ok('Uppsala C to Knivsta is 16.5 km', near(T.kmBetween({ lat: 59.8573, lon: 17.6485 }, { lat: 59.7259, lon: 17.7869 }), 16.5, 0.1));
ok('the rails, up to 2.0 km from the line as it is drawn, are within reach of it, and the way round by Märsta, up to 3.5 km, is not', T.GPS_CORRIDOR_KM > 2.0 && T.GPS_CORRIDOR_KM < 3.4, T.GPS_CORRIDOR_KM);

/* ── The two stretches, as the pages give them ────────────────────────────── */
function lineOf(page) {
  const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
  const from = html.indexOf('{', html.indexOf('KVOT_SL.mountBoard('));
  const cfg = new Function('return (' + html.slice(from, html.indexOf('\n  });', from)) + '\n  })')();
  const at = [0];
  cfg.corridor.forEach((s, i) => { if (i) at.push(at[i - 1] + T.kmBetween(cfg.corridor[i - 1], s)); });
  const span = at[at.length - 1];
  return { page, cfg, km: at, line: {
    stations: cfg.corridor.map((s, i) => ({ name: s.name, at: at[i] / span, terminus: !!s.terminus })),
    home: cfg.corridor.findIndex((s) => s.siteId === cfg.siteId), oneWay: !!cfg.oneWay, far: cfg.toName, near: cfg.fromName,
    branches: cfg.branches.map((b) => ({ line: b.line, joins: b.before !== undefined, place: b.from || b.towards, index: cfg.corridor.findIndex((s) => s.siteId === (b.before ?? b.after)) })),
  } };
}
const LINES = ['uppsala.html', 'solna.html'].map(lineOf);
same('the pages\' own stations are the first and the middle one', LINES.map((l) => l.line.home), [0, 2]);

/* The words that do not move, as boxes: 13 px and 11 px text, a cap height over the line and a descender under it. */
function words(plan) {
  const box = (t, kind, size) => {
    const w = measure(t.text, kind), x = t.anchor === 'end' ? t.x - w : t.anchor === 'start' ? t.x : t.x - w / 2;
    return { text: t.text, l: x, r: x + w, t: t.y - size * 0.78, b: t.y + size * 0.24 };
  };
  return [...plan.names.map((n) => box(n, n.home ? 'home' : 'name', 13)), ...plan.lanes.map((n) => box(n, 'label', 11)), ...plan.branches.map((b) => box(b.caption, 'label', 11))];
}
const overlap = (a, b, air = 0) => a.l < b.r + air && b.l < a.r + air && a.t < b.b && b.t < a.b;
const WIDTHS = Array.from({ length: 720 - 300 + 1 }, (_, i) => 300 + i);
const plans = LINES.flatMap((l) => WIDTHS.map((w) => ({ l, w, p: T.layout(l.line, w, measure) })));
const at = (c, more) => `${c.l.page} at ${c.w} px${more ? ': ' + more : ''}`;

all('no two words touch, at any width', plans, (c) => {
  const b = words(c.p);
  for (let i = 0; i < b.length; i++) for (let k = i + 1; k < b.length; k++) if (overlap(b[i], b[k], 5)) return at(c, `"${b[i].text}" on "${b[k].text}"`);
  return true;
});
all('every word is inside the panel, with a margin', plans, (c) => {
  const out = words(c.p).find((b) => b.l < 5 || b.r > c.w - 5 || b.t < 0 || b.b > c.p.height);
  return !out || at(c, out.text);
});
all('no word is on a stop, a rail or a stub', plans, (c) => {
  for (const b of words(c.p)) {
    for (const x of c.p.xs) if (b.l < x + 16 && b.r > x - 16 && b.b > c.p.rail - 16 && b.t < c.p.lower + 16) return at(c, b.text + ' on a stop');
    if (b.b > c.p.rail - 3 && b.t < c.p.lower + 3) return at(c, b.text + ' on a rail');
    for (const s of c.p.branches) for (let f = 0; f <= 1; f += 0.05) { const x = s.x + (s.x2 - s.x) * f, y = s.y + (s.y2 - s.y) * f; if (x + 3 > b.l && x - 3 < b.r && y + 3 > b.t && y - 3 < b.b) return at(c, b.text + ' on the stub'); }
  }
  return true;
});
all('where each rail leads is said, from 320 px up', plans.filter((c) => c.w >= 320), (c) => {
  const want = c.l.line.oneWay ? [`to ${c.l.line.far} →`] : [`to ${c.l.line.far} →`, `← to ${c.l.line.near}`];
  return JSON.stringify(c.p.lanes.map((x) => x.text)) === JSON.stringify(want) || at(c, JSON.stringify(c.p.lanes.map((x) => x.text)));
});
all('a name stands over its stop, moved only by the panel\'s edge', plans, (c) => c.p.names.every((n, i) =>
  near(n.x, c.p.xs[i], 0.01) || n.x - n.half < 6.01 || n.x + n.half > c.w - 6.01) || at(c));
all('... and by little', plans, (c) => c.p.names.every((n, i) => Math.abs(n.x - c.p.xs[i]) <= 12) || at(c, c.p.names.map((n, i) => (n.x - c.p.xs[i]).toFixed(1)).join(' ')));
all('the board\'s own station is never the one that gives way', plans, (c) => c.p.names[c.l.line.home].y === 14 || at(c));
all('stations are in order and at least 40 px apart', plans, (c) => c.p.xs.every((x, i) => i === 0 || x - c.p.xs[i - 1] >= 39.99) || at(c, c.p.xs.map(Math.round).join(' ')));
all('and their distances are the real ones, but for those held at 40', plans, (c) => {
  const free = c.p.xs.slice(1).map((x, i) => ({ px: x - c.p.xs[i], km: c.l.km[i + 1] - c.l.km[i] })).filter((g) => g.px > 40.01);
  const scales = free.map((g) => g.px / g.km);
  return Math.max(...scales) - Math.min(...scales) < 0.001 || at(c, scales.map((v) => v.toFixed(3)).join(' '));
});
all('a place along the line falls between its stations', plans, (c) => {
  const s = c.l.line.stations;
  for (let i = 0; i < s.length; i++) if (!near(c.p.px(s[i].at), c.p.xs[i], 0.001)) return at(c, s[i].name);
  for (let i = 1; i < s.length; i++) if (!near(c.p.px((s[i].at + s[i - 1].at) / 2), (c.p.xs[i] + c.p.xs[i - 1]) / 2, 0.001)) return at(c, 'before ' + s[i].name);
  return true;
});
all('the rail ends at a terminus and runs out of the picture elsewhere', plans, (c) => {
  const s = c.l.line.stations, z = s.length - 1;
  return c.p.railFrom === (s[0].terminus ? c.p.xs[0] : 0) && c.p.railTo === (s[z].terminus ? c.p.xs[z] : c.w);
});
ok('Uppsala C is one', LINES[0].line.stations[0].terminus && !LINES[1].line.stations.some((s) => s.terminus));
all('the stub ends inside the drawing, room for a chip on its end', plans, (c) => c.p.branches.every((b) => b.x2 > 14 && b.x2 < c.w - 14 && b.y2 + 10 <= c.p.height) || at(c));
all('a two-way board is 156 px high and a one-way board 120', plans, (c) => c.p.height === (c.l.line.oneWay ? 120 : 156) || at(c, c.p.height));
same('a board of one station has a drawing too', (() => { const p = T.layout({ stations: [{ name: 'Solna', at: 0 }], home: 0, oneWay: true, branches: [], far: 'Uppsala C', near: 'Solna' }, 360, measure); return [p.xs.length, p.names.length, p.branches.length]; })(), [1, 1, 0]);

/* ── Which train where ────────────────────────────────────────────────────── */
let seed = 20261222;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const base = (forward, more) => Object.assign({ key: String(seed), line: pick(['40', '41', '43']), forward, delay: 0, punctual: 'ontime', kmh: null, about: false, standing: false, due: null }, more);
/* What one train can be: running, standing, waiting at an end, starting at its
   terminus, on a stub; on time, late, early or cancelled. */
function scene(l, crowd) {
  const trains = [], ways = l.line.oneWay ? [true] : [true, false];
  for (const forward of ways) {
    for (let i = 0, n = Math.floor(rnd() * (crowd + 1)); i < n; i++) {
      const kind = pick(['ontime', 'ontime', 'late', 'early', 'cancel', 'unknown']), standing = rnd() < 0.25;
      trains.push(base(forward, { u: rnd() < 0.2 ? pick(l.line.stations).at : rnd(), punctual: kind, delay: kind === 'late' ? 2 + Math.floor(rnd() * 20) : kind === 'early' ? -2 : 0,
        standing, kmh: standing || rnd() < 0.3 ? null : 25 + Math.floor(rnd() * 140), about: rnd() < 0.4 }));
    }
    const first = forward ? 0 : l.line.stations.length - 1;
    if (first !== l.line.home && !l.line.stations[first].terminus) for (let i = 0, n = Math.floor(rnd() * 5); i < n; i++) trains.push(base(forward, { waits: first, due: Math.floor(rnd() * 1200), punctual: pick(['ontime', 'late', 'cancel']), delay: 4 }));
    if (l.line.stations[first].terminus && rnd() < 0.5) trains.push(base(forward, { u: l.line.stations[first].at, standing: true, due: Math.floor(rnd() * 1200), punctual: pick(['ontime', 'late']), delay: 7 }));
    for (const b of l.line.branches) if (rnd() < 0.4) trains.push(base(forward, { line: b.line, stub: { line: b.line, f: rnd() }, punctual: pick(['ontime', 'late']), delay: 5 }));
  }
  trains.forEach((x, i) => { x.key = 'k' + i; });
  return trains;
}
const scenes = Array.from({ length: 6000 }, (_, i) => {
  const l = LINES[i % 2], w = 320 + Math.floor(rnd() * 400), p = plans.find((c) => c.l === l && c.w === w).p, trains = scene(l, w < 450 ? 3 : 5);
  return { l, w, p, trains, drawn: T.arrange(trains, p, measure) };
});
const lanes = (c) => [true, false].map((f) => c.drawn.filter((x) => x.forward === f && !x.stub).sort((a, b) => a.x - b.x));
const tell = (c, more) => `${c.l.page} at ${c.w} px: ${more}; ${JSON.stringify(c.trains.map((x) => [x.forward, x.u?.toFixed(3), x.waits, x.due, x.punctual, x.stub?.f?.toFixed(2)]))}`;

all('two trains on a rail are never on top of each other', scenes, (c) => {
  for (const lane of lanes(c)) for (let i = 1; i < lane.length; i++) if (lane[i].x - lane[i - 1].x < 27.99) return tell(c, `${lane[i - 1].x.toFixed(1)} and ${lane[i].x.toFixed(1)}`);
  return true;
});
all('nor out of the drawing', scenes, (c) => c.drawn.every((x) => x.x >= 12 && x.x <= c.w - 12) || tell(c, 'outside'));
all('and they keep their order', scenes, (c) => {
  for (const lane of lanes(c)) { const on = lane.filter((x) => x.u != null); for (let i = 1; i < on.length; i++) if (on[i].u < on[i - 1].u - 1e-9) return tell(c, 'changed places'); }
  return true;
});
all('every train on the stretch itself is drawn', scenes, (c) => c.trains.filter((x) => x.u != null).every((x) => c.drawn.some((d) => d.key === x.key)) || tell(c, 'one is missing'));
all('a train alone on its rail is exactly where it is', scenes, (c) => {
  for (const lane of lanes(c)) if (lane.length === 1 && lane[0].u != null && !near(lane[0].x, Math.min(Math.max(c.p.px(lane[0].u), 16), c.w - 16), 0.001)) return tell(c, 'moved');
  return true;
});
const waiting = (c) => c.drawn.filter((x) => x.waits != null);
all('a waiting train stops short of the platform, on the side it comes from', scenes, (c) => waiting(c).every((x) => (x.forward ? x.x + 12 <= c.p.xs[x.waits] - 12 : x.x - 12 >= c.p.xs[x.waits] + 12)) || tell(c, 'on the stop'));
all('the one that comes first is nearest the platform', scenes, (c) => {
  for (const f of [true, false]) { const q = waiting(c).filter((x) => x.forward === f).sort((a, b) => a.due - b.due); for (let i = 1; i < q.length; i++) if (f ? q[i].x >= q[i - 1].x : q[i].x <= q[i - 1].x) return tell(c, 'wrong order'); }
  return true;
});
all('those left out for want of room are the later ones, and one is always there', scenes, (c) => {
  for (const f of [true, false]) {
    const all = c.trains.filter((x) => x.waits != null && x.forward === f).sort((a, b) => a.due - b.due), kept = waiting(c).filter((x) => x.forward === f);
    if (all.length && !kept.length) return tell(c, 'none drawn');
    if (kept.some((k) => all.indexOf(all.find((a) => a.key === k.key)) >= kept.length && all[kept.length - 1].due !== k.due)) return tell(c, 'an earlier one was left out');
  }
  return true;
});
const box = (d) => { const w = measure(d.label.text, d.punctual === 'late' && d.due == null ? 'late' : 'label'); return d.label.anchor === 'start' ? [d.label.x, d.label.x + w] : d.label.anchor === 'end' ? [d.label.x - w, d.label.x] : [d.label.x - w / 2, d.label.x + w / 2]; };
all('what is written at two trains never overlaps', scenes, (c) => {
  const by = [c.drawn.filter((d) => d.label && d.forward && !d.stub), c.drawn.filter((d) => d.label && (!d.forward || d.stub))];
  for (const set of by) for (let i = 0; i < set.length; i++) for (let k = i + 1; k < set.length; k++) {
    if (set[i].stub && set[k].stub) continue;                       // two on one stub: spaced as chips
    const [a, b] = [box(set[i]), box(set[k])];
    if (a[0] < b[1] + 3.9 && b[0] < a[1] + 3.9 && Math.abs(set[i].label.y - set[k].label.y) < 11) return tell(c, `"${set[i].label.text}" on "${set[k].label.text}"`);
  }
  return true;
});
all('... nor leaves the drawing', scenes, (c) => c.drawn.filter((d) => d.label).every((d) => { const [l, r] = box(d); return l >= 0 && r <= c.w; }) || tell(c, 'outside'));
all('... and stays at its own train', scenes, (c) => c.drawn.filter((d) => d.label && !d.stub).every((d) => { const [l, r] = box(d); return d.x >= l - 4 && d.x <= r + 4; }) || tell(c, 'strayed'));

all('... and is the same whoever is on the other rail', scenes, (c) => [true, false].every((f) => {
  const by = (list) => JSON.stringify(list.filter((d) => d.forward === f && !d.stub).map((d) => [d.key, d.label]).sort());
  return by(T.arrange(c.trains.filter((x) => x.forward === f || x.stub), c.p, measure)) === by(c.drawn);
}) || tell(c, 'the other rail was in the way'));

/* Nothing written is right only where there is nothing to say or no room for it. */
const fullest = (x) => {
  if (x.punctual === 'cancel') return null;
  if (x.due != null) return x.due < 60 ? 'now' : Math.floor(x.due / 60) + ' min';
  const speed = x.standing ? '0 km/h' : x.kmh == null ? '' : (x.about ? '~' : '') + x.kmh + ' km/h';
  return x.punctual !== 'late' ? speed || null : `+${x.delay} min` + (speed && !x.standing ? ' · ' + speed : '');
};
let roomy = 0;
all('a train with room around it says all it has to say, over or under its own middle', scenes, (c) => {
  for (const lane of lanes(c)) for (const d of lane) {
    if (d.x < 66 || d.x > c.w - 66 || lane.some((o) => o !== d && Math.abs(o.x - d.x) < 140) || (!d.forward && c.drawn.some((o) => o.stub))) continue;
    roomy++;
    if ((d.label ? d.label.text : null) !== fullest(d) || (d.label && (!near(d.label.x, d.x, 0.001) || d.label.y !== (d.forward ? c.p.above : c.p.below)))) return tell(c, `${JSON.stringify(d.label)}, not ${fullest(d)}`);
  }
  return true;
});
ok('... which was so for some thousands of them', roomy > 2000, roomy);

/* What a position says of the speed: nothing, a number, that it stands, or that nobody knows. */
const speed = (raw) => { const { kmh, standing } = T.speedOf(raw); return standing ? 'stands' : kmh; };
same('a speed is a speed', [92, 92.6, 3].map(speed), [92, 93, 3]);
same('none, or none that is a number, is none', [undefined, null, NaN, '92'].map(speed), [null, null, null, null]);
same('0 and 2 are a train that stands, and so is -1, for one placed without its GPS', [0, 2, -1].map(speed), ['stands', 'stands', 'stands']);
same('1 is a train running without its GPS, at whatever speed', speed(1), null);

/* The words, one train at a time on an empty line. */
const alone = (more, w = 390, l = LINES[0]) => { const d = T.arrange([base(true, Object.assign({ key: 'one' }, more))], T.layout(l.line, w, measure), measure)[0]; return d.label ? d.label.text : null; };
same('a reported speed', alone({ u: 0.5, kmh: 92 }), '92 km/h');
same('an estimated one has a tilde', alone({ u: 0.5, kmh: 92, about: true }), '~92 km/h');
same('a train that stands says so', alone({ u: 0.5, standing: true }), '0 km/h');
same('no speed known, nothing written', alone({ u: 0.5 }), null);
same('late, with its speed', alone({ u: 0.5, kmh: 92, punctual: 'late', delay: 7 }), '+7 min · 92 km/h');
same('late and standing', alone({ u: 0.5, standing: true, punctual: 'late', delay: 7 }), '+7 min');
same('a cancelled one is not running anywhere', alone({ u: 0.5, kmh: 92, punctual: 'cancel' }), null);
same('waiting to leave: minutes counted down, not rounded', [419, 420, 61, 59].map((due) => alone({ u: 0, standing: true, due })), ['6 min', '7 min', '1 min', 'now']);
same('... late or not', alone({ u: 0, standing: true, due: 419, punctual: 'late', delay: 7 }), '6 min');
same('not here yet: the same', T.arrange([base(false, { waits: 3, due: 419 })], T.layout(LINES[0].line, 390, measure), measure)[0].label.text, '6 min');
const pair = (gap, a, b) => T.arrange([base(true, Object.assign({ key: 'a', u: 0.4 }, a)), base(true, Object.assign({ key: 'b', u: 0.4 + gap }, b))], T.layout(LINES[0].line, 390, measure), measure).map((d) => (d.label ? d.label.text : null));
same('close together the late one speaks and the other is silent', pair(0.1, { kmh: 90 }, { kmh: 90, punctual: 'late', delay: 7 }), [null, '+7 min · 90 km/h']);
same('two late ones both say how late, without their speeds', pair(0.1, { kmh: 90, punctual: 'late', delay: 4 }, { kmh: 90, punctual: 'late', delay: 7 }), ['+4 min', '+7 min']);
same('far apart both say all', pair(0.45, { kmh: 90 }, { kmh: 80, about: true }), ['90 km/h', '~80 km/h']);
same('two that meet, one on each rail, both say theirs, right at themselves', T.arrange([base(true, { key: 'a', u: 0.4, kmh: 90 }), base(false, { key: 'b', u: 0.4, kmh: 80 })], T.layout(LINES[0].line, 390, measure), measure).map((d) => [d.label && d.label.text, d.label && +(d.label.x - d.x).toFixed(1)]), [['90 km/h', 0], ['80 km/h', 0]]);
same('of two on time the open one speaks', pair(0.1, { kmh: 90 }, { kmh: 80, marked: true }), [null, '80 km/h']);
same('... but another\'s lateness comes before its speed', pair(0.1, { kmh: 90, marked: true }, { kmh: 80, punctual: 'late', delay: 7 }), [null, '+7 min · 80 km/h']);

/* On a stub. */
const stub = (f, more, l = LINES[0]) => T.arrange([base(true, Object.assign({ line: l.line.branches[0].line, stub: { line: l.line.branches[0].line, f } }, more))], T.layout(l.line, 390, measure), measure)[0];
const P = LINES.map((l) => T.layout(l.line, 390, measure));
same('at the junction it is at the station', [stub(0).x, stub(0).y], [P[0].branches[0].x, P[0].lower]);
same('at the end it is at the end', [stub(1).x, stub(1).y], [P[0].branches[0].x2, P[0].branches[0].y2]);
ok('the 41 comes in from the left, the 43 leaves to the right', P[0].branches[0].x2 < P[0].branches[0].x && P[1].branches[0].x2 > P[1].branches[0].x);
same('late on the stub, it says so on the station\'s side', [stub(0.5, { punctual: 'late', delay: 6 }).label.text, stub(0.5, { punctual: 'late', delay: 6 }).label.anchor, stub(0.5, { punctual: 'late', delay: 6 }, LINES[1]).label.anchor], ['+6 min', 'start', 'end']);
same('two that meet on it: the one nearer the station', T.arrange([0.5, 0.4].map((f, i) => base(!i, { key: 'm' + i, stub: { line: '41', f } })), P[0], measure).map((d) => d.key), ['m1']);

console.log(`${passed} of ${passed + failed.length} passed`);
for (const f of failed) console.log('  FAILED: ' + f.slice(0, 700));
process.exitCode = failed.length ? 1 : 0;
