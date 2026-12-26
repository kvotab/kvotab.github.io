/* ==========================================================================
   THE FAMILY LINK - THE SERVER'S RULES (family.mjs)

   A family has a number of boxes, one for each game, or for each person in a
   game. A box is bytes that the devices have locked before they send them;
   the server cannot open one, and does not know what it is for. What it does
   is to hand out a box, and to take a new one from whoever has seen the one
   it replaces: each box has a number that goes up by one, and a box that is
   put with an old number is refused and answered with the one that is there.
   The first number is the time in seconds, so that a box that has been taken
   away and made again never has a number that somebody still remembers.
   So nothing is ever written over unseen, and the devices put their changes
   together themselves (../js/family-merge.js).

   A request is POST with a line of JSON, a line break and, where there is a
   box in it, the box's bytes. The answer has the same form. This way the
   browser need not ask first whether it may ask (no preflight), which would
   be one request more for each.

     to a family, /f/<id>: every line has "pass", what the family shows
       {do: 'make'}              a new family (or the same one, once more)
       {do: 'look'}              -> {boxes: {name: number}}
       {do: 'get', box, not}     -> {ver} + the box; no bytes if it is `not`
       {do: 'put', box, ver}     + the box, which replaces number `ver` (0 for
                                 the first one) -> {ver}, or 409, {ver} + the
                                 box that is there. A number `less` says that
                                 something of what is replaced has been taken
                                 away, and how much
       {do: 'days', box}         -> {days: [{day, ver, size}]}: what is kept of
                                 the box as it was, the last one first. Each day
                                 has it as it was in the end, and before the few
                                 times that the most was taken away
       {do: 'get', box, was}     -> {was} + the box as it was with that number;
                                 {was: 0} if it is not kept
       {do: 'drop', box}         the box is deleted, and all that is kept of it
       {do: 'end'}               all of it is deleted
     to the door, /code
       {do: 'leave', slot}       + a family's secret, locked with a code
       {do: 'take', slot}        -> it
       {do: 'drop', slot}        it is taken away before its time

   What is wrong is said in a word, {error}: 'pass' (403), 'gone' (404: no
   such family), 'code' (404), 'conflict' (409), 'size' (413), 'often' (429),
   'full' (507), 'line' (400).

   The rules are written against `at`, the place they live in, so that the
   same ones run in a Cloudflare Durable Object (worker.js) and in the tests'
   own server (../tests/server-local.mjs):

     at.sql.exec(query, ...values).toArray()
     at.now()              milliseconds since 1970
     at.wake(ms)           has tick() called after that long
     at.clear()            forgets everything
     at.door               for a family: {may(id, who), gone(id)}, the door's
   ========================================================================== */

const MINUTE = 60e3, DAY = 86400e3;

export const LIMITS = {
  box: 1e6,           // bytes of one box
  boxes: 80,          // boxes of one family
  family: 4e6,        // bytes of one family, with what is kept of its earlier days
  days: 7,            // so many days are kept of each box,
  times: 3,           // and of one day, besides how it was in the end, how it was before so many of the times that something was taken away
  asks: 4000,         // questions from one family in a day
  idle: 400,          // days without a question until a family is deleted
  empty: 2,           // days until one is that nobody has put anything in: every real one has its first box at once
  families: 800,      // families there may be: 800 * 4 MB stay well within the 5 GB of the free plan
  newToday: 100,      // new families in a day,
  newFrom: 20,        // and from one address, or one home's network (homeOf below)
  codes: 200,         // codes waiting at one time
  codeMs: 15 * MINUTE,
  misses: 30,         // codes that were none, from one address, in that time
};

const ID = /^[A-Za-z0-9_-]{22}$/;
const PASS = /^[A-Za-z0-9_-]{43}$/;
const HEAD = 2000;    // the longest first line

/* ── What goes over the line ───────────────────────────────────────────── */

/** The first line and the rest, or null for something else. */
export function read(bytes) {
  const end = bytes.subarray(0, HEAD).indexOf(10);
  if (end < 0) return null;
  let head;
  try { head = JSON.parse(new TextDecoder().decode(bytes.subarray(0, end))); } catch (e) { return null; }
  return head && typeof head === 'object' && !Array.isArray(head) ? { head, rest: bytes.subarray(end + 1) } : null;
}
export function write(head, rest = null) {
  const line = new TextEncoder().encode(JSON.stringify(head) + '\n');
  if (!rest) return line;
  const out = new Uint8Array(line.length + rest.length);
  out.set(line); out.set(rest, line.length);
  return out;
}

