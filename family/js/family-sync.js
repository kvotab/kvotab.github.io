/* ==========================================================================
   THE FAMILY LINK - KEEPING IN STEP (family-sync.js)

   One box - what one game shares, or one person in a game - is brought in
   step with the family's: what has changed here is put into it, and what has
   changed there is taken in here. FAM_SYNC.run() does it once; nothing is
   lost if it is stopped anywhere on the way, and doing it twice changes
   nothing the second time.

   What has changed here is told by comparing with what was here last time
   (the base). So a thing that is gone has been taken away by somebody - or
   else the game's store is another one than last time: an old copy that a
   second tab has written back, a file that was read in, a store the browser
   has wiped. The two must never be taken for each other, so each store
   carries a mark, a random text in its field `mark`, and gets a new one each
   time the base is moved on. A store whose mark is not known here has grown
   out of something else: then nothing is taken for removed, and it is put
   together with the family's as at the very first meeting.

   What a game gives (game):

     store()                    its store as it is now, also when another tab has
                                changed it a moment ago: the game looks at what
                                the browser has kept, and does not wait to be
                                told of it. It is not changed here
     mark()                     the mark that store carries, or ''; the same goes
                                for it
     stamp(mark)                gives the same store another mark, in the page's
                                memory and in storage, at once
     out(store, ids)            what of a store is shared, as JSON (see
                                family-merge.js: objects where things have
                                names). Nothing of the device's own. It may
                                be made of pieces of the store
     into(shared, store, ids)   a new store: that one with this in it, put
                                right as the game itself would (its limits,
                                its values). Neither is changed
     fresh()                    a store that nobody has done anything in, with
                                the device's own settings, and with what is
                                shared in other parts (for turnTo)
     meet(store, shared, ids)   ties people here to people there, by their
                                names, before they are taken for new ones
     rules                      for family-merge.js
     passing                    if there is one: the places, written as for the
                                rules, of what comes and goes by itself in what is
                                shared, such as something under way
                                (['people.*.open']). That it has gone is no loss,
                                and an earlier day does not bring it back
     gone(was, now)             if there is one: how much somebody has taken away
                                of what was shared, for a game where things leave
                                by themselves too. Otherwise FAM_MERGE.gone counts
                                all that has gone, but for what is passing
     take(store, mark)          the page goes on with this store, with this
                                mark: in its memory, in storage and on the
                                screen, at once
     busy()                     true while the page must not be changed under
                                somebody's hands: what is new here is sent,
                                what is new there waits
     before()                   if there is one, it is called first of all
                                (family.js): the game may put something in its
                                store right that is only so before it is
                                shared, such as a person called "Jag"
     nameless()                 if there is one: true when somebody has done
                                something here before anybody gave a name. The
                                dialog says then whose it will be

   ids are for games that number their people and lists: p1 is somebody else
   on another device. ids.there(here) gives the family's id for one of the
   page's (a new one the first time), ids.here(there, make) the page's for one
   of the family's, ids.tie(here, there) makes two the same. All ids are text;
   a game that counts with numbers turns them into numbers itself. In what is
   shared a family's id stands by itself, or with something of the game's and a
   colon before it ("e:" for a pile of one's own): there run() finds it.

   What a game cannot hold (a list too many, a setting of a newer version) it
   does not have after `into` either, so it is never taken for removed.

   What is remembered of a box (keep):

     ver, box           the box as the server last had it: its number, and
                        {gen, seen, data}: a random text from when it was first
                        made, which put of each device is in it, its contents
     sides              for the marks a store here may carry (one, or some while
                        something is under way): {gen, base, ids, sent}. `sent`
                        is a list: what was here each time it was put without an
                        answer, and the number of that put. The answer may be
                        lost though the box arrived, or arrives later. The
                        second of two says which it came `after`. Before the
                        first meeting it is {was, ids, sent}: `was` is what was
                        here when the family was first asked, or when somebody
                        began to play here

   At the first meeting the family may have what was here already, from a file or
   from another device: nobody knows, so nothing of it is counted twice. But what
   has been done since the family was first asked is new to it, however long it
   took until the two met, and it is added like anything else (`note`).

   A box can be taken away and made again (somebody ends the family, others go
   on). Whoever makes it again may not have all that was in it, so nothing is
   taken for removed there either: it has another gen.

   Pure but for what it is given. Node runs it in tests/test-sync.mjs.
   ========================================================================== */

