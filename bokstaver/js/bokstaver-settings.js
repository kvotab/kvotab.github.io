/* ==========================================================================
   BOKSTÄVER: SETTINGS

   Whoever writes here, how they practise and how the letters look; and for
   the grown-up beside them: how it goes, what is kept and where, the page as
   an app. Every choice counts at once, and there is nothing to press to keep
   it.

     open(app)   the dialog
     draw()      its contents, anew: something has changed while it is open
   ========================================================================== */
(function (root) {
  'use strict';

  const S = root.BK_STORE, SAFE = root.BK_SAFE, OFFLINE = root.BK_OFFLINE, KEPT = root.BK_KEPT, OVER = root.BK_OVER, { hand, useFinger, usePen } = root.BK_PAD;
  const { $, h, button, seg, open: show, toast, dateText } = root.BK_DOM;
  const SETS = [['small', 'Små'], ['big', 'Stora'], ['figure', 'Siffror']];

  let app = null, lasts = null;   // lasts: whether the browser has promised to keep what is kept; null when it does not say

  /** Something to set: what it is called, what more there is to say of it, and how it is set. */
  const row = (label, small, ...kids) => h('div', { class: 'bk-setrow' }, h('span', {}, label, small ? h('small', { text: small }) : null), ...kids);

  /*
    Somebody who was given the wrong name, or wants another. In a family and in
    a file a child is known by the name, so two are never called the same.
  */
  function calledRow(me) {
    const field = h('input', { type: 'text', id: 'bk-set-who', maxlength: 24, autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'done' });
    field.value = me.who;
    field.addEventListener('keydown', e => { if (e.key === 'Enter') field.blur(); });
    field.addEventListener('change', () => {
      const who = S.named(field.value), other = app.latest().writers.find(w => w.id !== me.id && S.sameName(w.who, who));
      if (!who || other) { if (other) toast(`Det finns redan någon som heter ${other.who}.`); field.value = me.who; return; }
      app.note(w => { w.who = who; });
      field.value = who;
      // Nothing is drawn anew: a press may be on its way to one of the buttons here.
      for (const e of $('settings-body').querySelectorAll('[data-who]')) e.textContent = e.dataset.who + who;
      app.renamed();
    });
    return h('div', { class: 'bk-setrow' }, h('label', { for: 'bk-set-who', text: 'Den som skriver heter' }), field);
  }

  /** The pen alone, or a finger as well. It is kept for this device, until somebody chooses the other. */
  function handRow() {
    const text = () => (hand.finger ? 'Fingret ger också bläck, även när en penna har använts.' : hand.pen ? 'Bara pennan ger bläck, så att handen kan vila på papperet.' : 'När en penna har använts ger fingrar och handflata inget bläck.');
    const r = row('Skriv med', text(), seg('Skriv med', [['pen', 'Penna'], ['any', 'Finger eller penna']], hand.finger || !hand.pen ? 'any' : 'pen', v => { if (v === 'any') useFinger(true, true); else usePen(); r.querySelector('small').textContent = text(); }));
    return r;
  }

  function writer(me) {
    const { note, home } = app;
    return [
      h('h3', { 'data-who': '', text: me.who }),
      calledRow(me),
      row('Hand', 'Förebilden står på den sida som handen inte skymmer.', seg('Hand', [['left', 'Vänster'], ['right', 'Höger']], me.left ? 'left' : 'right', v => note(w => { w.left = v === 'left'; }))),
      handRow(),
      h('h3', { text: 'Övningarna' }),
      row('Öva på', 'Det som är med i dagens pass.', h('div', { class: 'bk-checks' }, SETS.map(([k, t]) => {
        const box = h('input', { type: 'checkbox' });
        box.checked = me.sets.includes(k);
        box.addEventListener('change', () => { const { checked: yes } = box; note(w => { const on = SETS.map(q => q[0]).filter(q => (q === k ? yes : w.sets.includes(q))); if (on.length) w.sets = on; else box.checked = true; }); home(); });
        return h('label', {}, box, h('span', { text: t }));
      }))),
      row('Hur mycket om dagen', 'Ungefär 3, 5 eller 8 minuter. Gäller från nästa pass.', seg('Hur mycket om dagen', [['lite', 'Lite'], ['lagom', 'Lagom'], ['mycket', 'Mycket']], me.dose, v => { note(w => { w.dose = v; }); home(); })),
      row('Hur noga formen bedöms', 'Höjd, lutning och mellanrum. Vägen bedöms alltid lika.', seg('Hur noga formen bedöms', [['snall', 'Snällt'], ['lagom', 'Lagom'], ['noga', 'Noga']], me.hard, v => note(w => { w.hard = v; }))),
      h('h3', { text: 'Bokstävernas form' }),
      row('Lutning', '', seg('Lutning', [['0', 'Raka'], ['1', 'Lutar lite']], me.slant ? '1' : '0', v => { note(w => { w.slant = v === '1'; }); home(); })),
      row('Små krokar på slutet', 'Som i bokstäver på väg mot skrivstil.', seg('Krokar', [['0', 'Nej'], ['1', 'Ja']], me.hook ? '1' : '0', v => { note(w => { w.hook = v === '1'; }); home(); })),
      h('h3', { text: 'För vuxna' }),
      row('Översikt', 'Hur ofta, vilka bokstäver som sitter och vad som är lagom att be om i läxan.', button({ icon: 'chart', label: 'Visa', small: true, aria: 'Visa översikten', act: () => OVER.open(app, me.id) })),
    ];
  }

  /** What is kept, where, and what can be done so that it is not lost. */
  function kept(me) {
    const last = KEPT.lastFile(), safari = app.inSafari();
    const text = [
      safari ? 'Allt sparas här i Safari, som kan städa bort det om sidan inte besöks på en vecka. Spara en fil då och då. Säkrare ligger det på hemskärmen: lägg sidan där, och läs in filen i den.' : lasts ? 'Allt sparas på den här enheten, och webbläsaren har lovat att inte städa bort det på egen hand. Spara en fil då och då, så finns det kvar om något händer med enheten.' : 'Allt sparas på den här enheten. Spara en fil då och då, så finns det kvar om något händer med den.',
      last ? `Senast sparad till fil: ${dateText(last)}.` : '',
    ].filter(Boolean).join(' ');
    return [
      h('h3', { text: 'Det som är gjort' }),
      h('p', { class: 'bk-dim', id: 'bk-kept-text', text }),
      h('div', { class: 'bk-row' },
        button({ icon: 'file', label: 'Spara till fil', disabled: !app.all().writers.length, act: KEPT.toFile }), button({ icon: 'fetch', label: 'Läs in fil', act: KEPT.pick }), button({ icon: 'days', label: 'Tidigare dagar', act: KEPT.days }),
        me ? h('button', { type: 'button', class: 'bk-btn bk-btn-quiet', on: { click: KEPT.remove } }, root.BK_DOM.icon('trash'), h('span', { 'data-who': 'Ta bort ', text: `Ta bort ${me.who}` })) : null),
    ];
  }

  /** The page as an app of its own, where that can be had, and without a connection. */
  function asApp() {
    const way = OFFLINE.way(), here = OFFLINE.installed(), whole = KEPT.whole();
    const text = [
      here ? 'Sidan ligger som en app på den här enheten.' : way === 'ios' ? 'Lägg sidan på hemskärmen: tryck på Dela och välj ”Lägg till på hemskärmen”, som ibland ligger under ”Visa mer”. Då fyller den hela skärmen.' : way === 'mac' ? 'Lägg sidan i Dock: välj ”Lägg till i Dock” i Safaris meny Arkiv.' : way === 'ask' ? 'Sidan kan ligga som en app på den här enheten, med ett eget fönster.' : '',
      whole ? 'Den fungerar också utan internet.' : '',
    ].filter(Boolean).join(' ');
    return text ? [h('h3', { text: 'Som app' }), h('p', { class: 'bk-dim', text }), way === 'ask' ? h('div', { class: 'bk-row' }, button({ icon: 'app', label: 'Installera', act: async () => { if (await OFFLINE.install()) toast('Bokstäver ligger bland apparna.'); } })) : null] : [];
  }

  function draw() {
    const me = app.me();
    $('settings-body').replaceChildren(...[
      ...(me ? writer(me) : []),
      h('h3', { 'data-family-if': true, hidden: true, text: 'Familjen' }),
      h('div', { 'data-family-if': true, hidden: true, 'data-family': true, 'data-text': 'bk-dim', 'data-button': 'bk-btn bk-btn-quiet', 'data-row': 'bk-row' }),
      ...kept(me), ...asApp(),
    ].filter(Boolean));
    if (app.family()) app.family().refresh();
  }
  function open(page) {
    app = page; draw(); show('settings');
    if (lasts === null) SAFE.lasting().then(yes => { lasts = yes; if (yes) app.settled(); });
  }

  root.BK_SETTINGS = { open, draw };
})(window);
