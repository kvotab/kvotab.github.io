/**
 * A block's two lines on the diagram, fitted to the outline they are drawn in.
 *
 * A block can be any width and any of six shapes, and its name and the line
 * under it are whatever the model calls things, so most of the work is saying
 * as much as there is room for:
 *
 *   - **How wide a text is, is measured**, in the face the stylesheet gives it.
 *     A width guessed from the number of characters is wrong by a fifth either
 *     way for a name -- `Mean_dose` is a third wider than `t_first_f` -- so
 *     some names were cut in a box with room for them and others ran over its
 *     edge.
 *   - **How much room there is, is the outline's at the line's own height**
 *     (`shapeRoom` in ./shapes.js). A diamond is half as wide under its middle
 *     as across it, and that is where the second line goes.
 *   - **A line under a corner's glyph has the whole width.** Only a line beside
 *     the glyph gives way to it, from both sides, so that it stays centred. A
 *     name that is cut beside it is moved a few pixels down, clear of it,
 *     where that says more of the name.
 *   - **A number is never what is cut.** `Radionuclides (4)` in a narrow block
 *     loses letters of the list's name, not the count, which is the half that
 *     cannot be guessed.
 *
 * Nothing here draws: it says what the lines are and where they go, and
 * ./graph.js puts them there.
 */

import { shapeMiddle, shapeRoom } from './shapes.js';

/**
 * The faces the lines are set in, as `.gnode-name`, `.gnode-sub` and
 * `.ggroup-name` have them, and a block's name and a transfer's rate on the
 * Matrix; and the width of a character where there is no canvas to measure
 * with.
 */
export const FACES = {
	name: { font: '650 12.5px', family: '--sans', advance: 7 },
	sub: { font: '10.5px', family: '--mono', advance: 6.33 },
	group: { font: '600 12px', family: '--sans', advance: 6.8 },
	tile: { font: '650 11.5px', family: '--sans', advance: 6.5 },
	rate: { font: '11px', family: '--mono', advance: 6.63 },
};

/**
 * How far above and below the middle of the block the two lines are, from the
 * middle of each: the pair is centred on it.
 */
const NAME_UP = 7;
const SUB_DOWN = 8;

/** Half the height of a line's letters. */
const LETTERS = 5;

/**
 * What is kept free between a line and the outline on each side, and how far
 * from the line's middle the outline is asked for: on a slanting side, enough
 * for the letters' corners to stay inside it.
 */
const PAD = { name: 3, sub: 4 };
const REACH = { name: 3, sub: 1 };

/**
 * How much narrower than it is a name may be drawn, before letters go. A name
 * a few pixels too wide for its block is set a little tighter instead: a
 * twelfth is not seen, and `Dose_a_century_a…` is.
 */
const SQUEEZE = 0.08;

/** The fewest letters a list's name is cut to. */
const LEAST = 3;

/** The canvas the widths are measured on; null where there is none. */
let pen;
/** The fonts as the canvas wants them, the family read off the page once. */
const fonts = new Map();
/** Widths already measured: a diagram draws the same names again and again. */
const widths = new Map();
const MOST_WIDTHS = 20000;

/** How wide a text is in one of the faces, in the diagram's units. */
export function widthOf(text, face) {
	const t = String(text ?? '');
	const key = `${face}\n${t}`;
	const known = widths.get(key);
	if (known !== undefined) return known;
	const { font, family, advance } = FACES[face];
	if (pen === undefined) {
		pen = globalThis.document?.createElement?.('canvas')?.getContext?.('2d') ?? null;
	}
	let width = [...t].length * advance;
	if (pen) {
		let css = fonts.get(face);
		if (!css) {
			const stack = getComputedStyle(document.documentElement).getPropertyValue(family).trim();
			css = `${font} ${stack || (family === '--mono' ? 'monospace' : 'sans-serif')}`;
			fonts.set(face, css);
		}
		pen.font = css;
		width = pen.measureText(t).width;
	}
	if (widths.size >= MOST_WIDTHS) widths.clear();
	widths.set(key, width);
	return width;
}

