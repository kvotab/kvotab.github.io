/**
 * The Help tab: this project's own documentation, read inside the application.
 *
 * The files on disk rather than a copy written into the interface. `GUIDE.md`
 * is the user guide -- what the thing does, and how to work it; `INTERNALS.md`
 * says how it does it. Both answer questions
 * that come up while a model is open -- what a lookup table's `cyclic` flag
 * does, which solver to reach for, why a transfer's unit cannot be typed in --
 * and answering them meant leaving for a text editor.
 *
 * Fetched, not bundled: a copy pasted in here would be a second description of
 * the same behaviour, and the two would drift within a week.
 *
 * **The measure is the reader's to set.** Prose wants about 70 characters a
 * line and a reference table wants the whole window, and the same document is
 * both. So the width is a control rather than a constant, remembered between
 * visits, with the widest setting standing the contents down to give its
 * column back.
 *
 * **What is said in them can be looked for.** The contents name the sections;
 * the box beside the document picker finds words in the text of both
 * documents and lists every place, under the section it is in, where the
 * contents were -- see ./helpsearch.js for the rules. A place gone to is
 * scrolled to, in whichever document it is, with the words marked where they
 * stand.
 */

import { renderMarkdown, outline } from './markdown.js';
import { el } from './parts.js';
import { storedText, storeText } from './browserstore.js';
import { infoButton } from './infopanel.js';
import { panelTopic } from './panelinfo.js';
import {
	searchIndex, queryTerms, findPlaces, snippet, pathLine, matchRanges, fold,
} from './helpsearch.js';

/** The documents on offer, in the order they are useful. */
export const DOCS = [
	{ id: 'guide', file: 'GUIDE.md', title: 'Guide', blurb: 'What it does, and how to work it' },
	{
		id: 'internals',
		file: 'INTERNALS.md',
		title: 'How it works',
		blurb: 'The machinery behind it, and why it is arranged this way',
	},
];

/**
 * How wide the text may run, in order.
 *
 * `ch` rather than pixels because the thing being measured is characters per
 * line; `none` is the one that means "use the window", and takes the contents
 * column with it so the gain is the full 230 pixels rather than half of it.
 */
export const WIDTHS = [
	{ id: 'narrow', label: 'Narrow', measure: '62ch', title: 'About 62 characters a line' },
	{ id: 'normal', label: 'Normal', measure: '78ch', title: 'About 78 characters a line' },
	{ id: 'wide', label: 'Wide', measure: '104ch', title: 'About 104 characters a line' },
	{ id: 'full', label: 'Full', measure: 'none', title: 'The whole window, contents hidden' },
];

const WIDTH_KEY = 'boxflow.help.width';

/** The remembered measure, or the middle one. Storage may be unavailable. */
function savedWidth() {
	const id = storedText(WIDTH_KEY);
	return WIDTHS.find((w) => w.id === id) ?? WIDTHS[1];
}

/**
 * Puts the chosen measure on the panel.
 *
 * A custom property rather than a style on the article, so the stylesheet
 * keeps the rule and this keeps the number -- and so the `is-full` class can
 * fold the contents away in the same pass.
 */
function applyWidth(host, width) {
	host.style.setProperty('--help-measure', width.measure);
	host.classList.toggle('is-full', width.id === 'full');
}

/** Fetched once each; the files do not change while the page is open. */
const cache = new Map();

async function load(doc) {
	if (cache.has(doc.id)) return cache.get(doc.id);
	const answer = await fetch(doc.file);
	// A page that is not there answers too, with a page saying so: not the
	// document, and not to be kept as it.
	if (!answer.ok) throw new Error(`${answer.status}`);
	const text = await answer.text();
	cache.set(doc.id, text);
	return text;
}

/** Which document is showing, how wide, and where in it, across visits. */
const state = { doc: DOCS[0].id, at: new Map(), width: null };

/**
 * What is looked for, and where it was found: kept across visits to the tab
 * and from one document to the other, since a search is of both.
 *
 * `groups` is what each document answered, `hits` the places listed, in the
 * order they are listed; `at` the one gone to last; `ticket` tells an answer
 * that is no longer asked for.
 */
