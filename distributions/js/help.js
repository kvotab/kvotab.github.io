/* ==========================================================================
   distributions.html: THE HELP

   The families: one card each, made from its own definition (families.js),
   so that the Help cannot disagree with what the page computes: its
   parameters, density and distribution function, mean and variance, its
   parameterisations, how it is fitted, and the same distribution in SciPy.
   The formulas are typeset by MathJax, which is fetched the first time the
   Help is opened.

   And the way about in it: the sections listed beside the text, the one
   being read marked, a search over all of it (helpfind.js), and an address
   for every section and family (distributions.html#help-fit, #fam-gamma).
   ========================================================================== */

import { FAMILIES, GROUPS, parameterisationsOf } from './families.js';
import { DOMAINS, symbolOf } from './kit.js';
import { el, loadScript, scrolls } from './dom.js';
import { search, wordsOf, found } from './helpfind.js';
import { VERSION } from './version.js';

const MATHJAX = {
  src: 'https://cdn.jsdelivr.net/npm/mathjax@3.2.2/es5/tex-mml-chtml.js',
  integrity: 'sha384-Wuix6BuhrWbjDBs24bXrjf4ZQ5aFeFWBuKkFekO2t8xFU0iNaLQfp2K6/1Nxveei',
};

let mathjax = null;

function loadMathJax() {
  if (mathjax) return mathjax;
  if (window.MathJax && window.MathJax.typesetPromise) {
    mathjax = Promise.resolve(window.MathJax);
  } else {
    window.MathJax = {
      tex: { inlineMath: [['\\(', '\\)']], displayMath: [] },
      options: { enableMenu: false },
      startup: { typeset: false },
    };
    mathjax = loadScript(MATHJAX.src, MATHJAX.integrity).then(() => window.MathJax.startup.promise).then(() => window.MathJax);
  }
  return mathjax;
}

const tex = (t) => (t ? `\\(${t}\\)` : '');

function card(fam) {
  const box = el('div', { class: 'ds-fam' });
  box.id = `fam-${fam.id}`;
  box.append(el('h4', { text: fam.label }), el('p', { text: fam.blurb }));
  const dl = el('dl');
  const add = (label, value, isCode = false) => {
    if (!value) return;
    dl.append(el('dt', { text: label }));
    const dd = el('dd');
    if (isCode) dd.append(el('code', { text: value })); else dd.textContent = value;
    dl.append(dd);
  };
  add('Parameters', fam.params.map((p) => {
    const sym = symbolOf(p);
    const words = p.label.replace(sym, '').replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
    const note = DOMAINS[p.domain] ? DOMAINS[p.domain].note : 'any number';
    return `${sym}: ${words.toLowerCase()}, ${note}`;
  }).join('; '));
  if (fam.tex) {
    add(fam.kind === 'discrete' ? 'Probability' : 'Density', tex(fam.tex.pdf));
    add('Distribution function', tex(fam.tex.cdf));
    add('Mean', tex(fam.tex.mean));
    add('Variance', tex(fam.tex.variance));
  }
  add('Given by', parameterisationsOf(fam).map((p) => p.label.toLowerCase()).join('; '));
  let fitted;
  if (!fam.fit) fitted = fam.notFitted ? `not fitted: ${fam.notFitted}` : 'not fitted';
  else {
    fitted = `by maximum likelihood${fam.fit.mom || fam.free ? ' and by the method of moments' : ''}`;
    if (fam.fit.note) fitted += `, with ${fam.fit.note}`;
    if (fam.fit.regular === false) fitted += '; no standard errors (the support moves with a parameter)';
  }
  add('Fitted', fitted);
  add('In SciPy', fam.scipy ? `scipy.stats.${fam.scipy}` : '', true);
  box.append(dl);
  return box;
}

