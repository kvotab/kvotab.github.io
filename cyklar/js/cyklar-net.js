/* ==========================================================================
   UTE OCH CYKLAR - THE CONNECTION (cyklar-net.js)

   The device that runs the game (the big screen, or a phone when there
   is none) and the phones talk to each other directly, over the Wi-Fi,
   by WebRTC data channels; no server is involved. To open one, the two
   sides swap a handshake: each side's encryption fingerprint, a short
   password and its address on the network. The game's half travels in
   the link of a QR code (after the #, which the browser never sends to
   the web server): the code on the big screen, or one on the phone of a
   player who is in. The phone's half comes back as a QR code on the
   phone's screen, read by a camera (the big screen's, or the phone's of
   a player who is in, which passes it on), or as a text or a link
   carried to the big screen's computer some other way.

   Packing: a handshake is cut down to what the other side needs and packed
   in ~90 bytes, written in base64url; the other side writes it out again
   as a full session description. No STUN or TURN server: only addresses on
   the local network are offered, so nothing leaves the network.

     CY_NET.parse(sdp) / pack(info, kind, tag, door) / unpack(text) / sdp(info, type)
     CY_NET.carried(text)      the handshake in a pasted text or a link
     new CY_NET.Host(opts)     the game: offers, answers, links
     new CY_NET.Guest(packed)  a phone: answers an offer, one link
     CY_NET.pair()             two ends of a link within one page

   A link carries JSON messages; each side pings the other every two
   seconds and gives the link up when nothing has come for seven.

   The other way, through a relay: the game and the phones each connect to
   a small server (cyklar/relay), which passes what one says to the other
   and keeps none of it. The game opens a room there under a code of four
   letters, and a phone comes in by the code: nothing is swapped between
   the two, and a phone that loses its connection (its screen locked, the
   browser put away) finds its way back by itself, since the relay is where
   it always was. What the game and a phone are given is a link as above.

     CY_NET.relayAddress()               the relay's address; '' when there is none
     new CY_NET.RelayHost(opts)          the game: a room, and a link for each phone in it
     new CY_NET.RelayGuest(code, opts)   a phone: a link to the game, made anew when lost
     CY_NET.roomTyped(text)              a room's code as someone typed it
   ========================================================================== */

