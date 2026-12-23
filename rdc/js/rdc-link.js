/* ==========================================================================
   RDC.HTML: THE PAGE'S ADDRESSES

   A chain has an address, rdc.html#Ra-226, so that it can be bookmarked,
   sent and gone back to. A copied link may say more, each part after a
   semicolon:

     #U-238;db=ensdf-260901;branches=0.1;life=1y;start=U-238:1,Ra-226:2.5e3;
      until=1e5y;show=DCC_ing;at=1e3

     db        icrp107, or ensdf- and the id of a release on the site
     branches  the smallest branch drawn, in per cent
     life      the shortest half-life drawn, a setting's id (1y, all ...)
     start     the initial activities, in becquerels
     until     the time horizon and its unit (s, min, h, d, y)
     show      the quantity shown, by its value in the page's menu
     at        the time the circles show, in years
     log       the logarithmic axes: x, y, xy or none

     RdcLink.format(place)   the address, without its #
     RdcLink.parse(text)     the place it names, or null for none

   What stands after the # stays in the browser. An address may come from
   anywhere, so parse() takes only what it knows, each part in its own form,
   and leaves the rest: nothing of it reaches the page as markup.

   No page in it. One global: RdcLink (module.exports under Node).
   ========================================================================== */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RdcLink = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const NUCLIDE = /^[A-Z][a-z]?-\d{1,3}(?:[mn]\d{0,2})?$/;
  const NUMBER = /^\d+(?:\.\d+)?(?:e[+-]?\d{1,3})?$/i;
  const UNITS = { s: 'second', min: 'minute', h: 'hour', d: 'day', y: 'year' };
  const SHORT = Object.fromEntries(Object.entries(UNITS).map(([short, unit]) => [unit, short]));

  /* A number as an address writes it, or 0 for anything else: no part says 0. */
  const numberOf = (text) => (NUMBER.test(text) && Number.isFinite(Number(text)) ? Number(text) : 0);
  /* A number as an address has it: every digit it takes to give it back, and no + in its exponent. */
  const digits = (v) => String(v).replace('e+', 'e');

  /**
   * @param {{name: string, db?: string, branches?: string, life?: string,
   *   start?: Object<string, number>, until?: {value: number, unit: string},
   *   show?: string, at?: number, log?: string}} place
   */
  function format(place) {
    const parts = [place.name];
    const put = (key, value) => { if (value) parts.push(`${key}=${value}`); };
    put('db', place.db);
    put('branches', place.branches);
    put('life', place.life);
    put('start', Object.entries(place.start || {}).filter(([, bq]) => bq > 0).map(([name, bq]) => `${name}:${digits(bq)}`).join(','));
    if (place.until && place.until.value > 0 && SHORT[place.until.unit]) put('until', digits(place.until.value) + SHORT[place.until.unit]);
    put('show', place.show);
    if (place.at > 0) put('at', digits(place.at));
    put('log', place.log);
    return parts.join(';');
  }

  function parse(text) {
    let whole = String(text || '').replace(/^#/, '');
    try { whole = decodeURIComponent(whole); } catch (error) { /* a stray %: as it is */ }
    const [name, ...rest] = whole.split(';').map((part) => part.trim());
    if (!name) return null;
    const place = { name };
    for (const part of rest) {
      const cut = part.indexOf('=');
      if (cut < 1) continue;
      const key = part.slice(0, cut), value = part.slice(cut + 1);
      if (key === 'db' && /^(icrp107|ensdf-[\w.-]{1,40})$/.test(value)) place.db = value;
      else if (key === 'branches' && NUMBER.test(value)) place.branches = value;
      else if (key === 'life' && /^[\w.]{1,10}$/.test(value)) place.life = value;
      else if (key === 'show' && /^\w{1,20}$/.test(value)) place.show = value;
      else if (key === 'log' && /^(x|y|xy|none)$/.test(value)) place.log = value;
      else if (key === 'at' && numberOf(value) > 0) place.at = numberOf(value);
      else if (key === 'until') {
        const m = /^([\d.e+-]+?)(s|min|h|d|y)$/i.exec(value);
        if (m && numberOf(m[1]) > 0) place.until = { value: numberOf(m[1]), unit: UNITS[m[2].toLowerCase()] };
      } else if (key === 'start') {
        const start = {};
        for (const item of value.split(',')) {
          const [who, bq] = item.split(':');
          if (NUCLIDE.test(who || '') && numberOf(bq || '') > 0) start[who] = numberOf(bq);
        }
        if (Object.keys(start).length) place.start = start;
      }
    }
    return place;
  }

  return { format, parse };
});