/* The family cards, grouped, into a container; then typeset. */
function buildFamilies(container) {
  container.replaceChildren();
  const toc = el('ul', { class: 'ds-toc' });
  for (const [g, glabel] of GROUPS) {
    const fams = FAMILIES.filter((f) => f.group === g);
    if (!fams.length) continue;
    const h = el('h4', { text: glabel });
    h.id = `fams-${g.toLowerCase().replace(/\s+/g, '-')}`;
    container.append(h);
    for (const fam of fams) {
      container.append(card(fam));
      const li = el('li');
      const a = el('a', { text: fam.label });
      a.href = `#fam-${fam.id}`;
      a.dataset.onClick = 'ds:helpLink';
      li.append(a);
      toc.append(li);
    }
  }
  container.prepend(toc);
  for (const dd of container.querySelectorAll('dd')) scrolls(dd);
  return loadMathJax().then((MJ) => MJ.typesetPromise([container])).catch(() => {
    container.prepend(el('p', { class: 'ds-hint', text: 'The formulas are shown as TeX: MathJax, which draws them, could not be loaded.' }));
  });
}

/**
 * The Help's list of sections, its search and its addresses.
 *
 * @param {function()} show   opens the Help tab
 */
export function setupHelp(show) {
  const $ = (id) => document.getElementById(id);
  const pane = $('pane-help');
  const text = $('dsHelpText');
  const box = $('dsHelpSearch');
  let typeset = null;        // when the formulas are drawn, from the first time the Help is opened
  let links = [];            // [{ a, h }] of the list, in the text's order
  let blocks = null;         // what the search looks through: { title, text, heading, node }
  let hits = [];
  let held = null;           // goes to the last place again, until the reader goes on from it or the text is at rest
  let open = false;          // whether the Help is the tab that is open

  /** Everything that is made the first time the Help is opened. */
  function build() {
    open = true;
    if (typeset) return;
    typeset = buildFamilies($('dsHelpFamilies'));
    $('dsVersion').textContent = `Version ${VERSION}`;
    links = [...text.querySelectorAll('h3[id], h4[id^="help-"]')].map((h) => {
      const a = el('a', { href: `#${h.id}`, 'data-on-click': 'ds:helpLink', text: h.textContent });
      $('dsHelpToc').append(el('li', { class: h.tagName === 'H4' ? 'sub' : '' }, a));
      return { a, h };
    });
    /* the pane scrolls, or, on a phone, what holds it */
    for (const box of [pane, pane.closest('.content')]) if (box) box.addEventListener('scroll', spy, { passive: true });
    for (const what of ['wheel', 'touchmove', 'keydown', 'pointerdown']) pane.addEventListener(what, () => { held = null; }, { passive: true, capture: true });
    new ResizeObserver(() => { if (held && !pane.hidden) held(); }).observe(text);
    spy();
  }

  /* The section at the top of the pane, under the tabs, marked in the list. */
  function spy() {
    if (!links.length || pane.hidden) return;
    const top = Math.max(pane.getBoundingClientRect().top, document.querySelector('.ds-tabbar').getBoundingClientRect().bottom) + 60;
    let at = links[0];
    for (const l of links) if (l.h.getBoundingClientRect().top <= top) at = l;
    if (pane.scrollTop > 0 && pane.scrollTop + pane.clientHeight >= pane.scrollHeight - 2) at = links[links.length - 1];
    for (const l of links) { if (l === at) l.a.setAttribute('aria-current', 'true'); else l.a.removeAttribute('aria-current'); }
  }

  const setAddress = (id) => window.history.replaceState(null, '', `${location.pathname}${location.search}${id ? `#${id}` : ''}`);

  /* When the text is at rest: its formulas are drawn, and no typeface is on its
     way (Safari can call them ready before the last of them has come). */
  async function rest() {
    await typeset;
    do {
      await document.fonts.ready;
      await new Promise((resolve) => { setTimeout(resolve, 500); });
    } while (document.fonts.status === 'loading');
  }

  /* To a place in the text, and there again each time that the text grows or
     shrinks before it is at rest, which moves what is below. */
  function goTo(node, block) {
    const there = () => { node.scrollIntoView({ block }); spy(); };
    held = there;
    there();
    rest().then(() => { if (held === there) held = null; });
  }

  /** Go to a heading or a family by its id; false when there is none. */
  function go(id) {
    show();
    const h = document.getElementById(id);
    if (!h || !text.contains(h)) return false;
    goTo(h, 'start');
    setAddress(id);
    return true;
  }

  /* ---- the search ---- */
  function readBlocks() {
    if (blocks) return;
    blocks = [];
    let title = '';
    for (const node of text.querySelectorAll('h2, h3, h4, p, li, tr, .ds-fam dd')) {
      const heading = /^H[234]$/.test(node.tagName);
      if (heading) title = node.textContent;
      if (node.closest('.ds-toc') || node.querySelector('p, li, mjx-container')) continue;
      const words = (node.tagName === 'TR' ? [...node.cells].map((c) => c.textContent).join(' — ') : node.textContent).replace(/\s+/g, ' ').trim();
      if (words && !words.startsWith('\\(')) blocks.push({ title, text: words, heading, node });
    }
  }

  const mark = typeof window.Highlight === 'function' && window.CSS && CSS.highlights;
  function unmark() { if (mark) CSS.highlights.delete('ds-found'); }

  /* The words where they stand in a place, by the browser's own highlights. */
  function markIn(node) {
    unmark();
    if (!mark) return;
    const words = wordsOf(box.value);
    const ranges = [];
    const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      for (const w of words) for (const [a, b] of found(walk.currentNode.data, [w]) || []) { const r = new Range(); r.setStart(walk.currentNode, a); r.setEnd(walk.currentNode, b); ranges.push(r); }
    }
    if (ranges.length) CSS.highlights.set('ds-found', new window.Highlight(...ranges));
  }

  function find() {
    readBlocks();
    const typed = box.value.trim();
    const { total, hits: got } = search(blocks, typed);
    hits = got;
    $('dsHelpToc').hidden = !!typed;
    $('dsHelpHits').hidden = !typed;
    $('dsHelpFound').hidden = !typed;
    if (!typed) unmark();
    $('dsHelpFound').textContent = !total ? 'Nothing in the Help has all these words.' : `${total} place${total === 1 ? '' : 's'}${total > hits.length ? `, the first ${hits.length} listed` : ''}`;
    $('dsHelpHits').replaceChildren(...hits.map((h, i) => el('li', {}, el('a', { href: '#', 'data-i': i, 'data-on-click': 'ds:helpHit' },
      h.heading ? null : el('b', { text: h.title }), ...h.line.map(([t, on]) => (on ? el('mark', { text: t }) : t))))));
  }

  registerActions({
    'ds:helpLink': (ev, a) => { ev.preventDefault(); go(a.getAttribute('href').slice(1)); },
    'ds:helpSearch': find,
    'ds:helpHit': (ev, a) => {
      ev.preventDefault();
      const { node } = blocks[hits[Number(a.dataset.i)].index];
      goTo(node, /^H/.test(node.tagName) ? 'start' : 'center');
      markIn(node);
      for (const x of $('dsHelpHits').querySelectorAll('[aria-current]')) x.removeAttribute('aria-current');
      a.setAttribute('aria-current', 'true');
    },
  });
  box.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && box.value) { ev.preventDefault(); box.value = ''; find(); }
    if (ev.key === 'Enter' && hits.length) { ev.preventDefault(); $('dsHelpHits').querySelector('a').click(); }
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== '/' || pane.hidden || ev.ctrlKey || ev.metaKey || ev.altKey || ev.target.closest('input, textarea, select, dialog')) return;
    ev.preventDefault();
    box.focus();
    box.select();
  });

  return {
    build, go,
    /** The Help is left: its address goes too. */
    leave() {
      if (!open) return;
      open = false;
      unmark();
      if (/^#(help|fams?)-/.test(location.hash)) setAddress('');
    },
  };
}
