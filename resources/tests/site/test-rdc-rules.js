/* rdc.html's rules with no page in them, in Node:

     node resources/tests/site/test-rdc-rules.js

   rdc-find.js     what the search offers for a name being typed, by the ICRP
                   107 list of the page: the ways a nuclide is written, what
                   comes first, and that every nuclide is found by its own name;
   rdc-link.js     the page's addresses: written and read back to the last
                   digit, and what is not an address left alone;
   rdc-route.js    the arrows: every chain of ICRP 107 as the page draws it,
                   each arrow followed point by point past every circle, by a
                   curve worked out again here;
   rdc-picture.js  the chain as an SVG document: what is in it, where, and
                   that nothing in a name or a half-life becomes markup.

   Exit status 0 when every check passes. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..', '..');
const RdcFind = require(path.join(ROOT, 'rdc/js/rdc-find.js'));
const RdcLink = require(path.join(ROOT, 'rdc/js/rdc-link.js'));
const RdcRoute = require(path.join(ROOT, 'rdc/js/rdc-route.js'));
const RdcPicture = require(path.join(ROOT, 'rdc/js/rdc-picture.js'));
const page = vm.createContext({ console, RdcRoute, RE: require(path.join(ROOT, 'rdc/js/rdc-ensdf.js')), ENSDF_CORE: require(path.join(ROOT, 'ensdf/js/ensdf-core.js')) });
for (const file of ['resources/js/rndecaydata.js', 'resources/js/rndatatree.js', 'rdc/js/rdc.js']) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), page, { filename: path.basename(file) });
}
const P = (expr) => vm.runInContext(expr, page);

let pass = 0, fail = 0;
function check(label, got, want = true) {
  const ok = typeof want === 'function' ? want(got) : JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log(`ok    ${label}`); } else { fail++; console.log(`FAIL  ${label}\n      got ${JSON.stringify(got)}${typeof want === 'function' ? '' : `\n      want ${JSON.stringify(want)}`}`); }
}

// ── What the search offers ───────────────────────────────────────────────────
{
  const tree = P('datatree'), names = P('collectRadionuclideNames(datatree)');
  const table = RdcFind.table(tree, (name) => P('plainLife')(P('icrpRn')(name).Halflife));
  const all = (text, limit) => RdcFind.suggest(table, text, limit);
  const offered = (text, limit) => all(text, limit).map((hit) => hit.label);
  const nuclides = (text) => all(text).filter((hit) => hit.category !== 'Element').map((hit) => hit.label);
  const elements = (text) => all(text).filter((hit) => hit.category === 'Element').map((hit) => hit.label);

  for (const text of ['u238', 'U-238', '238U', 'U 238', 'u - 238', '238-u', 'uranium-238', 'Uranium 238', 'U\u2011238', 'U\u2013238']) {
    check(`${JSON.stringify(text)} offers U-238 alone`, offered(text), ['U-238']);
  }
  check('99mTc and Tc-99m are the isomer; Tc-99 may be on its way to either', [offered('99mtc'), offered('tc99m'), offered('tc-99')], [['Tc-99m'], ['Tc-99m'], ['Tc-99', 'Tc-99m']]);
  check('a symbol: its isotopes by mass number, an isomer after its ground state', nuclides('cs').slice(0, 5), ['Cs-121', 'Cs-121m', 'Cs-123', 'Cs-124', 'Cs-125']);
  check('... and only its own: Cs is no Cm, Co or Cf', nuclides('cs').every((n) => n.startsWith('Cs-')));
  check('... C is carbon first, then what begins so', nuclides('c').slice(0, 4), ['C-10', 'C-11', 'C-14', 'Cl-34']);
  check('mass numbers as far as they are typed', [nuclides('cs13').every((n) => /^Cs-13\d/.test(n)), nuclides('cs13').length > 8, nuclides('cs1').length > nuclides('cs13').length], [true, true, true]);
  check('in front of the letters the mass number is whole: 14c is C-14, 1c nothing', [offered('14c'), offered('1c')], [['C-14'], []]);
  check('a mass number alone: those that have it, the lightest element first', nuclides('137').slice(0, 3), ['Xe-137', 'Cs-137', 'Ba-137m']);
  const byName = RdcFind.table([...tree].sort((p, q) => (p.text < q.text ? -1 : 1)), () => '');
  check('... and those it begins after them, whatever order the elements are in',
    [table, byName].map((list) => { const found = RdcFind.suggest(list, '24').map((hit) => hit.label); return [found.indexOf('Na-24') >= 0, found.indexOf('Na-24') < found.indexOf('Pu-240')]; }), [[true, true], [true, true]]);
  check('99m: every isomer of that mass number, 99Mo before them as 99m may be on its way there', [offered('99m')[0], offered('99m').slice(1)], (v) => v[0] === 'Mo-99' && v[1].includes('Tc-99m') && v[1].every((n) => /-99m/.test(n)));
  check('an element\'s symbol: its nuclides, then the element itself', [all('ra')[0].label, all('ra')[0].category, elements('ra')], ['Ra-219', 'Radium', ['Radium', 'Radon']]);
  check('a name being spelled out: the elements before their nuclides', [offered('urani').slice(0, 2), offered('rad').slice(0, 2), offered('tin')[0]], [['Uranium', 'U-227'], ['Radon', 'Radium'], 'Tin']);
  check('the other spellings of a name', ['caesium', 'cesium', 'sulphur', 'sulfur', 'aluminum', 'aluminium'].map((t) => elements(t)), [['Caesium'], ['Caesium'], ['Sulfur'], ['Sulfur'], ['Aluminium'], ['Aluminium']]);
  check('a half-life beside each, none beside an element', [all('u238')[0], all('urani')[0]], [{ label: 'U-238', category: 'Uranium', life: '4.468 By' }, { label: 'Uranium', category: 'Element', life: '' }]);
  check('nothing for nothing, for what no nuclide is called, and for signs', ['', '   ', 'xy', 'u999', '-', '%', 'cs137x', '1234'].map((t) => offered(t).length), Array(8).fill(0));
  check('no more than the most, the elements among them', [all('c').length, elements('c').length > 5, all('c', 12).length, all('', 5).length], [RdcFind.LIMIT, true, 12, 0]);
  check('... and no limit where the whole list is asked for', all('1', Infinity).length, names.filter((n) => /-1/.test(n)).length);
  check('nothing twice', ['99m', 'c', '137', 'ra', 'in'].filter((t) => { const o = all(t).map((h) => `${h.category} ${h.label}`); return new Set(o).size !== o.length; }), []);
  check('every nuclide of the list comes first for its own name, however it is written',
    names.filter((name) => { const [symbol, mass] = name.split('-'); return [name, name.toLowerCase(), symbol + mass, `${symbol} ${mass}`, mass + symbol].some((t) => offered(t)[0] !== name); }), []);
}

// ── Addresses ────────────────────────────────────────────────────────────────
{
  const whole = { name: 'U-238', db: 'ensdf-260901', branches: '0.1', life: '1y', start: { 'U-238': 1, 'Ra-226': 2500 }, until: { value: 1e5, unit: 'year' }, show: 'DCC_ing', at: 1000, log: 'xy' };
  check('an address, every part of it', RdcLink.format(whole), 'U-238;db=ensdf-260901;branches=0.1;life=1y;start=U-238:1,Ra-226:2500;until=100000y;show=DCC_ing;at=1000;log=xy');
  check('... and read back', RdcLink.parse(`#${RdcLink.format(whole)}`), whole);
  check('a nuclide alone', [RdcLink.format({ name: 'Ra-226' }), RdcLink.parse('#Ra-226')], ['Ra-226', { name: 'Ra-226' }]);
  const odd = [0.1 + 0.2, 1 / 3, 6.21e12, 1e21, 1.7976931348623157e308, 5e-324, 123456789012345680000];
  check('amounts and times to the last digit, and no + in them, which some programs make a blank of',
    odd.filter((v) => { const a = RdcLink.format({ name: 'U-238', start: { 'U-238': v }, at: v, until: { value: v, unit: 'day' } }); const b = RdcLink.parse(a); return a.includes('+') || b.start['U-238'] !== v || b.at !== v || b.until.value !== v || b.until.unit !== 'day'; }), []);
  check('the units of the horizon', ['1s', '2min', '3h', '4d', '5y', '6Y'].map((u) => RdcLink.parse(`#C-14;until=${u}`).until),
    [[1, 'second'], [2, 'minute'], [3, 'hour'], [4, 'day'], [5, 'year'], [6, 'year']].map(([value, unit]) => ({ value, unit })));
  check('what a program made of it on the way: written with %', RdcLink.parse(`#${encodeURIComponent(RdcLink.format(whole))}`), whole);
  check('an empty address, and one that is no nuclide', [RdcLink.parse(''), RdcLink.parse('#'), RdcLink.parse('#;db=icrp107'), RdcLink.parse('#help-keys')], [null, null, null, { name: 'help-keys' }]);
  check('parts that say nothing are left out: an amount, a time or a share of nothing or less, or no number',
    ['start=U-238:0', 'start=U-238:-1', 'start=U-238:1e999', 'start=U-238:abc', 'start=nobody:1', 'start=U-238', 'until=0y', 'until=1', 'until=1week', 'until=-1y', 'at=0', 'at=Infinity', 'at=0x10', 'branches=-1', 'branches=all',
      'life=<b>', 'db=other', 'db=ensdf-', 'db=ensdf-../../x', 'show=a b', 'log=z', 'log=', '=1', 'colour=red', 'U-235'].filter((part) => JSON.stringify(RdcLink.parse(`#U-238;${part}`)) !== '{"name":"U-238"}'), []);
  check('... the rest of them is read', RdcLink.parse('#U-238;start=U-238:0,Ra-226:3,x:1;at=x;life=1y'), { name: 'U-238', start: { 'Ra-226': 3 }, life: '1y' });
  const evil = RdcLink.parse('#U-238;start=__proto__:1,constructor:2,Ra-226:3;__proto__=1');
  check('no name of JavaScript\'s own gets in', [Object.keys(evil.start), Object.getPrototypeOf(evil) === Object.prototype, ({}).a], [['Ra-226'], true, undefined]);
  check('a stray % is taken as it is', RdcLink.parse('#100%'), { name: '100%' });
}

// ── Arrows ───────────────────────────────────────────────────────────────────
/* The points of an arrow as cytoscape draws it, close together: a straight
   line, or the curve through its control point, weight of the way along the
   line between the centres and distance beside it. */
