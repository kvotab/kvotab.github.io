/**
 * Finding words in the Help's documents: the rules, without a page.
 *
 * The Guide and How it works are some twenty thousand lines between them, and
 * the contents down the side of the Help tab name their sections, not what is
 * said in them. The browser's own Find reads only the document on show, and
 * lists nothing. So the Help tab has a box: what is typed in it is looked for
 * in both documents, and every place it is found is listed under the section
 * it is in, to go to.
 *
 * A document is looked through as it reads, not as it is written: the text
 * of each paragraph, list item, table row, code block and heading after the
 * Markdown has been taken for what it means (`**Run**` is the word Run), so
 * that what is found is what is seen. `parseMarkdown` gives the blocks and
 * `inlineRuns` their text, the two the Help tab draws the document from, so a
 * place here is a place there: block `k` is the article's child `k`, and
 * `part` the item of its list or the row of its table.
 *
 * Letters are compared folded -- case, the accents on a letter, typographic
 * quotes and dashes against the ones a keyboard has -- one character for one,
 * so a place found in the folded text is the same place in the text itself,
 * which is how the words found are marked where they stand.
 */

import { parseMarkdown, inlineRuns } from './markdown.js';

/** What a keyboard types for what the documents print. */
const AS_TYPED = {
	'\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"',
	'\u00a0': ' ', '\u2009': ' ', '\u202f': ' ',
	'\u2010': '-', '\u2011': '-', '\u2012': '-', '\u2013': '-', '\u2014': '-', '\u2212': '-',
};

/**
 * Text as it is compared: lower case, a letter without its accent, and the
 * quotes, dashes and spaces of print as the ones typed. As long as the text
 * it is given, unit for unit.
 */
export function fold(text) {
	const s = String(text ?? '');
	let out = '';
	for (let i = 0; i < s.length; i++) {
		const ch = s[i];
		const code = s.charCodeAt(i);
		if (code < 128) {
			out += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : ch;
			continue;
		}
		const typed = AS_TYPED[ch];
		if (typed !== undefined) { out += typed; continue; }
		// A letter with an accent is its letter and the accent after it, taken
		// apart; half of a pair (an emoji, a rare letter) is left as it is.
		if (code >= 0xd800 && code <= 0xdfff) { out += ch; continue; }
		const apart = ch.normalize('NFD');
		const base = apart.length > 1 && apart.charCodeAt(0) < 128 ? apart[0] : ch;
		const low = base.toLowerCase();
		out += low.length === 1 ? low : ch;
	}
	return out;
}

/** How few letters are looked for: one letter is in every paragraph. */
export const FEWEST = 2;

/**
 * What a query asks for: its words, folded, each to be found somewhere in a
 * place, and what stands between double quotes as one run of text.
 *
 * @returns {string[]} empty where there is too little to look for
 */
export function queryTerms(query) {
	const q = fold(query).trim();
	const terms = [];
	const add = (t) => { if (t && !terms.includes(t)) terms.push(t); };
	const quoted = /"([^"]*)"/g;
	let rest = '';
	let from = 0;
	for (let m = quoted.exec(q); m; m = quoted.exec(q)) {
		rest += `${q.slice(from, m.index)} `;
		add(m[1].replace(/\s+/g, ' ').trim());
		from = quoted.lastIndex;
	}
	// A quote with no partner is not a word to look for.
	rest += q.slice(from).replace(/"/g, ' ');
	for (const word of rest.split(/\s+/)) add(word);
	if (terms.join('').length < FEWEST) return [];
	return terms;
}

/** The text of a line of Markdown as it reads. */
const plain = (text) => inlineRuns(text).map((run) => run.text).join('');

/**
 * Every place of a document that can be found, in the order it is read.
 *
 * @param {string} source the document's Markdown
 * @param {string} doc    which document it is
 * @returns {Array<{doc: string, block: number, part: number, head: boolean,
 *   kind: 'heading'|'text'|'item'|'row'|'code', level: number, id: string,
 *   text: string, folded: string, path: string[]}>}
 *   `block` is the block's place among the document's blocks, `part` the item
 *   of a list or the row of a table (-1 for a block that is one place), `head`
 *   a table's row of column names; `id` the heading's own, or that of the
 *   heading the place is under; `path` the headings it is under, outermost
 *   first, without the document's title
 */
