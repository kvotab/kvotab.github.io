#!/usr/bin/env node
/*
  rtm-view.js: what is done to a chart by hand, in its next drawing.

  A part of a chart zoomed in on is to stay while its axes stand for the
  same, and to go when they do not, or when nothing drawn would be in it; a
  curve put out stays out; what the page itself asks of a chart is what the
  whole of it is given back by. test-ui-aids.py's part view proves the same
  in the browser, with Plotly and a mouse.

    node rtm/tests/test-view.js
*/
'use strict';

const path = require('path');

const V = require(path.join(__dirname, '..', 'js/rtm-view.js'));

let checks = 0;
let failed = 0;
function check(label, got, want = true) {
  checks += 1;
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed += 1;
  console.log(`  ${ok ? 'ok ' : 'FAIL'} ${label}${ok ? '' : `\n         got  ${JSON.stringify(got)}\n         want ${JSON.stringify(want)}`}`);
}

/** A chart as Plotly has it once drawn: its axes typed, and what the page left to Plotly ranged. */
function drawn(next) {
  const full = {};
  for (const [a, axis] of Object.entries(next.layout)) {
    if (/^[xy]axis/.test(a)) full[a] = { type: axis.type || (next.data.some((t) => typeof (t[a[0]] || [])[0] === 'string') ? 'category' : 'linear') };
  }
  return { data: next.data, layout: next.layout, full };
}
/** A drawing zoomed in on by hand, each axis named with its two ends, and what is taken of it for the next. */
function zoomedIn(about, data, layout, parts) {
  const view = V.next(null, about, data, layout);
  const chart = drawn(view);
  for (const [a, range] of Object.entries(parts)) {
    chart.layout[a] = { ...chart.layout[a], range, autorange: false };
    V.heard(view, { [`${a}.range[0]`]: range[0], [`${a}.range[1]`]: range[1] });
  }
  return V.took(view, chart);
}
const curve = (name, x, y, more = {}) => ({ name, type: 'scatter', mode: 'lines', x, y, ...more });
const time = (more = {}) => ({ title: { text: 'time (d)' }, type: 'linear', ...more });
const conc = (more = {}) => ({ title: { text: 'concentration' }, type: 'linear', ...more });
const A = curve('A', [0, 1, 2, 3, 4], [1, 0.8, 0.6, 0.4, 0.2]);
const ends = (view, a) => (view.zoomed.has(a) ? view.layout[a].range : 'whole');
const both = (view) => [ends(view, 'xaxis'), ends(view, 'yaxis')];

