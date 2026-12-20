#!/usr/bin/env node
/* The relay on this machine, for the tests:

     node cyklar/tests/relay-local.mjs [port] [origins]

   The rooms' rules are the relay's own (../relay/room.mjs); what Cloudflare
   gives them there (the connections, a room's memory, a clock to be woken
   by) is given them here by Node alone: an HTTP server whose upgrades are
   read as WebSockets by hand (RFC 6455: text frames, close, ping), and a
   Map for each room. Nothing is installed.

   By default it listens on 127.0.0.1:8787 and takes pages of this machine
   (http://127.0.0.1:* and http://localhost:*). A test can start one in its
   own process with start(port, origins), which gives {port, close(),
   rooms}, and make the rooms' clock its own with `clock`. */

import http from 'node:http';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { allowed, asked, enter, said, left, tick } from '../relay/room.mjs';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const LOCAL = 'http://127.0.0.1:*,http://localhost:*';

// a clock a test can turn: clock.now() is what the rooms go by
export const clock = { skew: 0, now() { return Date.now() + this.skew; } };

function frame(op, payload) {
  const n = payload.length;
  const head = n < 126 ? Buffer.from([0x80 | op, n])
    : n < 65536 ? Buffer.from([0x80 | op, 126, n >>> 8, n & 255])
      : Buffer.concat([Buffer.from([0x80 | op, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; })()]);
  return Buffer.concat([head, payload]);
}

// One connection: reads frames off the socket, and is what the rooms' rules
// know as a `sock`.
class Sock {
  constructor(socket) {
    this.socket = socket;
    this.open = true;
    this.tags = [];
    this.note = null;
    this.buf = Buffer.alloc(0);
    this.parts = [];
    this.ontext = null;
    this.onend = null;
    socket.on('data', (d) => { this.buf = Buffer.concat([this.buf, d]); this.read(); });
    socket.on('close', () => this.ended());
    socket.on('error', () => this.ended());
  }

  read() {
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      const fin = b[0] & 0x80;
      const op = b[0] & 0x0f;
      const masked = b[1] & 0x80;
      let n = b[1] & 0x7f;
      let at = 2;
      if (n === 126) { if (b.length < 4) return; n = b.readUInt16BE(2); at = 4; }
      else if (n === 127) { if (b.length < 10) return; n = Number(b.readBigUInt64BE(2)); at = 10; }
      if (!masked || n > 8 * 1024 * 1024) { this.close(1002, 'bad frame'); return; }
      if (b.length < at + 4 + n) return;
      const mask = b.subarray(at, at + 4);
      const data = Buffer.from(b.subarray(at + 4, at + 4 + n));
      for (let i = 0; i < n; i++) data[i] ^= mask[i & 3];
      this.buf = b.subarray(at + 4 + n);
      if (op === 8) {
        const code = n >= 2 ? data.readUInt16BE(0) : 1000;
        this.close(code >= 3000 || code === 1000 || code === 1001 ? code : 1000, '');
        return;
      }
      if (op === 9) { this.raw(frame(10, data)); continue; }
      if (op === 10) continue;
      if (op === 1 || op === 2) this.parts = [op];
      if (op === 0 || op === 1 || op === 2) {
        this.parts.push(data);
        if (fin) {
          const kind = this.parts[0];
          const whole = Buffer.concat(this.parts.slice(1));
          this.parts = [];
          if (kind === 1 && this.ontext) this.ontext(whole.toString('utf8'));
        }
      }
    }
  }

  raw(bytes) {
    if (!this.socket.destroyed) this.socket.write(bytes);
  }

  send(text) {
    if (this.open) this.raw(frame(1, Buffer.from(String(text), 'utf8')));
  }

  close(code, why) {
    if (!this.open) return;
    this.open = false;
    const reason = Buffer.from(String(why || ''), 'utf8');
    const body = Buffer.alloc(2 + reason.length);
    body.writeUInt16BE(code || 1000, 0);
    reason.copy(body, 2);
    this.raw(frame(8, body));
    this.socket.end();
    this.ended();
  }

  ended() {
    this.open = false;
    if (this.done) return;
    this.done = true;
    if (this.onend) this.onend();
  }
}

// What a room lives in, here: `at` of room.mjs.
function place(rooms, code) {
  let r = rooms.get(code);
  if (!r) {
    r = { code, kept: new Map(), socks: new Set(), timer: null, queue: Promise.resolve() };
    rooms.set(code, r);
  }
  const at = {
    get: async (name) => structuredClone(r.kept.get(name)),
    put: async (name, value) => { r.kept.set(name, structuredClone(value)); },
    clear: async () => { r.kept.clear(); clearTimeout(r.timer); },
    sockets: (tag) => [...r.socks].filter((s) => s.open && s.tags.includes(tag)),
    accept: (sock, tags, note) => { sock.tags = tags; sock.note = note; r.socks.add(sock); },
    refuse: (sock, c, why, last) => { sock.send(last); sock.close(c, why); },
    note: (sock) => sock.note,
    send: (sock, text) => sock.send(text),
    close: (sock, c, why) => sock.close(c, why),
    wake: (ms) => {
      clearTimeout(r.timer);
      r.timer = setTimeout(() => at.run(() => tick(at)), ms);
      r.timer.unref();
      r.wakeAt = clock.now() + ms;
    },
    now: () => clock.now(),
    // one thing at a time in a room, as in a Durable Object
    run: (fn) => { r.queue = r.queue.then(fn).catch((e) => console.error('relay:', e)); return r.queue; },
    tick: () => at.run(() => tick(at)),
  };
  r.at = at;
  return at;
}

export function start(port = 8787, origins = LOCAL) {
  const rooms = new Map();
  const server = http.createServer((req, res) => {
    const home = req.url === '/';
    res.writeHead(home ? 200 : 404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(home ? 'The relay of the tests.\n' : 'not found\n');
  });
  const open = new Set();
  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://relay');
    const ask = asked(url);
    const key = req.headers['sec-websocket-key'];
    const no = (status, text) => { socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };
    if (!ask) return no(404, 'Not Found');
    if (!key || String(req.headers.upgrade || '').toLowerCase() !== 'websocket') return no(426, 'Upgrade Required');
    if (!allowed(req.headers.origin, origins)) return no(403, 'Forbidden');
    const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.setNoDelay(true);
    open.add(socket);
    socket.on('close', () => open.delete(socket));
    const at = place(rooms, ask.code);
    const sock = new Sock(socket);
    sock.ontext = (text) => at.run(() => said(at, sock, text));
    sock.onend = () => at.run(() => left(at, sock));
    at.run(() => enter(at, sock, ask));
    return undefined;
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({
      port: server.address().port,
      rooms,
      close: () => new Promise((done) => {
        for (const s of open) s.destroy();
        for (const r of rooms.values()) clearTimeout(r.timer);
        server.close(() => done());
      }),
    }));
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const port = Number(process.argv[2]) || 8787;
  start(port, process.argv[3] || LOCAL).then((r) => console.log(`relay on ws://127.0.0.1:${r.port}`));
}
