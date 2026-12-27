/* ==========================================================================
   KARAOKE: THE GUESTS' PHONES (karaoke-room.js)

   Whoever is at the party puts songs on the evening's list from a phone of
   their own. The page that plays the songs opens a room at the relay that
   the site's party games have (cyklar/relay), under a code of four letters,
   and a phone comes in by the code. This is what the two say to each other;
   the connection itself, which finds its way back when it is lost, is
   cyklar/js/cyklar-net.js (RelayHost and RelayGuest there).

     a phone to the page    {t:'hi', me}                      who it is: a word of its own that it keeps
                            {t:'add', n, v, name, artist, title, by, who}
                                                              a song for the list; n is the phone's own number for it
                            {t:'off', id}                     its own turn, taken back
     the page to a phone    {t:'songs', songs: [[v, name, artist]]}
                                                              the songs that are there, to choose among
                            {t:'list', list: [[id, who, name, artist, mine]], on: [name, artist, who, mine] | null}
                                                              the evening's list, and what is sung now
                            {t:'put', n, id, at}              a song is on the list, as number at
                            {t:'no', n, why}                  or it is not: 'full' (the list), 'many' (this phone has
                                                              its share there) or 'bad' (no song)

   A phone that has heard nothing of a song it has sent, because the
   connection went, sends it again when it is back; the page knows it by its
   number and puts it up once.

   What comes from a phone is somebody else's: it is read by KA_MODEL.turn as
   anything from outside is, a phone has no more than OWN_MOST songs waiting,
   and one that talks without a pause is not listened to.

     new KA_ROOM.Host({net, room, url, read, add, off, changed, kept, taken})
     new KA_ROOM.Guest({net, code, url, me, changed, told})

   No page in it: karaoke/tests/test-room.mjs runs both ends in Node.
   One global, KA_ROOM.
   ========================================================================== */
