/* ==========================================================================
   distributions.html: WORKED EXAMPLES

   Small pieces of work, each a whole set with what there is to see in it: a
   question, the distributions or the data that answer it, and the tab where
   the answer is. Opened, one takes the place of the set there is, as a step
   that Undo takes back; its few lines stand above the tabs while the set is
   the example's, and are the notes of the set.

   The data are made up here: draws from a distribution, by a seed, to so many
   figures as an instrument would give, so that anyone gets the same.

   EXAMPLES has no page in it: tests/test-parts.mjs runs it in Node.
   ========================================================================== */

import { initialState, blankDist } from './state.js';
import { makeDistribution } from './dist.js';
import { drawSample } from './sampling.js';
import { sketch } from './sketch.js';
import { theme } from './chart.js';
import { el } from './dom.js';

/* Made-up measurements: draws of a distribution, to three figures. */
const made = (family, params, n, seed) => Array.from(drawSample(makeDistribution({ family, params }), 'random', n, seed, 'A').values, (v) => +v.toPrecision(3));

/* A set of distributions: each { family, param, values, name, ... } or { kind, ... }. */
function setOf(...parts) {
  const dists = [];
  for (const { family = 'normal', values = null, param = '', ...more } of parts) {
    const d = blankDist(dists, more.kind || 'family', family);
    if (param) d.param = param;
    if (values) d.values = { [d.param]: values };
    dists.push(Object.assign(d, more));
  }
  return dists;
}

const mc = (expr) => ({ expr, n: '20000', seed: '1', scheme: 'lhs', method: 'kde' });

/**
 * The examples: { id, title, words: what it is about, text: what to look
 * at, tab, shapes: what is drawn on its card, make: the parts of a state
 * that are its own }.
 */
