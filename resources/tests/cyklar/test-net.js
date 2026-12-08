#!/usr/bin/env node
/* Ute och cyklar's codes and handshakes, in Node:

     node resources/tests/cyklar/test-net.js

   The QR codes (cyklar-qr.js) are drawn as pixels and read back by jsQR
   (vendors/js/jsQR-1.4.0.js), at every version and level, with every mask.
   The handshakes (cyklar-net.js): descriptions as Chrome, Firefox and
   Safari write them are read, packed into the short text a code carries,
   unpacked, and written out again as a description that reads back the
   same; broken texts are refused. A link (with a stand-in channel) keeps
   what comes before anyone listens. Exit status 0 when every check passes.

   The browser suite (test-ui.py) reads the same codes with Chrome's
   BarcodeDetector, which reads all 160 of them; jsQR reads all but one,
   version 23 at level L (a size the game never makes), noted below. */
'use strict';

const path = require('path');
const QR = require(path.join(__dirname, '../../js/cyklar-qr.js'));
const N = require(path.join(__dirname, '../../js/cyklar-net.js'));
const jsQR = require(path.join(__dirname, '../../../vendors/js/jsQR-1.4.0.js'));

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

console.log(`\n${checks - failures.length}/${checks} checks passed`);
if (failures.length) {
  console.log('failed:\n  ' + failures.join('\n  '));
  process.exit(1);
}
