/* ==========================================================================
   RTM.HTML: ALL OF THE WORK AS ONE FILE, THE RULES

   What the page keeps in the browser -- the text and the settings, the runs,
   the earlier versions, the reader's own models, a batch, databases -- in one
   file that the reader has, and out of it again, in this browser or another.
   The page's side is rtm-ui-work.js; what is here has no page in it.

   THE FILE is a .zip by a name of its own (EXT), so that no browser unpacks
   it as it comes; given its other name any program opens it, and what a
   person can use is in it as it is: the model texts, the databases, and a
   READ ME that says what the rest is. HEAD, which is read first and alone,
   lists it all, with how much there is of each, so that the reader can choose
   before anything large is read.

     isNamed(name)            whether a file's name says it is one
     isOne(comment)           whether a .zip's comment does, whatever it is
                              called
     pack(work, words)        the files of it: [{ path, data, date }], `data`
                              a text or bytes
     readHead(text)           what HEAD says, looked through; it fails where
                              it is none of ours, or of a later page
     files(head, parts)       the paths of what is asked for of it
     unpack(head, got, parts) { now, run, kept, models, versions, aside,
                              batch, databases } of the parts asked for,
                              `got` a Map of the files read, an Error for
                              one that could not be
     crcOf(bytes)             the sum a .zip has of each file in it
     dayOf(at)                2026-12-28

   `work` is what unpack gives, with { at, build, title } of the whole:

     now        { text, file, settings }: the text in the page, its file's
                name, and what is kept of the settings by its keys (KEYS)
     run        { at, text, solver, ms, result }, the last run
     kept       [{ id, at, name, file, text, solver, ms, result }]
     models     [{ id, name, text, at, picture }]
     versions   [{ id, at, title, text, why, change }]
     aside      [{ text, title, at, opened }]
     batch      { at, packed }, as RtmPqBatch packs it
     databases  [{ name, date, bytes }]

   and, of one that was read, `lost`, [{ what, why }], the things in it that
   could not be, and `spare`, [{ at, text }], the texts of runs among those.

   A FILE IS NOT THE PAGE'S OWN STORE: it may be damaged, or be somebody
   else's making. So each thing in it is taken for what it should be and
   nothing more: a number is a number, since the page writes numbers into its
   tables as they stand; a text stands only where a text of the reader's own
   does. And no run brings its model: the page makes that of the run's text
   again, and takes the numbers only where the two agree (sameShape).

   WHAT IS HERE STAYS as a file is opened. What is taken of it, beside what
   there is:

     modelsToAdd(here, theirs, newId)   { add, ids }: those whose text is not
                              here already, by names that are free; `ids`,
                              which model here each of theirs is
     databasesToAdd(here, theirs)       { add, names }, in the same way
     runsToAdd(here, theirs, most)      { add, left, same }: there is room
                              for so many, the latest first, and none of those
                              here goes for one of them; `same`, how many of
                              theirs are here already
     asideToAdd(here, theirs, most)

   freeze(value) and thaw(json, bytes) are how a value with numbers by the
   million is written: as JSON, its rows of numbers as bytes beside it, and
   what JSON has no word for by a name.

   rtm/tests/test-work.js runs these in Node.

   One global, RtmWork.
   ========================================================================== */