const search = { query: '', terms: [], groups: [], hits: [], at: -1, ticket: 0 };

/** Each document's places, made the first time something is looked for. */
const indexes = new Map();

/** How many places of a document are listed; the rest are counted. */
const MOST = 100;

/** The parts of the tab that stay while documents and answers change. */
const frames = new WeakMap();

/**
 * @param {HTMLElement} host
 * @returns {Promise<void>} done once the document on show is drawn
 */
export function renderHelp(host) {
	const doc = DOCS.find((d) => d.id === state.doc) ?? DOCS[0];
	// Read from storage once per session, then kept in memory: the setting is
	// changed far more often than the tab is opened.
	if (!state.width) state.width = savedWidth();
	applyWidth(host, state.width);
	const frame = frames.get(host) ?? build(host);

	// Drawn again only when the document changes: coming back to the tab should
	// find the page where it was left, not at the top again. The panel is
	// hidden with `display: none` between visits, which loses the scroll
	// offset, so it is put back from what the last scroll recorded.
	if (host.dataset.doc === doc.id) {
		if (!frame.loading && state.at.has(doc.id)) frame.body.scrollTop = state.at.get(doc.id);
		return frame.shown;
	}
	return showDoc(host, frame, doc);
}

/** The tab's own parts, made once: the head, the two columns, the foot. */
function build(host) {
	host.replaceChildren();

	const picker = el('div', { className: 'help-picker' });
	for (const d of DOCS) {
		const b = el('button', { className: 'search-chip', type: 'button', title: d.blurb }, d.title);
		b.dataset.doc = d.id;
		b.addEventListener('click', () => { state.doc = d.id; renderHelp(host); });
		picker.append(b);
	}

	// What is said in either document, looked for. `search` for the browser's
	// own cross to empty it with.
	const box = el('input', {
		type: 'search', className: 'search-input help-search', value: search.query,
		placeholder: 'Search the Help', spellcheck: false, autocomplete: 'off',
		'aria-label': 'Search the Guide and How it works',
	});
	// What the box takes and its keys, said by an (i) to its right and not by
	// a tooltip: more than a sentence, and wanted while typing.
	const about = infoButton('panel:help', () => panelTopic('help'));
	// Looked for a moment after the typing stops: a list drawn again at every
	// letter is a list nobody can read.
	let waiting = 0;
	box.addEventListener('input', () => {
		clearTimeout(waiting);
		waiting = setTimeout(() => look(host), 140);
	});
	box.addEventListener('keydown', (ev) => {
		if (ev.key === 'Enter') {
			ev.preventDefault();
			// What has just been typed is looked for first, then gone to.
			clearTimeout(waiting);
			const step = ev.shiftKey ? -1 : 1;
			const fresh = box.value !== search.query ? look(host) : Promise.resolve();
			fresh.then(() => {
				const n = search.hits.length;
				if (n) go(host, ((search.at < 0 && step < 0 ? 0 : search.at) + step + n) % n);
			});
		} else if (ev.key === 'Escape' && box.value) {
			// The box emptied, and the key spent: nothing behind it closes too.
			ev.preventDefault();
			ev.stopPropagation();
			clearTimeout(waiting);
			box.value = '';
			look(host);
		}
	});

	// The measure. A group rather than a menu because there are four of them
	// and the one in force has to be visible without opening anything.
	const widths = el('div', { className: 'help-widths', role: 'group', 'aria-label': 'Text width' });
	for (const w of WIDTHS) {
		const b = el('button', {
			className: `search-chip${w.id === state.width.id ? ' is-on' : ''}`,
			type: 'button', title: w.title, 'aria-pressed': String(w.id === state.width.id),
		}, w.label);
		b.addEventListener('click', () => {
			state.width = w;
			storeText(WIDTH_KEY, w.id);
			applyWidth(host, w);
			for (const other of widths.children) {
				const on = other === b;
				other.classList.toggle('is-on', on);
				other.setAttribute('aria-pressed', String(on));
			}
		});
		widths.append(b);
	}

	const blurb = el('span', { className: 'hint help-blurb' });
	const toc = el('nav', { className: 'help-toc' });
	// Where the contents are, while something is looked for: the places found.
	const results = el('nav', { className: 'help-results', 'aria-label': 'Places found' });
	const body = el('article', { className: 'help-doc' });
	host.append(el('div', { className: 'help-head' }, picker, box, about, blurb,
		el('span', { className: 'help-spacer' }),
		el('span', { className: 'hint help-width-label' }, 'Width'), widths));
	host.append(el('div', { className: 'help-split' }, toc, results, body));
	if (stamp) {
		host.append(el('div', { className: 'help-foot' },
			el('span', { className: 'build-stamp' }, `Build ${stamp}`),
			el('span', { className: 'hint' }, 'The date this copy was made. Older than you expected? '
				+ 'Reload ignoring the cache: \u2318\u21e7R on a Mac, Ctrl\u21e7R elsewhere.')));
	}

	const frame = {
		picker, box, blurb, toc, results, body,
		heads: [],          // the contents' links and the headings they go to
		loading: false,     // while a document is being read
		shown: Promise.resolve(),
		marks: [],          // the words marked in the text, to take the marks off
		found: null,        // the place gone to
		buttons: [],        // the listed places, as `search.hits` has them
	};
	frames.set(host, frame);

	// The heading you are reading is marked in the contents, which on a
	// document this long is the difference between a list and a map.
	const mark = () => {
		if (frame.loading) return;
		const top = body.getBoundingClientRect().top;
		let current = null;
		for (const { link, heading } of frame.heads) {
			if (heading && heading.getBoundingClientRect().top - top <= 12) current = link;
		}
		for (const { link } of frame.heads) link.classList.toggle('is-here', link === current);
		state.at.set(host.dataset.doc, body.scrollTop);
	};
	frame.mark = mark;
	body.addEventListener('scroll', mark, { passive: true });

	// `/` goes to the box, as it does on most pages with one, while this tab
	// is the one in front and nothing is being typed anywhere.
	document.addEventListener('keydown', (ev) => {
		if (ev.key !== '/' || ev.metaKey || ev.ctrlKey || ev.altKey || ev.defaultPrevented) return;
		if (!host.isConnected || host.offsetParent === null) return;
		const on = ev.target;
		if (on?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(on?.tagName)) return;
		if (document.querySelector('dialog[open]')) return;
		ev.preventDefault();
		box.focus();
		box.select();
	});

	// A search left standing when the tab was last drawn is listed again.
	if (search.query) look(host);
	return frame;
}

