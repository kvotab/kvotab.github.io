/* ==========================================================================
   SKB QC SUMMARY: what differs

   One way of comparing for everything the page compares: the review with an
   earlier state of it (a snapshot saved here, or what the last reading
   replaced), one workbook with another, one input set or calculation case
   with another. Each side is the parameters it holds, each with what it says
   (its facts): values, distribution, unit, status, reviewers, comment and
   reference. Nothing here touches the page.
   ========================================================================== */
'use strict';
/* eslint-disable no-unused-vars */

/* What two parameters are compared in, in the order it is listed. */
const ASPECTS = [
  { key: 'value', label: 'Value' },
  { key: 'distribution', label: 'Distribution' },
  { key: 'unit', label: 'Unit' },
  { key: 'source', label: 'Read from' },
  { key: 'status', label: 'QC status' },
  { key: 'reviewer', label: 'QC reviewer' },
  { key: 'comment', label: 'QC comment' },
  { key: 'reference', label: 'Reference' },
];
const aspectLabel = (key) => ASPECTS.find((a) => a.key === key)?.label ?? key;
/* What a value of a distribution says, as one text; numbers to twelve digits, as values are compared. */
const twelve = (dist) => (dist ? dist.map((v) => (typeof v === 'number' ? Number(v.toPrecision(12)) : v)) : dist);
const distWord = (type, dist) => (typeKey(type) === 'const' && !type ? '' : usedDistText(type, twelve(dist)));

/* The facts of a parameter of the page: one rec, as a snapshot keeps it too. */
function factsOf(e) {
  if (e.facts) return e.facts;
  const dists = new Set();
  for (const i of e.at) dists.add(distWord(rows[i].type, rows[i].dist));
  if (dists.size > 1) dists.delete('');
  return (e.facts = {
    key: e.key, id: e.id, path: e.path, labels: [...e.labels], status: e.status, approved: e.approved, reviewers: [...e.reviewers].sort(PLAIN.compare),
    comments: wordsOf(e, 'comment'), unit: summaryOf(e).unit, dists: [...dists], references: wordsOf(e, 'reference'), points: pointsOf(e),
  });
}

/* ---- Values -------------------------------------------------------------------------- */
/*
  Two lots of points, [time, value]. One value each without a time are those
  two values. Otherwise time points are paired by their time, and rows without
  a time by their order. Null when nothing differs.
*/
function comparePoints(a, b) {
  const alone = (p) => p.length === 1 && isBlank(p[0][0]);
  if (alone(a) && alone(b)) return sameValue(a[0][1], b[0][1]) ? null : { from: showValue(a[0][1]) || '(blank)', to: showValue(b[0][1]) || '(blank)', points: [['', a[0][1], b[0][1]]] };
  const keyed = (points) => {
    const out = new Map();
    points.forEach(([t, v], k) => {
      const x = asNumber(t);
      let key = isBlank(t) ? `#${k}` : Number.isFinite(x) ? `t${Number(x.toPrecision(12))}` : `t${t}`;
      while (out.has(key)) key += '+';
      out.set(key, [t, v]);
    });
    return out;
  };
  const A = keyed(a), B = keyed(b), changed = [], gone = [], added = [];
  for (const [k, [t, v]] of A) { const q = B.get(k); if (!q) gone.push([t, v, undefined]); else if (!sameValue(v, q[1])) changed.push([t, v, q[1]]); }
  for (const [k, [t, v]] of B) if (!A.has(k)) added.push([t, undefined, v]);
  if (!changed.length && !gone.length && !added.length) return null;
  const unit = [...a, ...b].some(([t]) => !isBlank(t)) ? 'time point' : 'row', say = [];
  if (changed.length) { const [t, x, y] = changed[0]; say.push(`${changed.length} of ${plural(a.length, unit)} differ${changed.length === 1 ? 's' : ''}, ${changed.length > 1 ? 'the first ' : ''}${isBlank(t) ? '' : `at ${showValue(t)}: `}${showValue(x) || '(blank)'} → ${showValue(y) || '(blank)'}`); }
  if (gone.length) say.push(`${plural(gone.length, unit)} gone`);
  if (added.length) say.push(`${plural(added.length, unit)} added`);
  return { from: plural(a.length, unit), to: plural(b.length, unit), note: say.join('; '), points: [...changed, ...gone, ...added] };
}

