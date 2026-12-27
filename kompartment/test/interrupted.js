/**
 * What is broken off, and what comes back without an answer: a Stop, and what
 * the worker that heard it holds still; a question about a sample or about the
 * model that could not be answered, and one whose sample is held no more; a
 * server of the engines started again since the page was loaded; and a window
 * whose question has no answer. (../src/worker/sim-worker.js,
 * ../src/sim/engineserver.js, `questions` in ../src/ui/sensdialog.js.)
 *
 *   node test/run.js "^interrupted"      the part the suite runs
 *
 * On the page, with real presses: resources/tests/site/test-chrome-kompartment-stopping.py.
 */

import { readFileSync } from 'node:fs';
import { boundOf } from '../src/domain/optimise.js';
import { readSample, sampleResult } from '../src/io/dataset.js';
import { zip } from '../src/io/zip.js';
import { REFUSED_HEADER, TOKEN_HEADER, engineFetch, tokenNow } from '../src/sim/engineserver.js';
import { checkOnEngine } from '../src/sim/enginecheck.js';
import { FROM_SAMPLE, questions } from '../src/ui/sensdialog.js';

/** [name, fn] for the suite, which lends the worker it holds (`simWorker` in ./run.js). */
const TESTS = [];
export const withWorker = (simWorker) => TESTS.map(([name, fn]) => [name, () => fn({ simWorker })]);
const test = (name, fn) => TESTS.push([`interrupted: ${name}`, fn]);

function assert(cond, msg) {
	if (!cond) throw new Error(msg ?? 'assertion failed');
}

const json = (v) => JSON.stringify(v);
const same = (a, b, msg) => assert(json(a) === json(b), `${msg ?? 'not the same'}: ${json(a)} where ${json(b)} was expected`);
const model = () => JSON.parse(readFileSync(new URL('../examples/biosphere.json', import.meta.url), 'utf8'));

/** What a server answers, as `fetch` gives it. */
const reply = (status, body, headers = {}) => ({
	ok: status < 400, status, headers: new Headers(headers),
	json: async () => body, text: async () => String(body),
	arrayBuffer: async () => (ArrayBuffer.isView(body) ? body.slice().buffer : new ArrayBuffer(0)),
});

/** A server that has the engines, as far as its token goes: `restart` gives it another, as a new start does. */
function tokens(first = 'first') {
	const s = {
		token: first, asked: [], page: true,
		restart(token) { s.token = token; },
		get: async (path, { headers = {}, ...init } = {}) => {
			s.asked.push([path, headers[TOKEN_HEADER] ?? null, init.body ?? null]);
			if (path === '/') return s.page ? reply(200, `<meta name="kompartment-engines" content="${s.token}">`) : reply(404, '');
			if (headers[TOKEN_HEADER] !== s.token) return reply(403, { error: 'not this page' }, { [REFUSED_HEADER]: 'token' });
			return reply(200, { path, body: init.body ?? null });
		},
	};
	return s;
}

// --- a server started again -------------------------------------------------------

test('a request refused for the token of a server that is gone finds the new one and is made again, and from then on the new one is sent', async () => {
	const s = tokens('a1');
	assert((await engineFetch('/engine/info', 'a1', {}, s.get)).ok && tokenNow('a1') === 'a1');
	same(s.asked, [['/engine/info', 'a1', null]], 'the token that is right');
	s.restart('a2');
	s.asked.length = 0;
	const got = await engineFetch('/engine/runs/x/bands', 'a1', { method: 'POST', body: '{"k":1}', headers: { 'Content-Type': 'application/json' } }, s.get);
	same([got.status, (await got.json()).body], [200, '{"k":1}'], 'what was asked goes with it the second time');
	same(s.asked, [['/engine/runs/x/bands', 'a1', '{"k":1}'], ['/', null, null], ['/engine/runs/x/bands', 'a2', '{"k":1}']]);
	assert(tokenNow('a1') === 'a2', 'what the page was given still goes by the old name');
	// Asked under the token the page has, which is the first still.
	s.asked.length = 0;
	await engineFetch('/engine/info', 'a1', {}, s.get);
	same(s.asked, [['/engine/info', 'a2', null]], 'found again each time');
	// And started again, and again.
	s.restart('a3');
	assert((await engineFetch('/engine/info', 'a1', {}, s.get)).ok);
	s.restart('a4');
	assert((await engineFetch('/engine/info', 'a1', {}, s.get)).ok && tokenNow('a1') === 'a4' && tokenNow('a2') === 'a4');
});

