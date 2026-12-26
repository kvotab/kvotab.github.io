/* ==========================================================================
   PYLAB.HTML: TWO TEXTS COMPARED

   PL.diff             what differs between two texts, without a page:
       lines(a, b)     a, b: lists of lines -> the lines both have, as pairs
                       [i, j] in order
       rows(a, b)      the two side by side: { k, i, j }, k 'same', 'mod' (a
                       line changed), 'del' (only in a) or 'add' (only in b)
       words(x, y)     two lines: { a, b }, the parts [from, to] of each that
                       the other does not have; null when they are too unlike
       count(rows)     how many stretches of rows differ
   PL.CompareView      the two in a tab, side by side (one under the other
                       where it is narrow): the lines that differ marked with
                       a sign and a colour, the words within them, and what is
                       alike folded away

   Lines that both texts have once each hold the two together (a function's
   first line, say); between them Myers's algorithm finds the longest way
   through. Where a stretch differs in more than MOST lines it is shown as
   replaced.
   ========================================================================== */
(function (root) {
  'use strict';
  const PL = root.PL || (root.PL = {});

  const MOST = 1500;
  const AROUND = 3;              // lines alike that are shown before and after a difference
  const UNFOLD = 400;            // lines unfolded at a press

  /* The pairs that a[a0..a1) and b[b0..b1) have in common by Myers's algorithm, into out; false when they differ in more
     than MOST. */
  function myers(a, b, a0, a1, b0, b1, out) {
    const n = a1 - a0, m = b1 - b0, max = Math.min(MOST, n + m), off = max + 1;
    const v = new Int32Array(2 * max + 3);
    const trace = [];
    for (let d = 0; d <= max; d += 1) {
      trace.push(v.slice(off - d - 1, off + d + 2));      // (what the step before left: diagonals -d-1 to d+1)
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
        let y = x - k;
        while (x < n && y < m && a[a0 + x] === b[b0 + y]) { x += 1; y += 1; }
        v[off + k] = x;
        if (x < n || y < m) continue;
        // there: the way back
        const pairs = [];
        x = n; y = m;
        for (let q = d; q > 0; q -= 1) {
          const w = trace[q], at = (i) => w[i + q + 1], kk = x - y;
          const pk = kk === -q || (kk !== q && at(kk - 1) < at(kk + 1)) ? kk + 1 : kk - 1;
          const px = at(pk), py = px - pk;
          while (x > px && y > py) { x -= 1; y -= 1; pairs.push([a0 + x, b0 + y]); }
          x = px; y = py;
        }
        while (x > 0 && y > 0) { x -= 1; y -= 1; pairs.push([a0 + x, b0 + y]); }
        for (let i = pairs.length - 1; i >= 0; i -= 1) out.push(pairs[i]);
        return true;
      }
    }
    return false;
  }

  /* The lines that are once in each of the two stretches, as far as their order is the same in both. */
  function anchors(a, b, a0, a1, b0, b1) {
    const seen = new Map();              // line -> [times in a, place in a, times in b, place in b]
    const of = (x) => { let r = seen.get(x); if (!r) seen.set(x, r = [0, 0, 0, 0]); return r; };
    for (let i = a0; i < a1; i += 1) { const r = of(a[i]); r[0] += 1; r[1] = i; }
    for (let j = b0; j < b1; j += 1) { const r = of(b[j]); r[2] += 1; r[3] = j; }
    const both = [...seen.values()].filter((r) => r[0] === 1 && r[2] === 1).sort((p, q) => p[1] - q[1]);
    // the longest that rises in b too
    const ends = [], before = new Array(both.length).fill(-1);
    both.forEach((r, i) => {
      let lo = 0, hi = ends.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (both[ends[mid]][3] < r[3]) lo = mid + 1; else hi = mid; }
      if (lo) before[i] = ends[lo - 1];
      ends[lo] = i;
    });
    const out = [];
    for (let i = ends.length ? ends[ends.length - 1] : -1; i >= 0; i = before[i]) out.push([both[i][1], both[i][3]]);
    return out.reverse();
  }

  function match(a, b, a0, a1, b0, b1, out) {
    while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) { out.push([a0, b0]); a0 += 1; b0 += 1; }
    const tail = [];
    while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) { a1 -= 1; b1 -= 1; tail.push([a1, b1]); }
    if (a0 < a1 && b0 < b1) {
      const held = anchors(a, b, a0, a1, b0, b1);
      if (held.length) {
        let i = a0, j = b0;
        for (const [p, q] of held) { match(a, b, i, p, j, q, out); out.push([p, q]); i = p + 1; j = q + 1; }
        match(a, b, i, a1, j, b1, out);
      } else myers(a, b, a0, a1, b0, b1, out);
    }
    for (let i = tail.length - 1; i >= 0; i -= 1) out.push(tail[i]);
  }

  /* Lists of texts as lists of numbers, alike where the texts are. */
  function numbered(...lists) {
    const no = new Map();
    return lists.map((list) => Int32Array.from(list, (s) => { let n = no.get(s); if (n === undefined) no.set(s, n = no.size); return n; }));
  }

  function lines(a, b) {
    const [x, y] = numbered(a, b), out = [];
    match(x, y, 0, x.length, 0, y.length, out);
    return out;
  }

  const WORDS = /[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu;
  const wordsOf = (s) => s.match(WORDS) || [];

  /* How alike two lines are, 0 to 1, by the words they have in common (spaces do not count). */
  function alike(x, y) {
    const p = x.filter((w) => w.trim()), q = y.filter((w) => w.trim());
    if (!p.length || !q.length) return p.length === q.length ? 1 : 0;
    const has = new Map();
    for (const w of p) has.set(w, (has.get(w) || 0) + 1);
    let n = 0;
    for (const w of q) { const k = has.get(w) || 0; if (k) { has.set(w, k - 1); n += 1; } }
    return (2 * n) / (p.length + q.length);
  }

  function words(x, y) {
    if (x.length > 5000 || y.length > 5000) return null;
    const p = wordsOf(x), q = wordsOf(y);
    if (alike(p, q) < 0.3) return null;
    const both = lines(p, q);
    // the words that the other line does not have; a space between two of them goes with them
    const left = (s, list, side) => {
      const kept = new Set(both.map((r) => r[side])), out = [];
      let at = 0;
      list.forEach((w, i) => {
        const to = at + w.length, last = out[out.length - 1];
        if (!kept.has(i)) { if (last && !s.slice(last[1], at).trim()) last[1] = to; else out.push([at, to]); }
        at = to;
      });
      return out;
    };
    return { a: left(x, p, 0), b: left(y, q, 1) };
  }

  /* The lines taken out and the lines put in at one place, paired where they are alike: [i, j] in order. */
  function pairs(a, b) {
    const n = a.length, m = b.length;
    if (!n || !m) return [];
    if (n * m > 3600) return n === m ? a.map((_, i) => [i, i]) : [];
    const x = a.map(wordsOf), y = b.map(wordsOf);
    const best = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
    const like = x.map((p) => y.map((q) => { const s = alike(p, q); return s >= 0.4 ? s : 0; }));
    for (let i = n - 1; i >= 0; i -= 1) for (let j = m - 1; j >= 0; j -= 1) best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], like[i][j] ? like[i][j] + best[i + 1][j + 1] : 0);
    const out = [];
    for (let i = 0, j = 0; i < n && j < m;) {
      if (like[i][j] && best[i][j] === like[i][j] + best[i + 1][j + 1]) { out.push([i, j]); i += 1; j += 1; } else if (best[i][j] === best[i + 1][j]) i += 1; else j += 1;
    }
    // (one line for one line is a line changed, however unlike they are)
    return out.length || n !== 1 || m !== 1 ? out : [[0, 0]];
  }

  function rows(a, b) {
    const out = [];
    const between = (i0, i1, j0, j1) => {
      let i = i0, j = j0;
      for (const [p, q] of [...pairs(a.slice(i0, i1), b.slice(j0, j1)), [i1 - i0, j1 - j0]]) {
        while (i < i0 + p) { out.push({ k: 'del', i, j: -1 }); i += 1; }
        while (j < j0 + q) { out.push({ k: 'add', i: -1, j }); j += 1; }
        if (i < i1 && j < j1) { out.push({ k: 'mod', i, j }); i += 1; j += 1; }
      }
    };
    let i = 0, j = 0;
    for (const [p, q] of [...lines(a, b), [a.length, b.length]]) {
      if (p > i || q > j) between(i, p, j, q);
      if (p < a.length) out.push({ k: 'same', i: p, j: q });
      i = p + 1;
      j = q + 1;
    }
    return out;
  }

  const count = (list) => list.reduce((n, r, i) => n + (r.k !== 'same' && (!i || list[i - 1].k === 'same') ? 1 : 0), 0);

  PL.diff = { lines, rows, words, count };
  if (typeof document === 'undefined') return;

  /* ---- in a tab ---------------------------------------------------------------------------- */
  const U = PL.util;
  const { el } = U;
  const SIGNS = { mod: ['≠', 'changed'], del: ['−', 'taken out'], add: ['+', 'put in'] };

  const linesOf = (text) => { const list = text.split(/\r\n|\r|\n/); if (list.length > 1 && list[list.length - 1] === '') list.pop(); return list; };

  /* A line in the language's colours, with the parts [from, to] marked. */
  function coloured(line, state, marks, program) {
    const code = el('code');
    let at = 0;
    for (const [cls, s] of program ? PL.lang.lineTokens(line, state) : [[null, line]]) {
      let from = 0;
      const put = (to, marked) => {
        if (to <= from) return;
        const part = s.slice(from, to);
        code.append(el(marked ? 'mark' : 'span', { class: cls ? `t-${cls}` : null }, part));
        from = to;
      };
      for (const [p, q] of marks || []) { if (q <= at || p >= at + s.length) continue; put(p - at, false); put(Math.min(s.length, q - at), true); }
      put(s.length, false);
      at += s.length;
    }
    return code;
  }

  class CompareView {
    /* side: what stands at the left of the two texts (the list of versions), if anything does. */
    constructor(app, side = null) {
      this.app = app;
      this.what = el('span', { class: 'what' });
      this.said = el('span', { class: 'said' });
      this.acts = el('span', { class: 'pl-diffacts' });
      const btn = (label, title, fn) => el('button', { class: 'pl-btn', type: 'button', title, onclick: fn }, label);
      this.prev = btn('Previous', 'The difference before (Shift+F8)', () => this.go(-1));
      this.next = btn('Next', 'The next difference (F8)', () => this.go(1));
      this.table = el('table', { class: 'pl-diff', translate: 'no' });
      this.body = el('div', { class: 'pl-diffbody', tabindex: '0', role: 'region', 'aria-label': 'The two texts' }, this.table);
      this.el = el('div', { class: 'pl-view pl-compare' },
        el('div', { class: 'pl-viewbar' }, this.what, el('span', { class: 'gap' }), this.said, this.prev, this.next, this.acts),
        el('div', { class: 'pl-diffmain' }, side, this.body));
      this.el.addEventListener('keydown', (ev) => { if (ev.key === 'F8') { ev.preventDefault(); this.go(ev.shiftKey ? -1 : 1); } });
      this.at = -1;
    }

    takeKeys() { this.body.focus({ focusVisible: true }); }

    /* o: { title, a, b: { name, text, id (where a name alone does not tell it) }, program, acts: [{ label, title, fn, primary, disabled }], none (what is said when nothing differs) }
       The same two shown again keep their place, and are drawn anew only when a text has changed. */
    show(o) {
      const had = this.o, again = !!had && ['a', 'b'].every((k) => had[k].name === o[k].name && had[k].id === o[k].id);
      const as = again && had.a.text === o.a.text && had.b.text === o.b.text, top = this.body.scrollTop;
      this.o = o;
      if (as) { this._acts(); return; }
      const a = this.a = linesOf(o.a.text), b = this.b = linesOf(o.b.text);
      this.rows = rows(a, b);
      this.open = new Set();
      this.at = -1;
      const n = count(this.rows);
      const ends = !n && o.a.text !== o.b.text;
      this.what.replaceChildren(...(o.title || [el('b', null, o.a.name), ' and ', el('b', null, o.b.name)]));
      this.said.textContent = n ? `${n} difference${n === 1 ? '' : 's'}` : ends ? 'Only the ends of lines differ' : o.none || 'The two are alike';
      this.prev.disabled = this.next.disabled = !n;
      this._acts();
      this.draw();
      this.body.scrollTop = again ? top : 0;
      if (n && !again) this.go(1, true);
    }

    _acts() {
      this.acts.replaceChildren(...(this.o.acts || []).filter(Boolean).map((x) => el('button', { class: `pl-btn${x.primary ? ' is-primary' : ''}`, type: 'button', title: x.title, disabled: !!x.disabled, onclick: x.fn }, x.label)));
    }

    /* The rows shown: every difference with AROUND lines alike on both sides of it, the others folded: { from, to } in this.rows. */
    _folds() {
      const near = new Uint8Array(this.rows.length);
      this.rows.forEach((r, i) => { if (r.k !== 'same') near.fill(1, Math.max(0, i - AROUND), i + AROUND + 1); });
      const out = [];
      for (let i = 0; i < this.rows.length; i += 1) {
        const shown = near[i] || this.open.has(i);
        const last = out[out.length - 1];
        if (shown) { out.push(i); continue; }
        if (last && last.to === i) last.to = i + 1; else out.push({ from: i, to: i + 1 });
      }
      // (a line or two alone are not folded: the fold would take as much room)
      return out.flatMap((x) => (typeof x === 'number' || x.to - x.from > 2 ? [x] : Array.from({ length: x.to - x.from }, (_, q) => x.from + q)));
    }

    draw() {
      const { o, a, b } = this, program = o.program !== false;
      // the colours need every line before them (a block comment goes on over lines)
      const states = (list) => { const state = { block: 0, depth: 0 }, out = []; for (const line of list) { out.push({ ...state }); if (program) PL.lang.lineTokens(line, state); } return out; };
      const sa = states(a), sb = states(b);
      const cell = (list, st, i, marks) => (i < 0 ? el('td', { class: 'c is-none' }) : el('td', { class: 'c' }, coloured(list[i], { ...st[i] }, marks, program)));
      const num = (i) => el('td', { class: 'n' }, i < 0 ? '' : String(i + 1));
      const head = el('thead', null, el('tr', null, el('th', { scope: 'col', class: 'n' }, 'Line'), el('th', { scope: 'col' }, o.a.name), el('th', { scope: 'col', class: 's' }, el('span', { class: 'pl-sr-in' }, 'What differs')), el('th', { scope: 'col', class: 'n' }, 'Line'), el('th', { scope: 'col' }, o.b.name)));
      const body = el('tbody');
      for (const x of this._folds()) {
        if (typeof x !== 'number') {
          const n = x.to - x.from;
          const unfold = el('button', { type: 'button' }, `${n} lines alike${n > UNFOLD ? `: show ${UNFOLD}` : ''}`);
          unfold.addEventListener('click', () => {
            const top = this.body.scrollTop;
            for (let i = x.from; i < Math.min(x.to, x.from + UNFOLD); i += 1) this.open.add(i);
            this.draw();
            this.body.scrollTop = top;
            // (the button is gone: the keyboard is at the first of the lines it showed)
            const tr = this.table.querySelector(`tr[data-r="${x.from}"]`), r = this.rows[x.from];
            tr.tabIndex = -1;
            tr.setAttribute('aria-label', `Line ${r.j + 1}: ${b[r.j].trim() || 'empty'}`);
            tr.focus({ preventScroll: true });
          });
          body.append(el('tr', { class: 'is-fold' }, el('td', { colspan: '5' }, unfold)));
          continue;
        }
        const r = this.rows[x];
        const m = r.k === 'mod' ? words(a[r.i], b[r.j]) : null;
        const [sign, said] = SIGNS[r.k] || ['', ''];
        body.append(el('tr', { class: `is-${r.k}`, 'data-r': String(x) }, num(r.i), cell(a, sa, r.i, m && m.a), el('td', { class: 's' }, sign ? el('span', { 'aria-label': said, role: 'img' }, sign) : ''), num(r.j), cell(b, sb, r.j, m && m.b)));
      }
      if (!this.rows.length) body.append(el('tr', null, el('td', { colspan: '5', class: 'pl-empty' }, 'Both are empty.')));
      this.table.replaceChildren(head, body);
      this.table.setAttribute('aria-label', `${o.a.name} at the left, ${o.b.name} at the right`);
      this._mark();
    }

    // the first row of each difference
    _starts() { return this.rows.reduce((out, r, i) => { if (r.k !== 'same' && (!i || this.rows[i - 1].k === 'same')) out.push(i); return out; }, []); }

    _mark() {
      const starts = this._starts(), from = this.at < 0 ? -1 : starts[this.at];
      let on = false;
      for (const tr of this.table.tBodies[0].rows) {
        const i = Number(tr.dataset.r);
        if (i === from) on = true; else if (on && (!tr.dataset.r || this.rows[i].k === 'same')) on = false;
        tr.classList.toggle('is-at', on);
      }
    }

    go(d, quiet = false) {
      const starts = this._starts();
      if (!starts.length) return;
      this.at = this.at < 0 && d < 0 ? starts.length - 1 : (this.at + d + starts.length) % starts.length;
      this._mark();
      const tr = this.table.querySelector(`tr[data-r="${starts[this.at]}"]`);
      if (tr) {
        const box = this.body.getBoundingClientRect(), t = tr.getBoundingClientRect(), head = this.table.tHead.offsetHeight;
        if (t.top < box.top + head + 8 || t.bottom > box.bottom - 40) this.body.scrollTop += t.top - box.top - Math.min(box.height / 3, 120) - head;
      }
      if (quiet) return;
      const r = this.rows[starts[this.at]];
      this.said.textContent = `${this.at + 1} of ${starts.length}`;
      U.say(`Difference ${this.at + 1} of ${starts.length}: line ${(r.j < 0 ? r.i : r.j) + 1} ${SIGNS[r.k][1]}. ${(r.j < 0 ? this.a[r.i] : this.b[r.j]).trim()}`);
    }
  }

  PL.CompareView = CompareView;
})(typeof window === 'undefined' ? globalThis : window);