console.log('Kept while the axes stand for the same');
{
  const hand = zoomedIn('', [A], { xaxis: time(), yaxis: conc() }, { xaxis: [1, 3], yaxis: [0.3, 0.9] });
  const again = (x, y, data = [A], about = '') => both(V.next(hand, about, data, { xaxis: x, yaxis: y }));
  check('drawn again as it was, both axes show the part', again(time(), conc()), [[1, 3], [0.3, 0.9]]);
  check('another title, an axis of something else: that one is whole', again(time({ title: { text: 'time (h)' } }), conc()), ['whole', [0.3, 0.9]]);
  check('  a title said as a text and not as an object is the same title', again(time({ title: 'time (d)' }), conc()), [[1, 3], [0.3, 0.9]]);
  // (From 0.5 to 5: in the part on a log axis as well, where its ends are 2 and 8.)
  const high = [curve('A', [0, 1, 2, 3, 4], [0.5, 1, 2, 3, 5])];
  check('log for linear, the same', [again(time(), conc(), high), again(time(), conc({ type: 'log' }), high)], [[[1, 3], [0.3, 0.9]], [[1, 3], 'whole']]);
  check('a range from the page where it gave none, the same', again(time({ range: [0, 10] }), conc()), ['whole', [0.3, 0.9]]);
  check('no such axis any more: nothing of it', both(V.next(hand, '', [A], { xaxis: time() })), [[1, 3], 'whole']);
  check('nothing done by hand, nothing asked for', both(V.next(null, '', [A], { xaxis: time(), yaxis: conc() })), ['whole', 'whole']);
}
{
  const ranged = (to, more) => ({ xaxis: time(), yaxis: conc({ range: [0, to], ...more }) });
  const hand = (about, more) => zoomedIn(about, [A], ranged(1, more), { yaxis: [0.3, 0.9] });
  check('the same range given by the page: kept', ends(V.next(hand(''), '', [A], ranged(1)), 'yaxis'), [0.3, 0.9]);
  check('  and another: let go, as the page asks to see something else', ends(V.next(hand(''), '', [A], ranged(2)), 'yaxis'), 'whole');
  check('  but not where the page says what the axis is of', ends(V.next(hand('', { uirevision: 'A|B' }), '', [A], ranged(2, { uirevision: 'A|B' })), 'yaxis'), [0.3, 0.9]);
  const said = (title, more) => ({ xaxis: time(), yaxis: conc({ title: { text: title }, range: [0, 2], uirevision: 'A|B', ...more }) });
  check('  whatever its title is then', ends(V.next(hand('', { uirevision: 'A|B' }), '', [A], said('concentration, at 3 h')), 'yaxis'), [0.3, 0.9]);
  const high = [curve('A', [0, 1, 2, 3, 4], [0.5, 1, 2, 3, 5])];
  check('  though log for linear is another axis there too', ends(V.next(hand('', { uirevision: 'A|B' }), '', high, said('concentration', { type: 'log' })), 'yaxis'), 'whole');
  check('  and says the same no longer', ends(V.next(hand('', { uirevision: 'A|B' }), '', [A], ranged(1, { uirevision: 'A|B|C' })), 'yaxis'), 'whole');
  check('  or says it of the whole chart', ends(V.next(hand('piper'), 'piper', [A], ranged(2)), 'yaxis'), [0.3, 0.9]);
  check('  and says another', ends(V.next(hand('piper'), 'durov', [A], ranged(1)), 'yaxis'), 'whole');
  const ticked = (...of) => ({ xaxis: time(), yaxis: conc({ uirevision: of }) });
  const two = zoomedIn('', [A], ticked('A', 'B'), { yaxis: [0.3, 0.9] });
  check('of a list of things, one may be gone', ends(V.next(two, '', [A], ticked('A')), 'yaxis'), [0.3, 0.9]);
  check('  but none have come', ends(V.next(two, '', [A], ticked('A', 'B', 'C')), 'yaxis'), 'whole');
  {
    const fewer = V.next(two, '', [A], ticked('A'));
    check('  and one that went may come back, as it was there when it was zoomed in on', ends(V.next(V.took(fewer, drawn(fewer)), '', [A], ticked('B', 'A')), 'yaxis'), [0.3, 0.9]);
    V.heard(fewer, { 'yaxis.range[0]': 0.4 });
    check('  but not where it was zoomed in on again without it', ends(V.next(V.took(fewer, drawn(fewer)), '', [A], ticked('A', 'B')), 'yaxis'), 'whole');
  }
  check('an empty word for what it is of is a word too', ends(V.next(hand('', { uirevision: '' }), '', [A], ranged(2, { uirevision: '' })), 'yaxis'), [0.3, 0.9]);
}

