/* ==========================================================================
   WINNETKAKORT - DRAWING A CARD

   A card's question and answer as HTML, and the small pictures of the hints
   as SVG: on the screen (winnetkakort-round.js), on the first view
   (winnetkakort-home.js) and on paper (winnetkakort-paper.js). Only strings
   are made here, no page is touched.
   ========================================================================== */

const WK_DRAW = (() => {
  'use strict';

  const S = typeof WK_SETS !== 'undefined' ? WK_SETS : require('./winnetkakort-sets.js');
  const esc = typeof kvotEscapeHtml !== 'undefined' ? kvotEscapeHtml
    : s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

  /* ── The question ────────────────────────────────────────────────────── */

  function tokenHtml(t, blank, signs) {
    if (t === S.BLANK) return blank();
    if (typeof t === 'string') {
      if (t === '%') return '<span class="wk-pct">%</span>';
      if (t === '=') return '<span class="wk-sym">=</span>';
      return `<span class="wk-word">${esc(t)}</span>`;
    }
    if ('num' in t) {
      const s = esc(S.fmtPlain(t.num));
      return `<span class="wk-num${t.ans ? ' wk-ans' : ''}">${t.paren ? `(${s})` : s}</span>`;
    }
    if ('op' in t) return `<span class="wk-sym">${S.SIGNS[signs][t.op]}</span>`;
    if ('frac' in t) {
      return `<span class="wk-frac" aria-label="${t.frac[0]}/${t.frac[1]}"><span>${t.frac[0]}</span><span>${t.frac[1]}</span></span>`;
    }
    if ('pow' in t) return `<span class="wk-num">${t.pow[0]}<sup>${t.pow[1]}</sup></span>`;
    if ('sqrt' in t) return `<span class="wk-sqrt"><span class="wk-sqrt-sign">√</span><span class="wk-sqrt-arg">${t.sqrt}</span></span>`;
    return '';
  }

  /** @param {function(): string} blank - what stands where the answer goes */
  const eqHtml = (tokens, blank, signs) => tokens.map(t => tokenHtml(t, blank, signs)).join('');

  /** The tokens with the blank filled in: the back of the card. */
  const answered = q => q.tokens.map(t => (t === S.BLANK ? { num: q.answer, ans: true } : t));

  /** A question on one line. One in words ends with its own question mark. */
  const asked = (q, signs) => S.plainText(q.tokens, signs).replace(/\? \?/, '?');

  /** Hints are written with · and /; whoever has × and ÷ gets them here too. */
  const withSigns = (text, signs) => (signs === 'kryss' ? text.replace(/ · /g, ' × ').replace(/ \/ /g, ' ÷ ') : text);

  /* ── Pictures for the hints ──────────────────────────────────────────── */

  function tenFramesSvg(pic) {
    const tones = pic.parts.flatMap(p => Array(p.n).fill(p.tone));
    const total = tones.length;
    const frames = Math.max(1, Math.ceil(total / 10));
    const cell = 26, gap = 16;
    const width = frames * 5 * cell + (frames - 1) * gap, height = 2 * cell;
    let out = '';
    for (let i = 0; i < frames * 10; i++) {
      const frame = Math.floor(i / 10), j = i % 10;
      const x = frame * (5 * cell + gap) + (j % 5) * cell, y = Math.floor(j / 5) * cell;
      out += `<rect class="wk-pic-cell" x="${x + 0.5}" y="${y + 0.5}" width="${cell - 1}" height="${cell - 1}"/>`;
      if (i < total) {
        const cx = x + cell / 2, cy = y + cell / 2;
        const crossed = i >= total - pic.crossed;
        out += `<circle class="wk-pic-${tones[i]}${crossed ? ' wk-pic-gone' : ''}" cx="${cx}" cy="${cy}" r="8.5"/>`;
        if (crossed) out += `<path class="wk-pic-x" d="M${cx - 7} ${cy - 7}L${cx + 7} ${cy + 7}M${cx + 7} ${cy - 7}L${cx - 7} ${cy + 7}"/>`;
      }
    }
    return `<svg class="wk-pic" viewBox="-1 -1 ${width + 2} ${height + 2}" width="${width + 2}" height="${height + 2}" role="img" aria-label="Tiorutor">${out}</svg>`;
  }

  const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;

  function arraySvg(pic) {
    const step = 15, gap = 7;
    const at = i => i * step + Math.floor(i / 5) * gap + step / 2;
    const width = at(pic.cols - 1) + step / 2, height = at(pic.rows - 1) + step / 2;
    let out = '';
    for (let r = 0; r < pic.rows; r++) for (let c = 0; c < pic.cols; c++) {
      out += `<circle class="wk-pic-a" cx="${at(c)}" cy="${at(r)}" r="5"/>`;
    }
    return `<svg class="wk-pic" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img"
      aria-label="${many(pic.rows, 'rad', 'rader')} med ${many(pic.cols, 'prick', 'prickar')}">${out}</svg>`;
  }

  function lineSvg(pic) {
    const step = 22, pad = 14, width = 20 * step + 2 * pad, y = 22;
    const x = n => pad + (n + 10) * step;
    let out = `<path class="wk-pic-axis" d="M${pad - 8} ${y}H${width - pad + 8}"/>`;
    for (let n = -10; n <= 10; n++) {
      const major = n % 5 === 0;
      out += `<path class="wk-pic-axis" d="M${x(n)} ${y - (major ? 7 : 4)}V${y + (major ? 7 : 4)}"/>`;
      if (major && n !== pic.mark) out += `<text class="wk-pic-label" x="${x(n)}" y="${y + 22}">${esc(S.fmtPlain(n))}</text>`;
    }
    out += `<circle class="wk-pic-a" cx="${x(pic.mark)}" cy="${y}" r="7"/>`;
    out += `<text class="wk-pic-label wk-pic-mark" x="${x(pic.mark)}" y="${y + 22}">${esc(S.fmtPlain(pic.mark))}</text>`;
    return `<svg class="wk-pic" viewBox="0 0 ${width} 50" width="${width}" height="50" role="img" aria-label="Tallinje från −10 till 10">${out}</svg>`;
  }

  function picHtml(pic) {
    if (!pic) return '';
    if (pic.type === 'ten') return tenFramesSvg(pic);
    if (pic.type === 'array') return arraySvg(pic);
    if (pic.type === 'line') return lineSvg(pic);
    return '';
  }

  return { esc, eqHtml, answered, asked, withSigns, picHtml };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = WK_DRAW;