const CY_NET = (() => {
  'use strict';

  const MAGIC = 0xc1;
  const ALGS = ['sha-256', 'sha-384', 'sha-512', 'sha-1'];
  const ALG_LEN = [32, 48, 64, 20];
  const SETUPS = ['actpass', 'active', 'passive'];
  const DOOR = 0x40;
  const PING_MS = 2000;
  const DEAD_MS = 7000;

  /* ── base64url ───────────────────────────────────────────────────────── */

  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const B64_INDEX = (() => {
    const m = new Map();
    for (let i = 0; i < B64.length; i++) m.set(B64[i], i);
    return m;
  })();

  function b64encode(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 3) {
      const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
      s += B64[(n >>> 18) & 63] + B64[(n >>> 12) & 63];
      if (i + 1 < bytes.length) s += B64[(n >>> 6) & 63];
      if (i + 2 < bytes.length) s += B64[n & 63];
    }
    return s;
  }

  function b64decode(s) {
    const out = [];
    let acc = 0;
    let bits = 0;
    for (const ch of s) {
      const v = B64_INDEX.get(ch);
      if (v === undefined) throw new Error('not base64url');
      acc = (acc << 6) | v;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out.push((acc >>> bits) & 255);
      }
    }
    return Uint8Array.from(out);
  }

  /* ── Reading a session description ───────────────────────────────────── */

  const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
  const UUID_LOCAL = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})\.local$/i;

  function ipv6Bytes(a) {
    let s = a.replace(/^\[|\]$/g, '').split('%')[0];
    let tail = [];
    const m4 = s.match(/:(\d+\.\d+\.\d+\.\d+)$/);
    if (m4) {
      tail = m4[1].split('.').map(Number);
      s = s.slice(0, -m4[1].length) + '0:0';
    }
    const halves = s.split('::');
    if (halves.length > 2) return null;
    const head = halves[0] ? halves[0].split(':') : [];
    const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
    const fill = 8 - head.length - rest.length;
    if (fill < 0 || (halves.length === 1 && fill !== 0)) return null;
    const groups = head.concat(new Array(halves.length === 2 ? fill : 0).fill('0'), rest);
    const out = [];
    for (const g of groups) {
      if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
      const v = parseInt(g, 16);
      out.push(v >>> 8, v & 255);
    }
    if (tail.length) out.splice(12, 4, ...tail);
    return out.length === 16 ? out : null;
  }

  function ipv6Text(b) {
    const g = [];
    for (let i = 0; i < 16; i += 2) g.push(((b[i] << 8) | b[i + 1]).toString(16));
    // the longest run of zero groups becomes ::
    let bs = -1;
    let bl = 0;
    for (let i = 0; i < 8;) {
      if (g[i] !== '0') { i++; continue; }
      let j = i;
      while (j < 8 && g[j] === '0') j++;
      if (j - i > bl && j - i > 1) { bs = i; bl = j - i; }
      i = j;
    }
    if (bs < 0) return g.join(':');
    return g.slice(0, bs).join(':') + '::' + g.slice(bs + bl).join(':');
  }

  // The parts of a description another side needs: ICE name and password,
  // the DTLS fingerprint and role, the data section's mid, and the
  // addresses (UDP, at most four: IPv4 first, then .local names, then IPv6).
  function parse(sdp) {
    const lines = String(sdp).split(/\r?\n/);
    const get = (p) => {
      const l = lines.find((x) => x.startsWith(p));
      return l ? l.slice(p.length).trim() : null;
    };
    const fpLine = get('a=fingerprint:');
    if (!fpLine) throw new Error('no fingerprint');
    const [algName, hex] = fpLine.split(/\s+/);
    const alg = ALGS.indexOf(algName.toLowerCase());
    if (alg < 0) throw new Error('fingerprint algorithm ' + algName);
    const fp = Uint8Array.from(hex.split(':').map((h) => parseInt(h, 16)));
    if (fp.length !== ALG_LEN[alg]) throw new Error('fingerprint length');
    const cands = [];
    for (const l of lines) {
      if (!l.startsWith('a=candidate:')) continue;
      const f = l.slice(12).trim().split(/\s+/);
      if (f.length < 8 || f[1] !== '1' || f[2].toLowerCase() !== 'udp') continue;
      const typ = f[f.indexOf('typ') + 1];
      if (typ !== 'host' && typ !== 'srflx' && typ !== 'prflx') continue;
      const addr = f[4];
      const port = parseInt(f[5], 10);
      if (!(port > 0 && port < 65536)) continue;
      if (IPV4.test(addr)) cands.push({ kind: 4, addr, port });
      else if (addr.includes(':')) {
        if (/^fe80:/i.test(addr)) continue; // link-local needs a zone: no use to another device
        if (ipv6Bytes(addr)) cands.push({ kind: 6, addr, port });
      } else if (/\.local$/i.test(addr)) cands.push({ kind: UUID_LOCAL.test(addr) ? 'm' : 't', addr, port });
    }
    const rank = { 4: 0, m: 1, t: 2, 6: 3 };
    cands.sort((a, b) => rank[a.kind] - rank[b.kind]);
    const seen = new Set();
    const keep = cands.filter((c) => {
      const k = c.addr + ' ' + c.port;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    }).slice(0, 4);
    return {
      ufrag: get('a=ice-ufrag:'),
      pwd: get('a=ice-pwd:'),
      alg,
      fp,
      setup: get('a=setup:') || 'actpass',
      mid: get('a=mid:') || '0',
      cands: keep,
    };
  }

  /* ── Packing ─────────────────────────────────────────────────────────── */

  function ascii(s) {
    const b = [];
    for (const ch of String(s)) {
      const c = ch.charCodeAt(0);
      if (c > 126 || c < 33) throw new Error('not printable ASCII');
      b.push(c);
    }
    if (b.length > 255) throw new Error('too long');
    return b;
  }

  // kind 'o' (offer) or 'a' (answer); tag: six bytes naming the offer;
  // door: an offer shown on the phone of a player who is in, which also
  // reads the answer (the phone that answers says so to its player).
  function pack(info, kind, tag, door) {
    const out = [MAGIC];
    const setup = Math.max(0, SETUPS.indexOf(info.setup));
    out.push((kind === 'a' ? 1 : 0) | (setup << 1) | (info.alg << 3) | (door ? DOOR : 0));
    const t = Array.from(tag || []);
    if (t.length !== 6) throw new Error('tag must be six bytes');
    out.push(...t);
    for (const s of [info.ufrag, info.pwd]) {
      const b = ascii(s);
      out.push(b.length, ...b);
    }
    out.push(...info.fp);
    const mid = ascii(info.mid);
    out.push(mid.length, ...mid);
    const cands = info.cands || [];
    out.push(cands.length);
    for (const c of cands) {
      if (c.kind === 4) out.push(1, ...c.addr.split('.').map(Number));
      else if (c.kind === 6) out.push(2, ...ipv6Bytes(c.addr));
      else if (c.kind === 'm') {
        const hex = c.addr.slice(0, 36).replace(/-/g, '');
        out.push(3);
        for (let i = 0; i < 32; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
      } else {
        const b = ascii(c.addr);
        out.push(4, b.length, ...b);
      }
      out.push(c.port >>> 8, c.port & 255);
    }
    return b64encode(out);
  }

  function unpack(text) {
    const b = b64decode(String(text).trim());
    let i = 0;
    const need = (n) => { if (i + n > b.length) throw new Error('cut short'); };
    const byte = () => { need(1); return b[i++]; };
    const bytes = (n) => { need(n); const r = b.slice(i, i + n); i += n; return r; };
    const str = () => { const n = byte(); return String.fromCharCode(...bytes(n)); };
    if (byte() !== MAGIC) throw new Error('not a handshake');
    const flags = byte();
    const kind = flags & 1 ? 'a' : 'o';
    const setup = SETUPS[(flags >>> 1) & 3];
    const alg = (flags >>> 3) & 7;
    if (!setup || alg >= ALGS.length) throw new Error('bad flags');
    const tag = Array.from(bytes(6));
    const ufrag = str();
    const pwd = str();
    const fp = bytes(ALG_LEN[alg]);
    const mid = str();
    const n = byte();
    const cands = [];
    for (let k = 0; k < n; k++) {
      const type = byte();
      let addr;
      if (type === 1) addr = Array.from(bytes(4)).join('.');
      else if (type === 2) addr = ipv6Text(bytes(16));
      else if (type === 3) {
        const h = Array.from(bytes(16), (x) => x.toString(16).padStart(2, '0')).join('');
        addr = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}.local`;
      } else if (type === 4) addr = str();
      else throw new Error('bad address');
      const port = (byte() << 8) | byte();
      cands.push({ kind: type === 1 ? 4 : type === 2 ? 6 : type === 3 ? 'm' : 't', addr, port });
    }
    if (i !== b.length) throw new Error('trailing bytes');
    if (!ufrag || !pwd) throw new Error('no ICE credentials');
    return { kind, tag, ufrag, pwd, alg, fp, setup, mid, cands, door: !!(flags & DOOR) };
  }

  // The handshake in a text someone pasted or in a link someone opened:
  // the packed text itself, or what follows #a= or #j= in an address.
  // Gives {packed, info}, or null for anything else.
  function carried(text) {
    const s = String(text == null ? '' : text).trim();
    const m = s.match(/#[aj]=([A-Za-z0-9_-]+)/);
    const packed = m ? m[1] : s.replace(/\s+/g, '');
    if (!packed || packed.length > 600) return null;
    try {
      return { packed, info: unpack(packed) };
    } catch (e) {
      return null;
    }
  }

  // A full description from the packed parts, for setRemoteDescription.
  function sdp(info, type) {
    const fp = Array.from(info.fp, (x) => x.toString(16).toUpperCase().padStart(2, '0')).join(':');
    const sess = String(Math.floor(Math.random() * 9e15) + 1e15);
    const L = [
      'v=0',
      `o=- ${sess} 2 IN IP4 127.0.0.1`,
      's=-',
      't=0 0',
      `a=group:BUNDLE ${info.mid}`,
      'a=msid-semantic: WMS',
      'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
      'c=IN IP4 0.0.0.0',
    ];
    info.cands.forEach((c, k) => {
      L.push(`a=candidate:${k + 1} 1 udp ${2122260223 - k * 256} ${c.addr} ${c.port} typ host generation 0`);
    });
    L.push(
      `a=ice-ufrag:${info.ufrag}`,
      `a=ice-pwd:${info.pwd}`,
      'a=ice-options:trickle',
      `a=fingerprint:${ALGS[info.alg]} ${fp}`,
      `a=setup:${type === 'offer' ? 'actpass' : info.setup === 'passive' ? 'passive' : 'active'}`,
      `a=mid:${info.mid}`,
      'a=sctp-port:5000',
      'a=max-message-size:262144',
    );
    return L.join('\r\n') + '\r\n';
  }

  /* ── Links ───────────────────────────────────────────────────────────── */

  function gathered(pc, ms) {
    return new Promise((resolve) => {
      if (pc.iceGatheringState === 'complete') return resolve();
      const done = () => {
        if (pc.iceGatheringState === 'complete') {
          pc.removeEventListener('icegatheringstatechange', done);
          resolve();
        }
      };
      pc.addEventListener('icegatheringstatechange', done);
      setTimeout(resolve, ms);
    });
  }

  function randomBytes(n) {
    const b = new Uint8Array(n);
    crypto.getRandomValues(b);
    return b;
  }

  // One open channel to the other side, with JSON messages and a heartbeat.
  class Link {
    constructor(pc, dc, id) {
      this.pc = pc;
      this.dc = dc;
      this.id = id;
      this.open = false;
      this.closed = false;
      this.handler = null;
      this.inbox = [];      // what came before anyone listened
      this.onclose = null;
      this.lastHeard = Date.now();
      this.sent = 0;
      this.received = 0;
      dc.onmessage = (e) => {
        this.lastHeard = Date.now();
        let m;
        try { m = JSON.parse(e.data); } catch (err) { return; }
        if (!m || typeof m !== 'object') return;
        if (m.t === '~p') { this.send({ t: '~q', n: m.n }); return; }
        if (m.t === '~q') return;
        this.received++;
        if (this.handler) this.handler(m);
        else this.inbox.push(m);
      };
      dc.onclose = () => this.close('channel closed');
      pc.addEventListener('connectionstatechange', () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.close(pc.connectionState);
      });
    }

    get onmessage() { return this.handler; }

    set onmessage(fn) {
      this.handler = fn;
      while (fn && this.inbox.length) fn(this.inbox.shift());
    }

    start() {
      this.open = true;
      this.lastHeard = Date.now();
      let n = 0;
      this.timer = setInterval(() => {
        if (Date.now() - this.lastHeard > DEAD_MS) { this.close('silent'); return; }
        this.send({ t: '~p', n: ++n });
      }, PING_MS);
    }

    send(m) {
      if (this.closed || this.dc.readyState !== 'open') return false;
      try {
        this.dc.send(JSON.stringify(m));
        if (m.t !== '~p' && m.t !== '~q') this.sent++;
        return true;
      } catch (e) {
        return false;
      }
    }

    close(why) {
      if (this.closed) return;
      this.closed = true;
      this.open = false;
      clearInterval(this.timer);
      try { this.dc.close(); } catch (e) { /* gone already */ }
      try { this.pc.close(); } catch (e) { /* gone already */ }
      if (this.onclose) this.onclose(why || 'closed');
    }
  }

  // Whether this browser can connect to another by itself. (Some have that
  // turned off, or left out.)
  function canPair() {
    return typeof RTCPeerConnection === 'function';
  }

  function newPeer() {
    const pc = new RTCPeerConnection({ iceServers: [] });
    const dc = pc.createDataChannel('cy', { negotiated: true, id: 0, ordered: true });
    return { pc, dc };
  }

  /* ── The game ────────────────────────────────────────────────────────── */

  // Offers wait for their answers. The newest of those from fresh() is the
  // one the big screen shows as a QR code; spare() makes one for the phone
  // of a player who lets others in, to show there. An answer is matched
  // to its offer by the tag (onUsed tells that the offer is spent, so that
  // whoever shows it can show another), and once the channel opens the
  // link goes to onLink. Offers older than `life` ms are closed, and of
  // those shown at most `keep` are kept.
  class Host {
    constructor(opts) {
      const o = opts || {};
      this.room = Array.from(randomBytes(4));
      this.count = 0;
      this.offers = new Map();
      this.onLink = o.onLink || null;
      this.onOffer = o.onOffer || null;
      this.onUsed = o.onUsed || null;   // an offer has been answered: its code is spent
      this.life = o.life || 180000;
      this.keep = o.keep || 8;
      this.gatherMs = o.gatherMs || 2500;
      this.current = null;
      this.making = null;
    }

    tagOf(num) {
      return this.room.concat([num >>> 8, num & 255]);
    }

    // An offer: a connection of its own, its handshake gathered and packed.
    async make(door) {
      const num = (this.count = (this.count + 1) & 0xffff);
      const { pc, dc } = newPeer();
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc, this.gatherMs);
      const info = parse(pc.localDescription.sdp);
      const packed = pack(info, 'o', this.tagOf(num), door);
      const entry = { num, pc, dc, packed, made: Date.now(), used: false, info, door: !!door };
      this.offers.set(num, entry);
      return entry;
    }

    // A fresh offer to show; the previous ones stay valid for a while.
    fresh() {
      if (this.making) return this.making;
      this.making = (async () => {
        const entry = await this.make(false);
        this.current = entry;
        this.tidy();
        if (this.onOffer) this.onOffer(entry);
        return entry;
      })();
      return this.making.finally(() => { this.making = null; });
    }

    // An offer for a phone that lets others in to show: not the one the
    // big screen shows, so that two can be let in at once.
    async spare() {
      const entry = await this.make(true);
      this.tidy();
      return entry;
    }

    // An offer that will not be answered (the phone showing it has put it away).
    drop(entry) {
      if (!entry || entry.used || entry === this.current || this.offers.get(entry.num) !== entry) return;
      try { entry.pc.close(); } catch (err) { /* closed */ }
      this.offers.delete(entry.num);
    }

    tidy() {
      const now = Date.now();
      const waiting = [...this.offers.values()].filter((e) => !e.used).sort((a, b) => b.made - a.made || b.num - a.num);
      let shown = 0;
      for (const e of waiting) {
        if (e === this.current) { shown++; continue; }
        const old = now - e.made > this.life;
        if (old || (!e.door && shown++ >= this.keep)) {
          try { e.pc.close(); } catch (err) { /* closed */ }
          this.offers.delete(e.num);
        }
      }
    }

    // Takes a packed answer (read by the camera). Resolves to
    // {ok: true, link} once its channel opens, or {ok: false, why}.
    async accept(text) {
      let a;
      try { a = unpack(text); } catch (e) { return { ok: false, why: 'unreadable' }; }
      if (a.kind !== 'a') return { ok: false, why: 'not an answer' };
      if (a.tag.slice(0, 4).join() !== this.room.join()) return { ok: false, why: 'another room' };
      const num = (a.tag[4] << 8) | a.tag[5];
      const e = this.offers.get(num);
      if (!e) return { ok: false, why: 'too old' };
      if (e.used) return { ok: false, why: e.answer === text ? 'again' : 'taken' };
      e.used = true;
      e.answer = text;
      if (e === this.current) this.fresh();
      if (this.onUsed) this.onUsed(e);
      // The link listens before the answer goes in: the browser connects on
      // threads of its own, and the channel can open, and the phone's first
      // message come, before setRemoteDescription resolves. A message that
      // comes with no one listening is lost.
      const link = new Link(e.pc, e.dc, e.num);
      try {
        await e.pc.setRemoteDescription({ type: 'answer', sdp: sdp(a, 'answer') });
      } catch (err) {
        this.offers.delete(e.num);
        link.close('refused');
        return { ok: false, why: 'refused' };
      }
      const opened = await new Promise((resolve) => {
        if (e.dc.readyState === 'open') return resolve(true);
        const t = setTimeout(() => resolve(false), 15000);
        e.dc.addEventListener('open', () => { clearTimeout(t); resolve(true); }, { once: true });
      });
      this.offers.delete(e.num);
      if (!opened) {
        link.close('no channel');
        return { ok: false, why: 'no contact' };
      }
      link.start();
      if (this.onLink) this.onLink(link);
      return { ok: true, link };
    }

    close() {
      for (const e of this.offers.values()) {
        try { e.pc.close(); } catch (err) { /* closed */ }
      }
      this.offers.clear();
    }
  }

  /* ── A phone ─────────────────────────────────────────────────────────── */

  class Guest {
    constructor(packedOffer, opts) {
      const o = opts || {};
      this.offer = unpack(packedOffer);
      if (this.offer.kind !== 'o') throw new Error('not an offer');
      this.gatherMs = o.gatherMs || 2500;
      this.link = null;
      this.packed = null;
    }

    get room() { return this.offer.tag.slice(0, 4).map((x) => x.toString(16).padStart(2, '0')).join(''); }

    // whether the offer was shown on the phone of a player who is in
    get door() { return !!this.offer.door; }

    // Makes the answer to show; resolves to its packed text. `opened`
    // resolves with the link when the big screen has read it.
    async answer() {
      const { pc, dc } = newPeer();
      this.pc = pc;
      this.dc = dc;
      await pc.setRemoteDescription({ type: 'offer', sdp: sdp(this.offer, 'offer') });
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc, this.gatherMs);
      const info = parse(pc.localDescription.sdp);
      this.packed = pack(info, 'a', this.offer.tag);
      this.opened = new Promise((resolve) => {
        const go = () => {
          this.link = new Link(pc, dc, 0);
          this.link.start();
          resolve(this.link);
        };
        if (dc.readyState === 'open') go();
        else dc.addEventListener('open', go, { once: true });
      });
      return this.packed;
    }

    close() {
      if (this.link) this.link.close('left');
      else if (this.pc) {
        try { this.pc.close(); } catch (e) { /* closed */ }
      }
    }
  }

  /* ── Two ends in one page ────────────────────────────────────────────── */

  // A game run on a phone is also played on it: its own player is linked
  // to the game by two ends in the page. What one end sends the other
  // gets as a copy, in a later task and in the order sent, as a channel
  // would deliver it. There is no heartbeat: neither end can go away
  // without the other.
  function pair() {
    const end = (id) => {
      const l = {
        id,
        pc: null,
        dc: null,
        local: true,
        open: true,
        closed: false,
        handler: null,
        inbox: [],
        queue: [],           // sent to this end, not yet handed over
        onclose: null,
        other: null,
        sent: 0,
        received: 0,
        get onmessage() { return l.handler; },
        set onmessage(fn) {
          l.handler = fn;
          while (fn && l.inbox.length) fn(l.inbox.shift());
        },
        start() {},
        send(m) {
          if (l.closed) return false;
          let copy;
          try { copy = JSON.parse(JSON.stringify(m)); } catch (e) { return false; }
          l.sent++;
          // Each message has a task of its own, and each task hands over the
          // oldest message waiting, so they come in the order sent: a browser
          // holds back a timer set deep in nested timers (by 4 ms or more)
          // and not one set from an event, so a later message's task can run
          // before an earlier one's.
          const o = l.other;
          o.queue.push(copy);
          setTimeout(() => {
            if (o.closed || !o.queue.length) return;
            o.received++;
            const c = o.queue.shift();
            if (o.handler) o.handler(c);
            else o.inbox.push(c);
          }, 0);
          return true;
        },
        close(why) {
          if (l.closed) return;
          l.closed = true;
          l.open = false;
          if (l.onclose) l.onclose(why || 'closed');
          l.other.close(why);
        },
      };
      return l;
    };
    const a = end('near');
    const b = end('far');
    a.other = b;
    b.other = a;
    return [a, b];
  }

  /* ── Through a relay ─────────────────────────────────────────────────── */

  // Where the relay is (empty: there is none, and the game is reached over
  // the Wi-Fi only), and the pages it takes, which are those named in
  // ORIGINS in relay/wrangler.toml. A page served from anywhere else (a
  // copy of the site on this computer, a test) would be turned away, so it
  // has no relay and asks nothing of this one. A page can name another, or
  // none (''), before a game starts (window.__kvotRelay): the tests do, for
  // the relay they start themselves.
  const RELAY = 'wss://kvot-game-relay.kvotab.workers.dev';
  const RELAY_PAGES = ['https://kvotab.se'];
  const ROOM_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';   // no vowels, so no words; none that sound alike read out
  const RELAY_PING_MS = 5000;
  const RELAY_QUIET_MS = 14000;    // a phone unheard by the game for this long is taken for gone
  const RELAY_GIVE_UP_MS = 180000;
  const RELAY_OPEN_MS = 10000;     // a connection that has not come about in this time is given up, and
  const RELAY_NUDGE_MS = 2500;     // when the page is looked at again one that is silent or on its way this long

  function relayAddress() {
    if (typeof window !== 'undefined' && typeof window.__kvotRelay === 'string') return window.__kvotRelay.replace(/\/+$/, '');
    if (typeof location === 'undefined' || !RELAY_PAGES.includes(location.origin)) return '';
    return RELAY.replace(/\/+$/, '');
  }

  function roomCode() {
    let s = '';
    while (s.length < 4) {
      const b = randomBytes(1)[0];
      if (b < 240) s += ROOM_LETTERS[b % 20];
    }
    return s;
  }

  // A room's code as someone typed it: its four letters in capitals, or ''
  // for anything that is no code.
  function roomTyped(text) {
    const s = String(text == null ? '' : text).toUpperCase().replace(/[^A-Z]/g, '');
    return s.length === 4 && [...s].every((c) => ROOM_LETTERS.includes(c)) ? s : '';
  }

  // A link through the relay: to the game it is one phone, to a phone the
  // game. `out` sends a text on its way; `shut` is told when this side
  // closes the link (the relay then ends the phone's connection).
  class RelayLink {
    constructor(id, out, shut) {
      this.id = id;
      this.relay = true;
      this.pc = null;
      this.dc = null;
      this.open = true;
      this.closed = false;
      this.handler = null;
      this.inbox = [];
      this.onclose = null;
      this.sent = 0;
      this.received = 0;
      this.heardAt = Date.now();
      this.out = out;
      this.shut = shut;
    }

    get onmessage() { return this.handler; }

    set onmessage(fn) {
      this.handler = fn;
      while (fn && this.inbox.length) fn(this.inbox.shift());
    }

    start() {}

    // (a phone's "I am here", the text 0, is heard and is no message)
    take(text) {
      if (this.closed) return;
      this.heardAt = Date.now();
      let m;
      try { m = JSON.parse(text); } catch (e) { return; }
      if (!m || typeof m !== 'object') return;
      this.received++;
      if (this.handler) this.handler(m);
      else this.inbox.push(m);
    }

    send(m) {
      if (this.closed) return false;
      let text;
      try { text = JSON.stringify(m); } catch (e) { return false; }
      if (!this.out(text)) return false;
      this.sent++;
      return true;
    }

    close(why) { this.end(why, true); }

    // mine: closed by this side, and not by the connection going
    end(why, mine) {
      if (this.closed) return;
      this.closed = true;
      this.open = false;
      if (mine && this.shut) this.shut();
      if (this.onclose) this.onclose(why || 'closed');
    }
  }

  // One connection to the relay, kept up: tried again when it goes, with a
  // little longer between the tries, and at once when the page is looked at
  // again or the network is back. A ~p every five seconds; two unanswered
  // and the connection is taken for dead. (Two, since a page that has been
  // asleep can be shown its timer before the answers that were waiting.)
  // One that does not come about is given up too, and another tried: a
  // browser left to itself can wait minutes for an answer to a question
  // that was lost, as when a phone goes from one network to another. (Each
  // has a little longer than the last, for a network where it takes long.)
  class RelayEnd {
    constructor(opts) {
      const o = opts || {};
      this.url = String(o.url || relayAddress()).replace(/\/+$/, '');
      this.socket = o.socket || ((address) => new WebSocket(address));
      this.onState = o.onState || null;
      this.pingMs = o.pingMs || RELAY_PING_MS;
      this.openMs = o.openMs || RELAY_OPEN_MS;
      this.nudgeMs = o.nudgeMs || RELAY_NUDGE_MS;
      this.state = 'off';
      this.ws = null;
      this.since = 0;        // when the connection was asked for,
      this.slow = null;      // and the timer that gives it up
      this.done = false;
      this.tries = 0;
      this.unanswered = 0;
      this.timer = null;
      this.retry = null;
      this.wake = () => { if (typeof document === 'undefined' || document.visibilityState === 'visible') this.nudge(); };
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.wake);
      if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('online', this.wake);
    }

    set(state) {
      if (state === this.state) return;
      this.state = state;
      if (this.onState) this.onState(state);
    }

    connect() {
      if (this.done) return;
      clearTimeout(this.retry);
      let ws;
      try { ws = this.socket(this.address()); } catch (e) { this.again(); return; }
      this.ws = ws;
      this.since = Date.now();
      clearTimeout(this.slow);
      this.slow = setTimeout(() => { if (ws === this.ws && ws.readyState !== 1) this.cut(); }, this.openMs * (1 + Math.min(this.tries, 4) / 2));
      if (this.slow.unref) this.slow.unref();
      ws.onopen = () => {
        if (ws !== this.ws) return;
        clearTimeout(this.slow);
        this.beat();
      };
      ws.onerror = () => {};   // a close follows
      ws.onclose = (e) => {
        if (ws !== this.ws) return;
        this.ws = null;
        clearTimeout(this.slow);
        clearInterval(this.timer);
        this.dropped((e && e.code) || 0);
      };
      ws.onmessage = (e) => {
        if (ws !== this.ws || typeof e.data !== 'string') return;
        this.unanswered = 0;
        const s = e.data;
        if (s === '~q') return;
        if (s[0] !== '~') { this.heard(s); return; }
        let c = null;
        try { c = JSON.parse(s.slice(1)); } catch (err) { return; }
        if (!c || typeof c !== 'object') return;
        // the relay's last word on a connection it is about to close says
        // why; the closing itself can come late, or without its code
        if (c.t === 'bye') this.cut(Number(c.code) || 0);
        else this.told(c);
      };
    }

    beat() {
      clearInterval(this.timer);
      this.unanswered = 0;
      this.timer = setInterval(() => {
        if (this.unanswered >= 2) { this.cut(); return; }
        this.unanswered++;
        this.raw('~p');
        this.pulse();
      }, this.pingMs);
      if (this.timer.unref) this.timer.unref();
    }

    // With each ~p: what a game or a phone does besides.
    pulse() {}

    raw(text) {
      const ws = this.ws;
      if (!ws || ws.readyState !== 1) return false;
      try { ws.send(text); return true; } catch (e) { return false; }
    }

    // The connection is let go, taken for dead or ended by the relay (with
    // the code it gave), and what follows is as for one that closed.
    cut(code) {
      const ws = this.ws;
      if (!ws) return;
      this.ws = null;
      clearTimeout(this.slow);
      clearInterval(this.timer);
      ws.onclose = null;
      ws.onmessage = null;
      try { ws.close(); } catch (e) { /* gone */ }
      this.dropped(code || 0);
    }

    again() {
      if (this.done) return;
      clearTimeout(this.retry);
      const wait = Math.min(5000, 400 * 2 ** Math.min(this.tries, 4));
      this.tries++;
      this.retry = setTimeout(() => this.connect(), wait);
      if (this.retry.unref) this.retry.unref();
    }

    // No waiting for the next try, for one that has been on its way a while,
    // or for the next ~p to go unanswered.
    nudge() {
      if (this.done || this.state === 'off') return;
      if (!this.ws) {
        this.tries = 0;
        this.connect();
        return;
      }
      if (this.ws.readyState !== 1) {
        if (Date.now() - this.since < this.nudgeMs) return;
        this.tries = 0;
        this.cut();
        return;
      }
      const ws = this.ws;
      this.unanswered = 1;
      this.raw('~p');
      const t = setTimeout(() => { if (ws === this.ws && this.unanswered) this.cut(); }, this.nudgeMs);
      if (t.unref) t.unref();
    }

    close() {
      this.done = true;
      clearTimeout(this.retry);
      clearTimeout(this.slow);
      clearInterval(this.timer);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.wake);
      if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('online', this.wake);
      const ws = this.ws;
      this.ws = null;
      if (ws) {
        ws.onclose = null;
        ws.onmessage = null;
        try { ws.close(1000); } catch (e) { /* gone */ }
      }
    }
  }

  // The game's end: a room under a code of its own choosing, and a link for
  // each phone in it, handed to onLink as a phone comes in or comes back
  // (its link before that is closed). States: 'connecting', 'open' (onRoom
  // is told the code), 'lost' (the links are closed and the relay is tried
  // again; the room is kept there for ten minutes). A phone says that it is
  // there every five seconds; one unheard for fourteen has its link closed
  // ('silent') and its connection dropped at the relay, so that a phone that
  // is there after all comes in again.
  class RelayHost extends RelayEnd {
    constructor(opts) {
      const o = opts || {};
      super(o);
      this.onLink = o.onLink || null;
      this.onRoom = o.onRoom || null;
      this.quietMs = o.quietMs || RELAY_QUIET_MS;
      this.key = b64encode(randomBytes(18));
      this.code = '';
      this.links = new Map();
      this.taken = 0;
    }

    open() {
      if (!this.url || this.done) return false;
      if (!this.code) this.code = roomCode();
      this.set('connecting');
      this.connect();
      return true;
    }

    address() {
      return `${this.url}/room/${this.code}?role=host&key=${this.key}`;
    }

    told(c) {
      if (c.t === 'room') {
        this.tries = 0;
        this.taken = 0;
        this.set('open');
        if (this.onRoom) this.onRoom(this.code);
        for (const g of Array.isArray(c.guests) ? c.guests : []) this.join(String(g));
      } else if (c.t === 'join') this.join(String(c.g));
      else if (c.t === 'left') {
        const l = this.links.get(String(c.g));
        if (l) {
          this.links.delete(l.id);
          l.end('left');
        }
      }
    }

    join(g) {
      const old = this.links.get(g);
      if (old) {
        this.links.delete(g);
        old.end('replaced');
      }
      const link = new RelayLink(g, (text) => this.raw(g + '\n' + text), () => {
        if (this.links.get(g) !== link) return;
        this.links.delete(g);
        this.raw('~' + JSON.stringify({ t: 'kick', g }));
      });
      this.links.set(g, link);
      if (this.onLink) this.onLink(link);
    }

    heard(s) {
      const cut = s.indexOf('\n');
      if (cut < 1) return;
      const l = this.links.get(s.slice(0, cut));
      if (l) l.take(s.slice(cut + 1));
    }

    pulse() {
      const now = Date.now();
      for (const l of [...this.links.values()]) {
        if (now - l.heardAt <= this.quietMs) continue;
        this.links.delete(l.id);
        this.raw('~' + JSON.stringify({ t: 'drop', g: l.id }));
        l.end('silent');
      }
    }

    dropped(code) {
      for (const l of [...this.links.values()]) {
        this.links.delete(l.id);
        l.end('relay lost');
      }
      if (code === 4409 && this.taken++ < 8) {
        // another game has this code: another code
        this.code = roomCode();
        this.connect();
        return;
      }
      this.set('lost');
      this.again();
    }

    // The room is closed at the relay, and its phones' connections with it.
    close() {
      this.raw('~{"t":"end"}');
      for (const l of [...this.links.values()]) {
        this.links.delete(l.id);
        l.end('closed');
      }
      super.close();
      this.set('off');
    }
  }

  // A phone's end: a link to the game, handed to onLink each time there is
  // one (when the phone comes in, when it has found its way back, when the
  // game has). States: 'connecting', 'open', 'waiting' (in the room, the
  // game not there), 'lost' (trying again) and 'gone' (onGone is told why:
  // 'no room', 'removed', 'full', or 'no contact' after three minutes of
  // trying).
  class RelayGuest extends RelayEnd {
    constructor(code, opts) {
      const o = opts || {};
      super(o);
      this.code = code;
      this.id = b64encode(randomBytes(9));
      this.onLink = o.onLink || null;
      this.onGone = o.onGone || null;
      this.giveUpMs = o.giveUpMs || RELAY_GIVE_UP_MS;
      this.link = null;
      this.lostAt = 0;
      this.was = false;      // whether it has ever been in the room
    }

    open() {
      if (!this.url || this.done) return false;
      this.lostAt = Date.now();
      this.set('connecting');
      this.connect();
      return true;
    }

    address() {
      return `${this.url}/room/${this.code}?role=guest&id=${this.id}`;
    }

    told(c) {
      if (c.t === 'in') {
        this.tries = 0;
        this.lostAt = 0;
        this.was = true;
        if (c.host) this.up();
        else this.set('waiting');
      } else if (c.t === 'host') {
        if (c.on) this.up();
        else {
          this.down('game away');
          this.set('waiting');
        }
      }
    }

    up() {
      this.down('again');
      const link = new RelayLink(0, (text) => this.raw(text), () => {
        if (this.link !== link) return;
        this.link = null;
        this.close();
      });
      this.link = link;
      this.set('open');
      if (this.onLink) this.onLink(link);
    }

    down(why) {
      const l = this.link;
      if (!l) return;
      this.link = null;
      l.end(why);
    }

    heard(s) {
      if (this.link) this.link.take(s);
    }

    // "I am here", to the game.
    pulse() {
      if (this.link) this.raw('0');
    }

    // (a phone that was asleep has not been trying all that time)
    nudge() {
      if (this.lostAt) this.lostAt = Date.now();
      super.nudge();
    }

    dropped(code) {
      this.down('relay lost');
      const final = { 4403: 'removed', 4404: 'no room', 4429: 'full' }[code];
      if (final) { this.gone(final); return; }
      if (!this.lostAt) this.lostAt = Date.now();
      if (Date.now() - this.lostAt > this.giveUpMs) { this.gone('no contact'); return; }
      this.set('lost');
      this.again();
    }

    gone(why) {
      super.close();
      this.set('gone');
      if (this.onGone) this.onGone(why);
    }

    close() {
      this.down('left');
      super.close();
    }
  }

  return {
    parse, pack, unpack, sdp, carried, b64encode, b64decode, ipv6Bytes, ipv6Text, canPair, Host, Guest, Link, pair, PING_MS, DEAD_MS,
    relayAddress, roomCode, roomTyped, RelayLink, RelayHost, RelayGuest, ROOM_LETTERS,
  };
})();

if (typeof module !== 'undefined') module.exports = CY_NET;