function wayOf(a, b, bend) {
  const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
  const q = bend ? { x: a.x + dx * bend.weight - (dy / length) * bend.distance, y: a.y + dy * bend.weight + (dx / length) * bend.distance } : { x: a.x + dx / 2, y: a.y + dy / 2 };
  const points = [];
  for (let i = 0; i <= 400; i++) { const t = i / 400, u = 1 - t; points.push([u * u * a.x + 2 * u * t * q.x + t * t * b.x, u * u * a.y + 2 * u * t * q.y + t * t * b.y]); }
  return points;
}
{
  const circles = [{ id: 'a', x: 0, y: 0, r: 40 }, { id: 'b', x: 400, y: 0, r: 40 }, { id: 'c', x: 200, y: 0, r: 40 }, { id: 'd', x: 200, y: 200, r: 40 }];
  const arrows = [{ id: 'ab', source: 'a', target: 'b' }, { id: 'ac', source: 'a', target: 'c' }, { id: 'ad', source: 'a', target: 'd' }, { id: 'aa', source: 'a', target: 'a' }, { id: 'ax', source: 'a', target: 'x' }];
  const bends = RdcRoute.bends(circles, arrows);
  check('the arrow behind a circle is bent, those with a clear way are not, nor one to itself or to nowhere', [...bends.keys()], ['ab']);
  check('... clear of the circle', Math.min(...wayOf(circles[0], circles[1], bends.get('ab')).map(([x, y]) => Math.hypot(x - 200, y))), (v) => v >= 40 + RdcRoute.ROOM - 0.5);
  check('circles that overlap, and that touch', [RdcRoute.overlapping(circles), RdcRoute.overlapping([{ x: 0, y: 0, r: 40 }, { x: 79, y: 0, r: 40 }]), RdcRoute.overlapping([{ x: 0, y: 0, r: 40 }, { x: 80, y: 0, r: 40 }])], [false, true, false]);
  /* Boxed in by circles on every side: the way is not clear, and it says so. */
  const ring = [];
  for (let i = -8; i <= 8; i++) ring.push({ id: `w${i}`, x: 200, y: i * 78, r: 40 });
  check('... and where no way is clear, it says so', RdcRoute.bends(circles.slice(0, 2).concat(ring), arrows.slice(0, 1)).get('ab').clear, false);
  /* Boxed in on one side only: the way goes by the other, whichever it is. */
  const open = (side) => {
    const wall = ring.filter((c) => c.y * side >= 0);
    const bend = RdcRoute.bends(circles.slice(0, 2).concat(wall), arrows.slice(0, 1)).get('ab');
    const way = wayOf(circles[0], circles[1], bend);
    return [bend.clear, Math.sign(way[200][1]) === -side, wall.every((c) => way.every(([x, y]) => Math.hypot(x - c.x, y - c.y) > c.r))];
  };
  check('a way by the one side that is clear, below or above', [open(1), open(-1)], [[true, true, true], [true, true, true]]);
}
{
  const out = { bent: 0, chains: 0, laidOut: [], touching: [], behind: [], unclear: [] };
  for (const name of P('collectRadionuclideNames(datatree)')) {
    page.__name = name;
    const drawn = P('chainDrawing(icrpRn(__name), icrpRn)');
    const circles = drawn.filter((e) => e.position).map((e) => ({ id: e.data.id, x: e.position.x, y: e.position.y, r: e.data.type === 2 ? 5 : 40 }));
    const arrows = drawn.filter((e) => e.data.source).map((e, i) => ({ id: `e${i}`, source: e.data.source, target: e.data.target }));
    if (RdcRoute.overlapping(circles.filter((c) => c.r === 40))) out.touching.push(name);
    if (JSON.stringify(drawn.map((e) => e.position)) !== JSON.stringify(P('chainElements(icrpRn(__name), icrpRn)').map((e) => e.position)) && !drawn.some((e) => e.data.type === 2)) out.laidOut.push(name);
    const bends = RdcRoute.bends(circles, arrows), at = new Map(circles.map((c) => [c.id, c]));
    out.chains++;
    if (bends.size) out.bent++;
    for (const arrow of arrows) {
      const a = at.get(arrow.source), b = at.get(arrow.target), bend = bends.get(arrow.id);
      if (bend && !bend.clear) out.unclear.push(`${name}: ${arrow.source} to ${arrow.target}`);
      const way = wayOf(a, b, bend).filter(([x, y]) => Math.hypot(x - a.x, y - a.y) > a.r && Math.hypot(x - b.x, y - b.y) > b.r);
      const under = circles.find((c) => c !== a && c !== b && way.some(([x, y]) => Math.hypot(x - c.x, y - c.y) < c.r));
      if (under) out.behind.push(`${name}: ${arrow.source} to ${arrow.target} behind ${under.id}`);
    }
  }
  check('ICRP 107\'s 1,252 chains as the page draws them: no two circles overlap', [out.chains, out.touching], [1252, []]);
  check('... no arrow runs behind a circle that is not its own', out.behind.slice(0, 6), []);
  check('... and every arrow that had to bend found a clear way', out.unclear.slice(0, 6), []);
  check('... some did have to, and some chains were laid out again', [out.bent > 5, out.laidOut.length > 3], [true, true]);
  console.log(`      (${out.bent} chains with a bent arrow; laid out again: ${out.laidOut.join(', ')})`);
}

