#!/usr/bin/env node
/* The proxy for addresses (proj/proxy/), in Node:

       node proj/tests/test-proxy.mjs                 # about 5 s
       node proj/tests/test-proxy.mjs --cloudflare    # the same in Cloudflare's runtime

   Three parts. The first runs the rules (addresses.mjs) with a clock that the
   test turns and a Nominatim that answers when the test says: the pace, in
   whatever way questions and answers fall; what is kept, how and for how long;
   what a refusal does; how much there is for a day and for one visitor; and
   what is still known when the object has been put away in between. The second
   speaks to the Worker (worker.js) as the page does, with a server of the
   test's own in Nominatim's place: who is let in, what is passed on, and how
   the answers look. The third holds the proxy against the page's own question
   and against wrangler.toml.

   In Node, the second part's Worker has a Durable Object made of what Node
   has. With --cloudflare it runs as it will at Cloudflare, by `wrangler dev`,
   in a temporary folder and on free ports; that takes no account, but npx
   fetches wrangler if it is not there (WRANGLER names another command).

   Nobody else is asked anything. Exit status is 0 when every check passes. */

import { spawn } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { createRequire, registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { AddressSearch, DAY_LIMIT, KEPT, KEPT_NOTHING, LINE, REST, SPELL, VISITOR_LIMIT, query_for, read_question } from '../proxy/addresses.mjs';

const { check, same, done } = createRequire(import.meta.url)('./node.js');

const PROXY = fileURLToPath(new URL('../proxy/', import.meta.url));
const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const NOON = Date.UTC(2026, 11, 23, 12);
const LIST = '[{"display_name":"Storgatan 5"}]';

/* ── The rules, with a clock that the test turns ─────────────────────── */

/* A digest is made on another thread. Here they are made in turn, so that
   questions asked in one moment keep their order; and settled() is when none
   is being made and everything that could go on has. */
let digesting = 0, last_digest = Promise.resolve();
const digest = crypto.subtle.digest.bind(crypto.subtle);
crypto.subtle.digest = (...what) => {
	digesting++;
	last_digest = last_digest.then(() => digest(...what));
	return last_digest.finally(() => { digesting--; });
};
async function settled() {
	do await new Promise(setImmediate); while (digesting);
	await new Promise(setImmediate);
}

function storage(db) {
	return { exec(query, ...values) { const rows = db.prepare(query).all(...values); return { toArray: () => rows }; } };
}

/* The rules and what they are given: sent has the questions that went to
   Nominatim, each answered by give() or fail(), or as they come by answer.
   With before, the object as it wakes: the same storage and time, and nothing
   else that it knew. */
function world(before) {
	const w = { now: NOON, db: new DatabaseSync(':memory:'), waking: null, ...before && { now: before.now, db: before.db, waking: before.waking },
		sent: [], timers: [], answer: null };
	w.after = (ms) => new Promise((go) => { w.timers.push({ at: w.now + ms, go }); });
	w.search = new AddressSearch({
		sql: storage(w.db),
		now: () => w.now,
		sleep: w.after,
		wake: async (ms) => { if (w.waking === null) w.waking = w.now + ms; },
		ask: (query) => new Promise((give, fail) => {
			const sent = { at: w.now, words: query.get('q'), query: String(query) };
			sent.give = (status, text, again) => { sent.answered = w.now; give({ status, text, again: again === undefined ? null : again }); };
			sent.fail = (why) => { sent.answered = w.now; fail(new Error(why)); };
			w.sent.push(sent);
			if (w.answer) w.answer(sent);
		})
	});
	/* A question asked: got is its answer, once there is one. */
	w.ask = (words, visitor = 'someone', anywhere = false) => {
		const asked = { at: w.now, got: null };
		w.search.find({ words, anywhere }, visitor).then((got) => { asked.got = got; asked.after = w.now - asked.at; }, (err) => { asked.got = err; });
		return asked;
	};
	w.go = async (ms) => {
		const end = w.now + ms;
		for (;;) {
			await settled();
			const next = w.timers.filter((timer) => timer.at <= end).sort((a, b) => a.at - b.at)[0];
			if (!next) break;
			w.timers.splice(w.timers.indexOf(next), 1);
			w.now = Math.max(w.now, next.at);
			next.go();
		}
		w.now = end;
		await settled();
	};
	w.words = () => w.sent.map((sent) => sent.words);
	return w;
}
const status = (asked) => asked.got && asked.got.status;
const said = (asked) => asked.got && [asked.got.status, asked.got.text.trim(), asked.got.again];

/* One question. */
{
	const w = world();
	const first = w.ask('Storgatan 5, Umeå');
	await w.go(0);
	same('a question is sent at once', w.words(), ['Storgatan 5, Umeå']);
	same('... as Nominatim takes it', w.sent[0].query, 'q=Storgatan+5%2C+Ume%C3%A5&format=jsonv2&addressdetails=1&limit=40&accept-language=sv&countrycodes=se');
	same('... and is not answered before Nominatim has', first.got, null);
	w.sent[0].give(200, LIST);
	await w.go(0);
	same('its answer is given as it came', first.got, { status: 200, text: LIST, again: null });

	const again = [w.ask('Storgatan 5, Umeå', 'another'), w.ask('STORGATAN 5, UMEÅ')];
	await w.go(0);
	same('asked again, by anyone and in other letters: the same answer', again.map((a) => a.got), [first.got, first.got]);
	same('... and nothing sent', w.sent.length, 1);
	const abroad = w.ask('Storgatan 5, Umeå', 'someone', true);
	await w.go(REST);
	same('anywhere is another question', w.sent[1].query, 'q=Storgatan+5%2C+Ume%C3%A5&format=jsonv2&addressdetails=1&limit=40&accept-language=sv');
	w.sent[1].give(200, '[]');
	await w.go(0);
	same('... with an answer of its own', abroad.got, { status: 200, text: '[]', again: null });
}

/* How long an answer is kept. */
for (const [what, text, kept] of [['an answer', LIST, KEPT], ['that nothing was found', '[]', KEPT_NOTHING]]) {
	const w = world();
	w.answer = (sent) => sent.give(200, text);
	w.ask('Storgatan 5');
	await w.go(0);
	w.now = NOON + kept - 1;
	const last = w.ask('Storgatan 5');
	await w.go(0);
	same(what + ' is kept for ' + kept / DAY + ' days', [status(last), w.sent.length], [200, 1]);
	w.now = NOON + kept;
	w.ask('Storgatan 5');
	await w.go(0);
	same('... and then asked for again', w.sent.length, 2);
	w.now += kept - 1;
	w.ask('Storgatan 5');
	await w.go(0);
	same('... and kept as long once more', w.sent.length, 2);
}

/* Several at once: one at a time, with a rest in between. */
{
	const w = world();
	const [a, b, c] = ['A 1', 'B 2', 'C 3'].map((words) => w.ask(words));
	await w.go(5 * SECOND);
	same('while one is on its way no other is sent', w.words(), ['A 1']);
	w.sent[0].give(200, LIST);
	await w.go(REST - 1);
	same('nor in the rest after its answer', [status(a), w.words()], [200, ['A 1']]);
	await w.go(1);
	same('... but then', w.words(), ['A 1', 'B 2']);
	check('the rest is over a second', REST > SECOND);
	w.sent[1].fail('no network');
	await w.go(REST - 1);
	same('there is a rest after one that failed too', [status(b), w.words()], [502, ['A 1', 'B 2']]);
	await w.go(1);
	w.sent[2].give(200, LIST);
	await w.go(0);
	same('... and the next has its answer', [status(c), w.words()], [200, ['A 1', 'B 2', 'C 3']]);
	const late = w.ask('D 4');
	await w.go(REST - 1);
	same('one that comes in the rest waits for the end of it', w.sent.length, 3);
	await w.go(1);
	same('... and no longer', w.sent.length, 4);
	w.sent[3].give(200, LIST);
	await w.go(HOUR);
	w.ask('E 5');
	await w.go(0);
	same('one that comes when all is quiet does not wait', [status(late), w.sent.length], [200, 5]);
}
{
	const w = world();
	const asked = [w.ask('Storgatan 5', 'one'), w.ask('storgatan 5', 'two'), w.ask('Storgatan 5', 'three')];
	await w.go(MINUTE);
	same('the same asked by several at once is sent once', w.words(), ['Storgatan 5']);
	w.sent[0].give(200, LIST);
	await w.go(0);
	same('... and answered to all', asked.map(status), [200, 200, 200]);
}
{
	const w = world();
	const asked = Array.from({ length: LINE + 1 }, (_, i) => w.ask('Storgatan ' + i, 'visitor ' + i));
	await w.go(0);
	same('one more than the line holds is refused at once', [asked.slice(0, LINE).map(status), said(asked[LINE])], [Array(LINE).fill(null), [503, 'too many are asking at once', 7]]);
	const same_again = w.ask('Storgatan 1');
	await w.go(0);
	same('... but one that is in the line already waits with it', same_again.got, null);
	w.sent[0].give(200, LIST);
	await w.go(0);
	const next = w.ask('Storgatan 77');
	await w.go(0);
	same('... and there is room when one has been answered', next.got, null);
	w.answer = (sent) => sent.give(200, LIST);
	w.sent[0].give(200, LIST);
	await w.go(LINE * REST);
	same('... and all are answered in their order', [status(next), w.words()], [200, [0, 1, 2, 3, 4, 5, 77].map((n) => 'Storgatan ' + n)]);
}

/* When Nominatim refuses. */
for (const [code, again, quiet] of [[429, '120', 2 * MINUTE], [429, '5', MINUTE], [429, '60', MINUTE], [429, '61', 61 * SECOND], [429, null, HOUR], [429, '0', HOUR],
	[429, 'Wed, 23 Dec 2026 13:00:00 GMT', HOUR], [429, '999999', DAY], [403, null, HOUR], [503, null, HOUR], [509, null, HOUR]]) {
	const label = 'refused with ' + code + (again === null ? '' : ' and Retry-After ' + again);
	const w = world();
	w.ask('Känd 1');
	await w.go(0);
	w.sent[0].give(200, LIST);
	await w.go(REST);
	const asked = [w.ask('A 1'), w.ask('B 2'), w.ask('C 3')];
	await w.go(0);
	w.sent[1].give(code, 'Go away', again);
	await w.go(0);
	const until = 'Nominatim has refused, and is left alone until ' + new Date(w.now + quiet).toISOString();
	same(label + ': said to who asked, and to those who wait', asked.map(said), Array(3).fill([503, until, quiet / SECOND]));
	await w.go(quiet - 1);
	const known = w.ask('KÄND 1'), late = w.ask('D 4');
	await w.go(0);
	same('... what is kept is given all the same, and nothing asked', [status(known), said(late), w.words()], [200, [503, until, 1], ['Känd 1', 'A 1']]);
	await w.go(1);
	w.ask('A 1');
	await w.go(0);
	same('... until then, when it is asked again', w.words(), ['Känd 1', 'A 1', 'A 1']);
}

/* When it answers nothing that can be used. */
for (const [label, give, why] of [
	['a fault of its own', (sent) => sent.give(500, 'oops'), 'Nominatim answered with HTTP 500 and no list'],
	['a page in place of a list', (sent) => sent.give(200, '<html>'), 'Nominatim answered with HTTP 200 and no list'],
	['something that is no list', (sent) => sent.give(200, '{"error":"x"}'), 'Nominatim answered with HTTP 200 and no list'],
	['a list with an error for its status', (sent) => sent.give(400, '[]'), 'Nominatim answered with HTTP 400 and no list'],
	['no answer', (sent) => sent.fail('it took too long'), 'Nominatim did not answer: it took too long'],
]) {
	const w = world();
	const [a, b] = [w.ask('A 1'), w.ask('B 2')];
	await w.go(0);
	give(w.sent[0]);
	await w.go(REST);
	same(label + ': said, and the next is asked', [said(a), w.words()], [[502, why, null], ['A 1', 'B 2']]);
	w.sent[1].give(200, LIST);
	w.answer = (sent) => sent.give(200, LIST);
	const again = w.ask('A 1');
	await w.go(REST);
	same('... it is not kept: asked again, it is sent again', [status(b), status(again), w.words()], [200, 200, ['A 1', 'B 2', 'A 1']]);
}

/* So many a day. */
{
	const w = world();
	w.answer = (sent) => sent.give(200, LIST);
	for (let i = 0; i < DAY_LIMIT - 2; i++) { w.ask('Storgatan ' + i, 'visitor ' + i); await w.go(REST); }
	const last = [w.ask('A 1', 'a'), w.ask('B 2', 'b'), w.ask('C 3', 'c'), w.ask('D 4', 'd')];
	await w.go(4 * REST);
	const why = 'no more addresses are looked up today', midnight = NOON + 12 * HOUR;
	same('of those in the line only as many are sent as the day has left', [last.map(status), w.sent.length], [[200, 200, 503, 503], DAY_LIMIT]);
	const refused = w.ask('E 5', 'e'), known = w.ask('Storgatan 0', 'e');
	await w.go(0);
	same('then nobody is let in, until midnight UTC', said(refused), [503, why, Math.ceil((midnight - w.now) / SECOND)]);
	same('... but what is kept is given', status(known), 200);
	w.now = midnight - 1;
	const before = w.ask('F 6', 'f');
	await w.go(1);
	const after = w.ask('G 7', 'g');
	await w.go(0);
	same('... and a new day begins', [status(before), status(after), w.sent.length], [503, 200, DAY_LIMIT + 1]);
	const next = world(w);
	next.answer = w.answer;
	next.now = w.now + REST;
	for (let i = 0; i < DAY_LIMIT - 1; i++) { next.ask('Nygatan ' + i, 'visitor ' + i); await next.go(REST); }
	const over = next.ask('Nygatan 5000', 'h');
	await next.go(0);
	same('... with as many as the last, counted from its first', [next.sent.length, status(over)], [DAY_LIMIT - 1, 503]);
}

/* So many for one visitor. */
{
	const w = world();
	w.answer = (sent) => sent.give(200, LIST);
	const start = w.now;
	for (let i = 0; i < VISITOR_LIMIT; i++) { w.ask('Storgatan ' + i, 'eager'); w.ask('Storgatan ' + i, 'eager'); await w.go(REST); }
	const [more, known, other] = [w.ask('Nygatan 1', 'eager'), w.ask('Storgatan 1', 'eager'), w.ask('Nygatan 2', 'another')];
	await w.go(REST);
	same('one visitor has so many in a spell', said(more), [429, 'too many addresses from one visitor', Math.ceil((start + SPELL - w.now + REST) / SECOND)]);
	same('... what is kept is given, and is not counted', status(known), 200);
	same('... and others go on', [status(other), w.sent.length], [200, VISITOR_LIMIT + 1]);
	w.now = start + SPELL - 1;
	const before = w.ask('Nygatan 3', 'eager');
	await w.go(1);
	const after = w.ask('Nygatan 4', 'eager');
	await w.go(0);
	same('... until the next spell', [status(before), status(after)], [429, 200]);
}

/* What is known when the object has been put away and wakes. */
{
	const w = world();
	w.ask('A 1');
	await w.go(0);
	const awake = world(w);
	awake.ask('B 2');
	await awake.go(REST - 1);
	same('woken while a question was on its way: the rest is kept from when it was sent', awake.sent.length, 0);
	await awake.go(1);
	same('... and no longer', awake.sent.length, 1);
	awake.sent[0].give(429, 'Go away', '600');
	await awake.go(0);
	const later = world(awake);
	const refused = later.ask('C 3');
	await later.go(5 * MINUTE);
	same('a refusal is remembered', [status(refused), later.sent.length], [503, 0]);
	const at_last = world(later);
	at_last.now = NOON + 30 * MINUTE;
	at_last.answer = (sent) => sent.give(200, LIST);
	at_last.ask('D 4');
	await at_last.go(0);
	const kept = world(at_last);
	const known = kept.ask('D 4');
	await kept.go(0);
	same('... and so is an answer', [status(known), kept.sent.length], [200, 0]);
}

/* What is kept goes when its time has come. */
{
	const w = world();
	w.answer = (sent) => sent.give(200, sent.words === 'Ingenstans 1' ? '[]' : LIST);
	const kept = () => w.db.prepare('SELECT count(*) AS n FROM answers').all()[0].n;
	const wakes = async () => { w.now = w.waking; w.waking = null; await w.search.forget(); };
	w.ask('Storgatan 5');
	await w.go(HOUR);
	w.ask('Ingenstans 1');
	await w.go(HOUR);
	same('it is looked through a day after the first is kept', w.waking, NOON + DAY);
	await wakes();
	same('... when none is old enough', [kept(), w.waking], [2, NOON + 2 * DAY]);
	await wakes();
	same('... what found nothing goes first', [kept(), w.waking], [1, NOON + 3 * DAY]);
	let days = 2;
	while (w.waking !== null && days < 100) { await wakes(); days++; }
	same('... the rest after its month, and then nothing wakes it', [kept(), days], [0, 30]);
}

/* Nothing that was typed, nor by whom, is in what is stored. */
{
	const w = world();
	w.answer = (sent) => sent.give(200, '[]');
	w.ask('Hemliga ord', '203.0.113.7');
	await w.go(0);
	const tables = w.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((table) => table.name);
	const all = JSON.stringify(tables.map((table) => w.db.prepare(`SELECT * FROM "${table}"`).all()));
	same('neither the words nor the visitor are stored', [tables.sort(), /hemliga|203\.0/i.test(all), all.length > 60], [['answers', 'pace'], false, true]);
}

/* Three days of visitors who come as they please, and a Nominatim that is
   slow, fails and refuses now and then. */
{
	const w = world();
	let seed = 20261223;
	const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
	w.answer = async (sent) => {
		await w.after(50 + 6000 * random() ** 4);
		const luck = random();
		sent.kind = luck < 0.004 ? 'refused' : luck < 0.05 ? 'failed' : luck < 0.2 ? 'nothing' : 'found';
		if (sent.kind === 'refused') sent.give(429, 'Go away', '300');
		else if (sent.kind === 'failed') sent.fail('no network');
		else sent.give(200, sent.kind === 'nothing' ? '[]' : LIST);
	};
	/* They come in clusters. An hour of the first day has one who asks every
	   two seconds, and the second day three times as many as the others. */
	const asked = [];
	for (let n = 0; w.now < NOON + 3 * DAY; n++) {
		const day = (w.now - NOON) / DAY, eager = day > 0.1 && day < 0.1 + 1 / 24;
		await w.go(eager ? 2 * SECOND : random() < 0.7 ? 1500 * random() : (day > 1 && day < 2 ? 160 : 480) * SECOND * random());
		asked.push(eager ? w.ask('Nygatan ' + n, 'eager') : w.ask('Storgatan ' + Math.floor(5000 * random() ** 2), 'visitor ' + Math.floor(40 * random())));
	}
	await w.go(MINUTE);
	const { sent } = w, gaps = sent.slice(1).map((next, i) => next.at - sent[i].answered);
	const until = {}, twice = [], early = [], by_day = {};
	for (const one of sent) {
		if (until[one.words] > one.at) twice.push(one.words);
		until[one.words] = one.answered + ({ found: KEPT, nothing: KEPT_NOTHING }[one.kind] || 0);
		by_day[Math.floor(one.at / DAY)] = (by_day[Math.floor(one.at / DAY)] || 0) + 1;
	}
	sent.forEach((one, i) => { if (one.kind === 'refused' && sent[i + 1] && sent[i + 1].at < one.answered + 300 * SECOND) early.push(one.at); });
	const count = (code) => asked.filter((one) => status(one) === code).length;
	const kinds = ['found', 'nothing', 'failed', 'refused'].map((kind) => sent.filter((one) => one.kind === kind).length), answers = [200, 429, 502, 503].map(count);
	check('three days: enough happened to tell', Math.min(...kinds) > 4 && Math.min(...answers) > 50 && answers[0] - kinds[0] - kinds[1] > 1000, JSON.stringify({ asked: asked.length, kinds, answers, by_day }));
	same('... everyone was answered', asked.filter((one) => !status(one)).length, 0);
	check('... never less than a second from an answer to the next question', Math.min(...gaps) >= SECOND, Math.min(...gaps) + ' ms');
	same('... nothing asked that was known', twice, []);
	same('... nothing asked while it was to be left alone', early, []);
	same('... and never more in a day than there are, which one of the days had', Math.max(...Object.values(by_day)), DAY_LIMIT);
}

/* What is a question. */
const read = (address) => read_question(new URLSearchParams(address));
same('the words, in Sweden', read('q=Storgatan+5&countrycodes=se'), { words: 'Storgatan 5', anywhere: false });
same('... or anywhere', read('q=Storgatan+5'), { words: 'Storgatan 5', anywhere: true });
same('... without spaces to spare', read('q=++Storgatan+++5%0A,%09Ume%C3%A5++'), { words: 'Storgatan 5 , Umeå', anywhere: true });
same('... one way for letters that can be written in two', read('q=' + encodeURIComponent('Umea\u030a')), { words: 'Ume\u00e5', anywhere: true });
same('... and whatever else is asked for is not read', read('q=X&format=xml&limit=9999&email=x&viewbox=1,2,3,4'), { words: 'X', anywhere: true });
same('no words, too many, or another country: no question', ['', 'q=', 'q=+%20+', 'q=' + 'x'.repeat(201), 'q=X&countrycodes=de', 'q=X&countrycodes=se,no', 'q=X&countrycodes='].map(read), Array(7).fill(null));
same('... and 200 characters are not too many', read('q=' + 'x'.repeat(200)).words.length, 200);

/* ── The Worker, spoken to as the page does ──────────────────────────── */

const toml = readFileSync(path.join(PROXY, 'wrangler.toml'), 'utf8');
const setting = (name) => (toml.match(new RegExp('^' + name + ' = "([^"]*)"$', 'm')) || [])[1];
const SITE = 'https://kvotab.se';

/* Nominatim's stand-in: what it was asked, and an answer by the words, or none. */
const asked = [];
const nominatim = http.createServer((request, response) => {
	const { pathname, searchParams } = new URL(request.url, 'http://stand-in');
	asked.push({ at: performance.now(), pathname, query: String(searchParams), headers: request.headers });
	const words = searchParams.get('q');
	if (/^Tyst/.test(words)) return;
	const [code, text, headers] = /^Avvisad/.test(words) ? [429, 'Too many requests', { 'Retry-After': '120' }] : /^Trasig/.test(words) ? [500, 'oops', {}] : [200, JSON.stringify([{ display_name: words }]), {}];
	response.writeHead(code, { 'Content-Type': 'application/json', ...headers });
	response.end(text);
	asked[asked.length - 1].answered = performance.now();
});
await new Promise((go) => nominatim.listen(0, '127.0.0.1', go));
const STAND_IN = 'http://127.0.0.1:' + nominatim.address().port + '/search';

/* The Worker in Node: what it takes from Cloudflare is made of what Node has.
   A question that the Worker sends without saying whose it is goes with the
   visitor's address, as Cloudflare may send it (its runtime on this computer
   never does, so only this shows whether the Worker leaves that open). alarm
   has when its object is to be woken, and wake() wakes it, as Cloudflare does. timers(work) does work, and gives how long the longest timer that it
   set was for, and the long ones that still run (Node's own fetch leaves short
   ones); with hurry, none runs for longer than a moment. */
async function in_node() {
	registerHooks({ resolve: (name, context, next) => name === 'cloudflare:workers'
		? { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true } : next(name, context) });
	const { default: worker, Addresses } = await import('../proxy/worker.js');
	const node_fetch = globalThis.fetch;
	globalThis.fetch = (address, how) => {
		const headers = new Headers(how.headers);
		if (!headers.has('CF-Connecting-IP')) headers.set('CF-Connecting-IP', '203.0.113.7');
		return node_fetch(address, { ...how, headers });
	};
	const alarm = { at: null }, objects = {}, env = { ORIGINS: setting('ORIGINS'), USER_AGENT: setting('USER_AGENT'), NOMINATIM: STAND_IN };
	env.ADDRESSES = { getByName: (name) => objects[name] || (objects[name] = new Addresses({ storage: {
		sql: storage(new DatabaseSync(':memory:')), getAlarm: async () => alarm.at, setAlarm: async (at) => { alarm.at = at; }
	} }, env)) };
	return { speak: (where, how) => worker.fetch(new Request('https://proxy.test' + where, how), env), stop() { globalThis.fetch = node_fetch; }, alarm,
		wake: () => { alarm.at = null; return Promise.all(Object.values(objects).map((object) => object.alarm())); },
		async timers(work, hurry) {
			const { setTimeout, clearTimeout } = globalThis, running = new Set();
			let longest = 0;
			globalThis.setTimeout = (go, ms, ...more) => {
				longest = Math.max(longest, ms);
				const timer = setTimeout(() => { running.delete(timer); go(...more); }, hurry ? Math.min(ms, 100) : ms);
				if (ms > 5 * SECOND) running.add(timer);
				return timer;
			};
			globalThis.clearTimeout = (timer) => { running.delete(timer); clearTimeout(timer); };
			try { await work(); } finally { Object.assign(globalThis, { setTimeout, clearTimeout }); }
			return { longest, running: [...running] };
		} };
}

async function free_port() {
	const server = http.createServer();
	await new Promise((go) => server.listen(0, '127.0.0.1', go));
	const { port } = server.address();
	await new Promise((go) => server.close(go));
	return port;
}

/* The Worker in Cloudflare's runtime on this computer. */
async function at_cloudflare() {
	const folder = mkdtempSync(path.join(tmpdir(), 'address-proxy-')), port = await free_port();
	for (const file of ['addresses.mjs', 'worker.js', 'wrangler.toml']) cpSync(path.join(PROXY, file), path.join(folder, file));
	const [command, ...first] = (process.env.WRANGLER || 'npx --yes wrangler').split(' ');
	const run = spawn(command, [...first, 'dev', '--ip', '127.0.0.1', '--port', port, '--inspector-port', await free_port(), '--var', 'NOMINATIM:' + STAND_IN],
		{ cwd: folder, detached: true, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' }, stdio: ['ignore', 'pipe', 'pipe'] });
	let log = '';
	for (const stream of [run.stdout, run.stderr]) stream.on('data', (text) => { log += text; });
	const stop = () => { try { process.kill(-run.pid); } catch (err) { /* it has ended */ } rmSync(folder, { recursive: true, force: true }); };
	const speak = (where, how) => fetch('http://127.0.0.1:' + port + where, how);
	for (const end = Date.now() + 3 * MINUTE; ; await new Promise((go) => setTimeout(go, 250))) {
		const up = await speak('/').then((answer) => answer.ok, () => false);
		if (up) return { speak, stop };
		if (run.exitCode !== null || Date.now() > end) { stop(); throw new Error('wrangler dev did not start:\n' + log); }
	}
}

const proxy = process.argv.includes('--cloudflare') ? await at_cloudflare() : await in_node();
try {
	const from = (origin, more) => ({ headers: { ...(origin && { Origin: origin }), ...more } });
	const answer = async (where, how) => {
		const got = await proxy.speak(where, how), head = (name) => got.headers.get(name);
		return { status: got.status, text: await got.text(), type: head('Content-Type'), readable: head('Access-Control-Allow-Origin'), again: head('Retry-After'), kept: head('Cache-Control'), vary: head('Vary'), allow: head('Allow') };
	};
	const question = (words, more = '&countrycodes=se') => '/search?q=' + encodeURIComponent(words) + '&format=jsonv2&addressdetails=1&limit=40&accept-language=sv' + more;

	const about = await answer('/');
	same('its own address says what it is', [about.status, about.type, about.text.includes('https://kvotab.se/proj.html')], [200, 'text/plain; charset=utf-8', true]);
	same('no other address is anything', [(await answer('/x', from(SITE))).status, (await answer('/search/x?q=x', from(SITE))).status], [404, 404]);
	const posted = await answer(question('A 1'), { method: 'POST', ...from(SITE) });
	same('it is asked by GET only', [posted.status, posted.allow], [405, 'GET']);
	for (const origin of [null, 'null', 'https://example.com', 'http://kvotab.se', 'https://kvotab.se.example.com', 'https://www.kvotab.se', 'https://kvotab.se:8443', '*'])
		same('not for ' + (origin || 'nobody'), Object.values(await answer(question('A 1'), from(origin))).slice(0, 4), [403, 'not from this page\n', 'text/plain; charset=utf-8', null]);
	const empty = await answer('/search?q=', from(SITE));
	same('no question: said so that the page can read it', [empty.status, empty.readable, empty.text], [400, SITE, 'no address to look up (q), or one that is too long\n']);
	same('... and nobody has been asked anything yet', asked.length, 0);

	let first;
	const visit = async () => { first = await answer(question('Storgatan 5, Umeå'), from(SITE, { Cookie: 'who=me', Referer: 'https://kvotab.se/', 'User-Agent': 'A visitor', 'X-Forwarded-For': '203.0.113.7', 'CF-Connecting-IP': '203.0.113.7' })); };
	if (proxy.timers) same('no timer is left running after an answer: the object could not sleep', (await proxy.timers(visit)).running.length, 0);
	else await visit();
	same('a question: its answer, for the page alone', first, { status: 200, text: '[{"display_name":"Storgatan 5, Umeå"}]', type: 'application/json; charset=utf-8', readable: SITE, again: null, kept: 'no-store', vary: 'Origin', allow: null });
	same('Nominatim was asked as the page asks', [asked.length, asked[0].pathname, asked[0].query], [1, '/search', String(new URLSearchParams(question('Storgatan 5, Umeå').split('?')[1]))]);
	same('... by the proxy, in its own name', asked[0].headers['user-agent'], setting('USER_AGENT'));
	same('... and told nothing of the visitor', [asked[0].headers.cookie, asked[0].headers.referer, asked[0].headers.origin, /203\.0\.113|A visitor/.test(JSON.stringify(asked[0].headers))], [undefined, undefined, undefined, false]);
	if (proxy.timers) same('... but that a Worker asks', asked[0].headers['cf-connecting-ip'], '2a06:98c0:3600::103');
	if (proxy.alarm) check('... and what is kept is looked through in a day', Math.abs(proxy.alarm.at - Date.now() - DAY) < MINUTE, proxy.alarm.at);
	const alarm = proxy.alarm && proxy.alarm.at;
	same('the same again is not asked again', [(await answer(question('storgatan 5,  UMEÅ '), from(SITE))).text, asked.length], [first.text, 1]);

	const both = await Promise.all([answer(question('Nygatan 1', ''), from(SITE)), answer(question('Nygatan 2'), from(SITE))]);
	same('two at once are both answered', both.map((got) => got.status), [200, 200]);
	if (proxy.alarm) {
		same('... and do not put off that day', proxy.alarm.at, alarm);
		await proxy.wake();
		check('... after which comes another, as long as anything is kept', Math.abs(proxy.alarm.at - Date.now() - DAY) < MINUTE, proxy.alarm.at);
	}
	const gaps = asked.slice(1).map((next, i) => next.at - asked[i].answered);
	check('... and Nominatim had its rest before each', asked.length === 3 && Math.min(...gaps) >= SECOND, asked.length + ' asked, ' + gaps.map(Math.round) + ' ms');
	const broken = await answer(question('Trasig 1'), from(SITE));
	same('a fault of Nominatim\'s: said so that the page can read it', [broken.status, broken.readable, broken.again, broken.text], [502, SITE, null, 'Nominatim answered with HTTP 500 and no list\n']);
	let silent;
	const began = performance.now(), wait_for_it = async () => { silent = await answer(question('Tyst 1'), from(SITE)); };
	const waited = proxy.timers ? (await proxy.timers(wait_for_it, true)).longest : await wait_for_it().then(() => performance.now() - began);
	same('no answer from it: given up after eight seconds, and said', [silent.status, silent.readable, silent.text], [502, SITE, 'Nominatim did not answer: no answer in time\n']);
	check('... not before, and not long after', waited >= 8 * SECOND && waited < 12 * SECOND, waited + ' ms');
	const refused = await answer(question('Avvisad 1'), from(SITE));
	same('a refusal: when to ask again', [refused.status, refused.readable, Number(refused.again) > 100 && Number(refused.again) <= 120, refused.type], [503, SITE, true, 'text/plain; charset=utf-8']);
	same('... and until then nothing is asked', [(await answer(question('Nygatan 3'), from(SITE))).status, asked.length], [503, 6]);
	same('... but what is kept is given', (await answer(question('Nygatan 2'), from(SITE))).status, 200);
} finally {
	proxy.stop();
	nominatim.close();
	nominatim.closeAllConnections();
}

/* ── The page and the proxy ──────────────────────────────────────────── */

/* The page's script for places and addresses, on a page at origin and with
   the proxy named or not; asked has the addresses it fetches. */
const PLACES = readFileSync(new URL('../js/proj-places.js', import.meta.url), 'utf8');
function page(origin, proxy_at) {
	const named = /^var ADDRESS_PROXY = '([^']*)';$/m;
	const at = { origin, asked: [] };
	at.ctx = vm.createContext({ location: { origin }, performance, setTimeout, URLSearchParams,
		fetch: async (address) => { at.asked.push(new URL(address)); return { ok: true, json: async () => [] }; } });
	vm.runInContext(proxy_at === undefined ? PLACES : PLACES.replace(named, "var ADDRESS_PROXY = '" + proxy_at + "';"), at.ctx);
	at.ctx.ADDRESS_PAUSE = 0;
	return at;
}
const NAMED = 'https://proxy.example/search', ITSELF = 'https://nominatim.openstreetmap.org/search';
same('the page asks the proxy when it is named, and a copy of the page never',
	[[SITE, NAMED], [SITE, ''], ['http://127.0.0.1:8000', NAMED], ['https://example.com', NAMED]].map(([origin, at]) => page(origin, at).ctx.ADDRESS_SEARCH), [NAMED, ITSELF, ITSELF, ITSELF]);
const now = page(SITE).ctx;
same('the page has it where it is deployed', now.ADDRESS_PROXY, 'https://' + setting('name') + '.kvotab.workers.dev/search');
same('the proxy takes the page that is given it, and that page alone', setting('ORIGINS'), now.ADDRESS_PROXY_FOR);
same('it asks where the page would', setting('NOMINATIM'), ITSELF);
check('it says whose it is', /https:\/\/kvotab\.se\/proj\.html/.test(setting('USER_AGENT')), setting('USER_AGENT'));
check('Cloudflare is told to log nothing', /^\[observability\]\nenabled = false$/m.test(toml));
for (const anywhere of [false, true]) {
	const visitor = page(SITE, NAMED);
	await visitor.ctx.ask_nominatim('Storgatan 5, Umeå', anywhere);
	const read = read_question(visitor.asked[0].searchParams);
	same('what the page asks is what the proxy asks for it, ' + (anywhere ? 'anywhere' : 'in Sweden'), [read, String(query_for(read))], [{ words: 'Storgatan 5, Umeå', anywhere }, String(visitor.asked[0].searchParams)]);
}
same('the longest words the page takes are not too long for the proxy', [now.LONGEST_NAME, !!read('q=' + 'x'.repeat(now.LONGEST_NAME)), read('q=' + 'x'.repeat(now.LONGEST_NAME + 1))], [200, true, null]);
check('the last in the line has an answer before the page gives up, when Nominatim takes half a second', (LINE - 1) * (REST + 500) + 500 < now.SEARCH_WAIT, now.SEARCH_WAIT);

done();