const STATUS = { line: 400, pass: 403, gone: 404, code: 404, conflict: 409, size: 413, often: 429, full: 507 };
const no = (error, more = {}, rest = null) => ({ status: STATUS[error], head: { error, ...more }, rest });
const yes = (head = {}, rest = null) => ({ status: 200, head, rest });

async function digest(text) {
  const all = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...all].map(b => b.toString(16).padStart(2, '0')).join('');
}
const bytes = x => (x instanceof Uint8Array ? x : new Uint8Array(x));

/** The page that asks must be one of those that may, with commas between; a port may be *. */
export function allowed(origin, list) {
  return !!origin && String(list || '').split(',').map(s => s.trim()).filter(Boolean)
    .some(s => s === origin || (s.endsWith(':*') && origin.startsWith(s.slice(0, -1)) && /^\d+$/.test(origin.slice(s.length - 1))));
}
/** The family's place in an address, /f/<id>, or null. */
export function placeOf(path) {
  const m = /^\/f\/([^/]+)$/.exec(path);
  return m && ID.test(m[1]) ? m[1] : null;
}

/**
 * What stands for whoever asks when they are counted. A home with IPv6 has
 * more addresses than there are grains of sand, but one network: the first
 * four of the eight groups.
 */
export function homeOf(address) {
  if (!address.includes(':')) return address;
  const [a, b = ''] = address.split('::'), head = a.split(':').filter(Boolean), tail = b.split(':').filter(Boolean);
  return [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail].slice(0, 4).join(':');
}

/* ── A family ──────────────────────────────────────────────────────────── */

export class Family {
  constructor(at, id) {
    this.at = at;
    this.id = id;
    this.asked = { day: 0, n: 0 };
    this.about = this.look();
  }

  sql(query, ...values) { return this.at.sql.exec(query, ...values).toArray(); }
  today() { return Math.floor(this.at.now() / DAY); }

  /* Whether there is such a family. The tables are made with it, so that a
     question to one that does not exist leaves nothing behind. */
  look() {
    try {
      return this.sql('SELECT id, pass, used, kept FROM about')[0] || null;
    } catch (e) {
      if (/no such table/i.test(e.message)) return null;
      throw e;
    }
  }

  async ask({ head, rest }, who) {
    if (typeof head.pass !== 'string' || !PASS.test(head.pass)) return no('pass');
    const day = this.today();
    if (this.asked.day !== day) this.asked = { day, n: 0 };
    if (++this.asked.n > LIMITS.asks) return no('often');
    const pass = await digest(head.pass);
    if (head.do === 'make') return this.make(pass, who);
    if (!this.about) return no('gone');
    if (this.about.pass !== pass) return no('pass');
    // Nothing below waits for anything, so that no other question comes in between.
    const does = { look: () => this.boxes(), get: () => this.get(head), days: () => this.days(head), put: () => this.put(head, rest), drop: () => this.drop(head) }[head.do];
    if (head.do === 'end') return this.end();
    if (!does) return no('line');
    if (head.do !== 'look' && !(typeof head.box === 'string' && ID.test(head.box))) return no('line');
    this.use();
    return does();
  }

  async make(pass, who) {
    if (!this.about) {
      const may = await this.at.door.may(this.id, who);
      if (may !== true) return no(may);
      if (!this.about) {
        this.sql('CREATE TABLE IF NOT EXISTS about (id TEXT NOT NULL, pass TEXT NOT NULL, used INTEGER NOT NULL, kept INTEGER NOT NULL)');
        this.sql('CREATE TABLE IF NOT EXISTS box (name TEXT PRIMARY KEY, ver INTEGER NOT NULL, day INTEGER NOT NULL, data BLOB NOT NULL)');
        this.sql('CREATE TABLE IF NOT EXISTS kept (name TEXT NOT NULL, ver INTEGER NOT NULL, day INTEGER NOT NULL, less INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (name, ver))');
        this.sql('INSERT INTO about (id, pass, used, kept) VALUES (?, ?, ?, 0)', this.id, pass, this.today());
        this.about = { id: this.id, pass, used: this.today(), kept: 0 };
        await this.at.wake(LIMITS.empty * DAY);
        return yes({ made: true });
      }
    }
    return this.about.pass === pass ? yes({ made: false }) : no('pass');
  }