/** As much of a text as the room has for it, with a mark for what is not said. */
export function fitText(text, room, face) {
	const t = String(text ?? '');
	if (widthOf(t, face) <= room) return t;
	const letters = [...t];
	if (letters.length < 2) return t;
	const cut = (n) => `${letters.slice(0, n).join('').trimEnd()}…`;
	let lo = 1;
	let hi = letters.length - 1;
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;
		if (widthOf(cut(mid), face) <= room) lo = mid; else hi = mid - 1;
	}
	return cut(lo);
}

/**
 * A value and its unit, in the room there is: both, or the value alone, or the
 * value rounded until it fits. Never cut: `123456…` says nothing of how large
 * the number is.
 */
export function fitValue(value, unit, room, face = 'sub') {
	const said = String(value ?? '');
	if (unit && widthOf(`${said} ${unit}`, face) <= room) return `${said} ${unit}`;
	if (widthOf(said, face) <= room) return said;
	const number = said.trim() === '' ? NaN : Number(said);
	if (Number.isFinite(number)) {
		for (let digits = 12; digits >= 2; digits--) {
			const near = Number(number.toPrecision(digits));
			for (const short of [String(near), near.toExponential().replace('e+', 'e')]) {
				if (widthOf(short, face) <= room) return short;
			}
		}
	}
	return fitText(said, room, face);
}

/**
 * `Radionuclides x Object (12)`: the lists a block is over and how many
 * combinations that is, in the room there is.
 *
 * The count is always there. The names give letters up instead, the longest
 * first -- and one that is cut already before one that is whole, since the
 * first cut costs two letters and saves the width of one.
 */
export function fitLists(names, total, room, face = 'sub') {
	const words = names.map((name) => [...String(name)]);
	const kept = words.map((w) => w.length);
	const say = () => `${words.map((w, i) => (kept[i] < w.length
		? `${w.slice(0, kept[i]).join('')}…` : w.join(''))).join(' x ')} (${total})`;
	for (;;) {
		const text = say();
		if (widthOf(text, face) <= room) return text;
		let next = -1;
		let most = LEAST;
		words.forEach((w, i) => {
			const after = kept[i] - (kept[i] === w.length ? 2 : 0);
			if (after > most || (after === most && next < 0 && kept[i] > LEAST)) {
				next = i;
				most = after;
			}
		});
		if (next < 0) break;
		kept[next] -= kept[next] === words[next].length ? 2 : 1;
	}
	const counted = `${names.length} lists (${total})`;
	return names.length > 1 && widthOf(counted, face) <= room ? counted : fitText(`(${total})`, room, face);
}

/**
 * The two lines of a block: what each says, where its middle is, and -- for a
 * name set a little tighter than it is -- how wide to draw it.
 *
 * @param {object} block
 * @param {string} block.shape
 * @param {number} block.w
 * @param {number} block.h
 * @param {string} block.name   the name, as it is read
 * @param {null|((room: number) => string)} [block.sub]  the second line for a
 *   room; null for a block that has none
 * @param {null|{right: number, bottom: number}} [block.corner]  the mark in the
 *   top left corner, whose right and bottom edges the lines keep clear of
 * @param {number|null} [block.at]  where the name goes, for a block that has
 *   something else in its middle
 * @returns {{name: {text: string, y: number, squeeze: number|null},
 *   sub: {text: string, y: number}|null}}
 */
