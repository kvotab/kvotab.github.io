/* ==========================================================================
   BLOCKMODELLEN - THE SMALL TOOLS ITS SCRIPTS SHARE (blockmodellen.html)

     h, rich, fracEl    elements; the page's own markup in its texts
     ICON, mascot       the pictures that are no models
     starsEl, seg       one to three stars; one choice of a few in a row
     modelSvg, sizedSvg a model drawn, and one drawn at the width of its box
     textEl, workEl, answerEl    a problem's text, its working, its answer
     pad                number keys on the page, for a finger

   Nothing here knows about lessons or about what is kept.
   ========================================================================== */

const BM_DOM = (() => {
  'use strict';

  const P = BM_PROBLEMS;
  const D = BM_DRAW;

  /* ── Elements ─────────────────────────────────────────────────────────── */

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'icon') e.innerHTML = ICON[v] || '';
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      e.append(kid);
    }
    return e;
  }

  /* A fraction as it is printed: the numerator over the denominator. */
  function fracEl(n, d) {
    return h('span', { class: 'bm-frac', role: 'img', 'aria-label': P.fracWords(n, d) },
      h('span', { class: 'bm-frac-n', text: String(n), 'aria-hidden': 'true' }),
      h('span', { class: 'bm-frac-d', text: String(d), 'aria-hidden': 'true' }));
  }

  /* The page's own markup in its texts: **bold** and [3/5]. */
  function rich(text) {
    const frag = document.createDocumentFragment();
    const re = /\*\*(.+?)\*\*|\[(\d+)\/(\d+)\]/g;
    let at = 0;
    let m;
    while ((m = re.exec(text))) {
      if (m.index > at) frag.append(text.slice(at, m.index));
      if (m[1] !== undefined) frag.append(h('b', {}, rich(m[1])));
      else frag.append(fracEl(Number(m[2]), Number(m[3])));
      at = re.lastIndex;
    }
    if (at < text.length) frag.append(text.slice(at));
    return frag;
  }

  const svgIcon = (body, more) => `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"${more || ''}>${body}</svg>`;
  const ICON = {
    star: svgIcon('<path fill="currentColor" stroke-width="1.4" d="M12 2.9l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.3l-5.6 3 1.1-6.3L2.9 9.6l6.3-.9z"/>'),
    flame: svgIcon('<path fill="currentColor" stroke-width="1.2" d="M12.4 2.6c.5 3.2 5 5.3 5 10.4a5.4 5.4 0 0 1-10.8 0c0-2 .8-3.5 2-4.7.1 1.5.7 2.5 1.7 3 .1-3.3.7-6.3 2.1-8.7z"/>'),
    check: svgIcon('<path d="M5 12.5l4.5 4.5L19 7.5" stroke-width="2.6"/>'),
    cross: svgIcon('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke-width="2.4"/>'),
    book: svgIcon('<path d="M4 5.5c2.8-1 5.5-.8 8 1 2.5-1.8 5.2-2 8-1v13c-2.8-1-5.5-.8-8 1-2.5-1.8-5.2-2-8-1z"/><path d="M12 6.5v13"/>'),
    steps: svgIcon('<path d="M4 6h3M4 12h3M4 18h3"/><path d="M10 6h10M10 12h10M10 18h10"/>'),
    pencil: svgIcon('<path d="M4 20l1-4.5L16.2 4.3a2 2 0 0 1 2.8 0l.7.7a2 2 0 0 1 0 2.8L8.5 19z"/><path d="M14.5 6l3.5 3.5"/>'),
    target: svgIcon('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.6"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>'),
    mix: svgIcon('<path d="M3 7h4c5 0 6 10 11 10h3M3 17h4c2 0 3-1.5 4-3.5M15 9.5C16 8 17 7 18 7h3"/><path d="M19 4.5L21.5 7 19 9.5M19 14.5l2.5 2.5-2.5 2.5"/>'),
    flag: svgIcon('<path d="M6 21V4"/><path d="M6 4.5c4-2 7 2 11 0v8c-4 2-7-2-11 0"/>'),
    blocks: svgIcon('<rect x="3" y="5" width="7" height="5" rx="1"/><rect x="10" y="5" width="7" height="5" rx="1"/><rect x="3" y="14" width="7" height="5" rx="1"/><rect x="10" y="14" width="11" height="5" rx="1"/>'),
    trophy: svgIcon('<path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 5.5H4.3c0 3 1.3 4.7 3.7 5M16.5 5.5h3.2c0 3-1.3 4.7-3.7 5M12 14v3.5M8.5 20h7M9.5 17.5h5"/>'),
    bolt: svgIcon('<path fill="currentColor" stroke-width="1.2" d="M13.5 2.5L5 13.5h6l-1.5 8 8.5-11h-6z"/>'),
    map: svgIcon('<path d="M3.5 6.5l5.5-2.5 6 2.5 5.5-2.5v13.5L15 20l-6-2.5-5.5 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>'),
    pie: svgIcon('<path d="M12 3.5a8.5 8.5 0 1 0 8.5 8.5H12z"/><path d="M15 2.8A8.5 8.5 0 0 1 21.2 9H15z" fill="currentColor"/>'),
    speak: svgIcon('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke-width="1.4"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
    print: svgIcon('<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>'),
    help: svgIcon('<circle cx="12" cy="12" r="9"/><path d="M9.3 9.3a2.8 2.8 0 0 1 5.4.9c0 1.9-2.7 2.3-2.7 4.1"/><path d="M12 17.3v.2"/>'),
    gear: svgIcon('<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>'),
    arrow: svgIcon('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    plus: svgIcon('<path d="M12 5v14M5 12h14" stroke-width="2.4"/>'),
    minus: svgIcon('<path d="M5 12h14" stroke-width="2.4"/>'),
    back: svgIcon('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
    undo: svgIcon('<path d="M8.5 5L4 9.5 8.5 14"/><path d="M4.5 9.5H14a5.2 5.2 0 0 1 0 10.4h-4"/>'),
    again: svgIcon('<path d="M4.6 12a7.6 7.6 0 1 0 2.3-5.4"/><path d="M4 3.8v4.7h4.7"/>'),
    peak: svgIcon('<path d="M2.5 19.5L9 7l4.2 7.4 2-3.2 6.3 8.3z"/><path d="M7.2 10.6L9 12.2l1.9-1.6"/>'),
    sheet: svgIcon('<path d="M6 3.5h8.3l4.2 4.2v12.8H6z"/><path d="M14 3.7V8h4.3M9 12h6.5M9 15.8h6.5"/>'),
    link: svgIcon('<path d="M10 13.8a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.1l-1.1 1.1"/><path d="M14 10.2a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.1-1.1"/>'),
    image: svgIcon('<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="8.6" cy="10" r="1.6"/><path d="M4 17.2l5-4.6 3.5 3 3.4-3.4 4.6 4.3"/>'),
    trash: svgIcon('<path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7M10.6 10.5v5.8M13.4 10.5v5.8"/>'),
    erase: svgIcon('<path d="M9 6h11.5v12H9l-5.5-6z"/><path d="M12.2 9.7l4.6 4.6M16.8 9.7l-4.6 4.6"/>'),
    stop: svgIcon('<rect x="6.5" y="6.5" width="11" height="11" rx="1.8" fill="currentColor"/>'),
  };

  /* The page's friend: a block with two bits, a face and feet. */
  const MASCOT = '<svg viewBox="0 0 120 96" aria-hidden="true">'
    + '<rect class="bm-mz-foot" x="30" y="76" width="16" height="10" rx="4"/><rect class="bm-mz-foot" x="74" y="76" width="16" height="10" rx="4"/>'
    + '<rect class="bm-mz-a" x="10" y="20" width="50" height="58" rx="12"/><rect class="bm-mz-b" x="60" y="20" width="50" height="58" rx="12"/>'
    + '<rect class="bm-mz-a" x="40" y="20" width="22" height="58"/><rect class="bm-mz-b" x="60" y="20" width="22" height="58"/>'
    + '<rect class="bm-mz-line" x="10" y="20" width="100" height="58" rx="12"/><line class="bm-mz-line" x1="60" y1="20" x2="60" y2="78"/>'
    + '<circle cx="44" cy="45" r="8" class="bm-mz-eye"/><circle cx="76" cy="45" r="8" class="bm-mz-eye"/>'
    + '<circle cx="46" cy="46" r="3.6" class="bm-mz-pupil"/><circle cx="78" cy="46" r="3.6" class="bm-mz-pupil"/>'
    + '<path d="M49 60q11 10 22 0" class="bm-mz-mouth"/><circle cx="34" cy="58" r="4" class="bm-mz-cheek"/><circle cx="86" cy="58" r="4" class="bm-mz-cheek"/>'
    + '</svg>';
  const mascot = cls => h('span', { class: `bm-mascot${cls ? ` ${cls}` : ''}` }, (() => { const s = h('span'); s.innerHTML = MASCOT; return s.firstChild; })());

  function starsEl(n, max) {
    const box = h('span', { class: 'bm-stars', role: 'img', 'aria-label': `${n} av ${max || 3} stjärnor` });
    for (let i = 0; i < (max || 3); i++) box.append(h('span', { class: `bm-star${i < n ? ' is-on' : ''}`, icon: 'star' }));
    return box;
  }

  /* ── A problem in print ───────────────────────────────────────────────── */

  /* Its text, the fractions printed as fractions. */
  function textEl(p) {
    const out = h('span', { class: 'bm-plain' });
    p.text.forEach((sent, i) => {
      if (i) out.append(' ');
      sent.forEach((tok, j) => {
        if (j && tok.t !== 'p') out.append(' ');
        out.append(tok.t === 'f' ? fracEl(tok.n, tok.d) : tok.t === 'n' ? P.fmt(tok.v) : tok.s);
      });
    });
    return out;
  }
  /* A line of working: what it is, how it is worked out, what it comes to. */
  function lineEl(ln, cls) {
    return h('div', { class: `bm-cline is-done${cls || ''}` },
      h('span', { class: 'bm-cleft', text: ln.left }), h('span', { class: 'bm-carrow', text: '→', 'aria-hidden': 'true' }),
      ln.given ? null : h('span', { class: 'bm-cshow', text: `${ln.show} =` }), h('span', { class: 'bm-cval', text: P.fmt(ln.v) }));
  }
  const workEl = p => h('div', { class: 'bm-calc is-summary' }, ...p.calc.map(ln => lineEl(ln)));
  /* The answer in its sentence; `it` stands where the number goes. */
  function answerEl(p, it) {
    const a = p.answer;
    return h('p', { class: `bm-answer${it ? ' has-field' : ''}` }, h('b', { class: 'bm-answer-lead', text: 'Svar: ' }), a.pre ? `${a.pre} ` : null,
      it || h('b', { class: 'bm-answer-val', text: P.fmt(a.v) }), ` ${a.post}`);
  }

  /* ── One choice of a few, in a row ────────────────────────────────────── */

  /* name says which choice it is; action is told of a new one, the value on
     the button. The arrow keys, Home and End go along it (rowKeys). */
  function seg(o) {
    return h('div', { class: 'bm-seg', role: 'radiogroup', 'aria-label': o.label, 'data-seg': o.name },
      ...o.options.map(([value, text]) => h('button', {
        type: 'button', role: 'radio', 'aria-checked': String(value === o.value), tabindex: value === o.value ? '0' : '-1',
        'data-on-click': o.action, 'data-seg': o.name, 'data-value': String(value), text,
      })));
  }
  function setSeg(name, value) {
    for (const b of document.querySelectorAll(`button[data-seg="${name}"]`)) {
      const on = b.getAttribute('data-value') === String(value);
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  }
  /* In a row of tabs or of choices the arrow keys go to the next one and
     choose it. The row may be drawn anew by that: the one chosen has the
     focus then all the same. */
  function rowKeys(e) {
    const row = e.target.closest && e.target.closest('[role="tablist"], [role="radiogroup"].bm-seg');
    if (!row || e.altKey || e.ctrlKey || e.metaKey) return false;
    const all = [...row.querySelectorAll('button')].filter(b => !b.hidden && !b.disabled);
    const at = all.indexOf(e.target.closest('button'));
    if (at < 0) return false;
    const n = all.length;
    const to = { ArrowRight: (at + 1) % n, ArrowDown: (at + 1) % n, ArrowLeft: (at + n - 1) % n, ArrowUp: (at + n - 1) % n, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return false;
    e.preventDefault();
    const b = all[to];
    const same = b.id ? `#${b.id}` : `button[data-seg="${b.getAttribute('data-seg')}"][data-value="${b.getAttribute('data-value')}"]`;
    b.click();
    const now = b.isConnected ? b : document.querySelector(same);
    if (now) now.focus();
    return true;
  }

  /* ── Number keys on the page ──────────────────────────────────────────── */

  /* A phone's own keyboard covers the model just when it is needed. These
     keys write in the field that field() gives, at its caret, and leave the
     focus where it is. */
  function pad(field) {
    const keys = ['1', '2', '3', '4', '5', 'erase', '6', '7', '8', '9', '0', ','];
    const box = h('div', { class: 'bm-pad', role: 'group', 'aria-label': 'Siffror' }, ...keys.map(k => h('button', {
      type: 'button', class: 'bm-key', 'data-key': k, 'aria-label': k === 'erase' ? 'Sudda' : k === ',' ? 'Komma' : null, tabindex: '-1',
    }, k === 'erase' ? h('span', { icon: 'erase' }) : k)));
    const hold = e => { if (e.target.closest('.bm-key')) e.preventDefault(); };
    box.addEventListener('pointerdown', hold);
    box.addEventListener('mousedown', hold);
    box.addEventListener('click', e => {
      const key = e.target.closest('.bm-key');
      const f = key && field();
      if (!f || f.disabled || f.readOnly) return;
      const k = key.getAttribute('data-key');
      const here = document.activeElement === f;
      let a = here ? f.selectionStart : f.value.length, b = here ? f.selectionEnd : f.value.length;
      if (k === 'erase') { if (a === b) a = Math.max(0, a - 1); f.setRangeText('', a, b, 'end'); }
      else if (f.value.length - (b - a) < (f.maxLength > 0 ? f.maxLength : 12)) f.setRangeText(k, a, b, 'end');
      f.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return box;
  }

  /* ── Pictures of models ───────────────────────────────────────────────── */

  function modelSvg(model, cls, width) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', `bm-svg${cls ? ` ${cls}` : ''}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', D.describe(model));
    svg.__model = model;
    if (width) D.render(svg, model, { width });
    return svg;
  }

  /* Pictures drawn at the width of their box, once it has one, and again
     when it changes. */
  const sized = new Set();
  let fitQueued = false;
  function fitSoon() {
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(() => { fitQueued = false; fitPictures(); });
  }
  function fitPictures() {
    for (const svg of sized) {
      if (!svg.isConnected) { sized.delete(svg); continue; }
      const box = svg.parentElement;
      const w = Math.floor(box.clientWidth);
      if (w > 0 && w !== svg.__w) { svg.__w = w; D.render(svg, svg.__model, { width: w }); }
    }
  }
  /* Every picture measured and drawn again: the fonts have come, or the
     page has been on paper. */
  function refit() {
    for (const svg of sized) svg.__w = 0;
    fitPictures();
  }
  function sizedSvg(model, cls) {
    const svg = modelSvg(model, cls);
    sized.add(svg);
    fitSoon();
    return svg;
  }

  return { h, rich, fracEl, ICON, mascot, starsEl, textEl, lineEl, workEl, answerEl, seg, setSeg, rowKeys, pad, modelSvg, sizedSvg, fitSoon, fitPictures, refit };
})();