  /* Written once a day at most: each writing is counted by Cloudflare. */
  use() {
    const day = this.today();
    if (this.about.used >= day) return;
    this.about.used = day;
    this.sql('UPDATE about SET used = ?', day);
  }

  boxes() {
    return yes({ boxes: Object.fromEntries(this.sql('SELECT name, ver FROM box').map(b => [b.name, b.ver])) });
  }

  get({ box, not, was }) {
    if (was !== undefined) {
      const then = this.sql('SELECT data FROM kept WHERE name = ? AND ver = ?', box, Number.isInteger(was) ? was : 0)[0];
      return then ? yes({ was }, bytes(then.data)) : yes({ was: 0 });
    }
    const here = this.sql('SELECT ver FROM box WHERE name = ?', box)[0];
    if (!here) return yes({ ver: 0 });
    return here.ver === not ? yes({ ver: here.ver }) : yes({ ver: here.ver }, this.dataOf(box));
  }
  dataOf(box) { return bytes(this.sql('SELECT data FROM box WHERE name = ?', box)[0].data); }

  days({ box }) {
    return yes({ days: this.sql('SELECT day, ver, LENGTH(data) AS size FROM kept WHERE name = ? ORDER BY ver DESC', box) });
  }

  drop({ box }) {
    this.sql('DELETE FROM box WHERE name = ?', box);
    this.sql('DELETE FROM kept WHERE name = ?', box);
    this.weigh();
    return yes();
  }

  /* How much is kept of earlier days is written down: each row that is read is counted by Cloudflare too, and to add them
     up at every change would be most of what is read. */
  weigh() {
    this.about.kept = this.sql('SELECT COALESCE(SUM(LENGTH(data)), 0) AS size FROM kept')[0].size;
    this.sql('UPDATE about SET kept = ?', this.about.kept);
  }

  put({ box, ver, less }, data) {
    if (data.length < 29) return no('line');
    if (data.length > LIMITS.box) return no('size');
    const here = this.sql('SELECT ver, day FROM box WHERE name = ?', box)[0], day = this.today();
    if ((here ? here.ver : 0) !== ver) return here ? no('conflict', { ver: here.ver }, this.dataOf(box)) : no('conflict', { ver: 0 });
    const others = this.sql('SELECT COUNT(*) AS n, COALESCE(SUM(LENGTH(data)), 0) AS size FROM box WHERE name <> ?', box)[0];
    if (others.n >= LIMITS.boxes || others.size + data.length > LIMITS.family) return no('full');
    // The box is kept as an earlier day left it, in case something goes wrong today, and as it is now if something of it is taken away.
    const went = Number.isInteger(less) && less > 0 ? less : 0;
    if (here && (here.day < day || went)) {
      this.sql('INSERT OR REPLACE INTO kept (name, ver, day, less, data) SELECT name, ver, day, ?, data FROM box WHERE name = ?', went, box);
      if (here.day >= day) this.sql('DELETE FROM kept WHERE name = ? AND day = ? AND ver NOT IN (SELECT ver FROM kept WHERE name = ? AND day = ? ORDER BY less DESC, ver DESC LIMIT ?)', box, here.day, box, here.day, LIMITS.times);
      this.sql('DELETE FROM kept WHERE name = ? AND day NOT IN (SELECT DISTINCT day FROM kept WHERE name = ? ORDER BY day DESC LIMIT ?)', box, box, LIMITS.days);
      this.weigh();
    }
    const next = here ? ver + 1 : Math.floor(this.at.now() / 1000);
    this.sql('INSERT INTO box (name, ver, day, data) VALUES (?, ?, ?, ?) ON CONFLICT (name) DO UPDATE SET ver = excluded.ver, day = excluded.day, data = excluded.data', box, next, day, data);
    // Room is made by letting go of the earliest day first.
    let size = others.size + data.length + this.about.kept;
    if (size > LIMITS.family) {
      for (const k of this.sql('SELECT name, ver, LENGTH(data) AS size FROM kept ORDER BY day, ver, name')) {
        if (size <= LIMITS.family) break;
        this.sql('DELETE FROM kept WHERE name = ? AND ver = ?', k.name, k.ver);
        size -= k.size;
      }
      this.weigh();
    }
    return yes({ ver: next });
  }

  /* The door is told first: if that does not work, everything is as it was, and it can be ended again. */
  async end() {
    await this.at.door.gone(this.id);
    await this.at.clear();
    this.about = null;
    return yes({ ended: true });
  }