console.log('\nLet go where nothing would be in sight');
{
  const hand = zoomedIn('', [A], { xaxis: time(), yaxis: conc() }, { xaxis: [1, 3], yaxis: [0.3, 0.9] });
  const with_ = (...data) => both(V.next(hand, '', data, { xaxis: time(), yaxis: conc() }));
  check('a curve gone from the part: the values are whole, the stretch of time stays', with_(curve('A', [0, 1, 2, 3, 4], [5, 5, 5, 5, 5])), [[1, 3], 'whole']);
  check('a run that ends before the part begins: the whole chart', with_(curve('A', [0, 0.1, 0.2], [1, 0.9, 0.8])), ['whole', 'whole']);
  check('one of two curves in it is enough', with_(curve('B', [0, 4], [5, 5]), A), [[1, 3], [0.3, 0.9]]);
  check('one put out is not in sight', both(V.next({ ...hand, out: ['A'] }, '', [curve('B', [0, 4], [5, 5]), A], { xaxis: time(), yaxis: conc() })), [[1, 3], 'whole']);
}
{
  const seen = (t, reach, layout = {}) => V.inSight([t], layout, reach);
  const box = { xaxis: [2, 3], yaxis: [2, 3] };
  check('a point in the part', seen({ type: 'scatter', mode: 'markers', x: [2.5], y: [2.5] }, box));
  check('  beside it, not', seen({ type: 'scatter', mode: 'markers', x: [1, 4], y: [1, 4] }, box), false);
  check('  a line from the one to the other goes through it', seen(curve('', [1, 4], [1, 4]), box));
  check('  not where there is a gap', seen(curve('', [1, 2.5, 4], [1, null, 4]), box), false);
  check('  nor past what cannot be drawn', seen(curve('', [1, 2.5, 4], [1, NaN, 4]), box), false);
  check('only one axis zoomed: the other as far as it goes', [seen(curve('', [0, 9], [0, 0]), { xaxis: [2, 3] }), seen(curve('', [0, 1], [0, 0]), { xaxis: [2, 3] })], [true, false]);
  check('  a curve with no value there is not in it', seen(curve('', [2.2, 2.8], [null, null]), { xaxis: [2, 3] }), false);
  check('ends the other way round are the same part', seen({ type: 'scatter', mode: 'markers', x: [2.5], y: [2.5] }, { xaxis: [3, 2], yaxis: [3, 2] }));
  const log = { yaxis: { type: 'log' } };
  check('on a log axis the ends are powers of ten', [seen(curve('', [0, 1], [1e-4, 1e-4]), { yaxis: [-5, -3] }, log), seen(curve('', [0, 1], [-4, -4]), { yaxis: [-5, -3] }, log),
    seen(curve('', [0, 1], [0, 0]), { yaxis: [-5, -3] }, log)], [true, false, false]);
  check('a curve on the right-hand axis is held to that one', [seen(curve('', [0, 1], [7, 7], { yaxis: 'y2' }), { yaxis: [0, 1] }), seen(curve('', [0, 1], [7, 7], { yaxis: 'y2' }), { yaxis2: [0, 1] })], [true, false]);
  check('names along an axis are no numbers, and no matter', seen(curve('', ['Ca', 'Mg'], [2.5, 9]), { yaxis: [2, 3] }));
  check('a bar reaches from zero to its number', [seen({ type: 'bar', orientation: 'h', x: [5], y: ['k'] }, { xaxis: [2, 3] }), seen({ type: 'bar', orientation: 'h', x: [1], y: ['k'] }, { xaxis: [2, 3] }),
    seen({ type: 'bar', x: [2.5], y: [9] }, box)], [true, false, true]);
  const logBar = (v, ends_) => seen({ type: 'bar', orientation: 'h', x: [v], y: ['k'] }, { xaxis: ends_ }, { xaxis: { type: 'log' } });
  check('  on a log axis from the far end of it', [logBar(1e-3, [-5, -4]), logBar(1e-6, [-5, -4])], [true, false]);
  check('a band stands on others: where it is in height is not known, along it is', [seen(curve('', [0, 9], [0.1, 0.1], { stackgroup: 'one' }), box), seen(curve('', [0, 1], [0.1, 0.1], { stackgroup: 'one' }), box)], [true, false]);
  const map = { type: 'heatmap', x: [0, 1, 2], y: [0, 1, 2], z: [[1, 1, 1], [1, 1, 1], [1, 1, 1]] };
  check('a map is there from its first cell to its last', [seen(map, { xaxis: [0.2, 0.4], yaxis: [1.2, 1.4] }), seen(map, { xaxis: [3, 4] })], [true, false]);
  check('what has no axes is in sight', seen({ type: 'sankey', node: {}, link: {} }, box));
  check('numbers kept in one block of memory are read as well', seen(curve('', Float64Array.of(1, 4), Float64Array.of(1, 4)), box));
}

console.log('\nWhat Plotly says of a zoom');
{
  const view = () => V.next(null, '', [A], { xaxis: time(), yaxis: conc() });
  const after = (...said) => { const v = view(); for (const s of said) V.heard(v, s); return [...v.zoomed.keys()]; };
  const zoom = { 'xaxis.range[0]': 1, 'xaxis.range[1]': 3 };
  check('its two ends one by one: a part', after(zoom), ['xaxis']);
  check('  one end alone, as an axis dragged at its end has it', after({ 'yaxis.range[1]': 3 }), ['yaxis']);
  check('left to Plotly again: whole', after(zoom, { 'xaxis.autorange': true }), []);
  check('both ends at once: the page’s own given back', after(zoom, { 'xaxis.range': [0, 10], 'xaxis.autorange': false }), []);
  check('  and not left to Plotly is no more than that: still a part', after({ ...zoom, 'xaxis.autorange': false }), ['xaxis']);
  check('a chart fitted to its box is neither', [after({ autosize: true }), after(zoom, { autosize: true }), after(undefined)], [[], ['xaxis'], []]);
  check('nor is an axis the page did not lay out', after({ 'xaxis7.range[0]': 1 }), []);
  check('a part carried over is still one', [...V.next(zoomedIn('', [A], { xaxis: time() }, { xaxis: [1, 3] }), '', [A], { xaxis: time() }).zoomed.keys()], ['xaxis']);
}