export function searchIndex(source, doc) {
	const out = [];
	// The headings a place is under: level 2 and what is nested in it.
	const under = [];
	let id = '';
	const push = (block, part, kind, text, more = {}) => {
		const t = String(text ?? '').replace(/\s+/g, ' ').trim();
		if (!t) return;
		out.push({
			doc, block, part, head: false, kind, level: 0, id, text: t, folded: fold(t),
			path: under.map((h) => h.text), ...more,
		});
	};
	parseMarkdown(source).forEach((b, k) => {
		if (b.type === 'heading') {
			const text = plain(b.text);
			if (b.level >= 2) {
				while (under.length && under[under.length - 1].level >= b.level) under.pop();
				// The heading's own path is what it is under: it is not under itself.
				id = b.id;
				push(k, -1, 'heading', text, { level: b.level });
				under.push({ level: b.level, text });
			} else {
				under.length = 0;
				id = b.id;
				push(k, -1, 'heading', text, { level: b.level });
			}
		} else if (b.type === 'paragraph' || b.type === 'quote') {
			push(k, -1, 'text', plain(b.text));
		} else if (b.type === 'code') {
			// A fence that is a figure is drawn, and its body is the sketch
			// for what cannot draw it: not text anybody reads on the page.
			if (!/^figure\s/.test(b.language ?? '')) push(k, -1, 'code', b.text);
		} else if (b.type === 'list') {
			b.items.forEach((item, j) => push(k, j, 'item', plain(item)));
		} else if (b.type === 'table') {
			push(k, 0, 'row', b.head.map(plain).join(' \u00b7 '), { head: true });
			b.rows.forEach((row, j) => push(k, j, 'row', row.map(plain).join(' \u00b7 ')));
		}
	});
	return out;
}

/**
 * Where the terms stand in a folded text: every occurrence of each, as
 * `[from, to)`, in order, with those that touch or overlap made one.
 */
export function matchRanges(folded, terms) {
	const found = [];
	for (const term of terms) {
		if (!term) continue;
		for (let at = folded.indexOf(term); at >= 0; at = folded.indexOf(term, at + term.length)) {
			found.push([at, at + term.length]);
		}
	}
	found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const out = [];
	for (const r of found) {
		const last = out[out.length - 1];
		if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
		else out.push([r[0], r[1]]);
	}
	return out;
}

/**
 * The places of an index that have every term, the sections named after them
 * first -- a search for `tornado` is most often for the section called so --
 * and the rest in the order the document has them.
 *
 * @param {ReturnType<typeof searchIndex>} entries
 * @param {string[]} terms from `queryTerms`
 * @param {{most?: number}} [opts] how many are handed back; `total` counts all
 * @returns {{hits: Array<object>, total: number}}
 */
export function findPlaces(entries, terms, { most = 100 } = {}) {
	if (!terms.length) return { hits: [], total: 0 };
	const heads = [];
	const rest = [];
	for (const e of entries) {
		let has = true;
		for (const term of terms) {
			if (!e.folded.includes(term)) { has = false; break; }
		}
		if (!has) continue;
		(e.kind === 'heading' ? heads : rest).push(e);
	}
	const all = heads.length + rest.length;
	return { hits: [...heads, ...rest].slice(0, most), total: all };
}

/**
 * A place's text cut to the words found in it: a window about the first of
 * them, opened and closed between words, with what is found told apart.
 *
 * @returns {Array<{text: string, found: boolean}>} the pieces, in order;
 *   an ellipsis stands where the text goes on
 */
export function snippet(entry, terms, width = 110) {
	const { text, folded } = entry;
	const ranges = matchRanges(folded, terms);
	let from = 0;
	let to = text.length;
	if (text.length > width) {
		const first = ranges.length ? ranges[0][0] : 0;
		// A third of the window before the first word found, so that what it
		// is said about is read with it.
		from = Math.max(0, Math.min(first - Math.floor(width / 3), text.length - width));
		to = Math.min(text.length, from + width);
		// Between words, where one is near: a window that opens mid-word reads
		// as a misprint.
		if (from > 0) {
			const space = text.indexOf(' ', from);
			if (space >= 0 && space - from < 16 && space < first) from = space + 1;
		}
		if (to < text.length) {
			const space = text.lastIndexOf(' ', to);
			const lastEnd = ranges.reduce((m, r) => (r[0] < to ? Math.max(m, Math.min(r[1], to)) : m), from);
			if (space > from && to - space < 16 && space >= lastEnd) to = space;
		}
	}
	const out = [];
	const say = (a, b, found) => { if (b > a) out.push({ text: text.slice(a, b), found }); };
	if (from > 0) out.push({ text: '\u2026', found: false });
	let at = from;
	for (const [a, b] of ranges) {
		if (b <= from) continue;
		if (a >= to) break;
		const s = Math.max(a, from);
		const e = Math.min(b, to);
		say(at, s, false);
		say(s, e, true);
		at = e;
	}
	say(at, to, false);
	if (to < text.length) out.push({ text: '\u2026', found: false });
	return out;
}

/** The headings a place is under, as one line: `Scenes › Arrows between the shapes`. */
export function pathLine(entry, title = '') {
	const path = entry.kind === 'heading' ? [...entry.path, entry.text] : entry.path;
	return path.length ? path.join(' \u203a ') : title;
}
