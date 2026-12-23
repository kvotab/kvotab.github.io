/* ==========================================================================
   SVENSK_TEXT.HTML, THE PAGE: WHAT EVERY PART OF IT USES

   English subtitles in, Swedish subtitles out, in the browser and for free.
   The page is the svensk_text-ui files, loaded in this order
   (svensk_text.html):

     svensk_text-ui-core      the state, the settings, the subtitles being
                              worked on, the check of them all, and the steps
                              that can be taken back
     svensk_text-ui-engines   the two translators and a run
     svensk_text-ui-stage     the preview screen, the film, the timeline
     svensk_text-ui-list      the list, its filters, the search, the editing
     svensk_text-ui-panels    the run's card, the chosen subtitle's panel, the
                              times and the saving
     svensk_text-ui-files     opening and closing files, films among them, and
                              what this browser keeps
     svensk_text-ui-topics    what the (i) panels say
     svensk_text-ui           the controls, the keys, and the page started

   What is done to the text is not here: that is svensk_text-core.js,
   svensk_text-shorter.js, svensk_text-work.js and svensk_text-film.js, four
   files with no page in them, which the tests run in Node.

   One global, ST, which these files share; the browser tests read it, and
   nothing else does. Each file is one function, given ST as `ui`:

     - what it uses of the files before it, it takes from ui by name at its top;
     - what the files after it use of it, it gives ui at its end;
     - what it uses of a file after it, it reads as ui.name where it is used --
       never while the files load, when that name is not there yet;
     - what changes and is read by more than one file is a field of `S`, the
       state, since a name taken from ui is the value it had when the file
       loaded.

   svensk_text/tests/test-ui-files.js checks that the files keep to this.
   ========================================================================== */