/* All that differs between two facts, an aspect at a time. What one of them does not say (an old snapshot) is not compared. */
function differences(a, b) {
  const out = [], list = (x) => x.join(', ') || BLANK;
  const texts = (what, x, y) => { if (x && y && list(x) !== list(y)) out.push({ what, from: list(x), to: list(y) }); };
  if (a.points && b.points) { const d = comparePoints(a.points, b.points); if (d) out.push({ what: 'value', ...d }); }
  texts('distribution', a.dists, b.dists);
  if (a.unit != null && b.unit != null && !sameUnit(a.unit, b.unit)) out.push({ what: 'unit', from: a.unit || BLANK, to: b.unit || BLANK });
  if (a.source && b.source && a.source !== b.source) out.push({ what: 'source', from: a.source, to: b.source });
  if (a.status !== b.status) out.push({ what: 'status', from: a.status, to: b.status });
  texts('reviewer', a.reviewers, b.reviewers);
  texts('comment', a.comments, b.comments);
  texts('reference', a.references, b.references);
  return out;
}
/* Is it what the calculation gets that differs? */
const isContent = (d) => d.what === 'value' || d.what === 'distribution' || d.what === 'unit';

/* Two sides, each a Map of key to facts: a line for each key that is on one side only, or says something else on the other; and those that are the same. */
function compareSides(A, B) {
  const lines = [], same = [];
  for (const [key, a] of A) {
    const b = B.get(key);
    if (!b) { lines.push({ key, id: a.id, a, b: null, diffs: [], only: 'a' }); continue; }
    const diffs = differences(a, b);
    if (diffs.length) lines.push({ key, id: b.id, a, b, diffs, only: '' }); else same.push({ a, b });
  }
  for (const [key, b] of B) if (!A.has(key)) lines.push({ key, id: b.id, a: null, b, diffs: [], only: 'b' });
  lines.sort((x, y) => byName(x.id, y.id) || comparePaths((x.b || x.a).path || '', (y.b || y.a).path || ''));
  return { lines, same };
}

