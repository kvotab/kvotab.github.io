/* ==========================================================================
   THE ADDRESS PROXY - ON CLOUDFLARE  (worker.js)

   A Cloudflare Worker with one Durable Object. The Worker takes a question at
   /search from a page that may use it (ORIGINS in wrangler.toml) and hands it
   to the object, which every question goes through, wherever it was asked:
   that is what lets it hold all of them to Nominatim's pace. The object's
   rules are in addresses.mjs.

   Nominatim is sent the question and who runs the proxy (USER_AGENT), and
   nothing of the visitor's.

   Deployed with `npx wrangler deploy` from this folder; README.md here says
   how, and how the page is told of it.
   ========================================================================== */

import { DurableObject } from 'cloudflare:workers';
import { AddressSearch, read_question } from './addresses.mjs';

/* In milliseconds, how long Nominatim's answer is waited for. */
const PATIENCE = 8000;

/* The address that Cloudflare gives for Workers that ask. A question to a
   server that is not behind Cloudflare may go with the visitor's under this
   name (CF-Connecting-IP), unless the Worker says otherwise. */
const A_WORKER = '2a06:98c0:3600::103';

export class Addresses extends DurableObject {
	constructor(ctx, env) {
		super(ctx, env);
		this.search = new AddressSearch({
			sql: ctx.storage.sql,
			now: () => Date.now(),
			sleep: (ms) => new Promise((go) => setTimeout(go, ms)),
			wake: async (ms) => { if (await ctx.storage.getAlarm() === null) await ctx.storage.setAlarm(Date.now() + ms); },
			ask: async (query) => {
				const stop = new AbortController(), late = setTimeout(() => stop.abort(new Error('no answer in time')), PATIENCE);
				try {
					const response = await fetch(env.NOMINATIM + '?' + query, { headers: { 'User-Agent': env.USER_AGENT, 'CF-Connecting-IP': A_WORKER }, signal: stop.signal });
					return { status: response.status, again: response.headers.get('Retry-After'), text: await response.text() };
				} finally {
					clearTimeout(late);	/* the object cannot sleep, and is paid for, while a timer runs */
				}
			}
		});
	}

	find(question, visitor) {
		return this.search.find(question, visitor);
	}

	alarm() {
		return this.search.forget();
	}
}

function say(status, text, headers) {
	return new Response(text + '\n', { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...headers } });
}

export default {
	async fetch(request, env) {
		const url = new URL(request.url), origin = request.headers.get('Origin');
		if (url.pathname === '/') return say(200, 'Looks up street addresses in OpenStreetMap for the coordinate conversions at https://kvotab.se/proj.html, one at a time for all who use the page.');
		if (url.pathname !== '/search') return say(404, 'not found');
		if (request.method !== 'GET') return say(405, 'only GET is answered here', { Allow: 'GET' });
		if (!env.ORIGINS.split(',').map((page) => page.trim()).includes(origin)) return say(403, 'not from this page');
		const readable = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
		const question = read_question(url.searchParams);
		if (!question) return say(400, 'no address to look up (q), or one that is too long', readable);
		const answer = await env.ADDRESSES.getByName('all').find(question, request.headers.get('CF-Connecting-IP'));
		return new Response(answer.text, { status: answer.status, headers: {
			'Content-Type': answer.status === 200 ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
			'Cache-Control': 'no-store',
			...(answer.again && { 'Retry-After': String(answer.again) }),
			...readable
		} });
	}
};
