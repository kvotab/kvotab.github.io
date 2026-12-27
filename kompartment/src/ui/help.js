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
 *
 * **A section named in the text is a link to it**, and what was being read is a
 * press away again: a reference is followed to look something up, and in
 * documents this long it ends up a hundred pages off. Every section has an
 * address, which is what those links and the contents are.
 */

import { renderMarkdown, outline, inlineRuns } from './markdown.js';
import { el, isRunKey } from './parts.js';
import { storedText, storeText } from './browserstore.js';
import { nobodyHasIt } from './keyboard.js';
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

/** Which document is showing, how wide, and the place in each of them (`placeNow`), across visits. */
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

/**
 * Where the reader has been, and what they went back from: places to go to, the
 * latest last (see `placeNow`). `by` is what the last step was taken by.
 */
const been = { back: [], ahead: [], by: '' };

/** How many places are kept to go back to. */
const MOST_BEEN = 50;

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
	// offset, so the place is put back from what the last scroll recorded.
	if (host.dataset.doc === doc.id) {
		if (!frame.loading && state.at.has(doc.id)) putPlace(frame, state.at.get(doc.id));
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
		b.addEventListener('click', () => visit(host, d.id));
		picker.append(b);
	}

	// The contents where they have no column of their own, which is in a narrow
	// window and at Full: opened over the text, and away once one is chosen.
	const list = el('button', { className: 'search-chip help-list', type: 'button', 'aria-expanded': 'false' }, 'Contents');
	list.addEventListener('click', () => listContents(host, !host.classList.contains('is-listing')));

	// Back and forward, as the Information view has them.
	const arrow = (sign, name, from, to) => {
		const b = el('button', { className: 'ghost info-arrow', type: 'button', disabled: true, 'aria-label': name }, sign);
		b.addEventListener('click', () => retrace(host, from, to));
		return b;
	};
	const back = arrow('←', 'Back to where you were in the Help', 'back', 'ahead');
	const ahead = arrow('→', 'Forward again in the Help', 'ahead', 'back');
	const steps = el('div', { className: 'help-steps' }, back, ahead);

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
		if (isRunKey(ev)) return;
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
			listContents(host, false);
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
	host.append(el('div', { className: 'help-head' }, picker, list, steps,
		el('div', { className: 'help-find' }, box, about), blurb,
		el('div', { className: 'help-measure' }, el('span', { className: 'hint' }, 'Width'), widths)));
	host.append(el('div', { className: 'help-split' }, toc, results, body));
	if (stamp) {
		host.append(el('div', { className: 'help-foot' },
			el('span', { className: 'build-stamp' }, `Build ${stamp}`),
			el('span', { className: 'hint' }, 'The date this copy was made. Older than you expected? '
				+ 'Reload ignoring the cache: \u2318\u21e7R on a Mac, Ctrl\u21e7R elsewhere.'),
			...beside.map(([label, run]) => {
				const b = el('button', { type: 'button', className: 'link-btn' }, label);
				b.addEventListener('click', run);
				return b;
			})));
	}

	const frame = {
		picker, list, back, ahead, box, blurb, toc, results, body,
		heads: [],          // the contents' links and the headings they go to
		loading: false,     // while a document is being read
		wide: 0,            // the text's width (`widthOf`) when its place was last seen to
		put: null,          // how far down it was scrolled by `putPlace`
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
		// Not while the text has a width that it has not been put right for, nor
		// where it was put: that is the place it had, and measured again it would
		// creep, a rounding at a time, as the edge of a window is drawn along.
		if ((frame.wide && widthOf(body) !== frame.wide) || body.scrollTop === frame.put) return;
		frame.put = null;
		const at = placeNow(host, frame);
		if (at) state.at.set(at.doc, at);
	};
	frame.mark = mark;
	// Another width is another number of lines above the place that is being
	// read: by the Width control, the window's edge, the panel beside the tab.
	if (typeof ResizeObserver !== 'undefined') {
		new ResizeObserver(() => {
			const wide = widthOf(body);
			if (!wide || wide === frame.wide) return;
			frame.wide = wide;
			if (!frame.loading && state.at.has(host.dataset.doc)) putPlace(frame, state.at.get(host.dataset.doc));
		}).observe(body);
	}
	body.addEventListener('scroll', mark, { passive: true });
	// The contents laid over the text give way to it: pressed, come to by Tab, or
	// with the keyboard at the section that was chosen.
	for (const kind of ['pointerdown', 'focusin']) body.addEventListener(kind, () => listContents(host, false));
	host.addEventListener('keydown', (ev) => {
		if (ev.key !== 'Escape' || !host.classList.contains('is-listing')) return;
		ev.preventDefault();
		ev.stopPropagation();
		listContents(host, false);
		list.focus();
	});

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

