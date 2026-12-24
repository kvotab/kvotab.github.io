/**
 * One time for a page of an app: the Time slider as a part, the place of a
 * time among a run's output times and how it is kept through another run, a
 * result read at the time on show, a table's rows with that time among them,
 * and the page's clock (../src/domain/apps.js, ../src/domain/appinputs.js,
 * ../src/ui/appclock.js).
 *
 * What is drawn of it -- the line on a chart and the click that moves it, the
 * row of a table, a scene put at the page's time -- is checked in a browser:
 * resources/tests/site/test-chrome-kompartment-app-time.py.
 *
 *   node test/run.js "one time"      the part the suite runs
 */

import { readFileSync } from 'node:fs';
import * as apps from '../src/domain/apps.js';
import * as ai from '../src/domain/appinputs.js';
import * as ed from '../src/domain/edit.js';
import { PageClock, pageClock, PLAY_MS, PLAY_STEPS } from '../src/ui/appclock.js';

/** [name, fn] for the suite. */
export const TESTS = [];
const test = (name, fn) => TESTS.push([`one time for a page: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const src = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');

/** A small model with something to show. */
function small() {
	return {
		name: 'Small',
		simulation: { start_time: 0, end_time: 100, output_points: 50, spacing: 'linear', solver: 'ndf', rtol: 1e-8, abstol: 1e-12 },
		parameters: [{ name: 'k', value: 0.05, unit: '1/year' }],
		compartments: [{ name: 'A', initial: '100' }, { name: 'B', initial: '0' }],
		transfers: [{ name: 'T', from: 'A', to: 'B', rate: 'k' }],
		expressions: [{ name: 'D', equation: 'B * 2', unit: 'Sv' }],
	};
}

/** The timers a clock sets, held: `step()` is one turn of the one that is going. */
function heldTimers(fn) {
	const real = { set: globalThis.setInterval, clear: globalThis.clearInterval };
	const going = new Map();
	let n = 0;
	globalThis.setInterval = (f, ms) => { going.set(++n, { f, ms }); return n; };
	globalThis.clearInterval = (id) => { going.delete(id); };
	try {
		return fn({
			going,
			step: () => { for (const t of [...going.values()]) t.f(); },
		});
	} finally {
		globalThis.setInterval = real.set;
		globalThis.clearInterval = real.clear;
	}
}

test('a Time slider is a part of the palette’s inputs that sets nothing: a label and where it opens, and no more', () => {
	const spec = apps.COMPONENTS.time;
	assert(spec && spec.group === 'input' && spec.name === 'Time slider', json(spec));
	// Not among what a run depends on, nor among what shows a series.
	assert(!apps.INPUT_TYPES.has('time') && !apps.OUTPUT_TYPES.has('time') && !apps.INPUT_TYPES.has('button') && apps.INPUT_TYPES.has('slider'));
	const c = apps.readComponent({ type: 'time', label: 'When', at: '250', target: { kind: 'value', block: 'k' }, series: [{ block: 'D' }], min: 1 });
	assert(json(Object.keys(c)) === '["id","type","x","y","w","h","label","at"]' && c.label === 'When' && c.at === 250, json(c));
	assert(apps.readComponent({ type: 'time', at: 'soon' }).at === null && apps.readComponent({ type: 'time' }).label === '');
	// Added, set and stored like any part.
	const raw = small();
	const id = apps.addComponent(raw, 0, 'time');
	assert(json([raw.app.pages[0].components[0].w, raw.app.pages[0].components[0].h]) === json([spec.w, spec.h]));
	apps.updateComponent(raw, id, { at: 40, label: 'Year' });
	const kept = apps.readApp(raw).pages[0].components[0];
	assert(kept.at === 40 && kept.label === 'Year' && json(apps.readApp(raw)) === json(raw.app));
	// It names nothing in the model: nothing keeps it from working, and it changes no run.
	assert(ai.componentProblem(raw, kept, null) === null);
	assert(json(ai.inputChanges(raw, new Map())) === '[]');
	// A rename in the model has nothing in it to follow, and leaves it be.
	ed.renameBlock(raw, 'k', 'rate');
	assert(json(apps.readApp(raw).pages[0].components[0]) === json(kept));
});

test('the Time sliders of a page are its own and those in its panels and on its tabs, whichever tab is showing', () => {
	const raw = small();
	const panel = apps.addComponent(raw, 0, 'panel');
	const tabs = apps.addComponent(raw, 0, 'tabs');
	apps.addTab(raw, tabs, 'Second');
	assert(apps.timeParts(apps.readApp(raw).pages[0].components).length === 0 && apps.timeParts(null).length === 0);
	const inPanel = apps.addComponent(raw, { page: 0, parent: panel, slot: 0 }, 'time', { props: { at: 7 } });
	const onTab = apps.addComponent(raw, { page: 0, parent: tabs, slot: 1 }, 'time');
	const found = apps.timeParts(apps.readApp(raw).pages[0].components).map((c) => c.id);
	assert(json(found.sort()) === json([inPanel, onTab].sort()), json(found));
	// A page's clock opens where the first slider that says a time says, and a page without a slider has none.
	const page = apps.readApp(raw).pages[0].components;
	assert(pageClock(page).at === 7 && pageClock([]) === null && pageClock(null) === null);
	apps.updateComponent(raw, inPanel, { at: null });
	apps.updateComponent(raw, onTab, { at: 3 });
	assert(pageClock(apps.readApp(raw).pages[0].components).at === 3);
	apps.updateComponent(raw, onTab, { at: null });
	assert(pageClock(apps.readApp(raw).pages[0].components).at === null);
});

test('the place of a time among a run’s output times: the nearest, the last where none is asked for, and none before a run', () => {
	const t = [0, 1, 10, 100];
	assert(apps.timeIndex(t) === 3 && apps.timeIndex(t, null) === 3 && apps.timeIndex(t, NaN) === 3);
	assert(apps.timeIndex(t, 0) === 0 && apps.timeIndex(t, 4) === 1 && apps.timeIndex(t, 6) === 2 && apps.timeIndex(t, 1e9) === 3 && apps.timeIndex(t, -5) === 0);
	// Half way between two it is the earlier, and a typed array is read as a list is.
	assert(apps.timeIndex(t, 5.5) === 1 && apps.timeIndex(new Float64Array(t), 55) === 2);
	assert(apps.timeIndex([], 3) === -1 && apps.timeIndex(null) === -1 && apps.timeIndex([7]) === 0);
});

test('a time kept from before is found again: at its own place where the time there is still that time, else at the nearest', () => {
	// Two output times may be equal, either side of an event: the place kept tells them apart.
	const t = [0, 5, 5, 9];
	assert(apps.timeKept(t, { k: 2, time: 5 }) === 2 && apps.timeKept(t, { k: 1, time: 5 }) === 1);
	// Another run reports other times: the nearest to the time kept, wherever it now is.
	assert(apps.timeKept([0, 2, 4, 6, 8], { k: 2, time: 5 }) === 2 && apps.timeKept([0, 4.9, 20], { k: 3, time: 9 }) === 1);
	assert(apps.timeKept([0, 1], { k: 40, time: 300 }) === 1);
	// With nothing kept, where the page opens; and a time kept comes before that.
	assert(apps.timeKept(t, {}, 0) === 0 && apps.timeKept(t, {}) === 3 && apps.timeKept(t, null, 6) === 1 && apps.timeKept(t, { k: 3, time: 9 }, 0) === 3);
	// A place kept without its time is no time kept.
	assert(apps.timeKept(t, { k: 1 }, 9) === 3);
	assert(apps.timeKept([], { k: 0, time: 0 }) === -1 && apps.timeKept(null, {}) === -1);
});

test('a result read at the time on show is the value at that time, on the line between two output times', () => {
	const t = [0, 10, 20];
	const v = [1, 3, 5];
	assert(apps.STATISTICS.now === 'At the time on show' && Object.keys(apps.STATISTICS).indexOf('now') === Object.keys(apps.STATISTICS).indexOf('at') + 1);
	assert(apps.statistic(t, v, 'now', 10) === 3 && apps.statistic(t, v, 'now', 15) === 4 && apps.statistic(t, v, 'now', 20) === 5);
	// With no time to read it at, it is no number rather than some other one.
	assert(Number.isNaN(apps.statistic(t, v, 'now')) && Number.isNaN(apps.statistic(t, v, 'now', null)) && Number.isNaN(apps.statistic(t, v, 'now', 99)));
	// Read and stored as any other reading, on each of the parts that show one number per series.
	for (const type of ['value', 'gauge', 'bars']) {
		assert(apps.readComponent({ type, series: [{ block: 'D' }], statistic: 'now' }).statistic === 'now', type);
	}
});

test('a result that reads the time on show needs a Time slider on its page, wherever on the page either is', () => {
	const raw = small();
	const value = apps.addComponent(raw, 0, 'value', { props: { series: [{ block: 'D' }], statistic: 'now' } });
	const problem = () => ai.componentProblem(raw, apps.findComponent(apps.readApp(raw), value).component, null);
	assert(/its page has no Time slider/.test(problem()), String(problem()));
	// A slider on another page is another page's.
	apps.addPage(raw, 'Other');
	const far = apps.addComponent(raw, 1, 'time');
	assert(/its page has no Time slider/.test(problem()), 'a Time slider on another page served this one');
	// One on the page does, whether beside the part or inside a panel; and the page's parts in panels are served too.
	const panel = apps.addComponent(raw, 0, 'panel');
	const near = apps.addComponent(raw, { page: 0, parent: panel, slot: 0 }, 'time');
	assert(problem() === null, String(problem()));
	const inner = apps.addComponent(raw, { page: 0, parent: panel, slot: 0 }, 'bars', { props: { series: [{ block: 'D' }], statistic: 'now' } });
	assert(ai.componentProblem(raw, apps.findComponent(apps.readApp(raw), inner).component, null) === null);
	// Taken off again, it is missed again: the answer is of the app as it stands.
	apps.removeComponent(raw, near);
	assert(/its page has no Time slider/.test(problem()) && apps.findComponent(apps.readApp(raw), far));
	// Any other reading asks for none.
	apps.updateComponent(raw, value, { statistic: 'max' });
	assert(problem() === null);
});

test('a table’s rows with the time on show among them: the row at it marked, or one put in for it in its place', () => {
	const rows = (times, now) => apps.tableRows(times, now).map((r) => (r.now ? `*${r.time}` : String(r.time))).join(' ');
	assert(rows([0, 10, 100]) === '0 10 100' && rows([0, 10, 100], null) === '0 10 100' && rows([0, 10, 100], NaN) === '0 10 100');
	assert(rows([0, 10, 100], 10) === '0 *10 100' && rows([0, 10, 100], 0) === '*0 10 100' && rows([0, 10, 100], 100) === '0 10 *100');
	assert(rows([0, 10, 100], 50) === '0 10 *50 100' && rows([0, 10, 100], 500) === '0 10 100 *500' && rows([10, 100], 2) === '*2 10 100');
	// A time typed in and the same time worked out are one row.
	assert(rows([0.1 + 0.2, 1], 0.3) === `*${0.1 + 0.2} 1` && rows([1e6], 1e6 * (1 + 1e-12)) === '*1000000');
	assert(rows([], 5) === '*5' && rows(null, null) === '');
	// The table's own times are not changed by it.
	const own = [0, 10];
	apps.tableRows(own, 5);
	assert(json(own) === '[0,10]');
});

test('the page’s clock reads a run, moves along its output times, and keeps a time only once it has been moved', () => {
	const kept = {};
	let told = 0;
	const clock = new PageClock({ at: 10, kept, onMove: () => { told += 1; } });
	assert(clock.k === -1 && Number.isNaN(clock.time) && !clock.playing);
	// Before a run there is nothing to move along.
	assert(clock.read(null) === clock && clock.k === -1 && clock.move(3) === false);
	clock.set(2);
	assert(clock.k === -1 && told === 0 && json(kept) === '{}');
	// A run: the page stands where it opens, and nothing is kept of that.
	const t = [0, 1, 10, 100, 1000];
	clock.read({ t });
	assert(clock.k === 2 && clock.time === 10 && clock.times === 5 && json(kept) === '{}', json([clock.k, kept]));
	// A hand on the slider: the time goes there, whoever made the clock is told, and the time is the viewer's.
	clock.set(3);
	assert(clock.k === 3 && clock.time === 100 && told === 1 && json(kept) === '{"k":3,"time":100}', json(kept));
	// Where it already is, nothing is told; a place off either end is the end, and half a place is the nearer.
	clock.set(3);
	assert(told === 1);
	clock.set(99);
	assert(clock.k === 4 && told === 2);
	clock.set(-3);
	assert(clock.k === 0 && told === 3);
	clock.set(2.6);
	assert(clock.k === 3 && told === 4);
	// Another run, reporting other times: the time kept is found among them, not the place.
	clock.read({ t: [0, 50, 90, 120, 500, 1000, 5000] });
	assert(clock.k === 2 && clock.time === 90 && kept.time === 100, json([clock.k, clock.time, kept]));
	// And a clock made later with what was kept -- another page of the app -- is at the same time, whatever it opens at.
	const other = new PageClock({ at: 0, kept });
	other.read({ t });
	assert(other.k === 3 && other.time === 100);
	// The run gone -- the model changed -- there is no time on show, and the time kept stays for the next.
	clock.read(null);
	assert(clock.k === -1 && kept.time === 100);
});

test('the clock plays a run in at most so many steps, from the first where it is at the last, and stops at the end or at a hand', () => {
	assert(PLAY_MS === 90 && PLAY_STEPS === 240);
	heldTimers(({ going, step }) => {
		let told = 0;
		const clock = new PageClock({ kept: {}, onMove: () => { told += 1; } });
		// Nothing to play before a run, or along one time: and nothing is told of a play that did not begin.
		clock.play();
		assert(!clock.playing && going.size === 0);
		clock.read({ t: [5] });
		clock.play();
		assert(!clock.playing && going.size === 0 && told === 0, String(told));
		// Five times, opened at the last: played from the first, a time a step.
		const t = [0, 1, 2, 3, 4];
		clock.read({ t });
		assert(clock.k === 4);
		told = 0;
		clock.play();
		assert(clock.playing && clock.k === 0 && going.size === 1 && [...going.values()][0].ms === PLAY_MS && told === 1, json([clock.k, told]));
		const seen = [];
		for (let i = 0; i < 4; i++) { step(); seen.push(clock.k); }
		assert(json(seen) === '[1,2,3,4]' && !clock.playing && going.size === 0 && told === 5, json([seen, told]));
		// A second press stops it where it is, and says so once.
		clock.set(1);
		told = 0;
		clock.play();
		step();
		clock.play();
		assert(!clock.playing && clock.k === 2 && going.size === 0 && told === 3, json([clock.k, told]));
		// A hand on the slider while it plays takes the time over.
		clock.play();
		step();
		told = 0;
		clock.set(0);
		assert(!clock.playing && clock.k === 0 && going.size === 0 && told === 1);
		// And a hand put down where the time already is stops it too, and that is told: the button says Play again.
		clock.play();
		step();
		told = 0;
		clock.set(clock.k);
		assert(!clock.playing && going.size === 0 && told === 1, String(told));
		clock.set(0);
		// Told to stop when it is not playing, it says nothing.
		told = 0;
		clock.play(false);
		assert(told === 0);
		// A long run is played in steps of several, and its last time is always reached.
		const long = Array.from({ length: 1000 }, (_, i) => i);
		clock.read({ t: long });
		clock.set(0);
		clock.play();
		const places = [];
		let turns = 0;
		while (clock.playing && turns < 2000) { step(); places.push(clock.k); turns += 1; }
		assert(places[0] === 5 && places[1] === 10 && places[places.length - 1] === 999 && turns <= PLAY_STEPS, json([places.slice(0, 3), places.length]));
		// A run that goes while it plays stops it: there is nothing to step along.
		clock.set(0);
		clock.play();
		clock.read(null);
		assert(!clock.playing && going.size === 0);
		// Stopped for good -- the page went -- nothing is left going.
		clock.read({ t });
		clock.play();
		clock.stop();
		assert(!clock.playing && going.size === 0);
	});
});

test('the bundled example has a page that follows one time: a slider, and each kind of part that follows it', () => {
	const raw = JSON.parse(src('../examples/biosphere.json'));
	const app = apps.readApp(raw);
	const page = app.pages.find((p) => p.name === 'Through time');
	assert(page && apps.timeParts(page.components).length === 1, page?.name);
	const types = page.components.map((c) => c.type);
	for (const type of ['time', 'chart', 'bars', 'value', 'table', 'scene']) assert(types.includes(type), `${type} is not on the page`);
	const reads = page.components.filter((c) => c.statistic === 'now').map((c) => c.type).sort();
	assert(json(reads) === '["bars","value"]', json(reads));
	// Bars that are read at a moving time keep their places: sorted, they would change places as it is played.
	assert(page.components.find((c) => c.type === 'bars').sort === false);
	// It opens at a time of the run, where something is on its way.
	const at = page.components.find((c) => c.type === 'time').at;
	assert(at > raw.simulation.start_time && at < raw.simulation.end_time, String(at));
	for (const c of page.components) assert(ai.componentProblem(raw, c, null) === null, `${c.id}: ${ai.componentProblem(raw, c, null)}`);
	// And the page of the spread, whose three pictures are compared at one
	// time. The other pages have no Time slider, and nothing on them reads one.
	const timed = app.pages.filter((p) => apps.timeParts(p.components).length).map((p) => p.name);
	assert(json(timed) === '["Through time","The spread"]', json(timed));
	for (const p of app.pages.filter((x) => !timed.includes(x.name))) {
		assert(!apps.allComponents({ pages: [p] }).some(({ component: c }) => c.statistic === 'now' || c.type === 'time'), p.name);
	}
});

test('the page hands its parts one clock, tells them when the time moves, and keeps the time for the session', () => {
	const run = src('../src/ui/apprun.js');
	// Made with the page, from what the session keeps; read from the run in every context handed out.
	assert(/clock = pageClock\(shown, \{ kept: hooks\.time\?\.\(\) \?\? \{\}, onMove: tickAll \}\);\s+const ctx = contextNow\(\);/.test(run), 'the page’s clock is not made with the page');
	assert(/function contextNow\(\) \{\s+const ctx = hooks\.context\(\);\s+ctx\.clock = clock\?\.read\(ctx\.results\) \?\? null;\s+return ctx;/.test(run));
	assert((run.match(/hooks\.context\(\)/g) ?? []).length === 1, 'a context is handed out that has not read the clock');
	// Told, not updated: a tick is each part's own to answer.
	assert(/function tickAll\(\) \{\s+for \(const d of drawn\) d\.widget\.tick\?\.\(\);\s+\}/.test(run));
	// Stopped wherever the page goes: drawn again, another page, the app closed.
	assert((run.match(/clock\?\.stop\(\);\s+clock = null;/g) ?? []).length === 2, 'a clock is left going');
	const app = src('../src/ui/app.js');
	assert(/time: \(\) => state\.appSession\.time,/.test(app) && /state\.appSession\.views\.clear\(\);\s+state\.appSession\.time = \{\};/.test(app), 'the time is not the session’s');

	// In the designer the page stands where it opens: a clock that nothing moves.
	const designer = src('../src/ui/appdesigner.js');
	assert(/function contextOf\(page\) \{\s+const ctx = hooks\.context\(\);\s+ctx\.clock = pageClock\(page\?\.components \?\? \[\]\)\?\.read\(ctx\.results\) \?\? null;/.test(designer));
	assert(/const ctx = contextOf\(page\);/.test(designer) && /const ctx = contextOf\(currentPage\(apps\.readApp\(hooks\.raw\(\)\)\)\);/.test(designer));
	assert(/if \(c\.type === 'time'\) \{[\s\S]{0,700}?\} else if \(spec\.group === 'input' && c\.type !== 'button'\) \{/.test(designer), 'a Time slider is set up as a control of the model');
	assert(/time: 'M[^']+',/.test(designer.slice(designer.indexOf('const ICON_PATHS'), designer.indexOf('function partIcon'))), 'the Time slider has no icon');

	const parts = src('../src/ui/appwidgets.js');
	// The slider is live only where the app is; a hand on it or on a chart goes through the clock.
	assert(/range\.disabled = !ctx\.live \|\| !ready \|\| last < 1;/.test(parts) && /ctx\.clock\?\.set\(Number\(range\.value\)\);/.test(parts) && /play\.addEventListener\('click', \(\) => ctx\.clock\?\.play\(\)\);/.test(parts));
	assert(/chart\.onPick = \(k\) => \{ if \(ctx\.live\) ctx\.clock\?\.set\(k\); \};/.test(parts) && /tick: mark,/.test(parts));
	// A part read at the time on show is drawn again at a tick, and a part that is not is left alone.
	assert(/const tickOf = \(c, draw\) => \(\) => \{ if \(c\.statistic === 'now'\) draw\(\); \};/.test(parts) && (parts.match(/tick: tickOf\(c, draw\)/g) ?? []).length === 3);
	// A table changes one row at a tick, and a container passes the tick on.
	assert(/const rows = tableRows\(times, shownTime\(ctx\)\);/.test(parts) && /tick: \(\) => mark\(true\)/.test(parts));
	assert(/tick: \(\) => \{ for \(const k of kids\(\)\) k\.tick\?\.\(\); \},/.test(parts), 'a panel or a set of tabs does not pass the tick to what it holds');
	// With no time on show -- a page without a Time slider -- such a part reads the end of the run.
	assert(/if \(c\.statistic !== 'now'\) return c\.at;\s+const t = ctx\.results\?\.t;\s+return shownTime\(ctx\) \?\? \(t\?\.length \? t\[t\.length - 1\] : null\);/.test(parts));
	assert(/time: timePart,/.test(parts) && /clock: ctx\.clock \?\? null,/.test(parts) && /tick: \(\) => view\.tick\(\)/.test(parts));
	// No live region on the time: a run being played is not read out step by step.
	assert(/const when = el\('span', \{ className: 'app-time-when' \}\);/.test(parts));
});

test('a chart marks a time and tells of a click, and a scene on a page with a clock is at the page’s time', () => {
	const chart = src('../src/ui/chart.js');
	assert(/setMark\(i\) \{\s+const mark = Number\.isInteger\(i\) && i >= 0 \? i : null;\s+if \(mark === this\.mark\) return;\s+this\.mark = mark;\s+this\._scheduleDraw\(\);/.test(chart));
	// The mark is in a picture too; the crosshair, which is the pointer's, is not.
	assert(/if \(this\.mark != null\) this\._drawMark\(c, ctx\);\s+\/\/ --- crosshair ---\s+\/\/ Never in a picture: it says where the pointer was\.\s+if \(hover && this\.hover != null\) this\._drawHover\(c, ctx\);/.test(chart));
	// In the ink of text: every colour on a chart is a series.
	const mark = chart.slice(chart.indexOf('_drawMark(c, ctx = this.ctx) {'), chart.indexOf('_drawHover(c, ctx = this.ctx) {'));
	assert(/ctx\.strokeStyle = c\.text;\s+ctx\.fillStyle = c\.text;/.test(mark) && /ctx\.setLineDash\(\[\]\);/.test(mark) && !/c\.accent/.test(mark));
	// A click, not a drag, a press called off or the middle button.
	assert(/if \(!d\.moved && ev\.type === 'pointerup' && ev\.button === 0\) this\._pickTime\(ev\.clientX\);/.test(chart)
		&& /_pickTime\(clientX\) \{\s+const i = this\.onPick \? this\._nearestIndex\(clientX\) : null;\s+if \(i == null\) return;/.test(chart));
	// A double-click shows everything again and leaves the time where it was before the pair.
	assert(/if \(!this\._picked \|\| at - this\._picked\.at > DOUBLE_MS\) this\._picked = \{ was: this\.mark, at \};/.test(chart)
		&& /_onDblClick\(\) \{\s+const p = this\._picked;\s+this\._picked = null;\s+if \(p && p\.was != null && this\.onPick && Date\.now\(\) - p\.at <= DOUBLE_MS\) this\.onPick\(p\.was\);\s+this\.resetZoom\(\);/.test(chart));

	const view = src('../src/ui/sceneview.js');
	assert(/get k\(\) \{\s+if \(this\.frameK != null\) return this\.frameK;\s+const clock = this\.cfg\?\.clock;\s+if \(clock && clock\.k >= 0 && clock\.k < this\.times\) return clock\.k;\s+return this\.state\.k \?\? 0;/.test(view));
	// Its own play button and slider are put away, and nothing of the picture reads the strip's own place.
	// So are they on a picture that stands still -- of peaks, or of several times -- which has no time to move.
	assert(/const timed = !!cfg\?\.clock \|\| this\.still\(\);\s+for \(const part of \[this\.play, this\.range\]\) \{\s+part\.disabled = !ready \|\| this\.times < 2;\s+part\.hidden = timed;/.test(view));
	assert((view.match(/\[this\.k\]/g) ?? []).length === 1 && /const k = this\.k;/.test(view) && /numberOf\(id, k = this\.k\) \{/.test(view)
		&& !/\[state\.k\]|\[this\.state\.k\]/.test(view), 'a part of the picture reads the strip’s own time');
	assert(/tick\(\) \{\s+if \(!this\.cfg\) return;\s+this\.sync\(\);\s+this\.draw\(\);/.test(view));
	// A run being saved stops the page playing.
	assert(/if \(cfg\.clock\?\.playing\) cfg\.clock\.play\(false\);/.test(view));
	// One pace wherever a run is played.
	assert(/import \{ PLAY_MS, PLAY_STEPS \} from '\.\/appclock\.js';/.test(view) && !/const PLAY_MS = /.test(view));

	const css = src('../css/app.css');
	for (const rule of ['.app-time {', '.app-time-when {', '.app-time-row {', '.app-time-play {', '.app-time.is-waiting .app-time-when {',
		'.app-table-grid tr.is-now > * {', '.app-table-grid tr.is-now > th {',
		// What puts a scene's own play button and slider away is the `hidden` attribute, which this rule keeps for every part that sets a display.
		'[hidden] { display: none !important; }']) {
		assert(css.includes(`\n${rule}`), `the stylesheet has no ${rule}`);
	}
	// The row at the time on show is said by more than its tint.
	assert(/\.app-table-grid tr\.is-now > th \{ box-shadow: inset 3px 0 0 var\(--accent\); font-weight: 600;/.test(css));
});

test('the Guide says what a Time slider does to each part of its page, and the designer’s (i) says it too', async () => {
	const guide = src('../GUIDE.md');
	const at = guide.indexOf('\n### One time for a page\n');
	assert(at > guide.indexOf('\n### What a result shows\n') && at < guide.indexOf('\n### The spread of the results\n'), 'the section is not where the results are explained');
	const section = guide.slice(at, guide.indexOf('\n### ', at + 5));
	for (const said of ['| **Value**, **Gauge**, **Bar chart** |', '| **Chart** |', '| **Table** |', '| **Scene** |', '*At the time on show*', '**Opens at**',
		'the end of the run', 'saved nowhere', 'more than 240 output times']) {
		assert(section.includes(said), `the section does not say: ${said}`);
	}
	assert(section.includes(String(PLAY_STEPS)));
	assert(/\| \*\*Time slider\*\* \|[^\n]*\[One time for a page\]\(#one-time-for-a-page\)/.test(guide) && /\| At the time on show \|[^\n]*\[One time for a page\]\(#one-time-for-a-page\)/.test(guide));
	const { appTopic } = await import('../src/ui/appinfo.js');
	const topic = appTopic('part:time');
	assert(topic && topic.title === 'Time slider' && topic.more === 'One time for a page', json(topic?.more));
	const words = json(topic);
	assert(/Opens at/.test(words) && /At the time on show/.test(words) && /It is not saved/.test(words));
	// The reading is among the ones the (i) of Reads explains, and each part that follows a slider says so in its own.
	const reads = appTopic('statistic').sections[0].choices.find(([name]) => name === apps.STATISTICS.now);
	assert(reads && /Time slider/.test(reads[1]), json(reads));
	for (const type of ['chart', 'table', 'scene']) assert(/Time slider/.test(json(appTopic(`part:${type}`))), `${type} does not say what a Time slider does to it`);
});
