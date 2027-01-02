/* ==========================================================================
   logn/js/logn-chart.js, the chart as what Plotly is given

       node logn/tests/test-chart.mjs

   What is drawn is checked by what it has to be: the PDF's pieces hold the
   share between their ends, the band ends at its percentiles, every curve
   runs across the whole axis, the CDF is that of the model, the bars of a
   data set hold its share, a lognormal is a straight line on the
   probability plot and the data stand at the middle of their steps; and in
   thousands of settings at random there is no number Plotly cannot draw.
   ========================================================================== */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const file = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const page = vm.createContext({});
vm.runInContext(readFileSync(file('../../resources/js/erf.js'), 'utf8'), page, { filename: 'erf.js' });
for (const name of ['logn-number.js', 'logn-model.js', 'logn-chart.js']) vm.runInContext(readFileSync(file(`../js/${name}`), 'utf8'), page, { filename: name });
const { LognModel: M, LognChart: C } = page;

let checks = 0;
const failures = [];
function check(label, ok, detail = '') {
  checks++;
  if (!ok) failures.push(`${label}${detail ? `: ${detail}` : ''}`);
}
const same = (label, got, want) => check(label, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
const near = (label, got, want, tol) => check(label, Math.abs(got - want) <= tol, `${got}, not ${want}`);

const THEME = { paper: '#ffffff', grid: '#dbe0e6', ink: '#161b22', quiet: '#5d6773', data: 'rgba(96,96,96,.25)', font: 'sans-serif' };
const LIMITS = { min: 0.1, max: 99.9, band: true, from: 5, to: 95, line: true, at: 50 };
const data = (values, below = []) => ({ values, below, steps: M.stepCdf(values, below) });
const dist = (letter, mu, sigma, more = {}) => ({ letter, name: letter, colour: '#d77501', mu, sigma, data: null, ...more });
const options = (more = {}) => ({ drawn: [dist('A', 1, 0.6)], axis: 'log', curves: 'both', raw: true, limits: LIMITS, marks: [], unit: '', theme: THEME, width: 800, height: 460, ...more });
const parts = (chart, part, letter = 'A') => chart.data.filter((t) => t.meta.part === part && t.meta.letter === letter);
const area = (t, to = (x) => x) => t.x.slice(1).reduce((sum, x, i) => sum + (to(x) - to(t.x[i])) * (t.y[i] + t.y[i + 1]) / 2, 0);
const order = (chart) => chart.data.map((t) => t.meta.part).join(' ');

/* ---- One distribution -------------------------------------------------------- */

for (const axis of ['log', 'log10', 'linear']) {
  const chart = C.build(options({ axis })), scale = axis === 'log' ? Math.log10 : (x) => x, put = axis === 'log10' ? Math.log10 : (x) => x;
  same(`${axis}: the PDF in three pieces, its line, the CDF and its mark`, order(chart), 'tail band tail cdf reference mark');
  const [left, right] = parts(chart, 'tail'), [band] = parts(chart, 'band'), [cdf] = parts(chart, 'cdf');
  near(`${axis}: the band holds the 90 % between its ends`, area(band, scale), 0.9, 2e-4);
  near(`${axis}: the left tail holds what is below it on the axis`, area(left, scale), axis === 'linear' ? 0.05 : 0.049, 2e-5);
  near(`${axis}: and the right tail`, area(right, scale), 0.049, 2e-4);
  near(`${axis}: the band begins at its percentile`, band.x[0], put(M.percentile(1, 0.6, 5)), 1e-12 * 10);
  near(`${axis}: and ends at the other`, band.x[band.x.length - 1], put(M.percentile(1, 0.6, 95)), 1e-12 * 10);
  check(`${axis}: the pieces meet`, left.x[left.x.length - 1] === band.x[0] && band.x[band.x.length - 1] === right.x[0]);
  const range = chart.layout.xaxis.range.map((v) => (axis === 'log' ? 10 ** v : v));
  near(axis === 'linear' ? 'linear: the axis begins at 0' : `${axis}: the axis begins at P0.1`, range[0], axis === 'linear' ? 0 : put(M.percentile(1, 0.6, 0.1)), 1e-9); near(`${axis}: and ends at P99.9`, range[1], put(M.percentile(1, 0.6, 99.9)), 1e-9);
  check(`${axis}: the CDF is the model's`, cdf.x.every((x, i) => Math.abs(cdf.y[i] - M.below(1, 0.6, axis === 'log10' ? 10 ** x : x)) < 1e-12));
  const [line] = parts(chart, 'reference'), [mark] = parts(chart, 'mark');
  near(`${axis}: the line stands at the median, up to the curve`, line.y[1], axis === 'linear' ? M.lognpdf(1, 0.6, Math.E) : 1 / (Math.sqrt(2 * Math.PI) * 0.6 / Math.LN10), 1e-12);
  same(`${axis}: and is named, with a mark on the CDF`, [line.text, mark.x[0] === line.x[0], mark.y], [['', 'P50'], true, [0.5]]);
}
{
  const none = C.build(options({ limits: { ...LIMITS, band: false, line: false } }));
  same('no band and no line: one PDF, one CDF', order(none), 'pdf cdf');
  near('the PDF holds what is on the axis', area(parts(none, 'pdf')[0], Math.log10), 0.998, 2e-4);
}

/* ---- The frames ----------------------------------------------------------------- */

const layout = (curves, more) => C.build(options({ curves, ...more })).layout;
{
  const both = layout('both');
  check('the PDF stands over the CDF, each with an axis of its own, on one x', both.yaxis.domain[0] > both.yaxis2.domain[1] && both.xaxis.anchor === 'y2' && !both.yaxis2.overlaying);
  const one = layout('one');
  check('in one frame, the CDF has its axis at the right and no lines of its own', one.yaxis2.overlaying === 'y' && one.yaxis2.side === 'right' && one.yaxis2.showgrid === false);
  check('and is dotted', C.build(options({ curves: 'one' })).data.find((t) => t.meta.part === 'cdf').line.dash === 'dot');
  const pdf = C.build(options({ curves: 'pdf' })), cdf = C.build(options({ curves: 'cdf' }));
  same('the PDF alone', [order(pdf), pdf.layout.yaxis2 === undefined], ['tail band tail reference', true]);
  same('the CDF alone, on the left axis', [order(cdf), cdf.layout.yaxis2 === undefined, cdf.data.every((t) => t.yaxis === 'y'), cdf.layout.yaxis.title.text], ['cdf mark', true, true, 'CDF']);
}
{
  const linear = (mu, sigma) => C.build(options({ axis: 'linear', drawn: [dist('A', mu, sigma)] })), wide = linear(1, 0.6), narrow = linear(3, 0.05);
  same('a curve on a linear axis begins at the corner', [parts(wide, 'tail')[0].x[0], parts(wide, 'tail')[0].y[0], parts(wide, 'cdf')[0].x[0], parts(wide, 'cdf')[0].y[0]], [0, 0, 0, 0]);
  near('but the axis does not go to 0 for a distribution far from it', narrow.layout.xaxis.range[0], M.percentile(3, 0.05, 0.1), 1e-9);
  const table = C.table(options({ axis: 'linear', drawn: [dist('A', 1, 0.6)] }));
  same('and at 0 the table of the curves has no density', table.rows[0], [0, 0, 0, 0]);
  same('nor has what is read off there', C.at(options({ axis: 'linear' }), 0).map(({ percent, above, density }) => [percent, above, density])[0], [0, 100, 0]);
}

/* The labels of a logarithmic axis: a power of ten is 10^-5 here. */
{
  const plainly = (text) => text.replace(/^<span style="font-size:125%">(.*)<\/span>$/, '$1').replace(/^10<sup>(−?\d+)<\/sup>$/, '10^$1').replace('−', '-');
  const texts = (from, to, pixels) => C.labelsAlong([Math.log10(from), Math.log10(to)], pixels).ticktext.map(plainly).join(' ');
  for (const [label, from, to, pixels, want] of [
    ['one distribution, on a screen', 0.14, 66, 713, '0.2 0.5 1 2 5 10 20 50'], ['and on a phone', 0.14, 66, 268, '0.2 0.5 1 2 5 10 20 50'],
    ['longer numbers', 0.0014, 0.66, 713, '0.002 0.005 0.01 0.02 0.05 0.1 0.2 0.5'], ['which are fewer on a phone', 0.0014, 0.66, 268, '0.003 0.01 0.03 0.1 0.3'],
    ['little more than a decade, all of them', 0.85, 11, 713, '0.9 1 2 3 4 5 6 7 8 9 10'], ['where there is room', 0.0085, 0.11, 713, '0.01 0.02 0.05 0.1'],
    ['less than a decade, even steps', 1.9, 4.8, 713, '2 2.5 3 3.5 4 4.5'], ['fewer of longer ones', 0.00019, 0.00048, 268, '0.0002 0.0003 0.0004'],
    ['a small part of one', 1.2341, 1.2369, 713, '1.2345 1.235 1.2355 1.236 1.2365'], ['steps of 3 where none of 1, 2 or 5 does', 50600, 145400, 198, '60000 90000 120000'],
    ['0.0001 and more', 0.00011, 0.02, 713, '0.0002 0.0005 0.001 0.002 0.005 0.01 0.02'], ['less than a million', 2100, 900000, 713, '5000 10000 20000 50000 100000 200000 500000'],
    ['past either, one way all along', 0.00002, 0.0012, 713, '2e-5 5e-5 1e-4 2e-4 5e-4 1e-3'], ['also above', 90000, 2.4e6, 713, '1e+5 2e+5 5e+5 1e+6 2e+6'],
    ['many decades, powers', 0.00001, 100, 713, '10^-5 10^-4 10^-3 10^-2 10^-1 1 10 10^2'], ['very many, some of them', 1e-9, 1e9, 268, '10^-5 1 10^5'],
    ['more than a decade, short ones', 0.95, 35, 713, '1 2 3 4 5 6 7 8 9 10 20 30'], ['and longer ones', 0.5, 15, 713, '0.5 1 2 5 10'], ['an axis from a label to a label', 0.1, 10, 713, '0.1 0.2 0.5 1 2 5 10'],
    ['one decade', 1, 10, 713, '1 2 3 4 5 6 7 8 9 10'], ['one decade on a phone', 1, 10, 268, '1 2 5 10'], ['even steps from the first of them', 0.15, 1.4, 713, '0.2 0.4 0.6 0.8 1 1.2 1.4'],
    ['0.0001 itself', 0.0001, 0.02, 713, '0.0001 0.0002 0.0005 0.001 0.002 0.005 0.01 0.02'], ['a million itself', 2e5, 1e6, 713, '2e+5 3e+5 4e+5 5e+5 6e+5 7e+5 8e+5 9e+5 1e+6'],
    ['more than three decades, powers', 3e-8, 1.2e-4, 713, '10^-7 10^-6 10^-5 10^-4'], ['six decades', 0.001, 1000, 713, '10^-3 10^-2 10^-1 1 10 10^2 10^3'],
    ['numbers too long for three decades and more', 0.0002, 1, 500, '10^-3 10^-2 10^-1 1'], ['three and a half on a phone', 0.01, 30, 268, '10^-2 10^-1 1 10'],
    ['steps of 4 where none of 1, 2, 3 or 5 does', 0.0001952, 0.0002054, 200, '0.000196 0.0002 0.000204'], ['hardly any room, one', 2.601e6, 2.797e6, 200, '2.7e+6'],
  ]) same(`the labels of ${label}`, texts(from, to, pixels), want);

  check('powers of ten are all of one size', C.labelsAlong([-5, 5], 713).ticktext.every((text) => text.startsWith('<span style="font-size:125%">1')));

  let seed = 3;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }, bad = {};
  /* 11 px letters are 6.6 px wide; a power's exponent is raised and smaller */
  const wide = (text) => (text.includes('^') ? 17 + 5.5 * (text.length - 3) : 6.6 * text.length);
  for (let k = 0; k < 4000; k++) {
    const decades = 10 ** (random() * 3 - 1.6), lo = random() * 16 - 8, pixels = 190 + random() * 900;
    const { tickvals, ticktext } = C.labelsAlong([lo, lo + decades], pixels), all = ticktext.map(plainly), at = tickvals.map((v) => (Math.log10(v) - lo) / decades * pixels);
    const wrong = (what) => { bad[what] = bad[what] || `${(10 ** lo).toPrecision(4)} to ${(10 ** (lo + decades)).toPrecision(4)} on ${pixels.toFixed(0)} px: ${all.join(' ')}`; };
    if (all.some((text, i) => Number(text.replace(/^10\^/, '1e')) !== tickvals[i])) wrong('stand at another number');
    if (at.some((px, i) => px < 0 || px > pixels || (i && px <= at[i - 1]))) wrong('are not in their order along the axis');
    if (at.some((px, i) => i && px - at[i - 1] - (wide(all[i]) + wide(all[i - 1])) / 2 < 5)) wrong('touch');
    if (at.length && at[at.length - 1] + wide(all[all.length - 1]) / 2 > pixels + 16) wrong('are cut at the right');
    if (all.length < (pixels < 230 ? 1 : pixels < 700 ? 2 : 3)) wrong('are too few');
    if (at.length > pixels / 28) wrong('are too many');
    if (new Set(all.filter((text) => text !== '1' && text !== '10').map((text) => (text.match(/[e^]/) || [''])[0])).size > 1) wrong('are not written one way');
  }
  for (const what of ['stand at another number', 'are not in their order along the axis', 'touch', 'are cut at the right', 'are too few', 'are too many', 'are not written one way']) check(`of 4000 logarithmic axes at random none has labels that ${what}`, !bad[what], bad[what]);
  same('a linear axis has as many as its length has room for', [900, 480, 340, 250].map((width) => ['linear', 'log10'].map((axis) => C.build(options({ axis, width })).layout.xaxis.nticks)), [[9, 9], [7, 7], [5, 5], [4, 5]]);
}
same('the axis is named by the unit', ['log', 'log10', 'linear'].flatMap((axis) => ['', ' mg/L '].map((unit) => layout('both', { axis, unit }).xaxis.title.text)), ['x', 'mg/L', 'log₁₀ x', 'log₁₀(mg/L)', 'x', 'mg/L']);
same('the PDF says of what it is', ['log', 'log10', 'linear'].map((axis) => layout('both', { axis }).yaxis.title.text), ['PDF of log₁₀ x', 'PDF of log₁₀ x', 'PDF']);
same('a colour seen through', [C.withAlpha('#d77501', .22), C.withAlpha('#00ff10', 1)], ['rgba(215,117,1,0.22)', 'rgba(0,255,16,1)']);
check('text is in the page\'s inks, never in a curve\'s colour', !JSON.stringify(layout('both')).includes('#d77501'));
check('every point of a curve is drawn, so that it has no corners', ['both', 'one'].every((curves) => C.build(options({ curves })).data.every((t) => !['tail', 'band', 'cdf'].includes(t.meta.part) || t.line.simplify === false)));
check('nothing pops up from Plotly itself', layout('both').hovermode === false);

