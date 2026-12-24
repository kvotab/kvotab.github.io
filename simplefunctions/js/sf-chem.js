/* ==========================================================================
   SIMPLEFUNCTIONS.HTML: FORMULAS AS THEY ARE PRINTED

   The dataset writes a formula in one line, the charge sign first:
   UO2(CO3)3-4, Th(OH)4(aq), TcO2·1.63H2O(s), SO4-2. Here it is set as a
   text prints it, UO₂(CO₃)₃⁴⁻, for the page (html), for a chart's labels
   (html too: Plotly reads sub and sup) and for places that take plain text
   only (unicode).

   A name that is no formula, Coffinite or "new solid 1", is left as it is:
   a text is a formula only when all of it can be read as one, of elements
   there are.

   No page in it: simplefunctions/tests/test-rules.js runs it under Node.
   One global, SFChem.
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.SFChem = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SYMBOLS = new Set(('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr '
    + 'Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os '
    + 'Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr D T').split(' '));
  /** What stands in brackets after a formula: the state it is in. */
  const PHASE = /^\((?:aq|g|s|cr|c|am|l|sol|beta|alpha|nat|cer|am,\s*(?:fresh|aged|hyd))\)/i;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /**
   * A formula as runs of text, [{text, as: '' | 'sub' | 'sup'}], or null
   * where the text is no formula.
   */
  function runs(formula) {
    const s = String(formula === undefined || formula === null ? '' : formula).trim();
    const out = [];
    const put = (text, as) => {
      const last = out[out.length - 1];
      if (last && last.as === as) last.text += text; else out.push({ text, as });
    };
    let i = 0;
    let depth = 0;
    let counted = false;     // an element or a closing bracket stands before: digits are its number
    let any = false;
    while (i < s.length) {
      const rest = s.slice(i);
      const phase = depth === 0 && any ? PHASE.exec(rest) : null;
      let m;
      if (phase) {
        put(phase[0].replace(/,\s*/, ', '), '');
        i += phase[0].length;
        counted = false;
      } else if ((m = /^[A-Z][a-z]?/.exec(rest)) && SYMBOLS.has(m[0])) {
        put(m[0], '');
        i += m[0].length;
        counted = true;
        any = true;
      } else if (/^[([]/.test(rest)) {
        put(rest[0], '');
        depth++;
        i++;
        counted = false;
      } else if (/^[)\]]/.test(rest)) {
        if (!depth) return null;
        put(rest[0], '');
        depth--;
        i++;
        counted = true;
      } else if (counted && (m = /^\d*\.?\d+/.exec(rest))) {
        put(m[0], 'sub');
        i += m[0].length;
        counted = false;
      } else if (any && depth === 0 && (m = /^([+-])(\d*)$/.exec(rest.replace(/−/g, '-')))) {
        // The charge ends the formula: a chemist writes the number first.
        put(`${m[2] === '1' ? '' : m[2]}${m[1] === '-' ? '−' : '+'}`, 'sup');
        i = s.length;
      } else if (any && depth === 0 && (m = /^[·:•*](\d*\.?\d+)?/.exec(rest))) {
        put(`·${m[1] || ''}`, '');
        i += m[0].length;
        counted = false;
      } else return null;
    }
    return any && depth === 0 ? out : null;
  }

  /** A formula, or a name that is none, as markup. */
  function html(formula) {
    const r = runs(formula);
    if (!r) return esc(formula === undefined || formula === null ? '' : formula);
    return r.map((x) => (x.as ? `<${x.as}>${esc(x.text)}</${x.as}>` : esc(x.text))).join('');
  }

  const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '.': '.' };
  const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '−': '⁻' };
  /** The same in plain text, with the small digits print has. */
  function unicode(formula) {
    const r = runs(formula);
    if (!r) return String(formula === undefined || formula === null ? '' : formula);
    return r.map((x) => (x.as ? [...x.text].map((c) => (x.as === 'sub' ? SUB : SUP)[c] || c).join('') : x.text)).join('');
  }

  /** A reaction as markup: "Sr+2 + H2O = SrOH+ + H+" with every formula set, and a sign for each arrow that is written. */
  function reactionHtml(rx) {
    const s = String(rx || '');
    const sides = s.replace(/→|⇌|<=>|=>/g, '=').split('=');
    if (sides.length !== 2) return esc(s);
    const side = (t) => t.trim().split(/\s+\+\s+/).map((term) => {
      const m = /^(\d*\.?\d+)\s*(?=[A-Z([])(.+)$/.exec(term.trim());
      return m ? `${esc(m[1])}&nbsp;${html(m[2])}` : html(term.trim());
    }).join(' + ');
    return `${side(sides[0])} = ${side(sides[1])}`;
  }

  /** What each ligand of the scheme is called: its concentration, or the pressure of the gas. */
  const LIGAND = { H: ['H+'], CO3: ['CO3-2'], SO4: ['SO4-2'], Cl: ['Cl-'], Ca: ['Ca+2'], Na: ['Na+'], Fe: ['Fe+2'], O2: ['O2', 'p'], Si: ['H4SiO4'] };
  function ligandHtml(key) {
    const [formula, p] = LIGAND[key] || [key];
    return p ? `<i>${p}</i>${html(formula)}` : `[${html(formula)}]`;
  }

  /**
   * The ligand dependence written out as markup, from the exponents in the
   * order of `keys` (SFModel.LIGANDS): [H⁺]²·pO₂^0.5 / [H₄SiO₄].
   */
  function dependenceHtml(exponents, keys) {
    const up = [], down = [];
    exponents.forEach((p, i) => {
      if (!p) return;
      const a = Math.round(Math.abs(p) * 1e6) / 1e6;
      (p > 0 ? up : down).push(`${ligandHtml(keys[i])}${a === 1 ? '' : `<sup>${a}</sup>`}`);
    });
    const top = up.join('·') || '1';
    return down.length ? `${top} / ${down.length > 1 ? `(${down.join('·')})` : down[0]}` : top;
  }

  /**
   * A sentence as markup: the formulas in it set, HCO3- and [Fe+2] among
   * the words, and numbers written 1.85e−4 as powers of ten. A word is taken
   * for a formula only where it has a charge, or two elements and a digit,
   * so that P95 and U-238 are left as they are.
   */
  function prose(text) {
    return String(text === undefined || text === null ? '' : text).split(/(\s+)/).map((word) => {
      let [, open, body, close] = /^([[(]*)(.*?)([.,;:]*)$/.exec(word) || [];
      if (!body) return esc(word);
      // The bracket that a word was opened with, and one that a phrase was opened with further back.
      while (/[)\]]$/.test(body) && (body.match(/[)\]]/g).length > (body.match(/[[(]/g) || []).length)) { close = body.slice(-1) + close; body = body.slice(0, -1); }
      const number = /^([−+±]?)(\d+(?:\.\d+)?)e(−?\d+)$/.exec(body);
      if (number) return `${esc(open)}${number[1]}${number[2] === '1' ? '' : `${number[2]}·`}10<sup>${number[3]}</sup>${esc(close)}`;
      const charged = /[A-Za-z\d)][+-]\d?$/.test(body);
      const symbols = (body.match(/[A-Z]/g) || []).length;
      const formula = (charged || body === 'O2' || (symbols > 1 && /\d/.test(body))) && !/^[A-Z]{2,}-\d/.test(body);
      return formula && runs(body) ? `${esc(open)}${html(body)}${esc(close)}` : esc(word);
    }).join('');
  }

  /** Text for a chart's label where it may come from a file: no markup but what is made here. */
  function label(formula) {
    return runs(formula) ? html(formula) : String(formula === undefined || formula === null ? '' : formula).replace(/[<>&"]/g, '');
  }

  return Object.freeze({ runs, html, unicode, label, prose, reactionHtml, ligandHtml, dependenceHtml, esc, SYMBOLS });
}));