// ── The picture ──────────────────────────────────────────────────────────────
{
  const measure = (text, size) => text.length * size * 0.5;
  const colours = { paper: '#fff', line: '#000', circle: '#eee', name: '#111', text: '#222', level: '#ff0', levelEdge: '#333' };
  const circle = (x, y, more) => Object.assign({ x, y, r: 40, mass: '238', symbol: 'U', z: 92, life: '4.468 By', level: 0 }, more);
  const model = {
    title: 'Decay chain of <U-238> & "co"', about: 'ICRP 107', measure, colours,
    circles: [circle(0, 0), circle(300, 100, { mass: '209', symbol: 'Bi', z: 83, life: '2.01×10<sup>19</sup> y', level: 0.25 }), circle(300, 300, { level: 1, life: '<script>alert(1)</script>' })],
    arrows: [{ from: { x: 38, y: 13 }, to: { x: 262, y: 87 }, bend: null, label: { x: 150, y: 50 }, lines: ['α', '37% <b>'], dashed: false },
      { from: { x: 0, y: 40 }, to: { x: 260, y: 300 }, bend: { x: 0, y: 400 }, label: { x: 60, y: 260 }, lines: ['SF'], dashed: true }],
  };
  const { svg, width, height } = RdcPicture.draw(model);
  check('an SVG document of its own size', [/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="(-?\d+) (-?\d+) (\d+) (\d+)" width="\3" height="\4"/.test(svg), svg.includes(`width="${width}" height="${height}"`), svg.endsWith('</svg>')], [true, true, true]);
  const [x0, y0, w, h] = /viewBox="([^"]+)"/.exec(svg)[1].split(' ').map(Number);
  check('... that holds every circle with room round it', [x0, y0, x0 + w, y0 + h], (b) => b[0] <= -60 && b[1] <= -60 && b[2] >= 360 && b[3] >= 360 && b[0] > -90 && b[3] < 390);
  check('what it is of and where it is from, as text', [svg.includes('<title>Decay chain of &lt;U-238&gt; &amp; &quot;co&quot;</title>'), svg.includes('<desc>ICRP 107</desc>')], [true, true]);
  check('nothing of a name, a half-life or an arrow\'s text becomes markup', [/<script|<b>/.test(svg), svg.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), svg.includes('37% &lt;b&gt;')], [false, true, true]);
  check('the exponent of a half-life raised and smaller, and what follows back on the line', /2\.01×10<tspan dy="-[\d.]+" font-size="[\d.]+">19<\/tspan><tspan dy="[\d.]+"> y<\/tspan>/.test(svg));
  check('a quarter-full circle: the level over its lowest quarter, with an edge', [svg.includes('<rect x="260" y="120" width="80" height="20" fill="#ff0"/>'), svg.includes('<path d="M260 120h80" stroke="#333"')], [true, true]);
  check('... a full one without, an empty one without a level', [svg.includes('<rect x="260" y="260" width="80" height="80" fill="#ff0"/>'), svg.includes('M260 260h80'), (svg.match(/<clipPath/g) || []).length], [true, false, 2]);
  check('a straight arrow and a bent one, the head where it arrives, fission dashed',
    [/<path d="M38 13L[\d.]+ [\d.]+" fill="none"/.test(svg), /<path d="M0 40Q0 400 [\d.]+ [\d.]+" fill="none" stroke="#000" stroke-dasharray/.test(svg), svg.includes('M262 87L'), svg.includes('M260 300L')], [true, true, true, true]);
  {
    /* Each head: its tip, and from the middle of its other side to the tip the way the line arrives. */
    const heads = [...svg.matchAll(/<path d="M([-\d.]+) ([-\d.]+)L([-\d.]+) ([-\d.]+)L([-\d.]+) ([-\d.]+)Z"/g)].map((m) => m.slice(1).map(Number));
    const turned = heads.map(([x, y, ax, ay, bx, by]) => { const dx = x - (ax + bx) / 2, dy = y - (ay + by) / 2; return [Math.hypot(dx, dy), Math.atan2(dy, dx)]; });
    const want = [Math.atan2(87 - 13, 262 - 38), Math.atan2(300 - 400, 260)];
    check('a head is turned the way its line arrives: along a straight arrow, from the control point of a bent one', turned,
      (t) => t.length === 2 && t.every(([length, angle], i) => Math.abs(length - 8.7) < 0.02 && Math.abs(angle - want[i]) < 0.003));
  }
  check('every colour of it asked for', [...new Set(svg.match(/(?:fill|stroke)="[^"]+"/g).map((c) => c.split('"')[1]))].sort(), ['#000', '#111', '#222', '#333', '#eee', '#ff0', '#fff', 'none'].sort());
  check('tags opened are closed', (() => { const open = []; for (const m of svg.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) { if (m[1]) { if (open.pop() !== m[2]) return `</${m[2]}>`; } else if (!m[4]) open.push(m[2]); } return open; })(), []);
  check('a chain of one', RdcPicture.draw({ ...model, circles: [circle(0, 0)], arrows: [] }), (p) => p.width === 120 && p.height === 120);
}

console.log(`\n${pass} of ${pass + fail} checks pass`);
process.exitCode = fail ? 1 : 0;