/** One document put on show: its contents down the side and its text. */
function showDoc(host, frame, doc) {
	const { toc, body } = frame;
	host.dataset.doc = doc.id;
	for (const b of frame.picker.children) b.classList.toggle('is-on', b.dataset.doc === doc.id);
	frame.blurb.textContent = doc.blurb;
	toc.setAttribute('aria-label', `${doc.title} contents`);
	toc.replaceChildren();
	// What was marked went with the text it was marked in.
	frame.heads = [];
	frame.marks = [];
	frame.found = null;
	frame.loading = true;
	body.replaceChildren(el('p', { className: 'hint' }, `Reading ${doc.file}…`));

	frame.shown = load(doc).then((text) => {
		if (host.dataset.doc !== doc.id) return; // switched away while it loaded
		body.replaceChildren(renderMarkdown(text));

		// The heading elements are found once. Looking each of two dozen up by
		// id on every scroll event is a query storm for an answer that cannot
		// change while the document is on screen.
		for (const entry of outline(text)) {
			const heading = body.querySelector(`#${CSS.escape(entry.id)}`);
			const link = el('button', {
				className: `help-link help-level-${entry.level}`, type: 'button',
			}, entry.text);
			// Instant, not smooth: gliding through a thousand lines to reach a
			// heading is slower than arriving at it.
			link.addEventListener('click', () => heading?.scrollIntoView({ block: 'start' }));
			frame.heads.push({ link, heading });
			toc.append(link);
		}
		frame.loading = false;
		body.scrollTop = state.at.get(doc.id) ?? 0;
		frame.mark();
	}).catch((e) => {
		if (host.dataset.doc !== doc.id) return;
		frame.loading = false;
		body.replaceChildren(el('p', { className: 'hint' },
			`${doc.file} could not be read (${e.message}). `
			+ 'It is read from the folder this page is served from, so a page '
			+ 'opened straight off the disk cannot fetch it — serve the folder '
			+ 'instead: python3 serve.py'));
	});
	return frame.shown;
}