test('a refusal that is not about the token, a page that says no other one, and a server without the engines are answered with what was said, asked once', async () => {
	// Refused for something else.
	const other = [];
	const refuses = async (path) => { other.push(path); return reply(403, { error: 'from another place' }); };
	assert((await engineFetch('/engine/info', 'b1', {}, refuses)).status === 403);
	same(other, ['/engine/info']);
	// The same token in the page: asked again it would be refused again.
	const s = tokens('b2');
	const odd = [];
	const stubborn = async (path, init) => {
		odd.push(path);
		return path === '/' ? s.get(path, init) : reply(403, { error: 'no' }, { [REFUSED_HEADER]: 'token' });
	};
	assert((await engineFetch('/engine/info', 'b2', {}, stubborn)).status === 403);
	same(odd, ['/engine/info', '/']);
	// Another server at the address now, which has none; and one that cannot be reached for its page.
	s.restart('b3');
	s.page = false;
	assert((await engineFetch('/engine/info', 'b2', {}, s.get)).status === 403 && tokenNow('b2') === 'b2');
	const cut = async (path, init) => { if (path === '/') throw new TypeError('Failed to fetch'); return s.get(path, init); };
	assert((await engineFetch('/engine/info', 'b2', {}, cut)).status === 403);
	// A server that is not there at all: its own words, for whoever asked to put in theirs.
	let said = '';
	try { await engineFetch('/engine/info', 'b2', {}, async () => { throw new TypeError('Failed to fetch'); }); } catch (e) { said = e.message; }
	same(said, 'Failed to fetch');
});

test('something large is sent once the token is known to be right, so that nothing of it goes to a server that refuses it', async () => {
	const s = tokens('c1');
	s.restart('c2');
	const got = await engineFetch('/engine/jobs', 'c1', { method: 'POST', body: 'a model', large: true }, s.get);
	assert(got.ok);
	same(s.asked, [['/engine/info', 'c1', null], ['/', null, null], ['/engine/info', 'c2', null], ['/engine/jobs', 'c2', 'a model']]);
});

test('a careful run asked of a server started again finds the token as everything else does', async () => {
	const s = tokens('d1');
	s.restart('d2');
	const engine = async (path, init) => {
		const refused = await s.get(path, init);
		if (!refused.ok || path === '/') return refused;
		if (path === '/engine/jobs') return reply(202, { id: 'e1' });
		if (path === '/engine/jobs/e1') return reply(200, { state: 'done' });
		return reply(200, { agrees: true });
	};
	const got = await checkOnEngine({ engine: 'cpp', token: 'd1', client: 'c', run: 'r1', fetch: engine, poll: 0, wait: async () => {} });
	assert(got.report?.agrees === true, json(got));
	same(s.asked.map(([path, token]) => `${path} ${token}`), ['/engine/jobs d1', '/ null', '/engine/jobs d2', '/engine/jobs/e1 d2', '/engine/jobs/e1/archive d2']);
});

// --- the worker -------------------------------------------------------------------

/**
 * An engine for the worker to have a sample on: its job is `going` until it is
 * told to stop, or done at once, and what it holds is a sample made here, of
 * which it sends noughts. `fails` for a server that has gone away, `gone` for an
 * engine that has let the sample go.
 */
