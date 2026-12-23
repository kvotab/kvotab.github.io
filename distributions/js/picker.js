/* ==========================================================================
   distributions.html: CHOOSING A FAMILY BY ITS SHAPE

   A window with a card for every family: its shape at the parameters a new
   one starts with, where its values lie and what it is for; a search over
   all of it, and the groups of the family list. A card chosen is the same as
   the family list's choice: the distribution keeps its mean and SD where the
   new family can have them.
   ========================================================================== */

import { FAMILIES, GROUPS } from './families.js';
import { KINDS } from './state.js';
import { makeDistribution } from './dist.js';
import { sketch } from './sketch.js';
import { theme } from './chart.js';
import { el } from './dom.js';

/* Where a family's values lie, in words. */
function rangeWords(fam) {
  const [a, b] = fam.support(fam.defaults);
  if (fam.kind === 'discrete') return Number.isFinite(b) ? 'whole numbers up to a largest' : 'whole numbers from 0';
  if (Number.isFinite(a) && Number.isFinite(b)) return 'between two ends';
  if (a === 0) return 'above 0';
  if (Number.isFinite(a)) return 'above a lowest value';
  return 'any number';
}

const KIND_WORDS = {
  empirical: ['Values you paste or a sample: interpolated, a kernel density, a histogram or steps, with no family assumed.', { family: 'empirical', method: 'histogram', data: [1, 2, 2.4, 3, 3.1, 3.4, 3.9, 4, 4.4, 4.6, 5, 5.2, 6.1, 7, 8], bins: 7 }],
  table: ['Cumulative probabilities, or the probability of each value, a row for each.', { family: 'table', mode: 'pmf', rows: [[1, 0.15], [2, 0.3], [3, 0.1], [4, 0.25], [5, 0.2]] }],
  mix: ['A value of one distribution or another, each as often as its weight says: two populations in one.', { family: 'mixture', parts: [{ w: 0.6, letter: 'A', spec: { family: 'normal', params: { mu: 0, sigma: 1 } } }, { w: 0.4, letter: 'B', spec: { family: 'normal', params: { mu: 5, sigma: 1.4 } } }] }],
  mc: ['What an expression of the other distributions, such as A * B, gives when they are drawn many times.', { family: 'lognormal', params: { mu: 1, sigma: 0.7 } }],
};

/* What the search looks through. */
const fold = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function setupPicker(app) {
  const $ = (id) => document.getElementById(id);
  const box = $('dsPicker');
  const grid = $('dsPickGrid');
  let cards = null;       // [{ value, group, words, button }], made the first time
  let group = '';
  let drawnIn = '';       // the colours the sketches were drawn in

  function make() {
    const card = (value, label, range, blurb, groupId, more) => {
      const button = el('button', { type: 'button', class: 'ds-pick', 'data-on-click': 'ds:pickOne', 'data-value': value },
        el('span', { class: 'ds-pick-shape' }), el('b', { text: label }), el('span', { class: 'ds-pick-range', text: range }), el('span', { class: 'ds-pick-words', text: blurb }));
      return { value, group: groupId, words: fold([label, range, blurb, more].join(' ')), button };
    };
    cards = [
      ...GROUPS.flatMap(([g, glabel]) => FAMILIES.filter((f) => f.group === g).map((f) => ({
        ...card(f.id, f.label, rangeWords(f), f.blurb, g, `${glabel} ${f.kind} ${f.scipy || ''} ${f.params.map((p) => p.label).join(' ')}`), spec: { family: f.id, params: f.defaults },
      }))),
      ...KINDS.map(([k, label]) => ({ ...card(`kind:${k}`, label, 'no family', KIND_WORDS[k][0], 'none', ''), spec: KIND_WORDS[k][1] })),
    ];
    grid.replaceChildren(...cards.map((c) => c.button), el('p', { class: 'ds-empty', id: 'dsPickNone', text: 'No family has all these words.', hidden: true }));
    $('dsPickGroups').replaceChildren(...[['', 'All'], ...GROUPS, ['none', 'No family']].map(([g, label]) => el('label', {},
      el('input', { type: 'radio', name: 'dsPickGroup', value: g, checked: g === group, 'data-on-change': 'ds:pickGroup' }), el('span', { text: label }))));
  }

  function draw() {
    const colour = theme().series[0];
    if (drawnIn === colour) return;
    drawnIn = colour;
    for (const c of cards) c.button.firstElementChild.replaceChildren(sketch([{ D: makeDistribution(c.spec), colour }], { width: 150, height: 52, pmin: 0.8, pmax: 99.2 }));
  }

  const shown = () => cards.filter((c) => !c.button.hidden);
  function filter() {
    const words = fold($('dsPickSearch').value).split(/\s+/).filter(Boolean);
    for (const c of cards) c.button.hidden = !((!group || c.group === group) && words.every((w) => c.words.includes(w)));
    $('dsPickNone').hidden = shown().length > 0;
  }

  function open() {
    const d = app.activeDist();
    if (!d) return;
    if (!cards) make();
    draw();
    group = '';
    for (const r of document.querySelectorAll('input[name="dsPickGroup"]')) r.checked = r.value === '';
    $('dsPickSearch').value = '';
    filter();
    const now = d.kind === 'family' ? d.family : `kind:${d.kind}`;
    for (const c of cards) { if (c.value === now) c.button.setAttribute('aria-current', 'true'); else c.button.removeAttribute('aria-current'); }
    box.showModal();
    /* the search takes the keyboard, but not on a phone, where the keys would cover the cards */
    if (!window.matchMedia('(pointer: coarse)').matches) $('dsPickSearch').focus();
    const at = cards.find((c) => c.value === now);
    if (at) grid.scrollTop = Math.max(0, at.button.offsetTop - grid.offsetTop - grid.clientHeight / 3);
  }

  function choose(value) {
    box.close();
    app.chooseFamily(value);
  }

  grid.addEventListener('keydown', (ev) => {
    const list = shown();
    const at = list.findIndex((c) => c.button === document.activeElement);
    if (at < 0) return;
    const row = list.filter((c) => c.button.offsetTop === list[0].button.offsetTop).length;
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, ArrowDown: at + row, ArrowUp: at - row, Home: 0, End: list.length - 1 }[ev.key];
    if (to === undefined) return;
    ev.preventDefault();
    if (to < 0 && ev.key === 'ArrowUp') { $('dsPickSearch').focus(); return; }
    list[Math.min(Math.max(to, 0), list.length - 1)].button.focus();
  });
  $('dsPickSearch').addEventListener('keydown', (ev) => {
    const first = cards && shown()[0];
    if (!first) return;
    if (ev.key === 'ArrowDown') { ev.preventDefault(); first.button.focus(); }
    if (ev.key === 'Enter') { ev.preventDefault(); choose(first.value); }
  });

  registerActions({
    'ds:pick': open,
    'ds:pickSearch': filter,
    'ds:pickGroup': (ev, r) => { group = r.value; filter(); },
    'ds:pickOne': (ev, b) => choose(b.dataset.value),
  });
}
