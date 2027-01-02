#!/usr/bin/env node
/* Ute och cyklar's codes and handshakes, in Node:

     node cyklar/tests/test-net.js

   The QR codes (cyklar-qr.js) are drawn as pixels and read back by jsQR
   (vendors/js/jsQR-1.4.0.js), at every version and level, with every mask.
   The handshakes (cyklar-net.js): descriptions as Chrome, Firefox and
   Safari write them are read, packed into the short text a code carries,
   unpacked, and written out again as a description that reads back the
   same; broken texts are refused. A link (with a stand-in channel) keeps
   what comes before anyone listens. A handshake is found in a pasted text
   or a link. The offers of a game, with stand-ins for the browser's
   connections: the one shown, those for the phones that let others in,
   which are kept and which closed, and which answers are taken. The two
   ends of a link within one page, and the order they deliver in. Exit
   status 0 when every check passes.

   The browser suite (test-ui.py) reads the same codes with Chrome's
   BarcodeDetector, which reads all 160 of them; jsQR reads all but one,
   version 23 at level L (a size the game never makes), noted below. */
'use strict';

const path = require('path');
const QR = require(path.join(__dirname, '../js/cyklar-qr.js'));
const N = require(path.join(__dirname, '../js/cyklar-net.js'));
const jsQR = require(path.join(__dirname, '../../vendors/js/jsQR-1.4.0.js'));

let checks = 0;
const failures = [];
function check(label, got, want = true) {
  checks++;
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a !== b) {
    failures.push(label);
    console.log(`FAIL  ${label}: ${a} (expected ${b})`);
  } else if (process.env.VERBOSE) console.log(`ok    ${label}`);
}

/* ── QR codes ────────────────────────────────────────────────────────── */

function pixels(qr, scale, border = 4) {
  const n = (qr.size + 2 * border) * scale;
  const px = new Uint8ClampedArray(n * n * 4).fill(255);
  for (let y = 0; y < qr.size; y++) {
    for (let x = 0; x < qr.size; x++) {
      if (!qr.modules[y][x]) continue;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const i = (((y + border) * scale + dy) * n + (x + border) * scale + dx) * 4;
          px[i] = px[i + 1] = px[i + 2] = 0;
        }
      }
    }
  }
  return { px, n };
}

function read(qr, scale = 3) {
  const { px, n } = pixels(qr, scale);
  const r = jsQR(px, n, n);
  return r ? r.data : null;
}

