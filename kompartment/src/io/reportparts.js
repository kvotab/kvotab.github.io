/**
 * What the writers of a report (../domain/report.js) have in common: the words
 * of some runs, and how wide the columns of a table should be.
 */

import { widthOf } from '../domain/formula.js';
import { NUMBERED } from '../domain/report.js';

/** The words of some runs, for where there is only room for words. */
export const plainly = (list) => list.map((r) => (typeof r === 'string' ? r : r.b ? plainly(r.b) : r.i ? plainly(r.i) : r.under ? ` (${plainly(r.under)})`
	: r.to ? `${NUMBERED[r.k]} ${r.n}` : r.code ?? r.unit ?? r.up ?? '')).join('');

/** How wide a character of a heading, one as it is typed and one in small print are, beside one of the text. */
const HEADING = 1.3;
const TYPED = 1.15;
const SMALL = 0.85;

/** How many characters wide a cell is, on one line and with no word broken; what stands under it is a line of its own that may break. */
function measure(cell, heading) {
	const line = [0];
	const under = [0];
	const write = (list, words, each) => {
		for (const r of list) {
			if (r.under) write(r.under, under, SMALL);
			else if (r.math) words[words.length - 1] += widthOf(r.math) * each;
			else plainly([r]).split(' ').forEach((word, i) => { if (i) words.push(0); words[words.length - 1] += word.length * each * (r.code === undefined ? 1 : TYPED); });
		}
	};
	write(cell, line, heading ? HEADING : 1);
	const whole = (words) => words.reduce((a, b) => a + b, words.length - 1);
	return { line: Math.max(whole(line), Math.min(whole(under), 24)), word: Math.max(...line, ...under) };
}

/**
 * How wide the columns of a table should be: as wide as what they hold where
 * all of them fit beside one another, and otherwise never narrower than their
 * longest word, with what is left shared by those that hold more. The first
 * column of a table without a heading says what the others are, and is kept
 * on one line.
 *
 * @param {{head: Array<Array>|null, rows: Array<Array<Array>>}} table
 * @param {{across: number, char: number, gap: number}} page  the width there
 *   is, how wide a character is and how much a column has beside its text
 * @returns {{widths: number[], fits: boolean}} `fits`: no cell has to break
 */
export function columnsOf({ head, rows }, { across, char, gap }) {
	const wants = (head ?? rows[0]).map((_, i) => {
		const all = [...(head ? [measure(head[i], true)] : []), ...rows.map((row) => measure(row[i] ?? []))];
		const line = Math.max(...all.map((m) => m.line));
		return { line, word: head || i ? Math.max(...all.map((m) => m.word)) : line };
	});
	const room = (chars) => Math.round(gap + chars * char);
	const sum = (list) => list.reduce((a, b) => a + b, 0);
	const most = wants.map(({ line }) => room(Math.max(line, 3)));
	if (sum(most) <= across) return { widths: most, fits: true };
	const least = wants.map(({ word }) => room(Math.min(Math.max(word, 3), 28)));
	const free = Math.max(0, across - sum(least));
	const over = sum(most) - sum(least) || 1;
	const widths = least.map((w, i) => Math.floor(w + free * Math.max(0, most[i] - w) / over));
	const all = sum(widths);
	return { widths: all <= across ? widths : widths.map((w) => Math.floor(w * across / all)), fits: false };
}