/**
 * Looks for what the box holds, in both documents, and lists what is found
 * where the contents were. An empty box gives the contents back.
 */
async function look(host) {
	const frame = frames.get(host);
	if (!frame) return;
	const ticket = ++search.ticket;
	search.query = frame.box.value;
	const terms = queryTerms(search.query);
	if (!terms.length) {
		Object.assign(search, { terms: [], groups: [], hits: [], at: -1 });
		unmark(frame);
		listPlaces(host, frame);
		return;
	}
	// Both documents, whichever is on show: each read once, and its places
	// listed once. One that cannot be read is said, and the other answers.
	const read = await Promise.allSettled(DOCS.map(load));
	if (ticket !== search.ticket) return;
	const groups = [];
	DOCS.forEach((doc, k) => {
		if (read[k].status !== 'fulfilled') { groups.push({ doc, hits: [], total: 0, unread: true }); return; }
		if (!indexes.has(doc.id)) indexes.set(doc.id, searchIndex(read[k].value, doc.id));
		groups.push({ doc, ...findPlaces(indexes.get(doc.id), terms, { most: MOST }) });
	});
	Object.assign(search, { terms, groups, hits: groups.flatMap((g) => g.hits), at: -1 });
	unmark(frame);
	listPlaces(host, frame);
}

/** The places found, where the contents were; or the contents, with nothing looked for. */
function listPlaces(host, frame) {
	const { results } = frame;
	const looking = search.terms.length > 0;
	host.classList.toggle('is-searching', looking);
	results.replaceChildren();
	frame.buttons = [];
	if (!looking) return;
	const total = search.groups.reduce((n, g) => n + g.total, 0);
	// Said aloud as well as shown: the list is drawn again as the box is typed in.
	results.append(el('p', { className: 'help-results-count', role: 'status' },
		total === 0 ? 'Nothing in the Help has that.'
			: `${total.toLocaleString()} ${total === 1 ? 'place' : 'places'} \u00b7 Enter goes to the next`));
	if (total === 0) {
		results.append(el('p', { className: 'hint help-results-none' },
			search.terms.length > 1
				? 'Every word has to be in the same paragraph, list item or table row. Fewer words find more.'
				: 'Part of a word finds it too: “sorp” finds sorption.'));
	}
	let n = 0;
	for (const g of search.groups) {
		if (g.unread) {
			results.append(el('p', { className: 'hint help-results-none' }, `${g.doc.file} could not be read.`));
			continue;
		}
		if (!g.total) continue;
		results.append(el('div', { className: 'help-results-doc' },
			el('span', {}, g.doc.title), el('span', { className: 'help-results-n' }, g.total.toLocaleString())));
		for (const hit of g.hits) {
			const at = n++;
			const text = el('span', { className: 'help-hit-text' },
				...snippet(hit, search.terms).map((p) => (p.found ? el('mark', {}, p.text) : p.text)));
			// A heading is its own line; anything else is said under the
			// headings it is found under.
			const where = hit.kind === 'heading' ? hit.path.join(' \u203a ') : pathLine(hit, g.doc.title);
			const b = el('button', {
				type: 'button', className: `help-hit${hit.kind === 'heading' ? ' is-heading' : ''}`,
			}, where ? el('span', { className: 'help-hit-where' }, where) : null, text);
			b.addEventListener('click', () => go(host, at));
			frame.buttons.push(b);
			results.append(b);
		}
		if (g.total > g.hits.length) {
			results.append(el('p', { className: 'hint help-results-more' },
				`and ${(g.total - g.hits.length).toLocaleString()} more in ${g.doc.title === 'Guide' ? 'the Guide' : g.doc.title}: `
				+ 'another word narrows them.'));
		}
	}
	results.scrollTop = 0;
}

