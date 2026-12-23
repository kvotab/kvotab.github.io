/* ==========================================================================
   SVENSK_TEXT.HTML, THE PAGE: THE TWO TRANSLATORS AND A RUN

   The translating is done by one of two engines, both on the visitor's own
   computer:

     - Google's translator built into Chrome and Edge (the Translator API,
       Chrome 138 and later on a computer). The browser fetches its English
       to Swedish model the first time; create() needs the click that asked
       for it, which is why nothing is awaited before it in run().
     - OPUS-MT English to Swedish (University of Helsinki), run in the page
       with Transformers.js, for every other browser. It is fetched from
       jsDelivr and Hugging Face the first time it is chosen.

   Both are given one sentence at a time. Chrome's translator turns the line
   breaks of a longer text into blanks, so what comes back could not be told
   apart again; OPUS-MT loses sentences of a longer text, and in a batch the
   shorter ones come back with junk on the end. A sentence that a film says
   twice is translated once.

   What goes to either engine and what is done to what comes back is
   ST_CORE's business (svensk_text-core.js).
   ========================================================================== */
(function (ui) {
  'use strict';

  const {
    // svensk_text-ui-core.js
    S, opts, plural, own, blank, besides, isPending, pendingIds, needsLook, touch, applySDH, setProject, makeProject, flush, change, recheck,
  } = ui;
  const { SAMPLE_SRT, SAMPLE_GOOGLE, visLen, isDialogue, parseSubtitles, buildUnits, splitForParts, phrasebook, likeEnglish, postFix, polish, splitSentences, isNamesOnly, chunkUnits, collectNames, lostNames, putNameBack } = ST_CORE;

  const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
  const OPUS_MODEL = 'Xenova/opus-mt-en-sv';

  // Between two sentences the page draws, and hears what is pressed. It waits for a message to itself and not for
  // a timer: in a tab behind another a timer comes once a second at most, and a film would take many times as long.
  const breathe = () => new Promise(r => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { port1.close(); r(); };
    port2.postMessage(null);
  });

  /* ---------- Google's translator, in Chrome ---------- */
  // A browser built on Chrome without Google's models (the desktop apps that
  // embed Chromium) has the API and never answers; it counts as missing.
  const hasTranslator = () => !!(self.Translator && typeof self.Translator.availability === 'function');
  const withTimeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r('timeout'), ms))]);

  async function checkChrome() {
    let st = 'missing';
    if (hasTranslator()) {
      try { st = await withTimeout(self.Translator.availability({ sourceLanguage: 'en', targetLanguage: 'sv' }), 6000); }
      catch { st = 'unavailable'; }
    }
    S.chrome.state = st;
    if (!S.set.engineChosen) S.set.engine = st === 'missing' || st === 'unavailable' || st === 'timeout' ? 'opus' : 'chrome';
    ui.renderEngines();
    ui.renderRun();
  }
  async function chromeTranslator() {
    if (S.chrome.tr) return S.chrome.tr;
    if (!hasTranslator()) throw { code: 'chrome-missing' };
    S.chrome.tr = await self.Translator.create({
      sourceLanguage: 'en', targetLanguage: 'sv',
      monitor(m) {
        m.addEventListener('downloadprogress', e => {
          const v = e.total ? e.loaded / e.total : e.loaded;
          S.job.note = `Chrome is downloading Google’s English-to-Swedish model: ${Math.round(Math.min(1, v) * 100)}%`;
          ui.renderRun();
        });
      },
    });
    S.chrome.state = 'available';
    ui.renderEngines();
    return S.chrome.tr;
  }
  const sayChrome = async s => String(await (await chromeTranslator()).translate(s)).trim();

  /* ---------- the open model ---------- */
  async function opusTranslator() {
    if (S.opus.pipe) return S.opus.pipe;
    if (!S.opus.loading) {
      S.opus.loading = (async () => {
        S.opus.state = 'downloading';
        ui.renderEngines();
        let T;
        try { T = await import(TRANSFORMERS_URL); }
        catch { throw { code: 'opus-download' }; }
        T.env.allowLocalModels = false;
        const files = {};
        return T.pipeline('translation', OPUS_MODEL, {
          dtype: 'q8', device: 'wasm',
          progress_callback: p => {
            if (p.status !== 'progress' || !p.file || !p.total) return;
            files[p.file] = { loaded: p.loaded, total: p.total };
            const all = Object.values(files), loaded = all.reduce((a, f) => a + f.loaded, 0), total = all.reduce((a, f) => a + f.total, 0);
            S.opus.progress = total ? loaded / total : 0;
            S.job.note = `Downloading the open model: ${Math.round(loaded / 1e6)} of ${Math.max(Math.round(total / 1e6), 100)} MB`;
            ui.renderEngines(); ui.renderRun();
          },
        });
      })();
    }
    try { S.opus.pipe = await S.opus.loading; }
    catch (e) { S.opus.loading = null; S.opus.state = 'idle'; ui.renderEngines(); throw e && e.code ? e : { code: 'opus-download', message: e && e.message }; }
    S.opus.state = 'ready';
    ui.renderEngines();
    return S.opus.pipe;
  }
  async function sayOpus(s) {
    const pipe = await opusTranslator(), words = s.split(/\s+/).length;
    const res = await pipe(s, { max_new_tokens: Math.min(200, 12 + Math.ceil(words * 2.5)), num_beams: 1 });
    let txt = String((Array.isArray(res) ? res[0] : res).translation_text || '').trim();
    // The model learnt on film subtitles: it adds speaker hyphens, and a reply nobody said.
    txt = txt.replace(/^[-–—]\s*/, '').replace(/\s+[-–—]\s+(?=\p{Lu})/gu, ' ');
    const said = splitSentences(txt);
    if (said.length > 1) txt = said[0];
    await breathe();
    return txt.replace(/([.!?…])[.!?…]+$/u, '$1');
  }

  const SAY = { chrome: sayChrome, opus: sayOpus };
  function ask(engine, sentence) {
    const m = S.memo[engine];
    if (!m.has(sentence)) m.set(sentence, SAY[engine](sentence).then(t => { if (!t) m.delete(sentence); return t; }, e => { m.delete(sentence); throw e; }));
    return m.get(sentence);
  }

  const ENGINE_ERR = {
    'chrome-missing': 'Google’s translator isn’t built into this browser. Open the page in Chrome or Edge on a computer (version 138 or later), or choose the open model under Translator.',
    'chrome-unavailable': 'Chrome can’t translate English to Swedish on this computer. Choose the open model under Translator instead.',
    'opus-download': 'Couldn’t download the open model. Check the internet connection and press Resume. It’s only needed the first time.',
  };
  function engineError(e) {
    if (!e) return 'Something went wrong. Press Resume to try again.';
    if (ENGINE_ERR[e.code]) return ENGINE_ERR[e.code];
    if (e.name === 'NotAllowedError') return 'Chrome needs a click to start the download. Press the button again.';
    if (e.name === 'NotSupportedError' || e.name === 'OperationError') return 'Chrome couldn’t prepare the English-to-Swedish translator: ' + (e.message || e.name) + '. Choose the open model under Translator instead.';
    return 'Translation stopped: ' + (e.message || String(e)) + '. Press Resume to try again.';
  }

  /* ---------- one sentence, from the English to the subtitles it came from ---------- */
  // The Swedish of a unit: the phrasebook's for the whole of it, or sentence by sentence the phrasebook's, a
  // name as it stands, or the engine's. null when the engine gave nothing for a part of it.
  async function translate(u, engine) {
    const notes = [], said = [];
    if (!u.text) return { sv: '', by: 'filler', notes };
    const whole = phrasebook(u.text);
    if (whole) return { sv: whole, by: 'phrasebook', notes: ['Standard subtitle wording.'] };
    for (const s of splitSentences(u.text)) {
      const std = phrasebook(s);
      if (std) { said.push(std); notes.push(`Standard wording for “${s.replace(/[.!?…]+$/, '')}”.`); continue; }
      if (isNamesOnly(s, S.names)) { said.push(s); continue; }
      const t = await ask(engine, s);
      if (!t) return { sv: null, notes };
      said.push(likeEnglish(t, s));
    }
    return { sv: said.join(' '), by: 'google', notes };
  }

  // Puts one translated sentence back into the subtitles it came from.
  function applyUnit(u, { sv, by, notes }) {
    const o = opts(), cues = S.p.cues, slips = [];
    let t = sv || '';
    if (by === 'google') t = postFix(t, u.text, slips, !o.fillers);
    notes = [...notes, ...slips.map(x => x + '.')];
    const live = u.parts.filter(p => p.clean);
    const pieces = live.length > 1 ? splitForParts(t, live.map(p => Math.max(1, visLen(p.clean)))) : [t];
    const multi = live.length > 1 ? `One sentence over subtitles ${live[0].n}–${live[live.length - 1].n}.` : '';
    const touched = new Set();
    for (const p of u.parts) {
      const c = cues[p.n - 1], i = live.indexOf(p);
      c.pieces = c.pieces || {};
      c.pieces[p.k] = i >= 0 ? pieces[i] : '';
      c.notes = c.notes || [];
      if (p.clean !== p.en && p.clean) c.notes.push('Fillers left out.');
      if (!p.clean) c.notes.push('Only fillers, left out.');
      if (multi) c.notes.push(multi);
      c.notes.push(...notes);
      c.via = by;
      touched.add(c);
    }
    for (const c of touched) {
      const lines = isDialogue(c.en) ? c.en.split('\n').length : 1;
      if (Object.keys(c.pieces).length < lines) continue;
      const text = Array.from({ length: lines }, (_, k) => c.pieces[k] || '').filter(Boolean), why = [...new Set(c.notes)].join(' '), via = c.via;
      delete c.notes; delete c.via;
      c.pieces = null;
      if (own(c)) continue;
      c.sv = c.mt = polish(text.length > 1 ? text.map(x => '-' + x).join('\n') : text[0] || '', o);
      c.by = via === 'phrasebook' ? 'phrasebook' : 'google';
      c.why = why;
      c.err = '';
      delete c.ok;
      touch([c.n]);
    }
  }
  // A name the translator took for a word ("Red, come here" as "Röd, kom hit") is put back where it is certain
  // which word stands in its place; how the rest of the file treats the name says that it is one.
  function mendNames() {
    const cues = S.p.cues, o = opts();
    for (const [n, names] of lostNames(cues, S.names)) for (const name of names) {
      const c = cues[n - 1], t = putNameBack(c.en, c.sv, name);
      if (!t) continue;
      c.sv = c.mt = polish(t, o);
      c.why = `${c.why} The name ${name} had been translated, and is put back.`.trim();
      touch([n]);
    }
  }

  /* ---------- the sample ---------- */
  // The sample's Swedish is what Google returned for it (SAMPLE_GOOGLE), put through the same
  // steps as a run, so the sample needs no translator.
  function translateRecorded(ids) {
    const want = new Set(ids);
    for (const u of buildUnits(S.p.cues, opts())) {
      if (!u.parts.some(x => want.has(x.n))) continue;
      const pb = phrasebook(u.text);
      if (pb) applyUnit(u, { sv: pb, by: 'phrasebook', notes: ['Standard subtitle wording.'] });
      else if (!u.text) applyUnit(u, { sv: '', by: 'filler', notes: [] });
      else if (SAMPLE_GOOGLE[u.text] != null) applyUnit(u, { sv: SAMPLE_GOOGLE[u.text], by: 'google', notes: [] });
    }
  }
  function openSample(live) {
    const kept = live && S.p ? S.p.cues.map(c => c.kept) : null;
    setProject(makeProject('Sample scene', parseSubtitles(SAMPLE_SRT), live ? 'sample-live' : 'sample', { kept }));
    if (!live) { translateRecorded(pendingIds()); flush(); }
  }

  /* ---------- what a setting or a row changes in what there is to translate ---------- */
  // Once the work has started, what a change brings in is translated at once.
  const started = () => S.job.running || S.p.cues.some(c => c.sv != null);
  function retranslate(ids) {
    const todo = ids.filter(n => isPending(S.p.cues[n - 1]));
    if (S.p.kind === 'sample') translateRecorded(todo);
    else if (todo.length && started()) translateSoon(todo);
  }
  // The setting for sound descriptions, for every one of them: what Keep or Leave out said of one before it goes.
  function sdhChanged() {
    const p = S.p;
    for (const c of p.cues) if (besides(c) === 'Sound description' || (!besides(c) && c.kept)) delete c.kept;
    const todo = applySDH(p.cues, S.set.sdh, S.labels);
    S.names = collectNames(p.cues);
    p.rev++;
    touch(p.cues.map(c => c.n));
    retranslate(todo);
    ui.scheduleSave();
  }
  // Keep or Leave out: this subtitle in or out, whatever the page would do with it.
  function keep(n, yes) {
    let todo = [];
    change(yes ? `subtitle ${n} kept` : `subtitle ${n} left out`, [n], () => {
      const c = S.p.cues[n - 1], kind = besides(c), byItself = !kind || (kind === 'Sound description' && S.set.sdh === 'keep');
      if (yes === byItself) delete c.kept; else c.kept = yes;
      todo = applySDH([c], S.set.sdh, S.labels);
    });
    retranslate(todo);
  }
  // With the fillers in or out, the sentences that have any are other sentences.
  function fillersChanged() {
    const p = S.p, now = buildUnits(p.cues, opts()), was = buildUnits(p.cues, { ...opts(), fillers: !S.set.fillers }), todo = new Set();
    if (!started()) return;
    now.forEach((u, i) => {
      if (was[i] && was[i].text === u.text) return;
      for (const x of u.parts) { const c = p.cues[x.n - 1]; if (!own(c) && !c.removed) { blank(c); todo.add(x.n); } }
    });
    if (!todo.size) return;
    p.rev++;
    touch([...todo]);
    retranslate([...todo]);
    ui.scheduleSave();
  }
  // Does fn, which gives the subtitles `ns` another English. A sentence is translated whole, so every subtitle of
  // the sentences they were in and of those they are in now is without its Swedish then, but for what `keep`
  // says. Returns the numbers of them all.
  function otherEnglish(ns, fn, keep) {
    const near = new Set(), look = () => { if (ns.length) for (const u of buildUnits(S.p.cues, opts())) if (u.parts.some(x => ns.includes(x.n))) for (const x of u.parts) near.add(x.n); };
    look();
    fn();
    look();
    for (const n of near) { const c = S.p.cues[n - 1]; if (!keep(c)) blank(c); }
    return [...near];
  }
  // Undo or Redo of the step st. It has the Swedish that was there with an English it puts back, if there was
  // one: where there was not, or it had not come yet, it is to be asked for. An answer that has come before is
  // remembered, so that takes no time. Returns the subtitles whose English is another now.
  function moveEnglish(st, move) {
    const has = key => (st.items || []).filter(it => key in it.to).map(it => it.n), en = has('en'), told = new Set(has('sv'));
    const near = otherEnglish(has('raw'), () => {
      move();
      applySDH(en.map(n => S.p.cues[n - 1]), S.set.sdh, S.labels);      // the setting may be another than it was then
    }, c => told.has(c.n) || own(c));
    return [...new Set([...near, ...en])];
  }
  // Another English for subtitle n: the sentence it is in is translated anew, at once. The sample's recording
  // has no other English than its own, so from here on it is translated live.
  function changeEnglish(n, text) {
    const p = S.p, c = p.cues[n - 1], near = [-3, -2, -1, 0, 1, 2, 3].map(k => n + k).filter(k => p.cues[k - 1]);
    if (!text || text === c.en) return;
    if (p.kind === 'sample') p.kind = 'sample-live';
    let todo = [];
    change(`the English of ${n} changed`, near, () => {
      todo = otherEnglish([n], () => { c.raw = c.en = text; delete c.kept; applySDH([c], S.set.sdh, S.labels); }, x => x !== c && own(x));
    });
    retranslate(todo);
  }

  /* ---------- a run ---------- */
  function stopRun() { if (!S.job.running) return; S.job.stop = true; S.job.note = 'Stopping after the current sentences…'; ui.renderRun(); }
  // Translates these subtitles now, or when the run that is going has done its own.
  function translateSoon(ids) {
    if (!S.job.running) { run(ids); return; }
    for (const n of ids) { S.queue.add(n); S.job.ids.add(n); }
    touch(ids);
  }
  // A run translates every subtitle not translated yet, or only `only` (a Keep, a change of
  // setting) when it is given, and then what was asked for while it ran.
  async function run(only) {
    const p = S.p;
    if (!p || S.job.running) return;
    if (S.editing) ui.commitEdit();
    ui.stopPlay();
    const engine = S.set.engine, asked = only ? new Set(only) : null;
    const ids = new Set(asked ? only.filter(n => isPending(p.cues[n - 1])) : pendingIds());
    // A step that put in or took out subtitles holds the list as it was, without what this run will bring.
    if (!asked) { const h = S.hist.back; let k = h.length; while (k && h[k - 1].items) k--; h.splice(0, k); S.hist.fwd = []; ui.renderHistory(); }
    const J = S.job = { running: true, stop: false, done: 0, total: 0, note: 'Getting ready…', t0: 0, ids, small: !!asked };
    ui.setAlert('');
    touch(ids);
    ui.renderRun();
    ui.renderSettings();
    try {
      if (engine === 'chrome') {
        if (!hasTranslator()) throw { code: 'chrome-missing' };
        if (S.chrome.state === 'unavailable' || S.chrome.state === 'timeout') throw { code: 'chrome-unavailable' };
        await chromeTranslator();
      } else await opusTranslator();
      J.t0 = performance.now();
      for (let pend = ids; pend.size;) {
        const units = buildUnits(p.cues, opts()).filter(u => u.parts.some(x => pend.has(x.n)));
        // What a sentence is made of. When its English is changed or taken back while it is away, or a Swedish is
        // written, the answer is to what is there no more: what still waits in it is asked for in the next round.
        const now = u => u.parts.map(x => { const c = p.cues[x.n - 1]; return `${c.en} ${c.sv}`; }).join('\n');
        const made = new Map(units.map(u => [u, now(u)])), holds = u => now(u) === made.get(u);
        J.total += units.length;
        for (const chunk of chunkUnits(units, engine === 'chrome' ? 12 : 1, 1500)) {
          if (J.stop) throw { code: 'cancelled' };
          const lastPart = chunk[chunk.length - 1].parts;
          J.note = `Translating subtitles ${chunk[0].parts[0].n}–${lastPart[lastPart.length - 1].n}`;
          ui.renderRun();
          const out = await Promise.all(chunk.map(u => (holds(u) ? translate(u, engine) : null)));
          chunk.forEach((u, i) => {
            if (!out[i] || !holds(u)) for (const x of u.parts) S.queue.add(x.n);
            else if (out[i].sv == null) for (const x of u.parts) { const c = p.cues[x.n - 1]; if (c.sv == null) c.err = 'empty'; touch([x.n]); }
            else applyUnit(u, out[i]);
            J.done++;
          });
          p.rev++;
          ui.scheduleSave();
          await breathe();
        }
        pend = new Set([...S.queue].filter(n => isPending(p.cues[n - 1])));
        S.queue.clear();
        if (asked) for (const n of pend) asked.add(n);
      }
      mendNames();
      const left = pendingIds().length, missed = asked ? [...asked].filter(n => isPending(p.cues[n - 1])).length : left;
      recheck();
      if (missed) ui.setAlert(`${plural(missed, 'subtitle was', 'subtitles were')} not translated. Press Resume to try again.`, 'bad');
      else if (!asked) {
        const attn = p.cues.filter(needsLook).length;
        if (attn) ui.setAlert(`Done. ${plural(attn, 'subtitle needs a look', 'subtitles need a look, mostly to shorten')}.`, 'ok', { label: attn > 1 ? 'Look at them' : 'Look at it', action: 'st:look' });
        else ui.setAlert('Done. Every subtitle is within the limits.', 'ok');
      }
    } catch (e) {
      if ((e && e.code === 'cancelled') || J.stop) ui.setAlert('Stopped. Everything translated so far is kept. Press Resume to continue.', 'info');
      else { S.chrome.tr = null; ui.setAlert(engineError(e), 'bad'); }        // a translator that failed is asked for anew
      ui.showAlert();
    } finally {
      J.running = false;
      S.queue.clear();
      ui.saveNow();
      // The whole list now, not on the next frame: a tab in the background may not get one for a while.
      touch(p.cues.map(c => c.n));
      flush();
      ui.renderAll();
      if (!asked) ui.runEnded();
    }
  }

  Object.assign(ui, {
    checkChrome, openSample, sdhChanged, keep, fillersChanged, changeEnglish, moveEnglish, retranslate, stopRun, run, started,
  });
}(ST));