  /** The clock: a family that nobody has asked for in LIMITS.idle days goes, and one that is still empty when it rings for the first time. */
  async tick() {
    if (!this.about) return;
    if (!this.sql('SELECT 1 FROM box LIMIT 1').length) { await this.end(); return; }
    const left = this.about.used + LIMITS.idle - this.today();
    if (left <= 0) await this.end(); else await this.at.wake(left * DAY);
  }
}

/* ── The door: how many families there are, and the codes ──────────────── */

export class Door {
  constructor(at) {
    this.at = at;
    this.sql('CREATE TABLE IF NOT EXISTS family (id TEXT PRIMARY KEY, day INTEGER NOT NULL)');
    this.sql('CREATE TABLE IF NOT EXISTS code (slot TEXT PRIMARY KEY, until INTEGER NOT NULL, data BLOB NOT NULL)');
    // Who has asked, by address: in memory only, and gone when the spell is over, or when the object has been put away.
    this.spells = { made: { ms: DAY, ends: 0, by: new Map() }, missed: { ms: LIMITS.codeMs, ends: 0, by: new Map() }, left: { ms: LIMITS.codeMs, ends: 0, by: new Map() } };
    this.count = null;
  }

  sql(query, ...values) { return this.at.sql.exec(query, ...values).toArray(); }

  /** How many times this address has done it in this spell; one more is counted if asked for. */
  times(what, who, more) {
    const s = this.spells[what], now = this.at.now();
    if (now >= s.ends) { s.by.clear(); s.ends = now + s.ms; }
    const n = (s.by.get(who) || 0) + (more ? 1 : 0);
    if (more) s.by.set(who, n);
    return n;
  }

  /** Whether one more family may be made: true, or the word for why not. */
  may(id, who) {
    if (this.sql('SELECT 1 FROM family WHERE id = ?', id).length) return true;
    if (this.times('made', who) >= LIMITS.newFrom) return 'often';
    const today = Math.floor(this.at.now() / DAY), n = this.families(today);
    if (n.all >= LIMITS.families) return 'full';
    if (n.today >= LIMITS.newToday) return 'often';
    this.times('made', who, true);
    this.sql('INSERT INTO family (id, day) VALUES (?, ?)', id, today);
    n.all++; n.today++;
    return true;
  }
  /* How many there are, and how many of them are new today. It is remembered: to count them reads them all, and somebody
     who goes on asking when there is no room for more would use up what may be read in a day. */
  families(today) {
    if (!this.count || this.count.day !== today) this.count = { day: today, ...this.sql('SELECT COUNT(*) AS "all", COALESCE(SUM(day = ?), 0) AS today FROM family', today)[0] };
    return this.count;
  }
  gone(id) { this.sql('DELETE FROM family WHERE id = ?', id); this.count = null; }

  async ask({ head, rest }, who) {
    if (typeof head.slot !== 'string' || !ID.test(head.slot)) return no('line');
    const now = this.at.now();
    if (head.do === 'leave') {
      if (rest.length < 29 || rest.length > 200) return no('line');
      this.sql('DELETE FROM code WHERE until <= ?', now);
      if (this.sql('SELECT COUNT(*) AS n FROM code')[0].n >= LIMITS.codes) return no('full');
      if (this.times('left', who) >= LIMITS.misses) return no('often');
      if (this.sql('SELECT 1 FROM code WHERE slot = ?', head.slot).length) return no('conflict');
      this.times('left', who, true);
      this.sql('INSERT INTO code (slot, until, data) VALUES (?, ?, ?)', head.slot, now + LIMITS.codeMs, rest);
      await this.at.wake(LIMITS.codeMs + MINUTE);
      return yes({ ms: LIMITS.codeMs });
    }
    if (head.do === 'take') {
      if (this.times('missed', who) >= LIMITS.misses) return no('often');
      const found = this.sql('SELECT data FROM code WHERE slot = ? AND until > ?', head.slot, now)[0];
      if (found) return yes({}, bytes(found.data));
      this.times('missed', who, true);
      return no('code');
    }
    if (head.do === 'drop') {
      this.sql('DELETE FROM code WHERE slot = ?', head.slot);
      return yes();
    }
    return no('line');
  }

  /** The clock: codes whose time is over go. */
  async tick() {
    this.sql('DELETE FROM code WHERE until <= ?', this.at.now());
    if (this.sql('SELECT 1 FROM code LIMIT 1').length) await this.at.wake(LIMITS.codeMs);
  }
}
