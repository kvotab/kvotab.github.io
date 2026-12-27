/* ==========================================================================
   BOKSTÄVER: A WORD ON A LINE

   When a whole word has been written the page knows what it should say but
   not which stroke belongs to which letter. That is found here, and then
   every letter is judged for itself (bokstaver-judge.js), and the word as a
   whole for what makes writing easy to read: that the letters stand on the
   line, are as high as each other, lean the same way and stand evenly apart.

   HOW. The strokes are laid out from left to right and shared out among the
   letters of the word so that every letter gets some strokes that lie
   together and look like it, at the least cost for the word as a whole
   (dynamic programming). Dots and rings are left out of it and handed to the
   dotted letter they stand above, since many write all of a word first and
   dot it afterwards.

   A full stop or a comma is small and stands down on the line, where no
   letter has anything so small: it is told by that, and counted.

   Letters that hang together in one stroke are not told apart: that is said,
   and nothing else is claimed about the word.

   Pure: no page, no browser. Node runs it in tests/test-line.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const GL = node ? require('./bokstaver-glyphs.js') : root.BK_GLYPHS;
  const J = node ? require('./bokstaver-judge.js') : root.BK_JUDGE;

  const PLAIN = GL.PLAIN;
  const MOST = 3.4;                // what a letter may cost before the word is not that word
  const QUICKEST = 400;            // letters a minute that nobody writes
  const STOPS = '.,';              // the signs that can be read

  /** The strokes in the letters' units, with where they are and how large. */
  function measure(ink, f) {
    return ink.map((run, index) => {
      const pts = run.map(q => ({ x: (q.x - (f.left || 0)) / f.unit, y: (q.y - f.base) / f.unit, t: q.t })), box = GL.boxOf([pts]);
      return { index, pts, box, mid: pts.length ? middle([pts]) : 0, size: Math.max(box.w, box.h) };
    }).filter(s => s.pts.length);
  }
  /** Where ink stands on the line, whatever its tail does under the letter before it. */
  function middle(lists) { const on = GL.standing(GL.storeys(lists)); return (on.x0 + on.x1) / 2; }

  /** A dot or a ring: small, up where dots are, and not crossing anything as the bar of a t does. A mere dot is no bar even if it touches its neighbour. */
  function isMark(s, all) {
    if (s.size > 42 || s.box.y1 > -78) return false;
    if (s.size < 12) return true;
    return !all.some(o => o !== s && o.size > s.size && o.box.x0 < s.box.x1 + 3 && o.box.x1 > s.box.x0 - 3 && o.box.y0 < s.box.y1 - 2 && o.box.y1 > s.box.y0 + 2 && crosses(s, o));
  }
  /** A full stop or a comma: small, down on the line, and not across anything as the tail of a Q is. */
  const isStop = (s, all) => s.size < 45 && s.box.y0 > -44 && s.box.y1 > -24 && !all.some(o => o !== s && o.size > s.size && crosses(s, o));
  function crosses(s, o) {
    for (const p of s.pts) for (const q of o.pts) if (Math.abs(p.x - q.x) < 9 && Math.abs(p.y - q.y) < 9) return true;
    return false;
  }

  /*
    Shares the strokes out. Gives the strokes of every letter, by index, or
    null if there is no way of doing it.
  */
  function share(body, letters, opt) {
    const m = body.length, K = letters.length, INF = 1e9;
    if (m < K) return null;
    const best = Array.from({ length: K + 1 }, () => new Float64Array(m + 1).fill(INF)), from = Array.from({ length: K + 1 }, () => new Int32Array(m + 1).fill(-1));
    const costs = new Map();
    const cost = (k, i, j) => {
      const key = letters[k] + ',' + i + ',' + j;
      if (costs.has(key)) return costs.get(key);
      const own = body.slice(i, j), box = GL.boxOf(own.map(s => s.pts)), g = GL.glyph(letters[k], opt.style || PLAIN);
      let c = INF;
      const wide = Math.max(g.body.w, 30);
      // Strokes far apart are not one letter, and no letter is that wide.
      let apart = 0;
      const row = own.slice().sort((a, b) => a.box.x0 - b.box.x0);
      let edge = row[0].box.x1;
      for (const s of row) { apart = Math.max(apart, s.box.x0 - edge); edge = Math.max(edge, s.box.x1); }
      if (box.w < wide * 2.4 + 30 && apart < 48) {
        const ink = own.slice().sort((a, b) => a.index - b.index).map(s => s.pts);
        const look = J.look(ink, [letters[k]], { style: opt.style, frame: { base: 0, unit: 1, left: 0 } })[letters[k]];
        // look() misses the dots, which are not here yet.
        c = Math.min(6, look - (g.strokes.some(s => s.dot) ? 0.8 : 0)) + Math.max(0, apart - 14) * 0.03;
        // Ink that the letter does not need: two strokes for an l are rather an l and something else.
        c += Math.max(0, own.length - most(letters[k])) * 0.5;
      }
      costs.set(key, c);
      return c;
    };
    best[0][0] = 0;
    for (let k = 1; k <= K; k++) {
      const top = most(letters[k - 1]) + 2;
      for (let j = k; j <= m - (K - k); j++) {
        for (let i = Math.max(k - 1, j - top); i < j; i++) {
          if (best[k - 1][i] >= INF) continue;
          const c = best[k - 1][i] + cost(k - 1, i, j);
          if (c < best[k][j]) { best[k][j] = c; from[k][j] = i; }
        }
      }
    }
    if (best[K][m] >= INF) return null;
    const out = [];
    for (let k = K, j = m; k > 0; k--) { const i = from[k][j]; out.unshift({ strokes: body.slice(i, j), cost: cost(k - 1, i, j) }); j = i; }
    return out;
  }
  /** How many strokes a letter is written with at the most, dots aside. */
  const many = new Map();
  function most(ch) {
    if (!many.has(ch)) { const g = GL.glyph(ch); many.set(ch, Math.max(...[g, ...g.also].map(f => f.strokes.filter(s => !s.dot).length))); }
    return many.get(ch);
  }

  /*
    Hands the dots out from left to right, so that they stand as near their
    letters as can be and every letter has as many as it should: the two of an
    ö and the one of the j beside it are told apart by their number. One that
    is far from every letter is nobody's.
  */
  function hand(dots, letters) {
    const m = dots.length, K = letters.length;
    if (!m || !K) return;
    const row = dots.slice().sort((a, b) => a.mid - b.mid), need = letters.map(l => GL.glyph(l.char).strokes.filter(q => q.dot).length);
    const best = Array.from({ length: K + 1 }, () => new Array(m + 1).fill(Infinity)), from = Array.from({ length: K + 1 }, () => new Array(m + 1).fill(0));
    best[0][0] = 0;
    for (let k = 1; k <= K; k++) for (let j = 0; j <= m; j++) for (let i = 0; i <= j; i++) {
      const own = row.slice(i, j), n = own.length - need[k - 1];
      const c = best[k - 1][i] + own.reduce((s, d) => s + Math.abs(d.mid - letters[k - 1].mid), 0) + (n > 0 ? 60 * n : -30 * n);
      if (c < best[k][j]) { best[k][j] = c; from[k][j] = i; }
    }
    for (let k = K, j = m; k > 0; k--) { const i = from[k][j], l = letters[k - 1]; l.dots = row.slice(i, j).filter(d => Math.abs(d.mid - l.mid) < 110); j = i; }
  }

  /*
    What was written, letter by letter.

      ink     the strokes as they were written, in px
      text    what it should say; spaces part the words
      opt     frame { base, unit, left }, style, left, as in judge(), and
              hard, as in neat()

    Gives { ok, letters: [{ char, at, strokes, v, n, box }], measures, stops }
    where v is what judge() says and n what neat() says, and stops how many
    full stops and commas there should be and are; or { ok: false, why }:
    'joined' if letters hang together, 'few' if some are missing, 'other' if
    it does not look like what it should say.
  */
  function read(ink, text, opt) {
    const chars = [...text].map((c, at) => ({ c, at })).filter(q => GL.has(q.c)), all = measure(ink, opt.frame);
    if (!all.length) return { ok: false, why: 'few', letters: [] };
    const dotted = chars.filter(q => GL.glyph(q.c).strokes.some(s => s.dot));
    const marks = [], body = [];
    for (const s of all) (isMark(s, all) ? marks : body).push(s);
    const want = [...text].filter(c => STOPS.includes(c)).length, low = want ? body.filter(s => isStop(s, all)) : [], left = body.length - low.length;
    // A speck of ink, from a pen that brushed the glass, is nobody's.
    const real = body.filter(s => !low.includes(s) && (s.size > 7 || left <= chars.length));
    real.sort((a, b) => a.mid - b.mid);
    const wide = chars.map(q => Math.max(GL.glyph(q.c).body.w, 30));
    if (real.length < chars.length) {
      const longest = Math.max(...real.map(s => s.box.w));
      return { ok: false, why: longest > Math.max(...wide) * 1.5 + 20 ? 'joined' : 'few', letters: [] };
    }
    const parts = share(real, chars.map(q => q.c), opt);
    if (!parts) return { ok: false, why: real.some(s => s.box.w > Math.max(...wide) * 1.7 + 25) ? 'joined' : 'other', letters: [] };
    const letters = parts.map((p, k) => { const lists = p.strokes.map(s => s.pts); return { char: chars[k].c, at: chars[k].at, cost: p.cost, own: p.strokes, box: GL.boxOf(lists), st: GL.storeys(lists), mid: middle(lists) }; });
    // The dots belong to the dotted letters; if there are none, to whatever they stand above.
    hand(marks, dotted.length ? letters.filter(l => dotted.some(d => d.at === l.at)) : letters);
    const frame = { base: 0, unit: 1, left: 0 };
    let sum = 0;
    for (const l of letters) {
      const strokes = [...l.own, ...(l.dots || [])].sort((a, b) => a.index - b.index);
      l.strokes = strokes.map(s => s.index);
      l.v = J.judge(strokes.map(s => s.pts), l.char, { frame, style: opt.style, left: opt.left });
      l.n = J.neat(l.v, opt.hard);
      l.full = GL.boxOf(strokes.map(s => s.pts));
      delete l.own; delete l.dots;
      sum += l.cost;
    }
    if (sum / letters.length > MOST / 2 || letters.some(l => l.cost > MOST)) return { ok: false, why: real.some(s => s.box.w > Math.max(...wide) * 1.7 + 25) ? 'joined' : 'other', letters };
    return { ok: true, letters, measures: evenness(letters, text, opt.hard), stops: { want, got: Math.min(want, low.length) } };
  }

  // ── The word as a whole ──────────────────────────────────────────────────

  const mean = v => v.reduce((a, b) => a + b, 0) / Math.max(v.length, 1);
  /** How much a row of numbers spreads: the mean distance from its middle one, which a single slip does not upset. */
  const spread = v => { if (v.length < 2) return 0; const s = v.slice().sort((a, b) => a - b), mid = s[s.length >> 1]; return mean(v.map(q => Math.abs(q - mid))); };

  /** The room between two letters, where they come closest to each other at the same height. */
  function gap(a, b) {
    const both = [0, 1, 2].filter(i => a.st[i] && b.st[i]).map(i => b.st[i].x0 - a.st[i].x1);
    return both.length ? Math.min(...both) : b.box.x0 - a.box.x1;
  }

  /*
    Four things that make a line easy to read, each from 0 (all over the
    place) to 1 (as in print):

      line    the letters stand on the line
      size    letters of the same kind are as high as each other
      lean    they lean the same way
      space   they stand evenly apart, neither in each other's way nor adrift

    `hard` is above 1 for somebody who wants it stricter, below 1 for somebody
    who has just begun.
  */
  function evenness(letters, text, hard = 1) {
    const n = letters.filter(l => l.n), grade = (bad, good, poor) => Math.max(0, Math.min(1, 1 - (bad * hard - good) / (poor - good)));
    // How much lower than it should be a letter is, for one of a small letter's height; where it stands is another matter.
    const foot = n.map(l => l.n.foot), low = n.map(l => (1 - l.n.size) * GL.X);
    const leans = n.filter(l => l.v.glyph.body.h > 60 && l.v.fit && !'oOöÖsSzZ'.includes(l.char)).map(l => l.v.fit.b / l.v.fit.a);
    const gaps = [], wide = [];
    for (let k = 1; k < letters.length; k++) {
      (/\s/.test(text.slice(letters[k - 1].at + 1, letters[k].at)) ? wide : gaps).push(gap(letters[k - 1], letters[k]));
    }
    const out = {
      line: { value: grade(mean(foot.map(Math.abs)), 5, 28), by: mean(foot) },
      size: { value: grade(mean(low.map(Math.abs)) * 0.6 + spread(low) * 0.8, 6, 34), by: mean(low) },
      lean: { value: leans.length > 1 ? grade(spread(leans) + Math.max(0, Math.abs(mean(leans)) - 0.12) * 0.7, 0.035, 0.19) : null, by: mean(leans) },
      space: { value: gaps.length > 1 ? grade(spread(gaps) + Math.max(0, 4 - Math.min(...gaps)) * 0.4 + Math.max(0, mean(gaps) - 45) * 0.5, 5, 32) : null, by: mean(gaps) },
    };
    out.words = wide.length ? { value: grade(Math.max(0, mean(gaps.length ? gaps : [12]) + 26 - Math.min(...wide)), 0, 30), by: Math.min(...wide) } : { value: null, by: 0 };
    return out;
  }

  /** The one thing to think of in the next word, or '' when there is nothing worth saying. */
  function advice(m) {
    const list = Object.entries(m).filter(e => e[1].value !== null && e[1].value < 0.62).sort((a, b) => a[1].value - b[1].value);
    if (!list.length) return '';
    const [kind, q] = list[0];
    switch (kind) {
      case 'line': return q.by > 4 ? 'Bokstäverna hamnar under linjen. Låt dem stå på den.' : q.by < -4 ? 'Bokstäverna svävar. Låt dem stå på linjen.' : 'Sikta på linjen: alla bokstäver står på den.';
      case 'size': return q.by > 8 ? 'Skriv lite större, så att bokstäverna når mittlinjen.' : q.by < -8 ? 'Skriv lite mindre, så att bokstäverna stannar vid mittlinjen.' : 'Gör alla små bokstäver lika höga.';
      case 'lean': return Math.abs(q.by) > 0.2 ? (q.by > 0 ? 'Bokstäverna lutar mycket åt höger. Försök hålla dem rakare.' : 'Bokstäverna lutar åt vänster. Vrid pappret eller plattan lite i stället.') : 'Låt alla bokstäver luta åt samma håll.';
      case 'words': return 'Lämna lite mer plats mellan orden, ungefär ett litet o.';
      default: return q.by > 40 ? 'Skriv bokstäverna lite närmare varandra.' : q.by < 6 ? 'Ge bokstäverna lite mer plats, så att de inte går ihop.' : 'Lämna lika mycket plats mellan alla bokstäver.';
    }
  }

  /** Letters a minute, from the first touch of the pen to the last; 0 if the clock cannot be believed. */
  function pace(ink, count) {
    const t = ink.flatMap(r => r.map(q => q.t)).filter(Number.isFinite);
    if (t.length < 2 || !count) return 0;
    const ms = Math.max(...t) - Math.min(...t);
    const n = ms > 0 ? count * 60000 / ms : 0;
    return n <= QUICKEST ? n : 0;
  }

  /** Whether something is still to come: a letter without its bar, its dot or its ring, one that is no letter yet, a full stop. */
  const unfinished = r => r.stops.got < r.stops.want || r.letters.some(l => l.v.way === 'none' || l.v.faults.some(f => f.kind === 'lost'));

  const api = { STOPS, read, share, measure, evenness, advice, pace, spread, unfinished };
  if (node) module.exports = api;
  root.BK_LINE = api;
})(typeof window !== 'undefined' ? window : globalThis);