const KA_ROOM = (() => {
  'use strict';

  const M = typeof KA_MODEL === 'undefined' ? require('./karaoke-model.js') : KA_MODEL;      // the script before this one, in a page
  const OWN_MOST = 10;            // songs that one phone has waiting on the list
  const SONGS_MOST = 200;         // songs told of to choose among
  const TALK_MOST = 40, TALK_MS = 10000;      // messages heard from a phone in so long
  const TOLD_MOST = 500;          // songs whose answers are remembered, to be given again
  const ME = /^[A-Za-z0-9_-]{8,24}$/;
  const cut = (s, most) => (typeof s === 'string' ? s : typeof s === 'number' ? String(s) : '').slice(0, most);      // anything else is no text, and some of it cannot be made one ({"toString": 1})

  // ── The page that plays the songs ────────────────────────────────────────
  // read()           what there is to tell: {songs: [{v, name, artist}], list: [{id, who, name, artist, from}], on: {name, artist, who, from} | null}
  // add(turn, from)  puts a song on the list; answers {id, at}, or null where the list is full
  // off(id, from)    takes a turn off it, where it is that phone's
  // changed()        the room's code or state, or how many phones are in it, is another
  // kept({code, key})   what a page loaded anew needs to be the same room's
  // taken()          another page has the room now (the same tab, copied): this one has let it go
  class Host {
    constructor(o) {
      this.o = o;
      this.phones = new Map();      // link -> {me, songs, list, talk, since}
      this.told = new Map();        // a song sent -> what was answered
      this.code = '';
      this.state = 'off';
      const h = new o.net.RelayHost({
        url: o.url,
        onRoom: (code) => { this.code = code; if (o.kept) o.kept({ code, key: h.key }); this.say(); },
        onState: (s) => { this.state = s; this.say(); },
        onLink: (l) => this.came(l),
      });
      if (o.room && o.net.roomTyped(o.room.code) && /^[A-Za-z0-9_-]{16,64}$/.test(String(o.room.key))) { h.code = o.net.roomTyped(o.room.code); h.key = o.room.key; }
      // a tab that somebody copies has this room's key too: the newer one has the room, and the two do not take it from each other for ever
      const dropped = h.dropped.bind(h);
      h.dropped = (code) => { if (code === 4001) { this.close(true); if (o.taken) o.taken(); } else dropped(code); };
      this.end = h;
    }

    open() { return this.end.open(); }
    say() { if (this.o.changed) this.o.changed(); }
    get count() { return this.phones.size; }

    came(l) {
      const p = { me: '', songs: '', list: '', talk: 0, since: 0 };
      this.phones.set(l, p);
      l.onclose = () => { if (this.phones.delete(l)) this.say(); };
      l.onmessage = (m) => { if (m && typeof m === 'object') this.heard(l, p, m); };
      this.say();
    }

    heard(l, p, m) {
      const now = Date.now();
      if (now - p.since > TALK_MS) { p.since = now; p.talk = 0; }
      if (++p.talk > TALK_MOST) return;
      if (m.t === 'hi') {
        if (!ME.test(cut(m.me, 40))) return;
        p.me = m.me;
        p.songs = p.list = '';
        this.tell();
      } else if (!p.me) return;
      else if (m.t === 'add') this.add(l, p, m);
      else if (m.t === 'off') { if (Number.isInteger(m.id)) this.o.off(m.id, p.me); }
    }

    add(l, p, m) {
      const n = cut(m.n, 24), key = p.me + ' ' + n;
      if (!n) return;
      let say = this.told.get(key);
      if (!say) {
        const x = M.turn({ v: m.v, who: m.who, name: m.name, artist: m.artist, title: m.title, by: m.by, from: p.me });
        const now = this.o.read();
        if (!x || (M.isFile(x) && !now.songs.some((s) => s.v === x.v))) say = { t: 'no', n, why: 'bad' };      // a music file is only with the page
        else if (now.list.filter((y) => y.from === p.me).length >= OWN_MOST) say = { t: 'no', n, why: 'many' };
        else {
          const put = this.o.add(x, p.me);
          say = put ? { t: 'put', n, id: put.id, at: put.at } : { t: 'no', n, why: 'full' };
        }
        this.told.set(key, say);
        if (this.told.size > TOLD_MOST) this.told.delete(this.told.keys().next().value);
      }
      l.send(say);
    }

    // What the phones are to know, to those that do not know it yet.
    tell() {
      if (![...this.phones.values()].some((p) => p.me)) return;
      const now = this.o.read();
      const songs = JSON.stringify(now.songs.slice(0, SONGS_MOST).map((s) => [s.v, cut(s.name, 200), cut(s.artist, 200)]));
      for (const [l, p] of this.phones) {
        if (!p.me) continue;
        if (p.songs !== songs && l.send({ t: 'songs', songs: JSON.parse(songs) })) p.songs = songs;
        const m = { t: 'list', list: now.list.map((x) => [x.id, x.who, x.name, x.artist, x.from === p.me]), on: now.on ? [now.on.name, now.on.artist, now.on.who, !!now.on.from && now.on.from === p.me] : null };
        const list = JSON.stringify(m);
        if (p.list !== list && l.send(m)) p.list = list;
      }
    }

    // quiet: the room is another page's now, and goes on
    close(quiet) {
      if (quiet) Object.getPrototypeOf(this.o.net.RelayHost).prototype.close.call(this.end); else this.end.close();
      this.phones.clear();
      this.state = 'off';
      this.code = '';
    }
  }

  // ── A guest's phone ──────────────────────────────────────────────────────
  // changed()         something of what there is to show is another: state, gone, songs, list, on, waiting
  // told(song, m)     what became of a song that was sent: m is the page's answer
  class Guest {
    constructor(o) {
      this.o = o;
      this.code = o.code;
      this.state = 'connecting';     // 'connecting' | 'open' | 'waiting' (the page that plays is away) | 'lost' | 'gone'
      this.gone = '';                // why: 'no room' | 'removed' | 'full' | 'no contact'
      this.songs = [];
      this.list = [];
      this.on = null;
      this.known = false;            // whether the page has said anything yet
      this.waiting = new Map();      // the songs sent that nothing is heard of: n -> song
      this.nth = 0;
      this.run = Math.random().toString(36).slice(2, 8);      // a phone's page loaded anew begins its numbers anew
      this.link = null;
      this.end = new o.net.RelayGuest(o.code, {
        url: o.url,
        onState: (s) => { if (this.state !== 'gone') { this.state = s; this.say(); } },
        onGone: (why) => { this.state = 'gone'; this.gone = why; this.say(); },
        onLink: (l) => {
          this.link = l;
          l.onmessage = (m) => { if (m && typeof m === 'object') this.heard(m); };
          l.onclose = () => { if (this.link === l) this.link = null; };
          l.send({ t: 'hi', me: o.me });
          for (const [n, x] of this.waiting) this.send(n, x);
          this.say();
        },
      });
    }

    open() { return this.end.open(); }
    say() { if (this.o.changed) this.o.changed(); }

    heard(m) {
      const s = (v) => cut(v, 200);
      if (m.t === 'songs' && Array.isArray(m.songs)) {
        this.songs = m.songs.filter(Array.isArray).slice(0, SONGS_MOST).map((x) => ({ v: s(x[0]), name: s(x[1]), artist: s(x[2]) })).filter((x) => M.turn(x));
      } else if (m.t === 'list' && Array.isArray(m.list)) {
        this.known = true;
        this.list = m.list.filter(Array.isArray).slice(0, M.TURNS_MOST).map((x) => ({ id: Number(x[0]) || 0, who: s(x[1]), name: s(x[2]), artist: s(x[3]), mine: x[4] === true }));
        this.on = Array.isArray(m.on) ? { name: s(m.on[0]), artist: s(m.on[1]), who: s(m.on[2]), mine: m.on[3] === true } : null;
      } else if (m.t === 'put' || m.t === 'no') {
        const x = this.waiting.get(m.n);
        if (!x) return;
        this.waiting.delete(m.n);
        if (this.o.told) this.o.told(x, m);
      } else return;
      this.say();
    }

    send(n, x) {
      return !!this.link && this.link.send({ t: 'add', n, v: x.v, name: x.name, artist: x.artist, title: x.title, by: x.by, who: x.who });
    }
    add(song, who) {
      const n = this.run + '-' + (++this.nth);
      const x = { v: song.v, name: cut(song.name, 200), artist: cut(song.artist, 200), title: cut(song.title, 200), by: cut(song.by, 200), who: cut(who, 60) };
      this.waiting.set(n, x);
      this.send(n, x);
      this.say();
      return n;
    }
    off(id) { return !!this.link && this.link.send({ t: 'off', id }); }

    close() {
      this.end.close();
      this.link = null;
    }
  }

  return { Host, Guest, OWN_MOST, SONGS_MOST, TALK_MOST };
})();

if (typeof module !== 'undefined') module.exports = KA_ROOM;