/** The contents over the text, where they have no column of their own, or away again. */
function listContents(host, on) {
	const { list, toc } = frames.get(host);
	host.classList.toggle('is-listing', on);
	list.classList.toggle('is-on', on);
	list.setAttribute('aria-expanded', String(on));
	// At the section being read, which is also what scrolls the list to it.
	if (on) (toc.querySelector('.is-here') ?? toc.firstElementChild)?.focus();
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
		const contents = outline(text);
		const named = new Map(contents.map((entry) => [plainOf(entry.text), entry.id]));
		body.replaceChildren(renderMarkdown(text, (run) => {
			const to = leadsTo(run, doc.id, named);
			return to && linkTo(host, to);
		}));

		// The heading elements are found once. Looking each of two dozen up by
		// id on every scroll event is a query storm for an answer that cannot
		// change while the document is on screen.
		for (const entry of contents) {
			const heading = body.querySelector(`#${CSS.escape(entry.id)}`);
			const link = linkTo(host, { doc: doc.id, id: entry.id }, { className: `help-link help-level-${entry.level}` });
			link.append(plainOf(entry.text));
			frame.heads.push({ link, heading });
			toc.append(link);
		}
		frame.loading = false;
		if (state.at.has(doc.id)) putPlace(frame, state.at.get(doc.id));
		else body.scrollTop = 0;
		frame.mark();
	}).catch((e) => {
		if (host.dataset.doc !== doc.id) return;
		frame.loading = false;
		// Not the one on show: asked for once more, it is read again.
		delete host.dataset.doc;
		const again = el('button', { type: 'button', className: 'ghost' }, 'Try again');
		again.addEventListener('click', async () => {
			await visit(host, doc.id);
			if (nobodyHasIt()) (body.querySelector('button') ?? frame.picker.querySelector('.is-on'))?.focus();
		});
		body.replaceChildren(el('p', { className: 'hint' },
			`${doc.title} could not be read (${e.message}). It is fetched when it is opened, from where this page `
			+ 'came from: the connection may be gone, or the server on this machine stopped.'),
		el('p', {}, again));
	});
	return frame.shown;
}

/**
 * Where a run of a document's text leads: an address in one of the two, or the
 * name of a section of the same one in italics, which is how *How it works*
 * refers to its own. Null for anything else.
 *
 * @param {{text: string, href?: string, em?: boolean}} run
 * @param {string} doc  the document it is in
 * @param {Map<string, string>} named  its sections, each by what it is called
 * @returns {{doc: string, id: string}|null}
 */
export function leadsTo(run, doc, named) {
	if (run.href) {
		const [file, id = ''] = run.href.split('#');
		const to = file ? DOCS.find((d) => d.file === file)?.id : doc;
		return to ? { doc: to, id } : null;
	}
	return run.em && named.has(run.text) ? { doc, id: named.get(run.text) } : null;
}

/** The address that opens the tool on this tab at a section, read in ./app.js as the page starts. */
export const addressOf = ({ doc, id }) => `?tab=help${doc === DOCS[0].id ? '' : `&doc=${doc}`}${id ? `#${id}` : ''}`;

/**
 * A link to a section. Pressed, it goes there on this page. With a key held, or
 * from the browser's own menu, it is its address: opened beside this page, or
 * copied for somebody else.
 */
function linkTo(host, to, attrs = {}) {
	const a = el('a', { ...attrs, href: addressOf(to) });
	a.addEventListener('click', (ev) => {
		if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
		ev.preventDefault();
		visit(host, to.doc, to.id);
	});
	return a;
}

/**
 * How wide the text is, to the fraction of a pixel, which `clientWidth` rounds away:
 * a tenth of one is another line here and there, and some lines more or fewer above
 * the place being read. Without the scrollbar; 0 where the text is not shown.
 */
function widthOf(body) {
	return body.clientWidth && body.getBoundingClientRect().width - (body.offsetWidth - body.clientWidth);
}

/**
 * The place being read: the first block in view, how far its top is from the
 * view's, and how much of it has gone past, as a share of its height. Not how
 * far the text is scrolled, which is another place once the text has another
 * width. Null while there is no text.
 */
function placeNow(host, frame) {
	const { body } = frame;
	if (frame.loading || !host.dataset.doc || body.offsetParent === null) return null;
	const top = body.getBoundingClientRect().top;
	const at = (k) => body.children[k].getBoundingClientRect();
	let lo = 0;
	let hi = body.children.length - 1;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (at(mid).bottom > top + 1) hi = mid;
		else lo = mid + 1;
	}
	const first = at(lo);
	const by = first.top - top;
	return { doc: host.dataset.doc, block: lo, by, past: by < 0 ? -by / first.height : 0 };
}