function engineOf(job) {
	const e = { job, going: false, fails: false, gone: false, asked: [], ref: null, light: null };
	const noughts = (n) => reply(200, new Float64Array(n));
	const stride = (k) => (e.ref.flat[k] ? 1 : e.ref.t.length);
	const wide = (ks) => ks.reduce((n, k) => n + stride(k), 0);
	const was = globalThis.fetch;
	const mine = async (url, init = {}) => {
		const path = String(url);
		if (path === '/engine/info') return reply(200, {});
		const op = path === '/engine/jobs' ? 'ask' : path.startsWith(`/engine/jobs/${job}`) ? path.slice(`/engine/jobs/${job}`.length) || 'state'
			: path.startsWith(`/engine/runs/${job}/`) ? path.split('/').pop() : null;
		if (!op) return was(url, init);
		e.asked.push(op);
		if (op === 'ask') return reply(202, { id: job, state: 'queued' });
		if (op === '/cancel') { e.going = false; e.stopped = true; return reply(200, {}); }
		if (op === 'state') return reply(200, { id: job, state: e.stopped ? 'cancelled' : e.going ? 'running' : 'done' });
		if (op === '/archive') return reply(200, e.light);
		if (op === 'forget') return reply(200, {});
		if (e.fails) throw new TypeError('Failed to fetch');
		if (e.gone) return reply(410, { error: 'No engine holds that run any more: run it again.' });
		const body = JSON.parse(init.body);
		if (op === 'bands') return noughts(e.ref.flat.reduce((n, f, k) => n + stride(k) * (body.percentiles.length + 7), 0));
		if (op === 'column') return noughts(body.series.length * e.ref.iterations);
		if (op === 'realisation') return noughts(wide(body.series));
		if (op === 'realisations') return noughts(wide(body.series) * e.ref.iterations);
		return reply(404, { error: `nothing at ${path}` });
	};
	/** A sample made here, as the archive an engine sends of it: without its series. */
	e.holds = async (saved) => {
		const { sample } = saved;
		e.ref = sample;
		const meta = JSON.parse(new TextDecoder().decode(saved.parts[0].bytes));
		e.light = await zip(saved.parts.filter((p) => !/series\.f(32|64)$/.test(p.name)).map((p) => (p.name.endsWith('meta.json')
			? { name: p.name, bytes: new TextEncoder().encode(json({ ...meta, onEngine: true })) } : p)));
	};
	globalThis.fetch = mine;
	e.end = () => { if (globalThis.fetch === mine) globalThis.fetch = was; };
	return e;
}

const ENGINE = { name: 'cpp', token: 'tok', client: 'page' };
/** The worker, with a run and a sample made here in it, and an engine that holds the same sample. */
async function held(simWorker, job, ids, fn) {
	const worker = await simWorker();
	return worker.alone(async (ask) => {
		const engine = engineOf(job);
		try {
			await ask({ type: 'run', id: ids, project: model() });
			const made = (await ask({ type: 'probabilistic', id: ids + 1, project: model(), iterations: 8, seed: 5 })).at(-1);
			assert(made.type === 'probabilistic-done', json(made));
			const saved = (await ask({ type: 'sample-entries', id: ids + 1, stamp: 'S' })).at(-1);
			await engine.holds({ ...saved, sample: sampleResult(readSample(new Map(saved.parts.map((p) => [p.name, p.bytes])))) });
			return await fn({ ask, engine, outputs: made.payload.outputs });
		} finally {
			await ask({ type: 'prob-forget' });
			engine.end();
		}
	});
}

const stop = async (ask) => (await ask({ type: 'cancel' })).map(({ type, run, sample }) => (type === 'settled' ? [type, run, sample] : [type]));
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

test('a Stop is heard, and once what was going has ended the worker says what it holds: the run and the sample from before it, which go on answering', ({ simWorker }) => (
	held(simWorker, 'aa01', 9601, async ({ ask, engine }) => {
		// Nothing going.
		same(await stop(ask), [['cancelled'], ['settled', 9601, 9602]], 'at rest');
		// A sample on an engine, stopped: the engine is told, and neither the run nor the sample from before is lost for it.
		engine.going = true;
		let over = false;
		const going = ask({ type: 'probabilistic', id: 9603, project: model(), iterations: 8, seed: 5, engine: ENGINE });
		going.then(() => { over = true; });
		while (!engine.asked.includes('state')) await pause(5);
		same(await stop(ask), [['cancelled'], ['settled', 9601, 9602]], 'after a sample stopped');
		assert(over && engine.asked.includes('/cancel'), 'at rest before what was going had ended');
		assert(!(await going).some((m) => m.type === 'error' || m.type === 'probabilistic-done'), 'a Stop is answered as a failure, or as a sample');
		const read = async () => (await ask({ type: 'prob-summary', id: 9602, index: 3, at: 3 })).at(-1);
		assert((await read()).column?.length === 8, 'the sample from before no longer answers');
		assert((await ask({ type: 'columns', id: 9601, indices: [0] })).at(-1).columns.length === 1, 'the run from before no longer answers');
		// The sample that takes its place is the one that is held.
		engine.stopped = false;
		engine.asked.length = 0;
		await ask({ type: 'probabilistic', id: 9604, project: model(), iterations: 8, seed: 5, engine: ENGINE });
		same(await stop(ask), [['cancelled'], ['settled', 9601, 9604]], 'after a sample of an engine');
		assert((await read()).gone === true, 'the sample that was replaced answers');
	})
));

