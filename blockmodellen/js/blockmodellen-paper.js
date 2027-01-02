/* ==========================================================================
   BLOCKMODELLEN - ON PAPER (blockmodellen.html)

   What is printed is not the screen: it is put together in #bm-paper,
   which only a printer sees, when printing starts - the cheat sheet, the
   problem on screen with its model, the pupil's own model, or a sheet of
   new problems with room to draw and the answers on a page of their own.

     sheet()           the cheat sheet
     task(p, more)     a problem: its text, its model, its working
     own(own)          the pupil's own model
     work(list, o)     problems to do with a pencil
     picture(own)      the own model as a PNG picture, on white

   The models are drawn at a width of their own, so the same comes out of
   the printer whatever the window was.
   ========================================================================== */

const BM_PAPER = (() => {
  'use strict';

  const P = BM_PROBLEMS;
  const D = BM_DRAW;
  const O = BM_OWN;
  const { h, modelSvg, textEl, workEl, answerEl } = BM_DOM;

  const WIDE = 660, HALF = 330;
  const model = (m, width) => { const svg = modelSvg(m, 'bm-paper-svg'); svg.__paper = width; return svg; };

  /* What was there goes, and every model is drawn at its width. */
  function put(kind, ...kids) {
    const host = document.getElementById('bm-paper');
    host.setAttribute('data-kind', kind);
    host.replaceChildren(...kids.filter(Boolean));
    for (const svg of host.querySelectorAll('svg')) if (svg.__model) D.render(svg, svg.__model, { width: svg.__paper || HALF });
    return host;
  }
  const foot = () => h('p', { class: 'bm-paper-foot', text: 'Blockmodellen · kvotab.se/blockmodellen' });

  /* Room to draw in, so many mm high: squared paper, 5 mm a square. Lines of
     their own, since a printer is given only some of the lines of a pattern in
     the style; and no higher than they show, since Safari moves to the next
     page what would not have had room for all of them. */
  const NS = 'http://www.w3.org/2000/svg';
  function room(H) {
    const W = 220;
    let d = '';
    for (let x = 5; x < W; x += 5) d += `M${x} 0V${H}`;
    for (let y = 5; y < H; y += 5) d += `M0 ${y}H${W}`;
    const svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
    for (const [k, v] of Object.entries({ class: 'bm-ws-squares', viewBox: `0 0 ${W} ${H}`, width: `${W}mm`, height: `${H}mm`, 'aria-hidden': 'true' })) svg.setAttribute(k, v);
    path.setAttribute('d', d);
    svg.append(path);
    const box = h('div', { class: 'bm-ws-room' }, svg);
    box.style.height = `${H}mm`;
    return box;
  }

  /* Side by side, n to a row: a page ends between two rows and never through
     one. (A grid would not do: Safari cuts what stands in it in two.) */
  function rows(n, cls, kids) {
    const out = [];
    for (let i = 0; i < kids.length; i += n) out.push(h('div', { class: cls }, ...kids.slice(i, i + n)));
    return out;
  }

  function sheet() {
    const kids = BM_SHEET.full();
    for (const box of kids.flatMap(k => [...k.querySelectorAll('.bm-sheet-models')])) {
      box.replaceChildren(...rows(3, 'bm-sheet-row', [...box.children]));
      box.closest('.bm-sheet-sec').classList.add('is-long');
    }
    return put('sheet', ...kids, foot());
  }

  /* more: { title, model: the model as far as it is drawn (or null),
     done: with the working and the answer } */
  function task(p, more) {
    const o = more || {};
    return put('task',
      h('h1', { class: 'bm-paper-title', text: o.title || 'Blockmodellen' }),
      h('p', { class: 'bm-paper-text' }, textEl(p)),
      o.model && o.model.rows.length ? h('div', { class: 'bm-paper-model' }, model(o.model, WIDE)) : room(90),
      o.done ? workEl(p) : null,
      o.done ? answerEl(p) : answerEl(p, h('i', { class: 'bm-ws-line' })),
      o.done ? h('p', { class: 'bm-paper-check', text: p.check }) : null,
      foot());
  }

  function own(mine) {
    const right = mine.answer !== null && O.check(mine, mine.answer).state === 'right';
    return put('own',
      mine.title ? h('h1', { class: 'bm-paper-title', text: mine.title }) : null,
      h('div', { class: 'bm-paper-model' }, model(O.view(mine), WIDE)),
      mine.answer !== null ? h('p', { class: 'bm-answer' }, h('b', { text: 'Svar: ' }), O.show(mine.answer), right ? ' ✓' : '') : null,
      foot());
  }

  /*
     A sheet of problems. o: { title, key: with the answers on a page of
     their own at the end }. Each problem has room to draw in and its answer
     in a sentence, as in step 8.
  */
  function work(list, o) {
    const head = (title, name) => h('div', { class: 'bm-ws-head' }, h('h1', { text: title }),
      name ? h('p', {}, 'Namn ', h('i', { class: 'bm-ws-line is-long' }), ' Datum ', h('i', { class: 'bm-ws-line' })) : null);
    const kids = [head(o.title, true), ...list.map((p, i) => h('section', { class: 'bm-ws-item' },
      h('p', { class: 'bm-paper-text' }, h('b', { text: `${i + 1}. ` }), textEl(p)),
      room(50),
      answerEl(p, h('i', { class: 'bm-ws-line' }))))];
    if (o.key) {
      kids.push(h('div', { class: 'bm-ws-key' }, head(`${o.title}: facit`), ...rows(2, 'bm-ws-pair', list.map((p, i) => h('section', { class: 'bm-ws-answer' },
        h('h2', { text: `${i + 1}. ${P.TYPES.find(t => t.id === p.type).title}` }),
        h('div', { class: 'bm-paper-model' }, model(P.doneModel(p, true), HALF)),
        workEl(p), answerEl(p))))));
    }
    kids.push(foot());
    return put('work', ...kids);
  }

  /* ── The own model as a picture ───────────────────────────────────────── */

  /* A picture outside the page has none of the page's style: what each part
     looks like is written on it. */
  const LOOKS = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'opacity', 'font-size', 'font-weight', 'font-style'];
  function pictureSvg(mine) {
    const W = 720, M = 24;
    const box = h('div', { class: 'bm-light bm-offstage' });
    const svg = modelSvg(O.view(mine), 'bm-paper-svg');
    box.append(svg);
    document.body.append(box);
    let out;
    try {
      const size = D.render(svg, svg.__model, { width: W - 2 * M });
      for (const el of svg.querySelectorAll('rect, path, line, text')) {
        const cs = getComputedStyle(el);
        for (const k of LOOKS) { const v = cs.getPropertyValue(k); if (v) el.setAttribute(k, v); }
      }
      const add = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; out.append(e); return e; };
      const top = mine.title ? 44 : 0, end = mine.answer !== null ? 40 : 0;
      const H = size.height + top + end + 2 * M;
      out = document.createElementNS(NS, 'svg');
      for (const [k, v] of Object.entries({ xmlns: NS, width: W, height: H, viewBox: `0 0 ${W} ${H}`, 'font-family': 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' })) out.setAttribute(k, v);
      add('rect', { x: 0, y: 0, width: W, height: H, fill: '#ffffff' });
      if (mine.title) add('text', { x: M + 10, y: M + 20, 'font-size': 20, 'font-weight': 600, fill: '#161b22' }, mine.title);
      svg.setAttribute('x', M);
      svg.setAttribute('y', M + top);
      out.append(svg);
      if (mine.answer !== null) add('text', { x: M + 10, y: M + top + size.height + 26, 'font-size': 18, 'font-weight': 600, fill: '#161b22' }, `Svar: ${O.show(mine.answer)}`);
    } finally { box.remove(); }
    return out;
  }
  function picture(mine) {
    const svg = pictureSvg(mine);
    const W = Number(svg.getAttribute('width')), H = Number(svg.getAttribute('height'));
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
    return new Promise((yes, no) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = W * 2;
        c.height = H * 2;
        c.getContext('2d').drawImage(img, 0, 0, W * 2, H * 2);
        URL.revokeObjectURL(url);
        c.toBlob(b => (b ? yes(b) : no(new Error('no picture'))), 'image/png');
      };
      img.onerror = () => { URL.revokeObjectURL(url); no(new Error('no picture')); };
      img.src = url;
    });
  }

  return { sheet, task, own, work, picture, pictureSvg };
})();
