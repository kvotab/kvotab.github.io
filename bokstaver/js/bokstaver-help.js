/* ==========================================================================
   BOKSTÄVER: HELP

   What it says is in bokstaver.html, in sections. Here are its contents, the
   little pictures of the marks (drawn by what draws them in the exercises, so
   that they are the same), and how it is opened where it is wanted: the
   button with a question mark in an exercise opens it at what is going on.

     open(topic)   'letter', 'word', … : the section bk-h-<topic>
   ========================================================================== */
(function (root) {
  'use strict';

  const { $, h, open: show } = root.BK_DOM, { tick } = root.BK_BOXES, D = root.BK_DRAW, MINE = root.BK_MINE, PLAY = root.BK_PLAY;

  /** The marks, each on a small canvas of w by h px. */
  const PICS = {
    start: { w: 74, paint(ctx, w, hh, c) {
      ctx.lineCap = 'round'; ctx.strokeStyle = c.track; ctx.lineWidth = 15; ctx.beginPath(); ctx.moveTo(17, hh / 2); ctx.lineTo(w - 12, hh / 2); ctx.stroke();
      ctx.strokeStyle = ctx.fillStyle = c.guide; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(17, hh / 2); ctx.lineTo(w - 22, hh / 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(w - 12, hh / 2); ctx.lineTo(w - 23, hh / 2 - 6); ctx.lineTo(w - 23, hh / 2 + 6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = c.start; ctx.beginPath(); ctx.arc(17, hh / 2, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = c.paper; ctx.font = '700 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('1', 17, hh / 2 + 0.8);
    } },
    good: { w: 40, paint: (ctx, w, hh, c) => tick(ctx, w / 2, hh / 2, 13, c.good, 'right') },
    other: { w: 40, paint: (ctx, w, hh, c) => tick(ctx, w / 2, hh / 2, 13, c.other, 'other') },
    dots: { w: 56, paint(ctx, w, hh, c) { [14, 28, 42].forEach((x, i) => { ctx.fillStyle = i < 2 ? c.good : c.track; ctx.beginPath(); ctx.arc(x, hh / 2, 5, 0, Math.PI * 2); ctx.fill(); }); } },
    under: { w: 82, paint(ctx, w, hh, c) { ctx.fillStyle = c.good; ctx.beginPath(); ctx.arc(14, hh / 2, 5, 0, Math.PI * 2); ctx.fill(); tick(ctx, 41, hh / 2, 9.5, c.other, 'other'); tick(ctx, 68, hh / 2, 9.5, c.guide, 'other'); } },
  };
  const HIGH = 34;

  function pictures() {
    for (const box of $('help').querySelectorAll('[data-pic]')) {
      const p = PICS[box.dataset.pic];
      if (!p) { if (!box.firstChild) box.append(PLAY.meters({ measures: { line: { value: 0.6 }, size: { value: null }, lean: { value: null }, space: { value: null } } })[0]); continue; }
      let c = box.querySelector('canvas');
      if (!c) box.append(c = h('canvas', { 'aria-hidden': 'true', style: `width:${p.w}px;height:${HIGH}px` }));
      new MINE.Mini(c).still(ctx => p.paint(ctx, p.w, HIGH, D.palette()));
    }
  }

  const at = topic => $('h-' + topic);
  /** To a section of it, with its heading at the top. */
  function go(topic) {
    const s = at(topic), body = $('help-body');
    if (s) body.scrollTop += s.getBoundingClientRect().top - body.getBoundingClientRect().top - 12;
  }
  function open(topic) {
    if (!$('toc').firstChild) {
      $('toc').append(...[...$('help').querySelectorAll('section[id]')].map(s => { const b = h('button', { type: 'button', text: s.querySelector('h3').textContent }); b.addEventListener('click', () => { go(s.id.replace('bk-h-', '')); const t = s.querySelector('h3'); t.tabIndex = -1; t.focus({ preventScroll: true }); }); return b; }));
    }
    show('help');
    pictures();
    if (topic) go(topic);
  }
  document.addEventListener('bk:theme', () => { if ($('help').open) pictures(); });

  root.BK_HELP = { open, go };
})(window);