/* ---- Earlier states ---------------------------------------------------------------------- */
/*
  A snapshot is the review as it stood, written to a file the same way the CSV
  is - nothing leaves the browser, and a file can be kept beside the workbooks
  or passed to somebody else. Dropping files shows where the work stands;
  comparing against a snapshot shows which way it is going, which is the
  difference between a summary and keeping track.

  Version 3 keeps what each parameter says as well as its status, so that a
  value changed after it was approved is seen. Version 2 has the statuses and
  reviewers, by workbook and ID; version 1 knew IDs only.
*/
function snapshotOf(params, when = new Date()) {
  const words = [], index = new Map(), books = new Map();
  const word = (s) => { let i = index.get(s); if (i === undefined) { i = words.length; words.push(s); index.set(s, i); } return i; };
  for (const e of params) {
    const f = factsOf(e);
    if (!books.has(f.path)) books.set(f.path, []);
    const alone = f.points.length === 1 && isBlank(f.points[0][0]);
    books.get(f.path).push([f.id, f.labels.map(word), f.reviewers.map(word), f.comments.map(word), word(f.unit), f.dists.map(word), f.references.map(word),
      alone ? f.points[0][1] : { t: f.points.map(([t]) => t), v: f.points.map(([, v]) => v) }]);
  }
  return { kind: 'skb-qc-snapshot', version: 3, saved: when.toISOString(), count: params.length, words, workbooks: [...books].map(([path, parameters]) => ({ path, parameters })) };
}
/* An earlier state as it is compared with: its parameters' facts by key, and by ID to find one whose folder is another now. */
function baselineOf(records, { name, saved, version = 3, kind = 'snapshot', only = null }) {
  const params = new Map(), byId = new Map();
  for (const f of records) {
    params.set(f.key, f);
    const id = normalize(f.id);
    if (byId.has(id)) byId.get(id).push(f); else byId.set(id, [f]);
  }
  return { name, saved, version, kind, only, params, byId, count: params.size };
}
function readSnapshot(parsed, name = '') {
  if (!parsed || parsed.kind !== 'skb-qc-snapshot') throw new Error('it is not a snapshot saved by this page');
  const text = (v) => composed(String(v ?? '')), list = (v) => (Array.isArray(v) ? v : []), said = (v) => (typeof v === 'string' ? composed(v) : v ?? ''), records = [];
  if (Array.isArray(parsed.workbooks)) {
    const words = list(parsed.words).map(text), word = (i) => words[i] ?? '';
    for (const book of parsed.workbooks) {
      const path = text(book?.path);
      for (const p of list(book?.parameters)) {
        if (!Array.isArray(p) || !normalize(p[0])) continue;
        const labels = list(p[1]).map(word), points = p[7] && typeof p[7] === 'object' ? list(p[7].t).map((t, k) => [said(t), said(list(p[7].v)[k])]) : [['', said(p[7])]];
        records.push({ key: `${path}\u0000${normalize(p[0])}`, id: text(p[0]), path, labels, status: labels.length === 1 ? labels[0] : MIXED, approved: labels.length > 0 && labels.every(isApproved),
          reviewers: list(p[2]).map(word), comments: list(p[3]).map(word), unit: word(p[4]), dists: list(p[5]).map(word), references: list(p[6]).map(word), points });
      }
    }
  } else if (parsed.params && typeof parsed.params === 'object') {
    /* Version 2: { 'path\0id': { path, id, status, reviewers } }. Version 1: the same by ID alone. */
    for (const [key, p] of Object.entries(parsed.params)) {
      const status = text(p?.status) || BLANK;
      records.push({ key: composed(key), id: text(p?.id ?? key), path: p?.path == null ? null : text(p.path), labels: [status], status, approved: isApproved(status), reviewers: list(p?.reviewers).map(text) });
    }
  } else throw new Error('it holds no parameters');
  const when = new Date(parsed.saved);
  return baselineOf(records, { name, saved: Number.isNaN(when.getTime()) ? null : when, version: Number(parsed.version) || 1 });
}
/* The paths a and b are the same file's, one from higher up than the other. */
const samePlace = (a, b) => { const x = a.toLowerCase(), y = b.toLowerCase(); return x === y || x.endsWith('/' + y) || y.endsWith('/' + x); };
/* What an earlier state says of a parameter: its own record, or that of its ID in a workbook whose path ends as its does. */
function recordIn(base, e) {
  const own = base.params.get(e.key);
  if (own) return own;
  const near = (base.byId.get(normalize(e.id)) || []).filter((f) => f.path == null || samePlace(f.path, e.path));
  return near.length === 1 ? near[0] : null;
}