export const EXAMPLES = [
  {
    id: 'tails', title: 'Two numbers do not fix a shape', tab: 'chart',
    words: 'A lognormal and a gamma distribution with the same mean and standard deviation, and what sets them apart.',
    shapes: [['lognormal', { mu: Math.log(10), sigma: Math.log(2) }], ['gamma', { k: 1.62, theta: 7.85 }]],
    text: 'The two have the same mean and standard deviation, 12.7 and 10. The upper chart shows how differently their values lie. The lower one, the probability of exceeding x on a logarithmic axis, shows how far apart they are where it often matters: at the 99.9th percentile, marked on both, the lognormal is nearly a third larger.',
    make: () => ({
      dists: setOf(
        { family: 'lognormal', param: 'gm-gsd', values: { gm: '10', gsd: '2' } },
        { family: 'gamma', param: 'mean-sd', values: { mean: '12.7154', sd: '9.98628' } }),
      chart: { top: 'pdf', bottom: 'sf', logyBelow: true, pmin: '0.1', pmax: '99.99', markPct: true, markP: '99.9' },
      stats: { digits: 5, percentiles: '5, 50, 95, 99, 99.9, 99.99' },
    }),
  },
  {
    id: 'limits', title: 'Measurements below a detection limit', tab: 'fit',
    words: 'Concentrations of which three in ten were too low for the instrument, reported as “<0.5”.',
    shapes: [['lognormal', { mu: Math.log(0.8), sigma: Math.log(2.4) }]],
    text: 'Of the 90 samples 27 are known only to be below 0.5. They count in the fit by the probability of lying there, and the lognormal comes out near the one the samples were drawn from: a geometric mean of 0.82 for 0.8, and a geometric SD of 2.43 for 2.4. Leave them out, by the choice beside Limits, and it is 1.28 and 1.83.',
    make: () => ({
      dists: setOf({ family: 'lognormal', param: 'gm-gsd', values: { gm: '0.8', gsd: '2.4' }, name: 'What the samples were drawn from' }),
      fit: { text: ['Concentration', ...made('lognormal', { mu: Math.log(0.8), sigma: Math.log(2.4) }, 90, 8).map((v) => (v < 0.5 ? '<0.5' : String(v)))].join('\n'), plot: 'cdf', plotLogx: true },
    }),
  },
  {
    id: 'product', title: 'A result made of uncertain numbers', tab: 'chart',
    words: 'An intake as concentration times consumption times the share taken up, each uncertain in its own way.',
    shapes: [['normal', { mu: 1.5, sigma: 0.3 }], ['triangular', { a: 0.4, c: 1, b: 2.4 }], ['lognormal', { mu: 0.35, sigma: 0.65 }]],
    text: 'D is drawn from the other three: A * B * C, twenty thousand times. Below the list, with D selected, stands which of the inputs matters most for it; the strip under the chart has its mean and its 95th percentile. Change the spread of A, and D follows.',
    make: () => {
      const dists = setOf(
        { family: 'lognormal', param: 'gm-gsd', values: { gm: '3', gsd: '1.8' }, name: 'Concentration, mg/kg', visible: false },
        { family: 'normal', param: 'mean-cv', values: { mean: '0.4', cv: '0.2' }, name: 'Consumption, kg/day', visible: false },
        { family: 'triangular', values: { a: '0.1', c: '0.3', b: '0.7' }, name: 'Share taken up', visible: false },
        { kind: 'mc', mc: mc('A * B * C'), name: 'Intake, mg/day' });
      return { dists, active: dists[3].id, chart: { top: 'pdf', bottom: 'cdf', markMean: true, markPct: true, markP: '95', xname: 'Intake, mg/day' } };
    },
  },
  {
    id: 'expert', title: 'What an expert can tell', tab: 'fit',
    words: 'Three percentiles instead of data: one in twenty below 2, half below 10, one in twenty above 40.',
    shapes: [['triangular', { a: 2, c: 10, b: 40 }], ['lognormal', { mu: Math.log(10), sigma: 0.86 }]],
    text: 'Each family is brought as near the three percentiles as it can, and they are ranked by how far from them it stays. Several come close to all three, and still differ beyond them: look at the ends of the curves before choosing one. A in the list is a common shortcut, a triangle from 2 to 40 with its top at 10. It has no value beyond the two, and its median is 16 where the expert said 10.',
    make: () => ({
      dists: setOf({ family: 'triangular', values: { a: '2', c: '10', b: '40' }, name: 'A triangle through the three' }),
      fit: { from: 'percentiles', points: '5   2\n50  10\n95  40' },
    }),
  },
  {
    id: 'extremes', title: 'The largest of each year', tab: 'fit',
    words: 'Sixty yearly highest water levels, and the level that is exceeded once in a hundred years.',
    shapes: [['normal', { mu: 97.1, sigma: 26.7 }], ['gev', { mu: 84.7, sigma: 17.1, xi: 0.13 }]],
    text: 'The highest value of a year tends to follow an extreme-value distribution, and the GEV and the Gumbel come first here. Add the best to the distributions, and Calculate has the levels under Percentiles and intervals: the 99th percentile is passed once in a hundred years on average, the 98th once in fifty. A in the list is a normal distribution with the same mean and standard deviation, which puts the hundred-year level 34 cm lower. How sure a fit is, under the plot, shows how far sixty years settle it.',
    make: () => ({
      dists: setOf({ family: 'normal', values: { mu: '97.055', sigma: '26.695' }, name: 'A normal with the same mean and SD' }),
      fit: { text: ['Level, cm', ...made('gev', { mu: 85, sigma: 18, xi: 0.05 }, 60, 27)].join('\n') },
      calc: { pcts: '50, 90, 98, 99, 99.9' },
    }),
  },
  {
    id: 'outliers', title: 'Two populations in one', tab: 'chart',
    words: 'Readings of which one in ten comes from something five times as noisy, against the one normal with the same spread.',
    shapes: [['normal', { mu: 0, sigma: 3.68782 }], ['mix']],
    text: 'C is a mixture: nine tenths of A and one tenth of B. D is the normal distribution with the same mean and standard deviation. In the middle D is too wide, far out much too thin: the lower chart, on a logarithmic axis, has the probability of exceeding each value.',
    make: () => ({
      dists: setOf(
        { family: 'normal', values: { mu: '100', sigma: '2' }, name: 'As it should be', visible: false },
        { family: 'normal', values: { mu: '100', sigma: '10' }, name: 'Disturbed', visible: false },
        { kind: 'mix', mix: { weights: { A: '0.9', B: '0.1' } }, name: 'The two together' },
        { family: 'normal', values: { mu: '100', sigma: '3.68782' }, name: 'One normal' }),
      chart: { top: 'pdf', bottom: 'sf', logyBelow: true, pmin: '0.05', pmax: '99.95' },
    }),
  },
  {
    id: 'counts', title: 'Counts that vary too much', tab: 'fit',
    words: 'Faults per week for two years, more uneven than chance alone would have them.',
    shapes: [['negbinomial', { r: 2.2, p: 0.354 }]],
    text: 'Whole numbers bring up the families for counts. If the faults came one by one, whatever had come before, their number would follow a Poisson distribution, whose variance is its mean; here the variance is three times that. The negative binomial, which lets the rate itself vary, fits; the Poisson, which is A in the list, lies far behind it: it has ten faults or more in one week of a hundred, the data in five of 104.',
    make: () => ({
      dists: setOf({ family: 'poisson', values: { lambda: '4.0288' }, name: 'As if they came one by one' }),
      fit: { text: ['Faults', ...made('negbinomial', { r: 2.5, p: 0.42 }, 104, 2)].join('\n') },
    }),
  },
];

