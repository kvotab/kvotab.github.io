/**
 * Equations on the page, set as mathematics: the MathML of
 * ../domain/mathtext.js as elements, with the names in them links to their
 * blocks, and the menu that copies one as LaTeX or as MathML.
 *
 * MathML is the browser's own typesetting, so there is nothing to load and
 * nothing to wait for: an equation is drawn like any other line of the page,
 * follows the theme and the size of the text, and is read out as an equation
 * by a screen reader. A browser too old to have it is shown the equation as it
 * is typed, which is what every caller falls back to when `canSet` says no.
 *
 * **A long equation is several `<math>` elements on one line.** The browsers
 * break a line between elements and never inside one, so an equation is
 * written in the pieces it may be broken between -- the terms of a sum, each
 * with its sign -- and wraps in a narrow panel as a sentence does. What is
 * still too wide by itself, one long fraction, is set in smaller print, and
 * slides sideways in its row where that is not enough: see `fitEquations`.
 */

import { equationPieces, isShaped, relation } from '../domain/formula.js';
import { latex, mathml, mathmlText } from '../domain/mathtext.js';
import { storeChoice, storedChoice } from './browserstore.js';
import { openMenu } from './menu.js';
import { el, isRunKey } from './parts.js';

const NS = 'http://www.w3.org/1998/Math/MathML';

/** Whether the choice is kept, and under what: equations as typed are `off`. */
const KEY = 'kompartment.mathematics';
let chosen = null;

/** Whether this browser sets mathematics by itself. */
export const canSet = () => typeof MathMLElement !== 'undefined';

/** Whether equations are shown as mathematics rather than as they are typed. */
export function asMathematics() {
	chosen ??= storedChoice(KEY, true);
	return chosen && canSet();
}

/** Shows equations the one way or the other, from now on and in this browser. */
export function setAsMathematics(on) {
	chosen = !!on;
	storeChoice(KEY, chosen);
}

/** A tree of `mathml` as elements; `link` is given what stands for a block. */
function elements(n, link) {
	const out = document.createElementNS(NS, n.tag);
	for (const [name, value] of Object.entries(n.attrs)) out.setAttribute(name, value);
	if (n.text !== undefined) out.textContent = n.text;
	else out.append(...n.kids.map((k) => elements(k, link)));
	if (n.gone) out.classList.add('math-gone');
	if (n.to && link) link(out, n.to);
	return out;
}

/** One layout as a `<math>` in a line of text, its fractions at full size. */
export function mathNode(layout, link = null) {
	const out = document.createElementNS(NS, 'math');
	out.setAttribute('displaystyle', 'true');
	out.append(elements(mathml(layout), link));
	return out;
}

/**
 * A list of runs, as a report's text is made of (../domain/report.js), on the
 * page: plain text, and the strong, the slanted, the typed, the raised and
 * the mathematics in it.
 *
 * @returns {(string|Node)[]}
 */
export const runNodes = (runs) => runs.map((r) => {
	if (typeof r === 'string') return r;
	if (r.b) return el('b', {}, ...runNodes(r.b));
	if (r.i) return el('i', {}, ...runNodes(r.i));
	if (r.up !== undefined) return el('sup', {}, r.up);
	if (r.math) return canSet() ? inLine(r.math) : el('code', {}, latex(r.math));
	return el('code', {}, r.code ?? '');
});

/** One in the middle of a sentence, which it is not to be taller than. */
function inLine(layout) {
	const out = mathNode(layout);
	out.removeAttribute('displaystyle');
	return out;
}

/**
 * An equation, wrapped where it is too long for the line.
 *
 * @param {{left?: object|null, right: object}} equation  layouts
 * @param {{link?: (node: Element, name: string) => void}} [how]  `link` makes
 *   a name in the equation go somewhere: see `mathLink`
 */
export function equationNode(equation, { link = null } = {}) {
	const pieces = equationPieces(equation);
	// A line may break between the pieces, and there is no space there: the
	// room round a sign is the sign's own.
	return el('div', { className: 'math-eq' },
		...pieces.flatMap((p, i) => (i ? [el('wbr'), mathNode(p, link)] : [mathNode(p, link)])));
}

/** The smaller print an equation is tried in, the least first that helps. */
const SMALLER = ['is-small', 'is-smaller'];

/** One equation fitted to its row. */
function fit(node) {
	const wide = () => node.scrollWidth > node.clientWidth + 1;
	node.classList.remove(...SMALLER, 'is-sliding');
	if (!wide()) return;
	for (const size of SMALLER) {
		node.classList.remove(...SMALLER);
		node.classList.add(size);
		if (!wide()) break;
	}
	// Sliding, it has a scroll bar where bars take room, and Safari counts one
	// that comes or goes into the height a layout late: the bar lay over what
	// the last fraction is divided by, and left its room behind when smaller
	// print had done away with it. The class moves the foot by a pixel, which
	// makes the layout that is owed.
	node.classList.add('is-sliding');
	void node.offsetHeight;
	node.classList.toggle('is-sliding', wide());
}

/**
 * Fits the equations of a panel to its width, now and whenever that changes --
 * a panel not in the page yet when it is. It ends with the panel.
 *
 * @returns {() => void} fits them again, for a caller that has drawn others
 */
