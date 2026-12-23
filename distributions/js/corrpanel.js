/* ==========================================================================
   distributions.html: RANK CORRELATIONS BETWEEN THE DISTRIBUTIONS

   The pairs of distributions whose draws are to go together, in a box of
   the Sample tab: a row for each pair with the rank correlation asked for,
   the one its draws have, and what is wrong with it. They hold for the
   samples of that tab and for every Monte Carlo of an expression alike
   (correlate.js puts the draws in the order).
   ========================================================================== */

import { readPairs, groupsOf, lettingHold, rankCorrelation } from './correlate.js';
import { fmt } from './format.js';
import { el } from './dom.js';

const pairName = ({ a, b }) => `${a} and ${b}`;
const listed = (what) => (what.length < 2 ? what.join('') : `${what.slice(0, -1).join(', ')}, and ${what[what.length - 1]}`);

/* What is said of pairs that cannot all hold: why, what is used in their stead, and what would let them. */
function contradiction(group) {
  const fill = lettingHold(group);
  const few = fill.length <= 3;
  const why = !fill.length ? 'at once: no draws have them together'
    : few ? `while the ${fill.length > 1 ? 'pairs' : 'pair'} ${listed(fill.map(pairName))}, which ${fill.length > 1 ? 'have no number here, count' : 'has no number here, counts'} as uncorrelated`
      : 'while the pairs that have no number here count as uncorrelated';
  const would = !fill.length ? '' : ` They would with ${few ? `${listed(fill.map((p) => `${pairName(p)} at ${fmt(p.r, 6)}`))} as well` : 'numbers for those pairs too'}.`;
  return `These cannot all hold ${why}. The nearest that can are used: ${group.moved.map((m) => `${pairName(m)} ${fmt(m.used, 3)}, for ${fmt(m.asked, 3)}`).join('; ')}.${would}`;
}

export function setupCorr(app) {
  const $ = (id) => document.getElementById(id);
  const rows = () => app.state.sample.corr;
  const letters = () => app.items().map((it) => it.letter);
  const achieved = new WeakMap();    // the draws of one -> those of another -> their rank correlation

  /** The pairs asked for that can be had, as numbers. */
  function pairs() {
    const there = new Set(app.state.dists.map(app.letterOf));
    return readPairs(rows(), (l) => there.has(l)).pairs;
  }

  function had(x, y) {
    if (!achieved.has(x)) achieved.set(x, new WeakMap());
    const of = achieved.get(x);
    if (!of.has(y)) of.set(y, rankCorrelation(x, y));
    return of.get(y);
  }

  /* The rows as they are asked for; what follows from them is state() below. */
  function render() {
    const box = $('dsCorrList');
    const its = app.items();
    const select = (key, i, value) => {
      const sel = el('select', { 'data-i': i, 'data-key': key, 'data-on-change': 'ds:corrPick', 'aria-label': key === 'a' ? `Pair ${i + 1}, one distribution` : `Pair ${i + 1}, the other` });
      for (const it of its) sel.append(el('option', { value: it.letter, text: it.name }));
      if (!its.some((it) => it.letter === value)) sel.append(el('option', { value, text: `${value} (removed)` }));
      sel.value = value;
      return sel;
    };
    box.replaceChildren(...rows().map((p, i) => el('div', { class: 'ds-corr-row' },
      select('a', i, p.a), el('span', { text: 'and' }), select('b', i, p.b),
      el('input', { type: 'text', inputmode: 'decimal', class: 'num', 'data-i': i, 'data-on-input': 'ds:corrValue', value: p.r, placeholder: '−1 to 1', 'aria-label': `Pair ${i + 1}, rank correlation`, autocomplete: 'off' }),
      el('span', { class: 'ds-corr-had', 'data-had': i }),
      el('button', { type: 'button', class: 'ds-remove', 'data-i': i, 'data-on-click': 'ds:corrRemove', 'aria-label': `Remove pair ${i + 1}`, text: '×' }))));
    $('dsCorrAdd').disabled = letters().length < 2;
  }

  /**
   * What each row comes to: the rank correlation its draws have, or why it
   * is left out; and what had to give when they cannot all hold.
   *
   * @param {function(string): ?Float64Array} drawsOf   a letter's draws, while they are there
   */
  function state(drawsOf) {
    const there = new Set(letters());
    const { pairs: ok, why } = readPairs(rows(), (l) => there.has(l));
    rows().forEach((p, i) => {
      const at = document.querySelector(`[data-had="${i}"]`);
      if (!at) return;
      const typed = $('dsCorrList').querySelector(`input[data-i="${i}"]`);
      const empty = String(p.r).trim() === '';
      if (typed) typed.setAttribute('aria-invalid', String(!!why[i] && !empty));
      at.classList.toggle('error', !!why[i] && !empty);
      const x = why[i] ? null : drawsOf(p.a);
      const y = why[i] ? null : drawsOf(p.b);
      at.textContent = why[i] || (x && y ? `the draws have ${fmt(had(x, y), 3)}` : '');
    });
    const against = groupsOf(ok).filter((g) => g.moved.length);
    const note = $('dsCorrNote');
    note.hidden = !against.length;
    note.textContent = against.map(contradiction).join(' ');
    $('dsCorrCount').textContent = ok.length ? `${ok.length} pair${ok.length > 1 ? 's' : ''}` : 'none: every distribution is drawn by itself';
  }

  /* The draws follow, the samples' and the Monte Carlo distributions'. */
  function changed(redraw) {
    if (redraw) render();
    app.refresh();
  }

  registerActions({
    'ds:corrAdd': () => {
      const all = letters();
      if (all.length < 2) return;
      /* the first pair not yet in the list */
      const taken = new Set(rows().flatMap((p) => [p.a + p.b, p.b + p.a]));
      let pick = [all[0], all[1]];
      search: for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (!taken.has(all[i] + all[j])) { pick = [all[i], all[j]]; break search; }
      rows().push({ a: pick[0], b: pick[1], r: '' });
      changed(true);
      const typed = $('dsCorrList').querySelector(`input[data-i="${rows().length - 1}"]`);
      if (typed) typed.focus();
    },
    'ds:corrPick': (ev, sel) => { rows()[Number(sel.dataset.i)][sel.dataset.key] = sel.value; changed(false); },
    'ds:corrValue': (ev, input) => { rows()[Number(input.dataset.i)].r = input.value; app.refreshSoon(); },
    'ds:corrRemove': (ev, b) => { rows().splice(Number(b.dataset.i), 1); changed(true); $('dsCorrAdd').focus(); },
  });

  return {
    pairs, render, state,
    /** Open where there is something in it. */
    reset() { $('dsCorrBox').open = rows().length > 0; render(); },
  };
}