const ST = {};
(function (ui) {
  'use strict';

  const { stripTags, normalizeCue, speakerLabels, isAdvert, ordinaryLetters, cleanSDH, collectNames, computeQA, nextActiveIn, planTimes, lostNames, roomFor, continues, polish, visLen } = ST_CORE;
  const { shorten } = ST_SHORTER;

  const $ = (s, r) => (r || document).querySelector(s);
  const DEFAULTS = {
    engine: 'chrome', engineChosen: false, audience: 'adult', maxLen: 42, dash: 'nospace', sdh: 'remove', fillers: true, extend: true, borrow: false,
    encoding: 'utf8bom', format: 'srt', both: false, words: true,
  };
  const CPS = { adult: 17, quick: 20, kids: 13 };
  const S = {
    p: null, set: { ...DEFAULTS }, sel: 1, filter: 'all', kind: '', q: '', qa: [], help: new Map(), short: new Map(), names: new Set(), labels: new Set(),
    job: { running: false }, queue: new Set(), hist: { back: [], fwd: [] }, rows: new Map(), dirty: new Set(), frame: 0, stale: false,
    editing: 0, play: null, film: null, wide: true, kept: true,
    chrome: { state: 'checking', tr: null }, opus: { state: 'idle', pipe: null, loading: null, progress: 0 }, memo: { chrome: new Map(), opus: new Map() },
  };

  /* ---------- small pieces of page ---------- */
  function el(tag, cls, text, more) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    for (const [k, v] of Object.entries(more || {})) if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v);
    return e;
  }
  const button = (text, action, cls = 'st-btn st-btn-sm', more) => el('button', cls, text, { type: 'button', 'data-on-click': action, ...more });
  function chip(text, level, title) {
    const s = el('span', 'st-chip' + (level ? ' st-' + level : ''), text);
    if (title) s.title = title;
    return s;
  }
  const plural = (n, one, many) => `${n.toLocaleString('en')} ${n === 1 ? one : many || one + 's'}`;

  // Text with <i>, <b> and <u>, and nothing else, as formatting.
  function renderRich(at, text) {
    at.replaceChildren();
    const stack = [at], re = /<(\/?)([ibu])>|([^<]+|<)/gi, t = String(text ?? '').replace(/\{\\[^}]*\}/g, '');
    let m;
    while ((m = re.exec(t))) {
      const top = stack[stack.length - 1];
      if (m[2]) {
        if (m[1]) { if (stack.length > 1) stack.pop(); }
        else { const tag = m[2].toLowerCase(), e = document.createElement(tag === 'i' ? 'em' : tag === 'b' ? 'strong' : 'u'); top.appendChild(e); stack.push(e); }
      } else top.appendChild(document.createTextNode(m[3]));
    }
  }

  // The answer to something done to the list, beside the search: what happened, or why it did not.
  let sayTimer = 0;
  function say(text, kind, undo) {
    const s = $('#st-say');
    clearTimeout(sayTimer);
    s.replaceChildren();
    s.hidden = !text;
    if (!text) return;
    s.dataset.kind = kind || 'info';
    s.append(text);
    if (undo) s.append(' ', button('Undo', 'st:undo', 'st-link'));
    // In a narrow window it lies over the page's foot, and has to go by itself.
    if (!S.wide) sayTimer = setTimeout(() => say(''), 7000);
  }

  /* ---------- the settings as the core takes them ---------- */
  function opts(more) {
    const s = more ? { ...S.set, ...more } : S.set;
    return { cps: CPS[s.audience] || 17, maxLen: Math.min(60, Math.max(30, parseInt(s.maxLen, 10) || 42)), dash: s.dash, extend: !!s.extend, borrow: !!s.borrow,
      sdh: s.sdh, fillers: !!s.fillers, encoding: s.encoding, format: s.format === 'vtt' ? 'vtt' : 'srt', both: !!s.both, labels: S.labels };
  }

  /* ---------- the project ---------- */
  // A subtitle: n, start, end; raw, the English of the file (in ordinary letters, where the file is all capitals),
  // and en, what goes to the translator; removed, when that leaves nothing; sv, the Swedish (null before there is
  // any), mt, what the translator's steps made of it, and by, who wrote it: 'google' (either translator),
  // 'phrasebook', 'you' or 'file' (a Swedish file); ok, the Swedish you have said is all right as it is; kept, in or
  // out by its own Keep (true) or Leave out (false), whatever the page would do with it.
  function makeProject(name, parsed, kind, { kept, swedish } = {}) {
    parsed.sort((a, b) => a.start - b.start);
    const cues = parsed.map((c, i) => {
      const nc = normalizeCue(c.raw);
      return { n: i + 1, start: c.start, end: c.end, raw: swedish ? '' : nc.text, pos: nc.pos, ital: nc.ital, en: '', removed: false, sv: swedish ? nc.text : null, mt: null, why: '', by: swedish ? 'file' : '', err: '', pieces: null };
    });
    if (kept) cues.forEach((c, i) => { if (kept[i] != null) c.kept = kept[i]; });
    const texts = ordinaryLetters(cues);
    if (texts) cues.forEach((c, i) => { c.raw = texts[i]; });
    return prepare({ v: 2, name, kind, cues, phase: 'new', rev: 0, saved: 0, capitals: !!texts });
  }
  // The labels of who speaks, found over the whole file, and with them each subtitle's English.
  function prepare(p) {
    p.labels = [...speakerLabels(p.cues.map(c => c.raw))];
    applySDH(p.cues, S.set.sdh, new Set(p.labels));
    return p;
  }
  // The Swedish that is a person's work: a setting changed never takes it away.
  const own = c => c.by === 'you' || c.by === 'file';
  // Each subtitle's English, with or without its sound descriptions, as the setting says, and without what is not
  // from the film; a subtitle's own Keep or Leave out goes before both. A subtitle whose English changes loses the
  // Swedish made from the old English, unless you wrote it; one that is left out keeps its Swedish for when it
  // comes back. Returns the subtitles that now need translating.
  function applySDH(cues, mode, labels) {
    const todo = [];
    for (const c of cues) {
      if (!c.raw) { c.removed = c.kept === false; continue; }  // a Swedish subtitle with no English beside it
      const out = c.kept === false || (c.kept == null && isAdvert(c.raw));
      const en = out ? '' : (c.kept ?? mode === 'keep') ? c.raw : cleanSDH(c.raw, labels), removed = !stripTags(en).trim();
      if (en === c.en && removed === c.removed) continue;
      const said = !c.removed && !!c.en;                      // it had an English, which is another now
      c.en = en;
      c.removed = removed;
      if (removed) continue;
      if (c.sv != null && said) {
        if (own(c)) c.why = 'The English changed with the setting for sound descriptions. Check the Swedish.';
        else blank(c);
      }
      if (c.sv == null) todo.push(c.n);
    }
    return todo;
  }
  const blank = c => { Object.assign(c, { sv: null, mt: null, why: '', by: '', err: '' }); delete c.ok; };
  // What a subtitle is that the page leaves out by itself, whether it is left out or not; '' for any other.
  const besides = c => (!c.raw ? '' : isAdvert(c.raw) ? 'Advert or credit' : stripTags(cleanSDH(c.raw, S.labels)).trim() ? '' : 'Sound description');
  const leftOut = c => (besides(c) ? besides(c) + ', left out' : 'Left out');
  const isLive = c => !c.removed && (!!c.en || c.sv != null);
  const isPending = c => !c.removed && !!c.en && c.sv == null;
  const pendingIds = () => S.p.cues.filter(isPending).map(c => c.n);
  const inRun = c => S.job.running && S.job.ids.has(c.n);
  const needsLook = c => { const q = S.qa[c.n - 1]; return !!q && (q.level === 'warn' || q.level === 'bad'); };
  const unsaved = () => S.p.kind === 'file' && S.p.rev !== S.p.saved && S.p.cues.some(c => c.sv != null);

  function setProject(p, sel) {
    ui.stopPlay(true);
    S.p = p;
    S.at = null;
    S.hist = { back: [], fwd: [] };
    S.editing = 0;
    S.filter = 'all'; S.kind = ''; S.q = '';
    $('#st-q').value = '';
    say('');
    const first = p.cues.find(c => !c.removed) || p.cues[0];
    S.sel = sel && p.cues[sel - 1] ? sel : first ? first.n : 1;
    relist();
  }
  // The list anew: another project, or subtitles put in or taken out.
  function relist() {
    S.qa = [];
    S.labels = new Set(S.p.labels);
    S.names = collectNames(S.p.cues);
    S.sel = Math.min(Math.max(1, S.sel), S.p.cues.length);
    recheck();
    S.dirty.clear();
    ui.buildList();
    ui.renderAll();
  }

  /* ---------- the check of every subtitle, and what would help it ---------- */
  // Some 10 ms for a film, so it is done for the whole list each time: a time borrowed from one subtitle is
  // another one's, and a name counts as lost by how the rest of the file treats it.
  const mark = q => q.level + q.cps.toFixed(2) + '|' + q.start + '|' + q.end + '|' + q.fine + q.issues.map(i => i.msg).join('|');
  function recheck() {
    const cues = S.p.cues, o = opts(), was = S.qa;
    S.stale = false;
    o.names = S.names;
    o.lost = lostNames(cues, S.names);
    o.near = c => [cues[c.n - 2], cues[c.n]].filter(x => x && !x.removed).map(x => x.sv || '').join('\n');
    const at = planTimes(cues, o), old = S.help;
    S.qa = cues.map((c, i) => computeQA(c, nextActiveIn(cues, c.n), o, at[i]));
    S.help = new Map();
    cues.forEach((c, i) => {
      const h = helpFor(c, S.qa[i], o), was_ = old.get(c.n);
      if (h) S.help.set(c.n, h);
      if (!was[i] || mark(was[i]) !== mark(S.qa[i]) || (h ? h.key : '') !== (was_ ? was_.key : '')) S.dirty.add(c.n);
    });
  }
  // For a subtitle too fast to read or with a line too long: the wording that keeps the most of it and fits,
  // or, for one sentence cut over two subtitles that are both short, the two as one.
  function helpFor(c, q, o) {
    if (!c.sv || q.fine || !q.issues.some(x => x.code === 'cps' || x.code === 'len' || x.code === 'lines')) return null;
    const max = Math.max(3, roomFor(q.end - q.start, o)), id = `${max}|${o.maxLen}|${c.sv}`;
    const fits = t => { const l = polish(t, o).split('\n'); return l.length < 3 && l.every(x => visLen(x) <= o.maxLen); }, count = t => t.split('\n').reduce((n, l) => n + visLen(l), 0);
    if (!S.short.has(id)) S.short.set(id, shorten(c.sv, { max, names: S.names, ok: fits }));
    let short = S.short.get(id), join = 0;
    if (short && short.chars > q.chars - 2) short = null;
    if (!(short && short.fits) && c.en && q.issues.some(x => x.code === 'cps')) {
      const cues = S.p.cues, a = [...cues.slice(0, c.n - 1)].reverse().find(isLive), b = nextActiveIn(cues, c.n);
      const good = (x, y) => {
        if (!x || !y || !x.en || !y.en || !x.sv || !y.sv || !continues(x.en, y.en, y.start - x.end)) return false;
        const { cue } = ST_WORK.pair(x, y, o);
        return !!cue && fits(cue.sv) && count(cue.sv) <= roomFor(y.end - x.start, o);
      };
      if (good(c, b)) join = c.n; else if (good(a, c)) join = a.n;
    }
    return short || join ? { short, join, key: id + '|' + join } : null;
  }

  /* ---------- drawing what has changed ---------- */
  // While a run fills the list, rows are redrawn a few times a second rather than once a sentence.
  function touch(ns) {
    for (const n of ns || []) S.dirty.add(n);
    S.stale = true;
    if (!S.frame) S.frame = S.job.running || document.hidden ? -setTimeout(flush, S.job.running ? 120 : 30) : requestAnimationFrame(flush);
  }
  function flush() {
    if (S.frame < 0) clearTimeout(-S.frame); else cancelAnimationFrame(S.frame);
    S.frame = 0;
    if (S.stale) recheck();
    const seen = S.dirty.has(S.sel);
    ui.drawRows(S.dirty);
    S.dirty.clear();
    ui.renderCounts();
    ui.renderRun();
    ui.renderSave();
    ui.drawTimeline(true);
    if (seen) { ui.renderNow(); if (!S.play) ui.renderStage(); }
  }

  /* ---------- steps that can be taken back ---------- */
  const STEPS = 100;
  // Everything that changes the list by hand goes through here. `ns` are the subtitles `fn` may change, null
  // for all of them or for another list in the list's place. With `onto`, a step that this one goes on with, the
  // two are one step to take back, as long as nothing else has been done since. Returns the step that is kept,
  // or null when nothing changed.
  function change(label, ns, fn, onto) {
    if (S.editing) ui.commitEdit();       // what is typed was typed before this, and must not be put over it after
    const st = ST_WORK.step(S.p, label, ns, fn), back = S.hist.back;
    if (!st) return null;
    const one = !!onto && !!onto.items && !!st.items && back[back.length - 1] === onto;
    if (one) { if (!ST_WORK.follow(onto, st).items.length) back.pop(); }
    else { back.push(st); if (back.length > STEPS) back.shift(); }
    S.hist.fwd = [];
    after(st);
    return one ? onto : st;
  }
  function after(st) {
    S.p.rev = (S.p.rev || 0) + 1;
    if (st.items) { touch(st.items.map(it => it.n)); if (st.items.some(it => 'en' in it.to)) S.names = collectNames(S.p.cues); }
    else relist();
    ui.renderHistory();
    ui.scheduleSave();
  }
  function takeBack(from, to, move, said) {
    if (S.editing) ui.commitEdit();
    const st = S.hist[from][S.hist[from].length - 1];
    if (!st) return;
    // A run numbers the subtitles it is translating: none may come or go under it.
    if (!st.items && blocked()) return;
    S.hist[from].pop();
    S.hist[to].push(st);
    const at = st.items ? st.items[0].n : firstDifference(st), was = S.sel;
    const todo = ui.moveEnglish(st, () => move(S.p, st));
    S.sel = Math.min(at, S.p.cues.length);
    after(st);
    touch([was, ...todo]);              // the one chosen before is drawn anew too: it no longer is
    flush();
    ui.select(S.sel, 'near');
    say(`${said}: ${st.label}.`);
    ui.timesSay('');                    // and what the times panel said of it no longer holds
    ui.retranslate(todo);
  }
  const firstDifference = st => { let i = 0; while (i < st.before.length && i < st.after.length && JSON.stringify(st.before[i]) === JSON.stringify(st.after[i])) i++; return Math.min(i, st.before.length - 1) + 1; };
  const undo = () => takeBack('back', 'fwd', ST_WORK.back, 'Undone');
  const redo = () => takeBack('fwd', 'back', ST_WORK.again, 'Done again');
  // What has to wait for a run says so.
  function blocked() {
    if (!S.job.running) return false;
    say('Wait for the translation to finish, or stop it, to do that.', 'warn');
    return true;
  }

  // What the files after this one use of it.
  Object.assign(ui, {
    S, $, DEFAULTS, el, button, chip, plural, renderRich, say, opts, makeProject, prepare, applySDH, own, blank, besides, leftOut, isLive, isPending, pendingIds,
    inRun, needsLook, unsaved, setProject, recheck, touch, flush, change, undo, redo, blocked,
  });
}(ST));
