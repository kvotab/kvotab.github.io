/* ==========================================================================
   RTM.HTML: THE LAST BATCH, KEPT IN THIS BROWSER

   A batch over a table of waters may be an hour's work, and a page loaded
   again has neither the table that was opened nor what came of it. The two
   are kept in this browser and offered back on the Batch tab
   (rtm-ui-kept.js). What is here has no page in it:

     pack(table, result)    the two as they are kept: numbers as rows of
                            numbers and texts as one row of bytes, which a
                            browser writes in a moment where a hundred
                            thousand small lists take it seconds. Either may
                            be null. The workbook a table is a sheet of is
                            left out
     unpack(packed)         { table, result } as they were, the result's own
                            table being `table` where the two were one
     sizeOf(table, result)  how many bytes they take, packed; worked out
                            without packing them
     aboutOf(table, result) what is said of the two before they are read:
                            names and counts
     said(about, when)      that as sentences; `when(at)` puts a time in the
                            page's words
     backSaid(about, when)  what is said once it is back
     unkept(why, result, size, most)   what is said where it could not be
                            kept: `why` is 'large', being `size` where
                            `most` is what is kept at most, 'refused' where
                            the browser keeps nothing for the page, 'full'
                            where it has no more room, or the browser's own
                            words
     openStore(idb)         the store:

       last(tab)            what is known of the last one: that of the tab
                            named, else the latest of another; null where
                            there is none
       read(id)             { table, result } of one, null where the browser
                            does not give it back whole
       keep(tab, { at, table, result }, before)   kept as the tab's last, in
                            the place of the one it had, and of that which
                            it had as `before`, its name at an earlier
                            visit: what is known of it. null where it is
                            larger than ROOM, the one before being let go
                            with that: it is the last no more. It throws
                            where the browser keeps nothing for the page
                            (`refused`) or has no room, and what was kept
                            is as it was
       take(id, tab)        one that another tab kept, or this one before it
                            was loaded again, is what the tab has from now
                            on
       forget(id)
       forgetAll()          those of every tab, whatever has been begun with
                            them

   One for each tab of the page, those of the last TABS tabs.

   rtm/tests/test-pqbatch.js runs these in Node, the store on a stand-in.

   One global, RtmPqBatch.
   ========================================================================== */
