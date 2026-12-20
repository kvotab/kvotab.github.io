/* ==========================================================================
   THE RELAY - ON CLOUDFLARE (worker.js)

   A Cloudflare Worker with one Durable Object for each room. The Worker
   takes a WebSocket at /room/<code> from a page that may use the relay
   (ORIGINS in wrangler.toml) and hands it to the room of that code; the
   room's rules are in room.mjs. The connections are the Durable Object's
   hibernating kind: between messages the object is not in memory, and what
   it needs to know of a connection is kept with the connection (its tags
   and a note). A ~p is answered ~q without waking the object.

   Deployed with `npx wrangler deploy` from this folder; README.md here
   says how.
   ========================================================================== */

import { DurableObject } from 'cloudflare:workers';
import { allowed, asked, enter, said, left, tick } from './room.mjs';

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('~p', '~q'));
    this.at = {
      get: (name) => ctx.storage.get(name),
      put: (name, value) => ctx.storage.put(name, value),
      clear: async () => { await ctx.storage.deleteAlarm(); await ctx.storage.deleteAll(); },
      sockets: (tag) => ctx.getWebSockets(tag).filter((s) => s.readyState === 1),
      accept: (sock, tags, note) => { ctx.acceptWebSocket(sock, tags); sock.serializeAttachment(note); },
      refuse: (sock, code, why, last) => { sock.accept(); sock.send(last); sock.close(code, why); },
      note: (sock) => { try { return sock.deserializeAttachment(); } catch (e) { return null; } },
      send: (sock, text) => { try { sock.send(text); } catch (e) { /* gone */ } },
      close: (sock, code, why) => { try { sock.close(code, why); } catch (e) { /* gone */ } },
      wake: (ms) => ctx.storage.setAlarm(Date.now() + ms),
      now: () => Date.now(),
    };
  }

  async fetch(request) {
    const ask = asked(new URL(request.url));
    if (!ask) return new Response('not a room\n', { status: 400 });
    const pair = new WebSocketPair();
    await enter(this.at, pair[1], ask);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(sock, text) {
    await said(this.at, sock, text);
  }

  async webSocketClose(sock, code, why) {
    await left(this.at, sock);
    // the closing is answered (codes that cannot be sent are answered 1000)
    try { sock.close(code >= 3000 || code === 1000 || code === 1001 ? code : 1000, why); } catch (e) { /* closed */ }
  }

  async webSocketError(sock) {
    await left(this.at, sock);
  }

  async alarm() {
    await tick(this.at);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const ask = asked(url);
    if (!ask) {
      const home = url.pathname === '/';
      return new Response(home
        ? 'A relay for the party games at kvotab.se. It passes messages between a game and its players, and keeps none.\n'
        : 'not found\n', { status: home ? 200 : 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
      return new Response('a WebSocket is expected here\n', { status: 426 });
    }
    if (!allowed(request.headers.get('Origin'), env.ORIGINS)) {
      return new Response('not from this page\n', { status: 403 });
    }
    return env.ROOMS.get(env.ROOMS.idFromName(ask.code)).fetch(request);
  },
};