/** Puts a place where it was, at whatever width the text has: see `placeNow`. */
function putPlace(frame, place) {
	const { body } = frame;
	const block = body.children[place.block]?.getBoundingClientRect();
	if (!block) return;
	const by = place.past ? -place.past * block.height : place.by;
	body.scrollTop += block.top - body.getBoundingClientRect().top - by;
	frame.put = body.scrollTop;
	state.at.set(place.doc, place);
}

const samePlace = (a, b) => a?.doc === b?.doc && a?.block === b?.block && Math.abs(a.by - b.by) < 2;

/**
 * Keeps the place that was left, once another has been come to. The places of
 * one search gone through are one step, however many they were: *Back* is out
 * of the search.
 */
function keepPlace(host, frame, from, by) {
	if (!from || samePlace(from, placeNow(host, frame))) return;
	if (by !== 'search' || been.by !== 'search') been.back.push(from);
	if (been.back.length > MOST_BEEN) been.back.shift();
	been.by = by;
	been.ahead = [];
	markSteps(frame);
}

/** Which of the two arrows has somewhere to go. */
function markSteps({ back, ahead }) {
	const on = document.activeElement;
	back.disabled = !been.back.length;
	ahead.disabled = !been.ahead.length;
	// The one pressed has come to its end, and the other has the keyboard.
	if (on === back && back.disabled) ahead.focus();
	else if (on === ahead && ahead.disabled) back.focus();
}

/**
 * Goes to a section of either document, or to a document as it was left, and
 * keeps the place that was being read.
 *
 * @returns {Promise<boolean>} whether there is such a section
 */
async function visit(host, doc, id = '') {
	const from = frames.has(host) ? placeNow(host, frames.get(host)) : null;
	state.doc = doc;
	await renderHelp(host);
	const frame = frames.get(host);
	// Gone on to the other one while this one was read, or it cannot be read.
	if (host.dataset.doc !== doc || !frame.heads.length) return true;
	const at = id ? frame.body.querySelector(`#${CSS.escape(id)}`) : null;
	if (at) {
		// Instant, not smooth: gliding through a thousand lines to reach a
		// heading is slower than arriving at it.
		at.scrollIntoView({ block: 'start' });
		// With the keyboard on it: Tab, and the keys that scroll, go on from here.
		at.tabIndex = -1;
		at.focus({ preventScroll: true });
	}
	keepPlace(host, frame, from, 'link');
	return !id || !!at;
}

/** Back to the last place that was being read, or forward again to the one gone back from. */
async function retrace(host, from, to) {
	const frame = frames.get(host);
	const left = placeNow(host, frame);
	const place = been[from].pop();
	if (!place) return;
	if (left) been[to].push(left);
	been.by = '';
	markSteps(frame);
	listContents(host, false);
	state.doc = place.doc;
	await renderHelp(host);
	if (host.dataset.doc === place.doc && !frame.loading) putPlace(frame, place);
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
	been.by = '';
	const terms = queryTerms(search.query);
	if (!terms.length) {
		Object.assign(search, { terms: [], groups: [], hits: [], at: -1 });
		unmark(frame);
		listPlaces(host, frame);
		return;
	}
	listContents(host, false);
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
	const from = placeNow(host, frame);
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
	keepPlace(host, frame, from, 'search');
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

/** What there is to do beside it, `[label, run]` each: the windows that say more of this copy (./app.js). */
let beside = [];

export function setBuildStamp(build, more = []) {
	stamp = build;
	beside = more;
}

/**
 * The sections of the documents, for whatever lists places by name: each with
 * the document it is in and the headings it is under. A document that cannot
 * be read has none.
 *
 * @returns {Promise<Array<{doc: string, title: string, id: string, text: string, under: string}>>}
 */
export async function helpSections() {
	const read = await Promise.allSettled(DOCS.map(load));
	return DOCS.flatMap((doc, k) => {
		if (read[k].status !== 'fulfilled') return [];
		let under = '';
		return outline(read[k].value).map(({ level, text, id }) => {
			if (level === 2) under = text;
			return { doc: doc.id, title: doc.title, id, text: plainOf(text), under: level > 2 ? plainOf(under) : '' };
		});
	});
}

/** A heading as it reads, without the marks it is written with. */
const plainOf = (text) => inlineRuns(text).map((run) => run.text).join('');

/** Opens the tab with something looked for, for a search begun elsewhere. */
export async function searchHelp(host, query) {
	const shown = renderHelp(host);
	const frame = frames.get(host);
	frame.box.value = query;
	await shown;
	await look(host);
	frame.box.focus();
}

/**
 * Opens the tab at a section, for a link from elsewhere; or, with none named, a
 * document as it was left.
 *
 * @returns {Promise<boolean>} whether there is such a section
 */
export function goToHelp(host, docId, id) {
	return visit(host, DOCS.some((d) => d.id === docId) ? docId : DOCS[0].id, id);
}
