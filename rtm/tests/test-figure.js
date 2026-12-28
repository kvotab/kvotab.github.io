#!/usr/bin/env node
/* A chart as a figure for a report (rtm/js/rtm-figure.js): what is chosen and what may be, how a chart is laid out by it,
   what is changed for everything round the chart to have its room, and the size that an SVG and a PNG file say they have.
   Each is tried against answers worked out by hand, with a ruler of the test's own -- every letter as wide as half the
   type -- in place of the browser's; the PNG files are made here, and read again part by part.

       node rtm/tests/test-figure.js [-v]
*/
'use strict';

const path = require('path');
const zlib = require('zlib');

const F = require(path.join(__dirname, '..', '..', 'rtm/js/rtm-figure.js'));

const verbose = process.argv.includes('-v');
let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks += 1;
  const good = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${good ? 'ok  ' : 'FAIL'}  ${label}${verbose || !good ? `: ${JSON.stringify(got)}${good ? '' : ` (expected ${JSON.stringify(want)})`}` : ''}`);
  if (!good) failures.push(label);
}
const round = (v, n = 6) => Number(v.toFixed(n));

/* ---------------------------------------------------------------- what is chosen */
const FIRST = { width: 16, height: null, type: 9, dpi: 300, title: false, legend: 'under' };
check('a figure as it is until something is chosen', F.chosen(), FIRST);
check('the same where nothing, or nothing of the kind, was kept', [null, 'x', 7, [], {}].map((v) => JSON.stringify(F.chosen(v)) === JSON.stringify(FIRST)), Array(5).fill(true));
check('the choices as they were kept', F.chosen({ width: 8, height: 6.5, type: 7.5, dpi: 600, title: true, legend: 'top left' }),
  { width: 8, height: 6.5, type: 7.5, dpi: 600, title: true, legend: 'top left' });
check('what was kept and is no choice is as at first, the rest of it kept', F.chosen({ width: '8', height: 2, type: 25, dpi: NaN, title: 'yes', legend: 'toString', more: 1, width2: 3 }), FIRST);
check('the ends of what can be chosen are choices', [F.chosen({ width: 4, height: 3, type: 5, dpi: 72 }), F.chosen({ width: 60, height: 60, type: 24, dpi: 1200 })],
  [{ ...FIRST, width: 4, height: 3, type: 5, dpi: 72 }, { ...FIRST, width: 60, height: 60, type: 24, dpi: 1200 }]);
check('the first choice is one that can be made', ['width', 'type', 'dpi'].every((k) => FIRST[k] >= F.LIMITS[k][0] && FIRST[k] <= F.LIMITS[k][1]) && FIRST.legend in F.LEGENDS);
check('an inch is 2.54 cm and 96 px', [F.px(2.54), F.cm(96), F.px(16)].map((v) => round(v)), [96, 2.54, 604.724409]);

/* ---------------------------------------------------------------- what a chart is of */
const line = (name, more = {}) => ({ type: 'scatter', mode: 'lines', name, x: [1, 2], y: [3, 4], ...more });
{
  const of = (...data) => F.named({ data, layout: {} });
  check('two curves with a name have a legend; one has none, nor have two of which one is put out or has none in it',
    [of(line('A'), line('B')), of(line('A')), of(line('A'), line('B', { visible: 'legendonly' })), of(line('A'), line('B', { showlegend: false }))], [true, false, false, false]);
  check('a map has none, nor a chart that says so', [of({ type: 'heatmap' }, { type: 'contour' }), F.named({ data: [line('A'), line('B')], layout: { showlegend: false } })], [false, false]);
}
check('an axis without its unit', ['time (s)', 'Ca+2 (mol/kgw)', 'SI of Calcite', 'a(H2O)', 'share of the C dissolved (%)', ''].map(F.unitless),
  ['time', 'Ca+2', 'SI of Calcite', 'a(H2O)', 'share of the C dissolved', '']);
{
  const axes = (y, x, more = {}) => F.said({ layout: { xaxis: { title: { text: x } }, yaxis: { title: { text: y } }, ...more } });
  check('what a chart shows, as the page has written it down with it', axes('a', 'b', { meta: { says: 'Ca+2 against time at cell 4 (0.045 m)' } }), 'Ca+2 against time at cell 4 (0.045 m)');
  check('or by its axes, without their units, parted lines or marks', [axes('concentration<br>(mol/kgw)', 'time (d)'), axes('Ca<sup>2+</sup> (mol/kgw)', 'pH')], ['Concentration against time', 'Ca2+ against pH']);
  check('a name keeps its small letter, a word of the page\'s gets its capital', [axes('pH', 'time (s)'), axes('k1', 'step'), axes('share of the C dissolved (%)', 'pH')],
    ['pH against time', 'k1 against step', 'Share of the C dissolved against pH']);
  check('of a chart with no axes, nothing', F.said({ layout: {} }), '');
}

/* ---------------------------------------------------------------- laid out */
const HOW = { width: 600, height: 400, type: 22, face: 'Face', legend: 'under', title: '' };
{
  const x = [1, 2, 3];
  const chart = {
    data: [
      { type: 'scatter', x, y: [0, 1, 0], name: 'A', line: { color: '#123456', width: 2 }, textfont: { size: 10 }, marker: { size: 7, colorbar: { tickfont: { size: 9 }, title: { text: 'Z', font: { size: 11 } } } } },
      { type: 'scatter', name: 'put out', visible: 'legendonly', x, y: [1, 1, 1] },
      { type: 'heatmap', x, y: x, z: [[1]], colorbar: { tickfont: { size: 11 } } },
      { type: 'bar', x, y: x, line: { width: 1 } },
    ],
    layout: {
      font: { size: 11, color: '#222' }, paper_bgcolor: 'rgba(0,0,0,0)', hovermode: 'x unified', autosize: true, meta: { says: 'x', font: { size: 3 } },
      margin: { l: 70, r: 20, t: 14, b: 48 }, legend: { orientation: 'h', y: -0.18, font: { size: 10 } },
      xaxis: { title: { text: 'time (s)', font: { size: 11 } }, range: [0, 3] }, yaxis: { title: { text: 'c' }, automargin: false, tickfont: { size: 8 } },
      annotations: [{ text: 'N', x: 1, y: 2, font: { size: 5, color: '#333' } }],
    },
  };
  const before = JSON.stringify(chart);
  const { data, layout } = F.laid(chart, HOW);
  check('a figure has its size, on white, its type in its own face, and no hover', [layout.width, layout.height, layout.autosize, layout.paper_bgcolor, layout.font, layout.hovermode],
    [600, 400, false, '#ffffff', { size: 22, color: '#222', family: 'Face' }, false]);
  check('every size of type in it goes with that of the axes, twice the page\'s here',
    [layout.xaxis.title.font.size, layout.yaxis.tickfont.size, layout.annotations[0].font, data[0].textfont.size, data[0].marker.colorbar.tickfont.size, data[0].marker.colorbar.title.font.size, data[1].colorbar.tickfont.size],
    [22, 16, { size: 10, color: '#333' }, 20, 18, 22, 22]);
  check('what is drawn, and what the chart is known by, is the very same', [data[0].x === x, data[0].marker.size, data[0].line.width, layout.xaxis.range, layout.meta], [true, 7, 2, [0, 3], { says: 'x', font: { size: 3 } }]);
  check('a curve put out is not in it', data.map((t) => t.name || t.type), ['A', 'heatmap', 'bar']);
  check('a curve is drawn through every one of its points', [data[0].line, data[2].line], [{ color: '#123456', width: 2, simplify: false }, { width: 1 }]);
  check('numbers and titles along every axis ask for their room', [layout.xaxis.automargin, layout.yaxis.automargin, layout.xaxis.title.standoff], [true, true, 17]);
  check('the chart it is of stays as it is', JSON.stringify(chart), before);
  const legend = (where) => F.laid(chart, { ...HOW, legend: where }).layout;
  check('the legend under the chart, from its left end, off the picture\'s foot', legend('under').legend, { orientation: 'h', font: { size: 22 }, x: 0, xanchor: 'left', yref: 'container', y: 0, yanchor: 'bottom' });
  check('beside it, a curve under the other', legend('beside').legend, { orientation: 'v', font: { size: 22 }, xref: 'container', x: 1, xanchor: 'right', y: 1, yanchor: 'top' });
  check('in a corner of it', ['top right', 'bottom left'].map((w) => { const { x: at, xanchor, y, yanchor, orientation } = legend(w).legend; return [at, xanchor, y, yanchor, orientation]; }),
    [[0.99, 'right', 0.99, 'top', 'v'], [0.01, 'left', 0.01, 'bottom', 'v']]);
  check('or nowhere', [legend('none').showlegend, 'showlegend' in legend('under')], [false, false]);
  check('every place that can be chosen is one', Object.keys(F.LEGENDS).filter((w) => !legend(w).legend.orientation), []);
  const { title, margin } = F.laid(chart, { ...HOW, title: 'Two<br>lines' }).layout;
  check('  the first of several lines as far from the top as a single one', [title.pad.t, F.laid(chart, { ...HOW, title: 'One' }).layout.title.pad.t], [15 + Math.round(0.7 * 24.2), 15]);
  check('its title over it, from the left, a little larger', [title.text, round(title.font.size), title.x, title.y, title.yanchor], ['Two<br>lines', 24.2, 0, 1, 'top']);
  check('  with room for its two lines, 1.3 times its size each, and half a line under them', [margin.t - layout.margin.t, Math.round(24.2 * (2 * 1.3 + 0.5))], [75, 75]);
  check('and none where none is asked for', [layout.title, layout.margin], [{ text: '' }, { l: 15, r: 15, t: 15, b: 15, pad: 0 }]);
}

/* ---------------------------------------------------------------- long words */
// A letter as wide as half the type: ten letters of a size of 10 are 50 px.
const wide = (size) => (text) => (text.length * size) / 2;
check('a text is parted where a line would be too wide', F.wrapped('one two three four', 40, wide(10)), 'one two<br>three<br>four');
check('one that fits stays on its line, and what was parted before is parted anew', [F.wrapped('one two', 40, wide(10)), F.wrapped('one<br>two', 40, wide(10))], ['one two', 'one two']);
check('a word wider than the room is on a line of its own, whole', F.wrapped('a concentrationally b', 40, wide(10)), 'a<br>concentrationally<br>b');
check('marks are no letters, and no place to part a line at', F.wrapped('Ca<sup class="x y">2+</sup> and CO<sub>3</sub>', 45, wide(10)), 'Ca<sup class="x y">2+</sup> and<br>CO<sub>3</sub>');
check('nothing is nothing', F.wrapped('', 40, wide(10)), '');

/* ---------------------------------------------------------------- names written in a map */
{
  const frame = { l: 0, r: 100, t: 0, b: 100 };
  const name = (l, t, mine = () => true) => ({ box: { l, r: l + 30, t, b: t + 10 }, mine });
  check('names whole and clear of each other stay', F.apart([name(5, 5), name(40, 5), name(5, 40)], frame), [[0, 0], [0, 0], [0, 0]]);
  check('one past the edge comes in: from the left, the right, the top and the foot', F.apart([name(-8, 20), name(80, 20), name(40, -4), name(40, 95)], frame), [[8, 0], [-10, 0], [0, -4], [0, 5]]);
  const moved = F.apart([name(40, 40), name(45, 44)], frame);
  check('one over another is moved off it, up or down by half its height at a time', moved, [[0, 0], [0, -10]]);
  check('but not off the field it is the name of', F.apart([name(40, 40), name(45, 44, (b) => b.t <= 44)], frame), [[0, 0], [0, 15]]);
  check('and one with no such place stays', F.apart([name(40, 40), name(45, 44, (b) => Math.abs(b.t - 44) < 4)], frame), [[0, 0], [0, 0]]);
}

/* ---------------------------------------------------------------- room for everything */
{
  const chart = (over = {}, data = [line('A')]) => ({ data, layout: { width: 600, height: 400, margin: { l: 10, r: 10, t: 10, b: 10 }, xaxis: { title: { text: 'time (s)', font: { size: 10 } } }, yaxis: {}, ...over } });
  const seen = (over = {}) => ({ size: { l: 50, r: 10, t: 10, b: 40, w: 540, h: 312 }, past: { l: 0, r: 0, t: 0, b: 0 },
    axes: { xaxis: { length: 540, log: null, names: null }, yaxis: { length: 312, log: null, names: null } }, legend: null, fields: null, over: false, ...over });
  const want = { given: 0, area: 312, type: 10, wide };
  check('a figure with its room is done', F.fitted(chart(), seen(), want), { chart: null, short: '' });
  const taller = F.fitted(chart(), seen({ size: { ...seen().size, h: 250 } }), want);
  check('what stands round the chart takes nothing from it: the figure is so much higher', [taller.chart.layout.height, taller.short], [462, '']);
  const locked = { xaxis: { range: [0, 2] }, yaxis: { range: [0, 1.5], scaleanchor: 'x' } };
  check('a chart whose shape is given is as high as its width makes it, up to four fifths of the figure', [F.shape(locked), F.fitted(chart(locked), seen(), want).chart.layout.height,
    F.fitted(chart({ ...locked, yaxis: { range: [0, 6], scaleanchor: 'x' } }), seen(), want).chart.layout.height], [0.75, 400 + 0.75 * 540 - 312, 400 + 0.8 * 600 - 312]);
  check('  half as high where it has half the width; and one with no such axes has any shape', [F.shape({ ...locked, xaxis: { range: [0, 2], domain: [0.5, 1] } }), F.shape({ xaxis: { range: [0, 2] }, yaxis: { range: [0, 1] } }), F.shape({ yaxis: { scaleanchor: 'x' } })], [0.375, 0, 0]);
  check('unless its height is chosen', F.fitted(chart(), seen({ size: { ...seen().size, h: 250 } }), { ...want, given: 400 }), { chart: null, short: '' });
  const past = F.fitted(chart(), seen({ past: { l: 0, r: 7.2, t: 0.4, b: 0 } }), want).chart.layout.margin;
  check('words that reach past an edge get a margin there', past, { l: 10, r: 20, t: 10, b: 10 });
  check('  once the figure has its height, and not before', F.fitted(chart(), seen({ size: { ...seen().size, h: 58 }, past: { l: 0, r: 0, t: 103, b: 0 } }), want).chart.layout.margin.t, 10);
  // A chart 113 px high in letters of 27: what its words ask for would leave it 28 px less than nothing.
  const low = F.fitted(chart(), seen({ size: { l: 71, r: 19, t: 14, b: 69, w: 212, h: 30 }, past: { l: 7, r: 0, t: 57, b: 4 } }), { ...want, given: 113, type: 26.7 });
  check('  as far as it leaves the chart a line\'s height, and it is said that there is no more', [low.chart.layout.margin, low.short], [{ l: 80, r: 10, t: 17, b: 10 }, 'chart']);
  check('words over one another are said, the figure being as it is', F.fitted(chart(), seen({ over: true }), want), { chart: null, short: 'words' });

  const long = F.fitted(chart({ yaxis: { title: { text: 'a title that is very much longer than its axis', font: { size: 10 } } } }), seen({ axes: { yaxis: { length: 100, log: null, names: null } } }), want);
  check('a title longer than its axis is on as many lines as it takes', long.chart.layout.yaxis.title.text, 'a title that is very<br>much longer than its<br>axis');

  const logs = (from, to, axis = 'yaxis', length = 312) => F.fitted(chart({ [axis]: { tickfont: { size: 10 }, gridcolor: '#ddd' } }), seen({ axes: { [axis]: { length, log: [from, to], names: null } } }), want).chart;
  const four = logs(-6, -2).layout.yaxis;
  check('a log axis has its powers of ten, in the type\'s own size, and a mark for each number between', [four.dtick, four.tickfont, four.minor], [1, { size: 8 }, { dtick: 'D1', ticks: 'outside', ticklen: 2.5, tickcolor: '#ddd' }]);
  const forty = logs(-40, 0).layout.yaxis;
  check('every third of them where there are too many, and no marks between', [forty.dtick, 'minor' in forty], [3, false]);
  check('those along the foot take more room: 40 px each', logs(0, 20, 'xaxis', 540).layout.xaxis.dtick, 2);
  const two10 = logs(-3.4, -2).layout.yaxis;
  check('one of hardly two powers of ten has 2 and 5 of each as well, all of one size', [two10.tickmode, two10.tickvals, two10.ticktext, two10.tickfont, 'dtick' in two10], ['array', [5e-4, 1e-3, 2e-3, 5e-3, 1e-2], ['5×10<sup>−4</sup>', '10<sup>−3</sup>', '2×10<sup>−3</sup>', '5×10<sup>−3</sup>', '10<sup>−2</sup>'], { size: 10 }, false]);
  check('  written out where they are no longer than that', F.logTicks(2.8, 4.7, 5), { tickvals: [1000, 2000, 5000, 10000, 20000, 50000], ticktext: ['1,000', '2,000', '5,000', '10,000', '20,000', '50,000'] });
  check('  or are small and short', F.logTicks(-2, -1, 3).ticktext, ['0.01', '0.02', '0.05', '0.1']);
  check('  and its powers alone where there is no room for more', [logs(2.8, 4.7, 'xaxis', 200).layout.xaxis.dtick, 'tickvals' in logs(2.8, 4.7, 'xaxis', 200).layout.xaxis], [1, false]);
  check('one of less than a power of ten keeps the numbers it has', logs(-3, -2.1), null);
  check('and one that has them does not get them again', [{ dtick: 1 }, { tickvals: [1] }].map((yaxis) => F.fitted(chart({ yaxis }), seen({ axes: { yaxis: { length: 312, log: [0, 4], names: null } } }), want).chart), [null, null]);

  const short = 'Calcite';
  const wordy = 'the exchange of sodium for calcium on the clay in the rock';
  const names = F.fitted(chart(), seen({ axes: { yaxis: { length: 312, log: null, names: [short, wordy] } } }), want).chart.layout.yaxis.labelalias;
  check('a name at an axis wider than two fifths of the figure is on two lines, the others as they are', names, { [wordy]: 'the exchange of sodium for calcium on the clay<br>in the rock' });

  const two = [line('a curve with a name that goes on and on and on, further than the chart is wide, of which there are some'), line('B')];
  const under = F.fitted(chart({ legend: { orientation: 'h' } }, two), seen({ legend: { height: 20, shown: 20 } }), want);
  check('a name in the legend is parted at the chart\'s width, less the sample of its curve', under.chart.data.map((t) => t.name),
    ['a curve with a name that goes on and on and on, further than the chart is wide, of which there are<br>some', 'B']);
  const beside = F.fitted(chart({ legend: { orientation: 'v' } }, two), seen({ legend: { height: 20, shown: 20 } }), want);
  check('beside the chart at two fifths of the figure\'s', beside.chart.data[0].name, 'a curve with a name that goes on and on<br>and on, further than the chart is wide,<br>of which there are some');
  const cutUnder = F.fitted(chart({ legend: { orientation: 'h' } }, [line('A'), line('B')]), seen({ legend: { height: 180, shown: 150 } }), want);
  check('a legend under the chart that is cut makes the figure higher by what is cut', [cutUnder.chart.layout.height, cutUnder.short], [430, 'legend']);
  const cutBeside = F.fitted(chart({ legend: { orientation: 'v' } }, [line('A'), line('B')]), seen({ legend: { height: 350, shown: 312 } }), want);
  check('one beside it makes the chart as high as itself', [cutBeside.chart.layout.height, cutBeside.short], [439, 'legend']);
  check('at a height that is chosen there is no more to do, and it is said', F.fitted(chart({ legend: { orientation: 'h' } }, [line('A'), line('B')]), seen({ legend: { height: 180, shown: 150 } }), { ...want, given: 400 }), { chart: null, short: 'legend' });
  check('so it is where there is no room left for the chart', [F.fitted(chart(), seen({ size: { l: 1, r: 1, t: 1, b: 1, w: 540, h: 29 } }), { ...want, given: 100 }).short,
    F.fitted(chart(), seen({ size: { l: 1, r: 1, t: 1, b: 1, w: 59, h: 300 } }), { ...want, given: 100 }).short], ['chart', 'chart']);

  const at = { l: 0, r: 100, t: 0, b: 100 };
  const map = chart({ annotations: [{ text: 'a note' }, { text: 'Fe', xshift: 3 }, { text: 'FeOH' }] });
  const nameAt = (index, l, t) => ({ at: index, mine: () => true, box: { l, r: l + 30, t, b: t + 10 } });
  const { annotations } = F.fitted(map, seen({ fields: { frame: at, names: [nameAt(1, -8, 20), nameAt(2, 40, 40)] } }), want).chart.layout;
  check('a name in a map is moved from where it is', annotations, [{ text: 'a note' }, { text: 'Fe', xshift: 11, yshift: 0 }, { text: 'FeOH', xshift: 0, yshift: 0 }]);
  check('and the chart given stays as it was', map.layout.annotations[1], { text: 'Fe', xshift: 3 });
}

/* ---------------------------------------------------------------- the files */
{
  const svg = '<svg class="main-svg" xmlns="http://www.w3.org/2000/svg" width="605" height="378" viewBox="0 0 605 378"><rect width="605" height="378"/></svg>';
  check('an SVG says its size in mm, and its parts keep theirs', F.sized(svg, 604.7244, 378),
    '<svg class="main-svg" xmlns="http://www.w3.org/2000/svg" width="160mm" height="100.01mm" viewBox="0 0 605 378"><rect width="605" height="378"/></svg>');
  check('the dots of a PNG: 16 cm at 300 to an inch', [F.dots(F.px(16), 300), F.dots(96, 72), F.dots(0, 300)], [1890, 72, 0]);

  const part = (kind, bytes) => {
    const out = Buffer.alloc(12 + bytes.length);
    out.writeUInt32BE(bytes.length, 0);
    out.write(kind, 4, 'latin1');
    bytes.copy(out, 8);
    out.writeUInt32BE(zlib.crc32(out.subarray(4, 8 + bytes.length)), 8 + bytes.length);
    return out;
  };
  const head = Buffer.from([0, 0, 0, 2, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
  const image = zlib.deflateSync(Buffer.from([0, 255, 0, 0, 0, 0, 255]));
  const sign = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const file = (...more) => new Uint8Array(Buffer.concat([sign, part('IHDR', head), ...more, part('IDAT', image), part('IEND', Buffer.alloc(0))]));
  const read = (png) => {
    const b = Buffer.from(png);
    const out = [];
    for (let at = 8; at < b.length;) {
      const n = b.readUInt32BE(at);
      const bytes = b.subarray(at + 8, at + 8 + n);
      out.push({ kind: b.toString('latin1', at + 4, at + 8), bytes, sound: b.readUInt32BE(at + 8 + n) === zlib.crc32(b.subarray(at + 4, at + 8 + n)) });
      at += 12 + n;
    }
    return out;
  };
  const parts = read(F.withDpi(file(), 300));
  check('a PNG says how large it is, before its image', parts.map((p) => p.kind), ['IHDR', 'pHYs', 'IDAT', 'IEND']);
  const size = parts[1].bytes;
  check('300 dots to an inch are 11 811 to a metre, across and down', [size.length, size.readUInt32BE(0), size.readUInt32BE(4), size[8]], [9, 11811, 11811, 1]);
  check('every part of the file ends with its own check', parts.every((p) => p.sound));
  check('the image is the very one', Buffer.compare(parts[2].bytes, image), 0);
  const twice = read(F.withDpi(F.withDpi(file(part('tEXt', Buffer.from('a\0b'))), 72), 600));
  check('a size said before gives way to it, and what else there is stays', [twice.map((p) => p.kind), twice[1].bytes.readUInt32BE(0)], [['IHDR', 'pHYs', 'tEXt', 'IDAT', 'IEND'], 23622]);
  // As a browser hands it over: a part of a larger buffer.
  const inside = new Uint8Array(500);
  inside.set(file(), 100);
  check('wherever in its buffer the file begins', Buffer.compare(Buffer.from(F.withDpi(inside.subarray(100, 100 + file().length), 300)), Buffer.from(F.withDpi(file(), 300))), 0);
}

console.log(`\n${checks - failures.length} of ${checks} checks passed`);
if (failures.length) { console.log(failures.map((f) => `  ${f}`).join('\n')); process.exitCode = 1; }