/* ---- Several --------------------------------------------------------------------- */

{
  const two = options({ drawn: [dist('A', 0, 0.5), dist('B', 3, 0.2, { colour: '#1b5bb3' })] }), chart = C.build(two);
  const from = M.percentile(0, 0.5, 0.1), to = M.percentile(3, 0.2, 99.9);
  same('the axis covers both', chart.layout.xaxis.range.map((v) => +v.toFixed(9)), [from, to].map((v) => +Math.log10(v).toFixed(9)));
  for (const letter of ['A', 'B']) {
    const [cdf] = parts(chart, 'cdf', letter);
    near(`${letter}'s curve begins where the axis does`, cdf.x[0], from, 1e-12 * from); near(`${letter}'s curve ends where it does`, cdf.x[cdf.x.length - 1], to, 1e-12 * to);
    near(`and ${letter} holds all of itself there`, chart.data.filter((t) => t.meta.letter === letter && ['tail', 'band'].includes(t.meta.part)).reduce((sum, t) => sum + area(t, Math.log10), 0), letter === 'A' ? 0.999 : 0.999, 3e-4);
  }
  check('the lines are not named, the legend is', parts(chart, 'reference').every((t) => t.mode === 'lines'));
  same('no legend of Plotly\'s on the page', [chart.layout.showlegend, chart.data.filter((t) => t.showlegend).length], [false, 0]);
  const picture = C.build({ ...two, legend: true });
  same('in a picture one entry each', picture.data.filter((t) => t.showlegend).map((t) => t.name), ['A', 'B']);
  const withData = C.build({ ...two, legend: true, drawn: [dist('A', 0, 0.5, { data: data([1, 2, 3, 4]), name: 'Kd' })] });
  same('and one for data', withData.data.filter((t) => t.showlegend).map((t) => t.name), ['Kd, data', 'Kd']);
}