const QUESTIONS = {
	'prob-bands': { percentiles: [0.25, 0.5] },
	'prob-categories': (of) => ({ categories: [{ label: 'High', output: of, stat: 'final', op: '>', value: 1, include: false }] }),
	'prob-summary': { at: 'max' },
	'prob-hist': { at: 3 },
	'prob-points': { at: 5 },
	'prob-matrix': { want: 'all' },
	sensitivity: { at: 4 },
};
/** Each question there is about a sample, of its series `k`, under a key of its own. */
const asksOf = (id, k, outputs) => Object.entries(QUESTIONS).map(([type, what], i) => ({
	type, id, key: `key ${i}`, index: k, indices: [k], x: k, ys: [k], ...(typeof what === 'function' ? what(outputs[k].label) : what),
}));

test('a question about a sample that has no answer says which it was, by its type and its key, and is no fault of a run’s; asked again it is answered', ({ simWorker }) => (
	held(simWorker, 'bb01', 9611, async ({ ask, engine, outputs }) => {
		const k = outputs.findIndex((o) => !o.varied);
		await ask({ type: 'probabilistic', id: 9613, project: model(), iterations: 8, seed: 5, engine: ENGINE });
		// Another run since, which is no reason for a question about the sample to go unanswered.
		await ask({ type: 'run', id: 9614, project: model() });
		engine.fails = true;
		for (const asked of asksOf(9613, k, outputs)) {
			const got = await ask(asked);
			same(got.map((m) => [m.type, m.question, m.id, m.key]), [['question-failed', asked.type, 9613, asked.key]], asked.type);
			same([got[0].name, got[0].message, got[0].hint], ['Engine', 'The C++ engine could not be reached (Failed to fetch).', 'Is serve.py still running?'], asked.type);
		}
		engine.fails = false;
		for (const asked of asksOf(9613, k, outputs)) {
			const got = await ask(asked);
			assert(got.length === 1 && got[0].type === asked.type && !got[0].gone, `${asked.type}, asked again: ${json(got.map((m) => [m.type, m.gone, m.message]))}`);
		}
		same(await stop(ask), [['cancelled'], ['settled', 9614, 9613]], 'what is held after them');
	})
));

test('of a sample its engine has let go of each question is told so, under its key, and it is held here no more', ({ simWorker }) => (
	held(simWorker, 'cc01', 9621, async ({ ask, engine, outputs }) => {
		const k = outputs.findIndex((o) => !o.varied);
		for (const [i, asked] of asksOf(9623, k, outputs).entries()) {
			engine.gone = false;
			await ask({ type: 'probabilistic', id: 9623, project: model(), iterations: 8, seed: 5, engine: ENGINE });
			engine.gone = true;
			const got = await ask(asked);
			assert(got.length === 1 && got[0].type === asked.type && got[0].gone === true && got[0].id === 9623, `${asked.type}: ${json(got)}`);
			// One that has a key brings it back, for whoever waits under it.
			if (/hist|points|matrix/.test(asked.type)) same(got[0].key, `key ${i}`, asked.type);
			same(await stop(ask), [['cancelled'], ['settled', 9621, null]], `held after ${asked.type}`);
			// Asked of a sample that is not held: the same answer, from here.
			engine.asked.length = 0;
			const again = await ask(asked);
			assert(again.length === 1 && again[0].gone === true && !engine.asked.length, `${asked.type}, asked of nothing: ${json(again)}`);
			if (/hist|points|matrix/.test(asked.type)) same(again[0].key, `key ${i}`, `${asked.type}, asked of nothing`);
		}
	})
));

