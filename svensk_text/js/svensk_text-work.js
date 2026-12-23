/* ==========================================================================
   SVENSK TEXT - what is done to the list of subtitles (svensk_text.html)

   Plain functions over the list, with no page in them, so test-work.js can
   run them in Node:

     - a step that can be taken back and made again: which fields of which
       subtitles a change touched, or the whole list where it put in or took
       out subtitles;
     - the times moved by so many seconds, or stretched, by a frame rate or by
       two places where it is known when the line is said in the film;
     - two subtitles joined into one, and one split into two;
     - a finished Swedish file laid beside the English by its times;
     - which language a text is in, as far as this page needs to know.

   A list is an array of subtitles numbered from 1 (n), in the order of their
   start. Nothing here changes a subtitle of the list it is given, except
   back() and again(), which are asked to.
   ========================================================================== */

const ST_WORK = (() => {
  const C = typeof ST_CORE !== 'undefined' ? ST_CORE : require('./svensk_text-core.js');
  const { stripTags, visLen, isDialogue, polish, splitForParts, normalizeCue } = C;

  /* ---------- steps ---------- */
  const copy = c => ({ ...c });
  const same = (a, b) => a === b || (!!a && !!b && typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b));

  // The subtitles numbered in `ns` as they are now, or all of them when ns is null. diff() then says what has
  // been done to them since, as a step, or null when nothing has. A list put in the other's place is a step of
  // its own kind: it holds both lists whole.
  const snap = (p, ns) => ({ list: p.cues, ns, was: ns ? ns.map(n => copy(p.cues[n - 1])) : p.cues.map(copy) });
  function diff(p, label, { list, ns, was }) {
    if (p.cues !== list) return ns ? null : { label, before: was, after: p.cues.map(copy) };
    const items = [];
    was.forEach((old, k) => {
      const now = list[ns ? ns[k] - 1 : k], from = {}, to = {};
      for (const key of new Set([...Object.keys(old), ...Object.keys(now)])) if (!same(old[key], now[key])) { from[key] = old[key]; to[key] = now[key]; }
      if (Object.keys(to).length) items.push({ n: now.n, from, to });
    });
    return items.length ? { label, items } : null;
  }
  function step(p, label, ns, fn) {
    const before = snap(p, ns);
    fn();
    return diff(p, label, before);
  }
  function put(p, st, which) {
    if (!st.items) { p.cues = st[which === 'from' ? 'before' : 'after'].map(copy); return; }
    for (const it of st.items) {
      const c = p.cues[it.n - 1];
      for (const [k, v] of Object.entries(it[which])) { if (v === undefined) delete c[k]; else c[k] = v; }
    }
  }
  // Step b, done right after a and going on with it, as one step with it: one more press of an arrow key in a
  // time. Both have to be of the kind that names its subtitles. What the two together leave as it was is not in
  // the step: with nothing left in it, it has no items.
  function follow(a, b) {
    const by = new Map(a.items.map(it => [it.n, it]));
    for (const it of b.items) {
      const m = by.get(it.n);
      if (!m) { a.items.push(it); continue; }
      for (const k of Object.keys(it.to)) { if (!(k in m.from)) m.from[k] = it.from[k]; m.to[k] = it.to[k]; }
    }
    for (const it of a.items) for (const k of Object.keys(it.to)) if (same(it.from[k], it.to[k])) { delete it.from[k]; delete it.to[k]; }
    a.items = a.items.filter(it => Object.keys(it.to).length);
    return a;
  }
  const back = (p, st) => put(p, st, 'from');
  const again = (p, st) => put(p, st, 'to');

  /* ---------- times ---------- */
  const number = list => list.map((c, i) => (c.n === i + 1 ? c : { ...c, n: i + 1 }));
  // Every time of the subtitles from number `from` on put through t -> t * factor + ms. Returns { cues }, or
  // { why } when one of them would come before the film begins or before the one that stays.
  function retime(cues, { factor = 1, ms = 0, from = 1 } = {}) {
    const f = t => Math.round(t * factor + ms), first = cues[from - 1], last = cues[from - 2];
    if (!first) return { why: 'There is no subtitle to move.' };
    if (f(first.start) < 0) return { why: `Subtitle ${first.n} would start before the film does.` };
    if (last && f(first.start) < last.start) return { why: `Subtitle ${first.n} would come before subtitle ${last.n}, which stays where it is.` };
    return { cues: cues.map((c, i) => (i < from - 1 ? c : { ...c, start: f(c.start), end: f(c.end) })) };
  }
  // The straight line through two places: the subtitle that stands at a.at is said at a.to, and so for b. One
  // place, or two that are close together, say how much to move and nothing about the pace.
  function through(a, b) {
    if (!b || Math.abs(b.at - a.at) < 60000) return { factor: 1, ms: a.to - a.at };
    const factor = (b.to - a.to) / (b.at - a.at);
    return { factor, ms: a.to - a.at * factor };
  }
  // One subtitle's own times: { cues }, or { why }. It keeps its place in the list, and at least 0.3 s.
  function setTimes(cues, n, start, end) {
    const c = cues[n - 1], before = cues[n - 2], after = cues[n];
    if (!c) return { why: 'There is no subtitle here.' };
    if (start < 0) return { why: 'It would start before the film does.' };
    if (end - start < 300) return { why: 'It has to end at least 0.3 s after it starts.' };
    if (before && start < before.start) return { why: `It would start before subtitle ${before.n}.` };
    if (after && start > after.start) return { why: `It would start after subtitle ${after.n}.` };
    return { cues: cues.map(x => (x === c ? { ...c, start, end } : x)) };
  }

  /* ---------- joining and splitting ---------- */
  const flat = t => String(t ?? '').split('\n').join(' ').replace(/ {2,}/g, ' ').trim();
  const nextTo = (cues, n) => cues.slice(n).find(c => !c.removed) || null;
  // A subtitle made of others: what was said about the old ones (a note, that it is all right) does not hold for it.
  function fresh(c) { const x = { ...c, mt: null, why: '', err: '', pieces: null, notes: [] }; delete x.ok; return x; }
  // Two subtitles as one: one text or, with `two` or where one of them has two speakers already, a line for
  // each speaker; from the start of the first to the end of the second. Returns { cue } or { why }.
  function pair(a, b, o, two = false) {
    if (b.end - a.start > 7000) return { why: `Together they would be on screen for ${((b.end - a.start) / 1000).toFixed(1)} s. The limit is 7.` };
    if (a.removed || b.removed) return { why: 'A subtitle that is left out can’t be joined.' };
    if ((a.sv == null) !== (b.sv == null)) return { why: 'One of them is not translated yet.' };
    const lines = (t, dash) => (isDialogue(t) ? t.split('\n') : [dash + flat(t).replace(/^((?:<[^>]+>)*)[-–—]\s*/, '$1')]);
    const put = (x, y, dash) => (!stripTags(x || '').trim() ? y || '' : !stripTags(y || '').trim() ? x
      : two || isDialogue(x) || isDialogue(y) ? [...lines(x, dash), ...lines(y, dash)].join('\n') : flat(x) + ' ' + flat(y));
    // Italics over one of the two go inside the text.
    const lean = a.ital === b.ital ? (c, t) => t : (c, t) => (c.ital && stripTags(t || '').trim() ? `<i>${flat(t)}</i>` : t);
    const cue = fresh({ ...a, end: b.end, ital: !!(a.ital && b.ital), en: put(lean(a, a.en), lean(b, b.en), '- '), raw: put(lean(a, a.raw), lean(b, b.raw), '- '),
      sv: a.sv == null ? null : polish(put(lean(a, a.sv), lean(b, b.sv), '-'), o), by: a.by === b.by ? a.by : 'you' });
    delete cue.kept;
    if (a.kept || b.kept) cue.kept = true;
    return { cue };
  }
  function join(cues, n, o, two = false) {
    const a = cues[n - 1], b = a && nextTo(cues, n);
    if (!b) return { why: 'This is the last subtitle.' };
    const { cue, why } = pair(a, b, o, two);
    // A sound description between them that is left out goes: there is no longer a place for it.
    return why ? { why } : { cues: number(cues.filter(c => c.n < n || c.n >= b.n).map(c => (c === b ? { ...cue, n } : c))), n };
  }
  // Subtitle n as two: its two speakers, or its text divided where a sentence or a clause ends, and the time
  // in proportion to the text, with two frames between them.
  function split(cues, n, o) {
    const c = cues[n - 1];
    if (!c || c.removed) return { why: 'There is no subtitle here to split.' };
    if (c.end - c.start < 1200) return { why: `It is on screen for ${((c.end - c.start) / 1000).toFixed(1)} s, which is too short to split.` };
    const said = c.sv || c.en || '';
    if (!isDialogue(said) && stripTags(said).split(/\s+/).filter(Boolean).length < 2) return { why: 'One word can’t be split.' };
    const plain = t => t.replace(/^((?:<[^>]+>)*)\s*[-–—]\s*/, '$1');
    // A tag open over the division is closed before it and opened again after.
    const shut = ([x, y]) => { for (const k of ['i', 'b', 'u']) if ((x.match(new RegExp(`<${k}>`, 'g')) || []).length > (x.match(new RegExp(`</${k}>`, 'g')) || []).length) { x += `</${k}>`; y = `<${k}>` + y; } return [x, y]; };
    const two = (t, w) => {
      if (!t) return [t, t];
      if (isDialogue(t)) { const l = t.split('\n'); return [plain(l[0]), l.length > 2 ? l.slice(1).join('\n') : plain(l[1])]; }
      return shut(splitForParts(flat(t), w));
    };
    const en = two(c.en, [1, 1]), sv = two(c.sv, c.en ? en.map(t => Math.max(1, visLen(t))) : [1, 1]);
    const w = (c.sv ? sv : en).map(t => Math.max(1, visLen(t || ''))), dur = c.end - c.start, gap = 84;
    const least = Math.min(833, (dur - gap) / 2), first = Math.max(least, Math.min(dur - gap - least, (dur - gap) * w[0] / (w[0] + w[1])));
    const make = (k, start, end) => fresh({ ...c, start: Math.round(start), end: Math.round(end), en: en[k], raw: en[k], sv: c.sv == null ? null : c.sv ? polish(sv[k], o) : '' });
    return { cues: number(cues.flatMap(x => (x === c ? [make(0, c.start, c.start + first), make(1, c.start + first + gap, c.end)] : [x]))), n };
  }

  /* ---------- a finished Swedish file beside the English ---------- */
  const even = t => stripTags(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  // The Swedish keeps its own subtitles, its times and its words. Each English one goes beside the Swedish one
  // it shares the most time with; one that shares time with none stands by itself, not translated yet, and so
  // does one that stands in the Swedish file in English still. `english` are subtitles of a list (raw, start,
  // end), `swedish` what parseSubtitles gave. Returns { cues, both, only }: how many Swedish ones found their
  // English, and how many did not.
  function beside(english, swedish) {
    const list = swedish.map(s => { const nc = normalizeCue(s.raw); return { start: s.start, end: s.end, sv: nc.text, ital: nc.ital, pos: nc.pos, got: [] }; }).sort((a, b) => a.start - b.start);
    const alone = [];
    let from = 0;
    for (const e of english) {
      while (from < list.length && list[from].end < e.start - 2000) from++;
      let best = null, most = 0;
      for (let i = from; i < list.length && list[i].start < e.end + 2000; i++) {
        const s = list[i], shared = Math.min(e.end, s.end) - Math.max(e.start, s.start);
        // Apart, but starting at almost the same time, still counts a little; what they share decides.
        const g = shared > 0 ? shared / Math.max(1, Math.min(e.end - e.start, s.end - s.start)) : Math.abs(e.start - s.start) < 700 ? 0.1 : 0;
        if (g > most) { most = g; best = s; }
      }
      if (best && most > 0.08) best.got.push(e); else alone.push(e);
    }
    const out = [];
    let both = 0, only = 0;
    for (const s of list) {
      const raw = s.got.map(e => (s.got.length > 1 && !isDialogue(e.raw) ? flat(e.raw) : e.raw)).join('\n'), still = !!raw && even(raw) === even(s.sv) && /\s/.test(even(raw));
      if (raw) both++; else only++;
      out.push({ start: s.start, end: s.end, raw, pos: s.pos, ital: s.ital, sv: still ? null : s.sv, by: still ? '' : 'file' });
    }
    for (const e of alone) out.push({ start: e.start, end: e.end, raw: e.raw, pos: e.pos, ital: e.ital, sv: null, by: '' });
    out.sort((a, b) => a.start - b.start);
    return { cues: out.map((c, i) => ({ n: i + 1, en: '', removed: false, mt: null, why: '', err: '', pieces: null, ...c })), both, only };
  }

  /* ---------- which language ---------- */
  const EN = new Set("the you your and is are was what this that with have don't i'm it's of to not we they he she will would can just my me it in on be do no all".split(' '));
  const SV = new Set('och att det är jag inte som på för med har du vi ett den de han hon var vad kan ska så om min mig dig när här till av men skulle'.split(' '));
  // Danish and Norwegian have many of the Swedish words, and these beside them.
  const DA = new Set('og jeg ikke hvad hva hvor af nei hun noget noe noen meg deg'.split(' '));
  // 'en', 'sv' or '' (another one, or too little to tell). `texts`: the subtitles' texts.
  function language(texts) {
    let en = 0, sv = 0, da = 0, n = 0;
    for (const t of texts) for (const w of stripTags(t || '').toLowerCase().replace(/[‘’]/g, "'").match(/[\p{L}']+/gu) || []) { n++; if (EN.has(w)) en++; if (SV.has(w)) sv++; if (DA.has(w)) da++; }
    // Of a few words more of them have to be the language's own: German has "den" and "du", Dutch has "is".
    const few = n < 60;
    if (sv / n > (few ? 0.22 : 0.14) && sv > en * 1.5) return da > sv * 0.4 ? '' : 'sv';
    return en / n > (few ? 0.16 : 0.09) && en >= sv ? 'en' : '';
  }

  return { snap, diff, step, follow, back, again, retime, through, setTimes, pair, join, split, nextTo, beside, language };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = ST_WORK;