/*
  What became of the parameters since an earlier state: a line for each that is
  new, gone or says something else. A parameter of a workbook that is not read
  here has not gone; those are counted.
*/
function changesSince(base) {
  const lines = [], same = [], byParam = new Map(), found = new Set();
  let notRead = 0;
  for (const e of model.params) {
    if (base.only && !base.only.has(e.path)) continue;
    const was = recordIn(base, e), now = factsOf(e);
    if (was) found.add(was);
    const diffs = was ? differences(was, now) : [];
    if (was && !diffs.length) { same.push({ e }); continue; }
    const line = { key: e.key, id: e.id, e, a: was, b: now, diffs, only: was ? '' : 'b', slipped: !!was && was.approved && e.approved && diffs.some(isContent) };
    lines.push(line);
    byParam.set(e.p, line);
  }
  const read = new Set(loadedFiles), known = new Map();
  /* What the last reading replaced was read, the files that are no longer there among it. */
  const isRead = (path) => { if (path == null || base.kind === 'reading' || read.has(path)) return true; if (!known.has(path)) known.set(path, loadedFiles.some((p) => samePlace(p, path))); return known.get(path); };
  for (const f of base.params.values()) {
    if (found.has(f)) continue;
    if (!isRead(f.path)) { notRead++; continue; }
    lines.push({ key: f.key, id: f.id, e: null, a: f, b: null, diffs: [], only: 'a', slipped: false });
  }
  lines.sort((x, y) => comparePaths((x.b || x.a).path || '', (y.b || y.a).path || '') || byName(x.id, y.id));
  return { base, lines, byParam, same, notRead };
}
/* The same for the state chosen, kept until the rows or the choice change. */
function currentChanges() {
  if (!snapshot || !model) return null;
  if (!model.changes || model.changes.base !== snapshot) model.changes = changesSince(snapshot);
  return model.changes;
}
/* The changes a filter can ask for. */
const CHANGES = [
  { key: 'slipped', label: 'Approved then and now, but another value', is: (x) => x.slipped },
  { key: 'content', label: 'Value, distribution or unit', is: (x) => x.diffs.some(isContent) },
  { key: 'status', label: 'QC status', is: (x) => x.diffs.some((d) => d.what === 'status') },
  { key: 'reviewer', label: 'QC reviewer', is: (x) => x.diffs.some((d) => d.what === 'reviewer') },
  { key: 'comment', label: 'QC comment', is: (x) => x.diffs.some((d) => d.what === 'comment') },
  { key: 'reference', label: 'Reference', is: (x) => x.diffs.some((d) => d.what === 'reference') },
  { key: 'new', label: 'New', is: (x) => x.only === 'b' },
];
/* The moves between statuses, the commonest first: [[from, to, n]]. */
function statusMoves(lines) {
  const moves = new Map();
  for (const x of lines) for (const d of x.diffs) if (d.what === 'status') { const k = `${d.from}\u0000${d.to}`; moves.set(k, (moves.get(k) || 0) + 1); }
  return [...moves].map(([k, n]) => [...k.split('\u0000'), n]).sort((a, b) => b[2] - a[2]);
}

/* ---- Workbooks, input sets and cases -------------------------------------------------------- */
const workbookSide = (path) => new Map(model.params.filter((e) => e.path === path).map((e) => [normalize(e.id), factsOf(e)]));

