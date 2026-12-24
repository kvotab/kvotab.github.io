/* ==========================================================================
   SKB QC SUMMARY: the model

   What the rows read add up to: the parameters and what deserves a look among
   them, the exports traced back to their rows and compared with what stands
   there now, the input sets and the calculation cases. All of it is worked out
   anew whenever files arrive or go (rebuildAll). Nothing here touches the
   page.
   ========================================================================== */
'use strict';
/* eslint-disable no-unused-vars */

/* ---- Rows ------------------------------------------------------------------------ */
/*
  A row as the page keeps it: the reader's record, with what is asked of it
  time and again worked out once. Texts are kept once each, however many rows
  they stand in: a reference of 170 letters can stand in a thousand of them.
*/
const texts = new Map();
const once = (s) => { if (typeof s !== 'string' || !s) return s; const known = texts.get(s); if (known !== undefined) return known; texts.set(s, s); return s; };
function asRow(record) {
  const path = once(record.path), sheet = once(record.sheet), id = once(record.id);
  const name = normalize(id);
  return {
    i: -1, key: name ? once(`${path}\u0000${name}`) : '', label: once(statusLabel(record.status)), who: once(display(record.reviewer)), sheetKey: once(`${path} › ${sheet}`),
    folder: once(record.folder), file: once(record.file), path, sheet, row: record.row,
    id, reviewer: once(record.reviewer), comment: once(record.comment), status: once(record.status),
    value: once(record.value ?? ''), unit: once(record.unit ?? ''), time: record.time ?? '', type: once(record.type ?? ''), group: once(record.group ?? ''),
    information: once(record.information ?? ''), reference: once(record.reference ?? ''), note: once(record.note ?? ''),
    dist: record.dist ?? null, rest: record.rest ? record.rest.map(once) : null,
  };
}

/* ---- Parameters -------------------------------------------------------------------- */
/*
  A parameter, not a row, is the unit of QC work: an ID in a workbook. An ID
  repeats in a sheet because it is a time series - the area of a lake at
  sixty time points is one parameter, and reviewing it is one job rather than
  sixty. The same ID in another workbook is another parameter: a variant's
  workbook gives its own value for it, which the variant's input set takes
  in place of the common one, and that value is reviewed in its own right.

  A parameter takes the status of its rows when they agree and Mixed when
  they do not, so a disagreement is visible rather than averaged away. It
  counts as approved only when every row carries an OK status - which is not
  the same as its label, since a parameter approved at PSAR in one row and
  FSAR in another is approved and Mixed at once.
*/
function parameterIndex(data) {
  const byKey = new Map();
  for (const r of data) {
    if (!r.key) continue;
    let e = byKey.get(r.key);
    if (!e) { e = { id: String(r.id).trim(), key: r.key, path: r.path, file: r.file, folder: r.folder, rows: 0, at: [], labels: new Set(), statuses: new Set(), reviewers: new Set(), named: new Set(), sheets: new Set(), blankStatus: 0, blankReviewer: 0 }; byKey.set(r.key, e); }
    e.rows++;
    e.at.push(r.i);
    e.labels.add(r.label);
    if (r.label === BLANK) e.blankStatus++; else e.statuses.add(r.label);
    e.reviewers.add(r.who);
    if (r.who === BLANK) e.blankReviewer++; else e.named.add(r.who);
    e.sheets.add(r.sheet);
  }
  for (const e of byKey.values()) {
    e.status = e.labels.size === 1 ? e.labels.values().next().value : MIXED;
    e.approved = !e.blankStatus && e.statuses.size > 0 && [...e.statuses].every(isApproved);
    e.why = [];
    if (e.labels.size > 1) e.why.push('rows disagree on status');
    else if (e.status === BLANK) e.why.push('no status');
    for (const s of e.statuses) if (!isKnownStatus(s)) { const meant = likelyStatus(s); e.why.push(`status “${s}” is not one of the list${meant ? `: ${meant}?` : ''}`); }
    if (e.named.size > 1) e.why.push(`${e.named.size} reviewers`);
    if (!e.named.size) e.why.push('no reviewer');
    else if (e.blankReviewer) e.why.push('rows without a reviewer');
    e.flagged = e.why.length > 0;
  }
  return byKey;
}