/* ---- Data ------------------------------------------------------------------------- */

const NINE = [2, 3, 4, 6, 9, 13, 20, 31, 48];
for (const axis of ['log', 'log10', 'linear']) {
  const scale = axis === 'log' ? Math.log10 : (x) => x;
  const chart = C.build(options({ axis, drawn: [dist('A', 2.2, 1.0, { data: data(NINE) })] }));
  same(`${axis}: bars, steps`, order(chart), 'data tail band tail steps cdf reference mark');
  near(`${axis}: the bars are one together, but for the gaps between them`, area(parts(chart, 'data')[0], scale), 0.94, 1e-9);
  const [steps] = parts(chart, 'steps');
  same(`${axis}: the steps go from 0 to 1`, [steps.y[0], steps.y[1], steps.y[2], steps.y[steps.y.length - 1]].map((v) => +v.toFixed(12)), [0, 0, +(1 / 9).toFixed(12), 1]);
}
{
  const limits = data([4, 6, 9, 13, 20, 31, 48], [3, 3]);
  const chart = C.build(options({ drawn: [dist('A', 2.0, 1.2, { data: limits })] }));
  near('with two of nine below a limit the bars are the other seven', area(parts(chart, 'data')[0], Math.log10), 0.94 * 7 / 9, 1e-9);
  const [steps] = parts(chart, 'steps');
  check('and the steps begin at the first value, two ninths up', steps.x[0] === 4 && Math.abs(steps.y[0] - 2 / 9) < 1e-12, JSON.stringify([steps.x[0], steps.y[0]]));
  const far = C.rangeOf(options({ drawn: [dist('A', 2.0, 0.1, { data: data([1, 7, 900]) })] }));
  same('the axis goes out to the data', far, [1, 900]);
  const without = C.build(options({ raw: false, drawn: [dist('A', 2.0, 0.1, { data: data([1, 7, 900]) })] }));
  check('but not where they are not drawn', !order(without).includes('data') && !order(without).includes('steps') && without.layout.xaxis.range[1] < 1.1);
  const bars = C.histogram(data(Array.from({ length: 400 }, (_, i) => 1 + i)), 'linear');
  same('as many bars as the root of the number', [bars.length, bars.reduce((n, bar) => n + Math.round(bar.height * 400 * (bar.to - bar.from)), 0)], [20, 400]);
  same('fifty at most', C.histogram(data(Array.from({ length: 9000 }, (_, i) => 1 + i)), 'log').length, 50);
  same('no bars where all are the same', C.histogram(data([3, 3, 3]), 'log'), []);
}