console.log('\nWhat is kept to give the whole back by');
{
  const hand = zoomedIn('of', [A], { xaxis: time(), yaxis: conc({ range: [0, 1] }) }, { xaxis: [1, 3], yaxis: [0.3, 0.9] });
  const v = V.next(hand, 'of', [A], { xaxis: time(), yaxis: conc({ range: [0, 2] }) });
  check('what the page asks now, not what it asked when it was zoomed', [v.own.xaxis.range, v.own.yaxis.range, ends(v, 'yaxis')], [null, [0, 2], [0.3, 0.9]]);
  check('  and Plotly is to leave the part alone', [v.layout.xaxis.autorange, v.layout.yaxis.autorange], [false, false]);
  // By a name it knows, it would bring the part back by itself where the axis comes to be of the same again, unknown to the page.
  const named = V.next(zoomedIn('', [A], { xaxis: time(), yaxis: conc({ uirevision: 'A' }) }, { yaxis: [0.3, 0.9] }), '', [A], { xaxis: time({ uirevision: '10' }), yaxis: conc({ uirevision: 'A' }) });
  check('  nor is it told what an axis is of, which it would go by in a way of its own', [ends(named, 'yaxis'), 'uirevision' in named.layout.xaxis, 'uirevision' in named.layout.yaxis], [[0.3, 0.9], false, false]);
}
{
  const bars = [{ type: 'bar', orientation: 'h', name: '', x: [1, 2], y: ['Ca', 'Mg'] }];
  const layout = () => ({ xaxis: conc(), yaxis: { title: { text: '' } } });
  const upright = [{ type: 'bar', name: '', x: ['Ca', 'Mg'], y: [1, 2] }];
  const standing = () => ({ xaxis: { title: { text: '' } }, yaxis: conc() });
  check('an axis of names is not kept, and those of numbers with it are, whichever way the bars go',
    both(V.next(zoomedIn('', upright, standing(), { xaxis: [-0.5, 0.5], yaxis: [0, 1.5] }), '', upright, standing())), ['whole', [0, 1.5]]);
  check('  as other names may stand there next', both(V.next(zoomedIn('', bars, layout(), { xaxis: [0, 1.5], yaxis: [-0.5, 0.5] }), '', bars, layout())), [[0, 1.5], 'whole']);
}

console.log('\nCurves put out, the mouse, and surfaces');
{
  const hand = (over) => ({ zoom: {}, out: [], drag: undefined, scenes: {}, ...over });
  const B = curve('B', [0, 1], [0, 1]);
  const shows = (view) => view.data.map((t) => [t.name, t.visible]);
  check('one put out is out', shows(V.next(hand({ out: ['A'] }), '', [A, B], {})), [['A', 'legendonly'], ['B', null]]);
  check('  and one that is not there does no harm', shows(V.next(hand({ out: ['C'] }), '', [A, B], {})), [['A', null], ['B', null]]);
  check('  but not where nothing else would be left', shows(V.next(hand({ out: ['A', 'B'] }), '', [A, B], {})), [['A', null], ['B', null]]);
  check('  nor against what the page says', shows(V.next(hand({ out: ['A'] }), '', [{ ...A, visible: true }, B], {})), [['A', true], ['B', null]]);
  const view = V.next(null, '', [A, B], {});
  check('  taken from the chart as it stands', V.took(view, { data: [{ ...A, visible: 'legendonly' }, B], layout: {}, full: {} }).out, ['A']);
  check('the pan chosen stays', V.next(hand({ drag: 'pan' }), '', [A], { xaxis: time() }).layout.dragmode, 'pan');
  check('  and is not how a surface is moved', 'dragmode' in V.next(hand({ drag: 'pan' }), '', [], { scene: {} }).layout, false);
  const eye = { eye: { x: 2, y: 0, z: 1 } };
  const start = { eye: { x: -1.6, y: -1.6, z: 1 } };
  const turned = V.next(hand({ scenes: { scene: { camera: eye, dragmode: 'orbit' } } }), '', [], { scene: { camera: start }, scene2: { camera: start } }).layout;
  check('a surface is as it was turned, and one that comes beside it too', [turned.scene, turned.scene2], [{ camera: eye, dragmode: 'orbit' }, { camera: eye, dragmode: 'orbit' }]);
  const two = V.next(hand({ scenes: { scene: { camera: eye }, scene2: { camera: start } } }), '', [], { scene: { camera: start }, scene2: { camera: eye } }).layout;
  check('  until it is turned itself', [two.scene.camera, two.scene2.camera], [eye, start]);
}

console.log('\nWhat it is given stays as it is');
{
  const layout = { xaxis: time(), yaxis: conc(), scene: { camera: 1 } };
  const data = [A, curve('B', [0, 1], [0, 1])];
  const was = JSON.stringify([layout, data]);
  V.next({ ...zoomedIn('', [A], { xaxis: time(), yaxis: conc() }, { xaxis: [1, 3] }), out: ['B'], drag: 'pan', scenes: { scene: { camera: 2 } } }, '', data, layout);
  check('the layout and the curves the page hands over are not written in', JSON.stringify([layout, data]) === was);
}

console.log(`\n${checks - failed} of ${checks} checks passed`);
process.exitCode = failed ? 1 : 0;
