/**
 * The first model, step by step: a line above the tabs that says what to do
 * next, and goes on by itself when it has been done.
 *
 * What the next step is comes out of the model and the run and is kept nowhere:
 * a compartment taken away again brings its step back, and one who knows half
 * of it already begins half-way. The steps are those of *Your first model* in
 * the Guide.
 */

import { el } from './parts.js';
import { inline } from './infopanel.js';

const nought = (v) => { const t = String(v ?? '').trim(); return t === '' || Number(t) === 0; };

/** Whether a block has a number that is not nought, or anything else, written in `key`. */
const holds = (b, key) => !nought(b[key]) || (b.entries ?? []).some((e) => !nought(e[key]));

/**
 * What has been done of it. Each is asked of what the page knows:
 *
 * @typedef {object} Facts
 * @property {Array<{name: string, initial?: *, entries?: object[]}>} compartments
 * @property {Array<{from: ?string, to: ?string, rate?: *, entries?: object[]}>} transfers
 * @property {string} unit   the model's unit of time
 * @property {boolean} run   there is a run of the model as it is
 * @property {boolean} looked  and the chart of it has been looked at
 * @property {string} press  how a menu is opened here: `Right-click`, `Hold a finger on`
 * @property {string} twice  how a block's settings are: `Double-click`, `Tap twice on`
 */

/** The transfer the steps are about: the first that runs from one compartment to another. */
const joined = (f) => f.transfers.find((t) => t.from && t.to) ?? null;
const giver = (f) => joined(f)?.from ?? f.compartments[0]?.name ?? 'it';

/** The steps in order: what says that one has been done, and what to do. */
export const FIRST_STEPS = [
	{
		id: 'first',
		done: (f) => f.compartments.length > 0,
		say: (f) => 'Put a compartment on the diagram: something that holds an amount, as a lake or a layer of soil does. '
			+ `Press **Add a compartment**, or ${f.press.toLowerCase()} the place it should be.`,
	},
	{
		id: 'second',
		done: (f) => f.compartments.length > 1,
		say: (f) => `Put another beside **${f.compartments[0].name}**: ${f.press.toLowerCase()} the background there and choose `
			+ '**Compartment**, which is also the first button of the bar over the diagram.',
	},
	{
		id: 'join',
		done: (f) => !!joined(f),
		say: (f) => `Join them: drag the round handle on the right edge of **${f.compartments[0].name}** onto `
			+ `**${f.compartments[1].name}**. The line is a transfer, which is what flows from the one to the other.`,
	},
	{
		id: 'amount',
		done: (f) => f.compartments.some((c) => holds(c, 'initial')),
		say: (f) => `Give **${giver(f)}** something to hold: ${f.twice.toLowerCase()} it, and write 1000 as its **Initial inventory**.`,
	},
	{
		id: 'rate',
		done: (f) => f.transfers.some((t) => holds(t, 'rate')),
		say: (f) => `Say how fast it flows: ${f.twice.toLowerCase()} the line, and write 0.05 as its **Rate coefficient**. `
			+ `Five hundredths of what **${giver(f)}** holds then leave it each ${f.unit}.`,
	},
	{ id: 'run', done: (f) => f.run, say: () => 'Press **Run**, at the top.' },
	{ id: 'look', done: (f) => f.looked, say: () => 'Open the **Chart** tab: what each of them holds, against time.' },
];

/**
 * The step to take next.
 *
 * @param {Facts} facts
 * @returns {{id: string, n: number, of: number, says: string}|null} null once all have been
 */
export function stepNow(facts) {
	const k = FIRST_STEPS.findIndex((s) => !s.done(facts));
	if (k < 0) return null;
	return { id: FIRST_STEPS[k].id, n: k + 1, of: FIRST_STEPS.length, says: FIRST_STEPS[k].say(facts) };
}

/**
 * Draws the line, or puts it away.
 *
 * The id of the step is on the page's root as well (`data-first-step`), where
 * the stylesheet marks what the step is about: the handles, Run, the tab.
 *
 * @param {HTMLElement} bar
 * @param {object|null} step  `stepNow`'s; null when all is done; undefined for no line
 * @param {object} does
 * @param {() => void} does.stop
 * @param {() => void} does.guide  goes to the Guide's *Your first model*
 * @param {() => void} does.more   opens the start window, at the examples
 */
export function renderSteps(bar, step, { stop, guide, more }) {
	const root = document.documentElement;
	if (step === undefined) {
		bar.replaceChildren();
		bar.hidden = true;
		root.removeAttribute('data-first-step');
		return;
	}
	const key = step ? `${step.id} ${step.says}` : 'done';
	// The same line again is left alone: it is read out when it changes.
	if (!bar.hidden && bar.dataset.says === key) return;
	bar.dataset.says = key;
	root.setAttribute('data-first-step', step?.id ?? 'done');
	const button = (words, className, does) => {
		const b = el('button', { type: 'button', className }, words);
		b.addEventListener('click', does);
		return b;
	};
	const shut = button('×', 'ghost fault-shut', stop);
	shut.setAttribute('aria-label', 'Put the steps away');
	bar.replaceChildren(
		...(step ? [el('span', { className: 'step-count' }, `Step ${step.n} of ${step.of}`)] : []),
		el('span', { className: 'draft-what' }, ...inline(step?.says
			?? 'That is a model, and a run of it. The Guide goes on from here, and the examples show what else a model can hold.')),
		...(step ? [] : [button('Your first model', 'ghost', guide), button('Examples', 'ghost', more)]),
		shut,
	);
	bar.hidden = false;
}