const FAM_SYNC = (() => {
  'use strict';

  const M = typeof FAM_MERGE !== 'undefined' ? FAM_MERGE : require('./family-merge.js');

  /* ── Which of the page's ids is which of the family's ────────────────── */

  function Ids(map, newId) {
    const there = new Map(Object.entries(map || {})), here = new Map([...there].map(([a, b]) => [b, a])), used = new Set();
    const tie = (own, b) => {
      const a = String(own);
      if (there.has(a)) here.delete(there.get(a));
      if (here.has(b)) there.delete(here.get(b));
      there.set(a, b); here.set(b, a); used.add(a);
      return b;
    };
    return {
      there: own => { const a = String(own); return there.has(a) ? (used.add(a), there.get(a)) : tie(a, newId()); },
      here: (b, make) => { if (!here.has(b)) tie(make(), b); used.add(here.get(b)); return here.get(b); },
      tie,
      /** The family's id for one of the page's if it has one, and the other way; undefined if not. */
      known: a => there.get(String(a)),
      knownHere: b => here.get(b),
      /** Those that have been asked for: one that has not been is no longer there. */
      map: () => Object.fromEntries([...there].filter(([a]) => used.has(a))),
    };
  }

  /**
   * Ties the people here that the family does not have yet to those of the
   * same name there that nobody here is. here: [[id, name]], there: {id: {name}}.
   */
  function meetByName(here, there, ids, nameOf = x => x.name) {
    const plain = s => String(s === undefined || s === null ? '' : s).trim().toLocaleLowerCase('sv');
    const free = Object.keys(there || {}).filter(b => ids.knownHere(b) === undefined || !here.some(([a]) => a === ids.knownHere(b)));
    for (const [a, name] of here) {
      const b = ids.known(a);
      if (b !== undefined && there && there[b] !== undefined) continue;
      const at = free.findIndex(id => plain(nameOf(there[id])) === plain(name));
      if (at >= 0) ids.tie(a, free.splice(at, 1)[0]);
    }
  }

  /**
   * Somebody who was taken away elsewhere and made again there, by the same name, has another id in the family now, and
   * meet() has tied who is here to it. Then what the two sides had in common goes by that id, too: so they have begun anew
   * here as well, and what has been done here since is added. Else all that was here would be new on both sides, and be
   * counted once more for every device that still has it.
   */
  function follow(base, was, ids) {
    const now = new Map(Object.entries(was).map(([a, b]) => [b, ids.known(a)]).filter(([b, c]) => c !== undefined && c !== b));
    if (!now.size || base === undefined) return base;
    // An id may have something of the game's before it: "e:" for a pile of one's own, say.
    const to = x => { const at = now.has(x) ? 0 : x.indexOf(':') + 1, id = now.get(x.slice(at)); return id === undefined ? x : x.slice(0, at) + id; };
    const walk = x => (Array.isArray(x) ? x.map(walk) : typeof x === 'string' ? to(x) : !M.isObject(x) ? x
      : Object.fromEntries(Object.entries(x).map(([k, v]) => [to(k) in x ? k : to(k), walk(v)]))); // nobody goes in somebody else's place
    return walk(base);
  }

  const blank = () => ({ ver: 0, box: null, sides: {} });

  /**
   * Remembers what is in a store of which nothing is known yet: what is done from now on is new to the family, also when it
   * is a long time before it answers. run() does so itself; a game in several parts does it for all of them before the first
   * is brought in step. Gives what is remembered of the box.
   */
  async function note(box, game, { newId, whose = '', keep, turns = 8 }) {
    const newMark = () => `${whose}.${newId()}`;
    let rec = null;
    for (let turn = 0; turn < turns; turn++) {
      rec = Object.assign(blank(), await keep.get(box));
      // A store without a mark gets one at once, so that it can be told from the next one without.
      if (!game.mark()) game.stamp(newMark());
      const old = game.mark(), mark = newMark(), ids = Ids({}, newId);
      if (rec.sides[old]) break;
      // The one that is looked at gets another, so that it can be told from older copies of itself.
      const side = { was: M.copy(game.out(game.store(), ids)), ids: ids.map(), sent: [] };
      rec.sides = Object.fromEntries([...Object.entries(rec.sides).slice(-4), [mark, side]]);
      await keep.put(box, rec);
      if (game.mark() === old) { game.stamp(mark); break; }
    }
    return rec;
  }

  /**
   * Brings one box in step.
   *
   * at: {device, newId, whose, net, keep, turns}
   *   whose                            what marks begin with (family.js)
   *   net.get(box, not) -> {ver, box}  box {gen, seen, data}; left out when `not` is the number it has, or there is none
   *   net.put(box, ver, {gen, seen, data}, less) -> {ok: true, ver} or {ok: false, ver, box}
   *                                    less: how much goes with the box that it takes the place of
   *   keep.get(box) -> what is remembered, or null; keep.put(box, it)
   *
   * Gives 'even' (nothing new here), 'taken' (the page has taken in something),
   * 'waiting' (there is something to take in when the page is not busy) or
   * 'again' (somebody was in the way every time). Throws what net and keep throw.
   */
  async function run(box, game, at) {
    const { device, newId, whose = '', net, keep, turns = 8 } = at;
    const newMark = () => `${whose}.${newId()}`;
    let rec = await note(box, game, at);
    const save = async more => { rec = Object.assign({}, rec, more); await keep.put(box, rec); };

    // What the server has is taken to be what it had last time. If something
    // is to be put there the server says itself if it is not so; if not, it is
    // asked. It is asked first of all when the last put was never answered:
    // before anything more is put it has to be known whether that one arrived.
    let ver = rec.ver, theirs = rec.box, sure = false;
    const learn = got => { if (got.ver !== ver || got.box) { ver = got.ver; theirs = got.box || null; } sure = true; };
    if (!ver || Object.values(rec.sides).some(side => side.sent.length)) learn(await net.get(box, ver));

    for (let turn = 0; turn < turns; turn++) {
      // From here to the first await everything is read in one go: it belongs together.
      if (!game.mark()) game.stamp(newMark()); // another store than a moment ago
      const store = game.store(), old = game.mark(), side = rec.sides[old] || { ids: {}, sent: [] };
      const ids = Ids(side.ids, newId), there = theirs ? theirs.data : undefined, gen = theirs ? theirs.gen : newId();
      const has = s => s.sent.find(x => x.n === theirs.seen[device]), arrived = theirs && has(side); // the last of ours that they have
      // Or that was put when this store had got its next mark, without an answer: then the browser has not kept the last that
      // was written here. What is here may be in it already, so it is no better known than what has grown out of something else.
      const behind = theirs && Object.values(rec.sides).some(s => s.after === old && has(s));
      const had = !theirs || behind ? undefined : arrived ? arrived.mine : side.gen === gen ? side.base : undefined; // none at the first meeting, or if the box was made again
      if (game.meet) game.meet(store, there, ids);
      const base = follow(had, side.ids, ids), was = base === undefined && !behind ? follow(side.was, side.ids, ids) : undefined;
      const mine = M.copy(game.out(store, ids)); // a copy: the page goes on changing its store while this waits
      const met = x => M.three(undefined, x, there, game.rules, { prefer: 'theirs' }); // the family stands where the two say different things
      const all = !theirs ? M.copy(mine) : base !== undefined ? M.three(base, mine, there, game.rules) : was === undefined ? met(mine) : M.three(was, mine, met(was), game.rules);
      const sends = !theirs || !M.same(all, there), n = newId();

      // The base will move on to what is here now, so the store gets a new
      // mark first: an older copy of it still has the old one.
      let mark = old;
      if (!M.same(mine, base)) {
        mark = newMark();
        await save({ ver, box: theirs,
          sides: Object.assign(rec.sides[old] && !behind ? { [old]: side } : {}, { [mark]: { after: old, ...(was === undefined ? { gen, base } : { was }), ids: ids.map(),
            sent: [...(arrived || (base === undefined && was === undefined) ? [] : side.sent.slice(-4)), ...(sends ? [{ n, mine }] : [])] } }) });
        if (game.mark() !== old) continue; // another store since then: a file has been read in, another tab has saved
        game.stamp(mark);
      }

      if (sends) {
        const it = { gen, seen: Object.assign({}, theirs ? theirs.seen : {}, { [device]: n }), data: all };
        const less = !theirs ? 0 : game.gone ? game.gone(there, all) : M.gone(there, all, game.passing), put = await net.put(box, ver, it, less);
        if (!put.ok) { learn(put); continue; }
        ver = put.ver; theirs = it; sure = true;
      } else if (!sure) {
        const was = ver;
        learn(await net.get(box, ver));
        if (ver !== was) continue;
      }

      // All that was here is there now. The other way: what is there, here.
      const later = Ids(ids.map(), newId), held = M.copy(game.out(game.into(all, store, later), later)), even = M.same(held, mine);
      const next = even ? mark : newMark(), sides = { [mark]: { gen, base: mine, ids: ids.map(), sent: [] } };
      if (!even) sides[next] = { gen, base: held, ids: later.map(), sent: [] };
      if (!even || rec.ver !== ver || !M.same(rec.sides, sides)) await save({ ver, box: theirs, sides });

      // While this waited, somebody may have gone on here.
      if (game.mark() !== mark || !M.same(M.copy(game.out(game.store(), Ids(sides[mark].ids, newId))), mine)) continue;
      if (even) return 'even';
      if (game.busy()) return 'waiting';
      game.take(game.into(all, game.store(), Ids(sides[next].ids, newId)), next);
      return 'taken';
    }
    return 'again';
  }

  /**
   * Makes ready for the page to go over to another box: another person plays
   * here now. What is here has to be in step before, for it is left behind.
   * Gives what puts that box's things in its place, to be called when all of
   * the game's stores are ready, so that they change together or not at all.
   * If there is no such box yet they begin with nothing here, and whatever
   * they have done elsewhere by the time the two meet is added to it.
   */
  async function turnTo(box, game, at) {
    const { newId, whose = '', net, keep } = at, rec = Object.assign(blank(), await keep.get(box));
    const got = await net.get(box, rec.ver), theirs = got.ver === rec.ver && !got.box ? rec.box : got.box || null;
    const there = theirs ? theirs.data : {}, ids = Ids({}, newId), mark = `${whose}.${newId()}`;
    const held = M.copy(game.out(game.into(there, game.fresh(), ids), ids));
    await keep.put(box, { ver: got.ver, box: theirs, sides: { [mark]: { ...(theirs ? { gen: theirs.gen, base: held } : { was: held }), ids: ids.map(), sent: [] } } });
    return () => game.take(game.into(there, game.fresh(), Ids(ids.map(), newId)), mark);
  }

  /* Whether all that has a name in a is in b too, whatever it is there. */
  const within = (a, b) => !M.isObject(a) || (M.isObject(b) && Object.keys(a).every(k => k in b && within(a[k], b[k])));

  /**
   * What the box held on an earlier day, or earlier this day, comes back:
   * whatever has been taken away since is there again, after what is there now,
   * none of which goes. It is done to the store here; the next run() tells the
   * others. Of one day there may be several (net.day gives them, the last one
   * first): as it was in the end, and before something was taken out of it.
   * Gives true, or false when there was nothing to bring back; 'some' when the
   * game had no room for all of it, and 'full' when nothing was done because
   * something that is there now would have had to go.
   */
  async function bringBack(box, game, at, day) {
    const said = [];
    for (const then of await at.net.day(box, day)) if (then.data !== undefined) said.push(await bringIn(box, game, at, M.without(then.data, game.passing)));
    const full = said.includes('full'), did = said.includes(true);
    return said.includes('some') || (full && did) ? 'some' : full ? 'full' : did;
  }
  async function bringIn(box, game, at, then) {
    const { newId, keep, turns = 8 } = at;
    for (let turn = 0; turn < turns; turn++) {
      const rec = Object.assign(blank(), await keep.get(box)), mark = game.mark(), side = rec.sides[mark];
      const ids = Ids(side ? side.ids : {}, newId), store = game.store();
      if (game.meet) game.meet(store, then, ids);
      const mine = M.copy(game.out(store, ids)), all = M.three(undefined, mine, then, game.rules, { prefer: 'mine' });
      const next = game.into(all, store, ids), held = M.copy(game.out(next, ids)), whole = within(all, held);
      if (M.same(held, mine)) return whole ? false : 'full';
      if (!within(mine, held)) return 'full';
      if (side) await keep.put(box, Object.assign({}, rec, { sides: Object.assign({}, rec.sides, { [mark]: Object.assign({}, side, { ids: ids.map() }) }) }));
      if (game.mark() !== mark || !M.same(game.out(game.store(), Ids(ids.map(), newId)), mine)) continue;
      game.take(next, mark);
      return whole ? true : 'some';
    }
    return false;
  }

  /* ── Rules that several games use ────────────────────────────────────── */

  const number = x => typeof x === 'number' && Number.isFinite(x);
  const RULES = {
    /**
     * A counter: what was counted here since last time is added to what they
     * have; one that is new on both sides since then, or that both have begun
     * anew, is what the two have counted together. At the first meeting it is
     * the larger one: the one may have been filled from a file of the other,
     * and nothing is to be counted twice.
     */
    sum: Object.assign((mine, theirs, base, { met = false } = {}) => {
      if (!number(mine) || !number(theirs)) return number(mine) ? mine : theirs;
      if (!number(base)) return met ? mine + theirs : Math.max(mine, theirs);
      return mine < base && theirs < base ? mine + theirs : Math.max(0, theirs + mine - base);
    }, { counts: true }),
    /** A record that is one thing: whichever is later by `order`, a list of its fields; the same: the larger text. */
    latest: (...order) => (mine, theirs) => {
      for (const field of order) {
        const a = mine && mine[field], b = theirs && theirs[field];
        if (a === b || (!M.usable(a) && !M.usable(b))) continue;
        if (!M.usable(a)) return theirs;
        if (!M.usable(b)) return mine;
        return a > b ? mine : theirs;
      }
      return JSON.stringify(mine) > JSON.stringify(theirs) ? mine : theirs;
    },
    /** A choice: the one that was made here. At the first meeting the family's, unless nobody has touched it there: it is as it was from the `start`. */
    chosen: start => (mine, theirs, base, { prefer = 'mine' } = {}) => (prefer === 'mine' || M.same(theirs, start) ? mine : theirs),
    /** The smaller number, where 0 means that there is none. */
    least: (mine, theirs) => (!(number(mine) && mine > 0) ? theirs : !(number(theirs) && theirs > 0) ? mine : Math.min(mine, theirs)),
  };

  return { run, note, turnTo, bringBack, Ids, meetByName, blank, RULES };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = FAM_SYNC;