{
  /* twenty thousand values are drawn by some thousands of steps */
  const many = Array.from({ length: 20000 }, (_, i) => Math.exp(M.norminv(2, 1, (i + .5) / 20000)));
  const chart = C.build(options({ drawn: [dist('A', 2, 1, { data: data(many) })] })), [steps] = parts(chart, 'steps');
  check('a large data set is drawn by fewer steps', steps.x.length > 3000 && steps.x.length < 5000, String(steps.x.length));
  check('that are on its CDF', steps.x.every((x, i) => i === 0 || i === steps.x.length - 1 || Math.abs(steps.y[i] - M.below(2, 1, x)) < 1e-4));
  check('to its first and last values', steps.x[1] === many[0] && steps.x[steps.x.length - 2] === many[many.length - 1]);
  const [points] = parts(C.build(options({ curves: 'plot', drawn: [dist('A', 2, 1, { data: data(many) })] })), 'points');
  check('and by fewer points on the probability plot, with all of its tails', points.x.length < 2500 && points.x[50] === many[50] && points.x[points.x.length - 51] === many[many.length - 51], String(points.x.length));
}

/* ---- Colours and typed text ---------------------------------------------------------- */

for (const [theme, page] of [['light', '#ffffff'], ['dark', '#0d1015']]) {
  const light = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
  const contrast = (a, b) => (Math.max(light(a), light(b)) + .05) / (Math.min(light(a), light(b)) + .05);
  same(`${theme}: eight colours, all different`, [C.COLOURS[theme].length, new Set(C.COLOURS[theme]).size], [8, 8]);
  check(`${theme}: each 3:1 or more against the page`, C.COLOURS[theme].every((colour) => contrast(colour, page) >= 3), C.COLOURS[theme].map((colour) => contrast(colour, page).toFixed(2)).join(' '));
}
{
  const chart = C.build(options({ unit: '<LOD & up', legend: true, drawn: [dist('A', 0, 1, { name: 'a<b>c' })], marks: [{ name: 'a < 2', x: 2 }] }));
  same('what is typed is text to Plotly', [chart.layout.xaxis.title.text, chart.data.find((t) => t.showlegend).name, chart.layout.annotations[0].text], ['&lt;LOD &amp; up', 'a&lt;b&gt;c', 'a &lt; 2']);
}

