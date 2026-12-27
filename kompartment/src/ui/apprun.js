/**
 * The app, running: its title, its pages, and its parts -- and nothing else
 * of the editor.
 *
 * Laid out on the same grid the designer places parts on (./appdesigner.js),
 * across the whole window, and in one column, in reading order, where the
 * window is too narrow for twelve: see `.app-run` in css/app.css. The parts
 * are live here. Moving a control is the page's to act on (`set` in the
 * context, see ./appwidgets.js); when the run it asks for comes back, the
 * page calls `refreshAppRun` and the results are drawn again in place, so a
 * chart that has been zoomed into stays zoomed.
 *
 * A page that holds a Time slider has a time on show (./appclock.js): the
 * page's clock is made with the page, handed to every part in its context,
 * and when the time moves each part that follows it is told (`tick`) -- told,
 * not updated, because a slider played at eleven steps a second must not
 * lay out every chart again at each of them.
 *
 * The page is drawn at a size its user chooses, at the end of the bar: see
 * "the size the page is drawn at" below.
 */

import { el } from './parts.js';
import { buildComponent, gridItem } from './appwidgets.js';
import { pageClock } from './appclock.js';
import { wearTheme, ROW, GAP } from './appdesigner.js';
import * as apps from '../domain/apps.js';
import { usesSpread } from '../domain/appinputs.js';
import { homeLink, endButtons } from './sitechrome.js';
import { storedText, storeText } from './browserstore.js';

let root = null;
let hooks = null;
/** The parts on screen: `{id, c, widget}`. */
let drawn = [];
/** Which page is up. The page's, not the model's. */
let page = 0;
/** The time on show on the page that is up, where it has a Time slider. */
let clock = null;
/** How many rows the page that is up has, for Fit. */
let pageRows = 0;
/** What watches the room the page has, for Fit: one for each drawing of the page. */
let watcher = null;

// --- the size the page is drawn at ---------------------------------------------------
//
// At 100% a page is 1400 pixels wide at most, and as wide as the window where
// that is narrower: on a wide window it stood in the middle at that size,
// with the rest of the window empty and no way to have it larger. Its user
// can now choose a size, at the end of the bar: smaller, larger, back to
// 100%, or Fit -- the whole page in the window, as large as it will go.
//
// By CSS `zoom` on the sheet the parts are on: the page is laid out again at
// the size, as the browser's own zoom lays out a page, so its words, charts
// and scenes are drawn larger rather than stretched, and a window too narrow
// for the page at the size lays it out narrower, in one column where it is as
// narrow as a phone. A canvas is drawn in its own pixels and a pointer read
// in the window's, which the chart, the scene and the profile allow for
// (`cssZoom` in ./canvasparts.js). The bar keeps its size.
//
// The size its user chooses is kept by the browser, not the model: a size
// is the screen's, and the same app on another screen wants another. An app
// can say it opens at Fit instead (`size: 'fit'`, the designer's Size), for a
// page meant to fill whatever screen it is shown on: each time it is opened,
// whatever was chosen before, and the buttons still change it while it is
// open. Not on a phone, which has its own pinch, nor in a browser whose
// `zoom` is not yet the standard one (no `currentCSSZoom`), where a pointer
// over a canvas would be read wrongly.

/** The sizes Smaller and Larger step through, as a browser's own zoom does. */
export const APP_SIZES = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
const SIZE_MIN = APP_SIZES[0];
const SIZE_MAX = APP_SIZES[APP_SIZES.length - 1];
/** How wide a page is at 100% at most: `.app-run-sheet > .app-grid` in css/app.css. */
export const PAGE_WIDTH = 1400;
const SIZE_KEY = 'kompartment.appSize';
/** A phone, where the page is one column and the size is the browser's pinch: as css/app.css says it. */
const PHONE = '(max-width: 640px)';

const clampSize = (k) => Math.min(SIZE_MAX, Math.max(SIZE_MIN, k));

/** The size its user last chose, as the browser keeps it: `fit`, or the size `k`. */
let chosen = (() => {
	const text = storedText(SIZE_KEY);
	if (text === 'fit') return { fit: true, k: 1 };
	const k = Number(text);
	return { fit: false, k: text != null && Number.isFinite(k) && k > 0 ? clampSize(k) : 1 };
})();
/** The size the app is drawn at now: what its user chose, or Fit where the app opens at it. */
let sized = chosen;
/** Whether the app has just been opened, and opens at the size it says on its next drawing. */
let opening = true;

/** Whether the page can be drawn at another size here. */
function sizable() {
	return typeof Element !== 'undefined' && 'currentCSSZoom' in Element.prototype
		&& typeof matchMedia === 'function' && !matchMedia(PHONE).matches;
}