/* A parameter's time points or values in the order of its rows: [time, value], the time '' where there is none. */
const pointsOf = (e) => e.points ??= e.at.map((i) => [rows[i].time, rows[i].value]);
const isSeries = (e) => pointsOf(e).some(([t]) => !isBlank(t));
/* What a parameter says, as a list shows it: its one value, or how many there are and what they run over. */
function summaryOf(e) {
  if (e.summary) return e.summary;
  const points = pointsOf(e), series = isSeries(e), first = rows[e.at[0]];
  const out = { series, n: points.length, unit: '', type: '', dist: null, value: '', from: null, to: null, lo: null, hi: null, same: true };
  for (const i of e.at) { const r = rows[i]; if (!out.unit) out.unit = r.unit; if (!out.type) out.type = r.type; if (!out.dist) out.dist = r.dist; }
  out.value = first.value;
  for (const [t, v] of points) {
    if (out.same && !sameValue(v, first.value)) out.same = false;
    const x = asNumber(t), y = asNumber(v);
    if (Number.isFinite(x)) { if (out.from === null || x < out.from) out.from = x; if (out.to === null || x > out.to) out.to = x; }
    if (Number.isFinite(y)) { if (out.lo === null || y < out.lo) out.lo = y; if (out.hi === null || y > out.hi) out.hi = y; }
  }
  return (e.summary = out);
}
/* The value to sort by: the one there is, or the largest of a series. */
const sortValue = (e) => { const s = summaryOf(e), v = asNumber(s.value); return s.series || s.n > 1 ? s.hi ?? NaN : v; };
/* The first text a parameter's rows give under a heading, and whether they give more than one. */
function wordsOf(e, key) {
  const seen = new Set();
  for (const i of e.at) { const v = rows[i][key]; if (!isBlank(v)) seen.add(String(v).trim()); }
  return [...seen];
}

/* ---- The files behind an export ------------------------------------------------------ */
/*
  The workbook read that an export's source is. An export names its sources
  by the path they had where it was made, such as
  /Users/someone/data/excel/base_case/x.xlsx; what counts is
  the part below the folder called excel, base_case/x.xlsx, which
  the workbook read must end with, whatever the folder above it is called
  here. Of several, the one in a folder called excel is taken, then the
  shortest path. A source outside an excel folder must end the same as the
  workbook read, as a whole.
*/
function workbookMatcher() {
  const byName = new Map();
  for (const p of new Set(loadedFiles)) { const k = nameOf(p).toLowerCase(); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(p); }
  const cache = new Map();
  return (file) => {
    if (cache.has(file)) return cache.get(file);
    const lower = file.toLowerCase();
    const at = lower.lastIndexOf('/excel/');
    const tail = at >= 0 ? lower.slice(at + 7) : null;
    const found = (byName.get(nameOf(lower)) || []).filter((p) => {
      const q = p.toLowerCase();
      return tail != null ? q === tail || q.endsWith('/' + tail) : lower === q || lower.endsWith('/' + q);
    });
    const rank = (p) => (tail != null && (p.toLowerCase() === 'excel/' + tail || p.toLowerCase().endsWith('/excel/' + tail)) ? 0 : 1);
    found.sort((a, b) => rank(a) - rank(b) || a.length - b.length);
    cache.set(file, found[0] ?? null);
    return found[0] ?? null;
  };
}
/* The calculation-case code keeps source workbooks in a folder called excel; a
   value from anywhere else came from raw data. */
const inExcelFolder = (file) => /(^|\/)excel\//i.test(file);
/* An export's ID is the source ID with the sheet's name before it (unless
   data.toml says otherwise), and a double dot in the source ID is one dot.
   The exports share most of their IDs, so each is worked out once. */
const sourceKeys = new Map();
function sourceIdKey(id) {
  let key = sourceKeys.get(id);
  if (key === undefined) { key = normalize(id).replace(/\.\./g, '.'); sourceKeys.set(id, key); }
  return key;
}