{
  let seed = 7;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
  const alpha = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_';
  const bytes = (s) => Buffer.byteLength(s, 'utf8');
  const wrongVersion = [];
  const unread = [];
  for (const level of ['L', 'M', 'Q', 'H']) {
    const row = QR.LEVELS[level][1];
    const cap = (v) => Math.floor((QR.dataCodewords(v, row) * 8 - 4 - (v <= 9 ? 8 : 16)) / 8);
    for (let v = 1; v <= 40; v++) {
      // a text just too long for the version before: it needs this one
      const len = v === 1 ? 5 : cap(v - 1) + 1;
      let s = 'åÖ';
      while (bytes(s) < len) s += alpha[Math.floor(rnd() * 64)];
      const qr = QR.encode(s, { level });
      if (qr.version !== v || qr.size !== 17 + 4 * v) wrongVersion.push(`${level}${v}:${qr.version}`);
      if (read(qr) !== s) unread.push(`${level}${v}`);
      // the most a version holds still fits it
      let full = 'å';
      while (bytes(full) < cap(v)) full += 'x';
      if (QR.encode(full, { level }).version !== v) wrongVersion.push(`${level}${v} full`);
    }
  }
  check('every version 1 to 40 at every level: the smallest that holds the text', wrongVersion, []);
  check('... read back by jsQR (all but its one blind spot, 23-L)', unread, ['L23']);
  const masks = [];
  for (let k = 0; k < 8; k++) {
    const s = 'https://kvotab.se/cyklar.html#j=' + 'wQAu7O9-AAEEZ2VhZBhobkFr'.repeat(4);
    const qr = QR.encode(s, { level: 'M', mask: k });
    masks.push(qr.mask === k && read(qr) === s);
  }
  check('... every mask, read back', masks, [true, true, true, true, true, true, true, true]);
  let tooLong = null;
  try { QR.encode('x'.repeat(3000), { level: 'L' }); } catch (e) { tooLong = 'refused'; }
  check('a text too long for any code is refused', tooLong, 'refused');
  const qr = QR.encode('hi & <you>', { level: 'M' });
  const svg = QR.svg(qr, { border: 3, label: 'A "code" & <more>' });
  check('the SVG: its viewBox the size and the border, its label escaped',
    [svg.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${qr.size + 6} ${qr.size + 6}"`), svg.includes('aria-label="A &quot;code&quot; &amp; &lt;more&gt;"')], [true, true]);
  // the codes the game shows: the join address at M, a phone's answer at L
  const join = 'https://kvotab.se/cyklar.html#j=' + 'A'.repeat(150);
  check('the join address of a big screen with four addresses: version 10 at most', QR.encode(join, { level: 'M' }).version <= 10, true);
  check('a phone\'s answer: version 7 at most', QR.encode('A'.repeat(150), { level: 'L' }).version <= 7, true);
}

/* ── Handshakes ──────────────────────────────────────────────────────── */

const FP256 = '39:C5:5C:42:29:65:F2:FE:4C:24:6F:80:DA:15:6E:0D:EB:12:C1:4C:C1:5D:ED:23:33:83:D9:33:3B:34:11:38';

// An offer as Chrome writes it: a .local name, an address on the network,
// a TCP candidate, an IPv6 address and a link-local one.
const chromeOffer = [
  'v=0', 'o=- 5006751080643271115 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'a=extmap-allow-mixed', 'a=msid-semantic: WMS',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
  'a=candidate:548926633 1 udp 2113937151 3071a50d-3b5b-486d-ace6-242a1c89637d.local 63590 typ host generation 0 network-cost 999',
  'a=candidate:2251075597 1 udp 2122260223 172.18.34.133 62705 typ host generation 0 network-id 1 network-cost 10',
  'a=candidate:244566534 1 tcp 1518280447 172.18.34.133 9 typ host tcptype active generation 0 network-id 1 network-cost 10',
  'a=candidate:1 1 udp 2122129151 2001:db8::1:2 50000 typ host',
  'a=candidate:2 1 udp 2122129151 fe80::1 50001 typ host',
  'a=ice-ufrag:LiP7', 'a=ice-pwd:Ne/4f+tWE/4Fh2zdsdllknMO', 'a=ice-options:trickle',
  `a=fingerprint:sha-256 ${FP256}`, 'a=setup:actpass', 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144', '',
].join('\r\n');

// An answer as Firefox writes it: longer ICE name and password, sha-256,
// active, its own .local name with braces-free UUID.
const firefoxAnswer = [
  'v=0', 'o=mozilla...THIS_IS_SDPARTA-99.0 4512962766393548476 0 IN IP4 0.0.0.0', 's=-', 't=0 0',
  `a=fingerprint:sha-256 ${FP256.split(':').reverse().join(':')}`, 'a=group:BUNDLE 0', 'a=ice-options:trickle', 'a=msid-semantic:WMS *',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
  'a=candidate:0 1 UDP 2122252543 9d9e1e2c-aa0b-4b5f-9a52-1f1d0a4e2b3c.local 51124 typ host',
  'a=candidate:1 1 TCP 2105524479 9d9e1e2c-aa0b-4b5f-9a52-1f1d0a4e2b3c.local 9 typ host tcptype active',
  'a=sendrecv', 'a=end-of-candidates', 'a=ice-pwd:3b8c2b1f0e6d4a7c9f2e5d8a1b4c7e0f', 'a=ice-ufrag:0f6c1a2b',
  'a=mid:0', 'a=setup:active', 'a=sctp-port:5000', 'a=max-message-size:1073741823', '',
].join('\r\n');

// An answer as Safari writes it (sha-256, a .local name and an IPv4 one,
// an IPv6 one with a zone).
const safariAnswer = [
  'v=0', 'o=- 2930134540290421395 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', 'a=msid-semantic: WMS',
  'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
  'a=candidate:3480563214 1 udp 2113937151 1D5F3B8E-6A2C-4C1B-9E3D-7F2A1B0C9D8E.local 61771 typ host generation 0 network-cost 999',
  'a=candidate:1 1 udp 2113939711 192.168.1.23 61772 typ host generation 0',
  'a=candidate:2 1 udp 2113939711 2a00:1:2:3::17%en0 61773 typ host generation 0',
  'a=ice-ufrag:qz3V', 'a=ice-pwd:mM9n4H5w3x2y1zAaBbCcDdEe',
  `a=fingerprint:sha-256 ${FP256}`, 'a=setup:active', 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144', '',
].join('\r\n');

const tag = [0x10, 0x20, 0x30, 0x40, 0x01, 0x02];

{
  const info = N.parse(chromeOffer);
  check("Chrome's offer: the parts needed", [info.ufrag, info.pwd, info.alg, info.fp.length, info.setup, info.mid], ['LiP7', 'Ne/4f+tWE/4Fh2zdsdllknMO', 0, 32, 'actpass', '0']);
  check('... the addresses: UDP only, no link-local, IPv4 first, then .local, then IPv6', info.cands.map((c) => [c.kind, c.addr, c.port]), [
    [4, '172.18.34.133', 62705], ['m', '3071a50d-3b5b-486d-ace6-242a1c89637d.local', 63590], [6, '2001:db8::1:2', 50000]]);
  const packed = N.pack(info, 'o', tag);
  check('... packed into 158 characters of base64url (three addresses)', [packed.length, /^[A-Za-z0-9_-]+$/.test(packed)], [158, true]);
  check('... its join address a code of version 10 at most', QR.encode('https://kvotab.se/cyklar.html#j=' + packed, { level: 'M' }).version <= 10, true);
  const back = N.unpack(packed);
  check('... unpacked: the same', [back.kind, back.tag, back.ufrag, back.pwd, Array.from(back.fp).join(), back.setup, back.mid, back.cands],
    ['o', tag, info.ufrag, info.pwd, Array.from(info.fp).join(), info.setup, info.mid, info.cands.map((c) => ({ kind: c.kind, addr: c.addr, port: c.port }))]);
  const again = N.parse(N.sdp(back, 'offer'));
  check('... written out as a description and read again: the same', [again.ufrag, again.pwd, Array.from(again.fp).join(), again.setup, again.cands.map((c) => c.addr)],
    [info.ufrag, info.pwd, Array.from(info.fp).join(), 'actpass', info.cands.map((c) => c.addr)]);
  const text = N.sdp(back, 'offer');
  check('... a description a browser takes: the lines it needs', ['v=0', 'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'a=sctp-port:5000', 'a=mid:0', 'a=setup:actpass', 'a=group:BUNDLE 0']
    .every((l) => text.split('\r\n').includes(l)), true);
}

{
  const info = N.parse(firefoxAnswer);
  check("Firefox's answer: its longer ICE name and password, active", [info.ufrag, info.pwd, info.setup, info.cands.length, info.cands[0].kind], ['0f6c1a2b', '3b8c2b1f0e6d4a7c9f2e5d8a1b4c7e0f', 'active', 1, 'm']);
  const back = N.unpack(N.pack(info, 'a', tag));
  check('... round trip', [back.kind, back.ufrag, back.pwd, back.setup, back.cands[0].addr], ['a', info.ufrag, info.pwd, 'active', '9d9e1e2c-aa0b-4b5f-9a52-1f1d0a4e2b3c.local']);
  check('... as a description: setup active', N.sdp(back, 'answer').includes('a=setup:active\r\n'), true);
}

{
  const info = N.parse(safariAnswer);
  check("Safari's answer: the IPv4 address first, its upper-case .local name, IPv6 without its zone",
    info.cands.map((c) => [c.kind, c.addr]), [[4, '192.168.1.23'], ['m', '1D5F3B8E-6A2C-4C1B-9E3D-7F2A1B0C9D8E.local'], [6, '2a00:1:2:3::17%en0']]);
  const back = N.unpack(N.pack(info, 'a', tag));
  check('... round trip: a .local name comes back in lower case, IPv6 without the zone', back.cands.map((c) => c.addr),
    ['192.168.1.23', '1d5f3b8e-6a2c-4c1b-9e3d-7f2a1b0c9d8e.local', '2a00:1:2:3::17']);
}

{
  const many = chromeOffer.replace('a=ice-ufrag', [1, 2, 3, 4, 5].map((k) => `a=candidate:9${k} 1 udp 1 10.0.0.${k} 4000${k} typ host`).join('\r\n') + '\r\na=ice-ufrag');
  check('at most four addresses', N.parse(many).cands.length, 4);
  const named = chromeOffer.replace('3071a50d-3b5b-486d-ace6-242a1c89637d.local', 'my-laptop.local');
  const info = N.parse(named);
  check('a .local name that is no UUID is kept as text', N.unpack(N.pack(info, 'o', tag)).cands.find((c) => c.addr.endsWith('.local')).addr, 'my-laptop.local');
  for (const [alg, len] of [['sha-384', 48], ['sha-512', 64], ['sha-1', 20]]) {
    const fp = Array.from({ length: len }, (_, k) => ((k * 37) & 255).toString(16).padStart(2, '0').toUpperCase()).join(':');
    const t = chromeOffer.replace(`sha-256 ${FP256}`, `${alg} ${fp}`);
    const b = N.unpack(N.pack(N.parse(t), 'o', tag));
    check(`a ${alg} fingerprint`, N.sdp(b, 'offer').includes(`a=fingerprint:${alg} ${fp}\r\n`), true);
  }
  let refused = 0;
  for (const bad of [chromeOffer.replace(/a=fingerprint[^\r]*\r\n/, ''), chromeOffer.replace('sha-256', 'md5'), chromeOffer.replace(FP256, FP256.slice(3))]) {
    try { N.parse(bad); } catch (e) { refused++; }
  }
  check('a description with no fingerprint, an unknown one, or one cut short: refused', refused, 3);
}

{
  const packed = N.pack(N.parse(chromeOffer), 'o', tag);
  const bad = ['', 'abc', 'wA', packed.slice(0, -3), packed + 'AA', packed.replace(/^../, 'AA'), 'wQ!!', packed.slice(0, 20)];
  const taken = bad.filter((s) => { try { N.unpack(s); return true; } catch (e) { return false; } });
  check('broken texts: none unpacked', taken, []);
}

{
  const cases = ['2001:db8::1:2', '::1', '1::', 'fd00:1:2:3:4:5:6:7', '::ffff:192.168.1.2', '2001:db8:0:0:1:0:0:1'];
  check('IPv6 to bytes and back', cases.map((a) => N.ipv6Text(N.ipv6Bytes(a))), ['2001:db8::1:2', '::1', '1::', 'fd00:1:2:3:4:5:6:7', '::ffff:c0a8:102', '2001:db8::1:0:0:1']);
  check('... not IPv6: refused', ['1:2:3', '1::2::3', 'g::1', '1:2:3:4:5:6:7:8:9'].map((a) => N.ipv6Bytes(a)), [null, null, null, null]);
  let ok = true;
  for (let n = 0; n < 200; n++) {
    const b = Array.from({ length: n }, (_, k) => (k * 151 + n) & 255);
    if (Array.from(N.b64decode(N.b64encode(b))).join() !== b.join()) ok = false;
  }
  check('base64url: any length of bytes and back', ok, true);
}

/* ── A link ──────────────────────────────────────────────────────────── */

{
  const sent = [];
  const pc = { addEventListener() {}, close() {} };
  const dc = { readyState: 'open', send: (s) => sent.push(s), close() {} };
  const link = new N.Link(pc, dc, 1);
  dc.onmessage({ data: '{"t":"hi","n":1}' });
  dc.onmessage({ data: 'not json' });
  dc.onmessage({ data: '{"t":"~p","n":5}' });
  dc.onmessage({ data: '{"t":"me","n":2}' });
  check('a ping is answered at once, not passed on', sent, ['{"t":"~q","n":5}']);
  const got = [];
  link.onmessage = (m) => got.push(m.t);
  check('what came before anyone listened is kept for them, in order', got, ['hi', 'me']);
  dc.onmessage({ data: '{"t":"vote"}' });
  check('... and what comes after goes straight on', got, ['hi', 'me', 'vote']);
  let why = null;
  link.onclose = (w) => { why = w; };
  link.close('left');
  check('closed: once, saying why; nothing sent after', [why, link.send({ t: 'x' }), (link.close('again'), why)], ['left', false, 'left']);
}

/* ── A code shown on a phone, and a handshake carried as text ────────── */

{
  const info = N.parse(chromeOffer);
  const plain = N.pack(info, 'o', tag);
  const door = N.pack(info, 'o', tag, true);
  const a = N.unpack(plain);
  const b = N.unpack(door);
  check('an offer shown on a player\'s phone says so, and is otherwise the same offer', [a.door, b.door, door.length, door !== plain,
    [b.kind, b.tag, b.ufrag, b.pwd, Array.from(b.fp).join(), b.setup, b.mid, b.cands]], [false, true, plain.length, true,
    [a.kind, a.tag, a.ufrag, a.pwd, Array.from(a.fp).join(), a.setup, a.mid, a.cands]]);
  const answer = N.pack(N.parse(safariAnswer), 'a', tag);
  check('a handshake carried as text: the text itself', [N.carried(answer).packed, N.carried(answer).info.kind], [answer, 'a']);
  check('... with spaces and line breaks in it, as a pasted text may have', N.carried('  ' + answer.slice(0, 40) + ' \n' + answer.slice(40) + '\n').packed, answer);
  check('... or the end of a link', [N.carried('https://kvotab.se/cyklar.html#a=' + answer).packed, N.carried('see http://127.0.0.1:8872/cyklar.html#j=' + plain + ' there').info.kind], [answer, 'o']);
  check('... nothing else', ['', null, undefined, 'hello', 'https://kvotab.se/cyklar.html', 'https://kvotab.se/cyklar.html#a=', answer.slice(0, -4), 'x'.repeat(5000), 42].map((x) => N.carried(x)),
    [null, null, null, null, null, null, null, null, null]);
}

/* ── The offers of a game (with stand-ins for the browser's connections) ── */

// A stand-in for RTCPeerConnection: an offer as Chrome writes it, at once.
let peers = 0;
let closedPeers = 0;
class FakePeer {
  constructor() { this.n = ++peers; this.iceGatheringState = 'complete'; this.localDescription = null; this.remote = null; this.closed = false; }
  createDataChannel() { return { readyState: this.open ? 'open' : 'connecting', addEventListener() {}, close() {}, send() {} }; }
  async createOffer() { return { type: 'offer', sdp: chromeOffer.replace('LiP7', 'u' + String(this.n).padStart(3, '0')) }; }
  async setLocalDescription(d) { this.localDescription = d; }
  async setRemoteDescription(d) { if (FakePeer.refuse) throw new Error('no'); this.remote = d; }
  addEventListener() {}
  close() { if (!this.closed) { this.closed = true; closedPeers++; } }
}

async function later() {
  check('a browser without WebRTC is known by it', N.canPair(), false);
  global.RTCPeerConnection = FakePeer;
  check('... and one with it', N.canPair(), true);
  const host = new N.Host({ keep: 3, life: 1000 });
  const shown = [];
  host.onOffer = (e) => shown.push(e.num);
  const first = await host.fresh();
  check('a fresh offer: the one shown, named by the room and its number', [host.current === first, shown, N.unpack(first.packed).tag, N.unpack(first.packed).door],
    [true, [first.num], host.room.concat([0, first.num]), false]);
  const [a, b] = await Promise.all([host.fresh(), host.fresh()]);
  check('asked for twice at once: one offer made', [a === b, host.offers.size], [true, 2]);
  const door = await host.spare();
  check('an offer for a phone that lets others in: one more, marked, and not the one shown', [N.unpack(door.packed).door, host.current === a, shown.length, host.offers.size], [true, true, 2, 3]);
  const doors = [door, await host.spare(), await host.spare(), await host.spare(), await host.spare()];
  for (let k = 0; k < 4; k++) await host.fresh();
  check('of the offers shown the three newest are kept; those for the phones all are', [[...host.offers.values()].filter((e) => !e.door).length, doors.every((e) => host.offers.get(e.num) === e), first.pc.closed, host.current.pc.closed],
    [3, true, true, false]);
  host.drop(doors[4]);
  host.drop(host.current);
  check('one put away is closed; the one shown can not be put away', [host.offers.has(doors[4].num), doors[4].pc.closed, host.offers.has(host.current.num), host.current.pc.closed], [false, true, true, false]);

  // answers
  const answerTo = (e, from) => N.pack(N.parse(from || safariAnswer), 'a', N.unpack(e.packed).tag);
  const peer = (e) => { e.dc.readyState = 'open'; };
  const linked = [];
  const spent = [];
  host.onLink = (l) => linked.push(l.id);
  host.onUsed = (e) => spent.push(e.num);
  peer(doors[0]);
  const r1 = await host.accept(answerTo(doors[0]));
  check('an answer to a phone\'s offer: a link, and the offer shown stays the one shown', [r1.ok, linked, doors[0].pc.remote.type, host.offers.has(doors[0].num), shown.length], [true, [doors[0].num], 'answer', false, 6]);
  check('... and the offer is told to be spent, so that the phone can show another', spent, [doors[0].num]);
  const cur = host.current;
  peer(cur);
  const r2 = await host.accept(answerTo(cur));
  await new Promise((r) => setTimeout(r, 5));   // the fresh offer is made beside the answer's link
  check('an answer to the offer shown: a link, and a fresh offer shown', [r2.ok, host.current !== cur, shown.length], [true, true, 7]);
  const other = N.pack(N.parse(safariAnswer), 'a', [9, 9, 9, 9, 0, 1]);
  const late = N.pack(N.parse(safariAnswer), 'a', host.room.concat([0x7f, 0x01]));
  check('answers that are refused: unreadable, an offer, another game\'s, one too old',
    [(await host.accept('nonsense')).why, (await host.accept(doors[1].packed)).why, (await host.accept(other)).why, (await host.accept(late)).why],
    ['unreadable', 'not an answer', 'another room', 'too old']);
  // two phones answered the same offer: the first is taken
  const slow = doors[1];
  const p1 = host.accept(answerTo(slow));
  const p2 = host.accept(answerTo(slow, firefoxAnswer));
  const p3 = host.accept(answerTo(slow));
  peer(slow);
  slow.dc.addEventListener = (ev, fn) => fn();
  check('... a second answer to an offer that has one, and the first one read again', [(await p2).why, (await p3).why], ['taken', 'again']);
  check('... an offer is told to be spent once, and not for an answer that is refused', [spent.length, spent.filter((n) => n === slow.num).length], [3, 1]);
  slow.pc.close();
  FakePeer.refuse = true;
  check('... an answer the browser will not take', (await host.accept(answerTo(doors[2]))).why, 'refused');
  FakePeer.refuse = false;
  // The browser connects on threads of its own: the channel can open, and
  // the phone's first message come, before setRemoteDescription resolves.
  const quick = await host.spare();
  quick.pc.setRemoteDescription = async function (d) {
    this.remote = d;
    quick.dc.readyState = 'open';
    if (quick.dc.onmessage) quick.dc.onmessage({ data: JSON.stringify({ t: 'hi', pid: 'p1' }) });
  };
  const rq = await host.accept(answerTo(quick));
  const heard = [];
  if (rq.ok) rq.link.onmessage = (m) => heard.push(m.t);
  check('a phone\'s first message that comes before the browser has taken the answer is kept for whoever listens', [rq.ok, heard], [true, ['hi']]);
  // offers grow old
  const before = host.offers.size;
  for (const e of host.offers.values()) e.made -= 2000;
  await host.fresh();
  check('offers past their time are closed, those for the phones too', [before > 1, host.offers.size, host.offers.has(host.current.num)], [true, 1, true]);
  host.close();
  check('the game closed: every offer closed', [host.offers.size, peers > 10], [0, true]);

  /* ── Two ends of a link in one page ──────────────────────────────── */

  const [near, far] = N.pair();
  const got = [];
  const view = { t: 'v', list: [1, 2] };
  check('two ends in one page: sent', [near.send(view), near.send({ t: 'second' }), got.length], [true, true, 0]);
  view.list.push(3);
  await new Promise((r) => setTimeout(r, 5));
  far.onmessage = (m) => got.push(m);
  check('... what came before anyone listened is kept, in order, as a copy made when it was sent', got, [{ t: 'v', list: [1, 2] }, { t: 'second' }]);
  const back = [];
  near.onmessage = (m) => back.push(m.t);
  far.send({ t: 'reply' });
  check('... not delivered within the call that sends it', back, []);
  await new Promise((r) => setTimeout(r, 5));
  check('... but soon after', back, ['reply']);
  // A browser holds back a timer set deep in nested timers (by 4 ms or
  // more) and not one set from an event: here the first message's timer
  // waits longer than the next one's, as a browser can make it.
  const [giver, getter] = N.pair();
  const arrived = [];
  getter.onmessage = (m) => { arrived.push(m.t); Promise.resolve().then(() => arrived.push('after ' + m.t)); };
  const timer = global.setTimeout;
  let holdFirst = true;
  global.setTimeout = (fn, ms) => { const wait = holdFirst ? 8 : ms; holdFirst = false; return timer(fn, wait); };
  giver.send({ t: 'card' });
  giver.send({ t: 'drawing' });
  global.setTimeout = timer;
  await new Promise((r) => setTimeout(r, 20));
  check('... in the order sent, each in a task of its own, though the first one\'s timer is held back longer than the next one\'s', arrived, ['card', 'after card', 'drawing', 'after drawing']);
  const ring = {};
  ring.self = ring;
  check('... what can not be written as JSON is not sent', near.send(ring), false);
  const whys = [];
  near.onclose = (w) => whys.push('near ' + w);
  far.onclose = (w) => whys.push('far ' + w);
  far.send({ t: 'last' });
  near.close('left');
  near.close('again');
  await new Promise((r) => setTimeout(r, 5));
  check('one end closed: both closed, once each; nothing sent or delivered after', [whys, near.send({ t: 'x' }), far.send({ t: 'x' }), back, near.open, far.closed], [['near left', 'far left'], false, false, ['reply'], false, true]);

  await giveUp();
}

/* ── A connection to the relay that does not come about ───────────────── */

// A stand-in for WebSocket that never opens unless it is told to, as one
// whose question was lost on the way.
class DeafSocket {
  constructor(address) { this.address = address; this.readyState = 0; this.closes = 0; this.said = []; }
  open() { this.readyState = 1; this.onopen({}); }
  tell(s) { this.onmessage({ data: s }); }
  send(s) { this.said.push(s); }
  close() { this.closes++; this.readyState = 3; }
}

async function giveUp() {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn) => { for (let n = 0; n < 400 && !fn(); n++) await wait(5); return !!fn(); };
  const dialled = (opts) => {
    const out = { sockets: [], states: [], at: [] };
    opts.socket = (address) => { const s = new DeafSocket(address); out.sockets.push(s); out.at.push(Date.now()); return s; };
    opts.onState = (s) => out.states.push(s);
    opts.url = 'wss://relay.test';
    return out;
  };

  {
    const o = { openMs: 60 };
    const d = dialled(o);
    const links = [];
    const guest = new N.RelayGuest('BCDF', Object.assign(o, { onLink: (l) => links.push(l) }));
    guest.open();
    await wait(20);
    check('a phone whose connection does not come about waits for it a while', [d.sockets.length, guest.state], [1, 'connecting']);
    check('... then gives it up, says so, and tries another', [await until(() => d.sockets.length === 2), d.sockets[0].closes, d.states], [true, 1, ['connecting', 'lost']]);
    d.sockets[0].readyState = 1;
    if (d.sockets[0].onopen) d.sockets[0].open();
    check('... the first one, should it open after all, is no connection of its any more', [guest.ws === d.sockets[1], d.sockets[0].said], [true, []]);
    d.sockets[1].open();
    d.sockets[1].tell('~{"t":"in","host":true}');
    await wait(150);
    check('... and the one that comes about is kept, for as long as it likes', [d.sockets.length, links.length, guest.state, d.sockets[1].closes], [2, 1, 'open', 0]);
    guest.close();
  }
  {
    const o = { openMs: 20, giveUpMs: 60 };
    const d = dialled(o);
    let gone = '';
    const guest = new N.RelayGuest('BCDF', Object.assign(o, { onGone: (why) => { gone = why; } }));
    guest.open();
    check('one that gets no contact at all in the time it has gives up in the end, and says why', [await until(() => gone), gone, guest.state], [true, 'no contact', 'gone']);
    const n = d.sockets.length;
    await wait(80);
    check('... and tries no more', [d.sockets.length, d.sockets.every((s) => s.closes === 1)], [n, true]);
  }
  {
    // (longer each time, for a network that is slow and not dead)
    const o = { openMs: 40 };
    const d = dialled(o);
    const host = new N.RelayHost(o);
    host.open();
    await until(() => d.sockets.length === 2);
    host.tries = 4;
    const shut = [];
    d.sockets[1].close = function () { shut.push(Date.now() - d.at[1]); this.readyState = 3; };
    await until(() => d.sockets.length === 2 && shut.length === 1);
    check("a game's connection is given up in the same way, and each has longer than the one before", [d.sockets[0].closes, d.states, shut[0] >= 55], [1, ['connecting', 'lost'], true]);
    host.close();
    check('... and once the game is closed nothing is left to give up', [host.ws, host.done], [null, true]);
  }
  {
    const o = { openMs: 60000, nudgeMs: 40 };
    const d = dialled(o);
    const guest = new N.RelayGuest('BCDF', o);
    guest.open();
    guest.nudge();
    check('the page looked at again: a connection just asked for is left to come about', [d.sockets.length, d.sockets[0].closes], [1, 0]);
    await wait(60);
    guest.nudge();
    check('... one that has been on its way a while is not waited for: another is asked for soon', [d.sockets[0].closes, await until(() => d.sockets.length === 2)], [1, true]);
    guest.close();
  }
}

later().then(() => {
  console.log(`\n${checks - failures.length}/${checks} checks passed`);
  if (failures.length) console.log('failed:\n  ' + failures.join('\n  '));
  // The stand-in connections never open, and a game waits 15 s for each
  // before it gives one up: the checks are done, so not for those.
  process.stdout.write('', () => process.exit(failures.length ? 1 : 0));
}).catch((e) => {
  console.log('the checks stopped: ' + (e && e.stack || e));
  process.exit(1);
});
