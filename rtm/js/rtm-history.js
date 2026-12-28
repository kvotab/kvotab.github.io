/* ==========================================================================
   RTM.HTML: EARLIER VERSIONS OF THE TEXT, THE LAST RUN, THE KEPT RUNS

   What is kept of the work beside the text itself, so that neither a slip,
   nor a second tab, nor a page loaded again costs it (rtm-ui-kept.js), with
   no page in it:

     isNew(list, text)        whether a text is one more version: not one of
                              those kept, whatever blanks its lines end in
     isDue(list, text, now)   whether what is being written is to be kept by
                              now, some minutes after the last version
     saysMore(why, was)       whether a reason says more of a version than the
                              one it was kept for: one written, and run later
     letGo(list, now)         which versions go: a text kept twice, and as
                              they grow old, or many, those between others
     roomFor(list, more, now) which of some more there is a place for beside
                              those kept, none of these going for one of them
     openStore(idb)           the store

   A version is { id, at, title, text, why }: when it was kept, what the text
   calls itself, and what was happening (WHY): it was run, another model took
   its place, it was being written, a model of the reader's own was saved
   over, or the page was left.

   Of the last day every version is kept. Of the days before it one an hour
   for each model, and from a month back one a day; at most MOST of them, and
   ROOM characters, the oldest going first.

   The last run is kept as it came from the worker, one for each tab of the
   page (its id), those of the last few tabs, and none that is larger than
   RUN_ROOM.

   The runs that the reader has kept to compare with (Keep this run) are of
   no tab: the BESIDE latest, until they are forgotten, and none larger than
   BESIDE_ROOM. They lie on the shelf of the last runs, under ids of their
   own kind, and are read one at a time, for they may be large.

   rtm/tests/test-history.js runs these in Node, the store on a stand-in.

   One global, RtmHistory.
   ========================================================================== */
