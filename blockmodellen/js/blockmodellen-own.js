/* ==========================================================================
   BLOCKMODELLEN - THE PUPIL'S OWN MODELS

   A model drawn freely: for a problem out of a school book, or beside one
   of the page's own (blockmodellen-board.js is the board it is drawn on).
   Nothing here touches the page, so all of it can be tested in Node
   (blockmodellen/tests/test-own.js).

     own = {
       title    what the pupil calls it: "Sidan 45, uppgift 12"
       rows     one to four blocks, { name, bits, x, mark, names }: `bits`
                equal bits (all the equal bits of a model are one size) and
                after them `x` other pieces, each of a size of its own and
                perhaps with a name; the first `mark` bits are marked
       rest     { name, bits, mark } or null: an extra block under the bits
                not marked, in equal parts, where there is one block
       values   { place: number or '?' }
       at       { A: 2 }: which of a block's bits its bit's number stands in
       answer   the pupil's answer, a number, or null
     }

   A place, where a number can be written:

     A          the whole of the first block (B, C and D the next ones)
     A.b        one of its bits             A.x0  its first other piece
     A:m  A:u   its marked bits together, and those not marked
     A:d        what sticks out beyond the other one of two blocks, where
                it is more than one piece
     R  R.b  R:m  R:u     the same places of the extra block
     T          all the blocks together

   The drawing names its places by the piece ('A.2'); slotOf and placeOf
   go between the two.

   solve() finds out what the model says about its question mark, exactly:
   every number written is an equation in the size of a bit, of a part of
   the extra block and of each other piece. It never tells the pupil the
   answer: the page says whether the model is enough, whether its numbers
   agree, and whether an answer the pupil gives is the model's.
   ========================================================================== */