export function blockLines({ shape, w, h, name, sub = null, corner = null, at = null }) {
	const room = (y, line) => {
		const across = shapeRoom(shape, w, h, y - REACH[line], y + REACH[line]) - 2 * PAD[line];
		const beside = corner && y - LETTERS < corner.bottom ? w - 2 * corner.right : Infinity;
		return Math.max(20, Math.min(across, beside));
	};
	const set = (y) => {
		const has = room(y, 'name');
		const width = widthOf(name, 'name');
		if (width <= has) return { text: name, y, squeeze: null, cut: 0 };
		if (width * (1 - SQUEEZE) <= has) return { text: name, y, squeeze: has, cut: 0 };
		const text = fitText(name, has, 'name');
		return { text, y, squeeze: null, cut: [...name].length - [...text].length + 1 };
	};
	// The second line for the room it would have, which says whether there is
	// one: a block with nothing to add has its name in the middle.
	const middle = shapeMiddle(shape, h);
	const under = middle + SUB_DOWN;
	const second = sub?.(room(under, 'sub')) || '';
	const top = at ?? (second ? middle - NAME_UP : middle + 1);
	let first = set(top);
	let y = under;
	// Moved down, clear of the corner's mark, where that says more of the name
	// and both lines still have their place in the block.
	if (first.cut && corner && at == null) {
		const lower = Math.ceil(corner.bottom + LETTERS + 1);
		const drop = Math.max(under, lower + 14);
		if (lower > top && (second ? drop : lower) + LETTERS <= h - 3) {
			const moved = set(lower);
			if (moved.cut < first.cut) {
				first = moved;
				y = drop;
			}
		}
	}
	return {
		name: { text: first.text, y: first.y, squeeze: first.squeeze },
		sub: second ? { text: y === under ? second : sub(room(y, 'sub')), y } : null,
	};
}

/** A number as an equation has one, which is never broken over two lines. */
const NUMBER = /(?<![\p{L}_\d.])(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/gu;

/**
 * A name or an equation cut where a line may end, for a narrow box: after an
 * underscore, a dot, an operator or an opening bracket, and before a capital
 * inside a name.
 *
 * Without it a name with nowhere to break is broken where the box runs out of
 * room, and `leachRate` read `leachRat` with an `e` under it.
 *
 * @returns {string[]} the pieces, which put together are the text again
 */
export function wordPieces(text) {
	const t = String(text ?? '');
	const inNumber = new Set();
	for (const m of t.matchAll(NUMBER)) {
		for (let i = m.index + 1; i < m.index + m[0].length; i++) inNumber.add(i);
	}
	const out = [];
	let from = 0;
	for (let i = 1; i < t.length; i++) {
		// Not inside a number, and not after one letter: `pH_top` is not `p`
		// and `H_top`, nor is a minus sign a line.
		if (inNumber.has(i) || i - from < 2) continue;
		const a = t[i - 1];
		const b = t[i];
		const ends = /[_.*/+\-,^([]/.test(a) && !/[\s)\]]/.test(b);
		const hump = /\p{Lu}/u.test(b)
			&& (/[\p{Ll}\d]/u.test(a) || (/\p{Lu}/u.test(a) && /\p{Ll}/u.test(t[i + 1] ?? '')));
		if (!ends && !hump) continue;
		out.push(t.slice(from, i));
		from = i;
	}
	out.push(t.slice(from));
	return out;
}

/** How much smaller than its face a text may be set to keep its words whole. */
const SMALLEST = 0.84;

/**
 * The size that keeps a text's longest piece (`wordPieces`) on one line, for a
 * box of a width: a name of nine letters in room for eight and nine tenths is
 * set a little smaller, rather than its last letter on a line of its own.
 *
 * @returns {number|null} pixels; null for the face's own size, which is also
 *   the answer where no size in reach would do
 */
export function sizeFor(text, room, face) {
	let widest = 0;
	for (const piece of wordPieces(text)) {
		for (const word of piece.split(/\s+/)) widest = Math.max(widest, widthOf(word, face));
	}
	if (widest <= room) return null;
	const own = Number(/([\d.]+)px/.exec(FACES[face].font)[1]);
	const size = Math.floor(((own * room) / widest) * 4) / 4;
	return size >= own * SMALLEST ? size : null;
}