/**
 * The size at which the whole page is in the room it has, as large as it
 * will go: its rows in the height, and its width at 100% in the width -- but
 * a window narrower than a page at 100% never makes it smaller, since at
 * 100% the page is laid out narrower then.
 *
 * @param {{width: number, height: number, rows: number}} room  the room in
 *   pixels, and how many rows the page has
 */
export function fitSize({ width, height, rows }) {
	if (!(width > 0 && height > 0 && rows > 0)) return 1;
	const tall = rows * ROW + (rows - 1) * GAP;
	// Floored to a hundredth: a page a hair taller than the room, by rounding,
	// would grow a scrollbar, which takes width, which a fit to the width
	// would then follow down.
	return clampSize(Math.floor(100 * Math.min(Math.max(1, width / PAGE_WIDTH), height / tall)) / 100);
}

/** The next of `APP_SIZES` from `k`: up for `dir` 1, down for -1; null past the end. */
export function stepSize(k, dir) {
	const next = dir > 0 ? APP_SIZES.find((s) => s > k + 1e-9) : APP_SIZES.findLast((s) => s < k - 1e-9);
	return next ?? null;
}

/** The size as the bar says it: `100%`. */
export const sizeText = (k) => `${Math.round(k * 100)}%`;

/**
 * The room the page has: the body's box inside its padding -- its scrollbar's
 * room included, since a page drawn at Fit's size needs none. Measured
 * without, a page drawn larger, with a scrollbar, would fit smaller than the
 * same page at 100%, without.
 */
function roomOf(body) {
	const s = getComputedStyle(body);
	return {
		width: body.offsetWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight),
		height: body.offsetHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom),
		rows: pageRows,
	};
}

/** The size the page is to be drawn at now: the one chosen, or Fit's in the room there is; null where there is no room yet. */
function sizeNow(body) {
	if (!sizable()) return 1;
	if (!sized.fit) return sized.k;
	if (!pageRows) return 1;
	const room = roomOf(body);
	return room.width > 0 && room.height > 0 ? fitSize(room) : null;
}

/**
 * Draws the page at the size it is to be: the sheet's zoom, and the parts
 * drawn on a canvas painted again, since the dots a canvas holds follow its
 * size on the screen and it is not told of a zoom that leaves its own size
 * as it was. The view keeps the same part of the page at its top.
 */
function applySize() {
	const body = root?.querySelector('.app-run-body');
	const sheet = body?.querySelector('.app-run-sheet');
	if (!sheet) return;
	const k = sizeNow(body);
	if (k == null) return;
	const was = Number(sheet.style.zoom) || 1;
	if (Math.abs(k - was) > 1e-9) {
		const top = body.scrollTop;
		sheet.style.zoom = k === 1 ? '' : String(k);
		body.scrollTop = (top * k) / was;
		redrawAppRun();
	}
	// Laid out in one column where the page at its size is as narrow as a
	// phone's (css/app.css): only larger, since smaller is wider.
	sheet.classList.toggle('is-larger', k > 1);
	paintSize(k);
}

/** The bar's size buttons, as the size is. */
function paintSize(k) {
	const group = root?.querySelector('.app-run-size');
	if (!group) return;
	group.hidden = !sizable();
	const level = group.querySelector('.app-run-level');
	level.textContent = sizeText(k);
	level.setAttribute('aria-label', `${sizeText(k)}: back to 100%`);
	group.querySelector('.app-run-smaller').disabled = k <= SIZE_MIN + 1e-9;
	group.querySelector('.app-run-larger').disabled = k >= SIZE_MAX - 1e-9;
	group.querySelector('.app-run-fit').setAttribute('aria-pressed', String(sized.fit));
}

/** A size chosen: kept, and the page drawn at it. */
function chooseSize(next) {
	chosen = next;
	sized = next;
	storeText(SIZE_KEY, next.fit ? 'fit' : String(next.k));
	applySize();
}

/** The size the page is drawn at now, as the bar says it. */
function shownSize() {
	return Number(root?.querySelector('.app-run-sheet')?.style.zoom) || 1;
}

/**
 * The size at the end of the bar: smaller, the size itself, which takes it
 * back to 100%, larger, and Fit, which stays on -- from page to page and as
 * the window changes -- until it is pressed again or another size is chosen.
 * As the Matrix's zoom reads, in plainer words for whoever uses the app.
 */