/* ---- The probability plot ------------------------------------------------------------ */

{
  const chart = C.build(options({ curves: 'plot', axis: 'linear', drawn: [dist('A', 2.2, 1.0, { data: data(NINE) })] }));
  same('a line and the points, on a logarithmic axis though a linear one is chosen', [order(chart), chart.layout.xaxis.type], ['line points', 'log']);
  const [line] = parts(chart, 'line'), [points] = parts(chart, 'points');
  check('the line is the distribution', line.x.every((x, i) => Math.abs((Math.log(x) - 2.2) / 1.0 - line.y[i]) < 1e-9));
  check('a value stands at the middle of its step', points.x.every((x, i) => x === NINE[i] && Math.abs(points.y[i] - M.zOf(100 * (i + .5) / 9)) < 1e-9));
  same('the axis is in percent', [chart.layout.yaxis.ticktext[0], chart.layout.yaxis.ticktext.includes('50 %'), chart.layout.yaxis.ticktext.slice(-1)[0]], ['0.1 %', true, '99.9 %']);
}

/* ---- No spread, and values the shares are taken at --------------------------------------- */

{
  const flat = C.build(options({ drawn: [dist('A', 0, 0)] }));
  same('a distribution with no spread is a line at its median, and a step', [order(flat), parts(flat, 'spike')[0].x, parts(flat, 'cdf')[0].y], ['spike cdf mark', [1, 1], [0, 0, 1, 1]]);
  same('with some room about it', flat.layout.xaxis.range.map((v) => +(10 ** v).toFixed(6)), [0.8, 1.25]);
  /* a σ past what a double holds: the axis ends where that does, its ends the right way round */
  for (const [mu, sigma] of [[0, 240], [800, 1], [-800, 1], [0, 400]]) for (const axis of ['log', 'log10', 'linear']) for (const curves of ['both', 'plot']) {
    const { data, layout } = C.build(options({ axis, curves, drawn: [dist('A', mu, sigma)] })), [lo, hi] = layout.xaxis.range;
    check(`μ = ${mu}, σ = ${sigma}, ${axis}, ${curves}: an axis from its lower end to its upper`, Number.isFinite(lo) && Number.isFinite(hi) && hi > lo && data.every((t) => t.x.every(Number.isFinite)), JSON.stringify([lo, hi]));
  }
  {
    const [line] = parts(C.build(options({ curves: 'plot', drawn: [dist('A', 690, 10)] })), 'line');
    check('a line that goes past it is drawn as far as the axis', line.x.every(Number.isFinite) && line.x[1] > line.x[0] && line.x[1] >= 1e299, JSON.stringify(line.x));
  }
  same('the line is named by the percentile as it was typed', [99.99999, 0.000012, 50].map((at) => parts(C.build(options({ limits: { ...LIMITS, min: 1e-6, max: 99.999999, at } })), 'reference')[0].text[1]), ['P99.99999', 'P0.000012', 'P50']);
  const marks = [{ name: 'a = 2', x: 2 }, { name: 'b = 900', x: 900 }];
  for (const axis of ['log', 'log10', 'linear']) {
    const { shapes, annotations } = C.build(options({ axis, marks })).layout;
    /* Plotly takes a shape's x on a logarithmic axis as x, a text's as its log10 */
    same(`${axis}: a line at a, none at a b off the axis`, [shapes.map((s) => +s.x0.toFixed(6)), annotations.map((a) => [a.text, +a.x.toFixed(6)])],
      [[axis === 'log10' ? 0.30103 : 2], [['a = 2', axis === 'linear' ? 2 : 0.30103]]]);
  }
}