/** The state an example opens with. */
export function exampleState(example) {
  const own = example.make();
  const s = initialState();
  const out = { ...s, dists: own.dists || setOf({ family: 'normal' }), about: { title: example.title, text: example.text } };
  for (const part of ['chart', 'stats', 'fit', 'calc']) if (own[part]) out[part] = { ...s[part], ...own[part] };
  out.active = own.active || out.dists[0].id;
  return out;
}

/** What is drawn on an example's card: specs of distributions, as makeDistribution takes them. */
export function exampleShapes(example) {
  const part = (w, letter, sigma) => ({ w, letter, spec: { family: 'normal', params: { mu: 0, sigma } } });
  return example.shapes.map(([family, params]) => (family === 'mix' ? { family: 'mixture', parts: [part(0.9, 'A', 2), part(0.1, 'B', 10)] } : { family, params }));
}

export function setupExamples(app) {
  const box = document.getElementById('dsExamples');
  let drawnIn = '';       // the colours the cards were drawn in

  function draw() {
    const { series } = theme();
    if (drawnIn === series[0]) return;
    drawnIn = series[0];
    document.getElementById('dsExampleList').replaceChildren(...EXAMPLES.map((x, i) => el('button', { type: 'button', class: 'ds-pick', 'data-on-click': 'ds:exampleOpen', 'data-id': x.id, autofocus: !i },
      el('span', { class: 'ds-pick-shape' }, sketch(exampleShapes(x).map((spec, j, all) => ({ D: makeDistribution(spec), colour: series[j], strong: j === all.length - 1 })), { width: 240, height: 64, pmin: 0.5, pmax: 99 })),
      el('b', { text: x.title }), el('span', { class: 'ds-pick-words', text: x.words }))));
  }

  registerActions({
    'ds:examples': () => { draw(); box.showModal(); },
    'ds:exampleOpen': (ev, b) => {
      const example = EXAMPLES.find((x) => x.id === b.dataset.id);
      box.close();
      app.replaceState(exampleState(example), `the example “${example.title}” opened`);
      app.openTab(example.tab);
      app.guide(example);
      app.status('The example has taken the place of your set.', '', { label: 'Undo', action: 'ds:undo' });
    },
  });
}
