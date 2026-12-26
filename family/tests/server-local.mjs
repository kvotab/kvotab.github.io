#!/usr/bin/env node
/* The family link's server on this machine, for the tests:

     node family/tests/server-local.mjs [port] [origins]

   The rules are the server's own (../worker/family.mjs); what Cloudflare
   gives them there (a database for each family, a clock to be woken by) is
   given them here by Node alone, with everything in memory. Nothing is
   installed, and nothing is kept when it stops.

   By default it listens on 127.0.0.1:8997 and takes pages of this machine.
   A test can start one in its own process with start(port, origins), or use
   the rules without any network by Here. The clock can be turned: clock.skew
   is added to the time that the rules go by.

   Only here, POST /test takes a line of JSON that makes trouble on purpose:
     {"down": true}     every question is refused, until {"down": false}
     {"deaf": 2}        the next two questions are done, but never answered
     {"slow": 500}      each answer waits so many milliseconds
     {"skew": 86400000} the clock is so far ahead
   and answers with {"asked": n, "puts": n, "families": n, "by": {id: puts}}. */

import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { Door, Family, LIMITS, allowed, homeOf, placeOf, read, write } from '../worker/family.mjs';

const LOCAL = 'http://127.0.0.1:*,http://localhost:*';

/** What a Durable Object is to the rules. */
export function place(clock, door) {
  let db = new DatabaseSync(':memory:'), due = null;
  return {
    sql: { exec(query, ...values) { const rows = db.prepare(query).all(...values); return { toArray: () => rows }; } },
    now: () => clock.now(),
    wake: async ms => { due = clock.now() + ms; },
    clear: async () => { db.close(); db = new DatabaseSync(':memory:'); due = null; },
    door,
    due: () => due,
    woken() { due = null; },
  };
}

/** All the families and the door, as the Worker finds them. */
export class Here {
  constructor(clock = { skew: 0, now() { return Date.now() + this.skew; } }) {
    this.clock = clock;
    this.counts = { asked: 0, puts: 0, by: {} };
    this.doorAt = place(clock);
    this.door = new Door(this.doorAt);
    this.places = new Map();
    this.awake = new Map();
  }
  family(id) {
    if (!this.places.has(id)) {
      this.places.set(id, place(this.clock, { may: async (i, who) => this.door.may(i, who), gone: async i => this.door.gone(i) }));
    }
    if (!this.awake.has(id)) this.awake.set(id, new Family(this.places.get(id), id));
    return this.awake.get(id);
  }
  /** The objects are put away, as Cloudflare does with them: only what is stored is left. */
  sleep() { this.awake.clear(); this.door = new Door(this.doorAt); }
  /** Whose time has come is woken. */
  async ring() {
    const now = this.clock.now();
    if (this.doorAt.due() !== null && this.doorAt.due() <= now) { this.doorAt.woken(); await this.door.tick(); }
    for (const [id, at] of this.places) if (at.due() !== null && at.due() <= now) { at.woken(); await this.family(id).tick(); }
  }
  async ask(path, bytes, who = 'me') {
    const id = placeOf(path);
    if (!id && path !== '/code') return { status: 404, head: { error: 'place' }, rest: null };
    const asked = read(bytes);
    this.counts.asked++;
    if (!asked) return { status: 400, head: { error: 'line' }, rest: null };
    if (asked.head.do === 'put') { this.counts.puts++; this.counts.by[id] = (this.counts.by[id] || 0) + 1; }
    return id ? this.family(id).ask(asked, who) : this.door.ask(asked, who);
  }
}

/** The same over http, as the Worker answers. */
export async function start(port = 8997, origins = LOCAL) {
  const here = new Here(), trouble = { down: false, deaf: 0, slow: 0 };
  const server = http.createServer(async (req, res) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    const bytes = new Uint8Array(Buffer.concat(parts)), { origin } = req.headers, path = new URL(req.url, 'http://x').pathname;
    const say = (status, body, headers = {}) => { res.writeHead(status, headers); res.end(body); };
    if (path === '/test') {
      const { skew, ...more } = bytes.length ? JSON.parse(new TextDecoder().decode(bytes)) : {};
      Object.assign(trouble, more);
      if (skew !== undefined) { here.clock.skew = skew; await here.ring(); }
      return say(200, JSON.stringify({ ...here.counts, families: here.door.sql('SELECT COUNT(*) AS n FROM family')[0].n }), { 'Access-Control-Allow-Origin': '*' });
    }
    if (trouble.down) return req.socket.destroy();
    if (!allowed(origin, origins)) return say(403, 'not from this page\n');
    const readable = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
    if (req.method !== 'POST') return say(405, 'only POST is answered here\n', readable);
    if (bytes.length > LIMITS.box + 4000) return say(413, write({ error: 'size' }), readable);
    const { status, head, rest } = await here.ask(path, bytes, homeOf(req.headers['cf-connecting-ip'] || req.socket.remoteAddress));
    if (trouble.deaf > 0) { trouble.deaf--; return req.socket.destroy(); }
    if (trouble.slow) await new Promise(go => { setTimeout(go, trouble.slow); });
    return say(status, write(head, rest), { ...readable, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' });
  });
  await new Promise((go, fail) => { server.once('error', fail); server.listen(port, '127.0.0.1', go); });
  return { port: server.address().port, here, trouble, close: () => new Promise(go => { server.close(go); server.closeAllConnections(); }) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { port } = await start(Number(process.argv[2]) || 8997, process.argv[3] || LOCAL);
  console.log(`the family link's server, for tests, on http://127.0.0.1:${port}`);
}
