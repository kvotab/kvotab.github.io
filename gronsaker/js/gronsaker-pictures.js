/* ==========================================================================
   GRÖNSAKSLANDET: THE PICTURES, READY TO BE SHOWN

   The drawings themselves are strings of SVG (gronsaker-art.js, -animals.js,
   -garden.js). What is shown many times over, a vegetable on its tile and in
   its bed, or an animal's head on a tile, is made into a picture of its own
   once and shown as an <img>: a page with some hundred of them is still light,
   and no two can get at each other's ids. Only what has parts that move, an
   animal that blinks and eats, a mill that turns, is put into the page as it
   is.

   A vegetable that somebody has eaten has a face.
   ========================================================================== */
(function (root) {
  'use strict';

  const B = root.GR_BRUSH, ART = root.GR_ART, ANIMAL = root.GR_ANIMALS, GARDEN = root.GR_GARDEN, { h } = root.GR_DOM;
  const { C, tone, solid, flat, line, glint, leaf, put } = B;

  // ── The animals: whom one can be ─────────────────────────────────────────

  /** id, name, the colour that goes with it (for rings and marks, the same in light and dark). */
  const ANIMALS = [
    ['kanin', 'Kanin', '#df6f8e'], ['rav', 'Räv', '#ef7d22'], ['bjorn', 'Björn', '#96643c'], ['igelkott', 'Igelkott', '#b8902a'],
    ['alg', 'Älg', '#7d6a9c'], ['katt', 'Katt', '#7f8f9b'], ['hund', 'Hund', '#b5522f'], ['gris', 'Gris', '#e58ca0'],
    ['groda', 'Groda', '#4c9a3d'], ['uggla', 'Uggla', '#5673b0'], ['ekorre', 'Ekorre', '#c9622f'], ['far', 'Får', '#c2a878'],
  ].map(([id, name, colour]) => ({ id, name, colour }));
  const animal = id => ANIMALS.find(a => a.id === id) || ANIMALS[0];

  // ── A string of SVG as an address ────────────────────────────────────────

  const wrap = (body, box = '0 0 100 100', w = 100, ht = 100) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${w}" height="${ht}">${body}</svg>`;
  const address = s => 'data:image/svg+xml,' + s.replace(/[%#<>"\n?&]/g, c => (c === '"' ? "'" : c === '\n' ? ' ' : encodeURIComponent(c)));
  const kept = new Map();
  const once = (key, make) => { let s = kept.get(key); if (s === undefined) kept.set(key, s = make()); return s; };

  // ── Vegetables ───────────────────────────────────────────────────────────

  /** Two eyes, a smile and rosy cheeks, laid over a vegetable. */
  const face = ([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})">${flat(B.oval(-9, 0, 3.1, 3.9) + B.oval(9, 0, 3.1, 3.9), '#2a2230')}${flat(B.oval(-10, -1.5, 1.1) + B.oval(8, -1.5, 1.1), '#fff')}${line('M-4.5 5C-2.5 9 2.5 9 4.5 5', '#2a2230', 2.1)}${flat(B.oval(-15, 5.5, 3.6, 2.3) + B.oval(15, 5.5, 3.6, 2.3), '#ff7d8c', ' opacity=".55"')}</g>`;

  const SKIN = { rod: 'red', gul: 'amber', gron: 'leaf', lila: 'purple', vit: 'cream' };
  /** A vegetable that the family has thought of itself: a round one in its colour, with leaves and a star, for nobody here knows what it looks like. */
  const ownArt = colour => ({
    face: [48, 60, 1],
    draw: () => {
      const t = tone(SKIN[colour] || 'leaf');
      return leaf(50, 34, 30, 8, 12, 'leaf') + leaf(50, 34, 71, 9, 12, 'deep') + leaf(50, 34, 50, 4, 11, 'pale')
        + solid('M50 28C66 24 88 36 88 59C88 82 70 95 50 95C30 95 12 82 12 59C12 36 34 24 50 28Z', t)
        + glint('M22 56C22 48 25 43 30 39', 5)
        + flat('M72 71l2.300 4.7 5.2.8-3.8 3.7.9 5.2-4.6-2.5-4.7 2.5.9-5.2-3.7-3.7 5.2-.8z', t[2], ' opacity=".9"');
    },
  });
  /** (One whose drawing has not come along, when the connection went, has a round one too.) */
  const artOf = v => (!v.own && ART[v.id]) || ownArt(v.colour);

  /** The address of a vegetable's picture; happy: with its face. */
  const veg = (v, happy = false) => once(`v:${v.own ? 'own-' + v.colour : v.id}:${happy ? 1 : 0}`, () => {
    const a = artOf(v);
    return address(wrap(B.paint(v.own || !ART[v.id] ? 'own' : v.id, a.draw) + (happy ? face(a.face) : '')));
  });
  const img = (src, cls, alt = '') => h('img', { src, class: cls, alt, width: 100, height: 100, decoding: 'sync', draggable: 'false' });
  const vegImg = (v, o = {}) => img(veg(v, o.happy), 'gr-pic' + (o.cls ? ' ' + o.cls : ''));

  // ── Animals ──────────────────────────────────────────────────────────────

  let live = 0;
  const wreath = ([x, y, k]) => `<g class="a-wreath" transform="translate(${B.r1(x - 50 * k)} ${B.r1(y - 50 * k)}) scale(${k})">${GARDEN.krans.draw().back}</g>`;
  /** A head that stands still: for a badge. */
  const head = (id, crowned = false) => once(`a:${id}:${crowned ? 1 : 0}`, () => address(wrap(B.paint('a' + id, () => {
    const a = ANIMAL[id] || ANIMAL.kanin, d = a.draw();
    return d.head + d.eyes + d.mouth + d.over + (crowned ? wreath(a.wreath) : '');
  }))));
  const headImg = (id, cls = 'gr-head') => img(head(id), cls);
  /** One that is alive: its eyes and mouth can be opened and shut by the style sheet. The wreath is there, and is shown when it is won. */
  const alive = id => B.paint('l' + (++live), () => {
    const a = ANIMAL[id] || ANIMAL.kanin, d = a.draw(), g = (cls, s) => (s ? `<g class="${cls}">${s}</g>` : '');
    return `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">${d.head}${g('a-eyes', d.eyes)}${g('a-shut', d.shut)}${g('a-mouth', d.mouth)}${g('a-open', d.open)}${d.over}${g('a-won', wreath(a.wreath))}</svg>`;
  });

  // ── What stands in the garden ────────────────────────────────────────────

  const whole = (d, turn = 0) => d.back + (d.turning ? `<g transform="rotate(${turn} ${d.hub[0]} ${d.hub[1]})">${d.turning}</g>` : '') + (d.front || '');
  const thing = (id, turn = 0) => once(`t:${id}:${turn}`, () => address(wrap(B.paint('t' + id, () => whole(GARDEN[id].draw(), turn)))));
  /** One with its moving part apart, if it has one. */
  const thingAlive = id => B.paint('s' + (++live), () => {
    const d = GARDEN[id].draw();
    return `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">${d.back}${d.turning ? `<g class="t-turn" style="transform-origin:${d.hub[0]}px ${d.hub[1]}px">${d.turning}</g>` : ''}${d.front || ''}</svg>`;
  });

  // ── The clover ───────────────────────────────────────────────────────────

  /** A leaf for each kind, on: which of them are there. Four leaves, or three where one kind is left out. */
  const clover = on => {
    const n = on.length, turn = i => (n === 4 ? [-45, 45, 135, 225][i] : [-60, 60, 180][i]);
    const leaf = (i, is) => `<g transform="rotate(${turn(i)} 20 ${n === 4 ? 19 : 21})"><path class="c-leaf${is ? ' is-on' : ''}" d="M20 ${n === 4 ? 18.5 : 20.5}c-8.6-3.8-11.2-9.9-7.6-13.6 2.5-2.5 6-1.6 7.6 1.6 1.6-3.2 5.1-4.1 7.6-1.6 3.6 3.7 1 9.8-7.6 13.6z"/></g>`;
    return `<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><path class="c-stalk" d="M20 20c.5 7 2.3 12.5 6.4 17.5"/>${on.map((is, i) => leaf(i, is)).join('')}</svg>`;
  };

  // ── For a canvas ─────────────────────────────────────────────────────────

  /** A picture that has arrived, to be drawn on a canvas. */
  const ready = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('a picture did not come')); i.src = src; });

  root.GR_PICS = { ANIMALS, animal, wrap, address, veg, vegImg, artOf, face, head, headImg, alive, thing, thingAlive, clover, img, ready, C, put };
})(window);