/*
  Raw data are reviewed too, delivery by delivery: a register among the source
  workbooks has a row for each, whose ID is the delivery's folder and file
  with a dot between them, HYDRO.run4 or WELL.fractions.xlsx. A raw file is
  the delivery its path ends in, as a file or as a folder with the file in it.
  Where an export names no file, the data file it was linked from does, whose
  raw_path and file_name in data.toml say where the delivery lies.
*/
function deliveryFinder() {
  const byKey = new Map();
  for (const r of rows) {
    const key = sourceIdKey(r.id);
    if (key.indexOf('.') < 0) continue;
    const list = byKey.get(key);
    if (list) list.push(r.i); else byKey.set(key, [r.i]);
  }
  const bare = (name) => name.replace(/\.[a-z0-9]{1,5}$/, '');
  const byPath = (file) => {
    const parts = sourceIdKey(file).split('/').filter(Boolean);
    for (let end = parts.length; end > Math.max(0, parts.length - 4); end--) {
      for (let from = Math.max(0, end - 4); from <= end - 2; from++) {
        const run = parts.slice(from, end);
        const at = byKey.get(run.join('.')) ?? byKey.get([...run.slice(0, -1), bare(run[run.length - 1])].join('.'));
        if (at) return at;
      }
    }
    return byKey.get(parts[parts.length - 1] ?? '') ?? null;
  };
  /* A data file of data.toml with raw data: its raw_path and file_name, or its raw_path and its own name. */
  const idOf = (src) => { const raw = String(src.raw).replace(/^\/+|\/+$/g, '').replace(/\//g, '.'); return src.entry?.file_name != null ? raw : `${raw}.${src.name}`; };
  const bySource = (src) => (src && src.raw ? { id: idOf(src), at: byKey.get(sourceIdKey(idOf(src))) ?? null } : null);
  const byLinked = (linked) => {
    const name = nameOf(linked.replace(/\\/g, '/')).replace(/\.h5$/i, '').replace(/_v\d+$/i, '');
    let named = null;
    for (const config of cases?.configs || []) {
      if (!config.data) continue;
      const found = bySource(cases.model.dataSource(config.data.defs, name));
      if (found?.at) return found;
      named ??= found;
    }
    return named;
  };
  return { byPath, bySource, byLinked };
}

/* ---- All of it --------------------------------------------------------------------------- */
function rebuildAll() {
  const n = rows.length;
  const bySheet = new Map(), byParamId = new Map(), sheetOf = new Array(n);
  for (let i = 0; i < n; i++) {
    const r = rows[i];
    r.i = i;
    const id = sheetId(r.path, r.sheet);
    let s = bySheet.get(id);
    if (!s) { s = { rowAt: new Map(), byId: new Map(), has: new Set(sheetInfo.get(id)?.has || []) }; bySheet.set(id, s); }
    s.rowAt.set(r.row, i);
    const key = sourceIdKey(r.id), list = s.byId.get(key);
    if (list) list.push(i); else s.byId.set(key, [i]);
    sheetOf[i] = s;
  }
  const whole = parameterIndex(rows), params = [...whole.values()], paramOf = new Int32Array(n).fill(-1);
  params.forEach((e, p) => {
    e.p = p;
    for (const i of e.at) paramOf[i] = p;
    const id = normalize(e.id), list = byParamId.get(id);
    if (list) list.push(e); else byParamId.set(id, [e]);
  });
  model = { bySheet, sheetOf, byParamId, params, paramOf, whole, members: new Map(), booksUsedBy: new Map(), checks: null, deliveries: null };
  rebuildCases();
  model.deliveries = deliveryFinder();
  traceExports();
}

/*
  Each value of an export, back to its row, by its ID in the sheet the export
  names:
  - an ID on one row is that row;
  - a time point of a time series is the next of the ID's rows: a series is
    exported a point at a time in the order of its rows, and the row the
    export gives a point is its place among the sheet's time series, not its
    row;
  - a value without a time on several rows is the row the export names, when
    that row holds the ID, and otherwise the last of them, the one the
    import kept.
  What cannot be traced is counted by why: raw data with no row in the
  register of deliveries, a workbook that was not read, a sheet without the QC
  columns, or an ID no longer in its sheet.

  A value traced is then compared with what its row says now. One that differs
  makes the export out of date.
*/
function traceExports() {
  const match = workbookMatcher(), qcSheets = new Set(validSheets);
  for (const e of exportFiles) {
    const t = { traced: 0, delivered: 0, notFound: 0, noQc: 0, missing: 0, raw: 0, none: 0, changed: 0, shifted: 0, units: 0, sources: [], workbooks: new Map() };
    const hits = new Set();
    for (const src of e.sources) {
      const s = { file: src.file, values: src.values, linked: src.linked, kind: '', workbook: null, traced: 0, notFound: 0, noQc: 0, delivered: 0, deliveries: [], changes: [], shifts: [], units: [], src };
      t.sources.push(s);
      src.hit = null;
      const wb = src.workbook ? match(src.file) : null;
      if (!wb) {
        s.kind = !src.file ? 'none' : src.workbook && inExcelFolder(src.file) ? 'missing' : 'raw';
        if (s.kind !== 'missing') findDeliveries(src, s);
        for (const d of s.deliveries) for (const i of d.at || []) { hits.add(i); const p = rows[i].path; if (!t.workbooks.has(p)) t.workbooks.set(p, 0); }
        t.delivered += s.delivered;
        t[s.kind] += src.values - s.delivered;
        continue;
      }
      s.kind = 'traced'; s.workbook = wb;
      const seen = new Map(), hit = src.hit = new Int32Array(src.row.length).fill(-1);
      const sheets = e.sheetTable.map((name) => { const id = sheetId(wb, name); return qcSheets.has(id) ? { index: model.bySheet.get(id) || { byId: new Map(), rowAt: new Map() }, prefix: normalize(name) + '.' } : null; });
      const keys = e.idTable.map(sourceIdKey);
      for (let j = 0; j < src.row.length; j++) {
        const sheet = sheets[src.sheet[j]], key = keys[src.id[j]];
        /* A sheet read without the QC columns has no QC row to give. */
        if (!sheet) { s.noQc++; hit[j] = -2; continue; }
        const { byId, rowAt } = sheet.index;
        const list = byId.get(key) ?? (key.startsWith(sheet.prefix) ? byId.get(key.slice(sheet.prefix.length)) : undefined);
        let i;
        if (!list) i = undefined;
        else if (list.length === 1) i = list[0];
        else if (src.point[j]) { const k = seen.get(list) || 0; seen.set(list, k + 1); i = list[Math.min(k, list.length - 1)]; }
        else { const named = rowAt.get(src.row[j]); i = named !== undefined && list.includes(named) ? named : list[list.length - 1]; }
        if (i === undefined) { s.notFound++; continue; }
        s.traced++;
        hit[j] = i;
        hits.add(i);
      }
      t.traced += s.traced; t.notFound += s.notFound; t.noQc += s.noQc;
      t.workbooks.set(wb, (t.workbooks.get(wb) || 0) + s.traced);
      /* Values of a workbook source that were not kept (none are, today) count as not found. */
      const unkept = src.values - src.row.length;
      if (unkept > 0) { s.notFound += unkept; t.notFound += unkept; }
      compareSource(e, src, s);
      t.changed += new Set(s.changes.map((c) => c.j)).size;
      t.shifted += s.shifts.reduce((k, x) => k + x.n, 0);
      t.units += s.units.reduce((k, x) => k + x.n, 0);
    }
    e.rowIdx = Int32Array.from(hits).sort();
    e.trace = t;
    /* Made from workbooks as they no longer are, or from some not read beside
       others that were. With no source workbook read at all, nothing can be told. */
    e.stale = t.notFound > 0 || t.changed > 0 || (t.missing > 0 && rows.length > 0);
    for (const wb of t.workbooks.keys()) { if (!model.booksUsedBy.has(wb)) model.booksUsedBy.set(wb, []); model.booksUsedBy.get(wb).push(e); }
  }
}
/* A raw source's deliveries: [{ id, at, values }], `at` the register's rows, or null where it has none of that name. */
function findDeliveries(src, s) {
  const by = model.deliveries;
  const whole = src.file ? by.byPath(src.file) : null;
  if (whole) { s.deliveries.push({ id: rows[whole[0]].id, at: whole, values: src.values }); s.delivered = src.values; return; }
  src.linked.forEach((name, k) => {
    const found = by.byLinked(name);
    if (!found) return;
    const n = src.linkedValues ? src.linkedValues[k] : src.linked.length === 1 ? src.values : 0;
    s.deliveries.push({ ...found, values: n });
    if (found.at) s.delivered += n;
  });
}

/* What an export gives as its j-th value of a source. */
const exportedValue = (e, src, j) => (src.word[j] === -1 ? src.num[j] : src.word[j] === -2 ? '' : e.textTable[src.word[j]]);
/* Its distribution: { type, dist }, worked out once for each text of the export's table. */
const CONSTANT = { type: 'const', dist: null };
function exportedDist(e, src, j) {
  if (src.dist[j] < 0) return CONSTANT;
  const known = (e.dists ??= new Map()).get(src.dist[j]);
  if (known) return known;
  const [type, ...dist] = e.textTable[src.dist[j]].split('|');
  const out = { type, dist: dist.map((v) => (v === '' ? '' : Number.isFinite(Number(v)) ? Number(v) : v)) };
  e.dists.set(src.dist[j], out);
  return out;
}
/*
  The traced values of one source against their rows as they are now: each
  value, time point or distribution that differs, and how many units are
  another unit.

  An input set can be built with a whole time series moved, so that its climate
  starts at another year: every number then differs from its row by the same
  amount. Such a shift is told apart from a change. It takes three different
  numbers at least, for a switch turned from 0 to 1 in three places is a
  change, and most of the source's numbers that differ, or it would be chance.
*/
function compareSource(e, src, s) {
  if (!src.num) return;
  const units = new Map();
  let changes = [];
  for (let j = 0; j < src.row.length; j++) {
    const i = src.hit[j];
    if (i < 0) continue;
    const r = rows[i], has = model.sheetOf[i].has;
    if (e.hasValue && has.has('value')) {
      const v = exportedValue(e, src, j);
      if (!sameValue(v, r.value)) changes.push({ j, i, what: 'value', from: v, to: r.value, by: asNumber(v) - asNumber(r.value) });
    }
    if (src.point[j] && has.has('time') && !sameValue(src.time[j], r.time)) changes.push({ j, i, what: 'time', from: src.time[j], to: r.time, by: src.time[j] - asNumber(r.time) });
    if (has.has('distribution') && (src.dist[j] >= 0 || r.dist || (r.type && r.type !== 'const'))) {
      const d = exportedDist(e, src, j);
      if (!sameDistribution(r.type, r.dist, d.type, d.dist)) changes.push({ j, i, what: 'distribution', from: d, to: { type: r.type, dist: r.dist }, by: NaN });
    }
    if (e.hasUnit && has.has('unit')) {
      const u = src.unit[j] >= 0 ? e.textTable[src.unit[j]] : '';
      if (!sameUnit(u, r.unit)) { const k = `${u}\u0000${r.unit}`, x = units.get(k); if (x) x.n++; else units.set(k, { from: u, to: r.unit, n: 1, i }); }
    }
  }
  for (const what of ['value', 'time']) {
    const mine = changes.filter((c) => c.what === what && Number.isFinite(c.by) && c.by !== 0);
    if (!mine.length) continue;
    const groups = new Map();
    for (const c of mine) { const k = c.by.toPrecision(9); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
    const [, most] = [...groups].sort((a, b) => b[1].length - a[1].length)[0];
    if (most.length * 2 < mine.length || new Set(most.map((c) => asNumber(c.to))).size < 3) continue;
    const moved = new Set(most);
    changes = changes.filter((c) => !moved.has(c));
    s.shifts.push({ what, by: Number(most[0].by.toPrecision(9)), n: most.length, i: most[0].i });
  }
  s.changes = changes;
  s.units = [...units.values()].sort((a, b) => b.n - a.n);
}

/* ---- Input sets and cases -------------------------------------------------------------------- */
/* An input set's name, the key it is known by in the filter. */
const setKey = (name) => String(name).toLowerCase();
const setNameOf = (file) => file.replace(/\.h5$/i, '');
/* The input sets the page knows: from the exports read, and from link.toml. */
function knownSets() {
  const out = new Map();
  for (const e of exportFiles) {
    const k = setKey(e.set);
    if (!out.has(k)) out.set(k, { key: k, name: e.set, exports: [], link: false });
    out.get(k).exports.push(e);
  }
  for (const config of cases?.configs || []) {
    if (!config.link) continue;
    for (const set of Object.keys(config.link.defs)) {
      const k = setKey(set);
      if (!out.has(k)) out.set(k, { key: k, name: set, exports: [], link: true });
      else out.get(k).link = true;
    }
  }
  return [...out.values()].sort((a, b) => byName(a.name, b.name));
}
/* The data files of an input set that link.toml defines, each with the workbook found for it. */
function setData(key) {
  for (const config of cases?.configs || []) {
    if (!config.link) continue;
    const name = Object.keys(config.link.defs).find((s) => setKey(s) === key);
    if (name) return cases.model.setSources(config.link.defs, name, config.link.lists).sources.map((src) => cases.resolveSource(config, cases.model.dataSource(config.data?.defs, src)));
  }
  return [];
}
const rowsOfKeys = (keys) => { const out = new Set(); for (const k of keys) for (const i of model.bySheet.get(k)?.rowAt.values() || []) out.add(i); return out; };
/*
  The rows an input set uses: exactly those its exports trace to, when an
  export of it was read; otherwise the sheets of its data files, as link.toml
  and data.toml name them, and the register's rows of its raw data.
*/
function setMembers(key) {
  if (model.members.has('s:' + key)) return model.members.get('s:' + key);
  let out;
  const exps = exportFiles.filter((e) => setKey(e.set) === key);
  if (exps.length) {
    out = new Set();
    for (const e of exps) for (const i of e.rowIdx) out.add(i);
  } else {
    const data = setData(key);
    out = rowsOfKeys(new Set(data.flatMap((d) => d.keys)));
    for (const d of data) for (const i of model.deliveries.bySource(d)?.at || []) out.add(i);
  }
  model.members.set('s:' + key, out);
  return out;
}
/* A case's rows are those of the input sets its parameter files are built as. */
function caseMembers(c) {
  if (model.members.has('c:' + c.key)) return model.members.get('c:' + c.key);
  const out = new Set();
  for (const pf of c.inputs.files) for (const i of setMembers(setKey(setNameOf(pf.file)))) out.add(i);
  model.members.set('c:' + c.key, out);
  return out;
}
/* What a case's QC is counted from: its exports, or data.toml's sheets, or nothing. */
function caseSource(c) {
  const names = c.inputs.files.map((pf) => setKey(setNameOf(pf.file)));
  if (!names.length) return 'none';
  if (names.every((k) => exportFiles.some((e) => setKey(e.set) === k))) return 'export';
  return 'toml';
}
/* The names of the cases that read each input set. */
function casesBySet() {
  const out = new Map();
  for (const c of cases?.list || []) for (const pf of c.inputs.files) {
    const k = setKey(setNameOf(pf.file));
    if (!out.has(k)) out.set(k, []);
    if (!out.get(k).includes(c.name)) out.get(k).push(c.name);
  }
  return out;
}

/*
  The calculation cases, each with the workbooks and sheets its data files
  are read from. Rebuilt whenever TOML files or workbooks arrive or go, since
  either changes which workbook a data file finds.
*/
function rebuildCases() {
  if (!lib || !tomlFiles.length) { cases = null; return; }
  const M = lib.model;
  const configs = M.buildConfigs(tomlFiles);
  const loaded = [...new Set(loadedFiles)];
  const qcSheets = new Set(validSheets);
  const sheetsOf = new Map();
  for (const key of validSheets) { const i = key.indexOf('|||'), path = key.slice(0, i); if (!sheetsOf.has(path)) sheetsOf.set(path, []); sheetsOf.get(path).push(key.slice(i + 3)); }
  const resolved = new Map();
  /* A data file as read here: the workbook found for it, and the sheets of
     that workbook it takes (all, unless data.toml names them). */
  const resolveSource = (config, src) => {
    const id = `${config.folder}\u0000${src.name}`;
    if (resolved.has(id)) return { ...resolved.get(id), source: src.source };
    const wb = M.findWorkbook(src.workbook, loaded, config.folder);
    const wanted = src.sheets && src.sheets.map((n) => n.toLowerCase());
    const sheets = wb.path ? (sheetsOf.get(wb.path) || []).filter((sheet) => !wanted || wanted.includes(sheet.toLowerCase())) : [];
    const out = { ...src, found: wb.path, others: wb.others, keys: sheets.map((sheet) => sheetId(wb.path, sheet)).filter((k) => qcSheets.has(k)) };
    resolved.set(id, out);
    return out;
  };
  const many = configs.length > 1, list = [];
  for (const config of configs) {
    for (const c of config.cases) {
      const inputs = M.caseInputs(config, c);
      const data = inputs.data.map((src) => resolveSource(config, src));
      list.push({ key: c.path, name: c.name, label: many && config.folder ? `${c.name} (${config.folder})` : c.name, config, file: c, inputs, data, keys: [...new Set(data.flatMap((d) => d.keys))] });
    }
  }
  cases = { model: M, configs, list, resolveSource, checks: configs.map((config) => [config, M.configChecks(config, loaded.length ? loaded : null)]) };
}

/* ---- What deserves a look --------------------------------------------------------------------- */
/*
  The first of these are what keeps a review from being told: rows of one
  parameter that say different things, or say nothing. The rest are worth a
  look: slips in a workbook, and work that may be done already.
*/
const CHECKS = [
  { key: 'disagree', level: 1, label: 'Rows disagree on status' },
  { key: 'nostatus', level: 1, label: 'No status' },
  { key: 'unknown', level: 1, label: 'Status not in the list' },
  { key: 'reviewers', level: 1, label: 'More than one reviewer' },
  { key: 'noreviewer', level: 1, label: 'No reviewer named' },
  { key: 'partreviewer', level: 1, label: 'Rows without a reviewer' },
  { key: 'noref', level: 2, label: 'Approved without a reference' },
  { key: 'novalue', level: 2, label: 'No value' },
  { key: 'range', level: 2, label: 'Value or distribution at odds' },
  { key: 'twice', level: 2, label: 'On several rows of a sheet' },
  { key: 'elsewhere', level: 2, label: 'Same value approved elsewhere' },
  { key: 'spelling', level: 2, label: 'Reviewer spelled in two ways' },
];
const CHECK_BIT = Object.fromEntries(CHECKS.map((c, i) => [c.key, 1 << i]));
const ATTENTION_BITS = CHECKS.filter((c) => c.level === 1).reduce((b, c) => b | CHECK_BIT[c.key], 0);
/* What is wrong with the numbers of a row, or nothing. */
function oddNumbers(r) {
  const [, std, , gsd, min, max] = r.dist || [], v = asNumber(r.value), type = normalize(r.type);
  const lo = asNumber(min), hi = asNumber(max), below = (a, b) => a < b && !sameValue(a, b);
  if (below(hi, lo)) return `min ${showValue(min)} is above max ${showValue(max)}`;
  if (below(v, lo)) return `value ${showValue(r.value)} is below min ${showValue(min)}`;
  if (below(hi, v)) return `value ${showValue(r.value)} is above max ${showValue(max)}`;
  if (type === 'logn' && !isBlank(gsd) && !(asNumber(gsd) > 1)) return `GSD ${showValue(gsd)} of a lognormal distribution is not above 1`;
  if (type === 'norm' && !isBlank(std) && !(asNumber(std) > 0)) return `std ${showValue(std)} of a normal distribution is not above 0`;
  return '';
}
/* Do two parameters say the same: the same time points and values, distributions and unit? */
function sameContent(a, b) {
  if (a.at.length !== b.at.length) return false;
  return a.at.every((i, k) => {
    const r = rows[i], q = rows[b.at[k]];
    return !isBlank(r.value) && sameValue(r.value, q.value) && (isBlank(r.time) ? isBlank(q.time) : sameValue(r.time, q.time)) && sameDist(r.dist, q.dist) && sameUnit(r.unit, q.unit);
  });
}
/* For each parameter, which checks it is under (bits) and what they say of it (notes). */
function checksOf() {
  if (model.checks) return model.checks;
  const bits = new Uint32Array(model.params.length), notes = new Map();
  const say = (e, key, note) => { bits[e.p] |= CHECK_BIT[key]; if (!notes.has(e.p)) notes.set(e.p, []); notes.get(e.p).push(note); };
  /* The spellings of each reviewer, the commonest first. */
  const spellings = new Map();
  for (const e of model.params) for (const who of e.named) { const k = letters(who) || who; if (!spellings.has(k)) spellings.set(k, new Map()); const m = spellings.get(k); m.set(who, (m.get(who) || 0) + 1); }
  const usual = new Map();
  for (const m of spellings.values()) if (m.size > 1) { const [first, ...others] = [...m].sort((a, b) => b[1] - a[1]).map(([who]) => who); for (const who of others) usual.set(who, first); }
  for (const e of model.params) {
    let b = 0;
    if (e.labels.size > 1) b |= CHECK_BIT.disagree;
    else if (e.status === BLANK) b |= CHECK_BIT.nostatus;
    for (const s of e.statuses) if (!isKnownStatus(s)) b |= CHECK_BIT.unknown;
    if (e.named.size > 1) b |= CHECK_BIT.reviewers;
    if (!e.named.size) b |= CHECK_BIT.noreviewer;
    else if (e.blankReviewer) b |= CHECK_BIT.partreviewer;
    bits[e.p] |= b;
    let referenced = false, refColumn = false, empty = 0, odd = '';
    for (const i of e.at) {
      const r = rows[i], has = model.sheetOf[i].has;
      if (has.has('reference')) { refColumn = true; if (r.reference) referenced = true; }
      if (has.has('value') && isBlank(r.value)) empty++;
      if (!odd && r.dist) odd = oddNumbers(r);
    }
    if (e.approved && refColumn && !referenced) say(e, 'noref', 'approved without a reference');
    if (empty) say(e, 'novalue', e.rows > 1 ? `${plural(empty, 'row')} without a value` : 'no value');
    if (odd) say(e, 'range', odd);
    if (e.rows > 1) {
      const seen = new Set();
      let twice = 0;
      for (const i of e.at) { const r = rows[i], k = `${r.sheet}\u0000${isBlank(r.time) ? '' : showValue(r.time)}`; if (seen.has(k)) twice++; seen.add(k); }
      if (twice) say(e, 'twice', isSeries(e) ? `${plural(twice, 'time point')} given again` : `on ${e.rows} rows, without a time to tell them apart`);
    }
    for (const who of e.named) if (usual.has(who)) say(e, 'spelling', `reviewer “${who}”, elsewhere “${usual.get(who)}”`);
  }
  for (const list of model.byParamId.values()) {
    if (list.length < 2) continue;
    for (const e of list) {
      if (e.approved) continue;
      const other = list.find((x) => x !== e && x.approved && sameContent(e, x));
      if (other) say(e, 'elsewhere', `${other.status} with the same value in ${other.file}`);
    }
  }
  return (model.checks = { bits, notes });
}
/* Everything there is to say of a parameter: what needs attention, then what is worth a look. */
const remarksOf = (e) => [...e.why, ...(checksOf().notes.get(e.p) || [])];

/* The status of each parameter, counted in bar order: [label, count] for those present. */
function statusCounts(params) {
  const counts = new Map();
  for (const e of params) counts.set(e.status, (counts.get(e.status) || 0) + 1);
  const rest = [...counts.keys()].filter((k) => !BAR_ORDER.includes(k) && k !== MIXED && k !== BLANK).sort(PLAIN.compare);
  return [...BAR_ORDER, ...rest, MIXED, BLANK].filter((k) => counts.get(k)).map((k) => [k, counts.get(k)]);
}
/* The statuses in the order they are listed in: the review's own, then others by name, then Mixed and (Blank). */
const statusRank = (v) => { const i = STATUS_ORDER.indexOf(v); return i >= 0 ? i : v === BLANK ? 99 : v === MIXED ? 98 : STATUS_ORDER.length; };
const byStatus = (a, b) => statusRank(a) - statusRank(b) || PLAIN.compare(a, b);