/*
  The parameters of an input set by the ID they have in its parameter file:
  what its export gives, with the workbook each value was read from and the
  review of its row, or without an export the rows its data files take.
*/
function setSide(key) {
  const out = new Map(), exps = exportFiles.filter((e) => setKey(e.set) === key);
  const add = (id, path, r) => {
    const k = sourceIdKey(id);
    let f = out.get(k);
    if (!f) { f = { key: k, id, path, source: path, labels: new Set(), who: new Set(), words: new Set(), refs: new Set(), unit: '', distSet: new Set(), points: [], row: r ? r.i : -1 }; out.set(k, f); }
    if (r) { f.labels.add(r.label); f.who.add(r.who); if (r.comment) f.words.add(r.comment); if (r.reference) f.refs.add(r.reference); }
    return f;
  };
  for (const e of exps) for (const s of e.trace.sources) {
    const src = s.src;
    if (!src.row || !src.row.length) continue;
    for (let j = 0; j < src.row.length; j++) {
      const r = src.hit && src.hit[j] >= 0 ? rows[src.hit[j]] : null;
      const f = add(e.idTable[src.id[j]], s.workbook || s.file, r), d = exportedDist(e, src, j);
      f.points.push([src.point[j] ? src.time[j] : '', exportedValue(e, src, j)]);
      f.distSet.add(d.dist || d.type !== 'const' ? distWord(d.type, d.dist) : '');
      if (!f.unit && src.unit[j] >= 0) f.unit = e.textTable[src.unit[j]];
    }
  }
  if (!exps.length) for (const i of [...setMembers(key)].sort((a, b) => a - b)) {
    const r = rows[i];
    if (!r.key) continue;
    const f = add(normalize(r.id).startsWith(normalize(r.sheet) + '.') ? r.id : `${r.sheet}.${r.id}`, r.path, r);
    f.points.push([r.time, r.value]);
    f.distSet.add(distWord(r.type, r.dist));
    if (!f.unit) f.unit = r.unit;
  }
  for (const f of out.values()) {
    const labels = [...f.labels];
    Object.assign(f, { labels, status: !labels.length ? 'no QC row' : labels.length === 1 ? labels[0] : MIXED, approved: labels.length > 0 && labels.every(isApproved), reviewers: [...f.who].sort(PLAIN.compare), comments: [...f.words], references: [...f.refs], dists: [...f.distSet].filter((d, _, all) => d || all.length === 1) });
    delete f.who; delete f.words; delete f.refs; delete f.distSet;
  }
  return out;
}
/* The raw data an input set takes: delivery or file → how many values. */
function rawOf(key) {
  const out = new Map(), add = (name, n) => out.set(name, (out.get(name) || 0) + n);
  const exps = exportFiles.filter((e) => setKey(e.set) === key);
  for (const e of exps) for (const s of e.trace.sources) {
    if (s.kind !== 'raw' && s.kind !== 'none') continue;
    let left = s.values;
    for (const d of s.deliveries) { add(d.id, d.values); left -= d.values; }
    if (left > 0) add(s.file ? nameOf(s.file) : '(no source recorded)', left);
  }
  if (!exps.length) for (const d of setData(key)) if (d.raw) add(model.deliveries.bySource(d).id, 0);
  return out;
}
/* A case's settings, one line a value: 'solver.t_eval' → 101 values, 0 … 1000. The description is not a setting. */
function settingsOf(toml, prefix = '', out = new Map()) {
  for (const [k, v] of Object.entries(toml)) {
    if (!prefix && k === 'info') continue;
    if (v != null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) settingsOf(v, `${prefix}${k}.`, out);
    else out.set(`${prefix}${k}`, { text: cases.model.shortValue(v), all: v instanceof Date ? v.toISOString() : typeof v === 'bigint' ? String(v) : JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? String(x) : x)) });
  }
  return out;
}
const setKeysOf = (c) => [...new Set(c.inputs.files.map((pf) => setKey(setNameOf(pf.file))))];
/* Two input sets, or two cases (then with their settings and the sets they read): what differs in their input. */
function compareInputs(keysA, keysB) {
  const side = (keys) => { const out = new Map(); for (const k of keys) for (const [id, f] of setSide(k)) out.set(id, f); return out; };
  const raw = (keys) => { const out = new Map(); for (const k of keys) for (const [name, n] of rawOf(k)) out.set(name, (out.get(name) || 0) + n); return out; };
  const A = raw(keysA), B = raw(keysB), rawLines = [];
  for (const name of new Set([...A.keys(), ...B.keys()])) if (A.get(name) !== B.get(name)) rawLines.push({ name, a: A.get(name) ?? null, b: B.get(name) ?? null });
  const files = (keys) => new Set(keys.flatMap((k) => setData(k).map((d) => d.source)));
  const fa = files(keysA), fb = files(keysB);
  return { ...compareSides(side(keysA), side(keysB)), raw: rawLines.sort((a, b) => byName(a.name, b.name)), files: { a: [...fa].filter((f) => !fb.has(f)).sort(byName), b: [...fb].filter((f) => !fa.has(f)).sort(byName) } };
}
function compareSettings(a, b) {
  const A = settingsOf(a.file.toml), B = settingsOf(b.file.toml), out = [];
  for (const key of new Set([...A.keys(), ...B.keys()])) { const x = A.get(key), y = B.get(key); if (x?.all !== y?.all) out.push({ key, a: x ? x.text : null, b: y ? y.text : null }); }
  return out;
}