(function (root, factory) {
  const inNode = typeof module !== 'undefined' && module.exports;
  const api = factory(inNode ? require('./rtm-store.js') : root.RtmStore);
  root.RtmHistory = api;
  if (inNode) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function (RtmStore) {
  'use strict';

  const WHY = {
    run: 'run',
    open: 'before another was opened',
    typed: 'while it was written',
    saved: 'before it was saved over',
    left: 'as the page was left',
  };

  const SAYS = { typed: 0, left: 0, open: 1, saved: 1, run: 2 };
  const saysMore = (why, was) => (SAYS[why] || 0) > (SAYS[was] || 0);

  const MINUTE = 60e3;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;
  const MONTH = 30 * DAY;
  const TYPED_EVERY = 5 * MINUTE;
  const MOST = 300;
  const ROOM = 16e6;
  const RUN_ROOM = 64e6;
  const RUNS = 3;
  const BESIDE = 4;
  const BESIDE_ROOM = 32e6;
  const OF_BESIDE = 'beside-';

  /** A text as two are compared: without the blanks its lines, and it, end in. */
  const bare = (text) => String(text || '').replace(/[ \t\r]+$/gm, '').replace(/\s+$/, '');
  const latestFirst = (list) => [...list].sort((a, b) => b.at - a.at);

  function isNew(list, text) {
    const own = bare(text);
    return own !== '' && !list.some((v) => bare(v.text) === own);
  }

  /** What is written is kept some minutes after the last version, whatever that was kept for. */
  function isDue(list, text, now) {
    return isNew(list, text) && !list.some((v) => now - v.at < TYPED_EVERY && v.at <= now);
  }

  /** The places there are for versions, filled one after the other: whether there is one for the next. */
  function places(now) {
    const seen = new Set();       // the texts of those that stay
    const slots = new Set();      // the hours, or days, that one stays of
    let many = 0;
    let room = 0;
    return (v) => {
      const text = bare(v.text);
      const age = now - v.at;
      const slot = age < DAY ? null : `${v.title}\n${age < MONTH ? `h${Math.floor(v.at / HOUR)}` : `d${Math.floor(v.at / DAY)}`}`;
      if (seen.has(text) || (slot && slots.has(slot)) || many >= MOST || room + v.text.length > ROOM) return false;
      seen.add(text);
      if (slot) slots.add(slot);
      many += 1;
      room += v.text.length;
      return true;
    };
  }
  function letGo(list, now) {
    const stays = places(now);
    return latestFirst(list).filter((v) => !stays(v)).map((v) => v.id);
  }
  function roomFor(list, more, now) {
    const stays = places(now);
    for (const v of latestFirst(list)) stays(v);
    return latestFirst(more).filter((v) => bare(v.text) !== '' && stays(v));
  }

  /** How many bytes a run takes, its numbers counted and a little for the rest. */
  function sizeOf(run) {
    let bytes = 1e5 + 2 * String(run.text || '').length;
    for (const v of Object.values(run.result || {})) if (v && v.byteLength) bytes += v.byteLength;
    return bytes;
  }

  const DB = 'kvot-rtm-history';

  /** The store of them all. `idb` is the browser's indexedDB, or a stand-in for it. */
  function openStore(idb) {
    const store = RtmStore.open(DB, ['versions', 'runs'], idb);
    /** The runs that are kept to compare with, or the last ones of the tabs, the latest first. */
    async function runsOf(beside, known = []) {
      const runs = [];
      for (const id of await store.ids('runs')) {
        const run = String(id).startsWith(OF_BESIDE) === beside && !known.includes(id) && await store.get('runs', id);
        if (run && run.result) runs.push(run);
      }
      return latestFirst(runs);
    }
    const versions = async () => latestFirst((await store.all('versions')).filter((v) => v && typeof v.text === 'string' && Number.isFinite(v.at)));
    return {
      versions,
      /** One more version, and those that go for it. */
      async keep(version, now = version.at) {
        await store.put('versions', [version]);
        const gone = letGo(await versions(), now);
        if (gone.length) await store.remove('versions', gone);
      },
      /** Those of some more that there is a place for, none that is here going for them: which. */
      async bring(more, now) {
        const add = roomFor(await versions(), more, now);
        if (add.length) await store.put('versions', add);
        return add;
      },
      forget: (ids) => store.remove('versions', ids),
      /** The run of this tab, or the last one of the same text in another; null where there is none. */
      async run(tab, text) {
        const runs = (await runsOf(false)).filter((r) => r.text === text);
        return runs.find((r) => r.id === tab) || runs[0] || null;
      },
      /** A run kept in the place of the tab's last: whether it was, one too large for it being let go with that. */
      async keepRun(run) {
        if (sizeOf(run) > RUN_ROOM) { await store.remove('runs', [run.id]); return false; }
        await store.put('runs', [run]);
        // (Not the one just kept, however long ago it was made: it may have come out of a file.)
        const old = (await runsOf(false)).filter((r) => r.id !== run.id).slice(RUNS - 1);
        if (old.length) await store.remove('runs', old.map((r) => r.id));
        return true;
      },
      /** What is kept of runs, one of each of the last tabs: when each was made, and how many bytes it takes. */
      runs: async () => (await runsOf(false)).map((r) => ({ at: r.at, size: sizeOf(r) })),
      forgetRuns: async () => store.remove('runs', (await store.ids('runs')).filter((id) => !String(id).startsWith(OF_BESIDE))),
      /** The runs kept to compare with, the latest first; but not those whose ids are known. */
      beside: (known) => runsOf(true, known),
      /** One of them written, in its own place where it is there already, the oldest going where there are too many: whether it is kept, one too large for it not. */
      async putBeside(run) {
        if (sizeOf(run) > BESIDE_ROOM) return false;
        await store.put('runs', [run]);
        const old = (await runsOf(true)).filter((r) => r.id !== run.id).slice(BESIDE - 1);
        if (old.length) await store.remove('runs', old.map((r) => r.id));
        return true;
      },
      forgetBeside: (ids) => store.remove('runs', ids),
      keeps: store.keeps,
    };
  }

  return { WHY, isNew, isDue, saysMore, letGo, roomFor, sizeOf, openStore, MOST, ROOM, RUN_ROOM, TYPED_EVERY, BESIDE, BESIDE_ROOM, OF_BESIDE };
}));