(function (root, factory) {
  const inNode = typeof module !== 'undefined' && module.exports;
  const api = factory(inNode ? require('./rtm-store.js') : root.RtmStore);
  root.RtmPqBatch = api;
  if (inNode) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function (RtmStore) {
  'use strict';

  const ROOM = 64e6;
  const TABS = 3;

  /* ---------------------------------------------------------------------
     Packed
     --------------------------------------------------------------------- */
  // What stands in a place of a table; END is no place: the row is shorter than the longest.
  const NUMBER = 0;
  const TEXT = 1;
  const EMPTY = 2;           // null
  const MISSING = 3;         // undefined
  const END = 4;
  const kindOf = (x) => (typeof x === 'number' ? NUMBER : x === null ? EMPTY : x === undefined ? MISSING : TEXT);

  /** Texts as one row of bytes with a nought between each two; as they are where one has a nought in it. */
  function packTexts(list) {
    const bytes = new TextEncoder().encode(list.join('\0'));
    let noughts = 0;
    for (let i = 0; i < bytes.length; i++) if (bytes[i] === 0) noughts++;
    return noughts === Math.max(0, list.length - 1) ? { many: list.length, bytes } : { many: list.length, list };
  }
  const textsOf = (t) => (t.list ? [...t.list] : t.many ? new TextDecoder('utf-8', { ignoreBOM: true }).decode(t.bytes).split('\0') : []);

  function packRows(rows) {
    const width = rows.reduce((w, r) => Math.max(w, r.length), 0);
    const kinds = new Uint8Array(rows.length * width).fill(END);
    const texts = [];
    let many = 0;
    rows.forEach((r, i) => {
      for (let k = 0; k < r.length; k++) {
        const kind = kindOf(r[k]);
        kinds[i * width + k] = kind;
        if (kind === NUMBER) many++; else if (kind === TEXT) texts.push(String(r[k]));
      }
    });
    const numbers = new Float64Array(many);
    let at = 0;
    for (const r of rows) for (let k = 0; k < r.length; k++) if (typeof r[k] === 'number') numbers[at++] = r[k];
    return { many: rows.length, width, kinds, numbers, texts: packTexts(texts) };
  }
  function rowsOf({ many, width, kinds, numbers, texts }) {
    const words = textsOf(texts);
    let n = 0;
    let w = 0;
    return Array.from({ length: many }, (_, i) => {
      const row = [];
      for (let k = 0; k < width; k++) {
        const kind = kinds[i * width + k];
        if (kind === END) break;
        row.push(kind === NUMBER ? numbers[n++] : kind === TEXT ? words[w++] : kind === EMPTY ? null : undefined);
      }
      return row;
    });
  }

  const packTable = (t) => t && { name: t.name, sheet: t.sheet || null, columns: [...t.columns], rows: packRows(t.rows) };
  const tableOf = (p) => p && { name: p.name, ...(p.sheet ? { sheet: p.sheet } : {}), columns: [...p.columns], rows: rowsOf(p.rows) };

  /** Each of some texts, or null, as the place it has in a list of those there are; -1 for null. */
  function coded(all) {
    const words = [...new Set(all)].filter((x) => x !== null);
    const place = new Map(words.map((x, i) => [x, i]));
    return { words, at: Int32Array.from(all, (x) => (x === null ? -1 : place.get(x))) };
  }
  const decoded = ({ words, at }, i) => (at[i] < 0 ? null : words[at[i]]);

  /**
    What a batch gave: its runs, each { row, draw, drawn, solid, values, said, lost }, a list each of what they have; the
    values drawn once for the runs that share them, one for each solid; and everything else of it as it is.
  */
  function packResult(v, table) {
    const { runs, source, ...rest } = v;
    const drawn = [];
    const shares = Int32Array.from(runs, (r, i) => {
      if (!r.drawn) return -1;
      if (!i || runs[i - 1].drawn !== r.drawn) drawn.push(r.drawn);
      return drawn.length - 1;
    });
    const has = runs.filter((r) => r.values);
    return {
      rest, own: source && source !== table ? packTable(source) : null, hasTable: !!source,
      runs: {
        many: runs.length,
        row: Int32Array.from(runs, (r) => r.row),
        draw: Int32Array.from(runs, (r) => (r.draw === null || r.draw === undefined ? -1 : r.draw)),
        solid: coded(runs.map((r) => (r.solid === undefined ? null : r.solid))),
        said: coded(runs.map((r) => (r.said === undefined ? null : r.said))),
        ran: Uint8Array.from(runs, (r) => (r.values ? 1 : 0)),
        lost: Int32Array.from(runs.map((r, i) => (r.lost ? i : -1)).filter((i) => i >= 0)),
        shares, drawn: packRows(drawn), values: packRows(has.map((r) => r.values)),
      },
    };
  }
  function resultOf(p, table) {
    const { many, row, draw, solid, said, ran, lost, shares } = p.runs;
    const drawn = rowsOf(p.runs.drawn);
    const values = rowsOf(p.runs.values);
    let at = 0;
    const runs = Array.from({ length: many }, (_, i) => ({ row: row[i], draw: draw[i] < 0 ? null : draw[i], drawn: shares[i] < 0 ? null : drawn[shares[i]],
      solid: decoded(solid, i), values: ran[i] ? values[at++] : null, said: decoded(said, i) }));
    for (const i of lost) runs[i].lost = true;
    return { ...p.rest, runs, source: p.own ? tableOf(p.own) : p.hasTable ? table : null };
  }

  const pack = (table, result) => ({ table: packTable(table), result: result ? packResult(result, table) : null });
  function unpack(packed) {
    const table = tableOf(packed.table);
    return { table, result: packed.result ? resultOf(packed.result, table) : null };
  }

  /* ---- its size ---- */
  function rowsSize(rows) {
    let width = 0;
    let bytes = 0;
    for (const r of rows) {
      if (r.length > width) width = r.length;
      for (let k = 0; k < r.length; k++) {
        const x = r[k];
        // (a text by its letters: those beyond the plain ones take a little more)
        if (typeof x === 'number') bytes += 8; else if (typeof x === 'string') bytes += x.length + 1;
      }
    }
    return bytes + rows.length * width;
  }
  function sizeOf(table, result) {
    let bytes = 1e4 + (table ? rowsSize(table.rows) : 0);
    if (!result) return bytes;
    const { runs, source } = result;
    if (source && source !== table) bytes += rowsSize(source.rows);
    const drawn = runs.filter((r, i) => r.drawn && (!i || runs[i - 1].drawn !== r.drawn)).map((r) => r.drawn);
    bytes += rowsSize(drawn) + rowsSize(runs.filter((r) => r.values).map((r) => r.values)) + 21 * runs.length + 2 * String(result.text || '').length;
    for (const said of new Set(runs.map((r) => r.said))) bytes += 2 * String(said || '').length;
    return bytes;
  }

  /* ---------------------------------------------------------------------
     In words
     --------------------------------------------------------------------- */
  const tableAbout = (t) => t && { name: t.name, sheet: t.sheet || null, rows: t.rows.length };
  function aboutOf(table, result) {
    const own = result && result.source && result.source !== table ? result.source : table;
    return {
      table: tableAbout(table),
      run: result && {
        table: result.source ? tableAbout(own) : { name: result.table, sheet: result.sheet || null, rows: result.asked },
        at: result.at || 0, rows: new Set(result.runs.map((r) => r.row)).size, asked: result.asked, runs: result.runs.length, draws: result.draws || 0,
        random: !!result.random, solids: result.solids ? result.solids.length : 0, stopped: !!result.stopped,
        database: result.database, sum: result.sum || '',
        // The table open is another than the one it ran over.
        apart: !!table && own !== table,
      },
    };
  }

  const count = (n, one) => `${n.toLocaleString('en')} ${n === 1 ? one : `${one}s`}`;
  const nameOf = (t) => `${t.name}${t.sheet ? `, sheet ${t.sheet}` : ''}`;
  function said({ at, table, run }, when) {
    if (!run) return `The last table, opened ${when(at)}: ${nameOf(table)}, ${count(table.rows, 'row')}. No batch was run on it.`;
    const rows = run.random ? `${count(run.draws, 'realisation')} from ${count(run.asked, 'row')} of ${nameOf(run.table)}`
      : `${count(run.rows, 'row')} of ${nameOf(run.table)}${run.draws ? `, ${count(run.draws, 'draw')} each` : ''}`;
    const database = run.sum ? `${run.database}, SHA-256 ${run.sum.slice(0, 12)}` : run.database;
    return `The last batch, ${when(run.at || at)}: ${rows}${run.solids ? `, each with ${count(run.solids, 'solid')}` : ''}${run.stopped ? ', stopped before its end' : ''}; `
      + `the database ${database}.${run.apart ? ` And the table opened after it: ${nameOf(table)}, ${count(table.rows, 'row')}.` : ''}`;
  }

  function backSaid({ at, table, run }, when) {
    if (!run) return `The table opened ${when(at)} is back: ${nameOf(table)}, ${count(table.rows, 'row')}.`;
    return `The batch of ${when(run.at || at)} is back${run.apart ? ', and the table opened after it' : table ? ', and its table' : ''}.`;
  }
  function unkept(why, result, size, most) {
    const it = result ? 'the table and what came out of it' : 'the table';
    const gone = `${result ? 'they are' : 'it is'} not here when the page is loaded again`;
    const start = {
      large: `At most ${most} of a batch is kept in this browser, and ${it} take${result ? '' : 's'} ${size}: ${gone}`,
      refused: `This browser lets the page keep nothing, as in a private window: ${it} ${result ? 'are' : 'is'} not here when the page is loaded again`,
      full: `This browser has no more room for what the page keeps, and ${it} take${result ? '' : 's'} ${size}: ${gone}`,
    }[why] || `${it[0].toUpperCase()}${it.slice(1)} could not be kept in this browser (${why}): ${gone}`;
    return `${start}. ${result ? 'Export has every row.' : 'Open it from its file then.'}`;
  }

  /* ---------------------------------------------------------------------
     The store
     --------------------------------------------------------------------- */
  const DB = 'kvot-rtm-batch';
  // One that was begun and not finished, as when the page was closed in the middle of it, is let go after an hour.
  const HOUR = 3600e3;

  /** `idb` is the browser's indexedDB, or a stand-in for it. */
  function openStore(idb) {
    // What is known of each, which is small, apart from what it holds, which is read when it is asked for.
    const store = RtmStore.open(DB, ['about', 'held'], idb);
    const all = async () => (await store.all('about')).filter((b) => b && b.id && Number.isFinite(b.at)).sort((a, b) => b.at - a.at);
    const drop = async (ids) => { if (ids.length) { await store.remove('about', ids); await store.remove('held', ids); } };
    return {
      async last(tab) {
        const whole = (await all()).filter((b) => b.whole);
        return whole.find((b) => b.tab === tab) || whole[0] || null;
      },
      /** What is kept, one of each of the last tabs: when, and how many bytes it takes. */
      kept: async () => (await all()).filter((b) => b.whole).map(({ at, size }) => ({ at, size })),
      async read(id) {
        const got = await store.get('held', id);
        try { return got && got.packed ? unpack(got.packed) : null; } catch (e) { return null; }
      },
      async keep(tab, { at, table, result }, former = '') {
        const before = await all();
        // A browser that keeps nothing says so as it is read.
        if (!store.keeps()) throw Object.assign(new Error('this browser lets the page keep nothing'), { refused: true });
        const mine = before.filter((b) => b.tab === tab || (former && b.tab === former)).map((b) => b.id);
        const size = sizeOf(table, result);
        if (size > ROOM) { await drop(mine); return null; }
        const one = { id: `${tab}-${at.toString(36)}`, tab, at, size, ...aboutOf(table, result) };
        try {
          await store.put('about', [{ ...one, whole: false }]);
          await store.put('held', [{ id: one.id, packed: pack(table, result) }]);
          await store.put('about', [{ ...one, whole: true }]);
        } catch (e) {
          await drop([one.id]).catch(() => { /* no room for it, and nothing more to be done */ });
          throw e;
        }
        const others = before.filter((b) => !mine.includes(b.id));
        await drop([...mine.filter((id) => id !== one.id), ...others.filter((b) => b.whole).slice(TABS - 1).map((b) => b.id),
          ...others.filter((b) => !b.whole && at - b.at > HOUR).map((b) => b.id)]);
        return one;
      },
      async take(id, tab) {
        const has = await all();
        const one = has.find((b) => b.id === id);
        if (!one) return;
        await store.put('about', [{ ...one, tab }]);
        await drop(has.filter((b) => b.tab === tab && b.id !== id).map((b) => b.id));
      },
      forget: (id) => drop([id]),
      forgetAll: async () => drop((await store.all('about')).map((b) => b.id)),
      keeps: store.keeps,
    };
  }

  return { pack, unpack, sizeOf, aboutOf, said, backSaid, unkept, openStore, ROOM, TABS };
}));
