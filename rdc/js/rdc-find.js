/* ==========================================================================
   RDC.HTML: NUCLIDES FOR WHAT HAS BEEN TYPED SO FAR

   What the search field offers under it. A name still being typed may come
   to several nuclides, and may be written the other way about: "cs" offers
   the caesium isotopes, "cs13" those of mass number 13 and from 130 to 139,
   "137" every nuclide of that mass number, "u238", "238U" and "U 238" the one
   they all mean, "ura" uranium and its isotopes. In front of the letters the
   mass number is whole: "13c" is C-13 alone.

     RdcFind.table(tree, lifeOf)   the element list made ready for it, once
     RdcFind.suggest(table, text)  [{label, category, life}], best first

   The element whose symbol was typed comes first, then the one with that
   name, then those whose symbol and those whose name begins so; each with
   its nuclides by mass number, an isomer after its ground state. The
   elements themselves have a box of their own on the page and are offered
   too, under the category Element: after the nuclides, or before them where
   the letters are no symbol but a name being spelled out ("urani").

   No page in it. One global: RdcFind (module.exports under Node).
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RdcFind = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Spellings of an element's name beside the list's. */
  const OTHER_NAMES = { aluminum: 'Al', caesium: 'Cs', cesium: 'Cs', sulphur: 'S', sulfur: 'S' };
  /* The most to offer: more than any one element has with its isomers in ICRP 107. */
  const LIMIT = 80;

  const plain = (text) => String(text || '').toLowerCase().replace(/[\s\u2010-\u2015\u2212-]+/g, '');

  /**
   * The element list, read once: each element's symbol and name and its
   * nuclides, by mass number.
   *
   * @param {Array} tree - rndatatree.js's shape: {text, a_attr: {Z, symbol}, children: [{text}]}
   * @param {function(string): string} lifeOf - a nuclide's half-life, as text
   */
  function table(tree, lifeOf) {
    return tree.map((element) => {
      const symbol = String((element.a_attr && element.a_attr.symbol) || '');
      const nuclides = element.children.map((child) => {
        const m = /^[A-Z][a-z]?-(\d+)([a-z]*\d*)$/.exec(child.text);
        return { name: child.text, a: m ? Number(m[1]) : 0, isomer: m ? m[2] : '', life: lifeOf(child.text) };
      });
      nuclides.sort((p, q) => p.a - q.a || p.isomer.length - q.isomer.length || (p.isomer < q.isomer ? -1 : 1));
      return { name: element.text, symbol, letters: [symbol.toLowerCase(), element.text.toLowerCase()], nuclides };
    });
  }

  /* How well some letters fit an element: 0 its symbol, 1 its name, 2 its
     symbol begun, 3 its name begun; -1 not at all. */
  function fit(element, letters) {
    const [symbol, name] = element.letters;
    if (symbol === letters) return 0;
    const others = Object.keys(OTHER_NAMES).filter((other) => OTHER_NAMES[other] === element.symbol);
    if (name === letters || others.includes(letters)) return 1;
    if (symbol.startsWith(letters)) return 2;
    if (name.startsWith(letters) || others.some((other) => other.startsWith(letters))) return 3;
    return -1;
  }

  /* What a text may mean: letters of an element, digits a mass number begins
     with (whole where they are all of it), the start of an isomer's tag. */
  function readings(text) {
    let m = /^([a-z]+)(\d{0,3})([mn]\d?)?$/.exec(text);
    if (m) return [{ letters: m[1], digits: m[2], whole: !!m[3], isomer: m[3] || '' }];
    if (/^\d{1,3}$/.test(text)) return [{ letters: '', digits: text, whole: false, isomer: '' }];
    m = /^(\d{1,3})([a-z]+)$/.exec(text);
    const out = m ? [{ letters: m[2], digits: m[1], whole: true, isomer: '' }] : [];
    /* 99m, 99mTc, 178m2Hf: as well as 99Mo, which is read first. */
    m = /^(\d{1,3})([mn]\d?)([a-z]*)$/.exec(text);
    if (m) out.push({ letters: m[3], digits: m[1], whole: true, isomer: m[2] });
    return out;
  }

  /**
   * The nuclides and the elements to offer for what has been typed so far.
   *
   * @param {Array} elements - table()
   * @param {string} text - the search field, as it stands
   * @returns {Array<{label: string, category: string, life: string}>}
   */
  function suggest(elements, text, limit = LIMIT) {
    const typed = plain(text);
    if (!typed) return [];
    const out = [], seen = new Set();
    const offer = (label, category, life) => {
      const id = `${category} ${label}`;
      if (seen.has(id)) return;
      seen.add(id);
      out.push({ label, category, life });
    };
    const named = [];
    let spelled = false;
    for (const reading of readings(typed)) {
      const fits = elements.map((element, i) => ({ element, i, how: reading.letters ? fit(element, reading.letters) : 0 })).filter((x) => x.how >= 0);
      fits.sort((p, q) => p.how - q.how || p.i - q.i);
      const has = (nuclide) => (reading.whole ? String(nuclide.a) === reading.digits : String(nuclide.a).startsWith(reading.digits))
        && nuclide.isomer.startsWith(reading.isomer);
      /* A mass number alone: those that have it before those it begins. */
      if (!reading.letters && !reading.whole) {
        for (const { element } of fits) for (const n of element.nuclides) if (String(n.a) === reading.digits) offer(n.name, element.name, n.life);
      }
      for (const { element } of fits) for (const n of element.nuclides) if (has(n)) offer(n.name, element.name, n.life);
      if (reading.letters && !reading.digits && fits.length) {
        for (const { element } of fits) named.push(element.name);
        spelled = fits[0].how === 1 || fits[0].how === 3;
      }
    }
    /* Room is kept for the elements, however many nuclides there are. */
    const kept = out.slice(0, Math.max(0, limit - named.length));
    const theirs = named.slice(0, limit).map((name) => ({ label: name, category: 'Element', life: '' }));
    return spelled ? theirs.concat(kept) : kept.concat(theirs);
  }

  return { table, suggest, LIMIT };
});