test('a question about the model that has no answer is a question’s, not a run’s: neither the building of it nor its progress goes to the bar', async ({ simWorker }) => {
	const worker = await simWorker();
	const wrong = model();
	wrong.expressions[0].equation = 'nosuch * 2';
	for (const type of ['jacobian-pattern', 'jacobian-check']) {
		const got = await worker.ask({ type, id: 1, rev: -5, project: wrong });
		same(got.map((m) => [m.type, m.question, m.id]), [['question-failed', type, 1]], type);
		assert(/nosuch/.test(got[0].message) && got[0].blockName === wrong.expressions[0].name, `${type}: ${got[0].message}`);
	}
	const right = await worker.ask({ type: 'jacobian-check', id: 2, rev: -6, project: model() });
	assert(right.at(-1).type === 'jacobian-check' && right.at(-1).report.available, json(right.at(-1)).slice(0, 200));
	assert(right.slice(0, -1).every((m) => m.type === 'jacobian-progress' && m.fraction >= 0 && m.fraction <= 1), json(right.map((m) => m.type)));
});

// --- the windows ------------------------------------------------------------------

/** Runs something with as much of a page as a line of text needs. Nothing in it may wait: the other tests run beside it. */
function onAPage(fn) {
	const was = globalThis.document;
	const made = () => {
		const names = new Set();
		return {
			nodeType: 1, textContent: '',
			classList: { toggle: (name, on) => { if (on) names.add(name); else names.delete(name); }, contains: (name) => names.has(name) },
			append(...kids) { this.textContent += kids.map((k) => k.textContent).join(''); },
			setAttribute() {}, removeAttribute() {},
		};
	};
	globalThis.document = { createElement: made, createTextNode: (text) => ({ nodeType: 3, textContent: text }) };
	try { return fn(); } finally { globalThis.document = was; }
}

test('a window asks one question at a time, and when one has no answer the foot says why until the next', () => onAPage(() => {
	const sent = [];
	const q = questions((what) => sent.push(what.index), FROM_SAMPLE);
	const foot = () => [q.note.textContent, q.note.classList.contains('is-bad')];
	same(foot(), [FROM_SAMPLE, false]);
	q.ask({ index: 1 });
	same([sent, foot()], [[1], ['Working it out…', false]]);
	same(q.answered(), { index: 1 }, 'the question that is answered');
	same(foot(), [FROM_SAMPLE, false]);
	// Two more while one is out: the last of them goes when it is answered, which is not what is to be drawn.
	q.ask({ index: 2 });
	q.ask({ index: 3 });
	q.ask({ index: 4 });
	same(sent, [1, 2]);
	assert(q.answered() === null, 'an answer is drawn that another was asked after');
	same([sent, foot()], [[1, 2, 4], ['Working it out…', false]]);
	// It fails: the window goes back to what it shows.
	assert(q.failed('It broke.') === true, 'the window stays at what has no answer');
	same(foot(), ['It broke.', true]);
	// The next question is asked all the same, and its answer takes the words away.
	q.ask({ index: 5 });
	same([sent, foot()], [[1, 2, 4, 5], ['Working it out…', false]]);
	same(q.answered(), { index: 5 });
	same(foot(), [FROM_SAMPLE, false]);
	// One that fails with another asked after it: that one goes, and nothing is said of the first.
	q.ask({ index: 6 });
	q.ask({ index: 7 });
	assert(q.failed('It broke.') === false, 'the window goes back while it waits');
	same([sent.slice(4), foot()], [[6, 7], ['Working it out…', false]]);
	q.answered();
	// Nothing was waited for: a word about something else.
	assert(q.failed('Late.') === false);
	same(foot(), [FROM_SAMPLE, false]);
	// Nothing more can be asked of the runs.
	q.ask({ index: 8 });
	q.ask({ index: 9 });
	q.drop();
	same([sent.slice(6), foot(), q.failed('Late.')], [[8], [FROM_SAMPLE, false], false]);
	same(q.answered(), {}, 'an answer nobody waits for');
}));

test('a value found is on a bound within a thousandth of the range it was looked for in, either way round, and in no other place', () => {
	same([[0, 0, 1], [0.0009, 0, 1], [0.0011, 0, 1], [0.9989, 0, 1], [0.9991, 0, 1], [1, 0, 1]].map((a) => boundOf(...a)),
		['lower', 'lower', null, null, 'upper', 'upper']);
	// In the space it was looked for in, which may lie below nought or have its ends turned round.
	same([boundOf(-6, -6, -2), boundOf(-2.003, -6, -2), boundOf(-4, -6, -2), boundOf(2, 2, 1), boundOf(1, 2, 1)], ['lower', 'upper', null, 'lower', 'upper']);
	assert(boundOf(NaN, 0, 1) === null);
});
