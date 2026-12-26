/* ==========================================================================
   WINNETKAKORT - WHAT A FAMILY SHARES

   What of the store (winnetkakort-keep.js) goes to the family's other
   devices, and what becomes of it there. How that is done - when, by which
   way, locked how - is the family link's (family/README.md).

     { people: { <id>: { name, look, settings, facts, best, minute, days,
                         last, round } },
       piles:  { <id>: { name, text } },
       order:  { people: [id], piles: [id] } }

   The ids are the family's: p1 is somebody else on another device. A pile of
   one's own that is named among the bests or in a round has e: before its id.

   What stays on the device: who is practising just now, which groups are
   closed, the sounds and the keypad. And whoever the page has made up by
   itself and nobody has practised as yet ("Jag").

   Two devices, one card: the record of the last answer, with the answers of
   both counted. A round left halfway goes along too, so that it can be gone
   on with on another device.
   ========================================================================== */

const WK_FAMILY = (() => {
  'use strict';

  const node = typeof WK_KEEP === 'undefined';
  const K = node ? require('./winnetkakort-keep.js') : WK_KEEP;
  const P = node ? require('./winnetkakort-plan.js') : WK_PLAN;
  const OWN = node ? require('./winnetkakort-own.js') : WK_OWN;
  const M = node ? require('../../family/js/family-merge.js') : FAM_MERGE;
  const SYNC = node ? require('../../family/js/family-sync.js') : FAM_SYNC;
  const GAME = 'winnetkakort';

  const { sum, latest, chosen } = SYNC.RULES;
  const { isObject } = M;
  const entries = x => (isObject(x) ? Object.entries(x) : []);
  const objects = x => Object.fromEntries(entries(x).filter(([, v]) => isObject(v)));
  const HERE = ['sound', 'pad']; // the settings that are the device's
  const THEIRS = Object.keys(K.DEFAULTS).filter(k => !HERE.includes(k));

  /* ── Both have changed the same thing ────────────────────────────────── */

  /* An earlier day is brought back: what has gone since then is added to what is here now, which stands as it is. */
  const back = how => !how.met && how.prefer === 'mine';

  /* A card answered on both sides: the last answer's record, and all answers counted. */
  const last = latest('d', 'n');
  const card = Object.assign((mine, theirs, base, how) => {
    if (!isObject(mine) || !isObject(theirs)) return isObject(mine) ? mine : theirs;
    const both = k => sum(mine[k], theirs[k], isObject(base) ? base[k] : undefined, how);
    const out = { ...(back(how) ? mine : last(mine, theirs)), n: both('n'), w: both('w') };
    return { ...out, b: P.stepOf({ ...out, s: K.whole(out.s), b: K.whole(out.b) }) }; // what comes may be no number
  }, { counts: true });

  /* Two rounds that were left: the later day's, for no other can be gone on with, and of one day the one that had come further. */
  const come = round => (Array.isArray(round.done) ? round.done.length : 0);
  const left = (mine, theirs, base, how) => {
    if (!isObject(mine) || !isObject(theirs)) return isObject(mine) ? mine : theirs;
    const more = mine.d === theirs.d ? come(mine) - come(theirs) : M.larger(mine.d, theirs.d) === mine.d ? 1 : -1;
    return more > 0 || (!more && how.prefer === 'mine') ? mine : theirs;
  };

  /* The lines of both. When an earlier day is brought back, one that has been put right since then does not come back
     beside the right one: the same question in words with another answer. */
  const asked = line => { const [f] = OWN.readCards(line).facts; return f && f.key.startsWith('egen:') ? f.key.slice(0, f.key.lastIndexOf('=')) : ''; };
  function lines(mine, theirs, base, how) {
    if (back(how) && typeof mine === 'string' && typeof theirs === 'string') {
      const now = new Set(mine.split('\n').map(asked).filter(Boolean));
      theirs = theirs.split('\n').filter(line => !now.has(asked(line))).join('\n');
    }
    return M.three({ of: base }, { of: mine }, { of: theirs }, { of: 'lines' }, how).of;
  }

  const RULES = {
    'people.*.facts.*': card, 'people.*.best.*': 'min', 'people.*.minute.*': 'max', 'people.*.round': left,
    'people.*.days.*.n': sum, 'people.*.days.*.k': sum, 'people.*.days.*.t': sum,
    'people.*.look': chosen(K.LOOK), ...Object.fromEntries(THEIRS.map(k => [`people.*.settings.${k}`, chosen(K.DEFAULTS[k])])),
    'piles.*.text': lines, 'order.people': 'list', 'order.piles': 'list',
  };

  /* ── What goes, and what comes ───────────────────────────────────────── */

  const idle = p => !Object.keys(p.facts).length && !Object.keys(p.days).length;
  const same = (a, b) => K.tidy(a).toLocaleLowerCase('sv') === K.tidy(b).toLocaleLowerCase('sv');

  /**
   * A part of the family link (family/js/family-sync.js says what each does).
   * page: {store(), take(store), save(), busy(), me()}, where store() is what
   * the browser has kept, whichever tab wrote it last, and me() what whoever
   * uses this device is called, or ''.
   */
  function part(page) {
    /* Somebody the page has made up itself, who has done nothing: not to be sent to everybody. */
    const nobody = p => idle(p) && (p.name === K.FIRST_NAME || same(p.name, page.me()));
    /* "Jag" is whoever uses the device. As long as nobody has said who that is, it is not known whose it is either. */
    const nameless = p => p.name === K.FIRST_NAME;
    const shared = (id, p, ids) => ids.known(id) !== undefined || !(nobody(p) || nameless(p));

    function out(store, ids) {
      const mine = new Set(store.own.map(o => o.id));
      const there = id => (mine.has(id) ? `e:${ids.there(id)}` : /^e\d+$/.test(id) ? '' : id); // a pile that is gone has no bests
      const piles = o => Object.fromEntries(Object.entries(o).map(([id, x]) => [there(id), x]).filter(([id]) => id));
      const people = Object.entries(store.profiles).filter(([id, p]) => shared(id, p, ids)).map(([id, p]) => {
        const { name, look, facts, days } = p, settings = Object.fromEntries(THEIRS.map(k => [k, p.settings[k]]));
        const it = { name, look, settings, facts, best: piles(p.best), minute: piles(p.minute), days, last: there(p.last) };
        return [ids.there(id), p.round ? { ...it, round: { ...p.round, ids: p.round.ids.map(there).filter(Boolean) } } : it];
      });
      return {
        people: Object.fromEntries(people),
        piles: Object.fromEntries(store.own.map(({ id, name, text }) => [ids.there(id), { name, text }])),
        order: { people: people.map(([id]) => id), piles: store.own.map(o => ids.there(o.id)) },
      };
    }

    /* The ones there are, in the family's order; those that it does not name come last. The same on every device. */
    function inOrder(all, order, good) {
      const known = new Set(Object.keys(all).filter(id => good(all[id]))), first = (Array.isArray(order) ? order : []).filter(id => known.has(id));
      return [...new Set([...first, ...[...known].sort()])];
    }

    function into(box, store, ids) {
      const people = objects(box.people), piles = objects(box.piles), order = isObject(box.order) ? box.order : {};
      const own = inOrder(piles, order.piles, o => typeof o.text === 'string' && o.text.length <= OWN.LIMITS.text).slice(0, OWN.LIMITS.piles);
      const taken = letter => (letter === 'p' ? Object.keys(store.profiles) : store.own.map(x => x.id));
      const given = [];
      const here = (letter, there) => { const id = ids.here(there, () => K.nextId(letter, [...taken(letter), ...given], true)); given.push(id); return id; };
      const pile = Object.fromEntries(own.map(there => [`e:${there}`, here('e', there)]));
      const at = id => (typeof id !== 'string' ? '' : id.startsWith('e:') ? pile[id] || '' : /^e\d+$/.test(id) ? '' : id);
      const named = x => Object.fromEntries(entries(x).map(([id, v]) => [at(id), v]).filter(([id]) => id));

      const profiles = {};
      for (const there of inOrder(people, order.people, p => K.tidy(p.name))) {
        const id = here('p', there), p = people[there], was = store.profiles[id];
        const settings = isObject(p.settings) ? { ...p.settings } : {};
        for (const k of HERE) settings[k] = was ? was.settings[k] : K.DEFAULTS[k];
        const round = isObject(p.round) ? { ...p.round, ids: Array.isArray(p.round.ids) ? p.round.ids.map(at).filter(Boolean) : null } : null;
        profiles[id] = { name: p.name, look: p.look, settings, facts: p.facts, best: named(p.best), minute: named(p.minute), days: p.days, last: at(p.last), round, folded: was ? was.folded : [] };
      }
      /* Those who are only here: "Jag", as long as nobody has said who that is, and whoever uses the device but has not
         practised as yet. Nobody else is to be practised for by mistake, so the one who is chosen stays. */
      const me = page.me(), is = name => Object.keys(profiles).find(id => same(profiles[id].name, name));
      for (const [id, p] of Object.entries(store.profiles)) {
        if (profiles[id] || shared(id, p, ids)) continue;
        if (!idle(p) || (!is(p.name) && (me ? same(p.name, me) : id === store.current))) profiles[id] = p;
      }
      if (!Object.keys(profiles).length) profiles[K.nextId('p', [...taken('p'), ...given], true)] = K.newProfile(me || K.FIRST_NAME);

      return K.clean({
        mark: store.mark, current: profiles[store.current] ? store.current : is(me), profiles,
        own: own.map(there => ({ id: pile[`e:${there}`], name: piles[there].name, text: piles[there].text })),
      });
    }

    /* At the first meeting: the same name is the same person, and a pile with the same name and the same cards the same pile. */
    function meet(store, box, ids) {
      const { people, piles } = isObject(box) ? box : {}, as = o => JSON.stringify([o.name, o.text]);
      SYNC.meetByName(Object.entries(store.profiles).filter(([, p]) => !nameless(p)).map(([id, p]) => [id, p.name]), objects(people), ids, p => K.tidy(p.name));
      SYNC.meetByName(store.own.map(o => [o.id, as(o)]), objects(piles), ids, as);
    }

    /* "Jag" gets the name of whoever uses the device, unless somebody here has it. */
    function before() {
      const store = page.store(), me = page.me(), jag = Object.values(store.profiles).find(nameless);
      if (!me || !jag || Object.values(store.profiles).some(p => same(p.name, me))) return;
      jag.name = K.tidy(me);
      if (page.busy()) page.save(); else page.take(store);
    }

    return {
      store: page.store, mark: () => page.store().mark || '',
      stamp(mark) { page.store().mark = mark; page.save(); },
      take(store, mark) { store.mark = mark; page.take(store); },
      nameless: () => Object.values(page.store().profiles).some(p => nameless(p) && !idle(p)),
      fresh: () => K.clean(null), busy: page.busy, rules: RULES, passing: ['people.*.round'], before, out, into, meet,
    };
  }

  /** The page has started: from here on it is shared, if this browser is in a family. */
  function init() {
    if (!WK.store()) return; // it did not start
    KVOT_FAMILY.game({
      id: GAME, title: 'Winnetkakort', lang: () => 'sv', single: false, untouched: () => false,
      parts: [part({ store: WK.latest, take: WK.take, save: WK.save, busy: WK.busy, me: KVOT_FAMILY.me })],
    });
  }

  return { GAME, part, init };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = WK_FAMILY;
