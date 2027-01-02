/* ==========================================================================
   BLOCKMODELLEN - THE BOARD (blockmodellen.html)

   Where the pupil draws a model freely: on the tab Rita, for a problem out
   of a school book, and beside a problem in a lesson, as on paper. The
   model is a value (blockmodellen-own.js has the rules); the board shows
   it, changes it, and tells of every change.

   Two things are done on it, one at a time, as in the method's steps:

     shape   the blocks: names, how many bits, how many are marked
     write   the numbers and the question mark: a place is tapped in the
             drawing, and what is written there comes under it. A tap on a
             place while the blocks are drawn goes over to this.

   Every change can be taken back.
   ========================================================================== */

const BM_BOARD = (() => {
  'use strict';

  const P = BM_PROBLEMS;
  const D = BM_DRAW;
  const O = BM_OWN;
  const { h, pad } = BM_DOM;
  const UNDO = 60;
  let uid = 0;

  /*
     o: { own       the model to begin with
          change    told of the model after every change
          keys      () => are there number keys on the page? 'own': the board
                    has them under its field; 'page': the page has them }
  */
  function create(o) {
    const id = `bm-board-${++uid}`;
    let own = O.clean(o.own) || O.blank();
    let mode = 'shape';
    let at = null;                    // the place written in, as the drawing names it
    let past = [];
    let input = null;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'bm-svg bm-model');
    svg.setAttribute('role', 'group');
    const stage = h('div', { class: 'bm-stage' }, svg);
    const modes = h('div', { class: 'bm-seg', role: 'group', 'aria-label': 'Vad du gör på tavlan' },
      h('button', { type: 'button', 'data-do': 'mode', 'data-mode': 'shape', text: 'Rita blocken' }),
      h('button', { type: 'button', 'data-do': 'mode', 'data-mode': 'write', text: 'Skriv in tal' }));
    const undoBtn = h('button', { type: 'button', class: 'bm-iconbtn', 'data-do': 'undo', 'aria-label': 'Ångra', title: 'Ångra', icon: 'undo' });
    const side = h('div', { class: 'bm-board-side' });
    const root = h('div', { class: 'bm-board' }, stage, h('div', { class: 'bm-board-ctl' }, h('div', { class: 'bm-board-bar' }, modes, undoBtn), side));

    /* ── Drawing it ─────────────────────────────────────────────────────── */

    const value = slot => own.values[O.placeOf(own, slot)];
    function draw() {
      const cs = getComputedStyle(stage);
      const w = Math.floor(stage.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0));
      if (!(w > 60)) return;
      stage.__w = stage.clientWidth;
      const had = document.activeElement && svg.contains(document.activeElement) ? document.activeElement.getAttribute('data-slot') : null;
      const m = O.view(own, { targets: mode === 'write', hl: at ? O.placeOf(own, at) : null });
      if (at) m.hl = at;
      m.beside = mode !== 'write';           // plus and minus keep their place under the drawing while bits are added
      D.render(svg, m, {
        width: w, slots: true,
        slotName: s => { const v = value(s); return `${P.cap(O.noun(own, O.placeOf(own, s)))}${v === undefined ? '' : `: ${v === '?' ? 'frågetecken' : O.show(v)}`}`; },
      });
      svg.setAttribute('aria-label', `Din modell. ${D.describe(m)}`);
      svg.classList.toggle('is-targets', mode === 'write');
      if (had) { const again = svg.querySelector(`[data-slot="${had}"]`); if (again) again.focus({ preventScroll: true }); }
    }

    /* ── What is changed ────────────────────────────────────────────────── */

    function put(next, more) {
      if (next === own) return false;
      // what is typed letter by letter, or digit by digit, is one step back
      const key = more && more.key;
      if (!key || !past.length || past[past.length - 1].key !== key) past.push({ own, key });
      if (past.length > UNDO) past.shift();
      own = next;
      undoBtn.disabled = false;
      draw();
      if (o.change) o.change(own);
      return true;
    }
    /* What is typed from here on is a step of its own, also where it is typed
       in the same place as before: the field was left, or something taken back. */
    function seal() { if (past.length) past[past.length - 1].key = null; }
    function undo() {
      const last = past.pop();
      if (!last) return;
      seal();
      // what it is called, and the answer, are not drawn on the board
      own = Object.assign(O.copy(last.own), { title: own.title, answer: own.answer });
      if (at && !O.places(own).includes(O.placeOf(own, at))) at = null;
      controls();
      draw();
      if (o.change) o.change(own);
    }

    /* ── The blocks ─────────────────────────────────────────────────────── */

    const stepper = (k, what, label, n, lo, hi) => h('div', { class: 'bm-stepper' },
      h('span', { class: 'bm-stepper-label', text: label }),
      h('span', { class: 'bm-stepper-in' },
        h('button', { type: 'button', class: 'bm-stepbtn', 'data-do': 'count', 'data-row': k, 'data-what': what, 'data-d': '-1', 'aria-label': `${label}: en färre`, disabled: n <= lo ? true : null, icon: 'minus' }),
        h('output', { class: 'bm-stepper-n', text: String(n) }),
        h('button', { type: 'button', class: 'bm-stepbtn', 'data-do': 'count', 'data-row': k, 'data-what': what, 'data-d': '1', 'aria-label': `${label}: en till`, disabled: n >= hi ? true : null, icon: 'plus' })));

    function shapeControls() {
      const cards = own.rows.map((rw, i) => {
        const k = O.KEYS[i];
        const card = h('div', { class: `bm-shape bm-c${i}`, 'data-row': k },
          h('div', { class: 'bm-shape-head' },
            h('input', { type: 'text', class: 'bm-nameinput', maxlength: String(O.MAX.name), autocomplete: 'off', spellcheck: 'false', 'data-do': 'name', 'data-row': k, placeholder: 'Vem eller vad?', 'aria-label': `Namn på block ${i + 1}` }),
            own.rows.length > 1 ? h('button', { type: 'button', class: 'bm-iconbtn bm-iconbtn-small', 'data-do': 'drop', 'data-row': k, 'aria-label': `Ta bort block ${i + 1}`, title: 'Ta bort blocket', text: '✕' }) : null),
          h('div', { class: 'bm-steppers' },
            stepper(k, 'bits', 'Lika stora bitar', rw.bits, rw.x ? 0 : 1, O.MAX.bits),
            stepper(k, 'x', 'Andra bitar', rw.x, 0, O.MAX.x),
            rw.bits > 1 ? stepper(k, 'mark', 'Markerade bitar', rw.mark, 0, rw.bits) : null));
        card.querySelector('.bm-nameinput').value = rw.name;
        if (rw.x) {
          card.append(h('div', { class: 'bm-piecenames' }, ...rw.names.map((nm, j) => {
            const f = h('input', { type: 'text', class: 'bm-nameinput', maxlength: String(O.MAX.piece), autocomplete: 'off', spellcheck: 'false', 'data-do': 'piece', 'data-row': k, 'data-j': String(j), placeholder: rw.x > 1 ? `Namn på bit ${j + 1}` : 'Namn på biten', 'aria-label': `Block ${i + 1}, annan bit ${j + 1}: namn` });
            f.value = nm;
            return f;
          })));
        }
        if (!own.rest && O.restFits(own)) card.append(h('button', { type: 'button', class: 'bm-textbtn', 'data-do': 'rest', 'data-on': '1', text: 'Dela resten i ett eget block' }));
        return card;
      });
      if (own.rest) {
        const f = h('input', { type: 'text', class: 'bm-nameinput', maxlength: String(O.MAX.name), autocomplete: 'off', spellcheck: 'false', 'data-do': 'name', 'data-row': 'R', placeholder: 'Resten', 'aria-label': 'Namn på extrablocket' });
        f.value = own.rest.name;
        cards.push(h('div', { class: 'bm-shape bm-c1', 'data-row': 'R' },
          h('div', { class: 'bm-shape-head' }, f, h('button', { type: 'button', class: 'bm-iconbtn bm-iconbtn-small', 'data-do': 'rest', 'data-on': '0', 'aria-label': 'Ta bort extrablocket', title: 'Ta bort extrablocket', text: '✕' })),
          h('div', { class: 'bm-steppers' },
            stepper('R', 'bits', 'Lika stora delar', own.rest.bits, 2, O.MAX.bits),
            stepper('R', 'mark', 'Markerade delar', own.rest.mark, 0, own.rest.bits))));
      }
      side.replaceChildren(h('div', { class: 'bm-shapes' }, ...cards),
        own.rest || own.rows.length >= O.MAX.rows ? '' : h('button', { type: 'button', class: 'bm-btn bm-btn-quiet bm-addrow', 'data-do': 'add' }, h('span', { icon: 'plus' }), 'Ett block till'));
      input = null;
    }

    /* ── The numbers ────────────────────────────────────────────────────── */

    function writeControls() {
      input = null;
      if (!at) {
        const has = Object.keys(own.values).length;
        side.replaceChildren(h('p', { class: 'bm-board-tip', text: has ? 'Tryck på ett ställe i modellen för att skriva eller ändra.' : 'Tryck i modellen där ett tal du vet ska stå. Sätt sedan frågetecknet där det du söker ska stå.' }));
        return;
      }
      const v = value(at);
      const keys = o.keys ? o.keys() : false;
      input = h('input', { type: 'text', id: `${id}-field`, class: 'bm-input', inputmode: keys ? 'none' : 'decimal', maxlength: '12', autocomplete: 'off', spellcheck: 'false', 'data-do': 'value', 'aria-describedby': `${id}-note` });
      input.value = v === undefined ? '' : O.show(v);
      const kids = [
        h('label', { class: 'bm-write-q', for: `${id}-field` }, 'Vad är ', h('b', { text: O.noun(own, O.placeOf(own, at)) }), '?'),
        h('div', { class: 'bm-write-row' }, input,
          h('button', { type: 'button', class: 'bm-btn bm-btn-quiet bm-qbtn', 'data-do': 'ask', 'aria-label': 'Frågetecken: det här söker jag', title: 'Det här söker jag', text: '?' }),
          h('button', { type: 'button', class: 'bm-iconbtn', 'data-do': 'erase', 'aria-label': 'Ta bort det som står här', title: 'Ta bort', icon: 'trash', disabled: v === undefined ? true : null }),
          h('button', { type: 'button', class: 'bm-btn bm-btn-go', 'data-do': 'done', text: 'Klar' })),
        h('p', { class: 'bm-write-note', id: `${id}-note`, role: 'status' }),
      ];
      if (keys === 'own') kids.push(pad(() => input));
      side.replaceChildren(h('div', { class: 'bm-write' }, ...kids));
    }

    function choose(slot) {
      seal();
      mode = 'write';
      at = slot;
      controls();
      draw();
      if (input) {
        input.focus({ preventScroll: true });
        input.select();
        side.scrollIntoView({ block: 'nearest' });
      }
    }
    function typed() {
      const note = side.querySelector('.bm-write-note');
      const t = input.value.trim();
      const v = t === '' ? null : t === '?' ? '?' : O.number(t);
      const odd = t !== '' && v === null;
      note.textContent = odd ? 'Skriv ett tal, eller tryck på frågetecknet.' : '';
      if (odd) return;
      put(O.write(own, at, v), { key: `value ${at}` });
      side.querySelector('[data-do="erase"]').disabled = t === '';
    }
    function done() {
      seal();
      const slot = at;
      at = null;
      controls();
      draw();
      const again = svg.querySelector(`[data-slot="${slot}"]`);
      if (again) again.focus({ preventScroll: true });
    }

    function controls() {
      for (const b of modes.children) b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === mode));
      undoBtn.disabled = !past.length;
      if (mode === 'shape') { at = null; shapeControls(); } else writeControls();
    }

    /* ── What the pupil does ────────────────────────────────────────────── */

    const doing = {
      mode(b) { seal(); mode = b.getAttribute('data-mode'); at = null; controls(); draw(); },
      undo() { undo(); },
      count(b) {
        const k = b.getAttribute('data-row'), what = b.getAttribute('data-what'), d = Number(b.getAttribute('data-d'));
        if (!put(O.setCount(own, k, what, O.rowAt(own, k)[what] + d))) return;
        controls();
        // The buttons were drawn anew: the focus goes back to the one pressed,
        // or to its other half when that one can go no further.
        const to = q => side.querySelector(`.bm-stepbtn[data-row="${k}"][data-what="${what}"][data-d="${q}"]`);
        const b2 = to(d) && !to(d).disabled ? to(d) : to(-d);
        if (b2) b2.focus({ preventScroll: true });
      },
      add() {
        put(O.addRow(own));
        controls();
        const f = side.querySelectorAll('.bm-shape .bm-shape-head .bm-nameinput');
        if (f.length && matchMedia('(pointer: fine)').matches) f[f.length - 1].focus({ preventScroll: true });
        const last = side.querySelector('.bm-shape:last-child');
        if (last) last.scrollIntoView({ block: 'nearest' });
      },
      drop(b) { put(O.dropRow(own, b.getAttribute('data-row'))); controls(); },
      rest(b) { put(O.setRest(own, b.getAttribute('data-on') === '1')); controls(); },
      ask() { input.value = '?'; put(O.write(own, at, '?')); done(); },
      erase() { put(O.write(own, at, null)); done(); },
      done() { done(); },
    };
    /* Where the keyboard goes on when the button it was on is gone with what
       it did, or can do no more: to what came in its place, or else to what
       brings it back. */
    const goesTo = {
      add: () => side.querySelector('.bm-shape:last-child .bm-stepbtn:not(:disabled)'),
      drop: () => side.querySelector('.bm-addrow'),
      rest: () => side.querySelector('.bm-shape[data-row="R"] .bm-stepbtn:not(:disabled)') || side.querySelector('[data-do="rest"]') || side.querySelector('.bm-addrow'),
      undo: () => modes.querySelector('[aria-pressed="true"]'),
    };
    root.addEventListener('click', e => {
      const b = e.target.closest('button[data-do]'), what = b && b.getAttribute('data-do');
      if (b && doing[what]) {
        const had = document.activeElement === b;
        doing[what](b);
        const lost = b.isConnected ? b.disabled && document.activeElement === b : !root.contains(document.activeElement);
        const to = had && lost && goesTo[what] && goesTo[what]();
        if (to) { to.focus({ preventScroll: true }); to.scrollIntoView({ block: 'nearest' }); }
        return;
      }
      const s = e.target.closest('[data-slot]');
      if (s) choose(s.getAttribute('data-slot'));
    });
    root.addEventListener('input', e => {
      const f = e.target, what = f.getAttribute('data-do');
      if (what === 'name') put(O.setName(own, f.getAttribute('data-row'), f.value), { key: `name ${f.getAttribute('data-row')}` });
      else if (what === 'piece') put(O.setPiece(own, f.getAttribute('data-row'), Number(f.getAttribute('data-j')), f.value), { key: `piece ${f.getAttribute('data-row')} ${f.getAttribute('data-j')}` });
      else if (what === 'value') typed();
    });
    root.addEventListener('change', e => { if (e.target.closest('.bm-nameinput')) seal(); });
    root.addEventListener('keydown', e => {
      const s = e.target.closest('[data-slot]');
      if (s && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) choose(s.getAttribute('data-slot')); return; }
      if (e.target === input && (e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) done(); }
      else if (e.key === 'Enter' && e.target.closest('.bm-nameinput')) { e.preventDefault(); e.stopPropagation(); }
    });
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => requestAnimationFrame(() => {
        if (!root.isConnected) return;
        root.classList.toggle('is-wide', root.clientWidth >= 720);
        if (stage.clientWidth !== stage.__w) draw();
      })).observe(root);
    }
    controls();

    return {
      el: root,
      own: () => own,
      mode: () => mode,
      at: () => at,
      field: () => (input && input.isConnected ? input : null),
      /* Another model, with nothing to take back. */
      set(next) { own = O.clean(next) || O.blank(); past = []; at = null; mode = 'shape'; controls(); draw(); },
      /* The same model with another title or answer. */
      take(next) { own = next; draw(); },
      /* Another drawing in its place, which can be taken back. */
      redraw(next) { put(Object.assign(O.copy(next), { title: own.title, answer: own.answer })); controls(); },
      draw,
      refresh() { controls(); draw(); },
    };
  }

  /* ── What the page says of a model ────────────────────────────────────── */

  const numbers = (own, places) => [...new Set(places.map(k => O.show(own.values[k])))].slice(0, 3);
  function trouble(own, s) {
    const which = s.suspects && s.suspects.length ? ` Titta en gång till på ${P.joinAnd(numbers(own, s.suspects))}.` : '';
    return s.state === 'clash' ? `Talen går inte ihop i den här modellen.${which}` : `Med de här talen blir en bit noll eller mindre.${which}`;
  }

  /* A model for a problem out of a book: does it do to work on? */
  function sayAlone(own) {
    const s = O.solve(own);
    switch (s.state) {
      case 'empty': return { state: '', text: 'Skriv in det du vet, och sätt ett frågetecken där det du söker ska stå.' };
      case 'noask': return { state: '', text: 'Talen går ihop. Var ska frågetecknet stå?' };
      case 'open': return { state: 'bad', text: 'Modellen räcker inte till för att räkna ut frågetecknet än. Vet du något tal till? Stämmer antalet lika stora bitar?' };
      case 'solved': {
        const even = s.answers.every(a => Math.abs(a.value * 100 - Math.round(a.value * 100)) < 1e-7);
        return { state: 'good', text: `Modellen räcker! Räkna ut ${s.answers.length > 1 ? 'frågetecknen' : 'frågetecknet'} och skriv ditt svar.${even ? '' : ' Det går inte jämnt ut, så kolla gärna talen en gång till.'}` };
      }
      default: return { state: 'bad', text: trouble(own, s) };
    }
  }
  /* The pupil's answer to it. */
  function sayAnswer(own, answer) {
    if (answer === null) return { state: '', text: 'Skriv ett tal i svaret.' };
    const c = O.check(own, answer);
    if (c.state === 'right') {
      const asks = Object.values(own.values).filter(v => v === '?').length;
      const what = asks > c.places.length ? ` för ${P.joinAnd(c.places.map(k => O.noun(own, k)))}` : '';
      return { state: 'good', text: c.near ? `Det stämmer${what}, avrundat.` : `Det stämmer med modellen${what}!`, right: true };
    }
    if (c.state === 'wrong') return { state: 'bad', text: 'Inte riktigt. Titta var frågetecknet står och räkna en gång till.' };
    return sayAlone(own);
  }
  /* A model beside a problem of the page's own. */
  function sayBeside(own, p) {
    const s = O.against(own, p);
    switch (s.state) {
      case 'right': return { state: 'good', text: 'Modellen stämmer med uppgiften! Räkna ut frågetecknet och skriv svaret.', right: true };
      case 'missing': {
        const list = P.joinAnd(s.missing.map(P.fmt));
        return { state: '', text: `${list} från uppgiften står inte i modellen än.${s.noask ? ' Sätt också ut frågetecknet.' : ''}` };
      }
      case 'other': return { state: 'bad', text: 'Modellen går att räkna på, men den stämmer inte med uppgiften. Läs igen: har blocken rätt antal bitar, och står talen på rätt ställe?' };
      case 'open': return { state: 'bad', text: 'Talen är med, men modellen räcker inte till. Ska några bitar vara lika stora? Stämmer antalet bitar?' };
      case 'noask': case 'empty': return { state: '', text: 'Var ska frågetecknet stå? Läs frågan igen och sätt det där det du söker finns.' };
      default: return { state: 'bad', text: trouble(own, s) };
    }
  }

  return { create, sayAlone, sayAnswer, sayBeside };
})();