/** The element a place is: the block, or the item or the row of it. */
function placeOf(body, hit) {
	const block = body.children[hit.block];
	let at = block ?? null;
	if (block && hit.kind === 'item') at = block.children[hit.part] ?? block;
	if (block && hit.kind === 'row') {
		const table = block.querySelector('table');
		at = (hit.head ? table?.tHead?.rows[0] : table?.tBodies[0]?.rows[hit.part]) ?? block;
	}
	// Checked against what was found: should the document ever be drawn other
	// than block for block, the section is still the right place to arrive.
	const has = at && search.terms.every((t) => fold(at.textContent).includes(t) || hit.kind === 'row');
	if (has) return at;
	return hit.id ? body.querySelector(`#${CSS.escape(hit.id)}`) : at;
}

/** Goes to a listed place: its document put on show, scrolled to, its words marked. */
async function go(host, n) {
	const frame = frames.get(host);
	const hit = search.hits[n];
	if (!frame || !hit) return;
	search.at = n;
	frame.buttons.forEach((b, k) => b.classList.toggle('is-here', k === n));
	frame.buttons[n]?.scrollIntoView({ block: 'nearest' });
	state.doc = hit.doc;
	await renderHelp(host);
	if (search.hits[n] !== hit || host.dataset.doc !== hit.doc) return; // looked for something else meanwhile
	unmark(frame);
	const at = placeOf(frame.body, hit);
	if (!at) return;
	frame.marks = markWords(at, search.terms);
	frame.found = at;
	at.classList.add('help-found');
	// In the middle, with what is said before it in view, rather than at the
	// very top as a heading from the contents is.
	at.scrollIntoView({ block: 'center' });
}

/**
 * Marks the words found where they stand in an element's text, which may be
 * in pieces: `the **Run** button` is three pieces, and `run button` is in two
 * of them.
 *
 * @returns {HTMLElement[]} the marks, to take off again
 */
function markWords(root, terms) {
	const pieces = [];
	let text = '';
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		pieces.push({ node, from: text.length, to: text.length + node.nodeValue.length });
		text += node.nodeValue;
	}
	const marks = [];
	// Last first, and within a piece the later part first: cutting a piece
	// leaves what is before the cut where it was.
	const ranges = matchRanges(fold(text), terms);
	for (let r = ranges.length - 1; r >= 0; r--) {
		const [a, b] = ranges[r];
		for (let k = pieces.length - 1; k >= 0; k--) {
			const { node, from, to } = pieces[k];
			const s = Math.max(a, from);
			const e = Math.min(b, to);
			if (e <= s) continue;
			node.splitText(e - from);
			const word = node.splitText(s - from);
			const mark = el('mark', { className: 'help-mark' });
			word.replaceWith(mark);
			mark.append(word);
			marks.push(mark);
		}
	}
	return marks;
}

/** Takes the marks off again, and leaves the text as it was. */
function unmark(frame) {
	for (const mark of frame.marks) {
		const parent = mark.parentNode;
		if (!parent) continue;
		mark.replaceWith(...mark.childNodes);
		parent.normalize();
	}
	frame.marks = [];
	frame.found?.classList.remove('help-found');
	frame.found = null;
}

/**
 * Which build of the application this is, for the line at the foot of the tab.
 * It used to stand in the footer beside every run's statistics, where it was
 * read once a month and in the way the rest of the time; this is where anybody
 * looking for what version they have looks.
 */
let stamp = null;

export function setBuildStamp(build) {
	stamp = build;
}

/** Opens the tab at a particular heading, for a link from elsewhere. */
export function goToHelp(host, docId, headingId) {
	state.doc = DOCS.some((d) => d.id === docId) ? docId : DOCS[0].id;
	// A different document is drawn; the same one is already there.
	if (host.dataset.doc !== state.doc) renderHelp(host);
	if (!headingId) return;
	const find = () => host.querySelector(`.help-doc #${CSS.escape(headingId)}`);
	// The document may still be loading: the Guide is a large file, read on
	// the first visit to the tab. Asked again every tenth of a second for as
	// long as a slow connection could reasonably take, then given up.
	let tries = 0;
	const jump = () => {
		const at = find();
		if (at) { at.scrollIntoView({ block: 'start' }); return; }
		if (++tries < 50) setTimeout(jump, 100);
	};
	jump();
}