const BM_OWN = (() => {
  'use strict';

  const P = typeof BM_PROBLEMS !== 'undefined' ? BM_PROBLEMS : require('./blockmodellen-problems.js');
  const KEYS = ['A', 'B', 'C', 'D'];
  const MAX = Object.freeze({ rows: 4, bits: 12, x: 4, name: 16, piece: 14, title: 60, value: 1e9 });

  /* ── A model that can be trusted ──────────────────────────────────────── */

  const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const whole = (v, lo, hi, or) => (Number.isInteger(v) ? Math.max(lo, Math.min(hi, v)) : or);
  /* A name or a title: one line, as it was typed. */
  const words = (s, n) => (typeof s === 'string' ? [...s.normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, n).join('').trim() : '');

  /* A number for a place, from what was typed ("1 200", "36 kr", "7,5") or
     kept: 0 and up, at most four decimals. null when it is none. */
  function number(v) {
    const n = typeof v === 'string' ? P.parseNumber(v) : v;
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > MAX.value) return null;
    return Math.round(n * 1e4) / 1e4;
  }
  /* 7.5 -> "7,5", 1200 -> "1 200" */
  function show(v) {
    if (v === '?' || v === null || v === undefined) return v === '?' ? '?' : '';
    const [a, b] = String(v).split('.');
    return P.fmt(Number(a)) + (b ? `,${b}` : '');
  }

  const newRow = more => Object.assign({ name: '', bits: 1, x: 0, mark: 0, names: [] }, more || {});
  const blank = () => ({ title: '', rows: [newRow()], rest: null, values: {}, at: {}, answer: null });

  /* What a changed model must still be: names for its other pieces, marks
     no more than its bits, an extra block only where there is a rest to
     draw it under, and numbers only at places it has. */
  function tidy(own) {
    for (const rw of own.rows) {
      if (rw.bits + rw.x < 1) rw.bits = 1;
      rw.mark = Math.min(rw.mark, rw.bits);
      while (rw.names.length < rw.x) rw.names.push('');
      rw.names.length = rw.x;
    }
    if (own.rest && !restFits(own)) own.rest = null;
    if (own.rest) own.rest.mark = Math.min(own.rest.mark, own.rest.bits);
    const has = new Set(places(own));
    for (const k of Object.keys(own.values)) if (!has.has(k)) delete own.values[k];
    for (const k of Object.keys(own.at)) {
      const rw = k === 'R' ? own.rest : own.rows[KEYS.indexOf(k)];
      if (!rw || !(own.at[k] < rw.bits)) delete own.at[k];
    }
    return own;
  }
  /* Can the bits not marked have a block of their own under them? */
  const restFits = own => own.rows.length === 1 && own.rows[0].mark > 0 && own.rows[0].mark < own.rows[0].bits;

  /* Whatever was kept or came in a link, made into a model, or null. */
  function clean(raw) {
    if (!isObject(raw) || !Array.isArray(raw.rows) || !raw.rows.length) return null;
    const own = blank();
    own.title = words(raw.title, MAX.title);
    own.rows = Array.from(raw.rows.slice(0, MAX.rows), r => {
      const o = isObject(r) ? r : {};
      const x = whole(o.x, 0, MAX.x, 0);
      return newRow({
        name: words(o.name, MAX.name), bits: whole(o.bits, 0, MAX.bits, x ? 0 : 1), x, mark: whole(o.mark, 0, MAX.bits, 0),
        names: Array.from({ length: x }, (_, i) => words(Array.isArray(o.names) ? o.names[i] : '', MAX.piece)),
      });
    });
    if (isObject(raw.rest)) own.rest = { name: words(raw.rest.name, MAX.name), bits: whole(raw.rest.bits, 2, MAX.bits, 2), mark: whole(raw.rest.mark, 0, MAX.bits, 0) };
    if (isObject(raw.values)) {
      for (const k of Object.keys(raw.values).slice(0, 60)) {
        const v = raw.values[k] === '?' ? '?' : typeof raw.values[k] === 'number' ? number(raw.values[k]) : null;
        if (v !== null) own.values[k] = v;
      }
    }
    if (isObject(raw.at)) for (const k of [...KEYS, 'R']) if (Number.isInteger(raw.at[k]) && raw.at[k] >= 0) own.at[k] = raw.at[k];
    own.answer = typeof raw.answer === 'number' ? number(raw.answer) : null;
    return tidy(own);
  }

  const copy = own => JSON.parse(JSON.stringify(own));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /* Is there anything in it worth keeping? */
  const isBlank = own => same(Object.assign(copy(own), { at: {} }), blank());

  /* What a model is called in the list of them. */
  function nameOf(own) {
    if (own.title) return own.title;
    const names = own.rows.map(r => r.name).filter(Boolean);
    return names.length ? P.joinAnd(names) : 'Utan namn';
  }

  /* ── Places ───────────────────────────────────────────────────────────── */

  /* Every place of a block: { name, bits, x, mark } or the extra block. */
  function rowPlaces(k, rw) {
    const x = rw.x || 0, n = rw.bits + x, free = rw.bits - rw.mark;
    const out = [k];
    if (n < 2) return out;
    if (rw.bits) out.push(`${k}.b`);
    for (let j = 0; j < x; j++) out.push(`${k}.x${j}`);
    if (rw.mark > 1 && rw.mark < n) out.push(`${k}:m`);
    if (rw.mark > 0 && free > 1) out.push(`${k}:u`);
    return out;
  }
  function places(own) {
    const out = own.rows.flatMap((rw, i) => rowPlaces(KEYS[i], rw));
    if (own.rest) {
      out.splice(out.indexOf('A:u'), out.includes('A:u') ? 1 : 0);
      out.push(...rowPlaces('R', own.rest));
    }
    const d = beyond(own);
    if (d) out.push(`${d.k}:d`);
    if (own.rows.length > 1) out.push('T');
    return out;
  }
  /* What of the longer of two blocks sticks out beyond the shorter: its
     pieces { k, from, to }, two or more (one piece is a place already).
     The shorter has equal bits only, so that they lie under each other. */
  function beyond(own) {
    if (own.rows.length !== 2) return null;
    for (const [s, l] of [[0, 1], [1, 0]]) {
      const S = own.rows[s], L = own.rows[l];
      if (!S.x && !L.mark && L.bits >= S.bits && L.bits + L.x - S.bits > 1) return { k: KEYS[l], from: S.bits, to: L.bits + L.x };
    }
    return null;
  }
  const rowAt = (own, k) => (k === 'R' ? own.rest : own.rows[KEYS.indexOf(k)]);

  /* A place in the model -> the place in the drawing, and back. */
  function slotOf(own, place) {
    const m = /^([A-DR])\.(b|x(\d))$/.exec(place);
    if (!m) return place;
    const rw = rowAt(own, m[1]);
    if (m[2] === 'b') return `${m[1]}.${own.at[m[1]] < rw.bits ? own.at[m[1]] : 0}`;
    return `${m[1]}.${rw.bits + Number(m[3])}`;
  }
  function placeOf(own, slot) {
    const m = /^([A-DR])\.(\d+)$/.exec(slot);
    if (!m) return slot;
    const rw = rowAt(own, m[1]), j = Number(m[2]);
    return j < rw.bits ? `${m[1]}.b` : `${m[1]}.x${j - rw.bits}`;
  }

  const ORD = ['första', 'andra', 'tredje', 'fjärde'];
  /* A place in words: "Vad är ___?" */
  function noun(own, place) {
    if (place === 'T') return own.rows.length > 2 ? 'alla blocken tillsammans' : 'båda blocken tillsammans';
    const k = place[0];
    if (k === 'R') return { R: 'hela extrablocket', 'R.b': 'en av delarna i extrablocket', 'R:m': 'de markerade delarna', 'R:u': 'delarna som inte är markerade' }[place] || 'den platsen';
    const rw = rowAt(own, k);
    const many = own.rows.length > 1;
    const of = !many ? '' : rw.name ? ` för ${rw.name}` : ` i det ${ORD[KEYS.indexOf(k)]} blocket`;
    if (place === k) return !many ? 'hela blocket' : rw.name ? `hela blocket för ${rw.name}` : `hela det ${ORD[KEYS.indexOf(k)]} blocket`;
    if (place === `${k}.b`) return `en av de lika stora bitarna${of}`;
    if (place === `${k}:m`) return `de markerade bitarna${of}`;
    if (place === `${k}:u`) return `bitarna som inte är markerade${of}`;
    if (place === `${k}:d`) return 'skillnaden mellan blocken';
    const j = Number(place.slice(3));
    if (rw.names[j]) return `biten ”${rw.names[j]}”${of}`;
    return `${rw.x > 1 ? `den ${ORD[j]} ` : ''}biten med egen storlek${of}`;
  }

  /* The model as blockmodellen-draw.js draws it. o.targets: every place
     that has no number is shown as a place for one; o.hl: a place lit up. */
  function view(own, o) {
    const opt = o || {};
    const pieces = rw => [...Array.from({ length: rw.bits }, () => ({ k: 'bit', w: 1 })), ...Array.from({ length: rw.x || 0 }, (_, j) => ({ k: 'del', w: 0.55, name: rw.names[j] || undefined }))];
    const rows = own.rows.map((rw, i) => ({ key: KEYS[i], label: rw.name, color: i, pieces: pieces(rw) }));
    const run = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
    const groups = [];
    const marks = (k, rw, linked) => {
      if (rw.mark) groups.push({ id: `${k}:m`, row: k, pieces: run(0, rw.mark), mark: true });
      if (rw.mark && rw.bits > rw.mark) groups.push({ id: linked ? 'A:rest' : `${k}:u`, row: k, pieces: run(rw.mark, rw.bits), link: linked ? 'R' : undefined });
    };
    own.rows.forEach((rw, i) => marks(KEYS[i], rw, !!own.rest));
    const d = beyond(own);
    if (d) groups.push({ id: `${d.k}:d`, row: d.k, pieces: run(d.from, d.to), label: own.values[`${d.k}:d`] !== undefined || opt.targets ? 'skillnad' : undefined });
    if (own.rest) {
      rows.push({ key: 'R', label: own.rest.name || 'Resten', color: 1, pieces: pieces(own.rest), under: { row: 'A', from: own.rows[0].mark, to: own.rows[0].bits - 1 } });
      marks('R', own.rest, false);
    }
    const values = {};
    let answer = null;
    const right = own.answer !== null ? new Set(check(own, own.answer).places) : new Set();
    for (const [place, v] of Object.entries(own.values)) {
      const slot = slotOf(own, place);
      values[slot] = v === '?' && right.has(place) ? show(own.answer) : show(v);
      if (v === '?' && right.has(place)) answer = slot;
    }
    return { rows, groups, values, answer, schematic: true, targets: !!opt.targets, hl: opt.hl ? slotOf(own, opt.hl) : null };
  }

  /* ── What the model says ──────────────────────────────────────────────── */

  /* Exact fractions. BigInt where the browser has it: made by the function
     and not written as 1n, which an old browser could not even read past. */
  const B = typeof BigInt === 'function' ? BigInt : Number;
  const ZERO = B(0), ONE = B(1);
  const gcd = (a, b) => { let x = a < ZERO ? -a : a, y = b < ZERO ? -b : b; while (y !== ZERO) [x, y] = [y, x % y]; return x; };
  function frac(n, d) {
    if (n === ZERO) return { n: ZERO, d: ONE };
    const g = gcd(n, d) * (d < ZERO ? -ONE : ONE);
    return { n: n / g, d: d / g };
  }
  const F0 = { n: ZERO, d: ONE };
  const toFrac = v => frac(B(Math.round(v * 1e4)), B(1e4));
  const sub = (a, b) => frac(a.n * b.d - b.n * a.d, a.d * b.d);
  const mul = (a, b) => frac(a.n * b.n, a.d * b.d);
  const over = (a, b) => frac(a.n * b.d, a.d * b.n);
  const isZero = a => a.n === ZERO;
  const toNumber = a => Number(a.n) / Number(a.d);

  /* What a place is made of: { unknown: how many }. The unknowns: u, the
     size of a bit; v, of a part of the extra block; 'A.x0', of a piece. */
  function madeOf(own, place) {
    const out = {};
    const add = (key, n) => { if (n) out[key] = (out[key] || 0) + n; };
    const row = (k, rw) => {
      add(k === 'R' ? 'v' : 'u', rw.bits);
      for (let j = 0; j < (rw.x || 0); j++) add(`${k}.x${j}`, 1);
    };
    if (place === 'T') { own.rows.forEach((rw, i) => row(KEYS[i], rw)); return out; }
    const k = place[0], rw = rowAt(own, k), unit = k === 'R' ? 'v' : 'u';
    const part = place.slice(1);
    if (part === '') row(k, rw);
    else if (part === '.b') add(unit, 1);
    else if (part === ':m') add(unit, rw.mark);
    else if (part === ':u') add(unit, rw.bits - rw.mark);
    else if (part === ':d') {
      const d = beyond(own);
      add('u', rw.bits - d.from);
      for (let j = 0; j < rw.x; j++) add(`${k}.x${j}`, 1);
    }
    else add(place, 1);
    return out;
  }

  /* The numbers written, worked through. alike: other pieces with the same
     name are the same size. */
  function work(own, alike, without) {
    const names = new Set();
    const eqs = [];
    const eq = (left, right) => { Object.keys(left).forEach(n => names.add(n)); eqs.push({ left, right }); };
    own.rows.forEach((rw, i) => { if (rw.bits) names.add('u'); for (let j = 0; j < rw.x; j++) names.add(`${KEYS[i]}.x${j}`); });
    if (own.rest) eq({ v: own.rest.bits, u: own.rows[0].mark - own.rows[0].bits }, 0);
    if (alike) {
      const first = {};
      own.rows.forEach((rw, i) => rw.names.forEach((nm, j) => {
        const key = nm.toLowerCase(), id = `${KEYS[i]}.x${j}`;
        if (!key) return;
        if (first[key]) eq({ [first[key]]: 1, [id]: -1 }, 0); else first[key] = id;
      }));
    }
    for (const [place, v] of Object.entries(own.values)) if (v !== '?' && place !== without) eq(madeOf(own, place), v);

    const cols = [...names];
    const rows = eqs.map(e => ({ a: cols.map(c => frac(B(e.left[c] || 0), ONE)), b: toFrac(e.right) }));
    const pivots = [];
    let at = 0;
    for (let c = 0; c < cols.length && at < rows.length; c++) {
      const p = rows.findIndex((r, i) => i >= at && !isZero(r.a[c]));
      if (p < 0) continue;
      [rows[at], rows[p]] = [rows[p], rows[at]];
      const lead = rows[at].a[c];
      rows[at] = { a: rows[at].a.map(x => over(x, lead)), b: over(rows[at].b, lead) };
      rows.forEach((r, i) => {
        if (i === at || isZero(r.a[c])) return;
        const f = r.a[c];
        rows[i] = { a: r.a.map((x, j) => sub(x, mul(f, rows[at].a[j]))), b: sub(r.b, mul(f, rows[at].b)) };
      });
      pivots.push(c);
      at++;
    }
    const clash = rows.slice(at).some(r => !isZero(r.b));
    /* What { unknown: how many } comes to, or null when the numbers do not say. */
    const value = left => {
      let a = cols.map(c => frac(B(left[c] || 0), ONE)), b = F0;
      pivots.forEach((c, i) => {
        const f = a[c];
        if (isZero(f)) return;
        a = a.map((x, j) => sub(x, mul(f, rows[i].a[j])));
        b = sub(b, mul({ n: -f.n, d: f.d }, rows[i].b));
      });
      return a.every(isZero) ? b : null;
    };
    /* A piece that comes out as nothing, or less. */
    const below = clash ? null : cols.find(c => { const v = value({ [c]: 1 }); return v && v.n <= ZERO; });
    return { clash, below: below || null, value };
  }

  /*
     What the model says about its question marks:

       empty      no number and no question mark
       clash      its numbers do not agree; suspects: the places whose
                  number, left out, would make the others agree
       below      they would make a piece nothing or less; suspects
       noask      they agree, and there is no question mark
       open       there is not enough to work the question marks out
       solved     answers: [{ place, value, exact }]

     Two other pieces with one name are taken as one size only where that
     is what makes the answer come out: "kvar" in two blocks is seldom the
     same number, what two people both bought is.
  */
  function solve(own) {
    const all = Object.entries(own.values);
    const asks = all.filter(([, v]) => v === '?').map(([k]) => k);
    const nums = all.filter(([, v]) => v !== '?').map(([k]) => k);
    if (!all.length) return { state: 'empty' };
    let w = work(own, false);
    if (w.clash || w.below) {
      const suspects = nums.filter(k => { const t = work(own, false, k); return !t.clash && !t.below; });
      return { state: w.clash ? 'clash' : 'below', suspects };
    }
    if (!asks.length) return { state: 'noask' };
    const read = sys => asks.map(place => ({ place, exact: sys.value(madeOf(own, place)) }));
    let got = read(w);
    if (got.some(g => !g.exact)) {
      w = work(own, true);
      if (!w.clash && !w.below) { const more = read(w); if (more.every(g => g.exact)) got = more; }
    }
    if (got.some(g => !g.exact)) return { state: 'open', places: got.filter(g => !g.exact).map(g => g.place) };
    return { state: 'solved', answers: got.map(g => ({ place: g.place, value: toNumber(g.exact), exact: g.exact })) };
  }

  /* Is the pupil's answer the model's? places: the question marks it is
     right for; near: right as rounded, where the answer has no end. */
  function check(own, answer) {
    const s = solve(own);
    if (s.state !== 'solved') return { state: s.state, places: [], suspects: s.suspects || [] };
    const v = toFrac(answer);
    const places2 = s.answers.filter(a => isZero(sub(a.exact, v))).map(a => a.place);
    if (places2.length) return { state: 'right', places: places2, near: false };
    const dec = (String(answer).split('.')[1] || '').length;
    const near = s.answers.filter(a => Number(a.value.toFixed(dec)) === answer && Math.abs(a.value) > 0 && dec > 0).map(a => a.place);
    return near.length ? { state: 'right', places: near, near: true } : { state: 'wrong', places: [] };
  }

  /*
     The pupil's model beside a problem of the page's own: does it lead to
     the problem's answer? { state } as solve gives it, or

       missing    numbers of the text not in the model yet: missing: [48]
       other      the model has an answer, but not the problem's
       right      it is the problem's
  */
  function against(own, p) {
    const s = solve(own);
    const have = Object.values(own.values).filter(v => v !== '?');
    const missing = p.facts.map(f => f.v).filter(v => { const i = have.indexOf(v); if (i >= 0) have.splice(i, 1); return i < 0; });
    if (s.state === 'solved') {
      const right = s.answers.some(a => a.value === p.answer.v);
      if (right) return { state: 'right' };
      return missing.length ? { state: 'missing', missing } : { state: 'other' };
    }
    if ((s.state === 'open' || s.state === 'noask' || s.state === 'empty') && missing.length) return { state: 'missing', missing, noask: s.state !== 'open' };
    return s;
  }

  /* ── Changes ──────────────────────────────────────────────────────────── */

  /* Each returns a new model; one that would change nothing, the same. */
  const change = (own, fn) => { const next = copy(own); fn(next); tidy(next); return same(next, own) ? own : next; };
  const setCount = (own, k, what, n) => change(own, o => {
    const rw = rowAt(o, k);
    if (!rw) return;
    const lo = what === 'bits' ? (k === 'R' ? 2 : rw.x ? 0 : 1) : 0;
    const hi = what === 'bits' ? MAX.bits : what === 'x' ? MAX.x : rw.bits;
    rw[what] = Math.max(lo, Math.min(hi, n));
  });
  const setName = (own, k, name) => change(own, o => { const rw = rowAt(o, k); if (rw) rw.name = words(name, MAX.name); });
  const setPiece = (own, k, j, name) => change(own, o => { const rw = rowAt(o, k); if (rw && rw.names && j < rw.x) rw.names[j] = words(name, MAX.piece); });
  const setTitle = (own, title) => change(own, o => { o.title = words(title, MAX.title); });
  const addRow = own => change(own, o => { if (o.rows.length < MAX.rows && !o.rest) o.rows.push(newRow()); });
  /* A block taken away: the numbers of the blocks after it move with them. */
  const dropRow = (own, k) => change(own, o => {
    const i = KEYS.indexOf(k);
    if (i < 0 || i >= o.rows.length || o.rows.length < 2) return;
    o.rows.splice(i, 1);
    const moved = key => { const j = KEYS.indexOf(key); return j < 0 ? key : j === i ? null : j > i ? KEYS[j - 1] : key; };
    for (const what of ['values', 'at']) {
      const next = {};
      for (const [place, v] of Object.entries(o[what])) { const to = moved(place[0]); if (to) next[to + place.slice(1)] = v; }
      o[what] = next;
    }
    if (o.rows.length < 2) delete o.values.T;
  });
  const setRest = (own, on) => change(own, o => {
    if (on && !o.rest && restFits(o)) {
      o.rest = { name: '', bits: 2, mark: 0 };
      if (o.values['A:u'] !== undefined) o.values.R = o.values['A:u'];
    } else if (!on && o.rest) {
      if (o.values.R !== undefined && o.values['A:u'] === undefined) o.values['A:u'] = o.values.R;
      o.rest = null;
    }
  });
  /* A number, '?' or nothing at a place of the drawing. */
  const write = (own, slot, v) => change(own, o => {
    const place = placeOf(o, slot);
    const m = /^([A-DR])\.(\d+)$/.exec(slot);
    if (v === null || v === undefined || v === '') delete o.values[place];
    else {
      o.values[place] = v;
      if (m && place.endsWith('.b')) o.at[m[1]] = Number(m[2]);
    }
  });
  const setAnswer = (own, v) => change(own, o => { o.answer = v === null ? null : number(v); });

  /* ── Where to start ───────────────────────────────────────────────────── */

  /* A kind's model without words or numbers, to begin from. */
  const STARTS = {
    delhel: { rows: [{ bits: 0, x: 2 }] },
    jmf: { rows: [{ bits: 1 }, { bits: 1, x: 1 }] },
    lika: { rows: [{ bits: 4 }] },
    ggr: { rows: [{ bits: 1 }, { bits: 3 }] },
    sumdiff: { rows: [{ bits: 1, x: 1 }, { bits: 1 }] },
    brak: { rows: [{ bits: 5, mark: 3 }] },
    rest: { rows: [{ bits: 3, mark: 1 }], rest: { bits: 5, mark: 3 } },
    fore: { rows: [{ name: 'Före', bits: 1 }, { name: 'Efter', bits: 1, x: 1 }] },
    forh: { rows: [{ bits: 2 }, { bits: 3 }] },
  };
  const start = kind => clean(STARTS[kind] || {}) || blank();

  /* ── In a link ────────────────────────────────────────────────────────── */

  /* Only what is not as it is from the start, under short names. */
  function encode(own) {
    const o = { r: own.rows.map(rw => [rw.name, rw.bits, rw.x, rw.mark, ...rw.names]) };
    if (own.title) o.t = own.title;
    if (own.rest) o.e = [own.rest.name, own.rest.bits, own.rest.mark];
    if (Object.keys(own.values).length) o.v = own.values;
    if (Object.keys(own.at).length) o.a = own.at;
    if (own.answer !== null) o.s = own.answer;
    const bytes = new TextEncoder().encode(JSON.stringify(o));
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decode(text) {
    if (typeof text !== 'string' || !text || text.length > 6000 || !/^[\w-]+$/.test(text)) return null;
    try {
      const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
      const o = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
      if (!isObject(o) || !Array.isArray(o.r)) return null;
      return clean({
        title: o.t, values: o.v, at: o.a, answer: o.s,
        rows: o.r.map(a => (Array.isArray(a) ? { name: a[0], bits: a[1], x: a[2], mark: a[3], names: a.slice(4) } : null)),
        rest: Array.isArray(o.e) ? { name: o.e[0], bits: o.e[1], mark: o.e[2] } : null,
      });
    } catch (e) { return null; }
  }

  /* ── The models kept ──────────────────────────────────────────────────── */

  const KEEP = 30;
  /* What the browser kept, made into { list: [{ id, day, own }], open: id };
     and mark, the family link's, by which a shelf that has been shared is
     known again. */
  function cleanShelf(raw) {
    const out = { list: [], open: null };
    if (!isObject(raw) || !Array.isArray(raw.list)) return out;
    if (typeof raw.mark === 'string' && raw.mark && raw.mark.length <= 80) out.mark = raw.mark;
    const seen = new Set();
    for (const e of raw.list.slice(0, KEEP)) {
      const own = isObject(e) ? clean(e.own) : null;
      if (!own || !Number.isInteger(e.id) || e.id < 1 || seen.has(e.id)) continue;
      seen.add(e.id);
      out.list.push({ id: e.id, day: typeof e.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.day) ? e.day : null, own });
    }
    out.open = seen.has(raw.open) ? raw.open : out.list.length ? out.list[0].id : null;
    return out;
  }
  /* The number of a new model. In a shelf that is shared it is one that nobody
     has had: one let go of here can still be a model on another device. */
  function nextId(ids, shared) {
    if (!shared) return Math.max(0, ...ids) + 1;
    for (;;) {
      const id = 1000 + Math.floor(Math.random() * 1e9);
      if (!ids.includes(id)) return id;
    }
  }
  /* A model put first in the list, and opened; the blank ones, and those
     past the thirtieth, go. */
  function shelve(shelf, own, day) {
    const id = nextId(shelf.list.map(e => e.id), !!shelf.mark);
    const list = [{ id, day, own }, ...shelf.list.filter(e => !isBlank(e.own))].slice(0, KEEP);
    return Object.assign({}, shelf, { list, open: id });
  }

  return {
    KEYS, MAX, KEEP, blank, clean, copy, same, isBlank, nameOf, number, show, places, rowAt, restFits, slotOf, placeOf, noun, view,
    solve, check, against, setCount, setName, setPiece, setTitle, addRow, dropRow, setRest, write, setAnswer,
    STARTS, start, encode, decode, cleanShelf, nextId, shelve,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = BM_OWN;