function sizeGroup() {
	const button = (text, title, act, className) => {
		const b = el('button', { type: 'button', className: `ghost ${className}`, title, 'aria-label': title }, text);
		b.addEventListener('click', act);
		return b;
	};
	const step = (dir) => {
		const next = stepSize(shownSize(), dir);
		if (next != null) chooseSize({ fit: false, k: next });
	};
	return el('div', { className: 'app-run-size', role: 'group', 'aria-label': 'Size of the page' },
		button('−', 'Smaller', () => step(-1), 'app-run-smaller'),
		button(sizeText(1), 'Back to 100%', () => chooseSize({ fit: false, k: 1 }), 'app-run-level'),
		button('+', 'Larger', () => step(1), 'app-run-larger'),
		button('Fit', 'Fit: the whole page in the window, as large as it will go', () => chooseSize(
			sized.fit ? { fit: false, k: shownSize() } : { fit: true, k: sized.k }), 'app-run-fit'));
}

/** Watches the room the page has, for Fit: a window made larger has the page larger. */
function watchRoom(body) {
	watcher?.disconnect();
	watcher = null;
	if (typeof ResizeObserver === 'undefined') return;
	// Every size, not Fit's alone: a window made as narrow as a phone draws
	// the page at 100%, and one made wider again at the size chosen. The
	// body's outer box, which its scrollbar coming and going leaves as it
	// was: a size drawn here brings one or takes it away, and a box this
	// watches changing in its own turn is a loop the browser reports.
	watcher = new ResizeObserver(() => applySize());
	watcher.observe(body, { box: 'border-box' });
}

/** The time on show moved, or began or stopped being played: every part that follows it. */
function tickAll() {
	for (const d of drawn) d.widget.tick?.();
}

/** The parts' context, with the page's time read from the run in it. */
function contextNow() {
	const ctx = hooks.context();
	ctx.clock = clock?.read(ctx.results) ?? null;
	return ctx;
}

/** Back to the first page: a different model, or a fresh start of the app. */
export function resetAppRun(at = 0) {
	page = Math.max(0, at | 0);
	opening = true;
}

/**
 * Draws the running app into `host`.
 *
 * @param {HTMLElement} host
 * @param {object} h  what the page provides: `raw()`, `context()` (see
 *   ./appwidgets.js), `status()` -- `{running, sampling, fraction, owed,
 *   spreadOwed, problem}` --, `run()`, `sample()`, `stop()`, `canEdit()`,
 *   `leave()` and `time()`, the time on show as the session keeps it
 */
export function renderAppRun(host, h) {
	root = host;
	hooks = h;
	for (const d of drawn) d.widget.destroy?.();
	drawn = [];
	clock?.stop();
	clock = null;
	const app = apps.readApp(hooks.raw());
	if (!app) { host.replaceChildren(); return; }
	page = Math.min(page, app.pages.length - 1);
	wearTheme(host, app);
	// Opened: at Fit where the app says so, and otherwise at what its user chose.
	if (opening) {
		opening = false;
		sized = app.size === 'fit' ? { fit: true, k: chosen.k } : chosen;
	}

	const title = app.title || String(hooks.raw()?.name ?? '') || 'App';
	const run = el('button', { type: 'button', className: 'primary app-run-go', title: 'Run the model at the values the controls hold (⌘↵)' }, 'Run');
	run.addEventListener('click', () => hooks.run());
	if (app.run === 'button') run.dataset.always = 'yes';
	run.hidden = app.run !== 'button';
	// The spread, where anything on the app reads it and it is sampled when
	// asked: the one button that says so, whatever page is showing.
	const spread = el('button', {
		type: 'button', className: 'app-run-spread',
		title: `Run the model ${app.realisations.toLocaleString()} times at the controls, drawing every input that carries a distribution`,
	}, 'Run the spread');
	spread.addEventListener('click', () => hooks.sample());
	spread.hidden = !usesSpread(app) || app.spread_when !== 'button';
	const stop = el('button', { type: 'button', className: 'app-run-stop', title: 'Stop the run', hidden: true }, 'Stop');
	stop.addEventListener('click', () => hooks.stop());
	const edit = el('button', { type: 'button', className: 'ghost app-run-edit', title: 'Back to the editor (Esc)' }, 'Edit');
	edit.addEventListener('click', () => hooks.leave());
	edit.hidden = !hooks.canEdit();
	// Framed in the site's page, the bar has the page's full window too (and
	// in it the site's mark and light/dark switch), as the editor's does: an
	// app is the whole of what its user sees. See ./sitechrome.js.
	const bar = el('header', { className: 'app-run-bar' },
		homeLink(),
		el('div', { className: 'app-run-titles' },
			el('h1', { className: 'app-run-title' }, title),
			app.description ? el('p', { className: 'app-run-sub' }, app.description) : null),
		el('span', { className: 'spacer' }),
		el('span', { className: 'app-run-status', role: 'status', 'aria-live': 'polite' }),
		el('progress', { className: 'app-run-progress', max: 1, value: 0, hidden: true }),
		stop, spread, run, edit, sizeGroup(), ...endButtons());

	const tabs = app.pages.length > 1
		? el('nav', { className: 'app-run-pages', role: 'tablist', 'aria-label': 'Pages' },
			...app.pages.map((p, i) => {
				const b = el('button', {
					type: 'button', role: 'tab', className: `app-run-page${i === page ? ' is-on' : ''}`,
					'aria-selected': String(i === page),
				}, p.name);
				b.addEventListener('click', () => {
					if (page === i) return;
					page = i;
					renderAppRun(root, hooks);
				});
				return b;
			}))
		: null;

	const grid = el('div', { className: 'app-grid app-run-grid' });
	const shown = app.pages[page].components;
	pageRows = shown.length ? apps.rowsOf(shown) : 0;
	grid.style.setProperty('--rows', String(Math.max(1, pageRows)));
	clock = pageClock(shown, { kept: hooks.time?.() ?? {}, onMove: tickAll });
	const ctx = contextNow();
	// In the order the page is read in, which is the order it is tabbed
	// through and stacked in on a narrow window: see `stackOrder`.
	for (const c of apps.stackOrder(shown)) {
		const widget = buildComponent(c, ctx);
		grid.append(gridItem(c, widget.node));
		drawn.push({ id: c.id, c, widget });
	}
	const empty = shown.length ? null : el('p', { className: 'app-run-empty' }, 'This page has nothing on it.');
	// The sheet is what is drawn at the size chosen; the body round it scrolls.
	const body = el('div', { className: 'app-run-body', tabIndex: -1 }, el('div', { className: 'app-run-sheet' }, grid, empty));
	host.replaceChildren(...[bar, tabs,
		el('div', { className: 'app-run-banner', role: 'alert', hidden: true }),
		body].filter(Boolean));
	applySize();
	watchRoom(body);
	paintAppRunStatus();
}

