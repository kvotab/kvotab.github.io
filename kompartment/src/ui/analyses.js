/**
 * The analyses: what can be asked of a model beyond running it, in one list.
 *
 * Three places offer them -- the Analyse button beside Run, the one in the
 * Simulation section, and the command box (./commandbox.js) -- and all three
 * read this list, so that they have the same names in the same order and give
 * the same reason where one of them has to wait. An analysis that cannot be
 * done yet is listed all the same, with what it is waiting for: left out, it
 * would teach nobody that it is there.
 *
 * No page and no model in here. How things stand is handed in (`Standing`,
 * worked out by `analysesStand` in ./app.js), and what each analysis opens is
 * the page's to say. The windows look again before they open: a run can start
 * between the menu being drawn and the press.
 */

/**
 * How things stand, as far as the analyses ask.
 *
 * @typedef {object} Standing
 * @property {boolean} going       a run is under way
 * @property {boolean} builds      the model builds
 * @property {boolean} run         a run is on show
 * @property {boolean} stale       ...of the model as it was before an edit
 * @property {'own'|'replay'|'preview'} of  what that run is of: the model at
 *   its own values, one realisation of a sample, or the model at other values
 * @property {boolean} held        ...and is still held where it was solved
 * @property {boolean} parameters  the model has parameters
 * @property {boolean} spread      something in it has a distribution
 * @property {boolean} sample      a probabilistic run stands
 * @property {boolean} kept        ...and its realisations are still held
 * @property {boolean} oldSample   ...of the model as it was before an edit
 * @property {boolean} designed    a global sensitivity run stands
 * @property {boolean} swept       a parameter sweep stands
 * @property {boolean} swung       a tornado stands
 * @property {boolean} derived     sensitivities, dy/dp, stand
 */

const NO_RUN = 'Run the model first.';
const GOING = 'A run is under way: stop it first, or wait for it.';
const BROKEN = 'The model does not build: the strip over the tabs says why.';
const NO_PARAMETER = 'The model has no parameters.';
const NO_SPREAD = 'Nothing in the model has a distribution yet.';
const NO_SAMPLE = 'Needs a probabilistic run.';
const NOT_KEPT = 'The realisations are no longer held: run it probabilistically again first.';

/** What stands in the way of an analysis that runs the model, whatever it varies. */
const cannotRun = (s) => (s.going ? GOING : s.builds ? '' : BROKEN);
const needsParameters = (s) => cannotRun(s) || (s.parameters ? '' : NO_PARAMETER);
const needsSpread = (s) => cannotRun(s) || (s.spread ? '' : NO_SPREAD);
/** And of one that reads the realisations, which a worker in the middle of a run is not there to do. */
const needsSample = (s) => (!s.sample ? NO_SAMPLE : !s.kept ? NOT_KEPT : s.going ? GOING : '');

/**
 * The analyses, in the groups they are offered in.
 *
 * `label` is what the menus say, with the ellipsis of something that asks
 * before it does anything; `what` is what it answers, in half a sentence;
 * `words` what somebody might call it who does not know that name; `wait` the
 * reason it cannot be done as things stand, or ''.
 *
 * @type {Array<{heading: string, items: Array<{id: string, label: string, what: string, words: string, wait: (s: Standing) => string}>}>}
 */