/* ---- What stands at one x, and the table --------------------------------------------------- */

{
  const two = options({ drawn: [dist('A', 0, 1), dist('B', 1, 0.5)] });
  const got = C.at(two, 2);
  near('the share below 2 of A', got[0].percent, 100 * M.below(0, 1, 2), 1e-12); near('above', got[0].above, 100 * M.above(0, 1, 2), 1e-12);
  near('the density of log10 x', got[1].density, M.lognpdf(1, 0.5, 2) * 2 * Math.LN10, 1e-12);
  near('of x on a linear axis', C.at({ ...two, axis: 'linear' }, 2)[1].density, M.lognpdf(1, 0.5, 2), 1e-12);
  check('a line has no density', C.at(options({ drawn: [dist('A', 0, 0)] }), 2)[0].density === undefined);
  const { header, rows } = C.table(two);
  same('the table\'s heading', header, ['x', 'A: PDF of x', 'A: PDF of log10 x', 'A: CDF', 'B: PDF of x', 'B: PDF of log10 x', 'B: CDF']);
  same('its rows', [rows.length, rows.every((row) => row.length === 7)], [401, true]);
  const [x, pdf, , cdf] = rows[200];
  check('and its numbers', Math.abs(pdf - M.lognpdf(0, 1, x)) < 1e-14 && Math.abs(cdf - M.below(0, 1, x)) < 1e-14 && rows[0][0] < x && x < rows[400][0]);
  near('at even steps of the axis', Math.log10(rows[101][0] / rows[100][0]), Math.log10(rows[301][0] / rows[300][0]), 1e-12);
  near('of a linear one too', C.table({ ...two, axis: 'linear' }).rows[101][0] - C.table({ ...two, axis: 'linear' }).rows[100][0], C.table({ ...two, axis: 'linear' }).rows[301][0] - C.table({ ...two, axis: 'linear' }).rows[300][0], 1e-9);
}