export function fitEquations(host) {
	const all = () => { for (const node of host.querySelectorAll('.math-eq')) fit(node); };
	all();
	if (typeof ResizeObserver === 'undefined') return all;
	let width = host.clientWidth;
	let owed = 0;
	new ResizeObserver(() => {
		if (host.clientWidth === width) return;
		width = host.clientWidth;
		owed ||= requestAnimationFrame(() => { owed = 0; all(); });
	}).observe(host);
	return all;
}

/**
 * An equation as it is read, for under the box it is typed in.
 *
 * What the box holds is one line, and what it means is taken from it by rules
 * few have by heart: `a / b * c` is a over b, times c, and `-x^2` is minus the
 * square. Set as mathematics the reader sees which it is while it is typed.
 * There only where it has a shape to show, and while a line is half typed what
 * could be read last stays, paler.
 *
 * A box with a long equation opens over the form while it is typed in
 * (./equationbox.js), and would open over this, just when it is wanted: it
 * goes down by as much as the box grew, and lies over the form as the box
 * does. What it left stays open, so nothing else moves.
 *
 * @param {HTMLTextAreaElement} field
 * @param {(text: string) => object|null} read  its layout; null where the text
 *   cannot be read
 * @returns {HTMLElement}
 */
export function readBack(field, read) {
	const node = el('div', { className: 'math-read' });
	const refit = fitEquations(node);
	const show = () => {
		const text = field.value.trim();
		const layout = text ? read(text) : null;
		node.classList.toggle('is-old', !!text && !layout);
		if (text && !layout) return;
		const shaped = !!layout && isShaped(layout);
		node.hidden = !shaped;
		node.replaceChildren(...(shaped ? [equationNode({ right: layout })] : []));
		refit();
	};
	show();
	field.addEventListener('input', show);
	if (typeof ResizeObserver !== 'undefined') {
		new ResizeObserver(() => {
			// To the fraction of a pixel, or a hair of what is behind shows between.
			const tall = (part) => part.getBoundingClientRect().height;
			const grown = Math.max(0, tall(field) - tall(field.parentElement));
			node.classList.toggle('is-lifted', grown > 1);
			node.style.top = grown > 1 ? `${grown}px` : '';
		}).observe(field);
	}
	return node;
}

/**
 * Makes a name in an equation a link, as the ones in the typed form are.
 *
 * @param {Element} node
 * @param {{label: string, go: () => void, menu?: (ev: MouseEvent) => void}} to
 *   `label`: what the block is called and is, for whoever cannot see that a
 *   K with a d below it is `Kd_soil`
 */
export function mathLink(node, { label, go, menu = null }) {
	node.classList.add('math-link');
	node.setAttribute('role', 'link');
	node.setAttribute('tabindex', '0');
	node.setAttribute('aria-label', label);
	node.addEventListener('click', (ev) => { ev.stopPropagation(); go(); });
	node.addEventListener('keydown', (ev) => {
		if ((ev.key !== 'Enter' && ev.key !== ' ') || isRunKey(ev)) return;
		ev.preventDefault();
		go();
	});
	if (menu) {
		node.addEventListener('contextmenu', (ev) => {
			ev.preventDefault();
			ev.stopPropagation();
			menu(ev);
		});
	}
}

/** An equation as one layout, for the two languages that take it whole. */
const whole = ({ left = null, right }) => (left ? relation('=', left, right) : right);

/** Puts text on the clipboard, and says so or why not. */
async function copyText(text, what, say) {
	try {
		await navigator.clipboard.writeText(text);
		say?.(`${what} is on the clipboard.`, 'info');
	} catch {
		say?.('The browser kept the clipboard to itself.', 'warn');
	}
}

/**
 * The menu that copies equations.
 *
 * @param {{x: number, y: number}} at
 * @param {{equation?: object, more?: object[], typed?: string|null,
 *   say?: (text: string, tone: string) => void}} what
 *   `more`: equations that belong to it, such as the rates a rate of change
 *   names, copied after it in one piece; `typed`: the text it was typed as
 */
export function copyMenu({ x, y }, { equation = null, more = [], typed = null, say = null }) {
	const item = (label, hint, text, what) => ({ label, hint, onPick: () => copyText(text(), what, say) });
	const items = [];
	if (equation) {
		items.push(
			item('Copy as LaTeX', 'amsmath', () => latex(whole(equation)), 'The equation in LaTeX'),
			item('Copy as MathML', 'web pages, Word', () => mathmlText(whole(equation)), 'The equation in MathML'),
		);
		if (more.length) {
			items.push(item(`Copy as LaTeX, with the ${more.length === 1 ? 'one' : more.length} below it`, '',
				() => `\\begin{aligned}\n${[equation, ...more].map(({ left, right }) => `${latex(left)} &= ${latex(right)}`)
					.join(' \\\\\n')}\n\\end{aligned}`, 'The equations in LaTeX'));
		}
	}
	if (typed != null) {
		if (items.length) items.push({ separator: true });
		items.push(item('Copy as typed', '', () => typed, 'The equation as it is typed'));
	}
	openMenu({ x, y, title: 'Equation', items });
}

/**
 * What the letters of some equations stand for, a line each.
 *
 * @param {{sign: object, text: string}[]} legend  from `mathOf(...).legend`
 */
export function legendNode(legend) {
	return el('dl', { className: 'math-legend' }, ...legend.flatMap(({ sign, text }) => [
		el('dt', {}, mathNode(sign)), el('dd', {}, text),
	]));
}
