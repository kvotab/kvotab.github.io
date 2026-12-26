/* ==========================================================================
   THE FAMILY LINK - THE SERVER, ON CLOUDFLARE (worker.js)

   A Cloudflare Worker with one Durable Object for each family and one for
   the door, which counts the families and holds the codes that somebody is
   about to type. The Worker lets in the pages it knows (ORIGINS in
   wrangler.toml) and hands each question on; the rules are in family.mjs,
   whose head says what goes over the line.

   Deployed with `npx wrangler deploy` from this folder; README.md here says
   how, and how the pages are told of it.
   ========================================================================== */

import { DurableObject } from 'cloudflare:workers';
import { Door, Family, LIMITS, allowed, homeOf, placeOf, read, write } from './family.mjs';

/* Where the objects live: in the EU, when wrangler.toml says so. */
const within = (namespace, env) => (env.JURISDICTION ? namespace.jurisdiction(env.JURISDICTION) : namespace);
const theDoor = env => within(env.DOORS, env).getByName('door');

function place(ctx) {
  return {
    sql: ctx.storage.sql,
    now: () => Date.now(),
    wake: async (ms) => { await ctx.storage.setAlarm(Date.now() + ms); },
    clear: async () => { await ctx.storage.deleteAlarm(); await ctx.storage.deleteAll(); },
  };
}

async function answer(request, rules) {
  const asked = read(new Uint8Array(await request.arrayBuffer()));
  const { status, head, rest } = asked ? await rules.ask(asked, homeOf(request.headers.get('CF-Connecting-IP') || '')) : { status: 400, head: { error: 'line' } };
  return new Response(write(head, rest), { status, headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' } });
}

export class FamilyObject extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.family = null;
  }

  /* The object knows its family's name from the question, or, when the clock
     wakes it, from what it has kept. */
  rules(id) {
    if (!this.family) {
      this.family = new Family({ ...place(this.ctx), door: { may: (i, who) => theDoor(this.env).may(i, who), gone: (i) => theDoor(this.env).gone(i) } }, id);
      if (!id && this.family.about) this.family.id = this.family.about.id;
    }
    return this.family;
  }

  fetch(request) { return answer(request, this.rules(placeOf(new URL(request.url).pathname))); }
  alarm() { return this.rules(null).tick(); }
}

export class DoorObject extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.door = new Door(place(ctx));
  }

  fetch(request) { return answer(request, this.door); }
  may(id, who) { return this.door.may(id, who); }
  gone(id) { this.door.gone(id); }
  alarm() { return this.door.tick(); }
}

const say = (status, text, headers = {}) => new Response(text + '\n', { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', ...headers } });
const refuse = (status, error, headers) => new Response(write({ error }), { status, headers: { 'Content-Type': 'application/octet-stream', ...headers } });

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url), origin = request.headers.get('Origin');
    if (pathname === '/') return say(200, 'Keeps what the games at https://kvotab.se share within a family, locked by the family\'s own devices.');
    const id = placeOf(pathname);
    if (!id && pathname !== '/code') return say(404, 'not found');
    if (!allowed(origin, env.ORIGINS)) return say(403, 'not from this page');
    const readable = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...readable, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } });
    if (request.method !== 'POST') return say(405, 'only POST is answered here', { Allow: 'POST', ...readable });
    // How long it is has to be said, as every browser does: an object that is handed more than it can hold stops.
    const size = Number(request.headers.get('Content-Length'));
    if (!(size > 0)) return refuse(411, 'size', readable);
    if (size > LIMITS.box + 4000) return refuse(413, 'size', readable);
    let from;
    try {
      // All of it is read here, before an object is asked: its time is counted, and somebody who sends slowly would keep it waiting.
      const whole = new Request(request.url, { method: 'POST', headers: request.headers, body: await request.arrayBuffer() });
      from = await (id ? within(env.FAMILIES, env).getByName(id) : theDoor(env)).fetch(whole);
    } catch (e) {
      return refuse(503, 'closed', readable); // the day's allowance is used up, the object could not start, or not all of it came
    }
    const out = new Response(from.body, from);
    for (const [name, value] of Object.entries(readable)) out.headers.set(name, value);
    return out;
  },
};