/* ---- Settings at random ---------------------------------------------------------------------- */

{
  let seed = 8;
  const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const any = (list) => list[Math.floor(random() * list.length)];
  const bad = [];
  for (let k = 0; k < 2000; k++) {
    const drawn = [...'ABCDEFGH'].slice(0, 1 + Math.floor(random() * 4)).map((letter) => {
      const values = random() < .4 ? Array.from({ length: 1 + Math.floor(random() * 40) }, () => Math.exp((random() - .5) * 12)) : null;
      const below = values && random() < .5 ? Array.from({ length: 1 + Math.floor(random() * 5) }, () => Math.exp((random() - .5) * 12)) : [];
      return dist(letter, (random() - .5) * 40, any([0, 1e-12, 1e-6, 0.01, random(), random() * 5, 9]), { data: values && data(values, below) });
    });
    const min = any([0.001, 0.1, 5]), max = any([99.999, 99.9, 60]);
    const given = options({ drawn, axis: any(['log', 'log10', 'linear']), curves: any(['both', 'one', 'pdf', 'cdf', 'plot']), raw: random() < .7,
      limits: { min, max, band: random() < .7, from: any([min, 10]), to: any([max, 55]), line: random() < .7, at: any([min, 50, max]) },
      marks: random() < .5 ? [{ name: 'a', x: Math.exp((random() - .5) * 20) }] : [], width: any([340, 900]), legend: random() < .3 });
    const { data: traces, layout: frame } = C.build(given);
    const numbers = traces.flatMap((t) => [...t.x, ...t.y]).concat(frame.xaxis.range, frame.yaxis.range || []);
    if (!numbers.every((v) => typeof v === 'number' && Number.isFinite(v))) bad.push(['a number', k, traces.find((t) => ![...t.x, ...t.y].every(Number.isFinite)) || frame]);
    if (!(frame.xaxis.range[1] > frame.xaxis.range[0])) bad.push(['the axis', k, frame.xaxis.range]);
    if (given.axis === 'log' && !traces.every((t) => t.x.every((x) => x > 0))) bad.push(['x on a logarithmic axis', k]);
    for (const t of traces) if (t.x.length !== t.y.length || ((t.meta.part === 'cdf' || t.meta.part === 'steps') && t.y.some((v, i) => v < 0 || v > 1 || (i && v < t.y[i - 1] - 1e-15)))) bad.push(['a curve', k, t.meta]);
  }
  check('2000 charts at random have nothing in them Plotly cannot draw', bad.length === 0, `${bad.length}: ${JSON.stringify(bad.slice(0, 3)).slice(0, 900)}`);
}

for (const f of failures) console.log(`FAIL  ${f}`);
console.log(`${checks - failures.length} of ${checks} checks passed`);
process.exitCode = failures.length ? 1 : 0;