/**
 * The parts again, where they are: the results after a run, and the inputs
 * after one of them moved -- all but `except`, the one being moved, which
 * already shows where it is and would fight the pointer if set from here.
 * A control moving changes no result until its run is in, so `outputs` is
 * false then: redrawing every chart per pointer move was redrawing the same
 * numbers.
 */
export function refreshAppRun({ inputs = true, outputs = true, except = null } = {}) {
	if (!root || !hooks || root.hidden) return;
	const ctx = contextNow();
	for (const d of drawn) {
		const isInput = apps.INPUT_TYPES.has(d.c.type);
		if (isInput ? (!inputs || d.id === except) : !outputs) continue;
		d.widget.update?.(ctx);
	}
	paintAppRunStatus();
}

/** Takes the app off the page, and lets its charts go: each watches its box for a resize. */
export function closeAppRun() {
	for (const d of drawn) d.widget.destroy?.();
	drawn = [];
	clock?.stop();
	clock = null;
	watcher?.disconnect();
	watcher = null;
	root?.replaceChildren();
}

/** Every chart drawn again: the theme changed, and a canvas does not follow on its own. */
export function redrawAppRun() {
	for (const d of drawn) d.widget.redraw?.();
}

/**
 * What the app is doing, in the title bar, and what stops it, under it.
 *
 * A run in flight is a word and a bar; a change still to be run -- in an app
 * that runs when asked, or whose run was stopped -- says so beside the button
 * that runs it; a model that cannot run says why, since somebody using the
 * app has no other place to find out.
 */
export function paintAppRunStatus() {
	if (!root || !hooks) return;
	const s = hooks.status();
	const status = root.querySelector('.app-run-status');
	const bar = root.querySelector('.app-run-progress');
	const banner = root.querySelector('.app-run-banner');
	if (status) {
		status.textContent = s.sampling ? 'Sampling the spread…'
			: s.running ? 'Running…'
				: s.owed ? 'Changed — press Run'
					: s.spreadOwed ? 'The spread is of the controls as they were' : '';
		status.classList.toggle('is-owed', !s.running && (!!s.owed || !!s.spreadOwed));
	}
	if (bar) {
		bar.hidden = !s.running;
		bar.value = Math.max(0, Math.min(1, s.fraction ?? 0));
	}
	const stop = root.querySelector('.app-run-stop');
	const go = root.querySelector('.app-run-go');
	// One that goes with the keyboard on it hands it to what is there instead.
	const had = [stop, go].find((b) => b && b === document.activeElement);
	if (stop) stop.hidden = !s.running;
	// An app that runs at every change has its Run where a run is owed all the
	// same: one stopped before it was over, or that failed.
	if (go) go.hidden = !go.dataset.always && !s.owed;
	if (had?.hidden) ([go, stop].find((b) => b && !b.hidden) ?? root.querySelector('.app-run-body'))?.focus({ preventScroll: true });
	root.querySelector('.app-run-body')?.classList.toggle('is-running', !!s.running);
	if (banner) {
		banner.hidden = !s.problem;
		banner.textContent = s.problem ?? '';
	}
}