export const ANALYSES = [
	{
		heading: 'The run on show',
		items: [
			{
				id: 'check', label: 'Check the run…', words: 'tolerance accuracy error precision verify',
				what: 'solves it again to tolerances a hundred times tighter, and says how far off the curves are',
				wait: (s) => (!s.run ? NO_RUN
					: s.of === 'replay' ? 'The run on show is one realisation: run the model first.'
						: s.of === 'preview' ? 'The run on show is at other values than the model’s own: run the model first.'
							: s.stale ? 'The model has changed since the run: run it again first.' : ''),
			},
			{
				id: 'flows', label: 'Where the inventory goes…', words: 'flows budget balance sankey account mass',
				what: 'what each compartment held and each transfer carried, one nuclide at a time',
				wait: (s) => (!s.run ? NO_RUN : s.held ? '' : 'The run is no longer held: run the model again first.'),
			},
			{
				id: 'peaks', label: 'Peaks and totals…', words: 'maximum integral cumulative largest highest',
				what: 'the largest value of an output, when it came, and what it adds up to',
				wait: () => '',
			},
			{
				id: 'log', label: 'Run log…', words: 'record provenance steps timing',
				what: 'what the run was, in words: the solver, its settings, its steps and what it took',
				wait: (s) => (s.run ? '' : NO_RUN),
			},
		],
	},
	{
		heading: 'The inputs at their values',
		items: [
			{
				id: 'sweep', label: 'Parameter sweep…', words: 'parametric study vary range response curve scan what if table',
				what: 'the model run at a row of values of one input or two, and the outputs drawn against them',
				wait: needsParameters,
			},
			{
				id: 'sweep-result', label: 'Parameter sweep result…', words: 'parametric study response curve table last',
				what: 'the last sweep’s answer again, for any output, with nothing run again',
				wait: (s) => (s.swept ? '' : s.parameters ? 'Needs a parameter sweep.' : NO_PARAMETER),
			},
			{
				id: 'dydp', label: 'Sensitivity, dy/dp…', words: 'local derivative gradient jacobian',
				what: 'how much an output moves for a small change of each parameter, integrated with the model',
				wait: needsParameters,
			},
			{
				id: 'dydp-result', label: 'Sensitivity, dy/dp result…', words: 'local derivative gradient elasticity last',
				what: 'the last of them again, for any block, with nothing run again',
				wait: (s) => (s.derived ? '' : s.parameters ? 'Needs a sensitivity, dy/dp, run.' : NO_PARAMETER),
			},
			{
				id: 'optimise', label: 'Optimise…', words: 'optimize optimization optimisation calibrate calibration fit inverse solve goal seek target',
				what: 'the parameter values that bring an output to a value, or to measured data',
				wait: needsParameters,
			},
		],
	},
	{
		heading: 'The inputs over their distributions',
		items: [
			{
				id: 'sample', label: 'Probabilistic…', words: 'monte carlo uncertainty latin hypercube realisations realizations sample distributions',
				what: 'one run per realisation, and the spread of the results',
				wait: needsSpread,
			},
			{
				id: 'tornado', label: 'Tornado…', words: 'swing percentile one-at-a-time bars',
				what: 'each input swung on its own to a low and a high percentile, the rest held',
				wait: needsSpread,
			},
			{
				id: 'tornado-result', label: 'Tornado result…', words: 'swing percentile bars last',
				what: 'the last tornado again, for any output, with nothing run again',
				wait: (s) => (s.swung ? '' : s.spread ? 'Needs a tornado.' : NO_SPREAD),
			},
			{
				id: 'gsa', label: 'Global sensitivity…', words: 'sobol morris efast shapley variance indices screening',
				what: 'an experiment designed to say which inputs matter, alone and together',
				wait: needsSpread,
			},
			{
				id: 'gsa-result', label: 'Global sensitivity result…', words: 'sobol morris table last',
				what: 'the last design’s table again, for any output, with nothing run again',
				wait: (s) => (s.designed ? '' : s.spread ? 'Needs a global sensitivity run.' : NO_SPREAD),
			},
		],
	},
	{
		heading: 'The realisations',
		items: [
			{
				id: 'drove', label: 'What drove it…', words: 'correlation regression importance rank sensitivity',
				what: 'which sampled inputs an output depends on, from the realisations already run',
				wait: needsSample,
			},
			{
				id: 'summary', label: 'Distribution summary…', words: 'percentile mean skewness probability fit',
				what: 'one output at one time as a distribution, with fits',
				wait: needsSample,
			},
			{
				id: 'replay', label: 'Replay a realisation…', words: 'realization single one again seed',
				what: 'one realisation run again in full, every series of it',
				wait: (s) => (!s.sample ? NO_SAMPLE
					: s.oldSample ? 'The model has changed since the sample was drawn: draw it again first.'
						: s.going ? GOING : ''),
			},
			{
				id: 'categories', label: 'Categories of realisation…', words: 'realizations classify filter condition limit screen',
				what: 'the realisations sorted by what they did, to show only the ones meant',
				wait: (s) => (s.spread || s.sample ? '' : NO_SAMPLE),
			},
			{
				id: 'bands', label: 'Bands…', words: 'percentile quantile envelope mean',
				what: 'the percentiles the chart draws its bands at',
				wait: (s) => (s.spread || s.sample ? '' : NO_SAMPLE),
			},
		],
	},
];

/**
 * The groups as things stand: each analysis with the reason it has to wait
 * (`why`, or ''), and the reason once for the group (`note`) where every one
 * of its analyses that waits, waits for the same thing.
 *
 * @param {Standing} standing
 * @returns {Array<{heading: string, note: string, items: Array<{id: string, label: string, what: string, words: string, why: string}>}>}
 */
export function analysesNow(standing) {
	return ANALYSES.map(({ heading, items }) => {
		const now = items.map(({ wait, ...rest }) => ({ ...rest, why: wait(standing) }));
		const reasons = new Set(now.map((it) => it.why).filter(Boolean));
		const waiting = now.filter((it) => it.why).length;
		return { heading, note: reasons.size === 1 && waiting > 1 ? [...reasons][0] : '', items: now };
	});
}

/**
 * The same as the items of a menu (./menu.js). A reason the whole group shares
 * is said under its heading, any other under the analysis it is about.
 *
 * @param {ReturnType<typeof analysesNow>} groups
 * @param {(id: string) => void} open what a press opens
 */
export function analysesMenu(groups, open) {
	return groups.flatMap((g) => [
		{ heading: g.heading, note: g.note },
		...g.items.map((it) => ({
			label: it.label, disabled: !!it.why, note: g.note ? '' : it.why, onPick: () => open(it.id),
		})),
	]);
}
