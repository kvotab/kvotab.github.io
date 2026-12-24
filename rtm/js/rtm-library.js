/* ==========================================================================
   RTM.HTML: THE READER'S OWN MODELS, THE RULES AND THE STORE

   The models a reader has given the page to keep -- Your models, in the
   gallery (rtm-ui-gallery.js) -- with no page in it:

     isModel(text)            whether a text is one of the page's models
     factsOf(text)            what can be said of a text at a glance
     uniqueName(name, taken)  the name, or the name with a number where one of
                              `taken` has it
     fileNames(models)        a file name for each, no two the same
     bareName(name)           a file's name as a model's
     inOrder(files)           files that came together, as they are to stand
     ALL_SAVED                what the .zip of all the models says of itself
     openStore()              the store: all(), put(models), remove(ids)

   THE STORE is the browser's own IndexedDB on the reader's computer. Nothing
   in it is sent anywhere, and no other browser or computer has it. A model is
   { id, name, text, at, picture }: `at` when it was kept, `picture` a small
   picture of what it drew, a data: address, or ''. Where the browser keeps
   nothing for the page the models are held until the page is closed, and
   keeps() says so.

   rtm/tests/test-library.js runs these in Node, the store on a stand-in of
   its own.

   One global, RtmLibrary.
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  root.RtmLibrary = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** A model's text has its species in it, in a section of their own; nothing else a .txt holds is likely to. */
  function isModel(text) {
    return /^[ \t]*<[ \t]*SPECIES[ \t]*>[ \t]*(#.*)?$/im.test(String(text || ''));
  }

  const SECONDS = { s: 1, min: 60, h: 3600, d: 86400, a: 365.25 * 86400 };
  const UNIT = { s: 's', sec: 's', second: 's', seconds: 's', min: 'min', minute: 'min', minutes: 'min', h: 'h', hour: 'h', hours: 'h',
    d: 'd', day: 'd', days: 'd', a: 'a', y: 'a', yr: 'a', year: 'a', years: 'a' };

  /** How long, in the largest unit it fills, to three figures: 127019340 s is 4.03 a. As written where it is no plain time. */
  function howLong(tend, own) {
    const m = /^([-+0-9.eEdD]+?)\s*([A-Za-z]*)$/.exec(tend);
    const v = m ? Number(m[1].replace(/[dD]/, 'e')) : NaN;
    const unit = m && m[2] ? UNIT[m[2].toLowerCase()] : own;
    if (!(v > 0) || !unit) return tend;
    const secs = v * SECONDS[unit];
    const best = ['a', 'd', 'h', 'min', 's'].find((u) => secs >= SECONDS[u] * (1 - 1e-9)) || 's';
    return `${Number((secs / SECONDS[best]).toPrecision(3)).toLocaleString('en', { maximumSignificantDigits: 3 })} ${best}`;
  }

  /**
   * What a text says of itself without being compiled, a line each: how many
   * species, and reactions and relations; a stirred cell or a column; how
   * long it runs. Counted by its lines, which is how the language writes
   * them: one a line, a # and what follows it a comment.
   */
  function factsOf(text) {
    const count = { SPECIES: 0, REACTIONS: 0, EQUILIBRIUM: 0 };
    const set = {};
    let section = '';
    for (const raw of String(text || '').split(/\r?\n/)) {
      const head = /^\s*<\s*([A-Za-z_]+)(?:\s+[^<>]*)?>\s*(?:#.*)?$/.exec(raw);
      if (head) { section = head[1].toUpperCase(); continue; }
      const code = raw.replace(/(^|\s)#.*$/, '').trim();
      if (!code) continue;
      if (section in count) count[section] += 1;
      const kv = section === 'SETTINGS' ? /^([A-Za-z_]+)\s*=\s*(\S.*)$/.exec(code) : null;
      if (kv) set[kv[1].toUpperCase()] = kv[2].trim();
    }
    const many = (n, one, more) => `${n.toLocaleString('en')} ${n === 1 ? one : more}`;
    const out = [count.SPECIES ? many(count.SPECIES, 'species', 'species') : 'no species'];
    const says = [];
    if (count.REACTIONS) says.push(many(count.REACTIONS, 'reaction', 'reactions'));
    if (count.EQUILIBRIUM) says.push(many(count.EQUILIBRIUM, 'equilibrium', 'equilibria'));
    if (says.length) out.push(says.join(', '));
    // As the compiler's own table has them where the text says nothing: a batch, 20 cells, for 1 second.
    const column = /^transport$/i.test(set.MODE || '');
    out.push(`${column ? `a column of ${set.CELLS || '20'} cells` : 'one stirred cell'}, `
      + howLong(set.TEND || '1', UNIT[(set.TIME_UNIT || 'second').toLowerCase()] || 's'));
    return out;
  }

  /** The name, tidied; with " 2", " 3" ... after it where one of `taken` has it already, capitals aside. */
  function uniqueName(name, taken) {
    const own = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'A model';
    const has = new Set(Array.from(taken || [], (x) => String(x).toLowerCase()));
    if (!has.has(own.toLowerCase())) return own;
    for (let k = 2; ; k += 1) if (!has.has(`${own} ${k}`.toLowerCase())) return `${own} ${k}`;
  }

  /** A file name for each model, from its name: what no system takes in one left out, .rtm at its end, no two the same. */
  function fileNames(models) {
    const used = [];
    return models.map((m) => {
      const clean = String(m.name || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\.rtm$/i, '')
        .replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80).trim();
      const name = uniqueName(clean || 'model', used);
      used.push(name);
      return `${name}.rtm`;
    });
  }

  /** A file's name as a model's: the folders it is in and what it ends in left out. */
  const bareName = (name) => String(name || '').replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '');

  /*
    The comment of the .zip that Save them all... makes. What comes in one stands as it stood in the list (`stood`);
    files that come any other way stand by their names, case 2 before case 10: the order a browser gives a folder's
    files in is the disk's, and says nothing.
  */
  const ALL_SAVED = 'Reactive Transport: your models, as they stood';

  function inOrder(files) {
    const byName = (a, b) => bareName(a.name).localeCompare(bareName(b.name), undefined, { numeric: true });
    return [...files.filter((f) => f.stood), ...files.filter((f) => !f.stood).sort(byName)];
  }

  const DB = 'kvot-rtm-models';
  const STORE = 'models';

  /**
   * The store. Each call answers when the browser has done it: put(models)
   * writes them all or none, and throws where there is no room for them.
   * `idb` is the browser's indexedDB, or a stand-in for it.
   */
  function openStore(idb = typeof indexedDB === 'undefined' ? null : indexedDB) {
    // What is held where the browser keeps nothing.
    const held = new Map();
    let refused = !idb;
    let opening = null;

    function open() {
      if (!opening) {
        opening = new Promise((resolve, reject) => {
          const req = idb.open(DB, 1);
          req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'id' }); };
          req.onsuccess = () => {
            const db = req.result;
            // Another tab of a later page, or the browser clearing the site, asks for it: let go, and opened again when needed.
            db.onversionchange = () => { db.close(); opening = null; };
            db.onclose = () => { opening = null; };
            resolve(db);
          };
          req.onerror = () => reject(req.error);
        });
        opening.catch(() => { opening = null; });
      }
      return opening;
    }

    async function transact(mode, work) {
      const db = await open();
      return new Promise((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const asked = work(t.objectStore(STORE));
        t.oncomplete = () => resolve(asked ? asked.result : undefined);
        t.onabort = () => reject(t.error || new Error('the browser stopped it'));
        t.onerror = () => {};
      });
    }

    const latestFirst = (list) => list.filter((m) => m && typeof m.text === 'string' && typeof m.name === 'string')
      .sort((a, b) => (b.at || 0) - (a.at || 0) || (a.name < b.name ? -1 : 1));

    return {
      /** Every model kept, the latest first. */
      async all() {
        if (!refused) {
          try { return latestFirst(await transact('readonly', (s) => s.getAll())); } catch (e) { refused = true; }
        }
        return latestFirst([...held.values()]);
      },
      async put(models) {
        if (!refused) {
          await transact('readwrite', (s) => { for (const m of models) s.put(m); });
          return;
        }
        for (const m of models) held.set(m.id, m);
      },
      async remove(ids) {
        if (!refused) {
          await transact('readwrite', (s) => { for (const id of ids) s.delete(id); });
          return;
        }
        for (const id of ids) held.delete(id);
      },
      /** Whether what is put here is there the next time the page is opened. */
      keeps: () => !refused,
    };
  }

  return { isModel, factsOf, uniqueName, fileNames, bareName, inOrder, ALL_SAVED, openStore };
}));