(function (root, factory) {
  const inNode = typeof module !== 'undefined' && module.exports;
  const api = factory(inNode ? require('./rtm-library.js') : root.RtmLibrary, inNode ? require('./rtm-databases.js') : root.RtmDatabases);
  root.RtmWork = api;
  if (inNode) module.exports = api;
}(typeof self !== 'undefined' ? self : this, function (RtmLibrary, RtmDatabases) {
  'use strict';

  const EXT = '.rtmwork';
  const TYPE = 'application/x-rtm-work';
  const SAYS = 'Reactive Transport: the work of a page';
  const HEAD = 'work.json';
  const FORMAT = 'kvot-rtm-work';
  const VERSION = 1;

  const isNamed = (name) => String(name || '').toLowerCase().endsWith(EXT);
  const isOne = (comment) => comment === SAYS;

  /** The parts of it that can be asked for by themselves, in the order that they are listed. */
  const PARTS = ['now', 'run', 'kept', 'versions', 'models', 'batch', 'databases'];

  /* ---------------------------------------------------------------------
     The settings: the page's keys in the browser that go along
     --------------------------------------------------------------------- */
  const KEYS = { page: 'kvot-rtm-v1', opened: 'kvot-rtm-opened-v1', phreeqc: 'kvot-rtm-phreeqc-v1', formulas: 'kvot.rtm.formulas' };
  /** Of the page's own, what is of the window it stood in, of the visit, or has been said to the reader: these stay as they are here. */
  const OF_HERE = ['life', 'keptAt', 'alone', 'toldSevenDays', 'sideWidth', 'footHeight', 'seriesHeight'];
  const without = (settings, names) => Object.fromEntries(Object.entries(settings || {}).filter(([name]) => !names.includes(name)));

  /* ---------------------------------------------------------------------
     A value as JSON and bytes
     --------------------------------------------------------------------- */
  const ROWS = { Float64Array, Float32Array, Int32Array, Uint32Array, Int16Array, Uint16Array, Int8Array, Uint8Array };
  // What JSON has no word for is an object with this name in it; a name that begins with the sign has one more of it.
  const SIGN = '$';

  function freeze(value) {
    const rows = [];
    let size = 0;
    const put = (v) => {
      if (typeof v === 'number') return Number.isFinite(v) && !Object.is(v, -0) ? v : { [SIGN]: 'number', is: Object.is(v, -0) ? '-0' : String(v) };
      if (v === undefined) return { [SIGN]: 'undefined' };
      if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
      const kind = Object.prototype.toString.call(v).slice(8, -1);
      if (ROWS[kind]) {
        const at = size;
        rows.push([at, v]);
        size += Math.ceil(v.byteLength / 8) * 8;
        return { [SIGN]: kind, at, many: v.length };
      }
      if (Array.isArray(v)) return Array.from(v, put);
      if (kind !== 'Object') throw new Error(`a ${kind} has no place in a file of work`);
      return Object.fromEntries(Object.entries(v).map(([name, x]) => [name.startsWith(SIGN) ? SIGN + name : name, put(x)]));
    };
    const json = JSON.stringify(put(value));
    const bytes = new Uint8Array(size);
    for (const [at, v] of rows) bytes.set(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), at);
    return { json, bytes };
  }

  function thaw(json, bytes) {
    const get = (v) => {
      if (v === null || typeof v !== 'object') return v;
      if (Array.isArray(v)) return v.map(get);
      if (Object.prototype.hasOwnProperty.call(v, SIGN)) {
        const kind = v[SIGN];
        if (kind === 'undefined') return undefined;
        if (kind === 'number') return Number(v.is);
        const Row = Object.prototype.hasOwnProperty.call(ROWS, kind) ? ROWS[kind] : null;
        const end = Row ? v.at + v.many * Row.BYTES_PER_ELEMENT : NaN;
        if (!isCount(v.at) || !isCount(v.many) || !(end <= bytes.length)) throw new Error('the numbers of it are not all there');
        // (A copy: what is kept of it keeps none of the rest.)
        return new Row(bytes.slice(v.at, end).buffer);
      }
      return Object.fromEntries(Object.entries(v).filter(([name]) => name !== '__proto__').map(([name, x]) => [name.startsWith(SIGN) ? name.slice(1) : name, get(x)]));
    };
    return get(JSON.parse(json));
  }

  /* ---------------------------------------------------------------------
     What is taken for what
     --------------------------------------------------------------------- */
  const isCount = (v) => Number.isInteger(v) && v >= 0;
  const isText = (v) => typeof v === 'string';
  const isTime = (v) => Number.isFinite(v) && v >= 0 && v < 8.64e15;
  const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v);
  const textOr = (v, otherwise = '', most = 300) => (isText(v) ? v.slice(0, most) : otherwise);

  /** Where in a value a text stands that is not under one of `names`, or in a list there: '' where none does. */
  function strayText(value, names, name = '') {
    if (isText(value)) return names.has(name) ? '' : name || 'it';
    if (!value || typeof value !== 'object' || ArrayBuffer.isView(value)) return '';
    if (Array.isArray(value)) {
      for (const x of value) { const at = strayText(x, names, name); if (at) return at; }
      return '';
    }
    for (const [own, x] of Object.entries(value)) { const at = strayText(x, names, own); if (at) return at; }
    return '';
  }
  const names = (text) => new Set(text.split(' '));
  // Of a run: names out of the model's text, the solver's own words, and which of a few things something is.
  const RUN_TEXTS = names('kind what why name of species element cause by error per without lu ordering solver stoppedBy');
  // `from` says of the method and the tolerances where each is from, and has the names of the numbers themselves.
  const SOLVER_TEXTS = names('method matrix norm jacobianMode');
  const FROM = ['panel', 'text', ''];
  const BATCH_TEXTS = names('head names table sheet name columns solids el col dist version database sum text rowsSpec said rows waters realisations uncertain draws seed list words');

  function refuse(why) { throw new Error(why); }

  function solverOf(v) {
    if (!isPlain(v)) refuse('its settings are missing');
    const { from, ...rest } = v;
    if (strayText(rest, SOLVER_TEXTS)) refuse('a setting of it is no number');
    return { ...rest, from: Object.fromEntries(['method', 'rtol', 'atol'].map((key) => [key, from && FROM.includes(from[key]) ? from[key] : ''])) };
  }

  /** What there is of a run but its model, and the shape that has to have. */
  const RESULT = ['t', 'states', 'between', 'temps', 'besides', 'n', 'width', 'stats', 'heldDrift', 'asHeld', 'account', 'events', 'seconds', 'ended'];
  const SHAPE = ['fracture', 'stride', 'cells', 'nspecies'];
  const shapeOf = (model) => ({ ...Object.fromEntries(SHAPE.map((what) => [what, model[what]])), species: [...model.species] });
  /** Whether a model is the one that a run was of, as far as its numbers go. */
  const sameShape = (model, shape) => SHAPE.every((what) => model[what] === shape[what]) && model.species.join('\n') === shape.species.join('\n');

  const resultFor = (result) => ({ ...Object.fromEntries(RESULT.filter((what) => result[what] !== undefined).map((what) => [what, result[what]])), shape: shapeOf(result.model) });
  function resultOf(v) {
    if (!isPlain(v)) refuse('there is nothing of it');
    const { shape } = v;
    if (!isPlain(shape) || !SHAPE.every((what) => isCount(shape[what])) || !Array.isArray(shape.species) || !shape.species.every(isText)) refuse('it does not say what it is of');
    const { t, states, n, width, between = null, temps = null } = v;
    const row = (x, Row, many) => x instanceof Row && x.length === many;
    if (!(n >= 1) || width !== shape.cells * shape.nspecies || shape.species.length !== shape.nspecies || !row(t, Float64Array, n) || !row(states, Float64Array, n * width)
      || (between && !row(between, Uint8Array, n)) || (temps && !(temps instanceof Float64Array))) refuse('its numbers are not all there');
    for (let i = 0; i < n; i++) if (!Number.isFinite(t[i]) || (i && t[i] < t[i - 1])) refuse('its times are not in order');
    const rest = Object.fromEntries(Object.entries(v).filter(([what]) => RESULT.includes(what)));
    const stray = strayText(rest, RUN_TEXTS);
    if (stray) refuse(`its “${stray.slice(0, 40)}” is no number`);
    return { result: { ...rest, between, temps, stats: isPlain(v.stats) ? v.stats : {}, events: Array.isArray(v.events) ? v.events : [], account: isPlain(v.account) ? v.account : null }, shape };
  }

  /** Rows of a table as RtmPqBatch packs them: as many of each kind as it says. */
  function fitRows(p) {
    if (!isPlain(p) || !isCount(p.many) || !isCount(p.width) || p.many > 1e7 || !(p.kinds instanceof Uint8Array) || p.kinds.length !== p.many * p.width
      || !(p.numbers instanceof Float64Array) || !isPlain(p.texts) || !isCount(p.texts.many) || !(p.texts.bytes instanceof Uint8Array || Array.isArray(p.texts.list))) refuse('its table is not all there');
  }
  const fitTable = (t) => { if (!isPlain(t) || !isText(t.name) || !(t.sheet === null || isText(t.sheet)) || !Array.isArray(t.columns) || !t.columns.every(isText)) refuse('its table is not all there'); fitRows(t.rows); };
  const BATCH_FLAGS = ['random', 'stopped'];
  function batchOf(packed) {
    if (!isPlain(packed)) refuse('there is nothing of it');
    const { table = null, result = null } = packed;
    if (!table && !result) refuse('there is nothing of it');
    if (table) fitTable(table);
    if (result) {
      const { rest, runs, own } = result;
      if (own) fitTable(own);
      if (!isPlain(rest) || !isPlain(runs) || !isCount(runs.many) || !Array.isArray(rest.head) || !Array.isArray(rest.names) || !isPlain(runs.solid) || !isPlain(runs.said)) refuse('what came of it is not all there');
      for (const row of [runs.row, runs.draw, runs.shares, runs.solid.at, runs.said.at]) if (!(row instanceof Int32Array) || row.length !== runs.many) refuse('what came of it is not all there');
      if (!(runs.ran instanceof Uint8Array) || runs.ran.length !== runs.many || !(runs.lost instanceof Int32Array)) refuse('what came of it is not all there');
      fitRows(runs.drawn);
      fitRows(runs.values);
      const { settings, asked, draws, seed, uncertain, seconds, at, ...others } = rest;
      const stray = strayText(others, BATCH_TEXTS) || strayText(uncertain, names('name dist'))
        || (['asked', 'draws', 'seed', 'seconds', 'at'].find((what) => rest[what] !== null && rest[what] !== undefined && typeof rest[what] !== 'number'))
        || BATCH_FLAGS.find((what) => rest[what] !== undefined && typeof rest[what] !== 'boolean')
        || (settings && Object.keys(settings).find((what) => !isText(settings[what])));
      if (stray) refuse(`its “${stray.slice(0, 40)}” is not what it should be`);
    }
    return { table, result };
  }

  /** What the text is compared with, as it was opened: of a file, and so of any page's making. */
  function openedOf(o) {
    if (!isPlain(o) || !isText(o.text) || !isText(o.kind)) return null;
    const origins = Array.isArray(o.origins) ? o.origins.filter((x) => isPlain(x) && isText(x.file) && isCount(x.line) && isCount(x.at)).map(({ file, line, at }) => ({ file, line, at })) : null;
    return { text: o.text, kind: o.kind.slice(0, 20), name: textOr(o.name), at: isTime(o.at) ? o.at : 0, origins, mine: isText(o.mine) ? o.mine : null };
  }

  /* ---------------------------------------------------------------------
     The files of it
     --------------------------------------------------------------------- */
  const two = (n) => String(n).padStart(2, '0');
  const dayOf = (at) => { const d = new Date(at); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
  /** Each thing's file, by its name and with its number, so that they stand in their order and no two are the same. */
  const named = (list, folder, what, ext) => {
    const files = RtmLibrary.fileNames(list.map((x) => ({ name: what(x) })));
    const digits = String(list.length).length;
    return files.map((name, i) => `${folder}/${String(i + 1).padStart(digits, '0')} ${name.replace(/\.rtm$/, '')}${ext}`);
  };

  const README = (at) => `Work in Reactive Transport, https://kvotab.se/rtm.html, saved ${dayOf(at)}.

Open it there: Open..., on the Model tab, or drop it on the page. It says what
it holds, and you choose what to take of it.

It is a .zip file by a name of its own, ${EXT}. Called .zip, any program that
unpacks those opens it:

  model.rtm        the model text in the page
  models           the models that were kept in the page
  versions         earlier versions of the texts
  put aside        the last texts that another took the place of
  runs             the runs: the text of each, and its numbers in a form that
                   the page reads
  databases        databases for PHREEQC
  ${HEAD}        what there is, and settings.json the settings, for the page

A model text is plain text, whatever it is called.
`;

  function pack(work) {
    const { at, build = '', title = '' } = work;
    const files = [];
    const put = (path, data, date = at) => { files.push({ path, data, date }); return path; };
    const head = { format: FORMAT, version: VERSION, at, build, title };
    put('READ ME.txt', README(at));
    const frozen = (value, path, date) => {
      const { json, bytes } = freeze(value);
      put(`${path}.json`, json, date);
      if (bytes.length) put(`${path}.bin`, bytes, date);
      return { data: path, size: json.length + bytes.length, rows: bytes.length };
    };
    if (work.now) {
      const { text, file, settings } = work.now;
      const keys = { ...settings, ...(settings.page ? { page: without(settings.page, [...OF_HERE, 'text']) } : {}), ...(settings.opened ? { opened: without(settings.opened, OF_HERE) } : {}) };
      const json = JSON.stringify(keys);
      head.now = { text: put('model.rtm', text), file: file || '', settings: put('settings.json', json), size: text.length + json.length };
    }
    const runIn = ({ text, solver, result, ...about }, path) => ({ ...about, text: put(`${path}.rtm`, text, about.at), ...frozen({ solver, result: resultFor(result) }, path, about.at) });
    if (work.run) head.run = runIn(work.run, 'runs/last');
    const list = (what, folder, name, ext, of) => {
      const all = work[what] || [];
      if (!all.length) return;
      const paths = named(all, folder, name, ext);
      head[what] = all.map((x, i) => of(x, paths[i]));
    };
    list('kept', 'runs', (k) => k.name || `kept ${dayOf(k.at)}`, '', (k, path) => runIn(k, path));
    list('models', 'models', (m) => m.name, '.rtm', ({ text, ...m }, path) => ({ ...m, text: put(path, text, m.at), size: text.length }));
    list('versions', 'versions', (v) => `${dayOf(v.at)} ${v.title}`, '.rtm', ({ text, ...v }, path) => ({ ...v, text: put(path, text, v.at), size: text.length }));
    list('aside', 'put aside', (x) => x.title, '.rtm', ({ text, ...x }, path) => ({ ...x, text: put(path, text, x.at), size: text.length }));
    if (work.batch) head.batch = { at: work.batch.at, ...frozen(work.batch.packed, 'batch', work.batch.at) };
    // A database by its own name, which PHREEQC's files are known by: in a folder of its own where two would be one on some disks.
    if (work.databases && work.databases.length) {
      const taken = new Set();
      head.databases = work.databases.map(({ name, date, bytes }, i) => {
        const plain = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/^[. ]+|[. ]+$/g, '') || 'database';
        const own = taken.has(plain.toLowerCase()) ? `${i + 1}/${plain}` : plain;
        taken.add(plain.toLowerCase());
        return { name, date: date || null, size: bytes.length, file: put(`databases/${own}`, bytes, date || at) };
      });
    }
    files.splice(1, 0, { path: HEAD, data: JSON.stringify(head, null, 1), date: at });
    return files;
  }

  /* ---------------------------------------------------------------------
     Read again
     --------------------------------------------------------------------- */
  const NOT_OURS = 'it is no file of work from this page';
  function readHead(text) {
    let head;
    try { head = JSON.parse(text); } catch (e) { refuse('it is damaged: what there is in it cannot be read'); }
    if (!isPlain(head) || head.format !== FORMAT || !isCount(head.version)) refuse(NOT_OURS);
    if (head.version > VERSION) refuse('it was saved by a later version of the page: load the page again to have that, and open it then');
    const fits = (x) => isPlain(x) && isCount(x.size) && (isTime(x.at) || x.at === undefined);
    const many = (list, ok) => (Array.isArray(list) ? list.filter((x) => fits(x) && ok(x)) : []);
    const isRun = (r) => fits(r) && isTime(r.at) && isText(r.text) && isText(r.data);
    const runAbout = (r) => ({ at: r.at, ms: Number.isFinite(r.ms) ? r.ms : 0, name: textOr(r.name), file: textOr(r.file), text: r.text, data: r.data, rows: isCount(r.rows) ? r.rows : 0, size: r.size });
    return {
      at: isTime(head.at) ? head.at : 0, build: textOr(head.build, '', 40), title: textOr(head.title),
      now: fits(head.now) && isText(head.now.text) && isText(head.now.settings) ? { text: head.now.text, file: textOr(head.now.file), settings: head.now.settings, size: head.now.size } : null,
      run: isRun(head.run) ? runAbout(head.run) : null,
      kept: many(head.kept, (k) => isRun(k) && isText(k.id)).map((k) => ({ ...runAbout(k), id: k.id.slice(0, 80) })),
      models: many(head.models, (m) => isText(m.name) && isText(m.text)).map((m) => ({ id: textOr(m.id, '', 80), name: textOr(m.name), at: isTime(m.at) ? m.at : 0, picture: isPicture(m.picture) ? m.picture : '', text: m.text, size: m.size })),
      versions: many(head.versions, (v) => isTime(v.at) && isText(v.text)).map((v) => ({ id: textOr(v.id, '', 80), at: v.at, title: textOr(v.title), why: textOr(v.why, '', 20), change: textOr(v.change), text: v.text, size: v.size })),
      aside: many(head.aside, (x) => isTime(x.at) && isText(x.text)).map((x) => ({ at: x.at, title: textOr(x.title), opened: openedOf(x.opened), text: x.text, size: x.size })),
      batch: fits(head.batch) && isTime(head.batch.at) && isText(head.batch.data) ? { at: head.batch.at, data: head.batch.data, rows: isCount(head.batch.rows) ? head.batch.rows : 0, size: head.batch.size } : null,
      databases: many(head.databases, (d) => isText(d.name) && d.name !== '' && isText(d.file)).map((d) => ({ name: textOr(d.name, '', 120), date: isTime(d.date) ? d.date : null, file: d.file, size: d.size })),
    };
  }
  const isPicture = (v) => isText(v) && v.length < 2e5 && /^data:image\/(?:png|jpeg|webp|svg\+xml)[;,][^"<>\\]*$/.test(v);

  /** The versions and the texts that were put aside are one part to the reader. */
  const lists = (part) => (part === 'versions' ? ['versions', 'aside'] : [part]);
  /** What a file holds of a part: its things, a list whatever they are. */
  const things = (head, part) => lists(part).flatMap((what) => head[what] || []);
  const sizeOf = (head, part) => things(head, part).reduce((sum, x) => sum + x.size, 0);

  const dataOf = (x) => [`${x.data}.json`, ...(x.rows ? [`${x.data}.bin`] : [])];
  function files(head, parts) {
    const out = [];
    for (const part of parts) {
      for (const x of things(head, part)) {
        if (x.text) out.push(x.text);
        if (x.settings) out.push(x.settings);
        if (x.data) out.push(...dataOf(x));
        if (x.file && part === 'databases') out.push(x.file);
      }
    }
    return [...new Set(out)];
  }

  /**
   * The parts asked for of it. A thing that cannot be read does not take the rest with it: `lost`, of each what it is and
   * why. Only the text of a run that cannot is there, among the versions: it gives the run again.
   */
  function unpack(head, got, parts) {
    const words = new TextDecoder('utf-8');
    const lost = [];
    const bytes = (path) => { const x = got.get(path); if (x instanceof Error) throw x; return x || refuse('it is not in the file'); };
    const text = (path) => words.decode(bytes(path));
    const frozen = (x) => thaw(text(`${x.data}.json`), x.rows ? bytes(`${x.data}.bin`) : new Uint8Array(0));
    const tried = (what, work, otherwise = null) => { try { return work(); } catch (e) { lost.push({ what, why: e.message }); return otherwise; } };
    const each = (part, what, work) => (parts.includes(part) ? things({ [what]: head[what] }, what === 'aside' ? 'aside' : what).map((x) => tried(what, () => work(x))).filter(Boolean) : []);
    const spare = [];
    const runOf = (x) => {
      const { data, rows, size, text: path, ...about } = x;
      const own = text(path);
      try {
        const { solver, result } = frozen(x);
        return { ...about, text: own, solver: solverOf(solver), ...resultOf(result) };
      } catch (e) {
        spare.push({ at: about.at, text: own });
        throw e;
      }
    };
    const plain = ({ size, text: path, ...about }) => ({ ...about, text: text(path) });
    const out = {
      now: head.now && parts.includes('now') ? tried('now', () => {
        const settings = JSON.parse(text(head.now.settings));
        if (!isPlain(settings)) refuse('the settings are not all there');
        const own = text(head.now.text);
        if (!own.trim()) refuse('there is no text');
        return { text: own, file: head.now.file, settings: {
          page: isPlain(settings.page) ? without(settings.page, [...OF_HERE, 'text']) : {},
          opened: openedOf(settings.opened),
          phreeqc: isPlain(settings.phreeqc) ? settings.phreeqc : null,
          formulas: settings.formulas === 'on' || settings.formulas === 'off' ? settings.formulas : null,
        } };
      }) : null,
      run: head.run && parts.includes('run') ? tried('run', () => runOf(head.run)) : null,
      kept: each('kept', 'kept', runOf),
      models: each('models', 'models', plain),
      versions: each('versions', 'versions', plain),
      aside: each('versions', 'aside', plain),
      batch: head.batch && parts.includes('batch') ? tried('batch', () => ({ at: head.batch.at, packed: batchOf(frozen(head.batch)) })) : null,
      databases: each('databases', 'databases', ({ name, date, file }) => ({ name, date, bytes: bytes(file) })),
    };
    return { ...out, spare, lost };
  }

  /* ---- the sum of a .zip, by which a file that has been damaged on its way is known ---- */
  let table = null;
  function crcOf(bytes) {
    if (!table) table = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  /* ---------------------------------------------------------------------
     Beside what is here
     --------------------------------------------------------------------- */
  function modelsToAdd(here, theirs, newId) {
    const byText = new Map(here.map((m) => [m.text, m.id]));
    const taken = here.map((m) => m.name);
    const ids = new Map();
    const add = [];
    for (const m of theirs) {
      if (!byText.has(m.text)) {
        // (By its own id where that is free: opened twice, it is the same one.)
        const id = m.id && ![...here, ...add].some((x) => x.id === m.id) ? m.id : newId();
        const name = RtmLibrary.uniqueName(m.name, taken);
        taken.push(name);
        byText.set(m.text, id);
        add.push({ id, name, text: m.text, at: m.at, picture: m.picture });
      }
      if (m.id) ids.set(m.id, byText.get(m.text));
    }
    return { add, ids };
  }

  /** `here` as RtmDatabases lists them. Of two with one name and not the same bytes the file's has a number: thermo 2.dat. */
  function databasesToAdd(here, theirs) {
    const all = here.map(({ name, sum }) => ({ name, sum }));
    const called = new Map();
    const add = [];
    for (const d of theirs) {
      const sum = RtmDatabases.sumOf(d.bytes);
      const same = all.find((x) => x.sum === sum && x.name === d.name) || all.find((x) => x.sum === sum);
      let name = same && same.name;
      if (!same) {
        const [, stem, ext] = /^(.*?)(\.[^.]*)?$/.exec(d.name);
        name = d.name;
        for (let k = 2; all.some((x) => x.name.toLowerCase() === name.toLowerCase()); k += 1) name = `${stem} ${k}${ext || ''}`;
        all.push({ name, sum });
        add.push({ name, date: d.date, bytes: d.bytes });
      }
      called.set(d.name, name);
    }
    return { add, names: called };
  }

  function runsToAdd(here, theirs, most) {
    const has = new Set(here.map((k) => k.id));
    const fresh = theirs.filter((k) => !has.has(k.id)).sort((a, b) => b.at - a.at);
    const room = Math.max(0, most - here.length);
    return { add: fresh.slice(0, room), left: fresh.slice(room), same: theirs.length - fresh.length };
  }

  function asideToAdd(here, theirs, most) {
    const has = new Set(here.map((x) => x.text));
    const fresh = theirs.filter((x) => !has.has(x.text) && has.add(x.text)).sort((a, b) => b.at - a.at);
    return fresh.slice(0, Math.max(0, most - here.length));
  }

  return { EXT, TYPE, SAYS, HEAD, VERSION, PARTS, KEYS, OF_HERE, isNamed, isOne, dayOf, freeze, thaw, pack, readHead, things, sizeOf, files, unpack, crcOf, sameShape, openedOf,
    modelsToAdd, databasesToAdd, runsToAdd, asideToAdd };
}));
