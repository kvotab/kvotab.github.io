/**
 * Numbers typed into a box, read the way they are typed here.
 *
 * `Number(text)` reads `6,21E12` as nothing, and `<input type=number>` reads it
 * by the browser's locale -- in an English Chrome the comma is a thousands
 * separator, and the value becomes 6.21E14 without a word. People who write a
 * comma for the decimal point write one here, so a box this tool reads takes a
 * single comma between digits as the decimal mark, spaces as nothing, and an
 * exponent with `e` or `E`.
 */

/**
 * One number, or null for text that is not one: `1e5`, `-2,5`, `1 000`,
 * `6,21E12`. A minus is allowed, since an axis may run below zero; hex,
 * `Infinity` and anything else `Number` would forgive are not.
 *
 * @param {string} text
 * @returns {number|null}
 */
export function readNumber(text) {
	let s = String(text ?? '').trim().replace(/[−‒–]/g, '-')
		.replace(/[\s   ]/g, '');
	if (!s) return null;
	if (!s.includes('.') && (s.match(/,/g) ?? []).length === 1) s = s.replace(',', '.');
	if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return null;
	const v = Number(s);
	return Number.isFinite(v) ? v : null;
}

/**
 * A list of numbers: separated by semicolons, by spaces or lines, or by a comma
 * and a space -- `1e3, 1e4, 1e5` and `1e3; 1e4` and `1000 10000` -- while a
 * comma between two digits is still a decimal mark: `1,5; 2,5` is 1.5 and 2.5,
 * and so is a column out of a Swedish spreadsheet. Unless the text says
 * otherwise itself: a word that is no number until its commas part it,
 * `0.1,0.2` or `1,2,3`, says that commas part them all.
 * What could not be read is returned as well, so a box can say so.
 *
 * @returns {{values: number[], bad: string[]}}
 */
export function readNumberList(text) {
	const parted = (word) => word.split(',').filter(Boolean);
	let words = closeUp(String(text ?? ''))
		.replace(/,(?=\s|$)|(?<=^|[\s;]),/g, ';')
		.split(/[;\s]+/).filter(Boolean);
	if (words.some((w) => readNumber(w) == null && parted(w).length > 1
		&& parted(w).every((p) => readNumber(p) != null))) words = words.flatMap(parted);
	const values = [];
	const bad = [];
	for (const word of words) {
		const v = readNumber(word);
		if (v == null) bad.push(word);
		else values.push(v);
	}
	return { values, bad };
}

/**
 * A list of numbers and names, `t_on, 1000; NearField.t_off`: numbers as
 * numbers, and what is no number as the name it is. A comma parts two of them
 * unless it stands between two digits, where it is a decimal mark, as above.
 *
 * @returns {Array<number|string>}
 */
export function readNamesOrNumbers(text) {
	return String(text ?? '').split(/[;\s]+|,(?!\d)|(?<!\d),/).filter(Boolean)
		.map((word) => readNumber(word) ?? word);
}

/**
 * A number for a box that has its own answer to one it cannot take: what was
 * typed, NaN for text that is no number, and `blank` for a box left empty.
 */
export function typedNumber(text, blank = 0) {
	const s = String(text ?? '').trim();
	return s === '' ? blank : readNumber(s) ?? NaN;
}

/** What was typed, for a reader of its own to take or refuse: a number the way `Number` reads one. */
export const typedText = (text) => String(readNumber(text) ?? String(text ?? '').trim());

/**
 * What to say where a number was typed that another reader would read another
 * way: `1,500` is one and a half here and fifteen hundred in English. Null for
 * every other number -- a zero before the comma, or other than three digits
 * after it, can only be a decimal mark.
 */
export function commaNote(text) {
	const s = String(text ?? '').trim();
	if (!/^[-+−]?[1-9]\d{0,2},\d{3}$/.test(s)) return null;
	return `${s} is read as ${readNumber(s)}: a comma is the decimal mark. Write ${s.replace(',', '')} for the larger number.`;
}

/** Spaces inside a number part its thousands, and nothing else: `1 000`, not `10 5`. */
const GROUPED = /^[-+−]?\d{1,3}(?:\s\d{3})+(?:[.,]\d+)?$/;

/** Thousands as a spreadsheet writes them, by a space no line breaks at: closed up. */
const closeUp = (text) => text.replace(/(?<=\d)[\u00a0\u202f\u2009](?=\d{3}(?!\d))/g, '');

/**
 * The numbers of a line, from `least` to `most` of them, or null. Parted by a
 * tab, a semicolon, a comma and a space, spaces or a comma -- in that order,
 * the first that leaves so many numbers and nothing else -- so that
 * `0,5<tab>1,2` out of a Swedish spreadsheet is a half and one and a fifth.
 *
 * @returns {number[]|null}
 */
function readCells(line, least, most) {
	const text = closeUp(String(line ?? '').trim());
	for (const by of [/\t/, /;/, /,\s/, /\s+/, /,/]) {
		const parts = text.split(by).map((p) => p.trim()).filter(Boolean);
		if (parts.length < least || parts.length > most) continue;
		const cells = parts.map((p) => (/^,|,$/.test(p) || (/\s/.test(p) && !GROUPED.test(p)) ? null : readNumber(p)));
		if (cells.every((c) => c != null)) return cells;
	}
	return null;
}

/**
 * The two numbers of a line, `x` and `y`, or null: `0,1` is two numbers, since
 * one is not enough.
 *
 * @returns {[number, number]|null}
 */
export const readPair = (line) => readCells(line, 2, 2);

/**
 * Points, one a line, as measurements are written down and as a spreadsheet
 * pastes them: a time and a value; with a third number, how far off the value
 * may be, give or take; with two more, its lowest and its highest.
 *
 * What could not be read is returned as well, and so is a first line that is
 * no point and has a word in it: the heading of a column.
 *
 * @returns {{points: Array<{t: number, v: number, low: number, high: number}>, bad: string[], heading: string|null}}
 */
export function readPoints(text) {
	const points = [];
	const bad = [];
	let heading = null;
	const lines = String(text ?? '').split(/\r?\n/).filter((line) => line.trim());
	lines.forEach((line, i) => {
		const cells = readCells(line, 2, 4);
		if (!cells) {
			if (i === 0 && /\p{L}{2}/u.test(line)) heading = line.trim();
			else bad.push(line.trim());
			return;
		}
		const [t, v, a, b] = cells;
		const [low, high] = cells.length === 4 ? [a, b] : cells.length === 3 ? [v - a, v + a] : [NaN, NaN];
		if (low > high) bad.push(line.trim());
		else points.push({ t, v, low, high });
	});
	return { points, bad, heading };
}

/**
 * Ranges, `5–95, 25–75`: each pair of numbers a dash joins. They are parted by
 * commas, semicolons or spaces, and a number may have a decimal comma,
 * `2,5–97,5`, so they are found by their dashes. What is no range is returned
 * as well.
 *
 * @returns {{pairs: Array<[number, number]>, bad: string[]}}
 */
export function readRanges(text) {
	const src = String(text ?? '').replace(/%/g, ' ');
	const range = /(\d+(?:[.,]\d+)?)\s*[-–—−]\s*(\d+(?:[.,]\d+)?)(?=\s*(?:[,;]|$)|\s+\d)/g;
	return {
		pairs: [...src.matchAll(range)].map((m) => [readNumber(m[1]), readNumber(m[2])]),
		bad: src.replace(range, ';').split(/[,;]+/).map((w) => w.trim()).filter(Boolean),
	};
}
